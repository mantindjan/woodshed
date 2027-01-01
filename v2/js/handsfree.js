// Woodshed v2 — Absolute pitch, hands-free (docs/v2.md "Hands-free"; boss,
// 2026-12-28): the exercise he's on, to listen to when he can't tap, walking.
// His REFERENCE NOTES are the ones he has and the one he's on, maybe just one:
// she gives them first. Then a note, a few seconds to name it in his head, and
// she sings its name at the very pitch it had. For learning only (boss,
// 2026-12-29): nothing but his own notes, against each other. With just one,
// others come too and get a "Nope", or it would be that note every time. Nothing is graded.
//
// The whole session is made on Start into ONE sound file and played by an
// <audio> element, not Web Audio: Android lets a media player go on with the
// phone locked or the app behind another, where a page's timers and its audio
// graph are stopped. The lock screen and the headphones' button work it too
// (Media Session).

import { NOTES } from './music.js';
import { pitchDeck, middleOf, referenceSet } from './pitch.js';
import { loadClip, loadPiano, renderPiano } from './audio.js';

const RATE = 24000;                     // audio.js LOOP_RATE: every clip is decoded at it
// Seconds: a breath, the note, held; the voice this long after the note began;
// air before the next. No slide between them (boss, 2026-12-29): it's for
// learning, one note heard against the last; the slide is the test's.
const BREATH_S = 0.25, HELD_S = 3.5, THINK_S = 4.2, NAME_S = 1.4, AIR_S = 0.6;
export const LOOP_MIN = 15;             // with no length picked: this much, round and round
// Out loud in the street: near full scale (the loudest clips peak at 0.95), the
// note and the voice about alike to the ear (measured).
const NOTE = 1.25, VOICE = 1.1;
// tools/sing_voice.py's: a note's name (WRITTEN) sung at a CONCERT pitch, so
// one for each key of sax; "The reference note is …", "The reference notes
// are"; and three ways of saying "Nope".
const fileName = note => NOTES[note].toLowerCase().replace('♯', '-sharp').replace('♭', '-flat');
export const sungUrl = (note, midi) => `sounds/voice/sung/${fileName(note)}-${midi}.mp3`;
const refUrl = note => `sounds/voice/sung/ref-${fileName(note)}.mp3`, refsUrl = 'sounds/voice/sung/refs.mp3', NOPES = [1, 2, 3].map(n => `sounds/voice/sung/nope-${n}.mp3`);

// What it plays, from where he is (pitch.js pitchPlan): the practice of that
// step, never a check, among all his reference notes.
// `close`: in one octave, as he learns them (pitch.js).
export function handsPlan(plan, close = false) {
  const set = referenceSet(plan);
  return { step: set.length > 1 ? 'name' : 'one', set, close };
}

// The questions that fill `seconds`, round after round:
// [{target (written), sounded (concert MIDI), mine (a reference note)}].
export function handsQuestions({ step, set, close }, seconds, past, sax) {
  const list = [], ROUND = 20;
  for (let deck, q = null; list.length * (BREATH_S + THINK_S + NAME_S + AIR_S) < seconds; ) {
    if (list.length % (step === 'one' ? 24 : ROUND) === 0) deck = pitchDeck({ step, set, close }, past, { sax });
    list.push(q = deck.next(q));
  }
  return list.map(({ target, sounded }) => ({ target, sounded, mine: set.includes(target) }));
}

// → {blob, seconds}
export async function makeSession(plan, minutes, past, sax) {
  const questions = handsQuestions(plan, minutes * 60, past, sax);
  await loadPiano();
  // The intro: each reference note where it sits in the middle of the three
  // octaves. All 12: nothing to tell them from, so none.
  const { set } = plan, intro = set.length === 12 ? [] : set.map(k => [k, middleOf(k, sax().offset)]);
  const sung = new Map(), nopes = questions.every(q => q.mine) ? [] : await Promise.all(NOPES.map(loadClip)), key = (k, midi) => `${k} ${midi}`;
  await Promise.all([...intro, ...questions.filter(q => q.mine).map(q => [q.target, q.sounded])].map(async ([k, midi]) => sung.set(key(k, midi), await loadClip(sungUrl(k, midi)))));
  const notes = new Map();
  for (const m of new Set(questions.map(q => q.sounded))) notes.set(m, await renderPiano(m, HELD_S));
  const parts = [];
  let samples = 0;
  const add = (seconds, hits) => { const x = mix(seconds, hits); samples += x.length; parts.push(x); };
  if (intro.length === 1) {
    const [[k, midi]] = intro, ref = await loadClip(refUrl(k)), at = 0.5 + ref.duration + 0.2;
    add(at + HELD_S + 1, [[ref, 0.5, VOICE], [notes.get(midi) || await renderPiano(midi, HELD_S), at, NOTE]]);
  } else if (intro.length) {
    const refs = await loadClip(refsUrl);
    add(0.5 + refs.duration + 0.4, [[refs, 0.5, VOICE]]);
    for (const [k, midi] of intro) { const name = sung.get(key(k, midi)); add(name.duration + 0.3, [[name, 0, VOICE]]); }
    add(0.8, []);
  }
  for (const { target, sounded, mine } of questions) {
    const at = BREATH_S, name = mine ? sung.get(key(target, sounded)) : nopes[Math.floor(Math.random() * nopes.length)];
    add(at + THINK_S + name.duration + AIR_S, [[notes.get(sounded), at, NOTE], [name, at + THINK_S, VOICE]]);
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
