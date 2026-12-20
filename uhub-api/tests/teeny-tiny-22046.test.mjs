// README 22.046 (v3.6.13 "teeeeenyTiiiinyLastOneProbablyPatch", Salem, 2026-12-19).
//   A  product close-up: Add to cart lines up with the picture's bottom-left edge (one line below it), Checkout right next to it, the price at
//      the picture's bottom-right edge; the description goes under that line
//   ·  Checkout on a close-up checks out the WHOLE Main Cart (Salem: "When they click checkout? All items in their cart")
//   ·  TheGardenBux comments may carry one picture: JPG, PNG, WebP or a phone's own HEIC/HEIF, checked and cleaned on the server
// The real server runs on throwaway databases in a temp folder that is deleted at the end (no test data is left anywhere).
// tests/fixtures/phone-picture-22046.heic is a 48 × 32 HEIC (green with yellow stripes) made for this test, the kind an iPhone saves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, readdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const src = file => readFile(path.join(repo, 'includes', 'uhub', 'src', file), 'utf8');
const SECRET = 'teeny-tiny-22046-fixture-secret-long-enough';
const noComments = text => text.replace(/\/\/[^\n]*|\{\/\*[\s\S]*?\*\/\}|\/\*[\s\S]*?\*\//g, '');
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

test('22.046: TheGardenBux comment pictures (JPG/PNG/HEIC, cleaned, one per comment) on the real server', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22046-'));
  let child;
  let errors = '';
  try {
    const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
    const fixture = new Database(path.join(directory, 'database.sqlite'));
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [5, 'ugardener'], [6, 'uneighbour']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    assert.ok(db.prepare('PRAGMA table_info(GardenBuxComments)').all().some(c => c.name === 'picture_url'), 'start-up adds GardenBuxComments.picture_url');
    db.prepare("INSERT INTO SecretSettings(key, value) VALUES ('gardenbux_open', 'yes')").run();
    const entry = pathToFileURL(path.join(root, 'dist', 'server', 'index.js')).href;
    child = spawn(process.execPath, ['--input-type=module', '-e', `const {startServer}=await import(${JSON.stringify(entry)}); await startServer(${apiPort});`],
      { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr.on('data', chunk => { errors = (errors + chunk.toString()).slice(-16000); });
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`API startup timed out: ${output}\n${errors}`)), 45000);
      child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-8000); if (output.includes('API Server running')) { clearTimeout(timer); resolve(); } });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${errors}`)); });
    });
    const base = `http://127.0.0.1:${apiPort}`;
    const tokenFor = userId => jwt.sign({ userId, username: `u${userId}`, tv: 0 }, SECRET, { expiresIn: '1h' });
    const headers = user => ({ Cookie: `token=${tokenFor(user)}`, Origin: base });
    const { default: sharp } = await import('sharp');
    // A PNG that carries a hidden text chunk, to show the stored copy is drawn again (extra data gone).
    const png = await sharp({ create: { width: 6, height: 6, channels: 3, background: 'red' } }).png().withMetadata({ exif: { IFD0: { Copyright: 'secret-camera-note' } } }).toBuffer();
    const postForm = new FormData();
    postForm.append('media', new Blob([png], { type: 'image/png' }), 'bean.png');
    const made = await fetch(`${base}/api/gardenbux/posts`, { method: 'POST', headers: headers(5), body: postForm });
    assert.equal(made.status, 201, errors);
    const postId = (await made.json()).post.id;
    const comment = (user, parts) => {
      const form = new FormData();
      for (const [name, value, fileName] of parts) fileName ? form.append(name, value, fileName) : form.append(name, value);
      return fetch(`${base}/api/gardenbux/posts/${postId}/comments`, { method: 'POST', headers: headers(user), body: form });
    };

    // Text + PNG
    let answer = await comment(6, [['body', 'Lovely beans'], ['picture', new Blob([png], { type: 'image/png' }), 'IMG_0001.png']]);
    assert.equal(answer.status, 201, errors);
    let list = (await answer.json()).comments;
    assert.equal(list.length, 1);
    assert.equal(list[0].body, 'Lovely beans');
    assert.match(list[0].picture_url, /^\/api\/uploads\/gardenbux-comments\/[0-9a-f-]{36}\.png$/, 'stored under a name the server makes');
    const pngStored = await readFile(path.join(directory, 'uploads', 'gardenbux-comments', path.basename(list[0].picture_url)));
    assert.ok(!pngStored.includes(Buffer.from('secret-camera-note')), 'hidden picture data is dropped when the picture is drawn again');

    // A picture alone (no text) is fine; an iPhone HEIC becomes a JPG
    const heic = await readFile(path.join(root, 'tests', 'fixtures', 'phone-picture-22046.heic'));
    answer = await comment(6, [['body', ''], ['picture', new Blob([heic], { type: 'image/heic' }), 'IMG_4512.HEIC']]);
    assert.equal(answer.status, 201, errors);
    list = (await answer.json()).comments;
    const fromPhone = list[1];
    assert.equal(fromPhone.body, '');
    assert.match(fromPhone.picture_url, /\.jpg$/, 'a HEIC is stored as a JPG every browser can show');
    const meta = await sharp(path.join(directory, 'uploads', 'gardenbux-comments', path.basename(fromPhone.picture_url))).metadata();
    assert.equal(meta.format, 'jpeg');
    assert.deepEqual([meta.width, meta.height], [48, 32]);
    // (Files under /api/uploads are served by setupStaticServing in production only, so the test reads the stored file itself, above.)

    // Refused: a fake picture, a fake HEIC, a kind we don't take, two pictures, nothing at all
    const refused = async (parts, message) => {
      const response = await comment(6, parts);
      assert.equal(response.status, 400, `${message}: ${response.status}`);
      return (await response.json()).error;
    };
    await refused([['picture', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'evil.png']], 'text named .png');
    await refused([['picture', new Blob([Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(40)])], { type: 'image/heic' }), 'fake.heic']], 'not a HEIF box');
    await refused([['picture', new Blob([Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic'), Buffer.alloc(40)])], { type: 'image/heic' }), 'broken.heic']], 'a broken HEIC');
    assert.match(await refused([['picture', new Blob([png], { type: 'image/svg+xml' }), 'x.svg']], 'svg'), /JPG, PNG, WebP or HEIC/);
    assert.equal(await refused([['picture', new Blob([png]), 'a.png'], ['picture', new Blob([png]), 'b.png']], 'two pictures'), 'One picture per comment.');
    await refused([['body', '   ']], 'nothing to post');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM GardenBuxComments').get().n, 2, 'nothing refused was saved');
    // Only the two good pictures were kept; nothing is left behind from the refused ones.
    const kept = (await readdir(path.join(directory, 'uploads', 'gardenbux-comments'))).filter(name => !name.startsWith('.'));
    assert.deepEqual(kept.sort(), [path.basename(list[0].picture_url), path.basename(fromPhone.picture_url)].sort());
    assert.ok(!(await readdir(path.join(directory, 'uploads', 'gardenbux-comments'))).some(name => name.startsWith('.picture-')), 'no half-made folders left');

    // Text-only comments still work as JSON (22.044 path)
    const json = await fetch(`${base}/api/gardenbux/posts/${postId}/comments`, { method: 'POST', headers: { ...headers(5), 'Content-Type': 'application/json' }, body: JSON.stringify({ body: 'Thanks!' }) });
    assert.equal(json.status, 201);
    const last = (await json.json()).comments.at(-1);
    assert.equal(last.picture_url, null);
    db.close();
  } finally {
    if (child) child.kill();
    await rm(directory, { recursive: true, force: true });
  }
});

test('22.046: close-up row lined up with the picture, whole-cart Checkout, comment picture button (source)', async () => {
  const detail = noComments(await src('features/profile/MainUhubFeatureV001ForProductDetailModal.tsx'));
  // A: the picture and the buy row share one column, so the row starts and ends where the picture does
  const column = detail.slice(detail.indexOf('data-product-detail-column'));
  // ~~const marks = ['data-product-detail-picture', 'data-product-detail-buy-row', 'data-product-detail-cart', 'data-product-detail-checkout',~~
  // ~~'data-product-detail-price', 'data-product-detail-description-row'].map(mark => column.indexOf(mark));~~
  // ~~assert.ok(marks.every(i => i > 0), 'all inside the picture\'s column');~~
  // ~~assert.deepEqual([...marks].sort((a, b) => a - b), marks, 'picture, then cart · checkout · price, then the description');~~ (22.047, Salem A: the description moved beside the picture)
  const marks = ['data-product-detail-picture', 'data-product-detail-buy-row', 'data-product-detail-cart', 'data-product-detail-checkout',
    'data-product-detail-price', 'data-product-detail-description-side'].map(mark => column.indexOf(mark));
  assert.ok(marks.every(i => i > 0), 'every part is there');
  assert.deepEqual([...marks].sort((a, b) => a - b), marks, 'picture, then cart · checkout · price, then the description beside them (22.047)');
  assert.match(detail, /className="flex w-full flex-col sm:w-2\/3" data-product-detail-column/);
  assert.match(detail, /className="mt-3 flex w-full flex-nowrap items-center gap-2" data-product-detail-buy-row/, 'one line, never wrapping');
  assert.match(detail, /className="ml-auto shrink-0 text-right[^"]*" data-product-detail-price/, 'the price ends at the picture\'s right edge');
  assert.ok(!/justify-center"[^>]*data-product-detail-actions/.test(detail), 'no centred button group any more');
  // Whole cart: Checkout opens the panel for the whole Main Cart (openCheckout with no quick-buy)
  const cart = noComments(await src('lib/internal-cart.ts'));
  assert.match(cart, /export const checkoutNow[\s\S]{0,600}openCheckout\(\);/);
  assert.match(noComments(await src('lib/woo-cart.ts')), /export const openCheckout = \(\) => \{ window\.dispatchEvent\(new CustomEvent\(OPEN_CHECKOUT_EVENT, \{ detail: null \}\)\); \};/);

  const modal = noComments(await src('features/gardenbux/GardenBuxModal.tsx'));
  assert.match(modal, /COMMENT_PICTURE_ACCEPT = 'image\/jpeg,image\/png,image\/webp,image\/heic,image\/heif,\.jpg,\.jpeg,\.png,\.webp,\.heic,\.heif'/);
  assert.match(modal, /form\.append\('picture', commentPicture\)/);
  assert.match(modal, /data-gardenbux-comment-add-picture/);
  assert.match(modal, /from-green-700 to-green-900[^"]*" onClick=\{\(\) => commentPictureInput\.current\?\.click\(\)\}/, 'the Picture button wears the window\'s green');
  assert.match(modal, /href=\{c\.picture_url\} target="_blank" rel="noopener noreferrer"/);
  assert.ok(!/dangerouslySetInnerHTML/.test(modal), 'comment text is shown as text');
});
