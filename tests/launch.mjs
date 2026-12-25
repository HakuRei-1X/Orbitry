// Starts a throwaway Orbitry copied from this project. Nothing here reads or writes the user's own profile, history or models.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import crypto from 'node:crypto';import {spawn,spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
const HERE=path.dirname(fileURLToPath(import.meta.url)),PAD=path.dirname(HERE),sleep=ms=>new Promise(r=>setTimeout(r,ms));
// port uses port..port+4. ui:'orig' swaps in the untouched tabs.js/tabs.css/index.html. files:{'tabs.js':'/other/path'} swaps single files.
export async function start({port=48821,from=process.env.TFROM||PAD,ui='',files={},localAgent=true,fresh=false,tools={},real=false}={}){
  if(port<=47830&&port>=47815)throw Error('That is the live Orbitry.');
  if(await fetch('http://127.0.0.1:'+port+'/ping').catch(()=>null))throw Error('Port '+port+' is in use.');
  const run=path.join(HERE,'runs',port+'-'+Date.now().toString(36)),root=path.join(run,'root'),home=path.join(run,'home'),state=path.join(run,'state'),models=path.join(run,'models');
  // server.mjs hides history whose folder is under Temp\claude\s, so /resume needs the project folder outside the scratchpad.
  const project=path.join(process.env.LOCALAPPDATA||os.tmpdir(),'Temp','orbitry-test-'+path.basename(run));
  for(const d of [root,home,state,models,project,path.join(home,'.codex'),path.join(home,'AppData','Local'),path.join(home,'AppData','Roaming')])fs.mkdirSync(d,{recursive:true});
  fs.cpSync(path.join(from,'board'),path.join(root,'board'),{recursive:true,filter:s=>!/[\\/]board[\\/](canvas|chats|local-chats|checkpoints|attachment-cache)([\\/]|$)/.test(s)});
  for(const [a,b] of [['board/canvas','board/canvas'],['core','core']])if(fs.existsSync(path.join(from,a)))fs.symlinkSync(path.join(from,a),path.join(root,b),'junction');
  if(ui==='orig')for(const f of ['tabs.js','tabs.css','index.html'])fs.copyFileSync(path.join(PAD,'orig',f),path.join(root,'board',f));
  for(const [f,src] of Object.entries(files))fs.copyFileSync(src,path.join(root,'board',f));
  const bin=f=>path.join(HERE,'bin',f);
  fs.writeFileSync(path.join(root,'board.cfg'),['opencode_exe='+(tools.opencode||'C:/nowhere/none.exe'),'omp_exe='+(tools.omp||'C:/nowhere/none.exe'),'claude_exe='+(tools.claude||bin('fake-claude.exe')),'codex_exe='+(tools.codex||bin('fake-codex.exe')),'claude_args=--permission-mode acceptEdits','codex_args=-c sandbox_mode=workspace-write','claude_cwd='+project,'codex_cwd='+project,'claude_usage_poll_min=0','ram_cap_mb=0'].join('\n')+'\n');
  fs.writeFileSync(path.join(root,'board','state.json'),JSON.stringify(fresh?{opus56:true}:{displayName:'Test',opus56:true}));
  fs.writeFileSync(path.join(home,'.codex','models_cache.json'),JSON.stringify({models:['gpt-test-a','gpt-test-b'].map(id=>({slug:id,display_name:id.toUpperCase(),supported_reasoning_levels:['low','medium','high']}))}));
  fs.writeFileSync(path.join(home,'.codex','config.toml'),'model = "gpt-test-a"\n');
  if(localAgent)fs.writeFileSync(path.join(models,'custom-models.json'),JSON.stringify([{id:'Test-Local',endpoint:true,origin:'http://127.0.0.1:9',upstream:'test-local',agent:true}]));
  fs.writeFileSync(path.join(project,'readme.txt'),'Test project\n');
  fs.writeFileSync(path.join(project,'ORBITRY.md'),'# Orbitry shared memory\n'); // Orbitry creates this on first use, which would show up as a builder's change.
  // Real Python for the Run tests; programs run from the throwaway profile.
  {const py=path.join(process.env.LOCALAPPDATA||'','Python');if(fs.existsSync(py))fs.symlinkSync(py,path.join(home,'AppData','Local','Python'),'junction')}
  const session=crypto.randomBytes(32).toString('hex'),log=fs.openSync(path.join(run,'server.log'),'a');
  const env={...process.env,HOME:home,USERPROFILE:home,LOCALAPPDATA:path.join(home,'AppData','Local'),APPDATA:path.join(home,'AppData','Roaming'),ORBITRY_MODELS_DIR:models.replaceAll('\\','/'),ORBITRY_PORT:String(port),ORBITRY_SESSION:session,FAKE_STATE:state,FAKE_NODE:process.execPath};
  if(real)for(const k of ['HOME','USERPROFILE','LOCALAPPDATA','APPDATA','ORBITRY_MODELS_DIR'])process.env[k]===undefined?delete env[k]:env[k]=process.env[k];
  for(const k of Object.keys(env))if(/^(ANTHROPIC_|OPENAI_|CLAUDE)/.test(k)||k==='ORBITRY_CORE_EXE')delete env[k];
  const child=spawn(process.execPath,[path.join(root,'board','server.mjs'),'--no-window'],{cwd:root,env,stdio:['ignore',log,log],windowsHide:true});
  const base='http://127.0.0.1:'+port,headers={'content-type':'application/json','x-board':'board','x-orbitry-desktop':'desktop','x-orbitry-session':session};
  const readLog=()=>fs.readFileSync(path.join(run,'server.log'),'utf8');
  const raw=(url,body,opt={})=>fetch(base+url,{method:'POST',headers,body:JSON.stringify(body||{}),...opt});
  const post=async(url,body)=>{const r=await raw(url,body);return {status:r.status,...await r.json().catch(()=>({}))}};
  const sse=async(url,body)=>{const r=await raw(url,body);if(!r.headers.get('content-type')?.includes('event-stream'))return {status:r.status,...await r.json().catch(()=>({})),events:[]};
    const events=(await r.text()).split('\n\n').filter(Boolean).map(x=>JSON.parse(x.replace(/^data:\s*/,'')));return {status:r.status,events}};
  const snapshot=async()=>{const c=new AbortController(),r=await fetch(base+'/events',{headers,signal:c.signal}),rd=r.body.pipeThrough(new TextDecoderStream()).getReader();let b='';
    while(!b.includes('\n\n')){const x=await rd.read();if(x.done)break;b+=x.value}c.abort();return JSON.parse(b.split('\n\n').find(x=>x.includes('"snapshot"')).replace(/^data:\s*/,''))};
  const calls=()=>{try{return fs.readFileSync(path.join(state,'calls.jsonl'),'utf8').trim().split('\n').map(JSON.parse)}catch{return []}};
  const wait=async(fn,ms=15000,what='condition')=>{const end=Date.now()+ms;for(;;){const v=await fn();if(v)return v;if(Date.now()>end)throw Error('Timed out waiting for '+what);await sleep(100)}};
  let stopped=false;
  async function stop({keep=false}={}){if(stopped)return;stopped=true;
    await raw('/quit',{},{signal:AbortSignal.timeout(1500)}).catch(()=>{});await sleep(450);
    if(child.exitCode===null)spawnSync('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true});
    try{fs.closeSync(log)}catch{}
    if(!keep)for(const j of ['board/canvas','core'])try{fs.unlinkSync(path.join(root,j))}catch{try{fs.rmdirSync(path.join(root,j))}catch{}}
    // Remove copies only once the junctions are gone, so nothing in tw can be reached.
    try{fs.unlinkSync(path.join(home,'AppData','Local','Python'))}catch{}
    if(!keep&&!fs.existsSync(path.join(home,'AppData','Local','Python'))&&!fs.existsSync(path.join(root,'core'))&&!fs.existsSync(path.join(root,'board','canvas')))for(const d of [run,project])try{fs.rmSync(d,{recursive:true,force:true,maxRetries:5,retryDelay:150})}catch{}
  }
  try{await wait(async()=>{if(child.exitCode!==null)throw Error('Server exited:\n'+readLog().slice(-1500));return (await fetch(base+'/ping').catch(()=>null))?.ok},20000,'the server')}catch(e){await stop();throw e}
  return {port,base,session,headers,run,root,home,project,state,child,post,raw,sse,snapshot,calls,wait,log:readLog,stop};
}
