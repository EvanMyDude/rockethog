# Rocket Ridge (working title)

Drive a chunky off-road buggy up an endless, narrow track in the sky while
stick-figure gunners on floating platforms fire rockets at you. Blasts throw
the buggy into the air; you fight to land back on the track. Falling off ends
the run. The higher you climb, the harder it gets and the stranger the world
becomes.

**Where it stands:** all seven phases of the
[plan](docs/plans/2026-11-17-feat-rocket-ridge-buggy-climb-plan.md) are built
and pass their automated checks. What is left is yours: play it and say what
feels wrong (see "What to check by playing").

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

`npm run tune` prints the balance tables (add `-- --long` for a 30 km drive).

## Controls

| Key | On the ground | In the air |
|---|---|---|
| W / ↑ | Accelerate | Ease forward along the track |
| S / ↓ | Brake, then reverse | Air brake |
| A D / ← → | Steer | Drift sideways (the main way to save a landing) |
| Shift or Space | Boost, once the gate has granted it | Thruster along the nose, drains twice as fast |
| B | Blast yourself: a last-ditch kick up and back toward the middle of the track. Full strength even in mid-air; recharges in 3 s | same |
| H | Horn | same |
| Enter | Start, or go again | |
| R / T | Restart at once / back to the title | |
| P or Esc / M | Pause / mute | |
| 1 to 6 | On the title screen: step through what you own for each garage slot | |

Gamepad: left stick steers, right trigger drives, left trigger brakes, A or
the right bumper boosts, X blasts, Y honks, Start pauses.

The pause screen lists the same controls as the title screen.

## How it plays

- **No health bar.** The only way to lose is to leave the track.
- **Every rocket is announced.** The gunner's launcher glows, a line shows the
  shot, and a ring on the track marks where it will land and how big the blast
  is, with an inner ring closing in as it arrives. Rockets you cannot see get
  an arrow at the screen edge. Speed up, slow down or steer to be elsewhere.
- **A blast throws you high and you hang there.** While a blast has you in the
  air the buggy falls at half weight: about 2 s aloft from a typical hit, nearly
  3 s from a direct one or your own B.
- **In the air, A / D move you.** A green ring shows where you will land; a red
  ring on the track means your path misses. The buggy levels itself after a
  short tumble.
- **Boost is earned every run.** A glowing gate about 60 m up grants it. Straight
  after is a hill too steep to climb without boost: fail it and you roll back,
  you do not die. Later, some jumps need boost; each has a blue refill pad.
- **Eggs** glow at the edge of the track and in the arc of jumps, from the gate
  onward (an egg refills the boost, so there are none while boost is locked).
  Each unlocks the next cosmetic for the tier it was found in, saved at once.
- **Tiers:** Foothills, The Gate (60 m), Cloud Deck (180 m), Golden Hour
  (320 m), Aurora (500 m), Starfield (720 m), Orbit (1000 m), then "Beyond".
- **Sound:** a soft rush of air and tyre hum that grows with speed, and a
  looping tune that builds as things heat up: chords on a quiet climb, then a
  bass line, drums and a lead as you climb higher, rockets are aimed at you,
  or a blast has you in the air. M mutes everything.

## What to check by playing

- [ ] It holds 60 frames a second at full window. (The physics step measures
      0.04 ms; the frame rate could not be measured in the app's preview pane.)
- [ ] The first minute teaches enough: the quiet railed start, the first
      rockets, the hint about A / D.
- [ ] Rockets feel dodgeable once you read the ring, and the rate feels right
      low down and hectic high up.
- [ ] The boost hill makes its point without being annoying.
- [ ] Blast airtime: long enough to enjoy, and the landing still readable.
      To change it, see `blast.peakUp` (how high) and `blast.airGravity` (how
      long it hangs) in `js/core/tuning.js`.
- [ ] Sound: nobody has listened to the new driving sound or the tune yet.
      Levels are in `sound` and `music` in `js/core/tuning.js`; the notes are
      in `js/core/music.js` (M mutes).
- [ ] The surprises higher up are worth the climb. `?tier=4`, `?tier=5` and
      `?tier=6` start you there.

## Not built, or built more simply than planned

- The track is removed 80 m behind you but does not visibly crumble first.
- There are no chevrons before jumps; ramps are orange and landing pads green.
- The "stranded" countdown does not exist because nothing off the track can be
  stood on (gunner platforms are not solid).
- Frames of track already driven are kept in memory for the whole run (about
  0.6 MB per kilometre).

## Dev hooks

URL: `?seed=7` fixes the track, `?tier=3` or `?h=400` starts higher up,
`?fresh` ignores the save, `?auto` lets the autopilot drive, `?go` skips the
title, `?test` loads the hand-written feel track, `?dev` turns on **V** (switch
W / S to nose-down / nose-up in the air).

Console, as `window.__rr`:

| Call | Does |
|---|---|
| `state`, `perf`, `pieces`, `save` | Current run, timings, the track's pieces, the save |
| `audio` | Audio context state, mute, the tune's smoothed intensity, whether a blast has the buggy hanging |
| `tick(n)` | Run n physics steps and draw once (hidden tabs pause animation) |
| `drive({ throttle, steer, boost }, n)` | Run n steps with a fixed input |
| `blast(side, ahead)` | Blast `side` metres to the right of the buggy (negative is left) |
| `teleport(s, speed)`, `goto(tag, speed)` | Jump to a distance, or to the next piece with that tag |
| `autopilot(on)`, `variant(on)`, `pause(on)`, `restart()`, `grantEgg(tier)` | As named |

## Layout

```
js/core/    pure logic: no DOM, no three.js, no Rapier
js/sim/     physics (Rapier), no DOM, so it runs under node --test
js/render/  three.js drawing
js/ui/      HTML readouts, screens, garage
tests/      node --test
tools/      serve.py (no-store static server), tune.mjs
vendor/     three.js r187, Rapier 0.21.0 (single file, WebAssembly inlined)
```

Rules that hold everywhere: physics runs at a fixed 1/60 s; every tunable
number is in `js/core/tuning.js`, `js/core/difficulty.js` or `js/core/tiers.js`;
the buggy's own axes are +X forward, +Y up, +Z right; drawing, sound and
readouts only read from the sim, never write; each subsystem draws its random
numbers from its own seeded stream.
