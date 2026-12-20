// Woodshed v2 — the metronome: the old app's click (audio.js, its own bus)
// on a look-ahead scheduler. Beats are kept in page time and each click is
// scheduled at the audio time it will be HEARD then (audioTimeAt), as the
// lane games do, so the beat light and the click agree.
//
// 4/4, beat 1 accented. A tempo change takes effect from the next beat not
// yet scheduled (at most LOOKAHEAD_MS away).

import { initAudio, click, audioTimeAt, stopAll } from '../../js/audio.js';

const LOOKAHEAD_MS = 150;   // schedule clicks this far ahead
const TICK_MS = 25;         // how often the scheduler runs
const LEAD_MS = 120;        // first beat this long after Start (audio warm-up)

// onBeat(i): called when beat i (0–3 in the bar) is heard.
export function createMetronome({ onBeat = () => {} } = {}) {
  let timer = null, next = 0, beat = 0, bpm = 80;
  const lights = new Set();

  function schedule() {
    const horizon = performance.now() + LOOKAHEAD_MS;
    while (next < horizon) {
      const b = beat % 4, at = next;
      click(audioTimeAt(at), b === 0);
      const id = setTimeout(() => { lights.delete(id); onBeat(b); }, Math.max(0, at - performance.now()));
      lights.add(id);
      beat++;
      next += 60000 / bpm;
    }
  }

  return {
    // Must run from a tap (initAudio unlocks audio).
    start(tempo) {
      initAudio();
      bpm = tempo;
      beat = 0;
      next = performance.now() + LEAD_MS;
      schedule();
      timer = setInterval(schedule, TICK_MS);
    },
    stop() {
      clearInterval(timer);
      timer = null;
      for (const id of lights) clearTimeout(id);
      lights.clear();
      stopAll();                // clicks already scheduled ahead
    },
    setBpm(tempo) { bpm = tempo; },
    get running() { return timer !== null; },
  };
}
