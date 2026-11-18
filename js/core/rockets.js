// Rockets are plain data, not physics bodies. Each flies straight at the spot
// its gunner picked and goes off when it gets there, when it meets the deck,
// or when it passes close to the buggy.

import { sub, addScaled, dot, len, dist, scale, normalize } from './vec.js';

export const ROCKET = Object.freeze({ fuse: 2.4, life: 6 });

export function newRocket(id, gunnerId, from, target, flight, normal) {
  const speed = dist(from, target) / Math.max(0.05, flight);
  return { id, gunnerId, p: { ...from }, prev: { ...from }, v: scale(normalize(sub(target, from)), speed), target: { ...target }, normal, age: 0 };
}

// Moves the rocket by dt. Returns null while it is still flying, otherwise
// { point, reason } with reason 'target' | 'deck' | 'fuse' | 'spent'.
//   world = { castSegment(a, b) -> { point } | null, car: { com, v } }
export function stepRocket(r, dt, world) {
  r.age += dt;
  r.prev = { ...r.p };
  const next = addScaled(r.p, r.v, dt);

  // Closest approach to the buggy during this step, in the buggy's own frame.
  const rel = sub(r.p, world.car.com), relV = sub(r.v, world.car.v);
  const speed2 = dot(relV, relV);
  const t = speed2 > 1e-9 ? Math.min(dt, Math.max(0, -dot(rel, relV) / speed2)) : 0;
  if (len(addScaled(rel, relV, t)) < ROCKET.fuse) return { point: addScaled(r.p, r.v, t), reason: 'fuse' };

  if (dist(r.p, r.target) <= len(r.v) * dt) { r.p = { ...r.target }; return { point: { ...r.target }, reason: 'target' }; }
  const hit = world.castSegment(r.p, next);
  if (hit) { r.p = hit.point; return { point: hit.point, reason: 'deck' }; }
  r.p = next;
  return r.age > ROCKET.life ? { point: next, reason: 'spent' } : null;
}
