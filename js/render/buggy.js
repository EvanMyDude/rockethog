// The buggy, built from boxes and tubes. An original design: a boxy tub with
// a roll cage, four oversized wheels, twin boost nozzles and a whip antenna.
// Local axes match the physics body: +X forward, +Y up, +Z right.

import * as THREE from '../../vendor/three.module.js';

export function createBuggy(tuning) {
  const c = tuning.car;
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color: 0xf2b632, roughness: 0.55, metalness: 0.1, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.7, flatShading: true });
  const steel = new THREE.MeshStandardMaterial({ color: 0x8e99ad, roughness: 0.4, metalness: 0.6, flatShading: true });
  const tyre = new THREE.MeshStandardMaterial({ color: 0x1c1d22, roughness: 0.95, flatShading: true });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xfff6d0, emissive: 0xffe9a0, emissiveIntensity: 1.5 });
  const flagMat = new THREE.MeshStandardMaterial({ color: 0xe8553f, side: THREE.DoubleSide, roughness: 0.8 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xf2b632, roughness: 0.5, metalness: 0.2, flatShading: true });

  const body = new THREE.Group();
  group.add(body);
  const add = (geo, mat, x, y, z, parent = body) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const tube = (r, l) => new THREE.CylinderGeometry(r, r, l, 8);

  add(box(3.3, 0.5, 1.7), paint, 0, -0.08, 0);                                // tub
  add(box(1.15, 0.34, 1.5), paint, 1.15, 0.3, 0).rotation.z = -0.16;          // sloped bonnet
  add(box(0.95, 0.3, 1.62), paint, -1.2, 0.3, 0);                             // rear deck
  add(box(0.7, 0.42, 0.95), dark, -1.25, 0.62, 0);                            // engine
  add(box(0.5, 0.5, 0.5), dark, -0.15, 0.3, -0.42);                           // seats
  add(box(0.5, 0.5, 0.5), dark, -0.15, 0.3, 0.42);
  add(box(0.12, 0.3, 1.86), dark, 1.72, -0.12, 0);                            // bumper
  add(box(0.08, 0.16, 0.3), lamp, 1.72, 0.2, -0.55);
  add(box(0.08, 0.16, 0.3), lamp, 1.72, 0.2, 0.55);

  // Roll cage: four posts, two side rails and a cross bar.
  for (const x of [0.45, -0.65]) for (const z of [-0.78, 0.78]) add(tube(0.06, 1.15), steel, x, 0.72, z);
  for (const z of [-0.78, 0.78]) add(tube(0.06, 1.16), steel, -0.1, 1.3, z).rotation.z = Math.PI / 2;
  for (const x of [0.45, -0.65]) add(tube(0.06, 1.56), steel, x, 1.3, 0).rotation.x = Math.PI / 2;

  // Boost nozzles and their flames.
  const flames = [];
  for (const z of [-0.42, 0.42]) {
    add(new THREE.CylinderGeometry(0.16, 0.22, 0.5, 10), steel, -1.78, 0.35, z).rotation.z = Math.PI / 2;
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 1.6, 10).rotateZ(Math.PI / 2).translate(-0.8, 0, 0),
      new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    flame.position.set(-2.0, 0.35, z);
    flame.visible = false;
    body.add(flame);
    flames.push(flame);
  }

  // Whip antenna with a flag.
  const whip = new THREE.Group();
  whip.position.set(-1.5, 0.45, -0.7);
  body.add(whip);
  add(tube(0.02, 1.9), dark, 0, 0.95, 0, whip);
  const flag = add(new THREE.PlaneGeometry(0.42, 0.26), flagMat, -0.23, 1.72, 0, whip);
  flag.castShadow = false;
  // Other things that can sit on top of the antenna, unlocked by eggs.
  const toppers = { flag };
  const duck = new THREE.Group();
  duck.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8).scale(1.25, 0.9, 1), new THREE.MeshStandardMaterial({ color: 0xffe14a, roughness: 0.5 })));
  const duckHead = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), duck.children[0].material);
  duckHead.position.set(0.17, 0.2, 0);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 8).rotateZ(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xff8a2a }));
  beak.position.set(0.33, 0.19, 0);
  duck.add(duckHead, beak);
  toppers.duck = duck;
  toppers.star = new THREE.Mesh(new THREE.OctahedronGeometry(0.24), new THREE.MeshStandardMaterial({ color: 0xfff2a8, emissive: 0xffd95e, emissiveIntensity: 1.6 }));
  const planet = new THREE.Group();
  planet.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), new THREE.MeshStandardMaterial({ color: 0x6fb6ff, roughness: 0.6 })),
    new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 6, 24).rotateX(1.2), new THREE.MeshStandardMaterial({ color: 0xffd9a0 })));
  toppers.planet = planet;
  for (const [name, t] of Object.entries(toppers)) {
    if (name === 'flag') continue;
    t.position.set(0, 1.95, 0);
    t.visible = false;
    whip.add(t);
  }

  // Wheels: a tyre, a hub and tread blocks so the spin is visible.
  const wheels = [];
  const tyreGeo = new THREE.CylinderGeometry(c.wheelRadius, c.wheelRadius, 0.46, 18).rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(c.wheelRadius * 0.5, c.wheelRadius * 0.5, 0.5, 8).rotateX(Math.PI / 2);
  const lugGeo = new THREE.BoxGeometry(0.16, 0.1, 0.5);
  for (let i = 0; i < 4; i++) {
    const steer = new THREE.Group();
    const spin = new THREE.Group();
    steer.add(spin);
    add(tyreGeo, tyre, 0, 0, 0, spin);
    add(hubGeo, hubMat, 0, 0, 0, spin).castShadow = false;
    for (let n = 0; n < 10; n++) {
      const a = (n / 10) * Math.PI * 2;
      const lug = add(lugGeo, tyre, Math.cos(a) * c.wheelRadius, Math.sin(a) * c.wheelRadius, 0, spin);
      lug.rotation.z = a + Math.PI / 2;
      lug.castShadow = false;
    }
    group.add(steer);
    wheels.push({ steer, spin });
  }

  let sway = 0;
  // pose = { p, q } in the world; wheelStates from vehicle.wheels().
  function update(pose, wheelStates, { boosting, speed, time }) {
    group.position.set(pose.p.x, pose.p.y, pose.p.z);
    group.quaternion.set(pose.q.x, pose.q.y, pose.q.z, pose.q.w);
    wheelStates.forEach((w, i) => {
      wheels[i].steer.position.set(w.x, w.y, w.z);
      wheels[i].steer.rotation.y = -w.steer;
      wheels[i].spin.rotation.z = -w.spin;
    });
    for (const f of flames) {
      f.visible = boosting;
      f.scale.set(0.8 + Math.random() * 0.5, 1, 1);
    }
    sway += (Math.min(1, Math.abs(speed) / 30) - sway) * 0.1;
    whip.rotation.z = 0.12 + sway * 0.45 + Math.sin(time * 9) * 0.03 * (0.3 + sway);
  }

  // look = { paint: { color, metal }, wheels: colour, topper: name, trail: colour }; anything missing is the default.
  function setLook(look = {}) {
    paint.color.setHex(look.paint?.color ?? 0xf2b632);
    paint.metalness = look.paint?.metal ?? 0.1;
    paint.roughness = look.paint?.metal > 0.5 ? 0.25 : 0.55;
    hubMat.color.setHex(look.wheels ?? 0xf2b632);
    hubMat.metalness = look.wheels ? 0.8 : 0.2;
    for (const [name, t] of Object.entries(toppers)) t.visible = name === (look.topper ?? 'flag');
    for (const f of flames) f.material.color.setHex(look.trail ?? 0x7fd4ff);
  }

  return { group, update, setLook };
}
