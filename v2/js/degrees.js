// Woodshed v2 — Visualization's degrees (docs/v2.md "Visualization"; boss,
// 2026-12-24): one exercise per chord, and in it a board of its degrees, as
// the 12 keys are on a scale's (keys.js). He grades the degree he's on; what
// a scale has as a tempo is here the GAP between calls: the shorter, the
// harder.
//
// A verdict carries `degree` ('3', 'b9' …) and `gap` (seconds). Where a
// degree STANDS follows the keys' rule, the latest verdict wins: not yet at
// 2 s takes back a pass at 2 s or 1 s, never one at 4 s.

// Per degree of `degrees`, its best standing pass (the shortest gap, then
// the latest), or null.
export function bestByDegree(verdicts, degrees) {
  const inOrder = [...verdicts].sort((a, b) => a.t - b.t);
  return Object.fromEntries(degrees.map(d => {
    let passes = [];
    for (const e of inOrder) {
      if (e.degree !== d) continue;
      if (e.result === 'pass') passes.push(e); else passes = passes.filter(p => p.gap > e.gap);
    }
    return [d, passes.reduce((best, e) => (!best || e.gap <= best.gap ? e : best), null)];
  }));
}
// The degrees not passed at `gap` (or faster) yet.
export const degreesLeft = (best, gap) => Object.keys(best).filter(d => !best[d] || best[d].gap > gap);
// The exercise as a whole: the gap every degree stands at and when the last
// one got there; null while one never passed.
export function degreeLevel(best) {
  const all = Object.values(best);
  return all.every(Boolean) ? { gap: Math.max(...all.map(e => e.gap)), t: Math.max(...all.map(e => e.t)) } : null;
}
