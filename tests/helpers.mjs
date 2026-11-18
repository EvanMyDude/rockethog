// Shared setup for tests that need the physics engine.
import RAPIER from '../vendor/rapier.mjs';
import { TUNING } from '../js/core/tuning.js';
import { createTrackBuilder } from '../js/core/track.js';

let ready = null;
export async function rapier() {
  ready ??= RAPIER.init();
  await ready;
  return RAPIER;
}

export const idle = (over = {}) => ({ throttle: 0, steer: 0, boost: false, horn: false, ...over });

// A long flat straight, wide enough that nothing falls off by accident.
export function flatTrack(width = 30, len = 900, tuning = TUNING) {
  const b = createTrackBuilder(tuning, { width });
  b.push({ len, grade: 0 });
  return b;
}
