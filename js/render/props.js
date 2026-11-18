// Things on and around the track that are only there to be seen: obstacle
// blocks, and the surprises that appear as the player climbs (stars, a whale
// drifting past, a giant waving figure, the planet falling away below).

import * as THREE from '../../vendor/three.module.js';

function stripes() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ffc23d';
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#20232b';
  for (let x = -64; x < 64; x += 32) { g.beginPath(); g.moveTo(x, 64); g.lineTo(x + 16, 64); g.lineTo(x + 80, 0); g.lineTo(x + 64, 0); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createProps(scene) {
  // --- obstacles ---
  const blockMat = new THREE.MeshStandardMaterial({ map: stripes(), roughness: 0.7 });
  const blockGeo = new THREE.BoxGeometry(1, 1, 1);
  const blocks = new Map();
  const basis = new THREE.Matrix4();

  function add(k, list) {
    blocks.set(k, list.map((o) => {
      const m = new THREE.Mesh(blockGeo, blockMat);
      m.scale.set(o.half.x * 2, o.half.y * 2, o.half.z * 2);
      m.position.set(o.p.x, o.p.y, o.p.z);
      const f = o.frame;
      m.quaternion.setFromRotationMatrix(basis.makeBasis(new THREE.Vector3(f.fwd.x, f.fwd.y, f.fwd.z), new THREE.Vector3(f.up.x, f.up.y, f.up.z), new THREE.Vector3(f.right.x, f.right.y, f.right.z)));
      m.castShadow = true;
      scene.add(m);
      return m;
    }));
  }
  function remove(k) {
    for (const m of blocks.get(k) ?? []) scene.remove(m);
    blocks.delete(k);
  }
  function clear() { for (const k of [...blocks.keys()]) remove(k); }

  // --- stars (from the Aurora tier up) ---
  const starPos = new Float32Array(1400 * 3);
  for (let i = 0; i < 1400; i++) {
    const a = Math.random() * Math.PI * 2, h = Math.random() * 0.95 + 0.03, r = Math.sqrt(1 - h * h);
    starPos.set([Math.cos(a) * r * 1900, h * 1900, Math.sin(a) * r * 1900], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  scene.add(stars);

  // --- a moon and a whale (Starfield) ---
  const far = { fog: false, flatShading: true };
  const moon = new THREE.Mesh(new THREE.IcosahedronGeometry(120, 2), new THREE.MeshBasicMaterial({ color: 0xf4f1e4, fog: false }));
  scene.add(moon);
  const whale = new THREE.Group();
  const whaleMat = new THREE.MeshStandardMaterial({ color: 0x5f7fd0, roughness: 0.8, ...far });
  const whaleBody = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2).scale(34, 12, 12), whaleMat);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(9, 26, 6).rotateZ(Math.PI / 2).translate(-38, 2, 0), whaleMat);
  const fluke = new THREE.Mesh(new THREE.BoxGeometry(8, 1.5, 26).translate(-52, 4, 0), whaleMat);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(12, 1.2, 9).translate(8, -6, 12), whaleMat);
  const fin2 = fin.clone(); fin2.position.z = -24;
  whale.add(whaleBody, tail, fluke, fin, fin2);
  scene.add(whale);

  // --- a giant waving stick figure and the planet below (Orbit) ---
  const giant = new THREE.Group();
  const inkMat = new THREE.MeshBasicMaterial({ color: 0xdfe8ff, fog: false });
  const limbGeo = new THREE.CylinderGeometry(4, 4, 1, 8).translate(0, -0.5, 0);
  const limb = (x, y, len, rz) => { const m = new THREE.Mesh(limbGeo, inkMat); m.position.set(x, y, 0); m.scale.y = len; m.rotation.z = rz; giant.add(m); return m; };
  limb(-10, 110, 110, 0.12); limb(10, 110, 110, -0.12); limb(0, 200, 95, 0);
  limb(0, 195, 70, -0.9);
  const wave = new THREE.Group();
  wave.position.set(0, 195, 0);
  const arm = new THREE.Mesh(limbGeo, inkMat);
  arm.scale.y = 78; arm.rotation.z = Math.PI;                  // points up from the shoulder
  wave.add(arm);
  const head = new THREE.Mesh(new THREE.SphereGeometry(24, 16, 12), inkMat);
  head.position.set(0, 228, 0);
  giant.add(wave, head);
  scene.add(giant);
  const planet = new THREE.Mesh(new THREE.SphereGeometry(6000, 48, 24), new THREE.MeshBasicMaterial({ color: 0x2f7fd6, fog: false }));
  const glowRim = new THREE.Mesh(new THREE.SphereGeometry(6080, 48, 24), new THREE.MeshBasicMaterial({ color: 0x9fd8ff, fog: false, transparent: true, opacity: 0.25, side: THREE.BackSide }));
  scene.add(planet, glowRim);

  let starLevel = 0;
  // tier is the index of the named tier the player is in; p is the buggy's position.
  function update(dt, time, tier, p) {
    const wantStars = tier >= 5 ? 1 : tier === 4 ? 0.55 : 0;
    starLevel += (wantStars - starLevel) * Math.min(1, dt * 0.6);
    starMat.opacity = starLevel;
    stars.visible = starLevel > 0.01;
    stars.position.set(p.x, p.y - 200, p.z);

    moon.visible = tier >= 5;
    moon.position.set(p.x - 900, p.y + 620, p.z + 1400);

    whale.visible = tier === 5;
    if (whale.visible) {
      const drift = (time * 9) % 2600 - 1300;
      whale.position.set(p.x + drift, p.y + 60 + Math.sin(time * 0.4) * 14, p.z - 520);
      whale.rotation.z = Math.sin(time * 0.5) * 0.08;
      fluke.rotation.z = Math.sin(time * 1.6) * 0.25;
    }

    const orbit = tier >= 6;
    giant.visible = planet.visible = glowRim.visible = orbit;
    if (orbit) {
      giant.position.set(p.x + 1300, p.y - 260, p.z - 900);
      giant.rotation.y = Math.atan2(-1300, 900) + Math.PI / 2;
      wave.rotation.z = Math.sin(time * 2.4) * 0.5 - 0.35;
      planet.position.set(p.x, p.y - 6900, p.z);
      glowRim.position.copy(planet.position);
    }
  }

  return { add, remove, clear, update };
}
