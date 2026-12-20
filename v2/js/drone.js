// Woodshed v2 — the drone (docs/v2.md "Drone"): a soft held pad under a
// library exercise, following its cue — the ROOT (the key's root, two
// octaves) or the CHORD (root low, then 1 3 5 7 close). None by default.
//
// Its own AudioContext and voices (v2 code stays apart from v1's audio.js,
// whose graph isn't exported). Each change crossfades (~0.3 s) so a new
// chord on the bar doesn't click; stop fades out.
//
// Pitches: the cue is WRITTEN (what he reads); the drone sounds CONCERT —
// concert = written + the instrument's offset (tenor/soprano B♭: −2, alto
// E♭: +3 → 9 below; C: 0). The instrument is a v2 setting (⚙), tenor by
// default: without the horn there's no calibration to tell.

import { VOICING } from '../../js/music.js';

export const HORN_KEY = 'woodshed.v2.horn';
export const HORNS = {
  tenor: { name: 'Tenor (B♭)', offset: -2 },
  alto: { name: 'Alto (E♭)', offset: -9 },
  soprano: { name: 'Soprano (B♭)', offset: -2 },
  c: { name: 'C instrument', offset: 0 },
};
export function horn() {
  try { return HORNS[localStorage.getItem(HORN_KEY)] ? localStorage.getItem(HORN_KEY) : 'tenor'; } catch { return 'tenor'; }
}

const LOW_ROOT = 43;                   // the drone's root sits in G2–F♯3 (concert MIDI 43–54)
const FADE = 0.3;                      // s, crossfade between drones
const LEVEL = 0.07;                    // per voice (a chord drone has 5)

// The concert MIDI notes of a drone: `kind` root | chord, the WRITTEN root
// pitch class, the chord quality (null: no chord known — the root only).
export function droneNotes(kind, writtenPc, quality) {
  const concertPc = (((writtenPc + HORNS[horn()].offset) % 12) + 12) % 12;
  const root = LOW_ROOT + ((concertPc - (LOW_ROOT % 12) + 12) % 12);
  if (kind === 'root' || !quality) return [root - 12, root];
  return VOICING[quality].slice(0, 5).map(s => root + s);     // bass root, then 1 3 5 7
}

let ctx = null, out = null;
let voices = [];                       // [{oscs, gain}]
let notes = [];                        // what sounds now (for tests: current())

const freq = m => 440 * 2 ** ((m - 69) / 12);

function ensure() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new AudioContext({ latencyHint: 'balanced' });
  // Warm and dark: two slightly detuned saws per note through a low-pass.
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  lp.Q.value = 0.3;
  out = ctx.createGain();
  out.gain.value = 1;
  lp.connect(out);
  out.connect(ctx.destination);
  out.lp = lp;
}

function fadeOut(list) {
  const t = ctx.currentTime;
  for (const v of list) {
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setValueAtTime(v.gain.gain.value, t);
    v.gain.gain.linearRampToValueAtTime(0, t + FADE);
    for (const o of v.oscs) o.stop(t + FADE + 0.05);
  }
}

// Sound these notes (concert MIDI), replacing what sounds. Must first run
// from a tap (the Start button) for the browser to allow audio.
export function setDrone(midis) {
  ensure();
  if (JSON.stringify(midis) === JSON.stringify(notes)) return;
  fadeOut(voices);
  const t = ctx.currentTime;
  voices = midis.map(m => {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(LEVEL, t + FADE);
    gain.connect(out.lp);
    const oscs = [-4, 4].map(cents => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = freq(m);
      o.detune.value = cents;
      o.connect(gain);
      o.start(t);
      return o;
    });
    return { oscs, gain };
  });
  notes = [...midis];
}

export function stopDrone() {
  if (!ctx) return;
  fadeOut(voices);
  voices = [];
  notes = [];
}

export const current = () => [...notes];
