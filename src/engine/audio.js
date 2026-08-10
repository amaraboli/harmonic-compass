import * as Tone from 'tone';
import { SEMIS, buildChord } from './theory.js';

/* ----- Instrument: real sampled piano -----
   Salamander Grand Piano samples (the standard Tone.js sample set),
   loaded from CDN. Notes decay naturally like a real piano — a held
   key rings out and dies, it doesn't drone forever. If the samples
   can't load (offline), a synth fallback keeps the app working. */
let piano = null;          // Tone.Sampler once loaded
let pianoReady = false;
let fallbackSynth = null;  // used until/unless samples arrive
let clickSynth = null;

async function initAudio() {
  if (fallbackSynth) return;
  await Tone.start();
  fallbackSynth = new Tone.PolySynth(Tone.Synth, {
    oscillator: { type: 'triangle' },
    envelope: { attack: 0.02, decay: 0.1, sustain: 0.3, release: 1.2 }
  }).toDestination();
  fallbackSynth.volume.value = -10;
  clickSynth = new Tone.Synth({
    oscillator: { type: 'square' },
    envelope: { attack: 0.001, decay: 0.04, sustain: 0, release: 0.04 }
  }).toDestination();
  clickSynth.volume.value = -20;

  // Salamander piano — sampled every third semitone, Tone fills the rest
  const notes = [];
  for (let oct = 1; oct <= 7; oct++) notes.push('A' + oct, 'C' + oct, 'D#' + oct, 'F#' + oct);
  notes.push('A0', 'C8');
  const urls = {};
  notes.forEach(n => { urls[n] = n.replace('#', 's') + '.mp3'; });
  try {
    piano = new Tone.Sampler({
      urls,
      baseUrl: 'https://tonejs.github.io/audio/salamander/',
      release: 1,
      onload: () => { pianoReady = true; window.dispatchEvent(new Event('piano-ready')); }
    }).toDestination();
    piano.volume.value = -4;
  } catch (e) {
    console.warn('sampler failed, staying on synth', e);
  }
}

function instrument() { return (pianoReady && piano) ? piano : fallbackSynth; }

// Play a single note (clickable piano) — decays naturally
async function playNote(noteName, duration='2n') {
  await initAudio();
  instrument().triggerAttackRelease(noteName, duration);
}

// Held notes for chord capture. On a real piano a held key still
// decays — the Sampler does this inherently. As a safety net, held
// notes are force-released after 12s so nothing rings forever even
// on the synth fallback.
const heldTimers = {};
async function attackNote(noteName) {
  await initAudio();
  instrument().triggerAttack(noteName);
  clearTimeout(heldTimers[noteName]);
  heldTimers[noteName] = setTimeout(() => releaseNote(noteName), 12000);
}
function releaseNote(noteName) {
  clearTimeout(heldTimers[noteName]);
  const inst = instrument();
  if (inst) inst.triggerRelease(noteName);
}
function releaseNotes(noteNames) { noteNames.forEach(releaseNote); }

function chordToToneNotes(chord, octave=4) {
  const pitches = buildChord(chord.root, chord.quality);
  const stack = (rootOct) => {
    const out = [];
    let prevPc = pitches[0];
    let currOct = rootOct;
    out.push(SEMIS[pitches[0]] + rootOct);
    for (let i = 1; i < pitches.length; i++) {
      if (pitches[i] < prevPc) currOct++;
      out.push(SEMIS[pitches[i]] + currOct);
      prevPc = pitches[i];
    }
    return { out, topOct: currOct, topPc: prevPc };
  };
  // Wide voicings (13ths on high roots) can climb past B5 — shift the whole
  // chord down an octave so it stays inside the visible keyboard (C3–B5).
  let { out: notes, topOct, topPc } = stack(octave);
  const topMidi = topPc + (topOct + 1) * 12;
  let rootOct = octave;
  if (topMidi > 83 && octave > 3) {
    rootOct = octave - 1;
    notes = stack(rootOct).out;
  }
  // Slash chord: add bass note an octave below the root
  if (chord.bass !== undefined && chord.bass !== null) {
    notes.push(SEMIS[chord.bass] + (rootOct - 1));
  }
  return notes;
}

async function playChord(chord, duration='1n') {
  await initAudio();
  instrument().triggerAttackRelease(chordToToneNotes(chord), duration);
}

// Schedule a progression on the Transport.
// options: { loop, metronome, timeSignature, onStep(i), onDone() }
// Returns total duration in seconds. UI updates ride the Transport via
// Tone.Draw so they stay in sync on every loop pass.
async function playProgression(chords, bpm=80, defaultBeats=null, options={}) {
  await initAudio();
  Tone.Transport.stop();
  Tone.Transport.cancel();
  Tone.Transport.bpm.value = bpm;
  const { loop=false, metronome=false, timeSignature=null, onStep=null, onDone=null } = options;
  const oneBeatSec = 60 / bpm;
  const fallback = 2; // no timing info → every chord = 2 beats
  let cursor = 0;
  const offsets = [];
  for (const ch of chords) {
    const beats = (ch.beats !== undefined && ch.beats !== null)
      ? ch.beats
      : (defaultBeats !== null && defaultBeats !== undefined ? defaultBeats : fallback);
    offsets.push({ start: cursor, dur: beats * oneBeatSec });
    cursor += beats * oneBeatSec;
  }
  const total = cursor;

  chords.forEach((ch, i) => {
    const notes = chordToToneNotes(ch);
    const { start, dur } = offsets[i];
    Tone.Transport.schedule((time) => {
      instrument().triggerAttackRelease(notes, dur * 0.9, time);
      if (onStep) Tone.Draw.schedule(() => onStep(i), time);
    }, start);
  });

  if (metronome) {
    const beatsPerBar = timeSignature ? (parseInt(timeSignature, 10) || 4) : 4;
    const nBeats = Math.round(total / oneBeatSec);
    for (let b = 0; b < nBeats; b++) {
      const accent = b % beatsPerBar === 0;
      Tone.Transport.schedule((time) => {
        clickSynth.triggerAttackRelease(accent ? 'C6' : 'G5', '32n', time, accent ? 0.9 : 0.5);
      }, b * oneBeatSec);
    }
  }

  if (loop) {
    Tone.Transport.loop = true;
    Tone.Transport.loopStart = 0;
    Tone.Transport.loopEnd = total;
  } else {
    Tone.Transport.loop = false;
    Tone.Transport.schedule((time) => {
      if (onDone) Tone.Draw.schedule(() => onDone(), time);
    }, total - 0.01);
  }
  Tone.Transport.start();
  return total;
}

function stopPlayback() {
  Tone.Transport.stop();
  Tone.Transport.cancel();
  Tone.Transport.loop = false;
  if (fallbackSynth) fallbackSynth.releaseAll();
  if (piano && pianoReady) piano.releaseAll();
}



export { attackNote, chordToToneNotes, clickSynth, fallbackSynth, heldTimers, initAudio, instrument, piano, pianoReady, playChord, playNote, playProgression, releaseNote, releaseNotes, stopPlayback };
