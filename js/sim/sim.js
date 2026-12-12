// One run of the game, without any drawing. stepSim() advances exactly one
// fixed step and returns what happened as a list of events. Render, audio and
// HUD read poses and events; they never change anything here.

import { buildChunk, chunkIndexAt } from '../core/chunks.js';
import { frameAt, nearestOnTrack } from '../core/track.js';
import { blastDeltaV, hangGravity, longestBlastFlight } from '../core/blast.js';
import { predictLanding } from '../core/flight.js';
import { newBoost, stepBoost, unlockBoost, creditBoost, canBoost } from '../core/boost.js';
import { difficultyAt } from '../core/difficulty.js';
import { tierAt, tierIndexAt } from '../core/tiers.js';
import { gunnersForChunk, eggsForChunk, obstaclesForChunk, EGG } from '../core/spawn.js';
import { newGunner, stepGunner } from '../core/enemy.js';
import { newRocket, stepRocket } from '../core/rockets.js';
import { mulberry32, deriveSeed } from '../core/rng.js';
import { addScaled, sub, len, dist, dot, normalize, flat, clamp, qFromBasis, finite3, UP } from '../core/vec.js';
import { createWorld, addChunk, removeChunk, castTrack, addObstacle } from './world.js';
import { createVehicle } from './vehicle.js';

const RIDE_HEIGHT = 1.15;      // body centre above the deck when placed on the track
export const QUIET_START = 3;  // seconds after the buggy first moves before anyone may aim
export const QUIET_HOP = 2;    // and after a free hop back onto the wheels
const NEAR_MISS = 1.8;         // a blast within this many radii, but out of range, is a near miss
const HANG_SETTLE = 0.25;      // seconds after a blast before touching down ends its lighter gravity

export function poseOnTrack(track, s, lift = RIDE_HEIGHT) {
  const f = frameAt(track.frames, s, track.ds);
  return { p: addScaled(f.p, f.up, lift), q: qFromBasis(f.fwd, f.up, f.right), frame: f };
}

// track = { frames, ds, ensure?, seed?, gateS? }: a track builder or an endless track.
// hooks = { chunkAdded(chunk), chunkRemoved(chunk) } let the renderer follow the colliders.
// options: freeBoost (boost always on, never drains), gunners (default: only on endless tracks), pitchKeys.
export function createSim({ RAPIER, track, tuning, startS = 6, options = {}, hooks = {} }) {
  const world = createWorld(RAPIER, tuning);
  const endless = typeof track.ensure === 'function';
  const sim = {
    RAPIER, tuning, track, world, hooks,
    seed: track.seed ?? 0,
    difficulty: endless ? difficultyAt : null,
    chunks: new Map(),
    tick: 0, time: 0, state: 'playing',
    sCur: startS, sMax: startS,
    near: null, landing: null, car: null,
    gravity: tuning.gravity,
    hanging: false,                  // a blast has the buggy airborne: it falls under lighter gravity
    blasts: [], stuckFor: 0, movedAt: null, graceUntil: 0,
    selfBlastAt: -Infinity,          // when the player last set off their own blast
    gunners: new Map(),              // chunk index -> gunners standing beside it
    eggs: new Map(),                 // chunk index -> eggs still waiting there
    obstacles: new Map(),            // chunk index -> solid blocks on the deck
    rockets: [], nextRocket: 1,
    scheduled: new Map(),            // claim key -> the time that shot will land
    nextClaim: 1,
    aimRand: mulberry32(deriveSeed(track.seed ?? 0, 'aim')),
    tier: 0,
    options: { freeBoost: false, pitchKeys: false, gunners: endless, eggs: endless, obstacles: endless, ...options },
    boost: newBoost(track.gateS === 0),
    counters: {
      blasts: 0, weakBlasts: 0, unstuck: 0, landings: 0, nearMisses: 0, eggs: 0, selfBlasts: 0,
      rocketsFired: 0, hits: 0,
      fullAirBlasts: 0, noFireShots: 0, behindShots: 0, earlyShots: 0,     // fairness: all must stay at zero
    },
  };
  syncChunks(sim, Infinity);
  world.step();                                  // ray casts only see colliders after a step
  sim.vehicle = createVehicle(RAPIER, world, poseOnTrack(track, startS), tuning);
  settle(sim);
  refresh(sim);
  sim.gravity = tuning.gravity * tierAt(heightReached(sim)).gravity;
  world.gravity = { x: 0, y: -sim.gravity, z: 0 };
  sim.tier = tierIndexAt(heightReached(sim));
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
    if (sim.options.gunners) {
      const stand = gunnersForChunk(track, k, sim.seed, tuning, sim.difficulty ?? difficultyAt);
      sim.gunners.set(k, stand.map((g) => newGunner(g, sim.aimRand() * 1.5)));
    }
    if (sim.options.eggs) sim.eggs.set(k, eggsForChunk(track, k, sim.seed, tuning, sim.difficulty ?? difficultyAt));
    if (sim.options.obstacles) {
      const blocks = obstaclesForChunk(track, k, sim.seed, tuning, sim.difficulty ?? difficultyAt);
      sim.obstacles.set(k, blocks.map((o) => ({ ...o, collider: addObstacle(sim.RAPIER, sim.world, o) })));
    }
    built++;
    sim.hooks.chunkAdded?.(chunk, sim.gunners.get(k) ?? [], sim.eggs.get(k) ?? [], sim.obstacles.get(k) ?? []);
  }
  for (const [k, entry] of chunks) {
    if (k >= first) continue;
    removeChunk(sim.world, entry.handles);
    chunks.delete(k);
    for (const g of sim.gunners.get(k) ?? []) if (g.phase === 'aim') sim.scheduled.delete(g.claim);
    sim.gunners.delete(k);
    sim.eggs.delete(k);
    for (const o of sim.obstacles.get(k) ?? []) sim.world.removeCollider(o.collider, false);
    sim.obstacles.delete(k);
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

// The player's own blast: set off just below the buggy, on the side it has
// strayed to, so it is thrown up and back toward the middle of the track.
// Always full strength, even in mid-air, but it needs time to recharge.
// Returns true if it went off.
export function selfBlast(sim) {
  const t = sim.tuning.selfBlast;
  if (sim.state !== 'playing' || selfBlastCharge(sim) < 1) return false;
  const off = sim.near.lateral;
  const side = Math.abs(off) > t.centred ? Math.sign(off) : 0;
  const p = addScaled(addScaled(sim.car.com, flat(sim.near.frame.right), side * t.side), UP, -t.below);
  sim.blasts.push({ p, self: true });
  sim.selfBlastAt = sim.time;
  sim.counters.selfBlasts++;
  return true;
}

// 0 just after the player's own blast, rising to 1 when it can be used again.
export const selfBlastCharge = (sim) => clamp((sim.time - sim.selfBlastAt) / sim.tuning.selfBlast.cooldown, 0, 1);

function castSegment(sim) {
  return (a, b) => {
    const d = sub(b, a);
    const l = len(d);
    return l > 1e-6 ? castTrack(sim.RAPIER, sim.world, a, normalize(d), l) : null;
  };
}

// The numbers in force where the buggy is now.
export const difficultyNow = (sim) => (sim.difficulty ? sim.difficulty(sim.near.frame.p.y) : null);

// Gravity on the buggy's flight right now: lighter while a blast has it airborne.
export const flightGravity = (sim) => (sim.hanging ? hangGravity(sim.gravity, sim.tuning.blast) : sim.gravity);

// True when the buggy is in the air and its current path misses the track.
export const isFalling = (sim) => !!(sim.car.airborne && sim.landing && !sim.landing.hit);
const lostBelow = (sim) => isFalling(sim) && sim.car.p.y < sim.near.frame.p.y - 2;

// Gunners wind up and fire; rockets fly and go off.
function stepGunners(sim, events, d, dt) {
  const { tuning, track } = sim;
  const quiet = sim.movedAt === null || sim.time - sim.movedAt < QUIET_START || sim.time < sim.graceUntil || lostBelow(sim);
  const director = {
    canStart: (when) => {
      if (sim.scheduled.size >= d.rocketCap) return false;
      for (const t of sim.scheduled.values()) if (Math.abs(t - when) < d.impactGap) return false;
      return true;
    },
    claim: (when) => { const key = sim.nextClaim++; sim.scheduled.set(key, when); return key; },
    release: (key) => sim.scheduled.delete(key),
  };
  const ctx = {
    car: { s: sim.near.s, speed: Math.max(0, sim.car.speed) }, track, d, rand: sim.aimRand,
    topSpeed: sim.boost.unlocked || sim.options.freeBoost ? tuning.car.boostSpeed : tuning.car.topSpeed,
    airFollow: tuning.air.follow, quiet, director, now: sim.time,
    blastFlight: longestBlastFlight(sim.gravity, tuning.blast), blastAlong: tuning.blast.peakAlong,
  };
  for (const group of sim.gunners.values()) {
    for (const g of group) {
      for (const e of stepGunner(g, ctx, dt)) {
        if (e.type === 'fire') {
          const rocket = newRocket(sim.nextRocket++, g.id, e.from, e.target, e.flight, e.normal);
          rocket.claim = e.claim;
          sim.rockets.push(rocket);
          sim.counters.rocketsFired++;
          if (frameAt(track.frames, e.sAim, track.ds).noFire) sim.counters.noFireShots++;
          if (g.s < sim.near.s) sim.counters.behindShots++;
          if (sim.movedAt === null || sim.time - sim.movedAt < QUIET_START) sim.counters.earlyShots++;
          events.push({ ...e, rocket: rocket.id });
        } else {
          events.push(e);
        }
      }
    }
  }
  const world = { castSegment: castSegment(sim), car: { com: sim.car.com, v: sim.car.v } };
  for (let i = sim.rockets.length - 1; i >= 0; i--) {
    const r = sim.rockets[i];
    const end = stepRocket(r, dt, world);
    if (!end) continue;
    sim.rockets.splice(i, 1);
    sim.scheduled.delete(r.claim);
    events.push({ type: 'rocketEnd', rocket: r.id, gunner: r.gunnerId, claim: r.claim, reason: end.reason, p: end.point });
    if (end.reason !== 'spent') sim.blasts.push({ p: end.point, rocket: r.id });
  }
}

export function stepSim(sim, intent) {
  const events = [];
  if (sim.state !== 'playing') return events;
  const { tuning, vehicle, world } = sim;
  const dt = tuning.dt;
  const d = difficultyNow(sim);

  // 1-2. Gunners and rockets.
  if (sim.options.gunners && d) stepGunners(sim, events, d, dt);

  // 3. Blasts.
  for (const blast of sim.blasts) {
    const hit = vehicle.collider.projectPoint(blast.p, true);
    const car = { com: sim.car.com, hitPoint: hit?.point, airborneFor: sim.car.airborneFor, groundedFor: sim.car.groundedFor };
    const t = { ...tuning.blast, latK: d?.latK ?? tuning.blast.latK, gravity: sim.gravity, airDrift: tuning.air.drift };
    const dv = blastDeltaV(blast, car, sim.near.frame, t);
    events.push({ type: 'blast', p: blast.p, strength: dv?.strength ?? 0, rocket: blast.rocket ?? null, self: !!blast.self });
    if (!dv) {
      if (blast.self) continue;
      if (dist(blast.p, car.hitPoint ?? car.com) < tuning.blast.radius * NEAR_MISS) {
        sim.counters.nearMisses++;
        sim.boost = creditBoost(sim.boost, tuning.boost.nearMiss);
        events.push({ type: 'nearMiss', p: blast.p });
      }
      continue;
    }
    vehicle.applyBlast(dv, sim.near.frame);
    sim.hanging = true;
    sim.counters.blasts++;
    if (blast.rocket) sim.counters.hits++;
    if (dv.weakened) sim.counters.weakBlasts++;
    else if (car.airborneFor > 0.15 && !blast.self) sim.counters.fullAirBlasts++;      // the player's own blast is their choice
  }
  sim.blasts.length = 0;

  // 4-5. Buggy, then physics.
  const wasAirborne = sim.car.airborne;
  vehicle.apply(intent, dt, {
    frame: sim.near.frame,
    landingUp: sim.landing?.hit ? sim.landing.normal : null,
    boostAllowed: sim.options.freeBoost || canBoost(sim.boost),
    pitchKeys: sim.options.pitchKeys,
    lift: sim.hanging ? sim.gravity - flightGravity(sim) : 0,
  });
  vehicle.update(dt);
  world.step();
  vehicle.afterStep(dt);
  sim.tick++;
  sim.time = sim.tick * dt;

  // 6. Read back.
  const before = sim.car.com;
  refresh(sim);
  const car = sim.car;
  if (!finite3(car.p) || !finite3(car.v)) {
    sim.state = 'dead';
    events.push({ type: 'dead', reason: 'broken', height: heightReached(sim) });
    return events;
  }
  if (sim.movedAt === null && Math.abs(car.speed) > 1) sim.movedAt = sim.time;
  // A blast flight ends on touching down, or once the buggy is lost below the track (it drops at full weight).
  if (sim.hanging && car.sinceBlast > HANG_SETTLE && (car.wheelsDown >= 2 || car.touching)) sim.hanging = false;
  if (wasAirborne && !car.airborne) {
    sim.counters.landings++;
    events.push({ type: 'land', speed: len(car.v), upDot: car.upDot });
  }
  if (car.airborne) {
    if (sim.tick % 2 === 0 || !sim.landing) sim.landing = predictLanding(car.com, car.v, flightGravity(sim), castSegment(sim));
    if (sim.hanging && lostBelow(sim)) sim.hanging = false;
  } else {
    sim.landing = null;
  }

  // Eggs: collected when the buggy's path this step passes within reach.
  for (const [k, list] of sim.eggs) {
    for (let i = list.length - 1; i >= 0; i--) {
      if (segmentDistance(list[i].p, before, car.com) > EGG.reach) continue;
      const [egg] = list.splice(i, 1);
      sim.counters.eggs++;
      sim.boost = creditBoost(sim.boost, tuning.boost.egg);
      events.push({ type: 'pickup', id: egg.id, chunk: k, tier: egg.tier, p: egg.p });
    }
  }

  // Boost: the gate unlocks it; pads refill it; using it drains it.
  const grounded = car.wheelsDown >= 2;
  if (!sim.options.freeBoost) {
    const gateS = sim.track.gateS;
    if (!sim.boost.unlocked && gateS != null && sim.sCur >= gateS) {
      sim.boost = unlockBoost(sim.boost);
      events.push({ type: 'boostUnlocked', s: gateS });
    }
    sim.boost = stepBoost(sim.boost, { using: car.boosting, airborne: car.airborne, grounded, onPad: grounded && sim.near.frame.boostPad }, dt, tuning.boost);
  }

  // Tier: a property of the height reached. Gravity only changes with wheels on the ground, and gently.
  const height = heightReached(sim);
  const tier = tierIndexAt(height);
  if (tier !== sim.tier) { sim.tier = tier; events.push({ type: 'tier', index: tier, height }); }
  const wantG = tuning.gravity * tierAt(height).gravity;
  if (grounded && wantG !== sim.gravity) {
    sim.gravity += clamp(wantG - sim.gravity, -tuning.gravity * 0.1 * dt, tuning.gravity * 0.1 * dt);
    world.gravity = { x: 0, y: -sim.gravity, z: 0 };
  }

  // Stuck or upside down on the track: a free hop back onto the wheels.
  const slow = len(car.v) < tuning.unstuck.speed;
  sim.stuckFor = car.wheelsDown < 2 && car.touching && slow ? sim.stuckFor + dt : 0;
  if (sim.stuckFor > tuning.unstuck.after) {
    sim.stuckFor = 0;
    let s = sim.near.s;
    for (let n = 0; n < 400 && frameAt(sim.track.frames, s, sim.track.ds).gap; n++) s += sim.track.ds;
    vehicle.reset(poseOnTrack(sim.track, s, RIDE_HEIGHT + tuning.unstuck.hop));
    sim.hanging = false;
    sim.counters.unstuck++;
    sim.graceUntil = sim.time + QUIET_HOP;
    events.push({ type: 'unstuck', s });
  }

  const below = sim.near.frame.p.y - car.p.y;
  if (below > tuning.track.fallDepth) {
    sim.state = 'dead';
    events.push({ type: 'dead', reason: 'fell', height });
  }

  // 7. Track colliders for the next step.
  syncChunks(sim, 1);
  return events;
}

// Distance from point p to the segment a-b.
function segmentDistance(p, a, b) {
  const ab = sub(b, a), ap = sub(p, a);
  const l2 = dot(ab, ab);
  const t = l2 > 1e-12 ? clamp(dot(ap, ab) / l2, 0, 1) : 0;
  return dist(p, addScaled(a, ab, t));
}

// Height is the height of the track at the furthest point reached, so being blasted upward never counts.
export const heightReached = (sim) => frameAt(sim.track.frames, sim.sMax, sim.track.ds).p.y;

// Every gunner currently standing, for drawing.
export function gunnerList(sim) {
  const out = [];
  for (const group of sim.gunners.values()) for (const g of group) out.push(g);
  return out;
}

export function teleport(sim, s, speed = 0) {
  sim.sCur = s;
  sim.near = null;
  syncChunks(sim, Infinity);
  const pose = poseOnTrack(sim.track, s);
  sim.vehicle.reset(pose, { x: pose.frame.fwd.x * speed, y: pose.frame.fwd.y * speed, z: pose.frame.fwd.z * speed });
  sim.world.step();                              // new colliders become visible to the wheel rays
  settle(sim);
  sim.landing = null;
  sim.hanging = false;
  sim.stuckFor = 0;
  sim.state = 'playing';
  refresh(sim);
  sim.sMax = Math.max(sim.sMax, s);
}

export function disposeSim(sim) {
  sim.vehicle.dispose();
  sim.chunks.clear();
  sim.gunners.clear();
  sim.eggs.clear();
  sim.obstacles.clear();
  sim.rockets.length = 0;
  sim.scheduled.clear();
  sim.world.free();
  sim.state = 'disposed';
}
