// Extra models in Agents Unified: one-off, chat-only answers from any Claude or Codex model next to the two main agents.
// No tools, no files, no saved session: each answer is a fresh process that only sees the transcript the board sends.
import {ABOUT} from './team.mjs';
import {thinkArgs} from './providers.mjs';
import readline from 'node:readline';

const MODEL=/^[A-Za-z0-9][\w.:\[\]-]{0,79}$/;
const running=new Set();

// Local agents (model local:<id>) run Claude Code on the llama.cpp model with read-only file tools.
const LOCAL_TOOLS='Read,Grep,Glob';
// A team builder may also edit files. acceptEdits keeps those edits inside the project folder; it still cannot run commands.
const BUILD_TOOLS='Read,Grep,Glob,Edit,Write';
export const extrasBusy=()=>running.size>0;
export function extraArgs(provider,model,local='',role='',pictures=[]){
  if(provider==='claude')return ['-p','--output-format','stream-json','--verbose','--include-partial-messages',...(local?[]:thinkArgs()),...(pictures.length?['--input-format','stream-json']:[]),'--model',local||model,'--tools',role==='builder'?BUILD_TOOLS:local||role?LOCAL_TOOLS:'',...(local||role?['--allowedTools',LOCAL_TOOLS]:[]),...(role==='builder'?['--permission-mode','acceptEdits']:[]),'--no-session-persistence','--strict-mcp-config'];
  return ['exec','--json','--ephemeral','--skip-git-repo-check','--sandbox',role==='builder'?'workspace-write':'read-only','-c','model_reasoning_summary=auto',...pictures.flatMap(p=>['-i',p]),'-m',model,'-'];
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
    if(o.type==='result')return o.is_error?{error:String(o.result||'Claude could not answer.')}:{final:String(o.result??''),ctx:claudeCtx(o)};
    return null;
  }
  const item=o.item||o.msg;
  if((o.type==='item.completed'||o.type==='item.updated')&&item?.type==='agent_message'&&typeof item.text==='string')return o.type==='item.completed'?{final:item.text}:{snapshot:item.text};
  if(o.type==='item.completed'&&item?.type==='reasoning'&&item.text)return {think:String(item.text)+'\n\n'};
  if(o.type==='turn.failed'||o.type==='error')return {error:String(o.error?.message||o.message||'Codex could not answer.')};
  return null;
}
// What a model is doing right now, for the live work view: {step:{id,tool,text,add?,del?}} and {stepDone:{id,ok}}.
const count=s=>typeof s==='string'&&s?s.split('\n').length:0;
export function extraSteps(provider,o){
  const out=[],cut=s=>String(s??'').replace(/\s+/g,' ').slice(0,160);
  if(provider==='claude'){
    const parts=Array.isArray(o.message?.content)?o.message.content:[];
    if(o.type==='assistant')for(const c of parts)if(c.type==='tool_use'){
      const i=c.input||{},step={id:String(c.id),tool:String(c.name).slice(0,30),text:cut(i.file_path||i.pattern||i.path||i.command||'')};
      if(c.name==='Edit'){step.add=count(i.new_string);step.del=count(i.old_string)}
      if(c.name==='Write')step.add=count(i.content);
      out.push({step});
    }
    if(o.type==='user')for(const c of parts)if(c.type==='tool_result')out.push({stepDone:{id:String(c.tool_use_id),ok:!c.is_error}});
    return out;
  }
  const i=o.item;if(!i||!['item.started','item.completed'].includes(o.type))return out;
  const id=String(i.id);
  if(i.type==='command_execution')out.push({step:{id,tool:'Run',text:cut(i.command)}});
  else if(i.type==='file_change')out.push({step:{id,tool:'Edit',text:cut((i.changes||[]).map(c=>c.path).join(', '))}});
  else return out;
  if(o.type==='item.completed')out.push({stepDone:{id,ok:i.status!=='failed'}});
  return out;
}
export function extraPrompt(b,local=''){
  const max=Number.isFinite(b.max)&&b.max>0?Math.min(b.max,2e6):0; // The user's own context size, in tokens.
  const lines=(Array.isArray(b.transcript)?b.transcript:[]).slice(max?-2000:-24)
    .filter(m=>m&&typeof m.who==='string'&&typeof m.text==='string').map(m=>m.who.slice(0,40)+': '+m.text.slice(0,max?200000:4000));
  let context=lines.join('\n\n');const most=max?Math.max(6000,max*3):24000;if(context.length>most)context=context.slice(-most);
  const clean=(s,n)=>typeof s==='string'?s.replace(/[\[\]\r\n]/g,' ').trim().slice(0,n):'';
  const group=clean(b.group,80),me=clean(b.name,40)||local||b.model,model=local||b.model;
  const others=(Array.isArray(b.members)?b.members:[]).map(x=>clean(x,40)).filter(x=>x&&x!==me).slice(0,12);
  const intro=group?'[You are '+me+' ('+model+') in the Tandem group chat "'+group+'" with the user'+(others.length?' and '+others.join(', '):'')+'. Speak only as yourself, never write lines for the others. Answer the user, and build on, question or correct the others where it helps. Be brief.'+(b.role?'':' Writing @Name makes that member reply automatically, so do it only when you need their answer.')
    :'[You are '+model+', chatting with the user in Tandem. Answer the latest message directly.';
  const can=b.can?' '+b.can+']':b.role==='builder'?' You can read, search, edit and create files in the current project folder.'+(b.provider==='claude'?' You cannot run commands.':'')+']'
    :b.role?' You can read and search files in the current project. Do not edit anything.]':'';
  return [ABOUT,typeof b.notes==='string'?b.notes.trim():'',intro+(can||(local?' You can read and search files in the current project (read-only: Read, Grep, Glob). You cannot edit files or run commands.]':' Chat only: you cannot read files, run commands or use tools, so do not claim to.]')),
    context?'[Conversation so far]\n'+context+'\n[End of conversation]':'',
    (group?'[Your turn]\n':'[Latest message from the user]\n')+String(b.text).slice(0,20000)].filter(Boolean).join('\n\n');
}

export function extraTurn(b,res,json,{spawn,kill,cfg,env,cwd,local='',pictures=[]}){
  if(!['claude','codex'].includes(b.provider)||typeof b.model!=='string'||!MODEL.test(b.model))return json({error:'Choose a Claude or Codex model.'},400);
  if(typeof b.text!=='string'||!b.text.trim())return json({error:'Empty message.'},400);
  if(b.role!==undefined&&!['planner','builder','auditor'].includes(b.role))return json({error:'Unknown role.'},400);
  if(local&&b.provider!=='claude')return json({error:'Local agents run on Claude Code.'},400);
  if(running.size>=6)return json({error:'Too many extra answers at once.'},429);
  const exe=b.provider==='claude'?cfg.claude_exe:cfg.codex_exe;
  let p;try{p=spawn(exe,extraArgs(b.provider,b.model,local,b.role,pictures),{cwd,env,windowsHide:true})}catch{return json({error:'Could not start '+b.provider+'.'},500)}
  running.add(p);
  res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store','x-content-type-options':'nosniff'});
  const send=o=>{if(!res.writableEnded)res.write('data: '+JSON.stringify(o)+'\n\n')};
  let done=false,text='',err='';
  const finish=o=>{if(done)return;done=true;send(o);res.end()};
  const stop=()=>{if(p.exitCode===null)kill(p)};
  res.once('close',()=>{if(!done)stop()});
  const mins=b.role?20:local?10:5;
  const timer=setTimeout(()=>{stop();finish({error:'No answer within '+mins+' minutes.'})},mins*60000);
  p.on('error',()=>finish({error:'Could not start '+b.provider+'.'}));
  p.stdin.on('error',()=>{});const prompt=extraPrompt(b,local);
  // Claude takes pictures inside the message, Codex as files on its command line.
  p.stdin.end(b.provider==='claude'&&pictures.length?JSON.stringify({type:'user',message:{role:'user',content:[...b.images.map(u=>({type:'image',source:{type:'base64',media_type:'image/jpeg',data:u.slice(u.indexOf(',')+1)}})),{type:'text',text:prompt}]}})+'\n':prompt);
  p.stderr.on('data',d=>{err=(err+d).slice(-600)});
  readline.createInterface({input:p.stdout}).on('line',l=>{
    let o;try{o=JSON.parse(l)}catch{return}
    for(const x of extraSteps(b.provider,o))send(x);
    const e=extraEvent(b.provider,o);if(!e)return;
    if(e.ctx&&!local)send({ctx:e.ctx});
    if(e.think!==undefined)send({think:e.think});
    else if(e.delta){text+=e.delta;send({delta:e.delta})}
    else if(e.snapshot&&e.snapshot.startsWith(text)&&e.snapshot.length>text.length){send({delta:e.snapshot.slice(text.length)});text=e.snapshot}
    else if(e.final!==undefined){if(e.final.startsWith(text)&&e.final.length>text.length)send({delta:e.final.slice(text.length)});text=e.final.length>=text.length?e.final:text}
    else if(e.error)err=e.error;
  });
  p.on('close',code=>{clearTimeout(timer);running.delete(p);
    if(text)finish({done:true,text});
    else finish({error:(err.trim().split('\n').filter(Boolean).pop()||b.provider+' exited with code '+code).slice(0,300)})});
}
export function stopExtras(kill){for(const p of running)kill(p)}
