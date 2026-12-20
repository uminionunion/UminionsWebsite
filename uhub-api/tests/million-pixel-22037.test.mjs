// README 22.037 (v3.6.9, Salem 2026-12-17): "its 0 tickets even for first 300 accounts till i test it. Then reimplement later.
// But keep the board closed; however you seem to have the fix; so fix it please".
//   1. Ticket products by NAME: Salem's nine WooCommerce products ("Pro- 1 BlackTicket = 1 PixelTicket" … "Pro- 1 DoubleDiamondTicket
//      = 1,000 PixelTickets") have no SKU and no _uhub_pixeltickets, so the name ("= N PixelTicket(s)") counts, after the SKU and meta,
//      and never for a uHub product or a member seller's product.
//   2. The first-300 gift is taken back once (one ledger row each), bought tickets stay, and a new copy never gives it.
//   3. The whole shop flow against a running API and a pretend WordPress: the packs show as "Buy PixelTickets", a paid order credits
//      the right number once (even nudged twice, even when WordPress does not send the count yet), a seller's look-alike product
//      never credits tickets, a refund takes them back once, and the board stays closed to everyone but user id 1.
// The PHP side (uminion_store_pixeltickets_of) is checked in tests/fixtures/store-bridge-pictures-harness.php.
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
const SECRET = 'million-pixel-22037-fixture-secret-long-enough';
const dist = file => pathToFileURL(path.join(root, 'dist', 'server', file)).href;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

const SALEMS_TICKETS = [
  ['Pro- 1 BlackTicket = 1 PixelTicket', 1], ['Pro- 1 PurpleTicket = 5 PixelTickets', 5], ['Pro- 1 EmeraldTicket = 10 PixelTickets', 10],
  ['Pro- 1 RubyTicket = 25 PixelTickets', 25], ['Pro- 1 Sapphire Ticket = 50 PixelTickets', 50], ['Pro- 1 SilverTicket = 100 PixelTickets', 100],
  ['Pro- 1 GoldTicket = 250 PixelTickets', 250], ['Pro- 1 DiamondTicket = 500 PixelTickets', 500],
  ['Pro- 1 DoubleDiamondTicket = 1,000 PixelTickets', 1000],
];

function freshDatabase(directory, users) {
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
  seed.close();
  for (const [id, name] of users) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
  // 22.050: these tests count bought tickets only; the first-1,000 welcome gift (3 Black tickets) is tested in product-share-22050, so every
  // place is marked as already given here.
  fixture.exec(`CREATE TABLE IF NOT EXISTS WelcomeGifts (user_id INTEGER PRIMARY KEY, place INTEGER NOT NULL UNIQUE CHECK (place BETWEEN 1 AND 1000), tickets INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
  WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000) INSERT OR IGNORE INTO WelcomeGifts(user_id, place, tickets) SELECT i, i, 0 FROM n;`);
  fixture.close();
}

test('a ticket product is known by its name, and only a WooCommerce-made one', async () => {
  const { pixelticketsFromName, pixelticketsOf } = await import(dist('store/catalog.js'));
  for (const [name, count] of SALEMS_TICKETS) assert.equal(pixelticketsFromName(name), count, name);
  assert.equal(pixelticketsFromName('  Pro-  1 GoldTicket =   250   pixeltickets '), 250, 'spaces and letter case do not matter');
  for (const name of ['Support a Pro-Ukranian Candidate Running For Office $10 -Package', 'T-shirt', 'A = 5 = 10 PixelTickets',
    'Pack = 1,00 PixelTickets', 'Pack = 2,000,000 PixelTickets', 'Pack = 0 PixelTickets', 'PixelTickets = 5', 'Pack = 5 PixelTickets extra',
    '= 5 PixelTickets', 'Pack = 5 Pixel Tickets', null, undefined]) {
    assert.equal(pixelticketsFromName(name), 0, String(name));
  }
  const item = extra => ({ sku: '', pixeltickets: 0, name: 'Pro- 1 GoldTicket = 250 PixelTickets', type: 'simple', uhub_product_id: null, ...extra });
  assert.equal(pixelticketsOf(item()), 250);
  assert.equal(pixelticketsOf(item({ sku: 'PIXELTICKETS-7' })), 7, 'the SKU still wins');
  assert.equal(pixelticketsOf(item({ pixeltickets: 9 })), 9, 'the WordPress count (meta) still wins');
  assert.equal(pixelticketsOf(item({ uhub_product_id: 44 })), 0, 'a uHub product never counts by name');
  assert.equal(pixelticketsOf(item({ type: 'variation' })), 0, 'a variation never counts by name');
  const bridge = await readFile(path.join(repo, 'wp-content/themes/astra-child/inc/uminion-store-bridge.php'), 'utf8');
  assert.match(bridge, /function uminion_store_pixeltickets_from_name\(/);
  assert.match(bridge, /\['_uhub_managed', '_uhub_product_id', '_uhub_seller_user_id'\]/, 'the bridge refuses uHub and seller products too');
  const million = await readFile(path.join(root, 'server', 'million-pixel.ts'), 'utf8');
  assert.match(million, /if \(userId !== 1 && !\(await boardOpen\(\)\)\)/, 'the board gate is unchanged');
});

test('the first-300 gift is taken back once, bought tickets stay, and a new copy never gives it', { timeout: 60000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22037-gift-'));
  try {
    freshDatabase(directory, [[1, 'uadmin'], [4, 'ufour'], [5, 'ufive'], [6, 'usix']]);
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET };
    const init = () => promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    await init();
    let db = new Database(path.join(directory, 'database.sqlite'));
    assert.equal(db.prepare('SELECT coalesce(sum(total_pixeltickets),0) AS n FROM MillionPixelUserTickets').get().n, 0, 'a new copy gives nobody a ticket');
    assert.equal(db.prepare("SELECT count(*) AS n FROM PixelTicketLedger WHERE ref LIKE 'gift:%'").get().n, 0);

    // Production as it is today: 21.010 gave the first 300 accounts 1 ticket each. Account 5 also bought 50, account 6 used its gift.
    const gift = db.prepare("INSERT INTO PixelTicketLedger (user_id, delta, reason, ref) VALUES (?, 1, 'first-300 gift', ?)");
    const balance = db.prepare('INSERT INTO MillionPixelUserTickets (user_id, total_pixeltickets) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET total_pixeltickets = excluded.total_pixeltickets');
    for (const id of [1, 4, 5, 6]) gift.run(id, `gift:first300:${id}`);
    db.prepare("INSERT INTO PixelTicketLedger (user_id, delta, reason, ref) VALUES (5, 50, 'bought (order #77)', 'wc:77:1')").run();
    for (const [id, n] of [[1, 1], [4, 1], [5, 51], [6, 0]]) balance.run(id, n);
    db.prepare("DELETE FROM UhubDataMigrations WHERE name = 'v369-first300-gift-taken-back'").run();
    db.close();

    await init();
    db = new Database(path.join(directory, 'database.sqlite'));
    const tickets = id => db.prepare('SELECT total_pixeltickets AS n FROM MillionPixelUserTickets WHERE user_id = ?').get(id)?.n ?? 0;
    assert.deepEqual([tickets(1), tickets(4), tickets(5), tickets(6)], [0, 0, 50, 0], 'only the gift is taken back; the 50 bought stay');
    const rows = db.prepare("SELECT user_id, delta FROM PixelTicketLedger WHERE ref LIKE 'gift-removed:first300:%' ORDER BY user_id").all();
    assert.deepEqual(rows.map(r => [r.user_id, r.delta]), [[1, -1], [4, -1], [5, -1], [6, 0]], 'one ledger row per gifted account');
    for (const id of [1, 4, 5, 6]) {
      const sum = db.prepare('SELECT sum(delta) AS n FROM PixelTicketLedger WHERE user_id = ?').get(id).n;
      if (id !== 6) assert.equal(sum, tickets(id), `account ${id}: the ledger adds up to the balance`);
    }
    db.close();

    await init(); // a second start changes nothing
    db = new Database(path.join(directory, 'database.sqlite'));
    assert.deepEqual([1, 4, 5, 6].map(id => db.prepare('SELECT total_pixeltickets AS n FROM MillionPixelUserTickets WHERE user_id = ?').get(id).n), [0, 0, 50, 0]);
    assert.equal(db.prepare("SELECT count(*) AS n FROM PixelTicketLedger WHERE ref LIKE 'gift-removed:%'").get().n, 4, 'runs once');
    db.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('the shop: ticket packs by name show, a paid order credits once, a seller never sells tickets, the board stays closed', { timeout: 120000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22037-shop-'));
  let child;
  let wordpress;
  let errors = '';
  try {
    freshDatabase(directory, [[1, 'uadmin'], [4, 'useller'], [5, 'ubuyer']]);
    const apiPort = await freePort();
    const wpPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: `http://127.0.0.1:${wpPort}`, UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    // A member's look-alike product, made in the uHub and sent to WooCommerce (so WordPress knows its uHub product and seller).
    const sellerProduct = db.prepare("INSERT INTO MainHubUpgradeV001ForProducts(name,store_type,user_id,price,sku_id) VALUES ('Cheap thing = 1,000 PixelTickets','user',4,1,'SELLER-CHEAP')").run().lastInsertRowid;
    const tickets = id => db.prepare('SELECT total_pixeltickets AS n FROM MillionPixelUserTickets WHERE user_id = ?').get(id)?.n ?? 0;

    // ---- the pretend WordPress: the catalog as an OLD bridge sends it (pixeltickets 0 for Salem's products, no SKU) ----
    const item = (id, name, extra = {}) => ({ id, parent_id: 0, type: 'simple', sku: '', name, status: 'publish', price: '1.00', regular_price: '1.00',
      sale_price: '', stock_status: 'instock', stock_quantity: null, purchasable: true, virtual: true, permalink: `https://www.uminion.com/product/${id}/`,
      image: null, categories: [], attributes: null, uhub_product_id: null, pixeltickets: 0, ...extra });
    const catalog = [
      ...SALEMS_TICKETS.map(([name], index) => item(900 + index, name, { price: String(index + 1) })),
      item(950, 'Cheap thing = 1,000 PixelTickets', { sku: 'SELLER-CHEAP', uhub_product_id: Number(sellerProduct) }),
      item(951, 'Support a Pro-Ukranian Candidate Running For Office $10 -Package'),
    ];
    const orders = new Map();
    const line = (item_id, product_id, name, quantity, total, extra = {}) => ({ item_id, product_id, variation_id: 0, sku: '', name, quantity, total,
      total_tax: '0', refunded_total: '0', refunded_qty: 0, uhub_product_id: null, seller_user_id: null, pixeltickets: 0, ...extra });
    const order = (id, lines, extra = {}) => ({ id, status: 'processing', is_paid: true, currency: 'USD', total: '0', total_tax: '0', shipping_total: '0',
      shipping_tax: '0', total_refunded: '0', payment_method: 'stripe', date_created: '2026-12-17T12:00:00', date_paid: '2026-12-17T12:00:00',
      uhub_user_id: 5, delivered: false, lines, ...extra });
    orders.set(301, order(301, [
      line(1, 906, 'Pro- 1 GoldTicket = 250 PixelTickets', 2, '14.00'),                               // old bridge: count from the name
      line(2, 908, 'Pro- 1 DoubleDiamondTicket = 1,000 PixelTickets', 1, '9.00', { pixeltickets: 1000 }), // new bridge sends it
      line(3, 950, 'Cheap thing = 1,000 PixelTickets', 1, '1.00', { sku: 'SELLER-CHEAP', uhub_product_id: Number(sellerProduct), seller_user_id: 4 }),
    ]));
    wordpress = http.createServer(async (req, res) => {
      const route = new URL(req.url, 'http://x').searchParams.get('rest_route')?.replace('/uminion/v1/store/', '') || '';
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = raw ? JSON.parse(raw) : {};
      const [id, code] = String(req.headers['x-uminion-store-code'] || '').split('.');
      const check = await fetch(`http://127.0.0.1:${apiPort}/api/store/internal/verify?id=${id}&code=${code}&route=${encodeURIComponent(route)}`);
      const reply = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
      if (check.status !== 200) return reply(403, { ok: false, error: 'not verified' });
      if (route === 'catalog') return reply(200, { items: catalog, more: false });
      if (route === 'order') return reply(200, { order: orders.get(Number(body.id)) || null });
      if (route === 'order-note') return reply(200, { ok: true });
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
    const nudge = (type, id = 0) => call('/api/store/internal/event', { method: 'POST', body: { type, id } });

    // ---- 1. The catalog: Salem's nine products become packs; the seller's look-alike and other products do not ----
    assert.equal((await nudge('product.updated')).status, 202);
    await sleep(3500);
    const counts = Object.fromEntries(db.prepare('SELECT wc_id, pixeltickets FROM WooProducts').all().map(r => [r.wc_id, r.pixeltickets]));
    SALEMS_TICKETS.forEach(([, n], index) => assert.equal(counts[900 + index], n, `product ${900 + index} holds ${n}`));
    assert.equal(counts[950], 0, "a seller's product is never a ticket pack");
    assert.equal(counts[951], 0);
    const inventory = await (await call('/api/million-pixel/inventory', { user: 5 })).json();
    assert.deepEqual(inventory.packs.map(p => p.pixeltickets), [1, 5, 10, 25, 50, 100, 250, 500, 1000], 'Buy PixelTickets shows all nine, smallest first');
    assert.equal(inventory.inventory.total_pixeltickets, 0, 'the buyer starts at 0');
    assert.equal(inventory.open, false, 'the board is still closed to members');
    assert.equal((await call('/api/million-pixel/pixels/3/3/change', { user: 5, method: 'POST', body: { color: '#ff0000' } })).status, 403, 'and painting is refused');
    assert.equal((await call('/api/million-pixel/inventory', { user: 1 })).status, 200);
    assert.equal((await (await call('/api/million-pixel/inventory', { user: 1 })).json()).open, true, 'user id 1 still can');

    // ---- 2. A paid order, nudged twice and once more later: 2 × 250 + 1,000 tickets, once; the seller line stays a sale ----
    await nudge('order.paid', 301);
    await nudge('order.paid', 301);
    await sleep(3500);
    await nudge('order.paid', 301);
    await sleep(3500);
    assert.equal(tickets(5), 1500, '2 Gold packs (250 each) + 1 Double Diamond (1,000), credited once');
    const lines = db.prepare('SELECT wc_item_id, kind, pixeltickets_each FROM StoreOrderLines WHERE wc_order_id = 301 ORDER BY wc_item_id').all();
    assert.deepEqual(lines.map(l => [l.wc_item_id, l.kind, l.pixeltickets_each]), [[1, 'pixeltickets', 250], [2, 'pixeltickets', 1000], [3, 'seller', 0]]);
    assert.equal(db.prepare("SELECT count(*) AS n FROM PixelTicketLedger WHERE ref LIKE 'wc:301:%'").get().n, 2, 'one ledger row per ticket line');
    assert.equal(db.prepare('SELECT count(*) AS n FROM SellerEscrow WHERE wc_order_id = 301').get().n, 1, "the seller's line is held for the seller as usual");
    assert.ok(db.prepare("SELECT subject FROM UmiMail WHERE owner_id = 5 AND subject LIKE '% PixelTickets added'").get(), 'the buyer is told');

    // ---- 3. A whole refund takes the tickets back, once ----
    Object.assign(orders.get(301), { status: 'refunded', total_refunded: '24.00' });
    orders.get(301).lines.forEach(l => { l.refunded_total = `-${l.total}`; l.refunded_qty = l.quantity; });
    await nudge('order.refunded', 301);
    await sleep(3500);
    await nudge('order.refunded', 301);
    await sleep(3500);
    assert.equal(tickets(5), 0, 'the refund takes all 1,500 back, once');
    assert.equal(db.prepare("SELECT count(*) AS n FROM PixelTicketLedger WHERE ref LIKE 'wc-refund:301:%'").get().n, 2);
    db.close();
  } finally {
    if (child && child.exitCode === null) { child.kill('SIGTERM'); await sleep(300); }
    if (wordpress) await new Promise(resolve => wordpress.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
