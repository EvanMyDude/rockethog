// Turns a run of frames into triangle arrays: a closed slab for the deck and
// thin slabs for the rails. Positions are relative to the chunk's origin so
// numbers stay small however far the track has climbed.
//
// Each frame contributes four corners, in this order:
//   0 left-top   1 right-top   2 right-bottom   3 left-bottom
// Triangles are wound so their fronts face outward.

import { addScaled, sub } from './vec.js';

// lat(frame) -> [left, right] offsets along frame.right
// vert(frame) -> [top, bottom] offsets along frame.up
// solid(a)   -> true when the segment from frame a to a + 1 exists
export function slabArrays(frames, i0, i1, origin, { lat, vert, solid }) {
  const count = i1 - i0 + 1;
  const vertices = new Float32Array(count * 12);
  for (let n = 0; n < count; n++) {
    const f = frames[i0 + n];
    const [l, r] = lat(f);
    const [t, b] = vert(f);
    const base = sub(f.p, origin);
    const corners = [[l, t], [r, t], [r, b], [l, b]];
    for (let c = 0; c < 4; c++) {
      const q = addScaled(addScaled(base, f.right, corners[c][0]), f.up, corners[c][1]);
      vertices[n * 12 + c * 3] = q.x;
      vertices[n * 12 + c * 3 + 1] = q.y;
      vertices[n * 12 + c * 3 + 2] = q.z;
    }
  }
  const idx = [];
  const exists = (a) => a >= 0 && a < frames.length - 1 && solid(a);
  for (let a = i0; a < i1; a++) {
    if (!solid(a)) continue;
    const A = (a - i0) * 4, B = A + 4;
    idx.push(A, A + 1, B + 1, A, B + 1, B);               // top
    idx.push(A + 3, B + 2, A + 2, A + 3, B + 3, B + 2);   // bottom
    idx.push(A + 1, A + 2, B + 2, A + 1, B + 2, B + 1);   // right side
    idx.push(A, B + 3, A + 3, A, B, B + 3);               // left side
    if (!exists(a - 1)) idx.push(A, A + 2, A + 1, A, A + 3, A + 2);       // open rear end
    if (!exists(a + 1)) idx.push(B, B + 1, B + 2, B, B + 2, B + 3);       // open front end
  }
  return { vertices, indices: new Uint32Array(idx) };
}

export const deckSolid = (frames) => (a) => !frames[a].gap && !frames[a + 1].gap;
export const railSolid = (frames) => (a) => frames[a].rail && frames[a + 1].rail && !frames[a].gap && !frames[a + 1].gap;

// One chunk of track. `overlap` extra segments are added to the collider only,
// so the wheels never meet a seam between two colliders.
export function buildChunk(frames, k, tuning, overlap = 1) {
  const { chunkFrames, thickness, railHeight, railThickness } = tuning.track;
  const i0 = k * chunkFrames;
  if (i0 >= frames.length - 1) return null;
  const drawEnd = Math.min(frames.length - 1, i0 + chunkFrames);
  const i1 = Math.min(frames.length - 1, drawEnd + overlap);
  const origin = { ...frames[i0].p };
  const deck = slabArrays(frames, i0, i1, origin, {
    lat: (f) => [-f.width / 2, f.width / 2],
    vert: () => [0, -thickness],
    solid: deckSolid(frames),
  });
  const isRail = railSolid(frames);
  let hasRail = false;
  for (let a = i0; a < i1 && !hasRail; a++) hasRail = isRail(a);
  const rail = (side) => slabArrays(frames, i0, i1, origin, {
    lat: (f) => (side < 0 ? [-f.width / 2, -f.width / 2 + railThickness] : [f.width / 2 - railThickness, f.width / 2]),
    vert: () => [railHeight, -0.05],
    solid: isRail,
  });
  return { k, i0, i1, drawEnd, origin, deck, rails: hasRail ? [rail(-1), rail(1)] : [] };
}

export const chunkIndexAt = (s, tuning) => Math.floor(s / (tuning.track.chunkFrames * tuning.track.ds));
