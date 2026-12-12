// The background tune as plain data, and the rules for how loud each layer
// is. No Web Audio here (js/music.js plays it), so all of it can be tested.
//
// One original 8-bar loop in A minor on an eighth-note grid. Four layers:
//   bed    soft chords, always on
//   pulse  a driving bass line, as things heat up
//   drums  kick, snare and hats, when it is busy
//   lead   a melody on top, at the peak
// One number, intensity from 0 to 1, fades the layers in and out.

import { clamp, smooth } from './vec.js';

export const SONG = Object.freeze({
  bpm: 116,
  stepsPerBar: 8,                                   // eighth notes
  bars: 8,
  // Bar by bar: the chord the bed plays (MIDI notes) and the bass root.
  chords: [
    { name: 'Am', notes: [57, 60, 64], root: 45 },
    { name: 'F', notes: [57, 60, 65], root: 41 },
    { name: 'C', notes: [55, 60, 64], root: 48 },
    { name: 'G', notes: [55, 59, 62], root: 43 },
    { name: 'Am', notes: [57, 60, 64], root: 45 },
    { name: 'F', notes: [57, 60, 65], root: 41 },
    { name: 'G', notes: [55, 59, 62], root: 43 },
    { name: 'E', notes: [56, 59, 64], root: 40 },
  ],
  // Within each bar: the bass line as octaves above the root (null rests), and the drums.
  bass: [0, 0, 12, 0, 0, 0, 12, 0],
  kick: 'x...x...',
  snare: '..x...x.',
  hat: '.x.x.x.x',
  // [step in the loop, MIDI note, length in steps]
  lead: [
    [0, 76, 3], [3, 72, 1], [4, 74, 2], [6, 76, 2],
    [8, 77, 3], [11, 76, 1], [12, 72, 4],
    [16, 79, 3], [19, 76, 1], [20, 74, 2], [22, 72, 2],
    [24, 74, 6], [30, 71, 2],
    [32, 76, 3], [35, 72, 1], [36, 74, 2], [38, 76, 2],
    [40, 81, 3], [43, 79, 1], [44, 77, 2], [46, 76, 2],
    [48, 74, 3], [51, 76, 1], [52, 79, 4],
    [56, 80, 4], [60, 76, 4],
  ],
});

export const LAYERS = Object.freeze(['bed', 'pulse', 'drums', 'lead']);
export const loopSteps = (song = SONG) => song.stepsPerBar * song.bars;
export const stepSeconds = (song = SONG) => 60 / song.bpm / 2;
export const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);

// Every note that starts on one step of the loop (wrapped), as
//   { layer, kind, midi?, steps }   kind: 'pad' | 'bass' | 'kick' | 'snare' | 'hat' | 'lead'
export function notesAt(step, song = SONG) {
  const n = loopSteps(song);
  const s = ((step % n) + n) % n;
  const bar = Math.floor(s / song.stepsPerBar), beat = s % song.stepsPerBar;
  const chord = song.chords[bar];
  const out = [];
  if (beat === 0) for (const midi of chord.notes) out.push({ layer: 'bed', kind: 'pad', midi, steps: song.stepsPerBar });
  const up = song.bass[beat];
  if (up != null) out.push({ layer: 'pulse', kind: 'bass', midi: chord.root + up, steps: 1 });
  for (const kind of ['kick', 'snare', 'hat']) if (song[kind][beat] === 'x') out.push({ layer: 'drums', kind, steps: 1 });
  for (const [at, midi, steps] of song.lead) if (at === s) out.push({ layer: 'lead', kind: 'lead', midi, steps });
  return out;
}

// How tense the moment is, 0 to 1, from what the sim already knows.
//   playing   a run is live (the title and results screens sit at zero)
//   ramp      how hard the current height is, 0 to 1 (difficulty's ramp)
//   threats   rockets being aimed or in flight
//   hanging   a blast has the buggy in the air
//   t         tuning.music
export function musicIntensity({ playing, ramp, threats, hanging }, t) {
  if (!playing) return 0;
  return clamp(t.base + t.height * ramp + t.threat * Math.min(1, threats / t.threatsFull) + (hanging ? t.hang : 0), 0, 1);
}

// Follows the target quickly on the way up and slowly on the way down, so
// the music swells with a fight and lingers a little after it.
export function smoothIntensity(current, target, dt, t) {
  const tau = target > current ? t.rise : t.fall;
  return current + (target - current) * (1 - Math.exp(-dt / tau));
}

// How loud each layer is, 0 to 1, at a given intensity. The bed never fades
// out; each other layer fades in across its own band of intensity.
export function layerLevels(intensity, t) {
  const band = ([from, to]) => smooth((intensity - from) / (to - from));
  return {
    bed: t.bedFloor + (1 - t.bedFloor) * clamp(intensity / t.bands.pulse[0], 0, 1),
    pulse: band(t.bands.pulse),
    drums: band(t.bands.drums),
    lead: band(t.bands.lead),
  };
}
