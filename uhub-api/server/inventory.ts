// README 22.038 (Salem 2026-12-17): the member's inventory, shown at the bottom of Home ("My Inventory") and in Million-Pixel#23.
//
//   "Inventory needs easy way to add items, so other 10,000 buttons can add items to inventory"  (Salem)
//
// How a button adds an item (eItems, eProducts, anything later):
//   1. Give the item a kind in INVENTORY_KINDS below (name, what it is used for, which button uses it). The browser side has the same
//      list in includes/uhub/src/lib/inventory.ts (how it looks and which button "Use" opens).
//   2. On the SERVER, where the purchase or the reward is confirmed (never because a browser says so), call
//      addInventoryItem(userId, { kind, itemKey, delta, ref, reason, source }). `ref` is unique for that one purchase or reward
//      (for a WooCommerce order: `wc:<order>:<line>`), so the same purchase can never be counted twice, even when the payment
//      nudge comes three times. A refund is the same call with a negative delta and its own ref (`wc-refund:<order>:<line>`).
//   3. That's all: GET /api/inventory now lists it for that member, Home → My Inventory shows it, and the change is in the ledger.
//
// PixelTickets are the first kind. They keep their own tables from 21.010 (MillionPixelUserTickets = the balance, PixelTicketLedger =
// every change), so addInventoryItem(…, { kind: 'pixeltickets' }) writes there. Every other kind goes into UserInventoryItems (the
// balance) + UserInventoryLedger (every change, kept for good, like PixelTicketLedger).
// Tickets only arrive after the payment is confirmed: store/orders.ts re-reads the order from WordPress, and only an order that
// WooCommerce marks paid (processing / completed, which happens after Stripe confirms the payment) calls this, once per line.
import { Router, Request, Response } from 'express';
import { sql } from 'kysely';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';
import { noteMillionPixel } from './million-pixel-stats.js';
import { ticketColourCounts, ticketColoursText } from './pixel-ticket-colours.js'; // 22.040

export type InventoryKind = { name: string; unit: string; usedFor: string; usedIn: string | null };
export const INVENTORY_KINDS: Record<string, InventoryKind> = {
  pixeltickets: { name: 'PixelTickets', unit: 'PixelTicket', usedFor: 'Paint pixels on the Million-Pixel board', usedIn: 'Million-Pixel#23' },
  // 22.082 (Salem 2026-12-30, MiiiiniPatch): unionTokens bought in the UnionArena#25 store ("1 -UnionToken" … "100 -UnionToken"), spent in
  // umiRO (server/union-tokens.ts). Added only for a paid order line (checkBoughtUnionTokens below); taken only by a umiRO purchase.
  uniontokens: { name: 'unionTokens', unit: 'unionToken', usedFor: 'Spend in umiRO: character slots, races at the Union Mirror, the Ghost race', usedIn: 'umiRO' },
  // Next kinds go here, e.g. eitem: { name: 'eItems', unit: 'eItem', usedFor: '…', usedIn: '<the button that uses them>' }.
};
const KIND_PATTERN = /^[a-z][a-z0-9_-]{1,39}$/;
const KEY_PATTERN = /^[A-Za-z0-9_.:-]{1,80}$/;

// 22.040 (Salem 2026-12-17): "in the logs we are careful about tracking where each pixelTicket came from and went because that does
// represent money … Only bought tickets go into inventory. Only bought tickets get logged into database first; and from the database
// once purchase went through that number is updated in that users account's inventory once confirmed that purchase went through."
//   * Every ledger row now says where the tickets came from or went (`source`) and the balance right after it (`balance_after`), so the
//     ledger read top to bottom always adds up to the balance (Traffic page 20 "Ticket check" flags any account where it doesn't).
//   * Tickets are ADDED only for a WooCommerce order line that is already in the database as PAID (StoreOrders.is_paid = 1, stored by
//     store/orders.ts after re-reading the order from WordPress), for exactly that line's amount (quantity × tickets per pack), to the
//     account that bought it (or, for an order bought while logged out, the account user id 1 credits it to). Anything else is refused.
//   * Taking tickets back (refund, paint) records what was really taken, so the balance never goes below 0 and the ledger stays true.
//   The one other way tickets were added: user id 1 gave user id 3 one of each colour (scripts/init-sweep-batches.cjs, source
//   'admin-grant'). Those are REAL tickets (Salem: "these are real"), counted like any other; the ledger only says where they came from.
export type TicketSource = 'purchase' | 'refund' | 'spend' | 'gift' | 'gift-removed' | 'admin-grant' | 'gardenbux' | 'uniondollars' | 'welcome' | 'other'; // 22.041: + gardenbux; 22.047: + uniondollars; 22.050: + welcome
/** Where a ledger row's tickets came from or went, from its ref. */
export function ticketSourceOf(ref: string): TicketSource {
  if (ref.startsWith('wc:')) return 'purchase';
  if (ref.startsWith('wc-refund:')) return 'refund';
  if (ref.startsWith('spend:')) return 'spend';
  if (ref.startsWith('gift-removed:')) return 'gift-removed';
  if (ref.startsWith('gift:')) return 'gift';
  if (ref.startsWith('admin-grant:')) return 'admin-grant';
  if (ref.startsWith('gardenbux:')) return 'gardenbux'; // 22.041: a Black ticket won in TheGardenBux (a post reached +10, +20 …)
  if (ref.startsWith('uniondollars:')) return 'uniondollars'; // 22.047: bought with the member's unionDollars
  if (ref.startsWith('welcome:')) return 'welcome'; // 22.050: the first 1,000 members' 3 Black tickets (server/welcome-gift.ts)
  return 'other';
}

/** Throws unless `delta` PixelTickets may be ADDED for this ref: a paid WooCommerce order line, its exact amount, its buyer. */
async function checkBoughtTickets(trx: any, userId: number, delta: number, ref: string) {
  const match = /^wc:(\d+):(\d+)$/.exec(ref);
  if (!match) throw new Error('PixelTickets are only added for a paid store order (ref wc:<order>:<line>).');
  const [orderId, itemId] = [Number(match[1]), Number(match[2])];
  const order = await trx.selectFrom('StoreOrders').select(['is_paid', 'buyer_user_id']).where('wc_order_id', '=', orderId).executeTakeFirst();
  if (!order || Number(order.is_paid) !== 1) throw new Error(`PixelTickets refused: order #${orderId} is not stored as paid.`);
  const line = await trx.selectFrom('StoreOrderLines').select(['kind', 'quantity', 'pixeltickets_each']).where('wc_order_id', '=', orderId).where('wc_item_id', '=', itemId).executeTakeFirst();
  if (!line || line.kind !== 'pixeltickets') throw new Error(`PixelTickets refused: order #${orderId} has no PixelTickets line ${itemId}.`);
  const amount = Number(line.quantity) * Number(line.pixeltickets_each);
  if (amount !== delta) throw new Error(`PixelTickets refused: order #${orderId} line ${itemId} is worth ${amount}, not ${delta}.`);
  if (order.buyer_user_id != null && Number(order.buyer_user_id) !== userId) throw new Error(`PixelTickets refused: order #${orderId} belongs to another account.`);
}

/** Adds (only for a paid order line) or takes back PixelTickets once per ref. The balance never goes below 0. Returns true when counted. */
/**
 * 22.041 (Salem): "Its very important that the tickets in the database … tells us that it came from TheGardenBux". A Black ticket won
 * in TheGardenBux is added only when THIS transaction already holds its GardenBuxRewards row (one row per post per +10 mark, written by
 * server/gardenbux.ts after its own checks: the switch is on, the member is under 100, not banned). Exactly 1 ticket, for that post's
 * owner. Anything else is refused, so nobody can add tickets by calling this with a made-up gardenbux ref.
 */
/**
 * 22.047 (Salem): PixelTickets bought with unionDollars are added only when THIS transaction already holds the UnionDollarLog row that spent
 * them (store/union-dollars.ts spendOnPixelTickets: kind 'spent', for 'pixeltickets', the same member and exactly this many tickets).
 */
async function checkUnionDollarTickets(trx: any, userId: number, delta: number, ref: string) {
  const match = /^uniondollars:(\d+):([A-Za-z0-9-]{8,64})$/.exec(ref);
  if (!match) return false;
  const spent = await trx.selectFrom('UnionDollarLog').select(['user_id', 'delta_cents', 'kind', 'detail_json']).where('ref', '=', `ud:ud-px:${match[1]}:${match[2]}:seller`).executeTakeFirst();
  let detail: any = {};
  try { detail = JSON.parse(spent?.detail_json || '{}'); } catch { detail = {}; }
  if (!spent || Number(spent.user_id) !== userId || Number(match[1]) !== userId || spent.kind !== 'spent' || Number(spent.delta_cents) >= 0 || detail.for !== 'pixeltickets' || Number(detail.tickets) !== delta) {
    throw new Error(`PixelTickets refused: ${ref} has no matching unionDollars payment.`);
  }
  return true;
}

/**
 * 22.050 (Salem): the first 1,000 members' welcome gift is added only when THIS transaction already holds that member's WelcomeGifts row
 * (server/welcome-gift.ts: place 1–1,000, written once), for exactly its number of tickets. Anything else is refused.
 */
async function checkWelcomeTickets(trx: any, userId: number, delta: number, ref: string) {
  const match = /^welcome:first1000:(\d+)$/.exec(ref);
  if (!match) return false;
  const gift = await trx.selectFrom('WelcomeGifts').select(['user_id', 'tickets', 'place']).where('user_id', '=', userId).executeTakeFirst();
  if (!gift || Number(match[1]) !== userId || Number(gift.tickets) !== delta || Number(gift.place) < 1 || Number(gift.place) > 1000) {
    throw new Error(`PixelTickets refused: ${ref} is not a welcome gift for this member.`);
  }
  return true;
}

async function checkGardenBuxTickets(trx: any, userId: number, delta: number, ref: string) {
  const match = /^gardenbux:(\d+):(\d+)$/.exec(ref);
  if (!match) return false;
  if (delta !== 1) throw new Error('TheGardenBux gives exactly 1 Black ticket per mark.');
  const reward = await trx.selectFrom('GardenBuxRewards').select(['user_id']).where('post_id', '=', Number(match[1])).where('mark', '=', Number(match[2]))
    .where('ref', '=', ref).executeTakeFirst();
  if (!reward || Number(reward.user_id) !== userId) throw new Error(`PixelTickets refused: ${ref} is not a TheGardenBux reward for this member.`);
  return true;
}

/**
 * 22.082 (Salem, MiiiiniPatch): "when they pay; and our database confirmed they paid; then the database can release such unionTokens into
 * their uminion user's inventory (like where the pixelTickets go)". unionTokens are ADDED only for a WooCommerce order line that is stored as
 * PAID, of kind 'uniontokens', for exactly quantity × tokens per pack, to its buyer. Anything else is refused.
 */
async function checkBoughtUnionTokens(trx: any, userId: number, delta: number, ref: string) {
  const match = /^wc:(\d+):(\d+)$/.exec(ref);
  if (!match) throw new Error('unionTokens are only added for a paid store order (ref wc:<order>:<line>).');
  const [orderId, itemId] = [Number(match[1]), Number(match[2])];
  const order = await trx.selectFrom('StoreOrders').select(['is_paid', 'buyer_user_id']).where('wc_order_id', '=', orderId).executeTakeFirst();
  if (!order || Number(order.is_paid) !== 1) throw new Error(`unionTokens refused: order #${orderId} is not stored as paid.`);
  const line = await trx.selectFrom('StoreOrderLines').select(['kind', 'quantity', 'uniontokens_each']).where('wc_order_id', '=', orderId).where('wc_item_id', '=', itemId).executeTakeFirst();
  if (!line || line.kind !== 'uniontokens') throw new Error(`unionTokens refused: order #${orderId} has no unionTokens line ${itemId}.`);
  const amount = Number(line.quantity) * Number(line.uniontokens_each);
  if (amount !== delta) throw new Error(`unionTokens refused: order #${orderId} line ${itemId} is worth ${amount}, not ${delta}.`);
  if (Number(order.buyer_user_id) !== userId) throw new Error(`unionTokens refused: order #${orderId} belongs to another account.`);
}

/** The ledger + balance change, inside a transaction the caller already holds. Returns null when the ref was already counted, else what was really added (+) or taken (−). */
export async function creditPixelTicketsIn(trx: any, userId: number, delta: number, ref: string, reason: string): Promise<number | null> {
  const already = await trx.selectFrom('PixelTicketLedger').select('id').where('ref', '=', ref).executeTakeFirst();
  if (already) return null; // this ref was already counted
  if (delta > 0 && !(await checkGardenBuxTickets(trx, userId, delta, ref)) && !(await checkUnionDollarTickets(trx, userId, delta, ref)) && !(await checkWelcomeTickets(trx, userId, delta, ref))) await checkBoughtTickets(trx, userId, delta, ref);
  const current = await trx.selectFrom('MillionPixelUserTickets').select('total_pixeltickets').where('user_id', '=', userId).executeTakeFirst();
  const before = Number(current?.total_pixeltickets || 0);
  const recorded = delta >= 0 ? delta : -Math.min(before, -delta); // what is really added or taken
  const note = recorded !== delta ? ` (asked ${delta}, only ${before} left)` : '';
  const next = before + recorded;
  await trx.insertInto('PixelTicketLedger').values({ user_id: userId, delta: recorded, reason: `${reason}${note}`.slice(0, 300), ref, source: ticketSourceOf(ref), balance_after: next }).execute();
  if (current) await trx.updateTable('MillionPixelUserTickets').set({ total_pixeltickets: next }).where('user_id', '=', userId).execute();
  else await trx.insertInto('MillionPixelUserTickets').values({ user_id: userId, total_pixeltickets: next }).execute();
  return recorded;
}

export async function creditPixelTickets(userId: number, delta: number, ref: string, reason: string): Promise<boolean> {
  const recorded = await db.transaction().execute(trx => creditPixelTicketsIn(trx, userId, delta, ref, reason));
  if (recorded !== null) noteMillionPixel(recorded >= 0 ? 'tickets_added' : 'tickets_taken_back', Math.abs(recorded));
  return recorded !== null;
}

export type AddItem = { kind: string; itemKey?: string; name?: string; delta: number; ref: string; reason: string; source?: string };
/**
 * THE one way to put something into (or take it out of) a member's inventory. Server-side only, after the purchase or reward is
 * confirmed. Counts once per `ref`; a quantity never goes below 0. Returns true when this call changed something.
 */
export async function addInventoryItem(userId: number, item: AddItem): Promise<boolean> {
  const kind = String(item.kind || '').toLowerCase();
  if (!Number.isInteger(userId) || userId <= 0) throw new Error('addInventoryItem: no member');
  if (!INVENTORY_KINDS[kind] || !KIND_PATTERN.test(kind)) throw new Error(`addInventoryItem: unknown kind "${kind}" (add it to INVENTORY_KINDS)`);
  if (!Number.isInteger(item.delta) || item.delta === 0 || Math.abs(item.delta) > 10_000_000) throw new Error('addInventoryItem: delta must be a whole number');
  if (!item.ref || String(item.ref).length > 200) throw new Error('addInventoryItem: a unique ref is needed');
  const reason = String(item.reason || '').slice(0, 300);
  if (kind === 'pixeltickets') return creditPixelTickets(userId, item.delta, item.ref, reason);
  const itemKey = String(item.itemKey || kind);
  if (!KEY_PATTERN.test(itemKey)) throw new Error('addInventoryItem: itemKey may hold letters, numbers and _ . : - only');
  return db.transaction().execute(async trx => (await addInventoryItemIn(trx, userId, { ...item, kind, itemKey, reason })) !== null);
}

/**
 * The same door, inside a transaction the caller already holds (22.082: a umiRO purchase takes the member's unionTokens and puts them in
 * the uminionUnionTokenWallet in ONE transaction). Returns null when the ref was already counted, else what was really added (+) or taken (−).
 */
export async function addInventoryItemIn(trx: any, userId: number, item: AddItem): Promise<number | null> {
  const kind = String(item.kind || '').toLowerCase();
  if (!INVENTORY_KINDS[kind] || kind === 'pixeltickets') throw new Error(`addInventoryItemIn: kind "${kind}" is not kept in UserInventoryItems`);
  if (!Number.isInteger(item.delta) || item.delta === 0 || Math.abs(item.delta) > 10_000_000) throw new Error('addInventoryItem: delta must be a whole number');
  const itemKey = String(item.itemKey || kind);
  if (!KEY_PATTERN.test(itemKey)) throw new Error('addInventoryItem: itemKey may hold letters, numbers and _ . : - only');
  const already = await trx.selectFrom('UserInventoryLedger').select('id').where('ref', '=', item.ref).executeTakeFirst();
  if (already) return null;
  if (kind === 'uniontokens' && item.delta > 0) await checkBoughtUnionTokens(trx, userId, item.delta, item.ref);
  const current = await trx.selectFrom('UserInventoryItems').select(['id', 'quantity']).where('user_id', '=', userId).where('kind', '=', kind).where('item_key', '=', itemKey).executeTakeFirst();
  const before = Number(current?.quantity || 0);
  // What is really added or taken (never below 0), so the ledger read top to bottom always adds up to the balance.
  const recorded = item.delta >= 0 ? item.delta : -Math.min(before, -item.delta);
  const note = recorded !== item.delta ? ` (asked ${item.delta}, only ${before} left)` : '';
  await trx.insertInto('UserInventoryLedger').values({ user_id: userId, kind, item_key: itemKey, delta: recorded, reason: `${String(item.reason || '')}${note}`.slice(0, 300), ref: item.ref, source: item.source ? String(item.source).slice(0, 80) : null }).execute();
  const now = new Date().toISOString();
  const quantity = before + recorded;
  if (current) await trx.updateTable('UserInventoryItems').set({ quantity, updated_at: now, ...(item.name ? { name: item.name.slice(0, 200) } : {}) }).where('id', '=', current.id).execute();
  else await trx.insertInto('UserInventoryItems').values({ user_id: userId, kind, item_key: itemKey, name: item.name ? item.name.slice(0, 200) : null, quantity, updated_at: now }).execute();
  return recorded;
}

/** What one member owns, plus their last changes (newest first). */
export async function inventoryFor(userId: number, recentLimit = 15) {
  const tickets = await db.selectFrom('MillionPixelUserTickets').select('total_pixeltickets').where('user_id', '=', userId).executeTakeFirst();
  const others = await db.selectFrom('UserInventoryItems').select(['kind', 'item_key', 'name', 'quantity', 'updated_at'])
    .where('user_id', '=', userId).where('quantity', '>', 0).orderBy('kind').orderBy('item_key').execute();
  // 22.047 (Salem): unionDollars are an inventory item too. Their number IS the ledger's seller account (store/union-dollars.ts), shown
  // here in cents (the browser shows "$100.00 unionDollars"); only when the member has some.
  const unionDollars = await db.selectFrom('WalletLedger').select(sql<number>`coalesce(sum(delta_cents), 0)`.as('cents')).where('account', '=', 'seller').where('user_id', '=', userId).executeTakeFirst();
  const unionDollarCents = Math.max(0, Number(unionDollars?.cents || 0));
  const items = [
    ...(unionDollarCents > 0 ? [{ kind: 'uniondollars', key: 'uniondollars', name: 'unionDollars', quantity: unionDollarCents,
      usedFor: 'Spend on PixelTickets, pay off what you owe, or withdraw once Stripe Connect is on (1 unionDollar = $1)', usedIn: 'Home → My Store → SellerAccount' }] : []),
    { kind: 'pixeltickets', key: 'pixeltickets', name: INVENTORY_KINDS.pixeltickets.name, quantity: tickets?.total_pixeltickets || 0,
      usedFor: INVENTORY_KINDS.pixeltickets.usedFor, usedIn: INVENTORY_KINDS.pixeltickets.usedIn,
      // 22.040: the same number as coloured tickets (display only; the number is the truth).
      colours: ticketColourCounts(tickets?.total_pixeltickets || 0), coloursText: ticketColoursText(tickets?.total_pixeltickets || 0) },
    ...others.map(o => ({ kind: o.kind, key: o.item_key, name: o.name || INVENTORY_KINDS[o.kind]?.name || o.kind, quantity: o.quantity,
      usedFor: INVENTORY_KINDS[o.kind]?.usedFor || null, usedIn: INVENTORY_KINDS[o.kind]?.usedIn || null })),
  ];
  const limit = Math.max(1, Math.min(50, recentLimit));
  const recent = await sql<{ kind: string; key: string; delta: number; reason: string | null; at: string | null }>`
    SELECT kind, key, delta, reason, at FROM (
      SELECT 'pixeltickets' AS kind, 'pixeltickets' AS key, delta, reason, created_at AS at, id AS n, 0 AS t FROM PixelTicketLedger WHERE user_id = ${userId}
      UNION ALL
      SELECT kind, item_key AS key, delta, reason, created_at AS at, id AS n, 1 AS t FROM UserInventoryLedger WHERE user_id = ${userId}
    ) ORDER BY at DESC, t, n DESC LIMIT ${limit}`.execute(db);
  return { items, recent: recent.rows.map(r => ({ ...r, delta: Number(r.delta) })) };
}

export const inventoryRouter = Router();
inventoryRouter.get('/api/inventory', requireAuth, async (req: Request, res: Response) => {
  try {
    res.set('Cache-Control', 'no-store, private').json(await inventoryFor(req.user!.userId, Number(req.query.recent) || 15));
  } catch (error) {
    console.error('[INVENTORY] Failed to load the inventory:', error);
    res.status(500).json({ error: 'Your inventory could not be loaded.' });
  }
});
