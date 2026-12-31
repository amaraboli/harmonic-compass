# Harmonic Compass

A piano workbench for exploring harmony. Play a voicing, inspect possible
names, try a continuation, and save the ideas you want to revisit.

## At the piano

- Hold notes together or latch them with **Build wide chord**. Use Z and X to
  shift octaves. Enter adds the top reading. Click a different name to choose it.
- Exact means the pitch classes match. C–E–G–A can spell both C6 and Am7.
  The bass influences the order. A single doubled pitch gets no chord label.
- Try C3–G3–E4–C5. The piano, playback, song saves and MIDI export keep all
  four notes. Typed symbols use generated voicings. Templates store reusable
  harmonic shapes. Theory analysis uses chord symbols, so it can include a
  chord tone you omitted in performance.

## Analysis

The key estimate combines three pitch-class profiles (Krumhansl–Schmuckler,
Aarden–Essen and Bellman–Budge) with chord order, cadences and scale fit.
A slash bass counts toward scale fit. The key journey compares adjacent
four-chord spans and checks whether the estimate survives removing the
boundary chord on each side. Short changes may go undetected.

- **Neo-Riemannian transformations** (`src/engine/neoriemannian.js`) — the P/L/R
  system, which never asks what key you're in. It asks which triads are nearest
  in voice-leading terms, and ranks by how few notes have to move. This is where
  chromatic mediants, the Nebenverwandt, the Slide, and the hexatonic pole come
  from. The engine can also name a transformation between two triads.
- **Harmonic tension curve** (`src/engine/tension.js`) — the shape of a
  progression, built from three ingredients kept deliberately separate so you can
  see each contribution. The inputs are functional position in the key, intrinsic
  dissonance from interval content (Huron's consonance weights), and distance
  outside the key.
- **Modal interchange palette** (`src/engine/modes.js`) — every chord available by
  borrowing from a parallel scale, derived by stacking thirds. Several
  modes can explain the same sonority.
- **Next chord** groups continuations by scale degree and chord family.
  It checks the last two chords first, then the last chord alone. Frequency
  includes repeats. The badges count distinct songs separately for your
  saves and the built-in references. Hover to see the source titles.
- **Novelty** reports unseen moves and average surprise in bits. It uses
  add-0.5 smoothing across 12 degrees and five chord families. The personal
  comparison uses only saved songs once five contain at least two chords.
  Until then the app can compare against the reference set alone. Five is a
  display threshold. Sample size alone cannot establish reliability.

## Evidence and limitations

The key detector agrees with **13 of 18** reference labels. The tests track
the five disagreements so changes are visible. Sixteen examples are marked
`verified: false`, and the examples are available during development.
These results measure regression behavior. General accuracy still needs an
independent, labeled evaluation with a policy for ambiguous keys. The chord
round-trip tests check internal consistency across roots and inversions.
They cannot establish which reading a musician would choose.

## Moving the library

The app stores saves in the current browser. A Git checkout contains code
and built-in references. To move personal work, export from **Library** in
the original browser and import the JSON in the destination browser.
Shift-click export to include built-in songs. Keep the export until you have
checked the destination. Import preserves matching local records, restores
standalone templates and reconnects songs with local IDs.

## Stack
Vite + React 18, Tone.js (Salamander Grand samples), localStorage persistence.
The theory engine (`src/engine/`) is pure JavaScript with no UI dependencies.

## Run it
```
npm ci
npm run dev
```

## Test
```
npm test
npm run build
```

The engine tests also run directly with `node smoke-test.mjs` without installing dependencies.
After a build, `npm run test:browser` exercises the app in installed Chrome
with an empty browser profile and external requests blocked.

## Structure
```
src/engine/      pure logic — theory, audio, MIDI export, corpus, storage
src/components/  React components — Piano, ChordBuilder, Library, App
src/styles.css   all presentation
legacy/          the original single-file v10.2 this was split from
```
