// umiRO browser-client server (umiro/README.md): roBrowserLegacy-RemoteClient-JS, started the same way as its own
// start-prod.js, with one addition: umiRO's custom maps (Salem's umi_town, umi_hall...) borrow an official map's art.
// When the browser asks for data/umi_town.rsw (or .gnd, .gat, the minimap .bmp), it gets the official map's file named
// in map-aliases.txt. And the text tables for item names, pictures, descriptions, quest titles and map names get Salem's
// own lines added after the official ones (umiro-text.mjs). The official files stay in the mounted game data; nothing is copied.
process.env.NODE_ENV = 'production';
const { default: path } = await import('node:path');
const { readFileSync, readdirSync, statSync } = await import('node:fs');
const { readFile } = await import('node:fs/promises');
const { default: http } = await import('node:http');
await import('./src/env.js');
const { default: Client } = await import('./src/controllers/clientController.js');
const { createApp, resolveCorsOrigins } = await import('./src/app.js');
const { readAliases, aliasUrl } = await import('./map-aliases.mjs');
const { overlayKey, withOverlay, luaOverlayKey, withLuaOverlay } = await import('./umiro-text.mjs');
const { HOUSE_MAPS } = await import('./house-maps.mjs');
// umiRO's own palettes go out as no-cache (Salem, 2026-12-28: a day's caching kept an older version's colours; patch-skin-tone.mjs).
const { skinRequest, skinPalette, onyxRequest, onyxPalette, headSkinRequest, headSkinPalette, faceColours, faceReference, firstClassBodies, sharedSkinColours, headSkinRow, skinRowHead } = await import('./skin-palettes.mjs');
const { WILD_HOUSES, ROOM_DOORS } = await import('./house-art-list.mjs');
const { parseRsw, parseGat, buildingAtDoor, pickFor, withHouseArt } = await import('./house-art.mjs');

// House art (house-art.mjs): a field or dungeon map with wild houses gets each house's borrowed town building added to its map
// file. Made once per map and kept; any failure serves the map's own file.
const houseArtCache = new Map();
const fileSize = new Map();
async function gameFile(key) { return Client.getFile(key).catch(() => null); }
async function modelSize(filename) {
  const key = `data/model/${filename.replace(/\\/g, '/')}`.toLowerCase();
  if (!fileSize.has(key)) fileSize.set(key, (await gameFile(key))?.length || 0);
  return fileSize.get(key);
}
const townCache = new Map();
async function town(map) {
  if (!townCache.has(map)) {
    townCache.set(map, (async () => {
      const rsw = parseRsw(await gameFile(`data/${map}.rsw`)), gat = parseGat(await gameFile(`data/${map}.gat`));
      if (!rsw || !gat) return null;
      for (const m of rsw.models) await modelSize(m.filename);
      return { rsw, gat };
    })());
  }
  return townCache.get(map);
}
async function houseArtFor(map) {
  if (!houseArtCache.has(map)) {
    houseArtCache.set(map, (async () => {
      const art = aliases.get(map) || map; // a custom map (umi_w050) draws an official map's art (map-aliases.txt)
      const original = await gameFile(`data/${art}.rsw`);
      try {
        const houses = WILD_HOUSES[map];
        const gat = await gameFile(`data/${art}.gat`);
        const picks = new Map();
        for (const [id, , , room] of houses) {
          const door = pickFor(id, ROOM_DOORS[room] || []);
          const t = door && await town(door[0]);
          picks.set(id, t ? buildingAtDoor(t.rsw, t.gat, [door[1], door[2]], (f) => fileSize.get(`data/model/${f.replace(/\\/g, '/')}`.toLowerCase()) || 0) : null);
        }
        const { buf, placed } = withHouseArt(original, gat, houses, (room, id) => picks.get(id));
        console.log(`[umiRO client] house art: ${map} ${placed} of ${houses.length} houses`);
        return buf;
      } catch (err) {
        console.error('[umiRO client] house art', map, err.message);
        return original;
      }
    })());
  }
  return houseArtCache.get(map);
}
/** "prt_fild08" for a request of data/prt_fild08.rsw (any spelling of the path), when that map has wild houses. */
function houseArtMap(url) {
  let p;
  try { p = decodeURIComponent(new URL(url, 'http://x').pathname); } catch { return null; }
  const m = p.replace(/\\/g, '/').match(/(?:^|\/)data\/([a-z0-9_@-]{1,15})\.rsw$/i);
  return m && WILD_HOUSES[m[1].toLowerCase()] ? m[1].toLowerCase() : null;
}

// The English translation (Salem, 2026-12-27; README "English game text") sits in the loose data folder (DATA_OVERRIDE_PATH), which
// the remote client reads before the GRF, but only when a request's letters match a file's exactly. The game asks for some files in
// other letter case than the translation spells them (SystemEN/iteminfo.lua for itemInfo.lua), so a list of the folder's files by
// lower-case name is made once at start, and a request for any of them is answered from the folder whatever its letter case. Only
// files in that list are ever read (no path from a request reaches the disk).
const overrideFiles = new Map(); // "systemen/iteminfo.lua" -> absolute path
function indexOverride(dir, rel = '') {
  let names;
  try { names = readdirSync(path.join(dir, rel)); } catch { return; }
  for (const name of names) {
    const r = rel ? `${rel}/${name}` : name;
    let st;
    try { st = statSync(path.join(dir, r)); } catch { continue; }
    if (st.isDirectory()) indexOverride(dir, r);
    else if (st.isFile() && overrideFiles.size < 200000) overrideFiles.set(r.toLowerCase(), path.join(dir, r));
  }
}
if (process.env.DATA_OVERRIDE_PATH) indexOverride(path.resolve(process.env.DATA_OVERRIDE_PATH));
/** The loose file for a request ("/data/texture/.../btn_ok.bmp" or "/SystemEN/itemInfo.lua"), or null. */
function overrideFor(url) {
  let p;
  try { p = decodeURIComponent(new URL(url, 'http://x').pathname); } catch { return null; }
  const key = p.replace(/^\/+/, '').replace(/\\/g, '/').toLowerCase();
  return overrideFiles.get(key.replace(/^data\//, '')) || null;
}
/** A game file by its key: the loose translation first (any letter case), then the game data. */
async function gameOrOverride(key) {
  const loose = overrideFor(`/${key}`);
  if (loose) return readFile(loose).catch(() => null);
  return Client.getFile(key).catch(() => null);
}

// Custom maps (map-aliases.txt) and the wild houses' copied indoor maps (house-maps.mjs) draw the official map's art.
const aliases = readAliases(readFileSync(new URL('./map-aliases.txt', import.meta.url), 'utf8'));
for (const [map, [official]] of Object.entries(HOUSE_MAPS)) aliases.set(map, official);

{
  await Client.init();
  const corsOrigins = resolveCorsOrigins(process.env.CORS_ORIGINS, process.env.CLIENT_PUBLIC_URL || 'http://localhost:2601');
  const app = createApp({
    isProd: true,
    corsOrigins,
    validationStatus: { status: 'ok', timestamp: new Date().toISOString(), hasWarnings: false, summary: 'umiRO client' },
    staticRoot: path.resolve(process.env.ROBROWSER_PATH || '/robrowser'),
  });
  const port = Number(process.env.PORT || 2601);
  // The skin colours for a sex (skin-palettes.mjs headSkinRow, or sharedSkinColours), worked out once per sex.
  const sharedSkin = new Map();
  const sharedFor = (sex) => {
    // OneeeMorePatchhh: first the head's skin row (entries 128 to 135 of hair style 2's head, skin-palettes.mjs headSkinRow); only if
    // that has no skin colours, the colours every first-class body shares (round 6, too wide on the real art).
    if (!sharedSkin.has(sex)) sharedSkin.set(sex, Client.getFile(skinRowHead(sex)).catch(() => null).then((head) => headSkinRow(head)
      || Promise.all(firstClassBodies(sex).map((f) => Client.getFile(f).catch(() => null))).then((all) => sharedSkinColours(all.filter(Boolean)))).catch(() => null));
    return sharedSkin.get(sex);
  };
  http.createServer(async (req, res) => {
    // Skin tones and Salem's teams (skin-palettes.mjs): body palettes 100 to 203 are made from the class's own sprite colours.
    const skin = (req.method === 'GET' || req.method === 'HEAD') ? skinRequest(req.url) : null;
    if (skin) {
      // The face's colours (hair style 2's two dyes) tell which of the body's entries are skin (skin-palettes.mjs skinEntries).
      // A Doram has no skin tone and a human head of no use here: only the team's dye (Salem's Server), on its own colours.
      const ref = skin.doram ? null : faceReference(skin);
      const face = ref ? faceColours(await Client.getFile(ref.a).catch(() => null), await Client.getFile(ref.b).catch(() => null)) : null;
      // Round 6: first the colours every first class of this sex shares (the real art keeps no skin row; Salem's VPS check).
      const shared = skin.doram ? null : await sharedFor(skin.sprite.split('/').slice(-2, -1)[0]);
      const pal = skinPalette(await Client.getFile(skin.sprite).catch(() => null), skin.tone, face, shared, skin.team);
      if (!pal) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': pal.length, 'cache-control': 'no-cache', 'access-control-allow-origin': '*' });
      return res.end(req.method === 'HEAD' ? undefined : pal);
    }
    // The face with the skin tone (skin-palettes.mjs): the head's palette (its own colours, a hair dye or Onyx) with entries 128 to 135 toned.
    const face = (req.method === 'GET' || req.method === 'HEAD') ? headSkinRequest(req.url) : null;
    if (face) {
      const get = (f) => Client.getFile(f).catch(() => null);
      const base = face.onyx ? onyxPalette(await get(face.onyx.a), await get(face.onyx.b)) : await get(face.sprite || face.palette);
      const pal = headSkinPalette(base, face.tone, await get(face.dyes.a), await get(face.dyes.b), await sharedFor(face.sex));
      if (!pal) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': pal.length, 'cache-control': 'no-cache', 'access-control-allow-origin': '*' });
      return res.end(req.method === 'HEAD' ? undefined : pal);
    }
    // Onyx hair (skin-palettes.mjs): hair palette 100 is made from the style's own dye palettes 1 and 2.
    const onyx = (req.method === 'GET' || req.method === 'HEAD') ? onyxRequest(req.url) : null;
    if (onyx) {
      const pal = onyxPalette(await Client.getFile(onyx.a).catch(() => null), await Client.getFile(onyx.b).catch(() => null));
      if (!pal) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': pal.length, 'cache-control': 'no-cache', 'access-control-allow-origin': '*' });
      return res.end(req.method === 'HEAD' ? undefined : pal);
    }
    const artMap = (req.method === 'GET' || req.method === 'HEAD') ? houseArtMap(req.url) : null;
    if (artMap) {
      const body = await houseArtFor(artMap);
      if (body) {
        res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': body.length, 'cache-control': 'max-age=3600', 'access-control-allow-origin': '*' });
        return res.end(req.method === 'HEAD' ? undefined : body);
      }
    }
    req.url = aliasUrl(req.url, aliases);
    // The translation's lua files umiRO changes (umiro-text.mjs LUA_OVERLAYS): umiRO's items and quests, and the item-name settings.
    const luaKey = (req.method === 'GET' || req.method === 'HEAD') ? luaOverlayKey(req.url) : null;
    if (luaKey) {
      const body = withLuaOverlay(luaKey, await gameOrOverride(luaKey));
      if (body) {
        res.writeHead(200, { 'content-type': 'text/plain; charset=x-user-defined', 'content-length': body.length, 'cache-control': 'no-cache', 'access-control-allow-origin': '*' });
        return res.end(req.method === 'HEAD' ? undefined : body);
      }
    }
    const key = (req.method === 'GET' || req.method === 'HEAD') ? overlayKey(req.url) : null;
    if (!key) {
      // A file of the English translation, in whatever letter case the game asked for it.
      const loose = (req.method === 'GET' || req.method === 'HEAD') ? overrideFor(req.url) : null;
      if (loose) {
        const body = await readFile(loose).catch(() => null);
        if (body) {
          res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': body.length, 'cache-control': 'max-age=3600', 'access-control-allow-origin': '*' });
          return res.end(req.method === 'HEAD' ? undefined : body);
        }
      }
      return app(req, res);
    }
    try {
      const body = withOverlay(key, await gameOrOverride(key));
      res.writeHead(200, { 'content-type': 'text/plain; charset=x-user-defined', 'content-length': body.length, 'cache-control': 'no-cache', 'access-control-allow-origin': '*' });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (err) {
      console.error('[umiRO client] text table', key, err.message);
      app(req, res);
    }
  })
    .listen(port, () => console.log(`[umiRO client] ready on ${port}; ${overrideFiles.size} loose translation files; custom map aliases: ${[...aliases].map(([a, b]) => `${a}=${b}`).join(', ') || 'none'}`));
  if (process.env.CACHE_WARM_UP === 'true') Client.warmCache([], parseInt(process.env.CACHE_WARM_UP_LIMIT, 10) || 300).catch(() => {});
}
