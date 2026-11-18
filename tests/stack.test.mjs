// Proves the physics library loads from vendor/ under Node and that the track
// collider behaves the way the rest of the game assumes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNING } from '../js/core/tuning.js';
import { buildChunk } from '../js/core/chunks.js';
import { createWorld, addChunk, castTrack } from '../js/sim/world.js';
import { rapier, flatTrack } from './helpers.mjs';

const RAPIER = await rapier();
const chunk = buildChunk(flatTrack(9, 80).frames, 0, TUNING);
const DOWN = { x: 0, y: -1, z: 0 };

function box(world, y, vy) {
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(10, y, 0).setLinvel(0, vy, 0).setCanSleep(false));
  world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5), body);
  return body;
}

test('the vendored Rapier is the version the plan names', () => {
  assert.equal(RAPIER.version(), '0.21.0');
});

test('a box rests on top of the deck', () => {
  const world = createWorld(RAPIER, TUNING);
  addChunk(RAPIER, world, chunk);
  const body = box(world, 3, 0);
  for (let i = 0; i < 240; i++) world.step();
  assert.ok(Math.abs(body.translation().y - 0.5) < 0.01, `rests at ${body.translation().y}`);
  world.free();
});

test('a box thrown up from underneath is stopped by the underside', () => {
  const world = createWorld(RAPIER, TUNING);
  world.gravity = { x: 0, y: 0, z: 0 };
  addChunk(RAPIER, world, chunk);
  const body = box(world, -4, 6);
  let top = -Infinity;
  for (let i = 0; i < 240; i++) { world.step(); top = Math.max(top, body.translation().y); }
  assert.ok(top < -TUNING.track.thickness - 0.45, `reached ${top}`);
  world.free();
});

test('a ray only sees a new collider after the next step, and stops seeing a removed one after a step', () => {
  const world = createWorld(RAPIER, TUNING);
  const handles = addChunk(RAPIER, world, chunk);
  const from = { x: 10, y: 5, z: 0 };
  assert.equal(castTrack(RAPIER, world, from, DOWN, 20), null, 'not visible in the step it was added');
  world.step();
  const hit = castTrack(RAPIER, world, from, DOWN, 20);
  assert.ok(Math.abs(hit.toi - 5) < 1e-4 && hit.normal.y > 0.99);
  world.removeCollider(handles.deck, false);
  world.step();
  assert.equal(castTrack(RAPIER, world, from, DOWN, 20), null);
  world.free();
});

test('track rays ignore rails', () => {
  const railed = flatTrack(9, 80);
  for (const f of railed.frames) f.rail = true;
  const world = createWorld(RAPIER, TUNING);
  addChunk(RAPIER, world, buildChunk(railed.frames, 0, TUNING));
  world.step();
  const hit = castTrack(RAPIER, world, { x: 10, y: 5, z: 4.4 }, DOWN, 20);   // straight down onto the right rail
  assert.ok(Math.abs(hit.point.y) < 1e-3, `hit at height ${hit.point.y}, expected the deck under the rail`);
  world.free();
});
