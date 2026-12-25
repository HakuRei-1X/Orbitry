// Everything saved while the app was called Tandem still opens: chats, page settings, folders, project settings and backups.
import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {spawnSync} from 'node:child_process';import {pathToFileURL} from 'node:url';import {start} from './launch.mjs';import {open} from './page.mjs';
let n=0,bad=0;const ok=(v,l,x='')=>{v?n++:bad++;console.log((v?'PASS ':'FAIL ')+l+(v?'':' '+JSON.stringify(x)?.slice(0,900)))},sl=ms=>new Promise(r=>setTimeout(r,ms)),R=process.env.TFROM||path.dirname(import.meta.dirname);
const {place}=await import(pathToFileURL(path.join(R,'board','names.mjs')).href),tmp=fs.mkdtempSync(path.join(os.tmpdir(),'orbitry-names-'));
ok(path.basename(place(tmp,'Orbitry backups'))==='Orbitry backups','new folders get the new name');fs.mkdirSync(path.join(tmp,'Tandem backups'));ok(path.basename(place(tmp,'Orbitry backups'))==='Tandem backups','an old folder stays in use');fs.writeFileSync(path.join(tmp,'TANDEM.md'),'x');ok(path.basename(place(tmp,'ORBITRY.md'))==='TANDEM.md','the old memory file stays in use');fs.rmSync(tmp,{recursive:true,force:true});
const t=await start({port:+process.argv[2]||52960});let p;
try{
 const old={id:'toldchat01',type:'group',name:'From before',members:[],mode:'together',cwd:t.project,created:1,updated:Date.now(),msgs:[]};old.members=[{id:'agent:claude',kind:'agent',provider:'claude',model:'claude',label:'Claude'}];
 old.msgs=[{id:'m1',time:1,who:'you',label:'You',text:'hello from before'},{id:'m2',time:2,who:'tandem',label:'Orbitry',provider:'local',model:'',text:'a note from the app'}];
 fs.mkdirSync(path.join(t.root,'board','chats'),{recursive:true});fs.writeFileSync(path.join(t.root,'board','chats','toldchat01.json'),JSON.stringify(old));
 spawnSync('git',['init','-q'],{cwd:t.project});spawnSync('git',['config','--local','tandem.autosave','true'],{cwd:t.project});
 p=await open(t,{});await p.waitFor('window.orbitryTabs&&orbitryTabs.active&&TOKEN');
 await p.eval("(()=>{for(const k of Object.keys(localStorage))if(/^orbitry(Limit|News|Tabs)/.test(k))localStorage.removeItem(k);localStorage.tandemLimit='4321';localStorage.tandemStars='[1]';localStorage.orbitryStars='[2]'})()");
 await p.eval('location.reload()').catch(()=>{});await sl(900);await p.waitFor('window.orbitryTabs&&orbitryTabs.active&&TOKEN');await sl(500);
 ok(await p.eval("localStorage.orbitryLimit")==='4321','an old page setting is moved');ok(await p.eval("localStorage.orbitryStars")==='[2]','a newer setting wins');ok(await p.eval("Object.keys(localStorage).filter(k=>/tandem/i.test(k)).length")===0,'no old page settings are left');
 const c=await p.eval("(()=>{const c=orbitryTabs.find('toldchat01');return c&&{name:c.name,who:c.msgs.map(m=>m.who),text:c.msgs[0].text}})()");ok(c?.text==='hello from before','the old chat opens',c);ok(c?.who?.[1]==='orbitry','notes from the app are still notes',c);
 const v=await t.post('/versions',{action:'status',cwd:t.project});ok(v.auto===true,'automatic versions stay on',v);
 fs.writeFileSync(path.join(t.project,'a.txt'),'a');const g=(...a)=>spawnSync('git',['-c','user.name=T','-c','user.email=t@localhost',...a],{cwd:t.project,encoding:'utf8'});g('add','-A');g('commit','-qm','one');const cp=t.project+' copies';fs.mkdirSync(cp,{recursive:true});g('worktree','add','-q','-b','tandem/older',path.join(cp,'older'),'HEAD');const w=await t.post('/work',{kind:'trees',action:'list',cwd:t.project});ok(w.list?.[0]?.name==='older','an older copy of a project is still listed',w);fs.rmSync(cp,{recursive:true,force:true});
}catch(e){ok(false,'finished',e.stack)}finally{await p?.close?.();await t.stop()}
console.log(n+' passed, '+bad+' failed');
