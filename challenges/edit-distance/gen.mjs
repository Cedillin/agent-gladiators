function rng(s) { return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function gen(seed) {
  const r = rng(seed);
  const word = (n) => Array.from({ length: n }, () => String.fromCharCode(97 + Math.floor(r() * 26))).join('');
  return Array.from({ length: 4 }, () => {
    const a = word(2400);
    let b = '';
    for (const c of a) { const k = r(); if (k < 0.1) continue; b += k < 0.3 ? word(1) : c; if (r() < 0.1) b += word(1); }
    return { a, b };
  });
}
