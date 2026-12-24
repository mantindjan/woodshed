// Woodshed v2 — Visualization (docs/v2.md "Visualization"; boss,
// 2026-12-24): a voice calls a chord on the 1, over a plain two-sound beat,
// round and round; he sees its degrees in his head. Nothing to answer.
//
// He picks the GAP, the seconds between calls, not a tempo; the beat is
// worked out from it (beatOf), so a call always falls on the 1 of a bar.
//
// The whole loop is rendered on Start, then played as one buffer (boss:
// "pre-generated"): nothing is left to schedule while it runs, so nothing
// can stutter.
//
// The voice: sounds/voice/<quality>-<written root>.mp3, one file per chord
// NAME AS HE READS IT (written pitch, spelt as on screen: music.js NOTES).
// No chord is heard, so his sax's transposition doesn't matter here.

import { QUALITY_ORDER } from './music.js';
import { exerciseKeys } from './celllib.js';
import { loadClip, renderLoop, playLoop, audioTimeAt, stopAll } from './audio.js';

export const GAPS = [2, 4, 8, 10, 12];           // seconds between calls (his choices)
export const DEFAULT_GAP = 4;
export const BEATS = 4;                          // a bar
const SLOWEST = 80;                              // bpm: under this the beat stops pulling

// The beat under a gap: the fewest bars of 4/4 (1, 2 or 4) that fill it at
// SLOWEST or faster. 2 s: a bar at 120; 4 and 8 s: 2 and 4 bars at 120;
// 10 s: 4 bars at 96; 12 s: 4 bars at 80.
export function beatOf(gap) {
  const bpm = bars => (bars * BEATS * 60) / gap;
  const bars = [1, 2, 4].find(n => bpm(n) >= SLOWEST) || 4;
  return { bars, bpm: bpm(bars), beats: bars * BEATS };
}

// One loop's chords, [{key, quality}]. One quality: once along the key path.
// All four mixed: four times, each key with a different quality each time
// (dealt at random), so all 48 come once. Random keys: four fresh shuffles,
// or the same 12 would come round in the same order.
export function callSteps(qualities, path) {
  const mixed = qualities.length > 1, rounds = mixed || path === 'random' ? QUALITY_ORDER.length : 1;
  const deal = Array.from({ length: 12 }, () => shuffled(qualities));
  let steps;
  do {
    steps = [];
    for (let r = 0; r < rounds; r++) {
      for (const key of exerciseKeys(path, steps.at(-1)?.key)) steps.push({ key, quality: deal[key][r % qualities.length] });
    }
  } while (steps[0].key === steps.at(-1).key);   // a loop: its end meets its start
  return steps;
}
function shuffled(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// The levels: the voice in front, the beat well under it (set by measuring;
// his to retune by ear).
const VOICE = 1, KICK = 0.16, HAT = 0.12;
const voiceUrl = ({ key, quality }) => `sounds/voice/${quality}-${key}.mp3`;
const kitUrl = name => `sounds/kit/${name}.ogg`;

// Where a clip's sound begins, seconds: an MP3 decodes with some silence in
// front, how much depends on the browser.
function onset(buf) {
  const d = buf.getChannelData(0), i = d.findIndex(x => Math.abs(x) > 0.012);
  return Math.max(0, i) / buf.sampleRate;
}

// The kick, overdriven: a phone speaker can't play its fundamental, the
// overtones it can (the bass bus's trick, audio.js).
function driven(buf) {
  const out = new AudioBuffer({ length: buf.length, sampleRate: buf.sampleRate });
  out.copyToChannel(buf.getChannelData(0).map(x => Math.tanh(4 * x)), 0);
  return out;
}

export async function renderCalls(steps, gap) {
  const { beats } = beatOf(gap), beat = gap / beats;
  // The beat is a nicety: a browser that can't read its files (older iPads,
  // Ogg) still gets the voice.
  const [kick, hat] = await Promise.all(['kick', 'hatfoot'].map(n => loadClip(kitUrl(n)).catch(() => null)))
    .then(([k, h]) => [k && driven(k), h]);
  const voices = await Promise.all(steps.map(s => loadClip(voiceUrl(s))));
  const hits = steps.flatMap((_, i) => [
    { buf: voices[i], at: i * gap - onset(voices[i]), gain: VOICE },
    ...Array.from({ length: beats }, (_, b) => ({ buf: b % 2 ? hat : kick, at: i * gap + b * beat, gain: b % 2 ? HAT : KICK })),
  ]);
  return renderLoop(steps.length * gap, hits.filter(h => h.buf));
}

// Run it. `gap()`: the seconds picked, read at each play. `show(step)`: the
// chord being called (null while the loop is made); `beat(b)`: beat b of
// the bar heard; `failed()`: the voice couldn't be loaded.
// → { pause, resume (from the chord it was on), retime (a new gap), stop }
const LEAD_MS = 200;
export function startCalls(steps, { gap, show, beat, failed }) {
  let loop = null, timer = null, i = 0, turn = 0;
  async function play() {
    const mine = ++turn, g = gap();
    clearInterval(timer);
    if (loop?.gap !== g) { show(null); loop = { gap: g, buf: renderCalls(steps, g) }; }
    let buf;
    try { buf = await loop.buf; } catch { loop = null; if (mine === turn) failed(); return; }
    if (mine !== turn) return;                   // paused, stopped or changed meanwhile
    const { beats } = beatOf(g), from = i * g;
    const began = playLoop(buf, audioTimeAt(performance.now() + LEAD_MS), from);
    let last = -1;
    // The screen follows the sound's own clock, so they can't drift apart.
    timer = setInterval(() => {
      const at = audioTimeAt(performance.now()) - began;
      const n = Math.floor(((from + at) * beats) / g + 1e-6);
      if (at < 0 || n === last) return;
      last = n;
      const now = Math.floor(n / beats) % steps.length;
      beat(n % BEATS);
      if (now !== i || n % beats === 0) { i = now; show(steps[i]); }
    }, 30);
  }
  function pause() { turn++; clearInterval(timer); stopAll(); }
  play();
  return { pause, resume: play, stop: pause, retime() { pause(); play(); } };
}
