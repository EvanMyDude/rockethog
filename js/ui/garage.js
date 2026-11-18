// The garage on the title screen: one button per slot the player owns
// something for. Clicking a button, or pressing its number, steps to the next
// owned item.

import { SLOTS, SLOT_NAMES, DEFAULTS, ITEMS, itemById } from '../core/unlocks.js';

export function createGarage(el, onCycle) {
  let shown = [];
  el.addEventListener('click', (e) => {
    const button = e.target.closest('[data-slot]');
    if (button) onCycle(button.dataset.slot);
  });

  return {
    render(save) {
      shown = SLOTS.filter((slot) => ITEMS.some((item) => item.slot === slot && save.unlocked.includes(item.id)));
      el.replaceChildren(...shown.map((slot, n) => {
        const b = document.createElement('button');
        b.className = 'slot';
        b.dataset.slot = slot;
        const label = document.createElement('small');
        label.textContent = `${n + 1}  ${SLOT_NAMES[slot]}`;
        b.append(label, itemById(save.equipped[slot])?.name ?? DEFAULTS[slot]);
        return b;
      }));
    },
    // Number keys 1-6 step the matching slot. Returns true if the key was used.
    key(code) {
      const n = /^Digit([1-6])$/.exec(code);
      if (!n || !shown[Number(n[1]) - 1]) return false;
      onCycle(shown[Number(n[1]) - 1]);
      return true;
    },
  };
}
