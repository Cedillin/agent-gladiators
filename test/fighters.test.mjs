import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkFighter } from '../scripts/check-fighters.mjs';
import { ROSTER, FIGHTERS, CLIS, pick, launch } from '../fighters.mjs';

const good = { name: 'Test 1.0', cli: 'claude', model: 'some-model', effort: 'high', color: '#112233', weapon: 'gladius', author: 'me', body: 'opus' };
function check(f, { key = 'tester', extra } = {}) {
  const base = mkdtempSync(path.join(tmpdir(), 'fighters-'));
  try {
    mkdirSync(path.join(base, 'opus')); writeFileSync(path.join(base, 'opus/model.glb'), '');
    const dir = path.join(base, key); mkdirSync(dir); writeFileSync(path.join(dir, 'fighter.json'), typeof f === 'string' ? f : JSON.stringify(f));
    for (const [n, c] of Object.entries(extra || {})) writeFileSync(path.join(dir, n), c);
    return checkFighter(dir).join('\n');
  } finally { rmSync(base, { recursive: true }); }
}

test('a complete fighter passes', () => assert.equal(check(good), ''));
test('a model id can never become a command line option', () => { assert.match(check({ ...good, model: '--dangerously-skip-permissions' }), /model/); assert.match(check({ ...good, effort: '--x' }), /effort/); });
test('unknown fields, CLIs and weapons are refused', () => { assert.match(check({ ...good, args: 'x' }), /unknown field "args"/); assert.match(check({ ...good, cli: '../server' }), /no adapter/); assert.match(check({ ...good, cli: 'shared' }), /no adapter/); assert.match(check({ ...good, weapon: 'laser' }), /weapon/); });
test('names cannot carry markup', () => assert.match(check({ ...good, name: '<img src=x>' }), /name/));
test('only the two known files are allowed', () => assert.match(check(good, { extra: { 'run.mjs': '' } }), /run\.mjs does not belong/));
test('a broken model or JSON is reported', () => { const { body, ...own } = good; assert.match(check({ ...own, modelLicense: 'CC0' }, { extra: { 'model.glb': 'nope' } }), /not a binary glTF/); assert.match(check('{'), /cannot be read/); assert.match(check(own), /add a model\.glb/); });

test('the roster picks two different known fighters', () => {
  assert.deepEqual(pick().map((f) => f.key), ['opus', 'astra']);
  assert.deepEqual(pick(['sonnet', 'astra']).map((f) => f.key), ['sonnet', 'astra']); assert.equal(FIGHTERS[0].name, 'Sonnet 5.6');
  assert.throws(() => pick(['opus', 'opus']), /two different/); assert.throws(() => pick(['opus', 'toString']), /Unknown fighter/);
  pick();
});
test('every adapter has what the arena calls', () => { for (const [n, c] of Object.entries(CLIS)) { assert.equal(typeof c.bin, 'string', n); assert.ok(Array.isArray(c.traces), n); for (const k of ['args', 'parse', 'answer', 'alive']) assert.equal(typeof c[k], 'function', `${n}.${k}`); assert.deepEqual(c.parse({}), [], n); assert.equal(c.answer({}), null, n); } });
test('fighters are launched with their own model', () => { for (const f of Object.values(ROSTER)) { const [bin, args] = launch(f); assert.ok(bin); assert.ok(args.includes(f.model)); } });
