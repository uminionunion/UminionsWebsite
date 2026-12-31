// README 22.047 + 23.6 (Salem, 2026-12-19): unionDollars, and what a seller owes after a refund.
//
//   "when a user id 1 admin releases the money and 97% of it goes back to the seller who sold the item. Lets have the money then appear as
//    a useable inventory item known as: "unionDollars". So if it shows as $100, it still shows as $100; but as $100 unionDollars".
//   "when they click "withdraw" itd be "from whatever amount of unionDollars" they have; that would be equal to 1 us dollar for 1 unionDollar"
//   "if they wish to use any of their unionDollars on pixelTickets or other future items; theyll be able to."
//   "If theyre in the negative they gotta pay it off with roundedDown pixelTickets' worth amount. So if the fee is $2.14 and they owe $2.14
//    now cause of refund. They cant sell anymore till its paid off buy buying $2 worth of pixelTickets or $2 worth of unionDollars is used
//    to pay it off. Its not automatic and log every unionDollar from how it arrived from approval to used where so we paper copy logs."
//
// One truth, one paper copy:
//   * A seller's unionDollars ARE the ledger's `seller` account for them (wallet.ts): +97% of what is left after tax and card fee when user
//     id 1 approves the shipping photos, − what they spend or withdraw. 1 unionDollar = 1 US cent ×100 (stored in cents, shown as dollars).
//   * Every row on that account writes one UnionDollarLog row in the same transaction (wallet.ts logUnionDollars): kind (approved, spent,
//     withdrawn, debt-payoff, opening), what for, the sale / order / withdrawal it belongs to, and the balance after. The log is append-only.
//   * Available to spend or withdraw = the balance minus withdrawals already on their way.
//
// Ways to use unionDollars (each one logged first in StoreActionLog, one request_key = one use, never twice):
//   1. PixelTickets (spendOnPixelTickets): a pack at its WooCommerce price. Ledger: seller − price, union + price (the Union sells the
//      tickets); the tickets are added in the same transaction (inventory.ts allows a `uniondollars:` ref only when this transaction already
//      holds the matching UnionDollarLog row).
//   2. Paying off what the seller owes (payDebt, method 'uniondollars').
//   3. Withdraw (withdrawals.ts), once Stripe Connect is on (README 23.4).
//   4. LATER (not built; Salem 22.049: "Users can only use unionDollars for pixelTickets for now"; README 23.6 "Connecting unionDollars to
//      anything else later"): a WooCommerce "Pay with unionDollars" payment method, so a
//      buyer can pay for another member's item; the item's own sale then goes through escrow like any other.
//
// Owing (seller_debt): a denied or refunded sale gives the buyer everything back, but Stripe keeps its card fee, so the seller owes it (and a
// sale whose costs were bigger than the sale leaves the difference owed). While a seller owes anything they can't put items up or have
// their items added to carts (sellingPaused). Paying off is never automatic: the seller presses one of two buttons in their SellerAccount:
//   ~~rounded DOWN, the cents left over written off by the Union~~ (22.048, Salem: "debts should be rounded up with a roondingUpPenaltyFee
//   being the reason for rounding up when going to debt. The rounding up being to reach wholeNumber." / payoff tickets into the inventory:
//   "of course."):
//   * unionDollars: pays the owed amount rounded UP to the next whole dollar ($2.14 → $3.00; $2.00 stays $2.00; 33¢ → $1.00).
//   * PixelTickets: buys whole 1-ticket packs ($2 each) covering the owed amount, rounded UP ($2.14 → 2 packs = $4.00). The pack goes through
//     the normal checkout; when the paid order arrives the payoff is applied once (applyDebtPayoffFromOrder in orders.ts) AND the tickets go
//     into the seller's inventory like any bought tickets.
//   The extra cents above what was owed are the "roundingUpPenaltyFee": ledger union + fee, logged with that reason, shown before they press.
//   So the Union absorbs nothing. Rounding lives in roundUpDollars / ticketsFor below (README 23.6).
import { sql } from 'kysely';
import { db } from '../db.js';
// ~~import { sendSystemNotice } from '../umimail.js';~~ (22.048: through store-mail.ts, which keeps a copy of every store umiMail)
import { sendSystemNotice } from './store-mail.js';
import { logAction, setActionState } from './store-log.js';
import { ledgerRow } from './wallet.js';
import { creditPixelTicketsIn } from '../inventory.js';

export const TICKET_VALUE_CENTS = 200; // a 1-ticket pack is $2 (Black · 1 · $2); used to work out a PixelTickets payoff
const PAYOFF_EXPIRES_MS = 24 * 3600_000; // a PixelTickets payoff waits a day for its order, then expires (nothing was paid)
const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const now = () => new Date().toISOString();
type Trx = typeof db;

async function sumAccount(trx: Trx, account: string, userId: number) {
  const row = await trx.selectFrom('WalletLedger').select(sql<number>`coalesce(sum(delta_cents), 0)`.as('cents')).where('account', '=', account as any).where('user_id', '=', userId).executeTakeFirst();
  return Number(row?.cents || 0);
}
async function onTheWay(trx: Trx, userId: number) {
  const row = await trx.selectFrom('SellerWithdrawals').select(sql<number>`coalesce(sum(amount_cents), 0)`.as('cents')).where('seller_user_id', '=', userId).where('state', 'in', ['queued', 'sending']).executeTakeFirst();
  return Number(row?.cents || 0);
}
/** The seller's unionDollars (cents) and what of it can be used now (minus withdrawals on their way). */
export async function unionDollarsOf(userId: number, trx: Trx = db) {
  const balance = Math.max(0, await sumAccount(trx, 'seller', userId));
  return { balance, available: Math.max(0, balance - await onTheWay(trx, userId)) };
}
/** What the seller owes (cents, 0 when nothing). */
export async function debtOf(userId: number, trx: Trx = db) {
  return Math.max(0, -(await sumAccount(trx, 'seller_debt', userId)));
}
/** While a seller owes anything, they can't put items up or have them added to carts (Salem: "They cant sell anymore till its paid off"). */
export async function sellingPaused(userId: number | null | undefined) {
  return !!userId && (await debtOf(userId)) > 0;
}
export const SELLING_PAUSED_TEXT = (owed: number) => `You owe ${money(owed)} from a refunded sale (Stripe keeps its card fee on refunds). Pay it off in Home → My Store → SellerAccount to sell again.`;

// ~~export const roundDownDollars = (owed: number) => (owed >= 100 ? Math.floor(owed / 100) * 100 : owed);~~ (22.048: Salem: round UP)
// ~~export const ticketsFor = (owed: number) => Math.max(1, Math.floor(owed / TICKET_VALUE_CENTS));~~
/** Salem's rounding (22.048): up to the next whole dollar; the extra is the roundingUpPenaltyFee. */
export const roundUpDollars = (owed: number) => Math.ceil(Math.max(0, owed) / 100) * 100;
/** PixelTickets payoff: whole 1-ticket packs covering the owed amount, rounded up; at least 1. */
export const ticketsFor = (owed: number) => Math.max(1, Math.ceil(owed / TICKET_VALUE_CENTS));
export const PENALTY_NAME = 'roundingUpPenaltyFee';

/** The seller's unionDollars log, newest first (their own; user id 1 can read anyone's). */
export async function unionDollarLog(userId: number, limit = 50) {
  return db.selectFrom('UnionDollarLog').select(['id', 'delta_cents', 'balance_after_cents', 'kind', 'purpose', 'escrow_id', 'wc_order_id', 'withdrawal_id', 'created_at'])
    .where('user_id', '=', userId).orderBy('id', 'desc').limit(Math.max(1, Math.min(500, limit))).execute();
}

/** What the SellerAccount shows about owing, and what each payoff button would take. */
export async function debtSummary(userId: number) {
  const owed = await debtOf(userId);
  const pending = await db.selectFrom('SellerDebtPayoffs').select(['id', 'tickets', 'pay_cents', 'created_at']).where('user_id', '=', userId).where('state', '=', 'pending')
    .where('created_at', '>', new Date(Date.now() - PAYOFF_EXPIRES_MS).toISOString()).orderBy('id', 'desc').executeTakeFirst();
  if (!owed) return { owed_cents: 0, selling_paused: false, pending_payoff: null };
  const pay = roundUpDollars(owed);
  const tickets = ticketsFor(owed);
  const ticketPay = tickets * TICKET_VALUE_CENTS;
  return {
    owed_cents: owed, selling_paused: true,
    // ~~writeoff_cents~~ (22.048: rounded up; the extra is the roundingUpPenaltyFee)
    with_uniondollars: { pay_cents: pay, penalty_cents: pay - owed },
    with_pixeltickets: { tickets, pay_cents: ticketPay, penalty_cents: ticketPay - owed },
    pending_payoff: pending ? { id: Number(pending.id), tickets: Number(pending.tickets), created_at: pending.created_at } : null,
  };
}

export type UseResult = { ok: boolean; status?: number; error?: string; again?: boolean; tickets?: number; tokens?: number; cents?: number; payoffId?: number; wcId?: number; quantity?: number };
const fail = (status: number, error: string): UseResult => ({ ok: false, status, error });
const keyOk = (key: string) => /^[A-Za-z0-9-]{8,64}$/.test(key);
async function packFor(filter: { wcId?: number; tickets?: number }) {
  let query = db.selectFrom('WooProducts').select(['wc_id', 'name', 'price', 'pixeltickets']).where('pixeltickets', '>', 0).where('purchasable', '=', 1)
    .where('missing_since', 'is', null).where('status', '=', 'publish');
  if (filter.wcId) query = query.where('wc_id', '=', filter.wcId);
  if (filter.tickets) query = query.where('pixeltickets', '=', filter.tickets);
  return query.orderBy('wc_id').executeTakeFirst();
}
const priceCents = (price: unknown) => { const n = Number(price); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0; };

/** 1. PixelTickets with unionDollars: the pack's price leaves the seller's unionDollars, the Union receives it, the tickets arrive. */
export async function spendOnPixelTickets(userId: number, body: { wc_id?: unknown; request_key?: unknown }): Promise<UseResult> {
  const wcId = Number(body.wc_id);
  const key = String(body.request_key || '').trim();
  if (!Number.isInteger(wcId) || wcId <= 0 || !keyOk(key)) return fail(400, 'Pick a PixelTickets pack.');
  const pack = await packFor({ wcId });
  const cents = pack ? priceCents(pack.price) : 0;
  if (!pack || !cents) return fail(404, 'That PixelTickets pack is not for sale right now.');
  const tickets = Number(pack.pixeltickets);
  const ref = `ud-px:${userId}:${key}`;
  const again = await db.selectFrom('PixelTicketLedger').select('id').where('ref', '=', `uniondollars:${userId}:${key}`).executeTakeFirst();
  if (again) return { ok: true, again: true, tickets, cents };
  await logAction(ref, 'uniondollars-pixeltickets', String(userId), 'purchase', { wc_id: wcId, tickets, cents });
  let problem = '';
  await db.transaction().execute(async trx => {
    const { available } = await unionDollarsOf(userId, trx as any);
    if (available < cents) { problem = `That pack is ${money(cents)} and you have ${money(available)} unionDollars to use.`; return; }
    await ledgerRow(trx as any, 'seller', userId, -cents, `${tickets} PixelTicket${tickets === 1 ? '' : 's'} bought with unionDollars (${pack.name})`, `${ref}:seller`,
      { kind: 'spent', detail: { for: 'pixeltickets', tickets, wc_id: wcId } });
    await ledgerRow(trx as any, 'union', null, cents, `PixelTickets sold for unionDollars to user ${userId} (${pack.name})`, `${ref}:union`);
    const added = await creditPixelTicketsIn(trx, userId, tickets, `uniondollars:${userId}:${key}`, `bought with ${money(cents)} unionDollars (${pack.name})`);
    if (added !== tickets) throw new Error('the tickets could not be added');
  }).catch(error => { problem = problem || `Nothing was spent: ${(error as Error).message}.`; });
  if (problem) { await setActionState(ref, 'failed', problem); return fail(409, problem); }
  await setActionState(ref, 'confirmed');
  return { ok: true, tickets, cents };
}

/**
 * 5. umiRO (README umiro Part 1, "unionDollars to Union Tokens", round 153; Salem, 2026-12-26: "allow this character, "Salem", be able to
 *    exchange 1 unionDollar for 10 unionTokens. This way if a user has any unionDollars, the option to convert unionDollars to unionTokens
 *    is doable"). Rate changed 2026-12-31 (Salem: "it should be 1 union token equals 1 unionDollar"). Only the umiRO portal calls this, with the member's own login cookie from their game connection, after the member
 *    confirmed the amount with the NPC "Salem" in the game. One way (tokens never turn back into unionDollars), whole dollars only (any
 *    number up to what the member has, since MiniPatchesAgain). Ledger: seller − the dollars, union + the same (the Union sells the tokens, as with PixelTickets), logged in
 *    UnionDollarLog (kind 'spent'). One request_key = one exchange: asked again, it answers again:true and takes nothing more.
 *    Nothing is ever paid by the Union.
 */
export const UMIRO_TOKENS_PER_DOLLAR = 1; // ~~10~~ (Salem, 2026-12-31: "it should be 1 union token equals 1 unionDollar")
// OneeeMorePatchhh (Salem, 2026-12-28): every umiRO world has its own exchange, and each world's tokens stay on that world. The portal
// says which world (Salem's when it doesn't, as before).
const UMIRO_WORLD_NAMES: Record<string, string> = { salem: "Salem's Server", loki: "Loki's Server", odin: "Athena's Server" };
const UMIRO_EXCHANGERS: Record<string, string> = { salem: 'Salem outside the Payon weapon shop', loki: 'the Union Token Exchanger in Prontera', odin: 'the Union Token Exchanger in Prontera' };
export async function spendOnUnionTokens(userId: number, body: { dollars?: unknown; request_key?: unknown; character?: unknown; world?: unknown }): Promise<UseResult> {
  const world = typeof body.world === 'string' && body.world in UMIRO_WORLD_NAMES ? body.world : 'salem';
  const worldName = UMIRO_WORLD_NAMES[world];
  const dollars = Number(body.dollars);
  const key = String(body.request_key || '').trim();
  const character = String(body.character || '').replace(/[^\x20-\x7e]/g, '').slice(0, 30);
  // Salem (2026-12-31, MiniPatchesAgain): "if someone wants to exchange unionDollars for unionTokens; however many unionDollars they have;
  // they can here; once done; its irreversible." Any whole number of dollars up to what they have (the check below); 1000000 at most.
  if (!Number.isInteger(dollars) || dollars < 1 || dollars > 1000000 || !keyOk(key)) return fail(400, 'Pick a whole number of unionDollars.');
  const cents = dollars * 100;
  const tokens = dollars * UMIRO_TOKENS_PER_DOLLAR;
  const ref = `ud-umiro:${userId}:${key}`;
  const again = await db.selectFrom('WalletLedger').select('id').where('ref', '=', `${ref}:seller`).executeTakeFirst();
  if (again) return { ok: true, again: true, cents, tokens };
  await logAction(ref, 'uniondollars-umiro-tokens', String(userId), 'purchase', { dollars, tokens, character, world });
  let problem = '';
  await db.transaction().execute(async trx => {
    const { available } = await unionDollarsOf(userId, trx as any);
    if (available < cents) { problem = `That's ${money(cents)} and you have ${money(available)} unionDollars to use.`; return; }
    await ledgerRow(trx as any, 'seller', userId, -cents, `${tokens} Union Tokens on umiRO's ${worldName}${character ? ` for ${character}` : ''} (1 unionDollar = ${UMIRO_TOKENS_PER_DOLLAR} token${UMIRO_TOKENS_PER_DOLLAR === 1 ? '' : 's'})`, `${ref}:seller`,
      { kind: 'spent', detail: { for: 'umiro-union-tokens', tokens, dollars, character, world } });
    await ledgerRow(trx as any, 'union', null, cents, `umiRO Union Tokens (${worldName}) sold for unionDollars to user ${userId} (${tokens} tokens${character ? `, ${character}` : ''})`, `${ref}:union`);
  }).catch(error => { problem = problem || `Nothing was spent: ${(error as Error).message}.`; });
  if (problem) { await setActionState(ref, 'failed', problem); return fail(409, problem); }
  await setActionState(ref, 'confirmed');
  await sendSystemNotice([userId], 'unionDollars exchanged for Union Tokens', `You exchanged ${money(cents)} unionDollars for ${tokens} Union Tokens${character ? ` for your character ${character}` : ''} on umiRO's ${worldName}, with ${UMIRO_EXCHANGERS[world]}. These tokens stay on ${worldName}. Union Tokens can't be turned back into unionDollars.`, null, true, true,
    { kind: 'uniondollars-umiro-tokens', amounts: { cents, tokens, dollars } }).catch(() => { /* the exchange stands; the notice is a courtesy */ });
  return { ok: true, cents, tokens };
}

/** 2. Paying off what the seller owes. Never automatic: this runs only when the seller presses a payoff button. */
export async function payDebt(userId: number, body: { method?: unknown; request_key?: unknown }): Promise<UseResult> {
  const method = String(body.method || '');
  const key = String(body.request_key || '').trim();
  if (!['uniondollars', 'pixeltickets'].includes(method) || !keyOk(key)) return fail(400, 'Pick how to pay it off: unionDollars or PixelTickets.');
  const same = await db.selectFrom('SellerDebtPayoffs').selectAll().where('user_id', '=', userId).where('request_key', '=', key).executeTakeFirst();
  if (same) return { ok: true, again: true, payoffId: Number(same.id) };
  const owed = await debtOf(userId);
  if (!owed) return fail(409, 'You don\'t owe anything.');
  const ref = `debt:${userId}:${key}`;
  if (method === 'uniondollars') {
    const pay = roundUpDollars(owed);
    const penalty = pay - owed; // 22.048: the roundingUpPenaltyFee
    await logAction(ref, 'debt-payoff', String(userId), 'purchase', { method, owed, pay, [PENALTY_NAME]: penalty });
    let problem = '';
    let payoffId = 0;
    await db.transaction().execute(async trx => {
      const nowOwed = await debtOf(userId, trx as any);
      if (nowOwed !== owed) { problem = 'What you owe just changed. Please look again.'; return; }
      const { available } = await unionDollarsOf(userId, trx as any);
      if (available < pay) { problem = `Paying it off takes ${money(pay)} unionDollars and you have ${money(available)}.`; return; }
      const row = await trx.insertInto('SellerDebtPayoffs').values({ user_id: userId, method, request_key: key, owed_cents: owed, pay_cents: pay, writeoff_cents: 0, rounding_penalty_cents: penalty, state: 'paid', paid_at: now() } as any).returning('id').executeTakeFirstOrThrow();
      payoffId = Number(row.id);
      await ledgerRow(trx as any, 'seller', userId, -pay, `Paid off what was owed (${money(owed)}) with unionDollars, rounded up to ${money(pay)}${penalty ? ` (${money(penalty)} ${PENALTY_NAME})` : ''}`, `${ref}:seller`, { kind: 'debt-payoff', detail: { payoff_id: payoffId, owed, [PENALTY_NAME]: penalty } });
      await ledgerRow(trx as any, 'seller_debt', userId, owed, `Paid off: ${money(owed)} with unionDollars (payoff #${payoffId})`, `${ref}:debt`);
      if (penalty > 0) await ledgerRow(trx as any, 'union', null, penalty, `${PENALTY_NAME}: ${money(penalty)} from user ${userId}, rounding ${money(owed)} up to ${money(pay)} (payoff #${payoffId})`, `${ref}:penalty`);
    }).catch(error => { problem = problem || `Nothing changed: ${(error as Error).message}.`; });
    if (problem) { await setActionState(ref, 'failed', problem); return fail(409, problem); }
    await setActionState(ref, 'confirmed');
    await sendSystemNotice([userId], `Paid off: you can sell again`, `You paid ${money(pay)} unionDollars for the ${money(owed)} you owed${penalty ? `, rounded up to the whole dollar: ${money(penalty)} ${PENALTY_NAME}` : ''}. Payoff #${payoffId}. Your items can be bought again.`, null, true, true,
      { kind: 'debt-payoff', payoffId, amounts: { owed_cents: owed, paid_cents: pay, [PENALTY_NAME + '_cents']: penalty, method: 'uniondollars' } });
    return { ok: true, payoffId, cents: pay };
  }
  // PixelTickets: start a payoff; the seller checks out the 1-ticket packs, and the paid order applies it (applyDebtPayoffFromOrder).
  const pack = await packFor({ tickets: 1 });
  if (!pack) return fail(409, 'The 1-PixelTicket pack is not for sale right now, so this payoff can\'t start. Please use unionDollars or try later.');
  const tickets = ticketsFor(owed);
  if (tickets > 99) return fail(409, 'That is more than 99 PixelTicket packs in one checkout. Please pay it off with unionDollars.');
  const counts = tickets * TICKET_VALUE_CENTS; // 22.048: rounded up to whole packs; the extra is the roundingUpPenaltyFee
  await logAction(ref, 'debt-payoff', String(userId), 'purchase', { method, owed, tickets, pay: counts, [PENALTY_NAME]: counts - owed });
  await db.updateTable('SellerDebtPayoffs').set({ state: 'cancelled' }).where('user_id', '=', userId).where('state', '=', 'pending').execute(); // only the newest one counts
  const row = await db.insertInto('SellerDebtPayoffs').values({ user_id: userId, method, request_key: key, owed_cents: owed, pay_cents: counts, writeoff_cents: 0, rounding_penalty_cents: counts - owed, tickets, state: 'pending' } as any).returning('id').executeTakeFirstOrThrow();
  await setActionState(ref, 'done', null, { payoff_id: Number(row.id) });
  return { ok: true, payoffId: Number(row.id), wcId: Number(pack.wc_id), quantity: tickets };
}

/**
 * A paid order with 1-ticket packs from a seller who started a PixelTickets payoff in the last day: the payoff is applied once.
 * ~~those tickets are the payment (orders.ts then does NOT add them to the inventory)~~ (22.048, Salem: "of course" they go into the
 * inventory): orders.ts adds the tickets as usual. Returns true when this line paid off a debt.
 */
export async function applyDebtPayoffFromOrder(wcOrderId: number, line: { wc_item_id: number; quantity: number; pixeltickets_each: number }, buyerId: number | null): Promise<boolean> {
  if (!buyerId || Number(line.pixeltickets_each) !== 1) return false;
  const already = await db.selectFrom('SellerDebtPayoffs').select('id').where('wc_order_id', '=', wcOrderId).where('state', '=', 'paid').executeTakeFirst();
  if (already) return true;
  const payoff = await db.selectFrom('SellerDebtPayoffs').selectAll().where('user_id', '=', buyerId).where('method', '=', 'pixeltickets').where('state', '=', 'pending')
    .where('tickets', '=', Number(line.quantity)).where('created_at', '>', new Date(Date.now() - PAYOFF_EXPIRES_MS).toISOString()).orderBy('id', 'desc').executeTakeFirst();
  if (!payoff) return false;
  const ref = `debt-px:${payoff.id}`;
  let applied = false;
  await db.transaction().execute(async trx => {
    const changed = await trx.updateTable('SellerDebtPayoffs').set({ state: 'paid', wc_order_id: wcOrderId, paid_at: now() }).where('id', '=', payoff.id).where('state', '=', 'pending').executeTakeFirst();
    if (!Number(changed.numUpdatedRows)) return;
    const owedNow = await debtOf(buyerId, trx as any);
    const paid = Number(payoff.pay_cents);
    const counts = Math.min(paid, owedNow);
    const penalty = Math.max(0, paid - counts);
    // The ticket money already arrived as a Union sale (line:<order>:<item>:union); what was owed now counts as the payoff, and the rest of
    // it is the roundingUpPenaltyFee (two rows, so the paper trail names it). ~~rounded-down write-off~~ (22.048)
    await ledgerRow(trx as any, 'seller_debt', buyerId, counts, `Paid off with ${payoff.tickets} PixelTicket${payoff.tickets === 1 ? '' : 's'} bought in order #${wcOrderId} (payoff #${payoff.id})`, `${ref}:debt`);
    await ledgerRow(trx as any, 'union', null, -counts, `Order #${wcOrderId}: ${money(counts)} of the PixelTickets money counted as user ${buyerId}'s payoff (payoff #${payoff.id})`, `${ref}:union`);
    if (penalty > 0) {
      await ledgerRow(trx as any, 'union', null, -penalty, `Order #${wcOrderId}: ${money(penalty)} of the PixelTickets money, rounded up (payoff #${payoff.id})`, `${ref}:penalty-from-sale`);
      await ledgerRow(trx as any, 'union', null, penalty, `${PENALTY_NAME}: ${money(penalty)} from user ${buyerId}, rounding ${money(counts)} up to ${money(paid)} (payoff #${payoff.id})`, `${ref}:penalty`);
    }
    applied = true;
  });
  if (applied) {
    await logAction(`debt-payoff-applied:${payoff.id}`, 'debt-payoff', String(buyerId), 'purchase', { payoff_id: payoff.id, wc_order_id: wcOrderId }).then(() => setActionState(`debt-payoff-applied:${payoff.id}`, 'confirmed'));
    await sendSystemNotice([buyerId], 'Paid off: you can sell again', `Your ${payoff.tickets} PixelTicket${payoff.tickets === 1 ? '' : 's'} from order #${wcOrderId} paid off the ${money(Number(payoff.owed_cents))} you owed${Number(payoff.pay_cents) > Number(payoff.owed_cents) ? `, rounded up to whole packs: ${money(Number(payoff.pay_cents) - Number(payoff.owed_cents))} ${PENALTY_NAME}` : ''}. The tickets are in your inventory too. Payoff #${payoff.id}. Your items can be bought again.`, null, true, true,
      { kind: 'debt-payoff', wcOrderId, payoffId: payoff.id, amounts: { owed_cents: payoff.owed_cents, paid_cents: payoff.pay_cents, [PENALTY_NAME + '_cents']: Number(payoff.pay_cents) - Number(payoff.owed_cents), tickets: payoff.tickets, method: 'pixeltickets' } });
  }
  return applied;
}
