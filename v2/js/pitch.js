// Woodshed v2 — Absolute pitch (docs/v2.md "Absolute pitch"; boss,
// 2026-12-27): a note sounds, he taps which one it is, by the name it has on
// HIS sax (⚙ Your sax). Twelve exercises, one more note in each. The round
// is the quiz's (quiz.js startQuiz); this file is what it asks.
//
// Built on the training in Wong et al. 2025 (Psychonomic Bulletin & Review),
// the best result found in adults: one note against its close neighbours,
// then the next one below, above, below …; any octave; the ear wiped between
// questions, so the last note can't be used to work out the next.
//
// Pitches: `target` is a WRITTEN pitch class, `sounded` a CONCERT MIDI note.

import { NOTES, pc } from './music.js';
import { deckOf } from './quiz.js';

// G first: the middle of the horn, and on a tenor the study's own first
// note (concert F). Then outwards, a half step at a time, below first.
const ORDER = [7, 6, 8, 5, 9, 4, 10, 3, 11, 2, 0, 1];
export const PITCH_LEVELS = ORDER.map((_, i) => i + 1);
// A level's notes, low to high as they go outwards from G.
export const levelNotes = n => ORDER.slice(0, n).sort((a, b) => fromG(a) - fromG(b));
const fromG = k => (k > 1 ? k : k + 12);

// What he can answer besides a note: none of the level's.
export const OTHER = 'other';
const NEAR = 2;                         // the other notes asked: within this many half steps of the level's

// Three octaves, A2 to A♭5: every note has three places to sound.
const LOW = 45, HIGH = 80;
const placesOf = concertPc => [...Array(HIGH - LOW + 1).keys()].map(i => LOW + i).filter(m => m % 12 === concertPc);
const pick = list => list[Math.floor(Math.random() * list.length)];
// Where a WRITTEN note sounds this time: more than an octave from the last
// one (too far to feel the step between them), else as far as it goes.
export function soundOf(written, offset, last = null) {
  const places = placesOf(pc(written + offset));
  if (last === null) return pick(places);
  const far = places.filter(m => Math.abs(m - last) > 12);
  return far.length ? pick(far) : places.reduce((a, b) => (Math.abs(b - last) > Math.abs(a - last) ? b : a));
}

// The questions of a level: a deck (quiz.js), several cards of each of its
// notes and as many for "another note" — so a guess is right 1 time in n + 1,
// and what comes next can't be told from what came. Unlike Degrees' the same
// note may come twice running, for the same reason. `past`: his logged
// answers, any level, oldest first. `sax()` {id, offset}, `voice()`: his sax
// and the sound picked, read at each question.
const CARDS = 24;
export function pitchDeck(notes, past, { sax, voice }) {
  const others = ORDER.filter(k => !notes.includes(k) && notes.some(n => Math.min(pc(k - n), pc(n - k)) <= NEAR));
  const classes = [...notes, ...(others.length ? [OTHER] : [])].map(id => ({ id }));
  const copies = Math.ceil(CARDS / classes.length);
  const deck = deckOf(classes.flatMap(c => Array(copies).fill(c)), past.filter(a => a.ok !== null).map(a => [a.targetWritten, a.ok]), () => true);
  return {
    next(prev) {
      const card = deck.next(prev?.card), target = card.id === OTHER ? pick(others) : card.id;
      const { id, offset } = sax(), sounded = soundOf(target, offset, prev ? prev.sounded : null);
      return { card, target, sounded, asked: { sounded, sax: id, voice: voice() },
               // One of the level's: that very note. Another: anything that isn't the level's.
               right: played => (card.id === OTHER ? !notes.includes(played) : played === target) };
    },
    judged: (q, ok) => deck.judged(q.card, ok),
  };
}

// The words under the note, once it's told (its name is in the cue).
export function pitchTold({ ok, ms, playedWritten }) {
  if (ok) return `<b>✓</b><small>${(ms / 1000).toFixed(1)} s</small>`;
  return `<small>${ok === null ? 'the answer' : `you said ${playedWritten === OTHER ? 'another note' : NOTES[playedWritten]}`}</small>`;
}
