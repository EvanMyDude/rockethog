// Chase camera. It follows the direction of the track, not the buggy's own
// heading, so a tumbling buggy stays readable and the view never whips round
// when the buggy is stopped or sliding backwards.

import * as THREE from '../../vendor/three.module.js';

export function createChaseCamera(camera, tuning) {
  const t = tuning.camera;
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), want = new THREE.Vector3(), wantLook = new THREE.Vector3();
  const dir = new THREE.Vector3(1, 0, 0), wantDir = new THREE.Vector3();
  let air = 0, shake = 0, fov = t.fov, snapNext = true;

  // view = { p, trackFwd, trackY, airborne, speed, boosting, falling }
  function update(dt, view) {
    wantDir.set(view.trackFwd.x, 0, view.trackFwd.z).normalize();
    const k = snapNext ? 1 : 1 - Math.exp(-t.stiffness * dt);
    dir.lerp(wantDir, snapNext ? 1 : 1 - Math.exp(-3.2 * dt)).normalize();
    air += ((view.airborne ? 1 : 0) - air) * (snapNext ? 1 : 1 - Math.exp(-3 * dt));

    const back = t.back + t.airBack * air, up = t.up + t.airUp * air;
    want.set(view.p.x - dir.x * back, view.p.y + up, view.p.z - dir.z * back);
    // Once the buggy drops below the deck, stop following it down and watch it go.
    if (view.falling) want.y = Math.max(want.y, view.trackY + 3);
    wantLook.set(view.p.x + dir.x * t.lookAhead * (1 - 0.6 * air), view.p.y + 0.8, view.p.z + dir.z * t.lookAhead * (1 - 0.6 * air));
    pos.lerp(want, k);
    look.lerp(wantLook, snapNext ? 1 : 1 - Math.exp(-9 * dt));

    shake *= Math.exp(-5 * dt);
    camera.position.set(
      pos.x + (Math.random() - 0.5) * shake,
      pos.y + (Math.random() - 0.5) * shake,
      pos.z + (Math.random() - 0.5) * shake,
    );
    camera.lookAt(look);

    const wantFov = t.fov + t.fovSpeed * Math.min(1, Math.abs(view.speed) / tuning.car.boostSpeed) + (view.boosting ? t.fovBoost : 0);
    fov += (wantFov - fov) * (snapNext ? 1 : 1 - Math.exp(-4 * dt));
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    snapNext = false;
  }

  return { update, kick: (amount) => { shake = Math.min(1.6, shake + amount); }, snap: () => { snapNext = true; } };
}
