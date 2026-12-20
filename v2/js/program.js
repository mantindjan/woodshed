// Woodshed v2 — the program and the journal (docs/v2.md).
//
// The program: the list of exercises he's on, in his order, each a free
// item he typed (title, notes, timer, metronome, goal tempo). Kept in
// localStorage under `woodshed.v2.program` and synced both ways as
// `v2/program.json` (sync.js, a `follow` library), so the phone and the
// iPad share one list.
//
// The journal: one event per result he gives himself — passed / not yet at
// a tempo — in the shared IndexedDB event log, game `v2`, so sync files it
// as `v2/<UTC day>.json` beside the old games' days. The old app skips
// games it doesn't know.

import { addEvent, allEvents } from '../../js/events.js';

export const PROGRAM_KEY = 'woodshed.v2.program';
export const GAME = 'v2';
const EVENT_V = 1;

// Timer lengths offered in the editor, minutes; 0 = count up, no end.
export const MINUTES = [0, 5, 10, 15, 20, 30];

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// An item with every field set, from whatever was stored (older or partial).
export function normalise(it) {
  return {
    id: it.id || newId(),
    title: String(it.title || 'Untitled'),
    notes: String(it.notes || ''),
    minutes: MINUTES.includes(Number(it.minutes)) ? Number(it.minutes) : 0,
    click: it.click !== false,
    bpm: Math.max(30, Math.min(300, Math.round(Number(it.bpm) || 80))),
    goal: Number(it.goal) > 0 ? Math.round(Number(it.goal)) : null,
  };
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
// item has no tempo); `secs` = how long the run went.
export async function logResult(item, { pass, bpm, secs, note }) {
  const e = { v: EVENT_V, t: Date.now(), round: newId(), game: GAME, item: item.id, title: item.title,
              result: pass ? 'pass' : 'not', bpm, secs: Math.round(secs) };
  if (note) e.note = note;
  await addEvent(e);
  return e;
}

// Every v2 result, newest first.
export async function journal() {
  return (await allEvents()).filter(e => e.game === GAME).sort((a, b) => b.t - a.t);
}
