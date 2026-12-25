import {start} from './launch.mjs';import {open} from './page.mjs';import fs from 'node:fs';import path from 'node:path';const t=await start({port:+process.argv[2]});let n=0,bad=0;const ok=(v,l,x='')=>{v?n++:bad++;console.log((v?'PASS ':'FAIL ')+l+(v?'':' '+(JSON.stringify(x)||'').slice(0,1500)))},sl=ms=>new Promise(r=>setTimeout(r,ms)),cur="orbitryTabs.find(orbitryTabs.active)";const p=await open(t,{init:'window.orbitryQuiet=4000;window.orbitryLearnWait=6e6'});
const M=(k,x)=>({id:k+'|'+x,kind:'model',provider:k,model:x,label:x});const O=M('claude','claude-opus-5-6'),S=M('claude','claude-sonnet-5-6'),H=M('claude','claude-haiku-5-5'),A=M('codex','gpt-test-a'),B=M('codex','gpt-test-b');
const ill=o=>fs.writeFileSync(path.join(process.env.FS||t.state,'sick.json'),JSON.stringify(o));
const run=async(name,sick,team,list,steps)=>{ill(sick);for(const f of ['task1.txt','task2.txt'])fs.rmSync(path.join(t.project,f),{force:true});
 await p.eval(`(()=>{orbitryTabs.newChat();const t=${cur};orbitryTabs.setMembers(t,${JSON.stringify(list)});t.mode='team';t.tools='edit';t.team=${JSON.stringify({approve:false,fixes:0,...team,...(steps?{steps}:{})})};orbitryTabs.persist(t);orbitryTabs.paint()})()`);
 await p.click('.cxComposer textarea');await p.type('','make the files ALLPASS');await p.key('Enter');await sl(600);await p.waitFor("document.querySelector('.cxStop').hidden",45000).catch(()=>{});
 const r=await p.eval(`(()=>{const t=${cur};return {stage:t.pipe?.stage,tasks:t.pipe?.tasks?.map(x=>x.state+' '+x.who),msgs:t.msgs.map(m=>[m.label||m.who,m.role||'',m.error||'',(m.text||'').slice(0,160)])}})()`);ok(r.stage==='done'&&fs.existsSync(path.join(t.project,'task1.txt')),name,r);return r};
try{await p.waitFor("window.orbitryTabs&&orbitryTabs.active&&TOKEN");await sl(800);
 const team={planner:O.id,builders:[S.id],auditor:A.id},all=[O,S,A,B];const part=process.argv[3];
 if(part==='a'){
 let r=await run('planner loops: another one plans',{[O.model]:'loop'},team,all);ok(r.msgs.some(m=>/Handed over to gpt/.test(m[3])),'and you can see it',r);
 r=await run('worker out of usage: the other service builds',{[S.model]:'limit',[O.model]:''},team,all);ok(r.tasks.every(x=>/gpt/.test(x)),'not another model with the same empty allowance',r);
 r=await run('auditor keeps failing: somebody else checks',{[A.model]:'fail'},team,all);ok(!r.msgs.some(m=>m[0]===S.label&&m[1]==='auditor'),'not the one who built it',r);}
 else{
 let r=await run('worker goes silent: the next one takes over',{[S.model]:'mute'},{...team,builders:[S.id,B.id]},all);ok(r.msgs.some(m=>/No sign of life/.test(m[3])),'and it says so',r);
 r=await run('own role out of usage',{[B.model]:'limit'},team,all,[{id:'st1',name:'Writer',who:B.id,when:'plan',text:'Say how it should read.'}]);
 ill({[O.model]:'limit',[S.model]:'limit',[A.model]:'limit',[B.model]:'limit'});await p.click('.cxComposer textarea');await p.type('','again please');await p.key('Enter');await sl(600);await p.waitFor("document.querySelector('.cxStop').hidden",20000);const c=t.calls().length;await sl(1500);ok(t.calls().length===c&&c<40,'everybody empty: it stops, and does not go round and round',c);}
}catch(e){bad++;console.log('FAIL',e.message)}console.log('errors',JSON.stringify(p.errors.filter(x=>!/40[039]/.test(x))));console.log(n+' passed, '+bad+' failed');await p.close();await t.stop();process.exit()
