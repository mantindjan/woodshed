// Woodshed v2 — the exercise library (docs/v2.md "Exercises").
//
// An exercise is a RECIPE, not free text (boss, 2026-12-20): its id and its
// name are built from it, so a name never clashes and the same recipe is
// always the same exercise.
//   degrees    deg:<level id>                  the 39 levels (v1's levels.js), fixed
//   which      which:chord:<quality | all>      the degree asked, among 3 5 7; fixed
//   visual     visual:<quality | all>          chords called out loud (calls.js); fixed
//   hear       hear:<quality | all>:<chord | all>  a degree heard over its chord; in the Degrees set; fixed
//   pitch      pitch                           a note heard, named (pitch.js): the one exercise
//              pitch:sing                      a name, sung from memory, then checked (sing.js)
//              pitch:hands                     the same to listen to, hands-free (handsfree.js)
//   scales     scales:<scale>:<pattern>        built-ins + his own from the menus
//   arpeggios  arpeggios:<quality>:<pattern>   built-ins + his own from the menus
//   approach   approach:<kind>:<quality>       every kind × chord (v1's approachlib), fixed
//   cells      cells:<cell id>                 his cells (v2's own list, below)
// The menus are fixed lists; a scale or pattern that isn't there is added
// here when he asks — the app must know the notes to write, play and judge
// them later, which free text can't give it.
//
// His part of the library — the exercises he added, the ones he retired,
// and each exercise's own settings (tempo, goal, timer, key path) — is
// `woodshed.v2.library`, synced both ways as v2/library.json.
//
// The music (levels, key paths, cell degrees, note names) is v2's own copy
// of v1's (music.js, levels.js, celllib.js …, taken 2026-12-21); nothing of
// v1's is imported, read or written (CLAUDE.md "V2 is V2"). His cells were
// copied from v1's list once (2026-12-20) and live in v2's own since.
//
// The cells: `woodshed.v2.cells` = [{id, name, quality, notes: [{deg, oct}
// ×4], created}] (v1's shape), synced both ways as v2/cells.json.

import { NOTES, QUALITY_NAME, QUALITY_ORDER, DEG_SEMI, DEGREES, VALID_DEGREES, degreeLabel, pc, spell } from './music.js';
import { noteHTML, chordHTML } from './notation.js';
import { LEVELS } from './levels.js';
import { NAMED } from './quiz.js';
import { PITCH_ID, HANDS_ID, SING_ID } from './pitch.js';
import { EXERCISES as KEY_PATHS, TEST_PATHS, exerciseKeys, degreesText, autoName } from './celllib.js';
import { normKeys } from './keys.js';

export const LIBRARY_KEY = 'woodshed.v2.library';

// The approach kinds, taken from v1's approachlib.js (TYPES, as of 2166337):
// each over the chords it suits.
const AP_TYPES = [
  { id: 'root-below', name: 'Root from below', deg: '1', dir: -1, qualities: QUALITY_ORDER },
  { id: '3-above', name: '3rd from above', deg: '3', dir: 1, qualities: ['maj7', '7'] },
  { id: '3-below', name: '3rd from below', deg: '3', dir: -1, qualities: ['m7', 'm7b5'] },
  { id: '5-below', name: '5th from below', deg: '5', dir: -1, qualities: QUALITY_ORDER },
  { id: '7-below', name: '7th from below', deg: '7', dir: -1, qualities: ['7', 'm7'] },
];

export const SETS = [
  { id: 'degrees', name: 'Degrees', what: 'A chord and a degree: find the note. Or hear a note on a chord: name its degree.' },
  { id: 'which', name: 'Which degree', what: 'A note on a chord: is it the 3, the 5 or the 7?' },
  { id: 'visual', name: 'Visualization', what: 'A voice calls the chord on the 1. See its degrees in your head.' },
  { id: 'pitch', name: 'Absolute pitch', what: 'A note sounds: which one is it, on your sax? Start, and it takes you note by note.' },
  { id: 'scales', name: 'Scales', what: 'A scale and a pattern, round the keys.' },
  { id: 'arpeggios', name: 'Arpeggios', what: 'A chord\'s arpeggio, round the keys.' },
  { id: 'approach', name: 'Approach', what: 'A half step into the target, on the beat before each chord.' },
  { id: 'cells', name: 'Cells', what: 'Your 4-note cells, a chord a bar, round the keys.' },
];

// The menus (steps in semitones above the root, for what comes later:
// notation, Listen, the horn).
// `numbers`: each note's degree, for its letter (music.js `spell`); 1 to 7 in
// a 7-note scale, so given only for the others.
// `chord`: the seventh chord a chord drone holds under the scale (none for
// chromatic: the root only).
export const SCALE_MENU = {
  major: { name: 'Major', steps: [0, 2, 4, 5, 7, 9, 11], chord: 'maj7' },
  dorian: { name: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10], chord: 'm7' },
  phrygian: { name: 'Phrygian', steps: [0, 1, 3, 5, 7, 8, 10], chord: 'm7' },
  lydian: { name: 'Lydian', steps: [0, 2, 4, 6, 7, 9, 11], chord: 'maj7' },
  mixolydian: { name: 'Mixolydian', steps: [0, 2, 4, 5, 7, 9, 10], chord: '7' },
  aeolian: { name: 'Natural minor', steps: [0, 2, 3, 5, 7, 8, 10], chord: 'm7' },
  locrian: { name: 'Locrian', steps: [0, 1, 3, 5, 6, 8, 10], chord: 'm7b5' },
  melodic: { name: 'Melodic minor', steps: [0, 2, 3, 5, 7, 9, 11], chord: 'm7' },
  harmonic: { name: 'Harmonic minor', steps: [0, 2, 3, 5, 7, 8, 11], chord: 'm7' },
  penta: { name: 'Major pentatonic', steps: [0, 2, 4, 7, 9], numbers: [1, 2, 3, 5, 6], chord: 'maj7' },
  mpenta: { name: 'Minor pentatonic', steps: [0, 3, 5, 7, 10], numbers: [1, 3, 4, 5, 7], chord: 'm7' },
  blues: { name: 'Blues', steps: [0, 3, 5, 6, 7, 10], numbers: [1, 3, 4, 5, 5, 7], chord: '7' },
  whole: { name: 'Whole tone', steps: [0, 2, 4, 6, 8, 10], numbers: [1, 2, 3, 4, 5, 7], chord: '7' },
  dim: { name: 'Diminished (half–whole)', steps: [0, 1, 3, 4, 6, 7, 9, 10], numbers: [1, 2, 2, 3, 4, 5, 6, 7], chord: '7' },
  chromatic: { name: 'Chromatic', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], chord: null },
};
export const SCALE_PATTERNS = {
  linear: { name: 'Linear' },
  thirdsUp: { name: 'Thirds ascending' },
  thirdsDown: { name: 'Thirds descending' },
  groups3: { name: 'Groups of 3' },
  groups4: { name: 'Groups of 4' },
  fourths: { name: 'In 4ths' },
  triplets: { name: 'Triplets' },
  // Each degree's seventh chord, 1357 2461 … (boss, 2026-12-21); a
  // 7-note scale's (`notes`). The notes of every pattern: lines.js.
  sevenUp: { name: '7th arpeggios ascending', notes: 7 },
  sevenDown: { name: '7th arpeggios descending', notes: 7 },
};
// Whether a scale takes a pattern (the 7th arpeggios: 7-note scales only).
export const patternFits = (scale, pattern) =>
  !SCALE_PATTERNS[pattern]?.notes || SCALE_MENU[scale]?.steps.length === SCALE_PATTERNS[pattern].notes;
export const ARP_QUALITIES = QUALITY_ORDER;                // maj7 7 m7 m7b5 (the chord symbols we draw)
export const ARP_PATTERNS = {
  mastery: { name: 'Arpeggio mastery' },                   // v1's: four inversions up, then down
  root: { name: 'Root position, up and down' },
  // An inversion there and back from each chord tone (lines.js). The id
  // `inversions` is kept: his library has one.
  inversions: { name: 'Inversion sequence up' },          // 1357 531 · 3571 753 …
  inversionsDown: { name: 'Inversion sequence down' },    // 1753 571 · 7531 357 …
};
const ARP_NAME = { maj7: 'Major 7', 7: 'Dominant 7', m7: 'Minor 7', m7b5: 'Half-diminished' };

// The built-ins: what v1 had, under the same names.
const BUILTIN = [
  ...['chord', 'all'].flatMap(degrees => [...QUALITY_ORDER, 'all'].map(q => `hear:${q}:${degrees}`)),
  ...LEVELS.map(l => `deg:${l.id}`),
  ...[...QUALITY_ORDER, 'all'].map(q => `which:chord:${q}`),
  ...[...QUALITY_ORDER, 'all'].map(q => `visual:${q}`),
  PITCH_ID, SING_ID, HANDS_ID,
  'scales:major:linear', 'scales:major:thirdsUp', 'scales:major:thirdsDown', 'scales:major:sevenUp', 'scales:major:sevenDown',
  'scales:penta:linear',
  ...ARP_QUALITIES.map(q => `arpeggios:${q}:mastery`),
  ...AP_TYPES.flatMap(t => t.qualities.map(q => `approach:${t.id}:${q}`)),
];

const DEG_GROUP = { chord: 'Chord tones · 3 5 7', upper: 'Upper structure · 9 11 13', alt: 'Alterations · ♭9 ♯9 ♯11', everything: 'Everything' };

// An exercise from its id: {id, set, title, sub, group, builtin, …recipe},
// or null if the id means nothing (an old or broken one).
// His cells (v2's list), set by main.js (useCells) after loading/syncing.
let cellList = [];
export const useCells = list => { cellList = list; };
export const cellById = id => cellList.find(c => c.id === id) || null;

export function exerciseOf(id) {
  const [set, a, b] = String(id).split(':');
  if (set === 'cells') {
    const c = cellById(a);
    return c && { id, set, builtin: false, cell: c, title: c.name, sub: `${QUALITY_NAME[c.quality]} · ${degreesText(c)}`,
                  group: QUALITY_NAME[c.quality], advance: 'bar' };
  }
  const builtin = BUILTIN.includes(id);
  if (set === 'deg') {
    const l = LEVELS.find(x => x.id === a);
    return l && { id, set: 'degrees', builtin, level: l, title: `${l.name} · ${l.degrees}`, sub: l.num, group: DEG_GROUP[l.unit], advance: 'quiz' };
  }
  // `asks: 'degree'`: the quiz the other way (quiz.js `naming`). The `chord`
  // in the id is the degrees asked: 9 11 13 and the rest may join later.
  if (set === 'which' && builtin) {
    const cells = (b === 'all' ? QUALITY_ORDER : [b]).flatMap(quality => NAMED.map(degree => ({ quality, degree })));
    return { id, set, builtin, asks: 'degree', level: { cells }, title: `${b === 'all' ? 'All four' : QUALITY_NAME[b]} · which degree`, sub: '', group: `Chord tones · ${NAMED.join(' ')}`, advance: 'quiz' };
  }
  // "Hear the degree": the same, by ear (boss, 2026-12-28: "part of the
  // degrees exercises"). `pad`: the answers offered, low to high.
  if (set === 'hear' && builtin) {
    const cells = (a === 'all' ? QUALITY_ORDER : [a]).flatMap(quality => (b === 'chord' ? NAMED : DEGREES.filter(d => VALID_DEGREES[quality].includes(d))).map(degree => ({ quality, degree })));
    const pad = DEGREES.filter(d => cells.some(c => c.degree === d));
    return { id, set: 'degrees', builtin, asks: 'heard', level: { cells }, pad, title: `Hear · ${a === 'all' ? 'All four' : QUALITY_NAME[a]} · ${b === 'chord' ? pad.join(' ') : 'every degree'}`,
             sub: b === 'chord' ? '' : pad.map(degreeLabel).join(' '), group: 'Hear the degree', advance: 'quiz' };
  }
  if (id === PITCH_ID) return { id, set, builtin, asks: 'pitch', level: { cells: [] }, title: 'Absolute pitch', sub: 'All 12, a note at a time', group: 'Press Start, every day', advance: 'quiz' };
  if (id === SING_ID) return { id, set, builtin, title: 'Absolute pitch · sing it', sub: 'See a note, sing it, see how close', group: 'Not graded', advance: 'sing' };
  if (id === HANDS_ID) return { id, set, builtin, title: 'Absolute pitch · hands-free', sub: 'To listen to, phone in the pocket', group: 'Not graded', advance: 'hands' };
  if (set === 'visual' && builtin) {
    const qualities = a === 'all' ? QUALITY_ORDER : [a];
    // Its board: the degrees that belong on every chord it calls.
    return { id, set, builtin, qualities, degrees: DEGREES.filter(d => qualities.every(q => VALID_DEGREES[q].includes(d))), title: `${a === 'all' ? 'All four' : QUALITY_NAME[a]} · visualization`, sub: '', group: 'Chords called out', advance: 'calls' };
  }
  if (set === 'scales' && SCALE_MENU[a] && SCALE_PATTERNS[b] && patternFits(a, b))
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
  // Cells grouped by chord quality (△ 7 − ø), oldest first within one.
  const ids = setId === 'cells'
    ? [...cellList].sort((a, b) => QUALITY_ORDER.indexOf(a.quality) - QUALITY_ORDER.indexOf(b.quality) || (a.created || 0) - (b.created || 0))
      .map(c => `cells:${c.id}`)
    : [...BUILTIN, ...lib.custom.filter(id => !BUILTIN.includes(id))];
  const all = ids.map(exerciseOf).filter(e => e && e.set === setId);
  return { live: all.filter(e => !lib.retired.includes(e.id)), retired: all.filter(e => lib.retired.includes(e.id)) };
}

// The run settings of a library exercise (its own, kept in the library).
// (How long he plays is chosen at Start, not kept here.)
export const DEFAULT_PATH = 'cycle4';
export function settingsOf(lib, id) {
  const s = lib.settings[id] || {};
  return { bpm: Number(s.bpm) || 80, goal: Number(s.goal) || null,
           path: TEST_PATHS.includes(s.path) ? s.path : DEFAULT_PATH, notes: String(s.notes || ''),
           drone: DRONES.includes(s.drone) ? s.drone : 'none', degree: DEGREES.includes(s.degree) ? s.degree : null, keys: normKeys(s.keys) };
}
export { KEY_PATHS, TEST_PATHS };
export const DRONES = ['none', 'root', 'chord'];

// The drone under a step: {root (written pc), quality (null: root only)}.
export function droneOf(ex, step) {
  const quality = ex.set === 'scales' ? SCALE_MENU[ex.scale].chord
    : ex.set === 'cells' ? ex.cell.quality : ex.quality;
  return { root: step.key, quality };
}

// --- The cells (v2's list).
export const CELLS_KEY = 'woodshed.v2.cells';
// v2's cells (none until he makes one, or sync brings his list). Nothing is
// written on load — an empty list stored here would be pushed over the one
// his other device synced.
export function loadCells() {
  try {
    const mine = JSON.parse(localStorage.getItem(CELLS_KEY));
    return Array.isArray(mine) ? mine : [];
  } catch { return []; }
}
export function saveCells(list) {
  try { localStorage.setItem(CELLS_KEY, JSON.stringify(list)); } catch { /* storage blocked */ }
}
export const cellAutoName = autoName;
export const newCellId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// --- The cue: what the stage shows while it runs — the smallest visual the
// exercise needs (boss: "learn = look, play = listen"). A sequence of steps;
// `cueSteps` gives one pass, `cueHTML` one step.
//   tap  (scales, arpeggios): one key per step, "Next key ›" moves on.
//   bar  (approach, cells): a new step every bar on the click.
//   quiz (degrees, which, pitch): no cue here — questions and answers, quiz.js.
//   calls (visual): no cue here either — the chord being called, calls.js.
// The cue of a program item of kind drone/sequence (or a Tools item):
// an exercise-like object for cueSteps / cueHTML / droneOf.
//   drone     one key, held: no stepping
//   sequence  the key path, a chord every `bars` bars
export function itemCue(it) {
  if (it.kind === 'drone') return { set: 'drone', key: it.key, quality: it.quality, showChord: it.drone === 'chord', advance: 'none' };
  if (it.kind === 'sequence') return { set: 'sequence', quality: it.quality, showChord: it.drone !== 'root', advance: 'bar', bars: it.bars };
  return null;
}

// `keys`: the keys to go through (null = all 12) — the path's order, the
// others left out (v1's pathKeys).
export function cueSteps(ex, path, prevLast = null, keys = null) {
  if (ex.set === 'drone') return [{ key: ex.key }];
  const among = normKeys(keys);
  return exerciseKeys(path, prevLast).filter(k => !among || among.includes(k)).map(key => ({ key }));
}
// Whether an exercise (or a drone sequence) goes along a key path, so its
// keys can be picked: Degrees draws its own roots, a drone holds one,
// Visualization always calls all 12.
export const isQuiz = ex => ex?.advance === 'quiz';
// A quiz too, its question a sound (pitch.js).
export const isPitch = ex => ex?.asks === 'pitch';
export const isCalls = ex => ex?.advance === 'calls';
export const isHands = ex => ex?.advance === 'hands';
// A name to sing, the microphone listening (sing.js).
export const isSing = ex => ex?.advance === 'sing';
export const hasKeys = ex => !!ex && ex.advance !== 'none' && !isQuiz(ex) && !isCalls(ex) && !isHands(ex) && !isSing(ex);

// What Hint spells on the horn: [{semis (from the root), number (for its
// letter), degree}], the
// chord's 1 3 5 7, or every note of a scale — degree null for those that
// aren't its 1 3 5 or 7 (each degree has a colour, index.html). Null when
// there's nothing to spell: a bare root, the chromatic scale.
export function hintNotes(ex) {
  if (ex.set === 'scales') {
    const { steps, chord, numbers } = SCALE_MENU[ex.scale];
    if (!chord) return null;
    // The scale's own 3 and 7 where they aren't its chord's: melodic minor
    // has a major 7 (its drone is m7), blues a ♭3 (its drone is a 7).
    const own = d => { const s = DEG_SEMI[chord][d], other = { 3: 7 - s, 7: 21 - s }[d]; return steps.includes(s) ? s : steps.includes(other) ? other : null; };
    const degree = new Map(['1', '3', '5', '7'].map(d => [own(d), d]));
    return steps.map((semis, i) => ({ semis, number: numbers ? numbers[i] : i + 1, degree: degree.get(semis) || null }));
  }
  const quality = ex.set === 'cells' ? ex.cell.quality
    : (ex.set === 'drone' || ex.set === 'sequence') && !ex.showChord ? null : ex.quality;
  return quality ? ['1', '3', '5', '7'].map(degree => ({ semis: DEG_SEMI[quality][degree], number: Number(degree), degree })) : null;
}
// A note's name in this exercise's scale or chord on `key`; his own name for
// one that isn't in it, or where nothing is spelt.
export function noteIn(ex, key, note) {
  const n = hintNotes(ex)?.find(x => pc(key + x.semis) === note);
  return n ? spell(key, n.semis, n.number) : NOTES[note];
}

// (The exercise's name is the panel's title, so the cue is the key or the
// chord alone.)
export function cueHTML(ex, step, next) {
  if (ex.set === 'drone' || ex.set === 'sequence') {
    const sym = k => (ex.showChord ? chordHTML(k, ex.quality) : noteHTML(k));
    return `<div class="cue-row"><div class="cue-big">${sym(step.key)}</div>` +
      (next ? `<div class="cue-next"><span>next</span><div>${sym(next.key)}</div></div>` : '') + '</div>';
  }
  // Cells: the chord, the next one, and the cell's degrees (small) — he
  // plays it from memory, the degrees are there for a glance.
  if (ex.set === 'cells')
    return `<div class="cue-row"><div class="cue-big">${chordHTML(step.key, ex.cell.quality)}</div>` +
      (next ? `<div class="cue-next"><span>next</span><div>${chordHTML(next.key, ex.cell.quality)}</div></div>` : '') + '</div>' +
      `<div class="cue-cell">${degreesText(ex.cell)}</div>`;
  if (ex.set === 'scales' || ex.set === 'arpeggios') {
    const sym = k => (ex.set === 'scales' ? noteHTML(k) : chordHTML(k, ex.quality)), big = `<div class="cue-big">${sym(step.key)}</div>`;
    return next ? `<div class="cue-row">${big}<div class="cue-next"><span>next</span><div>${sym(next.key)}</div></div></div>` : big;
  }
  // Approach: the approach note goes on the beat BEFORE the chord, so the
  // chord coming is shown beside the one sounding.
  return `<div class="cue-row"><div class="cue-big">${chordHTML(step.key, ex.quality)}</div>` +
    (next ? `<div class="cue-next"><span>next</span><div>${chordHTML(next.key, ex.quality)}</div></div>` : '') + '</div>';
}

