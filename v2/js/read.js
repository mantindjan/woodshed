// Woodshed v2 — the read of a scale or arpeggio as played (docs/v2.md "The
// read"; boss, 2026-12-23): two figures, never a verdict — he says passed or
// not yet.
//   IN ORDER   how much of what he played is the pattern, in its order
//   EVEN       how regular the notes are, one to the next
//
// The notes are lined up with the pattern, not with the click: v1 checked
// each against its moment, so a run begun one note off scored 6 % with 32 of
// its 36 notes right (his, 2026-12-13). He may start anywhere, turn before
// the corner, go round again, stop and come back in on another click.
//
// Evenness is the gap from each right note to the next right one; one where
// he stopped is left out, so coming back in costs nothing. (His idea was the spectrum:
// how well the onsets fit the click's grid. Tried on his v1 runs with a
// restart put in: it fell from 0.79 to 0.57; the gaps' spread stayed 38 ms.)
//
// Pure: notes and times in, figures out; nothing here knows what heard them.
// Every pitch is WRITTEN MIDI, times are ms.

import { NOTES, pc } from './music.js';

// What each slip costs when lining up (a right note: 0). A leap in the
// pattern (a restart, an early turn) costs more than two missed notes, less
// than three: skipping two notes is two misses, not a leap. A turn — from the
// way up to the way down, or back, on the note he's on — less than two, or
// one just short of the corner would be two misses. From one part of the
// pattern to another, hardly anything: that IS the pattern.
const SLIP = 1, LEAP = 2.5, TURN = 1.5, JOIN = 0.5, MAX_SKIP = 3;
const RIGHT = 0, WRONG = 4, EXTRA = 5, JUMP = 6, TURNED = 7;       // 1–3: right, after that many missed

// A note this short is fingers crossing, not a note (three quarters of the
// extras in his clean v1 runs were under 80 ms, 0.4 % of the right notes) —
// less at a fast tempo, where real notes get near it.
const BLIP_MS = 80, BLIP_SHARE = 0.4;
// So it costs next to nothing beside the line, and more than a slip in a
// real note's place, which it would otherwise take.
const BLIP_EXTRA = 0.1, BLIP_WRONG = 1.5;
const TWICE_MS = 30;                    // the same note again this soon was sent twice (two MIDI ports)
const STOPPED = 1.6, HURRIED = 0.4;     // a gap outside these × the usual one isn't a step of the line
const REST_MS = 1000, REST = 3;          // a silence over both (ms, × the usual gap) parts two goes
const AHEAD = 8;                        // a leap on over this many notes or fewer, without a stop: missed
const MIN_NOTES = 8;                    // fewer says nothing
const LOST = 0.5;                       // under this it isn't the pattern in this key: no figure
const DOUBTFUL = 0.8;                   // under this, another octave is tried

const median = xs => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// Line up `played` (pitches) with `line`, which goes round (its end leads to
// its start): for each note played, {op, at}: `at` the place in the line it
// was, or for an extra the last one reached. `starts`: where its parts begin. `short`: which are blips. The
// cheapest explanation of the whole, worked out note by note (an edit distance).
function lineUp({ notes: line, starts }, played, short) {
  const L = line.length, m = played.length;
  // Where each note can also be come to from, [place, cost]: a pattern in one
  // round, by a turn (the same note, the other side of the top); one in parts
  // (arpeggio mastery), from the end of any part to the start of any, or to
  // the note after it when they share one.
  const top = line.lastIndexOf(Math.max(...line)), side = i => i <= top;
  const ends = [...starts].map(i => (i - 1 + L) % L);
  const ways = line.map((n, i) => {
    const before = (i - 1 + L) % L;
    if (starts.size === 1) return line.flatMap((o, q) => (o === line[before] && side(q) !== side(before) ? [[q, TURN]] : []));
    return starts.has(i) ? ends.map(q => [q, JOIN]) : starts.has(before) ? ends.filter(q => line[q] === line[before]).map(q => [q, JOIN]) : [];
  });
  const ops = new Uint8Array(m * L), best = new Int32Array(m), turned = new Int16Array(m * L);
  let was = new Float64Array(L), now = new Float64Array(L);
  for (let j = 0; j < m; j++) {
    let from = 0;
    for (let i = 1; i < L; i++) if (was[i] < was[from]) from = i;
    best[j] = from;
    const wrong = short[j] ? BLIP_WRONG : SLIP, extra = short[j] ? BLIP_EXTRA : SLIP;
    for (let i = 0; i < L; i++) {
      const same = line[i] === played[j];
      let cost = was[(i - 1 + L) % L] + (same ? 0 : wrong), op = same ? RIGHT : WRONG;
      if (same) {
        for (let k = 1; k <= MAX_SKIP; k++) {
          const c = was[(i - 1 - k + 2 * L) % L] + k * SLIP;
          if (c < cost) { cost = c; op = k; }
        }
        for (const [q, c] of ways[i]) if (was[q] + c < cost) { cost = was[q] + c; op = TURNED; turned[j * L + i] = q; }
        if (was[from] + LEAP < cost) { cost = was[from] + LEAP; op = JUMP; }
      }
      if (was[i] + extra < cost) { cost = was[i] + extra; op = EXTRA; }
      now[i] = cost;
      ops[j * L + i] = op;
    }
    [was, now] = [now, was];
  }
  let i = was.indexOf(Math.min(...was));
  const out = new Array(m);
  for (let j = m - 1; j >= 0; j--) {
    const op = ops[j * L + i];
    out[j] = { op, at: i };
    if (op === JUMP) i = best[j];
    else if (op === TURNED) i = turned[j * L + i];
    else if (op !== EXTRA) i = (i - 1 - (op === WRONG ? 0 : op) + 2 * L) % L;
  }
  return out;
}

const blank = () => ({ right: 0, wrong: 0, missed: 0, extra: 0, restarts: 0, gaps: [], slips: [] });

// One stretch in one key at one tempo. `cycle` = lines.js cycleOf; `heard` =
// [{note, at}].
function readStretch(cycle, heard) {
  const { notes: line, starts } = cycle, L = line.length;
  const r = blank();
  let notes = heard.filter((n, j) => !j || n.note !== heard[j - 1].note || n.at - heard[j - 1].at > TWICE_MS);
  if (notes.length < 2) return r;
  const gapAfter = j => (j + 1 < notes.length ? notes[j + 1].at - notes[j].at : Infinity);
  const usual = median(notes.slice(1).map((n, j) => gapAfter(j)));
  const blip = Math.min(BLIP_MS, usual * BLIP_SHARE);
  let short = notes.map((n, j) => gapAfter(j) < blip);
  let places = lineUp(cycle, notes.map(n => n.note), short);
  // Between two rests, a go that's mostly not the pattern isn't a bad try at
  // it: he was warming up, or on a lick. Left out (unless nothing is left).
  const goes = [[]];
  notes.forEach((n, j) => { goes.at(-1).push(j); if (gapAfter(j) > Math.max(REST_MS, REST * usual)) goes.push([]); });
  const kept = goes.filter(g => { const real = g.filter(j => !short[j]); return real.filter(j => places[j].op < WRONG || places[j].op >= JUMP).length >= LOST * real.length; }).flat();
  if (kept.length && kept.length < notes.length) {
    short = kept.map(j => short[j]);
    notes = kept.map(j => notes[j]);
    places = lineUp(cycle, notes.map(n => n.note), short);
  }
  // A slip's place: the step of the line it happened on.
  // (Between two parts of the pattern there's no step to name.)
  const slip = i => { const from = line[(i - 1 + L) % L]; if (from !== line[i] && !starts.has(i)) r.slips.push(`${from}>${line[i]}`); };
  let last = null;                                 // the last right note: {at (in the line), t}
  places.forEach(({ op, at }, j) => {
    const t = notes[j].at;
    if (op === EXTRA) {
      if (short[j]) return;
      r.extra++;
      slip((at + 1) % L);
      return;
    }
    if (op === WRONG) { r.wrong++; slip(at); last = null; return; }
    r.right++;
    const step = op === RIGHT || op === TURNED;    // one step on from the last right note
    if (op === JUMP && last) {
      // He left notes out; or went back, or stopped and came in elsewhere.
      const left = (at - last.at - 1 + L) % L;
      if (left <= AHEAD && t - last.t < STOPPED * usual) r.missed += left; else r.restarts++;
      slip((last.at + 1) % L);
    } else if (op > RIGHT && op < WRONG) { r.missed += op; slip((at - op + L) % L); }
    if (step && last) r.gaps.push(t - last.t);
    last = { at, t };
  });
  return r;
}

const share = r => r.right / (r.right + r.wrong + r.missed + r.extra);
const add = (a, b) => { for (const k of ['right', 'wrong', 'missed', 'extra', 'restarts']) a[k] += b[k]; a.gaps.push(...b.gaps); a.slips.push(...b.slips); };

// Against the click: the gaps' mean over the nearest even share of the beat
// (1 2 3 4 6 8 notes a click). Null when none is near: he wasn't on it.
function paceOf(gaps, bpm) {
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length, beat = 60000 / bpm;
  const ratios = [1, 2, 3, 4, 6, 8].map(n => mean / (beat / n));
  const near = ratios.reduce((a, b) => (Math.abs(Math.log(b)) < Math.abs(Math.log(a)) ? b : a));
  return Math.abs(near - 1) < 0.12 ? near : null;
}

// The whole run. `stretches`: [{key, bpm, notes: [{note, at}]}], as played;
// `cycleFor(key)`: the pattern there. Returns null when there's too little
// to say, else {order (0–1, null: not the pattern), even (ms, null: too few),
// pace (1 = with the click, under: rushing; null: not on it), wrong, missed,
// extra, restarts, keys: [{key, order}] in the order played, trip: {key, from, to
// (written MIDI), times} | null, lost: [keys that weren't the pattern]}.
export function readRun(stretches, cycleFor) {
  const byKey = new Map(), offs = [], paces = [];
  for (const s of stretches) {
    const cycle = cycleFor(s.key);
    if (!cycle || !s.notes.length) continue;
    // The octave the horn was set in may not be the one written: the one that
    // fits best (only looked for when this one doesn't).
    let r = readStretch(cycle, s.notes);
    if (s.notes.length >= MIN_NOTES && share(r) < DOUBTFUL) {
      for (const by of [-12, 12]) {
        const o = readStretch(cycle, s.notes.map(n => ({ ...n, note: n.note + by })));
        if (share(o) > share(r)) r = o;
      }
    }
    if (!byKey.has(s.key)) byKey.set(s.key, blank());
    add(byKey.get(s.key), r);
    if (!r.gaps.length || share(r) < LOST) continue;
    const usual = median(r.gaps), steps = r.gaps.filter(g => g > HURRIED * usual && g < STOPPED * usual);
    if (steps.length < MIN_NOTES - 1) continue;
    const mid = median(steps);
    offs.push(...steps.map(g => Math.abs(g - mid)));
    const pace = paceOf(steps, s.bpm);
    if (pace) paces.push({ pace, n: steps.length });
  }
  const played = [...byKey].filter(([, r]) => r.right + r.wrong + r.extra >= MIN_NOTES);
  if (!played.length) return null;
  const all = blank(), found = played.filter(([, r]) => share(r) >= LOST);
  for (const [, r] of found) add(all, r);
  // Where he trips: the same step of the same key, twice or more.
  let trip = null;
  for (const [key, r] of found) {
    const times = new Map();
    for (const s of r.slips) times.set(s, (times.get(s) || 0) + 1);
    for (const [s, n] of times) if (n > Math.max(1, trip?.times || 0)) { const [from, to] = s.split('>').map(Number); trip = { key, from, to, times: n }; }
  }
  const n = paces.reduce((a, p) => a + p.n, 0);
  return {
    order: found.length ? share(all) : null,
    even: offs.length ? 1.48 * median(offs) : null,       // the usual spread, one odd gap not moving it (MAD × 1.48 = a standard deviation)
    pace: n ? paces.reduce((a, p) => a + p.pace * p.n, 0) / n : null,
    wrong: all.wrong, missed: all.missed, extra: all.extra, restarts: all.restarts,
    keys: found.map(([key, r]) => ({ key, order: share(r) })), trip,
    lost: played.filter(([, r]) => share(r) < LOST).map(([key]) => key),
  };
}

// --- The words.
const LOW = 65, HIGH = 82;                             // written F4, B♭5: past them, the ends of the horn
const RUSH = 0.03, HARD = 0.06;                        // off the click's pace by this share: slightly, plainly
const some = (n, word, plural = word) => (n ? `${n} ${n > 1 ? plural : word}` : '');
// `nameOf(key, note)`: a pitch class as the pattern on that key spells it.
export function readHTML(r, nameOf) {
  if (r.order === null) return `<p>That didn’t match the pattern in ${r.lost.map(k => NOTES[k]).join(' ')}. Another key, maybe?</p>`;
  const off = r.pace === null ? 0 : r.pace - 1;
  const pace = Math.abs(off) < RUSH ? '' : `${off < 0 ? 'rushing' : 'dragging'}${Math.abs(off) < HARD ? ' slightly' : ''}`;
  const slips = [some(r.wrong, 'wrong'), some(r.missed, 'missed'), some(r.extra, 'extra'), some(r.restarts, 'restart', 'restarts'), pace].filter(Boolean).join(' · ');
  const weak = r.keys.length > 1 ? r.keys.reduce((a, b) => (b.order < a.order ? b : a)) : null;
  const where = r.trip && (Math.max(r.trip.from, r.trip.to) >= HIGH ? ' up high' : Math.min(r.trip.from, r.trip.to) <= LOW ? ' down low' : '');
  return `<div class="rdfigs"><span><b>${Math.floor(r.order * 100)}%</b> in order</span>${r.even === null ? '' : `<span><b>±${Math.round(r.even)} ms</b> even</span>`}</div>` +
    `<p>${slips || 'nothing out of place'}</p>` +
    (r.trip ? `<p>trips at <b>${nameOf(r.trip.key, pc(r.trip.from))} → ${nameOf(r.trip.key, pc(r.trip.to))}</b>${where}${r.keys.length > 1 ? `, in ${NOTES[r.trip.key]}` : ''} (${r.trip.times}×)</p>` : '') +
    (weak && weak.order < 0.995 ? `<p>weakest key <b>${NOTES[weak.key]}</b> ${Math.floor(weak.order * 100)}%</p>` : '') +
    (r.lost.length ? `<p>not matched: ${r.lost.map(k => NOTES[k]).join(' ')}</p>` : '');
}
