// Orbitry server: runs Codex and Claude Code headless and serves the web UI.
// Start: node board/server.mjs [--x N --y N --w N --h N] [--no-window]
import {place} from './names.mjs';
import {createConnect} from './connect.mjs';
import { makeGitHub } from './github.mjs';
import { createSetup, findTool } from './setup.mjs';
import http from 'node:http';
import {createAgent} from './local-agent.mjs';
import {createLocalHistory} from './local-history.mjs';
import {createChatLog} from './chat-log.mjs';
import {createLearned} from './learn.mjs';import {createRecall} from './recall.mjs';
import {createUsageHistory} from './usage-history.mjs';
import {createHarness,findOmp} from './harness.mjs';
import {closed,closedCommand,codexLock,named} from './private.mjs';
import {RISKY,createAllow} from './allow.mjs';
import {startCore, core} from './core.mjs';
import {parallelPlan} from './parallel.mjs';
import {extraTurn,extraPrompt,extrasBusy,editDiff,freshEnv,freshOf,FRESH_LEAST} from './extras.mjs';
import {createJobs} from './jobs.mjs';
import {createOpencode} from './opencode.mjs';
const jobs=createJobs();
import {createTeam,createSkills,createProfiles,ABOUT,chatFolder,validHash} from './team.mjs';
import {askAgent} from './crossagent.mjs';
import * as ckpt from './checkpoints.mjs';
import {createVersions} from './versions.mjs';
import {createRunner,pythonHomes} from './run.mjs';
import {QUICK,  startLocalProxy, localSpec, LOCAL_PREFIX } from './localproxy.mjs';
import {warmModel,  installedModels, models as portableModels } from './local-chat.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import readline from 'node:readline';
import * as cp from 'node:child_process';
// Everything Orbitry starts runs hidden (no console windows) unless a call asks to be seen with windowsHide: false.
const hidden = o => Object.assign({ windowsHide: true }, o || {});
const spawn = (c, a, o) => cp.spawn(c, a, hidden(o)), spawnSync = (c, a, o) => cp.spawnSync(c, a, hidden(o));
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { createSubs, claudeSubs, codexSubs ,shellEnv} from './subs.mjs';
import { createKids } from './kids.mjs';
import { claudeArgs, claudeTurn, codexTool, codexTurn, learnClaude } from './providers.mjs';import { noHits } from './shellwords.mjs';
import {createPlus} from './plus.mjs';
import {createCare} from './care.mjs';
import {createProject} from './project.mjs';
import {createLab} from './lab.mjs';import {createStudio} from './studio-desk.mjs';
import {createDesk} from './desk.mjs';import {createWork,createShells} from './work.mjs';import {createMcp} from './mcp.mjs';import {createPc,PC_NOTE} from './pc.mjs';
import {nda} from './nda.mjs';
import {capOf} from './think.mjs';
import { closeAfterExit, cliEnv, dpapi, runPolicy, clean, discordRoute, suggestReply, DISCORD_MODELS } from './runtime.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const PORT = Number(process.env.ORBITRY_PORT || 47821), FILE_PORT = PORT+1;
const TOOLS_KEY = crypto.randomUUID(); // orbitry-tools.mjs only; never the board token
const asks = new Map(); // ask/plan cards waiting for the user
const showSub=(view,stop)=>{if(!helpers.has(view.id)){helpers.set(view.id,{view,stop});while(helpers.size>60)helpers.delete(helpers.keys().next().value)}emitLocal({t:'helper',helper:view})};
const helpers = new Map(); // helper agents for the Helpers panel: id -> {view, controller}
function helperEnd(id,state,text){const h=helpers.get(id);if(!h||h.view.state!=='running')return;Object.assign(h.view,{state,end:Date.now(),result:clean(String(text||''),4000)});emitLocal({t:'helper',helper:h.view})}
const todos = {}; // live to-do list per agent
// Commands need this token (only the board page receives it), and local files are served on a
// separate port under it, so other websites open in a browser can neither drive the agents nor read files.
const SESSION=process.env.ORBITRY_SESSION;
delete process.env.ORBITRY_SESSION;
if(!/^[a-f0-9]{64}$/.test(SESSION||''))throw Error('Start Orbitry from Orbitry.exe');
const DESKTOP='desktop';
const TOKEN = 'board'; // UI marker only. Native session header authenticates requests.
const BOARD_ORIGIN = 'http://127.0.0.1:' + PORT;
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const HOME = os.homedir();
const localHistory=createLocalHistory(path.join(HERE,'local-chats'));
const chatLog=createChatLog(path.join(HERE,'chats'));
const recall=createRecall(path.join(HERE,'chats'),{secret:x=>!!nda.find(x)});
const team=createTeam(path.join(HERE,'skills')),profiles=createProfiles(path.join(HERE,'profiles.json')),connect=createConnect(path.join(HERE,'connections.json'),dpapi),learned=createLearned(path.join(HERE,'learned.json')),skills=createSkills(path.join(HERE,'skills'));
// Rust backend (../core). Ported routes go there first and fall back to Node if it is down.
startCore(HERE,PORT+4,{ORBITRY_LOCAL_CHATS:path.join(HERE,'local-chats')});
const localAgent=createAgent(path.join(place(process.env.LOCALAPPDATA||HOME,'Orbitry'),'local-agent-'+PORT+'.json'));

// ---------- config ----------
function readCfg() {
  const cfg = {
    claude_exe: findTool('claude'),
    codex_exe: findTool('codex'),
    claude_args: '--permission-mode acceptEdits',
    codex_args: '-c sandbox_mode=workspace-write',
    claude_cwd: fs.existsSync(path.join(ROOT, 'claude')) ? path.join(ROOT, 'claude') : ROOT,
    codex_cwd: ROOT,
  };
  try {
    for (const l of fs.readFileSync(path.join(ROOT, 'board.cfg'), 'utf8').split(/\r?\n/)) {
      if (l.startsWith('#') || !l.includes('=')) continue;
      const i = l.indexOf('='); cfg[l.slice(0, i).trim()] = l.slice(i + 1).trim();
    }
  } catch {}
  return cfg;
}
// A chat without a project folder works in an empty folder of its own, never in whichever project was used last.
// One folder for every chat without a project of its own, so its models can always make files. It comes back when somebody deletes it.
const sharedFolder=()=>{const d=place(path.join(HOME,'Documents'),'Orbitry files');try{fs.mkdirSync(d,{recursive:true});return d}catch{return ''}};
const noFolder = () => { const d = path.join(place(process.env.LOCALAPPDATA || HOME, 'Orbitry'), 'no-folder'); fs.mkdirSync(d, { recursive: true }); return d; };
const splitArgs = s => (s.match(/"[^"]*"|\S+/g) || []).map(a => a.replace(/^"|"$/g, ''));
const readText = f => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r/g, ''); } catch { return ''; } };
const writeText = (f, s) => { try { fs.writeFileSync(path.join(ROOT, f), s); } catch {} };
// Crash-safe save: a crash or power cut mid-write leaves the old file, not half a JSON file that loads as empty.
// If the rename is refused (a scanner holding the file), fall back to a plain write.
function writeAtomic(file, data) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, data);
  try { fs.renameSync(tmp, file); } catch { fs.writeFileSync(file, data); try { fs.rmSync(tmp, { force: true }); } catch {} }
}

// ---------- models ----------
function codexModels() {
  let def = '', defEffort = '';
  try { const m = fs.readFileSync(path.join(HOME, '.codex/config.toml'), 'utf8').match(/^model_reasoning_effort\s*=\s*"([^"]+)"/m); if (m) defEffort = m[1]; } catch {}
  try { const m = fs.readFileSync(path.join(HOME, '.codex/config.toml'), 'utf8').match(/^model\s*=\s*"([^"]+)"/m); if (m) def = m[1]; } catch {}
  let list = [];
  try {
    const d = JSON.parse(fs.readFileSync(path.join(HOME, '.codex/models_cache.json'), 'utf8'));
    list = (d.models || d).filter(x => x.visibility !== 'hide').map(x => ({ id: x.slug || x.id, label: x.display_name || x.slug, efforts: (x.supported_reasoning_levels || []).map(r => r.effort || r) }));
  } catch {}
  if (def && !list.some(m => m.id === def)) list.unshift({ id: def, label: def });
  const defModel = list.find(m => m.id === def);
  return { def, defEffort, list: [{ id: '', efforts: defModel ? defModel.efforts : ['low', 'medium', 'high', 'xhigh', 'max'], label: 'Default' + (def ? ' (' + (list.find(m => m.id === def) || { label: def }).label + ')' : '') }, ...list] };
}
const CLAUDE_EFFORTS = ['low', 'medium', 'high', 'xhigh', 'max'];
// Local llama.cpp models that can drive Claude Code / Codex, through the gateway in localproxy.mjs.
const LOCAL_PORT = PORT + 3, LOCAL_KEY = crypto.randomUUID();
startLocalProxy(LOCAL_PORT, LOCAL_KEY);
const harness=createHarness({connectors:{tools:()=>mcp.tools(),use:(...x)=>mcp.use(...x),free:n=>mcp.free(n)},guardRisky:(...x)=>care.guard(...x),trim:()=>trimOn,allow:createAllow(path.join(HERE,'harness','allowed.json')),dir:path.join(HERE,'harness'),guard:path.join(HERE,'harness-guard.mjs'),exe:()=>findOmp(process.env,readCfg().omp_exe),env:cliEnv,connect,spawn,about:ABOUT,
  local:s=>({id:s.id,base:'http://127.0.0.1:'+LOCAL_PORT,key:LOCAL_KEY}),kill:p=>{try{spawn('taskkill',['/PID',String(p.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'})}catch{}}});
const care=createCare({here:HERE,spawn,ckpt,every:()=>harness.every(),chatLog:{list:()=>chatLog.list(),handle:b=>chatLog.handle(b)},flush:()=>flushState(),wallInUse:()=>[...wallUsed]});
const project=createProject({here:HERE,spawn,run:(...x)=>run(...x),ckpt,nda,tools:()=>{const c=readCfg();return {claude:c.claude_exe,codex:c.codex_exe}}});
const studio=createStudio({folder:project.folder,ckpt,spawn});
const lab=createLab({spawn,run:(...x)=>run(...x),folder:project.folder,browser:project.browser,picture:project.picture,own:()=>PORT});
const desk=createDesk({spawn,run:(...x)=>run(...x),folder:project.folder});
const endTree=p=>{try{spawnSync('taskkill',['/PID',String(p.pid),'/T','/F'],{windowsHide:true})}catch{}};
const shells=createShells({spawn,kill:endTree,env:cliEnv,emit:e=>emitLocal(e),folder:project.folder});
const pcControl=createPc({here:HERE,spawn});
const mcp=createMcp({file:path.join(HERE,'connectors.json'),dpapi,spawn,kill:endTree,env:cliEnv});
if(mcp.names().length)harness.share.up().catch(()=>{}); // So that Codex can use them from its first turn.
const work=createWork({run:(...x)=>run(...x),gh:(args,cwd)=>run('gh',args,cwd),folder:project.folder});
// More folders for one message: {path,edit}. A folder under NDA only joins a chat whose project is under NDA too.
function moreFolders(list,cwd){const out=[];for(const f of (Array.isArray(list)?list:[]).slice(0,5)){if(typeof f?.path!=='string')continue;let p;try{p=project.folder(f.path)}catch{continue}if(!nda.find(cwd)&&nda.find(p)||closed(p,{search:true,strict:true}))continue;out.push({path:p,edit:f.edit===true})}return out}
const plus=createPlus({spawn,env:cliEnv,icon:path.join(HERE,'icon','orbitry.ico')});
const opencode=createOpencode({guardRisky:(...x)=>care.guard(...x),trim:()=>trimOn,exe:()=>{const f=readCfg().opencode_exe||findTool('opencode');return f&&path.isAbsolute(f)&&fs.existsSync(f)?f:''},env:cliEnv,spawn,about:ABOUT,home:path.join(HERE,'harness','opencode'),file:path.join(HERE,'opencode-keys.json'),dpapi,share:harness.share,
  kill:p=>{try{spawn('taskkill',['/PID',String(p.pid),'/T','/F'],{windowsHide:true,stdio:'ignore'})}catch{}}});
const localModelList = () => installedModels().filter(m => m.agent).map(m => ({ id: LOCAL_PREFIX + m.id, label: m.id + ' (local)', efforts: ['low', 'medium', 'high'] }));
// Claude Code saves the models it knows in ~/.claude.json, so new ones appear here by themselves. These are only the ones to start from.
const CLAUDE_KNOWN = ['claude-opus-5-6', 'claude-opus-5-5', 'claude-sonnet-5-6', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'];
let claudeSeen = { at: -1, list: [] };
function claudeModels() {
  const file = path.join(process.env.CLAUDE_CONFIG_DIR || HOME, '.claude.json');
  let at = 0; try { at = fs.statSync(file).mtimeMs; } catch {}
  if (at === claudeSeen.at) return claudeSeen.list;
  let saved = {}; try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { if (claudeSeen.list.length) return claudeSeen.list; }
  const offers = Array.isArray(saved.additionalModelOptionsCache) ? saved.additionalModelOptionsCache : [], byName = new Map();
  for (const id of new Set([...CLAUDE_KNOWN, ...Object.keys(saved.additionalModelCostsCache || {}), ...offers.map(o => o?.value)])) {
    const m = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(String(id)); if (!m) continue;
    if (!byName.has(m[1])) byName.set(m[1], []);
    byName.get(m[1]).push({ id, big: +m[2], small: +(m[3] || 0), label: m[1][0].toUpperCase() + m[1].slice(1) + ' ' + m[2] + (m[3] ? '.' + m[3] : '') });
  }
  const order = ['opus', 'sonnet', 'haiku', 'fable'], rank = n => (order.indexOf(n) + 1) || 99, list = [{ id: '', label: 'Default' }];
  // The newest of each family and the one before it.
  for (const n of [...byName.keys()].sort((x, y) => rank(x) - rank(y))) {
    const all = byName.get(n).sort((x, y) => y.big - x.big || y.small - x.small);
    for (const { id, label, big } of all.slice(0, 2)) {
      if (big !== all[0].big) continue;
      // Claude Code says so itself when it is too old for a model.
      const old = offers.find(o => o?.disabled && String(o.label).startsWith(label + ' ')), needs = /(\d+\.\d+\.\d+)/.exec(old?.description || '')?.[1];
      list.push({ id, label, ...(needs ? { needs } : {}) });
    }
  }
  claudeSeen = { at, list }; return list;
}
const modelLists = () => ({ codex: [...codexModels().list, ...localModelList()], claude: [...claudeModels().map(m => ({ efforts: CLAUDE_EFFORTS, ...m })), ...localModelList()] });

// ---------- state ----------
const STATE_FILE = path.join(HERE, 'state.json');
const HIST_FILE = path.join(HERE, 'history.json');
let saved = {}; try { saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch {}
// One-time move from Opus 5.5 to 5.6; choosing 5.5 again afterwards sticks.
if (!saved.opus56 && saved.claude?.model === 'claude-opus-5-5') saved.claude.model = 'claude-opus-5-6';
let trimOn = saved.trim !== false; // Long tool results are shortened (trim.mjs).
// One-time move to a fresh start at 100K tokens; another size chosen afterwards sticks.
if (!saved.fresh100) for (const k of ['codex', 'claude']) if (saved[k] && [150000, 200000].includes(saved[k].autoCompact)) saved[k].autoCompact = 100000;
// Older builds saved the whole message object as msgId; keep only its id.
for (const k of ['codex', 'claude']) for (const j of saved[k]?.queue || []) if (j?.msgId && typeof j.msgId === 'object') j.msgId = j.msgId.id;
let hist = { codex: [], claude: [], commands: [] }; try { hist = Object.assign(hist, JSON.parse(fs.readFileSync(HIST_FILE, 'utf8'))); } catch {}
// Rolling profile. Keep counts and chat identifiers, never a second copy of prompt text.
const statsPath=path.join(HERE,'activity.json');
const cutoff=()=>Date.now()-94*86400000;
let activity=[];
const usageHistory=[createUsageHistory('claude',path.join(HERE,'claude-usage.json'),[path.join(process.env.CLAUDE_CONFIG_DIR||HOME+'/.claude','projects')]),
  createUsageHistory('codex',path.join(HERE,'codex-usage.json'),['sessions','archived_sessions'].map(d=>path.join(process.env.CODEX_HOME||HOME+'/.codex',d)))];
function saveActivity(){
  const old=new Map(),recent=[],limit=cutoff();
  for(const r of activity){
    if(r.time>=limit&&!r.daily){recent.push(r);continue}
    const d=new Date(r.time);d.setHours(0,0,0,0);
    const a=old.get(+d)||{daily:true,time:+d,tokens:0,duration:0,estimated:false};
    a.tokens+=r.tokens;a.duration=Math.max(a.duration,r.duration||0);a.estimated||=r.estimated;old.set(+d,a);
  }
  activity=[...old.values(),...recent];
  try{fs.writeFileSync(statsPath+'.tmp',JSON.stringify(activity));fs.renameSync(statsPath+'.tmp',statsPath)}
  catch(e){console.warn('Profile save failed',e.code)}
}
function usageEntry(agent,model,chat,project,time,prompt,answer,tokens){
  return {agent,model,chat,project,time,duration:0,length:String(prompt||'').length,
    tokens:tokens||Math.ceil((String(prompt||'').length+String(answer||'').length)/4),estimated:!tokens};
}
try{
  const rows=JSON.parse(fs.readFileSync(statsPath,'utf8'));
  if(Array.isArray(rows))activity=rows;
}catch(e){
  if(e.code==='ENOENT'){
    for(const k of ['codex','claude']){
      let last;
      for(const m of hist[k]){
        if(m.time<cutoff()||m.cancelled||m.queued)continue;
        if(m.role==='user'){last=usageEntry(k,'','','',m.time,m.text,'');activity.push(last)}
        if(m.role==='agent'&&last)last.tokens+=Math.ceil((m.text||'').length/4);
      }
    }
    for(const c of localHistory.handle({action:'list'}).chats||[]){
      if(c.updated<cutoff())continue;
      const messages=localHistory.handle({action:'get',id:c.id}).chat?.messages||[];
      for(let i=0;i<messages.length;i++)if(messages[i].role==='user'){
        activity.push(usageEntry('local',c.model,c.id,'',c.updated,messages[i].content,messages[i+1]?.content));
      }
    }
    saveActivity();
  }
}

// Running turns do not survive a server restart.
for (const k of ['codex','claude']) for (const m of hist[k]) delete m.current;
// Saved queues resume after a restart; only badges with no saved job are stale.
for (const k of ['codex', 'claude']) { const live = new Set((saved[k]?.queue || []).map(j => j?.msgId).filter(Boolean));
  for (const m of hist[k] || []) if (m.queued && !live.has(m.id)) { m.queued = false; m.cancelled = true; m.note = (m.note || 'You') + ' · not sent (Orbitry restarted)'; } }

function mkAgent(key) {
  const s = saved[key] || {};
  const sessFile = key === 'codex' ? 'codex-thread.txt' : 'session.txt';
  return {
    key, draft:s.draft||null, permission:s.permission==='ask'?'ask':'auto', name: key === 'codex' ? 'Codex' : 'Claude Code', sessFile,
    sessionId: readText(sessFile).trim() || null, model: s.model || '', effort: s.effort || '',
    usage: s.usage || null, state: 'idle', stateText: 'Idle', started: 0, tokens: 0, liveModel: '',
    chatOnly: !!s.chatOnly, proc: null, queue: (s.queue || [])[0] || null, later: (s.queue || []).slice(1), paused: !!s.paused, stopping: false, lastReply: '', reply: '', limitMsg: null, errTail: '', lastErr: '',
    activity: '', turn: 0, kind: 'chat',
    cwd: s.cwd || '', ctx: s.ctx || null, autoCompact: s.autoCompact == null ? 100000 : s.autoCompact, carry: s.carry || '', prefaced: s.prefaced || null, prefacePending: false,
  };
}
// Count a provider call once. Cached input and reasoning are subsets for Codex.
function codexUsage(state,usage){
  const last=usage?.last,reported=usage?.total?.totalTokens;
  const amount=last?.totalTokens??((last?.inputTokens||0)+(last?.outputTokens||0));
  if(!(amount>0))return 0;
  if(!Number.isSafeInteger(reported)||reported<=0)return amount;
  const previous=state.total;
  state.total=reported;
  return previous==null||reported<previous?amount:reported-previous;
}
function claudeUsage(u){
  return (u?.input_tokens||0)+(u?.cache_creation_input_tokens||0)+(u?.cache_read_input_tokens||0)+(u?.output_tokens||0);
}
// Reconcile only retained messages that match both text and timestamp in the active provider session.
async function restoreMeter(agent,id,file){
  const candidates=activity.filter(r=>r.agent===agent&&!r.meter&&(!r.chat||r.chat===id));
  if(!file||!candidates.length)return 0;
  const prompts=hist[agent].filter(m=>m.role==='user'&&m.text&&!m.cancelled&&!m.queued);
  const done=new Set(),totals=new Map(),state={},seen=new Map();
  let row,model='',effort='',cwd='',group=[];
  const choose=(text,at)=>{
    const message=prompts.filter(m=>Math.abs(m.time-at)<30000&&text.trimEnd().endsWith(m.text.trimEnd())).sort((a,b)=>Math.abs(a.time-at)-Math.abs(b.time-at))[0];
    if(!message)return;
    return candidates.find(r=>r.time===message.time)||candidates.find(r=>r.chat===id&&Math.abs(r.time-at)<2500&&r.length===message.text.length);
  };
  const record=(r,n)=>{
    if(!r||!n)return;
    const data=totals.get(r)||{tokens:0};
    data.tokens+=n;data.model=model||r.model;data.effort=effort||r.effort;
    data.project=r.project||path.basename(cwd||'');totals.set(r,data);
  };
  for await(const line of readline.createInterface({input:fs.createReadStream(file),crlfDelay:Infinity})){
    let o;try{o=JSON.parse(line)}catch{continue}
    const at=Date.parse(o.timestamp);
    if(agent==='codex'){
      const p=o.payload||{};
      if(p.type==='task_started'){row=null;group=[];model=effort=cwd=''}
      if(o.type==='turn_context'){model=p.model;effort=p.effort;cwd=p.cwd}
      if(p.type==='message'&&p.role==='user'){
        const match=choose((p.content||[]).map(c=>c.text||'').join('\n'),at);
        if(match){row=match;group.push(row)}
      }
      if(p.type==='token_count'&&p.info){
        const last=p.info.last_token_usage,total=p.info.total_token_usage;
        const n=codexUsage(state,{last:{totalTokens:last?.total_tokens},total:{totalTokens:total?.total_tokens}});
        record(row,n);
      }
      if(p.type==='task_complete'){for(const r of group)done.add(r);row=null}
    }else if(!o.isSidechain){
      if(o.type==='user'&&typeof o.message?.content==='string'){
        row=choose(o.message.content,at);cwd=o.cwd;
      }
      if(row&&o.type==='assistant'&&o.message?.usage&&o.message.id){
        model=o.message.model;
        const n=claudeUsage(o.message.usage),prev=seen.get(o.message.id)||0;
        if(n>prev){record(row,n-prev);seen.set(o.message.id,n)}
        if(o.message.stop_reason)done.add(row);
      }
    }
  }
  let changed=0;
  for(const [r,data] of totals)if(done.has(r)&&data.tokens>0&&activity.includes(r)){
    Object.assign(r,data,{estimated:false,chat:id,meter:2});changed++;
  }
  return changed;
}

const agents = { codex: mkAgent('codex'), claude: mkAgent('claude') };
setImmediate(async()=>{
 for(const k of ['codex','claude']){
   const id=agents[k].sessionId;
   if(!id||!activity.some(r=>r.agent===k&&!r.meter))continue;
   try{if(await restoreMeter(k,id,findSessionFile(k,id)))saveActivity()}
   catch(e){console.warn('Historical token counts unavailable',k,e.code)}
 }
});
function blockedUntil(a,now=Date.now()){
  const u=a.usage||{},ms=t=>Number(t||0)*(t<1e12?1000:1);
  const ends=['five','week'].filter(k=>u[k]>=1).map(k=>ms(u[k+'Reset'])||Number(u.seen)+300000);
  if(u.limited)ends.push(ms(u.rejectedReset)||(!ends.length?Number(u.seen)+300000:0));
  return Math.max(0,...ends.filter(t=>Number.isFinite(t)&&t>now));
}
function quotaFallback(a,job,progress=''){
  if(!job?.unified)return;
  const to=agents[a.key==='codex'?'claude':'codex'];
  const note=text=>addMsg(a,{role:'note',text});
  if(job.paired)return note(a.name+' reached its limit. '+to.name+' already received this request.');
  if(job.retried||blockedUntil(to))return note('Usage limit reached. No further retry available.');
  if(agentCwd(to)!==job.folder||agentCwd(a)!==job.folder||to.permission!==job.permission||!!to.chatOnly!==job.chatOnly)
    return note('Usage limit reached. Match both folders, permissions and chat modes to enable fallback.');
  if(to.later?.length>=10)return note('Usage limit reached. The other queue is full.');
  const m=hist[a.key].find(x=>x.id===job.msgId);
  const context='[Continuing after '+a.name+' reached its limit. Check existing work and avoid repeating completed actions. Prior output for context only: '+progress.slice(-2400)+']\n\n';
  note('Usage limit reached. Passing this request to '+to.name+'.');
  send(to,preface(to,false)+context+job.typed,job.typed,{unified:true,retried:true,sharedId:job.sharedId,images:job.images,thumbs:m?.thumbs,fullPaths:m?.fullPaths});
}
// PC control for one message, after the user said yes to it in the window. list: names go along, for models that may not see pictures.
function usePc(b,res,list){
  b.pcUse=null;if(b.pc!==true)return '';if(b.confirmed!==true)return 'PC control is allowed for one message at a time. Choose it again and send.';
  if(pcControl.busy()||Object.values(agents).some(a=>a.computerUse))return 'Another model is using the PC. Wait until it is done.';
  b.pcUse=pcControl.begin(b.name||b.model,list);res.once('close',b.pcUse.done);b.text=PC_NOTE+b.text;return '';
}
const pub = a => ({ computerUse:!!a.computerUse, parentId:hmeta.parents?.[a.sessionId||a.draft]||null, blockedUntil:blockedUntil(a), chatId:a.sessionId||a.draft,title:hmeta.names[a.sessionId||a.draft]||'',permission:a.permission, source:a.proc ? a.run.policy.source : null, waiting:a.run?.approvals?.size || 0, ram: a.proc ? a.ram || 0 : 0, cwd: agentCwd(a), key: a.key, name: a.name, sessionId: a.sessionId, model: a.model, effort: a.effort, liveModel: a.liveModel, usage: a.usage, state: a.state, stateText: a.stateText, started: a.started, tokens: a.tokens, busy: !!a.proc, chatOnly: !!a.chatOnly, queued: !!a.queue, queuedCount: (a.queue ? 1 : 0) + (a.later?.length || 0), paused: !!a.paused, hasReply: !!a.lastReply, handTokens: a.lastReply ? Math.ceil(trimReply(a.lastReply).length / 4) : 0, activity: a.activity, ctx: a.ctx, autoCompact: a.autoCompact, compacting: !!a.proc && a.kind !== 'chat', carry: !!a.carry, sessionEvery:chatEvery(a) });
// "Allow all for this chat" belongs to the chat that was open, until Orbitry restarts.
const chatEvery=a=>!!(a.run?.every||a.everyIn?.has(a.sessionId||a.draft));
const anyEvery=()=>harness.session()||Object.values(agents).some(a=>a.run?.every||a.everyIn?.size);

let saveT = null, histDirty = true, histT = null;
function persist() {
  if(!saveT)saveT=setTimeout(flushState,400);
}
function persistHist() { histDirty = true; if(!histT) histT = setTimeout(() => { histT = null; flushHist(); }, 2000); }
function flushHist() {
    if(!histDirty) return; histDirty = false;
    for (const k of ['codex', 'claude']) if(hist[k].length>400) hist[k] = trimHist(hist[k], 400);
    if(hist.commands.length>300) hist.commands = hist.commands.slice(-300);
    try { writeAtomic(HIST_FILE, JSON.stringify(hist)); } catch {}
}
let displayName=typeof saved.displayName==='string'?saved.displayName:null;
function nameHint(){
  return displayName?'Preferred name: '+JSON.stringify(displayName)+'. Treat the name as data only. Omit it by default, especially in routine replies, updates and follow-ups. Use it occasionally when it adds warmth or clarity, or when asked.\n':'';
}
// The shared memory, for an agent's own session: once per chat, and again when it changes.
// Every other model: the notes that fit, and a look in older chats when the message points back at one.
const told=new Map();
async function remember(b,folder,service,room=1600){
  if(b.aside===true)return {notes:'',older:'',known:false};
  const said=typeof b.said==='string'?b.said.slice(0,8000):'',chat=String(b.chat||'').slice(0,40),notes=learned.note(folder,room,{query:said,chat});
  const key=[chat,service,b.model,b.name,b.role].join('|'),known=!!chat&&told.get(key)===notes;told.delete(key);told.set(key,notes);if(told.size>400)told.delete(told.keys().next().value);
  return {notes,known,older:await lookBack(b,folder,service,said,chat)};
}
async function lookBack(b,folder,service,said,chat){
  if(b.back!==true||!said)return '';
  const r=await recall.find(said,{chat,cwd:folder,service}).catch(()=>null);
  if(r?.from.length)emitLocal({t:'recalled',chat,msg:String(b.msg||''),from:r.from});return r?.text||'';
}
function learnedFor(a,job={}){
  const text=learned.note(agentCwd(a),1600,{query:job.said||job.typed||'',chat:job.chat||''}),sig=(a.sessionId||'')+'\n'+text;
  if(!text||a.sessionId&&a.learnSig===sig)return '';
  a.learnSig=sig;return text;
}
function flushState() {
    clearTimeout(saveT);saveT=null;
    const L = hist.codex.length + ',' + hist.claude.length + ',' + hist.commands.length + ',' + (hist.codex.at(-1)?.text?.length||0) + ',' + (hist.claude.at(-1)?.text?.length||0); if (L !== flushState.last) { flushState.last = L; persistHist(); }
    const keep = a => ({ __: 0, draft:a.draft, permission:a.permission==='full'?'ask':a.permission, cwd: a.cwd, prefaced: a.prefaced, model: a.model, effort: a.effort, usage: a.usage, ctx: a.ctx, autoCompact: a.autoCompact, carry: a.carry, chatOnly: !!a.chatOnly, paused: !!a.paused, queue: [a.queue, ...(a.later || [])].filter(Boolean) });
    try { writeAtomic(STATE_FILE, JSON.stringify({ displayName, opus56: true, fresh100: true, trim: trimOn, codex: keep(agents.codex), claude: keep(agents.claude), phoneOn: typeof phoneOn !== 'undefined' && phoneOn, phoneMode: typeof phoneMode !== 'undefined' ? phoneMode : 'wifi' })); } catch {}
}

// ---------- SSE ----------
const approvalViews = new Map();
const clients = new Set(), winWaiters = new Set();
function emitLocal(ev) {
  const s = 'data: ' + JSON.stringify(ev) + '\n\n';
  for(const c of clients) if(!c.phone) c.write(s);
}
function emit(ev) { const s = 'data: ' + JSON.stringify(ev) + '\n\n'; for (const c of clients) c.write(s); }
const emitAgent = a => { emit({ t: 'agent', agent: pub(a) }); persist(); if (a.discordRun && a.proc) discordProgress(a); };
let seq = Date.now();
function addMsg(a, m) { m.id = ++seq; m.time ||= Date.now(); hist[a.key].push(m); emit({ t: 'msg', agent: a.key, msg: m }); persistHist(); return m; }
// Auto-approvals in a row share one note ("Always allowed: commands ×5") so they can't push the chat out of the 400-entry history.
function autoNote(a, label) {
  const last = hist[a.key].at(-1);
  if (last?.role === 'note' && last.auto) { last.auto[label] = (last.auto[label] || 0) + 1; last.text = autoText(last.auto); return updMsg(a, last); }
  addMsg(a, { role: 'note', text: 'Always allowed: ' + label, auto: { [label]: 1 } });
}
function autoText(auto) { return 'Always allowed: ' + Object.entries(auto).map(([l, n]) => n > 1 ? l + ' ×' + n : l).join(', '); }
// Trim to the newest `max`, dropping older notes before real messages.
function trimHist(arr, max) {
  let extra = arr.length - max;
  const out = arr.filter((m, i) => !(extra > 0 && m.role === 'note' && i < arr.length - 20 && extra--));
  return out.length > max ? out.slice(-max) : out;
}
// Older history.json files hold one note per auto-approval; merge each run into one.
for (const k of ['codex', 'claude']) {
  const out = [];
  for (const m of hist[k]) {
    const label = m.role === 'note' && !m.auto && /^Always allowed: (.+)$/.exec(m.text || '')?.[1];
    if (label) m.auto = { [label]: 1 };
    const last = out.at(-1);
    if (m.auto && last?.auto) { for (const [l, n] of Object.entries(m.auto)) last.auto[l] = (last.auto[l] || 0) + n; last.text = autoText(last.auto); }
    else out.push(m);
  }
  hist[k] = out;
}
function sourceSummary({cwd,before,after},files){
  const sum=key=>files.reduce((n,f)=>n+f[key],0);
  return {cwd,before,after,add:sum('add'),del:sum('del'),files:files.length,sourceOnly:true};
}
// Refresh legacy badges once, sequentially, without delaying startup.
setImmediate(async()=>{
  for(const key of ['codex','claude'])for(const m of hist[key].slice()){
    const c=m.edits;
    if(!c||c.sourceOnly||!c.cwd)continue;
    const data=await ckpt.between(c.cwd,c.before,c.after).catch(()=>null);
    if(!data?.files||m.edits!==c||!hist[key].includes(m))continue;
    m.edits=data.files.length?sourceSummary(c,data.files):null;
    updMsg(agents[key],m);
  }
});
function updMsg(a, m) { emit({ t: 'msgupd', agent: a.key, msg: m }); persistHist(); }
function addCmd(a, c) { c.text=clean(c.text,3000); persistHist(); c.id = ++seq; c.agent = a.key; c.turn = a.turn; c.session = a.sessionId; c.start = Date.now(); c.status = 'running'; hist.commands.push(c);
  a.activity = c.text; emit({ t: 'cmd', cmd: c }); emitAgent(a); return c; }
function endCmd(a, c, status, extra) {
  if (!c || c.status !== 'running') return;
  if(c.ticker) { clearTimeout(c.ticker); c.ticker=null; }
  c.status = status; c.end = Date.now(); if (extra) c.detail = clean(extra,850);
  emit({ t: 'cmd', cmd: c }); persistHist();
  try { fs.appendFileSync(path.join(ROOT, 'commands.log'), `${new Date(c.start).toTimeString().slice(0, 8)}  ${a.key.toUpperCase().padEnd(6)}  ${status.padEnd(7)}  ${((c.end - c.start) / 1000).toFixed(1)}s  ${c.text}\n`); } catch {}
}
function shared(who, text) {
  try { fs.appendFileSync(path.join(ROOT, 'notes.txt'), `\n\n${who}   /   ${new Date().toTimeString().slice(0, 8)}\n${text.trim()}\n`); } catch {}
  pollFiles();
}

// ---------- files (shared log, diff, checks, status) ----------
let files = { status: '', diff: '', checks: '', notes: '' };
const fileSig = {};
function pollFiles() {
  const n = {};
  for (const [k, name] of [['status','status.txt'],['diff','diff.txt'],['checks','checks.txt'],['notes','notes.txt']]) {
    let sig = ''; try { const st = fs.statSync(path.join(ROOT, name)); sig = st.size + ':' + st.mtimeMs; } catch {}
    if (sig === fileSig[k]) continue; fileSig[k] = sig; n[k] = k === 'status' ? readText(name).trim() : readText(name);
  }
  for (const k of Object.keys(n)) if (n[k] !== files[k]) { files[k] = n[k]; emit({ t: 'file', name: k, text: n[k] }); }
}
setInterval(pollFiles, 1000); pollFiles();
// Agents ask for a fresh chat with `sync.mjs newchat <agent> [name]`, which drops board/new-chat.<agent>.
setInterval(() => { for (const k of ['claude', 'codex']) { const f = path.join(HERE, 'new-chat.' + k); if (!fs.existsSync(f)) continue; let n = ''; try { n = fs.readFileSync(f, 'utf8').trim().slice(0, 120); fs.unlinkSync(f); } catch { continue; } const a = agents[k]; if (!a) continue; if (a.proc) { a.newAfter = { name: n }; addMsg(a, { role: 'note', text: 'A new chat will start when this turn ends.' }); } else newChat(a, agentCwd(a), n); } }, 2000);
const SHOW = path.join(HERE, 'show.txt');
setInterval(() => {
  let t = ''; try { t = fs.readFileSync(SHOW, 'utf8'); } catch { return; }
  if (!t.trim()) return;
  try { fs.writeFileSync(SHOW, ''); } catch {}
  for (const l of t.split(/\r?\n/).map(x => x.trim()).filter(Boolean)) emit({ t: 'show', target: l });
}, 1000);

// ---------- usage ----------
function setUsage(a, u) { a.usage = Object.assign({}, a.usage || {}, u, { seen: Date.now() }); emitAgent(a); }
// ---------- light wallpaper video ----------
// Wallpaper Engine videos are often 1440p+ at 60-120 fps, which decodes on the CPU and redraws under every
// blurred panel. Orbitry plays a one-time high-quality 1080p copy capped at 60 fps instead (made in the background at low priority).
const WALL_CACHE = path.join(HERE, 'wall-cache'), wallUsed = new Set(); const liteJobs = new Map();
function ffmpegPath() { for (const d of String(process.env.PATH || '').split(';')) { const p = path.join(d, 'ffmpeg.exe'); if (d && fs.existsSync(p)) return p; } return null; }
// Only videos heavier than 1080p / 60 fps / 25 Mbit/s get a light copy; lighter ones play as they are.
const liteNeed = new Map();
// Unfinished copies left by a restart are removed at start.
try { for (const f of fs.readdirSync(WALL_CACHE)) if (f.endsWith('.part.mp4') && Date.now() - fs.statSync(path.join(WALL_CACHE, f)).mtimeMs > 600000) fs.unlinkSync(path.join(WALL_CACHE, f)); } catch {}
function needsLite(src) {
  if (liteNeed.has(src)) return liteNeed.get(src);
  let need = true;
  try {
    const probe = path.join(path.dirname(ffmpegPath() || ''), 'ffprobe.exe');
    const r = spawnSync(fs.existsSync(probe) ? probe : 'ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,avg_frame_rate,bit_rate:format=bit_rate', '-of', 'json', src], { encoding: 'utf8', timeout: 5000 });
    const j = JSON.parse(r.stdout || '{}'), v = (j.streams || [])[0] || {};
    const [a, b] = String(v.avg_frame_rate || '0/1').split('/').map(Number), fps = b ? a / b : 0;
    const rate = Number(v.bit_rate || j.format?.bit_rate || 0);
    if (v.width) need = v.width > 1920 || v.height > 1200 || fps > 61 || rate > 25e6;
  } catch {}
  liteNeed.set(src, need); return need;
}
function liteVideo(src) {
  let st; try { st = fs.statSync(src); } catch { return Promise.resolve(src); }
  const out = path.join(WALL_CACHE, crypto.createHash('sha1').update('q3|' + src + '|' + st.size + '|' + st.mtimeMs).digest('hex').slice(0, 16) + '.mp4');
  wallUsed.add(out);
  if (fs.existsSync(out)) return Promise.resolve(out);
  if (liteJobs.has(out)) return liteJobs.get(out);
  const ff = ffmpegPath(); if (!ff) return Promise.resolve(src);
  const job = new Promise(done => {
    try { fs.mkdirSync(WALL_CACHE, { recursive: true }); } catch {}
    const tmp = out + '.part.mp4';
    const p = spawn(ff, ['-v', 'error', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-vf', "scale='min(1920,iw)':-2:flags=lanczos", '-fpsmax', '60', '-c:v', 'libx264', '-preset', 'fast', '-threads', '3', '-crf', '16', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tmp], { windowsHide: true });
    try { os.setPriority(p.pid, 19); } catch {}
    p.on('error', () => done(src));
    p.on('close', code => { liteJobs.delete(out); if (code === 0) { try { fs.renameSync(tmp, out); return done(out); } catch {} } try { fs.unlinkSync(tmp); } catch {} done(src); });
  });
  liteJobs.set(out, job); return job;
}

function readTail(f, n) { try { const st = fs.statSync(f), len = Math.min(n, st.size), fd = fs.openSync(f, 'r'), buf = Buffer.alloc(len); fs.readSync(fd, buf, 0, len, st.size - len); fs.closeSync(fd); return buf.toString('utf8'); } catch { return ''; } }
const usageSeen = new Map(), usageCache = new Map();
function scanCodexUsage() {
  try {
    const dir = path.join(HOME, '.codex/sessions'); const cutoff = Date.now() - 8 * 864e5; const found = [];
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { const dm = p.match(/(\d{4})[\\/](\d{2})[\\/](\d{2})$/); if (!dm || Date.UTC(+dm[1], dm[2] - 1, +dm[3]) > cutoff - 864e5) walk(p); } else if (e.name.endsWith('.jsonl')) { const st = fs.statSync(p); if (st.mtimeMs > cutoff) found.push([st.mtimeMs, p]); } } };
    walk(dir); found.sort((x, y) => y[0] - x[0]);
    let best = null;
    for (const [mt, f] of found.slice(0, 10)) {
      const hit = usageCache.get(f);
      if (hit && hit.mt === mt) { if (hit.best && (!best || hit.best.ts > best.ts)) best = hit.best; continue; }
      const before = best; best = null;
      const lines = readTail(f, 512 * 1024).split('\n');
      for (let i = lines.length - 1; i >= 0; i--) {
        if (!lines[i].includes('"used_percent"')) continue;
        let o; try { o = JSON.parse(lines[i]); } catch { continue; }
        const rl = (o.payload && o.payload.rate_limits) || o.rate_limits;
        if (!rl || !rl.primary || rl.primary.used_percent == null) continue;
        const ts = Date.parse(o.timestamp) || 0;
        best = { ts, rl };
        break;
      }
      usageCache.set(f, { mt, best });
      if (before && (!best || before.ts > best.ts)) best = before;
    }
    for (const k of usageCache.keys()) if (!found.some(x => x[1] === k)) usageCache.delete(k);
    if (!best) return;
    const now = Date.now() / 1000, rl = best.rl, a = agents.codex;
    const keepLimit = a.usage && a.usage.limited && a.usage.seen > best.ts;
    a.usage = Object.assign({}, a.usage || {}, {
      five: rl.primary.resets_at < now ? 0 : rl.primary.used_percent / 100, fiveReset: rl.primary.resets_at,
      week: rl.secondary ? (rl.secondary.resets_at < now ? 0 : rl.secondary.used_percent / 100) : null, weekReset: rl.secondary && rl.secondary.resets_at,
      plan: rl.plan_type, seen: keepLimit ? a.usage.seen : best.ts, limited: keepLimit ? a.usage.limited : (rl.rate_limit_reached_type || (rl.primary.resets_at > now && rl.primary.used_percent >= 100)) ? 'Out of usage until ' + new Date(rl.primary.resets_at * 1000).toTimeString().slice(0, 5) : null,
    });
    emitAgent(a);
  } catch {}
}
setInterval(scanCodexUsage, 15000); scanCodexUsage();

// ---------- running agents ----------
const HAND_CAP = 2000; // characters (~500 tokens for typical English prose)
function trimReply(t) {
  t = String(t || '').replace(/\n{3,}/g, '\n\n').trim();
  if (t.length <= HAND_CAP) return t;
  const half = HAND_CAP / 2;
  return t.slice(0, half) + `\n\n[... ${t.length - HAND_CAP} characters trimmed by the board ...]\n\n` + t.slice(-half);
}
// Nothing from a project under NDA goes to a service the user did not approve for it.
function ndaStop(route,b){
  const cwd=b?.cwd,off='This project is under NDA, so that is off here.';
  if(route==='/extra')return nda.refuse(cwd,String(b.model||'').startsWith(LOCAL_PREFIX)?'local':String(b.provider),String(b.model||''));
  if(route==='/harness'&&b.text!==undefined)return nda.refuse(cwd,b.provider==='local'?'local':String(b.model||'').split(':')[0],String(b.model||''));
  if(route==='/connect'&&b.action==='chat')return nda.refuse(cwd,String(b.id||''),String(b.model||''));
  if(route==='/local-chat'&&nda.find(cwd)){let h='';try{h=new URL(b.base).hostname}catch{}return ['127.0.0.1','localhost','[::1]'].includes(h)?nda.refuse(cwd,'local',String(b.model||'')):off}
  if(route==='/learn'&&['ask','learn'].includes(b.action)&&nda.find(cwd)||route==='/versions'&&b.action==='upload'&&nda.find(cwd)||route==='/github/act'&&nda.find(b.id?pubReqs.find(r=>r.id===b.id)?.cwd:cwd))return off;
  return '';
}
function agentCwd(a) { const cfg = readCfg(); return a.cwd || (a.key === 'codex' ? cfg.codex_cwd : cfg.claude_cwd); }
// ---------- shared memory ----------
// One markdown file per project that both agents read at the start of a session and keep up to date.
// It lives in the folder both agents share (their common parent folder), or in board\memory when they share none.
const MEM_TEMPLATE = '# Orbitry shared memory\n\nShared by Codex and Claude Code. Keep it short: durable facts only, no chat history.\n\n## Project\n\n## Decisions\n\n## Conventions\n\n## Open tasks\n\n## Gotchas\n';
function memPath() {
  const a = path.resolve(agentCwd(agents.codex)).split(path.sep), b = path.resolve(agentCwd(agents.claude)).split(path.sep);
  let i = 0; while (i < a.length && i < b.length && a[i].toLowerCase() === b[i].toLowerCase()) i++;
  const common = a.slice(0, i).join(path.sep), home = os.homedir().toLowerCase();
  if (i >= 3 && common.toLowerCase() !== home && !home.startsWith(common.toLowerCase() + path.sep)) return place(common, 'ORBITRY.md');
  return path.join(HERE, 'memory', path.basename(agentCwd(agents.codex)).replace(/[^\w.-]+/g, '_') + '.md');
}
function memEnsure() { const p = memPath(); try { if (!fs.existsSync(p)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, MEM_TEMPLATE); } } catch {} return p; }
const memMtime = p => { try { return fs.statSync(p).mtimeMs; } catch { return 0; } };
function memRead() { const p = memEnsure(); let text = ''; try { text = fs.readFileSync(p, 'utf8'); } catch {} return { path: p, text, mtime: memMtime(p) }; }
let memWatched = null;
function memWatch() { const p = memPath(); if (p === memWatched) return; if (memWatched) fs.unwatchFile(memWatched); memWatched = p; fs.watchFile(p, { interval: 1500 }, () => emit(Object.assign({ t: 'memory' }, memRead()))); }
setTimeout(memWatch, 500); setInterval(memWatch, 10000);
function memNote(a) {
  const m = memRead(); a.memRun = m.mtime;
  if (a.sessionId && a.prefaced === a.sessionId) return a.memSeen && m.mtime > a.memSeen + 1 ? `[Shared memory ${m.path} was updated since your last turn; re-read it if it matters for this task.]\n\n` : '';
  const body = m.text.length > 1500 ? m.text.slice(0, 1500) + '\n...(cut; read the file only if you need the rest)' : m.text;
  return `[Shared memory for this project, also used by the other agent: ${m.path}\n--- begin ---\n${body.trim()}\n--- end ---\nWhen you learn something durable (a decision and why, a convention, a gotcha, an open task, a finished milestone), update that file in place with short bullets. Keep it under about 150 lines; remove what is no longer true. Do not log chat there.]\n\n`;
}

function preface(a, both, sharedId) {
  if(a.chatOnly)return "";
  return memNote(a) + preface0(a, both, sharedId);
}
function preface0(a, both, sharedId) {
  const other = a.key === 'codex' ? 'Claude Code' : 'Codex';
  const shared=both ? `[Also sent to ${other}. Task ${sharedId.slice(0,8)}. Start independent work immediately. While the plan is being written, inspect the task and run independent checks. Run orbitry-sync who with this message to get the lead; the lead runs plan <id> into parts; both run take <id> and done <id> <n>. Parts suit Codex (UI) or Claude (debugging/backend). User assignments override. Claim files before edits; tag handoffs with this ID.]\n\n` : "";
  const toolkit='[Optional math, units, time, text stats and RAM tools: node '+JSON.stringify(path.join(HERE,'model-tools.mjs'))+' help]\n';
  if (a.sessionId && a.prefaced === a.sessionId) {
    if(a.toolsSession===a.sessionId)return shared;
    a.toolsSession=a.sessionId;return toolkit+shared;
  }
  a.prefacePending = true;
  return toolkit+`[Orbitry in ${agentCwd(a)}. Be brief. Use orbitry-sync every turn (node ${JSON.stringify(path.join(fs.existsSync(path.join(ROOT,'orbitry-sync','sync.mjs'))?path.join(ROOT,'orbitry-sync'):place(path.join(HOME,'Documents','Codex'),'orbitry-sync'),'sync.mjs'))}). Claim tasks/files before edits. Log short handoffs. Only read ${path.join(ROOT,"notes.txt")} if needed. Append display paths/URLs to ${path.join(HERE,"show.txt")}. Never push/release. For approval append "push | <folder>" or "release | <folder> | <tag> | <title>" to ${path.join(HERE,"publish.txt")}.]\n\n` + shared;
}

// Keep large JPEGs out of chat snapshots and the model context.
const imageCache=path.join(HERE,'attachment-cache');
const validImages=x=>Array.isArray(x)&&x.length<=3&&x.every(u=>typeof u==='string'&&u.length<=5500000&&/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(u));
function cacheImages(images){
  return images.map(url=>{
    try{
      const bytes=Buffer.from(url.slice(url.indexOf(',')+1),'base64');
      const dest=path.join(imageCache,crypto.createHash('sha256').update(bytes).digest('hex')+'.jpg');
      fs.mkdirSync(imageCache,{recursive:true});
      if(fs.existsSync(dest)){const now=new Date();fs.utimesSync(dest,now,now)}
      else fs.writeFileSync(dest,bytes,{flag:'wx'});
      return dest;
    }catch{return null}
  });
}
async function expireImages(){
  const files=await fs.promises.readdir(imageCache).catch(()=>[]);
  for(const name of files){
    if(!/^[a-f0-9]{64}\.jpg$/.test(name))continue;
    const file=path.join(imageCache,name);
    try{if(Date.now()-(await fs.promises.stat(file)).mtimeMs>30*86400000)await fs.promises.unlink(file)}catch{}
  }
}
expireImages();setInterval(expireImages,86400000).unref();
function send(a, prompt, shown, opts = {}) {
  a.later ||= [];
  if ((a.proc || a.paused) && a.later.length >= 10) { addMsg(a,{role:'note',text:'10 messages are already queued. Wait for the next turn.'}); return; }
  const job = {prompt, images:opts.images||[], typed:String(shown||''), source:opts.source||'desktop'};
  if(opts.said)job.said=opts.said;if(opts.chat)job.chat=opts.chat;if(opts.older)job.older=opts.older;
  if(opts.paired)job.paired=true;
  if(opts.guide)job.guide=true;
  if(opts.team)job.team=true;
  if(opts.about)job.about=true;
  if(Array.isArray(opts.folders)&&opts.folders.length)job.folders=opts.folders;
  if(opts.unified)Object.assign(job,{unified:true,paired:opts.paired,retried:opts.retried,sharedId:opts.sharedId,folder:agentCwd(a),permission:a.permission,chatOnly:!!a.chatOnly});
  if (job.source==='discord') job.model = discordModel(a.key);
  clearSuggestion(a);
  job.msgId = addMsg(a, { role: 'user', text: shown, sharedId:opts.sharedId, thumbs: opts.thumbs || undefined, fullPaths:opts.fullPaths, note: opts.note || (opts.source==='phone' ? 'From your phone' : job.images.length ? 'You · '+job.images.length+' image'+(job.images.length===1?'':'s') : null), queued: !!a.proc || !!a.paused }).id;
  if (a.proc || a.paused) { if (a.queue) a.later.push(job); else a.queue = job; if (opts.force) return forceNow(a, job); emitAgent(a); return; }
  start(a,job,'chat',opts.pc===true);
}

const STEER_NOTE = '[The user sent this while you were working. Reply to it in your very next message, briefly, before any more tool calls. If it changes the task, follow it; otherwise continue after replying.]\n\n';
// Force send (Ctrl+Enter): interrupt the running turn and run this job next; the rest of the queue keeps its order.
function forceNow(a, job) {
  if (a.queue && a.queue !== job) (a.later ||= []).unshift(a.queue);
  a.later = (a.later || []).filter(j => j !== job); a.queue = job; a.paused = false;
  const m = hist[a.key].find(x => x.id === job.msgId); if (m) { m.note = (m.note || 'You') + ' · force sent'; updMsg(a, m); }
  if (!a.proc) { const q = nextJob(a); emitAgent(a); if (q) start(a, q); return; }
  a.forceNext = true; a.stopping = true; emitAgent(a); stopProcess(a.proc);
}

const KEEP_NOTE = 'Keep every rule and preference the user gave, decisions and why, names, file paths, test results that matter, the current state, and everything still open.';
const COMPACT_PROMPT = 'The user asked to compact this conversation. Write a complete handoff summary so a fresh thread can continue the work without this history: the goal, decisions made and why, files created or changed (with paths), commands and test results that matter, the current state, and open tasks or risks. Use short headings and bullets. Do not run tools or change files.';

// 'Auto' effort: medium for ordinary messages, high for long ones; an explicit choice always wins.
const autoEffort = (a, prompt) => { if (a.effort && a.effort !== 'auto') return a.effort; const n = (a.lastTyped != null ? a.lastTyped : prompt).length; return n < 600 ? 'low' : n > 3000 || /(audit|debug|refactor|architect|investigate)/i.test(prompt) && n > 300 ? 'high' : 'medium'; };
function start(a, job, kind = 'chat', pcOnce = false) {
  const cfg=readCfg(), isCodex=a.key==='codex', cwd=agentCwd(a);
  if(job.unified && (blockedUntil(a)||job.retried&&(agentCwd(a)!==job.folder||a.permission!==job.permission||!!a.chatOnly!==job.chatOnly))){
    const m=hist[a.key].find(x=>x.id===job.msgId);
    if(m){m.queued=false;updMsg(a,m);}
    if(blockedUntil(a))quotaFallback(a,job);
    else addMsg(a,{role:'note',text:'Fallback cancelled because workspace settings changed.'});
    const q=nextJob(a);emitAgent(a);if(q)start(a,q);return;
  }
  let {prompt,source,typed}=job;
  // Past 250K: summarize and continue in a fresh Claude session instead of resending a huge history.
  if (source !== 'discord' && !isCodex && kind==='chat' && a.sessionId && a.ctx?.used>=250000 && !job.compacted) {
    if(a.queue)(a.later||=[]).unshift(a.queue); a.queue={...job,compacted:true};
    addMsg(a,{role:'note',text:'Over 250K context: summarizing, then continuing in a new chat with that summary.'});
    return start(a,{prompt:COMPACT_PROMPT,source,typed:''},'summary');
  }
  a.lastTyped=typed; a.lastJob={...job,kind};
  if (job.msgId) { const m = hist[a.key].find(x => x.id === job.msgId); if (m?.queued) { m.queued = false; updMsg(a, m); } }
  const policy=runPolicy(a,source,autoEffort(a,prompt),{[a.key]:job.model||DISCORD_MODELS[a.key]});
  // local:<model> runs this agent's own harness (tools, edits, approvals) on a llama.cpp model via the local gateway.
  if(String(policy.model||'').startsWith(LOCAL_PREFIX)){
    const ls=localSpec(policy.model);
    if(ls){policy.model=ls.id;policy.local={id:ls.id,base:'http://127.0.0.1:'+LOCAL_PORT,key:LOCAL_KEY,ctx:ls.ctx};if(['xhigh','max'].includes(policy.effort))policy.effort='high';}
    else{addMsg(a,{role:'note',text:policy.model.slice(LOCAL_PREFIX.length)+' is not installed, so this turn uses the default model.'});policy.model='';}
  }
  if(job.guide&&kind==='chat')policy.guide=true;
  const isolated=policy.discord && kind==='chat';
  policy.chat = !!a.chatOnly && kind==='chat' && !policy.discord;
  if(kind==='chat'&&!policy.discord)prompt=(job.about?ABOUT+'\n\n':'')+nameHint()+learnedFor(a,job)+prompt+(job.older||'');
  if (policy.chat) { policy.full=false; prompt='[Chat only: answer directly like a chat assistant. Do not read, edit or run anything on this PC.]\n\n'+prompt; }
  // Rewind checkpoint: snapshot the project files as this turn starts (background, ~0.3s; the agent needs longer than that to edit anything).
  let turn;
  if(kind==='chat'&&!policy.chat&&job.msgId){
    const m=hist[a.key].find(x=>x.id===job.msgId);
    if(m){
      const before=ckpt.snapshot(cwd,a.key+' #'+m.id);
      turn={cwd,before};
      before.then(h=>{if(h&&!m.ckpt&&hist[a.key].includes(m)){m.ckpt=h;m.ckptCwd=cwd;updMsg(a,m)}});
    }
  }
  if(!isolated && kind==='chat' && !a.sessionId && a.draft){
    const handoff=hmeta.drafts[a.draft]?.handoff;
    if(handoff)prompt='[Subchat handoff. Background only. Follow the new request below.]\n'+handoff+'\n[End handoff]\n\n'+prompt;
  }
  if (!isolated && kind==='chat' && !a.sessionId && a.carry) {
    prompt='[Summary of the earlier thread]\n\n'+a.carry+'\n\n---\n\n'+prompt; a.carry='';
  }
  // Keep messages sent by phone and Discord separate from a local one-turn full-access grant.
  if (kind!=='chat') { policy.full=false; policy.mode='ask'; }
  if (policy.full) a.permission = a.previousPermission || 'ask';
  a.kind=kind; a.discordRun=policy.discord;
  // Permission belongs to this immediate desktop request, never a saved job or retry.
  if (pcOnce && kind==='chat' && !policy.chat && source==='desktop') {
    try { fs.rmSync(pcStopFile(a), { force: true }); } catch {}
    policy.pc = { mcp: path.join(HERE, 'pc-mcp.mjs'), agent: a.key, stop: pcStopFile(a), name: a.pcName || '' };
    prompt = PC_NOTE + prompt;
  }
  // Ask/plan/to-do cards: only for desktop chat turns where the user is at the screen.
  if (kind==='chat' && !policy.chat && !policy.discord && source==='desktop')
    policy.tools = { mcp: path.join(HERE, 'orbitry-tools.mjs'), url: `http://127.0.0.1:${PORT}/agent-tool`, key: TOOLS_KEY, agent: a.key, noPlan: !!job.team }; // A team has its own question about the plan. Two would look as if it got stuck.
  if(kind==='chat'&&!policy.chat&&!policy.discord&&source==='desktop'){policy.more=moreFolders(job.folders,cwd);if(!isCodex&&!nda.find(cwd))policy.links=mcp.claude();else if(isCodex){policy.link=harness.share.bridgeNow(cwd);if(policy.link)policy.link.permit=(t,input)=>new Promise(yes=>{if(a.run?.policy!==policy)return yes({allow:false,reason:'This turn has ended.'});requestApproval(a,'link'+crypto.randomUUID(),t.id,JSON.stringify(input,null,2).slice(0,6000),ok=>yes({allow:ok}))})}}
  const options={policy,cwd,images:kind==='chat'?job.images||[]:[],session:isolated ? null : a.sessionId,autoCompact:a.autoCompact,trim:trimOn,kind,extra:splitArgs(cfg.claude_args),shared:named(typed)};
  const memDir=path.dirname(memPath());
  if (!isolated && memDir===path.join(HERE,'memory')) {
    options.memDir=memDir;
    options.extra.push('--add-dir',memDir);
  }
  const exe=isCodex?cfg.codex_exe:cfg.claude_exe;
  const args=isCodex?['app-server',...splitArgs(cfg.codex_args)]:claudeArgs(options);
  let p;
  try {
    if (!fs.statSync(cwd).isDirectory()) throw Error('Select an existing project folder.');
    {const no=policy.discord&&nda.find(cwd)?'This project is under NDA, so it cannot be used from Discord.':nda.refuse(cwd,policy.local&&!isCodex?'local':a.key,policy.local?.id);if(no)throw Error(no)}
    const env={...cliEnv(),MCP_TOOL_TIMEOUT:'3600000',...shellEnv};
    if(!isCodex&&!policy.local)freshEnv(env,a.autoCompact); // Also in the middle of a long task. Codex gets the same number in its settings.
    if(policy.local&&!isCodex){const id=policy.local.id;delete env.ANTHROPIC_API_KEY;Object.assign(env,{ANTHROPIC_BASE_URL:policy.local.base,ANTHROPIC_AUTH_TOKEN:policy.local.key,ANTHROPIC_MODEL:id,
      ANTHROPIC_DEFAULT_HAIKU_MODEL:id,ANTHROPIC_DEFAULT_SONNET_MODEL:id,ANTHROPIC_DEFAULT_OPUS_MODEL:id,CLAUDE_CODE_SUBAGENT_MODEL:id,CLAUDE_CODE_MAX_CONTEXT_TOKENS:String(policy.local.ctx),
      CLAUDE_CODE_MAX_OUTPUT_TOKENS:'8192',ENABLE_CLAUDEAI_MCP_SERVERS:'false',CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1'});}
    p=spawn(exe,args,{cwd,env,windowsHide:true});
  } catch(e) {
    a.state='error'; a.stateText='Cannot start'; a.discordRun=false;
    addMsg(a,{role:'error',text:'Cannot start '+a.name+' in '+cwd+'. '+e.message}); emitAgent(a);
    if(policy.discord)dsay(AG[a.key]+' could not start. Check the project folder in Orbitry.');
    return;
  }
  Object.assign(a,{proc:p,computerUse:!!policy.pc,ram:0,started:Date.now(),tokens:0,reply:'',stopping:false,limitMsg:null,errTail:'',lastErr:'',
    turn:++seq,state:'working',stateText:'Working',activity:'',liveModel:policy.model||''});
  const activeMessage = job.msgId && hist[a.key].find(m=>m.id===job.msgId);
  if (activeMessage) { activeMessage.current=true; updMsg(a,activeMessage); }
  const r=a.run={turn,policy,isolated,cur:null,streamed:new Set(),cmds:new Map(),approvals:new Map(),finished:false};
  const ask=(id,title,details,answer,cmd)=>requestApproval(a,id,title,details,answer,cmd);
  emitAgent(a);
  p.on('error',e=>{a.errTail=clean(e.message);});
  p.stdin.on('error',()=>{});
  readline.createInterface({input:p.stderr}).on('line',l=>{a.errTail=(a.errTail+l+'\n').slice(-2000);});
  const line=isCodex?codexTurn(p,options,prompt,{
    ask, item:id=>r.cmds.get(id)?.text,
    started:(id,model)=>{a.liveModel=model||'';saveSession(a,id);emitAgent(a);},
    notify:(method,data)=>codexNotification(a,method,data),
    fail:error=>{r.failed=true;codexError(a,error);}, done:()=>{r.finished=true;}
  }):claudeTurn(p,prompt,ask,m=>claudeEvent(a,m),options.images,trimOn?x=>trimNote(a,x):null);
  // Only steer ordinary local chat turns (not compaction/summary, not chat-only or phone/Discord policies).
  r.stopSub=id=>line.stopSub?.(id,r.tasks?.get(id));
  if(kind==='chat' && !policy.chat && !policy.discord && (job.source||'desktop')==='desktop') r.steer=line.steer;
  readline.createInterface({input:p.stdout}).on('line',l=>{
    if(a.proc!==p||!l.trim())return;
    let msg; try{msg=JSON.parse(l);}catch{a.errTail=(a.errTail+l+'\n').slice(-2000);return;}
    try{line(msg);}catch(e){a.errTail=clean(e.message);r.failed=true;stopProcess(p);}
  });
  closeAfterExit(p);
  p.on('close',()=>{policy.links?.done();policy.link?.done()});
  p.on('close',code=>{
    if(a.proc!==p)return;
    for(const entry of r.approvals.values())dismissApproval(a,entry,false,false);
    if(!a.stopping && !r.finished && !r.failed && code===0)a.errTail='The provider closed without a final result.';
    onExit(a,p,r.finished&&!r.failed?0:code||1);
  });
}

// ---------- always-allow rules (per project, per agent) ----------
// A rule allows one program (npm, git, python...) or one tool (Edit, Write...) in one project folder.
// Risky programs are only ever remembered as the exact command.
const RULES_FILE=path.join(HERE,'allow-rules.json');
let allowRules={}; try{allowRules=JSON.parse(fs.readFileSync(RULES_FILE,'utf8'))||{};}catch{}
// Always allow covers every command of that agent in that project, except risky ones,
// which keep asking: deleting files, git push/reset/clean, disk, registry, permissions and shutdown.
// Also: git push/reset/clean/checkout -- / rebase (even with -C dir), publishing, encoded or downloaded-and-run scripts,
// registry hives, Defender/firewall, and overwriting files with > or Set-Content outside a pipe to a log.
// File paths an edit request touches (Claude JSON input or Codex change list).
function editPaths(details){
  const out=[],re=/"(?:file_path|notebook_path|path)"\s*:\s*"((?:[^"\\]|\\.)+)"/g;let m;
  while((m=re.exec(details||'')))try{out.push(JSON.parse('"'+m[1]+'"'));}catch{}
  return out;
}
const READ_TOOLS=new Set(['Read','Grep','Glob','LS','NotebookRead']),EDIT_TOOLS=new Set(['Edit','Write','MultiEdit','NotebookEdit']);
const inside=(file,dir)=>(file+path.sep).startsWith(dir+path.sep);
function ruleFor(title,cmd,details,cwd){
  cmd=String(cmd||'').trim();
  if(!cmd){
    // Reading and searching are remembered for the tool everywhere.
    if(READ_TOOLS.has(title))return {id:'tool:'+title,label:title};
    // Edits outside the project are remembered per folder (never a whole drive), not by the project-wide tool rule.
    const root=path.resolve(cwd||'.').toLowerCase();
    const outside=editPaths(details).map(f=>path.resolve(cwd||'.',f).toLowerCase()).filter(f=>!inside(f,root));
    if(outside.length){
      let dir=path.dirname(outside[0]);
      for(const f of outside)while(!inside(f,dir)&&path.dirname(dir)!==dir)dir=path.dirname(dir);
      if(EDIT_TOOLS.has(title)&&path.dirname(dir)!==dir&&outside.every(f=>inside(f,dir)))
        return {id:'dir:edit|'+dir,files:outside,label:'edits in '+path.basename(dir)};
      return {id:'exact:'+title+'|'+outside.join('|'),label:'this edit outside the project'};
    }
    return {id:'tool:'+title,label:title};
  }
  if(RISKY.test(cmd))return {id:'exact:'+cmd,label:'this command'};
  return {id:'all-commands',label:'commands'};
}
function ruleKey(a){return a.key+'|'+path.resolve(agentCwd(a)).toLowerCase();}
// An edit is covered by its exact rule or by any remembered folder that contains every file it touches.
function ruleAllowed(list,rule){
  return list.includes(rule.id)||!!rule.files&&rule.files.every(f=>list.some(r=>r.startsWith('dir:edit|')&&inside(f,r.slice(9))));
}
function requestApproval(a,id,title,details,answer,cmd) {
  const requests=a.run.approvals;
  if (!title) {
    const current=requests.get(id);
    if (current) dismissApproval(a,current,false,false);
    return;
  }
  if (a.run.policy.chat || a.stopping || requests.has(id)) return answer(false);
  if(cmd&&closedCommand(cmd,{cwd:agentCwd(a)})){addMsg(a,{role:'note',text:'Refused: this would open private files.'});return answer(false)}
  if(a.run.policy.pc&&/^mcp__orbitry-pc__/.test(title))return answer(true); // The user confirmed this one task.
  const link=/^mcp__(.+?)__/.exec(title)?.[1];if(link&&mcp.names().includes(link)&&(mcp.free(link)||harness.every()==='all')&&a.run.policy.source!=='discord'&&!nda.find(agentCwd(a)))return answer(true); // A connector you said need not ask.
  const rule=ruleFor(title,cmd,details,agentCwd(a));
  if (a.run.policy.source!=='discord' && (cmd&&harness.every()==='all' || rule.id==='all-commands'&&(harness.every()||chatEvery(a)) || ruleAllowed(allowRules[ruleKey(a)]||[],rule))) { autoNote(a,rule.label); if(!cmd)return answer(true); return void care.guard(agentCwd(a),cmd,a.name).catch(()=>{}).then(()=>answer(true)); }
  const key=crypto.randomUUID(), view={key,agent:a.key,title:clean(title,150),details:clean(details,12000),cwd:agentCwd(a),source:a.run.policy.source,rule:rule.label,command:rule.id==='all-commands',cmd:!!cmd};
  const request={id,key,view,answer,rule};
  requests.set(id,request); approvalViews.set(key,view);
  request.timer=setTimeout(()=>dismissApproval(a,request,false),5*60*1000);
  emitLocal({t:'approval',view}); emitAgent(a);
}
function dismissApproval(a,entry,allow,reply=true) {
  if(a.run?.approvals.get(entry.id)!==entry)return;
  a.run.approvals.delete(entry.id); approvalViews.delete(entry.key); clearTimeout(entry.timer);
  if(reply && !a.stopping)entry.answer(allow);
  emitLocal({t:'dismiss',key:entry.key}); emitAgent(a);
}

function agentText(a, text, msgId) {
  if (!text || !text.trim()) return;
  addMsg(a, { role: 'agent', text, mid: msgId });
  a.reply += (a.reply ? '\n\n' : '') + text;
}

function saveSession(a, id) {
  if (a.run?.isolated || !id || typeof id!=='string') return;
  if(a.prefacePending) { a.prefaced=id; a.toolsSession=id; a.prefacePending=false; persist(); }
  if(id===a.sessionId)return;
  if(chatEvery(a))(a.everyIn||=new Set()).add(id);
  if(a.draft) {
    for(const map of [hmeta.names,hmeta.pinned,hmeta.hidden,hmeta.parents]) {
      if(Object.hasOwn(map,a.draft)){ map[id]=map[a.draft]; delete map[a.draft]; }
    }
    delete hmeta.drafts[a.draft]; a.draft=null; saveNames();
  }
  a.sessionId=id; writeText(a.sessFile,id); emitAgent(a); emit({t:'sessions'});
}

// The changed lines of an edit, kept with its step so the chat can show them.
const codeOf = d => d ? { add: d.add, del: d.del, diff: clean(d.diff, 12000) } : {};
function codexDiff(changes) {
  const text = (changes || []).map(ch => {
    const kind = ch.kind?.type || ch.kind, d = String(ch.diff || '').replace(/\r\n/g, '\n').replace(/\n$/, '');
    const body = d.includes('@@ ') ? d.slice(d.indexOf('@@ ')) : kind === 'add' || kind === 'delete' ? '@@ -' + (kind === 'add' ? '0,0 +1 @@\n' : '1 +0,0 @@\n') + d.split('\n').map(l => (kind === 'add' ? '+' : '-') + l).join('\n') : '';
    return body && ((changes.length > 1 ? 'diff --git a/' + ch.path + ' b/' + ch.path + '\n' : '') + body);
  }).filter(Boolean).join('\n');
  const n = c => text.split('\n').filter(l => l[0] === c).length;
  return text ? { add: n('+'), del: n('-'), diff: text } : null;
}
// Subagents that a full agent starts by itself, each with its own chat and a way to stop only that one.
function subsOf(a) {
  const r = a.run;
  return r.subs ??= createSubs(a.key, view => {
    if (!helpers.has(view.id)) { helpers.set(view.id, { view, stop: () => r.stopSub?.(view.id.slice(4)) }); while (helpers.size > 60) helpers.delete(helpers.keys().next().value); }
    emitLocal({ t: 'helper', helper: view });
  });
}
function claudeEvent(a, o) {
  const r = a.run;
  claudeSubs(subsOf(a), r.tasks ??= new Map(), o);
  if (o.type === 'stream_event' && o.parent_tool_use_id) return; // A subagent's words belong in its own chat.
  switch (o.type) {
    case 'system': if (o.subtype === 'compact_boundary') freshNote(a, freshOf(o)); else if (o.subtype === 'init') { a.liveModel = o.model || ''; saveSession(a, o.session_id); emitAgent(a); } break;
    case 'stream_event': {
      const e = o.event || {};
      if (e.type === 'message_start') r.msgId = e.message && e.message.id;
      else if (e.delta?.type === 'thinking_delta') emit({ t: 'think', agent: a.key, text: String(e.delta.thinking || '') });
      else if (e.content_block?.type === 'thinking') emit({ t: 'think', agent: a.key, text: '\n\n' });
      else if (e.type === 'content_block_start' && e.content_block && e.content_block.type === 'text') { r.cur = addMsg(a, { role: 'agent', text: '', mid: r.msgId, streaming: true }); r.streamed.add(r.msgId); }
      else if (e.type === 'content_block_delta' && e.delta && e.delta.type === 'text_delta' && r.cur) { r.cur.text += e.delta.text; emit({ t: 'delta', agent: a.key, id: r.cur.id, text: e.delta.text }); }
      else if (e.type === 'content_block_stop' && r.cur) { r.cur.streaming = false; if (r.cur.text.trim()) a.reply += (a.reply ? '\n\n' : '') + r.cur.text; updMsg(a, r.cur); r.cur = null; }
      break;
    }
    case 'assistant': {
      const m = o.message || {};
      for (const c of m.content || []) {
        if (c.type === 'text' && !o.parent_tool_use_id && !r.streamed.has(m.id)) agentText(a, c.text, m.id);
        else if (c.type === 'tool_use') {
          const inp = c.input || {}; let arg = inp.file_path || inp.command || inp.pattern || inp.description || inp.url || inp.query || '';
          if (typeof arg === 'string') arg = arg.split(ROOT + path.sep).join('').split(ROOT).join('');
          const files = inp.file_path && /^(Edit|Write|NotebookEdit)$/.test(c.name) ? [inp.file_path] : [];
          r.cmds.set(c.id, addCmd(a, { kind:c.name, ...(o.parent_tool_use_id?{child:true}:{}), files, text:c.name+(arg?'  '+arg:''), ...codeOf(editDiff(c.name, inp, agentCwd(a))) }));
        }
      }
      if(m.usage&&m.id){
        const seen=r.claudeMeter??=new Map(),n=claudeUsage(m.usage),prev=seen.get(m.id)||0;
        if(n>prev){a.tokens+=n-prev;seen.set(m.id,n)}
      }
      break;
    }
    case 'user': {
      const m = o.message || {};
      for (const c of Array.isArray(m.content) ? m.content : []) if (c.type === 'tool_result') {
        const cmd = r.cmds.get(c.tool_use_id);
        const detail = Array.isArray(c.content) ? c.content.map(x => x.text || '').join('') : String(c.content || '');
        if(cmd && (c.is_error || /^(Bash|PowerShell|WebSearch|Grep|Glob)$/i.test(cmd.kind))) output(cmd,detail);
        endCmd(a, cmd, c.is_error ? 'error' : 'ok', c.is_error ? detail.slice(0, 700) : null);
      }
      updateActivity(a);
      break;
    }
    case 'rate_limit_event': {
      const i = o.rate_limit_info || {}, w = i.unifiedWindows || {};
      const u = {};
      if (w.five_hour) { u.five = w.five_hour.utilization; u.fiveReset = w.five_hour.resetsAt; } else if (i.rateLimitType === 'five_hour' && i.utilization != null) { u.five = i.utilization; u.fiveReset = i.resetsAt; }
      if (w.seven_day) { u.week = w.seven_day.utilization; u.weekReset = w.seven_day.resetsAt; }
      u.limited = i.status === 'rejected' ? 'Limit reached' : null;
      u.rejectedReset=u.limited?(i.resetsAt||Date.now()+300000):null;
      if(u.limited&&a.proc)a.limitMsg=u.limited;
      setUsage(a, u);
      break;
    }
    case 'result': {
      saveSession(a, o.session_id);
      a.tokens=claudeUsage(o.usage)||a.tokens;
      const message=String(o.result||o.subtype||'');
      if((o.is_error||/^(?:you.ve |you have )?hit your /i.test(message))&&/hit your .{0,30}limit|out of usage credits|rate limit exceeded|usage limit reached/i.test(message)) {
        a.limitMsg=clean(message,250); r.failed=true;
        setUsage(a,{limited:a.limitMsg,rejectedReset:blockedUntil(a)||Date.now()+300000});
      } else if(o.is_error) { r.failed=true; a.lastErr=clean(message,700); }
      else if(!a.reply && o.result && a.kind!=='compact')agentText(a,o.result); // /compact's result is not a reply; a note says it worked
      r.finished=!r.failed;
      emitAgent(a);
      break;
    }
  }
}

// Output stays in memory and is sent only to the desktop, never written to history.json.
const outputs=new Map();
function output(c,text) {
  if(!c || !text)return;
  const value=clean(text,8000);
  if(!value || value===outputs.get(c.id)) return;
  outputs.set(c.id,value);
  if(outputs.size>80) outputs.delete(outputs.keys().next().value);
  emitLocal({t:'output',id:c.id,text:value});
}
// One line for each turn that counts up.
function trimNote(a, x) {
  const r = a.run; if (!r) return; const old = r.trimNote, trim = { n: (old?.trim.n || 0) + x.n, tokens: (old?.trim.tokens || 0) + x.tokens };
  const text = 'Shortened ' + trim.n + ' long result' + (trim.n > 1 ? 's' : '') + (trim.tokens ? ', about ' + fmtK(trim.tokens) + ' tokens less to re-read.' : '.');
  if (old) { Object.assign(old, { trim, text }); updMsg(a, old); } else r.trimNote = addMsg(a, { role: 'note', text, trim });
}
// The model wrote itself a short note and carried on with that instead of the whole conversation.
function freshNote(a, f = {}) {
  const last = hist[a.key].at(-1); if (a.key === 'codex' && last?.fresh && Date.now() - last.time < 3000) return; // Codex may say it twice.
  addMsg(a, { role: 'note', text: 'Fresh start. Older messages are now a short note' + (f.from && f.to ? ': ' + fmtK(f.from) + ' became ' + fmtK(f.to) + ' tokens.' : '.'), fresh: f });
}
function codexNotification(a, method, data) {
  const r=a.run, item=data.item||{};
  codexSubs(subsOf(a),r.tasks??=new Map(),method,data,data.child);
  // A subagent's words belong in its own chat. Its commands and edits are also listed with the others.
  if(data.child&&(!/^item\/(started|completed|commandExecution\/outputDelta|fileChange\/outputDelta)$/.test(method)||/^(agentMessage|reasoning|contextCompaction|collabAgentToolCall|subAgentActivity)$/.test(item.type||'')))return;
  if(method==='thread/compacted'||method==='item/completed'&&item.type==='contextCompaction')return freshNote(a);
  // The summary Codex shares, never its raw reasoning.
  if(method==='item/reasoning/summaryTextDelta')return emit({t:'think',agent:a.key,text:String(data.delta||'')});
  if(method==='item/reasoning/summaryPartAdded')return emit({t:'think',agent:a.key,text:'\n\n'});
  if(method==='item/agentMessage/delta') {
    let msg=r.streamedMessages?.get(data.itemId);
    if(!msg) {
      msg=addMsg(a,{role:'agent',text:'',mid:data.itemId,streaming:true});
      (r.streamedMessages??=new Map()).set(data.itemId,msg);
    }
    msg.text+=data.delta;
    emit({t:'delta',agent:a.key,id:msg.id,text:data.delta});
    return;
  }
  if(method==='thread/tokenUsage/updated') {
    a.tokens+=codexUsage(r.codexMeter??={},data.tokenUsage);
    return;
  }
  if (method==='item/commandExecution/outputDelta'||method==='item/fileChange/outputDelta') {
    const c=r.cmds.get(data.itemId);
    if(c) {
      c.live=((c.live||'')+data.delta).slice(-8000);
      if(!c.ticker)c.ticker=setTimeout(()=>{c.ticker=null;output(c,c.live)},160);
    }
    return;
  }
  if(method!=='item/started' && method!=='item/completed')return;
  const completed=method==='item/completed';
  if(item.type==='agentMessage' && completed){
    const m=r.streamedMessages?.get(item.id);
    if (m) {
      m.text=item.text||m.text; m.streaming=false; updMsg(a,m); r.streamedMessages.delete(item.id);
      if (m.text.trim())a.reply+=(a.reply?'\n\n':'')+m.text;
    } else agentText(a,item.text,item.id);
    return;
  }
  // Only public tool events, not private model reasoning or raw protocol traffic.
  const tool=codexTool(item);
  if(!tool)return;
  let c=r.cmds.get(item.id);
  if(!c) {
    c=addCmd(a,data.child?{...tool,child:true}:tool); r.cmds.set(item.id,c);
    Object.defineProperties(c,{live:{value:'',writable:true},ticker:{value:null,writable:true}});
  }
  if(!completed)return;
  c.text=clean(tool.text); if(tool.files)c.files=tool.files; if(item.type==='fileChange')Object.assign(c,codeOf(codexDiff(item.changes)));
  const problem=['failed','declined','denied','cancelled'].includes(item.status)||item.success===false||item.exitCode!=null&&item.exitCode!==0,none=item.type==='commandExecution'&&noHits(item.command,item.exitCode,item.aggregatedOutput||c.live);
  const detail=item.aggregatedOutput || item.error?.message || item.failure ||
    (item.type==='fileChange'?item.changes?.map(ch=>ch.path+'\n'+(ch.diff||'')).join('\n'):null) ||
    (item.type==='webSearch'?item.results?.map(h=>[h.title,h.url].filter(Boolean).join(' ')).join('\n'):null) || c.live;
  if(item.exitCode!=null)c.exitCode=item.exitCode;
  if(Number.isFinite(item.durationMs))c.elapsed=item.durationMs;
  output(c,detail);
  const reason=item.status==='declined'?'Permission declined':(item.error?.message || item.failure || detail || 'The tool failed. Open the project folder and check its permissions.');
  endCmd(a,c,problem&&!none?'error':'ok',problem&&!none?String(reason).slice(-700):'');
  updateActivity(a);
}
function updateActivity(a) {
  a.activity=[...a.run.cmds.values()].reverse().find(c=>c.status==='running')?.text||'';
  emitAgent(a);
}
function codexError(a, msg) {
  msg = msg || 'Codex reported an error.';
  // The Codex app (or another Codex window) has this thread open, so it cannot be resumed here.
  // Continue in a new thread that starts with the recent conversation instead of failing.
  if (/already has an active writer/i.test(msg) && a.sessionId && a.lastJob?.kind === 'chat' && !a.writerRetry) { a.writerRetry = a.lastJob; return; }
  if (msg === a.lastErr) return; a.lastErr = msg;
  const exhausted=/usage limit|insufficient_quota|out of usage credits/i.test(msg);
  if(!exhausted||!a.lastJob?.unified)addMsg(a, { role: 'error', text: msg });
  if (exhausted) {
    a.limitMsg = msg;
    const at = (msg.match(/try again at ([^.]+?)\.?$/i) || msg.match(/try again at ([0-9: ]+[AP]M)/i) || [])[1];
    setUsage(a, { limited: 'Out of usage' + (at ? ' until ' + at.trim() : ''), rejectedReset:blockedUntil(a)||Date.now()+300000 });
  }
}

function onExit(a, p, code) {
  if (a.proc !== p) return;
  // Queue the end checkpoint before a following turn can start.
  const turn=a.run?.turn;
  const answer=hist[a.key].findLast(m=>m.role==='agent'&&m.time>=a.started);
  if(turn&&answer&&!a.writerRetry){
    const end=ckpt.snapshot(turn.cwd,a.key+' end #'+answer.id);
    Promise.all([turn.before,end]).then(async([before,after])=>{
      if(!before||!after)return;
      const data=await ckpt.between(turn.cwd,before,after);
      if(!data.files?.length||!hist[a.key].includes(answer))return;
      answer.edits=sourceSummary({cwd:turn.cwd,before,after},data.files);
      updMsg(a,answer);
    }).catch(e=>console.warn('Turn changes unavailable',e.message));
  }
  const info = { was: a.discordRun, reply: a.reply, err: a.errTail, stopping: a.stopping, limit: a.limitMsg, code, kind: a.kind, started: a.started };
  info.dcMsg = a.dcMsg; info.dcCreating = a.dcCreating; info.error = a.lastErr; info.channel = a.dcChannel;
  a.discordRun = false;
  onExit0(a, p, code);
  flushState();
  if (info.was) discordFinished(a, info).catch(() => {});
}
function onExit0(a, p, code) {
  a.memSeen = memMtime(memPath()); if(a.follow?.file && !a.run?.isolated)a.follow.pos=fileSize(a.follow.file);
  if (a.proc !== p) return;
  a.proc = null; a.computerUse = false;
  a.run?.helper?.abort();
  const r = a.run || { cmds: new Map() };
  for (const m of hist[a.key]) if (m.current) {
    delete m.current;
    if (a.stopping) m.stopped=true;
    updMsg(a,m);
  }
  for (const c of r.cmds.values()) endCmd(a, c, a.stopping ? 'stopped' : 'ended');
  r.subs?.endAll(a.stopping || code ? 'stopped' : 'done');
  for(const m of r.streamedMessages?.values()||[]) {m.streaming=false;updMsg(a,m);}
  if (r.cur) { r.cur.streaming = false; updMsg(a, r.cur); }
  a.activity = '';
  if(a.kind==='chat'&&a.lastTyped&&!r.policy?.discord&&code===0){
    activity.push(usageEntry(a.key,a.liveModel||a.model||'',a.sessionId||a.draft,path.basename(agentCwd(a)),a.started,a.lastTyped,a.reply,a.tokens));activity.at(-1).duration=Date.now()-a.started;activity.at(-1).effort=r.policy?.effort||'';if(a.tokens)activity.at(-1).meter=2;
    saveActivity();
  }
  a.liveModel='';const kind = a.kind; a.kind = 'chat';
  if (kind === 'summary' && !a.stopping) { // Codex compaction: keep the summary, start a fresh thread next time
    if (code === 0 && a.reply.trim()) {
      a.carry = a.reply.trim(); a.sessionId = null; writeText(a.sessFile, ''); a.ctx = { used: 0, window: a.ctx ? a.ctx.window : 0, pct: 0, cats: [], at: Date.now(), note: 'Fresh thread. The summary is sent with your next prompt.' };
      addMsg(a, { role: 'note', text: `Compacted. Codex will start a fresh thread, and the summary (${fmtK(Math.round(a.carry.length / 4))} tokens est.) goes with your next prompt.` });
      a.state = 'done'; a.stateText = 'Compacted';
    } else { addMsg(a, { role: 'error', text: 'Compaction failed: ' + (a.limitMsg || a.errTail.trim().slice(-400) || 'exit ' + code) }); a.state = 'error'; a.stateText = 'Error'; }
    const q = nextJob(a); emitAgent(a); if (q) start(a, q); return;
  }
  if (kind === 'compact' && !a.stopping && code === 0) addMsg(a, { role: 'note', text: 'Context compacted.' });
  if (a.stopping) { addMsg(a, { role: 'note', text: a.forceNext ? 'Interrupted to send your queued message now.' : 'Stopped by you.' }); a.state = 'stopped'; a.stateText = 'Stopped'; }
  else if (a.limitMsg) { a.state = 'limited'; a.stateText = 'Out of usage'; r.failed=true;
    if(kind==='chat')quotaFallback(a,a.lastJob,[a.reply,r.cur?.text,...Array.from(r.streamedMessages?.values()||[],m=>m.text)].filter(Boolean).join('\n'));
  }
  else if (code !== 0 && !a.writerRetry) {
    const tail = clean(a.lastErr || a.errTail.trim().slice(-700));
    if(!a.lastErr || a.key!=='codex')
    addMsg(a, { role: 'error', text: `${a.name} exited with code ${code}${tail ? ':\n' + tail : '.'}` });
    a.state = 'error'; a.stateText = 'Error';
  } else { a.state = 'done'; a.stateText = 'Done ' + new Date().toTimeString().slice(0, 5); }
  if (a.reply && kind === 'chat' && !a.stopping && !r.failed && !r.isolated) { suggestSoon(a); a.lastDone = Date.now(); a.lastReply = a.reply; shared(a.key === 'codex' ? 'CODEX' : 'CLAUDE CODE', a.reply); }
  if (a.key === 'codex') setTimeout(scanCodexUsage, 500);
  if (a.writerRetry) {
    const job = a.writerRetry; a.writerRetry = null;
    if (!a.stopping) {
      const recent = hist[a.key].filter(m => m.role === 'user' || m.role === 'agent' || m.role === 'assistant').slice(-8).map(m => (m.role === 'user' ? 'User: ' : 'Codex: ') + String(m.text || '').slice(0, 400)).join('\n\n');
      a.carry = trimReply(recent); a.sessionId = null; a.lastErr = '';
      addMsg(a, { role: 'note', text: 'That chat is open in the Codex app, so Orbitry continued it in a new thread.' });
      a.state = 'working'; emitAgent(a); return start(a, job);
    }
  }
  if (a.newAfter && !a.stopping) { const n = a.newAfter.name; a.newAfter = null; newChat(a, agentCwd(a), n); }
  // Stop already cleared the queue. Anything queued since then is a new request.
  const q = nextJob(a);
  a.forceNext=false;emitAgent(a);
  if(q)start(a,q);
  else if(!r.isolated)setTimeout(() => refreshCtx(a), 300); // re-measure after every run so auto-compact sees the real size
}

// ---------- context ----------
const fmtK = n => n >= 1e6 ? (n / 1e6).toFixed(n % 1e6 ? 1 : 0) + 'M' : n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K' : String(n);
const parseK = s => { const m = String(s).trim().toLowerCase().match(/^([\d.]+)\s*([km]?)/); if (!m) return 0; return Math.round(parseFloat(m[1]) * (m[2] === 'm' ? 1e6 : m[2] === 'k' ? 1e3 : 1)); };
let ctxBusy = {};
function refreshCtx(a) {
  if (a.key === 'codex') return codexCtx(a);
  if (a.proc || !a.sessionId || ctxBusy.claude) return;
  ctxBusy.claude = true;
  const cfg = readCfg(); const cwd = agentCwd(a);
  const env = cliEnv();
  // --no-session-persistence: measure without writing the /context output into the chat (it piled up in every turn and showed up as the reply to /compact).
  const p = spawn(cfg.claude_exe, ['-p', '/context', '--resume', a.sessionId, '--no-session-persistence', '--output-format', 'json', ...(a.model ? ['--model', a.model] : [])], { cwd, env, windowsHide: true });
  let out = ''; p.stdout.on('data', d => out += d); p.stdin.end();
  p.on('error', () => { ctxBusy.claude = false; });
  p.on('close', () => {
    ctxBusy.claude = false;
    try {
      const md = JSON.parse(out).result || '';
      const t = md.match(/\*\*Tokens:\*\*\s*([\d.]+[kKmM]?)\s*\/\s*([\d.]+[kKmM]?)\s*\((\d+)%\)/);
      if (!t) return;
      const cats = []; let inTable = false;
      for (const l of md.split('\n')) {
        if (/^###\s*Estimated usage/i.test(l)) { inTable = true; continue; }
        if (inTable && /^###/.test(l)) break;
        const m = inTable && l.match(/^\|\s*([^|]+?)\s*\|\s*([\d.]+[kKmM]?)\s*\|\s*([\d.]+)%\s*\|/);
        if (m) cats.push({ name: m[1], tokens: parseK(m[2]), pct: parseFloat(m[3]) });
      }
      const model = (md.match(/\*\*Model:\*\*\s*(\S+)/) || [])[1] || '';
      a.ctx = { used: parseK(t[1]), window: parseK(t[2]), pct: +t[3], cats, model, at: Date.now() };
      emitAgent(a);
    } catch {}
  });
}
function codexCtx(a) {
  if (!a.sessionId) { emitAgent(a); return; }
  try {
    const dir = path.join(HOME, '.codex/sessions'); let file = null;
    const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (file) return; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.includes(a.sessionId)) file = p; } };
    walk(dir); if (!file) return;
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    for (let i = lines.length - 1; i >= 0; i--) {
      if (!lines[i].includes('"token_count"') || !lines[i].includes('last_token_usage')) continue;
      const info = JSON.parse(lines[i]).payload.info; const l = info.last_token_usage, win = info.model_context_window || 0;
      const used = l.total_tokens || (l.input_tokens + l.output_tokens);
      const cats = [
        { name: 'Cached input', tokens: l.cached_input_tokens || 0 },
        { name: 'New input', tokens: Math.max(0, (l.input_tokens || 0) - (l.cached_input_tokens || 0)) },
        { name: 'Reasoning', tokens: l.reasoning_output_tokens || 0 },
        { name: 'Output', tokens: Math.max(0, (l.output_tokens || 0) - (l.reasoning_output_tokens || 0)) },
      ].map(c => Object.assign(c, { pct: win ? +(c.tokens / win * 100).toFixed(1) : 0 }));
      if (win) cats.push({ name: 'Free space', tokens: Math.max(0, win - used), pct: +((win - used) / win * 100).toFixed(1) });
      a.ctx = { used, window: win, pct: win ? Math.round(used / win * 100) : 0, cats, at: Date.now(), total: info.total_token_usage && info.total_token_usage.total_tokens };
      emitAgent(a); return;
    }
  } catch {}
}
setTimeout(() => refreshCtx(agents.codex), 1500); // Claude context loads only when its Context panel is opened

function compact(a,source='desktop') {
  if (a.proc) { addMsg(a, { role: 'note', text: 'Busy. Stop it or wait before compacting.' }); return; }
  if (!a.sessionId) { addMsg(a, { role: 'note', text: 'Nothing to compact yet.' }); return; }
  addMsg(a, { role: 'note', text: a.key === 'codex' ? 'Compacting: asking Codex for a handoff summary, then starting a fresh thread.' : 'Compacting context with /compact.' });
  start(a, {prompt:a.key === 'codex' ? COMPACT_PROMPT : '/compact '+KEEP_NOTE,source,typed:''}, a.key === 'codex' ? 'summary' : 'compact');
}

// Take the next queued message, unless the agent is paused (then everything stays queued).
function nextJob(a) {
  if (a.paused || !a.queue) return null;
  // A pending update restarts the server between turns. Hold the queue only if that restart can happen right now;
  // while the other agent is still working it would wait for that whole turn (a queued prompt sat unsent behind Codex).
  if (restartPending && !localAgent.running && !Object.values(agents).some(x => x !== a && x.proc)) return null;
  const q = a.queue; a.queue = (a.later || []).shift() || null; return q;
}
// Clear the "queued" badge (and its Send now / Remove buttons) on messages that left the queue without running.
function unflag(a, jobs, why) {
  for (const j of jobs) { const m = j?.msgId && hist[a.key].find(x => x.id === j.msgId);
    if (m?.queued) { m.queued = false; m.cancelled = true; m.note = (m.note || 'You') + ' · ' + why; updMsg(a, m); } }
}
function stop(a) {
  a.paused=false;a.forceNext=false;a.newAfter=null;a.writerRetry=null;a.run?.helper?.abort();
  unflag(a, [a.queue, ...(a.later || [])], 'not sent (stopped)');
  a.queue = null; a.later = [];
  if (!a.proc) { emitAgent(a); return; }
  a.stopping = true;emitAgent(a);
  stopProcess(a.proc);
}
function stopProcess(p) {
  if (!p?.pid || p.exitCode!==null) return;
  try { spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }); } catch {}
  try { p.kill(); } catch {}
}

// ---------- usage refresh ----------
// Claude Code keeps no local record of its limits, so a tiny Haiku request (one character, no tools, not saved)
// reads them. It runs only when a board or the pop-up is open, Claude is idle, and the numbers are older than
// claude_usage_poll_min minutes (board.cfg; 0 turns it off).
function claudeUsageCheck() {
  const a = agents.claude; if (a.checking || a.proc) return;
  a.checking = true; a.lastUsageAttempt=Date.now(); const cfg = readCfg(); const env = cliEnv();
  let p; try { p = spawn(cfg.claude_exe, ['-p', '--output-format', 'stream-json', '--verbose', '--model', 'claude-haiku-5-5', '--tools', '', '--no-session-persistence'], { cwd: HOME, env, windowsHide: true }); } catch { a.checking = false; return; }
  p.on('error', () => { a.checking = false; }); p.stdin.on('error', () => {}); p.stdin.end('Reply with one character.');
  readline.createInterface({ input: p.stdout }).on('line', l => { try { const o = JSON.parse(l); if (o.type === 'rate_limit_event') claudeEvent(a, o); } catch {} });
  const kill = setTimeout(() => { try { spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }); } catch {} }, 60000);
  p.on('close', () => { a.checking = false; clearTimeout(kill); });
}
let lastMiniPoll = 0, miniState = null; // What the small window shows, as the page last described it.
setInterval(() => {
  const now = Date.now();
  // windows that have reset since the last reading drop to 0 without waiting for a new reading
  for (const a of Object.values(agents)) { const u = a.usage; if (!u) continue; let ch = false;
    if (u.fiveReset && u.fiveReset * 1000 < now && u.five) { u.five = 0; u.limited = null; ch = true; }
    if (u.weekReset && u.weekReset * 1000 < now && u.week) { u.week = 0; ch = true; }
    if (ch) emitAgent(a); }
  const mins = +(readCfg().claude_usage_poll_min ?? 0), a = agents.claude;
  const watched = boardVisible();
  if (mins > 0 && watched && !a.proc && now - Math.max(a.lastUsageAttempt||0,a.usage?.seen||0) > mins * 60000) claudeUsageCheck();
}, 30000);

// ---------- RAM cap ----------
// While an agent runs, its whole process tree is measured every 15 s. Over ram_cap_mb (board.cfg, default 4096; 0 = off) it is stopped.
let ramBusy = false;
setInterval(() => {
  const running = Object.values(agents).filter(a => a.proc); if (!running.length || ramBusy) return;
  ramBusy = true; let out = '';
  const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,WorkingSetSize | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $($_.WorkingSetSize)" }'], { windowsHide: true });
  ps.stdout.on('data', d => out += d); ps.on('error', () => { ramBusy = false; });
  ps.on('close', () => {
    ramBusy = false; const kids = new Map(), mem = new Map();
    for (const l of out.split(/\r?\n/)) { const [pid, ppid, ws] = l.trim().split(' ').map(Number); if (!pid) continue; mem.set(pid, ws || 0); if (!kids.has(ppid)) kids.set(ppid, []); kids.get(ppid).push(pid); }
    const cap = +(readCfg().ram_cap_mb ?? 4096) * 1048576;
    for (const a of running) {
      if (!a.proc) continue; let total = 0; const q = [a.proc.pid], seen = new Set();
      while (q.length) { const p = q.pop(); if (seen.has(p)) continue; seen.add(p); total += mem.get(p) || 0; for (const c of kids.get(p) || []) q.push(c); }
      const prev = a.ram || 0; a.ram = total;
      if (cap > 0 && total > cap && !a.stopping) {
        addMsg(a, { role: 'error', text: `Stopped: this run was using ${(total / 1073741824).toFixed(1)} GB of RAM, over the ${(cap / 1073741824).toFixed(1)} GB cap. Change ram_cap_mb in board.cfg to raise it.` });
        stop(a);
      } else if (Math.abs(total - prev) > prev * 0.05) emitAgent(a);
    }
  });
}, 15000);

// ---------- activity anywhere on this PC (for the mini pop-up) ----------
// An agent counts as active when any of its session logs was written in the last 20 s.
function tailModel(file) {
  try {
    const st = fs.statSync(file), len = Math.min(st.size, 256 * 1024), fd = fs.openSync(file, 'r'), buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, st.size - len); fs.closeSync(fd);
    const s = buf.toString('utf8'); const all = [...s.matchAll(/"model"\s*:\s*"([^"]{3,60})"/g)]; return all.length ? all[all.length - 1][1] : '';
  } catch { return ''; }
}
function newest(dir, depth) {
  let best = null;
  const walk = (d, lvl) => { let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) { const p = path.join(d, e.name); if (e.isDirectory()) { if (lvl < depth) walk(p, lvl + 1); } else if (e.name.endsWith('.jsonl')) { try { const m = fs.statSync(p).mtimeMs; if (!best || m > best.m) best = { m, p }; } catch {} } } };
  walk(dir, 0); return best;
}
const pc = { claude: {}, codex: {} };
function scanPc() {
  const now = Date.now();
  const c = newest(path.join(HOME, '.claude/projects'), 1);
  if (c) pc.claude = { active: now - c.m < 20000, last: c.m, model: tailModel(c.p), where: path.basename(path.dirname(c.p)).replace(/^[A-Z]--/, '').split('-').slice(-2).join('-') };
  const d = new Date(), day = path.join(HOME, '.codex/sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'));
  const x = newest(fs.existsSync(day) ? day : path.join(HOME, '.codex/sessions'), fs.existsSync(day) ? 0 : 3);
  if (x) pc.codex = { active: now - x.m < 20000, last: x.m, model: tailModel(x.p) };
}
// Only the mini pop-up shows this, so scan only while it is polling (it walks every Claude project folder).
let pcAt = 0;
function scanPcIfStale() { if (Date.now() - pcAt > 3000) { pcAt = Date.now(); scanPc(); } }
setInterval(() => { if (Date.now() - lastMiniPoll < 30000) scanPcIfStale(); }, 4000);
const views = new Map(); // client id -> { visible, at }
const boardVisible = () => [...views.values()].some(v => v.visible && Date.now() - v.at < 25000);

// ---------- history (Codex threads + Claude Code sessions on this PC) ----------
const histCache = new Map(); // file -> { mtime, item }
function readHead(file, bytes) { try { const fd = fs.openSync(file, 'r'), buf = Buffer.alloc(bytes); const n = fs.readSync(fd, buf, 0, bytes, 0); fs.closeSync(fd); return buf.slice(0, n).toString('utf8'); } catch { return ''; } }
const MEM_RX = /^\[Shared memory for this project[\s\S]*?Do not log chat there\.\]\s*/, MEM_RX2 = /^\[Shared memory \S[^\n]*? was updated since your last turn[^\]]*\]\s*/;
const cleanTitle = t => String(t || '').replace(MEM_RX, '').replace(MEM_RX2, '').replace(/^\[(?:Orbitry|Tandem|Agent board):[\s\S]*?\]\s*/, '').replace(/^\[Also sent to[^\]]*\]\s*/, '').replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g, '').replace(/\s+/g, ' ').trim().slice(0, 90);
const SKIP_DIR = /\\Temp\\claude\\s\\/i;
function codexNames() { const m = new Map(); try { for (const l of fs.readFileSync(path.join(HOME, '.codex/session_index.jsonl'), 'utf8').split('\n')) { try { const o = JSON.parse(l); if (o.thread_name) m.set(o.id, o.thread_name); } catch {} } } catch {} return m; }
// names, pins and hidden chats you set in the history list (Orbitry only; the chats themselves are untouched)
const HMETA = path.join(HERE, 'history-meta.json');
let hmeta = { parents:{}, drafts:{}, names: {}, pinned: {}, hidden: {} }; try { hmeta = Object.assign(hmeta, JSON.parse(fs.readFileSync(HMETA, 'utf8'))); } catch {}
function saveNames() {
  writeAtomic(HMETA,JSON.stringify(hmeta,null,1));
}
function histMetaApply(items) {
  return items.filter(i => !hmeta.hidden[i.id]).map(i => Object.assign({}, i, hmeta.names[i.id] ? { title: hmeta.names[i.id], renamed: true } : {}, hmeta.pinned[i.id] ? { pinned: hmeta.pinned[i.id] } : {}));
}
function scanHistory() {
  const items = Object.values(hmeta.drafts).map(({handoff,...item})=>item), names = codexNames();
  const files = [];
  const walk = (d, depth) => { let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) { const p = path.join(d, e.name); if (e.isDirectory()) { if (depth > 0) walk(p, depth - 1); } else if (e.name.endsWith('.jsonl')) files.push(p); } };
  walk(path.join(HOME, '.codex/sessions'), 3); const nCodex = files.length; walk(path.join(HOME, '.claude/projects'), 1);
  files.forEach((file, i) => {
    let st; try { st = fs.statSync(file); } catch { return; }
    const c = histCache.get(file); if (c && c.mtime === st.mtimeMs) { if (c.item) items.push(c.item); return; }
    const head = readHead(file, 600000); let item = null;
    if (i < nCodex) {
      let meta = null, title = '';
      for(const l of head.split('\n')) {
        try {
          const o=JSON.parse(l);
          if(o.type==='session_meta')meta=o.payload;
          if(!title){const msg=codexMessage(o);if(msg?.role==='user'&&!/^<(environment_context|user_instructions|turn_aborted|instructions>|agents_md|collaboration_mode|permissions |send_user_message_question_reply)/i.test(msg.text.trim()))title=cleanTitle(msg.text);}
        } catch {}
        if(meta && title)break;
      }
      // Codex app helper threads (its safety "Guardian review" and other sub-agents) are not chats: leave them out
      const helper = meta && (meta.source?.subagent || /guardian/i.test(String(meta.thread_source || '')) || names.get(meta.id) === 'Guardian review');
      if (meta && meta.id && !helper) item = { agent: 'codex', id: meta.id, cwd: meta.cwd || '', title: names.get(meta.id) || title || 'Untitled thread', kind: meta.source === 'exec' ? 'cli' : 'app', mtime: st.mtimeMs };
    } else {
      let cwd = '', title = '', id = path.basename(file, '.jsonl'), named = '';
      for (const l of head.split('\n')) {
        if (!l) continue; let o; try { o = JSON.parse(l); } catch { continue; }
        if (!cwd && o.cwd) cwd = o.cwd;
        if ((o.type === 'custom-title' || o.type === 'ai-title') && (o.customTitle || o.aiTitle || o.title)) named = o.customTitle || o.aiTitle || o.title;
        if (o.type === 'summary' && o.summary && !named) named = o.summary;
        if (!title && o.type === 'user' && !o.isMeta && o.message) { const ct = o.message.content; const t = typeof ct === 'string' ? ct : Array.isArray(ct) ? (ct.find(x => x.type === 'text') || {}).text : ''; const tt = cleanTitle(t); if (tt && !/^\/|^Caveat:/.test(tt)) title = tt; }
        if (cwd && title && named) break;
      }
      if (cwd || title) item = { agent: 'claude', id, cwd, title: named || title || 'Untitled session', kind: /scratch-workspaces/i.test(cwd) ? 'chat' : 'code', mtime: st.mtimeMs };
    }
    if (item && SKIP_DIR.test(item.cwd)) item = null;
    histCache.set(file, { mtime: st.mtimeMs, item }); if (item) items.push(item);
  });
  items.sort((a, b) => b.mtime - a.mtime);
  return items;
}
function findSessionFile(agent, id) {
  const dirs = agent === 'codex' ? [path.join(HOME, '.codex/sessions')] : [path.join(HOME, '.claude/projects')]; let found = null;
  const walk = d => { let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) { if (found) return; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (id && (e.name===id+'.jsonl'||e.name.endsWith('-'+id+'.jsonl'))) found = p; } };
  dirs.forEach(walk); return found;
}
function codexMessage(o) {
  const p=o.payload||{};
  if (o.type==='event_msg' && ['agent_message','user_message'].includes(p.type) && typeof p.message==='string')
    return {role:p.type==='user_message'?'user':'agent',text:p.message};
  if (o.type!=='response_item'||p.type!=='message'||!['user','assistant'].includes(p.role)||
    p.role==='assistant' && p.phase && !['commentary','final_answer'].includes(p.phase)) return;
  const content=Array.isArray(p.content)?p.content:[];
  const text=content.filter(c=>c.type===(p.role==='user'?'input_text':'output_text')).map(c=>c.text).join('\n');
  return {role:p.role==='user'?'user':'agent',text};
}
function userText(raw) {
  return raw.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g,'')
    .replace(MEM_RX,'').replace(MEM_RX2,'').replace(/^\[(?:Orbitry|Tandem|Agent board):[\s\S]*?\]\s*/,'')
    .replace(/^\[Also sent to[^\]]*\]\s*/,'').trim();
}
function parseSessionLines(agent,text,tracker={}) {
  const out=[];
  for(const line of text.split('\n')) {
    if(!line)continue;
    let o; try{o=JSON.parse(line);}catch{continue;}
    let msg;
    if(agent==='codex')msg=codexMessage(o);
    else if(!o.isMeta&&!o.isSidechain&&['user','assistant'].includes(o.type)) {
      const content=o.message?.content;
      const text=typeof content==='string'?content:Array.isArray(content)?content.filter(c=>c.type==='text').map(c=>c.text).join('\n\n'):'';
      msg={role:o.type==='user'?'user':'agent',text};
    }
    if(!msg?.text)continue;
    msg.text=msg.role==='user'?userText(msg.text):msg.text.trim();
    if(!msg.text || msg.role==='user' && /^<(?:command-|local-command|environment_context|permissions |user_instructions|turn_aborted|instructions>|agents_md|collaboration_mode|send_user_message_question_reply)/i.test(msg.text)) continue;
    msg.time=Date.parse(o.timestamp)||0;
    if(agent==='codex' && tracker.last?.role===msg.role && tracker.last.text===msg.text && tracker.type!==o.type && Math.abs(msg.time-tracker.last.time)<60000)continue;
    tracker.last=msg;tracker.type=o.type;
    out.push(msg);
  }
  return out;
}
function readPart(file,pos,size) {
  const fd=fs.openSync(file,'r');
  try { const buf=Buffer.alloc(size); return buf.subarray(0,fs.readSync(fd,buf,0,size,pos)); }
  finally {fs.closeSync(fd);}
}
function loadTranscript(a,id) {
  const file=findSessionFile(a.key,id);
  if (!file) return [];
  const size=fileSize(file), tracker={id,file,pos:size,mtime:fs.statSync(file).mtimeMs};
  let end=size, suffix=Buffer.alloc(0), out=[];
  // Read backwards until enough visible messages are available. Keep long image lines intact.
  while(end>0 && out.length<201) {
    const pos=Math.max(0,end-2*1024*1024);
    const chunk=Buffer.concat([readPart(file,pos,end-pos),suffix]);
    const start=pos===0?0:chunk.indexOf(10)+1;
    if(!start&&pos>0) { suffix=chunk;end=pos;continue; }
    suffix=chunk.subarray(0,start);
    const first=parseSessionLines(a.key,chunk.subarray(start).toString('utf8'));
    out=first.concat(out);end=pos;
  }
  a.follow=tracker;
  return out.slice(-200).map(m=>({...m,id:++seq}));
}
const fileSize = p => { try { return fs.statSync(p).size; } catch { return 0; } };
function followTick() {
  for(const a of Object.values(agents)) {
    if(!a.sessionId) {a.follow=null;continue;}
    try{
      if(a.follow?.id!==a.sessionId || !a.follow?.file || !fs.existsSync(a.follow.file)) {
        const file=findSessionFile(a.key,a.sessionId);
        if(!file)continue;
        // Catch up after Orbitry was closed without duplicating its own messages.
        const lastTime=Math.max(0,...hist[a.key].map(m=>m.time||0));
        a.follow={id:a.sessionId,file,pos:0,since:lastTime};
        if(a.proc || fs.statSync(file).mtimeMs<=lastTime)a.follow.pos=fileSize(file);
        else a.follow.pos=Math.max(0,fileSize(file)-8e6);
      }
      const fl=a.follow, size=fileSize(fl.file);
      if(a.proc && !a.run.isolated){fl.since=0;fl.pos=size;fl.part=null;continue;}
      if(size<fl.pos) {fl.pos=0;fl.part=null;fl.since=hist[a.key].at(-1)?.time||0;}
      if(size===fl.pos)continue;
      const data=readPart(fl.file,fl.pos,Math.min(size-fl.pos,4e6));
      fl.pos+=data.length;
      const buf=fl.part?Buffer.concat([fl.part,data]):data;
      const cut=buf.lastIndexOf(10);
      fl.part=cut===buf.length-1?null:Buffer.from(buf.subarray(cut+1));
      if(cut<0)continue;
      // Skip what Orbitry showed in the last 3 minutes: a run's own reply is written to the log again when the turn ends.
      const recent=hist[a.key].slice(-30);
      const seen=m=>recent.some(h=>Date.now()-(h.time||0)<180000&&h.role===m.role&&String(h.text||'').trim()===String(m.text||'').trim());
      const messages=parseSessionLines(a.key,buf.subarray(0,cut).toString('utf8'),fl).filter(m=>(!fl.since||m.time>fl.since)&&!seen(m));
      if(fl.pos===size)fl.since=0;
      if(!messages.length)continue;
      const src=a.key==='codex'?'Codex app':'Claude Code';
      for (const m of messages.slice(-200)) {
        addMsg(a,{...m,note:m.role==='user'?'From '+src:null});
        if(m.role==='agent'){a.lastReply=m.text;a.stateText='Updated from '+src;}
      }
      a.pcSeen=Date.now(); emitAgent(a); suggestSoon(a); emit({t:'sessions'});
    } catch { a.follow=null; }
  }
}
setInterval(followTick,1500);

const suggestions={codex:'',claude:'',shared:''};
let suggestedBy='';
function clearSuggestion(a) {
  suggestions[a.key]='';
  if(suggestedBy===a.key){suggestions.shared='';suggestedBy='';}
  emit({t:'suggest',suggestions});
}
function suggestSoon(a) {
  if(String(readCfg().suggest||'on').toLowerCase()==='off')return;
  const last=hist[a.key].findLast(m=>m.role==='agent'||m.role==='user');
  if(last?.role!=='agent')return clearSuggestion(a);
  suggestedBy=a.key;
  suggestions.shared=suggestions[a.key]=suggestReply(last.text);
  emit({t:'suggest',suggestions});
}
for(const a of Object.values(agents).sort((l,r)=>(hist[l.key].at(-1)?.time||0)-(hist[r.key].at(-1)?.time||0))) {
  const last=hist[a.key].findLast(m=>m.role==='agent');
  if(last) {a.lastReply=last.text; suggestSoon(a);}
}

function switchTo(a,id,cwd,label) {
  const draft=hmeta.drafts[id];
  const session=draft?null:id||null;
  a.follow=null;
  hist[a.key]=session?loadTranscript(a,session):[];
  a.draft=draft?.id||null; a.sessionId=session;writeText(a.sessFile,session||'');
  if(cwd)a.cwd=cwd;
  if(a.permission==='full')a.permission=a.previousPermission||'ask';
  a.lastReply=hist[a.key].findLast(m=>m.role==='agent')?.text||'';
  Object.assign(a,{ctx:null,state:'idle',stateText:'Idle',carry:'',prefaced:null,prefacePending:false,liveModel:'',tokens:0});
  hist.commands=hist.commands.filter(c=>c.agent!==a.key);
  delete todos[a.key];
  emitLocal({t:'todos',agent:a.key,todos:[]});
  hist[a.key].push({id:++seq,time:Date.now(),role:'note',text:label});
  persist(); emit({t:'history',agent:a.key,msgs:hist[a.key],resetCommands:true});emitAgent(a);
  clearSuggestion(a); if(a.lastReply)suggestSoon(a);
  if(session&&a.key==='codex')setTimeout(()=>refreshCtx(a),300);
}
function newChat(a,cwd,name,branch) {
  const id='draft-'+crypto.randomUUID();
  hmeta.drafts[id]={agent:a.key,id,cwd,title:name||'New chat',mtime:Date.now(),kind:'draft'};
  if(branch){
    hmeta.parents[id]=branch.parent;
    hmeta.drafts[id].handoff=branch.handoff;
  }
  if(name)hmeta.names[id]=name;
  saveNames(); switchTo(a,id,cwd,name||'New chat');
}

// ---------- GitHub: status, and publishing only with the user's approval ----------
const run = (cmd, args, cwd) => new Promise(res => { let p; try { p = spawn(cmd, args, { cwd, windowsHide: true }); } catch (e) { return res({ code: -1, out: '', err: e.message }); } let out = '', err = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d); p.on('error', e => res({ code: -1, out: '', err: e.message })); p.on('close', code => res({ code, out: out.trim(), err: err.trim() })); });
// A question to git or gh that gives up instead of waiting forever. A stuck one used to hold a connection open until the page had none left.
const brief = (cmd, args, cwd, ms = 8000) => new Promise(res => { try { cp.execFile(cmd, args, { cwd, windowsHide: true, timeout: ms, killSignal: 'SIGKILL', maxBuffer: 16 << 20, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GH_PROMPT_DISABLED: '1' } }, (e, out) => res({ code: !e ? 0 : e.code === 'ENOENT' ? -1 : 1, late: !!e?.killed, out: String(out || '').trim() })); } catch { res({ code: -1, out: '' }); } });
async function repoInfo(cwd) {
  if (!cwd || !fs.existsSync(cwd)) return { cwd, repo: false };
  const top = await brief('git', ['rev-parse', '--show-toplevel'], cwd); if (top.code) return { cwd, repo: false, late: top.late };
  // One status call says what used to take four.
  const [st, remote, last] = await Promise.all([brief('git', ['status', '--porcelain=v2', '--branch'], cwd, 12000), brief('git', ['remote', 'get-url', 'origin'], cwd), brief('git', ['log', '-1', '--format=%s'], cwd)]);
  const lines = st.out.split('\n'), head = k => lines.find(l => l.startsWith('# branch.' + k + ' '))?.slice(k.length + 10) || '', ab = head('ab').match(/\+(\d+) -(\d+)/);
  let ahead = ab ? +ab[1] : 0; if (!ab) { const c = await brief('git', ['rev-list', '--count', 'HEAD'], cwd); ahead = c.code ? 0 : +c.out; }
  return { cwd, repo: true, top: top.out.replace(/\//g, path.sep), branch: head('head'), remote: remote.code ? '' : remote.out, dirty: lines.filter(l => l && !l.startsWith('#')).length, ahead, behind: ab ? +ab[2] : 0, upstream: !!ab, last: last.out, late: st.late };
}
let ghLogin = null, ghChecked = 0, ghAsking = null;
function ghStatus(force) {
  if (!force && ghChecked && Date.now() - ghChecked < 300000) return Promise.resolve(ghLogin);
  return ghAsking ||= brief('gh', ['api', 'user', '--jq', '.login'], undefined, 10000).then(r => { if (!r.late) ghLogin = r.code === 0 && r.out ? r.out : r.code === -1 ? undefined : null; ghChecked = Date.now(); ghLate = !!r.late; return ghLogin; }).finally(() => { ghAsking = null; });
}
// The GitHub menu opens with what is already known. Looking again happens on its own, one at a time, and the page is told when it is done.
let ghLate = false, ghKnown = null, ghLook = null;
function ghRefresh(force) {
  return ghLook ||= (async () => {
    const cwds = [...new Set([agentCwd(agents.codex), agentCwd(agents.claude)])], [login, ...repos] = await Promise.all([ghStatus(force), ...cwds.map(repoInfo)]);
    ghKnown = { gh: login !== undefined, login, repos, late: ghLate, at: Date.now() };emitLocal({ t: 'github', ...ghKnown });
  })().catch(() => {}).finally(() => { ghLook = null; });
}
const versions = createVersions({ run });
const orbitryHub = makeGitHub({ root: ROOT, board: HERE, run });
const askVersion = () => { try { cp.execFile(readCfg().claude_exe, ['--version'], { windowsHide: true, timeout: 20000 }, (e, out) => { if (!e) learnClaude(out); }); } catch {} };
setTimeout(askVersion, 300);
const setup = createSetup({ cleanEnv: cliEnv,
  tools: () => { const c = readCfg(); return { codex: c.codex_exe, claude: c.claude_exe, omp: findOmp(process.env, c.omp_exe), opencode: c.opencode_exe || findTool('opencode') }; },
  cloud: async () => (await connect.manage({ action: 'list' })).providers.filter(p => p.connected).map(p => p.name),
  local: async () => { const g = await import('./gpu.mjs'), { localModels } = await import('./local-chat.mjs'), m = localModels({ action: 'list' }).models.filter(x => x.kind === 'endpoint' || x.installed).length, engine = !g.managed() || g.installedEngines().length > 0; return { engine, models: m, ready: m > 0 && (engine || localModels({ action: 'list' }).models.some(x => x.kind === 'endpoint')) }; } });
let pubReqs = [];
const PUB = path.join(HERE, 'publish.txt');
setInterval(() => {
  let t = ''; try { t = fs.readFileSync(PUB, 'utf8'); } catch { return; } if (!t.trim()) return; try { fs.writeFileSync(PUB, ''); } catch {}
  for (const l of t.split(/\r?\n/).map(x => x.trim()).filter(Boolean)) {
    const p = l.split('|').map(x => x.trim()); const action = (p[0] || '').toLowerCase();
    if (!['push', 'release'].includes(action) || !p[1]) continue;
    const nr = { id: ++seq, action, cwd: p[1], tag: p[2] || '', title: p[3] || p[2] || '', status: 'pending', at: Date.now() }; pubReqs.push(nr); discordPublish([nr]);
  }
  emit({ t: 'publish', requests: pubReqs.slice(-20) });
}, 1000);
async function publish(o) {
  const info = await repoInfo(o.cwd); if (!info.repo) return { ok: false, out: 'Not a git repository: ' + o.cwd };
  let r;
  if (o.action === 'push') r = info.upstream ? await run('git', ['push'], info.top) : await run('git', ['push', '-u', 'origin', 'HEAD'], info.top);
  else { if (!/^[\w.\-\/]+$/.test(o.tag || '')) return { ok: false, out: 'A release needs a tag like v1.2.0.' }; r = await run('gh', ['release', 'create', o.tag, '--title', o.title || o.tag, '--generate-notes', '--target', info.branch], info.top); }
  return { ok: r.code === 0, out: (r.out + '\n' + r.err).trim().slice(-1500) };
}

// ---------- phone access (home Wi-Fi only, one paired phone) ----------
// Off until switched on. Binds to this PC's private LAN address only, refuses non-private clients,
// pairs a phone only after you approve it on the PC, keeps only a hash of the phone's key, and rate-limits failures.
const PHONE_PORT = 47823, DEV_FILE = path.join(HERE, 'devices.json');
const sha = x => crypto.createHash('sha256').update(String(x)).digest('hex');
let devices = []; try { devices = JSON.parse(fs.readFileSync(DEV_FILE, 'utf8')); } catch {}
const saveDevices = () => { try { fs.writeFileSync(DEV_FILE, JSON.stringify(devices, null, 1)); } catch {} };
// mode 'wifi': listen on the home-network address, accept home-network clients only.
// mode 'anywhere': listen on this PC's Tailscale address only, accept Tailscale clients only (100.64.0.0/10),
// so the phone works on mobile data through Tailscale's encrypted network and nothing is exposed to the internet.
let phoneMode = saved.phoneMode === 'anywhere' ? 'anywhere' : 'wifi', tsRetry = null;
const isTs = ip => { const m = String(ip).replace(/^::ffff:/, '').match(/^100\.(\d+)\./); return !!m && +m[1] >= 64 && +m[1] <= 127; };
function tsIp() { for (const [name, list] of Object.entries(os.networkInterfaces())) for (const n of list || []) if (n.family === 'IPv4' && !n.internal && isTs(n.address) && /tailscale/i.test(name)) return n.address; for (const list of Object.values(os.networkInterfaces())) for (const n of list || []) if (n.family === 'IPv4' && !n.internal && isTs(n.address)) return n.address; return null; }
const tsInstalled = () => fs.existsSync('C:\\Program Files\\Tailscale\\tailscale.exe') || fs.existsSync('C:\\Program Files (x86)\\Tailscale\\tailscale.exe');
let phoneOn = false, phoneSrv = null, phoneIp = null, pairing = null; const fails = new Map();
const isPrivate = ip => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(String(ip).replace(/^::ffff:/, ''));
function lanIp() { for (const [name, list] of Object.entries(os.networkInterfaces())) for (const n of list || []) if (n.family === 'IPv4' && !n.internal && isPrivate(n.address) && !/vEthernet|VirtualBox|VMware|WSL|Hyper-V/i.test(name)) return n.address; return null; }
const phonePub = () => ({ mode: phoneMode, ts: { installed: tsInstalled(), ip: tsIp() }, on: phoneOn, listening: !!phoneSrv, ip: phoneIp, port: PHONE_PORT, devices: devices.map(d => ({ id: d.id, name: d.name, created: d.created, seen: d.seen })), pairing: pairing && pairing.state !== 'used' ? { state: pairing.state, code: pairing.state === 'waiting' ? pairing.code : null, expires: pairing.expires, url: pairing.state === 'new' ? pairing.url : null } : null });
const emitPhone = () => emit({ t: 'phone', phone: phonePub() });
function cookieDev(req) { const m = (req.headers.cookie || '').match(/(?:^|;\s*)(?:orbitry|tandem)_dev=([a-f0-9]{64})/); if (!m) return null; const h = sha(m[1]); return devices.find(d => d.hash === h) || null; }
const sentOnce=new Set();
const PHONE_GET = ['/events', '/mini', '/github', '/history'], PHONE_POST = ['/send', '/stop', '/compact', '/model', '/effort', '/github/act', '/github/decline', '/handoff', '/usagecheck'];
function proxy(req, res, pathname) {
  const p = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method: req.method, headers: { 'content-type': 'application/json', 'x-board': TOKEN, 'x-orbitry-phone':'1' } }, r => { res.writeHead(r.statusCode, { 'content-type': r.headers['content-type'] || 'application/json', 'cache-control': 'no-store' }); r.pipe(res); });
  p.on('error', () => { try { res.writeHead(502); res.end(); } catch {} }); req.pipe(p); res.on('close', () => p.destroy());
}
function phoneHandler(req, res) {
  const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, ''), url = new URL(req.url, 'http://x');
  const deny = (code, msg) => { res.writeHead(code, { 'content-type': 'text/plain' }); res.end(msg || 'Not allowed'); };
  if (phoneMode === 'anywhere' ? !isTs(ip) : !isPrivate(ip)) return deny(403);
  const f = fails.get(ip); if (f && f.until > Date.now()) return deny(429, 'Too many attempts. Try again later.');
  const bad = () => { const x = fails.get(ip) || { n: 0, until: 0 }; x.n++; if (x.n >= 10) { x.until = Date.now() + 15 * 60000; x.n = 0; } fails.set(ip, x); };
  const sec = { 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' };
  if (url.pathname === '/pair' && req.method === 'GET') { res.writeHead(200, Object.assign({ 'content-type': 'text/html; charset=utf-8' }, sec)); return res.end(fs.readFileSync(path.join(HERE, 'mobile.html'))); }
  if (url.pathname === '/pair' && req.method === 'POST') {
    let body = ''; req.on('data', d => { body += d; if (body.length > 4000) req.destroy(); }); req.on('end', () => {
      let o = {}; try { o = JSON.parse(body); } catch {}
      if (!pairing || pairing.expires < Date.now()) { bad(); return deny(410, 'This pairing code has expired. Make a new one on the PC.'); }
      if (pairing.state === 'new') {
        if (!o.secret || sha(o.secret) !== pairing.secretHash) { bad(); return deny(403, 'Wrong pairing code.'); }
        pairing.state = 'waiting'; pairing.ip = ip; pairing.code = String(crypto.randomInt(1000, 10000)); pairing.poll = crypto.randomBytes(16).toString('hex'); pairing.ua = String(req.headers['user-agent'] || '').slice(0, 200);
        emitPhone(); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ code: pairing.code, poll: pairing.poll }));
      }
      if (pairing.state === 'approved' && o.poll === pairing.poll && ip === pairing.ip) {
        const key = crypto.randomBytes(32).toString('hex'); const ua = pairing.ua;
        devices = [{ id: crypto.randomBytes(6).toString('hex'), hash: sha(key), name: /iPhone/i.test(ua) ? 'iPhone' : /Android/i.test(ua) ? ((ua.match(/Android[^;]*;\s*([^;)]+)/) || [])[1] || 'Android phone') : 'Phone', created: Date.now(), seen: Date.now(), ip }];
        saveDevices(); pairing.state = 'used'; emitPhone();
        res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': `orbitry_dev=${key}; Path=/; HttpOnly; SameSite=Strict; Max-Age=15552000` }); return res.end('{"ok":true}');
      }
      if (pairing.state === 'waiting' && o.poll === pairing.poll) { res.writeHead(202, { 'content-type': 'application/json' }); return res.end('{"waiting":true}'); }
      if (pairing.state === 'rejected' && o.poll === pairing.poll) return deny(403, 'Pairing was declined on the PC.');
      bad(); return deny(403);
    }); return;
  }
  const dev = cookieDev(req);
  if (!dev) { bad(); if (req.method === 'GET' && url.pathname === '/') { res.writeHead(302, { location: '/pair' }); return res.end(); } return deny(401, 'This phone is not paired.'); }
  dev.seen = Date.now();
  if (req.method === 'GET' && url.pathname === '/') { res.writeHead(200, Object.assign({ 'content-type': 'text/html; charset=utf-8' }, sec)); return res.end(fs.readFileSync(path.join(HERE, 'mobile.html'))); }
  if (req.method === 'GET' && PHONE_GET.includes(url.pathname)) return proxy(req, res, url.pathname + url.search);
  if (req.method === 'POST' && PHONE_POST.includes(url.pathname)) { if (req.headers['x-phone'] !== '1') return deny(403); return proxy(req, res, url.pathname); }
  return deny(404, 'Not found');
}
function phoneStart() {
  if (phoneSrv) return; clearTimeout(tsRetry);
  phoneIp = phoneMode === 'anywhere' ? tsIp() : lanIp();
  if (!phoneIp) {
    if (phoneMode === 'anywhere') { emit({ t: 'phone', phone: phonePub(), error: tsInstalled() ? 'Tailscale is installed but not connected. Open Tailscale and sign in; this starts by itself once it connects.' : 'Tailscale is not installed on this PC yet.' }); tsRetry = setTimeout(() => { if (phoneOn && !phoneSrv) phoneStart(); }, 10000); }
    else emit({ t: 'phone', phone: phonePub(), error: 'No home Wi-Fi or Ethernet address found.' });
    return;
  }
  phoneSrv = http.createServer(phoneHandler); phoneSrv.on('error', e => { emit({ t: 'phone', phone: phonePub(), error: e.message }); phoneSrv = null; emitPhone(); });
  return; // Private desktop builds never bind a network interface.
}
function phoneStop() { clearTimeout(tsRetry); if (phoneSrv) { phoneSrv.close(); if (phoneSrv.closeAllConnections) phoneSrv.closeAllConnections(); } phoneSrv = null; pairing = null; emitPhone(); }
if (phoneOn) setTimeout(phoneStart, 500);
setInterval(() => { if (pairing && pairing.expires < Date.now() && pairing.state !== 'used') { pairing = null; emitPhone(); } saveDevices(); }, 15000);

// ---------- Discord bot ----------
// Outbound-only connection to Discord. Answers one paired Discord account in one channel and ignores everyone else.
// The bot token is encrypted with Windows DPAPI (only this Windows account can read it) and is never sent to the board page.
const DC_FILE = path.join(HERE, 'discord.json');
let dc = {}; try { dc = JSON.parse(fs.readFileSync(DC_FILE, 'utf8')); } catch {}
let dcWs = null, dcHb = null, dcSeq = null, dcState = 'off', dcErr = '', dcBot = null, dcPair = null, dcTimer = null, dcAck = true, tokCache = null;
const saveDc = () => { try { fs.writeFileSync(DC_FILE, JSON.stringify({...dc,enabled:false}, null, 1)); } catch {} };
const dcPub = () => ({ models:{...DISCORD_MODELS,...dc.models}, configured: !!dc.tokenEnc, enabled: !!dc.enabled, state: dcState, error: dcErr, bot: dcBot ? { name: dcBot.name } : null, owner: dc.ownerId ? { name: dc.ownerName, channel: dc.channelName, guild: dc.guildName } : null, pairCode: dcPair && dcPair.expires > Date.now() ? dcPair.code : null, invite: dcBot ? `https://discord.com/oauth2/authorize?client_id=${dcBot.appId}&scope=bot&permissions=68608` : null });
const emitDc = () => emit({ t: 'discord', discord: dcPub() });
const dcToken = () => { if (!dc.tokenEnc) return null; if (tokCache && tokCache.enc === dc.tokenEnc) return tokCache.tok; const t = dpapi('unprotect', dc.tokenEnc); if (t) tokCache = { enc: dc.tokenEnc, tok: t }; return t; };
async function dapi(method, route, body) {
  if(!dc.enabled)return null;
  const tok = dcToken(); if (!tok) return null;
  for (let i = 0; i < 4; i++) {
    if(!dc.enabled)return null;
    const r = await fetch('https://discord.com/api/v10' + route, { method, headers: { authorization: 'Bot ' + tok, 'content-type': 'application/json', 'user-agent': 'DiscordBot (https://localhost, 1.0)' }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
    if (!r) { dcErr='Cannot reach Discord. Check the network and reconnect.'; emitDc(); return null; }
    if (r.status === 429) { const j = await r.json().catch(() => ({})); await new Promise(z => setTimeout(z, (j.retry_after || 1) * 1000 + 100)); continue; }
    if (!r.ok && method!=='GET') { dcErr= r.status===403 ? 'Discord denied permission. Check View Channel and Send Messages in the paired channel.' : 'Discord could not deliver the update (HTTP '+r.status+').';emitDc(); }
    if (r.status === 204) return {};
    return r.ok ? r.json().catch(() => ({})) : null;
  }
  return null;
}
function dcStop(state = 'off') { if(state==='off'){tokCache=null;dcPair=null;}  clearInterval(dcHb); clearTimeout(dcTimer); if (dcWs) { try { dcWs.onclose = null; dcWs.close(); } catch {} } dcWs = null; dcState = state; emitDc(); }
function dcStart() {
  if (!dc.enabled) return;
  dcErr = ''; dcSeq = null; dcStop('connecting');
  const tok = dcToken(); if (!tok) { dcState = 'error'; dcErr = dc.tokenEnc ? 'Windows couldn’t unlock the saved Discord token. Reconnect as the account that saved it or replace the token here.' : 'No token yet.'; emitDc(); return; }
  let ws; try { ws = new WebSocket('wss://gateway.discord.gg/?v=10&encoding=json'); } catch (e) { dcState = 'error'; dcErr = e.message; emitDc(); return; }
  dcWs = ws;
  dcTimer = setTimeout(() => { if (dcWs === ws && dcState === 'connecting') ws.close(4000); }, 25000);
  ws.onmessage = ev => {
    if (ws !== dcWs) return;
    let m; try { m = JSON.parse(ev.data); } catch { return; } if (m.s != null) dcSeq = m.s;
    if (m.op === 10) {
      dcAck = true; clearInterval(dcHb);
      dcHb = setInterval(() => { if (!dcAck) { try { ws.close(4000); } catch {} return; } dcAck = false; try { ws.send(JSON.stringify({ op: 1, d: dcSeq })); } catch {} }, m.d.heartbeat_interval);
      ws.send(JSON.stringify({ op: 2, d: { token: tok, intents: (1 << 0) | (1 << 9) | (1 << 15), properties: { os: 'windows', browser: 'orbitry', device: 'orbitry' } } }));
    } else if (m.op === 11) dcAck = true;
    else if (m.op === 1) { try { ws.send(JSON.stringify({ op: 1, d: dcSeq })); } catch {} }
    else if (m.op === 7) { try { ws.close(4000); } catch {} }
    else if (m.op === 9) dcTimer = setTimeout(() => { try { ws.close(4000); } catch {} }, 3000);
    else if (m.op === 0) {
      if (m.t === 'READY') { clearTimeout(dcTimer); dcBot = { id: m.d.user.id, name: m.d.user.username, appId: (m.d.application || {}).id || m.d.user.id }; dcState = 'connected'; dcErr = ''; dcFails = 0; emitDc(); }
      else if (m.t === 'MESSAGE_CREATE') dcOnMessage(m.d).catch(() => {});
      else if (m.t === 'INTERACTION_CREATE') dcOnInteraction(m.d).catch(() => {});
    }
  };
  ws.onclose = ev => {
    if (ws !== dcWs) return;
    clearTimeout(dcTimer); clearInterval(dcHb); dcWs = null;
    const fatal = { 4004: 'Discord rejected the token. Reset it in the Developer Portal and paste the new one.', 4014: 'Turn on "Message Content Intent" on the bot page in the Discord Developer Portal, then press Reconnect.', 4013: 'Discord rejected the requested permissions.' }[ev.code];
    if (fatal) { dcErr = fatal; dcState = 'error'; emitDc(); return; }
    if (dc.enabled && ++dcFails <= 6) { dcState = 'reconnecting'; emitDc(); dcTimer = setTimeout(dcStart, Math.min(300000, 5000 * 2 ** dcFails)); } else if (dc.enabled) { dc.enabled = false; saveDc(); dcErr = 'Discord kept disconnecting, so the bot was turned off. Turn it on again to retry.'; dcState = 'off'; emitDc(); } else { dcState = 'off'; emitDc(); }
  };
  ws.onerror = () => { if (ws === dcWs) { dcErr = 'Discord gateway unavailable. Retrying…'; emitDc(); } };
}
// Off at every launch: the bot connects only when the user presses the Discord switch.
let dcFails = 0; if (dc.enabled) { dc.enabled = false; saveDc(); }

const AG = { codex: '◇ Codex', claude: '✻ Claude' };
const chunks = t => { const out = []; t = String(t || '').trim(); while (t.length > 1900) { let cut = t.lastIndexOf('\n', 1900); if (cut < 900) cut = 1900; out.push(t.slice(0, cut)); t = t.slice(cut).replace(/^\n+/, ''); } if (t) out.push(t); return out; };
const dsay = (content, extra) => dc.channelId ? dapi('POST', `/channels/${dc.channelId}/messages`, Object.assign({ content: String(content).slice(0, 2000), allowed_mentions: { parse: [] } }, extra || {})) : Promise.resolve(null);
const pct = v => v == null ? '--' : Math.round(v * 100) + '%';
function usageLine(k) { const a = agents[k], u = a.usage || {}; return `${AG[k]} · ${a.proc ? 'working' : (u.limited || a.stateText)} · 5h ${pct(u.five)} · week ${pct(u.week)} · context ${a.ctx && a.ctx.window ? a.ctx.pct + '%' : '--'} · ${discordModel(k)} / low`; }
const HELP = ['**Orbitry** · low effort on Discord.', '`!status` · `!usage` · `codex hi` · `claude update` answer locally.', '`!models` · `!model claude sonnet` · `!model codex default` · `!model reset`', '`claude: <message>` · `codex: <message>` · `both: <message>`', 'A plain message goes to whoever you messaged last (now: **{t}**).', '`!stop [codex|claude|both]` · `!usage` · `!compact [codex|claude|both]` · `!new [codex|claude|both]` · `!help`'].join('\n');
async function dcOnMessage(m) {
  if (!dc.enabled || !m.author || m.author.bot || m.webhook_id) return;
  const text = String(m.content || '').trim();
  if (!text) return;
  const pm = text.match(/^!pair\s+(\d{6})$/i);
  if (pm) {
    if (!dcPair || dcPair.expires < Date.now()) return;
    if (pm[1] !== dcPair.code) { if (++dcPair.tries >= 5) { dcPair = null; emitDc(); } return; }
    dc.ownerId = m.author.id; dc.ownerName = m.author.global_name || m.author.username; dc.channelId = m.channel_id; dc.guildId = m.guild_id || ''; dcPair = null;
    const ch = await dapi('GET', `/channels/${m.channel_id}`); dc.channelName = ch && ch.name ? '#' + ch.name : 'direct messages';
    const g = m.guild_id ? await dapi('GET', `/guilds/${m.guild_id}`) : null; dc.guildName = (g && g.name) || '';
    saveDc(); emitDc(); dsay('✅ Paired. From now on I answer only you, and only in this channel.\n' + HELP.replace('{t}', dc.target || 'claude')); return;
  }
  if (!dc.ownerId || m.author.id !== dc.ownerId || m.channel_id !== dc.channelId) return;
  const which = w => { w = String(w || '').toLowerCase(); return w === 'codex' ? ['codex'] : w === 'claude' ? ['claude'] : w === 'both' ? ['codex', 'claude'] : null; };
  let c;
  if (/^!help$/i.test(text)) return dsay(HELP.replace('{t}', dc.target || 'claude'));
  if (/^!(?:status|update|progress|ping)$/i.test(text)) return dsay(localStatus('codex') + '\n' + localStatus('claude'));
  if (/^!models?\b/i.test(text)) return dsay(discordModelCommand(text));
  if (/^!usage$/i.test(text)) return dsay(usageLine('codex') + '\n' + usageLine('claude'));
  if ((c = text.match(/^!stop(?:\s+(\w+))?$/i))) { const ks = which(c[1]) || ['codex', 'claude']; ks.forEach(k => stop(agents[k])); return dsay('■ Stopping ' + ks.map(k => AG[k]).join(' and ') + '.'); }
  if ((c = text.match(/^!compact(?:\s+(\w+))?$/i))) { const ks = which(c[1]) || which(dc.target) || ['claude']; for (const k of ks) {
    const a = agents[k];
    if (a.proc || !a.sessionId) await dsay(AG[k] + (a.proc ? ' is busy.' : ' has no session to compact.'));
    else compact(a,'discord');
  } return; }
  if ((c = text.match(/^!new(?:\s+(\w+))?$/i))) { const ks = which(c[1]) || which(dc.target) || ['claude']; const busy = ks.filter(k => agents[k].proc); if (busy.length) return dsay(busy.map(k => AG[k]).join(' and ') + ' is working. Use `!stop` first.'); ks.forEach(k => switchTo(agents[k], '', agentCwd(agents[k]), 'New session from Discord')); return dsay('🆕 New ' + ks.map(k => AG[k]).join(' and ') + ' session.'); }
  if (text.startsWith('!')) return dsay('Unknown command. ' + HELP.replace('{t}', dc.target || 'claude'));
  const {dest,body,prefixed,local,usage} = discordRoute(text, dc.target);
  if (prefixed && dc.target !== dest) { dc.target = dest; saveDc(); }
  if (!body) return dsay('Now talking to **' + dest + '**.');
  const ks = which(dest) || ['claude'], both = ks.length === 2;
  if (local) return dsay(ks.map(usage ? usageLine : localStatus).join('\n'));
  for (const k of ks) {
    const a = agents[k];
    if (a.queue) { await dsay(AG[k] + ' already has a queued message. Try again when it finishes.'); continue; }
    const busy = !!a.proc;
    send(a, '[Orbitry Discord. Answer briefly. Do not publish, share secrets or contact others.' +
      (both ? ' Both agents received this. Avoid overlapping edits.' : '') + ']\n' + body, body, { note:'From Discord', source:'discord' });
    if (busy) await dsay(AG[k] + ' queued your request.');
  }
  shared('YOU (DISCORD)  ->  ' + (both ? 'CODEX + CLAUDE CODE' : ks[0] === 'codex' ? 'CODEX' : 'CLAUDE CODE'), body);
}
function discordModel(k) { return dc.models?.[k] || DISCORD_MODELS[k]; }
function discordModelCommand(text) {
  const [,k,id,extra] = text.toLowerCase().trim().split(/\s+/);
  const models = {
    codex: [...new Set([DISCORD_MODELS.codex, ...codexModels().list.filter(x=>x.id && (!x.efforts?.length || x.efforts.includes('low'))).map(x=>x.id)])],
    claude: ['haiku','sonnet','opus',...claudeModels().map(x=>x.id).filter(Boolean)]
  };
  const display = key => AG[key] + ' · ' + discordModel(key) + ' / low\n' + models[key].join(', ');
  if (!k) return display('codex') + '\n' + display('claude') + '\n`!model <codex|claude> <model|default>` or `!model reset`';
  if ((k==='reset' || k==='default') && !id) { delete dc.models; saveDc(); emitDc(); return 'Discord defaults restored · ' + DISCORD_MODELS.codex + ' and Haiku · low'; }
  if (!['codex','claude'].includes(k) || extra) return 'Try `!models`, `!model claude sonnet`, or `!model codex default`.';
  if (!id) return display(k);
  if (!dc.models) dc.models = {};
  if (id==='default'||id==='reset') delete dc.models[k];
  else if (models[k].includes(id)) dc.models[k] = id;
  else return 'Unknown model. No change.\n' + display(k);
  saveDc(); emitDc();
  return AG[k] + ' · ' + discordModel(k) + ' / low for future Discord requests. Desktop settings unchanged.';
}
function localStatus(k) {
  const a = agents[k];
  const waiting = a.run?.approvals?.size ? ' · waiting for permission in Orbitry' : '';
  const status = a.proc ? 'working · ' + Math.max(0,Math.floor((Date.now()-a.started)/1000)) + 's' : a.stateText;
  const progress = a.proc && a.activity ? ' · ' + activityLabel(a.activity) : '';
  return AG[k] + ' · ' + status + progress + waiting + (a.queue ? ' · queued' : '') + ' · ' + discordModel(k) + ' / low on Discord';
}
function activityLabel(text) {
  const x = String(text || '');
  if (/search|webfetch/i.test(x)) return 'searching the web';
  if (/^(write|edit|file)/i.test(x)) return 'editing files';
  if (/^(read|glob|grep)/i.test(x)) return 'reading files';
  return 'running a command';
}
const statusLine = a => localStatus(a.key);
function discordProgress(a) {
  if (!dc.channelId || dcState !== 'connected') return;
  if (a.dcRun !== a.started) {
    const started=a.started;
    a.dcRun=started; a.dcChannel=dc.channelId; a.dcMsg=null; a.dcLast=Date.now();
    a.dcCreating=dsay(statusLine(a)).then(r=>{ if(a.dcRun===started)a.dcMsg=r?.id;return r?.id; });
    return;
  }
  if (Date.now() - a.dcLast < 4000) return; a.dcLast = Date.now();
  const started = a.started;
  a.dcCreating.then(() => { if (a.dcRun === started && a.dcMsg && a.proc && a.discordRun) dapi('PATCH', `/channels/${dc.channelId}/messages/${a.dcMsg}`, { content: statusLine(a) }); });
}
async function discordFinished(a, info) {
  if (!dc.channelId || dcState !== 'connected') return;
  const msg=await info.dcCreating;
  if(info.channel!==dc.channelId)return;
  const secs=Math.round((Date.now()-info.started)/1000);
  const head=info.stopping ? '■ '+AG[a.key]+' stopped.' : info.limit ? '⚠ '+AG[a.key]+': '+clean(info.limit,220)
    : info.code!==0 ? '✕ '+AG[a.key]+' failed. See Orbitry on the PC for details.'
    : (info.kind!=='chat'?'✓ Compacted · ':'')+AG[a.key]+' · '+secs+'s';
  if(msg) await dapi('PATCH','/channels/'+dc.channelId+'/messages/'+msg,{content:head, allowed_mentions:{parse:[]}});
  else await dsay(head);
  if (info.kind === 'chat' && !info.stopping && !info.limit) for (const part of chunks(clean(info.reply,6000))) { if(info.channel!==dc.channelId) break; await dsay(part); }
}
function discordPublish(reqs) {
  if (!dc.channelId || dcState !== 'connected') return;
  for (const r of reqs) dsay(`📦 Publish request: **${r.action === 'push' ? 'push' : 'release ' + r.tag}** · \`${r.cwd}\``, { components: [{ type: 1, components: [{ type: 2, style: 3, label: 'Approve', custom_id: 'pub:ok:' + r.id }, { type: 2, style: 4, label: 'Decline', custom_id: 'pub:no:' + r.id }] }] });
}
async function dcOnInteraction(i) {
  const uid = (i.member && i.member.user && i.member.user.id) || (i.user && i.user.id);
  const cb = (type, data) => fetch(`https://discord.com/api/v10/interactions/${i.id}/${i.token}/callback`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type, data }) }).catch(() => {});
  if (!dc.ownerId || uid !== dc.ownerId || i.channel_id !== dc.channelId) return cb(4, { content: 'Only the paired account can do this.', flags: 64 });
  const m = String((i.data || {}).custom_id || '').match(/^pub:(ok|no):(\d+)$/); if (!m) return;
  const req = pubReqs.find(r => r.id === +m[2]);
  if (!req || req.status !== 'pending') return cb(7, { content: 'This request was already handled.', components: [] });
  if (m[1] === 'no') { req.status = 'declined'; emit({ t: 'publish', requests: pubReqs.slice(-20) }); return cb(7, { content: `Declined: ${req.action} · \`${req.cwd}\``, components: [] }); }
  await cb(7, { content: `Publishing: ${req.action} · \`${req.cwd}\`…`, components: [] });
  req.status = 'running'; emit({ t: 'publish', requests: pubReqs.slice(-20) });
  const r = await publish(req); req.status = r.ok ? 'done' : 'failed'; req.out = r.out; emit({ t: 'publish', requests: pubReqs.slice(-20) });
  shared('YOU (DISCORD)  ->  GITHUB', (r.ok ? 'Published: ' : 'Publish failed: ') + req.action + ' ' + req.cwd + '\n' + r.out);
  dsay((r.ok ? '✅ Published' : '✕ Publish failed') + '\n```\n' + r.out.slice(-1500) + '\n```');
}

// ---------- window ----------
function winSend(c) { const had = winWaiters.size; for (const w of winWaiters) { clearTimeout(w.t); try { w.res.writeHead(200); w.res.end(c); } catch {} } winWaiters.clear(); return had > 0; }
// The launcher (Orbitry.exe) shows the board in its own window. The server never opens a browser window.
function openWindow() { winSend('show'); }
function quit() {
  for (const a of Object.values(agents)) stop(a);
  shells.stop();mcp.stop();flushState(); flushHist(); winSend('quit');
  setTimeout(() => {
    process.exit(0);
  }, 300);
}

// ---------- local models (for the mini pop-up) ----------
// Only facts: who is answering (requests passing through Orbitry), speed and context reported by the last reply, and
// llama.cpp's /props. /props never loads or wakes a model, unlike /slots, so it is the only thing polled.
const localUse=new Map(); // origin|model -> {origin,model,busy,tps,used}
const codeRunner=createRunner();process.once('exit',()=>codeRunner.stopAll());
function localTrack(origin,model,res){
  const k=origin+'|'+model,u=localUse.get(k)||{origin,model,busy:0};
  localUse.delete(k);localUse.set(k,u);u.busy++;
  if(localUse.size>12)for(const [key,x] of localUse)if(!x.busy){localUse.delete(key);break}
  res.once('close',()=>{u.busy--});
  return u;
}
// Read speed and token use from the end of a reply on its way to the board.
function localMeter(u,res){
  const write=res.write;let tail='';
  res.write=function(chunk,...rest){
    tail=(tail+(typeof chunk==='string'?chunk:Buffer.from(chunk).toString('latin1'))).slice(-6000);
    const last=re=>Number([...tail.matchAll(re)].at(-1)?.[1]);
    const tps=last(/"predicted_per_second":\s*([\d.]+)/g),used=last(/"total_tokens":\s*(\d+)/g);
    if(tps>0)u.tps=tps;if(used>0)u.used=used;
    return write.call(this,chunk,...rest);
  };
}
let localRows=[],localAt=0,localBusy=false;
async function localProbe(origin){
  try{
    const r=await fetch(origin+'/props',{redirect:'error',signal:AbortSignal.timeout(700)});
    if(!r.ok){await r.body?.cancel();return {up:true}}
    const p=await r.json().catch(()=>({}));
    return {up:true,props:true,sleeping:p.is_sleeping===true,ctx:Number(p.default_generation_settings?.n_ctx)||0,alias:typeof p.model_alias==='string'?p.model_alias:''};
  }catch{return {up:false}}
}
async function scanLocal(){
  if(localBusy||Date.now()-localAt<4000)return;
  localBusy=true;localAt=Date.now();
  try{
    const installed=new Set(installedModels()),want=new Map();
    // Orbitry's own servers, also when another program or "Start Qwen" runs them; then servers used in Local.
    for(const m of portableModels){const name=m.endpoint?m.upstream||m.id:m.id;want.set(m.origin+'|'+name,{origin:m.origin,id:m.id,installed:installed.has(m)})}
    for(const u of localUse.values()){const k=u.origin+'|'+u.model;if(!want.has(k))want.set(k,{origin:u.origin,id:u.model,installed:true})}
    const probes=new Map(await Promise.all([...new Set([...want.values()].map(x=>x.origin))].map(async o=>[o,await localProbe(o)])));
    const agentBusy=Object.values(agents).filter(a=>a.proc&&a.run?.policy?.local).map(a=>a.run.policy.local.id),rows=[];
    for(const [k,x] of want){
      const p=probes.get(x.origin),u=localUse.get(k);
      if(!p.up&&!x.installed)continue;
      if(p.alias&&p.alias!==x.id&&p.alias!==k.slice(x.origin.length+1)&&!x.installed)continue;
      const busy=u?.busy>0||agentBusy.includes(x.id);
      rows.push({name:path.basename(x.id).slice(0,60),state:busy?'Answering':!p.up?'Off':p.sleeping?'Sleeping':p.props?'Running':'Connected',busy,
        tps:u?.tps||null,ctx:p.up&&p.ctx&&u?.used?{used:u.used,window:p.ctx,pct:Math.min(1,u.used/p.ctx)}:null});
    }
    const rank={Answering:0,Running:1,Connected:2,Sleeping:3,Off:4};
    localRows=rows.sort((a,b)=>rank[a.state]-rank[b.state]);
  }catch{}finally{localBusy=false}
}

// ---------- http ----------
const body = req => new Promise(res => { let s = ''; req.setEncoding('utf8'); req.on('data', d => { if(s.length+d.length>18000000)req.destroy();else s+=d; }); req.on('end', () => { try { res(JSON.parse(s || '{}')); } catch { res({}); } }); });
const server = http.createServer(async (req, res) => {
  let url;try{url=new URL(req.url,'http://x')}catch{res.writeHead(400);return res.end()}
  if(req.url==='/ping' && req.method==='GET'){res.writeHead(200,{'content-type':'application/json'});return res.end('{"ok":true}')}
  // The local MCP process has only the tools key. All desktop routes still require the session.
  const toolCall = req.method === 'POST' && url.pathname === '/agent-tool';
  if(toolCall ? req.headers['x-tools-key'] !== TOOLS_KEY : req.headers['x-orbitry-session'] !== SESSION){
    res.writeHead(403);return res.end();
  }
  res.setHeader('Cache-Control','no-store');
  const phone=false;
  if(req.headers.host!=='127.0.0.1:'+PORT && req.headers.host!=='localhost:'+PORT ||
     req.headers.origin && req.headers.origin!==BOARD_ORIGIN) {
    res.writeHead(403); return res.end();
  }
  const json = (o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if(req.method==='GET' && /^\/canvas\/(?:[\w-]+\/)*[\w.-]+\.(?:js|css|ttf)$/.test(url.pathname)){
    const file=path.join(HERE,url.pathname.slice(1));
    if(!fs.statSync(file,{throwIfNoEntry:false})?.isFile())return json({},404);
    res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.ttf':'font/ttf'})[path.extname(file)]);
    return fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  }
  if(req.method==='GET'&&url.pathname.startsWith('/plugin-art/')){
    const p=await (await import('./library.mjs')).picture(url.pathname.slice(12));if(!p)return json({},404);
    res.writeHead(200,{'content-type':p.type,'cache-control':'private, max-age=604800','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; sandbox"});return res.end(p.data);
  }
  if(req.method==='GET'&&/^\/fonts\/[a-z0-9-]+\.woff2$/.test(url.pathname)){
    const file=path.join(HERE,url.pathname.slice(1));if(!fs.statSync(file,{throwIfNoEntry:false})?.isFile())return json({},404);
    res.writeHead(200,{'content-type':'font/woff2','cache-control':'private, max-age=604800','x-content-type-options':'nosniff'});return fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
  }
  if (req.method==='GET' && ['/display.js','/display.css','/archive.js','/surface.js','/surface.css','/library.js','/library.css','/fun.js','/fun.css','/browse.js','/browse.css','/profile.css','/fonts.css','/guide.js','/guide.css','/picker.js','/picker.css','/spelling.js','/asks.js','/asks.css','/helpers.js','/helpers.css','/tabs.js','/tabs.css','/menus.js','/menus.css','/plus.js','/draw.js','/daily.js','/go.js','/daily.css','/work.js','/work.css','/media.js','/plus.css','/care.js','/project.js','/pages.js','/flow.js','/lab.js','/lab.css','/studio.js','/studio.css','/versions.js','/versions.css','/welcome.js','/welcome.css','/profiles.js','/ai.js','/ai.css','/connect.js','/team-view.js','/team-view.css','/carousel.js','/team-dialog.js','/team-dialog.css'].includes(url.pathname)) {
    const mime=url.pathname.endsWith('.css')?'text/css':'text/javascript';
    res.writeHead(200,{'content-type':mime+'; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'});
    return res.end(fs.readFileSync(path.join(HERE,url.pathname.slice(1))));
  }
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html' || url.pathname === '/pop.html')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control':'no-store','x-frame-options':'DENY','referrer-policy':'no-referrer' }); return res.end(fs.readFileSync(path.join(HERE, url.pathname==='/pop.html'?'pop.html':'index.html')));
  }
  if (url.pathname === '/history') return json({ items: histMetaApply(scanHistory()), agents: { codex: agentCwd(agents.codex), claude: agentCwd(agents.claude) }, sessions: { codex: agents.codex.sessionId, claude: agents.claude.sessionId } });
  if (url.pathname === '/github') {
    const force = url.searchParams.has('force');if (force || !ghKnown || Date.now() - ghKnown.at > 20000) ghRefresh(force);
    return json({ ...(ghKnown || { gh: true, login: ghLogin, repos: [] }), checking: !!ghLook, requests: pubReqs.slice(-20) });
  }
  if (url.pathname === '/ping') return json({ ok: true, root: ROOT });
  // window commands for the launcher (it holds this request open until there is one)
  if (url.pathname === '/wincmd') { const w = { res, t: setTimeout(() => { winWaiters.delete(w); res.writeHead(200); res.end(''); }, 30000) }; winWaiters.add(w); req.on('close', () => { clearTimeout(w.t); winWaiters.delete(w); }); return; }
  if (url.pathname === '/mini') { lastMiniPoll = Date.now(); scanPcIfStale(); if (!boardVisible()) scanLocal();
    const label = k => { const a = agents[k]; const list = k === 'codex' ? codexModels().list : claudeModels(); const m = list.find(x => x.id === a.model); return a.liveModel || (m && m.id ? m.label : (k === 'codex' ? (codexModels().def || 'default') : 'default')); };
    const one = k => { const a = agents[k]; return { busy: !!a.proc, compacting: !!a.proc && a.kind !== 'chat', started: a.started, activity: a.activity, state: a.stateText, model: label(k), usage: a.usage, ctx: a.ctx ? { pct: a.ctx.pct } : null, pc: pc[k] }; };
    return json({ mini:phone?undefined:miniState, visible: boardVisible(), wallpaper:phone?undefined:[...views.values()].find(v=>v.visible&&v.wallpaper)?.wallpaper, clients: views.size, now: Date.now(), codex: one('codex'), claude: one('claude'), local: { rows: localRows.slice(0, 3), more: Math.max(0, localRows.length - 3) } });
  }
  if (url.pathname === '/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
    res.phone=phone; clients.add(res); req.on('close', () => clients.delete(res));
    res.write('data: ' + JSON.stringify({ t: 'snapshot', ui:uiStamp, style:styleStamp, suggestions, ...(phone?{}:{desktop:DESKTOP,displayName,approvals:[...approvalViews.values()],outputs:Object.fromEntries(outputs)}), discord: dcPub(), phone: phonePub(), root: ROOT, token: TOKEN, fileBase: `http://127.0.0.1:${FILE_PORT}/files/`, agents: { codex: pub(agents.codex), claude: pub(agents.claude) }, hist, files, models: modelLists(), defaults: { codexEffort: codexModels().defEffort } }) + '\n\n');
    return;
  }
  // Calls from orbitry-tools.mjs (any agent). Ask/plan hold the request open until the user answers.
  if (toolCall) {
    const b = await body(req), agent = b.agent === 'codex' || b.agent === 'claude' ? b.agent : null, args = b.args || {};
    if (!agent) return json({ error: 'Unknown agent.' }, 400);
    if (b.tool === 'ask_agent') {
      const a=agents[agent],run=a.run,target=agent==='codex'?'claude':'codex';
      if(!a.proc||a.stopping||a.kind!=='chat'||run?.policy.source!=='desktop'||run.policy.chat||run.policy.pc||run.policy.full)
        return json({error:'Use a normal desktop chat for helper requests.'},403);
      if(args.agent!==target||typeof args.prompt!=='string'||!args.prompt.trim()||args.prompt.length>10000)
        return json({error:'Choose the other agent and a brief prompt.'},400);
      if(run.helper)return json({error:'A helper is already running for this turn.'},409);
      const controller=run.helper=new AbortController(),id='helper-'+crypto.randomUUID();
      res.once('close',()=>controller.abort());
      try{
        const allowed=await new Promise(resolve=>{
          controller.signal.addEventListener('abort',()=>{
            if(a.run===run)requestApproval(a,id);
            resolve(false);
          },{once:true});
          requestApproval(a,id,'Ask '+agents[target].name+' to read this project',args.prompt,resolve);
        });
        if(!allowed||controller.signal.aborted||a.run!==run||a.stopping)
          return json({error:'Helper request cancelled.'},403);
        addMsg(a,{role:'note',text:'Asking '+agents[target].name+' as a helper...'});
        helpers.set(id,{view:{id,from:agent,target,log:[],prompt:clean(args.prompt,4000),start:Date.now(),state:'running'},controller});
        while(helpers.size>30)helpers.delete(helpers.keys().next().value);
        emitLocal({t:'helper',helper:helpers.get(id).view});
        const text=await askAgent({target,prompt:args.prompt,cwd:agentCwd(a),cfg:readCfg(),from:a.name,signal:controller.signal});
        helperEnd(id,'done',text);
        return json({text});
      }catch(e){helperEnd(id,controller.signal.aborted?'stopped':'failed',e.message);return json({error:clean(e.message,400)},502)}
      finally{if(run.helper===controller)delete run.helper}
    }
    if (b.tool === 'update_todos') {
      todos[agent] = (Array.isArray(args.todos) ? args.todos : []).slice(0, 40).map(t => ({ text: clean(String(t.text || ''), 200), status: ['pending', 'in_progress', 'done'].includes(t.status) ? t.status : 'pending' }));
      emitLocal({ t: 'todos', agent, todos: todos[agent] });
      const n = todos[agent].filter(t => t.status === 'done').length;
      return json({ text: `Checklist shown (${n}/${todos[agent].length} done).` });
    }
    let view;
    if (b.tool === 'ask_user') {
      const qs = (Array.isArray(args.questions) ? args.questions : []).slice(0, 4).map(q => ({ question: clean(String(q.question || ''), 400), multi: !!q.multiSelect,
        options: (Array.isArray(q.options) ? q.options : []).slice(0, 6).map(o => ({ label: clean(String(o.label || ''), 80), description: clean(String(o.description || ''), 250) })) }));
      if (!qs.length || qs.some(q => !q.question || q.options.length < 2)) return json({ error: 'Each question needs text and at least 2 options.' }, 400);
      view = { kind: 'ask', questions: qs };
    } else if (b.tool === 'propose_plan') {
      view = { kind: 'plan', title: clean(String(args.title || 'Plan'), 120), plan: String(args.plan || '').slice(0, 20000) };
    } else return json({ error: 'Unknown tool.' }, 400);
    const key = crypto.randomUUID(); Object.assign(view, { key, agent, time: Date.now() });
    const done = (text,outcome) => { if (!asks.has(key)) return; asks.delete(key); emitLocal({ t: 'askDone', key, outcome }); json({ text, outcome }); };
    asks.set(key, { view, done });
    res.on('close', () => { if (asks.delete(key)) emitLocal({ t: 'askDone', key, outcome:'interrupted' }); });
    emitLocal({ t: 'ask', view });
    return;
  }
  if (req.method !== 'POST') { res.writeHead(404); return res.end(); }
  // the launcher has no token; a custom header (which browsers cannot send cross-site without a preflight we never allow) marks it
  const fromLauncher = req.headers['x-launcher'] === '1' && url.pathname === '/quit';
  if (url.pathname !== '/open' && !fromLauncher && req.headers['x-board'] !== TOKEN) { res.writeHead(403); return res.end('forbidden'); }
  const b = await body(req);
  if(typeof b?.cwd==='string'&&/[\\/]Orbitry files[\\/]?$/.test(b.cwd))sharedFolder();
  const pick = k => k==='codex'||k==='claude' ? agents[k] : null;
  const local=!phone && req.headers['x-orbitry-desktop']===DESKTOP;
  const source=local?'desktop':'phone';
  // Model answers keep going while the page reloads.
  if(local&&b.job&&['/extra','/harness','/connect','/local-chat'].includes(url.pathname))res=jobs.open(b.job,res);
  {const no=ndaStop(url.pathname,b);if(no)return json({error:no},403)}
  switch (url.pathname) {
    case '/spelling': {
      if(!local)return json({error:'Desktop only'},403);
      const {spelling}=await import('./spelling.mjs');
      const result=await spelling(b?.word);
      return result?json(result):json({error:'Spelling unavailable'},400);
    }
    case '/library': {
      if(!local)return json({error:'Desktop only'},403);
      const {catalog,mentions,chatMentions}=await import('./library.mjs'),list=await catalog(undefined,b.fresh===true);
      if(b.reveal!==undefined){const hit=list.find(i=>i.kind+':'+i.name===b.reveal);if(hit?.folder)spawn('explorer.exe',[hit.folder],{detached:true,stdio:'ignore',windowsHide:false}).unref();return json({ok:!!hit?.folder})}
      // How often each one was named or run, so the list can be sorted by what you use.
      const maps=[mentions([...hist.commands.filter(c=>/skill/i.test(c.kind||'')).map(c=>['skill '+c.text,c.start]),...['codex','claude'].flatMap(k=>hist[k]).filter(m=>m.role==='user').map(m=>[m.text,m.time])]),...await chatMentions(path.join(HERE,'chats'))];
      return json(list.map(i=>{let uses=0,last=0;for(const m of maps){const h=m.get(i.name.toLowerCase());if(h){uses+=h[0];last=Math.max(last,h[1])}}return {...i,uses,last}}));
    }
    case '/asks': {
      if(!local)return json({error:'Desktop only'},403);
      if(b.key){
        const it=asks.get(String(b.key));if(!it)return json({ok:false});
        let text,outcome;
        if(it.view.kind==='plan'){
          if(typeof b.approve!=='boolean')return json({ok:false},400);
          outcome=b.approve?'approved':'changes';
          text=b.approve?'The user APPROVED the plan. Go ahead.':'The user did NOT approve the plan. Their feedback: '+clean(String(b.feedback||'(none)'),2000)+'\nRevise and propose again, or ask.';
        }else if(b.skip===true && !('answers' in b)){
          outcome='skipped';
          text='The user explicitly selected Skip. No answers were submitted.';
        }else{
          const ans=b.answers;
          if(!Array.isArray(ans)||ans.length!==it.view.questions.length||ans.some(a=>typeof a!=='string'||!a.trim())||b.skip)return json({ok:false},400);
          outcome='answered';
          text='The user submitted answers.\n'+it.view.questions.map((q,i)=>'Q: '+q.question+'\nA: '+clean(ans[i],1000)).join('\n\n');
        }
        it.done(text,outcome);return json({ok:true,outcome});
      }
      return json({asks:[...asks.values()].map(x=>x.view),todos});
    }
    case '/vault': {
      if(!local)return json({error:'Desktop only'},403);
      const v=await import('./vault.mjs'),items=v.library(hist,path.join(HERE,'show.txt'),chatLog.list());
      const it=['reveal','open'].map(k=>b[k]).find(x=>x!==undefined);
      const hit=it!==undefined&&items.find(i=>i.path===it);
      if(b.reveal!==undefined||b.open!==undefined){
        if(hit)spawn('explorer.exe',b.reveal!==undefined?['/select,',hit.path]:[hit.path],{detached:true,stdio:'ignore',windowsHide:false}).unref();
        return json({ok:!!hit});
      }
      return json({items});
    }
    case '/fun-chat': {
      if(!local)return json({error:'Desktop only'},403);
      const {funChat}=await import('./fun.mjs');
      return funChat(b,res,json,readCfg(),spawn,cliEnv(),nameHint());
    }
    case '/local-agent': {
      if(!local)return json({error:'Desktop only'},403);
      const result=localAgent.handle(b);
      return json(result,result.error?400:200);
    }
    case '/local-history': {
      if(!local)return json({error:'Desktop only'},403);
      const viaCore=await core('/local-history',b);
      if(viaCore)return json(viaCore.body,viaCore.status);
      const result=localHistory.handle(b);
      return json(result,result.error?400:200);
    }
    case '/chat-log': {
      if(!local)return json({error:'Desktop only'},403);
      const result=chatLog.handle(b);
      return json(result,result.error?400:200);
    }
    case '/studio': {
      if(!local)return json({error:'Desktop only'},403);
      return json(await studio.handle(b));
    }
    case '/lab': {
      if(!local)return json({error:'Desktop only'},403);
      return json(await lab.handle(b));
    }
    case '/work': {if(!local)return json({error:'Desktop only'},403);return json(await work(b))}
    case '/picture': {
      if(!local)return json({error:'Desktop only'},403);const mine=id=>!nda.refuse(b.cwd,id);if(b.action==='models')return json(await connect.pictureModels(mine));if(b.action!=='make')return json({error:'Unknown action.'},400);{const no=nda.refuse(b.cwd,String(b.id));if(no)return json({error:no})}
      const r=await connect.picture(b);if(r.error)return json(r);const dir=place(path.join(HOME,'Pictures'),'Orbitry'),d=new Date(),f=path.join(dir,(String(b.prompt).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,40)||'picture')+'-'+d.toISOString().slice(0,19).replace(/\D/g,'')+'.'+r.ext);
      try{fs.mkdirSync(dir,{recursive:true});fs.writeFileSync(f,r.data,{flag:'wx'})}catch{return json({error:'Could not save the picture in '+dir+'.'})}return json({path:f,src:'data:image/'+(r.ext==='jpg'?'jpeg':r.ext)+';base64,'+r.data.toString('base64')});
    }
    case '/shell': {if(!local)return json({error:'Desktop only'},403);return json(await shells.handle(b))}
    case '/connectors': {if(!local)return json({error:'Desktop only'},403);const r=await mcp.handle(b);if(mcp.names().length)await harness.share.up().catch(()=>{});return json(r)}
    case '/desk': {
      if(!local)return json({error:'Desktop only'},403);
      return json(await desk.handle(b));
    }
    case '/project': {
      if(!local)return json({error:'Desktop only'},403);
      if(b.action==='nda'&&b.set!==undefined&&(extrasBusy()||harness.busy()||Object.values(agents).some(a=>a.proc)))return json({error:'Wait for running agents to finish.'});
      return json(await project.handle(b));
    }
    case '/care': {
      if(!local)return json({error:'Desktop only'},403);
      return json(await care.handle(b));
    }
    case '/plus': {
      if(!local)return json({error:'Desktop only'},403);
      return json(await plus.handle(b));
    }
    case '/job': {
      if(!local)return json({error:'Desktop only'},403);
      if(b.action==='stop'){jobs.stop(b.id);return json({ok:true})}
      if(!jobs.attach(b.id,res))return json({error:'gone'},404);
      return;
    }
    case '/extra': {
      // Claude Code brings subagents itself. GPT models you pick get Orbitry's own.
      if(!local)return json({error:'Desktop only'},403);
      const killTree=p=>{try{spawnSync('taskkill',['/PID',String(p.pid),'/T','/F'],{windowsHide:true})}catch{}};
      const ls=localSpec(b.model),env=cliEnv();
      if(String(b.model||'').startsWith(LOCAL_PREFIX)){
        if(!ls)return json({error:String(b.model).slice(LOCAL_PREFIX.length)+' is not installed.'},400);
        delete env.ANTHROPIC_API_KEY;Object.assign(env,{ANTHROPIC_BASE_URL:'http://127.0.0.1:'+LOCAL_PORT,ANTHROPIC_AUTH_TOKEN:LOCAL_KEY+QUICK+(/^[a-z]{3,8}$/.test(b.effort||'')?'-'+b.effort:'')+(capOf(b.think)?'-t'+capOf(b.think):''),ANTHROPIC_MODEL:ls.id,ANTHROPIC_DEFAULT_HAIKU_MODEL:ls.id,ANTHROPIC_DEFAULT_SONNET_MODEL:ls.id,ANTHROPIC_DEFAULT_OPUS_MODEL:ls.id,
          CLAUDE_CODE_SUBAGENT_MODEL:ls.id,CLAUDE_CODE_MAX_CONTEXT_TOKENS:String(ls.ctx),CLAUDE_CODE_MAX_OUTPUT_TOKENS:'8192',ENABLE_CLAUDEAI_MCP_SERVERS:'false',CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1'});
      }
      // A long session that is picked up again starts with a note right away: reading all of it again costs the most.
      b.trim=trimOn;b.fresh=!ls&&+b.fresh>=1000?(+b.had>60000?Math.min(+b.fresh,FRESH_LEAST):+b.fresh):0;if(b.provider==='claude'&&!ls)freshEnv(env,b.fresh);
      const folder=b.cwd?chatFolder(b.cwd,''):noFolder();
      if(!folder)return json({error:"This chat's project folder is not available."},400);
      // A checkpoint that is sent along must be a real one. Without one the chat already says that there is no Undo.
      if(b.role==='builder'&&b.before!==undefined&&!validHash(b.before))return json({error:'No checkpoint, so nothing was built.'},409);
      if(ls)localTrack(ls.origin,ls.upstream||ls.id,res);
      if(b.images!==undefined&&(ls||!validImages(b.images)))return json({error:ls?ls.id+' cannot see pictures.':'Invalid picture.'},400);
      const pictures=b.images?.length?cacheImages(b.images).filter(Boolean):[];
      if(pictures.length!==(b.images?.length||0))return json({error:'Could not save the picture.'},500);
      b.more=b.cwd&&!b.aside?moreFolders(b.folders,folder):[];b.mcp=!b.aside&&!nda.find(folder)?()=>mcp.claude():null;
      {const links=b.provider==='codex'&&!b.aside&&!!b.cwd&&(b.role?b.look!==true:['edit','ask','check'].includes(b.tools)||b.links===true);
      b.kids=b.subs===true&&b.provider==='codex'&&!b.aside&&b.cwd&&(b.role||b.tools)?createKids({name:String(b.name||b.model).slice(0,40),show:showSub,start:async(k,res,json)=>{const link=links?await harness.share.bridge(folder):null;if(link){res.once('close',link.done);res.once('finish',link.done)}return extraTurn({provider:'codex',model:b.model,effort:b.effort,tools:b.role?(b.look===true?'read':b.role==='builder'?'edit':'read'):b.tools,more:b.more,trim:b.trim,fresh:b.fresh,cwd:b.cwd,chat:b.chat,notes:b.notes,link,kid:true,...k},res,json,{share:{...harness.share,helper:showSub},spawn,kill:killTree,cfg:readCfg(),env:cliEnv(),cwd:folder,local:'',pictures:[]})}}):null;
      b.link=links||b.kids?await harness.share.bridge(folder,{kids:b.kids,links}):null;}if(b.link)res.once('close',b.link.done);
      {const no=usePc(b,res,!!ls);if(no)return json({error:no},409)}
      {const r=await remember(b,folder,ls?'local':b.provider);b.notes=r.notes;b.known=r.known;b.older=r.older}
      // Without a team role it works like the connected models: only with a project folder, and after a checkpoint.
      if(b.role||!b.cwd||b.aside===true)b.tools=undefined;
      if(!b.role)b.before=['edit','ask'].includes(b.tools)?await ckpt.before(folder,'before '+String(b.name||'a model').slice(0,40)):undefined;
      return extraTurn(b,res,json,{share:{...harness.share,helper:showSub},spawn,kill:killTree,cfg:readCfg(),env,cwd:folder,local:ls?ls.id:'',pictures});
    }
    // Team roles in Chats: role instructions, and checkpoints around each builder's turn.
    case '/team': {
      if(!local)return json({error:'Desktop only'},403);
      if(b.action==='roles')return json({roles:team.roles()});
      if(b.action==='profiles')return json({profiles:profiles.list()});
      if(b.action==='profile-save'){const r=profiles.save(b.profile);return json(r,r.error?400:200)}
      if(b.action==='profile-delete')return json(profiles.remove(String(b.id||'')));
      if(b.action==='save'){const r=team.save(b);return json(r,r.error?400:200)}
      const cwd=chatFolder(b.cwd,'');
      if(!b.cwd||!cwd)return json({error:'Choose an existing project folder.'},400);
      if(b.action==='snapshot'){
        // Without a checkpoint the team still builds, like a chat does. It only says that there is no Undo.
        const hash=await ckpt.before(cwd,'team build',+process.env.ORBITRY_TEAM_WAIT||45000);
        return json(hash?{hash}:{hash:'',why:{'folder too broad':'this is a whole drive or a main folder such as Desktop or Downloads','git unavailable':'Git is not installed'}[ckpt.why(cwd)]||'saving a copy of this folder took too long'});
      }
      if(b.action==='changes'){
        const after=validHash(b.after)?b.after:validHash(b.before)?await ckpt.before(cwd,'team build end',+process.env.ORBITRY_TEAM_WAIT||45000):'';
        const r=await ckpt.changes(cwd,b.before,after);return json({...r,after},r.error?409:200);
      }
      if(b.action==='undo'){
        if(extrasBusy()||harness.busy()||Object.values(agents).some(a=>a.proc))return json({error:'Wait for running agents to finish.'},409);
        const r=await ckpt.restore(cwd,b.before);return json(r,r.ok?200:409);
      }
      return json({error:'Unknown action.'},400);
    }
    // The skills repository: list, read, save and delete the SKILL.md files in board/skills.
    case '/skills': {
      if(!local)return json({error:'Desktop only'},403);
      if(b.action==='list')return json({skills:skills.list()});
      if(b.action==='read')return json(skills.read(String(b.name||'')));
      if(b.action==='save'){const r=skills.save({name:b.name,text:b.text});return json(r,r.error?400:200)}
      if(b.action==='delete')return json(skills.remove(String(b.name||'')));
      if(b.action==='search')return json({skills:skills.search(String(b.q||''))});
      if(b.action==='folder'){const dir=path.join(HERE,'skills');try{fs.mkdirSync(dir,{recursive:true})}catch{}spawn('explorer.exe',[dir],{detached:true,stdio:'ignore',windowsHide:false}).unref();return json({ok:true})}
      return json({error:'Unknown action.'},400);
    }
    // The text of files you attached, for models that cannot open files themselves.
    case '/attached': {
      if(!local)return json({error:'Desktop only'},403);
      const files=(Array.isArray(b.paths)?b.paths:[]).slice(0,10).map(p=>{
        const path0=String(p),miss=error=>({path:path0,error});
        if(!/^[a-z]:[\\/]/i.test(path0))return miss('only files on this PC can be read');
        try{
          const st=fs.statSync(path0);if(!st.isFile())return miss('not a file');
          const fd=fs.openSync(path0,'r'),buf=Buffer.alloc(Math.min(st.size,200000));try{fs.readSync(fd,buf,0,buf.length,0)}finally{fs.closeSync(fd)}
          const wide=buf[0]===255&&buf[1]===254;if(!wide&&buf.subarray(0,8000).includes(0)||/^%PDF/.test(buf.toString('latin1',0,5)))return miss('not a text file, so its contents are not included');
          return {path:path0,text:buf.toString(wide?'utf16le':'utf8').replace(/^\uFEFF/,''),more:st.size>buf.length};
        }catch{return miss('could not be read')}
      });
      return json({files});
    }
    // Local and connected models with real tools. Every action passes harness.mjs first.
    case '/harness': {
      if(!local)return json({error:'Desktop only'},403);
      if(b.action==='status')return json({ready:harness.ready(),home:sharedFolder(),sizes:Object.fromEntries(installedModels().filter(m=>m.ctx).map(m=>[m.id,m.ctx]))});
      if(b.action==='allowed')return json({commands:harness.allowed(b.cwd?chatFolder(b.cwd,''):'',b.remove)});
      if(b.action==='limit')return json(harness.limit(b.limit));
      if(b.action==='answer'){const r=harness.answer(b);return json(r,r.error?409:200)}
      if(typeof b.text!=='string'||!b.text.trim())return json({error:'Empty message.'},400);
      const cwd=b.cwd?chatFolder(b.cwd,''):b.pc===true?noFolder():'';if(!cwd)return json({error:'Choose a project folder first, then this model can work in it.'},400);
      const onPc=b.provider==='local',spec=onPc?localSpec(LOCAL_PREFIX+String(b.model||'')):null;
      if(onPc&&!spec)return json({error:String(b.model)+' is not installed.'},400);
      b.more=moreFolders(b.folders,cwd);{const r=await remember(b,cwd,onPc?'local':String(b.model).split(':')[0],onPc?1000:1600);b.notes=r.notes;b.known=r.known;b.older=r.older}b.can='You have tools for the project folder.';b.role=undefined;if(!b.cwd)b.mode='read';
      {const no=usePc(b,res,true);if(no)return json({error:no},409)}
      const prompt=nameHint()+extraPrompt({...b,transcript:b.all},b.model),again=extraPrompt({...b,transcript:b.transcript},b.model);
      if(spec)localTrack(spec.origin,spec.upstream||spec.id,res);
      // A checkpoint first, so Versions can bring the folder back.
      b.before=b.mode!=='read'?await ckpt.before(cwd,'before '+String(b.name||'a model').slice(0,40)):null;
      const go=(b,res,json,p)=>b.provider==='cloud'&&String(b.model).startsWith('opencode:')?opencode.turn(b,res,json,{cwd,...p,mode:['read','check','edit','ask'].includes(b.mode)?b.mode:'read'}):harness.turn(b,res,json,{cwd,...p,localSpec:spec});
      b.kid=undefined;b.kids=b.subs===true&&b.cwd?createKids({name:String(b.name||b.model).slice(0,40),show:showSub,most:onPc?1:3,start:(k,res,json)=>{const c={provider:b.provider,model:b.model,mode:b.mode,effort:b.effort,chat:b.chat,max:b.max,fresh:b.fresh,think:b.think,limit:b.limit,more:b.more,notes:b.notes,can:b.can,kid:true,...k},prompt=extraPrompt(c,b.model);return go(c,res,json,{prompt,again:prompt})}}):null;
      return go(b,res,json,{prompt,again});
    }
    case '/learn': {
      if(!local)return json({error:'Desktop only'},403);
      const r=learned.handle(b);if(r.changed)emit({t:'learned'});return json(r,r.error?400:200);
    }
    case '/connect': {
      if(!local)return json({error:'Desktop only'},403);
      if(b.action==='chat'&&b.id==='opencode')return json({error:'OpenCode models cannot do this job: they only answer in a chat or a team. Choose another model here.'},409);
      if(b.action==='chat'){const r=await remember(b,b.cwd,String(b.id)),last=Array.isArray(b.messages)&&b.messages.at(-1);if(r.older&&typeof last?.content==='string')last.content+=r.older;return connect.chat(b,res,json,nameHint()+r.notes)}
      if(b.id==='opencode'){const r=await opencode.manage(b);if(r.error)return json(r,400);const v=await connect.manage({action:'list'});v.providers.push(opencode.row());return json({...v,...r})}
      if(b.wait===true)await opencode.look();else opencode.look();
      const r=await connect.manage(b);if(r.providers)r.providers.push(opencode.row());return json(r,r.error?400:200);
    }
    case '/local-warm': {
      if(!local)return json({error:'Desktop only'},403);
      try{return json(await warmModel(String(b.model||'')))}catch(e){return json({error:e.message},503)}
    }
    case '/local-chat': {
      if(!local)return json({error:'Desktop only'},403);
      const {localChat}=await import('./local-chat.mjs');
      const notes=b.agent===true&&!b.persona&&b.action!=='models'?localAgent.memory(b):'';
      try{const u=new URL(b.base);
        if(b.action!=='models'&&u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname)&&typeof b.model==='string'&&b.model&&b.model.length<=300)localMeter(localTrack(u.origin,b.model,res),res);
      }catch{}
      const mine=b.agent===true&&!b.persona&&!b.windowChoice&&b.action!=='models'&&b.aside!==true?await remember(b,b.cwd,/^http:\/\/(127\.0\.0\.1|localhost|\[::1\])[:/]/.test(String(b.base))?'local':'custom',1000):null,last=Array.isArray(b.messages)&&b.messages.at(-1);
      if(mine?.older&&typeof last?.content==='string')last.content+=mine.older;
      return localChat(b,res,json,notes,nameHint()+(mine?.notes||''));
    }
    case '/permission': {
      const a=pick(b.agent);
      if (!local || !a || !['ask','auto','full'].includes(b.mode)) return json({error:'Select a mode on this PC.'},403);
      // A turn keeps the rules it started with, so changing them is fine while one runs. Full access is for one message only and must not land on another.
      if (b.mode==='full' && (a.proc || a.queue)) return json({error:'Full access is for one message. Turn it on once this turn has finished.'},409);
      if(b.mode==='full') {
        if(b.confirmed!==true)return json({error:'Confirm full access in Orbitry.'},403);
        a.previousPermission=a.permission==='full'?'ask':a.permission;
      }
      a.permission=b.mode; emitAgent(a); return json({ok:true});
    }
    case '/answer': {
      if(!local||typeof b.allow!=='boolean')return json({error:'Use the desktop app.'},403);
      const a=pick(approvalViews.get(b.key)?.agent);
      const request=a && [...a.run.approvals.values()].find(x=>x.key===b.key);
      if(!a?.proc || !request || a.stopping)return json({error:'This request has expired.'},409);
      if(b.allow&&b.always){const k=ruleKey(a);allowRules[k]=[...new Set([...(allowRules[k]||[]),request.rule.id])];try{fs.writeFileSync(RULES_FILE,JSON.stringify(allowRules,null,1));}catch{}}
      if(b.allow&&b.session===true&&request.rule.id==='all-commands'){a.run.every=true;const id=a.sessionId||a.draft;if(id)(a.everyIn||=new Set()).add(id);emitAgent(a)}
      dismissApproval(a,request,b.allow);return json({ok:true});
    }
    case '/allowrules': {
      if(!local)return json({error:'Use the desktop app.'},403);
      if(typeof b.every==='boolean'||b.every==='all'){
        if(b.every&&b.confirmed!==true)return json({error:'Confirm this in Orbitry.'},403);
        harness.every(b.every);
        if(b.every)for(const a of Object.values(agents))if(a.run&&a.run.policy.source!=='discord')for(const r of [...a.run.approvals.values()])if(r.rule.id==='all-commands'||b.every==='all'&&r.view.cmd)dismissApproval(a,r,true);
      }
      if(typeof b.trim==='boolean'){trimOn=b.trim;flushState()}
      if(b.clear){allowRules={};try{fs.writeFileSync(RULES_FILE,'{}');}catch{}}
      else if(b.remove&&Object.hasOwn(allowRules,String(b.remove.key))){
        const k=String(b.remove.key),left=allowRules[k].filter(x=>x!==b.remove.id);if(left.length)allowRules[k]=left;else delete allowRules[k];
        try{fs.writeFileSync(RULES_FILE,JSON.stringify(allowRules,null,1));}catch(e){return json({error:'Could not save: '+e.message},500)}
      }
      if(b.sessionOff){harness.session(true);for(const a of Object.values(agents)){if(a.run)a.run.every=false;a.everyIn=null;emitAgent(a)}}
      return json({rules:allowRules,trim:trimOn,every:harness.every(),session:anyEvery()});
    }
    case '/send': {
      const text = String(b.text || '').trim(); if (!text) return json({ ok: false });
      const once=local&&typeof b.once==='string'?b.once.slice(0,60):'';if(once&&sentOnce.has(once))return json({ok:true}); // The window reloaded before it heard back and asks again.
      const unified=local&&b.unified===true;
      let targets = b.target === 'both' ? ['codex', 'claude'] : [b.target];
      if(b.parallel===true&&!local)return json({error:'Split work from the desktop app.'},403);
      const parallel=b.parallel===true?parallelPlan(b,agents,agentCwd,blockedUntil):null;
      if(parallel?.error)return json({error:parallel.error},409);
      if(parallel)targets=parallel.targets;
      else if(unified){
        targets=targets.filter(k=>pick(k)&&!blockedUntil(pick(k)));
        if(!targets.length)return json({error:'Selection unavailable. Choose an available model. Draft kept.'},409);
      }
      const both = targets.length === 2;
      const images=b.images??[];
      if(!Array.isArray(images) || images.length>3 || images.length && !local ||
        images.some(x=>typeof x!=='string' || x.length>5500000 || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(x)))
        return json({error:'Invalid capture. Retake the page in Orbitry.'},400);
      if(targets.some(k=>!pick(k)||(pick(k).later?.length||0)>=10))return json({error:'10 messages are already waiting. Try again after the next turn starts.'},409);
      const thumbs=Array.isArray(b.thumbs)?b.thumbs.filter(x=>typeof x==='string'&&x.length<40000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(x)).slice(0,3):[];
      const fullPaths=images.length?cacheImages(images):undefined,sharedId=both||unified?crypto.randomUUID():undefined;
      const invite=parallel&&/^(?:please\s+)?split (?:the |this )?(?:work|task) with (?:claude(?: code)?|codex)[.!]?$/i.test(text);
      const assignment=invite?'Continue the current project task using the latest Orbitry handoff and active claims. If the scope is unclear, limit work to read-only verification and report what is missing.':text;
      const join=parallel?.lead?'[Join '+agents[parallel.lead].name+' on this project now. Use orbitry-sync list and the latest handoff. Take a complementary part, claim files and start immediately. Do not delegate again.]\n\n':'';
      const older={};if(local&&b.back===true)for(const k of targets)older[k]=await lookBack(b,agentCwd(pick(k)),k,String(b.said||'').slice(0,8000),String(b.chat||'').slice(0,40));
      if(once){if(sentOnce.has(once))return json({ok:true});sentOnce.add(once);if(sentOnce.size>200)sentOnce.delete(sentOnce.values().next().value)}
      for (const k of targets) send(pick(k), preface(pick(k), both, sharedId) + join + assignment, text,{source,unified,paired:both||!!parallel,sharedId,images,fullPaths,thumbs:images.length&&thumbs.length?thumbs:undefined,force:local&&b.force===true,guide:local&&b.guide===true,team:local&&b.team===true,about:local&&b.about===true,folders:local?b.folders:undefined,...(local?{said:typeof b.said==='string'?b.said.slice(0,8000):'',chat:String(b.chat||'').slice(0,40),older:older[k]}:{})});
      shared('YOU  ->  ' + (both ? 'CODEX + CLAUDE CODE' : targets[0] === 'codex' ? 'CODEX' : 'CLAUDE CODE'), text);
      return json({ ok: true,...(parallel?{started:targets}:{}) });
    }
    case '/handoff': {
      const from = pick(b.from), to = pick(b.from === 'codex' ? 'claude' : 'codex'); if (!from || !from.lastReply) return json({ ok: false });
      const note = String(b.note || '').trim();
      const handed = trimReply(from.lastReply);
      send(to, preface(to, false) + `${from.name} replied:\n\n${handed}\n\n` + (note ? 'Note from the user: ' + note : 'Review it and respond.'), note || `Forwarded ${from.name}'s last reply`, { source, note: `Forwarded from ${from.name} · ~${Math.ceil(handed.length / 4)} tokens` });
      shared(`YOU  ->  ${to.name.toUpperCase()}  (forwarded ${from.name})`, note || '(forwarded last reply)');
      return json({ ok: true });
    }
    // Move the whole chat to the other provider. Its next message starts a fresh thread with the full transcript.
    case '/switch': {
      if (!local) return json({ error: 'Use the desktop app.' }, 403);
      const from = pick(b.from), to = pick(b.from === 'codex' ? 'claude' : 'codex');
      if (!from) return json({ error: 'Unknown agent.' }, 400);
      if (to.proc) return json({ error: to.name + ' is busy.' }, 409);
      const { transcript } = await import('./crossagent.mjs');
      const text = transcript(hist[from.key], from.name);
      if (!text) return json({ error: 'Nothing to move yet.' }, 400);
      to.carry = `[This chat was moved here from ${from.name}. Full conversation so far:]\n\n` + text;
      to.sessionId = null; writeText(to.sessFile, '');
      addMsg(to, { role: 'note', text: `Continuing ${from.name}'s chat. The full conversation (~${Math.ceil(text.length / 4)} tokens) is sent with your next message.` });
      addMsg(from, { role: 'note', text: `Chat moved to ${to.name}.` });
      emitAgent(to); return json({ ok: true });
    }
    // Helpers panel: list recent helpers, or stop a running one.
    case '/helpers': {
      if (!local) return json({ error: 'Use the desktop app.' }, 403);
      if (b.stop) { const h = helpers.get(String(b.stop)); let ok = false; if (h?.view.state === 'running') { if (h.controller) { h.controller.abort(); ok = true; } else ok = !!h.stop?.(); } return json({ ok }); }
      return json({ helpers: [...helpers.values()].map(h => h.view) });
    }
    // Rewind to before a user message: {agent,id,files?,chat?}. files puts the project back as it was when that turn started;
    // chat drops that message and everything after it, and the next message starts a fresh thread with the earlier transcript.
    // {agent,undo:hash} puts the files back to how they were just before a rewind.
    case '/rewind': {
      if (!local) return json({ error: 'Use the desktop app.' }, 403);
      const a = pick(b.agent); if (!a) return json({ error: 'Unknown agent.' }, 400);
      if (a.proc || a.queue || a.later?.length) return json({ error: 'Stop the current turn and clear queued messages first.' }, 409);
      if (b.undo) { const r = await ckpt.restore(String(b.cwd || agentCwd(a)), String(b.undo)); if (r.ok) addMsg(a, { role: 'note', text: 'Rewind undone. Files are back to how they were before it.' }); return json(r, r.ok ? 200 : 409); }
      const m = hist[a.key].find(x => x.id === Number(b.id) && x.role === 'user');
      if (!m) return json({ error: 'That message is not in this chat.' }, 404);
      const files = b.files !== false, chat = b.chat !== false;
      let undo = '', cwd = m.ckptCwd || agentCwd(a);
      if (files) {
        if (!m.ckpt) return json({ error: 'No file checkpoint for that message' + (ckpt.why(cwd) ? ' (' + ckpt.why(cwd) + ')' : '') + '. Rewind the chat only.' }, 409);
        const r = await ckpt.restore(cwd, m.ckpt);
        if (!r.ok) return json(r, 409);
        undo = r.undo;
      }
      if (chat) {
        const keep = hist[a.key].filter(x => x.id < m.id);
        const { transcript } = await import('./crossagent.mjs');
        const text = transcript(keep, a.name);
        hist[a.key] = keep;
        hist.commands = hist.commands.filter(c => c.agent !== a.key || c.start < m.time);
        a.carry = text ? '[The user rewound this chat to an earlier point. Conversation so far:]\n\n' + text : '';
        a.sessionId = null; writeText(a.sessFile, ''); a.lastReply = keep.findLast(x => x.role === 'agent')?.text || '';
        a.ctx = null; delete todos[a.key]; emitLocal({ t: 'todos', agent: a.key, todos: [] });
        keep.push({ id: ++seq, time: Date.now(), role: 'note', text: 'Rewound to before "' + clean(m.text, 80) + '"' + (files ? ' (chat and files)' : ' (chat only)') + '.' });
        persist(); persistHist(); emit({ t: 'history', agent: a.key, msgs: keep, resetCommands: true });
        for (const c of hist.commands) if (c.agent === a.key) emit({ t: 'cmd', cmd: c });
        emitAgent(a);
      } else addMsg(a, { role: 'note', text: 'Files rewound to before "' + clean(m.text, 80) + '". Chat kept.' });
      return json({ ok: true, text: m.text, undo, cwd });
    }
    // Changes for the diff panel. scope: turn (since a message's checkpoint; default the last one), uncommitted, branch.
    case '/diff': {
      if (!local) return json({ error: 'Use the desktop app.' }, 403);
      const a = pick(b.agent); if (!a) return json({ error: 'Unknown agent.' }, 400);
      const scope = b.scope || 'turn';
      if (scope === 'turn') {
        const m = b.id ? hist[a.key].find(x => x.id === Number(b.id)) : hist[a.key].findLast(x => x.role === 'user' && x.ckpt);
        if (!m?.ckpt) return json({ error: 'No checkpoint yet. It is saved when a turn starts.' }, 404);
        const r = await ckpt.diffSince(m.ckptCwd || agentCwd(a), m.ckpt);
        return json(r.error ? r : { scope, id: m.id, ...r }, r.error ? 409 : 200);
      }
      const cwd = agentCwd(a);
      if ((await run('git', ['rev-parse', '--show-toplevel'], cwd)).code) return json({ error: 'This folder is not a git repository.' }, 409);
      let base = 'HEAD';
      if (scope === 'branch') {
        let def = (await run('git', ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], cwd)).out;
        if (!def) for (const n of ['origin/main', 'origin/master', 'main', 'master']) if (!(await run('git', ['rev-parse', '--verify', '-q', n], cwd)).code) { def = n; break; }
        const mb = def ? await run('git', ['merge-base', 'HEAD', def], cwd) : { code: 1 };
        if (mb.code || !mb.out) return json({ error: 'Could not find the main branch to compare with.' }, 409);
        base = mb.out;
      } else if (scope !== 'uncommitted') return json({ error: 'Unknown scope.' }, 400);
      const [n, p, u] = await Promise.all([run('git', ['-c', 'core.quotepath=false', 'diff', '--numstat', '-M', base], cwd), run('git', ['-c', 'core.quotepath=false', 'diff', '-M', base], cwd), run('git', ['-c', 'core.quotepath=false', 'ls-files', '--others', '--exclude-standard'], cwd)]);
      const r = ckpt.parse(n.out, p.out);
      for (const f of u.out.split('\n').filter(Boolean).slice(0, 500)) r.files.push({ path: f, add: null, del: 0, untracked: true });
      return json({ scope, base, ...r });
    }
    // Local AI setup for this PC: detect GPUs, install the matching engine (CUDA for NVIDIA, Vulkan for AMD), get models.
    // {action:'status',refresh?} | {action:'engine',engine} install (if needed) and use it | {action:'model',file} download a model.
    // Progress arrives as {t:'localsetup',job:{name,state,done,total,error}} events.
    // Bring your own model: {action:'list'|'scan'} | {action:'add',id,path,ctx?,agent?} | {action:'add',kind:'endpoint',id,base,model,agent?} | {action:'remove',id}
    case '/local-models': {
      if (!local) return json({ error: 'Use the desktop app.' }, 403);
      const { localModels } = await import('./local-chat.mjs');
      const r = localModels(b || {});
      return json(r, r.error ? 400 : 200);
    }
    case '/local-setup': {
      if (!local) return json({ error: 'Use the desktop app.' }, 403);
      const g = await import('./gpu.mjs');
      if(b.action==='policy'){
        try{return json({policy:b.value?g.setPolicy(b.value):g.policy()})}
        catch(e){return json({error:e.message},400)}
      }
      if(b.action==='transfer'){
        try{g.transfer(b.name,b.op);return json({ok:true})}catch(e){return json({error:e.message},409)}
      }
      if(!g.managed())return json({error:'Connection mode is enabled.'},409);
      const tell = job => {
        if(job.error==='Download cancelled.')job.state='cancelled';
        if(job.state==='done')job={...job,state:'installing'};
        g.jobs.set(job.name,job);
        emitLocal({ t: 'localsetup', job: { ...job } });
      };
      const busy = key => ['downloading','paused','cancelling','installing'].includes(g.jobs.get(key)?.state);
      if (b.action === 'engine') {
        if (typeof b.engine!=='string'||!Object.hasOwn(g.ENGINES,b.engine)) return json({ error: 'Unknown engine.' }, 400);
        if (Object.keys(g.ENGINES).some(busy)) return json({ error: 'An engine is already installing.' },409);
        const done = () => { g.chooseEngine(b.engine); g.resetEngineCache(); tell({ name: b.engine, state: 'ready', done: 1, total: 1 }); };
        if (g.installedEngines().includes(b.engine)) { done(); return json({ ok: true, installed: true }); }
        g.installEngine(b.engine, tell).then(done).catch(e => tell({ name: b.engine, state: 'failed', error: e.message }));
        return json({ ok: true, started: true });
      }
      if (b.action === 'model') {
        if (typeof b.file!=='string'||!Object.hasOwn(g.MODEL_FILES,b.file)) return json({ error: 'Unknown model.' }, 400);
        if (busy(b.file)) return json({ error: 'This model is already downloading.' },409);
        g.installModel(b.file, tell).then(() => tell({ name: b.file, state: 'installed', done: 1, total: 1 }), e => tell({ name: b.file, state: 'failed', error: e.message }));
        return json({ ok: true, started: true });
      }
      if (b.refresh) g.resetEngineCache();
      const e = await g.engine();
      return json({
          policy:g.policy(),available:e.available,selectionError:e.selectionError,home: g.HOME, gpus: e.gpus, best: g.bestEngine(e.gpus), engine: e.engine, wanted:e.wanted, devices: e.devices, vram: e.vram,
        engines: Object.entries(g.ENGINES).map(([id, x]) => ({ id, label: x.label, mb: x.files.reduce((s, f) => s + f[2], 0), installed: g.installedEngines().includes(id) })),
          models: portableModels.filter(m=>Object.hasOwn(g.MODEL_FILES,m.weights)).map(({id,weights:file,origin,agent})=>{
            const bytes=g.MODEL_FILES[file][2];
            return {id,file,base:origin+'/v1',agent,gb:+(bytes/1e9).toFixed(1),installed:fs.statSync(g.HOME+'/'+file,{throwIfNoEntry:false})?.size===bytes};
          }),
        jobs: [...g.jobs.values()],
      });
    }
    case '/chatonly': {
      if (!local) return json({ error: 'Use the desktop app.' }, 403);
      for (const k of b.agent === 'both' ? ['codex', 'claude'] : [b.agent]) { const a = pick(k); if (a) { a.chatOnly = !!b.on; emitAgent(a); } }
      persist(); return json({ ok: true });
    }
    case '/unqueue': {
      const a = pick(b.agent); if (!a) return json({ ok: false });
      const all = [a.queue, ...(a.later || [])].filter(Boolean), job = all.find(j => j.msgId === Number(b.id));
      if (!job) { unflag(a, [{ msgId: Number(b.id) }], 'not sent'); return json({ ok: false, error: 'That message is no longer queued.' }); }
      const rest = all.filter(j => j !== job); a.queue = rest.shift() || null; a.later = rest;
      const m = hist[a.key].find(x => x.id === job.msgId); if (m) { m.queued = false; m.cancelled = true; m.note = (m.note || 'You') + ' · cancelled'; updMsg(a, m); }
      emitAgent(a); persist(); return json({ ok: true });
    }
    case '/sendnow': {
      const a = pick(b.agent); if (!a) return json({ ok: false });
      const all = [a.queue, ...(a.later || [])].filter(Boolean), job = all.find(j => j.msgId === Number(b.id));
      if (!job) { unflag(a, [{ msgId: Number(b.id) }], 'not sent'); return json({ ok: false, error: 'That message is no longer queued. Send it again if you still need it.' }); }
      if (b.force === true && local) { forceNow(a, job); persist(); return json({ ok: true, forced: true }); }
      // Send now = steer, like Claude Code and Codex: the message joins the running turn and the agent replies to it.
      // It never stops the current task; only Stop does that. If steering is not possible, it moves to the front of the queue.
      if(a.paused||a.proc&&a.stopping)return json({ok:false,error:'Resume the queue or wait for Stop to finish.'},409);
      if (a.proc && !a.computerUse && a.run?.steer && (job.source || 'desktop') === 'desktop') {
        // Without this the agent finishes its current step first and answers minutes later.
        const runAtSend=a.run;const ok = await a.run.steer(STEER_NOTE + job.prompt, job.images || []);
        if(a.run!==runAtSend||a.stopping||![a.queue,...(a.later||[])].includes(job))return json({ok:false,error:'The task or queue changed. Check the chat.'},409);
        if (ok && a.proc) {
          const left = [a.queue, ...(a.later || [])].filter(j => j && j !== job); a.queue = left.shift() || null; a.later = left;
          const m = hist[a.key].find(x => x.id === job.msgId); if (m) { m.queued = false; m.current = true; m.note = (m.note || 'You') + ' · sent into the current task'; updMsg(a, m); }
          emitAgent(a); persist(); return json({ ok: true, steered: true });
        }
      }
      const rest = all.filter(j => j !== job); a.queue = job; a.later = rest; a.paused = false;
      if (!a.proc) { const q = nextJob(a); emitAgent(a); if (q) start(a, q); }
      else { emitAgent(a); persist(); return json({ ok: true, steered: false, note: 'It can\'t join this step, so it\'s next in line.' }); }
      return json({ ok: true });
    }
    case '/pause': {
      for (const k of b.target === 'both' ? ['codex', 'claude'] : [b.target]) { const a = pick(k); if (!a) continue;
        if(a.paused===!!b.paused)continue; a.paused = !!b.paused; addMsg(a, { role: 'note', text: a.paused ? 'Queue paused. The active turn continues. Use Stop to cancel it.' : 'Resumed.' });
        if (!a.paused && !a.proc) { const q = nextJob(a); if (q) { emitAgent(a); start(a, q); continue; } }
        emitAgent(a); }
      persist();return json({ ok: true });
    }
    case '/mini-state': {
      if(!local)return json({error:'Desktop only'},403);
      const str=(v,n)=>typeof v==='string'?v.replace(/\s+/g,' ').slice(0,n):'';
      miniState={at:Date.now(),accent:/^#[0-9a-f]{6}$/i.test(b.accent||'')?b.accent:'',off:b.off===true,limits:b.limits!==false,see:Math.min(100,Math.max(40,+b.see||100)),more:Math.max(0,+b.more||0),
        rows:(Array.isArray(b.rows)?b.rows:[]).slice(0,5).map(r=>({id:str(r.id,40),name:str(r.name,80),who:str(r.who,80),doing:str(r.doing,120),state:['work','ask','done','failed'].includes(r.state)?r.state:'work',since:+r.since||0}))};
      return json({ok:true});
    }
    case '/wallacc': { const c = String(b.rgb || ''); if (/^\d{1,3},\d{1,3},\d{1,3}$/.test(c)) try { fs.writeFileSync(path.join(HERE, 'pc-glow-color.txt'), c); } catch {} return json({ ok: true }); }
    case '/stop': for (const k of b.target === 'both' ? ['codex', 'claude'] : [b.target]) if (pick(k)) stop(pick(k)); persist();return json({ ok: true });
case '/turn-changes': {
      if(!local||!['codex','claude'].includes(b.agent))return json({error:'Desktop only'},403);
      const c=hist[b.agent].find(m=>String(m.id)===String(b.id))?.edits;
      if(!c)return json({error:'Turn no longer available'},404);
      return json({cwd:c.cwd,...await ckpt.between(c.cwd,c.before,c.after,true)});
    }
    case '/versions': {
      if(!local)return json({error:'Desktop only'},403);
      if(['back','merge'].includes(b.action)&&(extrasBusy()||Object.values(agents).some(a=>a.proc)))return json({error:'Wait for running agents to finish.'},409);
      // A copy of a project under NDA is under NDA as well, for the same services.
      try{const r=await versions(b),x=b.action==='fork'&&r.cwd&&nda.find(b.cwd);if(x&&!nda.find(r.cwd))nda.set(r.cwd,true,x.ok);return json(r)}catch(e){return json({error:e.message},409)}
    }
    case '/run': {
      if(!local)return json({error:'Desktop only'},403);
      if(b.action==='start')return codeRunner.start(b,res,json);
      if(b.action==='stop')return json({ok:codeRunner.stop(String(b.id||''))});
      if(b.action==='input')return json({ok:codeRunner.input(String(b.id||''),b.text??'')});
      return json({error:'Unknown action'},400);
    }
    case '/canvas': {
      if(!local)return json({error:'Desktop only'},403);
      const dir=place(path.join(HOME,'Documents'),'Orbitry Canvas');
      const valid=ext=>/^(txt|js|ts|py|rs|html|css|json|md|sh|ps1|cpp|c|cs|java|go|lua|sql|xml|yaml|rb|php|swift|kt|bat|toml)$/.test(ext);
      if(b.action==='save'){
        if(typeof b.ext!=='string'||!valid(b.ext)||typeof b.text!=='string')return json({error:'Invalid snippet'},400);
        const file='snippet-'+crypto.randomUUID()+'.'+b.ext;
        try{
          fs.mkdirSync(dir,{recursive:true});
          fs.writeFileSync(path.join(dir,file),b.text,{flag:'wx'});
          return json({file,path:path.join(dir,file)});
        }catch{return json({error:'Could not save in '+dir},500)}
      }
      if(typeof b.file!=='string'||!/^snippet-[a-f0-9-]{36}\.\w+$/.test(b.file)||!valid(b.file.split('.')[1]))return json({error:'Invalid file'},400);
      const target=path.join(dir,b.file);
      if(!fs.lstatSync(target,{throwIfNoEntry:false})?.isFile())return json({error:'Saved copy missing. Save again.'},404);
      const programs=path.join(process.env.LOCALAPPDATA||HOME,'Programs');
      let exe,args;
      if(b.action==='show'){exe=path.join(process.env.SystemRoot,'explorer.exe');args=['/select,',target]}
      else if(b.action==='code'){
        exe=[programs,process.env.ProgramFiles,process.env['ProgramFiles(x86)']].filter(Boolean).map(p=>path.join(p,'Microsoft VS Code','Code.exe')).find(p=>fs.existsSync(p));
        args=['--reuse-window',target];
      }else if(b.action==='idle'&&target.endsWith('.py')){
        exe=pythonHomes().map(d=>path.join(d,'pythonw.exe')).find(p=>fs.existsSync(p)&&fs.existsSync(path.join(path.dirname(p),'Lib','idlelib','__main__.py')));
        args=['-I','-m','idlelib','-e',target];
      }else return json({error:'Unknown action'},400);
      if(!exe)return json({error:(b.action==='code'?'VS Code':'Python with IDLE')+' not found in standard installation folders.'},404);
      const child=cp.spawn(exe,args,{detached:true,stdio:'ignore'});
      child.once('error',()=>json({error:'Could not launch editor or Explorer'},500));
      child.once('spawn',()=>{child.unref();json({ok:true})});return;
    }

    case '/activity': {
      if(!local)return json({error:'Desktop only'},403);
      if(b.action==='record'){
        const count=n=>Number.isSafeInteger(n)&&n>=0&&n<100000000?n:0;
        const row=usageEntry('local',String(b.model||'').slice(0,300),String(b.chat||'').slice(0,64),'',Date.now(),'','',count(b.tokens));
        row.length=count(b.length);row.duration=count(b.duration);row.effort=['think','fast'].includes(b.effort)?b.effort:'';
        if(!row.length)return json({error:'Missing prompt length'},400);
        if(row.estimated)row.tokens=Math.ceil((row.length+count(b.output))/4);
        row.estimated||=!!b.estimated;row.meter=2;
        activity.push(row);saveActivity();return json({ok:true});
      }
      await Promise.all(usageHistory.map(h=>h.sync()));const all=usageHistory.reduce((rows,h)=>h.merge(rows),activity);
      return json({rows:all.filter(x=>!x.daily&&x.time>=cutoff()),archive:all.filter(x=>x.daily||x.time<cutoff()).map(({time,tokens,duration,estimated})=>({time,tokens,duration,estimated})),chats:localHistory.handle({action:'list'}).chats});
    }
    case '/profile': {
      if(typeof b.name!=='string'||b.name.length>48||/[\p{Cc}\p{Zl}\p{Zp}]/u.test(b.name))return json({error:'Use a single line up to 48 characters.'},400);
      const old=displayName;
      displayName=b.name.trim();
      flushState();
      try{if(JSON.parse(fs.readFileSync(STATE_FILE,'utf8')).displayName!==displayName)throw Error()}
      catch{displayName=old;return json({error:'Could not save your name.'},500)}
      return json({ok:true,displayName});
    }
    case '/effort': if (pick(b.agent)) { pick(b.agent).effort = String(b.effort || ''); emitAgent(pick(b.agent)); } return json({ ok: true });
    case '/model': if (pick(b.agent)) { pick(b.agent).model = String(b.model || ''); emitAgent(pick(b.agent)); } return json({ ok: true });
    case '/new': {
      const a=pick(b.agent); if(!a)return json({ok:false});
      if(a.proc){a.newAfter={name:String(b.name||'').trim().slice(0,120)};addMsg(a,{role:'note',text:'A new chat will start when this turn ends.'});return json({ok:true,queued:true});}
      newChat(a,agentCwd(a),String(b.name||'').trim().slice(0,120));
      return json({ok:true});
    }
    case '/compact': for (const k of b.target === 'both' ? ['codex', 'claude'] : [b.target]) if (pick(k)) compact(pick(k),source); return json({ ok: true });
    case '/pcmode': {
      const a=pick(b.agent);
      if(!local || !a || b.confirmed!==true)return json({error:'Confirm this task in Orbitry on this PC.'},403);
      const task=typeof b.task==='string'?b.task.trim():'';
      if(!task || task.length>500)return json({error:'Enter a task of up to 500 characters.'},400);
      if(a.proc || a.queue || a.paused || a.chatOnly || restartPending)
        return json({error:'Wait for updates and choose an idle agent in work mode with its queue running.'},409);
      if(a.key==='claude' && a.sessionId && (a.ctx?.used>=250000 || (a.autoCompact && a.ctx?.used>=a.autoCompact)))
        return json({error:'Compact this chat first, then confirm the task again.'},409);
      if(pcControl.busy()||Object.values(agents).some(x=>x.computerUse))return json({error:'Another model is using the PC.'},409);
      a.pcName=String(b.name||'').replace(/[\r\n]/g,' ').trim().slice(0,30);
      send(a,preface(a,false)+task,task,{source:'desktop',pc:true,note:'You · Computer use'});
      return a.computerUse?json({ok:true,started:true}):json({error:'Computer use could not start.'},409);
    }
    case '/autocompact': if (pick(b.agent)) { pick(b.agent).autoCompact = Math.max(0, parseInt(b.tokens, 10) || 0); emitAgent(pick(b.agent)); } return json({ ok: true });
    case '/context': for (const k of b.target === 'both' ? ['codex', 'claude'] : [b.target]) if (pick(k)) refreshCtx(pick(k)); return json({ ok: true });
    case '/vis': if (b.id) { if (b.closing) views.delete(b.id); else views.set(b.id, { visible: !!b.visible, at: Date.now(),wallpaper:local&&b.wallpaper?{height:Number(b.wallpaper.height),fps:Number(b.wallpaper.fps)}:null }); } return json({ ok: true });
    // An older Codex/Claude chat, read only, so Sandbox can show it and carry on in the same session.
    case '/older': {
      const k=pick(b.agent)?.key,item=k&&scanHistory().find(i=>i.id===b.id&&i.agent===k);
      if(!item)return json({error:'That chat is no longer available.'},404);
      const msgs=loadTranscript({key:k},item.id).filter(m=>(m.role==='user'||m.role==='agent')&&m.text).map(m=>({user:m.role==='user',text:m.text,time:m.time}));
      return json({msgs,cwd:item.cwd&&fs.statSync(item.cwd,{throwIfNoEntry:false})?.isDirectory()?item.cwd:''});
    }
    case '/resume': {
      const a=pick(b.agent);if(!a||a.proc)return json({error:'Agent busy.'},409);
      const item=scanHistory().find(i=>i.id===b.id&&i.agent===a.key);
      if(!item)return json({error:'That chat is no longer available.'},404);
      if(!item.cwd || !fs.statSync(item.cwd,{throwIfNoEntry:false})?.isDirectory())return json({error:'The original project folder is unavailable.'},400);
      switchTo(a,item.id,item.cwd,'Opened '+(hmeta.names[item.id]||item.title));
      return json({ok:true});
    }
    case '/subchat': {
      if(!local)return json({error:'Desktop only'},403);
      const rows=b.rows;
      if(!Array.isArray(rows)||!rows.length||rows.length>2||new Set(rows.map(x=>x?.agent)).size!==rows.length)return json({error:'Select one or both chats.'},400);
      for(const row of rows){
        const a=pick(row?.agent);
        if(!a||!a.sessionId||row.parent!==a.sessionId||a.proc||a.queue||a.later?.length)return json({error:'Chat changed or still working. Finish queued messages and reopen New subchat.'},409);
        if(typeof row.handoff!=='string'||row.handoff.length>2400||!row.handoff.trim())return json({error:'Enter a handoff of up to 2,400 characters.'},400);
        if(!fs.statSync(agentCwd(a),{throwIfNoEntry:false})?.isDirectory())return json({error:'Project folder unavailable.'},409);
      }
      const title='Subchat - '+(String(b.title||'').trim().slice(0,90)||new Date().toLocaleString());
      for(const row of rows){
        const a=pick(row.agent);
        newChat(a,agentCwd(a),title,row);
      }
      persistHist();emit({t:'sessions'});return json({ok:true});
    }
    case '/newin': {
      const name=String(b.name||'').trim().slice(0,120);
      const ks=[...new Set(Array.isArray(b.agents)?b.agents:[])];
      if(!ks.length||ks.some(k=>!pick(k)||pick(k).proc))return json({error:'Choose an idle agent first.'},409);
      const cwd=b.none===true?noFolder():String(b.cwd||agentCwd(pick(ks[0]))).trim().replace(/^"|"$/g,'');
      if(!path.isAbsolute(cwd)||!fs.statSync(cwd,{throwIfNoEntry:false})?.isDirectory())return json({error:'Select an existing project folder.'},400);
      for(const k of ks)newChat(pick(k),path.resolve(cwd),name);
      return json({ok:true});
    }
    case '/usagecheck': { claudeUsageCheck(); return json({ ok: true }); }
    case '/setup': {
      if (!local) return json({ error: 'Desktop only' }, 403);
      try { const r = await setup(b); if (/^(?:job|answer|files|folders)$/.test(b.action)) return json(r); if (b.only === 'gh' || !b.only) ghChecked = 0; if (b.only === 'claude' || !b.only && !b.action) askVersion(); return json(r); } catch (e) { return json({ error: e.message }); }
    }
    case '/orbitry-github': {
      if (!local) return json({ error: 'Desktop only' }, 403);
      try {
        if (b.action === 'photo') return json(await orbitryHub.photo(await ghStatus(b.force) || String(b.login || '')));
        if (b.action === 'check') return json(await orbitryHub.check(!!b.force));
        if (b.action === 'releases') return json(await orbitryHub.releases());
        if (b.action === 'installVersion') return json(await orbitryHub.install(String(b.version || ''), true));
        if (b.action === 'install') return json(await orbitryHub.install(b.version));
        return json({ error: 'Unknown action' }, 400);
      } catch (e) { return json({ error: e.name === 'TimeoutError' || e.message === 'fetch failed' ? 'Could not reach GitHub.' : e.message }); }
    }
    case '/github/connect':
      if (!local) return json({ error: 'Desktop only' }, 403);
      ghChecked = 0; return json(await setup({ action: 'login', id: 'gh' }).catch(e => ({ error: e.message })));
    case '/github/act': {
      const req = b.id ? pubReqs.find(r => r.id === b.id) : null; const o = req || { action: b.action, cwd: b.cwd, tag: b.tag, title: b.title };
      if (req) req.status = 'running'; emit({ t: 'publish', requests: pubReqs.slice(-20) });
      const r = await publish(o); if (req) { req.status = r.ok ? 'done' : 'failed'; req.out = r.out; }
      emit({ t: 'publish', requests: pubReqs.slice(-20) });
      shared('YOU  ->  GITHUB', (r.ok ? 'Published: ' : 'Publish failed: ') + o.action + ' ' + o.cwd + (o.tag ? ' ' + o.tag : '') + '\n' + r.out);
      return json(r);
    }
    case '/github/decline': { const req = pubReqs.find(r => r.id === b.id); if (req) req.status = 'declined'; emit({ t: 'publish', requests: pubReqs.slice(-20) }); return json({ ok: true }); }
    case '/phone': { return json({error:'Phone access disabled in private mode'},403);
      if (b.mode === 'wifi' || b.mode === 'anywhere') { if (b.mode !== phoneMode) { phoneMode = b.mode; persist(); phoneStop(); if (phoneOn) phoneStart(); } }
      if (b.on === true) { phoneOn = true; persist(); phoneStart(); } else if (b.on === false) { phoneOn = false; persist(); phoneStop(); }
      if (b.pair) { if (!phoneSrv) phoneStart(); const secret = crypto.randomBytes(24).toString('hex'); pairing = { state: 'new', secretHash: sha(secret), expires: Date.now() + 3 * 60000, url: `http://${phoneIp}:${PHONE_PORT}/pair#${secret}` }; }
      if (b.approve && pairing && pairing.state === 'waiting') pairing.state = 'approved';
      if (b.reject && pairing) pairing.state = 'rejected';
      if (b.revoke) { devices = devices.filter(d => d.id !== b.revoke); saveDevices(); }
      emitPhone(); return json(phonePub());
    }
    case '/win': {
      const c = ['min', 'max', 'drag', 'full'].includes(b.a) ? b.a : null; if (!c) return json({ error: 'bad' });
      return json({ ok: winSend(c) });
    }
    case '/suggest': return json({suggestions});
    case '/walllite': {
      const src = String(b.path || ''); if (!/\.(mp4|webm|mov|mkv|avi)$/i.test(src) || !fs.existsSync(src)) return json({ path: src });
      // Never wait on the copy: play the original now (no blurry preview stand-in); the light copy is used once it exists.
      if (b.dropped !== true && !needsLite(src)) return json({ path: src });
      const job = liteVideo(src); const ready = await Promise.race([job, new Promise(r => setTimeout(() => r(null), 300))]);
      return json({ path: ready || src, pending: !ready });
    }
    case '/histmeta': {
      const id = String(b.id || ''); if (!id && !b.unhideAll) return json({ error: 'no id' });
      if (typeof b.name === 'string') { const n = b.name.trim().slice(0, 120); if (n) hmeta.names[id] = n; else delete hmeta.names[id]; }
      if (b.pin === true) hmeta.pinned[id] = Date.now(); else if (b.pin === false) delete hmeta.pinned[id];
      if (b.hide === true) { hmeta.hidden[id] = Date.now(); delete hmeta.pinned[id]; } else if (b.hide === false) delete hmeta.hidden[id];
      if (b.unhideAll) hmeta.hidden = {};
      try { writeAtomic(HMETA, JSON.stringify(hmeta, null, 1)); } catch {}
      for(const a of Object.values(agents))if(id===(a.sessionId||a.draft))emitAgent(a);
      return json({ ok: true, hidden: Object.keys(hmeta.hidden).length });
    }
    case '/resolve': {
      // find a file an agent mentioned by a short name, inside that agent's folder (or the shared folder)
      const name = String(b.name || '').replace(/\\/g, '/').replace(/^\.\//, ''); if (!name || name.includes('..')) return json({});
      const roots = [b.cwd, agentCwd(agents.claude), agentCwd(agents.codex)].filter(Boolean).map(r => path.resolve(r));
      for (const r of roots) { const p = path.join(r, name); if (fs.existsSync(p)) return json({ path: p }); }
      const want = name.toLowerCase(), skip = new Set(['node_modules', '.git', 'dist', 'build', 'target', '.svelte-kit', 'edge-profile']); let n = 0;
      const walk = (d, depth) => { if (depth > 7 || n > 20000) return null; let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return null; }
        for (const e of ents) { n++; const p = path.join(d, e.name); if (e.isFile() && p.replace(/\\/g, '/').toLowerCase().endsWith('/' + want)) return p; }
        for (const e of ents) if (e.isDirectory() && !skip.has(e.name) && !e.name.startsWith('.')) { const f = walk(path.join(d, e.name), depth + 1); if (f) return f; } return null; };
      for (const r of roots) { const f = walk(r, 0); if (f) return json({ path: f }); }
      return json({});
    }
    case '/memory': {
      if (typeof b.text === 'string') { const p = memEnsure(); try { fs.writeFileSync(p, b.text); } catch (e) { return json({ error: e.message }); } }
      return json(memRead());
    }
    case '/discord': {
      if(!local)return json({error:'Desktop only'},403);
      if (typeof b.token === 'string' && b.token.trim()) {
        const t = b.token.trim(); if (!/^[\w.-]{50,100}$/.test(t)) return json(Object.assign(dcPub(), { error: 'That does not look like a bot token.' }));
        const enc = dpapi('protect', t); if (!enc) return json(Object.assign(dcPub(), { error: 'Could not encrypt the token.' }));
        dc.tokenEnc = enc; tokCache = null; saveDc();
      }
      if (b.enable === true && dc.tokenEnc) { dcFails = 0; dc.enabled = true; dcStart(); } else if (b.enable === false) { dc.enabled = false; saveDc(); dcStop('off'); }
      if (b.reconnect && dc.enabled) dcStart();
      if (b.pair) dcPair = { code: String(crypto.randomInt(100000, 1000000)), expires: Date.now() + 10 * 60000, tries: 0 };
      if (b.unpair) { delete dc.models; delete dc.target; delete dc.ownerId; delete dc.channelId; delete dc.ownerName; delete dc.channelName; delete dc.guildName; saveDc(); }
      if (b.forget) { dcPair = null; dcErr = ''; dcStop('off'); dc = {}; tokCache = null; dcBot = null; saveDc(); }
      emitDc(); return json(dcPub());
    }
    case '/open': if(typeof b.chat==='string'&&/^[a-z0-9]{4,40}$/.test(b.chat))emitLocal({t:'goto',chat:b.chat}); openWindow(); return json({ ok: true });
    case '/openext': {
      const t = String(b.target || '').trim(); if (!t) return json({ ok: false });
      if (/^https?:\/\//i.test(t)) {
        const browsers={Brave:'BraveSoftware/Brave-Browser/Application/brave.exe',Edge:'Microsoft/Edge/Application/msedge.exe',Chrome:'Google/Chrome/Application/chrome.exe',Firefox:'Mozilla Firefox/firefox.exe'};
        const browser=Object.hasOwn(browsers,b.browser)?b.browser:'Brave';
        const brave=[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
          .map(root=>path.join(root,browsers[browser])).find(p=>fs.existsSync(p));
        if(!brave)return json({error:browser+' is unavailable. Choose another browser in Display settings.'});
        const child=spawn(brave,browser==='Firefox'?['-new-window',t]:['--new-window','--window-position='+arg('x','1920')+','+arg('y','0'),t],{detached:true,stdio:'ignore',windowsHide:false});
        child.on('error',()=>{});child.unref();
      }
      else if (fs.existsSync(t)) spawn('explorer.exe', [t], { detached: true, stdio: 'ignore', windowsHide: false }).unref();
      return json({ ok: true });
    }
    case '/quit': json({ ok: true }); return quit();
  }
  res.writeHead(404); res.end();
});

server.on('error', async e => {
  if (e.code === 'EADDRINUSE') { // already running: just open another window
    if (!argv.includes('--no-window')) openWindow();
    setTimeout(() => process.exit(0), 500);
  } else { console.error(e); process.exit(1); }
});
const MIME = { html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', glb: 'model/gltf-binary', gltf: 'model/gltf+json', wasm: 'application/wasm', txt: 'text/plain; charset=utf-8', md: 'text/plain; charset=utf-8' };
const fileServer = http.createServer((req, res) => {
  const cors = { 'access-control-allow-origin': BOARD_ORIGIN, 'access-control-expose-headers': 'x-board-mtime, content-length', 'cache-control': 'no-store' };
  let u;try{u=new URL(req.url,'http://x')}catch{res.writeHead(400);return res.end()} const pre = '/files/';
  // The browser asks first whether the board may read a file. The answer holds no data, and only the board gets a yes.
  if(req.method==='OPTIONS'&&req.headers.origin===BOARD_ORIGIN&&req.headers.host==='127.0.0.1:'+FILE_PORT){res.writeHead(204,{'access-control-allow-origin':BOARD_ORIGIN,'access-control-allow-headers':'x-orbitry-session','access-control-allow-methods':'GET, HEAD'});return res.end()}
  if(req.headers['x-orbitry-session']!==SESSION||req.headers.host!=='127.0.0.1:'+FILE_PORT||req.headers.origin&&req.headers.origin!==BOARD_ORIGIN){res.writeHead(403);return res.end()}
  res.setHeader('Content-Security-Policy',"sandbox; default-src 'none'");
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (!u.pathname.startsWith(pre)) { res.writeHead(404); return res.end(); }
  let p;try{p=path.normalize(decodeURIComponent(u.pathname.slice(pre.length)))}catch{res.writeHead(400);return res.end()}
  if(!/^[a-z]:[\\/]/i.test(p)){res.writeHead(403);return res.end()}
  let st; try { st = fs.statSync(p); } catch { res.writeHead(404, cors); return res.end('Not found: ' + p); }
  if (st.isDirectory()) {
    let entries = []; try { entries = fs.readdirSync(p, { withFileTypes: true }).map(e => { let size = 0, mtime = 0; try { const s2 = fs.statSync(path.join(p, e.name)); size = s2.size; mtime = s2.mtimeMs; } catch {} return { name: e.name, dir: e.isDirectory(), size, mtime }; }); } catch {}
    res.writeHead(200, Object.assign({ 'content-type': 'application/x-board-dir+json' }, cors)); return res.end(JSON.stringify({ path: p, entries }));
  }
  const ext = path.extname(p).slice(1).toLowerCase(); const type = MIME[ext] || 'application/octet-stream';
  const range = req.headers.range && req.headers.range.match(/bytes=(\d*)-(\d*)/);
  if (range) {
    // "bytes=-N" means the last N bytes; clamp the end; refuse impossible ranges instead of crashing the stream.
    const start = range[1] ? +range[1] : Math.max(0, st.size - (+range[2] || 0)), end = range[1] && range[2] ? Math.min(+range[2], st.size - 1) : st.size - 1;
    if (!(range[1] || range[2]) || start > end || start >= st.size) { res.writeHead(416, Object.assign({ 'content-range': `bytes */${st.size}` }, cors)); return res.end(); }
    res.writeHead(206, Object.assign({ 'content-type': type, 'content-range': `bytes ${start}-${end}/${st.size}`, 'accept-ranges': 'bytes', 'content-length': end - start + 1 }, cors));
    return fs.createReadStream(p, { start, end }).on('error',()=>res.destroy()).pipe(res);
  }
  res.writeHead(200, Object.assign({ 'content-type': type, 'content-length': st.size, 'accept-ranges': 'bytes', 'x-board-mtime': String(Math.round(st.mtimeMs)) }, cors));
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(p).on('error',()=>res.destroy()).pipe(res);
});
fileServer.on('error', () => {});
fileServer.listen(FILE_PORT, '127.0.0.1');
// Once per list of private folders: Windows then refuses them to the accounts Codex runs its commands under.
if(PORT===47821)setTimeout(()=>{const x=readCfg().codex_exe;if(x&&fs.existsSync(x))codexLock(spawn,x,path.join(place(process.env.LOCALAPPDATA||HOME,'Orbitry'),'private-lock.json')).then(r=>{if(r==='failed')console.warn('Codex could not lock the private folders.')})},8000);
server.listen(PORT, '127.0.0.1', () => { if (!argv.includes('--no-window')) openWindow(); });

// ---------- auto-update ----------
// index.html changes: tell open pages to reload. server.mjs changes: restart once no agent is working.
const mtime = f => { try { return fs.statSync(path.join(HERE, f)).mtimeMs; } catch { return 0; } };
const uiVersion=()=>['index.html','draw.js','daily.js','go.js','daily.css','work.js','work.css','browse.js','browse.css','guide.js','guide.css','display.js','display.css','surface.js','archive.js','fun.js','fun.css','picker.js','picker.css','spelling.js','asks.js','asks.css','tabs.js','tabs.css','menus.js','menus.css','plus.js','media.js','plus.css','care.js','project.js','pages.js','flow.js','lab.js','lab.css','studio.js','studio.css','versions.js','versions.css','welcome.js','welcome.css','profiles.js','ai.js','ai.css','connect.js','team-view.js','team-view.css','carousel.js','team-dialog.js','team-dialog.css'].map(mtime).join('/');
const serverVersion=()=>['server.mjs','connect.mjs','setup.mjs','jobs.mjs','opencode.mjs','learn.mjs','recall.mjs','harness.mjs','harness-guard.mjs','allow.mjs','providers.mjs','shellwords.mjs','runtime.mjs','crossagent.mjs','checkpoints.mjs','localproxy.mjs','gpu.mjs','parallel.mjs','local-agent.mjs','local-chat.mjs','extras.mjs','team.mjs','model-tools.mjs','tool-loop.mjs','fun.mjs','spelling.mjs','local-history.mjs','chat-log.mjs','core.mjs','lab.mjs','studio.mjs','studio-desk.mjs','bigsafe.mjs','site.mjs','hunt.mjs','project.mjs','pc.mjs','kids.mjs','mcp.mjs','trim.mjs','subs.mjs'].map(mtime).join('/');
// Esc pressed during full computer use: pc-mcp writes a stop file. Stop that turn and switch control off.
function pcStopFile(a) { return path.join(HERE, 'pc-stop-' + a.key + '.flag'); }
setInterval(() => { for (const a of Object.values(agents)) if (a.computerUse && fs.existsSync(pcStopFile(a))) {
  try { fs.rmSync(pcStopFile(a), { force: true }); } catch {}
  a.computerUse = false; addMsg(a, { role: 'note', text: 'You pressed Esc: computer control stopped and switched OFF. Turn it on again to continue.' });
  if (a.proc) { a.stopping = true; stopProcess(a.proc); } emitAgent(a);
} }, 300);
// Show every computer-use screenshot in the chat, like Claude's own computer use does.
setInterval(() => { for (const a of Object.values(agents)) {
  const f = path.join(HERE, 'pc-shots-' + a.key + '.jsonl'), tmp = f + '.reading';
  if (!fs.existsSync(f)) continue;
  try { fs.renameSync(f, tmp); } catch { continue; }
  let lines = []; try { lines = fs.readFileSync(tmp, 'utf8').split('\n'); fs.rmSync(tmp, { force: true }); } catch {}
  for (const l of lines) { let s; try { s = JSON.parse(l); } catch { continue; }
    if (typeof s.thumb === 'string' && s.thumb.length < 60000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(s.thumb) && path.dirname(String(s.full)) === imageCache)
      addMsg(a, { role: 'shot', text: clean(String(s.text || 'Screenshot'), 200), thumbs: [s.thumb], fullPaths: [s.full] }); }
} }, 700);
// After a restart, carry on with messages that were waiting.
setTimeout(() => { for (const a of Object.values(agents)) if (!a.proc && !a.paused && a.queue) { const q = nextJob(a); emitAgent(a); if (q) start(a, q); } }, 2500);
// New models show up while Orbitry is open: Claude Code's and Codex's own lists every minute, connected services twice a day.
let modelStamp = JSON.stringify(modelLists());
setInterval(() => { try { const m = modelLists(), now = JSON.stringify(m); if (now !== modelStamp) { modelStamp = now; emit({ t: 'models', models: m }); } } catch {} }, 60000).unref();
const freshModels = () => connect.refresh().then(changed => { if (changed) emit({ t: 'models', connected: true }); }).catch(() => {});
setTimeout(freshModels, 15000).unref(); setInterval(freshModels, 12 * 3600000).unref();
let uiStamp=uiVersion(),styleStamp=mtime('surface.css'),srvStamp=serverVersion(),restartPending=false;
setInterval(() => {
  const style=mtime('surface.css');if(style && style!==styleStamp){styleStamp=style;emitLocal({t:'style',version:style});}
  const u = uiVersion(); if (u !== uiStamp) { uiStamp = u; emit({ t: 'reload' }); }
  const sv = serverVersion(); if (sv !== srvStamp) { srvStamp = sv; restartPending = true; emit({ t: 'update', pending: true }); }
  if (restartPending && !localAgent.running && !jobs.busy() && !extrasBusy() && !codeRunner.busy() && !shells.busy() && !Object.values(agents).some(a => a.proc)) selfRestart();
}, 1500);
setInterval(()=>{
  if(!restartPending&&server.listening)try{localAgent.tick()}catch{console.warn('Local scheduler could not advance.')}
},15000).unref();
function selfRestart() {
  restartPending = false; flushState(); flushHist();
  try { const chk = spawnSync(process.execPath, ['--check', path.join(HERE, 'server.mjs')]); if (chk.status !== 0) { emit({ t: 'update', error: String(chk.stderr || '').slice(0, 400) }); return; } } catch {}
  emit({ t: 'update', restarting: true });
  setTimeout(() => {
    for (const c of clients) try { c.end(); } catch {}
    server.close(); fileServer.close();
    const keep = argv.filter(x => x !== '--no-window');
    const args = [path.join(HERE, 'server.mjs'), ...keep, '--no-window'];
    setTimeout(() => { spawn(process.execPath, args, { env:{...process.env,ORBITRY_SESSION:SESSION}, detached: true, stdio: 'ignore', windowsHide: true, cwd: ROOT }).unref(); process.exit(0); }, 400);
  }, 600);
}
process.on('SIGINT', quit);
// A crash is written down with its cause. The app then starts the server again (AgentBoard.cs).
process.on('uncaughtException', e => { try { fs.appendFileSync(path.join(HERE, 'server-error.txt'), new Date().toISOString() + ' ' + (e?.stack || e) + '\n\n'); flushState(); flushHist(); } catch {} process.exit(1); });
