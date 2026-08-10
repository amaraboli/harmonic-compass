import { useMemo, useState } from 'react';
import {
  SCALE_LIBRARY, CHORD_USAGE, degreeFormula, stepFormula,
  spellScale, bestRootName, bestChordRootName,
} from '../engine/library.js';
import { QUALITIES, QUALITY_GROUPS, chordNoteNames, mod12 } from '../engine/theory.js';
import { MiniKeyboard, ascendingVoicing, fitMidi, KB_LOW } from './RefKeyboard.jsx';

const SCALE_CATEGORIES = [
  { id: 'modes', label: 'The 7 modes' },
  { id: 'pentatonic-blues', label: 'Pentatonic & blues' },
  { id: 'minor-variants', label: 'Harmonic / melodic minor' },
  { id: 'symmetric', label: 'Symmetric' },
  { id: 'bebop', label: 'Bebop' },
];

const ALL_PCS = [0,1,2,3,4,5,6,7,8,9,10,11];

function RootCard({ title, litMidi, rootMidi, notes }) {
  return (
    <div className="ref-mini-card">
      <div className="ref-mini-title">{title}</div>
      <MiniKeyboard litMidi={litMidi} rootMidi={rootMidi} />
      <div className="ref-mini-notes">{notes.join(' \u00b7 ')}</div>
    </div>
  );
}

function ReferencePanel() {
  const [tab, setTab] = useState('scales'); // 'scales' | 'chords'
  const [query, setQuery] = useState('');
  const [selectedScale, setSelectedScale] = useState(SCALE_LIBRARY[0].id);
  const [selectedQuality, setSelectedQuality] = useState('maj');

  const q = query.trim().toLowerCase();
  const filteredScales = useMemo(() => {
    if (!q) return SCALE_LIBRARY;
    return SCALE_LIBRARY.filter(s =>
      s.name.toLowerCase().includes(q) || (s.aka || '').toLowerCase().includes(q)
    );
  }, [q]);
  const filteredQualityKeys = useMemo(() => {
    const all = Object.keys(QUALITIES);
    if (!q) return all;
    return all.filter(k =>
      k.toLowerCase().includes(q) || QUALITIES[k].name.toLowerCase().includes(q)
    );
  }, [q]);

  const scale = SCALE_LIBRARY.find(s => s.id === selectedScale) || SCALE_LIBRARY[0];
  const qual = QUALITIES[selectedQuality];

  // All 12 roots, precomputed — no root picker, no clicking through keys.
  /* One ascending pass from the root, starting at its leftmost position on
     the keyboard. A scale tops out at root+11, so it always fits within the
     two octaves without folding. */
  const scaleCards = useMemo(() => ALL_PCS.map(pc => {
    const rootName = bestRootName(pc, scale.intervals, scale.letterSteps);
    const rootMidi = KB_LOW + pc;
    return {
      pc,
      rootMidi,
      title: `${rootName} ${scale.name}`,
      litMidi: new Set(scale.intervals.map(iv => fitMidi(rootMidi + iv))),
      notes: spellScale(pc, rootName, scale.intervals, scale.letterSteps),
    };
  }), [scale]);

  const chordCards = useMemo(() => ALL_PCS.map(pc => {
    const rootName = bestChordRootName(pc, selectedQuality);
    const rootMidi = KB_LOW + pc;
    const voiced = ascendingVoicing(qual.intervals);
    return {
      pc,
      rootMidi,
      title: `${rootName}${qual.symbol}`,
      litMidi: new Set(voiced.map(v => fitMidi(rootMidi + v))),
      notes: chordNoteNames({ root: pc, quality: selectedQuality, rootName }),
    };
  }), [selectedQuality, qual]);

  const cards = tab === 'scales' ? scaleCards : chordCards;

  return (
    <div className="ref-panel">
      <div className="ref-toolbar">
        <div className="ref-tabs">
          <button className={`ref-tab ${tab==='scales'?'on':''}`} onClick={()=>setTab('scales')}>scales</button>
          <button className={`ref-tab ${tab==='chords'?'on':''}`} onClick={()=>setTab('chords')}>chords</button>
        </div>
        <input
          className="ref-search"
          placeholder={tab === 'scales' ? 'search scales \u2014 e.g. blues, dorian\u2026' : 'search chords \u2014 e.g. m7b5, dominant\u2026'}
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
      </div>

      <div className="ref-body">
        <div className="ref-list">
          {tab === 'scales' ? (
            SCALE_CATEGORIES.map(cat => {
              const items = filteredScales.filter(s => s.category === cat.id);
              if (items.length === 0) return null;
              return (
                <div key={cat.id} className="ref-cat">
                  <div className="ref-cat-label">{cat.label}</div>
                  {items.map(s => (
                    <button
                      key={s.id}
                      className={`ref-item ${selectedScale === s.id ? 'on' : ''}`}
                      onClick={() => setSelectedScale(s.id)}
                    >{s.name}</button>
                  ))}
                </div>
              );
            })
          ) : (
            QUALITY_GROUPS.map(g => {
              const items = g.keys.filter(k => filteredQualityKeys.includes(k));
              if (items.length === 0) return null;
              return (
                <div key={g.label} className="ref-cat">
                  <div className="ref-cat-label">{g.label}</div>
                  {items.map(k => (
                    <button
                      key={k}
                      className={`ref-item ${selectedQuality === k ? 'on' : ''}`}
                      onClick={() => setSelectedQuality(k)}
                    >
                      {QUALITIES[k].symbol || 'maj'}
                      <span className="ref-item-name">{QUALITIES[k].name}</span>
                    </button>
                  ))}
                </div>
              );
            })
          )}
        </div>

        <div className="ref-detail">
          <div className="ref-detail-head">
            <div className="ref-detail-title">{tab === 'scales' ? scale.name : qual.name}</div>
            {tab === 'scales' && scale.aka && <div className="ref-detail-aka">{scale.aka}</div>}
            <div className="ref-formulas">
              <div className="ref-formula-row">
                <span className="ref-formula-label">degrees</span>
                <span className="ref-formula-val">
                  {degreeFormula(tab === 'scales' ? scale.intervals : qual.intervals)}
                </span>
              </div>
              {tab === 'scales' && (
                <div className="ref-formula-row">
                  <span className="ref-formula-label">steps</span>
                  <span className="ref-formula-val steps">{stepFormula(scale.intervals)}</span>
                </div>
              )}
            </div>
            <div className="ref-detail-use">
              {tab === 'scales' ? scale.use : (CHORD_USAGE[selectedQuality] || '')}
            </div>
          </div>

          <div className="ref-mini-grid">
            {cards.map(c => (
              <RootCard
                key={c.pc}
                title={c.title}
                litMidi={c.litMidi}
                rootMidi={c.rootMidi}
                notes={c.notes}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export { ReferencePanel };
