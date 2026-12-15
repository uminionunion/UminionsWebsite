// README 21.026 (V3.06, Salem C, D, H, I): where every cent of a store sale is, written to the database as it moves.
//
//   Three accounts in WalletLedger (one row per movement, rows are never edited; a balance is SUM(delta_cents)):
//     union_held  UnionWallet holding a member's sale (item + tax + shipping share) until user id 1 releases or denies it
//     union       UnionWallet's own money: Union stores 01-30 and PixelTickets (all of it), and the 3% of every released member sale
//     seller      what the Union owes one seller (user_id): +97% when user id 1 releases the sale, back to 0 when the payout is sent
//
//   Nobody writes amounts here by hand. Each sale's rows are worked out from its state ("settle"): the code says what the sale's
//   balance in each account SHOULD be now, and adds one row for the difference. Running it twice adds nothing, and every row says why.
import { sql } from 'kysely';
import { db } from '../db.js';
import { PURCHASE_RETAIN } from './store-log.js';

export type WalletAccount = 'union_held' | 'union' | 'seller';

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
  return delta;
}

const HOLDING = new Set(['awaiting_shipment', 'shipped_proof_submitted']);
const RELEASED = new Set(['admin_approved', 'payout_failed', 'payout_sent']);

/** One member's sale: held while it waits, then 97% to the seller and 3% to UnionWallet, or back to the buyer if denied/refunded. */
export async function settleEscrowLedger(escrowId: number) {
  await db.transaction().execute(async trx => {
    const e = await trx.selectFrom('SellerEscrow').selectAll().where('id', '=', escrowId).executeTakeFirst();
    if (!e) return;
    const order = await trx.selectFrom('StoreOrders').select(['currency']).where('wc_order_id', '=', e.wc_order_id).executeTakeFirst();
    const extra = { currency: order?.currency || 'USD', wc_order_id: e.wc_order_id, escrow_id: e.id };
    const deniedStillHeld = e.state === 'denied' && e.refund_state !== 'done'; // the buyer has not got it back yet
    const held = HOLDING.has(e.state) || deniedStillHeld ? e.gross_cents : 0;
    const released = RELEASED.has(e.state);
    const owed = e.state === 'admin_approved' || e.state === 'payout_failed' ? e.seller_cents : 0;
    const why = e.state === 'denied' ? (e.refund_state === 'done' ? 'sale denied, buyer refunded' : 'sale denied, refund not done yet')
      : e.state === 'refunded' ? 'refunded to the buyer' : e.state === 'payout_sent' ? `payout sent${e.payout_reference ? ` (${e.payout_reference})` : ''}`
      : released ? 'released by user id 1' : `sale #${e.id} paid, held until shipping is approved`;
    await moveTo(trx as any, `escrow:${e.id}:held`, 'union_held', null, held, `Sale #${e.id}, order #${e.wc_order_id}: ${why}`, extra);
    await moveTo(trx as any, `escrow:${e.id}:seller`, 'seller', e.seller_user_id, owed, `Sale #${e.id}, order #${e.wc_order_id}: ${why}`, extra);
    await moveTo(trx as any, `escrow:${e.id}:union`, 'union', null, released ? e.union_cents : 0, `Sale #${e.id}, order #${e.wc_order_id}: the Union's 3%`, extra);
  });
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
  };
}

/** For one seller: what is waiting (held), released to them but not sent yet, and sent so far. */
export async function sellerSummary(userId: number) {
  const rows = await db.selectFrom('SellerEscrow').select(['state', 'seller_cents']).where('seller_user_id', '=', userId).execute();
  const total = (states: string[]) => rows.filter(r => states.includes(r.state)).reduce((sum, r) => sum + r.seller_cents, 0);
  return {
    waiting_cents: total(['awaiting_shipment', 'shipped_proof_submitted']),
    released_cents: await sumOf('seller', userId),
    paid_out_cents: total(['payout_sent']),
    earned_cents: total(['admin_approved', 'payout_failed', 'payout_sent']),
  };
}
