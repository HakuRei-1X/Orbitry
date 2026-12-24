// Claude's token counts, read from the history Claude Code and the Claude app keep on this PC.
// Only numbers are kept: when, which model, how many tokens, how long the prompt was. Never any text.
// The result is saved, so the counts stay when Claude deletes its old history. Nothing leaves this PC.
import fs from 'node:fs';
import path from 'node:path';
import {createReadStream} from 'node:fs';

const GAP=15*60000; // A longer silence ends a task, so a chat picked up hours later is not one long task.

export function createClaudeUsage(file,root){
  // files: path -> {at: bytes read, cwd, prompts:[[time,length]], replies:{id:[time,model,tokens]}}
  let store={v:1,files:{}},busy=null,view=null;
  try{const s=JSON.parse(fs.readFileSync(file,'utf8'));if(s?.v===1&&s.files)store=s}catch{}
  const total=u=>(u.input_tokens||0)+(u.cache_creation_input_tokens||0)+(u.cache_read_input_tokens||0)+(u.output_tokens||0);

  function line(f,text,helper){
    const reply=text.includes('"usage"'),said=!helper&&text.includes('"type":"user"')&&!text.includes('"tool_result"');
    if(!reply&&!said)return;
    let j;try{j=JSON.parse(text)}catch{return}
    const at=Date.parse(j.timestamp),m=j.message;if(!at||!m)return;
    if(j.type==='assistant'&&m.usage&&m.id&&m.model!=='<synthetic>'){
      const n=total(m.usage),had=f.replies[m.id];
      if(n&&(!had||n>had[2]))f.replies[m.id]=[had?.[0]||at,m.model||'',n];
      if(!f.cwd&&j.cwd)f.cwd=path.basename(j.cwd);
    }else if(j.type==='user'&&!helper&&!j.isMeta&&!j.isCompactSummary&&!(j.origin?.kind&&j.origin.kind!=='human')){
      const c=m.content,x=typeof c==='string'?c:Array.isArray(c)?c.filter(p=>p.type==='text').map(p=>p.text).join('\n'):'';
      if(x.trim()&&!/^\s*(<(local-command|command-|task-notification)|\[Request interrupted)/.test(x))f.prompts.push([at,x.length]);
    }
  }
  async function read(full,name,size){
    let f=store.files[name];
    if(f&&f.at>size)f=null; // Rewritten: read it again.
    if(f?.at===size)return false;
    f??={at:0,cwd:'',prompts:[],replies:{}};
    const helper=/[\\/]subagents[\\/]/.test(name);let parts=[],at=f.at;
    // Only what was added since last time, and only whole lines.
    for await(const chunk of createReadStream(full,{start:f.at,end:size-1,highWaterMark:1<<20})){
      let from=0,to;
      while((to=chunk.indexOf(10,from))>=0){
        parts.push(chunk.subarray(from,to));const b=parts.length>1?Buffer.concat(parts):parts[0];parts=[];
        line(f,b.toString('utf8'),helper);at+=b.length+1;from=to+1;
      }
      if(from<chunk.length)parts.push(chunk.subarray(from));
      await new Promise(setImmediate); // Tandem keeps answering in between.
    }
    if(at===f.at&&store.files[name])return false;
    f.at=at;store.files[name]=f;return true;
  }
  async function scan(){
    let names=[],changed=false;
    try{names=(await fs.promises.readdir(root,{recursive:true})).filter(n=>n.endsWith('.jsonl'))}catch{return}
    for(const n of names){
      const full=path.join(root,n);
      try{if(await read(full,n,(await fs.promises.stat(full)).size))changed=true}catch{} // In use or gone: next time.
    }
    if(!changed)return;
    view=null;
    try{fs.writeFileSync(file+'.tmp',JSON.stringify(store));fs.renameSync(file+'.tmp',file)}catch(e){console.warn('Claude usage not saved',e.code)}
  }
  // project/<session>.jsonl, and project/<session>/subagents/… for its helpers.
  const sessionOf=n=>(n.split(/[\\/]/)[1]||n).replace(/\.jsonl$/,'');
  function build(){
    const chats=new Map(),seen=new Map(),rows=[];
    for(const [name,f] of Object.entries(store.files)){
      const id=sessionOf(name),c=chats.get(id)||{prompts:[],replies:[],cwd:''};chats.set(id,c);
      for(const [t,n] of f.prompts)c.prompts.push({agent:'claude',model:'',chat:id,project:'',time:t,duration:0,length:n,tokens:0,estimated:false,effort:'',meter:3});
      if(f.cwd&&(!c.cwd||!/subagents/.test(name)))c.cwd=f.cwd;
      // A forked chat holds copies of the same replies. Each counts once.
      for(const [k,r] of Object.entries(f.replies)){const had=seen.get(k);if(!had||r[2]>had.r[2]){if(had)had.r=r;else{const x={r};seen.set(k,x);c.replies.push(x)}}}
    }
    for(const [id,c] of chats){
      c.prompts.sort((a,b)=>a.time-b.time);c.replies.sort((a,b)=>a.r[0]-b.r[0]);
      let i=-1,row=null,last=0,over=false;
      for(const {r:[t,model,n]} of c.replies){
        let moved=false;while(i+1<c.prompts.length&&c.prompts[i+1].time<=t){i++;moved=true}
        if(moved||!row){row=i>=0?c.prompts[i]:{agent:'claude',model:'',chat:id,project:'',time:t,duration:0,length:0,tokens:0,estimated:false,effort:'',meter:3};rows.push(row);last=row.time;over=false}
        row.tokens+=n;row.model=model||row.model;row.project=c.cwd;
        if(t-last>GAP)over=true;if(!over)row.duration=t-row.time;last=t;
      }
    }
    return {rows,chats:new Set(chats.keys())};
  }
  return {
    sync:()=>busy??=scan().finally(()=>{busy=null}),
    // Tandem's own rows, with Claude's replaced by the full count where its history is known.
    merge(own){
      view??=build();
      const effort=new Map(own.filter(r=>r.agent==='claude'&&r.effort).map(r=>[r.chat+':'+Math.round(r.time/5000),r.effort]));
      const more=view.rows.map(r=>{const k=Math.round(r.time/5000),e=[0,-1,1].map(d=>effort.get(r.chat+':'+(k+d))).find(Boolean);return e?{...r,effort:e}:r});
      return [...own.filter(r=>r.daily||r.agent!=='claude'||!view.chats.has(r.chat)),...more].sort((a,b)=>a.time-b.time);
    }
  };
}
