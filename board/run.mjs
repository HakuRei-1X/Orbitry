// Runs small Python programs from Canvas. The program gets its own folder and a low-integrity copy of python.exe, so
// Windows itself refuses any change to the user's files. (It can still read files and use the network.)
// Web code (HTML, JavaScript) never comes here: Canvas runs it in a sandboxed frame.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawn,spawnSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile),MAX=400000;

// Every usual place Python installs to, newest first.
export function pythonHomes(env=process.env){
  const local=env.LOCALAPPDATA||path.join(os.homedir(),'AppData','Local'),out=[];
  for(const [base,rx] of [[path.join(local,'Programs','Python'),/^Python3\d+$/],[path.join(local,'Python'),/^pythoncore-3\.\d+-64$/],[env.ProgramFiles,/^Python3\d+$/]]){
    if(!base)continue;let names=[];try{names=fs.readdirSync(base)}catch{continue}
    for(const n of names)if(rx.test(n)&&fs.existsSync(path.join(base,n,'python.exe')))out.push({dir:path.join(base,n),v:+n.match(/3\.?(\d+)/)[1]});
  }
  return out.sort((a,b)=>b.v-a.v).map(x=>x.dir);
}

// Does anything answer on this port, on either local address?
const answers=async(n,ms)=>(await Promise.all(['127.0.0.1','[::1]'].map(h=>fetch('http://'+h+':'+n+'/',{signal:AbortSignal.timeout(ms)}).then(async r=>{await r.body?.cancel();return true},()=>false)))).includes(true);

export function createRunner({root=path.join(process.env.LOCALAPPDATA||os.tmpdir(),'Temp','orbitry-run'),homes=pythonHomes}={}){
  const live=new Map();let ready=null;
  const low=(file,dir)=>exec(path.join(process.env.SystemRoot||'C:/Windows','System32','icacls.exe'),[file,'/setintegritylevel',(dir?'(OI)(CI)':'')+'low'],{windowsHide:true});
  const envFor=(home,cwd)=>({SystemRoot:process.env.SystemRoot,windir:process.env.SystemRoot,PATH:path.join(process.env.SystemRoot,'System32'),PYTHONHOME:home,PYTHONUNBUFFERED:'1',PYTHONIOENCODING:'utf-8',PYTHONUTF8:'1',PYTHONDONTWRITEBYTECODE:'1',TEMP:cwd,TMP:cwd,USERPROFILE:cwd,HOME:cwd,LOCALAPPDATA:cwd,APPDATA:cwd});
  async function prepare(){
    const home=homes()[0];if(!home)throw Error('Python is not installed. Get it from python.org or the Microsoft Store, then try again.');
    const bin=path.join(root,'python-'+crypto.createHash('sha1').update(home).digest('hex').slice(0,8)),work=path.join(root,'work'),exe=path.join(bin,'python.exe');
    fs.mkdirSync(bin,{recursive:true});fs.mkdirSync(work,{recursive:true});
    for(const f of fs.readdirSync(home))if(/^(python\.exe|(python3\d*|vcruntime140(_1)?)\.dll)$/i.test(f)){const to=path.join(bin,f),a=fs.statSync(path.join(home,f));let b;try{b=fs.statSync(to)}catch{}if(!b||b.size!==a.size)fs.copyFileSync(path.join(home,f),to)}
    await low(exe);await low(work,true);
    // Prove the wall works before running anything: a write outside the work folder must fail, one inside must succeed.
    const probe=path.join(root,'probe-'+crypto.randomUUID()),inside=path.join(work,path.basename(probe));
    const test=f=>exec(exe,['-c','import sys;open(sys.argv[1],"w").close()',f],{windowsHide:true,timeout:20000,cwd:work,env:envFor(home,work)}).then(()=>true,()=>false);
    const [out,ok]=await Promise.all([test(probe),test(inside)]);
    const leaked=fs.existsSync(probe);fs.rmSync(probe,{force:true});fs.rmSync(inside,{force:true});
    if(out||leaked)throw Error('Windows did not wall the program off, so Orbitry will not run it.');
    if(!ok)throw Error('Python could not start.');
    return {home,exe,work};
  }
  const stop=id=>{const x=live.get(id);if(!x)return false;x.stopped=true;try{spawnSync('taskkill',['/PID',String(x.p.pid),'/T','/F'],{windowsHide:true})}catch{}return true};
  async function start(b,res,json){
    if(typeof b.text!=='string'||!b.text.trim()||b.text.length>500000)return json({error:'Nothing to run.'},400);
    if(live.size>=3)return json({error:'Three programs are already running. Stop one first.'},429);
    let env;try{env=await(ready||=prepare())}catch(e){ready=null;return json({error:e.message},409)}
    if(res.destroyed)return;
    const id=crypto.randomUUID(),cwd=path.join(env.work,id);fs.mkdirSync(cwd);fs.writeFileSync(path.join(cwd,'main.py'),b.text);
    const port=+(b.text.match(/\bPORT\s*=\s*(\d{4,5})\b/i)||b.text.match(/(?:Server\(\s*\(\s*["'][^"']*["']\s*,\s*|port\s*=\s*)(\d{4,5})/i)||[])[1]||0,taken=!!port&&await answers(port,400);if(res.destroyed)return;
    const p=spawn(env.exe,['-X','utf8','main.py'],{cwd,env:envFor(env.home,cwd),windowsHide:true}),x={p,stopped:false};live.set(id,x);
    res.writeHead(200,{'content-type':'text/event-stream','cache-control':'no-store','x-content-type-options':'nosniff'});
    const send=o=>{if(!res.writableEnded&&!res.destroyed)res.write('data: '+JSON.stringify(o)+'\n\n')};send({id});
    let size=0,found=false,done=false;
    // A program that serves a page: show it once it answers. "localhost" on purpose, so Orbitry's own cookies stay out of it.
    const page=async n=>{if(found||!n||n>65535)return;for(let i=0;i<40&&!done&&!found;i++){if(await answers(n,1500)){if(!done&&!found){found=true;send({url:'http://localhost:'+n+'/'})}return}await new Promise(r=>setTimeout(r,250))}};
    // Something else may already use that port; then the page is not this program's.
    if(port){if(taken&&!done)send({err:'Port '+port+' is already in use by another program.\n'});else page(port)}
    const read=(s,k)=>{s.setEncoding('utf8');s.on('data',d=>{if(size>MAX)return;size+=d.length;send({[k]:size>MAX?d.slice(0,2000)+'\n[Too much output, the rest is hidden]\n':d});const m=d.match(/https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0):(\d{2,5})/);if(m)page(+m[1])})};
    read(p.stdout,'out');read(p.stderr,'err');p.stdin.on('error',()=>{});
    const end=o=>{if(done)return;done=true;live.delete(id);send(o);res.end();setTimeout(()=>fs.rm(cwd,{recursive:true,force:true,maxRetries:3},()=>{}),500).unref()};
    p.on('error',e=>end({exit:-1,error:e.message}));p.on('close',code=>end({exit:code,stopped:x.stopped}));
    res.once('close',()=>{if(!done)stop(id)});
  }
  const input=(id,text)=>{const x=live.get(id);if(!x)return false;x.p.stdin.write(String(text).slice(0,10000)+'\n');return true};
  return {start,stop,input,busy:()=>live.size>0,stopAll(){for(const id of live.keys())stop(id)}};
}
