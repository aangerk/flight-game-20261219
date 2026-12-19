// Emberwing Post — Kestrel Isle: a deterministic heightfield island with a
// harbour town, pine ridges, a lighthouse and Runway 36 on the south shore.
// World axes: x = east, y = up, z = north, all in metres. Sea level y = 0.
export const RUNWAY = { x: 1750, z: -2750, length: 980, width: 62, heading: 0 };
export const TOWN = { x: 1350, z: -2350 };

// Small seeded PRNG so the island, trees and town are identical every visit.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Value noise over a hashed lattice, smoothed — the island's bones.
function hash2(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
function fbm(x, z) {
  return noise(x, z) * 0.55 + noise(x * 2.1 + 7, z * 2.1 + 3) * 0.28 +
    noise(x * 4.3 + 13, z * 4.3 + 9) * 0.17;
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Terrain height: a big volcanic island — high pine ridges inland, a
// crescent bay to the south-east, flattened where the town and runway sit.
export function terrainHeight(x, z) {
  const r = Math.hypot(x, z + 200);
  const fall = smooth(5200, 2100, r);                 // island disc
  let h = -26 + fall * (60 + Math.pow(fbm(x / 1500, z / 1500), 1.6) * 620);
  h += fall * Math.pow(Math.max(0, fbm(x / 620 + 31, z / 620 + 17) - 0.42), 2) * 900;
  // South-east bay bites into the coast near the harbour.
  const bay = Math.hypot(x - 2900, z + 3600);
  h -= smooth(2100, 500, bay) * 90;
  // Flatten the airfield shelf and the town terrace.
  const field = Math.hypot((x - RUNWAY.x) / 1.5, z - RUNWAY.z);
  h = h * (1 - smooth(1150, 620, field)) + 14 * smooth(1150, 620, field);
  const town = Math.hypot(x - TOWN.x, z - TOWN.z);
  h = h * (1 - smooth(720, 300, town)) + 22 * smooth(720, 300, town);
  return h;
}

// The twelve amber beacon rings of the dawn mail route, in order. Each
// faces along the route so a clean line threads them all.
export const RINGS = [
  { x: 1750, y: 150, z: -1650 }, { x: 1150, y: 230, z: -650 },
  { x: 250, y: 330, z: -150 }, { x: -800, y: 300, z: -650 },
  { x: -1750, y: 240, z: -1500 }, { x: -2400, y: 330, z: -300 },
  { x: -2150, y: 430, z: 950 }, { x: -1050, y: 500, z: 1750 },
  { x: 150, y: 460, z: 2150 }, { x: 1300, y: 380, z: 1650 },
  { x: 2250, y: 290, z: 650 }, { x: 2350, y: 190, z: -700 },
].map((r, i, all) => {
  const prev = all[(i + all.length - 1) % all.length];
  const next = all[(i + 1) % all.length];
  // Face along the route bisector so the approach sees a round ring.
  return { ...r, heading: Math.atan2(next.x - prev.x, next.z - prev.z) };
});

// Scattered props, generated once: pines on the slopes, harbour houses with
// lit windows, boats in the bay, clouds and gulls. All deterministic.
export function buildProps() {
  const rnd = mulberry32(20261219);
  const trees = [];
  for (let i = 0; i < 2600 && trees.length < 900; i++) {
    const x = (rnd() - 0.5) * 9200, z = (rnd() - 0.5) * 9200;
    const h = terrainHeight(x, z);
    if (h < 26 || h > 430) continue;
    if (Math.hypot(x - TOWN.x, z - TOWN.z) < 520) continue;
    if (Math.abs(x - RUNWAY.x) < 260 && Math.abs(z - RUNWAY.z) < 800) continue;
    trees.push({ x, y: h, z, s: 13 + rnd() * 17, tone: rnd() });
  }
  const houses = [];
  for (let i = 0; i < 130; i++) {
    const a = rnd() * Math.PI * 2, d = Math.pow(rnd(), 0.6) * 430;
    const x = TOWN.x + Math.cos(a) * d, z = TOWN.z + Math.sin(a) * d * 0.8;
    houses.push({ x, y: terrainHeight(x, z), z, w: 26 + rnd() * 30,
      h: 16 + rnd() * 34, rot: rnd() * Math.PI, tone: rnd() });
  }
  const boats = [];
  for (let i = 0; i < 26; i++) {
    const x = 2300 + rnd() * 1900, z = -3300 + rnd() * 1500;
    if (terrainHeight(x, z) > -4) continue;
    boats.push({ x, z, rot: rnd() * Math.PI * 2, tone: rnd() });
  }
  const clouds = [];
  for (let i = 0; i < 46; i++) {
    clouds.push({ x: (rnd() - 0.5) * 13000, y: 620 + rnd() * 520,
      z: (rnd() - 0.5) * 13000, s: 260 + rnd() * 520, tone: rnd() });
  }
  const gulls = [];
  for (let i = 0; i < 22; i++) {
    gulls.push({ x: 1900 + (rnd() - 0.5) * 2600, y: 120 + rnd() * 220,
      z: -2600 + (rnd() - 0.5) * 2600, phase: rnd() * Math.PI * 2 });
  }
  return { trees, houses, boats, clouds, gulls,
    lighthouse: { x: 3050, z: -2150, y: Math.max(6, terrainHeight(3050, -2150)) } };
}

// Terrain colour by height and slope: dawn-lit sand, meadow, pine forest,
// bare rock and a snow-dusted summit, with shallow turquoise at the shore.
export function terrainColour(h, slope, jitter) {
  const stops = [
    [-30, [16, 74, 104]], [-4, [38, 128, 148]], [3, [222, 196, 140]],
    [16, [126, 176, 92]], [90, [74, 140, 74]], [210, [46, 104, 66]],
    [360, [96, 96, 88]], [520, [150, 148, 146]], [700, [238, 240, 244]],
  ];
  let c = stops[stops.length - 1][1];
  for (let i = 1; i < stops.length; i++) {
    if (h <= stops[i][0]) {
      const [h0, c0] = stops[i - 1], [h1, c1] = stops[i];
      const t = (h - h0) / (h1 - h0);
      c = c0.map((v, k) => v + (c1[k] - v) * t);
      break;
    }
  }
  const rock = clamp((slope - 0.55) * 1.6, 0, 0.75);
  c = c.map((v, k) => v * (1 - rock) + [118, 106, 96][k] * rock);
  const j = 0.94 + jitter * 0.12;
  return [c[0] * j, c[1] * j, c[2] * j];
}
