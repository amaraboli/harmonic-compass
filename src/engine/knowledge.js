import { QUALITIES, buildChord, chordDisplayName, keyScaleNotes, pc, romanNumeral, mod12, qualityFamily, effectiveBeats } from './theory.js';

/* ============================================================
   TEMPO HELPERS
   ============================================================ */


// Has timing info? True if either the progression has a default OR any chord has explicit beats.
function hasTimingInfo(chords, defaultBeats) {
  if (defaultBeats !== undefined && defaultBeats !== null) return true;
  return chords.some(c => c.beats !== undefined && c.beats !== null);
}

// Convert a progression with absolute beats into a relative-duration template.
// The default-beats becomes 1.0; other beats become proportional.
// Returns array of { ...chord, duration } where duration is relative.
function toRelativeDurations(chords, defaultBeats) {
  if (!hasTimingInfo(chords, defaultBeats)) {
    // No timing info — every chord gets duration 1
    return chords.map(c => ({ ...c, duration: 1 }));
  }
  // If we have explicit beats anywhere, normalize against the default (or median)
  const unit = defaultBeats || (() => {
    const explicit = chords.map(c => c.beats).filter(b => b !== undefined && b !== null);
    if (explicit.length === 0) return 1;
    explicit.sort((a,b) => a-b);
    return explicit[Math.floor(explicit.length/2)];
  })();
  return chords.map(c => {
    const b = effectiveBeats(c, defaultBeats);
    return { ...c, duration: b !== null ? b / unit : 1 };
  });
}

/* ============================================================
   LIBRARY — storage, templates, matching
   ============================================================ */

// Generate a stable string key for a chord (root pc + quality)
function chordKey(chord) {
  return chord.root + ':' + chord.quality;
}

// Generate a stable signature for a progression — used to match templates
// across different keys. We normalize to root=0 (i.e., to C).
function progressionSignature(chords, keyTonic) {
  return chords.map(c => {
    const interval = (c.root - keyTonic + 12) % 12;
    let sig = interval + ':' + c.quality;
    if (c.bass !== undefined && c.bass !== null) {
      sig += '/' + ((c.bass - keyTonic + 12) % 12);
    }
    return sig;
  }).join(' → ');
}

/* Collapse a long, heavily-repeated song down to one instance of each
   DISTINCT section progression, in order of first appearance — the "show me
   the novelty, not the repeat signs" view. A 210-chord song built from four
   identical verses and five identical solos reduces to just the handful of
   shapes that actually differ (the riff, the chorus, the interlude...).
   Comparison is by exact chord content (root+quality+bass), not by section
   name — two sections named differently but playing the same chords count
   as duplicates, since it's the harmony that matters here, not the label.
   Repeat counts (`reps`) are dropped on the surviving copy: once sections
   are merged across different named parts of the song, a single count
   would no longer mean anything honest. */
function uniqueSections(chords, sections) {
  if (!sections || sections.length === 0) return { chords: chords || [], sections: [] };
  const secs = [...sections].sort((a, b) => a.at - b.at);
  const seen = new Set();
  const outChords = [];
  const outSections = [];
  let id = 1;
  for (let i = 0; i < secs.length; i++) {
    const start = secs[i].at;
    const end = i + 1 < secs.length ? secs[i + 1].at : chords.length;
    const cell = chords.slice(start, end);
    if (cell.length === 0) continue;
    const sig = cell.map(c => c.root + ':' + c.quality + (c.bass != null ? '/' + c.bass : '')).join(' ');
    if (seen.has(sig)) continue;
    seen.add(sig);
    outSections.push({ id: id++, name: secs[i].name, at: outChords.length });
    outChords.push(...cell);
  }
  return { chords: outChords, sections: outSections };
}

// Transpose a progression so its key tonic is C (pc 0).
// Returns chords in the key of C, preserving qualities and slash basses.
function transposeToC(chords, keyTonic) {
  return chords.map(c => {
    const out = {
      root: (c.root - keyTonic + 12) % 12,
      quality: c.quality,
    };
    if (c.bass !== undefined && c.bass !== null) {
      out.bass = (c.bass - keyTonic + 12) % 12;
    }
    return out;
  });
}

// Roman numeral template for a progression
function romanTemplate(chords, keyTonic, mode='major') {
  return chords.map(c => romanNumeral(c, keyTonic, mode));
}

// C-key display string for a progression (transposed to C)
function cVersionDisplay(chords, keyTonic, preferFlat=false) {
  const transposed = transposeToC(chords, keyTonic);
  return transposed.map(c => chordDisplayName(c, preferFlat)).join(' – ');
}

// Roman template as a single display string
function romanTemplateDisplay(chords, keyTonic, mode='major') {
  return romanTemplate(chords, keyTonic, mode).join(' – ');
}

// Detect tonicizations within a progression: a non-diatonic chord that resolves
// down a fifth to its target. e.g. D7 → G in C major = V7/V → V.
function detectTonicizations(chords, keyTonic, mode='major') {
  const scale = new Set(keyScaleNotes(keyTonic, mode));
  const tonics = [];
  for (let i = 0; i < chords.length - 1; i++) {
    const cur = chords[i];
    const next = chords[i+1];
    const curNotes = buildChord(cur.root, cur.quality);
    const isOutside = curNotes.some(n => !scale.has(n));
    const interval = (next.root - cur.root + 12) % 12;
    if (isOutside && interval === 5) { // resolves down a fifth
      tonics.push({ index: i, target: romanNumeral(next, keyTonic, mode) });
    }
  }
  return tonics;
}

/* ============================================================
   HARMONIC KNOWLEDGE CORE
   The single source of truth for progression understanding.
   Every other part of the app — library, suggestions, input —
   calls into this section rather than owning its own logic.

   Three layers of "sameness", strictest to loosest:
     L1 exact   — same degrees, same full qualities (Dm7 = Dm7 only)
     L2 family  — same degrees, same chord families (Dm7 ≈ Dm ≈ Dm9)
     L3 root    — same root motion, any qualities
   ============================================================ */



// Normalize chords into key-independent degree tokens
function toDegreeTokens(chords, tonic) {
  return chords.map(c => ({
    deg: mod12(c.root - tonic),
    fam: qualityFamily(c.quality),
    quality: c.quality,
  }));
}
const tokKey = t => t.deg + ':' + t.fam;

// Layered signatures. L1 is the existing progressionSignature.
function signatureFamily(chords, tonic) {
  return toDegreeTokens(chords, tonic).map(tokKey).join(' ');
}
function signatureRoot(chords, tonic) {
  return chords.map(c => mod12(c.root - tonic)).join(' ');
}

/* ----- Corpus: the library learns from what you save -----
   Rebuilt from all saved songs. Counts which chord follows which
   (bigrams) and which chord follows which PAIR (trigrams), in
   key-independent degree:family space, remembering which songs
   provided each piece of evidence and which exact qualities
   (colors) were used. */
// The corpus is an in-memory index. Keep song identities separate from
// display titles, and count repeated occurrences separately from credits.
function buildCorpus(songs) {
  const corpus = {
    bigrams: {}, trigrams: {}, openings: {},
    songCount: songs.length,
    withMoves: { user: 0, builtin: 0 },
    userSongCount: songs.filter(s => (s.origin || 'user') !== 'builtin').length,
    builtinSongCount: songs.filter(s => s.origin === 'builtin').length,
  };
  const record = (table, from, to, song) => {
    if (!table[from]) table[from] = {};
    if (!table[from][to.key]) table[from][to.key] = { count: 0, savedCount: 0, songs: new Map(), qualities: {} };
    const cell = table[from][to.key];
    cell.count++;
    if (song.origin !== 'builtin') cell.savedCount++;
    cell.songs.set(song.id ?? song, song);
    cell.qualities[to.quality] = (cell.qualities[to.quality] || 0) + 1;
  };
  for (const song of songs) {
    if (!song.chords || song.originalKey === undefined) continue;
    const toks = toDegreeTokens(song.chords, song.originalKey);
    if (toks.length === 0) continue;
    if (toks.length > 1) corpus.withMoves[song.origin === 'builtin' ? 'builtin' : 'user']++;
    const t0 = tokKey(toks[0]);
    if (!corpus.openings[t0]) corpus.openings[t0] = { count: 0, songs: new Map() };
    corpus.openings[t0].count++;
    corpus.openings[t0].songs.set(song.id ?? song, song);
    for (let i = 0; i < toks.length - 1; i++) {
      const to = { key: tokKey(toks[i+1]), quality: toks[i+1].quality };
      record(corpus.bigrams, tokKey(toks[i]), to, song);
      if (i >= 1) {
        record(corpus.trigrams, tokKey(toks[i-1]) + '|' + tokKey(toks[i]), to, song);
      }
    }
  }
  return corpus;
}

// What does YOUR library say comes next? Trigram context (last two
// chords) is checked first — it's more specific — then bigram.
// Returns ranked candidates with the evidence behind each.
function corpusSuggest(progression, tonic, corpus, max=5) {
  if (!corpus || progression.length === 0) return [];
  const toks = toDegreeTokens(progression, tonic);
  const last = tokKey(toks[toks.length - 1]);
  const results = {};
  const harvest = (cells, via) => {
    if (!cells) return;
    for (const [toKey, cell] of Object.entries(cells)) {
      if (!results[toKey] || via === 'trigram') {
        // Pick the most common exact quality within the matching family.
        const bestQuality = Object.entries(cell.qualities).sort((a,b)=>b[1]-a[1])[0][0];
        const [deg] = toKey.split(':');
        const sources = [...cell.songs.values()];
        results[toKey] = {
          chord: { root: mod12(tonic + parseInt(deg, 10)), quality: bestQuality },
          count: cell.count,
          songs: sources.map(s => s.title),
          yourSongs: sources.filter(s => s.origin !== 'builtin').map(s => s.title),
          referenceSongs: sources.filter(s => s.origin === 'builtin').map(s => s.title),
          via,
        };
      }
    }
  };
  if (toks.length >= 2) {
    const prev = tokKey(toks[toks.length - 2]);
    harvest(corpus.trigrams[prev + '|' + last], 'trigram');
  }
  harvest(corpus.bigrams[last], 'bigram');
  return Object.values(results)
    .sort((a, b) => (b.via === 'trigram') - (a.via === 'trigram') || b.count - a.count)
    .slice(0, max);
}

function suggestionSource({ yourSongs, referenceSongs }) {
  return [
    yourSongs.length && yourSongs.length + ' saved',
    referenceSongs.length && referenceSongs.length + ' reference',
  ].filter(Boolean).join(' · ');
}

// Additive smoothing over every supported degree and quality family.
const NOVELTY_ALPHA = 0.5;
const NOVELTY_VOCAB = 12 * new Set(Object.keys(QUALITIES).map(qualityFamily)).size;
const NOVELTY_MIN_SONGS = 5; // display threshold, not statistical validation

function transitionSurprise(fromKey, toKey, corpus, source = 'all') {
  const count = cell => {
    if (!cell) return 0;
    if (source === 'user') return cell.savedCount;
    if (source === 'builtin') return cell.count - cell.savedCount;
    return cell.count;
  };
  const row = corpus.bigrams[fromKey] || {};
  const total = Object.values(row).reduce((sum, cell) => sum + count(cell), 0);
  const seen = count(row[toKey]);
  const p = (seen + NOVELTY_ALPHA) / (total + NOVELTY_ALPHA * NOVELTY_VOCAB);
  return { bits: -Math.log2(p), p, seen, total };
}

/* Score a progression against the corpus. Returns per-transition detail
   plus an overall reading, so the UI can point at the specific move that
   was unusual rather than only showing a summary number. */
function progressionNovelty(chords, tonic, corpus) {
  if (!corpus || !chords || chords.length < 2) return null;
  const toks = toDegreeTokens(chords, tonic).map(tokKey);

  // Never pool reference and saved counts when describing personal habits.
  const { user: userSongCount, builtin: builtinSongCount } = corpus.withMoves;
  const personal = userSongCount >= NOVELTY_MIN_SONGS;
  const useReference = !personal && builtinSongCount >= NOVELTY_MIN_SONGS;
  const songCount = useReference ? builtinSongCount : userSongCount;
  const reliable = songCount >= NOVELTY_MIN_SONGS;
  const uniformBits = Math.log2(NOVELTY_VOCAB);
  const transitions = [];
  for (let i = 0; i < toks.length - 1; i++) {
    const s = transitionSurprise(toks[i], toks[i + 1], corpus, useReference ? 'builtin' : 'user');
    transitions.push({
      at: i + 1, from: i,
      bits: s.bits,
      seen: s.seen,
      familiar: s.seen > 0,
      score: Math.max(0, Math.min(1, s.bits / uniformBits)),
    });
  }

  const avgBits = transitions.reduce((s, t) => s + t.bits, 0) / transitions.length;
  const score = Math.max(0, Math.min(1, avgBits / uniformBits));
  const unfamiliar = transitions.filter(t => !t.familiar);

  // The single most surprising move — usually the interesting one.
  let standout = null;
  for (const t of transitions) if (!standout || t.bits > standout.bits) standout = t;

  return {
    transitions,
    score,
    avgBits,
    standout,
    unfamiliarCount: unfamiliar.length,
    familiarCount: transitions.length - unfamiliar.length,
    songCount,
    userSongCount,
    builtinSongCount,
    reliable,
    personal,
    label: noveltyLabel(unfamiliar.length, transitions.length, reliable, personal),
  };
}

function noveltyLabel(unseen, total, reliable, personal) {
  if (!reliable) return 'not enough saved songs to judge';
  const source = personal ? 'your saved songs' : 'the reference songs';
  return `${unseen} of ${total} ${total === 1 ? 'move' : 'moves'} absent from ${source}`;
}

/* ----- Chord identification: notes in, names out -----
   The foundation for keyboard input: play/click notes, get the chord.
   Handles inversions (bass decides C6 vs Am7 on the same four notes),
   partial voicings (shells, arpeggios in progress), and added color.
   Rank by a heuristic, and describe the match using the actual notes. */
function identifyChord(pitchClasses, bassPc = null) {
  const input = [...new Set(pitchClasses.map(p => mod12(p)))];
  if (input.length < 2) return [];
  const inputSet = new Set(input);
  const results = [];

  for (const root of input) {
    for (const [qName, q] of Object.entries(QUALITIES)) {
      const chordPcs = q.intervals.map(iv => mod12(root + iv));
      const chordSet = new Set(chordPcs);
      const missing = chordPcs.filter(p => !inputSet.has(p));
      const extra = input.filter(p => !chordSet.has(p));

      // Guide tones: the 3rd (or sus tone) and 7th define the quality.
      const third = q.intervals.find(iv => iv === 3 || iv === 4);
      const definingTone = qName.includes('sus') ? q.intervals[1] : third;
      const hasThird = definingTone === undefined || inputSet.has(mod12(root + definingTone));
      const seventh = q.intervals.find(iv => iv === 10 || iv === 11);
      const hasSeventh = seventh === undefined || inputSet.has(mod12(root + seventh));

      let rank;
      if (missing.length === 0 && extra.length === 0) {
        rank = 1.0;                                   // exact
      } else if (missing.length === 0 && extra.length > 0) {
        rank = Math.max(0.3, 0.75 - extra.length * 0.15); // chord + color notes
      } else if (extra.length === 0 && hasThird && hasSeventh) {
        // subset with the guide tones present (shell voicing / arpeggio so far)
        const coverage = (chordPcs.length - missing.length) / chordPcs.length;
        rank = 0.5 + coverage * 0.35;
      } else {
        continue; // wrong guide tones or notes that contradict — not a candidate
      }

      // The bass note breaks ties: C–E–G–A is C6 with C in the bass, Am7 with A.
      let bass = null, inversion = null;
      if (bassPc !== null) {
        const b = mod12(bassPc);
        if (b === root) {
          rank += 0.15; // root position — the natural reading
        } else if (chordSet.has(b)) {
          bass = b;
          const iv = mod12(b - root);
          const fifth = q.intervals.includes(7) ? 7 : q.intervals.find(n => n === 6 || n === 8);
          inversion = iv === third ? '1st inversion'
                    : iv === fifth ? '2nd inversion'
                    : iv === seventh || (iv === 9 && qName === 'dim7') ? '3rd inversion' : 'inversion';
          rank += 0.05;
        } else {
          bass = b; // non-chord bass — slash chord
          rank -= 0.05;
        }
      }
      // Occam: simpler qualities win ties (a triad over an add11 reading)
      rank -= q.intervals.length * 0.01;

      const chord = { root, quality: qName };
      if (bass !== null) chord.bass = bass;
      // A slash bass is part of the proposed symbol, even when it is
      // outside the upper chord. Only report unexplained notes as extra.
      const unaccounted = extra.filter(p => p !== bass);
      const exact = !missing.length && !unaccounted.length;
      results.push({ chord, rank: Math.round(rank * 100), exact, inversion, missing, extra: unaccounted });
    }
  }
  results.sort((a, b) => Number(b.exact) - Number(a.exact) || b.rank - a.rank);
  // Dedupe identical chord identities, keep best
  const seen = new Set();
  return results.filter(r => {
    const k = r.chord.root + ':' + r.chord.quality + ':' + (r.chord.bass ?? '');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 6);
}

/* ----- Template relations -----
   How saved templates connect to each other:
     variant — same family shape, different colors (Dm7–G7–C vs Dm–G–C)
     opens   — this template is the opening of a longer one
     extends — this template begins with a shorter one */
function templateRelations(templates) {
  const info = templates.map(t => ({
    id: t.id,
    toks: toDegreeTokens(t.cChords || [], 0).map(tokKey),
    exact: t.signature,
    mode: t.mode,
    label: (t.romanTemplate || []).join('–'),
  }));
  const rel = {};
  const get = (id) => rel[id] || (rel[id] = { variants: [], opens: [], extendsFrom: [] });
  for (let i = 0; i < info.length; i++) {
    for (let j = 0; j < info.length; j++) {
      if (i === j) continue;
      const a = info[i], b = info[j];
      if (a.mode !== b.mode) continue;
      const famA = a.toks.join(' '), famB = b.toks.join(' ');
      if (famA === famB && a.exact !== b.exact && i < j) {
        get(a.id).variants.push({ id: b.id, label: b.label });
        get(b.id).variants.push({ id: a.id, label: a.label });
      } else if (a.toks.length < b.toks.length &&
                 b.toks.slice(0, a.toks.length).join(' ') === famA) {
        get(a.id).opens.push({ id: b.id, label: b.label });
        get(b.id).extendsFrom.push({ id: a.id, label: a.label });
      }
    }
  }
  return rel;
}

// Songs that share a shape at the family layer (connects Dm7–G7–Cmaj7
// to Dm–G–C even though their exact signatures differ)
function relatedSongs(songs) {
  const byFam = {};
  for (const s of songs) {
    if (!s.chords || s.originalKey === undefined) continue;
    const fam = s.mode + '|' + signatureFamily(s.chords, s.originalKey);
    (byFam[fam] = byFam[fam] || []).push({ id: s.id, title: s.title });
  }
  const rel = {};
  for (const group of Object.values(byFam)) {
    if (group.length < 2) continue;
    for (const s of group) {
      rel[s.id] = group.filter(o => o.id !== s.id);
    }
  }
  return rel;
}




export { suggestionSource, buildCorpus, progressionNovelty, transitionSurprise, noveltyLabel, cVersionDisplay, chordKey, corpusSuggest, detectTonicizations, hasTimingInfo, identifyChord, progressionSignature, relatedSongs, romanTemplate, romanTemplateDisplay, signatureFamily, signatureRoot, templateRelations, toDegreeTokens, toRelativeDurations, tokKey, transposeToC, uniqueSections };
