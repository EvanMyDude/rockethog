// Every tunable number in the game lives here. Units are metres, seconds,
// kilograms and radians unless a name says otherwise.

const deg = (d) => (d * Math.PI) / 180;

export const TUNING = Object.freeze({
  dt: 1 / 60,
  maxStepsPerFrame: 5,
  gravity: 20,

  track: Object.freeze({
    ds: 0.5,                 // spacing between centreline frames
    chunkFrames: 80,         // 40 m of track per collider
    thickness: 1.2,
    easeLength: 8,           // distance over which a new piece's curve, slope, bank and width blend in
    railHeight: 1.2,
    railThickness: 0.3,
    keepAhead: 240,
    keepBehind: 80,
    fallDepth: 25,           // this far below the track ends the run
  }),

  car: Object.freeze({
    mass: 800,
    half: Object.freeze({ x: 1.7, y: 0.3, z: 0.85 }),   // rounded box half-sizes before the rounding
    round: 0.15,
    comDrop: 0.35,                                      // centre of mass sits this far below the box centre
    inertia: Object.freeze({ x: 520, y: 1180, z: 980 }), // roll, yaw, pitch
    bellyFriction: 0.05,
    wheelX: 1.25,
    wheelZ: 0.95,
    wheelY: -0.1,
    wheelRadius: 0.55,
    suspRest: 0.5,
    suspTravel: 0.45,
    suspStiffness: 50,
    suspCompression: 5.0,
    suspRelaxation: 6.5,
    suspMaxForce: 60000,
    frictionSlip: 1.5,
    sideStiffness: 1.0,
    engineAccel: 13,          // m/s² at a standstill, tapering to zero at the speed cap
    brakeDecel: 22,
    rollDecel: 1.2,           // coasting slowdown; the controller itself has none
    reverseAccel: 7,
    topSpeed: 28,
    boostSpeed: 40,
    boostAccel: 16,
    reverseSpeed: 8,
    hardCap: 60,
    steerSlow: deg(30),
    steerFast: deg(6),
    steerRate: 3.2,           // how fast the wheels swing, rad/s
    gripReturn: 0.2,          // seconds for side grip to come back after touchdown
    gripCut: 0.12,            // seconds of weak grip after a blast so a side hit is not swallowed
  }),

  air: Object.freeze({
    drift: 9,                 // A / D sideways push, m/s²
    follow: 12,               // most sideways pull given for free to follow a bend of the track while airborne
    brake: 6,
    ease: 3,
    thrust: 14,               // boost in the air, m/s² along the nose
    thrustLift: 5,
    airborneAfter: 0.1,       // fewer than two wheels down for this long counts as airborne
    freeTumble: 0.3,          // seconds after a blast before the levelling assist starts
    assistRamp: 0.35,
    levelGain: 30,
    levelDamp: 8,
    yawGain: 36,
    lean: deg(15),
    maxSpin: 7,
  }),

  blast: Object.freeze({
    radius: 9,
    // Airtime of a hit is about 2 x peakUp x falloff / (gravity x airGravity).
    // These two are the knobs: peakUp sets how high, airGravity how long it hangs.
    peakUp: 16,               // upward kick of a direct hit, m/s
    airGravity: 0.5,          // share of normal gravity while a blast has the buggy airborne (1 = no extra hang)
    upFalloff: 0.8,           // shape of the upward kick with distance: 1 is linear, below 1 keeps glancing hits launching
    peakAlong: 5,
    peakLat: 8,
    peakSpin: 5,
    chainScale: 0.25,         // strength of a hit taken while airborne or just landed
    settleTime: 0.7,
    latK: 0.5,                // share of the cancellable sideways push that is allowed (0.5 early, 0.9 late)
  }),

  unstuck: Object.freeze({ speed: 0.5, after: 1.5, hop: 1.4 }),

  // The player's own blast (B): a last-ditch kick back toward the track.
  selfBlast: Object.freeze({ cooldown: 3, side: 2.4, below: 0.9, centred: 0.4 }),

  gate: Object.freeze({ hillGrade: 1.05, hillLength: 62 }),   // the boost hill: too steep to climb without boost

  boost: Object.freeze({ drain: 0.26, drainAir: 0.52, refill: 0.07, nearMiss: 0.25, egg: 1 }),

  // Driving sound: a rush of air and a tyre hum that grow with speed, no motor note.
  sound: Object.freeze({
    master: 0.5,
    rush: 0.07,               // air rush at top speed
    rushOpen: 1600,           // how far the rush's filter opens at top speed, Hz above its resting 500
    hum: 0.12,                // tyre hum at top speed, on the ground only...
    humTone: 220,             // ...a low rumble of noise below this, Hz (no pitch, so no whine)
    boost: 0.3,               // boost: a smooth low roar
    boostFade: 0.25,          // seconds to swell in and fade out
  }),

  // Background tune (js/core/music.js has the notes). Intensity 0 to 1 fades its layers.
  music: Object.freeze({
    volume: 0.32,             // whole tune, under the master volume
    base: 0.1,                // intensity during a quiet run
    height: 0.45,             // added at the hardest heights (scaled by difficulty's ramp)
    threat: 0.3,              // added while rockets are aimed or flying...
    threatsFull: 2,           // ...in full from this many at once
    hang: 0.35,               // added while a blast has the buggy in the air
    rise: 0.6,                // seconds to swell
    fall: 4,                  // seconds to settle back
    bedFloor: 0.7,            // the chords' level at zero intensity
    bands: Object.freeze({    // intensity over which each layer fades in
      pulse: Object.freeze([0.18, 0.4]),
      drums: Object.freeze([0.4, 0.6]),
      lead: Object.freeze([0.68, 0.85]),
    }),
  }),

  camera: Object.freeze({
    back: 9.5, up: 4.2, lookAhead: 8, airBack: 5, airUp: 3.5,
    fov: 62, fovSpeed: 14, fovBoost: 8, stiffness: 5.5,
  }),
});

// Collision groups, as Rapier's packed 16-bit membership and 16-bit filter.
export const GROUP = Object.freeze({ TRACK: 0x0001, RAIL: 0x0002, CHASSIS: 0x0004, OBSTACLE: 0x0008 });
export const groups = (member, filter = 0xffff) => ((member << 16) | filter) >>> 0;
