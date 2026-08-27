#!/usr/bin/env node
// Generate a map file. Usage:
//   npm run generate-map -- --seed 12345 --out public/maps/default.json
//   npm run generate-map -- --islands 8 --zones 6
import { writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { generateMap } from '../src/world/mapGenerator.js';

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const opts = {};
if (arg('seed')) opts.seed = parseInt(arg('seed'), 10);
if (arg('size')) opts.size = parseInt(arg('size'), 10);
if (arg('islands')) opts.islandCount = parseInt(arg('islands'), 10);
if (arg('zones')) opts.zoneCount = parseInt(arg('zones'), 10);

const out = resolve(process.cwd(), arg('out', 'public/maps/default.json'));
const map = generateMap(opts);

await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(map, null, 2) + '\n');

console.log(`Generated "${map.name}" (seed ${map.seed})`);
console.log(`  ${map.islands.length} islands, ${map.zones.length} zones, ${map.hotspots.length} hotspots`);
console.log(`  -> ${out}`);
