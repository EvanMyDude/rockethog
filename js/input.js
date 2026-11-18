// Keyboard. Held keys feed the per-step intent; a few keys are one-off
// commands. Losing focus drops every held key, so nothing sticks after alt-tab.

import { intentFrom, keyCommand, padIntent, mergeIntent, GAME_KEYS } from './core/intent.js';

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

  // Gamepad buttons that act once per press: Start pauses or starts, X blasts, Y honks, Back restarts.
  const PAD_COMMANDS = { 9: 'padStart', 2: 'blast', 3: 'horn', 8: 'restart' };
  const padDown = new Set();
  function pad() {
    const p = [...(navigator.getGamepads?.() ?? [])].find((g) => g && g.connected);
    if (!p) return null;
    for (const [index, command] of Object.entries(PAD_COMMANDS)) {
      const down = !!p.buttons[index]?.pressed;
      if (down && !padDown.has(index)) { onKey?.(`Pad${index}`); onCommand(command); }
      if (down) padDown.add(index); else padDown.delete(index);
    }
    return p;
  }

  return { intent: () => mergeIntent(intentFrom(held), padIntent(pad())), held, clear: () => held.clear() };
}
