#!/usr/bin/env node
// Starts a fight and waits for the result. Usage:
//   node arena.mjs [bo1|bo3] [--fighters opus,astra] [--spec file.json] [--preset id] [--goal 10] [--minutes 3] [--hidden] [--no-open]
//   node arena.mjs stop | open | roster
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { openSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ROSTER } from './fighters.mjs';
const ROOT = path.dirname(fileURLToPath(import.meta.url)), PORT = Number(process.env.ARENA_PORT || 4646), URL_ = `http://localhost:${PORT}`;
const a = process.argv.slice(2), opt = (k) => { const i = a.indexOf(k); return i < 0 ? undefined : a[i + 1]; }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (m) => { console.error(m); process.exit(1); };
const status = async () => { let r; try { r = await fetch(`${URL_}/api/status`); } catch { return null; } const j = await r.json().catch(() => ({})); return j.app === 'arena' ? j : fail(`Port ${PORT} is taken by something else. Set ARENA_PORT.`); };
const post = (p, b = {}) => fetch(URL_ + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
if (a.includes('roster')) { for (const f of Object.values(ROSTER)) console.log(`${f.key.padEnd(12)} ${f.name}  (${f.cli}, ${f.model}${f.effort ? `, ${f.effort}` : ''})`); process.exit(0); }
if (process.platform !== 'darwin') fail('The arena only runs on macOS for now. See CONTRIBUTING.md if you want to bring it to your system.');
if (a.includes('stop')) { if (await status()) await post('/api/stop'); console.log('Stopped.'); process.exit(0); }
if (!(await status())) {
  const log = openSync(path.join(tmpdir(), `arena-${PORT}.log`), 'a'); spawn(process.execPath, [path.join(ROOT, 'server.mjs')], { detached: true, stdio: ['ignore', log, log] }).unref();
  let up = null; for (let i = 0; i < 40 && !up; i++) { await sleep(150); up = await status(); } if (!up) fail(`The arena did not start. See ${path.join(tmpdir(), `arena-${PORT}.log`)}`);
}
if (a.includes('open')) { spawn('open', [URL_]); process.exit(0); }
const spec = opt('--spec') ? JSON.parse(await readFile(opt('--spec'), 'utf8')) : {};
if (a.includes('bo3')) spec.bestOf = 3; if (a.includes('bo1')) spec.bestOf = 1;
if (opt('--preset')) spec.tasks = [{ preset: opt('--preset') }]; if (opt('--goal')) spec.goal = Number(opt('--goal')); if (opt('--minutes')) spec.minutes = Number(opt('--minutes'));
if (opt('--fighters')) spec.fighters = opt('--fighters').split(',').map((x) => x.trim());
if (a.includes('--hidden')) spec.terminals = 'hidden'; if (a.includes('--no-open')) spec.open = false;
const r = await post('/api/fight', spec), j = await r.json(); if (!r.ok) fail(j.error);
console.log(`Fight on at ${URL_}`);
let s; do { await sleep(1000); s = await status(); } while (s?.live);
if (!s) fail('The arena closed before the fight ended.');
if (s.error) fail(s.error); if (s.stopped) fail('Fight stopped.');
console.log(JSON.stringify({ winner: s.winner, wins: s.wins, bestOf: s.bestOf, rounds: s.results }, null, 2));
