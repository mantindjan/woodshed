// Woodshed v2 — the drone (docs/v2.md "Drone"): the backing under an
// exercise, following its cue — the ROOT or the CHORD. v1's sound, read-only
// imports from audio.js, as v1 tuned it by ear (docs/sound.md):
//   the bass   the sampled acoustic bass (bassNote) on the root, around C2 —
//              v1's Root backing; the Rhodes alone was "too light" (boss,
//              2026-12-20: "not enough bass")
//   root       + the Rhodes on the root in the low mids (A2–G♯3) and its
//              octave, struck hard (vel 1.4) — v1's Root backing exactly:
//              the phone speaker loses anything lower
//   chord      + the Rhodes chord as the degree drill voices it: bass root,
//              then 1 3 5 7 close (VOICING's first five), vel 1.15 (the
//              comping bus is quieter than the drill's room)
// The samples load on the first strike (loadTrio — v2 has its own copy
// under v2/sounds/: audio.js fetches them relative to the page).
//
// A Rhodes fades, so the drone is STRUCK on every bar's 1 and rings the bar
// (strike(), called by the metronome's scheduler with the bar's audio time,
// so it lands with the click), released just before the next bar (main.js
// chordGap: 0.25 s, less at fast tempos). A change mid-bar waits for the
// next bar's 1: striking at once rang two chords together (boss,
// 2026-12-20: "overlap or sound for too long"). Stopping the metronome stops it (audio.js stopAll).
//
// Pitches: the cue is WRITTEN (what he reads); the drone sounds CONCERT —
// concert = written + the instrument's offset (tenor/soprano B♭: −2; alto
// E♭: −9; C: 0). The instrument is a v2 setting (⚙ Your sax), tenor by
// default; an electric horn's calibration picks it (horn/horn.js).

import { compChord, bassNote, loadTrio } from './audio.js';
import { VOICING } from './music.js';

export const HORN_KEY = 'woodshed.v2.horn';
// `offset`: written → concert pitch class (the drone sits in its own
// octave); `sounding`: written → concert MIDI, the octave included — what
// the horn really sounds (▶ Listen plays a line there, as v1's Listen did
// through the horn's calibration: tenor a major 9th down).
export const HORNS = {
  tenor: { name: 'Tenor (B♭)', offset: -2, sounding: -14 },
  alto: { name: 'Alto (E♭)', offset: -9, sounding: -9 },
  baritone: { name: 'Baritone (E♭)', offset: -9, sounding: -21 },
  soprano: { name: 'Soprano (B♭)', offset: -2, sounding: -2 },
  c: { name: 'C instrument', offset: 0, sounding: 0 },
};
export function horn() {
  try { return HORNS[localStorage.getItem(HORN_KEY)] ? localStorage.getItem(HORN_KEY) : 'tenor'; } catch { return 'tenor'; }
}

const ROOT_BASE = 48;                  // the chord's root in octave 3 (concert MIDI 48–59), as v1's Rhodes chords
const BASS_LO = 31;                    // the bass root in G1–F♯2, around v1's C2
const lowMid = m => { while (m < 45) m += 12; while (m > 56) m -= 12; return m; };   // band.js's A2–G♯3

// What a drone plays, concert MIDI: `kind` root | chord, the WRITTEN root
// pitch class, the chord quality (null: no chord known — the root only).
// { bass: the bass sample's note, keys: the Rhodes notes, vel: theirs }
export function droneNotes(kind, writtenPc, quality) {
  const concertPc = (((writtenPc + HORNS[horn()].offset) % 12) + 12) % 12;
  const bass = BASS_LO + ((concertPc - BASS_LO) % 12 + 12) % 12;
  if (kind === 'root' || !quality) { const r = lowMid(bass); return { bass, keys: [r, r + 12], vel: 1.4 }; }
  return { bass, keys: VOICING[quality].slice(0, 5).map(s => ROOT_BASE + concertPc + s), vel: 1.15 };
}

let drone = null;                      // what the next strike plays (tests: current())

export function setDrone(d) { drone = d; }
export function stopDrone() { drone = null; }
export const current = () => drone && { ...drone, keys: [...drone.keys] };

// Strike the drone at audio time `t`, ringing `dur` seconds (a bar). The
// first strike starts the samples loading: that bar has no bass yet.
export function strike(t, dur) {
  if (!drone) return;
  loadTrio().catch(() => {});          // a failed load (offline, first visit) leaves the Rhodes alone
  bassNote(drone.bass, t, dur, 1);
  compChord(drone.keys, t, dur, drone.vel);
}
