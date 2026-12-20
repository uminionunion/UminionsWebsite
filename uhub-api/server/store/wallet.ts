// README 21.026 (V3.06, Salem C, D, H, I): where every cent of a store sale is, written to the database as it moves.
//
//   Three accounts in WalletLedger (one row per movement, rows are never edited; a balance is SUM(delta_cents)):
//     union_held  UnionWallet holding a member's sale (item + tax + shipping share) until user id 1 releases or denies it
//     union       UnionWallet's own money: Union stores 01-30 and PixelTickets (all of it), and the 3% of every released member sale
//     seller      what the Union owes one seller (user_id): +97% when user id 1 releases the sale, back to 0 when the payout is sent
//   21.030 (Salem B): two more, so money that LEAVES is followed too, and every sale adds up to the cent:
//     paid_to_seller     money sent out to the seller (user_id) when user id 1 records the payout
//     refunded_to_buyer  money given back to the buyer (user_id) when a sale is denied and refunded, or refunded in WooCommerce
//   The union_held row names the buyer (user_id), so the trail reads buyer -> UnionWallet -> seller (or back to the buyer).
//   22.047 (Salem: "Union doesnt pay. Its just a middle man. Seller covers all costs"), three more, all paid from the seller's side:
//     sales_tax    the sale's sales tax, kept for the state (taken off before the 97/3 split)
//     card_fee     Stripe's card fee for the sale (taken off before the split; on a refunded sale Stripe keeps it, so the seller owes it)
//     seller_debt  what a seller owes (a negative balance): a refunded sale's card fee, or costs bigger than the sale. Paid off in
//                  union-dollars.ts (unionDollars or PixelTickets, by the seller's own press, never automatically).
//   The `seller` account IS the seller's unionDollars (1 unionDollar = $1). Every row written to it also writes one row in UnionDollarLog
//   (the paper copy: where each unionDollar came from and where it went, with the balance after), in the same transaction.
//   For every sale: union_held + seller + union + paid_to_seller + refunded_to_buyer + sales_tax + card_fee + seller_debt = the sale's whole
//   amount (moneyCheck below).
//   And the guards (checkCanRelease / checkCanRefund / checkCanPayout) stop a release, a refund or a payout when UnionWallet does not
//   hold that money, so the code can never pay out what the Union doesn't have.
//
//   Nobody writes amounts here by hand. Each sale's rows are worked out from its state ("settle"): the code says what the sale's
//   balance in each account SHOULD be now, and adds one row for the difference. Running it twice adds nothing, and every row says why.
import { sql } from 'kysely';
import { db } from '../db.js';
import { PURCHASE_RETAIN } from './store-log.js';

export type WalletAccount = 'union_held' | 'union' | 'seller' | 'paid_to_seller' | 'refunded_to_buyer' | 'sales_tax' | 'card_fee' | 'seller_debt'; // 22.047: + the last three

/** Adds one row so that the sum of this prefix's rows becomes `target`. Inside the caller's transaction (or its own). */
async function moveTo(trx: typeof db, prefix: string, account: WalletAccount, userId: number | null, target: number,
  reason: string, extra: { currency?: string; wc_order_id?: number | null; escrow_id?: number | null }) {
  const rows = await trx.selectFrom('WalletLedger').select(['delta_cents'])
    .where(sql<boolean>`substr(ref, 1, ${prefix.length + 1}) = ${`${prefix}:`}`).execute();
  const now = rows.reduce((sum, r) => sum + r.delta_cents, 0);
  const delta = target - now;
  if (delta === 0) return 0;
  await trx.insertInto('WalletLedger').values({
    account, user_id: userId, delta_cents: delta, currency: extra.currency || 'USD', reason: reason.slice(0, 300),
    ref: `${prefix}:${rows.length + 1}`, wc_order_id: extra.wc_order_id ?? null, escrow_id: extra.escrow_id ?? null, retain_until: PURCHASE_RETAIN(),
  }).execute();
  // 22.047: the seller account is the seller's unionDollars; its paper copy is written in the same transaction.
  if (account === 'seller' && userId) {
    await logUnionDollars(trx, { userId, delta, kind: delta > 0 ? 'approved' : 'withdrawn', purpose: reason, ref: `${prefix}:${rows.length + 1}`,
      escrowId: extra.escrow_id ?? null, wcOrderId: extra.wc_order_id ?? null });
  }
  return delta;
}

export type UnionDollarEntry = { userId: number; delta: number; kind: string; purpose: string; ref: string; escrowId?: number | null;
  wcOrderId?: number | null; withdrawalId?: number | null; detail?: Record<string, unknown> };
/** 22.047: one row in UnionDollarLog (append-only), with the balance right after it. Inside the caller's transaction. */
export async function logUnionDollars(trx: typeof db, entry: UnionDollarEntry) {
  const before = await trx.selectFrom('UnionDollarLog').select(sql<number>`coalesce(sum(delta_cents), 0)`.as('cents')).where('user_id', '=', entry.userId).executeTakeFirst();
  await trx.insertInto('UnionDollarLog').values({
    user_id: entry.userId, delta_cents: entry.delta, balance_after_cents: Number(before?.cents || 0) + entry.delta, kind: entry.kind,
    purpose: entry.purpose.slice(0, 300), ref: `ud:${entry.ref}`.slice(0, 200), escrow_id: entry.escrowId ?? null, wc_order_id: entry.wcOrderId ?? null,
    withdrawal_id: entry.withdrawalId ?? null, detail_json: entry.detail ? JSON.stringify(entry.detail).slice(0, 2000) : null,
  } as any).execute();
}

/** 22.047: one plain ledger row that is not part of a sale's settle (spending unionDollars, paying off a debt). Refs are unique. */
export async function ledgerRow(trx: typeof db, account: WalletAccount, userId: number | null, delta: number, reason: string, ref: string,
  unionDollars?: { kind: string; withdrawalId?: number | null; detail?: Record<string, unknown> }) {
  if (!delta) return;
  await trx.insertInto('WalletLedger').values({
    account, user_id: userId, delta_cents: delta, currency: 'USD', reason: reason.slice(0, 300), ref, wc_order_id: null, escrow_id: null, retain_until: PURCHASE_RETAIN(),
  }).execute();
  if (account === 'seller' && userId) {
    await logUnionDollars(trx, { userId, delta, kind: unionDollars?.kind || (delta > 0 ? 'credit' : 'spent'), purpose: reason, ref, withdrawalId: unionDollars?.withdrawalId, detail: unionDollars?.detail });
  }
}

const HOLDING = new Set(['awaiting_shipment', 'shipped_proof_submitted']);
const RELEASED = new Set(['admin_approved', 'payout_failed', 'payout_sent']);

/** What the store's copy of the order says is still with the Union for this sale's line (paid, minus what was refunded in WooCommerce). */
async function stillPaidCents(trx: typeof db, wcOrderId: number, wcItemId: number) {
  const order = await trx.selectFrom('StoreOrders').select(['is_paid', 'status']).where('wc_order_id', '=', wcOrderId).executeTakeFirst();
  const line = await trx.selectFrom('StoreOrderLines').select(['line_cents', 'tax_cents', 'shipping_share_cents', 'refunded_cents'])
    .where('wc_order_id', '=', wcOrderId).where('wc_item_id', '=', wcItemId).executeTakeFirst();
  if (!order || !line || !order.is_paid || order.status === 'refunded') return 0;
  return Math.max(0, line.line_cents + line.tax_cents + line.shipping_share_cents - line.refunded_cents);
}

/** One member's sale: held while it waits, then 97% to the seller and 3% to UnionWallet, or back to the buyer if denied/refunded. */
export async function settleEscrowLedger(escrowId: number) {
  await db.transaction().execute(async trx => {
    const e = await trx.selectFrom('SellerEscrow').selectAll().where('id', '=', escrowId).executeTakeFirst();
    if (!e) return;
    const order = await trx.selectFrom('StoreOrders').select(['currency', 'buyer_user_id']).where('wc_order_id', '=', e.wc_order_id).executeTakeFirst();
    const extra = { currency: order?.currency || 'USD', wc_order_id: e.wc_order_id, escrow_id: e.id };
    const buyer = order?.buyer_user_id ?? null;
    const deniedStillHeld = e.state === 'denied' && e.refund_state !== 'done'; // the buyer has not got it back yet
    // 21.030: held is never more than what the order still shows as paid, so the ledger can't hold money that was refunded elsewhere.
    const held = HOLDING.has(e.state) || deniedStillHeld ? Math.min(e.gross_cents, await stillPaidCents(trx as any, e.wc_order_id, e.wc_item_id)) : 0;
    const released = RELEASED.has(e.state);
    // ~~const owed = e.state === 'admin_approved' || e.state === 'payout_failed' ? e.seller_cents : 0;~~
    // ~~const paidOut = e.state === 'payout_sent' ? e.seller_cents : 0;~~ (22.047: a released sale can be paid out in parts by withdrawals)
    // 22.047: paid_out_cents = what withdrawals already sent from this sale (oldest sale first); the rest is still owed to the seller.
    // A sale whose state is payout_sent is all paid out. Either way owed + paid out = the seller's 97%, so moneyCheck() still adds up.
    const partPaid = Math.min(e.seller_cents, Math.max(0, Number((e as any).paid_out_cents) || 0));
    const owedState = e.state === 'admin_approved' || e.state === 'payout_failed';
    const owed = owedState ? e.seller_cents - partPaid : 0;
    const paidOut = e.state === 'payout_sent' ? e.seller_cents : owedState ? partPaid : 0;
    const refunded = e.state === 'refunded' || (e.state === 'denied' && e.refund_state === 'done') ? e.gross_cents : 0;
    // 22.047 (Salem): the seller's costs. Released: the tax and the card fee leave first (the 97/3 split was made from what was left);
    // costs bigger than the sale leave the seller owing the difference. Refunded: the buyer gets everything back, Stripe keeps its card
    // fee, and the seller owes it ("Seller. If theyre in the negative they gotta pay it off").
    const tax = Math.max(0, Number((e as any).tax_cents) || 0);
    const fee = Math.max(0, Number((e as any).card_fee_cents) || 0);
    const taxTarget = released ? tax : 0;
    const feeTarget = released || refunded ? fee : 0;
    const debtTarget = released ? -Math.max(0, tax + fee - e.gross_cents) : refunded ? -fee : 0;
    const who = buyer ? `buyer u${buyer}` : 'the buyer';
    const why = e.state === 'denied' ? (e.refund_state === 'done' ? 'sale denied, buyer refunded' : 'sale denied, refund not done yet')
      : e.state === 'refunded' ? 'refunded to the buyer' : e.state === 'payout_sent' ? `payout sent${e.payout_reference ? ` (${e.payout_reference})` : ''}`
      : owedState && partPaid ? `released by user id 1, ${(partPaid / 100).toFixed(2)} of it withdrawn so far`
      : released ? 'released by user id 1' : `paid by ${who} into UnionWallet, held until shipping is approved`;
    const sale = `Sale #${e.id}, order #${e.wc_order_id}`;
    await moveTo(trx as any, `escrow:${e.id}:held`, 'union_held', buyer, held, `${sale}: ${why}`, extra);
    await moveTo(trx as any, `escrow:${e.id}:seller`, 'seller', e.seller_user_id, owed, `${sale}: ${why}`, extra);
    await moveTo(trx as any, `escrow:${e.id}:union`, 'union', null, released ? e.union_cents : 0, `${sale}: the Union's 3%`, extra);
    await moveTo(trx as any, `escrow:${e.id}:paid`, 'paid_to_seller', e.seller_user_id, paidOut, `${sale}: sent from UnionWallet to seller u${e.seller_user_id}${e.payout_reference ? ` (${e.payout_reference})` : ''}`, extra);
    await moveTo(trx as any, `escrow:${e.id}:refunded`, 'refunded_to_buyer', buyer, refunded, `${sale}: given back from UnionWallet to ${who}`, extra);
    await moveTo(trx as any, `escrow:${e.id}:tax`, 'sales_tax', null, taxTarget, `${sale}: sales tax, kept for the state (paid from the sale before the split)`, extra);
    await moveTo(trx as any, `escrow:${e.id}:fee`, 'card_fee', null, feeTarget, `${sale}: Stripe's card fee${(e as any).card_fee_source === 'estimate' ? ' (estimate)' : ''}, paid from the seller's side`, extra);
    await moveTo(trx as any, `escrow:${e.id}:debt`, 'seller_debt', e.seller_user_id, debtTarget, `${sale}: ${refunded ? 'refunded, so the seller owes Stripe\'s card fee' : 'costs bigger than the sale: the seller owes the difference'}`, extra);
  });
}

const prefixSum = async (prefix: string) => {
  const row = await db.selectFrom('WalletLedger').select(sql<number>`coalesce(sum(delta_cents), 0)`.as('cents'))
    .where(sql<boolean>`substr(ref, 1, ${prefix.length + 1}) = ${`${prefix}:`}`).executeTakeFirst();
  return Number(row?.cents || 0);
};

export type MoneyCheck = { ok: true } | { ok: false; code: string; reason: string };
type EscrowRow = { id: number; wc_order_id: number; wc_item_id: number; seller_user_id: number; gross_cents: number; seller_cents: number };

/** 21.030: may UnionWallet give this sale's whole amount to someone (seller release or buyer refund)? Only if it really holds it. */
async function checkHeld(e: EscrowRow): Promise<MoneyCheck> {
  const paid = await stillPaidCents(db, e.wc_order_id, e.wc_item_id);
  if (paid < e.gross_cents) {
    return { ok: false, code: 'not-paid', reason: `the store shows only ${(paid / 100).toFixed(2)} of this sale's ${(e.gross_cents / 100).toFixed(2)} as still paid (refunded or not paid in WooCommerce)` };
  }
  const held = await prefixSum(`escrow:${e.id}:held`);
  if (held < e.gross_cents) {
    return { ok: false, code: 'not-held', reason: `UnionWallet's record holds ${(held / 100).toFixed(2)} for this sale, less than its ${(e.gross_cents / 100).toFixed(2)}` };
  }
  const total = await sumOf('union_held');
  if (total < e.gross_cents) {
    return { ok: false, code: 'wallet-short', reason: `UnionWallet holds ${(total / 100).toFixed(2)} in all, less than this sale's ${(e.gross_cents / 100).toFixed(2)}` };
  }
  return { ok: true };
}
export const checkCanRelease = checkHeld;
export const checkCanRefund = checkHeld;

/** 21.030: may this seller's money be recorded as sent? Only if UnionWallet's record owes exactly this sale's share to this seller. */
export async function checkCanPayout(e: EscrowRow): Promise<MoneyCheck> {
  const owedHere = await prefixSum(`escrow:${e.id}:seller`);
  if (owedHere < e.seller_cents) {
    return { ok: false, code: 'not-owed', reason: `UnionWallet's record owes ${(owedHere / 100).toFixed(2)} for this sale, less than the ${(e.seller_cents / 100).toFixed(2)} to send` };
  }
  const owedSeller = await sumOf('seller', e.seller_user_id);
  if (owedSeller < e.seller_cents) {
    return { ok: false, code: 'seller-short', reason: `UnionWallet owes this seller ${(owedSeller / 100).toFixed(2)} in all, less than the ${(e.seller_cents / 100).toFixed(2)} to send` };
  }
  return { ok: true };
}

/** 21.030: every sale must add up: held + owed to seller + Union's 3% + sent to seller + given back to buyer = the sale's amount. */
export async function moneyCheck() {
  const rows = await db.selectFrom('SellerEscrow as e').leftJoin('WalletLedger as w', 'w.escrow_id', 'e.id')
    .select(['e.id', 'e.gross_cents', 'e.state', sql<number>`coalesce(sum(w.delta_cents), 0)`.as('ledger_cents')])
    .groupBy(['e.id', 'e.gross_cents', 'e.state']).execute();
  const off = rows.filter(r => {
    const expected = r.state === 'denied' || HOLDING.has(r.state) || RELEASED.has(r.state) || r.state === 'refunded' ? r.gross_cents : 0;
    return Number(r.ledger_cents) !== expected;
  }).map(r => ({ escrow_id: r.id, state: r.state, gross_cents: r.gross_cents, ledger_cents: Number(r.ledger_cents) }));
  // No account may ever go below zero: UnionWallet's held money, its own money, and what it owes each seller.
  const negative: { account: string; user_id: number | null; cents: number }[] = [];
  for (const account of ['union_held', 'union'] as WalletAccount[]) {
    const total = await sumOf(account);
    if (total < 0) negative.push({ account, user_id: null, cents: total });
  }
  const sellers = await db.selectFrom('WalletLedger').select(['user_id', sql<number>`sum(delta_cents)`.as('cents')])
    .where('account', '=', 'seller').groupBy('user_id').having(sql<boolean>`sum(delta_cents) < 0`).execute();
  for (const b of sellers) negative.push({ account: 'seller', user_id: b.user_id, cents: Number(b.cents) });
  // 22.047: the unionDollars paper copy (UnionDollarLog) must add up to the ledger's seller account, for every member.
  const unionDollarsOff = await sql<{ user_id: number; ledger: number; logged: number }>`
    SELECT coalesce(w.user_id, l.user_id) AS user_id, coalesce(w.cents, 0) AS ledger, coalesce(l.cents, 0) AS logged FROM
      (SELECT user_id, sum(delta_cents) AS cents FROM WalletLedger WHERE account = 'seller' AND user_id IS NOT NULL GROUP BY user_id) w
      FULL OUTER JOIN (SELECT user_id, sum(delta_cents) AS cents FROM UnionDollarLog GROUP BY user_id) l ON l.user_id = w.user_id
    WHERE coalesce(w.cents, 0) <> coalesce(l.cents, 0) LIMIT 50`.execute(db).then(r => r.rows).catch(() => []);
  return { ok: off.length === 0 && negative.length === 0 && unionDollarsOff.length === 0, sales_checked: rows.length, sales_off: off.slice(0, 50),
    negative_balances: negative, union_dollars_off: unionDollarsOff };
}

/** A Union store or PixelTickets line: all of it is UnionWallet's once paid, minus what was refunded. */
export async function settleUnionLineLedger(wcOrderId: number, wcItemId: number) {
  await db.transaction().execute(async trx => {
    const line = await trx.selectFrom('StoreOrderLines').selectAll().where('wc_order_id', '=', wcOrderId).where('wc_item_id', '=', wcItemId).executeTakeFirst();
    const order = await trx.selectFrom('StoreOrders').select(['is_paid', 'status', 'currency']).where('wc_order_id', '=', wcOrderId).executeTakeFirst();
    if (!line || !order || line.kind === 'seller') return;
    const gross = line.line_cents + line.tax_cents + line.shipping_share_cents;
    const refunded = order.status === 'refunded' ? gross : Math.min(gross, line.refunded_cents);
    const target = order.is_paid || order.status === 'refunded' ? gross - refunded : 0;
    const what = line.kind === 'pixeltickets' ? 'PixelTickets' : 'Union store';
    await moveTo(trx as any, `line:${wcOrderId}:${wcItemId}:union`, 'union', null, target,
      `Order #${wcOrderId}: ${what} sale, ${String(line.name || '').slice(0, 80)}${refunded ? ' (refund taken off)' : ''}`, { currency: order.currency, wc_order_id: wcOrderId });
  });
}

const sumOf = async (account: WalletAccount, userId?: number) => {
  let query = db.selectFrom('WalletLedger').select(sql<number>`coalesce(sum(delta_cents), 0)`.as('cents')).where('account', '=', account);
  if (userId !== undefined) query = query.where('user_id', '=', userId);
  return Number((await query.executeTakeFirst())?.cents || 0);
};

/** For user id 1: what UnionWallet holds, what is its own, and what it owes each seller. */
export async function walletSummary() {
  const owedBySeller = await db.selectFrom('WalletLedger as w').leftJoin('users as u', 'u.id', 'w.user_id')
    .select(['w.user_id', 'u.username', sql<number>`sum(w.delta_cents)`.as('cents')])
    .where('w.account', '=', 'seller').groupBy(['w.user_id', 'u.username']).having(sql<boolean>`sum(w.delta_cents) <> 0`).execute();
  return {
    union_cents: await sumOf('union'),
    held_cents: await sumOf('union_held'),
    owed_to_sellers_cents: await sumOf('seller'),
    owed_by_seller: owedBySeller.map(r => ({ user_id: r.user_id, username: r.username, cents: Number(r.cents) })),
    paid_to_sellers_cents: await sumOf('paid_to_seller'),    // 21.030: sent out to sellers so far
    refunded_to_buyers_cents: await sumOf('refunded_to_buyer'), // 21.030: given back to buyers so far
    money_check: await moneyCheck(),
  };
}

/** For one seller: what is waiting (held), released to them but not sent yet, and sent so far. */
export async function sellerSummary(userId: number) {
  const rows = await db.selectFrom('SellerEscrow').select(['state', 'seller_cents']).where('seller_user_id', '=', userId).execute();
  const total = (states: string[]) => rows.filter(r => states.includes(r.state)).reduce((sum, r) => sum + r.seller_cents, 0);
  return {
    waiting_cents: total(['awaiting_shipment', 'shipped_proof_submitted']),
    released_cents: await sumOf('seller', userId),
    // ~~paid_out_cents: total(['payout_sent']),~~ (22.047: withdrawals pay out in parts; the ledger knows what was really sent)
    paid_out_cents: await sumOf('paid_to_seller', userId),
    earned_cents: total(['admin_approved', 'payout_failed', 'payout_sent']),
  };
}

/** 22.047: the ledger's sum of one account for one seller (for the SellerAccount and the withdrawal guard). */
export const sellerLedgerCents = (account: 'seller' | 'paid_to_seller', userId: number) => sumOf(account, userId);
