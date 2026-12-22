// Library: every file the agents made or changed, and every file the user sent, gathered from chat history.
import fs from 'node:fs';
import path from 'node:path';

const KINDS={'.png':'image','.jpg':'image','.jpeg':'image','.gif':'image','.webp':'image','.bmp':'image','.svg':'image',
  '.mp4':'video','.webm':'video','.mov':'video','.mp3':'audio','.wav':'audio','.ogg':'audio',
  '.pdf':'document','.docx':'document','.doc':'document','.txt':'document','.md':'document','.xlsx':'document','.csv':'document','.pptx':'document',
  '.zip':'archive','.7z':'archive','.rar':'archive','.exe':'app','.msi':'app'};
const kindOf=p=>KINDS[path.extname(p).toLowerCase()]||'code';
const isPath=p=>typeof p==='string'&&/^[a-z]:[\\/]/i.test(p)&&p.length<400;

export function library(hist,showFile){
  const items=new Map();
  function add(p,origin,agent,time,created){
    if(!isPath(p))return;
    p=path.normalize(p);const id=p.toLowerCase();
    let it=items.get(id);
    if(!it){
      let st;try{st=fs.statSync(p)}catch{return}
      if(!st.isFile())return;
      it={path:p,name:path.basename(p),folder:path.dirname(p),kind:kindOf(p),size:st.size,modified:st.mtimeMs,origin,agents:[],time,created:!!created};
      items.set(id,it);
    }
    if(origin==='user')it.origin='user';
    if(created)it.created=true;
    if(agent&&!it.agents.includes(agent))it.agents.push(agent);
    if(time>it.time)it.time=time;
  }
  for(const c of hist.commands||[]){
    if(c.status==='error'||!Array.isArray(c.files))continue;
    const made=c.kind==='Write'?c.files:c.kind==='edit'?c.files.filter(f=>new RegExp('(^|, )add '+path.basename(f).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).test(c.text||'')):[];
    for(const f of c.files)add(f,'ai',c.agent,c.end||c.start||0,made.includes(f));
  }
  for(const k of ['codex','claude'])for(const m of hist[k]||[]){
    if(m.role!=='user')continue;
    for(const p of m.fullPaths||[])add(p,'user',null,m.time||0,false);
    const block=String(m.text||'').split('Attached local files (paths only):\n')[1];
    if(block)for(const line of block.split('\n')){try{add(JSON.parse(line),'user',null,m.time||0,false)}catch{}}
  }
  try{for(const line of fs.readFileSync(showFile,'utf8').split(/\r?\n/)){const p=line.trim().replace(/^["']|["']$/g,'');if(isPath(p))try{add(p,'ai',null,fs.statSync(p).mtimeMs,true)}catch{}}}catch{}
  return [...items.values()].sort((a,b)=>b.time-a.time).slice(0,1500);
}

// Small preview for images (data URL), read only for files already in the library.
export function preview(p){
  try{
    const ext=path.extname(p).toLowerCase(),mime={'.png':'png','.jpg':'jpeg','.jpeg':'jpeg','.gif':'gif','.webp':'webp','.bmp':'bmp'}[ext];
    if(!mime||fs.statSync(p).size>6e6)return '';
    return 'data:image/'+mime+';base64,'+fs.readFileSync(p).toString('base64');
  }catch{return ''}
}
