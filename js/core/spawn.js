// Where gunners stand. Each chunk of track gets its own seeded stream, so the
// same seed always puts the same gunners in the same places, whatever order
// chunks are built in.

import { mulberry32, deriveSeed } from './rng.js';
import { frameAt } from './track.js';
import { addScaled, flat, UP } from './vec.js';
import { RULES } from './generator.js';
import { tierIndexAt } from './tiers.js';

export const SPAWN = Object.freeze({
  quietStart: RULES.intro + 60,     // no gunner before this distance
  sideMin: 8, sideMax: 18,          // metres beyond the edge of the track
  liftMin: 2, liftMax: 6,           // metres above the track, so rockets come down onto the deck
  clearance: 9,                     // a platform is never this close to any other part of the track
  search: 220,
});

// Returns [{ id, s, side, p, muzzle }] for chunk k.
export function gunnersForChunk(track, k, seed, tuning, difficulty) {
  const { frames, ds } = track;
  const chunkLength = tuning.track.chunkFrames * ds;
  const s0 = k * chunkLength;
  track.ensure?.(s0 + chunkLength + SPAWN.search);
  const rand = mulberry32(deriveSeed(seed, `spawn:${k}`));
  const want = difficulty(frameAt(frames, s0, ds).p.y).gunnersPerChunk;
  const count = Math.floor(want) + (rand() < want % 1 ? 1 : 0);
  const out = [];
  for (let n = 0; n < count; n++) {
    const s = s0 + rand() * chunkLength;
    const side = rand() < 0.5 ? -1 : 1;
    const out1 = SPAWN.sideMin + rand() * (SPAWN.sideMax - SPAWN.sideMin);
    const lift = SPAWN.liftMin + rand() * (SPAWN.liftMax - SPAWN.liftMin);
    if (s < SPAWN.quietStart) continue;
    const f = frameAt(frames, s, ds);
    if (f.gap) continue;
    const p = addScaled(addScaled(f.p, flat(f.right), side * (f.width / 2 + out1)), UP, lift);
    if (!clear(track, p, s)) continue;
    out.push({ id: `${k}:${n}`, s, side, p, muzzle: addScaled(p, UP, 1.9) });
  }
  return out;
}

// True when no other stretch of track passes close to the platform.
function clear(track, p, s) {
  const { frames, ds } = track;
  const lo = Math.max(0, Math.floor((s - SPAWN.search) / ds)), hi = Math.min(frames.length - 1, Math.ceil((s + SPAWN.search) / ds));
  for (let i = lo; i <= hi; i += 4) {
    if (Math.abs(i * ds - s) < 25) continue;                    // its own stretch of track
    const q = frames[i].p;
    if (Math.hypot(q.x - p.x, q.z - p.z) < SPAWN.clearance && Math.abs(q.y - p.y) < 8) return false;
  }
  return true;
}

// Eggs: glowing pickups on risky spots that still have a way back. Either at
// the very edge of the deck, or hanging in the arc of a jump. Only past the gate.
// Returns [{ id, s, p, tier }] for chunk k.
export function eggsForChunk(track, k, seed, tuning, difficulty) {
  const { frames, ds } = track;
  const chunkLength = tuning.track.chunkFrames * ds;
  const s0 = k * chunkLength;
  const rand = mulberry32(deriveSeed(seed, `eggs:${k}`));
  const here = frameAt(frames, s0, ds);
  const roll = rand(), where = rand(), side = rand() < 0.5 ? -1 : 1;
  if (s0 < 120 || roll > difficulty(here.p.y).eggChance) return [];
  const i0 = Math.round(s0 / ds), i1 = Math.min(frames.length - 1, i0 + tuning.track.chunkFrames);
  // A jump in this chunk? Hang the egg over the middle of the gap.
  let a = -1, b = -1;
  for (let i = i0; i <= i1; i++) if (frames[i].gap) { if (a < 0) a = i; b = i; }
  let p, s;
  if (a >= 0) {
    const mid = frames[(a + b) >> 1];
    s = mid.s;
    p = addScaled(mid.p, UP, EGG.overGap);
  } else {
    const f = frames[Math.min(i1, i0 + 4 + Math.floor(where * (tuning.track.chunkFrames - 8)))];
    s = f.s;
    p = addScaled(addScaled(f.p, f.right, side * (f.width / 2 - EGG.fromEdge)), f.up, EGG.aboveDeck);
  }
  // An egg refills the boost, so there are none until the gate has granted it.
  // (gateS is null while the gate is still ahead, and 0 on a run that starts above it.)
  if (track.gateS === null || s <= (track.gateS ?? -1)) return [];
  return [{ id: `egg:${k}`, s, p, tier: tierIndexAt(p.y) }];
}

export const EGG = Object.freeze({ fromEdge: 0.7, aboveDeck: 1.1, overGap: 2.2, reach: 2.5 });

// Obstacles: a solid block at one edge of the deck, on open, fairly straight
// track, never just past a blind crest, always leaving a lane the buggy fits
// through with a metre to spare.
// Returns [{ id, s, side, lateral, p, half, frame }] for chunk k.
export const BLOCK = Object.freeze({ half: Object.freeze({ x: 0.6, y: 0.5, z: 0.6 }), inset: 0.2, from: 400, clearRun: 16, afterCrest: 60 });

export function obstaclesForChunk(track, k, seed, tuning, difficulty) {
  const { frames, pieces, ds } = track;
  const n = tuning.track.chunkFrames;
  const i0 = k * n;
  const rand = mulberry32(deriveSeed(seed, `block:${k}`));
  const roll = rand(), where = rand(), side = rand() < 0.5 ? -1 : 1;
  if (i0 * ds < BLOCK.from || i0 + n >= frames.length || roll > difficulty(frames[i0].p.y).obstacleChance) return [];
  const i = i0 + 8 + Math.floor(where * (n - 16));
  const run = Math.round(BLOCK.clearRun / ds), back = Math.round(BLOCK.afterCrest / ds);
  for (let j = Math.max(0, i - back); j <= Math.min(frames.length - 1, i + run); j++) {
    const f = frames[j];
    if (j >= i - run && (f.noFire || f.gap || f.pad || Math.abs(f.curve) > 1 / 120)) return [];      // only on near-straight track
    if (pieces[f.piece].tag === 'crest-down') return [];
  }
  const f = frames[i];
  const lateral = side * (f.width / 2 - BLOCK.half.z - BLOCK.inset);
  const p = addScaled(addScaled(f.p, f.right, lateral), f.up, BLOCK.half.y);
  return [{ id: `block:${k}`, s: f.s, side, lateral, p, half: BLOCK.half, frame: { fwd: f.fwd, up: f.up, right: f.right, width: f.width } }];
}

// The widest gap left beside an obstacle.
export const laneBeside = (o) => o.frame.width - (BLOCK.half.z * 2 + BLOCK.inset);

