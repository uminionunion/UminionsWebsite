// umiRO skin tones (Salem's Union Mirror, rathena/npc/salem/salem_skin.txt): body palettes 100 to 111. The browser asks for
// data/palette/몸/<class>_<sex>_<n>.pal (the names in the game's own Korean code page); for n = 100 to 111 this server makes the
// palette itself from that class's body sprite (data/sprite/인간족/몸통/<sex>/<class>_<sex>.spr, whose last 1,024 bytes are its
// colours), recolouring only the skin shades to the chosen tone and keeping their light and shade. No new game file is needed.
// Skin shades are found by colour (warm, light, not too vivid), so a class whose clothes are skin-coloured may see those change
// too; look at each class in the game before opening (README "Skin tones").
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

/** The sprite's palette with its skin shades turned to tone `tone`, as a 1,024-byte .pal file. */
export function skinPalette(spr, tone) {
  if (!spr || spr.length < 1024 + 6) return null;
  const out = Buffer.from(spr.subarray(spr.length - 1024));
  const skin = [];
  for (let i = 1; i < 256; i++) if (isSkin(out[i * 4], out[i * 4 + 1], out[i * 4 + 2])) skin.push(i);
  if (!skin.length) return out;
  const light = Math.max(...skin.map((i) => out[i * 4]));
  const [tr, tg, tb] = TONES[tone];
  for (const i of skin) {
    const k = out[i * 4] / light; // this shade's lightness against the lightest skin shade
    out[i * 4] = Math.min(255, Math.round(tr * k));
    out[i * 4 + 1] = Math.min(255, Math.round(tg * k));
    out[i * 4 + 2] = Math.min(255, Math.round(tb * k));
  }
  return out;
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
