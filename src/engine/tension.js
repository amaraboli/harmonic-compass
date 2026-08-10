/* ============================================================
   HARMONIC TENSION CURVE  —  Phase 3
   ============================================================

   Every progression has a shape: somewhere it leans away from home,
   somewhere it strains, somewhere it lets go. Players feel this without
   naming it. This module draws it.

   Tension here is built from three ingredients that a musician can
   actually argue with, kept separate so you can see which one is doing
   the work in any given chord:

     1. FUNCTION   — where the chord sits in the key's push and pull.
                     Tonic is rest. Subdominant is departure. Dominant is
                     the strain that wants to snap back.

     2. COLOR      — how much bite the chord has on its own terms, before
                     any key is considered. A plain triad has none. A
                     7♭9 has a great deal. Measured from interval
                     content, not from the chord's name, so extensions
                     and alterations are counted honestly.

     3. OUTSIDENESS — how far the chord reaches beyond the key's scale.
                     A borrowed ♭VI is only mildly outside; a chord with
                     three foreign notes is a long way from home.

   A NOTE ON THE NUMBERS: the COLOR ingredient below uses Huron's (1994)
   aggregate dyadic consonance weights for the six interval classes, from
   "Interval-Class Content in Equally Tempered Pitch-Class Sets" (Music
   Perception 11:3). Checked against the published values directly —
   the vector ⟨−1.428, −0.582, +0.594, +0.386, +1.240, −0.453⟩ below
   matches the source exactly.

   What this is NOT: a claim about how tense a passage FEELS. Tempo,
   register, dynamics, voicing, and repetition all matter enormously and
   none of them are here. This is the harmonic skeleton of the shape.
   ============================================================ */

import {
  mod12, buildChord, keyScaleNotes, chordHarmonicFunction, qualityFamily,
} from './theory.js';

/* ----- 1. COLOR: dissonance from interval content ----- */

/* Huron's aggregate dyadic consonance, by interval class.
   Positive = consonant, negative = dissonant. */
const HURON_CONSONANCE = {
  1: -1.428,  // minor 2nd / major 7th
  2: -0.582,  // major 2nd / minor 7th
  3:  0.594,  // minor 3rd / major 6th
  4:  0.386,  // major 3rd / minor 6th
  5:  1.240,  // perfect 4th / 5th
  6: -0.453,  // tritone
};

/* The interval-class vector: how many of each interval class the chord
   contains. This is the standard set-theory description of a sonority,
   and it's why major and minor triads score identically — they really do
   contain the same intervals, just stacked differently. */
function intervalClassVector(pitchClasses) {
  const v = { 1:0, 2:0, 3:0, 4:0, 5:0, 6:0 };
  const uniq = [...new Set(pitchClasses.map(mod12))];
  for (let i = 0; i < uniq.length; i++) {
    for (let j = i + 1; j < uniq.length; j++) {
      const d = Math.abs(uniq[i] - uniq[j]) % 12;
      const ic = Math.min(d, 12 - d);
      if (ic > 0) v[ic]++;
    }
  }
  return v;
}

/* Anchors for normalising. A plain triad is the reference for "no bite"
   and a stacked altered dominant sits at the far end. */
const CONSONANCE_REST = 0.74;   // major/minor triad, per dyad
const CONSONANCE_EDGE = 0.10;   // 7♭9 territory

function chordColor(chord) {
  const pcs = buildChord(chord.root, chord.quality);
  const v = intervalClassVector(pcs);
  let sum = 0, count = 0;
  for (const ic of Object.keys(v)) {
    sum += v[ic] * HURON_CONSONANCE[ic];
    count += v[ic];
  }
  if (!count) return 0;
  const perDyad = sum / count;
  const t = (CONSONANCE_REST - perDyad) / (CONSONANCE_REST - CONSONANCE_EDGE);
  return Math.max(0, Math.min(1, t));
}

/* Does this chord contain a tritone? In tonal music that interval is the
   engine of resolution — it's what makes a dominant seventh restless
   where a plain triad is content. Worth surfacing on its own. */
function hasTritone(chord) {
  return intervalClassVector(buildChord(chord.root, chord.quality))[6] > 0;
}

/* ----- 2. FUNCTION: position in the key's push and pull ----- */

const FUNCTION_TENSION = {
  tonic: 0.05,        // arrival, rest
  subdominant: 0.40,  // departure — away from home but not straining
  dominant: 0.85,     // the chord that wants to move
  chromatic: 0.65,    // outside the diatonic story; unsettled by default
};

/* ----- 3. OUTSIDENESS: distance from the key's own notes ----- */

function outsideness(chord, tonic, mode) {
  const scale = new Set(keyScaleNotes(tonic, mode));
  const pcs = buildChord(chord.root, chord.quality);
  if (!pcs.length) return 0;
  return pcs.filter(p => !scale.has(p)).length / pcs.length;
}

/* ----- Putting it together ----- */

const WEIGHTS = { fn: 0.45, color: 0.30, outside: 0.25 };

function chordTension(chord, tonic, mode = 'major') {
  const fn = chordHarmonicFunction(chord, tonic, mode);
  const fnT = FUNCTION_TENSION[fn] !== undefined ? FUNCTION_TENSION[fn] : 0.5;
  const color = chordColor(chord);
  const out = outsideness(chord, tonic, mode);
  const total = WEIGHTS.fn * fnT + WEIGHTS.color * color + WEIGHTS.outside * out;
  return {
    total: Math.max(0, Math.min(1, total)),
    fn,
    parts: { function: fnT, color, outside: out },
    tritone: hasTritone(chord),
  };
}

/* Plain-language label for a tension value, so the UI never has to show
   a bare decimal to a musician. */
function tensionLabel(t) {
  if (t < 0.15) return 'at rest';
  if (t < 0.30) return 'settled';
  if (t < 0.45) return 'leaning';
  if (t < 0.60) return 'pulling';
  if (t < 0.78) return 'straining';
  return 'at the edge';
}

/* ----- The curve across a whole progression -----

   `keyForIdx` lets the caller hand back a different key per chord, which
   matters because this app analyses key per SECTION. A chorus that
   modulates should have its tension read in its own key, not in some
   whole-song compromise that belongs to neither part. */

function tensionCurve(chords, keyForIdx, defaultKey = null) {
  if (!chords || !chords.length) return { points: [], peak: null, release: null, endsResolved: null };

  const points = chords.map((ch, i) => {
    const k = (typeof keyForIdx === 'function' ? keyForIdx(i) : null) || defaultKey;
    if (!k) {
      return { index: i, total: 0, fn: 'unknown', parts: { function: 0, color: 0, outside: 0 }, tritone: false, label: '—' };
    }
    const t = chordTension(ch, k.tonic, k.mode);
    return { index: i, ...t, label: tensionLabel(t.total) };
  });

  /* Where does it peak? On a tie we take the LAST occurrence, not the
     first. Most of what gets typed into this app is a loop, and when a
     progression hits the same high point twice (Pachelbel's two Gs, say)
     the one that matters is the one that hands you back to the top. */
  let peak = points[0];
  for (const p of points) if (p.total >= peak.total) peak = p;

  // Biggest single drop — the moment of release. This is usually the
  // real cadence, whether or not it lands where theory says it should.
  let release = null;
  for (let i = 1; i < points.length; i++) {
    const drop = points[i - 1].total - points[i].total;
    if (drop > 0 && (!release || drop > release.drop)) {
      release = { at: i, from: i - 1, drop };
    }
  }

  const last = points[points.length - 1];
  const endsResolved = last.total < 0.25;

  // Average and range give a one-line character summary of the section.
  const avg = points.reduce((s, p) => s + p.total, 0) / points.length;
  const min = Math.min(...points.map(p => p.total));
  const max = Math.max(...points.map(p => p.total));

  return { points, peak, release, endsResolved, avg, range: max - min, min, max };
}

/* A sentence describing the shape, for the panel header. Written to say
   something a player would recognise rather than to sound clever. */
function describeCurve(curve) {
  if (!curve || !curve.points.length) return '';
  const { points, peak, endsResolved, range, avg } = curve;
  if (points.length < 2) return 'A single chord — no shape yet.';

  const bits = [];
  if (range < 0.15) {
    bits.push(avg < 0.3
      ? 'Stays put — this is a vamp, not an arc. The interest has to come from somewhere other than harmony.'
      : 'Holds at a steady level of tension without ever really releasing — hypnotic if intended, static if not.');
  } else {
    const pos = peak.index / (points.length - 1);
    if (pos > 0.7) bits.push('Builds toward the end.');
    else if (pos < 0.3) bits.push('Front-loaded — the strain arrives early, then eases.');
    else bits.push('Arches — tension gathers in the middle and lets go.');
  }
  bits.push(endsResolved ? 'Lands home.' : 'Leaves the door open at the end.');
  return bits.join(' ');
}

export {
  chordTension, tensionCurve, tensionLabel, describeCurve,
  chordColor, outsideness, hasTritone, intervalClassVector,
  HURON_CONSONANCE, FUNCTION_TENSION, WEIGHTS,
};
