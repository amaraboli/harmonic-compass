import { QUALITIES, chordNoteNames } from './theory.js';

/* ============================================================
   REFERENCE LIBRARY — scales and chords, as engine knowledge.
   ============================================================
   This is deliberately a DATA module, not a UI module. The reference
   tab reads it to render a browsable library; the future chord-scale
   suggestion engine (Phase 3, item 1) will read the SAME scale
   definitions to recommend improvisation choices per chord. One
   source of truth, two consumers — exactly the "engine, not UI"
   principle the whole project is built on.

   Intervals are semitones from the root, ascending, root always 0.
*/

// Semitone offset → scale-degree label, relative-to-major convention.
// Same convention already used for Roman numerals (romanNumeral in
// theory.js) — one consistent way to name "distance from home" everywhere.
const DEGREE_LABEL = {
  0: '1', 1: '♭2', 2: '2', 3: '♭3', 4: '3', 5: '4',
  6: '♭5', 7: '5', 8: '♭6', 9: '6', 10: '♭7', 11: '7',
};

function degreeFormula(intervals) {
  return intervals.map(i => DEGREE_LABEL[i]).join(' – ');
}

/* Step formula — the "whole-whole-half" shape musicians actually memorize.
   Derived from the intervals themselves so it can never drift out of sync
   with the note data. A 3-semitone gap (harmonic minor's ♭6→7) is an
   augmented second, written W+H. */
const STEP_NAME = { 1: 'H', 2: 'W', 3: 'W+H', 4: 'W+W' };
function stepFormula(intervals) {
  const withOctave = [...intervals, 12];
  const steps = [];
  for (let i = 0; i < withOctave.length - 1; i++) {
    const gap = withOctave[i + 1] - withOctave[i];
    steps.push(STEP_NAME[gap] || `${gap}s`);
  }
  return steps.join(' – ');
}

/* Standard reference spellings for the 12 roots — the names these scales
   are actually printed under (D♭ not C♯ for the flat side, F♯ not G♭).
   Independent of whatever key the current progression is in: a reference
   chart shouldn't re-spell itself based on the song you happen to be writing. */

const LETTERS_7 = ['C','D','E','F','G','A','B'];
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
// Fallback letter-step per interval, for scales that aren't 7-note

/* Spell a scale properly, the way it would be written on a staff.

   SEVEN-note scales use seven consecutive letter names — one per degree,
   no repeats, no skips. That rule is what makes Lydian's raised 4th an F♯
   (the 4th letter) rather than a G♭, even though they're the same piano key.
   Getting this wrong is what makes a reference chart look amateurish to
   anyone who reads music.

   Non-heptatonic scales (pentatonic, blues, the 8-note diminished and bebop
   scales) CAN'T follow that rule — there aren't 7 degrees to map. Forcing
   letter-steps on them produces absurdities like a D♭ blues scale containing
   "A𝄫". Real blues charts don't do that: they use plain enharmonic names
   following the root's own accidental preference (E♭ blues → E♭ G♭ A♭ A B♭ D♭).
   So that's what we do. */
/* The 12 roots, with BOTH plausible spellings where a black key has two.

   Which one is right depends on the scale, not the pitch: there is no such
   thing as "G♯ major" in practice (it would need an F𝄪) — that scale is
   called A♭ major. But "G♯ blues" is perfectly standard, while A♭ blues
   would need an E𝄫. Published charts pick whichever spelling makes the
   scale spell cleanly, and so do we — see bestRootName below. */
const ROOT_CANDIDATES = {
  0:  ['C'],        1:  ['C♯','D♭'], 2:  ['D'],
  3:  ['E♭','D♯'],  4:  ['E'],       5:  ['F'],
  6:  ['F♯','G♭'],  7:  ['G'],       8:  ['A♭','G♯'],
  9:  ['A'],        10: ['B♭','A♯'], 11: ['B'],
};

const SHARP_NAMES = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const FLAT_NAMES_REF = ['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
/* Letter-step per interval, for scales that don't have exactly 7 degrees.
   Crucially, ♭5 (6) and 5 (7) BOTH map to the fifth letter — that's what
   lets the blues scale render its signature pair correctly (in B: F and F♯,
   not F and G♭, which would be two different letters and plainly wrong). */
const DEFAULT_LETTER_STEP = { 0:0, 1:1, 2:1, 3:2, 4:2, 5:3, 6:4, 7:4, 8:5, 9:5, 10:6, 11:6 };

function spellScale(rootPc, rootName, intervals, letterStepsOverride = null) {
  const rootLetterIdx = LETTERS_7.indexOf(rootName[0]);
  const rootAcc = rootName.slice(1); // ♭ / ♯ / ''
  const rootActualPc = (LETTER_PC[rootName[0]] + (rootAcc === '♯' ? 1 : rootAcc === '♭' ? -1 : 0) + 12) % 12;
  const heptatonic = intervals.length === 7;

  const hasFlatDegrees = intervals.some(iv => iv === 3 || iv === 6 || iv === 8 || iv === 10);
  const useFlats = rootAcc === '♭' ? true : rootAcc === '♯' ? false : hasFlatDegrees;
  const chromatic = (pcv) => (useFlats ? FLAT_NAMES_REF : SHARP_NAMES)[pcv];

  return intervals.map((iv, i) => {
    const step = letterStepsOverride ? letterStepsOverride[i]
               : heptatonic ? i                      // one letter per degree
               : DEFAULT_LETTER_STEP[iv];
    const letter = LETTERS_7[(rootLetterIdx + step) % 7];
    const targetPc = (rootActualPc + iv) % 12;

    let delta = targetPc - LETTER_PC[letter];
    if (delta > 6) delta -= 12;
    if (delta < -6) delta += 12;

    // A double accidental means this root spelling is wrong for this scale.
    // bestRootName() scores that and picks the other spelling; if we still
    // land here, fall back to a plain readable name.
    if (Math.abs(delta) > 1) return chromatic(targetPc);

    return letter + (delta === -1 ? '♭' : delta === 1 ? '♯' : '');
  });
}

/* Pick the root spelling that makes THIS scale spell correctly.
   Penalises spellings that force a fallback (double accidental) or that
   produce a letter clash in a 7-note scale (two degrees sharing a letter —
   always a sign the root is spelled wrong). Ties break toward the first,
   more conventional candidate. */
function bestRootName(rootPc, intervals, letterSteps = null) {
  const candidates = ROOT_CANDIDATES[rootPc];
  if (candidates.length === 1) return candidates[0];

  let best = candidates[0], bestScore = Infinity;
  for (const name of candidates) {
    const notes = spellScale(rootPc, name, intervals, letterSteps);
    let score = 0;
    // A fallback name won't match the expected letter — detect and punish
    const rootLetterIdx = LETTERS_7.indexOf(name[0]);
    notes.forEach((n, i) => {
      const step = letterSteps ? letterSteps[i]
                 : intervals.length === 7 ? i
                 : DEFAULT_LETTER_STEP[intervals[i]];
      const expected = LETTERS_7[(rootLetterIdx + step) % 7];
      if (n[0] !== expected) score += 10; // spelling broke down
      score += (n.match(/[♯♭]/g) || []).length; // prefer fewer accidentals
    });
    if (intervals.length === 7 && new Set(notes.map(n => n[0])).size !== 7) score += 50;
    if (score < bestScore) { bestScore = score; best = name; }
  }
  return best;
}

const SCALE_LIBRARY = [
  // ----- the seven modes -----
  { id: 'ionian', name: 'Ionian (Major)', category: 'modes', intervals: [0,2,4,5,7,9,11],
    aka: 'Major scale',
    use: 'The default "home" sound. Use over a I chord or any straightforwardly major-key passage — it\'s the scale everything else in Western tonal music is measured against.' },
  { id: 'dorian', name: 'Dorian', category: 'modes', intervals: [0,2,3,5,7,9,10],
    aka: 'Minor with a natural 6th',
    use: 'The standard choice over a ii chord in a major key, and the defining color of minor-key jazz and modal rock (So What, Oye Como Va). Brighter than natural minor because of the raised 6th.' },
  { id: 'phrygian', name: 'Phrygian', category: 'modes', intervals: [0,1,3,5,7,8,10],
    aka: 'Minor with a ♭2',
    use: 'Dark, Spanish/flamenco-flavored color. The ♭2 right above the root is the signature move — resolve down into the root for the classic Phrygian cadence sound.' },
  { id: 'lydian', name: 'Lydian', category: 'modes', intervals: [0,2,4,6,7,9,11],
    aka: 'Major with a ♯4',
    use: 'The "floating," cinematic major sound (film scores, modern jazz IV chords). Use over a IV chord that\'s being treated as a temporary tonic, or anywhere you want major without the pull of the perfect 4th.' },
  { id: 'mixolydian', name: 'Mixolydian', category: 'modes', intervals: [0,2,4,5,7,9,10],
    aka: 'Major with a ♭7',
    use: 'THE dominant-7 scale — use over any V7 or blues/rock/funk tonic-as-dominant-7 sound. No leading tone, so it never insists on resolving; that\'s exactly why it vamps so well (most of the Grateful Dead songbook lives here).' },
  { id: 'aeolian', name: 'Aeolian (Natural Minor)', category: 'modes', intervals: [0,2,3,5,7,8,10],
    aka: 'Natural minor',
    use: 'The default minor-key scale — use over i, iv, and ♭VII in a minor-key passage that isn\'t reaching for the harder pull of the harmonic-minor leading tone.' },
  { id: 'locrian', name: 'Locrian', category: 'modes', intervals: [0,1,3,5,6,8,10],
    aka: 'Diminished-feeling mode',
    use: 'The unstable one — ♭5 above the root means it never feels like home. Mostly a half-diminished (m7♭5 / ii° in minor) color scale, rarely a true tonic scale.' },

  // ----- pentatonic & blues -----
  { id: 'maj-pent', name: 'Major Pentatonic', category: 'pentatonic-blues', intervals: [0,2,4,7,9],
    use: 'Five notes, zero wrong notes — the safest, most universally singable scale over a major I or IV chord. Removes the 4th and 7th (the two notes most likely to clash), which is exactly why it always sounds "right."' },
  { id: 'min-pent', name: 'Minor Pentatonic', category: 'pentatonic-blues', intervals: [0,3,5,7,10],
    use: 'The rock/blues lead guitar scale, full stop. Use over a minor i, or over a dominant-7 blues progression (its ♭3 becomes the "blue note" against the chord\'s major 3rd).' },
  { id: 'min-blues', name: 'Minor Blues Scale', category: 'pentatonic-blues', intervals: [0,3,5,6,7,10],
    use: 'Minor pentatonic plus the ♭5 "blue note" passing tone between the 4th and 5th. The bent, wailing sound of blues and blues-rock soloing.' },
  { id: 'maj-blues', name: 'Major Blues Scale', category: 'pentatonic-blues', intervals: [0,2,3,4,7,9],
    use: 'Major pentatonic plus a ♭3 passing tone that slides into the major 3rd — the country-blues and boogie-woogie sound, brighter than the minor blues scale.' },

  // ----- harmonic / melodic minor -----
  { id: 'harm-minor', name: 'Harmonic Minor', category: 'minor-variants', intervals: [0,2,3,5,7,8,11],
    use: 'Natural minor with a raised 7th, which is what actually creates a real V chord (major dominant) in a minor key — use it specifically over that V or V7 for the strongest pull back to i. The gap between ♭6 and 7 gives it a distinctive "exotic" half-step-and-a-half sound.' },
  { id: 'mel-minor', name: 'Melodic Minor (jazz form)', category: 'minor-variants', intervals: [0,2,3,5,7,9,11],
    aka: 'Jazz minor',
    use: 'Minor with both the 6th and 7th raised — smooths out the awkward gap in harmonic minor. The foundational scale for a whole family of modern-jazz sounds (its modes cover altered dominants and Lydian-dominant color).' },

  // ----- dominant colors -----
  // The scales that live over dominant-function chords specifically —
  // added because chord-scale suggestion needs them, and they're exactly
  // the sounds "the key's scale" can never tell you about.
  { id: 'phrygian-dominant', name: 'Phrygian Dominant', category: 'dominant-colors', intervals: [0,1,4,5,7,8,10],
    aka: '5th mode of harmonic minor',
    use: 'THE scale for a V7 in a minor key — it\'s the parent harmonic minor heard from the dominant\'s root. The ♭9-against-major-3 clash is the Spanish/klezmer/flamenco sound; resolve it into the i and it feels inevitable.' },
  { id: 'lydian-dominant', name: 'Lydian Dominant', category: 'dominant-colors', intervals: [0,2,4,6,7,9,10],
    aka: '4th mode of melodic minor',
    use: 'Mixolydian with a ♯4 — the standard color for a dominant 7♯11, a tritone substitution, or a backdoor ♭VII7. Brighter and floatier than plain Mixolydian; the ♯4 is the note to show off.' },
  { id: 'altered', name: 'Altered Scale', category: 'dominant-colors', intervals: [0,1,3,4,6,8,10],
    aka: '7th mode of melodic minor (super-locrian)',
    /* Conventional jazz spelling repeats a letter on purpose: the ♯9 and the
       major 3rd are the scale's defining pair, and charts write them as ♭3
       and 3 (in C: E♭ and E). Strict 7-letter spelling would demand a
       double-flat nobody prints. */
    letterSteps: [0,1,2,2,4,5,6],
    use: 'Maximum dominant tension: every extension is altered (♭9, ♯9, ♭5, ♯5). Use over a V7 that\'s heading home HARD — the more outside it sounds in the moment, the sweeter the resolution lands. Modern jazz\'s default "burning" V7 sound.' },

  // ----- symmetric -----
  { id: 'whole-tone', name: 'Whole Tone', category: 'symmetric', intervals: [0,2,4,6,8,10],
    // Six notes, six letters — conventionally written with sharps (C D E F♯ G♯ A♯),
    // so the letter steps are given explicitly rather than derived by interval.
    letterSteps: [0,1,2,3,4,5],
    use: 'Every step a whole step — no leading tone, no real "home." Classic dreamy/ambiguous impressionist color (Debussy) and a go-to over augmented or 7♯5 dominant chords.' },
  { id: 'dim-wh', name: 'Diminished (Whole-Half)', category: 'symmetric', intervals: [0,2,3,5,6,8,9,11],
    use: 'Alternating whole/half steps starting with a whole step. Use over a diminished-7th chord — the scale and the chord share the same symmetric DNA.' },
  { id: 'dim-hw', name: 'Diminished (Half-Whole)', category: 'symmetric', intervals: [0,1,3,4,6,7,9,10],
    use: 'Same alternation, starting with a half step instead. The standard choice over an altered dominant 7♭9/♯9 chord — jazz players\' go-to for "outside but controlled" tension.' },

  // ----- bebop -----
  { id: 'bebop-dom', name: 'Bebop Dominant', category: 'bebop', intervals: [0,2,4,5,7,9,10,11],
    use: 'Mixolydian plus a passing major 7th between the ♭7 and the octave. That extra note keeps chord tones landing on strong beats when you run straight eighth notes — the technical trick behind the classic bebop line sound.' },
  { id: 'bebop-maj', name: 'Bebop Major', category: 'bebop', intervals: [0,2,4,5,7,8,9,11],
    use: 'Major scale plus a passing ♯5/♭6 between the 5th and 6th, for the same rhythmic reason as bebop dominant — keeps eighth-note lines landing on chord tones on the beat.' },
];

/* Chord "when to use it" annotations, layered onto the existing QUALITIES
   table in theory.js (which already has intervals/symbol/name — no need
   to duplicate that). Keyed by the same quality id used everywhere else
   in the engine, so this stays in sync automatically. */
const CHORD_USAGE = {
  maj:    'The tonic sound. Stable, resolved, home.',
  min:    'The minor tonic, or any ii/iii/vi in a major key — softer, more introspective than major.',
  dim:    'Unstable by design — almost always a passing or leading-tone chord (vii° in major, ii° in minor), pulling toward whatever comes next.',
  aug:    'A major triad with a raised 5th — restless, unresolved, often used as a passing chord between a I and a vi, or for cinematic tension.',
  sus2:   'Suspended, ambiguous major/minor color — the 3rd is replaced by the 2nd, so it floats without committing to a mode.',
  sus4:   'The classic "hold before the resolve" — almost always followed by resolving the 4th down to the 3rd, landing on a plain major or minor triad.',
  '5':    'Just root and fifth — no 3rd means no major/minor commitment at all. The rock power chord, built for distortion and ambiguity.',
  '6':    'A major triad plus the 6th — softer and jazzier than a plain major triad, common as a I chord in swing and jazz standards.',
  m6:     'A minor triad plus a natural 6th — a bittersweet, slightly unresolved minor sound, common as a i chord in jazz minor.',
  '6/9':  'Major 6 plus a 9th on top — a lush, "finished" jazz tonic voicing, common as a final chord.',
  '7':    'The dominant 7 — the chord that most wants to resolve down a fifth (V7→I). Also the whole sound of blues, funk, and Mixolydian vamps.',
  maj7:   'A major triad plus the major 7th — smooth, sophisticated, the default jazz-ballad tonic sound (as opposed to the more grounded plain major triad).',
  min7:   'The minor 7 — the standard ii chord in jazz ii-V-I turnarounds, and a softer minor tonic than a plain minor triad.',
  mMaj7:  'Minor triad with a major 7th — an unusual, tense, "spy movie" color; the raised 7th wants to resolve up even though the chord itself is minor.',
  m7b5:   'The half-diminished chord — the standard ii in a minor-key ii-V-i, one step short of a full diminished 7th.',
  dim7:   'The fully symmetric diminished 7th — every note is a minor 3rd from the next, so it can resolve in four different directions. Classic secondary-leading-tone color.',
  '7sus4': 'A dominant 7 with the 3rd replaced by the 4th — tension without committing to major or minor, common in gospel and modern pop cadences.',
  aug7:   'A dominant 7 with a raised 5th — extra pull toward the next chord, common as a V7 substitute in jazz turnarounds.',
  add9:   'A major triad with a 9th added, no 7th — brighter and more open than a maj7, a very common modern-pop tonic voicing.',
  madd9:  'A minor triad with a 9th added, no 7th — the minor equivalent, softly colored without jazz-chord weight.',
  add11:  'A major triad with the 11th (4th, an octave up) added — an open, suspended-feeling color used sparingly since the 11th can clash with the 3rd.',
  '9':    'Dominant 7 plus a 9th — richer than a plain 7, still wants to resolve down a fifth, common in funk and R&B.',
  maj9:   'Major 7 plus a 9th — the quintessential lush jazz/neo-soul tonic chord.',
  m9:     'Minor 7 plus a 9th — a rich, contemporary minor ii or i chord.',
  '7b9':  'Dominant 7 with a flat 9 — a harder, more dissonant pull toward resolution, common in jazz and flamenco-tinged harmony.',
  '7#9':  'Dominant 7 with a sharp 9 — the "Hendrix chord," a bluesy clash of major 3rd and implied minor 3rd (♯9 = enharmonic ♭3) in one voicing.',
  '7b5':  'Dominant 7 with a flattened 5th — a classic tritone-substitution-adjacent color, ambiguous and jazzy.',
  '7#5':  'Dominant 7 with a raised 5th — same idea as aug7, extra outward pull before resolving.',
  '11':   'Dominant 9 plus an 11th — dense and suspended-feeling; often voiced with the 3rd omitted to avoid the clash with the 11th.',
  m11:    'Minor 9 plus an 11th — a lush, open modern-jazz minor color, the 11th sits naturally since there\'s no major 3rd to clash with.',
  '7#11': 'Dominant 7 with a raised 11th (♯4) — the Lydian-dominant sound, common over a tritone substitution or a IV7 in a major-key blues.',
  '13':   'Dominant 7 stacked all the way to the 13th — the fullest, richest dominant color, common as a final V chord in big-band and jazz voicings.',
  maj13:  'Major 7 stacked to the 13th — the most harmonically "complete" major tonic chord in common jazz vocabulary.',
  m13:    'Minor 7 stacked to the 13th — a lush, complete minor tonic or ii chord voicing.',
};

/* Same idea for chords: A♭maj7 is standard, G♯maj7 would need a D𝄪.
   Chord spelling itself is already handled correctly by theory.js
   (chordNoteNames knows a dim7's 7th is a diminished 7th, not a 6th) —
   this just picks which of the two enharmonic roots to hand it. */
function bestChordRootName(rootPc, quality) {
  const candidates = ROOT_CANDIDATES[rootPc];
  if (candidates.length === 1) return candidates[0];
  let best = candidates[0], bestScore = Infinity;
  for (const name of candidates) {
    const notes = chordNoteNames({ root: rootPc, quality, rootName: name });
    let score = 0;
    for (const n of notes) {
      if (n.includes('𝄫') || n.includes('𝄪')) score += 10;
      score += (n.match(/[♯♭]/g) || []).length;
    }
    if (score < bestScore) { bestScore = score; best = name; }
  }
  return best;
}

export { SCALE_LIBRARY, CHORD_USAGE, DEGREE_LABEL, ROOT_CANDIDATES, degreeFormula, stepFormula, spellScale, bestRootName, bestChordRootName };
