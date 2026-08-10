import { useState } from 'react';
import { QUALITIES, QUALITY_GROUPS, parseChord, pc } from '../engine/theory.js';

function ChordBuilder({ onAdd, onAddMany }) {
  const [root, setRoot] = useState(0);
  const [quality, setQuality] = useState('maj');
  const [bass, setBass] = useState(''); // empty = no slash
  const [typedValue, setTypedValue] = useState('');
  const [parseError, setParseError] = useState(null);
  /* The picker serves people who don't think in chord symbols yet — real,
     but occasional. It appears on demand instead of permanently competing
     with the text field for attention. */
  const [showPicker, setShowPicker] = useState(false);

  const roots = [
    {pc:0, name:'C'},{pc:1, name:'C♯ / D♭'},{pc:2, name:'D'},{pc:3, name:'E♭ / D♯'},
    {pc:4, name:'E'},{pc:5, name:'F'},{pc:6, name:'F♯ / G♭'},{pc:7, name:'G'},
    {pc:8, name:'A♭ / G♯'},{pc:9, name:'A'},{pc:10, name:'B♭ / A♯'},{pc:11, name:'B'},
  ];

  // Parse one or more chords from a string. Accepts space, comma, |, or - separated.
  const parseMultiple = (text) => {
    // Split on whitespace, comma, pipe, but NOT on the slash inside chords.
    // Keep tokens that look like chord-ish (start with A-G).
    const tokens = text.split(/[\s,|]+/).filter(Boolean);
    const parsed = [];
    const failed = [];
    for (const tok of tokens) {
      const c = parseChord(tok);
      if (c) parsed.push(c);
      else failed.push(tok);
    }
    return { parsed, failed };
  };

  const submitTyped = () => {
    if (!typedValue.trim()) return;
    const { parsed, failed } = parseMultiple(typedValue);
    if (parsed.length === 0) {
      setParseError(`couldn't parse "${typedValue.trim()}" — try e.g. Am, F(add9), D/F♯, Eb maj7`);
      return;
    }
    if (parsed.length === 1) {
      onAdd(parsed[0]);
    } else {
      onAddMany ? onAddMany(parsed) : parsed.forEach(p => onAdd(p));
    }
    setTypedValue('');
    setParseError(failed.length > 0
      ? `added ${parsed.length}, but couldn't parse: ${failed.join(', ')}`
      : null);
  };

  const handleKey = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submitTyped();
    }
  };

  const submitPicker = () => {
    const chord = { root, quality };
    if (bass !== '') chord.bass = parseInt(bass, 10);
    onAdd(chord);
  };

  return (
    <div className="builder">
      {/* Primary: text input */}
      <div className="builder-primary">
        <div style={{flex: 1, position: 'relative', display: 'flex', alignItems: 'center'}}>
          <input
            className="type-field-big"
            style={{flex: 1, paddingRight: '40px'}}
            placeholder="type chords — e.g.  Eb  A9  D7sus  D/F♯  Ebmaj7  F(add9)"
            value={typedValue}
            onChange={e => { setTypedValue(e.target.value); setParseError(null); }}
            onKeyDown={handleKey}
          />
          <button
            type="button"
            className="info-tip"
            tabIndex={0}
            aria-label="how to type chords"
            style={{position: 'absolute', right: '10px', top: '50%', transform: 'translateY(-50%)', margin: 0}}
          >i
            <span className="tip-content">
              <strong>Type one chord or many at once.</strong> Separate with spaces, commas, or pipes.
              <br/><br/>
              Sharps with <code>#</code>, flats with <code>b</code>. Slash for bass: <code>D/F#</code>. Parentheses ok: <code>F(add9)</code>.
              <br/><br/>
              Examples: <code>Am7</code>, <code>Cmin7</code>, <code>Eb maj7</code>, <code>D7sus</code>, <code>Bbm/Ab</code>.
            </span>
          </button>
        </div>
        <button className="btn-add-text" onClick={submitTyped} disabled={!typedValue.trim()}>add</button>
      </div>
      {parseError && <div className="builder-error">{parseError}</div>}

      {/* Secondary: dropdown picker, on demand */}
      <button className={`builder-picker-toggle ${showPicker ? 'open' : ''}`} onClick={() => setShowPicker(!showPicker)}>
        {showPicker ? '▴ hide chord picker' : '▾ build a chord from menus instead'}
      </button>
      {showPicker && (
      <div className="builder-secondary">
        <select className="builder-select root" value={root} onChange={e => setRoot(+e.target.value)}>
          {roots.map(r => <option key={r.pc} value={r.pc}>{r.name}</option>)}
        </select>
        <select className="builder-select quality" value={quality} onChange={e => setQuality(e.target.value)}>
          {QUALITY_GROUPS.map(group => (
            <optgroup key={group.label} label={group.label}>
              {group.keys.map(k => {
                const q = QUALITIES[k];
                if (!q) return null;
                const display = q.symbol === '' ? 'major' : q.symbol;
                return <option key={k} value={k}>{display} ({q.name})</option>;
              })}
            </optgroup>
          ))}
        </select>
        <select className="builder-select bass" value={bass} onChange={e => setBass(e.target.value)}>
          <option value="">no slash</option>
          {roots.map(r => <option key={r.pc} value={r.pc}>/ {r.name.split(' / ')[0]}</option>)}
        </select>
        <button className="btn-add-pick" onClick={submitPicker}>add</button>
      </div>
      )}
    </div>
  );
}



export { ChordBuilder };
