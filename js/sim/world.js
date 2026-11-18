// The Rapier world and the static track colliders. No DOM here, so this runs
// under node --test as well as in the browser.

import { GROUP, groups } from '../core/tuning.js';
import { qFromBasis } from '../core/vec.js';

export function createWorld(RAPIER, tuning) {
  const world = new RAPIER.World({ x: 0, y: -tuning.gravity, z: 0 });
  world.timestep = tuning.dt;
  return world;
}

function meshCollider(RAPIER, world, arrays, origin, member, friction) {
  if (arrays.indices.length === 0) return null;
  const desc = RAPIER.ColliderDesc
    .trimesh(arrays.vertices, arrays.indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED)
    .setTranslation(origin.x, origin.y, origin.z)
    .setFriction(friction)
    .setRestitution(0)
    .setCollisionGroups(groups(member));
  return world.createCollider(desc);            // no rigid body: static, and cheap to add and remove
}

// Adds one chunk's deck and rails. Returns the handles needed to remove it.
export function addChunk(RAPIER, world, chunk) {
  const deck = meshCollider(RAPIER, world, chunk.deck, chunk.origin, GROUP.TRACK, 1.0);
  const rails = chunk.rails.map((r) => meshCollider(RAPIER, world, r, chunk.origin, GROUP.RAIL, 0)).filter(Boolean);
  return { k: chunk.k, deck, rails };
}

export function removeChunk(world, handles) {
  if (handles.deck) world.removeCollider(handles.deck, false);
  for (const r of handles.rails) world.removeCollider(r, false);
}

// A ray against the track deck only. Returns { toi, point, normal } or null.
export function castTrack(RAPIER, world, from, dir, maxToi) {
  const ray = new RAPIER.Ray(from, dir);
  const hit = world.castRayAndGetNormal(ray, maxToi, true, undefined, groups(0xffff, GROUP.TRACK));
  if (!hit) return null;
  const t = hit.timeOfImpact;
  return {
    toi: t,
    point: { x: from.x + dir.x * t, y: from.y + dir.y * t, z: from.z + dir.z * t },
    normal: { x: hit.normal.x, y: hit.normal.y, z: hit.normal.z },
  };
}

// A solid block on the deck. Wheel rays pass through it (they only feel the
// deck); the chassis does not.
export function addObstacle(RAPIER, world, o) {
  return world.createCollider(RAPIER.ColliderDesc.cuboid(o.half.x, o.half.y, o.half.z)
    .setTranslation(o.p.x, o.p.y, o.p.z)
    .setRotation(qFromBasis(o.frame.fwd, o.frame.up, o.frame.right))
    .setFriction(0.2)
    .setRestitution(0.2)
    .setCollisionGroups(groups(GROUP.OBSTACLE)));
}

