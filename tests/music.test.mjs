// The background tune's pattern and the rules that fade its layers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TUNING } from '../js/core/tuning.js';
import { SONG, LAYERS, notesAt, loopSteps, stepSeconds, midiHz, musicIntensity, smoothIntensity, layerLevels } from '../js/core/music.js';

const M = TUNING.music;
const quiet = { playing: true, ramp: 0, threats: 0, hanging: false };

test('the loop is whole bars, every bar opens on a chord, and it wraps cleanly', () => {
  assert.equal(SONG.chords.length, SONG.bars);
  assert.equal(loopSteps(), 64);
  for (let bar = 0; bar < SONG.bars; bar++) {
    const pads = notesAt(bar * SONG.stepsPerBar).filter((n) => n.kind === 'pad');
    assert.equal(pads.length, 3, `bar ${bar}`);
  }
  assert.deepEqual(notesAt(loopSteps() + 5), notesAt(5));
  assert.deepEqual(notesAt(-1), notesAt(loopSteps() - 1));
  near(midiHz(69), 440);
  assert.ok(stepSeconds() > 0.2 && stepSeconds() < 0.3);
});

test('the lead stays inside the loop, never overlaps itself, and sits above the chords', () => {
  let end = 0;
  for (const [at, midi, steps] of SONG.lead) {
    assert.ok(at >= end, `note at ${at} overlaps the one before`);
    end = at + steps;
    assert.ok(end <= loopSteps());
    assert.ok(midi > Math.max(...SONG.chords.flatMap((c) => c.notes)));
  }
  const kinds = new Set();
  for (let s = 0; s < loopSteps(); s++) for (const n of notesAt(s)) { kinds.add(n.kind); assert.ok(LAYERS.includes(n.layer)); }
  assert.deepEqual([...kinds].sort(), ['bass', 'hat', 'kick', 'lead', 'pad', 'snare']);
});

test('intensity is zero off-run, low on a quiet climb, and rises with height, rockets and a blast in the air', () => {
  assert.equal(musicIntensity({ ...quiet, playing: false, hanging: true, threats: 4 }, M), 0);
  const calm = musicIntensity(quiet, M);
  assert.ok(calm > 0 && calm < M.bands.pulse[0], 'a quiet start is chords only');
  const high = musicIntensity({ ...quiet, ramp: 0.8 }, M);
  const shot = musicIntensity({ ...quiet, threats: 1 }, M);
  const thrown = musicIntensity({ ...quiet, hanging: true }, M);
  for (const x of [high, shot, thrown]) assert.ok(x > calm);
  assert.ok(musicIntensity({ ...quiet, threats: 9 }, M) === musicIntensity({ ...quiet, threats: M.threatsFull }, M), 'rockets count up to a limit');
  assert.equal(musicIntensity({ playing: true, ramp: 1, threats: 6, hanging: true }, M), 1);
  // A hit high up with rockets in the air brings in the lead.
  assert.ok(musicIntensity({ playing: true, ramp: 0.6, threats: 2, hanging: true }, M) > M.bands.lead[1]);
});

test('smoothing swells faster than it settles and never overshoots', () => {
  let up = 0, down = 1;
  for (let i = 0; i < 60; i++) { up = smoothIntensity(up, 1, 1 / 60, M); down = smoothIntensity(down, 0, 1 / 60, M); }
  assert.ok(up > 0.7 && up < 1, `after 1 s rising: ${up}`);
  assert.ok(down > 0.7, `after 1 s falling: ${down}`);
  assert.equal(smoothIntensity(0.5, 0.5, 1, M), 0.5);
});

test('layers come in one after another and the chords never stop', () => {
  const at = (i) => layerLevels(i, M);
  assert.deepEqual(Object.keys(at(0)).sort(), [...LAYERS].sort());
  assert.ok(at(0).bed >= M.bedFloor && at(0).pulse === 0 && at(0).drums === 0 && at(0).lead === 0);
  const mid = at(0.5);
  assert.ok(mid.pulse === 1 && mid.drums > 0 && mid.drums < 1 && mid.lead === 0);
  assert.deepEqual(at(1), { bed: 1, pulse: 1, drums: 1, lead: 1 });
  let prev = at(0);
  for (let i = 0.05; i <= 1; i += 0.05) {
    const l = at(i);
    for (const k of LAYERS) assert.ok(l[k] >= prev[k] - 1e-12, `${k} falls at ${i}`);
    prev = l;
  }
});

function near(a, b, eps = 1e-9) { assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`); }
