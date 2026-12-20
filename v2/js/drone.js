// Woodshed v2 — the drone (docs/v2.md "Drone"): the backing under an
// exercise, following its cue — the ROOT (two octaves) or the CHORD (bass
// root, then 1 3 5 7 close). On v1's Rhodes (audio.js compChord, read-only
// import): the boss, 2026-12-20, after a synth pad — "all your piano sounds
// are complete shit, we had the Rhodes, I want that back".
//
// A Rhodes fades, so the drone is STRUCK on every bar's 1 and rings the bar
// (strike(), called by the metronome's scheduler with the bar's audio time,
// so it lands with the click); a change of drone mid-bar strikes at once
// (strikeNow). Stopping the metronome stops it (audio.js stopAll).
//
// Pitches: the cue is WRITTEN (what he reads); the drone sounds CONCERT —
// concert = written + the instrument's offset (tenor/soprano B♭: −2; alto
// E♭: −9; C: 0). The instrument is a v2 setting (⚙ Your horn), tenor by
// default: without the horn there's no calibration to tell.

import { compChord, audioTimeAt } from '../../js/audio.js';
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

const ROOT_BASE = 48;                  // the root in octave 3 (concert MIDI 48–59), as v1's Rhodes chords
const VEL = 0.9;

// The concert MIDI notes of a drone: `kind` root | chord, the WRITTEN root
// pitch class, the chord quality (null: no chord known — the root only).
export function droneNotes(kind, writtenPc, quality) {
  const concertPc = (((writtenPc + HORNS[horn()].offset) % 12) + 12) % 12;
  const root = ROOT_BASE + concertPc;
  if (kind === 'root' || !quality) return [root - 12, root];
  return VOICING[quality].slice(0, 5).map(s => root + s);     // bass root, then 1 3 5 7
}

let notes = [];                        // what the next strike plays (tests: current())

export function setDrone(midis) { notes = [...midis]; }
export function stopDrone() { notes = []; }
export const current = () => [...notes];

// Strike the drone at audio time `t`, ringing `dur` seconds (a bar).
export function strike(t, dur) {
  if (notes.length) compChord(notes, t, dur, VEL);
}
// Strike now (a change mid-bar), ringing `dur`.
export function strikeNow(dur) {
  if (notes.length) compChord(notes, audioTimeAt(performance.now() + 30), dur, VEL);
}
