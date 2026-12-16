// README 22.021–22.025 (v3.6.01 miniPatch, Salem 2026-12-16), against a running API and a stand-in WordPress/WooCommerce:
//   1. "Send the rest to WooCommerce" (user id 1 only): new 2026_ SKUs (unique), exact-name joins (taking the WooCommerce SKU, or both getting the
//      new one), products with an unknown SKU sent as they are, the trash left alone, a name shared by two WooCommerce products not joined,
//      and missing WooCommerce pictures filled from the uHub picture.
//   2. The WooCommerce item editor (user id 1 only): list + filters, live detail, refused edits (bad SKU, a SKU another product has, sale >= price),
//      a saved edit (name, SKU, slug, prices, shipping, a new main picture as a real upload) reaches WooCommerce and the linked uHub product.
//   3. Chat: a member who turns on "Post Anonymously?" leaves Users Online and is counted in "Anonymous Ppl" (raw Socket.IO over WebSocket).
// Build first: `npm run build` (the test runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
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
const SECRET = 'minipatch-36001-fixture-secret-that-is-long-enough';
const dist = file => pathToFileURL(path.join(root, 'dist', 'server', file)).href;
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A tiny in-memory WooCommerce that answers the same store routes as inc/uminion-store-bridge.php. */
function fakeWooCommerce() {
  const products = new Map();
  const calls = [];
  let next = 500;
  const item = p => ({
    id: p.id, parent_id: 0, type: p.type || 'simple', sku: p.sku || '', name: p.name, status: p.status || 'publish', price: p.sale_price || p.regular_price || '',
    regular_price: p.regular_price || '', sale_price: p.sale_price || '', stock_status: 'instock', stock_quantity: null, purchasable: true, virtual: false,
    permalink: `http://shop.test/product/${p.slug}/`, image: p.images[0]?.url || null, categories: [], attributes: null,
    uhub_product_id: p.uhub_product_id || null, pixeltickets: 0,
  });
  const detail = p => ({
    id: p.id, type: p.type || 'simple', status: p.status || 'publish', name: p.name, slug: p.slug, sku: p.sku || '', permalink: `http://shop.test/product/${p.slug}/`,
    description: p.description || '', short_description: p.short_description || '', regular_price: p.regular_price || '', sale_price: p.sale_price || '',
    price: p.sale_price || p.regular_price || '', price_editable: true, weight: p.weight || '', length: p.length || '', width: p.width || '', height: p.height || '',
    shipping_class: p.shipping_class || '', shipping_classes: [{ slug: 'small-box', name: 'Small box' }], virtual: false, weight_unit: 'lbs', dimension_unit: 'in',
    managed: !!p.managed, images: p.images.map((image, i) => ({ id: image.id, url: image.url, main: i === 0 })),
  });
  const add = fields => {
    const id = fields.id || (next += 1);
    products.set(id, { id, slug: String(fields.name).toLowerCase().replace(/[^a-z0-9]+/g, '-'), images: [], ...fields });
    return products.get(id);
  };
  let imageId = 9000;
  const picture = url => ({ id: (imageId += 1), url: `http://shop.test/wp-content/uploads/${path.basename(String(url))}`, source: url });
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      const route = (new URL(req.url, 'http://x').searchParams.get('rest_route') || '').replace('/uminion/v1/store/', '');
      const body = JSON.parse(raw || '{}');
      calls.push({ route, body, code: !!req.headers['x-uminion-store-code'] });
      const send = (status, answer) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(answer));
      const bySku = sku => [...products.values()].find(p => p.sku && p.sku.toLowerCase() === String(sku).toLowerCase());
      if (route === 'catalog') return send(200, { ok: true, items: [...products.values()].map(item), more: false });
      if (route === 'product-upsert') {
        let p = bySku(body.sku);
        if (p && !p.managed) return send(200, { ok: true, id: p.id, managed: false, created: false, status: p.status || 'publish' });
        const created = !p;
        if (!p) p = add({ name: body.name, sku: body.sku, managed: true });
        Object.assign(p, { name: body.name, regular_price: String(body.price ?? ''), description: body.description, status: body.status, uhub_product_id: body.uhub_product_id });
        if (body.image_url && !p.images.length) p.images.push(picture(body.image_url));
        return send(200, { ok: true, id: p.id, managed: true, created, status: p.status });
      }
      const p = products.get(Number(body.wc_id));
      if (!p) return send(404, { ok: false, error: 'No such product in WooCommerce (or it is in the trash).' });
      if (route === 'product-get') return send(200, { ok: true, product: detail(p), item: item(p) });
      if (route === 'product-set-sku') {
        if (p.sku) return send(409, { ok: false, error: 'That WooCommerce product already has a SKU.' });
        p.sku = body.sku; p.uhub_product_id = body.uhub_product_id;
        return send(200, { ok: true, item: item(p) });
      }
      if (route === 'product-picture') {
        if (p.images.length) return send(200, { ok: true, result: 'has-picture', item: item(p) });
        p.images.push(picture(body.image_url));
        return send(200, { ok: true, result: 'set', item: item(p) });
      }
      if (route === 'product-edit') {
        const pictures = {};
        for (const field of ['name', 'slug', 'sku', 'description', 'short_description', 'regular_price', 'sale_price', 'weight', 'length', 'width', 'height', 'shipping_class']) {
          if (body[field] !== undefined) p[field] = body[field];
        }
        if (body.main_image_url) { p.images.unshift(picture(body.main_image_url)); pictures[body.main_image_url] = 'set'; }
        return send(200, { ok: true, product: detail(p), item: item(p), pictures });
      }
      return send(404, { ok: false, error: 'Unknown store route' });
    });
  });
  return { server, products, calls, add };
}

/** Socket.IO (protocol 5) over a plain WebSocket: enough to join a room and read events. */
function chatClient(base, token) {
  const events = [];
  const ws = new WebSocket(`${base.replace('http', 'ws')}/socket.io/?EIO=4&transport=websocket`);
  let ready;
  const connected = new Promise(resolve => { ready = resolve; });
  ws.addEventListener('message', ({ data }) => {
    const text = String(data);
    if (text.startsWith('0')) ws.send(`40${JSON.stringify(token ? { token } : {})}`);
    else if (text === '2') ws.send('3');
    else if (text.startsWith('40')) ready();
    else if (text.startsWith('42')) events.push(JSON.parse(text.slice(2)));
  });
  return {
    events, connected,
    emit: (...args) => ws.send(`42${JSON.stringify(args)}`),
    last: name => [...events].reverse().find(e => e[0] === name)?.[1],
    close: () => ws.close(),
  };
}
const waitFor = async (check, what) => {
  for (let i = 0; i < 80; i += 1) { if (check()) return; await sleep(100); }
  assert.fail(`timed out waiting for ${what}`);
};

test('v3.6.01 miniPatch against a running API: Send the rest, the WooCommerce editor, the anonymous chat count', { timeout: 240000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-minipatch-'));
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  const woo = fakeWooCommerce();
  let child;
  let errors = '';
  const clients = [];
  try {
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [2, 'umember']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();
    await new Promise(resolve => woo.server.listen(0, '127.0.0.1', resolve));
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET, UMINION_STORE_SYNC: 'off',
      UMINION_WP_INTERNAL: `http://127.0.0.1:${woo.server.address().port}` };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    db.prepare('UPDATE users SET is_high_high_high_admin = 1 WHERE id = 1').run();
    const product = (name, fields = {}) => db.prepare(`INSERT INTO MainHubUpgradeV001ForProducts (name, price, image_url, store_type, store_id, user_id, sku_id, is_in_trash)
      VALUES (@name, @price, @image_url, @store_type, @store_id, @user_id, @sku_id, @is_in_trash)`).run({
      name, price: 10, image_url: null, store_type: 'main', store_id: 6, user_id: 1, sku_id: null, is_in_trash: 0, ...fields }).lastInsertRowid;
    const ids = {
      joinNoSku: product('Sister Union #06 Tee'),
      joinWithSku: product('Union  Mug'),
      newOne: product('Brand New Hat', { image_url: '/api/uploads/hat.png' }),
      newTwin: product('Brand New Hat!'),
      keepsSku: product('Old Poster', { sku_id: 'OLD-SKU-1' }),
      trashed: product('Thrown Away', { is_in_trash: 1 }),
      fillPicture: product('Linked Scarf', { sku_id: 'SCARF-1', image_url: '/includesUserPictures/scarf.webp' }),
      twoWooTwins: product('Twin Name'),
    };
    db.close();
    woo.add({ id: 101, name: 'Sister Union #06 Tee' });                  // no SKU → both get a new 2026_ SKU
    woo.add({ id: 102, name: 'Union Mug', sku: 'MUG-01' });              // has a SKU → the uHub product takes it
    woo.add({ id: 103, name: 'Linked Scarf', sku: 'SCARF-1' });          // linked, no picture
    woo.add({ id: 104, name: 'Twin Name' });                             // two WooCommerce products with this name: no join
    woo.add({ id: 105, name: 'Twin Name' });
    woo.add({ id: 106, name: 'Taken Elsewhere', sku: 'TAKEN-9' });

    child = spawn(process.execPath, ['--input-type=module', '-e', `const {startServer}=await import(${JSON.stringify(dist('index.js'))}); await startServer(${apiPort});`],
      { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr.on('data', chunk => { errors = (errors + chunk.toString()).slice(-16000); });
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`API startup timed out: ${output}\n${errors}`)), 45000);
      child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-8000); if (output.includes('API Server running')) { clearTimeout(timer); resolve(); } });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${errors}`)); });
    });
    const base = `http://127.0.0.1:${apiPort}`;
    const tokenFor = userId => jwt.sign({ userId, username: userId === 1 ? 'uadmin' : 'umember', tv: 0 }, SECRET, { expiresIn: '1h' });
    const call = (pathname, { user, method = 'GET', body, form } = {}) => fetch(base + pathname, {
      method,
      headers: { ...(user ? { Cookie: `token=${tokenFor(user)}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' ? { Origin: base } : {}) },
      body: form || (body ? JSON.stringify(body) : undefined),
    });

    // ---- 1. Send the rest ----
    assert.equal((await call('/api/store/admin/send-rest')).status, 401);
    assert.equal((await call('/api/store/admin/send-rest', { user: 2 })).status, 403, 'a member: no');
    assert.equal((await call('/api/store/admin/send-rest', { user: 2, method: 'POST' })).status, 403);
    assert.equal((await call('/api/store/admin/sync-now', { user: 1, method: 'POST' })).status, 200);
    const preview = (await (await call('/api/store/admin/send-rest', { user: 1 })).json()).preview;
    assert.deepEqual([preview.joins, preview.newSkus, preview.sendWithSku], [2, 3, 1], JSON.stringify(preview));
    assert.equal(preview.picturesMissing, 1, 'the linked scarf has no WooCommerce picture');
    assert.equal((await call('/api/store/admin/send-rest', { user: 1, method: 'POST' })).status, 200);
    let job;
    for (let i = 0; i < 100; i += 1) { job = (await (await call('/api/store/admin/send-rest', { user: 1 })).json()).job; if (!job.running) break; await sleep(150); }
    assert.equal(job.running, false);
    assert.equal(job.step, 'Done', JSON.stringify(job));
    assert.deepEqual([job.joined, job.created, job.sentWithSku, job.pictures, job.failed], [2, 3, 1, 1, 0], JSON.stringify(job));
    assert.ok(woo.calls.every(c => c.code), 'every WordPress call carries a one-time code');

    const read = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    const row = id => read.prepare('SELECT * FROM MainHubUpgradeV001ForProducts WHERE id = ?').get(id);
    assert.equal(row(ids.joinNoSku).sku_id, '2026_SisterUnion06Tee');
    assert.equal(woo.products.get(101).sku, '2026_SisterUnion06Tee', 'the WooCommerce twin got the same new SKU');
    assert.equal(row(ids.joinNoSku).wc_product_id, 101);
    assert.equal(row(ids.joinWithSku).sku_id, 'MUG-01', 'joined by name (double space ignored), took the WooCommerce SKU');
    assert.equal(row(ids.joinWithSku).wc_product_id, 102);
    assert.equal(row(ids.newOne).sku_id, '2026_BrandNewHat');
    assert.equal(row(ids.newTwin).sku_id, '2026_BrandNewHat_2', 'the same name gets a different SKU');
    assert.equal(row(ids.twoWooTwins).sku_id, '2026_TwinName', 'two WooCommerce products with this name: a new product instead of a guess');
    assert.equal(woo.products.get(104).sku || '', '');
    assert.equal(row(ids.trashed).sku_id, null, 'the trash is left alone');
    assert.equal(row(ids.keepsSku).sku_id, 'OLD-SKU-1');
    for (const id of [ids.newOne, ids.newTwin, ids.twoWooTwins, ids.keepsSku]) {
      assert.ok(row(id).wc_product_id, `product ${id} is in WooCommerce now`);
      assert.equal(row(id).woo_status, 'linked');
    }
    const hat = [...woo.products.values()].find(p => p.sku === '2026_BrandNewHat');
    assert.equal(hat.images[0]?.source, '/api/uploads/hat.png', 'a new product brings its picture');
    assert.equal(woo.products.get(103).images[0]?.source, '/includesUserPictures/scarf.webp', 'a missing picture was filled from the uHub');
    assert.equal(woo.calls.filter(c => c.route === 'product-picture').length, 1, 'only products with no picture are asked');
    read.close();
    const again = (await (await call('/api/store/admin/send-rest', { user: 1 })).json()).preview;
    assert.deepEqual([again.joins, again.newSkus, again.sendWithSku, again.picturesMissing], [0, 0, 0, 0], 'nothing left to send');

    // ---- 2. The editor ----
    assert.equal((await call('/api/store/admin/woo-items', { user: 2 })).status, 403);
    const list2026 = await (await call('/api/store/admin/woo-items?only=2026', { user: 1 })).json();
    assert.deepEqual(list2026.items.map(i => i.sku).sort(), ['2026_BrandNewHat', '2026_BrandNewHat_2', '2026_SisterUnion06Tee', '2026_TwinName']);
    const unlinked = await (await call('/api/store/admin/woo-items?only=unlinked', { user: 1 })).json();
    assert.deepEqual(unlinked.items.map(i => i.wc_id).sort(), [104, 105, 106]);
    const searched = await (await call('/api/store/admin/woo-items?q=mug', { user: 1 })).json();
    assert.equal(searched.total, 1);
    const detail = await (await call('/api/store/admin/woo-items/101', { user: 1 })).json();
    assert.equal(detail.product.sku, '2026_SisterUnion06Tee');
    assert.equal(detail.uhub.id, ids.joinNoSku);

    const edit = async (fields, files = {}) => {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.append(key, value);
      for (const [key, [bytes, name]] of Object.entries(files)) form.append(key, new Blob([bytes], { type: 'image/png' }), name);
      return call('/api/store/admin/woo-items/101', { user: 1, method: 'POST', form });
    };
    assert.equal((await edit({ sku: 'bad sku!' })).status, 400);
    assert.match(await (await edit({ sku: 'TAKEN-9' })).text(), /another WooCommerce product/);
    assert.match(await (await edit({ sku: 'MUG-01' })).text(), /another uHub product/);
    assert.match(await (await edit({ regular_price: '10', sale_price: '12' })).text(), /lower than the regular price/);
    assert.equal((await edit({ slug: 'Not A Slug!' })).status, 400);
    assert.equal((await call('/api/store/admin/woo-items/101', { user: 2, method: 'POST', form: new FormData() })).status, 403);
    const sharp = (await import('sharp')).default;
    const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#2a6' } }).png().toBuffer();
    const saved = await edit({
      name: 'Sister Union #06 T-Shirt', sku: 'SU06-TEE', slug: 'sister-union-06-t-shirt', regular_price: '24.50', sale_price: '19.99',
      weight: '0.4', length: '10', width: '8', height: '1', shipping_class: 'small-box', description: '<p>Soft cotton.</p>',
    }, { main_picture: [png, 'tee.png'] });
    assert.equal(saved.status, 200, await saved.clone().text());
    const savedBody = await saved.json();
    const p101 = woo.products.get(101);
    assert.deepEqual([p101.name, p101.sku, p101.slug, p101.regular_price, p101.sale_price, p101.weight, p101.shipping_class],
      ['Sister Union #06 T-Shirt', 'SU06-TEE', 'sister-union-06-t-shirt', '24.50', '19.99', '0.4', 'small-box']);
    assert.match(p101.images[0].source, /^\/api\/uploads\/woo-101-.+\.png$/, 'the upload is kept by the uHub and handed to WordPress by its address');
    // (outside production the API does not serve /api/uploads itself, so look for the file where it serves it from)
    assert.ok(existsSync(path.join(directory, 'uploads', path.basename(p101.images[0].source))), 'the uploaded picture is kept where /api/uploads serves it');
    const after = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    const linked = after.prepare('SELECT * FROM MainHubUpgradeV001ForProducts WHERE id = ?').get(ids.joinNoSku);
    const mirror = after.prepare('SELECT * FROM WooProducts WHERE wc_id = 101').get();
    after.close();
    assert.deepEqual([linked.name, linked.sku_id, linked.price, linked.description, linked.image_url],
      ['Sister Union #06 T-Shirt', 'SU06-TEE', 24.5, 'Soft cotton.', p101.images[0].source], 'the linked uHub product follows');
    assert.equal(linked.wc_product_id, 101, 'still linked after the SKU change');
    assert.equal(mirror.sku, 'SU06-TEE');
    assert.equal(savedBody.uhub.id, ids.joinNoSku);

    // ---- 3. Chat: anonymous people leave Users Online and are counted ----
    const room = 'SisterUnion001NewEngland-chatroom-1';
    const member = chatClient(base, tokenFor(2));
    const visitor = chatClient(base, null);
    clients.push(member, visitor);
    await Promise.all([member.connected, visitor.connected]);
    member.emit('joinRoom', room);
    await waitFor(() => member.last('updateAnonymousCount'), 'the first count');
    visitor.emit('joinRoom', room);
    await waitFor(() => member.last('updateAnonymousCount')?.count === 1, 'the visitor counted');
    assert.deepEqual(member.last('updateUserList').map(u => u.username), ['umember'], 'the logged-out visitor is not listed by name');
    member.emit('chatAnonymous', true);
    await waitFor(() => visitor.last('updateAnonymousCount')?.count === 2, 'the member counted as anonymous');
    assert.deepEqual(visitor.last('updateUserList'), [], 'the anonymous member left Users Online');
    assert.equal(visitor.last('updateAnonymousCount').room, room);
    member.emit('chatAnonymous', false);
    await waitFor(() => visitor.last('updateAnonymousCount')?.count === 1, 'back to named');
    assert.deepEqual(visitor.last('updateUserList').map(u => u.username), ['umember']);
    visitor.emit('chatAnonymous', true); // a logged-out visitor is always anonymous; the switch changes nothing for them
    member.emit('sendMessage', { room, content: 'hello', isAnonymous: true }); // an older page only says it when posting
    await waitFor(() => visitor.last('updateAnonymousCount')?.count === 2, 'posting anonymously counts too');
    assert.deepEqual(visitor.last('updateUserList'), []);
  } finally {
    for (const client of clients) client.close();
    child?.kill();
    await new Promise(resolve => woo.server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
