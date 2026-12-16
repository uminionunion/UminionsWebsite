// README 21.031 (V3.06, Salem A): the big "does everything still work" test, end to end, against a real uhub-api and a pretend
// WordPress/WooCommerce (like v306-store-flow.test.mjs). It walks the whole round 4 at once and checks the logs say what happened:
//   1. the error-trace cleaner (no secrets, emails, phones, card numbers or addresses kept) and the "where in our code" reader
//   2. the site starts and its main doors answer (no 500s), and the new Traffic pages are for user id 1 only
//   3. a paid sale: priority umiMails to the seller (ship within 7 days) and the buyer (receipt), UnionWallet holds it, buyer named
//   4. shipping photos: JPG/PNG only, up to 5, 15 MB each (a bigger one is refused with the limit in the message)
//   5. the money trail and the no-overspend guards (Salem B): release, refund and payout are blocked and logged when UnionWallet
//      doesn't hold the money; when it does, every cent is followed buyer -> UnionWallet -> seller (or back to the buyer)
//   6. error tracing (Salem A): a real server error, a browser error and a crash-free 404 land (or not) on Traffic -> Error traces,
//      with the file and line in our code, the request id, the member, and nothing private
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
const SECRET = 'v306-everything-fixture-secret-that-is-long-enough';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

test('error traces: secrets and personal data are taken out, and the place in our code is found', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-v306-trace-unit-'));
  const before = { logs: process.env.LOGS_DIRECTORY, data: process.env.DATA_DIRECTORY };
  process.env.LOGS_DIRECTORY = directory;
  process.env.DATA_DIRECTORY = directory; // so the logs database never touches the repo's own data folder
  try {
    const { redact, whereOf } = await import(pathToFileURL(path.join(root, 'dist', 'server', 'error-trace.js')).href);
    const jwtText = jwt.sign({ userId: 4 }, 'x'.repeat(40));
    const dirty = [
      `token=${jwtText}`, `the log-in was ${jwtText}`, 'Authorization: Bearer abc.def-123', 'password=hunter2', '{"password":"hunter2"}', 'mail me at member@example.com',
      'call (413) 555-0199 or +1 413 555 0199', 'card 4242 4242 4242 4242', 'from 203.0.113.7', 'key sk_live_51Habcdefghijklmnop', 'cookie: token=abc',
    ].join(' | ');
    const clean = redact(dirty);
    for (const secret of [jwtText, 'abc.def-123', 'hunter2', 'member@example.com', '555-0199', '555 0199', '4242 4242', '203.0.113.7', 'sk_live_51H', 'token=abc']) {
      assert.ok(!clean.includes(secret), `"${secret}" was taken out (got: ${clean})`);
    }
    for (const mark of ['[token]', '[hidden]', '[email]', '[phone]', '[number]', '[ip]', '[key]']) assert.ok(clean.includes(mark), `${mark} marks what was taken out`);
    // File and line numbers, dates and times stay readable.
    const kept = redact('at handler (/app/server/store/routes.ts:412:19) on 2026-12-15 10:30, order #101, 15 MB');
    assert.ok(kept.includes('server/store/routes.ts:412:19') && kept.includes('2026-12-15') && kept.includes('#101'), kept);
    const stack = 'TypeError: x is undefined\n    at Layer.handle (/app/node_modules/express/lib/router/layer.js:1:2)\n    at photosFor (/app/server/store/routes.ts:150:7)\n    at async /app/dist/server/index.js:9:9';
    assert.deepEqual(whereOf(stack), { file: 'server/store/routes.ts', line: 150, fn: 'photosFor' }, 'the first line in OUR code, not a library');
    assert.deepEqual(whereOf('Error\n    at x (/app/dist/server/umimail.js:20:3)'), { file: 'server/umimail.ts', line: 20, fn: 'x' }, 'built files are named by their source file');
  } finally {
    for (const [name, value] of [['LOGS_DIRECTORY', before.logs], ['DATA_DIRECTORY', before.data]]) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test('V3.06 everything: sale umiMails, photos, the money trail with no-overspend guards, and error tracing to Traffic', { timeout: 180000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-v306-everything-'));
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  let child;
  let wordpress;
  let errors = '';
  try {
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [4, 'useller'], [5, 'ubuyer']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();

    const apiPort = await freePort();
    const wpPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: `http://127.0.0.1:${wpPort}`, UMIMAIL_QUIET_REQUESTS: '100000' };
    delete env.STORE_PROOF_MAX_MB;
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    db.prepare('UPDATE users SET is_high_high_high_admin = 1 WHERE id = 1').run();
    db.prepare("INSERT INTO MainHubUpgradeV001ForProducts(name,store_type,user_id,price,sku_id) VALUES ('Seller mug','user',4,20,'SELLER-MUG')").run();

    // ---- the pretend WordPress (inc/uminion-store-bridge.php) ----
    const orders = new Map();
    const refundCalls = [];
    const line = (item_id, sku, name, quantity, total, total_tax) => ({ item_id, product_id: item_id + 500, variation_id: 0, sku, name, quantity,
      total, total_tax, refunded_total: '0', refunded_qty: 0, uhub_product_id: null, seller_user_id: null, pixeltickets: 0 });
    const order = (id, status, lines) => ({ id, status, is_paid: ['processing', 'completed'].includes(status), currency: 'USD',
      total: '0', total_tax: '0', shipping_total: '0', shipping_tax: '0', total_refunded: '0', payment_method: 'stripe',
      date_created: '2026-12-15T12:00:00', date_paid: null, uhub_user_id: 5, delivered: false, lines });
    orders.set(201, order(201, 'processing', [line(1, 'SELLER-MUG', 'Seller mug', 1, '20.00', '1.00')]));
    orders.set(202, order(202, 'processing', [line(2, 'SELLER-MUG', 'Seller mug', 1, '20.00', '0')]));
    wordpress = http.createServer(async (req, res) => {
      const route = new URL(req.url, 'http://x').searchParams.get('rest_route')?.replace('/uminion/v1/store/', '') || '';
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = raw ? JSON.parse(raw) : {};
      const [id, code] = String(req.headers['x-uminion-store-code'] || '').split('.');
      const check = await fetch(`http://127.0.0.1:${apiPort}/api/store/internal/verify?id=${id}&code=${code}&route=${encodeURIComponent(route)}`);
      const reply = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
      if (check.status !== 200) return reply(403, { ok: false, error: 'not verified' });
      if (route === 'order') return reply(200, { order: orders.get(Number(body.id)) || null });
      if (route === 'refund-line') { refundCalls.push(body); return reply(200, { ok: true, refund_id: 700 + refundCalls.length }); }
      if (route === 'order-note' || route === 'orders-changed') return reply(200, { ok: true, ids: [] });
      return reply(404, { ok: false, error: `no route ${route}` });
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
    const call = (pathname, { user, method = 'GET', body, headers = {} } = {}) => fetch(base + pathname, {
      method, headers: { ...(user ? { Cookie: `token=${tokenFor(user)}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const png = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#993366' } }).png().toBuffer();
    const upload = (url, user, buffer, name, fields = {}) => {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.append(key, value);
      form.append('photo', new Blob([buffer], { type: 'image/png' }), name);
      return fetch(base + url, { method: 'POST', headers: { Cookie: `token=${tokenFor(user)}`, Origin: base }, body: form });
    };
    const mail = (owner, subjectLike) => db.prepare('SELECT subject, body FROM UmiMail WHERE owner_id = ? AND subject LIKE ? ORDER BY id DESC').get(owner, subjectLike);
    const ledger = prefix => db.prepare('SELECT coalesce(sum(delta_cents),0) AS n FROM WalletLedger WHERE ref LIKE ?').get(`${prefix}:%`).n;
    const account = name => db.prepare('SELECT coalesce(sum(delta_cents),0) AS n FROM WalletLedger WHERE account = ?').get(name).n;
    const nudge = id => call('/api/store/internal/event', { method: 'POST', body: { type: 'order.paid', id } });
    const wallet = async () => (await call('/api/store/admin/wallet', { user: 1 })).json();
    const traces = async (query = '') => (await call(`/api/monitor/traces?days=1${query}`, { user: 1 })).json();

    // ---- 2. The site's main doors answer, and the new pages are for user id 1 only ----
    for (const [url, user] of [['/api/site-settings'], ['/api/auth/me', 5], ['/api/store/my-orders', 5], ['/api/store/my-sales', 4], ['/api/umimail/unread', 5],
      ['/api/store/admin/wallet', 1], ['/api/store/admin/escrow', 1], ['/api/monitor/sales', 1], ['/api/monitor/errors', 1], ['/api/monitor/traces', 1]]) {
      const answer = await call(url, { user });
      assert.ok(answer.status < 500, `${url} answers without a server error (got ${answer.status})`);
      assert.ok(/^[0-9a-f]{12}$/.test(answer.headers.get('x-request-id') || ''), `${url} carries a request id`);
    }
    assert.equal((await call('/api/monitor/traces')).status, 401, 'error traces: not for guests');
    assert.equal((await call('/api/monitor/traces', { user: 5 })).status, 403, 'error traces: not for members');
    assert.equal((await call('/api/monitor/traces/1', { user: 4 })).status, 403, 'trace detail: not for members');
    assert.equal((await traces()).recent.length, 0, 'no errors traced while everything works');

    // ---- 3. A paid sale: priority umiMails, UnionWallet holds it, the buyer is named in the trail ----
    await nudge(201);
    await nudge(202);
    await sleep(4000);
    const [sale, second] = db.prepare('SELECT * FROM SellerEscrow ORDER BY wc_order_id').all();
    assert.ok(sale && second, 'one held sale per order');
    assert.equal(sale.gross_cents, 2100);
    assert.ok(mail(4, 'You made a sale%')?.body.includes('within 7 days'), 'the seller is told to ship within 7 days');
    assert.ok(mail(5, 'Receipt: order #201%')?.body.includes('Your payment went through'), 'the buyer gets a receipt');
    assert.ok(db.prepare("SELECT count(*) AS n FROM UmiMailQueue WHERE immediate = 1 AND subject LIKE 'You made a sale%'").get().n >= 1, 'sale umiMails are priority');
    const heldRow = db.prepare("SELECT * FROM WalletLedger WHERE ref LIKE ? ORDER BY id").get(`escrow:${sale.id}:held:%`);
    assert.equal(heldRow.user_id, 5, 'the held money names the buyer it came from');
    assert.ok(heldRow.reason.includes('paid by buyer u5 into UnionWallet'), heldRow.reason);
    assert.equal(account('union_held'), 2100 + 2000, 'UnionWallet holds both sales');
    let w = await wallet();
    assert.equal(w.money_check.ok, true, 'money check: every sale adds up');
    assert.equal(w.money_check.sales_checked, 2);

    // ---- 4. Shipping photos: JPG/PNG, up to 5, 15 MB each ----
    const big = Buffer.concat([png, Buffer.alloc(16 * 1024 * 1024, 7)]);
    const tooBig = await upload(`/api/store/my-sales/${sale.id}/photos`, 4, big, 'huge.png');
    assert.equal(tooBig.status, 400, 'a photo over 15 MB is refused');
    assert.ok((await tooBig.json()).error.includes('15 MB'), 'and the message says the limit');
    assert.equal((await upload(`/api/store/my-sales/${sale.id}/shipped`, 4, png, 'box.png', { carrier: 'USPS', tracking: '9400 2222' })).status, 200);
    for (let i = 0; i < 4; i += 1) assert.equal((await upload(`/api/store/my-sales/${sale.id}/photos`, 4, png, `p${i}.png`)).status, 200);
    assert.equal((await upload(`/api/store/my-sales/${sale.id}/photos`, 4, png, 'six.png')).status, 400, 'no more than 5 photos');
    assert.equal((await upload(`/api/store/my-sales/${second.id}/shipped`, 4, png, 'box.png', { carrier: 'UPS', tracking: '1Z' })).status, 200);

    // ---- 5. The no-overspend guards (Salem B) ----
    // 5a. The money left elsewhere (refunded in WooCommerce, not synced yet): no release and no second refund.
    db.prepare('UPDATE StoreOrderLines SET refunded_cents = 2100 WHERE wc_order_id = 201').run();
    let blocked = await call(`/api/store/admin/escrow/${sale.id}/approve`, { user: 1, method: 'POST', body: { seller_cents: sale.seller_cents } });
    assert.equal(blocked.status, 409, 'release blocked: the store no longer shows the sale as paid');
    assert.equal((await blocked.json()).blocked, 'not-paid');
    blocked = await call(`/api/store/admin/escrow/${sale.id}/deny`, { user: 1, method: 'POST', body: { reason: 'test' } });
    assert.equal(blocked.status, 409, 'refund blocked too: the money is not in UnionWallet to give back');
    assert.equal(refundCalls.length, 0, 'WooCommerce was never asked to refund');
    assert.equal(db.prepare('SELECT state FROM SellerEscrow WHERE id = ?').get(sale.id).state, 'shipped_proof_submitted', 'nothing changed');
    assert.equal(ledger(`escrow:${sale.id}:seller`), 0, 'nothing went to the seller');
    db.prepare('UPDATE StoreOrderLines SET refunded_cents = 0 WHERE wc_order_id = 201').run();
    // 5b. UnionWallet's own record is short for this sale (a code mistake): blocked again.
    db.prepare(`INSERT INTO WalletLedger (account, user_id, delta_cents, currency, reason, ref, wc_order_id, escrow_id, retain_until)
      VALUES ('union_held', NULL, -500, 'USD', 'test: short', ?, 201, ?, '2099-01-01')`).run(`escrow:${sale.id}:held:99`, sale.id);
    blocked = await call(`/api/store/admin/escrow/${sale.id}/approve`, { user: 1, method: 'POST', body: { seller_cents: sale.seller_cents } });
    assert.equal(blocked.status, 409);
    assert.equal((await blocked.json()).blocked, 'not-held', 'release blocked: UnionWallet holds less than the sale');
    w = await wallet();
    assert.equal(w.money_check.ok, false, 'the money check shows the sale that does not add up');
    assert.deepEqual(w.money_check.sales_off.map(o => o.escrow_id), [sale.id]);
    const tries = db.prepare("SELECT * FROM StoreActionLog WHERE kind = 'money-blocked' ORDER BY id").all();
    assert.equal(tries.length, 3, 'every blocked try is logged');
    assert.ok(tries.every(t => t.state === 'failed' && t.category === 'purchase'), 'as problems, kept 27 years');
    assert.ok(mail(1, 'Blocked: release for sale%'), 'user 1 is told by priority umiMail');
    assert.equal(db.prepare("SELECT count(*) AS n FROM UmiMail WHERE owner_id = 1 AND subject LIKE 'Blocked:%'").get().n, 3, 'once per problem, not once per press');
    db.prepare("DELETE FROM WalletLedger WHERE reason = 'test: short'").run();
    // 5c. Now UnionWallet holds it: released, 97% to the seller, 3% to the Union.
    assert.equal((await call(`/api/store/admin/escrow/${sale.id}/approve`, { user: 1, method: 'POST', body: { seller_cents: sale.seller_cents } })).status, 200);
    assert.equal(ledger(`escrow:${sale.id}:held`), 0);
    assert.equal(ledger(`escrow:${sale.id}:seller`), sale.seller_cents);
    assert.equal(ledger(`escrow:${sale.id}:union`), sale.union_cents);
    // 5d. Payout guard: UnionWallet's record must owe this seller this sale's share.
    db.prepare(`INSERT INTO WalletLedger (account, user_id, delta_cents, currency, reason, ref, wc_order_id, escrow_id, retain_until)
      VALUES ('seller', 4, ?, 'USD', 'test: owed nothing', ?, 201, ?, '2099-01-01')`).run(-sale.seller_cents, `escrow:${sale.id}:seller:99`, sale.id);
    blocked = await call(`/api/store/admin/escrow/${sale.id}/payout`, { user: 1, method: 'POST', body: { reference: 'TRF-9' } });
    assert.equal(blocked.status, 409);
    assert.equal((await blocked.json()).blocked, 'not-owed', 'a payout the Union does not owe is never recorded');
    db.prepare("DELETE FROM WalletLedger WHERE reason = 'test: owed nothing'").run();
    assert.equal((await call(`/api/store/admin/escrow/${sale.id}/payout`, { user: 1, method: 'POST', body: { reference: 'TRF-9' } })).status, 200);
    assert.equal(ledger(`escrow:${sale.id}:paid`), sale.seller_cents, 'sent to the seller: followed in paid_to_seller');
    assert.equal(ledger(`escrow:${sale.id}:seller`), 0, 'nothing owed any more');
    const paidRow = db.prepare("SELECT * FROM WalletLedger WHERE ref LIKE ?").get(`escrow:${sale.id}:paid:%`);
    assert.equal(paidRow.user_id, 4);
    assert.ok(paidRow.reason.includes('from UnionWallet to seller u4') && paidRow.reason.includes('TRF-9'), paidRow.reason);
    // 5e. The second sale is denied: the whole amount goes back to the buyer, and the trail says so.
    assert.equal((await call(`/api/store/admin/escrow/${second.id}/deny`, { user: 1, method: 'POST', body: { reason: 'photo was not the item' } })).status, 200);
    assert.equal(refundCalls.length, 1);
    assert.equal(ledger(`escrow:${second.id}:refunded`), second.gross_cents, 'given back to the buyer: followed in refunded_to_buyer');
    assert.equal(db.prepare("SELECT user_id FROM WalletLedger WHERE ref LIKE ?").get(`escrow:${second.id}:refunded:%`).user_id, 5);
    // Every cent: each sale's rows add up to its amount, and no account is below zero.
    for (const e of [sale, second]) assert.equal(db.prepare('SELECT sum(delta_cents) AS n FROM WalletLedger WHERE escrow_id = ?').get(e.id).n, e.gross_cents, `sale #${e.id} adds up`);
    w = await wallet();
    assert.equal(w.money_check.ok, true, 'money check passes again');
    assert.equal(w.paid_to_sellers_cents, sale.seller_cents);
    assert.equal(w.refunded_to_buyers_cents, second.gross_cents);
    assert.equal(w.held_cents, 0, 'nothing left held');
    assert.equal(w.union_cents, sale.union_cents, 'UnionWallet kept the 3%');
    assert.equal((await call(`/api/store/admin/escrow/${second.id}/deny`, { user: 1, method: 'POST', body: {} })).status, 409, 'never refunded twice');

    // ---- 6. Error tracing (Salem A) ----
    // 6a. A 404 is not an error: nothing traced.
    assert.equal((await call('/api/store/my-sales/999999/ship-to', { user: 4 })).status, 404);
    assert.equal((await traces()).recent.length, 0, 'answers like 404 are not traced');
    // 6b. A real server error inside a request: the photos table is gone, so the Sales Section fails.
    db.exec('ALTER TABLE SellerEscrowPhotos RENAME TO SellerEscrowPhotosAway');
    const broken = await call('/api/store/my-sales?email=member@example.com&note=call%20413-555-0199', { user: 4 });
    assert.equal(broken.status, 500, 'the server error happens');
    const requestId = broken.headers.get('x-request-id');
    assert.ok(/^[0-9a-f]{12}$/.test(requestId || ''));
    db.exec('ALTER TABLE SellerEscrowPhotosAway RENAME TO SellerEscrowPhotos');
    assert.equal((await call('/api/store/my-sales', { user: 4 })).status, 200, 'and it works again once fixed');
    let list = await traces();
    const apiTrace = list.recent.find(r => r.request_id === requestId);
    assert.ok(apiTrace, `the error is on Traffic → Error traces (got ${JSON.stringify(list.recent)})`);
    assert.equal(apiTrace.source, 'api');
    assert.equal(apiTrace.status, 500);
    assert.equal(apiTrace.route, 'GET /api/store/my-sales');
    assert.equal(apiTrace.user_id, 4, 'which member it happened to');
    assert.equal(apiTrace.where_file, 'server/store/routes.ts', 'which file in our code');
    assert.ok(apiTrace.where_line > 0, 'and which line');
    assert.ok(list.groups.some(g => g.where_file === 'server/store/routes.ts' && g.n >= 1), 'grouped by the same place');
    assert.ok(list.byFile.some(f => f.where_file === 'server/store/routes.ts'));
    assert.equal((await traces(`&q=${requestId}`)).recent.length, 1, 'found by its request id');
    const detail = await (await call(`/api/monitor/traces/${apiTrace.id}`, { user: 1 })).json();
    assert.ok(detail.trace.stack.includes('server/store/routes.ts'), 'the stack shows our code first');
    assert.ok(/SellerEscrowPhotos/.test(detail.trace.message + detail.trace.stack), 'and what went wrong');
    assert.deepEqual(detail.trace.fields.query.sort(), ['email', 'note'], 'the field NAMES that were sent');
    const everything = JSON.stringify(detail) + JSON.stringify(list);
    for (const secret of ['member@example.com', '413-555-0199', SECRET, tokenFor(4).slice(0, 30)]) assert.ok(!everything.includes(secret), `no "${secret}" in the traces`);
    // 6c. The uHub page's own error (sent with the anonymous beacon), with an email and a log-in token in it.
    const beacon = await fetch(`${base}/api/monitor/beacon`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ s: 'tab12345', d: 'phone',
      ev: [{ k: 'error', n: `Cannot read properties of undefined (reading 'total') for member@example.com ${tokenFor(5)}`, p: '/uhub/',
        a: 'at CheckoutColumn (https://uminion.com/assets/index-abc123.js:1:23456)\nat renderWithHooks (https://uminion.com/assets/vendor-x.js:2:3)' }] }) });
    assert.ok(beacon.status < 300);
    list = await traces('&source=browser');
    assert.equal(list.recent.length, 1, 'the browser error is traced');
    const browserTrace = list.recent[0];
    assert.equal(browserTrace.where_file, 'uHub page: index-abc123.js', 'the built file and line the browser gave');
    assert.equal(browserTrace.where_line, 1);
    assert.equal(browserTrace.user_id, null, 'browser errors stay anonymous');
    assert.ok(!JSON.stringify(list).includes('member@example.com') && !JSON.stringify(list).includes('eyJ'), 'no email or token kept from the page');
    // 6d. The older "Errors + logs" page still groups them too (written every 5 seconds).
    await call('/api/monitor/cleanup-now', { user: 1, method: 'POST' });
    const groups = await (await call('/api/monitor/errors?days=1', { user: 1 })).json();
    assert.ok(groups.logs.tables.some(t => t.name === 'error_traces' && t.rows >= 2), 'the logs database lists the traces table');
    // 6e. Marking seen.
    const fingerprint = (await traces()).groups.find(g => g.source === 'api').fingerprint;
    assert.equal((await (await call('/api/monitor/traces/seen', { user: 1, method: 'POST', body: { fingerprint }, headers: { Origin: base } })).json()).changed >= 1, true);
    assert.equal((await call('/api/monitor/traces/seen', { user: 4, method: 'POST', body: { fingerprint }, headers: { Origin: base } })).status, 403, 'only user 1 marks seen');
    db.close();
  } finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    if (wordpress) await new Promise(resolve => wordpress.close(resolve));
    if (fixture.open) fixture.close();
    if (seed.open) seed.close();
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
