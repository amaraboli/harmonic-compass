import { useState, useEffect, useMemo, useRef } from 'react';
import { chordDisplayName, midiToName, mod12, noteAt, romanNumeral } from '../engine/theory.js';
import { attackNote, releaseNote, releaseNotes } from '../engine/audio.js';
import { identifyChord } from '../engine/knowledge.js';

/* ============================================================
   THE PIANO — one instrument, two jobs.
   display mode: shows the exact voicing of the selected/playing
     chord; clicking a key plays it (notes decay naturally).
   play mode: the capture surface — computer keyboard becomes the
     piano (DAW-standard mapping), notes toggle + hold, the engine
     names what you're holding live, Enter commits to progression.

      W E   T Y U   O P        <- black keys
     A S D F G H J K L ;       <- white keys
     Z / X = shift mapped octave

   Dimensions follow real piano proportions where the screen
   allows: black keys 58% the width of white (13.7mm / 23.5mm),
   62% of their length.
   ============================================================ */
const CAPTURE_KEYMAP = {
  'a': 0, 'w': 1, 's': 2, 'e': 3, 'd': 4, 'f': 5, 't': 6,
  'g': 7, 'y': 8, 'h': 9, 'u': 10, 'j': 11,
  'k': 12, 'o': 13, 'l': 14, 'p': 15, ';': 16,
};
const CAPTURE_KEYLABEL = {};
Object.entries(CAPTURE_KEYMAP).forEach(([k, v]) => { CAPTURE_KEYLABEL[v] = k.toUpperCase(); });

const PIANO_LOW = 48;  // C3
const PIANO_HIGH = 83; // B5

function Piano({ litMidi = [], rootPc = null, onAdd, primaryKey, preferFlat }) {
  // The piano is always live -- an always-on instrument, not a mode you
  // switch into. Keyboard keys behave like physical piano keys:
  //   key down  -> note sounds, key lights, note joins the chord-in-progress
  //   key up    -> note stops sounding; the LIGHT stays on if this was part
  //                of a real chord (2+ notes together), because that's the
  //                captured chord waiting for you to commit it. A lone note
  //                you tap and release just goes dark -- nothing to name.
  // Pressing a fresh note after a full release starts a new capture.
  const [keysDown, setKeysDown] = useState(() => new Set());
  const [captured, setCaptured] = useState([]); // sticky midis of the last chord played
  const [buildMode, setBuildMode] = useState(false); // latching: notes toggle on/off, span anything
  const [samplesReady, setSamplesReady] = useState(false);
  const [octaveBase, setOctaveBase] = useState(60); // C4 under the A key
  const keysDownRef = useRef(keysDown);
  const capturedRef = useRef(captured);
  const mouseNoteRef = useRef(null);
  const heldKeys = useRef(new Map()); // physical key → pitch at key-down, before octave shifts

  useEffect(() => {
    const ready = () => setSamplesReady(true);
    window.addEventListener('piano-ready', ready);
    return () => window.removeEventListener('piano-ready', ready);
  }, []);

  // Refs are the source of truth inside handlers — key events can arrive
  // faster than React re-renders, and two releases in the same frame must
  // each see the other's effect.
  const buildModeRef = useRef(buildMode);
  buildModeRef.current = buildMode;

  const noteDown = (midi) => {
    if (buildModeRef.current) {
      // BUILD: latching. Each press toggles the note — build a voicing
      // note by note across any span; nothing releases until you say so.
      const cap = capturedRef.current;
      let nextCap;
      if (cap.includes(midi)) {
        nextCap = cap.filter(m => m !== midi);
        releaseNote(midiToName(midi));
      } else {
        nextCap = [...cap, midi];
        attackNote(midiToName(midi)); // sounds, then decays naturally
      }
      capturedRef.current = nextCap;
      setCaptured(nextCap);
      return;
    }
    // LIVE: physical — down sounds, up releases
    if (keysDownRef.current.has(midi)) return; // already down (key-repeat)
    const wasIdle = keysDownRef.current.size === 0;
    const nextDown = new Set(keysDownRef.current);
    nextDown.add(midi);
    keysDownRef.current = nextDown;
    setKeysDown(nextDown);
    attackNote(midiToName(midi));
    const base = wasIdle ? [] : capturedRef.current;
    const nextCap = base.includes(midi) ? base : [...base, midi];
    capturedRef.current = nextCap;
    setCaptured(nextCap);
  };
  const noteUp = (midi) => {
    if (buildModeRef.current) return; // build mode: releases mean nothing
    if (!keysDownRef.current.has(midi)) return;
    releaseNote(midiToName(midi));
    const nextDown = new Set(keysDownRef.current);
    nextDown.delete(midi);
    keysDownRef.current = nextDown;
    setKeysDown(nextDown);
    if (nextDown.size === 0 && capturedRef.current.length <= 1) {
      // a single tapped note, released — nothing to hold onto
      capturedRef.current = [];
      setCaptured([]);
    }
  };
  const toggleBuildMode = () => {
    clearAll();
    setBuildMode(b => !b);
  };
  const clearAll = () => {
    heldKeys.current.clear();
    mouseNoteRef.current = null;
    releaseNotes([...new Set([...capturedRef.current, ...keysDownRef.current])].map(midiToName));
    keysDownRef.current = new Set();
    capturedRef.current = [];
    setKeysDown(new Set());
    setCaptured([]);
  };

  const pitchName = p => noteAt(p, preferFlat).replace('#','♯').replace('b','♭');
  const candidates = useMemo(() => {
    if (captured.length < 2) return [];
    const sorted = [...captured].sort((a,b) => a-b);
    return identifyChord(sorted.map(m => mod12(m)), mod12(sorted[0])).slice(0, 3);
  }, [captured]);

  const commit = (cand) => {
    const voicing = [...capturedRef.current].sort((a, b) => a - b);
    const pick = cand || identifyChord(voicing, voicing[0])[0];
    if (!pick || !onAdd) return;
    onAdd({ ...pick.chord, voicing });
    if (buildModeRef.current) releaseNotes(voicing.map(midiToName));
    capturedRef.current = [];
    setCaptured([]);
  };

  // Computer keyboard IS the piano, always -- like any online piano.
  useEffect(() => {
    const down = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
      const k = e.key.toLowerCase();
      if (k in CAPTURE_KEYMAP) {
        e.preventDefault();
        if (e.repeat) return;
        const midi = octaveBase + CAPTURE_KEYMAP[k];
        if (midi >= PIANO_LOW && midi <= PIANO_HIGH) {
          heldKeys.current.set(e.code || k, midi);
          noteDown(midi);
        }
      } else if (k === 'z') {
        e.preventDefault();
        setOctaveBase(b => Math.max(PIANO_LOW, b - 12));
      } else if (k === 'x') {
        e.preventDefault();
        setOctaveBase(b => Math.min(72, b + 12));
      } else if (k === 'enter' && capturedRef.current.length >= 2) {
        e.preventDefault();
        commit();
      } else if (k === 'escape' && (keysDownRef.current.size > 0 || capturedRef.current.length > 0)) {
        e.preventDefault();
        clearAll();
      }
    };
    const up = (e) => {
      const physical = e.code || e.key.toLowerCase();
      const midi = heldKeys.current.get(physical);
      if (midi == null) return;
      heldKeys.current.delete(physical);
      if (mouseNoteRef.current !== midi && ![...heldKeys.current.values()].includes(midi)) noteUp(midi);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, [octaveBase, onAdd]);

  // Mouse: press-and-hold a key exactly like a keyboard key
  useEffect(() => {
    const globalUp = () => {
      const midi = mouseNoteRef.current;
      mouseNoteRef.current = null;
      if (midi != null && ![...heldKeys.current.values()].includes(midi)) noteUp(midi);
    };
    window.addEventListener('mouseup', globalUp);
    const blur = () => {
      heldKeys.current.clear();
      mouseNoteRef.current = null;
      for (const midi of keysDownRef.current) noteUp(midi);
      if (buildModeRef.current) releaseNotes(capturedRef.current.map(midiToName));
    };
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('mouseup', globalUp);
      window.removeEventListener('blur', blur);
    };
  }, []);
  const mouseDownKey = (midi) => { mouseNoteRef.current = midi; noteDown(midi); };

  // Geometry -- 3 octaves C3-B5, real-piano width ratios
  const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
  const BLACK_AFTER = [
    { afterWhite: 0, pc: 1 }, { afterWhite: 1, pc: 3 }, { afterWhite: 3, pc: 6 },
    { afterWhite: 4, pc: 8 }, { afterWhite: 5, pc: 10 },
  ];
  const whiteKeys = [];
  for (let oct = 0; oct < 3; oct++) {
    WHITE_PCS.forEach(pcv => whiteKeys.push({ midi: PIANO_LOW + oct * 12 + pcv }));
  }
  const blackKeys = [];
  for (let oct = 0; oct < 3; oct++) {
    BLACK_AFTER.forEach(({ afterWhite, pc: pcv }) => {
      blackKeys.push({ midi: PIANO_LOW + oct * 12 + pcv, whiteIdx: oct * 7 + afterWhite });
    });
  }
  const totalWhite = 21;
  const BLACK_W = (100 / totalWhite) * 0.58;
  const WHITE_H = 190, BLACK_H = Math.round(WHITE_H * 0.62);

  const liveOrSticky = keysDown.size > 0 || captured.length > 0 || buildMode;
  const litSet = new Set(litMidi);
  const capturedSet = new Set(captured);
  const keyClass = (midi, pcv) => {
    if (keysDown.has(midi)) return 'cap-held';           // physically down right now
    if (capturedSet.has(midi)) return 'cap-sticky';       // released, but held onto as the captured chord
    if (!liveOrSticky && litSet.has(midi)) return pcv === rootPc ? 'lit' : 'lit-alt'; // app-driven display, only when you're not playing
    return '';
  };
  const keyLabel = (midi) => {
    const off = midi - octaveBase;
    return off >= 0 && off <= 16 ? CAPTURE_KEYLABEL[off] : null;
  };

  return (
    <div className="piano-wrap">
      <div className="piano-head">
        <button
          className={`builder-mode ${buildMode ? 'on' : ''}`}
          onClick={toggleBuildMode}
          title="Latch notes one by one — build a voicing wider than your hands"
        >{buildMode ? 'building — notes latch' : 'build wide chord'}</button>
        <span className="piano-head-hint">
          {buildMode
            ? <>each press toggles a note — span anything, <kbd>Z</kbd>/<kbd>X</kbd> to reach other octaves</>
            : <>play it like a piano — <kbd>Z</kbd>/<kbd>X</kbd> shift octave (C{Math.floor(octaveBase / 12) - 1} under A)</>}
          {candidates.length > 0 && <> · <kbd>↵</kbd> add chord</>}
          {captured.length > 0 && <> · <kbd>esc</kbd> clear</>}
        </span>
        {!samplesReady && <span className="piano-loading">loading real piano…</span>}
      </div>

      <div className="piano-outer" style={{ position: 'relative', height: WHITE_H + 'px', minWidth: '600px' }}>
        <div style={{ display: 'flex', height: WHITE_H + 'px', position: 'relative' }}>
          {whiteKeys.map((k) => (
            <div
              key={k.midi}
              className={`key-w ${keyClass(k.midi, mod12(k.midi))}`}
              style={{ flex: 1, cursor: 'pointer' }}
              onMouseDown={() => mouseDownKey(k.midi)}
              title={midiToName(k.midi)}
            >
              {mod12(k.midi) === 0 && <div className="key-label">C{Math.floor(k.midi / 12) - 1}</div>}
              {keyLabel(k.midi) && <div className="cap-keyhint">{keyLabel(k.midi)}</div>}
            </div>
          ))}
        </div>
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: BLACK_H + 'px', pointerEvents: 'none' }}>
          {blackKeys.map((k) => {
            const leftPct = (k.whiteIdx + 1) * (100 / totalWhite);
            return (
              <div
                key={k.midi}
                className={`key-b ${keyClass(k.midi, mod12(k.midi))}`}
                onMouseDown={() => mouseDownKey(k.midi)}
                title={midiToName(k.midi)}
                style={{
                  position: 'absolute',
                  left: `calc(${leftPct}% - ${BLACK_W / 2}%)`,
                  width: `${BLACK_W}%`, height: BLACK_H + 'px', top: 0,
                  pointerEvents: 'all', cursor: 'pointer',
                }}
              >
                {keyLabel(k.midi) && <div className="cap-keyhint dark">{keyLabel(k.midi)}</div>}
              </div>
            );
          })}
        </div>
      </div>

      {captured.length >= 2 && (() => {
        const sorted = [...captured].sort((a,b)=>a-b);
        const span = sorted[sorted.length-1] - sorted[0];
        const uniquePcs = new Set(sorted.map(m => mod12(m))).size;
        const doubled = sorted.length - uniquePcs;
        const spanStr = span >= 12 ? `${Math.floor(span/12)} oct${span%12 ? ' + ' + (span%12) + ' st' : ''}` : span + ' st';
        return (
          <div className="capture-status">
            <span className="capture-notes">
              holding: {sorted.map(m => midiToName(m)).join(' · ')}
            </span>
            <span className="capture-voicing">
              spans {spanStr}{doubled > 0 ? ` · ${doubled} doubled` : ''} · {uniquePcs === 1 ? 'octaves only' : uniquePcs + ' unique pitches'}
            </span>
            <button className="btn-ghost" onClick={clearAll}>clear (esc)</button>
          </div>
        );
      })()}

      {candidates.length > 0 && (
        <div className="capture-candidates">
          {candidates.map((c, i) => (
            <div key={i} className={`capture-cand ${i === 0 ? 'top' : ''}`} onClick={() => commit(c)}>
              <span className="cand-name">{chordDisplayName(c.chord, preferFlat)}</span>
              {primaryKey && (
                <span className="cand-rn">{romanNumeral(c.chord, primaryKey.tonic, primaryKey.mode)}</span>
              )}
              {c.inversion && <span className="cand-detail">{c.inversion}</span>}
              {c.missing.length > 0 && (
                <span className="cand-detail">no {c.missing.map(pitchName).join(', ')}</span>
              )}
              {c.extra.length > 0 && (
                <span className="cand-detail">plus {c.extra.map(pitchName).join(', ')}</span>
              )}
              <span className="cand-conf">{c.exact ? 'exact notes' : c.missing.length ? 'partial' : 'extra notes'}</span>
              {i === 0 && <span className="cand-enter">\u21b5 adds</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}



export { Piano };
