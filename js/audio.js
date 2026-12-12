// Every sound is made on the spot with Web Audio; there are no files. Browsers
// keep audio silent until a key is pressed, so unlock() is called from the
// first key press.
//
// Under everything: a rush of air and a tyre hum that grow with speed (no
// motor note), a smooth roar while boosting, and the background tune.

import { createMusic } from './music.js';

// tuning: the whole TUNING (uses .sound and .music).
export function createAudio(tuning) {
  const snd = tuning.sound;
  let ctx = null, master = null, noise = null, ride = null, music = null, muted = false;

  function unlock() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : snd.master;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Three loops of the same noise, each through its own filter: air rush,
    // tyre hum and boost roar. Noise has no pitch, so nothing whines upward.
    const loop = (type, hz, q, offset) => {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      src.buffer = noise; src.loop = true;
      f.type = type; f.frequency.value = hz; f.Q.value = q;
      g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(master);
      src.start(0, offset);
      return { filter: f, gain: g };
    };
    ride = { rush: loop('bandpass', 500, 0.5, 0), hum: loop('lowpass', snd.humTone, 0.9, 0.33), roar: loop('lowpass', 650, 0.5, 0.66) };
    music = createMusic(ctx, master, noise, tuning.music);
  }

  function tone(freq, dur, { type = 'sine', vol = 0.2, to = null, delay = 0 } = {}) {
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function burst(dur, { vol = 0.4, from = 1800, to = 120 } = {}) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t); src.stop(t + dur + 0.05);
  }

  const HORNS = {
    honk: () => { tone(311, 0.32, { type: 'square', vol: 0.12 }); tone(392, 0.32, { type: 'square', vol: 0.12 }); },
    clown: () => { tone(520, 0.14, { type: 'triangle', vol: 0.2, to: 300 }); tone(300, 0.2, { type: 'triangle', vol: 0.2, to: 560, delay: 0.14 }); },
    ship: () => { tone(98, 0.9, { type: 'sawtooth', vol: 0.18 }); tone(147, 0.9, { type: 'sawtooth', vol: 0.12 }); },
    tune: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, { type: 'square', vol: 0.1, delay: i * 0.11 })),
  };

  return {
    unlock,
    // Once a frame. speed: 0..1 of top speed (more when boosting); music: smoothed intensity 0..1.
    update({ speed, boosting, airborne, on, music: intensity = 0 }) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const v = on ? Math.min(1.4, speed) : 0;
      ride.rush.gain.gain.setTargetAtTime(snd.rush * v ** 1.5, t, 0.2);
      ride.rush.filter.frequency.setTargetAtTime(500 + snd.rushOpen * Math.min(1, v), t, 0.3);
      ride.hum.gain.gain.setTargetAtTime(airborne ? 0 : snd.hum * Math.min(1, v), t, airborne ? 0.08 : 0.15);
      ride.roar.gain.gain.setTargetAtTime(on && boosting ? snd.boost : 0, t, snd.boostFade / 3);
      music.setIntensity(intensity, t);
      music.schedule();
    },
    launch() { burst(0.5, { vol: 0.2, from: 600, to: 3000 }); tone(180, 0.35, { type: 'sawtooth', vol: 0.08, to: 520 }); },
    warn() { tone(880, 0.07, { type: 'square', vol: 0.05 }); },
    boom(strength = 1) { burst(0.9, { vol: 0.35 + 0.45 * strength }); tone(70, 0.5, { vol: 0.5 * (0.4 + strength), to: 32 }); },
    thud(power = 0.5) { tone(90, 0.16, { vol: 0.25 * power + 0.08, to: 45 }); burst(0.12, { vol: 0.12 * power, from: 700, to: 200 }); },
    nearMiss() { tone(660, 0.1, { type: 'triangle', vol: 0.12 }); tone(990, 0.16, { type: 'triangle', vol: 0.12, delay: 0.08 }); },
    egg() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.18, { type: 'triangle', vol: 0.16, delay: i * 0.07 })); },
    fanfare() { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, { type: 'square', vol: 0.11, delay: i * 0.1 })); },
    tier() { [523, 784, 659, 1047].forEach((f, i) => tone(f, 0.35, { type: 'sine', vol: 0.18, delay: i * 0.14 })); },
    fall() { tone(520, 1.1, { type: 'sawtooth', vol: 0.12, to: 70 }); },
    horn(kind = 'honk') { (HORNS[kind] ?? HORNS.honk)(); },
    setMuted(on) { muted = on; if (master) master.gain.setTargetAtTime(on ? 0 : snd.master, ctx.currentTime, 0.02); },
    get muted() { return muted; },
    get state() { return ctx?.state ?? 'locked'; },
    pause(on) { if (ctx) (on ? ctx.suspend() : ctx.resume()); },
  };
}
