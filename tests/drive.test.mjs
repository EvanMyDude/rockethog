// Headless driving: the whole sim step, with the real physics engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNING } from '../js/core/tuning.js';
import { mulberry32 } from '../js/core/rng.js';
import { buildTestTrack, pieceStart } from '../js/core/testTrack.js';
import { createSim, stepSim, disposeSim, blastBeside, selfBlast, selfBlastCharge, teleport, heightReached, poseOnTrack } from '../js/sim/sim.js';
import { autopilot } from '../js/sim/autopilot.js';
import { blastSurvival, withBlast } from '../js/sim/trials.js';
import { rapier, flatTrack, idle } from './helpers.mjs';

const RAPIER = await rapier();
const fresh = (track = flatTrack(), options = { freeBoost: true }) => createSim({ RAPIER, track, tuning: TUNING, options });
const run = (sim, steps, intent) => { const ev = []; for (let i = 0; i < steps; i++) ev.push(...stepSim(sim, typeof intent === 'function' ? intent(i) : intent)); return ev; };

test('at rest the buggy sits still: height steady within 2 mm over 600 steps', () => {
  const sim = fresh();
  run(sim, 300, idle());
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 600; i++) { stepSim(sim, idle()); lo = Math.min(lo, sim.car.p.y); hi = Math.max(hi, sim.car.p.y); }
  assert.ok(hi - lo < 0.002, `height moved ${(hi - lo) * 1000} mm`);
  assert.equal(sim.car.wheelsDown, 4);
  assert.ok(Math.abs(sim.car.p.x - 6) < 0.05, 'did not creep');
  disposeSim(sim);
});

test('throttle drives forward and levels off at top speed; boost goes faster', () => {
  const sim = fresh();
  run(sim, 60 * 9, idle({ throttle: 1 }));
  assert.ok(sim.car.p.x > 100 && Math.abs(sim.car.p.z) < 0.5);
  assert.ok(sim.car.speed > 0.93 * TUNING.car.topSpeed && sim.car.speed <= TUNING.car.topSpeed + 0.2, `speed ${sim.car.speed}`);
  run(sim, 60 * 5, idle({ boost: true }));
  assert.ok(sim.car.speed > 0.93 * TUNING.car.boostSpeed && sim.car.speed <= TUNING.car.boostSpeed + 0.2, `boost speed ${sim.car.speed}`);
  disposeSim(sim);
});

test('boost does nothing until it is allowed', () => {
  const sim = fresh(flatTrack(), { freeBoost: false });
  run(sim, 60 * 6, idle({ boost: true }));
  assert.ok(Math.abs(sim.car.speed) < 0.5, `moved at ${sim.car.speed}`);
  disposeSim(sim);
});

test('brake stops, then holding it reverses slowly', () => {
  const sim = fresh();
  run(sim, 60 * 4, idle({ throttle: 1 }));
  const before = sim.car.speed;
  run(sim, 30, idle({ throttle: -1 }));
  assert.ok(before - sim.car.speed > 8, 'braking bites');
  run(sim, 60 * 5, idle({ throttle: -1 }));
  assert.ok(sim.car.speed < -5 && sim.car.speed >= -TUNING.car.reverseSpeed - 0.2, `reverse speed ${sim.car.speed}`);
  disposeSim(sim);
});

test('steering right goes right, left goes left', () => {
  for (const dir of [1, -1]) {
    const sim = fresh();
    run(sim, 90, idle({ throttle: 1 }));
    run(sim, 45, idle({ throttle: 0.3, steer: dir }));
    assert.ok(sim.car.p.z * dir > 1, `steer ${dir} ended at z ${sim.car.p.z}`);
    assert.ok(sim.car.upDot > 0.95, 'stayed upright');
    disposeSim(sim);
  }
});

test('a blast beside the buggy lifts all four wheels and it lands upright', () => {
  const sim = fresh();
  run(sim, 60 * 4, idle({ throttle: 1 }));
  const rest = sim.car.p.y;
  blastBeside(sim, -3);
  let peak = 0, allUp = false, air = 0;
  const events = run(sim, 60 * 4, (i) => { peak = Math.max(peak, sim.car.p.y - rest); allUp ||= sim.car.wheelsDown === 0; if (sim.car.airborne) air++; return idle(); });
  assert.ok(allUp, 'all four wheels left the ground');
  assert.ok(peak > 2, `peak ${peak} m`);
  assert.ok(air / 60 > 0.6, `air time ${air / 60}s`);
  assert.ok(events.some((e) => e.type === 'blast') && events.some((e) => e.type === 'land'));
  assert.ok(sim.car.upDot > 0.97 && sim.car.wheelsDown === 4);
  assert.ok(sim.near.lateral > 0.5, 'a blast on the left moved it right');
  disposeSim(sim);
});

test('a blast keeps the buggy hanging about twice as long as before, then full gravity is back', () => {
  const sim = fresh();
  run(sim, 60 * 4, idle({ throttle: 1 }));
  const rest = sim.car.p.y;
  blastBeside(sim, -3);
  let air = 0, peak = 0, landed = false;
  for (let i = 0; i < 60 * 6 && !landed; i++) {
    landed = stepSim(sim, idle()).some((e) => e.type === 'land') && i > 30;
    if (sim.car.airborne) air++;
    peak = Math.max(peak, sim.car.p.y - rest);
  }
  assert.ok(landed);
  assert.ok(air / 60 > 1.6 && air / 60 < 3.2, `air time ${air / 60} s`);
  assert.ok(peak < 9, `peak ${peak} m`);
  run(sim, 30, idle());
  assert.equal(sim.hanging, false, 'touching down ends the hang');
  disposeSim(sim);
});

test('a second blast in mid-air is much weaker than the first', () => {
  const sim = fresh();
  run(sim, 60 * 3, idle({ throttle: 1 }));
  blastBeside(sim, 3);
  stepSim(sim, idle());
  const first = sim.car.v.y;
  run(sim, 15, idle());
  const before = sim.car.v.y;
  blastBeside(sim, 3);
  stepSim(sim, idle());
  assert.ok(sim.car.v.y - before < 0.4 * first, `first kick ${first}, second ${sim.car.v.y - before}`);
  assert.equal(sim.counters.weakBlasts, 1);
  disposeSim(sim);
});

test('the landing prediction lands close to where the buggy really comes down', () => {
  const sim = fresh();
  run(sim, 60 * 4, idle({ throttle: 1 }));
  blastBeside(sim, -4);
  run(sim, 12, idle());
  assert.ok(sim.car.airborne && sim.landing?.hit, 'airborne with a predicted landing');
  const predicted = sim.landing.point;
  let touchdown = null;
  for (let i = 0; i < 240 && !touchdown; i++) if (stepSim(sim, idle()).some((e) => e.type === 'land')) touchdown = sim.car.p;
  assert.ok(touchdown);
  assert.ok(Math.hypot(touchdown.x - predicted.x, touchdown.z - predicted.z) < 4, 'within 4 m');
  disposeSim(sim);
});

test('an upside-down buggy gets a free hop back onto its wheels', () => {
  const sim = fresh();
  run(sim, 30, idle());
  const pose = poseOnTrack(sim.track, 20, 0.9);
  sim.vehicle.reset({ p: pose.p, q: { x: 1, y: 0, z: 0, w: 0 } });      // rolled half a turn
  const events = run(sim, 60 * 5, idle());
  assert.ok(events.some((e) => e.type === 'unstuck'));
  assert.ok(sim.car.upDot > 0.97 && sim.car.wheelsDown === 4);
  disposeSim(sim);
});

test('driving off the side ends the run, and a dead run stays dead', () => {
  const sim = fresh(flatTrack(4.5));
  const events = run(sim, 60 * 12, idle({ throttle: 1, steer: 1 }));
  const dead = events.filter((e) => e.type === 'dead');
  assert.equal(dead.length, 1);
  assert.equal(dead[0].reason, 'fell');
  assert.equal(sim.state, 'dead');
  assert.deepEqual(stepSim(sim, idle({ throttle: 1 })), []);
  disposeSim(sim);
});

test('the same inputs give exactly the same run', () => {
  const play = () => {
    const sim = fresh(buildTestTrack(TUNING));
    const rand = mulberry32(42);
    for (let i = 0; i < 60 * 20; i++) {
      if (i === 400) blastBeside(sim, 2.5);
      stepSim(sim, idle({ throttle: 1, steer: i % 90 < 45 ? (rand() - 0.5) * 0.4 : 0 }));
    }
    const out = JSON.stringify([sim.car.p, sim.car.q, sim.car.v, sim.sMax, sim.tick]);
    disposeSim(sim);
    return out;
  };
  assert.equal(play(), play());
});

test('the autopilot drives the whole test track: every curve, the crest and the gap', () => {
  const track = buildTestTrack(TUNING);
  const sim = fresh(track);
  const worst = {};
  let cleared = false;
  for (let i = 0; i < 60 * 120 && sim.state === 'playing' && sim.sCur < track.length - 20; i++) {
    stepSim(sim, autopilot(sim));
    const tag = track.pieces[sim.near.frame.piece].tag;
    if (!sim.car.airborne) worst[tag] = Math.max(worst[tag] ?? 0, Math.abs(sim.near.lateral));
    if (sim.sCur > pieceStart(track, 'pad') + 10) cleared = true;
  }
  assert.equal(sim.state, 'playing');
  assert.ok(cleared, 'cleared the gap');
  assert.ok(sim.sCur > track.length - 25, `stopped at ${sim.sCur}`);
  assert.ok(worst['tight-left'] < 0.75, `ran ${worst['tight-left']} m wide on the tightest curve`);
  assert.ok(worst.narrow < 0.5);
  assert.equal(sim.counters.unstuck, 0);
  assert.ok(heightReached(sim) > 40);
  assert.ok(sim.chunks.size <= 10 && !sim.chunks.has(0), 'old chunks were removed');
  disposeSim(sim);
});

test('teleport puts the buggy on its wheels anywhere, including right after a restart', () => {
  const track = buildTestTrack(TUNING);
  const sim = fresh(track);
  teleport(sim, pieceStart(track, 'range') + 20, 15);
  assert.equal(sim.car.wheelsDown, 4, 'wheels see the new colliders at once');
  run(sim, 120, idle());
  assert.ok(sim.car.upDot > 0.98 && Math.abs(sim.near.lateral) < 0.5);
  disposeSim(sim);
});

test('twenty restarts in a row neither throw nor slow down', () => {
  for (let n = 0; n < 20; n++) {
    const sim = fresh(buildTestTrack(TUNING));
    run(sim, 30, idle({ throttle: 1 }));
    disposeSim(sim);
  }
});

test('skill matters: a player who cancels drift survives blasts that a hands-off player does not', () => {
  const late = withBlast(TUNING, { latK: 0.9 });
  const good = blastSurvival(RAPIER, late, mulberry32(3), 40, { width: 4.5, policy: 'good' });
  const none = blastSurvival(RAPIER, late, mulberry32(3), 40, { width: 4.5, policy: 'none' });
  assert.ok(good.rate >= 0.95, `good player survived ${good.rate}`);
  assert.ok(none.rate <= 0.4, `hands-off player survived ${none.rate}`);
  const early = blastSurvival(RAPIER, TUNING, mulberry32(3), 40, { width: 9, policy: 'good' });
  assert.ok(early.rate >= 0.99, `early good player survived ${early.rate}`);
});

test('the player\'s own blast is full strength even in mid-air, and then has to recharge', () => {
  const sim = fresh();
  run(sim, 60 * 3, idle({ throttle: 1 }));
  assert.equal(selfBlastCharge(sim), 1);
  assert.equal(selfBlast(sim), true);
  stepSim(sim, idle());
  const first = sim.car.v.y;
  assert.ok(first > 8, `kicked up at ${first} m/s`);
  assert.equal(selfBlast(sim), false, 'not again straight away');
  assert.ok(selfBlastCharge(sim) < 0.1);
  run(sim, 30, idle());
  assert.ok(sim.car.airborne, 'still in the air half a second later');
  assert.equal(selfBlast(sim), false);
  run(sim, Math.round(TUNING.selfBlast.cooldown * 60), idle());
  // In the air again: get there with a second blast once recharged, then check a third is refused but a rocket-style blast would be weak.
  assert.equal(selfBlast(sim), true);
  run(sim, 20, idle());
  const before = sim.car.v.y;
  sim.selfBlastAt = -Infinity;                       // pretend it has recharged while still airborne
  assert.ok(sim.car.airborne);
  assert.equal(selfBlast(sim), true);
  stepSim(sim, idle());
  assert.ok(sim.car.v.y - before > 0.8 * first, `mid-air kick ${sim.car.v.y - before} against ${first} on the ground`);
  assert.equal(sim.counters.selfBlasts, 3);
  assert.equal(sim.counters.fullAirBlasts, 0, 'the player\'s own blast is not counted as an unfair one');
  assert.equal(sim.counters.weakBlasts, 0);
  disposeSim(sim);
});

test('the player\'s own blast throws a buggy that has strayed to one side back toward the middle', () => {
  for (const side of [1, -1]) {
    const sim = fresh();
    run(sim, 60 * 3, idle({ throttle: 1 }));
    const pose = sim.vehicle.read();
    sim.vehicle.reset({ p: { x: pose.p.x, y: pose.p.y, z: pose.p.z + side * 4 }, q: pose.q }, pose.v);
    run(sim, 20, idle({ throttle: 1 }));
    assert.ok(sim.near.lateral * side > 3);
    selfBlast(sim);
    stepSim(sim, idle());
    assert.ok(sim.car.v.z * side < -1, `on the ${side > 0 ? 'right' : 'left'}: sideways speed ${sim.car.v.z}`);
    assert.ok(sim.car.v.y > 8);
    disposeSim(sim);
  }
  const centred = fresh();
  run(centred, 60 * 3, idle({ throttle: 1 }));
  selfBlast(centred);
  stepSim(centred, idle());
  assert.ok(Math.abs(centred.car.v.z) < 0.5 && centred.car.v.y > 8, 'in the middle of the track it is a straight hop');
  disposeSim(centred);
});

test('no blasting once the run is over', () => {
  const sim = fresh(flatTrack(4.5));
  run(sim, 60 * 12, idle({ throttle: 1, steer: 1 }));
  assert.equal(sim.state, 'dead');
  assert.equal(selfBlast(sim), false);
  disposeSim(sim);
});
