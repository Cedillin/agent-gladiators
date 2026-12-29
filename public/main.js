import { Arena } from './arena.js';
import { Gladiator } from './gladiator.js';
import * as snd from './sound.js';
const $ = (s) => document.querySelector(s), body = document.body;
// Who is in the arena: the pair of a replay (?replay=id), a pair to look at (?fighters=a,b) or the current one
const ask = new URLSearchParams(location.search), { now, roster } = await (await fetch('/api/fighters')).json();
const recorded = async (id) => (await (await fetch(`/api/fights/${id}`)).json())[0].fighters?.map((f) => f.key);
const wanted = ask.get('fighters')?.split(',') || (ask.get('replay') && (await recorded(ask.get('replay')).catch(() => null))) || now;
const FIGHTERS = [0, 1].map((i) => roster[wanted[i]] || roster[now[i]]), NAMES = FIGHTERS.map((f) => f.name);
const samePair = (l) => !l || l.every((f, i) => !roster[f.key] || f.key === FIGHTERS[i].key); // a fighter that left the roster is played by whoever is here
FIGHTERS.forEach((f, i) => { document.documentElement.style.setProperty(i ? '--b' : '--a', f.color); $(`.side.${i ? 'b' : 'a'} .name`).replaceChildren(...[['b', f.name], ['i', f.effort || '']].map(([t, x]) => { const e = document.createElement(t); e.textContent = x; return e; })); $(i ? '#logB' : '#logA').setAttribute('aria-label', `${f.name}'s actions`); });
$('#setup h1').textContent = NAMES.map((n) => n.replace(/ [\d.]+$/, '')).join(' vs ');
const arena = new Arena($('#scene'), await Promise.all(FIGHTERS.map(Gladiator.load))); window.arena = arena;
const sides = [$('.side.a'), $('.side.b')], logs = [$('#logA'), $('#logB')], bubs = [$('#bubA'), $('#bubB')];
const VERB = { think: 'Thinks', read: 'Reads', edit: 'Edits', run: 'Runs', say: 'Says', error: 'Error' };
const fmt = (x) => '×' + (x >= 100 ? Math.round(x) : x.toFixed(x < 10 ? 2 : 1).replace(/\.?0+$/, ''));
const clockTxt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const val = (x, jury) => (jury ? x.toFixed(1) : fmt(x));
let seriesId = null, st = null, chain = Promise.resolve(), gen = 0, replaying = false, lastEnd = null;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const screen = (s) => (body.dataset.screen = s);

function banner(t, ms = 1400, sub) { const b = $('#banner'); b.replaceChildren(t); if (sub) { const e = document.createElement('small'); e.textContent = sub; b.append(e); } b.classList.add('on'); clearTimeout(banner.t); banner.t = setTimeout(() => b.classList.remove('on'), ms); }
function float(p, text, bad) {
  const q = arena.project(p), e = document.createElement('span'); e.textContent = text; if (bad) e.className = 'bad'; $('#floats').append(e);
  e.animate([{ transform: `translate(${q.x}px,${q.y}px) translate(-50%,-50%) scale(.4)`, opacity: 0 }, { transform: `translate(${q.x}px,${q.y - 40}px) translate(-50%,-50%) scale(1.15)`, opacity: 1, offset: 0.15 }, { transform: `translate(${q.x}px,${q.y - 60}px) translate(-50%,-50%) scale(1)`, opacity: 1, offset: 0.6 }, { transform: `translate(${q.x}px,${q.y - 130}px) translate(-50%,-50%) scale(1)`, opacity: 0 }], { duration: 1700, easing: 'ease-out' }).onfinish = () => e.remove();
}
function log(i, verb, text, cls = '') { const li = document.createElement('li'), sp = document.createElement('span'), b = document.createElement('b'); b.textContent = verb; sp.append(b, text); li.append(sp); li.className = cls; if (logs[i].lastChild?.textContent === li.textContent) return; logs[i].append(li); while (logs[i].children.length > 6) logs[i].firstChild.remove(); }
function setHp(hp) { hp.forEach((h, i) => sides[i].querySelectorAll('.bar u,.bar s').forEach((e) => (e.style.transform = `scaleX(${Math.max(0, h) / 100})`))); }
function setX(i, x) { const e = sides[i].querySelector('.x'), s = document.createElement('small'); if (st?.jury) { e.replaceChildren(x ? val(x, true) : ''); return; } s.textContent = x > 1 ? st?.word || 'faster' : ''; e.replaceChildren(fmt(x), s); }
// Says in one sentence what caused each blow
function call(i, title, detail, ms = 5000) { const c = $('#call'), b = document.createElement('b'), d = document.createElement('span'); b.textContent = title; d.textContent = detail; c.replaceChildren(b, d); c.style.setProperty('--c', i ? 'var(--b)' : 'var(--a)'); c.classList.add('on'); clearTimeout(call.t); call.t = setTimeout(() => c.classList.remove('on'), ms); }

function reset(e) {
  gen++; chain = Promise.resolve();
  st = { ...e, best: e.jury ? [0, 0] : [1, 1], hits: [0, 0], miss: [0, 0], over: false, clock0: null };
  logs.forEach((l) => l.replaceChildren()); bubs.forEach((b) => (b.textContent = '')); setHp([100, 100]); setX(0, st.best[0]); setX(1, st.best[1]);
  $('#clock').textContent = '0:00'; $('#goalText').textContent = e.jury ? 'Best work wins' : e.goal ? `First to ×${e.goal}` : 'Fastest wins';
  pips(e.wins || [0, 0]); arena.reset('fight'); screen('fight');
}
function pips(wins) { const n = Math.ceil((st.bestOf || 1) / 2); sides.forEach((s, i) => { const p = s.querySelector('.pips'); p.replaceChildren(...(n < 2 ? [] : Array.from({ length: n }, (_, k) => { const e = document.createElement('i'); if (k < wins[i]) e.className = 'on'; return e; }))); p.title = `${wins[i]} rounds won`; }); }

function apply(e, instant = false) {
  if (e.type === 'series') { if (!samePair(e.fighters)) { location.href = replaying ? `/?replay=${e.id}` : '/'; return; } seriesId = e.id; $('#idle').textContent = 'Opening both terminals…'; return; }
  if (e.type === 'abort' && !st) { $('#idle').textContent = e.text; return; }
  if (e.type === 'prepare') { reset(e); if (!instant) banner(e.bestOf > 1 ? `Round ${e.round}` : e.title, 60000, e.bestOf > 1 ? e.title : e.jury ? 'Best work wins' : 'Measuring the starting point'); return; }
  if (!st) return;
  const i = e.who, mine = gen;
  if (['hit', 'block', 'miss'].includes(e.type)) bubs[i].textContent = 'Thinking…';
  const queue = (fn) => { chain = chain.then(() => (mine === gen ? fn() : null)).catch(console.error); };
  switch (e.type) {
    case 'start': st.clock0 = performance.now() - (instant ? Date.now() - e.at : 0); st.startT = e.t; st.base = e.base; banner('Fight!'); if (!instant) { snd.horn(); snd.roar(0.35, 3); } break;
    case 'act':
      arena.g[i].state = { think: 'guard', say: 'guard', error: 'tired' }[e.kind] || e.kind;
      bubs[i].textContent = e.kind === 'think' ? 'Thinking…' : e.kind === 'say' ? e.text : `${VERB[e.kind]}: ${e.text}`;
      if (!(e.kind === 'think' && e.text === 'Thinking')) log(i, VERB[e.kind], e.text); if (e.kind === 'run' && !instant) snd.drum(); break;
    case 'charge': bubs[i].textContent = 'Judge measuring…'; break;
    case 'hit': {
      st.hits[i]++; st.best = e.best; const land = () => { setHp(e.hp); st.hp = e.hp; setX(i, e.x); log(i, 'Hit', `${fmt(e.x)} ${st.word || 'faster'}${st.base ? `: ${st.base} → ${e.note}` : ` (${e.note})`}`, 'hit'); };
      if (instant) { land(); break; }
      const ko = st.goal && e.x >= st.goal;
      queue(async () => {
        // The more damage, the longer the combo: health drops blow by blow
        const from = st.hp || [100, 100], n = Math.min(3, Math.max(1, Math.ceil((from[1 - i] - e.hp[1 - i]) / 20)));
        call(i, `${NAMES[i]} hits: its new version is ${fmt(e.x)} ${st.word || 'faster'}`, st.base ? `Original ${st.base}, now ${e.note}` : e.note);
        for (let k = 1; k <= n && mine === gen; k++) {
          snd.whoosh(); const last = k === n, p = await arena.strike(i, 'hit', last && (ko || n > 2)); if (mine !== gen) return;
          setHp(from.map((h, j) => h + (e.hp[j] - h) * (k / n))); snd.clang(i ? 1.25 : 0.9); snd.thud(); snd.roar(last ? 0.45 : 0.2, last ? 3 : 1);
          if (last) { st.hp = e.hp; land(); float(p, fmt(e.x)); }
          if (last && ko) arena.kill(1 - i); else await arena.pause(last ? 1.5 : 0.75);
        }
      }); break; }
    case 'block': if (instant) break; queue(async () => { call(i, `Blocked: ${NAMES[i]}'s new version is no better`, `${fmt(e.x)}, its best is ${fmt(st.best[i])}`); const p = await arena.strike(i, 'block'); snd.clang(1.5); float(p, 'Blocked', true); log(i, 'Blocked', `${fmt(e.x)}, not a new best`); await arena.pause(1.1); }); break;
    case 'miss': st.miss[i]++; if (instant) break; queue(async () => { call(i, `${NAMES[i]} misses: its new version does not count`, e.text); const p = await arena.strike(i, 'miss'); snd.thud(); float(p, 'Miss', true); log(i, 'Miss', e.text); await arena.pause(1.1); }); break;
    case 'judging': queue(() => { bubs.forEach((b) => (b.textContent = '')); arena.g.forEach((g) => (g.state = 'guard')); banner('The jury compares both', 1e6, 'It does not know who made what'); }); break;
    case 'exchange': queue(async () => { $('#goalText').textContent = `Exchange ${e.n}`; banner(`Exchange ${e.n}`, 3200, 'Each has now seen the other\'s work'); snd.horn(); await wait(1500); }); break;
    case 'lead': st.best = e.best; queue(async () => { [0, 1].forEach((k) => setX(k, e.best[k])); if (instant || e.who === null) return; $('#call').classList.remove('on'); banner(e.better ? `${NAMES[e.who]} leads` : 'Nobody improved it', 3000, e.better ? `Best version so far, ${e.best[e.who].toFixed(1)} out of 10` : `${NAMES[e.who]}'s version still stands`); await wait(3000); }); break;
    case 'vote': queue(() => banner('The jury compares both', 1e6, `${e.n} of ${e.of} votes in`)); break;
    case 'verdict': {
      const land = () => { setHp(e.hp); st.hp = e.hp; [0, 1].forEach((k) => log(k, e.name, e.scores[k].toFixed(1), e.who === k ? 'hit' : '')); };
      if (instant) { land(); break; }
      queue(async () => {
        const two = e.scores.slice(0, 2); $('#banner').classList.remove('on'); const s = `${Math.max(...two).toFixed(1)} to ${Math.min(...two).toFixed(1)}`;
        call(e.who ?? 0, e.who === null ? `${e.name}: even, ${s}` : `${e.name}: ${NAMES[e.who]} is better, ${s}`, e.reason, 9000);
        if (e.who === null) { land(); return arena.pause(4); }
        const big = Math.abs(e.scores[0] - e.scores[1]) >= 1.5; snd.whoosh(); const p = await arena.strike(e.who, 'hit', big); if (mine !== gen) return;
        snd.clang(e.who ? 1.25 : 0.9); snd.thud(); snd.roar(big ? 0.45 : 0.25, 2); land(); float(p, `+${Math.abs(e.scores[0] - e.scores[1]).toFixed(1)}`); await arena.pause(4.5);
      }); break; }
    case 'final': queue(() => { bubs.forEach((b) => (b.textContent = '')); arena.g.forEach((g) => (g.state = 'guard')); banner('Final measurement', 60000); }); break;
    case 'done': queue(() => { arena.g[i].state = 'tired'; bubs[i].textContent = 'Finished'; log(i, 'Done', 'Finished its turn'); }); break;
    case 'abort': toSetup(); $('#idle').textContent = e.text; break;
    case 'end': st.over = true; st.seconds = e.seconds; queue(() => finale(e)); break;
  }
}

async function finale(e) {
  lastEnd = e; const w = e.winner; $('#banner').classList.remove('on'); e.best.forEach((x, i) => setX(i, x));
  bubs.forEach((b) => (b.textContent = ''));
  if (w !== null) {
    if (e.reason !== 'goal') { snd.whoosh(); const p = await arena.strike(w, 'hit', true); snd.clang(); snd.thud(); snd.roar(0.7, 5); if (!st.jury) float(p, fmt(e.best[w])); arena.kill(1 - w); }
    const h = [100, 100]; h[1 - w] = 0; const cur = sides[w].querySelector('s').style.transform; setHp(h); sides[w].querySelectorAll('.bar u,.bar s').forEach((x) => (x.style.transform = cur));
    const mine = gen; await wait(2300); if (mine !== gen) return; arena.victory(w); snd.horn(); snd.roar(0.6, 7); banner(`${NAMES[w]} wins`, 2600); await wait(1500); if (mine !== gen) return;
  }
  pips(e.wins);
  const series = st.bestOf > 1, lead = e.wins[0] === e.wins[1] ? null : e.wins[0] > e.wins[1] ? 0 : 1, score = `${Math.max(...e.wins)}-${Math.min(...e.wins)}`;
  if (!e.over) { if (w === null) banner('Draw', 5000, `Series ${score}`); else banner(`${NAMES[w]} takes round ${st.round}`, 5000, lead === null ? `Level at ${score}` : `${NAMES[lead]} leads ${score}`); return; }
  if (series && lead !== null && lead !== w) arena.victory(lead);
  const champ = series ? lead : w;
  $('#rTitle').textContent = champ === null ? 'Draw' : `${NAMES[champ]} wins${series ? ` ${score}` : ''}`;
  const why = { goal: `first to ×${st.goal}, in ${clockTxt(e.seconds)}.`, time: st.jury ? `its version was the best when time ran out, ${Math.max(...e.best).toFixed(1)} to ${Math.min(...e.best).toFixed(1)}.` : 'decided by the final measurement when time ran out.', done: 'decided by the final measurement once both had finished.', settled: `nobody could improve on its version after ${e.exchanges} exchanges.`, jury: `the jury preferred its work, ${Math.max(...e.best).toFixed(1)} to ${Math.min(...e.best).toFixed(1)}.`, check: 'only its work passed the automatic check.', empty: 'the other one delivered nothing.' };
  $('#rText').textContent = (series ? `Round ${st.round}, ${st.title}: ` : `${st.title}: `) + (w === null ? (st.jury ? 'neither delivered a valid version.' : 'too close to call.') : why[e.reason]);
  const cells = (tag, l) => { const tr = document.createElement('tr'); tr.append(...l.map((v) => { const c = document.createElement(tag); c.textContent = v; return c; })); return tr; };
  $('#result thead').replaceChildren(cells('th', st.jury ? ['', ...NAMES] : ['', 'Best', 'Hits', 'Misses'])); $('#see').textContent = st.jury ? 'Compare the work' : 'View changes';
  if (st.jury) $('#rBody').replaceChildren(...(e.verdict?.rows || []).map((r) => cells('td', [r.name, ...r.scores.map((x) => x.toFixed(1))])), ...(e.verdict ? [cells('td', ['Total', ...e.best.map((x) => x.toFixed(1))])] : []));
  else $('#rBody').replaceChildren(...[0, 1].map((i) => { const tr = document.createElement('tr'); for (const v of [NAMES[i], fmt(e.best[i]), st.hits[i], st.miss[i]]) { const td = document.createElement('td'); td.textContent = v; tr.append(td); } return tr; }));
  screen('result'); loadPast();
}

function toSetup() { gen++; chain = Promise.resolve(); st = null; replaying = false; $('#banner').classList.remove('on'); arena.reset('setup'); screen('setup'); }

arena.onFrame = () => {
  if (!st || body.dataset.screen !== 'fight') return;
  if (st.clock0 && !st.over) $('#clock').textContent = clockTxt(replaying ? st.shown || 0 : (performance.now() - st.clock0) / 1000); else if (st.over) $('#clock').textContent = clockTxt(st.seconds);
  bubs.forEach((b, i) => { const p = arena.project(arena.headPos(i)); b.style.transform = `translate(${p.x}px,${p.y}px) translate(-50%,-100%)`; });
};

// replay: the same events, with long waits cut short
async function replay(id) {
  const ev = await (await fetch(`/api/fights/${id}`)).json(); replaying = true; let prev = 0, mine; toSetup(); replaying = true;
  for (const e of ev) {
    if (mine !== undefined && mine !== gen) return;
    await wait(Math.min(1600, e.t - prev)); if (mine !== undefined && mine !== gen) return;
    if (['hit', 'exchange', 'end'].includes(e.type)) await chain;
    apply(e); if (e.type === 'prepare') mine = gen; if (e.type === 'end' && !e.over) { await chain; await wait(2500); } if (st) st.shown = Math.max(0, (e.t - (st.startT ?? e.t)) / 1000); prev = e.t;
  }
}

async function loadPast() {
  const l = await (await fetch('/api/fights')).json(); $('#past').hidden = !l.length;
  $('#past ul').replaceChildren(...l.map((f) => { const li = document.createElement('li'), b = document.createElement('button'), a = document.createElement('span'), c = document.createElement('span'); b.type = 'button'; a.textContent = `${f.title}${f.fighters ? `, ${f.fighters.join(' vs ')}` : ''}`; c.textContent = f.winner === null ? 'Draw' : `${(f.fighters || NAMES)[f.winner]}, ${f.bestOf > 1 ? `${Math.max(...f.wins)}-${Math.min(...f.wins)}` : val(f.best[f.winner], f.jury)}`; b.append(a, c); b.onclick = () => { snd.initSound(); replay(f.id); }; li.append(b); return li; }));
}
const post = (u) => fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
// Browsers only allow sound after a gesture on the page
addEventListener('pointerdown', () => snd.initSound(), { once: true }); addEventListener('keydown', () => snd.initSound(), { once: true });
$('#stop').onclick = () => (replaying ? toSetup() : post('/api/stop'));
$('#again').onclick = () => { toSetup(); $('#idle').replaceChildren('Type ', kbd('/arena'), ' in Claude Code for another fight.'); };
function kbd(t) { const k = document.createElement('kbd'); k.textContent = t; return k; }
$('#sound').onclick = (e) => (e.target.textContent = snd.toggleMute() ? 'Unmute' : 'Mute');
$('#see').onclick = () => { const v = lastEnd.verdict, why = v && [...v.rows.map((r) => `${r.name}\n${NAMES[0]} ${r.scores[0].toFixed(1)}, ${NAMES[1]} ${r.scores[1].toFixed(1)}\n${r.reason}`), ...v.jury.map((s, j) => `${NAMES[j]} as judge\n${NAMES[0]} ${s[0].toFixed(1)}, ${NAMES[1]} ${s[1].toFixed(1)}`)].join('\n\n'), third = v ? why : lastEnd.original; const show = (k) => { $('#shots').replaceChildren(...(lastEnd.shots?.[k] || []).slice(-1).map((s) => { const i = document.createElement('img'); i.src = `/api/shots/${seriesId}/${s}`; i.alt = `Page made by ${NAMES[k]}`; return i; })); $('#codeDlg pre').textContent = [...lastEnd.code, third][k] || (v ? 'Nothing delivered.' : 'No improvement landed.'); [...$('#tabs').children].forEach((b, j) => b.setAttribute('aria-pressed', j === k)); }; $('#tabs').replaceChildren(...[...NAMES, ...(third ? [v ? 'Why' : 'Original'] : [])].map((n, k) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = n; b.onclick = () => show(k); return b; })); show(0); $('#codeDlg').showModal(); };
$('#closeDlg').onclick = () => $('#codeDlg').close();

const es = new EventSource('/api/events');
es.onmessage = (m) => {
  const e = JSON.parse(m.data);
  if (e.type === 'history') { if (!replaying) for (const x of e.events) apply(x, true); return; }
  if (e.type === 'series' && !replaying) toSetup();
  if (e.type === 'prepare') replaying = false; else if (replaying) return;
  apply(e);
};
loadPast();
if (ask.get('replay')) replay(ask.get('replay'));
