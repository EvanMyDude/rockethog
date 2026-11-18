// What the keys mean. Pure, so it can be tested without a browser. Held keys
// become an intent every step; some keys are one-off commands.

const has = (held, ...codes) => codes.some((c) => held.has(c));

// held: a Set of KeyboardEvent.code values currently down.
export function intentFrom(held) {
  const up = has(held, 'KeyW', 'ArrowUp') ? 1 : 0;
  const down = has(held, 'KeyS', 'ArrowDown') ? 1 : 0;
  const left = has(held, 'KeyA', 'ArrowLeft') ? 1 : 0;
  const right = has(held, 'KeyD', 'ArrowRight') ? 1 : 0;
  return {
    throttle: up - down,
    steer: right - left,
    boost: has(held, 'ShiftLeft', 'ShiftRight', 'Space'),
    horn: has(held, 'KeyH'),
  };
}

export const NO_INTENT = Object.freeze({ throttle: 0, steer: 0, boost: false, horn: false });

// A standard gamepad as an intent: left stick steers, right trigger drives,
// left trigger brakes, A or the right bumper boosts.
//   pad = { axes: [x, ...], buttons: [{ pressed, value }, ...] } (the browser's Gamepad shape)
const DEAD = 0.15;
export function padIntent(pad) {
  if (!pad) return NO_INTENT;
  const x = pad.axes?.[0] ?? 0;
  const value = (i) => pad.buttons?.[i]?.value ?? 0;
  const pressed = (i) => !!pad.buttons?.[i]?.pressed;
  const steer = Math.abs(x) < DEAD ? 0 : (x - Math.sign(x) * DEAD) / (1 - DEAD);
  return { throttle: value(7) - value(6), steer, boost: pressed(0) || pressed(5), horn: pressed(3) };
}

// Keyboard and gamepad together: whichever asks for more wins.
export function mergeIntent(a, b) {
  const pick = (u, v) => (Math.abs(u) >= Math.abs(v) ? u : v);
  return { throttle: pick(a.throttle, b.throttle), steer: pick(a.steer, b.steer), boost: a.boost || b.boost, horn: a.horn || b.horn };
}

// One-off commands. Chords with Cmd, Ctrl or Alt are left to the browser.
export function keyCommand(e) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return null;
  switch (e.code) {
    case 'Enter': case 'NumpadEnter': return 'start';
    case 'KeyR': return 'restart';
    case 'KeyT': return 'title';
    case 'Escape': case 'KeyP': return 'pause';
    case 'KeyM': return 'mute';
    case 'KeyH': return 'horn';
    case 'KeyB': return 'blast';          // the player's own blast: a last-ditch kick back toward the track
    case 'KeyV': return 'variant';        // dev only: switch the W / S air-control variant
    default: return null;
  }
}

// Keys the page must not also act on (scrolling, for one).
export const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'ShiftLeft', 'ShiftRight', 'KeyH', 'KeyR', 'KeyP', 'KeyM', 'KeyB', 'KeyV', 'KeyT', 'Enter',
]);
