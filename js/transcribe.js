// Transcribe (boss, 2026-12-13): "the tempo will count down, I play a line
// with the sax, and it writes it in music notation … to help me read".
// Not a game: nothing judged, nothing logged.
//
// Start: a bar of clicks counting down 4 3 2 1, then the click runs for the
// take (2, 4 or 8 bars) while the line is written as it's played — notes on
// the nearest 8th (staff.js quantize), held to their release (the horn's
// note-off: breath stops or the next note), rests where nothing sounds.
// It ends by itself after the last bar; Stop ends it early (the bar under
// way is filled with rests). The take stays on screen — changing the key
// or the names respells it — until the next Start or the take length changes.
//
// Times: note-ons and -offs are taken `latency` ms earlier than they
// arrived (⚙, latency.js), as everywhere; the clicks are scheduled to be
// HEARD on the beat (audioTimeAt). Pitch: WRITTEN = MIDI − calibOffset
// (the octave matters on a staff, so a middle-C calibration is needed).

import { initAudio, click, audioTimeAt, stopAll } from './audio.js';
import { quantize, pieces, drawStaff, EIGHTHS } from './staff.js';

const BEATS = 4;
const COUNT_IN_LEAD_MS = 300;   // from Start to the first count-in click
const AHEAD_MS = 250;           // clicks queued this far ahead (as rhythm.js)
const GLITCH_MS = 80;           // a note-on this soon after the last is the horn's in-between note or double send:
                                // the later pitch, at the first onset (docs/data.md)

const $ = sel => document.querySelector(sel);

let s = null;                   // the take under way
let take = null;                // the last take, kept to redraw: {notes, bars, eighth, upto}
let raf = 0;
let wakeLock = null;

export const transcribing = () => s !== null;
export const lastTake = () => take;

// opts: {bars, bpm, latency, calibOffset, fifths, names}; onEnd() when the take is over.
export function startTake(opts, onEnd) {
  initAudio();
  navigator.wakeLock?.request('screen').then(l => { wakeLock = l; }).catch(() => {});
  const beat = 60000 / opts.bpm;
  const countStart = performance.now() + COUNT_IN_LEAD_MS;
  s = { ...opts, onEnd, beat, eighth: beat / 2, countStart, t0: countStart + BEATS * beat,
        total: opts.bars * EIGHTHS, nextBeat: 0, notes: [], drawn: '' };
  take = { notes: s.notes, bars: s.bars, eighth: s.eighth, upto: 0 };
  $('#trWrap').scrollTop = 0;
  raf = requestAnimationFrame(frame);
}

// ms after bar 1's downbeat, latency taken off.
const rel = () => performance.now() - s.latency - s.t0;

export function takeNote(midi) {
  if (!s) return;
  const t = rel();
  if (t < -s.eighth / 2 || t >= s.total * s.eighth) return;   // the count-in, or after the take
  const w = midi - s.calibOffset;
  const last = s.notes.at(-1);
  if (last && t - last.on < GLITCH_MS) { last.midi = w; last.off = null; return; }
  s.notes.push({ midi: w, on: t, off: null });
}

// The horn released a note (midi.js reports only the one sounding).
export function takeRelease(midi) {
  if (!s) return;
  const last = s.notes.at(-1);
  if (last && last.off === null && last.midi === midi - s.calibOffset) last.off = rel();
}

function frame() {
  if (!s) return;
  const now = performance.now();
  const beats = BEATS + s.bars * BEATS;
  while (s.nextBeat < beats && s.countStart + s.nextBeat * s.beat < now + AHEAD_MS) {
    const g = s.nextBeat++;
    const tb = s.countStart + g * s.beat;
    if (tb >= now - 20) click(audioTimeAt(tb), g % BEATS === 0);   // a late frame skips, doesn't pile up
  }
  const t = rel();
  if (t >= s.total * s.eighth) { finish(s.total); return; }
  // The count-down: 4 3 2 1 over the count-in.
  const counting = now < s.t0;
  const left = BEATS - Math.floor((now - s.countStart) / s.beat);
  $('#trCount').hidden = !counting || now < s.countStart;
  $('#trCount').textContent = String(Math.max(1, Math.min(BEATS, left)));
  const at = counting ? 0 : t / s.eighth;
  $('#trInfo').textContent = `${s.bpm} bpm · bar ${counting ? 1 : Math.floor(at / EIGHTHS) + 1} of ${s.bars}`;
  // Redraw when the written line can have changed: a new 8th, a note, a release.
  const last = s.notes.at(-1);
  const key = `${Math.floor(at * 4)}:${s.notes.length}:${last?.midi}:${last?.off}`;
  if (key !== s.drawn) {
    s.drawn = key;
    const upto = counting ? 0 : Math.min(s.total, Math.ceil(at));
    take.upto = upto;
    const top = drawStaff($('#trStaff'), { bars: s.bars, fifths: s.fifths, names: s.names,
                                          pieces: pieces(quantize(s.notes, s.eighth, s.total, t), upto), at: counting ? null : at });
    // Keep the line being played in view.
    const wrap = $('#trWrap');
    if (top !== null && (top < wrap.scrollTop || top + 130 > wrap.scrollTop + wrap.clientHeight)) wrap.scrollTop = top;
  }
  raf = requestAnimationFrame(frame);
}

// The take ends: written up to `upto` 8ths, the rest of the take dropped
// (0: stopped in the count-in — no take).
function finish(upto) {
  cancelAnimationFrame(raf);
  stopAll();
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  for (const n of s.notes) if (n.off === null) n.off = upto * s.eighth;   // held past the end: cut there
  take = upto ? { notes: s.notes, bars: Math.ceil(upto / EIGHTHS), eighth: s.eighth, upto } : null;
  const { onEnd } = s;
  s = null;
  $('#trCount').hidden = true;
  $('#trInfo').textContent = '';
  onEnd();
}

// Stop: the bar under way is kept, filled out with rests.
export function stopTake() {
  if (!s) return;
  const t = rel();
  if (t < 0) { finish(0); return; }
  finish(Math.min(s.total, Math.ceil(Math.ceil(t / s.eighth) / EIGHTHS) * EIGHTHS));
}

// Forget the last take (the take length changed: an empty staff of the new length).
export function clearTake() { take = null; }

// Draw the last take (or an empty staff of `bars`) in a key, with or without names.
export function drawTake({ bars, fifths, names }) {
  const tk = take;
  drawStaff($('#trStaff'), tk
    ? { bars: tk.bars, fifths, names, pieces: pieces(quantize(tk.notes, tk.eighth, tk.upto), tk.upto), done: true }
    : { bars, fifths, names });
}
