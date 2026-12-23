// Plugins and skills installed for Codex and Claude. Read once and kept, so the menu opens at once; pictures are sent only when seen.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createHash} from 'node:crypto';

const kids=async(p,want='dir')=>{try{return (await fs.readdir(p,{withFileTypes:true})).filter(e=>want==='dir'?e.isDirectory():e.isFile()).map(e=>path.join(p,e.name))}catch{return []}};
async function within(root,file){const [a,b]=await Promise.all([fs.realpath(path.resolve(root,file)),fs.realpath(root)]);return a.startsWith(b+path.sep)?a:''}
async function read(root,file,max=150000){try{const p=await within(root,file);if(!p||(await fs.stat(p)).size>max)return;return await fs.readFile(p)}catch{}}
const MIME={'.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg'};
const arts=new Map(); // picture id -> file. Only pictures found below can be asked for.
async function art(root,file){
  if(typeof file!=='string'||!MIME[path.extname(file).toLowerCase()])return '';
  try{const p=await within(root,file),s=p&&await fs.stat(p);if(!s||!s.isFile()||s.size>400000)return '';const id=createHash('sha1').update(p+s.mtimeMs).digest('hex').slice(0,20);arts.set(id,p);return '/plugin-art/'+id}catch{return ''}
}
export async function picture(id){const p=arts.get(id);if(!p)return null;try{return {type:MIME[path.extname(p).toLowerCase()],data:await fs.readFile(p)}}catch{return null}}
const clean=(x,n=350)=>typeof x==='string'?x.replace(/\s+/g,' ').trim().slice(0,n):'';
function field(text,key){
  const re=new RegExp('^'+key+':[^\\S\\r\\n]*(.*(?:\\r?\\n[ \\t]+[^\\r\\n]*)*)','m');
  return clean(text.match(re)?.[1],700).replace(/^[>|][-+]?\s*|^["']|["']$/g,'');
}
const front=t=>t.replace(/^\uFEFF/,'').match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1]||'';
async function scan(home){
  const entries=new Map();
  function add(info,agent){
    const id=info.kind+':'+info.name.toLowerCase();if(!info.name||entries.size>=600)return;
    if(!entries.has(id))entries.set(id,{...info,agents:[]});
    const item=entries.get(id);if(!item.agents.includes(agent))item.agents.push(agent);
    for(const k of ['image','description','version','publisher'])if(!item[k])item[k]=info[k];
    if(info.commands?.length>(item.commands?.length||0))item.commands=info.commands;if(info.tools?.length>(item.tools?.length||0))item.tools=info.tools;
  }
  async function skills(root,agent,parent={},depth=0){
    if(depth>4)return;
    await Promise.all((await kids(root)).map(async dir=>{
      const text=(await read(dir,'SKILL.md',500000))?.toString('utf8');if(!text)return skills(dir,agent,parent,depth+1);
      const meta=front(text),ui=(await read(dir,'agents/openai.yaml'))?.toString('utf8').replace(/^  /gm,'')||'',name=field(meta,'name')||path.basename(dir);
      if(!/^[\w.-]+$/.test(name))return;
      add({kind:'Skill',name,title:field(ui,'display_name')||name,description:field(ui,'short_description')||field(meta,'description'),publisher:parent.publisher||'',plugin:parent.name||'',folder:dir,image:await art(dir,field(ui,'icon_large'))||parent.image||''},agent);
    }));
  }
  for(const agent of ['codex','claude']){
    const root=path.join(home,'.'+agent),plugs=(await Promise.all((await kids(path.join(root,'plugins/cache'))).map(m=>kids(m)))).flat();
    await Promise.all(plugs.map(async plug=>{
      for(const dir of (await kids(plug)).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))){
        let m;try{m=JSON.parse(await read(dir,'.'+agent+'-plugin/plugin.json'))}catch{continue}
        if(!m?.name)continue;
        const ui=m.interface||{};
        const commands=await Promise.all((await kids(path.join(dir,'commands'),'file')).filter(f=>f.endsWith('.md')).slice(0,40).map(async f=>({name:path.basename(f,'.md'),text:field(front((await read(dir,path.relative(dir,f)))?.toString('utf8')||''),'description')})));
        let tools=[];try{const j=JSON.parse(await read(dir,'.mcp.json'));tools=Object.keys(j.mcpServers||j).slice(0,20).map(x=>clean(x,60))}catch{}
        const item={kind:'Plugin',name:clean(m.name),title:clean(ui.displayName)||clean(m.name),publisher:clean(ui.developerName)||clean(m.author?.name),description:clean(ui.shortDescription,700)||clean(m.description,700),version:clean(m.version,40),folder:dir,commands,tools,image:await art(dir,ui.logo)||await art(dir,ui.composerIcon)};
        add(item,agent);await skills(path.join(dir,'skills'),agent,item);break;
      }
    }));
    await skills(path.join(root,'skills'),agent);
  }
  return [...entries.values()].sort((a,b)=>a.title.localeCompare(b.title,undefined,{numeric:true}));
}
let kept=null,at=0,going=null;
// Answers from what is known and looks again in the background when that is more than half a minute old.
export async function catalog(home=os.homedir(),force=false){
  const look=()=>going||=scan(home).then(x=>{kept=x;at=Date.now();return x}).finally(()=>{going=null});
  if(!kept||force)return look();
  if(Date.now()-at>30000)look().catch(()=>{});
  return kept;
}
// How often each one was named or run. Every saved chat is read once, and again only after it changes.
const NAMED=/(?:use the |\/|["'`:(]|skill )([\w.-]+)/gi,seen=new Map();
export function mentions(rows){
  const out=new Map();
  for(const [t,time] of rows){const once=new Set();for(const m of (' '+String(t||'').slice(0,4000)).matchAll(NAMED)){const n=m[1].toLowerCase().replace(/\.+$/,'');if(once.has(n))continue;once.add(n);const h=out.get(n)||[0,0];h[0]++;h[1]=Math.max(h[1],time||0);out.set(n,h)}}
  return out;
}
export async function chatMentions(dir){
  const files=(await kids(dir,'file')).filter(f=>f.endsWith('.json')),live=new Set(files);for(const f of seen.keys())if(!live.has(f))seen.delete(f);
  for(let i=0;i<files.length;i+=8)await Promise.all(files.slice(i,i+8).map(async f=>{try{
    const s=await fs.stat(f),k=s.mtimeMs+'|'+s.size;if(seen.get(f)?.k===k)return;
    const c=JSON.parse(await fs.readFile(f,'utf8'));seen.set(f,{k,map:mentions((c.msgs||[]).flatMap(m=>m.who==='you'?[[m.text,m.time]]:(m.steps||[]).filter(s=>/skill/i.test(s?.tool||'')).map(s=>['skill '+s.text,m.time])))});
  }catch{}}));
  return [...seen.values()].map(x=>x.map);
}
