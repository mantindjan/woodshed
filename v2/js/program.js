// Woodshed v2 — the program and the journal (docs/v2.md).
//
// The program: the list of exercises he's on, in his order. Five KINDS
// (boss, 2026-12-20: "to accommodate any form of musical exercise"):
//   free       a name and a description — nothing plays
//   metronome  + the click (and its tempo)
//   drone      + a root or chord on a key he picks, under the click
//   sequence   + the drone moving along a key path (cycle of 4ths …), a
//              chord every `bars` bars
//   library    an exercise of the library (`ex` = its id, library.js; its
//              title is the exercise's), added from here or with ☆
// How long he plays is chosen at Start (the timer), not part of the item.
// Results are logged under the exercise's id when there is one (`logKey`),
// so the same exercise has one history however it was opened. Kept in
// localStorage under `woodshed.v2.program` and synced both ways as
// `v2/program.json` (sync.js, a `follow` library), so the phone and the
// iPad share one list.
//
// The journal: events in v2's own IndexedDB (events.js, `woodshed-v2`),
// game `v2`, synced as `v2/journal/<UTC day>.json` (sync.js): a VERDICT he gives himself — passed /
// not yet at a tempo (`result` set) — and a RUN, logged quietly on Pause and
// Stop (`kind: 'run'`, how long he played), so a day's practice time is true
// with or without a verdict. A run paused on the way is several events, each
// the time since the one before, all with the run's `round`. A Degrees run carries its `answers` (quiz.js):
// every question, what he tapped (null: he didn't) and how fast. And an EDIT
// of either (below).

import { addEvent, allEvents } from './events.js';
import { normKeys } from './keys.js';
import { PITCH_ID, isOldPitchId } from './pitch.js';

export const PROGRAM_KEY = 'woodshed.v2.program';
export const GAME = 'v2';
const EVENT_V = 1;

// Timer lengths offered at Start, minutes; 0 = count up, no end.
export const MINUTES = [0, 5, 10, 15, 20, 30];
export const KINDS = ['free', 'metronome', 'drone', 'sequence', 'library'];
export const KIND_NAME = { free: 'Free', metronome: 'Metronome', drone: 'Drone', sequence: 'Drone sequence', library: 'From the library' };
const QUALITIES = ['maj7', '7', 'm7', 'm7b5'];
const PATHS = ['cycle4', 'cycle5', 'chromUp', 'chromDown', 'wholeUp', 'wholeDown', 'minor3Down', 'random'];

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// An item with every field set, from whatever was stored (older or partial).
// Items saved before kinds (2026-12-20) read as: linked → library, the
// metronome off → free, else metronome.
export function normalise(it) {
  const kind = KINDS.includes(it.kind) ? it.kind : it.ex ? 'library' : it.click === false ? 'free' : 'metronome';
  const base = {
    kind,
    id: it.id || newId(),
    title: String(it.title || 'Untitled'),
    notes: String(it.notes || ''),
    click: kind !== 'free',
    bpm: Math.max(30, Math.min(300, Math.round(Number(it.bpm) || 80))),
    goal: Number(it.goal) > 0 ? Math.round(Number(it.goal)) : null,
    bpb: [2, 3, 4, 5, 6, 7].includes(Number(it.bpb)) ? Number(it.bpb) : 4,
  };
  // `keys`: the keys it runs through (keys.js) — null = all 12.
  if (kind === 'library' && isOldPitchId(it.ex)) return normalise({ ...it, kind, ex: PITCH_ID, title: 'Absolute pitch' });
  if (kind === 'library') return { ...base, ex: String(it.ex), path: it.path || null, drone: it.drone || 'none', degree: it.degree || null, keys: normKeys(it.keys) };
  if (kind === 'drone' || kind === 'sequence') {
    return { ...base, key: Number.isInteger(it.key) && it.key >= 0 && it.key < 12 ? it.key : 0,
             quality: QUALITIES.includes(it.quality) ? it.quality : '7',
             drone: ['root', 'chord', 'none'].includes(it.drone) ? it.drone : 'chord',
             ...(kind === 'sequence' ? { path: PATHS.includes(it.path) ? it.path : 'cycle4', bars: [1, 2, 4].includes(Number(it.bars)) ? Number(it.bars) : 1,
                                         keys: normKeys(it.keys) } : {}) };
  }
  return base;
}

export function loadProgram() {
  try {
    const v = JSON.parse(localStorage.getItem(PROGRAM_KEY));
    return Array.isArray(v) ? v.map(normalise) : [];
  } catch { return []; }
}

export function saveProgram(items) {
  try { localStorage.setItem(PROGRAM_KEY, JSON.stringify(items)); } catch { /* storage full or blocked */ }
}

// Log one result. `bpm` is null when the metronome was off (a long-tone
// item has no tempo); `secs` = how long the run went; `keys` = the keys
// judged (a verdict: usually the one on screen) or gone through (a run),
// left out when all 12 (keys.js) — it counts for those only.
// The id results are kept under: the library exercise's, else the item's.
export const logKey = it => it.ex || it.id;

// `gap`: Visualization's seconds between calls (its speed), as `bpm` is a
// tempo's; `degree`: the one he was on; `answer`: how it was given him at the
// half (['chord', 'whisper'], left out when neither). `pitch`: Absolute
// pitch's step (pitch.js pitchPlan).
export async function logResult(item, { pass, bpm, secs, note, keys, gap, degree, answer, pitch }) {
  const e = { v: EVENT_V, t: Date.now(), round: newId(), game: GAME, item: logKey(item), title: item.title,
              result: pass ? 'pass' : 'not', bpm, secs: Math.round(secs) };
  if (normKeys(keys)) e.keys = normKeys(keys);
  if (note) e.note = note;
  if (gap) e.gap = gap;
  if (degree) e.degree = degree;
  if (answer?.length) e.answer = answer;
  if (pitch) e.pitch = pitch;
  await addEvent(e);
  return e;
}

// A run shorter than this isn't logged (a mis-tap on Start).
export const MIN_RUN_S = 5;

// `heard`: an electric horn's notes, raw: [{key, bpm, sounding (written →
// concert), notes: [[midi, ms since Start], …]}]. The read is worked out from
// them (read.js), not kept.
// `tempos`: {key: bpm}, when its keys weren't all played at one (`bpm` is the last).
export async function logRun(item, { round, bpm, secs, keys, tempos, answers, heard, gap, degree, answer, pitch, sung }) {
  const e = { v: EVENT_V, t: Date.now(), round, game: GAME, kind: 'run', item: logKey(item), title: item.title,
              bpm, secs: Math.round(secs) };
  if (normKeys(keys)) e.keys = normKeys(keys);
  if (tempos) e.tempos = tempos;
  if (answers?.length) e.answers = answers;
  if (gap) e.gap = gap;
  if (degree) e.degree = degree;
  if (answer?.length) e.answer = answer;
  if (pitch) e.pitch = pitch;
  if (sung?.length) e.sung = sung;
  if (heard?.length) e.heard = heard.map(({ key, bpm: at, sounding, notes }) => ({ key, bpm: at, sounding, notes }));
  await addEvent(e);
  return e;
}

// --- Setting the record straight (boss, 2026-12-29: "sometimes I just forget
// to press the bloody timer … edit whatever entries I want").
// An entry is never changed where it is: sync.js only ever adds, so a change in
// place would be undone by the next device. An EDIT is an event of its own —
// `kind: 'edit'`, `of` = the entry's key, and what changes: `set` {secs | result,
// bpm, note} or `gone` — applied whenever the journal is read, the latest last.
export const eventKey = e => `${e.t}|${e.round}`;
async function editEvent(e, change) {
  await addEvent({ v: EVENT_V, t: Date.now(), round: newId(), game: GAME, kind: 'edit', item: e.item, title: e.title, of: eventKey(e), ...change });
}
export const editEvents = (list, change) => Promise.all(list.map(e => editEvent(e, change)));

export function applyEdits(all) {
  const out = new Map(all.filter(e => e.kind !== 'edit').map(e => [eventKey(e), e]));
  for (const { of, set, gone } of all.filter(e => e.kind === 'edit').sort((a, b) => a.t - b.t)) {
    if (gone) out.delete(of);
    else if (out.has(of)) out.set(of, { ...out.get(of), ...set });
  }
  return [...out.values()];
}

// An exercise's time on one day, made `secs`. `runs`: its runs of that day.
// More: a run typed in at `t` (`typed`) for the rest. Less: taken off the
// latest runs first; one with nothing left goes, unless it holds answers or notes.
export async function setDayTime({ item, title, runs, t }, secs) {
  let off = runs.reduce((a, r) => a + (r.secs || 0), 0) - secs;
  if (off < 0) {
    await addEvent({ v: EVENT_V, t, round: newId(), game: GAME, kind: 'run', item, title, bpm: null, secs: -off, typed: true });
    return;
  }
  for (const r of [...runs].sort((a, b) => b.t - a.t)) {
    const cut = Math.min(off, r.secs || 0);
    if (!cut) continue;
    off -= cut;
    await editEvent(r, cut === r.secs && !r.answers && !r.heard ? { gone: true } : { set: { secs: r.secs - cut } });
  }
}

export const isVerdict = e => !!e.result;

// Every v2 event (verdicts and runs), as corrected, newest first.
export async function journal() {
  return applyEdits((await allEvents()).filter(e => e.game === GAME)).sort((a, b) => b.t - a.t)
    .map(e => (isOldPitchId(e.item) ? { ...e, item: PITCH_ID, title: 'Absolute pitch' } : e));
}
