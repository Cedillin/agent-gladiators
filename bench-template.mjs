// Public benchmark. Usage: node bench.mjs   (the judge uses different inputs)
import { isDeepStrictEqual } from 'node:util';
import { solve as original } from './original.mjs';
import { gen } from './gen.mjs';
const { solve } = await import('./solve.mjs');
const seed = Math.floor(Math.random() * 1e6);
const time = async (f) => { const ins = gen(seed), out = []; const t = performance.now(); for (const i of ins) out.push(await f(i)); return [performance.now() - t, out]; };
const [t0, a] = await time(original);
const [t1, b] = await time(solve);
console.log(isDeepStrictEqual(a, b) ? 'CORRECT' : 'WRONG: the result does not match the original');
console.log(`original ${t0.toFixed(1)} ms | yours ${t1.toFixed(2)} ms | x${(t0 / t1).toFixed(1)}`);
