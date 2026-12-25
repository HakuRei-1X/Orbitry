// Subagents for models whose program has none Orbitry can follow: GPT models you pick, and connected, OpenCode and local ones.
// The model gets one tool. Each subagent is a turn of the same model through the same path, so the same rules and questions count.
import {EventEmitter} from 'node:events';import {createSubs} from './subs.mjs';
export const SUB='orbitry',SUB_TOOL={id:'mcp__orbitry__subagents',link:SUB,tool:'subagents',about:'Start 1 to 6 subagents for separate parts of a big job, for example to search several areas at once. They run side by side, know nothing of this conversation, and each reply comes back to you. Give each a full task. Not for small things you can do yourself.',
  input:{type:'object',properties:{tasks:{type:'array',minItems:1,maxItems:6,items:{type:'object',properties:{name:{type:'string',description:'2 to 5 words'},task:{type:'string',description:'Everything it needs to know, and what to report back'}},required:['name','task']}}},required:['tasks']}};
export const isSub=n=>/(orbitry|tandem)__subagents$/.test(String(n||''));
export const subStep=i=>{let n=i?.tasks;if(typeof n==='string')try{n=JSON.parse(n)}catch{}return {tool:'Subagents',text:Array.isArray(n)?n.map(t=>String(t?.name||'')).filter(Boolean).join(', ').slice(0,160):''}};
const TELL='\n\n[You are a subagent: another model gave you this task. You cannot ask it or the user anything. Do only this, then reply with what you found or changed, short and complete.]';
// Looks like the answer to a request, and hands every event to on().
function catcher(on){
  const r=new EventEmitter();let buf='';
  return Object.assign(r,{headersSent:false,writableEnded:false,destroyed:false,writeHead(){r.headersSent=true;return r},
    write(s){buf+=s;const l=buf.split('\n\n');buf=l.pop();for(const x of l)if(x.startsWith('data: '))try{on(JSON.parse(x.slice(6)))}catch{}return true},
    end(){if(r.writableEnded)return;r.writableEnded=true;r.emit('finish')},drop(){if(r.destroyed)return;r.destroyed=true;r.emit('close')}});
}
// start(body,res,json): one turn. show(view,stop): the card. most: how many at once.
export function createKids({name,start,show,most=3}){
  let send=()=>{},over=false,seq=0,live=0;const line=[],open=new Map(),calls=new Map();
  const base=Date.now().toString(36)+Math.random().toString(36).slice(2,8);
  const subs=createSubs(name,v=>{show(v,()=>cancel(v.id.slice(4)));send({sub:v})});
  function cancel(id){const k=open.get(id);if(!k)return false;k.stop('stopped');return true}
  const next=()=>{while(!over&&live<most&&line.length){live++;line.shift()()}};
  const one=t=>new Promise(done=>{
    const id=base+(++seq),asks=new Set();let text='',said='',part=0,ended=false,held=false,run='',no=false;
    subs.open(id,{name:t.name,prompt:t.task,can:true});
    const flush=()=>{if(said.trim())subs.say(id,said,'t'+part)};
    const stop=(state,why='')=>{if(ended)return;ended=true;open.delete(id);flush();for(const a of asks)send({asked:{id:a,say:'no'}});subs.end(id,state,why||said.trim()||text);res.drop();if(held){live--;next()}
      done(state==='done'?(no&&/^(Done\.)?$/.test(text.trim())?'The user said no to one of its steps, so it stopped there.':text.trim()||'Done.'):state==='stopped'?'The user cancelled this subagent. Go on without it.':'It failed: '+why)};
    const res=catcher(d=>{
      if(ended)return;if(d.run)run=d.run;
      if(d.delta){text+=d.delta;said+=d.delta;flush()}
      else if(d.step){flush();if(said){said='';part++}subs.step(id,d.step)}
      else if(d.stepDone)subs.step(id,{id:d.stepDone.id,ok:d.stepDone.ok});
      else if(d.ask){asks.add(d.ask.id);send({ask:{...d.ask,run,sub:String(t.name||'Subagent').slice(0,80)}})}
      else if(d.asked){asks.delete(d.asked.id);if(d.asked.say==='no')no=true;send({asked:d.asked})}
      else if(d.use)api.spent?.(id,d.use);
      else if(d.error)stop('failed',d.error);
      else if(d.done){if(typeof d.text==='string'&&d.text){text=d.text;said=said||d.text}stop('done')}
    });
    res.once('finish',()=>stop(text?'done':'failed',text?'':'It stopped early.'));
    open.set(id,{stop});
    line.push(()=>{if(ended){live--;return next()}held=true;Promise.resolve(start({text:t.task+TELL,name:t.name},res,o=>stop('failed',o.error||'It could not start.'))).catch(e=>stop('failed',e.message))});next();
  });
  const api={spent:null,busy:()=>open.size>0,wire(o){send=o.send;api.spent=o.spent||null},
    async run(input){
      let l=input?.tasks;if(typeof l==='string')try{l=JSON.parse(l)}catch{} // Small models sometimes send the list as text.
      l=(Array.isArray(l)?l:[]).filter(t=>typeof t?.task==='string'&&t.task.trim()).slice(0,6).map(t=>({name:String(t.name||t.task).replace(/\s+/g,' ').slice(0,60),task:t.task.slice(0,12000)}));
      if(!l.length)return 'Error: give tasks, a list of {name, task}.';if(over)return 'This reply has ended.';
      const r=await Promise.all(l.map(one));return r.map((x,i)=>'## '+l[i].name+'\n'+(x.length>12000?x.slice(0,12000)+'\n[The rest was left out]':x)).join('\n\n');
    },
    // For a caller that cannot hold a line open: {wait:true} means ask again with the same id.
    async poll(id,input){
      if(!calls.has(id)){const c={v:null};c.p=api.run(input).then(v=>c.v=v,e=>c.v='Error: '+e.message);calls.set(id,c)}
      const c=calls.get(id);let t;if(c.v===null)await Promise.race([c.p,new Promise(r=>t=setTimeout(r,20000))]);clearTimeout(t);if(c.v===null)return {wait:true};calls.delete(id);return {text:c.v};
    },
    knows:id=>calls.has(id),stop(){if(over)return;for(const k of [...open.values()])k.stop('stopped');over=true;line.length=0}};
  return api;
}
