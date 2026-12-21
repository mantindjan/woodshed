// Taken from v1 (public/js/celllib.js, as of 2166337) on 2026-12-21: only
// the part v2 uses — a cell's degrees and their heights, its name, and the
// key paths. v1's library storage (`woodshed.cells`) and its stats stay in
// v1. v1 is a museum — v2 copies from it and never imports or edits it
// (CLAUDE.md "V2 is V2").
//
// A CELL is 4 notes over one chord: each note a degree of the chord plus an
// OCTAVE relative to the root, because height matters — "5 3 1 5" from the
// low 5 and from the high 5 are two different cells. Semitones above the
// root = the degree's semitones (by quality) + 12 × octave.

import { DEG_SEMI, QUALITY_NAME, degreeLabel } from './music.js';

// Degrees a cell can use: the scale steps over the chord, and the
// alterations a chart asks for. 2 4 6 take the 9 11 13 of the quality
// (so 6 on ø is ♭6, as its 13), 3 5 7 the quality's own.
export const CELL_DEGREES = ['1', '2', '3', '4', '5', '6', '7', 'b9', '#9', '#11', 'b13'];
const AS = { 2: '9', 4: '11', 6: '13' };
function degSemi(quality, deg) {
  if (deg === '1') return 0;
  if (deg === 'b13') return 8;
  return DEG_SEMI[quality][AS[deg] || deg];
}
export const noteSemis = (quality, n) => degSemi(quality, n.deg) + 12 * n.oct;

// Every cell is 4 notes, a b c d, in any order (boss, 2026-09-27).
export const CELL_NOTES = 4;

// "5 1 3 5" — degrees as written; heights are drawn, not spelled.
export const degreesText = p => p.notes.map(n => degreeLabel(n.deg)).join(' ');
export const autoName = p => `${QUALITY_NAME[p.quality]} ${degreesText(p)}`;

// --- Key paths: which keys, in which order (written roots). Every path
// covers all 12 keys (whole steps and minor thirds as several cycles back
// to back).
const cycle = (start, step, n) => Array.from({ length: n }, (_, i) => (((start + step * i) % 12) + 12) % 12);
export const EXERCISES = {
  cycle4: { name: 'Cycle of 4ths', keys: cycle(0, 5, 12) },
  cycle5: { name: 'Cycle of 5ths', keys: cycle(0, 7, 12) },
  chromDown: { name: 'Chromatic down', keys: cycle(0, -1, 12) },
  chromUp: { name: 'Chromatic up', keys: cycle(0, 1, 12) },
  wholeDown: { name: 'Whole steps down', keys: [...cycle(0, -2, 6), ...cycle(11, -2, 6)] },
  wholeUp: { name: 'Whole steps up', keys: [...cycle(0, 2, 6), ...cycle(1, 2, 6)] },
  minor3Down: { name: 'Minor 3rds down', keys: [...cycle(0, -3, 4), ...cycle(11, -3, 4), ...cycle(10, -3, 4)] },
  // Random roots (boss, 2026-09-26): a fresh shuffle of the 12 every round
  // (exerciseKeys), never starting on the key the last round ended on.
  random: { name: 'Random keys', keys: cycle(0, 1, 12), random: true },
};
// The usual choices, in the pane's order (boss, 2026-12-13).
export const TEST_PATHS = ['cycle4', 'cycle5', 'chromUp', 'chromDown', 'wholeUp', 'wholeDown', 'minor3Down', 'random'];

// The keys of one round of a path: its fixed order, or for 'random' a
// shuffle whose first key isn't `prevLast`.
export function exerciseKeys(id, prevLast = null, rnd = Math.random) {
  const ex = EXERCISES[id];
  if (!ex.random) return ex.keys;
  const keys = [...ex.keys];
  for (let i = keys.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [keys[i], keys[j]] = [keys[j], keys[i]]; }
  if (keys[0] === prevLast) [keys[0], keys[keys.length - 1]] = [keys[keys.length - 1], keys[0]];
  return keys;
}
