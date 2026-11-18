// Whole runs on generated tracks, without gunners: the track is drivable, the
// gate and boost work, and a run can be thrown away and started again cleanly.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNING } from '../js/core/tuning.js';
import { createEndlessTrack } from '../js/core/generator.js';
import { newBoost, stepBoost, unlockBoost, creditBoost, canBoost } from '../js/core/boost.js';
import { newRun, runStep } from '../js/core/run.js';
import { createSim, stepSim, disposeSim, blastBeside, teleport, heightReached } from '../js/sim/sim.js';
import { autopilot } from '../js/sim/autopilot.js';
import { rapier, idle } from './helpers.mjs';

const RAPIER = await rapier();
const ds = TUNING.track.ds;
const simOn = (seed, startHeight = 0, options = { gunners: false }) => createSim({ RAPIER, track: createEndlessTrack(seed, { tuning: TUNING, startHeight }), tuning: TUNING, options });

test('the run state machine: title, play, pause, die, restart', () => {
  let run = newRun();
  assert.equal(run.phase, 'title');
  run = runStep(run, { type: 'pause' });
  assert.equal(run.phase, 'title', 'cannot pause the title');
  run = runStep(run, { type: 'start', seed: 7 });
  assert.deepEqual(run, { phase: 'playing', seed: 7, result: null });
  run = runStep(run, { type: 'blur' });
  assert.equal(run.phase, 'paused');
  assert.equal(runStep(run, { type: 'blur' }).phase, 'paused');
  assert.equal(runStep(run, { type: 'died', result: {} }).phase, 'paused', 'nothing dies while paused');
  run = runStep(run, { type: 'pause' });
  run = runStep(run, { type: 'died', result: { height: 120 } });
  assert.equal(run.phase, 'dead');
  assert.equal(run.result.height, 120);
  assert.equal(runStep(run, { type: 'restart', seed: 8 }).seed, 8);
  assert.equal(runStep(runStep(newRun(), { type: 'start', seed: 1 }), { type: 'restart', seed: 2 }).phase, 'playing', 'R works mid-run');
});

test('the boost meter: locked, unlocked full, drains faster in the air, refills on the ground and on pads', () => {
  const t = TUNING.boost;
  let b = newBoost();
  assert.equal(canBoost(b), false);
  assert.equal(stepBoost(b, { using: true }, 1, t), b, 'locked boost does nothing');
  assert.equal(creditBoost(b, 0.5), b);
  b = unlockBoost(b);
  assert.deepEqual(b, { unlocked: true, level: 1 });
  const ground = stepBoost(b, { using: true, grounded: true }, 1, t), air = stepBoost(b, { using: true, airborne: true }, 1, t);
  assert.ok(1 - air.level > 1.9 * (1 - ground.level));
  let empty = b;
  for (let i = 0; i < 600; i++) empty = stepBoost(empty, { using: true, grounded: true }, 1 / 60, t);
  assert.equal(empty.level, 0);
  assert.equal(canBoost(empty), false);
  assert.ok(stepBoost(empty, { grounded: true }, 1, t).level > 0);
  assert.equal(stepBoost(empty, { airborne: true }, 1, t).level, 0, 'no refill in the air');
  assert.equal(stepBoost(empty, { grounded: true, onPad: true }, 1 / 60, t).level, 1);
  assert.equal(creditBoost({ unlocked: true, level: 0.9 }, 0.5).level, 1);
});

test('the autopilot climbs 3 km of generated track on six seeds: gate, hill and jumps included', () => {
  for (let seed = 1; seed <= 6; seed++) {
    const sim = simOn(seed);
    let unlockedAt = null, most = 0;
    assert.equal(sim.boost.unlocked, false, 'boost is locked at the start of a run');
    while (sim.state === 'playing' && sim.sMax < 3000 && sim.tick < 60 * 400) {
      if (stepSim(sim, autopilot(sim)).some((e) => e.type === 'boostUnlocked')) unlockedAt = sim.tick / 60;
      most = Math.max(most, sim.chunks.size);
    }
    assert.equal(sim.state, 'playing', `seed ${seed} fell at ${sim.sMax.toFixed(0)} m`);
    assert.ok(sim.sMax >= 3000);
    assert.ok(unlockedAt > 35 && unlockedAt < 70, `seed ${seed}: gate reached after ${unlockedAt} s`);
    assert.ok(heightReached(sim) > 120);
    assert.equal(sim.counters.unstuck, 0);
    assert.ok(most <= 11, `at most ${most} chunks alive at once`);
    disposeSim(sim);
  }
});

test('without boost the hill cannot be climbed, and failing it is not fatal', () => {
  for (const seed of [2, 5, 9]) {
    const sim = simOn(seed);
    const hillTop = sim.track.ensure(1600).pieces.find((p) => p.tag === 'hill-pad').s0;
    teleport(sim, sim.track.gateS - 60, 26);
    for (let i = 0; i < 60 * 40; i++) stepSim(sim, autopilot(sim, { boost: false }));
    assert.equal(sim.state, 'playing', `seed ${seed}: died on the hill`);
    assert.ok(sim.sMax < hillTop, `seed ${seed}: got over the hill without boost`);
    assert.ok(sim.boost.unlocked && sim.boost.level === 1, 'the gate still granted boost');
    disposeSim(sim);
  }
});

test('every jump on a track is cleared from a slow start and from a fast one', () => {
  let tried = 0;
  for (const [seed, h] of [[1, 0], [4, 0], [2, 500], [3, 2000]]) {
    const sim = simOn(seed, h);
    sim.track.ensure(2600);
    for (const jump of sim.track.jumps.filter((j) => j.iEnd * ds < 2500)) {
      for (const entry of [10, TUNING.car.topSpeed]) {
        teleport(sim, jump.iStart * ds + 1, entry);
        const done = jump.iLand * ds + 25;
        for (let i = 0; i < 60 * 20 && sim.state === 'playing' && sim.sCur < done; i++) stepSim(sim, autopilot(sim));
        assert.equal(sim.state, 'playing', `seed ${seed} at ${h} m: ${jump.boost ? 'boost ' : ''}jump at ${jump.iLip * ds} m failed from ${entry} m/s`);
        assert.ok(sim.sCur >= done);
        tried++;
      }
    }
    disposeSim(sim);
  }
  assert.ok(tried >= 20, `${tried} jump attempts`);
});

test('a run thrown away in mid-air leaves nothing behind: the next one starts identical to a fresh one', () => {
  const first = simOn(21);
  for (let i = 0; i < 300; i++) stepSim(first, idle({ throttle: 1 }));
  blastBeside(first, 3);
  for (let i = 0; i < 20; i++) stepSim(first, idle());
  assert.ok(first.car.airborne);
  disposeSim(first);
  const again = simOn(21), fresh = simOn(21);
  const snap = (s) => JSON.stringify([s.car.p, s.car.q, s.car.v, s.sCur, s.sMax, s.tick, s.boost, [...s.chunks.keys()]]);
  assert.equal(snap(again), snap(fresh));
  for (let i = 0; i < 200; i++) { stepSim(again, idle({ throttle: 1 })); stepSim(fresh, idle({ throttle: 1 })); }
  assert.equal(snap(again), snap(fresh));
  disposeSim(again); disposeSim(fresh);
});

test('starting high up starts with boost and at that height', () => {
  const sim = simOn(4, 800);
  assert.ok(sim.boost.unlocked);
  assert.ok(Math.abs(heightReached(sim) - 800) < 2);
  disposeSim(sim);
});
