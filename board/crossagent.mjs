// Cross-agent support: one agent asks the other as a read-only helper, and a chat moves between providers with its history.
import { spawn } from 'node:child_process';
import { closeAfterExit } from './runtime.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { claudeLock } from './private.mjs';
const LIMIT = 20 * 60 * 1000;
const running = new Set();

// Runs a one-off helper turn of Codex or Claude in the same folder. Helpers can read and search, not edit.
export function askAgent({ target, prompt, cwd, cfg, from, signal }) {
  if (!['codex', 'claude'].includes(target)) return Promise.reject(new Error('agent must be codex or claude.'));
  if (!String(prompt || '').trim()) return Promise.reject(new Error('prompt is empty.'));
  if (running.size >= 3) return Promise.reject(new Error('3 helpers are already running. Wait for one to finish.'));
  const text = `[You are a helper asked by ${from} inside Orbitry. Read-only: research, read files and answer; do not edit anything. Reply with just the answer.]\n\n${prompt}`;
  const out = path.join(os.tmpdir(), `orbitry-helper-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`);
  const [exe, args] = target === 'codex'
    ? [cfg.codex_exe, ['exec', '--sandbox', 'read-only', '--skip-git-repo-check', '--output-last-message', out, '-']]
    : [cfg.claude_exe, ['-p', '--output-format', 'text', '--tools', 'Read,Grep,Glob', '--strict-mcp-config', '--no-session-persistence', ...claudeLock()]];
  return new Promise((ok, no) => {
    signal?.throwIfAborted();
    const p = spawn(exe, args, { cwd, windowsHide: true, env: process.env });
    p.stdin.on('error',()=>{});
    running.add(p); closeAfterExit(p);
    let so = '', se = '';
    p.stdout.on('data', d => { so += d; if (so.length > 400000) so = so.slice(-400000); });
    p.stderr.on('data', d => { se += d; if (se.length > 20000) se = se.slice(-20000); });
    const stop=()=>{if(p.pid&&p.exitCode===null)spawn('taskkill', ['/pid', String(p.pid), '/t', '/f'], { windowsHide: true }).on('error',()=>p.kill())};
    signal?.addEventListener('abort',stop,{once:true});
    const timer = setTimeout(stop, LIMIT);
    p.on('error', e => { clearTimeout(timer); running.delete(p); no(new Error(`Could not start ${target}: ${e.message}`)); });
    p.on('close', code => {
      signal?.removeEventListener('abort',stop);
      clearTimeout(timer); running.delete(p);
      let reply = so.trim();
      if (target === 'codex') { try { reply = fs.readFileSync(out, 'utf8').trim(); } catch {} try { fs.rmSync(out, { force: true }); } catch {} }
      if(signal?.aborted||code!==0)no(new Error(target+' helper interrupted or unavailable.'));
      else if (reply) ok(reply.slice(0, 60000));
      else no(new Error(`${target} returned nothing (exit ${code}). ${se.trim().split('\n').slice(-3).join(' ')}`.trim()));
    });
    p.stdin.end(text);
  });
}

// The whole visible chat as plain text, newest kept when it is too long. Sent as the first prompt of the new provider.
export function transcript(msgs, assistant, cap = 120000) {
  const lines = [];
  for (const m of msgs || []) {
    if (!m?.text || m.role === 'note' || m.queued) continue;
    const who = m.role === 'user' ? 'User' : assistant;
    lines.push(`${who}: ${String(m.text).trim()}`);
  }
  let s = lines.join('\n\n');
  if (s.length > cap) s = '[Earlier part trimmed]\n\n' + s.slice(-cap);
  return s;
}
