// README 22.045 (v3.6.12 "laaaaastPotentialPatch", Salem A–B, 2026-12-18).
//   A  the product close-up names who sells it, right-aligned under the title: "-<username>" or "-UnionStore"
//   B  a small white "+cart" (plus left of a cart) just left of the eye button on every far-right Union Store row and Users' Stores tile,
//      the same size as the eye; it adds the item to the cart
// The real server runs on throwaway databases in a temp folder that is deleted at the end (no test data is left anywhere).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const src = file => readFile(path.join(repo, 'includes', 'uhub', 'src', file), 'utf8');
const noComments = text => text.replace(/\/\/[^\n]*|\{\/\*[\s\S]*?\*\/\}|\/\*[\s\S]*?\*\//g, '');
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

test('22.045 A: /api/products/<id>/seller names the seller (real server)', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22045-'));
  let child;
  let errors = '';
  try {
    const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
    const fixture = new Database(path.join(directory, 'database.sqlite'));
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [5, 'uGardenSeller']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: 'last-potential-22045-fixture-secret-long-x',
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    const insert = (name, storeType, userId, trash = 0) => Number(db.prepare(
      'INSERT INTO MainHubUpgradeV001ForProducts(name, store_type, user_id, price, is_in_trash) VALUES (?, ?, ?, 9.95, ?)').run(name, storeType, userId, trash).lastInsertRowid);
    const unionMain = insert('Union poster', 'main', 1);
    const unionStore = insert('Store 07 shirt', 'store', 1);
    const member = insert('Member mug', 'user', 5);
    const trashed = insert('Gone mug', 'user', 5, 1);
    db.close();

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
    const seller = async id => { const response = await fetch(`${base}/api/products/${id}/seller`); return { status: response.status, body: await response.json() }; };

    assert.deepEqual((await seller(unionMain)).body, { seller: 'UnionStore', union: true }, 'the main store is the UnionStore');
    assert.deepEqual((await seller(unionStore)).body, { seller: 'UnionStore', union: true }, 'stores 01–30 are the UnionStore too');
    assert.deepEqual((await seller(member)).body, { seller: 'uGardenSeller', union: false }, "a member's product names the member, with the u");
    assert.equal((await seller(trashed)).status, 404, 'a product in the Trash names no one');
    assert.equal((await seller(999999)).status, 404);
    assert.equal((await seller('abc')).status, 400);
    // The route names nothing but the seller (no email, phone or account details).
    const keys = Object.keys((await seller(member)).body).sort();
    assert.deepEqual(keys, ['seller', 'union']);
    // The older store routes keep answering as before.
    assert.equal((await fetch(`${base}/api/products/store/0`)).status, 200);
    assert.equal((await fetch(`${base}/api/products/everything/all`)).status, 200);
  } finally {
    if (child) child.kill();
    await rm(directory, { recursive: true, force: true });
  }
});

test('22.045 A + B: the seller line and the +cart buttons are wired (source)', async () => {
  const detail = noComments(await src('features/profile/MainUhubFeatureV001ForProductDetailModal.tsx'));
  assert.match(detail, /const sellerName = useSellerName\(product\)/);
  assert.match(detail, /return 'UnionStore'/);
  assert.match(detail, /\/api\/products\/\$\{id\}\/seller/);
  // Under the title, right-aligned, "-<seller>"
  const title = detail.indexOf('<DialogTitle');
  const line = detail.indexOf('data-product-detail-seller');
  const headerEnd = detail.indexOf('</DialogHeader>');
  assert.ok(title > 0 && line > title && line < headerEnd, 'the seller line sits under the title, inside the header');
  assert.match(detail, /text-right[^"]*"\s+data-product-detail-seller>-\{sellerName\}/);

  const quick = noComments(await src('features/store/QuickAddToCartButton.tsx'));
  assert.match(quick, /h-7 w-7/, 'the same size as the eye button');
  assert.match(quick, /event\.stopPropagation\(\)/, 'a press never opens the close-up');
  assert.match(quick, /addToMainCart\(product, isLoggedIn\)/);
  assert.ok(quick.indexOf('<Plus') < quick.indexOf('<ShoppingCart'), 'the plus is left of the cart');
  assert.match(quick, /text-white/);

  const hub = noComments(await src('features/profile/MainUhubFeatureV001ForMyProfileModal.tsx'));
  const union = hub.slice(hub.indexOf('id="MainUhubFeatureV001ForUnionStore"'), hub.indexOf('id="MainUhubFeatureV001ForUsersStores"'));
  assert.ok(union.indexOf('<QuickAddToCartButton product={p}') > 0 && union.indexOf('<QuickAddToCartButton') < union.indexOf('<Eye'), 'Union Store: +cart left of the eye');
  const users = hub.slice(hub.indexOf('id="MainUhubFeatureV001ForUsersStores"'), hub.indexOf('isUnionPolitic19 && ('));
  assert.match(users, /<QuickAddToCartButton product=\{product\}[^>]*className="absolute bottom-1 right-8 z-20"/, "Users' Stores: +cart just left of the eye (right-1)");
  assert.ok(users.indexOf('<QuickAddToCartButton') < users.indexOf('<Eye'));
  assert.match(users, /absolute bottom-1 right-1 z-20 h-7 w-7/, 'the eye stays where it was');

  const css = await src('index.css');
  assert.match(css, /button\.uhub-store-action\.uhub-store-quick-add \{\s*padding: 2px;/);
});
