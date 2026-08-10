
function CircleOfFifths({ primaryKey, aliveKeys, onSelect }) {
  const keys = ['C','G','D','A','E','B','G♭','D♭','A♭','E♭','B♭','F'];
  const keyTonics = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];
  const aliveSet = new Set(aliveKeys.filter(k=>k.mode==='major').map(k=>k.tonic));
  const primaryTonic = primaryKey ? primaryKey.tonic : null;

  const cx = 170, cy = 170, r = 130;

  return (
    <div className="circle-wrap">
      <svg viewBox="0 0 340 340" className="circle-svg">
        <circle cx={cx} cy={cy} r={r+22} fill="none" stroke="var(--rule)" strokeWidth="0.5" opacity="0.3"/>
        <circle cx={cx} cy={cy} r={r-22} fill="none" stroke="var(--rule)" strokeWidth="0.5" opacity="0.3"/>
        {keys.map((k, i) => {
          const angle = (i * 30 - 90) * Math.PI / 180;
          const x = cx + Math.cos(angle) * r;
          const y = cy + Math.sin(angle) * r;
          const tonic = keyTonics[i];
          const isCurrent = primaryTonic === tonic && primaryKey?.mode === 'major';
          const isAlive = aliveSet.has(tonic);
          let cls = 'circle-key';
          if (isCurrent) cls += ' current';
          else if (isAlive) cls += ' possible';
          else cls += ' dead';
          return (
            <g key={i} className={cls} onClick={() => onSelect && onSelect(tonic)}>
              <circle cx={x} cy={y} r="22" fill="var(--paper)" stroke={isCurrent ? 'var(--accent)' : 'var(--rule)'} strokeWidth={isCurrent ? 1.5 : 0.5}/>
              <text x={x} y={y+6} textAnchor="middle">{k}</text>
            </g>
          );
        })}
        <text x={cx} y={cy-4} textAnchor="middle" fontFamily="var(--mono)" fontSize="9" fill="var(--mute)" letterSpacing="0.15em">CIRCLE OF</text>
        <text x={cx} y={cy+10} textAnchor="middle" fontFamily="var(--mono)" fontSize="9" fill="var(--mute)" letterSpacing="0.15em">FIFTHS</text>
      </svg>
    </div>
  );
}

// Chord builder — text input primary, dropdowns secondary


export { CircleOfFifths };
