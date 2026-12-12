// The Rhythm game's panel: Play settings (8ths | 16ths, Free | Pattern,
// Straight | Swing, tempo), the stage's bar (tap slots for the pattern —
// Pattern's targets, Free's guide), Random (a pattern of N notes), the bass
// picker under each beat, the read after Stop, and Stats.
// The runner is rhythm.js; docs/rhythm.md.

import { $, $$, load, save, loadJSON, st, hooks } from './app.js';
import { NOTES } from './music.js';
import { mountTempo } from './tempo.js';
import { allEvents } from './events.js';
import { initAudio, loadTrio } from './audio.js';
import { startRhythm, stopRhythm, rhythmNote, rhythmRunning, rhythmPaused, pauseRhythm, resumeRhythm, restartRhythm,
         setRhythmBpm, slotLabels, perBeat, readBars, readHTML, hearPattern, hearing, stopHear } from './rhythm.js';

const GRID_KEY = 'woodshed.rhythmGrid';       // '8' | '16'
const MODE_KEY = 'woodshed.rhythmMode';       // 'free' | 'pattern' (its own: st.mode is the lane games')
const FEEL_KEY = 'woodshed.rhythmFeel';       // 'straight' | 'swing' (8ths only)
const PATTERN_KEY = 'woodshed.rhythmPattern'; // {8: [slot], 16: [slot]} — the targets, one pattern per grid
const BASS_KEY = 'woodshed.rhythmBass';       // [written pc | null] ×4, one per beat
const BPM_KEY = 'woodshed.rhythmBpm';
const COUNT_KEY = 'woodshed.rhythmCount';     // {8: n, 16: n} — Random's number of notes, per grid
export const RHYTHM_KEYS = [GRID_KEY, MODE_KEY, FEEL_KEY, PATTERN_KEY, BASS_KEY, BPM_KEY, COUNT_KEY];

const STATS_DAYS = 14;

let grid, mode, feel;
// Defaults: the four beats as targets; no bass — a note on a beat only
// when the player picks one (boss, 2026-12-10; was C on every beat).
let patterns, bass;
let read = null;              // the last session's read, shown on the stage until a setting changes
// From storage: at startup, and again when the program (program.js) lands
// on a saved setup.
function readSettings() {
  grid = load(GRID_KEY) === '16' ? 16 : 8;
  mode = load(MODE_KEY) === 'pattern' ? 'pattern' : 'free';
  feel = load(FEEL_KEY) === 'swing' ? 'swing' : 'straight';
  patterns = loadJSON(PATTERN_KEY, { 8: [0, 2, 4, 6], 16: [0, 4, 8, 12] });
  const b = loadJSON(BASS_KEY, null);
  bass = Array.isArray(b) && b.length === 4 ? b : [null, null, null, null];
  read = null;
}
readSettings();
// Random's note count: 1 to every slot but one (7 on 8ths, 15 on 16ths).
const counts = loadJSON(COUNT_KEY, { 8: 3, 16: 6 });
const countOf = g => Math.min(g - 1, Math.max(1, Number(counts[g]) || 1));

const rhythmBpm = () => Math.max(30, Number(load(BPM_KEY)) || 80);
const tempo = mountTempo($('#rhyTempo'), { min: 30, value: rhythmBpm(),
                                           onChange: v => { save(BPM_KEY, String(v)); setRhythmBpm(v); } });

const targets = () => patterns[grid] || [];

// --- Play pane + the idle stage ---
function render() {
  $$('[data-rhy-grid]').forEach(b => b.classList.toggle('active', Number(b.dataset.rhyGrid) === grid));
  $$('[data-rhy-mode]').forEach(b => b.classList.toggle('active', b.dataset.rhyMode === mode));
  $$('[data-rhy-feel]').forEach(b => {
    b.classList.toggle('active', b.dataset.rhyFeel === (grid === 16 ? 'straight' : feel));
    b.disabled = grid === 16 || rhythmRunning();      // 16ths are straight
  });
  if (rhythmRunning()) return;
  stopHear();                 // a setting changed: Hear it would play a stale pattern
  drawBar();
  drawTools();
  const msg = $('#rhyMsg');
  msg.hidden = false;
  msg.innerHTML = read ? readHTML(read) + '<small>Start for another go.</small>'
    : mode === 'pattern'
      ? `Tap the slots to play on — <b>${targets().length}</b> lit. Hit each, nothing else; any note counts.` +
        '<small>Start: a bar of clicks, then the bar loops until Stop.</small>'
      : (targets().length ? `<b>${targets().length}</b> lit as a guide — play them or anything else; ` : 'Tap slots to light a guide, or play any rhythm; ') +
        'each note lands where you played it.' +
        '<small>Start: a bar of clicks, then it loops until Stop for the read.</small>';
}
const canStart = () => mode === 'free' || targets().length > 0;

// The bar: a cell per slot (lit = Pattern's target, Free's guide), the
// lane for the playhead and the marks, and a bass picker under each beat.
function drawBar() {
  const labels = slotLabels(grid);
  const per = perBeat(grid);
  const lit = new Set(targets());
  const barEl = $('#rhyGrid');
  barEl.style.gridTemplateColumns = `repeat(${labels.length}, 1fr)`;
  barEl.classList.add('editable');
  barEl.innerHTML = labels.map((l, i) =>
    `<button data-slot="${i}" class="${i % per === 0 ? 'beat' : ''}${lit.has(i) ? ' target' : ''}">${l}</button>`).join('');
  const opts = v => `<option value="">–</option>` +
    NOTES.map((n, pc) => `<option value="${pc}"${v === pc ? ' selected' : ''}>${n}</option>`).join('');
  $('#rhyBass').innerHTML = '<span class="label">Bass on each beat</span>' +
    bass.map((v, b) => `<select data-bass="${b}" aria-label="Bass on beat ${b + 1}">${opts(v)}</select>`).join('');
}

// Hear it, Random + its note count (idle only: the pattern can't change mid-run).
function drawTools() {
  const el = $('#rhyTools');
  el.hidden = false;
  el.innerHTML = `<button data-rhy-hear${targets().length ? '' : ' disabled'}>${hearing() ? '■ Stop' : '▶ Hear it'}</button>` +
    `<button data-rhy-random>Random</button>` +
    `<button data-rhy-n="-1" aria-label="Fewer notes">−</button><b>${countOf(grid)}</b>` +
    `<button data-rhy-n="1" aria-label="More notes">+</button><span>notes</span>`;
}
const setPattern = slots => {
  patterns[grid] = [...slots].sort((a, c) => a - c);
  save(PATTERN_KEY, JSON.stringify(patterns));
  read = null;
  hooks.showSettings();
};
$('#rhyTools').addEventListener('click', e => {
  if (rhythmRunning()) return;
  if (e.target.closest('[data-rhy-hear]')) {
    if (hearing()) { stopHear(); return; }
    hearSamples().then(() => {
      hearPattern({ grid, feel: grid === 16 ? 'straight' : feel, targets: [...targets()], bass, bpm: tempo.get(), calib: st.calib },
                  () => drawTools());
      drawTools();
    });
    return;
  }
  const n = e.target.closest('[data-rhy-n]');
  if (n) {
    counts[grid] = Math.min(grid - 1, Math.max(1, countOf(grid) + Number(n.dataset.rhyN)));
    save(COUNT_KEY, JSON.stringify(counts));
    drawTools();
    return;
  }
  if (!e.target.closest('[data-rhy-random]')) return;
  // N distinct slots, uniformly (a partial Fisher–Yates over the bar).
  const slots = [...Array(grid).keys()];
  for (let k = 0; k < countOf(grid); k++) {
    const j = k + Math.floor(Math.random() * (grid - k));
    [slots[k], slots[j]] = [slots[j], slots[k]];
  }
  setPattern(slots.slice(0, countOf(grid)));
});

$('#rhyGrid').addEventListener('click', e => {
  const b = e.target.closest('[data-slot]');
  if (!b || rhythmRunning()) return;
  const i = Number(b.dataset.slot);
  const set = new Set(targets());
  if (set.has(i)) set.delete(i); else set.add(i);
  setPattern(set);
});
// The bass can change any time; a running bar picks it up on the next beat.
$('#rhyBass').addEventListener('change', e => {
  const sel = e.target.closest('[data-bass]');
  if (!sel) return;
  bass[Number(sel.dataset.bass)] = sel.value === '' ? null : Number(sel.value);
  save(BASS_KEY, JSON.stringify(bass));
});
$$('[data-rhy-grid]').forEach(b => b.addEventListener('click', () => { grid = Number(b.dataset.rhyGrid); save(GRID_KEY, String(grid)); read = null; hooks.showSettings(); }));
$$('[data-rhy-mode]').forEach(b => b.addEventListener('click', () => { mode = b.dataset.rhyMode; save(MODE_KEY, mode); read = null; hooks.showSettings(); }));
$$('[data-rhy-feel]').forEach(b => b.addEventListener('click', () => { feel = b.dataset.rhyFeel; save(FEEL_KEY, feel); read = null; hooks.showSettings(); }));

// The bass samples, once; without them only the click (and Hear it's notes) sound.
async function hearSamples() {
  initAudio();
  await loadTrio().catch(() => {});
}

async function start() {
  stopHear();
  await hearSamples();
  read = null;
  $('#rhyMsg').hidden = true;
  $('#rhyTools').hidden = true;
  startRhythm({ mode, grid, feel: grid === 16 ? 'straight' : feel, targets: [...targets()], bass,
                bpm: tempo.get(), calib: st.calib, latency: st.latency },
              r => { read = r; hooks.showRunning(false); hooks.showSettings(); hooks.runSync(); });
}

// --- Levels: nothing to climb yet — the pattern is set on Play.
function showLevels() {}

// --- Stats: the last two weeks' bars, read like a session, per grid and mode.
async function showStats() {
  const since = Date.now() - STATS_DAYS * 864e5;
  const evs = (await allEvents()).filter(e => e.game === 'rhythm' && e.t >= since);
  const blocks = [];
  for (const g of [8, 16]) {
    for (const m of ['pattern', 'free']) {
      const r = readBars(evs.filter(e => e.grid === g && e.mode === m));
      if (r) blocks.push(`<div class="rhy-read"><div class="label">${g === 8 ? '8ths' : '16ths'} · ${m === 'pattern' ? 'Pattern' : 'Free'}</div>${readHTML(r)}</div>`);
    }
  }
  $('#rhyStats').innerHTML = blocks.join('') || '<p class="dim">Nothing played in the last two weeks.</p>';
}

function onSync(res) {
  if (res.added && !$('#view-rhythm-stats').hidden) showStats();
}

export const rhythmUI = {
  render, canStart, start, showLevels, showStats, onSync,
  running: rhythmRunning, note: rhythmNote, stop: stopRhythm,
  paused: rhythmPaused, pause: pauseRhythm, resume: resumeRhythm, restart: restartRhythm,
  tempoLive: on => tempo.setEnabled(on),
  reload: () => { readSettings(); tempo.set(rhythmBpm(), false); },
};
