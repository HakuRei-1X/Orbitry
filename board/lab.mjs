// The server side of the App builder, the Project map, the Arena and Bug Hunter.
import fs from 'node:fs';import path from 'node:path';import {createSite,change,hash,inside,LEAVE,SECRET} from './site.mjs';import {createHunt} from './hunt.mjs';
const CODE=/\.(html?|css|scss|less|[cm]?[jt]sx?|vue|svelte|py|cs|rs|go|java|kt|lua|luau|php|rb|c|h|cc|cpp|hpp|swift|sql|sh|ps1|json|md|toml|ya?ml)$/i,LOCAL=/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i,HASH=/^[0-9a-f]{40}$/;
const say=(s,n)=>String(s||'').replace(/[\x00-\x1f]+/g,' ').trim().slice(0,n),slash=p=>p.replace(/\\/g,'/');
export function createLab({spawn,run,folder,browser,picture,own=()=>0}){
  const site=createSite(),hunt=createHunt({spawn,browser}),undo=new Map(),maps=new Map();
  const git=(cwd,...a)=>run('git',['-c','core.quotepath=false',...a],cwd);
  const page=(cwd,p)=>{const f=inside(cwd,p);if(!f||!/\.html?$/i.test(f))throw Error('Choose a page of this project.');return f};
  async function files(cwd){
    const g=await git(cwd,'ls-files','-co','--exclude-standard','-z','--','.');let l=g.code===0?g.out.split('\0').filter(Boolean).map(slash):null;if(!l?.length)l=null;
    if(!l){l=[];const go=(d,rel,deep)=>{if(l.length>=6000||deep>12)return;for(const e of fs.readdirSync(d,{withFileTypes:true})){if(e.isSymbolicLink()||LEAVE.test(e.name)||e.name.startsWith('.'))continue;const r=rel?rel+'/'+e.name:e.name;if(e.isDirectory())go(path.join(d,e.name),r,deep+1);else if(e.isFile())l.push(r)}};go(cwd,'',0)}
    return l.filter(f=>!f.split('/').some(p=>LEAVE.test(p)||SECRET.test(p))).slice(0,6000);
  }
  // ---------- project map ----------
  const REF=[/\b(?:import|export)\b[^'"`;]{0,400}?\bfrom\s*['"]([^'"]+)['"]/g,/\bimport\s*\(?\s*['"]([^'"]+)['"]/g,/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g,/<(?:script|img|iframe|source|video|audio)\b[^>]*?\ssrc=["']([^"'#?]+)/gi,/<(?:link|a)\b[^>]*?\shref=["']([^"'#?]+)/gi,/@import\s+(?:url\()?["']([^"')]+)/g,/url\(\s*["']?([^"')#?]+)/g,/#include\s+"([^"]+)"/g,/\bnew (?:URL|Worker)\(\s*['"]([^'"]+)['"]/g];
  const NAME=[/^\s*export\s+(?:default\s+)?(?:async\s+)?(?:function\*?|class|const|let|var|interface|type|enum)\s+([\w$]+)/gm,/^(?:async\s+)?function\*?\s+([\w$]+)/gm,/^(?:class|def|async def)\s+(\w+)/gm,/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:fn|struct|enum|trait)\s+(\w+)/gm,/^\s*(?:public|internal)\s+(?:static\s+|sealed\s+|partial\s+|abstract\s+)*(?:class|interface|struct|enum)\s+(\w+)/gm,/^(?:local\s+)?function\s+([\w.:]+)/gm,/^func\s+(?:\([^)]*\)\s*)?(\w+)/gm];
  function read(f,p,st){
    const x={p,size:st.size,at:st.mtimeMs,lines:0,refs:[],names:[]};if(st.size>600000||!CODE.test(p))return x;let s;try{s=fs.readFileSync(f,'utf8')}catch{return x}if(s.includes('\0'))return x;x.lines=s.split('\n').length;if(/\.(json|md|toml|ya?ml)$/i.test(p))return x;
    const refs=new Set();for(const re of REF)for(const m of s.matchAll(re))if(refs.size<80)refs.add(m[1]);
    if(/\.py$/i.test(p))for(const m of s.matchAll(/^\s*(?:from\s+(\.*[\w.]*)\s+import\s+([\w, ]+)|import\s+([\w., ]+))/gm)){const b=m[1]??'';if(m[1]!==undefined){refs.add('py:'+b);for(const n of m[2].split(','))refs.add('py:'+b+(b&&!b.endsWith('.')?'.':'')+n.trim())}else for(const n of m[3].split(','))refs.add('py:'+n.trim().split(/\s/)[0])}
    if(/\.rs$/i.test(p))for(const m of s.matchAll(/^\s*(?:pub\s+)?mod\s+(\w+)\s*;/gm))refs.add('rs:'+m[1]);
    const names=new Set();for(const re of NAME)for(const m of s.matchAll(re))if(names.size<12)names.add(m[1]);x.refs=[...refs];x.names=[...names];return x;
  }
  async function scan(cwd){
    const old=maps.get(cwd)||new Map(),now=new Map(),list=await files(cwd);
    for(const p of list){const f=path.join(cwd,p),st=fs.lstatSync(f,{throwIfNoEntry:false});if(!st?.isFile())continue;const h=old.get(p);now.set(p,h&&h.at===st.mtimeMs&&h.size===st.size?h:read(f,p,st))}
    maps.delete(cwd);maps.set(cwd,now);while(maps.size>6)maps.delete(maps.keys().next().value);
    const at=new Map([...now.keys()].map((p,i)=>[p.toLowerCase(),i])),keys=[...now.keys()];
    const find=(from,r)=>{
      const dir=path.posix.dirname(from),hit=(base,...ends)=>{const b=path.posix.normalize(base);if(b.startsWith('..'))return -1;for(const e of ['',...ends]){const i=at.get((b+e).toLowerCase());if(i!==undefined)return i}return -1};
      if(r.startsWith('py:')){let q=r.slice(3);const up=/^\.*/.exec(q)[0].length;q=q.slice(up).replaceAll('.','/');if(up)return hit(path.posix.join(dir,'../'.repeat(up-1),q),'.py','/__init__.py');const a=hit(path.posix.join(dir,q),'.py','/__init__.py');return a>=0?a:hit(q||'-','.py','/__init__.py')}
      if(r.startsWith('rs:'))return hit(path.posix.join(dir,r.slice(3)),'.rs','/mod.rs');if(/^[a-z][\w+.-]*:|^\/\//i.test(r))return -1;
      const ends=['.js','.mjs','.ts','.tsx','.jsx','.cjs','.vue','.svelte','.css','.scss','/index.js','/index.ts','/index.tsx','/index.html'],a=r.startsWith('/')?hit(r.slice(1),...ends):hit(path.posix.join(dir,r),...ends);if(a>=0||!/^[@~]\//.test(r))return a;return hit('src/'+r.slice(2),...ends);
    };
    const out=keys.map((p,i)=>{const x=now.get(p);return {p,lines:x.lines,names:x.names,uses:[...new Set(x.refs.map(r=>find(p,r)).filter(j=>j>=0&&j!==i))]}}),by=out.map(()=>0);for(const x of out)for(const j of x.uses)by[j]++;out.forEach((x,i)=>{x.by=by[i]});return out;
  }
  // The short version models get: what is where, the busiest files first.
  function brief(l,most=3600){
    const dirs=new Map();for(const x of l){const d=x.p.includes('/')?x.p.slice(0,x.p.lastIndexOf('/')):'.';const y=dirs.get(d)||{n:0,lines:0};y.n++;y.lines+=x.lines;dirs.set(d,y)}
    let s='Folders: '+[...dirs].sort((a,b)=>b[1].lines-a[1].lines).slice(0,14).map(([d,y])=>d+' ('+y.n+')').join(', ')+'\nFiles (lines; what is in them; -> what they use):';
    for(const x of l.filter(x=>x.lines&&!/\.(json|md|lock|ya?ml|toml)$/i.test(x.p)).sort((a,b)=>b.by*60+Math.min(b.lines,900)-(a.by*60+Math.min(a.lines,900)))){const y='\n'+x.p+' ('+x.lines+(x.names.length?'; '+x.names.slice(0,6).join(', '):'')+')'+(x.uses.length?' -> '+x.uses.slice(0,5).map(i=>l[i].p).join(', '):'');if(s.length+y.length>most)break;s+=y}return s;
  }
  const act={
    async map(b){const cwd=folder(b.cwd),l=await scan(cwd);return b.brief?{brief:brief(l),files:l.length}:{files:l,brief:brief(l)}},
    // ---------- app builder ----------
    async pages(b){const cwd=folder(b.cwd),l=(await files(cwd)).filter(f=>/\.html?$/i.test(f));return {pages:l.sort((a,b)=>(/(^|\/)index\.html?$/i.test(b)?1:0)-(/(^|\/)index\.html?$/i.test(a)?1:0)||a.split('/').length-b.split('/').length||a.localeCompare(b)).slice(0,300)}},
    async show(b){const cwd=folder(b.cwd);page(cwd,b.page);return {url:await site.show(cwd,true)+String(b.page).split(/[\\/]/).map(encodeURIComponent).join('/')}},
    // Changes when any file the page could use changes, so it is shown again.
    async stamp(b){const cwd=folder(b.cwd);let s='';for(const f of (await files(cwd)).filter(f=>/\.(html?|css|[cm]?js|json|svg|png|jpe?g|webp|gif)$/i.test(f)).slice(0,1500)){const x=fs.statSync(path.join(cwd,f),{throwIfNoEntry:false});if(x)s+=f+x.mtimeMs+x.size}return {stamp:hash(s)}},
    async source(b){const cwd=folder(b.cwd),f=page(cwd,b.page),s=fs.readFileSync(f,'utf8');return {hash:hash(s),line:+b.at>=0?s.slice(0,+b.at).split('\n').length:0,undo:(undo.get(f)||[]).length}},
    async edit(b){
      const cwd=folder(b.cwd),f=page(cwd,b.page),raw=fs.readFileSync(f,'utf8');if(b.hash!==hash(raw))throw Error('The page changed in the meantime. Pick the part again.');const next=change(raw,b);if(next===raw)return {ok:true,hash:b.hash,same:true};
      const l=undo.get(f)||[];l.push({from:raw,to:hash(next)});if(l.length>60)l.shift();undo.set(f,l);fs.writeFileSync(f,next);return {ok:true,hash:hash(next),undo:l.length};
    },
    async undo(b){const cwd=folder(b.cwd),f=page(cwd,b.page),l=undo.get(f)||[],x=l.at(-1);if(!x)throw Error('Nothing to undo.');if(hash(fs.readFileSync(f,'utf8'))!==x.to){undo.delete(f);throw Error('Something else changed this page since then, so it was left as it is. Use Undo under the reply that changed it.')}l.pop();fs.writeFileSync(f,x.from);return {ok:true,undo:l.length}},
    // Where in the code is this part made? For parts a script puts on the page.
    async find(b){
      const cwd=folder(b.cwd),want=[...new Set([b.id,...String(b.cls||'').split(/\s+/),say(String(b.text||'').split('\n')[0],60)].map(x=>String(x||'').trim()).filter(x=>x.length>2))].slice(0,8),hits=[];if(!want.length)return {hits};
      for(const p of (await files(cwd)).filter(p=>/\.(html?|[cm]?[jt]sx?|vue|svelte|py|php|cs)$/i.test(p)).slice(0,1500)){const f=path.join(cwd,p);if((fs.statSync(f,{throwIfNoEntry:false})?.size||1e9)>600000)continue;const l=fs.readFileSync(f,'utf8').split('\n');for(let i=0;i<l.length&&hits.length<200;i++){const n=want.filter(w=>l[i].includes(w)).length;if(n)hits.push({p,line:i+1,n,text:say(l[i],140)})}}
      return {hits:hits.sort((a,b)=>b.n-a.n).slice(0,5)};
    },
    // ---------- arena ----------
    async result(b){
      const cwd=folder(b.cwd),of=(await git(cwd,'config','--local','--get','orbitry.forkof')).out||(await git(cwd,'config','--local','--get','tandem.forkof')).out;if(!of)throw Error('That is not a copy made by Orbitry.');
      // Where the copy started.
      const first=(await git(cwd,'reflog','show','--format=%H','HEAD')).out.split(/\r?\n/).filter(x=>HASH.test(x)).at(-1);if(!first)throw Error('This copy has no versions.');await git(cwd,'add','-A','-N','--','.');
      const num=(await git(cwd,'diff','--numstat',first,'--','.')).out.split(/\r?\n/).filter(Boolean).map(l=>{const [a,d,...p]=l.split('\t');return {path:p.join('\t'),add:+a||0,del:+d||0}});
      const patch=(await git(cwd,'diff',first,'--','.',':(exclude)*.lock',':(exclude)package-lock.json')).out,out={files:num,patch:patch.slice(0,Math.min(60000,+b.most||20000)),cut:patch.length>(+b.most||20000)};
      const pages=(await files(cwd)).filter(f=>/\.html?$/i.test(f)),touched=pages.find(p=>num.some(n=>n.path===p&&/index\.html?$/i.test(p)))||pages.find(p=>num.some(n=>n.path===p))||(num.length?pages.find(p=>/^index\.html?$/i.test(p)):'');out.page=touched||'';return out;
    },
    async shot(b){const cwd=folder(b.cwd),f=page(cwd,b.page);return {src:await picture(f)}},
    // ---------- bug hunter ----------
    async hunt(b){
      if(b.url){if(!LOCAL.test(b.url))throw Error('Only pages on this PC can be hunted, such as http://localhost:3000.');if(+new URL(b.url).port===+own())throw Error('That is Orbitry itself.');return hunt.start(b.url)}
      const cwd=folder(b.cwd);page(cwd,b.page);return hunt.start(await site.show(cwd,false)+String(b.page).split(/[\\/]/).map(encodeURIComponent).join('/'));
    },
    async proof(b){
      if(b.url){if(!LOCAL.test(b.url)||+new URL(b.url).port===+own())throw Error('Only pages on this PC can be opened.');return hunt.proof(b.url)}
      const cwd=folder(b.cwd);page(cwd,b.page);return hunt.proof(await site.show(cwd,false)+String(b.page).split(/[\\/]/).map(encodeURIComponent).join('/'));
    },
    look:b=>hunt.look(b.id),film:b=>hunt.film(b.id,b.bug),stop:b=>hunt.stop(b.id)
  };
  return {async handle(b){if(!Object.hasOwn(act,b.action))return {error:'Unknown action.'};try{return await act[b.action](b)}catch(e){return {error:e.message}}},close:()=>site.close(),brief};
}
