// README 22.047 + 23.3 + 23.4 (Salem, 2026-12-19): the seller's SellerAccount and the Withdraw button.
//
//   "I want the ability, if i send a seller their $100, that their SellerAccount info would show it got $100 approved to cash out. (And
//    however much, before shipped, would be: "Bought&NotYetShipped" …) Once their money is in their SellerAccount? They should be able to
//    click withdraw and withdraw that money into their account … or card"
//   "withdraw requests should not come to me first. I already approved the money going to the sellerAccount when i approve pictures.
//    Thats the check."
//   "$100.00 is the smallest widthdrawl / Limit of 1 a week but can be modified in the future with instructions in readme how. / Remove
//    venmo and cashapp then. Keep only withdrawl through banks stripe and or cards … Lets also offer crypto options … Tether"
//
// The seller's wallet on the site IS the ledger's `seller` account for that seller (wallet.ts): when user id 1 approves the shipping
// photos, the 97% moves there from UnionWallet (settleEscrowLedger, logged, integer cents). This file lets the seller take it out.
//
// What the seller sees (sellerAccount):
//   Bought&NotYetShipped           97% of paid sales not marked shipped yet (still held in UnionWallet)
//   Shipped, waiting for approval  97% of sales marked shipped with photos, waiting for user id 1 to look at the photos
//   Approved to cash out           the seller's wallet (released 97%, not sent yet) minus withdrawals already on their way
//   On its way                     withdrawals waiting to be sent
//   Paid out                       everything sent to the seller so far (the ledger's paid_to_seller)
//
// The two limits (README 23.4 "Changing the limits"): MIN_WITHDRAW_CENTS ($100.00) and WITHDRAWALS_PER_WEEK (1 in any 7 days; a cancelled or
// returned withdrawal doesn't count, because nothing was sent).
//
// 22.047 (Salem E, 2026-12-19): "no send by hand. Just area that says stripe connect and await for it." Withdraw stays OFF until the
// Union's Stripe Connect is set up: WITHDRAW_READY.stripeConnect below (make withdrawl button undisabled when this part is ready), and
// the same switch in SellerAccountPanel.tsx. README 23.4 says every step to turn it on.
// 22.047 (Salem F): the crypto (Tether) path is READY but commented out and off: crypto-options.ts holds the address checks; the lines
// that would use it are commented out below, in SellerAccountPanel.tsx and in Site settings (README 23.4 "Crypto: ready, not switched on").
//
// A withdrawal, step by step (NO approval step), once Stripe Connect is on:
//   1. The seller picks an amount (at least $100.00, up to "Approved to cash out") and a way: bank account or debit card, both through
//      their own Stripe Connect account (Stripe keeps those details; nothing is collected or stored here).
//   2. requestWithdrawal(): logged FIRST in StoreActionLog, then in ONE transaction the weekly limit and the amount are checked against what is
//      still free (the lower of the sales and the ledger, minus every withdrawal on its way) and the SellerWithdrawals row is written. The
//      browser sends a request_key (UNIQUE per seller), so one press is one withdrawal. From this moment the money is held for it.
//   3. Sending: Stripe sends it (to be built with Stripe Connect: one Stripe Transfer per withdrawal, idempotency key
//      uminion-withdrawal-<id>, Stripe's fees taken out of the seller's amount, Salem G). Nobody sends anything by hand (Salem E).
//      When Stripe confirms, completeWithdrawal(); if Stripe says no, returnWithdrawal() frees the money again.
//   4. completeWithdrawal(): in ONE transaction fills the seller's released sales oldest first (SellerEscrow.paid_out_cents; a sale fully
//      paid becomes payout_sent), writes SellerWithdrawalAllocations, marks it sent; then each sale's ledger moves that money from `seller`
//      to `paid_to_seller`. The seller gets a umiMail at every step.
//   Nothing here sends a payment twice or retries one by itself (Rules that bite: never retry a payment).
//   (The first 22.047 draft also had Venmo through PayPal Payouts and Cash App; Salem took both out the same day, before any commit.)
import { sql } from 'kysely';
import { db } from '../db.js';
// ~~import { sendSystemNotice } from '../umimail.js';~~ (22.048: through store-mail.ts, which keeps a copy of every store umiMail)
import { sendSystemNotice } from './store-mail.js';
// ~~import { siteSettings } from '../site-settings.js';~~ (22.047, Salem F: only the commented-out crypto switch used it)
import { logAction, setActionState, PURCHASE_RETAIN } from './store-log.js';
import { settleEscrowLedger, sellerLedgerCents } from './wallet.js';
import { debtOf, debtSummary, unionDollarsOf, unionDollarLog } from './union-dollars.js'; // 22.047: Withdraw pays out from unionDollars
// 22.047 (Salem F): crypto is ready but switched off; uncomment with the lines marked CRYPTO below (README 23.4).
// import { CRYPTO_ASSETS, findNetwork, cleanCryptoAddress, cleanTxid } from './crypto-options.js';

export const ADMIN_ID = 1;
export const UNION_HOUSE = 'The unionHouse';
// ~~export const WITHDRAW_METHODS = ['bank', 'card', 'crypto'] as const;~~ CRYPTO (22.047, Salem F: ready, switched off)
export const WITHDRAW_METHODS = ['bank', 'card'] as const;
export type WithdrawMethod = typeof WITHDRAW_METHODS[number];
export const METHOD_NAMES: Record<WithdrawMethod, string> = { bank: 'bank account', card: 'debit card' /* , crypto: 'crypto wallet' CRYPTO */ };
// 22.047 (Salem E): make withdrawl button undisabled when this part is ready. Stripe Connect isn't set up yet, so every withdrawal is refused
// here (and the browser's Withdraw button is disabled by the same flag it reads from the SellerAccount). Turn on: README 23.4, step by step.
// CONNECT TO unionDollars (Salem: "Make sure the stripe is connected has a comment to connect to unionDollars so that way we dont lose the
// connection"): a withdrawal pays out FROM THE SELLER'S unionDollars, 1 unionDollar = $1. Their unionDollars are the ledger's `seller`
// account (store/union-dollars.ts unionDollarsOf); the Stripe transfer must take its amount out of that balance (completeWithdrawal moves it
// `seller` → `paid_to_seller`, which writes the UnionDollarLog row "withdrawn"), with Stripe's fee also taken from the seller's side.
// README 23.6 "unionDollars → Withdraw with Stripe Connect" lists the steps that join the two.
export const WITHDRAW_READY = { stripeConnect: false };
// ---- The two limits Salem set (README 23.4 "Changing the limits": change the number here, then the matching lines in
//      tests/seller-withdraw-22047.test.mjs, rebuild, and the Withdraw screen shows the new numbers by itself) ----
export const MIN_WITHDRAW_CENTS = 10_000;   // $100.00, the smallest withdrawal
export const WITHDRAWALS_PER_WEEK = 1;      // per seller, in any 7 days (cancelled / returned ones don't count)
export const WEEK_MS = 7 * 24 * 3600_000;
export const ON_THE_WAY = ['queued', 'sending'];
const COUNTS_FOR_WEEK = ['queued', 'sending', 'sent'];
const RELEASED_STATES = ['admin_approved', 'payout_failed'];
const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const now = () => new Date().toISOString();
const cleanText = (value: unknown, max: number) => String(value ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max);
const longDay = (ms: number) => new Date(ms).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' Eastern';

// CRYPTO (22.047, Salem F: ready, switched off). Uncomment, with the switch withdrawCryptoOpen in site-settings.ts:
// export async function cryptoOpen() {
//   return (await siteSettings()).withdrawCryptoOpen === true;
// }
/** Where a withdrawal goes, in words ("bank account", "debit card"). */
export function destinationWords(row: { method: string; crypto_asset?: string | null; crypto_network?: string | null; crypto_address?: string | null }) {
  // CRYPTO: if (row.method === 'crypto') { const found = findNetwork(row.crypto_asset, row.crypto_network);
  //   return `${found?.asset.name || row.crypto_asset} on ${found?.network.name || row.crypto_network} to ${row.crypto_address}`; }
  return row.method === 'card' ? 'debit card' : row.method === 'crypto' ? 'crypto wallet' : 'bank account';
}

type Trx = typeof db;
/** Released to this seller and not sent yet, from the sales themselves (97% minus what withdrawals already sent). */
async function releasedFromSales(trx: Trx, sellerId: number) {
  const rows = await trx.selectFrom('SellerEscrow').select(['seller_cents', 'paid_out_cents']).where('seller_user_id', '=', sellerId)
    .where('state', 'in', RELEASED_STATES).execute();
  return rows.reduce((sum, r) => sum + Math.max(0, r.seller_cents - Math.min(r.seller_cents, Number(r.paid_out_cents) || 0)), 0);
}
async function onTheWayCents(trx: Trx, sellerId: number) {
  const row = await trx.selectFrom('SellerWithdrawals').select(sql<number>`coalesce(sum(amount_cents), 0)`.as('cents'))
    .where('seller_user_id', '=', sellerId).where('state', 'in', ON_THE_WAY).executeTakeFirst();
  return Number(row?.cents || 0);
}
async function ledgerOwed(trx: Trx, sellerId: number) {
  const row = await trx.selectFrom('WalletLedger').select(sql<number>`coalesce(sum(delta_cents), 0)`.as('cents'))
    .where('account', '=', 'seller').where('user_id', '=', sellerId).executeTakeFirst();
  return Number(row?.cents || 0);
}
/** The seller's wallet: released and not sent, the LOWER of the sales and the ledger (so a mistake in either can never let more out). */
async function walletCents(trx: Trx, sellerId: number) {
  return Math.max(0, Math.min(await releasedFromSales(trx, sellerId), await ledgerOwed(trx, sellerId)));
}
/** The weekly limit: when this seller may start their next withdrawal (null = now). */
async function nextAllowedAt(trx: Trx, sellerId: number, at = Date.now()) {
  const since = new Date(at - WEEK_MS).toISOString();
  const recent = await trx.selectFrom('SellerWithdrawals').select('created_at').where('seller_user_id', '=', sellerId)
    .where('state', 'in', COUNTS_FOR_WEEK).where('created_at', '>', since).orderBy('created_at', 'asc').execute();
  if (recent.length < WITHDRAWALS_PER_WEEK) return null;
  const oldest = Date.parse(String(recent[recent.length - WITHDRAWALS_PER_WEEK].created_at));
  return Number.isFinite(oldest) ? oldest + WEEK_MS : at + WEEK_MS;
}

/** Everything the seller's SellerAccount shows. */
export async function sellerAccount(sellerId: number) {
  // 22.047 (Salem E): "make sure the money in Bought&NotYetShipped is also logged in database and connected to the money that gets released".
  // Each sale still waiting is counted only as far as UnionWallet's ledger really holds it for that sale (WalletLedger union_held rows with
  // that escrow_id, written when the buyer paid): the seller's 97% of what is held. The same rows move to `seller` on release.
  const sales = await db.selectFrom('SellerEscrow as e')
    .leftJoin(eb => eb.selectFrom('WalletLedger').select(['escrow_id', sql<number>`coalesce(sum(delta_cents), 0)`.as('held')])
      .where('account', '=', 'union_held').groupBy('escrow_id').as('h'), join => join.onRef('h.escrow_id', '=', 'e.id'))
    .select(['e.state', 'e.seller_cents', 'e.gross_cents', 'h.held']).where('e.seller_user_id', '=', sellerId).execute();
  const heldShare = (s: { seller_cents: number; gross_cents: number; held: number | null }) =>
    s.gross_cents > 0 ? Math.min(s.seller_cents, Math.floor(Math.max(0, Number(s.held) || 0) * s.seller_cents / s.gross_cents)) : 0;
  const sum = (states: string[]) => sales.filter(s => states.includes(s.state)).reduce((total, s) => total + heldShare(s as any), 0);
  const heldGross = sales.filter(s => ['awaiting_shipment', 'shipped_proof_submitted'].includes(s.state)).reduce((total, s) => total + Math.max(0, Number(s.held) || 0), 0);
  const wallet = await walletCents(db, sellerId);
  const onTheWay = await onTheWayCents(db, sellerId);
  const withdrawals = await db.selectFrom('SellerWithdrawals')
    .select(['id', 'amount_cents', 'currency', 'method', 'crypto_asset', 'crypto_network', 'crypto_address', 'state', 'reference', 'return_reason', 'fee_cents', 'created_at', 'decided_at'])
    .where('seller_user_id', '=', sellerId).orderBy('id', 'desc').limit(50).execute();
  const next = await nextAllowedAt(db, sellerId);
  return {
    not_yet_shipped_cents: sum(['awaiting_shipment']),          // "Bought&NotYetShipped"
    awaiting_approval_cents: sum(['shipped_proof_submitted']),  // shipped with photos, waiting for user id 1
    held_in_union_wallet_cents: heldGross,                      // the buyers' whole payments for both boxes above, in UnionWallet's ledger
    wallet_cents: wallet,                                       // released 97%, not sent yet (the SellerAccount wallet)
    on_the_way_cents: onTheWay,                                 // withdrawals waiting to be sent
    available_cents: Math.max(0, wallet - onTheWay),            // "Approved to cash out" = unionDollars that can be withdrawn now
    union_dollars: await unionDollarsOf(sellerId),               // 22.047 (Salem): the approved money as unionDollars (balance + usable now)
    owing: await debtSummary(sellerId),                          // 22.047: what a refunded sale left them owing, and the two ways to pay it off
    union_dollar_log: await unionDollarLog(sellerId, 30),        // 22.047: where every unionDollar came from and went (newest first)
    paid_out_cents: await sellerLedgerCents('paid_to_seller', sellerId),
    min_withdraw_cents: MIN_WITHDRAW_CENTS,
    withdrawals_per_week: WITHDRAWALS_PER_WEEK,
    next_withdraw_at: next ? new Date(next).toISOString() : null, // the weekly limit: when the next one can start (null = now)
    withdraw_ready: WITHDRAW_READY.stripeConnect,               // false until Stripe Connect: the Withdraw button stays disabled
    methods: [...WITHDRAW_METHODS],
    // CRYPTO: methods: ['bank', 'card', ...(await cryptoOpen() ? ['crypto'] : [])],
    // CRYPTO: crypto: (await cryptoOpen()) ? CRYPTO_ASSETS.map(a => ({ code: a.code, name: a.name, networks: a.networks.map(n => ({ id: n.id, name: n.name, example: n.example })) })) : [],
    withdrawals: withdrawals.map(w => ({ ...w, to: destinationWords(w) })),
  };
}

export type WithdrawResult = { ok: boolean; id?: number; again?: boolean; state?: string; status?: number; error?: string };
const fail = (status: number, error: string): WithdrawResult => ({ ok: false, status, error });

type WithdrawBody = { amount_cents?: unknown; method?: unknown; request_key?: unknown; crypto_asset?: unknown; crypto_network?: unknown; crypto_address?: unknown; crypto_address_again?: unknown };

/** Step 2: the seller withdraws. Held at once; one press = one withdrawal; it then waits to be sent (no approval). */
export async function requestWithdrawal(sellerId: number, body: WithdrawBody): Promise<WithdrawResult> {
  const amount = Number(body.amount_cents);
  const method = String(body.method || '') as WithdrawMethod;
  const requestKey = String(body.request_key || '').trim();
  if (!Number.isInteger(amount) || amount < MIN_WITHDRAW_CENTS) return fail(400, `The smallest withdrawal is ${money(MIN_WITHDRAW_CENTS)}.`);
  if (amount > 100_000_000) return fail(400, 'That amount is too big.');
  if (!WITHDRAW_METHODS.includes(method)) return fail(400, 'Pick where to send it: bank account or debit card.');
  if (await debtOf(sellerId) > 0) return fail(409, 'Please pay off what you owe first (Home → My Store → SellerAccount).'); // 22.047
  if (!WITHDRAW_READY.stripeConnect) return fail(409, 'Withdrawals open once The unionHouse finishes connecting Stripe. Your approved money stays safe in your SellerAccount until then.');
  if (!/^[A-Za-z0-9-]{8,64}$/.test(requestKey)) return fail(400, 'Please try again (the request had no key).');
  const crypto = null as null | { asset: string; network: string; address: string }; // CRYPTO: switched off (22.047, Salem F)
  // CRYPTO: let crypto: { asset: string; network: string; address: string } | null = null;
  // CRYPTO: if (method === 'crypto') {
  // CRYPTO:   if (!await cryptoOpen()) return fail(400, 'Crypto withdrawals are not open yet. Please pick bank account or card.');
  // CRYPTO:   const found = findNetwork(body.crypto_asset, body.crypto_network);
  // CRYPTO:   if (!found) return fail(400, 'Pick the coin and its network.');
  // CRYPTO:   const address = cleanCryptoAddress(found.network.address, body.crypto_address);
  // CRYPTO:   if (!address) return fail(400, `That is not a ${found.network.name} address. Copy it from your wallet's Receive screen for ${found.asset.name} on ${found.network.name}.`);
  // CRYPTO:   if (cleanCryptoAddress(found.network.address, body.crypto_address_again) !== address) return fail(400, 'The two addresses are not the same. Please paste your wallet address again in both boxes.');
  // CRYPTO:   crypto = { asset: found.asset.code, network: found.network.id, address };
  // CRYPTO: }
  const same = await db.selectFrom('SellerWithdrawals').select(['id', 'state']).where('seller_user_id', '=', sellerId).where('request_key', '=', requestKey).executeTakeFirst();
  if (same) return { ok: true, id: Number(same.id), again: true, state: String(same.state) }; // the same press arrived twice: one withdrawal
  const actionKey = `withdraw:${sellerId}:${requestKey}`;
  await logAction(actionKey, 'withdraw-request', String(sellerId), 'purchase', { amount_cents: amount, method, ...(crypto ? { asset: crypto.asset, network: crypto.network } : {}) });
  let created = 0;
  let problem = '';
  let problemStatus = 409;
  await db.transaction().execute(async trx => {
    const next = await nextAllowedAt(trx as any, sellerId);
    if (next) {
      problem = `You can withdraw ${WITHDRAWALS_PER_WEEK === 1 ? 'once' : `${WITHDRAWALS_PER_WEEK} times`} a week. Your next withdrawal can start ${longDay(next)}.`;
      problemStatus = 429; return;
    }
    const free = (await walletCents(trx as any, sellerId)) - (await onTheWayCents(trx as any, sellerId));
    if (amount > free) { problem = `You can cash out up to ${money(Math.max(0, free))} right now.`; return; }
    const row = await trx.insertInto('SellerWithdrawals').values({
      seller_user_id: sellerId, amount_cents: amount, currency: 'USD', method, state: 'queued', request_key: requestKey, retain_until: PURCHASE_RETAIN(),
      crypto_asset: crypto?.asset ?? null, crypto_network: crypto?.network ?? null, crypto_address: crypto?.address ?? null,
    } as any).returning('id').executeTakeFirstOrThrow();
    created = Number(row.id);
  }).catch(error => { problem = 'The withdrawal could not be saved just now. Nothing moved; please try again.'; problemStatus = 500; console.error('[STORE] withdraw failed:', error); });
  if (problem) { await setActionState(actionKey, 'failed', problem); return fail(problemStatus, problem); }
  await setActionState(actionKey, 'done', null, { withdrawal_id: created });
  const seller = await db.selectFrom('users').select('username').where('id', '=', sellerId).executeTakeFirst();
  const who = seller?.username || `seller ${sellerId}`;
  const to = destinationWords({ method, crypto_asset: crypto?.asset, crypto_network: crypto?.network, crypto_address: crypto?.address });
  // 22.047 (Salem E): nobody sends by hand. Once Stripe Connect is built, the Stripe Transfer for this withdrawal starts here (fees taken out
  // of the seller's amount, Salem G), and completeWithdrawal() runs when Stripe confirms it. ~~umiMail "To send by hand" to user id 1~~
  // CRYPTO (Salem F, ready, off): a crypto withdrawal would umiMail user id 1 the coin, network and address to send to, minus the network fee.
  void who; // CRYPTO: named the seller in user id 1's umiMail
  await sendSystemNotice([sellerId], `Withdrawal on its way: ${money(amount)}`,
    `Your ${money(amount)} is on its way to your ${to} through Stripe. Stripe's fee comes out of this amount. You get a umiMail when it is sent.\nWithdrawal #${created}.`, null, true, true, { kind: 'withdrawal', withdrawalId: created, amounts: { amount_cents: amount } });
  await setActionState(actionKey, 'delivered');
  return { ok: true, id: created, state: 'queued' };
}

/** The seller cancels their own withdrawal while it is queued (nothing was sent): the money is free again and the week doesn't count it. */
export async function cancelWithdrawal(sellerId: number, withdrawalId: number): Promise<WithdrawResult> {
  const row = await db.selectFrom('SellerWithdrawals').select(['id', 'state', 'seller_user_id', 'amount_cents']).where('id', '=', withdrawalId).executeTakeFirst();
  if (!row || row.seller_user_id !== sellerId) return fail(404, 'Not found');
  if (row.state !== 'queued') return fail(409, row.state === 'sending' ? 'This withdrawal is already being sent, so it can\'t be cancelled.' : `This withdrawal is already ${row.state}.`);
  await logAction(`withdraw:${withdrawalId}:cancelled`, 'withdraw-cancel', String(withdrawalId), 'purchase', { by: sellerId });
  const changed = await db.updateTable('SellerWithdrawals').set({ state: 'cancelled', decided_by: sellerId, decided_at: now() })
    .where('id', '=', withdrawalId).where('state', '=', 'queued').executeTakeFirst();
  if (!Number(changed.numUpdatedRows)) return fail(409, 'This withdrawal just changed. Please look again.');
  await setActionState(`withdraw:${withdrawalId}:cancelled`, 'confirmed');
  await sendSystemNotice([ADMIN_ID], `Withdrawal #${withdrawalId} cancelled by the seller`, `The seller cancelled withdrawal #${withdrawalId} (${money(row.amount_cents)}). Nothing needs sending.`, null, true, false, { kind: 'withdrawal-cancelled', withdrawalId, amounts: { amount_cents: row.amount_cents } });
  return { ok: true, id: withdrawalId };
}

/**
 * The money reached the seller: fills their released sales oldest first, then settles the ledger (`seller` → `paid_to_seller`).
 * by = 0 for Stripe (once Stripe Connect is on). Nobody records a hand send (Salem E).
 */
export async function completeWithdrawal(withdrawalId: number, referenceRaw: unknown, by: number): Promise<WithdrawResult> {
  const found = await db.selectFrom('SellerWithdrawals').selectAll().where('id', '=', withdrawalId).executeTakeFirst();
  if (!found) return fail(404, 'Not found');
  const reference = cleanText(referenceRaw, 120);
  // CRYPTO (22.047, Salem F: ready, off): a crypto withdrawal's reference must be the network's transaction id:
  // if (found.method === 'crypto') { const kind = findNetwork(found.crypto_asset, found.crypto_network)?.network.address;
  //   const txid = kind ? cleanTxid(kind, referenceRaw) : null; if (!txid) return fail(400, 'Give the transaction id.'); reference = txid; }
  if (!reference) return fail(400, 'Give the reference of what was sent (for example the Stripe transfer id).');
  if (!ON_THE_WAY.includes(String(found.state))) return fail(409, `This withdrawal is already ${found.state}.`);
  if (found.state === 'sending' && by !== 0 && !found.provider_error) return fail(409, 'This one is being sent by itself; it finishes on its own.');
  const key = `withdraw:${withdrawalId}:sent`;
  await logAction(key, 'withdraw-sent', String(withdrawalId), 'purchase', { cents: found.amount_cents, reference, by: by || 'automatic' });
  await setActionState(key, 'doing');
  const touched: number[] = [];
  let problem = '';
  await db.transaction().execute(async trx => {
    const row = await trx.selectFrom('SellerWithdrawals').selectAll().where('id', '=', withdrawalId).executeTakeFirst();
    if (!row || !ON_THE_WAY.includes(String(row.state))) { problem = 'This withdrawal just changed. Please look again.'; return; }
    // The no-overspend guard (21.030) for withdrawals: the seller's wallet must hold at least this much, by the sales AND the ledger.
    const owed = await walletCents(trx as any, row.seller_user_id);
    if (owed < row.amount_cents) { problem = `this seller's wallet holds ${money(owed)}, less than the ${money(row.amount_cents)} to send`; return; }
    const sales = await trx.selectFrom('SellerEscrow').select(['id', 'seller_cents', 'paid_out_cents', 'payout_reference'])
      .where('seller_user_id', '=', row.seller_user_id).where('state', 'in', RELEASED_STATES).orderBy('approved_at').orderBy('id').execute();
    let left = row.amount_cents;
    const at = now();
    for (const sale of sales) {
      if (left <= 0) break;
      const paid = Math.min(sale.seller_cents, Number(sale.paid_out_cents) || 0);
      const room = sale.seller_cents - paid;
      if (room <= 0) continue;
      const take = Math.min(room, left);
      const full = paid + take === sale.seller_cents;
      await trx.updateTable('SellerEscrow').set({
        paid_out_cents: paid + take, updated_at: at,
        ...(full ? { state: 'payout_sent', payout_reference: sale.payout_reference || `withdrawal #${withdrawalId}: ${reference}`.slice(0, 120), payout_at: at, payout_error: null } : {}),
      } as any).where('id', '=', sale.id).execute();
      await trx.insertInto('SellerWithdrawalAllocations').values({ withdrawal_id: withdrawalId, escrow_id: sale.id, cents: take } as any).execute();
      touched.push(sale.id);
      left -= take;
    }
    if (left > 0) throw new Error(`could not place ${money(left)} of withdrawal #${withdrawalId} on a released sale`); // rolls everything back
    await trx.updateTable('SellerWithdrawals').set({ state: 'sent', reference, decided_by: by || null, decided_at: at, provider_error: null }).where('id', '=', withdrawalId).execute();
  }).catch(error => { problem = String((error as Error)?.message || error); touched.length = 0; });
  if (problem) {
    await setActionState(key, 'failed', problem);
    await sendSystemNotice([ADMIN_ID], `Blocked: withdrawal #${withdrawalId} was not recorded as sent`, `Nothing moved for withdrawal #${withdrawalId}, because ${problem}. Please check Traffic → Store sales.`, null, true, false, { kind: 'withdrawal-blocked', withdrawalId });
    return fail(409, `Nothing was recorded for withdrawal #${withdrawalId}: ${problem}.`);
  }
  for (const id of touched) await settleEscrowLedger(id);
  await setActionState(key, 'confirmed');
  await sendSystemNotice([found.seller_user_id], `Money sent: ${money(found.amount_cents)}`,
    `Your ${money(found.amount_cents)} was sent to your ${destinationWords(found)}. Reference: ${reference}.\n`
    + `Withdrawal #${withdrawalId}. Banks can take a few days to show it.`, null, true, true, { kind: 'withdrawal-sent', withdrawalId, amounts: { amount_cents: found.amount_cents, fee_cents: (found as any).fee_cents ?? 0 } });
  await setActionState(key, 'delivered');
  return { ok: true, id: withdrawalId, state: 'sent' };
}

/** It could not be sent (for example a bank that won't take it): nothing moved, the money is free again in "Approved to cash out". */
export async function returnWithdrawal(withdrawalId: number, reasonRaw: unknown, by: number): Promise<WithdrawResult> {
  const reason = cleanText(reasonRaw, 300);
  if (!reason) return fail(400, 'Give the reason, so the seller knows what to fix.');
  const row = await db.selectFrom('SellerWithdrawals').selectAll().where('id', '=', withdrawalId).executeTakeFirst();
  if (!row) return fail(404, 'Not found');
  if (!ON_THE_WAY.includes(String(row.state))) return fail(409, `This withdrawal is already ${row.state}.`);
  if (row.state === 'sending' && !row.provider_error) return fail(409, 'This one is being sent by itself; it finishes on its own.');
  await logAction(`withdraw:${withdrawalId}:returned`, 'withdraw-return', String(withdrawalId), 'purchase', { reason, by });
  const changed = await db.updateTable('SellerWithdrawals').set({ state: 'returned', return_reason: reason, decided_by: by || null, decided_at: now() })
    .where('id', '=', withdrawalId).where('state', 'in', ON_THE_WAY).executeTakeFirst();
  if (!Number(changed.numUpdatedRows)) return fail(409, 'This withdrawal just changed. Please look again.');
  await setActionState(`withdraw:${withdrawalId}:returned`, 'confirmed');
  await sendSystemNotice([row.seller_user_id], `Withdrawal not sent: ${money(row.amount_cents)} is back in your SellerAccount`,
    `Withdrawal #${withdrawalId} (${money(row.amount_cents)}) could not be sent.\nReason: ${reason}\nThe money is back in your unionDollars in Home → My Store → SellerAccount, and you can withdraw it again right away (a returned withdrawal doesn't count toward the weekly limit).`, null, true, true, { kind: 'withdrawal-returned', withdrawalId, amounts: { amount_cents: row.amount_cents } }); // ~~"Approved to cash out"~~ (22.048)
  return { ok: true, id: withdrawalId, state: 'returned' };
}

/** For Admin Hub → Store → Withdrawals (a list to read; Stripe sends them once Stripe Connect is on, nobody sends by hand). */
export async function listWithdrawals(state: string) {
  let query = db.selectFrom('SellerWithdrawals as w').leftJoin('users as u', 'u.id', 'w.seller_user_id')
    .select(['w.id', 'w.seller_user_id', 'u.username as seller', 'w.amount_cents', 'w.currency', 'w.method', 'w.crypto_asset', 'w.crypto_network', 'w.crypto_address',
      'w.state', 'w.reference', 'w.return_reason', 'w.fee_cents', 'w.provider_error', 'w.created_at', 'w.decided_at']);
  if (['queued', 'sending', 'sent', 'returned', 'cancelled'].includes(state)) query = query.where('w.state', '=', state);
  const rows = await query.orderBy('w.id', 'desc').limit(300).execute();
  return rows.map(r => ({ ...r, to: destinationWords(r as any) }));
}

/** True while a seller has a withdrawal on its way (the old one-sale payout button must not run then, so nothing is sent twice). */
export async function hasOpenWithdrawal(sellerId: number) {
  return (await onTheWayCents(db, sellerId)) > 0;
}
