import {modelFetch} from './core.mjs';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
// Local model gateway: Claude Code (/v1/messages) and Codex (/v1/responses) talk to this, and it forwards to the
// llama.cpp server for the model named in the request, starting that server first if it is asleep or stopped.
// Listens on 127.0.0.1 only and needs Tandem's per-launch key, so other programs cannot use it.
import http from 'node:http';
import { models, ensureModel, installedModels, thinkBudget } from './local-chat.mjs';

export const LOCAL_PREFIX = 'local:';
const DROP = /^(list_mcp_resources|list_mcp_resource_templates|read_mcp_resource|mcp__node_repl.*|get_goal|create_goal|update_goal|web_search|view_image)$/;
export const localSpec = id => String(id || '').startsWith(LOCAL_PREFIX) ? installedModels().find(m => m.id === String(id).slice(LOCAL_PREFIX.length)) || null : null;

let lastId = '';
// Small models can think for thousands of words before a simple step. Chats and team workers get a short budget.
// A chat's own level follows the key: <key>-quick-high, or -none for no thinking.
export const QUICK = '-quick';
export function startLocalProxy(port, key) {
  const server = http.createServer(async (req, res) => {
    const fail = (code, message) => { if (!res.headersSent) res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'api_error', message } })); };
    const given = req.headers['x-api-key'] || String(req.headers.authorization || '').replace(/^Bearer /, ''), quick = given === key + QUICK || given.startsWith(key + QUICK + '-'), level = quick ? given.slice((key + QUICK).length + 1) || 'minimal' : '', auth = quick || given === key;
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
    // Claude Code asks for its "haiku" helper model too. Route anything unknown to the model in use, so a second
    // model never loads into VRAM next to it; with none in use yet, the first installed agent model.
    const installed = installedModels();
    const spec = installed.find(m => m.id === id) || installed.find(m => m.id === lastId && m.agent) || installed.find(m => m.agent);
    if (!spec) return fail(404, 'No local model installed.');
    if (spec.id === id) lastId = id;
    if (quick && !spec.endpoint && Array.isArray(json.messages)) {
      const n = thinkBudget(level, spec.ctx);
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
