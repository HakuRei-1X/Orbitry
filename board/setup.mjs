// First-run setup: finds Codex, Claude Code, Git and the GitHub CLI, and runs their own installer or sign-in, shown line by line in Orbitry.
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {execFile,spawn,spawnSync} from 'node:child_process';import {StringDecoder} from 'node:string_decoder';
const isFile=f=>{try{return fs.lstatSync(f).isFile()||fs.lstatSync(f).isSymbolicLink()}catch{return false}};
const PACKAGE={codex:'@openai',claude:'@anthropic-ai',opencode:'opencode-ai'};
// npm puts a .cmd on PATH, which cannot be started directly. The real program sits inside the package.
function insidePackage(dir,file,depth=8){
  let list=[];try{list=fs.readdirSync(dir,{withFileTypes:true})}catch{return ''}
  if(list.some(e=>e.isFile()&&e.name.toLowerCase()===file))return path.join(dir,file);
  if(depth)for(const e of list)if(e.isDirectory()){const f=insidePackage(path.join(dir,e.name),file,depth-1);if(f)return f}
  return '';
}
const seen=new Map();
// The full path of a tool, or its bare name when it is nowhere to be found.
export function findTool(name,env=process.env){
  const keep=env===process.env,old=keep&&seen.get(name);if(old&&isFile(old))return old;
  const home=env.USERPROFILE||os.homedir(),local=env.LOCALAPPDATA||path.join(home,'AppData','Local'),roaming=env.APPDATA||path.join(home,'AppData','Roaming');
  const dirs=[...new Set([...(env.PATH||env.Path||'').split(';').map(d=>d.trim().replace(/^"|"$/g,'')).filter(Boolean),path.join(local,'Microsoft','WinGet','Links')])];
  let hit=[path.join(home,'.local','bin',name+'.exe'),...(name==='codex'?[path.join(local,'Programs','OpenAI','Codex','bin','codex.exe')]:[]),...dirs.map(d=>path.join(d,name+'.exe'))].find(isFile)||'';
  if(!hit&&PACKAGE[name])for(const d of [path.join(roaming,'npm'),...dirs])if(isFile(path.join(d,name+'.cmd'))&&(hit=insidePackage(path.join(d,'node_modules',PACKAGE[name]),name+'.exe')))break;
  if(keep)hit?seen.set(name,hit):seen.delete(name);
  return hit||name;
}
// Programs installed while Orbitry is open are on the saved PATH, not on the one Orbitry started with.
async function freshPath(exec,env){
  const key=Object.keys(env).find(k=>k.toUpperCase()==='PATH')||'PATH',have=new Set((env[key]||'').split(';').map(x=>x.toLowerCase().replace(/\\$/,'')));
  for(const k of ['HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment','HKCU\\Environment']){
    const r=await exec('reg.exe',['query',k,'/v','Path']),v=/REG_(?:EXPAND_)?SZ\s+(.*)/.exec(r.out)?.[1]||'';
    for(const d of v.trim().replace(/%([^%]+)%/g,(m,n)=>env[n]??env[Object.keys(env).find(x=>x.toLowerCase()===n.toLowerCase())]??m).split(';').filter(Boolean)){
      const id=d.toLowerCase().replace(/\\$/,'');if(!have.has(id)){have.add(id);env[key]=(env[key]?env[key].replace(/;$/,'')+';':'')+d}
    }
  }
}
// Each tool's own installer: the commands OpenAI and Anthropic publish, and winget for the other two.
const INSTALL={
  codex:{line:'irm https://chatgpt.com/codex/install.ps1 | iex',title:'Install Codex'},
  claude:{line:'irm https://claude.ai/install.ps1 | iex',title:'Install Claude Code'},
  omp:{line:'irm https://omp.sh/install.ps1 | iex',title:'Install omp'},
  git:{line:'winget install --id Git.Git -e --source winget',title:'Install Git',winget:true,page:'https://git-scm.com/downloads/win'},
  gh:{line:'winget install --id GitHub.cli -e --source winget',title:'Install GitHub CLI',winget:true,page:'https://cli.github.com'},
};
INSTALL.ffmpeg={line:'winget install --id Gyan.FFmpeg -e --source winget',title:'Install FFmpeg',winget:true,page:'https://ffmpeg.org/download.html'};
INSTALL.blender={line:'winget install --id BlenderFoundation.Blender -e --source winget',title:'Install Blender',winget:true,page:'https://www.blender.org/download/'};
INSTALL.opencode={line:'npm install -g opencode-ai',title:'Install OpenCode',npm:true,page:'https://opencode.ai/download'};
const LOGIN={opencode:['auth','login'],codex:['login'],claude:['auth','login'],gh:['auth','login','--web','-h','github.com','-p','https']};
// ---------- Orbitry's own folder window: which folders are there, and making a new one ----------
const within=(p,ms)=>Promise.race([p.catch(()=>null),new Promise(ok=>setTimeout(()=>ok(null),ms))]); // A lost network drive must not hold up the rest.
const isDir=f=>fs.promises.stat(f).then(s=>s.isDirectory(),()=>false);
async function places(env){
  const home=env.USERPROFILE||os.homedir(),one=env.OneDrive,out=[],have=new Set();
  const add=async(name,p,kind)=>{if(p&&!have.has(p.toLowerCase())&&await within(isDir(p),1500)){have.add(p.toLowerCase());out.push({name,path:p,kind})}};
  for(const n of ['Desktop','Documents','Downloads','Pictures']){const cloud=one&&path.join(one,n);await add(n,cloud&&await within(isDir(cloud),1500)?cloud:path.join(home,n),'place')}
  await add(path.basename(home),home,'place');if(one)await add('OneDrive',one,'place');
  const drives=await Promise.all([...'CDEFGHIJKLMNOPQRSTUVWXYZAB'].map(async l=>await within(isDir(l+':\\'),1500)?l:''));
  for(const l of drives.filter(Boolean).sort())out.push({name:l+':',path:l+':\\',kind:'drive'});
  return out;
}
async function folders(p,env){
  p=String(p||'').trim().replace(/^"|"$/g,'');if(!p)return {path:'',parent:'',dirs:await places(env)};
  if(/^[a-z]:$/i.test(p))p+='\\';
  if(!/^(?:[a-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+)/i.test(p))return {error:'Type a full path, like D:\\Projects\\app.'};
  p=path.resolve(p);let list;
  try{list=await fs.promises.readdir(p,{withFileTypes:true})}catch(e){return {error:e.code==='ENOENT'?'That folder does not exist.':e.code==='ENOTDIR'?'That is a file, not a folder.':'Windows does not let Orbitry open that folder.'}}
  const dirs=(await Promise.all(list.filter(e=>!/^\$|^System Volume Information$/i.test(e.name)).map(async e=>e.isDirectory()||e.isSymbolicLink()&&await within(isDir(path.join(p,e.name)),1500)?e.name:''))).filter(Boolean).sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  const up=path.dirname(p);return {path:p,parent:up===p?'':up,more:dirs.length>1000,dirs:dirs.slice(0,1000).map(name=>({name,path:path.join(p,name)}))};
}
// The same for files. ext: which endings to show, or none for all. Newest first.
async function files(p,ext,env){
  const typed=String(p||'').trim().replace(/^"|"$/g,'');
  if(/^[a-z]:[\\/]./i.test(typed)){const s=await within(fs.promises.stat(typed),1500);if(s?.isFile())return {file:{name:path.basename(typed),path:path.resolve(typed),size:s.size}}}
  const d=await folders(typed,env);if(d.error||!d.path)return {...d,files:[]};
  const want=new Set((Array.isArray(ext)?ext:[]).map(x=>String(x).toLowerCase())),out=[];
  let list=[];try{list=await fs.promises.readdir(d.path,{withFileTypes:true})}catch{}
  await Promise.all(list.filter(e=>!e.isDirectory()&&!/^(?:desktop\.ini|thumbs\.db|ntuser\.)/i.test(e.name)&&(!want.size||want.has(path.extname(e.name).slice(1).toLowerCase()))).slice(0,5000).map(async e=>{
    const f=path.join(d.path,e.name),s=await within(fs.promises.stat(f),1500);if(s?.isFile())out.push({name:e.name,path:f,size:s.size,time:s.mtimeMs})}));
  out.sort((a,b)=>b.time-a.time);return {...d,moreFiles:out.length>500,files:out.slice(0,500)};
}
async function newFolder(p,name){
  name=String(name||'').trim().replace(/[. ]+$/,'');
  if(!name||name.length>100||/[<>:"/\\|?*\x00-\x1f]/.test(name)||/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name))return {error:'Windows does not allow that name.'};
  if(!path.isAbsolute(String(p||''))||!await isDir(p))return {error:'Open a folder first.'};
  const to=path.join(p,name);try{await fs.promises.mkdir(to);return {folder:to}}catch(e){return {error:e.code==='EEXIST'?'There is already something with that name.':'Windows does not let Orbitry make a folder here.'}}
}
const execute=env=>(cmd,args,ms=45000)=>new Promise(ok=>execFile(cmd,args,{env,windowsHide:true,timeout:ms,encoding:'utf8',maxBuffer:4e6},(e,out,err)=>ok({code:e?(typeof e.code==='number'?e.code:-1):0,missing:e?.code==='ENOENT',out:String(out||''),err:String(err||'')})).stdin?.end());
// ---------- installers and sign-ins, shown in Orbitry ----------
const plain=s=>s.replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g,'').replace(/\x1b\[[0-?]*[ -\/]*[@-~]/g,'').replace(/\x1b[@-_]/g,'')
  .split('\n').map(l=>l.replace(/\r+$/,'').split('\r').pop().trimEnd()).filter((l,i,a)=>!/^[\s\-\\|\/]+$/.test(l)&&(l||a[i-1])).join('\n').replace(/[\x00-\x08\x0b-\x1f]/g,'');
export function createJobs(){
  const all=new Map();let n=0;
  const kill=j=>{if(!j.done&&j.p?.pid)try{spawnSync('taskkill',['/PID',String(j.p.pid),'/T','/F'],{windowsHide:true})}catch{}};
  // steps: programs that run one after another, as long as each one succeeds.
  function start(key,steps,env){
    const old=[...all.values()].find(j=>j.key===key&&!j.done);if(old)return old.id;
    const j={id:String(++n),key,raw:'',done:false,code:null,p:null,stopped:false};all.set(j.id,j);
    const end=code=>{if(j.done)return;j.done=true;j.code=code;clearTimeout(limit);setTimeout(()=>all.delete(j.id),600000).unref()},limit=setTimeout(()=>{j.stopped=true;kill(j);end(-1)},1800000);limit.unref();
    const run=i=>{
      const [exe,args]=steps[i];let p;try{p=j.p=spawn(exe,args,{env,windowsHide:true,stdio:'pipe'})}catch(e){j.raw+=e.message;return end(-1)}
      for(const o of [p.stdout,p.stderr]){const d=new StringDecoder('utf8');o.on('data',b=>{j.raw=(j.raw+d.write(b)).slice(-200000)})}
      p.stdin.on('error',()=>{});p.once('error',e=>{j.raw+=e.code==='ENOENT'?'This program is not on this PC.':e.message;end(-1)});
      p.once('close',code=>{if(code===0&&!j.stopped&&i+1<steps.length)return run(i+1);end(j.stopped?-1:code??-1)});
    };
    run(0);return j.id;
  }
  const links=t=>[...new Set(t.match(/https:\/\/[^\s"'<>]+/g)||[])].map(x=>x.replace(/[.,)]+$/,''));
  return {start,
    look(id){const j=all.get(String(id));if(!j)return {error:'That has already ended.'};const text=plain(j.raw).trim();return {text:text.slice(-20000),links:links(text),code:/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/.exec(text)?.[0]||'',done:j.done,ok:j.code===0,stopped:j.stopped}},
    answer(id,text){const j=all.get(String(id));if(!j||j.done)return {error:'That has already ended.'};j.p.stdin.write(String(text??'').slice(0,4000).replace(/[\r\n]+/g,'')+'\r\n');return {ok:true}},
    stop(id){const j=all.get(String(id));if(j&&!j.done){j.stopped=true;kill(j)}return {ok:true}},
    // Only an address the program itself printed, in the user's own browser.
    link(id,url,env){const j=all.get(String(id));if(!j||!links(plain(j.raw)).includes(url))return {error:'That link is not part of this step.'};spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{env,detached:true,stdio:'ignore',windowsHide:true}).on('error',()=>{}).unref();return {ok:true}},
  };
}
// The same in a window of its own, for when a program insists on one.
const visible=env=>(title,line)=>new Promise((ok,no)=>{
  const p=spawn('cmd.exe',['/d','/s','/c','"start "'+title+'" powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -Command "'+line+'""'],{env,detached:true,stdio:'ignore',windowsVerbatimArguments:true,windowsHide:true});
  p.once('error',no);p.once('spawn',()=>{p.unref();ok()});
});
export function createSetup({tools,cloud,local,env=process.env,cleanEnv=x=>x,exec=execute(env),open}){
  const outside=()=>Object.fromEntries(Object.entries(cleanEnv(env)).filter(([k])=>!/^ORBITRY_/i.test(k)));
  const show=(...a)=>(open||visible(outside()))(...a),jobs=createJobs();
  // A tool that is on disk counts as installed even when its first start is too slow to answer (virus scans can take 15 s or more).
  const version=async exe=>{const r=await exec(exe,['--version']);return {ok:path.isAbsolute(exe)&&isFile(exe)||!r.missing&&r.code===0,version:/\d+(?:\.\d+)+/.exec(r.out)?.[0]||''}};
  // signedIn: true, false, or null when the tool is too old to say. Account details stay in the tool's own answer.
  const checks={
    async codex(){const exe=tools().codex,[v,r]=await Promise.all([version(exe),exec(exe,['login','status'])]);if(!v.ok)return {installed:false};const t=r.out+r.err;return {installed:true,version:v.version,signedIn:/not logged in/i.test(t)?false:r.code===0?true:null}},
    async claude(){const exe=tools().claude,[v,r]=await Promise.all([version(exe),exec(exe,['auth','status'])]);if(!v.ok)return {installed:false};let j=null;try{j=JSON.parse(r.out)}catch{}return {installed:true,version:v.version,signedIn:typeof j?.loggedIn==='boolean'?j.loggedIn:null}},
    async omp(){const exe=tools().omp;if(!exe)return {installed:false};const v=await version(exe);return {installed:v.ok,version:v.version}},
    async git(){const v=await version(findTool('git',env));return {installed:v.ok,version:v.version}},
    async gh(){const exe=findTool('gh',env),[v,r]=await Promise.all([version(exe),exec(exe,['api','user','--jq','.login'])]);if(!v.ok)return {installed:false};return {installed:true,version:v.version,signedIn:r.code===0?true:/gh auth login|HTTP 401/i.test(r.err)||r.code===4?false:null,login:r.code===0?r.out.trim():''}},
    async local(){return local()},
    async cloud(){return {names:await cloud()}},
  };
  const quote=s=>"'"+s.replaceAll("'","''")+"'",stay="; Write-Host ''; Read-Host 'Finished. Press Enter to close this window'";
  return async function setup(b){
    if(b.action==='status'){
      const ids=Object.hasOwn(checks,b.only||'')?[b.only]:Object.keys(checks);await freshPath(exec,env);
      return Object.fromEntries(await Promise.all(ids.map(async id=>[id,await checks[id]().catch(()=>({installed:false}))])));
    }
    if(b.action==='install'&&Object.hasOwn(INSTALL,b.id||'')){
      const i=INSTALL[b.id];
      if(i.winget&&(await exec('winget.exe',['--version'])).code!==0)return {page:i.page};
      if(i.npm&&(await exec('where.exe',['npm.cmd'])).code!==0)return {page:i.page};
      if(b.window){await show(i.title,i.line+stay);return {ok:true}}
      return {ok:true,title:i.title,job:jobs.start('install '+b.id,[['powershell.exe',['-NoLogo','-NoProfile','-ExecutionPolicy','Bypass','-Command',"[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ProgressPreference='SilentlyContinue'; "+i.line]]],outside())};
    }
    if(b.action==='login'&&Object.hasOwn(LOGIN,b.id||'')){
      const exe=b.id==='gh'?findTool('gh',env):tools()[b.id];
      if(!b.window)return {ok:true,title:'Sign in to '+({opencode:'OpenCode',codex:'ChatGPT',claude:'Claude',gh:'GitHub'})[b.id],job:jobs.start('login '+b.id,[[exe,LOGIN[b.id]],...(b.id==='gh'?[[exe,['auth','setup-git']]]:[])],outside())};
      await show('Sign in','& '+quote(exe)+' '+LOGIN[b.id].join(' ')+(b.id==='gh'?'; if($?){ & '+quote(exe)+' auth setup-git }':'')+stay);return {ok:true};
    }
    if(b.action==='job')return jobs.look(b.job);
    if(b.action==='answer')return jobs.answer(b.job,b.text);
    if(b.action==='stop')return jobs.stop(b.job);
    if(b.action==='link')return jobs.link(b.job,b.url,env);
    if(b.action==='files')return files(b.path,b.ext,env);
    if(b.action==='folders')return folders(b.path,env);
    if(b.action==='newFolder')return newFolder(b.path,b.name);
    return {error:'Unknown action.'};
  };
}
