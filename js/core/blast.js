// What an explosion does to the buggy, as a change of velocity in the track's
// own directions. A raw radial push would be a coin flip on a narrow track, so
// the push is shaped: a large kick upward, a moderate shove along the track,
// and a sideways shove capped at what air drift can cancel before landing.

import { sub, dot, dist, cross, normalize, flat, clamp, UP } from './vec.js';

// blast = { p }                          where the rocket went off
// blast = { p, self? }                   self: the player's own blast, always full strength
// car   = { com, hitPoint?, airborneFor, groundedFor }
// frame = the track frame near the buggy
// t     = tuning.blast, plus { gravity, airDrift }   (gravity: normal gravity; the flight uses gravity x airGravity)
// Returns { up, along, lat, spin, axis, strength } or null when out of range.
export function blastDeltaV(blast, car, frame, t) {
  const k = 1 - dist(blast.p, car.hitPoint ?? car.com) / t.radius;       // linear falloff
  if (k <= 0) return null;
  const weak = !blast.self && (car.airborneFor > 0.15 || car.groundedFor < t.settleTime) ? t.chainScale : 1;
  const away3 = sub(car.com, blast.p);
  const away = flat(away3);
  const up = t.peakUp * k ** (t.upFalloff ?? 1) * weak;
  // The sideways cap is what drift could undo in the flight this kick would
  // give under full gravity. The buggy really hangs longer (airGravity), so
  // all of the extra time is margin for the player, not extra sideways throw.
  const fullGravityTime = (2 * up) / t.gravity;
  const latCap = (t.latK * t.airDrift * fullGravityTime) / (1 + Math.SQRT2);
  const tumble = cross(UP, away);                                        // roll away from the blast
  return {
    up,
    along: dot(away, flat(frame.fwd)) * t.peakAlong * k * weak,
    lat: clamp(dot(away, flat(frame.right)) * t.peakLat * k * weak, -latCap, latCap),
    spin: t.peakSpin * k * weak,
    axis: dot(tumble, tumble) > 1e-6 ? normalize(tumble) : flat(frame.fwd),
    strength: k * weak,
    weakened: weak < 1,
  };
}

// Gravity on the buggy while a blast has it airborne: lighter, so it hangs.
export const hangGravity = (gravity, t) => gravity * (t.airGravity ?? 1);

// The longest a full-strength blast keeps the buggy in the air, seconds.
export const longestBlastFlight = (gravity, t) => (2 * t.peakUp) / hangGravity(gravity, t);
