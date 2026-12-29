// One fighter's corner: it lives in its own terminal window and runs the real command.
// Usage: node corner.mjs <socket> <0|1> <fighter>
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import { ROSTER, cliOf } from './fighters.mjs';
const [sock, who] = [process.argv[2], Number(process.argv[3])], F = ROSTER[process.argv[4]], CLI = cliOf(F);
const cube = (h) => Math.round((parseInt(h, 16) / 255) * 5), C = `\x1b[38;5;${16 + 36 * cube(F.color.slice(1, 3)) + 6 * cube(F.color.slice(3, 5)) + cube(F.color.slice(5, 7))}m`, B = '\x1b[1m', D = '\x1b[2m', R = '\x1b[0m', W = '\x1b[48;5;230m\x1b[38;5;88m';
const TAG = { think: 'thinks', read: 'reads ', edit: 'edits ', run: 'runs  ', say: 'says  ', error: 'ERROR ' };
process.stdout.write(`\x1b]0;Arena: ${F.name}\x07\x1b[2J\x1b[H${C}${B}  ${F.name.toUpperCase()}${R}  ${F.model}${F.effort ? `, ${F.effort}` : ''}\n\n`);
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'CLAUDECODE' && !(k.startsWith('CLAUDE_CODE_') && k !== 'CLAUDE_CODE_OAUTH_TOKEN')));
const c = net.connect(sock); let child = null;
let closing = false;
// Closes this window only, recognised by its tty. Terminal asks itself, so it needs no permissions.
function closeWindow() {
  if (process.env.TERM_PROGRAM !== 'Apple_Terminal') return;
  let tty; try { tty = '/dev/' + execFileSync('ps', ['-o', 'tty=', '-p', String(process.pid)]).toString().trim(); } catch { return; }
  if (!/^\/dev\/ttys\d+$/.test(tty)) return;
  const script = `delay 1
tell application "Terminal"
repeat with i in (id of every window) as list
try
if (count of tabs of window id i) is 1 and name of window id i contains "Arena: " and tty of tab 1 of window id i is "${tty}" then close window id i saving no
end try
end repeat
end tell`;
  spawn('osascript', ['-e', script], { detached: true, stdio: 'ignore' }).unref();
}
const send = (o) => c.writable && c.write(JSON.stringify(o) + '\n');
const stop = () => { if (child) { const p = child; child = null; try { process.kill(-p.pid, 'SIGTERM'); } catch {} } };
const quote = (a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, `'\\''`)}'`);
c.on('connect', () => send({ hello: who, pid: process.pid }));
c.on('error', () => { console.log('The arena is closed.'); process.exit(1); });
c.on('close', () => { stop(); if (!closing) { closeWindow(); process.exit(0); } });
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { stop(); process.exit(0); });
createInterface({ input: c }).on('line', (l) => {
  const m = JSON.parse(l);
  if (m.note) console.log(`${W}${B} ${m.note} ${R}`);
  if (m.stop) stop();
  if (m.bye) { stop(); console.log(`\n${C}${B}  ${m.bye}${R}\n`); closing = true; setTimeout(() => { closeWindow(); c.end(); process.exit(0); }, 6000); }
  if (m.round) run(m);
});
function run(m, retry = false) {
  if (!retry) {
  console.log(`${C}${'─'.repeat(Math.min(80, process.stdout.columns || 80))}${R}\n${B}  Round ${m.round}: ${m.label}${R}\n${D}  cd ${m.cwd}${R}\n${B}  $ ${m.cmd} ${m.args.map(quote).join(' ')} < prompt.md${R}\n`);
  console.log(D + m.prompt.split('\n').map((x) => '  │ ' + x).join('\n') + R + '\n');
  }
  const p = (child = spawn(m.cmd, m.args, { cwd: m.cwd, env, detached: true, stdio: ['pipe', 'pipe', 'pipe'] }));
  let err = '', last = '', acted = false, beat = Date.now(); const t0 = beat;
  p.stdin.on('error', () => {}); p.stdin.end(m.prompt);
  p.stderr.on('data', (d) => (err = (err + d).slice(-2000)));
  createInterface({ input: p.stdout }).on('line', (line) => {
    if (child !== p) return; beat = Date.now();
    let o; try { o = JSON.parse(line); } catch { return; }
    if (CLI.alive(o)) acted = true;
    for (const a of CLI.parse(o)) {
      if (a.kind + a.text === last) continue; last = a.kind + a.text; if (a.kind !== 'think') acted = true;
      send({ act: a, n: m.round });
      if (a.kind === 'think' && a.text === 'Thinking') continue;
      const s = Math.floor((Date.now() - t0) / 1000);
      console.log(`${D}${String(Math.floor(s / 60)).padStart(2)}:${String(s % 60).padStart(2, '0')}${R} ${C}${TAG[a.kind]}${R} ${a.text}`);
    }
  });
  // A stalled service must not decide the fight: if it has done nothing, it is restarted once
  const stall = setTimeout(() => { if (child !== p || acted || retry) return; stop(); send({ act: { kind: 'error', text: `No response for ${m.patience} s, restarting` }, n: m.round }); console.log(`${W}${B} NO RESPONSE, RESTARTING ${R}`); run(m, true); }, m.patience * 1000);
  // There is no time limit, but a hung process cannot keep the fight waiting for ever
  const hung = setInterval(() => { if (Date.now() - beat > 30 * 60000) { try { process.kill(-p.pid, 'SIGTERM'); } catch {} } }, 60000);
  const done = (code, e) => { clearTimeout(stall); clearInterval(hung); if (child !== p) return; child = null; send({ exit: code ?? 1, n: m.round, err: e || err.trim().split('\n').pop() }); };
  p.on('error', (e) => done(1, e.message)); p.on('close', (code) => done(code));
}
