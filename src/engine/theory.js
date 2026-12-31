
/* ============================================================
   MUSIC THEORY ENGINE
   ============================================================ */

const SEMIS = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

// Which family does a quality belong to? Extensions are color; the
// family is the harmonic identity. Dm, Dm7, Dm9, Dm11 are all "min".
const QUALITY_FAMILY = {
  // major-third chords — sevenths and tensions are color, not identity,
  // so Dm–G–C and Dm7–G7–Cmaj7 land on the same family signature
  maj:'maj', maj7:'maj', maj9:'maj', maj13:'maj', '6':'maj', '6/9':'maj',
  add9:'maj', add11:'maj', '5':'maj',
  '7':'maj', '9':'maj', '11':'maj', '13':'maj', '7b9':'maj', '7#9':'maj',
  '7b5':'maj', '7#5':'maj', '7#11':'maj', aug7:'maj',
  min:'min', min7:'min', m6:'min', m9:'min', m11:'min', m13:'min',
  madd9:'min', mMaj7:'min',
  dim:'dim', dim7:'dim', m7b5:'dim',
  aug:'aug',
  sus2:'sus', sus4:'sus', '7sus4':'sus',
};
function qualityFamily(q) { return QUALITY_FAMILY[q] || 'maj'; }

// Modular pitch-class arithmetic (pc() above parses note NAMES — different job)
const mod12 = (n) => ((n % 12) + 12) % 12;

// Effective beats for a chord. Returns null if no timing info exists.
function effectiveBeats(chord, defaultBeats) {
  if (chord.beats !== undefined && chord.beats !== null) return chord.beats;
  if (defaultBeats !== undefined && defaultBeats !== null) return defaultBeats;
  return null;
}

const FLAT_NAMES = { 'C#':'Db','D#':'Eb','F#':'Gb','G#':'Ab','A#':'Bb' };
const DISPLAY = (n, preferFlat=false) => {
  if (preferFlat && FLAT_NAMES[n]) return FLAT_NAMES[n].replace('b','♭');
  return n.replace('#','♯').replace('b','♭');
};
const pc = (n) => {
  const cleaned = n.replace('♯','#').replace('♭','b');
  const map = { 'Db':1,'Eb':3,'Gb':6,'Ab':8,'Bb':10,'Cb':11,'Fb':4,
                'C':0,'C#':1,'D':2,'D#':3,'E':4,'F':5,'F#':6,'G':7,'G#':8,'A':9,'A#':10,'B':11 };
  return map[cleaned];
};

// Chord qualities: relative semitones from root
const QUALITIES = {
  // ----- triads -----
  'maj':    { intervals: [0,4,7],         symbol: '',       name: 'major' },
  'min':    { intervals: [0,3,7],         symbol: 'm',      name: 'minor' },
  'dim':    { intervals: [0,3,6],         symbol: '°',      name: 'diminished' },
  'aug':    { intervals: [0,4,8],         symbol: '+',      name: 'augmented' },
  'sus2':   { intervals: [0,2,7],         symbol: 'sus2',   name: 'suspended 2' },
  'sus4':   { intervals: [0,5,7],         symbol: 'sus4',   name: 'suspended 4' },
  '5':      { intervals: [0,7],           symbol: '5',      name: 'power chord' },
  // ----- 6ths -----
  '6':      { intervals: [0,4,7,9],       symbol: '6',      name: 'major 6' },
  'm6':     { intervals: [0,3,7,9],       symbol: 'm6',     name: 'minor 6' },
  '6/9':    { intervals: [0,4,7,9,2],     symbol: '6/9',    name: 'six-nine' },
  // ----- 7ths -----
  '7':      { intervals: [0,4,7,10],      symbol: '7',      name: 'dominant 7' },
  'maj7':   { intervals: [0,4,7,11],      symbol: 'maj7',   name: 'major 7' },
  'min7':   { intervals: [0,3,7,10],      symbol: 'm7',     name: 'minor 7' },
  'mMaj7':  { intervals: [0,3,7,11],      symbol: 'mMaj7',  name: 'minor-major 7' },
  'm7b5':   { intervals: [0,3,6,10],      symbol: 'm7♭5',   name: 'half-diminished' },
  'dim7':   { intervals: [0,3,6,9],       symbol: '°7',     name: 'diminished 7' },
  '7sus4':  { intervals: [0,5,7,10],      symbol: '7sus4',  name: 'dominant 7 sus4' },
  'aug7':   { intervals: [0,4,8,10],      symbol: '+7',     name: 'augmented 7' },
  // ----- adds (no 7th) -----
  'add9':   { intervals: [0,4,7,2],       symbol: 'add9',   name: 'add 9' },
  'madd9':  { intervals: [0,3,7,2],       symbol: 'm(add9)',name: 'minor add 9' },
  'add11':  { intervals: [0,4,7,5],       symbol: 'add11',  name: 'add 11' },
  // ----- 9ths (with 7th implied) -----
  '9':      { intervals: [0,4,7,10,2],    symbol: '9',      name: 'dominant 9' },
  'maj9':   { intervals: [0,4,7,11,2],    symbol: 'maj9',   name: 'major 9' },
  'm9':     { intervals: [0,3,7,10,2],    symbol: 'm9',     name: 'minor 9' },
  '7b9':    { intervals: [0,4,7,10,1],    symbol: '7♭9',    name: 'dominant 7 ♭9' },
  '7#9':    { intervals: [0,4,7,10,3],    symbol: '7♯9',    name: 'dominant 7 ♯9' },
  '7b5':    { intervals: [0,4,6,10],      symbol: '7♭5',    name: 'dominant 7 ♭5' },
  '7#5':    { intervals: [0,4,8,10],      symbol: '7♯5',    name: 'dominant 7 ♯5' },
  // ----- 11ths -----
  '11':     { intervals: [0,7,10,2,5],    symbol: '11',     name: 'dominant 11' },
  'm11':    { intervals: [0,3,7,10,2,5],  symbol: 'm11',    name: 'minor 11' },
  '7#11':   { intervals: [0,4,7,10,6],    symbol: '7♯11',   name: 'dominant 7 ♯11' },
  // ----- 13ths -----
  '13':     { intervals: [0,4,7,10,2,9],  symbol: '13',     name: 'dominant 13' },
  'maj13':  { intervals: [0,4,7,11,2,9],  symbol: 'maj13',  name: 'major 13' },
  'm13':    { intervals: [0,3,7,10,2,9],  symbol: 'm13',    name: 'minor 13' },
};

// Quality groups for the dropdown UI — keeps related qualities together
const QUALITY_GROUPS = [
  { label: 'triads',    keys: ['maj','min','dim','aug','sus2','sus4','5'] },
  { label: '6ths',      keys: ['6','m6','6/9'] },
  { label: '7ths',      keys: ['7','maj7','min7','mMaj7','m7b5','dim7','7sus4','aug7'] },
  { label: 'adds',      keys: ['add9','madd9','add11'] },
  { label: '9ths',      keys: ['9','maj9','m9','7b9','7#9','7b5','7#5'] },
  { label: '11/13ths',  keys: ['11','m11','7#11','13','maj13','m13'] },
];

// Major scale — degree to semitones from root
const MAJOR_SCALE = [0,2,4,5,7,9,11];
const NATURAL_MINOR_SCALE = [0,2,3,5,7,8,10];

/* Modal scales — Phase 2. Mixolydian (major with ♭7) and Dorian (minor
   with raised 6) are first-class citizens: the modes that actually carry
   rock, folk, jam, and modal-jazz harmony. G–F–C–G is G Mixolydian, not
   "C major that keeps landing on the wrong chord." */
const MODAL_SCALES = {
  major: MAJOR_SCALE,
  minor: NATURAL_MINOR_SCALE,
  mixolydian: [0,2,4,5,7,9,10],
  dorian:     [0,2,3,5,7,9,10],
};

// Key signatures: which letters/accidentals to prefer
const ALL_MAJOR_KEYS = [
  { tonic: 0,  flats: false, name: 'C' },
  { tonic: 7,  flats: false, name: 'G' },
  { tonic: 2,  flats: false, name: 'D' },
  { tonic: 9,  flats: false, name: 'A' },
  { tonic: 4,  flats: false, name: 'E' },
  { tonic: 11, flats: false, name: 'B' },
  { tonic: 6,  flats: true,  name: 'G♭' },
  { tonic: 1,  flats: true,  name: 'D♭' },
  { tonic: 8,  flats: true,  name: 'A♭' },
  { tonic: 3,  flats: true,  name: 'E♭' },
  { tonic: 10, flats: true,  name: 'B♭' },
  { tonic: 5,  flats: true,  name: 'F' },
];

// All minor keys (natural minor)
const ALL_MINOR_KEYS = ALL_MAJOR_KEYS.map(k => ({
  tonic: (k.tonic + 9) % 12, // relative minor is 3 semitones down / 9 up
  flats: k.flats,
  name: noteAt((k.tonic + 9) % 12, k.flats),
  mode: 'minor',
}));

/* Modal key candidates. Spelling preference (♯/♭) inherits from the
   relative major, since the mode shares that key signature. */
const ALL_MODAL_KEYS = [];
for (const k of ALL_MAJOR_KEYS) {
  const mixTonic = (k.tonic + 7) % 12;   // 5̂ of the major key → its Mixolydian
  ALL_MODAL_KEYS.push({ tonic: mixTonic, flats: k.flats, name: noteAt(mixTonic, k.flats), mode: 'mixolydian' });
  const dorTonic = (k.tonic + 2) % 12;   // 2̂ of the major key → its Dorian
  ALL_MODAL_KEYS.push({ tonic: dorTonic, flats: k.flats, name: noteAt(dorTonic, k.flats), mode: 'dorian' });
}

function noteAt(semi, preferFlat=false) {
  const sharp = SEMIS[semi];
  if (preferFlat && FLAT_NAMES[sharp]) return FLAT_NAMES[sharp];
  return sharp;
}

function keyScaleNotes(tonic, mode='major') {
  const scale = MODAL_SCALES[mode] || MAJOR_SCALE;
  return scale.map(s => (tonic + s) % 12);
}

// Parse a chord string like "Am", "C#7", "Dbmaj7"
// Map of quality aliases — every way someone might type a quality.
// Order doesn't matter; we'll try by descending length (longest first) to avoid
// "m" eating the "m" in "maj7", etc.
const QUALITY_ALIASES = {
  // triads
  '': 'maj', 'maj': 'maj', 'M': 'maj', 'major': 'maj', 'Maj': 'maj',
  'm': 'min', 'min': 'min', '-': 'min', 'minor': 'min',
  'dim': 'dim', '°': 'dim', 'o': 'dim',
  'aug': 'aug', '+': 'aug',
  'sus2': 'sus2',
  'sus4': 'sus4', 'sus': 'sus4',
  '5': '5',
  // 6
  '6': '6',
  'm6': 'm6', 'min6': 'm6', '-6': 'm6',
  '6/9': '6/9', '69': '6/9', '6add9': '6/9',
  // 7
  '7': '7', 'dom7': '7',
  'maj7': 'maj7', 'M7': 'maj7', 'Δ': 'maj7', 'Δ7': 'maj7', 'ma7': 'maj7',
  'm7': 'min7', 'min7': 'min7', '-7': 'min7',
  'mMaj7': 'mMaj7', 'mM7': 'mMaj7', 'minMaj7': 'mMaj7', 'm(maj7)': 'mMaj7',
  'm7b5': 'm7b5', 'm7♭5': 'm7b5', 'ø': 'm7b5', 'ø7': 'm7b5', 'half-dim': 'm7b5',
  'dim7': 'dim7', '°7': 'dim7', 'o7': 'dim7',
  '7sus4': '7sus4', '7sus': '7sus4',
  '+7': 'aug7', 'aug7': 'aug7', '7#5': '7#5', '7♯5': '7#5', '7+5': '7#5',
  // adds (no 7th)
  'add9': 'add9', 'add2': 'add9',
  'm(add9)': 'madd9', 'madd9': 'madd9', 'min(add9)': 'madd9',
  'add11': 'add11', 'add4': 'add11',
  // 9
  '9': '9',
  'maj9': 'maj9', 'M9': 'maj9', 'Δ9': 'maj9',
  'm9': 'm9', 'min9': 'm9', '-9': 'm9',
  '7b9': '7b9', '7♭9': '7b9',
  '7#9': '7#9', '7♯9': '7#9',
  '7b5': '7b5', '7♭5': '7b5',
  // 11/13
  '11': '11',
  'm11': 'm11', 'min11': 'm11',
  '7#11': '7#11', '7♯11': '7#11',
  '13': '13',
  'maj13': 'maj13', 'M13': 'maj13',
  'm13': 'm13', 'min13': 'm13',
};

// Parse a chord string. Handles:
//   - root: A-G with optional # / ♯ / b / ♭
//   - quality: any alias from QUALITY_ALIASES
//   - parentheses: F(add9) → Fadd9, C(sus4) → Csus4 (parens stripped)
//   - slash chord: D/F#  or  Eb/Bb  → bass note stored separately
function parseChord(str) {
  if (!str) return null;
  let s = str.trim();
  // Normalize unicode flat/sharp first
  s = s.replace(/♯/g, '#').replace(/♭/g, 'b');
  // Remove parens around extensions: F(add9) → Fadd9
  s = s.replace(/\(/g, '').replace(/\)/g, '');

  // Match root note + accidental
  const rootMatch = s.match(/^([A-Ga-g])([#b]?)(.*)$/);
  if (!rootMatch) return null;
  const rootLetter = rootMatch[1].toUpperCase();
  const rootAccidental = rootMatch[2] || '';
  const rootStr = rootLetter + rootAccidental;
  const rootPc = pc(rootStr);
  if (rootPc === undefined) return null;

  let rest = rootMatch[3];

  // Detect slash chord — bass note appears AFTER the quality, separated by /.
  // But "6/9" is a quality, not a slash — so we only treat / as a slash if what
  // follows is a note (letter A-G), not a digit.
  let bass = null;
  let bassName = null;
  // Find the LAST slash followed by a note letter
  const slashMatch = rest.match(/^(.*)\/([A-Ga-g][#b]?)$/);
  if (slashMatch) {
    rest = slashMatch[1];
    bassName = slashMatch[2][0].toUpperCase() + (slashMatch[2].slice(1) || '');
    bass = pc(bassName);
  }

  // Now resolve quality from `rest`. Try longest aliases first.
  rest = rest.trim();
  let qual = null;
  if (QUALITY_ALIASES[rest] !== undefined) {
    qual = QUALITY_ALIASES[rest];
  } else {
    // try case variations
    const lowered = rest.toLowerCase();
    for (const alias of Object.keys(QUALITY_ALIASES)) {
      if (alias.toLowerCase() === lowered) {
        qual = QUALITY_ALIASES[alias];
        break;
      }
    }
  }
  if (qual === null) return null;

  return {
    root: rootPc,
    quality: qual,
    rootName: rootStr,
    ...(bass !== null && { bass, bassName }),
  };
}

function buildChord(rootPc, quality) {
  const q = QUALITIES[quality];
  if (!q) return [rootPc]; // safety fallback
  return q.intervals.map(i => (rootPc + i) % 12);
}

// Build chord notes including bass note (for playback / piano lighting)
function buildChordWithBass(chord) {
  const notes = buildChord(chord.root, chord.quality);
  if (chord.bass !== undefined && chord.bass !== null && !notes.includes(chord.bass)) {
    return [chord.bass, ...notes];
  }
  return notes;
}

// Piano captures store the keys actually played, including doublings and
// omissions. Typed chords and older saves still use a generated voicing.
function hasVoicing({ voicing, root, bass }) {
  if (!Array.isArray(voicing) || voicing.length < 2 || voicing.length > 36 ||
      !voicing.every((n, i) => Number.isInteger(n) && n >= 21 && n <= 108 &&
        (i === 0 || n > voicing[i - 1]))) return false;
  const pcs = new Set(voicing.map(mod12));
  return voicing[voicing.length - 1] - voicing[0] <= 35 && pcs.size >= 2 &&
    pcs.has(root) && mod12(voicing[0]) === (bass ?? root);
}

function chordMidiNotes(chord, octave=4) {
  if (hasVoicing(chord)) return [...chord.voicing];
  const pitches = buildChord(chord.root, chord.quality);
  let oct = octave;
  const notes = pitches.map((p, i) => {
    if (i && p < pitches[i - 1]) oct++;
    return p + (oct + 1) * 12;
  });
  // Keep high extensions in view. A slash bass goes below the root octave.
  if (chord.bass != null) notes.push(chord.bass + octave * 12);
  return Math.max(...notes) > 83 && octave > 3 ? notes.map(n => n - 12) : notes;
}

function midiToName(m) { return SEMIS[mod12(m)] + (Math.floor(m / 12) - 1); }

function transposeChord(chord, steps) {
  // Discard spelling tied to the old key. Move the entire hand together
  // by an octave if necessary at the ends of an 88-key piano.
  const { rootName, bassName, voicing, ...rest } = chord;
  const out = { ...rest, root: mod12(chord.root + steps) };
  if (chord.bass != null) out.bass = mod12(chord.bass + steps);
  if (hasVoicing(chord)) {
    const low = voicing[0] + steps, high = voicing[voicing.length - 1] + steps;
    const shift = steps + 12 * (low < 21 ? Math.ceil((21 - low) / 12)
      : high > 108 ? -Math.ceil((high - 108) / 12) : 0);
    out.voicing = voicing.map(n => n + shift);
  }
  return out;
}

// Which accidental should THIS chord use? The spelling you typed wins:
// "Eb" stays E♭ and "D#" stays D♯ regardless of what key gets detected.
// Chords without a typed spelling fall back to the key's preference.
function chordAccidentalPref(chord, fallback=false) {
  const typed = (chord.rootName || '') + (chord.bassName || '');
  if (typed.includes('b')) return true;   // lowercase b = flat accidental
  if (typed.includes('#')) return false;
  return fallback;
}

function chordDisplayName(chord, preferFlat=false) {
  const pf = chordAccidentalPref(chord, preferFlat);
  const q = QUALITIES[chord.quality];
  const rootStr = (chord.rootName || noteAt(chord.root, pf)).replace('#','♯').replace('b','♭');
  let name = rootStr + (q ? q.symbol : '');
  if (chord.bass !== undefined && chord.bass !== null) {
    const bassStr = (chord.bassName || noteAt(chord.bass, pf)).replace('#','♯').replace('b','♭');
    name += '/' + bassStr;
  }
  return name;
}

function chordNoteNames(chord, preferFlat=false) {
  const pf = chordAccidentalPref(chord, preferFlat);
  const q = QUALITIES[chord.quality];
  const rootStr = chord.rootName || noteAt(chord.root, pf);
  const letterIdx = LETTERS.indexOf(rootStr[0].toUpperCase());
  const names = [];
  if (q && letterIdx !== -1) {
    // Spell every chord tone by interval above the root — the way notation works
    for (const iv of q.intervals) {
      const n = spellNote(letterIdx, chord.root, iv, chord.quality);
      names.push(n !== null ? n : noteAt((chord.root + iv) % 12, pf).replace('#','♯').replace('b','♭'));
    }
  } else {
    buildChord(chord.root, chord.quality).forEach(p =>
      names.push(noteAt(p, pf).replace('#','♯').replace('b','♭')));
  }
  // Slash bass — honor typed spelling if present
  if (chord.bass !== undefined && chord.bass !== null && !buildChord(chord.root, chord.quality).includes(chord.bass)) {
    const bassStr = chord.bassName
      ? chord.bassName.replace('#','♯').replace('b','♭')
      : noteAt(chord.bass, pf).replace('#','♯').replace('b','♭');
    names.unshift(bassStr);
  }
  return names;
}

/* ----- Interval-correct note spelling -----
   Chords are stored as pitch classes (E♭ and D♯ are both 3), so spelling
   is a display decision. Proper spelling follows letter intervals: a third
   above G is some kind of B (B♭ in Gm), never any kind of A. */
const LETTERS = ['C','D','E','F','G','A','B'];
const LETTER_PCS = [0,2,4,5,7,9,11];

// How many letter steps an interval spans. Defaults follow the common
// chord-tone reading; exceptions handle altered tensions.
function intervalLetterSteps(interval, quality) {
  if (interval === 6 && quality.includes('#11')) return 3;                       // aug 4th
  if (interval === 8 && (quality === 'aug' || quality === 'aug7' || quality === '7#5')) return 4; // aug 5th
  if (interval === 3 && quality === '7#9') return 1;                             // aug 9th
  if (interval === 9 && quality === 'dim7') return 6;                            // dim 7th
  const DEFAULT = {0:0, 1:1, 2:1, 3:2, 4:2, 5:3, 6:4, 7:4, 8:5, 9:5, 10:6, 11:6};
  return DEFAULT[interval];
}

function spellNote(rootLetterIdx, rootPc, interval, quality) {
  const steps = intervalLetterSteps(interval, quality);
  if (steps === undefined) return null;
  const letterIdx = (rootLetterIdx + steps) % 7;
  const targetPc = (rootPc + interval) % 12;
  let delta = targetPc - LETTER_PCS[letterIdx];
  if (delta > 6) delta -= 12;
  if (delta < -6) delta += 12;
  if (Math.abs(delta) > 2) return null; // absurd spelling — let caller fall back
  const acc = delta === -2 ? '𝄫' : delta === -1 ? '♭' : delta === 1 ? '♯' : delta === 2 ? '𝄪' : '';
  return LETTERS[letterIdx] + acc;
}

// Roman numeral of a chord in a given key
function romanNumeral(chord, keyTonic, mode='major') {
  const interval = (chord.root - keyTonic + 12) % 12;

  /* Relative-to-major convention: the degree name comes from the chord's
     interval above the tonic, with ♭/♯ marking departures from the major
     scale. Works uniformly for every mode and matches the labels used in
     the suggestion engine (♭III, ♭VI, ♭VII in minor; ♭VII in mixolydian).
     Previously minor keys printed III/VI/VII here while suggestions said
     ♭III/♭VI/♭VII — one convention now, everywhere. */
  const INTERVAL_RN = {
    0:'I', 1:'♭II', 2:'II', 3:'♭III', 4:'III', 5:'IV',
    6:'♭V', 7:'V', 8:'♭VI', 9:'VI', 10:'♭VII', 11:'VII',
  };
  let base = INTERVAL_RN[interval];

  // Quality decoration — data-driven so every quality renders correctly.
  // Minor-family chords are lowercase; suffix conveys the extension.
  const q = chord.quality;
  const MINOR_FAMILY = new Set(['min','min7','m6','madd9','m9','m11','m13','mMaj7','dim','dim7','m7b5']);
  const RN_SUFFIX = {
    'maj':'', 'min':'', 'dim':'°', 'aug':'+', 'sus2':'sus2', 'sus4':'sus4', '5':'5',
    '6':'6', 'm6':'6', '6/9':'6/9',
    '7':'7', 'maj7':'Δ', 'min7':'7', 'mMaj7':'Δ', 'm7b5':'ø7', 'dim7':'°7', '7sus4':'7sus4', 'aug7':'+7',
    'add9':'add9', 'madd9':'add9', 'add11':'add11',
    '9':'9', 'maj9':'Δ9', 'm9':'9', '7b9':'7♭9', '7#9':'7♯9', '7b5':'7♭5', '7#5':'7♯5',
    '11':'11', 'm11':'11', '7#11':'7♯11',
    '13':'13', 'maj13':'Δ13', 'm13':'13',
  };
  if (MINOR_FAMILY.has(q)) base = base.toLowerCase();
  base += (RN_SUFFIX[q] !== undefined ? RN_SUFFIX[q] : '');

  return base;
}

// Distance between two chords: minimum sum of voice motion (semitones)
// For each note in chord A, find best match in chord B, sum semitone distances.
function voiceLeadingCost(chordA, chordB) {
  const pitchesA = buildChord(chordA.root, chordA.quality);
  const pitchesB = buildChord(chordB.root, chordB.quality);
  // For each pitch in A, find minimum semitone distance to any pitch in B (with octave wrap)
  let totalCost = 0;
  let voiceMoves = [];
  for (const pA of pitchesA) {
    let best = 12, bestTarget = pA;
    for (const pB of pitchesB) {
      let d = Math.abs(pB - pA);
      if (d > 6) d = 12 - d;
      if (d < best) { best = d; bestTarget = pB; }
    }
    totalCost += best;
    voiceMoves.push({ from: pA, to: bestTarget, distance: best });
  }
  return { total: totalCost, moves: voiceMoves };
}

// Key ambiguity: which keys are still "alive" given the set of notes played?
// A key is alive if all its chords so far are diatonic in that key.
// We're lenient — allow secondary dominants (single borrowed chord) as "possible" but flag
/* ----- Key detection: Krumhansl-Schmuckler + structural evidence -----
   K-S (Krumhansl & Kessler 1982 probe-tone profiles) correlates the
   duration-weighted pitch-class distribution against all 24 key profiles.
   The distribution loses chord order, so the scorer also considers
   cadences and the opening and closing tonics. */
const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/* Aarden-Essen profiles — derived empirically from the Essen folksong corpus
   (Aarden 2003), not from lab probe-tone ratings. Much more peaked: non-scale
   tones score near zero, so chromatic notes weigh against a candidate. */
const AE_MAJOR = [17.7661, 0.145624, 14.9265, 0.160186, 19.8049, 11.3587, 0.291248, 22.062, 0.145624, 8.15494, 0.232998, 4.95122];
const AE_MINOR = [18.2648, 0.737619, 14.0499, 16.8599, 0.702494, 14.4362, 0.702494, 18.6161, 4.56621, 1.93186, 7.37619, 1.75623];

/* Bellman-Budge profiles — derived from chord frequencies in common-practice
   harmony (Budge 1943 chord counts, Bellman 2005). Complements the other two:
   K-S is perceptual, AE is melodic-corpus, BB is harmonic-corpus. */
const BB_MAJOR = [16.80, 0.86, 12.95, 1.41, 13.49, 11.93, 1.25, 20.28, 1.80, 8.04, 0.62, 10.57];
const BB_MINOR = [18.16, 0.69, 12.99, 13.34, 1.07, 11.15, 1.38, 21.07, 7.49, 1.53, 0.92, 10.21];

const KEY_PROFILES = {
  major: [KS_MAJOR, AE_MAJOR, BB_MAJOR],
  minor: [KS_MINOR, AE_MINOR, BB_MINOR],
};

/* Modal profiles by rotation. A mode shares its pitch collection with a
   relative major (G Mixolydian ↔ C major; D Dorian ↔ C major), so its
   expected note-weighting is the major profile re-indexed to the modal
   tonic. This makes a modal candidate's DISTRIBUTIONAL score exactly equal
   to its relative major's — which is honest: identical notes carry zero
   distributional information about mode. Telling G Mixolydian apart from
   C major is structure's job (cadence targets, loop tonic, edge chords). */
const rotateProfile = (p, offset) => p.map((_, i) => p[(i + offset) % 12]);
KEY_PROFILES.mixolydian = KEY_PROFILES.major.map(p => rotateProfile(p, 7)); // tonic sits on 5̂ of rel. major
KEY_PROFILES.dorian     = KEY_PROFILES.major.map(p => rotateProfile(p, 2)); // tonic sits on 2̂ of rel. major

function pearson(x, y) {
  const n = x.length;
  const mx = x.reduce((a,b)=>a+b,0)/n, my = y.reduce((a,b)=>a+b,0)/n;
  let num = 0, dx = 0, dy = 0;
  for (let i = 0; i < n; i++) {
    num += (x[i]-mx)*(y[i]-my);
    dx += (x[i]-mx)**2;
    dy += (y[i]-my)**2;
  }
  const den = Math.sqrt(dx*dy);
  return den === 0 ? 0 : num/den;
}

// Duration-weighted pitch-class vector for a chord sequence
function pcDistribution(chords, defaultBeats=null) {
  const v = new Array(12).fill(0);
  for (const c of chords) {
    const w = effectiveBeats(c, defaultBeats) ?? 2;
    buildChordWithBass(c).forEach(p => { v[p] += w; });
  }
  return v;
}

// K-S correlation for one candidate key (kept for reference/comparison)
function ksCorrelation(pcVector, tonic, mode) {
  const profile = mode === 'major' ? KS_MAJOR : KS_MINOR;
  const rotated = pcVector.map((_, i) => pcVector[mod12(i + tonic)]);
  return pearson(rotated, profile);
}

/* Ensemble correlation: average the correlation across all three profile
   sets (K-S perceptual, Aarden-Essen melodic, Bellman-Budge harmonic).
   Equal weighting is a heuristic. Its performance depends on the
   material, the scoring rules below and the target labels. */
function blendedCorrelation(pcVector, tonic, mode) {
  const rotated = pcVector.map((_, i) => pcVector[mod12(i + tonic)]);
  const profiles = KEY_PROFILES[mode];
  let sum = 0;
  for (const p of profiles) sum += pearson(rotated, p);
  return sum / profiles.length;
}

/* ----- Functional root-motion grammar -----
   The missing musical literacy: harmonic MOTION is key evidence wherever
   it occurs in a phrase, not only when the excerpt happens to end on the
   tonic. ii→I mid-phrase already tells you the key; a phrase parking on
   V (half cadence) is completely normal and must not count against a key.

   Expected diatonic chord family on each scale degree (semitones from
   tonic). A motion only earns points if BOTH chords match expectations —
   otherwise any root pair would spuriously "count" in many keys. */
const DIATONIC_FAMILY = {
  major: { 0:['maj'], 2:['min'], 4:['min'], 5:['maj'], 7:['maj'], 9:['min'], 11:['dim'] },
  // minor: natural minor plus harmonic-minor V (major dominant) and vii°.
  // NOTE: major IV is deliberately NOT here — a major IV over a minor
  // tonic is the defining Dorian sound, and belongs to that candidate.
  minor: { 0:['min'], 2:['dim','min'], 3:['maj'], 5:['min'], 7:['maj','min'], 8:['maj'], 10:['maj'], 11:['dim'] },
  // mixolydian: I ii iii° IV v vi ♭VII — no leading tone, ♭VII is home turf
  mixolydian: { 0:['maj'], 2:['min'], 4:['dim'], 5:['maj'], 7:['min'], 9:['min'], 10:['maj'] },
  // dorian: i ii ♭III IV v vi° ♭VII — the raised 6 gives the major IV
  dorian: { 0:['min'], 2:['min'], 3:['maj'], 5:['maj'], 7:['min'], 9:['dim'], 10:['maj'] },
};

/* Root-motion weights, 'fromDeg>toDeg' in semitones from candidate tonic.
   Values reflect how strongly each motion implies the key:
   authentic (V→I) and leading-tone (vii°→I) resolutions strongest;
   predominant→dominant (ii→V, IV→V) strong; plagal, deceptive,
   half-cadence motion (I→V) and common diatonic circulation moderate. */
const ROOT_MOTION = {
  major: {
    '7>0': 8,   // V→I authentic
    '11>0': 7,  // vii°→I
    '2>7': 6,   // ii→V predominant→dominant
    '2>0': 5,   // ii→I (root resolution without the dominant)
    '5>7': 5,   // IV→V
    '5>0': 4,   // IV→I plagal
    '0>7': 4,   // I→V (half-cadence motion — key-defining, tension outward)
    '7>9': 4,   // V→vi deceptive
    '9>5': 3, '9>2': 3, '0>5': 3, '0>9': 2, '4>9': 2, '4>5': 2,
  },
  minor: {
    '7>0': 8,   // V→i
    '11>0': 7,  // vii°→i (harmonic minor)
    '2>7': 6,   // ii°→V
    '8>7': 5,   // ♭VI→V
    '5>7': 4,   // iv→V
    '2>0': 4, '5>0': 4, '0>7': 4,
    '10>3': 3,  // ♭VII→♭III (relative-major circulation)
    '3>7': 3, '0>5': 2, '8>3': 2,
  },
  /* Mixolydian: no leading tone, so the defining resolution is ♭VII→I —
     the whole-step drop into home (rock/Dead/folk signature). Plagal
     motion is also central; v→I exists but is soft. */
  mixolydian: {
    '10>0': 7,  // ♭VII→I — THE mixolydian cadence
    '5>0': 5,   // IV→I plagal
    '2>0': 3, '7>0': 3,
    '0>10': 3, '0>5': 3,   // tonic launching outward — vamp motion
    '10>5': 3, '5>10': 2,  // ♭VII↔IV circulation (double-plagal territory)
  },
  /* Dorian: minor tonic with a MAJOR IV — the i↔IV vamp (Oye Como Va,
     So What, half of Santana) is the defining sound. */
  dorian: {
    '5>0': 6,   // IV→i — the dorian resolution
    '10>0': 4,  // ♭VII→i
    '0>5': 4,   // i→IV vamp launch
    '2>0': 3, '7>0': 3,
    '0>10': 2, '3>10': 2,
  },
};

// Does this chord match the expected diatonic family on this degree?
// sus chords are quality-ambiguous (no 3rd) — let them match anything diatonic.
function matchesDiatonic(deg, quality, mode) {
  const expected = DIATONIC_FAMILY[mode][deg];
  if (!expected) return false;
  const fam = qualityFamily(quality);
  return fam === 'sus' || expected.includes(fam);
}

/* Turn section marker positions into chord index ranges.
   `boundaries` are gap indices (0 = before first chord). A song with a
   chorus marker at gap 3 and 5 chords yields segments [0,3) and [3,5).
   Chords before the first marker form their own implicit segment. */
function sectionSegments(len, boundaries = []) {
  const starts = [...new Set([0, ...boundaries.filter(b => b > 0 && b < len)])].sort((a, b) => a - b);
  return starts.map((s, i) => [s, i + 1 < starts.length ? starts[i + 1] : len]);
}

/* Average functional-motion evidence per transition for a candidate key.
   Averaging (not summing) keeps the measure length-invariant, so long
   progressions don't drown out the pitch-distribution evidence.

   SECTION-AWARE LOOPS: a verse is a loop that repeats before the chorus
   arrives — so the wraparound belongs to the VERSE (its last chord back
   to its own first chord), not to the whole song. Wrapping the final
   chorus chord around to the opening verse chord is a motion that never
   actually happens in the music. Each section therefore loops to itself.

   Weights reflect how often a motion is really heard:
     · within-section adjacent pairs — full weight (heard every pass)
     · within-section wraparound — half (we can't be certain it repeats)
     · the seam between two sections — half (heard once per form, not
       once per loop, but it IS a real motion: the verse leads to the
       chorus) */
function motionEvidence(chords, tonic, mode, boundaries = []) {
  if (chords.length < 2) return 0;
  const table = ROOT_MOTION[mode];
  const pairEvidence = (a, b) => {
    const degA = mod12(a.root - tonic), degB = mod12(b.root - tonic);
    if (!matchesDiatonic(degA, a.quality, mode)) return 0;
    if (!matchesDiatonic(degB, b.quality, mode)) return 0;
    return table[degA + '>' + degB] || 0;
  };

  const segs = sectionSegments(chords.length, boundaries);
  let total = 0, weight = 0;

  for (const [s, e] of segs) {
    for (let i = s; i < e - 1; i++) {
      total += pairEvidence(chords[i], chords[i + 1]);
      weight += 1;
    }
    // This section loops back on itself
    if (e - s >= 3) {
      total += 0.5 * pairEvidence(chords[e - 1], chords[s]);
      weight += 0.5;
    }
  }
  // Seams: last chord of one section into the first of the next
  for (let i = 0; i + 1 < segs.length; i++) {
    const endPrev = segs[i][1] - 1;
    const startNext = segs[i + 1][0];
    total += 0.5 * pairEvidence(chords[endPrev], chords[startNext]);
    weight += 0.5;
  }

  return weight > 0 ? total / weight : 0;
}

/* Chromatic notes that come from an idiomatic TONICIZATION are not
   evidence against a key. A dominant-family chord resolving down a fifth
   to a diatonic chord (V7/x → x), or a diminished chord resolving up a
   half step (vii°/x → x), is standard vocabulary — C·D7·G·C is I·V7/V·V·I
   in C, and the D7's F♯ must not be punished like a wrong note.
   Returns the count of chromatic pitch classes that are NOT forgiven. */
function unforgivenChromatics(chords, scaleSet) {
  const unforgiven = new Set();
  for (let i = 0; i < chords.length; i++) {
    const c = chords[i];
    const out = buildChordWithBass(c).filter(n => !scaleSet.has(n));
    if (out.length === 0) continue;
    const next = chords[i + 1];
    if (next) {
      const iv = mod12(next.root - c.root);
      const fam = qualityFamily(c.quality);
      const nextDiatonic = buildChordWithBass(next).every(n => scaleSet.has(n));
      if (nextDiatonic && ((iv === 5 && fam === 'maj') || (iv === 1 && fam === 'dim'))) {
        // A non-chord bass is not explained by the secondary chord.
        if (out.includes(c.bass) && !buildChord(c.root, c.quality).includes(c.bass)) {
          unforgiven.add(c.bass);
        }
        continue;
      }
    }
    out.forEach(n => unforgiven.add(n));
  }
  return unforgiven.size;
}

/* `boundaries` — gap indices where a new song section begins. Passing them
   makes loop evidence scope per-section instead of wrapping the whole song
   (see motionEvidence). Omit them and behavior is identical to before:
   the entire progression is treated as one looping section. */
function analyzeKeyAmbiguity(chords, defaultBeats=null, boundaries=[]) {
  if (chords.length === 0) return { alive: [], primary: null };
  const allNotesUsed = new Set();
  chords.forEach(c => buildChordWithBass(c).forEach(p => allNotesUsed.add(p)));
  const pcVector = pcDistribution(chords, defaultBeats);

  // Candidate keys: all major + all minor
  const candidates = [];
  for (const k of ALL_MAJOR_KEYS) {
    const scale = new Set(keyScaleNotes(k.tonic, 'major'));
    const outside = [...allNotesUsed].filter(n => !scale.has(n));
    candidates.push({ ...k, mode: 'major', outside: outside.length, outsideNotes: outside, scaleSet: scale });
  }
  for (const k of ALL_MINOR_KEYS) {
    // Natural minor — but also allow raised 7th (harmonic minor) for the V chord
    const harmonicMinorScale = new Set([...keyScaleNotes(k.tonic, 'minor'), (k.tonic + 11) % 12]);
    const outside = [...allNotesUsed].filter(n => !harmonicMinorScale.has(n));
    candidates.push({ ...k, mode: 'minor', outside: outside.length, outsideNotes: outside, scaleSet: harmonicMinorScale });
  }
  // Modal candidates — same pitch collections as their relative majors,
  // so ONLY structural evidence can (and should) elevate them.
  for (const k of ALL_MODAL_KEYS) {
    const scale = new Set(keyScaleNotes(k.tonic, k.mode));
    const outside = [...allNotesUsed].filter(n => !scale.has(n));
    candidates.push({ ...k, outside: outside.length, outsideNotes: outside, scaleSet: scale, modal: true });
  }

  /* Score = distributional evidence + structural/functional evidence.

     Distributional: ensemble profile correlation (K-S + Aarden-Essen +
     Bellman-Budge), ×100 into a comparable range.

     Structural — the harmonic literacy layer:
       · diatonic fit: a key whose scale contains EVERY note played earns
         real credit; each chromatic note is negative evidence (capped so
         a genuinely modulating piece isn't annihilated).
       · root-motion grammar: functional progressions (ii→V, V→I, ii→I,
         I→V…) evaluated at every adjacent pair via motionEvidence().
       · phrase edges, honestly weighted: opening/closing on the tonic is
         mild evidence (many songs open on ii or vi and park on V);
         closing on the DOMINANT is a half cadence — normal, key-
         consistent, and slightly positive. It must never be a penalty. */
  const scored = candidates.map(c => {
    let score = blendedCorrelation(pcVector, c.tonic, c.mode) * 100;

    /* Modal prior: plain major/minor are far more common than modal
       readings, and a modal candidate shares its pitch collection with
       a relative major — so a modal answer must EARN its place through
       clearly modal structure (♭VII→I cadences, tonic vamps), not win
       ties by default. */
    if (c.modal) score -= 4;

    // Diatonic fit — previously computed but ignored for ranking.
    // Chromatic notes from idiomatic tonicizations (V7/x, vii°/x) are
    // forgiven; only genuinely unexplained chromaticism counts against.
    const chromatic = c.outside === 0 ? 0 : unforgivenChromatics(chords, c.scaleSet);
    score += chromatic === 0 ? 15 : -6 * Math.min(chromatic, 3);

    // Functional motion grammar (length-invariant average per transition)
    score += motionEvidence(chords, c.tonic, c.mode, boundaries) * 2.5;

    const first = chords[0];
    if (mod12(first.root - c.tonic) === 0 && matchesDiatonic(0, first.quality, c.mode)) {
      score += 8;
    }
    const last = chords[chords.length - 1];
    const lastDeg = mod12(last.root - c.tonic);
    if (lastDeg === 0 && matchesDiatonic(0, last.quality, c.mode)) {
      score += 6;  // authentic close
    } else if (lastDeg === 7 && qualityFamily(last.quality) === 'maj' && (c.mode === 'major' || c.mode === 'minor')) {
      score += 3;  // half cadence — resting on V is key-consistent
    }
    return { ...c, score };
  });

  scored.sort((a,b) => b.score - a.score);
  const alive = scored.filter(c => c.outside <= 1);
  const primary = scored[0];
  return { alive, primary, all: scored };
}

/* Estimate changes between adjacent, non-overlapping spans. Each key must
   beat the other on its own side and still win without the chord nearest
   the boundary. A pivot chord alone should not establish a new key. */
function keyJourney(chords, defaultBeats=null, windowSize=4, margin=12) {
  if (!Number.isInteger(windowSize) || windowSize < 2 || chords.length < 2 * windowSize) return [];
  const same = (a, b) => a.tonic === b.tonic && a.mode === b.mode;
  const lead = (scores, other) => scores[0].score - scores.find(k => same(k, other)).score;
  const scores = [];
  for (let i = 0; i + windowSize <= chords.length; i++) {
    scores.push(analyzeKeyAmbiguity(chords.slice(i, i + windowSize), defaultBeats).all);
  }

  const changes = [];
  for (let i = windowSize; i < scores.length; i++) {
    const left = scores[i - windowSize], right = scores[i];
    const before = left[0], after = right[0];
    if (same(before, after)) continue;
    const strength = Math.min(lead(left, after), lead(right, before));
    if (strength <= margin) continue;
    if (!same(before, analyzeKeyAmbiguity(chords.slice(i - windowSize, i - 1), defaultBeats).primary) ||
        !same(after, analyzeKeyAmbiguity(chords.slice(i + 1, i + windowSize), defaultBeats).primary)) continue;

    // Competing boundaries within one window describe the same change.
    const prev = changes[changes.length - 1];
    if (prev && i - prev.i < windowSize) {
      if (strength <= prev.strength) continue;
      changes.pop();
    }
    changes.push({ i, before, after, strength });
  }
  if (!changes.length) return [];
  const segment = ({ tonic, mode, name }, startIdx) =>
    ({ tonic, mode, name, startIdx, endIdx: chords.length - 1 });
  const segments = [segment(changes[0].before, 0)];
  for (const { i, after } of changes) {
    const current = segments[segments.length - 1];
    if (same(current, after)) continue;
    current.endIdx = i - 1;
    segments.push(segment(after, i));
  }
  return segments;
}

/* ----- Per-section key analysis -----
   A verse in the relative minor and a chorus that resolves to the major
   are two different harmonic statements. Dumping both into one pitch-class
   histogram yields a statistical compromise that is true of neither — so
   when the writer has told us where the sections are, we analyze each one
   on its own terms.

   Each section is analyzed as a self-contained loop (it repeats before the
   next section arrives), which is why no boundaries are passed down: within
   one section, the whole span IS the loop.

   `sections` — [{name, at}] where `at` is a gap index. Returns one entry per
   segment, including any lead-in chords before the first marker. */
function analyzeSections(chords, sections = [], defaultBeats = null) {
  if (chords.length === 0) return [];
  const boundaries = sections.map(s => s.at);
  const segs = sectionSegments(chords.length, boundaries);
  if (segs.length < 2) return []; // nothing to separate — the headline covers it

  const nameAt = new Map();
  sections.forEach(s => { if (!nameAt.has(s.at)) nameAt.set(s.at, s.name); });

  return segs.map(([start, end]) => {
    const slice = chords.slice(start, end);
    const analysis = analyzeKeyAmbiguity(slice, defaultBeats);
    return {
      name: nameAt.get(start) || (start === 0 ? 'intro' : 'section'),
      startIdx: start,
      endIdx: end - 1,
      chordCount: end - start,
      key: analysis.primary,
      alive: analysis.alive,
    };
  });
}

/* Does the song actually change key across its sections? */
function sectionsModulate(sectionAnalyses) {
  const keys = sectionAnalyses.filter(s => s.key).map(s => s.key.tonic + ':' + s.key.mode);
  return new Set(keys).size > 1;
}


function chordHarmonicFunction(chord, tonic, mode='major') {
  const deg = mod12(chord.root - tonic);
  const fam = qualityFamily(chord.quality);
  if (mode === 'major') {
    if (deg === 0 || (deg === 9 && fam === 'min') || (deg === 4 && fam === 'min')) return 'tonic';
    if (deg === 5 || (deg === 2 && fam === 'min')) return 'subdominant';
    if (deg === 7 || (deg === 11 && fam === 'dim')) return 'dominant';
  } else if (mode === 'minor') {
    if (deg === 0 || (deg === 3 && fam === 'maj')) return 'tonic';
    if (deg === 5 || (deg === 2 && fam === 'dim') || (deg === 8 && fam === 'maj')) return 'subdominant';
    if (deg === 7 || (deg === 11 && fam === 'dim') || (deg === 10 && fam === 'maj')) return 'dominant';
  } else if (mode === 'mixolydian') {
    if (deg === 0) return 'tonic';
    if (deg === 5 || (deg === 2 && fam === 'min')) return 'subdominant';
    if (deg === 10 || (deg === 7 && fam === 'min')) return 'dominant'; // ♭VII carries the cadence
  } else if (mode === 'dorian') {
    if (deg === 0) return 'tonic';
    if ((deg === 5 && fam === 'maj') || (deg === 2 && fam === 'min')) return 'subdominant';
    if (deg === 10 || (deg === 7 && fam === 'min')) return 'dominant';
  }
  return 'chromatic';
}

/* Path of least resistance — suggest next chords.

   `opts.palette` optionally injects the full modal-interchange palette
   from modes.js. It's passed IN rather than imported because modes.js
   already imports this file, and a two-way import is exactly the kind of
   circular dependency that silently broke mod12 during the v11 refactor.
   Without a palette the built-in shortlist below is used, so the engine
   still stands on its own and the existing tests keep their meaning. */
function suggestNextChords(currentChord, keyTonic, mode='major', count=5, opts={}) {
  if (!currentChord) return [];
  const scaleNotes = keyScaleNotes(keyTonic, mode);
  const suggestions = [];

  // Diatonic chord qualities for major key: I ii iii IV V vi vii°
  const majorDiatonic = [
    { degree: 0, quality: 'maj',  rn: 'I' },
    { degree: 1, quality: 'min',  rn: 'ii' },
    { degree: 2, quality: 'min',  rn: 'iii' },
    { degree: 3, quality: 'maj',  rn: 'IV' },
    { degree: 4, quality: 'maj',  rn: 'V' },
    { degree: 5, quality: 'min',  rn: 'vi' },
    { degree: 6, quality: 'dim',  rn: 'vii°' },
  ];
  const minorDiatonic = [
    { degree: 0, quality: 'min',  rn: 'i' },
    { degree: 1, quality: 'dim',  rn: 'ii°' },
    { degree: 2, quality: 'maj',  rn: '♭III' },
    { degree: 3, quality: 'min',  rn: 'iv' },
    { degree: 4, quality: 'maj',  rn: 'V' }, // raised 7 for dominant
    { degree: 5, quality: 'maj',  rn: '♭VI' },
    { degree: 6, quality: 'maj',  rn: '♭VII' },
  ];
  const mixolydianDiatonic = [
    { degree: 0, quality: 'maj',  rn: 'I' },
    { degree: 1, quality: 'min',  rn: 'ii' },
    { degree: 2, quality: 'dim',  rn: 'iii°' },
    { degree: 3, quality: 'maj',  rn: 'IV' },
    { degree: 4, quality: 'min',  rn: 'v' },
    { degree: 5, quality: 'min',  rn: 'vi' },
    { degree: 6, quality: 'maj',  rn: '♭VII' },
  ];
  const dorianDiatonic = [
    { degree: 0, quality: 'min',  rn: 'i' },
    { degree: 1, quality: 'min',  rn: 'ii' },
    { degree: 2, quality: 'maj',  rn: '♭III' },
    { degree: 3, quality: 'maj',  rn: 'IV' },
    { degree: 4, quality: 'min',  rn: 'v' },
    { degree: 5, quality: 'dim',  rn: 'vi°' },
    { degree: 6, quality: 'maj',  rn: '♭VII' },
  ];
  const DIATONIC_SETS = { major: majorDiatonic, minor: minorDiatonic, mixolydian: mixolydianDiatonic, dorian: dorianDiatonic };
  const diatonic = DIATONIC_SETS[mode] || majorDiatonic;

  for (const d of diatonic) {
    const rootPc = scaleNotes[d.degree];
    const testChord = { root: rootPc, quality: d.quality };
    if (testChord.root === currentChord.root && testChord.quality === currentChord.quality) continue;
    const cost = voiceLeadingCost(currentChord, testChord);
    suggestions.push({
      chord: testChord,
      cost: cost.total,
      rn: d.rn,
      type: 'diatonic',
      why: `${d.rn} in the current key — diatonic and familiar.`
    });
  }

  // Secondary dominants — V of each diatonic chord
  for (const d of diatonic) {
    if (d.quality === 'dim') continue;
    const targetRoot = scaleNotes[d.degree];
    const vRoot = (targetRoot + 7) % 12;
    const testChord = { root: vRoot, quality: '7' };
    const cost = voiceLeadingCost(currentChord, testChord);
    suggestions.push({
      chord: testChord,
      cost: cost.total + 2, // small penalty for non-diatonic
      rn: `V7/${d.rn}`,
      type: 'secondary',
      why: `Secondary dominant — sets up ${d.rn} as a temporary target.`
    });
  }

  // Tritone sub of V
  const vRoot = (keyTonic + 7) % 12;
  const tritoneSub = { root: (vRoot + 6) % 12, quality: '7' };
  const tsCost = voiceLeadingCost(currentChord, tritoneSub);
  suggestions.push({
    chord: tritoneSub,
    cost: tsCost.total + 3,
    rn: '♭II7',
    type: 'tritone',
    why: 'Tritone substitution of the V — resolves by half step to tonic.'
  });

  // Modal mixture — chords borrowed from the parallel key.
  // In major these darken; in minor they brighten. Standard vocabulary.
  const mixture = mode === 'major' ? [
    { root: mod12(keyTonic + 5),  quality: 'min', rn: 'iv',   why: 'Borrowed iv from the parallel minor — the classic darkening move before returning home.' },
    { root: mod12(keyTonic + 8),  quality: 'maj', rn: '♭VI',  why: 'Borrowed ♭VI from the parallel minor — lands like a soft surprise, common in film and Beatles harmony.' },
    { root: mod12(keyTonic + 10), quality: 'maj', rn: '♭VII', why: 'Borrowed ♭VII — the rock/Mixolydian move, sidesteps the leading tone entirely.' },
    { root: mod12(keyTonic + 3),  quality: 'maj', rn: '♭III', why: 'Borrowed ♭III from the parallel minor — chromatic mediant color.' },
    { root: mod12(keyTonic + 10), quality: '7',   rn: '♭VII7', why: 'The backdoor dominant — resolves up a whole step to I instead of down a fifth. Jazz staple.' },
  ] : mode === 'minor' ? [
    { root: mod12(keyTonic + 5),  quality: 'maj', rn: 'IV',  why: 'Major IV borrowed from Dorian — brightens the minor landscape (think Santana, Miles).' },
    { root: mod12(keyTonic),      quality: 'maj', rn: 'I',   why: 'The Picardy third — ending a minor passage on the parallel major tonic.' },
  ] : mode === 'mixolydian' ? [
    { root: mod12(keyTonic + 7),  quality: 'maj', rn: 'V',   why: 'Borrowed major V — momentarily reclaiming the leading tone for a stronger pull home.' },
    { root: mod12(keyTonic),      quality: '7',   rn: 'I7',  why: 'The tonic as a dominant 7th — the signature Mixolydian sonority (blues, funk, jam).' },
    { root: mod12(keyTonic + 3),  quality: 'maj', rn: '♭III', why: 'Borrowed ♭III — a darker splash from the parallel minor/dorian world.' },
  ] : [ // dorian
    { root: mod12(keyTonic + 7),  quality: '7',   rn: 'V7',  why: 'Borrowed dominant V7 — a functional cadence when the modal vamp needs a stronger close.' },
    { root: mod12(keyTonic + 8),  quality: 'maj', rn: '♭VI', why: 'Borrowed ♭VI from natural minor — deepens the color beyond the dorian palette.' },
  ];
  /* If the caller handed us the full derived palette, use it — it covers
     every parallel mode rather than the handful listed above, and it
     names the classics (Neapolitan, backdoor, Picardy) properly. */
  const borrowings = opts.palette && opts.palette.length
    ? opts.palette.map(p => ({
        root: p.chord.root, quality: p.chord.quality, rootName: p.chord.rootName,
        rn: p.rn, why: p.why, named: p.named, distance: p.distance,
      }))
    : mixture;

  for (const m of borrowings) {
    const testChord = { root: m.root, quality: m.quality, ...(m.rootName ? { rootName: m.rootName } : {}) };
    if (testChord.root === currentChord.root && testChord.quality === currentChord.quality) continue;
    const cost = voiceLeadingCost(currentChord, testChord);
    /* Named, one-note borrowings sit closest to the front; the exotic
       tail of the palette is penalised so it never crowds out a plain
       diatonic move that would serve better. */
    const reach = m.distance ? (m.distance - 1) * 2 : 0;
    const fame = m.named ? 0 : 1.5;
    suggestions.push({ chord: testChord, cost: cost.total + 3 + reach + fame, rn: m.rn, type: 'borrowed', why: m.why });
  }

  // Neapolitan & secondary leading-tone: classical devices that presuppose a
  // functional dominant — offered in major/minor only, not modal contexts.
  if (mode === 'major' || mode === 'minor') {
    const neapolitan = { root: mod12(keyTonic + 1), quality: 'maj', bass: mod12(keyTonic + 5) };
    suggestions.push({
      chord: neapolitan,
      cost: voiceLeadingCost(currentChord, neapolitan).total + 4,
      rn: '♭II⁶',
      type: 'neapolitan',
      why: 'The Neapolitan sixth — a ♭II in first inversion, classically driving toward V. Chopin territory.'
    });

    const ltOfV = { root: mod12(keyTonic + 6), quality: 'dim7' };
    suggestions.push({
      chord: ltOfV,
      cost: voiceLeadingCost(currentChord, ltOfV).total + 4,
      rn: 'vii°7/V',
      type: 'leading-tone',
      why: 'Diminished seventh a half step below V — every voice pulls chromatically into the dominant.'
    });
  }

  suggestions.sort((a,b) => a.cost - b.cost);
  // Dedupe by chord identity
  const seen = new Set();
  const deduped = suggestions.filter(s => {
    const id = s.chord.root + '-' + s.chord.quality;
    if (seen.has(id)) return false;
    seen.add(id); return true;
  });
  return deduped.slice(0, count);
}

// Describe how a chord relates to a given key
function chordInKey(chord, keyTonic, mode='major') {
  const rn = romanNumeral(chord, keyTonic, mode);
  const scaleNotes = new Set(keyScaleNotes(keyTonic, mode));
  const chordNotes = buildChordWithBass(chord);
  const outside = chordNotes.filter(n => !scaleNotes.has(n));
  return { rn, outsideCount: outside.length, isDiatonic: outside.length === 0 };
}

// All the roles this chord can play — in which keys is it the I, ii, IV, V, vi etc
function chordRoles(chord) {
  const roles = [];
  for (const k of ALL_MAJOR_KEYS) {
    const info = chordInKey(chord, k.tonic, 'major');
    if (info.isDiatonic) {
      roles.push({ key: k.name + ' major', keyTonic: k.tonic, mode: 'major', rn: info.rn, flats: k.flats });
    }
  }
  for (const k of ALL_MINOR_KEYS) {
    const info = chordInKey(chord, k.tonic, 'minor');
    if (info.isDiatonic) {
      roles.push({ key: k.name + ' minor', keyTonic: k.tonic, mode: 'minor', rn: info.rn, flats: k.flats });
    }
  }
  return roles;
}


export { hasVoicing, chordMidiNotes, midiToName, transposeChord, ALL_MAJOR_KEYS, ALL_MINOR_KEYS, ALL_MODAL_KEYS, MODAL_SCALES, analyzeSections, sectionsModulate, sectionSegments, AE_MAJOR, AE_MINOR, BB_MAJOR, BB_MINOR, DISPLAY, FLAT_NAMES, KS_MAJOR, KS_MINOR, LETTERS, LETTER_PCS, MAJOR_SCALE, NATURAL_MINOR_SCALE, QUALITIES, QUALITY_ALIASES, QUALITY_GROUPS, SEMIS, analyzeKeyAmbiguity, blendedCorrelation, buildChord, buildChordWithBass, chordAccidentalPref, chordDisplayName, chordHarmonicFunction, chordInKey, chordNoteNames, chordRoles, intervalLetterSteps, keyJourney, keyScaleNotes, ksCorrelation, matchesDiatonic, motionEvidence, noteAt, parseChord, pc, pcDistribution, pearson, romanNumeral, spellNote, suggestNextChords, voiceLeadingCost, mod12, qualityFamily, effectiveBeats };
