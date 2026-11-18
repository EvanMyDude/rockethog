// The on-screen readouts, messages and screens. Plain HTML over the canvas.

const $ = (id) => document.getElementById(id);
const ARROWS = 6;

export function createHud() {
  const el = {};
  for (const id of ['hud', 'tier', 'boost', 'boostFill', 'blast', 'blastFill', 'arrows', 'banner', 'hint', 'title', 'pause', 'pauseKeys', 'keyList', 'results', 'boot',
    'height', 'best', 'speed', 'eggs', 'titleBest', 'titleEggs', 'resultHead', 'resultHeight', 'resultBest', 'resultStats',
    'resultUnlocks', 'resultSeed']) el[id] = $(id);
  el.pauseKeys.innerHTML = el.keyList.innerHTML;          // the pause screen lists the same controls as the title
  const arrows = [];
  for (let i = 0; i < ARROWS; i++) {
    const a = document.createElement('div');
    a.className = 'arrow';
    a.hidden = true;
    el.arrows.appendChild(a);
    arrows.push(a);
  }
  const last = {};
  const text = (key, value) => { if (last[key] !== value) { last[key] = value; el[key].textContent = value; } };
  let bannerUntil = 0, hintUntil = 0;

  return {
    ready() { el.boot.hidden = true; },
    bootError(message) { el.boot.classList.add('error'); el.boot.textContent = message; },

    // phase: 'title' | 'playing' | 'paused' | 'dead'
    show(phase) {
      el.title.hidden = phase !== 'title';
      el.results.hidden = phase !== 'dead';
      el.pause.hidden = phase !== 'paused';
      const play = phase === 'playing' || phase === 'paused';
      el.hud.hidden = !play;
      el.tier.hidden = !play;
      el.blast.hidden = !play;
      if (!play) { el.boost.hidden = true; for (const a of arrows) a.hidden = true; el.hint.hidden = true; }
    },
    title({ best, eggs }) { text('titleBest', String(Math.round(best))); text('titleEggs', String(eggs)); },
    results({ height, best, isBest, tier, hits, nearMisses, eggs, unlocks, seed }) {
      el.resultHead.textContent = isBest ? 'New best!' : 'You fell';
      el.resultHeight.textContent = String(Math.round(height));
      el.resultBest.textContent = isBest ? `Reached ${tier}` : `Best ${Math.round(best)} m  ·  reached ${tier}`;
      el.resultStats.textContent = `Blasted ${hits} time${hits === 1 ? '' : 's'}  ·  ${nearMisses} near miss${nearMisses === 1 ? '' : 'es'}  ·  ${eggs} egg${eggs === 1 ? '' : 's'}`;
      el.resultUnlocks.textContent = unlocks.length ? `Unlocked: ${unlocks.join(', ')}` : '';
      el.resultSeed.textContent = `seed ${seed}`;
    },

    set({ height, best, speed, eggs, tier }) {
      text('height', String(Math.max(0, Math.round(height))));
      text('best', String(Math.round(best)));
      text('speed', String(Math.round(Math.abs(speed) * 3.6)));
      text('eggs', String(eggs));
      text('tier', tier);
    },
    // boost = { unlocked, level }; prompt makes the bar pulse until boost is first used.
    boost(boost, prompt) {
      el.boost.hidden = !boost.unlocked;
      if (!boost.unlocked) return;
      const w = Math.round(boost.level * 100);
      if (last.boostW !== w) { last.boostW = w; el.boostFill.style.transform = `scaleX(${boost.level})`; }
      el.boost.classList.toggle('prompt', prompt);
      el.boost.classList.toggle('empty', boost.level <= 0.01);
    },
    // charge 0..1: how far the player's own blast has recharged.
    blast(charge) {
      const w = Math.round(charge * 50);
      if (last.blastW === w) return;
      last.blastW = w;
      el.blastFill.style.transform = `scaleX(${charge})`;
      el.blast.classList.toggle('cooling', charge < 1);
    },
    // list of { x, y, angle } in CSS pixels and radians, for rockets that are off the screen.
    arrows(list) {
      for (let i = 0; i < ARROWS; i++) {
        const a = arrows[i], it = list[i];
        a.hidden = !it;
        if (it) a.style.transform = `translate(${it.x}px, ${it.y}px) rotate(${it.angle}rad)`;
      }
    },
    banner(textValue, kind = '', seconds = 2.5, now = performance.now()) {
      el.banner.hidden = false;
      el.banner.textContent = textValue;
      el.banner.className = kind;
      bannerUntil = seconds === Infinity ? Infinity : now + seconds * 1000;
    },
    clearBanner() { bannerUntil = 0; el.banner.hidden = true; },
    hint(html, seconds = 4, now = performance.now()) {
      el.hint.hidden = false;
      el.hint.innerHTML = html;
      hintUntil = now + seconds * 1000;
    },
    tick(now = performance.now()) {
      if (!el.banner.hidden && now > bannerUntil) el.banner.hidden = true;
      if (!el.hint.hidden && now > hintUntil) el.hint.hidden = true;
    },
    get garageEl() { return $('garage'); },
  };
}
