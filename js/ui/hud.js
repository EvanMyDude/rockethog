// The on-screen readouts and messages. Plain HTML over the canvas.

const $ = (id) => document.getElementById(id);

export function createHud() {
  const el = { hud: $('hud'), keys: $('keys'), banner: $('banner'), boot: $('boot'), height: $('height'), speed: $('speed'), mode: $('mode') };
  let lastHeight = null, lastSpeed = null, lastBanner = null;

  return {
    ready() { el.boot.hidden = true; el.hud.hidden = false; el.keys.hidden = false; },
    bootError(message) { el.boot.classList.add('error'); el.boot.textContent = message; },
    set({ height, speed }) {
      const h = Math.max(0, Math.round(height)), s = Math.round(Math.abs(speed) * 3.6);
      if (h !== lastHeight) { el.height.textContent = String(h); lastHeight = h; }
      if (s !== lastSpeed) { el.speed.textContent = String(s); lastSpeed = s; }
    },
    mode(pitchKeys) { el.mode.textContent = pitchKeys ? 'pitch' : 'drift'; },
    banner(text, warn = false) {
      const key = text ? `${warn}:${text}` : null;
      if (key === lastBanner) return;
      lastBanner = key;
      el.banner.hidden = !text;
      el.banner.textContent = text ?? '';
      el.banner.classList.toggle('warn', warn);
    },
  };
}
