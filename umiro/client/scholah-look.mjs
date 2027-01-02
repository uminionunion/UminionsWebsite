// ScholahRO's own look (Salem, 2026-12-31, ScholahROv1.0.00: "All tiles must be changed to a diff color pallete; all sprites
// modified ... everything now must look different and change and still work exactly as is").
//
// The game page opens ScholahRO with its game files asked for under /umiro/play/scholah-look/ (play/umiro.html), so they never share
// the browser's cache with the other servers. umiro-client.mjs strips that prefix and sends each picture through recolour() below:
// map tiles, textures, 3D model skins, effects, monsters, NPCs, items, headgear, the windows and the minimaps all come out in
// ScholahRO's colours. The game data on the VPS is only read, never changed, and nothing of it is copied into git.
//
// Kept as they are, because a player picks them and they mean something in play (README "ScholahRO"): the bodies and heads of
// players (their race's colours and their Team's dye), the hair and clothes palettes (data/palette), and umiRO's own made palettes
// (skin, faces, Onyx hair), which umiro-client.mjs answers before this. Magenta (the game's "see-through" colour) and the sprites'
// colour 0 stay as they are, so nothing gains a box around it.
//
// The colour rule (scholahColour): turn every hue 150 degrees round the colour wheel (grass goes violet, sky goes amber, red goes
// teal), keep how light it is, and give the greys and browns a light ScholahRO blue-green tint so they change too.

export const SCHOLAH_LOOK_PREFIX = '/scholah-look/';
export const SCHOLAH_HUE_TURN = 150;          // degrees round the colour wheel
export const SCHOLAH_TINT_HUE = 185;          // the blue-green that greys take
export const SCHOLAH_TINT = 0.14;             // how much of it (saturation given to greys)
export const SCHOLAH_LOOK_VERSION = 3;        // part of the address, so a new rule never meets an old picture in a cache

const RECOLOURED = /\.(spr|pal|bmp|tga)$/i;

/** "/scholah-look/data/texture/x.bmp" -> "/data/texture/x.bmp" (null for any other address). */
export function scholahLookRequest(url) {
  if (typeof url !== 'string') return null;
  const want = `${SCHOLAH_LOOK_PREFIX}v${SCHOLAH_LOOK_VERSION}/`;
  if (url.startsWith(want)) return '/' + url.slice(want.length);
  if (url.startsWith(SCHOLAH_LOOK_PREFIX)) return '/' + url.slice(SCHOLAH_LOOK_PREFIX.length).replace(/^v\d+\//, '');
  return null;
}

/** The game path a request names, with the client's Korean folder names readable ("data/sprite/인간족/..."). */
export function gamePath(url) {
  let p;
  try { p = decodeURIComponent(new URL(url, 'http://x').pathname); } catch { return null; }
  // roBrowser writes the game's Korean names as their raw CP949 bytes, one per letter (FileManager.getHTTP).
  const bytes = Buffer.from(p, 'latin1');
  let named = p;
  if ([...p].every((c) => c.charCodeAt(0) < 256) && /[\x80-\xff]/.test(p)) {
    try { named = new TextDecoder('euc-kr').decode(bytes); } catch { named = p; }
  }
  return named.replace(/^\/+/, '').replace(/\\/g, '/');
}

/** Both spellings of a request's game path: raw (the CP949 bytes as the game data reader looks them up) and named (readable). */
export function lookPaths(url) {
  let raw;
  try { raw = decodeURIComponent(new URL(url, 'http://x').pathname).replace(/^\/+/, '').replace(/\\/g, '/'); } catch { return null; }
  return { raw, named: gamePath(url) };
}

/** Whether ScholahRO recolours this game file. */
export function scholahRecolours(path) {
  if (!path || !RECOLOURED.test(path)) return false;
  const p = path.toLowerCase();
  if (p.startsWith('data/palette/')) return false;                  // hair and clothes palettes: Teams and the creation screen's choices
  if (p.includes('/인간족/') || p.includes('/도람족/')) return false;  // players' bodies and heads (race colours, Team dyes)
  return true;
}

// ---------------------------------------------------------------- the colour rule
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}
function hueToRgb(p, q, t) {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}
function hslToRgb(h, s, l) {
  if (s === 0) { const v = Math.round(l * 255); return [v, v, v]; }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hh = (((h % 360) + 360) % 360) / 360;
  return [hueToRgb(p, q, hh + 1 / 3), hueToRgb(p, q, hh), hueToRgb(p, q, hh - 1 / 3)].map((v) => Math.round(v * 255));
}
/** The game's see-through colour (roBrowser treats near-magenta as clear too). */
export function isMagenta(r, g, b) { return r > 250 && g < 5 && b > 250; }

const memo = new Map();
/** ScholahRO's colour for one colour [r, g, b]. */
export function scholahColour(r, g, b) {
  if (isMagenta(r, g, b)) return [r, g, b];
  const k = (r << 16) | (g << 8) | b;
  let out = memo.get(k);
  if (out) return out;
  let [h, s, l] = rgbToHsl(r, g, b);
  if (s < SCHOLAH_TINT) { h = SCHOLAH_TINT_HUE; s = SCHOLAH_TINT; } else h += SCHOLAH_HUE_TURN;
  out = hslToRgb(h, s, l);
  if (memo.size < 1 << 20) memo.set(k, out);
  return out;
}

// ---------------------------------------------------------------- file formats
/** A 256-colour palette (.pal, the end of a .spr): 4 bytes a colour, red green blue then a spare byte. Colour 0 stays (see-through). */
function recolourPalette(buf, at, count, order = 'rgb', skipFirst = true) {
  for (let i = skipFirst ? 1 : 0; i < count; i++) {
    const o = at + i * 4;
    if (o + 3 > buf.length) break;
    const [ri, gi, bi] = order === 'rgb' ? [o, o + 1, o + 2] : [o + 2, o + 1, o];
    const [r, g, b] = scholahColour(buf[ri], buf[gi], buf[bi]);
    buf[ri] = r; buf[gi] = g; buf[bi] = b;
  }
}

/** Sprite (.spr): the palette at the end, and the full-colour frames (stored alpha, blue, green, red). */
function recolourSpr(buf) {
  if (buf.length < 8 || buf[0] !== 0x53 || buf[1] !== 0x50) return null; // "SP"
  const version = buf[3] + buf[2] / 10;
  const indexed = buf.readUInt16LE(4);
  const rgba = version >= 2 ? buf.readUInt16LE(6) : 0;
  let at = version >= 2 ? 8 : 6;
  for (let i = 0; i < indexed; i++) {
    if (at + 4 > buf.length) return null;
    const w = buf.readUInt16LE(at), h = buf.readUInt16LE(at + 2);
    at += 4;
    if (version >= 2.1) { if (at + 2 > buf.length) return null; at += 2 + buf.readUInt16LE(at); } else at += w * h;
  }
  for (let i = 0; i < rgba; i++) {
    if (at + 4 > buf.length) return null;
    const w = buf.readUInt16LE(at), h = buf.readUInt16LE(at + 2);
    at += 4;
    const end = at + w * h * 4;
    if (end > buf.length) return null;
    for (let o = at; o < end; o += 4) {
      if (buf[o] === 0) continue; // fully see-through
      const [r, g, b] = scholahColour(buf[o + 3], buf[o + 2], buf[o + 1]);
      buf[o + 3] = r; buf[o + 2] = g; buf[o + 1] = b;
    }
    at = end;
  }
  if (version >= 1.1 && buf.length - 1024 >= at) recolourPalette(buf, buf.length - 1024, 256);
  return buf;
}

/** Windows picture (.bmp): its colour table (8-bit and less) or its pixels (24-bit and 32-bit, uncompressed). */
function recolourBmp(buf) {
  if (buf.length < 54 || buf[0] !== 0x42 || buf[1] !== 0x4d) return null; // "BM"
  const pixels = buf.readUInt32LE(10), dib = buf.readUInt32LE(14);
  const width = Math.abs(buf.readInt32LE(18)), height = Math.abs(buf.readInt32LE(22));
  const bpp = buf.readUInt16LE(28), compression = dib >= 40 ? buf.readUInt32LE(30) : 0;
  if (bpp <= 8) {
    const used = dib >= 40 ? buf.readUInt32LE(46) : 0;
    recolourPalette(buf, 14 + dib, used || 1 << bpp, 'bgr', false);
    return buf;
  }
  if (compression !== 0 && !(compression === 3 && bpp === 32)) return null;
  const step = bpp / 8;
  if (step !== 3 && step !== 4) return null;
  const row = Math.ceil((width * bpp) / 32) * 4;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = pixels + y * row + x * step;
      if (o + 2 >= buf.length) return buf;
      const [r, g, b] = scholahColour(buf[o + 2], buf[o + 1], buf[o]);
      buf[o + 2] = r; buf[o + 1] = g; buf[o] = b;
    }
  }
  return buf;
}

/** Targa picture (.tga): its colour map, or its pixels, plain or run-length packed (types 1, 2, 9, 10). */
function recolourTga(buf) {
  if (buf.length < 18) return null;
  const idLength = buf[0], mapType = buf[1], type = buf[2];
  const mapFirst = buf.readUInt16LE(3), mapLength = buf.readUInt16LE(5), mapBits = buf[7];
  const width = buf.readUInt16LE(12), height = buf.readUInt16LE(14), bits = buf[16];
  let at = 18 + idLength;
  const mapBytes = mapType === 1 ? mapLength * Math.ceil(mapBits / 8) : 0;
  const pixel = (o) => {
    if (o + 2 >= buf.length) return;
    const [r, g, b] = scholahColour(buf[o + 2], buf[o + 1], buf[o]);
    buf[o + 2] = r; buf[o + 1] = g; buf[o] = b;
  };
  if (type === 1 || type === 9) {
    if (mapBits !== 24 && mapBits !== 32) return null;
    for (let i = 0; i < mapLength; i++) pixel(at + i * (mapBits / 8));
    void mapFirst;
    return buf;
  }
  at += mapBytes;
  if (bits !== 24 && bits !== 32) return null;
  const step = bits / 8, count = width * height;
  if (type === 2) {
    for (let i = 0; i < count; i++) pixel(at + i * step);
    return buf;
  }
  if (type === 10) {
    let done = 0;
    while (done < count && at < buf.length) {
      const head = buf[at++];
      const n = (head & 0x7f) + 1;
      if (head & 0x80) { pixel(at); at += step; } else { for (let i = 0; i < n; i++) pixel(at + i * step); at += n * step; }
      done += n;
    }
    return buf;
  }
  return null;
}

// ---------------------------------------------------------------- ScholahRO's own tiles and textures (made, not recoloured)
// Salem (2026-12-31): "All tiles must be changed". Ground tiles, walls, roofs, trees and the other textures maps and 3D models wear
// (data/texture/, but not the windows, item pictures, minimaps or effects) are drawn new here, by code, for ScholahRO: tileable layered
// noise in ScholahRO's colours, with brick, plank or speckle patterns by the kind of surface. Only three facts are taken from the
// original picture: its size, which pixels are see-through (so a leaf or a fence keeps its outline), and its average colour (to pick
// grass, stone, wood or water); none of its drawing. Each file gets its own pattern, the same every time (seeded by its name).
const DRAWN_SKIP = ['유저인터페이스/', 'effect/', '이팩트/', 'loading', 'login', 'cardbmp/', 'collection', 'illust'];
export const SCHOLAH_DRAWN_VERSION = 1;

/** Whether ScholahRO draws this texture new (not just recolours it). */
export function scholahDraws(path) {
  if (!path || !/\.(bmp|tga)$/i.test(path)) return false;
  const p = path.toLowerCase();
  if (!p.startsWith('data/texture/')) return false;
  if (!p.slice('data/texture/'.length).includes('/')) return false; // straight in data/texture/: logos and screens, recoloured only
  return !DRAWN_SKIP.some((s) => p.includes(s));
}

function seedOf(text) { let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
function lattice(seed, x, y) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
/** Value noise that wraps every `cells` cells, so a drawn tile meets its neighbours without a seam. */
function tileNoise(seed, u, v, cells) {
  const x = u * cells, y = v * cells, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const w = (a) => ((a % cells) + cells) % cells;
  const a = lattice(seed, w(x0), w(y0)), b = lattice(seed, w(x0 + 1), w(y0)), c = lattice(seed, w(x0), w(y0 + 1)), d = lattice(seed, w(x0 + 1), w(y0 + 1));
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm(seed, u, v) { return 0.55 * tileNoise(seed, u, v, 4) + 0.3 * tileNoise(seed + 1, u, v, 8) + 0.15 * tileNoise(seed + 2, u, v, 16); }

/** The kind of surface, from the original's average colour (hue and how grey it is) and its file name. */
function surfaceOf(path, [r, g, b]) {
  const p = path.toLowerCase();
  if (/wood|plank|나무|board|floor/.test(p)) return 'plank';
  if (/wall|brick|벽|stone|rock|돌|tile|바닥/.test(p)) return 'brick';
  const [h, s, l] = rgbToHsl(r, g, b);
  if (s < 0.18) return l < 0.35 ? 'speckle' : 'brick';
  if (h >= 70 && h < 170) return 'moss';
  if (h >= 170 && h < 260) return 'water';
  return 'speckle';
}

/** ScholahRO's colour for a drawn pixel: the original's average colour moved into ScholahRO's colours, lighter or darker by t (0..1). */
function drawnColour(base, t) {
  let [h, s, l] = rgbToHsl(...scholahColour(...base));
  l = Math.min(0.92, Math.max(0.06, l + (t - 0.5) * 0.5));
  s = Math.min(0.85, Math.max(0.12, s * (0.8 + t * 0.4)));
  h += (t - 0.5) * 24;
  return hslToRgb(h, s, l);
}

function drawPixel(kind, seed, u, v, base) {
  let t = fbm(seed, u, v);
  if (kind === 'brick') {
    const rows = 4, row = Math.floor(v * rows), off = row % 2 ? 0.5 / 3 : 0, cu = ((u + off) * 3) % 1, cv = (v * rows) % 1;
    if (cu < 0.04 || cv < 0.06) t = 0.12 + t * 0.15; else t = 0.35 + t * 0.5 + lattice(seed, Math.floor((u + off) * 3), row) * 0.15;
  } else if (kind === 'plank') {
    const boards = 5, cv = (v * boards) % 1;
    t = cv < 0.05 ? 0.15 : 0.4 + 0.35 * tileNoise(seed + 7, u, v * 0.2, 8) + 0.2 * t;
  } else if (kind === 'moss') {
    t = t * 0.8 + (lattice(seed + 3, Math.floor(u * 64), Math.floor(v * 64)) > 0.93 ? 0.35 : 0);
  } else if (kind === 'water') {
    t = 0.5 + 0.45 * Math.sin((u * 2 + fbm(seed + 5, u, v) * 1.5) * Math.PI * 2) * 0.5 + t * 0.3;
  } else {
    t = t * 0.85 + (lattice(seed + 9, Math.floor(u * 96), Math.floor(v * 96)) > 0.9 ? 0.25 : 0);
  }
  return drawnColour(base, Math.min(1, Math.max(0, t)));
}

/** Reads a picture into { width, height, magenta: (x, y) => bool, average: [r, g, b], tga: {...} } or null. */
function readPicture(buf, ext) {
  if (ext === 'bmp') {
    if (buf.length < 54 || buf[0] !== 0x42 || buf[1] !== 0x4d) return null;
    const pixels = buf.readUInt32LE(10), dib = buf.readUInt32LE(14);
    const width = Math.abs(buf.readInt32LE(18)), height = Math.abs(buf.readInt32LE(22)), heightSigned = buf.readInt32LE(22);
    const bpp = buf.readUInt16LE(28), compression = dib >= 40 ? buf.readUInt32LE(30) : 0;
    if (!width || !height || width > 4096 || height > 4096) return null;
    if (compression !== 0 && !(compression === 3 && bpp === 32)) return null;
    if (![8, 24, 32].includes(bpp)) return null;
    const row = Math.ceil((width * bpp) / 32) * 4, table = 14 + dib;
    const at = (x, y) => {
      const o = pixels + y * row;
      if (bpp === 8) { const i = buf[o + x]; return [buf[table + i * 4 + 2], buf[table + i * 4 + 1], buf[table + i * 4]]; }
      const q = o + x * (bpp / 8); return [buf[q + 2], buf[q + 1], buf[q]];
    };
    if (pixels + row * height > buf.length) return null;
    return { width, height, heightSigned, at, alpha: null };
  }
  if (buf.length < 18) return null;
  const idLength = buf[0], mapType = buf[1], type = buf[2];
  const width = buf.readUInt16LE(12), height = buf.readUInt16LE(14), bits = buf[16], descriptor = buf[17];
  if (type !== 2 || mapType !== 0 || (bits !== 24 && bits !== 32) || !width || !height || width > 4096 || height > 4096) return null;
  const step = bits / 8, start = 18 + idLength;
  if (start + width * height * step > buf.length) return null;
  const at = (x, y) => { const o = start + (y * width + x) * step; return [buf[o + 2], buf[o + 1], buf[o]]; };
  const alpha = bits === 32 ? (x, y) => buf[start + (y * width + x) * 4 + 3] : null;
  return { width, height, at, alpha, descriptor };
}

/** Whether this is an effect texture (spells, hits, auras), which ScholahRO draws as its own glow. */
export function scholahDrawsEffect(path) {
  if (!path || !/\.(bmp|tga)$/i.test(path)) return false;
  const p = path.toLowerCase();
  return p.startsWith('data/texture/effect/') || p.startsWith('data/texture/이팩트/');
}

/** ScholahRO's own effect texture: a soft glow of the same size in colours the file's name picks (nothing of the original kept:
 *  not its drawing and not its outline), or null when the original can't be read. */
export function drawEffectTexture(path, body) {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  const pic = readPicture(body, ext);
  if (!pic) return null;
  const { width, height } = pic, seed = seedOf('scholah-effect:' + path.toLowerCase().replace(/^.*\//, ''));
  const pal = drawingPalette(seed), rays = 3 + (seed % 5);
  const glow = (x, y) => {
    const u = (x + 0.5) / width - 0.5, v = (y + 0.5) / height - 0.5, d = Math.hypot(u, v) * 2;
    const a = Math.atan2(v, u), ray = Math.max(0, Math.cos(a * rays)) ** 8 * 0.35;
    return Math.max(0, 1 - d + ray * (1 - d));
  };
  const colour = (t) => (t > 0.75 ? pal[7] : t > 0.45 ? pal[11] : t > 0.2 ? pal[10] : pal[9]);
  if (ext === 'tga') {
    const out = Buffer.alloc(18 + width * height * 4);
    out[2] = 2; out.writeUInt16LE(width, 12); out.writeUInt16LE(height, 14); out[16] = 32; out[17] = 8;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const t = glow(x, y), o = 18 + (y * width + x) * 4, [r, g, b] = colour(t);
      out[o] = b; out[o + 1] = g; out[o + 2] = r; out[o + 3] = Math.round(Math.min(1, t) * 255);
    }
    return out;
  }
  const row = Math.ceil((width * 24) / 32) * 4, size = 54 + row * height;
  const out = Buffer.alloc(size);
  out.write('BM', 0); out.writeUInt32LE(size, 2); out.writeUInt32LE(54, 10); out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18); out.writeInt32LE(height, 22); out.writeUInt16LE(1, 26); out.writeUInt16LE(24, 28); out.writeUInt32LE(row * height, 34);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const t = glow(x, y), o = 54 + y * row + x * 3;
    // The game adds effect pictures onto the scene, so black is see-through here: the glow fades to black at its edge.
    const [r, g, b] = colour(t).map((c) => Math.round(c * Math.min(1, t * 1.4)));
    out[o] = b; out[o + 1] = g; out[o + 2] = r;
  }
  return out;
}

/** ScholahRO's own drawing for a texture, same size and see-through parts, or null when the original can't be read. */
export function drawTexture(path, body) {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  const pic = readPicture(body, ext);
  if (!pic) return null;
  const { width, height } = pic;
  let n = 0, sr = 0, sg = 0, sb = 0;
  const clear = (x, y) => { if (pic.alpha && pic.alpha(x, y) === 0) return true; const [r, g, b] = pic.at(x, y); return isMagenta(r, g, b); };
  for (let y = 0; y < height; y += Math.max(1, height >> 5)) for (let x = 0; x < width; x += Math.max(1, width >> 5)) {
    if (clear(x, y)) continue; const [r, g, b] = pic.at(x, y); sr += r; sg += g; sb += b; n++;
  }
  const base = n ? [sr / n, sg / n, sb / n].map(Math.round) : [128, 128, 128];
  const kind = surfaceOf(path, base), seed = seedOf(path.toLowerCase());
  if (ext === 'tga') {
    const out = Buffer.alloc(18 + width * height * 4);
    out[2] = 2; out.writeUInt16LE(width, 12); out.writeUInt16LE(height, 14); out[16] = 32; out[17] = 8 | (pic.descriptor & 0x20);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const o = 18 + (y * width + x) * 4;
      if (clear(x, y)) { out[o + 3] = 0; continue; }
      const [r, g, b] = drawPixel(kind, seed, x / width, y / height, base);
      out[o] = b; out[o + 1] = g; out[o + 2] = r; out[o + 3] = pic.alpha ? pic.alpha(x, y) : 255;
    }
    return out;
  }
  const row = Math.ceil((width * 24) / 32) * 4, size = 54 + row * height;
  const out = Buffer.alloc(size);
  out.write('BM', 0); out.writeUInt32LE(size, 2); out.writeUInt32LE(54, 10); out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18); out.writeInt32LE(pic.heightSigned, 22); out.writeUInt16LE(1, 26); out.writeUInt16LE(24, 28); out.writeUInt32LE(row * height, 34);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const o = 54 + y * row + x * 3;
    const [r, g, b] = clear(x, y) ? [255, 0, 255] : drawPixel(kind, seed, x / width, y / height, base);
    out[o] = b; out[o + 1] = g; out[o + 2] = r;
  }
  return out;
}

// ---------------------------------------------------------------- sprites and item pictures, drawn new
// Monsters, NPCs, items on the ground and the item pictures in the bag are drawn by code for ScholahRO (ScholahROv1.0.00,
// milestone 5: new art). Only each frame's size is taken from the original, and the file's name picks the drawing, so nothing of
// the old drawing is kept (a test proves two different drawings of the same size give the same new frames). Every frame keeps its
// size and place in the file, so the game's animations (.act) still line up: a monster still walks, attacks and falls.
//   monsters (data/sprite/몬스터/)      a creature: blob, tall, wide, winged or spiky, 1 to 3 eyes, its own colours
//   NPCs (data/sprite/npc/)            a robed figure with a round head, its own colours
//   items on the ground (data/sprite/아이템/), item pictures (data/texture/유저인터페이스/item/, .../collection/)
//                                      a gem, bottle, orb, pouch or blade on its own colours
//   headgear (data/sprite/악세사리/)    a cap, crown, pair of horns, band or hood
//   shields (data/sprite/방패/)         a kite shield with a boss
//   weapons (data/sprite/인간족/ and 도람족/, not bodies or heads)   a blade, staff or bow, held across the frame
//   effects (data/sprite/이팩트/)        a glow that grows and fades over its frames; effect textures (data/texture/effect/) a soft glow
//   NPC pictures shown in talk (data/texture/유저인터페이스/illust/)   a large robed figure
//   card pictures (data/texture/유저인터페이스/cardbmp/)   the card's creature on a framed card
export const SCHOLAH_SPRITES_VERSION = 1;

/** What ScholahRO draws new for this file: 'creature', 'figure', 'item', 'icon', or null (recoloured, or kept). */
export function scholahDrawsKind(path) {
  if (!path) return null;
  const p = path.toLowerCase();
  if (p.endsWith('.spr')) {
    if (p.startsWith('data/sprite/몬스터/')) return 'creature';
    if (p.startsWith('data/sprite/npc/')) return 'figure';
    if (p.startsWith('data/sprite/아이템/')) return 'item';
    if (p.startsWith('data/sprite/악세사리/')) return 'headgear';
    if (p.startsWith('data/sprite/방패/')) return 'shield';
    if (p.startsWith('data/sprite/이팩트/')) return 'effect';
    // Weapons: in the players' folders, but not their bodies or heads (race colours and Team dyes stay).
    if ((p.startsWith('data/sprite/인간족/') || p.startsWith('data/sprite/도람족/')) && !p.includes('/몸통/') && !p.includes('/머리통/')) return 'weapon';
    return null;
  }
  if (p.endsWith('.bmp')) {
    if (p.startsWith('data/texture/유저인터페이스/item/') || p.startsWith('data/texture/유저인터페이스/collection/')) return 'icon';
    if (p.startsWith('data/texture/유저인터페이스/illust/')) return 'illust';
    if (p.startsWith('data/texture/유저인터페이스/cardbmp/')) return 'card';
  }
  return null;
}

/** A palette of ScholahRO colours for one drawing: 0 see-through, 1 outline, 2-5 body dark to light, 6 belly, 7 eye white,
 *  8 pupil, 9-11 accent dark to light. */
function drawingPalette(seed) {
  const hue = (seed >>> 11) % 360, accent = (hue + 120 + ((seed >>> 20) % 120)) % 360, sat = 0.45 + ((seed >>> 5) % 30) / 100;
  const pal = [[255, 0, 255], hslToRgb(hue, 0.35, 0.12)];
  for (const l of [0.3, 0.42, 0.54, 0.66]) pal.push(hslToRgb(hue, sat, l));
  pal.push(hslToRgb(hue, sat * 0.6, 0.8), [246, 244, 236], hslToRgb(accent, 0.5, 0.1));
  for (const l of [0.35, 0.5, 0.68]) pal.push(hslToRgb(accent, 0.7, l));
  return pal;
}

/** One frame (w x h palette indices, row 0 at the top) of a drawing of `kind`, picked by `seed`, moving a little by `frame`. */
function drawFrame(kind, seed, w, h, frame) {
  const px = new Uint8Array(w * h);
  if (w < 4 || h < 4) return px;
  const set = (x, y, c) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h) px[y * w + x] = c; };
  const bob = frame % 4 === 1 || frame % 4 === 2 ? 0.96 : 1;
  const shape = seed % 5, eyes = 1 + ((seed >>> 27) % 3);
  const ell = (cx, cy, rx, ry, fill) => {
    for (let y = Math.floor(cy - ry) - 1; y <= cy + ry + 1; y++) for (let x = Math.floor(cx - rx) - 1; x <= cx + rx + 1; x++) {
      const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      if (d <= 1) set(x, y, fill(x, y, d));
      else if (d <= 1 + 2.4 / Math.max(2, Math.min(rx, ry))) { const i = y * w + x; if (x >= 0 && y >= 0 && x < w && y < h && px[i] === 0) px[i] = 1; }
    }
  };
  const shade = (cx, cy, rx, ry) => (x, y, d) => {
    const lit = ((cx - x) / rx + (cy - y) / ry) * 0.5;
    if (d < 0.35 && y > cy) return 6;
    return lit > 0.35 ? 5 : lit > 0 ? 4 : lit > -0.4 ? 3 : 2;
  };
  if (kind === 'creature') {
    let rx = w * 0.38, ry = h * 0.36 * bob;
    if (shape === 1) { rx = w * 0.26; ry = h * 0.42 * bob; }
    if (shape === 2) { rx = w * 0.44; ry = h * 0.28 * bob; }
    if (shape === 3) { rx = w * 0.24; ry = h * 0.24 * bob; }
    const cx = w / 2, cy = h - ry - h * (shape === 1 || shape === 2 ? 0.1 : 0.04);
    if (shape === 3) { // wings
      const flap = frame % 2 ? 0.35 : 0.2;
      for (const side of [-1, 1]) for (let i = 0; i < rx * 1.6; i++) for (let j = 0; j < ry * (1.4 - i / (rx * 1.6)); j++) set(cx + side * (rx * 0.6 + i), cy - j - i * flap, j < 1 || i > rx * 1.5 ? 1 : 10);
    }
    if (shape === 1 || shape === 2) for (const side of [-1, 1]) { // legs
      const step = frame % 2 ? side : -side;
      for (let y = cy + ry * 0.7; y < h - 1; y++) for (let x = -1; x <= 1; x++) set(cx + side * rx * 0.45 + x + step, y, x ? 2 : 1);
    }
    ell(cx, cy, rx, ry, shade(cx, cy, rx, ry));
    if (shape === 4) for (let k = -2; k <= 2; k++) for (let j = 0; j < ry * 0.5; j++) { // spikes
      const bx = cx + k * rx * 0.35, top = cy - Math.sqrt(Math.max(0, 1 - ((bx - cx) / rx) ** 2)) * ry;
      for (let x = -Math.max(0, 2 - j / 2); x <= Math.max(0, 2 - j / 2); x++) set(bx + x, top - j, j > ry * 0.45 ? 1 : 11);
    }
    const er = Math.max(1, Math.min(rx, ry) * 0.16), ey = cy - ry * 0.25;
    for (let e = 0; e < eyes; e++) {
      const ex = cx + (eyes === 1 ? 0 : (e / (eyes - 1) - 0.5) * rx * 0.9);
      ell(ex, ey, er, er * 1.15, (x, y, d) => (d < 0.3 ? 8 : 7));
    }
    for (let x = -rx * 0.25; x <= rx * 0.25; x++) set(cx + x, cy + ry * 0.2 + (Math.abs(x) < rx * 0.12 ? 1 : 0), 1); // mouth
  } else if (kind === 'figure') {
    const cx = w / 2, headR = Math.max(2, Math.min(w * 0.18, h * 0.13)), footY = h - 2, neckY = h * 0.28 + headR;
    const robeTop = w * 0.16, robeBottom = w * 0.34 * bob;
    for (let y = neckY; y <= footY; y++) {
      const t = (y - neckY) / Math.max(1, footY - neckY), half = robeTop + (robeBottom - robeTop) * t;
      for (let x = -half - 1; x <= half + 1; x++) {
        const edge = Math.abs(x) > half - 0.5 || y >= footY;
        set(cx + x, y, edge ? 1 : Math.abs(x) < half * 0.15 ? 11 : x < 0 ? 4 : 3);
      }
    }
    for (let y = neckY + 2; y < neckY + (footY - neckY) * 0.5; y++) for (const side of [-1, 1]) set(cx + side * (robeTop + 2 + (y - neckY) * 0.25), y, frame % 2 ? 9 : 10); // sleeves
    ell(cx, neckY - headR * 0.9, headR, headR, shade(cx, neckY - headR, headR, headR));
    for (const side of [-1, 1]) set(cx + side * headR * 0.4, neckY - headR, 8);
    for (let x = -headR - 1; x <= headR + 1; x++) set(cx + x, neckY - headR * 1.75, 10); // hat brim
    for (let y = 1; y < headR * 0.8; y++) for (let x = -headR * 0.6 + y * 0.3; x <= headR * 0.6 - y * 0.3; x++) set(cx + x, neckY - headR * 1.75 - y, 9);
  } else if (kind === 'headgear') {
    const cx = w / 2, cy = h * 0.55, r = Math.min(w, h) * 0.32, form = (seed >>> 7) % 5;
    if (form === 0) { ell(cx, cy, r, r * 0.6, (x, y, d) => (d > 0.7 ? 2 : x < cx ? 4 : 3)); for (let x = -r * 1.3; x <= r * 1.3; x++) set(cx + x, cy + r * 0.45, 9); } // cap
    else if (form === 1) { for (let x = -r; x <= r; x++) for (let y = 0; y < r * 0.5 + (Math.abs(x) % Math.max(2, r / 2) < 1.5 ? r * 0.4 : 0); y++) set(cx + x, cy + r * 0.3 - y, y < 1 || Math.abs(x) >= r - 0.5 ? 1 : 10); } // crown
    else if (form === 2) { for (const side of [-1, 1]) for (let i = 0; i < r * 1.2; i++) for (let j = -1; j <= 1; j++) set(cx + side * (r * 0.4 + i * 0.5) + j, cy - i, Math.abs(j) > 0 ? 1 : 7); } // horns
    else if (form === 3) { for (let x = -r; x <= r; x++) for (let y = -2; y <= 2; y++) set(cx + x, cy + y, Math.abs(y) === 2 ? 1 : 10); ell(cx, cy, r * 0.22, r * 0.22, () => 11); } // band with a stone
    else ell(cx, cy, r * 1.05, r, (x, y, d) => (y > cy + r * 0.2 && d < 0.6 ? 0 : d > 0.75 ? 2 : 3)); // hood
  } else if (kind === 'shield') {
    const cx = w / 2, top = h * 0.2, r = Math.min(w, h) * 0.32;
    for (let y = 0; y < r * 2.2; y++) { const half = y < r ? r : r * (1 - (y - r) / (r * 1.2)); for (let x = -half; x <= half; x++) set(cx + x, top + y, Math.abs(x) > half - 1.2 || y < 1 ? 1 : x < 0 ? 4 : 3); }
    ell(cx, top + r * 0.8, r * 0.25, r * 0.25, () => 11);
  } else if (kind === 'weapon') {
    const form = (seed >>> 7) % 3, len = Math.min(w, h) * 0.45, cx = w / 2, cy = h / 2;
    if (form === 0) { for (let i = -len; i <= len; i++) for (let j = -1; j <= 1; j++) set(cx + i * 0.7 + j, cy - i * 0.7, i < -len * 0.6 ? 9 : Math.abs(j) > 0 ? 1 : 7); for (let j = -3; j <= 3; j++) set(cx - len * 0.42 + j * 0.7, cy + len * 0.42 + j * 0.7, 10); } // blade and guard
    else if (form === 1) { for (let i = -len; i <= len; i++) set(cx + i * 0.5, cy - i * 0.85, i % 3 ? 3 : 2); ell(cx + len * 0.5, cy - len * 0.85, 2.5, 2.5, () => 11); } // staff with a stone
    else { for (let a = -1.1; a <= 1.1; a += 0.02) set(cx + Math.cos(a) * len * 0.6 - len * 0.2, cy + Math.sin(a) * len, 3); for (let y = -len * 0.9; y <= len * 0.9; y++) set(cx + len * 0.12, cy + y, 7); } // bow and string
  } else if (kind === 'effect') {
    const cx = w / 2, cy = h / 2, t = ((frame % 8) + 1) / 8, r = Math.min(w, h) * 0.45 * t;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - cx, y - cy) / Math.max(1, r);
      if (d > 1) continue;
      const sparkle = lattice(seed + frame, x, y) > 0.9;
      if (d < 1 - t * 0.6 || sparkle) set(x, y, sparkle ? 7 : d < 0.35 ? 11 : d < 0.7 ? 10 : 9);
    }
  } else { // 'item' and 'icon': one object on its own
    const cx = w / 2, cy = h / 2, r = Math.min(w, h) * 0.38, form = (seed >>> 7) % 5;
    if (form === 0) { // gem
      for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const d = Math.abs(x) + Math.abs(y) * 0.8; if (d <= r) set(cx + x, cy + y, d > r - 1.2 ? 1 : x < 0 && y < 0 ? 11 : x < 0 ? 10 : 9); }
    } else if (form === 1) { // bottle
      ell(cx, cy + r * 0.25, r * 0.7, r * 0.7, shade(cx, cy + r * 0.25, r * 0.7, r * 0.7));
      for (let y = cy - r; y < cy - r * 0.3; y++) for (let x = -r * 0.22; x <= r * 0.22; x++) set(cx + x, y, Math.abs(x) > r * 0.15 ? 1 : 7);
    } else if (form === 2) { // orb
      ell(cx, cy, r, r, (x, y, d) => (d < 0.12 && x < cx ? 7 : d < 0.6 ? 10 : 9));
    } else if (form === 3) { // pouch
      ell(cx, cy + r * 0.2, r * 0.85, r * 0.75, shade(cx, cy + r * 0.2, r * 0.85, r * 0.75));
      for (let x = -r * 0.4; x <= r * 0.4; x++) set(cx + x, cy - r * 0.5, 10);
    } else { // blade
      for (let i = -r; i <= r; i++) for (let j = -1.5; j <= 1.5; j++) set(cx + i * 0.7 + j, cy - i * 0.7 + j * 0.2, Math.abs(j) > 1 ? 1 : i > r * 0.55 ? 10 : 7);
    }
  }
  return px;
}

/** The frame sizes of a sprite (.spr): [indexed sizes, full-colour sizes], or null when it can't be read. */
function spriteSizes(buf) {
  if (buf.length < 8 || buf[0] !== 0x53 || buf[1] !== 0x50) return null;
  const version = buf[3] + buf[2] / 10;
  const indexed = buf.readUInt16LE(4), rgba = version >= 2 ? buf.readUInt16LE(6) : 0;
  let at = version >= 2 ? 8 : 6;
  const a = [], b = [];
  for (let i = 0; i < indexed; i++) {
    if (at + 4 > buf.length) return null;
    const w = buf.readUInt16LE(at), h = buf.readUInt16LE(at + 2);
    at += 4;
    if (version >= 2.1) { if (at + 2 > buf.length) return null; at += 2 + buf.readUInt16LE(at); } else at += w * h;
    a.push([w, h]);
  }
  for (let i = 0; i < rgba; i++) {
    if (at + 4 > buf.length) return null;
    const w = buf.readUInt16LE(at), h = buf.readUInt16LE(at + 2);
    at += 4 + w * h * 4;
    if (at > buf.length) return null;
    b.push([w, h]);
  }
  return [a, b];
}

/** ScholahRO's own drawing for a sprite (.spr version 2.0: the same frames, same sizes, new pixels and palette), or null. */
export function drawSprite(path, body) {
  const kind = scholahDrawsKind(path);
  const sizes = spriteSizes(body);
  if (!kind || ['icon', 'illust', 'card'].includes(kind) || !sizes) return null;
  const [indexed, rgba] = sizes;
  const name = path.toLowerCase().replace(/^.*\//, '').replace(/\.spr$/, '');
  const seed = seedOf('scholah-sprite:' + name);
  const pal = drawingPalette(seed);
  const parts = [Buffer.from([0x53, 0x50, 0x00, 0x02]), Buffer.alloc(4)];
  parts[1].writeUInt16LE(indexed.length, 0); parts[1].writeUInt16LE(rgba.length, 2);
  indexed.forEach(([w, h], i) => {
    const head = Buffer.alloc(4); head.writeUInt16LE(w, 0); head.writeUInt16LE(h, 2);
    parts.push(head, Buffer.from(drawFrame(kind, seed, w, h, i)));
  });
  rgba.forEach(([w, h], i) => { // full-colour frames are kept bottom row first, each pixel alpha, blue, green, red
    const head = Buffer.alloc(4); head.writeUInt16LE(w, 0); head.writeUInt16LE(h, 2);
    const px = drawFrame(kind, seed, w, h, i), out = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = px[y * w + x]; if (!c) continue;
      const o = ((h - 1 - y) * w + x) * 4, [r, g, b] = pal[c];
      out[o] = 255; out[o + 1] = b; out[o + 2] = g; out[o + 3] = r;
    }
    parts.push(head, out);
  });
  const palette = Buffer.alloc(1024);
  pal.forEach(([r, g, b], i) => { palette[i * 4] = r; palette[i * 4 + 1] = g; palette[i * 4 + 2] = b; palette[i * 4 + 3] = 0; });
  parts.push(palette);
  return Buffer.concat(parts);
}

/** ScholahRO's own item picture, NPC picture or card picture (.bmp, same size, magenta around it), or null when the original can't be read. */
export function drawIcon(path, body) {
  const kind = scholahDrawsKind(path);
  if (!['icon', 'illust', 'card'].includes(kind)) return null;
  const pic = readPicture(body, 'bmp');
  if (!pic) return null;
  const { width, height } = pic;
  const name = path.toLowerCase().replace(/^.*\//, '').replace(/\.bmp$/, '');
  const seed = seedOf('scholah-sprite:' + name);
  const pal = drawingPalette(seed);
  let px;
  if (kind === 'card') { // a framed card: parchment, a border, the card's creature in the middle
    const inner = drawFrame('creature', seed, Math.round(width * 0.8), Math.round(height * 0.6), 0);
    px = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) px[y * width + x] = x < 3 || y < 3 || x >= width - 3 || y >= height - 3 ? 1 : x < 6 || y < 6 || x >= width - 6 || y >= height - 6 ? 10 : 6;
    const ox = Math.round(width * 0.1), oy = Math.round(height * 0.12), iw = Math.round(width * 0.8);
    for (let y = 0; y < Math.round(height * 0.6); y++) for (let x = 0; x < iw; x++) { const c = inner[y * iw + x]; if (c) px[(oy + y) * width + ox + x] = c; }
  } else px = drawFrame(kind === 'illust' ? 'figure' : 'icon', seed, width, height, 0);
  const row = Math.ceil((width * 24) / 32) * 4, size = 54 + row * height;
  const out = Buffer.alloc(size);
  out.write('BM', 0); out.writeUInt32LE(size, 2); out.writeUInt32LE(54, 10); out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18); out.writeInt32LE(height, 22); out.writeUInt16LE(1, 26); out.writeUInt16LE(24, 28); out.writeUInt32LE(row * height, 34);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { // bottom row first
    const [r, g, b] = pal[px[(height - 1 - y) * width + x]];
    const o = 54 + y * row + x * 3; out[o] = b; out[o + 1] = g; out[o + 2] = r;
  }
  return out;
}

// ---------------------------------------------------------------- windows, drawn new
// The windows' pictures (data/texture/유저인터페이스/..., the ones not drawn above) are drawn by code for ScholahRO (ScholahROv1.0.00):
// panels, title and button bars, buttons with their words written in ScholahRO's own small letters, and the little signs (close,
// shrink, arrows, ticks, plus). The file's name says which: btn_ok is a button saying OK, sys_close a close button, arw_left an
// arrow, titlebar_mid a piece of title bar. Only the size and the see-through outline come from the original, never its drawing.
const FONT = { // 3 x 5 letters, one number per row (bit 4 is the left column)
  A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3], D: [6, 5, 5, 5, 6], E: [7, 4, 6, 4, 7], F: [7, 4, 6, 4, 4], G: [3, 4, 5, 5, 3],
  H: [5, 5, 7, 5, 5], I: [7, 2, 2, 2, 7], J: [1, 1, 1, 5, 2], K: [5, 5, 6, 5, 5], L: [4, 4, 4, 4, 7], M: [5, 7, 7, 5, 5], N: [6, 5, 5, 5, 5],
  O: [2, 5, 5, 5, 2], P: [6, 5, 6, 4, 4], Q: [2, 5, 5, 6, 3], R: [6, 5, 6, 5, 5], S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2], U: [5, 5, 5, 5, 7],
  V: [5, 5, 5, 5, 2], W: [5, 5, 7, 7, 5], X: [5, 5, 2, 5, 5], Y: [5, 5, 2, 2, 2], Z: [7, 1, 2, 4, 7],
  0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [6, 1, 2, 4, 7], 3: [6, 1, 2, 1, 6], 4: [5, 5, 7, 1, 1], 5: [7, 4, 6, 1, 6], 6: [3, 4, 7, 5, 7],
  7: [7, 1, 2, 2, 2], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 6], ' ': [0, 0, 0, 0, 0],
};
const WORDS = { btn: '', mesbtn: '', e: '', ok: 'OK', items: 'BAG', item: 'BAG', equip: 'GEAR', status: 'STATS', skill: 'SKILL', map: 'MAP',
  option: 'SET', party: 'BAND', guild: 'GUILD', quest: 'QUEST', friend: 'ALLY', info: 'INFO', help: 'HELP', dialog: 'TALK', send: 'SEND',
  cancel: 'NO', cancel2: 'NO', close: 'X', del: 'DEL', delete: 'DEL', reply: 'REPLY', write: 'WRITE', receive: 'TAKE', refresh: 'NEW',
  search: 'FIND', next: 'NEXT', prev: 'BACK', return: 'BACK', reset: 'RESET', setzeny: 'ZENY', inputzeny: 'ZENY', remail: 'MAIL',
  view: 'VIEW', comparison: 'SEE', change: 'SWAP', ability: 'USE', confirm: 'OK', out: 'OUT', in: 'IN', bt: '', start: 'START',
  join: 'JOIN', connect: 'GO', exit: 'EXIT', request: 'ASK', otp: 'CODE', make: 'MAKE', select: 'PICK' };
const UI = { panel: [36, 52, 62], panelLight: [54, 76, 88], edge: [18, 26, 32], barTop: [112, 82, 160], barBottom: [64, 44, 104],
  button: [200, 154, 74], buttonLight: [232, 190, 110], ink: [28, 22, 18], sign: [238, 232, 214], good: [90, 200, 140], off: [120, 120, 130] };

/** What a window picture is, from its name: { shape, label, lit }. */
function windowPart(file) {
  const base = file.toLowerCase().replace(/^.*\//, '').replace(/\.(bmp|tga)$/, '');
  const lit = /(_on|_over|_press(ed)?|_down|_b|_c|2)$/.test(base) || /_[23]$/.test(base);
  const core = base.replace(/(_normal|_pressed|_press|_over|_out|_on|_off|_dis|_down|_up|_empty)$/g, '').replace(/(_normal|_pressed|_on|_off)$/g, '');
  if (/close|^x$/.test(core)) return { shape: 'sign', sign: 'x', lit };
  if (/mini|minimize/.test(core)) return { shape: 'sign', sign: 'minus', lit };
  if (/sys_base|maximize/.test(core)) return { shape: 'sign', sign: 'square', lit };
  const arrow = /arw_(left|right|up|down)|arrow_?(left|right|up|down)|btn_(next|prev)/.exec(core);
  if (arrow) return { shape: 'sign', sign: { next: 'right', prev: 'left' }[arrow[3]] || arrow[1] || arrow[2], lit };
  if (/^arw-/.test(core)) return { shape: 'sign', sign: 'right', lit: /1$/.test(core) };
  if (/lv_up|skill_up|plus|add/.test(core)) return { shape: 'sign', sign: 'plus', lit };
  if (/grp_(online|offline)|online|offline/.test(core)) return { shape: 'dot', on: /online/.test(core) };
  if (/chk|check/.test(core)) return { shape: 'sign', sign: /on$|_a$|check$/.test(base) ? 'tick' : 'box', lit };
  const digit = /^(\d)-[abc]$/.exec(core);
  if (digit) return { shape: 'button', label: digit[1], lit };
  if (/titlebar|btnbar|_mid\d?$|_left\d?$|_right\d?$|bar|gze/.test(core)) return { shape: 'bar', lit };
  const words = core.split(/[_\-/]+/).filter(Boolean);
  if (/btn|mesbtn|tab_|^bt_|^(info|item|skill|party|guild|quest|map|option|send|remail|return|reset|setzeny|inputzeny|view|del|out|in|cancel2?)\d?$/.test(core)) {
    const named = words.map((w) => w.replace(/\d+$/, '')).map((w) => (w in WORDS ? WORDS[w] : w.toUpperCase())).filter(Boolean);
    return { shape: 'button', label: (named.join(' ') || words.join('').replace(/\D/g, '')).slice(0, 8), lit };
  }
  return { shape: 'panel', lit };
}

/** Writes `text` in FONT letters into px (w x h, [r, g, b] per cell), centred, as big as fits. */
function writeText(px, w, h, text, colour) {
  const letters = [...String(text).toUpperCase()].filter((c) => FONT[c]);
  if (!letters.length) return;
  const need = letters.length * 4 - 1;
  const scale = Math.max(1, Math.min(Math.floor((w - 2) / need), Math.floor((h - 2) / 5)));
  if (need > w) return;
  const x0 = Math.floor((w - need * scale) / 2), y0 = Math.floor((h - 5 * scale) / 2);
  letters.forEach((c, i) => FONT[c].forEach((row, y) => { for (let x = 0; x < 3; x++) if (row & (4 >> x)) {
    for (let a = 0; a < scale; a++) for (let b = 0; b < scale; b++) { const X = x0 + (i * 4 + x) * scale + a, Y = y0 + y * scale + b; if (X >= 0 && Y >= 0 && X < w && Y < h) px[Y * w + X] = colour; }
  } }));
}

/** A window picture drawn new: w x h colours, row 0 at the top. */
function drawWindowPixels(part, w, h, seed) {
  const px = new Array(w * h);
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const shade = (c, d) => c.map((v) => Math.max(0, Math.min(255, v + d)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let c;
    if (part.shape === 'bar') c = mix(UI.barTop, UI.barBottom, h > 1 ? y / (h - 1) : 0);
    else if (part.shape === 'button' || part.shape === 'sign') c = mix(part.lit ? UI.buttonLight : UI.button, UI.button, h > 1 ? y / (h - 1) : 0);
    else c = shade(part.lit ? UI.panelLight : UI.panel, Math.round((lattice(seed, x >> 2, y >> 2) - 0.5) * 6));
    const border = (part.shape === 'button' || part.shape === 'sign' || (part.shape === 'panel' && w > 24 && h > 24)) && (x === 0 || y === 0 || x === w - 1 || y === h - 1);
    px[y * w + x] = border ? UI.edge : c;
  }
  if (part.shape === 'button') writeText(px, w, h, part.label, UI.ink);
  if (part.shape === 'dot') {
    const r = Math.max(1, Math.min(w, h) / 2 - 1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[y * w + x] = Math.hypot(x - (w - 1) / 2, y - (h - 1) / 2) <= r ? (part.on ? UI.good : UI.off) : UI.panel;
  }
  if (part.shape === 'sign') {
    const cx = (w - 1) / 2, cy = (h - 1) / 2, r = Math.max(1, Math.min(w, h) / 2 - 2), put = (x, y) => { x = Math.round(x); y = Math.round(y); if (x > 0 && y > 0 && x < w - 1 && y < h - 1) px[y * w + x] = UI.ink; };
    for (let t = -r; t <= r; t += 0.5) {
      if (part.sign === 'x') { put(cx + t, cy + t); put(cx + t, cy - t); }
      if (part.sign === 'minus' || part.sign === 'plus') put(cx + t, cy);
      if (part.sign === 'plus') put(cx, cy + t);
      if (part.sign === 'square' || part.sign === 'box') { put(cx + t, cy - r); put(cx + t, cy + r); put(cx - r, cy + t); put(cx + r, cy + t); }
      if (part.sign === 'tick') { if (t < 0) put(cx + t, cy + (t + r) * 0.5); else put(cx + t, cy + r * 0.5 - t); }
      const a = Math.abs(t);
      if (part.sign === 'right') { put(cx + r - a, cy + t); }
      if (part.sign === 'left') { put(cx - r + a, cy + t); }
      if (part.sign === 'up') { put(cx + t, cy - r + a); }
      if (part.sign === 'down') { put(cx + t, cy + r - a); }
    }
  }
  return px;
}

/** Whether this is a window picture ScholahRO draws new (not an item, card, NPC picture or minimap, which have their own drawings). */
export function scholahDrawsWindow(path) {
  if (!path || !/\.(bmp|tga)$/i.test(path)) return false;
  const p = path.toLowerCase();
  if (!p.startsWith('data/texture/유저인터페이스/')) return false;
  return !/\/(item|collection|illust|cardbmp|map)\//.test(p) && !/loading|bg_login|login_?bg/.test(p);
}

/** ScholahRO's own window picture: same size and see-through outline, drawn from its name; null when it can't be read. */
export function drawWindow(path, body) {
  if (!scholahDrawsWindow(path)) return null;
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  const pic = readPicture(body, ext);
  if (!pic) return null;
  const { width, height } = pic, part = windowPart(path), seed = seedOf('scholah-window:' + path.toLowerCase());
  const px = drawWindowPixels(part, width, height, seed);
  const clear = (x, y) => { if (pic.alpha && pic.alpha(x, y) === 0) return true; const [r, g, b] = pic.at(x, y); return isMagenta(r, g, b); };
  // Rows in the original: a .bmp is kept bottom row first unless its height is negative; a .tga unless bit 5 of its descriptor is set.
  const topDown = ext === 'bmp' ? pic.heightSigned < 0 : Boolean(pic.descriptor & 0x20);
  const rowOf = (y) => (topDown ? y : height - 1 - y); // file row -> row from the top
  if (ext === 'tga') {
    const out = Buffer.alloc(18 + width * height * 4);
    out[2] = 2; out.writeUInt16LE(width, 12); out.writeUInt16LE(height, 14); out[16] = 32; out[17] = 8 | (pic.descriptor & 0x20);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const o = 18 + (y * width + x) * 4;
      if (clear(x, y)) continue;
      const [r, g, b] = px[rowOf(y) * width + x];
      out[o] = b; out[o + 1] = g; out[o + 2] = r; out[o + 3] = pic.alpha ? pic.alpha(x, y) : 255;
    }
    return out;
  }
  const row = Math.ceil((width * 24) / 32) * 4, size = 54 + row * height;
  const out = Buffer.alloc(size);
  out.write('BM', 0); out.writeUInt32LE(size, 2); out.writeUInt32LE(54, 10); out.writeUInt32LE(40, 14);
  out.writeInt32LE(width, 18); out.writeInt32LE(pic.heightSigned, 22); out.writeUInt16LE(1, 26); out.writeUInt16LE(24, 28); out.writeUInt32LE(row * height, 34);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const o = 54 + y * row + x * 3, [r, g, b] = clear(x, y) ? [255, 0, 255] : px[rowOf(y) * width + x];
    out[o] = b; out[o + 1] = g; out[o + 2] = r;
  }
  return out;
}

/** ScholahRO's version of one game file, or the file as it was when it isn't a picture this knows (never throws). */
export function recolour(path, body) {
  if (!body) return body;
  if (scholahDrawsKind(path)) { try { const drawn = path.toLowerCase().endsWith('.spr') ? drawSprite(path, body) : drawIcon(path, body); if (drawn) return drawn; } catch { /* recoloured instead */ } }
  if (!scholahRecolours(path)) return body;
  if (scholahDraws(path)) { try { const drawn = drawTexture(path, body); if (drawn) return drawn; } catch { /* recoloured instead */ } }
  if (scholahDrawsEffect(path)) { try { const drawn = drawEffectTexture(path, body); if (drawn) return drawn; } catch { /* recoloured instead */ } }
  if (scholahDrawsWindow(path)) { try { const drawn = drawWindow(path, body); if (drawn) return drawn; } catch { /* recoloured instead */ } }
  const copy = Buffer.from(body);
  try {
    const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
    if (ext === 'pal') { if (copy.length >= 1024) { recolourPalette(copy, 0, 256); return copy; } return body; }
    const out = ext === 'spr' ? recolourSpr(copy) : ext === 'bmp' ? recolourBmp(copy) : ext === 'tga' ? recolourTga(copy) : null;
    return out || body;
  } catch {
    return body;
  }
}
