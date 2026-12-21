// The keys of an exercise (boss, 2026-12-21): all 12 to learn a scale, or a
// few — the ones a tune needs, or a new scale learnt a few keys at a time.
// One exercise, one history: the keys are a setting (like the key path),
// never a copy of the exercise per key. As v1's custom keys (scalelevels.js
// keysLabel, lanes-ui.js #customKeys: 12 toggles, chromatic), taken.
//
// `keys` on an item, a library setting or a verdict: written roots (0 = C),
// sorted, 1–11 of them; absent (null) = all 12. Every verdict logged
// before 2026-12-21 has none: it was all 12. A verdict with keys counts for
// those keys only — never as a pass of the exercise at that tempo.

import { NOTES } from './music.js';

export const ALL_KEYS = [...Array(12).keys()];

// Stored keys as the canonical form: null for all 12 (or nothing usable),
// else the distinct written roots, sorted.
export function normKeys(keys) {
  if (!Array.isArray(keys)) return null;
  const k = [...new Set(keys.filter(x => Number.isInteger(x) && x >= 0 && x < 12))].sort((a, b) => a - b);
  return k.length && k.length < 12 ? k : null;
}
export const sameKeys = (a, b) => JSON.stringify(normKeys(a)) === JSON.stringify(normKeys(b));

// Short, for a button or a list's second line: "All 12", "E♭ B♭", "5 keys".
export const keysLabel = keys => {
  const k = normKeys(keys);
  return !k ? 'All 12' : k.length <= 3 ? k.map(x => NOTES[x]).join(' ') : `${k.length} keys`;
};

// A verdict played over all 12 (the exercise itself), or some.
export const allKeys = e => !normKeys(e.keys);
export const covers = (e, key) => allKeys(e) || e.keys.includes(key);

// Per key (0–11), the verdict of its best pass (highest tempo, then latest),
// from verdicts of one exercise; null where none passed.
export function bestByKey(verdicts) {
  return ALL_KEYS.map(k => verdicts.filter(e => e.result === 'pass' && covers(e, k))
    .reduce((best, e) => (!best || (e.bpm || 0) > (best.bpm || 0) || ((e.bpm || 0) === (best.bpm || 0) && e.t > best.t) ? e : best), null));
}

// The 12 keys as a strip (chromatic, as the picker): each its best pass's
// tempo (✓ when it had none), dim where none. `goal` lights the ones there.
export function keyStripHTML(verdicts, goal = null) {
  return `<div class="keystrip">${bestByKey(verdicts).map((e, k) =>
    `<span class="${e ? `pass${goal && e.bpm >= goal ? ' there' : ''}` : ''}" data-key="${k}"><b>${NOTES[k]}</b><i>${e ? (e.bpm || '✓') : '·'}</i></span>`).join('')}</div>`;
}
