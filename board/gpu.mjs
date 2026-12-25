import {place} from './names.mjs';
import {core} from './core.mjs';
// Local AI engine per PC: detects the GPUs, picks the llama.cpp build that runs best on them, and installs it.
//   NVIDIA (any mix, e.g. RTX 3080 + 4080) -> CUDA build, the model is split across every NVIDIA card.
//   AMD / Intel                             -> Vulkan build (ROCm build optional for AMD).
//   No usable GPU                           -> CPU build.
// Downloads come only from the official llama.cpp GitHub release / model repos and are checked against SHA-256.
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
const run = promisify(execFile);

// Models live in D:/Models/Orbitry on the PC that already has them; elsewhere in %LOCALAPPDATA%/Orbitry/models.
export const HOME = process.env.ORBITRY_MODELS_DIR || (['D:/Models/Orbitry','D:/Models/Tandem'].find(p => fs.existsSync(p)) || path.join(place(process.env.LOCALAPPDATA || '.', 'Orbitry'), 'models').replaceAll('\\', '/'));

const BUILD = 'b13565', REL = `https://github.com/ggml-org/llama.cpp/releases/download/${BUILD}/`;
export const ENGINES = {
  cuda: { label: 'NVIDIA CUDA', files: [[`llama-${BUILD}-bin-win-cuda-12.4-x64.zip`, 'd1aa6e54e3eabce44715f04554cfa3adbfb48fc6312157c20a124794328014ee', 388], ['cudart-llama-bin-win-cuda-12.4-x64.zip', '8c79a9b226de4b3cacfd1f83d24f962d0773be79f1e7b75c6af4ded7e32ae1d6', 373]] },
  vulkan: { label: 'Vulkan (AMD / Intel / any GPU)', files: [[`llama-${BUILD}-bin-win-vulkan-x64.zip`, '141fe621d5164669c005e69847c32497a2e28096147ff9dd48277046f7eb0c3f', 29]] },
  rocm: { label: 'AMD ROCm', files: [[`llama-${BUILD}-bin-win-rocm-10.0-x64.zip`, '30c50c2661f87d55f4688f8fa39d057b21bdd7aa185a0eae080588c841ac07f8', 439]] },
};
export const MODEL_FILES = {
  'Qwen3-4B-Q4_K_M.gguf': ['https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf', '7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5', 2497280256],
  'Qwen3-14B-Q4_K_M.gguf': ['https://huggingface.co/Qwen/Qwen3-14B-GGUF/resolve/main/Qwen3-14B-Q4_K_M.gguf', '500a8806e85ee9c83f3ae08420295592451379b4f8cf2d0f41c15dffeb6b81f0', 9001752960],
  'Hermes-3-Llama-3.1-8B.Q6_K.gguf': ['https://huggingface.co/NousResearch/Hermes-3-Llama-3.1-8B-GGUF/resolve/main/Hermes-3-Llama-3.1-8B.Q6_K.gguf', '098d66b070c3eda8008c6f5560c85bfcc3d1ad279d593ad6a6d85a6d21c75694', 6596006016],
};

const dirOf = e => HOME + '/runtime-' + e;
// The first install on the first PC put the Vulkan build in /runtime; it still counts as Vulkan.
const exeOf = e => {
  const dir = dirOf(e), exe = dir + '/llama-server.exe';
  if (fs.existsSync(exe) && !fs.existsSync(dir + '/.installing')) return exe;
  return e === 'vulkan' && fs.existsSync(HOME + '/runtime/llama-server.exe') ? HOME + '/runtime/llama-server.exe' : '';
};
export const installedEngines = () => Object.keys(ENGINES).filter(exeOf);

// GPUs that are plugged in now (Windows device list), with VRAM from the driver registry (Win32 caps it at 4 GB).
let gpuCache = null;
export async function detectGpus(force) {
  if (gpuCache && !force) return gpuCache;
  const native = await core('/gpus',{});
  if (native?.status===200 && Array.isArray(native.body?.gpus)) return gpuCache=native.body.gpus;
  const ps = `$k='HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}'
$mem=@{}; Get-ChildItem $k -EA SilentlyContinue | ? { $_.PSChildName -match '^\\d{4}$' } | % { $p=Get-ItemProperty $_.PSPath -EA SilentlyContinue; if($p.DriverDesc -and $p.'HardwareInformation.qwMemorySize'){ $mem[$p.DriverDesc]=[int64]$p.'HardwareInformation.qwMemorySize' } }
@(Get-CimInstance Win32_VideoController | ? { $_.Status -eq 'OK' } | % { [pscustomobject]@{name=$_.Name;pnp=$_.PNPDeviceID;mem=$(if($mem[$_.Name]){$mem[$_.Name]}else{[int64]$_.AdapterRAM});driver=$_.DriverVersion} }) | ConvertTo-Json -Compress`;
  try {
    const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 20000 });
    const list = [].concat(JSON.parse(stdout.trim() || '[]'));
    gpuCache = list.map(g => {
      const vendor = /VEN_10DE/i.test(g.pnp) ? 'nvidia' : /VEN_1002/i.test(g.pnp) ? 'amd' : /VEN_8086/i.test(g.pnp) ? 'intel' : 'other';
      const vram = Math.round((Number(g.mem) || 0) / 1048576);
      // Integrated graphics share system RAM and are slower than the CPU path for big models.
      const integrated = vendor === 'intel' && !/Arc/i.test(g.name) || vendor === 'amd' && /^AMD Radeon\(TM\)|Radeon Graphics|Vega \d+ Graphics/i.test(g.name) || vram < 3000;
      return { name: g.name, vendor, vram, integrated, driver: g.driver };
    }).filter(g => g.vendor !== 'other');
  } catch { gpuCache = []; }
  return gpuCache;
}

// Best engine for these GPUs. A saved choice in engine.json wins if it is installed.
export function bestEngine(gpus) {
  const d = gpus.filter(g => !g.integrated);
  if (d.some(g => g.vendor === 'nvidia')) return 'cuda';
  if (d.length) return 'vulkan';
  return 'vulkan'; // Vulkan also runs on integrated GPUs and falls back to CPU.
}
const choiceFile = () => HOME + '/engine.json';
export function savedEngine() { try { return JSON.parse(fs.readFileSync(choiceFile(), 'utf8')).engine || ''; } catch { return ''; } }
export function chooseEngine(e) { fs.mkdirSync(HOME, { recursive: true }); fs.writeFileSync(choiceFile(), JSON.stringify({ engine: e })); devCache = null; }

// Which llama-server.exe to run and on which devices. Cached until the engine changes.
const policyFile=path.join(HOME,'inference.json');
function normalizePolicy(p){
  if(!['connection','auto','cpu','manual'].includes(p?.mode))throw Error('Choose an inference mode.');
  const ids=p.mode==='manual'?p.ids:[];
  if(!Array.isArray(ids)||ids.length>64||ids.some(x=>typeof x!=='string'||!/^\w+\d+$/.test(x))||(p.mode==='manual'&&!ids.length))throw Error('Choose at least one GPU.');
  return {mode:p.mode,ids:[...new Set(ids)]};
}
export function policy(){
  try{return normalizePolicy(JSON.parse(fs.readFileSync(policyFile,'utf8')))}
  catch(e){return {mode:e.code==='ENOENT'?'auto':'connection',ids:[]}}
}
export function setPolicy(p){
  const next=normalizePolicy(p);
  fs.mkdirSync(HOME,{recursive:true});
  fs.writeFileSync(policyFile+'.tmp',JSON.stringify(next));
  fs.renameSync(policyFile+'.tmp',policyFile);
  resetEngineCache();
  return next;
}
export const managed=()=>policy().mode!=='connection';
export async function planDevices(devices,p=policy()){
  const native=await core('/device-plan',{...p,devices});
  if(native?.status===200)return native.body;
  if(p.mode==='connection')return {managed:false,devices:[]};
  const chosen=p.mode==='auto'?devices:p.mode==='manual'?devices.filter(d=>p.ids.includes(d.id)):[];
  if(p.mode==='manual'&&(!chosen.length||chosen.length!==p.ids.length))return {error:'Selected GPU unavailable. Choose another device or CPU only.'};
  return {managed:true,devices:chosen};
}

let devCache = null;
export async function engine() {
  const p=policy();
  if(p.mode==='connection')return {engine:'',wanted:'',exe:'',devices:[],available:[],vram:0,gpus:[]};
  if (devCache && devCache.policyKey===JSON.stringify(p)) return devCache;
  const gpus = await detectGpus();
  const want = savedEngine() || bestEngine(gpus);
  // Try the wanted engine first; if it sees no GPU (e.g. ROCm build without support for this card), use the next one.
  let pick = null;
  for (const name of [want, ...installedEngines().filter(e => e !== want)]) {
    const exe = exeOf(name); if (!exe) continue;
    const devices = await listDevices(exe);
    if (!pick || devices.length && !pick.devices.length) pick = { engine: name, exe, devices };
    if (devices.length) break;
  }
  pick ||= { engine: '', exe: '', devices: [] };
  const plan=await planDevices(pick.devices,p);
  if(JSON.stringify(p)!==JSON.stringify(policy()))return engine();
  const devices=plan.devices||[];
  devCache = { ...pick,policyKey:JSON.stringify(p),available:pick.devices,devices,selectionError:plan.error,wanted: want, vram: devices.reduce((s, d) => s + d.total, 0), gpus };
  return devCache;
}
async function listDevices(exe) {
  let devices = [];
  try {
    const { stdout, stderr } = await run(exe, ['--list-devices'], { windowsHide: true, timeout: 30000, cwd: path.dirname(exe) });
    // "  CUDA0: NVIDIA GeForce RTX 4080 (16375 MiB, 15000 MiB free)"
    for (const m of (stdout + stderr).matchAll(/^\s*(\w+\d+):\s*(.+?)\s*\((\d+) MiB,\s*(\d+) MiB free\)/gm))
      devices.push({ id: m[1], name: m[2], total: +m[3], free: +m[4] });
  } catch {}
  // Use every real GPU (both NVIDIA cards on a 3080 + 4080 PC), skip small integrated ones.
  return devices.filter(d => d.total >= 3000 && !/Radeon\(TM\) Graphics|UHD|Iris/i.test(d.name));
}
// Extra llama-server arguments for the chosen devices. Several GPUs: split layers by each card's memory.
export async function deviceArgs() {
  const e = await engine();
  if(!managed()||e.selectionError)throw Error(e.selectionError||'Connection only');
  if (!e.devices.length) return ['--device','none','-ngl', '0'];
  const args = ['--device', e.devices.map(d => d.id).join(','), '-ngl', 'all'];
  if (e.devices.length > 1) args.push('--split-mode', 'layer', '--tensor-split', e.devices.map(d => d.total).join(','));
  return args;
}
// Context that fits: the model's own target, halved on cards under 10 GB.
export async function fitCtx(ctx) { const { vram } = await engine(); return vram && vram < 10000 ? Math.max(8192, ctx / 2) : ctx; }

// ---------- downloads ----------
export const jobs = new Map(); // name -> {done, total, state, error}
const transfers=new Map();
export function transfer(name,op){
  const task=transfers.get(name);
  if(!task||!['pause','resume','cancel'].includes(op))throw Error('Download unavailable.');
  task(op);
}
async function download(url, dest, sha, size, key, onUpdate) {
  const job = { name: key, done: 0, total: size, state: 'downloading', error: '' };
  jobs.set(key, job); onUpdate?.(job);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const part = dest + '.part'; let hash = crypto.createHash('sha256');
  try {
    const st = await fs.promises.statfs(path.dirname(dest));
    if (st.bavail * st.bsize < size * 2.2 + 1e9) throw Error('not enough free disk space on ' + path.parse(path.resolve(dest)).root + ' (needs about ' + Math.ceil(size * 2.2 / 1e9) + ' GB)');
    let cancelled=false,paused=false,wake,controller;
    transfers.set(key,op=>{
      if(cancelled)return;
      cancelled=op==='cancel';paused=op==='pause';
      job.state=cancelled?'cancelling':paused?'paused':'downloading';
      if(cancelled||paused)controller?.abort();
      wake?.();onUpdate?.(job);
    });
    try{
      for(;;){
        while(paused)await new Promise(ok=>wake=ok);
        if(cancelled)throw Error('Download cancelled.');
        controller=new AbortController();
        try{
          const start=job.done;
          const r=await fetch(url,{redirect:'follow',signal:controller.signal,headers:start?{Range:'bytes='+start+'-'}:{}});
          if(!r.ok||!r.body)throw Error('HTTP '+r.status);
          if(start&&r.status===200){job.done=0;hash=crypto.createHash('sha256')}
          else if(start&&(r.status!==206||!r.headers.get('content-range')?.startsWith('bytes '+start+'-')))throw Error('Invalid resume offset.');
          job.total=Number(r.headers.get('content-length'))+job.done||size;
          let last=0;
          await pipeline(r.body,async function* (source){
            for await(const chunk of source){
              hash.update(chunk);job.done+=chunk.length;
              if(Date.now()-last>700){last=Date.now();onUpdate?.(job)}
              yield chunk;
            }
          },fs.createWriteStream(part,{flags:job.done?'a':'w'}));
          if(cancelled)throw Error('Download cancelled.');
          break;
        }catch(e){
          if(!controller.signal.aborted)throw e;
          if(cancelled)throw Error('Download cancelled.');
          job.done=fs.existsSync(part)?fs.statSync(part).size:0;
          hash=crypto.createHash('sha256');
          if(job.done)for await(const chunk of fs.createReadStream(part)){if(cancelled)break;hash.update(chunk)}
        }
      }
    }finally{transfers.delete(key)}
    if (hash.digest('hex') !== sha) throw Error('checksum mismatch, file discarded');
    fs.renameSync(part, dest);
    job.state = 'done'; onUpdate?.(job);
  } catch (e) {
    try { fs.rmSync(part, { force: true }); } catch {}
    job.state = e.message==='Download cancelled.'?'cancelled':'failed'; job.error = e.message; onUpdate?.(job); throw e;
  }
}
const unzip = (zip, dir) => new Promise((res, rej) => {
  fs.mkdirSync(dir, { recursive: true });
  const p = spawn(path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', dir], { windowsHide: true });
  p.on('error', rej); p.on('close', c => c === 0 ? res() : rej(Error('could not unpack ' + path.basename(zip))));
});

export async function installEngine(e, onUpdate) {
  const spec = ENGINES[e]; if (!spec) throw Error('Unknown engine.');
  if (jobs.get(e)?.state === 'downloading') throw Error('Already installing.');
  const dir = dirOf(e), tmp = HOME + '/downloads';
  // CUDA ships the server and runtime separately. A partial install must remain retryable.
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(dir + '/.installing', '');
  for (const [file, sha, mb] of spec.files) {
    const zip = tmp + '/' + file;
    await download(REL + file, zip, sha, mb * 1048576, e, onUpdate);
    await unzip(zip, dir);
    try { fs.rmSync(zip, { force: true }); } catch {}
  }
  if (!fs.existsSync(dir + '/llama-server.exe')) throw Error('llama-server.exe missing after install.');
  fs.unlinkSync(dir + '/.installing');
  devCache = null;
  onUpdate?.({ name: e, state: 'installed', done: 1, total: 1 });
}
export async function installModel(file, onUpdate) {
  const m = MODEL_FILES[file]; if (!m) throw Error('Unknown model.');
  const dest = HOME + '/' + file;
  if (fs.existsSync(dest) && fs.statSync(dest).size === m[2]) return;
  if (jobs.get(file)?.state === 'downloading') throw Error('Already downloading.');
  await download(m[0], dest, m[1], m[2], file, onUpdate);
}
export const resetEngineCache = () => { devCache = null; gpuCache = null; };
