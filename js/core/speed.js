// The buggy's speed along the track as a one-line model: engine pull that
// fades toward the speed cap, minus the pull of the slope. Used to decide
// whether a jump is fair, without running the physics.

// Speed on reaching frame i1, having entered frame i0 at vEntry.
export function speedAt(frames, i0, i1, vEntry, { boost = false, gravity, car, ds, effort = 0.9 }) {
  const cap = boost ? car.boostSpeed : car.topSpeed;
  const pull = (car.engineAccel + (boost ? car.boostAccel : 0)) * effort;
  let v2 = vEntry * vEntry;
  for (let i = i0; i < i1; i++) {
    const v = Math.sqrt(v2);
    const slope = gravity * Math.sin(Math.atan(frames[i].grade));
    const a = pull * Math.max(0, 1 - v / cap) - slope;
    v2 = Math.max(0.25, v2 + 2 * a * ds);
  }
  return Math.sqrt(v2);
}
