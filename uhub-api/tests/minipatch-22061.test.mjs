// README 22.061 (Salem, miniPatch): "Only when someone clicks through the union payment option; does it get added to woocommerce and goes
// through our whole thing. Thats why we get 3%. The other options of cash website and venmo is not done through us; and therefore does not
// get the 3% nor is it sold through woocommerce." + "SKU required only for Through the Union: yes" + old items in WooCommerce: "keep as is"
// + the Add Product description was unreadable ("the font is the same color as background").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = rel => readFile(path.join(repo, rel), 'utf8');
const src = 'includes/uhub/src/';

test('goesThroughUnion: Union stores always, members only with "through_union"', async () => {
  const catalog = await read('uhub-api/dist/server/store/catalog.js');
  const line = catalog.match(/export const goesThroughUnion = [^\n]+/)[0].replace('export const ', 'globalThis.');
  const box = { THROUGH_UNION: 'through_union' };
  vm.createContext(box);
  vm.runInContext(line, box);
  const f = box.goesThroughUnion;
  assert.equal(f({ store_type: 'main', payment_method: 'cash' }), true);
  assert.equal(f({ store_type: 'store', payment_method: null }), true);
  assert.equal(f({ store_type: 'user', payment_method: 'through_union' }), true);
  for (const way of ['cash', 'through_site', 'venmo_cashapp', null, '']) assert.equal(f({ store_type: 'user', payment_method: way }), false, String(way));
});

test('the server sends only Through-the-Union items to WooCommerce and leaves old ones as they are', async () => {
  const catalog = await read('uhub-api/server/store/catalog.ts');
  const push = catalog.slice(catalog.indexOf('export async function pushProduct'), catalog.indexOf('export async function pushProductStatus'));
  assert.match(push, /if \(!goesThroughUnion\(p\)\)[\s\S]*?return;/);
  assert.ok(push.indexOf('goesThroughUnion') < push.indexOf("wpStore<"), 'checked before anything is sent');
  assert.doesNotMatch(push, /product-status/, 'an own-sale item is never drafted or trashed by an edit (keep as is)');
  const status = catalog.slice(catalog.indexOf('export async function pushProductStatus'), catalog.indexOf('export async function resendFailedPushes'));
  assert.match(status, /action === 'restore' && row && !goesThroughUnion\(row\)\) return/);
  assert.match(catalog, /\.where\(eb => eb\.or\(\[eb\('store_type', '!=', 'user'\), eb\('payment_method', '=', THROUGH_UNION\)\]\)\)/, 'resend only union items');
  assert.match(catalog, /!goesThroughUnion\(p\) \? 'not-union'/, 'linkBySku: own-sale items are not "missing"');
  assert.match(catalog, /!p\.wc_product_id && goesThroughUnion\(p\)/, 'SKU report leaves own-sale items out');
  const editor = await read('uhub-api/server/store/woo-editor.ts');
  assert.match(editor, /const live = products\.filter\(p => !Number\(p\.is_in_trash\) && goesThroughUnion\(p\)\)/, 'Send the rest: union items only');
});

test('products.ts: SKU required only for Through the Union, push only then, cart refuses own-sale items', async () => {
  const products = await read('uhub-api/server/products.ts');
  const post = products.slice(products.indexOf("router.post('/', "), products.indexOf("router.patch('/:productId'"));
  assert.match(post, /storeType === 'user' && throughUnion && !normalizeSku\(sku_id\)/);
  assert.match(post, /if \(throughUnion\) pushLater\(\(\) => pushProduct/);
  assert.match(post, /storeType === 'user' \? '' : makeSku/, 'no SKU is made up for a member item');
  const patch = products.slice(products.indexOf("router.patch('/:productId'"));
  assert.match(patch, /if \(willBeThroughUnion\) pushLater\(\(\) => pushProduct/);
  assert.match(patch, /wasThroughUnion && product\.wc_product_id\) pushLater\(\(\) => pushProductStatus\(parseInt\(productId\), 'trash'\)\)/);
  assert.match(products, /PAYMENT_METHODS = \['cash', 'through_site', THROUGH_UNION, 'venmo_cashapp'\]/);
  const add = products.slice(products.indexOf("router.post('/cart/add'"), products.indexOf("router.get('/cart'"));
  assert.match(add, /if \(!goesThroughUnion\(product\)\) \{\s*res\.status\(409\)/);
  assert.match(products, /own_sale: !isCarouselEntry && Boolean\(product\) && !goesThroughUnion/);
});

test('Add and Edit Product: Through the Union is clickable and the SKU shows only for it', async () => {
  for (const file of ['MainUhubFeatureV001ForAddProductModal.tsx', 'MainUhubFeatureV001ForEditProductModal.tsx']) {
    const s = await read(`${src}features/profile/${file}`);
    const radio = s.slice(s.indexOf('data-payment-through-union'), s.indexOf('data-payment-through-union') + 400);
    assert.doesNotMatch(radio, /disabled/, file);
    assert.match(radio, /checked=\{paymentMethod === 'through_union'\}/, file);
    assert.doesNotMatch(s, /Through the Union \(Coming Soon\)<\/span>/, file);
    assert.match(s, /const skuNeeded = [^\n]*paymentMethod === 'through_union'/, file);
    assert.match(s, /\{skuNeeded && <SkuField /, file);
    assert.match(s, /if \(skuNeeded && !SKU_PATTERN\.test/, file);
  }
});

test('typed text in every Textarea is white (readable on the dark boxes)', async () => {
  const s = await read(`${src}components/ui/textarea.tsx`);
  assert.match(s, /style=\{\{ color: '#ffffff', caretColor: '#ffffff', \.\.\.props\.style \}\}/);
});

test('cash / website / Venmo items get no cart buttons; the close-up says how to pay the seller', async () => {
  const cart = await read(`${src}lib/internal-cart.ts`);
  assert.match(cart, /export const sellsThroughUnion = /);
  const detail = await read(`${src}features/profile/MainUhubFeatureV001ForProductDetailModal.tsx`);
  assert.match(detail, /\{throughUnion \? \(/);
  assert.match(detail, /data-product-detail-own-sale-row/);
  assert.match(detail, /rel="noopener noreferrer nofollow"/);
  assert.match(await read(`${src}features/store/QuickAddToCartButton.tsx`), /if \(!sellsThroughUnion\(product\)\) return null;/);
  assert.match(await read(`${src}features/profile/QuadrantsModal.tsx`), /\{sellsThroughUnion\(product\) && <button/);
  assert.match(await read(`${src}features/profile/EverythingProductsList.tsx`), /onAddToCart && sellsThroughUnion\(product\)/);
  assert.match(await read(`${src}features/profile/MainUhubFeatureV001ForMyProfileModal.tsx`), /\{sellsThroughUnion\(p\) && <Button/);
  assert.match(await read(`${src}features/store/CheckoutPanel.tsx`), /if \(entry\.own_sale\) return \{ entry, info: found, wcId: null, problem:/);
});

test('the built site carries the change', async () => {
  const dist = path.join(repo, 'includes/uhub/dist');
  const loader = await readFile(path.join(dist, 'uhub.js'), 'utf8');
  const main = loader.match(/chunks\/(main-[\w-]+\.js)/)[1];
  const built = await readFile(path.join(dist, 'chunks', main), 'utf8');
  assert.ok(built.includes('through_union'));
  assert.ok(built.includes('data-product-detail-own-sale-row') || built.includes('product-detail-own-sale-row'));
});
