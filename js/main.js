// Glue: boots the physics, builds the scene, runs the fixed-step loop and
// draws. This build is the driving-feel slice: one hand-written test track,
// no gunners yet, and a key that blasts the buggy on demand.

import * as THREE from '../vendor/three.module.js';
import RAPIER from '../vendor/rapier.mjs';
import { TUNING } from './core/tuning.js';
import { NO_INTENT } from './core/intent.js';
import { frameAt } from './core/track.js';
import { buildTestTrack, pieceStart } from './core/testTrack.js';
import { createSim, stepSim, disposeSim, blastBeside, teleport, heightReached, isFalling } from './sim/sim.js';
import { autopilot } from './sim/autopilot.js';
import { createScene, addClouds } from './render/scene.js';
import { createTrackRenderer } from './render/trackMesh.js';
import { createBuggy } from './render/buggy.js';
import { createChaseCamera } from './render/camera.js';
import { createFx } from './render/fx.js';
import { createHud } from './ui/hud.js';
import { createInput } from './input.js';

const params = new URLSearchParams(location.search);
const hud = createHud();

try {
  await RAPIER.init();
} catch (err) {
  hud.bootError(`The physics engine could not start.\n${err?.message ?? err}`);
  throw err;
}

const dt = TUNING.dt;
const track = buildTestTrack(TUNING);
const view = createScene(document.getElementById('stage'));
const trackRenderer = createTrackRenderer(view.scene, view.renderer, TUNING);
trackRenderer.addAll(track.frames);
addClouds(view.scene, track.frames);
const buggy = createBuggy(TUNING);
view.scene.add(buggy.group);
const chase = createChaseCamera(view.camera, TUNING);
const fx = createFx(view.scene);

let sim = null;
let prev = null, cur = null;          // buggy pose before and after the latest step, for smooth drawing
let acc = 0, paused = false, auto = params.has('auto'), pitchKeys = params.has('pitch');
let stepMs = 0, time = 0;
const firstS = Math.max(6, Math.min(track.length - 10, Number(params.get('s')) || 6));

const snapshot = () => ({ p: { ...sim.car.p }, q: { ...sim.car.q } });

function start(s = firstS) {
  if (sim) disposeSim(sim);
  sim = createSim({ RAPIER, track, tuning: TUNING, startS: s, options: { boostAllowed: true, pitchKeys } });
  prev = cur = snapshot();
  acc = 0;
  chase.snap();
  hud.mode(pitchKeys);
}

const input = createInput({
  onCommand(command) {
    if (command === 'restart') { paused = false; start(); }
    else if (command === 'pause') paused = !paused;
    else if (command === 'blast') blastBeside(sim, (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 2.5), -1 + Math.random() * 2);
    else if (command === 'variant') { pitchKeys = !pitchKeys; sim.options.pitchKeys = pitchKeys; hud.mode(pitchKeys); }
  },
  onBlur() { paused = true; },
});

function handle(events) {
  for (const e of events) {
    if (e.type === 'blast') { fx.blast(e.p, e.strength); chase.kick(0.5 + e.strength); }
    else if (e.type === 'land') chase.kick(Math.min(0.5, e.speed * 0.012));
  }
}

function step() {
  const t0 = performance.now();
  const intent = sim.state !== 'playing' ? NO_INTENT : auto ? autopilot(sim) : input.intent();
  prev = cur;
  handle(stepSim(sim, intent));
  cur = snapshot();
  stepMs += (performance.now() - t0 - stepMs) * 0.05;
}

function advance(real) {
  acc += real;
  let n = 0;
  while (acc >= dt && n < TUNING.maxStepsPerFrame) { step(); acc -= dt; n++; }
  if (n === TUNING.maxStepsPerFrame) acc = 0;           // never try to catch up after a long stall
}

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), pa = new THREE.Vector3(), pb = new THREE.Vector3();

function draw(real) {
  const alpha = paused ? 1 : acc / dt;
  pa.copy(prev.p).lerp(pb.copy(cur.p), alpha);
  qa.copy(prev.q).slerp(qb.copy(cur.q), alpha);
  const pose = { p: pa, q: qa };
  const car = sim.car, near = sim.near;
  time += real;

  buggy.update(pose, sim.vehicle.wheels(), { boosting: car.boosting, speed: car.speed, time });
  view.followSun(pose.p);

  const falling = isFalling(sim) && car.p.y < near.frame.p.y - 2;
  chase.update(real, {
    p: pose.p,
    trackFwd: frameAt(track.frames, near.s + TUNING.camera.lookAhead, track.ds).fwd,
    trackY: near.frame.p.y,
    airborne: car.airborne, speed: car.speed, boosting: car.boosting, falling,
  });

  let target = null;
  if (car.airborne && car.airborneFor > 0.15 && sim.landing) {
    target = sim.landing.hit
      ? { point: sim.landing.point, normal: sim.landing.normal, miss: false }
      : { point: near.frame.p, normal: near.frame.up, miss: true };
  }
  fx.setLanding(target, time);
  fx.update(real);

  hud.set({ height: heightReached(sim), speed: car.speed });
  if (sim.state === 'dead') hud.banner('You fell.\nPress R to restart', true);
  else if (paused) hud.banner('Paused\nPress P to carry on');
  else if (sim.sCur > track.length - 30) hud.banner('End of the test track.\nPress R to restart');
  else hud.banner(null);

  view.render();
}

let last = performance.now();
function frame(now) {
  const real = Math.min(0.25, (now - last) / 1000);
  last = now;
  if (!paused) advance(real);
  draw(real);
  requestAnimationFrame(frame);
}

start();
hud.ready();
requestAnimationFrame(frame);

// Dev hook for automated checks and tuning from the console.
window.__rr = {
  get sim() { return sim; },
  get state() {
    const c = sim.car;
    return {
      state: sim.state, paused, tick: sim.tick, s: +sim.sCur.toFixed(2), sMax: +sim.sMax.toFixed(2),
      height: +heightReached(sim).toFixed(2), speed: +c.speed.toFixed(2), lateral: +sim.near.lateral.toFixed(2),
      wheelsDown: c.wheelsDown, airborne: c.airborne, upDot: +c.upDot.toFixed(3),
      landing: sim.landing ? { hit: sim.landing.hit } : null, counters: { ...sim.counters },
    };
  },
  get perf() { return { stepMs: +stepMs.toFixed(3), calls: view.renderer.info.render.calls, triangles: view.renderer.info.render.triangles, geometries: view.renderer.info.memory.geometries }; },
  // Browsers pause animation frames in hidden tabs: run n steps and draw once.
  tick(n = 1) { for (let i = 0; i < n; i++) step(); acc = 0; draw(dt); return this.state; },
  // Runs n steps with a fixed intent instead of the keyboard, then draws.
  drive(intent, n = 60) {
    for (let i = 0; i < n; i++) { prev = cur; handle(stepSim(sim, { ...NO_INTENT, ...intent })); cur = snapshot(); }
    acc = 0; draw(dt); return this.state;
  },
  blast(side = -3, ahead = 0) { blastBeside(sim, side, ahead); },
  teleport(s, speed = 0) { teleport(sim, s, speed); prev = cur = snapshot(); chase.snap(); },
  goto(tag, speed = 0) { this.teleport(pieceStart(track, tag) + 2, speed); },
  autopilot(on = true) { auto = on; },
  variant(on) { pitchKeys = on ?? !pitchKeys; sim.options.pitchKeys = pitchKeys; hud.mode(pitchKeys); },
  pause(on = true) { paused = on; },
  blur() { window.dispatchEvent(new Event('blur')); return this.state; },
  restart: () => start(),
  pieces: track.pieces.map((p) => `${p.tag}@${p.s0}`),
};
