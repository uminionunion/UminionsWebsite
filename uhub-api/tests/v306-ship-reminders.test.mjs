// README 21.029 (V3.06, Salem B): a seller ships and says so within 7 days. After 5 days: one reminder to the seller. After 7 days:
// the seller is told it is late and The unionHouse (user id 1) is told it can deny and refund. Nothing is refunded automatically.
// Build first: `npm run build` in uhub-api, then `node --test tests/v306-ship-reminders.test.mjs`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('7-day shipping rule: reminder at 5 days, late notice to seller and The unionHouse at 7, each once', { timeout: 60000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-v306-ship-'));
  try {
    const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
    const fixture = new Database(path.join(directory, 'database.sqlite'));
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    fixture.close();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    for (const [id, name] of [[1, 'uadmin'], [4, 'useller']]) db.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'x');
    const sold = days => new Date(Date.now() - days * 86400_000).toISOString().replace('T', ' ').slice(0, 19); // like CURRENT_TIMESTAMP
    const addSale = (order, days, state = 'awaiting_shipment') => db.prepare(`INSERT INTO SellerEscrow(wc_order_id,wc_item_id,seller_user_id,gross_cents,seller_cents,union_cents,state,created_at,retain_until)
      VALUES (?,1,4,2000,1940,60,?,?,?)`).run(order, state, sold(days), '2099-01-01T00:00:00Z').lastInsertRowid;
    const fresh = addSale(201, 1);
    const fiveDays = addSale(202, 5.5);
    const late = addSale(203, 8);
    addSale(204, 9, 'shipped_proof_submitted'); // already shipped: nothing

    process.env.DATA_DIRECTORY = directory;
    process.env.LOGS_DIRECTORY = directory;
    process.env.UMIMAIL_QUEUE = 'off';
    const orders = await import('../dist/server/store/orders.js');
    assert.equal(orders.SHIP_WITHIN_DAYS, 7);
    assert.equal(orders.UNION_HOUSE, 'The unionHouse');
    const shipBy = Date.parse(orders.shipByOf('2026-12-01 12:00:00'));
    assert.equal(shipBy, Date.parse('2026-12-08T12:00:00Z'), 'ship by = sold + 7 days (SQLite times are UTC)');

    assert.equal(await orders.remindLateShipping(), 2, 'one reminder (5.5 days) and one late notice (8 days)');
    const keys = db.prepare("SELECT action_key FROM StoreActionLog WHERE kind IN ('ship-reminder','ship-overdue') ORDER BY action_key").all().map(r => r.action_key);
    assert.deepEqual(keys, [`escrow:${fiveDays}:ship-reminder`, `escrow:${late}:ship-overdue`]);
    assert.equal(await orders.remindLateShipping(), 0, 'each is sent once');
    assert.equal(db.prepare("SELECT count(*) AS n FROM StoreActionLog WHERE action_key LIKE ?").get(`escrow:${fresh}:%`).n, 0, 'a 1-day-old sale gets nothing');
    const queued = db.prepare('SELECT to_user_id, subject, immediate FROM UmiMailQueue ORDER BY id').all();
    const delivered = db.prepare('SELECT owner_id, subject FROM UmiMail ORDER BY id').all();
    const all = [...queued.map(q => [q.to_user_id, q.subject]), ...delivered.map(m => [m.owner_id, m.subject])];
    assert.ok(all.some(([to, subject]) => to === 4 && /^Reminder: ship/.test(subject)), 'seller reminder');
    assert.ok(all.some(([to, subject]) => to === 4 && /^Late:/.test(subject)), 'seller late notice');
    assert.ok(all.some(([to, subject]) => to === 1 && /Not shipped in 7 days/.test(subject)), 'The unionHouse is told');
    assert.equal(db.prepare('SELECT state FROM SellerEscrow WHERE id = ?').get(late).state, 'awaiting_shipment', 'nothing is refunded automatically');
    db.close();
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
