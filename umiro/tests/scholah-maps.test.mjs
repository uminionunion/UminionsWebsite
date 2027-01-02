// ScholahRO's own map layouts (client/scholah-maps.mjs = rathena/scholah-maps.mjs, plan from tools/gen-scholah-map-plan.py):
// new shapes, every spot the scripts use open and joined up, and the game server and the browser drawing the very same cells.
//   cd umiro && node --test tests/scholah-maps.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { layout, cells, cacheEntry, mapCache, gatFile, gndFile, rswFile, minimapFile, groundTextureFile, mapRequest, scholahMapFile } from '../client/scholah-maps.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url));
const plan = JSON.parse(read('../client/scholah-map-plan.json').toString());

test('the game server and the browser use the same drawing code and the same plan', () => {
  assert.ok(read('../client/scholah-maps.mjs').equals(read('../rathena/scholah-maps.mjs')), 'rathena/scholah-maps.mjs is the same file');
  assert.ok(read('../client/scholah-map-plan.json').equals(read('../rathena/worlds/scholah/map-plan.json')), 'the same plan');
  assert.ok(Object.keys(plan).length > 1500, 'every map ScholahRO can load');
  for (const m of ['prontera', 'prt_fild08', 'pay_dun00', 'prtg_cas01', 'new_1-1', 'umi_town', 'iz_int']) assert.ok(plan[m], `${m} is in the plan`);
});

test('every map: every spot the scripts use is open, and every spot can be walked to from every other', () => {
  let maps = 0;
  for (const [name, p] of Object.entries(plan)) {
    const m = layout(name, p), c = cells(m), { xs, ys } = m, spots = p[3];
    assert.equal(c.length, xs * ys);
    if (!spots.length) continue;
    const seen = new Uint8Array(xs * ys), stack = [spots[0][1] * xs + spots[0][0]];
    assert.equal(c[stack[0]], 0, `${name}: ${spots[0]} is open`);
    seen[stack[0]] = 1;
    while (stack.length) {
      const i = stack.pop(), x = i % xs, y = (i - x) / xs;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= xs || ny >= ys) continue;
        const j = ny * xs + nx;
        if (!c[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
    const lost = spots.filter(([x, y]) => !seen[y * xs + x]);
    assert.deepEqual(lost, [], `${name}: every spot reached`);
    maps++;
  }
  assert.ok(maps > 1000);
});

test('a layout is the same every time, new for each map, and not the old one (walls and open ground both)', () => {
  const a = layout('prontera', plan.prontera), b = layout('prontera', plan.prontera);
  assert.deepEqual(a.open, b.open);
  const share = a.open.reduce((n, v) => n + v, 0) / a.open.length;
  assert.ok(share > 0.3 && share < 0.95, 'a town with streets and buildings');
  const dungeon = layout('pay_dun00', plan.pay_dun00), dshare = dungeon.open.reduce((n, v) => n + v, 0) / dungeon.open.length;
  assert.ok(dshare < 0.5, 'a dungeon is mostly rock with rooms');
  assert.notDeepEqual(layout('prt_fild01', plan.prt_fild01).open, layout('prt_fild02', plan.prt_fild02).open);
});

test('the game server\'s map cache: rAthena\'s format, the layout\'s cells', () => {
  const m = layout('iz_int', plan.iz_int), e = cacheEntry(m);
  assert.equal(e.toString('latin1', 0, 6), 'iz_int');
  assert.equal(e.readInt16LE(12), m.xs); assert.equal(e.readInt16LE(14), m.ys);
  assert.equal(e.readInt32LE(16), e.length - 20);
  assert.deepEqual(new Uint8Array(inflateSync(e.subarray(20))), cells(m));
  const cache = mapCache({ iz_int: plan.iz_int, iz_int01: plan.iz_int01 });
  assert.equal(cache.readUInt32LE(0), cache.length); assert.equal(cache.readUInt16LE(4), 2);
});

test('the browser\'s map files: .gat, .gnd and .rsw as roBrowser reads them, the minimap and the ground pictures', () => {
  const m = layout('iz_int', plan.iz_int);
  const gat = gatFile(m);
  assert.equal(gat.toString('latin1', 0, 4), 'GRAT'); assert.equal(gat.readUInt32LE(6), m.xs); assert.equal(gat.length, 14 + m.xs * m.ys * 20);
  const c = cells(m);
  for (let i = 0; i < c.length; i += 97) assert.equal(gat.readInt32LE(14 + i * 20 + 16), c[i], 'the browser walks the same cells as the server');
  const gnd = gndFile(m);
  assert.equal(gnd.toString('latin1', 0, 4), 'GRGN'); assert.equal(gnd[4] + gnd[5] / 10, 1.7);
  assert.equal(gnd.readUInt32LE(6), m.w); assert.equal(gnd.readUInt32LE(10), m.h);
  assert.ok(gnd.toString('latin1').includes('scholah\\inside_floor_a.bmp'), 'ScholahRO\'s own ground pictures');
  assert.equal(gnd.length, 14 + 4 + 8 + 80 * 4 + 16 + 256 + 4 + 40 * 4 + m.w * m.h * 28);
  const rsw = rswFile(m);
  assert.equal(rsw.toString('latin1', 0, 4), 'GRSW'); assert.equal(rsw[4] + rsw[5] / 10, 1.9);
  assert.equal(rsw.toString('latin1', 46, 56).replace(/\0.*$/, ''), 'iz_int.gnd');
  assert.equal(rsw.readInt32LE(rsw.length - 4), 0, 'no models: the old buildings are gone');
  const mini = minimapFile(m);
  assert.equal(mini.readInt32LE(18), 512); assert.equal(mini.length, 54 + 512 * 512 * 3);
  const tex = groundTextureFile('inside_wall.bmp');
  assert.equal(tex.readInt32LE(18), 128);
  assert.equal(groundTextureFile('nothing.bmp'), null);
});

test('which requests are ScholahRO map files', () => {
  assert.deepEqual(mapRequest('data/prontera.gnd'), { type: 'gnd', name: 'prontera' });
  assert.deepEqual(mapRequest('data\\prontera.rsw'), { type: 'rsw', name: 'prontera' });
  assert.deepEqual(mapRequest('data/texture/유저인터페이스/map/prontera.bmp'), { type: 'minimap', name: 'prontera' });
  assert.deepEqual(mapRequest('data/texture/scholah/town_top.bmp'), { type: 'texture', name: 'town_top.bmp' });
  assert.equal(mapRequest('data/sprite/몬스터/poring.spr'), null);
  assert.equal(scholahMapFile('data/not_a_map.gat', plan), null);
  assert.ok(scholahMapFile('data/umi_town.gat', plan), 'umiRO\'s own maps are drawn too, under their own names');
});

test('wired in: the world image draws the cache, the ScholahRO world uses it, the client answers the files', () => {
  const docker = read('../rathena/Dockerfile').toString();
  assert.match(docker, /FROM \$\{NODE_IMAGE\} AS scholahmaps/);
  assert.match(docker, /COPY --from=scholahmaps \/maps\/scholah-map-cache\.dat \/umiro\/scholah-map-cache\.dat/);
  const entry = read('../rathena/entrypoint.sh').toString();
  assert.match(entry, /\$WORLD_DIR\/map-plan\.json.*\/umiro\/scholah-map-cache\.dat/);
  assert.match(entry, /cp \/umiro\/scholah-map-cache\.dat db\/import\/map_cache\.dat/);
  assert.match(read('../client/Dockerfile').toString(), /scholah-messages\.json scholah-maps\.mjs scholah-map-plan\.json/);
  const client = read('../client/umiro-client.mjs').toString();
  assert.match(client, /scholahMapFile\(paths\.named, scholahMapPlan\(\)\)/);
  for (const w of ['salem', 'loki', 'odin', 'aro']) assert.throws(() => read(`../rathena/worlds/${w}/map-plan.json`), `${w} keeps the official layouts`);
});
