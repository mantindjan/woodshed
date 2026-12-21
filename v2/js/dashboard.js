// Woodshed v2 — the Exercises tab's pieces (docs/v2.md "Exercises"): the
// dashboard of sets (a tile each, lit by how far along he is) and a set's
// list of exercises (each with his best pass and when). HTML only; main.js
// wires them.

import { SETS } from './library.js';
import { allKeys } from './keys.js';

const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const DAY = 864e5;
const ago = t => {
  const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / DAY);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 14 ? `${d} days` : `${Math.floor(d / 7)} weeks`;
};

// Per exercise id, from the verdicts: {best (the highest passed tempo's
// verdict over all its keys, or a pass without tempo), keys (the keys
// passed in passes over a few — keys.js), last (the latest verdict)}. Only
// a pass over all the keys passes the exercise.
export function standing(verdicts) {
  const out = new Map();
  for (const e of [...verdicts].sort((a, b) => a.t - b.t)) {
    const s = out.get(e.item) || { best: null, keys: new Set(), last: null };
    s.last = e;
    if (e.result === 'pass' && !allKeys(e)) e.keys.forEach(k => s.keys.add(k));
    else if (e.result === 'pass' && (!s.best || (e.bpm || 0) >= (s.best.bpm || 0))) s.best = e;
    out.set(e.item, s);
  }
  return out;
}

// The dashboard: a tile per set — how many of its exercises he's passed,
// as a bar, and when he last played one.
export function tilesHTML(perSet, stand) {
  return SETS.map(set => {
    const exs = perSet[set.id] || [];
    const passed = exs.filter(e => stand.get(e.id)?.best).length;
    const lastT = Math.max(0, ...exs.map(e => stand.get(e.id)?.last?.t || 0));
    const share = exs.length ? passed / exs.length : 0;
    return `<button class="tile${set.soon ? ' soon' : ''}" data-set="${set.id}"${set.soon ? ' disabled' : ''}>` +
      `<b>${set.name}</b><span class="tw">${set.what}</span>` +
      (set.soon ? '<span class="tn">Next</span>'
        : `<span class="tn">${passed} of ${exs.length} passed${lastT ? ` · ${ago(lastT)}` : ''}</span>` +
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
      ? `<div class="last pass${goal && s.best.bpm >= goal ? ' there' : ''}">${s.best.bpm ? `${s.best.bpm} ` : ''}✓<small>${ago(s.best.t)}</small></div>`
      : s?.keys.size ? `<div class="last pass part">${s.keys.size}/12 keys<small>${ago(s.last.t)}</small></div>`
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
