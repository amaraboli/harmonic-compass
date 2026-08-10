/* ============================================================
   MODAL INTERCHANGE  —  Phase 3
   ============================================================

   "Borrowed chord" means: a chord that belongs to a scale sharing your
   tonic but not your mode. C major borrowing Fm is really C major
   reaching into C minor for one chord and coming back.

   The engine used to offer five hand-picked borrowings per mode. Now
   that all seven modes exist as first-class citizens, we can do the
   honest thing instead: build every parallel mode on the tonic, work out
   its diatonic chords, and report whichever ones your home mode doesn't
   already contain. Nothing is hardcoded, so nothing can quietly drift
   out of agreement with the rest of the engine.

   The modes are ordered by BRIGHTNESS, which is the ordering that
   actually helps when you're choosing:

     Lydian ▸ Ionian ▸ Mixolydian ▸ Dorian ▸ Aeolian ▸ Phrygian ▸ Locrian

   Each step down that list flattens exactly one more scale degree. So
   "borrow from a darker mode" and "flatten something" are the same
   instruction, and the palette can tell you which note you're darkening.

   Harmonic and melodic minor are included too. They aren't modes of the
   major scale, but they're where the major V in a minor key, the fully
   diminished vii°7, and the ♭VI come from, and leaving them out would
   mean leaving out most of what actually gets borrowed in practice.
   ============================================================ */

import { mod12, romanNumeral, buildChord, noteAt, LETTERS, LETTER_PCS } from './theory.js';

/* ----- The parallel scales, brightest to darkest ----- */

const PARALLEL_SCALES = [
  { id: 'lydian',     name: 'Lydian',      degrees: [0,2,4,6,7,9,11], bright: 3,
    flavour: 'the brightest mode — a raised 4th that makes everything float' },
  { id: 'ionian',     name: 'Ionian',      degrees: [0,2,4,5,7,9,11], bright: 2,
    flavour: 'the plain major scale' },
  { id: 'mixolydian', name: 'Mixolydian',  degrees: [0,2,4,5,7,9,10], bright: 1,
    flavour: 'major with a flat 7 — rock, folk, and every jam band ever' },
  { id: 'dorian',     name: 'Dorian',      degrees: [0,2,3,5,7,9,10], bright: 0,
    flavour: 'minor with a bright 6th — hopeful minor, Santana and Miles' },
  { id: 'aeolian',    name: 'Aeolian',     degrees: [0,2,3,5,7,8,10], bright: -1,
    flavour: 'natural minor — the default sad' },
  { id: 'phrygian',   name: 'Phrygian',    degrees: [0,1,3,5,7,8,10], bright: -2,
    flavour: 'minor with a flat 2 — Spanish, menacing, immediately recognisable' },
  { id: 'locrian',    name: 'Locrian',     degrees: [0,1,3,5,6,8,10], bright: -3,
    flavour: 'the flat 5 makes the tonic itself unstable — rarely a home, occasionally a colour' },
  { id: 'harmonicMinor', name: 'Harmonic minor', degrees: [0,2,3,5,7,8,11], bright: -1,
    flavour: 'natural minor with the leading tone put back — this is where the major V in a minor key comes from' },
  { id: 'melodicMinor', name: 'Melodic minor', degrees: [0,2,3,5,7,9,11], bright: 0,
    flavour: 'minor with a major 6th and 7th — the jazz minor, source of most altered colour' },
];

const SCALE_BY_ID = Object.fromEntries(PARALLEL_SCALES.map(s => [s.id, s]));

/* Which parallel scale corresponds to the app's own mode names? */
const HOME_SCALE_ID = {
  major: 'ionian', minor: 'aeolian', mixolydian: 'mixolydian', dorian: 'dorian',
};

/* ----- Building a mode's own diatonic chords -----
   Stack thirds within the scale itself. This is what makes the palette
   self-verifying: we never assert "Phrygian has a ♭II major," we build
   the triad on scale degree 2 of Phrygian and observe that it is. */

const TRIAD_SHAPES = {
  '0,4,7': 'maj', '0,3,7': 'min', '0,3,6': 'dim', '0,4,8': 'aug',
};
const SEVENTH_SHAPES = {
  '0,4,7,11': 'maj7', '0,3,7,10': 'min7', '0,4,7,10': '7',
  '0,3,6,10': 'm7b5', '0,3,6,9': 'dim7', '0,3,7,11': 'mMaj7',
  '0,4,8,11': 'maj7', '0,4,8,10': 'aug7',
};

function chordOnDegree(degrees, i, size = 3) {
  const root = degrees[i % 7];
  const ivs = [];
  for (let s = 0; s < size; s++) {
    ivs.push(mod12(degrees[(i + 2 * s) % 7] - root));
  }
  const key = ivs.join(',');
  const quality = size === 3 ? TRIAD_SHAPES[key] : SEVENTH_SHAPES[key];
  return quality ? { degree: root, quality } : null;
}

function modeChords(scaleId, size = 3) {
  const sc = SCALE_BY_ID[scaleId];
  if (!sc) return [];
  const out = [];
  for (let i = 0; i < 7; i++) {
    const c = chordOnDegree(sc.degrees, i, size);
    if (c) out.push({ ...c, scaleStep: i });
  }
  return out;
}

/* ----- Naming the note that does the borrowing -----
   When you borrow ♭VI into a major key, the thing your ear actually
   catches is the ♭6. Reporting which degrees are foreign is more useful
   than reporting that the chord is foreign. */

const DEGREE_NAMES = {
  0:'1', 1:'♭2', 2:'2', 3:'♭3', 4:'3', 5:'4',
  6:'♯4/♭5', 7:'5', 8:'♭6', 9:'6', 10:'♭7', 11:'7',
};

function foreignDegrees(chordDegrees, homeDegrees) {
  const home = new Set(homeDegrees);
  return chordDegrees.filter(d => !home.has(d)).map(d => DEGREE_NAMES[d]);
}

/* ----- Spelling helpers -----

   A borrowed chord's root letter comes from which STEP of the source
   scale it sits on. The seventh step of C Mixolydian is a kind of B, so
   ♭VII is B♭ and never A♯, regardless of what the pitch-class number
   says. */

function spellByStep(tonic, scaleStep, targetPc) {
  const tonicName = noteAt(tonic);
  const letterIdx = LETTERS.indexOf(tonicName[0].toUpperCase());
  if (letterIdx === -1) return null;
  const li = (letterIdx + scaleStep) % 7;
  let delta = mod12(targetPc) - LETTER_PCS[li];
  if (delta > 6) delta -= 12;
  if (delta < -6) delta += 12;
  if (Math.abs(delta) > 1) return null; // double accidental — fall back
  return LETTERS[li] + (delta === -1 ? 'b' : delta === 1 ? '#' : '');
}

/* The engine's Roman numerals use one convention everywhere: degrees are
   named relative to the major scale, with ♭ marking a lowered degree.
   That reads correctly for the flat-side borrowings that make up almost
   all of this palette (♭III, ♭VI, ♭VII).

   The exception is the raised fourth. Borrowing from Lydian RAISES a
   degree, so the chord a tritone above the tonic should print ♯IV, not
   ♭V — same key on the piano, opposite musical meaning. We only override
   in that one case, and only when the source mode is genuinely brighter
   than home, so the shared convention stays intact everywhere else. */
function paletteRoman(chord, tonic, homeMode, darker) {
  const rn = romanNumeral(chord, tonic, homeMode);
  if (!darker && mod12(chord.root - tonic) === 6) {
    return rn.replace('♭V', '♯IV').replace('♭v', '♯iv');
  }
  return rn;
}

/* ----- The ones that have names -----

   Most borrowings are best described by where they came from. A handful
   have been used so heavily for so long that they have their own names,
   and "the Neapolitan" is far more useful to read than "♭II borrowed
   from Phrygian." Keyed by home flavour, scale degree, and quality. */

const NAMED_BORROWINGS = {
  'major:5:min':  { title: 'Minor subdominant',
    note: 'The classic darkening move — iv borrowed from the parallel minor, almost always on the way back to I. Everywhere from Beatles cadences to hymn tunes.' },
  'major:8:maj':  { title: 'Flat six',
    note: 'Lands like a soft surprise. Film scores and the Beatles lean on this one constantly.' },
  'major:10:maj': { title: 'Flat seven',
    note: 'The rock and Mixolydian move — sidesteps the leading tone entirely, which is exactly why it sounds unbuttoned rather than formal.' },
  'major:10:7':   { title: 'Backdoor dominant',
    note: 'Resolves UP a whole step to I instead of down a fifth. A jazz staple, and a genuinely different flavour of coming home.' },
  'major:1:maj':  { title: 'Neapolitan',
    note: 'A major chord on the flat second, classically in first inversion driving toward V. Chopin territory.' },
  'major:3:maj':  { title: 'Flat three',
    note: 'Chromatic mediant colour from the parallel minor — brightens and darkens at the same time.' },
  'minor:1:maj':  { title: 'Neapolitan',
    note: 'A major chord on the flat second — in minor this is its home turf, sitting a half step above the tonic and leaning hard on V.' },
  'minor:7:maj':  { title: 'The raised leading tone',
    note: 'This is why harmonic minor exists. A minor v has no pull; a major V does. Raising the seventh buys you a real cadence.' },
  'minor:11:dim7':{ title: 'Leading-tone diminished seventh',
    note: 'Every voice pulls chromatically into the tonic. The most urgent chord in common-practice minor.' },
  'minor:5:maj':  { title: 'Dorian IV',
    note: 'A major IV in a minor key — brightens the whole landscape without abandoning it. Santana, Miles, and most modal jazz live here.' },
  'minor:0:maj':  { title: 'Picardy third',
    note: 'Ending a minor passage on the parallel major tonic. Centuries old and still startling when it lands.' },
};

function namedBorrowing(homeMode, degree, quality) {
  const flavour = (homeMode === 'minor' || homeMode === 'dorian') ? 'minor' : 'major';
  return NAMED_BORROWINGS[`${flavour}:${degree}:${quality}`] || null;
}

/* ----- The palette -----

   Returns every chord available by borrowing from a parallel mode,
   excluding whatever the home mode already owns. Sorted so the mildest
   borrowings (one foreign note, from an adjacent mode) come first. */

function modalInterchangePalette(tonic, homeMode = 'major', { sevenths = false } = {}) {
  const homeId = HOME_SCALE_ID[homeMode] || 'ionian';
  const home = SCALE_BY_ID[homeId];
  if (!home) return [];
  const homeDegrees = home.degrees;

  // Everything the home mode already contains, as degree+quality pairs.
  const owned = new Set(
    [...modeChords(homeId, 3), ...modeChords(homeId, 4)]
      .map(c => c.degree + ':' + c.quality)
  );

  /* A borrowed chord usually exists in SEVERAL parallel scales. E major
     in A minor lives in harmonic minor, melodic minor, Ionian and Lydian
     all at once — but every musician alive calls it "raise the seventh,"
     i.e. harmonic minor. So we credit each chord to the parallel scale
     NEAREST to home, measured as how many scale degrees differ. That
     reproduces the conventional names: iv in major comes from the
     parallel minor, IV in minor from Dorian, V in minor from harmonic
     minor, the Picardy third from the parallel major.

     Harmonic and melodic minor carry a one-step handicap, because when a
     plain mode explains the borrowing just as well, that's the
     description people actually use. */
  const scaleDistance = (a, b) => {
    const B = new Set(b);
    return a.filter(d => !B.has(d)).length;
  };
  const sourceCost = (sc) =>
    scaleDistance(sc.degrees, homeDegrees) +
    (sc.id === 'harmonicMinor' || sc.id === 'melodicMinor' ? 1 : 0);

  const candidates = new Map(); // chord id → best source found so far

  for (const sc of PARALLEL_SCALES) {
    if (sc.id === homeId) continue;
    const chords = sevenths
      ? [...modeChords(sc.id, 3), ...modeChords(sc.id, 4)]
      : modeChords(sc.id, 3);

    for (const c of chords) {
      const id = c.degree + ':' + c.quality;
      if (owned.has(id)) continue;      // not borrowed — home mode has it
      const cost = sourceCost(sc);
      const prev = candidates.get(id);
      if (!prev || cost < prev.cost) candidates.set(id, { c, sc, cost });
    }
  }

  const out = [];
  {
    for (const { c, sc } of candidates.values()) {

      /* c.degree is ALREADY measured from the tonic, so buildChord here
         returns scale degrees, not absolute pitch classes. Subtracting
         the tonic again would be a second subtraction — harmless in C
         (where the tonic is 0) and wrong in every other key. */
      const chordDegrees = buildChord(c.degree, c.quality);
      const foreign = foreignDegrees(chordDegrees, homeDegrees);
      if (foreign.length === 0) continue; // fully inside the home scale after all

      /* Spell the root by its step within the SOURCE mode. A ♭VII sits on
         that mode's seventh step, so from C it must be some kind of B —
         B♭, never A♯. This is the same letter-arithmetic the rest of the
         engine uses, and it makes the palette read like a chart. */
      const rootName = spellByStep(tonic, c.scaleStep, mod12(tonic + c.degree));
      const chord = {
        root: mod12(tonic + c.degree),
        quality: c.quality,
        ...(rootName ? { rootName } : {}),
      };
      const darker = sc.bright < home.bright;
      const rn = paletteRoman(chord, tonic, homeMode, darker);

      const named = namedBorrowing(homeMode, c.degree, c.quality);

      out.push({
        chord,
        rn,
        title: named ? named.title : null,
        named: !!named,
        sourceMode: sc.name,
        sourceId: sc.id,
        brightness: sc.bright,
        direction: darker ? 'darker' : 'brighter',
        foreign,
        why: named
          ? `${named.title} — ${named.note} Borrowed from ${sc.name}; brings in ${foreign.join(' and ')}.`
          : `${rn} borrowed from ${sc.name} — ${sc.flavour}. Brings in ${foreign.join(' and ')}, which your home mode doesn't have.`,
        distance: foreign.length,
      });
    }
  }

  /* Ordering: the borrowings that have earned names come first, because
     those are the ones you're most likely to actually reach for. After
     that, fewest foreign notes, then closest to home. A ♭VII should be
     offered long before a Locrian ♭v. */
  out.sort((a, b) =>
    (b.named - a.named) ||
    a.distance - b.distance ||
    Math.abs(a.brightness - home.bright) - Math.abs(b.brightness - home.bright)
  );
  return out;
}

/* Group the palette by source mode, for the reference panel. */
function paletteByMode(tonic, homeMode = 'major', opts = {}) {
  const items = modalInterchangePalette(tonic, homeMode, opts);
  const groups = new Map();
  for (const it of items) {
    if (!groups.has(it.sourceId)) {
      const sc = SCALE_BY_ID[it.sourceId];
      groups.set(it.sourceId, {
        id: sc.id, name: sc.name, flavour: sc.flavour,
        brightness: sc.bright, direction: it.direction, chords: [],
      });
    }
    groups.get(it.sourceId).chords.push(it);
  }
  return [...groups.values()].sort((a, b) => b.brightness - a.brightness);
}

/* The scale degrees of a parallel mode, spelled — used by the reference
   panel to show what you're actually reaching into. */
function parallelModeNotes(tonic, scaleId, preferFlat = false) {
  const sc = SCALE_BY_ID[scaleId];
  if (!sc) return [];
  const tonicName = noteAt(tonic, preferFlat);
  const letterIdx = LETTERS.indexOf(tonicName[0].toUpperCase());
  return sc.degrees.map((d, i) => {
    const targetPc = mod12(tonic + d);
    if (letterIdx === -1) return noteAt(targetPc, preferFlat);
    const li = (letterIdx + i) % 7;
    let delta = targetPc - LETTER_PCS[li];
    if (delta > 6) delta -= 12;
    if (delta < -6) delta += 12;
    if (Math.abs(delta) > 2) return noteAt(targetPc, preferFlat);
    const acc = delta === -2 ? '𝄫' : delta === -1 ? '♭' : delta === 1 ? '♯' : delta === 2 ? '𝄪' : '';
    return LETTERS[li] + acc;
  });
}

export {
  PARALLEL_SCALES, SCALE_BY_ID, HOME_SCALE_ID, DEGREE_NAMES,
  modeChords, chordOnDegree, modalInterchangePalette, paletteByMode,
  parallelModeNotes, foreignDegrees,
};
