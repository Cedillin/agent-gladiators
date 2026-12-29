// All sound is synthesised: there are no audio files.
let ac, out, crowd, muted = false;
export function initSound() {
  if (ac) return ac.resume();
  ac = new AudioContext();
  out = ac.createGain(); out.gain.value = muted ? 0 : 0.7; out.connect(ac.destination);
  const n = noise(4), f = ac.createBiquadFilter();
  n.loop = true; f.type = 'bandpass'; f.frequency.value = 650; f.Q.value = 0.6;
  crowd = ac.createGain(); crowd.gain.value = 0.035;
  n.connect(f).connect(crowd).connect(out); n.start();
}
export function toggleMute() { muted = !muted; if (out) out.gain.value = muted ? 0 : 0.7; return muted; }
function noise(s) {
  const b = ac.createBuffer(1, ac.sampleRate * s, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const n = ac.createBufferSource(); n.buffer = b; return n;
}
function tone(freq, dur, vol, type = 'sine', to = freq) {
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out); o.start(); o.stop(t + dur);
}
export function roar(v = 0.3, dur = 2) {
  if (!ac) return; const t = ac.currentTime;
  crowd.gain.cancelScheduledValues(t); crowd.gain.setValueAtTime(crowd.gain.value, t);
  crowd.gain.linearRampToValueAtTime(v, t + 0.15); crowd.gain.exponentialRampToValueAtTime(0.035, t + dur);
}
export function clang(p = 1, v = 1) { if (!ac) return; for (const f of [523, 1187, 1871, 2793, 3977]) tone(f * p * (0.98 + Math.random() * 0.04), 0.5 + Math.random() * 0.5, 0.09 * v, 'triangle'); }
export function thud() { if (!ac) return; tone(130, 0.35, 0.8, 'sine', 38); }
export function drum() { if (!ac) return; tone(95, 0.5, 0.7, 'sine', 48); }
export function horn() { if (!ac) return; [[196, 0], [294, 260], [392, 520]].forEach(([f, d]) => setTimeout(() => { tone(f, 0.8, 0.12, 'sawtooth'); tone(f * 1.005, 0.8, 0.1, 'square'); }, d)); }
export function whoosh(v = 1) {
  if (!ac) return; const n = noise(0.3), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  f.type = 'bandpass'; f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(3000, t + 0.2);
  g.gain.setValueAtTime(0.25 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.28); n.connect(f).connect(g).connect(out); n.start();
}
