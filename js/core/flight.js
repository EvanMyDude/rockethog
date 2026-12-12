// Ballistics: how fast a jump needs to be, and where a falling buggy will land.
// Gravity is always passed in, because later tiers change it.

// Speed needed to clear a gap of length L that rises h, from a lip pitched
// `pitch` radians. Returns Infinity when no speed can do it.
export function launchSpeed(L, h, pitch, g) {
  const reach = L * Math.tan(pitch) - h;
  if (reach <= 0) return Infinity;
  return Math.sqrt((g * L * L) / (2 * Math.cos(pitch) ** 2 * reach));
}

// Follows the current path with no input, in short straight segments, and
// returns the first place it meets the track. maxTime covers the longest
// blast flight (about 3 s) with room for a second kick in mid-air.
//   castSegment(a, b) -> { point, normal } | null
export function predictLanding(p, v, g, castSegment, { step = 1 / 30, maxTime = 6 } = {}) {
  let a = { ...p };
  let vy = v.y;
  for (let t = 0; t < maxTime; t += step) {
    const b = { x: a.x + v.x * step, y: a.y + vy * step - 0.5 * g * step * step, z: a.z + v.z * step };
    const hit = castSegment(a, b);
    if (hit) return { hit: true, point: hit.point, normal: hit.normal, time: t };
    vy -= g * step;
    a = b;
  }
  return { hit: false, point: a, normal: null, time: maxTime };
}
