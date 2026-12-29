// Isolated process (no network, no writing) that generates inputs or times a solution.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const now = process.hrtime.bigint.bind(process.hrtime), write = process.stdout.write.bind(process.stdout), J = JSON.stringify;
const [mode, file, arg] = process.argv.slice(2);
const inputs = mode === 'time' ? JSON.parse(readFileSync(arg, 'utf8')) : null;
console.log = console.error = () => {};
const mod = await import(pathToFileURL(file).href);
if (mode === 'gen') write(J(mod.gen(Number(arg))));
else {
  if (typeof mod.solve !== 'function') throw new Error('solve is not exported');
  const out = [];
  const t = now();
  for (const i of inputs) out.push(await mod.solve(i));
  const ms = Number(now() - t) / 1e6;
  write(J({ ms, out }));
}
