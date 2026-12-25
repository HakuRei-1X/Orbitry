import {start} from './launch.mjs';import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import {spawnSync} from 'node:child_process';
const HERE=path.dirname(new URL(import.meta.url).pathname.slice(1));process.on('uncaughtException',e=>console.log('note',e.message));let steps=[],asked=[];
const llm=http.createServer((q,s)=>{let b='';q.on('data',d=>b+=d);q.on('end',()=>{if(q.url.endsWith('/models')){s.setHeader('content-type','application/json');return s.end('{"data":[{"id":"m1","context_length":64000}]}')}const j=JSON.parse(b);asked.push(j);const x=steps.shift()||{text:'Done.'},w=o=>s.write('data: '+JSON.stringify(o)+'\n\n');s.writeHead(200,{'content-type':'text/event-stream'});
 if(x.tool)w({id:'1',choices:[{index:0,delta:{tool_calls:[{index:0,id:'c'+Math.random().toString(36).slice(2),type:'function',function:{name:x.tool,arguments:JSON.stringify(x.args)}}]}}]});else w({id:'1',choices:[{index:0,delta:{content:x.text}}]});w({id:'1',choices:[{index:0,delta:{},finish_reason:x.tool?'tool_calls':'stop'}],usage:{prompt_tokens:10,completion_tokens:9,total_tokens:19}});s.end('data: [DONE]\n\n')})}).listen(0,'127.0.0.1');await new Promise(r=>llm.once('listening',r));
const t=await start({port:+process.argv[2],tools:{omp:(process.env.LOCALAPPDATA+'/omp/omp.exe')}}),P=t.project,sl=ms=>new Promise(r=>setTimeout(r,ms));let n=0,bad=0;const ok=(v,l,x='')=>{v?n++:bad++;console.log((v?'PASS ':'FAIL ')+l+(v?'':' '+(JSON.stringify(x)||'').slice(0,900)))};
const git=(d,...a)=>spawnSync('git',['-c','user.name=T','-c','user.email=t@localhost',...a],{cwd:d,encoding:'utf8'}).stdout?.trim();
// events
const ev=[],c=new AbortController();fetch(t.base+'/events',{headers:t.headers,signal:c.signal}).then(async r=>{const rd=r.body.pipeThrough(new TextDecoderStream()).getReader();let b='';for(;;){const x=await rd.read();if(x.done)break;b+=x.value;let i;while((i=b.indexOf('\n\n'))>=0){try{const o=JSON.parse(b.slice(0,i).replace(/^data:\s*/,''));if(o.t==='shell')ev.push(o)}catch{}b=b.slice(i+2)}}}).catch(()=>{});
try{
 const sh=await t.post('/shell',{action:'open',cwd:P});ok(sh.id&&sh.cwd===P,'terminal opens',sh);
 const run=async(text,ms=20000)=>{const at=ev.length;await t.post('/shell',{action:'run',id:sh.id,text});await t.wait(()=>ev.slice(at).some(e=>e.done),ms,text);const l=ev.slice(at);return {text:l.flatMap(e=>e.out||[]).map(x=>x[0]).join(''),end:l.find(e=>e.done)}};
 let r=await run('$a=5; echo "hi é $a"');ok(/hi é 5/.test(r.text)&&r.end.code===0&&!/\x01/.test(r.text),'a command',r);
 r=await run('echo "again $a"');ok(/again 5/.test(r.text),'variables stay',r);
 r=await run('mkdir sub | Out-Null\ncd sub\nGet-Location');ok(r.end.cwd===path.join(P,'sub'),'several lines, and the folder is kept',r);
 r=await run('node -e "console.log(1);process.exit(3)"');ok(r.end.code===3&&/1/.test(r.text),'exit code',r);r=await run('Get-Item nope.txt');ok(r.end.code===1&&/nope/.test(r.text),'errors are shown',r);r=await run('throw "boom"');ok(/boom/.test(r.text)&&r.end.code===1,'thrown errors too',r);r=await run('Get-ChildItem .. | Select-Object Name,Length');ok(/readme\.txt/.test(r.text),'tables',r);
 {const at=ev.length;await t.post('/shell',{action:'run',id:sh.id,text:'node -e "process.stdin.once(\'data\',d=>{console.log(\'got \'+d);process.exit()})"'});await sl(900);await t.post('/shell',{action:'run',id:sh.id,text:'hello'});await t.wait(()=>ev.slice(at).some(e=>e.done),9000,'typed').catch(()=>{});const s=ev.slice(at).flatMap(e=>e.out||[]).map(x=>x[0]).join('');ok(/got hello/.test(s),'typing into a running program',s)}
 {const at=ev.length;await t.post('/shell',{action:'run',id:sh.id,text:'node -e "setInterval(()=>console.log(1),50)"'});await sl(900);await t.post('/shell',{action:'stop',id:sh.id});await sl(300);const k=ev.length;await sl(500);ok(ev.slice(at).some(e=>e.stopped)&&ev.length===k,'stop ends it');r=await run('Get-Location');ok(r.end.cwd===path.join(P,'sub'),'and it goes on in the same folder',r)}
 await t.post('/shell',{action:'close',id:sh.id});
 // copies
 const w=(kind,action,x={})=>t.post('/work',{kind,action,cwd:P,...x});ok(/no versions/.test((await w('trees','list')).error),'copies need versions');
 git(P,'init','-q','-b','main');git(P,'add','.');git(P,'commit','-qm','one');fs.writeFileSync(path.join(P,'readme.txt'),'Changed\n');fs.writeFileSync(path.join(P,'loose.txt'),'loose');
 let a=await w('trees','add',{name:'Try Dark Mode'});ok(a.ok&&fs.readFileSync(path.join(a.cwd,'readme.txt'),'utf8').trim()==='Changed'&&fs.existsSync(path.join(a.cwd,'loose.txt')),'a copy with the unsaved work',a);
 ok(git(P,'status','--porcelain').includes('readme.txt')&&!git(P,'stash','list'),'the first folder is as it was');
 git(P,'add','.');git(P,'commit','-qm','two');fs.writeFileSync(path.join(a.cwd,'new.txt'),'x');fs.writeFileSync(path.join(a.cwd,'.env'),'KEY=1');
 let l=await w('trees','list');ok(l.list.length===1&&l.list[0].dirty>=1&&l.list[0].name==='try-dark-mode','it is listed',l);r=await w('trees','remove',{dir:a.cwd});ok(r.ask&&fs.existsSync(a.cwd),'removing asks when work would be lost',r);
 r=await w('trees','back',{dir:a.cwd});ok(r.ok&&fs.existsSync(path.join(P,'new.txt'))&&!fs.existsSync(path.join(P,'.env'))&&r.left?.[0]==='.env','its work comes back, secrets stay out',r);
 fs.writeFileSync(path.join(P,'readme.txt'),'A\n');git(P,'commit','-qam','a');fs.writeFileSync(path.join(a.cwd,'readme.txt'),'B\n');r=await w('trees','back',{dir:a.cwd});ok(/same lines in readme/.test(r.error)&&fs.readFileSync(path.join(P,'readme.txt'),'utf8').trim()==='A'&&!git(P,'status','--porcelain'),'a clash changes nothing',[r,git(P,'status','--porcelain')]);
 r=await w('trees','remove',{dir:P});ok(r.error&&fs.existsSync(P),'only copies can be removed',r);r=await w('trees','remove',{dir:a.cwd,sure:true});ok(r.ok&&!fs.existsSync(a.cwd)&&!git(P,'branch').includes('orbitry/'),'removed',r);
 // rules
 r=await w('rules','list');ok(r.list.length===4&&r.list.every(x=>x.file.startsWith(P)||x.file.startsWith(t.home)),'instruction files',r);r=await w('rules','save',{id:'agents',text:'Use tabs\n',at:0});ok(r.ok&&fs.readFileSync(path.join(P,'AGENTS.md'),'utf8')==='Use tabs\n','saved',r);ok((await w('rules','save',{id:'agents',text:'x',at:0})).changed,'never over a newer one');ok((await w('rules','save',{id:'../x',text:'x'})).error,'no other file');
 ok((await w('prs','status')).remote===false,'no GitHub yet is said plainly');
 // connectors
 const C=(action,x={})=>t.post('/connectors',{action,...x});r=await C('save',{name:'My Words',where:'node "'+path.join(HERE,'mcpfake.cjs')+'"',keys:{WORD:'banana42'}});ok(r.ok&&r.item.tools[0].name==='say_word'&&r.item.keys[0]==='WORD','a connector is added and tried',r);
 const f=fs.readFileSync(path.join(t.root,'board','connectors.json'),'utf8');ok(!f.includes('banana42')&&!JSON.stringify(await C('list')).includes('banana42'),'its key is not readable');ok(/https/.test((await C('save',{name:'x',where:'http://example.com/mcp'})).error),'only https outside this PC');ok((await C('save',{name:'nope',where:'no-such-program-x'})).error,'a broken one is not saved');
 // a model with extra folder + connector
 r=await t.post('/connect',{action:'saveCustom',name:'T',base:'http://127.0.0.1:'+llm.address().port+'/v1',key:'sk-test-key-123456'});const id=r.id||r.provider?.id||'custom1';
 const other=fs.mkdtempSync(path.join(path.dirname(P),'orbitry-test-other-'));fs.writeFileSync(path.join(other,'n.txt'),'other file');
 const go=async(s,x={})=>{steps=[...s,{text:'Done.'}];asked=[];const r=await t.sse('/harness',{provider:'cloud',model:id+':m1',mode:'edit',cwd:P,text:'go',chat:'k',folders:[{path:other}],...x});return {ev:r.events,r,last:JSON.stringify(asked.at(-1)?.messages?.slice(-3))}};
 let g=await go([{tool:'read',args:{path:path.join(other,'n.txt')}}]);ok(/other file/.test(g.last),'a model reads an extra folder',g);
 g=await go([{tool:'write',args:{path:path.join(other,'n.txt'),content:'bad'}}]);ok(fs.readFileSync(path.join(other,'n.txt'),'utf8')==='other file','but cannot change it',g.last);g=await go([{tool:'write',args:{path:path.join(other,'n.txt'),content:'good'}}],{folders:[{path:other,edit:true}]});ok(fs.readFileSync(path.join(other,'n.txt'),'utf8').trim()==='good','unless you allow that',g.last);
 g=await go([{text:'x'}]);const tools=(asked[0]?.tools||[]).map(x=>x.function?.name||x.name);console.log('tools',tools.join(' '));const name=tools.find(x=>/say_word/.test(x));ok(name,'a model sees the connector',tools);
 if(name){
  // answer the question as it comes
  steps=[{tool:name,args:{loud:true}},{text:'Done.'}];const res=await t.raw('/harness',{provider:'cloud',model:id+':m1',mode:'edit',cwd:P,text:'go',chat:'k3'}),rd=res.body.pipeThrough(new TextDecoderStream()).getReader();let b='',run='',seen=null;for(;;){const x=await rd.read();if(x.done)break;b+=x.value;for(const l of b.split('\n\n').slice(0,-1)){const o=JSON.parse(l.replace(/^data:\s*/,''));if(o.run)run=o.run;if(o.ask&&!seen){seen=o.ask;await t.post('/harness',{action:'answer',run,id:o.ask.id,say:'once'})}}b=b.slice(b.lastIndexOf('\n\n')+2)}
  ok(seen?.kind==='tool','its call is asked for',seen);ok(/banana42/.test(JSON.stringify(asked.at(-1)?.messages)),'and the answer reaches the model',JSON.stringify(asked.at(-1)?.messages?.slice(-2)).slice(-900))}
 fs.rmSync(other,{recursive:true,force:true});
}catch(e){ok(false,'stopped',e.stack)}
c.abort();llm.close();llm.closeAllConnections?.();await t.stop();fs.rmSync(P+' copies',{recursive:true,force:true});console.log(n+' passed, '+bad+' failed');process.exit()
