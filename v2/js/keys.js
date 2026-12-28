// The keys of an exercise (boss, 2026-12-21): all 12 to learn a scale, or a
// few — the ones a tune needs, or a new scale learnt a few keys at a time.
// One exercise, one history: the keys are a setting (like the key path),
// never a copy of the exercise per key. As v1's custom keys (scalelevels.js
// keysLabel, lanes-ui.js #customKeys: 12 toggles, chromatic), taken.
//
// `keys` on an item, a library setting or a verdict: written roots (0 = C),
// sorted, 1–11 of them; absent (null) = all 12. Every verdict logged
// before 2026-12-21 has none: it was all 12. A verdict with keys counts for
// those keys only. The exercise itself is passed at a tempo once all 12
// keys are, however many days and verdicts that took (boss, 2026-12-21:
// "see the 12 keys … which one have passed at the tempo I'm at … and when").
//
// Where a key STANDS: its passes, less the ones a later "not yet" took back
// — the latest verdict wins: not yet at 80 takes back a pass at 80 or
// faster, never a slower one. A not-yet over several keys doesn't say which
// one failed, so it only takes back passes given over at least those keys
// (a round of 12, not E♭ passed on its own).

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

// The standing passes per key, built up verdict by verdict, oldest first.
export const newTally = () => ALL_KEYS.map(() => []);
export function addToTally(tally, e) {
  const within = p => (allKeys(e) ? allKeys(p) : e.keys.every(k => covers(p, k)));
  for (const k of ALL_KEYS) {
    if (!covers(e, k)) continue;
    if (e.result === 'pass') tally[k].push(e);
    else tally[k] = tally[k].filter(p => (p.bpm || 0) < (e.bpm || 0) || !within(p));
  }
}
// Per key (0–11), its best standing pass (highest tempo, then latest), or null.
export const bestOfTally = tally => tally.map(passes =>
  passes.reduce((best, e) => (!best || (e.bpm || 0) >= (best.bpm || 0) ? e : best), null));
export function bestByKey(verdicts) {
  const tally = newTally();
  for (const e of [...verdicts].sort((a, b) => a.t - b.t)) addToTally(tally, e);
  return bestOfTally(tally);
}
// The tempo each key is worked at (boss, 2026-12-28: "C is at 100, then the
// tempo should move to 100 automatically"), null where it never had one.
// Where he left it (`left`: {key: {bpm, t}}, this device), or what the
// journal says: its best standing pass, or a later "not yet" on that key
// alone (he was trying that tempo). A verdict since he left it only ever
// raises it: a round of all 12 at 70 doesn't bring C down from 100.
export const workingTempos = (verdicts, best, left = {}) => ALL_KEYS.map(k => {
  const tried = verdicts.filter(e => e.result === 'not' && sameKeys(e.keys, [k])).reduce((a, b) => (a && a.t > b.t ? a : b), null);
  const graded = tried && tried.t > (best[k]?.t || 0) ? tried : best[k], own = left[k];
  if (!own) return graded?.bpm || null;
  return graded && graded.t > own.t ? Math.max(graded.bpm || 0, own.bpm) : own.bpm;
});
// The exercise as a whole, from its keys' best passes: the tempo all 12
// stand at and when the last of them got there; null if one never passed.
export const levelOf = best => (best.every(Boolean)
  ? { bpm: Math.min(...best.map(e => e.bpm || 0)) || null, t: Math.max(...best.map(e => e.t)) } : null);
// The keys among `keys` not passed yet at `bpm`.
export const keysLeft = (best, keys, bpm) => (normKeys(keys) || ALL_KEYS).filter(k => !best[k] || (best[k].bpm || 0) < (bpm || 0));

// The 12 keys as a strip (chromatic, as the picker): each its best pass's
// tempo (✓ when it had none), dim where none. `goal` lights the ones there.
export function keyStripHTML(verdicts, goal = null) {
  return `<div class="keystrip">${bestByKey(verdicts).map((e, k) =>
    `<span class="${e ? `pass${goal && e.bpm >= goal ? ' there' : ''}` : ''}" data-key="${k}"><b>${NOTES[k]}</b><i>${e ? (e.bpm || '✓') : '·'}</i></span>`).join('')}</div>`;
}
