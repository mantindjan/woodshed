// Woodshed v2 — Degrees as a quiz (docs/v2.md "Degrees: the quiz"; boss,
// 2026-12-21): a chord and a degree, a few seconds to answer, then the real
// answer. No metronome. He plays it on his sax and checks himself against
// the answer, or taps it on the 12 notes, laid out as they sit on the horn.
// A tap is judged and timed; no tap is fine too — it's shown, not wrong.
// A note from an electric horn, if one is plugged in, is the same as a tap
// on it (main.js hornNote): nothing here knows or asks where it came from.
//
// Taken from v1's drill.js (as of 2166337): the question comes in silence
// (a chord sounded first made him wait for it), never the same one twice
// running nor, in a mixed level, the same degree. Changed: the answer IS
// shown after a miss (v1 kept it hidden: the horn was judged), and no speed
// words (blazing … slow): they were set for the horn; finding a square with
// a thumb takes longer (boss, 2026-12-22). The seconds stay.
//
// "Which degree" (boss, 2026-12-22) is the same quiz the other way: a note
// and a chord, and he taps which degree it is, 3 5 or 7 (`naming`, below).
// "Hear the degree" (boss, 2026-12-28) is that by ear: the chord sounds, then
// the note, and nothing says which note it is till he's answered.
//
// This file is the round and the drawing of the notes; main.js wires it to
// the panel and the sound. Every pitch here is a WRITTEN pitch class.

import { NOTES, DEG_SEMI, degreeLabel, pc, spellDegree } from './music.js';
import { chordHTML, noteHTML, nameHTML } from './notation.js';

// Seconds to answer, picked on the options row; 0 = no limit.
export const ANSWER_SECS = [2, 3, 5, 10, 0];
export const DEFAULT_SECS = 5;
// How long the answer stays up, with the chord lit on the notes to look at
// (boss, 2026-12-21: "2 and 4"; v1's second was for the note alone).
const PAUSE_RIGHT_MS = 2000;            // after a right tap
const PAUSE_TOLD_MS = 4000;             // after a miss or no tap

// --- The 12 notes as they sit on the sax, seen by the player: low at the
// bottom, his right on the right (never mirrored — boss: "not confusing to
// the senses"). Three blocks with air between them (boss, 2026-12-21): the
// right hand's D E F with E♭ and F♯ off to the right; the left hand's G A B
// with A♭ and B♭ off to the left; C and C♯ on top of each other above. So
// up the screen is up the chromatic scale. x, y: a square's centre, in the
// drawing's units.
const SIDE = 8.6;                       // a square's side; 11 from one to the next, 16 across blocks
const SQUARES = [
  { pc: 1, x: 0, y: 0 }, { pc: 0, x: 0, y: 11 },
  { pc: 11, x: 0, y: 27 }, { pc: 10, x: -12, y: 32.5 }, { pc: 9, x: 0, y: 38 }, { pc: 8, x: -12, y: 43.5 }, { pc: 7, x: 0, y: 49 },
  { pc: 6, x: 12, y: 59.5 }, { pc: 5, x: 0, y: 65 }, { pc: 4, x: 0, y: 76 }, { pc: 3, x: 12, y: 81.5 }, { pc: 2, x: 0, y: 87 },
];
// A black key's other name: his own first (NOTES), upper left, this one
// lower right, a short diagonal between (boss, 2026-12-22).
const ALSO = { 1: 'D♭', 3: 'D♯', 6: 'G♭', 8: 'G♯', 10: 'A♯' };
// The two names' centres off the square's (clear of the thick outline of a
// chord's note once told), and half the diagonal's width.
const OFF_X = 1.7, OFF_Y = 1.85, CUT = 1.8;
const namesHTML = ({ pc: k, x, y }) => (!ALSO[k] ? `<text x="${x}" y="${y}">${NOTES[k]}</text>`
  : `<text class="two" x="${x - OFF_X}" y="${y - OFF_Y}">${NOTES[k]}</text><text class="two" x="${x + OFF_X}" y="${y + OFF_Y}">${ALSO[k]}</text>` +
    `<line x1="${x - CUT}" y1="${y + CUT}" x2="${x + CUT}" y2="${y - CUT}"/>`);
export const saxHTML = () => '<svg viewBox="-17.5 -5.5 35 98" preserveAspectRatio="xMidYMid meet">' +
  SQUARES.map(q => `<g data-pc="${q.pc}" role="button" aria-label="${NOTES[q.pc]}${ALSO[q.pc] ? ` / ${ALSO[q.pc]}` : ''}"><rect x="${q.x - SIDE / 2}" y="${q.y - SIDE / 2}" width="${SIDE}" height="${SIDE}" rx="1.6"/>` +
    `${namesHTML(q)}</g>`).join('') + '</svg>';

// Absolute pitch's answer for a note that isn't his (a test): in the drawing
// itself, in the empty place beside G A B and over F♯, a finger's width from
// his notes. As a button under the question, getting to it took half the time
// there is (boss, 2026-12-30). `.reach`: what a tap may hit, unseen, up to
// halfway to the notes and all the way to the top.
export const otherHTML = () => '<g id="otherNote" role="button" aria-label="Another note" hidden><rect class="reach" x="5.4" y="-5.5" width="12.1" height="59.6"/>' +
  '<rect x="6.6" y="22.7" width="10.6" height="30.6" rx="1.6"/><text x="11.9" y="36">other</text><text x="11.9" y="40">note</text></g>';

// A lit note goes by its one right name, big (the 3 of E: G♯, not A♭/G♯); the
// rest keep theirs. `names`: a Map of the note to it.
export function nameNotes(svg, names) {
  for (const q of SQUARES) {
    const g = svg.querySelector(`[data-pc="${q.pc}"]`), name = names.get(q.pc) || '';
    if ((g.dataset.name || '') === name) continue;
    if (name) g.dataset.name = name; else delete g.dataset.name;
    g.querySelectorAll('text, line').forEach(e => e.remove());
    g.insertAdjacentHTML('beforeend', name ? `<text x="${q.x}" y="${q.y}">${name}</text>` : namesHTML(q));
  }
}

// What "Which degree" asks among: no 1 — the root is in the chord's name, it
// asks nothing (boss, 2026-12-22: "we don't need 1").
export const NAMED = ['3', '5', '7'];
// The answers, stacked as the horn's notes are: up the screen is up. More
// than the chord's own (Hear the degree): a group for each kind, and `along` the
// screen, low to high as its scale is.
const KINDS = [['3', '5', '7'], ['9', '11', '13'], ['b9', '#9', '#11']];
export const padHTML = (degrees = NAMED, along = false) => KINDS.map(kind => kind.filter(d => degrees.includes(d))).filter(kind => kind.length)
  .map(kind => `<div>${(along ? kind : kind.reverse()).map(d => `<button type="button" data-d="${d}">${degreeLabel(d)}</button>`).join('')}</div>`).join('');

// The chord's own notes, lit with the answer so he sees where they lie:
// a Map of the note to its degree.
export const chordTones = ({ root, quality }) => new Map(['1', '3', '5', '7'].map(d => [pc(root + DEG_SEMI[quality][d]), d]));
// The names of a question's notes: the chord's, and the one asked.
export const questionNames = q => new Map([...['1', '3', '5', '7'], q.degree].map(d => [pc(q.root + DEG_SEMI[q.quality][d]), spellDegree(q.root, q.quality, d)]));
// "Hear the degree", missed: the way home, from that degree to the nearest 1,
// a step of the chord's scale at a time (boss, 2027-01-02, after Benbassat's
// Functional Ear Trainer: walking it home in his head, he got far more right).
// Up to five half steps down to the low 1, from the 5 on up to the high one
// (the ♯11 and a half-dim's 5 are halfway: down with the 4, up with the 5). In
// semitones above the low 1, that degree first; '8': the high 1.
const HOME = { 9: ['1'], b9: ['1'], '#9': ['b9', '1'], 3: ['9', '1'], 11: ['3', '9', '1'], '#11': ['3', '9', '1'], 5: ['13', '7', '8'], 13: ['7', '8'], 7: ['8'] };
export const walkHome = (quality, degree) => [degree, ...HOME[degree]].map(d => (d === '8' ? 12 : DEG_SEMI[quality][d]));
export const stepsHome = degree => [degree, ...HOME[degree]].map(stepOf);

// Its picture: the chord's scale, 1 to 1, the same eight boxes for every chord
// (boss, 2027-01-02: on the sax "my attention is on what the note is, then what
// the degree is, then what graphically it is"; "just put 1 2 3"). A minor's 3
// is the 3. The alterations the exercise asks sit small between two boxes, where
// they fall. data-s: the step, '8' the high 1.
const STEP_OF = { 9: '2', 11: '4', 13: '6' };
export const stepOf = degree => STEP_OF[degree] ?? degree;
const BETWEEN = { b9: 1, '#9': 2, '#11': 4 };          // after that many boxes
export const scaleHTML = degrees => ['1', '2', '3', '4', '5', '6', '7', '8'].map(s => `<span data-s="${s}" data-d="${s === '8' ? 1 : s}">${s === '8' ? 1 : s}</span>`).join('') +
  degrees.filter(d => BETWEEN[d]).map(d => `<span class="alt" data-s="${d}" style="left:${BETWEEN[d] * 12.5}%">${degreeLabel(d)}</span>`).join('');
// A note's degree, for its colour (index.html [data-d]); none without one.
export function markDegree(g, degree) { if (degree) g.dataset.d = degree; else delete g.dataset.d; }

// The note a touch means: the nearest one, so a thumb needn't be exact
// (they're ~27 px on a phone on its side). Null well off them all.
export function noteAt(svg, { clientX, clientY }) {
  const m = svg.getScreenCTM();
  if (!m) return null;
  const x = (clientX - m.e) / m.a, y = (clientY - m.f) / m.d;
  const far = q => Math.hypot(q.x - x, q.y - y);
  const near = SQUARES.reduce((a, b) => (far(b) < far(a) ? b : a));
  return far(near) < 10 ? near.pc : null;
}

// --- The questions: a deck (boss, 2026-12-21: plain random "sucks"; "keep
// an array … 1 1 1 1, add the number of mistakes to each combination …
// draw with respect to that … correctly answered, remove one").
// Every question (a chord and a degree, on each root) has a weight: 1, plus
// one per miss, less one per right answer, never under 1. Dealt like cards,
// `weight` copies of each, shuffled, no card put back: the same proportions
// as his draw, but nothing comes up three times while another waits all
// evening. A miss also slips a copy back in a few questions on, and what
// was missed on other days comes early, so a level of 300 questions
// doesn't bury it. The weights come from every answer ever logged, so
// they carry over from day to day, and from one level to another.
const MAX_WEIGHT = 5;                   // a few careless taps don't fill the deck
const BACK_IN = [3, 7];                 // a miss is asked again after this many others
const EARLY = 20;                       // past misses are dealt within about this many
const between = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
const shuffled = list => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = between(0, i); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};
const cardId = (root, quality, degree) => `${root}|${quality}|${degree}`;

// `past`: the answers so far, oldest first, as logged (no tap: no news).
// `naming`: the degree is the answer, so it may come twice running — barred,
// the last answer would be one he could rule out.
export function newDeck(cells, past = [], { naming = false } = {}) {
  const mixed = !naming && new Set(cells.map(c => c.degree)).size > 1;
  const all = cells.flatMap(c => [...Array(12).keys()].map(root =>
    ({ root, quality: c.quality, degree: c.degree, target: pc(root + DEG_SEMI[c.quality][c.degree]), id: cardId(root, c.quality, c.degree) })));
  // Never the same question twice running, nor in a mixed level the same
  // degree (v1: switching is the skill).
  return deckOf(all, past.filter(a => a.ok !== null).map(a => [cardId(a.rootWritten, a.quality, a.degree), a.ok]),
                (c, prev) => c.id !== prev.id && !(mixed && c.degree === prev.degree));
}
// The deck itself, of any cards ({id}): `past` [[id, ok], …]; `follows(c,
// prev)`: whether c may come right after prev. (Absolute pitch has its own cards: pitch.js.)
export function deckOf(all, past, follows) {
  const weights = new Map();
  const weightOf = id => weights.get(id) || 1;
  const weigh = (id, ok) => weights.set(id, Math.max(1, Math.min(MAX_WEIGHT, weightOf(id) + (ok ? -1 : 1))));
  for (const [id, ok] of past) weigh(id, ok);

  const deal = () => {
    const cards = shuffled(all);
    const extra = all.flatMap(c => Array(weightOf(c.id) - 1).fill(c));
    const within = Math.max(EARLY, 2 * extra.length);
    for (const c of shuffled(extra)) cards.splice(between(0, Math.min(within, cards.length)), 0, c);
    return cards;
  };
  let cards = deal();
  return {
    weightOf: q => weightOf(q.id),
    next(prev) {
      const fits = c => !prev || follows(c, prev);
      if (!cards.some(fits)) cards = [...cards, ...deal()];
      return cards.splice(cards.findIndex(fits), 1)[0];
    },
    judged(q, ok) {
      const was = weightOf(q.id);
      weigh(q.id, ok);
      if (!ok) cards.splice(Math.min(between(...BACK_IN), cards.length), 0, q);
      else if (was > 1) {
        const at = cards.findIndex(c => c.id === q.id);
        if (at >= 0) cards.splice(at, 1);
      }
    },
  };
}
export const questionHTML = q => `<div class="cue-big">${chordHTML(q.root, q.quality)}</div>` +
  `<div class="cue-deg${q.degree.length > 2 ? ' long' : ''}" data-d="${q.degree}">${degreeLabel(q.degree)}</div>`;
// "Which degree": the note (a black key by both names: the right spelling
// would give the degree away; that one, once told) on the chord, and a disc for the answer.
export const namingHTML = (q, told) => `<div class="cue-pair"><div class="cue-note">${told ? nameHTML(spellDegree(q.root, q.quality, q.degree)) : noteHTML(q.target)}${!told && ALSO[q.target] ? `<i>/</i>${nameHTML(ALSO[q.target])}` : ''}</div>` +
  `<span>on</span><div class="cue-big">${chordHTML(q.root, q.quality)}</div></div>` +
  (told ? `<div class="cue-deg" data-d="${q.degree}">${q.degree}</div>` : '<div class="cue-deg open">?</div>');

// "Hear the degree": the chord alone; the answer is on the scale and the buttons.
export const hearingHTML = q => `<div class="cue-big">${chordHTML(q.root, q.quality)}</div>`;
export const heardHTML = a => (a.ok ? `<b>${degreeLabel(a.degree)} ✓</b><small>${secsText(a.ms)}</small>`
  : `<small>${a.ok === null ? '' : `you said ${degreeLabel(a.playedDegree)}, `}it was the ${degreeLabel(a.degree)}</small>`);

const secsText = ms => `${(ms / 1000).toFixed(1)} s`;

// How a round went, from its answers: taps right out of taps made, their
// median time, and how many were only shown.
export function score(answers) {
  const taps = answers.filter(a => a.ok !== null);
  const times = taps.filter(a => a.ok).map(a => a.ms).sort((a, b) => a - b);
  const mid = times.length >> 1;
  return { taps: taps.length, right: times.length, shown: answers.length - taps.length,
           median: !times.length ? null : times.length % 2 ? times[mid] : (times[mid - 1] + times[mid]) / 2 };
}
// "14/16 · 1.9 s", or "12 shown" when he answered on the horn alone.
export function scoreText(answers) {
  const s = score(answers);
  return s.taps ? `${s.right}/${s.taps}${s.median === null ? '' : ` · ${secsText(s.median)}`}` : `${s.shown} shown`;
}

// --- Strong and weak keys (boss, 2026-12-22: "where are your strong keys,
// where are your weak keys in terms of mistakes"): per root, right out of
// its last KEY_LAST taps. A count of answers, not of days: a week off
// doesn't empty it, and old mistakes drop out as soon as he plays better.
// `answers`: one exercise's, oldest first; not tapped = no news.
export const KEY_LAST = 10;
const THIN = 5;                         // fewer than this says little: drawn faint (v1's MIN_BEST)
const lastIn = (answers, root) => answers.filter(a => a.rootWritten === root && a.ok !== null).slice(-KEY_LAST);
const tally = last => ({ n: last.length, right: last.filter(a => a.ok).length });
const keyScores = answers => [...Array(12).keys()].map(root => ({ root, ...tally(lastIn(answers, root)) }));
// Green when all right, through amber, to red from 4 wrong in 10. As v1's
// rating.js `colour`, but redder sooner and with no gold on top: there, the
// weakest key came out brown beside the gold of the best.
const colour = share => `hsl(${Math.round(130 * Math.max(0, (share - 0.6) / 0.4))} 60% 36%)`;
export const keyScoresHTML = answers => keyScores(answers).map(({ root, n, right }) =>
  `<button type="button" data-k="${root}" class="${!n ? 'none' : n < THIN ? 'thin' : ''}"${n ? ` style="background:${colour(right / n)}"` : ''}>` +
  `<b>${NOTES[root]}</b><i>${n ? `${right}/${n}` : '–'}</i></button>`).join('');

// Behind a key of a mixed level: the questions missed among its last
// KEY_LAST, most missed first, each with its score when asked ALONE (boss,
// 2026-12-22: the difficulty of a mixed level is the switching; "if you
// know all your base degrees really well, then your context switching is
// fine"). Right alone, missed mixed = the switching; missed alone too = the
// degree itself. `alone`: every answer from the one-question levels; null
// in "Which degree", which has none.
function missedIn(root, answers, alone) {
  const missed = new Map();
  for (const a of lastIn(answers, root)) {
    if (a.ok) continue;
    const id = cardId(root, a.quality, a.degree);
    missed.set(id, { root, quality: a.quality, degree: a.degree, times: (missed.get(id)?.times || 0) + 1 });
  }
  return [...missed.values()].sort((a, b) => b.times - a.times)
    .map(m => ({ ...m, alone: alone && tally(lastIn(alone.filter(a => a.quality === m.quality && a.degree === m.degree), root)) }));
}
export function missedHTML(root, answers, alone) {
  const list = missedIn(root, answers, alone);
  if (!list.length) return `<p>${NOTES[root]}: ${lastIn(answers, root).length ? 'nothing missed.' : 'not asked yet.'}</p>`;
  if (!alone) return `<div class="missed">${list.map(m => `<div><span class="q">${nameHTML(spellDegree(m.root, m.quality, m.degree))}<small> on </small>${chordHTML(m.root, m.quality)}</span>` +
    `<b>${degreeLabel(m.degree)}</b><span>missed ${m.times}</span></div>`).join('')}</div>`;
  return `<div class="missed">${list.map(m => `<div><span class="q">${chordHTML(m.root, m.quality)}</span><b>${degreeLabel(m.degree)}</b>` +
    `<span>missed ${m.times}</span><span class="alone${m.alone.n ? '' : ' none'}"${m.alone.n ? ` style="background:${colour(m.alone.right / m.alone.n)}"` : ''}>` +
    `alone ${m.alone.n ? `${m.alone.right}/${m.alone.n}` : '–'}</span></div>`).join('')}</div>` +
    '<p>Good alone: it\'s the switching. Missed alone too: practise it alone.</p>';
}

// --- Hear the degree's Stats: what sounded against what he said (boss,
// 2026-12-28: "it should be by degree … a confusion matrix": by ear the key
// says nothing, taking the 5 for the 3 does). A row per degree, its last
// MIX_LAST taps, as with the keys above: old mistakes drop out. More than
// theirs, for one row's answers spread over up to nine. The diagonal is what
// he got right (green), the rest what he took it for (red), both stronger
// with their share of the row.
export const MIX_LAST = 20;
export function mixHTML(answers, degrees) {
  const rows = degrees.map(d => {
    const last = answers.filter(a => a.degree === d && a.ok !== null).slice(-MIX_LAST);
    return { d, n: last.length, said: degrees.map(s => last.filter(a => a.playedDegree === s).length) };
  });
  const cell = (r, s, i) => {
    const k = r.said[i], right = s === r.d;
    return `<td${right ? ' class="diag"' : ''}${k ? ` style="background:hsl(${right ? '130 60% 34%' : '4 68% 44%'} / ${(0.25 + 0.75 * k / r.n).toFixed(2)})"` : ''}>${k || ''}</td>`;
  };
  // The one mistake to hear about first: the biggest share of its row.
  const worst = rows.filter(r => r.n >= THIN).flatMap(r => r.said.map((k, i) => ({ d: r.d, s: degrees[i], k, n: r.n })))
    .filter(m => m.s !== m.d && m.k > 1).sort((a, b) => b.k / b.n - a.k / a.n)[0];
  return `<table class="mix"><colgroup><col class="end"><col span="${degrees.length}"><col class="end"></colgroup><thead><tr><th rowspan="2">It was</th><th colspan="${degrees.length}">You said</th><th rowspan="2">Right</th></tr>` +
    `<tr>${degrees.map(s => `<th scope="col" data-d="${s}">${degreeLabel(s)}</th>`).join('')}</tr></thead><tbody>` +
    rows.map(r => `<tr data-row="${r.d}"${r.n >= THIN ? '' : ' class="thin"'}><th scope="row" data-d="${r.d}">${degreeLabel(r.d)}</th>${degrees.map((s, i) => cell(r, s, i)).join('')}` +
      `<td class="sum">${r.n ? `${r.said[degrees.indexOf(r.d)]}/${r.n}` : '–'}</td></tr>`).join('') + '</tbody></table>' +
    (worst ? `<p>Mixed up most: the <b>${degreeLabel(worst.d)}</b>, taken for the <b>${degreeLabel(worst.s)}</b> (${worst.k} out of ${worst.n}).</p>` : '');
}

// --- A round, from Start to Stop. `secs`: read at each question (he can
// change it as it runs). `changed(round)`: draw it. `wrong()`: a wrong tap,
// just now — sound it. `told(q)`: the answer is out — sound it.
// round.q the question; round.answer null while it's open, else {ok (null:
// not answered), playedWritten (`naming`: playedDegree), ms …; from a horn
// also midi and offset, raw}, as logged;
// round.told: the answer is up — at once, or after a wrong tap has shaken red for half a second (boss).
// Where the question is a sound (Absolute pitch, Hear the degree): `lead`
// {ms, before(q), sound(q)}: before() runs, and `ms` later the
// question sounds and can be answered (round.waiting till then); a pause plays
// it again.
// Absolute pitch's questions also judge themselves (q.right) and say what to
// log (q.asked); its rounds are `count` long, then ended(); and in a `blind`
// one no answer is told: on to the next.
const WRONG_MS = 500, BLIND_MS = 250;
export function startQuiz(deck, { naming = false, secs, changed, wrong, told, lead = null, rightMs = PAUSE_RIGHT_MS, toldMs = PAUSE_TOLD_MS, count = 0, ended = null, blind = false }) {
  const round = { q: null, answer: null, told: false, answers: [], limit: 0, paused: false, waiting: false };
  let timer = null, due = 0, then = null, left = 0, shownAt = 0;
  const wait = (ms, fn) => { clearTimeout(timer); then = fn; due = performance.now() + ms; timer = setTimeout(fn, ms); };

  function ask() {
    if (count && round.answers.length >= count) return ended();
    round.q = deck.next(round.q);
    round.answer = null;
    round.told = false;
    begin();
  }
  function begin() {
    if (!lead?.ms) return open();
    round.waiting = true;
    wait(lead.ms, open);
    lead.before(round.q);
    changed(round);
  }
  function open() {
    round.waiting = false;
    round.limit = secs();
    clearTimeout(timer);
    then = null;
    lead?.sound(round.q);
    shownAt = performance.now();
    if (round.limit) wait(round.limit * 1000, () => answer(null));
    changed(round);
  }
  // `at`: when it was given (page time); `heard`: a horn's raw note, for the log.
  function answer(played, { at = performance.now(), ...heard } = {}) {
    const { root, quality, degree, target } = round.q;
    const ok = played === null ? null : round.q.right ? round.q.right(played) : played === (naming ? degree : target);
    round.answer = { ...(round.q.asked || { rootWritten: root, quality, degree }), targetWritten: target, [naming ? 'playedDegree' : 'playedWritten']: played,
                     ms: played === null ? null : Math.max(0, Math.round(at - shownAt)), ok, ...heard };
    round.answers.push(round.answer);
    if (ok !== null) deck.judged(round.q, ok);
    if (blind) { wait(BLIND_MS, ask); return changed(round); }
    if (ok !== false) return tell();
    wait(WRONG_MS, tell);
    wrong();
    changed(round);
  }
  function tell() {
    round.told = true;
    wait(round.answer.ok ? rightMs : typeof toldMs === 'function' ? toldMs(round) : toldMs, ask);
    told(round.q);
    changed(round);
  }
  Object.assign(round, {
    tap(played, how) { if (!round.paused && !round.waiting && !round.answer) answer(played, how); },
    // The button: the answer now, or (once it's out) the next question now.
    skip() { if (round.paused || round.waiting || blind) return; if (round.told) ask(); else if (round.answer) tell(); else answer(null); },
    pause() {
      round.paused = true;
      clearTimeout(timer);
      left = due - performance.now();
      shownAt -= performance.now();               // kept as the time spent so far (negative)
      changed(round);
    },
    resume() {
      round.paused = false;
      if (lead && !round.answer) return begin();
      shownAt += performance.now();
      if (then) wait(left, then);
      changed(round);
    },
    stop() { clearTimeout(timer); },
  });
  ask();
  return round;
}

// The words under the question: the answer, and how he did. ("Which
// degree" has the answer in its disc already.)
export function toldHTML(answer) {
  if ('playedDegree' in answer) return answer.ok ? `<b>✓</b><small>${secsText(answer.ms)}</small>`
    : `<small>${answer.ok === null ? 'the answer' : `you said ${degreeLabel(answer.playedDegree)}`}</small>`;
  const names = questionNames({ ...answer, root: answer.rootWritten }), note = names.get(answer.targetWritten);
  if (answer.ok) return `<b>${note} ✓</b><small>${secsText(answer.ms)}</small>`;
  if (answer.ok === null) return `<b>${note}</b><small>the answer</small>`;
  return `<b>${note}</b><small>you ${'midi' in answer ? 'played' : 'said'} ${names.get(answer.playedWritten) || NOTES[answer.playedWritten]}</small>`;
}
