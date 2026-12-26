// umiRO Salem: house art for the wild houses (round 150, Salem's answer of Dec 24: "create house art for all ... in a way that
// matches game and fits"). Each wild house on a field or dungeon map is a door, a sign and a room copied from an official house
// (house-maps.mjs). This makes its outside match too: when the browser asks for the field's map file (data/<map>.rsw), the client
// server finds, in the room's own town, the building that the town's door into that room stands in, and adds that same building
// (same model file, turn and size) to the field's map, standing behind the wild house's door exactly as the town's building stands
// behind its door, at the field's ground height. Only Gravity's own buildings are used, from the game data on the VPS; nothing is
// drawn or copied into this repository. Pure functions here; umiro-client.mjs fetches the files and serves the result. If anything
// can't be read, the field's own map file is served unchanged (the house is then a door and a sign, as before).
//
// The map file (RSW) keeps its objects (models, lights, sounds, effects) in one list after its header; a model record is added at
// the end of that list, in the file's own version, and the count is raised. The positions in a map file are in world units, five
// to a ground cell, from the middle of the map; heights in the ground file (GAT) are in the same units (roBrowser's Loaders/World.js
// and Loaders/Altitude.js), so a building keeps its height above the ground when it moves from the town to the field.

const NAME = 40, FILE = 80;

function readString(buf, at, len) {
  const end = buf.indexOf(0, at);
  return buf.toString('latin1', at, end >= 0 && end < at + len ? end : at + len);
}

/** Reads an RSW map file's header and object list: version, where the count is, each model, and where the list ends. */
export function parseRsw(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 64 || buf.toString('latin1', 0, 4) !== 'GRSW') return null;
  const major = buf[4], minor = buf[5];
  const v = major + minor / 10;
  let at = 6, build = 0;
  if (v >= 2.5) { build = buf.readInt32LE(at); at += 4; }
  if (v >= 2.2) at += 1;
  at += 40 * 3; // ini, gnd, gat
  if (v >= 1.4) at += 40; // src
  if (v < 2.6) {
    if (v >= 1.3) at += 4;
    if (v >= 1.8) at += 16;
    if (v >= 1.9) at += 4;
  }
  if (v >= 1.5) { at += 8 + 24; if (v >= 1.7) at += 4; }
  if (v >= 1.6) at += 16;
  if (v >= 2.7 && build >= 221) { const n = buf.readInt32LE(at); at += 4 + 4 * n; }
  const countAt = at;
  const count = buf.readInt32LE(at); at += 4;
  if (count < 0 || count > 200000) return null;
  const models = [];
  const modelLen = (v >= 1.3 ? NAME + 12 : 0) + (v >= 2.6 && build >= 186 ? 1 : 0) + (v >= 2.7 ? 4 : 0) + FILE * 2 + 36;
  for (let i = 0; i < count; i++) {
    if (at + 4 > buf.length) return null;
    const type = buf.readInt32LE(at); at += 4;
    if (type === 1) {
      if (at + modelLen > buf.length) return null;
      let p = at + (v >= 1.3 ? NAME + 12 : 0) + (v >= 2.6 && build >= 186 ? 1 : 0) + (v >= 2.7 ? 4 : 0);
      const filename = readString(buf, p, FILE); p += FILE * 2;
      const f = (k) => buf.readFloatLE(p + k * 4);
      models.push({ filename, position: [f(0), f(1), f(2)], rotation: [f(3), f(4), f(5)], scale: [f(6), f(7), f(8)] });
      at += modelLen;
    } else if (type === 2) at += 80 + 12 + 12 + 4;
    else if (type === 3) at += 160 + 12 + 4 + 8 + 4 + (v >= 2.0 ? 4 : 0);
    else if (type === 4) at += 80 + 12 + 4 + 4 + 16;
    else return null; // a kind this reader doesn't know: leave the map alone
  }
  if (at > buf.length) return null;
  return { version: v, major, minor, build, countAt, count, models, listEnd: at };
}

/** One model record (type 1 included) in the map file's own version. Position, turn and size are the file's raw values. */
export function modelRecord(rsw, { name, filename, position, rotation, scale }) {
  const v = rsw.version;
  const parts = [Buffer.alloc(4)];
  parts[0].writeInt32LE(1);
  const fixed = (text, len) => { const b = Buffer.alloc(len); b.write(String(text).slice(0, len - 1), 'latin1'); return b; };
  if (v >= 1.3) {
    const head = Buffer.alloc(12);
    head.writeInt32LE(0, 0); head.writeFloatLE(1, 4); head.writeInt32LE(0, 8); // still, speed 1, block type 0
    parts.push(fixed(name, NAME), head);
  }
  if (v >= 2.6 && rsw.build >= 186) parts.push(Buffer.alloc(1));
  if (v >= 2.7) { const c = Buffer.alloc(4); c.writeInt32LE(-1); parts.push(c); } // white
  parts.push(fixed(filename, FILE), fixed('', FILE));
  const nums = Buffer.alloc(36);
  [...position, ...rotation, ...scale].forEach((n, i) => nums.writeFloatLE(n, i * 4));
  parts.push(nums);
  return Buffer.concat(parts);
}

/** The map file with these model records added to its object list. */
export function addModels(buf, rsw, records) {
  if (!records.length) return buf;
  const out = Buffer.concat([buf.subarray(0, rsw.listEnd), ...records, buf.subarray(rsw.listEnd)]);
  out.writeInt32LE(rsw.count + records.length, rsw.countAt);
  return out;
}

/** A GAT ground file: width, height and the ground height (raw units) in the middle of a cell. */
export function parseGat(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 14 || buf.toString('latin1', 0, 4) !== 'GRAT') return null;
  const width = buf.readUInt32LE(6), height = buf.readUInt32LE(10);
  if (buf.length < 14 + width * height * 20) return null;
  return {
    width, height,
    ground(x, y) {
      const cx = Math.min(Math.max(Math.round(x), 0), width - 1), cy = Math.min(Math.max(Math.round(y), 0), height - 1);
      const at = 14 + (cx + cy * width) * 20;
      return (buf.readFloatLE(at) + buf.readFloatLE(at + 4) + buf.readFloatLE(at + 8) + buf.readFloatLE(at + 12)) / 4;
    },
  };
}

/** A cell (x, y) in raw map-file units (x and z), from the map's middle. */
export const cellToRaw = (gat, x, y) => [(x + 0.5 - gat.width / 2) * 5, (y + 0.5 - gat.height / 2) * 5];

/**
 * The town building a door stands in: of the models within `range` cells of the door, the biggest by its model file's size (a
 * house's model file is much bigger than a lamp's or a tree's), given sizeOf(filename) -> bytes or 0. Returns where it stands
 * from the door (raw units), how high above the door's ground, and its file, turn and size; null when none is near.
 */
export function buildingAtDoor(rsw, gat, door, sizeOf, range = 14) {
  const [dx, dz] = cellToRaw(gat, door[0], door[1]);
  const ground = gat.ground(door[0], door[1]);
  const near = [];
  for (const m of rsw.models) {
    const ox = m.position[0] - dx, oz = m.position[2] - dz;
    const cells = Math.hypot(ox, oz) / 5;
    if (cells > range) continue;
    const size = sizeOf(m.filename) || 0;
    if (size < 20000) continue; // small things: lamps, barrels, plants
    near.push({ size, cells, filename: m.filename, offset: [ox, m.position[1] - ground, oz], rotation: m.rotation, scale: m.scale });
  }
  if (!near.length) return null;
  // The door's own building: the nearest of the big ones (at least 40% of the biggest nearby), so a bigger house two doors
  // down isn't taken instead.
  const big = Math.max(...near.map((n) => n.size));
  return near.filter((n) => n.size >= big * 0.4).sort((a, b) => a.cells - b.cells)[0];
}

/** A steady pick from a list for a house id ("W123"), so a house keeps its building from one visit to the next. */
export function pickFor(id, list) {
  let h = 0;
  for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return list.length ? list[h % list.length] : null;
}

/**
 * The field's map file with a building behind each wild house's door. houses: [[id, door x, door y, room], ...];
 * buildingFor(room, id) -> a buildingAtDoor() answer or null. Returns { buf, placed }.
 */
export function withHouseArt(fieldRswBuf, fieldGatBuf, houses, buildingFor) {
  const rsw = parseRsw(fieldRswBuf), gat = parseGat(fieldGatBuf);
  if (!rsw || !gat) return { buf: fieldRswBuf, placed: 0 };
  const records = [];
  for (const [id, x, y, room] of houses) {
    const b = buildingFor(room, id);
    if (!b) continue;
    const [rx, rz] = cellToRaw(gat, x, y);
    records.push(modelRecord(rsw, {
      name: `umiro_house_${id}`,
      filename: b.filename,
      position: [rx + b.offset[0], gat.ground(x, y) + b.offset[1], rz + b.offset[2]],
      rotation: b.rotation,
      scale: b.scale,
    }));
  }
  return { buf: addModels(fieldRswBuf, rsw, records), placed: records.length };
}
