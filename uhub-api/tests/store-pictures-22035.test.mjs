// README 22.035 (Salem 2026-12-17): the same "Fix WooCommerce pictures" button now also fixes WooCommerce products that are NOT linked
// to the uHub, and the twins "Send the rest" made ("I dont want twice; i want original but with picture fixed and duplicates not in there").
//   1. The careful name match (picture-match.ts): Samira's Wares, HTML entities, dashes, 10.50 = 10.5, Poster in front, other word order,
//      unclear (two uHub products, different pictures) and no match (closest name only shown).
//   2. Against a running API and a stand-in WordPress: Check only changes nothing and lists twins, links, unclear and unmatched products;
//      Fix keeps the original, links it, moves the 2026_ copy to the Trash, links lone matches, copies pictures only for clear matches,
//      never touches a copy with orders, and logs every merge and link. A second Fix does nothing new.
// The real PHP route (duplicate-merge, small copies, leave_main) is checked in tests/fixtures/store-bridge-pictures-harness.php
// (run by store-pictures-22031.test.mjs). Build first: `npm run build` (this runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import http from 'node:http';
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
const SECRET = 'store-pictures-22035-fixture-secret-long-enough';
const dist = file => pathToFileURL(path.join(root, 'dist', 'server', file)).href;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

test('the careful name match finds the same product under its WooCommerce name, and nothing it is unsure of', async () => {
  const { makeMatcher, plainName, decodeEntities } = await import(dist('store/picture-match.js'));
  assert.equal(decodeEntities('Samira&#8217;s Wares &amp;amp; More &ndash; A'), 'Samira’s Wares & More - A');
  assert.equal(plainName('Size 10.50'), plainName('Size 10.5'));
  assert.notEqual(plainName('Size 10.05'), plainName('Size 10.5'));
  const match = makeMatcher([
    { id: 1, name: "Samira's Wares: Black Leather Shoes – Size 10.5", picture: '/api/uploads/shoe.png' },
    { id: 2, name: 'Poster- Sister Union #13 (UnionEvent#13) 2025Classic(A)', picture: '/api/uploads/su13.png' },
    { id: 3, name: 'Sister Union #07 (SouthWest#07) Poster 2025 Classic (A4)', picture: '/api/uploads/su07a4.png' },
    { id: 4, name: 'Sister Union #07 (SouthWest#07) Poster 2025 Classic (A3)', picture: '/api/uploads/su07a3.png' },
    { id: 5, name: 'T-Shirt', picture: '/api/uploads/tee-a.png' },
    { id: 6, name: 'T Shirt', picture: '/api/uploads/tee-b.png' },
    { id: 7, name: 'Union Cap', picture: '/api/uploads/cap.png' },
    { id: 8, name: 'Union  CAP', picture: '/api/uploads/cap.png' },
    { id: 9, name: "Zeena's Stickers- Vote Nov 3rd -012A (Pack o' Stickers) Blue", picture: '/api/uploads/z012a.png' },
  ]);
  const clear = (name, id, how) => {
    const m = match(name);
    assert.equal(m.kind, 'clear', `${name}: ${JSON.stringify(m)}`);
    assert.equal(m.candidates[0].id, id, name);
    if (how) assert.equal(m.how, how, name);
  };
  clear('Samira&#8217;s Wares: Black Leather Shoes &ndash; Size 10.50', 1, 'same name');
  clear('Black Leather Shoes - Size 10.5', 1, 'same name');
  clear('Samira&amp;#8217;s Wares: Black Leather Shoes — Size 10.5', 1);
  clear('Sister Union #13 (UnionEvent#13) 2025Classic(A)', 2, 'same name without the word Poster in front');
  clear('Poster- Sister Union #07 (SouthWest#07) 2025Classic(A4)', 3, 'same words in another order');
  clear('Poster- SisterUnion #07 (SouthWest#07) 2025Classic(A3)', 4);
  clear('Union Cap', 7); // two uHub products, the same picture: clear for the picture
  clear("Zeena’s Stickers- Vote Nov 3rd -012A (Pack o’ Stickers) Blue", 9);
  assert.equal(match('T-shirt').kind, 'unclear', 'two uHub products with different pictures');
  const a2 = match('Poster- Sister Union #07 (SouthWest#07) 2025Classic(A2)');
  assert.equal(a2.kind, 'none', 'A2 is not A3 or A4');
  assert.match(a2.closest.name, /Sister Union #07/);
  assert.equal(match("Zeena's Stickers- Vote Nov 3rd -012 Blue").kind, 'none', '-012 is not -012A');
  assert.equal(match('Something else entirely').closest, null);
});

test('the bridge has the twin route and the box shows twins, links and unclear matches', async () => {
  const bridge = await readFile(path.join(repo, 'wp-content/themes/astra-child/inc/uminion-store-bridge.php'), 'utf8');
  assert.match(bridge, /case 'duplicate-merge':\s+return uminion_store_duplicate_merge\(\$body\);/);
  assert.match(bridge, /wp_trash_post\(\$copy_id\)/, 'the copy goes to the Trash');
  assert.ok(!/wp_delete_post\(/.test(bridge), 'nothing is deleted for good');
  const editor = await readFile(path.join(repo, 'includes/uhub/src/features/store/WooItemsEditor.tsx'), 'utf8');
  assert.match(editor, /'can-merge':/);
  assert.match(editor, /Twins a fix would merge/);
});

/** A tiny WooCommerce: catalog, picture-sync (with leave_main), picture-placeholder, product-set-sku and duplicate-merge. */
function fakeWooCommerce() {
  const products = new Map();
  const calls = [];
  const item = p => ({ id: p.id, parent_id: 0, type: p.type || 'simple', sku: p.sku, name: p.name, status: p.status || 'publish', price: '5', regular_price: '5',
    sale_price: '', stock_status: 'instock', stock_quantity: null, purchasable: true, virtual: false, permalink: `http://shop.test/p/${p.id}/`,
    image: p.picture === 'ok' ? `http://shop.test/wp-content/uploads/${p.id}.png` : (p.picture === 'broken' ? `http://shop.test/wp-content/uploads/gone-${p.id}.png` : null),
    categories: [], attributes: null, uhub_product_id: p.uhub || null, pixeltickets: 0 });
  const canCopy = url => /^\/api\/uploads\//.test(url) ? 'yes' : (url ? 'download-failed' : 'not-found');
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      const route = (new URL(req.url, 'http://x').searchParams.get('rest_route') || '').replace('/uminion/v1/store/', '');
      const body = JSON.parse(raw || '{}');
      calls.push({ route, body });
      const send = (status, answer) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer));
      if (route === 'catalog') return send(200, { ok: true, items: [...products.values()].map(item), more: false });
      if (route === 'picture-placeholder') return send(200, { ok: true, state: 'ok' });
      if (route === 'duplicate-merge') {
        const o = products.get(Number(body.original_id));
        const c = products.get(Number(body.copy_id));
        const no = can => send(200, { ok: true, can, result: can });
        if (!o || o.status === 'trash') return no('original-gone');
        if (!c || c.status === 'trash') return no('copy-gone');
        if (!String(c.sku).toLowerCase().startsWith('2026_')) return no('copy-not-2026');
        if (!c.managed) return no('copy-made-in-woocommerce');
        if (c.orders) return no('copy-has-orders');
        const sku = o.sku || c.sku;
        if (body.mode !== 'fix') return send(200, { ok: true, can: 'yes', result: 'can-merge', sku, original: item(o), copy: item(c) });
        const copySku = c.sku;
        c.sku = ''; c.status = 'trash'; c.trashed = true;
        if (!o.sku) o.sku = copySku;
        o.uhub = Number(body.uhub_product_id);
        return send(200, { ok: true, can: 'yes', result: 'merged', sku, original: item(o), copy: item(c) });
      }
      const p = products.get(Number(body.wc_id));
      if (!p) return send(404, { ok: false, error: 'No such product' });
      if (route === 'product-upsert') return send(200, { ok: true, id: p.id, managed: false, created: false, status: 'publish' });
      if (route === 'product-set-sku') {
        if (p.sku) return send(409, { ok: false, error: 'That WooCommerce product already has a SKU.' });
        p.sku = body.sku; p.uhub = body.uhub_product_id;
        return send(200, { ok: true, item: item(p) });
      }
      if (route === 'picture-sync') {
        const state = p.picture === 'ok' ? 'ok' : p.picture;
        const answer = { ok: true, state, result: state === 'ok' ? 'has-picture' : state, detail: '', gallery_cleared: 0, broken_gallery: 0 };
        if (body.mode !== 'fix') {
          if (state === 'missing' || state === 'broken') answer.can = canCopy(body.image_url);
          return send(200, { ...answer, item: item(p) });
        }
        if ((state === 'missing' || state === 'broken') && !body.leave_main) {
          if (canCopy(body.image_url) === 'yes') { answer.result = state === 'broken' ? 'repaired' : 'set'; p.picture = 'ok'; p.source = body.image_url; }
          else if (state === 'broken') { answer.result = 'broken-cleared'; answer.detail_result = canCopy(body.image_url); p.picture = 'missing'; }
          else answer.result = canCopy(body.image_url);
        }
        return send(200, { ...answer, item: item(p) });
      }
      return send(404, { ok: false, error: 'Unknown store route' });
    });
  });
  return { server, products, calls };
}

test('"Fix WooCommerce pictures": unlinked products, twins and links, check then fix', { timeout: 180000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-pictures-22035-'));
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  const woo = fakeWooCommerce();
  let child;
  let errors = '';
  try {
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [2, 'umember']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();
    await new Promise(resolve => woo.server.listen(0, '127.0.0.1', resolve));
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET, UMINION_STORE_SYNC: 'off',
      UMINION_WP_INTERNAL: `http://127.0.0.1:${woo.server.address().port}` };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    db.prepare('UPDATE users SET is_high_high_high_admin = 1 WHERE id = 1').run();
    db.prepare('DELETE FROM MainHubUpgradeV001ForProducts').run();
    const product = (name, sku, image_url) => Number(db.prepare(`INSERT INTO MainHubUpgradeV001ForProducts (name, price, image_url, store_type, store_id, user_id, sku_id, is_in_trash)
      VALUES (?, 10, ?, 'main', 0, 1, ?, 0)`).run(name, image_url, sku).lastInsertRowid);
    const ids = {
      shoe: product("Samira's Wares: Black Leather Shoes – Size 10.5", '2026_SamirasWaresBlackLeatherShoesSize105', '/api/uploads/shoe.png'),
      poster: product('Poster- Sister Union #13 (UnionEvent#13) 2025Classic(A)', 'iArt06,505.13.01A', '/api/uploads/su13.png'),
      tote: product('Union Tote', 'TOTE-1', '/api/uploads/tote.png'),
      teeA: product('T-Shirt', 'TEE-A', '/api/uploads/tee-a.png'),
      teeB: product('T Shirt', 'TEE-B', '/api/uploads/tee-b.png'),
      cap: product('Union Cap', '2026_UnionCap', '/api/uploads/cap.png'),
      mitten: product('Union Mitten', null, null),
    };
    db.prepare('INSERT INTO StoreOrderLines (wc_order_id, wc_item_id, wc_product_id) VALUES (9001, 1, 411)').run();
    db.close();
    const add = (id, name, sku, picture, extra = {}) => woo.products.set(id, { id, name, sku, picture, ...extra });
    add(401, 'Samira&#8217;s Wares: Black Leather Shoes &ndash; Size 10.50', 'SAM-SHOE-105', 'missing');
    add(402, "Samira's Wares: Black Leather Shoes – Size 10.5", '2026_SamirasWaresBlackLeatherShoesSize105', 'ok', { managed: true });
    add(403, 'Sister Union #13 (UnionEvent#13) 2025Classic(A)', 'UStoreButton005.025.02A', 'broken');
    add(404, 'Union Tote', 'TOTE-1', 'ok');
    add(405, 'Union Tote', '', 'missing');
    add(406, 'T-Shirt', 'TEE-A', 'ok');
    add(407, 'T Shirt', 'TEE-B', 'ok');
    add(408, 'T-shirt', '2026_TShirt', 'missing');
    add(409, "Zeena's Stickers- Vote Nov 3rd -012 Blue", 'Z-012', 'missing');
    add(410, 'Union Cap', 'CAP-OLD', 'missing');
    add(411, 'Union Cap', '2026_UnionCap', 'ok', { managed: true, orders: true });
    add(414, 'Union Mitten', '', 'missing');

    child = spawn(process.execPath, ['--input-type=module', '-e', `const {startServer}=await import(${JSON.stringify(dist('index.js'))}); await startServer(${apiPort});`],
      { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr.on('data', chunk => { errors = (errors + chunk.toString()).slice(-16000); });
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`API startup timed out: ${output}\n${errors}`)), 45000);
      child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-8000); if (output.includes('API Server running')) { clearTimeout(timer); resolve(); } });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${errors}`)); });
    });
    const base = `http://127.0.0.1:${apiPort}`;
    const tokenFor = userId => jwt.sign({ userId, username: userId === 1 ? 'uadmin' : 'umember', tv: 0 }, SECRET, { expiresIn: '1h' });
    const call = (pathname, { user, method = 'GET', body } = {}) => fetch(base + pathname, {
      method,
      headers: { ...(user ? { Cookie: `token=${tokenFor(user)}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' ? { Origin: base } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const runTo = async mode => {
      assert.equal((await call('/api/store/admin/picture-sync', { user: 1, method: 'POST', body: { mode } })).status, 200);
      let job;
      for (let i = 0; i < 200; i += 1) { job = (await (await call('/api/store/admin/picture-sync', { user: 1 })).json()).job; if (!job.running) break; await sleep(120); }
      assert.equal(job.step, 'Done', JSON.stringify(job));
      return job;
    };
    const find = (job, kind, wcId) => job.items.find(i => i.kind === kind && i.wcId === wcId);

    assert.equal((await call('/api/store/admin/sync-now', { user: 1, method: 'POST' })).status, 200);
    const preview = (await (await call('/api/store/admin/picture-sync', { user: 1 })).json()).preview;
    assert.deepEqual([preview.unlinked, preview.twins, preview.joins], [7, 1, 2], JSON.stringify(preview));

    // Check only: changes nothing, lists everything
    const before = JSON.stringify([...woo.products.values()]);
    const checked = await runTo('check');
    const c = checked.counts;
    assert.deepEqual([c['twin:can'], c['twin:kept'], c['twin:possible'], c['join:can']], [1, 1, 1, 2], JSON.stringify(c));
    assert.deepEqual([c.unlinked, c['unlinked:clear'], c['unlinked:unclear'], c['unlinked:none'], c['unlinked:noUhubPicture']], [7, 5, 1, 1, 1], JSON.stringify(c));
    assert.equal(JSON.stringify([...woo.products.values()]), before, 'Check only changed nothing');
    assert.ok(woo.calls.filter(x => x.route === 'picture-sync' || x.route === 'duplicate-merge').every(x => x.body.mode === 'check'));
    assert.ok(!woo.calls.some(x => x.route === 'product-set-sku'), 'no SKU set by a check');
    assert.equal(find(checked, 'twin', 401).result, 'can-merge');
    assert.equal(find(checked, 'twin', 401).copyWcId, 402);
    assert.match(find(checked, 'twin', 410).why, /orders/);
    assert.match(find(checked, 'twin', 405).why, /not a 2026_ copy/);
    assert.match(find(checked, 'join', 403).why, /UStoreButton005\.025\.02A/);
    assert.match(find(checked, 'join', 414).why, /2026_UnionMitten/);
    assert.match(find(checked, 'unlinked', 408).match, /^unclear: 2 uHub products fit/);
    assert.match(find(checked, 'unlinked', 409).match, /^no uHub product with this name/);
    assert.ok(!checked.items.some(i => i.kind === 'linked' && i.wcId === 402), 'the copy is shown as a twin, not checked as a linked product');

    // Fix
    const fixed = await runTo('fix');
    const f = fixed.counts;
    assert.deepEqual([f['twin:merged'], f['twin:kept'], f['twin:possible'], f['join:done']], [1, 1, 1, 2], JSON.stringify(f));
    const w = id => woo.products.get(id);
    assert.deepEqual([w(402).status, w(402).sku], ['trash', ''], 'the 2026_ copy is in the Trash');
    assert.deepEqual([w(401).sku, w(401).picture, w(401).source], ['SAM-SHOE-105', 'ok', '/api/uploads/shoe.png'], 'the original keeps its SKU and gets the picture');
    assert.deepEqual([w(403).picture, w(403).source], ['ok', '/api/uploads/su13.png'], 'the broken poster picture is replaced');
    assert.equal(w(405).source, '/api/uploads/tote.png', 'a clear match gets the picture even when its uHub product has another WooCommerce product');
    assert.deepEqual([w(408).picture, w(409).picture], ['missing', 'missing'], 'unclear and unmatched: nothing copied');
    assert.deepEqual([w(410).source, w(411).status || 'publish', w(411).sku], ['/api/uploads/cap.png', 'publish', '2026_UnionCap'], 'a copy with orders is never touched');
    assert.equal(w(414).sku, '2026_UnionMitten', 'a lone match with no SKU gets a 2026_ SKU and is linked');
    assert.equal(w(414).picture, 'missing', 'its uHub product has no picture');
    const read = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    const row = id => read.prepare('SELECT sku_id, wc_product_id FROM MainHubUpgradeV001ForProducts WHERE id = ?').get(id);
    assert.deepEqual(row(ids.shoe), { sku_id: 'SAM-SHOE-105', wc_product_id: 401 }, 'the uHub product is linked to the original');
    assert.deepEqual(row(ids.poster), { sku_id: 'UStoreButton005.025.02A', wc_product_id: 403 }, 'the poster takes the WooCommerce SKU');
    assert.deepEqual(row(ids.mitten), { sku_id: '2026_UnionMitten', wc_product_id: 414 });
    assert.deepEqual(row(ids.cap), { sku_id: '2026_UnionCap', wc_product_id: 411 }, 'the cap stays as it was');
    const logged = read.prepare("SELECT kind, state FROM StoreActionLog WHERE kind IN ('duplicate-merge', 'picture-join') ORDER BY kind").all();
    assert.deepEqual(logged, [{ kind: 'duplicate-merge', state: 'confirmed' }, { kind: 'picture-join', state: 'confirmed' }, { kind: 'picture-join', state: 'confirmed' }]);
    assert.equal(read.prepare("SELECT status FROM WooProducts WHERE wc_id = 402").get().status, 'trash', 'the uHub copy of WooCommerce knows the copy is in the Trash');
    read.close();

    // A second fix finds nothing new to merge or link
    const merges = woo.calls.filter(x => x.route === 'duplicate-merge' && x.body.mode === 'fix').length;
    const again = await runTo('fix');
    assert.equal(again.counts['twin:merged'] || 0, 0);
    assert.equal(again.counts['join:done'] || 0, 0);
    assert.equal(woo.calls.filter(x => x.route === 'duplicate-merge' && x.body.mode === 'fix').length, merges, 'no second merge');
  } finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    await new Promise(resolve => woo.server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
