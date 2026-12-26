// Saved Chats (tabs.js): one JSON file per chat in board/chats, so every message is kept on this PC,
// not only the browser's copy. The board sends the whole chat after each change; list returns them all.
import fs from 'node:fs';
import path from 'node:path';

const ID = /^[a-z0-9]{4,40}$/, MAX_CHATS = 300, MAX_MSGS = 3000, MAX_TEXT = 200000;
const HASH = /^[0-9a-f]{40}$/, SESSION = /^[\w-]{8,80}$/, ROLES = ['planner', 'builder', 'auditor'];
const num = v => Number.isFinite(v) ? v : undefined;
// Team roles, each chat's own Codex/Claude session, and what each builder did.
function team(v, ids) {
  if (!v || typeof v !== 'object') return undefined;
  const ok = x => ids.has(x) ? x : '';
  return { planner: ok(v.planner), auditor: ok(v.auditor), builders: (Array.isArray(v.builders) ? v.builders : []).filter(x => ids.has(x)).slice(0, 4), fixes: v.fixes === 'auto' ? 'auto' : Math.min(5, Math.max(0, +v.fixes || 0)), approve: v.approve !== false,
    ...kits(v), ...(v.flow ? { flow: flow(v.flow, ok) } : {}),
    ...(v.no?.planner || v.no?.auditor ? { no: { ...(v.no.planner ? { planner: true } : {}), ...(v.no.auditor ? { auditor: true } : {}) } } : {}),
    ...(v.names && typeof v.names === 'object' ? { names: Object.fromEntries(ROLES.filter(k => typeof v.names[k] === 'string' && v.names[k]).map(k => [k, v.names[k].slice(0, 40)])) } : {}),
    ...(Array.isArray(v.steps) && v.steps.length ? { steps: v.steps.filter(s => s && /^[a-z0-9]{2,20}$/i.test(String(s.id))).slice(0, 8).map(s => ({ id: s.id, name: str(s.name, 40) || 'Helper', who: ok(s.who), when: ['plan', 'build', 'audit', 'end'].includes(s.when) ? s.when : 'audit', text: str(s.text, 6000) || '', ...(s.edit === true ? { edit: true } : {}) })) } : {}),
    ...(Array.isArray(v.tasks) && v.tasks.length ? { tasks: v.tasks.filter(Boolean).slice(0, 8).map(x => ({ title: str(x.title, 600) || '', who: ok(x.who), files: (Array.isArray(x.files) ? x.files : []).filter(f => typeof f === 'string').slice(0, 20).map(f => f.slice(0, 400)) })) } : {}) };
}
// The team as boxes and lines (flow.js).
const FID = /^[a-z0-9]{2,20}$/i;
function flow(v, ok) {
  if (!v || !Array.isArray(v.nodes)) return undefined;
  const nodes = v.nodes.filter(n => n && FID.test(String(n.id))).slice(0, 12).map(n => ({ id: n.id, name: str(n.name, 40) || 'Role', who: ok(n.who), text: str(n.text, 6000) || '', x: Math.round(Math.min(2e4, Math.max(-2e4, +n.x || 0))), y: Math.round(Math.min(2e4, Math.max(-2e4, +n.y || 0))), ...(n.edit === true ? { edit: true } : {}), ...(n.check === true ? { check: true } : {}), ...(n.ask === true ? { ask: true } : {}) }));
  const has = new Set(nodes.map(n => n.id));
  return nodes.length ? { on: v.on === true, rounds: Math.min(5, Math.max(1, +v.rounds || 2)), nodes, links: (Array.isArray(v.links) ? v.links : []).filter(l => l && has.has(l.a) && has.has(l.b) && l.a !== l.b).slice(0, 60).map(l => ({ a: l.a, b: l.b, when: ['pass', 'fix'].includes(l.when) ? l.when : 'ok' })) } : undefined;
}
function flowRun(v) {
  if (!v || typeof v.goal !== 'string') return undefined;
  const pick = (o, f) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([k]) => FID.test(k)).slice(0, 12).map(([k, x]) => [k, f(x)]).filter(([, x]) => x));
  return { goal: v.goal.slice(0, 12000), at: +v.at || 0, stage: ['run', 'done', 'failed', 'stopped'].includes(v.stage) ? v.stage : 'stopped', state: pick(v.state, x => ['todo', 'now', 'ok', 'failed', 'skip'].includes(x) && x), did: pick(v.did, x => x && typeof x.text === 'string' && { text: x.text.slice(0, 8000), ...(['pass', 'fix'].includes(x.verdict) ? { verdict: x.verdict } : {}) }) };
}
// Skills and memory of one agent in the team. Key: planner, auditor, w:<worker> or s:<your own role>.
function kits(v) {
  const pick = (o, f) => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {}).filter(([k]) => /^(planner|builder|auditor|[ws]:.{1,260})$/.test(k)).slice(0, 40).map(([k, x]) => [k, f(x)]).filter(([, x]) => x?.length || x === true));
  const out = { skills: pick(v.skills, x => (Array.isArray(x) ? x : []).filter(n => /^[a-z0-9][a-z0-9-]{0,39}$/.test(String(n))).slice(0, 12)), memory: pick(v.memory, x => str(x, 4000)), learns: pick(v.learns, x => x === true), effort: pick(v.effort, x => /^(auto|none|minimal|low|medium|high|xhigh|max|ultra)$/.test(x) && x) };
  return Object.fromEntries(Object.entries(out).filter(([, o]) => Object.keys(o).length));
}
function sessions(v) {
  const out = {};
  for (const k of Object.keys(v || {}).filter(k => /^(codex|claude|p:[a-z0-9]{4,20}|agent:(codex|claude)~\d)$/.test(k)).slice(0, 10)) if (SESSION.test(String(v?.[k] || ''))) out[k] = v[k];
  return out;
}
const work = m => ({
  ...(ROLES.includes(m.role) ? { role: m.role } : {}), ...(m.dir ? { dir: str(m.dir, 120) } : {}), ...(m.step?.id ? { step: { id: str(m.step.id, 20), name: str(m.step.name, 40) } } : {}),
  ...(m.task && typeof m.task === 'object' ? { task: { n: +m.task.n || 0, of: +m.task.of || 0, title: str(m.task.title, 200), details: str(m.task.details, 4000), from: str(m.task.from, 80), round: +m.task.round || 0 } } : {}),
  ...(Array.isArray(m.steps) ? { steps: m.steps.slice(-60).filter(Boolean).map(s => ({ id: str(s.id, 80), tool: str(s.tool, 30), text: str(s.text, 160), add: num(s.add), del: num(s.del), diff: str(s.diff, 20000) || undefined, ok: s.ok === true ? true : s.ok === false ? false : undefined })) } : {}),
  ...(Array.isArray(m.files) ? { files: m.files.slice(0, 200).filter(f => f && typeof f.path === 'string').map(f => ({ path: str(f.path, 400), add: num(f.add), del: num(f.del) })) } : {}),
  ...(HASH.test(m.before || '') ? { before: m.before } : {}), ...(HASH.test(m.after || '') ? { after: m.after } : {}), ...(m.cwd ? { cwd: str(m.cwd, 400) } : {}), ...(m.undone ? { undone: true } : {})
});
const THUMB = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
const lines = l => (Array.isArray(l) ? l : []).slice(0, 6).filter(b => b && typeof b.title === 'string').map(b => ({ title: b.title.slice(0, 200), detail: str(b.detail, 300) || '', after: str(b.after, 160) || '' }));
const proof = p => ({ page: str(p.page, 400) || '', ok: p.ok === true, clicks: Math.min(99, +p.clicks || 0), at: +p.at || 0, bugs: lines(p.bugs), minor: lines(p.minor), ...Object.fromEntries(['desk', 'phone'].filter(k => typeof p[k] === 'string' && p[k].length < 120000 && THUMB.test(p[k])).map(k => [k, p[k]])), ...(p.test?.name ? { test: { name: str(p.test.name, 120), ok: p.test.ok === true, by: str(p.test.by, 80) || '' } } : {}), ...(p.audit ? { audit: str(p.audit, 80) } : {}), ...(p.error ? { error: str(p.error, 200) } : {}) });
// Who came and went, small previews of pictures, changed files, and where a message came from.
const extra = m => ({
  ...(typeof m.think === 'string' && m.think ? { think: m.think.slice(-12000), ...(+m.thinkEnd > +m.thinkMs ? { thinkMs: +m.thinkMs, thinkEnd: +m.thinkEnd } : {}) } : {}),
  ...(Array.isArray(m.thinks) && m.thinks.length ? { thinks: m.thinks.slice(-200).filter(x => x && typeof x.text === 'string' && x.text).map(x => ({ text: x.text.slice(0, 200000), after: str(x.after, 80) || '', from: +x.from || 0, to: +x.to || 0 })) } : {}),
  ...(['who', 'sum', 'recap'].includes(m.event) ? { event: m.event } : {}),
  ...(Array.isArray(m.subs) && m.subs.length ? { subs: m.subs.slice(-20).filter(h => h && typeof h.id === 'string').map(h => ({ id: str(h.id, 120), from: str(h.from, 80), target: str(h.target, 80), native: true, name: str(h.name, 80), prompt: str(h.prompt, 4000), state: ['done', 'stopped', 'failed'].includes(h.state) ? h.state : 'stopped', start: +h.start || 0, end: +h.end || +h.start || 0, result: str(h.result, 8000), log: (Array.isArray(h.log) ? h.log : []).slice(-60).filter(Boolean).map(x => typeof x.say === 'string' ? { say: x.say.slice(0, 4000) } : { id: str(x.id, 80), tool: str(x.tool, 30), text: str(x.text, 200), ok: x.ok !== false }) })) } : {}),
  ...(m.proof && typeof m.proof === 'object' ? { proof: proof(m.proof) } : {}),
  ...(typeof m.recall === 'string' && m.recall ? { recall: m.recall.slice(0, 200) } : {}),
  ...(m.saved === true ? { saved: true } : {}),
  ...(+m.capped > 0 ? { capped: +m.capped } : {}),
  ...(+m.cut?.n > 0 ? { cut: { n: Math.min(9999, +m.cut.n), tokens: +m.cut.tokens || 0 } } : {}),
  ...(+m.fresh?.n > 0 ? { fresh: { n: Math.min(99, +m.fresh.n), from: +m.fresh.from || 0, to: +m.fresh.to || 0 } } : {}),
  ...(m.event === 'who' && Array.isArray(m.was) ? { was: m.was.slice(0, 8).filter(Boolean).map(x => ({ id: str(x.id, 260), label: str(x.label, 80) })) } : {}),
  ...(Array.isArray(m.shots) ? { shots: m.shots.slice(0, 3).filter(s => s && typeof s.thumb === 'string' && s.thumb.length < 60000 && THUMB.test(s.thumb)).map(s => ({ thumb: s.thumb, ...(s.still ? { still: true } : {}), ...(s.full ? { full: str(s.full, 400) } : {}) })) } : {}),
  ...(typeof m.app === 'string' && m.app ? { app: str(m.app, 400) } : {}),
  ...(m.edits && +m.edits.files > 0 && ['codex', 'claude'].includes(m.src?.agent) ? { edits: { files: +m.edits.files, add: +m.edits.add || 0, del: +m.edits.del || 0 }, src: { agent: m.src.agent, id: +m.src.id || 0 } } : {}),
  ...(m.use && (+m.use.in > 0 || +m.use.out > 0) ? { use: { in: +m.use.in || 0, out: +m.use.out || 0, ...(+m.use.cached > 0 ? { cached: +m.use.cached } : {}), ...(m.use.about ? { about: true } : {}) } } : {}),
  ...(m.from ? { from: str(m.from, 40) } : {}), ...(m.ext ? { ext: str(m.ext, 80) } : {})
});
const queue = v => (Array.isArray(v) ? v : []).filter(q => q && typeof q.text === 'string').slice(0, 20).map(q => ({ id: str(q.id, 40), text: str(q.text, 20000), ...(Array.isArray(q.to) ? { to: q.to.filter(x => typeof x === 'string').slice(0, 8) } : {}) }));
const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : undefined;

export function cleanChat(c) {
  if (!c || !ID.test(String(c.id)) || !['model', 'group'].includes(c.type)) return null;
  const member = m => m && typeof m.id === 'string' ? { id: str(m.id, 260), kind: m.kind === 'agent' ? 'agent' : 'model', provider: str(m.provider, 20), model: str(m.model, 240), label: str(m.label, 80), ...(m.base ? { base: str(m.base, 80) } : {}), ...(m.job ? { job: str(m.job, 2000) } : {}), ...(['off', 'read', 'edit', 'ask'].includes(m.tools) ? { tools: m.tools } : {}), ...(/^(minimal|low|medium|high|xhigh|max|ultra)$/.test(m.effort) ? { effort: m.effort } : {}), ...(Number.isFinite(m.max) && m.max >= 0 ? { max: Math.min(2e6, Math.round(m.max)) } : {}) } : null;
  const members = (c.type === 'group' ? c.members : [c.member]).map(member).filter(Boolean).slice(0, 8);
  if (!members.length && (c.type !== 'group' || c.msgs?.length)) return null; // A new chat has no model yet.
  const msgs = (Array.isArray(c.msgs) ? c.msgs : []).filter(m => m && (m.text || m.error)).slice(-MAX_MSGS).map(m => ({
    id: str(m.id, 40), time: +m.time || 0, who: m.who === 'orbitry' ? 'tandem' : str(m.who, 260), label: str(m.label, 80), provider: str(m.provider, 20), model: str(m.model, 120),
    prompt: str(m.prompt, 20000), text: str(m.text, MAX_TEXT) || '', error: str(m.error, 400), stats: str(m.stats, 80), ...(m.ctx?.used > 0 ? { ctx: { used: +m.ctx.used, size: +m.ctx.size || 0, ...(m.ctx.about ? { about: true } : {}) } } : {}), ...work(m), ...extra(m),
    ...(Array.isArray(m.to) ? { to: m.to.filter(x => typeof x === 'string').slice(0, 8).map(x => x.slice(0, 200)) } : {})
  }));
  return { id: c.id, type: c.type, name: str(c.name, 60) || 'Chat', ...(c.type === 'group' ? { members } : { member: members[0] }),
    rounds: Math.min(5, Math.max(1, +c.rounds || 2)), ...(c.talk === true ? { talk: true } : {}), mode: ['turns', 'team'].includes(c.mode) ? c.mode : 'together',
    team: team(c.team, new Set(members.map(m => m.id))), sessions: sessions(c.sessions), work: Object.fromEntries(Object.entries(c.work && typeof c.work === 'object' ? c.work : {}).filter(([k, v]) => k.length <= 300 && /^[0-9a-f-]{20,60}$/i.test(String(v))).slice(-24)), ...(['off', 'read', 'edit', 'ask'].includes(c.tools) ? { tools: c.tools } : {}), cwd: str(c.cwd, 400) || '', closed: c.closed === true, ...(c.pinned === true ? { pinned: true } : {}), ...(c.queue?.length ? { queue: queue(c.queue), held: c.held === true } : {}), from: str(c.from, 220),
    ...(Array.isArray(c.folders) && c.folders.length ? { folders: c.folders.filter(f => f && typeof f.path === 'string').slice(0, 5).map(f => ({ path: f.path.slice(0, 400), edit: f.edit === true })) } : {}),
    ...(Array.isArray(c.rules) && c.rules.length ? { rules: c.rules.filter(x => typeof x === 'string' && x).slice(0, 12).map(x => x.slice(0, 1000)) } : {}),
    ...(Array.isArray(c.todos) && c.todos.length ? { todos: c.todos.filter(x => x && typeof x.text === 'string').slice(0, 100).map(x => ({ id: str(x.id, 40), text: x.text.slice(0, 300), done: x.done === true })) } : {}),
    ...(Array.isArray(c.later) && c.later.length ? { later: c.later.filter(x => x && typeof x.text === 'string' && +x.at > 0).slice(0, 20).map(x => ({ at: +x.at, text: x.text.slice(0, 20000), ...(x.why ? { why: str(x.why, 20) } : {}) })) } : {}),
    ...(c.arena && FID.test(String(c.arena.id)) ? { arena: { id: c.arena.id, from: str(c.arena.from, 400) || '', chat: str(c.arena.chat, 40) || '', task: str(c.arena.task, 8000) || '', at: +c.arena.at || 0, ...(c.arena.won === true ? { won: true } : {}) } } : {}),
    ...(c.saver && typeof c.saver.first === 'string' ? { saver: { on: c.saver.on === true, first: str(c.saver.first, 260), then: str(c.saver.then, 260) || '' } } : {}),
    ...(c.flow ? { flow: flowRun(c.flow) } : {}),
    ...(c.dropped ? { dropped: str(c.dropped, 40) } : {}),
    ...(c.testDone === true ? { testDone: true } : {}), ...(c.auto && typeof c.auto.goal === 'string' ? { auto: { goal: c.auto.goal.slice(0, 8000), left: Math.min(30, Math.max(0, +c.auto.left || 0)), n: +c.auto.n || 0 } } : {}),
    off: (Array.isArray(c.off) ? c.off : []).filter(x => typeof x === 'string' && members.some(m => m.id === x)),
    created: +c.created || Date.now(), updated: +c.updated || Date.now(), msgs };
}

export function createChatLog(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = id => path.join(dir, id + '.json');
  function list() {
    const out = [];
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.json')) continue;
      try { const c = cleanChat(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))); if (c) out.push(c); } catch {}
    }
    return out.sort((a, b) => b.updated - a.updated).slice(0, MAX_CHATS);
  }
  function handle(b) {
    if (b.action === 'list') return { chats: list() };
    if (b.action === 'save') {
      const c = cleanChat(b.chat); if (!c) return { error: 'Bad chat.' };
      if (!fs.existsSync(file(c.id)) && fs.readdirSync(dir).length >= MAX_CHATS) return { error: 'Too many saved chats. Delete some first.' };
      const tmp = file(c.id) + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(c)); fs.renameSync(tmp, file(c.id));
      return { ok: true };
    }
    if (b.action === 'delete') {
      if (!ID.test(String(b.id))) return { error: 'Bad chat.' };
      fs.rmSync(file(b.id), { force: true }); return { ok: true };
    }
    return { error: 'Unknown action.' };
  }
  return { handle, list };
}
