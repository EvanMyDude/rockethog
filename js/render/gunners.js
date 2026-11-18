// Gunners on their floating platforms, the warning shown while one winds up,
// and rockets in flight with their smoke.

import * as THREE from '../../vendor/three.module.js';

const SMOKE = 420, SMOKE_LIFE = 0.9, ROCKETS = 8, MARKS = 8;

export function createGunnerRenderer(scene) {
  const stand = new THREE.MeshStandardMaterial({ color: 0x55637f, roughness: 0.8, flatShading: true });
  const glow = new THREE.MeshBasicMaterial({ color: 0x7fe3ff });
  const ink = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.9 });
  const tubeMat = new THREE.MeshStandardMaterial({ color: 0x5c6b3a, roughness: 0.7, emissive: 0xff2a1a, emissiveIntensity: 0 });
  const hatMat = new THREE.MeshStandardMaterial({ color: 0xff5fa2, roughness: 0.6 });
  const geo = {
    stand: new THREE.CylinderGeometry(2.3, 1.7, 0.6, 6),
    jet: new THREE.ConeGeometry(0.7, 1.6, 8).rotateX(Math.PI),
    limb: new THREE.CylinderGeometry(0.07, 0.07, 1, 6).translate(0, -0.5, 0),     // hangs down from its pivot
    head: new THREE.SphereGeometry(0.32, 12, 10),
    tube: new THREE.CylinderGeometry(0.15, 0.15, 1.7, 10).rotateZ(Math.PI / 2),   // along +X
    hat: new THREE.ConeGeometry(0.22, 0.5, 10),
  };
  const figures = new Map();          // gunner id -> { group, figure, launcher, tube, head, hat }
  const byChunk = new Map();
  let bigHeads = false, hats = false;

  function build(g) {
    const group = new THREE.Group();
    group.position.set(g.p.x, g.p.y, g.p.z);
    const base = new THREE.Mesh(geo.stand, stand);
    base.position.y = -0.3;
    base.castShadow = true;
    const jet = new THREE.Mesh(geo.jet, glow);
    jet.position.y = -1.3;
    group.add(base, jet);

    const figure = new THREE.Group();                 // turns to face its target
    group.add(figure);
    const limb = (x, y, z, len, rz = 0, rx = 0) => {
      const m = new THREE.Mesh(geo.limb, ink);
      m.position.set(x, y, z); m.scale.y = len; m.rotation.set(rx, 0, rz);
      m.castShadow = true;
      figure.add(m);
      return m;
    };
    limb(0, 0.95, -0.16, 0.95, 0, 0.12); limb(0, 0.95, 0.16, 0.95, 0, -0.12);     // legs
    limb(0, 1.7, 0, 0.78);                                                          // body
    limb(0, 1.62, -0.05, 0.6, -1.1, 0.5);                                           // front arm, reaching for the tube
    const head = new THREE.Mesh(geo.head, ink);
    head.position.set(0, 2.0, 0);
    head.castShadow = true;
    const hat = new THREE.Mesh(geo.hat, hatMat);
    hat.position.set(0, 2.5, 0);
    const launcher = new THREE.Group();              // pitches up and down
    launcher.position.set(0.1, 1.72, 0.3);
    const tube = new THREE.Mesh(geo.tube, tubeMat.clone());
    tube.castShadow = true;
    launcher.add(tube);
    figure.add(head, hat, launcher);
    scene.add(group);
    return { group, figure, launcher, tube, head, hat, recoil: 0, cheer: 0 };
  }

  function add(k, gunners) {
    byChunk.set(k, gunners.map((g) => g.id));
    for (const g of gunners) figures.set(g.id, build(g));
  }
  function remove(k) {
    for (const id of byChunk.get(k) ?? []) {
      const f = figures.get(id);
      if (!f) continue;
      scene.remove(f.group);
      f.tube.material.dispose();
      figures.delete(id);
    }
    byChunk.delete(k);
  }
  function clear() {
    for (const k of [...byChunk.keys()]) remove(k);
    for (const mark of marks) mark.claim = null;
    rocketPrev.clear();
  }

  // Warnings: a ring on the track where the rocket will land, and a line to it.
  const marks = [];
  const ringGeo = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
  for (let i = 0; i < MARKS; i++) {
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xff4a3a, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    const inner = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    const line = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)),
      new THREE.LineBasicMaterial({ color: 0xff4a3a, transparent: true, opacity: 0.6 }));
    line.frustumCulled = false;
    ring.renderOrder = inner.renderOrder = 1;
    ring.visible = inner.visible = line.visible = false;
    scene.add(ring, inner, line);
    marks.push({ ring, inner, line, claim: null, total: 1, left: 0 });
  }
  const upAxis = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3();

  // radius is the blast radius, so the ring shows the real danger area.
  function warn(e, radius) {
    const mark = marks.find((x) => x.claim === null) ?? marks[0];
    mark.claim = e.claim; mark.total = e.eta; mark.left = e.eta; mark.radius = radius;
    n.set(e.normal.x, e.normal.y, e.normal.z);
    for (const r of [mark.ring, mark.inner]) {
      r.position.set(e.point.x + n.x * 0.1, e.point.y + n.y * 0.1, e.point.z + n.z * 0.1);
      r.quaternion.setFromUnitVectors(upAxis, n);
    }
    mark.line.geometry.attributes.position.array.set([e.from.x, e.from.y, e.from.z, e.point.x, e.point.y, e.point.z]);
    mark.line.geometry.attributes.position.needsUpdate = true;
    const f = figures.get(e.id);
    if (f) f.aimAt = e.point;
  }
  function unwarn(claim) {
    for (const mark of marks) if (mark.claim === claim) mark.claim = null;
  }
  function fired(id) {
    const f = figures.get(id);
    if (f) { f.recoil = 1; f.aimAt = null; }
  }

  // Rockets and smoke.
  const rocketGeo = new THREE.CylinderGeometry(0.16, 0.16, 1.1, 8).rotateZ(-Math.PI / 2);
  const noseGeo = new THREE.ConeGeometry(0.16, 0.45, 8).rotateZ(-Math.PI / 2).translate(0.77, 0, 0);
  const rocketMat = new THREE.MeshStandardMaterial({ color: 0xe9edf5, roughness: 0.5 });
  const noseMat = new THREE.MeshStandardMaterial({ color: 0xe8553f, roughness: 0.5, emissive: 0xff3a20, emissiveIntensity: 0.6 });
  const rocketMeshes = [];
  for (let i = 0; i < ROCKETS; i++) {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(rocketGeo, rocketMat), new THREE.Mesh(noseGeo, noseMat));
    g.visible = false;
    scene.add(g);
    rocketMeshes.push(g);
  }
  const rocketPrev = new Map();
  const smokePos = new Float32Array(SMOKE * 3), smokeAge = new Float32Array(SMOKE).fill(SMOKE_LIFE);
  const smokeGeo = new THREE.BufferGeometry();
  smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
  const smokeMat = new THREE.PointsMaterial({ color: 0xf2f2f2, size: 0.7, transparent: true, opacity: 0.55, depthWrite: false });
  const smoke = new THREE.Points(smokeGeo, smokeMat);
  smoke.frustumCulled = false;
  scene.add(smoke);
  let smokeNext = 0;
  const xAxis = new THREE.Vector3(1, 0, 0), dir = new THREE.Vector3();

  // gunners: live gunner list. rockets: sim.rockets. alpha: how far between the last two steps to draw.
  function update(dt, time, gunners, rockets, alpha, carP) {
    for (const g of gunners) {
      const f = figures.get(g.id);
      if (!f) continue;
      const look = f.aimAt ?? carP;
      const dx = look.x - g.p.x, dy = look.y - (g.p.y + 1.7), dz = look.z - g.p.z;
      f.figure.rotation.y = Math.atan2(-dz, dx);
      f.launcher.rotation.z = Math.atan2(dy, Math.hypot(dx, dz)) + f.recoil * 0.5;
      f.recoil = Math.max(0, f.recoil - dt * 3);
      f.tube.material.emissiveIntensity = g.phase === 'aim' ? 1.2 + Math.sin(time * 26) * 0.8 : 0;
      f.cheer = Math.max(0, f.cheer - dt);
      f.group.position.y = g.p.y + Math.sin(time * 1.3 + g.s) * 0.12;
      f.figure.position.y = f.cheer > 0 ? Math.abs(Math.sin(time * 14)) * 0.5 : 0;            // a little victory dance
      f.figure.rotation.z = f.cheer > 0 ? Math.sin(time * 14) * 0.25 : 0;
      f.head.scale.setScalar(bigHeads ? 2.1 : 1);
      f.hat.visible = hats;
      f.hat.position.y = bigHeads ? 2.9 : 2.5;
    }
    for (const mark of marks) {
      const on = mark.claim !== null && mark.left > -0.3;
      mark.ring.visible = mark.inner.visible = on;
      mark.line.visible = on && mark.left > 0;
      if (!on) { mark.claim = mark.left <= -0.3 ? null : mark.claim; continue; }
      mark.left -= dt;
      const t = Math.max(0, mark.left / mark.total);
      mark.ring.scale.setScalar(mark.radius);
      mark.ring.material.opacity = 0.5 + 0.3 * Math.sin(time * 18);
      mark.inner.scale.setScalar(mark.radius * t);                  // closes in as the rocket arrives
      mark.inner.material.opacity = 0.9;
      mark.line.material.opacity = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(time * 30));
    }
    for (let i = 0; i < ROCKETS; i++) {
      const r = rockets[i], mesh = rocketMeshes[i];
      mesh.visible = !!r;
      if (!r) continue;
      mesh.position.set(r.prev.x + (r.p.x - r.prev.x) * alpha, r.prev.y + (r.p.y - r.prev.y) * alpha, r.prev.z + (r.p.z - r.prev.z) * alpha);
      mesh.quaternion.setFromUnitVectors(xAxis, dir.set(r.v.x, r.v.y, r.v.z).normalize());
      for (let k = 0; k < 2; k++) {
        const j = smokeNext; smokeNext = (smokeNext + 1) % SMOKE;
        smokeAge[j] = 0;
        smokePos[j * 3] = mesh.position.x - dir.x * (0.6 + k * 0.5) + (Math.random() - 0.5) * 0.25;
        smokePos[j * 3 + 1] = mesh.position.y - dir.y * (0.6 + k * 0.5) + (Math.random() - 0.5) * 0.25;
        smokePos[j * 3 + 2] = mesh.position.z - dir.z * (0.6 + k * 0.5) + (Math.random() - 0.5) * 0.25;
      }
    }
    for (let j = 0; j < SMOKE; j++) {
      if (smokeAge[j] >= SMOKE_LIFE) continue;
      smokeAge[j] += dt;
      smokePos[j * 3 + 1] += dt * 0.8;
      if (smokeAge[j] >= SMOKE_LIFE) smokePos[j * 3 + 1] = -1e6;      // park finished puffs out of sight
    }
    smokeGeo.attributes.position.needsUpdate = true;
  }

  return {
    add, remove, clear, warn, unwarn, fired, update, rocketMeshes,
    cheer(id) { const f = figures.get(id); if (f) f.cheer = 1.6; },
    setGags({ big = bigHeads, party = hats } = {}) { bigHeads = big; hats = party; },
  };
}
