// Long tool results are read again at every step. Here they become the start, the lines with errors and the end.
// The full output stays in a file on this PC, and the model is told where.
import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';
const BAD=/\b(errors?|fail(ed|ures?|ing)?|exception|fatal|warnings?|panic|cannot|not found|undefined|denied)\b|not ok|[✗✘✕×]/i;
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,16);
export function shorten(text,where){
  let a=text.slice(0,1200),b=text.slice(-2000);
  if(a.includes('\n'))a=a.slice(0,a.lastIndexOf('\n'));if(b.includes('\n'))b=b.slice(b.indexOf('\n')+1);
  const mid=text.slice(a.length,text.length-b.length).split('\n').filter(l=>l.trim()),bad=[...new Set(mid.filter(l=>BAD.test(l)).map(l=>l.trim().slice(0,240)))];
  // The first problems usually cause the rest, and the last ones are the newest.
  const show=bad.length>16?[...bad.slice(0,11),'… '+(bad.length-16)+' more like these …',...bad.slice(-5)]:bad;
  return a+'\n\n[Orbitry left out '+mid.length+' lines here to save tokens. '+(where?'Full output: '+where+' (search or read only the part you need).':'Run it again if you need them.')+']\n'+(show.length?'[Lines left out that mention a problem:]\n'+show.join('\n')+'\n[End of those lines]\n':'')+'\n'+b;
}
// Saved under a name made from its content, so the same output is saved once. Returns '' when it cannot be saved.
function save(dir,text){try{const f=path.join(dir,'output-'+hash(text)+'.txt');fs.mkdirSync(dir,{recursive:true});if(!fs.existsSync(f))fs.writeFileSync(f,text);return f}catch{return ''}}
export function sweep(dir,days=14){try{for(const d of fs.readdirSync(dir,{withFileTypes:true})){if(!d.isDirectory()||d.isSymbolicLink())continue;const at=path.join(dir,d.name);for(const f of fs.readdirSync(at)){const p=path.join(at,f);if(/^output-[0-9a-f]{16}\.txt$/.test(f)&&Date.now()-fs.statSync(p).mtimeMs>days*864e5)fs.unlinkSync(p)}if(!fs.readdirSync(at).length)fs.rmdirSync(at)}}catch{}}

const READS=/(^|[;&|(]\s*)\s*(cat|sed|head|tail|type|gc|get-content|awk|jq|git\s+(show|diff|blame))\b/i; // It asked for exactly this text.
const COMMAND=8000; // Command output from this many characters on is shortened.

// ---------- local and connected models ----------
// Long command output is shortened before the model sees it, so nothing already sent changes. Other old results are only
// touched when that clearly pays: changing them makes the service read everything after them again at full price.
const LONG=4000,NEWEST=4,ENOUGH=16000,done=new Map();
const plain=c=>typeof c==='string'?c:Array.isArray(c)&&c.length&&c.every(x=>typeof x?.text==='string')?c.map(x=>x.text).join('\n'):null;
export function trimOld(b,dir){
  const chat=Array.isArray(b.messages),list=chat?b.messages:Array.isArray(b.input)?b.input:[],calls=new Map(),found=[];let n=0,cut=0;
  const put=(x,s)=>{if(chat)x.m.content=typeof x.m.content==='string'?s:[{type:'text',text:s}];else x.m.output=s;x.text=s};
  const shrink=(x,s)=>{if(s.length>=x.text.length)return;if(!done.has(x.key)){n++;cut+=x.text.length-s.length}done.delete(x.key);done.set(x.key,s);if(done.size>4000)done.delete(done.keys().next().value);put(x,s)};
  list.forEach((m,at)=>{
    if(chat)for(const c of m?.tool_calls||[])calls.set(c.id,c.function);else if(m?.type==='function_call')calls.set(m.call_id,m);
    if(chat?m?.role!=='tool':m?.type!=='function_call_output')return;
    const id=chat?m.tool_call_id:m.call_id,text=plain(chat?m.content:m.output),c=calls.get(id),x={m,at,text,tool:c?.name||'',key:text?dir+'|'+id+'|'+hash(text):''};found.push(x);
    if(!text||x.tool!=='bash'||text.length<COMMAND)return;
    let command='';try{command=String(JSON.parse(c.arguments).command||'')}catch{}
    if(READS.test(command))return;
    const f=save(dir,text);if(f){shrink(x,done.get(x.key)||shorten(text,f));x.key=''}
  });
  const open=[];for(const x of found.slice(0,-NEWEST)){if(!x.key||x.text.length<LONG)continue;const s=done.get(x.key);if(s)put(x,s);else open.push(x)}
  const size=list.map(m=>JSON.stringify(m).length),after=[];let sum=0,from=-1;for(let i=size.length-1;i>=0;i--){after[i]=sum;sum+=size[i]}
  // Worth it when what goes is at least twice what has to be read again: paid back after about five steps.
  for(let i=open.length-1,g=0;i>=0;i--){g+=open[i].text.length-500;if(g>=ENOUGH&&g>=(after[open[i].at]-g)*2)from=i}
  if(from>=0)for(const x of open.slice(from))shrink(x,x.text.slice(0,300)+'\n\n[Orbitry left out the rest of this older result to save tokens. '+(x.tool==='read'?'Read the file again':'Do it again')+' if you need it.]');
  return n?{n,tokens:Math.round(cut/4)}:null;
}

// ---------- Claude Code ----------
// Claude Code asks after each command, before the model sees the output, so nothing already sent changes.
export const trimHook={matcher:'Bash|PowerShell',hookCallbackIds:['trim'],timeout:30};
export function trimCommand(i){
  const r=i?.tool_response,out=r?.stdout;if(typeof out!=='string'||r.isImage||out.length<COMMAND||READS.test(String(i.tool_input?.command||'')))return null;
  try{
    let where=r.persistedOutputPath,text=out;
    if(where){if(fs.statSync(where).size>2e7)return null;text=fs.readFileSync(where,'utf8')}
    // Claude Code's own folder for long output of this chat: it may read there, and it cleans up there.
    else if(/\.jsonl$/i.test(i.transcript_path||''))where=save(path.join(i.transcript_path.replace(/\.jsonl$/i,''),'tool-results'),text);
    if(!where)return null;
    const {persistedOutputPath,persistedOutputSize,...rest}=r,short=shorten(text,where);if(short.length>=text.length)return null;
    return {put:{hookSpecificOutput:{hookEventName:'PostToolUse',updatedToolOutput:{...rest,stdout:short}}},n:1,tokens:persistedOutputPath?0:Math.round((out.length-short.length)/4)};
  }catch{return null}
}
