// Staff notation (Transcribe, boss 2026-12-13: "I play a line … it writes
// it in music notation … to help me read"): a line of WRITTEN notes as
// they'd be printed — treble clef, key signature, 4/4, notes and rests in
// 8ths, beams, ties, accidentals — on a canvas. No music font is bundled:
// the clef is Bravura's outline as a path, rests, heads and flags are drawn;
// ♯ ♭ ♮ come from WSymbols (DejaVu, fonts/).
//
// Pure parts (exported, tested): spell() — a written MIDI note in a key;
// quantize() — note-ons/offs in ms → notes on the 8th grid; pieces() —
// those notes cut into printable durations, tied over beats and bars.

import { pc } from './music.js';

export const EIGHTHS = 8;            // per bar of 4/4
const LETTERS = 'CDEFGAB';
const NAT = [0, 2, 4, 5, 7, 9, 11];  // each letter's natural pitch class

// The keys on offer, round the cycle of 4ths (WRITTEN major keys, the
// signature the tenor part carries). G♭, not F♯: the flat side is the jazz side.
export const KEYS = [
  { pc: 0, name: 'C', fifths: 0 }, { pc: 5, name: 'F', fifths: -1 }, { pc: 10, name: 'B♭', fifths: -2 },
  { pc: 3, name: 'E♭', fifths: -3 }, { pc: 8, name: 'A♭', fifths: -4 }, { pc: 1, name: 'D♭', fifths: -5 },
  { pc: 6, name: 'G♭', fifths: -6 }, { pc: 11, name: 'B', fifths: 5 }, { pc: 4, name: 'E', fifths: 4 },
  { pc: 9, name: 'A', fifths: 3 }, { pc: 2, name: 'D', fifths: 2 }, { pc: 7, name: 'G', fifths: 1 },
];

// Each letter's alteration in the key signature (+1 sharp, −1 flat).
function keyAlters(fifths) {
  const alt = [0, 0, 0, 0, 0, 0, 0];
  const order = fifths > 0 ? 'FCGDAEB' : 'BEADGCF';
  for (let i = 0; i < Math.abs(fifths); i++) alt[LETTERS.indexOf(order[i])] = Math.sign(fifths);
  return alt;
}

// A written MIDI note spelled in a key: {letter 0–6, alt, oct, step, name}.
// A note of the key takes the key's spelling (C♭ in G♭); outside it, a
// white key is natural, a black key sharp in a sharp key, flat in a flat
// key, and in C as the app spells it everywhere (C♯ E♭ F♯ A♭ B♭, music.js).
// `step` counts diatonic steps (C0 = 0): the height on the staff.
export function spell(w, fifths) {
  const p = pc(w);
  const ka = keyAlters(fifths);
  let letter = ka.findIndex((a, L) => pc(NAT[L] + a) === p);
  let alt = letter >= 0 ? ka[letter] : 0;
  if (letter < 0) {
    letter = NAT.indexOf(p);
    if (letter < 0) {
      const sharp = fifths > 0 || (fifths === 0 && (p === 1 || p === 6));
      alt = sharp ? 1 : -1;
      letter = NAT.indexOf(pc(p - alt));
    }
  }
  const oct = Math.floor((w - alt) / 12) - 1;       // B♯/C♭ belong to the letter's octave
  return { letter, alt, oct, step: oct * 7 + letter,
           name: LETTERS[letter] + (alt > 0 ? '♯' : alt < 0 ? '♭' : '') };
}

// Notes played → notes on the 8th grid. `notes`: [{midi (written), on, off
// (ms after bar 1's downbeat, off null while held)}]; `total` 8ths in the
// take; `now` (ms) while it runs, for a note still held. A note starts on
// the nearest 8th and lasts to its release (at least an 8th), cut at the
// next note. Two notes on one 8th: the later pitch wins (the grid can't
// hold both; the horn's in-between notes land here too).
export function quantize(notes, eighthMs, total, now = Infinity) {
  const on = [];
  for (const n of notes) {
    const start = Math.round(n.on / eighthMs);
    if (start < 0 || start >= total) continue;
    const prev = on.at(-1);
    if (prev && prev.start === start) { prev.midi = n.midi; prev.off = n.off; continue; }
    on.push({ start, midi: n.midi, off: n.off });
  }
  return on.map((n, i) => {
    const next = on[i + 1]?.start ?? total;
    const end = n.off !== null && n.off !== undefined ? Math.round(n.off / eighthMs) : Math.ceil(now / eighthMs);
    return { start: n.start, end: Math.min(next, total, Math.max(n.start + 1, end)), midi: n.midi };
  });
}

// The lengths (in 8ths) a note or rest may take from position q of a bar,
// longest first: the beats stay visible — off-beats are 8ths, beat 2 and 4
// up to a quarter, nothing crosses the middle of the bar unless it starts
// the bar. What doesn't fit is tied on (a rest just follows).
const NOTE_LENS = q => (q === 0 ? [8, 6, 4, 3, 2, 1] : q === 4 ? [4, 3, 2, 1] : q % 2 ? [1] : [2, 1]);
const REST_LENS = q => (q === 0 ? [8, 4, 2, 1] : q === 4 ? [4, 2, 1] : q % 2 ? [1] : [2, 1]);

// Grid notes → printable pieces up to 8th `upto`: {bar, pos, dur, rest,
// midi, first (a note's first piece: accidental, name), tie (tied to the next)}.
export function pieces(notes, upto) {
  const out = [];
  const add = (from, to, rest, midi) => {
    for (let p = from; p < to;) {
      const q = p % EIGHTHS;
      const room = Math.min(to - p, EIGHTHS - q);
      const dur = (rest ? REST_LENS : NOTE_LENS)(q).find(l => l <= room);
      out.push({ bar: Math.floor(p / EIGHTHS), pos: q, dur, rest, midi, first: p === from, tie: !rest && p + dur < to });
      p += dur;
    }
  };
  let p = 0;
  for (const n of notes) {
    if (n.start >= upto) break;
    if (n.start > p) add(p, n.start, true);
    add(n.start, Math.min(n.end, upto), false, n.midi);
    p = Math.min(n.end, upto);
  }
  if (p < upto) add(p, upto, true);
  return out;
}

// --- Drawing ---
const S = 9;                         // a staff space, px
const TOP = 4.6 * S;                 // above the top line: room for high F♯'s ledgers
const SYS_H = 14 * S;                // a system: ledgers, staff, low B♭, the names row
const MID = 34;                      // the middle line, B4 (step)
const TOP_LINE = 38;                 // F5
const BAR_MIN = 22 * S;              // a bar narrower than this crams the names
const INK = '#ece6d8', LINE = '#7d7565', NAME = '#ffe2a8', HEAD_NOW = '#d9a441';
const ACC = { 1: '♯', '-1': '♭', 0: '♮' };
const accFont = k => `700 ${k * S}px 'WSymbols', serif`;

// The treble clef: Bravura's gClef (U+E050) outline, from the font
// (Steinberg, SIL Open Font License 1.1 — fonts/BRAVURA-LICENSE.txt), in
// staff spaces, y down, origin on the G line at the clef's left edge.
const CLEF = new Path2D(
  'M1.504 -1.66C1.496 -1.708 1.504 -1.712 1.528 -1.736C1.592 -1.796 1.676 -1.88 1.752 -1.964C2.088 -2.332 2.288 -' +
  '2.808 2.288 -3.26C2.288 -3.608 2.192 -3.952 2.028 -4.192C1.968 -4.28 1.864 -4.392 1.82 -4.392C1.764 -4.392 1.6' +
  '4 -4.288 1.56 -4.2C1.264 -3.872 1.168 -3.372 1.168 -2.956C1.168 -2.724 1.196 -2.464 1.224 -2.3C1.232 -2.252 1.' +
  '236 -2.244 1.188 -2.204C0.932 -1.992 0.656 -1.748 0.448 -1.492C0.172 -1.148 0 -0.776 0 -0.348C0 0.348 0.476 1.' +
  '008 1.456 1.008C1.548 1.008 1.652 1 1.732 0.984C1.776 0.976 1.784 0.972 1.792 1.02C1.84 1.288 1.9 1.636 1.9 1.' +
  '824C1.9 2.416 1.5 2.488 1.264 2.488C1.048 2.488 0.944 2.424 0.944 2.372C0.944 2.344 0.98 2.332 1.072 2.304C1.1' +
  '96 2.268 1.34 2.16 1.34 1.928C1.34 1.708 1.2 1.52 0.956 1.52C0.688 1.52 0.528 1.732 0.528 1.98C0.528 2.24 0.68' +
  '4 2.632 1.288 2.632C1.556 2.632 2.076 2.512 2.076 1.832C2.076 1.604 2.004 1.224 1.96 0.976C1.952 0.928 1.956 0' +
  '.932 2.012 0.908C2.416 0.748 2.684 0.408 2.684 -0.044C2.684 -0.556 2.308 -1.008 1.72 -1.008C1.616 -1.008 1.616' +
  ' -1.008 1.604 -1.08ZM1.88 -3.772C2.012 -3.772 2.12 -3.664 2.12 -3.444C2.12 -3.168 1.988 -2.912 1.676 -2.6C1.61' +
  '2 -2.536 1.516 -2.444 1.424 -2.364C1.396 -2.34 1.38 -2.344 1.372 -2.396C1.356 -2.5 1.348 -2.636 1.348 -2.764C1' +
  '.348 -3.388 1.636 -3.772 1.88 -3.772ZM1.444 -1.048C1.456 -0.972 1.456 -0.976 1.384 -0.952C1.032 -0.832 0.804 -' +
  '0.516 0.804 -0.176C0.804 0.184 0.992 0.44 1.264 0.532C1.296 0.544 1.344 0.556 1.372 0.556C1.404 0.556 1.42 0.5' +
  '36 1.42 0.512C1.42 0.484 1.388 0.472 1.36 0.46C1.192 0.388 1.072 0.216 1.072 0.032C1.072 -0.196 1.228 -0.368 1' +
  '.472 -0.436C1.536 -0.452 1.544 -0.448 1.552 -0.404L1.752 0.788C1.76 0.832 1.756 0.832 1.696 0.844C1.632 0.856 ' +
  '1.552 0.864 1.472 0.864C0.772 0.864 0.32 0.476 0.32 -0.08C0.32 -0.316 0.36 -0.632 0.692 -1.008C0.932 -1.276 1.' +
  '116 -1.424 1.304 -1.576C1.344 -1.608 1.352 -1.604 1.36 -1.56ZM1.72 -0.412C1.712 -0.46 1.716 -0.472 1.764 -0.46' +
  '8C2.088 -0.44 2.356 -0.168 2.356 0.184C2.356 0.436 2.204 0.64 1.98 0.752C1.932 0.776 1.924 0.776 1.916 0.728Z');

// Which systems the bars fall in, and where (for drawing and the playhead).
function layout(width, bars, fifths) {
  const head = k => 4.2 * S + Math.abs(fifths) * 1.05 * S + (k === 0 ? 2.4 * S : 0.6 * S);
  const per = Math.max(1, Math.min(bars, 4, Math.floor((width - head(0) - 4) / BAR_MIN)));
  const systems = [];
  for (let b = 0, k = 0; b < bars; b += per, k++) {
    const n = Math.min(per, bars - b);
    const x0 = head(k);
    const barW = (width - x0 - 4) / per;    // the same bar width on every line
    systems.push({ k, first: b, n, x0, barW, top: k * SYS_H + TOP });
  }
  return systems;
}
const yOf = (sys, step) => sys.top + (TOP_LINE - step) * (S / 2);
// x of 8th q in a bar: room for an accidental on the left, even spacing.
const xIn = (sys, bar, q) => sys.x0 + (bar - sys.first) * sys.barW + 2.2 * S + q * ((sys.barW - 3.2 * S) / EIGHTHS);

// Height the canvas needs for `bars` at this width.
export const staffHeight = (width, bars, fifths) => layout(width, bars, fifths).length * SYS_H + 0.5 * S;

// Draw: opts {bars, fifths, names (bool), pieces (from pieces()), at (8th
// position of the playhead, or null), done (a final double bar)}.
// Returns the playhead's system top (px) so the caller can scroll to it.
export function drawStaff(cv, { bars, fifths, names, pieces: ps = [], at = null, done = false }) {
  const dpr = window.devicePixelRatio || 1;
  const width = cv.clientWidth || 500;
  const height = staffHeight(width, bars, fifths);
  cv.style.height = `${height}px`;
  cv.width = Math.round(width * dpr);
  cv.height = Math.round(height * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, width, height);
  const systems = layout(width, bars, fifths);
  const sysOf = bar => systems.find(sy => bar >= sy.first && bar < sy.first + sy.n);

  for (const sy of systems) drawFrame(g, sy, fifths, sy.first + sy.n === bars && done);

  // Accidentals: as printed — shown when a note differs from what the key
  // or an earlier note in the bar set for that letter and octave.
  const ka = keyAlters(fifths);
  let barState = null, barNo = -1;
  const sp = ps.map(p => (p.rest ? null : spell(p.midi, fifths)));
  ps.forEach((p, i) => {
    if (p.bar !== barNo) { barNo = p.bar; barState = new Map(); }
    if (p.rest || !p.first) return;
    const s = sp[i];
    const k = `${s.letter}:${s.oct}`;
    const cur = barState.has(k) ? barState.get(k) : ka[s.letter];
    p.acc = cur === s.alt ? null : s.alt;
    barState.set(k, s.alt);
  });

  // Beams: the two 8ths of a beat, both notes.
  const beamed = new Set();
  ps.forEach((p, i) => {
    const n = ps[i + 1];
    if (!p.rest && p.dur === 1 && p.pos % 2 === 0 && n && !n.rest && n.dur === 1 && n.bar === p.bar && n.pos === p.pos + 1) {
      beamed.add(i); beamed.add(i + 1);
      const sy = sysOf(p.bar);
      const [a, b] = [sp[i], sp[i + 1]];
      // Stems away from the note farther from the middle line.
      const up = Math.abs(a.step - MID) >= Math.abs(b.step - MID) ? a.step < MID : b.step < MID;
      const xa = xIn(sy, p.bar, p.pos), xb = xIn(sy, n.bar, n.pos);
      const ya = yOf(sy, a.step), yb = yOf(sy, b.step);
      const sx = up ? 0.62 * S : -0.62 * S;
      // A flat beam 3.5 spaces past the note nearest it, kept clear of the other.
      const yBeam = up ? Math.min(ya, yb) - 3.5 * S : Math.max(ya, yb) + 3.5 * S;
      g.strokeStyle = INK; g.lineWidth = 1.3;
      for (const [x, y] of [[xa, ya], [xb, yb]]) { g.beginPath(); g.moveTo(x + sx, y); g.lineTo(x + sx, yBeam); g.stroke(); }
      g.fillStyle = INK;
      g.fillRect(xa + sx - 0.6, up ? yBeam : yBeam - 0.5 * S, xb - xa + 1.2, 0.5 * S);
    }
  });

  ps.forEach((p, i) => {
    const sy = sysOf(p.bar);
    if (!sy) return;
    const whole = p.dur === EIGHTHS;
    const x = whole ? sy.x0 + (p.bar - sy.first + 0.5) * sy.barW - 0.6 * S : xIn(sy, p.bar, p.pos);
    if (p.rest) { drawRest(g, sy, x, p.dur); return; }
    const s = sp[i];
    const y = yOf(sy, s.step);
    g.strokeStyle = LINE; g.lineWidth = 1.2;
    // Ledger lines, below (C4 and down) and above (A5 and up).
    for (let st = 28; st >= s.step; st -= 2) hLine(g, x - 1.05 * S, x + 1.05 * S, yOf(sy, st));
    for (let st = 40; st <= s.step; st += 2) hLine(g, x - 1.05 * S, x + 1.05 * S, yOf(sy, st));
    if (p.acc !== null && p.acc !== undefined) {
      g.fillStyle = INK; g.font = accFont(2.2); g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(ACC[p.acc], x - 1.55 * S, y + (p.acc < 0 ? -0.35 * S : 0));
    }
    const open = p.dur >= 4;
    drawHead(g, x, y, open);
    if ([3, 6].includes(p.dur)) {           // the dot, in a space
      g.beginPath();
      g.arc(x + 1.25 * S, s.step % 2 === 0 ? y - S / 2 : y, 0.2 * S, 0, 2 * Math.PI);
      g.fillStyle = INK; g.fill();
    }
    const up = s.step < MID;
    if (!whole && !beamed.has(i)) {
      const sx = up ? 0.62 * S : -0.62 * S;
      const yEnd = up ? y - 3.5 * S : y + 3.5 * S;
      g.strokeStyle = INK; g.lineWidth = 1.3;
      g.beginPath(); g.moveTo(x + sx, y); g.lineTo(x + sx, yEnd); g.stroke();
      if (p.dur === 1) drawFlag(g, x + sx, yEnd, up);
    }
    // A tie to the next piece: under the heads when stems are up, over when down.
    const n = ps[i + 1];
    if (p.tie && n) {
      const ny = sysOf(n.bar);
      const x2 = ny === sy ? (n.dur === EIGHTHS ? sy.x0 + (n.bar - sy.first + 0.5) * sy.barW - 0.6 * S : xIn(sy, n.bar, n.pos)) - 0.7 * S
                           : sy.x0 + sy.n * sy.barW;         // to the line's end; it carries on below
      drawTie(g, x + 0.7 * S, x2, y + (up ? 0.9 * S : -0.9 * S), up);
    }
    if (names && p.first) {
      g.fillStyle = NAME; g.font = "700 12px 'WSymbols', system-ui, sans-serif"; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.fillText(s.name, x, yOf(sy, 30) + 4.4 * S);
    }
  });

  if (at === null) return null;
  const bar = Math.min(bars - 1, Math.floor(at / EIGHTHS));
  const sy = sysOf(bar);
  const q = at - bar * EIGHTHS;
  const x = xIn(sy, bar, q) - 0.4 * S;
  g.strokeStyle = HEAD_NOW; g.lineWidth = 2;
  g.beginPath(); g.moveTo(x, yOf(sy, 40)); g.lineTo(x, yOf(sy, 28)); g.stroke();
  return sy.top - TOP;
}

function hLine(g, x1, x2, y) { g.beginPath(); g.moveTo(x1, y); g.lineTo(x2, y); g.stroke(); }

// Five lines, the clef, the key signature, 4/4 on the first line, bar lines.
function drawFrame(g, sy, fifths, final) {
  const right = sy.x0 + sy.n * sy.barW;
  g.strokeStyle = LINE; g.lineWidth = 1;
  for (let st = 30; st <= TOP_LINE; st += 2) hLine(g, 4, right, yOf(sy, st));
  // Clef: its curl round the G line.
  g.save();
  g.translate(4 + 0.6 * S, yOf(sy, 32));
  g.scale(S, S);
  g.fillStyle = INK;
  g.fill(CLEF);
  g.restore();
  // Key signature, in the usual places.
  const sharps = [38, 35, 39, 36, 33, 37, 34], flats = [34, 37, 33, 36, 32, 35, 31];
  g.fillStyle = INK; g.font = accFont(2.3); g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let i = 0; i < Math.abs(fifths); i++) {
    const st = (fifths > 0 ? sharps : flats)[i];
    g.fillText(fifths > 0 ? '♯' : '♭', 4 + 4.2 * S + i * 1.05 * S, yOf(sy, st) + (fifths < 0 ? -0.35 * S : 0));
  }
  if (sy.k === 0) {
    g.font = `800 ${2.3 * S}px Georgia, serif`;
    const x = 4 + 4.2 * S + Math.abs(fifths) * 1.05 * S + 0.9 * S;
    g.fillText('4', x, yOf(sy, 36) + 0.1 * S);
    g.fillText('4', x, yOf(sy, 32) + 0.1 * S);
  }
  // Bar lines; the take's end a double bar.
  g.strokeStyle = LINE;
  for (let b = 1; b <= sy.n; b++) {
    const x = sy.x0 + b * sy.barW;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, yOf(sy, TOP_LINE)); g.lineTo(x, yOf(sy, 30)); g.stroke();
  }
  if (final) {
    g.lineWidth = 3.5;
    g.beginPath(); g.moveTo(right - 2, yOf(sy, TOP_LINE)); g.lineTo(right - 2, yOf(sy, 30)); g.stroke();
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(right - 6.5, yOf(sy, TOP_LINE)); g.lineTo(right - 6.5, yOf(sy, 30)); g.stroke();
  }
}

// A notehead: a slanted oval, filled, or open for halves and wholes.
function drawHead(g, x, y, open) {
  g.save();
  g.translate(x, y);
  g.rotate(-0.35);
  g.beginPath();
  g.ellipse(0, 0, 0.66 * S, 0.45 * S, 0, 0, 2 * Math.PI);
  g.fillStyle = INK;
  g.fill();
  if (open) {
    g.beginPath();
    g.ellipse(0, 0, 0.42 * S, 0.2 * S, -0.25, 0, 2 * Math.PI);
    g.fillStyle = '#141414';
    g.fill();
  }
  g.restore();
}

// An 8th's flag from the stem's end, curling down (stem up) or up.
function drawFlag(g, x, y, up) {
  const d = up ? 1 : -1;
  g.beginPath();
  g.moveTo(x, y);
  g.bezierCurveTo(x + 0.2 * S, y + d * 1.1 * S, x + 1.4 * S, y + d * 1.4 * S, x + 1.0 * S, y + d * 2.8 * S);
  g.bezierCurveTo(x + 1.2 * S, y + d * 1.8 * S, x + 0.3 * S, y + d * 1.4 * S, x, y + d * 1.2 * S);
  g.closePath();
  g.fillStyle = INK;
  g.fill();
}

function drawTie(g, x1, x2, y, below) {
  const d = below ? 1 : -1;
  const mx = (x1 + x2) / 2;
  g.beginPath();
  g.moveTo(x1, y);
  g.quadraticCurveTo(mx, y + d * 1.1 * S, x2, y);
  g.quadraticCurveTo(mx, y + d * 0.75 * S, x1, y);
  g.fillStyle = INK;
  g.fill();
}

// Rests by length: whole (hangs from the 4th line), half (sits on the
// middle line), quarter, 8th.
function drawRest(g, sy, x, dur) {
  g.fillStyle = INK; g.strokeStyle = INK;
  const mid = yOf(sy, MID);
  if (dur >= 8) { g.fillRect(x - 0.6 * S, yOf(sy, 36), 1.3 * S, 0.5 * S); return; }
  if (dur >= 4) { g.fillRect(x - 0.6 * S, mid - 0.5 * S, 1.3 * S, 0.5 * S); return; }
  g.save();
  g.translate(x, mid);
  g.scale(S, S);
  g.lineCap = 'round'; g.lineJoin = 'round';
  if (dur >= 2) {
    g.lineWidth = 0.3;
    g.beginPath();
    g.moveTo(-0.3, -1.6); g.lineTo(0.35, -0.8); g.lineTo(-0.25, -0.1); g.lineTo(0.35, 0.6);
    g.bezierCurveTo(-0.3, 0.35, -0.45, 1.05, 0.05, 1.45);
    g.stroke();
  } else {
    g.beginPath(); g.arc(-0.25, -0.6, 0.3, 0, 2 * Math.PI); g.fill();
    g.lineWidth = 0.17;
    g.beginPath(); g.moveTo(-0.3, -0.35); g.quadraticCurveTo(0.2, -0.3, 0.45, -0.85); g.lineTo(-0.05, 1.0); g.stroke();
  }
  g.restore();
}
