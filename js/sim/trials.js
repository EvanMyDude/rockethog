// Repeatable experiments for tuning and tests: blast the buggy from the side
// and see whether a given kind of player gets it back onto the track.

import { createTrackBuilder } from '../core/track.js';
import { createSim, stepSim, blastBeside, disposeSim } from './sim.js';
import { autopilot } from './autopilot.js';

// One blast. policy is 'good' (cancels drift in the air) or 'none' (hands off in the air).
// Returns { survived, hopped, airTime, peak, maxLateral }.
export function blastTrial(RAPIER, tuning, rand, { width = 9, policy = 'good', speed = null } = {}) {
  const track = createTrackBuilder(tuning, { width });
  track.push({ len: 500, grade: 0.03 });
  const sim = createSim({ RAPIER, track, tuning, options: { freeBoost: true } });
  const drive = { air: policy, maxSpeed: speed ?? 14 + rand() * 14 };
  const warm = Math.round((3 + rand() * 2) / tuning.dt);
  for (let i = 0; i < warm; i++) stepSim(sim, autopilot(sim, drive));

  const side = (rand() < 0.5 ? -1 : 1) * (1.5 + rand() * 4.5);
  blastBeside(sim, side, -2 + rand() * 4);
  const rest = sim.car.p.y - sim.near.frame.p.y;
  let airSteps = 0, peak = 0, maxLateral = 0, settled = 0, hopped = false, survived = false;
  for (let i = 0; i < 10 / tuning.dt; i++) {
    const events = stepSim(sim, autopilot(sim, drive));
    if (events.some((e) => e.type === 'unstuck')) hopped = true;
    if (sim.state === 'dead') break;
    if (sim.car.airborne) airSteps++;
    peak = Math.max(peak, sim.near.height - rest);
    maxLateral = Math.max(maxLateral, Math.abs(sim.near.lateral));
    settled = sim.car.wheelsDown >= 3 && i > 20 ? settled + 1 : 0;
    if (settled > 1 / tuning.dt) { survived = true; break; }
  }
  disposeSim(sim);
  return { survived, hopped, airTime: airSteps * tuning.dt, peak, maxLateral };
}

export function blastSurvival(RAPIER, tuning, rand, n, options) {
  let ok = 0, hops = 0, air = 0, peak = 0;
  for (let i = 0; i < n; i++) {
    const r = blastTrial(RAPIER, tuning, rand, options);
    if (r.survived) ok++;
    if (r.hopped) hops++;
    air += r.airTime; peak += r.peak;
  }
  return { rate: ok / n, hops: hops / n, airTime: air / n, peak: peak / n };
}

export const withBlast = (tuning, over) => ({ ...tuning, blast: { ...tuning.blast, ...over } });
