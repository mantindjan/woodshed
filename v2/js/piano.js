// Woodshed v2 — the Piano tab (docs/v2.md "The Piano tab"; boss, 2026-12-31):
// a keyboard to play, 2 3 or 4 octaves, on the app's recorded grand. A key
// rings as long as it's held, dying away as a string does; let go, the damper
// falls. It is named as on ⚙ Your sax: the key he reads as C sounds his C, as
// a digital piano's "transpose" does, to the nearest octave.
//
// Its own audio output, apart from audio.js's: that one's buffers are big
// ('balanced', it crackled otherwise under the trio), which a finger on a key
// feels as lag. A few samples and nothing else can take the smallest.
//
// `key`: the MIDI number of a key as he READS it; `midi`: concert.

import { NOTES, pc } from './music.js';
import { HORNS, horn } from './drone.js';
import { loadPiano, pianoSample } from './audio.js';

export const OCTAVES = [2, 3, 4];
const OCT_KEY = 'woodshed.v2.pianoOctaves';
const FROM = { 2: 48, 3: 48, 4: 36 };              // the lowest key, a C; one more C closes the top
const BLACK = [1, 3, 6, 8, 10];
const isBlack = key => BLACK.includes(key % 12);

// Written → concert by the shorter way: the samples reach two octaves either side.
export const shiftOf = id => { const up = pc(HORNS[id].offset); return up > 6 ? up - 12 : up; };

// --- One note, on any context (the tests render it offline).
const LEVEL = 1.05, RING = 4, RING_S = 2;          // the tail lifted by RING_S, as the app's held chords: as recorded, a middle C is 21 dB down in a second, nothing left on a phone
const FADE_S = 2;                                  // the clip stops at some 6 s with the string still sounding: faded before it does
const LEAST_S = 0.09;                              // a quick tap still speaks
// A damper stops a thin string at once, a thick one less so.
const damperS = midi => 0.15 - 0.09 * Math.min(1, Math.max(0, (midi - 36) / 60));
export function strikeKey(ctx, to, midi, t) {
  const { buf, rate } = pianoSample(midi), end = t + buf.duration / rate;
  const src = ctx.createBufferSource(), g = ctx.createGain(), damper = ctx.createGain(), p = ctx.createStereoPanner();
  src.buffer = buf;
  src.playbackRate.value = rate;
  p.pan.value = Math.min(0.4, Math.max(-0.4, (midi - 66) / 75));      // low on the left, as he sits at it
  src.connect(g); g.connect(damper); damper.connect(p); p.connect(to);
  g.gain.setValueAtTime(LEVEL, t);
  g.gain.exponentialRampToValueAtTime(LEVEL * RING, t + RING_S);
  g.gain.setTargetAtTime(0, end - FADE_S, FADE_S / 5);
  src.start(t);
  return { release(at) {                           // a gain of its own: the other's curve isn't cut into
    const off = Math.max(at, t + LEAST_S), s = damperS(midi);
    damper.gain.setTargetAtTime(0, off, s);
    src.stop(off + 8 * s);
  } };
}

// Where the notes go: a limiter, for many fingers at once (audio.js's settings).
export function pianoOutput(ctx) {
  const out = ctx.createGain(), lim = ctx.createDynamicsCompressor();
  out.gain.value = 0.85;
  lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.005; lim.release.value = 0.12;
  out.connect(lim);
  lim.connect(ctx.destination);
  return out;
}

let ctx = null, out = null, sleeping = null;
function wake() {
  clearTimeout(sleeping);
  if (!ctx) { ctx = new AudioContext({ latencyHint: 'interactive' }); out = pianoOutput(ctx); }
  if (ctx.state !== 'running') ctx.resume();
}

// --- The keyboard.
export function mountPiano({ keys, octaves, words }) {
  let count = 2, ready = false, open = false;
  try { count = OCTAVES.find(n => n === Number(localStorage.getItem(OCT_KEY))) ?? 2; } catch { /* private mode: 2 */ }
  const fingers = new Map();                       // pointerId → {el, voice}: el null while it's off the keys

  function draw() {
    const from = FROM[count], all = [...Array(12 * count + 1).keys()].map(i => from + i), whites = all.filter(k => !isBlack(k));
    keys.style.setProperty('--n', whites.length);
    keys.innerHTML = whites.map(k => `<div class="w" data-key="${k}">${k % 12 ? '' : '<span>C</span>'}</div>`).join('') +
      all.filter(isBlack).map(k => `<div class="b" data-key="${k}" style="left:${100 * whites.filter(w => w < k).length / whites.length}%"></div>`).join('');
    octaves.innerHTML = OCTAVES.map(n => `<button type="button" data-n="${n}" class="${n === count ? 'on' : ''}" aria-pressed="${n === count}">${n}</button>`).join('');
  }
  function say(text = '') {
    const { name } = HORNS[horn()], c = NOTES[pc(shiftOf(horn()))];
    words.textContent = text || (c === 'C' ? name : `${name}: C sounds ${c}`);
  }

  const lit = el => el.classList.toggle('down', [...fingers.values()].some(f => f.el === el));
  function press(finger, el) {
    finger.el = el;
    if (!el) return;
    lit(el);
    if (!ready) return;
    wake();
    finger.voice = strikeKey(ctx, out, Number(el.dataset.key) + shiftOf(horn()), ctx.currentTime);
  }
  function lift(finger) {
    const { el, voice } = finger;
    finger.el = finger.voice = null;
    if (el) lit(el);
    voice?.release(ctx.currentTime);
  }
  function liftAll() { for (const f of fingers.values()) lift(f); fingers.clear(); }

  const keyAt = e => { const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-key]'); return el && keys.contains(el) ? el : null; };
  // A finger that slides plays the keys it crosses; one that only rolls over an
  // edge (SLACK px) stays on its own.
  const SLACK = 5;
  const still = (el, e) => { const r = el.getBoundingClientRect(); return e.clientX > r.left - SLACK && e.clientX < r.right + SLACK && e.clientY > r.top - SLACK && e.clientY < r.bottom + SLACK; };
  keys.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button) return;
    e.preventDefault();
    try { keys.setPointerCapture(e.pointerId); } catch { /* the finger's gone already */ }
    const finger = { el: null, voice: null };
    fingers.set(e.pointerId, finger);
    press(finger, keyAt(e));
  });
  keys.addEventListener('pointermove', e => {
    const finger = fingers.get(e.pointerId);
    if (!finger || (finger.el && still(finger.el, e))) return;
    const el = keyAt(e);
    if (el === finger.el) return;
    lift(finger);
    press(finger, el);
  });
  for (const gone of ['pointerup', 'pointercancel', 'lostpointercapture']) keys.addEventListener(gone, e => {
    const finger = fingers.get(e.pointerId);
    if (finger) { lift(finger); fingers.delete(e.pointerId); }
  });
  // A long press is a held note, not the browser's: no menu, selection or highlight.
  for (const theirs of ['contextmenu', 'touchstart']) keys.addEventListener(theirs, e => e.preventDefault(), { passive: false });
  octaves.addEventListener('click', e => {
    const n = Number(e.target.closest('[data-n]')?.dataset.n);
    if (!n || n === count) return;
    liftAll();
    count = n;
    try { localStorage.setItem(OCT_KEY, String(n)); } catch { /* not kept */ }
    draw();
  });

  // Out of sight: nothing held, and the output let go once it's died away.
  function rest() {
    liftAll();
    clearTimeout(sleeping);
    if (ctx) sleeping = setTimeout(() => ctx.suspend(), 1500);
  }
  document.addEventListener('visibilitychange', () => { if (open) { if (document.hidden) rest(); else if (ctx) wake(); } });

  return {
    open() {                                       // from a tap: the browser wants one before any sound
      open = true;
      draw();
      wake();
      say(ready ? '' : 'Getting the piano ready…');
      loadPiano().then(() => { ready = true; say(); }, () => say('The piano didn\'t load. Try again with a signal.'));
    },
    close() { if (open) { open = false; rest(); } },
  };
}
