// Woodshed v2 — Absolute pitch, hands-free (docs/v2.md "Hands-free"; boss,
// 2026-12-28): the exercise he's on, to listen to when he can't tap, walking.
// A note, a few seconds to name it in his head, then a woman sings its name,
// at its pitch, in her own octave. Nothing is graded. A new note is first given as the reference.
//
// The whole session is made on Start into ONE sound file and played by an
// <audio> element, not Web Audio: Android lets a media player go on with the
// phone locked or the app behind another, where a page's timers and its audio
// graph are stopped. The lock screen and the headphones' button work it too
// (Media Session).

import { NOTES, pc } from './music.js';
import { pitchDeck, octavesOf } from './pitch.js';
import { loadClip, loadPiano, renderPiano, renderWipe } from './audio.js';

const RATE = 24000;                     // audio.js LOOP_RATE: every clip is decoded at it
// Seconds: the slide that clears the ear, a breath, the note, held; the voice
// this long after the note began; air before the next.
const WIPE_S = 2, BREATH_S = 0.25, HELD_S = 3.5, THINK_S = 4.2, NAME_S = 1.9, AIR_S = 0.6;
export const LOOP_MIN = 15;             // with no length picked: this much, round and round
// Out loud in the street: near full scale (the loudest clips peak at 0.95), the
// note and the voice about alike to the ear (measured).
const NOTE = 1.25, VOICE = 1.1, WIPE = 1.2;
// tools/sing_voice.py's: a note's name (WRITTEN) sung at its CONCERT pitch,
// G3 to F♯4, so a file for each key of sax; and "The reference note is …".
const fileName = note => NOTES[note].toLowerCase().replace('♯', '-sharp').replace('♭', '-flat');
export const sungUrl = (note, offset) => `sounds/voice/sung/${fileName(note)}-${55 + pc(note + offset - 7)}.mp3`;
const refUrl = note => `sounds/voice/sung/ref-${fileName(note)}.mp3`;

// What it plays, from where he is (pitch.js pitchPlan): the practice of that
// step, never a check. `reference`: the note to give first, or null.
export function handsPlan({ note, step, set, extra }) {
  return { step: set.length > 1 ? 'name' : 'one', set, reference: step === 'one' && !extra ? note : null };
}

// The questions that fill `seconds`, round after round:
// [{target (written), sounded (concert MIDI)}].
export function handsQuestions({ step, set }, seconds, past, sax) {
  const list = [], ROUND = 20;
  for (let deck, q = null; list.length * (WIPE_S + BREATH_S + THINK_S + NAME_S + AIR_S) < seconds; ) {
    if (list.length % (step === 'one' ? 24 : ROUND) === 0) deck = pitchDeck({ step, set }, past, { sax });
    list.push(q = deck.next(q));
  }
  return list.map(({ target, sounded }) => ({ target, sounded }));
}

// → {blob, seconds}
export async function makeSession(plan, minutes, past, sax) {
  const questions = handsQuestions(plan, minutes * 60, past, sax);
  await loadPiano();
  const said = new Map(await Promise.all([...new Set(questions.map(q => q.target))].map(async k => [k, await loadClip(sungUrl(k, sax().offset))])));
  const notes = new Map();
  for (const m of new Set(questions.map(q => q.sounded))) notes.set(m, await renderPiano(m, HELD_S));
  const wipes = [];
  for (let i = 0; i < 4; i++) wipes.push(await renderWipe(WIPE_S));
  const parts = [];
  let samples = 0;
  const add = (seconds, hits) => { const x = mix(seconds, hits); samples += x.length; parts.push(x); };
  if (plan.reference !== null) {
    const ref = await loadClip(refUrl(plan.reference)), [, middle] = octavesOf(plan.reference, sax().offset);
    const at = 0.5 + ref.duration + 0.2;
    add(at + HELD_S + 1, [[ref, 0.5, VOICE], [notes.get(middle) || await renderPiano(middle, HELD_S), at, NOTE]]);
  }
  for (const { target, sounded } of questions) {
    const at = WIPE_S + BREATH_S, name = said.get(target);
    add(at + THINK_S + name.duration + AIR_S, [[wipes[Math.floor(Math.random() * wipes.length)], 0, WIPE], [notes.get(sounded), at, NOTE], [name, at + THINK_S, VOICE]]);
  }
  return { blob: new Blob([wavHeader(samples), ...parts], { type: 'audio/wav' }), seconds: samples / RATE };
}
// `seconds` of 16-bit sound out of [[buffer, at (s), gain], …], cut at its end.
function mix(seconds, hits) {
  const n = Math.round(seconds * RATE), sum = new Float32Array(n), out = new Int16Array(n);
  for (const [buf, at, gain] of hits) {
    const d = buf.getChannelData(0), from = Math.round(at * RATE);
    for (let i = 0, end = Math.min(d.length, n - from); i < end; i++) sum[from + i] += gain * d[i];
  }
  for (let i = 0; i < n; i++) out[i] = Math.max(-1, Math.min(1, sum[i])) * 32767;
  return out;
}
function wavHeader(samples) {
  const v = new DataView(new ArrayBuffer(44)), text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + samples * 2, true); text(8, 'WAVEfmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); text(36, 'data'); v.setUint32(40, samples * 2, true);
  return v.buffer;
}

// Play it. Call from the tap on Start: the player is woken there with a blink
// of silence, or a browser may refuse it once the session is made. `make()` →
// makeSession's; `loop`: round and round; `title`: for the lock screen.
// `ready()`: it has begun; `paused()`, `resumed()`: from the lock screen, the
// headphones or a call; `ended()`; `failed()`: a sound couldn't be loaded.
// → {pause, resume, stop}
export function playSession(make, { loop, title, ready, paused, resumed, ended, failed }) {
  const player = new Audio(URL.createObjectURL(new Blob([wavHeader(RATE / 20), new Int16Array(RATE / 20)], { type: 'audio/wav' })));
  let url = null, over = false, wanted = true;
  player.play().catch(() => {});
  const media = navigator.mediaSession, handle = (what, fn) => { try { media?.setActionHandler(what, fn); } catch { /* not one it knows */ } };
  make().then(({ blob }) => {
    if (over) return;
    URL.revokeObjectURL(player.src);
    url = URL.createObjectURL(blob);
    player.src = url;
    player.loop = loop;
    player.onpause = () => { if (!over && !player.ended) paused(); };
    player.onplay = () => { if (!over) resumed(); };
    player.onended = () => { if (!over) ended(); };
    if (media) media.metadata = new MediaMetadata({ title, artist: 'Woodshed', artwork: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] });
    handle('play', () => player.play());
    handle('pause', () => player.pause());
    handle('stop', () => { if (!over) ended(); });
    ready();
    if (wanted) player.play().catch(() => { if (!over) paused(); });
  }).catch(() => { if (!over) failed(); });
  return {
    pause() { wanted = false; if (url) player.pause(); },
    resume() { wanted = true; if (url) player.play().catch(() => paused()); },
    stop() {
      over = true;
      player.pause();
      player.removeAttribute('src');
      if (url) URL.revokeObjectURL(url);
      for (const what of ['play', 'pause', 'stop']) handle(what, null);
      if (media) media.metadata = null;
    },
  };
}
