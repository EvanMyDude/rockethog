// Every sound is made on the spot with Web Audio; there are no files. Browsers
// keep audio silent until a key is pressed, so unlock() is called from the
// first key press.

export function createAudio() {
  let ctx = null, master = null, noise = null, engine = null, roar = null, muted = false;

  function unlock() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // Engine: two slightly detuned saws through a low-pass filter.
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 500;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    filter.connect(gain); gain.connect(master);
    const oscs = [0, 7].map((detune) => {
      const o = ctx.createOscillator();
      o.type = 'sawtooth'; o.detune.value = detune * 4; o.frequency.value = 50;
      o.connect(filter); o.start();
      return o;
    });
    engine = { oscs, filter, gain };

    // Boost roar: looping noise through a band-pass filter.
    const src = ctx.createBufferSource();
    src.buffer = noise; src.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass'; band.frequency.value = 900; band.Q.value = 0.7;
    const rg = ctx.createGain();
    rg.gain.value = 0;
    src.connect(band); band.connect(rg); rg.connect(master);
    src.start();
    roar = { gain: rg };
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
    // speed 0..1 of top speed.
    engine({ speed, throttle, boosting, airborne, on }) {
      if (!ctx) return;
      const t = ctx.currentTime;
      const f = 46 + 120 * Math.min(1.5, speed) + (airborne ? 18 : 0);
      for (const o of engine.oscs) o.frequency.setTargetAtTime(f, t, 0.08);
      engine.filter.frequency.setTargetAtTime(420 + 1400 * speed, t, 0.1);
      engine.gain.gain.setTargetAtTime(on ? 0.05 + 0.05 * Math.abs(throttle) : 0, t, 0.1);
      roar.gain.gain.setTargetAtTime(on && boosting ? 0.28 : 0, t, 0.06);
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
    setMuted(on) { muted = on; if (master) master.gain.setTargetAtTime(on ? 0 : 0.5, ctx.currentTime, 0.02); },
    get muted() { return muted; },
    pause(on) { if (ctx) (on ? ctx.suspend() : ctx.resume()); },
  };
}
