// The track is a centreline: a list of frames every `ds` metres, each with a
// position, a right-angled set of axes and a width. Frames are built from
// pieces. A piece only names targets (curve, slope, bank, width); the builder
// blends from the previous piece's values over `easeLength`, so joins are
// smooth without any piece needing to know its neighbours.
//
// Axes: +Y is up. Heading is measured in the ground plane from +X toward +Z,
// so a positive curve turns right. forward x up = right.

import { addScaled, sub, dot, cross, normalize, lerp, smooth, clamp } from './vec.js';

// piece = { len, curve?, grade?, bank?, width?, rail?, gap?, pad?, noFire?, boostZone?, boostPad?, tag? }
//   curve  1 / radius, positive turns right            (default 0)
//   grade  rise per metre travelled                    (default: keep)
//   bank   lean in radians, positive lowers the right  (default: from curve)
//   width  metres                                      (default: keep)

const AUTO_BANK = 4.5;        // bank angle per unit of curve, before the clamp
const MAX_BANK = 0.42;

export function createTrackBuilder(tuning, start = {}) {
  const { ds, easeLength } = tuning.track;
  const state = {
    p: start.p ?? { x: 0, y: start.height ?? 0, z: 0 },
    heading: start.heading ?? 0,
    curve: 0,
    grade: start.grade ?? 0,
    bank: 0,
    width: start.width ?? 9,
  };
  const frames = [];
  const pieces = [];

  function frame(flags, pieceIndex) {
    const pitch = Math.atan(state.grade);
    const ch = Math.cos(state.heading), sh = Math.sin(state.heading);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const fwd = { x: cp * ch, y: sp, z: cp * sh };
    const right0 = { x: -sh, y: 0, z: ch };
    const up0 = cross(right0, fwd);
    const cb = Math.cos(state.bank), sb = Math.sin(state.bank);
    const right = normalize(addScaled({ x: right0.x * cb, y: right0.y * cb, z: right0.z * cb }, up0, -sb));
    const up = normalize(addScaled({ x: up0.x * cb, y: up0.y * cb, z: up0.z * cb }, right0, sb));
    return {
      i: frames.length, s: frames.length * ds, p: { ...state.p }, fwd, right, up,
      width: state.width, curve: state.curve, grade: state.grade, bank: state.bank,
      gap: !!flags.gap, rail: !!flags.rail, pad: !!flags.pad, noFire: !!flags.noFire,
      boostZone: !!flags.boostZone, boostPad: !!flags.boostPad, piece: pieceIndex,
    };
  }

  function push(piece) {
    const from = { curve: state.curve, grade: state.grade, bank: state.bank, width: state.width };
    const curve = piece.curve ?? 0;
    const to = {
      curve,
      grade: piece.grade ?? from.grade,
      bank: piece.bank ?? clamp(curve * AUTO_BANK, -MAX_BANK, MAX_BANK),
      width: piece.width ?? from.width,
    };
    const index = pieces.length;
    pieces.push({ ...piece, s0: Math.max(0, frames.length - 1) * ds });
    if (frames.length === 0) frames.push(frame(piece, index));
    const steps = Math.max(1, Math.round(piece.len / ds));
    const ease = Math.min(easeLength, piece.len);
    for (let n = 1; n <= steps; n++) {
      const k = smooth((n * ds) / ease);
      // Move along the axes of the previous frame, then take up the new values.
      const prev = frames[frames.length - 1];
      state.p = addScaled(prev.p, prev.fwd, ds);
      state.curve = lerp(from.curve, to.curve, k);
      state.grade = lerp(from.grade, to.grade, k);
      state.bank = lerp(from.bank, to.bank, k);
      state.width = lerp(from.width, to.width, k);
      state.heading += state.curve * ds * Math.cos(Math.atan(state.grade));
      frames.push(frame(piece, index));
    }
    return frames.length;
  }

  // A mark remembers where the track ended; rollback removes everything pushed since.
  const mark = () => ({ frames: frames.length, pieces: pieces.length, state: { ...state, p: { ...state.p } } });
  function rollback(m) {
    frames.length = m.frames;
    pieces.length = m.pieces;
    Object.assign(state, m.state, { p: { ...m.state.p } });
  }

  return { frames, pieces, state, push, mark, rollback, ds, get length() { return Math.max(0, frames.length - 1) * ds; } };
}

// A frame-like value at any distance s, blended between its two neighbours.
export function frameAt(frames, s, ds) {
  const x = clamp(s / ds, 0, frames.length - 1);
  const i = Math.min(frames.length - 2, Math.floor(x));
  const t = x - i;
  const a = frames[i], b = frames[i + 1];
  const mix = (u, v) => ({ x: lerp(u.x, v.x, t), y: lerp(u.y, v.y, t), z: lerp(u.z, v.z, t) });
  return {
    s: x * ds, i, p: mix(a.p, b.p),
    fwd: normalize(mix(a.fwd, b.fwd)), right: normalize(mix(a.right, b.right)), up: normalize(mix(a.up, b.up)),
    width: lerp(a.width, b.width, t), curve: lerp(a.curve, b.curve, t), grade: lerp(a.grade, b.grade, t),
    bank: lerp(a.bank, b.bank, t), piece: a.piece,
    gap: a.gap || b.gap, rail: a.rail && b.rail, pad: a.pad, noFire: a.noFire || b.noFire,
    boostZone: a.boostZone, boostPad: a.boostPad,
  };
}

// The centreline point closest to p, searched within `window` metres of hintS.
// Returns its distance along the track, how far p is to the right of it, and
// how far above it.
export function nearestOnTrack(frames, p, hintS, window, ds) {
  const lo = Math.max(0, Math.floor((hintS - window) / ds));
  const hi = Math.min(frames.length - 1, Math.ceil((hintS + window) / ds));
  let best = lo, bestD = Infinity;
  for (let i = lo; i <= hi; i++) {
    const q = frames[i].p;
    const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  const f = frames[best];
  const rel = sub(p, f.p);
  const along = clamp(dot(rel, f.fwd), best > lo ? -ds : 0, best < hi ? ds : 0);
  const s = best * ds + along;
  const at = frameAt(frames, s, ds);
  const off = sub(p, at.p);
  return { s, i: best, lateral: dot(off, at.right), height: dot(off, at.up), dist: Math.sqrt(bestD), frame: at };
}

// Total rise from the first frame to the frame at distance s.
export const heightAt = (frames, s, ds) => frameAt(frames, s, ds).p.y - frames[0].p.y;

