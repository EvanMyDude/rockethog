// The named height tiers. Each one changes the look of the world; the numbers
// that make the game harder come from difficulty.js, which is smooth, so a
// tier line is a celebration, not a cliff.

export const GATE_HEIGHT = 60;

// sky: [top, upper, lower, horizon, below] colours of the backdrop, top to bottom.
export const TIERS = Object.freeze([
  { id: 'foothills', name: 'Foothills', height: 0, gravity: 1,
    sky: ['#1d3f86', '#5f9fe0', '#bfdcf2', '#ffe1b8', '#ffc08a'], fog: '#f3d8bd', sun: '#fff1d6', sunPower: 2.4, cloud: '#ffffff' },
  { id: 'gate', name: 'The Gate', height: GATE_HEIGHT, gravity: 1,
    sky: ['#1b4a9c', '#58a8ea', '#c3e4f7', '#fff0cf', '#ffd39a'], fog: '#f6e3c6', sun: '#fff6e0', sunPower: 2.5, cloud: '#ffffff' },
  { id: 'clouds', name: 'Cloud Deck', height: 180, gravity: 1,
    sky: ['#2a62c4', '#7dbcf2', '#e4f2fb', '#ffffff', '#eef6fb'], fog: '#eef5fa', sun: '#ffffff', sunPower: 2.6, cloud: '#ffffff' },
  { id: 'golden', name: 'Golden Hour', height: 320, gravity: 1,
    sky: ['#3a3f8f', '#c7699a', '#ff9d5c', '#ffd36b', '#ffb347'], fog: '#ffc487', sun: '#ffb45e', sunPower: 2.8, cloud: '#ffe2c2' },
  { id: 'aurora', name: 'Aurora', height: 500, gravity: 1,
    sky: ['#050b24', '#0e2a4f', '#12615e', '#2fbf8a', '#0d2b46'], fog: '#123c4c', sun: '#9fffd9', sunPower: 1.7, cloud: '#6fb8c9' },
  { id: 'stars', name: 'Starfield', height: 720, gravity: 1,
    sky: ['#02030d', '#070b26', '#141a4d', '#2a2f7a', '#0a0d2c'], fog: '#10143a', sun: '#cfd8ff', sunPower: 1.8, cloud: '#5a63a8' },
  { id: 'orbit', name: 'Orbit', height: 1000, gravity: 0.8,
    sky: ['#000004', '#02030f', '#071a3a', '#2f7fd6', '#8fd0ff'], fog: '#06122b', sun: '#ffffff', sunPower: 2.2, cloud: '#3d5a9a' },
]);

export function tierIndexAt(height) {
  let i = 0;
  while (i + 1 < TIERS.length && height >= TIERS[i + 1].height) i++;
  return i;
}
export const tierAt = (height) => TIERS[tierIndexAt(height)];

// Past the last named tier the look cycles every 500 m: "Beyond 1", "Beyond 2", ...
export function tierLabel(height) {
  const last = TIERS[TIERS.length - 1];
  if (height < last.height + 500) return tierAt(height).name;
  return `Beyond ${Math.floor((height - last.height) / 500)}`;
}
