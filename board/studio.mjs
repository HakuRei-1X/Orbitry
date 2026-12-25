// Video tools and the Blender link. The same file is a program for models (node studio.mjs video cut clip.mp4 …) and the engine behind
// Tools > Video tools and Tools > Blender. It never writes over the file you started with, and nothing goes online.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import {createHash} from 'node:crypto';import {fileURLToPath} from 'node:url';
const HERE=path.dirname(fileURLToPath(import.meta.url)),VIDEO=/\.(mp4|mov|mkv|avi|webm|m4v|mxf|gif)$/i,SOUND=/\.(wav|mp3|flac|aif|aiff|m4a|ogg)$/i,THREE=/\.(blend|glb|gltf|fbx|obj|stl|ply)$/i,SUBS=/\.(srt|vtt)$/i;
const stop=m=>{throw Error(m)},slash=p=>p.replace(/\\/g,'/'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
// ---------- the programs ----------
const inPath=(name,env=process.env)=>{for(const d of [...String(env.PATH||env.Path||'').split(';'),path.join(env.LOCALAPPDATA||'','Microsoft','WinGet','Links')]){const f=d&&path.join(d.replace(/^"|"$/g,''),name);if(f&&fs.existsSync(f))return f}return ''};
export const ffmpeg=()=>inPath('ffmpeg.exe'),ffprobe=()=>{const a=ffmpeg(),b=a&&path.join(path.dirname(a),'ffprobe.exe');return b&&fs.existsSync(b)?b:inPath('ffprobe.exe')};
const byNumber=(a,b)=>b.localeCompare(a,'en',{numeric:true});
export function blender(){
  const own=process.env.ORBITRY_BLENDER;if(own&&fs.existsSync(own))return own;const hit=inPath('blender.exe');if(hit)return hit;
  for(const pf of [process.env.ProgramFiles,process.env['ProgramW6432']])try{const d=path.join(pf,'Blender Foundation');for(const n of fs.readdirSync(d).sort(byNumber)){const f=path.join(d,n,'blender.exe');if(fs.existsSync(f))return f}}catch{}
  const steam=path.join(process.env['ProgramFiles(x86)']||'C:/Program Files (x86)','Steam');let libs=[steam];try{libs=[steam,...[...fs.readFileSync(path.join(steam,'steamapps','libraryfolders.vdf'),'utf8').matchAll(/"path"\s+"([^"]+)"/g)].map(m=>m[1].replace(/\\\\/g,'\\'))]}catch{}
  for(const l of libs){const f=path.join(l,'steamapps','common','Blender','blender.exe');if(fs.existsSync(f))return f}return '';
}
export const speechDir=()=>process.env.ORBITRY_SPEECH||path.join(HERE,'speech');
const HUB='https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/';
export const SPEECH=[
  {id:'large-v3-turbo-q5_0',name:'Best',size:574041195,sha:'394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2'},
  {id:'small-q5_1',name:'Good',size:190085487,sha:'ae85e4a935d7a567bd102fe55afc16bb595bdb618e11b2fc7591bc08120411bb'},
  {id:'base-q5_1',name:'Small and fast',size:59707625,sha:'422f1ae452ade6f30a004d7e5c6a43195e4433bc370bf23fac9cc591f01a8898'}].map(x=>({...x,file:'ggml-'+x.id+'.bin',url:HUB+'ggml-'+x.id+'.bin'}));
export const speech=()=>{for(const m of SPEECH){const f=path.join(speechDir(),m.file);if(fs.statSync(f,{throwIfNoEntry:false})?.size===m.size)return {...m,path:f}}return null};
const NEED={ffmpeg:'FFmpeg is not installed. The user can install it in Tools, Video tools.',speech:'The speech model is not downloaded. The user can get it in Tools, Video tools. It runs on this PC.',blender:'Blender is not installed. The user can install it in Tools, Blender.'};
// ---------- running them ----------
const live=new Set();process.on('exit',()=>{for(const p of live)try{p.kill()}catch{}});
// What a program says goes into two small files, not through pipes: Codex's sandbox does not allow pipes.
let runs=0;
function exec(exe,args,{cwd,signal,line,most=4e6,late=6*3600e3}={}){
  return new Promise((ok,no)=>{
    if(signal?.aborted)return no(Error('Stopped.'));const name=path.join(temp(),'say-'+process.pid+'-'+Date.now()+'-'+(++runs)),files=[name+'.out',name+'.err'];let fds=[],p,at=0,rest='',timer=0;
    const read=(f,from=0)=>{let fd;try{fd=fs.openSync(f,'r');const n=fs.fstatSync(fd).size-from;if(n<=0)return '';const x=Buffer.alloc(Math.min(n,most));fs.readSync(fd,x,0,x.length,from+(from?0:Math.max(0,n-most)));return x.toString('utf8')}catch{return ''}finally{if(fd!==undefined)fs.closeSync(fd)}};
    const hear=()=>{const s=read(files[0],at);if(!s)return;at+=Buffer.byteLength(s);const l=(rest+s).split(/\r?\n/);rest=l.pop();l.forEach(line)};
    const over=()=>{clearInterval(timer);clearTimeout(t);live.delete(p);signal?.removeEventListener('abort',end);for(const f of files)try{fs.rmSync(f,{force:true})}catch{}},end=()=>{try{p.kill()}catch{}};let t=0;
    try{fds=files.map(f=>fs.openSync(f,'w'));p=spawn(exe,args,{cwd,windowsHide:true,stdio:['ignore',...fds]})}catch(e){over();return no(e)}finally{for(const f of fds)fs.closeSync(f)}
    live.add(p);t=setTimeout(end,late);if(line)timer=setInterval(hear,400);signal?.addEventListener('abort',end,{once:true});
    try{os.setPriority(p.pid,os.constants.priority.PRIORITY_BELOW_NORMAL)}catch{} // The PC stays usable while it works.
    p.on('error',e=>{over();no(e)});p.on('close',code=>{if(line)hear();const r={code,out:read(files[0]),err:read(files[1])};over();signal?.aborted?no(Error('Stopped.')):ok(r)});
  });
}
async function ff(args,{total=0,tell,signal,cwd}={}){
  const exe=ffmpeg();if(!exe)stop(NEED.ffmpeg);
  const r=await exec(exe,['-hide_banner','-nostdin','-y',...(tell?['-progress','pipe:1','-nostats']:[]),...args],{signal,cwd,line:tell&&total?l=>{const m=/^out_time_us=(\d+)/.exec(l);if(m)tell(Math.min(.99,m[1]/1e6/total))}:undefined});
  if(r.code)stop('FFmpeg could not do that: '+(r.err.trim().split('\n').filter(l=>!/^(\[aost|Conversion|Error (?:while )?(?:opening|sending)|\s)/.test(l)).slice(-2).join(' ')||'unknown reason').slice(0,400));return r;
}
const esc=p=>"'"+slash(p).replace(/'/g,"'\\\\\\''").replace(/:/g,'\\:')+"'"; // A path inside a filter.
// ---------- looking at a file ----------
const temp=()=>{const t=process.env.TMPDIR||'',d=/orbitry-work/i.test(t)?t:process.env.ORBITRY_STUDIO_OUT||path.join(os.tmpdir(),'orbitry-studio');const x=path.join(d,'studio');fs.mkdirSync(x,{recursive:true});return x};
const sig=f=>{const s=fs.statSync(f);return createHash('sha1').update(path.resolve(f).toLowerCase()+s.size+s.mtimeMs).digest('hex').slice(0,12)};
const here=(f,re,what)=>{if(!f)stop('Name a file.');const p=path.resolve(f),s=fs.statSync(p,{throwIfNoEntry:false});if(!s?.isFile())stop('There is no file '+f+'.');if(re&&!re.test(p))stop(path.basename(p)+' is not '+what+'.');return p};
export async function info(f){
  f=here(f,{test:x=>VIDEO.test(x)||SOUND.test(x)},'a video or sound file');const exe=ffprobe();if(!exe)stop(NEED.ffmpeg);
  const r=await exec(exe,['-v','error','-show_format','-show_streams','-of','json',f]);let j;try{j=JSON.parse(r.out)}catch{stop(path.basename(f)+' could not be read.')}
  const v=j.streams?.find(s=>s.codec_type==='video'&&!s.disposition?.attached_pic),a=j.streams?.find(s=>s.codec_type==='audio');if(!v&&!a)stop(path.basename(f)+' has no picture or sound that can be read.');
  const [n,d]=String(v?.avg_frame_rate||'0/1').split('/'),turn=Math.abs(+(v?.side_data_list?.find(x=>x.rotation!==undefined)?.rotation||0))%180===90;
  return {file:f,seconds:+j.format?.duration||+v?.duration||0,size:+j.format?.size||0,video:v?{w:turn?v.height:v.width,h:turn?v.width:v.height,fps:Math.round(n/d*100)/100||0,codec:v.codec_name,hdr:/2084|b67/.test(v.color_transfer||'')||undefined}:null,audio:a?{codec:a.codec_name,channels:a.channels}:null};
}
export const clock=(s,ms=true)=>{s=Math.max(0,s);const h=Math.floor(s/3600),m=Math.floor(s%3600/60),x=(s%60).toFixed(ms?2:0).padStart(ms?5:2,'0');return (h?h+':':'')+String(m).padStart(h?2:1,'0')+':'+x};
export function seconds(t){const m=/^(?:(\d+):)?(?:(\d+):)?(\d+(?:\.\d+)?)$/.exec(String(t).trim());if(!m)stop('"'+t+'" is not a time. Write 75, 1:15 or 0:01:15.5.');const p=String(t).trim().split(':').map(Number);return p.reduce((n,x)=>n*60+x,0)}
export function spans(text,total){
  const l=String(text||'').split(',').filter(x=>x.trim()).map(x=>{const m=/^\s*([\d:.]*)\s*-\s*([\d:.]*)\s*$/.exec(x);if(!m)stop('Write parts like 0:05-0:12,0:30-end.');const a=m[1]?seconds(m[1]):0,b=m[2]?seconds(m[2]):total;return [a,Math.min(b,total)]});
  for(const [a,b] of l)if(b-a<.04)stop('The part '+clock(a)+'-'+clock(b)+' is empty or past the end ('+clock(total)+').');return l;
}
export const without=(cut,total)=>{const out=[];let at=0;for(const [a,b] of [...cut].sort((x,y)=>x[0]-y[0])){if(a-at>=.04)out.push([at,a]);at=Math.max(at,b)}if(total-at>=.04)out.push([at,total]);return out};
// ---------- the words ----------
const stamp=(s,c=',')=>{const n=Math.round(Math.max(0,s)*1000),p=(x,w=2)=>String(x).padStart(w,'0');return p(Math.floor(n/3600e3))+':'+p(Math.floor(n/60e3)%60)+':'+p(Math.floor(n/1000)%60)+c+p(n%1000,3)};
export function readSubs(s){
  const T=/(?:(\d+):)?(\d+):(\d+)[.,](\d+)\s*-->\s*(?:(\d+):)?(\d+):(\d+)[.,](\d+)/,n=(h,m,s,f)=>+(h||0)*3600+ +m*60+ +s+ +('0.'+f);
  return String(s).replace(/^\uFEFF/,'').replace(/\r/g,'').split(/\n{2,}/).map(b=>{const m=T.exec(b);if(!m)return null;return {from:n(m[1],m[2],m[3],m[4]),to:n(m[5],m[6],m[7],m[8]),text:b.slice(m.index+m[0].length).replace(/^[^\n]*\n?/,'').trim()}}).filter(x=>x?.text);
}
export const writeSubs=(l,vtt=false)=>(vtt?'WEBVTT\n\n':'')+l.map((x,i)=>(i+1)+'\n'+stamp(x.from,vtt?'.':',')+' --> '+stamp(x.to,vtt?'.':',')+'\n'+x.text+'\n').join('\n');
// Long sentences become short lines people can read in time.
export function shortLines(l,most=42){
  const out=[];for(const x of l){const words=x.text.replace(/\s+/g,' ').trim().split(' '),parts=[];let now='';for(const w of words){if(now&&(now+' '+w).length>most*2){parts.push(now);now=w}else now=now?now+' '+w:w}if(now)parts.push(now);
    const all=parts.reduce((n,p)=>n+p.length,0)||1;let at=x.from;for(const p of parts){const to=at+(x.to-x.from)*p.length/all;let text=p;if(p.length>most){let best=-1;for(let i=0;i<p.length;i++)if(p[i]===' '&&(best<0||Math.abs(i-p.length/2)<Math.abs(best-p.length/2)))best=i;if(best>0)text=p.slice(0,best)+'\n'+p.slice(best+1)}out.push({from:at,to,text});at=to}}
  return out;
}
export async function words(f,{tell,signal,language='auto'}={}){
  const i=await info(f);if(!i.audio)stop(path.basename(f)+' has no sound.');const m=speech();if(!m)stop(NEED.speech);
  if(!/^(auto|[a-z]{2,3})$/.test(language))stop('Write the language as two letters, like en or de.');
  const out=path.join(temp(),'words-'+sig(i.file)+'-'+m.id+'-'+language+'.srt');
  if(!fs.existsSync(out)){const t=out+'.'+process.pid;await ff(['-v','error','-i',i.file,'-vn','-af','aresample=16000,whisper=model='+esc(m.path)+':language='+language+':queue=30:format=srt:destination='+esc(t),'-f','null','-'],{total:i.seconds,tell,signal});if(!fs.existsSync(t))fs.writeFileSync(t,'');fs.renameSync(t,out)}
  return readSubs(fs.readFileSync(out,'utf8')).filter(x=>!/^[\[(][^\])]*[\])]$/.test(x.text)).map(x=>({...x,to:Math.min(x.to,i.seconds)}));
}
// ---------- watching: pictures with the time on them, plus the words ----------
export async function watch(f,{from=0,to=0,frames=12,talk=true,tell,signal}={}){
  const i=await info(f);from=Math.max(0,from);to=to>from?Math.min(to,i.seconds):i.seconds;frames=Math.min(24,Math.max(2,Math.round(frames)));const out={...i,from,to,sheets:[],times:[],scenes:[],words:null,note:''};
  if(i.video){
    const name=path.join(temp(),'watch-'+sig(i.file)+'-'+Math.round(from*10)+'-'+Math.round(to*10)+'-'+frames),known=name+'.json';
    if(fs.existsSync(known)&&JSON.parse(fs.readFileSync(known,'utf8')).sheets.every(x=>fs.existsSync(x)))Object.assign(out,JSON.parse(fs.readFileSync(known,'utf8')));
    else{
      const span=to-from;
      if(span<=1800){const r=await ff(['-ss',String(from),'-t',String(span),...(span>240?['-skip_frame','nokey']:[]),'-i',i.file,'-an','-vf',"scale=160:-2,select='gt(scene,0.3)',showinfo",'-f','null','-'],{signal});out.scenes=[...r.err.matchAll(/pts_time:([\d.]+)/g)].map(m=>Math.round((from+ +m[1])*100)/100)}
      const gap=span/frames,even=Array.from({length:frames},(_,k)=>from+gap*(k+.5)),cuts=out.scenes.map(s=>Math.min(to-.05,s+.15));
      // Every part gets one picture: right after a cut if there is one, else from its middle.
      out.times=even.map((t,k)=>cuts.find(c=>c>=from+gap*k&&c<from+gap*(k+1))??t).map(t=>Math.max(0,Math.min(t,i.seconds-.1)));
      const shots=out.times.map((_,k)=>name+'-'+String(k).padStart(2,'0')+'.jpg');let k=0,did=0;
      const one=async()=>{while(k<shots.length){const n=k++,t=out.times[n];await ff(['-v','error','-ss',t.toFixed(3),'-i',i.file,'-frames:v','1','-vf',"scale=384:384:force_original_aspect_ratio=decrease,pad=ceil(iw/2)*2:ceil(ih/2)*2,drawtext=fontfile='C\\:/Windows/Fonts/arialbd.ttf':text='"+clock(t,false).replace(/:/g,'\\:')+"':fontsize=22:fontcolor=white:box=1:boxcolor=black@0.7:boxborderw=5:x=6:y=6",'-q:v','3',shots[n]],{signal});tell?.(++did/shots.length*(talk?.6:1))}};
      await Promise.all([one(),one(),one()]);
      const ok=shots.filter(s=>fs.existsSync(s)),wide=i.video.w>=i.video.h,cols=wide?4:6;
      for(let n=0;n<ok.length;n+=12){const part=ok.slice(n,n+12),list=name+'-list.txt',sheet=name+'-sheet'+(n/12+1)+'.jpg';fs.writeFileSync(list,part.map(p=>"file '"+slash(p).replace(/'/g,"'\\''")+"'\nduration 1").join('\n'));
        await ff(['-v','error','-f','concat','-safe','0','-i',list,'-vf','tile='+Math.min(cols,part.length)+'x'+Math.ceil(part.length/cols)+':padding=4:color=black','-frames:v','1','-q:v','3',sheet],{signal});out.sheets.push(sheet);fs.rmSync(list,{force:true})}
      for(const s of ok)fs.rmSync(s,{force:true});fs.writeFileSync(known,JSON.stringify({sheets:out.sheets,times:out.times,scenes:out.scenes}));
    }
  }
  if(talk&&i.audio){if(speech())out.words=(await words(f,{signal,tell:tell&&(n=>tell(.6+n*.4))})).filter(x=>x.to>from&&x.from<to);else out.note=NEED.speech}
  return out;
}
// ---------- making new files ----------
let picked='';
async function encoder(signal){
  if(picked)return picked;const known=path.join(temp(),'encoder.json');try{const k=JSON.parse(fs.readFileSync(known,'utf8'));if(Date.now()-k.at<864e5)return picked=k.id}catch{}
  for(const e of ['h264_nvenc','h264_amf','h264_qsv']){const r=await exec(ffmpeg(),['-v','error','-f','lavfi','-i','color=s=640x360:d=0.3','-c:v',e,'-f','null','-'],{signal,late:15000}).catch(e=>{if(e.message==='Stopped.')throw e;return {code:1}});if(!r.code){picked=e;break}}
  picked||='libx264';try{fs.writeFileSync(known,JSON.stringify({id:picked,at:Date.now()}))}catch{}return picked;
}
const LOOK={h264_nvenc:['-preset','p5','-rc','vbr','-cq','19','-b:v','0'],h264_amf:['-quality','quality','-rc','cqp','-qp_i','19','-qp_p','21','-qp_b','23'],h264_qsv:['-global_quality','19'],libx264:['-preset','veryfast','-crf','18']};
const PIC=['-pix_fmt','yuv420p'],AUD=['-c:a','aac','-b:a','192k','-ar','48000'],FAST=['-movflags','+faststart'];
// The graphics card first. When it is busy or refuses, the processor does it.
async function make(args,to,o,sound){
  const part=to.replace(/(\.\w+)$/,'.part$1');
  try{
    if(sound)await ff(['-v','error',...args,part],o);
    else{const e=await encoder(o.signal),run=id=>ff(['-v','error',...args,'-c:v',id,...LOOK[id],...PIC,...AUD,...FAST,part],o);try{await run(e)}catch(x){if(e==='libx264'||o.signal?.aborted)throw x;await run('libx264')}}
    fs.renameSync(part,to);
  }finally{try{fs.rmSync(part,{force:true})}catch{}}
  return to;
}
const inside=(dir,p)=>{const r=path.relative(dir,p);return r===''||!r.startsWith('..')&&!path.isAbsolute(r)};
// A new name next to the original, unless one was asked for.
function target(from,to,what,ext,o={}){
  if(to){const p=path.resolve(to);if(o.only&&!o.only.some(d=>inside(d,p)))stop('Save it inside the project folder.');if(p.toLowerCase()===path.resolve(from).toLowerCase())stop('Give the new file another name. The original stays as it is.');if(fs.existsSync(p)&&!o.replace)stop(path.basename(p)+' exists already. Choose another name, or add --replace.');if(ext&&path.extname(p).toLowerCase()!==ext.toLowerCase()&&!(o.exts||[]).includes(path.extname(p).toLowerCase()))stop('The new file must end in '+[ext,...(o.exts||[])].join(' or ')+'.');fs.mkdirSync(path.dirname(p),{recursive:true});return p}
  const dir=o.only&&!o.only.some(d=>inside(d,from))?o.only[0]:path.dirname(from),base=path.join(dir,path.basename(from).replace(/\.\w+$/,''))+'-'+what;for(let n=1;;n++){const p=base+(n>1?'-'+n:'')+ext;if(!fs.existsSync(p))return p}
}
const extFor=i=>i.video?'.mp4':/\.(wav|mp3|m4a|flac)$/i.test(i.file)?path.extname(i.file).toLowerCase():'.m4a';
const FRAME={vertical:'crop',blur:'blur'};
function framing(how,at,i){
  if(!how)return '';if(!FRAME[how])stop('The frame is vertical or blur.');const h=Math.min(1920,Math.max(640,i.video.h>=i.video.w?i.video.h:Math.round(i.video.h*16/9))),H=h-h%2,W=Math.round(H*9/16/2)*2;
  if(how==='vertical')return `,scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}:(iw-${W})*${Math.min(1,Math.max(0,at))}:(ih-${H})/2,setsar=1`;
  return `,split[bg][fg];[bg]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},boxblur=20:3[bb];[fg]scale=${W}:${H}:force_original_aspect_ratio=decrease[ff];[bb][ff]overlay=(W-w)/2:(H-h)/2,setsar=1`;
}
export async function cut(f,parts,{to,frame='',at=.5,tell,signal,only,replace,what='cut'}={}){
  const i=await info(f),l=typeof parts==='string'?spans(parts,i.seconds):parts;if(!l.length)stop('Nothing would be left.');if(l.length>600)stop('That is more than 600 parts.');if(frame&&!i.video)stop('That file has no picture.');
  const out=target(i.file,to,what,extFor(i),{only,replace,exts:i.video?['.mov','.mkv']:['.wav','.mp3','.m4a','.flac']}),all=l.reduce((n,[a,b])=>n+b-a,0),work=[],groups=[];for(let n=0;n<l.length;n+=30)groups.push(l.slice(n,n+30));let done=0;
  const go=(g,file,raw)=>{const args=[];let s='';g.forEach(([a,b],k)=>{args.push('-ss',a.toFixed(3),'-t',(b-a).toFixed(3),'-i',i.file);if(i.video)s+=`[${k}:v:0]setpts=PTS-STARTPTS[v${k}];`;if(i.audio){const fade=Math.min(.008,(b-a)/4);s+=`[${k}:a:0]asetpts=PTS-STARTPTS,afade=t=in:d=${fade},afade=t=out:st=${(b-a-fade).toFixed(3)}:d=${fade}[a${k}];`}});
    s+=g.map((_,k)=>(i.video?`[v${k}]`:'')+(i.audio?`[a${k}]`:'')).join('')+`concat=n=${g.length}:v=${i.video?1:0}:a=${i.audio?1:0}`+(i.video?'[v]':'')+(i.audio?'[a]':'');if(i.video)s+=`;[v]format=yuv420p${framing(frame,at,i)}[vo]`;
    const was=done,len=g.reduce((n,[a,b])=>n+b-a,0);done+=len;return make([...args,'-filter_complex',s,...(i.video?['-map','[vo]']:[]),...(i.audio?['-map','[a]']:[]),...(raw?['-c:a','pcm_s16le']:[])],file,{total:len,signal,tell:tell&&(p=>tell((was+p*len)/all))},!i.video)};
  if(groups.length===1){await go(groups[0],out);return {file:out,parts:l,seconds:all}}
  try{for(const [n,g] of groups.entries()){const p=path.join(temp(),'part-'+process.pid+'-'+Date.now()+'-'+n+(i.video?'.mp4':'.wav'));work.push(p);await go(g,p,!i.video)}
    const list=path.join(temp(),'join-'+process.pid+'-'+Date.now()+'.txt'),part=out.replace(/(\.\w+)$/,'.part$1');work.push(list,part);fs.writeFileSync(list,work.slice(0,groups.length).map(p=>"file '"+slash(p).replace(/'/g,"'\\''")+"'").join('\n'));
    await ff(['-v','error','-f','concat','-safe','0','-i',list,...(i.video?['-c','copy',...FAST]:[]),part],{signal});fs.renameSync(part,out)}finally{for(const w of work)try{fs.rmSync(w,{force:true})}catch{}}
  return {file:out,parts:l,seconds:all};
}
export async function quiet(f,{least=.6,pad=.15,level=-35,signal}={}){
  const i=await info(f);if(!i.audio)stop(path.basename(f)+' has no sound.');const r=await ff(['-i',i.file,'-vn','-af','silencedetect=noise='+(+level||-35)+'dB:d='+(+least||.6),'-f','null','-'],{signal});
  const a=[...r.err.matchAll(/silence_start: (-?[\d.]+)/g)].map(m=>+m[1]),b=[...r.err.matchAll(/silence_end: ([\d.]+)/g)].map(m=>+m[1]);
  return {total:i.seconds,quiet:a.map((x,k)=>[x<=.05?0:x+pad,(b[k]??i.seconds)>=i.seconds-.05?i.seconds:b[k]-pad]).filter(([x,y])=>y-x>.1)};
}
export async function silence(f,o={}){const q=await quiet(f,o);if(!q.quiet.length)stop('There is no silence of '+(o.least||.6)+' seconds or more in it.');const r=await cut(f,without(q.quiet,q.total),{...o,what:'tight'});return {...r,saved:q.total-r.seconds,cuts:q.quiet.length}}
export async function join(files,{to,tell,signal,only,replace}={}){
  if(!Array.isArray(files)||files.length<2)stop('Name two or more videos.');if(files.length>40)stop('40 videos at most.');const l=[];for(const f of files)l.push(await info(f));if(l.some(i=>!i.video))stop('Every file needs a picture.');
  const {w,h}=l[0].video,W=w-w%2,H=h-h%2,fps=Math.min(120,l[0].video.fps||30),total=l.reduce((n,i)=>n+i.seconds,0),out=target(l[0].file,to,'joined','.mp4',{only,replace,exts:['.mov','.mkv']});
  let s='';l.forEach((i,k)=>{s+=`[${k}:v:0]scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${fps},format=yuv420p,setpts=PTS-STARTPTS[v${k}];`+(i.audio?`[${k}:a:0]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=0:${i.seconds.toFixed(3)},asetpts=PTS-STARTPTS[a${k}];`:`anullsrc=r=48000:cl=stereo,atrim=0:${i.seconds.toFixed(3)}[a${k}];`)});
  await make([...l.flatMap(i=>['-i',i.file]),'-filter_complex',s+l.map((_,k)=>`[v${k}][a${k}]`).join('')+`concat=n=${l.length}:v=1:a=1[v][a]`,'-map','[v]','-map','[a]'],out,{total,tell,signal});return {file:out,seconds:total};
}
export async function shrink(f,{mb=10,to,tell,signal,only,replace}={}){
  const i=await info(f);if(!i.video)stop('That file has no picture.');mb=+mb;if(!(mb>=1&&mb<=4000))stop('Choose a size from 1 to 4000 MB.');if(i.size<=mb*1e6)stop('It is '+(i.size/1e6).toFixed(1)+' MB already.');
  const out=target(i.file,to,Math.round(mb)+'mb','.mp4',{only,replace}),part=out.replace(/\.mp4$/i,'.part.mp4'),log=path.join(temp(),'pass-'+process.pid+'-'+Date.now());let aim=mb*1e6*8*.965/i.seconds;
  try{for(let turn=0;turn<3;turn++){
      const sound=i.audio?Math.min(128e3,Math.max(32e3,aim*.12)):0,rate=Math.floor(aim-sound);if(rate<40e3)stop('That is too small for '+clock(i.seconds,false)+' of video. Cut it first, or choose a larger size.');
      const high=rate>4e6?2160:rate>1.6e6?1080:rate>7e5?720:rate>3e5?480:360,vf=`scale='if(gt(iw,ih),-2,min(iw,${high}))':'if(gt(iw,ih),min(ih,${high}),-2)',scale=trunc(iw/2)*2:trunc(ih/2)*2`+(rate<1e6&&i.video.fps>31?',fps=30':''),v=['-c:v','libx264','-preset','medium','-b:v',String(rate),'-maxrate',String(Math.round(rate*1.5)),'-bufsize',String(rate*2),...PIC,'-vf',vf,'-passlogfile',log];
      await ff(['-v','error','-i',i.file,...v,'-pass','1','-an','-f','null','-'],{total:i.seconds,signal,tell:tell&&(p=>tell(p*.45))});await ff(['-v','error','-i',i.file,...v,'-pass','2',...(sound?['-c:a','aac','-b:a',String(Math.round(sound)),'-ac','2']:['-an']),...FAST,part],{total:i.seconds,signal,tell:tell&&(p=>tell(.45+p*.55))});
      const got=fs.statSync(part).size;if(got<=mb*1e6){fs.renameSync(part,out);return {file:out,size:got,seconds:i.seconds}}aim*=mb*1e6/got*.97}
    stop('It could not be made that small. Cut it first, or choose a larger size.')}finally{try{fs.rmSync(part,{force:true});for(const n of fs.readdirSync(path.dirname(log)))if(n.startsWith(path.basename(log)))fs.rmSync(path.join(path.dirname(log),n),{force:true})}catch{}}
}
export async function subtitles(f,{to,language,tell,signal,only,replace}={}){
  const l=shortLines(await words(f,{language,tell,signal}));if(!l.length)stop('No words were heard in it.');const p=path.resolve(f),out=target(p,to,'subtitles','.srt',{only,replace,exts:['.vtt']});fs.writeFileSync(out,writeSubs(l,/\.vtt$/i.test(out)));return {file:out,lines:l.length};
}
export async function burn(f,subs,{to,size=20,top=false,tell,signal,only,replace}={}){
  const i=await info(f);if(!i.video)stop('That file has no picture.');subs=here(subs,SUBS,'a .srt or .vtt file');const l=readSubs(fs.readFileSync(subs,'utf8'));if(!l.length)stop('There are no lines in '+path.basename(subs)+'.');
  const copy=path.join(temp(),'burn-'+process.pid+'-'+Date.now()+'.srt'),out=target(i.file,to,'subtitled','.mp4',{only,replace,exts:['.mov','.mkv']});fs.writeFileSync(copy,writeSubs(l));
  try{await make(['-i',i.file,'-vf','subtitles='+esc(copy)+":force_style='FontName=Arial,Bold=1,FontSize="+Math.min(60,Math.max(8,+size||20))+",Outline=1.6,Shadow=0,MarginV=22,Alignment="+(top?6:2)+"'",'-map','0:v:0','-map','0:a?'],out,{total:i.seconds,tell,signal})}finally{fs.rmSync(copy,{force:true})}return {file:out,seconds:i.seconds};
}
// ---------- Blender ----------
export async function bl(op,f,o={}){
  const exe=blender();if(!exe)stop(NEED.blender);const fresh=op==='run'&&!fs.existsSync(path.resolve(f||'')),src=fresh?'':here(f,THREE,'a 3D file Blender can open'),isBlend=/\.blend$/i.test(f||'');if(fresh&&!isBlend)stop('A new scene must end in .blend.');
  const job={op,src:src?slash(src):'',...o.job},ask=path.join(temp(),'job-'+process.pid+'-'+Date.now()+'.json'),answer=ask.replace(/\.json$/,'-answer.json');job.answer=slash(answer);fs.writeFileSync(ask,JSON.stringify(job));
  try{
    // Scripts inside a file never start by themselves (-Y).
    const r=await exec(exe,['-b','-Y',...(o.mine?[]:['--factory-startup']),...(isBlend&&src?[src]:[]),'--python-exit-code','7','--python',path.join(HERE,'blender.py'),'--',ask],{signal:o.signal,late:o.late||3600e3,line:o.tell?l=>{const m=/(?:Rendering|Sample|Rendered)\s+(\d+)\s*\/\s*(\d+)/i.exec(l);if(m)o.tell(Math.min(.98,m[1]/m[2]))}:undefined});
    let j;try{j=JSON.parse(fs.readFileSync(answer,'utf8'))}catch{stop('Blender stopped: '+((r.err+'\n'+r.out).trim().split('\n').filter(l=>/error|exception|cannot|not a/i.test(l)).slice(-3).join(' ')||'code '+r.code).slice(0,600))}
    if(j.error)stop(j.error);return j;
  }finally{for(const x of [ask,answer])try{fs.rmSync(x,{force:true})}catch{}}
}
const views=(f,tag)=>path.join(temp(),'view-'+(fs.existsSync(f)?sig(path.resolve(f)):'new')+'-'+tag+'.png');
export async function look(f,o={}){const png=views(f,'look'),known=png+'.json';if(fs.existsSync(known)&&fs.existsSync(png))return JSON.parse(fs.readFileSync(known,'utf8'));const j=await bl('look',f,{...o,job:{png:slash(png)}});j.picture=png;fs.writeFileSync(known,JSON.stringify(j));return j}
export async function glb(f,o={}){const out=views(f,'show').replace(/\.png$/,'.glb');if(!fs.existsSync(out))await bl('export',f,{...o,job:{to:slash(out)}});return {file:out}}
const EXP=['.glb','.fbx','.obj','.stl','.ply'];
export async function convert(f,to,o={}){const p=path.resolve(f),ext=(to?path.extname(to):'.'+(o.kind||'glb')).toLowerCase();if(!EXP.includes(ext))stop('Export as '+EXP.join(', ')+'.');const out=target(p,to,'export',ext,o);await bl('export',f,{...o,job:{to:slash(out)}});return {file:out,size:fs.statSync(out).size}}
export async function render(f,{to,width,height,samples,frame,engine,...o}={}){const p=path.resolve(f),out=target(p,to,'render','.png',{...o,exts:['.jpg']});const n=(v,a,b)=>v===undefined||v===''?undefined:Number.isFinite(+v)&&+v>=a&&+v<=b?Math.round(+v):stop('A number is outside what Blender takes: '+v);if(engine&&!/^(eevee|cycles|workbench)$/i.test(engine))stop('The engine is eevee, cycles or workbench.');const j=await bl('render',f,{...o,mine:true,job:{to:slash(out),width:n(width,16,8192),height:n(height,16,8192),samples:n(samples,1,4096),frame:n(frame,-1e5,1e6),engine:engine?.toLowerCase()}});return {file:out,...j}}
export async function script(f,py,{to,...o}={}){
  const code=here(py,/\.py$/i,'a Python file'),src=path.resolve(f),out=to?path.resolve(to):src;if(!/\.blend$/i.test(out))stop('The scene must end in .blend.');if(o.only&&!o.only.some(d=>inside(d,out)))stop('Save it inside the project folder.');const png=path.join(temp(),'view-run-'+Date.now()+'.png');
  const j=await bl('run',f,{...o,mine:true,job:{script:slash(code),to:slash(out),png:slash(png)}});j.picture=png;j.file=out;return j;
}
// ---------- the files of a project ----------
export async function find(cwd){
  const out=[],SKIP=/^(\.|node_modules$|__pycache__$|dist$|build$|out$|target$)/i;let n=0;
  const go=async(dir,deep)=>{let l;try{l=await fs.promises.readdir(dir,{withFileTypes:true})}catch{return}for(const e of l){if(++n>20000||out.length>=400)return;const p=path.join(dir,e.name);if(e.isSymbolicLink())continue;if(e.isDirectory()){if(deep<6&&!SKIP.test(e.name))await go(p,deep+1)}else{const kind=VIDEO.test(e.name)&&!/\.gif$/i.test(e.name)?'video':SOUND.test(e.name)?'sound':THREE.test(e.name)?'3d':SUBS.test(e.name)?'subs':'';if(kind&&!/\.part\.\w+$/.test(e.name)){const s=await fs.promises.stat(p).catch(()=>null);if(s)out.push({p:slash(path.relative(cwd,p)),kind,size:s.size,at:s.mtimeMs})}}}};
  await go(cwd,0);return out.sort((a,b)=>b.at-a.at);
}
// ---------- what models read ----------
const mbs=n=>n>=1e9?(n/1e9).toFixed(2)+' GB':(n/1e6).toFixed(1)+' MB';
export const sayInfo=i=>path.basename(i.file)+': '+clock(i.seconds)+', '+mbs(i.size)+(i.video?', '+i.video.w+'x'+i.video.h+' '+i.video.fps+' fps '+i.video.codec+(i.video.hdr?' HDR':''):', no picture')+(i.audio?', sound '+i.audio.codec:', no sound');
export const sayWatch=w=>[sayInfo(w),w.sheets.length?'Pictures with the time on each. Open them to see the video:\n'+w.sheets.map(slash).join('\n'):'',w.scenes.length?'Cuts at '+w.scenes.slice(0,60).map(s=>clock(s)).join(', '):'',w.words?'Words:\n'+(w.words.map(x=>'['+clock(x.from)+'-'+clock(x.to)+'] '+x.text).join('\n')||'(none heard)'):w.note].filter(Boolean).join('\n');
export function sayScene(j){
  const s=j.scene,l=[s.objects+' objects, '+s.triangles.toLocaleString('en')+' triangles, '+s.materials+' materials, frames '+s.frames.join('-')+', '+s.engine+(s.camera?', camera '+s.camera:', no camera')+', '+s.unit];
  for(const o of j.list)l.push('- '+o.name+' ('+o.type+(o.tris?', '+o.tris.toLocaleString('en')+' tris':'')+') at '+o.at.join(',')+' size '+o.size.join('x')+(o.mods.length?' modifiers '+o.mods.join(','):'')+(o.mats.length?' materials '+o.mats.join(','):''));if(j.more)l.push('- and '+j.more+' more');
  l.push(j.problems.length?'Problems:\n'+j.problems.map(p=>'- '+p).join('\n'):'No problems found.');if(j.said)l.push('The script printed:\n'+j.said);if(j.picture)l.push('Picture: '+slash(j.picture));return l.join('\n');
}
export const HELP=`Orbitry studio. New files are made next to the original, which stays as it is.
video info F
video watch F [--from 0:10 --to 0:40] [--frames 12]     pictures with times, cuts and the spoken words
video words F [--language en]                            the spoken words with times
video cut F [OUT] --keep 0:05-0:12,0:30-end | --drop 0:12-0:30 [--frame vertical|blur --at 0.5]
video silence F [OUT] [--least 0.6]                      takes the silent parts out
video join A B … --to OUT
video shrink F [OUT] --mb 10
video subtitles F [OUT.srt] [--language en]
video burn F SUBS.srt [OUT] [--size 20] [--top]          puts subtitles into the picture
blender look F                                           what is in the scene, problems, a picture (.blend .glb .fbx .obj .stl)
blender run F.blend SCRIPT.py [--to OUT.blend]           runs your bpy script, saves the scene, shows the result. A new F makes a new scene
blender render F [OUT.png] [--width --height --samples --frame --engine eevee|cycles]
blender export F [OUT.glb|.fbx|.obj|.stl|.ply]`;
async function main(argv){
  // Pictures go where the model may open them again: its own temporary folder, or a hidden folder in the project that Git leaves out.
  if(!process.env.ORBITRY_STUDIO_OUT&&argv.length&&!/orbitry-work/i.test(process.env.TMPDIR||'')){const d=path.join(process.cwd(),'.orbitry');fs.mkdirSync(d,{recursive:true});if(!fs.existsSync(path.join(d,'.gitignore')))fs.writeFileSync(path.join(d,'.gitignore'),'*\n');process.env.ORBITRY_STUDIO_OUT=d;try{for(const n of fs.readdirSync(path.join(d,'studio'))){const f=path.join(d,'studio',n);if(Date.now()-fs.statSync(f).mtimeMs>7*864e5)fs.rmSync(f,{force:true})}}catch{}}
  const flags={},rest=[],ONE=new Set(['top','replace']);for(let k=0;k<argv.length;k++){const a=argv[k];if(a.startsWith('--')){const n=a.slice(2);flags[n]=ONE.has(n)?true:argv[++k]}else rest.push(a)}
  const [part,verb,f,second,...more]=rest,only=[process.cwd(),temp()],o={only,replace:flags.replace};let last=0;const tell=p=>{if(Date.now()-last>20000){last=Date.now();console.error(Math.round(p*100)+'%')}};last=Date.now();o.tell=tell;
  const made=r=>'Made '+slash(r.file)+(r.seconds?' ('+clock(r.seconds)+', '+mbs(fs.statSync(r.file).size)+')':'');
  if(part==='video'){
    if(verb==='info')return sayInfo(await info(f));
    if(verb==='watch')return sayWatch(await watch(f,{tell,from:flags.from?seconds(flags.from):0,to:flags.to?seconds(flags.to):0,frames:+flags.frames||12}));
    if(verb==='words'){const l=await words(f,{tell,language:flags.language});return l.map(x=>'['+clock(x.from)+'-'+clock(x.to)+'] '+x.text).join('\n')||'No words were heard.'}
    if(verb==='cut'){const i=await info(f);let keep=flags.keep?.replace(/end/g,'');if(flags.drop)keep=without(spans(flags.drop.replace(/end/g,''),i.seconds),i.seconds);if(!keep)keep=flags.frame?[[0,i.seconds]]:stop('Say what to --keep or --drop.');return made(await cut(f,keep,{...o,to:second||flags.to,frame:flags.frame,at:flags.at===undefined?.5:+flags.at||0,what:flags.frame&&!flags.keep&&!flags.drop?flags.frame:'cut'}))}
    if(verb==='silence'){const r=await silence(f,{...o,to:second||flags.to,least:+flags.least||.6});return made(r)+'. Took out '+r.cuts+' silent parts, '+r.saved.toFixed(1)+' seconds.'}
    if(verb==='join')return made(await join([f,second,...more].filter(Boolean),{...o,to:flags.to}));
    if(verb==='shrink')return made(await shrink(f,{...o,to:second||flags.to,mb:flags.mb||10}));
    if(verb==='subtitles'){const r=await subtitles(f,{...o,to:second||flags.to,language:flags.language});return 'Made '+slash(r.file)+' with '+r.lines+' lines.'}
    if(verb==='burn')return made(await burn(f,second,{...o,to:more[0]||flags.to,size:flags.size,top:flags.top}));
  }
  if(part==='blender'){
    if(verb==='look')return sayScene(await look(f,o));
    if(verb==='run'){const r=await script(f,second,{...o,to:flags.to});return 'Saved '+slash(r.file)+'\n'+sayScene(r)}
    if(verb==='render'){const r=await render(f,{...o,to:second||flags.to,width:flags.width,height:flags.height,samples:flags.samples,frame:flags.frame,engine:flags.engine});return 'Made '+slash(r.file)}
    if(verb==='export'){const r=await convert(f,second||flags.to,o);return 'Made '+slash(r.file)+' ('+mbs(r.size)+')'}
  }
  return HELP;
}
// The Orbitry folder may be a link to another place, so the real files are compared.
const same=(a,b)=>{try{return fs.realpathSync.native(a).toLowerCase()===fs.realpathSync.native(b).toLowerCase()}catch{return false}};
if(process.argv[1]&&same(process.argv[1],fileURLToPath(import.meta.url)))main(process.argv.slice(2)).then(s=>console.log(s),e=>{console.error(e.message);process.exitCode=1});
