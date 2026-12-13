// The program (boss, 2026-12-12): the exercises he's working on — the same
// list every day — as a strip of chips over the stage. One tap lands on an
// exercise exactly as it was set up: the game, its level / cell /
// exercise, tempo… without hunting through the panels. Not the mode
// (boss, 2026-12-13: learn / practice / free isn't the exercise): a chip
// lands in whatever mode the player is in.
//
// ＋ saves the game on screen as it's set right now (every game already has
// its own pickers — no second picker to learn); a setup already in the
// program isn't added twice, its chip lights instead. The chip you're on
// has its × right there; ✎ shows × and ‹ on every chip, to drop or move
// them. Log opens the practice log (log.js) over the stage. Nothing is ticked off for him: he judges when
// he can move on (boss: "I wouldn't want you to tick for me").
//
// An item is the game plus the values of that game's setup keys
// (SETUP_KEYS) as stored when it was added; null = the key wasn't set (its
// default). Landing writes them back to storage, has the panel re-read
// them (each panel's `reload`), and shows the game's Play tab. The list
// itself is a setting (`woodshed.program`), carried by sync and the backup.

import { $, load, save, loadJSON, st, rereadShared, GAME_KEY, PICK_KEY } from './app.js';
import { toggleLog } from './log.js';

const PROGRAM_KEY = 'woodshed.program';

// What makes up each game's setup. Preferences that aren't part of an
// exercise (calibration, latency, Random's note count…) stay out, and so
// does the mode — `woodshed.mode`, Rhythm's Free | Pattern (MODE_KEYS in
// migrate.js strips them from items saved before 2026-12-13).
const LANE = [PICK_KEY, 'woodshed.bpm', 'woodshed.tempoAuto', 'woodshed.scalePath'];
export const SETUP_KEYS = {
  degrees: ['woodshed.exercise', 'woodshed.custom', 'woodshed.length', PICK_KEY],
  scales: ['woodshed.scaleExercise', 'woodshed.scaleCustom', ...LANE],
  arpeggios: ['woodshed.arpExercise', 'woodshed.arpCustom', ...LANE],
  cells: ['woodshed.cellSel', 'woodshed.cellEx', 'woodshed.cellStage', 'woodshed.cellBpm', 'woodshed.cellBacking'],
  guides: ['woodshed.guideSel', 'woodshed.guidePath', 'woodshed.guideBpm', 'woodshed.guideBacking', 'woodshed.guideNames'],
  rhythm: ['woodshed.rhythmGrid', 'woodshed.rhythmFeel', 'woodshed.rhythmPattern', 'woodshed.rhythmBass', 'woodshed.rhythmBpm'],
  approach: ['woodshed.apType', 'woodshed.apQuality', 'woodshed.apStage', 'woodshed.apEx', 'woodshed.apBacking', 'woodshed.apBpm'],
  transcribe: ['woodshed.transBars', 'woodshed.transKey', 'woodshed.transNames', 'woodshed.transBpm'],
};
const GAME_SHORT = { degrees: 'Degrees', scales: 'Scales', arpeggios: 'Arps', cells: 'Cells', guides: 'Guides', rhythm: 'Rhythm', transcribe: 'Transcribe', approach: 'Approach' };

let items = loadJSON(PROGRAM_KEY, []);
let editing = false;
let current = -1;             // the chip last landed on (lit until another is tapped)
let ui = {};                  // main.js's panels by game, and how to enter a game
let enter = () => {};

const store = () => save(PROGRAM_KEY, JSON.stringify(items));
const text = sel => ($(sel)?.textContent || '').trim();

// The chip's words: what the game's Play card says, plus the tempo where
// it's part of the exercise.
function labelNow(game) {
  const bpm = k => load(k) && `${load(k)}`;
  const parts = {
    degrees: () => [text('#exerciseLabel'), text('#exerciseDegrees')],
    scales: () => [text('#scaleExLabel'), load('woodshed.tempoAuto') === 'fixed' && bpm('woodshed.bpm')],
    cells: () => [text('#cellCardName'), bpm('woodshed.cellBpm')],
    guides: () => [text('#guideCardName'), bpm('woodshed.guideBpm')],
    rhythm: () => [load('woodshed.rhythmGrid') === '16' ? '16ths' : '8ths',
                   load('woodshed.rhythmFeel') === 'swing' && load('woodshed.rhythmGrid') !== '16' && 'swing', bpm('woodshed.rhythmBpm')],
    approach: () => [text('#apTypes .active'), text('#apQualities .active'), bpm('woodshed.apBpm')],
    transcribe: () => [`${load('woodshed.transBars') || 4} bars`, text('#trKeys .active') && `in ${text('#trKeys .active')}`, bpm('woodshed.transBpm')],
  };
  parts.arpeggios = parts.scales;
  return parts[game]().filter(Boolean).join(' · ');
}

// The game on screen as it's set now → a new item at the end.
function addCurrent() {
  const setup = Object.fromEntries(SETUP_KEYS[st.game].map(k => [k, load(k)]));
  const same = items.findIndex(it => it.game === st.game && JSON.stringify(it.setup) === JSON.stringify(setup));
  if (same >= 0) { current = same; render(); return; }
  items.push({ id: `x${Date.now().toString(36)}`, game: st.game, label: labelNow(st.game), setup });
  current = items.length - 1;
  store();
  render();
}

// Land on item i: its setup back into storage, the panels re-read it,
// the game's Play tab.
function land(i) {
  const it = items[i];
  if (!it || !SETUP_KEYS[it.game]) return;
  for (const k of SETUP_KEYS[it.game]) {
    const v = it.setup[k];
    try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* storage unavailable */ }
  }
  st.game = it.game;
  save(GAME_KEY, st.game);
  rereadShared();
  ui[it.game].reload?.();
  current = i;
  enter(it.game);               // its Play tab: closes the log too
  render();
}

function render() {
  const el = $('#program');
  const chips = items.map((it, i) =>
    `<button data-prog="${i}" class="${i === current ? 'active' : ''}"><b>${i + 1}</b>` +
    `<span>${GAME_SHORT[it.game] || it.game} · ${esc(it.label)}</span>` +
    (editing && i ? `<i data-prog-left="${i}" aria-label="Move left">‹</i>` : '') +
    (editing || i === current ? `<i data-prog-del="${i}" aria-label="Remove">×</i>` : '') +
    '</button>').join('');
  // The chips scroll; ＋ and ✎ stay put at the end.
  el.innerHTML = `<div class="prog-chips">${chips}</div>` +
    `<button id="progAdd" title="Add this exercise, as it's set now">＋${items.length ? '' : ' Add this exercise to my program'}</button>` +
    (items.length ? `<button id="progEdit" class="${editing ? 'active' : ''}" title="Remove or move">${editing ? 'Done' : '✎'}</button>` : '') +
    `<button id="progLog" title="Practice log: where you are on everything">Log</button>`;
  el.querySelector(".prog-chips .active")?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// opts: {ui: panels by game, enter(game): show that game's Play tab}.
export function initProgram(opts) {
  ({ ui, enter } = opts);
  $('#program').addEventListener('click', e => {
    const t = e.target;
    if (t.closest('#progAdd')) { addCurrent(); return; }
    if (t.closest('#progEdit')) { editing = !editing; render(); return; }
    if (t.closest('#progLog')) { toggleLog(); return; }
    const del = t.closest('[data-prog-del]');
    if (del) {
      const i = Number(del.dataset.progDel);
      items.splice(i, 1);
      current = current === i ? -1 : current > i ? current - 1 : current;
      if (!items.length) editing = false;
      store(); render(); return;
    }
    const left = t.closest('[data-prog-left]');
    if (left) {
      const i = Number(left.dataset.progLeft);
      [items[i - 1], items[i]] = [items[i], items[i - 1]];
      current = current === i ? i - 1 : current === i - 1 ? i : current;
      store(); render(); return;
    }
    const chip = t.closest('[data-prog]');
    if (chip && !editing) land(Number(chip.dataset.prog));
  });
  render();
}
