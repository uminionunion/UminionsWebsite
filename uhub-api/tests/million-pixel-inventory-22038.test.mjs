// README 22.038 (Salem 2026-12-17): the Million-Pixel test Salem will do, end to end, plus the inventory any button can add to.
//   "Inventory needs easy way to add items, so other 10,000 buttons can add items to inventory" (Salem): server/inventory.ts
//   addInventoryItem, once per ref; GET /api/inventory; Home → My Inventory and Million-Pixel#23 read the same one.
//   Tickets land only after the order is stored as PAID (an unpaid order, nudged, adds nothing). The popup says empty / taken (by
//   you), the cost and the layer; coats cost 1, 2, 4 … 512; a big pack pays for a small pixel and the rest stays; Traffic page 20.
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
const SECRET = 'million-pixel-22038-fixture-secret-long-enough';
const dist = file => pathToFileURL(path.join(root, 'dist', 'server', file)).href;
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
  // 22.050: these tests count bought tickets only; the first-1,000 welcome gift (3 Black tickets) is tested in product-share-22050, so every
  // place is marked as already given here.
  fixture.exec(`CREATE TABLE IF NOT EXISTS WelcomeGifts (user_id INTEGER PRIMARY KEY, place INTEGER NOT NULL UNIQUE CHECK (place BETWEEN 1 AND 1000), tickets INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')));
  WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000) INSERT OR IGNORE INTO WelcomeGifts(user_id, place, tickets) SELECT i, i, 0 FROM n;`);
  fixture.close();
}


test('any button can add items: addInventoryItem counts once per ref, never below 0, and lists every kind', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22038-unit-'));
  try {
    freshDatabase(directory, [[1, 'uadmin'], [5, 'ubuyer']]);
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    Object.assign(process.env, { DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, JWT_SECRET: SECRET });
    const { addInventoryItem, inventoryFor, INVENTORY_KINDS } = await import(dist('inventory.js'));
    assert.ok(INVENTORY_KINDS.pixeltickets, 'PixelTickets are the first kind');
    // 22.040: tickets are only added for an order line already stored as PAID (worth exactly that many tickets, for that buyer).
    await assert.rejects(addInventoryItem(5, { kind: 'pixeltickets', delta: 250, ref: 'wc:9:1', reason: 'bought (order #9)' }), /not stored as paid/);
    const fixture = new Database(path.join(directory, 'database.sqlite'));
    fixture.prepare("INSERT INTO StoreOrders (wc_order_id, status, is_paid, buyer_user_id, synced_at, retain_until) VALUES (9, 'processing', 1, 5, 'x', 'x')").run();
    fixture.prepare("INSERT INTO StoreOrderLines (wc_order_id, wc_item_id, name, quantity, kind, pixeltickets_each) VALUES (9, 1, 'Pack', 1, 'pixeltickets', 250)").run();
    fixture.close();
    assert.equal(await addInventoryItem(5, { kind: 'pixeltickets', delta: 250, ref: 'wc:9:1', reason: 'bought (order #9)' }), true);
    assert.equal(await addInventoryItem(5, { kind: 'pixeltickets', delta: 250, ref: 'wc:9:1', reason: 'bought (order #9)' }), false, 'the same ref never counts twice');
    let inv = await inventoryFor(5);
    assert.equal(inv.items.find(i => i.kind === 'pixeltickets').quantity, 250);
    assert.equal(inv.recent[0].delta, 250);
    assert.equal(await addInventoryItem(5, { kind: 'pixeltickets', delta: -900, ref: 'wc-refund:9:1', reason: 'refunded (order #9)' }), true);
    inv = await inventoryFor(5);
    assert.equal(inv.items.find(i => i.kind === 'pixeltickets').quantity, 0, 'never below 0');
    // A kind nobody registered is refused (so a typo never makes a new kind), and so is a missing ref or a fraction.
    await assert.rejects(addInventoryItem(5, { kind: 'eitem', delta: 1, ref: 'x:1', reason: 'test' }), /unknown kind/);
    await assert.rejects(addInventoryItem(5, { kind: 'pixeltickets', delta: 1.5, ref: 'x:2', reason: 'test' }), /whole number/);
    await assert.rejects(addInventoryItem(5, { kind: 'pixeltickets', delta: 1, ref: '', reason: 'test' }), /unique ref/);
    // A new kind: registered in INVENTORY_KINDS (as a later button would), it lands in UserInventoryItems + UserInventoryLedger.
    INVENTORY_KINDS.eitem = { name: 'eItems', unit: 'eItem', usedFor: 'A test item', usedIn: 'Beta-Button-10,011' };
    assert.equal(await addInventoryItem(5, { kind: 'eitem', itemKey: 'golden-frame', name: 'Golden frame', delta: 2, ref: 'reward:frame:5', reason: 'won a game', source: 'test' }), true);
    assert.equal(await addInventoryItem(5, { kind: 'eitem', itemKey: 'golden-frame', delta: 2, ref: 'reward:frame:5', reason: 'won a game' }), false);
    inv = await inventoryFor(5);
    assert.deepEqual(inv.items.map(i => [i.kind, i.key, i.quantity]), [['pixeltickets', 'pixeltickets', 0], ['eitem', 'golden-frame', 2]]);
    assert.equal(inv.recent.length, 3, 'bought, refunded, the frame: newest first');
    assert.equal(inv.recent[0].kind, 'eitem');
    const other = await inventoryFor(1);
    assert.deepEqual(other.items.map(i => [i.kind, i.quantity]), [['pixeltickets', 0]], "another member sees only their own");
    // Source checks: the inventory note is in the README, Home shows the inventory, the board reads the same one.
    const readme = await readFile(path.join(repo, 'README.md'), 'utf8');
    assert.ok(readme.includes('Inventory needs easy way to add items, so other 10,000 buttons can add items to inventory'), "Salem's note is in the README");
    const home = await readFile(path.join(repo, 'includes/uhub/src/features/hub/HomeModal.tsx'), 'utf8');
    assert.match(home, /<InventoryPanel active=\{isOpen\}/);
    const board = await readFile(path.join(repo, 'includes/uhub/src/features/profile/MillionPixelView.tsx'), 'utf8');
    assert.match(board, /useInventory\(Boolean\(user\)\)/);
    assert.match(board, /data-pixel-state="empty"/);
    const server = await readFile(path.join(root, 'server/million-pixel.ts'), 'utf8');
    assert.match(server, /if \(userId !== 1 && !\(await boardOpen\(\)\)\)/, 'the user-1 gate is still there');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("Salem's test: tickets land only once the payment is stored, the popup says empty / taken and the cost, layers, Traffic page 20", { timeout: 150000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22038-flow-'));
  let child;
  let wordpress;
  let errors = '';
  try {
    freshDatabase(directory, [[1, 'uadmin'], [5, 'ubuyer']]);
    const apiPort = await freePort();
    const wpPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: `http://127.0.0.1:${wpPort}`, UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    const tickets = id => db.prepare('SELECT total_pixeltickets AS n FROM MillionPixelUserTickets WHERE user_id = ?').get(id)?.n ?? 0;
    const orders = new Map();
    const line = (item_id, product_id, name, quantity, total) => ({ item_id, product_id, variation_id: 0, sku: '', name, quantity, total,
      total_tax: '0', refunded_total: '0', refunded_qty: 0, uhub_product_id: null, seller_user_id: null, pixeltickets: 0 });
    // Order 401: user id 1 buys a Double Diamond (1,000). It starts UNPAID (Stripe has not confirmed yet).
    orders.set(401, { id: 401, status: 'pending', is_paid: false, currency: 'USD', total: '9.00', total_tax: '0', shipping_total: '0', shipping_tax: '0',
      total_refunded: '0', payment_method: 'stripe', date_created: new Date().toISOString().slice(0, 19), date_paid: null, uhub_user_id: 1, delivered: false,
      lines: [line(1, 908, 'Pro- 1 DoubleDiamondTicket = 1,000 PixelTickets', 1, '9.00')] });
    wordpress = http.createServer(async (req, res) => {
      const route = new URL(req.url, 'http://x').searchParams.get('rest_route')?.replace('/uminion/v1/store/', '') || '';
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const body = raw ? JSON.parse(raw) : {};
      const [id, code] = String(req.headers['x-uminion-store-code'] || '').split('.');
      const check = await fetch(`http://127.0.0.1:${apiPort}/api/store/internal/verify?id=${id}&code=${code}&route=${encodeURIComponent(route)}`);
      const reply = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
      if (check.status !== 200) return reply(403, { ok: false, error: 'not verified' });
      if (route === 'catalog') return reply(200, { items: [], more: false });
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
    const json = async (...args) => (await call(...args)).json();
    const nudge = (type, id = 0) => call('/api/store/internal/event', { method: 'POST', body: { type, id } });
    const paint = (x, y, user = 1, color = '#ff0000') => call(`/api/million-pixel/pixels/${x}/${y}/change`, { user, method: 'POST', body: { color } });
    const mine = async user => (await json('/api/inventory', { user })).items.find(i => i.kind === 'pixeltickets').quantity;

    // ---- 1. Logged out: no inventory. Logged in: 0 PixelTickets in Home → My Inventory ----
    assert.equal((await call('/api/inventory')).status, 401);
    assert.equal(await mine(1), 0);

    // ---- 2. The order exists but is NOT paid: nothing lands, even when nudged ----
    await nudge('order.created', 401);
    await sleep(3000);
    assert.equal(db.prepare('SELECT is_paid FROM StoreOrders WHERE wc_order_id = 401').get().is_paid, 0, 'stored as not paid');
    assert.equal(await mine(1), 0, 'no tickets before the payment is confirmed');
    assert.equal(db.prepare("SELECT count(*) AS n FROM PixelTicketLedger WHERE ref LIKE 'wc:401:%'").get().n, 0);

    // ---- 3. Stripe confirms: WooCommerce marks it paid (processing) → stored as paid → 1,000 tickets, once ----
    Object.assign(orders.get(401), { status: 'processing', is_paid: true, date_paid: new Date().toISOString().slice(0, 19) });
    await nudge('order.paid', 401);
    await nudge('order.paid', 401);
    await sleep(3500);
    assert.equal(db.prepare('SELECT is_paid FROM StoreOrders WHERE wc_order_id = 401').get().is_paid, 1, 'stored as paid first');
    assert.equal(await mine(1), 1000, 'then the 1,000 tickets are in the inventory');
    assert.equal(tickets(1), 1000);
    const home = await json('/api/inventory', { user: 1 });
    assert.equal(home.recent[0].delta, 1000);
    assert.match(home.recent[0].reason, /^bought \(order #401\): 1 × Pro- 1 DoubleDiamondTicket = 1,000 PixelTickets$/);
    assert.equal(await mine(5), 0, 'another member sees only their own');

    // ---- 4. The popup: an empty pixel costs 1 (layer 1) ----
    let info = await json('/api/million-pixel/pixels/10/10', { user: 1 });
    assert.deepEqual([info.empty, info.locked, info.nextCost, info.nextLayer, info.layers.length, info.mine], [true, false, 1, 1, 0, false]);
    assert.equal((await paint(10, 10, 5)).status, 403, 'the board is still closed to members');

    // ---- 5. Paint it: 1,000 → 999 (a big pack pays for a small pixel, the rest stays) ----
    let result = await (await paint(10, 10)).json();
    assert.deepEqual([result.costUsed, result.newUserTotalTickets, result.layer, result.wasEmpty], [1, 999, 1, true]);
    assert.equal(await mine(1), 999, 'Home → My Inventory shows the same number');
    info = await json('/api/million-pixel/pixels/10/10', { user: 1 });
    assert.deepEqual([info.empty, info.nextCost, info.nextLayer, info.mine, info.pixel.change_count], [false, 2, 2, true, 1]);
    assert.equal((await json('/api/million-pixel/pixels/10/10', { user: 5 })).mine, false, 'only the painter sees "by you"');
    assert.equal((await json('/api/million-pixel/pixels/10/10')).mine, false, 'logged out too');

    // ---- 6. Paint on top: layer 2 costs 2 (999 → 997); both layers show ----
    result = await (await paint(10, 10, 1, '#00ff00')).json();
    assert.deepEqual([result.costUsed, result.newUserTotalTickets, result.layer, result.wasEmpty], [2, 997, 2, false]);
    info = await json('/api/million-pixel/pixels/10/10', { user: 1 });
    assert.deepEqual(info.layers.map(l => [l.layer, l.color]), [[1, '#ff0000'], [2, '#00ff00']]);
    const layer1 = await json('/api/million-pixel/pixels?historyPage=1');
    assert.deepEqual(layer1.pixels.map(p => [p.x, p.y, p.color]), [[10, 10, '#ff0000']], 'Layer 1 of the board still shows the first colour');
    const recent = (await json('/api/inventory', { user: 1 })).recent;
    assert.deepEqual(recent.slice(0, 3).map(r => [r.delta, r.reason]), [[-2, 'pixel 10,10 change 2'], [-1, 'pixel 10,10 change 1'], [1000, recent[2].reason]]);

    // ---- 7. Coats 3–9 (4 + 8 + … + 256 = 508): 489 left; the 10th costs 512 → refused, nothing taken ----
    for (const cost of [4, 8, 16, 32, 64, 128, 256]) assert.equal((await (await paint(10, 10)).json()).costUsed, cost);
    assert.equal(await mine(1), 489);
    const short = await paint(10, 10);
    assert.equal(short.status, 402);
    assert.match((await short.json()).error, /Need 512, have 489/);
    assert.equal(await mine(1), 489, 'a refused paint takes nothing');

    // ---- 8. A second pack (order 402, already paid) → 1,489; the 10th coat goes on and the pixel is full ----
    orders.set(402, { ...orders.get(401), id: 402, lines: [line(1, 908, 'Pro- 1 DoubleDiamondTicket = 1,000 PixelTickets', 1, '9.00')] });
    await nudge('order.paid', 402);
    await sleep(3500);
    assert.equal(await mine(1), 1489);
    const tooFast = await paint(10, 11);
    assert.equal(tooFast.status, 429, '11 paints within 10 seconds: "Slow down a little"');
    await sleep(10500);
    assert.equal((await (await paint(10, 10)).json()).costUsed, 512);
    info = await json('/api/million-pixel/pixels/10/10', { user: 1 });
    assert.deepEqual([info.locked, info.nextCost, info.layers.length], [true, null, 10]);
    assert.equal((await paint(10, 10)).status, 400, 'a full pixel refuses an 11th coat');
    assert.equal(await mine(1), 977);
    const spent = db.prepare("SELECT COALESCE(SUM(-delta), 0) AS n FROM PixelTicketLedger WHERE user_id = 1 AND ref LIKE 'spend:%'").get().n;
    assert.equal(spent, 1023, '1 + 2 + 4 … + 512 = 1,023 tickets for one pixel, 10 layers');

    // ---- 9. Traffic page 20: user id 1 only; every ticket change and coat is there ----
    assert.equal((await call('/api/monitor/million-pixel', { user: 5 })).status, 403);
    const page = await json('/api/monitor/million-pixel', { user: 1 });
    const day = page.periods[0];
    assert.equal(day.tickets.bought, 2000);
    assert.equal(day.tickets.buyers, 1);
    assert.equal(day.tickets.spent, 1023);
    assert.deepEqual([day.paints.paints, day.paints.empty, day.paints.layered, day.paints.painters, day.paints.pixels], [10, 1, 9, 1, 1]);
    assert.deepEqual([day.packs.orders, day.packs.packs, day.packs.tickets, day.packs.cents], [2, 2, 2000, 1800]);
    assert.deepEqual([page.board.painted, page.board.locked, page.board.coats], [1, 1, 10]);
    assert.deepEqual(page.board.layers, [{ layer: 10, pixels: 1 }]);
    assert.equal(page.held.tickets, 977);
    assert.equal(page.ledger.length, 12, '2 purchases + 10 coats');
    assert.equal(page.ledger[0].username, 'uadmin');
    assert.equal(page.paints[0].layer, 10);
    assert.deepEqual(page.packs.map(p => [p.tickets_each, p.packs]), [[1000, 2]]);
    assert.deepEqual(page.holders.map(h => [h.user_id, h.tickets, h.bought, h.spent, h.paints]), [[1, 977, 2000, 1023, 10]]);
    // The browser's button counts arrive by the beacon (kind 'pixel'); unknown names are ignored.
    const beacon = await fetch(`${base}/api/monitor/beacon`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ s: 'abcdef0123456789', d: 'desktop', ev: [{ k: 'pixel', n: 'open board' }, { k: 'pixel', n: 'paint' }, { k: 'pixel', n: 'not a button' }] }) });
    assert.ok(beacon.status < 300, `beacon answered ${beacon.status}`);
    db.close();
  } finally {
    if (child && child.exitCode === null) { child.kill('SIGTERM'); await sleep(300); }
    if (wordpress) await new Promise(resolve => wordpress.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
