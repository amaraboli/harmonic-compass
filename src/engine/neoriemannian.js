/* ============================================================
   NEO-RIEMANNIAN TRANSFORMATIONS  —  Phase 3
   ============================================================

   Everything else in this engine asks "what key are we in, and what
   does this chord do in that key?" This module asks a completely
   different question, and deliberately never mentions a key:

       "Which triads are a hair's breadth away from this one?"

   The idea comes from 19th-century theorist Hugo Riemann, revived by
   David Lewin and Richard Cohn. It only cares about major and minor
   triads, and about how few notes you have to move to get from one to
   another. Three moves generate everything:

     P  (Parallel)       C  →  Cm     keep root + fifth, slide the third
     L  (Leittonwechsel) C  →  Em     keep third + fifth, slide the root
     R  (Relative)       C  →  Am     keep root + third, raise the fifth

   Each one holds TWO common tones and moves a SINGLE voice — P and L by
   a half step, R by a whole step. That's why they sound uncanny rather
   than jarring: almost nothing moves, but the harmonic world changes.

   Chain them and you get the chromatic-mediant vocabulary that film
   composers, Wagner, Radiohead, and the Grateful Dead's spacier moments
   all live in — moves that are smooth to the ear but have no Roman
   numeral in any single key.

   ONE THING TO WATCH, because it bit this file during development:
   a chained move does NOT point the same direction from a major triad
   as from a minor one. LP from C major lands on E (up a major third);
   LP from C minor lands on A♭ minor (down a major third). So every
   direction word below is COMPUTED from the actual interval, never
   hardcoded to the move name.

   IMPORTANT LIMIT, stated honestly: this system is defined only for
   consonant triads (major and minor). Diminished, augmented, and sus
   chords have no P/L/R of their own. For sevenths we operate on the
   triad inside them and flag that we did; for dim/aug/sus we return
   nothing rather than inventing an answer.
   ============================================================ */

import { mod12, qualityFamily, buildChord, noteAt, LETTERS, LETTER_PCS } from './theory.js';

/* A triad here is the minimal thing the system cares about:
   { root: pitchClass, minor: true|false } */

/* ----- The three generators -----
   Each returns the transformed triad. Written as plain arithmetic so the
   music stays readable: "a major triad's L is the minor triad a major
   third above it" is literally the line of code. */

function P(t) {
  // Parallel — same root, opposite gender. C ↔ Cm.
  return { root: t.root, minor: !t.minor };
}

function L(t) {
  // Leading-tone exchange. C → Em (root C falls to B).
  //                        Cm → A♭ (fifth G rises to A♭).
  return t.minor
    ? { root: mod12(t.root + 8), minor: false }
    : { root: mod12(t.root + 4), minor: true };
}

function R(t) {
  // Relative. C → Am (fifth G rises to A).
  //           Cm → E♭ (root C falls to B♭).
  return t.minor
    ? { root: mod12(t.root + 3), minor: false }
    : { root: mod12(t.root + 9), minor: true };
}

const GENERATORS = { P, L, R };

/* Apply a word like "PLP" left to right. */
function applyWord(triad, word) {
  let cur = triad;
  for (const ch of word) {
    const g = GENERATORS[ch];
    if (!g) return null;
    cur = g(cur);
  }
  return cur;
}

/* ----- Describing an interval the way a musician would say it out loud -----
   Used to generate direction text, so it can never contradict the math. */

const INTERVAL_WORDS = {
  0:  'on the same root',
  1:  'up a half step',   11: 'down a half step',
  2:  'up a whole step',  10: 'down a whole step',
  3:  'up a minor 3rd',   9:  'down a minor 3rd',
  4:  'up a major 3rd',   8:  'down a major 3rd',
  5:  'up a 4th',         7:  'up a 5th',
  6:  'a tritone away',
};

function intervalWords(from, to) {
  return INTERVAL_WORDS[mod12(to - from)] || 'away';
}

/* ----- The catalogue of moves worth offering -----

   Single generators first (the smoothest possible motion), then the
   compound moves that have earned their own names in the literature.
   Destinations are always DERIVED by applyWord — these entries carry
   description only, never coordinates, so the labels can't drift out of
   sync with the arithmetic. */

const NR_MOVES = [
  {
    word: 'P', short: 'P', name: 'Parallel',
    why: 'Same root, opposite gender — only the third moves, by a half step. The oldest trick for recoloring a chord without going anywhere.',
  },
  {
    word: 'L', short: 'L', name: 'Leading-tone exchange',
    why: 'Two notes stay put, one slides a half step. From a major chord this lands on the mediant minor — the sound of the floor quietly dropping away.',
  },
  {
    word: 'R', short: 'R', name: 'Relative',
    why: 'The relative major/minor pair. One voice moves a whole step, the other two hold. The most familiar of the three, and the least strange.',
  },
  {
    word: 'PL', short: 'PL', name: 'Chromatic mediant', mediant: true,
    why: 'Two half-step moves in a row land a third away with the gender intact. Pure film-score modulation — sounds vast, costs almost no motion.',
  },
  {
    word: 'LP', short: 'LP', name: 'Chromatic mediant', mediant: true,
    why: 'The mirror of PL — a third away, gender intact, reached by two half steps.',
  },
  {
    word: 'PR', short: 'PR', name: 'Chromatic mediant', mediant: true,
    why: 'A third away with the gender intact, reached via the relative. The lift you hear when a chorus refuses to stay put but nobody actually modulates.',
  },
  {
    word: 'RP', short: 'RP', name: 'Chromatic mediant', mediant: true,
    why: 'A third away with the gender intact, reached via the relative in the other direction. Settles into new territory without ever touching a dominant.',
  },
  {
    word: 'RLP', short: 'N', name: 'Nebenverwandt',
    why: 'From a major chord this is the minor subdominant — the borrowed iv, arrived at by pure voice leading instead of by borrowing. From a minor chord it hands you the major dominant. Chords your ear already loves, reached by different logic.',
  },
  {
    word: 'LPR', short: 'S', name: 'Slide',
    why: 'Keeps only the third and slides everything else a half step. The root moves by a semitone into the opposite gender — genuinely disorienting, and gorgeous.',
  },
  {
    word: 'LPL', short: 'H', name: 'Hexatonic pole',
    why: 'The famous one. Zero common tones, yet every voice moves by only a half step. Cohn called it uncanny — it is the sound of the ground turning over.',
  },
];

/* ----- Voice-leading work -----
   How far do the voices actually travel? The smallest total semitone
   displacement matching each note of one triad to a note of the other.
   For triads this is cheap and exact by brute force. */

function triadPcs(t) {
  return buildChord(t.root, t.minor ? 'min' : 'maj');
}

function voiceWork(a, b) {
  const A = triadPcs(a), B = triadPcs(b);
  const perms = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  let best = Infinity;
  for (const p of perms) {
    let sum = 0;
    for (let i = 0; i < 3; i++) {
      const d = mod12(A[i] - B[p[i]]);
      sum += Math.min(d, 12 - d);
    }
    if (sum < best) best = sum;
  }
  return best;
}

function commonTones(a, b) {
  const B = new Set(triadPcs(b));
  return triadPcs(a).filter(n => B.has(n)).length;
}

/* ----- Spelling the destination the way it would appear on paper -----

   Destinations are pitch classes, so A♭ and G♯ are the same number. The
   correct spelling follows the letter-distance of the move: a chromatic
   mediant a major third BELOW C is A♭ (five letter steps up = A), never
   G♯.

   The one exception is Slide, which moves the root by a chromatic
   semitone — C major slides to C♯ minor, keeping E as the shared third.
   Spelled as D♭ minor its third would have to be F♭, which is nonsense. */

const LETTER_STEPS_BY_SEMITONE = {0:0, 1:1, 2:1, 3:2, 4:2, 5:3, 6:4, 7:4, 8:5, 9:5, 10:6, 11:6};

function spellRoot(fromRootName, fromPc, toPc, { chromaticSemitone = false } = {}) {
  const base = (fromRootName || noteAt(fromPc))[0];
  const letterIdx = LETTERS.indexOf(base.toUpperCase());
  if (letterIdx === -1) return null;
  const interval = mod12(toPc - fromPc);
  const steps = chromaticSemitone ? 0 : LETTER_STEPS_BY_SEMITONE[interval];
  if (steps === undefined) return null;
  const destLetterIdx = (letterIdx + steps) % 7;
  let delta = toPc - LETTER_PCS[destLetterIdx];
  if (delta > 6) delta -= 12;
  if (delta < -6) delta += 12;
  if (Math.abs(delta) > 2) return null; // absurd spelling — let caller fall back
  const acc = delta === -2 ? 'bb' : delta === -1 ? 'b' : delta === 1 ? '#' : delta === 2 ? '##' : '';
  const spelled = LETTERS[destLetterIdx] + acc;

  /* Practical-spelling guard. The letter arithmetic above is strictly
     correct, but it will occasionally hand back a root no working
     musician writes on a chart — Slide from C minor lands on C♭ major,
     which is "right" (it keeps the shared third spelled E♭) and also
     completely unreadable. Roots that need a double accidental, or that
     name a white key with an accidental attached (C♭, F♭, B♯, E♯), fall
     back to the plain enharmonic. Chord TONES are still spelled strictly
     elsewhere in the engine; this guard applies only to the root label
     on a suggestion chip, where legibility wins. */
  const AWKWARD = new Set(['Cb', 'Fb', 'B#', 'E#']);
  if (AWKWARD.has(spelled) || acc === 'bb' || acc === '##') return null;
  return spelled;
}

/* ----- Turning an app chord into a triad this system can use ----- */

function toTriad(chord) {
  if (!chord) return null;
  const fam = qualityFamily(chord.quality);
  if (fam === 'maj') return { root: chord.root, minor: false };
  if (fam === 'min') return { root: chord.root, minor: true };
  return null; // dim, aug, sus — outside the system, and we say so
}

function triadReduction(chord) {
  const t = toTriad(chord);
  if (!t) return { triad: null, reduced: false };
  const plain = chord.quality === 'maj' || chord.quality === 'min';
  return { triad: t, reduced: !plain };
}

function triadName(t, preferFlat = false) {
  return noteAt(t.root, preferFlat).replace('#', '♯').replace('b', '♭') + (t.minor ? 'm' : '');
}

/* Build the display fields for one move's destination. */
function describeMove(move, src, dest, srcRootName) {
  const isSlide = move.short === 'S';
  const rootName = spellRoot(srcRootName, src.root, dest.root, { chromaticSemitone: isSlide });
  const direction = intervalWords(src.root, dest.root);
  const name = move.mediant ? `Chromatic mediant — ${direction}` : move.name;
  return { rootName, direction, name };
}

/* ----- The suggestion track -----

   Every catalogued move from this chord, ranked by how little the voices
   have to travel. Deliberately NOT filtered by key — that is the entire
   point of this module. */

function neoRiemannianMoves(chord, { max = 8 } = {}) {
  const { triad, reduced } = triadReduction(chord);
  if (!triad) return [];

  const srcRootName = chord.rootName || noteAt(chord.root);
  const seen = new Set();
  const out = [];

  for (const m of NR_MOVES) {
    const dest = applyWord(triad, m.word);
    if (!dest) continue;
    if (dest.root === triad.root && dest.minor === triad.minor) continue; // not a move
    const id = dest.root + ':' + dest.minor;
    if (seen.has(id)) continue;
    seen.add(id);

    const d = describeMove(m, triad, dest, srcRootName);
    out.push({
      chord: {
        root: dest.root,
        quality: dest.minor ? 'min' : 'maj',
        ...(d.rootName ? { rootName: d.rootName } : {}),
      },
      word: m.word,
      label: m.short,
      name: d.name,
      direction: d.direction,
      why: m.why,
      work: voiceWork(triad, dest),
      common: commonTones(triad, dest),
      reduced,
    });
  }

  out.sort((a, b) => a.work - b.work || a.word.length - b.word.length);
  return out.slice(0, max);
}

/* ----- Reading an existing progression through this lens -----

   For each adjacent pair, is there a short P/L/R word connecting them?
   We check the named catalogue FIRST — several different words can reach
   the same triad, and "you played a Slide" is more useful than "you
   played an LPR chain" even though they are the same thing. Only if no
   catalogued move matches do we fall back to a breadth-first search.

   This is the useful direction of the tool: naming a move you already
   found by ear. */

function findTransform(fromChord, toChord, maxLen = 3) {
  const a = toTriad(fromChord), b = toTriad(toChord);
  if (!a || !b) return null;
  if (a.root === b.root && a.minor === b.minor) {
    return { word: '', label: '—', name: 'no change', direction: 'on the same root', work: 0, common: 3 };
  }

  const srcRootName = fromChord.rootName || noteAt(fromChord.root);

  // Named catalogue first — matched by where it LANDS, not by the spelling
  // of the word, since several words reach the same triad.
  for (const m of NR_MOVES) {
    const dest = applyWord(a, m.word);
    if (dest.root === b.root && dest.minor === b.minor) {
      const d = describeMove(m, a, dest, srcRootName);
      return {
        word: m.word, label: m.short, name: d.name, direction: d.direction,
        why: m.why, work: voiceWork(a, b), common: commonTones(a, b),
      };
    }
  }

  // Not a named move — is it reachable at all in a few steps?
  let frontier = [{ t: a, word: '' }];
  for (let depth = 1; depth <= maxLen; depth++) {
    const next = [];
    for (const node of frontier) {
      for (const g of ['P', 'L', 'R']) {
        if (node.word.endsWith(g)) continue; // same generator twice = identity
        const t = GENERATORS[g](node.t);
        const word = node.word + g;
        if (t.root === b.root && t.minor === b.minor) {
          return {
            word, label: word, name: `${word} chain`,
            direction: intervalWords(a.root, b.root),
            why: `A ${word} chain — ${word.length} single-voice moves end to end.`,
            work: voiceWork(a, b), common: commonTones(a, b),
          };
        }
        next.push({ t, word });
      }
    }
    frontier = next;
  }
  return null;
}

/* Annotate a whole progression: which transitions have a Neo-Riemannian
   reading, and which are ordinary functional motion the other engine
   already explains better. */
function analyzeTransforms(chords) {
  const out = [];
  for (let i = 0; i < chords.length - 1; i++) {
    out.push({ from: i, to: i + 1, transform: findTransform(chords[i], chords[i + 1]) });
  }
  return out;
}

/* ----- Tonnetz coordinates -----

   The Tonnetz ("tone network") is the map this system lives on: a grid
   where moving right goes up a perfect fifth and moving up goes up a
   major third. Every triangle on the grid is a triad, and P/L/R are the
   three ways of flipping a triangle across one of its edges — which is
   exactly why each holds two common tones.

   Returns lattice coordinates for a pitch class so a component can draw
   the thing without knowing any of this. x = fifths, y = major thirds. */

function tonnetzCoord(pitchClass, xRange = 6, yRange = 3) {
  let best = null;
  for (let y = -yRange; y <= yRange; y++) {
    for (let x = -xRange; x <= xRange; x++) {
      if (mod12(7 * x + 4 * y) !== mod12(pitchClass)) continue;
      const d = x * x + y * y;
      if (!best || d < best.d) best = { x, y, d };
    }
  }
  return best ? { x: best.x, y: best.y } : { x: 0, y: 0 };
}

export {
  P, L, R, applyWord, toTriad, triadName, triadPcs, spellRoot, intervalWords,
  voiceWork, commonTones, neoRiemannianMoves, findTransform,
  analyzeTransforms, tonnetzCoord, NR_MOVES,
};
