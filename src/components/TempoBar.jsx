import { useState } from 'react';

function TempoBar({ timeSignature, defaultBeats, onChange }) {
  const [editing, setEditing] = useState(false);

  const isSet = timeSignature !== null || defaultBeats !== null;

  // Live updates — every change applies immediately. No apply gate:
  // selecting "4" means 4, right away.
  const setTs = (ts) => onChange({ timeSignature: ts || null, defaultBeats });
  const setDb = (db) => onChange({ timeSignature, defaultBeats: db });

  const startEditing = () => {
    // Opening the editor seeds sensible defaults so playback immediately reflects them
    if (!isSet) onChange({ timeSignature: '4/4', defaultBeats: 4 });
    setEditing(true);
  };

  const clear = () => {
    onChange({ timeSignature: null, defaultBeats: null });
    setEditing(false);
  };

  if (!isSet && !editing) {
    return (
      <div className="tempo-bar empty" onClick={startEditing}>
        <span className="tempo-label-main">tempo</span>
        <span className="empty-text">— not set. click to define time signature & beats per chord</span>
        <button className="tempo-set" onClick={(e)=>{ e.stopPropagation(); startEditing(); }}>set</button>
      </div>
    );
  }

  if (editing) {
    return (
      <div className="tempo-bar">
        <span className="tempo-label-main">tempo</span>
        <span className="tempo-label-main" style={{textTransform:'none', letterSpacing:'0.04em', fontStyle:'italic', fontFamily:'var(--serif)', fontSize:'12px'}}>time sig</span>
        <input
          className="tempo-field short"
          value={timeSignature || ''}
          onChange={e=>setTs(e.target.value)}
          placeholder="4/4"
        />
        <span className="tempo-label-main" style={{textTransform:'none', letterSpacing:'0.04em', fontStyle:'italic', fontFamily:'var(--serif)', fontSize:'12px'}}>default beats per chord</span>
        <select
          className="tempo-field short"
          value={defaultBeats === null ? '' : defaultBeats}
          onChange={e=>setDb(e.target.value === '' ? null : parseFloat(e.target.value))}
        >
          <option value={0.5}>½</option>
          <option value={1}>1</option>
          <option value={1.5}>1½</option>
          <option value={2}>2</option>
          <option value={3}>3</option>
          <option value={4}>4</option>
        </select>
        <button className="tempo-set" onClick={()=>setEditing(false)}>done</button>
        <button className="tempo-clear" onClick={clear}>clear all timing</button>
      </div>
    );
  }

  // Display mode (set, not editing)
  const beatLabel = defaultBeats === 0.5 ? '½' : defaultBeats === 1.5 ? '1½' : String(defaultBeats);
  return (
    <div className="tempo-bar">
      <span className="tempo-label-main">tempo</span>
      <span className="reading">
        <strong>{timeSignature || '—'}</strong> · default <strong>{beatLabel}</strong> beat{defaultBeats===1?'':'s'} per chord
      </span>
      <button className="tempo-set" onClick={()=>setEditing(true)}>edit</button>
      <button className="tempo-clear" onClick={clear}>clear</button>
    </div>
  );
}



export { TempoBar };
