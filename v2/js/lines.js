// The notes of a scale or arpeggio exercise in one key, as played: for ▶
// Listen (boss, 2026-12-21: "hear an example of the broken thirds, the
// fourths, the arpeggios … across the range of a standard horn"), and the
// horn later.
//
// Every pattern goes CORNER TO CORNER, as v1's (scalelevels.js PATTERNS,
// as of 2166337, taken): from the start — the lowest root with room for the
// pattern (v1's scales.js suggestStart) — UP to the top of the horn, then
// DOWN to its bottom. Positions are indices into the scale's notes within
// the horn (written low B♭–high F♯, music.js SAX_RANGE); `i` the start,
// `n` how many. linear, thirds and arpeggio mastery are v1's; the rest are
// built the same way:
//   groups of 3 / 4   123 234 345 … then down 876 765 …
//   in 4ths           1 4 · 2 5 … then down 8 5 · 7 4 …
//   triplets          the scale's triads in triplets, 135 246 … then 864 753 …
//   7th arpeggios     each degree's seventh chord (boss, 2026-12-21: "1 3 5 7,
//                     2 4 6 …"): ascending = each one up, 1357 2461 3572 …
//                     and on the way down too (… 2461 1357), as v1's thirds
//                     keep their direction; descending = each one down from
//                     its 7th, 7531 1642 … — 7-note scales only.
//   root position     an arpeggio's chord tones, linear
//   inversion sequence up / down (boss, 2026-12-21 — rising groups up and
//                     falling ones down was "the same thing as the arpeggio
//                     mastery"): from each chord tone in turn, an inversion
//                     there and back — up 1357 531 · 3571 753 · 5713 175 …,
//                     down 1753 571 · 7531 357 …; each keeps its shape both
//                     ways, as v1's thirds do
// `perBeat`: notes a click — 16ths, four (boss, 2026-12-21: "it should be
// 4 notes per beat … it's 16ths that we do the scales in"; v1 played two),
// triplets for the pattern named so.

import { SCALES, SAX_RANGE, HORN_MIDDLE } from './music.js';
import { SCALE_MENU, patternFits } from './library.js';

const run = (from, to, step) => {
  const out = [];
  for (let j = from; step > 0 ? j <= to : j >= to; j += step) out.push(j);
  return out;
};
// A group from each start: `shape` = offsets from it ([0, 2] a third up).
const groups = (starts, shape) => starts.flatMap(j => shape.map(o => j + o));

const INV_UP = [0, 1, 2, 3, 2, 1, 0];      // 1 3 5 7 5 3 1
const INV_DOWN = [0, -1, -2, -3, -2, -1, 0]; // 1 7 5 3 5 7 1

const PATTERNS = {
  // v1's, as they were.
  linear: (i, n) => (i + 1 < n ? [...run(i, n - 1, 1), ...run(n - 2, 0, -1)] : []),
  thirdsUp: (i, n) => (i + 2 < n ? [...groups(run(i, n - 3, 1), [0, 2]), ...groups(run(n - 4, 0, -1), [0, 2])] : []),
  thirdsDown: (i, n) => (i >= 2 && i < n ? [...groups(run(i, n - 1, 1), [0, -2]), ...groups(run(n - 2, 2, -1), [0, -2])] : []),
  // New, the same way: the way up starts each group a step higher, the way
  // down a step lower, from just under the top group.
  groups3: (i, n) => (i + 2 < n ? [...groups(run(i, n - 3, 1), [0, 1, 2]), ...groups(run(n - 2, 2, -1), [0, -1, -2])] : []),
  groups4: (i, n) => (i + 3 < n ? [...groups(run(i, n - 4, 1), [0, 1, 2, 3]), ...groups(run(n - 2, 3, -1), [0, -1, -2, -3])] : []),
  fourths: (i, n) => (i + 3 < n ? [...groups(run(i, n - 4, 1), [0, 3]), ...groups(run(n - 2, 3, -1), [0, -3])] : []),
  triplets: (i, n) => (i + 4 < n ? [...groups(run(i, n - 5, 1), [0, 2, 4]), ...groups(run(n - 2, 4, -1), [0, -2, -4])] : []),
  sevenUp: (i, n) => (i + 6 < n ? [...groups(run(i, n - 7, 1), [0, 2, 4, 6]), ...groups(run(n - 8, 0, -1), [0, 2, 4, 6])] : []),
  sevenDown: (i, n) => (i + 6 < n ? [...groups(run(i, n - 7, 1), [6, 4, 2, 0]), ...groups(run(n - 8, 0, -1), [6, 4, 2, 0])] : []),
  // Arpeggios, over the chord tones (4 an octave).
  root: (i, n) => (i + 1 < n ? [...run(i, n - 1, 1), ...run(n - 2, 0, -1)] : []),
  inversions: (i, n) => (i + 3 < n ? [...groups(run(i, n - 4, 1), INV_UP), ...groups(run(n - 5, 0, -1), INV_UP)] : []),
  inversionsDown: (i, n) => (i >= 3 && i < n ? [...groups(run(i, n - 1, 1), INV_DOWN), ...groups(run(n - 2, 3, -1), INV_DOWN)] : []),
  // v1's Arpeggio mastery: up through the four inversions, then down from
  // the highest root at or below high D, then back up to the nearest root;
  // groups that run off the horn dropped.
  mastery: (i, n, notes) => {
    if (i + 3 >= n) return [];
    const out = [];
    for (let g = 0; g < 4 && i + g + 3 < n; g++) for (let k = 0; k < 4; k++) out.push(i + g + k);
    let top = i + 4;
    for (let j = i + 4; j < n; j += 4) if (notes[j] <= HORN_MIDDLE.high) top = j;
    for (let g = 0; g < 4; g++) {
      if (top - g >= n || top - g - 3 < 0) continue;
      for (let k = 0; k < 4; k++) out.push(top - g - k);
    }
    if (out[out.length - 1] !== top - 4) out.push(top - 4);
    return out;
  },
};
const PER_BEAT = { triplets: 3 };
const MIN_RUN = 4;                 // the start has at least this many notes ahead (v1)

// The semitones of what's played over: a scale exercise's scale, an
// arpeggio exercise's chord tones.
const stepsOf = ex => (ex.set === 'scales' ? SCALE_MENU[ex.scale].steps : SCALES[`arp-${ex.quality}`].steps);

// Exercise `ex`'s pattern, and its notes on the horn in written key `key`,
// low to high; null if it has none (not a scale or an arpeggio).
function onTheHorn(ex, key) {
  if (!ex || (ex.set !== 'scales' && ex.set !== 'arpeggios')) return null;
  const pattern = PATTERNS[ex.pattern];
  if (!pattern || (ex.set === 'scales' && !patternFits(ex.scale, ex.pattern))) return null;
  const steps = stepsOf(ex);
  const notes = [];
  for (let w = SAX_RANGE.low; w <= SAX_RANGE.high; w++) if (steps.includes((((w - key) % 12) + 12) % 12)) notes.push(w);
  return { pattern, notes };
}

// The line of exercise `ex` (exerciseOf) in written key `key` (pc):
// {notes (written MIDI), perBeat}, or null if it has none (not a scale or
// an arpeggio, or no room on the horn).
export function lineOf(ex, key) {
  const { pattern, notes } = onTheHorn(ex, key) || {};
  if (!pattern) return null;
  const isRoot = w => (((w - key) % 12) + 12) % 12 === 0;
  const i = notes.findIndex((w, j) => isRoot(w) && pattern(j, notes.length, notes).length >= MIN_RUN);
  if (i < 0) return null;
  return { notes: pattern(i, notes.length, notes).map(j => notes[j]), perBeat: PER_BEAT[ex.pattern] || 4 };
}

// The same pattern as a round, for the read of what he played (read.js):
// {notes (written MIDI; the last leads to the first), starts (where a part of
// it begins)}. He plays it over and over and starts where he likes, so it
// covers the whole horn: from the bottom note, not the lowest root. Arpeggio
// mastery hangs on its roots: its way up from every one of them and its way
// down to the root below, each a part he can go to from any other.
export function cycleOf(ex, key) {
  const { pattern, notes } = onTheHorn(ex, key) || {};
  if (!pattern) return null;
  if (ex.pattern === 'mastery') {
    const parts = notes.flatMap((w, j) => {
      if ((((w - key) % 12) + 12) % 12) return [];
      const groups = dir => [0, 1, 2, 3].filter(g => notes[j + dir * (g + 3)] !== undefined).flatMap(g => [0, 1, 2, 3].map(k => j + dir * (g + k)));
      const down = groups(-1);
      return [groups(1), down.length === 16 && notes[j - 4] !== undefined ? [...down, j - 4] : down].filter(p => p.length);
    });
    const starts = new Set();
    let at = 0;
    for (const p of parts) { starts.add(at); at += p.length; }
    return { notes: parts.flat().map(j => notes[j]), starts };
  }
  const first = notes.findIndex((w, j) => pattern(j, notes.length, notes).length);
  if (first < 0) return null;
  const round = pattern(first, notes.length, notes).map(j => notes[j]);
  // The way down ends as the way up begins: once, not twice.
  let twice = 0;
  for (let k = 1; k <= 8 && 2 * k < round.length; k++) if (round.slice(-k).every((n, j) => n === round[j])) twice = k;
  return { notes: twice ? round.slice(0, -twice) : round, starts: new Set([0]) };
}
