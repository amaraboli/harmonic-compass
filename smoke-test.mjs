// Engine smoke test — proves the split didn't break the theory core.
import { parseChord, chordDisplayName, romanNumeral, voiceLeadingCost, analyzeKeyAmbiguity } from './src/engine/theory.js';
import { identifyChord, buildCorpus, corpusSuggest, uniqueSections, progressionNovelty } from './src/engine/knowledge.js';
import { neoRiemannianMoves, findTransform, applyWord, toTriad, voiceWork, commonTones, tonnetzCoord } from './src/engine/neoriemannian.js';
import { chordTension, tensionCurve, chordColor, tensionLabel } from './src/engine/tension.js';
import { HURON_CONSONANCE } from './src/engine/tension.js';
import { modalInterchangePalette, modeChords, parallelModeNotes } from './src/engine/modes.js';

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want) || got === want;
  ok ? pass++ : (fail++, console.log(`FAIL ${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`));
};

// parse + display roundtrip
t('parse Cmaj7', chordDisplayName(parseChord('Cmaj7')), 'Cmaj7');
t('parse F#m7b5', chordDisplayName(parseChord('F#m7b5')), 'F♯m7♭5');
t('parse slash chord', chordDisplayName(parseChord('C/E')), 'C/E');

// roman numerals
t('V7 in C', romanNumeral(parseChord('G7'), 0, 'major'), 'V7');
t('ii in C', romanNumeral(parseChord('Dm'), 0, 'major'), 'ii');

// chord identification: C E G = C major
const id = identifyChord([0, 4, 7]);
t('identify C major', id[0]?.chord && chordDisplayName(id[0].chord), 'C');

// identify with inversion: E G C (bass E) should still rank C major top
const inv = identifyChord([4, 7, 0], 4);
t('identify C/E', inv[0]?.chord?.root, 0);

// Pitch-class matches are not statistical confidence. Octaves add no harmony.
t('a doubled C alone is not C5', identifyChord([60, 72], 60), []);
t('an actual fifth still gives C5', identifyChord([60, 67], 60)[0]?.chord.quality, '5');
t('a doubled triad matches exactly', identifyChord([48,55,64,72], 48)[0]?.exact, true);
t('guide tones alone report the missing fifth',
  identifyChord([0,4,10], 0).find(r => r.chord.root === 0 && r.chord.quality === '7')?.missing, [7]);
for (const [bass, name] of [[0, 'C6'], [9, 'Am7']]) {
  const top = identifyChord([0,4,7,9], bass)[0];
  t('bass resolves shared notes as ' + name, chordDisplayName(top.chord), name);
  t(name + ' is an exact pitch match', top.exact, true);
}

{
  const { chordMidiNotes, midiToName, transposeChord } = await import('./src/engine/theory.js');
  const wide = { ...parseChord('C'), voicing: [48,55,64,72], beats: 3 };
  t('captured spacing and doubling survive replay', chordMidiNotes(wide).map(midiToName), ['C3','G3','E4','C5']);
  const { midiBytes } = await import('./src/engine/midi.js');
  const file = midiBytes([wide], 80, 2);
  // First track starts at 22, followed by the seven-byte tempo event.
  t('MIDI note-ons contain the played pitches in their original octaves',
    [...file.slice(29, 45)], [0,144,48,80, 0,144,55,80, 0,144,64,80, 0,144,72,80]);
  t('a seventh shell stays a shell', chordMidiNotes({ ...parseChord('C7'), voicing: [48,64,70] }), [48,64,70]);
  t('typed C/E still uses its generated voicing', chordMidiNotes(parseChord('C/E')), [60,64,67,52]);
  t('invalid captured data falls back to the symbol', chordMidiNotes({ ...wide, voicing: [999] }), [60,64,67]);
  t('transpose preserves spacing and beats', transposeChord(wide, -2),
    { root: 10, quality: 'maj', beats: 3, voicing: [46,53,62,70] });
  t('transposition retains the inversion', transposeChord({ ...parseChord('C/E'), voicing: [52,55,60] }, 2),
    { root: 2, quality: 'maj', bass: 6, voicing: [54,57,62] });
}

t('an exact slash chord outranks readings with unexplained notes',
  identifyChord([53,60,64,67,70], 53)[0].exact, true);
t('a fifth alone supplies no suspended tone',
  identifyChord([0,7], 0).some(m => m.chord.root === 0 && m.chord.quality.includes('sus')), false);
t('diminished fifth in the bass is second inversion',
  identifyChord([0,3,6], 6).find(m => m.chord.root === 0 && m.chord.quality === 'dim')?.inversion, '2nd inversion');

// Internal consistency only. Several chord names can fit the same notes.
{
  const { QUALITIES, buildChord } = await import('./src/engine/theory.js');
  const failures = [];
  for (let root = 0; root < 12; root++) {
    for (const quality of Object.keys(QUALITIES)) {
      const notes = buildChord(root, quality);
      for (const bass of notes) {
        const matches = identifyChord(notes, bass);
        if (!matches[0]?.exact || !matches.some(m =>
          m.exact && m.chord.root === root && m.chord.quality === quality)) {
          failures.push([root, quality, bass]);
        }
      }
    }
  }
  t('all defined chords round-trip in every key and inversion', failures, []);
}

// voice leading cost is symmetric-ish sanity: C->C is 0
t('VL cost C->C', voiceLeadingCost(parseChord('C'), parseChord('C')).total, 0);

// key detection on an unambiguous progression
const prog = ['C', 'F', 'G', 'C'].map(parseChord);
const keys = analyzeKeyAmbiguity(prog);
t('key of C-F-G-C', keys.primary?.tonic + ':' + keys.primary?.mode, '0:major');

{
  const { keyJourney, chordInKey, chordRoles, transposeChord } = await import('./src/engine/theory.js');
  const inC = symbol => analyzeKeyAmbiguity([parseChord(symbol)]).all
    .find(k => k.tonic === 0 && k.mode === 'major');
  t('slash bass is part of key fit', inC('C/Db').outsideNotes, [1]);
  t('diatonic inversions still fit', inC('C/E').outside, 0);
  t('chord roles also check the bass', chordInKey(parseChord('C/Db'), 0).isDiatonic, false);
  t('no C major role for C/Db', chordRoles(parseChord('C/Db')).some(k => k.key === 'C major'), false);
  t('a return to the original key produces three adjacent spans',
    keyJourney('C F G7 C G D7 G G C F G7 C'.split(' ').map(parseChord))
      .map(s => [s.tonic, s.startIdx, s.endIdx]), [[0,0,3],[7,4,7],[0,8,11]]);
  t('minor tonic is named once', analyzeKeyAmbiguity(['Am','Dm','E7','Am'].map(parseChord)).primary.name, 'A');
  // Check all transpositions, including a loop longer than two analysis windows.
  const errors = [];
  for (let tonic = 0; tonic < 12; tonic++) {
    const journey = symbols => keyJourney(symbols.split(' ').map(s => transposeChord(parseChord(s), tonic)));
    for (const stable of ['C Dm G7 C Dm G7 C', 'C Dm G7 C Dm G7 C Dm G7 C',
      'Dm G7 C Dm G7 C Dm G7 C Dm G7 C', 'C F G7 C D7 G G7 C']) {
      if (journey(stable).length) errors.push([tonic, stable]);
    }
    for (const [symbols, split] of [
      ['C F G7 C D G A7 D', 4],
      ['C F G7 C C Dm G7 C D G A7 D D Em A7 D', 8],
      ['C Dm G7 C C C G7 C D Em A7 D D D A7 D', 8],
    ]) {
      const segs = journey(symbols);
      if (segs.length !== 2 || segs[0].tonic !== tonic || segs[1].tonic !== (tonic + 2) % 12 ||
          segs.some(s => s.mode !== 'major') || segs[0].startIdx !== 0 || segs[0].endIdx !== split - 1 ||
          segs[1].startIdx !== split || segs[1].endIdx !== symbols.split(' ').length - 1) {
        errors.push([tonic, symbols, segs]);
      }
    }
  }
  t('local keys distinguish sustained changes from brief tonicizations across all keys', errors, []);
}

/* ----- Key detection regression suite (Phase 1 engine upgrade) -----
   Each case encodes a musical judgment the engine must keep honoring.
   tonic pitch classes: C=0, D=2, E=4, F=5, G=7, A=9, B=11 */
const key = (strs) => {
  const k = analyzeKeyAmbiguity(strs.map(parseChord)).primary;
  return k.tonic + ':' + k.mode;
};
// ii–I–V parking on the dominant (half cadence) — the Althea case.
// The key is A; ending on E must not drag the answer to E major.
t('key: ii-I-V half cadence (Althea)', key(['Bm','A','E']), '9:major');
t('key: ii-I-V-I (Althea + return)', key(['Bm','A','E','A']), '9:major');
// Functional motion is evidence wherever it occurs
t('key: ii-V-I jazz', key(['Dm7','G7','Cmaj7']), '0:major');
t('key: phrase ending on V', key(['C','Am','Dm','G']), '0:major');
t('key: starts on vi', key(['Am','F','C','G']), '0:major');
// Minor mode with harmonic-minor dominant
t('key: minor i-iv-V-i', key(['Am','Dm','E','Am']), '9:minor');
t('key: minor ii-V-i', key(['Bm7b5','E7','Am']), '9:minor');
t('key: minor bVI-bVII', key(['Am','F','G','Am']), '9:minor');
// Tonicization: V7/V is idiomatic chromaticism, not a foreign key
t('key: secondary dominant I-V7/V-V-I', key(['C','D7','G','C']), '0:major');
t('key: V7/ii and ii-V-I chain', key(['C','A7','Dm','G7','C']), '0:major');
// Phase 2: modal detection — same notes as the relative major, so only
// structural evidence (cadence targets, loop tonic) can make the call
t('key: mixolydian I-bVII-IV vamp', key(['G','F','C','G']), '7:mixolydian');
t('key: mixolydian I-bVII loop', key(['D','C','D','C']), '2:mixolydian');
t('key: dorian i-IV vamp', key(['Am7','D9','Am7','D9']), '9:dorian');
// Modal must not over-trigger on plain tonal progressions
t('key: I-IV-V-IV stays major', key(['C','F','G','F']), '0:major');
t('key: minor stays minor', key(['Am','Dm','E','Am']), '9:minor');
// Phase 2: loop awareness — the wrap-around transition is evidence
t('key: C-D7-G loop reads as G', key(['C','D7','G']), '7:major');

/* ----- Section-aware analysis (Phase 2.5) -----
   Sections are analysis boundaries, not just labels. Two things must hold:
   (1) each section is read on its own terms rather than blended into one
   compromise key, and (2) loop evidence scopes per-section — a verse wraps
   back to its own first chord, never around into the chorus. */
const { analyzeSections, sectionsModulate } = await import('./src/engine/theory.js');
const secKeys = (strs, sections) =>
  analyzeSections(strs.map(parseChord), sections)
    .map(s => `${s.name}=${s.key.tonic}:${s.key.mode}`).join(' | ');

// Verse sits in the relative minor; chorus resolves to the major.
// Blended into one histogram this reads as a compromise — separated, it's honest.
const modSong = ['Am','F','Dm','Am',  'C','G','Am','F','C'];
const modSecs = [{name:'verse', at:0}, {name:'chorus', at:4}];
t('sections: verse/chorus read separately',
  secKeys(modSong, modSecs), 'verse=9:minor | chorus=0:major');
t('sections: modulation across sections detected',
  sectionsModulate(analyzeSections(modSong.map(parseChord), modSecs)), true);

// A single section has nothing to separate — the headline already covers it
t('sections: one section yields no breakdown',
  analyzeSections(['C','F','G','C'].map(parseChord), [{name:'verse', at:0}]).length, 0);

// Loop scoping: the verse must wrap to its OWN first chord, not the chorus's
const keyB = (strs, bounds) => {
  const k = analyzeKeyAmbiguity(strs.map(parseChord), null, bounds).primary;
  return k.tonic + ':' + k.mode;
};
t('sections: Althea verse + chorus keeps verse key', keyB(['Bm','A','E','D','A'], [0,3]), '9:major');
// No boundaries passed → identical to pre-section behavior (no regression)
t('sections: absent boundaries = unchanged behavior', keyB(['Bm','A','E'], []), '9:major');
t('sections: absent boundaries = loop still wraps', keyB(['C','D7','G'], []), '7:major');

/* ----- Reference library data integrity -----
   The scale/chord library is data future features (chord-scale
   suggestions, melody analysis) will depend on directly — a malformed
   entry here silently breaks a downstream feature, so we lock the shape. */
const { SCALE_LIBRARY, CHORD_USAGE } = await import('./src/engine/library.js');
const { QUALITIES } = await import('./src/engine/theory.js');

t('scale library is non-empty', SCALE_LIBRARY.length > 10, true);
const badScale = SCALE_LIBRARY.find(s =>
  !Array.isArray(s.intervals) || s.intervals[0] !== 0 ||
  s.intervals.some(i => i < 0 || i > 11) ||
  new Set(s.intervals).size !== s.intervals.length ||
  !s.use || s.use.length < 10
);
t('every scale: valid 0-based unique intervals + real usage text', badScale, undefined);

const qualityKeys = Object.keys(QUALITIES);
const missingUsage = qualityKeys.filter(k => !CHORD_USAGE[k]);
t('every chord quality has a usage annotation', missingUsage.join(','), '');

/* ----- Reference spelling invariants -----
   A reference chart that spells scales wrong is worse than no chart. These
   lock the two rules that matter, across all 18 scales x 12 roots. */
const { spellScale, bestRootName, bestChordRootName, stepFormula } =
  await import('./src/engine/library.js');
const { chordNoteNames } = await import('./src/engine/theory.js');
const PCS = [0,1,2,3,4,5,6,7,8,9,10,11];

let dblAcc = 0, letterClash = 0, badLen = 0;
for (const sc of SCALE_LIBRARY) {
  for (const pcv of PCS) {
    const rn = bestRootName(pcv, sc.intervals, sc.letterSteps);
    const notes = spellScale(pcv, rn, sc.intervals, sc.letterSteps);
    if (notes.length !== sc.intervals.length) badLen++;
    if (notes.some(n => n.includes('𝄫') || n.includes('𝄪'))) dblAcc++;
    // A 7-note scale must use 7 DISTINCT letter names — one per degree —
    // unless it declares explicit letterSteps (the altered scale repeats a
    // letter on purpose: its ♯9/3 pair is conventionally spelled ♭3 and 3).
    if (sc.intervals.length === 7 && !sc.letterSteps && new Set(notes.map(n => n[0])).size !== 7) letterClash++;
  }
}
t('scales: no double accidentals on any root', dblAcc, 0);
t('scales: heptatonic scales use 7 distinct letters', letterClash, 0);
t('scales: note count always matches interval count', badLen, 0);

// Root spelling must adapt to the scale — there is no G♯ major (needs F𝄪),
// but G♯ blues is completely standard.
const ionian = SCALE_LIBRARY.find(s => s.id === 'ionian');
const blues = SCALE_LIBRARY.find(s => s.id === 'min-blues');
t('root spelling: pc8 major is A♭, not G♯', bestRootName(8, ionian.intervals), 'A♭');
t('root spelling: pc8 blues is G♯, not A♭', bestRootName(8, blues.intervals), 'G♯');
t('spelling: C Lydian raises the 4th to F♯ (not G♭)',
  spellScale(0, 'C', SCALE_LIBRARY.find(s=>s.id==='lydian').intervals).join(' '),
  'C D E F♯ G A B');
// The blues ♭5 and 5 must share a letter — in B that's F and F♯, never F/G♭
t('spelling: B blues keeps the ♭5/5 pair on one letter',
  spellScale(11, 'B', blues.intervals).join(' '), 'B D E F F♯ A');
t('spelling: C blues is flat-spelled', spellScale(0, 'C', blues.intervals).join(' '), 'C E♭ F G♭ G B♭');
t('step formula: major scale is W-W-H-W-W-W-H',
  stepFormula(ionian.intervals), 'W – W – H – W – W – W – H');
// Chord roots adapt the same way
t('chord root: pc8 maj7 is A♭maj7', bestChordRootName(8, 'maj7'), 'A♭');
t('chord root: pc8 m7 is G♯m7', bestChordRootName(8, 'min7'), 'G♯');
t('chord spelling: C♯7 = C♯ E♯ G♯ B',
  chordNoteNames({ root: 1, quality: '7', rootName: 'C♯' }).join(' '), 'C♯ E♯ G♯ B');

/* ----- Reference keyboard lighting -----
   The diagrams light specific MIDI notes — ONE ascending pass from the root
   — not pitch classes. Lighting pitch classes lit every octave, so a triad
   appeared twice and a scale lit nearly the whole keyboard. */
const KB_LOW = 60, KB_HIGH = 83;            // C4–B5, as the panel renders
const ascVoicing = (ivs) => {
  let prev = -1;
  return ivs.map(iv => { let v = iv; while (v <= prev) v += 12; prev = v; return v; });
};
const fitKey = (m) => { let x = m; while (x > KB_HIGH) x -= 12; return x; };

// One key per note — no octave duplicates
const litTriad = new Set(ascVoicing(QUALITIES['maj'].intervals).map(v => fitKey(60 + v)));
t('keyboard: C major triad lights exactly 3 keys', litTriad.size, 3);
const litScale = new Set(SCALE_LIBRARY.find(s=>s.id==='ionian').intervals.map(iv => fitKey(60 + iv)));
t('keyboard: C major scale lights exactly 7 keys', litScale.size, 7);

// Extensions must sound ABOVE the octave — that's the point of two octaves
const c11 = ascVoicing(QUALITIES['11'].intervals);
t('keyboard: an 11th chord reaches past the octave', c11[c11.length - 1] > 12, true);
t('keyboard: 13th chord voicing tops out at the 13th', ascVoicing(QUALITIES['13'].intervals).join(','), '0,4,7,10,14,21');

// Nothing may fall off the keyboard, and folding must not drop a pitch
let offKeyboard = 0, pitchLost = 0;
for (const sc of SCALE_LIBRARY) {
  for (const pcv of PCS) {
    sc.intervals.forEach(iv => {
      const m = fitKey(KB_LOW + pcv + iv);
      if (m < KB_LOW || m > KB_HIGH) offKeyboard++;
    });
  }
}
for (const qk of Object.keys(QUALITIES)) {
  for (const pcv of PCS) {
    const lit = ascVoicing(QUALITIES[qk].intervals).map(v => fitKey(KB_LOW + pcv + v));
    lit.forEach(m => { if (m < KB_LOW || m > KB_HIGH) offKeyboard++; });
    const got = new Set(lit.map(m => m % 12));
    const want = new Set(QUALITIES[qk].intervals.map(iv => (pcv + iv) % 12));
    if (got.size !== want.size || ![...want].every(x => got.has(x))) pitchLost++;
  }
}
t('keyboard: nothing renders off the keyboard', offKeyboard, 0);
t('keyboard: folding a wide chord loses no pitch', pitchLost, 0);

/* ----- Chord-scale suggestions (Phase 3, item 1) -----
   Locks the musical judgments: diatonic chords take the parent scale's
   mode from their own root; the V7-in-minor takes phrygian dominant; a
   secondary dominant reads by its resolution, not the home key. */
const { chordScaleSuggestions } = await import('./src/engine/scales.js');
const topScale = (chordStr, tonic, mode, nextStr = null) => {
  const s = chordScaleSuggestions(parseChord(chordStr), tonic, mode, nextStr ? parseChord(nextStr) : null)[0];
  return s ? `${s.rootName} ${s.scaleId}` : 'none';
};
// The Althea chords, in A major — the user's own reference case
t('improv: ii of A major → B dorian', topScale('Bm', 9, 'major'), 'B dorian');
t('improv: V of A major → E mixolydian', topScale('E', 9, 'major'), 'E mixolydian');
t('improv: I of A major → A ionian', topScale('A', 9, 'major'), 'A ionian');
// The one diatonic spot where the pitch set changes: V7 in minor
t('improv: V7 of A minor → E phrygian dominant', topScale('E7', 9, 'minor'), 'E phrygian-dominant');
// Secondary dominant reads by where it's going
t('improv: D7→G in C major → D mixolydian', topScale('D7', 0, 'major', 'G'), 'D mixolydian');
// Borrowed major chord takes lydian
t('improv: ♭VII (B♭) in C major → B♭ lydian', topScale('Bb', 0, 'major'), 'B♭ lydian');
// dim7's diminished 7th lies outside the key — symmetric scale, not locrian
t('improv: dim7 → whole-half diminished', topScale('Bdim7', 0, 'major'), 'B dim-wh');
// Modal keys derive correctly too
t('improv: IV of G mixolydian → C ionian', topScale('C', 7, 'mixolydian'), 'C ionian');
// Every suggestion must reference a real scale and carry a why
let badSug = 0;
for (const [cs, tn, md] of [['Bm',9,'major'],['E7',9,'minor'],['Bb',0,'major'],['Caug',0,'major'],['Dm7',0,'major']]) {
  for (const sug of chordScaleSuggestions(parseChord(cs), tn, md)) {
    if (!SCALE_LIBRARY.find(x => x.id === sug.scaleId)) badSug++;
    if (!sug.why || sug.why.length < 15) badSug++;
    if (!['default','color','simple'].includes(sug.tier)) badSug++;
  }
}
t('improv: every suggestion is a real scale with a real why', badSug, 0);
// The first suggestion is always the default tier
let firstNotDefault = 0;
for (const [cs, tn, md] of [['Bm',9,'major'],['E',9,'major'],['E7',9,'minor'],['Bb',0,'major']]) {
  const s = chordScaleSuggestions(parseChord(cs), tn, md);
  if (s.length && s[0].tier !== 'default') firstNotDefault++;
}
t('improv: ranked list always leads with the default', firstNotDefault, 0);

/* Blues-over-major: a real gap the user caught by ear before I found it in
   code. The A chord (I of A major) is a plain major triad — simpleTier used
   to only ever offer minor blues for MINOR-family chords, so a foundational
   blues/rock technique (minor blues over a major tonic) never surfaced,
   even though it's exactly what explains the ♭5 "blue note" color a
   guitarist reaches for by instinct. */
const aTonicScales = chordScaleSuggestions(parseChord('A'), 9, 'major').map(s => s.scaleId);
t('improv: blues-over-major appears on a plain major tonic (I)', aTonicScales.includes('min-blues'), true);
const eDomScales = chordScaleSuggestions(parseChord('E'), 9, 'major').map(s => s.scaleId);
t('improv: blues-over-major appears on a plain major V', eDomScales.includes('min-blues'), true);
// It's a color, not a simple — the b3-vs-major-3 clash is intentional, not risk-free
const aBlues = chordScaleSuggestions(parseChord('A'), 9, 'major').find(s => s.scaleId === 'min-blues');
t('improv: blues-over-major is honestly tiered as color, not simple', aBlues.tier, 'color');
// The actual note the user found by ear must be in the scale we hand back
t('improv: A blues-over-major genuinely contains the E♭ blue note',
  spellScale(aBlues.rootPc, aBlues.rootName, SCALE_LIBRARY.find(s=>s.id==='min-blues').intervals).includes('E♭'), true);

// corpus learns a transition
const corpus = buildCorpus([{ id: 's1', title: 'Test Song', chords: ['C', 'Am', 'F', 'G'].map(parseChord), originalKey: 0 }]);
const sugg = corpusSuggest(['C'].map(parseChord), 0, corpus);
t('corpus suggests after C', sugg.length > 0, true);

// The same title is not the same song. Repeats count toward frequency once
// per occurrence, but attribution counts distinct library records.
{
  const { transitionSurprise, suggestionSource } = await import('./src/engine/knowledge.js');
  const song = (id, origin, text) => ({
    id, title: 'Sketch', originalKey: 0, origin, chords: text.split(' ').map(parseChord),
  });
  const saved = song('s', 'user', 'C F C F');
  const ref = song('r', 'builtin', 'C F');
  const mixed = buildCorpus([saved, ref]);
  const afterC = corpus => corpusSuggest([parseChord('C')], 0, corpus)[0];
  const move = afterC(mixed);
  t('credit both sources despite the shared title', [move.count, move.yourSongs, move.referenceSongs],
    [3, ['Sketch'], ['Sketch']]);
  t('a repeated move in one song gets one credit', suggestionSource(afterC(buildCorpus([saved]))), '1 saved');
  t('a fresh install never calls a built-in song personal', suggestionSource(afterC(buildCorpus([ref]))), '1 reference');
  t('a mixed suggestion credits both sources', suggestionSource(move), '1 saved · 1 reference');
  const two = buildCorpus([saved, song('other', 'user', 'C F')]);
  t('different saves can share a title', suggestionSource(afterC(two)), '2 saved');
  const tri = corpusSuggest(['G','C'].map(parseChord), 0,
    buildCorpus([saved, song('b', 'builtin', 'G C F')]))[0];
  t('matching the last two chords uses only that evidence', [tri.via, suggestionSource(tri)], ['trigram', '1 reference']);

  // Enumerate the musical vocabulary independently of the smoothing formula.
  for (const from of ['0:maj', '1:sus']) {
    let sum = 0;
    for (let d = 0; d < 12; d++) {
      for (const family of ['maj','min','dim','aug','sus']) {
        sum += transitionSurprise(from, d + ':' + family, mixed).p;
      }
    }
    t('conditional probabilities sum to one after ' + from, Math.abs(sum - 1) < 1e-12, true);
  }
  const savedSongs = Array.from({length: 5}, (_, i) => song('s' + i, 'user', 'C F'));
  const builtins = Array.from({length: 18}, (_, i) => song('b' + i, 'builtin', 'C G'));
  const compare = songs => progressionNovelty(['C','G'].map(parseChord), 0, buildCorpus(songs));
  const little = compare([...builtins, ...savedSongs.slice(0,4), song('solo', 'user', 'C')]);
  t('one-chord saves supply no transitions', [little.personal, little.songCount, little.familiarCount], [false,18,1]);
  t('personal saves cannot change a reference comparison', little.avgBits, compare(builtins).avgBits);
  const personal = compare([...builtins, ...savedSongs]);
  t('reference-only moves stay absent from a personal comparison',
    [personal.personal, personal.songCount, personal.familiarCount], [true,5,0]);
  t('built-ins cannot change personal surprise', personal.avgBits, compare(savedSongs).avgBits);
}

/* ----- Fixture regression: Althea (Grateful Dead) -----
   The built-in reference song is a permanent regression anchor. These
   assertions run the fixture through the REAL save pipeline (in-memory
   storage) and lock in: correct key, condensed sections, and per-section
   template extraction. A future engine change that misreads a known-good
   song fails here loudly. */
{
  const mem = new Map();
  globalThis.window = { storage: {
    async get(k){ if(!mem.has(k)) throw new Error('nf'); return {key:k,value:mem.get(k)};},
    async set(k,v){mem.set(k,v);return{key:k,value:v};},
    async delete(k){mem.delete(k);return{key:k,deleted:true};},
    async list(p=''){return{keys:[...mem.keys()].filter(x=>x.startsWith(p)),prefix:p};},
  }};
  const { seedFixtures, loadLibrary } = await import('./src/engine/storage.js');
  const { FIXTURES } = await import('./src/engine/fixtures.js');
  const added = await seedFixtures();
  t('fixture: seeds the whole built-in corpus', added, FIXTURES.length);
  t('fixture: re-seeding is idempotent', await seedFixtures(), 0);
  const lib = await loadLibrary();
  const althea = lib.songs.find(s => s.title === 'Althea');
  t('fixture: Althea key is A major', althea.originalKeyName + ' ' + althea.mode, 'A major');
  t('fixture: Althea stored condensed (< 100 chords, not 210)', althea.chords.length < 100, true);
  t('fixture: Althea has 16 sections', althea.sections.length, 16);
  // Per-section templates: riff, chorus, interlude, fade — NOT one 210-chord clone
  const romans = lib.templates.map(x => x.romanTemplate.join(' '));
  t('fixture: riff template ii-I-V-I extracted', romans.includes('ii I V I'), true);
  t('fixture: chorus template extracted', romans.includes('I iii IV I iii V ii I V'), true);
  t('fixture: interlude IV-♭VII-V (borrowed Mixolydian) extracted', romans.includes('IV ♭VII V'), true);
  // Scoped to Althea: its own sections must stay small, rather than one
  // 210-chord clone. (Other fixtures legitimately have longer cells — a
  // 12-bar blues chorus is 12 chords by definition.)
  const altheaTemplates = lib.templates.filter(x =>
    (x.sourceSongs || []).some(s => s.songId === althea.id));
  t('fixture: no giant whole-song Althea template leaked',
    altheaTemplates.every(x => x.romanTemplate.length < 12), true);

  // "Load unique only" — Althea's 16 sections should collapse to the 4
  // genuinely distinct progressions (riff, chorus, interlude, fade).
  const uniq = uniqueSections(althea.chords, althea.sections);
  t('fixture: Althea unique-sections collapses to 4 distinct cells', uniq.sections.length, 4);
  t('fixture: Althea unique-sections is far shorter than the full song', uniq.chords.length < althea.chords.length, true);
  t('fixture: unique-sections keeps first-seen name (Intro, not a later Verse)', uniq.sections[0].name, 'Intro');
}

// uniqueSections: standalone cases
{
  const A = parseChord('A'), Bm = parseChord('Bm'), E = parseChord('E');
  const chords = [Bm, A, E, Bm, A, E, A, E, Bm]; // 3 sections, first two identical
  const sections = [{ id: 1, name: 'Verse', at: 0 }, { id: 2, name: 'Verse 2', at: 3 }, { id: 3, name: 'Bridge', at: 6 }];
  const result = uniqueSections(chords, sections);
  t('uniqueSections: dedupes identical cells regardless of name', result.sections.length, 2);
  t('uniqueSections: keeps the first name seen', result.sections.map(s => s.name), ['Verse', 'Bridge']);
  t('uniqueSections: no sections → passthrough', uniqueSections(chords, []).chords.length, chords.length);
}



/* ============================================================
   PHASE 3 — Neo-Riemannian transformations
   ============================================================
   Each assertion is a claim from the literature. If one of these
   fails, the engine is asserting something musically false. */
{
  const nameOf = (ch) => chordDisplayName(ch);
  const from = (sym) => neoRiemannianMoves(parseChord(sym), { max: 12 });
  const move = (sym, label) => from(sym).find(m => m.label === label);

  // The three generators, from a major triad
  t('NR: P from C is Cm', nameOf(move('C','P').chord), 'Cm');
  t('NR: L from C is Em', nameOf(move('C','L').chord), 'Em');
  t('NR: R from C is Am', nameOf(move('C','R').chord), 'Am');

  // The three generators, from a minor triad — directions invert
  t('NR: P from Cm is C', nameOf(move('Cm','P').chord), 'C');
  t('NR: L from Cm is A-flat', nameOf(move('Cm','L').chord), 'A♭');
  t('NR: R from Cm is E-flat', nameOf(move('Cm','R').chord), 'E♭');

  // Single moves hold two common tones; P and L move one voice a semitone
  t('NR: P moves one voice by a semitone', move('C','P').work, 1);
  t('NR: L moves one voice by a semitone', move('C','L').work, 1);
  t('NR: R moves one voice by a whole step', move('C','R').work, 2);
  t('NR: P holds two common tones', move('C','P').common, 2);
  t('NR: L holds two common tones', move('C','L').common, 2);
  t('NR: R holds two common tones', move('C','R').common, 2);

  // Named compounds
  t('NR: Nebenverwandt from C is the minor subdominant', nameOf(move('C','N').chord), 'Fm');
  t('NR: Nebenverwandt from Cm is the major dominant', nameOf(move('Cm','N').chord), 'G');
  t('NR: Slide from C is C-sharp minor', nameOf(move('C','S').chord), 'C♯m');
  t('NR: Slide keeps exactly one common tone', move('C','S').common, 1);
  t('NR: hexatonic pole from C is A-flat minor', nameOf(move('C','H').chord), 'A♭m');
  t('NR: hexatonic pole shares NO common tones', move('C','H').common, 0);
  t('NR: hexatonic pole still moves every voice only a semitone', move('C','H').work, 3);

  /* REGRESSION — chromatic mediant direction depends on the gender of the
     source triad. LP from C major goes UP a major third; from C minor it
     goes DOWN one. These were hardcoded to the move name and were wrong
     for every minor source. */
  t('NR: LP from C major goes up a major 3rd', nameOf(move('C','LP').chord), 'E');
  t('NR: LP from C minor goes down a major 3rd', nameOf(move('Cm','LP').chord), 'A♭m');
  t('NR: PL from C major goes down a major 3rd', nameOf(move('C','PL').chord), 'A♭');
  t('NR: PL from C minor goes up a major 3rd', nameOf(move('Cm','PL').chord), 'Em');
  t('NR: direction text matches the arithmetic (major source)',
    move('C','LP').direction, 'up a major 3rd');
  t('NR: direction text matches the arithmetic (minor source)',
    move('Cm','LP').direction, 'down a major 3rd');

  /* REGRESSION — destinations must be spelled musically, not as raw
     pitch classes. A chromatic mediant below C is A-flat, never G-sharp. */
  t('NR: flat-side destination spells as A-flat not G-sharp', nameOf(move('C','PL').chord), 'A♭');
  t('NR: minor-third destination spells as E-flat not D-sharp', nameOf(move('C','PR').chord), 'E♭');
  t('NR: no awkward C-flat roots leak out', from('Cm').every(m => !nameOf(m.chord).startsWith('C♭')), true);

  // The system is only defined for consonant triads, and says so
  t('NR: refuses diminished sevenths', neoRiemannianMoves(parseChord('Cdim7')).length, 0);
  t('NR: refuses augmented triads', neoRiemannianMoves(parseChord('Caug')).length, 0);
  t('NR: refuses sus chords', neoRiemannianMoves(parseChord('Csus4')).length, 0);
  t('NR: reads the triad inside a seventh chord', toTriad(parseChord('C7')).minor, false);
  t('NR: flags that a seventh was reduced', from('C7')[0].reduced, true);

  /* REGRESSION — naming a move found by ear must report the NAMED move,
     not whichever equivalent word a search happens to reach first. */
  t('NR: names C->Fm as Nebenverwandt', findTransform(parseChord('C'), parseChord('Fm')).label, 'N');
  t('NR: A-flat MAJOR is not the hexatonic pole (A-flat minor is)', findTransform(parseChord('C'), parseChord('Ab')).label, 'PL');
  t('NR: names C->Abm hexatonic pole exactly', findTransform(parseChord('C'), parseChord('Abm')).label, 'H');
  t('NR: names C->C#m as Slide', findTransform(parseChord('C'), parseChord('C#m')).label, 'S');
  t('NR: identical chords report no change', findTransform(parseChord('C'), parseChord('C')).work, 0);
  t('NR: unreachable pairs return null', findTransform(parseChord('C'), parseChord('Cdim7')), null);

  // Applying a word twice with the same generator is the identity
  const cTriad = toTriad(parseChord('C'));
  t('NR: PP is the identity', applyWord(cTriad,'PP').root === cTriad.root && applyWord(cTriad,'PP').minor === cTriad.minor, true);
  t('NR: LL is the identity', applyWord(cTriad,'LL').minor, false);

  // Tonnetz: right is a fifth, up is a major third
  t('Tonnetz: origin is C', tonnetzCoord(0).x === 0 && tonnetzCoord(0).y === 0, true);
  t('Tonnetz: G sits one step right', tonnetzCoord(7).x, 1);
  t('Tonnetz: E sits one step up', tonnetzCoord(4).y, 1);
}

/* ============================================================
   PHASE 3 — Harmonic tension
   ============================================================ */
{
  const col = (sym) => chordColor(parseChord(sym));

  // Dissonance ordering must match what the ear reports
  t('tension: power chord is more consonant than a triad', col('C5') < col('C'), true);
  t('tension: major and minor triads have identical interval content', col('C'), col('Cm'));
  t('tension: a dominant 7th has more bite than a triad', col('C7') > col('C'), true);
  t('tension: an altered dominant has more bite than a plain one', col('C7b9') > col('C7'), true);
  t('tension: a major 7th is gentler than a dominant 7th', col('Cmaj7') < col('C7'), true);

  const T = (sym, tonic, mode) => chordTension(parseChord(sym), tonic, mode).total;
  t('tension: tonic triad is at rest', T('C',0,'major') < 0.1, true);
  t('tension: V7 outranks IV', T('G7',0,'major') > T('F',0,'major'), true);
  t('tension: IV outranks I', T('F',0,'major') > T('C',0,'major'), true);
  t('tension: a borrowed iv reads tenser than a diatonic IV', T('Fm',0,'major') > T('F',0,'major'), true);
  t('tension: the tritone in a dominant is flagged',
    chordTension(parseChord('G7'),0,'major').tritone, true);
  t('tension: a plain triad has no tritone',
    chordTension(parseChord('C'),0,'major').tritone, false);
  t('tension: labels are words, not numbers', tensionLabel(0.02), 'at rest');

  // ii-V-I must arch and land
  {
    const prog = ['Dm7','G7','Cmaj7'].map(parseChord);
    const c = tensionCurve(prog, () => ({ tonic: 0, mode: 'major' }));
    t('tension: ii-V-I peaks on the V', c.peak.index, 1);
    t('tension: ii-V-I ends resolved', c.endsResolved, true);
    t('tension: ii-V-I releases into the I', c.release.at, 2);
  }

  /* Althea's riff, which Tony described by ear as a descending release
     that does NOT resolve at the A major. The curve must agree. */
  {
    const prog = ['Bm','A','E'].map(parseChord);
    const c = tensionCurve(prog, () => ({ tonic: 4, mode: 'major' }));
    t('tension: Althea riff falls throughout',
      c.points[0].total > c.points[1].total && c.points[1].total > c.points[2].total, true);
    t('tension: Althea riff peaks on the Bm, not the A', c.peak.index, 0);
    t('tension: Althea riff comes to rest on the E', c.points[2].total < 0.1, true);
  }

  /* REGRESSION — a loop that hits the same peak twice should report the
     LAST one, or Pachelbel reads as "front-loaded". */
  {
    const prog = ['C','G','Am','Em','F','C','F','G'].map(parseChord);
    const c = tensionCurve(prog, () => ({ tonic: 0, mode: 'major' }));
    t('tension: repeated peak reports the final occurrence', c.peak.index, 7);
  }

  // A static vamp has shape near zero
  {
    const prog = ['Am','Am','Am','Am'].map(parseChord);
    const c = tensionCurve(prog, () => ({ tonic: 9, mode: 'minor' }));
    t('tension: a one-chord vamp has no range', c.range < 0.01, true);
  }
}

/* ============================================================
   PHASE 3 — Modal interchange
   ============================================================ */
{
  // Modes are DERIVED by stacking thirds, never hardcoded
  const q = (id) => modeChords(id, 3).map(c => c.quality).join(' ');
  t('modes: ionian triads', q('ionian'), 'maj min min maj maj min dim');
  t('modes: dorian triads', q('dorian'), 'min min maj maj min dim maj');
  t('modes: phrygian triads', q('phrygian'), 'min maj maj min dim maj min');
  t('modes: lydian triads', q('lydian'), 'maj maj min dim maj min min');
  t('modes: mixolydian triads', q('mixolydian'), 'maj min dim maj min min maj');
  t('modes: aeolian triads', q('aeolian'), 'min dim maj min min maj maj');
  t('modes: locrian triads', q('locrian'), 'dim maj min min maj maj min');
  t('modes: harmonic minor has an augmented third degree',
    modeChords('harmonicMinor',3)[2].quality, 'aug');

  const pal = (tonic, mode) => modalInterchangePalette(tonic, mode, { sevenths: true });
  const find = (list, rn) => list.find(b => b.rn === rn);

  // The classics must be present and correctly named
  {
    const C = pal(0, 'major');
    t('interchange: C major offers a minor subdominant', find(C,'iv').title, 'Minor subdominant');
    t('interchange: minor iv spells as Fm', chordDisplayName(find(C,'iv').chord), 'Fm');
    t('interchange: flat seven spells as B-flat', chordDisplayName(find(C,'♭VII').chord), 'B♭');
    t('interchange: flat six spells as A-flat', chordDisplayName(find(C,'♭VI').chord), 'A♭');
    t('interchange: Neapolitan spells as D-flat', chordDisplayName(find(C,'♭II').chord), 'D♭');
    t('interchange: backdoor dominant is named', find(C,'♭VII7').title, 'Backdoor dominant');
    t('interchange: minor iv comes from the parallel minor', find(C,'iv').sourceMode, 'Aeolian');

    /* REGRESSION — borrowing from a BRIGHTER mode raises a degree, so the
       tritone-above chord is a sharp four, not a flat five. */
    t('interchange: Lydian borrowing reads as sharp four', !!find(C,'♯iv°'), true);
    t('interchange: no flat-five label on a Lydian borrowing', !!find(C,'♭v°'), false);
  }

  /* REGRESSION — the palette once subtracted the tonic twice, which is
     invisible in C (tonic 0) and wrong in every other key. */
  {
    const Am = pal(9, 'minor');
    t('interchange: A minor offers a major V', chordDisplayName(find(Am,'V').chord), 'E');
    t('interchange: the major V comes from harmonic minor', find(Am,'V').sourceMode, 'Harmonic minor');
    t('interchange: the major V is named for what it does', find(Am,'V').title, 'The raised leading tone');
    t('interchange: the raised seventh is identified as the foreign note',
      find(Am,'V').foreign.join(','), '7');
    t('interchange: A minor offers a Dorian IV', chordDisplayName(find(Am,'IV').chord), 'D');
    t('interchange: Dorian IV is attributed to Dorian', find(Am,'IV').sourceMode, 'Dorian');
    t('interchange: A minor Neapolitan spells as B-flat', chordDisplayName(find(Am,'♭II').chord), 'B♭');
    t('interchange: Picardy third is offered', find(Am,'I').title, 'Picardy third');
  }

  // The home mode never borrows what it already owns
  {
    const C = pal(0, 'major');
    t('interchange: C major never offers its own IV', !find(C,'IV'), true);
    t('interchange: C major never offers its own V', !find(C,'V'), true);
    t('interchange: E mixolydian never offers its own flat seven',
      !pal(4,'mixolydian').find(b => b.rn === '♭VII'), true);
  }

  // Named borrowings sort ahead of exotic ones
  t('interchange: named borrowings come first', pal(0,'major')[0].named, true);

  // Parallel-mode spelling
  t('modes: C phrygian spells with flats', parallelModeNotes(0,'phrygian').join(' '), 'C D♭ E♭ F G A♭ B♭');
  t('modes: C lydian has a sharp four', parallelModeNotes(0,'lydian')[3], 'F♯');
  t('modes: E-flat dorian spells correctly', parallelModeNotes(3,'dorian',true).join(' '), 'E♭ F G♭ A♭ B♭ C D♭');
}

/* ============================================================
   PHASE 3 — Novelty scoring
   ============================================================ */
{
  const songs = [
    { title:'A', originalKey:0, chords:['C','F','G','C'].map(parseChord) },
    { title:'B', originalKey:0, chords:['C','F','G','C'].map(parseChord) },
    { title:'C', originalKey:0, chords:['C','F','G','C'].map(parseChord) },
  ];
  const corpus = buildCorpus(songs);

  const familiar = progressionNovelty(['C','F','G'].map(parseChord), 0, corpus);
  const strange  = progressionNovelty(['C','F#','Bm'].map(parseChord), 0, corpus);

  t('novelty: a progression from the corpus scores lower than one outside it',
    familiar.score < strange.score, true);
  t('novelty: familiar moves are recognised', familiar.transitions[0].familiar, true);
  t('novelty: unseen moves are flagged', strange.transitions[0].familiar, false);
  t('novelty: refuses to pretend with a small corpus', familiar.reliable, false);
  t('novelty: says so plainly', familiar.label, 'not enough saved songs to judge');
  t('novelty: reports how many songs it is judging against', familiar.songCount, 3);
  t('novelty: needs two chords', progressionNovelty([parseChord('C')], 0, corpus), null);
  t('novelty: identifies the single most surprising move', strange.standout !== null, true);
}


/* ============================================================
   ACCURACY PASS — sources checked July 2026, all confirmed
   ============================================================
   Locking the specific values that were verified against real sources,
   so a future edit can't silently drift away from what was checked. */
{
  t('accuracy: Huron consonance vector matches the published values',
    JSON.stringify([HURON_CONSONANCE[1],HURON_CONSONANCE[2],HURON_CONSONANCE[3],HURON_CONSONANCE[4],HURON_CONSONANCE[5],HURON_CONSONANCE[6]]),
    JSON.stringify([-1.428,-0.582,0.594,0.386,1.240,-0.453]));

  // Open Music Theory reference examples, confirmed against the source
  t('accuracy: OMT reference — Nebenverwandt(C) = Fm', findTransform(parseChord('C'), parseChord('Fm')).label, 'N');
  t('accuracy: OMT reference — Hexpole(C) = Abm', findTransform(parseChord('C'), parseChord('Abm')).label, 'H');
  t('accuracy: OMT reference — Slide(C) = C#m', findTransform(parseChord('C'), parseChord('C#m')).label, 'S');
}

/* ============================================================
   FIXTURE CORPUS — integrity, key-detection benchmark, provenance
   ============================================================ */
{
  const { FIXTURES, FIXTURE_VERSION, expandFixture } = await import('./src/engine/fixtures.js');

  // ----- Integrity: every fixture must be well-formed and parseable -----
  let structureOk = true, chordsOk = true;
  for (const fx of FIXTURES) {
    if (!fx.title || !fx.artist || !fx.key || !fx.mode || !Array.isArray(fx.form) || fx.form.length === 0) structureOk = false;
    if (!parseChord(fx.key)) structureOk = false;
    try { expandFixture(fx, parseChord); } catch { chordsOk = false; }
  }
  t('corpus: every fixture is well-formed', structureOk, true);
  t('corpus: every fixture chord symbol parses', chordsOk, true);
  t('corpus: titles are unique', new Set(FIXTURES.map(f => f.title + '|' + f.artist)).size, FIXTURES.length);
  t('corpus: version is a positive integer', Number.isInteger(FIXTURE_VERSION) && FIXTURE_VERSION > 0, true);

  // Coverage: the corpus exists partly to exercise the engine's range, so
  // every mode the key detector can return must appear in it.
  const modes = new Set(FIXTURES.map(f => f.mode));
  t('corpus: covers all four detectable modes',
    ['major','minor','mixolydian','dorian'].every(m => modes.has(m)), true);
  t('corpus: meets the reference display threshold', FIXTURES.length >= 5, true);

  /* ----- Key-detection benchmark -----

     Each fixture declares the key a musician would write on the chart.
     Running the detector over all of them turns the corpus into a scored
     benchmark rather than a pile of samples.

     The divergences below are REAL, CURRENT ENGINE BEHAVIOUR, not musical
     truth — they are listed so that progress is visible and regressions
     are not. Two distinct causes, both worth fixing:

       · Relative-minor bias (Creep, Autumn Leaves). A minor key's scale
         set is natural minor PLUS the raised 7th, so it forgives
         chromatic notes that the relative major has to pay for. Creep's
         B7 and Cm are both free in E minor and cost G major -12, a swing
         far larger than any structural evidence can answer.
       · Two-chord vamps get no loop evidence (Oye Como Va). motionEvidence
         only wraps a section back to its start when it holds 3+ chords, so
         an Am7–D7 vamp never sees its own D7→Am7 return — the very motion
         that makes it Dorian rather than an unresolved ii–V in G.

     Mad World ties exactly (gap 0.0) and 12-Bar Blues loses by roughly the
     modal prior; both are honest ambiguity rather than clear error.

     If a fix moves one of these into agreement, this test fails and the
     entry should be deleted. That is the intended way to use it. */
  const KNOWN_DIVERGENCES = new Set([
    'Oye Como Va', 'Mad World', 'Autumn Leaves', '12-Bar Blues in C', 'Creep',
  ]);

  let agree = 0;
  const unexpected = [];
  for (const fx of FIXTURES) {
    const declRoot = parseChord(fx.key).root;
    const { chords, sections } = expandFixture(fx, parseChord);
    const a = analyzeKeyAmbiguity(chords, fx.defaultBeats, sections.map(s => s.at));
    const ok = a.primary.tonic === declRoot && a.primary.mode === fx.mode;
    if (ok) agree++;
    if (ok === KNOWN_DIVERGENCES.has(fx.title)) unexpected.push(fx.title + (ok ? ' (now agrees)' : ' (now differs)'));
  }
  t('benchmark: key detection agrees except on the known divergences', unexpected, []);
  t('benchmark: agreement is ' + agree + '/' + FIXTURES.length,
    agree, FIXTURES.length - KNOWN_DIVERGENCES.size);
}

/* ----- Provenance, seeding, and export/import -----
   The library is the only thing in this app that cannot be rebuilt from
   source, so these paths get the same scrutiny as the theory engine. */
{
  const mem = new Map();
  globalThis.window = { storage: {
    async get(k){ if(!mem.has(k)) throw new Error('nf'); return {key:k,value:mem.get(k)};},
    async set(k,v){mem.set(k,v);return{key:k,value:v};},
    async delete(k){mem.delete(k);return{key:k,deleted:true};},
    async list(p=''){return{keys:[...mem.keys()].filter(x=>x.startsWith(p)),prefix:p};},
  }};
  const S = await import('./src/engine/storage.js');
  const { FIXTURES, FIXTURE_VERSION } = await import('./src/engine/fixtures.js');

  // ----- Seed versioning: the bug that made new fixtures unreachable -----
  const first = await S.syncBuiltInLibrary();
  t('seed: fresh library receives the whole corpus', first.added, FIXTURES.length);
  t('seed: records the corpus version it seeded at', await S.libGet('seed-version'), FIXTURE_VERSION);
  const second = await S.syncBuiltInLibrary();
  t('seed: syncing again adds nothing', second.added, 0);

  // A library seeded at an older version must receive what it is missing.
  await S.libSave('seed-version', FIXTURE_VERSION - 1);
  await S.deleteSong((await S.loadLibrary()).songs.find(s => s.title === 'Creep').id);
  const caughtUp = await S.syncBuiltInLibrary();
  t('seed: an out-of-date library catches up on missing songs', caughtUp.added, 1);
  t('seed: and only the missing one', (await S.loadLibrary()).songs.length, FIXTURES.length);

  // ----- Provenance -----
  let lib = await S.loadLibrary();
  t('origin: seeded songs are marked built-in',
    lib.songs.every(s => s.origin === S.ORIGIN_BUILTIN), true);

  const mine = await S.saveSong({
    title: 'My Tune', artist: '', originalKey: 0, mode: 'major',
    chords: ['C','Am','F','G'].map(parseChord), sections: [],
  });
  t('origin: a hand-saved song defaults to user', mine.origin, S.ORIGIN_USER);

  // Migration: a song stored before `origin` existed is classified by title.
  await S.libSave('song:legacy1', { id: 'legacy1', type: 'song', title: 'Old Song', artist: '', chords: [], originalKey: 0 });
  await S.libSave('song:legacy2', { id: 'legacy2', type: 'song', title: 'Althea', artist: 'Grateful Dead', chords: [], originalKey: 9 });
  t('origin: migration backfills two legacy songs', await S.migrateOrigins(), 2);
  t('origin: an unknown legacy song becomes user', (await S.libGet('song:legacy1')).origin, S.ORIGIN_USER);
  t('origin: a legacy song matching a fixture becomes built-in', (await S.libGet('song:legacy2')).origin, S.ORIGIN_BUILTIN);
  await S.deleteSong('legacy1'); await S.deleteSong('legacy2');

  // ----- Corpus attribution: the honesty the origin field exists for -----
  lib = await S.loadLibrary();
  const corpus = buildCorpus(lib.songs);
  t('corpus: counts built-in and user songs separately',
    corpus.builtinSongCount + ':' + corpus.userSongCount, FIXTURES.length + ':1');
  const suggestions = corpusSuggest(['C'].map(parseChord), 0, corpus, 5);
  t('corpus: suggestions attribute evidence by origin',
    suggestions.every(s => Array.isArray(s.yourSongs) && Array.isArray(s.referenceSongs)), true);
  t('corpus: no built-in song is ever counted as one of yours',
    suggestions.every(s => !s.yourSongs.includes('Althea')), true);

  /* Novelty must not claim to describe the writer's taste when the corpus
     is almost entirely songs the app shipped with. */
  const nov = progressionNovelty(['C','Am','F','G'].map(parseChord), 0, corpus);
  t('novelty: reference songs meet the display threshold', nov.reliable, true);
  t('novelty: not treated as personal when built-ins dominate', nov.personal, false);
  t('novelty: label says reference songs, not "you"', /reference|conventional/.test(nov.label), true);

  // ----- Export scoping -----
  const userExport = S.buildExport(lib, 'user');
  t('export: user scope carries only your songs', userExport.songs.length, 1);
  t('export: user scope is tagged and versioned',
    userExport.format + ':' + userExport.version, S.EXPORT_FORMAT + ':' + S.EXPORT_VERSION);
  t('export: user scope drops templates with no surviving source song',
    userExport.templates.every(tp => (tp.sourceSongs || []).length === 0 ||
      tp.sourceSongs.some(s => s.songId === mine.id)), true);
  const allExport = S.buildExport(lib, 'all');
  t('export: all scope carries everything', allExport.songs.length, FIXTURES.length + 1);

  // ----- Import validation: reject bad files before writing anything -----
  t('import: rejects non-JSON', S.parseLibraryFile('not json{').ok, false);
  t('import: rejects a foreign format', S.parseLibraryFile('{"format":"something-else","songs":[]}').ok, false);
  t('import: refuses a file from a newer app version',
    S.parseLibraryFile(`{"format":"${S.EXPORT_FORMAT}","version":999,"songs":[]}`).ok, false);
  t('import: accepts a legacy bare {songs,templates} file',
    S.parseLibraryFile('{"songs":[],"templates":[]}').ok, true);
  t('import: drops malformed song records',
    S.parseLibraryFile('{"songs":[{"title":"x"},{"nope":1}]}').songs.length, 0);

  // ----- Round trip, and the overwrite bug it used to have -----
  const before = (await S.loadLibrary()).songs.length;
  const again = await S.importLibrary(JSON.stringify(userExport));
  t('import: re-importing your own export adds nothing', again.added, 0);
  t('import: and reports them as already present', again.skipped, 1);
  t('import: library size is unchanged', (await S.loadLibrary()).songs.length, before);

  const foreign = await S.importLibrary(JSON.stringify({
    format: S.EXPORT_FORMAT, version: 1,
    songs: [{ id: mine.id, title: 'Someone Elses Tune', artist: 'Them',
              originalKey: 7, mode: 'major', chords: ['G','C','D'].map(parseChord), sections: [] }],
    templates: [],
  }));
  t('import: a genuinely new song is added', foreign.added, 1);
  /* The old implementation wrote incoming records straight onto their own
     id, so a file sharing an id with a local song destroyed it silently.
     The colliding id above must not have taken anything with it. */
  const survived = await S.libGet('song:' + mine.id);
  t('import: a colliding id does not destroy the local song', survived.title, 'My Tune');
  t('import: and the incoming song exists alongside it',
    (await S.loadLibrary()).songs.filter(s => s.title === 'Someone Elses Tune').length, 1);

  // A template-only backup must restore on a fresh device without a parent song.
  mem.clear();
  const shape = await S.saveTemplateOnly({
    chords: [{ ...parseChord('Dm7/A'), beats: 1 }, parseChord('C')],
    originalKey: 0, mode: 'major', defaultBeats: 2,
  });
  await S.updateTemplate(shape.id, { name: 'Sketch', notes: 'Keep the bass low' });
  const backup = S.buildExport(await S.loadLibrary());
  mem.clear();
  const restored = await S.importLibrary(JSON.stringify(backup));
  const [copy] = (await S.loadLibrary()).templates;
  t('import: template-only backup restores one shape', [restored.added, restored.templatesAdded], [0, 1]);
  t('import: keeps annotations, rhythm and slash bass',
    [copy?.name, copy?.notes, copy?.relativeDurations, copy?.cChords[0].bass],
    ['Sketch', 'Keep the bass low', [0.5, 1], 9]);
  t('import: template receives a fresh ID', copy?.id !== shape.id, true);
  await S.updateTemplate(copy.id, { notes: 'Local edit' });
  const repeat = await S.importLibrary(JSON.stringify(backup));
  t('import: reimport preserves the local template',
    [repeat.templatesSkipped, (await S.loadLibrary()).templates.map(t => t.notes)], [1, ['Local edit']]);
  t('import: rejects a broken template rhythm', S.parseLibraryFile(JSON.stringify({
    templates: [{ ...shape, relativeDurations: [1, -1] }],
  })).malformed, 1);

  const source = await S.saveSong({ title: 'Study', originalKey: 0, mode: 'major', chords: shape.cChords });
  const linked = S.buildExport(await S.loadLibrary());
  delete linked.songs[0].signature;
  mem.clear();
  await S.importLibrary(JSON.stringify(linked));
  const imported = await S.loadLibrary();
  t('import: template links only to the restored song',
    [imported.songs[0].id !== source.id, imported.templates.length,
      imported.templates[0].sourceSongs.map(s => s.songId)], [true, 1, [imported.songs[0].id]]);
  t('import: missing cached signature does not duplicate a song',
    (await S.importLibrary(JSON.stringify(linked))).skipped, 1);

  const played = { ...linked.songs[0], chords: [{ ...parseChord('C'), voicing: [48,55,64,72] }] };
  const closed = { ...played, chords: [{ ...parseChord('C'), voicing: [60,64,67] }] };
  for (const voicing of [[65], [60,72], [60,55,64], [60,61,180], [53,57,60]]) {
    const invalid = { ...played, chords: [{ ...parseChord('C'), voicing }] };
    t('import: reject malformed or mismatched voicing ' + voicing.join(','),
      S.parseLibraryFile(JSON.stringify({ songs: [invalid] })).malformed, 1);
  }
  const variants = JSON.stringify({ songs: [played, closed] });
  t('import: same title and harmony can carry two different voicings',
    (await S.importLibrary(variants)).added, 2);
  t('import: played voicings survive a new export',
    S.buildExport(await S.loadLibrary()).songs.filter(s => s.chords[0].voicing)
      .map(s => s.chords[0].voicing).sort(), [[48,55,64,72], [60,64,67]]);
  t('import: matching voicings still deduplicate', (await S.importLibrary(variants)).skipped, 2);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
