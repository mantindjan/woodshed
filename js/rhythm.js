// Rhythm (boss, 2026-12-10): time alone, any note. "Checking the accuracy
// of whether you play on beats and off beats … to practise good licks."
//
// One bar of 4/4 on screen, split into 8ths (1 & 2 & 3 & 4 &) or 16ths
// (1 e & a 2 e & a …); a playhead sweeps it in time and loops, nothing
// stops. The click is on every beat (accent on 1); a bass note can sound
// on each beat — per beat one of the 12 notes, or none (picked under the
// grid, WRITTEN names like everything on screen; played concert).
//   Free    — every note lands as a mark where it was played: on a slot
//             (within the window) or off the grid. Stop gives the read.
//             Slots tapped on are a guide only (lit, logged, not judged).
//   Pattern — the slots tapped on are the targets: a note on one is a
//             HIT, a target with nothing is a MISS, anything else (an
//             untapped slot, off the grid, a second note on a hit target)
//             is EXTRA. A tally runs; Stop gives the read.
// Pitch is never judged (boss: any note counts — only the timing).
//
// Feel: straight, or swing for 8ths (the "&" late, audio.js swingAt by
// tempo — the same curve the band swings with). 16ths are straight.
//
// Window: ±100 ms (the boss's "on the beat", 2026-09-25), narrowed to 40 %
// of the closest two slots so neighbouring windows never overlap (fast
// 16ths, swing's short "&"-to-beat gap).
//
// Times: note-ons are judged `latency` ms earlier than they arrived (⚙,
// latency.js), as in the lane games; every sound is scheduled to be HEARD
// on its beat (audioTimeAt). The horn's double sends and in-between notes
// (docs/data.md) arrive within GLITCH_MS of a real note: ignored for
// judging, kept raw.
//
// Events: one per bar, written once the bar's last window has closed
// (game 'rhythm', docs/rhythm.md). A bar cut short by Pause or Stop is
// dropped — half a bar says little.

import { initAudio, click, bassNote, renderHits, playLine, audioTimeAt, stopAll, swingAt } from './audio.js';
import { addEvent, requestPersistence } from './events.js';

const SCHEMA_VERSION = 1;
const BEATS = 4;               // 4/4
const MAX_WINDOW_MS = 100;     // "on the beat" (boss, 2026-09-25)
const WINDOW_SHARE = 0.4;      // of the closest two slots' gap, so windows never overlap
const GLITCH_MS = 60;          // a note-on this soon after the last one is the horn's double send / in-between note
const AHEAD_MS = 250;          // clicks and bass queued this far ahead (as free.js)
const COUNT_IN_LEAD_MS = 300;  // from Start/resume to the first count-in click
const BASS_LOW = 36;           // bass notes sit in C2–B2 (concert MIDI 36–47): audible on a phone speaker
const BASS_LEN = 0.85;         // of a beat
const MARK_LIFE = 1.25;        // bars a played mark stays on screen, fading
const HEAR_BARS = 3;           // Hear it plays the pattern this many times (boss: "3 times by default", 2026-12-11)
const HEAR_MIDI = 79;          // concert G5 on the Rhodes: a NOTE, high above the bass and click — not a drum,
                               // which got mixed up with a beat (boss, 2026-12-11; the first cut was a snare)
const HEAR_LEN = 0.9;          // of a slot: each note short enough to keep the rhythm crisp

const $ = sel => document.querySelector(sel);

// --- The grid (pure, exported for the UI and tests) ---

// Slot labels across the bar.
export function slotLabels(grid) {
  const sub = grid === 16 ? ['', 'e', '&', 'a'] : ['', '&'];
  const out = [];
  for (let b = 1; b <= BEATS; b++) sub.forEach(x => out.push(x || String(b)));
  return out;
}
export const perBeat = grid => grid / 4;
// Where a slot sits in its beat: 'beat', 'e', '&', 'a'.
export const posName = (grid, i) => (grid === 16 ? ['beat', 'e', '&', 'a'][i % 4] : i % 2 ? '&' : 'beat');
// "& of 2", "beat 3", "a of 4" — for the read.
export function slotName(grid, i) {
  const b = Math.floor(i / perBeat(grid)) + 1;
  const p = posName(grid, i);
  return p === 'beat' ? `beat ${b}` : `${p} of ${b}`;
}

// Each slot's time from the start of the bar (ms). Swing (8ths only): the
// "&" at `swing` of the beat instead of half.
export function slotTimes(grid, beatMs, swing = 0.5) {
  const per = perBeat(grid);
  const out = [];
  for (let b = 0; b < BEATS; b++) {
    for (let q = 0; q < per; q++) {
      const frac = grid === 8 && q === 1 ? swing : q / per;
      out.push((b + frac) * beatMs);
    }
  }
  return out;
}

// The judging window: ±100 ms, or less where slots are close.
export function windowMs(times, barMs) {
  let gap = Infinity;
  times.forEach((t, i) => { gap = Math.min(gap, (i + 1 < times.length ? times[i + 1] : barMs + times[0]) - t); });
  return Math.min(MAX_WINDOW_MS, gap * WINDOW_SHARE);
}

// The nearest slot to `rel` ms after bar 0's start: {bar, i, off}.
export function nearestSlot(rel, times, barMs) {
  const b0 = Math.floor(rel / barMs);
  let best = null;
  for (let bar = b0 - 1; bar <= b0 + 1; bar++) {
    times.forEach((t, i) => {
      const off = rel - (bar * barMs + t);
      if (!best || Math.abs(off) < Math.abs(best.off)) best = { bar, i, off };
    });
  }
  return best;
}

// What a note on a slot is. Free: 'on' (on a slot) or 'off' (off the
// grid). Pattern: 'hit' (a target not yet hit), else 'extra'.
export function judgeNote({ mode, targets, hits, window }, i, off) {
  if (Math.abs(off) > window) return mode === 'pattern' ? 'extra' : 'off';
  if (mode !== 'pattern') return 'on';
  return targets.includes(i) && !hits.has(i) ? 'hit' : 'extra';
}

// The read of a set of bars (this session's, or events from the log —
// the same shape): {mode, grid, played: [[slot, off, kind]], expected:
// [[slot, status, off]] (pattern)}. Returns figures and lines of text.
const mean = xs => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const pct = (a, b) => (b ? Math.round((100 * a) / b) : null);
const lean = m => (m === null ? '' : m > 15 ? `${Math.round(m)} ms late — dragging` : m < -15 ? `${Math.round(-m)} ms early — rushing` : 'right on it');
const signed = m => (m === null ? '' : `${m >= 0 ? '+' : '−'}${Math.abs(Math.round(m))} ms`);
export function readBars(bars) {
  if (!bars.length) return null;
  const { mode, grid } = bars[bars.length - 1];
  const same = bars.filter(b => b.mode === mode && b.grid === grid);
  const played = same.flatMap(b => b.played);
  const byPos = {};
  const pos = i => posName(grid, i);
  if (mode === 'pattern') {
    const expected = same.flatMap(b => b.expected);
    const hits = expected.filter(x => x[1] === 'hit');
    const extras = played.filter(x => x[2] === 'extra').length;
    for (const [i, status, off] of expected) {
      const p = byPos[pos(i)] ??= { n: 0, hit: 0, offs: [] };
      p.n++;
      if (status === 'hit') { p.hit++; p.offs.push(off); }
    }
    // The targets missed most, by name.
    const missed = {};
    for (const [i, status] of expected) if (status === 'miss') missed[i] = (missed[i] || 0) + 1;
    const worst = Object.entries(missed).sort((a, b) => b[1] - a[1]).slice(0, 2)
      .map(([i, n]) => `${slotName(grid, Number(i))} ×${n}`);
    return {
      mode, grid, bars: same.length, targets: expected.length, hits: hits.length, extras,
      mean: mean(hits.map(x => x[2])),
      positions: Object.entries(byPos).map(([name, p]) => ({ name, n: p.n, rate: pct(p.hit, p.n), mean: mean(p.offs) })),
      worst,
    };
  }
  const on = played.filter(x => x[2] === 'on');
  for (const [i, off, kind] of played) {
    if (kind !== 'on') continue;
    const p = byPos[pos(i)] ??= { n: 0, offs: [] };
    p.n++; p.offs.push(off);
  }
  return {
    mode, grid, bars: same.length, notes: played.length, onGrid: pct(on.length, played.length),
    mean: mean(on.map(x => x[1])),
    positions: Object.entries(byPos).map(([name, p]) => ({ name, n: p.n, mean: mean(p.offs) })),
  };
}

// The read as HTML lines (the stage after Stop, and Stats).
export function readHTML(r) {
  if (!r) return '';
  const posText = p => `<b>${p.name}</b> ${p.rate !== undefined ? `${p.rate}%` : `×${p.n}`}${p.mean !== null && p.n ? ` ${signed(p.mean)}` : ''}`;
  const order = ['beat', 'e', '&', 'a'];
  const positions = [...r.positions].sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name)).map(posText).join(' · ');
  if (r.mode === 'pattern') {
    return `<div class="big">${r.hits} / ${r.targets} hit</div>` +
      `<div>${r.bars} bar${r.bars === 1 ? '' : 's'} · ${r.extras} extra · ${lean(r.mean)}</div>` +
      `<div class="pos">${positions}</div>` +
      (r.worst.length ? `<div class="pos">missed most: ${r.worst.join(' · ')}</div>` : '');
  }
  return `<div class="big">${r.notes} notes · ${r.onGrid}% on the grid</div>` +
    `<div>${r.bars} bar${r.bars === 1 ? '' : 's'} · ${lean(r.mean)}</div>` +
    `<div class="pos">${positions}</div>`;
}

// --- The session ---
let s = null;
let raf = 0;
let wakeLock = null;

export const rhythmRunning = () => s !== null;
export const rhythmPaused = () => !!s?.paused;

// opts: {mode 'free'|'pattern', grid 8|16, feel 'straight'|'swing',
// targets [slot], bass [written pc | null] ×4, bpm, calib, latency}.
// onEnd(read | null) on Stop.
export function startRhythm(opts, onEnd) {
  initAudio();
  requestPersistence();
  navigator.wakeLock?.request('screen').then(l => { wakeLock = l; }).catch(() => {});
  s = { ...opts, onEnd, session: Date.now().toString(36), bars: [], recs: new Map(), marks: [], paused: null, lastAt: -Infinity };
  startClock(performance.now() + COUNT_IN_LEAD_MS);
  raf = requestAnimationFrame(frame);
}

// A bar of count-in clicks from t, then bar 0. Called on start, resume
// and restart (each starts the count-in afresh, at the tempo set then).
function startClock(countStart) {
  s.beat = 60000 / s.bpm;
  s.barMs = s.beat * BEATS;
  s.swing = s.grid === 8 && s.feel === 'swing' ? swingAt(s.bpm) : 0.5;
  s.times = slotTimes(s.grid, s.beat, s.swing);
  s.window = windowMs(s.times, s.barMs);
  s.countStart = countStart;
  s.t0 = countStart + BEATS * s.beat;       // bar 0 starts after the count-in
  s.nextBeat = 0;                           // beats from the count-in's first click
  s.recs = new Map();
}

// The record of bar `n` (from bar 0 of this clock), made when first needed.
function rec(n) {
  if (!s.recs.has(n)) s.recs.set(n, { n, start: s.t0 + n * s.barMs, wall: Date.now() + Math.round(s.t0 + n * s.barMs - performance.now()),
                                       played: [], notes: [], hits: new Map(), missed: new Set() });
  return s.recs.get(n);
}

export function rhythmNote(midi) {
  if (!s || s.paused) return;
  const arrived = performance.now();
  const t = arrived - s.latency;
  const rel = t - s.t0;
  if (rel < -s.window) return;              // the count-in: listen first
  const { bar, i, off } = nearestSlot(rel, s.times, s.barMs);
  if (bar < 0) return;
  const r = rec(bar);
  r.notes.push([midi, Math.round(arrived - r.start)]);   // raw, as received
  if (arrived - s.lastAt < GLITCH_MS) return;
  s.lastAt = arrived;
  const kind = judgeNote({ mode: s.mode, targets: s.targets, hits: r.hits, window: s.window }, i, off);
  if (kind === 'hit') r.hits.set(i, Math.round(off));
  r.played.push([i, Math.round(off), kind]);
  s.marks.push({ i, off, kind, at: arrived });
  if (kind === 'hit') flashSlot(i, 'hit');
  info();
}

// Each frame: queue clicks and bass, mark targets whose window closed
// empty, log the bars that are done, draw.
function frame() {
  if (!s) return;
  if (!s.paused) {
    const now = performance.now();
    while (s.countStart + s.nextBeat * s.beat < now + AHEAD_MS) {
      const g = s.nextBeat++;
      const tb = s.countStart + g * s.beat;
      if (tb < now - 20) continue;          // a frame came late: skip, don't pile up
      click(audioTimeAt(tb), g % BEATS === 0);
      const pcW = g >= BEATS ? s.bass[g % BEATS] : null;   // no bass in the count-in
      if (pcW !== null && pcW !== undefined && s.calib !== null) {
        bassNote(BASS_LOW + ((pcW + s.calib) % 12), audioTimeAt(tb), (s.beat * BASS_LEN) / 1000);
      }
    }
    const t = now - s.latency;
    const cur = Math.floor((t - s.t0) / s.barMs);
    if (cur >= 0) rec(cur);
    for (const r of s.recs.values()) {
      if (s.mode === 'pattern') {
        for (const i of s.targets) {
          if (!r.hits.has(i) && !r.missed.has(i) && t > r.start + s.times[i] + s.window) { r.missed.add(i); flashSlot(i, 'miss'); }
        }
      }
      if (t > r.start + s.barMs + s.window) closeBar(r);
    }
    draw(now);
  }
  raf = requestAnimationFrame(frame);
}

// A bar is done: log it, keep it for the read.
function closeBar(r) {
  s.recs.delete(r.n);
  const bar = {
    mode: s.mode, grid: s.grid,
    played: r.played,
    ...(s.mode === 'pattern' ? { expected: [...s.targets].sort((a, b) => a - b)
      .map(i => (r.hits.has(i) ? [i, 'hit', r.hits.get(i)] : [i, 'miss', null])) } : {}),
  };
  s.bars.push(bar);
  addEvent({
    v: SCHEMA_VERSION,
    t: r.wall,
    round: s.session,
    game: 'rhythm',
    ...bar,
    targets: [...s.targets].sort((a, b) => a - b),   // Pattern's targets; Free's guide (not judged)
    feel: s.feel,
    swing: s.swing,                         // where the "&" fell, as a share of the beat (0.5 = straight)
    bpm: s.bpm,
    bassWritten: s.bass,                    // per beat: written pc or null
    latency: s.latency,
    calib: s.calib,
    window: Math.round(s.window),
    // played: [slot, ms off it (latency taken off), kind] for each note judged;
    // notes: every note-on [raw MIDI, ms after the bar's start], as received.
    notes: r.notes,
  });
  info();
}

// Pause: everything stops; resume or ↻ counts in afresh (the tempo may
// have changed meanwhile). The bar under way is dropped.
export function pauseRhythm() {
  if (!s || s.paused) return;
  stopAll();
  s.paused = { at: performance.now() };
  message('<b>Paused</b> — ▶ or ↻ counts in again; the tempo can change now');
  document.dispatchEvent(new Event('woodshed:pause'));
}
export function resumeRhythm() {
  if (!s?.paused) return;
  s.paused = null;
  s.marks = [];
  message('');
  startClock(performance.now() + COUNT_IN_LEAD_MS);
  document.dispatchEvent(new Event('woodshed:pause'));
}
export function restartRhythm() {
  if (!s) return;
  stopAll();
  s.paused = null;
  s.marks = [];
  message('');
  startClock(performance.now() + COUNT_IN_LEAD_MS);
}
export function setRhythmBpm(v) {
  if (!s?.paused) return;
  s.bpm = v;
  info();
}

export function stopRhythm() {
  if (!s) return;
  // Bars already played through are logged; the one under way is dropped.
  const t = performance.now() - s.latency;
  if (!s.paused) for (const r of [...s.recs.values()]) if (t > r.start + s.barMs) closeBar(r);
  cancelAnimationFrame(raf);
  stopAll();
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  const { onEnd, bars } = s;
  s = null;
  clearStage();
  onEnd(readBars(bars));
}

// --- Stage ---
// The grid cells (#rhyGrid, drawn by rhythm-ui) light as the playhead
// passes; marks for the notes played sit on the lane under them.
const cells = () => document.querySelectorAll('#rhyGrid [data-slot]');
function flashSlot(i, cls) {
  const el = cells()[i];
  if (!el) return;
  el.classList.remove('hit', 'miss');
  void el.offsetWidth;
  el.classList.add(cls);
}

// x (% of the bar's width) of time `p` ms into the bar: slot centres are
// evenly spaced (the labels); between them the playhead moves in time —
// with swing it hurries to the "&" and lingers after it.
function xAt(p, times = s.times, barMs = s.barMs) {
  const n = times.length;
  const ends = [...times, barMs];
  for (let j = 0; j < n; j++) {
    if (p < ends[j + 1]) return ((j + 0.5 + (p - ends[j]) / (ends[j + 1] - ends[j])) / n) * 100;
  }
  return 100;
}
const KIND_COLOR = { hit: '#ffe2a8', on: '#ffe2a8', extra: '#d65a5a', off: '#e8933a' };

function draw(now) {
  const n = s.times.length;
  const head = $('#rhyHead');
  const counting = now < s.t0;
  const p = (((now - s.t0) % s.barMs) + s.barMs) % s.barMs;
  head.style.left = `${xAt(p)}%`;
  // The slot under the playhead.
  const at = s.times.findIndex((t, j) => p >= t && p < (j + 1 < n ? s.times[j + 1] : s.barMs));
  cells().forEach((el, j) => el.classList.toggle('now', j === at));
  $('#rhyTitle').textContent = counting ? `count-in · ${Math.min(BEATS, Math.floor((now - s.countStart) / s.beat) + 1)}` : '';
  // Marks: at their slot, shifted by how far off it they were.
  const lane = $('#rhyMarks');
  const life = s.barMs * MARK_LIFE;
  s.marks = s.marks.filter(m => now - m.at < life);
  lane.innerHTML = s.marks.map(m => {
    const x = ((m.i + 0.5 + m.off / (s.barMs / n)) / n) * 100;
    return `<i style="left:${x.toFixed(2)}%;background:${KIND_COLOR[m.kind]};opacity:${(1 - (now - m.at) / life).toFixed(2)}"></i>`;
  }).join('');
}

// The running tally, top right.
function info() {
  const el = $('#rhyInfo');
  if (!s) { el.textContent = ''; return; }
  const r = readBars(s.bars);
  const tally = !r ? '' : r.mode === 'pattern' ? ` · ${r.hits}/${r.targets} hit · ${r.extras} extra` : ` · ${r.notes} notes · ${r.onGrid}% on grid`;
  el.textContent = `${s.bpm} bpm${tally}`;
}

function message(html) {
  const el = $('#rhyMsg');
  el.innerHTML = html;
  el.hidden = !html;
}
// --- Hear it (boss, 2026-12-11): the app plays the lit pattern ---
// A bar of count-in clicks, then the pattern HEAR_BARS times as a high
// Rhodes note (HEAR_MIDI), with the click on the beats and the bass picked,
// the feel's swing; the playhead sweeps and each lit cell flashes as it
// sounds. Nothing judged or logged. The clicks and bass are scheduled at
// once (a few bars); the notes are pre-rendered (live FM crackled on the
// phone, docs/sound.md) during the count-in. Stop cuts it.
let hear = null;
let hearRaf = 0;
export const hearing = () => hear !== null;

// opts: {grid, feel, targets, bass, bpm, calib}; onEnd() when it ends or stops.
export function hearPattern({ grid, feel, targets, bass, bpm, calib }, onEnd) {
  initAudio();
  const beat = 60000 / bpm;
  const barMs = beat * BEATS;
  const swing = grid === 8 && feel === 'swing' ? swingAt(bpm) : 0.5;
  const times = slotTimes(grid, beat, swing);
  const countStart = performance.now() + COUNT_IN_LEAD_MS;
  const t0 = countStart + barMs;
  for (let g = 0; g < BEATS * (1 + HEAR_BARS); g++) {
    const tb = countStart + g * beat;
    click(audioTimeAt(tb), g % BEATS === 0);
    const pcW = g >= BEATS ? bass[g % BEATS] : null;      // no bass in the count-in, as in a run
    if (pcW !== null && pcW !== undefined && calib !== null) {
      bassNote(BASS_LOW + ((pcW + calib) % 12), audioTimeAt(tb), (beat * BASS_LEN) / 1000);
    }
  }
  const at = [];               // seconds after bar 0's start
  for (let b = 0; b < HEAR_BARS; b++) for (const i of [...targets].sort((x, y) => x - y)) at.push((b * barMs + times[i]) / 1000);
  const run = Symbol();        // a Stop + Hear again before the render ends must not play the old one
  renderHits(HEAR_MIDI, at, (beat / perBeat(grid) / 1000) * HEAR_LEN)
    .then(buf => { if (hear?.run === run) playLine(buf, audioTimeAt(t0)); });
  hear = { run, times, barMs, beat, countStart, t0, end: t0 + HEAR_BARS * barMs, lit: new Set(targets), flashed: '', onEnd };
  hearRaf = requestAnimationFrame(hearFrame);
}

function hearFrame() {
  if (!hear) return;
  const now = performance.now();
  if (now >= hear.end) { stopHear(); return; }
  const { times, barMs, t0 } = hear;
  const counting = now < t0;
  const p = (((now - t0) % barMs) + barMs) % barMs;
  $('#rhyHead').style.left = counting ? '-10%' : `${xAt(p, times, barMs)}%`;
  $('#rhyTitle').textContent = counting
    ? `count-in · ${Math.min(BEATS, Math.floor((now - hear.countStart) / hear.beat) + 1)}`
    : `hear it · ${Math.floor((now - t0) / barMs) + 1} of ${HEAR_BARS}`;
  if (!counting) {
    const at = times.findIndex((t, j) => p >= t && p < (j + 1 < times.length ? times[j + 1] : barMs));
    cells().forEach((el, j) => el.classList.toggle('now', j === at));
    // Flash a lit cell once per bar as its note sounds.
    const key = `${Math.floor((now - t0) / barMs)}:${at}`;
    if (hear.lit.has(at) && hear.flashed !== key) { hear.flashed = key; flashSlot(at, 'hit'); }
  }
  hearRaf = requestAnimationFrame(hearFrame);
}

export function stopHear() {
  if (!hear) return;
  cancelAnimationFrame(hearRaf);
  stopAll();
  const { onEnd } = hear;
  hear = null;
  clearStage();
  onEnd();
}

function clearStage() {
  $('#rhyHead').style.left = '-10%';
  $('#rhyMarks').innerHTML = '';
  $('#rhyTitle').textContent = '';
  $('#rhyInfo').textContent = '';
  cells().forEach(el => el.classList.remove('now', 'hit', 'miss'));
}
