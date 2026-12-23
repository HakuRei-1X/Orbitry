// Tandem full computer use: a stdio MCP server that gives an agent screenshots, mouse and keyboard.
// Loaded only while the user has turned on "Full computer use" for that agent (server.mjs /pcmode).
// Safety: Esc kill switch (any real Esc press), no input into Tandem, sign-in or password-manager windows,
// no typing into password fields, rate limit, and every action is logged to pc-actions.log.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const AGENT = process.env.TANDEM_PC_AGENT || 'agent';
const STOP_FILE = process.env.TANDEM_PC_STOP || path.join(HERE, 'pc-stop.flag');
const LOG = path.join(HERE, 'pc-actions.log');
const MAXW = 1280;
// Windows an agent must never drive: Tandem itself (it could approve its own requests), Windows sign-in/UAC, password managers.
const BLOCKED = /^(tandem|agentboard|consent|credentialuibroker|logonui|lockapp|keepass(xc)?|1password|bitwarden|dashlane|lastpass|enpass|discord\w*|telegram|whatsapp\w*|signal|slack|messenger|photos|microsoft\.photos|vlc|wmplayer|microsoft\.media\.player|outlook|olk|thunderbird)$/i;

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

// Glow: a pulsing border in the Tandem wallpaper color while the agent is acting (like Claude's own computer use).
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
  glow = spawn('powershell.exe', ['-STA', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, 'pc-glow.ps1'), '-Rgb', rgb, '-ParentPid', String(process.pid), '-Agent', AGENT, '-StopFile', STOP_FILE, '-AllowFile', ALLOW], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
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
  if (name !== 'screenshot') {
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
function report(r, n) {
  try {
    const bytes = Buffer.from(r.image, 'base64'), dir = path.join(HERE, 'attachment-cache');
    const full = path.join(dir, crypto.createHash('sha256').update(bytes).digest('hex') + '.jpg');
    fs.mkdirSync(dir, { recursive: true }); if (!fs.existsSync(full)) fs.writeFileSync(full, bytes);
    fs.appendFileSync(SHOTS, JSON.stringify({ full, thumb: 'data:image/jpeg;base64,' + r.thumb, text: `Screenshot · monitor ${n} · ${r.window || 'desktop'}` }) + '\n');
  } catch {}
}
// Each screenshot shows one monitor scaled to MAXW wide; tool coordinates are in that image and map back to real pixels.
let mon = null, monitors = [];
const scale = () => mon && mon.w > MAXW ? mon.w / MAXW : 1;
const X = v => Math.round((mon?.x || 0) + Number(v) * scale()), Y = v => Math.round((mon?.y || 0) + Number(v) * scale());
const shotSize = () => { const s = scale(); return `${Math.round(mon.w / s)}x${Math.round(mon.h / s)}`; };

const num = d => ({ type: 'number', description: d });
const TOOLS = [
  { name: 'screenshot', description: 'Screenshot one monitor (default: the one with the mouse; pass monitor to pick another). Other tools use the pixel coordinates of the latest screenshot.', inputSchema: { type: 'object', properties: { monitor: num('1-based monitor number') } } },
  { name: 'click', description: 'Move the mouse to (x, y) on the last screenshot and click.', inputSchema: { type: 'object', properties: { x: num('x'), y: num('y'), button: { type: 'string', enum: ['left', 'right', 'middle'] }, count: { type: 'number', description: '1 = click, 2 = double-click' } }, required: ['x', 'y'] } },
  { name: 'move', description: 'Move the mouse to (x, y) without clicking (hover).', inputSchema: { type: 'object', properties: { x: num('x'), y: num('y') }, required: ['x', 'y'] } },
  { name: 'drag', description: 'Press the left button at (x, y), drag to (x2, y2) and release.', inputSchema: { type: 'object', properties: { x: num('x'), y: num('y'), x2: num('x2'), y2: num('y2') }, required: ['x', 'y', 'x2', 'y2'] } },
  { name: 'scroll', description: 'Scroll at (x, y). clicks > 0 scrolls up (or right), < 0 down (or left).', inputSchema: { type: 'object', properties: { x: num('x'), y: num('y'), clicks: num('wheel clicks'), horizontal: { type: 'boolean' } }, required: ['x', 'y', 'clicks'] } },
  { name: 'type', description: 'Type text into the focused field. Refused for password fields.', inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
  { name: 'key', description: 'Press a key or combo, e.g. "enter", "ctrl+c", "alt+tab", "win+r", "f5".', inputSchema: { type: 'object', properties: { keys: { type: 'string' } }, required: ['keys'] } },
];
async function run(name, a) {
  if (name !== 'screenshot' && !mon) throw new Error('Take a screenshot first.');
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
      return [{ type: 'image', data: r.image, mimeType: 'image/jpeg' }, { type: 'text', text: `Monitor ${monitors.indexOf(mon) + 1} of ${monitors.length}, ${shotSize()} (scaled). Foreground: ${r.window}.${allowed() === 'all' ? '' : ' You may only use this monitor.'} The user can press Esc at any time to stop you.` }]; }
    case 'click': await act(name, { op: 'click', x: X(a.x), y: Y(a.y), button: a.button || 'left', count: Math.min(3, Math.max(1, a.count || 1)) }, `click ${a.button || 'left'}x${a.count || 1} ${a.x},${a.y}`); break;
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
      if (m.method === 'initialize') out({ jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params?.protocolVersion || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'tandem-pc', version: '1.0.0' },
        instructions: 'Full control of the user\'s Windows PC. Take a screenshot first and after each step. Work step by step. Never enter passwords or payment details, never change security settings, and stop if the user presses Esc.' } });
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
