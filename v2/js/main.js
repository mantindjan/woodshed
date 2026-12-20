// Woodshed v2 — the shell (docs/v2.md): Program | Exercises | Journal | Settings.
//
// Program: his list (program.js) — free items and library exercises added
// with ★ — dragged into order by the grip.
// Exercises: the library (library.js, dashboard.js) — a tile per set, a tap
// zooms into its exercises, ＋ New adds a scale or arpeggio from the menus,
// or a cell (the cell editor); an exercise plays from there or goes into
// the program. Under a library exercise, a drone if he wants one (drone.js):
// none, its root, or its chord, following the cue.
// Either way one PANEL runs what's open: its cue if it has one (the key,
// the chord, chord + degree — the smallest visual it needs), the beat,
// the time in the corner, pause — and his verdict, any time: ✓ passed at
// the tempo, or not yet, with an optional note. That's the journal entry.
// Journal: what he's done (journal.js).
// Settings: GitHub sync (the same repo and token as the old app — one
// site, one localStorage) and the way back to the games.

import { mountTempo } from '../../js/tempo.js';
import { playPing } from '../../js/audio.js';
import { sync, syncConfig, setSyncConfig, syncState } from '../../js/sync.js';
import { requestPersistence } from '../../js/events.js';
import { createMetronome } from './metronome.js';
import { MINUTES, PROGRAM_KEY, loadProgram, saveProgram, normalise, newId, logResult, logRun, logKey, journal, isVerdict } from './program.js';
import { RANGES, inRange, exerciseRows, exercisesHTML, detailHTML, daysHTML } from './journal.js';
import { SETS, LIBRARY_KEY, SCALE_MENU, SCALE_PATTERNS, ARP_QUALITIES, ARP_PATTERNS, KEY_PATHS, TEST_PATHS, DEFAULT_PATH, DRONES,
         exerciseOf, scaleId, arpId, loadLibrary, saveLibrary, setExercises, settingsOf, cueSteps, cueHTML, droneOf,
         CELLS_KEY, loadCells, saveCells, useCells, cellById, cellAutoName, newCellId } from './library.js';
import { setDrone, stopDrone, droneNotes, HORNS, HORN_KEY, horn } from './drone.js';
import { CELL_DEGREES } from '../../js/celllib.js';
import { QUALITY_ORDER, QUALITY_NAME, degreeLabel } from '../../js/music.js';
import { standing, tilesHTML, setListHTML } from './dashboard.js';

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const OPEN_KEY = 'woodshed.v2.open';           // the program item open last (this device only)
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

let tab = 'program';
let items = loadProgram();
let openId = null;                             // the program item open
let lib = loadLibrary();
let cells = loadCells();                       // his cells (v2's list)
useCells(cells);
let libSet = null;                             // the set zoomed into (Exercises)
let libItem = null;                            // the library exercise open, as an item (libItemFor)
let showRetired = false;
let events = [];                               // every v2 event, newest first
let results = [];                              // the verdicts among them
try { openId = localStorage.getItem(OPEN_KEY); } catch { /* blocked */ }
// What the panel runs: the open program item, or the open library exercise.
const current = () => (tab === 'exercises' ? libItem : items.find(i => i.id === openId) || null);

// A library exercise as an item: its recipe's title, its own settings.
function libItemFor(id) {
  const ex = exerciseOf(id);
  if (!ex) return null;
  const s = settingsOf(lib, id);
  return { id, ex: id, lib: true, title: ex.title, notes: s.notes, minutes: s.minutes, click: true, bpm: s.bpm, goal: s.goal,
           path: s.path, drone: s.drone };
}

// --- Saving: here, then a sync a moment later (edits come in bursts).
let syncSoon = null;
const syncLater = () => { clearTimeout(syncSoon); syncSoon = setTimeout(runSync, 2000); };
function commit() { saveProgram(items); syncLater(); }
function saveLib() { saveLibrary(lib); syncLater(); }
// An item's change kept where it lives: the program, or the library's settings.
function persist(it) {
  if (!it.lib) return commit();
  lib.settings[it.id] = { bpm: it.bpm, goal: it.goal, minutes: it.minutes, path: it.path, notes: it.notes, drone: it.drone };
  saveLib();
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
const setName = id => SETS.find(s => s.id === exerciseOf(id)?.set)?.name;

// --- The program list.
function renderList() {
  const last = new Map();
  for (const e of results) if (!last.has(e.item)) last.set(e.item, e);
  $('#items').innerHTML = items.length ? items.map(it => {
    const e = last.get(logKey(it));
    const sub = [it.ex ? setName(it.ex) : '', mins(it.minutes), it.goal ? `goal ${it.goal}` : ''].filter(Boolean).join(' · ');
    const right = !e ? '<div class="last">—<small>new</small></div>'
      : e.result === 'pass' ? `<div class="last pass">${e.bpm ? `${e.bpm} ` : ''}✓<small>${ago(e.t)}</small></div>`
      : `<div class="last not">${e.bpm ? `${e.bpm} ` : ''}not yet<small>${ago(e.t)}</small></div>`;
    return `<li class="row${it.id === openId ? ' open' : ''}" data-id="${it.id}"><div class="grip" aria-label="Drag to reorder">⋮⋮</div>` +
           `<div class="what"><b>${esc(it.title)}</b><span>${sub}</span></div>${right}</li>`;
  }).join('') : '<li class="empty">Nothing here yet. Add what you\'re working on — long tones, a tune — or ★ an exercise from Exercises.</li>';
  const total = items.reduce((a, it) => a + it.minutes, 0);
  $('#count').textContent = items.length ? `${items.length} item${items.length === 1 ? '' : 's'}${total ? ` · ~${total} min` : ''}` : '';
}

// --- The panel.
const tempo = mountTempo($('#tempo'), { value: 80, onChange: bpm => {
  const it = current();
  if (it) { it.bpm = bpm; persist(it); }
  metro.setBpm(bpm);
  $('#pass').textContent = passLabel();
} });
const passLabel = () => (current()?.click ? `✓ Passed at ${tempo.get()}` : '✓ Passed');
$('#pathSel').innerHTML = TEST_PATHS.map(id => `<option value="${id}">${KEY_PATHS[id].name}</option>`).join('');
const DRONE_NAME = { none: 'No drone', root: 'Root drone', chord: 'Chord drone' };
$('#droneSel').innerHTML = DRONES.map(d => `<option value="${d}">${DRONE_NAME[d]}</option>`).join('');

// The panel lives in the tab on screen: the Program's, or the set's.
function placePanel() {
  const home = tab === 'exercises' ? $('#setView') : $('#programView');
  if ($('#item').parentNode !== home) home.appendChild($('#item'));
}

function renderItem() {
  const it = current();
  $('#pick').hidden = !!it;
  $('#pick').textContent = tab === 'exercises' ? 'Pick an exercise.' : 'Pick an exercise, or add one.';
  for (const id of ['#itTop', '#itNotes', '#itStage', '#itStrip', '#verdict', '#itHist']) $(id).hidden = !it;
  const ex = it?.ex ? exerciseOf(it.ex) : null;
  if (!it) return;
  $('#itTitle').textContent = it.title;
  $('#itNotes').textContent = it.notes;
  $('#tempo').hidden = !it.click;
  $('#noClick').hidden = it.click;
  $('#beats').hidden = !it.click;
  $('#bigClock').hidden = it.click || !!ex;
  $('#clock').hidden = !it.click && !ex;
  // A library exercise: its key path (not Degrees: random roots), ★ into the program.
  $('#pathSel').hidden = !ex || ex.set === 'degrees';
  $('#pathSel').value = it.path || DEFAULT_PATH;
  $('#droneSel').value = it.drone || 'none';
  const inProgram = it.lib && items.some(i => i.ex === it.id);
  $('#itStar').hidden = !it.lib;
  $('#itStar').disabled = inProgram;
  $('#itStar').textContent = inProgram ? '★' : '☆';
  $('#itStar').title = inProgram ? 'In the program' : 'Add to the program';
  $('#itStar').setAttribute('aria-label', $('#itStar').title);
  $('#itRetired').hidden = !(it.lib && lib.retired.includes(it.id));
  if (!run) tempo.set(it.bpm, false);
  $('#pass').textContent = passLabel();
  showClock();
  ensureCue(it, ex);
  drawCue();
  const mine = results.filter(e => e.item === logKey(it)).slice(0, 6);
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

function openLib(id) {
  if (run) stopRun();
  lastSecs = 0;
  timeUp = false;
  libItem = libItemFor(id);
  document.body.classList.add('itemview');
  renderExercises();
}

// --- The cue: the exercise's steps (library.js cueSteps), one on screen.
// Scales and arpeggios move on with "Next key ›" (or a tap on the cue) and
// say when the keys are done; Degrees and Approach move on every bar of
// the click, round and round.
let cue = null;                                   // {for, ex, path, steps, i, done}
function ensureCue(it, ex) {
  const key = ex ? `${logKey(it)}|${it.path || DEFAULT_PATH}` : null;
  if (!ex) { cue = null; return; }
  if (cue?.for === key) return;
  const path = it.path || DEFAULT_PATH;
  cue = { for: key, ex, path, steps: cueSteps(ex, path), i: 0, done: false };
}
function drawCue() {
  $('#cue').hidden = !cue;
  $('#itStage').classList.toggle('has-cue', !!cue);
  $('#itOpts').hidden = !cue;
  $('#nextKey').hidden = $('#cueCount').hidden = !cue || cue.ex.advance !== 'tap';
  if (!cue) return;
  const n = cue.steps.length;
  $('#cue').innerHTML = cue.done
    ? `<div class="cue-done">All ${n} keys ✓<small>Next key › goes round again</small></div>`
    : cueHTML(cue.ex, cue.steps[cue.i], cue.steps[cue.i + 1]);
  $('#cueCount').textContent = cue.done ? '' : `${cue.i + 1}/${n}`;
}
function advanceCue() {
  if (!cue) return;
  advanceStep();
  drawCue();
  applyDrone();
}
function advanceStep() {
  if (cue.ex.advance === 'tap') {
    if (cue.done) { cue.steps = cueSteps(cue.ex, cue.path, cue.steps[cue.steps.length - 1].key); cue.i = 0; cue.done = false; }
    else if (cue.i + 1 >= cue.steps.length) cue.done = true;
    else cue.i++;
  } else {
    cue.i++;
    // Round and round: the next pass joins on before this one runs out.
    if (cue.i >= cue.steps.length - 1) cue.steps.push(...cueSteps(cue.ex, cue.path, cue.steps[cue.steps.length - 1].key));
  }
}

// The drone follows the cue while a run plays (not paused); none when the
// keys are done, or when he wants none.
function applyDrone() {
  const it = current();
  if (!run || run.paused || !cue || cue.done || !it || (it.drone || 'none') === 'none') return stopDrone();
  const d = droneOf(cue.ex, cue.steps[cue.i]);
  setDrone(droneNotes(it.drone, d.root, d.quality));
}
$('#nextKey').addEventListener('click', advanceCue);
$('#cue').addEventListener('click', () => cue?.ex.advance === 'tap' && advanceCue());
$('#pathSel').addEventListener('change', e => {
  const it = current();
  if (!it) return;
  it.path = e.target.value;
  persist(it);
  renderItem();
  applyDrone();
});
$('#droneSel').addEventListener('change', e => {
  const it = current();
  if (!it) return;
  it.drone = e.target.value;
  persist(it);
  applyDrone();
});

// --- A run: the timer and (if on) the metronome. Start → Pause / Stop;
// paused, ▶ carries on (the click and the clock both hold).
let run = null;                                   // {t0, acc, paused, it, tick, wake, skip}
let lastSecs = 0;                                 // the last run's length, for the journal
let timeUp = false;                               // the countdown ran out: "Time" stays up
const metro = createMetronome({ onBeat: b => {
  $$('#beats i').forEach((el, i) => el.classList.toggle('on', i === b));
  // A bar-by-bar cue moves on at each bar's 1 — not the first one after
  // Start or Go on: that bar plays what's on screen.
  if (b === 0 && run && cue?.ex.advance === 'bar') {
    if (run.skip) run.skip = false;
    else advanceCue();
  }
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
  run = { t0: performance.now(), acc: 0, paused: false, it, skip: true };
  if (it.click) metro.start(tempo.get());
  applyDrone();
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
  stopDrone();
  $$('#beats i').forEach(el => el.classList.remove('on'));
  showClock();
  showControls();
}

function resumeRun() {
  run.t0 = performance.now();
  run.paused = false;
  run.skip = true;
  if (run.it.click) metro.start(tempo.get());
  applyDrone();
  showControls();
}

// Stop. `ended`: the countdown ran out — a ping and "Time" say so.
function stopRun(ended = false) {
  if (!run) return;
  const secs = elapsed();
  const { it } = run;
  clearInterval(run.tick);
  metro.stop();
  stopDrone();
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

// ★: a library exercise into the program, with its settings.
$('#itStar').addEventListener('click', () => {
  const it = current();
  if (!it?.lib || items.some(i => i.ex === it.id)) return;
  items.push(normalise({ id: newId(), ex: it.id, title: it.title, notes: it.notes, minutes: it.minutes, click: true,
                         bpm: it.bpm, goal: it.goal, path: it.path, drone: it.drone }));
  commit();
  renderList();
  renderItem();
});
$('#itRetired').addEventListener('click', () => {
  const it = current();
  if (!it?.lib) return;
  lib.retired = lib.retired.filter(id => id !== it.id);
  saveLib();
  renderExercises();
});

// --- Tapping and dragging program rows.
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

// --- The editor: add (＋) or edit (✎). A library exercise's title is its
// recipe's (fixed); its ✎ retires it instead of deleting — or deletes one
// of his own he never played (nothing to keep).
let editing = null;                               // the item being edited, or null for a new one
let edMinutes = 0, edClick = true;
$('#edMinutes').innerHTML = MINUTES.map(m => `<button type="button" data-min="${m}">${m ? `${m} min` : 'Count up'}</button>`).join('');
function edShow() {
  $$('#edMinutes button').forEach(b => b.classList.toggle('on', Number(b.dataset.min) === edMinutes));
  $$('#edClick button').forEach(b => b.classList.toggle('on', (b.dataset.click === '1') === edClick));
}
$('#edMinutes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { edMinutes = Number(b.dataset.min); edShow(); } });
$('#edClick').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { edClick = b.dataset.click === '1'; edShow(); } });
const played = id => events.some(e => e.item === id);

function openEditor(it) {
  editing = it;
  $('#edHead').textContent = it ? 'Edit exercise' : 'New exercise';
  $('#edTitle').value = it?.title || '';
  const isCell = !!it?.lib && exerciseOf(it.id)?.set === 'cells';
  $('#edTitle').disabled = !!it?.ex && !isCell;     // a cell's name is his; a recipe's is built
  $('#edCell').hidden = !isCell;
  $('#edNotes').value = it?.notes || '';
  $('#edGoal').value = it?.goal || '';
  edMinutes = it ? it.minutes : 10;
  edClick = it ? it.click : true;
  $('#edClickRow').hidden = !!it?.ex;               // a library exercise keeps its click
  $('#edDelete').hidden = !it || (it.lib && lib.retired.includes(it.id));
  $('#edDelete').textContent = !it?.lib ? (it?.ex ? 'Remove' : 'Delete')
    : !exerciseOf(it.id).builtin && !played(it.id) ? 'Delete' : 'Retire';
  edShow();
  $('#editor').showModal();
  if (!it?.ex) $('#edTitle').focus();
}
$('#add').addEventListener('click', () => openEditor(null));
$('#itEdit').addEventListener('click', () => current() && openEditor(current()));
$('#edCancel').addEventListener('click', () => $('#editor').close());
$('#edForm').addEventListener('submit', e => {
  e.preventDefault();
  const cell = editing?.lib && exerciseOf(editing.id)?.set === 'cells' ? cellById(exerciseOf(editing.id).cell.id) : null;
  const title = editing?.ex && !cell ? editing.title : $('#edTitle').value.trim();
  if (!title) return;
  const fields = { title, notes: $('#edNotes').value.trim(), minutes: edMinutes, click: editing?.ex ? true : edClick,
                   goal: Number($('#edGoal').value) || null };
  $('#editor').close();
  if (editing?.lib) {
    if (cell && cell.name !== title) {
      cell.name = title;
      saveCellsNow();
      for (const i of items) if (i.ex === editing.id) i.title = title;
      commit();
    }
    Object.assign(editing, fields);
    persist(editing);
    return renderExercises();
  }
  if (editing) Object.assign(editing, normalise({ ...editing, ...fields }));
  else {
    const it = normalise({ id: newId(), bpm: current()?.bpm || 80, ...fields });
    items.push(it);
    openId = it.id;
  }
  commit();
  open(openId);
});
$('#edDelete').addEventListener('click', () => {
  if (!editing) return;
  if (editing.lib) {
    const id = editing.id;
    const del = !exerciseOf(id).builtin && !played(id);
    if (!confirm(del ? `Delete "${editing.title}"?` : `Retire "${editing.title}"? It leaves the list; its history stays, and Retired brings it back.`)) return;
    if (del && exerciseOf(id).set === 'cells') { cells = cells.filter(c => `cells:${c.id}` !== id); saveCellsNow(); }
    else if (del) lib.custom = lib.custom.filter(x => x !== id);
    else lib.retired = [...new Set([...lib.retired, id])];
    saveLib();
    libItem = null;
    document.body.classList.remove('itemview');
    $('#editor').close();
    return renderExercises();
  }
  if (!confirm(`${editing.ex ? 'Remove' : 'Delete'} "${editing.title}"${editing.ex ? ' from the program' : ''}? Its results stay in the journal.`)) return;
  items = items.filter(i => i !== editing);
  if (openId === editing.id) { openId = null; document.body.classList.remove('itemview'); }
  commit();
  $('#editor').close();
  renderList();
  renderItem();
});

// --- Exercises: the dashboard (a tile per set), a tap zooms into the set.
function renderExercises() {
  if (tab !== 'exercises') return;
  const stand = standing(results);
  $('#tiles').hidden = !!libSet;
  $('#setView').hidden = !libSet;
  if (!libSet) {
    const perSet = Object.fromEntries(SETS.map(s => [s.id, setExercises(s.id, lib).live]));
    $('#tiles').innerHTML = tilesHTML(perSet, stand);
    return;
  }
  const set = SETS.find(s => s.id === libSet);
  const { live, retired } = setExercises(libSet, lib);
  $('#xName').textContent = set.name;
  $('#xNew').hidden = !['scales', 'arpeggios', 'cells'].includes(libSet);
  const goals = Object.fromEntries(Object.entries(lib.settings).map(([id, s]) => [id, Number(s.goal) || null]));
  $('#xlist').innerHTML = setListHTML(live, retired, stand, { openId: libItem?.id, showRetired, goals });
  placePanel();
  renderItem();
}
$('#tiles').addEventListener('click', e => {
  const t = e.target.closest('.tile');
  if (!t || t.disabled) return;
  libSet = t.dataset.set;
  libItem = null;
  showRetired = false;
  renderExercises();
  // Zoom in from the tile tapped.
  const r = t.getBoundingClientRect(), v = $('#setView').getBoundingClientRect();
  $('#setView').style.transformOrigin = `${r.left + r.width / 2 - v.left}px ${r.top + r.height / 2 - v.top}px`;
  $('#setView').classList.remove('zoom');
  void $('#setView').offsetWidth;                 // restart the animation
  $('#setView').classList.add('zoom');
});
$('#xBack').addEventListener('click', () => {
  if (run) stopRun();
  libSet = null;
  libItem = null;
  document.body.classList.remove('itemview');
  renderExercises();
});
$('#xlist').addEventListener('click', e => {
  if (e.target.closest('#showRetired')) { showRetired = !showRetired; return renderExercises(); }
  const row = e.target.closest('.xrow');
  if (row) openLib(row.dataset.ex);
});

// ＋ New: a scale (scale × pattern) or an arpeggio (quality × pattern) from
// the menus. One that exists already just opens (back from Retired if it was).
let nx = {};
function chipsHTML(menu) { return Object.entries(menu).map(([id, m]) => `<button type="button" data-id="${id}">${m.name}</button>`).join(''); }
$('#xNew').addEventListener('click', () => {
  if (libSet === 'cells') return openCellEditor(null);
  const scales = libSet === 'scales';
  $('#nxHead').textContent = scales ? 'New scale exercise' : 'New arpeggio exercise';
  $('#nxA').innerHTML = scales ? chipsHTML(SCALE_MENU)
    : chipsHTML(Object.fromEntries(ARP_QUALITIES.map(q => [q, { name: exerciseOf(arpId(q, 'mastery')).group }])));
  $('#nxB').innerHTML = chipsHTML(scales ? SCALE_PATTERNS : ARP_PATTERNS);
  nx = { a: null, b: null };
  nxShow();
  $('#newEx').showModal();
});
function nxShow() {
  $$('#nxA button').forEach(b => b.classList.toggle('on', b.dataset.id === nx.a));
  $$('#nxB button').forEach(b => b.classList.toggle('on', b.dataset.id === nx.b));
  const id = nx.a && nx.b ? (libSet === 'scales' ? scaleId(nx.a, nx.b) : arpId(nx.a, nx.b)) : null;
  $('#nxName').textContent = id ? exerciseOf(id).title : 'Pick one of each.';
  $('#nxAdd').disabled = !id;
}
$('#nxA').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { nx.a = b.dataset.id; nxShow(); } });
$('#nxB').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { nx.b = b.dataset.id; nxShow(); } });
$('#nxCancel').addEventListener('click', () => $('#newEx').close());
$('#nxForm').addEventListener('submit', e => {
  e.preventDefault();
  if (!nx.a || !nx.b) return;
  const id = libSet === 'scales' ? scaleId(nx.a, nx.b) : arpId(nx.a, nx.b);
  if (!exerciseOf(id).builtin && !lib.custom.includes(id)) lib.custom.push(id);
  lib.retired = lib.retired.filter(x => x !== id);
  saveLib();
  $('#newEx').close();
  openLib(id);
});

// --- The cell editor: a name, the chord quality, 4 notes — each a degree
// and its octave (▼ below the root's, ● the root's, ▲ above). Changing the
// notes of a cell he has played makes a new cell (the old one keeps its
// history); a new name only renames.
function saveCellsNow() { saveCells(cells); useCells(cells); syncLater(); }
let ce = null;                                    // {id?, name, quality, notes}
$('#ceQ').innerHTML = QUALITY_ORDER.map(q => `<button type="button" data-q="${q}">${QUALITY_NAME[q]}</button>`).join('');
$('#ceNotes').innerHTML = [0, 1, 2, 3].map(i => `<div class="ceslot" data-i="${i}"><span>${'abcd'[i]}</span>` +
  `<select aria-label="Note ${'abcd'[i]}">${CELL_DEGREES.map(d => `<option value="${d}">${degreeLabel(d)}</option>`).join('')}</select>` +
  `<div class="chips">${[[-1, '▼'], [0, '●'], [1, '▲']].map(([o, t]) => `<button type="button" data-oct="${o}">${t}</button>`).join('')}</div></div>`).join('');
function ceShow() {
  $$('#ceQ button').forEach(b => b.classList.toggle('on', b.dataset.q === ce.quality));
  $$('#ceNotes .ceslot').forEach((slot, i) => {
    slot.querySelector('select').value = ce.notes[i].deg;
    slot.querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.oct) === ce.notes[i].oct));
  });
  $('#cePreview').textContent = cellAutoName(ce);
}
function openCellEditor(cell) {
  if ($('#editor').open) $('#editor').close();
  ce = cell ? { id: cell.id, name: cell.name, quality: cell.quality, notes: cell.notes.map(n => ({ ...n })) }
    : { name: '', quality: '7', notes: [{ deg: '5', oct: -1 }, { deg: '1', oct: 0 }, { deg: '3', oct: 0 }, { deg: '5', oct: 0 }] };
  $('#ceHead').textContent = cell ? 'Edit cell' : 'New cell';
  $('#ceName').value = ce.name;
  ceShow();
  $('#cellEd').showModal();
}
$('#edCell').addEventListener('click', () => openCellEditor(exerciseOf(editing.id).cell));
$('#ceQ').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { ce.quality = b.dataset.q; ceShow(); } });
$('#ceNotes').addEventListener('change', e => { const s = e.target.closest('.ceslot'); if (s) { ce.notes[s.dataset.i].deg = e.target.value; ceShow(); } });
$('#ceNotes').addEventListener('click', e => {
  const b = e.target.closest('button[data-oct]');
  if (b) { ce.notes[b.closest('.ceslot').dataset.i].oct = Number(b.dataset.oct); ceShow(); }
});
$('#ceCancel').addEventListener('click', () => $('#cellEd').close());
$('#ceForm').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#ceName').value.trim() || cellAutoName(ce);
  const old = ce.id && cells.find(c => c.id === ce.id);
  const changed = old && (old.quality !== ce.quality || JSON.stringify(old.notes) !== JSON.stringify(ce.notes));
  let cell;
  if (old && !(changed && played(`cells:${old.id}`))) cell = Object.assign(old, { name, quality: ce.quality, notes: ce.notes });
  else {
    cell = { id: newCellId(), name, quality: ce.quality, notes: ce.notes, created: Date.now() };
    cells.push(cell);
  }
  saveCellsNow();
  $('#cellEd').close();
  openLib(`cells:${cell.id}`);
});

// --- The journal, read again after any change; every view redrawn.
async function reload() {
  events = await journal();
  results = events.filter(isVerdict);
  renderList();
  if (tab === 'exercises') renderExercises(); else renderItem();
  renderJournal();
}

// --- Tabs. Leaving a tab stops what runs; the panel goes with the tab.
$$('.tabs button').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.tab === tab) return;
  if (run) stopRun();
  tab = b.dataset.tab;
  $$('.tabs button').forEach(x => x.classList.toggle('active', x === b));
  for (const t of ['program', 'exercises', 'journal', 'settings']) $(`#${t}View`).hidden = tab !== t;
  document.body.classList.remove('itemview');
  placePanel();
  if (tab === 'exercises') renderExercises();
  else if (tab === 'program') renderItem();
  else if (tab === 'journal') renderJournal();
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
      || { id: jDetail, title: items.find(i => logKey(i) === jDetail)?.title || exerciseOf(jDetail)?.title || '', goal: null, verdicts: [] };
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
// as v2/program.json and the library as v2/library.json, both ways).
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
  if (!run && res.pulled?.includes(PROGRAM_KEY)) {
    items = loadProgram();                        // changed on another device
    if (!items.some(i => i.id === openId)) openId = null;
  }
  if (!run && res.pulled?.includes(CELLS_KEY)) {
    cells = loadCells();
    useCells(cells);
    if (libItem && !exerciseOf(libItem.id)) libItem = null;
  }
  if (!run && res.pulled?.includes(LIBRARY_KEY)) {
    lib = loadLibrary();
    if (libItem) libItem = libItemFor(libItem.id);
  }
  if (res.added || res.pulled?.length) await reload();
}
// The instrument: the drone sounds concert pitch under written keys.
$('#hornSel').innerHTML = Object.entries(HORNS).map(([id, h]) => `<option value="${id}">${h.name}</option>`).join('');
$('#hornSel').value = horn();
$('#hornSel').addEventListener('change', e => { try { localStorage.setItem(HORN_KEY, e.target.value); } catch { /* blocked */ } });

$('#syncRepo').value = syncConfig().repo;
$('#syncToken').value = syncConfig().token;
$('#syncSave').addEventListener('click', () => {
  setSyncConfig($('#syncRepo').value, $('#syncToken').value);
  $('#syncStatus').textContent = 'Syncing…';
  runSync();
});

// --- Start.
(async () => {
  if (!items.some(i => i.id === openId)) openId = null;
  await reload();
  showSyncStatus();
  requestPersistence();
  runSync();
})();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('../sw.js');
