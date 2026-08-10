import { noteAt, parseChord } from './theory.js';
import { progressionSignature, romanTemplate, toRelativeDurations, transposeToC } from './knowledge.js';
import { FIXTURES, expandFixture } from './fixtures.js';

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
async function saveSong({ title, artist, originalKey, mode, chords, label, notes, timeSignature, defaultBeats, sections }) {
  const id = makeId();
  const signature = progressionSignature(chords, originalKey);
  const song = {
    id,
    type: 'song',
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
async function upsertTemplate({ chords, originalKey, mode, songId, songTitle, defaultBeats, sectionName }) {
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

// Export entire library to JSON
async function exportLibrary() {
  const lib = await loadLibrary();
  const blob = new Blob([JSON.stringify(lib, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `harmonic-compass-library-${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function importLibrary(file) {
  const text = await file.text();
  const data = JSON.parse(text);
  if (data.songs) {
    for (const s of data.songs) {
      if (s.id) await libSave('song:' + s.id, s);
    }
  }
  if (data.templates) {
    for (const t of data.templates) {
      if (t.id) await libSave('template:' + t.id, t);
    }
  }
}

/* Seed the built-in reference songs into the library. Runs each fixture
   through the real saveSong pipeline so key detection, roman numerals and
   per-section template extraction all happen exactly as they would for a
   hand-entered song — the fixtures get no special treatment. Skips any
   fixture whose title+artist already exists, so it's safe to call twice.
   Returns the number of songs actually added. */
async function seedFixtures() {
  const existing = await loadLibrary();
  const have = new Set(existing.songs.map(s => (s.title + '|' + s.artist).toLowerCase()));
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
    });
    added++;
  }
  return added;
}

export { HAS_STORAGE, deleteSong, deleteTemplate, detachSongFromTemplates, exportLibrary, extractSectionTemplates, importLibrary, libDelete, libGet, libList, libSave, loadLibrary, makeId, saveSong, saveTemplateOnly, seedFixtures, updateSong, updateTemplate, upsertTemplate };
