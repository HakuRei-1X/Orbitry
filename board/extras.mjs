// Extra models: one-off answers from any Claude or Codex model next to the two main agents. With a project folder they can work in it.
import {trimHook,trimCommand} from './trim.mjs';
import {randomBytes,randomUUID} from 'node:crypto';
// Each answer is its own process. With tools it can go on from its own earlier session (b.session), so it does not look everything up again.
import {ABOUT} from './team.mjs';import {isSub,subStep} from './kids.mjs';
import {thinkArgs,tellArgs} from './providers.mjs';
import {createSubs,claudeSubs,holdOpen,shellEnv,SLEEPS} from './subs.mjs';
import os from 'node:os';
import {capOf,answerNow} from './think.mjs';
import readline from 'node:readline';
import fs from 'node:fs';import path from 'node:path';

// ---------- a fresh start for long conversations ----------
// Every step sends the whole conversation again. Past this many tokens Claude Code writes itself a short note and goes on with
// that, also in the middle of a task. It does so 33,000 tokens before the end of its window, and takes no window under 100,000.
export const FRESH_LEAST=67000;
export const freshEnv=(env,at)=>{if(+at>=1000)env.CLAUDE_CODE_AUTO_COMPACT_WINDOW=String(Math.max(FRESH_LEAST,Math.round(+at))+33000);return env};
export const freshOf=o=>({from:+o.compact_metadata?.pre_tokens||0,to:+o.compact_metadata?.post_tokens||0});

const MODEL=/^[A-Za-z0-9][\w.:\[\]-]{0,79}$/;
const running=new Set();
// Small models can repeat one search or read for as long as they are let. Six times the same look or the same edit, with
// nothing new changed in between, is stuck. Commands are left out: running a build again is normal.
export const STUCK='Kept repeating the same step, so it was stopped.';
export function stuckWatch(limit=6,window=30){
  let last=[];
  return (tool,input)=>{
    const k=String(tool||'').toLowerCase();if(!input||typeof input!=='object'||!Object.keys(input).length||!/^(read|grep|glob|edit|multiedit|write)$/.test(k))return false;
    const key=k+JSON.stringify(input);if(/^(edit|multiedit|write)$/.test(k)&&!last.includes(key))last=[];
    last.push(key);if(last.length>window)last.shift();return last.filter(x=>x===key).length>=limit;
  };
}

import {claudeLock} from './private.mjs';
import {PC,isPc,pcStep} from './pc.mjs';
// Local agents (model local:<id>) run Claude Code on the llama.cpp model with read-only file tools.
const LOCAL_TOOLS='Read,Grep,Glob';
// A team builder may also edit files, and every role may run commands. Orbitry's gate decides about each of them.
const BUILD_TOOLS='Read,Grep,Glob,Edit,Write';
export const ENOUGH='The user\'s token limit for this reply is reached. Use no more tools. Answer now with what you have, and say plainly what is not done yet.';
export const FAILED='Too many steps in a row failed, so it was stopped.';
// Small models can also try one broken step after another. Ten failures without a single success is stuck too.
export const failWatch=(limit=10)=>{let n=0;return ok=>(n=ok===false?n+1:0)>=limit};
export const extrasBusy=()=>running.size>0;
// What a model may do. A team role decides first; without one the user's own choice (b.tools) counts. '' is chat only.
// 'check' looks and runs commands but edits nothing: planners and auditors, unless the user said Look only.
const LEVELS=['read','edit','ask'],mayOf=(b,local)=>b.role?b.look===true?'read':b.role==='builder'?'edit':'check':LEVELS.includes(b.tools)?b.tools:local?'read':'';
// Claude asks through its own input and output before it edits or runs anything, and the harness's gate decides.
const gated=(b,local)=>b.provider==='claude'&&['edit','ask','check'].includes(mayOf(b,local));
export function extraArgs(provider,model,local='',role='',pictures=[],may='',effort='',keep=null){
  // keep: {id,resume} saves this session under that id, or goes on with it. Without it nothing is saved.
  const saved=!keep?['--no-session-persistence']:keep.resume?['--resume',keep.id]:['--session-id',keep.id];
  const hard=!local&&/^(minimal|low|medium|high|xhigh|max|ultra)$/.test(effort)?effort:'',claudeHard=hard?['--effort',hard]:[];
  if(provider==='claude'&&['edit','ask','check'].includes(may))return ['-p','--output-format','stream-json','--verbose','--include-partial-messages',...(local?[]:thinkArgs()),...claudeHard,'--input-format','stream-json','--permission-prompt-tool','stdio','--permission-mode','default','--model',local||model,'--tools',(may==='check'?LOCAL_TOOLS:BUILD_TOOLS)+',Bash',...saved,'--strict-mcp-config',...claudeLock()];
  if(may==='read')role='auditor';
  if(provider==='claude')return ['-p','--output-format','stream-json','--verbose','--include-partial-messages',...(local?[]:thinkArgs()),...claudeHard,...(pictures.length||keep?.live?['--input-format','stream-json']:[]),'--model',local||model,'--tools',role==='builder'?BUILD_TOOLS:local||role?LOCAL_TOOLS:'',...(local||role?['--allowedTools',LOCAL_TOOLS]:[]),...(role==='builder'?['--permission-mode','acceptEdits']:[]),...saved,'--strict-mcp-config',...(local||role?claudeLock():[])];
  const box=role==='builder'||may==='edit'?'workspace-write':'read-only';
  // Going on with a session has no --sandbox of its own, so the same setting is passed as config.
  if(keep?.resume)return ['exec','resume','--json','--skip-git-repo-check','-c','sandbox_mode="'+box+'"','-c','model_reasoning_summary=auto',...pictures.flatMap(p=>['-i',p]),...(hard?['-c','model_reasoning_effort='+hard]:[]),'-m',model,keep.id,'-'];
  return ['exec','--json',...(keep?[]:['--ephemeral']),'--skip-git-repo-check','--sandbox',box,'-c','model_reasoning_summary=auto',...pictures.flatMap(p=>['-i',p]),...(hard?['-c','model_reasoning_effort='+hard]:[]),'-m',model,'-'];
}
// Text pieces from one JSON line of either CLI: {delta} while streaming, {final} when the answer is complete.
// How much of its context a one-step reply used. Replies with several steps add up, so those are not shown.
function claudeCtx(o){
  const u=o.usage,w=Object.values(o.modelUsage||{}).map(x=>+x?.contextWindow||0);if(!u||o.num_turns>1)return;
  const used=(u.input_tokens||0)+(u.cache_read_input_tokens||0)+(u.cache_creation_input_tokens||0)+(u.output_tokens||0);return used?{used,size:Math.max(0,...w)}:undefined;
}
export function extraEvent(provider,o){
  if(provider==='claude'){
    if(o.type==='stream_event'&&o.event?.type==='content_block_delta'&&o.event.delta?.type==='text_delta')return {delta:o.event.delta.text};
    if(o.type==='stream_event'&&o.event?.delta?.type==='thinking_delta')return {think:String(o.event.delta.thinking||'')};
    if(o.type==='stream_event'&&o.event?.type==='content_block_start'&&o.event.content_block?.type==='thinking')return {think:'\n\n'};
    if(o.type==='result')return o.is_error?{error:String(o.result||(Array.isArray(o.errors)&&o.errors.join(' '))||'Claude could not answer.')}:{final:String(o.result??''),ctx:claudeCtx(o),use:o.usage&&{in:(o.usage.input_tokens||0)+(o.usage.cache_read_input_tokens||0)+(o.usage.cache_creation_input_tokens||0),out:o.usage.output_tokens||0,cached:o.usage.cache_read_input_tokens||0}};
    return null;
  }
  const item=o.item||o.msg;
  if((o.type==='item.completed'||o.type==='item.updated')&&item?.type==='agent_message'&&typeof item.text==='string')return o.type==='item.completed'?{said:item.text}:{snapshot:item.text};
  if(o.type==='item.completed'&&item?.type==='reasoning'&&item.text)return {think:String(item.text)+'\n\n'};
  // Its count covers the whole saved session, so what earlier replies used is taken off (see extraTurn).
  if(o.type==='turn.completed'&&o.usage)return {total:{in:+o.usage.input_tokens||0,out:+o.usage.output_tokens||0,cached:+o.usage.cached_input_tokens||0}};
  if(o.type==='turn.failed'||o.type==='error')return {error:String(o.error?.message||o.message||'Codex could not answer.')};
  return null;
}
// ---------- what an edit changed, line by line, so a chat can show it next to the old code ----------
const MOSTDIFF=20000;
// Changes between two lists of lines as [' '|'-'|'+', line].
function compare(a,b){
  let s=0;while(s<a.length&&s<b.length&&a[s]===b[s])s++;
  let e=0;while(e<a.length-s&&e<b.length-s&&a[a.length-1-e]===b[b.length-1-e])e++;
  const x=a.slice(s,a.length-e),y=b.slice(s,b.length-e),mid=[],n=x.length,m=y.length;
  if(n*m>4e6)mid.push(...x.map(l=>['-',l]),...y.map(l=>['+',l]));
  else{
    const w=m+1,t=new Uint32Array((n+1)*w);
    for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)t[i*w+j]=x[i]===y[j]?t[(i+1)*w+j+1]+1:Math.max(t[(i+1)*w+j],t[i*w+j+1]);
    let i=0,j=0;while(i<n||j<m)if(i<n&&j<m&&x[i]===y[j]){mid.push([' ',x[i++]]);j++}else if(i<n&&(j>=m||t[(i+1)*w+j]>=t[i*w+j+1]))mid.push(['-',x[i++]]);else mid.push(['+',y[j++]]);
  }
  return [...a.slice(0,s).map(l=>[' ',l]),...mid,...a.slice(a.length-e).map(l=>[' ',l])];
}
export function lineDiff(before,after,from=1){
  const lines=s=>s===''?[]:s.replace(/\r\n/g,'\n').replace(/\n$/,'').split('\n'),all=compare(lines(before),lines(after)),keep=new Set(),out=[];
  let add=0,del=0;all.forEach(([k],i)=>{if(k===' ')return;k==='+'?add++:del++;for(let j=Math.max(0,i-3);j<=Math.min(all.length-1,i+3);j++)keep.add(j)});
  let l=from,r=from;for(let i=0;i<all.length;){
    if(!keep.has(i)){l++;r++;i++;continue}
    const part=[],l0=l,r0=r;for(;keep.has(i);i++){part.push(all[i].join(''));if(all[i][0]!=='+')l++;if(all[i][0]!=='-')r++}
    out.push('@@ -'+l0+','+(l-l0)+' +'+r0+','+(r-r0)+' @@',...part);
  }
  const diff=out.join('\n');return add||del?{add,del,diff:diff.length>MOSTDIFF?diff.slice(0,diff.lastIndexOf('\n',MOSTDIFF)):diff}:null;
}
// Call it before the tool runs: that is when the old file is still there. Gives {add,del,diff} or null.
export function editDiff(tool,input,cwd){
  const i=input||{},file=i.file_path||i.path||i.notebook_path;if(typeof file!=='string'||!/^(edit|multiedit|write)$/i.test(tool))return null;
  let now='';try{const p=path.resolve(cwd||'.',file);if(fs.statSync(p).size<2e6)now=fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n')}catch{}
  if(/^write$/i.test(tool))return typeof i.content==='string'?lineDiff(now.trimEnd()===i.content.replace(/\r\n/g,'\n').trimEnd()?'':now,i.content):null;
  const parts=(Array.isArray(i.edits)?i.edits:[i]).filter(e=>typeof e?.old_string==='string'&&typeof e.new_string==='string').map(e=>({old:e.old_string.replace(/\r\n/g,'\n'),put:e.new_string.replace(/\r\n/g,'\n'),all:e.replace_all===true}));if(!parts.length)return null;
  let next=now,ok=!!now;for(const e of parts){if(!e.old||!next.includes(e.old)){ok=false;break}next=e.all?next.split(e.old).join(e.put):next.replace(e.old,()=>e.put)}
  if(ok)return lineDiff(now,next);
  // The file could not be matched, or the change is already in it. Show the changed part alone.
  const each=parts.map(e=>{const at=e.put?now.indexOf(e.put):-1;return lineDiff(e.old,e.put,at<0?1:now.slice(0,at).split('\n').length)}).filter(Boolean);
  return each.length?{add:each.reduce((n,x)=>n+x.add,0),del:each.reduce((n,x)=>n+x.del,0),diff:each.map(x=>x.diff).join('\n').slice(0,MOSTDIFF)}:null;
}
// What a model is doing right now, for the live work view: {step:{id,tool,text,add?,del?}} and {stepDone:{id,ok}}.
const count=s=>typeof s==='string'&&s?s.split('\n').length:0;
// Codex names the whole shell call. People want to read the command in it.
const bare=c=>{const m=/^"?[^"]*?(?:powershell|pwsh|cmd|bash)(?:\.exe)?"?(?:\s+-NoProfile)?\s+(?:-Command|-l?c|\/c)\s+([\s\S]+)$/i.exec(String(c??''));if(!m)return c;const s=m[1].trim(),q=s[0];return s.length>1&&(q==='"'||q==="'")&&s.endsWith(q)?q==='"'?s.slice(1,-1).replace(/\\(["\\])/g,'$1'):s.slice(1,-1):s};
export function extraSteps(provider,o){
  const out=[],cut=s=>String(s??'').replace(/\s+/g,' ').slice(0,160);
  if(provider==='claude'){
    const parts=Array.isArray(o.message?.content)?o.message.content:[];
    if(o.type==='assistant')for(const c of parts)if(c.type==='tool_use'){
      const i=c.input||{},step={id:String(c.id),tool:String(c.name).slice(0,30),text:cut(i.file_path||i.pattern||i.path||i.command||'')};
      if(isPc(c.name))Object.assign(step,pcStep(c.name,i));
      if(c.name==='Edit'){step.add=count(i.new_string);step.del=count(i.old_string)}
      if(c.name==='Write')step.add=count(i.content);
      out.push({step});
    }
    if(o.type==='user')for(const c of parts)if(c.type==='tool_result')out.push({stepDone:{id:String(c.tool_use_id),ok:!c.is_error}});
    return out;
  }
  const i=o.item;if(!i||!['item.started','item.completed'].includes(o.type))return out;
  const id=String(i.id);
  if(i.type==='mcp_tool_call'&&isSub(i.tool))out.push({step:{id,...subStep(i.arguments)}});
  else if(i.type==='mcp_tool_call'&&i.server===PC)out.push({step:{id,...pcStep(i.tool,i.arguments||{})}});
  else if(i.type==='mcp_tool_call')out.push({step:{id,tool:cut(String(i.tool||'Tool')).slice(0,30),text:cut(JSON.stringify(i.arguments||{}))}});
  else if(i.type==='command_execution')out.push({step:{id,tool:'Run',text:cut(bare(i.command))}});
  else if(i.type==='file_change')out.push({step:{id,tool:'Edit',text:cut((i.changes||[]).map(c=>c.path).join(', '))}});
  else return out;
  if(o.type==='item.completed')out.push({stepDone:{id,ok:i.status!=='failed'}});
  return out;
}
const LONG=' Start a command that may take over a minute (a render, an install, long tests) with run_in_background, then do other work or end your turn: you are told when it finishes. Never wait with sleep. Put temporary files in $TMPDIR, not /tmp: only there can you open them again.';
export function extraPrompt(b,local='',again=false){
  const max=Number.isFinite(b.max)&&b.max>0?Math.min(b.max,2e6):0; // The user's own context size, in tokens.
  const lines=(Array.isArray(b.transcript)?b.transcript:[]).slice(max?-2000:-24)
    .filter(m=>m&&typeof m.who==='string'&&typeof m.text==='string').map(m=>m.who.slice(0,40)+': '+m.text.slice(0,max?200000:4000));
  let context=lines.join('\n\n');const most=max?Math.max(6000,max*3):24000;if(context.length>most)context=context.slice(-most);
  const clean=(s,n)=>typeof s==='string'?s.replace(/[\[\]\r\n]/g,' ').trim().slice(0,n):'';
  const group=clean(b.group,80),me=clean(b.name,40)||local||b.model,model=local||b.model;
  const others=(Array.isArray(b.members)?b.members:[]).map(x=>clean(x,90)).filter(x=>x&&x!==me).slice(0,12);
  const intro=group?'[You are '+me+' ('+model+') in the Orbitry group chat "'+group+'" with the user'+(others.length?' and '+others.join(', '):'')+'. Speak only as yourself, never write lines for the others. Answer the user, and build on, question or correct the others where it helps. Be brief.'+(b.role?'':' Writing @Name or @Role makes that member reply automatically, so do it only when you need their answer.')
    :'[You are '+model+', chatting with the user in Orbitry. Answer the latest message directly.';
  const may=mayOf(b,local),can=b.can?' '+b.can+']':may==='check'&&b.provider==='claude'?' You can read and search files in the current project folder and run commands (the user is asked first when a command does more than look). Use commands to check facts, for example git, tests or a build, instead of guessing or telling the user to do it. Do not change files.'+LONG+']'
    :may==='edit'||may==='ask'?' You have tools for the project folder: read, search, edit and create files, and run commands'+(b.provider==='claude'?' (the user is asked first when a command does more than look)':' in a sandbox without internet')+'. Do the work yourself instead of giving the user steps to follow. '+(local?'When you have what you need, make the edit instead of searching again. ':'')+'Use them when the user asks for work or for something you can check, instead of guessing. Stay inside that folder.'+(b.provider==='claude'?LONG:'')+']'
    :(may==='read'||may==='check')&&!local?' You can read and search files in the current project. Do not edit anything.]':'';
  return [again?'':ABOUT,typeof b.notes==='string'&&!(again&&b.known)?b.notes.trim():'',intro+(can||(local?' You can read and search files in the current project (read-only: Read, Grep, Glob). You cannot edit files or run commands.]':' Chat only: you cannot read files, run commands or use tools, so do not claim to.'+(b.cwd||b.aside?'':' This chat has no project folder. If the user wants work on files or commands, say in one short line that they choose a folder at the top of the chat first. No setting in Permissions helps without one.')+']')),
    context?(again?'[New in the conversation since your last reply]\n':'[Conversation so far]\n')+context+'\n[End of conversation]':'',
    again?'[You still have everything you read earlier in this session. Answer from it. Open a file again only when it changed or you need a part you have not seen yet.]':'',
    again&&Array.isArray(b.moved)&&b.moved.length?'[Files changed since your last reply. Read them again before you rely on them]\n'+b.moved.filter(x=>typeof x==='string').slice(0,40).map(x=>x.slice(0,200)).join('\n'):'',
    (group?'[Your turn]\n':'[Latest message from the user]\n')+String(b.text).slice(0,20000)+(b.older||'')].filter(Boolean).join('\n\n');
}

// A place of its own for each chat's temporary files, which its models may open again. Unused ones go after three days.
const SCRATCH=path.join(os.tmpdir(),'orbitry-work');let swept=false;
function scratchFor(chat){
  try{
    fs.mkdirSync(SCRATCH,{recursive:true});
    if(!swept){swept=true;for(const n of fs.readdirSync(SCRATCH)){const f=path.join(SCRATCH,n);try{if(Date.now()-fs.statSync(f).mtimeMs>3*864e5)fs.rmSync(f,{recursive:true,force:true})}catch{}}}
    const dir=path.join(SCRATCH,String(chat||'').replace(/[^\w-]/g,'').slice(0,60)||randomBytes(6).toString('hex'));fs.mkdirSync(dir,{recursive:true});const now=new Date();fs.utimesSync(dir,now,now);return dir;
  }catch{return ''}
}
const toml=v=>Array.isArray(v)?'['+v.map(toml).join(',')+']':v&&typeof v==='object'?'{'+Object.entries(v).map(([k,x])=>k+'='+toml(x)).join(',')+'}':JSON.stringify(v);
const totals=new Map(); // What each saved Codex session has used so far.
const using=new Set(); // Saved sessions somebody is answering in right now. Two at once would mix them up.
export function extraTurn(b,res,json,{spawn,kill,cfg,env,cwd,local='',pictures=[],share}){
  if(!['claude','codex'].includes(b.provider)||typeof b.model!=='string'||!MODEL.test(b.model))return json({error:'Choose a Claude or Codex model.'},400);
  if(typeof b.text!=='string'||!b.text.trim())return json({error:'Empty message.'},400);
  if(b.role!==undefined&&!['planner','builder','auditor'].includes(b.role))return json({error:'Unknown role.'},400);
  if(local&&b.provider!=='claude')return json({error:'Local agents run on Claude Code.'},400);
  if(!b.kid&&[...running].filter(p=>!p.kid).length>=6)return json({error:'Too many extra answers at once.'},429);
  const exe=b.provider==='claude'?cfg.claude_exe:cfg.codex_exe;
  const may=mayOf(b,local),old=/^[0-9a-f-]{36}$/i.test(b.session||'')&&!using.has(b.session)?b.session:'',keeps=b.keep===true&&!local&&!!may;
  // The limit pauses Claude before its next step. Codex cannot be asked in the middle of a reply.
  const limit=b.provider==='claude'&&!local&&may&&+b.limit>=1000?+b.limit:0;
  // Past the thinking limit Claude is stopped and goes on in the same session, with low effort and no more thinking.
  const cap=b.provider==='claude'&&!local?capOf(b.think):0;let capped=0,thought=0,mused='',usedUp=null;
  // Subagents, when the user switched them on. Each of their steps passes the same gate as the model's own.
  const helps=b.subs===true&&gated(b,local)&&!!share?.helper,tasks=new Map(),kids={in:0,out:0,cached:0},met=new Map();let asked=0,hold=null;
  const scratch=gated(b,local)&&share?scratchFor(b.chat):'';
  const links=gated(b,local)&&share&&b.mcp?b.mcp():null;
  // Codex gets connectors through a bridge. Only the names of the two variables are on its command line.
  const link=b.provider==='codex'&&share?b.link:null;if(link)Object.assign(env,link.env);const pc=b.pcUse;if(pc&&b.provider==='codex')Object.assign(env,pc.server.env);
  const session=resume=>keeps?{id:resume?old:randomUUID(),resume,live:!!limit||!!cap}:null;
  let keep=session(!!old),p;const args=()=>{const l=extraArgs(b.provider,b.model,local,b.role,pictures,may,capped?'low':b.effort,keep);const add=[];if(helps){const i=l.indexOf('--tools');l[i+1]+=',Agent';l.splice(i,0,...tellArgs())}if(b.provider==='claude'&&may){const i=l.indexOf('--strict-mcp-config');l.splice(i,0,...(b.more||[]).flatMap(f=>['--add-dir',f.path]),...(links?['--mcp-config',links.file]:[]))}
    // The user said yes to PC control for this message, so its steps do not ask one by one.
    if(pc&&b.provider==='claude'){const c=JSON.stringify({mcpServers:{[PC]:pc.server}}),i=l.indexOf('--mcp-config');if(i<0)l.splice(l.indexOf('--strict-mcp-config'),0,'--mcp-config',c);else l.splice(i+2,0,c);const w=l.indexOf('--allowedTools');if(w<0)l.splice(l.indexOf('--strict-mcp-config'),0,'--allowedTools','mcp__'+PC);else l.splice(w+1,1,l[w+1]+',mcp__'+PC)}
    if(b.provider==='codex'){const w=(b.more||[]).filter(f=>f.edit).map(f=>f.path);if(w.length)add.push('-c','sandbox_workspace_write.writable_roots='+JSON.stringify(w));if(+b.fresh>=1000)add.push('-c','model_auto_compact_token_limit='+Math.round(+b.fresh));if(b.trim)add.push('-c','tool_output_token_limit=5000');if(link)add.push('-c','mcp_servers.connectors='+toml({command:link.command,args:link.args,env_vars:Object.keys(link.env),default_tools_approval_mode:'approve',startup_timeout_sec:30,tool_timeout_sec:3600}));if(pc)add.push('-c','mcp_servers.'+PC+'='+toml({command:pc.server.command,args:pc.server.args,env_vars:Object.keys(pc.server.env),default_tools_approval_mode:'approve',startup_timeout_sec:30,tool_timeout_sec:300}))}l.splice(l.lastIndexOf('-m'),0,...add);return l};
  // Subagents run on the model you picked, never on a costlier one it chooses by itself.
  const begin=()=>spawn(exe,args(),{cwd,env:{...env,...shellEnv,...(scratch?{TEMP:scratch,TMP:scratch,TMPDIR:scratch,CLAUDE_CODE_TMPDIR:scratch}:{}),...(capped?{MAX_THINKING_TOKENS:'0'}:{}),...(helps?{CLAUDE_CODE_SUBAGENT_MODEL:local||b.model}:{})},windowsHide:true});
  try{p=begin()}catch{return json({error:'Could not start '+b.provider+'.'},500)}
  p.kid=!!b.kid;running.add(p);if(keep)using.add(keep.id);
  res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store','x-content-type-options':'nosniff'});
  const send=o=>{if(!res.writableEnded)res.write('data: '+JSON.stringify(o)+'\n\n')};
  let done=false,text='',err='',said='';const asks=gated(b,local)&&!!share,token=randomBytes(24).toString('hex');
  // The same questions, answers and saved permissions as the connected models have.
  const run={id:randomBytes(8).toString('hex'),chat:String(b.chat||''),mode:mayOf(b,local),cwd,more:b.more,mcp:new Set(links?.names),scratch,gates:new Map(),yes:new Set(),diffs:new Map(),over:false,send:o=>send(o)};
  const meter=limit&&keep&&share?.meter?share.meter:null;Object.assign(run,{limit:meter?limit:0,next:limit,name:String(b.name||b.model).slice(0,40),use:{in:0,out:0,cached:0},skip:0});
  link?.gated(run);b.kids?.wire({send});if(asks||meter||link)share.runs.set(token,run);if(asks||meter||link||b.before)send({run:run.id,...(b.before?{before:b.before}:{})});
  const stopSub=id=>{const t=tasks.get(id);if(!t||!p.stdin.writable)return false;p.stdin.write(JSON.stringify({type:'control_request',request_id:'sub'+(++asked),request:{subtype:'stop_task',task_id:t.id}})+'\n');return true};
  const subs=helps?createSubs(run.name,v=>{share.helper(v,()=>stopSub(v.id.slice(4)));send({sub:v})}):null;
  const over=()=>{run.over=true;b.kids?.stop();links?.done();link?.done();subs?.endAll('stopped');for(const g of run.gates.values())g.done('no');share?.runs.delete(token)};
  const finish=o=>{if(done)return;pc?.flush();done=true;over();send(o);res.end()};
  async function permit(o){
    const q=o.request||{},i=q.input||{},name=String(q.tool_name||''),tool=name.toLowerCase(),id=String(q.tool_use_id||o.request_id);
    const input=tool==='bash'?{command:i.command}:{...i,path:i.file_path??i.path};let g={allow:false,reason:'That tool is not available in Orbitry.'};
    if(helps&&/^(agent|task)$/.test(tool)){g={allow:true};i.run_in_background=false}
    else if(q.subtype==='can_use_tool')do g=await share.gate(run,{id,tool,input});while(g.wait&&!run.over);
    const put=i;
    if(p.stdin.writable)p.stdin.write(JSON.stringify({type:'control_response',response:{subtype:'success',request_id:o.request_id,response:g.allow?{behavior:'allow',updatedInput:put}:{behavior:'deny',message:g.reason||'Not allowed.'}}})+'\n');
  }
  // Every step passes here first when there is a limit.
  async function step(o){
    if(o.request.callback_id==='trim'){const x=trimCommand(o.request.input);if(p.stdin.writable)p.stdin.write(JSON.stringify({type:'control_response',response:{subtype:'success',request_id:o.request_id,response:x?.put||{}}})+'\n');if(x)send({trim:{n:x.n,tokens:x.tokens}});return}
    // Claude runs a plain sleep without asking, so waiting that way is stopped here.
    if(o.request.callback_id==='sleep'){const no=hold?.shells()&&+/\bsleep\s+(\d+)/.exec(o.request.input?.tool_input?.command)?.[1]>=15;if(p.stdin.writable)p.stdin.write(JSON.stringify({type:'control_response',response:{subtype:'success',request_id:o.request_id,response:no?{hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'deny',permissionDecisionReason:SLEEPS}}:{}}})+'\n');return}
    const go=await meter(run);
    if(p.stdin.writable)p.stdin.write(JSON.stringify({type:'control_response',response:{subtype:'success',request_id:o.request_id,response:go?{}:{hookSpecificOutput:{hookEventName:'PreToolUse',permissionDecision:'deny',permissionDecisionReason:ENOUGH}}}})+'\n');
  }
  const stop=()=>{if(p.exitCode===null)kill(p)},stuck=stuckWatch(),failing=failWatch();
  res.once('close',()=>{over();if(!done)stop()});
  if(pc){pc.onShot=shot=>send({shot});pc.onStop=()=>{stop();finish({error:'You stopped PC control.'})}}
  const mins=asks||link||pc?60:mayOf(b,local)==='edit'||b.role?20:local?10:5;
  const timer=setTimeout(()=>{stop();finish({error:'No answer within '+mins+' minutes.'})},mins*60000);
  const listen=()=>{
  const live=asks||!!meter||!!cap&&!!keep;let steps=0,making='',beat=0;const q=p;hold=holdOpen(()=>q.stdin.end());
  p.on('error',()=>finish({error:'Could not start '+b.provider+'.'}));
  p.stdin.on('error',()=>{});const prompt=capped?(keep?'':extraPrompt(b,local)+'\n\n')+answerNow(mused):keep?.resume?extraPrompt({...b,transcript:b.since},local,true):extraPrompt(b,local);
  const cuts=live&&b.provider==='claude'&&b.trim;
  if(meter||cuts||asks)p.stdin.write(JSON.stringify({type:'control_request',request_id:'limit',request:{subtype:'initialize',hooks:{...(meter||asks?{PreToolUse:[...(meter?[{matcher:null,hookCallbackIds:['limit'],timeout:3600}]:[]),...(asks?[{matcher:'Bash',hookCallbackIds:['sleep']}]:[])]}:{}),...(cuts?{PostToolUse:[trimHook]}:{})}}})+'\n');
  // Claude takes pictures inside the message, Codex as files on its command line.
  p.stdin[live?'write':'end'](b.provider==='claude'&&(pictures.length||live)?JSON.stringify({type:'user',message:{role:'user',content:[...(pictures.length&&!(capped&&keep)?b.images:[]).map(u=>({type:'image',source:{type:'base64',media_type:'image/jpeg',data:u.slice(u.indexOf(',')+1)}})),{type:'text',text:prompt}]}})+'\n':prompt);
  p.stderr.on('data',d=>{err=(err+d).slice(-600)});
  readline.createInterface({input:p.stdout}).on('line',l=>{
    let o;try{o=JSON.parse(l)}catch{return}
    if(live&&o.type==='control_request')return void (o.request?.subtype==='hook_callback'?step(o):permit(o)).catch(()=>stop());
    // Subagents and long commands in the background go on after the first answer.
    if(live){if(capped===1&&o.type==='result')hold.end();else hold.line(o);if(o.type==='result'&&hold.waiting&&hold.shells())send({note:'A command is still running. It goes on when that is done…'})}
    if(subs)claudeSubs(subs,tasks,o);
    if(o.parent_tool_use_id)return kid(o);
    if(capped===1)return;
    if(cap&&!capped&&thinks(o))return;
    if(keep&&(o.type==='thread.started'||o.type==='system'&&o.subtype==='init')){const id=o.thread_id||o.session_id;if(/^[0-9a-f-]{36}$/i.test(id||'')){using.delete(keep.id);using.add(keep.id=id);send({session:id})}}
    count(o);
    if(o.type==='system'&&o.subtype==='status'&&o.status==='compacting')send({note:'Making a fresh start…'});
    if(o.type==='system'&&o.subtype==='compact_boundary')send({fresh:freshOf(o)});
    else if(o.type==='item.completed'&&/^context_?compaction$/i.test(o.item?.type||''))send({fresh:{}});
    // Writing a long edit takes a while. Say so, or it looks as if nothing happens.
    if(o.event?.type==='content_block_start')making=o.event.content_block?.type==='tool_use'?String(o.event.content_block.name).slice(0,30):'';
    if(making&&(o.event?.type==='content_block_start'||o.event?.delta?.type==='input_json_delta'&&Date.now()-beat>1500)){beat=Date.now();send({making})}
    if(o.type==='stream_event'&&o.event?.type==='message_start'&&text&&!text.endsWith('\n\n')){text+='\n\n';send({delta:'\n\n'})}
    for(const x of extraSteps(b.provider,o)){steps++;if(subs&&/^(Agent|Task)$/.test(x.step?.tool||''))continue;const c=x.step&&o.message?.content?.find?.(c=>c?.id===x.step.id);if(c)Object.assign(x.step,editDiff(c.name,c.input,cwd));send(x);if(c&&stuck(c.name,c.input)){finish({error:STUCK});return stop()}if(x.stepDone&&failing(x.stepDone.ok)){finish({error:FAILED});return stop()}}
    const e=extraEvent(b.provider,o);if(!e)return;
    if(e.use){if(usedUp)for(const k of ['in','out','cached'])if(e.use[k]!==undefined)e.use[k]+=usedUp[k]||0;for(const k of ['in','out','cached'])if(kids[k])e.use[k]=(e.use[k]||0)+kids[k];send({use:e.use})}
    if(!local&&(e.ctx||e.use&&run.last)){const size=Math.max(0,...Object.values(o.modelUsage||{}).map(x=>+x?.contextWindow||0));send({ctx:e.ctx||{used:run.last+(run.lastOut||0),size}})}
    if(e.total){const was=keep&&totals.get(keep.id),n=e.total;if(keep)totals.set(keep.id,n);if(!keep?.resume)send({use:n});else if(was)send({use:n.in>=was.in?{in:n.in-was.in,out:Math.max(0,n.out-was.out),cached:Math.max(0,n.cached-was.cached)}:n});return}
    // Codex can say several things in one reply: a note, then work, then the answer. All of it stays, in order.
    if(e.said!==undefined||e.snapshot!==undefined){const all=said+(e.said??e.snapshot);if(all.startsWith(text)&&all.length>text.length)send({delta:all.slice(text.length)});if(e.said!==undefined){text=all;said=all.trim()?all+'\n\n':''}else if(all.startsWith(text))text=all;return}
    if(e.think!==undefined)send({think:e.think});
    else if(e.delta){text+=e.delta;send({delta:e.delta})}
    else if(e.final!==undefined){if(e.final.startsWith(text)&&e.final.length>text.length)send({delta:e.final.slice(text.length)});text=e.final.length>=text.length?e.final:text}
    else if(e.error)err=e.error;
  });
  p.on('close',code=>{running.delete(p);if(keep)using.delete(keep.id);
    if(capped===1&&!done){capped=2;err='';usedUp={...run.use};for(const k in kids)kids[k]=0;if(keep)keep={...keep,resume:true};try{p=begin()}catch{return finish({error:'Could not start '+b.provider+'.'})}running.add(p);if(keep)using.add(keep.id);return listen()}
    // The saved session is gone or cannot be used: start over with the whole conversation.
    if(!done&&keep?.resume&&!text.trim()&&!steps&&/conversation|session|thread|rollout|tool_use|not found/i.test(err)){err='';keep=session(false);try{p=begin()}catch{return finish({error:'Could not start '+b.provider+'.'})}running.add(p);using.add(keep.id);return listen()}
    clearTimeout(timer);
    if(text.trim())finish({done:true,text:text.trim()});
    else finish({error:(err.trim().split('\n').filter(Boolean).pop()||b.provider+' exited with code '+code).slice(0,300)})});
  };
  // Counts the thinking of the whole reply. True when it was just stopped.
  function thinks(o){
    if(o.type==='system'&&o.subtype==='thinking_tokens')thought+=+o.estimated_tokens_delta||0;
    if(o.type==='stream_event'&&o.event?.delta?.type==='thinking_delta')mused+=o.event.delta.thinking||'';
    if(Math.max(thought,Math.ceil(mused.length/4))<cap)return false;
    capped=1;run.use.out+=thought;send({capped:Math.max(thought,Math.ceil(mused.length/4))});send({note:'Answering now…'});
    // A saved session is ended properly, so that it can go on. Otherwise there is nothing to keep.
    if(keep&&p.stdin.writable){p.stdin.write(JSON.stringify({type:'control_request',request_id:'cap',request:{subtype:'interrupt'}})+'\n');const q=p;setTimeout(()=>{if(q.exitCode===null&&capped===1)kill(q)},6000).unref()}else kill(p);
    return true;
  }
  // What a subagent used counts for this reply too. A message can be told in parts, so only what is new is added.
  function kid(o){
    const m=o.type==='assistant'&&o.message,u=m&&m.usage;if(!u||!m.id)return;const now={in:(u.input_tokens||0)+(u.cache_read_input_tokens||0)+(u.cache_creation_input_tokens||0),out:u.output_tokens||0,cached:u.cache_read_input_tokens||0},was=met.get(m.id)||{in:0,out:0,cached:0};
    for(const k of ['in','out','cached']){const more=Math.max(0,now[k]-was[k]);kids[k]+=more;run.use[k]+=more;was[k]+=more}met.set(m.id,was);send({use:{...run.use}});
  }
  // What this reply has used so far. Each step sends the conversation again, so it adds up.
  function count(o){
    const e=o.type==='stream_event'?o.event:null,u=e?.type==='message_start'?e.message?.usage:null;
    if(u){const all=(u.input_tokens||0)+(u.cache_read_input_tokens||0)+(u.cache_creation_input_tokens||0);run.use.in+=all;if(keep?.resume)run.skip+=Math.min(all,Math.max(0,(+b.had||0)-10000)); // What it remembers comes along with every step, cheaply. The limit is about this reply.
      run.use.cached+=u.cache_read_input_tokens||0;run.last=all;if(!local&&all)send({use:{...run.use}})}
    if(e?.type==='message_delta'&&e.usage?.output_tokens){run.lastOut=e.usage.output_tokens;run.use.out+=e.usage.output_tokens}
  }
  listen();
}
