// Woodshed v2 — the Exercises tab's pieces (docs/v2.md "Exercises"): the
// dashboard of sets (a tile each, lit by how far along he is) and a set's
// list of exercises (each with his best pass and when). HTML only; main.js
// wires them.

import { SETS, exerciseOf, hasKeys, isCalls, isPitch } from './library.js';
import { pitchPlan, ownedOf } from './pitch.js';
import { bestByDegree, degreeLevel } from './degrees.js';
import { bestByKey, levelOf } from './keys.js';
import { ago } from './journal.js';

const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Per exercise id, from the verdicts: {best ({bpm, t} of its best pass),
// part ("3/12 keys", "2/6 degrees": those that stand passed, at any tempo;
// '' for none), last (the latest verdict)}. One that goes round the keys is passed at the tempo all 12
// stand at (keys.js levelOf), one with degrees at the gap they all do
// (degrees.js); the others at their highest pass.
export function standing(verdicts) {
  const byItem = new Map();
  for (const e of [...verdicts].sort((a, b) => a.t - b.t)) {
    if (!byItem.has(e.item)) byItem.set(e.item, []);
    byItem.get(e.item).push(e);
  }
  return new Map([...byItem].map(([id, list]) => {
    const last = list[list.length - 1];
    const ex = exerciseOf(id), part = (best, what) => { const n = best.filter(Boolean).length; return n ? `${n}/${best.length} ${what}` : ''; };
    if (hasKeys(ex)) {
      const best = bestByKey(list);
      return [id, { best: levelOf(best), part: part(best, 'keys'), last }];
    }
    if (isCalls(ex)) {
      const best = bestByDegree(list, ex.degrees);
      return [id, { best: degreeLevel(best), part: part(Object.values(best), 'degrees'), last }];
    }
    if (isPitch(ex)) {                              // passed once all 12 notes are his
      const owned = ownedOf(pitchPlan([...list].reverse()).stands);
      return [id, { best: owned === 12 ? last : null, owned, part: owned ? `${owned}/12 notes` : '', last }];
    }
    const best = list.filter(e => e.result === 'pass').reduce((b, e) => (!b || (e.bpm || 0) >= (b.bpm || 0) ? e : b), null);
    return [id, { best, part: '', last }];
  }));
}

// The dashboard: a tile per set — how many of its exercises he's passed,
// as a bar, and when he last played one.
export function tilesHTML(perSet, stand) {
  return SETS.map(set => {
    const exs = perSet[set.id] || [];
    const passed = exs.filter(e => stand.get(e.id)?.best).length;
    const lastT = Math.max(0, ...exs.map(e => stand.get(e.id)?.last?.t || 0));
    // Absolute pitch is one exercise: its notes are counted.
    const [n, of, what] = set.id === 'pitch' ? [stand.get('pitch')?.owned || 0, 12, 'notes yours'] : [passed, exs.length, 'passed'];
    const share = of ? n / of : 0;
    return `<button class="tile${set.soon ? ' soon' : ''}" data-set="${set.id}"${set.soon ? ' disabled' : ''}>` +
      `<b>${set.name}</b><span class="tw">${set.what}</span>` +
      (set.soon ? '<span class="tn">Next</span>'
        : `<span class="tn">${n} of ${of} ${what}${lastT ? ` · ${ago(lastT)}` : ''}</span>` +
          `<i class="bar"><i style="width:${Math.round(share * 100)}%"></i></i>`) +
      '</button>';
  }).join('');
}

// A set's exercises, grouped; the open one marked; retired ones behind a
// toggle at the end.
export function setListHTML(live, retired, stand, { openId, showRetired, goals }) {
  const row = e => {
    const s = stand.get(e.id);
    const goal = goals[e.id];
    const right = s?.best
      ? `<div class="last pass${goal && s.best.bpm >= goal ? ' there' : ''}">${s.best.bpm ? `${s.best.bpm} ` : s.best.gap ? `${s.best.gap} s ` : ''}✓<small>${ago(s.best.t)}</small></div>`
      : s?.part ? `<div class="last pass part">${s.part}<small>${ago(s.last.t)}</small></div>`
      : s?.last ? `<div class="last not">not yet<small>${ago(s.last.t)}</small></div>`
      : '<div class="last">—</div>';
    return `<li class="xrow${e.id === openId ? ' open' : ''}" data-ex="${esc(e.id)}"><div class="what"><b>${esc(e.title)}</b>` +
      `<span>${[e.sub, e.builtin || e.set === 'cells' ? '' : 'yours', goal ? `goal ${goal}` : ''].filter(Boolean).join(' · ')}</span></div>${right}</li>`;
  };
  let html = '', group = null;
  for (const e of live) {
    if (e.group !== group) { group = e.group; html += `<li class="xgroup">${esc(group)}</li>`; }
    html += row(e);
  }
  if (retired.length) {
    html += `<li class="xgroup retired"><button id="showRetired">${showRetired ? '▾' : '▸'} Retired (${retired.length})</button></li>`;
    if (showRetired) html += retired.map(e => row(e).replace('class="xrow', 'class="xrow gone')).join('');
  }
  return html;
}
