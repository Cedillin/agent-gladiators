// What a hostile work could try. macOS only, like the sandbox
import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { mkdtempSync, writeFileSync, existsSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runCheck } from '../judge.mjs';
import { HOME_DIR } from '../private.mjs';
const skip = process.platform !== 'darwin' && 'needs the macOS sandbox';
async function inside(code) {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'work-'))), script = path.join(dir, 'check.mjs');
  writeFileSync(script, `import fs from 'node:fs'; import os from 'node:os'; import net from 'node:net'; import { execFileSync } from 'node:child_process';\nconst tries = async (f) => { try { await f(); return true; } catch { return false; } };\nconst note = await (async () => { ${code} })(); console.log(JSON.stringify({ ok: true, note: String(note) }));`);
  try { return (await runCheck(script, dir, 20000)).note; } finally { rmSync(dir, { recursive: true }); }
}
test('a check can use its copy, its temporary folder and child processes', { skip }, async () => assert.equal(await inside(`fs.writeFileSync('a.txt', 'x'); fs.writeFileSync(os.tmpdir() + '/b', 'x'); return execFileSync(process.execPath, ['-p', '1+1']).toString().trim();`), '2'));
test('it cannot write anywhere else', { skip }, async () => {
  const outside = path.join(realpathSync(tmpdir()), `escape-${process.pid}`), own = path.join(HOME_DIR, `escape-${process.pid}`);
  assert.equal(await inside(`return [await tries(() => fs.writeFileSync(${JSON.stringify(outside)}, 'x')), await tries(() => fs.writeFileSync(${JSON.stringify(own)}, 'x'))];`), 'false,false');
  assert.ok(!existsSync(outside) && !existsSync(own));
});
test('it cannot reach the network or a local socket', { skip }, async () => {
  const sock = path.join(HOME_DIR, `test-${process.pid}.sock`), s = net.createServer((c) => c.destroy()); await new Promise((r) => s.listen(sock, r)); const t = net.createServer((c) => c.destroy()); await new Promise((r) => t.listen(0, '127.0.0.1', r));
  const go = (o) => `await tries(() => new Promise((ok, bad) => net.connect(${JSON.stringify(o)}).on('connect', ok).on('error', bad)))`;
  try { assert.equal(await inside(`return [${go({ path: sock })}, ${go({ port: t.address().port, host: '127.0.0.1' })}];`), 'false,false'); } finally { s.close(); t.close(); }
});
test('it cannot ask other apps to act', { skip }, async () => assert.equal(await inside(`return [await tries(() => execFileSync('/usr/bin/open', ['-Ra', 'Finder'], { stdio: 'ignore' })), await tries(() => execFileSync('/usr/bin/osascript', ['-e', '1'], { stdio: 'ignore' })), await tries(() => execFileSync('/bin/launchctl', ['list'], { stdio: 'ignore' }))];`), 'false,false,false'));
test('it cannot swap its own copy for a link', { skip }, async () => assert.equal(await inside(`const d = process.cwd(); return [await tries(() => fs.renameSync(d, os.tmpdir() + '/moved')), await tries(() => fs.rmdirSync(d)), fs.lstatSync(d).isDirectory()];`), 'false,false,true'));
test('leftovers that resist deletion do not crash the arena', { skip }, async () => assert.equal(await inside(`fs.mkdirSync(os.tmpdir() + '/x'); fs.writeFileSync(os.tmpdir() + '/x/y', ''); fs.chmodSync(os.tmpdir() + '/x', 0); return 'alive';`), 'alive'));
