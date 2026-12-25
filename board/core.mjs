// Starts orbitry-core (the Rust backend in ../core) and forwards ported routes to it.
// If the binary is missing or down, callers fall back to the Node handlers, so Orbitry never breaks.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

let port = 0, key = '', ready = false, child = null, tries = 0;

export function startCore(here, corePort, env = {}) {
  // Packaged builds put orbitry-core.exe at the app root; dev builds leave it in core/target/release.
  const exe = [process.env.ORBITRY_CORE_EXE, path.join(here, '..', 'orbitry-core.exe'), path.join(here, '..', 'core', 'target', 'release', 'orbitry-core.exe')].find(p => p && fs.existsSync(p));
  if (!exe) return console.log('orbitry-core not built; using Node routes');
  port = corePort; key = crypto.randomBytes(24).toString('hex');
  const launch = () => {
    ready = false;
    // stdin stays open: when this Node process exits, orbitry-core sees EOF and exits too.
    child = spawn(exe, [], { env: { ...process.env, ORBITRY_CHECKPOINTS: path.join(here, "checkpoints"), ...env, ORBITRY_CORE_PORT: String(port), ORBITRY_CORE_KEY: key }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    child.stdout.on('data', d => { if (/ready/.test(d)) { ready = true; tries = 0; } });
    child.stderr.on('data', d => console.error('[core]', String(d).trim()));
    child.on('error', e => console.error('[core]', e.message));
    child.on('exit', code => {
      ready = false; child = null;
      // A restart can race the previous core for the port (exit 3); retry a few times, then stay on Node.
      if (++tries <= 5) setTimeout(launch, 600 * tries);
      else console.error('[core] gave up after exit code', code, '- using Node routes');
    });
  };
  launch();
}

// Returns {status, body} from orbitry-core, or null when the caller should use the Node handler.
export async function core(route, body) {
  if (!ready) return null;
  try {
    const r = await fetch(`http://127.0.0.1:${port}${route}`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-core-key': key },
      body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(route === "/checkpoint" ? 375000 : 30000),
    });
    if (r.status === 403 || r.status === 404) return null;
    return { status: r.status, body: await r.json() };
  } catch { return route === '/checkpoint' ? {status:503,body:{error:'Checkpoint interrupted.'}} : null; }
}
export const coreReady = () => ready;

// Only loopback model calls go through this path. Never replay a request once it
// might have reached the model, even when the stream dies before its first byte.
export async function modelFetch(url, options) {
  if (!ready) return fetch(url, options);
  const headers = new Headers(options.headers);
  headers.set('x-core-key', key);
  headers.set('x-model-url', url);
  let response;
  try {
    response = await fetch(`http://127.0.0.1:${port}/model`, { ...options, headers, redirect: 'error' });
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED' && !options.signal?.aborted) return fetch(url, options);
    throw error;
  }
  if (response.headers.has('x-model-response')) return response;
  await response.body?.cancel();
  if (response.status === 404) return fetch(url, options); // pre-streaming core
  const reason = response.headers.get('x-model-error');
  const code = reason === 'refused' ? 'ECONNREFUSED' : 'ELOCALMODEL';
  throw new Error('Local model unavailable', { cause: { code } });
}

