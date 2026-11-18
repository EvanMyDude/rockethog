// Effects that only decorate: explosion flashes with debris, and the ring
// that shows where the buggy will land.

import * as THREE from '../../vendor/three.module.js';

const POOL = 6, SPARKS = 28, LIFE = 0.7;

export function createFx(scene) {
  const blasts = [];
  const ballGeo = new THREE.IcosahedronGeometry(1, 2);
  const ringGeo = new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2);
  for (let i = 0; i < POOL; i++) {
    const ball = new THREE.Mesh(ballGeo, new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    const shock = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfff1cf, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SPARKS * 3).fill(1), 3));
    const sparks = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, vertexColors: true, size: 0.22, transparent: true, depthWrite: false }));
    sparks.frustumCulled = false;
    const group = new THREE.Group();
    group.add(ball, shock, sparks);
    group.visible = false;
    scene.add(group);
    blasts.push({ group, ball, shock, sparks, age: LIFE, vel: new Float32Array(SPARKS * 3) });
  }
  let next = 0;

  let confetti = false;
  const PARTY = [[1, 0.35, 0.6], [0.4, 0.9, 1], [1, 0.85, 0.3], [0.5, 1, 0.6], [0.8, 0.6, 1]];
  // kind: 'blast' (an explosion) or 'egg' (a small golden pop, no shock ring).
  function blast(p, strength = 1, kind = 'blast') {
    const b = blasts[next];
    next = (next + 1) % POOL;
    b.group.position.set(p.x, p.y, p.z);
    b.group.visible = true;
    b.age = 0;
    b.size = kind === 'egg' ? 1.6 : 2.5 + 3 * strength;
    b.shock.visible = kind !== 'egg';
    b.ball.material.color.setHex(kind === 'egg' ? 0xfff2a8 : 0xffd27a);
    const pos = b.sparks.geometry.attributes.position.array;
    const col = b.sparks.geometry.attributes.color.array;
    b.sparks.material.size = confetti && kind !== 'egg' ? 0.34 : 0.22;
    for (let i = 0; i < SPARKS; i++) {
      const a = Math.random() * Math.PI * 2, e = Math.random() * Math.PI * 0.5, v = 8 + Math.random() * 16;
      b.vel.set([Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v + 4, Math.sin(a) * Math.cos(e) * v], i * 3);
      pos.set([0, 0, 0], i * 3);
      col.set(kind === 'egg' ? [1, 0.93, 0.5] : confetti ? PARTY[i % PARTY.length] : [1, 0.7, 0.36], i * 3);
    }
    b.sparks.geometry.attributes.color.needsUpdate = true;
  }

  // Landing ring: a flat ring where the buggy will come down, or a red one on
  // the nearest piece of track when its current path misses.
  const landMat = new THREE.MeshBasicMaterial({ color: 0x7dff9b, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
  const landing = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.6, 40).rotateX(-Math.PI / 2), landMat);
  landing.visible = false;
  landing.renderOrder = 2;
  scene.add(landing);
  const upAxis = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3();

  // target = { point, normal, miss } or null
  function setLanding(target, time) {
    landing.visible = !!target;
    if (!target) return;
    n.set(target.normal.x, target.normal.y, target.normal.z);
    landing.position.set(target.point.x + n.x * 0.08, target.point.y + n.y * 0.08, target.point.z + n.z * 0.08);
    landing.quaternion.setFromUnitVectors(upAxis, n);
    landMat.color.setHex(target.miss ? 0xff5a4f : 0x7dff9b);
    const pulse = 1 + Math.sin(time * 10) * 0.08;
    landing.scale.setScalar(target.miss ? pulse * 1.3 : pulse);
  }

  function update(dt) {
    for (const b of blasts) {
      if (b.age >= LIFE) { b.group.visible = false; continue; }
      b.age += dt;
      const t = b.age / LIFE;
      b.ball.scale.setScalar(b.size * (0.3 + 0.9 * Math.sqrt(t)));
      b.ball.material.opacity = Math.max(0, 1 - t * 1.6);
      b.shock.scale.setScalar(b.size * (0.5 + 3.2 * t));
      b.shock.material.opacity = Math.max(0, 0.9 - t);
      const pos = b.sparks.geometry.attributes.position.array;
      for (let i = 0; i < SPARKS * 3; i += 3) {
        b.vel[i + 1] -= 22 * dt;
        pos[i] += b.vel[i] * dt; pos[i + 1] += b.vel[i + 1] * dt; pos[i + 2] += b.vel[i + 2] * dt;
      }
      b.sparks.geometry.attributes.position.needsUpdate = true;
      b.sparks.material.opacity = Math.max(0, 1 - t);
    }
  }

  return { blast, setLanding, update, setConfetti(on) { confetti = on; } };
}
