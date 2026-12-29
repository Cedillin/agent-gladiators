function rng(s) { return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function gen(seed) {
  const r = rng(seed);
  return Array.from({ length: 2 }, () => {
    const size = 96, cells = [];
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (r() < 0.3) cells.push([x, y]);
    return { cells, size, steps: 60 };
  });
}
