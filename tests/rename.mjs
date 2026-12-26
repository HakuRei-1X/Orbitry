// The app was called Orbitry in 1.4.1 to 1.6.2. Everything saved then still opens: chats, page settings, folders, project settings and backups.
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {spawnSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import {start} from './launch.mjs';import {open} from './page.mjs';
let n=0,bad=0;const ok=(v,l,x='')=>{v?n++:bad++;console.log((v?'PASS ':'FAIL ')+l+(v?'':' '+JSON.stringify(x)?.slice(0,900)))},sl=ms=>new Promise(r=>setTimeout(r,ms)),R=process.env.TFROM||path.dirname(import.meta.dirname);
const {place}=await import(pathToFileURL(path.join(R,'board','names.mjs')).href),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'tandem-names-'));
ok(path.basename(place(tmp,'Tandem backups'))==='Tandem backups','new folders get the new name');fs.mkdirSync(path.join(tmp,'Orbitry backups'));ok(path.basename(place(tmp,'Tandem backups'))==='Orbitry backups','an old folder stays in use');fs.writeFileSync(path.join(tmp,'ORBITRY.md'),'x');ok(path.basename(place(tmp,'TANDEM.md'))==='ORBITRY.md','the old memory file stays in use');fs.mkdirSync(path.join(tmp,'Tandem backups'));ok(path.basename(place(tmp,'Tandem backups'))==='Orbitry backups','with both folders, the one that was in use wins');fs.rmSync(tmp,{recursive:true,force:true});
const t=await start({port:+process.argv[2]||52960});let p;
try{
 const old={id:'toldchat01',type:'group',name:'From before',members:[],mode:'together',cwd:t.project,created:1,updated:Date.now(),msgs:[]};old.members=[{id:'agent:claude',kind:'agent',provider:'claude',model:'claude',label:'Claude'}];
 old.msgs=[{id:'m1',time:1,who:'you',label:'You',text:'hello from before'},{id:'m2',time:2,who:'orbitry',label:'Tandem',provider:'local',model:'',text:'a note from the app'}];
 fs.mkdirSync(path.join(t.root,'board','chats'),{recursive:true});fs.writeFileSync(path.join(t.root,'board','chats','toldchat01.json'),JSON.stringify(old));
 spawnSync('git',['init','-q'],{cwd:t.project});spawnSync('git',['config','--local','orbitry.autosave','true'],{cwd:t.project});
 p=await open(t,{});await p.waitFor('window.tandemTabs&&tandemTabs.active&&TOKEN');
 await p.eval("(()=>{for(const k of Object.keys(localStorage))if(/^tandem(Limit|News|Tabs)/.test(k))localStorage.removeItem(k);localStorage.orbitryLimit='4321';localStorage.orbitryStars='[1]';localStorage.tandemStars='[2]'})()");
 await p.eval('location.reload()').catch(()=>{});await sl(900);await p.waitFor('window.tandemTabs&&tandemTabs.active&&TOKEN');await sl(500);
 ok(await p.eval("localStorage.tandemLimit")==='4321','an old page setting is moved');ok(await p.eval("localStorage.tandemStars")==='[2]','a newer setting wins');ok(await p.eval("Object.keys(localStorage).filter(k=>/orbitry/i.test(k)).length")===0,'no old page settings are left');
 const c=await p.eval("(()=>{const c=tandemTabs.find('toldchat01');return c&&{name:c.name,who:c.msgs.map(m=>m.who),text:c.msgs[0].text}})()");ok(c?.text==='hello from before','the old chat opens',c);ok(c?.who?.[1]==='tandem','notes from the app are still notes',c);
 const v=await t.post('/versions',{action:'status',cwd:t.project});ok(v.auto===true,'automatic versions stay on',v);
 const cf=(...a)=>spawnSync('git',['config','--local',...a],{cwd:t.project,encoding:'utf8'}),auto=async()=>(await t.post('/versions',{action:'status',cwd:t.project})).auto;cf('orbitry.autosave','false');cf('tandem.autosave','true');ok(await auto()===false,'a very old Tandem setting does not come back');
 await t.post('/versions',{action:'setauto',cwd:t.project,on:true});ok(await auto()===true,'and it can still be changed');
 fs.writeFileSync(path.join(t.project,'a.txt'),'a');const g=(...a)=>spawnSync('git',['-c','user.name=T','-c','user.email=t@localhost',...a],{cwd:t.project,encoding:'utf8'});g('add','-A');g('commit','-qm','one');const cp=t.project+' copies';fs.mkdirSync(cp,{recursive:true});g('worktree','add','-q','-b','orbitry/older',path.join(cp,'older'),'HEAD');const w=await t.post('/work',{kind:'trees',action:'list',cwd:t.project});ok(w.list?.[0]?.name==='older','an older copy of a project is still listed',w);fs.rmSync(cp,{recursive:true,force:true});
}catch(e){ok(false,'finished',e.stack)}finally{await p?.close?.();await t.stop()}
console.log(n+' passed, '+bad+' failed');
