// README 22.062 (Salem 2026-12-23, "minarureeePatch"): "Every every every potential customer that wants to buy anything (except pixel
// tickets) must be able to purchase and checkout without logging in ... without logging in or seeing each others purchases or make
// purchases under others accounts. And if they add stuff to cart; it still works; and when they checkout with cart items; its only the
// stuff in their cart their checking out and only theyre stuff that they can see."
//   - A logged-out visitor's cart lives only in their own browser (lib/guest-cart.ts, negative line ids). The server never stores it.
//   - POST /api/products/cart/preview turns that list into cart lines, keeps nothing, needs no login and never reads a saved cart.
//   - Saved member carts stay behind the login (and the owner check) exactly as before.
//   - PixelTickets stay for logged-in members (panel, WooCommerce add-to-cart, WooCommerce checkout).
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
const SECRET = 'guest-checkout-22062-fixture-secret-long-enough';
const src = file => readFile(path.join(repo, 'includes', 'uhub', 'src', file), 'utf8');
const code = text => text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|\{\/\*[\s\S]*?\*\/\}/g, '');
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

test('guest cart preview: own list only, nothing stored, member carts stay private', { timeout: 120000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22062-'));
  let child;
  let errors = '';
  try {
    const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
    const fixture = new Database(path.join(directory, 'database.sqlite'));
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [3, 'useller'], [5, 'ubuyer'], [6, 'uother']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    const addProduct = db.prepare("INSERT INTO MainHubUpgradeV001ForProducts (name, price, store_type, user_id, sku_id, payment_method, is_in_trash) VALUES (?, ?, ?, ?, ?, ?, ?)");
    const unionItem = Number(addProduct.run('Union poster', '20.00', 'main', 1, 'UNION-POSTER', 'through_union', 0).lastInsertRowid);
    const memberUnion = Number(addProduct.run('Member mug', '12.50', 'user', 3, 'MEMBER-MUG', 'through_union', 0).lastInsertRowid);
    const memberCash = Number(addProduct.run('Member cash lamp', '30.00', 'user', 3, null, 'cash', 0).lastInsertRowid);
    const trashed = Number(addProduct.run('Old shirt', '9.00', 'main', 1, 'OLD-SHIRT', 'through_union', 1).lastInsertRowid);
    const carousel = Number(db.prepare("INSERT INTO UhubManagedCarouselItems (slot, image_url, title, price, website) VALUES ('left', '/x.webp', 'Carousel print', '$15.00', 'https://uminion.com/cart?add-to-cart=PRINT-15')").run().lastInsertRowid);
    const linkOnly = Number(db.prepare("INSERT INTO UhubManagedCarouselItems (slot, image_url, title, price, website) VALUES ('left', '/y.webp', 'A website', 'u24.gov.ua', 'https://u24.gov.ua')").run().lastInsertRowid);
    // A member's saved cart: nobody else, and no guest, may ever see it.
    db.prepare("INSERT INTO MainHubUpgradeV001ForInternalCart (user_id, product_id, quantity, saved_for_later, added_at) VALUES (5, ?, 2, 0, ?)").run(memberUnion, new Date().toISOString());
    const memberLine = Number(db.prepare('SELECT id FROM MainHubUpgradeV001ForInternalCart WHERE user_id = 5').get().id);
    const cartRows = () => Number(db.prepare('SELECT COUNT(*) AS n FROM MainHubUpgradeV001ForInternalCart').get().n);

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
    const preview = (items, headers = {}) => fetch(`${base}/api/products/cart/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ items }) });

    const before = cartRows();
    const answer = await preview([
      { key: -1, product_id: unionItem, quantity: 2, saved_for_later: false },
      { key: -2, product_id: memberUnion, quantity: 1, saved_for_later: false },
      { key: -3, product_id: memberCash, quantity: 1, saved_for_later: false },
      { key: -4, product_id: trashed, quantity: 1, saved_for_later: false },
      { key: -5, carousel_item_id: carousel, quantity: 1, saved_for_later: true },
      { key: -6, carousel_item_id: linkOnly, quantity: 1, saved_for_later: false },
      { key: memberLine, product_id: memberUnion, quantity: 1 }, // a positive (saved-line) id is never accepted from a guest
      { key: -7, product_id: 'x' },
    ]);
    assert.equal(answer.status, 200, 'no login needed');
    assert.equal(answer.headers.get('cache-control'), 'no-store');
    const body = await answer.json();
    const all = [...body.items, ...body.saved];
    assert.deepEqual(all.map(e => e.id).sort((a, b) => b - a), [-1, -2, -3, -4, -5, -6], 'only the guest\'s own lines, with their own negative ids');
    const byId = Object.fromEntries(all.map(e => [e.id, e]));
    assert.equal(byId[-1].name, 'Union poster');
    assert.equal(byId[-1].quantity, 2);
    assert.equal(byId[-1].price, '$20.00');
    assert.equal(byId[-1].unavailable, false);
    assert.equal(byId[-2].seller_name, 'useller', 'the seller\'s public username, as the store lists show');
    assert.equal(byId[-2].own_sale, false, 'Through the Union: can be bought');
    assert.equal(byId[-3].own_sale, true, 'cash item: paid to the seller, not checked out here');
    assert.equal(byId[-4].unavailable, true, 'trashed: shown as no longer available');
    assert.equal(byId[-5].saved_for_later, true);
    assert.equal(body.saved.length, 1, 'saved-for-later kept apart');
    assert.equal(byId[-5].sku, 'PRINT-15', 'carousel items get their SKU for the WooCommerce checkout');
    assert.equal(byId[-6].unavailable, true, 'a carousel link that isn\'t sold can\'t be bought');
    assert.equal(byId[-1].paused, false);
    assert.equal(cartRows(), before, 'nothing was stored');
    assert.ok(!JSON.stringify(body).includes('"quantity":2,"saved_for_later":false,"added_at":"20'), 'the member\'s saved line never shows up');

    // Logged in or not, the preview answers only the list it was sent: a member's cookie never adds their saved cart to it.
    const member = jwt.sign({ userId: 5, username: 'ubuyer', tv: 0 }, SECRET, { expiresIn: '1h' });
    const withCookie = await (await preview([{ key: -9, product_id: unionItem, quantity: 1 }], { Cookie: `token=${member}` })).json();
    assert.deepEqual([...withCookie.items, ...withCookie.saved].map(e => e.id), [-9]);

    // Too many lines are cut at 50; bad input is just left out.
    const many = Array.from({ length: 80 }, (_, i) => ({ key: -(i + 1), product_id: unionItem, quantity: 1 }));
    const cut = await (await preview(many)).json();
    assert.equal(cut.items.length, 50);
    const empty = await (await fetch(`${base}/api/products/cart/preview`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
    assert.deepEqual(empty, { items: [], saved: [] });

    // Saved carts stay behind the login, and each member can only touch their own.
    assert.equal((await fetch(`${base}/api/products/cart`)).status, 401, 'no saved cart without a login');
    assert.equal((await fetch(`${base}/api/products/cart/add`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ product_id: unionItem }) })).status, 401, 'a guest never writes a saved cart');
    const other = jwt.sign({ userId: 6, username: 'uother', tv: 0 }, SECRET, { expiresIn: '1h' });
    const otherCart = await (await fetch(`${base}/api/products/cart`, { headers: { Cookie: `token=${other}` } })).json();
    assert.equal(otherCart.items.length + otherCart.saved.length, 0, 'another member sees none of ubuyer\'s cart');
    assert.equal((await fetch(`${base}/api/products/cart/${memberLine}`, { method: 'DELETE', headers: { Cookie: `token=${other}` } })).status, 403);
    assert.equal((await fetch(`${base}/api/products/cart/${memberLine}`, { method: 'PATCH', headers: { Cookie: `token=${other}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ quantity: 5 }) })).status, 403);
    const own = await (await fetch(`${base}/api/products/cart`, { headers: { Cookie: `token=${member}` } })).json();
    assert.deepEqual(own.items.map(e => [e.id, e.quantity, e.paused]), [[memberLine, 2, false]], 'the member still sees their own cart as before');
    db.close();
  } finally {
    if (child) child.kill();
    await rm(directory, { recursive: true, force: true });
  }
});

test('guest checkout in the uHub: own browser cart, no log-in walls, PixelTickets members only (source checks)', async () => {
  const guest = await src('lib/guest-cart.ts');
  assert.ok(guest.includes("export const GUEST_CART_KEY = 'uhub-guest-cart-v1';"));
  assert.match(guest, /export const isGuestLineId = \(id: number\) => Number\.isInteger\(id\) && id < 0;/, 'guest lines have negative ids');
  assert.ok(guest.includes('window.localStorage'), 'kept in the visitor\'s own browser');
  assert.ok(!/fetch\(/.test(code(guest)), 'the guest list itself is never sent anywhere to be stored');

  const cart = code(await src('lib/internal-cart.ts'));
  const add = cart.slice(cart.indexOf('export const addToMainCart'), cart.indexOf('export const checkoutNow'));
  assert.ok(!add.includes('requestLogin()'), 'adding to the cart no longer asks to log in');
  assert.ok(add.includes('await addForGuest(source, false);'));
  const now = cart.slice(cart.indexOf('export const checkoutNow'), cart.indexOf('export const setSavedForLater'));
  assert.ok(!now.includes('requestLogin()') && now.includes('await addForGuest(source, true);'), 'Checkout works logged out too');
  assert.ok(cart.includes("credentials: 'omit'"), 'the guest preview carries no account cookie');
  assert.match(cart, /export const removeFromMainCart = async \(entryId: number\) => \{\s*if \(isGuestLineId\(entryId\)\) removeGuestLine\(entryId\);/);
  assert.ok(cart.includes('setCart(guest ? await previewGuestCart(readGuestCart()) : await cartFetch(\'\'));'));
  const move = cart.slice(cart.indexOf('export const moveGuestCartIntoAccount'));
  assert.ok(move.includes('clearGuestCart();'), 'moved items leave the guest list, so nothing is added twice');

  const view = await src('features/profile/MainCartView.tsx');
  assert.ok(view.includes('useMainCart(true, !isLoggedIn)'));
  assert.ok(view.includes('data-guest-cart-waiting') && view.includes('onClick={moveGuestItems}'), 'moving a guest cart in is a button, never automatic');
  assert.ok(!/useEffect\([^)]*moveGuestCartIntoAccount/.test(code(view)), 'not moved by itself after logging in');

  const panel = await src('features/store/CheckoutPanel.tsx');
  assert.ok(!code(panel).includes('Please log in to check out.'), 'no log-in wall at checkout');
  assert.ok(panel.includes('useMainCart(open, !isLoggedIn)'));
  assert.ok(panel.includes("if (!isLoggedIn && found.pixeltickets > 0)"), 'PixelTickets refused for guests in the panel');
  assert.ok(panel.includes('{!isLoggedIn && isQuick ? ('), 'a PixelTicket quick buy asks to log in');
  assert.ok(panel.includes('if (wasLoggedIn.current !== isLoggedIn) { setOpen(false);'), 'logging in or out closes the panel');
  assert.match(panel, /await clearStoreCart\(\);\s*let latest: StoreCart \| null = null;\s*for \(const line of ready\) latest = await addStoreItem/, 'only this cart\'s lines go into this browser\'s WooCommerce cart');
  assert.ok(panel.includes('the email you typed at checkout'), 'guests are told their receipt comes by email');

  const hub = await src('features/profile/MainUhubFeatureV001ForMyProfileModal.tsx');
  const show = code(hub.slice(hub.indexOf('const showMainCart = useCallback'), hub.indexOf('const closeMainCart')));
  assert.ok(!show.includes("onOpenAuthModal('login')"), 'the cart opens for logged-out visitors');
  for (const file of ['features/profile/MainUhubFeatureV001ForMyProfileModal.tsx', 'features/profile/QuadrantsModal.tsx', 'features/store/QuickAddToCartButton.tsx',
    'features/profile/MainUhubFeatureV001ForProductDetailModal.tsx', 'features/hub/carousels.tsx']) {
    const text = code(await src(file));
    assert.ok(!text.includes('Log in to add to cart') && !text.includes('Log in to check out') && !text.includes('Log in to view your cart'), `${file}: no log-in labels on cart buttons`);
  }

  const bridge = await readFile(path.join(repo, 'wp-content', 'themes', 'astra-child', 'inc', 'uminion-store-bridge.php'), 'utf8');
  assert.ok(bridge.includes("add_filter('pre_option_woocommerce_enable_guest_checkout', function () { return 'yes'; });"), 'WooCommerce takes guest orders');
  // ~~uminion_store_pixeltickets_of($product) > 0 && uminion_store_uhub_user_id() <= 0~~ (22.082: unionTokens are members only too)
  assert.match(bridge, /add_filter\('woocommerce_add_to_cart_validation'[\s\S]*?\(uminion_store_pixeltickets_of\(\$product\) > 0 \|\| uminion_store_uniontokens_of\(\$product\) > 0\) && uminion_store_uhub_user_id\(\) <= 0/, 'PixelTickets and unionTokens refused for guests when added');
  assert.ok(bridge.includes("if (uminion_store_cart_has_pixeltickets() && uminion_store_uhub_user_id() <= 0) { $errors->add('uminion_login'"), 'and again at checkout');
  assert.match(bridge, /function uminion_store_tag_order\(\$order\) \{\s*\$user = uminion_store_uhub_user_id\(\);/, 'an order is tied to an account only by that account\'s own checked login');

  const orders = await readFile(path.join(root, 'server', 'store', 'orders.ts'), 'utf8');
  assert.ok(orders.includes('bought as a guest (no uHub account; WooCommerce has their email and sent their receipt)'), 'user id 1 is told a guest bought it');
});
