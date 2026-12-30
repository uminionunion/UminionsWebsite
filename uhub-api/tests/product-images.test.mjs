import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

const root = new URL('../../includes/uhub/src/', import.meta.url);

// 13.056 (Salem G): the 5 skipped tests of the removed product-picture queue (README 13.024) and their helper were deleted.

test('all store row/detail and cart controls retain handlers with explicit scoped colors', async () => {
  // Quest 25 (2026-12-12): the stores window moved to QuadrantsModal.tsx, so the hub checks read both files.
  const main = await (await import('./hub-source.mjs')).hubSource() // 13.041: the hub is split over several files
    + await readFile(new URL('features/profile/QuadrantsModal.tsx', root), 'utf8');
  assert.ok(!main.includes('setProductImageQueueActive'));
  const css = await readFile(new URL('index.css', root), 'utf8');
  assert.match(css, /\.uhub-root button\.uhub-store-action \{[^}]*background-color: transparent;[^}]*color: #fff;/);
  assert.match(css, /\.uhub-root button\.uhub-store-action:hover \{[^}]*background-color: transparent;[^}]*color: #fff;/);
  const detail = await readFile(new URL('features/profile/MainUhubFeatureV001ForProductDetailModal.tsx', root), 'utf8');
  // ~~className="uhub-store-action uhub-detail-cart-button h-12 w-full"~~ (out of date, 22.043: the cart button sits left in the buy row)
  // ~~assert.match(detail, /onClick=\{handleAddToCart\}\s*className="uhub-store-action uhub-detail-cart-button h-12 /);~~ (22.046: h-10, h-11 on wider screens)
  assert.match(detail, /onClick=\{handleAddToCart\}\s*className="uhub-store-action uhub-detail-cart-button h-10 /);
  assert.ok(detail.includes('const handleAddToCart = () => addToMainCart(product, Boolean(user));'));
  assert.ok(!/bg-orange-400 hover:bg-orange-500 text-white h-12/.test(detail), 'Detail cart is a transparent white icon, not an orange button');
  assert.ok(!main.includes('getCartUrl'), 'No cart button adds the first product SKU to the external cart');
  assert.ok(!main.includes('page001.uminion.com/cart'));
  assert.equal(main.split('onClick={showMainCart}').length - 1, 3, 'Union Store, Users\' Stores and Store 01-30 header carts open the Main Cart');
  // ~~assert.match(css, /\.uhub-root button\.uhub-cart-checkout,[\s\S]*?cursor: not-allowed;/);~~ (out of date, 22.043: Checkout works,
  // so it is orange; grey and "not allowed" only while the cart is empty)
  assert.match(css, /\.uhub-root button\.uhub-cart-checkout:disabled \{[^}]*cursor: not-allowed;/);
  assert.ok(main.includes('void addToMainCart(p, Boolean(user));'), 'Each Store 01-30 product row has a cart button that adds that product');
  assert.equal(main.split('uhub-store-action uhub-tile-cart absolute bottom-1 right-9').length - 1, 2, 'Mountain store pages 2+ and user-store pages have a cart button left of the eye');
  assert.ok(main.includes('className="uhub-store-browser-close"'), 'Mountain modal X uses the black/white close style');
  assert.match(css, /button\.uhub-store-browser-close,[\s\S]*?background-color: #000;[\s\S]*?color: #fff;/);
  const memeBox = await readFile(new URL('features/profile/TheMemeBoxImplementation001.jsx', root), 'utf8');
  assert.ok(memeBox.includes('ROTATION_IMAGE_DELAY_MS = 6000') && memeBox.includes('ROTATION_MOTION_DELAY_MS = 16000'), 'MemeBox auto-rotation is doubled');
  assert.match(css, /\.uhub-root \.uhub-cart-toast \{[\s\S]*?background: #3f464f;[\s\S]*?color: #ffffff;/, 'Cart toast matches the gray site toasts with white text');
  assert.ok(main.includes("aria-label={inCart ? 'Remove from cart' : 'Add to cart'}"));
  assert.match(main, /className="uhub-store-action h-7 w-7 flex-shrink-0"[\s\S]*?onClick=/);
});

test('opening mountain browser loads and renders Everything from the supplied product list, including errors and purchase actions', async () => {
  // Quest 25 (2026-12-12): QuadrantsModal lives in its own file now. ~~read from the hub file~~ (out of date)
  const source = await readFile(new URL('features/profile/QuadrantsModal.tsx', root), 'utf8');
  const ast = ts.createSourceFile('hub.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let initializer;
  const tags = new Set();
  const visit = node => {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'QuadrantsModal') initializer = node.initializer;
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const name = node.tagName.getText(ast);
      if (/^[A-Z]\w*$/.test(name)) tags.add(name);
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
  assert.ok(initializer);
  const effects = [];
  const added = [];
  const globals = {
    React: { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }) },
    useState: initial => [initial, () => {}],
    useMemo: callback => callback(),
    useEffect: callback => effects.push(callback),
    addToMainCart: (...args) => added.push(args),
    // Final lag batch (2026-12-12): the store browser preloads other stores and nearby pictures with timers.
    window: { setTimeout: () => 0, clearTimeout: () => {} },
    preloadQueuedImage: () => Promise.resolve(),
    pictureAsset: url => url,
    // 22.082 (MiiiiniPatch): UnionArena#25 lists the unionToken packs (lib/union-tokens.ts).
    fetchUnionTokenPacks: () => Promise.resolve([]), UNIONTOKEN_STORE: 25, packLabel: pack => String(pack.tokens), openQuickBuy: () => {}, LOGIN_REQUEST_EVENT: 'uhub-request-login',
    ...Object.fromEntries([...tags].map(tag => [tag, tag])),
  };
  const compiled = ts.transpileModule(`(${initializer.getText(ast)})`, {
    compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const render = vm.runInNewContext(compiled, globals);
  const products = [
    { id: 1, name: 'Purchase URL', image_url: '/api/uploads/one.png', payment_url: 'https://example.invalid/purchase' },
    { id: 2, name: 'SKU product', image_url: '/api/uploads/two.png', sku_id: '123' },
    { id: 3, name: 'Contact seller', image_url: '/api/uploads/three.png' },
  ];
  let mainLoads = 0;
  let everythingLoads = 0;
  let viewed;
  const props = {
    isOpen: true, stores: Array.from({ length: 31 }, (_, id) => ({ id, number: id })),
    everythingProducts: products, loadingStoreIds: new Set(), storeProductErrors: {},
    loadStoreProducts: id => { assert.equal(id, 0); mainLoads++; },
    loadEverythingProducts: () => everythingLoads++,
    onProductView: product => { viewed = product; },
    user: { id: 4 },
  };
  const findList = node => {
    if (node?.type === 'EverythingProductsList') return node;
    return (node?.props?.children || []).flat(Infinity).map(findList).find(Boolean);
  };
  const list = findList(render(props));
  assert.ok(list);
  assert.equal(list.props.products, products, 'actual Quadrants render must pass fetched products, not a default empty alias');
  effects.forEach(callback => callback());
  assert.equal(mainLoads, 1);
  assert.equal(everythingLoads, 1);
  list.props.onAddToCart(products[0]);
  list.props.onAddToCart(products[1]);
  assert.deepEqual(added.map(([product, loggedIn]) => [product, loggedIn]), [[products[0], true], [products[1], true]], 'Everything 🛒 adds to the Main Cart instead of opening external links');
  assert.equal(viewed, undefined, 'The cart button no longer opens product details');
  const loggedOutList = findList(render({ ...props, user: null }));
  loggedOutList.props.onAddToCart(products[2]);
  assert.deepEqual(added[2], [products[2], false], 'Logged-out visitors are routed to login by addToMainCart');
  const failedList = findList(render({ ...props, everythingProductsError: 'HTTP 500' }));
  assert.equal(failedList.props.error, 'HTTP 500');
  assert.equal(failedList.props.onRetry, props.loadEverythingProducts);
  const closed = render({ ...props, isOpen: false });
  assert.equal(closed, null);
  // Quest 25: the hub (not the stores window file) passes the fetched products in.
  const hubSource = await readFile(new URL('features/profile/MainUhubFeatureV001ForMyProfileModal.tsx', root), 'utf8');
  assert.ok(hubSource.includes('everythingProducts={everythingProducts}'));
});

test('Everything renders a thumbnail per product and white cart/search controls without plus or pretend cart state', async () => {
  const source = await readFile(new URL('features/profile/EverythingProductsList.tsx', root), 'utf8');
  const exports = {};
  // Lag session 5 (13.026): the list draws its first 40 tiles at once and the rest in background steps.
  const React = { createElement: (type, props, ...children) => ({ type, props: { ...props, children } }), useMemo: callback => callback(),
    useState: initial => [initial, () => {}], useEffect: () => {}, startTransition: callback => callback() };
  vm.runInNewContext(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, {
    exports,
    window: { setTimeout: () => 0, clearTimeout: () => {} },
    require(name) {
      if (name === 'react') return React;
      if (name === '../../components/ui/button') return { Button: 'button' };
      if (name === 'lucide-react') return { Search: 'Search', ShoppingCart: 'ShoppingCart', Loader2: 'Loader2' };
      if (name === '../../components/ProductQueuedImage') return { __esModule: true, default: 'ProductQueuedImage' };
      if (name === '../../components/ProductSkeletons') return { __esModule: true, default: 'ProductSkeletons' };
      if (name === '../../lib/internal-cart') return { sellsThroughUnion: p => !p || p.store_type !== 'user' || p.payment_method === 'through_union' }; // 22.061
      throw new Error(`Unexpected import ${name}`);
    },
  });
  const flatten = node => node && typeof node === 'object'
    ? [node, ...(node.props?.children || []).flat(Infinity).flatMap(flatten)] : [];
  const products = Array.from({ length: 80 }, (_, id) => ({ id, name: `Product ${id}`, image_url: `/api/uploads/product-${id}.png` }));
  let viewed;
  let cart;
  const nodes = flatten(exports.default({
    products, onProductView: product => { viewed = product; }, onAddToCart: product => { cart = product; },
  }));
  // ~~80 on the first draw~~ out of date (13.026): 40 on the first draw, the rest follow in steps of 60.
  assert.equal(nodes.filter(node => node.type === 'ProductQueuedImage').length, 40);
  assert.equal(nodes.filter(node => node.type === 'ShoppingCart').length, 40);
  assert.equal(nodes.filter(node => node.type === 'Search').length, 40);
  assert.ok(source.includes('shuffledProducts.slice(0, shownCount)') && source.includes('count + STEP_ROWS'));
  let stopped = 0;
  const cartButton = nodes.find(node => node.props.title === 'Add to cart');
  cartButton.props.onClick({ stopPropagation() { stopped++; } });
  assert.ok(products.includes(cart));
  const viewButton = nodes.find(node => node.props.title === 'View product details' && node.type === 'button');
  viewButton.props.onClick({ stopPropagation() { stopped++; } });
  assert.ok(products.includes(viewed));
  assert.equal(stopped, 2);
  assert.ok(!source.includes('<Plus'));
  assert.ok(!source.includes('setInCart'));
  let retries = 0;
  const failure = flatten(exports.default({ products: [], error: 'HTTP 500', onRetry: () => retries++ }));
  assert.ok(failure.some(node => node.props.role === 'alert'));
  failure.find(node => node.type === 'button').props.onClick();
  assert.equal(retries, 1);
  const loading = flatten(exports.default({ products: [], isLoading: true }));
  // Final lag batch (2026-12-12): loading shows skeletons. ~~aria-label 'Loading products'~~ out of date.
  assert.ok(loading.some(node => node.type === 'ProductSkeletons'));
});

// ~~test('Main Cart helper sends products and carousel entries to the internal cart and routes logged-out visitors to login', …)~~
// (out of date, 22.062 Salem: "Every every every potential customer … must be able to purchase and checkout without logging in."
// Logged-out visitors now get their own guest cart in their browser; the same checks, updated, are below.)
test('Main Cart helper sends products and carousel entries to the internal cart; logged-out visitors get their own browser cart (22.062)', async () => {
  const source = await readFile(new URL('lib/internal-cart.ts', root), 'utf8');
  const guestSource = await readFile(new URL('lib/guest-cart.ts', root), 'utf8');
  const compile = text => ts.transpileModule(text, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const events = [];
  const requests = [];
  const stored = new Map();
  const window = {
    dispatchEvent: event => events.push(event.type), setTimeout: () => 0, clearTimeout: () => {},
    localStorage: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, String(value)), removeItem: key => stored.delete(key) },
  };
  const guestModule = { exports: {} };
  vm.runInNewContext(compile(guestSource), { module: guestModule, exports: guestModule.exports, window });
  const module = { exports: {} };
  const context = {
    module, exports: module.exports,
    require: name => (name === './guest-cart' ? guestModule.exports : name === './woo-cart' ? { openCheckout: () => {} } : { useCallback: f => f, useEffect: () => {}, useState: value => [value, () => {}] }),
    CustomEvent: class { constructor(type) { this.type = type; } },
    window,
    fetch: async (url, init) => {
      requests.push([url, init.method, init.body, init.credentials]);
      const json = url.endsWith('/preview') ? { items: [{ id: -1, unavailable: false, own_sale: false, paused: false }], saved: [] } : {};
      return { ok: true, status: 200, json: async () => json };
    },
  };
  vm.runInNewContext(compile(source), context);
  const cart = module.exports;
  // ~~assert.equal(await cart.addToMainCart({ id: 7 }, false), false); assert.deepEqual([...events], ['uhub-request-login']);~~ (22.062)
  assert.equal(await cart.addToMainCart({ id: 7 }, false), true, 'a logged-out visitor can add to the cart');
  assert.deepEqual([...events], ['uhub-cart-updated']);
  assert.deepEqual(requests.map(r => [r[0], r[1], r[3]]), [['/api/products/cart/preview', 'POST', 'omit']], 'only a check of the item, with no account cookie; nothing saved on the server');
  assert.deepEqual(JSON.parse(stored.get('uhub-guest-cart-v1')), [{ key: -1, product_id: 7, quantity: 1, saved_for_later: false }], 'kept in this browser only');
  requests.length = 0;
  assert.equal(await cart.addToMainCart({ id: 7 }, true), true);
  assert.equal(await cart.addToMainCart({ carousel_item_id: 12 }, true), true);
  assert.deepEqual(requests.map(request => [request[0], request[1], request[2]]), [
    ['/api/products/cart/add', 'POST', '{"product_id":7}'],
    ['/api/products/cart/add', 'POST', '{"carousel_item_id":12}'],
  ]);
  assert.deepEqual([...events].slice(1), ['uhub-cart-updated', 'uhub-cart-updated']);
  assert.equal(JSON.parse(stored.get('uhub-guest-cart-v1')).length, 1, 'a member\'s adds never touch the guest list');
  const carouselProduct = cart.cartEntryToProduct({ product: null, carousel_item_id: 12, name: 'Poster', price: '$12', image_url: '/p.png', sku: 'P12' });
  assert.deepEqual([carouselProduct.carousel_item_id, carouselProduct.price_label, carouselProduct.sku_id], [12, '$12', 'P12']);
  assert.deepEqual(['$69.95', '$1,499.95 BYO Tapestry', '25', 'u24.gov.ua', '', null].map(cart.isCartPriceLabel), [true, true, true, false, false, false]);
});
