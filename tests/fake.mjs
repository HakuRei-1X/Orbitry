// Fake claude.exe / codex.exe. Behaviour is chosen by the prompt; see README.md.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import crypto from 'node:crypto';import readline from 'node:readline';import http from 'node:http';
const [who,...args]=process.argv.slice(2),cwd=process.cwd(),STATE=process.env.FAKE_STATE;
const parent=process.ppid;setInterval(()=>{try{process.kill(parent,0)}catch{process.exit(1)}},250).unref();
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),out=o=>process.stdout.write(JSON.stringify(o)+'\n');
const val=k=>{const i=args.indexOf(k);return i<0?'':args[i+1]};
const log=o=>fs.appendFileSync(path.join(STATE,'calls.jsonl'),JSON.stringify({t:Date.now(),who,args,cwd,env:{model:process.env.ANTHROPIC_MODEL||'',base:process.env.ANTHROPIC_BASE_URL||'',win:process.env.CLAUDE_CODE_AUTO_COMPACT_WINDOW||''},...o})+'\n');
const PLAN=[{title:'Create task1.txt',details:'Create task1.txt in the project folder with one line of text.',files:['task1.txt']},{title:'Create task2.txt',details:'Create task2.txt in the project folder with one line of text.',files:['task2.txt']}];
const fence=x=>'```tasks\n'+JSON.stringify(x,null,1)+'\n```';
function scene(prompt,canEdit){
  // Only the newest instruction counts, not roles quoted in the conversation above it.
  let role='',at=-1;for(const [r,rx] of [['planner',/You are the planner/g],['builder',/You are a builder/g],['auditor',/You are the auditor/g]])for(const m of prompt.matchAll(rx))if(m.index>at){at=m.index;role=r}
  let s=at>=0?prompt.slice(at):prompt.slice(Math.max(0,prompt.lastIndexOf('[Your turn]'),prompt.lastIndexOf('[Latest message from the user]')));
  if(!role)role=canEdit&&/\btask\b/i.test(s)?'builder':/VERDICT/.test(s)?'auditor':/```tasks/.test(s)?'planner':'';
  const flag=k=>new RegExp('\\b'+k+(role?'(?:_'+role.toUpperCase()+')?':'')+'\\b').test(s);
  return {role,s,flag};
}
function audit(s){if(/\bALWAYSFIX\b/.test(s))return fix();if(/\bALLPASS\b/.test(s))return pass();const f=path.join(STATE,'audits');let n=0;try{n=+fs.readFileSync(f,'utf8')}catch{}fs.writeFileSync(f,String(n+1));return n%2?pass():fix()}
const pass=()=>'VERDICT: PASS\n\nEverything matches the goal.',fix=()=>'VERDICT: FIX\n\ntask1.txt needs one more line.\n\n'+fence([{title:'Add a line to task1.txt',details:'Append one more line to task1.txt.',files:['task1.txt']}]);
// Runs one turn. t(text) streams text, tool(name,input,ok) reports a tool call.
async function turn(prompt,{canEdit,model,t,tool,askPermission}){
  const {role,s,flag}=scene(prompt,canEdit);
  if(flag('SLOW'))await sleep(5000);
  let ill='';try{ill=JSON.parse(fs.readFileSync(path.join(STATE,'sick.json'),'utf8'))[model]||''}catch{}
  if(ill==='limit')throw Error('You have hit your weekly limit, usage limit reached');if(ill==='loop')for(let i=0;i<9;i++)await tool('Read',{file_path:path.join(cwd,'readme.txt')},true);if(ill==='mute')await sleep(60000);if(ill==='fail')for(let i=0;i<14;i++)await tool('Glob',{pattern:'x'+i},false);
  if(flag('FAIL'))throw Error('Scripted error');
  let text;
  if(/You keep a small memory/.test(prompt)){const talk=prompt.split('[Conversation]')[1],f=[...talk.matchAll(/USER: .*?KEEP (\w+) ([^\n]+)/g)].map(m=>({text:m[2],about:m[1]})),rm=[...talk.matchAll(/USER: .*?DROP (\w+)/g)].map(m=>(prompt.match(new RegExp('^(\\w{4,6}) \\(\\w+\\) .*'+m[1],'m'))||[])[1]).filter(Boolean);text='Sure!\n'+JSON.stringify({add:f,remove:rm})}
  else if(/SHOWIT (\S+)/.test(s))text='Here it is.\n\nSHOW: '+s.match(/SHOWIT (\S+)/).pop();
  else if(/WROTE (\S+)/.test(s)){const n=[...s.matchAll(/WROTE (\S+)/g)].pop()[1];await tool('Write',{file_path:path.join(cwd,n),content:'x'},true);text='I built it.'}
  else if(/\bASK_PERMISSION\b/.test(s)&&askPermission)text='Permission '+(await askPermission()?'allowed':'denied')+'.';
  else if(/\bASK_USER\b/.test(s)&&toolsEnv())text='You answered: '+await askOrbitry();
  else if(/MAKEPAGE/.test(s)&&role==='builder'){const f=path.join(cwd,'index.html');fs.writeFileSync(f,'<meta name=viewport content="width=device-width"><h1>Team '+Date.now()+'</h1><button onclick="nope.go()">Press</button>');await tool('Write',{file_path:f,content:'x'},true);text='I built it.'}
  else if(role==='planner'){await tool('Glob',{pattern:'**/*'},true);text=/\bFORGOTTASKS\b/.test(s)&&!s.includes('[It has no tasks block')?'My plan: make one file. Do you approve it?':/\bNOTASKS\b/.test(s)?'No code changes are needed.':'Here is the plan.\n\n'+fence(PLAN)}
  else if(role==='auditor'){await tool('Read',{file_path:path.join(cwd,'task1.txt')},fs.existsSync(path.join(cwd,'task1.txt')));text=audit(s)}
  else if(role==='builder'){
    // The task names its file; prefer a "Task" section over the overall goal above it.
    const names=[...s.matchAll(/\b(task\d+\.txt)\b/g)].map(m=>m[1]),name=(s.match(/\btask\b[^\n]*?\b(task\d+\.txt)\b/i)||[])[1]||names[0]||'built.txt',file=path.join(cwd,name);
    if(!canEdit)text='I have no edit tools.';
    else if(/\bLAZY\b/.test(prompt)&&!/Your last try changed no files/.test(prompt))text='Done, I created it.';
    else if(fs.existsSync(file)){const old=fs.readFileSync(file,'utf8');await tool('Read',{file_path:file},true);fs.appendFileSync(file,'another line\n');await tool('Edit',{file_path:file,old_string:old.split('\n')[0],new_string:old.split('\n')[0]+'\nanother line'},true);text='Edited '+name+'.'}
    else{await tool('Glob',{pattern:'*.txt'},true);fs.writeFileSync(file,'line one\nline two\n');await tool('Write',{file_path:file,content:'line one\nline two'},true);text='Created '+name+'.'}
  }else text=(model||who)+' says: '+s.replace(/^\[(?:Your turn|Latest message from the user)\]\s*/,'').trim().split('\n').filter(Boolean).pop()?.slice(0,300);
  for(const w of text.match(/[\s\S]{1,24}/g)||[]){await t(w);await sleep(12)}
  return text;
}
function toolsEnv(){try{return JSON.parse(val('--mcp-config')).mcpServers.orbitry.env}catch{return codexTools}}
let codexTools=null;
function askOrbitry(){const e=toolsEnv(),data=JSON.stringify({agent:e.ORBITRY_TOOLS_AGENT,tool:'ask_user',args:{questions:[{question:'Which color?',options:[{label:'Red'},{label:'Blue'}]}]}});
  return new Promise((ok,no)=>{const r=http.request(e.ORBITRY_TOOLS_URL,{method:'POST',headers:{'content-type':'application/json','x-tools-key':e.ORBITRY_TOOLS_KEY}},res=>{let x='';res.on('data',d=>x+=d);res.on('end',()=>{try{const j=JSON.parse(x);ok(j.text||j.error)}catch{ok(x)}})});r.on('error',no);r.end(data)})}
const append=(f,o)=>{fs.mkdirSync(path.dirname(f),{recursive:true});fs.appendFileSync(f,JSON.stringify({timestamp:new Date().toISOString(),...o})+'\n')};

{const q=args.join(' ');if(q==='login status'||q==='auth status'){const yes=!fs.existsSync(path.join(STATE,'signedout-'+who));if(who==='claude')console.log(JSON.stringify({loggedIn:yes,email:'secret@example.com'}));else console.error(yes?'Logged in using ChatGPT':'Not logged in');process.exit(yes?0:1)}}
if(args.includes('--version')){console.log((who==='claude'?'2.1.999':'0.0.0')+' (fake '+who+')');process.exit(0)}
const subStops=new Map();let cuts=false;const hooks=new Map();
if(who==='claude'){
  const host=val('--input-format')==='stream-json',model=val('--model')||'claude-default',id=val('--resume')||crypto.randomUUID();
  const tools=val('--tools'),deny=args.slice(args.indexOf('--disallowedTools')+1),denied=args.includes('--disallowedTools')&&deny.includes('Edit');
  const canEdit=host?!denied:/\b(Edit|Write)\b/.test(tools);
  const waits=new Map();let n=0,pics=0;
  const file=path.join(os.homedir(),'.claude','projects',cwd.replace(/[^A-Za-z0-9]/g,'-'),id+'.jsonl'),keep=host&&!args.includes('--no-session-persistence');
  async function run(prompt){
    log({prompt,host,session:id,images:pics});if(host)out({type:'system',subtype:'init',session_id:id,model});if(/\bBIGOUT\b/.test(prompt.slice(-300))&&cuts){const id='h'+Math.random();const got=new Promise(r=>hooks.set(id,r)),big=Array.from({length:500},(_,i)=>'line '+i+' plain build output here').join('\n')+'\nERROR kiwi\n';out({type:'control_request',request_id:id,request:{subtype:'hook_callback',callback_id:'trim',input:{tool_name:'Bash',tool_input:{command:'npm test'},transcript_path:path.join(os.homedir(),'.claude','projects','x','y.jsonl'),tool_response:{stdout:big,stderr:'',interrupted:false,isImage:false}}}});log({hook:await got})}if(/\bBIGJOB\b/.test(prompt.slice(-300)))for(const [a,b] of [[104000,7000],[99000,6500]]){out({type:'system',subtype:'status',status:'compacting'});await sleep(500);out({type:'system',subtype:'compact_boundary',compact_metadata:{trigger:'auto',pre_tokens:a,post_tokens:b}})}
    if(keep)append(file,{type:'user',cwd,sessionId:id,message:{role:'user',content:prompt}});
    let mid='msg_'+crypto.randomUUID(),open=false,k=0;const ev=event=>out({type:'stream_event',event});
    const start=()=>{if(!open){ev({type:'message_start',message:{id:mid}});ev({type:'content_block_start',index:0,content_block:{type:'text',text:''}});open=true}};
    if(args.includes('--thinking-display')&&/PONDER/.test(prompt)){ev({type:'content_block_start',index:0,content_block:{type:'thinking',thinking:''}});for(const w of ['Weighing ','the options.']){ev({type:'content_block_delta',index:0,delta:{type:'thinking_delta',thinking:w}});await sleep(500)}ev({type:'content_block_stop',index:0})}
    if(host&&/SPAWNSUBS/.test(prompt)){await Promise.all(['Read the files','Look at the tests'].map(async(d,q)=>{const pid='toolu_sub'+q,by={parent_tool_use_id:pid},say=(type,content)=>out({type,message:{id:'x'+q,content},...by});
      out({type:'assistant',message:{id:'a'+q,content:[{type:'tool_use',id:pid,name:'Agent',input:{description:d,prompt:'Please '+d.toLowerCase()+' carefully.'}}]}});out({type:'system',subtype:'task_started',task_id:'t'+q,tool_use_id:pid,is_backgrounded:false,task_type:'local_agent'});
      say('assistant',[{type:'text',text:'I start with **'+d+'**.'}]);say('assistant',[{type:'tool_use',id:'in'+q,name:'Read',input:{file_path:'a'+q+'.txt'}}]);await sleep(150);say('user',[{type:'tool_result',tool_use_id:'in'+q,content:'x'}]);
      const long=q?9000:2500;let gone=false;subStops.set('t'+q,()=>gone=true);for(let z=0;z<long&&!gone;z+=50)await sleep(50);
      if(!gone)say('assistant',[{type:'text',text:'SECRETREPORT '+q}]);out({type:'system',subtype:'task_notification',task_id:'t'+q,tool_use_id:pid,status:gone?'stopped':'completed',summary:gone?d:'SECRETREPORT '+q});out({type:'user',message:{content:[{type:'tool_result',tool_use_id:pid,content:gone?'[Request interrupted by user]':'ok',is_error:gone}]}})}))}
    try{
      const text=await turn(prompt,{canEdit,model:process.env.ANTHROPIC_MODEL||model,
        t:async w=>{start();ev({type:'content_block_delta',index:0,delta:{type:'text_delta',text:w}})},
        tool:async(name,input,ok)=>{const tid='toolu_'+(++k)+'_'+mid.slice(4,10);out({type:'assistant',message:{id:mid+'t'+k,content:[{type:'tool_use',id:tid,name,input}]}});await sleep(120);out({type:'user',message:{content:[{type:'tool_result',tool_use_id:tid,content:ok?'ok':'File not found',is_error:!ok}]}})},
        askPermission:host?()=>new Promise(r=>{const rid='req'+(++n);waits.set(rid,r);out({type:'control_request',request_id:rid,request:{subtype:'can_use_tool',tool_name:'Bash',input:{command:'npm run fake-build'},description:'Run the fake build'}})}):null});
      if(open)ev({type:'content_block_stop',index:0});
      out({type:'assistant',message:{id:mid,content:[{type:'text',text}],usage:{input_tokens:10,output_tokens:5}}});
      if(keep)append(file,{type:'assistant',cwd,sessionId:id,message:{role:'assistant',content:[{type:'text',text}]}});
      out({type:'result',subtype:'success',is_error:false,result:text,session_id:id,usage:{input_tokens:10,output_tokens:5}});
    }catch(e){out({type:'result',subtype:'error',is_error:true,result:e.message,session_id:id});process.exitCode=1}
  }
  if(host){
    let busy=false;const rl=readline.createInterface({input:process.stdin});
    rl.on('line',async l=>{let m;try{m=JSON.parse(l)}catch{return}
      if(m.type==='control_request'&&m.request?.subtype==='stop_task'){subStops.get(m.request.task_id)?.();return out({type:'control_response',response:{subtype:'success',request_id:m.request_id,response:{}}})}
      if(m.type==='control_request'&&m.request?.subtype==='initialize'){cuts=!!m.request.hooks?.PostToolUse;return}
      if(m.type==='control_response'){const r=m.response;if(hooks.has(r.request_id)){hooks.get(r.request_id)(r.response);hooks.delete(r.request_id);return}waits.get(r.request_id)?.(r.response?.behavior==='allow');waits.delete(r.request_id);return}
      if(m.type!=='user'||busy)return;busy=true;const c=m.message.content;pics=typeof c==='string'?0:c.filter(x=>x.type==='image').length;await run(typeof c==='string'?c:c.filter(x=>x.type==='text').map(x=>x.text).join('\n'));});
    rl.on('close',()=>setTimeout(()=>process.exit(),20));
  }else{let s='';for await(const d of process.stdin)s+=d;
    if(val('--output-format')==='text'){log({prompt:s});process.stdout.write('Helper answer.')}else await run(s);process.exit()}
}else if(args[0]==='exec'){
  let prompt='';for await(const d of process.stdin)prompt+=d;log({prompt});
  const canEdit=val('--sandbox')==='workspace-write'||args.some(a=>/sandbox_mode=.?workspace-write/.test(a)),model=val('-m')||'codex-default';let k=0;
  out({type:'thread.started',thread_id:args[1]==='resume'?args.at(-2):crypto.randomUUID()});out({type:'turn.started'});
  // The way the real Codex answers: a note, a wrapped command, then a short answer.
  if(prompt.split('[Latest message from the user]').pop().includes('LIKE CODEX')){const f=/file (\w+\.txt)/.exec(prompt.split('[Latest message from the user]').pop())?.[1]||'like.txt',cmd='"C:\\\\WINDOWS\\\\powershell.exe" -Command "npm test; Set-Content -LiteralPath \''+f+'\' -Value \'hi\'"',c={id:'c1',type:'command_execution',command:cmd};
    out({type:'item.completed',item:{id:'n1',type:'agent_message',text:'First I will write the file in the project folder.'}});out({type:'item.started',item:{...c,status:'in_progress'}});fs.writeFileSync(f,'hi');await sleep(150);out({type:'item.completed',item:{...c,status:'completed'}});out({type:'item.completed',item:{id:'n2',type:'agent_message',text:'done'}});const r=args.includes('resume')?2:1;out({type:'turn.completed',usage:{input_tokens:1000*r,cached_input_tokens:600*r,output_tokens:50*r}});process.exit()}
  try{let acc='';const text=await turn(prompt,{canEdit,model,t:async w=>{acc+=w;out({type:'item.updated',item:{id:'m1',type:'agent_message',text:acc}})},
    tool:async(name,input,ok)=>{const id='i'+(++k),edit=/Edit|Write/.test(name),item=edit?{id,type:'file_change',changes:[{path:input.file_path,kind:'update'}]}:{id,type:'command_execution',command:name+' '+(input.file_path||input.pattern)};
      out({type:'item.started',item:{...item,status:'in_progress'}});await sleep(120);out({type:'item.completed',item:{...item,status:ok?'completed':'failed'}})}});
    out({type:'item.completed',item:{id:'m1',type:'agent_message',text}});out({type:'turn.completed',usage:{input_tokens:10,output_tokens:5}});
    if(val('--output-last-message'))fs.writeFileSync(val('--output-last-message'),text);
  }catch(e){out({type:'turn.failed',error:{message:e.message}});process.exitCode=1}
  setTimeout(()=>process.exit(),20);
}else if(args[0]==='app-server'){
  let id='',opts={},eph=false,file='';const waits=new Map();let rid=9000;
  const rl=readline.createInterface({input:process.stdin}),note=(method,params)=>out({method,params});
  const fileFor=()=>{const d=new Date(),p=x=>String(x).padStart(2,'0');const root=path.join(os.homedir(),'.codex','sessions');
    try{for(const f of fs.readdirSync(root,{recursive:true}))if(String(f).endsWith(id+'.jsonl'))return path.join(root,String(f))}catch{}
    return path.join(root,String(d.getFullYear()),p(d.getMonth()+1),p(d.getDate()),'rollout-'+Date.now()+'-'+id+'.jsonl')};
  rl.on('line',async l=>{let m;try{m=JSON.parse(l)}catch{return}const x=m.params||{},ok=result=>out({id:m.id,result});
    if(!m.method){waits.get(m.id)?.(m.result?.decision==='accept');return}
    if(m.method==='initialize')return ok({});
    if(m.method==='thread/start'||m.method==='thread/resume'){opts=x;id=x.threadId||crypto.randomUUID();eph=!!x.ephemeral;file=fileFor();codexTools=x.config?.mcp_servers?.orbitry?.env||null;
      if(!eph&&!fs.existsSync(file))append(file,{type:'session_meta',payload:{id,cwd:x.cwd,source:'app'}});return ok({thread:{id},model:x.model||'codex-default'})}
    if(m.method==='turn/steer')return ok({});if(m.method==='turn/interrupt'){subStops.get(x.threadId+x.turnId)?.();return ok({})}
    if(m.method!=='turn/start')return m.id!=null&&ok({});
    const prompt=x.input.filter(i=>i.type==='text').map(i=>i.text).join('\n'),turnId='turn_'+Date.now();
    log({prompt,session:id,opts});ok({turn:{id:turnId}});note('turn/started',{turn:{id:turnId}});
    const rec=(role,text)=>{if(!eph)append(file,{type:'response_item',payload:{type:'message',role,content:[{type:role==='user'?'input_text':'output_text',text}]}})};rec('user',prompt);
    if(x.summary==='auto'&&/PONDER/.test(prompt)){note('item/reasoning/summaryPartAdded',{itemId:'r1'});for(const w of ['Codex ','weighs it.']){note('item/reasoning/summaryTextDelta',{itemId:'r1',delta:w});await sleep(500)}}
    if(/SPAWNSUBS/.test(prompt)){await Promise.all(['kid-a','kid-b'].map(async(c,q)=>{const n=(method,p)=>note(method,{threadId:c,...p});note('item/completed',{threadId:id,item:{type:'collabAgentToolCall',id:'s'+q,tool:'spawnAgent',status:'completed',receiverThreadIds:[c],prompt:'Codex job '+q,agentsStates:{}}});n('turn/started',{turn:{id:'kt'+q}});n('item/agentMessage/delta',{turnId:'kt'+q,itemId:'km',delta:'LEAK'});n('item/completed',{turnId:'kt'+q,item:{type:'agentMessage',id:'km',text:'Kid says hi '+q}});n('item/completed',{turnId:'kt'+q,item:{type:'commandExecution',id:'kc'+q,command:'dir',status:'completed',exitCode:0}});let gone=false;subStops.set(c+'kt'+q,()=>gone=true);for(let z=0;z<(q?9000:2000)&&!gone;z+=50)await sleep(50);n('turn/completed',{turn:{id:'kt'+q,status:gone?'interrupted':'completed'}})}))}
    let k=0;try{const text=await turn(prompt,{canEdit:opts.sandbox!=='read-only',model:opts.model||'codex-default',t:async w=>note('item/agentMessage/delta',{itemId:'m1',delta:w}),
      tool:async(name,input,good)=>{const iid='c'+(++k),edit=/Edit|Write/.test(name),item=edit?{id:iid,type:'fileChange',changes:[{path:input.file_path,kind:{type:'update'},diff:'+line'}]}:{id:iid,type:'commandExecution',command:name+' '+(input.file_path||input.pattern)};
        note('item/started',{item:{...item,status:'inProgress'}});await sleep(120);note('item/completed',{item:{...item,status:good?'completed':'failed',exitCode:edit?undefined:good?0:1}})},
      askPermission:()=>new Promise(r=>{const q=++rid;waits.set(q,r);out({id:q,method:'item/commandExecution/requestApproval',params:{itemId:'x',cwd,command:'npm run fake-build',reason:'Run the fake build'}})})});
      note('item/completed',{item:{id:'m1',type:'agentMessage',text}});rec('assistant',text);note('turn/completed',{turn:{id:turnId,status:'completed'}});
    }catch(e){note('turn/completed',{turn:{id:turnId,status:'failed',error:{message:e.message}}})}
  });
  rl.on('close',()=>setTimeout(()=>process.exit(),20));
}else{log({prompt:''});process.exit(0)}
