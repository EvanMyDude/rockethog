// One run of the game, without any drawing. stepSim() advances exactly one
// fixed step and returns what happened as a list of events. Render, audio and
// HUD read poses and events; they never change anything here.

import { buildChunk, chunkIndexAt } from '../core/chunks.js';
import { frameAt, nearestOnTrack } from '../core/track.js';
import { blastDeltaV } from '../core/blast.js';
import { predictLanding } from '../core/flight.js';
import { newBoost, stepBoost, unlockBoost, canBoost } from '../core/boost.js';
import { addScaled, sub, len, normalize, qFromBasis, finite3 } from '../core/vec.js';
import { createWorld, addChunk, removeChunk, castTrack } from './world.js';
import { createVehicle } from './vehicle.js';

const RIDE_HEIGHT = 1.15;      // body centre above the deck when placed on the track

export function poseOnTrack(track, s, lift = RIDE_HEIGHT) {
  const f = frameAt(track.frames, s, track.ds);
  return { p: addScaled(f.p, f.up, lift), q: qFromBasis(f.fwd, f.up, f.right), frame: f };
}

// track = { frames, ds, ensure? }: a track builder or an endless track.
// hooks = { chunkAdded(chunk), chunkRemoved(chunk) } let the renderer follow the colliders.
export function createSim({ RAPIER, track, tuning, startS = 6, options = {}, hooks = {} }) {
  const world = createWorld(RAPIER, tuning);
  const sim = {
    RAPIER, tuning, track, world, hooks,
    chunks: new Map(),
    tick: 0, state: 'playing',
    sCur: startS, sMax: startS,
    near: null, landing: null, car: null,
    blasts: [], stuckFor: 0,
    // freeBoost: boost always available and never drains (the test track).
    options: { freeBoost: false, pitchKeys: false, ...options },
    boost: newBoost(track.gateS === 0),
    counters: { blasts: 0, weakBlasts: 0, unstuck: 0, landings: 0 },
  };
  syncChunks(sim, Infinity);
  world.step();                                  // ray casts only see colliders after a step
  sim.vehicle = createVehicle(RAPIER, world, poseOnTrack(track, startS), tuning);
  settle(sim);
  refresh(sim);
  return sim;
}

// One quiet step so the wheels have found the deck before play starts.
function settle(sim) {
  sim.vehicle.update(sim.tuning.dt);
  sim.world.step();
  sim.vehicle.afterStep(0);
}

// Adds the chunks around the buggy and removes those far behind. Collider
// changes made here are only seen by ray casts after the next world.step().
function syncChunks(sim, maxBuilds) {
  const { tuning, track, chunks } = sim;
  const chunkLength = tuning.track.chunkFrames * tuning.track.ds;
  track.ensure?.(sim.sCur + tuning.track.keepAhead + 2 * chunkLength);      // the track is final this far
  const first = Math.max(0, chunkIndexAt(Math.min(sim.sCur, sim.sMax) - tuning.track.keepBehind, tuning));
  const last = chunkIndexAt(sim.sCur + tuning.track.keepAhead, tuning);
  let built = 0;
  for (let k = first; k <= last && built < maxBuilds; k++) {
    if (chunks.has(k)) continue;
    const chunk = buildChunk(track.frames, k, tuning);
    if (!chunk) break;
    chunks.set(k, { chunk, handles: addChunk(sim.RAPIER, sim.world, chunk) });
    built++;
    sim.hooks.chunkAdded?.(chunk);
  }
  for (const [k, entry] of chunks) {
    if (k >= first) continue;
    removeChunk(sim.world, entry.handles);
    chunks.delete(k);
    sim.hooks.chunkRemoved?.(entry.chunk);
  }
}

// Reads the buggy and works out where it is along the track.
function refresh(sim) {
  const { track } = sim;
  const car = sim.vehicle.read();
  let near = nearestOnTrack(track.frames, car.p, sim.near?.s ?? sim.sCur, 40, track.ds);
  if (near.dist > 14 && car.wheelsDown >= 2) {
    near = nearestOnTrack(track.frames, car.p, sim.sCur, 320, track.ds);          // landed on another leg of the track
  }
  sim.car = car;
  sim.near = near;
  if (car.wheelsDown >= 2) {
    sim.sCur = near.s;
    sim.sMax = Math.max(sim.sMax, near.s);
  }
}

// Sets off a blast at a world position on the next step.
export function queueBlast(sim, p) {
  sim.blasts.push({ p: { ...p } });
}

// Dev and test helper: a blast `side` metres to the right of the buggy (negative
// is left), `ahead` metres along the track, at deck height.
export function blastBeside(sim, side, ahead = 0) {
  const f = sim.near.frame;
  const lateral = sim.near.lateral + side;
  queueBlast(sim, addScaled(addScaled(addScaled(f.p, f.right, lateral), f.fwd, ahead), f.up, 0.2));
}

function castSegment(sim) {
  return (a, b) => {
    const d = sub(b, a);
    const l = len(d);
    return l > 1e-6 ? castTrack(sim.RAPIER, sim.world, a, normalize(d), l) : null;
  };
}

export function stepSim(sim, intent) {
  const events = [];
  if (sim.state === 'dead') return events;
  const { tuning, vehicle, world } = sim;
  const dt = tuning.dt;

  // 3. Blasts (gunners and rockets come before this in a later phase).
  for (const blast of sim.blasts) {
    const hit = vehicle.collider.projectPoint(blast.p, true);
    const car = { com: sim.car.com, hitPoint: hit?.point, airborneFor: sim.car.airborneFor, groundedFor: sim.car.groundedFor };
    const dv = blastDeltaV(blast, car, sim.near.frame, { ...tuning.blast, gravity: tuning.gravity, airDrift: tuning.air.drift });
    events.push({ type: 'blast', p: blast.p, strength: dv?.strength ?? 0 });
    if (!dv) continue;
    vehicle.applyBlast(dv, sim.near.frame);
    sim.counters.blasts++;
    if (dv.strength < 1 && (car.airborneFor > 0.15 || car.groundedFor < tuning.blast.settleTime)) sim.counters.weakBlasts++;
  }
  sim.blasts.length = 0;

  // 4-5. Buggy, then physics.
  const wasAirborne = sim.car.airborne;
  vehicle.apply(intent, dt, {
    frame: sim.near.frame,
    landingUp: sim.landing?.hit ? sim.landing.normal : null,
    boostAllowed: sim.options.freeBoost || canBoost(sim.boost),
    pitchKeys: sim.options.pitchKeys,
  });
  vehicle.update(dt);
  world.step();
  vehicle.afterStep(dt);
  sim.tick++;

  // 6. Read back.
  refresh(sim);
  const car = sim.car;
  if (!finite3(car.p) || !finite3(car.v)) {
    sim.state = 'dead';
    events.push({ type: 'dead', reason: 'broken' });
    return events;
  }
  if (wasAirborne && !car.airborne) {
    sim.counters.landings++;
    events.push({ type: 'land', speed: len(car.v), upDot: car.upDot });
  }
  if (car.airborne) {
    if (sim.tick % 2 === 0 || !sim.landing) sim.landing = predictLanding(car.com, car.v, tuning.gravity, castSegment(sim));
  } else {
    sim.landing = null;
  }

  // Boost: the gate unlocks it; pads refill it; using it drains it.
  if (!sim.options.freeBoost) {
    const gateS = sim.track.gateS;
    if (!sim.boost.unlocked && gateS != null && sim.sCur >= gateS) {
      sim.boost = unlockBoost(sim.boost);
      events.push({ type: 'boostUnlocked', s: gateS });
    }
    const grounded = car.wheelsDown >= 2;
    sim.boost = stepBoost(sim.boost, { using: car.boosting, airborne: car.airborne, grounded, onPad: grounded && sim.near.frame.boostPad }, dt, tuning.boost);
  }

  // Stuck or upside down on the track: a free hop back onto the wheels.
  const slow = len(car.v) < tuning.unstuck.speed;
  sim.stuckFor = car.wheelsDown < 2 && car.touching && slow ? sim.stuckFor + dt : 0;
  if (sim.stuckFor > tuning.unstuck.after) {
    sim.stuckFor = 0;
    let s = sim.near.s;
    for (let n = 0; n < 200 && frameAt(sim.track.frames, s, sim.track.ds).gap; n++) s += sim.track.ds;
    vehicle.reset(poseOnTrack(sim.track, s, RIDE_HEIGHT + tuning.unstuck.hop));
    sim.counters.unstuck++;
    events.push({ type: 'unstuck', s });
  }

  const below = sim.near.frame.p.y - car.p.y;
  if (below > tuning.track.fallDepth) {
    sim.state = 'dead';
    events.push({ type: 'dead', reason: 'fell', height: heightReached(sim) });
  }

  // 7. Track colliders for the next step.
  syncChunks(sim, 1);
  return events;
}

// Height is the height of the track at the furthest point reached, so being blasted upward never counts.
export const heightReached = (sim) => frameAt(sim.track.frames, sim.sMax, sim.track.ds).p.y;

// True when the buggy is in the air and its current path misses the track.
export const isFalling = (sim) => !!(sim.car.airborne && sim.landing && !sim.landing.hit);

export function teleport(sim, s, speed = 0) {
  sim.sCur = s;
  sim.near = null;
  syncChunks(sim, Infinity);
  const pose = poseOnTrack(sim.track, s);
  sim.vehicle.reset(pose, { x: pose.frame.fwd.x * speed, y: pose.frame.fwd.y * speed, z: pose.frame.fwd.z * speed });
  sim.world.step();                              // new colliders become visible to the wheel rays
  settle(sim);
  sim.landing = null;
  sim.stuckFor = 0;
  sim.state = 'playing';
  refresh(sim);
  sim.sMax = Math.max(sim.sMax, s);
}

export function disposeSim(sim) {
  sim.vehicle.dispose();
  sim.chunks.clear();
  sim.world.free();
  sim.state = 'disposed';
}

