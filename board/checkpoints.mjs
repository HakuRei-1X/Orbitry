// Rewind checkpoints: a private "shadow" git repo per project folder snapshots the files before every chat turn.
// The project's own .git is never touched. Works in folders that are not git repos too.
// Everything is async and queued per folder, so the server never freezes and two agents never fight over the index.
import { spawn, spawnSync } from 'node:child_process';
import {core} from './core.mjs';import {createBig} from './bigsafe.mjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STORE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'checkpoints');
export const big = createBig(STORE);
const idOf = cwd => path.basename(dirFor(cwd), '.git');
const skip = new Map(); // cwd -> reason (too broad, no git, too slow)
const queues = new Map(); // shadow dir -> promise chain
const EXCLUDE = ['.git/', 'node_modules/', '.venv/', 'venv/', '__pycache__/', '.next/', 'dist/', 'build/', 'out/', 'target/', 'bin/Debug/', 'obj/',
  '*-profile/', 'webview-data/', 'attachment-cache/', 'wall-cache/', 'checkpoints/', '*.gguf', '*.safetensors', '*.ckpt', '*.pt', '*.onnx', '*.bin',
  '*.exe', '*.dll', '*.msi', '*.zip', '*.7z', '*.rar', '*.tar', '*.gz', '*.iso', '*.mp4', '*.mkv', '*.mov', '*.avi', '*.wav', '*.mp3', '*.psd', '*.blend',
  '*.blend1', '*.blend2', '*.psb', '*.webm', '*.m4v', '*.mxf', '*.flac', '*.aif', '*.aiff', '*.m4a', '*.ogg', '*.kra', '*.clip', '*.aep', '*.prproj', '*.drp', '*.c4d', '*.max', '*.ma', '*.mb', '*.ztl', '*.zpr', '*.spp', '*.mogrt', '*.veg', '*.fcpxml', '.orbitry/', '*.orbitry-back',
  '*.log', '*.tmp', 'Thumbs.db', 'desktop.ini'];
const HASH = /^[0-9a-f]{40}$/;

const dirFor = cwd => path.join(STORE, crypto.createHash('sha1').update(path.resolve(cwd).toLowerCase()).digest('hex').slice(0, 16) + '.git');
function git(cwd, args, timeout = 60000) {
  return new Promise(res => {
    let out = '', err = '', p;
    try {
      p = spawn('git', ['--git-dir', dirFor(cwd), '--work-tree', cwd, '-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', '-c', 'core.longpaths=true',
        '-c', 'core.quotepath=false', '-c', 'user.name=Orbitry', '-c', 'user.email=orbitry@localhost', '-c', 'commit.gpgsign=false', ...args], { cwd, windowsHide: true });
    } catch (e) { return res({ code: -1, out: '', err: e.message }); }
    const t = setTimeout(() => { err += ' timed out'; p.kill(); }, timeout);
    p.stdout.on('data', d => { if (out.length < 64 << 20) out += d; });
    p.stderr.on('data', d => { if (err.length < 20000) err += d; });
    p.on('error', e => { clearTimeout(t); res({ code: -1, out: '', err: e.message }); });
    p.on('close', code => { clearTimeout(t); res({ code: err.endsWith('timed out') ? -1 : code, out: out.trim(), err: err.trim() }); });
  });
}
// One git job at a time per folder.
function queued(cwd, fn) {
  const k = dirFor(cwd), prev = queues.get(k) || Promise.resolve();
  const next = prev.then(fn, fn);
  queues.set(k, next.catch(() => {}));
  return next;
}
// Home folder, drive roots and their parents are far too big to snapshot.
function tooBroad(cwd) {
  const p = path.resolve(cwd).toLowerCase(), home = os.homedir().toLowerCase();
  return p === path.parse(p).root || home.startsWith(p) || ['documents', 'desktop', 'downloads'].some(x => p === path.join(home, x));
}
const listed = new Set();
function ready(cwd) {
  if (!cwd || !fs.statSync(cwd, { throwIfNoEntry: false })?.isDirectory()) return false;
  if (skip.has(cwd) && skip.get(cwd) !== 'git unavailable') return false; // Git may have been installed since.
  if (tooBroad(cwd)) { skip.set(cwd, 'folder too broad'); return false; }
  const dir = dirFor(cwd);
  if (!fs.existsSync(path.join(dir, 'HEAD'))) {
    fs.mkdirSync(dir, { recursive: true });
    const r = spawnSync('git', ['init', '-q', '--bare', dir], { windowsHide: true, encoding: 'utf8' });
    if (r.status !== 0) { skip.set(cwd, 'git unavailable'); return false; }
    skip.delete(cwd);
    fs.mkdirSync(path.join(dir, 'info'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'info', 'exclude'), EXCLUDE.join('\n') + '\n');
    fs.writeFileSync(path.join(dir, 'orbitry-folder.txt'), cwd);
  }
  if (!listed.has(dir)) { listed.add(dir); try { const f = path.join(dir, 'info', 'exclude'), want = EXCLUDE.join('\n') + '\n'; if (fs.readFileSync(f, 'utf8') !== want) fs.writeFileSync(f, want); } catch {} } // Folders from before get new names to leave out.
  try { fs.rmSync(path.join(dir, 'index.lock'), { force: true }); } catch {}
  return true;
}
async function stage(cwd) {
  const r = await git(cwd, ['add', '-A', '--ignore-errors', '.'], 120000);
  if (r.code === -1) { skip.set(cwd, 'folder too slow to snapshot'); return false; }
  return true;
}
function native(cwd, fields) {
  return core('/checkpoint', {repo:path.basename(dirFor(cwd),'.git'),cwd:path.resolve(cwd),...fields});
}
async function commit(cwd, label) {
  if (!ready(cwd)) return '';
  const r = await native(cwd,{label});
  if (r) return HASH.test(r.body.hash) ? r.body.hash : '';
  if (!(await stage(cwd))) return '';
  if ((await git(cwd, ['commit', '-q', '--allow-empty', '--no-verify', '-m', label])).code !== 0) return '';
  const h = (await git(cwd, ['rev-parse', 'HEAD'])).out;
  return HASH.test(h) ? h : '';
}

// Snapshot the folder now. Resolves to the commit hash, or '' when checkpoints are off for this folder.
// Big creative files are copied next to it (bigsafe.mjs). `told` hears the hash before that copying.
export const snapshot = (cwd, label = 'turn', told) => queued(cwd, async () => { const h = await commit(cwd, label).catch(() => ''); told?.(h); if (h) await big.keep(idOf(cwd), path.resolve(cwd), h).catch(() => {}); return h; });
// Before a model starts: 5 seconds at most for the project files (a team waits longer), and up to a minute more while big files are still being copied.
export async function before(cwd, label, most = 5000) {
  let h = '', t; const wait = ms => new Promise(r => { t = setTimeout(() => r(undefined), ms); }), p = snapshot(cwd, label, x => h = x).catch(() => '');
  let r = await Promise.race([p, wait(most)]); clearTimeout(t);
  if (r === undefined && h) { r = await Promise.race([p, wait(60000)]); clearTimeout(t); }
  return r ?? (h || undefined);
}
export const copies = cwd => big.list(idOf(cwd));
export const putBack = (cwd, id) => queued(cwd, async () => { await big.keep(idOf(cwd), path.resolve(cwd), '').catch(() => {}); return big.put(idOf(cwd), path.resolve(cwd), String(id)); });
export const keepNow = cwd => queued(cwd, () => ready(cwd) ? big.keep(idOf(cwd), path.resolve(cwd), '') : { error: 'Choose a project folder, not a whole drive.' });

// Put every file back as it was at `hash`. Files created after it are deleted; excluded folders are left alone.
// Resolves to {ok, undo, error}; undo is a snapshot taken just before, so the rewind itself can be undone.
export const restore = (cwd, hash) => queued(cwd, async () => {
  if (!HASH.test(String(hash || ''))) return { ok: false, error: 'No checkpoint for that message.' };
  if (!ready(cwd)) return { ok: false, error: 'Checkpoints are off for this folder (' + (skip.get(cwd) || 'missing') + ').' };
  if ((await git(cwd, ['cat-file', '-e', hash + '^{commit}'])).code !== 0) return { ok: false, error: 'That checkpoint no longer exists.' };
  const undo = await commit(cwd, 'before rewind');
  await big.keep(idOf(cwd), path.resolve(cwd), undo).catch(() => {});
  if (!undo) return { ok: false, error: 'Could not save the current files first, so nothing was changed.' };
  const r = await git(cwd, ['reset', '-q', '--hard', hash], 120000);
  if (r.code !== 0) return { ok: false, undo, error: 'Some files could not be restored (in use?): ' + r.err.split('\n').slice(-2).join(' ') };
  const b = await big.back(idOf(cwd), path.resolve(cwd), hash).catch(() => ({ back: [], failed: [] }));
  if (b.failed.length) return { ok: false, undo, error: 'These files are open in another program or their copy is gone: ' + b.failed.slice(0, 4).join(', ') + '. The rest is back.' };
  return { ok: true, undo, big: b.back };
});

// Diff from a checkpoint to the files as they are now: {files:[{path,add,del}], patch}.
export const diffSince = (cwd, hash, cap) => queued(cwd, async () => {
  if (!HASH.test(String(hash || ''))) return { error: 'No checkpoint for that turn.' };
  if (!ready(cwd)) return { error: 'Checkpoints are off for this folder.' };
  const result = await native(cwd,{hash,cap});
  if (result) return result.body;
  if (!(await stage(cwd))) return { error: 'Checkpoints are off for this folder.' };
  const n = await git(cwd, ['diff', '--cached', '--numstat', '-M', hash]), p = await git(cwd, ['diff', '--cached', '-M', hash]);
  return parse(n.out, p.out, cap);
});

export function parse(numstat, patch, cap = 400000) {
  const files = String(numstat || '').split('\n').filter(Boolean).map(l => { const [a, d, ...p] = l.split('\t'); return { path: p.join('\t'), add: a === '-' ? null : +a, del: d === '-' ? null : +d }; });
  patch = String(patch || '');
  return { files, patch: patch.length > cap ? patch.slice(0, cap) + '\n[diff trimmed]' : patch, trimmed: patch.length > cap };
}

// Every changed file between two checkpoints, documents and data included. Used by team builds in Chats.
export async function changes(cwd, before, after, cap = 60000) {
  if (!HASH.test(String(before || '')) || !HASH.test(String(after || ''))) return { error: 'Invalid checkpoint.' };
  const args = ['diff', '--no-ext-diff', '--no-textconv', '--no-renames'];
  const [n, p] = await Promise.all([git(cwd, [...args, '--numstat', before, after]), git(cwd, [...args, before, after])]);
  if (n.code || p.code) return { error: 'Checkpoint unavailable.' };
  const r = parse(n.out, p.out, cap); r.files.push(...big.between(idOf(cwd), before, after)); return r;
}

// The files as they were at a checkpoint, copied into an empty folder.
export async function exportAt(cwd, hash, dir) {
  if (!HASH.test(String(hash || ''))) return { error: 'No checkpoint for that turn.' };
  const tar = path.join(dir, '..', path.basename(dir) + '.tar'), a = await git(cwd, ['archive', '--format=tar', '-o', tar, hash]);
  if (a.code !== 0) return { error: 'That checkpoint no longer exists.' };
  const r = await new Promise(ok => { const p = spawn(path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe'), ['-x', '-f', tar, '-C', dir], { windowsHide: true, stdio: 'ignore' }); p.on('error', () => ok(-1)); p.on('close', ok); });
  return r === 0 ? { ok: true } : { error: 'Could not read that checkpoint.' };
}

export const why = cwd => skip.get(cwd) || '';

// Reply badges describe source edits only. Rewind and the project Diff tab keep their full snapshots.
const generated = /(?:^|\/)(?:node_modules|dist|build|out|target|coverage|__pycache__|\.venv|\.cache|\.next|\.nuxt|\.gradle|\.pytest_cache|test-results|playwright-report|webview-data|PrivateSetup|(?:edge|chrome|chromium)(?:-[^/]*)?\/(?:Default|Profile \d+|ShaderCache)|[^/]*-profile|Default\/(?:Cache|Code Cache|Extensions|Service Worker))(?:\/|$)/i;
const source = /(?:\.(?:[cm]?[jt]sx?|vue|svelte|astro|html?|xhtml|css|scss|sass|less|rs|go|pyw?|pyi|rb|php|java|kt[s]?|swift|dart|scala|cs|fsx?|vb|[ch](?:pp|xx|\+\+|c)?|hh|m[m]?|lua[u]?|ps1|psm1|sh|bash|zsh|bat|cmd|sql|graphql|proto|wasmtext|wat|zig|exs?|erl|hs|clj|r|jl|pl|asm|gd|glsl|wgsl|xaml|razor|cshtml|cmake|gradle|sol|v|nim)|(?:^|\/)(?:Dockerfile|Makefile|CMakeLists\.txt))$/i;
export function sourceFile(name){
  return source.test(name)&&!generated.test(name)&&!/\.(?:min|bundle|generated|g|designer)\.[^.]+$/i.test(name);
}
export async function between(cwd,before,after,details=false){
  if(!HASH.test(before)||!HASH.test(after))return {error:'Invalid checkpoint'};
  const args=['diff','--no-ext-diff','--no-textconv','--no-renames'];
  const n=await git(cwd,[...args,'--numstat','-z',before,after]);
  if(n.code)return {error:'Checkpoint unavailable'};
  const files=[];
  for(const row of n.out.split('\0')){
    const [a,d,...parts]=row.split('\t'),name=parts.join('\t');
    if(a!=='-'&&sourceFile(name)&&(+a||+d))files.push({path:name,add:+a,del:+d});
  }
  let patch='';
  if(details){
    // Keep Windows command lines short and omit unrelated data before Git generates patches.
    for(let i=0;i<files.length&&patch.length<400000;){
      const paths=[];let size=0;
      do{const file=files[i++];paths.push(':(literal)'+file.path);size+=file.path.length+16}while(i<files.length&&size<16000);
      const p=await git(cwd,[...args,before,after,'--',...paths]);
      if(p.code)return {error:'Could not load changes'};
      patch+=p.out+'\n';
    }
  }
  const trimmed=patch.length>400000;
  return {files,patch:trimmed?patch.slice(0,400000)+'\n[diff trimmed]':patch,trimmed};
}
