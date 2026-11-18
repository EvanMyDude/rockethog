// Eggs: glowing, slowly turning, bobbing. Colour says which tier they belong to.

import * as THREE from '../../vendor/three.module.js';

const TINTS = [0xfff2a8, 0x8fe9ff, 0xffffff, 0xffb45e, 0x7dffb0, 0xb9a6ff, 0xffd95e];

export function createEggRenderer(scene) {
  const geo = new THREE.SphereGeometry(0.55, 14, 12).scale(1, 1.3, 1);
  const haloGeo = new THREE.RingGeometry(0.95, 1.12, 28);
  const eggs = new Map();          // id -> { group, base, phase }
  const byChunk = new Map();

  function add(k, list) {
    byChunk.set(k, list.map((e) => e.id));
    for (const e of list) {
      const tint = TINTS[Math.min(TINTS.length - 1, e.tier)];
      const group = new THREE.Group();
      const egg = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: tint, emissive: tint, emissiveIntensity: 1.1, roughness: 0.35 }));
      const halo = new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
      group.add(egg, halo);
      group.position.set(e.p.x, e.p.y, e.p.z);
      scene.add(group);
      eggs.set(e.id, { group, halo, y: e.p.y, phase: e.s });
    }
  }
  function drop(id) {
    const e = eggs.get(id);
    if (!e) return;
    scene.remove(e.group);
    e.group.traverse((o) => o.material?.dispose());
    eggs.delete(id);
  }
  function remove(k) {
    for (const id of byChunk.get(k) ?? []) drop(id);
    byChunk.delete(k);
  }
  function clear() { for (const k of [...byChunk.keys()]) remove(k); }

  function update(time, camera) {
    for (const e of eggs.values()) {
      e.group.position.y = e.y + Math.sin(time * 2.2 + e.phase) * 0.18;
      e.group.rotation.y = time * 1.4 + e.phase;
      e.halo.quaternion.copy(camera.quaternion).premultiply(e.group.quaternion.clone().invert());   // halo faces the camera
      e.halo.scale.setScalar(1 + 0.12 * Math.sin(time * 5 + e.phase));
    }
  }

  return { add, remove, collect: drop, clear, update };
}
