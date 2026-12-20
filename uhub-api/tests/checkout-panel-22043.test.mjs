// README 22.043 (Salem 2026-12-18, "reeeeealllytiiinyfix"):
//   1. Main Cart → Checkout seemed blocked: the button still had the grey "not allowed" look from before WooCommerce was connected, and
//      the right-side checkout panel was portaled straight into <body>, outside `.uhub-root`, so it drew with no styles out of sight.
//      Now an orange button, and the panel goes into uhubPortalRoot(). A product moved to WooCommerce's Trash says so in the panel.
//   2. Million-Pixel cash stacks: no new tab; the exact pack goes alone into the WooCommerce cart and the panel opens at the pay step.
//   3. Product close-up: title top, picture middle, description right (nothing when empty), then Add to cart · payment · price.
// The woo-info part runs on a real server with a throwaway database (deleted at the end). Build first: `npm run build`.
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
const SECRET = 'checkout-panel-22043-fixture-secret-long-enough';
const src = file => readFile(path.join(repo, 'includes', 'uhub', 'src', file), 'utf8');
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

test('woo-info finds a product by its WooCommerce link when the SKU no longer matches; packs offered are published only', { timeout: 120000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22043-'));
  let child;
  let errors = '';
  try {
    const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
    const fixture = new Database(path.join(directory, 'database.sqlite'));
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [3, 'useller'], [5, 'ubuyer']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    const now = new Date().toISOString();
    const addWoo = db.prepare(`INSERT INTO WooProducts (wc_id, parent_id, type, sku, sku_lower, name, status, price, purchasable, permalink, pixeltickets, synced_at)
      VALUES (?, 0, 'simple', ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    addWoo.run(501, 'NEWLONDON-ORIGINAL', 'newlondon-original', 'New London, Connecticut', 'publish', '69.95', 1, null, 0, now);
    addWoo.run(502, '2026_PortOrfordOregon', '2026_portorfordoregon', 'Port Orford, Oregon', 'trash', '69.95', 0, null, 0, now);
    addWoo.run(601, null, null, 'Pro- 1 XTicket = 10 PixelTickets', 'publish', '1.00', 1, null, 10, now);
    addWoo.run(602, null, null, 'Draft pack = 25 PixelTickets', 'draft', '2.00', 1, null, 25, now);
    const addProduct = db.prepare("INSERT INTO MainHubUpgradeV001ForProducts (name, price, store_type, user_id, sku_id, wc_product_id, is_in_trash) VALUES (?, '69.95', 'user', 3, ?, ?, 0)");
    const linkedOnly = Number(addProduct.run('New London, Connecticut', '2026_NewLondonConnecticut', 501).lastInsertRowid);
    const trashed = Number(addProduct.run('Port Orford, Oregon', '2026_PortOrfordOregon', 502).lastInsertRowid);
    const nowhere = Number(addProduct.run('Nowhere', 'NOT-IN-WOO', null).lastInsertRowid);

    const entry = new URL(`file://${path.join(root, 'dist', 'server', 'index.js')}`).href;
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

    const info = await (await fetch(`${base}/api/store/woo-info?products=${linkedOnly},${trashed},${nowhere}&skus=`)).json();
    assert.equal(info.byProduct[String(linkedOnly)]?.wc_id, 501, 'SKU differs, found by its link');
    assert.equal(info.byProduct[String(linkedOnly)]?.purchasable, true);
    assert.equal(info.byProduct[String(trashed)]?.status, 'trash', 'a trashed product comes back with its status, so the panel can say so');
    assert.equal(info.byProduct[String(trashed)]?.purchasable, false);
    assert.equal(info.byProduct[String(nowhere)], null, 'nothing linked, nothing found');

    const token = jwt.sign({ userId: 5, username: 'ubuyer', tv: 0 }, SECRET, { expiresIn: '1h' });
    const inventory = await (await fetch(`${base}/api/million-pixel/inventory`, { headers: { Cookie: `token=${token}` } })).json();
    assert.deepEqual(inventory.packs.map(p => p.wc_id), [601], 'only the published pack is offered');
    assert.equal(inventory.inventory?.total_pixeltickets ?? 0, 0, 'looking at packs gives no tickets');
    db.close();
  } finally {
    if (child) child.kill();
    await rm(directory, { recursive: true, force: true });
  }
});

test('Main Cart checkout opens a styled panel; cash stacks pay in it; quick buys leave the Main Cart alone (source checks)', async () => {
  const css = await src('index.css');
  assert.ok(!/button\.uhub-cart-checkout:hover \{[^}]*cursor: not-allowed/.test(css), 'hovering the working button never shows "not allowed"');
  assert.match(css, /\.uhub-root button\.uhub-cart-checkout \{[^}]*cursor: pointer;/);
  assert.match(css, /\.uhub-root button\.uhub-cart-checkout:disabled \{[^}]*cursor: not-allowed;/, 'grey only while the cart is empty');

  const cartView = await src('features/profile/MainCartView.tsx');
  assert.ok(cartView.includes('onClick={() => openCheckout()}'), 'no click event is passed along as a quick buy');

  const woo = await src('lib/woo-cart.ts');
  assert.match(woo, /export const openQuickBuy = \(item: QuickBuy\) => \{\s*if \(!Number\.isInteger\(item\.wcId\) \|\| item\.wcId <= 0\) return;/);
  assert.ok(woo.includes("export const ORDER_PLACED_EVENT = 'uhub-order-placed';"));

  const panel = await src('features/store/CheckoutPanel.tsx');
  assert.ok(panel.includes("import { uhubPortalRoot } from '../../lib/uhub-portal';"));
  assert.match(panel, /\/\/ ~~document\.body~~[^\n]*\n\s*uhubPortalRoot\(\),\n\s*\);/, 'drawn inside a .uhub-root box');
  assert.ok(!/<label/.test(panel.replace(/\{\/\*[\s\S]*?\*\/\}/g, '')), 'no <label> inside the uHub (front-page label opacity leak, Quest 89)');
  assert.ok(panel.includes("if (found.status === 'trash')"), 'a trashed product says so');
  assert.ok(panel.includes('data-checkout-nothing-ready'), 'says it plainly when nothing can be bought');
  assert.match(panel, /await clearStoreCart\(\);\s*const latest = await addStoreItem\(quick\.wcId, quick\.quantity\);/, 'quick buy = only this product in the WooCommerce cart');
  assert.match(panel, /if \(quickRef\.current\) return; \/\/ 22\.043: a quick buy never touches the Main Cart/);
  assert.ok(panel.includes("{mode === 'pay' && !isQuick &&"), 'no "Back to cart" on a quick buy');
  assert.ok(panel.includes("if (modeRef.current === 'done') return;"), '"order received" counted once');
  assert.ok(panel.includes('isNativeApp'), 'PixelTickets still refused in the apps');

  const pixel = await src('features/profile/MillionPixelView.tsx');
  assert.ok(!/href=\{pack\.permalink\} target="_blank"/.test(pixel.replace(/\/\/[^\n]*/g, "")), 'no new tab for a pack');
  assert.match(pixel, /openQuickBuy\(\{ wcId: pack\.wc_id, name: label, quantity: 1, permalink: pack\.permalink \}\)/, 'each stack buys its own pack');
  assert.ok(pixel.includes('window.addEventListener(ORDER_PLACED_EVENT, onPlaced);'), 'tickets looked up again after an order');
  assert.ok(pixel.includes("!isNativeApp() && packs.length > 0"), 'packs still hidden in the apps');
});

// ~~test('product close-up: title top, picture middle, description right, Add to cart · payment · price (source checks)'~~
// (out of date, 22.044 Salem B: the payment bar became a Checkout button and the description moved under the picture; the same checks,
// updated, are below and in ittybitty-22044.test.mjs)
test('product close-up: title top, picture middle, then description · Add to cart · Checkout · price under it (source checks, 22.044)', async () => {
  const detail = await src('features/profile/MainUhubFeatureV001ForProductDetailModal.tsx');
  assert.ok(!/["']No description available\.?["']/.test(detail.replace(/\/\/[^\n]*|\{\/\*[\s\S]*?\*\/\}/g, '')), 'never "No description available"');
  // ~~assert.ok(detail.includes('{description && ('), 'the description shows only when there is one');~~ (22.044)
  // ~~assert.ok(detail.includes('{description && <ProductDescription text={description} />}'), …)~~ (22.046: the description sits in its own row)
  // ~~assert.ok(detail.includes('{description && <div className="mt-3 w-full border-t border-gray-800 pt-3" data-product-detail-description-row>…'), …)~~ (22.047: beside the picture)
  assert.match(detail, /\{description && <div className="[^"]*" data-product-detail-description-side><ProductDescription text=\{description\} lines=\{16\} \/><\/div>\}/, 'the description shows only when there is one'); // 22.047
  const layout = detail.slice(detail.indexOf('data-product-detail-layout'));
  // ~~… 'data-product-detail-description', 'data-product-detail-buy-row', 'data-product-detail-cart', 'data-product-detail-payment', …~~ (22.044)
  // ~~const order = ['data-product-detail-title', 'data-product-detail-picture', 'data-product-detail-buy-row', '<ProductDescription',
  //   'data-product-detail-cart', 'data-product-detail-checkout', 'data-product-detail-price']~~ (22.046, Salem A: the description moved under the buy row)
  const order = ['data-product-detail-title', 'data-product-detail-picture', 'data-product-detail-buy-row',
    'data-product-detail-cart', 'data-product-detail-checkout', 'data-product-detail-price', '<ProductDescription'].map(mark => layout.indexOf(mark));
  assert.ok(order.every(i => i > 0), 'every part is there');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'title, picture, then cart · checkout · price, then the description (22.046)');
  assert.ok(!layout.replace(/\/\/[^\n]*|\{\/\*[\s\S]*?\*\/\}/g, '').includes('data-product-detail-payment'), 'the long payment bar is gone');
  assert.ok(detail.includes("const isUnionProduct = product.store_type === 'main' || product.store_type === 'store' || Boolean(product.carousel_item_id);"));
  assert.ok(detail.includes("const paymentMethod = isUnionProduct ? 'through_union' : product.payment_method;"), 'Union products pay through the Union');
  // ~~assert.ok(detail.includes("paymentMethod === 'through_site' && product.payment_url"), …)~~ (22.044: went with the payment bar)
  assert.ok(detail.includes('const handleAddToCart = () => addToMainCart(product, Boolean(user));'));
  // ~~assert.match(detail, /sm:flex-row[\s\S]*flex-wrap[\s\S]*sm:flex-nowrap/, 'stacks on a phone');~~ (22.044)
  // ~~assert.match(layout, /flex-wrap[\s\S]*sm:flex-nowrap/, 'stacks on a phone');~~ (22.046, Salem A: one line lined up with the picture, phone too)
  assert.match(layout, /flex w-full flex-nowrap items-center gap-2" data-product-detail-buy-row/, 'one line under the picture (22.046)');
});
