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
// ScholahRO's own words (ScholahROv1.0.00): its item names in the browser's item tables.
const { scholahLuaPass, scholahTablePass } = await import('./scholah-words.mjs');
const scholahWordsCache = new Map();
const { HOUSE_MAPS } = await import('./house-maps.mjs');
// umiRO's own palettes go out as no-cache (Salem, 2026-12-28: a day's caching kept an older version's colours; patch-skin-tone.mjs).
const { skinRequest, skinPalette, onyxRequest, onyxPalette, headSkinRequest, headSkinPalette, faceColours, faceReference, firstClassBodies, sharedSkinColours, headSkinRow, skinRowHead } = await import('./skin-palettes.mjs');
const { WILD_HOUSES, ROOM_DOORS } = await import('./house-art-list.mjs');
// ScholahRO's own look (scholah-look.mjs): its game files come under /scholah-look/ and its pictures go out in ScholahRO's colours.
const { scholahLookRequest, lookPaths, scholahRecolours, scholahDrawsKind, recolour } = await import('./scholah-look.mjs');
// ScholahRO's own map layouts (scholah-maps.mjs, Salem 2027-01-01 "New layouts"): its maps' .rsw, .gnd and .gat, minimaps and
// ground pictures are drawn from scholah-map-plan.json, the same plan the ScholahRO game server's map cache was drawn from.
const { scholahMapFile, mapRequest } = await import('./scholah-maps.mjs');
let scholahPlan = null;
const scholahMapPlan = () => { if (!scholahPlan) { try { scholahPlan = JSON.parse(readFileSync(new URL('./scholah-map-plan.json', import.meta.url), 'utf8')); } catch { scholahPlan = {}; } } return scholahPlan; };
// ScholahRO's own sounds (scholah-sound.mjs): every data/wav sound effect is made by code from its name, never the game data's recording.
const { scholahSounds, makeSound } = await import('./scholah-sound.mjs');
const scholahSoundCache = new Map();
const scholahCache = new Map(); // recoloured pictures, kept while they fit in SCHOLAH_CACHE_BYTES
let scholahCacheBytes = 0;
const SCHOLAH_CACHE_BYTES = Number(process.env.SCHOLAH_CACHE_MB || 256) * 1024 * 1024;
// ScholahRO's own art (art/scholah/data/..., drawn by art/scholah/make-art.py or made by Salem): sent in place of the game's picture.
const scholahArt = new Map();
function indexArt(dir, rel = '') {
  let names = [];
  try { names = readdirSync(path.join(dir, rel)); } catch { return; }
  for (const n of names) {
    const r = rel ? `${rel}/${n}` : n;
    const st = statSync(path.join(dir, r));
    if (st.isDirectory()) indexArt(dir, r);
    else if (r.startsWith('data/')) scholahArt.set(r.toLowerCase(), path.join(dir, r));
  }
}
indexArt(new URL('./art/scholah/', import.meta.url).pathname);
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
    // ScholahRO (play/umiro.html asks for its game files under /scholah-look/): the same files, with ScholahRO's colours on its pictures.
    const scholahUrl = scholahLookRequest(req.url);
    if (scholahUrl) req.url = scholahUrl;
    if (scholahUrl && (req.method === 'GET' || req.method === 'HEAD')) {
      const paths = lookPaths(req.url);
      if (paths && mapRequest(paths.named)) {
        const body = scholahMapFile(paths.named, scholahMapPlan());
        if (body) {
          res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': body.length, 'cache-control': 'max-age=86400', 'access-control-allow-origin': '*' });
          return res.end(req.method === 'HEAD' ? undefined : body);
        }
      }
    }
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
    if (scholahUrl && (req.method === 'GET' || req.method === 'HEAD')) {
      const paths = lookPaths(req.url);
      if (paths && scholahSounds(paths.named)) {
        let body = scholahSoundCache.get(paths.named);
        if (!body) { body = makeSound(paths.named); if (scholahSoundCache.size < 5000) scholahSoundCache.set(paths.named, body); }
        res.writeHead(200, { 'content-type': 'audio/wav', 'content-length': body.length, 'cache-control': 'max-age=86400', 'access-control-allow-origin': '*' });
        return res.end(req.method === 'HEAD' ? undefined : body);
      }
      const art = paths && scholahArt.get(paths.named.toLowerCase());
      if (art) {
        const body = await readFile(art).catch(() => null);
        if (body) {
          res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': body.length, 'cache-control': 'max-age=86400', 'access-control-allow-origin': '*' });
          return res.end(req.method === 'HEAD' ? undefined : body);
        }
      }
      if (paths && (scholahRecolours(paths.named) || scholahDrawsKind(paths.named))) { // drawn new: also weapons in the players' folders
        let body = scholahCache.get(paths.raw);
        if (!body) {
          const original = await gameOrOverride(paths.raw);
          body = original ? recolour(paths.named, original) : null;
          if (body && scholahCacheBytes + body.length <= SCHOLAH_CACHE_BYTES) { scholahCache.set(paths.raw, body); scholahCacheBytes += body.length; }
        }
        if (body) {
          res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': body.length, 'cache-control': 'max-age=86400', 'access-control-allow-origin': '*' });
          return res.end(req.method === 'HEAD' ? undefined : body);
        }
      }
    }
    // The translation's lua files umiRO changes (umiro-text.mjs LUA_OVERLAYS): umiRO's items and quests, and the item-name settings.
    const luaKey = (req.method === 'GET' || req.method === 'HEAD') ? luaOverlayKey(req.url) : null;
    if (luaKey) {
      let body = withLuaOverlay(luaKey, await gameOrOverride(luaKey));
      // ScholahRO: its own item names in the item tables (scholah-words.mjs), made once per file.
      const wordsPass = scholahUrl ? scholahLuaPass(luaKey) : null;
      if (body && wordsPass) {
        if (!scholahWordsCache.has(luaKey)) scholahWordsCache.set(luaKey, wordsPass(body));
        body = scholahWordsCache.get(luaKey);
      }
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
        let body = await readFile(loose).catch(() => null);
        // ScholahRO: the translation's item names (SystemEN/LuaFiles514/itemInfo.lua) in its own words (scholah-words.mjs).
        const looseKey = scholahUrl ? decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '').replace(/\\/g, '/').replace(/^data\//i, '').toLowerCase() : '';
        const loosePass = looseKey ? scholahLuaPass(looseKey) : null;
        if (body && loosePass) {
          if (!scholahWordsCache.has(looseKey)) scholahWordsCache.set(looseKey, loosePass(body));
          body = scholahWordsCache.get(looseKey);
        }
        if (body) {
          res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': body.length, 'cache-control': 'max-age=3600', 'access-control-allow-origin': '*' });
          return res.end(req.method === 'HEAD' ? undefined : body);
        }
      }
      return app(req, res);
    }
    try {
      let body = withOverlay(key, await gameOrOverride(key));
      const tablePass = scholahUrl ? scholahTablePass(key) : null;
      if (tablePass) {
        if (!scholahWordsCache.has(key)) scholahWordsCache.set(key, tablePass(body));
        body = scholahWordsCache.get(key);
      }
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
