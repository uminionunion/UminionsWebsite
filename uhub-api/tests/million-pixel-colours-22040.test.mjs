// README 22.040 (Salem 2026-12-17): coloured PixelTickets, user id 3's one of each colour, the money trail and Traffic page 20.
//   One number in the database, shown as colours piled up into the biggest (1 PixelTicket = 1 Black). User id 1 gives user id 3 (uSalem) one of
//   each colour once: real tickets, counted like any other ("these are real"), the ledger says where they came from. Tickets are added only for a paid order line, for exactly its amount, for its buyer;
//   every ledger row says where the tickets came from or went and the balance after it; page 20 counts colours, top 10s and checks money.
// Build first: `npm run build` (this runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const SECRET = 'million-pixel-22040-fixture-secret-long-enough';
const dist = file => pathToFileURL(path.join(root, 'dist', 'server', file)).href;

function freshDatabase(directory, users) {
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
  seed.close();
  for (const [id, name] of users) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
  fixture.close();
}
const initIn = directory => promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env: { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET } });

test('colours: always piled up into the biggest, and the browser list matches the server list', async () => {
  const { ticketColourCounts, ticketColoursText, TICKET_COLOURS } = await import(dist('pixel-ticket-colours.js'));
  assert.equal(ticketColoursText(1941), '1 Double Diamond, 1 Diamond, 1 Gold, 1 Silver, 1 Sapphire, 1 Ruby, 1 Emerald, 1 Purple, 1 Black', '1,941 = one of each');
  assert.equal(ticketColoursText(32), '1 Ruby, 1 Purple, 2 Black', 'the 6th coat');
  assert.equal(ticketColoursText(5), '1 Purple', '4 Black + 1 Black = 1 Purple');
  assert.equal(ticketColoursText(4), '4 Black');
  assert.equal(ticketColoursText(6), '1 Purple, 1 Black', 'never 6 Black');
  assert.equal(ticketColoursText(999), '1 Diamond, 1 Gold, 2 Silver, 1 Ruby, 2 Emerald, 4 Black');
  assert.equal(ticketColoursText(2500), '2 Double Diamond, 1 Diamond');
  assert.equal(ticketColoursText(0), 'none');
  assert.equal(ticketColourCounts(1023).black, 3, 'all 10 coats of a pixel = 1,023');
  for (let n = 0; n <= 3000; n += 7) {
    const counts = ticketColourCounts(n);
    assert.equal(TICKET_COLOURS.reduce((sum, c) => sum + counts[c.key] * c.value, 0), n, `colours add back up to ${n}`);
  }
  const browser = await readFile(path.join(repo, 'includes/uhub/src/lib/pixel-ticket-colours.ts'), 'utf8');
  const browserList = [...browser.matchAll(/key: '([a-z-]+)', name: '([A-Za-z ]+)', value: (\d+)/g)].map(m => [m[1], m[2], Number(m[3])]);
  assert.deepEqual(browserList, TICKET_COLOURS.map(c => [c.key, c.name, c.value]), 'browser and server lists are the same');
  const inventory = await readFile(path.join(repo, 'includes/uhub/src/features/inventory/InventoryPanel.tsx'), 'utf8');
  assert.match(inventory, /<TicketColourChips total=\{item\.quantity\}/, 'Home → My Inventory shows the colours');
  const board = await readFile(path.join(repo, 'includes/uhub/src/features/profile/MillionPixelView.tsx'), 'utf8');
  assert.match(board, /data-pixel-cost-colours/, 'the pixel popup shows the cost in colours');
  assert.match(board, /data-pixel-left-colours/, 'and what is left after');
});

test('user id 3 named uSalem gets 1,941 real tickets once (one of each colour), source admin-grant; someone else as id 3 gets nothing', { timeout: 60000 }, async () => {
  for (const [name, expected] of [['uSalem', 1941], ['Salem', 1941], ['ubob', 0]]) {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22040-grant-'));
    try {
      freshDatabase(directory, [[1, 'uadmin'], [3, name]]);
      await initIn(directory);
      await initIn(directory); // a second start changes nothing
      const db = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
      assert.equal(db.prepare('SELECT total_pixeltickets AS n FROM MillionPixelUserTickets WHERE user_id = 3').get()?.n ?? 0, expected, name);
      const rows = db.prepare('SELECT delta, source, balance_after, reason FROM PixelTicketLedger WHERE user_id = 3').all();
      if (expected) {
        assert.equal(rows.length, 1, 'once');
        assert.equal(rows[0].source, 'admin-grant');
        assert.equal(rows[0].balance_after, 1941);
        assert.match(rows[0].reason, /given by user id 1/);
        assert.doesNotMatch(rows[0].reason, /test/i, 'real tickets, never called a test');
      } else assert.equal(rows.length, 0);
      assert.equal(db.prepare('SELECT coalesce(sum(total_pixeltickets),0) AS n FROM MillionPixelUserTickets WHERE user_id <> 3').get().n, 0, 'nobody else gets any');
      db.close();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
});

test('money trail: only paid order lines add tickets, every row has its source and balance, page 20 counts colours and catches tampering', { timeout: 60000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22040-money-'));
  try {
    freshDatabase(directory, [[1, 'uadmin'], [3, 'uSalem'], [5, 'ubuyer'], [6, 'usix']]);
    await initIn(directory);
    let db = new Database(path.join(directory, 'database.sqlite'));
    const order = db.prepare("INSERT INTO StoreOrders (wc_order_id, status, is_paid, buyer_user_id, synced_at, retain_until) VALUES (?, ?, ?, ?, 'x', 'x')");
    const line = db.prepare("INSERT INTO StoreOrderLines (wc_order_id, wc_item_id, name, quantity, kind, pixeltickets_each) VALUES (?, ?, ?, ?, ?, ?)");
    order.run(40, 'pending', 0, 5); line.run(40, 1, 'Pack of 100', 1, 'pixeltickets', 100);
    order.run(41, 'processing', 1, 5); line.run(41, 1, 'Pack of 500', 2, 'pixeltickets', 500); line.run(41, 2, 'A mug', 1, 'union', 0);
    order.run(42, 'processing', 1, 6); line.run(42, 1, 'Pack of 25', 1, 'pixeltickets', 25);
    db.close();
    Object.assign(process.env, { DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, JWT_SECRET: SECRET });
    const { creditPixelTickets, inventoryFor } = await import(dist('inventory.js'));
    const { millionPixelPage } = await import(dist('million-pixel-stats.js'));
    await assert.rejects(creditPixelTickets(5, 100, 'wc:40:1', 'bought'), /not stored as paid/, 'an unpaid order adds nothing');
    await assert.rejects(creditPixelTickets(5, 1500, 'wc:41:1', 'bought'), /worth 1000, not 1500/, 'never more than the line is worth');
    await assert.rejects(creditPixelTickets(5, 1, 'wc:41:2', 'bought'), /no PixelTickets line/, 'a mug is not tickets');
    await assert.rejects(creditPixelTickets(5, 25, 'wc:42:1', 'bought'), /another account/, "never someone else's order");
    await assert.rejects(creditPixelTickets(5, 50, 'reward:x', 'a gift'), /only added for a paid store order/, 'nothing but purchases add tickets');
    assert.equal(await creditPixelTickets(5, 1000, 'wc:41:1', 'bought (order #41)'), true);
    assert.equal(await creditPixelTickets(5, 1000, 'wc:41:1', 'bought (order #41)'), false, 'once');
    assert.equal(await creditPixelTickets(6, 25, 'wc:42:1', 'bought (order #42)'), true);
    assert.equal(await creditPixelTickets(6, -40, 'wc-refund:42:1', 'refunded (order #42)'), true);
    let inv = await inventoryFor(5);
    const tickets = inv.items.find(i => i.kind === 'pixeltickets');
    assert.equal(tickets.quantity, 1000);
    assert.equal(tickets.coloursText, '1 Double Diamond', 'two 500 packs show as one Double Diamond');
    db = new Database(path.join(directory, 'database.sqlite'));
    const refund = db.prepare("SELECT delta, source, balance_after, reason FROM PixelTicketLedger WHERE ref = 'wc-refund:42:1'").get();
    assert.deepEqual([refund.delta, refund.source, refund.balance_after], [-25, 'refund', 0], 'a refund records what was really taken');
    assert.match(refund.reason, /asked -40, only 25 left/);
    db.close();

    let page = await millionPixelPage();
    assert.equal(page.check.problemCount, 0, JSON.stringify(page.check.problems));
    const colour = key => page.colours.find(c => c.key === key);
    assert.equal(colour('double-diamond').tickets, 2, 'uSalem 1 + ubuyer 1');
    assert.equal(colour('black').tickets, 1, "only uSalem's 1,941 have a Black");
    assert.equal(colour('black').holders, 1);
    assert.deepEqual(page.top.map(t => [t.user_id, t.tickets]), [[3, 1941], [5, 1000]], 'top holders, biggest first');
    assert.deepEqual(page.topByColour.find(c => c.key === 'double-diamond').members.map(m => m.user_id), [3, 5]);
    assert.equal(page.sources.purchase.tickets, 1025);
    assert.equal(page.sources.refund.tickets, -25);
    assert.equal(page.sources['admin-grant'].tickets, 1941, 'the ledger says where they came in from');
    assert.equal(page.periods[0].tickets.bought, 1025);
    assert.equal(page.periods[0].tickets.given, 1941);
    assert.equal(page.held.tickets, 1941 + 1000, 'they are real: in the held total like any other');

    // Tampering: a balance changed by hand, and a "bought" row with no paid order, are both caught.
    db = new Database(path.join(directory, 'database.sqlite'));
    db.prepare('UPDATE MillionPixelUserTickets SET total_pixeltickets = 5000 WHERE user_id = 5').run();
    db.prepare("INSERT INTO PixelTicketLedger (user_id, delta, reason, ref, source, balance_after) VALUES (6, 100, 'bought', 'wc:99:1', 'purchase', 100)").run();
    db.prepare('UPDATE MillionPixelUserTickets SET total_pixeltickets = 100 WHERE user_id = 6').run();
    db.close();
    page = await millionPixelPage();
    const what = page.check.problems.map(p => `${p.user_id}: ${p.what}`).join('\n');
    assert.match(what, /5: ledger adds up to 1,000 but the balance is 5,000/);
    assert.match(what, /6: ledger row \d+ \(wc:99:1\): its order is not stored as paid/);

    const traffic = await readFile(path.join(repo, 'includes/uhub/src/features/hub/MillionPixelTrafficPage.tsx'), 'utf8');
    for (const marker of ['data-traffic-ticket-colours', 'data-traffic-top-holders', 'data-traffic-top-by-colour', 'data-traffic-ticket-sources', 'data-traffic-ticket-check']) assert.ok(traffic.includes(marker), marker);
    const server = await readFile(path.join(root, 'server/million-pixel.ts'), 'utf8');
    assert.match(server, /if \(userId !== 1 && !\(await boardOpen\(\)\)\)/, 'the board stays closed (user-1 gate)');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
