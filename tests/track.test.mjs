import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNING } from '../js/core/tuning.js';
import { createTrackBuilder, frameAt, nearestOnTrack } from '../js/core/track.js';
import { buildChunk } from '../js/core/chunks.js';
import { buildTestTrack, pieceStart } from '../js/core/testTrack.js';
import { dot, cross, len, sub, addScaled } from '../js/core/vec.js';
import { launchSpeed } from '../js/core/flight.js';

const track = buildTestTrack(TUNING);
const F = track.frames;
const ds = TUNING.track.ds;

test('frames are evenly spaced with unit, right-angled axes', () => {
  for (let i = 0; i < F.length; i++) {
    const f = F[i];
    for (const a of [f.fwd, f.right, f.up]) assert.ok(Math.abs(len(a) - 1) < 1e-9);
    assert.ok(Math.abs(dot(f.fwd, f.right)) < 1e-9 && Math.abs(dot(f.fwd, f.up)) < 1e-9 && Math.abs(dot(f.right, f.up)) < 1e-9);
    assert.ok(len(sub(cross(f.fwd, f.up), f.right)) < 1e-9, 'forward x up = right');
    if (i) assert.ok(Math.abs(len(sub(f.p, F[i - 1].p)) - ds) < 1e-9);
  }
});

test('the track never kinks: under 3 degrees of turn per frame and no folded inner edge', () => {
  for (let i = 1; i < F.length; i++) {
    const turn = Math.acos(Math.min(1, dot(F[i].fwd, F[i - 1].fwd)));
    assert.ok(turn < (3 * Math.PI) / 180, `frame ${i} turns ${(turn * 180) / Math.PI} degrees`);
    assert.ok(Math.abs(F[i].curve) * (F[i].width / 2) < 0.7);
  }
});

test('the test track does not cross itself', () => {
  for (let i = 0; i < F.length; i += 4) {
    for (let j = i + 160; j < F.length; j += 4) {
      assert.ok(Math.hypot(F[i].p.x - F[j].p.x, F[i].p.z - F[j].p.z) > 30, `frames ${i} and ${j} are too close`);
    }
  }
});

test('neighbouring chunks share their seam corners exactly', () => {
  const a = buildChunk(F, 2, TUNING, 0), b = buildChunk(F, 3, TUNING, 0);
  const n = (a.i1 - a.i0) * 12;
  for (let c = 0; c < 12; c++) {
    const wa = a.deck.vertices[n + c] + [a.origin.x, a.origin.y, a.origin.z][c % 3];
    const wb = b.deck.vertices[c] + [b.origin.x, b.origin.y, b.origin.z][c % 3];
    assert.ok(Math.abs(wa - wb) < 1e-4, `corner value ${c} differs: ${wa} vs ${wb}`);
  }
});

test('the collider overlaps the next chunk by one segment and the drawn part does not', () => {
  const c = buildChunk(F, 1, TUNING);
  assert.equal(c.drawEnd - c.i0, TUNING.track.chunkFrames);
  assert.equal(c.i1 - c.drawEnd, 1);
});

test('deck triangles face outward: top faces up, bottom faces down', () => {
  const c = buildChunk(F, 0, TUNING);
  const v = (i) => ({ x: c.deck.vertices[i * 3], y: c.deck.vertices[i * 3 + 1], z: c.deck.vertices[i * 3 + 2] });
  const normal = (t) => cross(sub(v(c.deck.indices[t * 3 + 1]), v(c.deck.indices[t * 3])), sub(v(c.deck.indices[t * 3 + 2]), v(c.deck.indices[t * 3])));
  assert.ok(normal(0).y > 0 && normal(1).y > 0);
  assert.ok(normal(2).y < 0 && normal(3).y < 0);
});

test('a gap has no deck over it, and its ends are closed', () => {
  const g0 = pieceStart(track, 'gap') / ds, g1 = pieceStart(track, 'pad') / ds;
  for (let i = g0 + 1; i < g1; i++) assert.ok(F[i].gap);
  const k = Math.floor(g0 / TUNING.track.chunkFrames);
  const c = buildChunk(F, k, TUNING);
  const solidSegments = (c.i1 - c.i0) - (g1 - g0) ;
  const tris = c.deck.indices.length / 3;
  assert.ok(tris < (c.i1 - c.i0) * 8 + 4, 'fewer triangles than an unbroken chunk');
  assert.ok(tris >= solidSegments * 8, 'solid segments are all present');
});

test('the test gap can be cleared well below top speed', () => {
  const a = F[pieceStart(track, 'gap') / ds], b = F[pieceStart(track, 'pad') / ds];
  const need = launchSpeed(Math.hypot(b.p.x - a.p.x, b.p.z - a.p.z), b.p.y - a.p.y, Math.atan(a.grade), TUNING.gravity);
  assert.ok(need < 0.8 * TUNING.car.topSpeed, `needs ${need.toFixed(1)} m/s`);
});

test('nearestOnTrack recovers distance along, offset to the right and height', () => {
  const s = pieceStart(track, 'sweep-right') + 31.3;
  const f = frameAt(F, s, ds);
  const p = addScaled(addScaled(f.p, f.right, 2.5), f.up, 1.2);
  const n = nearestOnTrack(F, p, s - 10, 40, ds);
  assert.ok(Math.abs(n.s - s) < 0.3, `s ${n.s} vs ${s}`);
  assert.ok(Math.abs(n.lateral - 2.5) < 0.1 && Math.abs(n.height - 1.2) < 0.1);
});

test('pieces blend: a curve eases in instead of starting at full lock', () => {
  const b = createTrackBuilder(TUNING, { width: 9 });
  b.push({ len: 20 });
  b.push({ len: 30, curve: 1 / 20 });
  const start = 20 / ds;
  assert.ok(Math.abs(b.frames[start + 1].curve) < 0.005);
  assert.ok(Math.abs(b.frames[start + 2 * TUNING.track.easeLength].curve - 1 / 20) < 1e-9);
});
