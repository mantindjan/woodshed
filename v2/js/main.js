// Woodshed v2 — the shell (docs/v2.md): five tabs, as icons — Program,
// Exercises, Journal, Tools, Settings.
//
// Program: his list (program.js) — items of five kinds (free, metronome,
// drone, drone sequence, from the library), dragged into order by the grip.
// Exercises: the library (library.js, dashboard.js) — a tile per set, a tap
// zooms into its exercises, ＋ New adds a scale or arpeggio from the menus,
// or a cell (the cell editor, with ▶ Listen).
// Tools: a metronome and a cycle (the drone along a key path) — nothing
// logged.
// One PANEL runs what's open in any of them: its cue if it has one (the
// key, the chord, chord + degree), the drone (drone.js),
// the beat, the time in the corner (the length chosen at Start), pause —
// and his verdict, any time: ✓ passed at the tempo, or not yet, with a
// note. That's the journal entry (journal.js).
// Settings: GitHub sync (the same repo and token as the old app), his sax
// (the drone's concert pitch), an electric one if he has it (horn/, kept
// apart: the app is for any sax), the way back to the games.

import { mountTempo } from './tempo.js';
import { loadPiano, playPiano, playWipe, playPing, playBrum, playChord, playChordOnBass, playNoteOver, loadTrio, playPreview, initAudio, click, audioTimeAt, renderLine, playLine, stopAll } from './audio.js';
import { lineOf, cycleOf } from './lines.js';
import { readRun, readHTML } from './read.js';
import { ANSWER_SECS, DEFAULT_SECS, saxHTML, otherHTML, noteAt, chordTones, questionNames, walkHome, stepsHome, stepOf, scaleHTML, nameNotes, markDegree, padHTML, questionHTML, namingHTML, hearingHTML, heardHTML, toldHTML, newDeck, startQuiz, score, scoreText, KEY_LAST, keyScoresHTML, missedHTML, MIX_LAST, mixHTML } from './quiz.js';
import { OTHER, PITCH_ID, HANDS_ID, SING_ID, BLIND_SECS, middleOf, referenceSet, pitchPlan, count, nextNote, isBlind, questionsIn, pitchDeck, soundOf, octavesOf, doName, planWords, roundWords, whereHTML, STEP_NAME, pitchTold } from './pitch.js';
import { LOOP_MIN, handsPlan, makeSession, playSession } from './handsfree.js';
import { startSinging, dialHTML, moveDial, toldText, onNote, firstTries, voiceOf } from './sing.js';
import { GAPS, DEFAULT_GAP, canWhisper, callSteps, startCalls } from './calls.js';
import { sync, syncConfig, setSyncConfig, syncState } from './sync.js';
import { requestPersistence, takeJournalFromV1 } from './events.js';
import { CELL_DEGREES, noteSemis } from './celllib.js';
import { chordHTML, noteHTML } from './notation.js';
import { NOTES, concertPc, pc, DEG_SEMI, QUALITY_ORDER, QUALITY_NAME, degreeLabel } from './music.js';
import { createMetronome } from './metronome.js';
import { MINUTES, KINDS, KIND_NAME, PROGRAM_KEY, loadProgram, saveProgram, normalise, newId, MIN_RUN_S, logResult, logRun, logKey, journal, isVerdict, eventKey, editEvents, setDayTime } from './program.js';
import { RANGES, inRange, timeByDay, sameDay, minsOf, ago, exerciseRows, exercisesHTML, detailHTML, daysHTML, minutesByDay, minutesHTML, dayText, dayKey, fixAttr, timeAttr } from './journal.js';
import { ALL_KEYS, normKeys, sameKeys, keysLabel, allKeys, bestByKey, keysLeft, workingTempos } from './keys.js';
import { bestByDegree, degreesLeft } from './degrees.js';
import { SETS, LIBRARY_KEY, SCALE_MENU, SCALE_PATTERNS, ARP_QUALITIES, ARP_PATTERNS, KEY_PATHS, TEST_PATHS, DEFAULT_PATH, DRONES, patternFits,
         exerciseOf, scaleId, arpId, loadLibrary, saveLibrary, setExercises, settingsOf, cueSteps, cueHTML, hintNotes, noteIn, droneOf, itemCue, hasKeys, isQuiz, isPitch, isCalls, isHands, isSing,
         CELLS_KEY, loadCells, saveCells, useCells, cellById, cellAutoName, newCellId } from './library.js';
import { standing, tilesHTML, setListHTML } from './dashboard.js';
import { mountHorn } from './horn/horn.js';
import { mountPiano } from './piano.js';
import { setDrone, stopDrone, strike, droneNotes, HORNS, HORN_KEY, horn } from './drone.js';

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const OPEN_KEY = 'woodshed.v2.open';           // the program item open last (this device only)
const TIMER_KEY = 'woodshed.v2.timer';         // the length picked at Start, minutes (0 = count up)
const TOOLS_KEY = 'woodshed.v2.tools';         // the tools' settings (this device only)
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* blocked */ } return null; };

let tab = 'program';
let items = loadProgram();
let openId = ls(OPEN_KEY);                     // the program item open
let lib = loadLibrary();
let cells = loadCells();                       // his cells (v2's list)
useCells(cells);
let libSet = null;                             // the set zoomed into (Exercises)
let libItem = null;                            // the library exercise open, as an item (libItemFor)
let showRetired = false;
let events = [];                               // every v2 event, newest first
let results = [];                              // the verdicts among them
let timerMin = MINUTES.includes(Number(ls(TIMER_KEY))) ? Number(ls(TIMER_KEY)) : 0;
let listen = null;                             // ▶ Listen playing a line: {it, max, timers, line: {sig, buf}}

// The tools: items like the program's, kept on this device, never logged.
const TOOL_DEFAULTS = [
  { id: 'metronome', kind: 'metronome', title: 'Metronome', notes: '', bpm: 80, bpb: 4 },
  { id: 'cycle', kind: 'sequence', title: 'Cycle', notes: 'A chord along a key path, on the piano, under the click.', bpm: 100,
    key: 0, quality: '7', drone: 'chord', path: 'cycle4', bars: 1 },
];
let toolSaved = {};
try { toolSaved = JSON.parse(ls(TOOLS_KEY)) || {}; } catch { /* none yet */ }
const tools = TOOL_DEFAULTS.map(t => ({ ...normalise({ ...t, ...(toolSaved[t.id] || {}), id: t.id, kind: t.kind, title: t.title, notes: t.notes }), tool: true }));
let toolId = null;

// What the panel runs: the open program item, library exercise or tool.
const current = () => (tab === 'exercises' ? libItem : tab === 'tools' ? tools.find(t => t.id === toolId) || null
  : items.find(i => i.id === openId) || null);

// A library exercise as an item: its recipe's title, its own settings.
function libItemFor(id) {
  const ex = exerciseOf(id);
  if (!ex) return null;
  const s = settingsOf(lib, id);
  return { id, ex: id, lib: true, kind: 'library', title: ex.title, notes: s.notes, click: true, bpm: s.bpm, bpb: 4, goal: s.goal,
           path: s.path, drone: s.drone, degree: s.degree, keys: s.keys };
}
// The cue of an item: a library exercise's, a drone/sequence item's, or none.
const cueOf = it => (!it ? null : it.ex ? exerciseOf(it.ex) : itemCue(it));

// Whether an item runs on the click: a quiz (Degrees) has its own clock,
// Visualization its own beat.
const clicks = it => !!it?.click && !isQuiz(cueOf(it)) && !isCalls(cueOf(it)) && !isHands(cueOf(it)) && !isSing(cueOf(it));

// --- Saving: here, then a sync a moment later (edits come in bursts).
let syncSoon = null;
const syncLater = () => { clearTimeout(syncSoon); syncSoon = setTimeout(runSync, 2000); };
function commit() { saveProgram(items); syncLater(); }
function saveLib() { saveLibrary(lib); syncLater(); }
// An item's change kept where it lives: the program, the library's
// settings, or the tools'.
function persist(it) {
  if (it.tool) {
    toolSaved[it.id] = { bpm: it.bpm, bpb: it.bpb, key: it.key, quality: it.quality, drone: it.drone, path: it.path, bars: it.bars, keys: it.keys };
    return ls(TOOLS_KEY, JSON.stringify(toolSaved));
  }
  if (!it.lib) return commit();
  lib.settings[it.id] = { bpm: it.bpm, goal: it.goal, path: it.path, notes: it.notes, drone: it.drone, degree: it.degree, keys: normKeys(it.keys) };
  saveLib();
}

// --- When, said briefly.
const DAY = 864e5;
const dayMonth = t => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
const resultText = e => (e.result === 'pass' ? `${e.bpm ? `${e.bpm} ` : ''}✓` : `${e.bpm ? `${e.bpm} ` : ''}✗`);
// The keys a verdict went through, when not all 12 ("E♭ B♭"), else nothing.
const keysOf = e => (allKeys(e) ? '' : keysLabel(e.keys));
const setName = id => SETS.find(s => s.id === exerciseOf(id)?.set)?.name;
const QSYM = { maj7: '△', 7: '7', m7: '−', m7b5: 'ø' };
// What an item is, in a few words (the list's second line).
function kindText(it) {
  const keys = normKeys(it.keys) ? ` · ${keysLabel(it.keys)}` : '';   // picked keys, said where it's listed
  if (it.kind === 'library') return `${setName(it.ex) || 'Library'}${keys}`;
  if (it.kind === 'drone') return `Drone · ${NOTES[it.key]}${it.drone === 'chord' ? QSYM[it.quality] : ''}`;
  if (it.kind === 'sequence') return `${KEY_PATHS[it.path].name} · ${it.drone === 'root' ? 'roots' : QUALITY_NAME[it.quality]}${keys}`;
  return KIND_NAME[it.kind];
}

// Where an item that goes round the keys stands at a tempo: {best (per key,
// its best standing pass), at (per key, the tempo it's worked at), picked
// (its keys), left (those not passed at `bpm` yet)}; null for one without keys, and for a tool (nothing logged).
function standsAt(it, bpm) {
  if (!it || it.tool || !hasKeys(cueOf(it))) return null;
  const mine = results.filter(e => e.item === logKey(it)), best = bestByKey(mine);
  return { best, at: workingTempos(mine, best, leftAt[logKey(it)]), picked: normKeys(it.keys) || ALL_KEYS, left: keysLeft(best, it.keys, bpm) };
}

// The time he's put in, a line a day (newest first), where that's what there
// is to say: a free exercise (no tempo to pass at), or one never graded.
const timeOf = it => (it.kind === 'free' || !results.some(e => e.item === logKey(it))
  ? timeByDay(events.filter(e => e.item === logKey(it))) : []);

// The last day he played it: how long, and when. Every row's right side
// (boss, 2026-12-22: minutes on some, 0/12 on others, "it's not the same
// bit"). A day only graded, nothing started, has no time to say: "—".
function lastDayHTML(mine) {
  if (!mine.length) return '<div class="last">—<small>new</small></div>';
  const { t } = mine[0];
  const day = timeByDay(mine).find(d => sameDay(d.t, t));
  return `<div class="last">${day ? minsOf(day.secs) : '—'}<small>${ago(t)}</small></div>`;
}
// Visualization: where its degrees stand, the same way, at the gap picked.
function degreesAt(it, gap = callGap) {
  const ex = cueOf(it);
  if (!isCalls(ex)) return null;
  const best = bestByDegree(results.filter(e => e.item === logKey(it)), ex.degrees);
  return { best, all: ex.degrees, left: degreesLeft(best, gap) };
}
// How it stands, under its name: the keys passed at its tempo (and which
// are left when that's a few), or his latest verdict; '' before any.
const NAMED_LEFT = 4;
function standText(it, e) {
  if (!e) return '';
  const s = standsAt(it, it.bpm), d = degreesAt(it);
  if (isPitch(cueOf(it))) { const n = count(planNow().got); return `<em${n ? ' class="pass"' : ''}>${n}/12 notes</em>`; }
  if (d) return `<em${d.left.length < d.all.length ? ' class="pass"' : ''}>${d.left.length ? `${d.all.length - d.left.length}/${d.all.length} at ${callGap} s` : `${callGap} s ✓`}</em>`;
  if (!s) return `<em class="${e.result === 'pass' ? 'pass' : 'not'}">${e.bpm ? `${e.bpm} ` : ''}${e.result === 'pass' ? '✓' : 'not yet'}${keysOf(e) ? ` ${keysOf(e)}` : ''}</em>`;
  if (!s.left.length) return `<em class="pass">${it.bpm} ✓</em>`;
  const done = s.picked.length - s.left.length;
  return `<em${done ? ' class="pass"' : ''}>${done}/${s.picked.length} at ${it.bpm}</em>` +
    (done && s.left.length <= NAMED_LEFT ? ` · left: ${s.left.map(k => NOTES[k]).join(' ')}` : '');
}

// --- The program list.
function renderList() {
  $('#items').innerHTML = items.length ? items.map(it => {
    const mine = events.filter(e => e.item === logKey(it));           // newest first
    const what = kindText(it);
    const sub = [what === it.title ? KIND_NAME[it.kind] : what, standText(it, mine.find(isVerdict)), it.goal ? `goal ${it.goal}` : ''].filter(Boolean).join(' · ');
    return `<li class="row${it.id === openId ? ' open' : ''}" data-id="${it.id}"><div class="grip" aria-label="Drag to reorder">⋮⋮</div>` +
           `<div class="what"><b>${esc(it.title)}</b><span>${sub}</span></div>${lastDayHTML(mine)}</li>`;
  }).join('') : '<li class="empty">Nothing here yet. ＋ adds an exercise — free, with the metronome, a drone, a drone sequence, or one from the library.</li>';
  $('#count').textContent = items.length ? `${items.length} item${items.length === 1 ? '' : 's'}` : '';
}

// --- The panel.
const tempo = mountTempo($('#tempo'), { value: 80, onChange: bpm => {
  const it = current();
  if (it && isOne(it) && cue) leaveKey(it, { [cue.hold]: { bpm, t: Date.now() } });    // that key's own
  else if (it) { it.bpm = bpm; persist(it); }
  metro.setBpm(bpm);
  // The board is about this tempo: other keys may be left at it.
  if (it) { ensureCue(it, cueOf(it)); drawCue(); }
  if (it && tab === 'program') renderList();
} });
// What ✓ says it's for: the key(s) it counts for, and the tempo.
const passLabel = () => {
  const it = current(), keys = judgedKeys(), degree = degreeOf(it);
  if (isPitch(cueOf(it))) { const { note } = planNow(), next = note === null ? null : nextNote(planNow()); return note === null ? '' : `✓ Got ${NOTES[note]}${next === null ? '' : ` · next: ${NOTES[next]}`}`; }
  if (degree) return `✓ The ${degreeLabel(degree)} at ${callGap} s`;
  if (!clicks(it)) return '✓ Passed';
  return keys ? `✓ ${keysLabel(keys)} at ${tempo.get()}` : `✓ Passed at ${tempo.get()}`;
};
// Short labels: four selects share one line under the cue in landscape.
const DRONE_NAME = { none: 'No drone', root: 'Root', chord: 'Chord' };
$('#pathSel').innerHTML = TEST_PATHS.map(id => `<option value="${id}">${KEY_PATHS[id].name}</option>`).join('');
$('#droneSel').innerHTML = DRONES.map(d => `<option value="${d}">${DRONE_NAME[d]}</option>`).join('');
$('#keySel').innerHTML = NOTES.map((n, k) => `<option value="${k}">${n}</option>`).join('');
$('#qualSel').innerHTML = QUALITY_ORDER.map(q => `<option value="${q}">${{ maj7: '△7', 7: '7', m7: '−7', m7b5: 'ø' }[q]}</option>`).join('');
$('#barsSel').innerHTML = [1, 2, 4].map(n => `<option value="${n}">${n} bar${n > 1 ? 's' : ''}</option>`).join('');
$('#bpbSel').innerHTML = [2, 3, 4, 5, 6, 7].map(n => `<option value="${n}">${n} beats</option>`).join('');
$('#timerSel').innerHTML = MINUTES.map(m => `<option value="${m}">${m ? `${m} min` : '∞'}</option>`).join('');
$('#timerSel').value = timerMin;

// The panel lives in the tab on screen.
function placePanel() {
  const home = { exercises: '#setView', tools: '#toolsView' }[tab] || '#programView';
  if ($('#item').parentNode !== $(home)) $(home).appendChild($('#item'));
}

function renderItem() {
  const it = current();
  $('#pick').hidden = !!it;
  $('#pick').textContent = tab === 'program' ? 'Pick an exercise, or add one.' : tab === 'tools' ? 'Pick a tool.' : 'Pick an exercise.';
  for (const id of ['#itTop', '#itNotes', '#itStage', '#itStrip', '#verdict', '#itHist']) $(id).hidden = !it;
  if (!it) { $('#itOpts').hidden = true; showHint(false); return; }   // the options row is outside the stage: hidden with the rest
  const ex = cueOf(it);
  $('#verdict').hidden = $('#itHist').hidden = !!it.tool;      // a tool logs nothing
  if (isHands(ex) || isSing(ex)) $('#verdict').hidden = true;     // listened to, or sung: nothing to grade
  $('#itEdit').hidden = !!it.tool;
  $('#itTitle').textContent = it.title;
  $('#itNotes').textContent = it.notes;
  const click = clicks(it), quiz = isQuiz(ex), calls = isCalls(ex), hands = isHands(ex) || isSing(ex);
  $('#item').classList.toggle('quiz', quiz);
  $('#item').classList.toggle('naming', asksDegree(ex) && !hearsDegree(ex));
  $('#item').classList.toggle('hearing', hearsDegree(ex));
  $('#scale').hidden = !hearsDegree(ex);
  $('#item').classList.toggle('pitch', isPitch(ex));
  $('#item').classList.toggle('hands', hands);
  $('#singHear').hidden = $('#singNext').hidden = $('#singDo').hidden = true;      // (drawSing shows them)
  $('#octSel').hidden = !isPitch(ex);
  $('#timerSel').hidden = isPitch(ex);              // its rounds have their own length
  $('#hearAgain').hidden = $('#compareBox').hidden = !hearsDegree(ex);
  $('#hearNotes').hidden = true;                  // (drawPitch shows it)
  $('#pitchDo').hidden = !isPitch(ex);
  $('#sax').hidden = $('#degPad').hidden = $('#ansSel').hidden = $('#qShow').hidden = $('#qTold').hidden = $('#qBar').hidden = $('#qStats').hidden = !quiz;
  $('#otherNote').toggleAttribute('hidden', !isPitch(ex));   // (an SVG element has no .hidden)
  $('#tempo').hidden = !click;
  $('#noClick').hidden = click || quiz || calls || hands;
  $('#gapPick').hidden = !calls;
  $('#beats').hidden = !click && !calls;
  $('#beats').innerHTML = '<i></i>'.repeat(it.bpb || 4);
  $('#bpbSel').hidden = it.kind !== 'metronome';
  $('#bpbSel').value = it.bpb || 4;
  $('#bigClock').hidden = click || quiz || calls || hands;
  $('#clock').hidden = $('#bigClock').hidden === false;
  // Under the cue: what this kind lets him change.
  const own = it.kind === 'drone' || it.kind === 'sequence';
  $('#keysBtn').hidden = !hasKeys(ex) || isOne(it);        // one key: the board is the picker, there's no round
  $('#pathSel').hidden = (!hasKeys(ex) || isOne(it)) && !calls;
  $('#answers').hidden = !calls;
  $('#pathSel').value = it.path || DEFAULT_PATH;
  $('#keysBtn').textContent = it.tool ? keysLabel(it.keys) : 'Keys…';      // (which ones: on the board's switch)
  $('#keySel').hidden = it.kind !== 'drone';
  $('#keySel').value = it.key ?? 0;
  $('#qualSel').hidden = !own;
  $('#qualSel').value = it.quality || '7';
  $('#barsSel').hidden = it.kind !== 'sequence';
  $('#barsSel').value = it.bars || 1;
  $('#droneSel').value = it.drone || 'none';
  $('#listenBtn').hidden = !['cells', 'scales', 'arpeggios'].includes(ex?.set);
  if (!isPitch(cueOf(it))) stopHearing();
  if (listen && listen.it !== it) stopListen();     // another exercise on screen: its example stops
  showListen();
  const inProgram = it.lib && inProgramAs(it);
  $('#itStar').hidden = !it.lib;
  $('#itStar').disabled = inProgram;
  $('#itStar').textContent = inProgram ? '★' : '☆';
  $('#itStar').title = inProgram ? 'In the program' : 'Add to the program';
  $('#itStar').setAttribute('aria-label', $('#itStar').title);
  $('#itRetired').hidden = !(it.lib && lib.retired.includes(it.id));
  if (!run && !isOne(it)) tempo.set(it.bpm, false);
  showControls();
  showClock();
  drawRead();
  ensureCue(it, ex);
  if (!run && isOne(it)) tempo.set(tempoHere(it), false);
  drawCue();
  $('#itHist').hidden = !!it.tool || !!standsAt(it) || calls || isPitch(ex);    // the board says it, key by key; the 12 notes do
  if ($('#itHist').hidden) return;
  const mine = [...events.filter(e => e.item === logKey(it) && (e.result || e.answers)), ...(quiz ? [] : timeOf(it))]
    .sort((a, b) => b.t - a.t).slice(0, 6);
  $('#itHist').innerHTML = mine.map(e => !e.item ? `<span ${timeAttr(logKey(it), dayKey(e.t))}>${minsOf(e.secs)} ${dayMonth(e.t)}</span>` : e.answers ? `<span>${scoreText(e.answers)} ${dayMonth(e.t)}</span>` : `<span ${fixAttr(e)}>${e.result === 'pass' ? `<b>${resultText(e)}</b>` : `<em>${resultText(e)}</em>`} ${[keysOf(e), dayMonth(e.t)].filter(Boolean).join(' ')}</span>`).join('') +
    (it.goal && click ? `<span>goal ${it.goal}</span>` : '');
}

function opened() {
  if (run) stopRun();
  pitchPick = pitchDo = null;
  showHint(false);
  lastSecs = 0;
  timeUp = false;
  document.body.classList.add('itemview');        // portrait: the exercise, full screen
}
// Tapping what's already open, mid-run (landscape: the list is beside it),
// leaves the run alone — it used to stop and log it.
function open(id) {
  if (run && id === openId) return;
  opened();
  openId = id;
  ls(OPEN_KEY, id);
  renderList();
  renderItem();
}
function openLib(id) {
  if (run && libItem?.id === id) return;
  opened();
  libItem = libItemFor(id);
  renderExercises();
}
function openTool(id) {
  if (run && toolId === id) return;
  opened();
  toolId = id;
  renderTools();
}

// --- The cue: the exercise's steps (library.js cueSteps), one on screen.
// Approach, Cells and a drone sequence move on with the bars of the click,
// round and round; so do scales and arpeggios while they run (boss,
// 2026-12-29: "if I put all 12, surely it should play everything"), a key
// lasting its line and a bar to breathe (barsHere). "Next ›" moves those on
// by hand too, and says when the keys are done. A drone holds.
//
// `keys`: the ones it goes round — with "Skip passed" on, those not
// passed at the tempo on the strip (all he picked once none is left). They
// change under it with a verdict or the tempo: the key on screen stays, the
// rest follow. `hold`: the one key he's practising (One key), whatever the
// bars do; null going round.
let cue = null;                                   // {for, ex, path, keys, steps, i, done, hold, moved, then (the next round, once it's drawn)}
function goingRound(it) {
  const s = standsAt(it, tempo.get());
  return normKeys(onlyLeft && s?.left.length ? s.left : it.keys);
}
function ensureCue(it, ex) {
  if (!ex || isQuiz(ex) || isCalls(ex) || isHands(ex) || isSing(ex)) { cue = null; return; }
  const one = isOne(it), keys = one ? normKeys(it.keys) : goingRound(it);
  const path = it.path || DEFAULT_PATH;
  const key = `${one}|${logKey(it)}|${path}|${normKeys(it.keys)}|${it.key}|${it.quality}|${it.drone}|${it.bars}`;
  if (cue?.for === key) {
    cue.ex = ex;
    if (sameKeys(cue.keys, keys)) return;
    cue.keys = keys;
    cue.then = null;
    if (cue.hold !== null) return;
    if (cue.done || cue.moved || run || listen) {
      if (cue.done && !standsAt(it, tempo.get())?.left.length) return;   // all passed: it says so
      if (!cue.done) return aimCue(cue.steps[cue.i].key);
    }
  }
  cue = { for: key, ex, path, keys, steps: cueSteps(ex, path, null, keys), i: 0, done: false, hold: null, moved: false, then: null };
  if (one) { const k = keyOn(it) ?? cue.steps[0].key; aimCue(k); cue.hold = k; }
}
// The keys after `key` along the path, round to it again.
function keysAfter(key) {
  const order = cueSteps(cue.ex, cue.path).map(s => s.key);
  const at = order.indexOf(key);
  return [...order.slice(at + 1), ...order.slice(0, at)].filter(k => !cue.keys || cue.keys.includes(k));
}
// The cue put on `key`, the others following round the path.
function aimCue(key) {
  cue.steps = [key, ...keysAfter(key)].map(k => ({ key: k }));
  cue.i = 0;
  cue.done = false;
  cue.moved = true;
  cue.then = null;
}
// Whether the bars of a run move it on, and after how many: what the
// exercise says; a scale or an arpeggio, its line once through (lines.js,
// in this key) and at least a bar more.
const rolls = () => !!cue && cue.hold === null && !cue.done && cue.ex.advance !== 'none';
function barsHere() {
  if (cue.ex.advance !== 'tap') return cue.ex.bars || 1;
  const line = lineOf(cue.ex, keyShown()), bpb = current()?.bpb || 4;
  return line ? Math.ceil(line.notes.length / line.perBeat / bpb) + 1 : 4;
}
// The round after this one, for a scale or an arpeggio (its last key shows
// the first of it coming: drawn once, a random path would change its mind).
const nextRound = () => (cue.then ||= cueSteps(cue.ex, cue.path, cue.steps.at(-1).key, cue.keys));
// The step coming, or null: none, or the same key again (one left).
function stepComing() {
  if (!rolls() || (cue.ex.advance === 'tap' && !run)) return null;
  const next = cue.steps[cue.i + 1] || (cue.ex.advance === 'tap' ? nextRound()[0] : null);
  return next && !(cue.ex.advance === 'tap' && next.key === keyShown()) ? next : null;
}
function drawCue() {
  if (isQuiz(cueOf(current()))) return drawQuiz();
  if (isCalls(cueOf(current()))) return drawCalls();
  if (isHands(cueOf(current()))) return drawHands();
  if (isSing(cueOf(current()))) return drawSing();
  $('#cue').hidden = !cue;
  $('#itOpts').hidden = !cue && current()?.kind !== 'metronome';
  $('#itStage').classList.toggle('has-cue', !!cue);
  const held = !!cue && cue.hold !== null;
  $('#cueCount').hidden = !cue || held || cue.ex.advance !== 'tap';
  $('#nextKey').hidden = !held && $('#cueCount').hidden;
  drawBoard();
  $('#showNext').hidden = !cue || held || cue.ex.advance !== 'bar';            // (a scale's keys follow the setting too, no room for the button)
  $('#showNext').classList.toggle('on', showNext);
  $('#droneSel').hidden = !cue;
  drawHint();
  if (!cue) return;
  // Gone round: passed (✓) only when every key is, at this tempo.
  const s = cue.done && standsAt(current(), tempo.get());
  $('#cue').innerHTML = !cue.done
    ? cueHTML(cue.ex, cue.steps[cue.i], stepComing())
    : s && !s.left.length ? `<div class="cue-done">${keysLabel(s.picked)} at ${tempo.get()} ✓<small>Tempo up — or Next › goes round again</small></div>`
    : `<div class="cue-done">Once round<small>${s ? `${s.left.length} left at ${tempo.get()} · ` : ''}Next › goes again</small></div>`;
  $('#cueCount').textContent = cue.done ? '' : `${cue.i + 1}/${cue.steps.length}`;
  if (run && !cue.done && hasKeys(cue.ex)) run.keys.set(cue.steps[cue.i].key, tempo.get());
}
// --- Hint (boss, 2026-12-22; v1's arpeggios had one): the chord or scale on
// the cue spelt on the 12 notes of the horn (quiz.js), its 1 3 5 7 each in
// its colour; a scale's other notes outlined. It follows the cue, and stays till he taps Hint again or leaves the
// exercise. To be big enough it takes the list's place on a wide screen,
// the board's in portrait (body.hinting).
let hint = false;
$('#hintSax').innerHTML = saxHTML();
function drawHint() {
  const spelt = cue && hintNotes(cue.ex), on = hint && !!spelt;
  $('#hintBtn').hidden = !spelt;
  $('#hintBtn').classList.toggle('on', on);
  $('#hintBtn').setAttribute('aria-pressed', on);
  $('#hintSax').hidden = !on;
  document.body.classList.toggle('hinting', on);
  const notes = new Map(on && !cue.done ? spelt.map(n => [(cue.steps[cue.i].key + n.semis) % 12, n.degree]) : []);
  nameNotes($('#hintSax'), new Map([...notes.keys()].map(k => [k, noteIn(cue.ex, cue.steps[cue.i].key, k)])));
  $('#hintSax').classList.toggle('scale', cue?.ex.set === 'scales');
  $$('#hintSax [data-pc]').forEach(g => {
    const note = Number(g.dataset.pc);
    g.classList.toggle('tone', notes.has(note));
    markDegree(g, notes.get(note));
  });
}
function showHint(on) { hint = on; drawHint(); }
$('#hintBtn').addEventListener('click', () => showHint(!hint));

function advanceStep() {
  if (cue.ex.advance === 'tap') {
    if (cue.done) { cue.steps = cueSteps(cue.ex, cue.path, cue.steps[cue.steps.length - 1].key, cue.keys); cue.i = 0; cue.done = false; }
    else if (cue.i + 1 >= cue.steps.length) cue.done = true;
    else cue.i++;
  } else if (cue.ex.advance === 'bar' && cue.hold === null) {
    cue.i++;
    // Round and round: the next pass joins on before this one runs out.
    while (cue.i >= cue.steps.length - 1) cue.steps.push(...cueSteps(cue.ex, cue.path, cue.steps[cue.steps.length - 1].key, cue.keys));
  }
}
// Moved on by the click (or ▶ Listen), not by hand: round and round, never "Once round".
function rollOn() {
  if (cue.ex.advance === 'bar') return advanceStep();
  if (cue.i + 1 < cue.steps.length) cue.i++;
  else { cue.steps = nextRound(); cue.i = 0; cue.then = null; }
  cue.moved = true;
}

// --- The board (boss, 2026-12-21: "easily see the 12 keys on the screen,
// see which ones have passed at the tempo I'm at … when", and never log 12
// exercises, nor all 12 again for the two that are left). Two ways to
// practise, one switch (boss, 2026-12-28: "practice one, practice all at the
// same tempo … really, really clear"), kept per exercise:
// - One key (the default; his own sequences start on all): it stays on it, at that key's own tempo. A tap on
//   a tile is always this, wherever he was. A tile says the tempo its key is
//   at, lit if passed there; its small line when, or the tempo passed.
// - All 12 (or the few picked): round them, all at the exercise's tempo. A
//   tile says the key's best pass, lit if that's this tempo or faster.
// Keys he left out (the Keys picker) are faint, still a tap away.
const isOne = it => !!it && !it.tool && hasKeys(cueOf(it)) && !(leftAt[logKey(it)]?.all ?? it.kind === 'sequence');
// Per exercise, which of the two (`all`), the key he was on (`on`) and the
// tempo he left each at ({bpm, t}, by key); this device (the journal's verdicts carry them to the others: keys.js).
const LEFT_AT_KEY = 'woodshed.v2.keyTempos';
let leftAt = {};
try { leftAt = JSON.parse(ls(LEFT_AT_KEY)) || {}; } catch { /* none yet */ }
function leaveKey(it, change) {
  leftAt[logKey(it)] = { ...leftAt[logKey(it)], ...change };
  ls(LEFT_AT_KEY, JSON.stringify(leftAt));
}
// The key to open on: the last he was on, else the last graded alone; null: none yet.
function keyOn(it) {
  const picked = normKeys(it.keys) || ALL_KEYS, on = leftAt[logKey(it)]?.on;
  if (picked.includes(on)) return on;
  return results.find(e => e.item === logKey(it) && e.keys?.length === 1 && picked.includes(e.keys[0]))?.keys[0] ?? null;
}
// The tempo for what's on screen: the key's own (the exercise's, for one never worked on), or the round's.
const tempoHere = it => (isOne(it) ? standsAt(it).at[cue.hold] ?? it.bpm : it.bpm);
const ONLY_LEFT_KEY = 'woodshed.v2.onlyLeft';     // going round, skip the keys passed at this tempo; this device
let onlyLeft = ls(ONLY_LEFT_KEY) === '1';
const agoShort = t => {
  const d = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / DAY);
  return d <= 0 ? 'today' : d < 14 ? `${d}d` : d < 70 ? `${Math.floor(d / 7)}wk` : `${Math.floor(d / 30)}mo`;
};
// The 12 buttons stay put and only change: redrawn every bar, a tap that
// straddled the 1 would land on a button already gone.
$('#bdKeys').innerHTML = ALL_KEYS.map(k => `<button data-k="${k}"><b>${NOTES[k]}</b><i></i><small></small></button>`).join('');
function drawBoard() {
  const bpm = tempo.get(), s = standsAt(current(), bpm);
  $('#board').hidden = !s;
  $('#degBoard').hidden = !isCalls(cueOf(current()));
  $('#item').classList.toggle('keyed', !!s || !$('#degBoard').hidden);      // the panel makes room for it (landscape: beside the cue)
  $('#pass').textContent = passLabel();
  $('#notYet').textContent = isPitch(cueOf(current())) ? `Take ${NOTES[planNow().note]} back` : 'Not yet';
  $('#pass').hidden = $('#notYet').hidden = false;
  $('#pass').classList.remove('suggested');
  if (!s) return;
  const on = cue && !cue.done ? cue.steps[cue.i].key : null, one = isOne(current());
  $$('#bdKeys button').forEach((b, k) => {
    const e = s.best[k], at = one ? s.at[k] : e?.bpm;
    b.classList.toggle('there', !!e && (e.bpm || 0) >= (one ? at : bpm));
    b.classList.toggle('out', !s.picked.includes(k));
    b.classList.toggle('on', k === on);
    b.classList.toggle('held', cue?.hold === k);
    b.setAttribute('aria-label', `${NOTES[k]}, ${one && at ? `at ${at}, ` : ''}${e ? `passed at ${e.bpm}, ${ago(e.t)}` : 'not passed'}`);
    b.children[1].textContent = at || (e ? '✓' : '·');
    b.children[2].textContent = !e ? '' : one && at !== e.bpm ? `${e.bpm} ✓` : agoShort(e.t);
  });
  $('#bdCount').innerHTML = one ? 'Each at its own tempo' : `${s.picked.length - s.left.length}/${s.picked.length}<span> at ${bpm}</span>`;
  $('#bdLeft').hidden = one;
  $('#bdLeft').classList.toggle('on', onlyLeft);
  $('#bdAll').textContent = keysLabel(s.picked);
  for (const [id, is] of [['#bdOne', one], ['#bdAll', !one]]) { $(id).classList.toggle('on', is); $(id).setAttribute('aria-pressed', is); }
}
// One key (`k`), or round them all, from the top: the tempo goes with it, mid-run too.
function practise(one, k) {
  const it = current();
  leaveKey(it, one ? { all: false, on: k } : { all: true });
  if (!one) tempo.set(it.bpm, false);                  // (before the cue: what's left to skip is about this tempo)
  ensureCue(it, cueOf(it));
  if (one) { aimCue(k); cue.hold = k; }
  tempo.set(tempoHere(it), false);
  metro.setBpm(tempo.get());
  renderItem();
  cueMoved();
}
const keyShown = () => cue.steps[cue.i].key;
$('#bdKeys').addEventListener('click', e => {
  const b = e.target.closest('[data-k]');
  if (b && cue) practise(true, Number(b.dataset.k));
});
$('#bdOne').addEventListener('click', () => { if (cue && !isOne(current())) practise(true, keyShown()); });
$('#bdAll').addEventListener('click', () => { if (cue && isOne(current())) practise(false); });
$('#bdLeft').addEventListener('click', () => {
  onlyLeft = !onlyLeft;
  ls(ONLY_LEFT_KEY, onlyLeft ? '1' : '0');
  cue = null;                                     // its round from the top: kept on the key on screen, nothing seemed to change (boss, 2026-12-29)
  ensureCue(current(), cueOf(current()));
  cueMoved();
});

// The keys a verdict counts for: the one on screen; all those
// going round when the chords move by themselves, or he's been once round.
// null: not an exercise with keys.
function judgedKeys() {
  const it = current();
  if (!cue || !it || it.tool || !hasKeys(cue.ex)) return null;
  if (cue.hold !== null) return [cue.hold];
  if (cue.ex.advance === 'tap') return cue.done ? cue.steps.map(s => s.key) : [cue.steps[cue.i].key];
  return cue.keys || ALL_KEYS;
}
// After a verdict: on one key he stays on it (he may want it faster, or
// again); going round, on to the next — of those left, when he's skipping
// the passed ones. The last one just passed (`last`): it says so. A
// verdict on the whole round starts the next one.
function moveOn(it, keys, last) {
  const s = standsAt(it, tempo.get());
  if (!s || !cue || cue.hold !== null || cue.ex.advance === 'bar') return;
  if (keys.length > 1 && s.left.length) {
    cue = null;
    ensureCue(it, cueOf(it));
    return cueMoved();
  }
  const was = keyShown();
  if (!s.left.length && (last || onlyLeft || cue.done)) cue.done = true;
  else if (!onlyLeft && cue.i + 1 < cue.steps.length) cue.i++;       // on in the round: 2/12, not 1/12 again
  else aimCue(keysAfter(was)[0] ?? was);
  cueMoved();
}
// The key on screen changed by his hand: shown, and heard from the next bar.
// A scale's or an arpeggio's then gets its full time.
function cueMoved() {
  if (run && cue?.ex.advance === 'tap') { run.barN = 0; run.skip = true; $('#itStage').classList.remove('next-on'); }
  drawCue();
  applyDrone();
  if (listen) listenPass();                       // the example moves to the new key at once
}

// --- The quiz (Degrees; quiz.js): the chord over its degree, the 12 notes
// at the right, under his right thumb. Start asks; a tap on a note answers; out of time, or "Show",
// the answer comes up — named, heard, and filled gold on the notes, the
// chord's own notes outlined in gold around it, the rest plain white. A
// wrong tap shakes red for half a second BEFORE that (boss, 2026-12-21),
// never with it: red beside the answer "is confusing".
const ANSWER_KEY = 'woodshed.v2.answerSecs';      // this device
let answerSecs = (() => { const v = ls(ANSWER_KEY); return v !== null && ANSWER_SECS.includes(Number(v)) ? Number(v) : DEFAULT_SECS; })();
let quizDone = null;                              // {it, answers}: the last round, for its result till the next
$('#ansSel').innerHTML = ANSWER_SECS.map(s => `<option value="${s}">${s ? `${s} s to answer` : 'No limit'}</option>`).join('');
$('#ansSel').value = answerSecs;
$('#ansSel').addEventListener('change', e => {     // from the next question
  answerSecs = Number(e.target.value);
  ls(ANSWER_KEY, String(answerSecs));
});
$('#sax').innerHTML = saxHTML();
$('#sax svg').insertAdjacentHTML('beforeend', otherHTML());
$('#sax').addEventListener('pointerdown', e => {
  if (!run && isPitch(cueOf(current()))) return pickNote(noteAt($('#sax svg'), e));
  if (e.target.closest('#otherNote')) return run?.quiz?.tap(OTHER);
  const note = run?.quiz && noteAt($('#sax svg'), e);
  if (Number.isInteger(note)) run.quiz.tap(note);
});
// "Which degree" (boss, 2026-12-22: "X on chord Y is …", 3 5 or 7): three
// buttons where the notes are, and the notes once it's told — the chord in
// its colours, the note asked filled in its own.
// "Hear the degree" is the same, the note only heard, with the scale for a
// picture (drawScale) in place of the notes.
const hearsDegree = ex => ex?.asks === 'heard';
const asksDegree = ex => ex?.asks === 'degree' || hearsDegree(ex);
// The buttons in the notes' place: degrees, or Absolute pitch's "G" and "Not
// G" (data-n). Made again only when they change: a tap needs its button there.
function setPad(html) { if (setPad.is !== html) { $('#degPad').innerHTML = html; setPad.is = html; } }
$('#degPad').addEventListener('pointerdown', e => {
  const b = e.target.closest('button');
  if (b) run?.quiz?.tap(b.dataset.d ?? (b.dataset.n === OTHER ? OTHER : Number(b.dataset.n)));
});
// The chord on its bass, then the note over it, both held (boss, 2026-12-28:
// the chord should ring 50 to 75 % longer; it was 1.1 + 2.5).
const NOTE_AFTER_S = 1.7, HELD_S = 4.2;
const heardChord = q => playChordOnBass(concertPc(q.root, HORNS[horn()].offset), q.quality, NOTE_AFTER_S + HELD_S);
const heardNote = (q, after = 0) => playNoteOver(concertPc(q.target, HORNS[horn()].offset), HELD_S, after);
// A miss, or no answer: that note once more, then home from it to the nearest 1
// (walkHome), the chord still ringing under. Seconds: the note, each step; the
// 1 rings on to the end.
const ON_IT_S = 1.1, STEP_S = 0.45;
function heardHome(q, chordAt, noteAt, end) {
  const { offset } = HORNS[horn()], [from, ...steps] = walkHome(q.quality, q.degree);
  playChordOnBass(concertPc(q.root, offset), q.quality, end - chordAt, chordAt);
  const at = [noteAt, ...steps.map((_, i) => noteAt + ON_IT_S + i * STEP_S), end];
  stepsHome(q.degree).forEach((step, i) => lightAt(at[i], step));
  [from, ...steps].forEach((semi, i) => playNoteOver(concertPc(q.target, offset), at[i + 1] - at[i], at[i], semi - from));
}
// The box of the scale that's lit: the answer's, then the notes' as they sound.
// `said`: what he'd said, in red. Gone with the next question, or Stop.
let lit = null, lights = [];
const lightAt = (s, step, said = false) => lights.push(setTimeout(() => { lit = { step, said }; drawQuiz(); }, s * 1000));
function drawScale(ex, a) {
  const html = scaleHTML(ex.pad);
  if (drawScale.is !== html) { $('#scale').innerHTML = html; drawScale.is = html; }
  if (!a) { lights.forEach(clearTimeout); lights = []; lit = null; }
  $('#scale').classList.toggle('told', !!a);
  const answer = a && stepOf(a.degree), on = a && (lit ?? { step: answer });
  $$('#scale span').forEach(b => {
    b.classList.toggle('answer', b.dataset.s === answer);
    b.classList.toggle('lit', !!on && b.dataset.s === on.step);
    b.classList.toggle('said', !!on?.said && b.dataset.s === on.step);
  });
}
const heardBoth = q => { heardChord(q); heardNote(q, NOTE_AFTER_S); };
// Compare (a checkbox, off till he ticks it; this device), on a wrong tap
// (boss, 2026-12-29): the right note as always, then the one he said, then
// the right one again, and home from it. The chord is struck anew under each: the first has
// died away by the second, and a degree is only one against its chord.
// Seconds: the chord, its note, the end of both.
const COMPARED = [[0, NOTE_AFTER_S, 3.7], [3.7, 4.3, 6.2], [6.2, 6.8, 10.8]];
const COMPARE_KEY = 'woodshed.v2.compareMiss';
let compare = ls(COMPARE_KEY) === '1';
$('#compare').checked = compare;
$('#compare').addEventListener('change', e => { compare = e.target.checked; ls(COMPARE_KEY, compare ? '1' : '0'); });
// What he said, as a note on that chord; null when there's nothing to
// compare: not a wrong tap, or the same note by another name (♯9 for a minor's 3).
function saidNote({ q, answer }) {
  if (!compare || answer.ok !== false) return null;
  const note = pc(q.root + DEG_SEMI[q.quality][answer.playedDegree]);
  return note === q.target ? null : note;
}
function heardMiss(quiz) {
  const { q } = quiz, said = saidNote(quiz), { offset } = HORNS[horn()];
  if (said === null) return heardHome(q, 0, NOTE_AFTER_S, NOTE_AFTER_S + HELD_S);
  [q.target, said].forEach((note, i) => {
    const [chord, at, end] = COMPARED[i];
    lightAt(at, stepOf(i ? quiz.answer.playedDegree : q.degree), !!i);
    playChordOnBass(concertPc(q.root, offset), q.quality, end - chord - 0.1, chord);
    playNoteOver(concertPc(note, offset), end - at - 0.1, at);
  });
  heardHome(q, ...COMPARED[2]);
}
$('#hearAgain').addEventListener('click', () => { if (run?.quiz && !run.paused && !run.quiz.waiting) heardBoth(run.quiz.q); });
$('#qShow').addEventListener('click', () => run?.quiz?.skip());
function drawQuiz() {
  if (isPitch(cueOf(current()))) return drawPitch();
  $$('#sax .off').forEach(g => g.classList.remove('off'));
  const ex = cueOf(current()), naming = asksDegree(ex), hears = hearsDegree(ex);
  const quiz = run?.quiz, q = quiz?.q, a = quiz?.told ? quiz.answer : null;
  if (naming) setPad(padHTML(ex.pad, hears));
  const wrong = quiz?.answer && !quiz.told ? quiz.answer.playedDegree ?? quiz.answer.playedWritten : null;
  if (hears) drawScale(ex, a);
  $('#degPad').hidden = !naming || (hears ? !quiz : !!a);
  $('#sax').hidden = hears || (naming && !a);
  $('#hearAgain').disabled = !quiz || quiz.paused || quiz.waiting;
  $$('#degPad button').forEach(b => { b.disabled = !quiz || quiz.paused || quiz.waiting || !!a; b.classList.toggle('wrong', b.dataset.d === wrong); b.classList.toggle('right', !!a && b.dataset.d === a.degree); });
  for (const id of ['#nextKey', '#cueCount', '#showNext', '#droneSel', '#hintBtn']) $(id).hidden = true;
  drawBoard();
  $('#itOpts').hidden = $('#cue').hidden = false;
  $('#itStage').classList.add('has-cue');
  $('#qShow').disabled = !quiz || quiz.paused;
  $('#qShow').textContent = a ? 'Next ›' : 'Show';
  const chord = a ? chordTones(q) : new Map();
  $('#sax').classList.toggle('told', !!a);
  nameNotes($('#sax'), a ? questionNames(q) : new Map());
  $$('#sax [data-pc]').forEach(g => {
    const note = Number(g.dataset.pc);
    g.classList.toggle('answer', !!a && note === a.targetWritten);
    g.classList.toggle('tone', chord.has(note));
    markDegree(g, chord.get(note));
    g.classList.toggle('wrong', note === wrong);
  });
  if (!quiz) {
    const done = quizDone?.it === current()?.id && quizDone.answers.length ? score(quizDone.answers) : null;
    $('#cue').innerHTML = done
      ? `<div class="cue-done">${scoreText(quizDone.answers)}<small>${done.taps ? `right${done.shown ? `, and ${done.shown} not answered` : ''}` : `Tap the ${naming ? 'answers' : 'notes'} to have them counted`}</small></div>`
      : `<div class="q-idle">${noPiano === current()?.id ? NO_PIANO : hears ? 'A chord sounds, then a note on it. Tap which degree it is.' : naming ? 'A note, on a chord. Tap which degree it is.' : 'A chord, and a degree of it. Play the note, or tap it.'}</div>`;
    $('#qTold').innerHTML = $('#qBar').innerHTML = '';
    return;
  }
  $('#cue').innerHTML = hears ? hearingHTML(q) : naming ? namingHTML(q, !!a) : questionHTML(q);
  $('#qTold').innerHTML = !a ? '' : hears ? heardHTML(a) : toldHTML(a);
  drawTimeLeft(quiz);
}
// The time left, draining: started once per question, held by a pause.
function drawTimeLeft(quiz) {
  const bar = $('#qBar');
  if (quiz.answer || quiz.waiting || !quiz.limit) bar.innerHTML = '';
  else if (bar.dataset.n !== String(quiz.answers.length) || !bar.firstChild) bar.innerHTML = `<i style="animation-duration:${quiz.limit}s"></i>`;
  bar.dataset.n = quiz.answers.length;
  bar.classList.toggle('held', quiz.paused);
}
// --- Absolute pitch (pitch.js): one Start, the next step of the plan. The
// quiz with a sound for a question; the 12 notes are the board while it's
// stopped (got, proven, the one he's on), and the answers while it runs.
// Stopped, he can choose what Start does (#pitchDo), or say he's got the note
// (#pass) and go on: nothing makes him wait (pitch.js).
// How long a note sounds: held while he's learning it (boss, 2026-12-28:
// "make sure when learning notes that it's played long enough"), short in a check.
const LEARN_S = 3.5, CHECK_S = 1, INTRO_S = 2.6;
const WIPE_S = 2;                                 // a test's slide before each note (the study's: 15 s, once: "are you mental???")
let pitchPick = null, pitchDo = null, pitchLast = null;      // the note tapped to work on; the step chosen over the advice; the note last heard
// Learning starts in one octave, the middle one: three from the first note was
// "more complicated" (boss, 2027-01-01). His switch, on this device; a test has all three.
const OCTAVES_KEY = 'woodshed.v2.pitchOctaves';
let oneOctave = ls(OCTAVES_KEY) !== '3';
$('#octSel').value = oneOctave ? '1' : '3';
$('#octSel').addEventListener('change', e => { oneOctave = e.target.value === '1'; ls(OCTAVES_KEY, e.target.value); stopHearing(); drawCue(); });
// A new note, and ▶ Hear: where it sounds, once in each octave or twice in the one.
const introOf = note => { const { offset } = HORNS[horn()]; return oneOctave ? Array(2).fill(middleOf(note, offset)) : octavesOf(note, offset); };
const pitchEvents = () => events.filter(e => [PITCH_ID, HANDS_ID, SING_ID].includes(e.item));
const planNow = () => pitchPlan(pitchEvents(), { picked: pitchPick, doing: pitchDo });
// An exercise that is nothing without the piano, and it didn't load: the last Start of it says so.
const NO_PIANO = 'The piano didn\'t load. Try again with a signal.';
let noPiano = null;                               // that exercise's id
const pianoFailed = () => { noPiano = current()?.id; if (noPiano) drawCue(); };
// A tap on a note, stopped: he works on that one, and hears it — not while
// today's test is there to take first thing, which hearing any note would spoil.
function pickNote(note) {
  if (note === null) return;
  stopHearing();
  const was = planNow();
  if (note !== was.note) { pitchPick = note; pitchDo = quizDone = null; }
  if (!was.due) {
    initAudio();
    pitchLast = oneOctave ? middleOf(note, HORNS[horn()].offset) : soundOf(note, HORNS[horn()].offset, pitchLast);
    playPiano(pitchLast, LEARN_S).catch(pianoFailed);
  }
  drawCue();
}
// "▶ Hear": his notes played, before he learns: the one he's on (introOf), or each of the set in turn, named as it sounds. Not while today's
// test is there to take first thing.
let hearing = null;                               // {notes: [[written, concert MIDI]], at, timer}
$('#hearNotes').addEventListener('click', () => {
  if (hearing) return stopHearing();
  const { step, note, set } = planNow(), { offset } = HORNS[horn()];
  initAudio();
  hearing = { notes: step === 'one' ? introOf(note).map(m => [note, m]) : set.map(k => [k, middleOf(k, offset)]), at: -1, timer: null };
  hearNext();
});
function hearNext() {
  const [, midi] = hearing.notes[++hearing.at] ?? [];
  if (midi === undefined) return stopHearing();
  hearing.timer = setTimeout(hearNext, INTRO_S * 1000);
  playPiano(midi, INTRO_S - 0.2).catch(() => { stopHearing(); pianoFailed(); });
  drawCue();
}
function stopHearing() {
  if (!hearing) return;
  clearTimeout(hearing.timer);
  hearing = null;
  stopAll();
  if (isPitch(cueOf(current()))) drawCue();
}
async function playPitch() {
  const mine = run;
  run.pitch = planNow();
  if (!isBlind(run.pitch.step)) run.pitch.octaves = oneOctave ? 1 : 3;
  initAudio();
  drawPitch();
  try { await loadPiano(); } catch { if (run === mine) { stopRun(); pianoFailed(); } return; }
  if (run !== mine) return;
  const { step, note, did, got } = run.pitch;
  // A new note, first: this is how it sounds.
  if (step === 'one' && !did.has('one') && !got[note]) { run.intro = { notes: introOf(note), at: 0, timer: null }; if (!run.paused) introduce(); drawPitch(); } else askPitch();
}
function introduce() {
  const { intro } = run;
  if (intro.at >= intro.notes.length) { run.intro = null; return askPitch(); }
  playPiano(intro.notes[intro.at], INTRO_S - 0.2).catch(pianoFailed);
  intro.timer = setTimeout(() => { intro.at++; introduce(); }, INTRO_S * 1000);
}
function askPitch() {
  const { step, set } = run.pitch, blind = isBlind(step);
  const past = [...events].reverse().filter(e => e.item === 'pitch' && e.answers).flatMap(e => e.answers);
  const sound = q => playPiano(q.sounded, blind ? CHECK_S : LEARN_S);
  startQuiz(pitchDeck({ step, set, close: run.pitch.octaves === 1 }, past, { sax: () => ({ id: horn(), offset: HORNS[horn()].offset }) }), {
    secs: () => (blind ? BLIND_SECS : answerSecs), blind, count: questionsIn({ step, set }),
    ended: () => stopRun(),
    // The slide in a test only: learning, he hears one note against the last.
    lead: blind ? { ms: WIPE_S * 1000 + 250, before: () => playWipe(WIPE_S), sound } : { ms: 0, sound },
    rightMs: 2000, toldMs: 3700,                  // the note rings on under its name; missed, it's heard again, whole
    // No "brum" on a miss: always the same pitch, it would be a note to measure from.
    wrong: () => navigator.vibrate?.(150),
    told: q => { if (!run.quiz.answer.ok) sound(q); },
    changed: quiz => { if (run) { run.quiz = quiz; drawQuiz(); } } });
  if (run.paused) run.quiz.pause();
}
// "Got G": his word, any time; on to the next note. Or a note taken back.
async function judgePitch(it, pass) {
  const { note } = planNow();
  if (note === null) return;
  stopHearing();
  judging = true;
  try {
    await logResult(it, { pass, bpm: null, secs: 0, note: '', pitch: { note, step: 'got' } });
    pitchPick = pitchDo = quizDone = null;
    await reload();
  } finally { judging = false; }
  runSync();
}
$('#pitchDo').addEventListener('click', e => {
  const b = e.target.closest('[data-do]');
  if (!b || run) return;
  stopHearing();
  pitchDo = b.dataset.do;
  quizDone = null;
  drawCue();
});
function drawPitch() {
  const quiz = run?.quiz, plan = run?.pitch || planNow(), { note, step, set, got, proven } = plan;
  const blind = !!run && isBlind(step), a = quiz?.told ? quiz.answer : null;
  const wrong = quiz?.answer && !quiz.told && !blind ? quiz.answer.playedWritten : null;
  for (const id of ['#nextKey', '#showNext', '#droneSel', '#hintBtn']) $(id).hidden = true;
  drawBoard();
  // "Got G", whenever it's stopped; a note he has already can be taken back.
  $('#verdict').hidden = !!run || note === null;
  $('#pass').hidden = got[note];
  $('#notYet').hidden = !got[note];
  $('#pass').classList.toggle('suggested', plan.steps.every(s => plan.did.has(s)));
  $('#pitchDo').hidden = !!run;
  $('#pitchDo').innerHTML = plan.steps.map(s => `<button type="button" data-do="${s}" class="${s === step ? 'on' : ''}" aria-pressed="${s === step}">${plan.did.has(s) ? '✓ ' : ''}${doName(s, plan)}</button>`).join('');
  $('#itOpts').hidden = $('#cue').hidden = false;
  $('#itStage').classList.add('has-cue');
  // One note asked: "G" and "Not G", big. More: the 12 notes.
  const two = !!run && set.length === 1;
  if (two) setPad(`<div><button type="button" data-n="${note}">${NOTES[note]}</button><button type="button" data-n="${OTHER}">Not ${NOTES[note]}</button></div>`);
  $('#degPad').hidden = !two || !!a || !quiz;
  $('#sax').hidden = !$('#degPad').hidden;
  const shut = !quiz || quiz.paused || quiz.waiting || !!quiz.answer;
  $$('#degPad button').forEach(b => { b.disabled = shut && !quiz?.answer; b.classList.toggle('wrong', wrong !== null && b.dataset.n === String(wrong)); });
  $('#ansSel').hidden = isBlind(step);
  $('#octSel').hidden = !!run || isBlind(step);
  // Only while it runs: stopped, the words need their height.
  $('#qShow').hidden = !quiz || blind;
  $('#otherNote').toggleAttribute('hidden', !quiz || two || !blind || set.length === 12);      // (learning, only his notes come)
  $('#qShow').disabled = !quiz || quiz.paused || quiz.waiting;
  $('#qShow').textContent = a ? 'Next ›' : 'Show';
  $('#otherNote').classList.toggle('shut', shut && !quiz?.answer);
  $('#hearNotes').hidden = true;
  $('#cueCount').hidden = !quiz;
  $('#cueCount').textContent = quiz ? `${Math.min(questionsIn(plan), quiz.answers.length + (quiz.answer ? 0 : 1))}/${questionsIn(plan)}` : '';
  $('#sax').classList.toggle('told', !!a || !!hearing);
  nameNotes($('#sax'), new Map());
  $$('#sax [data-pc]').forEach(g => {
    const k = Number(g.dataset.pc), told = k === a?.targetWritten;
    g.classList.toggle('answer', told);
    g.classList.toggle('off', !!run && !set.includes(k) && !told && k !== wrong);
    g.classList.toggle('own', !run && proven[k]);
    g.classList.toggle('near', !run && got[k] && !proven[k]);
    g.classList.toggle('at', !run && k === note);
    g.classList.remove('tone');
    markDegree(g, null);
    g.classList.toggle('wrong', k === wrong);
  });
  if (!quiz) {
    $('#qTold').innerHTML = $('#qBar').innerHTML = '';
    const words = (head, text) => `<div class="q-idle"><b>${head}</b>${text}</div>`;
    if (run) { $('#cue').innerHTML = run.intro ? `<div class="cue-big">${noteHTML(note)}</div>` : words('', 'Getting the piano ready…'); if (run.intro) $('#qTold').innerHTML = '<small>This is it. Listen.</small>'; return; }
    if (noPiano === current().id) { $('#cue').innerHTML = words('', NO_PIANO); return; }
    const w = planWords(plan), done = quizDone?.it === current().id && quizDone.answers.length ? quizDone : null;
    $('#cue').innerHTML = done
      ? `<div class="cue-done">${done.answers.filter(x => x.ok).length}/${done.answers.length}<small>${roundWords(done.pitch, done.answers)}<br><i class="when">${w.when}</i></small></div>`
      : words(w.head, `<span class="long">${w.text}<br></span><i class="when">${w.when}</i><i class="long"><br>Named as on: ${HORNS[horn()].name}</i>`);
    $('#hearNotes').hidden = isBlind(step) || plan.due || (!!done && !hearing);
    $('#hearNotes').textContent = hearing ? '■ Stop' : '▶ Hear';
    if (hearing) {
      const k = hearing.notes[hearing.at][0];
      $('#cue').innerHTML = `<div class="cue-big">${noteHTML(k)}</div>`;
      $(`#sax [data-pc="${k}"]`).classList.add('answer');
    }
    // Just played: its words take the room of what he'd set.
    $('#ansSel').hidden = isBlind(step) || !!done;
    $('#itStar').hidden = !current().lib || !!done;
    return;
  }
  $('#cue').innerHTML = quiz.waiting ? `<div class="q-idle">Clearing your ear…${!quiz.answers.length ? `<br>Then ${questionsIn(plan)} notes, nothing told till the end.` : ''}</div>` : `<div class="cue-big">${a ? noteHTML(a.targetWritten) : '?'}</div>`;
  $('#qTold').innerHTML = a ? pitchTold(a) : '';
  drawTimeLeft(quiz);
}
// --- Absolute pitch, hands-free (handsfree.js): the step he's on, made into
// one sound file and played, the phone locked or not. No grade, no stats.
let handsNote = '';                               // why the last Start didn't
function playHands() {
  const mine = run, plan = planNow(), what = handsPlan(plan, oneOctave), sax = () => ({ id: horn(), offset: HORNS[horn()].offset });
  const past = [...events].reverse().filter(e => e.item === 'pitch' && e.answers).flatMap(e => e.answers);
  handsNote = '';
  initAudio();
  run.pitch = { note: plan.note, step: what.step, set: what.set };
  run.making = true;
  run.hands = playSession(() => makeSession(what, timerMin || LOOP_MIN, past, sax), {
    loop: !timerMin, title: handsTitle(what.set),
    ready: () => { mine.making = false; mine.t0 = Date.now(); mine.acc = 0; if (run === mine) drawHands(); },
    paused: () => { if (run === mine && !run.paused) pauseRun(); },
    resumed: () => { if (run === mine && run.paused) resumeRun(); },
    ended: () => { if (run === mine) stopRun(); },
    failed: () => { if (run !== mine) return; handsNote = 'The sounds didn\'t load. Try again with a signal.'; stopRun(); } });
}
// His reference notes: what the lock screen and the stage say.
const handsTitle = set => (set.length === 12 ? 'All 12 notes' : `Reference note${set.length > 1 ? 's' : ''}: ${set.map(k => NOTES[k]).join(' ')}`);
function drawHands() {
  for (const id of ['#nextKey', '#cueCount', '#showNext', '#droneSel', '#hintBtn']) $(id).hidden = true;
  drawBoard();
  $('#itOpts').hidden = $('#cue').hidden = false;
  $('#itStage').classList.add('has-cue');
  const plan = planNow(), set = run?.pitch?.set || handsPlan(plan).set, title = handsTitle(set), words = (head, text) => `<div class="q-idle"><b>${head}</b>${text}</div>`;
  $('#cue').innerHTML = run?.making ? words(title, 'Getting it ready…')
    : run ? words(title, run.paused ? 'Paused.' : `Name the note in your head. Then she sings it${set.length > 1 ? '' : ', or says nope'}. Lock the phone if you like.`)
    : handsNote ? words('', handsNote)
    : plan.due ? words('Daily test first?', 'It shows what stuck, and only counts before you hear a note. Or just Start: tomorrow is fine too.')
    : words(title, `${set.length > 1 ? 'One of these notes, time to name it, then she sings it.' : 'A note, time to name it, then she sings it, or says nope if it isn\'t this one.'} Start, lock the phone, walk.<br><i>${timerMin ? `${timerMin} minutes` : 'Till you stop it'} · ${oneOctave ? 'One octave' : 'Three octaves'} · Named as on: ${HORNS[horn()].name}</i>`);
}
// --- Absolute pitch, sing it (sing.js): Learn or Test, his pick, kept on this
// device. Among the notes he has and the one he's on.
const SING_KEY = 'woodshed.v2.singMode';
let singLearn = ls(SING_KEY) !== 'test';
$('#singDo').addEventListener('click', e => {
  const b = e.target.closest('[data-do]');
  if (!b || run) return;
  singLearn = b.dataset.do === 'learn';
  ls(SING_KEY, b.dataset.do);
  singDone = null;
  singNote = '';
  drawSing();
});
let singNote = '', singDone = null;               // why the last Start didn't; the last round's tries
const NO_MIC = e => (e?.name === 'NotAllowedError' ? 'The microphone is blocked. Allow it for this site in Chrome, then Start again.' : 'No microphone found.');
function playSing() {
  const mine = run, plan = planNow(), set = referenceSet(plan), learn = singLearn;
  singNote = '';
  singDone = null;
  initAudio();
  loadPiano().catch(() => {});                    // (asked for again when a note's due: it says so then)
  run.pitch = { note: plan.note, step: learn ? 'learn' : 'sing', set };
  // The first try of a day, hours since a note was heard: the one that counts.
  let cold = !learn && (plan.testAt === null || Date.now() >= plan.testAt);
  const fail = why => { if (run !== mine) return; singNote = why; stopRun(); };
  run.sung = [];
  run.sungLogged = 0;
  run.sing = startSinging({ learn, set, voice: voiceOf(events.filter(e => e.item === SING_ID)), pcOf: note => pc(note + HORNS[horn()].offset),
    play: (concert, near, secs) => playPiano(octavesOf(concert, 0).reduce((a, b) => (Math.abs(b - (near ?? 53)) < Math.abs(a - (near ?? 53)) ? b : a)), secs).catch(() => fail(NO_PIANO)),
    wipe: () => { playWipe(WIPE_S); return WIPE_S * 1000 + 250; },
    changed: () => { if (run === mine && run.sing) drawSing(); },
    moved: view => { if (run === mine) moveSing(view); },
    sung: entry => { mine.sung.push(Object.assign(entry, { sax: horn(), ...(cold ? { cold: true } : {}) })); cold = false; },
    failed: e => fail(NO_MIC(e)) });
  drawSing();
}
$('#singHear').addEventListener('click', () => { if (run && !run.paused) run.sing?.hear(); });
$('#singNext').addEventListener('click', () => { if (run && !run.paused) run.sing?.next(); });
function moveSing({ phase, cents, now, held }) {
  const dial = $('#cue .dial'), bar = $('#cue .hold i');
  if (dial) moveDial(dial, phase === 'live' ? now : cents, phase === 'live' ? held : 0);
  if (bar) bar.style.transform = `scaleX(${held})`;
}
function drawSing() {
  for (const id of ['#nextKey', '#cueCount', '#showNext', '#droneSel', '#hintBtn']) $(id).hidden = true;
  drawBoard();
  $('#itOpts').hidden = $('#cue').hidden = false;
  $('#itStage').classList.add('has-cue');
  $('#singDo').hidden = !!run;
  $$('#singDo button').forEach(b => { const on = (b.dataset.do === 'learn') === singLearn; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const view = run?.sing?.view, words = (head, text) => `<div class="q-idle"><b>${head}</b>${text}</div>`;
  $('#singHear').hidden = $('#singNext').hidden = !view || !!run.paused;
  if (view) {
    const { phase, note, cents, tried } = view, learn = run.pitch.step === 'learn', bar = '<div class="hold"><i></i></div>';
    $('#singHear').textContent = phase === 'cold' ? 'Hear it' : '▶ Again';
    $('#singHear').disabled = phase !== 'cold' && phase !== 'live';
    $('#singNext').disabled = phase !== 'live' && phase !== 'done';
    $('#cue').innerHTML = run.paused ? words('Paused', 'The microphone is off.')
      : phase === 'opening' ? words('', 'Opening the microphone…')
      : phase === 'wiping' ? words('', 'Clearing your ear…')
      : phase === 'cold' ? `<div class="sing"><div class="cue-big">${noteHTML(note)}</div><p>${learn ? 'Now from memory. Hold it.' : 'Sing it, any octave. Hold it.'}</p>${bar}</div>`
      : phase === 'away' ? `<div class="sing"><div class="cue-big">${noteHTML(note)}</div><p>Good. Keep it in your head…</p></div>`
      : `<div class="sing">${dialHTML(note, phase === 'told' ? cents : phase === 'done' ? 0 : null)}<p>${phase === 'live' ? `Now sing <b>${NOTES[note]}</b> to the middle.` : phase === 'done' ? `<b>✓ That's ${NOTES[note]}.</b>` : tried ? toldText(note, cents) : 'Listen.'}</p></div>`;
    return;
  }
  const plan = planNow(), set = referenceSet(plan), list = set.length === 12 ? 'all 12' : set.map(k => NOTES[k]).join(' ');
  const tries = firstTries(events.filter(e => e.item === SING_ID)), done = singDone?.it === current().id ? singDone.sung : null;
  const first = tries ? `<br><i class="when">First try each day: ${tries}</i>` : '';
  $('#cue').innerHTML = singNote ? words('', singNote)
    : done ? `<div class="cue-done">${done.filter(s => onNote(s.cents)).length}/${done.length}<small>right from memory${first}</small></div>`
    : plan.due ? words('Daily test first?', 'It only counts before you hear a note. Or just Start: tomorrow is fine too.')
    : words(`Sing: ${list}`, `${singLearn ? 'You hear it, sing it with the needle, then again from memory.' : 'You see a name and sing it from memory. Then the needle shows how close.'}${first}<i class="mic"><br>Uses the microphone, records nothing · Named as on: ${HORNS[horn()].name}</i>`);
}
// Stats: his strong and weak keys on this exercise, any time — mid-round it
// pauses, counts the round so far, and goes on when closed. On a mixed
// level a tap on a key says what he missed there. Hear the degree: by
// degree, what sounded against what he said.
let statsPaused = false;
let statsAnswers = [];
const isAlone = ex => isQuiz(ex) && ex.level.cells.length === 1;
$('#qStats').addEventListener('click', () => {
  const it = current();
  if (!it) return;
  statsPaused = !!run && !run.paused;
  if (statsPaused) pauseRun();
  const logged = [...events].reverse().filter(e => e.item === logKey(it)).flatMap(e => e.answers || []);
  statsAnswers = [...logged, ...(run?.quiz?.answers || [])];
  // Absolute pitch: by the note that sounded.
  const heard = isPitch(cueOf(it));
  if (heard) statsAnswers = statsAnswers.map(a => ({ ...a, rootWritten: a.targetWritten }));
  const mixed = !heard && !isAlone(cueOf(it));
  $('#qsWhat').textContent = `${heard ? 'R' : `${it.title} — r`}ight answers out of the last ${KEY_LAST} ${heard ? 'on each note' : 'in each key'}.${mixed ? ' Tap a key to see what you missed.' : ''}`;
  // Absolute pitch: where he is first (its rounds, and what comes next).
  const whole = heard && events.find(e => e.item === 'pitch' && e.pitch && e.answers);
  $('#qsWhere').innerHTML = heard ? whereHTML(planNow(), whole ? `${whole.pitch.step === 'one' ? `${NOTES[whole.pitch.note]} ` : ''}${STEP_NAME[whole.pitch.step]} ${whole.answers.filter(a => a.ok).length}/${whole.answers.length}, ${ago(whole.t)}` : null) : '';
  $('#statsDlg').classList.toggle('where', heard);
  const byEar = cueOf(it).asks === 'heard';
  if (byEar) $('#qsWhat').textContent = `${it.title} — the last ${MIX_LAST} times you answered each one.`;
  $('#statsDlg').classList.toggle('byear', byEar);
  $('#qsMix').innerHTML = byEar ? mixHTML(statsAnswers, cueOf(it).pad) : '';
  $('#qsHead').textContent = heard ? 'Where you are' : byEar ? 'Your degrees' : 'Your keys';
  $('#qsKeys').innerHTML = byEar ? '' : keyScoresHTML(statsAnswers);
  $('#qsKeys').classList.toggle('mixed', mixed);
  $('#qsMissed').innerHTML = '';
  $('#statsDlg').showModal();
});
$('#qsKeys').addEventListener('click', e => {
  const b = e.target.closest('[data-k]');
  if (!b || isAlone(cueOf(current())) || isPitch(cueOf(current()))) return;      // one question: the key's figure says it all
  $$('#qsKeys button').forEach(k => k.classList.toggle('on', k === b));
  const alone = asksDegree(cueOf(current())) ? null
    : [...events].reverse().filter(x => x.answers && isAlone(exerciseOf(x.item))).flatMap(x => x.answers);
  $('#qsMissed').innerHTML = missedHTML(Number(b.dataset.k), statsAnswers, alone);
});
$('#statsDlg').addEventListener('click', e => { if (e.target === $('#statsDlg')) $('#statsDlg').close(); });   // a tap beside it
$('#statsDlg').addEventListener('close', () => { if (statsPaused && run?.paused) resumeRun(); statsPaused = false; });
// --- Visualization (calls.js): the voice calls a chord every `callGap`
// seconds, its symbol on the stage for a glance; he sees the degrees in his
// head. The gap is picked where the others have their tempo.
const GAP_KEY = 'woodshed.v2.callGap';            // this device
let callGap = GAPS.includes(Number(ls(GAP_KEY))) ? Number(ls(GAP_KEY)) : DEFAULT_GAP;
$('#gapKeys').innerHTML = GAPS.map(g => `<button data-gap="${g}" aria-label="${g} second${g > 1 ? 's' : ''}">${g}</button>`).join('');
function drawGap() {
  $$('#gapKeys button').forEach(b => { const on = Number(b.dataset.gap) === callGap; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
}
drawGap();
$('#gapKeys').addEventListener('click', e => {
  const g = Number(e.target.closest('[data-gap]')?.dataset.gap);
  if (!g || g === callGap) return;
  callGap = g;
  ls(GAP_KEY, String(g));
  drawGap();
  drawCalls();
  if (tab === 'program') renderList();              // its rows say where the degrees stand at this gap
  againCalls();
});
// Something the loop is made of changed: made again, from the chord it's on.
const againCalls = () => { if (run?.calls && !run.paused) run.calls.retime(); };   // paused: ▶ Go on picks it up
// The degree he's on: the one he tapped, else the first not passed at this
// gap; null on any other exercise.
function degreeOf(it) {
  const s = degreesAt(it);
  return !s ? null : s.all.includes(it.degree) ? it.degree : s.left[0] || s.all[0];
}
// The answer at the half, two ways, each on or off (this device).
const ANSWER_KEYS = { chord: 'woodshed.v2.callChord', whisper: 'woodshed.v2.callWhisper' };
const answers = { chord: ls(ANSWER_KEYS.chord) !== '0', whisper: ls(ANSWER_KEYS.whisper) === '1' };
for (const [how, id] of [['chord', '#ansChord'], ['whisper', '#ansWhisper']]) {
  $(id).checked = answers[how];
  $(id).addEventListener('change', e => { answers[how] = e.target.checked; ls(ANSWER_KEYS[how], answers[how] ? '1' : '0'); againCalls(); });
}
const answered = () => Object.keys(answers).filter(how => answers[how] && (how !== 'whisper' || canWhisper(callGap)));
// The board: each degree's best standing gap and when; lit if that's the gap
// picked or shorter. A tap works on that one.
function drawDegrees() {
  const s = degreesAt(current()), on = degreeOf(current());
  $('#degKeys').style.setProperty('--n', Math.ceil(s.all.length / 2));
  $('#degKeys').innerHTML = s.all.map(d => {
    const e = s.best[d];
    return `<button data-d="${d}" class="${[e && e.gap <= callGap ? 'there' : '', d === on ? 'on' : ''].join(' ')}" aria-pressed="${d === on}" ` +
      `aria-label="The ${degreeLabel(d)}, ${e ? `passed at ${e.gap} s, ${ago(e.t)}` : 'not passed'}"><b>${degreeLabel(d)}</b><i>${e ? `${e.gap} s` : '·'}</i><small>${e ? agoShort(e.t) : ''}</small></button>`;
  }).join('');
  $('#degCount').textContent = `${s.all.length - s.left.length}/${s.all.length} at ${callGap} s`;
}
function workOn(degree) {
  if (degree === current().degree) return;
  changeItem({ degree });
  againCalls();
}
$('#degKeys').addEventListener('click', e => { const d = e.target.closest('[data-d]')?.dataset.d; if (d) workOn(d); });
let callsNote = '';                               // why the last Start didn't: the voice wasn't there
function drawCalls() {
  for (const id of ['#nextKey', '#cueCount', '#showNext', '#droneSel', '#hintBtn']) $(id).hidden = true;
  drawBoard();
  $('#itOpts').hidden = $('#cue').hidden = false;
  $('#itStage').classList.add('has-cue');
  drawDegrees();
  $('#ansWhisper').disabled = !canWhisper(callGap);   // no room between calls
  const step = run?.call;
  $('#cue').innerHTML = step ? `<div class="cue-big">${chordHTML(step.key, step.quality)}</div>`
    : `<div class="q-idle">${run && !run.paused ? 'Getting the calls ready…' : callsNote || `She calls a chord. See its ${degreeLabel(degreeOf(current()))} in your head.`}</div>`;
}
function playCalls() {
  callsNote = '';
  run.call = null;
  run.calls = startCalls(callSteps(cueOf(run.it).qualities, run.it.path || DEFAULT_PATH), {
    gap: () => callGap,
    answer: () => (answered().length ? { degree: degreeOf(run.it), chord: answers.chord, whisper: answered().includes('whisper'), offset: HORNS[horn()].offset } : null),
    show: step => { if (run) { run.call = step; drawCalls(); } },
    beat: b => $$('#beats i').forEach((el, i) => el.classList.toggle('on', i === b)),
    failed: () => { callsNote = 'The voice didn\'t load. Try again with a signal.'; stopRun(); } });
}

// An electric horn's note (horn/horn.js). In Degrees, an answer, as a tap on
// it is ("Which degree" asks for a number, not a note: nothing to hear). On
// a scale or an arpeggio it's kept, for the read once he stops.
function hornNote({ written, ...how }) {
  if (!run || run.paused) return;
  if (run.quiz) { if (!asksDegree(cueOf(run.it))) run.quiz.tap(written, how); return; }
  if (!isRead(cueOf(run.it))) return;
  const key = listenKey(), bpm = tempo.get(), { sounding } = HORNS[horn()];
  let s = run.heard.at(-1);
  if (!s || s.stop || s.key !== key || s.bpm !== bpm || s.sounding !== sounding) run.heard.push(s = { key, bpm, sounding, notes: [] });
  s.notes.push([how.midi, Math.round(how.at - run.began)]);
}
// The read (read.js; boss, 2026-12-23): how much was in order, how even —
// only what was heard, never a verdict. In the beat lights' place, paused or
// stopped, till the next Start or another exercise; nothing while he plays
// (learn = look, play = listen) and nothing at all without a horn.
const isRead = ex => ex?.set === 'scales' || ex?.set === 'arpeggios';
let heardRead = null;                             // {it (its id), html}
function readHeard() {
  const { it, heard } = run, ex = cueOf(it);
  const r = heard.length && readRun(heard.map(s => ({ ...s, notes: s.notes.map(([midi, at]) => ({ note: midi - s.sounding, at })) })), key => cycleOf(ex, key));
  heardRead = r ? { it: it.id, html: readHTML(r, (key, note) => noteIn(ex, key, note)) } : null;
  drawRead();
}
function drawRead() {
  const on = heardRead?.it === current()?.id && (!run || run.paused);
  $('#read').hidden = !on;
  $('#read').innerHTML = on ? heardRead.html : '';
  document.body.classList.toggle('reading', on);
}
// The answer heard: its chord, and the note over it, at the horn's pitch.
function soundAnswer(q) {
  const { offset } = HORNS[horn()];
  playChord(concertPc(q.root, offset), q.quality, 0.9);
  playNoteOver(concertPc(q.target, offset), 0.9);
}

// "Next ›": on at once; the drone follows from the next bar's 1 (never a
// second chord struck over the one ringing — boss, 2026-12-20: the chords
// "overlap or sound for too long").
// "Show next" (boss, 2026-12-20): the coming chord on the last beat, or
// never — one setting for every exercise, on by default.
const SHOW_NEXT_KEY = 'woodshed.v2.showNext';
let showNext = (() => { try { return localStorage.getItem(SHOW_NEXT_KEY) !== '0'; } catch { return true; } })();
$('#showNext').addEventListener('click', () => {
  showNext = !showNext;
  try { localStorage.setItem(SHOW_NEXT_KEY, showNext ? '1' : '0'); } catch { /* private mode: this session only */ }
  $('#showNext').classList.toggle('on', showNext);
  if (!showNext) $('#itStage').classList.remove('next-on');
});

function tapNext() {
  if (!cue) return;
  if (cue.hold !== null) {                        // one key: the next tile, at its own tempo
    const picked = normKeys(current().keys) || ALL_KEYS;
    return practise(true, picked.find(k => k > cue.hold) ?? picked[0]);
  }
  if (cue.ex.advance !== 'tap') return;
  advanceStep();
  cue.moved = true;
  cueMoved();
}
$('#nextKey').addEventListener('click', tapNext);

// A tap anywhere on the stage pauses a run, another carries on (boss,
// 2026-12-20: "when you tap on the screen, it should pause") — on every
// screen that runs one. Its own controls (selects, buttons) don't count.
$('#itStage').addEventListener('click', e => {
  if (!run || e.target.closest('button, select')) return;
  if (run.paused) resumeRun(); else pauseRun();
});

// The drone the cue asks for now (what the next strike plays); none when
// the keys are done, or when he wants none.
function applyDrone() {
  const it = current();
  if (!cue || cue.done || !it || (it.drone || 'none') === 'none') return stopDrone();
  const d = droneOf(cue.ex, cue.steps[cue.i]);
  setDrone(droneNotes(it.drone, d.root, d.quality));
}
// A change under the cue: kept, the cue rebuilt; the drone follows from
// the next bar.
function changeItem(change) {
  const it = current();
  if (!it) return;
  Object.assign(it, change);
  persist(it);
  renderItem();
  if (tab === 'program') renderList();
  applyDrone();
}
$('#pathSel').addEventListener('change', e => {
  changeItem({ path: e.target.value });
  if (!run?.calls) return;                        // the calls follow the new path at once
  run.calls.stop();
  playCalls();
  if (run.paused) run.calls.pause();
});
$('#droneSel').addEventListener('change', e => changeItem({ drone: e.target.value }));
$('#keySel').addEventListener('change', e => changeItem({ key: Number(e.target.value) }));
$('#qualSel').addEventListener('change', e => changeItem({ quality: e.target.value }));
$('#barsSel').addEventListener('change', e => changeItem({ bars: Number(e.target.value) }));
$('#bpbSel').addEventListener('change', e => {
  if (run) stopRun();
  changeItem({ bpb: Number(e.target.value) });
});
$('#timerSel').addEventListener('change', e => {
  timerMin = Number(e.target.value);
  ls(TIMER_KEY, String(timerMin));
  showClock();
});

// ▶ Listen: a cell heard — its chord soft on the piano, the line over it,
// a note a beat at the tempo (v1's preview, audio.js; the key doesn't
// matter: C, the cell's root at concert C5).
function hearCell(cell) {
  if (!cell) return;
  initAudio();
  playPreview(0, cell.quality, cell.notes.map(n => 72 + noteSemis(cell.quality, n)), 60 / Math.max(60, tempo.get())).catch(() => {});      // (no piano: silence)
}
// ▶ Listen on a scale or arpeggio (boss, 2026-12-21: "hear an example of
// the broken thirds, the fourths, the arpeggios … across the range of a
// standard horn"): v1's Listen (scales.js), taken — a count-in, then the
// exercise's line (lines.js) corner to corner from the lowest root, on the
// piano at the pitch the horn sounds (⚙ Your sax), over the click, in
// the key on screen at the tempo on the strip; round again, count-in and
// all, until Stop — or by itself after a minute, if he walks away. Going
// round the keys (All 12), each once, and it stops after the last. Next ›
// moves it to the next key at once; a new tempo is heard from the next
// pass. Nothing is logged. The line is rendered once per key and tempo
// (audio.js renderLine), as v1's.
const LISTEN_MAX_MS = 60000;
const COUNT_IN = 4;
const listenKey = () => (cue ? cue.steps[Math.min(cue.i, cue.steps.length - 1)].key : 0);
function showListen() {
  $('#listenBtn').textContent = listen ? '■ Stop' : '▶ Listen';
  $('#listenBtn').classList.toggle('on', !!listen);
}
function startListen() {
  const it = current();
  if (!it || run) return;
  initAudio();
  listen = { it, timers: [], line: null, max: setTimeout(stopListen, LISTEN_MAX_MS) };
  showListen();
  keepAwake();
  listenPass();
}
function listenPass() {
  const mine = listen;
  if (!mine) return;
  mine.timers.forEach(clearTimeout);
  mine.timers = [];
  stopAll();
  const ex = cueOf(mine.it);
  const key = listenKey();
  const line = lineOf(ex, key);
  if (!line) return stopListen();
  const bpm = tempo.get(), beat = 60000 / bpm, bpb = mine.it.bpb || 4;
  const t0 = performance.now() + 150;
  const beats = COUNT_IN + Math.ceil(line.notes.length / line.perBeat);
  for (let b = 0; b < beats; b++) {
    click(audioTimeAt(t0 + beat * b), b % bpb === 0);
    mine.timers.push(setTimeout(() => $$('#beats i').forEach((el, i) => el.classList.toggle('on', i === b % bpb)), t0 + beat * b - performance.now()));
  }
  const sig = `${ex.id}|${key}|${bpm}|${horn()}`;
  if (mine.line?.sig !== sig) {
    mine.line = { sig, buf: renderLine(line.notes.map(w => w + HORNS[horn()].sounding), beat / line.perBeat / 1000) };
  }
  mine.line.buf.then(buf => { if (listen === mine) playLine(buf, audioTimeAt(t0 + beat * COUNT_IN)); }, () => { if (listen === mine) stopListen(); });
  mine.timers.push(setTimeout(listenOn, t0 + beat * beats - performance.now()));
}
function listenOn() {
  if (rolls() && cue.steps.length > 1) {
    const last = cue.i + 1 >= cue.steps.length;
    rollOn();
    drawCue();
    if (last) return stopListen();
    clearTimeout(listen.max);
    listen.max = setTimeout(stopListen, LISTEN_MAX_MS);
  }
  listenPass();
}
function stopListen() {
  stopHearing();
  if (!listen) return;
  listen.timers.forEach(clearTimeout);
  clearTimeout(listen.max);
  listen = null;
  stopAll();
  $$('#beats i').forEach(el => el.classList.remove('on'));
  if (!run) letSleep();
  showListen();
}
$('#listenBtn').addEventListener('click', () => {
  const ex = cueOf(current());
  if (ex?.set === 'cells') return hearCell(ex.cell);
  if (listen) stopListen(); else startListen();
});

// --- A run: the timer and (if on) the metronome, the drone with it.
// Start → Pause / Stop; paused, ▶ carries on (the click and the clock both
// hold). The length is picked beside Start (∞ = count up).
let run = null;                                   // {t0, acc, paused, it, tick, skip, barN, keys (gone through), began,
                                                  // heard (a horn's notes: a stretch per key and tempo, and per go between pauses), heardLogged (how many of them)}
let lastSecs = 0;                                 // the last run's length, for the journal
let timeUp = false;                               // the countdown ran out: "Time" stays up
// Silence before the next bar's chord: a quarter second (no overlap — boss,
// 2026-12-20), but at most 8 % of the bar: a fixed gap reads as a hole at
// fast tempos (v1's lesson, SOLVED.md "The gap at fast tempos"). The
// piano's damper (τ 70 ms) has mostly died by then.
const chordGap = barSec => Math.min(0.25, Math.max(0.1, barSec * 0.08));
const metro = createMetronome({
  // Each beat as heard: its light. In the last bar before the cue moves on,
  // the next chord (small, at the right) fades in over the third beat, so
  // it's fully on at the fourth (boss, 2026-12-20) — in 2/4, over the
  // second half of the last beat — and is gone on the 1.
  onBeat: b => {
    $$('#beats i').forEach((el, i) => el.classList.toggle('on', i === b));
    const bpb = run?.it.bpb || 4, from = Math.max(1, bpb - 2);
    const coming = run && rolls() && run.barN + 1 >= barsHere();
    const stage = $('#itStage');
    if (b === 0 || !coming || !showNext) return stage.classList.remove('next-on');
    if (b === from && !stage.classList.contains('next-on')) {
      const beat = 60 / tempo.get();
      stage.style.setProperty('--fade', `${from === bpb - 1 ? beat / 2 : beat}s`);
      stage.classList.add('next-on');
    }
  },
  // Each bar's 1, as scheduled: a bar-by-bar cue moves on (not the first
  // bar after Start or Go on — that one plays what's on screen; then every
  // `bars` bars), shown when it's heard; the drone is struck with the click.
  onBar: (t, barSec, at) => {
    if (!run) return;
    if (run.skip) run.skip = false;
    else if (rolls() && ++run.barN >= barsHere()) {
      run.barN = 0;
      rollOn();
      applyDrone();
      setTimeout(drawCue, Math.max(0, at - performance.now()));
    }
    // Rung to a quarter second before the next bar's 1, so its release has
    // died before the next chord (the damper, τ 70 ms) — no overlap.
    strike(t, Math.max(0.3, barSec - chordGap(barSec)));
  },
});

// By the wall clock (`t0`): performance.now can stand still while the phone
// sleeps, and a free exercise is timed through that.
const elapsed = () => (run ? (run.acc + (run.paused ? 0 : Date.now() - run.t0)) / 1000 : lastSecs);
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
// The time: in the corner, small — or big on the stage for a free item (no
// beat to show there). A countdown says what's left; a count-up, how long.
function showClock() {
  if (!current()) return;
  const secs = elapsed();
  const t = timeUp ? 'Time' : timerMin && !isPitch(cueOf(current())) ? `${fmt(Math.max(0, timerMin * 60 - secs))} left` : fmt(secs);
  $('#clock').textContent = t;
  $('#bigClock').textContent = t;
}

function showControls() {
  $('#go').textContent = !run ? '▶ Start' : run.paused ? '▶ Go on' : '⏸ Pause';
  $('#go').classList.toggle('running', !!run && !run.paused);
  $('#stop').hidden = !run;
  $('#addTime').hidden = !!run || current()?.kind !== 'free';
  document.body.classList.toggle('quizrun', !!run && isQuiz(cueOf(run.it)));
  $('#itEdit').disabled = !!run;
}

function startRun() {
  const it = current();
  if (!it) return;
  stopListen();                                   // his turn: the example stops
  lastSecs = 0;
  timeUp = false;
  noPiano = null;
  run = { t0: Date.now(), acc: 0, seen: 0, logged: 0, round: newId(), paused: false, it, skip: true, barN: 0, keys: new Map(),
          began: performance.now(), heard: [], heardLogged: 0 };
  heardRead = null;
  drawRead();
  if (cue) drawCue();                             // the first key counts as gone through
  applyDrone();
  if (isPitch(cueOf(it))) playPitch();
  else if (isQuiz(cueOf(it))) {
    initAudio();
    // The deck leans to what he's missed, on any level, any day — at this
    // game: finding a note and naming its degree are two skills.
    const naming = asksDegree(cueOf(it)), hears = hearsDegree(cueOf(it));
    const past = [...events].reverse().filter(e => e.answers && exerciseOf(e.item)?.asks === cueOf(it).asks).flatMap(e => e.answers);
    const begin = () => startQuiz(newDeck(cueOf(it).level.cells, past, { naming }), {
      naming, secs: () => answerSecs,
      // (Once told, time for it to ring; Next › goes on at once.)
      ...(hears ? { lead: { ms: NOTE_AFTER_S * 1000, before: heardChord, sound: q => heardNote(q) }, rightMs: 3000, toldMs: quiz => (saidNote(quiz) === null ? NOTE_AFTER_S + HELD_S : COMPARED.at(-1)[2]) * 1000 } : {}),
      // By ear, a right answer's note is still sounding; a miss is heard again, with its name.
      told: q => { if (!hears) soundAnswer(q); else if (!run.quiz.answer.ok) heardMiss(run.quiz); },
      wrong: () => { if (!hears) playBrum(); navigator.vibrate?.(150); },   // no "brum" over a note he's listening to
      changed: quiz => { if (run) { run.quiz = quiz; drawQuiz(); } } });
    // By ear, the piano and the bass first, for the first chord too; without the
    // bass it goes on, without the piano there's no question. The others sound
    // only at the answer: no wait.
    const mine = run, piano = loadPiano();
    if (hears) {
      Promise.all([piano, loadTrio().catch(() => {})])
        .then(() => { if (run === mine) { begin(); if (run.paused) run.quiz.pause(); } }, () => { if (run === mine) { stopRun(); pianoFailed(); } });
    } else { piano.catch(() => {}); begin(); }
  }
  if (isCalls(cueOf(it))) { initAudio(); playCalls(); drawCalls(); }
  if (isHands(cueOf(it))) { playHands(); drawHands(); }
  if (isSing(cueOf(it))) playSing();
  if (clicks(it)) metro.start(tempo.get(), it.bpb || 4);
  run.tick = setInterval(() => {
    showClock();
    const secs = elapsed(), end = isPitch(cueOf(run.it)) || run.hands ? 0 : timerMin * 60;     // (hands-free: when its sound ends)
    if (!end || secs < end) { run.seen = secs; return; }
    // Ran out while he was away (no ticks then): the time is the countdown's.
    // Not when he picks a shorter one than he's already played.
    if (run.seen < end) { run.acc = end * 1000; run.t0 = Date.now(); }
    stopRun(true);
  }, 200);
  showControls();
  if (!run.hands) keepAwake();                      // hands-free is for the pocket
}

// The screen stays on while a run is going (paused too — he's still at the
// horn). The browser drops the lock when the page is hidden: it's asked for
// again on return. A lock granted after Stop is let go at once.
let wake = null;
function keepAwake() {
  navigator.wakeLock?.request('screen')
    .then(l => { if (run || listen) wake = l; else l.release().catch(() => {}); })
    .catch(() => { /* refused or unsupported: fine */ });
}
function letSleep() { wake?.release().catch(() => {}); wake = null; }

// Away from the app mid-run (another app, the screen off): the run pauses,
// as v1 stops its rounds (drill.js) — the click and drone don't play on
// unseen, and there's no burst of catch-up beats on return. He carries on
// with ▶ Go on.
// A FREE exercise runs on (boss, 2026-12-26): it's only a timer, and he plays
// along to another app meanwhile. Android may close this one behind his back,
// so what was played is logged on leaving and the run noted down (AWAY_KEY):
// back, it's going still, or is started again from the note. Away longer than
// AWAY_MAX_MS he forgot it: paused at the time he left.
const AWAY_KEY = 'woodshed.v2.away', AWAY_MAX_MS = 3 * 3600000;
function leave() {
  stopListen();
  if (!run || run.paused) return;
  if (run.hands) { logTime(false); return; }        // it plays on: that's what it's for
  if (run.it.kind !== 'free') { pauseRun(); return; }
  // The time counts as logged only once it's written: on a refresh the page
  // dies before that, and the minutes would be lost.
  const { it, round, logged } = run, at = Date.now(), secs = elapsed();
  const note = done => JSON.stringify({ item: it.id, round, at, secs, logged: done }), first = note(logged);
  ls(AWAY_KEY, first);
  logTime(false)?.then(() => { if (ls(AWAY_KEY) === first) ls(AWAY_KEY, note(secs)); });
}
function comeBack() {
  const away = JSON.parse(ls(AWAY_KEY) || 'null');
  ls(AWAY_KEY, '');
  if (!away) return;
  if (!run) {
    if (!items.some(i => i.id === away.item)) return;
    open(away.item);
    startRun();
    Object.assign(run, { round: away.round, logged: away.logged, acc: away.secs * 1000, t0: away.at, seen: away.secs });
  }
  if (!timerMin && Date.now() - away.at > AWAY_MAX_MS) {
    run.acc = away.secs * 1000;
    run.t0 = Date.now();
    pauseRun();
  }
}
// Back in the app: a sync, so what the iPad changed meanwhile shows
// (an unchanged repo costs one request).
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { leave(); return; }
  comeBack();
  if (run && !run.hands) keepAwake();
  runSync();
});

// The time played since it was last logged, for the journal (nothing asked;
// tools log nothing). On Pause as well as Stop (boss, 2026-12-22): paused,
// then the app closed, the minutes were lost. Degrees only on Stop: its
// answers are one round. Under MIN_RUN_S it waits for the next Pause or
// Stop, and a run that short in all is a mis-tap. Synced at once, like v1
// after every round. → a promise of the write, when there's something to log.
function logTime(stopping) {
  const { it, quiz } = run;
  if (it.tool || (quiz && !stopping)) return;
  const secs = elapsed() - run.logged, sung = run.sung?.slice(run.sungLogged);
  const least = stopping && run.logged ? 1 : MIN_RUN_S;
  if (secs < least && !quiz?.answers.length && !sung?.length) return;
  if (sung) run.sungLogged = run.sung.length;
  run.logged += secs;
  const keys = run.keys.size ? [...run.keys.keys()] : null;
  const tempos = new Set(run.keys.values()).size > 1 ? Object.fromEntries(run.keys) : null;
  run.keys = new Map();                           // the next stretch's own (the redraw below adds the one on screen)
  const heard = run.heard.slice(run.heardLogged);
  run.heardLogged = run.heard.length;
  const saved = logRun(it, { round: run.round, bpm: clicks(it) ? tempo.get() : null, secs, keys, tempos, answers: quiz?.answers, heard, gap: run.calls && callGap, degree: degreeOf(it), answer: run.calls && answered(), sung,
                             pitch: run.pitch && { note: run.pitch.note, step: run.pitch.step, set: run.pitch.set, ...(run.pitch.octaves ? { octaves: run.pitch.octaves } : {}), ...(run.pitch.step === 'test' && run.pitch.due ? { cold: true } : {}) } });
  saved.then(() => { reload(); runSync(); });
  return saved;
}

function pauseRun() {
  run.acc += Date.now() - run.t0;
  run.paused = true;
  if (run.heard.length) run.heard.at(-1).stop = true;   // the next note starts a stretch of its own
  readHeard();
  logTime(false);
  run.quiz?.pause();
  if (run.intro) { clearTimeout(run.intro.timer); stopAll(); }
  run.calls?.pause();
  run.hands?.pause();
  if (run.hands) drawHands();
  if (run.sing) { run.sing.pause(); stopAll(); drawSing(); }
  metro.stop();
  $$('#beats i').forEach(el => el.classList.remove('on'));
  $('#itStage').classList.remove('next-on');
  showClock();
  showControls();
}

function resumeRun() {
  run.t0 = Date.now();
  run.paused = false;
  run.skip = true;
  run.barN = 0;
  run.quiz?.resume();
  if (run.intro) introduce();
  run.calls?.resume();
  run.hands?.resume();
  if (run.hands) drawHands();
  if (run.sing) { run.sing.resume(); drawSing(); }
  drawRead();
  if (clicks(run.it)) metro.start(tempo.get(), run.it.bpb || 4);
  showControls();
}

// Stop. `ended`: the countdown ran out — a ping and "Time" say so.
function stopRun(ended = false) {
  if (!run) return;
  const secs = elapsed();
  const { it } = run;
  const { sung } = run, answers = run.quiz?.answers, played = run.pitch && { ...run.pitch, cold: run.pitch.due };
  ls(AWAY_KEY, '');                               // over, even if it ran out while he was away
  readHeard();
  logTime(true);
  run.quiz?.stop();
  clearTimeout(run.intro?.timer);
  if (run.pitch) stopAll();                         // a note that would ring on
  run.calls?.stop();
  run.hands?.stop();
  run.sing?.stop();
  clearInterval(run.tick);
  metro.stop();
  run = null;
  drawRead();
  letSleep();
  if (isCalls(cueOf(current()))) drawCalls();
  if (isHands(cueOf(current()))) drawHands();
  if (sung?.length) singDone = { it: it.id, sung };
  if (isSing(cueOf(current()))) drawSing();
  if (!answers && isPitch(cueOf(current()))) drawQuiz();   // stopped before the first note
  if (answers) { quizDone = { it: it.id, answers, pitch: played }; pitchDo = null; if (current()?.id === it.id) drawQuiz(); }
  lastSecs = secs;
  $$('#beats i').forEach(el => el.classList.remove('on'));
  $('#itStage').classList.remove('next-on');
  showControls();
  timeUp = ended;
  if (ended) playPing(0);
  showClock();
}

$('#go').addEventListener('click', () => (!run ? startRun() : run.paused ? resumeRun() : pauseRun()));
$('#stop').addEventListener('click', () => stopRun());

// His verdict, any time — mid-run, after it, without one: passed at the
// tempo on screen, or not yet. Several in a row (140 ✓, then 150) is fine.
// Round the keys it's for the key on screen, and moves on to the next.
let judging = false;                              // one at a time: a double tap would grade the next key too
async function verdict(pass, keys = judgedKeys()) {
  const it = current();
  if (!it || it.tool || judging) return;
  if (isPitch(cueOf(it))) return judgePitch(it, pass);
  judging = true;
  const degree = degreeOf(it);
  const before = standsAt(it, tempo.get())?.left.length;
  if (cue) cue.moved = true;                      // graded: the key on screen stays until moveOn, whatever is left now
  try {
    await logResult(it, { pass, bpm: clicks(it) ? tempo.get() : null, secs: elapsed(), note: $('#note').value.trim(), keys, gap: isCalls(cueOf(it)) && callGap, degree, answer: degree && answered() });
    $('#note').value = '';
    await reload();
    if (current() === it) moveOn(it, keys, before > 0);
    // A degree passed: on to the next one left at this gap. Not yet: he stays on it.
    if (degree && current() === it) {
      const { all, left } = degreesAt(it), at = all.indexOf(degree);
      workOn(!pass ? degree : [...all.slice(at + 1), ...all.slice(0, at)].find(d => left.includes(d)) || degree);
    }
  } finally { judging = false; }
  runSync();
}
$('#pass').addEventListener('click', () => verdict(true));
$('#notYet').addEventListener('click', () => verdict(false));

// The keys picker: all 12, or the few he's on (keys.js). Each tap applies
// at once (the cue rebuilds); none picked isn't kept — it says so, and the
// keys stay as they were. Under each key, its best pass on this exercise.
let kpPick = [];
function drawKeys() {
  const it = current();
  if (!it) return;
  const best = bestByKey(results.filter(e => e.item === logKey(it)));
  $('#kpWhat').textContent = `${it.title} — the keys to go through, along the key path. Under each, its best pass.`;
  $('#kpKeys').innerHTML = ALL_KEYS.map(k => `<button type="button" data-k="${k}" class="${kpPick.includes(k) ? 'on' : ''}">` +
    `<b>${NOTES[k]}</b><i>${best[k] ? (best[k].bpm || '✓') : '·'}</i></button>`).join('');
  $('#kpHint').textContent = !kpPick.length ? 'Pick at least one key.'
    : kpPick.length === 12 ? 'All 12 keys.' : `${kpPick.length} key${kpPick.length > 1 ? 's' : ''}: a pass counts for these only.`;
}
function pickKeys(pick) {
  kpPick = [...pick].sort((a, b) => a - b);
  if (kpPick.length) changeItem({ keys: normKeys(kpPick) });
  drawKeys();
}
$('#keysBtn').addEventListener('click', () => {
  const it = current();
  if (!it) return;
  kpPick = normKeys(it.keys) || [...ALL_KEYS];
  drawKeys();
  $('#keysDlg').showModal();
});
$('#kpKeys').addEventListener('click', e => {
  const b = e.target.closest('[data-k]');
  if (!b) return;
  const k = Number(b.dataset.k);
  pickKeys(kpPick.includes(k) ? kpPick.filter(x => x !== k) : [...kpPick, k]);
});
$('#kpAll').addEventListener('click', () => pickKeys(ALL_KEYS));
$('#kpNone').addEventListener('click', () => pickKeys([]));

// ☆: a library exercise into the program, with its settings — its keys
// too: "Major · linear" in all 12 and in E♭ B♭ (for a tune) are two rows,
// one history (boss, 2026-12-21).
const inProgramAs = it => items.some(i => i.ex === it.id && sameKeys(i.keys, it.keys));
$('#itStar').addEventListener('click', () => {
  const it = current();
  if (!it?.lib || inProgramAs(it)) return;
  items.push(normalise({ kind: 'library', ex: it.id, title: it.title, notes: it.notes, bpm: it.bpm, goal: it.goal, path: it.path, drone: it.drone, degree: it.degree, keys: it.keys }));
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

// --- Tapping, holding and dragging program rows.
$('#items').addEventListener('click', e => {
  const row = e.target.closest('.row');
  if (held) { held = false; return; }             // the release of a hold: the menu's up, not the item
  if (row && !e.target.closest('.grip')) open(row.dataset.id);
});

// Hold a row (boss, 2026-12-21: deleting meant open it, ✎, Delete): a
// menu by the finger — Enter time (no timer needed), Edit, Delete (Remove for a library exercise: its
// history stays either way), Cancel. Delete asks for a second tap instead
// of a browser confirm. A move cancels the hold (he's scrolling); the grip
// keeps the drag. Android's own long-press (contextmenu) and a desktop
// right-click open the same menu.
const HOLD_MS = 500, HOLD_SLOP = 8;              // how long, and how far the finger may wander
let hold = null;                                  // {timer, x, y}
let held = false;                                 // a hold just opened the menu: swallow its click
let menuFor = null;                               // the item the menu is about
function openRowMenu(row, x, y) {
  const it = items.find(i => i.id === row.dataset.id);
  if (!it || $('#rowMenu').open) return;
  menuFor = it;
  $('#rmTitle').textContent = it.title;
  $('#rmDelete').textContent = it.ex ? 'Remove from the program' : 'Delete';
  $('#rmDelete').classList.remove('armed');
  navigator.vibrate?.(12);
  const m = $('#rowMenu');
  m.showModal();
  // By the finger, kept on screen.
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.max(8, Math.min(x - r.width / 2, innerWidth - r.width - 8))}px`;
  m.style.top = `${Math.max(8, Math.min(y + 12, innerHeight - r.height - 8))}px`;
}
const endHold = () => { if (hold) clearTimeout(hold.timer); hold = null; };
$('#items').addEventListener('pointerdown', e => {
  const row = e.target.closest('.row');
  if (!row || e.target.closest('.grip') || e.button > 0) return;
  held = false;
  const { clientX: x, clientY: y } = e;
  hold = { x, y, timer: setTimeout(() => { hold = null; held = true; openRowMenu(row, x, y); }, HOLD_MS) };
});
$('#items').addEventListener('pointermove', e => {
  if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > HOLD_SLOP) endHold();
});
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('#items').addEventListener(ev, endHold);
$('#items').addEventListener('contextmenu', e => {
  const row = e.target.closest('.row');
  if (!row) return;
  e.preventDefault();
  endHold();
  held = true;
  openRowMenu(row, e.clientX, e.clientY);
});
$('#rmTime').addEventListener('click', () => { $('#rowMenu').close(); openTime(logKey(menuFor)); });
$('#rmEdit').addEventListener('click', () => { $('#rowMenu').close(); openEditor(menuFor); });
$('#rmDelete').addEventListener('click', () => {
  const b = $('#rmDelete');
  if (!b.classList.contains('armed')) {
    b.classList.add('armed');
    b.textContent = menuFor.ex ? 'Tap again to remove' : 'Tap again to delete';
    return;
  }
  items = items.filter(i => i.id !== menuFor.id);
  if (openId === menuFor.id) { openId = null; document.body.classList.remove('itemview'); }
  commit();
  $('#rowMenu').close();
  renderList();
  renderItem();
});
$('#rmCancel').addEventListener('click', () => $('#rowMenu').close());
// A tap outside the menu (on its backdrop) closes it.
$('#rowMenu').addEventListener('click', e => { if (e.target === $('#rowMenu')) $('#rowMenu').close(); });
// Out of the open exercise, to its list (portrait: the list is behind it).
function toList() {
  if (run) stopRun();
  stopListen();
  showHint(false);
  document.body.classList.remove('itemview');
}
$('#back').addEventListener('click', toList);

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

// --- The editor. ＋ on the Program: pick the kind, then only what it needs
// — free (a name, a description), metronome (+ goal tempo), drone (+ the
// key, root or chord, the chord), drone sequence (+ the key path, bars per
// chord), from the library (a set, then one of its exercises). ✎ edits an
// item the same way. A library exercise's ✎ (Exercises) keeps to its notes
// and goal: its name is its recipe's — a cell's is his and can change; it
// retires instead of deleting, or deletes one of his he never played.
let editing = null;                               // the item being edited, or null for a new one
let ed = {};                                      // the editor's choices
const chips = (el, list, attr) => { el.innerHTML = list.map(([v, t]) => `<button type="button" data-${attr}="${v}">${t}</button>`).join(''); };
chips($('#edKind'), KINDS.map(k => [k, KIND_NAME[k]]), 'kind');
chips($('#edKey'), NOTES.map((n, k) => [k, n]), 'key');
chips($('#edQual'), QUALITY_ORDER.map(q => [q, QUALITY_NAME[q]]), 'q');
chips($('#edHarm'), [['root', 'Root'], ['chord', 'Chord']], 'harm');
chips($('#edBars'), [[1, '1 bar'], [2, '2 bars'], [4, '4 bars']], 'bars');
chips($('#edSet'), SETS.map(s => [s.id, s.name]), 'set');
$('#edPath').innerHTML = TEST_PATHS.map(id => `<option value="${id}">${KEY_PATHS[id].name}</option>`).join('');
const played = id => events.some(e => e.item === id);

function edShow() {
  const k = ed.kind, isLibItem = !!editing?.lib;
  const on = (sel, attr, v) => $$(`${sel} button`).forEach(b => b.classList.toggle('on', b.dataset[attr] === String(v)));
  on('#edKind', 'kind', k);
  on('#edKey', 'key', ed.key);
  on('#edQual', 'q', ed.quality);
  on('#edHarm', 'harm', ed.drone);
  on('#edBars', 'bars', ed.bars);
  on('#edSet', 'set', ed.set);
  $('#edKindRow').hidden = isLibItem;
  $('#edKind [data-kind="library"]').hidden = !!editing && editing.kind !== 'library';   // the picker is for new items
  $('#edKindWhat').textContent = {
    free: 'A name and a description — nothing plays.', metronome: 'The click under it.',
    drone: 'The click, and a root or chord held on a key.', sequence: 'The click, and the root or chord moving along a key path.',
    library: 'One of the library\'s exercises.' }[k] || '';
  $('#edDroneRow').hidden = isLibItem || !(k === 'drone' || k === 'sequence');
  $('#edKeyRow').hidden = k !== 'drone';
  $('#edSeqRow').hidden = k !== 'sequence';
  $('#edQualRow').hidden = ed.drone === 'root';
  $('#edLibRow').hidden = isLibItem || k !== 'library' || !!editing;
  $('#edGoalRow').hidden = k === 'free' || [isQuiz, isCalls].some(is => is(exerciseOf(isLibItem ? editing.id : k === 'library' ? ed.ex : null)));   // no tempo in those
  const cellEx = isLibItem && exerciseOf(editing.id)?.set === 'cells';
  $('#edTitle').disabled = isLibItem ? !cellEx : k === 'library';
  $('#edCell').hidden = !cellEx;
  if (k === 'library' && !editing) {
    const list = ed.set ? setExercises(ed.set, lib).live : [];
    $('#edEx').innerHTML = list.map(e => `<option value="${esc(e.id)}">${esc(e.title)}</option>`).join('');
    if (list.length && !list.some(e => e.id === ed.ex)) ed.ex = list[0].id;
    $('#edEx').value = ed.ex || '';
    $('#edEx').hidden = !list.length;
    $('#edTitle').value = ed.ex ? exerciseOf(ed.ex)?.title || '' : '';
  }
  $('#edTitle').placeholder = k === 'drone' || k === 'sequence' ? `Name (optional) — e.g. ${autoTitle()}` : 'Name';
}
function autoTitle() {
  if (ed.kind === 'drone') return `Drone on ${NOTES[ed.key]}${ed.drone === 'chord' ? QSYM[ed.quality] : ''}`;
  if (ed.kind === 'sequence') return `${KEY_PATHS[ed.path].name} · ${ed.drone === 'root' ? 'roots' : QUALITY_NAME[ed.quality]}`;
  return '';
}
const edPick = (sel, attr, field, num = false) => $(sel).addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) { ed[field] = num ? Number(b.dataset[attr]) : b.dataset[attr]; edShow(); }
});
edPick('#edKind', 'kind', 'kind');
edPick('#edKey', 'key', 'key', true);
edPick('#edQual', 'q', 'quality');
edPick('#edHarm', 'harm', 'drone');
edPick('#edBars', 'bars', 'bars', true);
edPick('#edSet', 'set', 'set');
$('#edPath').addEventListener('change', e => { ed.path = e.target.value; edShow(); });
$('#edEx').addEventListener('change', e => { ed.ex = e.target.value; edShow(); });

function openEditor(it) {
  editing = it;
  ed = { kind: it?.kind || 'metronome', key: it?.key ?? 0, quality: it?.quality || '7', drone: it?.drone && it.drone !== 'none' ? it.drone : 'chord',
         path: it?.path || 'cycle4', bars: it?.bars || 1, set: 'scales', ex: it?.ex || null };
  $('#edHead').textContent = it ? 'Edit exercise' : 'New exercise';
  $('#edTitle').value = it?.title || '';
  $('#edNotes').value = it?.notes || '';
  $('#edGoal').value = it?.goal || '';
  $('#edPath').value = ed.path;
  $('#edDelete').hidden = !it || (it.lib && lib.retired.includes(it.id));
  $('#edDelete').textContent = !it?.lib ? (it?.ex ? 'Remove' : 'Delete')
    : !exerciseOf(it.id).builtin && !played(it.id) ? 'Delete' : 'Retire';
  edShow();
  $('#editor').showModal();
}
$('#add').addEventListener('click', () => openEditor(null));
$('#itEdit').addEventListener('click', () => current() && openEditor(current()));
$('#edCancel').addEventListener('click', () => $('#editor').close());
$('#edForm').addEventListener('submit', e => {
  e.preventDefault();
  const goal = Number($('#edGoal').value) || null;
  const notes = $('#edNotes').value.trim();
  if (editing?.lib) {                             // a library exercise: notes, goal, a cell's name
    const cell = exerciseOf(editing.id)?.set === 'cells' ? cellById(exerciseOf(editing.id).cell.id) : null;
    const title = $('#edTitle').value.trim();
    if (cell && title && cell.name !== title) {
      cell.name = title;
      saveCellsNow();
      for (const i of items) if (i.ex === editing.id) i.title = title;
      commit();
      editing.title = title;
    }
    Object.assign(editing, { notes, goal });
    persist(editing);
    $('#editor').close();
    return renderExercises();
  }
  const k = ed.kind;
  if (k === 'library' && !editing && !ed.ex) return;
  const title = k === 'library' ? exerciseOf(ed.ex || editing.ex)?.title : $('#edTitle').value.trim() || autoTitle();
  if (!title) return $('#edTitle').focus();
  const fields = { kind: k, title, notes, goal, key: ed.key, quality: ed.quality, drone: ed.drone, path: ed.path, bars: ed.bars,
                   ex: k === 'library' ? ed.ex || editing?.ex : undefined };
  $('#editor').close();
  if (editing) {
    const i = items.findIndex(x => x.id === editing.id);
    const it = normalise({ ...editing, ...fields, id: editing.id });
    if (i >= 0) items[i] = it; else items.push(it);
  } else if (k === 'library' && items.some(i => i.ex === ed.ex && sameKeys(i.keys, settingsOf(lib, ed.ex).keys))) {
    // Already in the program with these keys: one row per exercise × keys.
    openId = items.find(i => i.ex === ed.ex && sameKeys(i.keys, settingsOf(lib, ed.ex).keys)).id;
  } else {
    if (k === 'library') {
      const st = settingsOf(lib, ed.ex);
      Object.assign(fields, { bpm: st.bpm, path: st.path, drone: st.drone, degree: st.degree, keys: st.keys });
    }
    const it = normalise({ id: newId(), bpm: 80, ...fields });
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
    if (del && items.some(i => i.ex === id)) {    // a deleted exercise leaves no dead row in the program
      items = items.filter(i => i.ex !== id);
      if (!items.some(i => i.id === openId)) openId = null;
      commit();
      renderList();
    }
    libItem = null;
    document.body.classList.remove('itemview');
    $('#editor').close();
    return renderExercises();
  }
  if (!confirm(`${editing.ex ? 'Remove' : 'Delete'} "${editing.title}"${editing.ex ? ' from the program' : ''}? Its results stay in the journal.`)) return;
  items = items.filter(i => i.id !== editing.id);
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
function toSets() {
  toList();
  libSet = null;
  libItem = null;
  renderExercises();
}
$('#xBack').addEventListener('click', toSets);
$('#xlist').addEventListener('click', e => {
  if (e.target.closest('#showRetired')) { showRetired = !showRetired; return renderExercises(); }
  const row = e.target.closest('.xrow');
  if (row) openLib(row.dataset.ex);
});

// ＋ New: a scale (scale × pattern) or an arpeggio (quality × pattern) from
// the menus — one that exists already just opens (back from Retired if it
// was) — or a cell (the cell editor).
let nx = {};
const menuChips = menu => Object.entries(menu).map(([id, m]) => `<button type="button" data-id="${id}">${m.name}</button>`).join('');
$('#xNew').addEventListener('click', () => {
  if (libSet === 'cells') return openCellEditor(null);
  const scales = libSet === 'scales';
  $('#nxHead').textContent = scales ? 'New scale exercise' : 'New arpeggio exercise';
  $('#nxA').innerHTML = scales ? menuChips(SCALE_MENU)
    : menuChips(Object.fromEntries(ARP_QUALITIES.map(q => [q, { name: exerciseOf(arpId(q, 'mastery')).group }])));
  $('#nxB').innerHTML = menuChips(scales ? SCALE_PATTERNS : ARP_PATTERNS);
  nx = { a: null, b: null };
  nxShow();
  $('#newEx').showModal();
});
function nxShow() {
  // A pattern the picked scale can't take (the 7th arpeggios on a scale
  // without 7 notes) is greyed, and dropped if it was picked.
  if (libSet === 'scales' && nx.a && nx.b && !patternFits(nx.a, nx.b)) nx.b = null;
  $$('#nxA button').forEach(b => b.classList.toggle('on', b.dataset.id === nx.a));
  $$('#nxB button').forEach(b => {
    b.classList.toggle('on', b.dataset.id === nx.b);
    b.disabled = libSet === 'scales' && !!nx.a && !patternFits(nx.a, b.dataset.id);
  });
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
// and its octave (▼ below the root's, ● the root's, ▲ above) — and ▶ Listen
// to hear it as it stands. Changing the notes of a cell he has played makes
// a new cell (the old one keeps its history); a new name only renames.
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
$('#ceListen').addEventListener('click', () => hearCell(ce));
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
  if (items.some(i => i.ex === `cells:${cell.id}` && i.title !== name)) {   // the program's rows carry the name
    for (const i of items) if (i.ex === `cells:${cell.id}`) i.title = name;
    commit();
    renderList();
  }
  $('#cellEd').close();
  openLib(`cells:${cell.id}`);
});

// --- Tools: a metronome and a cycle, in the same panel; nothing logged.
function renderTools() {
  if (tab !== 'tools') return;
  $('#toolList').innerHTML = tools.map(t => `<li class="xrow${t.id === toolId ? ' open' : ''}" data-tool="${t.id}"><div class="what"><b>${t.title}</b>` +
    `<span>${t.kind === 'metronome' ? 'The click, the beats of a bar' : 'A root or chord along a key path, on the piano'}</span></div></li>`).join('');
  placePanel();
  renderItem();
}
$('#toolList').addEventListener('click', e => { const r = e.target.closest('.xrow'); if (r) openTool(r.dataset.tool); });

// --- The journal, read again after any change; every view redrawn.
async function reload() {
  events = await journal();
  results = events.filter(isVerdict);
  renderList();
  if (tab === 'exercises') renderExercises(); else if (tab !== 'tools') renderItem();
  renderJournal();
}

// The tab you're on, tapped again: back to its start — the sets, the list,
// the journal's exercises (boss, 2026-12-22: "wherever you are, you want to
// be able to just switch exercises"). Already there: nothing, so a stray
// tap never stops a run whose list is beside it.
function toStart() {
  if (tab === 'exercises') { if (libSet) toSets(); }
  else if (tab === 'journal') { jDetail = null; renderJournal(); }
  else if (tab !== 'settings' && tab !== 'piano' && !$(`#${tab}View .list`).offsetParent) toList();   // hidden by the open exercise
}

// --- Tabs. Leaving a tab stops what runs; the panel goes with the tab.
const piano = mountPiano({ keys: $('#pianoKeys'), octaves: $('#pianoOct'), words: $('#pianoWords') });
$$('.tabs button').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.tab === tab) return toStart();
  if (run) stopRun();
  stopListen();
  showHint(false);
  electric.leave();
  piano.close();
  tab = b.dataset.tab;
  $$('.tabs button').forEach(x => x.classList.toggle('active', x === b));
  for (const t of ['program', 'exercises', 'journal', 'tools', 'piano', 'settings']) $(`#${t}View`).hidden = tab !== t;
  document.body.classList.remove('itemview');
  placePanel();
  if (tab === 'exercises') renderExercises();
  else if (tab === 'tools') renderTools();
  else if (tab === 'program') renderItem();
  else if (tab === 'journal') renderJournal();
  else if (tab === 'piano') piano.open();
}));

// --- Journal (journal.js): Exercises | Days, Program | Everything, a range;
// a tap on an exercise opens it big. The choices stay on this device.
const J_KEY = 'woodshed.v2.journalView';
let jv = { view: 'ex', all: false, range: '3m' };
try { jv = { ...jv, ...JSON.parse(ls(J_KEY)) }; } catch { /* none yet */ }
let jDetail = null;                               // the exercise open big
let jDays = [], jDay = null;                      // the bars' days, and the one touched (none: today)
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
  // Round the keys: every verdict, before the range too (a key passed then still stands).
  const withPast = r => ({ ...r, past: hasKeys(exerciseOf(r.id) || cueOf(items.find(i => logKey(i) === r.id))) ? results.filter(e => e.item === r.id) : null });
  if (jDetail) {
    const row = withPast(exerciseRows(shown, items, true).find(r => r.id === jDetail)
      || { id: jDetail, title: items.find(i => logKey(i) === jDetail)?.title || exerciseOf(jDetail)?.title || '', goal: null, free: items.find(i => logKey(i) === jDetail)?.kind === 'free', verdicts: [], time: [] });
    body.innerHTML = detailHTML(row, w);
    $('#jBack').addEventListener('click', () => { jDetail = null; renderJournal(); });
  } else body.innerHTML = barsHTML(w) + listHTML();

  function listHTML() {
    if (jv.view !== 'ex') return daysHTML(shown);
    // Landscape: the timeline beside the name; portrait: on a line of its own, full width.
    const portrait = matchMedia('(orientation: portrait)').matches;
    return exercisesHTML(exerciseRows(shown, items, jv.all).map(withPast), portrait ? w - 8 : Math.max(80, Math.min(260, w - 300)));
  }
}
// The time per day over the list, whatever it lists; nothing before the first run.
function barsHTML(w) {
  if (!events.some(e => !isVerdict(e) && e.secs)) return '';
  jDays = minutesByDay(events, jv.range);
  if (!jDays.some(d => d.key === jDay)) jDay = null;
  return minutesHTML(jDays, { w, h: 130, on: jDay || jDays[jDays.length - 1].key });
}
// A finger (or the mouse) on the bars: the nearest day says its time. The
// whole height counts, a bar can be 4 px wide.
function touchBars(e) {
  const svg = e.target.closest('.mins svg');
  if (!svg) return;
  const i = Math.floor((e.clientX - svg.getBoundingClientRect().left - svg.dataset.left) / svg.dataset.slot);
  const d = jDays[Math.max(0, Math.min(jDays.length - 1, i))];
  jDay = d.key;
  svg.querySelectorAll('path').forEach(p => p.classList.toggle('on', p.dataset.day === d.key));
  $('#minDay').textContent = dayText(d);
}
for (const type of ['pointerdown', 'pointermove']) $('#jBody').addEventListener(type, touchBars);
function setJ(change) {
  jv = { ...jv, ...change };
  ls(J_KEY, JSON.stringify(jv));
  renderJournal();
}
$('#jView').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setJ({ view: b.dataset.view }); });
$('#jAll').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setJ({ all: b.dataset.all === '1' }); });
$('#jRange').addEventListener('click', e => { const b = e.target.closest('button'); if (b) setJ({ range: b.dataset.range }); });
$('#jBody').addEventListener('click', e => {
  if (correct(e)) return;
  const row = e.target.closest('.jrow');
  if (row) { jDetail = row.dataset.id; renderJournal(); }
});
addEventListener('resize', () => renderJournal());

// --- Correcting the record (program.js "Setting the record straight"; boss,
// 2026-12-29): a tap on a time or a result, wherever it's listed.
function correct(e) {
  const at = e.target.closest('[data-fix], [data-time]');
  if (!at) return false;
  if (at.dataset.fix) openFix(at.dataset.fix.split(',')); else openTime(at.dataset.time, at.dataset.day);
  return true;
}
$('#itHist').addEventListener('click', correct);
$('#addTime').addEventListener('click', () => openTime(logKey(current())));

// The time an exercise had on a day: one number, that day's total, whether a
// timer ran or not. The buttons add to it; it can be typed; 0 takes it out.
let timeOn = null;                                // the exercise's id
const titleOf = id => items.find(i => logKey(i) === id)?.title || exerciseOf(id)?.title || events.find(e => e.item === id)?.title || '';
const runsOn = (id, day) => events.filter(e => e.item === id && !isVerdict(e) && dayKey(e.t) === day);
const dayBefore = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); };
const minutesOn = (id, day) => Math.round(runsOn(id, day).reduce((a, r) => a + (r.secs || 0), 0) / 60);
function openTime(id, day = dayKey(Date.now())) {
  timeOn = id;
  $('#tmWhat').textContent = titleOf(id);
  $('#tmDay').max = dayKey(Date.now());
  pickDay(day);
  $('#timeDlg').showModal();
}
function pickDay(day) {
  $('#tmDay').value = day;
  $('#tmToday').classList.toggle('on', day === dayKey(Date.now()));
  $('#tmYesterday').classList.toggle('on', day === dayBefore());
  $('#tmMin').value = minutesOn(timeOn, day) || '';
}
$('#tmToday').addEventListener('click', () => pickDay(dayKey(Date.now())));
$('#tmYesterday').addEventListener('click', () => pickDay(dayBefore()));
$('#tmDay').addEventListener('change', () => pickDay($('#tmDay').value || dayKey(Date.now())));
$('#tmAdd').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) $('#tmMin').value = Number(b.dataset.add) ? Math.min(1440, (Number($('#tmMin').value) || 0) + Number(b.dataset.add)) : '';
});
$('#tmCancel').addEventListener('click', () => $('#timeDlg').close());
$('#tmForm').addEventListener('submit', async () => {
  const day = $('#tmDay').value, mins = Math.round(Number($('#tmMin').value) || 0), now = Date.now();
  if (mins === minutesOn(timeOn, day)) return;     // as it was (its seconds too)
  // A day gone by: at its noon, so it stays that day in any time zone near.
  await setDayTime({ item: timeOn, title: titleOf(timeOn), runs: runsOn(timeOn, day), t: day === dayKey(now) ? now : new Date(`${day}T12:00:00`).getTime() }, mins * 60);
  await reload();
  runSync();
});

// A result: passed or not, its tempo, its note — or out it goes. A line that
// gathers several keys (journal.js `gather`) is corrected as one.
let fixing = [];
function openFix(keys) {
  fixing = events.filter(e => isVerdict(e) && keys.includes(eventKey(e)));
  if (!fixing.length) return;
  const [e] = fixing;
  $('#fxWhat').textContent = [e.title, normKeys(fixing.flatMap(x => x.keys || ALL_KEYS))?.map(k => NOTES[k]).join(' '), dayMonth(e.t)].filter(Boolean).join(' · ');
  setFix(e.result === 'pass');
  $('#fxBpmRow').hidden = !e.bpm;
  $('#fxBpm').value = e.bpm || '';
  $('#fxNote').value = e.note || '';
  $('#fxDelete').classList.remove('armed');
  $('#fxDelete').textContent = 'Delete';
  $('#fixDlg').showModal();
}
const setFix = pass => { $('#fxPass').classList.toggle('on', pass); $('#fxNot').classList.toggle('on', !pass); };
$('#fxPass').addEventListener('click', () => setFix(true));
$('#fxNot').addEventListener('click', () => setFix(false));
$('#fxCancel').addEventListener('click', () => $('#fixDlg').close());
async function saveFix(change) {
  await editEvents(fixing, change);
  await reload();
  runSync();
}
$('#fxDelete').addEventListener('click', () => {
  const b = $('#fxDelete');
  if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Tap again'; return; }
  $('#fixDlg').close();
  saveFix({ gone: true });
});
$('#fxForm').addEventListener('submit', () => {
  const bpm = Math.round(Number($('#fxBpm').value));
  saveFix({ set: { result: $('#fxPass').classList.contains('on') ? 'pass' : 'not', note: $('#fxNote').value.trim(),
                   ...(fixing[0].bpm && bpm > 0 ? { bpm } : {}) } });
});

// --- Sync (v2's own sync.js: the journal as v2/journal/<day>.json, the
// list, the library and the cells as v2/*.json, both ways).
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
  // What another device changed is taken at once, mid-run too: sync.js has
  // already stored it and marked it synced, so a stale copy kept in memory
  // would be saved over it at the next edit — and pushed. A run carries on
  // with its item's fresh copy (same id).
  if (res.pulled?.includes(PROGRAM_KEY)) {
    items = loadProgram();
    if (!items.some(i => i.id === openId) && !(run && !run.it.lib && !run.it.tool)) openId = null;
  }
  if (res.pulled?.includes(CELLS_KEY)) {
    cells = loadCells();
    useCells(cells);
    if (libItem && !exerciseOf(libItem.id)) libItem = run?.it === libItem ? libItem : null;
  }
  if (res.pulled?.includes(LIBRARY_KEY)) {
    lib = loadLibrary();
    if (libItem && exerciseOf(libItem.id)) libItem = libItemFor(libItem.id);
  }
  if (run) { const now = current(); if (now && now.id === run.it.id) run.it = now; }
  if (res.added || res.pulled?.length) await reload();
}

// The instrument: the drone sounds concert pitch under written keys.
$('#hornSel').innerHTML = Object.entries(HORNS).map(([id, h]) => `<option value="${id}">${h.name}</option>`).join('');
$('#hornSel').value = horn();
$('#hornSel').addEventListener('change', e => { ls(HORN_KEY, e.target.value); electric.leave(); });   // its line says the sax
const electric = mountHorn({
  box: $('#hornBox'), icon: $('#hornIcon'), sax: horn, onNote: hornNote,
  setSax: id => { ls(HORN_KEY, id); $('#hornSel').value = id; },
});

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
  await takeJournalFromV1().catch(() => {});   // once per device: the journal v2 kept in v1's database
  await reload();
  comeBack();                                     // closed by the phone while a free exercise ran
  showSyncStatus();
  requestPersistence();
  runSync();
})();
loadPiano().catch(() => {});                      // in the background: there at the first Start
// v2's own service worker (public/v2/sw.js): offline, scoped to v2.
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
