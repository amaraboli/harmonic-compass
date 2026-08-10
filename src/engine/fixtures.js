/* ============================================================
   FIXTURES — hand-verified reference songs baked into the app.
   ============================================================
   These exist for two reasons:
     1. A never-empty starting library, so a fresh install has real
        material to explore instead of a blank slate.
     2. Permanent regression anchors — smoke-test.mjs asserts the engine
        still reads these correctly (key, roman numerals, templates), so a
        future change that breaks a known-good song gets caught immediately.

   FORMAT: songs are stored the way a lead sheet reads, NOT the way the
   recording literally plays. Each section holds ONE clean cycle of its
   progression (no 100× repetition), and `reps` records how many times that
   cell loops in the actual track — the equivalent of a repeat sign. The
   template extractor then keys off each section's cell, so one song yields
   several small, reusable progression templates instead of one giant clone.

   Chords are written as plain symbols and parsed through the real engine
   (parseChord) at seed time — no hand-computed pitch classes to drift.
*/

// A song fixture: sections carry their own condensed chord cell + repeat count.
// The flat `chords` array and `sections` markers the app expects are derived
// from these by expandFixture() below — one source of truth, no duplication.
const ALTHEA = {
  title: 'Althea',
  artist: 'Grateful Dead',
  key: 'A',
  mode: 'major',
  timeSignature: '4/4',
  defaultBeats: 4,
  label: 'jam / classic rock',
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

const FIXTURES = [ALTHEA];

export { ALTHEA, FIXTURES, expandFixture };
