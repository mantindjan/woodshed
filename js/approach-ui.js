// The Approach game's panel: Play settings (the kind of approach, the
// chord quality, learn stage or practice path, backing, tempo), the idle
// stage, and the key × note stats. The runner is cells.js (Approach is a
// line with a pickup, approachlib.js); the stage is Cells' (#view-cells).

import { $, $$, load, save, st, hooks, cellMode } from './app.js';
import { QUALITY_NAME, QUALITY_TEXT, NOTES } from './music.js';
import { mountTempo } from './tempo.js';
import { allEvents } from './events.js';
import { initAudio, loadTrio } from './audio.js';
import { squareStyle, ratingText } from './rating.js';
import { startCells, stopCells, cellNote, cellsRunning, pauseCells, resumeCells, restartCells, cellsPaused, setCellsBpm } from './cells.js';
import { EXERCISES, PRACTICE_EXERCISES, STAGES } from './celllib.js';
import { TYPES, typeOf, qualityFor, approachLine, approachProgress, approachGrid, APPROACH_V } from './approachlib.js';

const TYPE_KEY = 'woodshed.apType';
const QUALITY_KEY = 'woodshed.apQuality';
const STAGE_KEY = 'woodshed.apStage';         // learn: ×4 / ×2 / ×1 on each chord
const EX_KEY = 'woodshed.apEx';               // practice path
const BACK_KEY = 'woodshed.apBacking';        // 'band' | 'root' | 'click'
const BPM_KEY = 'woodshed.apBpm';

let type, quality, stage, exercise, backing;
// From storage: at startup, and when the program lands on a saved setup.
function readSettings() {
  type = typeOf(load(TYPE_KEY));
  quality = qualityFor(type, load(QUALITY_KEY));
  stage = [0, 1, 2].includes(Number(load(STAGE_KEY))) ? Number(load(STAGE_KEY)) : 0;
  exercise = PRACTICE_EXERCISES.includes(load(EX_KEY)) ? load(EX_KEY) : PRACTICE_EXERCISES[0];
  backing = ['band', 'root', 'click'].includes(load(BACK_KEY)) ? load(BACK_KEY) : 'band';
}
readSettings();
const apBpm = () => Math.max(40, Number(load(BPM_KEY)) || 80);
const tempo = mountTempo($('#apTempo'), { min: 40, value: apBpm(), onChange: v => { save(BPM_KEY, String(v)); setCellsBpm(v); } });

let progress = { solid: new Set(), done: new Set() };
async function loadProgress() {
  const evs = (await allEvents()).filter(e => e.game === 'approach');
  progress = approachProgress(evs, type.id, quality);
  hooks.showSettings();
}

// "3rd from below · C−7": what's on top of the stage and on the chips.
const what = () => `${type.name} · ${QUALITY_NAME[quality]}`;
// The two notes, by height: the target ringed, the approach a half step off.
const topHTML = () => `<b>${what()}</b><span class="aptop">` +
  (type.dir < 0 ? `<i>½ below</i> → <b>${type.deg}</b>` : `<i>½ above</i> → <b>${type.deg}</b>`) + '</span>';

function render() {
  $('#apTypes').innerHTML = TYPES.map(t => `<button data-ap-type="${t.id}" class="${t.id === type.id ? 'active' : ''}">${t.name}</button>`).join('');
  $('#apQualities').innerHTML = type.qualities.map(q =>
    `<button data-ap-q="${q}" class="${q === quality ? 'active' : ''}">${QUALITY_NAME[q]}</button>`).join('');
  const learn = cellMode() === 'learn';
  $('#apStages').hidden = !learn;
  $('#apExercises').hidden = learn;
  $$('[data-ap-stage]').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.apStage) === stage);
    b.textContent = `×${STAGES[Number(b.dataset.apStage)]}${progress.solid.has(Number(b.dataset.apStage)) ? ' ✓' : ''}`;
  });
  $('#apExercises').innerHTML = PRACTICE_EXERCISES.map(id =>
    `<button data-ap-ex="${id}" class="${id === exercise ? 'active' : ''}">${EXERCISES[id].name}${progress.done.has(id) ? ' ✓' : ''}</button>`).join('');
  $$('[data-ap-back]').forEach(b => b.classList.toggle('active', b.dataset.apBack === backing));
  if (cellsRunning()) return;
  $('#cellShow').innerHTML = topHTML();
  $('#cellTitle').textContent = learn ? `Cycle of 4ths · ×${STAGES[stage]}` : EXERCISES[exercise].name;
  const msg = $('#cellMsg');
  msg.hidden = false;
  msg.innerHTML = (learn
    ? `<b>Learn</b> — on each chord, a half step ${type.dir < 0 ? 'below' : 'above'} on the beat before it, then the <b>${type.deg}</b> on beat 1, held. ` +
      `${STAGES[stage]}× on each chord round the cycle of 4ths; the notes ahead are named.`
    : `<b>Practice</b> — the same, once on each chord, ${EXERCISES[exercise].name.toLowerCase()}. Nothing shown ahead.`) +
    '<br><small>Start goes straight into a one-bar count-in; the first approach is on its beat 4.</small>';
}

const pick = (key, value) => { save(key, String(value)); loadProgress(); };
$('#apTypes').addEventListener('click', e => {
  const b = e.target.closest('[data-ap-type]');
  if (!b) return;
  type = typeOf(b.dataset.apType);
  quality = qualityFor(type, quality);
  save(QUALITY_KEY, quality);
  pick(TYPE_KEY, type.id);
});
$('#apQualities').addEventListener('click', e => {
  const b = e.target.closest('[data-ap-q]');
  if (b) { quality = b.dataset.apQ; pick(QUALITY_KEY, quality); }
});
$('#apStages').addEventListener('click', e => {
  const b = e.target.closest('[data-ap-stage]');
  if (b) { stage = Number(b.dataset.apStage); save(STAGE_KEY, String(stage)); hooks.showSettings(); }
});
$('#apExercises').addEventListener('click', e => {
  const b = e.target.closest('[data-ap-ex]');
  if (b) { exercise = b.dataset.apEx; save(EX_KEY, exercise); hooks.showSettings(); }
});
$$('[data-ap-back]').forEach(b => b.addEventListener('click', () => { backing = b.dataset.apBack; save(BACK_KEY, backing); hooks.showSettings(); }));

// --- Stats: key × (approach, target) for the kind and quality on Play ---
let statEvents = [];
let statSelected = null;
async function showStats() {
  statEvents = (await allEvents()).filter(e => e.game === 'approach' && e.expected);
  drawStats();
}
function drawStats() {
  const rating = approachGrid(statEvents, type.id, quality);
  const heads = [type.dir < 0 ? '½ below' : '½ above', type.deg];
  let h = `<div class="rm-grid" style="grid-template-columns: 28px repeat(2, 1fr)"><div></div>` +
    heads.map(x => `<div class="rm-head">${x}</div>`).join('');
  for (const [rk, label] of [['all', 'All'], ...NOTES.map((nm, k) => [String(k), nm])]) {
    h += `<div class="rm-row${rk === 'all' ? ' all' : ''}">${label}</div>`;
    for (let j = 0; j < 2; j++) {
      const key = `${rk}|${j}`;
      const sq = squareStyle(rating.get(key));
      h += `<div class="rm-cell${sq.cls}${key === statSelected ? ' selected' : ''}" data-cell="${key}"${sq.style}></div>`;
    }
  }
  let cap = 'Practice rounds. Tap a square: now (colour), best day (corner), timing.';
  if (statSelected) {
    const [rk, j] = statSelected.split('|');
    cap = `${rk === 'all' ? 'All chords' : `${NOTES[Number(rk)]}${QUALITY_TEXT[quality]}`} · ${heads[j]} — ${ratingText(rating.get(statSelected))}`;
  }
  $('#apStatTitle').textContent = `Recent rounds · ${what()} · key × note`;
  $('#apGrid').innerHTML = `${h}</div><div class="rm-cap">${cap}</div>`;
}
$('#apGrid').addEventListener('click', e => {
  const c = e.target.closest('[data-cell]');
  const key = c ? c.dataset.cell : null;
  statSelected = key && key !== statSelected ? key : null;
  drawStats();
});

async function start() {
  initAudio();
  await loadTrio().catch(() => {});        // no band if the samples can't load: the click still counts in
  const mode = cellMode();
  startCells({ game: 'approach', line: approachLine(type, quality), top: topHTML(),
               log: { v: APPROACH_V, approach: type.id, quality, target: type.deg, dir: type.dir },
               mode, exercise: mode === 'learn' ? 'cycle4' : exercise, stage,
               bpm: tempo.get(), backing, calib: st.calib, calibOffset: st.calibOffset, latency: st.latency },
             () => { hooks.showRunning(false); loadProgress(); hooks.runSync(); });
}

function onSync(res) {
  if (res.added && !$('#view-ap-stats').hidden) showStats();
}

export const approachUI = {
  render, canStart: () => true, start, onEnter: loadProgress, onSync,
  showLevels() {}, showStats,
  running: cellsRunning, note: cellNote, stop: stopCells,
  paused: cellsPaused, pause: pauseCells, resume: resumeCells, restart: restartCells,
  tempoLive: on => tempo.setEnabled(on),
  reload: () => { readSettings(); tempo.set(apBpm(), false); },
};
