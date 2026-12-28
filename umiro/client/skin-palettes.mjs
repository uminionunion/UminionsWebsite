// umiRO skin tones (every world's creation screen, and Salem's Union Mirror, rathena/npc/salem/salem_skin.txt): body palettes 100 to
// 111. The browser asks for data/palette/몸/<class>_<sex>_<n>.pal (the names in the game's own Korean code page); for n = 100 to 111
// this server makes the palette itself from that class's body sprite (data/sprite/인간족/몸통/<sex>/<class>_<sex>.spr, whose last
// 1,024 bytes are its colours), recolouring only the skin's shades to the chosen tone and keeping their light and shade. The face
// is in the head sprite, so the client also asks for the head's palette with the tone (headSkinRequest below). No new game file.
//
// Which shades are skin (Salem, 2026-12-28: the first try "is changing the dye of the clothes; not the skin"): Gravity's character
// sprites keep the skin's eight shades in one row of the palette, entries 128 to 135, in the body sprites and in the head sprites
// alike (that row is what RO palette tools change to make skin-tone palettes, for example RO-Palette-Batch-Edit, which rewrites
// bytes 512 to 543 of each body palette). So a tone rewrites entries 128 to 135, and any other entry with exactly one of those
// colours. ~~Skin shades found by colour (warm, light, not too vivid)~~: that picked a Novice's tan clothes and missed its skin.
// Only if entries 128 to 135 hold nothing skin-like (a sprite drawn another way) does the colour test decide, as before.
export const SKIN_FIRST = 100;
// White, Fair, Tan, Caramel, Golden yellow, Olive, Brown, Black, Pink, Purple, Green, Blue: the lightest shade of each.
export const TONES = [
  [255, 236, 222], [250, 218, 190], [222, 174, 128], [198, 138, 82], [246, 214, 112], [196, 170, 116],
  [150, 96, 62], [92, 58, 40], [255, 168, 196], [178, 120, 226], [120, 206, 120], [118, 166, 240],
];
const BODY = '\u00b8\u00f6'; // 몸 in CP949, as the browser's path spells it
const SPRITE = 'data/sprite/\u00c0\u00ce\u00b0\u00a3\u00c1\u00b7/\u00b8\u00f6\u00c5\u00eb/'; // 인간족/몸통/
const PAL = new RegExp(`^data/palette/${BODY}/(.+)_(\u00b3\u00b2|\u00bf\u00a9)_(\\d+)\\.pal$`, 'i'); // _남_ or _여_

/** For a skin-tone palette request, the tone (0 to 11) and the body sprite's file key; null for anything else. */
export function skinRequest(url) {
  let path;
  try { path = decodeURIComponent(new URL(url, 'http://x').pathname); } catch { return null; }
  const m = path.replace(/^\/+/, '').replace(/\\/g, '/').match(PAL);
  if (!m) return null;
  const tone = Number(m[3]) - SKIN_FIRST;
  if (!(tone >= 0 && tone < TONES.length)) return null;
  // Not lowercased: the client server's own lookup ignores case, and lowercasing the CP949 bytes (read as Latin-1) would change them.
  return { tone, sprite: `${SPRITE}${m[2]}/${m[1]}_${m[2]}.spr` };
}

/** Is this colour a skin shade? Warm (hue 8 to 40 degrees), red >= green >= blue, light enough, not grey, not vivid. */
export function isSkin(r, g, b) {
  if (!(r >= g && g >= b) || r < 70) return false;
  const max = r, min = b, s = (max - min) / max;
  if (s < 0.12 || s > 0.7) return false;
  const h = max === min ? 0 : 60 * ((g - b) / (max - min));
  return h >= 8 && h <= 40;
}

export const SKIN_SLOTS = [128, 129, 130, 131, 132, 133, 134, 135];
const rgbAt = (pal, i) => [pal[i * 4], pal[i * 4 + 1], pal[i * 4 + 2]];
const lum = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;
/** Loosely skin-coloured: warm and light enough (eyes, outlines and lips are not). */
const skinish = ([r, g, b]) => r >= g && g >= b && r >= 90 && r - b >= 25;
const near = (x, y, d) => Math.abs(x[0] - y[0]) <= d && Math.abs(x[1] - y[1]) <= d && Math.abs(x[2] - y[2]) <= d;
/** A head's face colours: the entries that are the same in two of its hair dyes (so not hair) and skin-coloured. */
export function faceColours(dyeA, dyeB) {
  if (!dyeA || !dyeB || dyeA.length < 1024 || dyeB.length < 1024) return null;
  const out = [];
  for (let i = 1; i < 256; i++) {
    const a = rgbAt(dyeA, i), b = rgbAt(dyeB, i);
    if (a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && skinish(a)) out.push(a);
  }
  return out.length ? out : null;
}
// ---- Skin from the colours every class shares (round 6, Salem 2026-12-28) ------------------------------------------------------
// Salem's check on the VPS showed Gravity's real Novice, Swordman and Magician bodies keep entries 128 to 135 as filler (ff00ff), so the
// skin row is not there in this art, and the head's dye palettes gave no face colours. Every class wears different clothes, but they
// all have the same skin. So the skin is the warm, light colours that most first-class bodies of a sex actually draw with (Novice,
// Swordman, Magician, Archer, Acolyte, Merchant, Thief), and a class's skin entries are its own entries with those colours. A
// Novice's tan clothes are its own, so they stay. check-skin.mjs (in the game page's container) prints what this finds on the VPS.
// 초보자 (Novice), 검사 (Swordman), 마법사 (Magician), 궁수 (Archer), 성직자 (Acolyte), 상인 (Merchant), 도둑 (Thief), as the browser spells them
const FIRST_CLASSES = ['\u00c3\u00ca\u00ba\u00b8\u00c0\u00da', '\u00b0\u00cb\u00bb\u00e7', '\u00b8\u00b6\u00b9\u00fd\u00bb\u00e7', '\u00b1\u00c3\u00bc\u00f6', '\u00bc\u00ba\u00c1\u00f7\u00c0\u00da', '\u00bb\u00f3\u00c0\u00ce', '\u00b5\u00b5\u00b5\u00cf'];
/** The first-class body sprites of a sex ('\u00b3\u00b2' 남 or '\u00bf\u00a9' 여), whose shared colours are the skin. */
export function firstClassBodies(sex) {
  return FIRST_CLASSES.map((c) => `${SPRITE}${sex}/${c}_${sex}.spr`);
}
/** How many pixels of a sprite use each palette entry (256 numbers), from its indexed frames; null when it can't be read. */
export function sprUsage(spr) {
  try {
    if (!spr || spr.length < 1030 || spr[0] !== 0x53 || spr[1] !== 0x50) return null; // "SP"
    const ver = spr[3] + spr[2] / 10;
    const count = spr.readUInt16LE(4);
    let pos = ver >= 2 ? 8 : 6;
    const used = new Array(256).fill(0);
    for (let f = 0; f < count; f++) {
      const w = spr.readUInt16LE(pos), h = spr.readUInt16LE(pos + 2);
      pos += 4;
      if (ver >= 2.1) { // run-length: a 0 is followed by how many 0s
        const size = spr.readUInt16LE(pos); pos += 2;
        const end = pos + size;
        while (pos < end) {
          const v = spr[pos++];
          if (v === 0) pos++; else used[v]++;
        }
      } else {
        for (let i = 0; i < w * h; i++) used[spr[pos + i]]++;
        pos += w * h;
      }
    }
    return used;
  } catch { return null; }
}
const looseSkin = ([r, g, b]) => r >= g && g >= b && r >= 80 && r - b >= 25 && !(r === 255 && g === 0 && b === 255);
/** The skin colours: warm, light colours drawn by at least 60% of the given body sprites (each counted once). */
export function sharedSkinColours(sprites) {
  const sets = [];
  for (const spr of sprites) {
    const used = sprUsage(spr);
    if (!used) continue;
    const pal = spr.subarray(spr.length - 1024);
    const cols = [];
    for (let i = 1; i < 256; i++) if (used[i] > 0 && looseSkin(rgbAt(pal, i))) cols.push(rgbAt(pal, i));
    sets.push(cols);
  }
  if (sets.length < 3) return null;
  const need = Math.max(3, Math.ceil(sets.length * 0.6));
  const out = [];
  for (const cols of sets) for (const c of cols) {
    if (out.some((o) => near(o, c, 4))) continue;
    if (sets.filter((other) => other.some((o) => near(o, c, 8))).length >= need) out.push(c);
  }
  return out.length ? out : null;
}

/**
 * The palette entries that are skin. Four ways, best first:
 * 0. With `shared` (sharedSkinColours: the colours most first-class bodies draw with): this sprite's drawn entries with those colours.
 * 1. With `face` (the colours of a head's face, faceColours): every entry within a few steps of a face colour. Gravity paints the face
 *    and the body's skin with the same colours (they meet at the neck), and clothes rarely hit those exact colours.
 * 2. Entries 128 to 135, the skin's row in Gravity's character palettes, and any entry with one of their colours.
 * 3. The colour test (warm, light, not vivid), only for a sprite drawn some other way.
 */
export function skinEntries(pal, face = null, shared = null, used = null) {
  if (shared && shared.length >= 2) {
    const hit = [];
    for (let i = 1; i < 256; i++) { const c = rgbAt(pal, i); if ((!used || used[i] > 0) && c[0] + c[1] + c[2] > 0 && shared.some((f) => near(c, f, 8))) hit.push(i); }
    if (hit.length >= 2) return hit;
  }
  if (face && face.length >= 2) {
    const hit = [];
    for (let i = 1; i < 256; i++) { const c = rgbAt(pal, i); if (c[0] + c[1] + c[2] > 0 && face.some((f) => near(c, f, 6))) hit.push(i); }
    if (hit.length >= 3) return hit;
  }
  const slots = SKIN_SLOTS.filter((i) => skinish(rgbAt(pal, i)));
  if (slots.length >= 3) {
    const colours = new Set(slots.map((i) => rgbAt(pal, i).join(',')));
    const all = new Set(slots);
    for (let i = 1; i < 256; i++) if (colours.has(rgbAt(pal, i).join(','))) all.add(i);
    return [...all].sort((x, y) => x - y);
  }
  const found = [];
  for (let i = 1; i < 256; i++) if (isSkin(...rgbAt(pal, i))) found.push(i);
  return found;
}
/** Turns palette `pal` (1,024 bytes, changed in place) to skin tone `tone`, keeping each shade's light against the lightest. */
export function recolourSkin(pal, tone, face = null, entries = null, shared = null, used = null) {
  const skin = entries || skinEntries(pal, face, shared, used);
  if (!skin.length) return pal;
  const light = Math.max(1, ...skin.map((i) => lum(rgbAt(pal, i))));
  const [tr, tg, tb] = TONES[tone];
  for (const i of skin) {
    const k = lum(rgbAt(pal, i)) / light;
    pal[i * 4] = Math.min(255, Math.round(tr * k));
    pal[i * 4 + 1] = Math.min(255, Math.round(tg * k));
    pal[i * 4 + 2] = Math.min(255, Math.round(tb * k));
  }
  return pal;
}

/** The sprite's palette with its skin shades turned to tone `tone`, as a 1,024-byte .pal file (`face`: faceColours of a head). */
export function skinPalette(spr, tone, face = null, shared = null) {
  if (!spr || spr.length < 1024 + 6) return null;
  return recolourSkin(Buffer.from(spr.subarray(spr.length - 1024)), tone, face, null, shared, sprUsage(spr));
}
/** The two hair dyes of hair style 2 for the body's sex, whose face colours tell which body entries are skin. */
export function faceReference(bodyRequest) {
  const sex = bodyRequest.sprite.split('/').slice(-2, -1)[0];
  return { a: `data/palette/${HEAD}/${HEAD}2_${sex}_1.pal`, b: `data/palette/${HEAD}/${HEAD}2_${sex}_2.pal` };
}

// ---- Onyx hair (Salem, 2026-12-28: "pitchblack hair too (called; "Onyx")"), humans only ----------------------------------------
// The creation window's Onyx square asks for hair palette 100: data/palette/머리/머리<style>_<sex>_100.pal. Gravity's files give each
// style its dye palettes 1 to 8, which differ from each other only in the hair's shades. This server reads two of them, finds the
// shades that differ (the hair), and turns those to near-black, keeping their light and shade with a faint blue shine; the face and
// everything else stay as they are. No new game file is needed.
export const ONYX_HAIR = 100;
const HEAD = '\u00b8\u00d3\u00b8\u00ae'; // 머리 in CP949
const HAIR_PAL = new RegExp(`^data/palette/${HEAD}/${HEAD}(\\d+)_(\u00b3\u00b2|\u00bf\u00a9)_(\\d+)\\.pal$`, 'i');

/** For an Onyx hair palette request, the two dye palettes to compare; null for anything else (Doram hair is in another folder). */
export function onyxRequest(url) {
  let p;
  try { p = decodeURIComponent(new URL(url, 'http://x').pathname); } catch { return null; }
  const m = p.replace(/^\/+/, '').replace(/\\/g, '/').match(HAIR_PAL);
  if (!m || Number(m[3]) !== ONYX_HAIR) return null;
  const base = `data/palette/${HEAD}/${HEAD}${m[1]}_${m[2]}_`;
  return { a: `${base}1.pal`, b: `${base}2.pal` };
}

/** Palette `a` with every shade that differs between `a` and `b` (the hair) turned to onyx, as a 1,024-byte .pal file. */
export function onyxPalette(a, b) {
  if (!a || !b || a.length < 1024 || b.length < 1024) return null;
  const out = Buffer.from(a.subarray(0, 1024));
  const hair = [];
  for (let i = 1; i < 256; i++) {
    const k = i * 4;
    if (a[k] !== b[k] || a[k + 1] !== b[k + 1] || a[k + 2] !== b[k + 2]) hair.push(i);
  }
  if (!hair.length) return out;
  const lum = (i) => 0.299 * a[i * 4] + 0.587 * a[i * 4 + 1] + 0.114 * a[i * 4 + 2];
  const light = Math.max(1, ...hair.map(lum));
  for (const i of hair) {
    const k = lum(i) / light; // 0 (darkest) to 1 (lightest shade of this hair)
    out[i * 4] = Math.round(10 + 46 * k);
    out[i * 4 + 1] = Math.round(10 + 48 * k);
    out[i * 4 + 2] = Math.round(14 + 60 * k);
  }
  return out;
}

// ---- The face takes the skin tone too (Salem, 2026-12-28: "do the skin tone") ------------------------------------------------------
// A character's face is drawn from its head sprite, so the client (patch-skin-tone.mjs) asks for the head's palette with the body's
// tone added: data/palette/머리/머리<style>_<sex>_<hair>_s<100 + tone>.pal. Hair 0 is the head sprite's own colours, 100 is Onyx, and
// any other hair colour is Gravity's dye palette for it; then entries 128 to 135 (the face's skin) take the tone.
const HEAD_SKIN = new RegExp(`^data/palette/${HEAD}/${HEAD}(\\d+)_(\u00b3\u00b2|\u00bf\u00a9)_(\\d+)_s(\\d+)\\.pal$`, 'i');
const HEAD_SPRITE = 'data/sprite/\u00c0\u00ce\u00b0\u00a3\u00c1\u00b7/\u00b8\u00d3\u00b8\u00ae\u00c5\u00eb/'; // 인간족/머리통/
/** For a face-with-skin-tone palette request: what to start from (sprite, hair palette, or Onyx's two) and the tone; null otherwise. */
export function headSkinRequest(url) {
  let p;
  try { p = decodeURIComponent(new URL(url, 'http://x').pathname); } catch { return null; }
  const m = p.replace(/^\/+/, '').replace(/\\/g, '/').match(HEAD_SKIN);
  if (!m) return null;
  const tone = Number(m[4]) - SKIN_FIRST;
  if (!(tone >= 0 && tone < TONES.length)) return null;
  const [, style, sex, hairText] = m;
  const hair = Number(hairText);
  const base = `data/palette/${HEAD}/${HEAD}${style}_${sex}_`;
  return {
    tone, hair,
    sprite: hair === 0 ? `${HEAD_SPRITE}${sex}/${style}_${sex}.spr` : null,
    palette: hair !== 0 && hair !== ONYX_HAIR ? `${base}${hair}.pal` : null,
    onyx: hair === ONYX_HAIR ? { a: `${base}1.pal`, b: `${base}2.pal` } : null,
    dyes: { a: `${base}1.pal`, b: `${base}2.pal` }, // which entries are hair, so the face's skin is the rest
    sex, // for the colours every class of this sex shares (firstClassBodies)
  };
}
/** The face palette: `base` (1,024 bytes, or a sprite whose last 1,024 bytes are its colours) with the face's skin turned to `tone`.
 *  `dyeA`/`dyeB` are the style's hair dyes 1 and 2: entries that differ between them are hair and never change; of the rest, the
 *  skin-coloured ones are the face. Without the dyes, entries 128 to 135 (or the colour test) decide. */
export function headSkinPalette(base, tone, dyeA = null, dyeB = null, shared = null) {
  if (!base || base.length < 1024) return null;
  const pal = Buffer.from(base.subarray(base.length - 1024));
  const dyes = dyeA && dyeB && dyeA.length >= 1024 && dyeB.length >= 1024;
  const hair = (i) => dyes && rgbAt(dyeA, i).join(',') !== rgbAt(dyeB, i).join(',');
  if (shared && shared.length >= 2) { // round 6: the face's entries with the skin colours every class shares (never a hair entry)
    const face = [];
    for (let i = 1; i < 256; i++) { const c = rgbAt(pal, i); if (!hair(i) && c[0] + c[1] + c[2] > 0 && shared.some((f) => near(c, f, 8))) face.push(i); }
    if (face.length >= 2) return recolourSkin(pal, tone, null, face);
  }
  if (dyes) {
    const face = [];
    for (let i = 1; i < 256; i++) {
      const a = rgbAt(dyeA, i), b = rgbAt(dyeB, i);
      if (a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && skinish(rgbAt(pal, i))) face.push(i);
    }
    if (face.length >= 2) return recolourSkin(pal, tone, null, face);
  }
  return recolourSkin(pal, tone);
}
