#!/usr/bin/env node
// Orbitry coordination: atomic file/task claims shared by Codex and Claude Code.
// Usage:
//   node sync.mjs claim  <agent> <file-or-task> [note]   exit 0 = yours, exit 2 = held by the other agent
//   node sync.mjs release <agent> <file-or-task>|--all
//   node sync.mjs list
//   node sync.mjs log <agent> <one-line message>          append to the shared handoff log (kept to 40 lines)
// A claim older than 30 minutes is stale and may be taken over.
import fs from 'node:fs'; import path from 'node:path';
import {fileURLToPath} from "node:url"; const DIR = path.dirname(fileURLToPath(import.meta.url));
const LOCKS = path.join(DIR, 'locks'), LOG = path.join(DIR, 'log.md'), STALE = 30 * 60e3;
fs.mkdirSync(LOCKS, { recursive: true });
const [cmd, agent, target, ...rest] = process.argv.slice(2);
// Canonical path: follows junctions (junction to real path) so aliases share one lock.
const canon = t => { const p = path.resolve(t); try { return fs.realpathSync.native(p); } catch { try { return path.join(fs.realpathSync.native(path.dirname(p)), path.basename(p)); } catch { return p; } } };
const keyOf = t => canon(t).toLowerCase().replace(/[^a-z0-9._-]+/g, '_').slice(-120) + '.lock';
const isPath = t => /[\\/.]/.test(t);
const fileFor = t => path.join(LOCKS, isPath(t) ? keyOf(t) : t.toLowerCase().replace(/[^a-z0-9._-]+/g, '-') + '.lock');
const read = f => { try { const [who, at, ...n] = fs.readFileSync(f, 'utf8').trim().split(' '); return { who, at: Date.parse(at), note: n.join(' ') }; } catch { return null; } };
const ok = a => a === 'claude' || a === 'codex';
const WORDS = {
  CLAUDE_WORDS: /\b(debug\w*|bug\w*|crash\w*|leak\w*|slow\w*|lag\w*|freez\w*|memory|ram|cpu|perf\w*|audit\w*|security|token\w*|usage|race|deadlock|investigat\w*|why|broken|errors?|fail\w*|server|backend|discord|sync|compact\w*)\b/g,
  CODEX_WORDS: /\b(ui|button\w*|layout|colou?rs?|style\w*|css|theme|animation\w*|icons?|menu|lobby|wallpaper|font\w*|align\w*|spacing|panel\w*|tabs?|design|look\w*|screen|add|build|feature\w*|page)\b/g,
};
// Which agent suits a part: explicit "claude:"/"codex:" prefix, else keywords, else either.
const roleOf = t => { const m = /^(claude|codex|backend|ui)\s*:/i.exec(t); if (m) return { backend: 'claude', ui: 'codex' }[m[1].toLowerCase()] || m[1].toLowerCase();
  const c = (t.toLowerCase().match(WORDS.CLAUDE_WORDS) || []).length, x = (t.toLowerCase().match(WORDS.CODEX_WORDS) || []).length; return c > x ? 'claude' : x > c ? 'codex' : 'any'; };
const PARTS = path.join(DIR, 'parts'); fs.mkdirSync(PARTS, { recursive: true });
const boardFile = id => path.join(PARTS, String(id).toLowerCase().replace(/[^a-z0-9._-]+/g, '-') + '.json');
const loadBoard = id => { try { return JSON.parse(fs.readFileSync(boardFile(id), 'utf8')); } catch { return null; } };
const saveBoard = (id, b) => fs.writeFileSync(boardFile(id), JSON.stringify(b, null, 1));
const showBoard = b => b.parts.map(p => `#${p.n} [${p.done ? 'done' : p.who ? p.who : 'open'}${p.role !== 'any' ? ', suits ' + p.role : ''}] ${p.text}${p.note ? ' — ' + p.note : ''}`).join('\n');
const logLine = (a, msg) => { const old = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean) : [];
  fs.writeFileSync(LOG, [...old, `${new Date().toLocaleTimeString()} ${a}: ${msg.replace(/\s+/g, ' ').slice(0, 300)}`].slice(-40).join('\n') + '\n'); };

// Serialize short operations, including stale takeover and log read/modify/write.
// A crash leaves a guard. Fail closed rather than delete a live writer's guard.
const guard=path.join(DIR,'.sync-busy');
const pause=new Int32Array(new SharedArrayBuffer(4));
for(let attempt=0;;attempt++){
  try{fs.mkdirSync(guard);break;}
  catch(e){
    if(e.code!=='EEXIST')throw e;
    if(attempt>=150){console.error('Coordination busy. Do not edit. Check active sync processes before clearing '+guard);process.exit(2);}
    Atomics.wait(pause,0,0,20);
  }
}
process.on('exit',()=>fs.rmdirSync(guard));
if (cmd === 'claim') {
  if (!ok(agent) || !target) { console.error('usage: claim <claude|codex> <file-or-task> [note]'); process.exit(1); }
  const f = fileFor(target), line = `${agent} ${new Date().toISOString()} ${target}${rest.length ? ' — ' + rest.join(' ') : ''}\n`;
  for (let i = 0; i < 2; i++) {
    try { fs.writeFileSync(f, line, { flag: 'wx' }); console.log('claimed: ' + target); process.exit(0); }
    catch (error) {
      if(error.code!=='EEXIST')throw error;
      const c = read(f);
      if(!c || !ok(c.who) || !Number.isFinite(c.at))process.exit(2);
      if (c?.who === agent) { fs.writeFileSync(f, line); console.log('already yours: ' + target); process.exit(0); }
      if (c && Date.now() - c.at < STALE) { console.log(`HELD by ${c.who} since ${new Date(c.at).toLocaleTimeString()}: ${c.note}`); process.exit(2); }
      try { fs.unlinkSync(f); } catch {} // stale: take over
    }
  }
  process.exit(2);
} else if (cmd === 'release') {
  for (const n of fs.readdirSync(LOCKS)) {
    const f = path.join(LOCKS, n), c = read(f);
    if (c?.who === agent && (target === '--all' || f === fileFor(target))) { fs.unlinkSync(f); console.log('released: ' + c.note); }
  }
} else if (cmd === 'list') {
  const all = fs.readdirSync(LOCKS).map(n => read(path.join(LOCKS, n))).filter(Boolean);
  if (!all.length) console.log('no claims');
  for (const c of all) console.log(`${c.who.padEnd(6)} ${Date.now() - c.at > STALE ? '(stale) ' : ''}${new Date(c.at).toLocaleTimeString()}  ${c.note}`);
} else if (cmd === 'log') {
  if (!ok(agent)) { console.error('usage: log <claude|codex> <message>  (agent name comes first)'); process.exit(1); }
  const msg = [target, ...rest].join(' ').replace(/\s+/g, ' ').slice(0, 300);
  const old = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8').split('\n').filter(Boolean) : [];
  fs.writeFileSync(LOG, [...old, `${new Date().toLocaleTimeString()} ${agent}: ${msg}`].slice(-40).join('\n') + '\n');
  console.log('logged');
} else if (cmd === 'who') {
  // Instant owner lookup for a file or task text. Files win over keywords. Default: codex (main coding).
  const t = [agent, target, ...rest].filter(Boolean).join(' ').toLowerCase();
  const CODEX_FILES = /(index\.html|\.css\b|surface\.|fun\.|library\.|archive\.|\.cs\b|\.xaml\b)/;
  const CLAUDE_FILES = /(server\.mjs|local-chat\.mjs|model-tools\.mjs|sync\.mjs|discord\.json|history\.json)/;
  const { CLAUDE_WORDS, CODEX_WORDS } = WORDS;
  let owner, why;
  if (CLAUDE_FILES.test(t)) { owner = 'claude'; why = 'backend file'; }
  else if (CODEX_FILES.test(t)) { owner = 'codex'; why = 'UI file'; }
  else {
    const c = (t.match(CLAUDE_WORDS) || []).length, x = (t.match(CODEX_WORDS) || []).length;
    owner = c > x ? 'claude' : x > c ? 'codex' : null; why = `keywords claude:${c} codex:${x}`;
  }
  // Ties go to whoever has had fewer tasks, so work splits evenly. Both agents call `who` for the
  // same message, so a decision is remembered by task text for 15 min and counted only once.
  const SPLIT = path.join(DIR, 'split.json');
  let s; try { s = JSON.parse(fs.readFileSync(SPLIT, 'utf8')); } catch { s = {}; }
  s = { claude: s.claude || 0, codex: s.codex || 0, seen: (s.seen || []).filter(e => Date.now() - e.at < 15 * 60e3) };
  const prev = s.seen.find(e => e.t === t);
  if (prev) owner = prev.owner, why += prev.tie ? ' — tie, balanced' : '';
  else {
    const tie = !owner;
    if (tie) { owner = s.claude < s.codex ? 'claude' : s.codex < s.claude ? 'codex' : (Math.random() < .5 ? 'claude' : 'codex'); why += ' — tie, balanced'; }
    s[owner]++; s.seen.push({ t, owner, tie, at: Date.now() }); s.seen = s.seen.slice(-50);
    fs.writeFileSync(SPLIT, JSON.stringify(s));
  }
  why += ` (split claude:${s.claude} codex:${s.codex})`;
  console.log(`lead: ${owner} (${why}). Lead: plan <task-id> into parts. Other agent: take <task-id> (exit 4 = no plan yet, retry shortly).`);
} else if (cmd === 'plan') {
  // Lead splits a task: plan <agent> <task-id> "part" "part" ...  (prefix a part "claude:"/"codex:" to steer it)
  if (!ok(agent) || !target || !rest.length) { console.error('usage: plan <claude|codex> <task-id> "part 1" "part 2" ...'); process.exit(1); }
  const b = loadBoard(target);
  if (b && b.parts.some(p => !p.done)) { console.log(`already planned by ${b.lead}:\n` + showBoard(b)); process.exit(2); }
  const nb = { lead: agent, at: Date.now(), parts: rest.map((text, i) => ({ n: i + 1, text, role: roleOf(text), who: null, at: 0, done: false })) };
  saveBoard(target, nb); logLine(agent, `${target} planned ${rest.length} parts — other agent: take ${target}`);
  console.log(showBoard(nb));
} else if (cmd === 'take') {
  // Grab your next part: your unfinished one, else an open part that suits you, else any open part.
  if (!ok(agent) || !target) { console.error('usage: take <claude|codex> <task-id>'); process.exit(1); }
  const b = loadBoard(target);
  if (!b) { console.log('no plan yet: wait for the lead to run plan, or plan it yourself'); process.exit(4); }
  for (const p of b.parts) if (p.who && !p.done && Date.now() - p.at > STALE) p.who = null; // stale: reopen
  const mine = b.parts.find(p => p.who === agent && !p.done);
  const open = b.parts.filter(p => !p.who && !p.done);
  const pick = mine || open.find(p => p.role === agent) || open.find(p => p.role === 'any') || open[0];
  if (!pick) { const left = b.parts.filter(p => !p.done); console.log(left.length ? 'nothing open; other agent still on:\n' + showBoard({ parts: left }) : 'all parts done'); process.exit(3); }
  pick.who = agent; pick.at = Date.now(); saveBoard(target, b);
  console.log(`${mine ? 'still yours' : 'took'} #${pick.n}: ${pick.text}`);
} else if (cmd === 'done') {
  // done <agent> <task-id> <part-number> [note]
  const b = loadBoard(target), p = b?.parts.find(q => q.n === +rest[0]);
  if (!ok(agent) || !p) { console.error('usage: done <claude|codex> <task-id> <part-number> [note]'); process.exit(1); }
  if (p.who && p.who !== agent) { console.log(`#${p.n} is ${p.who}'s`); process.exit(2); }
  Object.assign(p, { who: agent, done: true, note: rest.slice(1).join(' ') }); saveBoard(target, b);
  logLine(agent, `${target} #${p.n} done: ${p.text}${p.note ? ' — ' + p.note : ''}`);
  const left = b.parts.filter(q => !q.done).length;
  console.log(left ? `done. ${left} left — run take ${target} for the next one` : 'done. all parts finished');
} else if (cmd === 'board') {
  const id = ok(agent) ? target : agent; // board <task-id>, agent name optional
  const b = id && loadBoard(id);
  if (!b) { console.log('no plan for ' + id); process.exit(4); }
  console.log(`lead ${b.lead}\n` + showBoard(b));
} else if (cmd === 'newchat') {
  // Ask Orbitry to start a fresh chat for this agent. It starts right away if idle, otherwise when the current turn ends.
  if (!ok(agent)) { console.error('usage: newchat <claude|codex> [name]'); process.exit(1); }
  fs.writeFileSync(path.join(DIR,'..','board', 'new-chat.' + agent), [target, ...rest].filter(Boolean).join(' ').slice(0, 120));
  console.log('new chat requested for ' + agent + ' (starts when this turn ends)');
} else { console.log('commands: claim | release | list | log | who | plan | take | done | board | newchat'); }
