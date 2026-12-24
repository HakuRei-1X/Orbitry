// Projects under NDA: only models on this PC, or services the user approved for that project, may be used in them.
// The server asks this file before any model starts, so a button that was missed on screen cannot get around it.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const FILE=path.join(path.dirname(fileURLToPath(import.meta.url)),'nda.json');
const real=p=>{let q=path.resolve(p);const rest=[];for(;;){try{return path.join(fs.realpathSync.native(q),...rest)}catch{const up=path.dirname(q);if(up===q)return path.resolve(p);rest.unshift(path.basename(q));q=up}}};
const inside=(root,p)=>{const a=root.toLowerCase(),b=p.toLowerCase();return a===b||b.startsWith(a.endsWith(path.sep)?a:a+path.sep)};
export function createNda(file=FILE){
  let list=[],broken=false,at=-1;
  function load(){let t=0;try{t=fs.statSync(file).mtimeMs}catch{list=[];broken=false;at=-1;return}if(t===at)return;at=t;try{const v=JSON.parse(fs.readFileSync(file,'utf8'));if(!Array.isArray(v))throw 0;list=v.filter(x=>typeof x?.cwd==='string'&&path.isAbsolute(x.cwd)).map(x=>({cwd:x.cwd,ok:(Array.isArray(x.ok)?x.ok:[]).filter(k=>typeof k==='string')}));broken=false}catch{broken=true}}
  const save=l=>{fs.writeFileSync(file+'.tmp',JSON.stringify(l));fs.renameSync(file+'.tmp',file);at=-1};
  const find=cwd=>{load();if(!cwd||typeof cwd!=='string'||!path.isAbsolute(cwd))return null;if(broken)return {cwd,ok:[],broken:true};const spots=[path.resolve(cwd),real(cwd)];return list.find(x=>[path.resolve(x.cwd),real(x.cwd)].some(r=>spots.some(s=>inside(r,s))))||null};
  // who: 'local', 'claude', 'codex', or a connected service such as 'openrouter'. '' when it may go on.
  function refuse(cwd,who,model=''){
    const x=find(cwd);if(!x)return '';
    if(who==='local')return /[:-]cloud$/i.test(model)?'This project is under NDA, and '+model+' does not run on this PC.':'';
    return !x.broken&&x.ok.includes(who)?'':'This project is under NDA. Only models on this PC, or services you approved in Tools, Project, NDA project, may be used here.';
  }
  function set(cwd,on,ok=[]){
    if(typeof cwd!=='string'||!path.isAbsolute(cwd)||!fs.statSync(cwd,{throwIfNoEntry:false})?.isDirectory())throw Error('Choose a project folder first.');
    load();if(broken)throw Error('The NDA list could not be read, so it was left untouched.');const r=real(cwd),had=list.find(x=>real(x.cwd).toLowerCase()===r.toLowerCase()),up=!had&&find(cwd);
    if(up)throw Error('This folder is part of '+up.cwd+', which is under NDA already.');
    const rest=list.filter(x=>x!==had);save(on?[...rest,{cwd:path.resolve(cwd),ok:[...new Set(ok.filter(k=>/^[a-z0-9_-]{1,40}$/i.test(k)))]}]:rest);load();
  }
  return {find,refuse,set,all:()=>{load();return list}};
}
export const nda=createNda();
// Commands that send something out. Asked for by a model in an NDA project, they are refused.
export const SENDS=/(^|[\s;&|("'\/\\])(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|start-bitstransfer|bitsadmin|certutil|ssh|scp|sftp|ftp|rsync|rclone|telnet|nc|ncat|gh|npx|bunx|uvx|claude|codex)(\.exe)?(?=$|[\s;&|)"'])|\bgit\b[^;&|]*\b(push|fetch|pull|clone|remote\s+add)\b|\b(npm|pnpm|yarn|cargo|twine|dotnet\s+nuget)\s+(publish|upload|push)|https?:\/\/(?!localhost|127\.0\.0\.1)|net\.webclient|httpclient|\bfetch\(|requests\.(post|put|get)|urllib/i;
