// Gunners, rockets and the rules that keep them fair.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNING } from '../js/core/tuning.js';
import { mulberry32 } from '../js/core/rng.js';
import { createTrackBuilder, frameAt } from '../js/core/track.js';
import { createEndlessTrack } from '../js/core/generator.js';
import { difficultyAt } from '../js/core/difficulty.js';
import { gunnersForChunk, SPAWN } from '../js/core/spawn.js';
import { newGunner, stepGunner, planShot, ENGAGE } from '../js/core/enemy.js';
import { newRocket, stepRocket, ROCKET } from '../js/core/rockets.js';
import { dist } from '../js/core/vec.js';
import { createSim, stepSim, disposeSim, blastBeside, QUIET_START } from '../js/sim/sim.js';
import { autopilot } from '../js/sim/autopilot.js';
import { rapier, idle } from './helpers.mjs';

const RAPIER = await rapier();
const d0 = difficultyAt(0);
const dt = TUNING.dt;

// A straight 600 m track with one stretch marked as needed.
function straight(pieces = [{ len: 600 }]) {
  const b = createTrackBuilder(TUNING, { width: 9 });
  for (const p of pieces) b.push(p);
  return b;
}
const gunnerAt = (track, s) => {
  const f = frameAt(track.frames, s, track.ds);
  const p = { x: f.p.x, y: f.p.y + 4, z: f.p.z + 14 };
  return newGunner({ id: 'g', s, side: 1, p, muzzle: { ...p, y: p.y + 1.9 } });
};
const openDirector = () => ({ canStart: () => true, claim: () => 1, release() {} });
const ctxFor = (track, over = {}) => ({
  car: { s: 100, speed: 20 }, track, d: d0, rand: mulberry32(1), topSpeed: 28, airFollow: TUNING.air.follow,
  quiet: false, director: openDirector(), now: 10, ...over,
});

test('a shot leads the buggy: it lands about where the buggy will be', () => {
  const track = straight();
  const shot = planShot(gunnerAt(track, 160), ctxFor(track));
  assert.ok(shot);
  const expected = 100 + 20 * shot.lead;
  assert.ok(Math.abs(shot.sAim - expected) <= d0.aimError + 1e-9, `aimed at ${shot.sAim}, buggy due at ${expected}`);
  assert.ok(Math.abs(shot.lead - (d0.telegraph + shot.flight)) < 1e-9);
});

test('no shot is planned onto a jump, a quiet stretch or a tight bend', () => {
  const quiet = straight([{ len: 120 }, { len: 80, noFire: true }, { len: 400 }]);
  assert.equal(planShot(gunnerAt(quiet, 170), ctxFor(quiet)), null);
  const gap = straight([{ len: 135 }, { len: 8, gap: true }, { len: 400 }]);
  assert.equal(planShot(gunnerAt(gap, 170), ctxFor(gap)), null);
  const bend = straight([{ len: 120 }, { len: 60, curve: 1 / 25 }, { len: 400 }]);
  assert.equal(planShot(gunnerAt(bend, 150), ctxFor(bend)), null);
  const gentle = straight([{ len: 120 }, { len: 60, curve: 1 / 400 }, { len: 400 }]);
  assert.ok(planShot(gunnerAt(gentle, 150), ctxFor(gentle)), 'a gentle bend is fair game');
});

test('no shot whose hit could throw the buggy into a gap or onto a hairpin before it comes down', () => {
  const flight = { blastFlight: 2 * TUNING.blast.peakUp / (TUNING.gravity * TUNING.blast.airGravity), blastAlong: TUNING.blast.peakAlong };
  const gap = straight([{ len: 200 }, { len: 8, gap: true }, { len: 400 }]);
  assert.ok(planShot(gunnerAt(gap, 160), ctxFor(gap)), 'the gap is past where the buggy is when the rocket lands');
  assert.equal(planShot(gunnerAt(gap, 160), ctxFor(gap, flight)), null, 'but a hit could carry it there');
  const hairpin = straight([{ len: 200 }, { len: 40, curve: 1 / 12 }, { len: 400 }]);
  assert.equal(planShot(gunnerAt(hairpin, 160), ctxFor(hairpin, flight)), null);
  const bend = straight([{ len: 200 }, { len: 60, curve: 1 / 60 }, { len: 400 }]);
  assert.ok(planShot(gunnerAt(bend, 160), ctxFor(bend, flight)), 'a bend the buggy can follow in the air is fair game');
});

test('a gunner too far from where the shot must land does not take it', () => {
  const track = straight();
  assert.equal(planShot(gunnerAt(track, 100 + ENGAGE.reach + 205), ctxFor(track)), null);
});

test('a gunner warns for the whole wind-up, then fires, then reloads', () => {
  const track = straight();
  const g = gunnerAt(track, 160);
  const ctx = ctxFor(track);
  const first = stepGunner(g, ctx, dt);
  assert.equal(first[0].type, 'telegraph');
  assert.ok(first[0].eta > d0.telegraph);
  let fired = null, steps = 0;
  while (!fired && steps < 600) { fired = stepGunner(g, ctx, dt).find((e) => e.type === 'fire') ?? null; steps++; }
  assert.ok(Math.abs(steps * dt - d0.telegraph) < 0.05, `fired after ${steps * dt} s`);
  assert.equal(g.phase, 'reload');
  assert.deepEqual(stepGunner(g, ctx, dt), []);
});

test('a gunner only starts while ahead and in range, never when the buggy is in no state to be shot at', () => {
  const track = straight();
  for (const s of [100 + ENGAGE.nearest - 5, 100 + ENGAGE.farthest + 5, 80]) {
    const g = gunnerAt(track, s);
    assert.deepEqual(stepGunner(g, ctxFor(track), dt), [], `gunner at ${s}`);
    assert.equal(g.phase, 'idle');
  }
  const g = gunnerAt(track, 160);
  assert.deepEqual(stepGunner(g, ctxFor(track, { quiet: true }), dt), []);
});

test('a wind-up is called off if the buggy gets past, and its slot is handed back', () => {
  const track = straight();
  const g = gunnerAt(track, 160);
  let released = 0;
  const director = { canStart: () => true, claim: () => 7, release: (k) => { assert.equal(k, 7); released++; } };
  stepGunner(g, ctxFor(track, { director }), dt);
  assert.equal(g.phase, 'aim');
  const out = stepGunner(g, ctxFor(track, { director, car: { s: 165, speed: 20 } }), dt);
  assert.equal(out[0].type, 'cancel');
  assert.equal(released, 1);
});

test('a gunner waits when the director says the sky is full', () => {
  const track = straight();
  const g = gunnerAt(track, 160);
  assert.deepEqual(stepGunner(g, ctxFor(track, { director: { ...openDirector(), canStart: () => false } }), dt), []);
  assert.equal(g.phase, 'idle');
});

const still = { com: { x: 0, y: 500, z: 0 }, v: { x: 0, y: 0, z: 0 } };
const fly = (r, world) => { let end = null, n = 0; while (!end && n++ < 2000) end = stepRocket(r, dt, world); return end; };

test('a rocket flies straight to its target in the promised time', () => {
  const r = newRocket(1, 'g', { x: 0, y: 10, z: 0 }, { x: 40, y: 0, z: 0 }, 1.5, { x: 0, y: 1, z: 0 });
  const end = fly(r, { castSegment: () => null, car: still });
  assert.equal(end.reason, 'target');
  assert.ok(Math.abs(r.age - 1.5) < 0.03);
  assert.deepEqual(end.point, { x: 40, y: 0, z: 0 });
});

test('a rocket goes off early on the deck, near the buggy, or when spent', () => {
  const make = (flight = 1.5) => newRocket(1, 'g', { x: 0, y: 10, z: 0 }, { x: 40, y: 0, z: 0 }, flight, { x: 0, y: 1, z: 0 });
  const deck = fly(make(), { castSegment: (a, b) => (b.x > 20 ? { point: { x: 20, y: 5, z: 0 } } : null), car: still });
  assert.equal(deck.reason, 'deck');
  const near = fly(make(), { castSegment: () => null, car: { com: { x: 20, y: 5 + ROCKET.fuse * 0.8, z: 0 }, v: { x: 0, y: 0, z: 0 } } });
  assert.equal(near.reason, 'fuse');
  assert.ok(Math.abs(near.point.x - 20) < 2);
  const far = fly(make(), { castSegment: () => null, car: { com: { x: 20, y: 5 + ROCKET.fuse * 1.5, z: 0 }, v: { x: 0, y: 0, z: 0 } } });
  assert.equal(far.reason, 'target');
  const slow = newRocket(2, 'g', { x: 0, y: 0, z: 0 }, { x: 1000, y: 0, z: 0 }, 60, { x: 0, y: 1, z: 0 });
  assert.equal(fly(slow, { castSegment: () => null, car: still }).reason, 'spent');
});

test('gunner platforms are the same for the same seed, keep clear of the track, and leave the opening alone', () => {
  const track = createEndlessTrack(5, { tuning: TUNING }).ensure(3000);
  const all = [];
  for (let k = 0; k < 60; k++) all.push(...gunnersForChunk(track, k, 5, TUNING, difficultyAt));
  const again = [];
  for (let k = 59; k >= 0; k--) again.unshift(...gunnersForChunk(track, k, 5, TUNING, difficultyAt));
  assert.deepEqual(all, again, 'order of building does not matter');
  assert.ok(all.length > 20, `${all.length} gunners in 2.4 km`);
  for (const g of all) {
    assert.ok(g.s >= SPAWN.quietStart);
    const f = frameAt(track.frames, g.s, track.ds);
    const out = Math.hypot(g.p.x - f.p.x, g.p.z - f.p.z);
    assert.ok(out > f.width / 2 + SPAWN.sideMin - 0.5 && out < f.width / 2 + SPAWN.sideMax + 0.5, `platform ${out} m from the centre line`);
    assert.ok(g.p.y - f.p.y >= SPAWN.liftMin - 0.01, 'above the deck');
    for (let i = 0; i < track.frames.length && i * track.ds < 3000; i += 6) {
      if (Math.abs(i * track.ds - g.s) < 25) continue;
      const q = track.frames[i].p;
      assert.ok(Math.hypot(q.x - g.p.x, q.z - g.p.z) >= SPAWN.clearance || Math.abs(q.y - g.p.y) >= 8, 'no track runs through a platform');
    }
  }
});

const liveSim = (seed, startHeight = 0) => createSim({ RAPIER, track: createEndlessTrack(seed, { tuning: TUNING, startHeight }), tuning: TUNING });

test('over ten runs the fairness counters stay at zero and the sky never holds more rockets than allowed', () => {
  let fired = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const sim = liveSim(seed, seed % 2 ? 0 : 350);
    let lastImpact = -Infinity;
    while (sim.state === 'playing' && sim.tick < 60 * 100) {
      const cap = difficultyAt(sim.near.frame.p.y).rocketCap;
      const events = stepSim(sim, autopilot(sim));
      assert.ok(sim.scheduled.size <= cap + 1, `${sim.scheduled.size} shots in play with a cap of ${cap}`);
      for (const e of events) {
        if (e.type === 'fire') assert.ok(sim.time - sim.movedAt >= QUIET_START, 'no rocket in the first seconds');
        if (e.type === 'rocketEnd' && e.reason === 'target') { assert.ok(sim.time - lastImpact > 0.5, 'impacts are spaced out'); lastImpact = sim.time; }
      }
    }
    const c = sim.counters;
    assert.deepEqual([c.fullAirBlasts, c.noFireShots, c.behindShots, c.earlyShots], [0, 0, 0, 0], `seed ${seed}`);
    fired += c.rocketsFired;
    disposeSim(sim);
  }
  assert.ok(fired > 100, `${fired} rockets fired`);
});

test('with real gunners, a player who cancels drift outlasts one who does nothing', () => {
  const lasted = (air) => {
    let total = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const sim = liveSim(seed, 300);
      while (sim.state === 'playing' && sim.tick < 60 * 150) stepSim(sim, autopilot(sim, { air }));
      total += sim.tick / 60;
      disposeSim(sim);
    }
    return total / 8;
  };
  const good = lasted('good'), none = lasted('none');
  assert.ok(good > 2.5 * none, `drift-cancelling ${good.toFixed(0)} s, hands-off ${none.toFixed(0)} s`);
});

test('a blast just out of range is a near miss and tops up the boost', () => {
  const sim = liveSim(3, 400);
  for (let i = 0; i < 120; i++) stepSim(sim, idle());
  sim.boost = { unlocked: true, level: 0.2 };
  blastBeside(sim, TUNING.blast.radius * 1.4);
  const events = stepSim(sim, idle());
  assert.ok(events.some((e) => e.type === 'nearMiss'));
  assert.ok(Math.abs(sim.boost.level - (0.2 + TUNING.boost.nearMiss)) < 0.02);
  assert.equal(sim.counters.blasts, 0);
  disposeSim(sim);
});

test('the same seed with gunners plays out identically twice', () => {
  const play = () => {
    const sim = liveSim(12, 200);
    for (let i = 0; i < 60 * 40 && sim.state === 'playing'; i++) stepSim(sim, autopilot(sim));
    const out = JSON.stringify([sim.car.p, sim.tick, sim.counters, sim.rockets.map((r) => r.p)]);
    disposeSim(sim);
    return out;
  };
  assert.equal(play(), play());
});

test('a 3,600-step run with gunners ends in exactly the same state in two separate processes', async () => {
  const { execFileSync } = await import('node:child_process');
  const { fileURLToPath } = await import('node:url');
  const script = fileURLToPath(new URL('../tools/replay.mjs', import.meta.url));
  const once = execFileSync(process.execPath, [script, '12', '3600'], { encoding: 'utf8' });
  const twice = execFileSync(process.execPath, [script, '12', '3600'], { encoding: 'utf8' });
  assert.ok(once.length > 50);
  assert.equal(once, twice);
});
