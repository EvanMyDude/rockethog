// Progress lives in localStorage. Storage is injected so it can be tested, and
// every call is guarded: a browser that refuses storage just forgets.

export const SAVE_KEY = 'rocketridge.v1';

export function safeLocalStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export const emptySave = () => ({ best: 0, runs: 0, eggs: 0, unlocked: [], equipped: {} });

const num = (n) => (Number.isFinite(n) && n >= 0 ? n : 0);

// { best: metres, runs, eggs, unlocked: [itemId], equipped: { slot: itemId } }
export function loadSave(storage = safeLocalStorage()) {
  try {
    const raw = storage?.getItem(SAVE_KEY);
    if (!raw) return emptySave();
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') return emptySave();
    const unlocked = Array.isArray(data.unlocked) ? [...new Set(data.unlocked.filter((id) => typeof id === 'string'))] : [];
    const equipped = {};
    for (const [slot, id] of Object.entries(data.equipped ?? {})) if (unlocked.includes(id)) equipped[slot] = id;
    return { best: num(data.best), runs: Math.floor(num(data.runs)), eggs: Math.floor(num(data.eggs)), unlocked, equipped };
  } catch { return emptySave(); }
}

export function writeSave(save, storage = safeLocalStorage()) {
  try {
    if (!storage) return false;
    storage.setItem(SAVE_KEY, JSON.stringify(save));
    return true;
  } catch { return false; }
}

// A finished run: counts it and keeps the best height.
export function recordRun(save, height) {
  return { ...save, runs: save.runs + 1, best: Math.max(save.best, num(height)) };
}
