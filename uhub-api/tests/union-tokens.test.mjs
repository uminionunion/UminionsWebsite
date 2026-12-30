// README 22.082 (Salem 2026-12-30, V4.01.10 MiiiiniPatch): unionTokens for umiRO, bought in the UnionArena#25 store and spent in the game.
//   The packs are known by their WooCommerce names ("1 -UnionToken" … "100 -UnionToken"); a PAID order puts them in the buyer's inventory
//   (once per line, never for an unpaid order or a guest); a umiRO purchase takes them into the uminionUnionTokenWallet in one transaction;
//   "not enough" offers the next pack size up (3 → 5, 8 → 10, 21 → 25, 90 → 100); every try is logged; unionTokens never become unionDollars.
// Build first: `npm run build` (this runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const dist = file => JSON.stringify(pathToFileURL(path.join(root, 'dist', 'server', ...file.split('/'))).href);
const noComments = text => text.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');

test('22.082: pack names: "N -UnionToken" only, same rule on the site and in WordPress', async () => {
  const c = await import(pathToFileURL(path.join(root, 'dist', 'server', 'store', 'catalog.js')).href);
  for (const [name, n] of [['1 -UnionToken', 1], ['5 -UnionToken', 5], ['10 -UnionToken', 10], ['25 -UnionToken', 25], ['100 -UnionToken', 100], ['100 - UnionTokens', 100], ['1,000 -UnionToken', 1000]]) {
    assert.equal(c.unionTokensFromName(name), n, name);
  }
  for (const name of ['UnionToken', '0 -UnionToken', '20000 -UnionToken', 'Poster 5 -UnionToken', '5 UnionToken', 'Pro- 1 BlackTicket = 1 PixelTicket']) assert.equal(c.unionTokensFromName(name), 0, name);
  assert.equal(c.uniontokensOf({ name: '5 -UnionToken', type: 'simple', uhub_product_id: null }), 5);
  assert.equal(c.uniontokensOf({ name: '5 -UnionToken', type: 'variation', uhub_product_id: null }), 0, 'never a variation');
  assert.equal(c.uniontokensOf({ name: '5 -UnionToken', type: 'simple', uhub_product_id: 7 }), 0, 'never a uHub or seller product');
  const php = await readFile(path.join(repo, 'wp-content', 'themes', 'astra-child', 'inc', 'uminion-store-bridge.php'), 'utf8');
  assert.match(php, /function uminion_store_uniontokens_from_name/);
  assert.match(php, /'uniontokens' => uminion_store_uniontokens_of\(\$product\)/);
  assert.match(php, /uminion_store_uniontokens_of\(\$line\['data'\]\) > 0/, 'unionTokens need a logged-in member at checkout, like PixelTickets');
  const t = await import(pathToFileURL(path.join(root, 'dist', 'server', 'union-tokens.js')).href);
  const packs = [1, 5, 10, 25, 100].map(tokens => ({ tokens }));
  for (const [missing, offered] of [[1, 1], [3, 5], [8, 10], [21, 25], [90, 100], [100, 100], [250, 100]]) assert.equal(t.packFor(packs, missing).tokens, offered, `short ${missing} → pack ${offered}`);
  assert.equal(t.packQuantity({ tokens: 100 }, 250), 3, 'more than the biggest pack: that pack, more than once');
});

test('22.082: unionTokens can never turn into unionDollars', async () => {
  const code = noComments(await readFile(path.join(root, 'server', 'union-tokens.ts'), 'utf8'));
  for (const word of ['WalletLedger', 'UnionDollarLog', 'ledgerRow', 'uniondollars']) assert.ok(!code.includes(word), `union-tokens.ts never touches ${word}`);
  const dollars = noComments(await readFile(path.join(root, 'server', 'store', 'union-dollars.ts'), 'utf8'));
  assert.ok(!/uniontokens/i.test(dollars.replace(/spendOnUnionTokens|umiro-union-tokens|Union Tokens/g, '')), 'union-dollars.ts never reads the unionTokens inventory');
  assert.match(dollars, /export async function spendOnUnionTokens/, 'unionDollars → Union Tokens (the in-game exchange) is still there');
  const routes = noComments(await readFile(path.join(root, 'server', 'store', 'routes.ts'), 'utf8'));
  assert.ok(!/uniontokens\/.*uniondollars|tokens-to-dollars/i.test(routes), 'no route turns tokens into dollars');
});

test('22.082: bought → inventory → spent in umiRO → uminionUnionTokenWallet, with the log and the umiMails', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22082-'));
  const orders = new Map();
  const wp = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const route = new URL(req.url, 'http://wp').searchParams.get('rest_route') || '';
      const asked = JSON.parse(body || '{}');
      res.setHeader('content-type', 'application/json');
      if (route.endsWith('/store/order')) return res.end(JSON.stringify({ ok: true, order: orders.get(Number(asked.id)) || null }));
      res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise(resolve => wp.listen(0, '127.0.0.1', resolve));
  try {
    const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
    const fixture = new Database(path.join(directory, 'database.sqlite'));
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [5, 'ubuyer'], [6, 'uother']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: 'union-tokens-22082-fixture-secret-xx',
      UMINION_WP_INTERNAL: `http://127.0.0.1:${wp.address().port}`, UMINION_STORE_CODE_SECRET: 'x'.repeat(40), UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    for (const [wc, name, price] of [[701, '1 -UnionToken', '1.00'], [705, '5 -UnionToken', '5.00'], [710, '10 -UnionToken', '10.00'], [725, '25 -UnionToken', '25.00'], [799, '100 -UnionToken', '100.00']]) {
      const c = await import(pathToFileURL(path.join(root, 'dist', 'server', 'store', 'catalog.js')).href);
      db.prepare("INSERT INTO WooProducts(wc_id,name,status,price,purchasable,uniontokens,synced_at) VALUES (?,?,'publish',?,1,?,?)").run(wc, name, price, c.unionTokensFromName(name), '2026-12-30T00:00:00.000Z');
    }
    db.close();
    const order = (id, status, buyer, lines) => ({ id, status, is_paid: status === 'processing', currency: 'USD', total: '10.00', total_tax: '0.00', shipping_total: '0', shipping_tax: '0',
      total_refunded: '0', payment_method: 'stripe', uhub_user_id: buyer, date_created: '2026-12-30T10:00:00Z', date_paid: status === 'processing' ? '2026-12-30T10:00:05Z' : null,
      lines: lines.map(([item, name, qty, total, product]) => ({ item_id: item, product_id: product, variation_id: 0, sku: '', name, quantity: qty, total, total_tax: '0', refunded_total: '0', refunded_qty: 0, uhub_product_id: null, seller_user_id: null, pixeltickets: 0 })) });
    orders.set(801, order(801, 'pending', 5, [[1, '5 -UnionToken', 2, '10.00', 705]]));
    orders.set(802, order(802, 'processing', null, [[1, '1 -UnionToken', 1, '1.00', 701]]));
    const script = async code => JSON.parse((await promisify(execFile)(process.execPath, ['--input-type=module', '-e', `
      const { db } = await import(${dist('db.js')});
      const o = await import(${dist('store/orders.js')});
      const t = await import(${dist('union-tokens.js')});
      const out = {};
      ${code}
      process.stdout.write(JSON.stringify(out));
      process.exit(0);`], { cwd: root, env })).stdout);

    // 1. An unpaid order adds nothing; a guest's paid order has nowhere to go (logged as failed, for user id 1 to see).
    let r = await script(`await o.syncOrder(801); await o.syncOrder(802); out.balance = await t.unionTokenBalance(5);
      out.line = await db.selectFrom('StoreOrderLines').select(['kind', 'uniontokens_each']).where('wc_order_id', '=', 801).executeTakeFirst();
      out.guest = await db.selectFrom('UnionTokenLog').selectAll().where('result', '=', 'failed').execute();`);
    assert.equal(r.balance, 0, 'nothing before the order is paid');
    assert.deepEqual(r.line, { kind: 'uniontokens', uniontokens_each: 5 });
    assert.equal(r.guest.length, 1);
    assert.match(r.guest[0].reason, /no uHub account/);

    // 2. Paid: 2 × "5 -UnionToken" = 10 tokens, once (a second nudge adds nothing), with a umiMail to the buyer.
    orders.set(801, { ...orders.get(801), status: 'processing', is_paid: true, date_paid: '2026-12-30T10:01:00Z' });
    r = await script(`await o.syncOrder(801); await o.syncOrder(801); await o.deliverPaidOrder(801); out.balance = await t.unionTokenBalance(5);
      out.mail = await db.selectFrom('UmiMailMessages').select(['subject']).where('subject', 'like', '%unionToken%').execute().catch(() => []);
      out.bought = await db.selectFrom('UnionTokenLog').selectAll().where('source', '=', 'woocommerce').where('result', '=', 'paid').execute();`);
    assert.equal(r.balance, 10, '10 unionTokens in the inventory');
    assert.equal(r.bought.length, 1, 'logged once');
    assert.equal(r.bought[0].balance_after, 10);

    // 3. A character slot for 1 token, then a race change for 100 (refused: 9 left), then "short" offers the next pack up.
    r = await script(`
      out.slot = await t.spendUnionTokens(5, { tokens: 1, what: 'Character slot 3', world: 'salem', request_key: 'slot-salem-1', character: 'Tester' });
      out.again = await t.spendUnionTokens(5, { tokens: 1, what: 'Character slot 3', world: 'salem', request_key: 'slot-salem-1', character: 'Tester' });
      out.mirror = await t.spendUnionTokens(5, { tokens: 100, what: 'Race change at the Union Mirror', world: 'salem', request_key: 'mirror-salem-1' });
      out.short = await t.spendUnionTokens(5, { tokens: 100, have: 9, what: 'Race change at the Union Mirror', world: 'salem', request_key: 'short-salem-1', source: 'short' });
      out.short3 = await t.spendUnionTokens(6, { tokens: 3, have: 0, what: 'test', world: 'loki', request_key: 'short-loki-1', source: 'short' });
      out.short8 = await t.spendUnionTokens(6, { tokens: 8, have: 0, what: 'test', world: 'loki', request_key: 'short-loki-2', source: 'short' });
      out.short21 = await t.spendUnionTokens(6, { tokens: 21, have: 0, what: 'test', world: 'odin', request_key: 'short-odin-1', source: 'short' });
      out.game = await t.spendUnionTokens(5, { tokens: 1, what: 'Character slot 2', world: 'loki', request_key: 'slot-loki-1', source: 'game' });
      out.bad = await t.spendUnionTokens(5, { tokens: -5, what: 'x', world: 'salem', request_key: 'bad-key-1' });
      out.balance = await t.unionTokenBalance(5);
      out.report = await t.walletReport();
      out.mails = await db.selectFrom('UmiMailQueue').select(['subject', 'to_user_id']).execute();`);
    assert.equal(r.slot.result, 'paid');
    assert.equal(r.slot.balance, 9);
    assert.equal(r.again.result, 'again', 'the same purchase never counts twice');
    assert.equal(r.mirror.result, 'refused');
    assert.match(r.mirror.error, /100 unionTokens and you have 9/);
    assert.equal(r.short.pack.tokens, 100, 'short 91 → the 100 pack');
    assert.equal(r.short3.pack.tokens, 5, 'costs 3 → offers 5');
    assert.equal(r.short8.pack.tokens, 10, 'costs 8 → offers 10');
    assert.equal(r.short21.pack.tokens, 25, 'costs 21 → offers 25');
    assert.equal(r.game.result, 'paid', 'tokens the game held are recorded too');
    assert.equal(r.bad.result, 'refused');
    assert.equal(r.balance, 9, 'the in-game purchase took nothing from the website');
    assert.equal(r.report.name, 'uminionUnionTokenWallet');
    assert.equal(r.report.wallet.tokens, 2, '1 from the website + 1 from the game');
    assert.equal(r.report.wallet.purchases, 2);
    assert.equal(r.report.heldByMembers, 9);
    const count = (source, result) => r.report.counts.find(c => c.source === source && c.result === result)?.count || 0;
    assert.equal(count('umiro-website', 'paid'), 1);
    assert.equal(count('umiro-website', 'refused'), 1, 'a refused purchase is logged with why');
    assert.equal(count('umiro-short', 'short'), 4, 'every "not enough" is logged');
    assert.equal(count('umiro-website', 'failed'), 1, 'a purchase the website could not read is logged');
    assert.ok(r.report.triedPeople >= 2, 'how many people tried');
    assert.ok(r.mails.some(m => m.to_user_id === 5 && /umiRO purchase: Character slot 3/.test(m.subject)), 'umiMail to the buyer');
    assert.ok(r.mails.some(m => m.to_user_id === 1 && /umiRO purchase: 1 unionToken from ubuyer/.test(m.subject)), 'umiMail to user id 1');
    assert.ok(r.mails.some(m => m.to_user_id === 5 && /10 unionTokens added/.test(m.subject)), 'umiMail when the pack was bought');

    // 4. A refunded pack takes back what is still there (9 of 10; the spent token stays spent).
    orders.set(801, { ...orders.get(801), status: 'refunded', is_paid: true, total_refunded: '10.00', lines: orders.get(801).lines.map(l => ({ ...l, refunded_total: '-10.00', refunded_qty: 2 })) });
    r = await script(`await o.syncOrder(801); out.balance = await t.unionTokenBalance(5);
      out.refund = await db.selectFrom('UnionTokenLog').selectAll().where('result', '=', 'refunded').execute();`);
    assert.equal(r.balance, 0);
    assert.equal(r.refund.length, 1);
  } finally {
    wp.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test('22.082: the routes: packs are public, the balance and spending need the member, the wallet is user id 1 only', async () => {
  const code = await readFile(path.join(root, 'server', 'union-tokens.ts'), 'utf8');
  assert.match(code, /unionTokensRouter\.get\('\/api\/uniontokens\/packs', async/);
  assert.match(code, /unionTokensRouter\.get\('\/api\/uniontokens', requireAuth,/);
  assert.match(code, /unionTokensRouter\.post\('\/api\/uniontokens\/umiro-spend', requireAuth,/);
  assert.match(code, /unionTokensRouter\.get\('\/api\/uniontokens\/admin\/wallet', requireAuth, userOne,/);
  const index = await readFile(path.join(root, 'server', 'index.ts'), 'utf8');
  assert.match(index, /app\.use\(unionTokensRouter\)/);
});

test('22.082: the pages: UnionArena#25 lists the packs, the umiRO window opens the next pack up, Admin Hub shows the wallet', async () => {
  const src = file => readFile(path.join(repo, 'includes', 'uhub', 'src', ...file.split('/')), 'utf8');
  const quad = await src('features/profile/QuadrantsModal.tsx');
  assert.match(quad, /store\.number === UNIONTOKEN_STORE && tokenPacks\.map\(pack =>/, 'the packs are UnionArena#25\'s products');
  assert.match(quad, /openQuickBuy\(\{ wcId: pack\.wc_id/, 'buying one opens the checkout panel');
  assert.match(quad, /if \(!user\) \{ window\.dispatchEvent\(new CustomEvent\(LOGIN_REQUEST_EVENT\)\); return; \}/, 'members only');
  const lib = await src('lib/union-tokens.ts');
  assert.match(lib, /sorted\.find\(p => p\.tokens >= missing\) \|\| sorted\[sorted\.length - 1\]/, 'the next pack size up');
  const game = await src('features/umiro/UmiroGame.tsx');
  assert.match(game, /data\.type === 'umiro:buy-tokens'/);
  assert.match(game, /void offerUnionTokens\(data\.tokens\)/);
  assert.match(game, /behindCheckout \? 'z-\[2147482000\]' : 'z-\[2147483647\]'/, 'the window steps behind the checkout panel');
  // C: "Athena's episode:" in the space under "Chapter 1, Episode 1"; the bottom-right box is gone.
  assert.match(game, /<div className="min-w-0" data-umiro-athena-group="latest">\{episodeBox\}<\/div>/);
  assert.match(game, /episodeBox=\{account\?\.athena \? <AthenaEpisodeBox/);
  assert.equal((game.match(/data-umiro-athena-episode-box/g) || []).length, 1, 'one episode box only');
  assert.ok(!/ml-auto flex flex-none flex-col items-end gap-1 text-right text-gray-300" data-umiro-athena-episode-box/.test(game), 'not at the bottom right any more');
  const admin = await src('features/store/StoreAdminPanel.tsx');
  assert.match(admin, /\['tokens', 'unionTokens'\]/);
  assert.match(admin, /api\('\/api\/uniontokens\/admin\/wallet'\)/);
  const checkout = await src('features/store/CheckoutPanel.tsx');
  assert.match(checkout, /new CustomEvent\(CHECKOUT_CLOSED_EVENT\)/);
  const page = await readFile(path.join(repo, 'umiro', 'client', 'play', 'umiro.html'), 'utf8');
  assert.match(page, /buyTokens: function \(missing\)/);
  const ui = await readFile(path.join(repo, 'umiro', 'client', 'robrowser', 'patch-umiro-ui.mjs'), 'utf8');
  assert.match(ui, /UMIRO_BUY_LINE = \/\^\\s\*\\\[umiRO buy \(\\d\{1,5\}\)\\\]\\s\*\$\//);
  const npc = await readFile(path.join(repo, 'umiro', 'rathena', 'npc', 'umiro_tokens.txt'), 'utf8');
  assert.match(npc, /mes "\[umiRO buy " \+ \(\.@price - \.@bag - \.@web\) \+ "\]";/);
  assert.match(await readFile(path.join(repo, 'umiro', 'rathena', 'npc', 'salem', 'salem_skin.txt'), 'utf8'), /callfunc\("F_UmiPayTokens", 100, /, 'the Mirror costs 100');
  assert.match(await readFile(path.join(repo, 'umiro', 'rathena', 'npc', 'umiro_char_slots.txt'), 'utf8'), /function\tscript\tF_UmiSlotPrice\t\{\n(?:\/\/[^\n]*\n)*\treturn 1;/, 'slots cost 1');
});
