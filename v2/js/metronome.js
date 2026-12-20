// Woodshed v2 — the metronome: the old app's click (audio.js, its own bus)
// on a look-ahead scheduler. Beats are kept in page time and each click is
// scheduled at the audio time it will be HEARD then (audioTimeAt), as the
// lane games do, so the beat light and the click agree.
//
// `bpb` beats a bar (4 by default; the Tools metronome picks 2–7), beat 1
// accented. A tempo change takes effect from the next beat not yet
// scheduled (at most LOOKAHEAD_MS away).
//
// onBar(t, barSec, at): each bar's 1 as it's SCHEDULED (~LOOKAHEAD_MS
// ahead) — `t` its audio time, `at` its page time — so the drone can be
// struck with the click and the cue changed when it's heard.

import { initAudio, click, audioTimeAt, stopAll } from '../../js/audio.js';

const LOOKAHEAD_MS = 150;   // schedule clicks this far ahead
const TICK_MS = 25;         // how often the scheduler runs
const LEAD_MS = 120;        // first beat this long after Start (audio warm-up)

// onBeat(i): called when beat i (0 … bpb−1) is heard.
export function createMetronome({ onBeat = () => {}, onBar = () => {} } = {}) {
  let timer = null, next = 0, beat = 0, bpm = 80, bpb = 4;
  const lights = new Set();

  function schedule() {
    const now = performance.now(), horizon = now + LOOKAHEAD_MS;
    // Timers held back (a busy or backgrounded page): pick up from now, not
    // a burst of every missed beat.
    if (next < now - 4 * TICK_MS) next = now + LEAD_MS;
    while (next < horizon) {
      const b = beat % bpb, at = next;
      const t = audioTimeAt(at);
      click(t, b === 0);
      if (b === 0) onBar(t, (60 / bpm) * bpb, at);
      const id = setTimeout(() => { lights.delete(id); onBeat(b); }, Math.max(0, at - performance.now()));
      lights.add(id);
      beat++;
      next += 60000 / bpm;
    }
  }

  return {
    // Must run from a tap (initAudio unlocks audio).
    start(tempo, beats = 4) {
      initAudio();
      bpm = tempo;
      bpb = beats;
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
      stopAll();                // clicks and drone strikes already scheduled ahead
    },
    setBpm(tempo) { bpm = tempo; },
    get barSec() { return (60 / bpm) * bpb; },
    get running() { return timer !== null; },
  };
}
