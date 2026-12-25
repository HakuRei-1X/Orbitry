// Looking after Orbitry: the safety net for risky commands, backups, clearing old copies, and what went wrong.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomBytes} from 'node:crypto';
import {place} from './names.mjs';
import {RISKY} from './allow.mjs';
const FILES=['state.json','history.json','history-meta.json','learned.json','profiles.json','allow-rules.json','activity.json'],DIRS=['chats','local-chats','memory','skills'],NAME=/^(Orbitry|Tandem) backup [\d-]+ [\d.]+\.zip$/;
const readJson=(f,d)=>{try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch{return d}};
function size(p){let n=0;try{const s=fs.lstatSync(p);if(s.isSymbolicLink())return 0;if(s.isFile())return s.size;for(const f of fs.readdirSync(p))n+=size(path.join(p,f))}catch{}return n}
export function createCare({here,spawn,ckpt,chatLog,every,flush=()=>{},wallInUse=()=>[],docs=path.join(os.homedir(),'Documents')}){
  const file=path.join(here,'safety.json'),store=place(docs,'Orbitry backups'),cks=path.join(here,'checkpoints');
  const run=(exe,args)=>new Promise(ok=>{let err='',p;try{p=spawn(exe,args,{windowsHide:true})}catch(e){return ok({code:-1,err:e.message})}p.stderr?.on('data',d=>err=(err+d).slice(-400));p.on('error',e=>ok({code:-1,err:e.message}));p.on('close',code=>ok({code,err}))});
  // Before a risky command runs without a question, the project's files are saved so it can be undone.
  async function guard(cwd,command,who=''){
    if(every()!=='all'||!RISKY.test(command))return;let t;
    const hash=await Promise.race([ckpt.snapshot(cwd,'before a risky command'),new Promise(r=>{t=setTimeout(()=>r(''),30000)})]);clearTimeout(t);
    const l=readJson(file,[]);l.unshift({id:randomBytes(5).toString('hex'),time:Date.now(),cwd,command:String(command).slice(0,500),who:String(who).slice(0,60),hash:hash||''});
    try{fs.writeFileSync(file,JSON.stringify(l.slice(0,100)))}catch{}
  }
  // Copies of project folders that are gone, or that nothing used for 60 days.
  function oldCopies(){
    const out=[];try{for(const d of fs.readdirSync(cks)){if(!/^[0-9a-f]{16}\.git$/.test(d))continue;const at=path.join(cks,d);let cwd='';try{cwd=fs.readFileSync(place(at,'orbitry-folder.txt'),'utf8').trim()}catch{continue}
      const used=Math.max(...['index','logs/HEAD','HEAD'].map(f=>fs.statSync(path.join(at,f),{throwIfNoEntry:false})?.mtimeMs||0)),root=path.parse(cwd).root,gone=!!root&&fs.existsSync(root)&&!fs.existsSync(cwd);
      if(gone||used&&Date.now()-used>60*864e5)out.push({id:d,cwd,gone,used,size:size(at)})}}catch{}return out;
  }
  // Things Orbitry can make again or does not read any more. Only these two, and only when asked.
  const idleWall=()=>{const dir=path.join(here,'wall-cache'),used=new Set(wallInUse().map(f=>path.basename(f)));try{return fs.readdirSync(dir).filter(f=>/^[0-9a-f]{16}\.mp4$/.test(f)&&!used.has(f)).map(f=>path.join(dir,f))}catch{return []}},oldBrowser=()=>[path.join(here,'edge-profile')].filter(f=>fs.existsSync(f)),sum=l=>l.reduce((n,f)=>n+(fs.statSync(f).isDirectory()?size(f):fs.statSync(f).size),0);
  const scrub=s=>String(s).split(os.homedir()).join('~').split(os.homedir().replace(/\\/g,'/')).join('~').replace(new RegExp('\\b'+os.userInfo().username.replace(/[^\w]/g,'.')+'\\b','gi'),'user').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g,'(email)').replace(/\b(sk|gh[pousr]|xox[abp]|AIza)[-_A-Za-z0-9]{12,}/g,'(key)').replace(/[A-Za-z0-9_-]{40,}/g,'(long code)');
  const errors=()=>{try{const f=path.join(here,'server-error.txt'),s=fs.readFileSync(f,'utf8').slice(-6000);return {time:fs.statSync(f).mtimeMs,text:scrub(s.split(/\n\n+/).filter(Boolean).slice(-3).join('\n\n')).slice(-3000)}}catch{return null}};
  const act={
    safety:()=>({list:readJson(file,[])}),
    async undo(b){const x=readJson(file,[]).find(x=>x.id===b.id);if(!x?.hash)return {error:'There is no saved copy for that one.'};const r=await ckpt.restore(x.cwd,x.hash);return r.ok?{ok:true,undo:r.undo,cwd:x.cwd}:{error:r.error}},
    async redo(b){const x=readJson(file,[]).find(x=>x.cwd===b.cwd);if(!x)return {error:'Unknown folder.'};const r=await ckpt.restore(x.cwd,b.hash);return r.ok?{ok:true}:{error:r.error}},
    async backup(b){
      flush();const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'orbitry-backup-'));
      try{
        for(const f of FILES)if(fs.existsSync(path.join(here,f)))fs.copyFileSync(path.join(here,f),path.join(tmp,f));
        for(const d of DIRS)if(fs.existsSync(path.join(here,d)))fs.cpSync(path.join(here,d),path.join(tmp,d),{recursive:true});
        fs.writeFileSync(path.join(tmp,'settings.json'),JSON.stringify(Object.fromEntries(Object.entries(b.settings||{}).filter(([k,v])=>/^(orbitry|cx)/.test(k)&&typeof v==='string'&&v.length<2e6))));
        const d=new Date(),p=n=>String(n).padStart(2,'0'),name=`Orbitry backup ${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.${p(d.getSeconds())}.zip`;
        fs.mkdirSync(store,{recursive:true});const to=path.join(store,name),r=await run(path.join(process.env.SystemRoot||'C:/Windows','System32','tar.exe'),['-a','-c','-f',to,'-C',tmp,...fs.readdirSync(tmp)]);
        if(r.code!==0){fs.rmSync(to,{force:true});return {error:'Could not make the backup. '+r.err.slice(0,200)}}
        return {ok:true,name,folder:store,size:fs.statSync(to).size};
      }finally{fs.rmSync(tmp,{recursive:true,force:true})}
    },
    backups(){try{return {folder:store,list:fs.readdirSync(store).filter(f=>NAME.test(f)).map(name=>{const s=fs.statSync(path.join(store,name));return {name,time:s.mtimeMs,size:s.size}}).sort((a,b)=>b.time-a.time)}}catch{return {folder:store,list:[]}}},
    // Brings back chats that are missing here or newer in the backup. Nothing that exists is removed.
    async bring(b){
      if(!NAME.test(b.name||'')||!fs.existsSync(path.join(store,b.name)))return {error:'That backup is gone.'};const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'orbitry-bring-'));
      try{
        const r=await run(path.join(process.env.SystemRoot||'C:/Windows','System32','tar.exe'),['-x','-f',path.join(store,b.name),'-C',tmp]);if(r.code!==0)return {error:'That backup cannot be opened.'};
        const have=new Map(chatLog.list().map(c=>[c.id,c.updated]));let n=0;const dir=path.join(tmp,'chats');
        for(const f of fs.existsSync(dir)?fs.readdirSync(dir):[]){const at=path.join(dir,f);if(!f.endsWith('.json')||!fs.lstatSync(at).isFile())continue;const c=readJson(at,null);if(c&&(!have.has(c.id)||have.get(c.id)<c.updated)&&chatLog.handle({action:'save',chat:c}).ok)n++}
        return {ok:true,chats:n,settings:readJson(path.join(tmp,'settings.json'),{})};
      }finally{fs.rmSync(tmp,{recursive:true,force:true})}
    },
    space(){const old=oldCopies();return {all:size(cks),chats:size(path.join(here,'chats')),pictures:size(path.join(here,'attachment-cache')),wallpapers:size(path.join(here,'wall-cache')),idleWall:sum(idleWall()),oldBrowser:sum(oldBrowser()),old}},
    clean(b){const l=b.what==='wall'?idleWall():b.what==='browser'?oldBrowser():[];let n=0,stuck=0;for(const f of l){const s=sum([f]);try{fs.rmSync(f,{recursive:true,force:true});n+=s}catch{stuck++}}return stuck&&!n?{error:'Windows is still using it. Try again after a restart.'}:{ok:true,freed:n}},
    clear(b){let n=0;for(const x of oldCopies())if(Array.isArray(b.ids)&&b.ids.includes(x.id)){fs.rmSync(path.join(cks,x.id),{recursive:true,force:true});n+=x.size}return {ok:true,freed:n}},
    health(){let free=null;try{const s=fs.statfsSync(here);free=s.bavail*s.bsize}catch{}return {free,error:errors(),version:readJson(path.join(here,'version.json'),{}).version,windows:os.release(),memory:Math.round(process.memoryUsage().rss/1048576)}},
    news:()=>({version:readJson(path.join(here,'version.json'),{}).version,...readJson(path.join(here,'whatsnew.json'),{items:[]})})
  };
  return {guard,async handle(b){if(!Object.hasOwn(act,b.action))return {error:'Unknown action.'};try{return await act[b.action](b)}catch(e){return {error:e.message}}}};
}
