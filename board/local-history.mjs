// Saved Local chats. One JSON file per chat in board/local-chats, kept apart
// from the Agents history (history.json) so the two workspaces never mix.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const MAX_MSGS = 400, MAX_CHARS = 200000, MAX_CHATS = 300;
const ID = /^[a-z0-9]{6,32}$/;

export function createLocalHistory(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = id => path.join(dir, id + '.json');
  const read = id => { try { return JSON.parse(fs.readFileSync(file(id), 'utf8')); } catch { return null; } };
  const write = chat => {
    const tmp = file(chat.id) + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(chat));
    fs.renameSync(tmp, file(chat.id));
  };
  const clean = list => (Array.isArray(list) ? list : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map(m => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }))
    .slice(-MAX_MSGS);
  const titleOf = msgs => (msgs.find(m => m.role === 'user')?.content || 'New chat').replace(/\s+/g, ' ').trim().slice(0, 80) || 'New chat';
  const summary = c => ({ id: c.id, title: c.title, model: c.model, created: c.created, updated: c.updated, count: c.messages.length });

  function list() {
    const out = [];
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.json')) continue;
      const c = read(f.slice(0, -5));
      if (c?.id && Array.isArray(c.messages)) out.push(summary(c));
    }
    return out.sort((a, b) => b.updated - a.updated);
  }

  function prune() {
    const all = list();
    for (const c of all.slice(MAX_CHATS)) try { fs.unlinkSync(file(c.id)); } catch {}
  }

  function handle(b = {}) {
    const id = typeof b.id === 'string' && ID.test(b.id) ? b.id : null;
    switch (b.action) {
      case 'list': return { chats: list() };
      case 'get': {
        const c = id && read(id);
        return c ? { chat: c } : { error: 'Chat not found.' };
      }
      case 'save': {
        const messages = clean(b.messages);
        if (!messages.length) return { error: 'Nothing to save.' };
        const old = id && read(id), now = Date.now();
        const chat = {
          id: old?.id || crypto.randomBytes(8).toString('hex'),
          title: old?.renamed ? old.title : titleOf(messages),
          renamed: !!old?.renamed,
          model: typeof b.model === 'string' ? b.model.slice(0, 120) : old?.model || '',
          created: old?.created || now,
          updated: now,
          messages,
        };
        write(chat);
        if (!old) prune();
        return { chat: summary(chat) };
      }
      case 'rename': {
        const c = id && read(id), title = String(b.title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        if (!c) return { error: 'Chat not found.' };
        if (!title) return { error: 'Enter a name.' };
        c.title = title; c.renamed = true; write(c);
        return { chat: summary(c) };
      }
      case 'delete': {
        if (!id) return { error: 'Chat not found.' };
        try { fs.unlinkSync(file(id)); } catch { return { error: 'Chat not found.' }; }
        return { ok: true };
      }
      default: return { error: 'Unknown action.' };
    }
  }
  return { handle, list };
}
