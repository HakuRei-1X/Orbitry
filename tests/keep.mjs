import {start} from './launch.mjs';import {open} from './page.mjs';
const t=await start({port:+process.argv[2]}),part=process.argv[3];let n=0,bad=0;const ok=(v,l,x='')=>{v?n++:bad++;console.log((v?'PASS ':'FAIL ')+l+(v?'':' '+JSON.stringify(x)?.slice(0,1200)))},sl=ms=>new Promise(r=>setTimeout(r,ms)),cur="orbitryTabs.find(orbitryTabs.active)";
const p=await open(t,{}),A=k=>`{id:'agent:${k}',kind:'agent',provider:'${k}',model:'${k}',label:'${k}'}`,M=(k,x)=>`{id:'${k}|${x}',kind:'model',provider:'${k}',model:'${x}',label:'${x}'}`,L="{id:'lagent|Test-Local',kind:'model',provider:'local',model:'local:Test-Local',label:'Test-Local'}";
const mk=(l,x='')=>p.eval(`(()=>{orbitryTabs.newChat();const t=${cur};orbitryTabs.setMembers(t,[${l}]);t.mode='together';t.cwd=${JSON.stringify(t.project)};${x};orbitryTabs.persist(t);orbitryTabs.paint()})()`);
let pause=300;const say=async x=>{await p.click('.cxComposer textarea');await p.type('',x);await p.key('Enter');await sl(pause)},idle=()=>p.waitFor("document.querySelector('.cxStop').hidden",30000),running=()=>p.eval("!document.querySelector('.cxStop').hidden");
const back=async()=>{await p.reload();await p.waitFor("window.orbitryTabs&&orbitryTabs.active&&TOKEN&&"+cur+".msgs.length");await sl(500)},said=()=>p.eval(cur+".msgs.filter(m=>m.who!=='you'&&!m.event).map(m=>[m.label,m.error||'',m.text.slice(0,60)].join('|'))"),asked=x=>t.calls().filter(c=>JSON.stringify(c).includes(x)).length;
try{await p.waitFor("window.orbitryTabs&&orbitryTabs.active&&TOKEN");await sl(700);
 if(part==='chat'){
  await mk([A('claude'),M('claude','claude-opus-5-6'),L,A('codex')].join());await say('SLOW hello all');await sl(1500);await back();ok(await running(),'still running after a reload');await sl(700);await back();await p.screenshot('shots/320-back.png');await idle();const x=await said();
  ok(x.length===4&&x.every(s=>!s.split('|')[1]&&/hello all|built|Created|Edited/i.test(s)),'all four answers arrive, two reloads later',x);ok(asked('SLOW hello all')===4,'nobody was asked twice',asked('SLOW hello all'));
  await back();ok((await said()).length===4&&!await running(),'and it does not start again');
  await mk(M('claude','claude-opus-5-6')+','+L,"t.mode='turns'");await say('SLOW one by one');await sl(1200);await back();await idle();const y=await said();ok(y.length===2&&y.every(s=>!s.split('|')[1]),'In turn: the ones still waiting get their turn',y);
 }
 if(part==='quick'){for(const ms of [0,40,120,300]){pause=ms;await mk([A('claude'),M('claude','claude-opus-5-6'),L,A('codex')].join());await say('quick '+ms+' hello');await back();await idle();const x=await said();ok(x.length===4&&x.every(s=>!s.split('|')[1]),'reload '+ms+' ms after sending: nothing is lost',x);ok(asked('quick '+ms+' hello')===4,'and nobody is asked twice',asked('quick '+ms+' hello'))}}
 if(part==='stop'){
  await mk(M('claude','claude-opus-5-6')+','+A('claude'));await say('SLOW stop me');await sl(1500);await back();await p.click('.cxStop');await sl(600);ok(!await running(),'Stop works after a reload');await back();ok(!await running()&&(await said()).every(s=>/Stopped/.test(s)||!s.split('|')[2]),'and it stays stopped',await said());
  await mk(M('claude','claude-opus-5-6')+','+L);await say('SLOW settings');await sl(400);
  await p.click('#themeBtn, .theme, [title*=heme]').catch(()=>{});await sl(300);const pop=await p.eval("popFor");await p.key('Escape');await sl(200);ok(pop&&await running()&&!await p.eval('popFor'),'Esc closes the themes menu, not the prompt',[pop,await running()]);
  await p.eval("(()=>{localStorage.orbitryTheme='x';window.dispatchEvent(new Event('resize'))})()");await p.click('.cxAdd');await sl(300);await p.click('.cxMenu .cxOpt','Codex');await sl(200);ok(await p.eval(cur+".members.length")===3&&await running(),'a model can be added while it works',await p.eval(cur+".members.length"));
  await p.click('.cxMode');await sl(200);await p.click('.cxOpt','In turn');await sl(200);ok(await p.eval(cur+".mode")==='turns'&&await running(),'the mode can change too');
  await p.eval("[...document.querySelectorAll('.cxTo .cxChipX')][1].click()");await sl(200);ok(await p.eval(cur+".members.length")===2&&await running(),'or one removed');await idle();const x=await said();ok(x.length===2&&x.every(s=>!s.split('|')[1]),'and both answers still arrive',x);
 }
 if(part==='team'){
  await mk([A('claude'),L,A('codex')].join(),"t.mode='team';t.team={planner:'agent:claude',builders:['lagent|Test-Local'],auditor:'agent:codex',fixes:2,approve:true,steps:[{id:'s1',name:'Tester',who:'agent:claude',when:'audit',text:'MARK_TESTER'}]}");
  await say('ALLPASS SLOW_BUILDER make it');await sl(900);await back();await p.waitFor("!!document.querySelector('.cxGate button')",15000);await back();await p.waitFor("!!document.querySelector('.cxGate button')",15000);ok(true,'the plan still waits for me after a reload');
  await p.click('.cxGate button','Build it');await sl(2500);await back();await sl(300);await p.eval("document.querySelector('#logDock [data-tab=work]').click()");await sl(300);await p.screenshot('shots/321-team-back.png');ok(await running()&&!await p.eval("!!document.querySelector('.cxGate button')"),'it goes on building');
  await sl(4200);await back();await p.waitFor(cur+".pipe?.stage==='done'||"+cur+".pipe?.stage==='failed'",30000);await idle();
  const r=await p.eval(cur+".msgs.filter(m=>m.role).map(m=>[m.step?.name||m.role,m.error||''].join(':')).join()");ok(await p.eval(cur+".pipe.stage")==='done'&&r==='planner:,builder:,builder:,Tester:,auditor:','the team finishes, each step once',[r,await p.eval(cur+".pipe")]);
  const c=t.calls().map(c=>JSON.stringify(c)).filter(c=>/You are the planner/.test(c)&&!/You are a builder|You are the auditor/.test(c)).length;ok(c<=2,'no step was asked twice',c);
 }
}catch(e){bad++;console.log('FAIL',e.message);await p.screenshot('shots/329-fail-'+part+'.png').catch(()=>{})}
console.log('errors',JSON.stringify(p.errors.filter(x=>!/40[34]/.test(x)).slice(0,5)));console.log(n+' passed, '+bad+' failed');await p.close();await t.stop();process.exit();
