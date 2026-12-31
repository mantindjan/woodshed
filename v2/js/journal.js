// Woodshed v2 — the Journal tab (docs/v2.md "Journal"): what he's done.
//
// Two views:
//  - Exercises (the default): a row per exercise ever logged — the
//    program's, or Everything (dropped ones greyed) — each with a tempo
//    timeline; a tap opens it big with every entry. A free exercise has no
//    tempo: its row and its entries say the time played, day by day (so
//    does one never graded).
//  - Days: the diary, newest first — each day's time practised and, per
//    exercise, its minutes, verdicts and notes.
// Over both, the time practised, a bar per calendar day (boss, 2026-12-31).
// A range (1 month · 3 months · All) applies to it all. A tap on a time or a
// result corrects it (main.js openTime, openFix): `data-time` + `data-day`, `data-fix`.
//
// The timeline's x-axis is the days he PRACTISED that exercise, evenly
// spaced — calendar time would turn a three-week break into half the chart
// (boss, 2026-12-20). Each day is ONE column: its entries all sit at the
// day's x, at their tempo, and ones that would cover each other (the same
// tempo, or near) sit side by side, touching, centred on the column, in the
// order played — spread across the day they read as separate attempts on
// the axis (boss, 2026-12-21). A gap over a week is a dashed break,
// labelled in the big view. y = tempo, his own range plus the goal
// (dashed); a faint line through each day's best pass. Passes are gold
// dots, not-yets hollow amber; an item without a metronome has no tempo,
// so its dots sit on the middle line.
//
// He grades key by key (keys.js; boss, 2026-12-21: "the results displayed
// as a whole"), so a day's verdicts over a few keys are gathered: the keys
// passed at one tempo are ONE dot, the bigger the more keys, full size at
// all 12 (and one line in the lists). For an exercise that goes round the
// keys the line is where the whole of it stood at the end of each day: the
// tempo all 12 keys were passed at.

import { isVerdict, eventKey } from './program.js';
import { NOTES, degreeLabel } from './music.js';
import { scoreText } from './quiz.js';
import { STEP_NAME } from './pitch.js';
import { ALL_KEYS, allKeys, normKeys, keysLabel, keyStripHTML, newTally, addToTally, bestOfTally, levelOf } from './keys.js';

const DAY = 864e5;
export const RANGES = [{ id: '1m', name: '1 month', days: 31 }, { id: '3m', name: '3 months', days: 92 }, { id: 'all', name: 'All', days: Infinity }];
const GAP_DAYS = 7;                     // a longer gap between practised days is marked
const DATE_ROOM = 46;                   // px a day's column needs for its date under it (big view)

const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dayStart = key => new Date(`${key}T00:00:00`).getTime();
const short = t => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
const long = t => new Date(t).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
export const sameDay = (a, b) => dayKey(a) === dayKey(b);
// How long: "<1 min", "8 min", "1 h", "1 h 20 min".
export function minsOf(secs) {
  const m = Math.round(secs / 60);
  if (m >= 60) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
  return secs >= 60 ? `${m} min` : secs > 0 ? '<1 min' : '';
}
// How long ago, the same words everywhere (boss, 2026-12-22): today,
// yesterday, the weekday within the week, then weeks, then months.
export function ago(t) {
  const d = Math.round((dayStart(dayKey(Date.now())) - dayStart(dayKey(t))) / DAY);   // round: a day the clocks change isn't 24 h
  const count = (n, unit) => `${n} ${unit}${n > 1 ? 's' : ''} ago`;
  return d <= 0 ? 'today' : d === 1 ? 'yesterday'
    : d < 7 ? new Date(t).toLocaleDateString('en', { weekday: 'long' })
    : d < 30 ? count(Math.floor(d / 7), 'week') : count(Math.floor(d / 30), 'month');
}
// Visualization's: the degree, and the gap that is its tempo: "♭9 · 2 s ✓".
// Absolute pitch's: the note and the step, "G blind ✓".
const degreeText = e => (e.degree ? `${degreeLabel(e.degree)} · ${e.gap} s ` : e.pitch ? `${NOTES[e.pitch.note]} ${STEP_NAME[e.pitch.step]} ` : '');
const verdictText = e => `${degreeText(e)}${e.bpm ? `${e.bpm} ` : ''}${e.result === 'pass' ? '✓' : '✗'}${allKeys(e) ? '' : ` ${keysLabel(e.keys)}`}`;
// Verdicts over a few keys gathered per day, tempo and result (one with a
// note stays on its own), each at its latest moment. In: oldest first; out: too.
function gather(verdicts) {
  const groups = new Map();
  for (const e of verdicts) {
    const id = allKeys(e) || e.note || e.pitch ? e.round || e.t : `${dayKey(e.t)}|${e.bpm}|${e.result}`;
    const was = groups.get(id);
    groups.delete(id);                                  // re-added last: the latest moment's place
    groups.set(id, was ? { ...e, keys: normKeys([...(was.keys || ALL_KEYS), ...e.keys]), all: [...was.all, e] } : { ...e, all: [e] });
  }
  return [...groups.values()];
}
// What a tap on it corrects: the verdict(s) gathered in one; an exercise's time on a day.
export const fixAttr = e => `data-fix="${esc((e.all || [e]).map(eventKey).join(','))}"`;
export const timeAttr = (item, day) => `data-time="${esc(item)}" data-day="${day}"`;
const gapText = days => (days < 14 ? `${days} d` : days < 60 ? `${Math.round(days / 7)} wk` : `${Math.round(days / 30)} mo`);

export const inRange = (events, range, now = Date.now()) => {
  const r = RANGES.find(x => x.id === range) || RANGES[2];
  if (!Number.isFinite(r.days)) return events;
  const from = dayStart(dayKey(now)) - (r.days - 1) * DAY;
  return events.filter(e => e.t >= from);
};

// The time played, from the runs among `events`: [{t (its last run), secs}],
// a line a day, newest first.
export function timeByDay(events) {
  const days = new Map();
  for (const e of events) {
    if (isVerdict(e) || !e.secs) continue;
    const d = days.get(dayKey(e.t)) || { t: 0, secs: 0 };
    days.set(dayKey(e.t), { t: Math.max(d.t, e.t), secs: d.secs + e.secs });
  }
  return [...days.values()].sort((a, b) => b.t - a.t);
}

// The days of a range as calendar days, the ones off too, up to today:
// [{key, secs}]. All: from the first day with time in it.
export function minutesByDay(events, range, now = Date.now()) {
  const played = new Map(timeByDay(events).map(d => [dayKey(d.t), d.secs]));
  const { days } = RANGES.find(x => x.id === range) || RANGES[2];
  const first = [...played.keys()].sort()[0] || dayKey(now);
  const n = Number.isFinite(days) ? days : Math.max(1, Math.round((dayStart(dayKey(now)) - dayStart(first)) / DAY) + 1);
  const d = new Date(now);
  return Array.from({ length: n }, (_, i) => {
    const key = dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - (n - 1 - i), 12));   // by date: a day isn't always 24 h
    return { key, secs: played.get(key) || 0 };
  });
}

// What one bar says: "Thu, 24 Dec · 2 h 17 min".
export const dayText = d => `${sameDay(dayStart(d.key), Date.now()) ? 'today' : long(dayStart(d.key))} · ${minsOf(d.secs) || 'nothing'}`;

const STEPS = [5, 10, 15, 30, 60, 120, 240, 480];      // minutes between two lines of the scale
const BAR_MAX = 44;                                    // px: a few days don't make slabs

// The time practised as bars, a day each (`days`: minutesByDay), `w` × `h`
// px, the day `on` lit and said at the right of the total.
export function minutesHTML(days, { w, h, on }) {
  const top = Math.max(...days.map(d => d.secs)) / 60;
  const step = STEPS.find(s => top <= 3 * s) || Math.ceil(top / 180) * 60;
  const hi = step * Math.max(1, Math.ceil(top / step));
  const padL = 46, padR = 4, padT = 8, padB = 18, base = h - padB;
  const slot = (w - padL - padR) / days.length;
  const bar = Math.min(BAR_MAX, slot >= 4 ? slot - Math.min(4, Math.max(1, slot * 0.2)) : slot);
  const yOf = m => padT + (base - padT) * (1 - m / hi);
  const xOf = i => padL + slot * (i + 0.5);
  let svg = '';
  for (let m = 0; m <= hi; m += step) {
    svg += `<line x1="${padL}" x2="${w - padR}" y1="${yOf(m)}" y2="${yOf(m)}"/>`;
    if (m) svg += `<text x="${padL - 6}" y="${yOf(m) + 3.5}" text-anchor="end">${m < 60 ? `${m} min` : `${m / 60} h`}</text>`;
  }
  days.forEach((d, i) => {
    if (!d.secs) return;
    const y = Math.min(yOf(d.secs / 60), base - 2);      // a minute still shows
    const r = Math.min(3, bar / 3, base - y), x = xOf(i) - bar / 2;
    svg += `<path data-day="${d.key}"${d.key === on ? ' class="on"' : ''} d="M${x} ${base}V${y + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${base}z"/>`;
  });
  // Dates, counted back from today, as many as fit.
  const every = Math.ceil(54 / slot);
  for (let i = days.length - 1; i >= 0; i -= every) {
    const x = xOf(i), end = x + 20 > w;
    svg += `<text x="${end ? w - padR : x}" y="${h - 4}" text-anchor="${end ? 'end' : 'middle'}">${short(dayStart(days[i].key))}</text>`;
  }
  const total = days.reduce((a, d) => a + d.secs, 0), n = days.filter(d => d.secs).length;
  const sum = `<b>${minsOf(total) || 'No time yet'}</b>${n ? ` · ${n} day${n > 1 ? 's' : ''}` : ''}`;
  return `<div class="mins"><div class="minhead"><span>${sum}</span><span id="minDay">${dayText(days.find(d => d.key === on))}</span></div>` +
    `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" data-left="${padL}" data-slot="${slot}" role="img" aria-label="Time practised per day">${svg}</svg></div>`;
}

// The exercises, from the program and the events: [{id, title, inProgram,
// goal, verdicts (oldest first), last, time (timeByDay; empty where the
// tempos say it: graded, and not a free one)}]. `all`: dropped ones too.
export function exerciseRows(events, items, all) {
  const byId = new Map(items.map((it, i) => [it.ex || it.id, { id: it.ex || it.id, title: it.title, inProgram: true, goal: it.goal, order: i, free: it.kind === 'free', verdicts: [], runs: [] }]));
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    if (!byId.has(e.item)) byId.set(e.item, { id: e.item, title: e.title, inProgram: false, goal: null, order: Infinity, free: true, verdicts: [], runs: [] });
    const row = byId.get(e.item);
    if (!row.inProgram) {
      row.title = e.title;                              // its last title
      if (e.bpm || e.answers) row.free = false;         // dropped: its kind is only in what it logged
    }
    (isVerdict(e) ? row.verdicts : row.runs).push(e);
  }
  return [...byId.values()]
    .map(({ runs, ...r }) => ({ ...r, last: r.verdicts[r.verdicts.length - 1] || null,
                                      time: r.free || !r.verdicts.length ? timeByDay(runs) : [] }))
    .filter(r => r.inProgram || (all && (r.last || r.time.length)))
    .sort((a, b) => (a.inProgram !== b.inProgram ? (a.inProgram ? -1 : 1)
      : a.inProgram ? a.order - b.order : latest(b) - latest(a)));
}

const latest = r => Math.max(r.last?.t || 0, r.time[0]?.t || 0);

// The timeline as SVG, `w` × `h` px. `big`: room for the axis labels.
// `past`: every verdict of an exercise that goes round the keys, before the
// range too (its keys may have been passed then); none for the others.
export function chart(all, { w, h, goal = null, big = false, past = null }) {
  const verdicts = gather(all);
  const days = [...new Set(verdicts.map(e => dayKey(e.t)))].sort();
  if (!days.length) return `<svg class="chart" width="${w}" height="${h}"></svg>`;
  const tempos = verdicts.map(e => e.bpm).filter(Boolean);
  if (goal) tempos.push(goal);
  let lo = Math.min(...tempos), hi = Math.max(...tempos);
  if (hi - lo < 10) { lo -= 5; hi += 5; }              // a flat line still reads as a line
  const padL = big ? 34 : 6, padR = 8, padT = big ? 10 : 6, padB = big ? 20 : 6;
  const slot = (w - padL - padR) / days.length;
  const xOf = i => padL + slot * (i + 0.5);            // a day's column
  const yOf = bpm => (tempos.length ? padT + (h - padT - padB) * (1 - (bpm - lo) / (hi - lo)) : h / 2);
  const r = big ? 5 : 3.2;
  let svg = '';
  if (goal) svg += `<line class="goal" x1="${padL}" x2="${w - padR}" y1="${yOf(goal)}" y2="${yOf(goal)}"/>`;
  if (big && tempos.length) {
    for (const v of [lo, hi]) svg += `<text class="ax" x="${padL - 5}" y="${yOf(v) + 4}" text-anchor="end">${Math.round(v)}</text>`;
    // Above its line, or under it when the goal is the top of the chart.
    if (goal) svg += `<text class="ax goal" x="${w - padR}" y="${yOf(goal) < padT + 12 ? yOf(goal) + 13 : yOf(goal) - 4}" text-anchor="end">goal ${goal}</text>`;
  }
  // Breaks: more than GAP_DAYS between two practised days.
  for (let i = 1; i < days.length; i++) {
    const gap = Math.round((dayStart(days[i]) - dayStart(days[i - 1])) / DAY);
    if (gap <= GAP_DAYS) continue;
    const x = padL + slot * i;
    svg += `<line class="gap" x1="${x}" x2="${x}" y1="${padT}" y2="${h - padB}"/>`;
    if (big) svg += `<text class="ax" x="${x}" y="${padT + 9}" text-anchor="middle">${gapText(gap)}</text>`;
  }
  // Dates under the columns: each day's when there's room, else the first
  // and the last at the chart's ends.
  if (big && slot >= DATE_ROOM) {
    days.forEach((d, i) => { svg += `<text class="ax" x="${xOf(i)}" y="${h - 5}" text-anchor="middle">${short(dayStart(d))}</text>`; });
  } else if (big) {
    svg += `<text class="ax" x="${padL}" y="${h - 5}">${short(dayStart(days[0]))}</text>`;
    if (days.length > 1) svg += `<text class="ax" x="${w - padR}" y="${h - 5}" text-anchor="end">${short(dayStart(days[days.length - 1]))}</text>`;
  }
  // The line: each day's best pass, or where all 12 keys stood at its end.
  // Then the dots.
  const tally = newTally();
  const before = past ? [...past].sort((a, b) => a.t - b.t) : [];
  let next = 0;
  const best = days.map((d, i) => {
    if (past) {
      while (next < before.length && dayKey(before[next].t) <= d) addToTally(tally, before[next++]);
      const level = levelOf(bestOfTally(tally));
      return level?.bpm ? [xOf(i), yOf(Math.max(lo, level.bpm))] : null;
    }
    const p = verdicts.filter(e => dayKey(e.t) === d && e.result === 'pass' && e.bpm);
    return p.length ? [xOf(i), yOf(Math.max(...p.map(e => e.bpm)))] : null;
  }).filter(Boolean);
  if (best.length > 1) svg += `<polyline class="trend" points="${best.map(p => p.join(',')).join(' ')}"/>`;
  days.forEach((d, i) => {
    // The day's entries by height; a run of ones closer than a dot's width
    // is one stack, laid side by side in the order played — squeezed (they
    // overlap) rather than spill into the next day when a day has many.
    const dots = verdicts.filter(e => dayKey(e.t) === d).map(e => ({ e, y: e.bpm ? yOf(e.bpm) : h / 2 }))
      .sort((a, b) => a.y - b.y || a.e.t - b.e.t);
    const stacks = [];
    for (const dot of dots) {
      const top = stacks[stacks.length - 1];
      if (top && dot.y - top[top.length - 1].y < 2 * r + 1) top.push(dot); else stacks.push([dot]);
    }
    for (const stack of stacks) {
      stack.sort((a, b) => a.e.t - b.e.t);
      const step = stack.length > 1 ? Math.min(2 * r + 1.5, (slot * 0.8) / (stack.length - 1)) : 0;
      stack.forEach(({ e, y }, k) => {
        const cx = xOf(i) + (k - (stack.length - 1) / 2) * step;
        const part = !allKeys(e);
        svg += `<circle class="${e.result === 'pass' ? 'pass' : 'not'}${part ? ' part' : ''}" cx="${cx}" cy="${y}" r="${part ? r * (0.5 + e.keys.length / 24) : r}" data-day="${d}"/>`;
      });
    }
  });
  return `<svg class="chart" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${svg}</svg>`;
}

export function exercisesHTML(rows, w) {
  if (!rows.length) return '<div class="empty">Nothing logged yet. Open an exercise and tap ✓ Passed or Not yet.</div>';
  return rows.map(r => {
    const e = gather(r.verdicts).pop();
    const [time] = r.time;
    const last = time && (!e || (e.t < time.t && !sameDay(e.t, time.t))) ? `<div class="last">${minsOf(time.secs)}<small>${short(time.t)}</small></div>`
      : e ? `<div class="last ${e.result === 'pass' ? 'pass' : 'not'}">${verdictText(e)}<small>${short(e.t)}</small></div>`
      : '<div class="last">—<small>nothing yet</small></div>';
    return `<div class="jrow${r.inProgram ? '' : ' gone'}" data-id="${esc(r.id)}">` +
      `<div class="what"><b>${esc(r.title)}</b><span>${r.inProgram ? `${time ? `${r.time.length} day${r.time.length > 1 ? 's' : ''} · ${minsOf(r.time.reduce((a, d) => a + d.secs, 0))}` : `${r.verdicts.length} logged`}${r.goal ? ` · goal ${r.goal}` : ''}` : 'not in the program'}</span></div>` +
      `${chart(r.verdicts, { w, h: 40, goal: r.goal, past: r.past })}${last}</div>`;
  }).join('');
}

// One exercise, big: the timeline, where its 12 keys stand (`row.past`: it
// goes round the keys) and the entries, newest first, their keys named.
export function detailHTML(row, w) {
  const names = e => (allKeys(e) ? '' : ` ${e.keys.map(k => NOTES[k]).join(' ')}`);
  const list = [...gather(row.verdicts), ...row.time].sort((a, b) => a.t - b.t).reverse().map(e => !e.result
    ? `<div class="entry" ${timeAttr(row.id, dayKey(e.t))}><span class="when">${long(e.t)}</span><b>${minsOf(e.secs)}</b><span class="fix">✎</span></div>`
    : `<div class="entry" ${fixAttr(e)}><span class="when">${long(e.t)}</span><b class="${e.result === 'pass' ? 'pass' : 'not'}">${degreeText(e)}${e.bpm ? `${e.bpm} ` : ''}${e.result === 'pass' ? '✓' : '✗'}${names(e)}</b>${e.note ? `<i>${esc(e.note)}</i>` : ''}<span class="fix">✎</span></div>`).join('');
  // (Where its times aren't listed, they're corrected in Days.)
  const add = row.free || !row.verdicts.length ? `<button id="jTime" ${timeAttr(row.id, dayKey(Date.now()))}>＋ Time</button>` : '';
  return `<div class="jtop"><button id="jBack" aria-label="Back">‹</button><h2>${esc(row.title)}</h2>${add}</div>` +
    (row.verdicts.length ? chart(row.verdicts, { w, h: 170, goal: row.goal, big: true, past: row.past }) : '') +
    (row.past ? keyStripHTML(row.past, row.goal) : '') +
    `<div class="entries">${list || '<div class="empty">Nothing logged in this range.</div>'}</div>`;
}

// The diary: a block per day, newest first.
export function daysHTML(events) {
  const days = new Map();
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    const k = dayKey(e.t);
    if (!days.has(k)) days.set(k, new Map());
    const items = days.get(k);
    if (!items.has(e.item)) items.set(e.item, { title: e.title, secs: 0, verdicts: [], answers: [] });
    const it = items.get(e.item);
    it.title = e.title;
    if (isVerdict(e)) it.verdicts.push(e); else { it.secs += e.secs || 0; it.answers.push(...(e.answers || [])); }
  }
  if (!days.size) return '<div class="empty">Nothing yet. Stop a run or log a verdict and the day shows up here.</div>';
  return '<div class="small-note">Tap a line to correct its time, a result to correct that.</div>' + [...days].reverse().map(([k, items]) => {
    const total = [...items.values()].reduce((a, it) => a + it.secs, 0);
    return `<div class="day"><div class="dayhead"><b>${long(dayStart(k))}</b><span>${minsOf(total)}</span></div>` +
      [...items].map(([id, it]) =>
        `<div class="dline" ${timeAttr(id, k)}><span class="t">${esc(it.title)}</span><span class="m">${minsOf(it.secs) || '＋'}</span>` +
        `<span class="v">${it.answers.length ? `${scoreText(it.answers)} ` : ''}${gather(it.verdicts).map(e => `<b ${fixAttr(e)} class="${e.result === 'pass' ? 'pass' : 'not'}">${verdictText(e)}</b>`).join(' ')}</span>` +
        `${it.verdicts.filter(e => e.note).map(e => `<i>${esc(e.note)}</i>`).join('')}</div>`).join('') +
      '</div>';
  }).join('');
}
