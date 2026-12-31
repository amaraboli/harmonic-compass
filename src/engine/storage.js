import { MODAL_SCALES, QUALITIES, hasVoicing, noteAt, parseChord } from './theory.js';
import { progressionSignature, romanTemplate, toRelativeDurations, transposeToC } from './knowledge.js';
import { FIXTURES, FIXTURE_VERSION, expandFixture } from './fixtures.js';

/* ----- Provenance -----
   Every song records where it came from. This is not bookkeeping for its
   own sake — three features depend on the distinction being real:

     · The corpus says things like "this move appears in 3 of your songs."
       If built-in reference songs were counted as yours, that sentence
       would be false, and novelty ("surprise against your own library")
       would silently start measuring the pop canon instead of you.
     · Export can offer just your own work, so the file you carry between
       machines isn't padded with songs the app already ships.
     · Handing the app to someone else needs no curation step: they get the
       built-ins and none of your writing, because the two are separable
       rather than tangled in one undifferentiated list.

   Songs saved before this field existed are migrated on first load. */
const ORIGIN_USER = 'user';
const ORIGIN_BUILTIN = 'builtin';

const SEED_VERSION_KEY = 'seed-version';   // stored via window.storage
const LEGACY_SEED_FLAG = 'hc:seeded-fixtures'; // the old one-shot localStorage flag

const HAS_STORAGE = typeof window !== 'undefined' && window.storage;

async function libSave(key, value) {
  if (!HAS_STORAGE) {
    // fallback to in-memory only
    console.warn('window.storage unavailable — changes will not persist');
    return null;
  }
  try {
    return await window.storage.set(key, JSON.stringify(value));
  } catch (e) {
    console.error('save failed', key, e);
    return null;
  }
}

async function libGet(key) {
  if (!HAS_STORAGE) return null;
  try {
    const result = await window.storage.get(key);
    return result ? JSON.parse(result.value) : null;
  } catch (e) {
    return null; // key doesn't exist
  }
}

async function libDelete(key) {
  if (!HAS_STORAGE) return null;
  try {
    return await window.storage.delete(key);
  } catch (e) {
    return null;
  }
}

async function libList(prefix) {
  if (!HAS_STORAGE) return [];
  try {
    const result = await window.storage.list(prefix);
    return result?.keys || [];
  } catch (e) {
    return [];
  }
}

// Load all songs and templates
async function loadLibrary() {
  const [songKeys, templateKeys] = await Promise.all([
    libList('song:'),
    libList('template:'),
  ]);
  const songs = await Promise.all(songKeys.map(k => libGet(k)));
  const templates = await Promise.all(templateKeys.map(k => libGet(k)));
  return {
    songs: songs.filter(Boolean).sort((a,b) => (b.createdAt||0) - (a.createdAt||0)),
    templates: templates.filter(Boolean).sort((a,b) => (b.songCount||1) - (a.songCount||1)),
  };
}

function makeId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// Save a song. Also auto-extracts/updates the matching template.
async function saveSong({ title, artist, originalKey, mode, chords, label, notes, timeSignature, defaultBeats, sections, origin, verified }) {
  const id = makeId();
  const signature = progressionSignature(chords, originalKey);
  const song = {
    id,
    type: 'song',
    origin: origin === ORIGIN_BUILTIN ? ORIGIN_BUILTIN : ORIGIN_USER,
    verified: verified === true,
    title: title || 'Untitled',
    artist: artist || '',
    label: label || '',
    notes: notes || '',
    originalKey,
    originalKeyName: noteAt(originalKey, false),
    mode,
    chords, // chords retain their per-chord `beats` field
    sections: sections || [], // song structure: [{id, name, at}] — `at` is a gap index
    timeSignature: timeSignature || null,
    defaultBeats: defaultBeats !== undefined ? defaultBeats : null,
    signature,
    romanTemplate: romanTemplate(chords, originalKey, mode),
    cChords: transposeToC(chords, originalKey),
    relativeDurations: toRelativeDurations(chords, defaultBeats).map(c => c.duration),
    createdAt: Date.now(),
  };
  await libSave('song:' + id, song);
  // Extract templates PER SECTION, not per whole song. A song's real reusable
  // harmonic units are its sections (the riff, the chorus, the bridge) — not
  // the entire arrangement, which never matches another song chord-for-chord.
  // Each distinct section progression becomes/updates one small template, so
  // Althea's "ii–I–V–I" riff can be recognized inside any other song that uses
  // it. Duplicate cells within one song (four verses on the same riff) link
  // the song to that template exactly once.
  await extractSectionTemplates({
    chords, sections: song.sections, originalKey, mode,
    songId: id, songTitle: song.title, defaultBeats,
  });
  return song;
}

/* Slice a song into its section cells and upsert one template per DISTINCT
   cell. Falls back to a single whole-progression template when a song has no
   section markers (keeps old behavior for un-structured saves). */
async function extractSectionTemplates({ chords, sections, originalKey, mode, songId, songTitle, defaultBeats }) {
  const secs = (sections || []).filter(s => Number.isInteger(s.at)).sort((a, b) => a.at - b.at);
  if (secs.length === 0) {
    await upsertTemplate({ chords, originalKey, mode, songId, songTitle, defaultBeats });
    return;
  }
  const seen = new Set(); // dedupe identical cells within this one song
  for (let i = 0; i < secs.length; i++) {
    const start = secs[i].at;
    const end = i + 1 < secs.length ? secs[i + 1].at : chords.length;
    const cell = chords.slice(start, end);
    if (cell.length === 0) continue;
    const sig = progressionSignature(cell, originalKey) + '|' + mode;
    if (seen.has(sig)) continue;
    seen.add(sig);
    await upsertTemplate({
      chords: cell, originalKey, mode, songId, songTitle, defaultBeats,
      sectionName: secs[i].name,
    });
  }
}

// Find or create a template for a given progression signature (now includes relative duration pattern)
async function upsertTemplate({ chords, originalKey, mode, songId, songTitle, defaultBeats, sectionName, name, notes }) {
  const signature = progressionSignature(chords, originalKey);
  const relDurs = toRelativeDurations(chords, defaultBeats).map(c => c.duration);
  // Templates match by chord signature only — not by duration. So a template can have
  // multiple "rhythm variants" attached. For now we pick the most common rhythm.
  const existingKeys = await libList('template:');
  for (const k of existingKeys) {
    const t = await libGet(k);
    if (t && t.signature === signature && t.mode === mode) {
      const sourceSongs = t.sourceSongs || [];
      if (songId && !sourceSongs.find(s => s.songId === songId)) {
        sourceSongs.push({ songId, songTitle, relativeDurations: relDurs, sectionName });
      }
      const updated = {
        ...t,
        sourceSongs,
        songCount: sourceSongs.length,
        updatedAt: Date.now(),
      };
      await libSave(k, updated);
      return updated;
    }
  }
  const id = makeId();
  const template = {
    id,
    type: 'template',
    name, notes,
    signature,
    mode,
    cChords: transposeToC(chords, originalKey),
    romanTemplate: romanTemplate(chords, originalKey, mode),
    relativeDurations: relDurs,
    sourceSongs: songId ? [{ songId, songTitle, relativeDurations: relDurs, sectionName }] : [],
    songCount: songId ? 1 : 0,
    createdAt: Date.now(),
  };
  await libSave('template:' + id, template);
  return template;
}

async function saveTemplateOnly({ chords, originalKey, mode, defaultBeats }) {
  return upsertTemplate({ chords, originalKey, mode, defaultBeats });
}

// Remove a song's references from all templates (used before re-linking
// on update, and on delete — no more dangling sources)
async function detachSongFromTemplates(songId) {
  const keys = await libList('template:');
  for (const k of keys) {
    const t = await libGet(k);
    if (t && (t.sourceSongs || []).some(s => s.songId === songId)) {
      const sourceSongs = t.sourceSongs.filter(s => s.songId !== songId);
      await libSave(k, { ...t, sourceSongs, songCount: sourceSongs.length, updatedAt: Date.now() });
    }
  }
}

// Update a saved song in place. If the chords or key changed, all derived
// understanding (signature, roman template, C-version, template links)
// is recomputed — nothing goes stale.
async function updateSong(id, patch) {
  const existing = await libGet('song:' + id);
  if (!existing) return null;
  const merged = { ...existing, ...patch, id, type: 'song', updatedAt: Date.now() };
  const harmonicChange = patch.chords !== undefined ||
    patch.originalKey !== undefined || patch.mode !== undefined ||
    patch.defaultBeats !== undefined;
  if (harmonicChange) {
    merged.signature = progressionSignature(merged.chords, merged.originalKey);
    merged.romanTemplate = romanTemplate(merged.chords, merged.originalKey, merged.mode);
    merged.cChords = transposeToC(merged.chords, merged.originalKey);
    merged.relativeDurations = toRelativeDurations(merged.chords, merged.defaultBeats).map(c => c.duration);
    merged.originalKeyName = noteAt(merged.originalKey, false);
    await detachSongFromTemplates(id);
    await libSave('song:' + id, merged);
    await extractSectionTemplates({
      chords: merged.chords, sections: merged.sections,
      originalKey: merged.originalKey, mode: merged.mode,
      songId: id, songTitle: merged.title, defaultBeats: merged.defaultBeats,
    });
  } else {
    await libSave('song:' + id, merged);
    if (patch.title !== undefined) {
      // keep template evidence labels in sync with renames
      const keys = await libList('template:');
      for (const k of keys) {
        const t = await libGet(k);
        if (t && (t.sourceSongs || []).some(s => s.songId === id)) {
          const sourceSongs = t.sourceSongs.map(s => s.songId === id ? { ...s, songTitle: merged.title } : s);
          await libSave(k, { ...t, sourceSongs });
        }
      }
    }
  }
  return merged;
}

// Update template metadata (name, notes) in place
async function updateTemplate(id, patch) {
  const existing = await libGet('template:' + id);
  if (!existing) return null;
  const merged = { ...existing, ...patch, id, type: 'template', updatedAt: Date.now() };
  await libSave('template:' + id, merged);
  return merged;
}

async function deleteSong(id) {
  await detachSongFromTemplates(id);
  return libDelete('song:' + id);
}

async function deleteTemplate(id) {
  return libDelete('template:' + id);
}

/* ----- Export / import -----

   The library is the point of this app: an engine can be rebuilt from
   source, but a corpus of songs you entered by hand cannot. Everything
   below treats the export file as the durable artifact and the browser as
   the disposable cache — which is the correct way round, and the opposite
   of how localStorage alone behaves.

   The file carries a format tag and a version so a reader can tell what it
   is holding and refuse gracefully rather than half-importing something
   unrecognisable. Files written before this envelope existed were bare
   {songs, templates} objects; those are still accepted. */

const EXPORT_FORMAT = 'harmonic-compass-library';
const EXPORT_VERSION = 1;

/* `scope` — 'user' writes only songs you entered, which is what you want
   when moving your own work between machines (the built-ins are already
   in the app, and shipping them back in would duplicate them). 'all'
   writes everything, for a genuine full backup. */
function buildExport(lib, scope = 'user') {
  const keep = scope === 'all'
    ? () => true
    : (s) => (s.origin || ORIGIN_USER) !== ORIGIN_BUILTIN;
  const songs = lib.songs.filter(keep);
  const songIds = new Set(songs.map(s => s.id));
  /* Templates are derived from songs, so carrying one whose every source
     song was filtered out would import as an orphan citing songs that
     aren't in the file. Keep only templates with surviving evidence, or
     templates saved directly with no source song at all. */
  const templates = lib.templates.filter(t => {
    const sources = t.sourceSongs || [];
    return sources.length === 0 || sources.some(s => songIds.has(s.songId));
  });
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    scope,
    songCount: songs.length,
    templateCount: templates.length,
    songs,
    templates,
  };
}

async function exportLibrary(scope = 'user') {
  const lib = await loadLibrary();
  const payload = buildExport(lib, scope);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `harmonic-compass-${scope}-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
  return payload;
}

/* Parse and validate a library file without touching storage, so a bad
   file is rejected before anything is written rather than halfway through.
   Returns { ok, songs, templates, error }. */
function parseLibraryFile(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Not valid JSON — is this a Harmonic Compass export?' };
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: 'File does not contain a library object.' };
  }
  // Files written before the envelope existed have no format tag; accept
  // them as long as they carry something recognisable.
  if (data.format && data.format !== EXPORT_FORMAT) {
    return { ok: false, error: `Unrecognised format "${data.format}".` };
  }
  if (data.version && data.version > EXPORT_VERSION) {
    return { ok: false, error: `File is version ${data.version}; this app reads up to ${EXPORT_VERSION}. Update the app first.` };
  }
  if (!Array.isArray(data.songs) && !Array.isArray(data.templates)) {
    return { ok: false, error: 'No songs or templates found in this file.' };
  }
  if ((data.songs != null && !Array.isArray(data.songs)) ||
      (data.templates != null && !Array.isArray(data.templates))) {
    return { ok: false, error: 'Songs and templates must be lists.' };
  }
  const pitch = p => Number.isInteger(p) && p >= 0 && p < 12;
  const validChord = c => c && pitch(c.root) && (c.bass == null || pitch(c.bass)) &&
    typeof c.quality === 'string' && Object.hasOwn(QUALITIES, c.quality) &&
    (c.voicing == null || hasVoicing(c));
  const validMode = mode => mode == null || (typeof mode === 'string' && Object.hasOwn(MODAL_SCALES, mode));
  const songs = (data.songs || []).filter(s => s && typeof s.title === 'string' && validMode(s.mode) &&
    (s.artist == null || typeof s.artist === 'string') && pitch(s.originalKey) &&
    Array.isArray(s.chords) && s.chords.every(validChord) &&
    (s.sections == null || (Array.isArray(s.sections) && s.sections.every(sec => sec && Number.isInteger(sec.at)))));
  const templates = (data.templates || []).filter(t => t &&
    Array.isArray(t.cChords) && t.cChords.length > 0 && t.cChords.every(validChord) &&
    validMode(t.mode) &&
    (t.relativeDurations == null || (Array.isArray(t.relativeDurations) &&
      t.relativeDurations.length === t.cChords.length &&
      t.relativeDurations.every(d => d == null || (Number.isFinite(d) && d > 0)))));
  return {
    ok: true, songs, templates,
    malformed: (data.songs || []).length - songs.length + (data.templates || []).length - templates.length,
  };
}

/* Import merges rather than overwrites. The previous implementation wrote
   every incoming record straight onto its own id, which silently destroyed
   any local song that happened to share one — the worst possible outcome
   for the one file you'd reach for after losing data. Now a song that is
   already here (same title, artist, chord signature and played voicings) is skipped, and
   anything genuinely new is given a fresh id so it cannot collide.

   Returns a report so the UI can say what actually happened instead of
   claiming success unconditionally. */
async function importLibrary(file) {
  const text = typeof file === 'string' ? file : await file.text();
  const parsed = parseLibraryFile(text);
  if (!parsed.ok) return { ok: false, error: parsed.error, added: 0, skipped: 0 };

  const existing = await loadLibrary();
  // Restore shapes before songs so section extraction links the new local
  // song IDs to them. Never copy an exported id, source list or cached analysis.
  const templateKey = t => (t.mode ?? 'major') + '|' + progressionSignature(t.cChords, 0);
  const knownTemplates = new Set(existing.templates.map(templateKey));
  let templatesAdded = 0, templatesSkipped = 0;
  for (const t of parsed.templates) {
    const key = templateKey(t);
    if (knownTemplates.has(key)) { templatesSkipped++; continue; }
    const chords = t.cChords.map((c, i) => ({ ...c, beats: t.relativeDurations?.[i] ?? 1 }));
    const saved = await upsertTemplate({
      chords, originalKey: 0, mode: t.mode ?? 'major', defaultBeats: 1,
      name: typeof t.name === 'string' ? t.name : '',
      notes: typeof t.notes === 'string' ? t.notes : '',
    });
    if (!await libGet('template:' + saved.id)) throw new Error('Could not store a template. Check browser storage.');
    knownTemplates.add(key);
    templatesAdded++;
  }

  const songKey = s => JSON.stringify([(s.title || 'Untitled').toLowerCase(), (s.artist || '').toLowerCase(),
    progressionSignature(s.chords, s.originalKey), s.chords.map(c => c.voicing ?? null)]);
  const seen = new Set(existing.songs.map(songKey));

  let added = 0, skipped = 0;
  for (const s of parsed.songs) {
    const stamp = songKey(s);
    if (seen.has(stamp)) { skipped++; continue; }
    seen.add(stamp);
    /* Re-save through the real pipeline so every derived field (roman
       numerals, C-transposition, per-section templates) is recomputed by
       the current engine. An old export made by an earlier version then
       arrives fully up to date instead of carrying stale analysis. */
    const saved = await saveSong({
      title: s.title, artist: s.artist, originalKey: s.originalKey,
      mode: s.mode ?? 'major', chords: s.chords, label: s.label, notes: s.notes,
      timeSignature: s.timeSignature, defaultBeats: s.defaultBeats,
      sections: s.sections, origin: s.origin, verified: s.verified,
    });
    if (!await libGet('song:' + saved.id)) throw new Error('Could not store a song. Check browser storage.');
    added++;
  }
  return { ok: true, added, skipped, templatesAdded, templatesSkipped, malformed: parsed.malformed };
}

/* Seed the built-in reference songs into the library. Runs each fixture
   through the real saveSong pipeline so key detection, roman numerals and
   per-section template extraction all happen exactly as they would for a
   hand-entered song — the fixtures get no special treatment. Skips any
   fixture whose title+artist already exists, so it's safe to call twice
   and safe to call after the corpus has grown.
   Returns the number of songs actually added. */
async function seedFixtures() {
  const existing = await loadLibrary();
  const have = new Set(existing.songs.map(s => ((s.title || '') + '|' + (s.artist || '')).toLowerCase()));
  let added = 0;
  for (const fx of FIXTURES) {
    const stamp = (fx.title + '|' + fx.artist).toLowerCase();
    if (have.has(stamp)) continue;
    const originalKey = parseChord(fx.key).root;
    const { chords, sections } = expandFixture(fx, parseChord);
    await saveSong({
      title: fx.title, artist: fx.artist, originalKey, mode: fx.mode,
      chords, label: fx.label, notes: fx.notes,
      timeSignature: fx.timeSignature, defaultBeats: fx.defaultBeats, sections,
      origin: ORIGIN_BUILTIN, verified: fx.verified,
    });
    added++;
  }
  await libSave(SEED_VERSION_KEY, FIXTURE_VERSION);
  return added;
}

/* Backfill provenance onto songs saved before `origin` existed.

   A song is built-in if its title+artist matches a fixture; everything
   else is the user's own. This matters more than it looks: get it wrong in
   the permissive direction and the app starts counting songs it shipped
   with as the user's own writing, which is precisely the false claim the
   origin field exists to prevent. Runs once and is idempotent. */
async function migrateOrigins() {
  const keys = await libList('song:');
  const fixtureStamps = new Set(FIXTURES.map(f => (f.title + '|' + f.artist).toLowerCase()));
  let migrated = 0;
  for (const k of keys) {
    const s = await libGet(k);
    if (!s || s.origin) continue;
    const stamp = ((s.title || '') + '|' + (s.artist || '')).toLowerCase();
    const origin = fixtureStamps.has(stamp) ? ORIGIN_BUILTIN : ORIGIN_USER;
    await libSave(k, { ...s, origin });
    migrated++;
  }
  return migrated;
}

/* Called once on startup. Brings any library — brand new, or one seeded
   under the old one-shot flag — up to the current fixture corpus without
   ever duplicating or overwriting what's already there.

   The old behavior stored a single `hc:seeded-fixtures` flag and never
   looked at fixtures again, so a library created at version 1 could never
   receive a song added at version 2. Comparing versions instead means the
   corpus can keep growing and existing installs keep up. */
async function syncBuiltInLibrary() {
  const migrated = await migrateOrigins();
  const storedVersion = await libGet(SEED_VERSION_KEY);
  const legacySeeded = typeof localStorage !== 'undefined' && localStorage.getItem(LEGACY_SEED_FLAG);
  // A library seeded under the old flag is treated as version 1.
  const at = storedVersion !== null && storedVersion !== undefined
    ? storedVersion
    : (legacySeeded ? 1 : 0);
  if (at >= FIXTURE_VERSION) return { added: 0, migrated, from: at, to: FIXTURE_VERSION };
  const added = await seedFixtures();
  return { added, migrated, from: at, to: FIXTURE_VERSION };
}

export { HAS_STORAGE, ORIGIN_BUILTIN, ORIGIN_USER, EXPORT_FORMAT, EXPORT_VERSION, buildExport, deleteSong, deleteTemplate, detachSongFromTemplates, exportLibrary, extractSectionTemplates, importLibrary, libDelete, libGet, libList, libSave, loadLibrary, makeId, migrateOrigins, parseLibraryFile, saveSong, saveTemplateOnly, seedFixtures, syncBuiltInLibrary, updateSong, updateTemplate, upsertTemplate };
