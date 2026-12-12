// The buggy. This file is the only place that knows about Rapier's ray-cast
// vehicle controller; everything else talks to the object returned here, so a
// hand-written suspension could replace the controller without other changes.
//
// Local axes: +X forward, +Y up, +Z right.

import { GROUP, groups } from '../core/tuning.js';
import {
  add, scale, addScaled, dot, cross, len, normalize, flat, clamp, lerp, smooth, qRotate, UP, Q_IDENTITY,
} from '../core/vec.js';

const X = { x: 1, y: 0, z: 0 }, Y = { x: 0, y: 1, z: 0 }, Z = { x: 0, y: 0, z: 1 };
const STEER_SIGN = -1;      // the controller's positive steering turns left; our positive steer is right
const FRONT = [0, 1];

export function createVehicle(RAPIER, world, pose, tuning) {
  const c = tuning.car, air = tuning.air;

  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(pose.p.x, pose.p.y, pose.p.z)
    .setRotation(pose.q ?? Q_IDENTITY)
    .setCanSleep(false)
    .setCcdEnabled(true));
  const collider = world.createCollider(RAPIER.ColliderDesc
    .roundCuboid(c.half.x, c.half.y, c.half.z, c.round)
    .setMassProperties(c.mass, { x: 0, y: -c.comDrop, z: 0 }, { ...c.inertia }, { ...Q_IDENTITY })
    .setFriction(c.bellyFriction)
    .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
    .setRestitution(0.1)
    .setCollisionGroups(groups(GROUP.CHASSIS)), body);

  const vc = world.createVehicleController(body);
  const mounts = [
    { x: c.wheelX, y: c.wheelY, z: -c.wheelZ },      // front left
    { x: c.wheelX, y: c.wheelY, z: c.wheelZ },       // front right
    { x: -c.wheelX, y: c.wheelY, z: -c.wheelZ },     // rear left
    { x: -c.wheelX, y: c.wheelY, z: c.wheelZ },      // rear right
  ];
  mounts.forEach((m, i) => {
    vc.addWheel(m, { x: 0, y: -1, z: 0 }, { x: 0, y: 0, z: 1 }, c.suspRest, c.wheelRadius);
    vc.setWheelSuspensionStiffness(i, c.suspStiffness);
    vc.setWheelSuspensionCompression(i, c.suspCompression);
    vc.setWheelSuspensionRelaxation(i, c.suspRelaxation);
    vc.setWheelMaxSuspensionTravel(i, c.suspTravel);
    vc.setWheelMaxSuspensionForce(i, c.suspMaxForce);
    vc.setWheelFrictionSlip(i, c.frictionSlip);
    vc.setWheelSideFrictionStiffness(i, c.sideStiffness);
  });
  const wheelRays = groups(0xffff, GROUP.TRACK);     // wheels feel the deck only, never rails or obstacles

  const st = {
    steer: 0, wheelsDown: 0, airborneFor: 0, groundedFor: 0, sinceBlast: 99, gripCut: 0, boosting: false,
    touching: false,
  };

  const axes = () => {
    const q = body.rotation();
    return { fwd: qRotate(q, X), up: qRotate(q, Y), right: qRotate(q, Z) };
  };
  const airborne = () => st.airborneFor > air.airborneAfter;

  // Sets wheel forces and, in the air, pushes and levels the body. Call once
  // per step, before update().
  //   ctx = { frame, landingUp, boostAllowed, pitchKeys, lift }   lift: upward m/s² that offsets part of gravity
  function apply(intent, dt, ctx) {
    const v = body.linvel();
    const { fwd, up, right } = axes();
    const speed = dot(v, fwd);
    const boosting = !!(intent.boost && ctx.boostAllowed);
    st.boosting = boosting;
    const throttle = boosting ? 1 : clamp(intent.throttle, -1, 1);
    const cap = boosting ? c.boostSpeed : c.topSpeed;

    // Engine and brakes. Forces are per wheel; the brake is an impulse limit per step.
    let accel = 0, decel = c.rollDecel;
    if (throttle > 0) {
      accel = throttle * (c.engineAccel + (boosting ? c.boostAccel : 0)) * clamp(1 - speed / cap, 0, 1);
      if (speed > cap) decel = c.rollDecel * 4; else decel = 0;
    } else if (throttle < 0) {
      if (speed > 1) decel = c.brakeDecel * -throttle;
      else { accel = throttle * c.reverseAccel * clamp(1 + speed / c.reverseSpeed, 0, 1); decel = 0; }
    }
    // Rolling backwards faster than reverse gear ever goes (down the boost hill,
    // say) brings the brakes on by themselves, so a failed climb is not a crash.
    if (speed < -(c.reverseSpeed + 1)) { accel = Math.max(0, accel); decel = Math.max(decel, c.brakeDecel); }
    const lock = lerp(c.steerSlow, c.steerFast, clamp(Math.abs(speed) / c.topSpeed, 0, 1));
    const want = clamp(intent.steer, -1, 1) * lock;
    st.steer += clamp(want - st.steer, -c.steerRate * dt, c.steerRate * dt);
    const grip = st.gripCut > 0 ? 0.25 : lerp(0.35, 1, clamp(st.groundedFor / c.gripReturn, 0, 1));
    for (let i = 0; i < 4; i++) {
      vc.setWheelEngineForce(i, (accel * c.mass) / 4);
      vc.setWheelBrake(i, (decel * c.mass * dt) / 4);
      vc.setWheelSteering(i, FRONT.includes(i) ? STEER_SIGN * st.steer : 0);
      vc.setWheelFrictionSlip(i, c.frictionSlip * grip);
    }

    if (airborne()) {
      const tFwd = flat(ctx.frame.fwd), tRight = flat(ctx.frame.right);
      let push = scale(tRight, clamp(intent.steer, -1, 1) * air.drift);
      // The track may bend while the buggy is in the air. Follow the bend for
      // free, up to a limit, so a blast on a gentle curve is as fair as one on a straight.
      const along = dot(v, tFwd);
      push = addScaled(push, tRight, clamp(along * along * (ctx.frame.curve ?? 0), -air.follow, air.follow));
      if (!ctx.pitchKeys) {
        if (intent.throttle > 0) push = addScaled(push, tFwd, air.ease * intent.throttle);
        if (intent.throttle < 0 && Math.hypot(v.x, v.z) > 1) push = addScaled(push, flat(v), air.brake * intent.throttle);
      }
      if (boosting) push = add(addScaled(push, fwd, air.thrust), scale(UP, air.thrustLift));
      body.applyImpulse(scale(push, c.mass * dt), true);

      // Levelling assist: off while the tumble plays out, then pulls the
      // buggy toward wheels-down on the surface it is about to meet.
      const assist = smooth((st.sinceBlast - air.freeTumble) / air.assistRamp) * (ctx.pitchKeys ? 0.35 : 1);
      const target = normalize(addScaled(ctx.landingUp ?? ctx.frame.up, tRight, Math.sin(air.lean) * clamp(intent.steer, -1, 1)));
      const axis = cross(up, target);
      const sin = len(axis), cos = dot(up, target);
      const angle = Math.atan2(sin, cos);
      const turn = sin > 1e-4 ? scale(axis, angle / sin) : (cos < 0 ? scale(fwd, Math.PI) : { x: 0, y: 0, z: 0 });
      // Point the nose up the track, not along the drift: tyres lined up with
      // the track scrub off leftover sideways speed on touchdown.
      const yawErr = Math.atan2(cross(flat(fwd), tFwd).y, dot(flat(fwd), tFwd));
      const w = body.angvel();
      let alpha = add(scale(turn, air.levelGain), scale(UP, air.yawGain * yawErr));
      alpha = addScaled(alpha, w, -air.levelDamp);
      let w2 = addScaled(w, alpha, assist * dt);
      if (ctx.pitchKeys && intent.throttle) w2 = addScaled(w2, right, intent.throttle * 9 * dt);
      const spin = len(w2);
      if (spin > air.maxSpin) w2 = scale(w2, air.maxSpin / spin);
      body.setAngvel(w2, true);
    }

    // While a blast has it airborne the buggy is lighter, so it hangs longer.
    if (ctx.lift) body.applyImpulse(scale(UP, ctx.lift * c.mass * dt), true);

    const sp = len(v);
    if (sp > c.hardCap) body.setLinvel(scale(v, c.hardCap / sp), true);
  }

  // Runs the wheel ray casts and suspension. Call right before world.step().
  function update(dt) {
    vc.updateVehicle(dt, undefined, wheelRays);
  }

  // Refreshes contact timers. Call right after world.step().
  function afterStep(dt) {
    let down = 0;
    for (let i = 0; i < 4; i++) if (vc.wheelIsInContact(i)) down++;
    st.wheelsDown = down;
    // Lying on the deck (roof, side or belly) is neither driving nor flying:
    // no air control there, and the unstuck hop is what gets the buggy out.
    let touching = false;
    world.contactPairsWith(collider, (other) => {
      world.contactPair(collider, other, (manifold) => { if (manifold.numContacts() > 0) touching = true; });
    });
    st.touching = touching;
    if (down >= 2) { st.groundedFor += dt; st.airborneFor = 0; }
    else { st.groundedFor = 0; st.airborneFor = touching ? 0 : st.airborneFor + dt; }
    st.sinceBlast += dt;
    st.gripCut = Math.max(0, st.gripCut - dt);
  }

  // dv = { up, along, lat, spin, axis } in the track frame, metres per second.
  function applyBlast(dv, frame) {
    const v = body.linvel();
    let nv = addScaled(v, UP, dv.up);
    nv = addScaled(nv, flat(frame.fwd), dv.along);
    nv = addScaled(nv, flat(frame.right), dv.lat);
    body.setLinvel(nv, true);
    body.setAngvel(addScaled(body.angvel(), dv.axis, dv.spin), true);
    st.sinceBlast = 0;
    st.gripCut = c.gripCut;
  }

  function reset(pose, v = { x: 0, y: 0, z: 0 }) {
    body.setTranslation(pose.p, true);
    body.setRotation(pose.q ?? Q_IDENTITY, true);
    body.setLinvel(v, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    st.steer = 0; st.airborneFor = 0; st.groundedFor = 0; st.sinceBlast = 99; st.gripCut = 0; st.touching = false;
  }

  function read() {
    const p = body.translation(), q = body.rotation(), v = body.linvel(), w = body.angvel();
    const a = axes();
    return {
      p: { x: p.x, y: p.y, z: p.z }, q: { x: q.x, y: q.y, z: q.z, w: q.w },
      v: { x: v.x, y: v.y, z: v.z }, w: { x: w.x, y: w.y, z: w.z },
      fwd: a.fwd, up: a.up, right: a.right,
      com: body.worldCom(),
      speed: dot(v, a.fwd), upDot: a.up.y,
      wheelsDown: st.wheelsDown, touching: st.touching, airborne: airborne(), airborneFor: st.airborneFor, groundedFor: st.groundedFor,
      sinceBlast: st.sinceBlast, boosting: st.boosting, steer: st.steer,
    };
  }

  // Wheel placement for drawing, in the buggy's local axes.
  function wheels() {
    return mounts.map((m, i) => ({
      x: m.x, y: m.y - (vc.wheelSuspensionLength(i) ?? c.suspRest), z: m.z,
      steer: FRONT.includes(i) ? st.steer : 0,
      spin: vc.wheelRotation(i) ?? 0,
      down: vc.wheelIsInContact(i),
    }));
  }

  function dispose() {
    world.removeVehicleController(vc);
    world.removeRigidBody(body);
  }

  return { body, collider, controller: vc, apply, update, afterStep, applyBlast, reset, read, wheels, dispose };
}
