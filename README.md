# Rocket Ridge (working title)

Drive a chunky off-road buggy up a narrow track in the sky while stick-figure
gunners fire rockets at you. Blasts throw the buggy into the air; you fight to
land back on the track. Falling off ends the run.

**Where it stands:** Phases 0 and 1 of the
[plan](docs/plans/2026-11-17-feat-rocket-ridge-buggy-climb-plan.md) are built.
That is the driving-feel slice: one hand-written test track, no gunners yet,
and a key that blasts the buggy on demand. The endless track, gunners, tiers,
boost gate and eggs come in Phases 2 to 6, after the feel check below.

## Run it

```bash
npm start
```

Then open http://localhost:8138. Nothing is fetched from the network; three.js
r187 and Rapier 0.21.0 are in `vendor/`.

```bash
npm test
```

```bash
npm run tune
```

`npm run tune` prints how often a side blast is survived by a player who
cancels drift in the air and by one who does nothing.

## Controls

| Key | On the ground | In the air |
|---|---|---|
| W / ↑ | Accelerate | Ease forward along the track |
| S / ↓ | Brake, then reverse | Air brake |
| A D / ← → | Steer | Drift sideways (the main way to save a landing) |
| Shift or Space | Boost | Thruster along the nose |
| B | Blast me (test key) | same |
| V | Switch the air-control variant | same |
| R / P or Esc | Restart / pause | same |

A green ring shows where the buggy will land. A red ring on the track means
the current path misses.

## Feel check (yours to sign off before Phase 2)

Play for a few minutes and judge each line. Numbers to change are all in
`js/core/tuning.js`.

- [ ] Driving alone is fun: acceleration, top speed (about 100 km/h), braking and steering feel right.
- [ ] The tightest curve and the 4.5 m narrow stretch are hard but fair.
- [ ] The ramp and gap are clearable at speed and land cleanly on the green pad.
- [ ] Pressing **B** clearly launches the buggy. It tumbles, then levels out.
- [ ] Saving a landing with **A / D** takes effort; doing nothing often loses it on the narrow stretch.
- [ ] Boost on the ground and as a thruster in the air both feel useful.
- [ ] Nothing jitters at rest, and nothing snags along the track.
- [ ] Air control: press **V** to try W / S as nose-down / nose-up with a weaker levelling assist. Pick one.
- [ ] It holds 60 frames a second at full window. (The headless physics step takes under 0.1 ms; the frame rate itself could not be measured in the app's preview pane, which throttles animation.)

## Dev hooks

URL: `?s=<metres>` starts further along the track, `?auto` lets the autopilot
drive, `?pitch` starts in the other air-control variant.

Console, as `window.__rr`:

| Call | Does |
|---|---|
| `state`, `perf`, `pieces` | Current run, timings, and where each piece of the test track starts |
| `tick(n)` | Run n physics steps and draw once (hidden tabs pause animation) |
| `drive({ throttle, steer, boost }, n)` | Run n steps with a fixed input |
| `blast(side, ahead)` | Blast `side` metres to the right of the buggy (negative is left) |
| `teleport(s, speed)`, `goto(tag, speed)` | Jump to a distance or a named piece |
| `autopilot(on)`, `variant(on)`, `pause(on)`, `restart()` | As named |

## Layout

```
js/core/    pure logic: no DOM, no three.js, no Rapier
js/sim/     physics (Rapier), no DOM, so it runs under node --test
js/render/  three.js drawing
js/ui/      HTML readouts
tests/      node --test
tools/      serve.py (no-store static server), tune.mjs
vendor/     three.js r187, Rapier 0.21.0 (single file, WebAssembly inlined)
```

Rules that hold everywhere: physics runs at a fixed 1/60 s; every tunable
number is in `js/core/tuning.js`; the buggy's own axes are +X forward, +Y up,
+Z right; drawing, sound and readouts only read from the sim, never write.
