// umiRO browser-client server (umiro/README.md): roBrowserLegacy-RemoteClient-JS, started the same way as its own
// start-prod.js, with one addition: umiRO's custom maps (Salem's umi_town, umi_hall...) borrow an official map's art.
// When the browser asks for data/umi_town.rsw (or .gnd, .gat, the minimap .bmp), it gets the official map's file named
// in map-aliases.txt. And the text tables for item names, pictures, descriptions, quest titles and map names get Salem's
// own lines added after the official ones (umiro-text.mjs). The official files stay in the mounted game data; nothing is copied.
process.env.NODE_ENV = 'production';
const { default: path } = await import('node:path');
const { readFileSync } = await import('node:fs');
const { default: http } = await import('node:http');
await import('./src/env.js');
const { default: Client } = await import('./src/controllers/clientController.js');
const { createApp, resolveCorsOrigins } = await import('./src/app.js');
const { readAliases, aliasUrl } = await import('./map-aliases.mjs');
const { overlayKey, withOverlay } = await import('./umiro-text.mjs');
const { HOUSE_MAPS } = await import('./house-maps.mjs');
const { skinRequest, skinPalette } = await import('./skin-palettes.mjs');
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
  http.createServer(async (req, res) => {
    // Skin tones (skin-palettes.mjs): body palettes 100 to 111 are made from the class's own sprite colours.
    const skin = (req.method === 'GET' || req.method === 'HEAD') ? skinRequest(req.url) : null;
    if (skin) {
      const pal = skinPalette(await Client.getFile(skin.sprite).catch(() => null), skin.tone);
      if (!pal) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': pal.length, 'cache-control': 'max-age=86400', 'access-control-allow-origin': '*' });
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
    const key = (req.method === 'GET' || req.method === 'HEAD') ? overlayKey(req.url) : null;
    if (!key) return app(req, res);
    try {
      const body = withOverlay(key, await Client.getFile(key).catch(() => null));
      res.writeHead(200, { 'content-type': 'text/plain; charset=x-user-defined', 'content-length': body.length, 'cache-control': 'no-cache', 'access-control-allow-origin': '*' });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (err) {
      console.error('[umiRO client] text table', key, err.message);
      app(req, res);
    }
  })
    .listen(port, () => console.log(`[umiRO client] ready on ${port}; custom map aliases: ${[...aliases].map(([a, b]) => `${a}=${b}`).join(', ') || 'none'}`));
  if (process.env.CACHE_WARM_UP === 'true') Client.warmCache([], parseInt(process.env.CACHE_WARM_UP_LIMIT, 10) || 300).catch(() => {});
}
