// Measuring. All the fighters' code runs isolated: no network and no writing outside its own copy.
import { spawn } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { short } from './fighters.mjs';
const ROOT = path.dirname(fileURLToPath(import.meta.url)), RUNNER = path.join(ROOT, 'runner.mjs');

export function isolated(argv, { timeout, cwd, writable }) {
  return new Promise((ok, bad) => {
    const w = writable ? `(allow file-write* (subpath ${JSON.stringify(realpathSync(writable))}) (subpath "/dev") (subpath ${JSON.stringify(realpathSync(tmpdir()))}))` : '';
    // Never run it without a sandbox. Other systems need their own version of this line (bubblewrap on Linux, for example)
    if (process.platform !== 'darwin') return bad(new Error('Running the fighters\' code needs the macOS sandbox'));
    const cmd = '/usr/bin/sandbox-exec', args = ['-p', `(version 1)(allow default)(deny network-outbound (remote ip))(deny file-write*)${w}`, ...argv];
    const p = spawn(cmd, args, { cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: tmpdir(), CI: '1' } });
    let out = '', err = '', late = false;
    const timer = setTimeout(() => { late = true; try { process.kill(-p.pid, 'SIGKILL'); } catch {} }, timeout);
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err = (err + d).slice(-4000)));
    p.on('error', (e) => { clearTimeout(timer); bad(e); });
    p.on('close', (code) => { clearTimeout(timer); if (late) return bad(new Error('Too slow')); if (code) return bad(new Error(short(err.split('\n').find((l) => /Error/.test(l)) || err || 'The code does not run'))); ok(out); });
  });
}
const node = (...a) => [process.execPath, RUNNER, ...a];
export const genInputs = async (file, seed) => JSON.parse(await isolated(node('gen', file, String(seed)), { timeout: 20000 }));
const once = async (file, inputs, timeout) => { const o = await isolated(node('time', file, inputs), { timeout }); try { return JSON.parse(o); } catch { throw new Error('Invalid output'); } };

// Function task: same result as the original in less time
export async function clock(file, inputs, timeout, times = 3) {
  let best = null; for (let i = 0; i < times; i++) { const r = await once(file, inputs, timeout); if (!best || r.ms < best.ms) best = r; } return best;
}
export const sameOutput = (a, b) => isDeepStrictEqual(a, b);

// Project task: a script prints {"ok":true,"score":12.3,"note":"..."} on its last line
export async function runCheck(script, dir, timeout) {
  try { const out = await isolated([process.execPath, script], { timeout, cwd: dir, writable: dir }), r = JSON.parse(out.trim().split('\n').pop()); return { ok: !!r.ok, note: short(r.note || '') }; }
  catch (e) { return { ok: false, note: short(e.message) }; }
}
export async function runJudge(script, dir, timeout) {
  const out = await isolated([process.execPath, script], { timeout, cwd: dir, writable: dir });
  let r; try { r = JSON.parse(out.trim().split('\n').pop()); } catch { throw new Error('The judge printed no result'); }
  if (!r.ok) throw new Error(short(r.note || 'Checks failed')); 
  if (!(r.score > 0) || !Number.isFinite(r.score)) throw new Error('The judge gave no valid score');
  return r;
}
