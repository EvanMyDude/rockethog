// Draws track chunks. The road surface is its own strip with a painted
// texture; the slab under it and the rails reuse the same arrays the physics
// colliders are built from, so what you see is what the wheels feel.

import * as THREE from '../../vendor/three.module.js';
import { slabArrays, deckSolid, railSolid } from '../core/chunks.js';
import { addScaled, sub } from '../core/vec.js';

const STRIPE_EVERY = 8;        // metres of road per repeat of the painted texture

function roadTexture(renderer) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#434957';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {                       // speckle, so speed is visible on the surface
    const v = 60 + Math.floor(Math.random() * 40);
    g.fillStyle = `rgba(${v},${v + 4},${v + 14},0.5)`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  g.fillStyle = '#f4efe2';
  g.fillRect(8, 0, 7, 256);
  g.fillRect(241, 0, 7, 256);
  g.fillStyle = '#ffc23d';
  g.fillRect(125, 0, 6, 112);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

export function createTrackRenderer(scene, renderer, tuning) {
  const { chunkFrames, thickness, railHeight, railThickness, ds } = tuning.track;
  const road = new THREE.MeshStandardMaterial({ map: roadTexture(renderer), roughness: 0.92, metalness: 0 });
  const padRoad = new THREE.MeshStandardMaterial({ map: road.map, color: 0x9be7a8, roughness: 0.92 });
  const slab = new THREE.MeshStandardMaterial({ color: 0x5b6f96, roughness: 0.8, flatShading: true });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xe8553f, roughness: 0.6, flatShading: true });
  const groups = new Map();

  // The painted top: two vertices per frame, with texture coordinates that follow the distance travelled.
  function surface(frames, a, b, origin) {
    const n = b - a + 1;
    const pos = new Float32Array(n * 6), nor = new Float32Array(n * 6), uv = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const f = frames[a + i];
      const base = sub(f.p, origin);
      const l = addScaled(base, f.right, -f.width / 2), r = addScaled(base, f.right, f.width / 2);
      pos.set([l.x, l.y, l.z, r.x, r.y, r.z], i * 6);
      nor.set([f.up.x, f.up.y, f.up.z, f.up.x, f.up.y, f.up.z], i * 6);
      uv.set([0, f.s / STRIPE_EVERY, 1, f.s / STRIPE_EVERY], i * 4);
    }
    const idx = [];
    for (let i = 0; i < n - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    return geo;
  }

  function fromArrays(arrays) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arrays.vertices, 3));
    geo.setIndex(new THREE.BufferAttribute(arrays.indices, 1));
    geo.computeVertexNormals();
    return geo;
  }

  function addChunk(frames, k) {
    if (groups.has(k)) return;
    const i0 = k * chunkFrames;
    if (i0 >= frames.length - 1) return;
    const i1 = Math.min(frames.length - 1, i0 + chunkFrames);
    const origin = frames[i0].p;
    const group = new THREE.Group();
    group.position.set(origin.x, origin.y, origin.z);

    // Surface, one strip per unbroken run so gaps stay open.
    const solid = deckSolid(frames);
    let run = null;
    for (let a = i0; a <= i1; a++) {
      const on = a < i1 && solid(a);
      if (on && run === null) run = a;
      if (!on && run !== null) {
        const mesh = new THREE.Mesh(surface(frames, run, a, origin), frames[run].pad ? padRoad : road);
        mesh.receiveShadow = true;
        group.add(mesh);
        run = null;
      }
    }

    const under = slabArrays(frames, i0, i1, origin, { lat: (f) => [-f.width / 2, f.width / 2], vert: () => [-0.03, -thickness], solid });
    if (under.indices.length) {
      const mesh = new THREE.Mesh(fromArrays(under), slab);
      mesh.castShadow = true;
      group.add(mesh);
    }

    const isRail = railSolid(frames);
    for (const side of [-1, 1]) {
      const arrays = slabArrays(frames, i0, i1, origin, {
        lat: (f) => (side < 0 ? [-f.width / 2, -f.width / 2 + railThickness] : [f.width / 2 - railThickness, f.width / 2]),
        vert: () => [railHeight, 0],
        solid: isRail,
      });
      if (!arrays.indices.length) continue;
      const mesh = new THREE.Mesh(fromArrays(arrays), railMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }

    scene.add(group);
    groups.set(k, group);
  }

  function removeChunk(k) {
    const group = groups.get(k);
    if (!group) return;
    scene.remove(group);
    group.traverse((o) => o.geometry?.dispose());
    groups.delete(k);
  }

  function addAll(frames) {
    for (let k = 0; k * chunkFrames < frames.length - 1; k++) addChunk(frames, k);
  }

  return { addChunk, removeChunk, addAll, groups, ds };
}
