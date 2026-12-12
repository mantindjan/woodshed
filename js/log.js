// Practice log (boss, 2026-12-12): "sometimes you stop playing, you come
// back, you don't want to restart from scratch" — where he is on
// everything he's played, read from the saved events (nothing new is
// recorded for it), plus his own mark per exercise (he judges when he
// moves on; the app never marks for him).
//
// One ROW per exercise, as each game defines one: Degrees a level, Scales
// and Arpeggios a scale × pattern (Free takes left out — never judged),
// Cells a cell in learn or practice, Guide tones an exercise, Rhythm a grid
// × mode. Each row: when it was last played, on how many days of the last
// 30, and how its LAST session went (the latest round/session of it): the
// share right or hit, and its tempo. Rows newest first.
//
// Marks: tap to cycle — learning → solid → moving on → none.
// `woodshed.logMarks` = {rowKey: mark}, carried by sync and the backup.

import { $, save, loadJSON } from './app.js';
import { allEvents } from './events.js';
import { LEVELS } from './levels.js';
import { SCALE_LEVELS, runPattern } from './scalelevels.js';
import { degreeLabel } from './music.js';

const MARKS_KEY = 'woodshed.logMarks';
export const MARKS = ['learning', 'solid', 'moving on'];
const WINDOW_DAYS = 180;          // what the phone keeps (sync.js WINDOW_DAYS)
const RECENT_DAYS = 30;
const DAY = 864e5;
const GAME_NAME = { degrees: 'Degrees', scales: 'Scales', arpeggios: 'Arpeggios', cells: 'Cells', guides: 'Guide tones', rhythm: 'Rhythm' };

const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const degText = d => (Array.isArray(d) ? d.map(degreeLabel).join(' ') : d || '');

// An event's row: {key, name}, or null when it isn't an exercise of its own.
function rowOf(e) {
  switch (e.game) {
    case 'degrees': {
      const l = LEVELS.find(x => x.id === e.exercise);
      return { key: `degrees:${e.exercise || '?'}`, name: l ? `${l.num} · ${l.name} ${degText(l.degrees)}` : e.exercise === 'custom' ? 'Custom' : 'Older rounds' };
    }
    case 'scales': case 'arpeggios': {
      if (e.mode === 'free' || !e.expected) return null;
      const p = runPattern(e);
      const l = SCALE_LEVELS.find(x => x.game === e.game && x.scale === e.scale && x.pattern === p);
      return { key: `${e.game}:${e.scale}-${p}`, name: l ? `${l.num} · ${l.title} · ${l.name}` : `${e.scale} · ${p}` };
    }
    case 'cells':
      return { key: `cells:${e.cellId}:${e.mode}`, name: `${e.cell?.name || 'A cell'} · ${e.mode}` };
    case 'guides':
      return { key: `guides:${e.guideId}`, name: e.guide?.name || 'An exercise' };
    case 'rhythm':
      return { key: `rhythm:${e.grid}:${e.mode}`, name: `${e.grid === 16 ? '16ths' : '8ths'} · ${e.mode}` };
    default:
      return null;
  }
}

// How a session of one row went: {good, of} (right or hit, out of) and the
// tempo. Degrees: right first time; lanes, cells: notes hit; guide tones:
// targets landed; rhythm: pattern targets hit, or Free notes on the grid.
function tally(evs) {
  let good = 0, of = 0, bpm = null;
  for (const e of evs) {
    if (e.game === 'degrees') { of++; if (e.ok) good++; continue; }
    if (e.bpm) bpm = Math.max(bpm ?? 0, e.bpm);
    const rows = e.game === 'guides' ? (e.targets || []).map(t => t[5])
      : e.game === 'cells' ? (e.expected || []).map(x => x[4])
      : e.game === 'rhythm' ? (e.mode === 'pattern' ? (e.expected || []).map(x => x[1]) : (e.played || []).map(x => (x[2] === 'on' ? 'hit' : 'off')))
      : (e.expected || []).map(x => x[3]);
    of += rows.length;
    good += rows.filter(s => s === 'hit').length;
  }
  return { good, of, bpm };
}

// Every row from the events, newest first.
export function buildLog(events, now = Date.now()) {
  const rows = new Map();
  for (const e of events) {
    const r = rowOf(e);
    if (!r) continue;
    const row = rows.get(r.key) || { key: r.key, game: e.game, name: r.name, last: 0, days: new Set(), byRound: new Map() };
    if (e.t >= row.last) { row.last = e.t; row.name = r.name; row.lastRound = e.round; }
    if (e.t >= now - RECENT_DAYS * DAY) row.days.add(new Date(e.t).toDateString());
    if (!row.byRound.has(e.round)) row.byRound.set(e.round, []);
    row.byRound.get(e.round).push(e);
    rows.set(r.key, row);
  }
  return [...rows.values()]
    .map(r => ({ key: r.key, game: r.game, name: r.name, last: r.last, recentDays: r.days.size, session: tally(r.byRound.get(r.lastRound)) }))
    .sort((a, b) => b.last - a.last);
}

export const ago = (t, now = Date.now()) => {
  const d = Math.floor((new Date(now).setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / DAY);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d < 14 ? `${d} days ago` : d < 60 ? `${Math.round(d / 7)} weeks ago` : `${Math.round(d / 30)} months ago`;
};

const marks = () => loadJSON(MARKS_KEY, {});

function rowHTML(r, m) {
  const s = r.session;
  const pct = s.of ? Math.round((100 * s.good) / s.of) : null;
  const tone = pct === null ? '' : pct >= 90 ? 'good' : pct >= 70 ? 'mid' : 'low';
  return `<div class="logrow">` +
    `<div class="what"><b>${esc(r.name)}</b><span>${GAME_NAME[r.game]} · ${ago(r.last)}` +
    `${r.recentDays ? ` · ${r.recentDays} day${r.recentDays === 1 ? '' : 's'} in the last ${RECENT_DAYS}` : ''}</span></div>` +
    `<div class="how ${tone}">${pct === null ? '' : `${pct}%`}${s.bpm ? `<small>${s.bpm} bpm</small>` : ''}</div>` +
    `<button class="mark${m ? ` m-${MARKS.indexOf(m)}` : ''}" data-log-mark="${esc(r.key)}">${m || 'mark'}</button></div>`;
}

let open = false;
export const logOpen = () => open;

// Show or hide the log over the stage.
export async function toggleLog(show = !open) {
  open = show;
  const el = $('#log');
  el.hidden = !open;
  $('#progLog')?.classList.toggle('active', open);
  if (!open) return;
  el.innerHTML = '<p class="dim">Reading your history…</p>';
  const rows = buildLog(await allEvents(Date.now() - WINDOW_DAYS * DAY));
  if (!open) return;
  const m = marks();
  el.innerHTML = `<div class="loghead"><h2>Practice log</h2><span class="dim">last session of each · your mark on the right</span></div>` +
    (rows.length ? rows.map(r => rowHTML(r, m[r.key])).join('') : '<p class="dim">Nothing played yet.</p>');
}

// A mark tapped: the next one round the cycle (none after the last).
$('#log').addEventListener('click', e => {
  const b = e.target.closest('[data-log-mark]');
  if (!b) return;
  const all = marks();
  const k = b.dataset.logMark;
  const next = MARKS[MARKS.indexOf(all[k]) + 1];
  if (next) all[k] = next; else delete all[k];
  save(MARKS_KEY, JSON.stringify(all));
  b.textContent = next || 'mark';
  b.className = `mark${next ? ` m-${MARKS.indexOf(next)}` : ''}`;
});
