// A simple driver for tests and tuning. On the ground it steers at a point
// ahead on the centreline and slows for curves. In the air it can play one of
// two parts: a good player who cancels sideways drift, or one who does nothing.

import { frameAt } from '../core/track.js';
import { sub, addScaled, dot, flat, clamp, lerp } from '../core/vec.js';

const LATERAL_GRIP = 13;      // sideways acceleration the driver is willing to ask for, m/s²

// options = { air: 'good' | 'none', maxSpeed }
export function autopilot(sim, options = {}) {
  const { track, tuning, car, near } = sim;
  const c = tuning.car;
  const speed = Math.max(0, car.speed);

  if (car.airborne) {
    if (options.air === 'none') return { throttle: 0, steer: 0, boost: false, horn: false };
    // Bang-bang: push against the offset until the remaining drift will just carry the buggy to the centre.
    const y = near.lateral;
    const vy = dot(car.v, flat(near.frame.right));
    const a = tuning.air.drift;
    const sigma = y + (vy * Math.abs(vy)) / (2 * a);
    const steer = Math.abs(sigma) < 0.12 ? clamp(-vy, -1, 1) : -Math.sign(sigma);
    return { throttle: 0, steer, boost: false, horn: false };
  }

  // Pure pursuit: the wheel angle whose circle passes through a point ahead on the centreline.
  const look = frameAt(track.frames, near.s + 3 + 0.3 * speed, track.ds);
  // A block ahead: aim down the open side of the track until it is behind.
  let shift = 0, slowFor = Infinity;
  for (const blocks of sim.obstacles?.values() ?? []) {
    for (const o of blocks) {
      const ahead = o.s - near.s;
      if (ahead > -5 && ahead < 14 + speed * 1.6) { shift = -o.side * (Math.min(o.frame.width, near.frame.width, look.width) / 2 - 1.45); slowFor = 15; }      // keep to the far side of the narrowest part, and take it steady
    }
  }
  const to = sub(addScaled(look.p, look.right, shift), car.p);
  const side = dot(to, car.right), ahead = Math.max(0.1, dot(to, car.fwd));
  const reach = Math.hypot(side, ahead);
  const wheel = Math.atan2(2 * (2 * c.wheelX) * (side / reach), reach);
  const lock = lerp(c.steerSlow, c.steerFast, clamp(speed / c.topSpeed, 0, 1));
  const steer = clamp(wheel / lock, -1, 1);

  // Slow down for the sharpest curve within braking distance.
  let curve = 0;
  for (let d = 0; d <= 12 + speed * 1.4; d += 2) curve = Math.max(curve, Math.abs(frameAt(track.frames, near.s + d, track.ds).curve));
  const safe = Math.min(options.maxSpeed ?? Infinity, slowFor, curve > 1e-4 ? Math.sqrt(LATERAL_GRIP / curve) : Infinity);
  const throttle = speed < safe - 0.5 ? 1 : speed > safe + 1.5 ? -1 : 0;
  // Boost where the track is marked as needing it (the hill, boost jumps), unless told not to.
  const boost = options.boost !== false && near.frame.boostZone && sim.boost.unlocked && sim.boost.level > 0;
  return { throttle, steer, boost, horn: false };
}
