// Woodshed v2 — Absolute pitch, sing it (docs/v2.md "Sing it"; boss,
// 2027-01-01: "be given a note, sing it, see what I've sung, maybe with a
// little Geiger counter type of thing"). Two ways (boss, the same day, after
// the first cut only asked: "I want it to be a learning thing"):
//   LEARN  the note sounds, in his own octave; he sings it with the needle
//          moving with him; a few seconds of nothing; then he sings it again from
//          memory, and sees how close. Missed: heard and sung once more.
//   TEST   the name alone, nothing heard: from memory, then how close, the
//          note, and once more with the needle. A slide before the next.
// From memory, nothing says how close he is till he's held one note for
// COLD_MS, or he'd slide about until it did; a bar fills while he holds it.
//
// The microphone is open from Start to Pause or Stop, only looked at, never
// recorded or sent. What it hears is ignored unless it's his turn: the piano
// comes out of the same phone.
//
// Pitches: `note` is a WRITTEN pitch class; what's sung and played is CONCERT MIDI.

import { NOTES, pc } from './music.js';

// More time than the first cut's 0.8 and 0.7 s, and the middle wider than its 35
// cents, which took him up to 14 s to please: "obviously I'm not a great singer".
const COLD_MS = 1500, TUNED_MS = 1500;
const ON_NOTE = 50;                     // cents: the nearest note is the right one (the prototype's "just hit the right note")
const SHOWN_MS = 1500, AFTER_MS = 400;  // the needle alone; the real note's tail gone before he's listened to
const HEARD_S = { learn: 3, test: 2 };
const AWAY_MS = 3000, DONE_MS = 2000;
const WOBBLE = 1.2;                     // half steps a held note may move in all: a vibrato, not a slide
const GAP_MS = 150;                     // a breath this short doesn't end it

// --- What's sung in a stretch of sound: CONCERT MIDI, with its fraction, or
// null (silence, noise, speech between two notes). YIN: the shortest delay at which the
// sound falls on itself, each weighed against the delays before it. At half the rate:
// it's a voice. An octave out does no harm, octaves aren't judged.
const LOWEST = 70, HIGHEST = 1100;      // Hz
const QUIET = 0.006, CLEAR = 0.15;
export function pitchOf(buf, rate) {
  const n = buf.length >> 1, x = new Float32Array(n), R = rate / 2;
  let mean = 0, power = 0;
  for (let i = 0; i < n; i++) mean += x[i] = (buf[2 * i] + buf[2 * i + 1]) / 2;
  mean /= n;
  for (let i = 0; i < n; i++) power += (x[i] - mean) ** 2;
  if (Math.sqrt(power / n) < QUIET) return null;
  const max = Math.floor(R / LOWEST), min = Math.floor(R / HIGHEST), W = n - max - 1, c = new Float32Array(max + 2);
  let sum = 0;
  for (let lag = 1; lag <= max + 1; lag++) {
    let s = 0;
    for (let i = 0; i < W; i++) { const d = x[i] - x[i + lag]; s += d * d; }
    sum += s;
    c[lag] = sum ? s * lag / sum : 1;
  }
  let lag = min;
  while (lag <= max && c[lag] >= CLEAR) lag++;
  if (lag > max) return null;
  while (lag < max && c[lag + 1] < c[lag]) lag++;
  const [a, b, d] = [c[lag - 1], c[lag], c[lag + 1]], bend = a - 2 * b + d;
  return 69 + 12 * Math.log2(R / (lag + (bend ? (a - d) / (2 * bend) : 0)) / 440);
}
// Cents from a pitch class, whatever the octave: -600 to 600.
export const centsFrom = (midi, concertPc) => { const x = (midi - concertPc) % 12; return Math.round(100 * (x > 6 ? x - 12 : x < -6 ? x + 12 : x)); };
const median = list => [...list].sort((a, b) => a - b)[list.length >> 1];

// A note being held: `add` each look at the microphone; `ms` how long it has
// been one note, `midi` which.
export function holding() {
  let run = [], seen = 0;
  return {
    add(t, midi) {
      if (midi === null) { if (t - seen > GAP_MS) run = []; return; }
      seen = t;
      if (run.length) midi += 12 * Math.round((run.at(-1).midi - midi) / 12);      // an octave out: the same note
      run.push({ t, midi });
      while (Math.max(...run.map(r => r.midi)) - Math.min(...run.map(r => r.midi)) > WOBBLE) run.shift();
    },
    get ms() { return run.length ? run.at(-1).t - run[0].t : 0; },
    get midi() { return run.length ? median(run.map(r => r.midi)) : null; },
    clear() { run = []; },
  };
}

async function openMic() {
  // As it is: the phone's own clean-up is made for speech, and eats held notes.
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const ctx = new AudioContext(), ear = ctx.createAnalyser(), source = ctx.createMediaStreamSource(stream);
  ear.fftSize = 4096;
  const buf = new Float32Array(ear.fftSize);
  source.connect(ear);                            // and no further: he never hears himself
  return {
    look() { ear.getFloatTimeDomainData(buf); return pitchOf(buf, ctx.sampleRate); },
    close() { source.disconnect(); stream.getTracks().forEach(t => t.stop()); ctx.close(); },
  };
}

// The turns, one after another till stopped. `learn`: or a test; `set`: his
// notes, each as often; `voice`: the middle of his range, concert MIDI, or null (not
// known yet: the first he sings); `pcOf(note)`: its concert pitch class; `play(pitch class,
// near, seconds)`: the real note, where it's nearest `near`; `wipe()` → ms: the slide; `changed(view)`: another
// phase; `moved(view)`: the needle or the bar; `sung(entry)`: a try from memory, or
// one he passed on; `failed(error)`: no microphone.
// view: {phase (opening, wiping, told, live, away, cold, done), note, tried (from
// memory, this turn), cents (that try; null: none), now (cents, live; null: not singing), held (0 to 1)}
export function startSinging({ learn, set, voice, pcOf, play, wipe, changed, moved, sung, failed }) {
  const view = { phase: 'opening', note: null, tried: false, cents: null, now: null, held: 0 }, hold = holding();
  let mic = null, over = false, paused = false, timer = null, bag = [], near = null, entry = null, guided = null, since = 0, heardAt = 0, lookedAt = 0, tuned = 0;
  const go = phase => { view.phase = phase; view.now = null; view.held = tuned = 0; hold.clear(); since = lookedAt = performance.now(); changed(view); };
  const later = (ms, fn) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
  const cold = () => { clearTimeout(timer); go('cold'); };
  function turn(first) {
    if (!bag.length) bag = set.map(note => [Math.random(), note]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    view.note = bag.pop();
    begin(first);
  }
  function begin(first) {
    view.tried = false;
    view.cents = near = entry = guided = null;
    if (learn) hear(); else if (first) cold(); else clear();
  }
  function clear() { go('wiping'); later(wipe(), cold); }
  function hear() {
    const secs = learn ? HEARD_S.learn : HEARD_S.test;
    go('told');
    play(pcOf(view.note), near ?? voice, secs);
    later(secs * 1000 + AFTER_MS, () => go('live'));
  }
  function tell(midi) {
    view.tried = true;
    view.cents = midi === null ? null : centsFrom(midi, pcOf(view.note));
    near = midi;
    sung(entry = { targetWritten: view.note, sung: midi === null ? null : Math.round(midi * 100) / 100, cents: view.cents, tunedMs: guided });
    if (midi === null) return hear();
    go('told');
    if (learn && onNote(view.cents)) later(DONE_MS, () => turn(false)); else later(SHOWN_MS, hear);
  }
  function look() {
    if (!mic || (view.phase !== 'cold' && view.phase !== 'live')) return;
    const t = performance.now(), midi = mic.look(), passed = t - lookedAt;
    lookedAt = t;
    if (midi !== null) { heardAt = t; voice ??= midi; } else if (t - heardAt > 300) view.now = null;
    if (view.phase === 'cold') {
      hold.add(t, midi);
      view.held = Math.min(1, hold.ms / COLD_MS);
      return view.held < 1 ? moved(view) : tell(hold.midi);
    }
    if (midi !== null) {
      const at = centsFrom(midi, pcOf(view.note));
      view.now = view.now === null || Math.abs(at - view.now) > 300 ? at : view.now + 0.35 * (at - view.now);
      // It adds up: off the note it drains, slower than it filled; a breath costs nothing.
      tuned = Math.max(0, tuned + (Math.abs(view.now) <= ON_NOTE ? passed : -passed / 2));
    }
    view.held = Math.min(1, tuned / TUNED_MS);
    if (view.held < 1) return moved(view);
    if (learn && !entry) { guided = Math.round(t - since); go('away'); return later(AWAY_MS, cold); }
    if (!learn) entry.tunedMs = Math.round(t - since);
    go('done');
    later(DONE_MS, () => turn(false));
  }
  async function listen(then) {
    try {
      const m = await openMic();
      if (over || paused) return m.close();
      mic = m;
      then();
    } catch (e) { if (!over) failed(e); }
  }
  const ticking = setInterval(look, 40);
  changed(view);
  listen(() => turn(true));
  const shut = () => { clearTimeout(timer); mic?.close(); mic = null; };
  return {
    view,
    // Cold: he gives up on it, and hears it. Live: once more.
    hear() { if (view.phase === 'cold') tell(null); else if (view.phase === 'live') hear(); },
    next() { if (view.phase === 'live' || view.phase === 'done') turn(false); },
    pause() { paused = true; shut(); },
    // Learning, the same note from the top. A test, where he was: a note not sung yet still to sing, one told to sing again.
    resume() {
      paused = false;
      const { phase } = view;
      listen(() => (view.note === null ? turn(true) : learn ? begin() : phase === 'wiping' ? clear() : phase === 'cold' ? cold() : phase === 'done' ? turn(false) : go('live')));
    },
    stop() { over = true; clearInterval(ticking); shut(); },
  };
}

// --- The needle: half steps either side of the note, named as he reads them.
const SIDE = 3, TURN = 20;              // half steps shown each side; degrees between two
const needleAt = cents => Math.max(-SIDE - 0.4, Math.min(SIDE + 0.4, cents / 100)) * TURN;
export function dialHTML(note, cents) {
  const at = (deg, r) => [100 + r * Math.sin(deg * Math.PI / 180), 104 - r * Math.cos(deg * Math.PI / 180)].map(v => v.toFixed(1));
  const arc = (from, to, r, cls) => `<path class="${cls}" d="M${at(from, r)}A${r} ${r} 0 0 1 ${at(to, r)}"/>`, edge = needleAt(ON_NOTE);
  let svg = arc(-SIDE * TURN - 6, SIDE * TURN + 6, 76, 'rim') + arc(-edge, edge, 76, 'sweet');
  for (let k = -SIDE; k <= SIDE; k++) {
    const [x, y] = at(k * TURN, 88), [x1, y1] = at(k * TURN, 72), [x2, y2] = at(k * TURN, 80);
    svg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><text x="${x}" y="${y}"${k ? '' : ' class="it"'}>${NOTES[pc(note + k)]}</text>`;
  }
  return `<svg class="dial" viewBox="0 0 200 110" aria-hidden="true">${svg}<g class="needle${cents === null ? ' off' : ''}" style="transform:rotate(${needleAt(cents ?? 0)}deg)"><path d="M98.6 104L100 30L101.4 104z"/></g><circle cx="100" cy="104" r="4"/></svg>`;
}
export function moveDial(svg, cents, held) {
  const needle = svg.querySelector('.needle');
  needle.classList.toggle('off', cents === null);
  if (cents !== null) needle.style.transform = `rotate(${needleAt(cents)}deg)`;
  svg.style.setProperty('--held', held);           // the middle grows as it fills
}

// --- The words.
const side = cents => (cents > 0 ? 'high' : 'low');
export const onNote = cents => cents !== null && Math.abs(cents) <= ON_NOTE;
export function offBy(cents) {
  const n = Math.round(Math.abs(cents) / 100);
  if (onNote(cents)) return Math.abs(cents) <= 10 ? 'dead on' : `${Math.abs(cents)} cents ${side(cents)}`;
  return n === 6 ? '6 half steps off' : `${n === 1 ? 'a half step' : `${n} half steps`} ${side(cents)}`;
}
export function toldText(note, cents) {
  if (cents === null) return 'This is it.';
  return onNote(cents) ? `<b>✓ ${NOTES[note]}</b> ${offBy(cents)}` : `You sang <b>${NOTES[pc(note + Math.round(cents / 100))]}</b>, ${offBy(cents)}`;
}
// Where his voice sits, CONCERT MIDI: the middle of what he's sung lately; null, nothing yet.
export function voiceOf(events) {
  const sung = events.flatMap(e => (e.sung || []).map(s => s.sung)).filter(m => m !== null).slice(0, 40);
  return sung.length ? median(sung) : null;
}
// His first try of each day, the one nothing helped, newest first: "G ✓ · F♯ 2 low".
export function firstTries(events, most = 5) {
  return events.flatMap(e => (e.sung || []).filter(s => s.cold && s.cents !== null)).slice(0, most)
    .map(s => `${NOTES[s.targetWritten]} ${onNote(s.cents) ? '✓' : `${Math.round(Math.abs(s.cents) / 100)} ${side(s.cents)}`}`).join(' · ');
}
