// Scale runner (E1): play a scale in a pattern (linear up/down, broken
// thirds, scalelevels.js PATTERNS) across the horn's range, in time,
// hitting each note as it reaches the "now" line.
//
// Flow per run: waiting (blow any note of the scale — that's where the run
// starts) → count-in (4 clicks) → running (the pattern in EIGHTHS — two
// notes per click at the set bpm — from the start note to the edge of the
// range, low B♭ / high F♯) → summary → next run, in the next key of the
// exercise — learn: drawn toward weak keys or evenly (scalelevels.js) …
// until Stop; TEST: the keys along the path he picked (celllib TEST_PATHS),
// each once at his tempo, then the result — the share of notes hit, per
// key and in all — and the session ends by itself (boss, 2026-12-13:
// "instead of practice … test: it runs once at the tempo and you get the
// result"; Practice's endless runs, miss limit and auto tempo went).
// A Start-to-Stop session is one `round` in the events. On Auto tempo each
// run's outcome moves that KEY's tempo (scaletempo.js), so every run plays
// at its own key's tempo;
// the tempo is always on screen, big, with an arrow when it just moved.
//
// Judging: a note is HIT if it's the right written pitch (octave included)
// within the window around its time — ±150 ms, narrowed at fast tempos so
// neighbouring notes' windows never overlap; early/late is shown and graded
// but isn't an error. The right pitch anywhere in the window wins: a wrong
// note-on only counts (WRONG) if the window closes without the right one —
// the horn often sends a brief in-between note while the fingers change
// (data 2026-09-26: 51 "wrong" notes were a semitone-below glitch with the
// right note 20–80 ms behind). Nothing by the end of the window is a MISS. Nothing stops a run for misses, in any mode.
// Learn (boss, 2026-09-25/26): the same judging, shown the other way round,
// and nothing ever stops. Keys go HARDEST FIRST (most accidentals in the
// written key, weak keys bumped up — master F♯ and C is a breeze) and a key
// repeats run after run while its tempo climbs; it moves on after a tempo
// step up, or when the player taps Next key. Before each run it names a start note ("low B♭ — B♭3");
// the player plays first — no preview sound (boss: a 4-note preview before
// the start note was dropped the same day). Once the start note is blown the whole run is drawn at once, still, as a SHEET (wrapped
// into rows); after the count-in a playhead sweeps across it left to right,
// each note played lands as a mark where it was played (time × pitch), and
// the end shows a tally: right notes and how many were on the beat.
// (A first cut held the lane on a miss; it froze unreliably when a note
// slid past the line, and was dropped.)
//
// Latency: every note-on is judged `latency` ms earlier than it arrived
// (measured in ⚙, latency.js) — the click is heard late and the horn's
// note arrives late; `notes` in the event stay raw.
//
// Pitch: written = MIDI − calibOffset, where calibOffset = the MIDI note the
// horn sends for written middle C (C5 = 72) minus 72 (main.js calibration).
//
// Display (test): a canvas lane. Notes are degree discs (no note names), placed by
// scale step and note slot, gliding toward the now line near the left. The
// view follows the run (TRACK_SPAN), so a linear run arrives on a diagonal,
// turns at the top, and broken thirds zigzag around it — the note at the
// line always near the middle. Hits bloom
// (additive halo, ring, sparks), bigger and brighter the closer to the beat.
// The count-in is four dots filling, not numbers: numbers collided with the
// degree discs (boss, 2026-09-25).
//
// Listen (boss, 2026-12-07: "want to be able to hear it … don't play, just
// hear … listen to any exercise and just play over it at any tempo"): the
// app plays the run itself on the Rhodes — count-in, the whole pattern from
// the default start, the test lane scrolling with each disc lighting as
// it sounds — and loops the same key until Next key. Fixed tempo; nothing
// is judged or logged (the horn is ignored: he hears what's wrong). The
// line is rendered once per key and tempo (audio.js renderLine).

import { SCALES, SAX_RANGE, NOTES, QUALITY_TEXT, pc, noteName, inMiddle } from './music.js';
import { initAudio, click, audioTimeAt, stopAll, renderLine, playLine } from './audio.js';
import { addEvent, requestPersistence } from './events.js';
import { pickScaleKey, PATTERNS, countedNotes } from './scalelevels.js';
import { pathKeys } from './celllib.js';
import { THERE } from './rating.js';
import { tempoKey, runOutcome, CLEAN_RUNS, rungUp, rungDown } from './scaletempo.js';
import { saveKeys, saveTempo } from './summary.js';

const MAX_WINDOW_MS = 150;     // hit window either side of a note (as G2)
const COUNT_IN = 4;            // clicks before the first note
const PER_BEAT = 2;            // eighths: two scale notes per click (boss, 2026-09-25)
const SUMMARY_MS = 1800;       // how long a run's summary shows before the next
const SHEET_SUMMARY_MS = 4000; // learn: longer, to read the marks on the sheet
// Learn: most notes per sheet row. 18 keeps any run to 2 rows, so each row
// has the height to show the pattern's staircase (at 12 a row, 3 rows of
// big discs flattened the thirds — boss, 2026-09-26).
const SHEET_ROW = 18;
// A false start (boss, 2026-09-26) stops the run, pauses RESTART_MS, and
// the same run starts again straight into the count-in. Nothing else stops
// a learn run: its "5 wrong in a row" restart went (boss, 2026-09-28 — an
// automatic stop after mistakes was practice's miss limit, gone with it).
const RESTART_MS = 1500;
// A hit this close counts "on the beat"; beyond it the disc gets an
// early/late tick. 30 ms was too tight on the horn (boss, 2026-09-25).
const ON_BEAT_MS = 100;
const MIN_RUN = 4;             // the default start has at least this many notes ahead
const TRACK_SPAN = 2;          // the test lane's camera averages this many notes either side
// The app picks the start note and names it for ANNOUNCE_MS, then counts
// in; "My note" in that time hands the choice to the player, who blows it
// (boss, 2026-09-27: choosing was great as an option, not as the default).
const ANNOUNCE_MS = 2000;
// The learn loop (boss, 2026-09-30: "select a continuous portion … and
// have that on auto repeat"): paused, drag across the discs to select a
// stretch; ⟲ plays it — count-in, the stretch, a tally for LOOP_GAP_MS,
// again — until ⟲ is tapped again. Loop passes are logged (`loop`) but
// move no tempo, key weight or recap: they're part-runs.
const LOOP_GAP_MS = 1400;
const GLOW_MS = 650;           // how long a hit's bloom takes to settle
// v3: `pattern` replaces `direction`. v4: learn runs add `hint` (and, that
// evening only, `waits` from the dropped lane-hold learn). v5: learn = sheet.
// v6: `tempoAuto` (was the bpm set by the auto-tempo staircase).
// v7: `latency` (ms subtracted from note-ons before judging).
// v8: `falseStart` (run begun on another note: void) and `tempoSet` (the
// player chose this bpm on Auto). v9: `restarted` (the app restarted the
// run after a false start or too many errors: no start note was blown, so
// `notes` has no start-note entry). v10: `startBy` — 'app' (the default
// start, counted in by the app: no start-note entry in `notes` either) or
// 'player' (My note: blown); `hint` in practice too; the scale patterns
// (linear, 3up, 3down) go up to the top and back to the start; misses at
// the horn's extremes never count toward `allowedMisses`. v11: the scale
// patterns go corner to corner — up to the top, down to the bottom of the
// horn (same ids; `expected` says what was asked either way). v12: `loop`
// [from, to] — a learn loop pass over part of a run (its notes from..to).
// (v13 is free.js's takes.) v14: mode 'test' (was 'practice' — older runs
// renamed by migrate.js; theirs had a miss limit) with `path`, the key
// path of the test (celllib TEST_PATHS); `allowedMisses` gone.
const SCHEMA_VERSION = 14;

const $ = sel => document.querySelector(sel);

// Every written note of `scale` in key `key` (pc) within the sax range.
function scaleNotes(scale, key) {
  const out = [];
  for (let w = SAX_RANGE.low; w <= SAX_RANGE.high; w++) {
    if (SCALES[scale].steps.includes(pc(w - key))) out.push(w);
  }
  return out;
}
const degreeOf = (scale, key, w) => SCALES[scale].degrees[SCALES[scale].steps.indexOf(pc(w - key))];

// Where a tenor player would call a written note: low up to F4, middle up
// to F♯5 (middle C = C5 sits in it), high above.
const register = w => (w <= 65 ? 'low' : w <= 78 ? 'middle' : 'high');

// The default start: the lowest root with at least a few notes of pattern
// ahead — every scale pattern climbs from it to the top first.
function suggestStart(scale, key, pattern) {
  const notes = scaleNotes(scale, key);
  const root = notes.find((w, i) => pc(w - key) === 0 && PATTERNS[pattern].indices(i, notes.length, notes).length >= MIN_RUN);
  return root ?? null;
}

let s = null;        // session state while running, else null
let raf = 0;
let wakeLock = null;

export const scalesRunning = () => s !== null;

// opts: {game ('scales' | 'arpeggios' — the same engine), exercise: {id,
// scale, pattern, keys}, mode: 'learn'|'test'|'listen', path (test: a
// TEST_PATHS id), pick: 'weak'|'random' (learn), model (the weak-key
// model, from the cached summary), tempoAuto (learn on Auto tempo; never
// in a test or listen), tempo (the staircase model), bpm (the first
// run's), calib, calibOffset, latency (ms)}. onEnd(recap) when stopped —
// by Stop, or by itself when a test has played its last key.
export function startScales(opts, onEnd) {
  initAudio();
  requestPersistence();
  navigator.wakeLock?.request('screen').then(l => { wakeLock = l; }).catch(() => {});
  s = { ...opts, scale: opts.exercise.scale, pattern: opts.exercise.pattern, keys: opts.exercise.keys, onEnd,
        session: Date.now().toString(36), run: null, timers: [], moved: 0,
        // A test's keys still to play, in the path's order.
        queue: opts.mode === 'test' ? pathKeys(opts.path, opts.exercise.keys) : null,
        // Session recap, handed to onEnd on Stop (main.js shows it on the
        // stage): what the session did, key by key, so progress is seen.
        recap: { t0: Date.now(), runs: 0, clean: 0, keys: [], path: opts.path, of: opts.exercise.keys.length, levelBestBefore: opts.tempo.levelBest(opts.exercise.scale, opts.exercise.pattern) } };
  nextRun();
  resize();
  raf = requestAnimationFrame(frame);
}

// Auto tempo: the player overrules the current key's tempo by a rung of the
// tempo scale (`dir` −1 / 1). Before the run starts it plays at the new
// tempo; once it's under way the change is for the key's next run (endRun
// applies it after the staircase).
const rung = (bpm, dir) => (dir > 0 ? rungUp(bpm) : rungDown(bpm));
export function nudgeTempo(dir) {
  if (!s?.tempoAuto || !s.run) return;
  const key = tempoKey(s.scale, s.pattern, s.run.key);
  if (s.paused || s.run.phase === 'waiting' || s.run.phase === 'announce') {   // paused: ▶/↻ restart at it
    s.bpm = rung(s.bpm, dir);
    s.tempo.set(key, s.bpm, s.session);
    saveTempo(s.tempo);
    s.override = null;
    s.run.manual = true;
  } else {
    s.override = rung(s.override ?? s.bpm, dir);
  }
  topBar();
}

// Fixed tempo changed while paused (boss, 2026-10-01: pause, change the
// tempo, ↻ — the run again at the new tempo). ▶ and ↻ both go again from
// the count-in, which reads s.bpm; mid-run the tempo can't change.
export function setScalesBpm(v) {
  if (!s?.paused || s.tempoAuto) return;
  s.bpm = v;
  topBar();
}

// Learn: skip to another key now (a fresh draw). A run in progress is
// dropped unlogged — half a run is no evidence either way.
export function nextKey() {
  if (!s || (s.mode !== 'learn' && s.mode !== 'listen')) return;
  s.loop = null;
  s.sel = null;
  s.timers.forEach(clearTimeout);
  s.timers = [];
  stopAll();
  nextRun();
}

// Pause / Restart (boss, 2026-09-26). A run under way is dropped unlogged
// (half a run is no evidence, as with Next key); the stage freezes.
// Resume then plays that same run again, straight into the count-in; a
// run not yet started just waits for its start note again; between runs,
// the next one comes. Restart = the same run again now.
export const scalesPaused = () => !!s?.paused;
const underway = r => r && (r.phase === 'countin' || r.phase === 'running');
function halt() {
  s.timers.forEach(clearTimeout);
  s.timers = [];
  stopAll();
}
export function pauseScales() {
  if (!s || s.paused) return;
  halt();
  s.paused = { run: s.loop || underway(s.run) ? 'restart' : s.run.phase === 'summary' ? 'next' : s.run.phase === 'announce' ? 'announce' : 'wait',
               at: performance.now() };   // the frozen clock the stage is drawn at
  message(s.mode === 'learn' && s.run.expected.length && !s.loop
    ? '<b>Paused</b> — ▶ to carry on; drag across notes to loop them' : '<b>Paused</b> — ▶ to carry on');
  // Learn: under the sheet, like the tally — over it, it hid the discs.
  if (s.mode === 'learn') $('#scaleMsg').classList.add('tally');
  pauseChanged();
}
export function resumeScales() {
  if (!s?.paused) return;
  const { run } = s.paused;
  s.paused = null;
  s.sel = null;
  message('');
  pauseChanged();
  if (run === 'restart') restartRun();
  else if (run === 'next') nextRun();
  else if (run === 'announce') announce();
  else message(s.run.prompt);                   // the same run, still waiting for its start note
}
export function restartScales() {
  if (!s) return;
  if (!s.run?.expected.length) return;          // nothing started yet: nothing to restart
  halt();
  s.paused = null;
  message('');
  restartRun();
}

export function stopScales() {
  if (!s) return;
  const { onEnd } = s;
  s.timers.forEach(clearTimeout);
  cancelAnimationFrame(raf);
  stopAll();
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  const recap = s.recap.runs ? { ...s.recap, t1: Date.now(), tempoAuto: s.tempoAuto, mode: s.mode } : null;
  s = null;
  topBar();                           // empties the key, tempo and misses
  message('');
  $('#scaleNext').hidden = true;
  $('#scaleOwn').hidden = true;
  $('#scaleLoop').hidden = true;
  $('#scaleNudge').hidden = true;
  $('#scaleHint').hidden = true;
  draw(null);
  onEnd(recap);
}

// A new run. A test: the next key on its path; none left → the result
// (the session ends). Learn: the next key drawn toward the weak ones (this
// session's runs included — the key model's session tally) or evenly,
// never the same twice in a row when there's a choice. Learn used
// to hold a key until its tempo stepped up, hardest keys first (boss,
// 2026-09-30: "extremely bothering" — just play, the weak keys come back
// on their own). On Auto, the run takes its key's tempo.
function nextRun() {
  if (s.queue && !s.queue.length) { s.recap.complete = true; stopScales(); return; }
  const k = s.queue ? s.queue.shift() : pickScaleKey(s.model, { scale: s.scale, pattern: s.pattern, keys: s.keys, pick: s.pick, prev: s.run?.key });
  if (k !== s.run?.key) s.moved = 0;  // the ↑/↓ is about this key's last run
  if (s.tempoAuto) s.bpm = s.tempo.tempoFor(tempoKey(s.scale, s.pattern, k), s.session);
  s.run = { key: k, phase: 'waiting', notes: [], expected: [], misses: 0, hint: null,
            // A tempo the player set for this key (stage nudges) — its run is marked `tempoSet`.
            manual: !!s.tempoAuto && s.tempo.manual(tempoKey(s.scale, s.pattern, k)) };
  $('#scaleNext').hidden = (s.mode !== 'learn' && s.mode !== 'listen') || s.keys.length < 2;
  showHint(false);                    // every new run starts without the answer
  topBar();
  const start = suggestStart(s.scale, k, s.pattern);
  s.run.hint = start === null ? null : { start };
  // Listen: straight into the count-in from the default start, nothing
  // announced (nothing to get ready for); no default fits → blow one.
  if (s.mode === 'listen' && start !== null) startRun(start, performance.now(), null);
  else if (start === null) waitForNote();
  else announce();
}

// Name the default start note, then count in from it by itself — unless
// the player taps My note in the meantime.
function announce() {
  const r = s.run;
  const start = r.hint.start;
  r.phase = 'announce';
  $('#scaleOwn').hidden = false;
  message(`Starting on <b>${register(start)} ${NOTES[pc(start)]}</b> (${noteName(start)}) — <b>${what(r.key)}</b>, ` +
          `${PATTERNS[s.pattern].name.toLowerCase()}<br><small>My note: start where you like</small>`);
  s.timers.push(setTimeout(() => {
    if (s?.run !== r || r.phase !== 'announce' || s.paused) return;
    $('#scaleOwn').hidden = true;
    r.startBy = 'app';
    startRun(start, performance.now(), null);
  }, ANNOUNCE_MS));
}

// The player picks the start: wait for it to be blown (also when no
// default fits).
function waitForNote() {
  const r = s.run;
  r.phase = 'waiting';
  $('#scaleOwn').hidden = true;
  const rootOnly = PATTERNS[s.pattern].rootOnly;
  message(r.prompt = `Blow ${rootOnly ? 'the root' : 'any note'} of <b>${what(r.key)}</b> to start — ${PATTERNS[s.pattern].name.toLowerCase()}` +
          (rootOnly ? '<br><small>what runs off the horn is cut</small>' : ''));
}
// My note (the stage button), while a default start is being announced.
export function ownStart() {
  if (!s?.run || s.run.phase !== 'announce' || s.paused) return;
  waitForNote();
}

// What's being played, in words: a chord symbol for an arpeggio ("B♭7",
// "C△", "F♯ø"), else "C major".
function what(k) {
  const q = SCALES[s.scale].chord;
  return q ? `${NOTES[k]}${QUALITY_TEXT[q]}` : `${NOTES[k]} ${SCALES[s.scale].name.toLowerCase()}`;
}

// The hint (arpeggios, learn — boss 2026-09-27): hidden by default; a tap
// shows the chord spelled out ("C — E — G — B♭", 1 3 5 7 in order) and the
// note names under the discs, a second tap or the next run hides it.
export function toggleHint() { if (s?.run) showHint(!s.showHint); }
function showHint(on) {
  s.showHint = on;
  const chord = SCALES[s.scale].chord;
  $('#scaleHint').hidden = !(chord && s.mode === 'learn');
  $('#scaleHint').classList.toggle('active', on);
  topBar();                           // the spelling goes in the top bar, beside the chord
}
// "C — E — G — B♭" — the run's chord tones, 1 3 5 7 in order. Just the
// notes: anything longer was cut off beside the chord at 844 px, and the
// discs carry the degrees (and, with the hint on, the names). Em dashes, as
// spaces alone ran the notes together (boss, 2026-09-27); thin spaces
// round them, or F♯△'s spelling touched Next key.
const spelled = k => SCALES[s.scale].steps.map(st => NOTES[pc(k + st)]).join('\u2009—\u2009');

// The key stays on screen the whole run, big (boss: the 2-second message
// was easy to forget); the pattern sits next to it.
function topBar() {
  const r = s?.run;
  $('#scaleKey').textContent = r ? what(r.key) : '';
  // Beside it the pattern — or, with the hint on (arpeggios), the chord spelled out.
  $('#scalePattern').textContent = !r ? '' : s.showHint && SCALES[s.scale].chord ? spelled(r.key)
    : `${s.mode === 'listen' ? 'listen · ' : ''}${PATTERNS[s.pattern].chip.toLowerCase()}`;
  $('#scalePattern').classList.toggle('hinted', !!(r && s.showHint));
  // Tempo big on the right (boss: "make sure the tempo is printed on
  // screen"); ↑/↓ when Auto just moved it, "auto" while it's in charge.
  $('#scaleBpm').textContent = r ? s.bpm : '';
  $('#scaleBpmNote').textContent = !r ? '' : `${s.moved > 0 ? '↑ ' : s.moved < 0 ? '↓ ' : ''}bpm${s.tempoAuto ? ' auto' : ''}` +
    (s.override != null ? ` → ${s.override} next` : '');
  $('#scaleNudge').hidden = !r || !s.tempoAuto;
  // The rung buttons say where they go: "‹ 72" · "96 ›".
  if (r && s.tempoAuto) {
    const at = s.override ?? s.bpm;
    $('#scaleNudge [data-sn="-1"]').textContent = `‹ ${rungDown(at)}`;
    $('#scaleNudge [data-sn="1"]').textContent = `${rungUp(at)} ›`;
  }
  // A test says how far along the path it is.
  $('#scaleInfo').textContent = !r || s.mode === 'listen' ? ''
    : `· misses ${r.misses}${s.queue ? ` · key ${s.recap.of - s.queue.length} of ${s.recap.of}` : ''}`;
}

function message(html) {
  const el = $('#scaleMsg');
  el.classList.remove('tally');
  el.innerHTML = html;
  el.hidden = !html;
}

// Every note-on from the horn while the scale runner is active.
export function scaleNote(midi) {
  if (!s || s.paused) return;
  const r = s.run;
  const arrived = performance.now();
  const w = midi - s.calibOffset;
  // The start note only starts the clock: nothing to judge, so no correction.
  if (r.phase === 'waiting') { r.startBy = 'player'; return startRun(w, arrived, midi); }
  if (s.mode === 'listen') return;    // playing over it: nothing judged
  if (r.phase !== 'running' && r.phase !== 'countin') return;
  r.notes.push([midi, Math.round(arrived - r.t0)]);   // raw, as received
  if (r.phase !== 'running') return;
  const now = arrived - s.latency;    // when it was played, relative to the heard click
  // The pending note whose beat is nearest, within the window.
  let best = null;
  for (const e of r.expected) {
    if (e.status !== 'pending') continue;
    const d = Math.abs(now - e.t);
    if (d <= r.window && (!best || d < Math.abs(now - best.t))) best = e;
  }
  if (!best) return;                  // between beats: just recorded
  if (w === best.w) {
    best.status = 'hit';
    best.off = Math.round(now - best.t);
    best.hitAt = arrived;             // page time, for the bloom
  } else {
    // Not final: the right pitch may still come inside the window (expire()).
    if (!best.wrongAt) { best.wrongAt = now; best.wrongW = w; }
  }
  checkDone();
}

function startRun(w, now, midi) {
  const r = s.run;
  const notes = scaleNotes(s.scale, r.key);
  if (PATTERNS[s.pattern].rootOnly && notes.includes(w) && pc(w - r.key) !== 0) {
    message(`That's the ${degreeOf(s.scale, r.key, w)} — start on the root of <b>${what(r.key)}</b>.`);
    return;
  }
  if (!notes.includes(w)) {
    const chord = SCALES[s.scale].chord;
    message(`That's ${NOTES[pc(w)]} — not in <b>${chord ? what(r.key) : `${NOTES[r.key]} ${SCALES[s.scale].name.toLowerCase()}`}</b>` +
            (w < SAX_RANGE.low || w > SAX_RANGE.high ? ' (or outside low B♭–high F♯)' : '') +
            (PATTERNS[s.pattern].rootOnly ? '. Blow its root to start.' : '. Blow a scale note to start.'));
    return;
  }
  // From the start note to the edge of the range, in the level's pattern.
  // Broken thirds need two scale notes of room beyond the start note.
  const i = notes.indexOf(w);
  const idx = PATTERNS[s.pattern].indices(i, notes.length, notes);
  if (!idx.length) {
    message(`No room for ${PATTERNS[s.pattern].name.toLowerCase()} from ${NOTES[pc(w)]} there — ` +
            `start ${i + 2 >= notes.length ? 'lower' : 'higher'}.`);
    return;
  }
  launch(r, idx, notes, now, midi);
}

// Start run `r` over scale positions `idx` of `notes` (the scale in the
// horn's range): times from `now` (the start note, or a restart's tap), a
// count-in, then a note every eighth. `midi`: the blown start note, or
// null (the app counted in).
function launch(r, idx, notes, now, midi) {
  const run = idx.map(j => notes[j]);
  const beat = 60000 / s.bpm;
  const step = beat / PER_BEAT;       // time between scale notes
  r.t0 = now;
  r.scaleNotes = notes;               // for placing played marks on the sheet
  r.beatMs = beat;
  r.step = step;                      // the lane moves one slot per note
  r.window = Math.min(MAX_WINDOW_MS, step * 0.45);
  // The lane's camera: at each note, the mean scale position of the notes
  // TRACK_SPAN either side of it — smooth through thirds' zigzag and a
  // run's turn at the top. One fixed line through a whole up-and-back run
  // sat in its middle and put the first notes below the screen (boss,
  // 2026-09-27).
  r.track = idx.map((_, k) => {
    const near = idx.slice(Math.max(0, k - TRACK_SPAN), k + TRACK_SPAN + 1);
    return near.reduce((a, j) => a + j, 0) / near.length;
  });
  r.notes = midi === null ? [] : [[midi, 0]];   // a restart has no blown start note
  // Count-in clicks on beats 1–4 after the start note; note j at beat 5 +
  // j/2. Clicks keep going on every beat through the run.
  r.expected = run.map((nw, j) => ({ w: nw, i: idx[j], deg: degreeOf(s.scale, r.key, nw),
                                      t: now + beat * (COUNT_IN + 1) + step * j, status: 'pending', off: null, hitAt: null }));
  const beats = COUNT_IN + Math.ceil(run.length / PER_BEAT);
  for (let b = 1; b <= beats; b++) click(audioTimeAt(now + beat * b), b === 1);
  r.clicks = beats;
  r.phase = 'countin';
  message('');
  if (s.mode === 'listen') hearLine(r, run);
  s.timers.push(setTimeout(() => { if (s?.run === r) r.phase = 'running'; },
                           beat * (COUNT_IN + 1) - r.window - 1));
}

// Listen: the run's line, heard with its first note on the first eighth
// after the count-in. Rendered once per key, start and tempo and kept for
// the loop's next passes; a render still running when the run is dropped
// (pause, next key, stop) plays nothing.
function hearLine(r, run) {
  const sig = `${r.key}|${run[0]}|${s.bpm}`;
  if (s.line?.sig !== sig) s.line = { sig, buf: renderLine(run.map(w => w + s.calibOffset), r.step / 1000) };
  s.line.buf.then(buf => { if (s?.run === r && underway(r) && !s.paused) playLine(buf, audioTimeAt(r.expected[0].t)); });
}

// Listen, every frame: each note lights as it sounds (its moment passed);
// after the last one's slot the same run again, straight into the count-in.
function listenOn(r, now) {
  for (const e of r.expected) {
    if (e.status === 'pending' && now >= e.t) { e.status = 'heard'; e.off = 0; e.hitAt = now; }
  }
  if (now >= r.expected[r.expected.length - 1].t + r.step) {
    r.phase = 'summary';
    restartRun();
  }
}

// A miss: counted on the top bar; nothing stops. A miss at the horn's
// extremes (music.js HORN_MIDDLE) is shown but never counted.
function miss(e) {
  if (!inMiddle(e.w)) return;
  s.run.misses++;
  topBar();
}

// Called from frames: a note whose window has closed without its pitch is
// WRONG if something else was played in it, else a MISS. `now` is page
// time; windows are in played time (note-ons minus the latency), so the
// window closes `latency` later on the page clock — without that, late
// notes were expired before they even arrived (fixed 2026-09-26).
function expire(now) {
  const r = s.run;
  if (r.phase !== 'running') return;
  if (s.mode === 'listen') return listenOn(r, now);
  for (const e of r.expected) {
    if (e.status === 'pending' && now - s.latency > e.t + r.window) {
      e.status = e.wrongAt ? 'wrong' : 'miss';
      miss(e);
      if (r.phase !== 'running') return;
      // A run that's gone stops now rather than being played out.
      const i = r.expected.indexOf(e);
      if (i === 1 && !r.loop && falseStart(r)) return endRun(true, 'false');
    }
  }
  checkDone();
}

// False start: the first two notes both missed, and what was played on the
// first is another note of the scale — the player began somewhere else
// (data 2026-09-26: runs like 0/11). A first note outside the scale is a
// wrong note, not another start.
function falseStart(r) {
  const [a, b] = r.expected;
  return a.status !== 'hit' && b.status !== 'hit' && a.wrongW != null && r.scaleNotes.includes(a.wrongW);
}

// The same run again, straight into the count-in (no start note to blow),
// at the key's tempo now.
function restartRun() {
  if (s.loop) return startLoopPass();
  const old = s.run;
  const start = old.expected[0].w;
  const tk = tempoKey(s.scale, s.pattern, old.key);
  if (s.tempoAuto) s.bpm = s.tempo.tempoFor(tk, s.session);
  s.run = { key: old.key, phase: 'waiting', notes: [], expected: [], misses: 0, hint: old.hint,
            manual: !!s.tempoAuto && s.tempo.manual(tk), restarted: true, startBy: old.startBy };
  showHint(false);                    // a restart hides the answer again
  topBar();
  startRun(start, performance.now(), null);
}

function checkDone() {
  const r = s?.run;
  if (r && r.phase === 'running' && r.expected.every(e => e.status !== 'pending')) endRun(false);
}

// `abort`: 'false' (a false start: logged, void; the same run restarts).
function endRun(stopped, abort = null) {
  const r = s.run;
  r.phase = 'summary';
  stopAll();                          // drop the rest of the clicks
  const hits = r.expected.filter(e => e.status === 'hit');
  const offs = hits.map(e => e.off);
  const mean = offs.length ? Math.round(offs.reduce((a, b) => a + b, 0) / offs.length) : null;
  const event = {
    v: SCHEMA_VERSION,
    t: Date.now() - Math.round(performance.now() - r.t0),   // wall clock of the start note
    round: s.session,
    game: s.game || 'scales',         // 'scales' | 'arpeggios' — the same engine
    mode: s.mode,
    exercise: s.exercise.id,          // level id or 'custom' (scalelevels.js)
    scale: s.scale,
    keyWritten: r.key,
    pattern: s.pattern,               // scalelevels.js PATTERNS id
    bpm: s.bpm,
    latency: s.latency,               // ms subtracted from note-ons before judging (offsets are after it)
    tempoAuto: !!s.tempoAuto,         // bpm set by the auto-tempo staircase (scaletempo.js)
    perBeat: PER_BEAT,                // scale notes per click (2 = eighths)
    calib: s.calib,
    calibOffset: s.calibOffset,
    startWritten: r.expected[0].w,
    // Each expected note: [written pitch, ms after the start note, degree, status, timing offset ms].
    expected: r.expected.map(e => [e.w, Math.round(e.t - r.t0), e.deg, e.status, e.off]),
    notes: r.notes,                   // every note-on: [raw MIDI, ms after the start note]
    stopped,
  };
  if (s.queue) event.path = s.path;   // a test's key path (celllib TEST_PATHS)
  event.startBy = r.startBy;         // 'app' (the default, counted in) | 'player' (My note)
  if (r.hint) event.hint = r.hint;  // the default start {start: written MIDI}
  if (s.tempoAuto && r.manual) event.tempoSet = true;
  if (r.restarted) event.restarted = true;
  // A loop pass: logged as the part it is; nothing else moves; again.
  if (r.loop) {
    event.loop = r.loop;
    addEvent(event);
    message(`<b>${hits.length} / ${r.expected.length}</b> · loop — again`);
    $('#scaleMsg').classList.add('tally');
    s.timers.push(setTimeout(() => { if (s?.loop && !s.paused) startLoopPass(); }, LOOP_GAP_MS));
    return;
  }
  // False start: logged, marked and void — no tempo, weak-key or recap
  // change; the same run again.
  if (abort === 'false') {
    event.falseStart = true;
    addEvent(event);
    message(`<b>False start</b> — you began on ${noteName(r.expected[0].wrongW)}; this run starts on ` +
            `<b>${noteName(r.expected[0].w)}</b> (the teal one). Doesn't count — again.`);
    if (s.mode === 'learn') $('#scaleMsg').classList.add('tally');
    s.timers.push(setTimeout(() => { if (s) restartRun(); }, RESTART_MS));
    return;
  }
  addEvent(event);
  // The key model adapts within the session — its recent score and the
  // session tally (a bad run weighs heavily now) — the summary keeps the
  // score for next time.
  s.model.add(event);
  s.model.live(event);
  saveKeys(s.model);
  // Recap: per key, where the session took it. `from` is the key's first
  // run's tempo, `to` where it'll play next; the clean best before and after.
  const tk = tempoKey(s.scale, s.pattern, r.key);
  let rk = s.recap.keys.find(x => x.key === r.key);
  if (!rk) s.recap.keys.push(rk = { key: r.key, from: s.bpm, to: s.bpm, runs: 0, clean: 0, hits: 0, total: 0,
                                    bestBefore: s.tempo.best(tk), best: s.tempo.best(tk) });
  const clean = runOutcome(event) === 'clean';   // learn allows one slip
  s.recap.runs++; rk.runs++;
  if (clean) { s.recap.clean++; rk.clean++; }
  // The grade counts the horn's middle only, as the tempo does (countedNotes):
  // misses below low C / above high D never hold anything back.
  const counted = countedNotes(event.expected);
  const got = counted.filter(x => x[3] === 'hit').length;
  rk.hits += got; rk.total += counted.length;
  // Auto tempo: this run moves the tempo for the next.
  let tempoNote = '';
  if (s.tempoAuto) {
    s.tempo.add(event);
    const key = tk;
    if (s.override != null) { s.tempo.set(key, s.override, s.session); s.override = null; }
    saveTempo(s.tempo);
    const next = s.tempo.next(key);
    rk.to = next;
    rk.best = s.tempo.best(key);
    s.moved = Math.sign(next - s.bpm);
    const name = NOTES[r.key];
    tempoNote = s.moved > 0 ? `<br>${name} tempo up → <b>${next}</b>` : s.moved < 0 ? `<br>${name} tempo down → <b>${next}</b>`
      : `<br><small>clean ${s.tempo.streak(key)} of ${CLEAN_RUNS[s.mode]} at ${next}</small>`;
  }
  // Misses at the horn's extremes are shown but hold nothing back.
  const edge = r.expected.filter(e => e.status !== 'hit' && e.status !== 'pending' && !inMiddle(e.w)).length;
  const edgeNote = edge ? `<br><small>${edge} missed below low C / above high D — not counted</small>` : '';
  const lateness = mean === null ? '' : mean > 15 ? ` · ${mean} ms late on average` : mean < -15 ? ` · ${-mean} ms early on average` : ' · right on the beat';
  if (s.mode === 'learn') {
    // The tally sits under the sheet, which stays up to be read.
    const onBeat = hits.filter(e => Math.abs(e.off) <= ON_BEAT_MS).length;
    const drift = mean !== null && Math.abs(mean) > 15 ? lateness : '';   // "on the beat" is already said
    message(`<b>${hits.length} / ${r.expected.length} right</b> · ${onBeat} on the beat${drift}${edgeNote}${tempoNote}`);
    $('#scaleMsg').classList.add('tally');
  } else {
    // The grade: the share of notes hit (boss, 2026-12-13: 18 of 20 = 90 %).
    const pct = Math.round((100 * got) / counted.length);
    message(`<b>${pct}%</b> · ${got} / ${counted.length} hit${lateness}${got / counted.length >= THERE ? ' — you\'re there' : ''}` + edgeNote + tempoNote);
  }
  s.timers.push(setTimeout(() => { if (s) nextRun(); }, s.mode === 'learn' ? SHEET_SUMMARY_MS : SUMMARY_MS));
}

// --- The learn loop ---
// The play/pause button and the loop button follow the state (main.js
// listens for the play/pause icon).
function pauseChanged() {
  document.dispatchEvent(new Event('woodshed:pause'));
  const sel = s?.sel && s.sel.a !== s.sel.b;
  const btn = $('#scaleLoop');
  btn.hidden = !s || !(s.loop || (s.paused && sel));
  btn.classList.toggle('active', !!s?.loop);
  btn.setAttribute('aria-label', s?.loop ? 'Stop the loop' : 'Loop the selection');
}

// One pass over the looped stretch of the run it was taken from.
function startLoopPass() {
  const { a, b, base } = s.loop;
  s.run = { key: base.key, phase: 'waiting', notes: [], expected: [], misses: 0, hint: base.hint,
            manual: false, restarted: true, startBy: base.startBy, loop: [a, b] };
  message('');
  launch(s.run, base.expected.slice(a, b + 1).map(e => e.i), base.scaleNotes, performance.now(), null);
}

// ⟲: start looping the selection, or stop the loop — back, paused, to the
// whole run it came from (resume plays it from the top).
export function toggleLoop() {
  if (!s) return;
  if (s.loop) {
    halt();
    s.run = s.loop.base;
    s.loop = null;
    s.sel = null;
    s.paused = { run: 'restart', at: performance.now() };
    message('<b>Paused</b> — ▶ to carry on with the whole run');
    $('#scaleMsg').classList.add('tally');
    pauseChanged();
    draw(s.run);
    return;
  }
  if (!s.paused || !s.sel || s.sel.a === s.sel.b) return;
  const a = Math.min(s.sel.a, s.sel.b), b = Math.max(s.sel.a, s.sel.b);
  s.loop = { a, b, base: s.run };
  s.sel = null;
  s.paused = null;
  pauseChanged();
  startLoopPass();
}

// The stage under a finger (learn): touching a disc FREEZES everything on
// the spot — pauses — and starts a selection there; a drag extends it
// (across rows too), a touch on another disc starts over, a touch off the
// discs clears it. ⟲ loops it; ▶ carries on. A tap never pauses or
// resumes by itself (boss, 2026-09-30: "remove the tapping … keep the
// button"). Not while a loop plays: ⟲ first.
let touch = null;
function stagePoint(e) {
  const b = $('#lane').getBoundingClientRect();
  return { x: e.clientX - b.left, y: e.clientY - b.top, W: b.width, H: b.height };
}
// The disc nearest a point on the learn sheet (within reach when `strict`).
function discAt(p, strict) {
  const r = s.run;
  const L = sheetLayout(r, p.W, p.H);
  let best = null, bd = Infinity;
  r.expected.forEach((e, j) => {
    const q = sheetPoint(L, j, e.i);
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < bd) { bd = d; best = j; }
  });
  return !strict || bd <= L.rad * 1.8 ? best : null;
}
$('#lane').addEventListener('pointerdown', e => {
  if (!s || s.mode !== 'learn' || s.loop || !s.run?.expected.length) return;
  const p = stagePoint(e);
  const j = discAt(p, true);
  if (j === null) {                                  // off the discs: select off
    if (s.sel) { s.sel = null; draw(s.run); pauseChanged(); }
    return;
  }
  if (!s.paused) pauseScales();                      // freeze where it is
  s.sel = { a: j, b: j };
  touch = true;
  $('#lane').setPointerCapture(e.pointerId);
  draw(s.run);
  pauseChanged();
});
$('#lane').addEventListener('pointermove', e => {
  if (!touch || !s?.sel) return;
  s.sel.b = discAt(stagePoint(e), false);
  draw(s.run);
});
$('#lane').addEventListener('pointerup', () => {
  if (!touch) return;
  touch = null;
  pauseChanged();                                    // ⟲ shows for a stretch of 2+
});
$('#scaleLoop').addEventListener('click', toggleLoop);
// Where disc j of the learn sheet is, in page coordinates (tests drag
// across the discs with it).
export function discPoint(j) {
  const b = $('#lane').getBoundingClientRect();
  const q = sheetPoint(sheetLayout(s.run, b.width, b.height), j, s.run.expected[j].i);
  return { x: b.left + q.x, y: b.top + q.y };
}

// --- Drawing ---
// The clock the stage is drawn at: frozen while paused, so nothing moves
// on a redraw (a selection being dragged redraws; the playhead crept on
// with the live clock — boss, 2026-09-30).
const drawNow = () => (s?.paused ? s.paused.at : performance.now());
const canvas = () => $('#lane');
function resize() {
  const c = canvas();
  const r = c.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  c.width = Math.round(r.width * dpr);
  c.height = Math.round(r.height * dpr);
  c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', () => { if (s) resize(); });

function frame() {
  if (!s) return;
  // Paused: the stage stays as it was (the last frame).
  if (!s.paused) {
    expire(performance.now());
    draw(s.run);
  }
  raf = requestAnimationFrame(frame);
}

// Position along the run in note slots at time `t` (note 0 due = 0).
const slotAt = (r, t) => (t - r.expected[0].t) / r.step;

// heard: Listen — a note the app has played, lit like a hit.
const COLORS = { pending: '#d9a441', hit: '#ffe2a8', heard: '#ffe2a8', wrong: '#d65a5a', miss: '#6a3434' };

// A hit's bloom at (x, y): additive halo that swells then settles to a
// soft glow, a ring flying out, and sparks for hits near the beat. `acc`
// 0–1 = how close to the beat; `age` ms since the hit.
function bloom(g, x, y, rad, acc, age) {
  const k = Math.min(1, age / GLOW_MS);            // 0 → 1 over the bloom
  const ease = 1 - (1 - k) * (1 - k);
  g.save();
  g.globalCompositeOperation = 'lighter';
  // Halo: large and hot at first, then a lasting puff sized by accuracy.
  const haloR = rad * (1.6 + acc * 1.4 + (1 - ease) * 1.2);
  const a = (0.35 + 0.45 * acc) * (1 - 0.5 * ease);
  const grad = g.createRadialGradient(x, y, rad * 0.4, x, y, haloR);
  grad.addColorStop(0, `rgba(255,214,130,${a})`);
  grad.addColorStop(0.5, `rgba(255,170,60,${a * 0.45})`);
  grad.addColorStop(1, 'rgba(255,150,40,0)');
  g.fillStyle = grad;
  g.beginPath(); g.arc(x, y, haloR, 0, Math.PI * 2); g.fill();
  if (k < 1) {
    // Flash: a white-hot core on impact, gone in the first third.
    const f = Math.max(0, 1 - k * 3);
    if (f > 0) {
      const core = g.createRadialGradient(x, y, 0, x, y, rad * 1.5);
      core.addColorStop(0, `rgba(255,250,235,${0.9 * f})`);
      core.addColorStop(1, 'rgba(255,220,150,0)');
      g.fillStyle = core;
      g.beginPath(); g.arc(x, y, rad * 1.5, 0, Math.PI * 2); g.fill();
    }
    // Ring: out to 3× the disc, thinning and fading.
    g.strokeStyle = `rgba(255,226,168,${(1 - k) * (0.4 + 0.5 * acc)})`;
    g.lineWidth = 3 * (1 - k) + 0.5;
    g.beginPath(); g.arc(x, y, rad * (1 + 2 * ease), 0, Math.PI * 2); g.stroke();
    // Sparks: only for hits close to the beat, more the closer.
    const n = acc > 0.6 ? Math.round(4 + 6 * acc) : 0;
    g.fillStyle = `rgba(255,236,190,${1 - k})`;
    for (let j = 0; j < n; j++) {
      const ang = (j / n) * Math.PI * 2 + x * 0.01;
      const d = rad * (1.1 + 2.2 * ease);
      g.beginPath(); g.arc(x + Math.cos(ang) * d, y + Math.sin(ang) * d, 2.2 * (1 - k) + 0.4, 0, Math.PI * 2); g.fill();
    }
  }
  g.restore();
}

// Where click b (1 = the first of the count-in) falls, in note slots from
// the run's first note: notes start on click COUNT_IN + 1, PER_BEAT a click.
const clickSlot = b => (b - COUNT_IN - 1) * PER_BEAT;
const BEAT_LINE = 'rgba(255,255,255,.09)';

// The camera's scale position at fractional slot `pos`: between the
// tracks of the notes either side (held at the ends).
function cameraAt(r, pos) {
  const last = r.track.length - 1;
  const p = Math.max(0, Math.min(last, pos));
  const a = Math.floor(p), b = Math.min(last, a + 1);
  return r.track[a] + (r.track[b] - r.track[a]) * (p - a);
}

function draw(r) {
  const c = canvas();
  const g = c.getContext('2d');
  const W = c.clientWidth, H = c.clientHeight;
  g.clearRect(0, 0, W, H);
  if (!r) return;                     // stopped: the stage belongs to the idle card
  if (r.expected.length) countIn(g, r, W);
  if (s?.mode === 'learn') return drawSheet(g, r, W, H);
  const nowX = W * 0.22, cy = H * 0.5;
  // The now line.
  g.strokeStyle = 'rgba(217,164,65,.55)';
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(nowX, 12); g.lineTo(nowX, H - 12); g.stroke();
  if (!r || !r.expected.length) return;

  const now = drawNow();
  const pos = slotAt(r, now);
  // Discs big enough to read, and a scale step tall enough relative to them
  // that the pattern's staircase shows (boss, 2026-09-26: bigger discs on
  // the old spacing made the thirds look flat).
  const pxBeat = Math.min(120, W * 0.2);
  const stepPx = Math.min(38, H / 8.5);
  // Ghost lines on the clicks (boss, 2026-09-27: "where do the beats
  // fall?"): count-in and run alike, scrolling with the discs.
  g.strokeStyle = BEAT_LINE; g.lineWidth = 1;
  for (let b = 1; b <= r.clicks; b++) {
    const x = nowX + (clickSlot(b) - pos) * pxBeat;
    if (x < 0 || x > W) continue;
    g.beginPath(); g.moveTo(x, 12); g.lineTo(x, H - 12); g.stroke();
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  r.expected.forEach((e, i) => {
    const d = i - pos;                        // note slots until this note
    const x = nowX + d * pxBeat;
    // Height = scale position above the camera at the current slot.
    const y = cy - (e.i - cameraAt(r, pos)) * stepPx;
    if (x < -60 || x > W + 30) return;
    const root = e.deg === '1';
    const rad = root ? 22 : 19;
    const fade = x < nowX - 10 ? Math.max(0, 1 - (nowX - x) / (nowX + 30)) : 1;
    g.globalAlpha = fade;
    if (e.status === 'hit' || e.status === 'heard') bloom(g, x, y, rad, accuracy(r, e), now - e.hitAt);
    if (e.status === 'pending' && d > -0.5 && d < 1.5) {
      // The next note to play warms up as it reaches the line.
      g.save();
      g.shadowColor = 'rgba(217,164,65,.8)';
      g.shadowBlur = 16 * (1 - Math.abs(d - 0.5) / 1);
      g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2);
      g.strokeStyle = COLORS.pending; g.lineWidth = 2; g.stroke();
      g.restore();
    }
    disc(g, e, x, y, rad, root, false, i === 0);
    g.globalAlpha = 1;
  });
}

// 0–1: how close to the beat a hit was.
const accuracy = (r, e) => 1 - Math.min(Math.abs(e.off), r.window) / r.window;

// One degree disc, coloured by status. `named`: a wrong/missed disc shows
// its note name instead (learn: the answer on a miss). `start`: the run's
// first note — the one the player blew to start — is written out with its
// octave ("B♭3") in teal under a "start" tag, so which note it was isn't
// lost to a bare degree number (boss, 2026-09-26).
const START_COLOR = '#6fd3c6';
function disc(g, e, x, y, rad, root, named, start = false) {
  g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2);
  g.fillStyle = e.status === 'pending' ? '#1c1a14' : COLORS[e.status];
  g.fill();
  g.lineWidth = start ? 3 : root ? 3 : 2;
  g.strokeStyle = start && e.status === 'pending' ? START_COLOR : COLORS[e.status];
  g.stroke();
  if (start) {
    g.fillStyle = START_COLOR;
    g.font = `700 ${Math.max(9, Math.round(rad * 0.6))}px system-ui, sans-serif`;
    g.fillText('start', x, y - rad - 8);
  }
  g.fillStyle = e.status === 'pending' ? (start ? START_COLOR : '#ffe2a8') : '#1a1206';
  const showName = start || (named && (e.status === 'wrong' || e.status === 'miss'));
  const label = start ? noteName(e.w) : showName ? NOTES[pc(e.w)] : e.deg;
  const size = Math.round(rad * (start ? 0.62 : showName ? 0.75 : root ? 0.9 : 0.95));
  g.font = `800 ${size}px system-ui, sans-serif`;
  g.fillText(label, x, y + 1);
  // Early/late tick for hits: a small bar left (early) or right (late).
  if (e.status === 'hit' && Math.abs(e.off) > ON_BEAT_MS) {
    g.fillStyle = '#ffe2a8';
    g.fillRect(x + (e.off > 0 ? rad + 3 : -rad - 7), y - 2, 4, 4);
  }
}

// Count-in: four dots across the top, one filling (and blooming) per click.
function countIn(g, r, W) {
  if (r.phase !== 'countin') return;
  const now = drawNow();
  const filled = Math.min(COUNT_IN, Math.floor((now - r.t0) / r.beatMs));
  for (let b = 0; b < COUNT_IN; b++) {
    const x = W * 0.6 + (b - (COUNT_IN - 1) / 2) * 30;
    g.beginPath(); g.arc(x, 16, 8, 0, Math.PI * 2);
    g.fillStyle = b < filled ? '#ffe2a8' : 'transparent';
    g.fill();
    g.lineWidth = 2; g.strokeStyle = 'rgba(255,226,168,.7)'; g.stroke();
    if (b < filled) bloom(g, x, 16, 8, 0.4, now - (r.t0 + r.beatMs * (b + 1)));
  }
}

// --- Learn: the sheet ---
// The whole run laid out at once, in rows of up to SHEET_ROW notes (split
// evenly), each row its own band with its notes placed by scale position.
// A playhead sweeps each row in time; each note played is a mark at the
// time and pitch it was played. Layout is computed once per run.
function sheetLayout(r, W, H) {
  if (r.sheet && r.sheet.W === W && r.sheet.H === H) return r.sheet;
  const n = r.expected.length;
  const rows = Math.ceil(n / SHEET_ROW);
  const per = Math.ceil(n / rows);
  const top = 34;                                   // under the count-in dots
  const bandH = (H - top - 44) / rows;              // room for the tally below
  const slot = (W - 24) / per;
  const rad = Math.max(9, Math.min(16, slot * 0.42, bandH * 0.14));
  const nameSize = Math.max(11, Math.round(rad * 0.85));
  const bands = [];
  for (let k = 0; k < rows; k++) {
    const a = k * per, b = Math.min(n, a + per);
    const is = r.expected.slice(a, b).map(e => e.i);
    const lo = Math.min(...is), hi = Math.max(...is);
    // The staircase gets the band's height, less the discs, the note name
    // under the lowest and the "start" tag over the top.
    const stepPx = Math.min(rad * 1.2, (bandH - 2 * rad - nameSize - 18) / Math.max(1, hi - lo));
    bands.push({ a, b, mid: (lo + hi) / 2, cy: top + bandH * (k + 0.5), stepPx });
  }
  r.sheet = { W, H, per, slot, rad, nameSize, bands, bandH, left: 12 };
  return r.sheet;
}

// Screen point for slot position `p` (fractional note index) at scale
// position `i` (fractional too, for played marks between scale notes).
function sheetPoint(L, p, i) {
  const k = Math.max(0, Math.min(L.bands.length - 1, Math.floor((p + 0.5) / L.per)));
  const band = L.bands[k];
  return { x: L.left + (p - band.a + 0.5) * L.slot, y: band.cy - (i - band.mid) * band.stepPx, band };
}

// Fractional scale position of any written pitch: between the scale notes
// around it, so a wrong note sits between the right ones.
function scalePos(notes, w) {
  if (w <= notes[0]) return (w - notes[0]) / 2;
  for (let j = 0; j < notes.length - 1; j++) {
    if (w <= notes[j + 1]) return j + (w - notes[j]) / (notes[j + 1] - notes[j]);
  }
  return notes.length - 1 + (w - notes[notes.length - 1]) / 2;
}

function drawSheet(g, r, W, H) {
  if (!r || !r.expected.length) return;
  const L = sheetLayout(r, W, H);
  const now = drawNow();
  // Played marks: a small diamond per note-on after the count-in, where it
  // was played (time × pitch). Right pitch for the nearest note: gold, drawn
  // UNDER the discs so it only peeks out when early or late; wrong pitch:
  // red, drawn over them. Count-in notes aren't drawn.
  // Skip the blown start note (a restarted run has none).
  const marks = r.notes.slice(r.restarted ? 0 : 1).map(([midi, ms]) => {
    const p = slotAt(r, r.t0 + ms - s.latency);
    const w = midi - s.calibOffset;
    const near = r.expected[Math.max(0, Math.min(r.expected.length - 1, Math.round(p)))];
    return { p, w, right: w === near.w };
  }).filter(m => m.p >= -0.5);
  const drawMarks = right => marks.filter(m => m.right === right).forEach(m => {
    const { x, y } = sheetPoint(L, Math.min(m.p, r.expected.length - 0.5), scalePos(r.scaleNotes, m.w));
    g.fillStyle = right ? '#fff3d6' : '#ff6b6b';
    g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + 4, y); g.lineTo(x, y + 5); g.lineTo(x - 4, y); g.closePath(); g.fill();
  });
  drawMarks(true);
  // The stretch being selected for a loop: a blue ring on each of its discs.
  if (s.sel) {
    const [a, b] = [Math.min(s.sel.a, s.sel.b), Math.max(s.sel.a, s.sel.b)];
    g.strokeStyle = '#9fd8ff'; g.lineWidth = 3;
    for (let j = a; j <= b; j++) {
      const { x, y } = sheetPoint(L, j, r.expected[j].i);
      g.beginPath(); g.arc(x, y, L.rad + 5, 0, Math.PI * 2); g.stroke();
    }
  }
  // Ghost lines on the clicks: through every note that falls on one.
  g.strokeStyle = BEAT_LINE; g.lineWidth = 1;
  for (let j = 0; j < r.expected.length; j += PER_BEAT) {
    const { x, band } = sheetPoint(L, j, 0);
    g.beginPath(); g.moveTo(x, band.cy - L.bandH / 2 + 4); g.lineTo(x, band.cy + L.bandH / 2 - 4); g.stroke();
  }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  r.expected.forEach((e, j) => {
    const { x, y } = sheetPoint(L, j, e.i);
    if (e.status === 'hit') bloom(g, x, y, L.rad, accuracy(r, e), now - e.hitAt);
    g.globalAlpha = e.status === 'pending' ? 0.85 : 1;
    disc(g, e, x, y, L.rad, e.deg === '1', false, j === 0);
    // Learn: the note name under every degree (boss, 2026-09-26); the start
    // disc already carries its name, so its degree goes under instead.
    // Big enough to read on the stand (boss, 2026-09-26): about the disc's radius.
    const nameSize = L.nameSize;
    // Arpeggios hide the names until the hint is on (the degrees are the task).
    if (j === 0 || !SCALES[s.scale].chord || s.showHint) {
      g.fillStyle = j === 0 ? START_COLOR : 'rgba(255,226,168,.85)';
      g.font = `700 ${nameSize}px system-ui, sans-serif`;
      g.fillText(j === 0 ? e.deg : NOTES[pc(e.w)], x, y + L.rad + nameSize * 0.65 + 2);
    }
    g.globalAlpha = 1;
  });
  drawMarks(false);
  // Playhead: sweeps each row in turn, from the count-in until the end.
  if (r.phase === 'countin' || r.phase === 'running') {
    const p = Math.max(-0.5, Math.min(slotAt(r, now), r.expected.length - 0.5));
    const { x, band } = sheetPoint(L, p, 0);
    const half = L.bandH / 2;
    g.save();
    g.shadowColor = 'rgba(217,164,65,.9)'; g.shadowBlur = 12;
    g.strokeStyle = 'rgba(255,226,168,.85)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(x, band.cy - half + 4); g.lineTo(x, band.cy + half - 4); g.stroke();
    g.restore();
  }
}

document.addEventListener('visibilitychange', () => { if (document.hidden) stopScales(); });
