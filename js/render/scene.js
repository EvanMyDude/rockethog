// The renderer, sky, lights and clouds. Everything here is scenery: nothing
// in the game logic depends on it.

import * as THREE from '../../vendor/three.module.js';
import { mulberry32 } from '../core/rng.js';

function skyTexture() {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#1d3f86');
  grad.addColorStop(0.45, '#5f9fe0');
  grad.addColorStop(0.72, '#bfdcf2');
  grad.addColorStop(0.86, '#ffe1b8');
  grad.addColorStop(1, '#ffc08a');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = skyTexture();
  scene.fog = new THREE.Fog(0xf3d8bd, 180, 1100);

  const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 2500);

  scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x8a6f5a, 1.25));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  const sunDir = new THREE.Vector3(-0.45, 1, 0.38).normalize();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  // Keeps the shadow box centred on the buggy so shadows stay sharp wherever it is.
  function followSun(p) {
    sun.target.position.set(p.x, p.y, p.z);
    sun.position.set(p.x + sunDir.x * 110, p.y + sunDir.y * 110, p.z + sunDir.z * 110);
  }

  return { renderer, scene, camera, followSun, render: () => renderer.render(scene, camera) };
}

// Puffy clouds below and around the track, so height and speed are readable.
export function addClouds(scene, frames, seed = 11) {
  const rand = mulberry32(seed);
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const f of frames) {
    minX = Math.min(minX, f.p.x); maxX = Math.max(maxX, f.p.x);
    minZ = Math.min(minZ, f.p.z); maxZ = Math.max(maxZ, f.p.z);
    minY = Math.min(minY, f.p.y); maxY = Math.max(maxY, f.p.y);
  }
  const count = 260;
  const mesh = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }),
    count,
  );
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const pad = 420;
  for (let i = 0; i < count; i++) {
    const low = rand() < 0.75;
    p.set(
      minX - pad + rand() * (maxX - minX + 2 * pad),
      low ? minY - 20 - rand() * 90 : maxY + 30 + rand() * 120,
      minZ - pad + rand() * (maxZ - minZ + 2 * pad),
    );
    const size = 10 + rand() * 26;
    s.set(size * (1.2 + rand()), size * 0.45, size * (1 + rand() * 0.8));
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rand() * Math.PI);
    mesh.setMatrixAt(i, m.compose(p, q, s));
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return mesh;
}
