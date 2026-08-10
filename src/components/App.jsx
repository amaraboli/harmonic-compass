import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import * as Tone from 'tone';
import { QUALITIES, analyzeKeyAmbiguity, analyzeSections, sectionsModulate, chordDisplayName, chordNoteNames, chordRoles, effectiveBeats, keyJourney, mod12, parseChord, romanNumeral, suggestNextChords } from '../engine/theory.js';
import { chordToToneNotes, piano, playChord, playProgression, stopPlayback } from '../engine/audio.js';
import { exportMIDI, noteNameToMidi } from '../engine/midi.js';
import { buildCorpus, corpusSuggest, detectTonicizations, progressionNovelty, romanTemplate, uniqueSections } from '../engine/knowledge.js';
import { neoRiemannianMoves, findTransform } from '../engine/neoriemannian.js';
import { modalInterchangePalette, paletteByMode } from '../engine/modes.js';
import { TensionCurve } from './TensionCurve.jsx';
import { Tonnetz } from './Tonnetz.jsx';
import { chordScaleSuggestions } from '../engine/scales.js';
import { SCALE_LIBRARY, spellScale } from '../engine/library.js';
import { MiniKeyboard, fitMidi, KB_LOW } from './RefKeyboard.jsx';
import { libGet, libSave, loadLibrary, seedFixtures } from '../engine/storage.js';
import { Piano } from './Piano.jsx';
import { VoiceLeading } from './VoiceLeading.jsx';
import { CircleOfFifths } from './CircleOfFifths.jsx';
import { ChordBuilder } from './ChordBuilder.jsx';
import { InsertGap } from './InsertGap.jsx';
import { TempoBar } from './TempoBar.jsx';
import { SaveModal } from './SaveModal.jsx';
import { LibraryPanel } from './LibraryPanel.jsx';
import { ReferencePanel } from './ReferencePanel.jsx';

/* ============================================================
   MAIN APP
   ============================================================ */

function App() {
  const [progression, setProgression] = useState([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [bpm, setBpm] = useState(80);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(false);
  const [metronome, setMetronome] = useState(false);
  const [playheadIdx, setPlayheadIdx] = useState(null);
  const [playProgress, setPlayProgress] = useState(0); // 0–100
  const rafRef = useRef(null);
  const totalDurRef = useRef(0);

  // Theme — persisted preference
  const [theme, setTheme] = useState('light');
  useEffect(() => {
    libGet('pref:theme').then(t => { if (t === 'dark' || t === 'light') setTheme(t); });
  }, []);
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);
  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    libSave('pref:theme', next);
  };

  // Undo/redo — snapshots of {progression, timeSignature, defaultBeats}
  const historyRef = useRef({ stack: [], idx: -1 });
  const restoringRef = useRef(false);

  // Library state
  const [library, setLibrary] = useState({ songs: [], templates: [] });
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [loadedFrom, setLoadedFrom] = useState(null); // {type, title} when loaded from library

  const [deepOpen, setDeepOpen] = useState(false);
  /* The sidebar is a drawer with panels, not a single reference pane —
     null means closed. Built to take more panels over time without
     touching this wiring again. */
  const [sidebarPanel, setSidebarPanel] = useState(null); // null | 'reference' | 'library'
  const openPanel = (name) => setSidebarPanel(cur => cur === name ? null : name);

  // Tempo state
  const [timeSignature, setTimeSignature] = useState(null);
  const [defaultBeats, setDefaultBeats] = useState(null);
  const [durationPopoverIdx, setDurationPopoverIdx] = useState(null);

  // Drag-to-reorder state
  const [dragIdx, setDragIdx] = useState(null);
  const [dropTargetIdx, setDropTargetIdx] = useState(null); // index where the dragged item will land
  // Insert-at-position state
  const [insertAtIdx, setInsertAtIdx] = useState(null); // gap index where + was clicked
  const [insertText, setInsertText] = useState('');

  /* Song structure — section markers.
     Sections are POSITIONED OBJECTS, not tags on chords: each marker is
     {id, name, at} where `at` is a gap index (0 = before the first chord,
     N = after the last). Clicking "verse" drops a marker; drag it anywhere.

     Deliberately kept in a separate array from `progression` — the theory
     engine only ever sees pure chords, so key detection, playback, MIDI
     export, and the corpus all stay untouched by structure. Form is
     bookkeeping; harmony is the engine. They don't get to contaminate
     each other. */
  const SECTION_PRESETS = ['intro','verse','pre-chorus','chorus','bridge','solo','outro'];
  const [sections, setSections] = useState([]);
  const [sectionPickerOpen, setSectionPickerOpen] = useState(false);
  const [dragSectionId, setDragSectionId] = useState(null);
  const sectionSeq = useRef(0);

  const addSectionMarker = (name) => {
    // Drops at the end — so you click "verse", then type the verse chords
    // and they land underneath it. Drag afterwards to reposition.
    const marker = { id: ++sectionSeq.current, name, at: progression.length };
    setSections([...sections, marker]);
    markEdited();
  };
  const moveSectionMarker = (id, gapIdx) => {
    setSections(sections.map(s => s.id === id ? { ...s, at: gapIdx } : s));
    markEdited();
  };
  const removeSectionMarker = (id) => {
    setSections(sections.filter(s => s.id !== id));
    markEdited();
  };
  /* Keep markers anchored as chords are added/removed around them.
     Convention: a marker sitting exactly AT the insertion gap stays put,
     so chords inserted there land *after* it — i.e. inside that section. */
  const shiftSections = (list, gapIdx, delta) =>
    list.map(s => s.at > gapIdx ? { ...s, at: Math.max(0, s.at + delta) } : s);

  const refreshLibrary = useCallback(async () => {
    const lib = await loadLibrary();
    setLibrary(lib);
  }, []);

  useEffect(() => {
    // A fresh install has an empty library. Rather than make you find and
    // click "samples" yourself, seed the built-in reference songs the first
    // time we ever see a truly empty library (no songs, no templates —
    // someone who's deleted everything on purpose won't get re-seeded,
    // since by then they'll have at least a template lying around... but to
    // be safe this only ever fires once per browser via the flag below).
    (async () => {
      const lib = await loadLibrary();
      const seededBefore = localStorage.getItem('hc:seeded-fixtures');
      if (lib.songs.length === 0 && lib.templates.length === 0 && !seededBefore) {
        await seedFixtures();
        localStorage.setItem('hc:seeded-fixtures', '1');
      }
      setLibrary(await loadLibrary());
    })();
  }, []);

  // Snapshot every meaningful state change into history (skip restores)
  useEffect(() => {
    if (restoringRef.current) { restoringRef.current = false; return; }
    const h = historyRef.current;
    const snap = { progression, timeSignature, defaultBeats, sections };
    // Drop any redo branch, then push
    h.stack = h.stack.slice(0, h.idx + 1);
    h.stack.push(snap);
    if (h.stack.length > 100) h.stack.shift();
    h.idx = h.stack.length - 1;
  }, [progression, timeSignature, defaultBeats, sections]);

  const restoreSnapshot = (snap) => {
    restoringRef.current = true;
    setProgression(snap.progression);
    setTimeSignature(snap.timeSignature);
    setDefaultBeats(snap.defaultBeats);
    setSections(snap.sections || []);
    setActiveIdx(i => Math.min(i, Math.max(0, snap.progression.length - 1)));
  };
  const undo = () => {
    const h = historyRef.current;
    if (h.idx <= 0) return;
    h.idx--;
    restoreSnapshot(h.stack[h.idx]);
  };
  const redo = () => {
    const h = historyRef.current;
    if (h.idx >= h.stack.length - 1) return;
    h.idx++;
    restoreSnapshot(h.stack[h.idx]);
  };

  /* Section markers are analysis boundaries, not just labels: they scope
     the loop evidence (a verse repeats to itself, it doesn't wrap around
     into the chorus) and let each section be read on its own terms. */
  const boundaries = useMemo(() => sections.map(s => s.at), [sections]);
  const ambiguity = useMemo(
    () => analyzeKeyAmbiguity(progression, defaultBeats, boundaries),
    [progression, defaultBeats, boundaries]
  );
  const sectionKeys = useMemo(
    () => analyzeSections(progression, sections, defaultBeats),
    [progression, sections, defaultBeats]
  );
  const modulatesBySection = useMemo(() => sectionsModulate(sectionKeys), [sectionKeys]);
  const journey = useMemo(() => keyJourney(progression, defaultBeats), [progression, defaultBeats]);
  const primaryKey = ambiguity.primary;

  /* Which key governs the chord at index i? In a song whose chorus changes
     key, labeling every chord relative to one global tonic is simply wrong —
     so Roman numerals follow the section's own key when the sections disagree. */
  const keyForIdx = (i) => {
    if (!modulatesBySection) return primaryKey;
    const seg = sectionKeys.find(sec => i >= sec.startIdx && i <= sec.endIdx);
    return seg?.key || primaryKey;
  };
  const preferFlat = primaryKey?.flats || false;
  const activeChord = progression[activeIdx];

  /* The borrowing palette for the governing key, derived from every
     parallel mode. Computed here and handed to suggestNextChords rather
     than imported inside the engine, because modes.js already imports
     theory.js and a two-way import would be a circular dependency. */
  const palette = useMemo(() => {
    const k = activeChord ? keyForIdx(activeIdx) : null;
    if (!k) return [];
    return modalInterchangePalette(k.tonic, k.mode, { sevenths: true });
  }, [activeChord, activeIdx, primaryKey, sectionKeys, modulatesBySection]);

  const suggestions = useMemo(() => {
    const k = activeChord ? keyForIdx(activeIdx) : null;
    if (!activeChord || !k) return [];
    return suggestNextChords(activeChord, k.tonic, k.mode, 6, { palette });
  }, [activeChord, activeIdx, primaryKey, sectionKeys, modulatesBySection, palette]);

  /* Chromatic moves — the Neo-Riemannian track. Deliberately key-blind:
     these are ranked by how little the voices move, not by whether they
     belong to the key you're in. */
  const chromaticMoves = useMemo(
    () => (activeChord ? neoRiemannianMoves(activeChord, { max: 6 }) : []),
    [activeChord]
  );

  /* Name the moves already in the progression that have a Neo-Riemannian
     reading — the useful direction: labelling something you found by ear. */
  const namedMoves = useMemo(() => {
    const out = [];
    for (let i = 0; i < progression.length - 1; i++) {
      const tr = findTransform(progression[i], progression[i + 1]);
      if (tr && tr.word && tr.word.length <= 2) out.push({ at: i, tr });
    }
    return out;
  }, [progression]);

  // The knowledge corpus — rebuilt from every song you've saved.
  // This is what makes suggestions come from context, not just code.
  const corpus = useMemo(() => buildCorpus(library.songs), [library.songs]);
  const librarySuggestions = useMemo(() => {
    if (!activeChord || !primaryKey || corpus.songCount === 0) return [];
    return corpusSuggest(progression.slice(0, activeIdx + 1), primaryKey.tonic, corpus, 4);
  }, [progression, activeIdx, activeChord, primaryKey, corpus]);

  /* How expected was this progression, given everything you've saved? */
  const novelty = useMemo(() => {
    if (!primaryKey) return null;
    return progressionNovelty(progression, primaryKey.tonic, corpus);
  }, [progression, primaryKey, corpus]);

  const activeRoles = useMemo(() => activeChord ? chordRoles(activeChord) : [], [activeChord]);

  /* Improv suggestions for the selected chord — computed against the key
     that actually governs it (the section's key when sections modulate),
     with the NEXT chord passed in so secondary dominants read correctly. */
  const activeImprov = useMemo(() => {
    const k = activeChord ? keyForIdx(activeIdx) : null;
    if (!activeChord || !k) return [];
    return chordScaleSuggestions(activeChord, k.tonic, k.mode, progression[activeIdx + 1] || null);
  }, [activeChord, activeIdx, progression, primaryKey, sectionKeys, modulatesBySection]);
  const [openImprov, setOpenImprov] = useState(null); // scaleId currently expanded

  /* The at-a-glance hint under each chord chip: the TOP suggestion's short
     name. Computed per chord with its section's key and its next chord, so
     a secondary dominant's chip says "mixo", not the key's scale. */
  const SCALE_SHORT = {
    ionian: 'major', dorian: 'dorian', phrygian: 'phrygian', lydian: 'lydian',
    mixolydian: 'mixo', aeolian: 'minor', locrian: 'locrian',
    'phrygian-dominant': 'phryg dom', 'lydian-dominant': 'lyd dom', altered: 'altered',
    'dim-wh': 'dim W-H', 'dim-hw': 'dim H-W', 'whole-tone': 'whole tone',
    'min-pent': 'min pent', 'maj-pent': 'maj pent', 'min-blues': 'blues', 'maj-blues': 'maj blues',
    'harm-minor': 'harm min', 'mel-minor': 'mel min', 'bebop-dom': 'bebop', 'bebop-maj': 'bebop',
  };
  const chipScaleHints = useMemo(() => progression.map((ch, i) => {
    const k = keyForIdx(i);
    if (!k) return null;
    const top = chordScaleSuggestions(ch, k.tonic, k.mode, progression[i + 1] || null)[0];
    return top ? { label: SCALE_SHORT[top.scaleId] || top.scaleId, root: top.rootName } : null;
  }), [progression, primaryKey, sectionKeys, modulatesBySection]);

  // Editing a loaded song shouldn't make the app forget where it came from —
  // that's what makes "update in library" possible after you tweak it.
  const markEdited = () => setLoadedFrom(prev => prev ? { ...prev, edited: true } : null);

  const addChord = (ch) => {
    setProgression([...progression, ch]);
    setActiveIdx(progression.length);
    markEdited();
  };
  const addManyChords = (chords) => {
    setProgression([...progression, ...chords]);
    setActiveIdx(progression.length);
    markEdited();
  };
  const removeChord = (i) => {
    const next = progression.filter((_, idx) => idx !== i);
    setProgression(next);
    setSections(shiftSections(sections, i, -1));
    if (activeIdx >= next.length) setActiveIdx(Math.max(0, next.length - 1));
    markEdited();
  };

  // Set or clear beats on a specific chord
  const setChordBeats = (i, beats) => {
    setProgression(progression.map((c, idx) => {
      if (idx !== i) return c;
      if (beats === null || beats === undefined) {
        const { beats: _, ...rest } = c;
        return rest;
      }
      return { ...c, beats };
    }));
  };

  // Insert one or more chords at position `gapIdx` (0 = beginning, N = end where N = chords.length)
  const insertChordsAt = (gapIdx, chords) => {
    const next = [...progression.slice(0, gapIdx), ...chords, ...progression.slice(gapIdx)];
    setProgression(next);
    setSections(shiftSections(sections, gapIdx, chords.length));
    setActiveIdx(gapIdx);
    markEdited();
  };

  // Move chord from `fromIdx` to `toIdx` (toIdx is the gap index, 0..length)
  const moveChord = (fromIdx, toGapIdx) => {
    if (fromIdx === toGapIdx || fromIdx === toGapIdx - 1) return; // no-op
    const moving = progression[fromIdx];
    let next = progression.filter((_, i) => i !== fromIdx);
    // After removal, if the gap was after the moved item, shift left by 1
    let insertAt = toGapIdx;
    if (toGapIdx > fromIdx) insertAt = toGapIdx - 1;
    next = [...next.slice(0, insertAt), moving, ...next.slice(insertAt)];
    setProgression(next);
    setActiveIdx(insertAt);
    markEdited();
  };

  const handleInsertSubmit = () => {
    if (insertAtIdx === null || !insertText.trim()) return;
    // Reuse the parser logic from ChordBuilder
    const tokens = insertText.split(/[\s,|]+/).filter(Boolean);
    const parsed = tokens.map(t => parseChord(t)).filter(Boolean);
    if (parsed.length === 0) return;
    insertChordsAt(insertAtIdx, parsed);
    setInsertAtIdx(null);
    setInsertText('');
  };

  // Tempo bar handler
  const handleTempoChange = ({ timeSignature: ts, defaultBeats: db }) => {
    setTimeSignature(ts);
    setDefaultBeats(db);
    // If clearing all timing, also wipe per-chord beats
    if (ts === null && db === null) {
      setProgression(progression.map(c => {
        const { beats: _, ...rest } = c;
        return rest;
      }));
    }
  };
  const clearProgression = () => {
    if (progression.length === 0) return;
    if (!confirm('Clear the whole progression? This can\'t be undone.')) return;
    setProgression([]);
    setSections([]);
    setActiveIdx(0);
    setLoadedFrom(null);
    setTimeSignature(null);
    setDefaultBeats(null);
  };

  const loadFromLibrary = (item, targetTonic = null, opts = {}) => {
    const shift = (chs, steps) => chs.map(c => {
      const { rootName: _rn, bassName: _bn, ...rest } = c;
      const out = { ...rest, root: mod12(c.root + steps) };
      if (c.bass !== undefined && c.bass !== null) out.bass = mod12(c.bass + steps);
      return out;
    });
    let chords;
    if (item.type === 'song') {
      chords = item.chords;
      if (targetTonic !== null && targetTonic !== item.originalKey) {
        chords = shift(chords, targetTonic - item.originalKey);
      }
      setLoadedFrom({
        type: 'song', id: item.id, title: item.title, artist: item.artist,
        label: item.label, notes: item.notes,
      });
      // Restore song's tempo settings
      setTimeSignature(item.timeSignature || null);
      setDefaultBeats(item.defaultBeats !== undefined ? item.defaultBeats : null);
      /* Restore structure. Songs saved under the old scheme tagged each
         chord with `section` instead of storing markers — migrate those
         forward rather than silently dropping the user's structure. */
      let sectionsToUse;
      if (Array.isArray(item.sections)) {
        sectionsToUse = item.sections;
      } else {
        const migrated = [];
        item.chords.forEach((c, i) => {
          if (c.section && c.section !== item.chords[i - 1]?.section) {
            migrated.push({ id: ++sectionSeq.current, name: c.section, at: i });
          }
        });
        sectionsToUse = migrated;
      }
      // "Load unique only" — collapse repeated sections down to one
      // instance of each distinct progression, so a 200-chord song with
      // five identical solos loads as just its handful of real shapes.
      if (opts.uniqueOnly && sectionsToUse.length > 0) {
        const collapsed = uniqueSections(chords, sectionsToUse);
        chords = collapsed.chords;
        sectionsToUse = collapsed.sections;
      }
      setSections(sectionsToUse);
      sectionSeq.current = sectionsToUse.reduce((m, s) => Math.max(m, s.id || 0), 0);
    } else {
      // Template — stored key-independent (C-version); load into any key.
      chords = item.cChords.map((c, i) => {
        const dur = item.relativeDurations ? item.relativeDurations[i] : null;
        if (dur !== null && dur !== undefined && dur !== 1) {
          return { ...c, beats: dur };
        }
        return c;
      });
      if (targetTonic !== null && targetTonic !== 0) {
        chords = shift(chords, targetTonic);
      }
      setLoadedFrom({ type: 'template', id: item.id, title: (item.name || item.romanTemplate.join(' – ')) });
      setSections([]); // templates are key-independent shapes, not songs — no structure
      const hasRhythm = item.relativeDurations && item.relativeDurations.some(d => d !== 1 && d !== null);
      setTimeSignature(null);
      setDefaultBeats(hasRhythm ? 1 : null);
    }
    setProgression(chords);
    setActiveIdx(0);
  };

  const handleSaved = () => {
    refreshLibrary();
  };

  const stopAll = () => {
    stopPlayback();
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    setPlaying(false);
    setPlayheadIdx(null);
    setPlayProgress(0);
  };

  const playAll = async () => {
    if (playing) { stopAll(); return; }
    if (progression.length === 0) return;
    setPlaying(true);

    const total = await playProgression(progression, bpm, defaultBeats, {
      loop,
      metronome,
      timeSignature,
      onStep: (i) => { setPlayheadIdx(i); setActiveIdx(i); },
      onDone: () => stopAll(),
    });
    totalDurRef.current = total;

    // Progress bar follows the Transport itself — accurate through loops
    const tick = () => {
      const t = totalDurRef.current;
      if (t > 0 && Tone.Transport.state === 'started') {
        const pos = Tone.Transport.seconds % t;
        setPlayProgress(Math.min((pos / t) * 100, 100));
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  };

  // Keyboard shortcuts — space play/stop, arrows navigate, delete removes,
  // cmd/ctrl+z undo, shift+cmd/ctrl+z or ctrl+y redo, esc closes popovers
  useEffect(() => {
    const handler = (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
      if (showSaveModal) {
        if (e.key === 'Escape') setShowSaveModal(false);
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        e.shiftKey ? redo() : undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (e.key === ' ') {
        e.preventDefault();
        playAll();
      } else if (e.key === 'ArrowRight' && progression.length > 0) {
        e.preventDefault();
        const next = Math.min(activeIdx + 1, progression.length - 1);
        setActiveIdx(next);
        playChord(progression[next]);
      } else if (e.key === 'ArrowLeft' && progression.length > 0) {
        e.preventDefault();
        const prev = Math.max(activeIdx - 1, 0);
        setActiveIdx(prev);
        playChord(progression[prev]);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && progression.length > 0) {
        e.preventDefault();
        removeChord(activeIdx);
      } else if (e.key === 'Escape') {
        setDurationPopoverIdx(null);
        setInsertAtIdx(null);
        setSidebarPanel(null);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  const handleExportMIDI = () => {
    if (progression.length === 0) return;
    const name = loadedFrom?.title
      ? loadedFrom.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
      : 'harmonic-compass';
    exportMIDI(progression, bpm, defaultBeats, name);
  };

  const clickChord = (i, e) => {
    setDurationPopoverIdx(null);
    setActiveIdx(i);
    playChord(progression[i]);
  };

  const transpose = (steps) => {
    setProgression(progression.map(c => {
      // Typed spellings ("Eb") no longer describe the new pitch — drop them
      const { rootName: _rn, bassName: _bn, ...rest } = c;
      const out = { ...rest, root: (c.root + steps + 12) % 12 };
      if (c.bass !== undefined && c.bass !== null) {
        out.bass = (c.bass + steps + 12) % 12;
      }
      return out;
    }));
  };

  const loadExample = (ex) => {
    const examples = {
      'whole-tone': [
        {root:2,quality:'min'},{root:9,quality:'min'},
        {root:0,quality:'min'},{root:7,quality:'min'},
        {root:10,quality:'min'},{root:5,quality:'min'},
        {root:8,quality:'min'},{root:3,quality:'min'},
        {root:6,quality:'min'},{root:1,quality:'min'},
        {root:4,quality:'min'},{root:11,quality:'min'},
        {root:2,quality:'min'},{root:9,quality:'min'},
      ],
      'ii-V-I': [
        {root:2,quality:'min7'},{root:7,quality:'7'},{root:0,quality:'maj7'},
      ],
      '50s': [
        {root:0,quality:'maj'},{root:9,quality:'min'},{root:5,quality:'maj'},{root:7,quality:'maj'},
      ],
      'c-to-g': [
        {root:0,quality:'maj'},{root:2,quality:'maj'},{root:7,quality:'maj'},
      ],
      'c-to-f': [
        {root:0,quality:'maj'},{root:0,quality:'7'},{root:5,quality:'maj'},
      ],
    };
    setProgression(examples[ex]);
    setSections([]);
    setActiveIdx(0);
    setLoadedFrom(null);
    setTimeSignature(null);
    setDefaultBeats(null);
  };

  const displayChord = (playing && playheadIdx !== null) ? progression[playheadIdx] : activeChord;
  // Exact voicing → MIDI numbers, so the piano lights the octaves you actually hear
  const litMidi = displayChord
    ? chordToToneNotes(displayChord).map(noteNameToMidi).filter(n => n !== null)
    : [];

  const tonicizations = useMemo(() => {
    if (!primaryKey || progression.length < 2) return [];
    return detectTonicizations(progression, primaryKey.tonic, primaryKey.mode);
  }, [progression, primaryKey]);

  /* Section markers live at gap positions, so they render inline in the
     chord track wherever their `at` lands. Each is its own drag source and
     drop target — drag a marker onto any gap to move it. */
  /* One gap, two kinds of payload: a dragged chord reorders, a dragged
     section marker repositions. Whichever drag is live wins. */
  const handleGapDrop = (gapIdx) => (e) => {
    e.preventDefault();
    if (dragSectionId !== null) {
      moveSectionMarker(dragSectionId, gapIdx);
    } else if (dragIdx !== null) {
      moveChord(dragIdx, gapIdx);
    }
    setDragIdx(null);
    setDragSectionId(null);
    setDropTargetIdx(null);
  };

  const renderSectionMarkers = (gapIdx) => {
    const here = sections.filter(s => s.at === gapIdx);
    if (here.length === 0) return null;
    return here.map(sec => (
      <div
        key={'sec' + sec.id}
        className={`section-marker ${dragSectionId === sec.id ? 'dragging' : ''}`}
        draggable
        onDragStart={(e) => {
          setDragSectionId(sec.id);
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', 'section:' + sec.id);
        }}
        onDragEnd={() => { setDragSectionId(null); setDropTargetIdx(null); }}
        title="drag to move this section"
      >
        <span className="section-marker-label">
          {sec.name}
          {sec.reps > 1 ? <span className="section-marker-reps"> ×{sec.reps}</span> : null}
          {(() => {
            const seg = sectionKeys.find(x => x.startIdx === sec.at);
            return seg?.key ? <span className="section-marker-key"> · {seg.key.name} {seg.key.mode}</span> : null;
          })()}
        </span>
        <button
          className="section-marker-x"
          onClick={(e) => { e.stopPropagation(); removeSectionMarker(sec.id); }}
          title="remove section marker"
        >×</button>
      </div>
    ));
  };

  return (
    <div className="app">
      <div className="masthead">
        <div>
          <div className="masthead-title">Harmonic <span className="amp">&</span> Compass</div>
          <div className="masthead-sub">A library for chord progressions</div>
        </div>
        <div style={{display:'flex', alignItems:'center', gap:'16px'}}>
          <div className="masthead-sub">
            {progression.length} chord{progression.length===1?'':'s'} · {primaryKey ? primaryKey.name + ' ' + primaryKey.mode : 'no key'}
          </div>
          <button className="theme-toggle" onClick={toggleTheme} title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
            {theme === 'dark' ? '☀' : '☾'}
          </button>
          <button
            className={`sidebar-toggle ${sidebarPanel === 'library' ? 'on' : ''}`}
            onClick={()=>openPanel('library')}
            title="Library — your saved songs & templates"
          >
            <span className="sidebar-toggle-icon">▦</span>
            <span>library</span>
          </button>
          <button
            className={`sidebar-toggle ${sidebarPanel === 'reference' ? 'on' : ''}`}
            onClick={()=>openPanel('reference')}
            title="Reference — scales & chords"
          >
            <span className="sidebar-toggle-icon">▤</span>
            <span>reference</span>
          </button>
        </div>
      </div>

      <div className="grid">

        {/* Progression builder — full width */}
        <div className="col-full panel">
          <div className="panel-head">
            <h3>Progression{loadedFrom && (
              <span className="loaded-badge">
                · loaded from <em>{loadedFrom.title}</em>
                {loadedFrom.edited && <span className="loaded-badge-edited"> · edited — save to update</span>}
              </span>
            )}</h3>
            <div className="transport">
              <button className="btn-ghost" onClick={playAll} title="Play / stop (space)">{playing ? 'stop' : 'play all'}</button>
              <button className={`btn-ghost toggle ${loop ? 'on' : ''}`} onClick={()=>setLoop(!loop)} title="Loop playback">loop</button>
              <button className={`btn-ghost toggle ${metronome ? 'on' : ''}`} onClick={()=>setMetronome(!metronome)} title="Metronome click">click</button>
              <div className="tempo-wrap">
                <span className="tempo-label">bpm</span>
                <input className="tempo-input" type="number" value={bpm} min="40" max="200" onChange={e=>setBpm(+e.target.value)}/>
              </div>
              <button className="btn-ghost" onClick={clearProgression} disabled={progression.length === 0} title="Clear the entire progression">clear all</button>
              <button
                className="btn-ghost"
                onClick={handleExportMIDI}
                disabled={progression.length === 0}
                title="Download this progression as a MIDI file"
              >midi ↓</button>
              <button
                className="btn-save"
                onClick={()=>setShowSaveModal(true)}
                disabled={progression.length === 0 || !primaryKey}
                title="Save this progression to your library"
              >+ save to library</button>
            </div>
          </div>
          <div className="panel-body">
            {progression.length === 0 ? (
              <div className="empty-state">
                start by adding chords below, load one from your library, or try an example:
                <div className="example-row">
                  <button className="example-chip" onClick={()=>loadExample('ii-V-I')}>ii–V–I · jazz turnaround</button>
                  <button className="example-chip" onClick={()=>loadExample('50s')}>I–vi–IV–V · 50s doo-wop</button>
                  <button className="example-chip" onClick={()=>loadExample('c-to-g')}>C → G pivot</button>
                  <button className="example-chip" onClick={()=>loadExample('c-to-f')}>C → F via C7</button>
                </div>
              </div>
            ) : (
              <>
                {playing && (
                  <div className="progress-bar-wrap" style={{marginBottom:'8px'}}>
                    <div className="progress-bar-fill" style={{width: `${playProgress}%`}} />
                  </div>
                )}
                <TempoBar
                  timeSignature={timeSignature}
                  defaultBeats={defaultBeats}
                  onChange={handleTempoChange}
                />
                <div className={`chord-track ${(dragIdx !== null || dragSectionId !== null) ? 'dragging-active' : ''}`}>
                  {/* Insert gap at the very start */}
                  <InsertGap
                    idx={0}
                    isOpen={insertAtIdx === 0}
                    insertText={insertText}
                    onOpen={() => { setInsertAtIdx(0); setInsertText(''); }}
                    onClose={() => { setInsertAtIdx(null); setInsertText(''); }}
                    onChangeText={setInsertText}
                    onSubmit={handleInsertSubmit}
                    isDragOver={(dragIdx !== null || dragSectionId !== null) && dropTargetIdx === 0}
                    onDragOver={(e) => { e.preventDefault(); setDropTargetIdx(0); }}
                    onDrop={handleGapDrop(0)}
                  />
                  {progression.map((ch, i) => {
                    const isActive = activeIdx === i;
                    const isPlayhead = playheadIdx === i && playing;
                    const isDragging = dragIdx === i;
                    const beats = effectiveBeats(ch, defaultBeats);
                    const hasOverride = ch.beats !== undefined && ch.beats !== null;
                    const showTiming = beats !== null;
                    let cellStyle = {};
                    if (showTiming && defaultBeats) {
                      const ratio = beats / defaultBeats;
                      const clamped = Math.max(0.45, Math.min(2.6, ratio));
                      // Fixed width, not flex-grow — a flex-grow card left alone
                      // on the wrapped last row would stretch to fill the whole
                      // row's leftover space (a plain 4-beat chord ballooning to
                      // full width just because it happened to be the only card
                      // on that line). A width keeps every card its true size
                      // regardless of how the row happens to wrap.
                      cellStyle.flex = '0 0 auto';
                      cellStyle.width = `${Math.max(60, 86 * clamped)}px`;
                    }
                    if (isPlayhead) {
                      cellStyle = {
                        ...cellStyle,
                        outline: '2px solid var(--accent)',
                        outlineOffset: '2px',
                        background: 'var(--ink)',
                        color: 'var(--paper)',
                        transform: 'translateY(-2px)',
                        boxShadow: '0 4px 16px rgba(37,99,235,0.3)',
                        transition: 'all 0.1s',
                      };
                    }
                    let durationClass = '';
                    if (showTiming && defaultBeats) {
                      if (beats < defaultBeats) durationClass = 'short';
                      else if (beats > defaultBeats) durationClass = 'long';
                    }
                    const fmtBeats = (b) => b === 0.5 ? '½' : b === 1.5 ? '1½' : b === 0.25 ? '¼' : String(b);
                    return (
                      <React.Fragment key={i}>
                        {renderSectionMarkers(i)}
                        <div
                          className={`chord-cell ${isActive ? 'active' : ''} ${isPlayhead ? 'playhead' : ''} ${durationClass} ${hasOverride ? 'has-override' : ''} ${isDragging ? 'dragging' : ''}`}
                          onClick={(e) => clickChord(i, e)}
                          style={cellStyle}
                          draggable={true}
                          onDragStart={(e) => {
                            setDragIdx(i);
                            e.dataTransfer.effectAllowed = 'move';
                            e.dataTransfer.setData('text/plain', String(i));
                          }}
                          onDragEnd={() => { setDragIdx(null); setDropTargetIdx(null); }}
                          onDragOver={(e) => {
                            if (dragIdx === null || dragIdx === i) return;
                            e.preventDefault();
                            // figure out drop side based on cursor x position
                            const rect = e.currentTarget.getBoundingClientRect();
                            const isLeft = (e.clientX - rect.left) < rect.width / 2;
                            setDropTargetIdx(isLeft ? i : i + 1);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (dragIdx !== null && dropTargetIdx !== null) {
                              moveChord(dragIdx, dropTargetIdx);
                            }
                            setDragIdx(null);
                            setDropTargetIdx(null);
                          }}
                        >
                          <button className="chord-remove" onClick={(e) => { e.stopPropagation(); removeChord(i); }}>×</button>
                          {showTiming && (
                            <button
                              className="chord-duration-trigger"
                              onClick={(e) => { e.stopPropagation(); setDurationPopoverIdx(durationPopoverIdx === i ? null : i); }}
                              title="set duration"
                            >set</button>
                          )}
                          {showTiming && (
                            <div className="chord-duration-label">{fmtBeats(beats)}{beats === 1 ? ' beat' : ' beats'}</div>
                          )}
                          <div className="chord-name">{chordDisplayName(ch, preferFlat)}</div>
                          {(() => {
                            const k = keyForIdx(i);
                            return k ? <div className="chord-roman">{romanNumeral(ch, k.tonic, k.mode)}</div> : null;
                          })()}
                          {chipScaleHints[i] && (
                            <div className="chord-scale-hint" title={`improv: ${chipScaleHints[i].root} ${chipScaleHints[i].label} — click chord for more`}>
                              {chipScaleHints[i].label}
                            </div>
                          )}
                          <div className="chord-note">{chordNoteNames(ch, preferFlat).join(' · ')}</div>
                          {showTiming && <div className="chord-duration-bar" />}
                          {durationPopoverIdx === i && (
                            <div className="duration-popover" onClick={(e)=>e.stopPropagation()}>
                              {[0.25, 0.5, 1, 1.5, 2, 3, 4].map(b => (
                                <button
                                  key={b}
                                  className={`duration-btn ${ch.beats === b ? 'sel' : ''}`}
                                  onClick={()=>{ setChordBeats(i, b); setDurationPopoverIdx(null); }}
                                >{fmtBeats(b)}</button>
                              ))}
                              {hasOverride && (
                                <button className="duration-btn clear" onClick={()=>{ setChordBeats(i, null); setDurationPopoverIdx(null); }}>clear</button>
                              )}
                            </div>
                          )}
                        </div>
                        {/* Insert gap after each chord */}
                        <InsertGap
                          idx={i + 1}
                          isOpen={insertAtIdx === i + 1}
                          insertText={insertText}
                          onOpen={() => { setInsertAtIdx(i + 1); setInsertText(''); }}
                          onClose={() => { setInsertAtIdx(null); setInsertText(''); }}
                          onChangeText={setInsertText}
                          onSubmit={handleInsertSubmit}
                          isDragOver={(dragIdx !== null || dragSectionId !== null) && dropTargetIdx === i + 1}
                          onDragOver={(e) => { e.preventDefault(); setDropTargetIdx(i + 1); }}
                          onDrop={handleGapDrop(i + 1)}
                        />
                      </React.Fragment>
                    );
                  })}
                  {renderSectionMarkers(progression.length)}
                </div>
              </>
            )}
            <div className="section-row">
              <button
                className={`section-add-toggle ${sectionPickerOpen ? 'open' : ''}`}
                onClick={() => setSectionPickerOpen(!sectionPickerOpen)}
                title="add a song-structure marker (verse, chorus…)"
              >+ section</button>
              {sectionPickerOpen && SECTION_PRESETS.map(name => (
                <button
                  key={name}
                  className="section-chip"
                  onClick={() => { addSectionMarker(name); setSectionPickerOpen(false); }}
                  title={`drop a ${name} marker — then drag it anywhere`}
                >{name}</button>
              ))}
              {!sectionPickerOpen && sections.length > 0 && (
                <span className="section-row-hint">drag markers to reposition · × to remove</span>
              )}
            </div>
            <ChordBuilder onAdd={addChord} onAddMany={addManyChords} />
            <div className="transpose-row">
              <span className="transpose-label">transpose</span>
              <button className="trans-btn" onClick={()=>transpose(-1)}>−1</button>
              <button className="trans-btn" onClick={()=>transpose(-2)}>−2</button>
              <button className="trans-btn" onClick={()=>transpose(1)}>+1</button>
              <button className="trans-btn" onClick={()=>transpose(2)}>+2</button>
            </div>
          </div>
        </div>

        {/* Piano — full width */}
        <div className="col-full">
          <Piano
            litMidi={litMidi}
            rootPc={displayChord ? displayChord.root : null}
            onAdd={addChord}
            primaryKey={primaryKey}
            preferFlat={preferFlat}
          />
        </div>

        {/* NEXT CHORD — Tier 1. The single most creative surface in the app:
            one glance, one click to extend the progression. Your own corpus
            leads (moves from songs you actually saved), theory follows. */}
        {activeChord && primaryKey && (suggestions.length > 0 || librarySuggestions.length > 0) && (
          <div className="col-full panel next-chord-panel">
            <div className="panel-head">
              <h3>Next chord
                <span className="info-tip" tabIndex={0} aria-label="about next chord suggestions">i
                  <span className="tip-content">
                    Ranked continuations from the selected chord. Amber chips come from your own saved songs; the rest from theory — diatonic moves, secondary dominants, borrowed color, tritone subs. Click one to hear it and add it.
                  </span>
                </span>
              </h3>
              <div className="sub">after {chordDisplayName(activeChord, preferFlat)}</div>
            </div>
            <div className="panel-body">
              <div className="next-chip-row">
                {librarySuggestions.slice(0, 4).map((sg, i) => (
                  <button
                    key={'lib' + i}
                    className="next-chip from-library"
                    onClick={() => { addChord(sg.chord); playChord(sg.chord); }}
                    title={`appears ×${sg.count} in ${sg.songs.slice(0, 3).join(', ')}${sg.songs.length > 3 ? ` +${sg.songs.length - 3} more` : ''}`}
                  >
                    <span className="next-chip-name">{chordDisplayName(sg.chord, preferFlat)}</span>
                    <span className="next-chip-rn">{(() => { const k = keyForIdx(activeIdx) || primaryKey; return romanNumeral(sg.chord, k.tonic, k.mode); })()}</span>
                    <span className="next-chip-src">your songs ×{sg.count}</span>
                  </button>
                ))}
                {suggestions.slice(0, 8).map((sg, i) => (
                  <button
                    key={'th' + i}
                    className="next-chip"
                    onClick={() => { addChord(sg.chord); playChord(sg.chord); }}
                    title={sg.why}
                  >
                    <span className="next-chip-name">{chordDisplayName(sg.chord, preferFlat)}</span>
                    <span className="next-chip-rn">{sg.rn}</span>
                    <span className="next-chip-src">{sg.type}</span>
                  </button>
                ))}
              </div>

              {/* CHROMATIC MOVES — the Neo-Riemannian track. These ignore the
                  key entirely and rank by how little the voices have to move,
                  which is why they can suggest things no Roman numeral covers. */}
              {chromaticMoves.length > 0 && (
                <div className="next-chip-group">
                  <div className="next-chip-group-label">
                    Chromatic moves
                    <span className="info-tip" tabIndex={0} aria-label="about chromatic moves">i
                      <span className="tip-content">
                        These come from a different system that never asks what key you're in. It asks which triads are nearest — how few notes have to move. Two notes usually stay put, so they sound smooth even when they're a long way from home. This is the vocabulary behind chromatic mediants in film scores and Wagner.
                      </span>
                    </span>
                  </div>
                  <div className="next-chip-row">
                    {chromaticMoves.map((mv, i) => (
                      <button
                        key={'nr' + i}
                        className="next-chip chromatic"
                        onClick={() => { addChord(mv.chord); playChord(mv.chord); }}
                        title={`${mv.name} — ${mv.why}${mv.reduced ? ' (read from the triad inside your chord)' : ''}`}
                      >
                        <span className="next-chip-name">{chordDisplayName(mv.chord, preferFlat)}</span>
                        <span className="next-chip-rn">{mv.label}</span>
                        <span className="next-chip-src">{mv.direction}</span>
                        <span className="next-chip-work">{mv.work} semitone{mv.work === 1 ? '' : 's'} · {mv.common} held</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Left column — key detection (your primary analysis panel) */}
        <div className="col-left panel">
          <div className="panel-head">
            <h3>Key detection
              <span className="info-tip" tabIndex={0} aria-label="how key detection works">i
                <span className="tip-content">
                  Blends three published key profiles with harmonic grammar: cadences and resolutions (ii→V, V→I, ♭VII→I…) count as evidence wherever they occur, phrases that rest on the dominant aren't penalized, secondary dominants are forgiven as color, the loop-around from last chord to first counts, and Mixolydian and Dorian are detected as real keys — not "major with wrong notes."
                </span>
              </span>
            </h3>
          </div>
          <div className="panel-body">
            {primaryKey ? (
              <div className="ambig-wrap">
                <div className="ambig-primary">
                  <div className="label">{modulatesBySection ? 'Overall key' : 'Most likely key'}</div>
                  <div className="key">{primaryKey.name} {primaryKey.mode}</div>
                </div>

                {sectionKeys.length > 0 && (
                  <div className="section-keys">
                    <div className="label" style={{fontFamily:'var(--sans)', fontSize:'12px', color:'var(--mute)', marginBottom:'8px', fontWeight:500, textTransform:'none', letterSpacing:0}}>
                      {modulatesBySection
                        ? 'Your sections are in different keys — each read on its own terms'
                        : 'By section'}
                    </div>
                    {sectionKeys.map((sec, i) => (
                      <div key={i} className={`section-key-item ${modulatesBySection ? 'differs' : ''}`}>
                        <span className="section-key-name">{sec.name}</span>
                        <span className="section-key-key">{sec.key ? `${sec.key.name} ${sec.key.mode}` : '—'}</span>
                        <span className="section-key-range">{sec.chordCount} chord{sec.chordCount===1?'':'s'}</span>
                      </div>
                    ))}
                    {modulatesBySection && (
                      <div className="ambig-why" style={{marginTop:'8px'}}>
                        The overall key above is a compromise across sections that genuinely disagree — trust the per-section readings. Roman numerals in the progression follow each section's own key.
                      </div>
                    )}
                  </div>
                )}
                <div className="label" style={{fontFamily:'var(--sans)', fontSize:'12px', letterSpacing:'0', color:'var(--mute)', textTransform:'none', marginBottom:'8px', fontWeight:500}}>Still possible</div>
                <div className="ambig-list">
                  {ambiguity.all.slice(0, 8).map((k, i) => {
                    const isPrimary = i === 0;
                    const isAlive = k.outside <= 1;
                    return (
                      <div key={i} className={`ambig-item ${isPrimary ? 'primary' : (isAlive ? 'alive' : 'dead')}`}>
                        <span className="ambig-key">{k.name} {k.mode}</span>
                        <span className="ambig-score">
                          {k.outside === 0 ? 'fully fits' : k.outside === 1 ? '1 borrow' : `${k.outside} outside`}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {journey.length > 0 && (
                  <div className="tonicization-wrap">
                    <div className="label" style={{fontFamily:'var(--sans)', fontSize:'12px', color:'var(--mute)', marginBottom:'6px', fontWeight:500}}>Key journey — this progression modulates</div>
                    {journey.map((seg, i) => (
                      <div key={i} className="tonicization-item">
                        <strong>{seg.name} {seg.mode}</strong>
                        <span className="tonicization-note"> · chords {seg.startIdx + 1}–{seg.endIdx + 1}</span>
                      </div>
                    ))}
                  </div>
                )}
                {tonicizations.length > 0 && (
                  <div className="tonicization-wrap">
                    <div className="label" style={{fontFamily:'var(--sans)', fontSize:'12px', color:'var(--mute)', marginBottom:'6px', fontWeight:500}}>Tonicizations spotted</div>
                    {tonicizations.map((t, i) => (
                      <div key={i} className="tonicization-item">
                        <strong>{chordDisplayName(progression[t.index], preferFlat)}</strong>
                        <span> → {chordDisplayName(progression[t.index + 1], preferFlat)}</span>
                        <span className="tonicization-note"> acts as V7 of {t.target} — a momentary key visit</span>
                      </div>
                    ))}
                  </div>
                )}
                {ambiguity.all[0] && ambiguity.all[0].outside > 0 && (
                  <div className="ambig-why">
                    One or more notes fall outside the strictest diatonic set — common in real music. The ranking uses cadence and tonic evidence.
                  </div>
                )}
              </div>
            ) : (
              <div className="empty-state">Add chords to detect the key</div>
            )}
          </div>
        </div>

        {/* Right column — chord inspector (your primary analysis panel) */}
        <div className="col-right panel">
          <div className="panel-head">
            <h3>Chord inspector
              <span className="info-tip" tabIndex={0} aria-label="about chord inspector">i
                <span className="tip-content">
                  Shows every key in which the selected chord is diatonic — and what role it plays (I, IV, ii, V7, etc.) in each. Useful for spotting modulation paths.
                </span>
              </span>
            </h3>
            <div className="sub">{activeChord ? chordDisplayName(activeChord, preferFlat) : '—'}</div>
          </div>
          <div className="panel-body">
            {activeChord ? (
              <div className="inspector">
                <div className="inspector-head">{chordDisplayName(activeChord, preferFlat)}</div>
                <div className="inspector-meta">
                  {QUALITIES[activeChord.quality].name} · {chordNoteNames(activeChord, preferFlat).join(' + ')}
                </div>

                <div className="inspector-section">
                  <div className="inspector-label">this chord is the…</div>
                  <div className="role-list">
                    {activeRoles.slice(0, 6).map((r, i) => (
                      <div key={i} className="role-item">
                        <span className="role-roman">{r.rn}</span>
                        <span className="role-key">of {r.key}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {activeImprov.length > 0 && (
                  <div className="inspector-section">
                    <div className="inspector-label">
                      improvise over this
                      <span className="info-tip" tabIndex={0} aria-label="about improv suggestions">i
                        <span className="tip-content">
                          Ranked by this chord's role right now — not just the key. The default is the textbook answer; colors add tension and flavor; simple is the pentatonic/blues route (fewer notes, zero wrong ones). Click any scale to see and hear it.
                        </span>
                      </span>
                    </div>
                    <div className="improv-list">
                      {activeImprov.map(sug => {
                        const sc = SCALE_LIBRARY.find(x => x.id === sug.scaleId);
                        const isOpen = openImprov === sug.scaleId + sug.rootPc;
                        return (
                          <div key={sug.scaleId + sug.rootPc} className={`improv-item ${isOpen ? 'open' : ''}`}>
                            <button
                              className="improv-row"
                              onClick={() => setOpenImprov(isOpen ? null : sug.scaleId + sug.rootPc)}
                            >
                              <span className={`improv-tier ${sug.tier}`}>{sug.tier}</span>
                              <span className="improv-name">{sug.name}</span>
                              <span className="improv-arrow">{isOpen ? '▴' : '▾'}</span>
                            </button>
                            {isOpen && sc && (
                              <div className="improv-detail">
                                <MiniKeyboard
                                  litMidi={new Set(sc.intervals.map(iv => fitMidi(KB_LOW + sug.rootPc + iv)))}
                                  rootMidi={KB_LOW + sug.rootPc}
                                />
                                <div className="improv-notes">
                                  {spellScale(sug.rootPc, sug.rootName, sc.intervals, sc.letterSteps).join(' · ')}
                                </div>
                                <div className="improv-why">{sug.why}</div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : <div className="empty-state">no chord selected</div>}
          </div>
        </div>

        {/* Collapsible deep analysis — voice leading, suggestions, circle of fifths */}
        <div className="col-full deep-section">
          <button className={`deep-toggle ${deepOpen ? 'open' : ''}`} onClick={()=>setDeepOpen(!deepOpen)}>
            <span>Deep analysis</span>
            <span className="arrow">▾</span>
          </button>
          {deepOpen && (
            <div className="deep-content">
              <div className="grid">

                {/* Tension curve — the shape of the progression */}
                <div className="col-full panel">
                  <div className="panel-head">
                    <h3>Tension
                      <span className="info-tip" tabIndex={0} aria-label="about the tension curve">i
                        <span className="tip-content">
                          Height is harmonic tension, built from three things kept separate on purpose: where the chord sits in the key's push and pull, how much bite it has on its own (measured from its intervals, not its name), and how far it reaches outside the key. Hover a point to see which of the three is doing the work. Tempo, voicing and dynamics matter enormously and none of them are in here — this is the harmonic skeleton of the shape, not how it feels.
                        </span>
                      </span>
                    </h3>
                    <div className="sub">{progression.length} chord{progression.length === 1 ? '' : 's'}</div>
                  </div>
                  <div className="panel-body">
                    {progression.length < 2 ? (
                      <div className="empty-state">Add two or more chords to see the shape</div>
                    ) : (
                      <>
                        <TensionCurve
                          chords={progression}
                          keyForIdx={keyForIdx}
                          primaryKey={primaryKey}
                          preferFlat={preferFlat}
                          activeIdx={activeIdx}
                          onSelect={setActiveIdx}
                        />
                        {novelty && (
                          <div style={{marginTop:'18px', paddingTop:'14px', borderTop:'1px dashed var(--line)'}}>
                            <div className="novelty-row">
                              <span className="novelty-label">{novelty.label}</span>
                              <span className="novelty-meter">
                                <span className="novelty-fill" style={{width: `${Math.round(novelty.score * 100)}%`}} />
                              </span>
                            </div>
                            <div className="novelty-caveat">
                              {novelty.reliable
                                ? `${novelty.familiarCount} of ${novelty.transitions.length} moves appear in your saved songs.`
                                : `Measured against ${novelty.songCount} saved song${novelty.songCount === 1 ? '' : 's'} — too few to mean much yet. Save more and this starts telling you something real about your own habits.`}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {/* Tonnetz — the map the chromatic moves live on */}
                <div className="col-full panel">
                  <div className="panel-head">
                    <h3>Tonnetz
                      <span className="info-tip" tabIndex={0} aria-label="about the tonnetz">i
                        <span className="tip-content">
                          A grid where moving right goes up a fifth and moving diagonally goes up a third. That makes every small triangle a triad — pointing one way for major, the other for minor. Neighbouring triangles share an edge, meaning two notes in common, which is exactly why the moves between them sound smooth. A♭ and G♯ sit at different spots on purpose: same piano key, different musical place.
                        </span>
                      </span>
                    </h3>
                    <div className="sub">{activeChord ? chordDisplayName(activeChord, preferFlat) : 'no chord selected'}</div>
                  </div>
                  <div className="panel-body">
                    {!activeChord ? (
                      <div className="empty-state">Select a chord to place it on the map</div>
                    ) : chromaticMoves.length === 0 ? (
                      <div className="empty-state">
                        This map only holds major and minor triads. {chordDisplayName(activeChord, preferFlat)} isn't one — diminished, augmented and sus chords have no place on the lattice.
                      </div>
                    ) : (
                      <Tonnetz
                        chord={activeChord}
                        preferFlat={preferFlat}
                        onPick={(ch) => { addChord(ch); playChord(ch); }}
                      />
                    )}
                    {namedMoves.length > 0 && (
                      <div style={{marginTop:'14px', paddingTop:'12px', borderTop:'1px dashed var(--line)'}}>
                        <div className="next-chip-group-label">Moves already in your progression</div>
                        <div className="prose">
                          {namedMoves.map((nm, i) => (
                            <span key={i} style={{marginRight:'14px'}}>
                              <strong>{chordDisplayName(progression[nm.at], preferFlat)} → {chordDisplayName(progression[nm.at + 1], preferFlat)}</strong>
                              {' '}is {nm.tr.name === 'Parallel' || nm.tr.name === 'Relative' ? 'a' : 'an'} {nm.tr.name} ({nm.tr.label}).
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Borrowed chords — the full palette from every parallel mode */}
                {primaryKey && (
                  <div className="col-full panel">
                    <div className="panel-head">
                      <h3>Borrowed chords
                        <span className="info-tip" tabIndex={0} aria-label="about borrowed chords">i
                          <span className="tip-content">
                            Every chord available by reaching into a scale that shares your tonic but not your mode. Grouped by where it comes from, brightest scale at the top. Each step down the list flattens one more degree — so "borrow from a darker mode" and "flatten something" are the same instruction.
                          </span>
                        </span>
                      </h3>
                      <div className="sub">into {primaryKey.name} {primaryKey.mode}</div>
                    </div>
                    <div className="panel-body">
                      {paletteByMode(primaryKey.tonic, primaryKey.mode, { sevenths: true }).map(group => (
                        <div className="palette-mode" key={group.id}>
                          <div className="palette-mode-head">
                            <span className="palette-mode-name">{group.name}</span>
                            <span className="palette-mode-flavour">{group.flavour}</span>
                          </div>
                          <div className="palette-chords">
                            {group.chords.map((b, i) => (
                              <button
                                key={i}
                                className="next-chip"
                                onClick={() => { addChord(b.chord); playChord(b.chord); }}
                                title={b.why}
                              >
                                <span className="next-chip-name">{chordDisplayName(b.chord, preferFlat)}</span>
                                <span className="next-chip-rn">{b.rn}</span>
                                <span className="next-chip-src">{b.title || `brings ${b.foreign.join(', ')}`}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Voice leading */}
                <div className="col-full panel">
                  <div className="panel-head">
                    <h3>Voice leading
                      <span className="info-tip" tabIndex={0} aria-label="about voice leading">i
                        <span className="tip-content">
                          Shows how individual notes move between chords. Lower total motion (fewer semitones) generally sounds smoother — what classical theorists call "good voice leading."
                        </span>
                      </span>
                    </h3>
                  </div>
                  <div className="panel-body">
                    {progression.length < 2 ? (
                      <div className="empty-state">Add two or more chords to see voice leading</div>
                    ) : (
                      <VoiceLeading chords={progression} preferFlat={preferFlat} />
                    )}
                  </div>
                </div>

                {/* Circle of fifths */}
                <div className="col-full panel">
                  <div className="panel-head">
                    <h3>Circle of fifths
                      <span className="info-tip" tabIndex={0} aria-label="about the circle of fifths">i
                        <span className="tip-content">
                          The map your ear is using without knowing it. The accent-colored key is your detected primary; secondary highlights are still-possible alternatives. Faded keys have been eliminated by notes you've played.
                        </span>
                      </span>
                    </h3>
                  </div>
                  <div className="panel-body" style={{display:'flex', gap:'24px', alignItems:'center', flexWrap:'wrap'}}>
                    <CircleOfFifths primaryKey={primaryKey} aliveKeys={ambiguity.alive || []} />
                    <div style={{flex:1, minWidth:'240px'}}>
                      <div className="prose dropcap">
                        Your progression carves a path through the <em>circle of fifths</em>. The chord in <strong>red</strong> is your primary key — the strongest candidate given every note you've played. Keys in <strong>teal</strong> are still alive as possibilities. Faded keys have been eliminated by a note your progression already contains.
                      </div>
                      <div className="prose" style={{marginTop:'14px'}}>
                        This is the map your ear is using without knowing it — each chord either narrows the field or keeps options open. The craft is choosing when to commit and when to stay ambiguous.
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            </div>
          )}
        </div>

      </div>

      {/* Sidebar — a drawer for reference material and, in time, anything
          else that belongs at hand but not on the main canvas. Slides over
          the page rather than reflowing it, so your progression never
          jumps around while you're looking something up. */}
      {sidebarPanel && <div className="sidebar-backdrop" onClick={()=>setSidebarPanel(null)} />}
      <aside className={`sidebar ${sidebarPanel ? 'open' : ''}`} aria-hidden={!sidebarPanel}>
        <div className="sidebar-head">
          <div className="sidebar-nav">
            <button
              className={`sidebar-nav-tab ${sidebarPanel === 'library' ? 'on' : ''}`}
              onClick={()=>setSidebarPanel('library')}
            >Library</button>
            <button
              className={`sidebar-nav-tab ${sidebarPanel === 'reference' ? 'on' : ''}`}
              onClick={()=>setSidebarPanel('reference')}
            >Reference</button>
          </div>
          <button className="sidebar-close" onClick={()=>setSidebarPanel(null)} title="close (esc)">×</button>
        </div>
        <div className="sidebar-body">
          {sidebarPanel === 'library' && (
            <>
              <p className="sidebar-blurb">
                Songs keep their original key and timing. Templates store the abstract
                shape — Roman numerals plus a C-version — so the same idea loads into any key.
              </p>
              <LibraryPanel
                library={library}
                onLoad={(item, tonic, opts) => { loadFromLibrary(item, tonic, opts); setSidebarPanel(null); }}
                onRefresh={refreshLibrary}
                preferFlat={preferFlat}
              />
            </>
          )}
          {sidebarPanel === 'reference' && <ReferencePanel />}
        </div>
      </aside>

      {showSaveModal && (
        <SaveModal
          chords={progression}
          primaryKey={primaryKey}
          preferFlat={preferFlat}
          timeSignature={timeSignature}
          defaultBeats={defaultBeats}
          sections={sections}
          loadedFrom={loadedFrom}
          onClose={()=>setShowSaveModal(false)}
          onSaved={handleSaved}
        />
      )}

      <div className="kbd-hints">
        <span><kbd>space</kbd>play / stop</span>
        <span><kbd>← →</kbd>step through chords</span>
        <span><kbd>⌫</kbd>remove selected</span>
        <span><kbd>⌘Z</kbd>undo</span>
        <span><kbd>⌘⇧Z</kbd>redo</span>
      </div>
      <div className="footer-note">Harmonic & Compass</div>
    </div>
  );
}



export { App };
