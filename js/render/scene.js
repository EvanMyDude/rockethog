// The renderer, sky, lights and clouds. Everything here is scenery: nothing
// in the game logic depends on it. The look is driven by a palette (one per
// height tier) and blends from one to the next.

import * as THREE from '../../vendor/three.module.js';
import { mulberry32 } from '../core/rng.js';

const CLOUDS = 240, FIELD = 1500, DEPTH = 420;       // clouds live in a box that follows the buggy

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 4; skyCanvas.height = 512;
  const skyCtx = skyCanvas.getContext('2d');
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = skyTex;
  scene.fog = new THREE.Fog(0xf3d8bd, 180, 1100);

  const camera = new THREE.PerspectiveCamera(62, 1, 0.4, 12000);       // far enough to see the planet below in Orbit

  const hemi = new THREE.HemisphereLight(0xcfe4ff, 0x8a6f5a, 1.25);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
  const sunDir = new THREE.Vector3(-0.45, 1, 0.38).normalize();
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 220 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(hemi, sun, sun.target);

  // Clouds: one instanced mesh; each cloud keeps a home spot in a box and the
  // box wraps around the buggy, so there are always clouds however far it climbs.
  const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  const clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), cloudMat, CLOUDS);
  clouds.frustumCulled = false;
  scene.add(clouds);
  const rand = mulberry32(11);
  const home = [];
  for (let i = 0; i < CLOUDS; i++) {
    const size = 10 + rand() * 26;
    home.push({
      x: rand() * FIELD, y: rand() * DEPTH, z: rand() * FIELD, turn: rand() * Math.PI,
      sx: size * (1.2 + rand()), sy: size * 0.45, sz: size * (1 + rand() * 0.8),
    });
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), at = new THREE.Vector3();
  const wrap = (v, centre, span) => centre + ((((v - centre) % span) + span * 1.5) % span) - span / 2;
  let cloudAt = null;
  function moveClouds(p) {
    if (cloudAt && Math.hypot(p.x - cloudAt.x, p.y - cloudAt.y, p.z - cloudAt.z) < 40) return;
    cloudAt = { x: p.x, y: p.y, z: p.z };
    for (let i = 0; i < CLOUDS; i++) {
      const h = home[i];
      let y = wrap(h.y, p.y - 40, DEPTH);
      if (Math.abs(y - p.y) < 14) y -= 30;                 // keep the lane the buggy drives in clear
      at.set(wrap(h.x, p.x, FIELD), y, wrap(h.z, p.z, FIELD));
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, h.turn);
      clouds.setMatrixAt(i, m.compose(at, q, sc.set(h.sx, h.sy, h.sz)));
    }
    clouds.instanceMatrix.needsUpdate = true;
  }

  // Palette blending.
  const cA = new THREE.Color(), cB = new THREE.Color();
  const mix = (a, b, t) => `#${cA.set(a).lerp(cB.set(b), t).getHexString()}`;
  let from = null, to = null, blend = 1;
  function paint() {
    const t = blend, a = from ?? to, b = to;
    const grad = skyCtx.createLinearGradient(0, 0, 0, 512);
    [0, 0.45, 0.72, 0.86, 1].forEach((stop, i) => grad.addColorStop(stop, mix(a.sky[i], b.sky[i], t)));
    skyCtx.fillStyle = grad;
    skyCtx.fillRect(0, 0, 4, 512);
    skyTex.needsUpdate = true;
    scene.fog.color.set(mix(a.fog, b.fog, t));
    sun.color.set(mix(a.sun, b.sun, t));
    sun.intensity = a.sunPower + (b.sunPower - a.sunPower) * t;
    hemi.intensity = 0.55 + 0.3 * sun.intensity;
    cloudMat.color.set(mix(a.cloud, b.cloud, t));
  }
  // Sets the look. With `instant` it snaps; otherwise it blends over a few seconds.
  function setPalette(palette, instant = false) {
    if (to === palette) return;
    from = instant || !to ? palette : { sky: to.sky.map((c, i) => mix((from ?? to).sky[i], c, blend)), fog: mix((from ?? to).fog, to.fog, blend), sun: mix((from ?? to).sun, to.sun, blend), sunPower: sun.intensity, cloud: mix((from ?? to).cloud, to.cloud, blend) };
    to = palette;
    blend = instant ? 1 : 0;
    paint();
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  // Call every frame with the buggy's position.
  function update(dt, p) {
    sun.target.position.set(p.x, p.y, p.z);
    sun.position.set(p.x + sunDir.x * 110, p.y + sunDir.y * 110, p.z + sunDir.z * 110);
    moveClouds(p);
    if (blend < 1) { blend = Math.min(1, blend + dt / 3.5); paint(); }
  }

  return { renderer, scene, camera, update, setPalette, render: () => renderer.render(scene, camera) };
}
