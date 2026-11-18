// Prints balance tables.   npm run tune [-- --n 12] [-- --long]
//
// 1. Blast survival on a straight: a player who cancels drift in the air
//    against one who does nothing. The gap is how much skill matters.
// 2. Whole runs with gunners, started at each tier: how long each kind of
//    player lasts and how busy the sky is.
// 3. Pacing: how long a clean drive takes to reach the gate.
// 4. With --long: a 30 km drive, to show nothing piles up.

import RAPIER from '../vendor/rapier.mjs';
import { TUNING } from '../js/core/tuning.js';
import { mulberry32 } from '../js/core/rng.js';
import { createEndlessTrack } from '../js/core/generator.js';
import { TIERS } from '../js/core/tiers.js';
import { difficultyAt } from '../js/core/difficulty.js';
import { createSim, stepSim, disposeSim, heightReached } from '../js/sim/sim.js';
import { autopilot } from '../js/sim/autopilot.js';
import { blastSurvival, withBlast } from '../js/sim/trials.js';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : fallback; };
const n = arg('n', 10);
await RAPIER.init();
const pct = (x) => `${(x * 100).toFixed(0).padStart(3)}%`;
const median = (xs) => [...xs].sort((a, b) => a - b)[xs.length >> 1];

console.log(`1. Blast survival on a straight (${n * 10} blasts each)\n`);
console.log('setting                                    cancels drift   hands off');
for (const row of [
  { label: 'early: 9 m track, sideways push at 50%', width: 9, latK: 0.5 },
  { label: 'mid: 6.5 m track, sideways push at 70%', width: 6.5, latK: 0.7 },
  { label: 'late: 4.5 m track, sideways push at 90%', width: 4.5, latK: 0.9 },
]) {
  const tuning = withBlast(TUNING, { latK: row.latK });
  const good = blastSurvival(RAPIER, tuning, mulberry32(1), n * 10, { width: row.width, policy: 'good' });
  const none = blastSurvival(RAPIER, tuning, mulberry32(1), n * 10, { width: row.width, policy: 'none' });
  console.log(`${row.label.padEnd(42)} ${pct(good.rate).padStart(13)} ${pct(none.rate).padStart(11)}`);
}

function runs(startHeight, air, cap = 240) {
  const times = [], climbs = [];
  let fired = 0, hits = 0, seconds = 0, unfair = 0;
  for (let seed = 1; seed <= n; seed++) {
    const sim = createSim({ RAPIER, track: createEndlessTrack(seed, { tuning: TUNING, startHeight }), tuning: TUNING });
    while (sim.state === 'playing' && sim.tick < 60 * cap) stepSim(sim, autopilot(sim, { air }));
    const c = sim.counters;
    times.push(sim.tick / 60); climbs.push(heightReached(sim) - startHeight);
    fired += c.rocketsFired; hits += c.hits; seconds += sim.tick / 60;
    unfair += c.fullAirBlasts + c.noFireShots + c.behindShots + c.earlyShots;
    disposeSim(sim);
  }
  return { time: median(times), climb: median(climbs), perMinute: (fired / seconds) * 60, hitRate: hits / Math.max(1, fired), unfair };
}

console.log(`\n2. Whole runs with gunners, ${n} seeds each, capped at 240 s. The autopilot never dodges, so a person should do better.\n`);
console.log('start                 width  rockets/min   cancels drift: lasts, climbs    hands off: lasts   unfair shots');
for (const tier of TIERS) {
  const good = runs(tier.height, 'good'), none = runs(tier.height, 'none');
  const d = difficultyAt(tier.height);
  console.log(`${`${tier.name} (${tier.height} m)`.padEnd(21)} ${d.width.toFixed(1).padStart(5)} ${good.perMinute.toFixed(1).padStart(12)} ${`${good.time.toFixed(0)} s, ${good.climb.toFixed(0)} m`.padStart(30)} ${`${none.time.toFixed(0)} s`.padStart(19)} ${String(good.unfair + none.unfair).padStart(14)}`);
}

console.log('\n3. Pacing: seconds for a clean drive to reach the gate');
const gateTimes = [];
for (let seed = 1; seed <= n; seed++) {
  const sim = createSim({ RAPIER, track: createEndlessTrack(seed, { tuning: TUNING }), tuning: TUNING, options: { gunners: false } });
  while (!sim.boost.unlocked && sim.state === 'playing' && sim.tick < 60 * 200) stepSim(sim, autopilot(sim));
  gateTimes.push(sim.tick / 60);
  disposeSim(sim);
}
console.log(`   median ${median(gateTimes).toFixed(0)} s (fastest ${Math.min(...gateTimes).toFixed(0)}, slowest ${Math.max(...gateTimes).toFixed(0)})`);

if (process.argv.includes('--long')) {
  console.log('\n4. A 30 km drive without gunners');
  const sim = createSim({ RAPIER, track: createEndlessTrack(3, { tuning: TUNING }), tuning: TUNING, options: { gunners: false } });
  let most = 0, worst = 0, total = 0;
  while (sim.state === 'playing' && sim.sMax < 30000 && sim.tick < 60 * 3000) {
    const t0 = performance.now();
    stepSim(sim, autopilot(sim));
    const ms = performance.now() - t0;
    total += ms; worst = Math.max(worst, ms); most = Math.max(most, sim.chunks.size);
  }
  let far = 0;
  for (let i = 0; i < sim.track.frames.length; i += 50) far = Math.max(far, Math.hypot(sim.track.frames[i].p.x, sim.track.frames[i].p.z));
  console.log(`   ${sim.state === 'playing' ? 'finished' : 'FELL'} at ${(sim.sMax / 1000).toFixed(1)} km, ${heightReached(sim).toFixed(0)} m up, after ${(sim.tick / 60 / 60).toFixed(1)} minutes of driving`);
  console.log(`   most chunks alive ${most}; step ${(total / sim.tick).toFixed(3)} ms on average, ${worst.toFixed(1)} ms at worst; furthest from the start ${far.toFixed(0)} m; ${sim.track.stats.forced} forced escapes in ${sim.track.stats.features} features`);
  disposeSim(sim);
}
