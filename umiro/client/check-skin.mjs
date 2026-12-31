// umiRO: what the skin tones change in Gravity's real art (Salem, 2026-12-28). Runs inside the game page's container, so it reads the
// game data the same way the game does and uses the same code (skin-palettes.mjs). It prints colour numbers and entry numbers only;
// no game file is copied anywhere. On the VPS (Hostinger's terminal), from anywhere:
//     docker exec $(docker ps -qf name=umiro-client) node /app/check-skin.mjs
process.env.NODE_ENV = 'production';
await import('./src/env.js');
const { default: Client } = await import('./src/controllers/clientController.js');
const S = await import('./skin-palettes.mjs');
// The game's data files (data.grf) are opened by init, as the game page's server does when it starts (umiro-client.mjs). Without
// it only loose files are found, so Salem's first run (2026-12-28) showed every body as missing.
await Client.init();
const get = (f) => Client.getFile(f).catch(() => null);
const hex = (c) => c.map((v) => v.toString(16).padStart(2, '0')).join('');
const rgb = (pal, i) => [pal[i * 4], pal[i * 4 + 1], pal[i * 4 + 2]];
const NAMES = ['Novice', 'Swordman', 'Magician', 'Archer', 'Acolyte', 'Merchant', 'Thief'];
for (const [sex, label] of [['\u00bf\u00a9', 'female'], ['\u00b3\u00b2', 'male']]) {
  const files = S.firstClassBodies(sex);
  const sprites = await Promise.all(files.map(get));
  console.log(`--- ${label}: first-class bodies read: ${sprites.map((s, i) => (s ? NAMES[i] : `${NAMES[i]} (missing)`)).join(', ')}`);
  const wide = S.sharedSkinColours(sprites.filter(Boolean));
  console.log(`  colours every class shares (${wide ? wide.length : 0}; too many on the real art, only used without a head row)`);
  const row = S.headSkinRow(await get(S.skinRowHead(sex)));
  console.log(`  skin colours from the head's row 128 to 135 (${row ? row.length : 0}): ${row ? row.map(hex).join(' ') : 'none found'}`);
  const shared = row || wide;
  const novice = sprites[0];
  if (!novice) continue;
  const used = S.sprUsage(novice);
  const pal = novice.subarray(novice.length - 1024);
  const drawn = [];
  for (let i = 1; i < 256; i++) if (used && used[i] > 0) drawn.push(i);
  console.log(`  Novice ${label} draws with ${drawn.length} entries: ${drawn.map((i) => `${i}=${hex(rgb(pal, i))}`).join(' ')}`);
  const toned = S.skinPalette(novice, 3, null, shared); // Caramel
  const changed = [];
  for (let i = 1; i < 256; i++) if (hex(rgb(pal, i)) !== hex(rgb(toned, i))) changed.push(`${i}=${hex(rgb(pal, i))}>${hex(rgb(toned, i))}`);
  console.log(`  Caramel changes ${changed.length} entries (these should be the skin only): ${changed.join(' ')}`);
  const blue = S.skinPalette(novice, null, null, shared, 3); // Team Water (Blue), class's own skin
  const dyed = [];
  for (let i = 1; i < 256; i++) if (hex(rgb(pal, i)) !== hex(rgb(blue, i))) dyed.push(i);
  console.log(`  Team Water dyes ${dyed.length} entries (these should be the clothes only): ${dyed.join(' ')}`);
  const head = await get(`data/sprite/\u00c0\u00ce\u00b0\u00a3\u00c1\u00b7/\u00b8\u00d3\u00b8\u00ae\u00c5\u00eb/${sex}/2_${sex}.spr`);
  const dyeA = await get(`data/palette/\u00b8\u00d3\u00b8\u00ae/\u00b8\u00d3\u00b8\u00ae2_${sex}_1.pal`);
  const dyeB = await get(`data/palette/\u00b8\u00d3\u00b8\u00ae/\u00b8\u00d3\u00b8\u00ae2_${sex}_2.pal`);
  if (!head) { console.log('  hair style 2 head: not found'); continue; }
  const hp = head.subarray(head.length - 1024);
  const hused = S.sprUsage(head);
  const hdrawn = [];
  for (let i = 1; i < 256; i++) if (hused && hused[i] > 0) hdrawn.push(i);
  const hairAt = (i) => dyeA && dyeB && hex(rgb(dyeA, i)) !== hex(rgb(dyeB, i));
  console.log(`  hair style 2 head draws with ${hdrawn.length} entries (h = hair): ${hdrawn.map((i) => `${i}=${hex(rgb(hp, i))}${hairAt(i) ? 'h' : ''}`).join(' ')}`);
  const face = S.headSkinPalette(head, 3, dyeA, dyeB, shared);
  const fchanged = [];
  for (let i = 1; i < 256; i++) if (hex(rgb(hp, i)) !== hex(rgb(face, i))) fchanged.push(`${i}=${hex(rgb(hp, i))}>${hex(rgb(face, i))}`);
  console.log(`  hair style 2 head (dyes ${dyeA && dyeB ? 'found' : 'missing'}): Caramel changes ${fchanged.length} face entries: ${fchanged.join(' ')}`);
}
process.exit(0);
