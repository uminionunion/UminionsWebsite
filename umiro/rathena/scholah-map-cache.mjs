// umiRO ScholahRO: writes rAthena's map cache for ScholahRO's own map layouts (run when the world image is built, Dockerfile).
//   node scholah-map-cache.mjs <map-plan.json> <out map_cache.dat>
import { readFileSync, writeFileSync } from 'node:fs';
import { mapCache } from './scholah-maps.mjs';

const [planPath, outPath] = process.argv.slice(2);
if (!planPath || !outPath) { console.error('usage: node scholah-map-cache.mjs <map-plan.json> <out map_cache.dat>'); process.exit(2); }
const plan = JSON.parse(readFileSync(planPath, 'utf8'));
const cache = mapCache(plan);
writeFileSync(outPath, cache);
console.log(`ScholahRO map cache: ${Object.keys(plan).length} maps, ${cache.length} bytes`);
