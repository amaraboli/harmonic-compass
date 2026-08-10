/* ============================================================
   FIXTURES — hand-verified reference songs baked into the app.
   ============================================================
   These exist for three reasons:
     1. A never-empty starting library, so a fresh install has real
        material to explore instead of a blank slate.
     2. Permanent regression anchors — smoke-test.mjs asserts the engine
        still reads these correctly (key, roman numerals, templates), so a
        future change that breaks a known-good song gets caught immediately.
     3. Corpus signal. The suggestion and novelty engines learn from saved
        songs; a corpus of one teaches nothing. These cover all four modes
        the engine detects, plus the devices it knows about (secondary
        dominants, modal interchange, minor ii–V, modulation), so the
        intelligence has real vocabulary to reason from on day one.

   FORMAT: songs are stored the way a lead sheet reads, NOT the way the
   recording literally plays. Each section holds ONE clean cycle of its
   progression (no 100× repetition), and `reps` records how many times that
   cell loops in the actual track — the equivalent of a repeat sign. The
   template extractor then keys off each section's cell, so one song yields
   several small, reusable progression templates instead of one giant clone.

   Chords are written as plain symbols and parsed through the real engine
   (parseChord) at seed time — no hand-computed pitch classes to drift.

   ON `verified`: true means the harmony has been checked against an
   instrument or a printed source. false means it was entered from
   well-known lead-sheet knowledge and is very probably right, but hasn't
   been sat down with. The distinction is kept honest rather than assumed,
   because the whole project rests on not overstating what it knows. The
   smoke test independently checks that the engine's own key detection
   agrees with each fixture's declared key — a wrong chord usually breaks
   that agreement and shows up as a failure, whatever this flag says.
*/

/* A song fixture: sections carry their own condensed chord cell + repeat count.
   The flat `chords` array and `sections` markers the app expects are derived
   from these by expandFixture() below — one source of truth, no duplication. */
const ALTHEA = {
  title: 'Althea',
  artist: 'Grateful Dead',
  key: 'A',
  mode: 'major',
  timeSignature: '4/4',
  defaultBeats: 4,
  label: 'jam / classic rock',
  verified: true,
  notes: '82 bpm. Main riff is ii–I–V–I (Bm–A–E–A). Chorus lifts to the ' +
    'relative-major brightness with C♯m and D. Interlude is the tell: D–G–E ' +
    'is IV–♭VII–V, a borrowed-Mixolydian move — the ♭VII (G natural, not G♯) ' +
    'is pure Grateful Dead. Verses/solos all ride the same riff.',
  // Each entry: { name, cell (one clean cycle), reps (times it loops live) }
  form: [
    { name: 'Intro',     cell: ['Bm','A','E','A'],                    reps: 3 },
    { name: 'Verse 1',   cell: ['Bm','A','E','A'],                    reps: 3 },
    { name: 'Chorus',    cell: ['A','C#m','D','A','C#m','E','Bm','A','E'], reps: 1 },
    { name: 'Solo 1',    cell: ['Bm','A','E','A'],                    reps: 4 },
    { name: 'Verse 2',   cell: ['Bm','A','E','A'],                    reps: 3 },
    { name: 'Chorus',    cell: ['A','C#m','D','A','C#m','E','Bm','A','E'], reps: 1 },
    { name: 'Solo 2',    cell: ['Bm','A','E','A'],                    reps: 4 },
    { name: 'Verse 3',   cell: ['Bm','A','E','A'],                    reps: 3 },
    { name: 'Chorus',    cell: ['A','C#m','D','A','C#m','E','Bm','A','E'], reps: 1 },
    { name: 'Solo 3',    cell: ['Bm','A','E','A'],                    reps: 4 },
    { name: 'Interlude', cell: ['D','G','E'],                         reps: 2 },
    { name: 'Solo 4',    cell: ['Bm','A','E','A'],                    reps: 4 },
    { name: 'Verse 4',   cell: ['Bm','A','E','A'],                    reps: 3 },
    { name: 'Chorus',    cell: ['A','C#m','D','A','C#m','E','Bm','A','E'], reps: 1 },
    { name: 'Solo 5',    cell: ['Bm','A','E','A'],                    reps: 8 },
    { name: 'Fade Out',  cell: ['Bm','A','E'],                        reps: 4 },
  ],
};

/* ============================================================
   MAJOR — the diatonic canon
   ============================================================ */

const LET_IT_BE = {
  title: 'Let It Be',
  artist: 'The Beatles',
  key: 'C',
  mode: 'major',
  timeSignature: '4/4',
  defaultBeats: 4,
  label: 'pop / rock',
  verified: false,
  notes: 'The plainest possible I–V–vi–IV in C, and a useful baseline: ' +
    'almost every device elsewhere in this library is a departure from ' +
    'something that sounds like this. Verse and chorus share the same ' +
    'second half (F–C, a plagal landing) — the amen cadence doing the work ' +
    'a V–I would do in a hymn.',
  form: [
    { name: 'Verse',  cell: ['C','G','Am','F','C','G','F','C'], reps: 2 },
    { name: 'Chorus', cell: ['Am','G','F','C','C','G','F','C'], reps: 2 },
    { name: 'Verse',  cell: ['C','G','Am','F','C','G','F','C'], reps: 1 },
  ],
};

const STAND_BY_ME = {
  title: 'Stand By Me',
  artist: 'Ben E. King',
  key: 'A',
  mode: 'major',
  timeSignature: '4/4',
  defaultBeats: 8,
  label: 'soul / doo-wop',
  verified: false,
  notes: 'The 50s changes: I–vi–IV–V, two bars each. Worth having in the ' +
    'corpus as the reference "circle" shape — vi is the pivot everything ' +
    'else in doo-wop hangs off.',
  form: [
    { name: 'Verse',  cell: ['A','F#m','D','E'], reps: 4 },
    { name: 'Chorus', cell: ['A','F#m','D','E'], reps: 4 },
  ],
};

const CANON_IN_D = {
  title: 'Canon in D',
  artist: 'Johann Pachelbel',
  key: 'D',
  mode: 'major',
  timeSignature: '4/4',
  defaultBeats: 2,
  label: 'baroque',
  verified: false,
  notes: 'The ground bass every pop song eventually borrows: ' +
    'I–V–vi–iii–IV–I–IV–V. The iii is what separates it from the ordinary ' +
    'I–V–vi–IV — it keeps the descending bass stepping instead of jumping. ' +
    'A good tension-curve case: the shape repeats identically 28 times, so ' +
    'all the drama is in the variation above it, not the harmony.',
  form: [
    { name: 'Ground', cell: ['D','A','Bm','F#m','G','D','G','A'], reps: 28 },
  ],
};

const WITH_OR_WITHOUT_YOU = {
  title: 'With or Without You',
  artist: 'U2',
  key: 'D',
  mode: 'major',
  timeSignature: '4/4',
  defaultBeats: 4,
  label: 'rock',
  verified: false,
  notes: 'I–V–vi–IV, unchanged for the entire song. The clearest possible ' +
    'example of a progression that never modulates, never borrows, and ' +
    'builds purely through arrangement — the tension curve should read as ' +
    'flat, and that is the correct answer, not a failure.',
  form: [
    { name: 'Verse',  cell: ['D','A','Bm','G'], reps: 8 },
    { name: 'Chorus', cell: ['D','A','Bm','G'], reps: 8 },
  ],
};

/* ============================================================
   MINOR
   ============================================================ */

const HOUSE_OF_THE_RISING_SUN = {
  title: 'House of the Rising Sun',
  artist: 'Traditional / The Animals',
  key: 'A',
  mode: 'minor',
  timeSignature: '6/8',
  defaultBeats: 6,
  label: 'folk / blues-rock',
  verified: false,
  notes: 'A minor with a major V (E, not Em) — the harmonic-minor dominant, ' +
    'which is exactly the case the key detector has to forgive as a raised ' +
    '7th rather than punish as a chromatic note. The F (♭VI) directly before ' +
    'it is the other half of that sound.',
  form: [
    { name: 'Verse', cell: ['Am','C','D','F','Am','C','E','E'], reps: 5 },
    { name: 'Outro', cell: ['Am','C','D','F','Am','E','Am','Am'], reps: 1 },
  ],
};

const HIT_THE_ROAD_JACK = {
  title: 'Hit the Road Jack',
  artist: 'Ray Charles',
  key: 'A',
  mode: 'minor',
  timeSignature: '4/4',
  defaultBeats: 2,
  label: 'soul / r&b',
  verified: false,
  notes: 'The descending Andalusian cadence: i–♭VII–♭VI–V7. Four chords ' +
    'walking straight down the natural minor scale until the V7 snaps back ' +
    'up. The whole song is this one cell — a good novelty-corpus anchor for ' +
    'the most common minor loop in popular music.',
  form: [
    { name: 'Verse', cell: ['Am','G','F','E7'], reps: 8 },
  ],
};

const SMOOTH = {
  title: 'Smooth',
  artist: 'Santana',
  key: 'A',
  mode: 'minor',
  timeSignature: '4/4',
  defaultBeats: 4,
  label: 'latin rock',
  verified: false,
  notes: 'i–♭VI–V7 in A minor. Same family as the Andalusian cadence with ' +
    'the ♭VII removed, which tightens it — ♭VI straight to V7 is a half-step ' +
    'bass move into the dominant.',
  form: [
    { name: 'Verse',  cell: ['Am','F','E7'], reps: 6 },
    { name: 'Chorus', cell: ['Am','F','E7'], reps: 4 },
  ],
};

/* ============================================================
   MIXOLYDIAN — the ♭VII world
   ============================================================ */

const FRANKLINS_TOWER = {
  title: "Franklin's Tower",
  artist: 'Grateful Dead',
  key: 'A',
  mode: 'mixolydian',
  timeSignature: '4/4',
  defaultBeats: 4,
  label: 'jam / classic rock',
  verified: false,
  notes: 'A–G–D, forever: I–♭VII–IV in A Mixolydian. The purest test case ' +
    'for the modal branch of the key detector — every note fits D major too, ' +
    'so only the structure (the loop tonic on A, the ♭VII→I motion) can ' +
    'distinguish them. If this reads as D major, the modal prior is too strong.',
  form: [
    { name: 'Vamp', cell: ['A','G','D'], reps: 16 },
  ],
};

const SWEET_HOME_ALABAMA = {
  title: 'Sweet Home Alabama',
  artist: 'Lynyrd Skynyrd',
  key: 'D',
  mode: 'mixolydian',
  timeSignature: '4/4',
  defaultBeats: 2,
  label: 'southern rock',
  verified: false,
  notes: 'D–C–G, the most argued-about three chords in rock: D Mixolydian ' +
    '(I–♭VII–IV) or G major (V–IV–I)? Both readings are defensible and ' +
    'musicians genuinely disagree. Kept here deliberately as the ambiguous ' +
    'case — whatever the engine picks, the runner-up should be close, and a ' +
    'confident answer either way is the wrong behavior.',
  form: [
    { name: 'Riff', cell: ['D','C','G'], reps: 16 },
  ],
};

const FIRE_ON_THE_MOUNTAIN = {
  title: 'Fire on the Mountain',
  artist: 'Grateful Dead',
  key: 'B',
  mode: 'mixolydian',
  timeSignature: '4/4',
  defaultBeats: 4,
  label: 'jam / classic rock',
  verified: false,
  notes: 'Two chords for fifteen minutes: B and A, I–♭VII. The minimum ' +
    'viable modal vamp. Useful as the degenerate case for every analysis ' +
    'in the app — with no third chord there is no cadence, no arc, and the ' +
    'honest reading of the tension curve is a flat line.',
  form: [
    { name: 'Vamp', cell: ['B','A'], reps: 24 },
  ],
};

/* ============================================================
   DORIAN — minor with the major IV
   ============================================================ */

const OYE_COMO_VA = {
  title: 'Oye Como Va',
  artist: 'Tito Puente / Santana',
  key: 'A',
  mode: 'dorian',
  timeSignature: '4/4',
  defaultBeats: 4,
  label: 'latin',
  verified: false,
  notes: 'Am7–D7, twice a bar, all song. The defining Dorian sound: a minor ' +
    'tonic with a MAJOR IV (D natural, carrying F♯ — the raised 6th). Swap ' +
    'that D7 for Dm7 and it collapses into ordinary A minor, which is ' +
    'exactly what the mode detector has to notice.',
  form: [
    { name: 'Vamp', cell: ['Am7','D7'], reps: 24 },
  ],
};

const MAD_WORLD = {
  title: 'Mad World',
  artist: 'Tears for Fears',
  key: 'E',
  mode: 'dorian',
  timeSignature: '4/4',
  defaultBeats: 4,
  label: 'new wave',
  verified: false,
  notes: 'Em–G–D–A: i–♭III–♭VII–IV. The A major at the end is the Dorian ' +
    'tell (C♯ against an E minor tonic). Reads as E natural minor right up ' +
    'until that chord, which is what makes it a good detector case — the ' +
    'evidence arrives last.',
  form: [
    { name: 'Verse',  cell: ['Em','G','D','A'], reps: 8 },
    { name: 'Chorus', cell: ['Em','G','D','A'], reps: 4 },
  ],
};

/* ============================================================
   JAZZ — ii–V–I, minor ii–V, and real modulation
   ============================================================ */

const AUTUMN_LEAVES = {
  title: 'Autumn Leaves',
  artist: 'Joseph Kosma (standard)',
  key: 'G',
  mode: 'major',
  timeSignature: '4/4',
  defaultBeats: 4,
  label: 'jazz standard',
  verified: false,
  notes: 'The standard everyone learns ii–V–I on, precisely because it ' +
    'alternates between the major ii–V–I (Am7–D7–Gmaj7) and its relative ' +
    'minor equivalent (F♯m7♭5–B7–Em). Same key signature throughout, two ' +
    'different tonal centres — a direct test of whether section-aware key ' +
    'analysis beats one whole-song histogram.',
  form: [
    { name: 'A', cell: ['Am7','D7','Gmaj7','Cmaj7','F#m7b5','B7','Em7','Em7'], reps: 2 },
    { name: 'B', cell: ['F#m7b5','B7','Em7','Em7','Am7','D7','Gmaj7','Gmaj7'], reps: 1 },
    { name: 'C', cell: ['F#m7b5','B7','Em7','Am7','D7','Gmaj7','F#m7b5','B7'], reps: 1 },
  ],
};

const FLY_ME_TO_THE_MOON = {
  title: 'Fly Me to the Moon',
  artist: 'Bart Howard (standard)',
  key: 'C',
  mode: 'major',
  timeSignature: '4/4',
  defaultBeats: 4,
  label: 'jazz standard',
  verified: false,
  notes: 'A circle-of-fifths machine: every root falls a fifth to the next. ' +
    'Am7–Dm7–G7–Cmaj7–Fmaj7–Bm7♭5–E7–Am7. The E7 is the one chromatic ' +
    'chord — a secondary dominant (V7/vi) that the key detector must forgive ' +
    'rather than count as evidence against C.',
  form: [
    { name: 'A', cell: ['Am7','Dm7','G7','Cmaj7','Fmaj7','Bm7b5','E7','Am7'], reps: 2 },
    { name: 'B', cell: ['Dm7','G7','Cmaj7','Am7','Dm7','G7','Cmaj7','Cmaj7'], reps: 1 },
  ],
};

const BLUE_BOSSA = {
  title: 'Blue Bossa',
  artist: 'Kenny Dorham',
  key: 'C',
  mode: 'minor',
  timeSignature: '4/4',
  defaultBeats: 4,
  label: 'jazz standard / bossa',
  verified: false,
  notes: 'Sixteen bars that genuinely change key: C minor for eight, then a ' +
    'ii–V into D♭ major (E♭m7–A♭7–D♭maj7) before a minor ii–V drops back ' +
    'home. The modulation is up a half step, the least subtle move available, ' +
    'which makes it the right anchor for testing keyJourney() — if a real ' +
    'modulation this blunt is missed, the window or hysteresis is wrong.',
  form: [
    { name: 'A', cell: ['Cm7','Cm7','Fm7','Fm7','Dm7b5','G7','Cm7','Cm7'], reps: 1 },
    { name: 'B', cell: ['Ebm7','Ab7','Dbmaj7','Dbmaj7','Dm7b5','G7','Cm7','Cm7'], reps: 1 },
  ],
};

const BLUES_IN_C = {
  title: '12-Bar Blues in C',
  artist: 'Traditional',
  key: 'C',
  mode: 'mixolydian',
  timeSignature: '4/4',
  defaultBeats: 4,
  label: 'blues',
  verified: true,
  notes: 'The form itself, not a particular recording. Every chord is a ' +
    'dominant 7th — including the tonic, which is why this is Mixolydian ' +
    'territory and not major: a C7 tonic contains a B♭ that no major key ' +
    'allows. Standard quick-change version (F7 in bar 2).',
  form: [
    { name: 'Chorus', cell: ['C7','F7','C7','C7','F7','F7','C7','C7','G7','F7','C7','G7'], reps: 4 },
  ],
};

/* ============================================================
   BORROWED & CHROMATIC — the creative layer's home turf
   ============================================================ */

const CREEP = {
  title: 'Creep',
  artist: 'Radiohead',
  key: 'G',
  mode: 'major',
  timeSignature: '4/4',
  defaultBeats: 4,
  label: 'alt rock',
  verified: false,
  notes: 'Four chords, two devices, and the single best fixture in this ' +
    'library for the creative layer. G–B7–C–Cm is I–III7–IV–iv: the B7 is a ' +
    'secondary dominant borrowed from the parallel minor world (its D♯ is ' +
    'the chromatic note), and the C→Cm at the end is the minor-subdominant ' +
    'borrowing — which Neo-Riemannian analysis names the Nebenverwandt, ' +
    'reached by pure voice leading rather than by borrowing. Both engines ' +
    'should have something to say about the same four bars.',
  form: [
    { name: 'Verse',  cell: ['G','B7','C','Cm'], reps: 4 },
    { name: 'Chorus', cell: ['G','B7','C','Cm'], reps: 4 },
  ],
};

/* Bump this whenever songs are ADDED to FIXTURES. An install that has
   already seeded remembers the version it seeded at; on the next load it
   sees a newer number and seeds only what it's missing (matched by
   title+artist, so nothing duplicates and nothing you've edited is
   touched). Without this, the original one-shot `hc:seeded-fixtures` flag
   meant an existing library could never receive a song added later —
   every fixture written after a user's first run was unreachable to them. */
const FIXTURE_VERSION = 2;

const FIXTURES = [
  ALTHEA,
  // major
  LET_IT_BE, STAND_BY_ME, CANON_IN_D, WITH_OR_WITHOUT_YOU,
  // minor
  HOUSE_OF_THE_RISING_SUN, HIT_THE_ROAD_JACK, SMOOTH,
  // mixolydian
  FRANKLINS_TOWER, SWEET_HOME_ALABAMA, FIRE_ON_THE_MOUNTAIN,
  // dorian
  OYE_COMO_VA, MAD_WORLD,
  // jazz
  AUTUMN_LEAVES, FLY_ME_TO_THE_MOON, BLUE_BOSSA, BLUES_IN_C,
  // borrowed / chromatic
  CREEP,
];

/* Turn a fixture's `form` into the flat {chords, sections} shape the rest of
   the engine and save pipeline expect. Each section marker records its start
   index and its repeat count; chords are the concatenated condensed cells. */
function expandFixture(fixture, parseChord) {
  const chords = [];
  const sections = [];
  let id = 1;
  for (const part of fixture.form) {
    sections.push({ id: id++, name: part.name, at: chords.length, reps: part.reps });
    for (const sym of part.cell) {
      const parsed = parseChord(sym);
      if (!parsed) throw new Error(`fixture ${fixture.title}: bad chord "${sym}"`);
      const c = { root: parsed.root, quality: parsed.quality };
      if (parsed.bass !== undefined && parsed.bass !== null) c.bass = parsed.bass;
      chords.push(c);
    }
  }
  return { chords, sections };
}

export {
  ALTHEA, LET_IT_BE, STAND_BY_ME, CANON_IN_D, WITH_OR_WITHOUT_YOU,
  HOUSE_OF_THE_RISING_SUN, HIT_THE_ROAD_JACK, SMOOTH,
  FRANKLINS_TOWER, SWEET_HOME_ALABAMA, FIRE_ON_THE_MOUNTAIN,
  OYE_COMO_VA, MAD_WORLD,
  AUTUMN_LEAVES, FLY_ME_TO_THE_MOON, BLUE_BOSSA, BLUES_IN_C,
  CREEP,
  FIXTURES, FIXTURE_VERSION, expandFixture,
};
