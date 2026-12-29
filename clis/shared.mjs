// One line, cut to size, and without the long runs of base64 that agents write when they embed pictures
export const short = (s, n = 160) => String(s ?? '').replace(/[A-Za-z0-9+/=]{80,}/g, '…').replace(/\s+/g, ' ').trim().slice(0, n);
// What a shell command does, as the arena shows it: edit, read or run
export const kindOfCommand = (c) => />\s*[\w.\/-]+\.\w+\b(?!.*\/dev\/null)|apply_patch|\btee\b|\bsed -i/.test(c) ? 'edit' : /\b(cat|ls|sed -n|head|tail|rg|grep|wc|pwd|git (diff|log|status|show))\b/.test(c) && !/\bnode\b|\bnpm\b|\bbun\b|\bpython/.test(c) ? 'read' : 'run';
