---
title: "feat: Rocket Ridge, a rocket-dodging buggy climb"
type: feat
status: active
date: 2026-11-17
---

# ✨ feat: Rocket Ridge, a rocket-dodging buggy climb (working title)

## Context

`~/Desktop/ClaudeRocket` is an empty folder. The goal is a new browser game: you drive a chunky off-road buggy up an endless, narrow track that winds into the sky while stick-figure gunners on side platforms fire rockets at you. Blasts throw the buggy into the air; you fight to land back on the track. Falling off ends the run. The higher you climb, the harder it gets and the stranger the world becomes.

Decisions already made with you:

- **Desktop browser only.** No glasses or stereo support, ever. Dark skies, pure black and an HTML HUD are all allowed.
- **Easter eggs are both** altitude tiers that change the world **and** risky collectible eggs that unlock cosmetics and gags kept between runs.
- **Boost is earned mid-run, every run.** Locked at the start, granted at the first gate, needed afterwards.
- **The vehicle is an original design**: boxy tub, roll cage, four oversized wheels, rear boost nozzles, whip antenna. It does not copy the name or look of any existing game's vehicle.

After approval, step one copies this plan to `docs/plans/2026-11-17-feat-rocket-ridge-buggy-climb-plan.md` in the project (plan mode only lets me write here).

## Progress

- [x] Phase 0: scaffold and stack proof (2026-11-17).
- [x] Phase 1: driving feel. Signed off by Evan 2026-11-17 ("Feels good, continue").
- [x] Phase 2: endless seeded track, run loop, save.
- [x] Phase 3: gunners, rockets, explosions, fairness rules, sound.
- [x] Phase 4: difficulty curve, tiers, boost gate and hill, boost jumps, obstacles.
- [x] Phase 5: eggs, unlocks, garage.
- [x] Phase 6: balance tables, gamepad, 30 km drive. Frame rate and feel still need a person.

81 automated tests pass. From `npm run tune`: the gate is reached in a median of 55 s; a
drift-cancelling autopilot that never dodges lasts 240 s or more from the first three tiers and
84 to 147 s from the higher ones, against 19 to 46 s hands-off; unfair shots are zero at every
tier; a 30 km drive finishes with at most 9 chunks alive.

Changes from the plan made while building:

- **Heights are lower than planned**, so the surprises arrive sooner: gate at 60 m (not 90),
  then 180, 320, 500, 720 and 1000 m. At the planned heights Orbit was a 17-minute climb.
- **The airborne buggy follows gentle bends for free**, and gunners never aim at a bend it
  could not follow. Without this, a blast on any curve threw the buggy straight off while the
  track bent away faster than air drift could correct. This was the largest fairness fix.
- **The crossing rule is 20 m, not 30 m**, because a hairpin's two legs are 24 m apart.
- **In the air the nose is pulled toward the track direction**, not the direction of drift.
- **Lying on the deck is neither driving nor flying**, so the free hop handles a buggy on its roof.
- **Rolling backwards fast brakes by itself**, so failing the boost hill is not a crash.
- **Rails are 1.2 m tall**; at 0.7 m the buggy rode over them.
- **Gunner platforms are not solid**, so nothing off the track can be stood on and the
  "stranded" countdown is not needed.
- **Golden Hour's gag is gunners dancing after a hit; Aurora's is firework blasts; Starfield
  has a moon and a whale; Orbit has the planet below and a giant waving figure.**
- Not built: the visible crumble before track is removed, chevrons before jumps, trimming of
  old frames from memory.

From Evan's first playtest (2026-11-17):

- **No eggs before the gate.** An egg is a boost refill, so none appear while boost is locked.
- **B is a real control, not a test key**: the player's own blast, set off just below the buggy
  on the side it has strayed to, so it is thrown up and back toward the middle. It is full
  strength even in mid-air (rocket hits in mid-air stay at a quarter), recharges in 3 s, and
  has its own small meter. It is not counted in the fairness counters.
- **The pause screen lists the controls**, the same list as the title screen, and both list B.

From Evan's second playtest (2026-12-12):

- **About twice the airtime from a blast.** While a blast has the buggy airborne it falls at
  half weight (`blast.airGravity` 0.5), and the upward kick falls off a little more gently
  with distance (`blast.upFalloff` 0.8). A typical rocket hit now gives about 2.1 s in the
  air and 6 m of height (was 0.9 s, 2 m); a direct hit 2.9 s and 12 m (was 1.4 s, 5.5 m);
  the player's own blast 2.8 s (was 1.3 s). Jumps, the generator and Orbit's low gravity
  are untouched: the hang applies only after a blast, and ends on touchdown or once the
  buggy is lost below the track.
- **The sideways push is unchanged in metres per second.** Its cap is still worked out from
  the flight time under full gravity, so all of the extra hang is time to correct, not
  extra sideways throw. Capping it on the real, longer flight doubled the push and needed
  near-perfect steering on the 4.5 m track.
- **Gunners now check where a hit could land the buggy**, not only where it is when the
  rocket lands: no gap, and no bend tighter than 20 m radius, out to the longest blast flight
  at the fastest the buggy could be going. Checking every bend the free follow cannot take
  over that stretch would have cut the rockets to a third, so gentler bends are left to air
  drift and the air brake. Starfield and Orbit fire about 40% fewer rockets than before
  (9 to 10 a minute, was 15 to 17).
- **The landing ring looks up to 6 s ahead** (was 3 s) and uses the lighter gravity.
- **The engine note is gone.** Driving is now a rush of air and a tyre hum made from
  filtered noise, about 10 dB quieter than the old engine; boost is a smoother, lower roar.
- **A background tune** (js/core/music.js for the notes and rules, js/music.js plays it): one
  original 8-bar loop at 116 BPM in four layers, chords always, then bass, drums and a lead,
  faded in by one smoothed intensity built from the height's difficulty, rockets aimed or
  flying, and a blast having the buggy in the air. Not yet listened to by a person.

94 automated tests pass. From `npm run tune -- --n 6`: unfair shots zero at every tier; the
drift-cancelling autopilot saves every blast on a straight at all three settings while
hands-off saves 22%, 0% and 0% (was 82%, 32%, 8%: twice the flight carries twice as far
with no steering); in whole runs the drift-cancelling autopilot lasts the full 240 s from
every tier against 20 to 53 s hands-off.

## What gets built

### The run

`BOOT → TITLE → PLAYING ⇄ PAUSED → FALLING → DEAD`

1. **Boot**: loading screen while the physics module starts; a plain error screen if it cannot.
2. **Title**: best height, eggs found, garage, "press any key".
3. **Playing**: the first 150 m of track is wide, railed and has no gunners. The first gunner stands by a wide railed stretch and gives a mostly vertical blast, with an on-screen hint: "A / D in the air: land on the ring". Hints fade after a few runs (tracked in the save).
4. **The gate** (about 90 m up, tuned so a typical run reaches it in 45 to 60 s): a full-width glowing arch grants boost with a one-second slow-motion beat. The first thing after it is a **boost hill**, too steep without boost. If you do not boost you roll back; you do not die. The key prompt stays up until boost is first used.
5. **Falling**: once the buggy is below the track with no landing predicted, gunners stop firing and the camera stops descending and looks down. Controls stay live, so a boost save can still return to play.
6. **Dead**: results within 0.8 s: height, best, tier name, eggs, new unlocks, the run's seed. **R restarts instantly from any state.**
7. Pause on Esc or P. Losing focus or hiding the tab pauses automatically and clears held keys.

Each run uses a random seed, shown on the results screen and replayable with `?seed=`.

### Controls

| Key | On the ground | In the air |
|---|---|---|
| W / ↑ | Accelerate | Ease forward along the track |
| S / ↓ | Brake; held near a standstill it reverses (slow) | Air brake |
| A D / ← → | Steer (steering lock shrinks as speed rises) | **Drift sideways**, the main way to save a landing; the buggy leans |
| Shift or Space | Boost (once unlocked) | Thruster along the nose with a little lift, drains twice as fast |
| H | Horn (horns are unlockable) | same |
| R / Esc or P / M | Restart / pause / mute | same |

A standard gamepad maps onto the same intents in the last phase.

In the air the keys move **where** the buggy goes, because position is what ends a run. Orientation is helped: the tumble plays out freely for the first 0.3 s after a blast, then an assist levels the buggy toward the surface it is about to land on. What is left to skill: cancelling sideways drift without overshooting, choosing to carry or shed speed, boost timing, and changing speed to dodge a telegraphed rocket.

At the Phase 1 feel check you try one alternative: W / S as nose-up and nose-down with a weaker levelling assist. You pick the one that feels better.

### Rules that keep it fair

| Situation | Rule |
|---|---|
| Any rocket | The gunner raises the launcher and a ring appears on the track at the predicted impact for the whole 0.6 to 1.0 s wind-up. Off-screen rockets get an arrow at the screen edge. |
| Sideways blast on a narrow track | Blasts are shaped along the track: big upward kick and spin, moderate push along the track, and a sideways push capped at what air drift can cancel in the time available (half of that early on, rising to 90%). |
| Hit while already airborne | Blast strength drops to a quarter. |
| Chain hits | No full-strength blast until three wheels have been down for 0.7 s. |
| Start of a run | No firing for 3 s after the buggy first moves. |
| Gaps and the gate | Stretches flagged `noFire` (gate tutorial, every run-up, gap and landing pad) are never targeted. |
| Gunners behind you | A gunner may start aiming only while 15 to 120 m ahead, and stops once passed. |
| Blind crests | No gap, obstacle, sudden narrowing or tightest curve within 2 s of travel after a crest. Chevrons 50 m before every gap, a different colour for boost gaps. |
| Boost gaps | Each one has a full-refill boost pad at the start of its run-up, a straight run-up and a straight, obstacle-free landing pad. |
| Stuck or upside down | Fewer than two wheels down and almost stationary for 1.5 s triggers a free hop that rights the buggy, points it up the track and gives 2 s without incoming fire. |
| Stranded off the track | A visible 3-2-1, then the run ends. |
| Landing | A ring shows where the buggy will land on its current path. If it will miss, the ring turns into a red marker with an arrow to the nearest track edge. |

No health bar. Rocket count in the air is capped by tier (1 rising to about 6) with a minimum time between impacts. No homing rockets.

### Boost

Locked at run start. The gate is a progress threshold with the arch as its visual, so it cannot be missed, skipped by a blast, or undone by reversing. The meter drains while held, refills slowly on the ground, and gets a chunk back from each near-miss rocket, each egg, and fully from boost pads. It adds forward push and raises the speed cap. In the air it is a thruster, which makes it the recovery tool too.

### Tiers (altitude surprises)

Height means the height of the track at the furthest point you have reached, so being blasted upward never counts.

| Height | Name | World change | Gag |
|---|---|---|---|
| 0 m | Foothills | Dawn sky, rails, no gunners at first, then one rocket at a time | none |
| 90 m | The Gate | Boost arch, boost hill, first boost gap | Unlock fanfare and slow-motion beat |
| 250 m | Cloud Deck | Track pierces a cloud layer, rails gone | Gunners wear party hats; confetti in blasts |
| 450 m | Golden Hour | Low sun, long shadows, static obstacles appear | Gunners do a little dance after a hit |
| 700 m | Aurora | Night sky with aurora, gunners in pairs | Rockets burst like fireworks |
| 1000 m | Starfield | Stars and a large moon, faster rockets | A whale drifts past in the distance |
| 1500 m | Orbit | Planet curve below, gravity eased to 80% | A giant stick figure waves from the horizon |
| every +500 m | Beyond | Palette cycles | Numbers keep rising, each clamped to a sane limit |

### Eggs (risky pickups)

Literal glowing eggs sit on dangerous spots that still have a way back: narrow side ledges joined to the track, the middle of a jump arc, ramp tops. Each egg belongs to its tier and grants the next locked item on that tier's list, so higher eggs give cooler things: paint jobs, horns, exhaust trails, antenna toppers, wheel styles, then cosmetic gags (big-head gunners, confetti blasts, gold buggy). When a tier's list is empty an egg gives a full boost refill and adds to the egg counter. Progress is saved the moment an egg is collected. The garage on the title screen equips what you own.

### Left out of the first version

Homing rockets, loose barrels, low-gravity pockets, spiral track pieces, eggs on gunner platforms, and flinging gunners by ramming them. Each one either removes counter-play or breaks the jump maths; they can come back later.

## Technical approach

### Stack (your house style, plus one physics library)

- Vanilla ES modules, no bundler, no runtime npm dependencies, all paths relative.
- **three.js r187**, `WebGLRenderer`, copied from `~/Desktop/MuseumOfBorrowedShadows/vendor/` (`three.module.js`, `three.core.js`, `THREE-LICENSE`).
- **Rapier 0.21.0** (`@dimforge/rapier3d-compat`, Apache-2.0): one file, `dist/rapier.mjs`, with the WebAssembly inlined, vendored as `vendor/rapier.mjs` plus its licence. This needs one download: `rapier3d-compat-0.21.0.tgz` from registry.npmjs.org (about 15 MB unpacked; only the 4.3 MB module and licence are kept).
- `npm test` runs `node --test tests/*.test.mjs` (Node 22.14). `npm start` runs a no-store Python server on port 8138.
- Procedural geometry and Web Audio synthesis only. No asset files. HTML and CSS for HUD and screens.

### Reuse from the sibling games

| Take | From | Becomes |
|---|---|---|
| `mulberry32`, `deriveSeed`, `pick`, `randInt`, `shuffle` | `~/OutOfFrame/js/rng.js` (branch `build/mvp`) | `js/core/rng.js` |
| Guarded, injected, versioned storage | `~/Desktop/MuseumOfBorrowedShadows/js/save.js` | `js/save.js`, key `rocketridge.v1` |
| No-store static server | `…/MuseumOfBorrowedShadows/tools/serve.py` | `tools/serve.py`, port 8138 |
| `tone()` envelopes, unlock on first gesture, master gain | `…/MuseumOfBorrowedShadows/js/audio.js` | `js/audio.js` |
| Pure key mapping on `e.code`, held keys cleared on blur | `…/MuseumOfBorrowedShadows/js/input.js` | `js/core/intent.js`, `js/input.js` |
| Dev hook with `tick()`, URL params, tune tool | `…/MuseumOfBorrowedShadows/js/main.js`, `tools/tune.mjs` | `window.__rr`, `?seed= ?tier= ?fresh`, `npm run tune` |
| `package.json`, `.gitignore`, `.claude/launch.json` shape | `…/MuseumOfBorrowedShadows/` | same, server name `rocket` |

### Layout

```
ClaudeRocket/
  index.html  styles.css  package.json  README.md  .gitignore  .nojekyll
  .claude/launch.json
  vendor/     three.module.js  three.core.js  rapier.mjs  + licences
  tools/      serve.py  tune.mjs
  js/core/    (pure: no DOM, no three, no Rapier)
              rng.js  vec.js  tuning.js  tiers.js  difficulty.js  speed.js
              track.js  chunks.js  spawn.js  enemy.js  rockets.js  blast.js
              flight.js  boost.js  run.js  unlocks.js  intent.js
  js/sim/     (Rapier, but no DOM, so it runs under node --test)
              world.js  vehicle.js  sim.js  autopilot.js
  js/render/  scene.js  sky.js  trackMesh.js  buggy.js  gunners.js  fx.js
              camera.js  eggs.js
  js/ui/      hud.js  screens.js  garage.js
  js/         main.js  input.js  audio.js  save.js
  tests/      *.test.mjs
  docs/plans/ 2026-11-17-feat-rocket-ridge-buggy-climb-plan.md
```

### Global constraints

- `js/core` never imports three or Rapier and never touches the DOM. `js/sim` never touches the DOM. Nothing touches the DOM at import time.
- Physics runs at a fixed 1/60 s. The frame loop adds real time to an accumulator, runs at most 5 steps per frame, and draws by blending previous and current poses for the buggy, rockets and gunners. Restart and teleport set a "snap" flag so nothing smears.
- Every tunable number lives in `js/core/tuning.js`, including gravity, mass and both speed caps.
- Buggy local frame: **+X forward, +Y up, +Z right** (Rapier's default; its forward-axis setter is oddly named, so we avoid it).
- Separate seeded streams per subsystem (`deriveSeed(seed, 'track' | 'spawn' | 'aim' | 'eggs')`), so retuning gunners never moves the track.
- **Progress** is tracked as `sCur` (nearest centreline point, searched near the last value, updated only while grounded) and `sMax`. Score is track height at `sMax`. Tier belongs to the chunk under the buggy. Difficulty is fixed when a chunk is generated, from that chunk's starting height.
- Gravity is one world-wide value per tier, changed only while grounded and eased over 2 s. Every ballistic calculation takes `g` as an argument.
- Only the chassis and static track pieces live in Rapier (target under 80 colliders; 0.21 walks every collider each step). Rockets, gunners and eggs are plain data.
- Collision groups: wheel rays hit the track group only. Rails are separate walls at least 0.6 m tall with zero friction.
- Render, audio and HUD only read events and poses. Events from every step in a frame are kept, never dropped.
- The generator keeps the whole route within 2 km of the start horizontally, and chunk geometry is built relative to its chunk origin, so no floating-origin shift is needed.

### One fixed step, in order (`js/sim/sim.js`, `stepSim(sim, intent)`)

1. **Gunners** (`core/enemy.js`): idle, aim, fire, reload; each shot must pass the rocket cap and the `noFire` checks.
2. **Rockets** (`core/rockets.js`): move; sweep a ray against the track; closest-approach test against the chassis; expire.
3. **Blasts** (`core/blast.js`): shaped velocity change on the chassis.
4. **Vehicle intent** (`sim/vehicle.js`): engine (force tapers to zero at the speed cap, plus drag), brake, steer, boost; in the air: drift, air brake, thruster, levelling assist, spin clamp.
5. `updateVehicle(dt)` then `world.step()`.
6. **Read back**: pose, `sCur` and `sMax`, swept egg pickup (radius 2.5 m), gate threshold, near-miss credit, landing, unstuck assist, falling and dead. Push events.
7. **Director**: add and remove chunk colliders and entities for the *next* step (ray queries only see collider changes after a step). At most one chunk is built per step. Chunks more than 80 m behind `min(sCur, sMax)` are removed, never one the chassis overlaps, and the track visibly crumbles 1.5 s before its collider goes.

After a restart or teleport, one settling step runs before play begins.

### Key contracts

```js
// js/core/track.js — endless seeded centreline, built from eased heading/grade/bank/width profiles
// frame = { s, p:{x,y,z}, fwd, right, up, width, gap, pad, rail, noFire, boostPad }
// spacing: at most 1 m or 3 degrees of turn per frame
export function createTrack(seed, { startHeight = 0, difficulty, tuning }) {
  /* → { ensure(sMax), frameAt(s), nearest(p, hintS, window) } */
}

// js/core/speed.js — 1D speed along the track (engine curve, drag, grade); shared by the
// gap check, the autopilot and the aim tests
export function speedAt(frames, sFrom, sTo, vEntry, { boost, g, tuning }) { /* → m/s */ }

// js/core/flight.js — speed needed to clear a gap of length L, rising h, from a lip pitched θ
export const launchSpeed = (L, h, θ, g) =>
  Math.sqrt((g * L * L) / (2 * Math.cos(θ) ** 2 * (L * Math.tan(θ) - h)));
// predictLanding(p, v, g, castTrackRay) → { hit, point, s } using 1/30 s segments up to 3 s

// js/core/blast.js — velocity change in the track frame (m/s); the sim multiplies by mass
export function blastDeltaV(blast, car, frame, t) {
  const k = 1 - dist(blast.p, car.hitPoint) / t.radius;            // linear falloff
  if (k <= 0) return null;
  const weak = car.airborneFor > 0.15 || car.groundedFor < 0.7 ? t.chainScale : 1;
  const away = normalize(sub(car.com, blast.p));
  const latCap = t.latK * t.airDrift * t.airTime / (1 + Math.SQRT2); // what drift can cancel
  return {
    up:    t.peakUp * k * weak,
    along: dot(away, frame.fwd) * t.peakAlong * k * weak,
    lat:   clamp(dot(away, frame.right) * t.peakLat * k * weak, -latCap, latCap),
    spin:  t.peakSpin * k * weak,
  };
}

// js/sim/vehicle.js — hides Rapier's DynamicRayCastVehicleController
// createVehicle(RAPIER, world, pose, tuning) → { body, apply(intent, dt, ctx), read(), dispose() }
// read() → { p, q, v, w, speed, wheelsDown, airborneFor, groundedFor, upDot }

// js/sim/sim.js
// createSim({ RAPIER, seed, startHeight, tuning }) → sim;  stepSim(sim, intent) → events[];  disposeSim(sim)
// intent = { throttle: -1..1, steer: -1..1, boost: bool, horn: bool }
// event.type: telegraph | fire | blast | nearMiss | land | pickup | boostUnlocked | tier
//           | unstuck | fallStart | dead
```

### Physics choices (from the research)

- **Vehicle**: Rapier's built-in raycast vehicle controller behind `vehicle.js`. If it fails the feel gate, swap in a hand-written raycast suspension on the same body; nothing else changes.
- **Chassis**: one rounded box, `setCanSleep(false)`, continuous collision on, centre of mass lowered, belly friction near zero, ground clearance at least 0.35 m, wheel attachment points inside the chassis shape. Side grip ramps back in over 0.2 s after touchdown so landings slide instead of tripping.
- **Track collider**: one closed slab (at least 1 m thick) per 40 m chunk as a triangle mesh with `TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED`, attached to no rigid body. Neighbouring chunks share bit-identical seam vertices and overlap by one segment (the overlap is not drawn). Ramp lips are rounded.
- **Track shape limits**: curvature times half-width stays under 0.7; crests are gentle enough that the buggy stays down at top speed unless the piece is a flagged jump.
- **Self-crossing rule**: a new piece is rejected if it comes within 30 m horizontally of any non-neighbouring track or gunner platform from the last 600 m, at any height. On repeated failure the generator backs up one piece.
- **Gap rule**: speed needed is at most 80% of the speed `speedAt` says is reachable at the lip from a cautious entry speed; the landing pad covers every landing from slowest to fastest boosted arrival.
- **Camera**: aims along the track about 8 m ahead of `sCur`; velocity only adds a damped sideways offset. Widens with speed, shakes on blasts, pulls back in the air.

Starting values to tune in Phase 1: gravity 20 m/s²; top speed 28 m/s, 40 with boost, hard cap 60; steering lock 30° falling to 6°; wheel radius 0.55 m, suspension rest 0.5 m, travel 0.45 m, stiffness 30, damping 4.4 and 5.0; blast radius 9 m; air drift 9 m/s², air brake 6 m/s², forward ease 3 m/s²; track width 9 m narrowing to 4.5 m; buggy 3.8 m long by 2.0 m wide.

## Implementation phases

Each phase ends with something playable, passing tests and a local commit.

### Phase 0: Scaffold and prove the stack

- `git init` inside `ClaudeRocket` (today it falls inside the home-folder repo, so a commit would land there). Copy this plan into `docs/plans/`.
- `package.json`, `.gitignore`, `.nojekyll`, `tools/serve.py`, `.claude/launch.json`, `index.html`, `styles.css`.
- Vendor three r187 (local copy) and Rapier 0.21.0 (the one download).
- `js/core/rng.js`, `js/core/vec.js`, `js/save.js` with tests.
- `js/main.js`: fixed-step loop, a box falling onto a slab, `window.__rr.tick(n)`.
- **Exit**: `tests/stack.test.mjs` imports `vendor/rapier.mjs` in Node and shows (a) a box rests on a slab from above and is stopped from below, which settles triangle winding; (b) a collider created this step is hit by a ray only after a step. The same scene runs in the browser. If the vendored file will not import in Node, use an npm dev dependency of the same version for tests only.

### Phase 1: Driving feel (the gate for everything else)

- The real pipeline, not a mock: `core/track.js` frames → `core/chunks.js` → triangle-mesh colliders, fed by an **authored piece list**: a 4.5 m wide stretch, a tightest banked curve, a crest, a lip and gap, a chunk seam.
- `sim/world.js`, `sim/vehicle.js`, `core/intent.js`, `js/input.js`, `core/blast.js`, `core/flight.js`, `sim/autopilot.js`.
- `render/buggy.js` (original design, wheels follow the suspension), `render/camera.js`, predicted landing ring.
- Air control, levelling assist, unstuck hop, fall check, **R** restart, debug boost, dev key **B** and `__rr.blast(...)` to blast on demand.
- **Blast survival harness** (`tools/tune.mjs`): hundreds of blasts with a scripted "good player" and a no-input player.
- **Exit**: you sign off the feel checklist in the browser (driving alone is fun; a blast clearly launches the buggy; a save is achievable with effort and unlikely without; no jitter at rest; no snag on the seam; W / S variant chosen). Headless: rest height stable within 2 mm over 600 steps; autopilot holds within 0.5 m of the centreline on the tightest curve; good-player survival at least 99% at early strength, no-input survival clearly lower.

### Phase 2: Endless track and the run loop

- Piece grammar (straight, banked curve, climb, S-bend, hairpin, narrow bridge, ramp and gap) with eased joins; self-crossing rule; gap rule with `core/speed.js`; `noFire`, pad and chevron flags. The generator takes a difficulty function and a start height.
- Chunk add, remove and crumble; `core/run.js` state machine; `ui/hud.js` (height, best, tier); `ui/screens.js`; pause on blur and tab hide; save best.
- **Exit**: property tests over 200 seeds, run at start heights 0, 150, 400, 1000, 3000 and 10000 m: no self-crossing, frames well-formed, turn per frame within limits, slope and width in bounds, every gap passes the gap rule and has a pad, seams bit-identical, route within 2 km, generating 3 km then continuing equals 6 km in one go, backing-up rate under 5%. Autopilot clears every generated gap at slowest and fastest entry. Autopilot runs 20 km with no falls and no gunners. A mid-air restart equals a fresh start.

### Phase 3: Gunners, rockets, explosions

- `core/spawn.js` (platforms 12 to 25 m to the side and 2 to 6 m above the track, so rockets come down onto the deck), `core/enemy.js`, `core/rockets.js`, rocket cap, every rule in the fairness table.
- `render/gunners.js` (procedural stick figures, aim pose), `render/fx.js` (pooled particles, flash, shock ring, smoke trails), impact ring, screen-edge arrows, camera shake.
- `js/audio.js`: engine, launch, whoosh, explosion, landing thud, horn.
- First-run teaching stretch and hints.
- **Exit**: over 100 seeded autopilot runs, the counters for full-strength blasts while airborne, shots into `noFire` stretches, and shots from behind are all zero. Survival numbers from the harness hold with real gunners. Browser: a full run from title to results.

### Phase 4: Progression, tiers and boost

- `core/difficulty.js` (height to every tunable, each clamped), `core/tiers.js`, `render/sky.js` transitions, tier banner, tier gravity.
- Gate threshold and arch, slow-motion beat, boost hill, `core/boost.js`, boost pads, boost gaps (only after the gate), flames and sound, static obstacles (always leaving a lane of buggy width plus 1 m, never on a pad).
- **Exit**: tests prove nothing needing boost exists before the gate and the first such feature is the hill; a no-boost autopilot stalls on the hill without dying; difficulty outputs are monotonic and stay inside their limits to 10000 m; `?tier=N` starts at each tier with boost granted when past the gate. `npm run tune` shows survival falling steadily by tier and the gate reached in 45 to 60 s.

### Phase 5: Eggs, unlocks, garage

- Egg placement in `core/spawn.js` (every egg inside the reach of drift or boost and with a way back), `core/unlocks.js`, `render/eggs.js`, `ui/garage.js`, cosmetics in `render/buggy.js`, cosmetic gags, new unlocks on the results screen.
- **Exit**: tests for the next-locked rule, save at pickup, save round-trip, corrupt save resets cleanly, `?fresh` ignores the save, an egg collected on the step the run ends is still kept.

### Phase 6: Balance and polish

- `tools/tune.mjs` per-tier table: survival, rockets per minute, gap sizes, time to gate; prints a seed's track as text.
- Gamepad, audio pass, performance pass (instancing, pooled effects, pixel ratio capped at 2), `preventDefault` on game keys, README with controls and dev hooks.
- **Exit**: `stepSim` median under 1.5 ms; 60 fps at full window on this Mac; after a 30 km autopilot run, collider count and `renderer.info.memory.geometries` are bounded; physics at an offset of (2000, 4000, 2000) m still rests without visible jitter. Then ask before creating any GitHub repo or enabling Pages.

## Alternatives considered

- **Vite + TypeScript + npm packages**: the common setup, but it breaks the no-build style of your other games, and the single-file Rapier build removes the only reason to bundle.
- **Hand-written physics, no library**: keeps zero dependencies, but believable tumbling and landings are the whole pitch and a rigid-body engine gives them for free.
- **Jolt Physics**: a richer vehicle model with wheels that have real width, but a C++-style API with manual memory management. Worth revisiting only if both Rapier options fail the feel gate.
- **WebGPU renderer**: still marked experimental in three's own manual.
- **Free-tumble air control (keys only rotate the buggy)**: looks more "physical", but rotation cannot fix position, and position is what ends a run. Kept only as the W / S variant to try.

## System-wide impact

- **Interaction graph**: key press → intent → `stepSim` → (gunner fires → rocket → blast → chassis velocity → `world.step`) → events → effects, audio, HUD, save. Nothing downstream writes into the sim.
- **Failure handling**: a non-finite chassis pose ends the run instead of crashing. A chunk that fails to generate backs up one piece. Storage errors are swallowed. Audio stays silent until the first key press and is suspended while paused. Resuming resets the accumulator so there is no catch-up burst.
- **State lifecycle**: restart calls `disposeSim` (`removeVehicleController`, `world.free()`), disposes chunk geometry and pooled effects, resets camera, audio loops and timers, then rebuilds from the seed. A removed chunk frees its collider, mesh and entities together.
- **Cross-layer scenarios to test**: blast on a chunk seam; buggy blown backwards past the removal line; landing on an earlier or later leg of the track; restart mid-air; tab hidden mid-run then resumed; two physics steps in one frame both emitting events; egg collected on the dying step.

## Acceptance criteria

**Functional**
- [x] Accelerate, brake, reverse, steer and boost work on keyboard (and gamepad by Phase 6); boost is unavailable until the gate each run.
- [x] Track is endless, seeded, never crosses itself, and includes curves, ramps, gaps and obstacles.
- [x] Gunners on platforms telegraph and fire; explosions launch the buggy; air drift and boost can save a landing.
- [x] Falling off ends the run; height, best and seed are shown; R restarts from any state.
- [x] Difficulty rises with height: narrower track, tighter turns, longer gaps, more gunners, faster rockets.
- [x] Seven named tiers change the world; eggs unlock persistent cosmetics and gags; the garage equips them.
- [x] Every rule in the fairness table is enforced and counted in tests.

**Non-functional**
- [ ] `stepSim` median under 1.5 ms (measured: 0.04 ms average); 60 fps at full window on this Mac (not measured: needs a person).
- [x] Same seed and input script give an identical pose after 3,600 steps, across two processes on this machine.
- [x] Bounded colliders and geometries after 30 km; mid-air restart equals fresh start.
- [x] No network requests at runtime; works from a static server and from a GitHub Pages subpath.

**Quality gates**
- [x] `npm test` green, including generator property tests at six start heights and headless physics tests.
- [x] Phase 1 feel checklist signed off by you before Phase 2 starts.
- [x] README lists controls, URL params and `window.__rr`.

## Risks

| Risk | Mitigation |
|---|---|
| The vendored Rapier file will not import under Node | Checked first in Phase 0; npm dev dependency for tests only as the fallback |
| Built-in vehicle controller feels wrong on a narrow track | `vehicle.js` interface; hand-written suspension as the fallback |
| Blasts feel either weak or like a coin flip | Track-shaped blasts with a capped sideways push; survival harness with good-player and no-input policies from Phase 1 |
| Chassis snags on seams or beaches on a ramp lip | Shared seam vertices, overlap, rounded chassis and lips, slippery belly, unstuck hop |
| Ray queries one step behind collider changes | Director runs after the physics step; settling step after restart; Phase 0 test |
| Generated track is unfair at great height | Property tests at six start heights; every difficulty output clamped |
| Rapier 0.21 per-collider cost; chunk build hitches | Under 80 colliders; one chunk per step; measured in Phase 6 |

## Verification

1. `npm test` after every phase.
2. `npm start`, then open `http://localhost:8138` in the app's browser pane (`.claude/launch.json`, server `rocket`). The pane pauses animation when hidden, so call `__rr.tick(n)` before reading state or taking a screenshot.
3. Dev hooks: `?seed=7`, `?tier=4`, `?fresh`; `__rr.state`, `__rr.blast(...)`, `__rr.teleport(s)`, `__rr.autopilot(true)`, `__rr.blur()`, `__rr.perf`.
4. `npm run tune` for the survival and pacing tables.
5. You play it: the Phase 1 feel checklist, then a full run at the end of each later phase.

## Sources

- Sibling games: `~/Desktop/MuseumOfBorrowedShadows` (three r187, layout, server, save, audio, dev hook), `~/OutOfFrame` branch `build/mvp` (`js/rng.js`).
- Rapier JS 0.21.0: [package](https://www.npmjs.com/package/@dimforge/rapier3d-compat), [vehicle controller guide](https://rapier.rs/docs/user_guides/javascript/vehicle_controller/), [controller source](https://github.com/dimforge/rapier/blob/master/bindings/typescript/src.ts/control/ray_cast_vehicle_controller.ts), [per-collider step cost issue](https://github.com/dimforge/rapier/issues/1039).
- three.js r187: [release](https://github.com/mrdoob/three.js/releases/tag/r187), [WebGPU status](https://threejs.org/manual/#en/webgpurenderer), [Rapier vehicle example](https://threejs.org/examples/physics_rapier_vehicle_controller.html).
- Game feel: [Fix Your Timestep](https://gafferongames.com/post/fix_your_timestep/), [air-control sketch](https://github.com/isaac-mason/sketches/tree/main/sketches/rapier/dynamic-raycast-vehicle-controller), [explosion force model](https://docs.unity.com/en-us/engine/current/script-reference/unityengine/rigidbody/addexplosionforce).
