// README 22.047 + 23.6 (Salem, 2026-12-19): unionDollars and "the seller covers all costs, the Union's 3% comes last".
//   Every scenario of Salem's read-back, on throwaway databases in a temp folder (deleted at the end): a normal sale, a small sale with a
//   large card fee, a sale with sales tax, a denied sale that leaves the seller owing the card fee (selling paused, paid off with
//   unionDollars ~~rounded down~~ rounded UP with a roundingUpPenaltyFee (22.048), or with PixelTickets bought for it), spending unionDollars on PixelTickets, and a withdrawal once Stripe
//   Connect is on. After each step the ledger must add up for every sale and the unionDollar log must add up to the ledger (moneyCheck).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const dist = file => JSON.stringify(pathToFileURL(path.join(root, 'dist', 'server', ...file.split('/'))).href);
const noComments = text => text.replace(/\/\/[^\n]*|\{\/\*[\s\S]*?\*\/\}|\/\*[\s\S]*?\*\//g, '');

test('22.047: split = gross − tax − card fee, then 97% seller / 3% Union last (seller-split, pure)', async () => {
  const s = await import(pathToFileURL(path.join(root, 'dist', 'server', 'store', 'seller-split.js')).href);
  assert.deepEqual(s.splitSale(10000, 0, 320), { gross: 10000, tax: 0, fee: 320, base: 9680, seller: 9389, union: 291, shortfall: 0 });
  assert.deepEqual(s.splitSale(5400, 400, 187), { gross: 5400, tax: 400, fee: 187, base: 4813, seller: 4668, union: 145, shortfall: 0 });
  assert.deepEqual(s.splitSale(25, 0, 31), { gross: 25, tax: 0, fee: 31, base: -6, seller: 0, union: 0, shortfall: 6 }, 'costs bigger than the sale: the seller owes the difference');
  assert.equal(s.estimateOrderFee(500), 45, '2.9% + 30¢ (estimate only until Stripe reports the real fee)');
  assert.equal(s.lineFeeShare(320, 10000, 3333), 107, 'a line\'s share is rounded UP, so no cent lands on the Union');
});

test('22.047: every money scenario, with the ledger and the unionDollar log checked after each step', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22047ud-'));
  try {
    const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
    const fixture = new Database(path.join(directory, 'database.sqlite'));
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [5, 'usellera'], [6, 'ubuyer'], [8, 'usellerb'], [9, 'usellerc']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: 'union-dollars-22047-fixture-secret-x',
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    // PixelTickets packs, as the WooCommerce catalog copy would hold them.
    for (const [wc, name, price, tickets] of [[901, 'Black = 1 PixelTicket', '2.00', 1], [905, 'Purple = 5 PixelTickets', '10.00', 5]]) {
      db.prepare("INSERT INTO WooProducts(wc_id,name,status,price,purchasable,pixeltickets,synced_at) VALUES (?,?,'publish',?,1,?,?)").run(wc, name, price, tickets, '2026-12-19T00:00:00.000Z');
    }
    db.close();
    const out = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', `
      const { db } = await import(${dist('db.js')});
      const w = await import(${dist('store/wallet.js')});
      const o = await import(${dist('store/orders.js')});
      const u = await import(${dist('store/union-dollars.js')});
      const m = await import(${dist('store/withdrawals.js')});
      const inv = await import(${dist('inventory.js')});
      const retain = '2099-01-01T00:00:00.000Z';
      let order = 500;
      // One paid order with one member line; the split comes from orders.ts (the same code the store runs).
      async function sale(seller, lineCents, taxCents, stripeFeeCents, state, extra = {}) {
        order += 1;
        const total = lineCents + taxCents;
        await db.insertInto('StoreOrders').values({ wc_order_id: order, status: 'processing', is_paid: 1, currency: 'USD', total_cents: total, tax_cents: taxCents, card_fee_cents: stripeFeeCents, synced_at: retain, retain_until: retain, buyer_user_id: 6 }).execute();
        const line = { wc_order_id: order, wc_item_id: 1, name: 'Item ' + order, quantity: 1, line_cents: lineCents, tax_cents: taxCents, shipping_share_cents: 0, refunded_cents: 0, kind: 'seller', seller_user_id: seller };
        await db.insertInto('StoreOrderLines').values(line).execute();
        const split = o.saleSplitOf({ total_cents: total, card_fee_cents: stripeFeeCents }, line);
        const row = await db.insertInto('SellerEscrow').values({ wc_order_id: order, wc_item_id: 1, seller_user_id: seller, gross_cents: split.gross, seller_cents: split.seller, union_cents: split.union,
          tax_cents: split.tax, card_fee_cents: split.fee, card_fee_source: split.source, state, approved_at: state === 'admin_approved' ? '2026-12-0' + (order % 9 + 1) + 'T10:00:00.000Z' : null, retain_until: retain, ...extra }).returning('id').executeTakeFirstOrThrow();
        await w.settleEscrowLedger(Number(row.id));
        return { id: Number(row.id), split, order };
      }
      const sum = async (account, user) => Number((await db.selectFrom('WalletLedger').select(db.fn.sum('delta_cents').as('c')).where('account', '=', account).$if(user !== undefined, q => q.where('user_id', '=', user)).executeTakeFirst()).c || 0);
      const snap = async (user) => ({ ud: await u.unionDollarsOf(user), owed: await u.debtOf(user), check: await w.moneyCheck() });
      const r = {};
      // 1. A normal sale: $100 item, no tax, Stripe's real fee $3.20.
      r.s1 = await sale(5, 10000, 0, 320, 'admin_approved');
      r.s1after = await snap(5);
      // 2. A small sale whose card fee is large: $5 item, Stripe's fee not known yet (estimate 2.9% + 30¢ = 45¢).
      r.s2 = await sale(8, 500, 0, null, 'admin_approved');
      // 3. A sale with sales tax: $50 item + $4.00 tax, Stripe's real fee $1.87.
      r.s3 = await sale(8, 5000, 400, 187, 'admin_approved');
      r.s3tax = await sum('sales_tax');
      r.b = await snap(8);
      // 4. A second approved sale for seller A ($120, fee $3.78), then a denied + refunded sale ($70, fee $2.33): A owes $2.33.
      r.s4 = await sale(5, 12000, 0, 378, 'admin_approved');
      r.s5 = await sale(5, 7000, 0, 233, 'denied', { refund_state: 'done', denied_at: retain });
      r.owesA = await snap(5);
      r.pausedA = await u.sellingPaused(5);
      r.debtA = await u.debtSummary(5);
      m.WITHDRAW_READY.stripeConnect = true; // as when Stripe Connect is on
      r.withdrawWhileOwing = await m.requestWithdrawal(5, { amount_cents: 10000, method: 'bank', request_key: 'wd-0000001' });
      r.payA = await u.payDebt(5, { method: 'uniondollars', request_key: 'pay-0000001' });
      r.payAgain = await u.payDebt(5, { method: 'uniondollars', request_key: 'pay-0000001' });
      r.afterPayA = await snap(5);
      // 5. Spend unionDollars on PixelTickets: the $2 pack and the $10 pack; a forged ticket ref is refused.
      r.px1 = await u.spendOnPixelTickets(5, { wc_id: 901, request_key: 'px-00000001' });
      r.px1again = await u.spendOnPixelTickets(5, { wc_id: 901, request_key: 'px-00000001' });
      r.px5 = await u.spendOnPixelTickets(5, { wc_id: 905, request_key: 'px-00000002' });
      r.pxNone = await u.spendOnPixelTickets(9, { wc_id: 905, request_key: 'px-00000003' });
      r.forged = await inv.creditPixelTickets(9, 5, 'uniondollars:9:fakekey12345', 'forged').then(() => 'added', e => String(e.message));
      r.tickets5 = Number((await db.selectFrom('MillionPixelUserTickets').select('total_pixeltickets').where('user_id', '=', 5).executeTakeFirst())?.total_pixeltickets || 0);
      r.afterPx = await snap(5);
      // 5b. Round 153 (umiRO, Salem 2026-12-26): unionDollars to Union Tokens, 1 to 10, whole dollars, one request key = one exchange.
      r.tok2 = await u.spendOnUnionTokens(5, { dollars: 2, request_key: 'umiro-salem-1', character: 'Hero' });
      r.tok2again = await u.spendOnUnionTokens(5, { dollars: 2, request_key: 'umiro-salem-1', character: 'Hero' });
      r.tokHalf = await u.spendOnUnionTokens(5, { dollars: 1.5, request_key: 'umiro-salem-2' });
      // MiniPatchesAgain (Salem, 2026-12-31): any number of dollars the member has (1,000,000 at most); 101 is no longer too many.
      r.tokTooMany = await u.spendOnUnionTokens(5, { dollars: 1000001, request_key: 'umiro-salem-3' });
      r.tokNone = await u.spendOnUnionTokens(9, { dollars: 1, request_key: 'umiro-salem-4' });
      r.afterTok = await snap(5);
      r.tokLog = await db.selectFrom('UnionDollarLog').select(['delta_cents', 'kind']).where('user_id', '=', 5).where('purpose', 'like', '%Union Tokens on umiRO%').execute().catch(() => null);
      // 6. A withdrawal of $150.00 once Stripe Connect is on; Stripe confirms it.
      r.wd = await m.requestWithdrawal(5, { amount_cents: 15000, method: 'bank', request_key: 'wd-0000002' });
      r.wdSent = await m.completeWithdrawal(r.wd.id, 'tr_test_150', 0);
      r.afterWd = await snap(5);
      // 7. Seller C: a denied $40 sale with a $2.14 fee, paid off by buying 2 PixelTicket packs ($4.00: rounded UP, 22.048; the tickets go into
      //    the inventory too). ~~1 pack, the tickets are the payment~~
      r.s7 = await sale(9, 4000, 0, 214, 'denied', { refund_state: 'done', denied_at: retain });
      r.owesC = await u.debtSummary(9);
      r.payC = await u.payDebt(9, { method: 'pixeltickets', request_key: 'pay-0000002' });
      order += 1;
      await db.insertInto('StoreOrders').values({ wc_order_id: order, status: 'processing', is_paid: 1, currency: 'USD', total_cents: 400, tax_cents: 0, card_fee_cents: 42, synced_at: retain, retain_until: retain, buyer_user_id: 9 }).execute();
      const pxLine = { wc_order_id: order, wc_item_id: 1, name: 'Black = 1 PixelTicket', quantity: 2, line_cents: 400, tax_cents: 0, shipping_share_cents: 0, refunded_cents: 0, kind: 'pixeltickets', pixeltickets_each: 1 };
      await db.insertInto('StoreOrderLines').values(pxLine).execute();
      await w.settleUnionLineLedger(order, 1);
      // ~~r.applied = await u.applyDebtPayoffFromOrder(order, pxLine, 9);~~ (22.048: through the real delivery, which also adds the tickets)
      await o.deliverPaidOrder(order);
      r.applied = (await db.selectFrom('SellerDebtPayoffs').select(['state', 'rounding_penalty_cents']).where('user_id', '=', 9).where('state', '=', 'paid').executeTakeFirst()) || null;
      r.appliedAgain = await u.applyDebtPayoffFromOrder(order, pxLine, 9);
      await o.deliverPaidOrder(order); // a second delivery adds nothing
      r.pxOrder = order;
      r.mails = await db.selectFrom('StoreMailRecords').selectAll().orderBy('id').execute();
      r.afterC = await snap(9);
      r.ticketsC = Number((await db.selectFrom('MillionPixelUserTickets').select('total_pixeltickets').where('user_id', '=', 9).executeTakeFirst())?.total_pixeltickets || 0);
      r.logA = await db.selectFrom('UnionDollarLog').select(['delta_cents', 'balance_after_cents', 'kind', 'escrow_id']).where('user_id', '=', 5).orderBy('id').execute();
      r.accounts = { union: await sum('union'), sales_tax: await sum('sales_tax'), card_fee: await sum('card_fee'), seller_debt: await sum('seller_debt'), paid_to_seller: await sum('paid_to_seller'), refunded_to_buyer: await sum('refunded_to_buyer') };
      r.final = await w.moneyCheck();
      console.log('RESULT' + JSON.stringify(r)); process.exit(0);`], { cwd: root, env, maxBuffer: 8 * 1024 * 1024 });
    const r = JSON.parse(out.stdout.split('RESULT').pop());
    // 1. Normal sale
    assert.equal(r.s1.split.seller, 9389, '$100 − $3.20 fee = $96.80; 97% = $93.89 to the seller');
    assert.equal(r.s1.split.union, 291, 'the Union\'s 3% comes last: $2.91');
    assert.equal(r.s1after.ud.balance, 9389, 'approved money is unionDollars');
    assert.equal(r.s1after.check.ok, true, JSON.stringify(r.s1after.check));
    // 2. Small sale, estimated fee
    assert.equal(r.s2.split.fee, 45);
    assert.equal(r.s2.split.source, 'estimate');
    assert.equal(r.s2.split.seller, 441, '$5.00 − 45¢ = $4.55; 97% = $4.41');
    // 3. Sale with tax
    assert.equal(r.s3.split.seller, 4668, '$54.00 − $4.00 tax − $1.87 fee = $48.13; 97% = $46.68');
    assert.equal(r.s3tax, 400, 'the tax is kept for the state');
    assert.equal(r.b.ud.balance, 441 + 4668);
    // 4. Denied sale → owes the card fee, selling paused, Withdraw refused, paid off with unionDollars ~~rounded down~~ rounded up (22.048)
    assert.equal(r.owesA.owed, 233, 'Stripe kept $2.33 on the refund: the seller owes it');
    assert.equal(r.owesA.check.ok, true, JSON.stringify(r.owesA.check));
    assert.equal(r.pausedA, true, 'can\'t sell while owing');
    // ~~{ pay_cents: 200, writeoff_cents: 33 }~~ (22.048, Salem: round UP; the extra is the roundingUpPenaltyFee)
    assert.deepEqual(r.debtA.with_uniondollars, { pay_cents: 300, penalty_cents: 67 });
    assert.equal(r.debtA.with_pixeltickets.tickets, 2, '$2.33 → 2 whole $2 packs');
    assert.equal(r.withdrawWhileOwing.status, 409, 'no withdrawal while owing');
    assert.equal(r.payA.ok, true);
    assert.equal(r.payAgain.again, true, 'the same press twice pays once');
    assert.equal(r.afterPayA.owed, 0);
    assert.equal(r.afterPayA.ud.balance, 9389 + 11273 - 300, '$3.00 unionDollars paid: $2.33 owed + 67¢ roundingUpPenaltyFee');
    assert.equal(r.afterPayA.check.ok, true, JSON.stringify(r.afterPayA.check));
    // 5. PixelTickets with unionDollars
    assert.equal(r.px1.ok, true);
    assert.equal(r.px1again.again, true);
    assert.equal(r.px5.tickets, 5);
    assert.equal(r.pxNone.status, 409, 'no unionDollars, no tickets');
    // Round 153: 2 unionDollars -> 20 Union Tokens, taken once; half dollars, more than 100 and an empty balance are refused.
    assert.equal(r.tok2.ok, true); assert.equal(r.tok2.tokens, 2); assert.equal(r.tok2.cents, 200); // 1 unionDollar = 1 Union Token (Salem, 2026-12-31)
    assert.equal(r.tok2again.again, true, 'the same request key takes nothing more');
    assert.equal(r.tokHalf.status, 400); assert.equal(r.tokTooMany.status, 400);
    assert.equal(r.tokNone.status, 409, 'no unionDollars, no tokens');
    assert.match(r.tokNone.error, /you have \$0\.00 unionDollars/);
    assert.equal(r.afterPx.ud.balance - r.afterTok.ud.balance, 200, 'exactly $2.00 left the member\'s unionDollars');
    assert.equal(r.afterTok.check.ok, true, JSON.stringify(r.afterTok.check));
    assert.deepEqual(r.tokLog.map(x => [x.delta_cents, x.kind]), [[-200, 'spent']], 'one log row: $2.00 spent');
    assert.match(r.forged, /no matching unionDollars payment/, 'a made-up unionDollars ticket ref is refused');
    assert.equal(r.tickets5, 6);
    assert.equal(r.afterPx.ud.balance, 9389 + 11273 - 300 - 200 - 1000);
    assert.equal(r.afterPx.check.ok, true, JSON.stringify(r.afterPx.check));
    // 6. Withdrawal through Stripe (switched on in this process)
    assert.equal(r.wd.ok, true, JSON.stringify(r.wd));
    assert.equal(r.wdSent.ok, true, JSON.stringify(r.wdSent));
    assert.equal(r.afterWd.ud.balance, 9389 + 11273 - 300 - 200 - 1000 - 200 - 15000); // round 153: the $2.00 exchanged for Union Tokens
    assert.equal(r.afterWd.check.ok, true, JSON.stringify(r.afterWd.check));
    // 7. PixelTickets payoff
    assert.equal(r.owesC.owed_cents, 214);
    assert.deepEqual(r.owesC.with_pixeltickets, { tickets: 2, pay_cents: 400, penalty_cents: 186 });
    assert.equal(r.payC.quantity, 2);
    assert.equal(r.payC.wcId, 901, 'checks out the 1-ticket pack');
    assert.deepEqual(r.applied, { state: 'paid', rounding_penalty_cents: 186 });
    assert.equal(r.appliedAgain, true, 'applied once only');
    assert.equal(r.afterC.owed, 0, '$4.00 of tickets paid the $2.14: $1.86 roundingUpPenaltyFee');
    // ~~assert.equal(r.ticketsC, 0, 'the tickets were the payment, not added to the inventory');~~ (22.048, Salem: "of course" they go in)
    assert.equal(r.ticketsC, 2, 'the payoff tickets are in the seller\'s inventory, added once');
    // 22.048: every store umiMail is kept with its exact text and the numbers it was built from.
    const receipt = r.mails.find(x => x.kind === 'receipt' && x.wc_order_id === r.pxOrder);
    assert.ok(receipt && receipt.user_id === 9 && receipt.body.includes('Total paid: 4.00 USD') && receipt.body.includes('Tax: 0.00 USD'), 'the buyer\'s receipt is kept, word for word');
    assert.deepEqual([JSON.parse(receipt.amounts_json).total_cents, JSON.parse(receipt.amounts_json).tax_cents], [400, 0]);
    assert.equal(r.mails.filter(x => x.kind === 'receipt' && x.wc_order_id === r.pxOrder).length, 1, 'one receipt, even after a second delivery');
    const payoffMails = r.mails.filter(x => x.kind === 'debt-payoff');
    assert.ok(payoffMails.some(x => x.user_id === 5 && x.body.includes('roundingUpPenaltyFee') && JSON.parse(x.amounts_json).roundingUpPenaltyFee_cents === 67), 'the unionDollars payoff mail names the roundingUpPenaltyFee');
    assert.ok(payoffMails.some(x => x.user_id === 9 && JSON.parse(x.amounts_json).roundingUpPenaltyFee_cents === 186 && x.body.includes('in your inventory')), 'the PixelTickets payoff mail too');
    // The paper copy: every unionDollar of seller A, in order, with the balance after each.
    const kinds = r.logA.map(x => x.kind);
    for (const kind of ['approved', 'debt-payoff', 'spent', 'withdrawn']) assert.ok(kinds.includes(kind), kind);
    let running = 0;
    for (const row of r.logA) { running += row.delta_cents; assert.equal(row.balance_after_cents, running, 'each row\'s balance adds up'); }
    assert.equal(running, r.afterWd.ud.balance, 'the log adds up to the balance');
    assert.equal(r.final.ok, true, JSON.stringify(r.final));
    assert.deepEqual(r.final.union_dollars_off, []);
    assert.equal(r.accounts.seller_debt, 0, 'nobody owes anything at the end');
    // The Union: its 3% from the four approved sales, the $12.00 of tickets it sold for unionDollars, the 67¢ roundingUpPenaltyFee, and seller
    // C's $4.00 ticket order, of which $2.14 paid off the card fee. ~~minus the 33¢ + 14¢ rounded off~~ (22.048: the Union absorbs nothing)
    // Round 153: and the $2.00 of umiRO Union Tokens it sold for unionDollars.
    assert.equal(r.accounts.union, 291 + 14 + 145 + (12000 - 378 - Math.floor((12000 - 378) * 0.97)) + 1200 + 67 + 400 - 214 + 200);
    assert.equal(r.accounts.card_fee, 320 + 45 + 187 + 378 + 233 + 214, 'every card fee is on record, paid from the sellers\' side');
    assert.equal(r.accounts.paid_to_seller, 15000);
    const checkDb = new Database(path.join(directory, 'database.sqlite'));
    assert.throws(() => checkDb.prepare('UPDATE UnionDollarLog SET delta_cents = 0').run(), /append-only/, 'the log can\'t be edited');
    assert.throws(() => checkDb.prepare('DELETE FROM UnionDollarLog').run(), /append-only/, 'or deleted');
    assert.throws(() => checkDb.prepare('UPDATE StoreMailRecords SET body = \'\'').run(), /append-only/, 'the umiMail copies can\'t be edited');
    assert.throws(() => checkDb.prepare('DELETE FROM StoreMailRecords').run(), /append-only/, 'or deleted');
    checkDb.close();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('22.047: unionDollars wiring: seller pays costs, selling paused while owing, Withdraw tied to unionDollars, bridge sends Stripe\'s fee (source)', async () => {
  const orders = await readFile(path.join(root, 'server', 'store', 'orders.ts'), 'utf8');
  assert.match(orders, /const split = saleSplitOf\(order, line\);/, 'new sales use the seller-pays split');
  assert.match(orders, /applyDebtPayoffFromOrder\(wcOrderId, line, order\.buyer_user_id\)/);
  const products = noComments(await readFile(path.join(root, 'server', 'products.ts'), 'utf8'));
  assert.match(products, /SELLING_PAUSED_TEXT\(owedNow\)/, 'no new items while owing');
  assert.match(products, /This seller\\'s items are paused/, 'their items can\'t go into carts');
  const withdrawals = await readFile(path.join(root, 'server', 'store', 'withdrawals.ts'), 'utf8');
  assert.match(withdrawals, /CONNECT TO unionDollars/, 'the Stripe Connect spot points to unionDollars');
  const panel = await readFile(path.join(repo, 'includes', 'uhub', 'src', 'features', 'store', 'SellerAccountPanel.tsx'), 'utf8');
  assert.match(panel, /CONNECT TO unionDollars/);
  assert.match(panel, /label="Approved: unionDollars"/);
  assert.match(panel, /data-pay-debt-uniondollars/);
  assert.match(panel, /data-pay-debt-pixeltickets/);
  const view = noComments(await readFile(path.join(repo, 'includes', 'uhub', 'src', 'features', 'profile', 'MillionPixelView.tsx'), 'utf8'));
  assert.match(view, /fetch\('\/api\/uniondollars\/pixeltickets'/, 'PixelTickets can be paid with unionDollars');
  // 22.049 (Salem): asked on the click only when the unionDollars cover the pack; otherwise (or on Cancel) the side-panel checkout; no switch.
  assert.match(view, /const enough = Boolean\(user\) && cents > 0 && unionDollars >= cents;/);
  assert.match(view, /if \(enough && window\.confirm\(`Use \$/, 'the question is only asked when they have enough');
  assert.match(view, /void buyWithUnionDollars\(pack, label\);\s*return;\s*\}\s*openQuickBuy\(/, 'no, or not enough: the normal checkout');
  assert.doesNotMatch(view, /data-pixel-pay-with|setPayWith/, 'the old Card / unionDollars switch is gone');
  const routesCode = noComments(await readFile(path.join(root, 'server', 'store', 'routes.ts'), 'utf8'));
  assert.deepEqual([...routesCode.matchAll(/storeRouter\.post\('(\/api\/uniondollars[^']*)'/g)].map(m => m[1]), ['/api/uniondollars/pixeltickets', '/api/uniondollars/umiro-tokens'], 'unionDollars buy PixelTickets and, since round 153, umiRO Union Tokens (1 to 1 since 2026-12-31: "it should be 1 union token equals 1 unionDollar")');
  const bridge = await readFile(path.join(repo, 'wp-content', 'themes', 'astra-child', 'inc', 'uminion-store-bridge.php'), 'utf8');
  assert.match(bridge, /'stripe_fee' => \(string\) \$order->get_meta\('_stripe_fee'\)/);
  const privacy = await readFile(path.join(repo, 'app-web', 'privacy-policy.html'), 'utf8');
  assert.match(privacy, /unionDollars/, 'the privacy page explains unionDollars');
  assert.match(privacy, /roundingUpPenaltyFee/, '22.048: and the rounding up');
  assert.match(privacy, /Copies of store umiMails/, '22.048: and the kept umiMail copies');
  assert.match(orders + await readFile(path.join(root, 'server', 'store', 'routes.ts'), 'utf8'), /from '.\/store-mail.js'/, '22.048: store umiMails go through store-mail.ts');
  for (const file of ['orders.ts', 'routes.ts', 'union-dollars.ts', 'withdrawals.ts', 'wallet.ts']) {
    const code = noComments(await readFile(path.join(root, 'server', 'store', file), 'utf8'));
    assert.doesNotMatch(code, /import \{[^}]*sendSystemNotice[^}]*\} from '\.\.\/umimail\.js'/, `${file}: store umiMails are copied (22.048), so they never skip store-mail.ts`);
  }
});
