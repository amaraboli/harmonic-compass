/* ============================================================
   CHORD-SCALE SUGGESTIONS — what to improvise, chord by chord.
   ============================================================
   Grounded in the chord-scale system as codified in jazz pedagogy
   (Berklee's chord-scale method; Nettles & Graf, "The Chord Scale
   Theory"; Levine, "The Jazz Theory Book"): every chord, heard in its
   harmonic context, implies a scale — usually several, ranked from
   "safe default" to "spicier color."

   The core insight this module encodes: "what key am I in" is the wrong
   question at the chord level. Two different questions get answered here:

   1. DIATONIC chords — the notes don't change, the FRAMING does. Over
      the ii of C major you're still playing C-major notes, but the scale
      is D Dorian: D is home, and the phrasing targets shift. So for any
      diatonic chord, the default suggestion is the PARENT SCALE'S MODE
      rooted on the chord — derived, not looked up, so it's always right
      for every key and every mode we detect (major, minor, mixolydian,
      dorian).

   2. NON-DIATONIC moments — secondary dominants, borrowed chords, the
      V7 in minor — where the pitch set genuinely changes. This is where
      real theory knowledge pays off, and where each suggestion carries
      a "why" so the tool teaches instead of dictates.

   Every suggestion also includes a SIMPLE tier — pentatonic/blues — the
   universal low-theory entry point that is always a legitimate answer.

   Returns: [{ scaleId, rootPc, rootName, name, tier, why }]
     tier: 'default' (the textbook answer, first)
         | 'color'   (legitimate alternatives, more tension/flavor)
         | 'simple'  (pentatonic/blues — fewer notes, zero wrong ones)
   ============================================================ */

import { SCALE_LIBRARY, bestRootName } from './library.js';
import { mod12, qualityFamily } from './theory.js';

const byId = Object.fromEntries(SCALE_LIBRARY.map(s => [s.id, s]));

/* The seven modes in parent-scale order — index = scale degree of the
   parent major scale a chord is rooted on. This is how diatonic
   suggestions are DERIVED rather than tabulated: find the chord's degree
   within the parent major collection, take that mode. */
const MODE_BY_DEGREE = { 0:'ionian', 2:'dorian', 4:'phrygian', 5:'lydian', 7:'mixolydian', 9:'aeolian', 11:'locrian' };

/* Where does each detected key mode sit relative to its parent major
   collection? (minor = 3 semitones below relative major, i.e. parent
   major sits at +3; mixolydian's parent major at +5; dorian's at +10) */
const PARENT_MAJOR_OFFSET = { major: 0, minor: 3, mixolydian: 5, dorian: 10 };

function make(scaleId, rootPc, tier, why) {
  const s = byId[scaleId];
  if (!s) return null;
  const rootName = bestRootName(rootPc, s.intervals, s.letterSteps);
  return { scaleId, rootPc, rootName, name: `${rootName} ${s.name}`, tier, why };
}

/* The simple tier: the low-theory fallback that is always legitimate.
   Minor-family chords take the minor pentatonic/blues on their own root;
   major-family and dominant chords take the major pentatonic, with the
   blues scale as the grittier option over dominants. */
function simpleTier(rootPc, fam) {
  if (fam === 'min') return [
    make('min-pent', rootPc, 'simple', 'Five notes, no wrong ones — the minor pentatonic always works over a minor chord.'),
    make('min-blues', rootPc, 'simple', 'The pentatonic plus the ♭5 blue note — lean into it and release.'),
  ];
  if (fam === 'dim') return []; // pentatonics clash with diminished — omit rather than mislead
  return [
    make('maj-pent', rootPc, 'simple', 'Five notes, no wrong ones — the major pentatonic always works here.'),
  ];
}

/* "Blues over major" — the minor blues scale played against a major-family
   chord. This is deliberately NOT in simpleTier: it's not risk-free like a
   pentatonic, it's an intentional clash (the blues ♭3 rubbing against the
   chord's own major 3rd). That clash IS the blues sound — the bend between
   minor and major third is the entire technique, not a mistake — but calling
   it "simple" alongside truly can't-miss options would be dishonest about
   what it actually does. It's foundational blues/rock vocabulary (Chuck
   Berry through SRV through Jerry Garcia) and belongs wherever a major or
   dominant chord shows up, independent of whichever function that chord
   is playing in the key. */
function bluesOverMajor(rootPc) {
  return make('min-blues', rootPc, 'color',
    'Blues over major — the minor blues scale played against this major chord. The ♭3 rubbing the chord\'s own major 3rd is the classic blues "worry" bend, and the ♭5 is the note you found by ear. Foundational rock/blues vocabulary, not a mistake.');
}

/* Main entry.
   chord    — {root, quality}
   keyTonic — tonic pitch class of the governing key (the SECTION's key
              when sections modulate — caller's responsibility)
   keyMode  — 'major' | 'minor' | 'mixolydian' | 'dorian'
   next     — the following chord, if any (secondary-dominant detection) */
function chordScaleSuggestions(chord, keyTonic, keyMode, next = null) {
  if (!chord) return [];
  const deg = mod12(chord.root - keyTonic);
  const fam = qualityFamily(chord.quality);
  const out = [];

  const parentMajor = mod12(keyTonic + (PARENT_MAJOR_OFFSET[keyMode] ?? 0));
  const degInParent = mod12(chord.root - parentMajor);
  const parentMode = MODE_BY_DEGREE[degInParent];

  /* Quality families expected on each parent-scale degree — the same
     diatonic test the key detector uses, kept local to stay decoupled.
     A dim7 is excluded even on the vii° seat: its diminished 7th lies
     OUTSIDE the parent scale, so Locrian would be missing one of the
     chord's own notes — it takes the symmetric scale instead, below. */
  const DIATONIC_FAM = { 0:'maj', 2:'min', 4:'min', 5:'maj', 7:'maj', 9:'min', 11:'dim' };
  const isDiatonic = parentMode !== undefined && chord.quality !== 'dim7' &&
    (DIATONIC_FAM[degInParent] === fam || fam === 'sus');

  // --- The V7 in a MINOR key: the one diatonic-ish spot where the pitch
  // set genuinely changes (harmonic minor's raised 7th). Handle before the
  // generic diatonic path so it gets its rightful default.
  const isMinorDominant = keyMode === 'minor' && deg === 7 && (fam === 'maj');
  if (isMinorDominant) {
    out.push(make('phrygian-dominant', chord.root, 'default',
      'The V in a minor key comes from harmonic minor — this is that scale heard from the dominant\'s root. The ♭9 is the color; the major 3rd is the pull home.'));
    out.push(make('altered', chord.root, 'color',
      'Maximum tension before resolving to the i — every extension altered.'));
    out.push(make('dim-hw', chord.root, 'color',
      'Half-whole diminished — the 7♭9 sound, tension with symmetry.'));
    out.push(bluesOverMajor(chord.root));
    out.push(...simpleTier(chord.root, 'maj'));
    return out.filter(Boolean);
  }

  if (isDiatonic) {
    // --- Diatonic: the parent scale, reframed from this chord's root.
    const modeScale = byId[parentMode];
    const whyByMode = {
      ionian: 'The key\'s own scale, and this chord is home — everything resolves toward where you already are. Watch the 4th: it rubs against the chord\'s 3rd if you sit on it.',
      dorian: 'Same notes as the key, but heard from here this is Dorian — the natural 6 is the color note that makes lines over this chord glow.',
      phrygian: 'The key\'s notes framed from here give Phrygian — the ♭2 right above your root is the dramatic, Spanish-leaning color.',
      lydian: 'From this chord the key\'s notes read as Lydian — the ♯4 floats instead of pulling, the brightest sound in the key.',
      mixolydian: 'The dominant\'s home scale — target the 3rd and ♭7 (the guide tones); they define the chord and steer the resolution.',
      aeolian: 'The key\'s notes from the relative-minor seat — melancholy without any chromatic surprises.',
      locrian: 'The diminished seat of the key — unstable by design; use it to pass through, not to land.',
    };
    out.push(make(parentMode, chord.root, 'default', whyByMode[parentMode] || 'The key\'s parent scale, rooted on this chord.'));

    // Function-specific color options — where a diatonic chord can take more
    if (degInParent === 7 && (fam === 'maj')) { // the V of a major key
      out.push(make('lydian-dominant', chord.root, 'color',
        'Raise the 4 — a ♯11 shimmer over the dominant, modern and floaty.'));
      out.push(make('altered', chord.root, 'color',
        'Trade every safe extension for tension — strongest possible pull into the I.'));
      out.push(make('bebop-dom', chord.root, 'color',
        'Mixolydian plus a passing natural 7 — keeps eighth-note lines landing chord tones on the beat.'));
    }
    if (parentMode === 'dorian') {
      out.push(make('mel-minor', chord.root, 'color',
        'Melodic minor from the same root — raises the 7th too, a smoother modern-minor sheen.'));
    }
    if (parentMode === 'ionian') {
      out.push(make('lydian', chord.root, 'color',
        'Borrow the ♯4 — sidesteps the scale\'s only awkward note against this chord.'));
      out.push(make('bebop-maj', chord.root, 'color',
        'A passing ♯5 keeps stepwise lines rhythmically locked to the chord tones.'));
    }
    if (fam === 'maj') out.push(bluesOverMajor(chord.root));
    out.push(...simpleTier(chord.root, fam));
    return out.filter(Boolean);
  }

  // --- Non-diatonic: the moments where the pitch set genuinely changes.

  // Secondary dominant: a dominant-family chord resolving down a fifth.
  const resolvesDownFifth = next && mod12(next.root - chord.root) === 5;
  if (fam === 'maj' && ['7','9','13','7b9','7#9','7b5','7#5','7#11','maj','aug7','11'].includes(chord.quality) && resolvesDownFifth) {
    out.push(make('mixolydian', chord.root, 'default',
      'A dominant borrowed to point at the next chord — its own Mixolydian is the safe frame while it lasts.'));
    out.push(make('lydian-dominant', chord.root, 'color',
      'The ♯11 color — especially natural if this chord is a tritone-sub or backdoor dominant.'));
    out.push(make('dim-hw', chord.root, 'color',
      'Half-whole diminished — instant 7♭9 tension aimed at the resolution.'));
    out.push(make('altered', chord.root, 'color',
      'Full alteration — the hardest possible lean into where this chord is going.'));
    out.push(bluesOverMajor(chord.root));
    out.push(...simpleTier(chord.root, 'maj'));
    return out.filter(Boolean);
  }

  // Quality-driven mappings for the rest of the chromatic vocabulary
  if (fam === 'dim') {
    if (chord.quality === 'dim7') {
      out.push(make('dim-wh', chord.root, 'default',
        'Whole-half diminished — the scale and the °7 chord share the same symmetric DNA.'));
    } else {
      out.push(make('locrian', chord.root, 'default',
        'Locrian matches the half-diminished sound — every note of the chord sits inside it.'));
      out.push(make('dim-wh', chord.root, 'color',
        'Whole-half diminished — a more angular, symmetric take.'));
    }
    return out.filter(Boolean);
  }
  if (chord.quality === 'aug' || chord.quality === '7#5') {
    out.push(make('whole-tone', chord.root, 'default',
      'Whole tone shares the augmented chord\'s raised 5th — dreamlike, no gravity.'));
    out.push(make('altered', chord.root, 'color',
      'If this is really a dominant in disguise, the altered scale supplies the tension.'));
    return out.filter(Boolean);
  }

  // Borrowed / chromatic chords, by family:
  if (fam === 'maj') {
    // ♭VII, ♭VI, ♭III, ♭II in major — the classic borrowed major triads.
    // Lydian is the standard chord-scale for a borrowed major chord: it
    // keeps the chord's own notes and avoids implying a key it isn't in.
    const isDominantQual = ['7','9','13','7b9','7#9','7b5','7#5','7#11','11','aug7'].includes(chord.quality);
    if (isDominantQual) {
      out.push(make('mixolydian', chord.root, 'default',
        'A dominant-quality chord outside the key — its own Mixolydian is home base while it lasts.'));
      out.push(make('lydian-dominant', chord.root, 'color',
        'The ♯11 version — standard for backdoor ♭VII7s and tritone subs.'));
    } else {
      out.push(make('lydian', chord.root, 'default',
        'The standard scale for a borrowed major chord — keeps its color without dragging in a key it doesn\'t belong to.'));
      out.push(make('ionian', chord.root, 'color',
        'Plain major from the chord root — simpler, slightly more grounded.'));
    }
    out.push(bluesOverMajor(chord.root));
    out.push(...simpleTier(chord.root, 'maj'));
    return out.filter(Boolean);
  }
  if (fam === 'min') {
    out.push(make('dorian', chord.root, 'default',
      'Dorian is the default minor color for a chord outside the key — minor without committing to a tonic.'));
    out.push(make('aeolian', chord.root, 'color',
      'Natural minor — darker, heavier than Dorian\'s raised 6.'));
    out.push(...simpleTier(chord.root, 'min'));
    return out.filter(Boolean);
  }

  // sus and anything else: the parent scale still frames it if one exists
  if (parentMode) {
    out.push(make(parentMode, chord.root, 'default',
      'The key\'s parent scale from this root — sus chords take the surrounding harmony\'s color.'));
  }
  if (fam === 'maj') out.push(bluesOverMajor(chord.root));
  out.push(...simpleTier(chord.root, fam));
  return out.filter(Boolean);
}

export { chordScaleSuggestions };
