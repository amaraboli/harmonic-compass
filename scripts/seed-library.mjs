/* Seed the library from a simple JSON song list, using the REAL engine
   logic (parseChord, saveSong, upsertTemplate) — not hand-computed roman
   numerals. Run standalone in Node: no browser needed. It installs an
   in-memory fake window.storage so saveSong()/upsertTemplate() behave
   exactly like they do in the app, then dumps the result as a JSON file
   in the same {songs, templates} shape the app's own Export produces.

   That output file is dropped in front of you for review, then you hit
   "import" in the Library panel (top-right, next to export) and pick it —
   same import path that already existed for moving a library between
   machines. Nothing new is added to the app itself.

   Usage:
     node scripts/seed-library.mjs songs-input.json out-library.json
*/
import { readFileSync, writeFileSync } from 'fs';

// ---- 1. Fake in-memory window.storage, BEFORE importing storage.js ----
const mem = new Map();
global.window = {
  storage: {
    async get(key) {
      if (!mem.has(key)) throw new Error('not found');
      return { key, value: mem.get(key) };
    },
    async set(key, value) { mem.set(key, value); return { key, value }; },
    async delete(key) { mem.delete(key); return { key, deleted: true }; },
    async list(prefix = '') {
      const keys = [...mem.keys()].filter(k => k.startsWith(prefix));
      return { keys, prefix };
    },
  },
};

const { saveSong, loadLibrary } = await import('../src/engine/storage.js');
const { parseChord } = await import('../src/engine/theory.js');

const KEY_PC = { C:0, 'C#':1, Db:1, D:2, 'D#':3, Eb:3, E:4, F:5, 'F#':6, Gb:6, G:7, 'G#':8, Ab:8, A:9, 'A#':10, Bb:10, B:11 };

function parseKey(keyStr) {
  // "G", "Bb", "F#" — tonic letter, mode assumed major unless song specifies mode
  const pcVal = KEY_PC[keyStr];
  if (pcVal === undefined) throw new Error(`Unrecognized key: ${keyStr}`);
  return pcVal;
}

const [, , inputPath, outputPath] = process.argv;
if (!inputPath || !outputPath) {
  console.error('Usage: node scripts/seed-library.mjs <input.json> <output.json>');
  process.exit(1);
}

const songsInput = JSON.parse(readFileSync(inputPath, 'utf8'));

for (const s of songsInput) {
  const originalKey = parseKey(s.key);
  const mode = s.mode || 'major';
  const chords = s.chords.map(str => {
    const parsed = parseChord(str);
    if (!parsed) throw new Error(`Could not parse chord "${str}" in "${s.title}"`);
    return { root: parsed.root, quality: parsed.quality, ...(parsed.bass !== undefined && { bass: parsed.bass }) };
  });

  await saveSong({
    title: s.title,
    artist: s.artist || '',
    originalKey,
    mode,
    chords,
    label: s.label || '',
    notes: s.notes || '',
    timeSignature: s.timeSignature || null,
    defaultBeats: s.defaultBeats ?? 4,
    sections: s.sections || [],
  });
  console.log(`saved: ${s.title}${s.artist ? ' — ' + s.artist : ''}`);
}

const lib = await loadLibrary();
writeFileSync(outputPath, JSON.stringify(lib, null, 2));
console.log(`\nWrote ${lib.songs.length} songs, ${lib.templates.length} templates -> ${outputPath}`);
