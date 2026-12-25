// Orbitry full computer use: a stdio MCP server that gives an agent screenshots, mouse and keyboard.
// Loaded only while the user has turned on "Full computer use" for that agent (server.mjs /pcmode).
// Safety: Esc kill switch (any real Esc press), no input into Orbitry, sign-in or password-manager windows,
// no typing into password fields, rate limit, and every action is logged to pc-actions.log.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AGENT = process.env.ORBITRY_PC_AGENT || 'agent';
const STOP_FILE = process.env.ORBITRY_PC_STOP || path.join(HERE, 'pc-stop.flag');
// The model's name on the glow, and whether the names of the controls go along with every screenshot (for models that may not see pictures).
const NAME = (process.env.ORBITRY_PC_NAME || '').replace(/[^\p{L}\p{N} .+()]/gu, '').trim().slice(0, 30), LIST = process.env.ORBITRY_PC_LIST === '1';
const LOOKS = ['screenshot', 'zoom', 'find'];
const LOG = path.join(HERE, 'pc-actions.log');
const MAXW = 1280;
// Windows an agent must never drive: Orbitry itself (it could approve its own requests), Windows sign-in/UAC, password managers.
const BLOCKED = /^(\w*orbitry\w*|\w*tandem|agentboard|consent|credentialuibroker|logonui|lockapp|keepass(xc)?|1password|bitwarden|dashlane|lastpass|enpass|discord\w*|telegram|whatsapp\w*|signal|slack|messenger|photos|microsoft\.photos|vlc|wmplayer|microsoft\.media\.player|outlook|olk|thunderbird)$/i;

let helper, ready, screen = { w: 1, h: 1 }, pending = [], buf = '', killed = false;
function startHelper() {
  helper = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'pc-helper.ps1')], { windowsHide: true });
  ready = new Promise((res, rej) => {
    pending.push({ res: r => { screen = { w: r.w, h: r.h }; res(); }, rej });
  });
  helper.stdout.setEncoding('utf8');
  helper.stdout.on('data', d => {
    buf += d; let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      let r; try { r = JSON.parse(line); } catch { continue; }
      if (r.escape || r.killed) {
        killed=true; glowOff();
        try { fs.writeFileSync(STOP_FILE,AGENT); } catch {}
        if (r.escape) continue;
      }
      const p = pending.shift(); if (p) p.res(r);
    }
  });
  helper.on('exit', () => { for (const p of pending.splice(0)) p.rej(new Error('Computer-use helper stopped.')); helper = null; });
}
function call(cmd) {
  if (!helper) startHelper();
  return ready.then(() => new Promise((res, rej) => { pending.push({ res, rej }); helper.stdin.write(JSON.stringify(cmd) + '\n'); }));
}

// Glow: a pulsing border in the Orbitry wallpaper color while the agent is acting (like Claude's own computer use).
// Screens the user lets the agent use (set from the glow's control bar): 'all' or a 1-based monitor number.
const ALLOW = path.join(HERE, 'pc-screens-' + AGENT + '.txt');
const allowed = () => { try { return fs.readFileSync(ALLOW, 'utf8').trim() || 'all'; } catch { return 'all'; } };
const GLOW_COLOR = path.join(HERE, 'pc-glow-color.txt');
let glow = null, glowTimer = null, fadeTimer = null, glowColor = '';
function signalGlow(event) {
  // Optional visual feedback only. The overlay never receives typed text, keys or screenshot data.
  try { if (glow?.stdin?.writable) glow.stdin.write(event + '\n'); } catch {}
}
function glowOn() {
  clearTimeout(glowTimer);
  clearTimeout(fadeTimer);
  let rgb = '161,180,203'; try { const c = fs.readFileSync(GLOW_COLOR, 'utf8').trim(); if (/^\d{1,3},\d{1,3},\d{1,3}$/.test(c)) rgb = c; } catch {}
  if (glow) {
    if (rgb !== glowColor) { signalGlow('rgb ' + rgb); glowColor = rgb; }
    signalGlow('active');
    return;
  }
  glowColor = rgb;
  glow = spawn('powershell.exe', ['-STA', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'pc-glow.ps1'), '-Rgb', rgb, '-ParentPid', String(process.pid), '-Agent', AGENT, '-StopFile', STOP_FILE, '-AllowFile', ALLOW, ...(NAME ? ['-Name', NAME] : [])], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
  const child=glow, clear=()=>{ if(glow===child)glow=null; };
  child.stdin?.on('error',()=>{});
  child.on('error',clear); child.on('exit',clear);
}
function glowOff() { clearTimeout(glowTimer); clearTimeout(fadeTimer); try { glow?.kill(); } catch {} glow = null; }

let last = 0, acting = 0;
async function act(name, cmd, desc) {
  if (killed) throw new Error('STOPPED: the user pressed Esc. Do not try again this turn; tell the user what you were doing.');
  if (fs.existsSync(STOP_FILE)) { killed = true; glowOff(); throw new Error('STOPPED: the user pressed Stop. Do not try again this turn; tell the user what you were doing.'); }
  glowOn(); acting++;
  try {
    const result=await perform(name,cmd,desc);
    if(cmd.x!=null)signalGlow(name+' '+(cmd.x2??cmd.x)+' '+(cmd.y2??cmd.y));
    return result;
  }
  finally { if (!--acting && glow) {
    fadeTimer=setTimeout(()=>signalGlow('idle'),7400);
    glowTimer=setTimeout(glowOff,8000);
  } }
}
async function perform(name, cmd, desc) {
  const al = allowed(); if (al !== 'all' && monitors.indexOf(mon) + 1 !== Number(al)) throw new Error('Blocked: the user limited you to monitor ' + al + '. Take a screenshot of it first.');
  const wait = 150 - (Date.now() - last); if (wait > 0) await new Promise(r => setTimeout(r, wait)); last = Date.now();
  // Check the window under control before any input.
  if (!LOOKS.includes(name)) {
    const s = await call({ op: 'status', ...(cmd.x != null ? { x: cmd.x, y: cmd.y } : {}) });
    const keyboard = name === 'type' || name === 'key';
    if (keyboard) {
      if (!s.target || (al!=='all' && (!mon.device || mon.device!==s.display))) throw Error('Check focus on the allowed screen first.');
      cmd.target=s.target;
      if(al!=='all')cmd.limit=mon.device;
    } else {
      const inside=(x,y)=>x>=mon.x && x<mon.x+mon.w && y>=mon.y && y<mon.y+mon.h;
      if(!inside(cmd.x,cmd.y) || (cmd.x2!=null && !inside(cmd.x2,cmd.y2)))throw Error('Outside the selected screen.');
    }
    if (!keyboard && BLOCKED.test(s.pointProc || '')) throw new Error(`Blocked: that point is on a protected window (${s.pointProc}). Ask the user to do this step.`);
    if (cmd.x2 != null) { const e = await call({ op: 'status', x: cmd.x2, y: cmd.y2 }); if (BLOCKED.test(e.pointProc || '')) throw new Error('Blocked: the drag ends on a protected window.'); }
    // Keyboard input needs a known, titled window; otherwise keys could land anywhere.
    if (keyboard && !String(s.window || '').trim()) throw new Error('Blocked: no titled window is focused. Click the target window first, then screenshot to check.');
    if (keyboard && BLOCKED.test(s.proc || '')) throw new Error(`Blocked: "${s.window}" (${s.proc}) is protected. Ask the user to do this step.`);
  }
  if(killed || fs.existsSync(STOP_FILE))throw Error('STOPPED: computer use ended.');
  if(allowed()!==al)throw Error('Screen choice changed. Take another screenshot.');
  const r = await call(cmd);
  try { fs.appendFileSync(LOG, `${new Date().toISOString()}  ${AGENT.padEnd(6)}  ${r.ok ? 'ok   ' : 'fail '}  ${desc}  [${r.window || ''}]${r.ok ? '' : '  ' + r.error}\n`); } catch {}

  if (!r.ok) throw new Error(r.error);
  return r;
}
// Every screenshot the agent sees is also shown to the user in the chat (server.mjs reads SHOTS).
const SHOTS = path.join(HERE, 'pc-shots-' + AGENT + '.jsonl');
function report(r, n, what = 'Screenshot') {
  try {
    const bytes = Buffer.from(r.image, 'base64'), dir = path.join(HERE, 'attachment-cache');
    const full = path.join(dir, crypto.createHash('sha256').update(bytes).digest('hex') + '.jpg');
    fs.mkdirSync(dir, { recursive: true }); if (!fs.existsSync(full)) fs.writeFileSync(full, bytes);
    fs.appendFileSync(SHOTS, JSON.stringify({ full, thumb: 'data:image/jpeg;base64,' + r.thumb, text: `${what} · monitor ${n} · ${r.window || 'desktop'}` }) + '\n');
  } catch {}
}
// Each screenshot shows one monitor scaled to MAXW wide; tool coordinates are in that image and map back to real pixels.
let mon = null, monitors = [];
const scale = () => mon && mon.w > MAXW ? mon.w / MAXW : 1;
const X = v => Math.round((mon?.x || 0) + Number(v) * scale()), Y = v => Math.round((mon?.y || 0) + Number(v) * scale());
const shotSize = () => { const s = scale(); return `${Math.round(mon.w / s)}x${Math.round(mon.h / s)}`; };

// Names of things on the screen, so a model need not guess from the picture.
const KINDS = { Edit: 'text box', Document: 'page', Hyperlink: 'link', CheckBox: 'checkbox', RadioButton: 'option', ComboBox: 'dropdown', ListItem: 'item', TreeItem: 'item', DataItem: 'item', TabItem: 'tab', MenuItem: 'menu item', SplitButton: 'button' };
const USE = /^(Button|Edit|Hyperlink|CheckBox|RadioButton|ComboBox|ListItem|TreeItem|DataItem|TabItem|MenuItem|SplitButton|Slider|Spinner|Document)$/;
const plain = s => String(s || '').toLowerCase().replace(/&(?=\w)|[…]|\.{3}$/g, '').replace(/\s+/g, ' ').trim();
async function things() {
  const s = await call({ op: 'status' });
  if (BLOCKED.test(s.proc || '')) throw new Error(`Blocked: "${s.window}" (${s.proc}) is protected.`);
  const r = await act('find', { op: 'find', sx: mon.x, sy: mon.y, sw: mon.w, sh: mon.h }, 'find controls');
  if (r.display && mon.device && r.display !== mon.device && !r.items?.length) throw new Error('The active window is on another monitor. Take a screenshot of that one.');
  return { window: r.window, items: (r.items || []).map(([name, kind, x, y, w, h, on]) => ({ name, kind, use: USE.test(kind), on: on === '1', px: +x, py: +y, w: +w, h: +h, x: Math.round((x - mon.x) / scale()), y: Math.round((y - mon.y) / scale()) })) };
}
const row = i => `${KINDS[i.kind] || i.kind.toLowerCase()} "${i.name.replace(/\s+/g, ' ').slice(0, 120)}" ${i.x},${i.y}${i.on ? '' : ' (off)'}`;
const listed = (l, most) => { const sorted = [...l.filter(i => i.use), ...l.filter(i => !i.use)].slice(0, most).sort((a, b) => a.y - b.y || a.x - b.x); return sorted.map(row).join('\n') + (l.length > most ? `\n(${l.length - most} more. Use find with a text.)` : ''); };
function match(items, text, role) {
  const q = plain(text), rank = i => { const n = plain(i.name); return n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 9; }, k = plain(role);
  return items.map(i => [rank(i), i]).filter(([r, i]) => r < 9 && (!k || plain(KINDS[i.kind] || i.kind).includes(k) || i.kind.toLowerCase() === k)).sort((a, b) => a[0] - b[0] || b[1].use - a[1].use).map(([r, i]) => ({ ...i, rank: r }));
}
// One control by its name. Something that is just opening gets two seconds to appear.
async function named(text, role) {
  if (!plain(text)) throw new Error('Give the name of the control.');
  let hits = [];
  for (let n = 0; n < 5; n++) { if (n) await new Promise(r => setTimeout(r, 450)); hits = match((await things()).items, text, role); if (hits.length) break; }
  if (!hits.length) throw new Error(`Nothing called "${String(text).slice(0, 80)}" in the active window. Use find without a text to see what is there, or take a screenshot.`);
  let best = hits.filter(i => i.rank === hits[0].rank); if (best.some(i => i.use)) best = best.filter(i => i.use);
  // A label inside its own button is the same thing.
  const one = best[0], same = i => Math.abs(i.px - one.px) * 2 <= Math.max(i.w, one.w) && Math.abs(i.py - one.py) * 2 <= Math.max(i.h, one.h);
  if (!best.every(same)) throw new Error('More than one fits. Click one of these by its x and y:\n' + listed(best, 12));
  if (!one.on) throw new Error(`"${one.name}" is switched off right now.`);
  return one;
}

const num = d => ({ type: 'number', description: d });
const TOOLS = [
  { name: 'screenshot', description: 'Screenshot one monitor (default: the one with the mouse; pass monitor to pick another). Other tools use the pixel coordinates of the latest screenshot.', inputSchema: { type: 'object', properties: { monitor: num('1-based monitor number') } } },
  { name: 'zoom', description: 'Look closer at a part of the last screenshot, for small text or icons. x, y, w and h are in screenshot pixels. Coordinates for other tools stay those of the whole screenshot.', inputSchema: { type: 'object', properties: { x: num('left'), y: num('top'), w: num('width'), h: num('height') }, required: ['x', 'y', 'w', 'h'] } },
  { name: 'find', description: 'List buttons, fields, links and text of the active window by name, with the x,y of each. Cheaper and more exact than reading the picture. Some apps list nothing; use the picture there.', inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'part of the name; leave out to list everything' }, role: { type: 'string', description: 'for example button, text box, link, tab, menu item' } } } },
  { name: 'click', description: 'Click at (x, y) of the last screenshot, or click a control of the active window by its name. A name is safer than a position.', inputSchema: { type: 'object', properties: { x: num('x'), y: num('y'), name: { type: 'string', description: 'name of the control, instead of x and y' }, role: { type: 'string', description: 'kind of control, when the name alone fits more than one' }, button: { type: 'string', enum: ['left', 'right', 'middle'] }, count: { type: 'number', description: '1 = click, 2 = double-click' } } } },
  { name: 'move', description: 'Move the mouse to (x, y) without clicking (hover).', inputSchema: { type: 'object', properties: { x: num('x'), y: num('y') }, required: ['x', 'y'] } },
  { name: 'drag', description: 'Press the left button at (x, y), drag to (x2, y2) and release.', inputSchema: { type: 'object', properties: { x: num('x'), y: num('y'), x2: num('x2'), y2: num('y2') }, required: ['x', 'y', 'x2', 'y2'] } },
  { name: 'scroll', description: 'Scroll at (x, y). clicks > 0 scrolls up (or right), < 0 down (or left).', inputSchema: { type: 'object', properties: { x: num('x'), y: num('y'), clicks: num('wheel clicks'), horizontal: { type: 'boolean' } }, required: ['x', 'y', 'clicks'] } },
  { name: 'type', description: 'Type text into the focused field. Refused for password fields.', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
  { name: 'key', description: 'Press a key or combo, e.g. "enter", "ctrl+c", "alt+tab", "win+r", "f5".', inputSchema: { type: 'object', properties: { keys: { type: 'string' } }, required: ['keys'] } },
  { name: 'steps', description: 'Do up to 20 steps in one go, when you already know them. It stops at the first one that fails, and ends with a screenshot. Each step: {"do":"click","name":"Save"}, {"do":"click","x":10,"y":20}, {"do":"type","text":"hi"}, {"do":"key","keys":"ctrl+s"}, {"do":"scroll","x":1,"y":2,"clicks":-3}, {"do":"drag",...}, {"do":"move",...}, {"do":"wait","ms":500}.', inputSchema: { type: 'object', properties: { steps: { type: 'array', maxItems: 20, items: { type: 'object', properties: { do: { type: 'string', enum: ['click', 'type', 'key', 'scroll', 'drag', 'move', 'wait'] }, name: { type: 'string' }, role: { type: 'string' }, x: num('x'), y: num('y'), x2: num('x2'), y2: num('y2'), button: { type: 'string', enum: ['left', 'right', 'middle'] }, count: num('clicks of the button'), clicks: num('wheel clicks'), horizontal: { type: 'boolean' }, text: { type: 'string' }, keys: { type: 'string' }, ms: num('at most 3000') }, required: ['do'] } }, screenshot: { type: 'boolean', description: 'false: no screenshot at the end' } }, required: ['steps'] } },
];
async function run(name, a) {
  if (name !== 'screenshot' && !mon) throw new Error('Take a screenshot first.');
  for (const k of ['x', 'y', 'x2', 'y2']) if (a[k] !== undefined && !Number.isFinite(Number(a[k]))) throw new Error(k + ' must be a number.');
  switch (name) {
    case 'screenshot': {
      if(killed || fs.existsSync(STOP_FILE))throw Error('STOPPED: computer use ended.');
      const s = await call({ op: 'screens' });
      if(!s.ok || !s.screens?.length)throw Error(s.error||'No screens available.');
      monitors=s.screens;
      const n = Number(a.monitor) || 0, c = s.cursor || { x: 0, y: 0 };
      const al = allowed(); if (al !== 'all') { if (n && n !== Number(al)) throw new Error('The user limited you to monitor ' + al + ' of ' + monitors.length + '.'); a = { ...a, monitor: Number(al) }; }
      if(a.monitor!=null && !monitors[Number(a.monitor)-1]){mon=null;throw Error('Selected screen unavailable. Choose a connected screen.');}
      mon = monitors[(Number(a.monitor) || 0) - 1] || monitors.find(m => c.x >= m.x && c.x < m.x + m.w && c.y >= m.y && c.y < m.y + m.h) || monitors[0];
      const r = await act(name, { op: 'screenshot', sx: mon.x, sy: mon.y, sw: mon.w, sh: mon.h, maxw: MAXW }, 'screenshot monitor ' + (monitors.indexOf(mon) + 1));
      if(s.cursor && c.x>=mon.x && c.x<mon.x+mon.w && c.y>=mon.y && c.y<mon.y+mon.h)signalGlow('point '+c.x+' '+c.y);
      report(r, monitors.indexOf(mon) + 1);
      let names = ''; if (LIST) try { const t = await things(); names = t.items.length ? '\nIn the active window:\n' + listed(t.items, 90) : '\nThis window lists no controls by name.'; } catch (e) { if (killed) throw e; names = '\n' + e.message; }
      return [{ type: 'image', data: r.image, mimeType: 'image/jpeg' }, { type: 'text', text: `Monitor ${monitors.indexOf(mon) + 1} of ${monitors.length}, ${shotSize()} (scaled). Foreground: ${r.window}.${allowed() === 'all' ? '' : ' You may only use this monitor.'} The user can press Esc at any time to stop you.${names}` }]; }
    case 'zoom': {
      const x = X(a.x), y = Y(a.y), w = Math.round(a.w * scale()), h = Math.round(a.h * scale()), l = Math.max(mon.x, x), t = Math.max(mon.y, y), sw = Math.min(mon.x + mon.w, x + w) - l, sh = Math.min(mon.y + mon.h, y + h) - t;
      if (!(sw >= 8 && sh >= 8)) throw new Error('That part is not on the last screenshot.');
      const r = await act(name, { op: 'zoom', sx: l, sy: t, sw, sh, maxw: Math.min(MAXW, Math.round(MAXW * sw / sh)) }, `zoom ${a.x},${a.y} ${a.w}x${a.h}`); report(r, monitors.indexOf(mon) + 1, 'Closer look');
      return [{ type: 'image', data: r.image, mimeType: 'image/jpeg' }, { type: 'text', text: 'Closer look. For clicks, keep using the coordinates of the whole screenshot.' }]; }
    case 'find': {
      const t = await things(), l = a.text || a.role ? match(t.items, a.text || '', a.role) : t.items;
      return [{ type: 'text', text: l.length ? `In "${t.window}":\n` + listed(l, a.text || a.role ? 40 : 120) : (t.items.length ? 'Nothing fits. Without a text, find lists everything.' : 'This window lists no controls by name. Use a screenshot.') }]; }
    case 'steps': {
      const l = Array.isArray(a.steps) ? a.steps.slice(0, 20) : []; if (!l.length) throw new Error('Give at least one step.');
      for (const [i, s] of l.entries()) try {
        if (s?.do === 'wait') { await new Promise(r => setTimeout(r, Math.min(3000, Math.max(0, Number(s.ms) || 500)))); continue; }
        if (!['click', 'type', 'key', 'scroll', 'drag', 'move'].includes(s?.do)) throw new Error('Unknown step.');
        await run(s.do, s); await new Promise(r => setTimeout(r, 120));
      } catch (e) { throw new Error(`Step ${i + 1} of ${l.length} (${s?.do}) did not work: ${e.message}\n${i ? 'The steps before it were done' : 'Nothing was done'}, and the ones after it were not.`); }
      const said = { type: 'text', text: `All ${l.length} steps done.` }; if (a.screenshot === false) return [said];
      await new Promise(r => setTimeout(r, 350)); return [said, ...await run('screenshot', { monitor: monitors.indexOf(mon) + 1 })]; }
    case 'click': if (a.name) { const t = await named(a.name, a.role); await act(name, { op: 'click', x: t.px, y: t.py, button: a.button || 'left', count: Math.min(3, Math.max(1, a.count || 1)) }, `click "${t.name.slice(0, 60)}"`); return [{ type: 'text', text: `Clicked ${row(t)}.` }]; }
      if (a.x === undefined || a.y === undefined) throw new Error('Give x and y, or a name.');
      await act(name, { op: 'click', x: X(a.x), y: Y(a.y), button: a.button || 'left', count: Math.min(3, Math.max(1, a.count || 1)) }, `click ${a.button || 'left'}x${a.count || 1} ${a.x},${a.y}`); break;
    case 'move': await act(name, { op: 'move', x: X(a.x), y: Y(a.y) }, `move ${a.x},${a.y}`); break;
    case 'drag': await act(name, { op: 'drag', x: X(a.x), y: Y(a.y), x2: X(a.x2), y2: Y(a.y2) }, `drag ${a.x},${a.y} -> ${a.x2},${a.y2}`); break;
    case 'scroll': await act(name, { op: 'scroll', x: X(a.x), y: Y(a.y), clicks: Math.max(-30, Math.min(30, Math.round(a.clicks))), horizontal: !!a.horizontal }, `scroll ${a.clicks} at ${a.x},${a.y}`); break;
    case 'type': { const t = String(a.text || '').slice(0, 2000); await act(name, { op: 'type', text: t }, `type ${t.length} chars`); break; }
    case 'key': { const k = String(a.keys || '').slice(0, 40); await act(name, { op: 'key', keys: k }, `key ${k}`); break; }
    default: throw new Error('Unknown tool ' + name);
  }
  return [{ type: 'text', text: 'Done. Take a screenshot to check the result.' }];
}

// Minimal MCP (JSON-RPC over stdio, newline-delimited).
const out = m => process.stdout.write(JSON.stringify(m) + '\n');
let inbuf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', async d => {
  inbuf += d; let i;
  while ((i = inbuf.indexOf('\n')) >= 0) {
    const line = inbuf.slice(0, i).trim(); inbuf = inbuf.slice(i + 1);
    if (!line) continue;
    let m; try { m = JSON.parse(line); } catch { continue; }
    if (m.id == null) continue;
    try {
      if (m.method === 'initialize') out({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'orbitry-pc', version: '1.0.0' },
        instructions: 'Full control of the user\'s Windows PC. Take a screenshot first and after each step. Prefer find and click by name, use zoom for small text, and steps when you know the next few actions. Never enter passwords or payment details, never change security settings, and stop if the user presses Esc.' } });
      else if (m.method === 'tools/list') out({ jsonrpc: '2.0', id: m.id, result: { tools: TOOLS } });
      else if (m.method === 'tools/call') {
        try { out({ jsonrpc: '2.0', id: m.id, result: { content: await run(m.params.name, m.params.arguments || {}) } }); }
        catch (e) { out({ jsonrpc: '2.0', id: m.id, result: { isError: true, content: [{ type: 'text', text: String(e.message || e) }] } }); }
      }
      else if (m.method === 'ping') out({ jsonrpc: '2.0', id: m.id, result: {} });
      else out({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'Method not found' } });
    } catch (e) { out({ jsonrpc: '2.0', id: m.id, error: { code: -32603, message: String(e.message || e) } }); }
  }
});
process.stdin.on('end', () => { glowOff(); try { helper?.kill(); } catch {} process.exit(0); });
