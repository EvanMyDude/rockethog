// Plays a fixed run and prints its end state on one line. Run it twice: the
// lines must match.   node tools/replay.mjs [seed] [steps]

import RAPIER from '../vendor/rapier.mjs';
import { TUNING } from '../js/core/tuning.js';
import { createEndlessTrack } from '../js/core/generator.js';
import { createSim, stepSim } from '../js/sim/sim.js';
import { autopilot } from '../js/sim/autopilot.js';

const seed = Number(process.argv[2] ?? 12), steps = Number(process.argv[3] ?? 3600);
await RAPIER.init();
const sim = createSim({ RAPIER, track: createEndlessTrack(seed, { tuning: TUNING, startHeight: 150 }), tuning: TUNING });
for (let i = 0; i < steps && sim.state === 'playing'; i++) stepSim(sim, autopilot(sim));
console.log(JSON.stringify([sim.tick, sim.state, sim.car.p, sim.car.q, sim.car.v, sim.sMax, sim.counters]));
