// Cards above the message box, the working signal, "never ask", the token limit and built pages. node ask.mjs <port>
import {start} from './launch.mjs';import {open} from './page.mjs';import fs from 'node:fs';import path from 'node:path';
import {createAllow} from '../board/allow.mjs';import {createHarness} from '../board/harness.mjs';
const sl=ms=>new Promise(r=>setTimeout(r,ms));let good=0,bad=0;const ok=(x,w,i)=>{x?good++:bad++;console.log((x?'PASS ':'FAIL ')+w+(x?'':' '+JSON.stringify(i)?.slice(0,700)))};
const t=await start({port:+process.argv[2]}),P=t.project;
// ---- the rules
const f=path.join(t.run,'allow-'+Date.now()+'.json'),a=createAllow(f),c=x=>a.covers(P,'',x);
ok(!c('npm test')&&!c('rm -r x'),'asks at first');a.every(true);ok(c('npm test')&&!c('rm -r x'),'risky ones still ask on the middle level');
a.every('all');ok(c('npm test')&&c('rm -r x')&&createAllow(f).every()==='all','Never ask covers every command, also after a restart');a.every(false);ok(!c('npm test')&&a.every()===false,'and it can be taken back');
const {share,limit}=createHarness({allow:a,dir:t.run}),sent=[],run={id:'r1',use:{in:200000,out:0},limit:150000,next:150000,gates:new Map(),send:o=>sent.push(o),name:'X'};share.runs.set('k',run);
let go=share.meter(run);await sl(20);ok(sent[0]?.ask?.kind==='tokens','a limit still pauses');limit(0);ok(await Promise.race([go,sl(500)])===true&&sent[1]?.asked,'turning it off frees the reply that waits',sent);
run.use.in=9e6;ok(await Promise.race([share.meter(run),sl(300)])===true,'and it does not ask again');share.runs.clear();
// ---- the page
const p=await open(t),cur="orbitryTabs.find(orbitryTabs.active)";try{
await p.waitFor("window.orbitryTabs&&orbitryTabs.active&&TOKEN");await sl(900);
await p.eval("(()=>{orbitryTabs.newChat();const t="+cur+";orbitryTabs.setMembers(t,[{id:'claude|claude-sonnet-5-6',kind:'model',provider:'claude',model:'claude-sonnet-5-6',label:'Sonnet 5.6'}]);t.cwd="+JSON.stringify(P)+";t.msgs.push({id:'q1',who:'you',label:'You',time:Date.now(),text:'hi'},...Array.from({length:3},(_,i)=>({id:'w'+i,who:'claude|claude-sonnet-5-6',label:'Sonnet 5.6',provider:'claude',model:'claude-sonnet-5-6',time:Date.now(),role:'builder',task:{n:i+1,of:3,title:'Part '+(i+1)},text:'Line\\n\\n'.repeat(40),steps:[],streaming:true})));t.msgs[1].asks=[{id:'g1',run:'r',kind:'command',text:'rm -r shots'},{id:'g2',run:'r',kind:'command',text:'npm test',always:{programs:['npm']}}];orbitryTabs.paint()})()");await sl(500);
const s=await p.eval("(()=>{const c=[...document.querySelectorAll('.cxAsks .cxAsk')],f=document.querySelector('.cxFeed').getBoundingClientRect(),b=document.querySelector('.cxAsks').getBoundingClientRect();return {n:c.length,inMsg:document.querySelectorAll('.cxMsg .cxAsk').length,below:b.top>=f.bottom-2,see:b.bottom<=innerHeight,text:c.map(x=>x.innerText)}})()");
ok(s.n===2&&!s.inMsg&&s.below&&s.see,'questions sit above the message box, not in the chat',s);ok(/Sonnet 5\.6: Run this command\?/.test(s.text[0])&&/Part 1/.test(s.text[0])&&s.text.every(x=>/Allow every command/.test(x)),'they say who asks, and every one offers Allow every command',s.text);await p.screenshot('shots/ask-cards.png');
await p.click('.cxAsks button','Allow every command');await sl(400);const dlg=await p.eval("[...document.querySelectorAll('dialog[open]')].map(d=>d.innerText).join()");ok(/deleting files/.test(dlg),'it says what that means first',dlg);await p.screenshot('shots/ask-confirm.png');
await p.eval("[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.trim()==='Never ask').click()");await sl(700);
const al=[path.join(t.root,'board/harness/allowed.json')].map(x=>fs.existsSync(x)&&JSON.parse(fs.readFileSync(x,'utf8'))['*'])[0];ok(al?.every==='all','one click and a yes turns it on',al);
await p.eval("document.querySelector('#logDock [data-tab=perms]').click();orbitryPermits.show('all')");await sl(700);ok(await p.eval("[...document.querySelectorAll('#pane-perms select')].find(s=>s.getAttribute('aria-label')==='Every command').value")==='all','Permissions shows Never ask');
await p.eval("orbitryPermits.show('tokens')");await sl(400);ok(await p.eval("[...document.querySelectorAll('#pane-perms select')].find(s=>/^Token limit/.test(s.getAttribute('aria-label'))).value.trim()")==='0','no token limit unless you set one');await p.screenshot('shots/ask-perms.png');
}catch(x){bad++;console.log('FAIL stopped',x.message);await p.screenshot('shots/fail-ask.png')}
// ---- a page that was built
try{
let a0;const src='C:/Tandem-src/calc-app';fs.mkdirSync(P+'/calc-app',{recursive:true});for(const n of ['index.html','app.js','engine.js','motion.js','motion.css','styles.css'])fs.copyFileSync(src+'/'+n,P+'/calc-app/'+n);{const h=P+'/calc-app/index.html';fs.writeFileSync(h,fs.readFileSync(h,'utf8').replace(/<body([^>]*)>/,'<body$1><script>localStorage.setItem("a","1");localStorage.b=2;parent.postMessage({st:localStorage.getItem("a")+localStorage.b+localStorage.length},"*")</script>'))}await p.eval("addEventListener('message',e=>{if(e.data?.st)window.__st=e.data.st})");
await p.eval("(()=>{orbitryTabs.newChat();const t="+cur+";orbitryTabs.setMembers(t,[{id:'claude|claude-sonnet-5-6',kind:'model',provider:'claude',model:'claude-sonnet-5-6',label:'Sonnet 5.6'}]);t.cwd="+JSON.stringify(P)+";orbitryTabs.persist(t);orbitryTabs.paint()})()");await sl(300);
const say=async x=>{await p.click('.cxComposer textarea');await p.type('',x);await p.key('Enter');await sl(400)},idle=()=>p.waitFor("document.querySelector('.cxStop').hidden",30000);
await say('SHOWIT calc-app/index.html');
const w=await p.eval("(()=>{const n=document.querySelector('.cxNow'),s=document.querySelector('.cxStatus').getBoundingClientRect(),c=document.querySelector('.cxComposer').getBoundingClientRect();return {html:n.innerHTML.length,text:document.querySelector('.cxSay').textContent,near:Math.abs(c.top-s.bottom)<30,done:document.querySelector('.cxStop').hidden}})()");ok(w.html>0&&w.near||w.done,'the working signal is above the message box',w);console.log('signal seen:',!w.done);
await idle();await sl(1500);const m=await p.eval(cur+".msgs.at(-1)");console.log('reply:',JSON.stringify(m.text).slice(0,200),m.app);
ok(/calc-app\/index\.html$/.test(m.app||''),'SHOW: finds the page',m);
const card=await p.eval("document.querySelector('.cxApp')?.innerText");ok(/Open in Display/.test(card)&&/Open in browser/.test(card),'the card offers both',card);
ok(await p.eval("document.querySelector('.tab[data-tab=display]').classList.contains('on')||tab==='display'"),'Display comes to the front');await p.screenshot('shots/ask-app.png');
const fr=await p.eval("[...document.querySelectorAll('#dview iframe')].map(f=>[f.src.slice(0,160),f.getAttribute('sandbox')])");console.log('frame',JSON.stringify(fr));ok(fr.length===1,'the page is loaded there',fr);ok(await p.eval('window.__st')==='122','the page has storage',await p.eval('window.__st'));ok(await p.eval("!!document.querySelector('.cxApp .pk')?.getClientRects().length"),'the choice for next time is on the card');await sl(700);await p.screenshot('shots/ask-app2.png');
ok(!/SHOW:/.test(await p.eval("[...document.querySelectorAll('.cxMsg:not(.you) .md')].at(-1).innerText")),'the SHOW line itself is not shown');
await p.eval("window.__ext=[];window.__f=window.fetch;window.fetch=(u,o)=>String(u).includes('/openext')?(__ext.push(JSON.parse(o.body).target),Promise.resolve(new Response('{\"ok\":true}'))):__f(u,o)");
for(const x of ['C:/Windows/System32/calc.exe','../x.html','C:/Windows/x.html','https://example.com/a.html','calc-app/app.js','missing.html']){await say('SHOWIT '+x);await idle();await sl(300)}
ok(await p.eval(cur+".msgs.filter(m=>m.app).length")===1&&await p.eval("__ext.length")===0,'nothing outside the project, no programs, no other sites',await p.eval(cur+".msgs.map(m=>m.app)"));
await p.click('.cxApp button','Open in browser');await sl(300);ok(/calc-app.index\.html$/.test(await p.eval("__ext.at(-1)")||''),'the button opens it in the browser',await p.eval("__ext"));
await p.eval("localStorage.orbitryShowIn='browser'");await say('SHOWIT calc-app/index.html');await idle();await sl(500);ok(await p.eval("__ext.length")===2,'Always browser sends it there by itself',await p.eval("__ext"));
await p.eval("localStorage.orbitryShowIn='display'");
a0=await p.eval('__ext.length');await say('WROTE calc-app/index.html');await idle();await sl(500);ok(/index.html$/.test(await p.eval(cur+'.msgs.at(-1).app')||'')&&await p.eval('__ext.length')===a0,'a page it only wrote gets the card, no window opens by itself');await say('WROTE calc-app/app.js');await idle();await sl(500);ok(/calc-app.index.html$/.test(await p.eval(cur+'.msgs.at(-1).app')||''),'only its code changed: same page');
const id=await p.eval(cur+".id");await sl(2500);ok(JSON.parse(fs.readFileSync(t.root+'/board/chats/'+id+'.json','utf8')).msgs.map(m=>m.app?1:0).join('').replace(/0/g,'').length===4,'the card is saved with the chat',JSON.parse(fs.readFileSync(t.root+'/board/chats/'+id+'.json','utf8')).msgs.map(m=>[m.who,m.text,m.app]).slice(-6));
}catch(x){bad++;console.log('FAIL stopped',x.message);await p.screenshot('shots/fail-ask2.png')}
console.log('errors',JSON.stringify(p.errors).slice(0,500));await p.close();await t.stop();console.log(good+' passed, '+bad+' failed');process.exit();
