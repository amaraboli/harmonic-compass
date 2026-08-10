import { mod12, SEMIS } from '../engine/theory.js';
import { attackNote, releaseNote } from '../engine/audio.js';

/* ============================================================
   THE REFERENCE KEYBOARD — always C to B, two full octaves.

   Shared by the Reference panel and the Chord Inspector's improv
   suggestions. Fixed C4-B5 window: a piano is only legible from C
   (the 2-then-3 black-key grouping), and two octaves fit any scale
   and any chord voicing up to a 13th.

   Lighting is by MIDI note, not pitch class — exactly one ascending
   pass from the root, no octave echoes.
   ============================================================ */
export const KB_LOW = 60;   // C4
export const KB_HIGH = 83;  // B5
const WHITE_W = 15;
const BLACK_W = 9;
const KB_H = 58;

const isBlackPc = (pc) => [1,3,6,8,10].includes(pc);
const midiToName = (m) => SEMIS[mod12(m)] + (Math.floor(m / 12) - 1);

const KB_WHITES = [];
const KB_BLACKS = [];
{
  let whiteIdx = 0;
  for (let m = KB_LOW; m <= KB_HIGH; m++) {
    const p = mod12(m);
    if (isBlackPc(p)) KB_BLACKS.push({ midi: m, pc: p, leftWhite: whiteIdx - 1 });
    else { KB_WHITES.push({ midi: m, pc: p, idx: whiteIdx }); whiteIdx++; }
  }
}
export const KB_W = KB_WHITES.length * WHITE_W;

/* A 13th chord spans 21 semitones; the keyboard holds 23. Fold anything
   that would run off the top down an octave rather than lose it. */
/* QUALITIES stores chord extensions as pitch classes (a 9th is 2, an 11th
   is 5). On a keyboard that's wrong — the 11th sounds ABOVE the octave.
   Rebuild the true ascending voicing: each note above the one before. */
export function ascendingVoicing(intervals) {
  let prev = -1;
  return intervals.map(iv => {
    let v = iv;
    while (v <= prev) v += 12;
    prev = v;
    return v;
  });
}

export function fitMidi(midi) {
  let m = midi;
  while (m > KB_HIGH) m -= 12;
  return m;
}

export function MiniKeyboard({ litMidi, rootMidi }) {
  const play = (midi) => {
    const name = midiToName(midi);
    attackNote(name);
    setTimeout(() => releaseNote(name), 450);
  };
  return (
    <div className="ref-keys" style={{ width: KB_W, height: KB_H }}>
      {KB_WHITES.map(w => (
        <div
          key={w.midi}
          className={`ref-key white ${litMidi.has(w.midi) ? 'lit' : ''} ${w.midi === rootMidi ? 'root' : ''}`}
          style={{ left: w.idx * WHITE_W, width: WHITE_W, height: KB_H }}
          onClick={() => play(w.midi)}
        />
      ))}
      {KB_BLACKS.map(b => (
        <div
          key={b.midi}
          className={`ref-key black ${litMidi.has(b.midi) ? 'lit' : ''} ${b.midi === rootMidi ? 'root' : ''}`}
          style={{
            left: (b.leftWhite + 1) * WHITE_W - BLACK_W / 2,
            width: BLACK_W,
            height: Math.round(KB_H * 0.62),
          }}
          onClick={() => play(b.midi)}
        />
      ))}
    </div>
  );
}
