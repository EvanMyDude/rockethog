// The endless track. It grows one feature at a time (a straight, a curve, a
// jump, ...), each chosen by a seeded random stream and shaped by how hard the
// game should be at that height. A feature that would run too close to earlier
// track is thrown away and another is tried.
//
// Frames up to the distance passed to ensure() never change afterwards. The
// newest feature may still be replaced, so callers only use what they asked for.

import { mulberry32, deriveSeed } from './rng.js';
import { createTrackBuilder } from './track.js';
import { difficultyAt } from './difficulty.js';
import { GATE_HEIGHT, tierAt } from './tiers.js';
import { speedAt } from './speed.js';
import { launchSpeed } from './flight.js';

export const RULES = Object.freeze({
  minApart: 20,          // least horizontal distance between two stretches of track
  neighbour: 70,         // track this close along the route is the same stretch, not a crossing
  window: 600,           // older track has crumbled away and no longer counts
  softRadius: 600,       // beyond this distance from the start, turns favour heading back
  intro: 150,            // wide, railed opening with no gunners
  jumpMargin: 0.8,       // a jump may need at most this share of the speed available
  boostMargin: 0.85,
  cautious: 10,          // entry speed assumed when checking a jump
  tries: 8,
  backtrack: 3,          // features that may be taken back when the route boxes itself in
  backtrackBudget: 10,   // take-backs allowed before giving up and climbing straight out
  maxWinding: (200 * Math.PI) / 180,   // most net turning one way within the window: no closing the loop
});

const CELL = 24, SAMPLE = 4;
const cellKey = (x, z) => (Math.floor(x / CELL) + 32768) * 65536 + (Math.floor(z / CELL) + 32768);
const deg = (d) => (d * Math.PI) / 180;

export function createEndlessTrack(seed, { tuning, startHeight = 0, difficulty = difficultyAt, gateHeight = GATE_HEIGHT } = {}) {
  const rand = mulberry32(deriveSeed(seed, 'track'));
  const between = (lo, hi) => lo + rand() * (hi - lo);
  const builder = createTrackBuilder(tuning, { width: 10, height: startHeight });
  const { frames, pieces, ds } = builder;
  const hash = new Map();
  const stats = { features: 0, rejected: 0, backtracks: 0, forced: 0 };
  const jumps = [];                 // { iStart, iLip, iLand, iEnd, need, reach, boost }
  const history = [];               // accepted features, newest last
  let gateS = startHeight >= gateHeight ? 0 : null;
  let gateDone = startHeight >= gateHeight;
  let forcedNext = null, lastKind = null;
  let floor = 0;                    // features below this index in history are final
  let longest = 0, spent = 0;       // most features ever held, and take-backs since that last grew

  // --- crossing check ------------------------------------------------------

  function crosses(from) {
    for (let i = from; i < frames.length; i += SAMPLE) {
      const p = frames[i].p;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = hash.get(cellKey(p.x + dx * CELL, p.z + dz * CELL));
          if (!list) continue;
          for (const j of list) {
            const arc = (i - j) * ds;
            if (arc <= RULES.neighbour || arc >= RULES.window) continue;
            const q = frames[j].p;
            if (Math.hypot(p.x - q.x, p.z - q.z) < RULES.minApart) return true;
          }
        }
      }
    }
    return false;
  }

  function remember(from) {
    const added = [];
    for (let i = Math.ceil(from / SAMPLE) * SAMPLE; i < frames.length; i += SAMPLE) {
      const key = cellKey(frames[i].p.x, frames[i].p.z);
      let list = hash.get(key);
      if (!list) hash.set(key, (list = []));
      list.push(i);
      added.push(key);
    }
    return added;
  }

  function forget(added) {
    for (const key of added) hash.get(key).pop();
  }

  // --- features ------------------------------------------------------------

  // Out past the soft radius, most turns head back toward the start, which
  // keeps coordinates small however long the run.
  // Which way a turn of `angle` radians should go. A turn that would swing
  // the route too far round on itself goes the other way.
  function turnDir(angle = 0) {
    let dir = rand() < 0.5 ? -1 : 1;
    const p = builder.state.p;
    if (Math.hypot(p.x, p.z) > RULES.softRadius && rand() < 0.85) {
      const h = builder.state.heading;
      dir = Math.cos(h) * -p.z - Math.sin(h) * -p.x > 0 ? 1 : -1;
    }
    const winding = netTurn();
    if (Math.abs(winding + dir * angle) > RULES.maxWinding && Math.abs(winding - dir * angle) < Math.abs(winding + dir * angle)) dir = -dir;
    return dir;
  }

  // How far the heading has swung, net, over the stretch of track that still counts for crossings.
  function netTurn() {
    const from = builder.length - RULES.window;
    let then = 0;
    for (let n = history.length - 1; n >= 0; n--) {
      if (history[n].mark.frames * ds <= from) { then = history[n].mark.state.heading; break; }
    }
    return builder.state.heading - then;
  }

  const grade = (d) => between(d.gradeMin, d.gradeMax);
  const width = (d) => Math.max(4.5, d.width + between(-0.4, 0.4));     // never narrower than the plan's 4.5 m

  const FEATURES = {
    intro() {
      builder.push({ tag: 'intro', len: RULES.intro, grade: 0.05, width: 10, rail: true, noFire: true });
    },
    straight(d) {
      builder.push({ tag: 'straight', len: between(25, 55), grade: grade(d), width: width(d) });
    },
    curve(d) {
      const r = d.minRadius + (60 - d.minRadius) * rand() ** 1.6, angle = between(deg(35), deg(110));
      builder.push({ tag: 'curve', len: r * angle, curve: turnDir(angle) / r, grade: grade(d) * 0.8, width: width(d) });
    },
    sbend(d) {
      const r = d.minRadius + (50 - d.minRadius) * rand(), first = between(deg(30), deg(60)), dir = turnDir(first), w = width(d);
      builder.push({ tag: 's-bend', len: r * first, curve: dir / r, grade: grade(d) * 0.8, width: w });
      builder.push({ tag: 's-bend', len: r * between(deg(30), deg(60)), curve: -dir / r, grade: grade(d) * 0.8, width: w });
    },
    hairpin(d) {
      const r = Math.max(12, d.minRadius), angle = between(deg(150), deg(180));
      builder.push({ tag: 'hairpin', len: r * angle, curve: turnDir(angle) / r, grade: 0.05, width: Math.max(6, width(d)) });
    },
    bridge(d) {
      builder.push({ tag: 'bridge', len: between(35, 60), grade: grade(d), width: Math.max(4.5, d.width - 2.5) });
    },
    crest(d) {
      builder.push({ tag: 'crest-up', len: 30, grade: 0.14, width: width(d) });
      builder.push({ tag: 'crest-down', len: 36, grade: -0.02 });
      forcedNext = 'straight';              // nothing nasty hidden just past a blind crest
    },
    jump(d) {
      const wantBoost = gateDone && rand() < d.boostGapShare;
      if (wantBoost && tryJump(d, true)) return;
      if (!tryJump(d, false)) FEATURES.straight(d);
    },
    gate() {
      const common = { width: 11, rail: true, noFire: true };
      builder.push({ tag: 'gate-approach', len: 60, grade: 0.02, ...common });
      gateS = builder.length;
      builder.push({ tag: 'boost-pad', len: 8, grade: 0.02, boostPad: true, boostZone: true, ...common });
      builder.push({ tag: 'hill-foot', len: 12, grade: 0.4, boostZone: true, ...common });
      builder.push({ tag: 'hill', len: tuning.gate.hillLength, grade: tuning.gate.hillGrade, boostZone: true, ...common });
      builder.push({ tag: 'hill-top', len: 14, grade: 0.3, boostZone: true, ...common });
      builder.push({ tag: 'hill-pad', len: 70, grade: 0, pad: true, ...common });
      gateDone = true;
      forcedNext = 'straight';
    },
  };

  // A run-up, a ramp, a gap and a landing pad. The gap is shortened until the
  // speed it needs is comfortably within the speed available at the lip.
  function tryJump(d, boost) {
    const g = tuning.gravity * tierAt(builder.state.p.y).gravity, car = tuning.car;
    const w = Math.max(d.width + 1.5, 7.5);
    const base = builder.mark();
    // A boost jump lands level with the lip; an ordinary one lands a little lower, which is kinder.
    const farthest = boost ? 17 : Math.round(d.gapLength);
    for (let L = farthest; L >= (boost ? 9 : 5); L--) {
      builder.rollback(base);
      const iStart = frames.length - 1;
      if (boost) builder.push({ tag: 'boost-pad', len: 8, grade: 0, width: w, noFire: true, boostPad: true, boostZone: true });
      builder.push({ tag: 'run-up', len: boost ? 62 : 55, grade: 0, width: w, noFire: true, boostZone: boost });
      builder.push({ tag: 'ramp', len: 14, grade: 0.22, noFire: true, boostZone: boost });
      const iLip = frames.length - 1;
      builder.push({ tag: 'gap', len: L, grade: boost ? 0 : -0.2, gap: true, noFire: true });
      const iLand = frames.length - 1;
      builder.push({ tag: 'pad', len: boost ? 75 : 50, grade: 0, pad: true, noFire: true });
      const a = frames[iLip], b = frames[iLand];
      const need = launchSpeed(Math.hypot(b.p.x - a.p.x, b.p.z - a.p.z), b.p.y - a.p.y, Math.atan(a.grade), g);
      const opts = { gravity: g, car, ds };
      const reach = speedAt(frames, iStart, iLip, RULES.cautious, { ...opts, boost });
      const fair = need <= (boost ? RULES.boostMargin : RULES.jumpMargin) * reach;
      // A boost jump must be out of reach of even a flat-out run without boost.
      const needsBoost = !boost || need > speedAt(frames, iStart, iLip, car.topSpeed, { ...opts, boost: false, effort: 1 }) + 1;
      if (fair && needsBoost) {
        pendingJump = { iStart, iLip, iLand, iEnd: frames.length - 1, need, reach, boost, gravity: g };
        return true;
      }
      if (boost && !needsBoost) break;        // shorter would only be easier: not a boost jump
    }
    builder.rollback(base);
    return false;
  }
  let pendingJump = null;

  function pick(d, attempt) {
    if (frames.length === 0) return 'intro';
    // The gate is a long straight. If it does not fit here, turn first and try again after.
    if (!gateDone && builder.state.p.y >= gateHeight && attempt < 2) return 'gate';
    if (forcedNext) { const k = forcedNext; forcedNext = null; return k; }
    const table = [
      ['straight', 2], ['curve', 4], ['sbend', 2], ['crest', lastKind === 'crest' ? 0 : 0.8],
      ['hairpin', d.hairpinChance * 10], ['bridge', d.bridgeChance * 10],
      ['jump', lastKind === 'jump' || builder.length < 260 ? 0 : d.gapChance * 12],
    ];
    let roll = rand() * table.reduce((sum, [, w]) => sum + w, 0);
    for (const [kind, w] of table) { roll -= w; if (roll < 0) return kind; }
    return 'straight';
  }

  function addFeature() {
    const mark = builder.mark();
    const saved = { forcedNext, gateDone, gateS };
    const restore = (v) => { ({ forcedNext, gateDone, gateS } = v); };
    for (let attempt = 0; attempt < RULES.tries; attempt++) {
      builder.rollback(mark);
      restore(saved);
      pendingJump = null;
      const d = difficulty(builder.state.p.y);
      const kind = pick(d, attempt);
      FEATURES[kind](d);
      if (crosses(mark.frames)) { stats.rejected++; continue; }
      history.push({ mark, saved, kind, added: remember(mark.frames), jump: pendingJump });
      if (pendingJump) jumps.push(pendingJump);
      lastKind = kind;
      stats.features++;
      floor = Math.max(floor, history.length - RULES.backtrack);
      if (history.length > longest) { longest = history.length; spent = 0; }
      return;
    }
    // Boxed in. Take back the newest feature and try another route; if that
    // keeps failing, take back one more, up to RULES.backtrack deep.
    builder.rollback(mark);
    restore(saved);
    if (history.length > floor && history.length > 1 && spent < RULES.backtrackBudget) {
      const prev = history.pop();
      forget(prev.added);
      if (prev.jump) jumps.pop();
      builder.rollback(prev.mark);
      restore(prev.saved);
      lastKind = history[history.length - 1].kind;
      stats.features--;
      stats.backtracks++;
      spent++;
      return;
    }
    // Last resort: climb straight out, and make that final so the route cannot
    // circle back into the same corner. Counted; tests keep it rare.
    builder.push({ tag: 'escape', len: 40, grade: 0.12 });
    history.push({ mark, saved, kind: 'escape', added: remember(mark.frames), jump: null });
    lastKind = 'escape';
    stats.features++;
    stats.forced++;
    floor = history.length;
    longest = Math.max(longest, history.length);
    spent = 0;
  }

  // Makes sure the track is final up to distance s. The newest few features
  // can still be replaced, so generation runs until they all start beyond s.
  const stableLength = () => (floor < history.length ? history[floor].mark.frames * ds : builder.length);
  function ensure(s) {
    let guard = 0;
    while (stableLength() <= s) {
      addFeature();
      if (++guard > 100000) throw new Error('track generator did not make progress');
    }
    return track;
  }

  const track = {
    frames, pieces, ds, ensure, stats, jumps, seed, startHeight,
    get gateS() { return gateS; },
    get length() { return builder.length; },
    get stable() { return stableLength(); },                    // final up to here
  };
  return track;
}
