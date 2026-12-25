import path from 'node:path';
import * as cp from 'node:child_process';
// Everything Orbitry starts runs hidden (no console windows) unless a call asks to be seen with windowsHide: false.
const hidden = o => Object.assign({ windowsHide: true }, o || {});
const spawnSync = (c, a, o) => cp.spawnSync(c, a, hidden(o));
import { stripVTControlCharacters } from 'node:util';

// The desktop app's IPC endpoints belong to the parent turn, not a standalone CLI.
// On Windows a program the agent starts in the background (a dev server, llama-server...) can inherit the agent's
// output pipe and keep it open after the agent exits, so 'close' never fires and the turn looks stuck on Working.
// Once the agent process has exited, give its output 3s to drain, then close the pipes ourselves so 'close' fires.
export function closeAfterExit(p, ms = 3000) {
  p.once('exit', () => {
    const t = setTimeout(() => { for (const s of [p.stdout, p.stderr, p.stdin]) try { s?.destroy(); } catch {} }, ms);
    p.once('close', () => clearTimeout(t));
  });
}

export function cliEnv(source = process.env) {
  const env = {...source};
  for (const k of ['CLAUDECODE','CLAUDE_CODE_ENTRYPOINT','CODEX_APP_RUNTIME_CLI_PATH',
    'CODEX_APP_TOOLS_PIPE_PATH','CODEX_INTERNAL_ORIGINATOR_OVERRIDE','CODEX_MCP_PARENT_BINDING',
    'CODEX_MCP_PARENT_PID','CODEX_SESSION_ID','CODEX_THREAD_ID','CODEX_TOOL_CALL_ID',
    'CODEX_POWERSHELL_PATH','CODEX_WINDOWS_REGISTERED_CORE','CODEX_TASK_WORKSPACE_VERIFYING_IDENTITY']) delete env[k];
  return env;
}

// PowerShell 7's inherited PSModulePath can break Windows PowerShell 5.1's security module.
export function dpapi(mode, text) {
  const sys = path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0');
  const ps = "$ErrorActionPreference='Stop'; $v=[Console]::In.ReadToEnd().Trim(); " + (mode === 'protect'
    ? 'ConvertTo-SecureString $v -AsPlainText -Force | ConvertFrom-SecureString'
    : '$s=ConvertTo-SecureString $v; $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try {[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)} finally {[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)}');
  const r = spawnSync(path.join(sys,'powershell.exe'), ['-NoProfile','-NonInteractive','-Command',ps], {
    env:{...cliEnv(), PSModulePath:path.join(sys,'Modules')}, input:text, encoding:'utf8', windowsHide:true, timeout:12000
  });
  return r.status === 0 && !r.stderr?.trim() ? r.stdout.trim() || null : null;
}

export const DISCORD_MODELS = {codex:'gpt-6-luna', claude:'haiku'};
export function runPolicy(a, source, effort, models = DISCORD_MODELS) {
  const discord = source === 'discord';
  const mode = source === 'desktop' ? a.permission || 'auto' : 'ask';
  const model = discord ? models[a.key] : a.model;
  return {source, discord, mode, model, effort:discord ? 'low' : effort, full:mode === 'full'};
}

export function clean(value, cap=5000) {
  const text = stripVTControlCharacters(String(value ?? ''))
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/gi,'[private key hidden]')
    .replace(/((?:authorization|api[_-]?key|access[_-]?token|password|secret|token)["']?\s*[:=]\s*["']?(?:(?:Bearer|Bot)\s+)?)[^\s"',;]+/gi,'$1[hidden]')
    .replace(/\b(?:sk-[\w-]{18,}|gh[pousr]_[\w-]{20,}|github_pat_[\w-]{16,}|[\w-]{20,30}\.[\w-]{6}\.[\w-]{26,})\b/g,'[hidden]')
    .replace(/\r\n/g,'\n').trim();
  if (text.length <= cap) return text;
  const end = Math.floor(cap * .6);
  return text.slice(0, cap-end) + '\n… trimmed …\n' + text.slice(-end);
}

export function discordRoute(text, target='claude') {
  const m = text.trim().match(/^@?(codex|claude|both)\b[\s:,.!-]*([\s\S]*)$/i);
  const dest = m ? m[1].toLowerCase() : target;
  const body = (m ? m[2] : text).trim();
  const bare = body.toLowerCase().replace(/[.!?]+$/g,'').trim();
  const local = /^!?(hi|hey|hello|ping|status|progress|update(?:s| me)?|any updates?|what(?:'s| is) the status|what are you doing|how(?:'s| is) it going|are you (?:done|there)|usage)$/.test(bare);
  return {dest,body,prefixed:!!m,local,usage:/^!?usage$/.test(bare)};
}

// No prediction API calls, no keystrokes leaving the device.
export function suggestReply(reply) {
  const text = String(reply || '').trim().slice(-1700);
  if (!text) return '';
  if (/limit (?:reached|resets)|out of (?:usage|credits)|rate limit/i.test(text)) return 'Show me the current usage';
  if (/failed|blocked|couldn['’]t|permission|unavailable|can['’]t|unable to/i.test(text)) return 'Fix the issue and try again';
  if (/\?\s*$/.test(text)) return 'Go ahead and verify the result';
  if (/\b(?:passed|verified|tested|checks? pass)\b/i.test(text)) return 'Show me what changed';
  if (/\b(?:wrote|created|built|implemented|saved|updated|fixed|added|changed)\b/i.test(text)) return 'Run it and check for errors';
  return 'Continue from where you left off';
}
