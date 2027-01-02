// ScholahRO's own map layouts (ScholahROv1.0.00, milestone 6: maps). Salem (2027-01-01): "New layouts".
//
// Every map ScholahRO loads gets a new shape, drawn by this code from the map's name and its plan (scholah-map-plan.json, made by
// umiro/rathena/tools/gen-scholah-map-plan.py): the map's size, its kind (town, field or inside) and every spot the scripts use on
// it (NPCs, portals and where they land, spawn places, spots scripts send players to). Each spot gets an open place around it and
// every spot is joined to the others by paths, so every NPC, portal and quest still works; everything else about the map is new.
// Nothing of the official maps is read but their width and height.
//
// The same file is umiro/rathena/scholah-maps.mjs (a test checks they match), so the game server (its map cache, made when the
// world image is built: rathena/scholah-map-cache.mjs) and the browser (umiro-client.mjs answers the map files: .gat, .gnd,
// .rsw, the minimap and the ground pictures) always agree on every cell.
//
// Layout, in ground squares (one square = 2 x 2 walking cells, so walls and the ground the browser draws line up):
//   town    open streets on a grid with blocks of buildings between them, a border round the edge
//   field   open land with clumps of rock and thicket from smooth noise
//   inside  solid rock with rooms carved out and corridors between them
// Then an open circle round every spot, paths joining every spot, and every open pocket joined up (tiny ones filled in).
// Only integer hashing and plain arithmetic are used, so every computer draws the same map.
import { deflateSync } from 'node:zlib';

export const SCHOLAH_MAPS_VERSION = 1;

function seedOf(text) { let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function lattice(seed, x, y) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function noise(seed, x, y, cell) {
  const gx = Math.floor(x / cell), gy = Math.floor(y / cell), fx = (x - gx * cell) / cell, fy = (y - gy * cell) / cell;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = lattice(seed, gx, gy), b = lattice(seed, gx + 1, gy), c = lattice(seed, gx, gy + 1), d = lattice(seed, gx + 1, gy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

/** The new layout of one map: { name, xs, ys, w, h, kind, open } with open[gy * w + gx] = 1 for an open ground square. */
export function layout(name, plan) {
  const [xs, ys, kind, spots] = plan;
  const w = Math.max(1, xs >> 1), h = Math.max(1, ys >> 1), open = new Uint8Array(w * h);
  const seed = seedOf('scholah-map:' + name), rand = rng(seed);
  const edge = Math.max(2, Math.min(4, Math.floor(Math.min(w, h) / 12)));
  const inside = (x, y) => x >= edge && y >= edge && x < w - edge && y < h - edge;
  const carve = (x, y) => { if (x >= 1 && y >= 1 && x < w - 1 && y < h - 1) open[y * w + x] = 1; };
  const disc = (cx, cy, r) => { for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r + r) carve(x, y); };
  if (kind === 'town') {
    const step = 8 + Math.floor(rand() * 5), street = 2 + (seed & 1), ox = Math.floor(rand() * step), oy = Math.floor(rand() * step);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      const bx = (x + ox) % step, by = (y + oy) % step;
      const block = lattice(seed, Math.floor((x + ox) / step), Math.floor((y + oy) / step));
      const building = bx >= street + 1 && by >= street + 1 && bx < step - 1 && by < step - 1 && block < 0.72;
      open[y * w + x] = building ? 0 : 1;
    }
  } else if (kind === 'field') {
    const cell = 6 + (seed % 6);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      const n = noise(seed, x, y, cell) * 0.7 + noise(seed + 1, x, y, Math.max(2, cell >> 1)) * 0.3;
      open[y * w + x] = n < 0.6 ? 1 : 0;
    }
  } else {
    const rooms = Math.max(2, Math.floor((w * h) / 260));
    for (let i = 0; i < rooms; i++) {
      const rw = 3 + Math.floor(rand() * 7), rh = 3 + Math.floor(rand() * 7);
      const rx = edge + Math.floor(rand() * Math.max(1, w - 2 * edge - rw)), ry = edge + Math.floor(rand() * Math.max(1, h - 2 * edge - rh));
      for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) if (inside(x, y)) open[y * w + x] = 1;
    }
  }
  // An open place round every spot the scripts use.
  const centres = spots.map(([x, y, r]) => [Math.min(w - 2, Math.max(1, x >> 1)), Math.min(h - 2, Math.max(1, y >> 1)), Math.max(2, (r >> 1) + 2)]);
  for (const [x, y, r] of centres) disc(x, y, r);
  // Paths: every spot joined to the nearest spot already joined.
  const path = (x0, y0, x1, y1) => {
    let x = x0, y = y0, guard = 0;
    while ((x !== x1 || y !== y1) && guard++ < 4 * (w + h)) {
      const dx = Math.sign(x1 - x), dy = Math.sign(y1 - y);
      if (dx && (!dy || rand() < Math.abs(x1 - x) / (Math.abs(x1 - x) + Math.abs(y1 - y)))) x += dx; else y += dy;
      carve(x, y); carve(x + 1, y); carve(x, y + 1);
    }
  };
  for (let i = 1; i < centres.length; i++) {
    let best = 0, bestD = Infinity;
    for (let j = 0; j < i; j++) { const d = Math.abs(centres[i][0] - centres[j][0]) + Math.abs(centres[i][1] - centres[j][1]); if (d < bestD) { bestD = d; best = j; } }
    path(centres[i][0], centres[i][1], centres[best][0], centres[best][1]);
  }
  // Every open pocket joined to the rest; tiny ones filled in.
  const comp = new Int32Array(w * h).fill(-1), sizes = [];
  for (let i = 0; i < w * h; i++) {
    if (!open[i] || comp[i] >= 0) continue;
    const id = sizes.length, stack = [i]; comp[i] = id; let n = 0;
    while (stack.length) {
      const c = stack.pop(); n++;
      const cx = c % w, cy = (c - cx) / w;
      for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (open[j] && comp[j] < 0) { comp[j] = id; stack.push(j); }
      }
    }
    sizes.push(n);
  }
  if (sizes.length > 1) {
    let main = centres.length ? comp[centres[0][1] * w + centres[0][0]] : sizes.indexOf(Math.max(...sizes));
    const joined = new Uint8Array(sizes.length); joined[main] = 1;
    const spotComps = new Set(centres.map(([x, y]) => comp[y * w + x]));
    const members = sizes.map(() => []);
    for (let i = 0; i < w * h; i++) if (comp[i] >= 0) members[comp[i]].push(i);
    const order = sizes.map((s, id) => id).filter((id) => id !== main).sort((a, b) => sizes[b] - sizes[a] || a - b);
    for (const id of order) {
      if (sizes[id] < 12 && !spotComps.has(id)) { for (const c of members[id]) open[c] = 0; continue; }
      const from = members[id][members[id].length >> 1], fx = from % w, fy = (from - fx) / w;
      let best = -1, bestD = Infinity;
      for (let k = 0; k < sizes.length; k++) {
        if (!joined[k]) continue;
        const list = members[k], stride = Math.max(1, Math.floor(list.length / 400));
        for (let t = 0; t < list.length; t += stride) { const c = list[t], cx = c % w, cy = (c - cx) / w, d = Math.abs(cx - fx) + Math.abs(cy - fy); if (d < bestD) { bestD = d; best = c; } }
      }
      if (best >= 0) path(fx, fy, best % w, (best - (best % w)) / w);
      joined[id] = 1;
    }
  }
  return { name, xs, ys, w, h, kind, open };
}

/** The walking cells (gat types: 0 walkable, 1 not), xs * ys, row 0 at the bottom, as the game server and .gat keep them. */
export function cells(map) {
  const { xs, ys, w, h, open } = map, out = new Uint8Array(xs * ys).fill(1);
  for (let y = 0; y < ys; y++) for (let x = 0; x < xs; x++) {
    const gx = x >> 1, gy = y >> 1;
    if (gx < w && gy < h && open[gy * w + gx]) out[y * xs + x] = 0;
  }
  return out;
}

/** One entry of rAthena's map cache (db/import/map_cache.dat): 12-byte name, width, height, length, then the zlib cells. */
export function cacheEntry(map) {
  const data = deflateSync(Buffer.from(cells(map)));
  const head = Buffer.alloc(20);
  head.write(map.name.slice(0, 11), 0, 'latin1');
  head.writeInt16LE(map.xs, 12); head.writeInt16LE(map.ys, 14); head.writeInt32LE(data.length, 16);
  return Buffer.concat([head, data]);
}

/** A whole rAthena map cache for every map in the plan. */
export function mapCache(plan) {
  const names = Object.keys(plan).sort();
  const entries = names.map((n) => cacheEntry(layout(n, plan[n])));
  const head = Buffer.alloc(8);
  const body = Buffer.concat(entries);
  head.writeUInt32LE(8 + body.length, 0); head.writeUInt16LE(entries.length, 4);
  return Buffer.concat([head, body]);
}

const WALL = -10;      // how high a closed square stands (up is negative); low, so a wall never hides a player standing behind it

/** The map's walking file (.gat, version 1.2). */
export function gatFile(map) {
  const c = cells(map), out = Buffer.alloc(14 + c.length * 20);
  out.write('GRAT', 0, 'latin1'); out[4] = 1; out[5] = 2; out.writeUInt32LE(map.xs, 6); out.writeUInt32LE(map.ys, 10);
  for (let i = 0; i < c.length; i++) {
    const o = 14 + i * 20, hgt = c[i] ? WALL : 0;
    for (let k = 0; k < 4; k++) out.writeFloatLE(hgt, o + k * 4);
    out.writeInt32LE(c[i], o + 16);
  }
  return out;
}

/** The ground pictures a map kind uses, as the ground file names them (inside data/texture/). */
export function groundTextures(kind) {
  return [`scholah\\${kind}_floor_a.bmp`, `scholah\\${kind}_floor_b.bmp`, `scholah\\${kind}_wall.bmp`, `scholah\\${kind}_top.bmp`];
}

/** The map's ground file (.gnd, version 1.7): flat open squares, closed squares raised into walls, ScholahRO's ground pictures. */
export function gndFile(map) {
  const { w, h, open, kind } = map, tex = groundTextures(kind), seed = seedOf('scholah-ground:' + map.name);
  const parts = [];
  const head = Buffer.alloc(14); head.write('GRGN', 0, 'latin1'); head[4] = 1; head[5] = 7; head.writeUInt32LE(w, 6); head.writeUInt32LE(h, 10);
  const zoom = Buffer.alloc(4); zoom.writeFloatLE(10, 0);
  const texHead = Buffer.alloc(8); texHead.writeUInt32LE(tex.length, 0); texHead.writeUInt32LE(80, 4);
  const names = Buffer.alloc(80 * tex.length); tex.forEach((t, i) => names.write(t, i * 80, 'latin1'));
  const light = Buffer.alloc(16 + 256); light.writeInt32LE(1, 0); light.writeInt32LE(8, 4); light.writeInt32LE(8, 8); light.writeInt32LE(1, 12);
  light.fill(255, 16, 16 + 64);                       // full brightness, no colour
  const tiles = Buffer.alloc(4 + 40 * tex.length); tiles.writeUInt32LE(tex.length, 0);
  tex.forEach((t, i) => {
    const o = 4 + i * 40;
    [0, 1, 0, 1].forEach((u, k) => tiles.writeFloatLE(u, o + k * 4));
    [0, 0, 1, 1].forEach((v, k) => tiles.writeFloatLE(v, o + 16 + k * 4));
    tiles.writeUInt16LE(i, o + 32); tiles.writeUInt16LE(0, o + 34); tiles.fill(255, o + 36, o + 40);
  });
  const surf = Buffer.alloc(w * h * 28);
  const high = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? true : !open[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 28, up = high(x, y), hgt = up ? WALL : 0;
    for (let k = 0; k < 4; k++) surf.writeFloatLE(hgt, o + k * 4);
    surf.writeInt32LE(up ? 3 : (lattice(seed, x, y) < 0.5 ? 0 : 1), o + 16);
    surf.writeInt32LE(x < w && y + 1 < h && high(x, y + 1) !== up ? 2 : -1, o + 20);   // the face towards the next row
    surf.writeInt32LE(x + 1 < w && high(x + 1, y) !== up ? 2 : -1, o + 24);            // the face towards the next square
  }
  parts.push(head, zoom, texHead, names, light, tiles, surf);
  return Buffer.concat(parts);
}

/** The map's world file (.rsw, version 1.9): its ground and walking files, light, water below everything, no objects. */
export function rswFile(map) {
  const out = Buffer.alloc(6 + 160 + 24 + 36 + 16 + 4);
  out.write('GRSW', 0, 'latin1'); out[4] = 1; out[5] = 9;
  out.write(`${map.name}.gnd`, 6 + 40, 'latin1'); out.write(`${map.name}.gat`, 6 + 80, 'latin1');
  let o = 166;
  out.writeFloatLE(500, o); out.writeInt32LE(0, o + 4); out.writeFloatLE(1, o + 8); out.writeFloatLE(2, o + 12); out.writeFloatLE(50, o + 16); out.writeInt32LE(3, o + 20); o += 24;
  out.writeInt32LE(45, o); out.writeInt32LE(50, o + 4);
  [1, 1, 1, 0.45, 0.45, 0.5, 1].forEach((v, k) => out.writeFloatLE(v, o + 8 + k * 4)); o += 36;
  [-500, 500, -500, 500].forEach((v, k) => out.writeInt32LE(v, o + k * 4)); o += 16;
  out.writeInt32LE(0, o);
  return out;
}

const KIND_COLOURS = { town: [[196, 178, 150], [120, 98, 150]], field: [[150, 120, 190], [80, 70, 110]], inside: [[140, 150, 170], [40, 44, 60]] };

/** The map's minimap (data/texture/유저인터페이스/map/<name>.bmp): 512 x 512, open ground light, walls dark. */
export function minimapFile(map) {
  const S = 512, row = S * 3, out = Buffer.alloc(54 + row * S);
  out.write('BM', 0, 'latin1'); out.writeUInt32LE(out.length, 2); out.writeUInt32LE(54, 10); out.writeUInt32LE(40, 14);
  out.writeInt32LE(S, 18); out.writeInt32LE(S, 22); out.writeUInt16LE(1, 26); out.writeUInt16LE(24, 28); out.writeUInt32LE(row * S, 34);
  const [floor, wall] = KIND_COLOURS[map.kind] || KIND_COLOURS.field;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const gx = Math.floor((x * map.w) / S), gy = Math.floor((y * map.h) / S);
    const c = map.open[gy * map.w + gx] ? floor : wall;
    const o = 54 + y * row + x * 3; out[o] = c[2]; out[o + 1] = c[1]; out[o + 2] = c[0];
  }
  return out;
}

const TEX = { floor_a: 0.55, floor_b: 0.45, wall: 0.25, top: 0.35 };

/** One of ScholahRO's ground pictures (data/texture/scholah/<kind>_<part>.bmp), 128 x 128, drawn from smooth noise. */
export function groundTextureFile(file) {
  const m = /^(town|field|inside)_(floor_a|floor_b|wall|top)\.bmp$/i.exec(file);
  if (!m) return null;
  const [kind, part] = [m[1].toLowerCase(), m[2].toLowerCase()];
  const [floor, wall] = KIND_COLOURS[kind];
  const base = part.startsWith('floor') ? floor : wall, seed = seedOf('scholah-texture:' + file.toLowerCase());
  const S = 128, row = S * 3, out = Buffer.alloc(54 + row * S);
  out.write('BM', 0, 'latin1'); out.writeUInt32LE(out.length, 2); out.writeUInt32LE(54, 10); out.writeUInt32LE(40, 14);
  out.writeInt32LE(S, 18); out.writeInt32LE(S, 22); out.writeUInt16LE(1, 26); out.writeUInt16LE(24, 28); out.writeUInt32LE(row * S, 34);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // Noise that wraps round the picture's edges, so squares join without seams.
    const n = (noise(seed, x, y, 16) + noise(seed + 1, (x + 64) % S, (y + 64) % S, 16)) / 2;
    let t = TEX[part] + (n - 0.5) * 0.5;
    if (part === 'wall' && (y % 32 < 2 || (x + (Math.floor(y / 32) % 2) * 16) % 32 < 2)) t -= 0.18;   // courses of stone
    const c = base.map((v) => Math.max(0, Math.min(255, Math.round(v * (0.55 + t)))));
    const o = 54 + y * row + x * 3; out[o] = c[2]; out[o + 1] = c[1]; out[o + 2] = c[0];
  }
  return out;
}

/** Which ScholahRO map file a game path asks for: { type, name } or null. */
export function mapRequest(path) {
  if (!path) return null;
  const p = path.replace(/\\/g, '/');
  let m = /^data\/([^/]+)\.(rsw|gnd|gat)$/i.exec(p);
  if (m) return { type: m[2].toLowerCase(), name: m[1].toLowerCase() };
  m = /^data\/texture\/유저인터페이스\/map\/([^/]+)\.bmp$/i.exec(p);
  if (m) return { type: 'minimap', name: m[1].toLowerCase() };
  m = /^data\/texture\/scholah\/([^/]+\.bmp)$/i.exec(p);
  if (m) return { type: 'texture', name: m[1].toLowerCase() };
  return null;
}

const made = new Map();
/** The ScholahRO file a game path asks for (a map in the plan, its minimap, or a ground picture), or null. */
export function scholahMapFile(path, plan) {
  const want = mapRequest(path);
  if (!want) return null;
  if (want.type === 'texture') return groundTextureFile(want.name);
  if (!plan || !plan[want.name]) return null;
  const key = `${want.type}:${want.name}`;
  if (made.has(key)) return made.get(key);
  const map = layout(want.name, plan[want.name]);
  const body = want.type === 'rsw' ? rswFile(map) : want.type === 'gnd' ? gndFile(map) : want.type === 'gat' ? gatFile(map) : minimapFile(map);
  if (made.size > 64) made.delete(made.keys().next().value);
  made.set(key, body);
  return body;
}
