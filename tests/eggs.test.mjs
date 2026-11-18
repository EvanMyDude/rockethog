// Eggs and what they unlock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNING } from '../js/core/tuning.js';
import { createEndlessTrack } from '../js/core/generator.js';
import { difficultyAt } from '../js/core/difficulty.js';
import { eggsForChunk, EGG } from '../js/core/spawn.js';
import { frameAt } from '../js/core/track.js';
import { ITEMS, SLOTS, grantEgg, nextUnlock, equip, cycleSlot, lookOf, itemById } from '../js/core/unlocks.js';
import { TIERS } from '../js/core/tiers.js';
import { emptySave, loadSave, writeSave } from '../js/save.js';
import { createSim, stepSim, disposeSim, teleport } from '../js/sim/sim.js';
import { autopilot } from '../js/sim/autopilot.js';
import { dot, sub } from '../js/core/vec.js';
import { rapier } from './helpers.mjs';

const RAPIER = await rapier();

test('every tier has something to unlock, ids are unique, and every item sits in a known slot', () => {
  assert.equal(new Set(ITEMS.map((i) => i.id)).size, ITEMS.length);
  for (let t = 0; t < TIERS.length; t++) assert.ok(ITEMS.some((i) => i.tier === t), `tier ${t} has an unlock`);
  for (const item of ITEMS) assert.ok(SLOTS.includes(item.slot));
});

test('an egg grants the next locked item of its own tier, then just counts once the tier is used up', () => {
  let save = emptySave();
  const tier3 = ITEMS.filter((i) => i.tier === 3);
  for (const expected of tier3) {
    assert.equal(nextUnlock(save, 3).id, expected.id);
    const got = grantEgg(save, 3);
    assert.equal(got.item.id, expected.id);
    save = got.save;
  }
  const spent = grantEgg(save, 3);
  assert.equal(spent.item, null);
  assert.equal(spent.save.eggs, tier3.length + 1);
  assert.equal(spent.save.unlocked.length, tier3.length);
  assert.equal(grantEgg(emptySave(), 99).item.tier, TIERS.length - 1, 'past the last tier, the last list is used');
});

test('only owned items can be put on, and a slot cycles through default and owned items', () => {
  let save = grantEgg(grantEgg(emptySave(), 0).save, 1).save;           // Tomato paint, Mint paint
  assert.equal(equip(save, 'paint', 'paint-gold'), save, 'not owned');
  assert.equal(equip(save, 'horn', 'paint-tomato'), save, 'wrong slot');
  save = cycleSlot(save, 'paint');
  assert.equal(save.equipped.paint, 'paint-tomato');
  save = cycleSlot(save, 'paint');
  assert.equal(save.equipped.paint, 'paint-mint');
  save = cycleSlot(save, 'paint');
  assert.equal(save.equipped.paint, undefined, 'back to the default');
  assert.equal(lookOf(equip(save, 'paint', 'paint-mint')).paint, itemById('paint-mint').value);
});

test('an unlock survives being saved and loaded, and what was put on stays on', () => {
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  let save = grantEgg(emptySave(), 0).save;
  save = equip(save, 'paint', 'paint-tomato');
  writeSave(save, storage);
  assert.deepEqual(loadSave(storage), save);
});

test('eggs are the same for the same seed, and each sits within reach of the track', () => {
  const track = createEndlessTrack(8, { tuning: TUNING }).ensure(4200);
  const eggs = [];
  for (let k = 0; k < 100; k++) eggs.push(...eggsForChunk(track, k, 8, TUNING, difficultyAt));
  const again = [];
  for (let k = 0; k < 100; k++) again.push(...eggsForChunk(track, k, 8, TUNING, difficultyAt));
  assert.deepEqual(eggs, again);
  assert.ok(eggs.length > 8 && eggs.length < 60, `${eggs.length} eggs in 4 km`);
  let overGap = 0;
  for (const egg of eggs) {
    const f = frameAt(track.frames, egg.s, track.ds);
    const off = sub(egg.p, f.p);
    assert.ok(egg.s > track.gateS, 'only past the gate, where boost is unlocked');
    if (f.gap) { overGap++; assert.ok(off.y > 1 && off.y < 3 && Math.abs(dot(off, f.right)) < 0.5, 'in the arc of the jump'); }
    else {
      assert.ok(Math.abs(dot(off, f.right)) <= f.width / 2 - EGG.fromEdge + 0.01, 'over the deck, not past the edge');
      assert.ok(Math.abs(dot(off, f.right)) >= f.width / 2 - EGG.fromEdge - 0.5, 'right at the edge, where it is risky');
    }
  }
  assert.ok(overGap >= 1, 'at least one egg hangs over a jump');
});

test('no egg appears before the gate, because an egg is a boost refill and boost is still locked', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const track = createEndlessTrack(seed, { tuning: TUNING }).ensure(700);
    assert.equal(track.gateS, null, 'the gate is still ahead at 700 m');
    for (let k = 0; k < 16; k++) assert.deepEqual(eggsForChunk(track, k, seed, TUNING, difficultyAt), [], `seed ${seed} chunk ${k}, gate not built yet`);
    track.ensure(2600);
    const eggs = [];
    for (let k = 0; k < 60; k++) eggs.push(...eggsForChunk(track, k, seed, TUNING, difficultyAt));
    assert.ok(eggs.length > 0, `seed ${seed} has eggs after the gate`);
    for (const egg of eggs) assert.ok(egg.s > track.gateS, `seed ${seed}: egg at ${egg.s} m, gate at ${track.gateS} m`);
  }
  // A run that starts above the gate has boost from the first metre, so eggs may come early.
  const high = createEndlessTrack(3, { tuning: TUNING, startHeight: 400 }).ensure(1500);
  const early = [];
  for (let k = 0; k < 30; k++) early.push(...eggsForChunk(high, k, 3, TUNING, difficultyAt));
  assert.ok(early.some((egg) => egg.s < 900));
});

test('driving through an egg collects it once and fills the boost; an egg over a jump is collected by jumping', () => {
  const track = createEndlessTrack(8, { tuning: TUNING, startHeight: 200 });
  const sim = createSim({ RAPIER, track, tuning: TUNING, options: { gunners: false } });
  track.ensure(4000);
  let edge = null, gap = null;
  for (let k = 3; k < 90 && !(edge && gap); k++) {
    for (const egg of eggsForChunk(track, k, 8, TUNING, difficultyAt)) {
      if (frameAt(track.frames, egg.s, track.ds).gap) gap ??= egg; else edge ??= egg;
    }
  }
  assert.ok(edge && gap);

  // Edge egg: put the buggy just before it, on the egg's side of the track.
  teleport(sim, edge.s - 6, 0);
  const f = frameAt(track.frames, edge.s - 6, track.ds);
  const side = dot(sub(edge.p, frameAt(track.frames, edge.s, track.ds).p), f.right);
  const pose = sim.vehicle.read();
  sim.vehicle.reset({ p: { x: pose.p.x + f.right.x * side * 0.8, y: pose.p.y, z: pose.p.z + f.right.z * side * 0.8 }, q: pose.q });
  sim.boost = { unlocked: true, level: 0.1 };
  const picked = [];
  for (let i = 0; i < 240 && sim.state === 'playing'; i++) picked.push(...stepSim(sim, { throttle: 1, steer: 0, boost: false, horn: false }).filter((e) => e.type === 'pickup'));
  assert.equal(picked.length, 1);
  assert.equal(picked[0].id, edge.id);
  assert.equal(sim.counters.eggs, 1);
  assert.ok(sim.boost.level > 0.9);

  // Jump egg: let the autopilot take the jump.
  const jump = track.jumps.find((j) => j.iLip * track.ds < gap.s && j.iLand * track.ds > gap.s);
  teleport(sim, jump.iStart * track.ds + 1, 14);
  let got = false;
  for (let i = 0; i < 60 * 15 && sim.state === 'playing' && sim.sCur < jump.iLand * track.ds + 20; i++) got ||= stepSim(sim, autopilot(sim)).some((e) => e.type === 'pickup' && e.id === gap.id);
  assert.ok(got, 'the jump carried the buggy through the egg');
  disposeSim(sim);
});

// --- obstacles ---------------------------------------------------------------
import { obstaclesForChunk, laneBeside, BLOCK } from '../js/core/spawn.js';

test('obstacles leave a lane the buggy fits through, and never sit on a jump, a quiet stretch or just past a crest', () => {
  let found = 0;
  for (const seed of [1, 2, 3, 4]) {
    const track = createEndlessTrack(seed, { tuning: TUNING, startHeight: 900 }).ensure(4200);
    for (let k = 0; k < 100; k++) {
      for (const o of obstaclesForChunk(track, k, seed, TUNING, difficultyAt)) {
        found++;
        assert.ok(laneBeside(o) >= TUNING.car.half.z * 2 + TUNING.car.round * 2 + 1, `lane ${laneBeside(o)} m`);
        assert.ok(o.s >= BLOCK.from);
        for (let s = o.s - BLOCK.clearRun; s <= o.s + BLOCK.clearRun; s += 2) {
          const f = frameAt(track.frames, s, track.ds);
          assert.ok(!f.noFire && !f.gap && !f.pad);
        }
        for (let s = o.s - BLOCK.afterCrest; s <= o.s; s += 2) assert.notEqual(track.pieces[frameAt(track.frames, s, track.ds).piece].tag, 'crest-down');
      }
    }
  }
  assert.ok(found >= 10, `${found} obstacles`);
});

test('no obstacles low down; the autopilot threads them higher up', () => {
  const low = createEndlessTrack(2, { tuning: TUNING }).ensure(2500);
  let lowCount = 0;
  for (let k = 0; k < 60; k++) lowCount += obstaclesForChunk(low, k, 2, TUNING, difficultyAt).length;
  assert.equal(lowCount, 0);
  let passed = 0;
  for (const seed of [1, 2, 3]) {
    const sim = createSim({ RAPIER, track: createEndlessTrack(seed, { tuning: TUNING, startHeight: 900 }), tuning: TUNING, options: { gunners: false } });
    const seen = new Set();
    while (sim.state === 'playing' && sim.sMax < 2500 && sim.tick < 60 * 300) {
      stepSim(sim, autopilot(sim));
      for (const blocks of sim.obstacles.values()) for (const o of blocks) if (o.s < sim.sCur && !seen.has(o.id)) { seen.add(o.id); passed++; }
    }
    assert.equal(sim.state, 'playing', `seed ${seed} died at ${sim.sMax.toFixed(0)} m`);
    disposeSim(sim);
  }
  assert.ok(passed >= 3, `passed ${passed} obstacles in all`);
});
