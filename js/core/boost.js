// The boost meter. Locked at the start of every run; the gate unlocks it full.
// It drains while used (twice as fast in the air), creeps back on the ground,
// and is topped up by boost pads, near misses and eggs.

export const newBoost = (unlocked = false) => ({ unlocked, level: unlocked ? 1 : 0 });

// flags = { using, airborne, grounded, onPad }
export function stepBoost(boost, flags, dt, t) {
  if (!boost.unlocked) return boost;
  let level = boost.level;
  if (flags.onPad) level = 1;
  else if (flags.using) level -= (flags.airborne ? t.drainAir : t.drain) * dt;
  else if (flags.grounded) level += t.refill * dt;
  level = Math.min(1, Math.max(0, level));
  return level === boost.level ? boost : { ...boost, level };
}

export const unlockBoost = (boost) => ({ unlocked: true, level: 1 });
export const creditBoost = (boost, amount) => (boost.unlocked ? { ...boost, level: Math.min(1, boost.level + amount) } : boost);
export const canBoost = (boost) => boost.unlocked && boost.level > 0;
