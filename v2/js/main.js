// Woodshed v2 — the shell (docs/v2.md): Program | Settings.
//
// Program: his list of exercises (program.js), dragged into order by the
// grip, each opened to run it — the metronome's beat, big, and a timer
// (down from its minutes, or up) in the corner, with pause — and his own
// verdict, any time: ✓ passed at the tempo, or not yet, with an optional
// note. That's the journal entry.
// Journal: what he's done (journal.js).
// Settings: GitHub sync (the same repo and token as the old app — one
// site, one localStorage) and the way back to the games.

import { mountTempo } from '../../js/tempo.js';
import { playPing } from '../../js/audio.js';
import { sync, syncConfig, setSyncConfig, syncState } from '../../js/sync.js';
import { requestPersistence } from '../../js/events.js';
import { createMetronome } from './metronome.js';
import { MINUTES, PROGRAM_KEY, loadProgram, saveProgram, normalise, newId, logResult, logRun, journal, isVerdict } from './program.js';
import { RANGES, inRange, exerciseRows, exercisesHTML, detailHTML, daysHTML } from './journal.js';

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const OPEN_KEY = 'woodshed.v2.open';           // the item open last (this device only)
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

let items = loadProgram();
let openId = null;
let events = [];                               // every v2 event, newest first
let results = [];                              // the verdicts among them
try { openId = localStorage.getItem(OPEN_KEY); } catch { /* blocked */ }
const current = () => items.find(i => i.id === openId) || null;

// --- Saving: the list here, then a sync a moment later (edits come in bursts).
let syncSoon = null;
function commit() {
  saveProgram(items);
  clearTimeout(syncSoon);
  syncSoon = setTimeout(runSync, 2000);
}

// --- When, said briefly.
const DAY = 864e5;
function ago(t) {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / DAY);
  return days <= 0 ? 'today' : days === 1 ? 'yesterday' : days < 7 ? `${days} days` : days < 14 ? '1 week' : `${Math.floor(days / 7)} weeks`;
}
const dayMonth = t => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
const resultText = e => (e.result === 'pass' ? `${e.bpm ? `${e.bpm} ` : ''}✓` : `${e.bpm ? `${e.bpm} ` : ''}✗`);
const mins = m => (m ? `${m} min` : 'count up');

// --- The list.
function renderList() {
  const last = new Map();
  for (const e of results) if (!last.has(e.item)) last.set(e.item, e);
  $('#items').innerHTML = items.length ? items.map(it => {
    const e = last.get(it.id);
    const sub = [mins(it.minutes), it.goal ? `goal ${it.goal}` : ''].filter(Boolean).join(' · ');
    const right = !e ? '<div class="last">—<small>new</small></div>'
      : e.result === 'pass' ? `<div class="last pass">${e.bpm ? `${e.bpm} ` : ''}✓<small>${ago(e.t)}</small></div>`
      : `<div class="last not">${e.bpm ? `${e.bpm} ` : ''}not yet<small>${ago(e.t)}</small></div>`;
    return `<li class="row${it.id === openId ? ' open' : ''}" data-id="${it.id}"><div class="grip" aria-label="Drag to reorder">⋮⋮</div>` +
           `<div class="what"><b>${esc(it.title)}</b><span>${sub}</span></div>${right}</li>`;
  }).join('') : '<li class="empty">Nothing here yet. Add what you\'re working on — long tones, a scale, a tune.</li>';
  const total = items.reduce((a, it) => a + it.minutes, 0);
  $('#count').textContent = items.length ? `${items.length} item${items.length === 1 ? '' : 's'}${total ? ` · ~${total} min` : ''}` : '';
}

// --- The open exercise.
const tempo = mountTempo($('#tempo'), { value: 80, onChange: bpm => {
  const it = current();
  if (it) { it.bpm = bpm; commit(); }
  metro.setBpm(bpm);
  $('#pass').textContent = passLabel();
} });
const passLabel = () => (current()?.click ? `✓ Passed at ${tempo.get()}` : '✓ Passed');

function renderItem() {
  const it = current();
  $('#pick').hidden = !!it;
  for (const id of ['#itTop', '#itNotes', '#itStage', '#itStrip', '#verdict', '#itHist']) $(id).hidden = !it;
  if (!it) return;
  $('#itTitle').textContent = it.title;
  $('#itNotes').textContent = it.notes;
  $('#tempo').hidden = !it.click;
  $('#noClick').hidden = it.click;
  $('#beats').hidden = !it.click;
  $('#bigClock').hidden = it.click;
  $('#clock').hidden = !it.click;
  if (!run) tempo.set(it.bpm, false);
  $('#pass').textContent = passLabel();
  showClock();
  const mine = results.filter(e => e.item === it.id).slice(0, 6);
  $('#itHist').innerHTML = mine.map(e => `<span>${e.result === 'pass' ? `<b>${resultText(e)}</b>` : `<em>${resultText(e)}</em>`} ${dayMonth(e.t)}</span>`).join('') +
    (it.goal ? `<span>goal ${it.goal}</span>` : '');
}

function open(id) {
  if (run) stopRun();
  lastSecs = 0;
  timeUp = false;
  openId = id;
  try { localStorage.setItem(OPEN_KEY, id); } catch { /* blocked */ }
  document.body.classList.add('itemview');        // portrait: the exercise, full screen
  renderList();
  renderItem();
}

// --- A run: the timer and (if on) the metronome. Start → Pause / Stop;
// paused, ▶ carries on (the click and the clock both hold).
let run = null;                                   // {t0, acc, paused, it, tick, wake}
let lastSecs = 0;                                 // the last run's length, for the journal
let timeUp = false;                               // the countdown ran out: "Time" stays up
const metro = createMetronome({ onBeat: b => {
  $$('#beats i').forEach((el, i) => el.classList.toggle('on', i === b));
} });

const elapsed = () => (run ? (run.acc + (run.paused ? 0 : performance.now() - run.t0)) / 1000 : lastSecs);
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
// The time: in the corner, small — or big on the stage for an item with
// the metronome off (no beat lights to show there). A countdown says what's
// left; a count-up, how long.
function showClock() {
  const it = current();
  if (!it) return;
  const secs = elapsed();
  const t = (timeUp ? 'Time' : it.minutes ? `${fmt(Math.max(0, it.minutes * 60 - secs))} left` : fmt(secs));
  $('#clock').textContent = t;
  $('#bigClock').textContent = t;
}

function showControls() {
  $('#go').textContent = !run ? '▶ Start' : run.paused ? '▶ Go on' : '⏸ Pause';
  $('#go').classList.toggle('running', !!run && !run.paused);
  $('#stop').hidden = !run;
  $('#itEdit').disabled = !!run;
}

async function startRun() {
  const it = current();
  if (!it) return;
  lastSecs = 0;
  timeUp = false;
  run = { t0: performance.now(), acc: 0, paused: false, it };
  if (it.click) metro.start(tempo.get());
  run.tick = setInterval(() => {
    showClock();
    if (it.minutes && elapsed() >= it.minutes * 60) stopRun(true);
  }, 200);
  showControls();
  // Keep the screen on while practising (not every browser has it).
  try { run.wake = await navigator.wakeLock?.request('screen'); } catch { /* refused: fine */ }
}

function pauseRun() {
  run.acc += performance.now() - run.t0;
  run.paused = true;
  metro.stop();
  $$('#beats i').forEach(el => el.classList.remove('on'));
  showClock();
  showControls();
}

function resumeRun() {
  run.t0 = performance.now();
  run.paused = false;
  if (run.it.click) metro.start(tempo.get());
  showControls();
}

// Stop. `ended`: the countdown ran out — a ping and "Time" say so.
function stopRun(ended = false) {
  if (!run) return;
  const secs = elapsed();
  const { it } = run;
  clearInterval(run.tick);
  metro.stop();
  run.wake?.release().catch(() => {});
  run = null;
  // The time played, for the journal's days (nothing asked).
  logRun(it, { bpm: it.click ? tempo.get() : null, secs }).then(e => e && reload());
  lastSecs = secs;
  $$('#beats i').forEach(el => el.classList.remove('on'));
  showControls();
  timeUp = ended;
  if (ended) playPing(0);
  showClock();
}

$('#go').addEventListener('click', () => (!run ? startRun() : run.paused ? resumeRun() : pauseRun()));
$('#stop').addEventListener('click', () => stopRun());

// His verdict, any time — mid-run, after it, without one: passed at the
// tempo on screen, or not yet. Several in a row (140 ✓, then 150) is fine.
async function verdict(pass) {
  const it = current();
  if (!it) return;
  await logResult(it, { pass, bpm: it.click ? tempo.get() : null, secs: elapsed(), note: $('#note').value.trim() });
  $('#note').value = '';
  await reload();
  runSync();
}
$('#pass').addEventListener('click', () => verdict(true));
$('#notYet').addEventListener('click', () => verdict(false));

// --- Tapping and dragging rows.
$('#items').addEventListener('click', e => {
  const row = e.target.closest('.row');
  if (row && !e.target.closest('.grip')) open(row.dataset.id);
});
$('#back').addEventListener('click', () => {
  if (run) stopRun();
  document.body.classList.remove('itemview');
});

// Drag by the grip: the row follows the finger, swapping past each row's
// middle; the order is saved on release.
let drag = null;                                  // {row, y0}
$('#items').addEventListener('pointerdown', e => {
  const grip = e.target.closest('.grip');
  if (!grip) return;
  const row = grip.closest('.row');
  drag = { row, y0: e.clientY };
  row.classList.add('dragging');
  grip.setPointerCapture(e.pointerId);
  e.preventDefault();
});
$('#items').addEventListener('pointermove', e => {
  if (!drag) return;
  const { row } = drag;
  row.style.transform = `translateY(${e.clientY - drag.y0}px)`;
  const prev = row.previousElementSibling, next = row.nextElementSibling;
  const mid = el => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; };
  if (prev && e.clientY < mid(prev)) {
    const h = prev.getBoundingClientRect().height;
    row.parentNode.insertBefore(row, prev);
    drag.y0 -= h;
  } else if (next && e.clientY > mid(next)) {
    const h = next.getBoundingClientRect().height;
    row.parentNode.insertBefore(next, row);
    drag.y0 += h;
  }
  row.style.transform = `translateY(${e.clientY - drag.y0}px)`;
});
const endDrag = () => {
  if (!drag) return;
  drag.row.classList.remove('dragging');
  drag.row.style.transform = '';
  drag = null;
  const order = [...$$('#items .row')].map(r => r.dataset.id);
  const before = items.map(i => i.id).join();
  items.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  if (items.map(i => i.id).join() !== before) commit();
  renderList();
};
$('#items').addEventListener('pointerup', endDrag);
$('#items').addEventListener('pointercancel', endDrag);

// --- The editor: add (＋) or edit (✎) an item.
let editing = null;                               // the item being edited, or null for a new one
let edMinutes = 0, edClick = true;
$('#edMinutes').innerHTML = MINUTES.map(m => `<button type="button" data-min="${m}">${m ? `${m} min` : 'Count up'}</button>`).join('');
function edShow() {
  $$('#edMinutes button').forEach(b => b.classList.toggle('on', Number(b.dataset.min) === edMinutes));
  $$('#edClick button').forEach(b => b.classList.toggle('on', (b.dataset.click === '1') === edClick));
}
$('#edMinutes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { edMinutes = Number(b.dataset.min); edShow(); } });
$('#edClick').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { edClick = b.dataset.click === '1'; edShow(); } });

function openEditor(it) {
  editing = it;
  $('#edHead').textContent = it ? 'Edit exercise' : 'New exercise';
  $('#edTitle').value = it?.title || '';
  $('#edNotes').value = it?.notes || '';
  $('#edGoal').value = it?.goal || '';
  edMinutes = it ? it.minutes : 10;
  edClick = it ? it.click : true;
  $('#edDelete').hidden = !it;
  edShow();
  $('#editor').showModal();
  $('#edTitle').focus();
}
$('#add').addEventListener('click', () => openEditor(null));
$('#itEdit').addEventListener('click', () => current() && openEditor(current()));
$('#edCancel').addEventListener('click', () => $('#editor').close());
$('#edForm').addEventListener('submit', e => {
  e.preventDefault();
  const title = $('#edTitle').value.trim();
  if (!title) return;
  const fields = { title, notes: $('#edNotes').value.trim(), minutes: edMinutes, click: edClick, goal: Number($('#edGoal').value) || null };
  if (editing) Object.assign(editing, normalise({ ...editing, ...fields }));
  else {
    const it = normalise({ id: newId(), bpm: current()?.bpm || 80, ...fields });
    items.push(it);
    openId = it.id;
  }
  commit();
  $('#editor').close();
  open(openId);
});
$('#edDelete').addEventListener('click', () => {
  if (!editing || !confirm(`Delete "${editing.title}"? Its results stay in the journal.`)) return;
  items = items.filter(i => i !== editing);
  if (openId === editing.id) { openId = null; document.body.classList.remove('itemview'); }
  commit();
  $('#editor').close();
  renderList();
  renderItem();
});

// --- The journal, read again after any change; every view redrawn.
async function reload() {
  events = await journal();
  results = events.filter(isVerdict);
  renderList();
  renderItem();
  renderJournal();
}

// --- Tabs.
$$('.tabs button').forEach(b => b.addEventListener('click', () => {
  $$('.tabs button').forEach(x => x.classList.toggle('active', x === b));
  for (const t of ['program', 'journal', 'settings']) $(`#${t}View`).hidden = b.dataset.tab !== t;
  if (b.dataset.tab === 'journal') renderJournal();
}));

// --- Journal (journal.js): Exercises | Days, Program | Everything, a range;
// a tap on an exercise opens it big. The choices stay on this device.
const J_KEY = 'woodshed.v2.journalView';
let jv = { view: 'ex', all: false, range: '3m' };
try { jv = { ...jv, ...JSON.parse(localStorage.getItem(J_KEY)) }; } catch { /* none yet */ }
let jDetail = null;                               // the exercise open big
$('#jRange').innerHTML = RANGES.map(r => `<button data-range="${r.id}">${r.name}</button>`).join('');

function renderJournal() {
  if ($('#journalView').hidden) return;
  $$('#jView button').forEach(b => b.classList.toggle('on', b.dataset.view === jv.view));
  $$('#jAll button').forEach(b => b.classList.toggle('on', (b.dataset.all === '1') === jv.all));
  $$('#jRange button').forEach(b => b.classList.toggle('on', b.dataset.range === jv.range));
  $('#jAll').hidden = jv.view !== 'ex' || !!jDetail;
  $('#jView').hidden = !!jDetail;
  const shown = inRange(events, jv.range);
  const body = $('#jBody');
  const w = Math.floor(body.clientWidth);
  if (jDetail) {
    const row = exerciseRows(shown, items, true).find(r => r.id === jDetail)
      || { id: jDetail, title: items.find(i => i.id === jDetail)?.title || '', goal: null, verdicts: [] };
    body.innerHTML = detailHTML(row, w);
    $('#jBack').addEventListener('click', () => { jDetail = null; renderJournal(); });
  } else if (jv.view === 'ex') {
    // Landscape: the timeline beside the name; portrait: on a line of its own, full width.
    const portrait = matchMedia('(orientation: portrait)').matches;
    body.innerHTML = exercisesHTML(exerciseRows(shown, items, jv.all), portrait ? w - 8 : Math.max(80, Math.min(260, w - 300)));
  } else body.innerHTML = daysHTML(shown);
}
function setJ(change) {
  jv = { ...jv, ...change };
  try { localStorage.setItem(J_KEY, JSON.stringify(jv)); } catch { /* blocked */ }
  renderJournal();
}
$('#jView').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setJ({ view: b.dataset.view }); });
$('#jAll').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setJ({ all: b.dataset.all === '1' }); });
$('#jRange').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setJ({ range: b.dataset.range }); });
$('#jBody').addEventListener('click', e => {
  const row = e.target.closest('.jrow');
  if (row) { jDetail = row.dataset.id; renderJournal(); }
});
addEventListener('resize', () => renderJournal());

// --- Sync (the old app's sync.js: the journal as v2/<day>.json, the list
// as v2/program.json, both ways).
function showSyncStatus(res) {
  const el = $('#syncStatus');
  const ss = syncState();
  if (!syncConfig().repo) { el.textContent = 'Off — add the private repo and a token to back up and share with your other devices.'; el.className = 'small-note'; return; }
  const bad = res ? !res.ok : !!ss.error;
  const when = ss.last ? new Date(ss.last).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : 'never';
  el.textContent = bad ? (res?.message || ss.error) : `Synced ${when}.`;
  el.className = bad ? 'small-note bad' : 'small-note';
}
async function runSync() {
  const res = await sync();
  if (res.off) return;
  showSyncStatus(res);
  if (res.pulled?.includes(PROGRAM_KEY) && !run) {
    items = loadProgram();                        // changed on another device
    if (!current()) openId = null;
  }
  if (res.added || res.pulled?.length) await reload();
}
$('#syncRepo').value = syncConfig().repo;
$('#syncToken').value = syncConfig().token;
$('#syncSave').addEventListener('click', () => {
  setSyncConfig($('#syncRepo').value, $('#syncToken').value);
  $('#syncStatus').textContent = 'Syncing…';
  runSync();
});

// --- Start.
(async () => {
  if (!current()) openId = null;
  await reload();
  showSyncStatus();
  requestPersistence();
  runSync();
})();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('../sw.js');
