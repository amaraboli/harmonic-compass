import { SEMIS, chordMidiNotes, effectiveBeats } from './theory.js';

/* ============================================================
   MIDI EXPORT — minimal standard MIDI file (format 0) writer
   ============================================================ */

function noteNameToMidi(name) {
  // e.g. "C#4" → 61. Names come from chordToToneNotes (sharps only).
  const m = name.match(/^([A-G]#?)(-?\d+)$/);
  if (!m) return null;
  return SEMIS.indexOf(m[1]) + (parseInt(m[2], 10) + 1) * 12;
}

function vlq(n) {
  // variable-length quantity encoding
  const bytes = [n & 0x7f];
  n >>= 7;
  while (n > 0) { bytes.unshift((n & 0x7f) | 0x80); n >>= 7; }
  return bytes;
}

function midiBytes(chords, bpm, defaultBeats) {
  const TPQ = 480; // ticks per quarter note
  const fallback = 2;
  const events = []; // { tick, data: [status, ...] }
  let tick = 0;
  for (const ch of chords) {
    const beats = effectiveBeats(ch, defaultBeats) ?? fallback;
    const durTicks = Math.round(beats * TPQ);
    const notes = chordMidiNotes(ch);
    notes.forEach(n => events.push({ tick, data: [0x90, n, 80] }));
    notes.forEach(n => events.push({ tick: tick + durTicks, data: [0x80, n, 0] }));
    tick += durTicks;
  }
  events.sort((a, b) => a.tick - b.tick || a.data[0] - b.data[0]); // note-offs before note-ons at same tick

  const track = [];
  // tempo meta event: microseconds per quarter
  const uspq = Math.round(60000000 / bpm);
  track.push(0x00, 0xff, 0x51, 0x03, (uspq >> 16) & 0xff, (uspq >> 8) & 0xff, uspq & 0xff);
  let lastTick = 0;
  for (const e of events) {
    track.push(...vlq(e.tick - lastTick), ...e.data);
    lastTick = e.tick;
  }
  track.push(0x00, 0xff, 0x2f, 0x00); // end of track

  const be16 = (n) => [(n >> 8) & 0xff, n & 0xff];
  const be32 = (n) => [(n >> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
  const bytes = [
    0x4d, 0x54, 0x68, 0x64, ...be32(6), ...be16(0), ...be16(1), ...be16(TPQ), // MThd
    0x4d, 0x54, 0x72, 0x6b, ...be32(track.length), ...track,                  // MTrk
  ];
  return new Uint8Array(bytes);
}

function exportMIDI(chords, bpm, defaultBeats, filename='harmonic-compass') {
  const blob = new Blob([midiBytes(chords, bpm, defaultBeats)], { type: 'audio/midi' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.mid`;
  a.click();
  URL.revokeObjectURL(url);
}



export { exportMIDI, midiBytes, noteNameToMidi, vlq };
