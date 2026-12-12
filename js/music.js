// Plays the background tune from js/core/music.js with Web Audio. Notes are
// scheduled against the audio clock a little ahead of time, so a slow frame
// never makes the beat stumble. If frames stop altogether (a hidden tab), the
// next call skips ahead to the beat instead of playing a pile of late notes.
// Pausing suspends the whole audio context, which stops the clock too.

import { LAYERS, notesAt, stepSeconds, midiHz, layerLevels } from './core/music.js';

const AHEAD = 0.25;          // seconds of notes scheduled ahead of the clock

// ctx: an AudioContext or OfflineAudioContext; out: where the tune goes;
// noise: a buffer of white noise; t: tuning.music.
export function createMusic(ctx, out, noise, t) {
  const bus = ctx.createGain();
  bus.gain.value = t.volume;
  bus.connect(out);
  const layer = {};
  for (const name of LAYERS) {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(bus);
    layer[name] = g;
  }
  const soft = (to, hz) => { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = hz; f.connect(to); return f; };
  const padIn = soft(layer.bed, 1400);
  const leadIn = soft(layer.lead, 2800);
  const step = stepSeconds();
  let start = null, next = 0, levels = layerLevels(0, t);

  // A gain envelope: up to `peak` in `attack`, held, then down to silence by `end`.
  function envelope(at, peak, attack, hold, end) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + attack);
    g.gain.setValueAtTime(peak, at + Math.max(attack, hold));
    g.gain.linearRampToValueAtTime(0, at + end);
    return g;
  }
  function osc(type, hz, at, stopAt, to, detune = 0) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.value = hz; o.detune.value = detune;
    o.connect(to); o.start(at); o.stop(stopAt);
    return o;
  }
  function noiseHit(at, dur, filterType, hz, peak, to) {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    src.buffer = noise;
    f.type = filterType; f.frequency.value = hz;
    g.gain.setValueAtTime(peak, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    src.connect(f); f.connect(g); g.connect(to);
    src.start(at, Math.random() * 0.5); src.stop(at + dur + 0.02);
  }

  const VOICES = {
    pad(n, at) {
      const len = n.steps * step;
      const g = envelope(at, 0.07, 0.35, len - 0.1, len + 0.5);
      g.connect(padIn);
      for (const cents of [-7, 7]) osc('triangle', midiHz(n.midi), at, at + len + 0.55, g, cents);
    },
    bass(n, at) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass'; f.Q.value = 3;
      f.frequency.setValueAtTime(900, at);
      f.frequency.exponentialRampToValueAtTime(220, at + step * 0.9);
      const g = envelope(at, 0.16, 0.008, step * 0.5, step * 0.95);
      f.connect(g); g.connect(layer.pulse);
      osc('sawtooth', midiHz(n.midi), at, at + step, f);
    },
    kick(n, at) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(130, at);
      o.frequency.exponentialRampToValueAtTime(45, at + 0.12);
      g.gain.setValueAtTime(0.5, at);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 0.28);
      o.connect(g); g.connect(layer.drums);
      o.start(at); o.stop(at + 0.3);
    },
    snare(n, at) {
      noiseHit(at, 0.16, 'bandpass', 1800, 0.22, layer.drums);
      const g = envelope(at, 0.06, 0.004, 0.02, 0.1);
      g.connect(layer.drums);
      osc('triangle', 190, at, at + 0.12, g);
    },
    hat(n, at) { noiseHit(at, 0.045, 'highpass', 7000, 0.07, layer.drums); },
    lead(n, at) {
      const len = n.steps * step;
      const g = envelope(at, 0.09, 0.02, len * 0.7, len * 0.98);
      g.connect(leadIn);
      osc('triangle', midiHz(n.midi), at, at + len, g);
      const o2 = envelope(at, 0.025, 0.02, len * 0.7, len * 0.98);
      o2.connect(leadIn);
      osc('square', midiHz(n.midi), at, at + len, o2);
    },
  };

  return {
    // intensity: 0 to 1, already smoothed by the caller.
    setIntensity(intensity, when = ctx.currentTime) {
      levels = layerLevels(intensity, t);
      for (const name of LAYERS) layer[name].gain.setTargetAtTime(levels[name], when, 0.12);
    },
    // Schedules every note due before `until` (default: a little past now).
    schedule(until = ctx.currentTime + AHEAD) {
      const now = ctx.currentTime;
      if (start === null) start = now + 0.05;
      next = Math.max(next, Math.ceil((now + 0.01 - start) / step));     // skip whatever is already late
      for (let at = start + next * step; at < until; at = start + next * step) {
        for (const n of notesAt(next)) if (levels[n.layer] > 0.01) VOICES[n.kind](n, at);
        next++;
      }
    },
  };
}
