// The server side of Tools > Video tools, Blender and Safe copies. One job at a time, so the PC stays usable.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {randomBytes,createHash} from 'node:crypto';import {fileURLToPath} from 'node:url';
import * as S from './studio.mjs';
const SCRIPT=path.join(path.dirname(fileURLToPath(import.meta.url)),'studio.mjs'),sl=p=>p.replace(/\\/g,'/');
export function createStudio({folder,ckpt,spawn}){
  const jobs=new Map();let line=Promise.resolve();
  // Pictures and lists from more than a week ago.
  setTimeout(()=>{const d=path.join(os.tmpdir(),'orbitry-studio','studio');try{for(const n of fs.readdirSync(d)){const f=path.join(d,n);if(Date.now()-fs.statSync(f).mtimeMs>7*864e5)fs.rmSync(f,{force:true})}}catch{}ckpt.big.tidy()},60000).unref();
  function start(title,fn){
    for(const [k,j] of jobs)if(j.done&&Date.now()-j.at>600000)jobs.delete(k);
    const id=randomBytes(6).toString('hex'),stop=new AbortController(),j={title,p:0,done:false,wait:true,at:Date.now(),stop};jobs.set(id,j);
    line=line.then(async()=>{if(stop.signal.aborted)throw Error('Stopped.');j.wait=false;j.result=await fn({signal:stop.signal,tell:p=>j.p=p})}).catch(e=>{j.error=String(e.message||e).slice(0,1500)}).finally(()=>{j.done=true;j.at=Date.now()});return {job:id};
  }
  async function getSpeech(m,{signal,tell}){
    const dir=S.speechDir(),to=path.join(dir,m.file),part=to+'.part';fs.mkdirSync(dir,{recursive:true});
    const r=await fetch(m.url,{signal}).catch(e=>{throw Error(signal.aborted?'Stopped.':'Could not reach huggingface.co. Check your internet.')});if(!r.ok||!r.body)throw Error('The download did not start ('+r.status+').');
    const h=createHash('sha256'),out=fs.createWriteStream(part);let n=0;
    try{for await(const c of r.body){n+=c.length;if(n>m.size)throw Error('The file is not what was expected, so it was deleted.');h.update(c);if(!out.write(c))await new Promise(ok=>out.once('drain',ok));tell(n/m.size)}await new Promise((ok,no)=>out.end(e=>e?no(e):ok()));
      if(h.digest('hex')!==m.sha)throw Error('The file is not what was expected, so it was deleted.');fs.renameSync(part,to);return {name:m.name}}
    catch(e){out.destroy();await new Promise(r=>setTimeout(r,50));try{fs.rmSync(part,{force:true})}catch{}throw Error(signal.aborted?'Stopped.':e.message)}
  }
  const status=()=>{const m=S.speech();return {ffmpeg:!!S.ffmpeg()&&!!S.ffprobe(),blender:!!S.blender(),speech:m&&{id:m.id,name:m.name},models:S.SPEECH.map(x=>({id:x.id,name:x.name,size:x.size})),cmd:'"'+sl(process.execPath)+'" "'+sl(SCRIPT)+'"'}};
  async function handle(b){
    try{
      if(b.action==='status')return status();
      if(b.action==='job'){const j=jobs.get(String(b.job));return j?{title:j.title,p:j.p,wait:j.wait,done:j.done,error:j.error,result:j.result}:{error:'That job is gone.',done:true}}
      if(b.action==='stop'){jobs.get(String(b.job))?.stop.abort();return {ok:true}}
      if(b.action==='speech'){const m=S.SPEECH.find(x=>x.id===b.id);return m?start('Downloading speech to text',o=>getSpeech(m,o)):{error:'Unknown model.'}}
      if(b.action==='glb'){const f=path.resolve(String(b.file||''));if(!path.isAbsolute(String(b.file||''))||!/\.blend$/i.test(f))return {error:'That is not a Blender file.'};return await S.glb(f)}
      const cwd=folder(b.cwd);
      if(b.action==='files')return {files:await S.find(cwd)};
      if(b.action==='copies')return ckpt.copies(cwd);
      if(b.action==='copyNow')return start('Saving copies',()=>ckpt.keepNow(cwd));
      if(b.action==='putBack')return start('Putting it back',async()=>{const r=await ckpt.putBack(cwd,b.id);if(r.error)throw Error(r.error);return r});
      if(b.action==='room')return ckpt.big.set(b.gb);
      // From here on every file is one in the project folder.
      const at=p=>{const f=path.resolve(cwd,String(p||'')),r=path.relative(cwd,f);if(!p||!r||r.startsWith('..')||path.isAbsolute(r))throw Error('Choose a file of this project.');return f},f=b.file?at(b.file):'',o=x=>({...x,only:[cwd]}),name=path.basename(f);
      const parts=l=>{if(!Array.isArray(l)||!l.length||l.some(x=>!Array.isArray(x)||x.length!==2||!x.every(Number.isFinite)||x[0]<0||x[1]<=x[0]))throw Error('Choose at least one part.');return l};
      switch(b.action){
        case 'info':return await S.info(f);
        case 'watch':return start('Watching '+name,async x=>{const w=await S.watch(f,{...x,from:+b.from||0,to:+b.to||0,frames:+b.frames||12});return {sheets:w.sheets,text:S.sayWatch({...w,sheets:[],note:''}),note:w.note}});
        case 'cut':return start('Cutting '+name,async x=>{const i=await S.info(f);let l=b.frame&&!b.parts?.length?[[0,i.seconds]]:parts(b.parts).map(([p,q])=>[p,Math.min(q,i.seconds)]);if(b.drop)l=S.without(l,i.seconds);return await S.cut(f,l,{...o(x),frame:b.frame||'',at:Number.isFinite(b.at)?b.at:.5,what:b.frame||'cut'})});
        case 'silence':return start('Taking out silence',x=>S.silence(f,{...o(x),least:Math.min(10,Math.max(.2,+b.least||.6))}));
        case 'join':return start('Joining '+(b.files||[]).length+' videos',x=>S.join((b.files||[]).map(at),o(x)));
        case 'shrink':return start('Making '+name+' smaller',x=>S.shrink(f,{...o(x),mb:b.mb}));
        case 'subtitles':return start('Writing subtitles',x=>S.subtitles(f,{...o(x),language:b.language||'auto'}));
        case 'burn':return start('Putting subtitles in',x=>S.burn(f,at(b.subs),{...o(x),size:b.size,top:b.top===true}));
        case 'look':return start('Looking at '+name,x=>S.look(f,x));
        case 'render':return start('Rendering '+name,x=>S.render(f,{...o(x),width:b.width,height:b.height,samples:b.samples,frame:b.frame,engine:b.engine||undefined}));
        case 'export':return start('Exporting '+name,x=>S.convert(f,'',{...o(x),kind:String(b.kind||'glb')}));
        case 'open':{const exe=S.blender();if(!exe)return {error:'Blender is not installed.'};if(!/\.blend$/i.test(f)||!fs.existsSync(f))return {error:'Only .blend files open in Blender this way.'};spawn(exe,[f],{detached:true,stdio:'ignore',cwd}).on('error',()=>{}).unref();return {ok:true}}
      }
      return {error:'Unknown action.'};
    }catch(e){return {error:String(e.message||e).slice(0,1500)}}
  }
  return {handle,busy:()=>[...jobs.values()].some(j=>!j.done)};
}
