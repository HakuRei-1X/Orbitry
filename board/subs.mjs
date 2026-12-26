import {bare,noHits} from './shellwords.mjs';
// What subagents do, from any program that reports it: who asked, what for, every message and step, and how it ended.
// One view per subagent: {id,from,target,name,prompt,state,start,end,log:[{say}|{id,tool,text,ok}],result,can}
const one=(s,n)=>String(s??'').replace(/\s+/g,' ').trim().slice(0,n);
const MOST=120;
// show(view) sends a changed one to the screen. Many quick changes go out together.
export function createSubs(from,show){
  const all=new Map(),late=new Map();
  const put=(v,now)=>{if(now){clearTimeout(late.get(v.id));late.delete(v.id);return show(v)}if(!late.has(v.id))late.set(v.id,setTimeout(()=>{late.delete(v.id);show(v)},200))};
  const open=(id,o={})=>{
    let v=all.get(id);const fresh=!v;
    if(fresh)all.set(id,v={id:'sub-'+id,from,target:from,native:true,name:'',prompt:'',state:'running',start:Date.now(),log:[],can:false});
    if(o.name)v.name=one(o.name,80);if(o.prompt)v.prompt=String(o.prompt).slice(0,4000);if(o.can)v.can=true;
    put(v,fresh);return v;
  };
  const add=(v,x)=>{v.log.push(x);if(v.log.length>MOST)v.log.splice(1,v.log.length-MOST);put(v)};
  return {
    open,has:id=>all.has(id),running:()=>[...all.values()].filter(v=>v.state==='running'),
    say(id,text,key=''){text=String(text||'').trim();const v=open(id);if(!text)return;const old=key&&v.log.find(x=>x.key===key);if(old){old.say=text.slice(0,8000);put(v)}else add(v,{say:text.slice(0,8000),...(key?{key}:{})})},
    step(id,s){const v=open(id),old=v.log.find(x=>x.id===s.id);if(old){Object.assign(old,s);put(v)}else add(v,{id:s.id,tool:one(s.tool,30),text:one(s.text,200),...(s.ok===undefined?{}:{ok:s.ok})})},
    end(id,state,result=''){const v=all.get(id);if(!v||v.state!=='running')return;
      v.state=state;v.end=Date.now();v.can=false;for(const x of v.log)if(x.tool&&x.ok===undefined)x.ok=state==='done';
      v.result=String(result||v.log.findLast(x=>x.say)?.say||'').slice(0,8000);put(v,true)},
    endAll(state){for(const [id,v] of all)if(v.state==='running')this.end(id,state)}
  };
}
const STATES={completed:'done',stopped:'stopped',killed:'stopped',failed:'failed'};
// Claude Code: a subagent's own messages carry the id of the tool call that started it. tasks: that id -> the id to stop it with.
export function claudeSubs(subs,tasks,o){
  const parent=o.parent_tool_use_id||'',parts=Array.isArray(o.message?.content)?o.message.content:[];
  if(o.type==='assistant')for(const c of parts){
    if(c.type==='tool_use'&&/^(Task|Agent)$/.test(c.name))subs.open(String(c.id),{name:c.input?.description||c.input?.subagent_type,prompt:c.input?.prompt||c.input?.description});
    if(!parent)continue;
    if(c.type==='text')subs.say(parent,c.text);
    else if(c.type==='tool_use'){const i=c.input||{};subs.step(parent,{id:String(c.id),tool:c.name,text:i.file_path||i.command||i.pattern||i.description||i.url||i.query||i.path||''})}
  }
  if(o.type==='user')for(const c of parts)if(c.type==='tool_result'){
    if(parent)subs.step(parent,{id:String(c.tool_use_id),ok:!c.is_error});
    else if(subs.has(c.tool_use_id)&&!tasks.get(c.tool_use_id)?.later){
      const text=Array.isArray(c.content)?c.content.map(x=>x.text||'').join(''):String(c.content||'');
      // One in the background goes on after this answer. Its end is told separately.
      if(!/^Async agent launched/i.test(text))subs.end(c.tool_use_id,c.is_error?'failed':'done',c.is_error?text.slice(0,700):'');
    }
  }
  if(o.type!=='system'||!o.tool_use_id||!subs.has(o.tool_use_id))return;
  if(o.subtype==='task_started'){tasks.set(o.tool_use_id,{id:String(o.task_id),later:!!o.is_backgrounded});subs.open(o.tool_use_id,{can:true})}
  if(o.subtype==='task_notification')subs.end(o.tool_use_id,STATES[o.status]||'done',o.status==='completed'?o.summary:'');
}
// Codex: every subagent is a thread of its own. child: the thread this came from, '' for the main one.
export function codexSubs(subs,turns,method,x,child=''){
  const i=x.item||{},done=method==='item/completed';
  if(method==='thread/started'){const s=x.thread?.source?.subAgent?.thread_spawn;if(s)subs.open(x.thread.id,{name:s.agent_nickname||s.agent_role});return}
  if(i.type==='collabAgentToolCall'){
    if(i.tool==='spawnAgent'){for(const id of i.receiverThreadIds||[])subs.open(id,{prompt:i.prompt});if(done&&i.status==='failed'&&!i.receiverThreadIds?.length){subs.open(i.id,{prompt:i.prompt});subs.end(i.id,'failed')}}
    for(const [id,s] of Object.entries(i.agentsStates||{}))if(s&&subs.has(id)){
      if(['completed','shutdown'].includes(s.status))subs.end(id,'done',s.message);else if(s.status==='interrupted')subs.end(id,'stopped',s.message);else if(['errored','notFound'].includes(s.status))subs.end(id,'failed',s.message)}
    return;
  }
  if(i.type==='subAgentActivity'){if(i.kind==='started')subs.open(i.agentThreadId,{name:String(i.agentPath||'').split('/').pop()});else if(i.kind==='completed')subs.end(i.agentThreadId,'done');else if(i.kind==='interrupted')subs.end(i.agentThreadId,'stopped');return}
  if(!child)return;
  if(x.turnId||method==='turn/started'&&x.turn?.id){turns.set(child,x.turnId||x.turn.id);subs.open(child,{can:true})}
  if(method==='turn/completed')return subs.end(child,x.turn?.status==='completed'?'done':x.turn?.status==='interrupted'?'stopped':'failed',x.turn?.error?.message);
  if(i.type==='agentMessage'&&done)return subs.say(child,i.text,i.id);
  const what=i.type==='commandExecution'?['Run',bare(i.command)]:i.type==='fileChange'?['Edit',(i.changes||[]).map(c=>c.path).join(', ')]:i.type==='webSearch'?['Web search',i.query]:i.type==='mcpToolCall'?['Tool',i.tool]:null;
  if(what)subs.step(child,{id:i.id,tool:what[0],text:what[1],...(done?{ok:!['failed','declined'].includes(i.status)&&!(i.exitCode>0&&!noHits(i.command,i.exitCode,i.aggregatedOutput))}:{})});
}
// Claude can leave a long command or a subagent running, end its answer, and is woken when that is done. Its input has to stay
// open until then, or every tool it uses afterwards fails. Something that never ends, such as a dev server, is not waited for.
const SERVES=/\b(http\.server|http-server|live-server|serve|vite|nodemon|uvicorn|gunicorn|flask run|next dev|ng serve|rails s(erver)?|tail -f)\b|--watch\b|\b(npm|pnpm|yarn|bun)( run)? (dev|start|serve|preview|watch)\b/i;
export const SHELL_MS=120000; // The longest a command may hold up the answer. After that it goes on in the background.
export const shellEnv={BASH_DEFAULT_TIMEOUT_MS:String(SHELL_MS),BASH_MAX_TIMEOUT_MS:String(SHELL_MS)};
export const SLEEPS='Do not wait with sleep: your command is still running and you are told when it finishes. Do other work now, or end your turn.';
export function holdOpen(close,{most=30*60000,wake=15000}={}){
  let over=false,closed=false,list=[],timer=null;const said=new Map(),runs=new Map();
  const end=()=>{clearTimeout(timer);timer=null;if(!closed){closed=true;close()}},after=ms=>{clearTimeout(timer);timer=setTimeout(end,ms);timer.unref?.()};
  const shells=()=>list.filter(t=>t.task_type==='local_bash'&&!SERVES.test(runs.get(t.task_id)||'')),agents=()=>list.filter(t=>t.task_type==='local_agent');
  return {end,shells:()=>shells().length,get waiting(){return over&&!closed},
    line(o){
      const main=!o.parent_tool_use_id;
      if(o.type==='assistant')for(const c of Array.isArray(o.message?.content)?o.message.content:[])if(c.type==='tool_use'&&c.input?.command)said.set(c.id,String(c.input.command));
      if(main&&over&&(o.type==='assistant'||o.type==='stream_event')){over=false;clearTimeout(timer);timer=null} // Woken: a new answer began.
      if(o.type==='system'&&o.subtype==='task_started')runs.set(o.task_id,said.get(o.tool_use_id)||'');
      if(o.type==='system'&&o.subtype==='background_tasks_changed'){const was=shells().length+agents().length;list=o.tasks||[];if(over&&was&&!shells().length&&!agents().length)after(wake)}
      if(o.type==='result'){over=true;if(agents().length)clearTimeout(timer);else if(shells().length)after(most);else end()}
    }};
}
