// The Transcribe panel: Play settings (take length 2 / 4 / 8 bars, the key
// it's written in, note names on or off, tempo) and the staff on the stage.
// Not a game: no levels, no stats, nothing logged. The runner is
// transcribe.js, the notation staff.js; docs/ui.md "Transcribe".

import { $, $$, load, save, st, hooks } from './app.js';
import { mountTempo } from './tempo.js';
import { KEYS } from './staff.js';
import { startTake, stopTake, takeNote, takeRelease, transcribing, lastTake, clearTake, drawTake } from './transcribe.js';

const BARS_KEY = 'woodshed.transBars';     // '2' | '4' | '8'
const KEY_KEY = 'woodshed.transKey';       // the written key's tonic, pitch class '0'–'11'
const NAMES_KEY = 'woodshed.transNames';   // 'on' | 'off'
const BPM_KEY = 'woodshed.transBpm';

let bars, keyPc, names;
// From storage: at startup, and when the program lands on a saved setup.
function readSettings() {
  bars = [2, 4, 8].includes(Number(load(BARS_KEY))) ? Number(load(BARS_KEY)) : 4;
  const k = KEYS.find(x => String(x.pc) === load(KEY_KEY));
  keyPc = k ? k.pc : 0;                     // C until one is picked
  names = load(NAMES_KEY) !== 'off';
}
readSettings();
const key = () => KEYS.find(k => k.pc === keyPc);

const transBpm = () => Math.max(30, Number(load(BPM_KEY)) || 80);
const tempo = mountTempo($('#trTempo'), { min: 30, value: transBpm(), onChange: v => save(BPM_KEY, String(v)) });

$('#trKeys').innerHTML = KEYS.map(k => `<button data-tr-key="${k.pc}">${k.name}</button>`).join('');

function render() {
  $$('[data-tr-bars]').forEach(b => b.classList.toggle('active', Number(b.dataset.trBars) === bars));
  $$('[data-tr-key]').forEach(b => b.classList.toggle('active', Number(b.dataset.trKey) === keyPc));
  $$('[data-tr-names]').forEach(b => b.classList.toggle('active', (b.dataset.trNames === 'on') === names));
  if (transcribing()) return;
  // Only once the stage shows: the canvas takes its width from the page.
  if (!$('#view-transcribe').hidden) drawTake({ bars, fifths: key().fifths, names });
  const tk = lastTake();
  const msg = $('#trMsg');
  msg.hidden = false;
  msg.innerHTML = tk
    ? `<b>${tk.notes.length}</b> note${tk.notes.length === 1 ? '' : 's'} written, in ${key().name}.` +
      '<small>Change the key or the names to see it again · Start for another take.</small>'
    : `Start: a bar of clicks counting down <b>4 3 2 1</b>, then play <b>${bars} bars</b> — your line comes out written.` +
      '<small>Any line, any notes: nothing is judged.</small>';
}

const set = (k, v) => { save(k, String(v)); render(); };
$$('[data-tr-bars]').forEach(b => b.addEventListener('click', () => {
  bars = Number(b.dataset.trBars); clearTake(); set(BARS_KEY, bars);
}));
$('#trKeys').addEventListener('click', e => {
  const b = e.target.closest('[data-tr-key]');
  if (b) { keyPc = Number(b.dataset.trKey); set(KEY_KEY, keyPc); }
});
$$('[data-tr-names]').forEach(b => b.addEventListener('click', () => {
  names = b.dataset.trNames === 'on'; set(NAMES_KEY, names ? 'on' : 'off');
}));
// The canvas follows the stage's width.
window.addEventListener('resize', () => { if (!transcribing() && !$('#view-transcribe').hidden) drawTake({ bars, fifths: key().fifths, names }); });

function start() {
  $('#trMsg').hidden = true;
  startTake({ bars, bpm: tempo.get(), latency: st.latency, calibOffset: st.calibOffset, fifths: key().fifths, names },
            () => { hooks.showRunning(false); hooks.showSettings(); });
}

export const transcribeUI = {
  render, canStart: () => true, start,
  showLevels() {}, showStats() {},
  running: transcribing, note: takeNote, release: takeRelease, stop: stopTake,
  tempoLive: on => tempo.setEnabled(on),
  // The stage was hidden until now: draw it at its width.
  onEnter: () => requestAnimationFrame(render),
  reload: () => { readSettings(); clearTake(); tempo.set(transBpm(), false); },
};
