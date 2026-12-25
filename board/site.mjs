// Shows a project's own pages on an address of their own, so they can be tried and picked apart without touching Orbitry.
// Also finds the HTML behind a part of a page, and changes it there.
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import {createHash,randomBytes} from 'node:crypto';
export const LEAVE=/^(node_modules|\.git|\.venv|venv|__pycache__|\.next|target|\.orbitry|\.tandem|\.ssh|\.aws|\.idea|\.vs|bin|obj)$/i,SECRET=/^\.env(?!\.example$)|\.(pem|key|pfx|p12|ppk|kdbx)$|^(id_rsa|id_ed25519|credentials(\.json)?|secrets?\.(json|ya?ml|toml)|\.npmrc|\.netrc|\.pypirc|service-account.*\.json)$/i;
const MIME={html:'text/html; charset=utf-8',htm:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',json:'application/json; charset=utf-8',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',ico:'image/x-icon',woff2:'font/woff2',woff:'font/woff',ttf:'font/ttf',mp3:'audio/mpeg',ogg:'audio/ogg',wav:'audio/wav',mp4:'video/mp4',webm:'video/webm',wasm:'application/wasm',txt:'text/plain; charset=utf-8',glb:'model/gltf-binary'};
const VOID=/^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;
export const hash=s=>createHash('sha1').update(s).digest('hex');
// The real file behind a path in the project, or '' for anything outside it, hidden or secret.
export function inside(cwd,rel){
  const parts=String(rel||'').replace(/\\/g,'/').split('/').filter(Boolean);if(!parts.length||parts.some(p=>p==='..'||p.includes(':')||p.startsWith('.')&&p!=='.well-known'||LEAVE.test(p)||SECRET.test(p)))return '';
  try{const root=fs.realpathSync.native(cwd),f=fs.realpathSync.native(path.join(root,...parts)),r=path.relative(root,f);return !r||r.startsWith('..')||path.isAbsolute(r)||r.split(path.sep).some(p=>SECRET.test(p)||LEAVE.test(p))?'':f}catch{return ''}
}
// Every tag of a page: name, where it starts and ends, and whether it opens or closes. Scripts, styles and comments are skipped over.
export function tags(html){
  const out=[],re=/<!--[\s\S]*?(?:-->|$)|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;let m;
  while((m=re.exec(html))){if(!m[2])continue;const name=m[2].toLowerCase(),close=!!m[1];out.push({name,close,at:m.index,end:re.lastIndex,self:/\/$/.test(m[3])});
    if(!close&&/^(script|style|textarea|title)$/.test(name)){const e=new RegExp('</'+name+'\\s*>','ig');e.lastIndex=re.lastIndex;const x=e.exec(html);if(!x)break;re.lastIndex=x.index}}
  return out;
}
export function span(html,at){
  const l=tags(html),i=l.findIndex(t=>t.at===at&&!t.close);if(i<0)return null;const t=l[i];if(VOID.test(t.name)||t.self)return {...t,inner:t.end,shut:t.end,stop:t.end};
  let depth=0;for(const x of l.slice(i)){if(x.name!==t.name||x.self)continue;depth+=x.close?-1:1;if(!depth)return {...t,inner:t.end,shut:x.at,stop:x.end}}return null;
}
// Each opening tag gets the place it has in the file, so a click on the page leads back to it.
export function mark(html){let out='',last=0;for(const t of tags(html)){if(t.close||/^(html|head|script|style|meta|link|title|base)$/.test(t.name))continue;const p=t.at+1+t.name.length;out+=html.slice(last,p)+' data-tdm="'+t.at+'"';last=p}return out+html.slice(last)}
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'),PROP=/^(color|background-color|font-size|font-weight|text-align|padding|margin|width|height|border-radius|gap|opacity|display|line-height|letter-spacing)$/,VAL=/^[#\w\s.%(),+-]{0,80}$/;
export function change(html,b){
  const at=+b.at,s=span(html,at);if(!s)throw Error('That part is no longer in the file. Pick it again.');
  if(b.do==='remove')return html.slice(0,s.at)+html.slice(s.stop);
  if(b.do==='copy')return html.slice(0,s.stop)+'\n'+html.slice(s.at,s.stop).replace(/\sid=("[^"]*"|'[^']*'|[^\s>]+)/i,'')+html.slice(s.stop);
  let open=html.slice(s.at,s.end),body=html.slice(s.inner,s.shut);
  if(typeof b.text==='string'){if(/<[a-z!]/i.test(body)||VOID.test(s.name))throw Error('This part holds other parts. Pick the text itself.');body=esc(b.text.slice(0,5000))}
  if(b.style&&typeof b.style==='object'){
    const had=/\sstyle\s*=\s*("([^"]*)"|'([^']*)')/i.exec(open),map=new Map((had?.[2]??had?.[3]??'').split(/;(?![^(]*\))/).map(x=>{const i=x.indexOf(':');return [x.slice(0,i).trim().toLowerCase(),x.slice(i+1).trim()]}).filter(([k,v])=>k&&v));
    for(const [k,v] of Object.entries(b.style)){if(!PROP.test(k)||!VAL.test(String(v))||/url|expression/i.test(v))throw Error('That value cannot be used.');if(String(v).trim())map.set(k,String(v).trim());else map.delete(k)}
    const css=[...map].map(([k,v])=>k+':'+v).join(';').replace(/"/g,"'"),attr=css?' style="'+css+'"':'';open=had?open.slice(0,had.index)+attr+open.slice(had.index+had[0].length):open.replace(/(\s*\/?>)$/,m=>attr+m);
  }
  return html.slice(0,s.at)+open+body+html.slice(s.shut);
}
// Runs inside the page: shows what is under the mouse and tells Orbitry what was clicked.
const PICK=String.raw`(()=>{const up=m=>parent.postMessage({orbitry:'page',...m},'*');let on=false,box=null,chosen=null;
const draw=(e,c)=>{if(!box){box=document.createElement('div');box.setAttribute('data-tdm-ui','');box.style.cssText='position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #ff8a3d;border-radius:2px;box-sizing:border-box';document.documentElement.append(box)}if(!e||!e.isConnected){box.hidden=true;return}const r=e.getBoundingClientRect();box.hidden=false;box.style.display='block';box.style.left=r.left+'px';box.style.top=r.top+'px';box.style.width=r.width+'px';box.style.height=r.height+'px';box.style.borderStyle=c?'solid':'dashed'};
const tell=e=>{const s=getComputedStyle(e),st={};for(const k of ['color','background-color','font-size','font-weight','text-align','padding','margin','width','height','border-radius'])st[k]=s.getPropertyValue(k);const c=e.cloneNode(true);for(const x of [c,...c.querySelectorAll('[data-tdm]')])x.removeAttribute('data-tdm');const own=e.hasAttribute('data-tdm');up({type:'pick',at:own?+e.getAttribute('data-tdm'):-1,tag:e.tagName.toLowerCase(),id:String(e.id||''),cls:String(e.getAttribute('class')||''),text:(e.innerText||'').slice(0,2000),leaf:!e.children.length,html:c.outerHTML.slice(0,1500),style:st,up:!!e.parentElement&&e.parentElement!==document.documentElement})};
addEventListener('mousemove',e=>{if(on)draw(e.target)},true);for(const k of ['pointerdown','pointerup','mousedown','mouseup','dblclick','submit'])addEventListener(k,e=>{if(on){e.preventDefault();e.stopImmediatePropagation()}},true);
addEventListener('click',e=>{if(!on)return;e.preventDefault();e.stopImmediatePropagation();chosen=e.target;draw(chosen,true);tell(chosen)},true);
addEventListener('scroll',()=>{if(on&&chosen)draw(chosen,true);up({type:'scroll',x:scrollX,y:scrollY})},true);
addEventListener('message',e=>{if(e.source!==parent||!e.data||e.data.orbitry!=='board')return;const d=e.data;if(d.type==='mode'){on=!!d.on;document.documentElement.style.cursor=on?'crosshair':'';if(!on)draw(null)}if(d.type==='scroll')scrollTo(+d.x||0,+d.y||0);if(d.type==='again'){const x=document.querySelector('[data-tdm="'+(+d.at)+'"]');if(x){chosen=x;draw(x,true);tell(x)}}if(d.type==='up'&&chosen&&chosen.parentElement&&chosen.parentElement!==document.documentElement){chosen=chosen.parentElement;draw(chosen,true);tell(chosen)}});
addEventListener('error',e=>up({type:'error',text:String(e.message||'').slice(0,300)}));up({type:'ready'})})()`;
export function createSite(){
  const shown=new Map();let srv=null,port=0,starting=null;
  const start=()=>starting||=new Promise((ok,no)=>{srv=http.createServer((q,s)=>{
    const end=(code,text='')=>{s.writeHead(code,{'content-type':'text/plain; charset=utf-8'});s.end(text)};
    try{
      if(q.headers.host!=='127.0.0.1:'+port)return end(403);if(!['GET','HEAD'].includes(q.method))return end(405);
      const u=new URL(q.url,'http://127.0.0.1'),[,token,...rest]=u.pathname.split('/'),x=shown.get(token);if(!x)return end(404);
      let rel=decodeURIComponent(rest.join('/'));if(!rel||rel.endsWith('/'))rel+='index.html';const f=inside(x.cwd,rel),st=f&&fs.statSync(f,{throwIfNoEntry:false});if(!st||!st.isFile())return end(404,'Not found');x.used=Date.now();
      const ext=path.extname(f).slice(1).toLowerCase(),head={'content-type':MIME[ext]||'application/octet-stream','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'same-origin','access-control-allow-origin':'http://127.0.0.1:'+port};
      if(x.pick&&/^html?$/.test(ext)&&st.size<5e6){const html=fs.readFileSync(f,'utf8'),m=mark(html),tag='<script>'+PICK+'</script>',i=m.search(/<body[^>]*>/i),at=i<0?0:i+/<body[^>]*>/i.exec(m)[0].length;const out=m.slice(0,at)+tag+m.slice(at);s.writeHead(200,head);return s.end(out)}
      const r=/^bytes=(\d*)-(\d*)$/.exec(q.headers.range||'');if(r&&(r[1]||r[2])){const a=r[1]?+r[1]:Math.max(0,st.size-+r[2]),z=Math.min(st.size-1,r[1]&&r[2]?+r[2]:st.size-1);if(a>z)return end(416);s.writeHead(206,{...head,'content-range':'bytes '+a+'-'+z+'/'+st.size,'content-length':z-a+1});return fs.createReadStream(f,{start:a,end:z}).on('error',()=>s.destroy()).pipe(s)}
      s.writeHead(200,{...head,'content-length':st.size});if(q.method==='HEAD')return s.end();fs.createReadStream(f).on('error',()=>s.destroy()).pipe(s);
    }catch{end(400)}
  });srv.on('error',e=>{starting=null;no(e)});srv.listen(0,'127.0.0.1',()=>{port=srv.address().port;srv.unref();ok()})});
  return {
    async show(cwd,pick=false){await start();for(const [k,x] of shown)if(Date.now()-x.used>6*3600000)shown.delete(k);let e=[...shown].find(([,x])=>x.cwd===cwd&&x.pick===pick);if(!e){e=[randomBytes(18).toString('hex'),{cwd,pick,used:Date.now()}];shown.set(...e)}return 'http://127.0.0.1:'+port+'/'+e[0]+'/'},
    close(){srv?.close();srv=null;starting=null;shown.clear()}
  };
}
