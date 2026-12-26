// umiRO Salem: house art for the wild houses (umiro/client/house-art.mjs, round 150). Map files are made here byte by byte in the
// layout roBrowser's own reader uses (roBrowserLegacy src/Loaders/World.js and Loaders/Altitude.js at the pinned commit), for
// every RSW version the game data has, and read back with a reader written separately from house-art.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const art = await import(pathToFileURL(path.join(repo, 'umiro/client/house-art.mjs')).href);
const list = await import(pathToFileURL(path.join(repo, 'umiro/client/house-art-list.mjs')).href);

const str = (s, n) => { const b = Buffer.alloc(n); b.write(s, 'latin1'); return b; };
const i32 = (n) => { const b = Buffer.alloc(4); b.writeInt32LE(n); return b; };
const f32 = (...ns) => { const b = Buffer.alloc(4 * ns.length); ns.forEach((n, i) => b.writeFloatLE(n, i * 4)); return b; };

/** An RSW file in World.js's layout: header for the version, then models, a light, a sound and an effect, then a tail. */
function rsw(major, minor, build, models) {
  const v = major + minor / 10;
  const p = [Buffer.from('GRSW'), Buffer.from([major, minor])];
  if (v >= 2.5) p.push(i32(build));
  if (v >= 2.2) p.push(Buffer.from([0]));
  p.push(str('x.ini', 40), str('x.gnd', 40), str('x.gat', 40));
  if (v >= 1.4) p.push(str('x.src', 40));
  if (v < 2.6) { if (v >= 1.3) p.push(f32(0)); if (v >= 1.8) p.push(i32(0), f32(1, 2, 50)); if (v >= 1.9) p.push(i32(3)); }
  if (v >= 1.5) { p.push(i32(45), i32(45), f32(1, 1, 1), f32(0.3, 0.3, 0.3)); if (v >= 1.7) p.push(f32(1)); }
  if (v >= 1.6) p.push(i32(0), i32(0), i32(0), i32(0));
  if (v >= 2.7 && build >= 221) p.push(i32(2), i32(7), i32(8));
  const objs = [];
  for (const m of models) {
    objs.push(i32(1));
    if (v >= 1.3) objs.push(str('obj', 40), i32(0), f32(1), i32(0));
    if (v >= 2.6 && build >= 186) objs.push(Buffer.from([0]));
    if (v >= 2.7) objs.push(i32(-1));
    objs.push(str(m.file, 80), str('', 80), f32(...m.pos), f32(...m.rot), f32(...m.scale));
  }
  objs.push(i32(2), str('light', 80), f32(1, 2, 3), i32(1), i32(2), i32(3), f32(9)); // light
  objs.push(i32(3), str('snd', 80), str('a.wav', 80), f32(1, 2, 3), f32(1), i32(1), i32(1), f32(10)); if (v >= 2.0) objs.push(f32(4)); // sound
  objs.push(i32(4), str('fx', 80), f32(1, 2, 3), i32(47), f32(1), f32(0, 0, 0, 0)); // effect
  p.push(i32(models.length + 3), ...objs, Buffer.from('QUADTREE-TAIL'));
  return Buffer.concat(p);
}
/** A GAT ground file: every cell at `h` (raw units), except the cells in `hills` at their own height. */
function gat(w, h, ground = 0, hills = {}) {
  const b = Buffer.alloc(14 + w * h * 20);
  b.write('GRAT'); b[4] = 1; b[5] = 2; b.writeUInt32LE(w, 6); b.writeUInt32LE(h, 10);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = hills[`${x},${y}`] ?? ground, at = 14 + (x + y * w) * 20;
    for (let k = 0; k < 4; k++) b.writeFloatLE(v, at + k * 4);
  }
  return b;
}
/** Models read back the way World.js reads them (written separately from house-art.mjs). */
function worldModels(buf) {
  const v = buf[4] + buf[5] / 10; let at = 6, build = 0;
  if (v >= 2.5) { build = buf.readInt32LE(at); at += 4; }
  if (v >= 2.2) at++;
  at += v >= 1.4 ? 160 : 120;
  if (v < 2.6) at += (v >= 1.3 ? 4 : 0) + (v >= 1.8 ? 16 : 0) + (v >= 1.9 ? 4 : 0);
  if (v >= 1.5) at += 32 + (v >= 1.7 ? 4 : 0);
  if (v >= 1.6) at += 16;
  if (v >= 2.7 && build >= 221) at += 4 + 4 * buf.readInt32LE(at);
  const n = buf.readInt32LE(at); at += 4;
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = buf.readInt32LE(at); at += 4;
    if (t === 1) {
      const name = v >= 1.3 ? buf.toString('latin1', at, at + 40).replace(/\0.*$/s, '') : '';
      if (v >= 1.3) at += 52;
      if (v >= 2.6 && build >= 186) at += 1;
      if (v >= 2.7) at += 4;
      const file = buf.toString('latin1', at, at + 80).replace(/\0.*$/s, ''); at += 160;
      const f = [...Array(9)].map((_, k) => buf.readFloatLE(at + k * 4)); at += 36;
      out.push({ name, file, pos: f.slice(0, 3), rot: f.slice(3, 6), scale: f.slice(6, 9) });
    } else if (t === 2) at += 108;
    else if (t === 3) at += 188 + (v >= 2.0 ? 4 : 0);
    else if (t === 4) at += 116;
  }
  return { models: out, rest: buf.toString('latin1', at) };
}
const near = (a, b) => a.every((n, i) => Math.abs(n - b[i]) < 1e-3);

test('every RSW version: a building added after the map\'s own objects reads back in roBrowser\'s layout, the tail kept', () => {
  for (const [ma, mi, build] of [[1, 9, 0], [2, 1, 0], [2, 2, 0], [2, 5, 100], [2, 6, 161], [2, 6, 186], [2, 7, 200], [2, 7, 221]]) {
    const file = rsw(ma, mi, build, [{ file: 'tree.rsm', pos: [1, 2, 3], rot: [0, 0, 0], scale: [1, 1, 1] }]);
    const parsed = art.parseRsw(file);
    assert.ok(parsed, `version ${ma}.${mi} build ${build}`);
    assert.equal(parsed.count, 4);
    assert.equal(parsed.models[0].filename, 'tree.rsm');
    const out = art.addModels(file, parsed, [art.modelRecord(parsed, { name: 'umiro_house_W1', filename: 'house\\home01.rsm', position: [10, -2, 20], rotation: [0, 90, 0], scale: [1.5, 1.5, 1.5] })]);
    const back = worldModels(out);
    assert.equal(back.models.length, 2, `${ma}.${mi}`);
    assert.equal(back.models[1].file, 'house\\home01.rsm');
    assert.ok(near(back.models[1].pos, [10, -2, 20]) && near(back.models[1].rot, [0, 90, 0]) && near(back.models[1].scale, [1.5, 1.5, 1.5]));
    assert.equal(back.rest, 'QUADTREE-TAIL', 'the rest of the file (the quadtree) is untouched');
    assert.equal(art.parseRsw(out).count, 5);
  }
});

test('a town door\'s own building is found: the nearest big model, not a lamp beside the door or a bigger house far off', () => {
  const g = gat(100, 100, -3);
  const at = (x, y) => art.cellToRaw({ width: 100, height: 100 }, x, y);
  const [hx, hz] = at(52, 54), [lx, lz] = at(50, 49), [fx, fz] = at(61, 50), [ox, oz] = at(80, 80);
  const town = art.parseRsw(rsw(2, 2, 0, [
    { file: 'lamp.rsm', pos: [lx, -3, lz], rot: [0, 0, 0], scale: [1, 1, 1] },
    { file: 'house.rsm', pos: [hx, -5, hz], rot: [0, 45, 0], scale: [1, 1, 1] },
    { file: 'mansion.rsm', pos: [fx, -3, fz], rot: [0, 0, 0], scale: [1, 1, 1] },
    { file: 'castle.rsm', pos: [ox, -3, oz], rot: [0, 0, 0], scale: [1, 1, 1] },
  ]));
  const sizes = { 'lamp.rsm': 4000, 'house.rsm': 90000, 'mansion.rsm': 150000, 'castle.rsm': 900000 };
  const b = art.buildingAtDoor(town, art.parseGat(g), [50, 50], (f) => sizes[f]);
  assert.equal(b.filename, 'house.rsm');
  assert.ok(near(b.offset, [10, -2, 20]), JSON.stringify(b.offset)); // 2 cells east, 4 north, 2 units above the door's ground
  assert.ok(near(b.rotation, [0, 45, 0]));
  assert.equal(art.buildingAtDoor(town, art.parseGat(g), [10, 10], (f) => sizes[f]), null, 'no building near a door: none');
});

test('on the field the building stands behind the wild house\'s door as in town, at the field\'s ground height', () => {
  const field = rsw(2, 6, 186, [{ file: 'rock.rsm', pos: [0, 0, 0], rot: [0, 0, 0], scale: [1, 1, 1] }]);
  const g = gat(200, 160, -10, { '120,40': -25 });
  const building = { filename: 'house.rsm', offset: [10, -2, 20], rotation: [0, 45, 0], scale: [1, 1, 1] };
  const { buf, placed } = art.withHouseArt(field, g, [['W7', 120, 40, 'prt_in'], ['W8', 30, 30, 'nowhere']], (room) => (room === 'prt_in' ? building : null));
  assert.equal(placed, 1);
  const m = worldModels(buf).models[1];
  const [rx, rz] = art.cellToRaw({ width: 200, height: 160 }, 120, 40);
  assert.equal(m.name, 'umiro_house_W7');
  assert.ok(near(m.pos, [rx + 10, -25 - 2, rz + 20]), JSON.stringify(m.pos));
  // Anything unreadable: the map's own file, unchanged.
  assert.equal(art.withHouseArt(Buffer.from('not a map'), g, [['W7', 120, 40, 'prt_in']], () => building).placed, 0);
  assert.equal(art.withHouseArt(field, Buffer.from('nope'), [['W7', 120, 40, 'prt_in']], () => building).buf, field);
});

test('every wild house has a room with town doors, and a house keeps its building from visit to visit', () => {
  const houses = Object.values(list.WILD_HOUSES).flat();
  assert.equal(houses.length, 849);
  for (const [id, x, y, room] of houses) {
    assert.ok(list.ROOM_DOORS[room]?.length, `${id}: ${room} has town doors`);
    assert.ok(Number.isInteger(x) && Number.isInteger(y));
  }
  assert.deepEqual(art.pickFor('W123', list.ROOM_DOORS.prt_in), art.pickFor('W123', list.ROOM_DOORS.prt_in));
  assert.ok(list.ROOM_DOORS.prt_in.every(([town]) => town === 'prontera' || /^[a-z_]+$/.test(town)));
});
