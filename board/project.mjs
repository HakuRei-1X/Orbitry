// Project features: pictures before and after, tests, sharing an app, partner updates, the shared room and the Roblox Studio link.
import {place} from './names.mjs';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createHash,randomBytes} from 'node:crypto';import {pathToFileURL} from 'node:url';
const HASH=/^[0-9a-f]{40}$/,LEAVE=/^(node_modules|\.git|\.venv|venv|__pycache__|\.next|target|\.orbitry|\.tandem|\.ssh|\.aws)$/i,SECRET=/^\.env(?!\.example$)|\.(pem|key|pfx|p12|ppk|kdbx)$|^(id_rsa|id_ed25519|credentials(\.json)?|secrets?\.(json|ya?ml|toml)|\.npmrc|\.netrc|\.pypirc|service-account.*\.json)$/i;
const one=(s,n)=>String(s||'').replace(/[\x00-\x1f]+/g,' ').trim().slice(0,n),TAR=path.join(process.env.SystemRoot||'C:/Windows','System32','tar.exe');
export function createProject({here,spawn,run,ckpt,nda,tools=()=>({}),docs=path.join(os.homedir(),'Documents'),rooms=path.join(here,'rooms'),mcp=path.join(process.env.LOCALAPPDATA||'','Roblox','mcp.bat'),isPrivate}){
  const isDir=p=>typeof p==='string'&&path.isAbsolute(p)&&!!fs.statSync(p,{throwIfNoEntry:false})?.isDirectory();
  const folder=p=>{if(!isDir(p))throw Error('Choose a project folder for this chat first.');const q=path.resolve(p),home=os.homedir().toLowerCase(),l=q.toLowerCase();if(l===path.parse(l).root||home===l||home.startsWith(l+path.sep)||['documents','desktop','downloads'].some(x=>l===path.join(home,x)))throw Error('This folder is too broad. Choose the folder of one project.');return q};
  const open=(cwd,what)=>{if(nda?.find(cwd))throw Error('This project is under NDA, so '+what+' is off.')};
  const go=(exe,args,cwd,ms,env)=>new Promise(ok=>{
    let out='',p,late=false;try{p=spawn(exe,args,{cwd,windowsHide:true,env:env||process.env})}catch(e){return ok({code:-1,out:e.message})}
    const t=setTimeout(()=>{late=true;try{spawn('taskkill',['/PID',String(p.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'})}catch{}},ms);
    for(const s of [p.stdout,p.stderr])s?.on('data',d=>{out=(out+d).slice(-60000)});p.stdin?.on('error',()=>{});p.stdin?.end();
    p.on('error',e=>{clearTimeout(t);ok({code:-1,out:e.message})});p.on('close',code=>{clearTimeout(t);ok({code,out,late})});
  });
  const browser=()=>[process.env['ProgramFiles(x86)'],process.env.ProgramFiles].filter(Boolean).flatMap(r=>[path.join(r,'Microsoft/Edge/Application/msedge.exe'),path.join(r,'Google/Chrome/Application/chrome.exe')]).find(f=>fs.existsSync(f));
  async function picture(file,tmp,name){
    const exe=browser();if(!exe)throw Error('Edge or Chrome is needed to take the pictures.');const to=path.join(tmp,name+'.png');if(!fs.existsSync(file))return '';
    await go(exe,['--headless=new','--disable-gpu','--no-first-run','--disable-extensions','--hide-scrollbars','--allow-file-access-from-files','--user-data-dir='+path.join(tmp,'profile-'+name),'--window-size=1280,800','--virtual-time-budget=4000','--screenshot='+to,pathToFileURL(file).href],tmp,30000);
    return fs.existsSync(to)?'data:image/png;base64,'+fs.readFileSync(to).toString('base64'):'';
  }
  const json=f=>{try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch{return null}};
  function testOf(cwd){
    const p=json(path.join(cwd,'package.json')),t=p?.scripts?.test;if(t&&!/no test specified/.test(t))return {name:'npm test',exe:'cmd.exe',args:['/d','/s','/c','npm test']};
    const has=f=>fs.existsSync(path.join(cwd,f));if(has('Cargo.toml'))return {name:'cargo test',exe:'cargo',args:['test']};if(has('go.mod'))return {name:'go test ./...',exe:'go',args:['test','./...']};
    if(fs.readdirSync(cwd).some(f=>/\.(sln|csproj)$/i.test(f)))return {name:'dotnet test',exe:'dotnet',args:['test']};
    if(has('pytest.ini')||has('conftest.py')||has('tests')&&(has('pyproject.toml')||has('requirements.txt')||fs.readdirSync(path.join(cwd,'tests')).some(f=>/^test_.*\.py$/.test(f))))return {name:'pytest',exe:'python',args:['-m','pytest','-q']};
    if(p?.scripts?.build)return {name:'npm run build',exe:'cmd.exe',args:['/d','/s','/c','npm run build']};return null;
  }
  const git=(cwd,...a)=>run('git',['-c','core.quotepath=false',...a],cwd),need=async(cwd,...a)=>{const r=await git(cwd,...a);if(r.code!==0)throw Error(one(r.err||r.out||'Git could not do that.',300));return r.out};
  const origin=async cwd=>{const r=await git(cwd,'remote','get-url','origin');if(r.code||!r.out)throw Error('This project is not on GitHub yet. Use the Versions button to put it there first.');return r.out.trim()};
  const repoOf=u=>/github\.com[:/]([\w.-]+\/[\w.-]+?)(\.git)?$/i.exec(u)?.[1]||'';
  const secret=isPrivate||(async u=>{const r=repoOf(u);if(!r)return false;const x=await run('gh',['repo','view',r,'--json','isPrivate','--jq','.isPrivate'],here);return x.code===0&&x.out.trim()==='true'});
  const rooming=new Map(),lined=(k,fn)=>{const n=(rooming.get(k)||Promise.resolve()).then(fn,fn);rooming.set(k,n.catch(()=>{}));return n};
  // The room is a branch of its own in the project's private repository: one small file for each message. The project's files are never touched.
  async function room(cwd,post,after){
    const url=await origin(cwd);if(!await secret(url))throw Error('The room only works in a private GitHub repository you are signed in to, because everyone who can read the repository can read the room.');
    const dir=path.join(rooms,createHash('sha1').update(url.toLowerCase()).digest('hex').slice(0,16)),old=(await git(cwd,'ls-remote','--heads','origin','tandem-room')).out,B=/tandem-room/.test(old||'')?'tandem-room':'orbitry-room'; // A room started before the rename stays where the others are.
    return lined(dir,async()=>{
      if(!fs.existsSync(path.join(dir,'.git'))){fs.mkdirSync(dir,{recursive:true});await need(dir,'init','-q','-b',B);await need(dir,'remote','add','origin',url)}
      const pull=async()=>{const r=await git(dir,'fetch','-q','origin',B);if(r.code!==0){if(/couldn.t find remote ref/i.test(r.err+r.out))return false;throw Error(one(r.err||'Could not reach GitHub.',200))}await need(dir,'reset','-q','--hard','FETCH_HEAD');return true};await pull();
      if(post){
        const m={by:one(post.by,40)||'Someone',time:Date.now(),text:String(post.text||'').slice(0,4000),...(post.chat?{chat:String(post.chat).slice(0,900000),name:one(post.name,80)}:{})};if(!m.text&&!m.chat)throw Error('Write something first.');
        const f=m.time+'-'+randomBytes(4).toString('hex')+'.json';let sent=false,why='';
        for(let i=0;i<4&&!sent;i++){if(i)await pull();fs.mkdirSync(path.join(dir,'room'),{recursive:true});fs.writeFileSync(path.join(dir,'room',f),JSON.stringify(m));await need(dir,'add','-f','room/'+f);const [n,e]=[(await git(cwd,'config','user.name')).out,(await git(cwd,'config','user.email')).out];
          await need(dir,'-c','user.name='+(n||'Orbitry'),'-c','user.email='+(e||'orbitry@localhost'),'-c','commit.gpgsign=false','commit','-q','-m','Room message');const r=await git(dir,'push','-q','origin','HEAD:refs/heads/'+B);sent=r.code===0;why=r.err}
        if(!sent){await pull().catch(()=>{});throw Error('Could not send it. '+one(why,200))}
      }
      const at=path.join(dir,'room');let names=[];try{names=fs.readdirSync(at).filter(f=>/^\d{13}-[0-9a-f]{8}\.json$/.test(f)).sort().slice(-200)}catch{}
      return {repo:repoOf(url)||url,list:names.map(f=>{const m=json(path.join(at,f));return m&&{id:f.slice(0,-5),by:one(m.by,40),time:+m.time||0,text:String(m.text||'').slice(0,4000),...(m.chat?{chat:true,name:one(m.name,80)}:{})}}).filter(Boolean)};
    });
  }
  const act={
    async shots(b){
      const cwd=folder(b.cwd),rel=path.relative(cwd,path.resolve(cwd,String(b.page||'')));if(!rel||rel.startsWith('..')||path.isAbsolute(rel)||!/\.html?$/i.test(rel))throw Error('There is no page to take a picture of.');
      if(!HASH.test(b.before||''))throw Error('There is no saved copy from before that answer.');const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'orbitry-shot-'));
      try{const side=async(h,name)=>{if(!h)return picture(path.join(cwd,rel),tmp,name);const d=path.join(tmp,name);fs.mkdirSync(d);const r=await ckpt.exportAt(cwd,h,d);if(r.error)throw Error(r.error);return picture(path.join(d,rel),tmp,name)};
        const [before,after]=await Promise.all([side(b.before,'before'),side(HASH.test(b.after||'')?b.after:'','after')]);return {before,after}}finally{fs.rm(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:300},()=>{})}
    },
    async test(b){const cwd=folder(b.cwd),t=testOf(cwd);if(!t)return {none:true};if(b.look)return {name:t.name};const env={...process.env,CI:'1'};for(const k of Object.keys(env))if(/^(ORBITRY_|HARNESS_)|_API_KEY$|_TOKEN$/i.test(k))delete env[k];const r=await go(t.exe,t.args,cwd,300000,env);return {name:t.name,ok:r.code===0&&!r.late,late:r.late===true,out:r.out.replace(/\x1b\[[0-9;]*[A-Za-z]/g,'').slice(-6000)}},
    async share(b){
      const cwd=folder(b.cwd);open(cwd,'sharing');const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'orbitry-share-')),to=path.join(tmp,'app');let size=0,n=0;const left=[];
      const copy=(from,at)=>{fs.mkdirSync(at,{recursive:true});for(const e of fs.readdirSync(from,{withFileTypes:true})){const f=path.join(from,e.name),rel=path.relative(cwd,f);if(e.isSymbolicLink()||LEAVE.test(e.name)||SECRET.test(e.name)){left.push(rel);continue}if(e.isDirectory())copy(f,path.join(at,e.name));else if(e.isFile()){size+=fs.statSync(f).size;n++;if(size>200e6||n>20000)throw Error('This project is too large to share this way (200 MB at most).');fs.copyFileSync(f,path.join(at,e.name))}}};
      try{copy(cwd,to);if(!n)throw Error('This folder is empty.');const dir=place(docs,'Orbitry shared'),d=new Date(),name=path.basename(cwd).replace(/[^\w .-]+/g,'-')+' '+d.toISOString().slice(0,10)+' '+randomBytes(2).toString('hex')+'.zip';fs.mkdirSync(dir,{recursive:true});
        const r=await go(TAR,['-a','-c','-f',path.join(dir,name),'-C',to,...fs.readdirSync(to)],tmp,120000);if(r.code!==0)throw Error('Could not make the zip.');return {path:path.join(dir,name),folder:dir,files:n,size:fs.statSync(path.join(dir,name)).size,left:left.slice(0,30)}}finally{fs.rmSync(tmp,{recursive:true,force:true})}
    },
    newApp(b){const name=one(b.name,50).replace(/[<>:"/\\|?*]/g,'').replace(/[. ]+$/,'');if(!name||/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name))throw Error('Give the app a name.');const dir=path.join(place(docs,'Orbitry apps'),name);if(fs.existsSync(dir))throw Error('You already have an app with that name.');fs.mkdirSync(dir,{recursive:true});return {cwd:dir}},
    async partner(b){
      const cwd=folder(b.cwd);open(cwd,'looking on GitHub');await origin(cwd);const f=await git(cwd,'fetch','-q','--no-tags','origin');if(f.code!==0)throw Error('Could not reach GitHub. '+one(f.err,200));
      const me=(await git(cwd,'config','user.email')).out,r=await need(cwd,'log','--exclude=origin/HEAD','--exclude=origin/orbitry-room','--exclude=origin/tandem-room','--remotes=origin','--not','HEAD','-n','60','--format=%H%x1f%an%x1f%ae%x1f%ct%x1f%s%x1f%S','--source');
      const list=r?r.split(/\r?\n/).map(l=>{const [id,by,mail,t,text,from]=l.split('\x1f');return {id,by:one(by,60),mine:!!me&&mail===me,time:+t*1000,text:one(text,200),branch:one(from,120).replace(/^(refs\/remotes\/)?origin\//,'')}}):[];
      for(const x of list.slice(0,20))x.files=(await git(cwd,'show','--format=','--name-only',x.id)).out.split(/\r?\n/).filter(Boolean).slice(0,30);
      return {list,dirty:!!(await git(cwd,'status','--porcelain')).out};
    },
    async room(b){const cwd=folder(b.cwd);open(cwd,'the shared room');return room(cwd,b.post)},
    async roomChat(b){const cwd=folder(b.cwd);open(cwd,'the shared room');if(!/^\d{13}-[0-9a-f]{8}$/.test(b.id||''))throw Error('Unknown message.');const u=await origin(cwd),m=json(path.join(rooms,createHash('sha1').update(u.toLowerCase()).digest('hex').slice(0,16),'room',b.id+'.json'));if(!m?.chat)throw Error('That chat is gone.');return {chat:m.chat}},
    keep(b){const dir=path.join(here,'attachment-cache'),f=path.join(dir,'shared-chat-'+randomBytes(6).toString('hex')+'.md');fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(f,String(b.text||'').slice(0,2e6));return {path:f}},
    roblox(){return {ready:!!mcp&&fs.existsSync(mcp),claude:!!tools().claude,codex:!!tools().codex}},
    async robloxLink(b){
      if(!fs.existsSync(mcp))throw Error('Open Roblox Studio once and turn on "Enable Studio as MCP server" there. Then try again.');const who=b.who==='codex'?'codex':'claude',exe=tools()[who];if(!exe)throw Error((who==='codex'?'Codex':'Claude Code')+' is not installed.');
      const tail=['cmd.exe','/c',mcp],r=b.off?await run(exe,['mcp','remove',...(who==='claude'?['--scope','user']:[]),'Roblox_Studio'],here):await run(exe,who==='claude'?['mcp','add','--scope','user','Roblox_Studio','--',...tail]:['mcp','add','Roblox_Studio','--',...tail],here);
      if(r.code!==0&&!/already exists/i.test(r.err+r.out))throw Error(one(r.err||r.out,250)||'Could not change the link.');return {ok:true};
    },
    nda(b){if(b.set!==undefined)nda.set(b.cwd,b.set===true,Array.isArray(b.ok)?b.ok:[]);const x=nda.find(b.cwd);return {on:!!x,ok:x?.ok||[],folder:x?.cwd||'',all:nda.all().map(y=>y.cwd)}}
  };
  const snap=async f=>{const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'orbitry-shot-'));try{return await picture(f,tmp,'page')}finally{fs.rm(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:300},()=>{})}};
  return {folder,browser,picture:snap,async handle(b){if(!Object.hasOwn(act,b.action))return {error:'Unknown action.'};try{return await act[b.action](b)}catch(e){return {error:e.message}}}};
}
