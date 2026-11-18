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
    case 'KeyB': return 'blast';          // dev only: set off a blast beside the buggy
    case 'KeyV': return 'variant';        // dev only: switch the W / S air-control variant
    default: return null;
  }
}

// Keys the page must not also act on (scrolling, for one).
export const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'ShiftLeft', 'ShiftRight', 'KeyH', 'KeyR', 'KeyP', 'KeyM', 'KeyB', 'KeyV', 'KeyT', 'Enter',
]);
