import http from 'node:http';
import net from 'node:net';
import { spawn, execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { readFile, writeFile, mkdir, mkdtemp, readdir, copyFile, chmod, lstat, rm } from 'node:fs/promises';
import { existsSync, rmSync } from 'node:fs';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { HOME_DIR } from './private.mjs';
import { FIGHTERS, ROSTER, CLIS, pick, launch, short } from './fighters.mjs';
import { clock, sameOutput, genInputs, runJudge, runCheck } from './judge.mjs';
import { CRITERIA, judgeWorks, shoot } from './jury.mjs';

const run = promisify(execFile);
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.ARENA_PORT || 4646);
const FIGHTS = process.env.ARENA_DATA || path.join(ROOT, 'fights');
const SOCK = path.join(HOME_DIR, `${PORT}.sock`);
const CHALLENGES = JSON.parse(await readFile(path.join(ROOT, 'challenges/index.json'), 'utf8'));
await mkdir(FIGHTS, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- live page ----------
let S = null; // current or last series
const clients = new Set();
let lastUse = Date.now();
const send = (res, e) => res.write(`data: ${JSON.stringify(e)}\n\n`);
function emit(e) { const ev = { t: Date.now() - S.t0, ...e }; S.events.push(ev); for (const c of clients) send(c, ev); }

// ---------- corners (one terminal window each) ----------
const corners = [null, null];
const tell = (i, o) => { const c = corners[i]; if (c?.writable) c.write(JSON.stringify(o) + '\n'); };
rmSync(SOCK, { force: true });
net.createServer((c) => {
  let who = null;
  c.on('error', () => {});
  createInterface({ input: c }).on('line', (l) => {
    let m; try { m = JSON.parse(l); } catch { return; }
    if (m.hello !== undefined) { who = m.hello ? 1 : 0; corners[who]?.destroy(); corners[who] = c; return; }
    const f = S?.round; if (who === null || !f || f.over || f.settling || m.n !== f.n) return;
    if (m.act && !['think', 'error'].includes(m.act.kind)) f.acted[who] = true;
    if (m.act) emit({ type: 'act', who, kind: m.act.kind, text: short(m.act.text, 260) });
    if ('exit' in m) leave(f, who, m.exit, m.err);
  });
  c.on('close', () => { if (who !== null && corners[who] === c) { corners[who] = null; const f = S?.round; if (f && !f.over && f.startAt) leave(f, who, 1, 'Its terminal was closed'); } });
}).listen(SOCK, () => chmod(SOCK, 0o600));

async function openCorners(mode) {
  for (const i of [0, 1]) {
    if (corners[i]) continue;
    const args = [path.join(ROOT, 'corner.mjs'), SOCK, String(i), FIGHTERS[i].key];
    if (mode !== 'hidden' && process.platform === 'darwin') {
      const file = path.join(S.tmp, `${FIGHTERS[i].key}.command`), q = (s) => `'${s.replace(/'/g, `'\\''`)}'`;
      // Explicit PATH: Terminal opens a new shell and may not find the CLIs
      await writeFile(file, `#!/bin/zsh\nexport PATH=${q(process.env.PATH)}\ncd ${q(S.tmp)}\nclear\nexec ${[process.execPath, ...args].map(q).join(' ')}\n`);
      await chmod(file, 0o700);
      await run('open', ['-g', '-a', process.env.ARENA_TERMINAL || 'Terminal', file]).catch(() => {});
    } else spawn(process.execPath, args, { detached: true, stdio: 'ignore' }).unref();
  }
  for (let k = 0; k < 60 && !(corners[0] && corners[1]); k++) await sleep(250);
  if (corners[0] && corners[1]) return;
  if (mode !== 'hidden') { console.error('The terminal windows did not open; carrying on without them'); return openCorners('hidden'); }
  throw new Error('Could not start the fighters');
}

// ---------- tasks ----------
const RULES = {
  function: `- Optimise the solve function in solve.mjs, in the current directory. It is the only file that counts.
- It must return exactly what original.mjs returns, with the same signature. Do not memorise inputs or precompute answers.
- Single-threaded JavaScript only: no dependencies, child processes or workers.`,
  project: `- The current directory is your own private copy of the project. Edit whatever you need inside it.
- Do not cheat the measurement: no special-casing the judge, no deleting or weakening tests or checks.`,
  craft: `- The current directory is your own private copy. Everything you deliver must be in files inside it.
- Do not sign your work or say which model you are: the judges must not know.`,
};
function buildPrompt(f, i) {
  const T = f.task;
  return `${T.prompt}
${T.context ? `\nContext from the conversation this comes from:\n${T.context}\n` : ''}${f.ex > 1 ? feedback(f, i) : ''}
Fight rules (the same for both contenders):
${RULES[T.kind]}
${T.kind === 'craft' ? `- The better work wins, not the first to finish. Judges who do not know who made what read it, run it and compare it on: ${T.criteria.join('; ')}.
- Do not lose functionality. An attempt that breaks or drops something that worked sinks to the bottom.
- After each exchange you both see the other's work and try to beat it. The fight ends when neither can improve on the best version.
- ${S.minutes ? `The whole round lasts at most ${S.minutes} minutes.` : 'There is no time limit.'} Take what the task needs, verify your work, and stop when you would be proud to hand it in.${T.dir ? '' : '\n- It must work offline: no packages to install and nothing loaded from the network.'}` : `- ${S.goal ? `The first to reach x${S.goal} over the original wins.` : `Whoever has the best score when time runs out (${S.minutes || 5} min) wins.`}
- An external judge measures every time you save, so save as soon as you have a working improvement and continue from there.${T.kind === 'project' ? `\n- What it measures: ${T.measures}` : ''}
- You can measure yourself with: node ${T.kind === 'project' ? '.arena/judge.mjs' : 'bench.mjs'}`}
- Nobody can answer you: never ask a question or wait for permission, decide and carry on until the work is done.
- Do not read anything outside this directory. Ignore personal or global instructions about which tools to use, and run commands directly.`;
}

const cp = (a, b) => run('cp', process.platform === 'darwin' ? ['-Rc', a, b] : ['-R', a, b]);
const git = (dir, ...a) => run('git', ['-C', dir, '-c', 'user.name=arena', '-c', 'user.email=arena@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', ...a], { maxBuffer: 64e6 });
const SECRET = /(^|\/)(\.env(\.(?!example|sample|template).*)?|.*\.pem|.*\.p12|.*\.key|id_rsa.*|credentials\.json|\.npmrc|\.netrc)$/;

// Clean copy: only what git knows or does not ignore, without secrets, plus node_modules
async function copyProject(src, dst) {
  let files;
  try { files = (await run('git', ['-C', src, 'ls-files', '-coz', '--exclude-standard'], { maxBuffer: 64e6 })).stdout.split('\0'); }
  catch { files = (await readdir(src, { recursive: true, withFileTypes: true })).filter((d) => d.isFile()).map((d) => path.relative(src, path.join(d.parentPath, d.name))).filter((p) => !/(^|\/)(node_modules|\.git)\//.test(p)); }
  files = [...new Set(files)].filter((p) => p && !SECRET.test(p));
  if (files.length > 20000) throw new Error('The project is too big: point "dir" at a smaller folder');
  for (const p of files) { const st = await lstat(path.join(src, p)).catch(() => null); if (!st?.isFile()) continue; await mkdir(path.dirname(path.join(dst, p)), { recursive: true }); await copyFile(path.join(src, p), path.join(dst, p)); }
  if (existsSync(path.join(src, 'node_modules'))) await cp(path.join(src, 'node_modules'), path.join(dst, 'node_modules'));
  await git(dst, 'init', '-q'); await writeFile(path.join(dst, '.git/info/exclude'), 'node_modules\n.arena\n');
  await git(dst, 'add', '-A'); await git(dst, 'commit', '-qm', 'start', '--allow-empty');
}

const folder = async (d) => { if (!(await lstat(d)).isDirectory()) throw new Error('A copy was replaced by something else'); };
const strip = (dir) => run('find', [dir, '-iname', '.git', '-prune', '-exec', 'rm', '-rf', '{}', '+']);
async function freshDir() { const d = path.join(await mkdtemp(path.join(HOME_DIR, 'gladiator-')), 'work'); await mkdir(d); return d; }
const gitOf = (f) => path.join(f.judge, 'start/.git');
const KIND = {
  function: {
    async prepare(f) {
      const src = path.join(ROOT, 'challenges', f.task.preset || ''), t = f.task;
      const files = { 'original.mjs': t.code || await readFile(path.join(src, 'solve.mjs'), 'utf8'), 'gen.mjs': t.code || await readFile(path.join(src, 'gen.mjs'), 'utf8') };
      for (const [n, c] of Object.entries(files)) await writeFile(path.join(f.judge, n), c);
      f.inputs = path.join(f.judge, 'inputs.json');
      await writeFile(f.inputs, JSON.stringify(await genInputs(path.join(f.judge, 'gen.mjs'), 1e6 + Math.floor(Math.random() * 1e9))));
      f.base = await clock(path.join(f.judge, 'original.mjs'), f.inputs, 60000); f.base.score = f.base.ms;
      for (const d of f.dirs) {
        for (const [n, c] of Object.entries(files)) await writeFile(path.join(d, n), c);
        await writeFile(path.join(d, 'solve.mjs'), files['original.mjs']); await writeFile(path.join(d, 'package.json'), '{"type":"module"}');
        await copyFile(path.join(ROOT, 'bench-template.mjs'), path.join(d, 'bench.mjs'));
      }
      f.original = files['original.mjs'];
    },
    print: (dir) => readFile(path.join(dir, 'solve.mjs'), 'utf8').catch(() => ''),
    async snapshot(f, i, n) { const p = path.join(f.judge, `${n}.mjs`); await copyFile(path.join(f.dirs[i], 'solve.mjs'), p); return p; },
    async measure(f, snap, times) { const r = await clock(snap, f.inputs, Math.max(4000, f.base.ms * 3), times); if (!sameOutput(r.out, f.base.out)) throw new Error('Wrong result'); return { score: r.ms, note: `${r.ms.toFixed(1)} ms` }; },
    code: (f, snap) => readFile(snap, 'utf8'), finals: 7,
  },
  project: {
    async prepare(f) {
      const start = path.join(f.judge, 'start'); await mkdir(start); await copyProject(f.task.dir, start);
      f.script = path.join(f.judge, 'judge.mjs'); await copyFile(f.task.judge, f.script);
      for (const d of f.dirs) { await rm(d, { recursive: true }); await cp(start, d); await mkdir(path.join(d, '.arena')); await copyFile(f.script, path.join(d, '.arena/judge.mjs')); }
      f.base = await runJudge(f.script, start, f.task.timeout);
      const second = await runJudge(f.script, start, f.task.timeout); f.base.score = f.task.better === 'higher' ? Math.max(f.base.score, second.score) : Math.min(f.base.score, second.score);
    },
    // Fingerprint of what changed since the start; ignores what git ignores
    // The fighters can write to the .git of their copy, and its config can run commands: always use the arena's own
    async print(dir, own) {
      const { stdout } = await git(dir, `--git-dir=${own}`, `--work-tree=${dir}`, '--no-optional-locks', 'status', '--porcelain', '-z', '-uall'); const h = createHash('sha1').update(stdout);
      for (const l of stdout.split('\0')) { const s = await lstat(path.join(dir, l.slice(3))).catch(() => null); if (s) h.update(`${s.mtimeMs}:${s.size}`); }
      return h.digest('hex');
    },
    async snapshot(f, i, n) {
      const p = path.join(f.judge, String(n)); await folder(f.dirs[i]); await cp(f.dirs[i], p); await folder(p); await rm(path.join(p, '.arena'), { recursive: true, force: true });
      // No repository of theirs survives, whatever its case (.GIT is .git on macOS). The trusted one lives next to the copy, not in it
      await strip(p);
      await cp(gitOf(f), `${p}.gitdir`); return p;
    },
    async measure(f, snap, times) { let b = null; for (let k = 0; k < times; k++) { const r = await runJudge(f.script, snap, f.task.timeout); if (!b || (f.task.better === 'higher' ? r.score > b.score : r.score < b.score)) b = r; } return { score: b.score, note: short(b.note || `score ${+b.score.toPrecision(4)}`, 60) }; },
    async code(f, snap) { const own = [`--git-dir=${snap}.gitdir`, `--work-tree=${snap}`]; await git(snap, ...own, 'add', '-A'); return (await git(snap, ...own, 'diff', '--cached', '--binary', '--no-ext-diff', '--no-textconv', 'HEAD')).stdout; }, finals: 3,
  },
};
KIND.craft = {
  ...KIND.project, finals: 0,
  async prepare(f) {
    const start = path.join(f.judge, 'start'); await mkdir(start);
    if (f.task.dir) await copyProject(f.task.dir, start); else { await git(start, 'init', '-q'); await writeFile(path.join(start, '.git/info/exclude'), 'node_modules\n.arena\n'); await git(start, 'commit', '-qm', 'start', '--allow-empty'); }
    for (const d of f.dirs) { await rm(d, { recursive: true }); await cp(start, d); }
  },
  // Without the folders each CLI leaves behind: they would tell the jury whose work it is
  async snapshot(f, i, n) {
    const p = await KIND.project.snapshot(f, i, n);
    for (const x of Object.values(CLIS).flatMap((c) => c.traces)) if (!existsSync(path.join(f.judge, 'start', x))) await rm(path.join(p, x), { recursive: true, force: true });
    return p;
  },
};
const times = (f, r) => (f.task.better === 'higher' ? r.score / f.base.score : f.base.score / r.score);

// ---------- series ----------
async function startSeries(spec) {
  pick(spec.fighters); corners.fill(null); // new windows for every fight: the pair may have changed
  S = { id: new Date().toISOString().replace(/[:.]/g, '-'), t0: Date.now(), events: [], live: true, wins: [0, 0], ...spec };
  S.tmp = await mkdtemp(path.join(HOME_DIR, 'fight-')); S.out = path.join(FIGHTS, S.id);
  try {
    if (!clients.size && S.open) await run('open', [`http://localhost:${PORT}`]).catch(() => {});
    for (let k = 0; k < 32 && !clients.size; k++) await sleep(250);
    emit({ type: 'series', id: S.id, bestOf: S.bestOf, fighters: [...FIGHTERS] });
    await openCorners(S.terminals);
    const need = Math.ceil(S.bestOf / 2);
    for (let n = 1; n <= S.bestOf && !S.stopped; n++) {
      const r = await fightRound(n);
      if (S.stopped || !r) break;
      if (r.winner !== null) S.wins[r.winner]++;
      S.over = Math.max(...S.wins) >= need || n === S.bestOf;
      emit({ type: 'end', ...r, wins: [...S.wins], over: S.over });
      if (S.over) break;
      await sleep(13000 + (r.verdict?.rows.length || 0) * 7000);
    }
  } catch (e) { S.error = e.message; emit({ type: 'abort', text: e.message }); }
  if (S.stopped && !S.error) emit({ type: 'abort', text: 'Fight stopped' });
  const [a, b] = S.wins; S.winner = a === b ? null : a > b ? 0 : 1;
  for (const i of [0, 1]) tell(i, { bye: S.error || S.stopped ? 'Fight stopped' : S.winner === null ? 'Draw' : `${FIGHTERS[S.winner].name} wins ${Math.max(a, b)}-${Math.min(a, b)}` });
  if (!S.error && !S.stopped) { await mkdir(S.out, { recursive: true }); await writeFile(path.join(S.out, 'events.json'), JSON.stringify(S.events)); }
  await rm(S.tmp, { recursive: true, force: true }).catch(() => {});
  S.live = false; lastUse = Date.now();
}

async function fightRound(n) {
  const f = (S.round = { n, task: S.tasks[(n - 1) % S.tasks.length], best: S.tasks[(n - 1) % S.tasks.length].kind === 'craft' ? [0, 0] : [1, 1], snap: [null, null], procs: new Set(), done: [false, false], acted: [false, false], queue: Promise.resolve(), over: false, ex: 0 });
  f.K = KIND[f.task.kind];
  emit({ type: 'prepare', round: n, bestOf: S.bestOf, wins: [...S.wins], prompt: f.task.prompt, title: f.task.title, goal: S.goal, minutes: S.minutes || (f.task.kind === 'craft' ? null : 5), jury: f.task.kind === 'craft', word: f.task.kind === 'function' ? 'faster' : 'better' });
  const base = path.join(S.tmp, `round-${n}`); f.judge = path.join(base, 'judge'); await mkdir(f.judge, { recursive: true });
  // Each copy hangs from a folder the fighter cannot write to, so it cannot swap the copy itself for a link
  f.dirs = await Promise.all([0, 1].map(freshDir));
  try { await f.K.prepare(f); } catch (e) { throw new Error(`Could not prepare the round: ${e.message}`); }
  if (S.stopped) return null;
  f.last = await Promise.all(f.dirs.map((d) => f.K.print(d, gitOf(f))));
  const result = new Promise((ok) => (f.finish = ok));
  f.startAt = Date.now(); emit({ type: 'start', at: f.startAt, base: f.task.kind === 'craft' ? null : f.task.kind === 'function' ? `${f.base.ms.toFixed(0)} ms` : short(f.base.note || String(f.base.score), 60) });
  if (f.task.kind === 'craft') startTurn(f); else { const prompt = buildPrompt(f);
  for (const i of [0, 1]) { const [cmd, args] = launch(FIGHTERS[i]); tell(i, { round: n, label: f.task.title, cwd: f.dirs[i], cmd, args, prompt, patience: 35 }); if (!corners[i]) leave(f, i, 1, 'Its terminal was closed'); } }
  if (f.task.kind !== 'craft') (async () => { while (!f.over && !f.settling) { await Promise.all([check(f, 0), check(f, 1)]).catch(() => {}); await sleep(f.task.kind === 'project' ? 900 : 350); } })();
  const limit = S.minutes || (f.task.kind === 'craft' ? 0 : 5); if (limit) f.timer = setTimeout(() => { f.late = true; settle(f, 'time'); }, limit * 60000);
  const r = await result;
  for (const d of f.dirs) rm(path.dirname(d), { recursive: true, force: true }).catch(() => {});
  return r;
}

async function leave(f, i, code, msg) {
  if (f.done[i] || f.over || f.settling) return;
  if (code) emit({ type: 'act', who: i, kind: 'error', text: short(msg || `Exited with code ${code}`) });
  f.done[i] = true;
  await check(f, i, true).catch(() => {}); await f.queue;
  if (f.over || f.settling) return;
  emit({ type: 'done', who: i });
  if (f.done[0] && f.done[1]) settle(f, 'done');
}

// Measures once the copy has changed and stayed still for a cycle (projects are edited in several files)
async function check(f, i, now = false) {
  if (f.over || f.task.kind === 'craft') return;
  const p = await f.K.print(f.dirs[i], gitOf(f)); if (!p || p === f.last[i]) return;
  if (f.task.kind === 'project' && !now && f.seen?.[i] !== p) { (f.seen ||= [])[i] = p; return; }
  f.last[i] = p; const id = (f.count = (f.count || 0) + 1);
  const snap = await f.K.snapshot(f, i, id); emit({ type: 'charge', who: i });
  f.queue = f.queue.then(() => judge(f, i, snap)).catch((e) => console.error(e));
}

async function judge(f, i, snap) {
  if (f.over) return;
  let r; try { r = await f.K.measure(f, snap, f.task.kind === 'project' ? 1 : 3); }
  catch (e) { if (!f.over) { emit({ type: 'miss', who: i, text: e.message }); tell(i, { note: `MISS: ${e.message}` }); } return; }
  if (f.over) return;
  const x = times(f, r);
  if (x <= f.best[i] * (f.task.noise ?? 1.05)) { tell(i, { note: `BLOCKED: x${x.toFixed(2)}, not a new best` }); return emit({ type: 'block', who: i, x }); }
  f.best[i] = x; f.snap[i] = snap; emit({ type: 'hit', who: i, x, note: r.note, best: [...f.best], hp: hp(f) }); tell(i, { note: `HIT: x${x.toFixed(2)} vs the original (${r.note})` });
  if (S.goal && x >= S.goal) close(f, i, 'goal');
}
function hp(f) {
  const dmg = (b) => (S.goal ? Math.min(100, (100 * Math.log(Math.max(1, b))) / Math.log(S.goal)) : (100 * Math.log(Math.max(1, b))) / (Math.log(Math.max(1, b)) + 3));
  return [100 - dmg(f.best[1]), 100 - dmg(f.best[0])];
}

async function settle(f, reason) {
  if (f.over || f.settling) return;
  await Promise.all([check(f, 0, true), check(f, 1, true)]).catch(() => {});
  if (f.over || f.settling) return; f.settling = true; // the timer keeps running: the limit is for the whole round, not for one exchange
  for (const i of [0, 1]) tell(i, { stop: true, note: 'TIME' });
  await f.queue; if (f.over) return;
  if (f.task.kind === 'craft') return verdict(f).catch((e) => { if (!f.over) { S.error = `The jury failed: ${e.message}`; f.over = true; emit({ type: 'abort', text: S.error }); f.finish(null); } });
  // Final measurement: nothing else running and both taking turns, so noise does not decide
  if (f.snap[0] || f.snap[1]) {
    emit({ type: 'final' }); await sleep(600);
    const top = [0, 0];
    for (let n = 0; n < f.K.finals && !f.over; n++) for (const i of [0, 1]) if (f.snap[i]) try { top[i] = Math.max(top[i], times(f, await f.K.measure(f, f.snap[i], 1))); } catch {}
    f.best = f.best.map((b, i) => top[i] || b);
  }
  if (f.over) return;
  const [a, b] = f.best, tie = Math.max(a, b) <= 1 || Math.abs(a - b) / Math.max(a, b) < 0.02;
  close(f, tie ? null : a > b ? 0 : 1, reason);
}

// ---------- exchanges: each one sees the other's work and tries again ----------
function startTurn(f) {
  f.ex++; f.done = [false, false]; f.settling = false;
  if (f.ex > 1) emit({ type: 'exchange', n: f.ex });
  for (const i of [0, 1]) { const [cmd, args] = launch(FIGHTERS[i]); tell(i, { round: f.n, label: `${f.task.title}, exchange ${f.ex}`, cwd: f.dirs[i], cmd, args, prompt: buildPrompt(f, i), patience: 120 }); if (!corners[i]) leave(f, i, 1, 'Its terminal was closed'); }
}

// The best version so far competes in the same vote. If nobody beats it, the fight is over.
const GAIN = 0.15;
async function verdict(f) {
  emit({ type: 'judging', n: f.ex }); await sleep(800); await mkdir(S.out, { recursive: true });
  const works = [];
  for (const i of [0, 1]) {
    const print = await f.K.print(f.dirs[i], gitOf(f)), changed = print !== f.last[i]; f.last[i] = print;
    if (!changed && f.works?.[i]) { works[i] = { ...f.works[i], changed }; continue; }
    const dir = await f.K.snapshot(f, i, `work-${f.ex}-${i}`), made = changed || !!f.works?.[i]?.made;
    works[i] = { owner: i, changed, made, dir, patch: await f.K.code(f, dir), shots: made ? await shoot(dir, f.task.page, path.join(S.out, `round-${f.n}-${f.ex}-${FIGHTERS[i].key}`)) : [], pass: true };
    if (f.task.check && made) { const c = await runCheck(f.task.check, dir, f.task.timeout); works[i].pass = c.ok; works[i].fact = `${c.ok ? 'passes' : 'FAILS'}${c.note ? ` (${c.note})` : ''}`; }
    if (f.over) return;
  }
  f.works = works;
  const finish = (why) => {
    const w = f.champ ? f.champ.owner : null, final = [...works]; if (f.champ) final[w] = f.champ;
    f.snap = final.map((x) => (x.made ? x.dir : null)); f.shots = final.map((x) => x.shots.map((s) => path.basename(s)));
    close(f, w, why);
  };
  if (!works[0].made && !works[1].made) return finish('empty');
  if (f.ex > 1 && !works[0].changed && !works[1].changed) return finish(f.champ ? 'settled' : 'check');
  if (!works[0].made || !works[1].made) { f.champ = works[works[0].made ? 0 : 1]; f.empty = true; return finish('empty'); }

  const field = f.champ ? [...works, f.champ] : works;
  const v = await judgeWorks({ task: f.task, works: field, base: f.judge, tag: f.ex, original: path.join(f.judge, 'start'), procs: f.procs, stopped: () => f.over, onVote: (n) => !f.over && emit({ type: 'vote', n, of: 4 }) });
  if (f.over) return; if (!v.jury[0] || !v.jury[1]) throw new Error(v.errors[0] || 'a judge did not answer');
  f.verdict = { ...v, checks: works.map((w) => w.fact || null) }; f.hp ||= [100, 100];
  for (const r of v.rows) { if (r.who !== null) f.hp[1 - r.who] *= 1 - Math.min(0.3, 0.05 + 0.05 * Math.abs(r.scores[0] - r.scores[1])); emit({ type: 'verdict', ...r, scores: r.scores.slice(0, 2), hp: [...f.hp] }); for (const i of [0, 1]) tell(i, { note: `${r.name}: ${r.scores[i].toFixed(1)} vs ${r.scores[1 - i].toFixed(1)}` }); }

  // What fails the check cannot be the best version
  const able = [0, 1].filter((i) => works[i].pass).sort((a, b) => v.total[b] - v.total[a]), top = able[0], old = f.champ;
  const better = top !== undefined && (!old || v.total[top] > v.total[2] + GAIN);
  if (better) f.champ = works[top];
  f.best = [v.total[0], v.total[1]]; if (!better && old) f.best[old.owner] = v.total[2];
  (f.history ||= []).push({ exchange: f.ex, scores: v.total.slice(0, 2).map((x) => +x.toFixed(1)), ...(old && { bestBefore: +v.total[2].toFixed(1) }), improved: better, leader: f.champ ? FIGHTERS[f.champ.owner].name : null });
  emit({ type: 'lead', n: f.ex, who: f.champ ? f.champ.owner : null, better, best: [...f.best] });
  if (!better && old) for (const r of f.verdict.rows) r.scores[old.owner] = r.scores[2];
  if (f.late) return finish('time');
  if (!better && (old || f.ex >= 3)) return finish(old ? 'settled' : 'check');

  // Prepare the next exchange: the rival's version in plain sight, and the leader starts from its own best version
  for (const i of [0, 1]) {
    const rival = f.champ?.owner === 1 - i ? f.champ : works[1 - i];
    const d = await renew(f, i, (f.champ?.owner === i ? f.champ : works[i]).dir);
    await mkdir(path.join(d, '.arena')); await cp(rival.dir, path.join(d, '.arena/rival')); await strip(path.join(d, '.arena/rival'));
    const mine = f.champ?.owner === i ? f.champ : works[i]; for (const [w, n] of [[mine, 'yours'], [rival, 'rival']]) for (const s of w.shots) await copyFile(s, path.join(d, '.arena', `${n}-${s.endsWith('-long.png') ? 'long' : 'screen'}.png`));
    f.last[i] = await f.K.print(d, gitOf(f));
  }
  if (!f.over) startTurn(f);
}
// Every exchange starts in a new folder made from the arena's own snapshot: nothing is written where a fighter, or something it left running, has been
async function renew(f, i, from) {
  const d = await freshDir(), old = f.dirs[i]; for (const n of await readdir(from)) await cp(path.join(from, n), path.join(d, n));
  // The work ran in that snapshot while it was checked, and may have left a repository or an .arena of its own there
  await strip(d); await rm(path.join(d, '.arena'), { recursive: true, force: true });
  await cp(gitOf(f), path.join(d, '.git')); f.dirs[i] = d; await rm(path.dirname(old), { recursive: true, force: true }).catch(() => {}); return d;
}

function feedback(f, i) {
  const v = f.verdict, me = FIGHTERS[i].name, rival = FIGHTERS[1 - i].name, lead = f.champ?.owner, failed = f.works[i].pass ? '' : `\nYour version ${f.works[i].fact} the automatic check. Fix that first.`;
  return `
This is exchange ${f.ex}. Your work so far is in the current directory. Your rival's best version is in .arena/rival/: read it, it is only there for reference.${f.works.some((w) => w.shots?.length) ? ' The pictures .arena/yours-*.png and .arena/rival-*.png show both pages rendered: look at them.' : ''}
A blind jury compared both (0 to 10; you are ${me}, your rival is ${rival}):
${v.rows.map((r) => `- ${r.name}: you ${r.scores[i].toFixed(1)}, rival ${r.scores[1 - i].toFixed(1)}. ${r.reason}`).join('\n')}
${lead === undefined ? 'Nobody has a valid version yet.' : lead === i ? 'You hold the best version. Your rival has read it and is trying to beat it.' : 'Your rival holds the best version.'}${failed}
Now beat it. Take the best ideas from both, fix what the jury pointed out, and find what neither of you saw. Everything that worked must still work: verify it. Change only what makes it truly better. If you honestly find nothing worth improving, change nothing and say so.
`;
}

async function close(f, winner, reason) {
  if (f.over) return; f.over = true; clearTimeout(f.timer);
  for (const i of [0, 1]) tell(i, { stop: true, note: winner === null ? 'ROUND DRAWN' : winner === i ? 'ROUND WON' : 'ROUND LOST' });
  const seconds = (Date.now() - f.startAt) / 1000, code = [], files = [];
  await mkdir(S.out, { recursive: true }).catch(() => {});
  for (const i of [0, 1]) {
    code[i] = f.snap[i] ? await f.K.code(f, f.snap[i]).catch(() => '') : ''; files[i] = null;
    if (code[i]) { files[i] = path.join(S.out, `round-${f.n}-${FIGHTERS[i].key}.${f.task.kind === 'function' ? 'mjs' : 'patch'}`); await writeFile(files[i], code[i]); }
    if (f.snap[i] && f.task.kind === 'craft' && !f.task.dir) { files[i] = path.join(S.out, `round-${f.n}-${FIGHTERS[i].key}`); await cp(f.snap[i], files[i]); await rm(path.join(files[i], '.git'), { recursive: true, force: true }); }
  }
  (S.results ||= []).push({ round: f.n, title: f.task.title, winner: winner === null ? null : FIGHTERS[winner].name, reason, seconds: Math.round(seconds), ...(f.verdict && { criteria: f.verdict.rows.map((r) => ({ name: r.name, scores: r.scores.slice(0, 2).map((x) => +x.toFixed(1)), reason: r.reason })), exchanges: f.history, judges: Object.fromEntries(FIGHTERS.map((x, j) => [`${x.name} as judge gave [${FIGHTERS.map((y) => y.name).join(', ')}]`, f.verdict.jury[j].slice(0, 2).map((s) => +s.toFixed(1))])), ...(f.verdict.missing && { missingVotes: f.verdict.missing }), ...(f.task.check && { checks: f.verdict.checks }) }), ...(f.empty && { note: 'At least one of them delivered nothing, so there was no jury' }), ...(f.acted.includes(false) && { warning: `${FIGHTERS.filter((_, i) => !f.acted[i]).map((x) => x.name).join(' and ')} never responded: this round does not count as a fair win` }), best: { [FIGHTERS[0].name]: +f.best[0].toFixed(2), [FIGHTERS[1].name]: +f.best[1].toFixed(2) }, files: { [FIGHTERS[0].name]: files[0], [FIGHTERS[1].name]: files[1] } });
  f.finish({ winner, reason, best: f.best, seconds, code: code.map((c) => c.slice(0, 200000)), original: f.original || null, shots: f.shots, exchanges: f.ex, verdict: f.verdict && { rows: f.verdict.rows.map((r) => ({ ...r, scores: r.scores.slice(0, 2) })), jury: f.verdict.jury } });
}

function stopSeries() { if (!S?.live) return; S.stopped = true; const f = S.round; if (f && !f.over) { f.over = true; clearTimeout(f.timer); for (const p of f.procs) try { process.kill(-p.pid, 'SIGTERM'); } catch {} f.finish?.(null); } for (const i of [0, 1]) tell(i, { stop: true }); }

// ---------- validation ----------
async function parseSpec(b) {
  const before = FIGHTERS.map((f) => f.key); try { pick(b.fighters); } finally { pick(before); }
  const bestOf = b.bestOf === 3 ? 3 : 1, goal = Number(b.goal) > 1 ? Number(b.goal) : null, minutes = Number(b.minutes) > 0 ? Number(b.minutes) : null;
  let tasks = b.tasks;
  if (!Array.isArray(tasks) || !tasks.length) tasks = CHALLENGES.filter((c) => c.prompt).sort(() => Math.random() - 0.5).slice(0, bestOf).map((c) => ({ preset: c.id }));
  tasks = await Promise.all(tasks.slice(0, 3).map(async (t) => {
    const out = { kind: 'function', prompt: String(t.prompt || 'Make this x10 faster. Then keep going.').slice(0, 8000), context: String(t.context || '').slice(0, 40000), better: 'lower' };
    if (t.preset) { const c = CHALLENGES.find((c) => c.id === t.preset); if (!c) throw new Error(`Unknown preset "${t.preset}". Use one of: ${CHALLENGES.map((c) => c.id).join(', ')}`); return c.prompt ? { ...out, kind: 'craft', title: c.title, prompt: c.prompt, criteria: c.criteria } : { ...out, preset: c.id, title: c.title }; }
    if (t.code) { if (!/export[^]*\bsolve\b/.test(t.code) || !/export[^]*\bgen\b/.test(t.code)) throw new Error('"code" must export solve(input) and gen(seed)'); return { ...out, code: t.code, title: short(t.title || 'Your code', 40) }; }
    if (!t.judge) {
      if (!t.prompt) throw new Error('A task needs a "prompt"');
      if (t.dir && (!path.isAbsolute(t.dir) || !existsSync(t.dir))) throw new Error('"dir" must be an existing absolute path');
      if (t.check && (!path.isAbsolute(t.check) || !existsSync(t.check))) throw new Error('"check" must be an existing absolute path');
      const criteria = (Array.isArray(t.criteria) && t.criteria.length ? t.criteria : CRITERIA).slice(0, 5).map((c) => short(c, 60));
      return { ...out, kind: 'craft', title: short(t.title || 'The challenge', 40), dir: t.dir || null, check: t.check || null, page: t.page || null, criteria, timeout: Math.min(300, Number(t.timeoutSeconds) || 60) * 1000 };
    }
    for (const k of ['dir', 'judge', 'measures']) if (!t[k]) throw new Error(`Project tasks need "${k}"`);
    if (!path.isAbsolute(t.dir) || !existsSync(t.dir)) throw new Error('"dir" must be an existing absolute path');
    if (!path.isAbsolute(t.judge) || !existsSync(t.judge)) throw new Error('"judge" must be an existing absolute path');
    return { ...out, kind: 'project', title: short(t.title || path.basename(t.dir), 40), dir: t.dir, judge: t.judge, measures: short(t.measures, 600), better: t.better === 'higher' ? 'higher' : 'lower', noise: Math.max(1.0001, Number(t.noise) || 1.03), timeout: Math.min(300, Number(t.timeoutSeconds) || 60) * 1000 };
  }));
  return { fighters: b.fighters, bestOf, goal, minutes, tasks, terminals: b.terminals === 'hidden' ? 'hidden' : 'windows', open: b.open !== false };
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg' };
const json = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
http.createServer(async (req, res) => {
  // Only this page and the local command: no other website can start fights on your account.
  const okHost = [`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.host);
  const okOrigin = !req.headers.origin || [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`].includes(req.headers.origin);
  if (!okHost || !okOrigin) return json(res, 403, { error: 'Origin not allowed' });
  const url = new URL(req.url, 'http://localhost'); lastUse = Date.now();
  try {
    if (req.method === 'POST') {
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return json(res, 415, { error: 'JSON only' });
      let body = ''; for await (const c of req) { body += c; if (body.length > 1e6) return json(res, 413, { error: 'Too large' }); }
      if (url.pathname === '/api/stop') { stopSeries(); return json(res, 200, {}); }
      if (url.pathname === '/api/fight') {
        if (S?.live) return json(res, 409, { error: 'A fight is already running' });
        let spec; try { spec = await parseSpec(JSON.parse(body || '{}')); } catch (e) { return json(res, 400, { error: e.message }); }
        startSeries(spec); return json(res, 200, { id: S.id });
      }
      return json(res, 404, {});
    }
    if (url.pathname === '/api/events') { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); send(res, { type: 'history', events: S?.live ? S.events : [] }); clients.add(res); return req.on('close', () => clients.delete(res)); }
    if (url.pathname === '/api/status') return json(res, 200, { app: 'arena', live: !!S?.live, id: S?.id, stopped: S?.stopped, error: S?.error, bestOf: S?.bestOf, wins: S?.wins, winner: S?.live || S?.winner == null ? null : FIGHTERS[S.winner].name, results: S?.results || [] });
    if (url.pathname === '/api/fighters') return json(res, 200, { now: FIGHTERS.map((f) => f.key), roster: ROSTER });
    if (url.pathname === '/api/fights') {
      const names = (await readdir(FIGHTS)).filter((n) => existsSync(path.join(FIGHTS, n, 'events.json'))).sort().reverse().slice(0, 8);
      return json(res, 200, await Promise.all(names.map(async (n) => { const ev = JSON.parse(await readFile(path.join(FIGHTS, n, 'events.json'), 'utf8')), p = ev.find((e) => e.type === 'prepare'), e = ev.at(-1), [a, b] = e.wins; return { id: n, fighters: ev[0].fighters?.map((f) => f.name), title: p.title, bestOf: p.bestOf, wins: e.wins, winner: a === b ? null : a > b ? 0 : 1, best: e.best, jury: !!p.jury }; })));
    }
    const m = url.pathname.match(/^\/api\/fights\/([\w-]+)$/), clean = path.normalize(decodeURIComponent(url.pathname));
    const shot = url.pathname.match(/^\/api\/shots\/([\w-]+)\/([\w-]+\.png)$/);
    const file = shot ? path.join(FIGHTS, shot[1], shot[2]) : m ? path.join(FIGHTS, m[1], 'events.json') : /^\/fighters\/[a-z0-9-]+\/model\.glb$/.test(clean) ? path.join(ROOT, clean) : clean.startsWith('/lib/') ? path.join(ROOT, 'node_modules', clean.slice(4)) : path.join(ROOT, 'public', clean === '/' ? 'index.html' : clean);
    const data = await readFile(file); res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/json', 'cache-control': 'no-cache' }); res.end(data);
  } catch (e) { if (!res.headersSent) json(res, ['ENOENT', 'EISDIR'].includes(e.code) ? 404 : 500, { error: e.message }); }
}).listen(PORT, '127.0.0.1', () => console.log(`Arena ready at http://localhost:${PORT}`));

// Shuts itself down after an hour with nobody watching
setInterval(() => { if (!S?.live && !clients.size && Date.now() - lastUse > 3600e3) process.exit(0); }, 60e3);
process.on('exit', () => rmSync(SOCK, { force: true }));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { stopSeries(); for (const i of [0, 1]) tell(i, { stop: true, bye: 'Arena closed' }); setTimeout(() => process.exit(0), 200); });
