// Woodshed v2 — the exercise library (docs/v2.md "Exercises").
//
// An exercise is a RECIPE, not free text (boss, 2026-12-20): its id and its
// name are built from it, so a name never clashes and the same recipe is
// always the same exercise.
//   degrees    deg:<level id>                  the 39 levels (v1's levels.js), fixed
//   scales     scales:<scale>:<pattern>        built-ins + his own from the menus
//   arpeggios  arpeggios:<quality>:<pattern>   built-ins + his own from the menus
//   approach   approach:<kind>:<quality>       every kind × chord (v1's approachlib), fixed
//   cells      (next step: his cells, their own editor)
// The menus are fixed lists; a scale or pattern that isn't there is added
// here when he asks — the app must know the notes to write, play and judge
// them later, which free text can't give it.
//
// His part of the library — the exercises he added, the ones he retired,
// and each exercise's own settings (tempo, goal, timer, key path) — is
// `woodshed.v2.library`, synced both ways as v2/library.json.
//
// v1's modules are imported read-only for their music (levels, approach
// kinds, key paths, note names); nothing of v1's history or state is read.

import { QUALITY_NAME, QUALITY_ORDER, degreeLabel } from '../../js/music.js';
import { noteHTML, chordHTML } from '../../js/notation.js';
import { LEVELS } from '../../js/levels.js';
import { TYPES as AP_TYPES } from '../../js/approachlib.js';
import { EXERCISES as KEY_PATHS, TEST_PATHS, exerciseKeys } from '../../js/celllib.js';

export const LIBRARY_KEY = 'woodshed.v2.library';

export const SETS = [
  { id: 'degrees', name: 'Degrees', what: 'A chord and a degree: play the note. A new one every bar.' },
  { id: 'scales', name: 'Scales', what: 'A scale and a pattern, round the keys.' },
  { id: 'arpeggios', name: 'Arpeggios', what: 'A chord\'s arpeggio, round the keys.' },
  { id: 'approach', name: 'Approach', what: 'A half step into the target, on the beat before each chord.' },
  { id: 'cells', name: 'Cells', what: 'Your 4-note cells over the chords.', soon: true },
];

// The menus (steps in semitones above the root, for what comes later:
// notation, Listen, the horn).
export const SCALE_MENU = {
  major: { name: 'Major', steps: [0, 2, 4, 5, 7, 9, 11] },
  dorian: { name: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { name: 'Phrygian', steps: [0, 1, 3, 5, 7, 8, 10] },
  lydian: { name: 'Lydian', steps: [0, 2, 4, 6, 7, 9, 11] },
  mixolydian: { name: 'Mixolydian', steps: [0, 2, 4, 5, 7, 9, 10] },
  aeolian: { name: 'Natural minor', steps: [0, 2, 3, 5, 7, 8, 10] },
  locrian: { name: 'Locrian', steps: [0, 1, 3, 5, 6, 8, 10] },
  melodic: { name: 'Melodic minor', steps: [0, 2, 3, 5, 7, 9, 11] },
  harmonic: { name: 'Harmonic minor', steps: [0, 2, 3, 5, 7, 8, 11] },
  penta: { name: 'Major pentatonic', steps: [0, 2, 4, 7, 9] },
  mpenta: { name: 'Minor pentatonic', steps: [0, 3, 5, 7, 10] },
  blues: { name: 'Blues', steps: [0, 3, 5, 6, 7, 10] },
  whole: { name: 'Whole tone', steps: [0, 2, 4, 6, 8, 10] },
  dim: { name: 'Diminished (half–whole)', steps: [0, 1, 3, 4, 6, 7, 9, 10] },
  chromatic: { name: 'Chromatic', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
};
export const SCALE_PATTERNS = {
  linear: { name: 'Linear' },
  thirdsUp: { name: 'Thirds ascending' },
  thirdsDown: { name: 'Thirds descending' },
  groups3: { name: 'Groups of 3' },
  groups4: { name: 'Groups of 4' },
  fourths: { name: 'In 4ths' },
  triplets: { name: 'Triplets' },
};
export const ARP_QUALITIES = QUALITY_ORDER;                // maj7 7 m7 m7b5 (the chord symbols we draw)
export const ARP_PATTERNS = {
  mastery: { name: 'Arpeggio mastery' },                   // v1's: four inversions up, then down
  root: { name: 'Root position, up and down' },
  inversions: { name: 'Inversions up' },
};
const ARP_NAME = { maj7: 'Major 7', 7: 'Dominant 7', m7: 'Minor 7', m7b5: 'Half-diminished' };

// The built-ins: what v1 had, under the same names.
const BUILTIN = [
  ...LEVELS.map(l => `deg:${l.id}`),
  'scales:major:linear', 'scales:major:thirdsUp', 'scales:major:thirdsDown', 'scales:penta:linear',
  ...ARP_QUALITIES.map(q => `arpeggios:${q}:mastery`),
  ...AP_TYPES.flatMap(t => t.qualities.map(q => `approach:${t.id}:${q}`)),
];

const DEG_GROUP = { chord: 'Chord tones · 3 5 7', upper: 'Upper structure · 9 11 13', alt: 'Alterations · ♭9 ♯9 ♯11', everything: 'Everything' };

// An exercise from its id: {id, set, title, sub, group, builtin, …recipe},
// or null if the id means nothing (an old or broken one).
export function exerciseOf(id) {
  const [set, a, b] = String(id).split(':');
  const builtin = BUILTIN.includes(id);
  if (set === 'deg') {
    const l = LEVELS.find(x => x.id === a);
    return l && { id, set: 'degrees', builtin, level: l, title: `${l.name} · ${l.degrees}`, sub: l.num, group: DEG_GROUP[l.unit], advance: 'bar' };
  }
  if (set === 'scales' && SCALE_MENU[a] && SCALE_PATTERNS[b])
    return { id, set, builtin, scale: a, pattern: b, title: `${SCALE_MENU[a].name} · ${SCALE_PATTERNS[b].name.toLowerCase()}`, sub: '', group: SCALE_MENU[a].name, advance: 'tap' };
  if (set === 'arpeggios' && ARP_QUALITIES.includes(a) && ARP_PATTERNS[b])
    return { id, set, builtin, quality: a, pattern: b, title: `${ARP_NAME[a]} · ${ARP_PATTERNS[b].name.toLowerCase()}`, sub: '', group: ARP_NAME[a], advance: 'tap' };
  if (set === 'approach') {
    const t = AP_TYPES.find(x => x.id === a);
    return t && t.qualities.includes(b) && { id, set, builtin, kind: t, quality: b, title: `${t.name} · ${QUALITY_NAME[b]}`, sub: '', group: t.name, advance: 'bar' };
  }
  return null;
}

export const scaleId = (scale, pattern) => `scales:${scale}:${pattern}`;
export const arpId = (quality, pattern) => `arpeggios:${quality}:${pattern}`;

// --- His part: added, retired, settings.
export function loadLibrary() {
  try {
    const v = JSON.parse(localStorage.getItem(LIBRARY_KEY)) || {};
    return { custom: Array.isArray(v.custom) ? v.custom : [], retired: Array.isArray(v.retired) ? v.retired : [],
             settings: v.settings && typeof v.settings === 'object' ? v.settings : {} };
  } catch { return { custom: [], retired: [], settings: {} }; }
}
export function saveLibrary(lib) {
  try { localStorage.setItem(LIBRARY_KEY, JSON.stringify(lib)); } catch { /* storage blocked */ }
}

// A set's exercises, in order: built-ins then his own; `retired` ones apart.
export function setExercises(setId, lib) {
  const ids = [...BUILTIN, ...lib.custom.filter(id => !BUILTIN.includes(id))];
  const all = ids.map(exerciseOf).filter(e => e && e.set === setId);
  return { live: all.filter(e => !lib.retired.includes(e.id)), retired: all.filter(e => lib.retired.includes(e.id)) };
}

// The run settings of a library exercise (its own, kept in the library).
export const DEFAULT_PATH = 'cycle4';
export function settingsOf(lib, id) {
  const s = lib.settings[id] || {};
  return { bpm: Number(s.bpm) || 80, goal: Number(s.goal) || null, minutes: Number(s.minutes) || 0,
           path: TEST_PATHS.includes(s.path) ? s.path : DEFAULT_PATH, notes: String(s.notes || '') };
}
export { KEY_PATHS, TEST_PATHS };

// --- The cue: what the stage shows while it runs — the smallest visual the
// exercise needs (boss: "learn = look, play = listen"). A sequence of steps;
// `cueSteps` gives one pass, `cueHTML` one step.
//   tap  (scales, arpeggios): one key per step, "Next key ›" moves on.
//   bar  (degrees, approach): a new step every bar on the click.
export function cueSteps(ex, path, prevLast = null) {
  if (ex.set === 'degrees') {
    // 12 questions: a random root, a cell of the level (never the same
    // degree twice in a row when the level has several).
    const out = [];
    let last = null;
    for (let i = 0; i < 12; i++) {
      const pool = ex.level.cells.filter(c => ex.level.cells.length < 2 || `${c.quality}|${c.degree}` !== last);
      const c = pool[Math.floor(Math.random() * pool.length)];
      last = `${c.quality}|${c.degree}`;
      out.push({ key: Math.floor(Math.random() * 12), quality: c.quality, degree: c.degree });
    }
    return out;
  }
  return exerciseKeys(path, prevLast).map(key => ({ key }));
}

// (The exercise's name is the panel's title, so the cue is the key or the
// chord alone.)
export function cueHTML(ex, step, next) {
  if (ex.set === 'degrees')
    return `<div class="cue-row"><div class="cue-big">${chordHTML(step.key, step.quality)}</div><div class="cue-deg">${degreeLabel(step.degree)}</div></div>`;
  if (ex.set === 'scales') return `<div class="cue-big">${noteHTML(step.key)}</div>`;
  if (ex.set === 'arpeggios') return `<div class="cue-big">${chordHTML(step.key, ex.quality)}</div>`;
  // Approach: the approach note goes on the beat BEFORE the chord, so the
  // chord coming is shown beside the one sounding.
  return `<div class="cue-row"><div class="cue-big">${chordHTML(step.key, ex.quality)}</div>` +
    (next ? `<div class="cue-next"><span>next</span><div>${chordHTML(next.key, ex.quality)}</div></div>` : '') + '</div>';
}

