// A team whose folder cannot be saved first still builds after "Build it", and says that Undo is off.
import {start} from './launch.mjs';import {open} from './page.mjs';import fs from 'node:fs';import path from 'node:path';
const kind=process.argv[3]||'desktop',sl=ms=>new Promise(r=>setTimeout(r,ms)),cur="orbitryTabs.find(orbitryTabs.active)";let good=0,bad=0;const ok=(x,w,i)=>{x?good++:bad++;console.log((x?'PASS ':'FAIL ')+w+(x?'':' '+JSON.stringify(i)?.slice(0,900)))};
if(kind==='slow')process.env.ORBITRY_TEAM_WAIT='1';
const t=await start({port:+process.argv[2]}),p=await open(t);let P=t.project;if(kind!=='slow'){P=path.join(t.home,'Desktop');fs.mkdirSync(P,{recursive:true})}
const gate="[...document.querySelectorAll('.cxGate button')].find(b=>/Build it|Go on/.test(b.textContent)&&b.getClientRects().length)",A="{id:'claude|claude-sonnet-5-6',kind:'model',provider:'claude',model:'claude-sonnet-5-6',label:'Sonnet 5.6'}";
async function run(extra){
  await p.eval("(()=>{orbitryTabs.newChat();const t="+cur+",A="+A+";orbitryTabs.setMembers(t,[A]);t.mode='team';t.cwd="+JSON.stringify(P)+";t.team={planner:A.id,builders:[A.id],auditor:A.id,fixes:0,approve:true,"+extra+"};orbitryTabs.persist(t);orbitryTabs.paint()})()");
  await p.click('.cxComposer textarea');await p.type('','ALLPASS make it');await sl(150);await p.key('Enter');await p.waitFor('!!'+gate,25000);await p.eval(gate+'.click()');await p.waitFor("!orbitryTabs.kit.runs.has(orbitryTabs.active)",30000);
  return p.eval("(t=>({stage:(t.team.flow?.on?t.flow:t.pipe)?.stage,built:t.msgs.filter(m=>m.role==='builder'&&!m.error).length,notes:t.msgs.filter(m=>m.who==='orbitry').map(m=>m.text||m.error)}))("+cur+")");
}
try{await p.waitFor("window.orbitryTabs&&orbitryTabs.active&&TOKEN");await sl(900);
  for(const fixes of ["fixes:0","fixes:'auto'"]){const v=await run(fixes);ok(v.stage==='done'&&v.built>0,kind+': the team builds after the plan is approved, '+fixes,v);const n=v.notes.filter(x=>/^Undo is off for this run/.test(x));ok(n.length===1&&(kind==='slow'?/took too long/:/Desktop or Downloads/).test(n[0]),kind+': it says once why there is no Undo',v.notes)}
  const v=await run("flow:{on:true,rounds:1,nodes:[{id:'n1',name:'One',who:A.id,text:'Say it',ask:true,x:0,y:0},{id:'n2',name:'Two',who:A.id,text:'Make it',edit:true,x:0,y:1}],links:[{a:'n1',b:'n2',when:'ok'}]}");ok(v.stage==='done'&&v.notes.filter(x=>/^Undo is off/.test(x)).length===1,kind+': your own flow goes on too',v);
  {const e=p.errors.filter(x=>!/409.*\/versions/.test(x));ok(!e.length,'no page errors',e)} // Versions says no to a folder this broad.
  ;await p.screenshot('shots/nosave-'+kind+'.png');
}catch(e){bad++;console.log('FAIL stopped',e.message,JSON.stringify(await p.eval(cur+".msgs.slice(-4).map(m=>[m.who,m.role,m.error,m.text])").catch(()=>'')).slice(0,900))}
await p.close();await t.stop();console.log(good+' passed, '+bad+' failed');process.exit()
