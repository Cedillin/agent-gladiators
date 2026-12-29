function rng(s) { return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function gen(seed) {
  const r = rng(seed);
  return Array.from({ length: 3 }, () => ({
    points: Array.from({ length: 9000 }, () => ({ x: Math.floor(r() * 100000), y: Math.floor(r() * 100000) })),
    radius: 1500,
  }));
}
