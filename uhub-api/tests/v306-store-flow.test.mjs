// README 21.020 (V3.06): the whole store, end to end, against a real uhub-api and a pretend WordPress/WooCommerce.
//
// The pretend WordPress answers the store bridge's routes the way inc/uminion-store-bridge.php does, and checks every call's
// one-time code with uhub-api (/api/store/internal/verify), exactly like the PHP side. Then the test plays a real shop day:
// a paid order with a member's T-shirt and two PixelTickets packs, nudged twice (must count once), the seller's shipping proof,
// user 1's approval and payout, a refund, a failed payment, and the security doors around it (internal-only nudges, CSRF,
// unsigned webhooks, user-1-only payouts, logout everywhere, the login cookie, Million-Pixel closed by default).
// Build first: `npm run build` (the test runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'v306-store-flow-fixture-secret-that-is-long-enough';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

test('V3.06 store: orders, escrow 97/3, PixelTickets once, payouts by user 1, refunds, and the security doors', { timeout: 120000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-v306-store-'));
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  let child;
  let wordpress;
  let errors = '';
  try {
    // Schema only from the seed (no shipped records), then three accounts: admin 1, seller 4, buyer 5.
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [4, 'useller'], [5, 'ubuyer']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();

    const apiPort = await freePort();
    const wpPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: `http://127.0.0.1:${wpPort}`, UMIMAIL_QUIET_REQUESTS: '100000' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });

    const db = new Database(path.join(directory, 'database.sqlite'));
    // V3.06 schema (21.003) and the first-300 gift (21.010): every account here is in the first 300, so each has exactly 1 ticket.
    const userColumns = db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
    for (const column of ['token_version', 'email', 'phone_number']) assert.ok(userColumns.includes(column), column);
    for (const table of ['WooProducts', 'StoreOrders', 'StoreOrderLines', 'SellerEscrow', 'StoreActionLog', 'PixelTicketLedger', 'UmiMailQueue', 'SecretSettings']) {
      assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table), table);
    }
    const tickets = id => db.prepare('SELECT total_pixeltickets AS n FROM MillionPixelUserTickets WHERE user_id = ?').get(id)?.n ?? 0;
    assert.deepEqual([tickets(1), tickets(4), tickets(5)], [1, 1, 1], 'the first 300 accounts get 1 PixelTicket each');
    // The seller's own product, linked to WooCommerce by its SKU.
    db.prepare("INSERT INTO MainHubUpgradeV001ForProducts(name,store_type,user_id,price,sku_id) VALUES ('Seller tee','user',4,20,'SELLER-TEE')").run();

    // ---- the pretend WordPress (inc/uminion-store-bridge.php) ----
    const orders = new Map();
    const notes = [];
    const verifyResults = [];
    const line = (item_id, sku, name, quantity, total, total_tax, extra = {}) => ({ item_id, product_id: item_id + 500, variation_id: 0, sku, name, quantity,
      total, total_tax, refunded_total: '0', refunded_qty: 0, uhub_product_id: null, seller_user_id: null, pixeltickets: 0, ...extra });
    const order = (id, status, lines, extra = {}) => ({ id, status, is_paid: ['processing', 'completed'].includes(status), currency: 'USD',
      total: '0', total_tax: '0', shipping_total: '5.00', shipping_tax: '0', total_refunded: '0', payment_method: 'stripe',
      date_created: '2026-12-15T12:00:00', date_paid: null, uhub_user_id: 5, delivered: false, lines, ...extra });
    orders.set(101, order(101, 'processing', [line(1, 'SELLER-TEE', 'Seller tee', 1, '20.00', '1.40'), line(2, 'PIXELTICKETS-100', '100 PixelTickets', 2, '10.00', '0')]));
    orders.set(102, order(102, 'failed', [line(3, 'SELLER-TEE', 'Seller tee', 1, '20.00', '0')]));
    wordpress = http.createServer(async (req, res) => {
      const route = new URL(req.url, 'http://x').searchParams.get('rest_route')?.replace('/uminion/v1/store/', '') || '';
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = raw ? JSON.parse(raw) : {};
      // Like the PHP: ask uhub-api whether it really sent this code, for this route.
      const [id, code] = String(req.headers['x-uminion-store-code'] || '').split('.');
      const check = await fetch(`http://127.0.0.1:${apiPort}/api/store/internal/verify?id=${id}&code=${code}&route=${encodeURIComponent(route)}`);
      verifyResults.push(check.status);
      const reply = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
      if (check.status !== 200) return reply(403, { ok: false, error: 'not verified' });
      if (route === 'order') return reply(200, { order: orders.get(Number(body.id)) || null });
      if (route === 'order-note') { notes.push(body); return reply(200, { ok: true }); }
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
    const tokenFor = (userId, tv = 0) => jwt.sign({ userId, username: `u${userId}`, tv }, SECRET, { expiresIn: '1h' });
    const call = (pathname, { user, token, method = 'GET', body, headers = {} } = {}) => fetch(base + pathname, {
      method,
      headers: { ...(user || token ? { Cookie: `token=${token || tokenFor(user)}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const nudge = (id, headers = {}) => call('/api/store/internal/event', { method: 'POST', body: { type: 'order.paid', id }, headers });

    // ---- 1. The nudge door is inside-Docker only ----
    assert.equal((await nudge(101, { 'X-Forwarded-For': '203.0.113.9' })).status, 404, 'a nudge through the public website is refused');
    assert.equal((await call(`/api/store/internal/verify?id=x&code=y&route=order`, {})).status, 403, 'a made-up code is refused');

    // ---- 2. A paid order, nudged twice in a burst and once more later: everything happens exactly once ----
    assert.equal((await nudge(101)).status, 202);
    assert.equal((await nudge(101)).status, 202);
    await sleep(3500);
    await nudge(101);
    await sleep(3500);
    assert.ok(verifyResults.length > 0 && verifyResults.every(status => status === 200), 'every bridge call carried a valid one-time code');
    const escrow = db.prepare('SELECT * FROM SellerEscrow WHERE wc_order_id = 101').all();
    assert.equal(escrow.length, 1, 'one escrow row for the seller line');
    // Shipping 5.00 is shared by price: tee 20.00 of 40.00 → 2.50 (250 cents)... the tee line is 2000 of 3000 cents of line totals.
    const shippingShare = Math.floor(500 * 2000 / 3000);
    const gross = 2000 + 140 + shippingShare;
    assert.deepEqual([escrow[0].seller_user_id, escrow[0].gross_cents, escrow[0].seller_cents, escrow[0].union_cents, escrow[0].state],
      [4, gross, Math.floor(gross * 0.97), gross - Math.floor(gross * 0.97), 'awaiting_shipment'], '97% seller / 3% Union of item + tax + shipping share');
    assert.equal(tickets(5), 1 + 200, '2 packs × 100 PixelTickets, credited once');
    assert.equal(db.prepare("SELECT count(*) AS n FROM PixelTicketLedger WHERE ref LIKE 'wc:101:%'").get().n, 1);
    assert.equal(notes.filter(n => n.id === 101 && n.delivered).length, 1, '"delivered" written back to WooCommerce once');
    const purchase = db.prepare("SELECT * FROM StoreActionLog WHERE action_key = 'order:101:paid'").get();
    assert.equal(purchase.category, 'purchase');
    const years = (Date.parse(purchase.retain_until) - Date.now()) / (365.25 * 86400_000);
    assert.ok(years > 26.9 && years < 27.1, `purchases are kept 27 years (got ${years.toFixed(2)})`);
    assert.equal(db.prepare("SELECT delivered_at IS NOT NULL AS d FROM StoreOrders WHERE wc_order_id = 101").get().d, 1);

    // ---- 3. The seller and user 1 ----
    const sales = await (await call('/api/store/my-sales', { user: 4 })).json();
    assert.ok(JSON.stringify(sales).includes('Seller tee'), 'the seller sees the sale');
    const escrowId = escrow[0].id;
    assert.equal((await call(`/api/store/my-sales/${escrowId}/shipped`, { user: 5, method: 'POST', body: { carrier: 'USPS', tracking: '9400' } })).status, 404, 'only the seller can send proof');
    assert.equal((await call(`/api/store/my-sales/${escrowId}/shipped`, { user: 4, method: 'POST', body: { carrier: 'USPS', tracking: '9400' },
      headers: { Origin: 'https://evil.example' } })).status, 403, 'CSRF: a signed-in change from another website is refused');
    assert.equal((await call(`/api/store/my-sales/${escrowId}/shipped`, { user: 4, method: 'POST', body: { carrier: 'USPS', tracking: '9400 1111' },
      headers: { Origin: base } })).status, 200);
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/payout`, { user: 1, method: 'POST', body: { reference: 'x' } })).status, 409, 'no payout before approval');
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/approve`, { user: 4, method: 'POST' })).status, 403, 'only user id 1 approves');
    db.prepare('INSERT OR IGNORE INTO users(id,username,password) VALUES (6,?,?)').run('uhightop', 'x');
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/approve`, { user: 6, method: 'POST' })).status, 403, 'not even another admin');
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/approve`, { user: 1, method: 'POST' })).status, 200);
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/payout`, { user: 1, method: 'POST', body: { outcome: 'failed', reason: 'bank said no' } })).status, 200);
    assert.equal(db.prepare('SELECT state FROM SellerEscrow WHERE id = ?').get(escrowId).state, 'payout_failed', 'a failed payout is recorded, never retried by the server');
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/payout`, { user: 1, method: 'POST', body: { reference: 'TRF-1' } })).status, 200);
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/payout`, { user: 1, method: 'POST', body: { reference: 'TRF-2' } })).status, 409, 'never paid twice');
    const paid = db.prepare('SELECT state, payout_reference FROM SellerEscrow WHERE id = ?').get(escrowId);
    assert.deepEqual([paid.state, paid.payout_reference], ['payout_sent', 'TRF-1']);

    // ---- 4. Refund of the PixelTickets line: taken back once; refund of the tee after payout: user 1 is told, nothing undone ----
    const refunded = orders.get(101);
    refunded.status = 'refunded';
    refunded.total_refunded = '41.40';
    refunded.lines.forEach(l => { l.refunded_total = `-${l.total}`; });
    await nudge(101);
    await sleep(3500);
    await nudge(101);
    await sleep(3500);
    assert.equal(tickets(5), 1, 'the 200 bought tickets are taken back, once');
    assert.equal(db.prepare('SELECT state FROM SellerEscrow WHERE id = ?').get(escrowId).state, 'payout_sent', 'money already sent is not silently changed');

    // ---- 5. A failed payment: the buyer is told once, nothing is held or credited ----
    await nudge(102);
    await sleep(3500);
    assert.equal(db.prepare("SELECT count(*) AS n FROM StoreActionLog WHERE action_key = 'order:102:payment-failed-notice'").get().n, 1);
    assert.equal(db.prepare('SELECT count(*) AS n FROM SellerEscrow WHERE wc_order_id = 102').get().n, 0);

    // ---- 5b. A whole-order refund that names no lines (how a Stripe dashboard refund arrives): still undoes the hold and tickets.
    // Found in the real WordPress + WooCommerce check: these refunds used to be skipped. ----
    orders.set(103, order(103, 'processing', [line(4, 'SELLER-TEE', 'Seller tee', 1, '20.00', '0'), line(5, 'PIXELTICKETS-100', '100 PixelTickets', 1, '10.00', '0')]));
    await nudge(103);
    await sleep(3500);
    assert.equal(tickets(5), 101, 'order 103 adds 100 tickets');
    assert.equal(db.prepare('SELECT state FROM SellerEscrow WHERE wc_order_id = 103').get().state, 'awaiting_shipment');
    Object.assign(orders.get(103), { status: 'refunded', total_refunded: '35.00' }); // the lines keep refunded_total '0'
    await nudge(103);
    await sleep(3500);
    await nudge(103);
    await sleep(3500);
    assert.equal(db.prepare('SELECT state FROM SellerEscrow WHERE wc_order_id = 103').get().state, 'refunded', 'a refund with no lines still clears the hold');
    assert.equal(tickets(5), 1, 'and takes the tickets back, once');
    // A part refund with no lines can't be matched to a seller: user 1 is told once, nothing else changes.
    orders.set(104, order(104, 'processing', [line(6, 'SELLER-TEE', 'Seller tee', 1, '20.00', '0')]));
    await nudge(104);
    await sleep(3500);
    orders.get(104).total_refunded = '5.00';
    await nudge(104);
    await sleep(3500);
    await nudge(104);
    await sleep(3500);
    assert.equal(db.prepare("SELECT count(*) AS n FROM StoreActionLog WHERE action_key = 'order:104:unassigned-refund:500'").get().n, 1);
    assert.equal(db.prepare('SELECT state FROM SellerEscrow WHERE wc_order_id = 104').get().state, 'awaiting_shipment', 'the hold is left for user 1 to settle');

    // ---- 6. Unsigned WooCommerce webhooks are refused (none configured) ----
    assert.equal((await fetch(`${base}/api/store/webhooks`, { method: 'POST', body: '{"id":101}', headers: { 'X-WC-Webhook-Topic': 'order.updated' } })).status, 503);

    // ---- 7. Million-Pixel stays closed for everyone but user 1 (21.010) ----
    const change = await call('/api/million-pixel/pixels/1/1/change', { user: 5, method: 'POST', body: { color: '#ff0000' } });
    assert.equal(change.status, 403, 'the board is closed to members until user 1 opens it');
    assert.equal((await call('/api/million-pixel/admin/open', { user: 5, method: 'PUT', body: { open: true } })).status, 403, 'only user 1 can open it');

    // ---- 8. Logout everywhere ends older logins (token_version, 21.002) ----
    const oldToken = tokenFor(4, 0);
    assert.equal((await call('/api/auth/me', { token: oldToken })).status, 200);
    db.prepare('UPDATE users SET token_version = 1 WHERE id = 4').run();
    await sleep(31000); // token versions are remembered for 30 seconds
    assert.equal((await call('/api/store/my-sales', { token: oldToken })).status, 401, 'a token from before "log out everywhere" no longer works');
    assert.equal((await call('/api/store/my-sales', { token: tokenFor(4, 1) })).status, 200);
    db.close();
  } finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    if (wordpress) await new Promise(resolve => wordpress.close(resolve));
    if (fixture.open) fixture.close();
    if (seed.open) seed.close();
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
