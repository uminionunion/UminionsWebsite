// README 22.044 (v3.6.11 "ittybittylittlePatchhh", Salem A–G, 2026-12-18).
//   A  a black toast after painting a pixel + MillionPixelPaintLog, the permanent append-only paint history (who, which pixel, layer, colour, when)
//   B  product close-up: description (Read more only when long) · Add to cart · Checkout · price, all under the picture
//   C  TheGardenBux: bigger X (window drawn over the whole screen), the poster's Edit (500-character description below the post, the order of
//      the pictures/videos, Delete), "Edited" only on an edited post, comments like the MemeBox
//   D  the admin tools out of the bee window, into Admin Hub → 🐝 TheGardenBux (every post, newest first)
//   E  every item for sale (right-side carousel, the stores, members' items) checks out in the side panel; the panel in calm blues
//   F  a green "Choose files" button in TheGardenBux
//   G  the thank-you screen: "Thank-YOU, for supporting our Union!" in the centre of the panel
// The real server runs on throwaway databases in a temp folder that is deleted at the end (no test data is left anywhere).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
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
const SECRET = 'ittybitty-22044-fixture-secret-long-enough-x';
const noComments = text => text.replace(/\/\/[^\n]*|\{\/\*[\s\S]*?\*\/\}|\/\*[\s\S]*?\*\//g, '');
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

function freshDatabase(directory) {
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
  seed.close();
  for (const [id, name] of [[1, 'uadmin'], [5, 'ugardener'], [6, 'uneighbour'], [10, 'uA']]) {
    fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
  }
  fixture.close();
}

test('22.044: paint history, TheGardenBux edit/comments/delete/admin list, carousel SKU from a product page (real server)', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22044-'));
  let child;
  let errors = '';
  try {
    freshDatabase(directory);
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    // Running init twice changes nothing (the paint log copy is done once).
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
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
    const headers = user => (user ? { Cookie: `token=${tokenFor(user)}`, Origin: base } : {});
    const call = (pathname, { user, method = 'GET', body } = {}) => fetch(base + pathname, {
      method, headers: { ...headers(user), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    });
    const json = async (...args) => (await call(...args)).json();

    // ---- A. Every coat of paint is logged, forever ----
    db.prepare('INSERT INTO MillionPixelUserTickets(user_id, total_pixeltickets) VALUES (1, 10) ON CONFLICT(user_id) DO UPDATE SET total_pixeltickets = 10').run();
    const first = await call('/api/million-pixel/pixels/12/34/change', { user: 1, method: 'POST', body: { color: '#EF4444' } });
    assert.equal(first.status, 200, errors);
    const firstBody = await first.json();
    assert.equal(firstBody.x, 12); assert.equal(firstBody.y, 34); assert.equal(firstBody.layer, 1); assert.equal(firstBody.color, '#ef4444');
    const second = await (await call('/api/million-pixel/pixels/12/34/change', { user: 1, method: 'POST', body: { color: '#22c55e' } })).json();
    assert.equal(second.layer, 2);
    const coats = db.prepare('SELECT * FROM MillionPixelPaintLog WHERE pixel_x = 12 AND pixel_y = 34 ORDER BY id').all();
    assert.equal(coats.length, 2);
    assert.deepEqual(coats.map(c => [c.user_id, c.username, c.layer, c.color, c.previous_color, c.from_history]),
      [[1, 'uadmin', 1, '#ef4444', null, 0], [1, 'uadmin', 2, '#22c55e', '#ef4444', 0]]);
    assert.ok(coats.every(c => /^\d{4}-\d\d-\d\dT/.test(c.painted_at) && c.tickets_spent >= 1), 'when + what it cost');
    assert.throws(() => db.prepare("UPDATE MillionPixelPaintLog SET color = '#000000'").run(), /append-only/, 'no edits');
    assert.throws(() => db.prepare('DELETE FROM MillionPixelPaintLog').run(), /append-only/, 'no deletes');
    const forPixel = await json('/api/million-pixel/admin/paint-log?x=12&y=34', { user: 1 });
    assert.equal(forPixel.coats?.length ?? forPixel.rows?.length ?? forPixel.log?.length, 2, JSON.stringify(forPixel));
    assert.equal((await call('/api/million-pixel/admin/paint-log', { user: 5 })).status, 403, 'only user id 1 reads the paint log');

    // ---- C. TheGardenBux: edit, reorder, Edited, comments, delete ----
    db.prepare("INSERT INTO SecretSettings(key, value) VALUES ('gardenbux_open', 'yes')").run();
    const { default: sharp } = await import('sharp');
    const png = colour => sharp({ create: { width: 4, height: 4, channels: 3, background: colour } }).png().toBuffer();
    const form = new FormData();
    form.append('caption', 'My beans');
    for (const colour of ['red', 'green', 'blue']) form.append('media', new Blob([await png(colour)], { type: 'image/png' }), `${colour}.png`);
    const made = await fetch(`${base}/api/gardenbux/posts`, { method: 'POST', headers: headers(5), body: form });
    assert.equal(made.status, 201, errors);
    const post = (await made.json()).post;
    assert.equal(post.edited, false, 'a new post is not "Edited"');
    assert.equal(post.comment_count, 0);
    assert.ok(post.media.every(m => Number.isInteger(m.id)));
    const ids = post.media.map(m => m.id);

    assert.equal((await call(`/api/gardenbux/posts/${post.id}/edit`, { user: 6, method: 'POST', body: { caption: 'mine now' } })).status, 403, 'only the poster edits');
    const same = await json(`/api/gardenbux/posts/${post.id}/edit`, { user: 5, method: 'POST', body: { caption: 'My beans', order: ids } });
    assert.equal(same.changed, false);
    assert.equal(same.post.edited, false, 'saving with no change does not mark it Edited');
    assert.equal((await call(`/api/gardenbux/posts/${post.id}/edit`, { user: 5, method: 'POST', body: { order: [ids[0], ids[0], ids[1]] } })).status, 400, 'the order must hold each file once');
    assert.equal((await call(`/api/gardenbux/posts/${post.id}/edit`, { user: 5, method: 'POST', body: { caption: 'x'.repeat(501) } })).status, 400, '500 characters at most');
    const edited = await json(`/api/gardenbux/posts/${post.id}/edit`, { user: 5, method: 'POST', body: { caption: 'My beans, week 2', order: [ids[2], ids[0], ids[1]] } });
    assert.equal(edited.changed, true);
    assert.equal(edited.post.edited, true, '"Edited" after a change');
    assert.equal(edited.post.caption, 'My beans, week 2');
    assert.deepEqual(edited.post.media.map(m => m.id), [ids[2], ids[0], ids[1]], 'the new order sticks');

    const commented = await call(`/api/gardenbux/posts/${post.id}/comments`, { user: 6, method: 'POST', body: { body: 'Lovely beans!' } });
    assert.equal(commented.status, 201);
    const [comment] = (await commented.json()).comments;
    assert.equal(comment.body, 'Lovely beans!');
    assert.equal(comment.username, 'uneighbour');
    assert.equal((await call(`/api/gardenbux/posts/${post.id}/comments`, { user: 6, method: 'POST', body: { body: 'y'.repeat(501) } })).status, 400);
    const voted = await json(`/api/gardenbux/comments/${comment.id}/vote`, { user: 5, method: 'POST', body: { vote: 1 } });
    assert.equal(voted.comments[0].upvotes, 1);
    assert.equal(voted.comments[0].myVote, 1);
    const feed = await json('/api/gardenbux/posts', { user: 5 });
    assert.equal(feed.posts.find(p => p.id === post.id).comment_count, 1);
    assert.equal((await call(`/api/gardenbux/comments/${comment.id}/delete`, { user: 5, method: 'POST' })).status, 403, 'only its writer (or user id 1) deletes a comment');
    const gone = await json(`/api/gardenbux/comments/${comment.id}/delete`, { user: 6, method: 'POST' });
    assert.equal(gone.comments.length, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM DeletedContent WHERE kind = 'gardenbuxcomment' AND item_id = ?").get(comment.id).n, 1, 'kept in DeletedContent');

    // ---- D. Admin Hub list: every post, newest first; user id 1 only ----
    const form2 = new FormData();
    form2.append('media', new Blob([await png('yellow')], { type: 'image/png' }), 'yellow.png');
    const newer = (await (await fetch(`${base}/api/gardenbux/posts`, { method: 'POST', headers: headers(6), body: form2 })).json()).post;
    assert.equal((await call('/api/gardenbux/admin/posts', { user: 5 })).status, 403);
    assert.equal((await call('/api/gardenbux/admin/posts', { user: 10 })).status, 403, 'uA does not get TheGardenBux admin');
    const list = await json('/api/gardenbux/admin/posts', { user: 1 });
    assert.deepEqual(list.posts.map(p => p.id), [newer.id, post.id], 'newest upload first');
    assert.equal(list.more, false);

    // Own delete: only the poster; goes to DeletedContent
    assert.equal((await call(`/api/gardenbux/posts/${post.id}/delete`, { user: 6, method: 'POST' })).status, 403);
    assert.equal((await json(`/api/gardenbux/posts/${post.id}/delete`, { user: 5, method: 'POST' })).deleted, true);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM GardenBuxPosts WHERE id = ?').get(post.id).n, 0);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM DeletedContent WHERE kind = 'gardenbux' AND item_id = ?").get(post.id).n, 1);

    // ---- E. A right-side carousel item whose link is a product page gets its SKU, so it can be paid in the side panel ----
    db.prepare("INSERT INTO WooProducts(wc_id, type, sku, sku_lower, name, status, permalink, synced_at) VALUES (901, 'simple', 'POSTER-23', 'poster-23', 'Poster', 'publish', 'https://uminion.com/product/poster-unionlegal-23/', ?)")
      .run(new Date().toISOString());
    const carousel = db.prepare("INSERT INTO UhubManagedCarouselItems(slot, image_url, title, price, website, display_order) VALUES ('right', '/x.png', 'Poster', '$99.95', 'https://www.uminion.com/product/poster-unionlegal-23', 0)").run();
    const add = body => call('/api/products/cart/add', { user: 5, method: 'POST', body });
    assert.equal((await add({ carousel_item_id: Number(carousel.lastInsertRowid) })).status, 200);
    const line = () => db.prepare('SELECT * FROM MainHubUpgradeV001ForInternalCart WHERE user_id = 5 AND carousel_item_id = ?').get(Number(carousel.lastInsertRowid));
    assert.equal(line().item_sku, 'POSTER-23', 'the product page link found its SKU');
    assert.equal(line().quantity, 1);
    await add({ carousel_item_id: Number(carousel.lastInsertRowid), ensure: true });
    assert.equal(line().quantity, 1, 'Checkout (ensure) never doubles the quantity');
    await add({ carousel_item_id: Number(carousel.lastInsertRowid) });
    assert.equal(line().quantity, 2, 'Add to cart still adds one');
    db.close();
  } finally {
    if (child) child.kill();
    await rm(directory, { recursive: true, force: true });
  }
});

test('22.044: front-end pieces for A–G (source checks)', async () => {
  // A: the black toast with the pixel, layer and colour
  const board = await src('features/profile/MillionPixelView.tsx');
  assert.match(board, /showUhubToast\(`You claimed pixel \(\$\{x\}, \$\{y\}\) on layer \$\{body\.layer \?\? '\?'\} and coloured it \$\{colourLabel\(painted\)\}\.`,\s*\{ tone: 'black'/);
  const toast = await src('lib/uhub-toast.ts');
  assert.ok(!/innerHTML/.test(noComments(toast)), 'the toast builds its text safely');
  assert.match(await src('index.css'), /\.uhub-toast-black \{/);

  // B: description · Add to cart · Checkout · price under the picture; Read more only when it is long
  const detail = await src('features/profile/MainUhubFeatureV001ForProductDetailModal.tsx');
  assert.match(detail, /\{\(long \|\| open\) && <button[\s\S]{0,300}data-product-detail-read-more/, 'Read more only when the text is longer than the box');
  assert.match(detail, /handleCheckout = \(\) => \{ void checkoutNow\(product, Boolean\(user\)\); \}/);
  // ~~assert.match(detail, /sm:w-1\/2" data-product-detail-description/, 'the description goes to the halfway mark');~~ (22.046, Salem A:
  // the buy row lines up with the picture and the description goes under it, as wide as the picture)
  assert.match(detail, /"w-full min-w-0" data-product-detail-description/, 'the description takes the picture\'s width (22.046)');

  // C + D + F: TheGardenBux window
  const modal = await src('features/gardenbux/GardenBuxModal.tsx');
  const live = noComments(modal);
  assert.match(live, /uhubPortalRoot\(\)/, 'drawn over the whole screen');
  assert.match(live, /h-10 w-10[^"]*border-yellow-300 bg-gradient-to-b from-green-500 to-green-700[^"]*"><X /, 'a big green X');
  for (const gone of ['/boost', '/remove', '/permaban', '/admin-log/', 'data-gardenbux-admin']) assert.ok(!live.includes(gone), `no admin tool in the bee window: ${gone}`);
  assert.ok(live.indexOf('item.media.map') < live.indexOf('data-gardenbux-description'), 'the description is below the pictures');
  // ~~{item.edited && <p className="mt-1 text-right …">Edited</p>}~~ (out of date, 22.052: Edited sits in the bottom-right row beside Share)
  assert.match(live, /justify-end gap-2" data-gardenbux-share-row>\s*\{item\.edited && <span className="text-xs text-gray-400" data-gardenbux-edited>Edited<\/span>\}/, '"Edited" light grey bottom right, only when edited');
  assert.match(live, /item\.mine && editing\?\.postId !== item\.id && <button[\s\S]{0,200}data-gardenbux-edit-button/);
  assert.match(live, /maxLength=\{500\}[\s\S]{0,300}data-gardenbux-edit-description/);
  assert.match(live, /className="sr-only"/, 'the browser\'s grey file box is hidden');
  assert.match(live, /data-gardenbux-choose><ImagePlus className="h-4 w-4" \/>Choose files<\/button>/);
  const hub = await src('features/profile/AdminHub.tsx');
  assert.match(hub, /data-admin-gardenbux>🐝 TheGardenBux<\/Button>/);
  assert.match(hub, /panel === 'gardenbux' && <GardenBuxAdminPanel/);
  const adminPanel = await src('features/gardenbux/GardenBuxAdminPanel.tsx');
  assert.match(adminPanel, /\/api\/gardenbux\/admin\/posts/);

  // E: carousel items for sale check out in the side panel; the panel is blue
  const carousels = await src('features/hub/carousels.tsx');
  assert.match(carousels, /checkoutNow\(\{ carousel_item_id: item\.id \}, Boolean\(user\)\)/);
  const cart = await src('lib/internal-cart.ts');
  assert.match(cart, /ensure: true[\s\S]{0,400}openCheckout\(\)/);
  const panel = await src('features/store/CheckoutPanel.tsx');
  const livePanel = noComments(panel);
  assert.ok(!/\b(bg|text|border)-(gray|orange|amber)-\d/.test(livePanel), 'no grey, orange or amber left in the panel');
  assert.match(livePanel, /uhub-checkout-blue/);
  assert.match(await src('index.css'), /\.uhub-root \.uhub-checkout-blue \{\s*background: linear-gradient\(180deg, #1f5f82/);

  // G: the thank-you words, centred
  assert.match(livePanel, /items-center justify-center p-6 text-center" data-checkout-done/);
  assert.match(livePanel, />Thank-YOU, for supporting our Union!</);
  assert.match(livePanel, /as soon as the payment is confirmed! A receipt is on its way to your UmiMail\./);
  assert.ok(!livePanel.includes('Your order was placed.'));
});

test('22.044: what the thank-you screen says was bought', async () => {
  const panel = await src('features/store/CheckoutPanel.tsx');
  const fn = panel.slice(panel.indexOf('export const boughtPhrase'), panel.indexOf('\n};', panel.indexOf('export const boughtPhrase')) + 3)
    .replace('export const boughtPhrase = (quickName: string, cartNames: string[]): string =>', 'const boughtPhrase = (quickName, cartNames) =>');
  const boughtPhrase = new Function(`${fn}; return boughtPhrase;`)();
  assert.equal(boughtPhrase('Pro- 1 BlackTicket = 1 PixelTicket', []), 'Your PixelTickets are added');
  assert.equal(boughtPhrase('', ['Poster- UnionLegal#23 (2026)']), 'Your Poster- UnionLegal#23 (2026) is added');
  assert.equal(boughtPhrase('', ['Mug', 'Shirt']), 'Your Mug and Shirt are added');
  assert.equal(boughtPhrase('', ['A', 'B', 'C']), 'Your 3 items are added');
});
