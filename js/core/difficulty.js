// How hard the game is at a given height. One smooth curve from 0 to 1 drives
// every number, each between a fixed start and end value, so nothing can run
// away however high the player climbs.

import { lerp, clamp } from './vec.js';

const SCALE = 450;        // metres of climb to get about 63% of the way to the hardest values

// 0 at the start, approaching 1 for ever.
export const ramp = (height) => 1 - Math.exp(-Math.max(0, height) / SCALE);

export function difficultyAt(height) {
  const t = ramp(height);
  return {
    t,
    width: lerp(9.5, 4.5, t),               // track width, metres
    minRadius: lerp(34, 12, t),             // tightest curve
    gradeMin: 0.06, gradeMax: lerp(0.1, 0.12, t),
    gapChance: lerp(0.07, 0.2, t),          // share of features that are a jump
    gapLength: lerp(6, 10, t),
    boostGapShare: lerp(0.35, 0.7, t),      // share of jumps that need boost, once it is unlocked
    hairpinChance: lerp(0.0, 0.14, t),
    bridgeChance: lerp(0.04, 0.14, t),
    obstacleChance: clamp(lerp(-0.5, 0.5, t), 0, 0.5),    // per chunk; none below about 310 m
    gunnersPerChunk: lerp(0.55, 1.7, t),
    fireInterval: lerp(4.2, 1.6, t),        // a gunner's reload time, seconds
    telegraph: lerp(1.0, 0.6, t),           // warning before a shot
    rocketSpeed: lerp(32, 56, t),
    aimError: lerp(4.5, 1.2, t),            // how far a shot may land from its aim point, metres
    rocketCap: Math.round(lerp(1, 6, t)),   // rockets and wind-ups allowed at once
    impactGap: lerp(1.8, 0.6, t),           // least time between two impacts
    latK: lerp(0.5, 0.9, t),                // share of the cancellable sideways blast push that is allowed
    eggChance: 0.3,
  };
}
