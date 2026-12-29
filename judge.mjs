// Measuring. All the fighters' code runs isolated: no network and no writing outside its own copy.
import { spawn } from 'node:child_process';
import { realpathSync, mkdtempSync, rmSync, lstatSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { short } from './fighters.mjs';
const ROOT = path.dirname(fileURLToPath(import.meta.url)), RUNNER = path.join(ROOT, 'runner.mjs');

// No network or sockets, no talking to other apps, no secrets, and writing only to its copy and a temporary folder of its own
const q = (p) => JSON.stringify(p), H = homedir();
const profile = (dirs) => `(version 1)(allow default)
(deny network*)
(deny mach-lookup)(allow mach-lookup (global-name "com.apple.system.opendirectoryd.libinfo") (global-name "com.apple.system.logger") (global-name "com.apple.logd") (global-name "com.apple.system.notification_center"))
(deny appleevent-send)(deny lsopen)(deny job-creation)
(deny process-exec (literal "/bin/launchctl") (literal "/usr/bin/open") (literal "/usr/bin/osascript") (literal "/usr/bin/crontab") (literal "/usr/bin/at"))
(deny file-read* ${['.ssh', '.aws', '.gnupg', '.config/gh', '.config/gcloud', '.kube', '.docker', '.netrc', '.npmrc', '.git-credentials', '.claude/.credentials.json', '.codex/auth.json', 'Library/Keychains', 'Library/Cookies', 'Library/Application Support/Google', 'Library/Application Support/Firefox', 'Library/Messages', 'Library/Mail'].map((p) => `(subpath ${q(path.join(H, p))})`).join(' ')})
(deny file-write*)(allow file-write* (literal "/dev/null") (literal "/dev/zero") (literal "/dev/tty") (literal "/dev/dtracehelper")${dirs.map((d) => ` (subpath ${q(d)})`).join('')})
${dirs.map((d) => `(deny file-write* (literal ${q(d)}))`).join('')}`; // not the folder itself: it cannot be moved or swapped for a link

export function isolated(argv, { timeout, cwd, writable }) {
  return new Promise((ok, bad) => {
    const own = realpathSync(mkdtempSync(path.join(tmpdir(), 'arena-check-'))), clean = () => { try { rmSync(own, { recursive: true, force: true, maxRetries: 3 }); } catch {} }; // what it left may resist: never crash for it
    if (writable && !lstatSync(writable).isDirectory()) { clean(); return bad(new Error('The copy was replaced by something else')); }
    // Never run it without a sandbox. Other systems need their own version of this line (bubblewrap on Linux, for example)
    if (process.platform !== 'darwin') { clean(); return bad(new Error('Running the fighters\' code needs the macOS sandbox')); }
    const cmd = '/usr/bin/sandbox-exec', args = ['-p', profile(writable ? [realpathSync(writable), own] : [own]), ...argv];
    const p = spawn(cmd, args, { cwd, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: own, CI: '1' } });
    let out = '', err = '', late = false;
    const timer = setTimeout(() => { late = true; try { process.kill(-p.pid, 'SIGKILL'); } catch {} }, timeout);
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err = (err + d).slice(-4000)));
    p.on('error', (e) => { clearTimeout(timer); clean(); bad(e); });
    p.on('close', (code) => { clearTimeout(timer); clean(); if (late) return bad(new Error('Too slow')); if (code) return bad(new Error(short(err.split('\n').find((l) => /Error/.test(l)) || err || 'The code does not run'))); ok(out); });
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
