// Token counts of Claude and Codex, read from the history their own apps keep on this PC.
// Only numbers are kept: when, which model, how many tokens, how long the prompt was. Never any text.
// The result is saved, so the counts stay when an app deletes its old history. Nothing leaves this PC.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {spawn} from 'node:child_process';

const GAP=15*60000; // A longer silence ends a task, so a chat picked up hours later is not one long task.

// Codex packs its older files with zstd. Newer Node versions read that. Otherwise Windows' own tar does:
// it only opens archives, so it first gets the header of one very large file, as a zstd frame of its own.
function tarHeader(){
  const h=Buffer.alloc(512);h.write('x',0);h.write('0000644\0',100);h.write('0000000\0',108);h.write('0000000\0',116);
  h[124]=0x80;h.writeUIntBE(2**40,130,6);h.write('00000000000\0',136);h.write('        ',148);h.write('0',156);h.write('ustar\x0000',257,'latin1');
  let sum=0;for(const b of h)sum+=b;h.write(sum.toString(8).padStart(6,'0')+'\0 ',148);
  return Buffer.concat([Buffer.from([0x28,0xb5,0x2f,0xfd,0x60,0,1,1,16,0]),h]);
}
function unpack(full){
  const from=fs.createReadStream(full);
  if(zlib.createZstdDecompress){const z=zlib.createZstdDecompress();from.on('error',e=>z.destroy(e));return from.pipe(z)}
  const c=spawn(path.join(process.env.SystemRoot||'C:/Windows','System32/tar.exe'),['-xOf','-'],{windowsHide:true,stdio:['pipe','pipe','ignore']});
  c.on('error',e=>c.stdout.destroy(e));c.stdin.on('error',()=>{});from.on('error',e=>{c.kill();c.stdout.destroy(e)});
  c.stdin.write(tarHeader());from.pipe(c.stdin);return c.stdout;
}

export function createUsageHistory(agent,file,roots){
  const codex=agent==='codex';
  // files: name -> {at: bytes read, cwd, prompts:[[time,length]], replies:{id:[time,model,tokens,effort]}}, and for Codex id, chat, helper, sum, model, effort
  let store={v:1,files:{}},busy=null,view=null;
  try{const s=JSON.parse(fs.readFileSync(file,'utf8'));if(s?.v===1&&s.files)store=s}catch{}
  const total=u=>(u.input_tokens||0)+(u.cache_creation_input_tokens||0)+(u.cache_read_input_tokens||0)+(u.output_tokens||0);

  function codexLine(f,b){
    const start=b.toString('latin1',0,400),kind=/"type":"(session_meta|turn_context|token_count|message)"/.exec(start)?.[1];
    if(!kind||kind==='message'&&(f.helper||!start.includes('"user"')))return;
    let j;try{j=JSON.parse(b.toString('utf8'))}catch{return}
    const p=j.payload||{},at=Date.parse(j.timestamp);if(!at)return;
    if(j.type==='session_meta'){
      if(f.id)return; // A helper's file also holds the start of the chat it came from.
      f.id=p.id||'';f.chat=p.session_id||p.source?.subagent?.thread_spawn?.parent_thread_id||f.id;f.helper=!!p.source?.subagent;f.cwd=path.basename(p.cwd||'');
    }else if(j.type==='turn_context'){f.model=p.model||'';f.effort=p.effort||'';if(p.cwd)f.cwd=path.basename(p.cwd)}
    else if(p.type==='token_count'&&p.info){
      const now=p.info.total_token_usage?.total_tokens||0,last=p.info.last_token_usage?.total_tokens||0;
      if(!now||now===f.sum)return; // Codex repeats a count when nothing was added.
      const n=f.sum==null||now<f.sum?last||now:now-f.sum;f.sum=now;
      if(n>0)f.replies[Object.keys(f.replies).length]=[at,f.model||'',n,f.effort||''];
    }else if(p.type==='message'&&p.role==='user'){
      const x=(p.content||[]).map(c=>c.text||'').join('\n');
      if(x.trim()&&!/^\s*(<(environment_context|turn_aborted|user_instructions|permissions|skill|subagent_notification)|# AGENTS\.md)/.test(x))f.prompts.push([at,x.length]);
    }
  }
  function line(f,b,helper){
    if(codex)return codexLine(f,b);
    const text=b.toString('utf8');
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
    let f=store.files[name];const packed=full.endsWith('.zst');
    if(packed){if(f?.packed===size)return false;f=null}
    else if(f?.packed)f=null;
    if(f&&f.at>size)f=null; // Rewritten: read it again.
    if(f?.at===size)return false;
    f??={at:0,cwd:'',prompts:[],replies:{}};
    const helper=/[\\/]subagents[\\/]/.test(name);let parts=[],at=f.at;
    // Only what was added since last time, and only whole lines.
    for await(const chunk of packed?unpack(full):fs.createReadStream(full,{start:f.at,end:size-1,highWaterMark:1<<20})){
      let from=0,to;
      while((to=chunk.indexOf(10,from))>=0){
        parts.push(chunk.subarray(from,to));const b=parts.length>1?Buffer.concat(parts):parts[0];parts=[];
        line(f,b,helper);at+=b.length+1;from=to+1;
      }
      if(from<chunk.length)parts.push(chunk.subarray(from));
      await new Promise(setImmediate); // Orbitry keeps answering in between.
    }
    if(at===f.at&&store.files[name])return false;
    f.at=at;if(packed)f.packed=size;store.files[name]=f;return true;
  }
  async function scan(){
    const names=[];let changed=false;
    for(const root of roots)try{for(const n of await fs.promises.readdir(root,{recursive:true}))if(/\.jsonl(\.zst)?$/.test(n))names.push([root,n])}catch{}
    for(const [root,n] of names){
      // Codex moves and packs a file later on. It keeps its name, so it is still counted once.
      const full=path.join(root,n),key=codex?path.basename(n).replace(/\.zst$/,''):n;
      try{if(await read(full,key,(await fs.promises.stat(full)).size))changed=true}catch{} // In use or gone: next time.
    }
    if(!changed)return;
    view=null;
    try{fs.writeFileSync(file+'.tmp',JSON.stringify(store));fs.renameSync(file+'.tmp',file)}catch(e){console.warn('Usage not saved',agent,e.code)}
  }
  // project/<session>.jsonl, and project/<session>/subagents/… for its helpers.
  const sessionOf=n=>(n.split(/[\\/]/)[1]||n).replace(/\.jsonl$/,'');
  function build(){
    const chats=new Map(),seen=new Map(),rows=[],ids=new Set();
    const blank=(id,time,length)=>({agent,model:'',chat:id,project:'',time,duration:0,length,tokens:0,estimated:false,effort:'',meter:3});
    for(const [name,f] of Object.entries(store.files)){
      const id=codex?f.chat||f.id||name:sessionOf(name),c=chats.get(id)||{prompts:[],replies:[],cwd:''};chats.set(id,c);ids.add(id);if(f.id)ids.add(f.id);
      for(const [t,n] of f.prompts)c.prompts.push(blank(id,t,n));
      if(f.cwd&&(!c.cwd||!(codex?f.helper:/subagents/.test(name))))c.cwd=f.cwd;
      // A forked chat holds copies of the same replies. Each counts once.
      for(const [k,r] of Object.entries(f.replies)){const key=codex?name+k:k,had=seen.get(key);if(!had||r[2]>had.r[2]){if(had)had.r=r;else{const x={r};seen.set(key,x);c.replies.push(x)}}}
    }
    for(const [id,c] of chats){
      c.prompts.sort((a,b)=>a.time-b.time);c.replies.sort((a,b)=>a.r[0]-b.r[0]);
      let i=-1,row=null,last=0,over=false;
      for(const {r:[t,model,n,effort]} of c.replies){
        let moved=false;while(i+1<c.prompts.length&&c.prompts[i+1].time<=t){i++;moved=true}
        if(moved||!row){row=i>=0?c.prompts[i]:blank(id,t,0);rows.push(row);last=row.time;over=false}
        row.tokens+=n;row.model=model||row.model;row.effort=effort||row.effort;row.project=c.cwd;
        if(t-last>GAP)over=true;if(!over)row.duration=t-row.time;last=t;
      }
    }
    return {rows,chats:ids};
  }
  return {
    sync:()=>busy??=scan().finally(()=>{busy=null}),
    // Orbitry's own rows, with this agent's replaced by the full count where its history is known.
    merge(own){
      view??=build();
      const effort=new Map(own.filter(r=>r.agent===agent&&r.effort).map(r=>[r.chat+':'+Math.round(r.time/5000),r.effort]));
      const more=view.rows.map(r=>{if(r.effort)return r;const k=Math.round(r.time/5000),e=[0,-1,1].map(d=>effort.get(r.chat+':'+(k+d))).find(Boolean);return e?{...r,effort:e}:r});
      return [...own.filter(r=>r.daily||r.agent!==agent||!view.chats.has(r.chat)),...more].sort((a,b)=>a.time-b.time);
    }
  };
}
