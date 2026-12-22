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
  return { planner: ok(v.planner), auditor: ok(v.auditor), builders: (Array.isArray(v.builders) ? v.builders : []).filter(x => ids.has(x)).slice(0, 4), fixes: Math.min(5, Math.max(0, +v.fixes || 0)), approve: v.approve !== false };
}
function sessions(v) {
  const out = {};
  for (const k of Object.keys(v || {}).filter(k => /^(codex|claude|p:[a-z0-9]{4,20})$/.test(k)).slice(0, 10)) if (SESSION.test(String(v?.[k] || ''))) out[k] = v[k];
  return out;
}
const work = m => ({
  ...(ROLES.includes(m.role) ? { role: m.role } : {}), ...(m.dir ? { dir: str(m.dir, 120) } : {}),
  ...(m.task && typeof m.task === 'object' ? { task: { n: +m.task.n || 0, of: +m.task.of || 0, title: str(m.task.title, 200), details: str(m.task.details, 4000), from: str(m.task.from, 80) } } : {}),
  ...(Array.isArray(m.steps) ? { steps: m.steps.slice(-60).filter(Boolean).map(s => ({ id: str(s.id, 80), tool: str(s.tool, 30), text: str(s.text, 160), add: num(s.add), del: num(s.del), ok: s.ok === true ? true : s.ok === false ? false : undefined })) } : {}),
  ...(Array.isArray(m.files) ? { files: m.files.slice(0, 200).filter(f => f && typeof f.path === 'string').map(f => ({ path: str(f.path, 400), add: num(f.add), del: num(f.del) })) } : {}),
  ...(HASH.test(m.before || '') ? { before: m.before } : {}), ...(HASH.test(m.after || '') ? { after: m.after } : {}), ...(m.cwd ? { cwd: str(m.cwd, 400) } : {}), ...(m.undone ? { undone: true } : {})
});
const str = (v, n) => typeof v === 'string' ? v.slice(0, n) : undefined;

export function cleanChat(c) {
  if (!c || !ID.test(String(c.id)) || !['model', 'group'].includes(c.type)) return null;
  const member = m => m && typeof m.id === 'string' ? { id: str(m.id, 260), kind: m.kind === 'agent' ? 'agent' : 'model', provider: str(m.provider, 20), model: str(m.model, 240), label: str(m.label, 80) } : null;
  const members = (c.type === 'group' ? c.members : [c.member]).map(member).filter(Boolean).slice(0, 8);
  if (!members.length) return null;
  const msgs = (Array.isArray(c.msgs) ? c.msgs : []).filter(m => m && (m.text || m.error)).slice(-MAX_MSGS).map(m => ({
    id: str(m.id, 40), time: +m.time || 0, who: str(m.who, 260), label: str(m.label, 80), provider: str(m.provider, 20), model: str(m.model, 120),
    prompt: str(m.prompt, 20000), text: str(m.text, MAX_TEXT) || '', error: str(m.error, 400), stats: str(m.stats, 40), ...work(m),
    ...(Array.isArray(m.to) ? { to: m.to.filter(x => typeof x === 'string').slice(0, 8).map(x => x.slice(0, 200)) } : {})
  }));
  return { id: c.id, type: c.type, name: str(c.name, 60) || 'Chat', ...(c.type === 'group' ? { members } : { member: members[0] }),
    rounds: Math.min(5, Math.max(1, +c.rounds || 2)), mode: ['turns', 'team'].includes(c.mode) ? c.mode : 'together',
    team: team(c.team, new Set(members.map(m => m.id))), sessions: sessions(c.sessions), cwd: str(c.cwd, 400) || '', closed: c.closed === true,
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
