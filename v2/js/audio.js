// Taken from v1 (public/js/audio.js, as of 2166337) on 2026-12-21: v2's own copy.
// v1 is a museum — v2 copies from it and never imports or edits it
// (CLAUDE.md "V2 is V2"). Change this copy freely; v1's stays as it is.
// The app's sound: a recorded piano, a bass and a kit (samples), a voice
// (calls.js, handsfree.js), and a few synthesised ones: click, chime, slide.
//
// Chords and lines: the piano (boss, 2026-12-29: "make the piano sounds the
// default sound in all the app … get rid of the Rhodes"; v1's synthesised FM
// Rhodes was here till then: git log, or v1's copy). Chord tones only, 1 3 5 7
// close (SOLVED.md: extensions were tried and rejected as muddy; the boss
// said it again), rolled a few ms apart, as no hand strikes four keys at once.
//
// Room: a ConvolverNode on an impulse made in code (stereo noise with a
// decaying envelope, 1.5 s), for the bass and the kit; the piano's recording
// has its own.
//
// Swing is set by tempo (swingAt).
//
// Trio (Cells, C3): samples from FluidR3 Mono GM (MIT, public/sounds/,
// licence alongside) — its "Acoustic Bass" (6 zones, looped sustain) and
// "Jazz" kit (ride, hi-hat foot, kick, snare). The
// levels are the prototype's the boss approved by ear (docs/trio/, clip 8,
// bass −2 dB on his word). The bass bus has the phone-speaker trick: phone
// speakers can't play a bass fundamental, so a parallel drive adds
// harmonics the ear reads as the note and a +7 dB peak at 800 Hz lifts the
// growl (A-weighted, the old orchestral pizz was 4 % of the mix — inaudible).
//
// The metronome click keeps its own bus (SOLVED.md).

import { VOICING } from './music.js';

let ctx = null;
let master = null;     // the chime, the slide
let verb = null;       // the room's convolver, for sends
let clickBus = null;   // metronome clicks: own bus, bypassing everything else
let out = null;        // everything but the click: a little headroom, then a limiter
let bassBus = null, kitBus = null;   // the bass, the kit
let noise = null;      // cached white-noise buffer (clicks)
// Every live source, so stopAll() can silence them. A source leaves the set
// when it ends — kept forever, a long session piled up thousands.
let voices = new Set();
function track(o, g) {
  const v = { o, g };
  voices.add(v);
  o.onended = () => voices.delete(v);
}

// Must be called from a user gesture (tap), or Chrome keeps audio muted.
export function initAudio() {
  if (!ctx) {
    // 'balanced' buffers: with the default ('interactive', the smallest)
    // the phone crackled under the trio — audio-thread underruns, the last
    // suspect after clipping, aliasing and CPU were dealt with (boss,
    // 2026-09-26). Bigger buffers add output latency: ⚙ latency must be
    // measured again after this change.
    ctx = new AudioContext({ latencyHint: 'balanced' });
    buildGraph();
    // Clicks go straight out with their own compressor (SOLVED.md): routed
    // through the master lowpass they were too quiet against the chords.
    clickBus = ctx.createGain();
    clickBus.gain.value = 2.6;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -6; comp.knee.value = 6; comp.ratio.value = 4;
    comp.attack.value = 0.001; comp.release.value = 0.05;
    clickBus.connect(comp);
    comp.connect(ctx.destination);
    noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
}

// The mix every sound goes through, built into `ctx` — the live context,
// or an offline one for a pre-rendered preview (playPreview).
function buildGraph() {
  // The output: 0.85 of headroom, then a hard limiter. Without it the
  // trio's buses (bass with its drive, kit, room) summed straight
  // into the speaker and a loud chord on top clipped — it crackled on
  // the phone (boss, 2026-09-26).
  out = ctx.createGain();
  out.gain.value = 0.85;
  const lim = ctx.createDynamicsCompressor();
  lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20;
  lim.attack.value = 0.005; lim.release.value = 0.12;   // 5 ms: 2 ms bit into note fronts
  out.connect(lim);
  lim.connect(ctx.destination);
  master = ctx.createGain();
  master.gain.value = 0.8;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 5200;
  lp.Q.value = 0.4;
  master.connect(lp);
  lp.connect(out);
  buildRoom();
}

function buildRoom() {
  // 1.5 s, not 2.4: the convolution is the heaviest thing running on the
  // phone (a crackle suspect); still reads as a room.
  const sr = ctx.sampleRate, len = Math.round(sr * 1.5);
  const ir = ctx.createBuffer(2, len, sr);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  verb = ctx.createConvolver();
  verb.buffer = ir;
  const wet = ctx.createGain(); wet.gain.value = 0.32;
  verb.connect(wet); wet.connect(out);
  buildTrio();
}

// The buses of the bass and the kit (as the prototype's mix): bass centre with
// the phone trick and a little room, kit a touch left.
function buildTrio() {
  const bus = (level, sendLevel, pan) => {
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    const g = ctx.createGain(); g.gain.value = level;
    p.connect(g); g.connect(out);
    const snd = ctx.createGain(); snd.gain.value = sendLevel; g.connect(snd); snd.connect(verb);
    return p;
  };
  const bassOut = bus(1.0, 0.08, 0);
  bassBus = ctx.createGain();
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 35;
  const peak = ctx.createBiquadFilter(); peak.type = 'peaking'; peak.frequency.value = 800; peak.Q.value = 0.9; peak.gain.value = 9;   // 7 → 9: "a tad more in the mids" (boss)
  const drive = ctx.createWaveShaper(); const cv = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; cv[i] = Math.tanh(3 * x) / Math.tanh(3); }
  drive.curve = cv;
  drive.oversample = '4x';             // a driven bass aliases without it: fine crackle
  const drv = ctx.createGain(); drv.gain.value = 0.35;
  bassBus.connect(hp); hp.connect(peak); peak.connect(bassOut);
  hp.connect(drive); drive.connect(drv); drv.connect(bassOut);
  kitBus = bus(0.9, 0.15, -0.2);
}

// --- Trio samples: loaded once, on first use (Cells' Start) ---
// Bass zones: root (MIDI), the keys it covers, its sustain loop (frames).
const BASS_ZONES = [
  { root: 28, lo: 0, hi: 28, loop: [76560, 78701] }, { root: 29, lo: 29, hi: 29, loop: [90123, 91133] },
  { root: 36, lo: 30, hi: 36, loop: [51742, 52417] }, { root: 41, lo: 37, hi: 41, loop: [52903, 53409] },
  { root: 46, lo: 42, hi: 46, loop: [43947, 44705] }, { root: 54, lo: 47, hi: 127, loop: [36227, 36704] },
];
const KIT = ['ride', 'hatfoot', 'kick', 'snare'];
let trio = null;           // {bass: [{…zone, buf}], kit: {name: buf}} once loaded
let trioLoading = null;
export function loadTrio() {
  if (trio) return Promise.resolve();
  if (!trioLoading) {
    const get = async url => ctx.decodeAudioData(await (await fetch(url)).arrayBuffer());
    trioLoading = Promise.all([
      Promise.all(BASS_ZONES.map(async z => ({ ...z, buf: await get(`sounds/bass/bass-${z.root}.ogg`) }))),
      Promise.all(KIT.map(async k => [k, await get(`sounds/kit/${k}.ogg`)])),
    ]).then(([bass, kit]) => { trio = { bass, kit: Object.fromEntries(kit) }; })
      .catch(err => { trioLoading = null; throw err; });
  }
  return trioLoading;
}

// A bass note at `t`, held `dur` s (looping its sustain), then released.
export function bassNote(midi, t, dur, vel = 1) {
  if (!ctx || !trio) return;
  const z = trio.bass.find(b => midi >= b.lo && midi <= b.hi);
  const src = ctx.createBufferSource(); src.buffer = z.buf;
  src.playbackRate.value = Math.pow(2, (midi - z.root) / 12);
  src.loop = true; src.loopStart = z.loop[0] / 44100; src.loopEnd = z.loop[1] / 44100;
  const g = ctx.createGain(); src.connect(g); g.connect(bassBus);
  // 0.31: the prototype's 0.35 less 2 dB ("tone the bass down slightly"),
  // then +1 dB ("a tad louder") — boss, 2026-09-26. A 3 ms fade in: some
  // zones don't start at zero, and a cold start clicked; stopped only once
  // the release has faded.
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.31 * vel, t + 0.003);
  g.gain.setTargetAtTime(0, t + dur, 0.06);
  src.start(t); src.stop(t + dur + 0.6); track(src, g);
}

// A kit hit ('ride', 'hatfoot', 'kick', 'snare') at `t`.
export function kitHit(name, t, vel) {
  if (!ctx || !trio) return;
  const src = ctx.createBufferSource(); src.buffer = trio.kit[name];
  const g = ctx.createGain(); g.gain.value = vel; src.connect(g); g.connect(kitBus);
  src.start(t); track(src, g);
}

const rnd = (a, b) => a + Math.random() * (b - a);
const freq = midi => 440 * Math.pow(2, (midi - 69) / 12);

// A cell heard from its card (cells-ui): the chord soft underneath, the line
// over it, one note every `beat` seconds (MIDI numbers, concert).
// PRE-RENDERED: built in an OfflineAudioContext with the same graph, then
// played as one buffer, so nothing can make the phone's audio thread late
// (v1's live FM voices crackled there, 2026-10-01).
let previewId = 0;
export async function playPreview(rootConcertPc, quality, midis, beat) {
  if (!ctx) return;
  const id = ++previewId;
  const seconds = midis.length * beat + 0.4;
  await loadPiano();
  const buf = await prerender(seconds, () => {
    pianoChord(rootConcertPc, quality, 0.02, seconds, UNDER_LINE);
    midis.forEach((m, i) => onPiano(m, 0.05 + i * beat, beat * 0.92, { level: OVER_CHORD }));
  });
  if (id !== previewId) return;       // tapped again meanwhile: the newer one plays
  stopAll();
  playBuffer(buf, ctx.currentTime + 0.01);
}

// Render `seconds` (plus 1.6 s of tail) of whatever `build` schedules from
// time 0 — the voice functions build into the module's ctx/out/master, so
// they're pointed at an OfflineAudioContext with the same graph meanwhile.
async function prerender(seconds, build, channels = 2, rate = ctx.sampleRate) {
  const live = { ctx, out, master, verb, bassBus, kitBus, voices };
  const off = new OfflineAudioContext(channels, Math.ceil((seconds + 1.6) * rate), rate);
  try {
    ctx = off;
    voices = new Set();
    buildGraph();
    build();
  } finally {
    ({ ctx, out, master, verb, bassBus, kitBus, voices } = live);
  }
  return off.startRendering();
}

// Play a rendered buffer from audio time `when`. Already past (the render
// took longer than the time ahead): it starts now, that far in, so it
// stays in time with the clicks. Stopped by stopAll like every voice.
function playBuffer(buf, when) {
  const late = Math.max(0, ctx.currentTime + 0.005 - when);
  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  src.buffer = buf;
  src.connect(g);
  g.connect(ctx.destination);         // already through the mix and its limiter
  src.start(when + late, late);
  track(src, g);
}

// --- A loop rendered whole (calls.js, Visualization).
// Mono at 24 kHz (the voice's own rate): six minutes is 37 MB, not 140.
const LOOP_RATE = 24000;
// A sound file, decoded once (at the loop's rate) and kept; one that failed
// is tried again.
const clips = new Map();                 // url → Promise<AudioBuffer>
export function loadClip(url) {
  if (!clips.has(url)) {
    const clip = fetch(url).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); })
      .then(data => new OfflineAudioContext(1, 1, LOOP_RATE).decodeAudioData(data));
    clip.catch(() => clips.delete(url));
    clips.set(url, clip);
  }
  return clips.get(url);
}
// `seconds` of loop out of `hits` [{buf (from loadClip), at (s), gain}]. What
// starts before 0 or rings past the end is carried round to the other side, so
// the loop has no seam.
// Added up here, not by an OfflineAudioContext: that one drags every sound
// through the whole render, and the longest loop took 12–22 s to build.
export function renderLoop(seconds, hits) {
  const n = Math.round(seconds * LOOP_RATE), out = new AudioBuffer({ length: n, sampleRate: LOOP_RATE }), mix = out.getChannelData(0);
  for (const { buf, at, gain } of hits) {
    const start = Math.round(at * LOOP_RATE), g = gain / buf.numberOfChannels;
    for (let c = 0; c < buf.numberOfChannels; c++) {
      const d = buf.getChannelData(c);
      let k = ((start % n) + n) % n;
      for (let i = 0; i < d.length; i++) { mix[k] += g * d[i]; if (++k === n) k = 0; }
    }
  }
  return out;
}
// One chord of a loop, for renderLoop: held `dur` seconds, and from `at` on a
// note over it, an octave above. Both CONCERT pitch classes; `chord` and
// `note`: how hard. The piano must be in (loadPiano).
export function renderChordNote(rootPc, quality, notePc, dur, at, { chord, note }) {
  return prerender(dur, () => {
    pianoChord(rootPc, quality, 0, dur, { root: chord, over: chord * 0.7, ring: RING });
    onPiano(72 + notePc, at, dur - at, { level: note, ring: RING });
  }, 1, LOOP_RATE);
}
// Loop it from `from` seconds in, heard at audio time `when` (or now, if
// that's gone by). Returns the audio time it does start at.
export function playLoop(buf, when, from) {
  const t = Math.max(when, ctx.currentTime + 0.02);
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buf;
  src.loop = true;
  src.connect(g);
  g.connect(ctx.destination);
  src.start(t, from);
  track(src, g);
  return t;
}

// Listen (main.js): a run's line, one note every `step` seconds (MIDI
// numbers, concert), each held 0.9 of its slot. Rendered once —
// Promise<AudioBuffer> for playLine — and replayed on every loop pass.
export async function renderLine(midis, step) {
  await loadPiano();
  return prerender(midis.length * step + 0.4, () => midis.forEach((m, i) => onPiano(m, i * step, step * 0.9, { level: LINE_LEVEL })));
}
// Play a rendered line with its first note at audio time `when`.
export function playLine(buf, when) {
  if (ctx && buf) playBuffer(buf, when);
}

// --- The piano: every chord and note of the app.
// A recorded grand (sounds/piano/SOURCE.txt; boss, 2026-12-27: a sampled sax
// was a "noisy quack"), a clip every 3 half steps, each played a half step up
// or down at most (two past the top one). Down to a baritone's low B♭ (▶
// Listen), up to a cell's top note. [MIDI note, cents it runs sharp — measured, taken off].
const PIANO = [[36, -9], [39, -8], [42, -6], [45, -2], [48, -4.5], [51, -3], [54, -4.5], [57, 0], [60, -1], [63, 0.5], [66, -2], [69, 2], [72, 4.5], [75, 4.5], [78, 5], [81, 9], [84, 12], [87, 13], [90, 17.5], [93, 19.5]];
const pianoUrl = root => `sounds/piano/${root}.mp3`;
let piano = null;                        // its clips by MIDI note, once they're all in
// Asked for when the app opens (main.js), so it's there at the first Start;
// again by whatever plays it, if that failed. Till then a chord is silent.
export const loadPiano = async () => { piano ??= new Map(await Promise.all(PIANO.map(async ([root]) => [root, await loadClip(pianoUrl(root))]))); };
// The clip nearest a CONCERT MIDI note, and how fast it plays to sound it; null till they're in (piano.js).
const rateOf = midi => { const [root, sharp] = pianoClip(midi); return 2 ** ((midi - root - sharp / 100) / 12); };
export const pianoSample = midi => piano && { buf: piano.get(pianoClip(midi)[0]), rate: rateOf(midi) };
// One note now, CONCERT MIDI, for `dur` s. Straight to the output: no room of ours to colour it.
const PIANO_LEVEL = 1.5;
const pianoClip = midi => PIANO.reduce((a, b) => (Math.abs(b[0] - midi) < Math.abs(a[0] - midi) ? b : a));
export async function playPiano(midi, dur) {
  if (!ctx) return;
  const buf = await loadClip(pianoUrl(pianoClip(midi)[0]));
  stopAll();
  pianoNote(buf, midi, ctx.currentTime + 0.02, dur);
}
// The same as a buffer (handsfree.js).
export async function renderPiano(midi, dur) {
  const buf = await loadClip(pianoUrl(pianoClip(midi)[0]));
  return prerender(dur, () => pianoNote(buf, midi, 0, dur), 1, LOOP_RATE);
}
// `level`: how hard, 1 as recorded; `ring`: its tail lifted, so many times
// louder by RING_S (a piano dies away some 20 dB in 2 s).
const RING_S = 2;
function pianoNote(buf, midi, t, dur, { level = 1, ring = 1, pan = 0 } = {}) {
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buf;
  src.playbackRate.value = rateOf(midi);
  const p = ctx.createStereoPanner(); p.pan.value = pan;
  src.connect(g); g.connect(p); p.connect(out);
  g.gain.setValueAtTime(PIANO_LEVEL * level, t);
  const up = Math.min(dur, RING_S);
  if (ring > 1) g.gain.exponentialRampToValueAtTime(PIANO_LEVEL * level * ring ** (up / RING_S), t + up);
  g.gain.setTargetAtTime(0, t + dur, 0.07);        // the damper
  src.start(t);
  src.stop(t + dur + 0.5);
  track(src, g);
}
// The ear wiped: every octave of one note at once, sliding up or down (a
// Shepard tone, as the study used), from anywhere — it passes over all 12
// notes and rests on none: an octave every 2 or 3 s, however long it lasts.
export function playWipe(dur) {
  if (!ctx) return;
  stopAll();
  wipe(ctx.currentTime + 0.02, dur);
}
function wipe(t, dur) {
  const from = Math.random(), way = Math.random() < 0.5 ? -1 : 1, far = Math.max(1, Math.round(dur / 3)), STEPS = 32;
  // Loudest around 440 Hz, nothing at either end, so none is heard to come or go. Under the piano.
  const level = oct => 0.05 * Math.exp(-((oct - 4) ** 2) / 2.4);
  // Each voice from where it comes in, low or high (octaves above 27.5 Hz: 0
  // to 8), or from where it is at the start, to where it goes out.
  for (let k = 0; k < 8 + far; k++) {
    const start = way > 0 ? k - far + from : k + from;
    const a = Math.max(0, way > 0 ? -start : start - 8), b = Math.min(far, way > 0 ? 8 - start : start);
    if (b - a < 0.05) continue;
    // The curve on a gain of its own (`c`), stopAll's fade on another: cutting
    // short a gain that's in the middle of a curve crashes Chrome's page.
    const o = ctx.createOscillator(), c = ctx.createGain(), g = ctx.createGain(), n = Math.ceil(STEPS * (b - a)), curve = new Float32Array(n + 1);
    for (let i = 0; i <= n; i++) {
      const at = a + (b - a) * i / n, done = at / far * STEPS;                 // in and out with the whole slide
      curve[i] = level(start + way * at) * Math.min(1, done / 3, (STEPS - done) / 5);
    }
    const t0 = t + dur * a / far, len = dur * (b - a) / far;
    o.frequency.setValueAtTime(27.5 * 2 ** (start + way * a), t0);
    o.frequency.exponentialRampToValueAtTime(27.5 * 2 ** (start + way * b), t0 + len);
    c.gain.setValueAtTime(0, t);
    c.gain.setValueCurveAtTime(curve, t0, len);
    o.connect(c);
    c.connect(g);
    g.connect(master);
    o.start(t0);
    o.stop(t0 + len + 0.02);
    track(o, g);
  }
}

// A note of it at audio time `t`, held `dur` s; a chord, 1 3 5 7 close with the
// root in octave 3 (MIDI 48–59), the root struck `root` hard and the others
// `over`. rootConcertPc is a CONCERT pitch class, as below.
const onPiano = (midi, t, dur, how) => { if (piano) pianoNote(piano.get(pianoClip(midi)[0]), midi, t, dur, how); };
function pianoChord(rootConcertPc, quality, t, dur, { root, over, ring = 1 }) {
  VOICING[quality].slice(1, 5).forEach((semi, i) => onPiano(48 + rootConcertPc + semi, t + (i ? rnd(0, 0.012) : 0), dur,
    { level: i ? over * rnd(0.85, 1) : root, ring, pan: [0, -0.35, 0.35, -0.35][i] }));
}
// How hard: a line, one over a chord, that chord, a chord on its own; and how much a
// held one's tail is lifted.
const LINE_LEVEL = 0.8, OVER_CHORD = 1.1, UNDER_LINE = { root: 0.25, over: 0.2, ring: 2 }, ALONE = { root: 0.45, over: 0.42 }, RING = 4;

// The drone's strike (drone.js): MIDI notes, concert, the first `root` hard.
export function strikeKeys(midis, t, dur, { root, over }) {
  if (ctx) midis.forEach((m, i) => onPiano(m, t + (i ? rnd(0, 0.012) : 0), dur, { level: i ? over * rnd(0.85, 1) : root, ring: RING }));
}

// An answer's chord now, cutting the last one.
export function playChord(rootConcertPc, quality, dur) {
  if (!ctx) return;
  stopAll();
  pianoChord(rootConcertPc, quality, ctx.currentTime + 0.02, dur, ALONE);
}

// Hear the degree: the chord on a clear bass (boss, 2026-12-28: "any degree
// will be judged against that"): the sampled bass on the root, G1 to F♯2 as
// the drone's, and the root again on the piano, hard, in the chord's own
// octave (C3 to B3: lower, a phone's speaker loses it); its 3 5 7 softer over
// them. The bass needs loadTrio; without it the piano's root still says where it is.
// `after`: that many s from now, following what's already going.
const BASS_VEL = 1.6, ON_BASS = { root: 0.95, over: 0.36, ring: RING };
export function playChordOnBass(rootConcertPc, quality, dur, after = 0) {
  if (!ctx) return;
  if (!after) stopAll();
  const t = ctx.currentTime + 0.02 + after;
  bassNote(31 + (rootConcertPc + 5) % 12, t, dur, BASS_VEL);      // 31: G1
  pianoChord(rootConcertPc, quality, t, dur, ON_BASS);
}
// The note, over the chord already sounding, `after` s from now. CONCERT
// pitch class; an octave above the chord (C5 to B5). `step`: that many
// semitones from there (the walk home).
const NOTE_LEVEL = 1.6;
export function playNoteOver(concertPitchClass, dur, after = 0, step = 0) {
  if (ctx) onPiano(72 + concertPitchClass + step, ctx.currentTime + 0.02 + after, dur, { level: NOTE_LEVEL, ring: RING });
}

// --- Swing ---
// Where the swung "and" falls, as a fraction of the beat: near 3:1 at
// ballads, 2:1 at medium, flattening toward straight eighths fast (IDEAS.md:
// hard-code 2:1 and it feels leaden slow and frantic fast).
export function swingAt(bpm) {
  if (bpm <= 80) return 0.72;
  if (bpm <= 160) return 0.72 - (bpm - 80) * (0.72 - 0.64) / 80;
  if (bpm >= 280) return 0.54;
  return 0.64 - (bpm - 160) * (0.64 - 0.54) / 120;
}

// The chime when a timer runs out: a sine plus a quiet octave partial, 5 ms
// attack, exponential fade. pitchConcertPc is a CONCERT pitch class.
export function playPing(pitchConcertPc) {
  if (!ctx) return;
  const t = ctx.currentTime + 0.01;
  const f = freq(72 + pitchConcertPc);
  for (const [mult, level] of [[1, 0.16], [2, 0.04]]) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = f * mult;
    o.connect(g);
    g.connect(master);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    o.start(t);
    o.stop(t + 0.75);
    track(o, g);
  }
}

// A wrong answer (Degrees' quiz; v2's own): a short low "brum" — two saws a
// hair apart, beating, through a low-pass, 5 ms in and out within 0.4 s. At
// A2 its overtones still carry on a phone speaker.
export function playBrum() {
  if (!ctx) return;
  stopAll();
  const t = ctx.currentTime + 0.01;
  const low = ctx.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.value = 700;
  const g = ctx.createGain();
  low.connect(g);
  g.connect(master);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.16, t + 0.005);
  g.gain.setTargetAtTime(0, t + 0.22, 0.05);
  for (const f of [110, 116]) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.connect(low);
    o.start(t);
    o.stop(t + 0.5);
    track(o, g);
  }
}

// The audio-clock time (s) at which a sound scheduled now is HEARD at a
// given performance.now() time (ms) — so clicks land on beats measured in
// page time, where the lanes draw them. getOutputTimestamp() pairs the
// audio time leaving the speaker with its page time; `currentTime` alone is
// the next buffer to be rendered, which the phone plays one output latency
// later (100–250 ms with 'balanced' buffers): at 60 bpm clicks fell between
// the notes on the lane (boss, 2026-09-27). Before the context reports a
// timestamp, it falls back to currentTime less the declared output latency.
export function audioTimeAt(perfMs) {
  if (!ctx) return 0;
  const ts = ctx.getOutputTimestamp?.();
  if (ts?.performanceTime > 0) return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
  return ctx.currentTime - (ctx.outputLatency || 0) + (perfMs - performance.now()) / 1000;
}

// Metronome click (B4) at audio time `time`: a white-noise burst through a
// bandpass — noise, not a sine, reads as a tick rather than a beep
// (SOLVED.md). Accents sit higher and louder.
export function click(time, accent = false) {
  if (!ctx) return;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = accent ? 2600 : 1900;
  bp.Q.value = accent ? 6 : 5;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 600;
  const g = ctx.createGain();
  src.connect(bp); bp.connect(hp); hp.connect(g); g.connect(clickBus);
  const peak = accent ? 1.0 : 0.62;
  const dur = accent ? 0.038 : 0.028;
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(peak, time + 0.001);
  g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
  src.start(time);
  src.stop(time + dur + 0.02);
  track(src, g);
}

// Silence everything now. Called on every stop path, or notes hang.
// A fast fade, not a cut: dropping a ringing note to zero in one sample
// is a click — in the degree drill each right answer cut the last chord,
// and fast answers crackled (boss, 2026-09-27; rendered offline, the cut
// jumped 6× more than a clean onset; τ 2.5 ms still 2×, τ 6 ms level with
// one). Hold the level where it is, ~18 ms down, stop once it's gone (8 τ).
const FADE_TAU = 0.006, FADE_STOP = 0.05;
export function stopAll() {
  if (!ctx) return;
  const t = ctx.currentTime;
  for (const { o, g } of voices) {
    try { g.gain.cancelAndHoldAtTime(t); g.gain.setTargetAtTime(0, t, FADE_TAU); } catch { /* already stopped */ }
    try { o.stop(t + FADE_STOP); } catch { /* already stopped */ }
  }
  voices = new Set();
}
