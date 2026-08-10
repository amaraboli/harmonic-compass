# Harmonic Compass

A chord progression and music theory workbench. Play or type a progression,
get accurate chord names, key detection, and harmonic analysis — and build a
personal library that learns your own harmonic vocabulary and cites it back
to you ("this move appears in 3 of your songs").

Built by a classically trained pianist to solve a real problem: understanding
built at the piano evaporates within a week. This is the externalized memory.

## Theory engine
- Chord parsing and identification (notes in → ranked names + confidence,
  handles inversions and wide multi-octave voicings)
- Key detection: ensemble profile correlation (Krumhansl-Schmuckler + Aarden-Essen +
  Bellman-Budge) plus a functional root-motion grammar — cadences, tonicizations,
  and half cadences count as evidence wherever they occur in the phrase
- Modulation / key-journey detection (sliding-window K-S with hysteresis)
- Harmonic function classification, voice-leading cost
- Corpus model that learns transition patterns from saved songs

## The creative layer (v12.5)
Three things the key-based engine above structurally cannot do:

- **Neo-Riemannian transformations** (`src/engine/neoriemannian.js`) — the P/L/R
  system, which never asks what key you're in. It asks which triads are nearest
  in voice-leading terms, and ranks by how few notes have to move. This is where
  chromatic mediants, the Nebenverwandt, the Slide, and the hexatonic pole come
  from — moves that sound smooth but have no Roman numeral in any single key.
  Runs backwards too: hand it two chords and it names the move you found by ear.
- **Harmonic tension curve** (`src/engine/tension.js`) — the shape of a
  progression, built from three ingredients kept deliberately separate so you can
  see which one is doing the work: functional position in the key, intrinsic
  dissonance from interval content (Huron's consonance weights), and distance
  outside the key.
- **Modal interchange palette** (`src/engine/modes.js`) — every chord available by
  borrowing from a parallel scale, derived by stacking thirds within each mode
  rather than hardcoded, so it cannot drift out of agreement with the engine.
  Attributes each borrowing to the nearest parallel scale, which reproduces the
  names musicians actually use (V in minor from harmonic minor, IV in minor from
  Dorian, iv in major from the parallel minor).
- **Novelty scoring** — surprise in bits against your own corpus, with an explicit
  refusal to report a number as meaningful below five saved songs.

### Verified against sources (accuracy pass, July 2026)
Checked the specific numbers and names against real sources rather than trusting
memory. All held up exactly as written, no fixes needed:
- Huron's (1994) consonance weight vector in `tension.js` matches the published
  values digit for digit.
- The Aarden-Essen and Bellman-Budge key-profile arrays in `theory.js` match
  independent academic/tool sources digit for digit.
- The K-S ≈75% / better-profile ≈90% / ensemble ≈94% accuracy figures match a
  published comparison table almost exactly.
- Neo-Riemannian naming (Nebenverwandt, Slide, Hexatonic pole) and their P/L/R
  derivations match Open Music Theory's reference definitions exactly, including
  the specific C-major examples now locked into the smoke tests.
- "Backdoor dominant" and "Picardy third" are confirmed standard terms, used the
  way the engine uses them.

## Stack
Vite + React 18, Tone.js (Salamander Grand samples), localStorage persistence.
The theory engine (`src/engine/`) is pure JavaScript with no UI dependencies.

## Run it
```
npm install
npm run dev
```

## Test
```
npm test
```

## Structure
```
src/engine/      pure logic — theory, audio, MIDI export, corpus, storage
src/components/  React components — Piano, ChordBuilder, Library, App
src/styles.css   all presentation
legacy/          the original single-file v10.2 this was split from
```
