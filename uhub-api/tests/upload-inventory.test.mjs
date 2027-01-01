// README 13.059 (Quest 113): every route that takes a FILE is listed here, with who reads the body first. The test finds the routes by
// itself (a route whose code touches `.files`, or uses a streamed reader made with createMediaUpload), so a NEW upload route fails this
// test until it is added to KNOWN below, after checking: its reader, its size limit, and that a cut-off upload ends with a clear error.
// Also a real-file test of safe-picture.ts (Quest 34): a real PNG is kept under our own name, a fake one is refused.
// Build first (`npx.cmd tsc --project tsconfig.server.json`), then: node --experimental-vm-modules --test tests/upload-inventory.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, mkdtempSync, rmSync, existsSync, readdirSync as list } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server');

/** reader: 'fileupload' = the site-wide express-fileupload (temp files, index.ts); 'streamed' = createMediaUpload (busboy). */
const KNOWN = {
  'broadcasts.ts POST /api/site-pages/:key/image': 'fileupload',
  'index.ts POST /api/upload': 'fileupload',
  'index.ts POST /api/broadcasts/union-news-14/images/add': 'fileupload',
  'memes.ts POST /api/memes/posts': 'streamed',
  'products.ts POST /': 'fileupload',
  'products.ts PATCH /:productId': 'fileupload', // product edit: picture through safe-picture.ts (13.059)
  'umimatch.ts PUT /api/umimatch/profile': 'fileupload', // UmiMatch photos: checked as real pictures since Quest 62
  'products.ts POST /user/:userId/stores': 'fileupload',
  'products.ts PUT /user-stores/:userStoreId/:imageType': 'fileupload',
  'umimatch.ts POST /api/umimatch/voice': 'fileupload',
  'umimatch.ts POST /api/umimatch/voice-note': 'fileupload',
  'umimatch.ts POST /api/umimatch/reaction-emojis': 'fileupload',
  'user-photos.ts POST /api/user-photos': 'streamed',
  'unionradio.ts POST /api/unionradio/upload': 'streamed',
  'unionradio.ts POST /api/unionradio/cover': 'streamed',
  'gardenbux.ts POST /api/gardenbux/posts/:id/comments': 'fileupload', // 22.046: one comment picture, 15 MB, JPG/PNG/WebP/HEIC through safe-picture.ts
  'gardenbux.ts POST /api/gardenbux/posts': 'streamed',
  // README-UnionWaterfall11.md (V5.01.01): UnionWaterfall#11. One job picture (15 MB) / a business logo + background (15 MB each), JPG/PNG/WebP/HEIC through safe-picture.ts.
  'waterfall.ts POST /api/waterfall/posts': 'fileupload',
  'waterfall.ts POST /api/waterfall/business': 'fileupload', // 22.041 TheGardenBux: 1-30 pictures/videos, pictures 15 MB, videos 2 GB, sanitizeUploadedMedia
  // README-UnionWaterfall11.md W.009 (v5.01.09): one Resumé per role, 5 MB (the reader's 64 MB cap stops bigger ones first), PDF checked by its first bytes,
  // pictures re-saved through safe-picture.ts; kept in DATA_DIRECTORY/waterfall-resumes (never served by /data or /api/uploads).
  'waterfall.ts POST /api/waterfall/roles/:id/resume': 'fileupload',
  // 22.022 (v3.6.01): the store folder is checked too. Shipping photos (21.026, 1-5 pictures, 15 MB each through safe-picture.ts) and
  // the Admin Hub WooCommerce editor (user id 1 only: 1 main + up to 5 gallery pictures, 15 MB each through safe-picture.ts).
  'store/routes.ts POST /api/store/my-sales/:id/photos': 'fileupload',
  'store/routes.ts POST /api/store/my-sales/:id/shipped': 'fileupload',
  'store/routes.ts POST /api/store/admin/woo-items/:wcId': 'fileupload',
  // 22.082 (Salem I.6): Admin Hub → 💬 Chatrooms (user id 1 only): one background picture at a time, 15 MB, JPG/PNG/WebP/HEIC through safe-picture.ts.
  'chat-looks.ts POST /api/admin/chatroom-looks/picture': 'fileupload',
  'chat-extras.ts POST /api/chat/picture': 'fileupload', // 22.083: one picture per chat message (members), safe-picture.ts
};

function uploadRoutes() {
  const found = {};
  const files = [...readdirSync(serverDir).filter(f => f.endsWith('.ts')),
    ...readdirSync(path.join(serverDir, 'store')).filter(f => f.endsWith('.ts')).map(f => `store/${f}`)]; // 22.022: the store folder too
  for (const file of files) {
    // commented-out lines (old code kept until the push) are not routes
    const source = readFileSync(path.join(serverDir, file), 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
    const starts = [...source.matchAll(/(?:router|app|[a-z]+Router)\.(post|put|patch)\(\s*'([^']+)'/g)];
    starts.forEach((m, i) => {
      const body = source.slice(m.index, i + 1 < starts.length ? starts[i + 1].index : source.length);
      const head = body.slice(0, 300);
      const streamed = /\bparse\w*Upload\b/.test(head);
      const usesFiles = /\.files\b/.test(body.slice(0, 6000)) && !/\.files\s*=\s*/.test(body.slice(0, 200));
      if (streamed || usesFiles) found[`${file} ${m[1].toUpperCase()} ${m[2]}`] = streamed ? 'streamed' : 'fileupload';
    });
  }
  return found;
}

test('every upload route is in the inventory (a new one must be checked and added)', () => {
  const found = uploadRoutes();
  const unknown = Object.keys(found).filter(k => !(k in KNOWN));
  assert.deepEqual(unknown, [], `new upload route(s): add them to KNOWN after checking reader, size limit and cut-off behaviour: ${unknown.join(', ')}`);
  for (const [key, reader] of Object.entries(found)) assert.equal(reader, KNOWN[key], `${key} is read by ${reader}, inventory says ${KNOWN[key]}`);
});

test('a real PNG is stored under our own name; a fake picture and a bad ending are refused', async () => {
  let sharp;
  try { sharp = (await import('sharp')).default; } catch { return test.skip?.('sharp not installed here'); }
  const { storeUploadedPicture } = await import('../dist/server/safe-picture.js');
  const folder = mkdtempSync(path.join(os.tmpdir(), 'safe-picture-'));
  try {
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#e85d04' } }).png().toBuffer();
    const fake = (name, data) => ({ name, size: data.length, mv: async to => { (await import('node:fs')).writeFileSync(to, data); } });
    const ok = await storeUploadedPicture(fake('../../evil name.png', png), folder, '../../hack 1');
    assert.ok('fileName' in ok, JSON.stringify(ok));
    assert.equal(ok.fileName, 'hack1.png');
    assert.ok(existsSync(path.join(folder, 'hack1.png')));
    const notPicture = await storeUploadedPicture(fake('x.png', Buffer.from('<html><script>alert(1)</script></html>')), folder, 'x');
    assert.ok('error' in notPicture);
    const badEnding = await storeUploadedPicture(fake('x.html', png), folder, 'y');
    assert.ok('error' in badEnding);
    const tooBig = await storeUploadedPicture({ ...fake('big.png', png), size: 16 * 1024 * 1024 }, folder, 'z');
    assert.ok('error' in tooBig);
    assert.deepEqual(list(folder).sort(), ['hack1.png'], 'no staging folders or refused files are left behind');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
