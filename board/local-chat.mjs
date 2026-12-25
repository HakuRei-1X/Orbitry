import {ABOUT} from './team.mjs';
import {modelFetch} from './core.mjs';
﻿import {toolStream,tools} from './tool-loop.mjs';
import {capOf,capThinking} from './think.mjs';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';

import {spawn,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {existsSync,readFileSync,writeFileSync,renameSync,statSync,readdirSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {setTimeout as delay} from 'node:timers/promises';
import {managed,policy,HOME,engine,deviceArgs,fitCtx,installedEngines} from './gpu.mjs';

// Only Orbitry's own llama.cpp install (gpu.mjs: CUDA for NVIDIA, Vulkan/ROCm for AMD). Never launch a command supplied by a client.
const home=HOME;
// ctx: q8_0 KV cache halves its memory, so both fit 16 GB VRAM with room for Claude Code/Codex system prompts.
// agent: good enough at tool calls to drive Claude Code / Codex (tested: Qwen3-4B yes, Hermes-3-8B ignores tools there).
// minVram: only offered as the default agent model on cards with at least this much memory (MB).
const builtIn=[
  {id:'Qwen3-4B',port:1234,weights:'Qwen3-4B-Q4_K_M.gguf',ctx:65536,agent:true},
  {id:'Hermes-3-8B',port:1235,weights:'Hermes-3-Llama-3.1-8B.Q6_K.gguf',ctx:32768,agent:false},
  {id:'Qwen3-14B',port:1236,weights:'Qwen3-14B-Q4_K_M.gguf',ctx:32768,agent:true,minVram:12000}
].map(m=>({...m,origin:'http://127.0.0.1:'+m.port}));
// Built-in models plus the user's own (custom-models.json in the models folder). Mutated in place so every importer sees changes.
export const models=[...builtIn];
export const weightsPath=m=>path.isAbsolute(m.weights||'')?m.weights:home+'/'+m.weights;
export const installedModels=()=>models.filter(m=>m.endpoint||managed()&&installedEngines().length&&existsSync(weightsPath(m)));

// ---------- bring your own model ----------
// gguf: any .gguf file on this PC, served by Orbitry's own llama-server on ports 1240-1299.
// endpoint: a local OpenAI-compatible server (Ollama, LM Studio, vLLM...) on this PC. Agent panels need it to speak
// the Anthropic /v1/messages (Claude) or /v1/responses (Codex) API too; plain Local chat only needs /v1/chat/completions.
const customFile=()=>home+'/custom-models.json';
const ID=/^[A-Za-z0-9][\w.:-]{0,59}$/;
function loadCustom(){
  let list=[];try{list=JSON.parse(readFileSync(customFile(),'utf8'))}catch{}
  models.splice(builtIn.length,Infinity,...(Array.isArray(list)?list:[]).filter(m=>m&&ID.test(m.id)).map(m=>m.endpoint
    ?{id:m.id,custom:true,endpoint:true,origin:m.origin,upstream:m.upstream,agent:!!m.agent}
    :{id:m.id,custom:true,port:m.port,weights:m.weights,ctx:m.ctx||16384,agent:!!m.agent,origin:'http://127.0.0.1:'+m.port}));
}
function saveCustom(){
  const list=models.slice(builtIn.length).map(m=>m.endpoint?{id:m.id,endpoint:true,origin:m.origin,upstream:m.upstream,agent:m.agent}:{id:m.id,port:m.port,weights:m.weights,ctx:m.ctx,agent:m.agent});
  writeFileSync(customFile()+'.tmp',JSON.stringify(list,null,1));renameSync(customFile()+'.tmp',customFile());
}
loadCustom();
const loopback=base=>{
  let u;try{u=new URL(base)}catch{return null}
  return u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname)&&u.port&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/(?:v1\/?)?$/.test(u.pathname)?u.origin:null;
};
const view=m=>({id:m.id,custom:!!m.custom,kind:m.endpoint?'endpoint':'gguf',agent:!!m.agent,installed:installedModels().includes(m),
  ...(m.endpoint?{base:m.origin+'/v1',upstream:m.upstream}:{file:m.weights,port:m.port,ctx:m.ctx}),...(m.minVram?{minVram:m.minVram}:{})});
// .gguf files in the usual places: Orbitry's models folder and LM Studio's. Ollama stores blobs, so add Ollama as an endpoint.
function scan(){
  const roots=[home,path.join(os.homedir(),'.lmstudio','models'),path.join(os.homedir(),'.cache','lm-studio','models')],out=[];
  const walk=(dir,depth)=>{let ents=[];try{ents=readdirSync(dir,{withFileTypes:true})}catch{return}
    for(const e of ents){const p=path.join(dir,e.name);
      if(e.isDirectory()&&depth<4&&!/^(runtime|cache|downloads)/.test(e.name))walk(p,depth+1);
      else if(e.isFile()&&/\.gguf$/i.test(e.name)&&!/mmproj/i.test(e.name)){
        const full=p.replaceAll('\\','/'),size=statSync(p).size;
        if(size>1e8&&!models.some(m=>!m.endpoint&&weightsPath(m).toLowerCase()===full.toLowerCase()))out.push({path:full,gb:+(size/1e9).toFixed(1)});
      }}};
  for(const r of roots)walk(r,0);
  return out.slice(0,200);
}
export function localModels(b={}){
  switch(b.action){
    case 'list':return {models:models.map(view)};
    case 'scan':return {files:scan()};
    case 'remove':{
      const i=models.findIndex(m=>m.custom&&m.id===b.id);if(i<0)return {error:'Only models you added can be removed.'};
      models.splice(i,1);saveCustom();return {ok:true};
    }
    case 'add':{
      const id=String(b.id||'').trim();
      if(!ID.test(id))return {error:'Name: letters, numbers, dot, dash, colon or underscore, up to 60.'};
      if(models.some(m=>m.id.toLowerCase()===id.toLowerCase()))return {error:'That name is already used.'};
      const agent=b.agent!==false;
      if(b.kind==='endpoint'){
        const origin=loopback(b.base);if(!origin)return {error:'Use a local address such as http://127.0.0.1:11434/v1.'};
        if(builtIn.some(m=>m.origin===origin)||models.some(m=>!m.endpoint&&m.origin===origin))return {error:'That port belongs to a Orbitry model.'};
        const upstream=String(b.model||'').trim();if(!upstream||upstream.length>200)return {error:'Enter the model name the server uses.'};
        models.push({id,custom:true,endpoint:true,origin,upstream,agent});
      }else{
        const file=String(b.path||'').replaceAll('\\','/');
        if(!path.isAbsolute(file)||!/\.gguf$/i.test(file))return {error:'Choose a .gguf file.'};
        let size=0;try{size=statSync(file).size}catch{}
        if(size<1e8)return {error:'That file was not found or is too small to be a model.'};
        const used=new Set(models.map(m=>m.port));let port=1240;while(used.has(port)&&port<1300)port++;
        if(port>=1300)return {error:'Too many models. Remove one first.'};
        const ctx=[8192,16384,32768,65536].includes(b.ctx)?b.ctx:16384;
        models.push({id,custom:true,port,weights:file,ctx,agent,origin:'http://127.0.0.1:'+port});
      }
      saveCustom();return {model:view(models.at(-1))};
    }
    default:return {error:'Unknown action.'};
  }
}
const starting=new Map();
// Start the model server if it is not answering yet. Safe to call before every request.
export async function ensureModel(spec){
  if(spec.endpoint)return;
  if(!managed())throw Error('Connection only. Select a connected server.');
  try{const r=await fetch(spec.origin+'/health',{redirect:'error',signal:AbortSignal.timeout(1500)});await r.body?.cancel();if(r.ok)return}catch{}
  if(!starting.has(spec.id))starting.set(spec.id,startModel(spec).finally(()=>starting.delete(spec.id)));
  await starting.get(spec.id);
}
// Load a model before it is needed (while the user types, or while a team plans), so the first reply starts at once.
export async function warmModel(id){
  const spec=installedModels().find(m=>m.id===id);if(!spec)return {error:'Not installed.'};
  if(spec.endpoint)return {ok:true};
  await ensureModel(spec);
  const p=await fetch(spec.origin+'/props',{redirect:'error',signal:AbortSignal.timeout(3000)}).then(r=>r.json()).catch(()=>({}));
  if(p.is_sleeping===true){const r=await fetch(spec.origin+'/v1/chat/completions',{method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({model:spec.id,messages:[{role:'user',content:'hi'}],max_tokens:1}),signal:AbortSignal.timeout(60000)});await r.body?.cancel()}
  return {ok:true};
}
async function startModel(spec){
  const {id,port,origin,ctx}=spec,weights=weightsPath(spec);
  // Thinking stays available (agents need it); plain chats switch it off per request.
  // --cache-disk keeps long prompts (agent system prompts) on disk, so they load instantly even after a restart.
  // deviceArgs: every real GPU of the PC (two NVIDIA cards are split by their memory), engine picked in gpu.mjs.
  if(!managed())throw Error('Connection only');
  const requested=JSON.stringify(policy());
  const {exe}=await engine(); if(!exe)throw Error('no local AI engine installed');
  // Up to 4 requests at once share one copy of the model and one context pool, so this takes no extra graphics memory.
  const room=await fitCtx(ctx),slots=Math.max(1,Math.min(4,Math.floor(room/16384)));
  const args=['-m',weights,'--alias',id,'--host','127.0.0.1','--port',String(port),
    '--cors-origins','localhost','--offline','--no-ui','--parallel',String(slots),...(slots>1?['--kv-unified']:[]),'--ctx-size',String(room),'-fa','on','-ctk','q8_0','-ctv','q8_0',
    '--cache-disk',home+'/cache','--cache-disk-max-size','4096','--jinja',
    '--sleep-idle-seconds','300',...await deviceArgs(),'--log-disable'];
  if(!managed()||requested!==JSON.stringify(policy()))throw Error('Inference mode changed.');
  const server=spawn(exe,args,
    {cwd:home,windowsHide:true,stdio:'ignore',detached:true});
  let failed=false;
  server.once('error',()=>{failed=true});
  server.unref();
  startedWith.set(id,requested);
  const until=Date.now()+45000;
  while(Date.now()<until&&!failed&&server.exitCode===null){
    await delay(100);
    try{
      const r=await fetch(origin+'/health',{redirect:'error',signal:AbortSignal.timeout(1500)});
      await r.body?.cancel();
      if(r.ok)return;
    }catch{}
  }
  throw Error(failed?'Windows could not launch llama-server.':server.exitCode===null?'Still loading after 45 seconds. Retry shortly.':'llama-server exited with code '+server.exitCode+'.');
}

// --sleep-idle-seconds frees the model after 5 minutes, but the llama-server process stays (and, being detached, outlives
// Orbitry). After it has slept ~5 more minutes, stop it; ensureModel starts it again on the next message.
// Connection only: stop Orbitry's servers within a minute. Devices changed: stop at the next sleep so it restarts on them.
const asleep=new Map(),startedWith=new Map();
async function listener(port){
  const script="$c=Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort "+Number(port)+" -State Listen -ErrorAction SilentlyContinue|Select-Object -First 1;"+
    "if($c){$p=Get-Process -Id $c.OwningProcess;[pscustomobject]@{pid=$p.Id;path=[string]$p.Path}|ConvertTo-Json -Compress}";
  const {stdout}=await promisify(execFile)(process.env.SystemRoot+'/System32/WindowsPowerShell/v1.0/powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:8000});
  return stdout.trim()?JSON.parse(stdout):null;
}
async function stopIdle(){
  if(process.platform!=='win32')return;
  for(const m of models){
    if(m.endpoint||starting.has(m.id))continue;
    let up=false,sleeping=false;
    try{const r=await fetch(m.origin+'/props',{redirect:'error',signal:AbortSignal.timeout(1500)});up=r.ok;sleeping=up&&(await r.json()).is_sleeping===true}catch{}
    if(!up){asleep.delete(m.id);continue}
    const n=sleeping?(asleep.get(m.id)||0)+1:0;asleep.set(m.id,n);
    const moved=startedWith.has(m.id)&&startedWith.get(m.id)!==JSON.stringify(policy());
    if(managed()&&n<(moved?1:5))continue;
    asleep.delete(m.id);startedWith.delete(m.id);
    // Only Orbitry's own llama-server on that port, never whatever else listens there.
    try{
      const p=await listener(m.port),exe=String(p?.path||'').replaceAll('\\','/').toLowerCase();
      if(exe.startsWith(home.toLowerCase()+'/')&&exe.endsWith('/llama-server.exe'))process.kill(p.pid);
    }catch{}
  }
}
setInterval(()=>stopIdle().catch(()=>{}),60000).unref();

// Questions about our own hosting are answered with local evidence, never generated.
export function asksRuntime(text){
  const q=text.toLowerCase().replace(/[’']/g,'').trim();
  if(q==='/status')return true;
  if(q.length>300||/^(write|translate|summarize|rewrite|implement|make|build|explain how to|how (?:can|do|to|would|should)|what time|(?:can|could|would|will) (?:i|you|u|we))\b/.test(q))return false;
  const subject=String.raw`(?:you|u|ur|youre|qwen[\w.-]*|hermes[\w.-]*|this (?:llm|model|assistant)|it|its|the model)`;
  if(new RegExp('\\bwhere (?:are |do |does |is )?'+subject+' (?:actually |really )?(?:running|run|hosted)\\b').test(q))return true;
  if(!/\b(local(?:ly)?|cloud|offline|online|remote(?:ly)?|task manager|(?:my|this) (?:pc|computer|laptop|machine|hardware|cpu|gpu|ram)|google(?:s)? servers?)\b/.test(q))return false;
  return new RegExp('\\b'+subject+' (?:really |actually |still |currently |even |not |are |is |arent |isnt |being |just )*(?:run(?:s|ning)?|runnin|hosted|using|locally|local|on |in (?:the )?cloud|cloud|offline|online|remote|show up|appear|a cloud|a local)\\b').test(q);
}

async function runtimeReport(url,model,key,signal){
  const unknown='Orbitry is configured for '+url.origin+' on this PC. I could not verify which process serves '+model+' or where inference happens. A local address can also point to a proxy.';
  const spec=!key&&models.find(m=>m.origin===url.origin&&m.id===model);
  if(process.platform!=='win32'||!spec)return unknown;
  const {port,weights}=spec;
  if(!existsSync(weightsPath(spec)))return unknown;
  try{
    const ps=process.env.SystemRoot+'/System32/WindowsPowerShell/v1.0/powershell.exe';
    const script=[
      "$ErrorActionPreference='Stop'",
      "$listener=Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort "+port+" -State Listen | Select-Object -First 1",
      "$p=Get-Process -Id $listener.OwningProcess",
      "[pscustomobject]@{pid=$p.Id;path=$p.Path;ram=$p.WorkingSet64} | ConvertTo-Json -Compress"
    ].join(';');
    const [props,result]=await Promise.all([
      fetch(url.origin+'/props',{signal:AbortSignal.any([signal,AbortSignal.timeout(4000)]),redirect:'error'}).then(r=>r.json()),
      promisify(execFile)(ps,['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:8000,signal})
    ]);
    const proc=JSON.parse(result.stdout);
    if(!proc.path.replaceAll('\\','/').toLowerCase().startsWith(home.toLowerCase()+'/runtime')||props.model_alias!==model||
       props.model_path.replaceAll('\\','/').split('/').at(-1)!==weightsPath(spec).split('/').at(-1))return unknown;
    return '**'+model+' runs on this PC.** Orbitry verified the local llama.cpp server and its loaded model. '+
      (props.is_sleeping?'The server is sleeping until your next message.':'The server is awake.')+
      '\n\n- Task Manager process — '+ 'llama-server.exe (PID '+proc.pid+')'+
      '\n- Local address — '+url.origin+
      '\n- Model — '+weightsPath(spec).split('/').at(-1)+
      '\n- Process RAM — '+(proc.ram/1073741824).toFixed(2)+' GiB (working set, excludes dedicated VRAM)'+
      '\n- Context — '+Number(props.default_generation_settings.n_ctx).toLocaleString('en-US')+' tokens'+
      '\n\nRunning locally does not grant the model control of your PC.';
  }catch{return unknown}
}

const questionSkill=(()=>{
  try{return readFileSync(new URL('./skills/ask-user/SKILL.md',import.meta.url),'utf8').split('---').slice(2).join('---').trim()}
  catch{return ''}
})();
// How long Qwen may think, in tokens. llama.cpp stops the thinking there and lets it answer.
const QWEN=/^Qwen3-(4|14)B$/,BUDGET={minimal:200,low:512,medium:2048,high:4096,xhigh:8192,max:16384,ultra:32768};
export const thinkBudget=(effort,ctx=32768)=>BUDGET[effort]?Math.min(BUDGET[effort],Math.floor(ctx/2)):0;
export function qwenThink(id,effort,ctx,body){
  if(!QWEN.test(id))return body;const n=thinkBudget(effort,ctx);body.chat_template_kwargs={enable_thinking:n>0};
  if(n){body.thinking_budget_tokens=n;if(body.max_tokens)body.max_tokens+=n} // Thinking must not eat the room for the answer.
  return body;
}
export async function localChat(b,res,json,notes='',nameHint=''){
  const controller=new AbortController();
  res.once('close',()=>controller.abort());
  try{
    const url=new URL(b.base);
    if(url.protocol!=='http:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||
       !/^\/(?:v1\/?)?$/.test(url.pathname)||url.username||url.password||url.search||url.hash)
      return json({error:'Use a local address such as http://127.0.0.1:1234/v1.'},400);
    const list=b.action==='models';
    if(!list&&(!b.model||typeof b.model!=='string'||b.model.length>300||!Array.isArray(b.messages)||!b.messages.length||
       b.messages.length>20||b.messages.some(m=>!['user','assistant'].includes(m.role)||typeof m.content!=='string')||
       JSON.stringify(b.messages).length>100000))return json({error:'Shorten the message or start a new chat.'},400);
    const headers={'content-type':'application/json'};
    if(b.key)headers.authorization='Bearer '+b.key;
    const spec=managed()&&!b.key&&models.find(m=>m.origin===url.origin&&(m.id===b.model||(list&&!b.model&&b.startQwen===true)));
    const character=typeof b.persona==='string'&&b.persona.length>0;
    if(character&&b.persona.length>6000)return json({error:'Card too long.'},400);
    const enabled=!list&&!character&&b.tools===true;
    const body=list?undefined:{model:b.model,stream:true,max_tokens:[1024,2048,4096].includes(b.max_tokens)?b.max_tokens:undefined,messages:b.messages.map(({role,content})=>({role,content}))};
    if(character&&!list)body.messages.unshift({role:'system',content:b.persona});
    if(!list&&!character&&b.agent===true){
      if(!b.images?.length&&!b.windowChoice&&asksRuntime(b.messages.at(-1).content)){
        const content=await runtimeReport(url,b.model,b.key,controller.signal);
        return json({orbitryRuntime:true,choices:[{message:{role:'assistant',content}}]});
      }
      const builtIn=!!spec;
      const identity=builtIn?'You are '+b.model+' in Orbitry. This PC is configured to use local llama.cpp. Never assume cloud hosting or invent process details. Use /status for verification.':
        'You are '+b.model+' in Orbitry, connected to a local endpoint. Do not infer its hosting provider.';
      body.messages.unshift({role:'system',content:[identity,ABOUT,
        !b.windowChoice&&(b.agent===true||b.max_tokens!==1024)?questionSkill:"",
        b.windowChoice?'Only suggest one control number from the supplied list. Windows requires separate approval. You cannot execute it yourself.':
        enabled?'Use the supplied tools for live facts and calculations. No file, shell or browser access.':
          'Text only. No access to files, live system data, or external services.',
        'You can read attachments supplied with this message. For one Windows control suggestion, direct users to the model menu in the message box, Use one window. You cannot see the desktop or control it freely.',
        'Distinguish facts from guesses. Never claim to have performed an action without a tool result. The user manages persistent notes and recurring prompts in Agent.',
        notes?'User-saved memory for this model:\n'+notes:''].filter(Boolean).join('\n')});
      if(builtIn)body.cache_prompt=true;
    }
    if(!list&&nameHint){
      if(body.messages[0]?.role==='system')body.messages[0].content=nameHint+body.messages[0].content;
      else body.messages.unshift({role:'system',content:nameHint});
    }
    if(!list&&spec){body.chat_template_kwargs={enable_thinking:false};qwenThink(spec.id,b.effort,spec.ctx,body)}
    const request=payload=>modelFetch(url.origin+'/v1/'+(list?'models':'chat/completions'),{
      method:list?'GET':'POST',headers,redirect:'error',
      signal:AbortSignal.any([controller.signal,AbortSignal.timeout(list?8000:300000)]),
      body:JSON.stringify(payload)
    });
    if(body)body.stream_options={include_usage:true};
    if(!list&&b.images?.length){
      if(!Array.isArray(b.images)||b.images.length>4||b.images.some(x=>typeof x!=='string'||x.length>4000000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(x)))return json({error:'Invalid image attachment.'},400);
      if(spec)return json({error:'This built-in model is text only. Connect a vision model or remove the images.'},400);
      const last=body.messages.at(-1);
      last.content=[{type:'text',text:last.content},...b.images.map(url=>({type:'image_url',image_url:{url}}))];
    }
    const payload=enabled?{...body,tools}:body;
    if(spec&&starting.has(spec.id))await starting.get(spec.id);
    let r;
    try{r=await request(payload)}
    catch(err){
      if(!managed()||!spec||controller.signal.aborted||err.cause?.code!=='ECONNREFUSED'||
         spec.endpoint)throw err;
      const missing=[];
      if(!installedEngines().length)missing.push('an inference engine');
      if(!existsSync(weightsPath(spec)))missing.push(spec.id);
      if(missing.length)return json({error:'Open Local models, Hardware & downloads, and install '+missing.join(' and ')+'.'},409);
      if(!starting.has(spec.id))starting.set(spec.id,startModel(spec).finally(()=>starting.delete(spec.id)));
      try{await starting.get(spec.id)}
      catch(e){return json({error:spec.id+' failed to start. '+e.message+' Check the engine in Hardware & downloads or try CPU only.'},502)}
      controller.signal.throwIfAborted();
      r=await request(payload);
    }
    if(!list&&[400,422].includes(r.status)){
      // Some compatible engines reject stream_options.
      await r.body?.cancel();delete body.stream_options;delete payload.stream_options;
      r=await request(payload);
    }
    if(!r.ok&&b.images?.length&&[400,422,415].includes(r.status))return json({error:'Engine rejected images. Select a vision model with image support.'},502);
    if(!r.ok&&enabled&&[400,422].includes(r.status))return json({error:"Check tool support or switch off local tools."},502);
    if(list&&r.status===404)return json({error:'This engine does not expose /v1/models. Check the port or enter its model ID manually.'},502);
    if([401,403].includes(r.status))return json({error:'The server rejected access. Check whether your engine requires an API key.'},502);
    if(!r.ok)return json({error:'Local server returned '+r.status+'. Check your model and API key.'},502);
    if(list){
      const result=await r.json().catch(()=>null);
      if(!Array.isArray(result?.data))return json({error:'This address did not return an OpenAI-compatible model list. Check the API port.'},502);
      const ids=result.data.map(m=>m?.id).filter(x=>typeof x==='string'&&x.length<=300).slice(0,300);
      const rank=id=>/qwen/i.test(id)?0:/deepseek/i.test(id)?1:2;
      const installed=spec&&b.startQwen===true&&ids.includes(spec.id)?installedModels().filter(m=>!m.endpoint).map(m=>({id:m.id,base:m.origin+'/v1'})):[];
      return json({models:ids.sort((a,b)=>rank(a)-rank(b)||a.localeCompare(b)),...(installed.length?{installed}:{})});
    }
    r=capThinking(r,{cap:capOf(b.think),spent:0,hit:false},text=>{const next={...payload,messages:[...payload.messages,{role:'user',content:text}]};delete next.thinking_budget_tokens;if(spec)next.chat_template_kwargs={enable_thinking:false};return request(next)});
    const type=!enabled&&r.headers.get('content-type')?.includes('application/json')?'application/json':'text/event-stream';
    res.writeHead(200,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff'});
    await pipeline(enabled?Readable.from(toolStream(r,request,body,b.agent===true?3:1)):Readable.fromWeb(r.body),res);
  }catch{
    if(!res.headersSent&&!res.destroyed)return json({error:'Could not reach the engine. Start its OpenAI-compatible HTTP server on this PC and check the port.'},502);
    if(!res.destroyed)res.destroy();
  }
}
