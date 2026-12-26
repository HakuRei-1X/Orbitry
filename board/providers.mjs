import {holdOpen} from './subs.mjs';
import {trimHook,trimCommand} from './trim.mjs';
import path from 'node:path';
import { clean } from './runtime.mjs';import { bare } from './shellwords.mjs';
import { claudeLock } from './private.mjs';

// Claude Code shares its thinking only when asked, and versions before this one stop at an option they do not know.
let shares='',tells='';
export const thinkArgs=()=>shares?['--thinking-display','summarized']:[];
export function learnClaude(version){const v=/(\d+)\.(\d+)\.(\d+)/.exec(String(version||''));shares=v&&(+v[1]-2||+v[2]-1||+v[3]-330)>=0?'yes':'';tells=v&&(+v[1]-2||+v[2]-1||+v[3]-356)>=0?'yes':''}
export const tellArgs=()=>tells?['--forward-subagent-text']:[];
export function claudeArgs({policy,session,extra,kind,shared}) {
  // The host handles questions instead of silently denying in print mode.
  const args = ['-p','--input-format','stream-json','--output-format','stream-json',
    '--verbose','--include-partial-messages','--permission-prompts','host','--permission-prompt-tool','stdio'];
  if(!policy.local)args.push(...thinkArgs());
  args.push(...tellArgs()); // What its subagents say, for their own chat.
  if (session) args.push('--resume',session);
  if (policy.discord && kind==='chat') args.push('--no-session-persistence');
  if (policy.model) args.push('--model',policy.model);
  if (kind==='chat'||policy.discord) args.push('--effort',policy.effort);
  // Keep project rules and user-configured tool lists. Do not inherit a second permission mode.
  const rest=[];
  for(let i=0;i<extra.length;i++) {
    if(extra[i]==='--permission-mode'){ i++; continue; }
    if(extra[i].startsWith('--permission-mode='))continue;
    rest.push(extra[i]);
  }
  if (policy.chat) { args.push('--permission-mode','default','--tools','WebSearch,WebFetch','--strict-mcp-config','--mcp-config',JSON.stringify({mcpServers:{}})); return args; }
  args.push('--permission-mode','acceptEdits',...rest,...claudeLock(shared));
  // Full computer use: the user says yes to the whole task first, so its steps do not ask one by one (server.mjs requestApproval).
  const servers={};
  if (policy.pc) servers['orbitry-pc']=pcServer(policy.pc);
  // Ask/plan/to-do cards in Orbitry. Claude's own AskUserQuestion/ExitPlanMode cannot reach the user in print mode.
  const deny=policy.guide?['Edit','Write','NotebookEdit']:[]; // Planner and auditor turns guide; they never edit.
  if (policy.tools) { servers.orbitry=toolsServer(policy.tools); deny.push('AskUserQuestion','ExitPlanMode',...(policy.tools.noPlan?['mcp__orbitry__propose_plan']:[])); }
  // More folders of this chat. Those that are only to look at stay unchanged.
  if(policy.more?.length){args.push('--add-dir',...policy.more.map(f=>f.path));for(const f of policy.more)if(!f.edit)for(const t of ['Edit','Write'])deny.push(t+'(//'+f.path[0].toLowerCase()+f.path.slice(2).replace(/\\/g,'/')+'/**)')}
  if (deny.length) args.push('--disallowedTools',...deny);
  const setups=[...(Object.keys(servers).length?[JSON.stringify({mcpServers:servers})]:[]),...(policy.links?[policy.links.file]:[])];if(setups.length)args.push('--mcp-config',...setups);
  const allow = policy.mode === 'ask' && !policy.discord ? [] : ['WebSearch','WebFetch'];
  if (policy.tools) allow.push('mcp__orbitry__ask_user',...(policy.tools.noPlan?[]:['mcp__orbitry__propose_plan']),'mcp__orbitry__update_todos','mcp__orbitry__ask_agent');
  if(policy.full) allow.push('Read','Write','Edit','Glob','Grep','Bash','PowerShell','NotebookEdit');
  if (allow.length) {
    // --allowedTools is variadic. Do not override the existing Git allowlist.
    const i=args.findIndex(t=>t==='--allowedTools'||t==='--allowed-tools');
    if (i<0) args.push('--allowedTools',...allow); else args.splice(i+1,0,...allow);
  }
  return args;
}

export function toolsServer(t) {
  return {command:process.execPath,args:[t.mcp],env:{ORBITRY_TOOLS_URL:t.url,ORBITRY_TOOLS_KEY:t.key,ORBITRY_TOOLS_AGENT:t.agent,...(t.noPlan?{ORBITRY_TOOLS_NOPLAN:'1'}:{})}};
}
export function pcServer(pc) {
  return {command:process.execPath,args:[pc.mcp],env:{ORBITRY_PC_AGENT:pc.agent,ORBITRY_PC_STOP:pc.stop,...(pc.name?{ORBITRY_PC_NAME:pc.name}:{})}};
}
function send(p, data) {
  if (!p.killed && p.stdin.writable) p.stdin.write(JSON.stringify(data)+'\n');
}
const claudeContent=(prompt,images=[])=>images.length?[...images.map(url=>({type:'image',source:{type:'base64',media_type:(/^data:(image\/(?:png|jpeg|gif|webp));/.exec(url)||[,'image/jpeg'])[1],data:url.split(',')[1]}})),{type:'text',text:prompt}]:prompt;
export function claudeTurn(p, prompt, ask, event, images=[], trimmed=null) {
  if(trimmed)send(p,{type:'control_request',request_id:'trim',request:{subtype:'initialize',hooks:{PostToolUse:[trimHook]}}});
  send(p,{type:'user',message:{role:'user',content:claudeContent(prompt,images)},parent_tool_use_id:null,session_id:''});
  let ended=false,n=0;const hold=holdOpen(()=>{if(!ended){ended=true;p.stdin.end()}});
  const onLine=m=>{
    if (m.type === 'control_request') {
      const r = m.request || {};
      const answer = allow=>send(p,{type:'control_response',response:{subtype:'success',request_id:m.request_id,
        response:allow?{behavior:'allow',updatedInput:r.input}:{behavior:'deny',message:'Permission not granted by the user.'}}});
      if(trimmed&&r.subtype==='hook_callback'&&r.callback_id==='trim'){const x=trimCommand(r.input);send(p,{type:'control_response',response:{subtype:'success',request_id:m.request_id,response:x?.put||{}}});if(x)trimmed(x);return}
      if (r.subtype!=='can_use_tool'||!r.tool_name) return answer(false);
      return ask(m.request_id, r.tool_name, [r.decision_reason,r.description,JSON.stringify(r.input,null,2)].filter(Boolean).join('\n'),answer,typeof r.input?.command==='string'?r.input.command:'');
    }
    if (m.type==='control_cancel_request') return ask(m.request_id,null);
    event(m);
    hold.line(m); // Subagents and long commands go on after the first answer.
  };
  onLine.stopSub=(id,task)=>{if(ended||!task||!p.stdin.writable)return false;send(p,{type:'control_request',request_id:'sub'+(++n),request:{subtype:'stop_task',task_id:task.id}});return true};
  // Steer: a user message written mid-turn is read by Claude at its next step; the turn keeps going.
  onLine.steer=(text,imgs=[])=>{ if(ended||!p.stdin.writable)return Promise.resolve(false);
    send(p,{type:'user',message:{role:'user',content:claudeContent(text,imgs)},parent_tool_use_id:null,session_id:''}); return Promise.resolve(true); };
  return onLine;
}

export function codexOptions({policy,cwd,session,autoCompact,memDir,trim}) {
  const opts={
    cwd, sandbox:policy.chat||policy.guide?'read-only':policy.full?'danger-full-access':'workspace-write',
    approvalPolicy:policy.chat?'never':'on-request', approvalsReviewer:policy.mode==='auto'?'auto_review':'user',
    config:{web_search:policy.mode==='ask' && !policy.discord?'cached':'live'}
  };
  if(policy.chat){
    opts.config.features={shell_tool:false,unified_exec:false,apps:false,plugins:false,computer_use:false,multi_agent:false};
    opts.config.mcp_servers={};
  }
  if (policy.pc) opts.config.mcp_servers={...(opts.config.mcp_servers||{}),'orbitry-pc':{...pcServer(policy.pc),default_tools_approval_mode:'approve',tool_timeout_sec:300}};
  if (policy.tools) opts.config.mcp_servers={...(opts.config.mcp_servers||{}),orbitry:{...toolsServer(policy.tools),tool_timeout_sec:3600}};
  if (policy.link) opts.config.mcp_servers={...(opts.config.mcp_servers||{}),connectors:{command:policy.link.command,args:policy.link.args,env:policy.link.env,default_tools_approval_mode:'approve',tool_timeout_sec:3600}};
  if (session) {opts.threadId=session;opts.excludeTurns=true;}
  else if (policy.discord||policy.persona) opts.ephemeral=true;
  if(policy.persona){opts.config.web_search='disabled';opts.config.features={...opts.config.features,memories:false,image_generation:false};}
  if (policy.model) opts.model=policy.model;
  if (trim) opts.config.tool_output_token_limit=5000; // Codex keeps the start and the end of longer output.
  if (autoCompact && !policy.discord) opts.config.model_auto_compact_token_limit=autoCompact;
  // Local llama.cpp model through Orbitry's gateway (Responses API). Compact well before its smaller window fills.
  if (policy.local) {
    opts.config.model_provider='orbitry_local';
    const local={name:'Orbitry local',base_url:policy.local.base+'/v1',wire_api:'responses',experimental_bearer_token:policy.local.key};
    opts.config.model_providers={orbitry_local:local,tandem_local:local}; // Chats from before the rename still ask for the second one.
    opts.config.model_context_window=policy.local.ctx;
    opts.config.model_auto_compact_token_limit=Math.round(policy.local.ctx*0.8);
    // Small models pick wrong tools when offered many: keep shell, edits and Orbitry's own tools.
    opts.config.features={...opts.config.features,multi_agent:false,apps:false,plugins:false,computer_use:false,image_generation:false};
    opts.config.web_search='disabled';
  }
  // A shared memory file in a parent folder must not grant writes to that entire folder.
  if(!policy.chat && memDir && path.basename(memDir)==='memory' && !policy.discord)
    opts.config.sandbox_workspace_write={writable_roots:[memDir]};
  const open=(policy.more||[]).filter(f=>f.edit).map(f=>f.path);if(!policy.chat&&open.length)opts.config.sandbox_workspace_write={writable_roots:[...(opts.config.sandbox_workspace_write?.writable_roots||[]),...open]};
  return opts;
}

export function codexTurn(p, options, prompt, handlers) {
  const {ask,notify,fail,done}=handlers;
  const request=(id,method,params)=>send(p,{id,method,params});
  const opts=codexOptions(options);
  let step=1, closed=false, threadId='', turnId='', steerId=1000; const steers=new Map();
  let timer=setTimeout(()=>finish('Codex did not initialize within 45 seconds.'),45000);
  function finish(error) {
    if(closed)return;
    closed=true; clearTimeout(timer);
    if(error)fail(clean(error,1100)); else done();
    p.stdin.end();
    // Standalone app-server can stay alive briefly after stdin closes.
    const reaper=setTimeout(()=>{ if(p.exitCode===null && !p.killed) p.kill(); },3500);
    reaper.unref();
    p.once('close',()=>clearTimeout(reaper));
  }
  p.once('close',()=>clearTimeout(timer));
  request(1,'initialize',{clientInfo:{name:'orbitry',version:'1.0.0'},capabilities:{experimentalApi:false}});
  const onLine=m=>{
    if (closed) return;
    const x=m.params||{};
    if (m.method && m.id!=null) {
      const reply=result=>send(p,{id:m.id,result});
      switch(m.method) {
        case 'item/commandExecution/requestApproval':
        case 'item/fileChange/requestApproval': {
          const title=m.method.includes('commandExecution')?'Run command':'Edit files';
          const details=[x.reason,x.cwd,x.command,x.grantRoot,x.networkApprovalContext && JSON.stringify(x.networkApprovalContext),handlers.item(x.itemId)].filter(Boolean);
          return ask(m.id,title,[...new Set(details)].join('\n'),ok=>reply({decision:ok?'accept':'decline'}),Array.isArray(x.command)?x.command.join(' '):String(x.command||''));
        }
        case 'item/permissions/requestApproval':
          return ask(m.id,'Grant permission for this turn',[x.reason,JSON.stringify(x.permissions,null,2)].filter(Boolean).join('\n'),ok=>reply({permissions:ok?x.permissions:{},scope:'turn'}));
        case 'mcpServer/elicitation/request': return reply({action:'decline',content:null});
        default: return send(p,{id:m.id,error:{code:-32601,message:'This request is not supported in Orbitry'}});
      }
    }
    // A subagent is a thread of its own. Its turn ending or failing does not end this one.
    if(m.method&&threadId&&x.threadId&&x.threadId!==threadId)return notify(m.method,{...x,child:x.threadId});
    if (m.id!=null) {
      if (steers.has(m.id)) { const done=steers.get(m.id); steers.delete(m.id); return done(!m.error); }
      if (m.id!==step) return;
      if (m.error) return finish(m.error.message||'Codex could not start this turn.');
      if (step===1) {
        send(p,{method:'initialized'});
        request(++step,options.session?'thread/resume':'thread/start',opts);
      } else if (step===2) {
        const id=m.result?.thread?.id;
        if (!id) return finish('Codex returned no thread ID.');
        threadId=id; handlers.started(id,m.result.model);
        request(++step,'turn/start',{threadId:id,input:[{type:'text',text:prompt},...(options.images||[]).map(url=>({type:'image',url}))],effort:options.policy.effort,summary:'auto'});
      } else if(step===3) { clearTimeout(timer); turnId=m.result?.turn?.id||turnId; step++; }
      return;
    }
    if (m.method==='turn/started' && x.turn?.id) turnId=x.turn.id;
    if (m.method==='turn/completed') return finish(x.turn?.status==='completed'?null:x.turn?.error?.message||'Codex turn '+(x.turn?.status||'failed'));
    if (m.method==='error' && !x.willRetry) return finish(x.error?.message||'Codex reported an error.');
    if (m.method==='serverRequest/resolved') return ask(x.requestId,null);
    notify(m.method,x);
  };
  onLine.stopSub=(id,turn)=>{if(closed||!turn)return false;request(++steerId,'turn/interrupt',{threadId:id,turnId:turn});return true};
  // Steer: Codex app-server turn/steer adds input to the running turn without interrupting it.
  onLine.steer=(text,imgs=[])=>new Promise(res=>{
    if(closed||!threadId||!turnId)return res(false);
    const id=++steerId; steers.set(id,res); setTimeout(()=>{ if(steers.delete(id)) res(false); },10000);
    request(id,'turn/steer',{threadId,expectedTurnId:turnId,input:[{type:'text',text},...imgs.map(url=>({type:'image',url}))]});
  });
  return onLine;
}

export function codexTool(item) {
  const {type}=item;
  switch(type) {
    case 'commandExecution': return {kind:'shell',text:'$ '+(bare(item.command)||'Command')};
    case 'fileChange': {
      const changes=item.changes||[];
      const text=changes.map(c=>(c.kind?.type||'edit')+' '+path.basename(c.path||'')).join(', ');
      return {kind:'edit',text:text||'Edit files',files:changes.map(c=>c.path).filter(Boolean)};
    }
    case 'webSearch': return {kind:'WebSearch',text:'WebSearch  '+(item.query||item.action?.url||'Web')};
    case 'mcpToolCall': case 'dynamicToolCall': return {kind:'tool',text:[item.server||item.namespace,item.tool].filter(Boolean).join(' / ')||'Tool'};
    case 'imageView':return {kind:'Read',text:'View  '+item.path};
    case 'imageGeneration':return {kind:'image',text:'Create image'+(item.savedPath?'  '+item.savedPath:'')};
    case 'collabAgentToolCall':return /spawn/i.test(item.tool||'')?{kind:'agent',sub:true,text:'Agent  '+String(item.prompt||item.tool).slice(0,300),result:Array.isArray(item.agentsStates)?'':String(item.result||item.output||'')}:{kind:'agent',text:'Agent  '+item.tool};
    default:return null;
  }
}
