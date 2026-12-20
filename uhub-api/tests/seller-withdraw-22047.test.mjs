// README 22.047 + 23.4 (Salem, 2026-12-19): the seller's SellerAccount and Withdraw, with NO approval step.
//   Bought&NotYetShipped (counted from UnionWallet's ledger) / waiting for approval / Approved to cash out / on its way / paid out.
//   Withdraw is OFF until Stripe Connect is set up (Salem E: no send by hand): the server refuses every withdrawal and says so.
//   The money rules behind it ($100.00 or more, once a week, held at once, one press = one withdrawal, oldest sale first, the ledger adds
//   up) are tested by switching WITHDRAW_READY on inside a separate process, the way Stripe Connect will. Crypto is ready but off (Salem F):
//   only its address checks are tested. No Venmo / Cash App.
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
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const src = file => readFile(path.join(repo, 'includes', 'uhub', 'src', file), 'utf8');
const SECRET = 'seller-withdraw-22047-fixture-secret-long-x';
const noComments = text => text.replace(/\/\/[^\n]*|\{\/\*[\s\S]*?\*\/\}|\/\*[\s\S]*?\*\//g, '');
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

const TRON = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';           // a real, valid Tron address (checksum ok)

/** Throwaway databases with paid member sales: seller 5 has 970 not shipped, 1,940 shipped waiting, 9,700 + 48,500 approved; seller 8 has a
 *  sale whose payment is NOT in UnionWallet's ledger yet (so Bought&NotYetShipped must not count it). */
async function makeFixture(directory, env) {
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
  seed.close();
  for (const [id, name] of [[1, 'uadmin'], [5, 'useller'], [6, 'ubuyer'], [7, 'uother'], [8, 'unotheld']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
  fixture.close();
  await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
  const db = new Database(path.join(directory, 'database.sqlite'));
  const retain = '2099-01-01T00:00:00.000Z';
  let order = 100;
  const sale = (seller, sellerCents, state, approvedAt) => {
    order += 1;
    const gross = Math.round(sellerCents / 0.97);
    db.prepare('INSERT INTO StoreOrders(wc_order_id,status,is_paid,currency,total_cents,synced_at,retain_until,buyer_user_id) VALUES (?,?,?,?,?,?,?,?)')
      .run(order, 'processing', 1, 'USD', gross, retain, retain, 6);
    db.prepare('INSERT INTO StoreOrderLines(wc_order_id,wc_item_id,name,quantity,line_cents,kind,seller_user_id) VALUES (?,?,?,?,?,?,?)').run(order, 1, `Item ${order}`, 1, gross, 'seller', seller);
    return Number(db.prepare('INSERT INTO SellerEscrow(wc_order_id,wc_item_id,seller_user_id,gross_cents,seller_cents,union_cents,state,approved_at,retain_until) VALUES (?,?,?,?,?,?,?,?,?)')
      .run(order, 1, seller, gross, sellerCents, gross - sellerCents, state, approvedAt, retain).lastInsertRowid);
  };
  const ids = {
    e1: sale(5, 970, 'awaiting_shipment', null), e2: sale(5, 1940, 'shipped_proof_submitted', null),
    e3: sale(5, 9700, 'admin_approved', '2026-12-01T10:00:00.000Z'), e4: sale(5, 48500, 'admin_approved', '2026-12-02T10:00:00.000Z'),
  };
  const unsettled = sale(8, 5000, 'awaiting_shipment', null); // test 1 never settles it: nothing in the ledger for it
  return { db, ids, unsettled };
}
const run = (code, env) => promisify(execFile)(process.execPath, ['--input-type=module', '-e', code], { cwd: root, env, maxBuffer: 4 * 1024 * 1024 });
const distUrl = file => JSON.stringify(pathToFileURL(path.join(root, 'dist', 'server', ...file.split('/'))).href);

test('22.047: SellerAccount numbers from the ledger, Withdraw off until Stripe Connect, no hand-send routes (real server)', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22047-'));
  let child;
  let errors = '';
  try {
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    const { db, ids } = await makeFixture(directory, env);
    const columns = db.prepare('PRAGMA table_info(SellerWithdrawals)').all().map(c => c.name);
    assert.ok(!columns.includes('handle'), 'no Venmo / Cash App handle column');
    for (const c of ['crypto_asset', 'crypto_network', 'crypto_address', 'fee_cents']) assert.ok(columns.includes(c), c);
    // Settles seller 5's sales only; seller 8's sale stays out of the ledger on purpose (so the whole-site money check would flag it).
    await run(`const w = await import(${distUrl('store/wallet.js')}); for (const id of ${JSON.stringify(Object.values(ids))}) await w.settleEscrowLedger(id); process.exit(0);`, env);
    const apiPort = await freePort();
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
    const tokenFor = userId => jwt.sign({ userId, username: `u${userId}`, tv: 0 }, SECRET, { expiresIn: '1h' });
    const call = (pathname, { user, method = 'GET', body } = {}) => fetch(base + pathname, {
      method, headers: { Cookie: `token=${tokenFor(user)}`, Origin: base, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    });
    const account = async (user = 5) => (await call('/api/store/seller-account', { user })).json();
    const withdraw = (body, user = 5) => call('/api/store/seller-account/withdraw', { user, method: 'POST', body });

    let a = await account();
    assert.equal(a.not_yet_shipped_cents, 970, 'Bought&NotYetShipped (the 97% of what UnionWallet holds for that sale)');
    assert.equal(a.awaiting_approval_cents, 1940, 'shipped, waiting for approval');
    assert.equal(a.held_in_union_wallet_cents, Math.round(970 / 0.97) + Math.round(1940 / 0.97), 'the buyers\' whole payments, held in UnionWallet');
    assert.equal(a.available_cents, 58200, 'Approved to cash out');
    assert.equal(a.min_withdraw_cents, 10000, '$100.00 is the smallest withdrawal');
    assert.equal(a.withdrawals_per_week, 1);
    assert.equal(a.withdraw_ready, false, 'Withdraw is off until Stripe Connect');
    assert.deepEqual(a.methods, ['bank', 'card'], 'no Venmo / Cash App, crypto switched off');
    assert.equal(a.crypto, undefined, 'crypto is not offered at all');
    assert.equal((await account(8)).not_yet_shipped_cents, 0, 'a sale not in the ledger is not counted');

    for (const gone of ['venmo', 'cashapp', 'paypal', 'crypto']) assert.equal((await withdraw({ amount_cents: 10000, method: gone, request_key: 'key-00000001' })).status, 400, `${gone} is not a way`);
    assert.equal((await withdraw({ amount_cents: 9999, method: 'bank', request_key: 'key-00000001' })).status, 400, 'below $100.00');
    const answer = await withdraw({ amount_cents: 20000, method: 'bank', request_key: 'key-00000001' });
    assert.equal(answer.status, 409);
    assert.match((await answer.json()).error, /connecting Stripe/, 'says it waits for Stripe Connect');
    assert.equal(db.prepare('SELECT count(*) AS n FROM SellerWithdrawals').get().n, 0, 'nothing was held or saved');
    assert.equal((await call('/api/store/admin/withdrawals/1/sent', { user: 1, method: 'POST', body: { reference: 'x' } })).status, 404, 'no hand-send route');
    assert.equal((await call('/api/store/admin/withdrawals/1/return', { user: 1, method: 'POST', body: { reason: 'x' } })).status, 404, 'no hand-return route');
    assert.deepEqual((await (await call('/api/store/admin/withdrawals', { user: 1 })).json()).withdrawals, [], 'the list can be read');
    db.close();
  } finally {
    if (child) child.kill();
    await rm(directory, { recursive: true, force: true });
  }
});

test('22.047: the money rules behind Withdraw, with Stripe Connect switched on in a separate process ($100, once a week, held, oldest sale first, ledger adds up)', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22047b-'));
  try {
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    const { db, ids, unsettled } = await makeFixture(directory, env);
    db.close();
    const all = [...Object.values(ids), unsettled];
    const out = await run(`
      const w = await import(${distUrl('store/wallet.js')});
      const m = await import(${distUrl('store/withdrawals.js')});
      for (const id of ${JSON.stringify(all)}) await w.settleEscrowLedger(id);
      m.WITHDRAW_READY.stripeConnect = true; // what turning Stripe Connect on does
      const r = {};
      r.below = await m.requestWithdrawal(5, { amount_cents: 9999, method: 'bank', request_key: 'key-00000001' });
      r.tooMuch = await m.requestWithdrawal(5, { amount_cents: 999999, method: 'bank', request_key: 'key-00000001' });
      r.first = await m.requestWithdrawal(5, { amount_cents: 20000, method: 'bank', request_key: 'key-00000001' });
      r.again = await m.requestWithdrawal(5, { amount_cents: 20000, method: 'bank', request_key: 'key-00000001' });
      r.afterFirst = await m.sellerAccount(5);
      r.second = await m.requestWithdrawal(5, { amount_cents: 10000, method: 'card', request_key: 'key-00000002' });
      r.cancelOther = await m.cancelWithdrawal(7, r.first.id);
      r.cancel = await m.cancelWithdrawal(5, r.first.id);
      r.afterCancel = await m.sellerAccount(5);
      r.race = await Promise.all([m.requestWithdrawal(5, { amount_cents: 58200, method: 'card', request_key: 'race-000001' }), m.requestWithdrawal(5, { amount_cents: 58200, method: 'card', request_key: 'race-000002' })]);
      const raceId = r.race.find(x => x.ok).id;
      r.returned = await m.returnWithdrawal(raceId, 'Stripe could not reach the bank', 0);
      r.afterReturn = await m.sellerAccount(5);
      r.bank = await m.requestWithdrawal(5, { amount_cents: 20000, method: 'bank', request_key: 'key-00000003' });
      r.noRef = await m.completeWithdrawal(r.bank.id, '', 0);
      r.sent = await m.completeWithdrawal(r.bank.id, 'tr_test_123', 0);
      r.sentTwice = await m.completeWithdrawal(r.bank.id, 'tr_test_123', 0);
      r.afterSent = await m.sellerAccount(5);
      r.weekAfterSent = await m.requestWithdrawal(5, { amount_cents: 10000, method: 'bank', request_key: 'key-00000004' });
      r.money = await w.moneyCheck();
      console.log('RESULT' + JSON.stringify(r)); process.exit(0);`, env);
    const r = JSON.parse(out.stdout.split('RESULT').pop());
    assert.equal(r.below.status, 400, 'below $100.00');
    assert.equal(r.tooMuch.status, 409, 'more than Approved to cash out');
    assert.equal(r.first.ok, true);
    assert.equal(r.again.id, r.first.id, 'the same press twice is one withdrawal');
    assert.equal(r.afterFirst.available_cents, 38200, 'held at once');
    assert.equal(r.afterFirst.on_the_way_cents, 20000);
    assert.equal(r.second.status, 429, 'once a week');
    assert.match(r.second.error, /once a week/);
    assert.equal(r.cancelOther.status, 404, 'only the seller can cancel');
    assert.equal(r.cancel.ok, true);
    assert.equal(r.afterCancel.available_cents, 58200);
    assert.equal(r.afterCancel.next_withdraw_at, null, 'a cancelled withdrawal does not use up the week');
    assert.deepEqual(r.race.map(x => x.ok ? 'ok' : x.status).sort(), [429, 'ok'], 'only one of two racing withdrawals goes through');
    assert.equal(r.returned.ok, true);
    assert.equal(r.afterReturn.available_cents, 58200, 'returned money is back');
    assert.equal(r.afterReturn.next_withdraw_at, null, 'a returned withdrawal does not use up the week');
    assert.equal(r.noRef.status, 400);
    assert.equal(r.sent.ok, true);
    assert.equal(r.sentTwice.status, 409, 'never recorded twice');
    assert.equal(r.afterSent.paid_out_cents, 20000);
    assert.equal(r.afterSent.available_cents, 38200);
    assert.equal(r.weekAfterSent.status, 429, 'a sent withdrawal counts for the week');
    assert.equal(r.money.ok, true, JSON.stringify(r.money));
    const check = new Database(path.join(directory, 'database.sqlite'));
    assert.deepEqual(check.prepare('SELECT escrow_id, cents FROM SellerWithdrawalAllocations ORDER BY id').all(), [{ escrow_id: ids.e3, cents: 9700 }, { escrow_id: ids.e4, cents: 10300 }], 'oldest released sale pays first');
    assert.equal(check.prepare('SELECT state FROM SellerEscrow WHERE id = ?').get(ids.e3).state, 'payout_sent');
    const ledger = account => Number(check.prepare('SELECT coalesce(sum(delta_cents), 0) AS c FROM WalletLedger WHERE account = ? AND user_id = 5').get(account).c);
    assert.equal(ledger('seller'), 58200 - 20000, 'out of the seller\'s wallet …');
    assert.equal(ledger('paid_to_seller'), 20000, '… into paid to seller');
    const kinds = new Set(check.prepare("SELECT kind FROM StoreActionLog WHERE kind LIKE 'withdraw-%'").all().map(x => x.kind));
    for (const kind of ['withdraw-request', 'withdraw-sent', 'withdraw-return', 'withdraw-cancel']) assert.ok(kinds.has(kind), `${kind} logged first`);
    check.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('22.047: crypto (Tether) is ready: address and transaction-id checks (crypto-options), though it is switched off', async () => {
  const options = await import(pathToFileURL(path.join(root, 'dist', 'server', 'store', 'crypto-options.js')).href);
  assert.equal(options.keccak256(Buffer.from('')).toString('hex'), 'c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470', 'Keccak-256 of nothing');
  for (const address of ['0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed', '0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359', '0xdbF03B407c01E7cD3CBea99509d93f8DDDC8C6FB', '0xD1220A0cf47c7B9Be7A2E6BA89F429762e7b9aDb']) {
    assert.equal(options.cleanCryptoAddress('evm', address), address, `EIP-55 example ${address}`);
    assert.equal(options.cleanCryptoAddress('evm', address.toLowerCase()), address);
  }
  assert.equal(options.cleanCryptoAddress('evm', '0x5aaeb6053F3E94C9b9A09f33669435E7Ef1BeAed'), null, 'mixed case with a wrong checksum');
  assert.equal(options.cleanCryptoAddress('evm', '0x' + '0'.repeat(40)), null, 'never the zero address');
  assert.equal(options.cleanCryptoAddress('tron', TRON), TRON);
  assert.equal(options.cleanCryptoAddress('tron', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6u'), null, 'a one-letter typo');
  assert.equal(options.cleanCryptoAddress('tron', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj0t'), null, '0 is not in base58');
  assert.equal(options.cleanTxid('evm', '0x' + 'f'.repeat(64)), '0x' + 'f'.repeat(64));
  assert.equal(options.cleanTxid('tron', 'F'.repeat(64)), 'f'.repeat(64));
  assert.equal(options.cleanTxid('tron', '0x' + 'f'.repeat(64)), null);
  assert.deepEqual(options.CRYPTO_ASSETS.map(a => a.code), ['USDT'], 'Tether first');
});

test('22.047: screens: Stripe Connect area + disabled Withdraw, read-only Withdrawals tab, crypto commented out; Venmo, Cash App, PayPal gone (source)', async () => {
  const raw = await src('features/store/SellerAccountPanel.tsx');
  const panel = noComments(raw);
  // ~~'Approved to cash out'~~ (22.047 round 4: the box now reads "Approved: unionDollars")
  for (const words of ['Bought&NotYetShipped', 'Shipped, waiting for approval', 'Approved: unionDollars', 'On its way', 'Paid out', 'Withdraw with Stripe Connect', 'finishes connecting Stripe']) assert.ok(panel.includes(words), words);
  assert.ok(raw.includes('make withdrawl button undisabled when this part is ready'), 'Salem\'s note is at the Withdraw button');
  assert.match(panel, /const canSend = ready && /, 'Withdraw needs Stripe Connect');
  assert.match(panel, /disabled=\{!canSend\}[^>]*data-withdraw-send/);
  assert.match(panel, /request_key: requestKey/, 'one press = one withdrawal');
  assert.equal((panel.match(/<input /g) || []).length, 1, 'one box only: the amount (no card, bank or wallet box)');
  assert.ok(!/venmo|cash ?app|paypal|tether|wallet address|crypto_|cryptoOpen/i.test(panel), 'no Venmo, Cash App, PayPal or crypto on the screen');
  const { centsFrom } = await import('data:text/javascript,' + encodeURIComponent(`export ${/export const centsFrom = ([\s\S]*?\n};)/.exec(raw)[0].replace('export ', '').replace('(text: string)', '(text)')}`));
  assert.equal(centsFrom('12.5'), 1250);
  assert.equal(centsFrom('$1,000'), 100000);
  assert.ok(Number.isNaN(centsFrom('1.234')));
  assert.match(await src('features/store/SalesSection.tsx'), /<SellerAccountPanel \/>/);
  const admin = noComments(await src('features/store/StoreAdminPanel.tsx'));
  assert.match(admin, /\['withdrawals', 'Withdrawals'\]/);
  assert.ok(!/data-withdrawal-mark-sent|data-withdrawal-return|Approve withdrawal/.test(admin), 'no hand-send or approval buttons');
  assert.ok(!/venmo|cash ?app|paypal/i.test(admin));
  assert.ok(!/toggle\('withdrawCryptoOpen'/.test(noComments(await src('features/profile/SiteSettingsPanel.tsx'))), 'no crypto switch in Site settings');
  const settings = noComments(await readFile(path.join(root, 'server', 'site-settings.ts'), 'utf8'));
  assert.ok(!/withdrawCryptoOpen|withdrawVenmoAutomatic/.test(settings), 'the crypto switch is commented out');
  const withdrawals = await readFile(path.join(root, 'server', 'store', 'withdrawals.ts'), 'utf8');
  assert.match(withdrawals, /export const MIN_WITHDRAW_CENTS = 10_000;/);
  assert.match(withdrawals, /export const WITHDRAWALS_PER_WEEK = 1;/);
  assert.match(withdrawals, /export const WITHDRAW_METHODS = \['bank', 'card'\] as const;/);
  assert.match(withdrawals, /export const WITHDRAW_READY = \{ stripeConnect: false \};/, 'off until Stripe Connect');
  assert.ok(!/crypto-options/.test(noComments(withdrawals)), 'crypto is not wired in (only in comments)');
  await assert.rejects(readFile(path.join(root, 'server', 'store', 'paypal-payouts.ts'), 'utf8'), 'the PayPal sending code is gone');
  const crypto = await readFile(path.join(root, 'server', 'store', 'crypto-options.ts'), 'utf8');
  assert.ok(!/private.?key\s*[:=]|seed.?phrase\s*[:=]|mnemonic\s*[:=]|process\.env/i.test(noComments(crypto)), 'no wallet key or secret anywhere in the crypto code');
});

test('22.047: Million-Pixel Option 1 / Option 2 bee, close-up description beside the picture, log out goes to Broadcasts (source)', async () => {
  const view = await src('features/profile/MillionPixelView.tsx');
  const live = noComments(view);
  assert.ok(live.includes('Option 1: Get PixelTickets to paint the MillionPixelBoard:'));
  assert.ok(!live.includes('pay right here'), '"(pay right here)" is gone');
  // ~~'…MillionPixelBoard; by'~~ (22.055: the bold heading ends at the semicolon; "by Sharing in TheGardenBux Here:" is plain text)
  assert.ok(live.includes('Option 2: Get FREE PixelTickets to paint the MillionPixelBoard;</b>') && live.includes('by Sharing in TheGardenBux Here:'));
  assert.ok(!live.includes('&ldquo;Sharing'), 'no stray quote marks');
  assert.ok(live.includes('You get free PixelTickets for every +10 upvotes you get.'));
  // ~~the paragraph after the bee starts on its own line~~ (out of date, 22.055: Salem wants the words to continue right after the bee)
  assert.match(live, /data-pixel-option-2-text>[\s\S]*data-pixel-option-2-heading>Option 2:[\s\S]*data-pixel-gardenbux-bee[\s\S]*<\/button>\{' '\}\s*something Green for the Earth/, 'one flowing line: heading, bee, then the rest');
  assert.match(live, /if \(!user\) \{ showUhubToast\('Please log in/, 'logged out = the log-in message');
  assert.match(live, /new CustomEvent\(PRESS_BUTTON_EVENT, \{ detail: \{ page: 1, number: 14 \} \}\)/, 'presses the real bee button 14');
  assert.ok(live.indexOf('<GardenBuxOption />') > live.indexOf('data-pixel-packs'), 'Option 2 sits under Option 1');
  const press = await src('features/custom-buttons/press-button-event.ts');
  assert.match(press, /new Set\(\['1:14'\]\)/, 'only the bee can be pressed from elsewhere');
  const hub = await src('features/profile/MainUhubFeatureV001ForMyProfileModal.tsx');
  assert.match(hub, /if \(mayPressFromElsewhere\(detail\)\) activateCustomButtonRef\.current\(detail\.number, detail\.page\)/, 'runs through activateCustomButton');
  // C: Log Out → Broadcasts (UnionNews#14) as a visitor; Settings / Friends never shown logged out
  assert.match(hub, /if \(!was \|\| user\) return;[\s\S]{0,300}setCenterView\('broadcasts'\);[\s\S]{0,80}setMobileSection\('front'\);[\s\S]{0,80}setBroadcastView\('UnionNews#14'\);/);
  assert.match(hub, /case 'settings':\s*if \(!user\) return renderBroadcastsAfterLogout\(\);/);
  assert.match(hub, /case 'friends':\s*if \(!user\) return renderBroadcastsAfterLogout\(\);/);
  // A: the description beside the picture, under the seller line
  const detail = noComments(await src('features/profile/MainUhubFeatureV001ForProductDetailModal.tsx'));
  assert.match(detail, /sm:flex-row sm:items-start[^"]*" data-product-detail-middle/);
  assert.ok(detail.indexOf('data-product-detail-description-side') > detail.indexOf('data-product-detail-price'), 'after the picture\'s column, beside it');
});
