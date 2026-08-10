import React from 'react';
import { chordDisplayName, chordNoteNames, voiceLeadingCost } from '../engine/theory.js';

function VoiceLeading({ chords, preferFlat }) {
  if (chords.length < 2) return null;
  const pairs = [];
  for (let i = 0; i < chords.length - 1; i++) {
    const a = chords[i], b = chords[i+1];
    const cost = voiceLeadingCost(a, b);
    pairs.push({ a, b, cost });
  }
  const totalCost = pairs.reduce((s,p) => s + p.cost.total, 0);

  return (
    <div className="vl-diagram">
      <div style={{display:'flex', gap:'2px', alignItems:'stretch'}}>
        {chords.map((ch, i) => {
          const notes = chordNoteNames(ch, preferFlat);
          const types = ['root','third','fifth','seventh'];
          return (
            <React.Fragment key={i}>
              <div className="vl-chord-col">
                <div className="vl-chord-name">{chordDisplayName(ch, preferFlat)}</div>
                <div className="vl-notes">
                  {notes.map((n, j) => (
                    <div key={j} className={`vl-note ${types[j] || ''}`}>{n}</div>
                  ))}
                </div>
                {i < chords.length - 1 && (
                  <div className="vl-cost">cost {pairs[i].cost.total}</div>
                )}
              </div>
            </React.Fragment>
          );
        })}
      </div>
      <div style={{fontFamily:'var(--mono)', fontSize:'10px', color:'var(--mute)', letterSpacing:'0.12em', marginTop:'14px', textTransform:'uppercase', paddingTop:'12px', borderTop:'1px dashed var(--rule)'}}>
        total voice leading cost — {totalCost} semitones
        <span style={{marginLeft:'14px', fontStyle:'italic', textTransform:'none', letterSpacing:'0.02em', fontFamily:'var(--serif)', fontSize:'12px'}}>
          {totalCost < 6 ? 'exceptionally smooth' : totalCost < 12 ? 'smooth' : totalCost < 20 ? 'moderate' : 'bold movement'}
        </span>
      </div>
    </div>
  );
}

// Circle of fifths


export { VoiceLeading };
