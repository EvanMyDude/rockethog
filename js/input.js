// Keyboard. Held keys feed the per-step intent; a few keys are one-off
// commands. Losing focus drops every held key, so nothing sticks after alt-tab.

import { intentFrom, keyCommand, GAME_KEYS } from './core/intent.js';

// onKey(code) hears every key press; onCommand(name) hears the one-off commands.
export function createInput({ onCommand, onBlur, onKey }) {
  const held = new Set();

  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (GAME_KEYS.has(e.code)) e.preventDefault();        // no page scrolling on Space or the arrows
    held.add(e.code);
    onKey?.(e.code);
    const command = keyCommand(e);
    if (command) onCommand(command);
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));

  const drop = () => { held.clear(); onBlur?.(); };
  window.addEventListener('blur', drop);
  document.addEventListener('visibilitychange', () => { if (document.hidden) drop(); });

  return { intent: () => intentFrom(held), held, clear: () => held.clear() };
}
