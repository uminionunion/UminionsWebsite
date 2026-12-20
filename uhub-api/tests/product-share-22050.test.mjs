// README 22.050 (miniSharePatch, Salem 2026-12-20): "Add each close up product, UNDERNEATH the x at the top right that closes the close up
// product modal, there should be a share button. That way i can share individual products to ppl. And when they click that share link; it
// brings em up to the close up product." Then: a Share button under Million-Pixel's layer "10" button; the first 1,000 members get 3 Black
// PixelTickets + a welcome umiMail (Salem's words) that ends with a button to the MillionPixelBoard.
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

test('22.050: /api/products/shared/<key> answers one product for a shared link (real server)', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22050-'));
  let child;
  let errors = '';
  try {
    const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
    const fixture = new Database(path.join(directory, 'database.sqlite'));
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [5, 'uShareSeller']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: 'product-share-22050-fixture-secret-long-x',
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    const insert = (name, storeType, userId, trash = 0) => Number(db.prepare(
      "INSERT INTO MainHubUpgradeV001ForProducts(name, store_type, user_id, price, is_in_trash, description, image_url) VALUES (?, ?, ?, 12.50, ?, 'A good one', '/data/x.webp')").run(name, storeType, userId, trash).lastInsertRowid);
    const member = insert('Member mug', 'user', 5);
    const union = insert('Union poster', 'main', 1);
    const trashed = insert('Gone mug', 'user', 5, 1);
    const carousel = Number(db.prepare("INSERT INTO UhubManagedCarouselItems(slot, image_url, title, description, price, display_order) VALUES ('left', '/data/c.webp', 'Header shirt', 'Soft', '$20.00', 1)").run().lastInsertRowid);
    const hidden = Number(db.prepare("INSERT INTO UhubManagedCarouselItems(slot, image_url, title, display_order) VALUES ('page-about', '/data/p.webp', 'About page picture', 1)").run().lastInsertRowid);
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
    const shared = async key => { const response = await fetch(`${base}/api/products/shared/${key}`); return { status: response.status, body: await response.json() }; };

    const a = await shared(member);
    assert.equal(a.status, 200);
    assert.deepEqual([a.body.product.id, a.body.product.name, a.body.product.description, a.body.product.seller_name], [member, 'Member mug', 'A good one', 'uShareSeller'],
      'a member\'s product opens with its seller (with the u)');
    assert.equal('password' in a.body.product || 'email' in a.body.product || 'seller_username' in a.body.product, false, 'nothing private');
    assert.equal((await shared(union)).body.product.seller_name, 'UnionStore');
    assert.equal((await shared(trashed)).status, 404, 'a product in the Trash can\'t be opened by a link');
    assert.equal((await shared(999999)).status, 404);
    for (const bad of ['abc', '0', 'c0', '-4', '12x']) assert.equal((await shared(bad)).status, 400, `bad key ${bad}`);
    const c = await shared(`c${carousel}`);
    assert.deepEqual([c.body.product.carousel_item_id, c.body.product.name, c.body.product.price_label, c.body.product.id], [carousel, 'Header shirt', '$20.00', null],
      'a header/footer carousel item opens too');
    assert.equal((await shared(`c${hidden}`)).status, 404, 'page pictures are not products');
    // the older routes still answer
    assert.equal((await fetch(`${base}/api/products/${member}/seller`)).status, 200);
    assert.equal((await fetch(`${base}/api/products/everything/all`)).status, 200);
  } finally {
    if (child) child.kill();
    await rm(directory, { recursive: true, force: true });
  }
  assert.equal(errors.includes('Error reading a shared product'), false, errors);
});

test('22.050: the Share button sits under the close-up\'s X and the link opens that close-up (source)', async () => {
  const modal = await src('features/profile/MainUhubFeatureV001ForProductDetailModal.tsx');
  const code = noComments(modal);
  assert.match(code, /data-product-detail-share/, 'there is a Share button');
  assert.match(code, /className="absolute right-2 top-10[^"]*"[^>]*data-product-detail-share|absolute right-2 top-10/, 'it sits right under the X (the X is at right-4 top-4)');
  assert.match(code, /onClick=\{\(\) => void handleShare\(\)\}/);
  const share = await src('lib/product-share.ts');
  assert.match(share, /\/\?uhubproduct=\$\{key\}/, 'the link is the site address + ?uhubproduct=');
  assert.doesNotMatch(noComments(share), /\?product=/, 'never ?product= (WordPress/WooCommerce owns it)');
  assert.match(share, /nav\.share\(/, 'phones get their own share sheet');
  assert.match(share, /clipboard\.writeText\(url\)/, 'elsewhere the link is copied');
  const app = noComments(await src('App.tsx'));
  assert.match(app, /if \(!readSharedProductFromUrl\(\)\) return;\s*openHub\(\);/, 'the link opens the uHub');
  assert.match(app, /params\.delete\('uhubproduct'\)/, 'and the address bar is cleaned');
  const hub = noComments(await src('features/profile/MainUhubFeatureV001ForMyProfileModal.tsx'));
  assert.match(hub, /const key = takeSharedProduct\(\);[\s\S]{0,200}fetch\(`\/api\/products\/shared\/\$\{encodeURIComponent\(key\)\}`/, 'the hub asks for the product');
  assert.match(hub, /setSelectedProduct\(body\.product\);\s*setProductDetailModalOpen\(true\);/, 'and opens its close-up');
});

test('22.050: the first 1,000 members get 3 Black PixelTickets + the welcome umiMail, once (real server)', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22050w-'));
  let child;
  let errors = '';
  try {
    const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
    const fixture = new Database(path.join(directory, 'database.sqlite'));
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    const addUser = fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)');
    fixture.transaction(() => { for (let id = 1; id <= 1002; id += 1) addUser.run(id, `uw${id}`, 'not-a-real-password'); })();
    fixture.close();
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: 'welcome-22050-fixture-secret-long-xx',
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const prep = new Database(path.join(directory, 'database.sqlite'));
    try { prep.prepare("UPDATE users SET account_deleted_at = '2026-12-01T00:00:00.000Z' WHERE id = 7").run(); } catch { /* column added by init */ }
    prep.close();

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
    const check = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    const gifts = () => check.prepare('SELECT COUNT(*) AS n FROM WelcomeGifts').get().n;
    for (let waited = 0; gifts() < 999 && waited < 120000; waited += 500) await new Promise(resolve => setTimeout(resolve, 500));
    assert.equal(gifts(), 999, 'the first 1,000 accounts, minus the deleted one (id 7)');
    const ledger = id => check.prepare("SELECT delta, source, ref FROM PixelTicketLedger WHERE user_id = ? AND ref LIKE 'welcome:%'").all(id);
    assert.deepEqual(ledger(1), [{ delta: 3, source: 'welcome', ref: 'welcome:first1000:1' }], 'member #1: 3 tickets, source welcome');
    assert.deepEqual(ledger(1000).map(r => r.delta), [3], 'member #1,000 gets it');
    assert.deepEqual(ledger(1001), [], 'member #1,001 does not');
    assert.deepEqual(ledger(7), [], 'a deleted account gets nothing (and keeps its place)');
    assert.equal(check.prepare('SELECT total_pixeltickets AS t FROM MillionPixelUserTickets WHERE user_id = 1000').get().t, 3);
    assert.equal(check.prepare('SELECT place FROM WelcomeGifts WHERE user_id = 1000').get().place, 1000);
    const mailFor = id => check.prepare(`SELECT subject, body, link FROM UmiMailQueue WHERE to_user_id = ? AND subject = 'Welcome To The Uminion Union!'
      UNION ALL SELECT subject, body, link FROM UmiMail WHERE owner_id = ? AND subject = 'Welcome To The Uminion Union!'`).all(id, id);
    const mail = mailFor(1000);
    assert.ok(mail.length >= 1, 'the welcome umiMail went out');
    assert.equal(mail[0].body, 'Welcome To The Uminion Union! You have been given 3BlackTickets to use on the MillionPixelBoard as a “WelcomeWelcome!”', 'Salem\'s exact words');
    assert.equal(mail[0].link, '/?uhubopen=millionpixel', 'its button goes to the MillionPixelBoard');
    assert.equal(mailFor(1001).length, 0);
    check.close();
    child.kill();
    child = null;
    // Once only, and the door stays shut: a second run gives nothing, and a made-up welcome ref is refused.
    const out = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', `
      const w = await import(${JSON.stringify(pathToFileURL(path.join(root, 'dist', 'server', 'welcome-gift.js')).href)});
      const inv = await import(${JSON.stringify(pathToFileURL(path.join(root, 'dist', 'server', 'inventory.js')).href)});
      const again = await w.giveWelcomeGift(5);
      const sweep = await w.giveWelcomeGiftsToEarlyMembers();
      const late = await w.giveWelcomeGift(1002);
      const forged = await inv.creditPixelTickets(1001, 3, 'welcome:first1000:1001', 'forged').then(() => 'added', e => String(e.message));
      console.log('RESULT' + JSON.stringify({ again, sweep, late, forged })); process.exit(0);`], { cwd: root, env });
    const r = JSON.parse(out.stdout.split('RESULT').pop());
    assert.deepEqual([r.again, r.sweep, r.late], [false, 0, false], 'never twice, never past 1,000');
    assert.match(r.forged, /not a welcome gift/, 'tickets can\'t be added with a made-up welcome ref');
  } finally {
    if (child) child.kill();
    await rm(directory, { recursive: true, force: true });
  }
});

test('22.050: Million-Pixel Share under layer 10, the welcome umiMail button, sign-up wiring (source)', async () => {
  const view = noComments(await src('features/profile/MillionPixelView.tsx'));
  assert.match(view, /\{Array\.from\(\{ length: 10 \}, \(_, index\) => layerButton\(index \+ 1\)\)\}\s*<Button[^>]*data-pixel-share/, 'Share sits right under the layer 10 button');
  assert.match(view, /shareLink\(placeShareLink\('millionpixel'\)/);
  const mail = noComments(await src('features/umimail/UmiMailPanel.tsx'));
  assert.match(mail, /open\.link === MILLION_PIXEL_LINK[\s\S]{0,120}requestOpenPlace\('millionpixel'\)[\s\S]{0,200}Go to the MillionPixelBoard/, 'the welcome umiMail ends with the button');
  const share = await src('lib/product-share.ts');
  assert.match(share, /MILLION_PIXEL_LINK = '\/\?uhubopen=millionpixel'/);
  const hub = noComments(await src('features/profile/MainUhubFeatureV001ForMyProfileModal.tsx'));
  assert.match(hub, /if \(!mayUseMillionPixel\(user\?\.id, open\)\)/, 'opens Million-Pixel only when it is open to this visitor, like the palm tree');
  assert.match(hub, /setBroadcastView\('Million-Pixel#23'\)/);
  const app = noComments(await src('App.tsx'));
  assert.match(app, /if \(!readSharedPlaceFromUrl\(\)\) return;\s*openHub\(\);/);
  const auth = noComments(await readFile(path.join(root, 'server', 'auth.ts'), 'utf8'));
  assert.match(auth, /void giveWelcomeGift\(newUser\.id\);/, 'every new sign-up is checked for the welcome gift');
});
