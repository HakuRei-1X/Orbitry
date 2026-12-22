import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const dirs=p=>{try{return fs.readdirSync(p,{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>path.join(p,e.name))}catch{return []}};
function read(root,file,max=150000){
  try{
    const p=path.resolve(root,file);
    if(!fs.realpathSync(p).startsWith(fs.realpathSync(root)+path.sep)||fs.statSync(p).size>max)return;
    return fs.readFileSync(p);
  }catch{}
}
function art(root,file){
  if(typeof file!=='string')return '';
  const mime={'.png':'png','.svg':'svg+xml','.webp':'webp','.jpg':'jpeg','.jpeg':'jpeg'}[path.extname(file).toLowerCase()];
  const bytes=mime&&read(root,file,90000);
  return bytes?'data:image/'+mime+';base64,'+bytes.toString('base64'):'';
}
const clean=x=>typeof x==='string'?x.replace(/\s+/g,' ').trim().slice(0,350):'';
function field(text,key){
  const re=new RegExp('^'+key+':[^\\S\\r\\n]*(.*(?:\\r?\\n[ \\t]+[^\\r\\n]*)*)','m');
  return clean(text.match(re)?.[1]).replace(/^[>|][-+]?\s*|^["']|["']$/g,'');
}
export function catalog(home=os.homedir()){
  const entries=new Map();
  function add(info,agent){
    const id=info.kind+':'+info.name.toLowerCase();
    if(!info.name||entries.size>=350)return;
    if(!entries.has(id))entries.set(id,{...info,agents:[]});
    const item=entries.get(id);
    if(!item.agents.includes(agent))item.agents.push(agent);
    if(!item.image)item.image=info.image;
  }
  function skills(root,agent,parent={},depth=0){
    if(depth>4)return;
    for(const dir of dirs(root)){
      const text=read(dir,'SKILL.md',500000)?.toString('utf8');
      if(!text){skills(dir,agent,parent,depth+1);continue}
      const meta=text.replace(/^\uFEFF/,'').match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1]||'';
      const ui=read(dir,'agents/openai.yaml')?.toString('utf8').replace(/^  /gm,'')||'';
      const name=field(meta,'name')||path.basename(dir);
      if(!/^[\w.-]+$/.test(name))continue;
      add({kind:'Skill',name,title:field(ui,'display_name')||name,description:field(ui,'short_description')||field(meta,'description'),publisher:parent.publisher||'',plugin:parent.name||'',image:art(dir,field(ui,'icon_large'))||parent.image||''},agent);
    }
  }
  for(const agent of ['codex','claude']){
    const root=path.join(home,'.'+agent);
    for(const market of dirs(path.join(root,'plugins/cache')))for(const plug of dirs(market)){
      for(const dir of dirs(plug).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))){
        let m;try{m=JSON.parse(read(dir,'.'+agent+'-plugin/plugin.json'))}catch{continue}
        if(!m?.name)continue;
        const ui=m.interface||{},item={kind:'Plugin',name:clean(m.name),title:clean(ui.displayName)||clean(m.name),publisher:clean(ui.developerName)||clean(m.author?.name),description:clean(ui.shortDescription)||clean(m.description),version:clean(m.version),image:art(dir,ui.logo)||art(dir,ui.composerIcon)};
        add(item,agent);skills(path.join(dir,'skills'),agent,item);break;
      }
    }
    skills(path.join(root,'skills'),agent);
  }
  return [...entries.values()].sort((a,b)=>a.title.localeCompare(b.title));
}
