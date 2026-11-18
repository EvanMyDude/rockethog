// What eggs unlock. Each tier has its own short list; an egg found in a tier
// grants the next thing on that tier's list that is still locked, so eggs
// found higher up give cooler things. All of it is cosmetic.

import { TIERS } from './tiers.js';

export const SLOTS = Object.freeze(['paint', 'wheels', 'topper', 'trail', 'horn', 'gag']);
export const SLOT_NAMES = Object.freeze({ paint: 'Paint', wheels: 'Wheels', topper: 'Antenna', trail: 'Boost flame', horn: 'Horn', gag: 'Gag' });
export const DEFAULTS = Object.freeze({ paint: 'Mustard', wheels: 'Stock', topper: 'Flag', trail: 'Blue', horn: 'Honk', gag: 'None' });

// value is read by the renderer or the audio: a colour, a shape name, a sound name.
export const ITEMS = Object.freeze([
  { id: 'paint-tomato', slot: 'paint', name: 'Tomato', tier: 0, value: { color: 0xe8553f, metal: 0.1 } },
  { id: 'horn-clown', slot: 'horn', name: 'Clown horn', tier: 0, value: 'clown' },
  { id: 'paint-mint', slot: 'paint', name: 'Mint', tier: 1, value: { color: 0x7fe0b0, metal: 0.1 } },
  { id: 'trail-pink', slot: 'trail', name: 'Pink flame', tier: 1, value: 0xff7ad1 },
  { id: 'topper-duck', slot: 'topper', name: 'Rubber duck', tier: 2, value: 'duck' },
  { id: 'gag-confetti', slot: 'gag', name: 'Confetti blasts', tier: 2, value: 'confetti' },
  { id: 'wheels-gold', slot: 'wheels', name: 'Gold hubs', tier: 3, value: 0xffc23d },
  { id: 'paint-midnight', slot: 'paint', name: 'Midnight', tier: 3, value: { color: 0x26306e, metal: 0.3 } },
  { id: 'horn-ship', slot: 'horn', name: 'Ship horn', tier: 3, value: 'ship' },
  { id: 'trail-green', slot: 'trail', name: 'Aurora flame', tier: 4, value: 0x7dffb0 },
  { id: 'topper-star', slot: 'topper', name: 'Star', tier: 4, value: 'star' },
  { id: 'gag-bigheads', slot: 'gag', name: 'Big-head gunners', tier: 5, value: 'bigheads' },
  { id: 'paint-chrome', slot: 'paint', name: 'Chrome', tier: 5, value: { color: 0xdfe6f2, metal: 0.95 } },
  { id: 'paint-gold', slot: 'paint', name: 'Solid gold', tier: 6, value: { color: 0xffc83d, metal: 0.9 } },
  { id: 'horn-tune', slot: 'horn', name: 'Victory tune', tier: 6, value: 'tune' },
  { id: 'topper-planet', slot: 'topper', name: 'Tiny planet', tier: 6, value: 'planet' },
]);

const byId = new Map(ITEMS.map((item) => [item.id, item]));
export const itemById = (id) => byId.get(id) ?? null;
const lastTier = TIERS.length - 1;

// The thing an egg found in `tier` would unlock now, or null if that tier's list is used up.
export function nextUnlock(save, tier) {
  const t = Math.min(lastTier, Math.max(0, tier));
  return ITEMS.find((item) => item.tier === t && !save.unlocked.includes(item.id)) ?? null;
}

// Collecting an egg: always counts, and unlocks something if that tier still has anything to give.
export function grantEgg(save, tier) {
  const item = nextUnlock(save, tier);
  return {
    item,
    save: { ...save, eggs: save.eggs + 1, unlocked: item ? [...save.unlocked, item.id] : save.unlocked },
  };
}

// Puts an owned item on, or takes the slot back to its default with id = null.
export function equip(save, slot, id) {
  if (!SLOTS.includes(slot)) return save;
  const equipped = { ...save.equipped };
  if (id === null) delete equipped[slot];
  else if (save.unlocked.includes(id) && itemById(id)?.slot === slot) equipped[slot] = id;
  else return save;
  return { ...save, equipped };
}

// Steps a slot to the next thing the player owns for it (default, then each owned item, then round again).
export function cycleSlot(save, slot) {
  const owned = ITEMS.filter((item) => item.slot === slot && save.unlocked.includes(item.id)).map((item) => item.id);
  const options = [null, ...owned];
  const at = options.indexOf(save.equipped[slot] ?? null);
  return equip(save, slot, options[(at + 1) % options.length]);
}

// The look in force: slot -> item value, or undefined for the default.
export function lookOf(save) {
  const look = {};
  for (const slot of SLOTS) look[slot] = itemById(save.equipped[slot])?.value;
  return look;
}
