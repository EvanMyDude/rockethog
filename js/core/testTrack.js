// The hand-written track for the driving-feel check. It goes through the same
// frame and chunk code the endless generator will use, and contains each thing
// the feel check needs: a wide railed start, a banked curve, a narrow stretch,
// the tightest curve, a crest, a ramp with a gap, and a long blast range.

import { createTrackBuilder } from './track.js';

export const TEST_PIECES = Object.freeze([
  { tag: 'start', len: 70, grade: 0.02, width: 9, rail: true },
  { tag: 'climb', len: 50, grade: 0.09, rail: true },
  { tag: 'sweep-right', len: 62, curve: 1 / 40, grade: 0.06, rail: true },
  { tag: 'narrowing', len: 50, grade: 0.05, width: 4.5 },
  { tag: 'narrow', len: 60, grade: 0.05 },
  { tag: 'tight-left', len: 38, curve: -1 / 14, grade: 0.04, width: 6 },
  { tag: 'widen', len: 40, grade: 0.07, width: 8 },
  { tag: 'crest-up', len: 34, grade: 0.14 },
  { tag: 'crest-down', len: 40, grade: -0.04 },
  { tag: 'run-up', len: 60, grade: 0.0, width: 9, noFire: true },
  { tag: 'ramp', len: 14, grade: 0.22, noFire: true },
  { tag: 'gap', len: 8, grade: -0.2, gap: true, noFire: true },
  { tag: 'pad', len: 50, grade: 0.0, pad: true, noFire: true },
  { tag: 's-right', len: 40, curve: 1 / 30, grade: 0.06 },
  { tag: 's-left', len: 40, curve: -1 / 30, grade: 0.06 },
  { tag: 'range', len: 320, grade: 0.03, width: 9 },
  { tag: 'narrow-range', len: 40, grade: 0.03, width: 4.5 },
  { tag: 'narrow-range', len: 260, grade: 0.03 },
  { tag: 'end-pad', len: 40, grade: 0, width: 14, rail: true },
]);

export function buildTestTrack(tuning) {
  const builder = createTrackBuilder(tuning, { width: 9 });
  for (const piece of TEST_PIECES) builder.push(piece);
  return builder;
}

// Where a named piece starts, in metres along the track.
export function pieceStart(builder, tag, nth = 0) {
  const found = builder.pieces.filter((p) => p.tag === tag)[nth];
  if (!found) throw new Error(`no piece tagged ${tag}`);
  return found.s0;
}
