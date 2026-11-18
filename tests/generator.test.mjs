// Property tests for the endless track: many seeds, several starting heights.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNING } from '../js/core/tuning.js';
import { createEndlessTrack, RULES } from '../js/core/generator.js';
import { difficultyAt, ramp } from '../js/core/difficulty.js';
import { GATE_HEIGHT, TIERS, tierIndexAt, tierLabel } from '../js/core/tiers.js';
import { buildChunk } from '../js/core/chunks.js';
import { dot } from '../js/core/vec.js';

const ds = TUNING.track.ds;
const HEIGHTS = [0, 150, 400, 1000, 3000, 10000];
const make = (seed, startHeight = 0, s = 2000) => createEndlessTrack(seed, { tuning: TUNING, startHeight }).ensure(s);
const sample = [];
for (const h of HEIGHTS) for (let seed = 1; seed <= (h === 0 ? 60 : 16); seed++) sample.push(make(seed, h));

test('the same seed gives the same track, and a different seed a different one', () => {
  const a = make(5), b = make(5), c = make(6);
  assert.deepEqual(a.frames[3000].p, b.frames[3000].p);
  assert.notDeepEqual(a.frames[3000].p, c.frames[3000].p);
});

test('asking in two goes gives the same track as asking once', () => {
  const once = createEndlessTrack(11, { tuning: TUNING }).ensure(4000);
  const twice = createEndlessTrack(11, { tuning: TUNING });
  twice.ensure(900); twice.ensure(2100); twice.ensure(4000);
  for (let i = 0; i <= 4000 / ds; i += 97) assert.deepEqual(twice.frames[i].p, once.frames[i].p);
});

test('what ensure() promised never changes later', () => {
  const t = createEndlessTrack(9, { tuning: TUNING });
  for (let s = 300; s <= 3000; s += 300) {
    t.ensure(s);
    assert.ok(t.stable >= s);
    const before = JSON.stringify(t.frames[Math.round(s / ds)].p);
    t.ensure(s + 600);
    assert.equal(JSON.stringify(t.frames[Math.round(s / ds)].p), before);
  }
});

test('every track climbs, stays within 2 km of the start, and keeps its slopes and widths in bounds', () => {
  for (const t of sample) {
    const F = t.frames, last = Math.round(2000 / ds);
    assert.ok(F[last].p.y - F[0].p.y > 60, `seed ${t.seed} at ${t.startHeight}: climbed ${F[last].p.y - F[0].p.y}`);
    for (let i = 0; i <= last; i += 3) {
      const f = F[i];
      assert.ok(Math.hypot(f.p.x, f.p.z) < 2000);
      assert.ok(f.width >= 4.5 - 1e-9 && f.width <= 11.001, `width ${f.width}`);
      assert.ok(f.grade <= TUNING.gate.hillGrade + 1e-9 && f.grade >= -0.21, `grade ${f.grade}`);
      assert.ok(Math.abs(f.curve) * (f.width / 2) < 0.7, 'inner edge does not fold');
      if (i && !f.gap) assert.ok(Math.acos(Math.min(1, dot(f.fwd, F[i - 1].fwd))) < (3 * Math.PI) / 180, 'no kink on the deck');
    }
    for (let s = 500; s <= 2000; s += 500) assert.ok(F[s / ds].p.y - F[(s - 500) / ds].p.y > 5, 'net climb in every 500 m');
  }
});

test('no stretch of track runs into another one that still exists', () => {
  let features = 0, forced = 0;
  for (const t of sample) {
    features += t.stats.features; forced += t.stats.forced;
    const F = t.frames, n = Math.round(2000 / ds);
    const cells = new Map();
    for (let i = 0; i <= n; i += 4) {
      const key = `${Math.floor(F[i].p.x / 24)},${Math.floor(F[i].p.z / 24)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(i);
    }
    for (let i = 0; i <= n; i += 4) {
      const p = F[i].p, cx = Math.floor(p.x / 24), cz = Math.floor(p.z / 24);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        for (const j of cells.get(`${cx + dx},${cz + dz}`) ?? []) {
          const arc = (i - j) * ds;
          if (arc <= RULES.neighbour || arc >= RULES.window) continue;
          const q = F[j].p, flat = Math.hypot(p.x - q.x, p.z - q.z);
          // Under 20 m is only ever reached by a forced escape; even then the two decks must not touch.
          assert.ok(flat >= 9 || Math.abs(p.y - q.y) > 3, `seed ${t.seed} at ${t.startHeight}: frames ${i} and ${j} overlap`);
        }
      }
    }
  }
  assert.ok(forced / features < 0.005, `${forced} forced escapes in ${features} features`);
});

test('every jump is fair: a straight run-up, a landing pad, and well within the speed available', () => {
  let jumps = 0, boostJumps = 0;
  for (const t of sample) {
    for (const j of t.jumps) {
      if (j.iEnd * ds > 2000) continue;
      jumps++;
      const F = t.frames;
      assert.ok(j.need <= (j.boost ? RULES.boostMargin : RULES.jumpMargin) * j.reach + 1e-9, `needs ${j.need}, has ${j.reach}`);
      for (let i = j.iStart + 20; i <= j.iLip; i++) assert.ok(Math.abs(F[i].curve) < 1e-6, 'run-up is straight');
      for (let i = j.iLand + 1; i < j.iEnd; i++) assert.ok(F[i].pad && !F[i].gap && Math.abs(F[i].curve) < 1e-6, 'landing pad is straight');
      for (let i = j.iStart + 1; i <= j.iEnd; i++) assert.ok(F[i].noFire, 'no rockets are aimed at a jump');
      assert.ok((j.iEnd - j.iLand) * ds >= 49);
      if (j.boost) {
        boostJumps++;
        assert.ok(j.need > TUNING.car.topSpeed, 'out of reach without boost');
        assert.ok(F[j.iStart + 2].boostPad, 'a refill pad starts the run-up');
        assert.ok(t.gateS !== null && j.iStart * ds > t.gateS, 'only after the gate');
      }
    }
  }
  assert.ok(jumps > 100 && boostJumps > 20, `${jumps} jumps, ${boostJumps} needing boost`);
});

test('the gate comes once, near its height, and the opening stretch is wide, railed and quiet', () => {
  for (const t of sample.filter((x) => x.startHeight === 0)) {
    const F = t.frames;
    for (let i = 0; i < RULES.intro / ds; i++) assert.ok(F[i].rail && F[i].noFire && F[i].width >= 9.9 && !F[i].gap);
    assert.ok(t.gateS !== null, `seed ${t.seed} has a gate within 2 km`);
    const y = F[Math.round(t.gateS / ds)].p.y;
    assert.ok(y >= GATE_HEIGHT && y < GATE_HEIGHT + 25, `gate at ${y} m`);
    assert.equal(t.pieces.filter((p) => p.tag === 'hill').length, 1);
    assert.ok(t.gateS > 600 && t.gateS < 1500, `gate after ${t.gateS} m of track`);
    for (let i = 0; i < t.gateS / ds; i++) assert.ok(!F[i].boostZone && !F[i].boostPad, 'nothing needs boost before the gate');
  }
  for (const t of sample.filter((x) => x.startHeight >= 150)) assert.equal(t.gateS, 0, 'starting above the gate means boost from the first metre');
});

test('chunks of a generated track share their seams exactly', () => {
  const t = make(3, 400);
  for (let k = 5; k < 12; k++) {
    const a = buildChunk(t.frames, k, TUNING, 0), b = buildChunk(t.frames, k + 1, TUNING, 0);
    const n = (a.i1 - a.i0) * 12;
    for (let c = 0; c < 12; c++) {
      const wa = a.deck.vertices[n + c] + [a.origin.x, a.origin.y, a.origin.z][c % 3];
      const wb = b.deck.vertices[c] + [b.origin.x, b.origin.y, b.origin.z][c % 3];
      assert.ok(Math.abs(wa - wb) < 2e-3);
    }
  }
});

test('difficulty only ever gets harder, and every number stays inside its limits', () => {
  let prev = difficultyAt(0);
  for (let h = 5; h <= 20000; h += 5) {
    const d = difficultyAt(h);
    assert.ok(d.t >= prev.t && d.t <= 1);
    assert.ok(d.width <= prev.width && d.width >= 4.5 - 1e-9);
    assert.ok(d.minRadius <= prev.minRadius && d.minRadius >= 12 - 1e-9);
    assert.ok(d.rocketSpeed >= prev.rocketSpeed && d.rocketSpeed <= 56 + 1e-9);
    assert.ok(d.fireInterval <= prev.fireInterval && d.fireInterval >= 1.6 - 1e-9);
    assert.ok(d.rocketCap >= prev.rocketCap && d.rocketCap <= 6 && d.rocketCap >= 1);
    assert.ok(d.latK >= prev.latK && d.latK <= 0.9 + 1e-9);
    assert.ok(d.telegraph >= 0.6 - 1e-9 && d.aimError >= 1.2 - 1e-9 && d.impactGap >= 0.6 - 1e-9);
    prev = d;
  }
  assert.equal(ramp(-10), 0);
});

test('tiers are in order and named past the last one', () => {
  for (let i = 1; i < TIERS.length; i++) assert.ok(TIERS[i].height > TIERS[i - 1].height);
  assert.equal(tierIndexAt(0), 0);
  assert.equal(tierIndexAt(GATE_HEIGHT), 1);
  assert.equal(tierLabel(TIERS.at(-1).height + 1200), 'Beyond 2');
});
