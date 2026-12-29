// Taken from v1 (public/js/music.js, as of 2166337) on 2026-12-21: v2's own copy.
// v1 is a museum — v2 copies from it and never imports or edits it
// (CLAUDE.md "V2 is V2"). Change this copy freely; v1's stays as it is.
// Musical constants and pitch helpers. Conventions from
// docs/handover/SOLVED.md — arrived at by ear, don't change casually.
//
// Pitch spaces: WRITTEN is what the player reads and fingers; CONCERT is
// what sounds. Calibration stores `calib`, the MIDI pitch class the horn
// sends for a fingered written C. Because the horn transmits the pitch its
// current voice actually sounds, written + calib = concert, for any voice.

// Spelling chosen by the player: sharps for the two lower black keys,
// flats for the three upper. Indexed by pitch class. These name the KEYS and
// ROOTS, and a note with no chord round it; a note OF a chord or a scale is
// `spell`'s.
export const NOTES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

// Quality ids in display order. Always iterate this, never Object.keys:
// JS puts integer-like keys ("7") first, which scrambled every list.
export const QUALITY_ORDER = ['maj7', '7', 'm7', 'm7b5'];

// Symbols for plain-text contexts (labels, chips): a real minus sign, since
// the chord symbol's hyphen only looks right in the Real Book font.
export const QUALITY_TEXT = { maj7: '△', '7': '7', m7: '−', m7b5: 'ø' };

// Words for level names, where a symbol next to degree numbers is ambiguous
// ("7 3 5 7").
export const QUALITY_NAME = { maj7: 'Major', '7': 'Dominant', m7: 'Minor', m7b5: 'Half-dim' };

// Chord qualities with their symbols as displayed in chord symbols.
export const QUALITIES = {
  maj7: '△',
  '7': '7',
  m7: '-',     // hyphen: drawn by the Real Book font as a short slanted stroke
  m7b5: 'ø',
};

// Semitones above the root (SOLVED.md). Degrees are plain numbers; the
// quality does the work (the 3 of C− is E♭ and is still "3"; the 5 of Cø is
// G♭, still "5"; ø takes ♭13, still "13"). Only b9 #9 #11 are named as
// alterations, because those are choices on a chart.
export const DEG_SEMI = {
  maj7: { 1: 0, 3: 4, 5: 7, 7: 11, 9: 2, 11: 5, 13: 9, b9: 1, '#9': 3, '#11': 6 },
  '7': { 1: 0, 3: 4, 5: 7, 7: 10, 9: 2, 11: 5, 13: 9, b9: 1, '#9': 3, '#11': 6 },
  m7: { 1: 0, 3: 3, 5: 7, 7: 10, 9: 2, 11: 5, 13: 9, b9: 1, '#9': 3, '#11': 6 },
  m7b5: { 1: 0, 3: 3, 5: 6, 7: 10, 9: 2, 11: 5, 13: 8, b9: 1, '#9': 3, '#11': 6 },
};

// Degree ids in display order, and how they're written.
export const DEGREES = ['3', '5', '7', '9', '11', '13', 'b9', '#9', '#11'];
export const degreeLabel = d => d.replace('b', '♭').replace('#', '♯');

// Degrees that make musical sense to ask per quality. The natural 11 on △
// and 7 is in the table but never asked ("nobody wants that sound"); the
// alterations belong to the dominant, plus ♯11 (lydian) on △.
export const VALID_DEGREES = {
  maj7: ['3', '5', '7', '9', '13', '#11'],
  '7': ['3', '5', '7', '9', '13', 'b9', '#9', '#11'],
  m7: ['3', '5', '7', '9', '11', '13'],
  m7b5: ['3', '5', '7', '9', '11', '13'],
};

// The chord voicing, semitones from the root (audio.js plays the close 1-3-5-7): bass root an octave down, close
// 1-3-5-7, then the 3rd and 7th doubled an octave up. Pure chord tones;
// extensions were tried and rejected as muddy.
export const VOICING = {
  maj7: [-12, 0, 4, 7, 11, 16, 23],
  '7': [-12, 0, 4, 7, 10, 16, 22],
  m7: [-12, 0, 3, 7, 10, 15, 22],
  m7b5: [-12, 0, 3, 6, 10, 15, 22],
};

// Pitch class 0–11 for any integer.
export const pc = n => ((n % 12) + 12) % 12;

// Written pitch class of a raw MIDI note from the horn.
export const writtenPc = (midi, calib) => pc(midi - calib);

// Concert pitch class of a written pitch class.
export const concertPc = (written, calib) => pc(written + calib);

// Scales (E1), as semitone steps above the root with their degree labels.
// Pentatonic = major pentatonic (minor pentatonic is its mode from the 6).
export const SCALES = {
  major: { name: 'Major', steps: [0, 2, 4, 5, 7, 9, 11], degrees: ['1', '2', '3', '4', '5', '6', '7'] },
  penta: { name: 'Pentatonic', steps: [0, 2, 4, 7, 9], degrees: ['1', '2', '3', '5', '6'] },
  // Arpeggios (F1): the chord tones as a "scale", so the scales runner can
  // play them; `chord` names the quality for the chord symbol.
  'arp-maj7': { name: 'Major 7', chord: 'maj7', steps: [0, 4, 7, 11], degrees: ['1', '3', '5', '7'] },
  'arp-7': { name: 'Dominant 7', chord: '7', steps: [0, 4, 7, 10], degrees: ['1', '3', '5', '7'] },
  'arp-m7': { name: 'Minor 7', chord: 'm7', steps: [0, 3, 7, 10], degrees: ['1', '3', '5', '7'] },
  'arp-m7b5': { name: 'Half-diminished', chord: 'm7b5', steps: [0, 3, 6, 10], degrees: ['1', '3', '5', '7'] },
};

// The saxophone's written range, low B♭ to high F♯ (MIDI numbers of the
// WRITTEN pitch; middle-of-the-staff C = C5 = 72).
export const SAX_RANGE = { low: 58, high: 90 };
// The horn's MIDDLE, low C (C4) to high D (D6), written. Outside it are the
// extremes — low B♭ B, high E♭ E F F♯: played, judged, recorded and shown
// everywhere (the range map shades them), but a miss there never stops a
// run, never makes it unclean and never holds the tempo back — master the
// middle first, work the extremes after (boss, 2026-09-26, after Chad LB;
// widened to every mode and game and the top edge set at high D,
// 2026-09-27).
export const HORN_MIDDLE = { low: 60, high: 86 };
export const inMiddle = w => w >= HORN_MIDDLE.low && w <= HORN_MIDDLE.high;
export const WRITTEN_MIDDLE_C = 72;

// A note by its place in the chord or scale (boss, 2026-12-24: his names for
// the keys mustn't name the answers): the 3 of E is three letters up, G♯, not
// A♭; the 7 of A♭7 is G♭, not F♯. `number`: its degree, 1–13, which gives the
// letter; the pitch gives the ♯ or ♭. Only a black key has two names to choose
// from: a white one is always plain (his convention, 2026-12-25), C♯'s 3 is F,
// not E♯, A♭−'s is B, not C♭. No double sharps or flats either.
const LETTERS = 'CDEFGAB', NATURAL = [0, 2, 4, 5, 7, 9, 11];
export function spell(root, semis, number) {
  const i = (LETTERS.indexOf(NOTES[root][0]) + number - 1) % 7, note = pc(root + semis);
  if (NATURAL.includes(note)) return NOTES[note];
  const off = pc(note - NATURAL[i] + 6) - 6;
  return Math.abs(off) > 1 ? NOTES[note] : LETTERS[i] + ['♭', '', '♯'][off + 1];
}
export const spellDegree = (root, quality, degree) => spell(root, DEG_SEMI[quality][degree], Number(degree.replace(/\D/g, '')));

// Name + octave of a written MIDI note, e.g. 58 → "B♭3".
export const noteName = w => `${NOTES[pc(w)]}${Math.floor(w / 12) - 1}`;
