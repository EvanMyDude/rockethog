// Glue: boots the physics, builds the scene, runs the fixed-step loop, turns
// what the sim reports into pictures and sound, and keeps the save.

import * as THREE from '../vendor/three.module.js';
import RAPIER from '../vendor/rapier.mjs';
import { TUNING } from './core/tuning.js';
import { NO_INTENT } from './core/intent.js';
import { frameAt } from './core/track.js';
import { buildTestTrack, pieceStart } from './core/testTrack.js';
import { createEndlessTrack } from './core/generator.js';
import { TIERS, tierLabel } from './core/tiers.js';
import { newRun, runStep } from './core/run.js';
import { grantEgg, cycleSlot, lookOf } from './core/unlocks.js';
import { createSim, stepSim, disposeSim, blastBeside, selfBlast, selfBlastCharge, teleport, heightReached, isFalling, gunnerList } from './sim/sim.js';
import { autopilot } from './sim/autopilot.js';
import { createScene } from './render/scene.js';
import { createTrackRenderer } from './render/trackMesh.js';
import { createGunnerRenderer } from './render/gunners.js';
import { createEggRenderer } from './render/eggs.js';
import { createProps } from './render/props.js';
import { createBuggy } from './render/buggy.js';
import { createChaseCamera } from './render/camera.js';
import { createFx } from './render/fx.js';
import { createHud } from './ui/hud.js';
import { createGarage } from './ui/garage.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { musicIntensity, smoothIntensity } from './core/music.js';
import { ramp } from './core/difficulty.js';
import { loadSave, writeSave, recordRun, emptySave } from './save.js';

const params = new URLSearchParams(location.search);
const hud = createHud();

try {
  await RAPIER.init();
} catch (err) {
  hud.bootError(`The physics engine could not start.\n${err?.message ?? err}`);
  throw err;
}

// URL switches: ?seed=7 fixes the track, ?tier=3 or ?h=400 starts higher up,
// ?fresh ignores the save, ?test loads the hand-written feel track, ?dev turns on the V test key.
const testMode = params.has('test');
const dev = testMode || params.has('dev');
const fresh = params.has('fresh');
const fixedSeed = params.has('seed') ? Number(params.get('seed')) >>> 0 : null;
const startHeight = params.has('tier')
  ? TIERS[Math.max(0, Math.min(TIERS.length - 1, Number(params.get('tier')) || 0))].height + 2
  : Math.max(0, Number(params.get('h')) || 0);

const dt = TUNING.dt;
const view = createScene(document.getElementById('stage'));
const trackRenderer = createTrackRenderer(view.scene, view.renderer, TUNING);
const gunnerRenderer = createGunnerRenderer(view.scene);
const eggRenderer = createEggRenderer(view.scene);
const props = createProps(view.scene);
const buggy = createBuggy(TUNING);
view.scene.add(buggy.group);
const chase = createChaseCamera(view.camera, TUNING);
const fx = createFx(view.scene);
const audio = createAudio(TUNING);
let musicLevel = 0;                      // smoothed intensity of the background tune

let save = fresh ? emptySave() : loadSave();
const keep = () => { if (!fresh) writeSave(save); };

let run = newRun();
let sim = null, track = null, seed = 0;
let prev = null, cur = null;          // buggy pose before and after the latest step, for smooth drawing
let acc = 0, time = 0, stepMs = 0, slowUntil = 0;
let auto = params.has('auto'), pitchKeys = params.has('pitch');
const lastShooter = new Map();        // rocket id -> the gunner that fired it
let label = '', unlockedThisRun = [], boostPrompt = false, hinted = false, wasFalling = false;

const snapshot = () => ({ p: { ...sim.car.p }, q: { ...sim.car.q } });
const newSeed = () => fixedSeed ?? (Math.random() * 0x100000000) >>> 0;

const hooks = {
  chunkAdded(chunk, gunners, eggs, blocks) {
    trackRenderer.addChunk(track.frames, chunk.k);
    gunnerRenderer.add(chunk.k, gunners);
    eggRenderer.add(chunk.k, eggs);
    props.add(chunk.k, blocks ?? []);
    if (track.gateS > 0) trackRenderer.addArch(track.frames, track.gateS);
  },
  chunkRemoved(chunk) {
    trackRenderer.removeChunk(chunk.k);
    gunnerRenderer.remove(chunk.k);
    eggRenderer.remove(chunk.k);
    props.remove(chunk.k);
  },
};

function applyLook() {
  const look = lookOf(save);
  buggy.setLook(look);
  fx.setConfetti(look.gag === 'confetti' || (sim?.tier ?? 0) >= 4);        // from Aurora up, every blast is a firework
  gunnerRenderer.setGags({ big: look.gag === 'bigheads', party: (sim?.tier ?? 0) >= 2 });
}

// Throws the old world away and puts the buggy on the start line of a new one.
function build() {
  if (sim) disposeSim(sim);
  trackRenderer.clear();
  gunnerRenderer.clear();
  eggRenderer.clear();
  props.clear();
  seed = newSeed();
  track = testMode ? buildTestTrack(TUNING) : createEndlessTrack(seed, { tuning: TUNING, startHeight });
  sim = createSim({ RAPIER, track, tuning: TUNING, options: testMode ? { freeBoost: true, pitchKeys } : { pitchKeys }, hooks });
  prev = cur = snapshot();
  acc = 0; slowUntil = 0;
  unlockedThisRun = []; boostPrompt = false; hinted = false; wasFalling = false;
  label = tierLabel(heightReached(sim));
  view.setPalette(paletteFor(heightReached(sim)), true);
  chase.snap();
  hud.clearBanner();
  applyLook();
}

// Past the last named tier the look cycles through the earlier ones.
function paletteFor(height) {
  const last = TIERS[TIERS.length - 1];
  if (height < last.height + 500) return TIERS[sim.tier];
  return TIERS[2 + (Math.floor((height - last.height) / 500) % (TIERS.length - 2))];
}

function setPhase(event) {
  const before = run.phase;
  run = runStep(run, event);
  if (run.phase === before && event.type !== 'restart') return;
  hud.show(run.phase);
  audio.pause(run.phase === 'paused');
  if (run.phase === 'title') { hud.title(save); garage.render(save); }
  last = performance.now();              // never try to catch up on time spent paused
  acc = 0;
}

const garage = createGarage(hud.garageEl, (slot) => {
  save = cycleSlot(save, slot);
  keep();
  garage.render(save);
  applyLook();
  if (slot === 'horn') audio.horn(lookOf(save).horn);
});

const input = createInput({
  onKey(code) {
    audio.unlock();
    if (run.phase === 'title') garage.key(code);
  },
  onCommand(command) {
    if (command === 'padStart') command = run.phase === 'playing' || run.phase === 'paused' ? 'pause' : 'start';
    if (command === 'start') {
      if (run.phase === 'title') setPhase({ type: 'start', seed });
      else if (run.phase === 'dead') { build(); setPhase({ type: 'restart', seed }); }
    } else if (command === 'restart') { build(); setPhase({ type: 'restart', seed }); }
    else if (command === 'title' && run.phase !== 'playing') { build(); setPhase({ type: 'title' }); }
    else if (command === 'pause') setPhase({ type: 'pause' });
    else if (command === 'mute') audio.setMuted(!audio.muted);
    else if (command === 'horn') audio.horn(lookOf(save).horn);
    else if (command === 'blast' && run.phase === 'playing') selfBlast(sim);
    else if (dev && command === 'variant') { pitchKeys = !pitchKeys; sim.options.pitchKeys = pitchKeys; hud.hint(`Air control: <b>${pitchKeys ? 'pitch' : 'drift'}</b>`, 2); }
  },
  onBlur() { setPhase({ type: 'blur' }); },
});

function handle(events) {
  for (const e of events) {
    switch (e.type) {
      case 'telegraph': gunnerRenderer.warn(e, TUNING.blast.radius); audio.warn(); break;
      case 'cancel': gunnerRenderer.unwarn(e.claim); break;
      case 'fire': gunnerRenderer.fired(e.id); audio.launch(); break;
      case 'rocketEnd': gunnerRenderer.unwarn(e.claim); lastShooter.set(e.rocket, e.gunner); break;
      case 'blast':
        fx.blast(e.p, e.strength);
        audio.boom(e.strength);
        chase.kick(0.35 + e.strength);
        if (e.strength > 0 && e.rocket && sim.tier >= 3) gunnerRenderer.cheer(lastShooter.get(e.rocket));     // Golden Hour: they dance
        lastShooter.delete(e.rocket);
        if (e.strength > 0 && !e.self && !hinted && save.runs < 3) { hinted = true; hud.hint('<b>A / D</b> drift back over the track. Land on the ring.', 4.5); }
        break;
      case 'nearMiss': audio.nearMiss(); if (sim.boost.unlocked) hud.hint('Near miss: boost topped up', 1.4); break;
      case 'land': chase.kick(Math.min(0.5, e.speed * 0.012)); audio.thud(Math.min(1, e.speed / 30)); break;
      case 'unstuck': hud.hint('Back on your wheels', 1.6); break;
      case 'boostUnlocked':
        boostPrompt = true;
        slowUntil = performance.now() + 1000;                 // a one-second slow-motion beat
        hud.banner('BOOST UNLOCKED\nHold Shift', 'cool', 3.5);
        audio.fanfare();
        break;
      case 'tier':
        applyLook();
        break;
      case 'pickup': {
        const got = grantEgg(save, e.tier);
        save = got.save;
        keep();                                               // saved the moment it is collected
        eggRenderer.collect(e.id);
        fx.blast(e.p, 0, 'egg');
        audio.egg();
        if (got.item) { unlockedThisRun.push(got.item.name); hud.banner(`EGG!\nUnlocked: ${got.item.name}`, 'gold', 3); }
        else hud.hint('Egg: boost refilled', 1.6);
        break;
      }
      case 'dead': {
        const best = save.best;
        save = recordRun(save, e.height);
        keep();
        hud.results({
          height: e.height, best, isBest: e.height > best && e.height > 1, tier: tierLabel(e.height),
          hits: sim.counters.hits, nearMisses: sim.counters.nearMisses, eggs: sim.counters.eggs, unlocks: unlockedThisRun, seed,
        });
        setPhase({ type: 'died', result: { height: e.height } });
        break;
      }
      default:
    }
  }
}

function step() {
  const t0 = performance.now();
  const intent = auto ? autopilot(sim) : input.intent();
  prev = cur;
  handle(stepSim(sim, sim.state === 'playing' ? intent : NO_INTENT));
  cur = snapshot();
  stepMs += (performance.now() - t0 - stepMs) * 0.05;
}

function advance(real) {
  acc += real;
  let n = 0;
  while (acc >= dt && n < TUNING.maxStepsPerFrame && run.phase === 'playing') { step(); acc -= dt; n++; }
  if (n === TUNING.maxStepsPerFrame) acc = 0;           // never try to catch up after a long stall
}

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), pa = new THREE.Vector3(), pb = new THREE.Vector3(), v = new THREE.Vector3();

// Arrows at the screen edge for rockets the player cannot see.
function rocketArrows() {
  const out = [];
  const w = window.innerWidth, h = window.innerHeight;
  for (const r of sim.rockets) {
    v.set(r.p.x, r.p.y, r.p.z).project(view.camera);
    const behind = v.z > 1;
    if (!behind && Math.abs(v.x) < 0.94 && Math.abs(v.y) < 0.94) continue;
    let x = behind ? -v.x : v.x, y = behind ? -v.y : v.y;
    const k = 0.9 / Math.max(Math.abs(x), Math.abs(y), 1e-6);
    x *= k; y *= k;
    out.push({ x: (x * 0.5 + 0.5) * w, y: (-y * 0.5 + 0.5) * h, angle: Math.atan2(x, y) });
  }
  return out;
}

function draw(real, now) {
  const alpha = run.phase === 'playing' ? acc / dt : 1;
  pa.copy(prev.p).lerp(pb.copy(cur.p), alpha);
  qa.copy(prev.q).slerp(qb.copy(cur.q), alpha);
  const pose = { p: pa, q: qa };
  const car = sim.car, near = sim.near;
  const live = run.phase === 'playing';
  if (live) time += real;

  buggy.update(pose, sim.vehicle.wheels(), { boosting: car.boosting, speed: car.speed, time });
  view.update(real, pose.p);

  const falling = isFalling(sim) && car.p.y < near.frame.p.y - 2;
  if (falling && !wasFalling && live) audio.fall();
  wasFalling = falling;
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
  fx.update(live ? real : 0);
  gunnerRenderer.update(live ? real : 0, time, gunnerList(sim), sim.rockets, alpha, pose.p);
  eggRenderer.update(time, view.camera);
  props.update(real, time, sim.tier, pose.p);

  const height = heightReached(sim);
  const nowLabel = tierLabel(height);
  if (nowLabel !== label && live) {
    label = nowLabel;
    view.setPalette(paletteFor(height));
    hud.banner(nowLabel.toUpperCase(), 'gold', 3);
    audio.tier();
  }
  if (boostPrompt && car.boosting) boostPrompt = false;
  hud.set({ height, best: Math.max(save.best, height), speed: car.speed, eggs: sim.counters.eggs, tier: nowLabel });
  if (live || run.phase === 'paused') {
    hud.boost(testMode ? { unlocked: true, level: 1 } : sim.boost, boostPrompt);
    hud.arrows(live ? rocketArrows() : []);
    hud.blast(selfBlastCharge(sim));
  }
  hud.tick(now);
  if (!live) input.intent();                           // keeps gamepad buttons heard on the title and results screens
  const tension = musicIntensity({ playing: live, ramp: ramp(near.frame.p.y), threats: sim.scheduled.size, hanging: sim.hanging }, TUNING.music);
  if (run.phase !== 'paused') musicLevel = smoothIntensity(musicLevel, tension, real, TUNING.music);
  audio.update({ speed: Math.abs(car.speed) / TUNING.car.topSpeed, boosting: car.boosting, airborne: car.airborne, on: live, music: musicLevel });

  view.render();
}

let last = performance.now();
function frame(now) {
  const real = Math.min(0.25, (now - last) / 1000);
  last = now;
  if (run.phase === 'playing') advance(real * (now < slowUntil ? 0.3 : 1));
  draw(real, now);
  requestAnimationFrame(frame);
}

build();
hud.ready();
hud.show('title');
hud.title(save);
garage.render(save);
if (params.has('go')) setPhase({ type: 'start', seed });
requestAnimationFrame(frame);

// Dev hook for automated checks and tuning from the console.
window.__rr = {
  get sim() { return sim; },
  get save() { return save; },
  get state() {
    const c = sim.car;
    return {
      phase: run.phase, state: sim.state, seed, tick: sim.tick, s: +sim.sCur.toFixed(1), sMax: +sim.sMax.toFixed(1),
      height: +heightReached(sim).toFixed(1), tier: label, speed: +c.speed.toFixed(1), lateral: +sim.near.lateral.toFixed(2),
      wheelsDown: c.wheelsDown, airborne: c.airborne, upDot: +c.upDot.toFixed(3),
      boost: { ...sim.boost, level: +sim.boost.level.toFixed(2) }, gunners: gunnerList(sim).length, rockets: sim.rockets.length,
      landing: sim.landing ? { hit: sim.landing.hit } : null, counters: { ...sim.counters },
    };
  },
  get audio() { return { state: audio.state, muted: audio.muted, music: +musicLevel.toFixed(2), hanging: sim.hanging }; },
  get perf() { return { stepMs: +stepMs.toFixed(3), calls: view.renderer.info.render.calls, triangles: view.renderer.info.render.triangles, geometries: view.renderer.info.memory.geometries, chunks: sim.chunks.size }; },
  start() { if (run.phase !== 'playing') setPhase({ type: 'restart', seed }); return this.state; },
  // Browsers pause animation frames in hidden tabs: run n steps and draw once.
  tick(n = 1) { if (run.phase !== 'playing') this.start(); for (let i = 0; i < n && run.phase === 'playing'; i++) step(); acc = 0; draw(dt, performance.now()); return this.state; },
  // Runs n steps with a fixed intent instead of the keyboard, then draws.
  drive(intent, n = 60) {
    if (run.phase !== 'playing') this.start();
    for (let i = 0; i < n && run.phase === 'playing'; i++) { prev = cur; handle(stepSim(sim, { ...NO_INTENT, ...intent })); cur = snapshot(); }
    acc = 0; draw(dt, performance.now()); return this.state;
  },
  blast(side = -3, ahead = 0) { blastBeside(sim, side, ahead); },
  teleport(s, speed = 0) { teleport(sim, s, speed); prev = cur = snapshot(); chase.snap(); return this.state; },
  goto(tag, speed = 0) { return this.teleport((testMode ? pieceStart(track, tag) : track.pieces.find((p) => p.tag === tag && p.s0 > sim.sCur)?.s0 ?? sim.sCur) + 2, speed); },
  autopilot(on = true) { auto = on; },
  variant(on) { pitchKeys = on ?? !pitchKeys; sim.options.pitchKeys = pitchKeys; },
  pause(on = true) { if ((run.phase === 'paused') !== on) setPhase({ type: 'pause' }); },
  blur() { window.dispatchEvent(new Event('blur')); return this.state; },
  restart() { build(); setPhase({ type: 'restart', seed }); return this.state; },
  grantEgg(tier = 0) { handle([{ type: 'pickup', id: 'dev', tier, p: sim.car.p }]); return save; },
  get pieces() { return track.pieces.map((p) => `${p.tag}@${Math.round(p.s0)}`); },
};
