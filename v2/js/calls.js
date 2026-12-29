// Woodshed v2 — Visualization (docs/v2.md "Visualization"; boss,
// 2026-12-24): a voice calls a chord on the 1, over a light jazz beat,
// round and round; he sees its degrees in his head. Nothing to answer.
//
// He picks the GAP, the seconds between calls, not a tempo; the beat is
// worked out from it: every gap is half a bar of 4/4 at 120 or whole bars, so
// a call always falls on the 1 (at 1 s, on the 1 and the 3).
//
// The whole loop is rendered on Start, then played as one buffer (boss:
// "pre-generated"): nothing is left to schedule while it runs, so nothing
// can stutter.
//
// The voice: sounds/voice/<quality>-<written root>.mp3, and voice/quick/ the
// same said quickly, for a call every second. One file per chord
// NAME AS HE READS IT (written pitch, spelt as on screen: music.js NOTES).
//
// He works on one DEGREE of the chords at a time (degrees.js). Halfway to
// the next call, his time to see it over, the answer, if he wants it:
//   chord    the chord very soft from the call, that degree high above it at
//            the half. Those sound CONCERT (written + his sax's offset).
//   whisper  the note's name, whispered by another woman a little later,
//            between the 3rd and the 4th of four counts (his call):
//            sounds/voice/note/, WRITTEN, as he fingers it, spelt by the
//            chord (music.js `spell`: the 3 of E is G♯). Not at 1 s:
//            no room between calls.

import { QUALITY_ORDER, DEG_SEMI, concertPc, spellDegree } from './music.js';
import { exerciseKeys } from './celllib.js';
import { loadClip, renderLoop, renderChordNote, loadPiano, playLoop, audioTimeAt, stopAll, swingAt } from './audio.js';

export const GAPS = [1, 2, 4, 8];                // seconds between calls (his choices)
export const DEFAULT_GAP = 4;
export const BEATS = 4;                          // a bar
export const BEAT = 0.5;                         // seconds: 120 bpm
// Her usual call lasts up to 1.6 s: the quick one where the next call, or an
// answer at the half, would come before that.
const quick = (gap, answer) => gap <= (answer ? 2 : 1);
export const canWhisper = gap => gap >= 2;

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
// his to retune by ear). VOICE under 1: the note is the loudest part of a call
// and lands on a beat; at 1 the two clipped.
const VOICE = 0.8, RIDE = 0.07, KICK = 0.06, SNARE = 0.05;
// The chord heard and its degree, struck this hard. The degree rings on under
// the whisper: as loud to the ear, it drowned her (boss). On the piano set to
// what he'd approved on the Rhodes, as an ear weighs it.
const CHORD = 0.085, NOTE = 0.3;
const CHORD_GAP = 0.1;                           // seconds of air before the next chord
const SKIP = 0.3, SLIP_S = 0.006;                // how often the ride's extra note, how far off the grid
// 10 dB under the calls as an ear weighs it (make_voice.py `ear`), half as
// loud: set by plain level it measured lower and sounded as loud (boss).
const WHISPER = 0.42;
const WHISPER_AT = 0.625;                        // of the gap: between the 3rd and the 4th of its four counts
const voiceUrl = ({ key, quality }, fast) => `sounds/voice/${fast ? 'quick/' : ''}${quality}-${key}.mp3`;
const noteUrl = name => `sounds/voice/note/${name.toLowerCase().replace('♯', '-sharp').replace('♭', '-flat')}.mp3`;
const kitUrl = name => `sounds/kit/${name}.ogg`;

// Where a clip's sound begins, seconds: an MP3 decodes with some silence in
// front, how much depends on the browser.
function onset(buf) {
  const d = buf.getChannelData(0), i = d.findIndex(x => Math.abs(x) > 0.012);
  return Math.max(0, i) / buf.sampleRate;
}

// The beat: a light jazz kit, a ride with a little life in it, a muted kick
// on the 1, a soft snare on the 3 (boss: kick and hi-hat alone were "too
// heavy"). The swung "and" and the small slips in time and touch are v1's
// (band.js), dealt afresh each time the loop is rendered.
// → [{name, at (s), gain}]
export function kitHits(beats) {
  const near = (x, by) => x * (1 + (Math.random() * 2 - 1) * by), hits = [];
  const hit = (name, beat, gain) => hits.push({ name, at: beat * BEAT + (Math.random() * 2 - 1) * SLIP_S, gain: near(gain, 0.15) });
  for (let b = 0; b < beats; b++) {
    hit('ride', b, RIDE);
    if (b % 2 && Math.random() < SKIP) hit('ride', b + swingAt(60 / BEAT), RIDE * 0.6);   // now and then, into the 1 or the 3
    if (b % BEATS === 0) hit('kick', b, KICK);
    if (b % BEATS === 2) hit('snare', b, SNARE);
  }
  return hits;
}

// `answer`: { degree, chord, whisper (which of the two), offset (written →
// concert) }, or null: the calls and the beat only.
export async function renderCalls(steps, gap, answer = null) {
  // The beat is a nicety: a browser that can't read its files (older iPads,
  // Ogg) still gets the voice.
  const kit = Object.fromEntries(await Promise.all(['ride', 'kick', 'snare'].map(async n => [n, await loadClip(kitUrl(n)).catch(() => null)])));
  const voices = await Promise.all(steps.map(s => loadClip(voiceUrl(s, quick(gap, answer)))));
  const whispers = !answer?.whisper ? [] : await Promise.all(steps.map(s => loadClip(noteUrl(spellDegree(s.key, s.quality, answer.degree)))));
  if (answer?.chord) await loadPiano();
  const chords = !answer?.chord ? [] : await Promise.all(steps.map(({ key, quality }) => {
    const root = concertPc(key, answer.offset);
    return renderChordNote(root, quality, concertPc(root, DEG_SEMI[quality][answer.degree]), gap - CHORD_GAP, gap / 2, { chord: CHORD, note: NOTE });
  }));
  const hits = [
    ...chords.map((buf, i) => ({ buf, at: i * gap, gain: 1 })),
    ...whispers.map((buf, i) => ({ buf, at: (i + WHISPER_AT) * gap - onset(buf), gain: WHISPER })),
    ...steps.map((_, i) => ({ buf: voices[i], at: i * gap - onset(voices[i]), gain: VOICE })),
    ...kitHits((steps.length * gap) / BEAT).map(h => ({ ...h, buf: kit[h.name] })),
  ];
  return renderLoop(steps.length * gap, hits.filter(h => h.buf));
}

// Run it. `gap()`: the seconds picked, `answer()`: what's heard at the
// half (renderCalls), both read at each play. `show(step)`: the
// chord being called (null while the loop is made); `beat(b)`: beat b of
// the bar heard; `failed()`: the voice couldn't be loaded.
// → { pause, resume (from the chord it was on), retime (a new gap or answer), stop }
const LEAD_MS = 200;
export function startCalls(steps, { gap, answer, show, beat, failed }) {
  let loop = null, timer = null, i = 0, turn = 0;
  async function play() {
    const mine = ++turn, g = gap(), heard = answer(), sig = JSON.stringify([g, heard]);
    clearInterval(timer);
    if (loop?.sig !== sig) { show(null); loop = { sig, buf: renderCalls(steps, g, heard) }; }
    let buf;
    try { buf = await loop.buf; } catch { loop = null; if (mine === turn) failed(); return; }
    if (mine !== turn) return;                   // paused, stopped or changed meanwhile
    const beats = g / BEAT, from = i * g;
    const began = playLoop(buf, audioTimeAt(performance.now() + LEAD_MS), from);
    let last = -1;
    // The screen follows the sound's own clock, so they can't drift apart.
    timer = setInterval(() => {
      const at = audioTimeAt(performance.now()) - began;
      const n = Math.floor((from + at) / BEAT + 1e-6);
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
