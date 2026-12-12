import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mulberry32, deriveSeed } from '../js/core/rng.js';
import { qFromBasis, qRotate, cross, normalize, dot } from '../js/core/vec.js';
import { intentFrom, keyCommand, padIntent, mergeIntent, NO_INTENT, GAME_KEYS } from '../js/core/intent.js';
import { blastDeltaV, hangGravity, longestBlastFlight } from '../js/core/blast.js';
import { launchSpeed, predictLanding } from '../js/core/flight.js';
import { TUNING } from '../js/core/tuning.js';
import { loadSave, writeSave, recordRun, emptySave, SAVE_KEY } from '../js/save.js';

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`);

test('seeded streams repeat and differ by label', () => {
  const a = mulberry32(deriveSeed(7, 'track')), b = mulberry32(deriveSeed(7, 'track')), c = mulberry32(deriveSeed(7, 'aim'));
  const xs = [a(), a(), a()], ys = [b(), b(), b()], zs = [c(), c(), c()];
  assert.deepEqual(xs, ys);
  assert.notDeepEqual(xs, zs);
});

test('qFromBasis turns local axes into the given ones', () => {
  const fwd = normalize({ x: 0.6, y: 0.2, z: -0.7 });
  const right = normalize(cross(fwd, { x: 0, y: 1, z: 0 }));
  const up = cross(right, fwd);
  const q = qFromBasis(fwd, up, right);
  for (const [local, world] of [[{ x: 1, y: 0, z: 0 }, fwd], [{ x: 0, y: 1, z: 0 }, up], [{ x: 0, y: 0, z: 1 }, right]]) {
    const r = qRotate(q, local);
    near(dot(r, world), 1, 1e-9);
  }
});

test('held keys become an intent; opposite keys cancel', () => {
  assert.deepEqual(intentFrom(new Set(['KeyW', 'KeyD'])), { throttle: 1, steer: 1, boost: false, horn: false });
  assert.deepEqual(intentFrom(new Set(['ArrowUp', 'KeyS', 'ArrowLeft', 'Space'])), { throttle: 0, steer: -1, boost: true, horn: false });
});

test('commands ignore browser chords and key repeat', () => {
  assert.equal(keyCommand({ code: 'KeyR' }), 'restart');
  assert.equal(keyCommand({ code: 'KeyB' }), 'blast');
  assert.equal(keyCommand({ code: 'KeyR', metaKey: true }), null);
  assert.equal(keyCommand({ code: 'KeyP', repeat: true }), null);
  assert.ok(GAME_KEYS.has('Space') && GAME_KEYS.has('ArrowDown'));
});

const flatFrame = { fwd: { x: 1, y: 0, z: 0 }, right: { x: 0, y: 0, z: 1 }, up: { x: 0, y: 1, z: 0 } };
const blastT = { ...TUNING.blast, gravity: TUNING.gravity, airDrift: TUNING.air.drift };
const settled = { com: { x: 0, y: 1, z: 0 }, airborneFor: 0, groundedFor: 5 };

test('a blast fades with distance and is nothing beyond its radius', () => {
  const close = blastDeltaV({ p: { x: 0, y: 0, z: -2 } }, settled, flatFrame, blastT);
  const far = blastDeltaV({ p: { x: 0, y: 0, z: -7 } }, settled, flatFrame, blastT);
  assert.ok(close.up > far.up && far.up > 0);
  assert.equal(blastDeltaV({ p: { x: 0, y: 0, z: -12 } }, settled, flatFrame, blastT), null);
});

test('a blast on the left pushes right, and the sideways push is capped at what drift can cancel', () => {
  const dv = blastDeltaV({ p: { x: 0, y: 1, z: -1 } }, settled, flatFrame, blastT);
  assert.ok(dv.lat > 0);
  const airTime = (2 * dv.up) / TUNING.gravity;
  const cap = (TUNING.blast.latK * TUNING.air.drift * airTime) / (1 + Math.SQRT2);
  near(dv.lat, Math.min(cap, dv.lat), 1e-12);
  assert.ok(dv.lat <= cap + 1e-12);
  // With the buggy starting centred, full opposite drift for the whole flight brings it back with room to spare.
  assert.ok(dv.lat * airTime - 0.5 * TUNING.air.drift * airTime ** 2 < 0);
});

test('a hit while airborne or just landed is a quarter strength', () => {
  const p = { p: { x: 0, y: 0, z: -2 } };
  const full = blastDeltaV(p, settled, flatFrame, blastT);
  const inAir = blastDeltaV(p, { ...settled, airborneFor: 0.4, groundedFor: 0 }, flatFrame, blastT);
  const justDown = blastDeltaV(p, { ...settled, groundedFor: 0.2 }, flatFrame, blastT);
  near(inAir.up, full.up * TUNING.blast.chainScale, 1e-9);
  near(justDown.up, full.up * TUNING.blast.chainScale, 1e-9);
});

test('a blast flight falls under lighter gravity, and the sideways cap ignores the extra hang', () => {
  const g = hangGravity(TUNING.gravity, TUNING.blast);
  assert.ok(g < TUNING.gravity && g > 0);
  near(longestBlastFlight(TUNING.gravity, TUNING.blast), (2 * TUNING.blast.peakUp) / g);
  // Swapping the hang off changes the time aloft but not the sideways push.
  const dv = blastDeltaV({ p: { x: 0, y: 1, z: -1 } }, settled, flatFrame, blastT);
  const noHang = blastDeltaV({ p: { x: 0, y: 1, z: -1 } }, settled, flatFrame, { ...blastT, airGravity: 1 });
  near(dv.lat, noHang.lat);
  near(dv.up, noHang.up);
});

test('a glancing hit still launches: the upward kick falls off more gently than linear', () => {
  const at = (z) => blastDeltaV({ p: { x: 0, y: 0, z } }, settled, flatFrame, blastT).up;
  const linear = (z) => blastDeltaV({ p: { x: 0, y: 0, z } }, settled, flatFrame, { ...blastT, upFalloff: 1 }).up;
  assert.ok(at(-6) >= linear(-6));
});

test('launchSpeed agrees with a stepped flight', () => {
  const g = 20, L = 8, h = 0.5, pitch = 0.2;
  const v = launchSpeed(L, h, pitch, g);
  const t = L / (v * Math.cos(pitch));
  near(v * Math.sin(pitch) * t - 0.5 * g * t * t, h, 1e-9);
  assert.equal(launchSpeed(8, 3, 0.1, g), Infinity);
});

test('predictLanding finds where a thrown point meets flat ground, and reports a miss', () => {
  const ground = (a, b) => (a.y >= 0 && b.y < 0 ? { point: { x: a.x + (b.x - a.x) * (a.y / (a.y - b.y)), y: 0, z: 0 }, normal: { x: 0, y: 1, z: 0 } } : null);
  const hit = predictLanding({ x: 0, y: 0.001, z: 0 }, { x: 10, y: 10, z: 0 }, 20, ground);
  assert.ok(hit.hit);
  near(hit.point.x, 10, 0.2);                 // range = 2 vx vy / g
  assert.equal(predictLanding({ x: 0, y: 5, z: 0 }, { x: 1, y: 0, z: 0 }, 20, () => null).hit, false);
  // The longest blast flights last about 3 s; a 4 s flight must still find the ground.
  const long = predictLanding({ x: 0, y: 0.001, z: 0 }, { x: 10, y: 20, z: 0 }, 10, ground);
  assert.ok(long.hit && long.time > 3.5, `found at ${long.time} s`);
});

function fakeStorage(initial = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}

test('save round-trips, keeps the best height, and survives junk', () => {
  const store = fakeStorage();
  let save = recordRun(recordRun(emptySave(), 120.5), 80);
  assert.equal(writeSave(save, store), true);
  assert.deepEqual(loadSave(store), { best: 120.5, runs: 2, eggs: 0, unlocked: [], equipped: {} });
  assert.deepEqual(loadSave(fakeStorage({ [SAVE_KEY]: '{not json' })), emptySave());
  assert.deepEqual(loadSave(fakeStorage({ [SAVE_KEY]: JSON.stringify({ best: -4, unlocked: 'x', equipped: { paint: 'gold' } }) })), emptySave());
  assert.deepEqual(loadSave(null), emptySave());
  assert.equal(writeSave(save, { setItem() { throw new Error('full'); } }), false);
});

test('a gamepad maps onto the same intent, with a dead zone, and merges with the keyboard', () => {
  const button = (value) => ({ pressed: value > 0.5, value });
  const pad = (x, rt, lt, a = 0) => ({ axes: [x, 0], buttons: [button(a), 0, 0, 0, 0, 0, button(lt), button(rt)].map((b) => b || button(0)) });
  assert.deepEqual(padIntent(null), NO_INTENT);
  assert.equal(padIntent(pad(0.1, 0, 0)).steer, 0, 'inside the dead zone');
  assert.ok(Math.abs(padIntent(pad(1, 0, 0)).steer - 1) < 1e-9);
  assert.ok(padIntent(pad(-0.6, 0, 0)).steer < -0.4);
  assert.equal(padIntent(pad(0, 1, 0)).throttle, 1);
  assert.equal(padIntent(pad(0, 0, 1)).throttle, -1);
  assert.equal(padIntent(pad(0, 0, 0, 1)).boost, true);
  const both = mergeIntent(intentFrom(new Set(['KeyA'])), padIntent(pad(0.5, 1, 0)));
  assert.deepEqual([both.steer, both.throttle], [-1, 1], 'the stronger input wins');
});
