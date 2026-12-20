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
import sharp from 'sharp';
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
    // 22.050: these tests count bought tickets only; the first-1,000 welcome gift (3 Black tickets) is tested in product-share-22050, so every
    // place is marked as already given here.
    fixture.exec(`CREATE TABLE IF NOT EXISTS WelcomeGifts (user_id INTEGER PRIMARY KEY, place INTEGER NOT NULL UNIQUE CHECK (place BETWEEN 1 AND 1000), tickets INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000) INSERT OR IGNORE INTO WelcomeGifts(user_id, place, tickets) SELECT i, i, 0 FROM n;`);
    fixture.close();

    const apiPort = await freePort();
    const wpPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: `http://127.0.0.1:${wpPort}`, UMIMAIL_QUIET_REQUESTS: '100000' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });

    const db = new Database(path.join(directory, 'database.sqlite'));
    // V3.06 schema (21.003). 22.037 (v3.6.9, Salem): the first-300 gift (21.010) is off until Salem has tested, so everyone starts at 0.
    const userColumns = db.prepare('PRAGMA table_info(users)').all().map(c => c.name);
    for (const column of ['token_version', 'email', 'phone_number']) assert.ok(userColumns.includes(column), column);
    for (const table of ['WooProducts', 'StoreOrders', 'StoreOrderLines', 'SellerEscrow', 'StoreActionLog', 'PixelTicketLedger', 'UmiMailQueue', 'SecretSettings']) {
      assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table), table);
    }
    const tickets = id => db.prepare('SELECT total_pixeltickets AS n FROM MillionPixelUserTickets WHERE user_id = ?').get(id)?.n ?? 0;
    assert.deepEqual([tickets(1), tickets(4), tickets(5)], [0, 0, 0], 'everyone starts at 0, the first 300 accounts too (22.037)');
    // The seller's own product, linked to WooCommerce by its SKU.
    db.prepare("INSERT INTO MainHubUpgradeV001ForProducts(name,store_type,user_id,price,sku_id) VALUES ('Seller tee','user',4,20,'SELLER-TEE')").run();

    // ---- the pretend WordPress (inc/uminion-store-bridge.php) ----
    const orders = new Map();
    const notes = [];
    const refundCalls = [];
    let refundFails = false;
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
      if (route === 'order') {
        const found = orders.get(Number(body.id)) || null;
        // 21.026: the ship-to address comes from the WooCommerce checkout, only when asked for.
        return reply(200, { order: found && body.ship_to ? { ...found, ship_to: { lines: ['Buyer Person', '1 Main St', 'Springfield, MA 01101', 'US'], phone: '555-0100' } } : found });
      }
      if (route === 'refund-line') {
        refundCalls.push(body);
        if (refundFails) return reply(502, { ok: false, error: 'Stripe said no' });
        return reply(200, { ok: true, refund_id: 900 + refundCalls.length });
      }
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
    const png = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#336699' } }).png().toBuffer();
    const shipWithPhoto = (id, user, fields = {}) => {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.append(key, value);
      form.append('photo', new Blob([png], { type: 'image/png' }), 'shipped.png');
      return fetch(`${base}/api/store/my-sales/${id}/shipped`, { method: 'POST', headers: { Cookie: `token=${tokenFor(user)}`, Origin: base }, body: form });
    };
    const addPhoto = (id, user, name = 'more.png') => {
      const form = new FormData();
      form.append('photo', new Blob([png], { type: 'image/png' }), name);
      return fetch(`${base}/api/store/my-sales/${id}/photos`, { method: 'POST', headers: { Cookie: `token=${tokenFor(user)}`, Origin: base }, body: form });
    };
    const mail = (owner, subjectLike) => db.prepare('SELECT subject, body FROM UmiMail WHERE owner_id = ? AND subject LIKE ? ORDER BY id DESC').get(owner, subjectLike);
    const ledger = prefix => db.prepare('SELECT coalesce(sum(delta_cents),0) AS n FROM WalletLedger WHERE ref LIKE ?').get(`${prefix}:%`).n;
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
    // ~~[4, gross, Math.floor(gross * 0.97), gross - Math.floor(gross * 0.97), 'awaiting_shipment'] (97% of item + tax + shipping share)~~
    // 22.047 round 4 (Salem: "Seller covers all costs", "The 3% to union goes last"): tax and the card fee come off first, then 97% / 3%.
    const fee = escrow[0].card_fee_cents;
    assert.deepEqual([escrow[0].tax_cents, escrow[0].card_fee_source], [140, 'estimate'], 'the line\'s tax is kept apart; no Stripe fee on the order yet, so an estimate');
    assert.ok(fee > 0 && fee < 200, `the line's share of the card fee (got ${fee})`);
    const sellerShare = Math.floor((gross - 140 - fee) * 0.97);
    assert.deepEqual([escrow[0].seller_user_id, escrow[0].gross_cents, escrow[0].seller_cents, escrow[0].union_cents, escrow[0].state],
      [4, gross, sellerShare, gross - 140 - fee - sellerShare, 'awaiting_shipment'], '97% seller / 3% Union of what is left after tax and card fee');
    assert.equal(tickets(5), 200, '2 packs × 100 PixelTickets, credited once');
    assert.equal(db.prepare("SELECT count(*) AS n FROM PixelTicketLedger WHERE ref LIKE 'wc:101:%'").get().n, 1);
    assert.equal(notes.filter(n => n.id === 101 && n.delivered).length, 1, '"delivered" written back to WooCommerce once');
    const purchase = db.prepare("SELECT * FROM StoreActionLog WHERE action_key = 'order:101:paid'").get();
    assert.equal(purchase.category, 'purchase');
    const years = (Date.parse(purchase.retain_until) - Date.now()) / (365.25 * 86400_000);
    assert.ok(years > 26.9 && years < 27.1, `purchases are kept 27 years (got ${years.toFixed(2)})`);
    assert.equal(db.prepare("SELECT delivered_at IS NOT NULL AS d FROM StoreOrders WHERE wc_order_id = 101").get().d, 1);
    // 21.026: user 1 is told once that UnionWallet holds the money, and the ledger shows it held.
    assert.equal(db.prepare("SELECT count(*) AS n FROM StoreActionLog WHERE action_key = 'order:101:money-held-notice'").get().n, 1, 'one money-held umiMail to user 1');
    assert.equal(ledger(`escrow:${escrow[0].id}:held`), gross, 'UnionWallet holds the whole sale');
    assert.equal(ledger(`escrow:${escrow[0].id}:seller`), 0, 'nothing is the seller\'s yet');
    // 21.029 (Salem B): priority umiMails on a sale: the seller (what, ship within 7 days) and the buyer (receipt).
    const soldMail = mail(4, 'You made a sale%');
    assert.ok(soldMail && soldMail.body.includes('within 7 days') && soldMail.body.includes('Seller tee') && soldMail.body.includes('The unionHouse'), 'the seller is told what sold and to ship within 7 days');
    const receiptMail = mail(5, 'Receipt: order #101%');
    assert.ok(receiptMail && receiptMail.body.includes('Your payment went through') && receiptMail.body.includes('Total paid') && receiptMail.body.includes('Seller tee'), 'the buyer gets a receipt');
    assert.equal(db.prepare("SELECT count(*) AS n FROM UmiMailQueue WHERE subject LIKE 'Receipt: order #101%' AND immediate = 1").get().n, 1, 'sent as a priority umiMail');

    // ---- 3. The seller and user 1 ----
    const sales = await (await call('/api/store/my-sales', { user: 4 })).json();
    assert.ok(JSON.stringify(sales).includes('Seller tee'), 'the seller sees the sale');
    assert.equal(sales.summary.waiting_cents, sellerShare, 'Sales Section: money waiting for this sale'); // ~~Math.floor(gross * 0.97)~~ (22.047 round 4)
    const escrowId = escrow[0].id;
    // Ship-to comes from the WooCommerce checkout, for the seller (and user 1) only.
    const shipTo = await call(`/api/store/my-sales/${escrowId}/ship-to`, { user: 4 });
    assert.equal(shipTo.status, 200);
    assert.ok((await shipTo.json()).ship_to.lines.includes('1 Main St'), 'the seller sees where to ship');
    assert.equal((await call(`/api/store/my-sales/${escrowId}/ship-to`, { user: 5 })).status, 404, 'nobody else sees the address');
    assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE sql LIKE '%ship_to%' OR sql LIKE '%address_1%'").get().n, 0, 'the address is never stored');
    assert.equal((await call(`/api/store/my-sales/${escrowId}/shipped`, { user: 5, method: 'POST', body: { carrier: 'USPS', tracking: '9400' } })).status, 404, 'only the seller can send proof');
    assert.equal((await call(`/api/store/my-sales/${escrowId}/shipped`, { user: 4, method: 'POST', body: { carrier: 'USPS', tracking: '9400' },
      headers: { Origin: 'https://evil.example' } })).status, 403, 'CSRF: a signed-in change from another website is refused');
    assert.equal((await call(`/api/store/my-sales/${escrowId}/shipped`, { user: 4, method: 'POST', body: { carrier: 'USPS', tracking: '9400 1111' },
      headers: { Origin: base } })).status, 400, 'a photo of the shipped item is required');
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/approve`, { user: 1, method: 'POST', body: { seller_cents: escrow[0].seller_cents } })).status, 409, 'no release before the seller ships');
    assert.equal((await addPhoto(escrowId, 4, 'shipped.gif')).status, 400, 'shipping photos are JPG or PNG only');
    assert.equal((await addPhoto(escrowId, 5)).status, 404, 'only the seller adds photos');
    assert.equal((await shipWithPhoto(escrowId, 4, { carrier: 'USPS', tracking: '9400 1111' })).status, 200);
    for (let i = 0; i < 4; i += 1) assert.equal((await addPhoto(escrowId, 4)).status, 200, `photo ${i + 2}`);
    assert.equal((await addPhoto(escrowId, 4)).status, 400, 'up to 5 photos per sale');
    const photoIds = db.prepare('SELECT id FROM SellerEscrowPhotos WHERE escrow_id = ? ORDER BY id').all(escrowId).map(r => r.id);
    assert.equal(photoIds.length, 5);
    assert.equal((await call(`/api/store/my-sales/${escrowId}/photos/${photoIds[4]}`, { user: 4, method: 'DELETE', headers: { Origin: base } })).status, 200, 'the seller can remove one');
    assert.equal((await call(`/api/store/proof/${escrowId}/${photoIds[1]}`, { user: 1 })).status, 200, 'The unionHouse sees each photo');
    assert.equal((await call(`/api/store/proof/${escrowId}/${photoIds[1]}`, { user: 5 })).status, 404);
    const mySales = await (await call('/api/store/my-sales', { user: 4 })).json();
    assert.equal(mySales.sales.find(x => x.id === escrowId).photos.length, 4);
    assert.ok(mySales.sales.find(x => x.id === escrowId).ship_by, 'the Sales Section shows a ship-by date');
    assert.ok(db.prepare('SELECT proof_image_url FROM SellerEscrow WHERE id = ?').get(escrowId).proof_image_url, 'the photo is kept');
    assert.equal((await call(`/api/store/proof/${escrowId}`, { user: 1 })).status, 200, 'user 1 sees the photo');
    assert.equal((await call(`/api/store/proof/${escrowId}`, { user: 5 })).status, 404, 'the buyer does not');
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/payout`, { user: 1, method: 'POST', body: { reference: 'x' } })).status, 409, 'no payout before approval');
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/approve`, { user: 4, method: 'POST', body: { seller_cents: escrow[0].seller_cents } })).status, 403, 'only user id 1 approves');
    db.prepare('INSERT OR IGNORE INTO users(id,username,password) VALUES (6,?,?)').run('uhightop', 'x');
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/approve`, { user: 6, method: 'POST', body: { seller_cents: escrow[0].seller_cents } })).status, 403, 'not even another admin');
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/approve`, { user: 1, method: 'POST' })).status, 409, 'user 1 must confirm the exact amount');
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/approve`, { user: 1, method: 'POST', body: { seller_cents: gross } })).status, 409, 'a seller never gets more than their 97%');
    assert.equal(db.prepare('SELECT state FROM SellerEscrow WHERE id = ?').get(escrowId).state, 'shipped_proof_submitted', 'nothing was released by a wrong amount');
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/approve`, { user: 1, method: 'POST', body: { seller_cents: escrow[0].seller_cents } })).status, 200);
    const approvedMail = mail(4, 'Approved:%');
    assert.ok(approvedMail && approvedMail.body.includes(`${(escrow[0].seller_cents / 100).toFixed(2)}`) && approvedMail.body.includes('The unionHouse'), 'the seller is told how much moved to their seller account');
    // 22.048 (Salem): the umiMails say unionDollars and show the costs, and a copy of each is kept with the numbers it was built from.
    assert.ok(approvedMail.body.includes('unionDollars') && approvedMail.body.includes('card fee'), 'the approval says unionDollars and shows the fee');
    const copies = db.prepare('SELECT kind, user_id, subject, body, amounts_json FROM StoreMailRecords WHERE escrow_id = ? ORDER BY id').all(escrowId);
    for (const kind of ['sale', 'shipped', 'approved']) assert.ok(copies.some(c => c.kind === kind), `a copy of the "${kind}" umiMail is kept`);
    const approvedCopy = copies.find(c => c.kind === 'approved');
    assert.equal(approvedCopy.body, approvedMail.body, 'the copy is word for word what the seller got');
    assert.deepEqual([JSON.parse(approvedCopy.amounts_json).seller_cents, JSON.parse(approvedCopy.amounts_json).tax_cents, JSON.parse(approvedCopy.amounts_json).card_fee_cents], [escrow[0].seller_cents, 140, fee]);
    const receiptCopy = db.prepare("SELECT body, amounts_json FROM StoreMailRecords WHERE kind = 'receipt' AND wc_order_id = 101").get();
    assert.ok(receiptCopy && receiptCopy.body === receiptMail.body, 'the buyer\'s receipt is kept word for word');
    const receiptNumbers = JSON.parse(receiptCopy.amounts_json);
    assert.ok(receiptCopy.body.includes(`Tax: ${(receiptNumbers.tax_cents / 100).toFixed(2)} USD`), 'with the tax it was built from (the order\'s tax as WooCommerce gave it)');
    assert.equal(receiptNumbers.lines.find(l => l.name === 'Seller tee').tax_cents, 140, 'and each line\'s own tax');
    const listed = await (await call('/api/store/admin/mail-records?order=101', { user: 1 })).json();
    assert.ok(listed.records.some(x => x.kind === 'receipt'), 'user id 1 can read the copies');
    assert.equal((await call('/api/store/admin/mail-records?order=101', { user: 5 })).status, 403, 'nobody else');
    assert.deepEqual([ledger(`escrow:${escrowId}:held`), ledger(`escrow:${escrowId}:seller`), ledger(`escrow:${escrowId}:union`)],
      [0, escrow[0].seller_cents, escrow[0].union_cents], 'release: 97% to the seller account, 3% to UnionWallet');
    const wallet = await (await call('/api/store/admin/wallet', { user: 1 })).json();
    assert.equal(wallet.owed_by_seller.find(r => r.user_id === 4)?.cents, escrow[0].seller_cents, 'UnionWallet shows what it owes the seller');
    assert.equal((await call('/api/store/admin/wallet', { user: 5 })).status, 403);
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/payout`, { user: 1, method: 'POST', body: { outcome: 'failed', reason: 'bank said no' } })).status, 200);
    assert.equal(db.prepare('SELECT state FROM SellerEscrow WHERE id = ?').get(escrowId).state, 'payout_failed', 'a failed payout is recorded, never retried by the server');
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/payout`, { user: 1, method: 'POST', body: { reference: 'TRF-1' } })).status, 200);
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/payout`, { user: 1, method: 'POST', body: { reference: 'TRF-2' } })).status, 409, 'never paid twice');
    const paid = db.prepare('SELECT state, payout_reference FROM SellerEscrow WHERE id = ?').get(escrowId);
    assert.deepEqual([paid.state, paid.payout_reference], ['payout_sent', 'TRF-1']);
    assert.equal(ledger(`escrow:${escrowId}:seller`), 0, 'once sent, UnionWallet owes the seller nothing for this sale');
    assert.equal((await call(`/api/store/admin/escrow/${escrowId}/deny`, { user: 1, method: 'POST', body: { reason: 'late' } })).status, 409, 'a paid-out sale cannot be denied');

    // ---- 4. Refund of the PixelTickets line: taken back once; refund of the tee after payout: user 1 is told, nothing undone ----
    const refunded = orders.get(101);
    refunded.status = 'refunded';
    refunded.total_refunded = '41.40';
    refunded.lines.forEach(l => { l.refunded_total = `-${l.total}`; });
    await nudge(101);
    await sleep(3500);
    await nudge(101);
    await sleep(3500);
    assert.equal(tickets(5), 0, 'the 200 bought tickets are taken back, once');
    assert.equal(db.prepare('SELECT state FROM SellerEscrow WHERE id = ?').get(escrowId).state, 'payout_sent', 'money already sent is not silently changed');

    // ---- 5. A failed payment: the buyer is told once, nothing is held or credited ----
    await nudge(102);
    await sleep(3500);
    assert.equal(db.prepare("SELECT count(*) AS n FROM StoreActionLog WHERE action_key = 'order:102:payment-failed-notice'").get().n, 1);
    assert.ok(mail(5, 'Your payment did not go through%')?.body.includes('try again'), 'the buyer is asked to try again');
    assert.equal(db.prepare('SELECT count(*) AS n FROM SellerEscrow WHERE wc_order_id = 102').get().n, 0);

    // ---- 5b. A whole-order refund that names no lines (how a Stripe dashboard refund arrives): still undoes the hold and tickets.
    // Found in the real WordPress + WooCommerce check: these refunds used to be skipped. ----
    orders.set(103, order(103, 'processing', [line(4, 'SELLER-TEE', 'Seller tee', 1, '20.00', '0'), line(5, 'PIXELTICKETS-100', '100 PixelTickets', 1, '10.00', '0')]));
    await nudge(103);
    await sleep(3500);
    assert.equal(tickets(5), 100, 'order 103 adds 100 tickets');
    assert.equal(db.prepare('SELECT state FROM SellerEscrow WHERE wc_order_id = 103').get().state, 'awaiting_shipment');
    Object.assign(orders.get(103), { status: 'refunded', total_refunded: '35.00' }); // the lines keep refunded_total '0'
    await nudge(103);
    await sleep(3500);
    await nudge(103);
    await sleep(3500);
    assert.equal(db.prepare('SELECT state FROM SellerEscrow WHERE wc_order_id = 103').get().state, 'refunded', 'a refund with no lines still clears the hold');
    assert.equal(tickets(5), 0, 'and takes the tickets back, once');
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

    // ---- 5c. Deny (21.026, Salem H): user 1 refuses a sale; the buyer gets it all back; a failed refund can be tried again by hand ----
    orders.set(105, order(105, 'processing', [line(7, 'SELLER-TEE', 'Seller tee', 1, '20.00', '0')]));
    await nudge(105);
    await sleep(3500);
    const denied = db.prepare('SELECT * FROM SellerEscrow WHERE wc_order_id = 105').get();
    assert.equal(denied.state, 'awaiting_shipment');
    assert.equal((await call(`/api/store/admin/escrow/${denied.id}/deny`, { user: 4, method: 'POST', body: { reason: 'x' } })).status, 403, 'only user 1 denies');
    refundFails = true;
    assert.equal((await call(`/api/store/admin/escrow/${denied.id}/deny`, { user: 1, method: 'POST', body: { reason: 'photo was not the item' } })).status, 502);
    let after = db.prepare('SELECT state, refund_state FROM SellerEscrow WHERE id = ?').get(denied.id);
    assert.deepEqual([after.state, after.refund_state], ['denied', 'failed'], 'a failed refund is recorded, never retried by the server');
    assert.equal(ledger(`escrow:${denied.id}:held`), denied.gross_cents, 'the money stays held until the refund goes through');
    refundFails = false;
    assert.equal((await call(`/api/store/admin/escrow/${denied.id}/deny`, { user: 1, method: 'POST', body: {} })).status, 200, 'Refund again');
    after = db.prepare('SELECT state, refund_state, wc_refund_id FROM SellerEscrow WHERE id = ?').get(denied.id);
    assert.deepEqual([after.state, after.refund_state], ['denied', 'done']);
    assert.ok(after.wc_refund_id);
    assert.deepEqual(refundCalls.at(-1), { order_id: 105, item_id: 7, amount_cents: denied.gross_cents, reason: 'Sale not approved: photo was not the item' }, 'the whole sale is refunded');
    assert.equal(ledger(`escrow:${denied.id}:held`) + ledger(`escrow:${denied.id}:seller`) + ledger(`escrow:${denied.id}:union`), 0, 'nothing is held or owed after the refund');
    assert.equal((await call(`/api/store/admin/escrow/${denied.id}/deny`, { user: 1, method: 'POST', body: {} })).status, 409, 'never refunded twice');
    assert.equal(db.prepare("SELECT count(*) AS n FROM StoreActionLog WHERE kind = 'escrow-deny'").get().n, 2, 'both tries are logged');

    // ---- 5d. Store sales page in Traffic (21.028): user 1 only ----
    assert.equal((await call('/api/monitor/sales', { user: 5 })).status, 403);
    const stats = await (await call('/api/monitor/sales', { user: 1 })).json();
    assert.ok(stats.sellers.some(r => r.username === 'useller' || r.seller === 'useller'), 'sales by seller');
    assert.ok(stats.recent.some(r => r.buyer === 'ubuyer'), 'who bought what');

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
