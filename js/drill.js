// Degree drill: a chord symbol and a degree appear (silently), the player
// blows the note on the horn; a right answer sounds the chord and the note.
//
// One mode (boss, 2026-09-30 — its learn mode only differed after a miss,
// and the question is the same test): the first note decides the score.
// A miss doesn't move on (boss, 2026-11-29: "you stay on the stuff until
// the note is right"): the question stays up, the answer isn't shown, and
// the next question comes only once the right note is played. What's learning
// and what's practice is the level: one degree alone, or several MIXED —
// switching between degrees is the harder skill (interleaved practice), so
// a mixed level never asks the same degree twice in a row.
//
// Every question is saved as a raw event (events.js, docs/data.md) once
// the right note is played — after a miss its notes include the hunt — or
// at Stop if it was missed and never put right, so quitting loses nothing.

import { NOTES, DEG_SEMI, degreeLabel, pc, writtenPc, concertPc } from './music.js';
import { chordHTML } from './notation.js';
import { initAudio, playChord, playPing, stopAll } from './audio.js';
import { addEvent, requestPersistence } from './events.js';
import { getSummary, saveWeak, saveStars } from './summary.js';
import { roundStars } from './levels.js';
import { createModel, pickWeighted, FAST_MS, GOOD_MS, SLOW_MS } from './weakspots.js';
import { points, comboMult } from './scoring.js';

// The question appears in silence: sounding the chord first made the boss
// wait for it before answering (2026-09-24). The chord plays briefly as a
// reward with the right answer instead.
const CHORD_SECONDS = 0.9;     // reward chord length
const PAUSE_RIGHT_MS = 1000;   // after a right answer, before the next question (boss: 1 s)
const FLOAT_GAP_PX = 6;        // floating note starts this far above the disc
// v2 adds `exercise`; v3 `mixed` (the level asks more than one degree —
// docs/data.md) and every event is 'practice' (no learn mode).
const SCHEMA_VERSION = 3;

const $ = sel => document.querySelector(sel);
const rand = arr => arr[Math.floor(Math.random() * arr.length)];

// Does an exercise mix degrees? (The one degree across several qualities
// is still "alone": the degree hunted doesn't change.)
export const mixesDegrees = cells => new Set(cells.map(c => c.degree)).size > 1;

// Next question from the exercise's cells ({quality, degree}; any root):
// weighted toward weak spots when a model is given (D3), otherwise uniformly
// random. Never the exact same question twice in a row; in a mixed level,
// never the same degree twice in a row — a random draw could serve 3, 3, 3
// and quietly turn it back into a blocked one. All pitch values WRITTEN.
function pickQuestion(prev, model, cells) {
  const pool = prev && mixesDegrees(cells) ? cells.filter(c => c.degree !== prev.degree) : cells;
  let q;
  do {
    q = model
      ? pickWeighted(model, pool)
      : { ...rand(pool), root: Math.floor(Math.random() * 12) };
  } while (prev && q.root === prev.root && q.quality === prev.quality && q.degree === prev.degree);
  q.target = pc(q.root + DEG_SEMI[q.quality][q.degree]);
  return q;
}

let s = null;          // round state while running, else null
let wakeLock = null;

// Keep the screen on during a round. Battery saver may override it anyway.
async function lockScreen() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not granted */ }
}
function unlockScreen() {
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}

export const isRunning = () => s !== null;

// Median of a list of ms values, or null when empty.
function medianMs(values) {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

// calib: MIDI pitch class of a written C.
// exercise: {id, name, cells} from levels.js — what gets asked.
// length: questions per round, 0 = endless (until Stop).
// pick: 'weak' (weighted toward weak spots, D3) | 'random'.
// onEnd(result | null): result = {total, firstTry, median, score,
// bestStreak} when the round ends or is stopped with at least one answer
// (median: ms from chord to correct note, or null); null if stopped before
// any answer.
export async function startRound(calib, onEnd, { length = 20, pick = 'weak', exercise } = {}) {
  initAudio();            // inside the Start tap, so Chrome allows sound
  requestPersistence();
  lockScreen();
  const round = {
    calib, onEnd, length,
    round: Date.now().toString(36),   // groups this round's events
    exercise,
    index: 0, answered: 0, firstTry: 0, q: null, right: 0, wrong: 0,
    score: 0, streak: 0, bestStreak: 0,   // D5
    times: [],        // ms from chord to correct note, per answered question
    model: null,      // weak-spot model, from the cached summary (A8)
    useWeak: pick === 'weak',   // Random still updates the model, just doesn't pick by it
    accepting: false, timer: null,
  };
  s = round;
  // The cached summary, not the whole history: instant however long it is.
  const { weak } = await getSummary();
  if (s !== round) return;            // stopped while loading
  round.model = createModel(weak);
  showScore();
  ask();
}

// Score and combo, top right of the stage.
function showScore() {
  $('#score').textContent = s.score.toLocaleString('en');
  const mult = comboMult(s.streak);
  $('#combo').textContent = mult > 1 ? `×${mult} · ${s.streak} in a row` : '';
}

function ask() {
  s.q = pickQuestion(s.q, s.useWeak ? s.model : null, s.exercise.cells);
  s.index++;
  const { root, quality, degree } = s.q;
  // The running tally (boss, 2026-09-30), beside the count.
  $('#progress').textContent = `${s.index} / ${s.length || '∞'}${s.answered ? ` · ${s.right} right · ${s.wrong} wrong` : ''}`;
  $('#chord').innerHTML = chordHTML(root, quality);
  const label = degreeLabel(degree);
  $('#degree').textContent = label;
  $('#degree').classList.toggle('long', label.length > 2);   // ♯11 needs a smaller size
  $('#degree').classList.remove('pulse', 'miss');
  $('#feedback').textContent = '';
  $('#feedback').className = '';
  s.shownAt = performance.now();   // for note timings
  s.shownT = Date.now();           // wall clock, stored in the event
  s.notes = [];
  s.missed = false;   // set by a wrong first note; the question stays until put right
  s.accepting = true;
}

// Called with every note-on from the horn (raw MIDI number).
export function drillNote(midi) {
  if (!s || !s.accepting) return;
  const ms = Math.round(performance.now() - s.shownAt);
  s.notes.push([midi, ms]);
  const played = writtenPc(midi, s.calib);
  if (played === s.q.target && s.missed) {
    // Put right after a miss: the chord and the note as a reward, no points
    // and no reaction time (the first note already scored it), then next.
    flash('good');
    burst(false);
    floatNote(NOTES[s.q.target]);
    playChord(concertPc(s.q.root, s.calib), s.q.quality, CHORD_SECONDS);
    playPing(concertPc(s.q.target, s.calib));
    label('got it', `${(ms / 1000).toFixed(2)} s · no points after a miss`, false);
    finish(false, PAUSE_RIGHT_MS);
  } else if (played === s.q.target) {
    // Right first time: brass burst from the disc, and the reaction time (D2).
    s.times.push(ms);
    flash('good');
    burst(false);
    floatNote(NOTES[s.q.target]);
    playChord(concertPc(s.q.root, s.calib), s.q.quality, CHORD_SECONDS);
    playPing(concertPc(s.q.target, s.calib));
    // D5: points for a right answer; the streak grows.
    s.streak++;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
    const gained = points(ms, s.streak);
    s.score += gained;
    showScore();
    label(`${(ms / 1000).toFixed(2)} s`, `${speedLabel(ms)} · +${gained}`, false);
    finish(true, PAUSE_RIGHT_MS);
  } else {
    // Wrong: red shaking burst and the chord shakes, on every wrong note.
    // Neither the wrong note nor the right one is shown — the player finds
    // it on the horn. Only the first miss breaks the combo; the question
    // stays up and keeps listening.
    if (!s.missed) {
      s.missed = true;
      s.streak = 0;
      showScore();
    }
    flash('bad');
    burst(true);
    shake();
    label('try again', 'find the note', true);
  }
}

// --- Feedback effects, game style: a burst that flashes out from the
// degree disc (brass expanding ring when right, red shaking burst when
// wrong), a glow behind the question, and a label under it. ---

// Speed is the skill: under a second is playing, four seconds is theory.
// Tiers agreed with the boss; the weak-spot score uses the same edges
// (full marks under FAST_MS, floor from SLOW_MS).
function speedLabel(ms) {
  if (ms < FAST_MS) return 'blazing';
  if (ms < GOOD_MS) return 'good';
  if (ms < SLOW_MS) return 'to improve';
  return 'slow';
}

function flash(kind) {
  const f = $('#fx');
  f.className = '';
  void f.offsetWidth;   // restart the animation if it's already running
  f.className = kind;
}

// A burst centred on the degree disc — the thing the player answered.
function burst(bad) {
  const drill = $('.drill').getBoundingClientRect();
  const disc = $('#degree').getBoundingClientRect();
  const b = document.createElement('div');
  b.className = bad ? 'burst bad' : 'burst good';
  b.style.left = `${disc.left - drill.left + disc.width / 2}px`;
  b.style.top = `${disc.top - drill.top + disc.height / 2}px`;
  $('.drill').append(b);
  setTimeout(() => b.remove(), 700);
  if (!bad) restart($('#degree'), 'pulse');
}

// The right note drifts gently up out of the disc on a random wobble and
// fades — like floating score numbers in a game. Each gets its own sway
// (amplitude, speed, direction) so no two rise the same way. Kept low and
// soft, and done within the 1 s pause before the next question.
function floatNote(text) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const drill = $('.drill').getBoundingClientRect();
  const disc = $('#degree').getBoundingClientRect();
  const el = document.createElement('div');
  el.className = 'float-note';
  el.textContent = text;
  $('.drill').append(el);
  // Start just above the disc's top edge, not its centre: light text over
  // the brass disc is hard to read, and it looks like part of the disc.
  el.style.left = `${disc.left - drill.left + disc.width / 2}px`;
  el.style.top = `${disc.top - drill.top - el.offsetHeight / 2 - FLOAT_GAP_PX}px`;

  const sway = 4 + Math.random() * 5;           // px either side
  const cycles = 0.35 + Math.random() * 0.35;   // wobbles on the way up (was 0.5–1: slowed ~30 %, boss 2026-09-27)
  const phase = Math.random() * 2 * Math.PI;
  const rise = 45 + Math.random() * 20;         // px
  const drift = (Math.random() - 0.5) * 20;     // slow sideways lean
  const steps = 12;
  const frames = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = drift * t + sway * Math.sin(phase + t * cycles * 2 * Math.PI) - sway * Math.sin(phase);
    const y = -rise * t;
    const tilt = 4 * Math.cos(phase + t * cycles * 2 * Math.PI);
    frames.push({
      transform: `translate(-50%, -50%) translate(${x}px, ${y}px) rotate(${tilt}deg) scale(${t < 0.15 ? 0.6 + t * 2.7 : 1})`,
      opacity: t < 0.1 ? t * 10 : t > 0.6 ? (1 - t) / 0.4 : 1,
    });
  }
  el.animate(frames, { duration: 950, easing: 'cubic-bezier(.25,.6,.4,1)' }).onfinish = () => el.remove();
}

// The line under the question: reaction time + speed, or "try again".
function label(text, sub, bad) {
  const f = $('#feedback');
  f.innerHTML = '<b></b><small></small>';
  f.querySelector('b').textContent = text;
  f.querySelector('small').textContent = sub;
  f.className = '';
  restart(f, bad ? 'fb-bad' : 'fb-good');
}

// Re-trigger a CSS animation class on an element.
function restart(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

function shake() {
  restart($('.question'), 'shake');
}

// ok: right first time (the scored outcome).
function finish(ok, pauseMs) {
  s.accepting = false;
  if (ok) s.firstTry++;

  // Raw, game-agnostic event — format documented in docs/data.md.
  const event = {
    v: SCHEMA_VERSION,
    t: s.shownT,
    round: s.round,
    game: 'degrees',
    mode: 'practice',
    exercise: s.exercise.id,
    mixed: mixesDegrees(s.exercise.cells),   // v3: asked among several degrees (else alone)
    rootWritten: s.q.root,
    quality: s.q.quality,
    degrees: [s.q.degree],
    targetsWritten: [s.q.target],
    calib: s.calib,
    notes: s.notes,
    ok,
  };
  addEvent(event);
  s.answered++;
  // The weak-spot model learns within the round too — its recent score and
  // the session tally (misses this round weigh heavily) — and the cached
  // summary keeps up so the next round starts from here.
  s.model.add(event);
  s.model.live(event);
  if (ok) s.right++; else s.wrong++;
  saveWeak(s.model);

  s.timer = setTimeout(s.length && s.index >= s.length ? endRound : ask, pauseMs);
}

// A round of MIN_ROUND+ answers earns stars for its exercise.
function recordStars() {
  saveStars(s.exercise.id, roundStars(s.answered, s.firstTry, s.times));
}

function endRound() {
  recordStars();
  const result = summary();
  const { onEnd } = s;
  cleanup();
  onEnd(result);
}

// Stop mid-round (or end an endless one). Answered questions are already
// saved; a summary is shown if at least one was answered.
export function stopRound() {
  if (!s) return;
  // A question missed and not yet put right is still an answer (the first
  // note decided it): save it rather than lose the miss.
  if (s.accepting && s.missed) {
    finish(false, 0);
    clearTimeout(s.timer);   // finish queues the next question; Stop wins
  }
  recordStars();
  const result = s.answered ? summary() : null;
  const { onEnd } = s;
  cleanup();
  onEnd(result);
}

function summary() {
  return { total: s.answered, firstTry: s.firstTry, median: medianMs(s.times),
           score: s.score, bestStreak: s.bestStreak };
}

function cleanup() {
  clearTimeout(s.timer);
  stopAll();
  unlockScreen();
  s = null;
}

// Switching away from the tab stops the round, or the pad hangs.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopRound();
});
