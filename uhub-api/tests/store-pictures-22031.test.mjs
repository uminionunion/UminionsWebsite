// README 22.031 (Salem 2026-12-17): WooCommerce products that came from the uHub showed broken or no pictures.
//   1. The real inc/uminion-store-bridge.php against stand-in WordPress functions (needs the php command; skipped without it):
//      file names with commas/spaces/#/brackets, the uHub download without download_url (which refuses http://uhub-api:4001),
//      original → /data/originals → WebP copy, broken pictures found and repaired, working ones never replaced, removed ones left alone,
//      broken gallery pictures taken out, WooCommerce's stand-in picture put back, SKUs with commas.
//   2. "Fix WooCommerce pictures" against a running API and a stand-in WordPress: user id 1 only, Check only changes nothing,
//      Fix copies missing + broken pictures for every linked product and reports each one; a comma SKU is accepted.
//   3. The same SKU rule in the uHub API, the uHub page and WordPress; the Admin Hub box is there.
// Build first: `npm run build` (part 2 runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const SECRET = 'store-pictures-22031-fixture-secret-long-enough';
const dist = file => pathToFileURL(path.join(root, 'dist', 'server', file)).href;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};
let hasPhp = true;
try { execFileSync('php', ['-v'], { stdio: 'ignore' }); } catch { hasPhp = false; }

test('the WordPress bridge finds, fetches and repairs pictures (real PHP, stand-in WordPress)', { skip: hasPhp ? false : 'php is not installed here' }, async () => {
  const out = execFileSync('php', [path.join(root, 'tests', 'fixtures', 'store-bridge-pictures-harness.php')], { encoding: 'utf8' });
  assert.match(out, /^OK \d+/m, out);
  assert.ok(Number(/OK (\d+)/.exec(out)[1]) >= 50, out);
});

test('the bridge never uses download_url for the uHub, and the SKU rule is the same everywhere', async () => {
  const bridge = await readFile(path.join(repo, 'wp-content/themes/astra-child/inc/uminion-store-bridge.php'), 'utf8');
  assert.ok(!/download_url\(/.test(bridge.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '').replace(/\(download_url refuses[^)]*\)/g, '')), 'download_url refuses http://uhub-api:4001');
  assert.match(bridge, /case 'picture-sync':/);
  assert.match(bridge, /case 'picture-placeholder':/);
  const php = /UMINION_STORE_SKU_PATTERN = '\/(.+)\/';/.exec(bridge)[1];
  const api = /export const SKU_PATTERN = \/(.+)\/;/.exec(await readFile(path.join(root, 'server/store/catalog.ts'), 'utf8'))[1];
  const page = /export const SKU_PATTERN = \/(.+)\/;/.exec(await readFile(path.join(repo, 'includes/uhub/src/features/store/SkuField.tsx'), 'utf8'))[1];
  assert.equal(php, api); assert.equal(api, page);
  assert.ok(new RegExp(api).test('iArt06,505.02.01A'), 'commas are allowed');
  assert.ok(!new RegExp(api).test('iArt06 505'), 'spaces are not');
  const editor = await readFile(path.join(repo, 'includes/uhub/src/features/store/WooItemsEditor.tsx'), 'utf8');
  assert.match(editor, /<PictureSyncBox onDone=/);
  assert.match(editor, /'\/api\/store\/admin\/picture-sync'/);
  assert.ok(editor.includes("pattern: '[A-Za-z0-9][A-Za-z0-9.,_\\\\-]{1,63}'"), 'the SKU box takes commas');
});

/** A tiny WooCommerce that answers catalog, picture-sync and picture-placeholder like inc/uminion-store-bridge.php. */
function fakeWooCommerce() {
  const products = new Map();
  const calls = [];
  const item = p => ({ id: p.id, parent_id: 0, type: 'simple', sku: p.sku, name: p.name, status: 'publish', price: '5', regular_price: '5', sale_price: '',
    stock_status: 'instock', stock_quantity: null, purchasable: true, virtual: false, permalink: `http://shop.test/p/${p.id}/`,
    image: p.picture === 'ok' ? `http://shop.test/wp-content/uploads/${p.id}.png` : (p.picture === 'broken' ? `http://shop.test/wp-content/uploads/gone-${p.id}.png` : null),
    categories: [], attributes: null, uhub_product_id: null, pixeltickets: 0 });
  const canCopy = url => /^\/(api\/uploads|includesUserPictures)\//.test(url) && !url.includes('missing') ? 'yes' : (url ? 'download-failed' : 'not-found');
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      const route = (new URL(req.url, 'http://x').searchParams.get('rest_route') || '').replace('/uminion/v1/store/', '');
      const body = JSON.parse(raw || '{}');
      calls.push({ route, body });
      const send = (status, answer) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer));
      if (route === 'catalog') return send(200, { ok: true, items: [...products.values()].map(item), more: false });
      if (route === 'picture-placeholder') return send(200, { ok: true, state: body.mode === 'fix' ? 'repaired' : 'broken' });
      const p = products.get(Number(body.wc_id));
      if (!p) return send(404, { ok: false, error: 'No such product' });
      if (route === 'product-upsert') return send(200, { ok: true, id: p.id, managed: false, created: false, status: 'publish' });
      if (route === 'picture-sync') {
        const state = p.picture === 'ok' ? 'ok' : p.picture;
        const answer = { ok: true, state, result: state === 'ok' ? 'has-picture' : state, detail: '', gallery_cleared: 0, broken_gallery: p.brokenGallery || 0 };
        if (body.mode !== 'fix') {
          if (state === 'missing' || state === 'broken') { answer.can = canCopy(body.image_url); if (answer.can !== 'yes') answer.detail = 'the uHub answered 404'; }
          return send(200, { ...answer, item: item(p) });
        }
        if (p.brokenGallery) { answer.gallery_cleared = p.brokenGallery; p.brokenGallery = 0; }
        if (state === 'missing' || state === 'broken') {
          if (canCopy(body.image_url) === 'yes') { answer.result = state === 'broken' ? 'repaired' : 'set'; p.picture = 'ok'; p.source = body.image_url; }
          else if (state === 'broken') { answer.result = 'broken-cleared'; answer.detail_result = 'download-failed'; answer.detail = 'the uHub answered 404'; p.picture = 'missing'; }
          else { answer.result = canCopy(body.image_url); answer.detail = 'the uHub answered 404'; }
        }
        return send(200, { ...answer, item: item(p) });
      }
      return send(404, { ok: false, error: 'Unknown store route' });
    });
  });
  return { server, products, calls };
}

test('"Fix WooCommerce pictures" against a running API: check, then fix, every linked product', { timeout: 180000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-pictures-22031-'));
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
    const product = (name, sku, image_url) => db.prepare(`INSERT INTO MainHubUpgradeV001ForProducts (name, price, image_url, store_type, store_id, user_id, sku_id, is_in_trash)
      VALUES (?, 10, ?, 'main', 0, 1, ?, 0)`).run(name, image_url, sku).lastInsertRowid;
    const ids = {
      missing: product('Sister Union Tee', 'iArt06,505.02.01A', '/api/uploads/1702-iArt06,505.02.01A Front (1).png'),
      broken: product('Union Mug', 'MUG-1', '/includesUserPictures/Mug.webp'),
      fine: product('Union Hat', 'HAT-1', '/api/uploads/hat.png'),
      removed: product('Union Pin', 'PIN-1', '/api/uploads/pin.png'),
      brokenNoCopy: product('Union Scarf', 'SCARF-1', '/api/uploads/missing-scarf.png'),
      noUhubPicture: product('Union Sock', 'SOCK-1', null),
      unlinked: product('Not In Woo', 'NOT-IN-WOO', '/api/uploads/x.png'),
    };
    db.close();
    const add = (id, name, sku, picture, extra = {}) => woo.products.set(id, { id, name, sku, picture, ...extra });
    add(201, 'Sister Union Tee', 'iArt06,505.02.01A', 'missing');
    add(202, 'Union Mug', 'MUG-1', 'broken', { brokenGallery: 2 });
    add(203, 'Union Hat', 'HAT-1', 'ok');
    add(204, 'Union Pin', 'PIN-1', 'removed-by-admin');
    add(205, 'Union Scarf', 'SCARF-1', 'broken');
    add(206, 'Union Sock', 'SOCK-1', 'missing');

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
    const runTo = async () => {
      let job;
      for (let i = 0; i < 150; i += 1) { job = (await (await call('/api/store/admin/picture-sync', { user: 1 })).json()).job; if (!job.running) return job; await sleep(120); }
      assert.fail('the run did not finish');
    };

    assert.equal((await call('/api/store/admin/picture-sync')).status, 401);
    assert.equal((await call('/api/store/admin/picture-sync', { user: 2 })).status, 403, 'a member: no');
    assert.equal((await call('/api/store/admin/picture-sync', { user: 2, method: 'POST', body: { mode: 'fix' } })).status, 403);
    assert.equal((await call('/api/store/admin/sync-now', { user: 1, method: 'POST' })).status, 200);
    const read = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    assert.equal(read.prepare('SELECT wc_product_id FROM MainHubUpgradeV001ForProducts WHERE id = ?').get(ids.missing).wc_product_id, 201, 'a comma SKU links');
    const preview = (await (await call('/api/store/admin/picture-sync', { user: 1 })).json()).preview;
    assert.deepEqual([preview.linked, preview.withUhubPicture, preview.wooShowsNoPicture], [6, 5, 3], JSON.stringify(preview));

    // Check only: changes nothing
    assert.equal((await call('/api/store/admin/picture-sync', { user: 1, method: 'POST', body: { mode: 'check' } })).status, 200);
    const checked = await runTo();
    assert.equal(checked.step, 'Done', JSON.stringify(checked));
    assert.equal(checked.mode, 'check');
    const c = checked.counts;
    assert.deepEqual([c.ok, c.missing, c.broken, c['removed-by-admin'], c.canFix, c.cannot, c.brokenGallery], [1, 2, 2, 1, 2, 2, 1], JSON.stringify(c));
    assert.equal(checked.total, 6, 'the unlinked product is not asked');
    assert.equal(checked.placeholder, 'broken');
    assert.deepEqual([...woo.products.values()].map(p => p.picture), ['missing', 'broken', 'ok', 'removed-by-admin', 'broken', 'missing'], 'nothing changed');
    assert.ok(woo.calls.filter(x => x.route === 'picture-sync').every(x => x.body.mode === 'check'));
    const scarfCheck = checked.items.find(i => i.productId === Number(ids.brokenNoCopy));
    assert.match(scarfCheck.why, /could not fetch the picture from the uHub \(the uHub answered 404\)/);
    assert.match(checked.items.find(i => i.productId === Number(ids.noUhubPicture)).why, /has no picture/);

    // Fix
    assert.equal((await call('/api/store/admin/picture-sync', { user: 1, method: 'POST', body: { mode: 'fix' } })).status, 200);
    const fixed = await runTo();
    assert.equal(fixed.step, 'Done', JSON.stringify(fixed));
    const f = fixed.counts;
    assert.deepEqual([f['result:set'], f['result:repaired'], f['result:broken-cleared'], f['result:has-picture'], f['result:removed-by-admin'], f.cannot],
      [1, 1, 1, 1, 1, 2], JSON.stringify(f));
    assert.equal(fixed.galleryCleared, 2);
    assert.equal(fixed.placeholder, 'repaired');
    assert.equal(woo.products.get(201).source, '/api/uploads/1702-iArt06,505.02.01A Front (1).png', 'the uHub picture address is sent as it is saved');
    assert.equal(woo.products.get(202).source, '/includesUserPictures/Mug.webp', 'the broken picture was replaced');
    assert.equal(woo.products.get(203).source, undefined, 'a working picture is never replaced');
    assert.equal(woo.products.get(204).picture, 'removed-by-admin', 'removed on purpose stays removed');
    assert.equal(woo.products.get(205).picture, 'missing', 'a broken picture with no uHub copy is taken off');
    assert.match(fixed.items.find(i => i.productId === Number(ids.brokenNoCopy)).why, /^the broken picture was taken off; WordPress could not fetch/);
    const mirror = read.prepare('SELECT wc_id, image_url FROM WooProducts ORDER BY wc_id').all();
    assert.ok(mirror.find(m => m.wc_id === 201).image_url, 'the uHub copy of WooCommerce learns the new picture');
    read.close();
    const after = (await (await call('/api/store/admin/picture-sync', { user: 1 })).json()).preview;
    assert.equal(after.wooShowsNoPicture, 3, 'still without a picture: the pin (removed on purpose), the scarf and the sock (nothing to copy)');
    const log = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    const runs = log.prepare("SELECT state FROM StoreActionLog WHERE kind = 'picture-sync'").all();
    log.close();
    assert.deepEqual(runs.map(r => r.state), ['confirmed', 'confirmed'], 'both runs are logged');
  } finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    await new Promise(resolve => woo.server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
