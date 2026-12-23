// README 22.039 (Salem 2026-12-17): "Lets say a user adds wares to their userStore. Does it get added to our woocommerce? It should.
// Do i have to click sync now or not?" A member's new item goes to WooCommerce by itself the moment it is saved (no Sync now). When
// WordPress cannot take it right then, the next catalog sync (each hour, or Admin Hub → Store → Sync now) sends it again by itself,
// except an item in the Trash or one whose WooCommerce product was deleted there for good.
// Also 22.039: uA (user id 10, a limited admin) is taken out of UmiMatch at start-up, and the browser hides UmiMatch from uA.
// Build first: `npm run build` (this runs dist/).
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
const SECRET = 'store-member-wares-22039-fixture-secret-long';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};
function freshDatabase(directory, users) {
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
  seed.close();
  for (const [id, name] of users) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
  fixture.close();
}

test('the browser hides UmiMatch from uA and shows every Traffic page but UmiMatch', async () => {
  const src = file => readFile(path.join(repo, 'includes', 'uhub', 'src', file), 'utf8');
  const access = await src('lib/umimatch-access.ts');
  assert.match(access, /is_limited_admin\) === 1/);
  for (const [file, pattern] of [
    ['features/custom-buttons/CustomButtonGrid.tsx', /slot === UMIMATCH_BUTTON && hasNoUmiMatch\(user\)\);/], // the heart is disabled
    ['features/custom-buttons/custom-button-actions.ts', /buttonNumber === 3 && hasNoUmiMatch\(user\)\) return;/], // nothing launches it
    ['features/hub/carousels.tsx', /item\.button_number\) !== UMIMATCH_BUTTON/], // no UmiMatch banners
    ['features/profile/MainUhubFeatureV001ForMyProfileModal.tsx', /showTopAnvilFeature && !hasNoUmiMatch\(user\)/], // no phone UmiMatch button
    ['features/hub/BroadcastView.tsx', /'UmiMatch#22' && hasNoUmiMatch\(user\)\) return null;/],
    ['features/hub/TrafficModal.tsx', /noUmiMatch && i === UMIMATCH_PAGE/],
  ]) assert.match(await src(file), pattern, file);
  assert.doesNotMatch(await src('features/hub/TrafficModal.tsx'), /^\s*const pageCount = useAuth\(\)\.user\?\.id === 1 \? PAGE_TITLES\.length : 16;/m, 'pages 17–20 are no longer user id 1 only');
});

test("a member's new item goes to WooCommerce by itself; a failed send is sent again by the next sync", { timeout: 120000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22039-'));
  let child;
  let wordpress;
  let errors = '';
  try {
    freshDatabase(directory, [[1, 'uadmin'], [5, 'useller'], [10, 'uA']]);
    const apiPort = await freePort();
    const wpPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: `http://127.0.0.1:${wpPort}`, UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));

    // uA had once signed up for UmiMatch: start-up takes them out (22.039).
    db.prepare('UPDATE users SET is_limited_admin = 1, is_traffic_viewer = 1 WHERE id = 10').run();
    const profileColumns = db.prepare('PRAGMA table_info(UmiMatchProfiles)').all().map(c => c.name);
    assert.ok(profileColumns.includes('is_enrolled'));
    db.prepare('INSERT INTO UmiMatchProfiles (user_id, is_enrolled) VALUES (10, 1), (5, 1)').run();

    // A product whose WooCommerce twin was deleted there for good, and one in the Trash: both had a failed send. Neither is sent again.
    const now = new Date().toISOString();
    const gone = db.prepare(`INSERT INTO MainHubUpgradeV001ForProducts (name, price, store_type, user_id, sku_id, is_in_trash, woo_error)
      VALUES ('Deleted in WooCommerce', 5, 'user', 5, 'GONE-1', 0, 'old problem')`).run().lastInsertRowid;
    db.prepare("INSERT INTO WooProducts (wc_id, sku, sku_lower, name, status, synced_at, missing_since) VALUES (999, 'GONE-1', 'gone-1', 'Deleted', 'publish', ?, ?)").run(now, now);
    const trashed = db.prepare(`INSERT INTO MainHubUpgradeV001ForProducts (name, price, store_type, user_id, sku_id, is_in_trash, woo_error)
      VALUES ('In the Trash', 5, 'user', 5, 'TRASH-1', 1, 'old problem')`).run().lastInsertRowid;
    // Start-up steps run again (as on every deploy), now that uA's old UmiMatch profile is there.
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });

    let wpDown = false;
    const made = new Map(); // sku → WooCommerce product
    const upserts = [];
    wordpress = http.createServer(async (req, res) => {
      const route = new URL(req.url, 'http://x').searchParams.get('rest_route')?.replace('/uminion/v1/store/', '') || '';
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = raw ? JSON.parse(raw) : {};
      const reply = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
      const [id, code] = String(req.headers['x-uminion-store-code'] || '').split('.');
      const check = await fetch(`http://127.0.0.1:${apiPort}/api/store/internal/verify?id=${id}&code=${code}&route=${encodeURIComponent(route)}`);
      if (check.status !== 200) return reply(403, { ok: false, error: 'not verified' });
      if (route === 'product-upsert') {
        if (wpDown) return reply(503, { ok: false, error: 'WordPress is restarting' });
        upserts.push(body);
        const item = made.get(body.sku) || { id: 500 + made.size, parent_id: 0, type: 'simple', sku: body.sku, status: 'publish', uhub_product_id: body.uhub_product_id };
        Object.assign(item, { name: body.name, price: String(body.price) });
        made.set(body.sku, item);
        return reply(200, { id: item.id, managed: true, created: true, status: 'publish' });
      }
      if (route === 'catalog') return reply(200, { items: [...made.values()], more: false });
      if (route === 'orders-changed') return reply(200, { ids: [] });
      return reply(404, { ok: false, error: `no route ${route} in this pretend WordPress` });
    });
    await new Promise(resolve => wordpress.listen(wpPort, '127.0.0.1', resolve));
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
    const call = (pathname, { user, method = 'GET', body } = {}) => fetch(base + pathname, {
      method, headers: { ...(user ? { Cookie: `token=${tokenFor(user)}`, Origin: base } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const product = id => db.prepare('SELECT wc_product_id, woo_status, woo_error, sku_id FROM MainHubUpgradeV001ForProducts WHERE id = ?').get(id);

    // start-up took uA out of UmiMatch; other members stay in.
    assert.equal(db.prepare('SELECT is_enrolled FROM UmiMatchProfiles WHERE user_id = 10').get().is_enrolled, 0, 'uA is out of UmiMatch');
    assert.equal(db.prepare('SELECT is_enrolled FROM UmiMatchProfiles WHERE user_id = 5').get().is_enrolled, 1, 'members stay in');

    // ---- 1. WordPress is up: the member's new item is in WooCommerce right away, no Sync now ----
    // 22.061 (Salem, miniPatch): only "Through the Union" items go to WooCommerce, and they need a SKU. A cash item is the seller's own sale.
    const noSku = await call('/api/products', { user: 5, method: 'POST', body: { name: 'No SKU mug', price: '3', payment_method: 'through_union' } });
    assert.equal(noSku.status, 400, 'Through the Union without a SKU is refused');
    const cash = await call('/api/products', { user: 5, method: 'POST', body: { name: 'Cash mug', price: '4', payment_method: 'cash' } });
    assert.equal(cash.status, 201, await cash.clone().text());
    const cashId = (await cash.json()).productId;
    const blue = await call('/api/products', { user: 5, method: 'POST', body: { name: 'Blue mug', price: '12.50', description: 'A mug', payment_method: 'through_union', sku_id: 'BLUE-MUG-1' } });
    assert.equal(blue.status, 201, await blue.clone().text());
    const blueId = (await blue.json()).productId;
    await sleep(1500);
    assert.equal(upserts.length, 1, 'sent once, by itself');
    assert.equal(upserts[0].name, 'Blue mug');
    assert.equal(upserts[0].seller_user_id, 5, 'WooCommerce knows the seller, so the money goes to escrow');
    assert.equal(upserts[0].category, 'member-stores');
    assert.equal(product(blueId).woo_status, 'linked');
    assert.ok(product(blueId).wc_product_id);
    assert.ok(!upserts.some(u => u.name === 'Cash mug'), 'a cash item is never sent to WooCommerce');
    assert.equal(product(cashId).woo_status, 'not-union');
    assert.equal(product(cashId).sku_id, null, 'no SKU made up for a cash item');
    const cashCart = await call('/api/products/cart/add', { user: 1, method: 'POST', body: { product_id: cashId } });
    assert.equal(cashCart.status, 409, 'a cash item is not bought in the Union cart');
    const blueCart = await call('/api/products/cart/add', { user: 1, method: 'POST', body: { product_id: blueId } });
    assert.equal(blueCart.status, 200, await blueCart.clone().text());

    // ---- 2. WordPress is restarting: the send fails and is kept on the item ----
    wpDown = true;
    const red = await call('/api/products', { user: 5, method: 'POST', body: { name: 'Red mug', price: '9', payment_method: 'through_union', sku_id: 'RED-MUG-1' } });
    assert.equal(red.status, 201);
    const redId = (await red.json()).productId;
    await sleep(1500);
    assert.equal(product(redId).woo_status, 'error');
    assert.equal(product(redId).wc_product_id, null);

    // ---- 3. WordPress is back: the next sync (here Sync now) sends it again by itself ----
    wpDown = false;
    const sync = await call('/api/store/admin/sync-now', { user: 1, method: 'POST' });
    assert.equal(sync.status, 200, await sync.clone().text());
    assert.equal(product(redId).woo_status, 'linked', JSON.stringify(product(redId)));
    assert.equal(product(redId).woo_error, null);
    assert.ok(made.has(product(redId).sku_id), 'the Red mug is now in WooCommerce');
    const log = db.prepare("SELECT detail_json FROM StoreActionLog WHERE kind = 'catalog-sync' AND state = 'confirmed' ORDER BY rowid DESC LIMIT 1").get();
    assert.match(String(log?.detail_json || ''), /"resent":1/, 'exactly one item was sent again');
    assert.ok(!upserts.some(u => u.sku === 'GONE-1'), 'deleted in WooCommerce on purpose: not made again');
    assert.ok(!upserts.some(u => u.sku === 'TRASH-1'), 'in the Trash: not sent');
    assert.equal(product(gone).wc_product_id, null);
    assert.equal(product(trashed).wc_product_id, null);

    // ---- 4. Seller money: still waits for user id 1 (nothing paid by a product send) ----
    assert.equal(db.prepare('SELECT count(*) AS n FROM WalletLedger').get().n, 0);
    db.close();
  } finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    if (wordpress) await new Promise(resolve => wordpress.close(resolve));
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
