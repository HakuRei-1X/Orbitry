import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {PassThrough} from 'node:stream';
import {localChat} from './local-chat.mjs';

export function nextRun(time,now){
  if(time==='hourly')return now+3600000;
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('Choose a daily time.');
  const d=new Date(now),[h,m]=time.split(':').map(Number);
  d.setHours(h,m,0,0);
  if(+d<=now)d.setDate(d.getDate()+1);
  return +d;
}
function profile(b){
  const url=new URL(b.base);
  if(url.protocol!=='http:'||!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||
     !/^\/(?:v1\/?)?$/.test(url.pathname)||url.username||url.password||url.search||url.hash||
     typeof b.model!=='string'||!b.model.trim()||b.model.length>300)throw Error('Choose a local model first.');
  return {base:url.origin+'/v1',model:b.model.trim()};
}
async function complete(task,notes,stream){
  let text='',problem='',pending='';
  const decoder=new TextDecoder();
  function read(s){
    pending+=s;
    const lines=pending.split('\n');pending=lines.pop();
    for(const line of lines){
      const data=line.replace(/^data:\s*/,'').trim();
      if(!data.startsWith('{'))continue;
      try{
        const p=JSON.parse(data),c=p.choices?.[0];
        if(p.error)problem='The local model could not complete this task.';
        text+=c?.delta?.content??c?.message?.content??'';
      }catch{problem='Invalid response from the local model.'}
    }
  }
  stream.writeHead=()=>{};
  stream.on('data',chunk=>read(decoder.decode(chunk,{stream:true})));
  await localChat({base:task.base,model:task.model,agent:true,tools:task.tools,max_tokens:1024,
    messages:[{role:'user',content:task.prompt}]},stream,packet=>{problem=packet.error;stream.end(JSON.stringify(packet))},notes);
  if(stream.destroyed&&!stream.writableFinished)throw Error('Local task interrupted or timed out.');
  read(decoder.decode()+'\n');
  if(problem||!text.trim())throw Error(problem||'No reply from the local model.');
  return text.slice(0,8000);
}

// One scheduler per desktop server. Never persist credentials, chat history or executable commands.
export function createAgent(file,run=complete,clock=Date.now){
  let db={notes:{},jobs:[]},active=null,unavailable=false;
  try{db=JSON.parse(fs.readFileSync(file,'utf8'));if(!db?.notes||!Array.isArray(db.jobs))throw Error()}
  catch(e){if(e.code!=='ENOENT')unavailable=true}
  function save(data){
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file+'.tmp',JSON.stringify(data),{mode:0o600});
    fs.renameSync(file+'.tmp',file);db=data;
  }
  const key=b=>JSON.stringify(profile(b));
  function memory(b){try{return unavailable?'':db.notes[key(b)]||''}catch{return ''}}
  const update=(id,patch)=>save({...db,jobs:db.jobs.map(j=>j.id===id?{...j,...patch}:j)});
  async function launch(job){
    const stream=new PassThrough(),token={id:job.id,stream};
    active=token;
    const timer=setTimeout(()=>stream.destroy(),300000);timer.unref();
    try{
      let result;
      try{
        const text=await run(job,memory(job),stream);
        result={text,error:false};
      }catch(e){result={text:e.message||'Task failed.',error:true}}
      if(active===token)update(job.id,{...result,last:clock()});
    }catch{console.warn('Could not save local task result.')}
    finally{clearTimeout(timer);if(active===token)active=null}
  }
  function tick(){
    if(active||unavailable)return;
    const now=clock(),job=db.jobs.find(j=>j.enabled&&j.next<=now);
    if(!job)return;
    // Advance before starting so a restart cannot replay an interrupted job.
    update(job.id,{next:nextRun(job.time,now)});
    void launch(job);
  }
  function handle(b){
    try{
      if(unavailable)return {error:'Local agent storage could not be read. Existing data was left untouched.'};
      const scope=profile(b),k=key(scope),belongs=j=>key(j)===k;
      if(b.action==='memory'){
        if(typeof b.text!=='string'||b.text.length>1200)throw Error('Memory is limited to 1,200 characters.');
        const notes={...db.notes};
        if(b.text.trim())notes[k]=b.text.trim();else delete notes[k];
        save({...db,notes});
      }else if(b.action==='add'){
        if(db.jobs.length>=24)throw Error('Remove a schedule first. The limit is 24.');
        if(typeof b.prompt!=='string'||!b.prompt.trim()||b.prompt.length>1600)throw Error('Enter a task of up to 1,600 characters.');
        if(typeof b.time!=='string')throw Error('Choose a time.');
        const job={...scope,id:randomUUID(),prompt:b.prompt.trim(),tools:b.tools===true,time:b.time,
          next:nextRun(b.time,clock()),enabled:true};
        save({...db,jobs:[...db.jobs,job]});
      }else if(b.action!=='list'){
        const job=db.jobs.find(j=>j.id===b.id&&belongs(j));
        if(!job)throw Error('Task unavailable.');
        if(b.action==='run'){
          if(active)throw Error('Another local task is running.');
          void launch(job);
        }else if(b.action==='toggle'){
          update(job.id,{enabled:!job.enabled,next:nextRun(job.time,clock())});
        }else if(b.action==='delete')save({...db,jobs:db.jobs.filter(j=>j!==job)});
        else if(b.action!=='stop')throw Error('Unknown action.');
        if(['delete','stop','toggle'].includes(b.action)&&active?.id===job.id){
          active.stream.destroy();active=null;
        }
      }
      return {memory:memory(scope),jobs:db.jobs.filter(belongs).map(j=>({...j,running:active?.id===j.id}))};
    }catch(e){return {error:e.code?'Could not access local agent settings.':e.message}}
  }
  return {memory,handle,tick,get running(){return !!active}};
}
