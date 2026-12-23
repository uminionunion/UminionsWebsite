// README 22.063 (Salem 2026-12-23):
//   1. "Lets make sure when user id 1 puts in store 00 it goes to 00 or if they put in 16 it goes to 16 or if they put in store 18 it goes
//      to store 18." User id 1's new product went to store 00 whatever was picked. Now it goes to the store picked (00–30).
//   2. Clear WooCommerce's remembered checkout name and address on logout ("yes"), so the next person on a shared device never sees them.
// The server part runs on a real server with a throwaway database (deleted at the end). Build first: `npm run build`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const SECRET = 'store-pick-22063-fixture-secret-long-enough';
const src = file => readFile(path.join(repo, 'includes', 'uhub', 'src', file), 'utf8');
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

test('user id 1 adds to the Union store they pick; other admins as before', { timeout: 120000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22063-'));
  let child;
  let errors = '';
  try {
    const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
    const fixture = new Database(path.join(directory, 'database.sqlite'));
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [2, 'uminion'], [4, 'ustorytellingsalem'], [5, 'umember']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    db.prepare('UPDATE users SET is_high_high_high_admin = 1 WHERE id IN (1, 2)').run();
    db.prepare('UPDATE users SET is_high_high_admin = 1 WHERE id = 4').run();

    const entry = new URL(`file://${path.join(root, 'dist', 'server', 'index.js')}`).href;
    child = spawn(process.execPath, ['--input-type=module', '-e', `const {startServer}=await import(${JSON.stringify(entry)}); await startServer(${apiPort});`],
      { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr.on('data', chunk => { errors = (errors + chunk.toString()).slice(-16000); });
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`API startup timed out: ${output}\n${errors}`)), 45000);
      child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-8000); if (output.includes('API Server running')) { clearTimeout(timer); resolve(); } });
      child.once('exit', status => { clearTimeout(timer); reject(new Error(`API exited ${status}: ${errors}`)); });
    });
    const base = `http://127.0.0.1:${apiPort}`;
    const tokenFor = (userId, username) => jwt.sign({ userId, username, tv: 0 }, SECRET, { expiresIn: '1h' });
    const add = async (userId, username, storeId, name) => {
      const response = await fetch(`${base}/api/products`, {
        method: 'POST',
        headers: { Cookie: `token=${tokenFor(userId, username)}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, price: '10.00', ...(storeId === undefined ? {} : { store_id: storeId }) }),
      });
      return { status: response.status, body: await response.json().catch(() => null) };
    };
    const placed = name => db.prepare('SELECT store_type, store_id FROM MainHubUpgradeV001ForProducts WHERE name = ?').get(name);

    for (const [storeId, kind] of [['16', 'store'], ['0', 'main'], ['18', 'store'], ['30', 'store'], [7, 'store']]) {
      const name = `Salem item for store ${storeId}`;
      const answer = await add(1, 'uadmin', storeId, name);
      assert.equal(answer.status, 201, `${name}: ${JSON.stringify(answer.body)}`);
      assert.deepEqual(placed(name), { store_type: kind, store_id: Number(storeId) }, `user id 1 picked ${storeId}, it is in ${storeId}`);
    }
    assert.equal((await add(1, 'uadmin', '31', 'Too far')).status, 400, 'no store 31');
    assert.equal((await add(1, 'uadmin', 'abc', 'Not a number')).status, 400);
    assert.equal(placed('Too far'), undefined);
    assert.equal((await add(1, 'uadmin', undefined, 'No store picked')).status, 201);
    assert.deepEqual(placed('No store picked'), { store_type: 'main', store_id: 0 }, 'nothing picked: main store, as before');

    // Unchanged for the other admins: another top admin always adds to 00; a high-high admin picks 01–30.
    assert.equal((await add(2, 'uminion', '16', 'Other top admin item')).status, 201);
    assert.deepEqual(placed('Other top admin item'), { store_type: 'main', store_id: 0 });
    assert.equal((await add(4, 'ustorytellingsalem', '18', 'Regional item')).status, 201);
    assert.deepEqual(placed('Regional item'), { store_type: 'store', store_id: 18 });
    assert.equal((await add(4, 'ustorytellingsalem', '0', 'Regional zero')).status, 400, 'a high-high admin still can\'t use 00');

    // Moving a Union item later keeps its kind matching its number (00 = main store).
    const moved = db.prepare('SELECT id FROM MainHubUpgradeV001ForProducts WHERE name = ?').get('Salem item for store 0').id;
    const patch = await fetch(`${base}/api/products/${moved}`, {
      method: 'PATCH', headers: { Cookie: `token=${tokenFor(1, 'uadmin')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ store_id: '16' }),
    });
    assert.equal(patch.status, 200, await patch.text());
    assert.deepEqual(placed('Salem item for store 0'), { store_type: 'store', store_id: 16 });
    db.close();
  } finally {
    if (child) child.kill();
    await rm(directory, { recursive: true, force: true });
  }
});

test('logging out makes WooCommerce forget this browser\'s checkout details; store 00 in the Add Product list for user id 1 (source checks)', async () => {
  const forget = await src('lib/forget-checkout.ts');
  assert.ok(forget.includes("fetch('/?rest_route=/uminion/v1/forget-checkout', { method: 'POST', credentials: 'include'"));
  assert.ok(forget.includes('window.localStorage.removeItem(CHECKOUT_ADDRESS_KEY)'), 'the panel\'s remembered country / ZIP goes too');
  const auth = await src('hooks/useAuth.tsx');
  const logout = auth.slice(auth.indexOf('const logout = async'), auth.indexOf('export const useAuth'));
  assert.ok(logout.indexOf("fetch('/api/auth/logout'") < logout.indexOf('await forgetCheckoutDetails();'), 'forgotten on every logout');
  const panel = await src('features/store/CheckoutPanel.tsx');
  assert.ok(panel.includes('const ADDRESS_KEY = CHECKOUT_ADDRESS_KEY;'), 'one key for the remembered address');

  const bridge = await readFile(path.join(repo, 'wp-content', 'themes', 'astra-child', 'inc', 'uminion-store-bridge.php'), 'utf8');
  assert.match(bridge, /register_rest_route\('uminion\/v1', '\/forget-checkout', \[\s*'methods' => 'POST',/);
  const route = bridge.slice(bridge.indexOf('function uminion_store_forget_checkout'));
  assert.ok(route.includes("WC()->session->destroy_session();"), 'the WooCommerce session (checkout details + cart) is deleted');
  assert.ok(route.indexOf("return new WP_REST_Response(['ok' => false], 403);") < route.indexOf('destroy_session'), 'other websites are refused first');

  const form = await src('features/profile/MainUhubFeatureV001ForAddProductModal.tsx');
  assert.ok(form.includes('const picksAnyUnionStore = Number(user.id) === 1 && isHighHighHighAdmin;'));
  assert.ok(form.includes('{picksAnyUnionStore && <option value="0">Store #00 (main store)</option>}'));
  assert.ok(!form.includes("setStoreId((editingProduct.store_id || '').toString());"), 'editing a store 00 item keeps 00');
});
