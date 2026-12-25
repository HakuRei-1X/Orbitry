// Safe copies of big creative files (Blender, Photoshop, video, sound). The normal checkpoints leave these out to stay small,
// so this keeps whole copies next to them: one when a file is new or changed, just before a model starts to work.
import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';
export const WORKS=/\.(blend|psd|psb|kra|clip|aep|prproj|drp|c4d|max|ma|mb|ztl|zpr|spp|mogrt|veg|fcpxml)$/i,MEDIA=/\.(mp4|mov|mkv|avi|webm|m4v|mxf|wav|mp3|flac|aif|aiff|m4a|ogg)$/i;
export const SKIP=/^(\.git|node_modules|\.venv|venv|__pycache__|\.next|dist|build|out|target|obj|webview-data|attachment-cache|wall-cache|checkpoints|\.orbitry|.*-profile)$/i;
const GB=1024**3,MOST=60000,MARKS=300,HASH=/^[0-9a-f]{40}$/;
const read=(f,d)=>{try{return JSON.parse(fs.readFileSync(f,'utf8'))}catch{return d}};
export function createBig(root,{free=dir=>{const s=fs.statfsSync(dir);return s.bavail*s.bsize},spare=10*GB}={}){
  const cfg=path.join(root,'big-files.json'),limit=()=>{const n=read(cfg,{}).gb;return (Number.isFinite(n)&&n>=0?n:10)*GB};
  const dirOf=id=>path.join(root,id+'.big'),load=id=>{const x=read(path.join(dirOf(id),'index.json'),{});return {cwd:x.cwd||'',copies:x.copies||{},marks:x.marks||{},missed:x.missed||[]}};
  const write=(id,x)=>{fs.mkdirSync(dirOf(id),{recursive:true});const f=path.join(dirOf(id),'index.json');fs.writeFileSync(f+'.new',JSON.stringify(x));fs.renameSync(f+'.new',f)};
  const nameOf=(p,s)=>createHash('sha1').update(p.toLowerCase()+'|'+s.size+'|'+s.mtimeMs).digest('hex').slice(0,20),fits=s=>s.size<=(limit()/2);
  async function scan(cwd){
    const out=[];let seen=0;
    const go=async(dir,rel,deep)=>{
      let l;try{l=await fs.promises.readdir(dir,{withFileTypes:true})}catch{return}
      for(const e of l){if(++seen>MOST)return;if(e.isSymbolicLink())continue;const r=rel?rel+'/'+e.name:e.name;
        if(e.isDirectory()){if(deep<12&&!SKIP.test(e.name))await go(path.join(dir,e.name),r,deep+1)}
        else if(WORKS.test(e.name)||MEDIA.test(e.name)){try{const s=await fs.promises.stat(path.join(dir,e.name));if(s.size)out.push({p:r,size:s.size,mtimeMs:s.mtimeMs})}catch{}}}
    };
    await go(cwd,'',0);return out;
  }
  const all=()=>{try{return fs.readdirSync(root).filter(d=>/^[0-9a-f]{16}\.big$/.test(d)).map(d=>d.slice(0,-4))}catch{return []}};
  const used=()=>all().reduce((n,id)=>n+Object.values(load(id).copies).reduce((m,c)=>m+c.size,0),0);
  // Older copies go first. The newest copy of each file stays.
  function room(need){
    const cap=limit();if(need>cap)return false;let have=used();const old=[];
    const enough=()=>{try{return have+need<=cap&&free(root)-need>=spare}catch{return false}};
    if(enough())return true;
    for(const id of all()){const x=load(id),last=new Map();for(const [k,c] of Object.entries(x.copies))if(!last.has(c.p)||last.get(c.p)[1]<c.at)last.set(c.p,[k,c.at]);for(const [k,c] of Object.entries(x.copies))if(last.get(c.p)[0]!==k)old.push({id,k,at:c.at,size:c.size})}
    for(const o of old.sort((a,b)=>a.at-b.at)){if(enough())break;drop(o.id,[o.k]);have-=o.size}
    return enough();
  }
  function drop(id,keys){const x=load(id);for(const k of keys){try{fs.rmSync(path.join(dirOf(id),k),{force:true})}catch{}delete x.copies[k]}write(id,x)}
  // Saves what is new since the last time and remembers which files belong to this checkpoint.
  async function keep(id,cwd,hash){
    const now=await scan(cwd);if(!now.length&&!fs.existsSync(dirOf(id)))return {files:0,missed:[]};
    const missed=[],mark={};now.sort((a,b)=>WORKS.test(b.p)-WORKS.test(a.p)||a.size-b.size); // Your work files first, then footage from small to large.
    let x=load(id);x.cwd=cwd;write(id,x);
    for(const f of now){
      const k=nameOf(f.p,f),to=path.join(dirOf(id),k);mark[f.p]=k;if(x.copies[k]&&fs.existsSync(to))continue;
      if(!limit()||!fits(f)||!room(f.size)){missed.push({p:f.p,size:f.size});continue}
      const from=path.join(cwd,f.p);
      try{await fs.promises.copyFile(from,to+'.part');const s=await fs.promises.stat(from),c=await fs.promises.stat(to+'.part');if(s.size!==f.size||s.mtimeMs!==f.mtimeMs||c.size!==f.size)throw Error('changed');await fs.promises.rename(to+'.part',to);x=load(id);x.copies[k]={p:f.p,size:f.size,mtime:f.mtimeMs,at:Date.now()};write(id,x)}
      catch{try{fs.rmSync(to+'.part',{force:true})}catch{}missed.push({p:f.p,size:f.size})}
    }
    x=load(id);if(HASH.test(hash||'')){x.marks[hash]=mark;const l=Object.keys(x.marks);for(const h of l.slice(0,Math.max(0,l.length-MARKS)))delete x.marks[h]}x.missed=missed;write(id,x);return {files:now.length,missed};
  }
  // Puts one copy back. The file as it is now is saved first, so this can be undone too.
  async function put(id,cwd,k){
    const c=load(id).copies[k],from=path.join(dirOf(id),k),to=c&&path.join(cwd,c.p);if(!c||!fs.existsSync(from))return {error:'That copy is gone.'};
    const s=fs.statSync(to,{throwIfNoEntry:false});if(s&&s.size===c.size&&s.mtimeMs===c.mtime)return {ok:true,same:true};
    await fs.promises.mkdir(path.dirname(to),{recursive:true});const tmp=to+'.orbitry-back';
    try{await fs.promises.copyFile(from,tmp);await fs.promises.utimes(tmp,new Date(),new Date(c.mtime));await fs.promises.rename(tmp,to);return {ok:true}}
    catch{try{fs.rmSync(tmp,{force:true})}catch{}return {error:path.basename(to)+' is open in another program. Close it there and try again.'}}
  }
  // Every big file as it was at a checkpoint. New files stay: they may be your exports.
  async function back(id,cwd,hash){
    const x=load(id),mark=x.marks[hash];if(!mark)return {back:[],failed:[]};const ok=[],failed=[];
    for(const [p,k] of Object.entries(mark)){const s=fs.statSync(path.join(cwd,p),{throwIfNoEntry:false});if(s&&nameOf(p,s)===k)continue;const r=await put(id,cwd,k);r.ok?r.same||ok.push(p):failed.push(p)}
    return {back:ok,failed};
  }
  function between(id,a,b){
    const m=load(id).marks,x=m[a],y=m[b];if(!x||!y)return [];
    return [...new Set([...Object.keys(x),...Object.keys(y)])].filter(p=>x[p]!==y[p]).map(p=>({path:p,add:null,del:null,big:x[p]?y[p]?'changed':'deleted':'new'}));
  }
  function list(id){const x=load(id);return {gb:limit()/GB,used:used(),missed:x.missed||[],copies:Object.entries(x.copies).map(([k,c])=>({id:k,p:c.p,size:c.size,at:c.at})).sort((a,b)=>b.at-a.at)}}
  // Copies of a project folder that is gone, or that were not used for 60 days, go when Orbitry starts.
  function tidy(){for(const id of all()){const x=load(id),l=Object.values(x.copies),r=path.parse(x.cwd).root,s=fs.statSync(path.join(dirOf(id),'index.json'),{throwIfNoEntry:false});if(!l.length||s&&Date.now()-s.mtimeMs<60*864e5)continue;if(!x.cwd||fs.existsSync(r))try{fs.rmSync(dirOf(id),{recursive:true,force:true})}catch{}}}
  return {keep,back,put,between,list,scan,tidy,used,set:gb=>{if(![0,5,10,25,50,100].includes(gb))return {error:'Choose a size from the list.'};fs.mkdirSync(root,{recursive:true});fs.writeFileSync(cfg,JSON.stringify({gb}));return {ok:true}}};
}
