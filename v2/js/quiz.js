// Woodshed v2 — Degrees as a quiz (docs/v2.md "Degrees: the quiz"; boss,
// 2026-12-21): a chord and a degree, a few seconds to answer, then the real
// answer. No metronome. He plays it on his sax and checks himself against
// the answer, or taps it on the 12 notes, laid out as they sit on the horn.
// A tap is judged and timed; no tap is fine too — it's shown, not wrong.
//
// Taken from v1's drill.js (as of 2166337): the question comes in silence
// (a chord sounded first made him wait for it), never the same one twice
// running nor, in a mixed level, the same degree; the speed words. Changed: the
// answer IS shown after a miss (v1 kept it hidden: the horn was judged).
//
// This file is the round and the drawing of the notes; main.js wires it to
// the panel and the sound. Every pitch here is a WRITTEN pitch class.

import { NOTES, DEG_SEMI, degreeLabel, pc } from './music.js';
import { chordHTML } from './notation.js';

// Seconds to answer, picked on the options row; 0 = no limit.
export const ANSWER_SECS = [2, 3, 5, 10, 0];
export const DEFAULT_SECS = 5;
// How long the answer stays up, with the chord lit on the notes to look at
// (boss, 2026-12-21: "2 and 4"; v1's second was for the note alone).
const PAUSE_RIGHT_MS = 2000;            // after a right tap
const PAUSE_TOLD_MS = 4000;             // after a miss or no tap
const SPEED = [[1000, 'blazing'], [1500, 'good'], [2000, 'to improve'], [Infinity, 'slow']];   // v1's tiers

// --- The 12 notes as they sit on the sax, seen by the player: low at the
// bottom, his right on the right (never mirrored — boss: "not confusing to
// the senses"). Three blocks with air between them (boss, 2026-12-21): the
// right hand's D E F with E♭ and F♯ off to the right; the left hand's G A B
// with A♭ and B♭ off to the left; C and C♯ on top of each other above. So
// up the screen is up the chromatic scale. x, y: a square's centre, in the
// drawing's units.
const SIDE = 8.6;                       // a square's side; 11 from one to the next, 16 across blocks
const SQUARES = [
  { pc: 1, x: 0, y: 0 }, { pc: 0, x: 0, y: 11 },
  { pc: 11, x: 0, y: 27 }, { pc: 10, x: -12, y: 32.5 }, { pc: 9, x: 0, y: 38 }, { pc: 8, x: -12, y: 43.5 }, { pc: 7, x: 0, y: 49 },
  { pc: 6, x: 12, y: 59.5 }, { pc: 5, x: 0, y: 65 }, { pc: 4, x: 0, y: 76 }, { pc: 3, x: 12, y: 81.5 }, { pc: 2, x: 0, y: 87 },
];
export const saxHTML = () => '<svg viewBox="-17.5 -5.5 35 98" preserveAspectRatio="xMidYMid meet">' +
  SQUARES.map(q => `<g data-pc="${q.pc}" role="button" aria-label="${NOTES[q.pc]}"><rect x="${q.x - SIDE / 2}" y="${q.y - SIDE / 2}" width="${SIDE}" height="${SIDE}" rx="1.6"/>` +
    `<text x="${q.x}" y="${q.y}">${NOTES[q.pc]}</text></g>`).join('') + '</svg>';

// The chord's own notes, lit with the answer so he sees where they lie.
export const chordTones = ({ root, quality }) => ['1', '3', '5', '7'].map(d => pc(root + DEG_SEMI[quality][d]));

// The note a touch means: the nearest one, so a thumb needn't be exact
// (they're ~27 px on a phone on its side). Null well off them all.
export function noteAt(svg, { clientX, clientY }) {
  const m = svg.getScreenCTM();
  if (!m) return null;
  const x = (clientX - m.e) / m.a, y = (clientY - m.f) / m.d;
  const far = q => Math.hypot(q.x - x, q.y - y);
  const near = SQUARES.reduce((a, b) => (far(b) < far(a) ? b : a));
  return far(near) < 10 ? near.pc : null;
}

// --- The questions: a deck (boss, 2026-12-21: plain random "sucks"; "keep
// an array … 1 1 1 1, add the number of mistakes to each combination …
// draw with respect to that … correctly answered, remove one").
// Every question (a chord and a degree, on each root) has a weight: 1, plus
// one per miss, less one per right answer, never under 1. Dealt like cards,
// `weight` copies of each, shuffled, no card put back: the same proportions
// as his draw, but nothing comes up three times while another waits all
// evening. A miss also slips a copy back in a few questions on, and what
// was missed on other days comes early, so a level of 300 questions
// doesn't bury it. The weights come from every answer ever logged, so
// they carry over from day to day, and from one level to another.
const MAX_WEIGHT = 5;                   // a few careless taps don't fill the deck
const BACK_IN = [3, 7];                 // a miss is asked again after this many others
const EARLY = 20;                       // past misses are dealt within about this many
const between = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
const shuffled = list => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = between(0, i); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};
const cardId = (root, quality, degree) => `${root}|${quality}|${degree}`;

// `past`: the answers so far, oldest first, as logged (no tap: no news).
export function newDeck(cells, past = []) {
  const mixed = new Set(cells.map(c => c.degree)).size > 1;
  const all = cells.flatMap(c => [...Array(12).keys()].map(root =>
    ({ root, quality: c.quality, degree: c.degree, target: pc(root + DEG_SEMI[c.quality][c.degree]), id: cardId(root, c.quality, c.degree) })));
  const weights = new Map();
  const weightOf = id => weights.get(id) || 1;
  const weigh = (id, ok) => weights.set(id, Math.max(1, Math.min(MAX_WEIGHT, weightOf(id) + (ok ? -1 : 1))));
  for (const a of past) if (a.ok !== null) weigh(cardId(a.rootWritten, a.quality, a.degree), a.ok);

  const deal = () => {
    const cards = shuffled(all);
    const extra = all.flatMap(c => Array(weightOf(c.id) - 1).fill(c));
    const within = Math.max(EARLY, 2 * extra.length);
    for (const c of shuffled(extra)) cards.splice(between(0, Math.min(within, cards.length)), 0, c);
    return cards;
  };
  let cards = deal();
  return {
    weightOf: q => weightOf(q.id),
    // Never the same question twice running, nor in a mixed level the same
    // degree (v1: switching is the skill).
    next(prev) {
      const fits = c => !prev || (c.id !== prev.id && !(mixed && c.degree === prev.degree));
      if (!cards.some(fits)) cards = [...cards, ...deal()];
      return cards.splice(cards.findIndex(fits), 1)[0];
    },
    judged(q, ok) {
      const was = weightOf(q.id);
      weigh(q.id, ok);
      if (!ok) cards.splice(Math.min(between(...BACK_IN), cards.length), 0, q);
      else if (was > 1) {
        const at = cards.findIndex(c => c.id === q.id);
        if (at >= 0) cards.splice(at, 1);
      }
    },
  };
}
export const questionHTML = q => `<div class="cue-big">${chordHTML(q.root, q.quality)}</div>` +
  `<div class="cue-deg${q.degree.length > 2 ? ' long' : ''}">${degreeLabel(q.degree)}</div>`;

export const speedWord = ms => SPEED.find(([under]) => ms < under)[1];
const secsText = ms => `${(ms / 1000).toFixed(1)} s`;

// How a round went, from its answers: taps right out of taps made, their
// median time, and how many were only shown.
export function score(answers) {
  const taps = answers.filter(a => a.ok !== null);
  const times = taps.filter(a => a.ok).map(a => a.ms).sort((a, b) => a - b);
  const mid = times.length >> 1;
  return { taps: taps.length, right: times.length, shown: answers.length - taps.length,
           median: !times.length ? null : times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2 };
}
// "14/16 · 1.9 s", or "12 shown" when he answered on the horn alone.
export function scoreText(answers) {
  const s = score(answers);
  return s.taps ? `${s.right}/${s.taps}${s.median === null ? '' : ` · ${secsText(s.median)}`}` : `${s.shown} shown`;
}

// --- A round, from Start to Stop. `secs`: read at each question (he can
// change it as it runs). `changed(round)`: draw it. `wrong()`: a wrong tap,
// just now — sound it. `told(q)`: the answer is out — sound it.
// round.q the question; round.answer null while it's open, else {ok (null:
// not tapped), playedWritten, ms …}, as logged; round.told: the answer is
// up — at once, or after a wrong tap has shaken red for half a second (boss).
const WRONG_MS = 500;
export function startQuiz(deck, { secs, changed, wrong, told }) {
  const round = { q: null, answer: null, told: false, answers: [], limit: 0, paused: false };
  let timer = null, due = 0, then = null, left = 0, shownAt = 0;
  const wait = (ms, fn) => { clearTimeout(timer); then = fn; due = performance.now() + ms; timer = setTimeout(fn, ms); };

  function ask() {
    round.q = deck.next(round.q);
    round.answer = null;
    round.told = false;
    round.limit = secs();
    clearTimeout(timer);
    then = null;
    shownAt = performance.now();
    if (round.limit) wait(round.limit * 1000, () => answer(null));
    changed(round);
  }
  function answer(played) {
    const { root, quality, degree, target } = round.q;
    const ok = played === null ? null : played === target;
    round.answer = { rootWritten: root, quality, degree, targetWritten: target, playedWritten: played,
                     ms: played === null ? null : Math.round(performance.now() - shownAt), ok };
    round.answers.push(round.answer);
    if (ok !== null) deck.judged(round.q, ok);
    if (ok !== false) return tell();
    wait(WRONG_MS, tell);
    wrong();
    changed(round);
  }
  function tell() {
    round.told = true;
    wait(round.answer.ok ? PAUSE_RIGHT_MS : PAUSE_TOLD_MS, ask);
    told(round.q);
    changed(round);
  }
  Object.assign(round, {
    tap(played) { if (!round.paused && !round.answer) answer(played); },
    // The button: the answer now, or (once it's out) the next question now.
    skip() { if (round.paused) return; if (round.told) ask(); else if (round.answer) tell(); else answer(null); },
    pause() {
      round.paused = true;
      clearTimeout(timer);
      left = due - performance.now();
      shownAt -= performance.now();               // kept as the time spent so far (negative)
      changed(round);
    },
    resume() {
      round.paused = false;
      shownAt += performance.now();
      if (then) wait(left, then);
      changed(round);
    },
    stop() { clearTimeout(timer); },
  });
  ask();
  return round;
}

// The words under the question: the answer, and how he did.
export function toldHTML(answer) {
  const note = NOTES[answer.targetWritten];
  if (answer.ok) return `<b>${note} ✓</b><small>${secsText(answer.ms)} · ${speedWord(answer.ms)}</small>`;
  if (answer.ok === null) return `<b>${note}</b><small>the answer</small>`;
  return `<b>${note}</b><small>you said ${NOTES[answer.playedWritten]}</small>`;
}
