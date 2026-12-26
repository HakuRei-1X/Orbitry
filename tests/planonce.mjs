// Codex steps read as the command people know, an empty search is no failure, and a team asks about its plan only once.
import {start} from './launch.mjs';import {open} from './page.mjs';import {bare,noHits} from '../board/shellwords.mjs';import {extraSteps} from '../board/extras.mjs';
let good=0,bad=0;const ok=(x,w,i)=>{x?good++:bad++;console.log((x?'PASS ':'FAIL ')+w+(x?'':' '+JSON.stringify(i)?.slice(0,900)))},sl=ms=>new Promise(r=>setTimeout(r,ms)),cur="orbitryTabs.find(orbitryTabs.active)";
const PS='"C:\\\\WINDOWS\\\\System32\\\\WindowsPowerShell\\\\v1.0\\\\powershell.exe"',Q=`'"'"'`,is=(a,b)=>ok(bare(a)===b,'reads as: '+b.slice(0,60),bare(a));
is(PS+" -Command 'Get-ChildItem -Force'",'Get-ChildItem -Force');
is(PS+" -Command '$a="+Q+"x"+Q+"; echo $a'","$a='x'; echo $a");
is(PS+` -Command '$e = '"'Stop' foreach ("'$file in '"'a.js') {}"`,"$e = 'Stop' foreach ($file in 'a.js') {}");
is(PS+' -NoProfile -Command "node \\"C:\\\\a b\\\\x.mjs\\""','node "C:\\a b\\x.mjs"');
is('"C:\\Windows\\System32\\powershell.exe" -Command ls -la','ls -la');is("/bin/bash -lc 'rg -n hi'",'rg -n hi');is('git status --short','git status --short');is("echo 'open","echo 'open");
ok(noHits(PS+" -Command 'rg --files -g AGENTS.md'",1,'')&&noHits('cd a; git grep x',1,'\r\n'),'a search that finds nothing is no failure');
ok(!noHits('rg x',2,'')&&!noHits('rg x',1,'bad pattern')&&!noHits('node test.js',1,'')&&!noHits('cargo x',1,''),'real failures still count');
const st=(code,out)=>extraSteps('codex',{type:'item.completed',item:{id:'1',type:'command_execution',command:PS+" -Command 'rg x'",exit_code:code,aggregated_output:out,status:'failed'}});ok(st(1,'')[1].stepDone.ok&&!st(2,'')[1].stepDone.ok&&st(1,'')[0].step.text==='rg x','the same in a chat step',st(1,''));
const t=await start({port:+process.argv[2]}),p=await open(t);
try{await p.waitFor("window.orbitryTabs&&orbitryTabs.active&&TOKEN");await sl(900);
 const G="{id:'agent:claude',kind:'agent',provider:'claude',model:'claude',label:'Claude'}",go=async(x,text)=>{await p.eval("(()=>{orbitryTabs.newChat();const t="+cur+",G="+G+";orbitryTabs.setMembers(t,[G]);t.cwd="+JSON.stringify(t.project)+";"+x+";orbitryTabs.persist(t);orbitryTabs.paint()})()");await p.click('.cxComposer textarea');await p.type('',text);await sl(150);await p.key('Enter')};
 await go('','hello');await p.waitFor(cur+".msgs.length>1&&!orbitryTabs.kit.runs.has(orbitryTabs.active)",25000);const args=()=>t.calls().filter(c=>c.args?.join(' ').includes('orbitry-tools')).map(c=>c.args.join(' '));
 const a=args().at(-1);ok(a&&a.includes('mcp__orbitry__propose_plan')&&!a.includes('NOPLAN'),'a chat can still show a plan to approve',a);
 const n=args().length;await go("t.mode='team';t.team={planner:G.id,builders:[G.id],auditor:G.id,fixes:0,approve:true}",'ALLPASS make it');const gate="[...document.querySelectorAll('.cxGate button')].find(b=>b.textContent==='Build it'&&b.getClientRects().length)";await p.waitFor('!!'+gate,25000);
 await p.eval(gate+'.click()');await p.waitFor("!orbitryTabs.kit.runs.has(orbitryTabs.active)",40000);const l=args().slice(n);ok(l.length>=3&&l.every(a=>a.includes('ORBITRY_TOOLS_NOPLAN')&&/--disallowedTools.*propose_plan/.test(a)),'nobody in a team shows a second one',l.map(a=>a.slice(-900)));
 ok(t.calls().some(c=>/also when the user wants to see or approve the plan first/.test(c.prompt||'')),'the planner knows that Orbitry asks');ok(await p.eval(cur+".pipe?.stage")==='done','the team finishes after one yes',await p.eval(cur+".pipe?.stage"));
 await go("t.mode='team';t.team={planner:G.id,builders:[G.id],auditor:G.id,fixes:0,approve:true}",'ALLPASS FORGOTTASKS build it, show me the plan first');await p.waitFor('!!'+gate,25000);ok(true,'a plan that forgot its tasks still gets its button');await p.eval(gate+'.click()');await p.waitFor("!orbitryTabs.kit.runs.has(orbitryTabs.active)",40000);ok(await p.eval(cur+".pipe?.stage")==='done','and it is built');
 const pr=x=>p.eval('teamView.pretty('+JSON.stringify(x)+',true)');ok(await pr('Fine.\n```tasks\n[]\n```')==='Fine.'&&/\*\*One\*\*/.test(await pr('```tasks\n[{"title":"One","details":"d","files":[]}]\n```')),'an empty task list leaves no box, a real one shows',await pr('Fine.\n```tasks\n[]\n```'));
 ok(!p.errors.length,'no page errors',p.errors);
}catch(e){bad++;console.log('FAIL stopped',e.message,JSON.stringify(await p.eval(cur+".msgs.slice(-3).map(m=>[m.who,m.role,m.error,m.text])").catch(()=>'')).slice(0,600))}
await p.close();await t.stop();console.log(good+' passed, '+bad+' failed');process.exit()
