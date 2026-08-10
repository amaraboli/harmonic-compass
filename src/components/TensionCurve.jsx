import React from 'react';
import { chordDisplayName } from '../engine/theory.js';
import { tensionCurve, describeCurve } from '../engine/tension.js';

/* The shape of a progression, drawn.

   Height is harmonic tension. The three stacked contributions are kept
   visible on hover rather than blended away, because "this chord is
   tense" is much less useful than "this chord is tense because it's
   reaching outside the key," and those are different problems to fix. */

function TensionCurve({ chords, keyForIdx, primaryKey, preferFlat, onSelect, activeIdx }) {
  if (!chords || chords.length < 2) return null;

  const curve = tensionCurve(chords, keyForIdx, primaryKey);
  const pts = curve.points;
  if (!pts.length) return null;

  const W = 760, H = 190;
  const padL = 34, padR = 14, padT = 16, padB = 34;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB;

  const x = i => padL + (pts.length === 1 ? innerW / 2 : (i / (pts.length - 1)) * innerW);
  const y = t => padT + (1 - t) * innerH;

  // Smooth the line a little so it reads as a contour, not a sawtooth.
  const linePath = pts.map((p, i) => {
    const px = x(i), py = y(p.total);
    if (i === 0) return `M ${px} ${py}`;
    const prevX = x(i - 1), prevY = y(pts[i - 1].total);
    const cx = (prevX + px) / 2;
    return `C ${cx} ${prevY}, ${cx} ${py}, ${px} ${py}`;
  }).join(' ');

  const areaPath = `${linePath} L ${x(pts.length - 1)} ${y(0)} L ${x(0)} ${y(0)} Z`;

  const bands = [
    { at: 0.15, label: 'rest' },
    { at: 0.45, label: 'leaning' },
    { at: 0.78, label: 'straining' },
  ];

  return (
    <div className="tension-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="tension-svg" role="img"
           aria-label="Harmonic tension across the progression">
        <defs>
          <linearGradient id="tensionFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Reference bands — the words, not the numbers */}
        {bands.map((b, i) => (
          <g key={i}>
            <line x1={padL} y1={y(b.at)} x2={W - padR} y2={y(b.at)}
                  stroke="var(--line)" strokeWidth="0.75" strokeDasharray="2 4" />
            <text x={4} y={y(b.at) + 3} className="tension-band-label">{b.label}</text>
          </g>
        ))}

        <path d={areaPath} fill="url(#tensionFill)" />
        <path d={linePath} fill="none" stroke="var(--accent)" strokeWidth="1.75"
              strokeLinejoin="round" strokeLinecap="round" />

        {/* Peak marker */}
        {curve.peak && (
          <line x1={x(curve.peak.index)} y1={y(curve.peak.total)}
                x2={x(curve.peak.index)} y2={y(0)}
                stroke="var(--warm)" strokeWidth="1" strokeDasharray="3 3" opacity="0.7" />
        )}

        {pts.map((p, i) => {
          const isPeak = curve.peak && curve.peak.index === i;
          const isActive = activeIdx === i;
          return (
            <g key={i} className="tension-node" onClick={() => onSelect && onSelect(i)}>
              <circle cx={x(i)} cy={y(p.total)} r={isActive ? 5.5 : isPeak ? 4.5 : 3.25}
                      fill={isActive ? 'var(--accent)' : isPeak ? 'var(--warm)' : 'var(--surface)'}
                      stroke={isActive ? 'var(--accent)' : isPeak ? 'var(--warm)' : 'var(--accent)'}
                      strokeWidth="1.5" />
              <title>
                {`${chordDisplayName(chords[i], preferFlat)} — ${p.label}\n`}
                {`function ${p.fn}${p.tritone ? ' · contains a tritone' : ''}\n`}
                {`colour ${Math.round(p.parts.color * 100)}% · outside the key ${Math.round(p.parts.outside * 100)}%`}
              </title>
              <text x={x(i)} y={H - 16} textAnchor="middle"
                    className={`tension-chord-label${isActive ? ' on' : ''}`}>
                {chordDisplayName(chords[i], preferFlat)}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="tension-readout">
        <span className="tension-shape">{describeCurve(curve)}</span>
        {curve.release && (
          <span className="tension-release">
            Biggest release into <strong>{chordDisplayName(chords[curve.release.at], preferFlat)}</strong>
          </span>
        )}
      </div>
    </div>
  );
}

export { TensionCurve };
