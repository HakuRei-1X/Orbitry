// Orbitry tools for every agent (Codex and Claude): ask the user with buttons, ask to approve a plan, show a to-do list.
// A stdio MCP server. Each call is forwarded to the Orbitry server, which shows a card and waits for the user.
import http from 'node:http';
const URL_ = process.env.ORBITRY_TOOLS_URL, KEY = process.env.ORBITRY_TOOLS_KEY, AGENT = process.env.ORBITRY_TOOLS_AGENT || 'agent';

const TOOLS = [
  { name: 'ask_user', description: 'Ask the user 1-4 multiple-choice questions shown as buttons in Orbitry, and wait for the answer. Use only when blocked on a decision that is truly the user\'s. The user can also type their own answer.',
    annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', required: ['questions'], properties: { questions: { type: 'array', minItems: 1, maxItems: 4, items: { type: 'object', required: ['question', 'options'], properties: {
      question: { type: 'string' }, multiSelect: { type: 'boolean' },
      options: { type: 'array', minItems: 2, maxItems: 5, items: { type: 'object', required: ['label'], properties: { label: { type: 'string' }, description: { type: 'string' } } } } } } } } } },
  { name: 'propose_plan', description: 'Show the user a plan (markdown) before making a large or risky change, and wait for Approve or Change. Do not edit files until it returns approved.',
    annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', required: ['plan'], properties: { title: { type: 'string' }, plan: { type: 'string' } } } },
  { name: 'update_todos', description: 'Show or update the live to-do checklist for the current task in Orbitry. Send the whole list each time. Use for tasks with 3+ steps.',
    annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', required: ['todos'], properties: { todos: { type: 'array', items: { type: 'object', required: ['text', 'status'], properties: {
      text: { type: 'string' }, status: { type: 'string', enum: ['pending', 'in_progress', 'done'] } } } } } } },
  { name: 'ask_agent', description: 'Ask the other AI (codex or claude) as a read-only helper in the same project folder, and get its answer. Good for a second opinion, a review, or research in parallel. The helper cannot edit files. Takes up to 20 minutes.',
    annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', required: ['agent', 'prompt'], properties: { agent: { type: 'string', enum: ['codex', 'claude'] }, prompt: { type: 'string', description: 'Full task. The helper does not see this chat.' } } } },
].filter(t => t.name !== 'propose_plan' || !process.env.ORBITRY_TOOLS_NOPLAN); // In a team Orbitry itself asks about the plan.

function call(name, args) {
  if (!URL_) return Promise.reject(new Error('Orbitry is not running.'));
  return new Promise((ok, no) => {
    const data = JSON.stringify({ agent: AGENT, tool: name, args });
    const r = http.request(URL_, { method: 'POST', headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data), 'x-tools-key': KEY } }, res => {
      let t = ''; res.setEncoding('utf8'); res.on('data', d => t += d);
      res.on('end', () => { let j = {}; try { j = JSON.parse(t); } catch {} if (res.statusCode !== 200 || j.error) no(new Error(j.error || 'Orbitry did not answer.')); else ok(j.text); });
    });
    r.on('error', () => no(new Error('Orbitry is not reachable. The user may have closed it.')));
    r.end(data);
  });
}

const out = m => process.stdout.write(JSON.stringify(m) + '\n');
let inbuf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => {
  inbuf += d; let i;
  while ((i = inbuf.indexOf('\n')) >= 0) {
    const line = inbuf.slice(0, i).trim(); inbuf = inbuf.slice(i + 1);
    let m; try { m = JSON.parse(line); } catch { continue; }
    if (m.id == null) continue;
    if (m.method === 'initialize') out({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'orbitry', version: '1.0.0' },
      instructions: 'Orbitry UI tools. ask_user: ask the user with buttons instead of guessing. ' + (process.env.ORBITRY_TOOLS_NOPLAN ? '' : 'propose_plan: get approval before big changes. ') + 'update_todos: keep a visible checklist on multi-step work.' } });
    else if (m.method === 'tools/list') out({ jsonrpc: '2.0', id: m.id, result: { tools: TOOLS } });
    else if (m.method === 'tools/call') {
      call(m.params.name, m.params.arguments || {})
        .then(text => out({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: String(text) }] } }))
        .catch(e => out({ jsonrpc: '2.0', id: m.id, result: { isError: true, content: [{ type: 'text', text: String(e.message || e) }] } }));
    }
    else if (m.method === 'ping') out({ jsonrpc: '2.0', id: m.id, result: {} });
    else out({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found' } });
  }
});
process.stdin.on('end', () => process.exit(0));
