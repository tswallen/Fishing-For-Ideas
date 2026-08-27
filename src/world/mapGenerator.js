// Pure, dependency-free procedural map generation.
// Shared by the browser (runtime regeneration) and scripts/generate-map.mjs (build a file).
// The output is a plain JSON-serialisable object — the "map file" that users can
// generate, share and hand-edit.

// ---- Seeded PRNG (mulberry32) ---------------------------------------------
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

const MAP_NAMES = [
  'The Notion Shallows',
  'Backlog Bay',
  'The Drifting Archipelago',
  'Sea of Second Thoughts',
  'The Unfinished Straits',
  'Maybe-Later Lagoon',
  'The Brainstorm Reach',
  'Coast of Good Intentions',
];

const ISLAND_NAMES = [
  'Sketchpad Isle',
  'Rough Draft Rock',
  'The Prototype',
  'Someday Cay',
  'Halfbaked Head',
  'Napkin Island',
  'The Placeholder',
  'Cargo Cult Key',
  'Bikeshed Bluff',
  'Yak Shoal',
  'Feature Creep Reef',
  'The Rewrite',
  'Scope Creep Spit',
  'Vaporware Vale',
];

const WEATHER_KINDS = ['storm', 'fog', 'sun', 'squall'];

// ---- Poisson-ish scatter so features don't overlap too much ---------------
function scatter(rng, count, half, minDist, margin) {
  const pts = [];
  let attempts = 0;
  while (pts.length < count && attempts < count * 60) {
    attempts++;
    const x = (rng() * 2 - 1) * (half - margin);
    const z = (rng() * 2 - 1) * (half - margin);
    if (pts.every((p) => Math.hypot(p.x - x, p.z - z) > minDist)) {
      pts.push({ x, z });
    }
  }
  return pts;
}

/**
 * Generate a full map object from a seed.
 * @param {object} opts
 * @param {number} [opts.seed]        integer seed (random if omitted)
 * @param {number} [opts.size]        world size (square, world units)
 * @param {number} [opts.islandCount]
 * @param {number} [opts.zoneCount]
 */
export function generateMap(opts = {}) {
  const seed = Number.isFinite(opts.seed) ? opts.seed >>> 0 : (Math.random() * 2 ** 32) >>> 0;
  const rng = makeRng(seed);

  const size = opts.size ?? 2400;
  const half = size / 2;
  const islandCount = opts.islandCount ?? 6 + Math.floor(rng() * 5);
  const zoneCount = opts.zoneCount ?? 5 + Math.floor(rng() * 4);

  // Islands: keep a clear spawn circle around the origin.
  const spawnClear = 240;
  const islandPts = scatter(rng, islandCount, half, 260, 200).filter(
    (p) => Math.hypot(p.x, p.z) > spawnClear + 120,
  );

  const usedIslandNames = new Set();
  const islands = islandPts.map((p, i) => {
    let name = pick(rng, ISLAND_NAMES);
    while (usedIslandNames.has(name) && usedIslandNames.size < ISLAND_NAMES.length) {
      name = pick(rng, ISLAND_NAMES);
    }
    usedIslandNames.add(name);
    const radius = 55 + rng() * 130;
    return {
      id: `isle-${i}`,
      name,
      x: Math.round(p.x),
      z: Math.round(p.z),
      radius: Math.round(radius),
      height: Math.round(radius * (0.35 + rng() * 0.5)),
      seed: (rng() * 2 ** 32) >>> 0,
      trees: Math.floor(rng() * 14),
    };
  });

  // Environmental zones: wind, current and weather patches.
  const zonePts = scatter(rng, zoneCount, half, 220, 160);
  const zones = zonePts.map((p, i) => {
    const roll = rng();
    const base = {
      id: `zone-${i}`,
      x: Math.round(p.x),
      z: Math.round(p.z),
      radius: Math.round(180 + rng() * 260),
    };
    if (roll < 0.4) {
      return {
        ...base,
        type: 'wind',
        direction: Math.round(rng() * 360), // degrees, direction wind blows toward
        strength: Math.round((6 + rng() * 12) * 10) / 10,
      };
    } else if (roll < 0.72) {
      return {
        ...base,
        type: 'current',
        direction: Math.round(rng() * 360), // direction water flows toward
        strength: Math.round((1.5 + rng() * 4) * 10) / 10,
      };
    }
    return {
      ...base,
      type: 'weather',
      weather: pick(rng, WEATHER_KINDS),
      intensity: Math.round((0.4 + rng() * 0.6) * 100) / 100,
    };
  });

  // Fishing hotspots — where fish are denser (optional gameplay flavour).
  const hotspots = scatter(rng, 3 + Math.floor(rng() * 4), half, 200, 220).map((p, i) => ({
    id: `spot-${i}`,
    x: Math.round(p.x),
    z: Math.round(p.z),
    radius: Math.round(120 + rng() * 180),
  }));

  return {
    format: 'fishing-for-ideas.map',
    version: 1,
    name: pick(rng, MAP_NAMES),
    seed,
    size,
    spawn: { x: 0, z: 0, heading: Math.round(rng() * 360) },
    wind: {
      // prevailing wind for the whole map (zones override locally)
      direction: Math.round(rng() * 360),
      strength: Math.round((7 + rng() * 6) * 10) / 10,
    },
    islands,
    zones,
    hotspots,
  };
}
