// The roster: one folder per fighter in fighters/, one adapter per command line tool in clis/.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as claude from './clis/claude.mjs';
import * as codex from './clis/codex.mjs';
import { checkFighter } from './scripts/check-fighters.mjs';
export { short } from './clis/shared.mjs';
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fighters');
// Adding a CLI: write clis/<name>.mjs with the same exports and list it here
export const CLIS = { claude, codex };
export const DEFAULT = ['opus', 'astra'];

export const ROSTER = Object.fromEntries(readdirSync(DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).flatMap(({ name: key }) => {
  const errors = checkFighter(path.join(DIR, key)); if (errors.length) { console.error(`Skipping fighters/${key}: ${errors.join('; ')}`); return []; }
  const f = JSON.parse(readFileSync(path.join(DIR, key, 'fighter.json'), 'utf8'));
  return [[key, { key, ...f, glb: `/fighters/${existsSync(path.join(DIR, key, 'model.glb')) ? key : f.body}/model.glb` }]];
}));

// The two in the arena. The array is kept and refilled, so everyone who imports it sees the change.
export const FIGHTERS = [];
export function pick(keys = DEFAULT) {
  if (!Array.isArray(keys) || keys.length !== 2 || keys[0] === keys[1]) throw new Error('A fight needs two different fighters');
  for (const k of keys) if (!Object.hasOwn(ROSTER, k)) throw new Error(`Unknown fighter "${k}". Use two of: ${Object.keys(ROSTER).join(', ')}`);
  FIGHTERS.splice(0, 2, ...keys.map((k) => ROSTER[k])); return FIGHTERS;
}
pick();
export const cliOf = (f) => CLIS[f.cli];
export const launch = (f, options) => [cliOf(f).bin, cliOf(f).args(f, options)];
