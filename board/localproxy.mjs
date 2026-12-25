import {modelFetch} from './core.mjs';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
// Local model gateway: Claude Code (/v1/messages) and Codex (/v1/responses) talk to this, and it forwards to the
// llama.cpp server for the model named in the request, starting that server first if it is asleep or stopped.
// Listens on 127.0.0.1 only and needs Orbitry's per-launch key, so other programs cannot use it.
import http from 'node:http';
import fs from 'node:fs';
import { closed } from './private.mjs';
import { models, ensureModel, installedModels, thinkBudget } from './local-chat.mjs';

export const LOCAL_PREFIX = 'local:';
const DROP = /^(list_mcp_resources|list_mcp_resource_templates|read_mcp_resource|mcp__node_repl.*|get_goal|create_goal|update_goal|web_search|view_image)$/;
export const localSpec = id => String(id || '').startsWith(LOCAL_PREFIX) ? installedModels().find(m => m.id === String(id).slice(LOCAL_PREFIX.length)) || null : null;

// Claude Code only says "not found" when an edit cannot be made. A small model then sends the same edit until it is stopped.
// This adds what it needs: that the change is already there, or what the file really says at that place.
const words = s => s.replace(/^\s*\d+\t/, '').replace(/\s+/g, '');
export function helpEdits(messages) {
  if (!Array.isArray(messages)) return false;
  const calls = new Map(), seen = new Map(); let changed = false;
  for (const m of messages) for (const c of Array.isArray(m?.content) ? m.content : []) {
    if (c?.type === 'tool_use' && /^(Edit|Write)$/.test(c.name)) calls.set(c.id, c);
    if (c?.type !== 'tool_result' || !calls.has(c.tool_use_id)) continue;
    const call = calls.get(c.tool_use_id), i = call.input || {}, key = JSON.stringify(i);
    if (!c.is_error) { seen.clear(); continue; }
    const times = (seen.get(key) || 0) + 1; seen.set(key, times);
    const said = typeof c.content === 'string' ? c.content : (c.content || []).map(x => x?.text || '').join('');
    let add = '';
    if (/String to replace not found/.test(said)) add = whereNow(i);
    else if (/old_string and new_string are exactly the same/.test(said)) add = 'The file already says this, so there is nothing to change here. Do not send this edit again. Go on with what is left, or finish with your report.';
    if (times > 1) add += (add ? '\n' : '') + 'You sent this exact edit ' + times + ' times and it was refused each time. Do something else now.';
    if (add) { c.content = said + '\n' + add; changed = true; }
  }
  return changed;
}
function whereNow(i) {
  const f = i.file_path, old = String(i.old_string ?? ''), put = String(i.new_string ?? ''); let now = '';
  try { if (typeof f !== 'string' || closed(f) || fs.statSync(f).size > 2e6) return ''; now = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n'); } catch { return ''; }
  const lines = now.split('\n'), flat = lines.map(words), want = s => s.split('\n').map(words).filter(Boolean), a = want(old), b = want(put);
  // Where do these lines stand, spaces and blank lines aside?
  const at = l => { for (let s = 0; l.length && s < flat.length; s++) { if (flat[s] !== l[0]) continue; let k = 0, e = s; for (; e < flat.length && k < l.length; e++) if (flat[e]) { if (flat[e] !== l[k]) break; k++; } if (k === l.length) return [s, e]; } };
  const show = (s, e) => lines.slice(s, e).join('\n').slice(0, 1500), is = at(a);
  if (is) return 'The spaces are different. In the file it is exactly this, so copy it as old_string:\n' + show(...is);
  if (at(b)) return 'This change is already in the file. Do not send it again. Go on with what is left, or finish with your report.';
  // Otherwise the place that shares the most with it.
  const bits = s => new Set(s.toLowerCase().match(/[a-z_]\w+|\d+/g) || []), mine = bits(old), span = Math.max(1, Math.min(12, old.split('\n').length)); let best = 0, from = -1;
  if (mine.size) for (let s = 0; s < lines.length; s++) { let n = 0; const here = bits(lines.slice(s, s + span).join('\n')); for (const w of mine) if (here.has(w)) n++; const v = n / mine.size; if (v > best) { best = v; from = s; } }
  return best >= .5 ? 'The file has changed or says something else. The closest place now is:\n' + show(Math.max(0, from - 1), from + span + 1) + '\nIf this already does what the task asks, skip it. Otherwise copy old_string from these lines.' : 'That text is not in the file. Use Read on the file before the next edit.';
}

let lastId = '';
// Small models can think for thousands of words before a simple step. Chats and team workers get a short budget.
// A chat's own level follows the key: <key>-quick-high, or -none for no thinking.
export const QUICK = '-quick';
export function startLocalProxy(port, key) {
  const server = http.createServer(async (req, res) => {
    const fail = (code, message) => { if (!res.headersSent) res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'api_error', message } })); };
    const given = req.headers['x-api-key'] || String(req.headers.authorization || '').replace(/^Bearer /, ''), quick = given === key + QUICK || given.startsWith(key + QUICK + '-'), tail = quick ? given.slice((key + QUICK).length + 1) : '', most = +(/(?:^|-)t(\d{3,7})$/.exec(tail)?.[1] || 0), level = quick ? tail.replace(/(?:^|-)t\d{3,7}$/, '') || 'minimal' : '', auth = quick || given === key;
    if (!auth || req.headers.origin) return fail(401, 'Not allowed.');
    if (req.method === 'GET' && /^\/v1\/models\/?$/.test(req.url)) {
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ object: 'list', data: installedModels().map(m => ({ id: m.id, object: 'model', type: 'model', display_name: m.id + ' (local)' })) }));
    }
    const chunks = []; let size = 0;
    for await (const c of req) { size += c.length; if (size > 64 << 20) return fail(413, 'Request too large.'); chunks.push(c); }
    let body = Buffer.concat(chunks);
    let id = '', json;
    try { json = JSON.parse(body.toString('utf8') || '{}'); id = json.model || ''; } catch { return fail(400, 'Bad JSON.'); }
    // Small models grab Codex's MCP-resource/goal/REPL tools instead of the shell. Drop them; files and shell stay.
    if (Array.isArray(json.tools)) {
      const n = json.tools.length;
      json.tools = json.tools.filter(t => !DROP.test(t.name || t.type || ''));
      if (json.tools.length !== n) body = Buffer.from(JSON.stringify(json));
    }
    if (helpEdits(json.messages)) body = Buffer.from(JSON.stringify(json));
    // Claude Code asks for its "haiku" helper model too. Route anything unknown to the model in use, so a second
    // model never loads into VRAM next to it; with none in use yet, the first installed agent model.
    const installed = installedModels();
    const spec = installed.find(m => m.id === id) || installed.find(m => m.id === lastId && m.agent) || installed.find(m => m.agent);
    if (!spec) return fail(404, 'No local model installed.');
    if (spec.id === id) lastId = id;
    if (quick && !spec.endpoint && Array.isArray(json.messages)) {
      const n = most ? Math.min(most, thinkBudget(level, spec.ctx)) : thinkBudget(level, spec.ctx);
      json.thinking = n ? { type: 'enabled', budget_tokens: n } : { type: 'disabled' }; json.chat_template_kwargs = { enable_thinking: n > 0 };
      if (n > 200 && json.max_tokens) json.max_tokens += n;
      body = Buffer.from(JSON.stringify(json)); }
    // The user's own server (Ollama, LM Studio...) knows the model by its own name.
    if (spec.endpoint) { json.model = spec.upstream; body = Buffer.from(JSON.stringify(json)); }
    try { await ensureModel(spec); } catch (e) { return fail(503, spec.id + ' could not start: ' + e.message); }
    const headers = { 'content-type': req.headers['content-type'] || 'application/json', 'content-length': body.length };
    for (const h of ['anthropic-version', 'anthropic-beta', 'accept']) if (req.headers[h]) headers[h] = req.headers[h];
    if (req.method==='POST' && /^\/v1\/(?:responses(?:\/compact)?|messages(?:\/count_tokens)?|chat\/completions)\/?(?:\?|$)/.test(req.url)) {
      if (res.destroyed) return;
      const controller = new AbortController();
      res.once('close',()=>controller.abort());
      try {
        const r=await modelFetch(spec.origin+req.url,{method:'POST',headers,body,redirect:'error',signal:controller.signal});
        res.writeHead(r.status,{'content-type':r.headers.get('content-type')||'application/json','cache-control':'no-store'});
        if(r.body) await pipeline(Readable.fromWeb(r.body),res);
        else res.end();
      } catch(e) {
        if(!res.headersSent&&!res.destroyed) fail(502,'Local model server error: '+e.message);
        else if(!res.destroyed) res.destroy();
      }
      return;
    }
    const target = new URL(spec.origin);
    const up = http.request({ host: target.hostname.replace(/^\[|\]$/g, ''), port: Number(target.port),  path: req.url, method: req.method, headers }, r => {
      res.writeHead(r.statusCode, { 'content-type': r.headers['content-type'] || 'application/json', 'cache-control': 'no-store' });
      r.pipe(res);
    });
    up.on('error', e => fail(502, 'Local model server error: ' + e.message));
    res.on('close', () => up.destroy());
    up.end(body);
  });
  server.on('error', () => {}); // Port taken: local models in agent panels are unavailable, nothing else breaks.
  server.listen(port, '127.0.0.1');
  return server;
}
