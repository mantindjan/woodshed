// Approach (boss, 2026-12-13): land a chord tone from a half step away.
// Each chord gets one bar: the APPROACH note a quarter on the beat before
// the chord (beat 4 of the bar before — the first one in the count-in), the
// TARGET on beat 1 held as a dotted half, as on his sheet ("HS below
// approach", round the cycle). The cells runner plays it (cells.js: a LINE
// with a pickup), with Cells' learn and test: learn shows the two notes
// ahead named and at their height, round the cycle of 4ths ×4/×2/×1;
// a test is blind, a path of his pick, ×1. Learn's labels: note names or degrees.
//
// The kinds, each over the chords it suits (his list):
//   root from below — every quality
//   3rd from above  — △ and dominant   (3rd from below — minor and ø)
//   5th from below  — every quality
//   7th from below  — dominant and minor
// Judged like a cell: the right pitch classes, the target a half step from
// the approach (heights relative, any octave).

import { DEG_SEMI, QUALITY_ORDER, pc } from './music.js';
import { createRating, hitScore, THERE } from './rating.js';
import { STAGES, SOLID, runRate } from './celllib.js';

export const APPROACH_V = 1;      // the approach events' schema
export const TYPES = [
  { id: 'root-below', name: 'Root from below', deg: '1', dir: -1, qualities: QUALITY_ORDER },
  { id: '3-above', name: '3rd from above', deg: '3', dir: 1, qualities: ['maj7', '7'] },
  { id: '3-below', name: '3rd from below', deg: '3', dir: -1, qualities: ['m7', 'm7b5'] },
  { id: '5-below', name: '5th from below', deg: '5', dir: -1, qualities: QUALITY_ORDER },
  { id: '7-below', name: '7th from below', deg: '7', dir: -1, qualities: ['7', 'm7'] },
];
export const typeOf = id => TYPES.find(t => t.id === id) || TYPES[0];
// A quality the kind allows, or its first.
export const qualityFor = (type, q) => (type.qualities.includes(q) ? q : type.qualities[0]);

const BAR = 4;
// A note's degree over the chord, as a jazz player names it: a chord tone
// as itself (the 3 of a minor chord is "3"), else its tension or
// alteration — the approach's label when degrees are shown.
const CHROMATIC = ['1', '♭9', '9', '♯9', '3', '11', '♯11', '5', '♭13', '13', '♭7', '△7'];
export function degreeOf(quality, semis) {
  const s = pc(semis);
  const tone = ['3', '5', '7'].find(d => DEG_SEMI[quality][d] === s);
  return tone || CHROMATIC[s];
}
// The line over one chord (cells.js): the approach on the beat before it,
// the target on its beat 1 for 3 beats.
export function approachLine(type, quality) {
  const target = type.deg === '1' ? 0 : DEG_SEMI[quality][type.deg];
  return { quality, beats: BAR, notes: [
    { at: -1, semis: target + type.dir, deg: 'a', kind: 'approach', label: degreeOf(quality, target + type.dir) },
    { at: 0, semis: target, deg: type.deg, kind: 'target', dur: BAR - 1 },
  ] };
}

// Progress, as cells: a learn stage ticked by a solid round at it, a
// test path by a test at THERE (99 %) on it. For one kind × quality.
export function approachProgress(events, typeId, quality) {
  const solid = new Set(), done = new Set();
  for (const e of events) {
    if (e.game !== 'approach' || e.approach !== typeId || e.quality !== quality || !e.expected?.length) continue;
    const rate = runRate(e);
    if (e.mode === 'learn' && STAGES.includes(e.reps) && rate >= SOLID) solid.add(STAGES.indexOf(e.reps));
    else if (e.mode === 'test' && rate >= THERE) done.add(e.exercise);
  }
  return { solid, done };
}

// Stats: key × (approach, target), from TESTS (learn is the
// easier version), rated as every game (rating.js). Keys "<rootPc>|<j>",
// "all|<j>" (j 0 approach, 1 target), "level".
export function approachGrid(events, typeId, quality) {
  const rating = createRating();
  for (const e of events) {
    if (e.game !== 'approach' || e.approach !== typeId || e.quality !== quality || e.mode !== 'test' || !e.expected) continue;
    e.expected.forEach(([root, deg, , , status, off]) => {
      const hit = status === 'hit';
      const j = deg === 'a' ? 0 : 1;
      for (const k of [`${root}|${j}`, `all|${j}`, 'level']) rating.add(k, e.t, hitScore(hit), hit ? off : null);
    });
  }
  return rating;
}
