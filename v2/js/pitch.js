// Woodshed v2 — Absolute pitch (docs/v2.md "Absolute pitch"; boss,
// 2026-12-27): a note sounds, he taps which one it is, by the name it has on
// HIS sax (⚙ Your sax). ONE exercise, one Start (boss, 2026-12-28: "I have to
// remember which note I want to learn … feels a bit complicated"): the app
// knows which note he's on and what comes next. The round is the quiz's
// (quiz.js startQuiz); this file is the plan, and what each round asks.
//
// LEARNING AND TESTING ARE SPLIT (boss, 2026-12-29), as in the studies: he
// learns with the answer told each time and nothing between two notes, so he
// can compare them; then he's tested, nothing told, the ear cleared.
//
// Learning is `one` (alone: "G or not G?", the others far away first,
// then closing in), then `name` (mixed with the notes he has; not for the
// first; only those). `test` is every note he has and some from just outside
// them, right and wrong told only at the end, a slide to clear the ear before each, a short clock. The app advises the next of these; he can pick any.
//
// NOTHING MAKES HIM WAIT (boss, 2026-12-28: a cold check another day before
// the next note was "too cumbersome … I have to wait like an idiot"): he has a
// note when HE says so ("Got G · next: F♯", any time). The test first thing on
// another day only shows what stuck: a note that holds then is `proven`.
//
// Built on Wong et al. 2025 (Psychonomic Bulletin & Review), the best result
// found in adults: one note, then the next one below, above, below …; the
// close neighbours asked too (here in the test only); any octave (here, learning starts in ONE, the
// middle: `close`, his switch; docs/v2.md "One octave first"); each set learnt with the answers
// told, then passed again with nothing told after a slide that clears the ear
// (once, 15 to 20 s; a short one before each question is ours). The wide start of `one` is not
// theirs: it's how teachers start (Burge, AP Super), untested either way.
//
// Pitches: `target` is a WRITTEN pitch class, `sounded` a CONCERT MIDI note.

import { NOTES, pc } from './music.js';
import { deckOf } from './quiz.js';

export const PITCH_ID = 'pitch', HANDS_ID = 'pitch:hands', SING_ID = 'pitch:sing';
// The two beside it: the notes are heard there too, nothing is graded.
const isBeside = e => e.item === HANDS_ID || e.item === SING_ID;
// Its ids while it was twelve exercises (2026-12-27 → 28): read as the one.
export const isOldPitchId = id => /^pitch:\d+$/.test(id);

// G first: the middle of the horn, and on a tenor the study's own first
// note (concert F). Then outwards, a half step at a time, below first.
export const ORDER = [7, 6, 8, 5, 9, 4, 10, 3, 11, 2, 0, 1];
const fromG = k => (k > 1 ? k : k + 12);
const lowToHigh = notes => [...notes].sort((a, b) => fromG(a) - fromG(b));

// What he can answer besides a note: none of the round's.
export const OTHER = 'other';

// --- The plan, worked out from the journal alone (nothing else is kept, so
// it's the same on every device). `events`: this exercise's, newest first:
//   a run's     pitch: {note, step, set, cold (a test first thing that day)}
//   a verdict's pitch: {note, step: 'got'}, `result` pass, or not (taken back)
// A hands-free session (handsfree.js) or a sung one (sing.js) counts as notes heard, nothing else.
// `picked`: a note he tapped; `doing`: the step he chose over the advice.
// (A learning run's `pitch` has `octaves` too, 1 or 3: what was played.)
// → {got, proven (12 booleans each), note (null: all 12 got), steps, did (a
//    Set: those once solid), advised, step, set, due (a test now would be
//    first thing), testAt (when the next could be)}

// First thing: another day (from 4 in the morning: a late night is still the
// day before), and this long since the last note heard here.
const REST_MS = 5 * 36e5, DAWN = 4;
const restedAt = heardAt => { const d = new Date(heardAt); return Math.max(d.setHours(d.getHours() < DAWN ? DAWN : 24 + DAWN, 0, 0, 0), heardAt + REST_MS); };
// A round worth something, whether or not he played it to the end.
const ENOUGH = 12, SOLID = 0.9;
const solid = answers => answers.length >= ENOUGH && answers.filter(a => a.ok).length >= SOLID * answers.length;
// How each note went in a test: {k: {n (asked), right, held, slipped}}. Held: 8
// in 10 of them named, and 8 in 10 of the times he said it, it was.
export function perNote(answers, set) {
  return Object.fromEntries(set.map(k => {
    const asked = answers.filter(a => a.targetWritten === k), right = asked.filter(a => a.ok).length, said = answers.filter(a => a.playedWritten === k).length;
    return [k, { n: asked.length, right, held: asked.length >= 3 && right >= 0.8 * asked.length && right >= 0.8 * said, slipped: asked.length >= 3 && (right < 0.6 * asked.length || right < 0.6 * said) }];
  }));
}
export function pitchPlan(events, { now = Date.now(), picked = null, doing = null } = {}) {
  const got = Array(12).fill(false), proven = Array(12).fill(false), dids = Array.from({ length: 12 }, () => new Set());
  let heardAt = 0, last = null;
  for (const e of [...events].reverse()) {
    if (e.answers?.length || isBeside(e)) heardAt = e.t;
    const p = e.pitch;
    if (!p || isBeside(e)) continue;
    if (e.result) {
      if (p.step !== 'got') continue;
      got[p.note] = e.result === 'pass';
      if (!got[p.note]) proven[p.note] = false;
      last = got[p.note] ? null : p.note;
      continue;
    }
    if (p.note !== null) last = p.note;
    if (!e.answers) continue;
    if (p.note !== null && solid(e.answers)) dids[p.note].add(p.step);
    if (p.step === 'test') for (const [k, r] of Object.entries(perNote(e.answers, p.set))) { if (r.held && p.cold) proven[k] = true; if (r.slipped) proven[k] = false; }
  }
  const note = picked ?? (last !== null && !got[last] ? last : null) ?? ORDER.find(k => !got[k]) ?? null;
  const all = lowToHigh(ORDER.filter(k => got[k] || k === note)), did = note === null ? new Set() : dids[note];
  const steps = [...(note === null ? [] : ['one']), ...(all.length > 1 ? ['name'] : []), 'test'];
  const testAt = heardAt ? restedAt(heardAt) : null, due = testAt !== null && now >= testAt && (got.some(Boolean) || did.has('one'));
  const advised = due && picked === null ? 'test' : got[picked] ? 'one' : steps.find(s => !did.has(s) && !(note === null && s === 'test')) ?? steps[steps.length - 2];
  const step = steps.includes(doing) ? doing : advised;
  return { got, proven, note, steps, did, advised, step, set: step === 'one' ? [note] : all, due, testAt };
}
// The notes he has and the one he's on, low to high: his reference notes, hands-free.
export const referenceSet = ({ got, note }) => lowToHigh(ORDER.filter(k => got[k] || k === note));
export const count = marks => marks.filter(Boolean).length;
export const nextNote = ({ got, note }) => ORDER.find(k => k !== note && !got[k]) ?? null;
// Nothing told till the end.
export const isBlind = step => step === 'test';

// --- A round: how many questions.
export const questionsIn = ({ step, set }) => (step === 'one' ? STAGES.length * STAGE : set.length <= 6 ? 20 : 30);
// Seconds to answer in a test. The study's 1.2 to 2 s was by keyboard, for one
// note to 12; a thumb takes longer: at 2.5, moving it "takes almost half the
// time you have to recognize the note" (boss, 2026-12-30; his answers ran to 2.4).
export const BLIND_SECS = 3;

// A tenor's range and an alto's together (boss, 2026-12-28), low B♭ to high F♯
// on each: A♭2 to A5. Every note has three places to sound, two of them four.
const LOW = 44, HIGH = 81;
const placesOf = concertPc => [...Array(HIGH - LOW + 1).keys()].map(i => LOW + i).filter(m => m % 12 === concertPc);
const pick = list => list[Math.floor(Math.random() * list.length)];
const shuffled = list => list.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
// Where a WRITTEN note sounds this time: in a test (`last` given) more than an
// octave from the last one (too far to feel the step between them), else as
// far as it goes.
export function soundOf(written, offset, last = null) {
  const places = placesOf(pc(written + offset));
  if (last === null) return pick(places);
  const far = places.filter(m => Math.abs(m - last) > 12);
  return far.length ? pick(far) : places.reduce((a, b) => (Math.abs(b - last) > Math.abs(a - last) ? b : a));
}
// Everywhere a note sounds, low to high: a new one introduced.
export const octavesOf = (written, offset) => placesOf(pc(written + offset));

// Its place in the middle octave, the twelve notes around his G (the order
// they come in, below and above it), G between middle C and the B over it: on a tenor exactly those.
export function middleOf(written, offset) {
  const g = 60 + pc(7 + offset), d = pc(written - 7);
  return g + (d > 6 ? d - 12 : d);
}
// Another note as near as it gets to that place, so that far is far and a half step one.
function beside(target, home, note) {
  const d = pc(target - note);
  return d === 6 ? home + (home + 6 > HIGH || Math.random() < 0.5 ? -6 : 6) : home + (d > 6 ? d - 12 : d);
}

const apart = (a, b) => Math.min(pc(a - b), pc(b - a));   // half steps, 0 to 6
const NEAR = 2;                         // the notes from outside the set, in a test: this close to one of its own
// `one`: how far the other notes are, stage by stage; half of each stage is
// the note itself.
const STAGES = [[5, 6], [3, 4], [2], [1]], STAGE = 6;

// The questions of a round. What comes next can't be told from what came: unlike Degrees' the same note
// may come twice running. `past`: his logged answers, oldest first (they
// weigh in `name` only: a check asks every note as often). `sax()` {id,
// offset}: his sax, read at each question.
// Notes that aren't the set's come too in a test, to be told from them, and
// in `one`, its own way; not in `name`: he learns his notes against
// each other (boss, 2026-12-29).
// `close`: learning in one octave, the middle one. A test is always in all three.
export function pitchDeck({ step, set, close = false }, past, { sax }) {
  const others = !isBlind(step) ? [] : ORDER.filter(k => !set.includes(k) && set.some(n => apart(n, k) <= NEAR));
  const classes = [...set, ...(others.length ? [OTHER] : [])];
  const count = questionsIn({ step, set });
  let cards;                                        // [{id, target}]: next(), the card dealt; judged(), told how it went
  if (step === 'one') {
    const queue = STAGES.flatMap(far => shuffled(Array.from({ length: STAGE }, (_, i) => (i % 2 ? set[0] : pick(ORDER.filter(k => far.includes(apart(k, set[0]))))))))
      .map(target => ({ id: target === set[0] ? target : OTHER, target }));
    cards = { next: () => queue.shift(), judged() {} };
  } else if (isBlind(step)) {
    const each = Math.floor(count / classes.length);
    const queue = shuffled([...classes.flatMap(id => Array(each).fill(id)), ...shuffled(classes).slice(0, count - each * classes.length)]).map(id => ({ id }));
    cards = { next: () => queue.shift(), judged() {} };
  } else {
    const copies = Math.ceil(count / classes.length);
    cards = deckOf(classes.flatMap(id => Array(copies).fill({ id })), past.filter(a => a.ok !== null).map(a => [a.targetWritten, a.ok]), () => true);
  }
  return {
    next(prev) {
      const card = cards.next(prev?.card), target = card.target ?? (card.id === OTHER ? pick(others) : card.id);
      const { id, offset } = sax(), sounded = !close || isBlind(step) ? soundOf(target, offset, prev && isBlind(step) ? prev.sounded : null)
        : step === 'one' ? beside(target, middleOf(set[0], offset), set[0]) : middleOf(target, offset);
      return { card, target, sounded, asked: { sounded, sax: id, voice: 'piano' },
               // One of the set's: that very note. Another: anything that isn't the set's.
               right: played => (card.id === OTHER ? !set.includes(played) : played === target) };
    },
    judged: (q, ok) => cards.judged(q.card, ok),
  };
}

// --- The words.
const list = set => (set.length === 12 ? 'all 12' : set.map(k => NOTES[k]).join(' '));
export const STEP_NAME = { one: 'alone', name: 'mixed', test: 'test', got: 'got' };      // the journal's
// The buttons that choose what Start does.
export const doName = (step, { note }) => (step === 'one' ? `${NOTES[note]} alone` : step === 'name' ? 'Mixed' : 'Test');
const clock = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
// When the next first-thing test is: "now", "tomorrow", "today from 06:30".
// (Tomorrow it's by five in the morning: just tomorrow.)
export function testWhen({ due, testAt }, now = Date.now()) {
  if (due || testAt === null) return due ? 'now' : 'the day after your first round';
  const d = new Date(Math.max(testAt, now)), day = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 864e5);
  return day ? 'tomorrow' : `today from ${clock(d)}`;
}
const testLine = (plan, now) => (plan.due ? 'Daily test: now, before you hear a note' : `Daily test: ${testWhen(plan, now)}, first thing`);
// Before Start: {head: what it will do, text, when: the next test}.
export function planWords(plan, now = Date.now()) {
  const { note, step, set } = plan, n = NOTES[note];
  const when = testLine(plan, now);
  if (step === 'one') return { head: `Learn: ${n} or not ${n}?`, text: 'The others start far, then close in.', when };
  if (step === 'name') return { head: `Learn: ${list(set)}`, text: 'Name each one.', when };
  return { head: `Test: ${list(set)}`, text: `${questionsIn(plan)} notes, 2 minutes${set.length < 12 ? ', some not yours' : ''}. Your ear is cleared before each. Right or wrong only at the end.`, when };
}
// After one: what it says about him.
export function roundWords({ step, set, cold, octaves }, answers) {
  if (step !== 'test') return solid(answers) ? (octaves === 1 ? 'Solid in one octave. Try all 3, or test it.' : 'Solid. Now test it: that\'s what counts.') : answers.length < ENOUGH ? `${ENOUGH} answers or more to count.` : '9 in 10 is solid.';
  if (answers.length < ENOUGH) return `Too short to say: ${ENOUGH} notes or more.`;
  const r = perNote(answers, set), slipped = set.filter(k => r[k].slipped), held = set.filter(k => r[k].held);
  return `${set.length > 1 ? `${set.map(k => `${NOTES[k]} ${r[k].right}/${r[k].n}`).join(' · ')}<br>` : ''}` +
    (slipped.length ? `${list(slipped)} slipped: tap it to practise.` : cold && held.length ? `First thing today: ${list(held)} proven.` : held.length === set.length ? 'All held.' : 'Not bad, not solid.');
}
// The map in Stats: the note he's on, step by step, what's now and when the
// next test is, and the 12 notes in the order they come. `last`: his last round.
export function whereHTML(plan, last = null, now = Date.now()) {
  const { note, got, proven, steps, did, advised, set } = plan, n = NOTES[note], after = nextNote(plan);
  const road = `<div class="road">${ORDER.map(k => `<div class="${proven[k] ? 'own' : got[k] ? 'cold' : ''}${k === note ? ' at' : ''}"><b>${NOTES[k]}</b><i>${proven[k] ? 'proven' : got[k] ? 'got' : k === note ? 'now' : '·'}</i></div>`).join('')}</div>`;
  const all = referenceSet(plan), test = `<p><b>${testLine(plan, now)}</b>: ${list(all)}, 2 minutes. A note that holds then is proven. Miss it and nothing stops.</p>`;
  const foot = `<p class="lastround">${count(got)} of 12 got, ${count(proven)} proven${last ? ` · Last round: ${last}` : ''}</p>`;
  if (note === null) return `<p><b>You've got all 12.</b></p>${test}${road}${foot}`;
  const row = got[note] ? '' : `<ol class="steps">${steps.map(s => `<li class="${did.has(s) ? 'done' : s === advised ? 'now' : 'next'}">${doName(s, plan)}</li>`).join('')}<li class="next">Got it</li></ol>`;
  const now1 = got[note] ? `You've got ${n} already: this is extra.` : steps.every(s => did.has(s)) ? `<b>${n} is solid.</b> Tap "Got ${n}"${after === null ? '' : ` and go on to ${NOTES[after]}`}.`
    : `<b>Now: ${{ one: `${n} alone`, name: `mixed, ${list(set.length > 1 ? set : all)}`, test: `test ${list(all)}` }[advised]}.</b> ${after === null ? '' : `In a hurry? "Got ${n}" goes on to ${NOTES[after]} any time.`}`;
  return `${row}<p>${now1}</p>${test}${road}${foot}`;
}
// The words under the note, once it's told (its name is in the cue).
export function pitchTold({ ok, ms, playedWritten }) {
  if (ok) return `<b>✓</b><small>${(ms / 1000).toFixed(1)} s</small>`;
  return `<small>${ok === null ? 'the answer' : `you said ${playedWritten === OTHER ? 'another note' : NOTES[playedWritten]}`}</small>`;
}
