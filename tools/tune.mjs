// Prints balance tables.   npm run tune [-- --n 200]
//
// Blast survival: how often a side blast is survived by a player who cancels
// drift in the air, and by one who does nothing. The gap between the two is
// how much skill matters.

import RAPIER from '../vendor/rapier.mjs';
import { TUNING } from '../js/core/tuning.js';
import { mulberry32 } from '../js/core/rng.js';
import { blastSurvival, withBlast } from '../js/sim/trials.js';

const arg = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : fallback; };
const n = arg('n', 150);
await RAPIER.init();

const rows = [
  { label: 'early: 9 m track, sideways push at 50%', width: 9, latK: 0.5 },
  { label: 'mid: 6.5 m track, sideways push at 70%', width: 6.5, latK: 0.7 },
  { label: 'late: 4.5 m track, sideways push at 90%', width: 4.5, latK: 0.9 },
];
const pct = (x) => `${(x * 100).toFixed(0).padStart(3)}%`;
console.log(`Blast survival over ${n} blasts each (speed 14 to 28 m/s, blast 1.5 to 6 m to the side)\n`);
console.log('setting                                    good player   hands off   air time   peak height   free hops');
for (const row of rows) {
  const tuning = withBlast(TUNING, { latK: row.latK });
  const good = blastSurvival(RAPIER, tuning, mulberry32(1), n, { width: row.width, policy: 'good' });
  const none = blastSurvival(RAPIER, tuning, mulberry32(1), n, { width: row.width, policy: 'none' });
  console.log(`${row.label.padEnd(42)} ${pct(good.rate).padStart(11)} ${pct(none.rate).padStart(11)} ${good.airTime.toFixed(2).padStart(9)}s ${good.peak.toFixed(1).padStart(12)}m ${pct(good.hops).padStart(11)}`);
}
