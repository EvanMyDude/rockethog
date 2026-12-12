// A gunner: wait, wind up with a visible warning, fire, reload. All of the
// rules that keep rockets fair live here, where they can be tested.

import { frameAt } from './track.js';
import { addScaled, dist } from './vec.js';

export const ENGAGE = Object.freeze({
  nearest: 15, farthest: 120,     // a gunner only starts aiming while this far ahead of the buggy
  reach: 95,                      // and only at a point this close to itself
  tightest: 1 / 20,               // never at a bend tighter than this, whatever the speed
  speedUp: 6,                     // how much the buggy might gain per second before the rocket lands
  retry: 0.3,
});

export const newGunner = (spawn, firstWait = 0) => ({ ...spawn, phase: 'idle', timer: firstWait, shot: null });

// Picks where a shot started now would land, or null if no fair shot exists.
//   ctx = { car: { s, speed }, track, d, rand, topSpeed, airFollow, blastFlight?, blastAlong? }
//   blastFlight: the longest a hit keeps the buggy airborne, s; blastAlong: the most it pushes along the track, m/s
export function planShot(g, ctx) {
  const { track, d, rand, car } = ctx;
  let flight = 1;
  let shot = null;
  for (let pass = 0; pass < 2; pass++) {
    const lead = d.telegraph + flight;
    const sAim = car.s + Math.max(4, car.speed) * lead + (rand() - 0.5) * 2 * d.aimError;
    const f = frameAt(track.frames, sAim, track.ds);
    const side = (rand() - 0.5) * 2 * Math.min(d.aimError, f.width / 2 - 0.5);
    const target = addScaled(f.p, f.right, side);
    flight = dist(g.muzzle, target) / d.rocketSpeed;
    shot = { target, normal: f.up, sAim, flight, lead: d.telegraph + flight };
  }
  if (dist(g.muzzle, shot.target) > ENGAGE.reach) return null;
  // Wherever the buggy could be when it lands, from braking hard to speeding
  // up, must be open track with no bend it could not follow in the air.
  const fastest = Math.min(ctx.topSpeed, car.speed + ENGAGE.speedUp * shot.lead);
  const from = Math.min(shot.sAim, car.s + 0.5 * car.speed * shot.lead) - 6;
  const to = Math.max(shot.sAim, car.s + fastest * shot.lead) + 6;
  const maxCurve = Math.min(ENGAGE.tightest, ctx.airFollow / fastest ** 2);
  for (let s = from; s <= to; s += 3) {
    const f = frameAt(track.frames, s, track.ds);
    if (f.noFire || f.gap || Math.abs(f.curve) > maxCurve) return null;
  }
  // And on to wherever a hit there could throw it before it comes down: no
  // gap to fall into and no hairpin-tight bend. Gentler bends are left in:
  // the free follow, air drift and the air brake are enough for those.
  const landBy = to + (fastest + (ctx.blastAlong ?? 0)) * (ctx.blastFlight ?? 0);
  for (let s = to + 3; s <= landBy; s += 3) {
    const f = frameAt(track.frames, s, track.ds);
    if (f.gap || Math.abs(f.curve) > ENGAGE.tightest) return null;
  }
  return shot;
}

// Advances one gunner by dt. Returns a list of things that happened:
//   { type: 'telegraph', id, point, normal, eta, from }
//   { type: 'fire', id, from, target, normal, flight }
//   { type: 'cancel', id }
//   ctx = planShot's ctx plus { quiet, director: { canStart(when), claim(when) -> key, release(key) }, now }
export function stepGunner(g, ctx, dt) {
  const out = [];
  const ahead = g.s - ctx.car.s;
  g.timer -= dt;
  if (g.phase === 'idle') {
    if (g.timer > 0 || ctx.quiet || ahead < ENGAGE.nearest || ahead > ENGAGE.farthest) return out;
    const shot = planShot(g, ctx);
    if (!shot || !ctx.director.canStart(ctx.now + shot.lead)) { g.timer = ENGAGE.retry; return out; }
    g.claim = ctx.director.claim(ctx.now + shot.lead);
    g.phase = 'aim'; g.timer = ctx.d.telegraph; g.shot = shot;
    out.push({ type: 'telegraph', id: g.id, claim: g.claim, point: shot.target, normal: shot.normal, eta: shot.lead, from: g.muzzle });
  } else if (g.phase === 'aim') {
    if (ahead < 0 || ctx.quiet) {                      // passed, or the buggy is in no state to be shot at
      ctx.director.release(g.claim);
      g.phase = 'reload'; g.timer = ctx.d.fireInterval * 0.5; g.shot = null;
      out.push({ type: 'cancel', id: g.id, claim: g.claim });
    } else if (g.timer <= 0) {
      out.push({ type: 'fire', id: g.id, claim: g.claim, from: g.muzzle, target: g.shot.target, normal: g.shot.normal, flight: g.shot.flight, sAim: g.shot.sAim });
      g.phase = 'reload'; g.timer = ctx.d.fireInterval * (0.8 + 0.4 * ctx.rand()); g.shot = null;
    }
  } else if (g.timer <= 0) {
    g.phase = 'idle'; g.timer = 0;
  }
  return out;
}
