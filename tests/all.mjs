// node tests/all.mjs            every test, a few at a time
// node tests/all.mjs learn wk2  only these
// Each test runs its own throwaway Orbitry with pretend models: no real chats, no real accounts, no tokens.
import fs from 'node:fs';import path from 'node:path';import {spawn,spawnSync} from 'node:child_process';
const HERE=import.meta.dirname,OMP=fs.existsSync((process.env.LOCALAPPDATA||'')+'/omp/omp.exe');
for(const d of ['shots','runs'])fs.mkdirSync(path.join(HERE,d),{recursive:true});
// The pretend claude.exe and codex.exe only start fake.mjs. They are built here once.
for(const who of ['claude','codex']){const exe=path.join(HERE,'bin','fake-'+who+'.exe');if(!fs.existsSync(exe)){const r=spawnSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe',['/nologo','/out:'+exe,path.join(HERE,'bin','Fake.cs')],{encoding:'utf8'});if(r.status)throw Error(r.stdout||'Could not build the pretend '+who+'.')}}
const TESTS=['shell','planonce','nosave desktop','nosave slow','rename','pcname','audit','learn','update','mem2','mem3','day1','tidy1','newchat','ask','proj1','lab1','line','lineteam','keep chat','keep quick','keep stop','keep team','finish','fresh','flow2','tree tree','wk2 a','wk2 b','rescue a','rescue b','resume','proof','coach','places','codexlike','studio copies,rule,texts,speech','studio video,blender,pages,models','subs1 claude','subs1 model',
  ...(OMP?['permui','gobtn','kidsui','tools','cap1','wk1','harness ui','harness work','harness team','harness perms','harness loop','harness misc','harness trim','harness escape']:[])];
const want=process.argv.slice(2),list=TESTS.filter(t=>!want.length||want.includes(t.split(' ')[0]));let port=40000/* below the ports Windows gives to other programs */,i=0,bad=0,sum=0;if(!OMP)console.log('omp is not installed, so its tests are left out.');
const one=name=>new Promise(done=>{const [f,...rest]=name.split(' '),at=Date.now();let out='';port+=60;const p=spawn(process.execPath,[f+'.mjs',String(port),...rest],{cwd:HERE,windowsHide:true}),late=setTimeout(()=>{out+='\nFAIL it took over 3 minutes';spawnSync('taskkill',['/PID',String(p.pid),'/T','/F'],{windowsHide:true})},180000);
  for(const s of [p.stdout,p.stderr])s.on('data',d=>out+=d);p.on('close',c=>{clearTimeout(late);const r=/(\d+) passed, (\d+) failed/.exec(out),ok=r&&r[1]>0&&r[2]==='0';sum+=+(r?.[1]||0);if(!ok)bad++;console.log((ok?'ok    ':'FAILED ')+name+': '+(r?.[0]||'no result, code '+c)+', '+Math.round((Date.now()-at)/1000)+'s');if(!ok)for(const l of out.split('\n'))if(/^FAIL|^  - |TIMEOUT|Error:/.test(l))console.log('    '+l.slice(0,500));done()})});
await Promise.all(Array.from({length:6},async()=>{while(i<list.length)await one(list[i++])}));
console.log('\n'+sum+' checks, '+(bad?bad+' of '+list.length+' tests failed':'all '+list.length+' tests passed'));process.exit(bad?1:0);
