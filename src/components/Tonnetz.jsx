import React from 'react';
import { mod12, LETTERS, LETTER_PCS, noteAt } from '../engine/theory.js';
import { toTriad, neoRiemannianMoves } from '../engine/neoriemannian.js';

/* THE TONNETZ

   A lattice of notes where the two directions are the two intervals that
   build triads:

       right  →  up a fifth
       up     →  up a major third

   That means every small triangle on this grid is a triad — pointing up
   for major, down for minor — and the three ways of flipping a triangle
   across one of its edges are exactly P, L and R. Two notes stay put
   (the shared edge), one moves. The picture IS the theory.

   Note names come from the position rather than the pitch class, which
   is why A♭ and G♯ appear at different places on the grid. They're the
   same key on the piano and genuinely different locations here. */

function latticeName(x, y) {
  // From C at the origin: x fifths (letter +4 each), y major thirds (+2).
  const steps = 4 * x + 2 * y;
  const li = ((steps % 7) + 7) % 7;
  const pcVal = mod12(7 * x + 4 * y);
  let delta = pcVal - LETTER_PCS[li];
  if (delta > 6) delta -= 12;
  if (delta < -6) delta += 12;
  if (Math.abs(delta) > 2) return noteAt(pcVal);
  const acc = delta === -2 ? '𝄫' : delta === -1 ? '♭' : delta === 1 ? '♯' : delta === 2 ? '𝄪' : '';
  return LETTERS[li] + acc;
}

function Tonnetz({ chord, onPick, preferFlat }) {
  const triad = chord ? toTriad(chord) : null;

  const XS = [-3, -2, -1, 0, 1, 2, 3];
  const YS = [1, 0, -1];
  const dx = 88, dy = 76;
  const W = 700, H = 250;
  const originX = W / 2, originY = H / 2;

  const posOf = (x, y) => ({
    px: originX + (x + y / 2) * dx,
    py: originY - y * dy,
  });

  /* Find where the current triad sits. A triad occupies an upward
     triangle {(x,y),(x+1,y),(x,y+1)} if major, or the downward triangle
     next to it if minor. We search the visible window for a placement
     centred as close to the middle as possible. */
  /* A pitch class appears at several lattice points (that's the whole
     point of the grid), so pick the placement nearest the middle rather
     than whichever the loop happens to reach first — otherwise the
     highlight drifts to the edge and reads as an error. */
  let home = null;
  if (triad) {
    let bestD = Infinity;
    for (const y of YS) {
      for (const x of XS) {
        if (mod12(7 * x + 4 * y) !== triad.root) continue;
        const d = x * x + y * y;
        if (d < bestD) { bestD = d; home = { x, y, minor: triad.minor }; }
      }
    }
  }

  const moves = chord ? neoRiemannianMoves(chord, { max: 3 }) : [];
  const destPcs = new Set(moves.map(m => m.chord.root + ':' + m.chord.quality));

  const triadCorners = (x, y, minor) =>
    minor
      // p, p+3, p+7  →  (x,y), (x-1,y+1), (x+1,y)... expressed on the grid:
      ? [{ x, y }, { x: x + 1, y: y - 1 }, { x: x + 1, y }]
      : [{ x, y }, { x: x + 1, y }, { x, y: y + 1 }];

  const cornersToPath = corners =>
    corners.map((c, i) => {
      const { px, py } = posOf(c.x, c.y);
      return `${i === 0 ? 'M' : 'L'} ${px} ${py}`;
    }).join(' ') + ' Z';

  // Every triangle in the window, so the lattice reads as a surface.
  const allTriangles = [];
  for (const y of YS) {
    for (const x of XS) {
      for (const minor of [false, true]) {
        const corners = triadCorners(x, y, minor);
        const rootPc = mod12(7 * x + 4 * y);
        const id = `${x},${y},${minor}`;
        const isHome = home && home.x === x && home.y === y && home.minor === minor;
        const chordId = rootPc + ':' + (minor ? 'min' : 'maj');
        const isDest = !isHome && destPcs.has(chordId);
        allTriangles.push({ id, corners, isHome, isDest, rootPc, minor, x, y });
      }
    }
  }

  return (
    <div className="tonnetz-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="tonnetz-svg" role="img"
           aria-label="Tonnetz lattice showing neighbouring triads">
        {/* Triangles first, so the note dots sit on top */}
        {allTriangles.map(t => (
          <path
            key={t.id}
            d={cornersToPath(t.corners)}
            className={`tonnetz-tri${t.isHome ? ' home' : ''}${t.isDest ? ' dest' : ''}`}
            onClick={() => onPick && onPick({ root: t.rootPc, quality: t.minor ? 'min' : 'maj' })}
          />
        ))}

        {/* Lattice edges */}
        {YS.map(y => XS.map(x => {
          const a = posOf(x, y);
          const b = posOf(x + 1, y);
          const c = posOf(x, y + 1);
          return (
            <g key={`e${x},${y}`} className="tonnetz-edge">
              <line x1={a.px} y1={a.py} x2={b.px} y2={b.py} />
              <line x1={a.px} y1={a.py} x2={c.px} y2={c.py} />
              <line x1={b.px} y1={b.py} x2={c.px} y2={c.py} />
            </g>
          );
        }))}

        {/* Notes */}
        {YS.map(y => XS.map(x => {
          const { px, py } = posOf(x, y);
          const pcVal = mod12(7 * x + 4 * y);
          const inChord = triad &&
            [triad.root, mod12(triad.root + (triad.minor ? 3 : 4)), mod12(triad.root + 7)].includes(pcVal);
          return (
            <g key={`n${x},${y}`}>
              <circle cx={px} cy={py} r="13"
                      className={`tonnetz-node${inChord ? ' lit' : ''}`} />
              <text x={px} y={py + 4} textAnchor="middle"
                    className={`tonnetz-label${inChord ? ' lit' : ''}`}>
                {latticeName(x, y)}
              </text>
            </g>
          );
        }))}
      </svg>
      <div className="tonnetz-legend">
        <span><i className="swatch home" /> where you are</span>
        <span><i className="swatch dest" /> one move away</span>
        <span className="tonnetz-hint">Right is a fifth up, diagonal is a third. Every triangle is a triad — click one to add it.</span>
      </div>
    </div>
  );
}

export { Tonnetz };
