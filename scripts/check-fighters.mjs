#!/usr/bin/env node
// Checks every fighter folder. The arena runs it on start and CI on each pull request: npm run check
// It only reads files: nothing from a fighter folder is ever executed here.
import { readdirSync, readFileSync, existsSync, lstatSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const MAX = 8e6, WEAPONS = ['gladius', 'trident'], KEYS = ['name', 'cli', 'model', 'effort', 'color', 'weapon', 'body', 'author', 'modelLicense'];
// The bones the animations drive. Higgsfield and Meshy auto-rig use these names.
const BONES = ['Hips', 'Spine02', 'Spine01', 'Spine', 'Head', ...['Left', 'Right'].flatMap((s) => ['Arm', 'ForeArm', 'Hand', 'Hand_End', 'UpLeg', 'Leg', 'Foot', 'ToeBase'].map((b) => s + b))];

export function checkModel(file) {
  const b = readFileSync(file), errors = [];
  if (b.length > MAX) errors.push(`model.glb is ${(b.length / 1e6).toFixed(1)} MB, the limit is ${MAX / 1e6} MB`);
  let j; try { if (b.toString('latin1', 0, 4) !== 'glTF' || b.readUInt32LE(4) !== 2) throw 0; j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')); } catch { return [...errors, 'model.glb is not a binary glTF 2.0 file']; }
  if (j.skins?.length !== 1) return [...errors, `model.glb needs exactly one skeleton, it has ${j.skins?.length || 0}`];
  const names = new Set(j.skins[0].joints.map((i) => j.nodes[i]?.name)), missing = BONES.filter((n) => !names.has(n));
  if (missing.length) errors.push(`model.glb lacks the bones ${missing.join(', ')}`);
  if ([...(j.images || []), ...(j.buffers || [])].some((x) => x.uri)) errors.push('model.glb must contain its textures and data, not link to them');
  if (j.extensionsRequired?.length) errors.push(`model.glb needs extensions the arena does not load: ${j.extensionsRequired.join(', ')}`);
  return errors;
}

export function checkFighter(dir) {
  const key = path.basename(dir), errors = [], bad = (m) => errors.push(m);
  if (!/^[a-z0-9][a-z0-9-]{0,30}$/.test(key)) bad('the folder name must use lowercase letters, numbers and hyphens');
  for (const n of readdirSync(dir)) { if (n === '.DS_Store') continue; if (!['fighter.json', 'model.glb'].includes(n) || !lstatSync(path.join(dir, n)).isFile()) bad(`${n} does not belong here: only fighter.json and model.glb`); }
  let f; try { f = JSON.parse(readFileSync(path.join(dir, 'fighter.json'), 'utf8')); } catch (e) { return [...errors, `fighter.json cannot be read (${e.message})`]; }
  if (!f || typeof f !== 'object' || Array.isArray(f)) return [...errors, 'fighter.json must be an object'];
  for (const [k, v] of Object.entries(f)) { if (!KEYS.includes(k)) bad(`unknown field "${k}"`); else if (typeof v !== 'string') bad(`"${k}" must be text`); }
  const text = (k) => (typeof f[k] === 'string' ? f[k] : '');
  if (!/^[\p{L}\p{N}][\p{L}\p{N} .\-]{0,23}$/u.test(text('name'))) bad('"name" needs 1 to 24 letters, numbers, spaces, dots or hyphens');
  if (!/^[a-z0-9-]+$/.test(text('cli')) || !existsSync(path.join(ROOT, 'clis', `${text('cli')}.mjs`)) || text('cli') === 'shared') bad(`there is no adapter clis/${text('cli')}.mjs`);
  // Both go to a command line: they can never start with a dash
  if (!/^[A-Za-z0-9][\w.:\/-]{0,99}$/.test(text('model'))) bad('"model" is not a valid model id');
  if ('effort' in f && !/^[a-z]{1,12}$/.test(text('effort'))) bad('"effort" must be one lowercase word');
  if (!/^#[0-9a-f]{6}$/i.test(text('color'))) bad('"color" must look like #e8703a');
  if (!WEAPONS.includes(text('weapon'))) bad(`"weapon" must be one of: ${WEAPONS.join(', ')}`);
  if (!text('author').trim()) bad('"author" is missing');
  const glb = path.join(dir, 'model.glb'), own = existsSync(glb);
  if (own && 'body' in f) bad('use either model.glb or "body", not both');
  if (own) { if (!text('modelLicense').trim()) bad('"modelLicense" is missing: say where the model comes from and its licence'); errors.push(...checkModel(glb)); }
  else if (!/^[a-z0-9-]+$/.test(text('body')) || !existsSync(path.join(path.dirname(dir), text('body'), 'model.glb'))) bad('add a model.glb, or set "body" to a fighter that has one');
  return errors;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const base = path.join(ROOT, 'fighters'); let failed = 0;
  for (const d of readdirSync(base, { withFileTypes: true })) {
    if (d.name === '.DS_Store') continue;
    const errors = d.isDirectory() ? checkFighter(path.join(base, d.name)) : ['only folders belong in fighters/'];
    console.log(`${errors.length ? 'FAIL' : 'ok  '} ${d.name}`); for (const e of errors) console.log(`     - ${e}`); failed += errors.length ? 1 : 0;
  }
  if (failed) { console.error(`\n${failed} fighter(s) need fixing. See CONTRIBUTING.md.`); process.exit(1); }
}
