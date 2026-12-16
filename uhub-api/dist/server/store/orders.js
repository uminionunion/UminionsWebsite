// README 21.008 (V3.06, Salem L, GG, HH): orders from WooCommerce, seller money held in escrow, PixelTickets.
//
// WooCommerce takes the payment (Stripe, or any gateway added later). We never trust what a nudge or webhook SAYS about an order:
// every time, we ask WordPress for the order itself (pull-on-notify), and every hour we ask for all orders changed since the last
// look (reconciliation), so a missed nudge is caught.
//
// For a PAID order (WooCommerce status processing or completed), each line is handled once (action keys in StoreActionLog):
//   - a Union product (store 0-30, or a WooCommerce product the uHub does not know) → Union money, nothing to pay out;
//   - a member's product (store_type 'user') → SellerEscrow row: gross = line + its tax + its share of shipping;
//     97% is the seller's, 3% the Union's. The seller is paid only after they send proof of shipping and user id 1 approves;
//   - a PixelTickets product → the buyer's uHub account gets N PixelTickets per item (once per order line).
// Then "delivered" is written back to WooCommerce (an order note + _uhub_delivered), so both databases know.
// A refunded line: escrow → refunded (if not paid out yet), PixelTickets taken back (once). A failed payment: the buyer gets a
// umiMail asking them to try again; we never retry a payment ourselves.
import { sql } from 'kysely';
import { db } from '../db.js';
import { wpStore } from './wp-bridge.js';
import { logAction, setActionState, onceAction, reached, PURCHASE_RETAIN } from './store-log.js';
import { PIXELTICKET_SKU, normalizeSku } from './catalog.js';
import { sendSystemNotice } from '../umimail.js';
import { settleEscrowLedger, settleUnionLineLedger } from './wallet.js';
export const SELLER_SHARE = 0.97; // Salem L: 97% to the seller, 3% to the Union (on the whole sale: item + tax + shipping share)
const ADMIN_ID = 1;
// 21.029 (Salem B): user id 1 is called "The unionHouse" in everything sellers and buyers read (it holds UnionWallet, which takes the 3%).
export const UNION_HOUSE = 'The unionHouse';
// 21.029 (Salem B): a seller ships and says so within 7 days of the sale, or The unionHouse may return the money to the buyer.
export const SHIP_WITHIN_DAYS = 7;
const REMIND_AFTER_DAYS = 5;
const DAY_MS = 86400000;
const parseTime = (value) => {
    const text = String(value || '');
    if (!text)
        return NaN;
    return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(text) ? text : `${text.replace(' ', 'T')}Z`); // SQLite's CURRENT_TIMESTAMP is UTC with no Z
};
/** When a sale must be shipped by (ISO time), from when it was sold. */
export const shipByOf = (soldAt) => {
    const at = parseTime(soldAt);
    return Number.isFinite(at) ? new Date(at + SHIP_WITHIN_DAYS * DAY_MS).toISOString() : null;
};
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'America/New_York' }) : 'within 7 days');
const cents = (value) => Math.round((Number(value) || 0) * 100);
const money = (c, currency = 'USD') => `${(c / 100).toFixed(2)} ${currency}`;
const PAID = new Set(['processing', 'completed']);
const FAILED = new Set(['failed']);
/** Asks WordPress for one order and brings our copy and its effects up to date. Safe to call any number of times. */
export async function syncOrder(wcOrderId) {
    if (!Number.isInteger(wcOrderId) || wcOrderId <= 0)
        return null;
    const answer = await wpStore('order', { id: wcOrderId });
    const order = answer.order;
    if (!order)
        return null;
    const now = new Date().toISOString();
    const lines = order.lines || [];
    const shippingCents = cents(order.shipping_total) + cents(order.shipping_tax);
    const linesTotal = lines.reduce((sum, l) => sum + Math.max(0, cents(l.total)), 0);
    // Shipping is shared between the lines by their price (the last line takes the rounding cents).
    let shippingLeft = shippingCents;
    const shares = lines.map((l, index) => {
        if (index === lines.length - 1)
            return shippingLeft;
        const share = linesTotal > 0 ? Math.floor(shippingCents * Math.max(0, cents(l.total)) / linesTotal) : 0;
        shippingLeft -= share;
        return share;
    });
    const paid = !!order.is_paid || PAID.has(order.status);
    const orderValues = {
        status: order.status, is_paid: paid ? 1 : 0, currency: order.currency || 'USD', total_cents: cents(order.total), tax_cents: cents(order.total_tax),
        shipping_cents: shippingCents, refunded_cents: cents(order.total_refunded), payment_method: order.payment_method || null,
        buyer_user_id: order.uhub_user_id || null, created_at: order.date_created, paid_at: order.date_paid, synced_at: now, retain_until: PURCHASE_RETAIN(),
    };
    await db.insertInto('StoreOrders').values({ wc_order_id: order.id, ...orderValues, delivered_at: null })
        .onConflict(oc => oc.column('wc_order_id').doUpdateSet(orderValues)).execute();
    for (const [index, line] of lines.entries()) {
        // Who is this line's money for? The uHub product linked to this WooCommerce product decides (WooCommerce meta first, SKU second).
        let uhubProductId = line.uhub_product_id || null;
        let product = uhubProductId ? await db.selectFrom('MainHubUpgradeV001ForProducts').select(['id', 'store_type', 'user_id']).where('id', '=', uhubProductId).executeTakeFirst() : undefined;
        if (!product && line.sku) {
            product = await db.selectFrom('MainHubUpgradeV001ForProducts').select(['id', 'store_type', 'user_id'])
                .where(sql `lower(trim(sku_id)) = lower(${normalizeSku(line.sku)})`).executeTakeFirst();
            uhubProductId = product?.id ?? null;
        }
        const pixelMatch = PIXELTICKET_SKU.exec(line.sku || '');
        const pixeltickets = line.pixeltickets > 0 ? line.pixeltickets : pixelMatch ? Number(pixelMatch[1]) : 0;
        const sellerId = product?.store_type === 'user' && product.user_id ? product.user_id : null;
        const kind = pixeltickets > 0 ? 'pixeltickets' : sellerId ? 'seller' : 'union';
        const lineValues = {
            wc_product_id: line.product_id || null, wc_variation_id: line.variation_id || null, sku: line.sku || null, name: String(line.name || '').slice(0, 300),
            quantity: Number(line.quantity) || 1, line_cents: cents(line.total), tax_cents: cents(line.total_tax), shipping_share_cents: shares[index] || 0,
            refunded_cents: Math.abs(cents(line.refunded_total)), uhub_product_id: uhubProductId, seller_user_id: sellerId, kind, pixeltickets_each: pixeltickets,
        };
        await db.insertInto('StoreOrderLines').values({ wc_order_id: order.id, wc_item_id: line.item_id, ...lineValues })
            .onConflict(oc => oc.columns(['wc_order_id', 'wc_item_id']).doUpdateSet(lineValues)).execute();
    }
    if (paid)
        await deliverPaidOrder(order.id);
    if (FAILED.has(order.status))
        await tellBuyerPaymentFailed(order.id);
    await handleRefunds(order.id);
    // 21.026: the wallet ledger follows every change (paid, refunded, part refunded); settling twice adds nothing.
    for (const line of lines)
        await settleUnionLineLedger(order.id, line.item_id);
    const escrows = await db.selectFrom('SellerEscrow').select('id').where('wc_order_id', '=', order.id).execute();
    for (const escrow of escrows)
        await settleEscrowLedger(escrow.id);
    return { status: order.status, paid };
}
/** Everything a paid order sets off, each step once. Delivery steps are tried again later if they fail. */
export async function deliverPaidOrder(wcOrderId) {
    const order = await db.selectFrom('StoreOrders').selectAll().where('wc_order_id', '=', wcOrderId).executeTakeFirst();
    if (!order || !order.is_paid)
        return;
    // The purchase itself, kept 27 years.
    const purchaseKey = `order:${wcOrderId}:paid`;
    const purchase = await logAction(purchaseKey, 'order-paid', String(wcOrderId), 'purchase', { total_cents: order.total_cents, currency: order.currency });
    if (!reached(purchase.state, 'confirmed')) {
        await setActionState(purchaseKey, 'doing');
        await setActionState(purchaseKey, 'done');
        await setActionState(purchaseKey, 'confirmed');
    }
    const lines = await db.selectFrom('StoreOrderLines').selectAll().where('wc_order_id', '=', wcOrderId).execute();
    let allDelivered = true;
    for (const line of lines) {
        if (line.kind === 'seller' && line.seller_user_id) {
            const result = await onceAction(`escrow:${wcOrderId}:${line.wc_item_id}`, 'escrow-hold', `${wcOrderId}/${line.wc_item_id}`, 'purchase', async () => {
                const gross = line.line_cents + line.tax_cents + line.shipping_share_cents;
                const seller = Math.floor(gross * SELLER_SHARE);
                await db.insertInto('SellerEscrow').values({
                    wc_order_id: wcOrderId, wc_item_id: line.wc_item_id, seller_user_id: line.seller_user_id, uhub_product_id: line.uhub_product_id,
                    gross_cents: gross, seller_cents: seller, union_cents: gross - seller, state: 'awaiting_shipment', retain_until: PURCHASE_RETAIN(),
                }).onConflict(oc => oc.columns(['wc_order_id', 'wc_item_id']).doNothing()).execute();
                // 21.029 (Salem B): a priority umiMail (sent first): what was bought, ship it, and say so within 7 days.
                const shipBy = shipByOf(new Date().toISOString());
                await sendSystemNotice([line.seller_user_id], `You made a sale: ship ${line.quantity} × ${line.name || 'your item'} by ${day(shipBy)}`, `Someone bought ${line.quantity} × ${line.name || 'your item'} (order #${wcOrderId}).\n`
                    + `Your share (97%): ${money(seller, order.currency || 'USD')}. ${UNION_HOUSE} holds the money in UnionWallet until you ship.\n\n`
                    + `Please ship it and let us know within ${SHIP_WITHIN_DAYS} days, by ${day(shipBy)}. If it isn't marked shipped by then, the money may be returned to the buyer.\n\n`
                    + `1. Open uHub → Home → My Store → Sales Section to see the address to ship to.\n`
                    + `2. After you ship it, press "I shipped it" there and attach 1 to ${5} photos (JPG or PNG) of the shipped item.\n`
                    + `3. ${UNION_HOUSE} checks the photos and releases your 97% to your seller account. You get a umiMail when it does.`, null, true, true);
                return { gross, seller };
            }, { seller: line.seller_user_id });
            if (result.error)
                allDelivered = false;
        }
        if (line.kind === 'pixeltickets' && line.pixeltickets_each > 0) {
            if (!order.buyer_user_id) {
                await logAction(`pixeltickets:${wcOrderId}:${line.wc_item_id}:no-account`, 'pixeltickets-credit', `${wcOrderId}/${line.wc_item_id}`, 'purchase', { reason: 'The order has no uHub account (bought while logged out). User id 1 can credit it in Admin Hub → Store.' });
                allDelivered = false;
                continue;
            }
            const amount = line.pixeltickets_each * line.quantity;
            const result = await onceAction(`pixeltickets:${wcOrderId}:${line.wc_item_id}`, 'pixeltickets-credit', `${wcOrderId}/${line.wc_item_id}`, 'purchase', async () => {
                await creditPixelTickets(order.buyer_user_id, amount, `wc:${wcOrderId}:${line.wc_item_id}`, `bought (order #${wcOrderId})`);
                await sendSystemNotice([order.buyer_user_id], `${amount} PixelTicket${amount === 1 ? '' : 's'} added`, `Thank you! Order #${wcOrderId} added ${amount} PixelTicket${amount === 1 ? '' : 's'} to your Million-Pixel inventory.`, null, true, true);
                return { amount };
            }, { user: order.buyer_user_id, amount });
            if (result.error)
                allDelivered = false;
        }
    }
    // 21.026 (Salem I): user id 1 is told what UnionWallet now holds and how much goes to which seller once released.
    await onceAction(`order:${wcOrderId}:money-held-notice`, 'money-held-notice', String(wcOrderId), 'purchase', async () => {
        const escrows = await db.selectFrom('SellerEscrow as e').leftJoin('users as u', 'u.id', 'e.seller_user_id').leftJoin('StoreOrderLines as l', join => join.onRef('l.wc_order_id', '=', 'e.wc_order_id').onRef('l.wc_item_id', '=', 'e.wc_item_id'))
            .select(['e.id', 'e.gross_cents', 'e.seller_cents', 'e.union_cents', 'u.username', 'l.name', 'l.quantity']).where('e.wc_order_id', '=', wcOrderId).execute();
        const union = lines.filter(l => l.kind !== 'seller');
        const unionCents = union.reduce((sum, l) => sum + l.line_cents + l.tax_cents + l.shipping_share_cents, 0);
        const buyer = order.buyer_user_id ? await db.selectFrom('users').select('username').where('id', '=', order.buyer_user_id).executeTakeFirst() : undefined;
        const currency = order.currency || 'USD';
        const parts = [
            `Order #${wcOrderId} was paid: ${money(order.total_cents, currency)}${buyer ? `, bought by ${buyer.username}` : ' (bought while logged out)'}. UnionWallet now holds this money.`,
            ...escrows.map(e => `• Sale #${e.id}: ${e.quantity ?? 1} × ${e.name || 'item'} from ${e.username || 'a seller'}. Once you approve the shipping, ${money(e.seller_cents, currency)} (97%) goes to ${e.username || 'the seller'} and ${money(e.union_cents, currency)} (3%) stays in UnionWallet.`),
            ...(union.length ? [`• Union store and PixelTickets items: ${money(unionCents, currency)}, all of it UnionWallet's.`] : []),
            escrows.length ? '\nAdmin Hub → Store → Seller payouts shows each sale; nothing is released until you check it.' : '',
        ];
        await sendSystemNotice([ADMIN_ID], `Paid: order #${wcOrderId} (${money(order.total_cents, currency)} held by UnionWallet)`, parts.filter(Boolean).join('\n'), null, true, true);
    });
    if (order.buyer_user_id) {
        await onceAction(`order:${wcOrderId}:receipt`, 'order-receipt', String(wcOrderId), 'purchase', async () => {
            // 21.029 (Salem B): the buyer's receipt, a priority umiMail: what they bought and that the payment went through.
            const currency = order.currency || 'USD';
            const sellers = await db.selectFrom('users').select(['id', 'username']).where('id', 'in', [0, ...lines.map(l => l.seller_user_id || 0)]).execute();
            const sellerName = (id) => sellers.find(u => u.id === id)?.username;
            const itemLines = lines.map(l => `• ${l.quantity} × ${l.name || 'item'}${l.kind === 'seller' && sellerName(l.seller_user_id) ? ` (sold by ${sellerName(l.seller_user_id)})` : ''}: ${money(l.line_cents, currency)}`);
            const paidAt = Number.isFinite(parseTime(order.paid_at)) ? new Date(parseTime(order.paid_at)) : new Date();
            const receipt = [
                `Your payment went through. Thank you!`,
                ``,
                `Receipt for order #${wcOrderId}`,
                `Paid: ${paidAt.toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/New_York' })} (New York time)`,
                ...itemLines,
                `Shipping: ${money(order.shipping_cents, currency)}`,
                `Tax: ${money(order.tax_cents, currency)}`,
                `Total paid: ${money(order.total_cents, currency)}${order.payment_method ? ` (${order.payment_method === 'stripe' ? 'card, through Stripe' : order.payment_method})` : ''}`,
                ``,
                lines.some(l => l.kind === 'seller') ? `Items from members' stores are shipped by their sellers within ${SHIP_WITHIN_DAYS} days. ${UNION_HOUSE} holds the money until the seller shows it was shipped, so you are covered if it isn't.` : null,
                `You can follow it in uHub → Home → My Store → My orders.`,
            ];
            await sendSystemNotice([order.buyer_user_id], `Receipt: order #${wcOrderId}, ${money(order.total_cents, currency)} paid`, receipt.filter(x => x !== null).join('\n'), null, true, true);
        });
    }
    if (!allDelivered)
        return;
    // Both databases learn it was delivered (so it is never done twice, and WooCommerce shows it in the order notes).
    const deliveredKey = `order:${wcOrderId}:delivered`;
    const row = await logAction(deliveredKey, 'order-delivered', String(wcOrderId), 'purchase');
    if (reached(row.state, 'delivered'))
        return;
    try {
        await setActionState(deliveredKey, 'doing');
        await wpStore('order-note', { id: wcOrderId, delivered: true, note: `uHub: order taken in and delivered (${lines.length} line${lines.length === 1 ? '' : 's'}).` });
        await db.updateTable('StoreOrders').set({ delivered_at: new Date().toISOString() }).where('wc_order_id', '=', wcOrderId).execute();
        await setActionState(deliveredKey, 'delivered');
    }
    catch (error) {
        await setActionState(deliveredKey, 'failed', String(error?.message || error)); // tried again by the hourly check
    }
}
async function tellBuyerPaymentFailed(wcOrderId) {
    const order = await db.selectFrom('StoreOrders').select(['buyer_user_id']).where('wc_order_id', '=', wcOrderId).executeTakeFirst();
    if (!order?.buyer_user_id)
        return;
    await onceAction(`order:${wcOrderId}:payment-failed-notice`, 'payment-failed', String(wcOrderId), 'error', async () => {
        // 21.029 (Salem B): a priority umiMail, kept until the buyer deletes it.
        await sendSystemNotice([order.buyer_user_id], `Your payment did not go through (order #${wcOrderId})`, 'Your payment for this order did not go through, so nothing was charged and nothing was bought. Please open the Main Cart and try again, or use another card.', null, true, true);
    });
}
async function handleRefunds(wcOrderId) {
    const order = await db.selectFrom('StoreOrders').select(['buyer_user_id', 'status', 'refunded_cents']).where('wc_order_id', '=', wcOrderId).executeTakeFirst();
    const fullyRefunded = order?.status === 'refunded';
    // A whole-order refund often names no lines (a refund made in the Stripe dashboard, or an amount typed into WooCommerce's
    // refund box), so when the order itself says "refunded", every line counts as refunded in full.
    const all = await db.selectFrom('StoreOrderLines').selectAll().where('wc_order_id', '=', wcOrderId).execute();
    const lines = fullyRefunded ? all : all.filter(l => l.refunded_cents > 0);
    // A part refund that names no lines can't be matched to a seller, so the admin settles it by hand (told once per amount).
    const namedCents = all.reduce((sum, l) => sum + l.refunded_cents, 0);
    if (!fullyRefunded && order && (order.refunded_cents || 0) > namedCents) {
        await onceAction(`order:${wcOrderId}:unassigned-refund:${order.refunded_cents}`, 'refund-unassigned', String(wcOrderId), 'purchase', async () => {
            await sendSystemNotice([ADMIN_ID], `Part refund without lines: order #${wcOrderId}`, `Order #${wcOrderId} has a part refund that doesn't say which item it was for, so no seller share or PixelTickets were changed. Please check it by hand.`, null, true);
        });
    }
    for (const line of lines) {
        const whole = fullyRefunded || line.refunded_cents >= line.line_cents;
        if (line.kind === 'seller') {
            const escrow = await db.selectFrom('SellerEscrow').selectAll().where('wc_order_id', '=', wcOrderId).where('wc_item_id', '=', line.wc_item_id).executeTakeFirst();
            if (!escrow || escrow.state === 'refunded' || escrow.state === 'denied')
                continue; // 21.026: a denied sale was refunded by the deny itself
            await onceAction(`escrow:${wcOrderId}:${line.wc_item_id}:refund:${line.refunded_cents}`, 'escrow-refund', `${wcOrderId}/${line.wc_item_id}`, 'purchase', async () => {
                if (escrow.state === 'payout_sent') {
                    await sendSystemNotice([ADMIN_ID], `Refund AFTER payout: order #${wcOrderId}`, `Line ${line.wc_item_id} (${line.name}) was refunded after the seller was paid. Please settle it with the seller by hand.`, null, true);
                    return;
                }
                if (whole) {
                    await db.updateTable('SellerEscrow').set({ state: 'refunded', refunded_at: new Date().toISOString(), updated_at: new Date().toISOString() }).where('id', '=', escrow.id).execute();
                }
                else {
                    const gross = Math.max(0, line.line_cents + line.tax_cents + line.shipping_share_cents - line.refunded_cents);
                    const seller = Math.floor(gross * SELLER_SHARE);
                    await db.updateTable('SellerEscrow').set({ gross_cents: gross, seller_cents: seller, union_cents: gross - seller, updated_at: new Date().toISOString() }).where('id', '=', escrow.id).execute();
                }
                await sendSystemNotice([escrow.seller_user_id], `Refund on order #${wcOrderId}`, `${line.name}: ${whole ? 'refunded in full, so there is nothing to ship or pay out' : 'partly refunded; your share was lowered to match'}.`, null, true);
            });
        }
        if (line.kind === 'pixeltickets' && whole && order?.buyer_user_id) {
            const amount = line.pixeltickets_each * line.quantity;
            await onceAction(`pixeltickets:${wcOrderId}:${line.wc_item_id}:refund`, 'pixeltickets-refund', `${wcOrderId}/${line.wc_item_id}`, 'purchase', async () => {
                await creditPixelTickets(order.buyer_user_id, -amount, `wc-refund:${wcOrderId}:${line.wc_item_id}`, `refunded (order #${wcOrderId})`);
            });
        }
    }
}
/** Adds (or, negative, takes back) PixelTickets once per ref. The balance never goes below 0. */
export async function creditPixelTickets(userId, delta, ref, reason) {
    await db.transaction().execute(async (trx) => {
        const inserted = await trx.insertInto('PixelTicketLedger').values({ user_id: userId, delta, reason, ref })
            .onConflict(oc => oc.column('ref').doNothing()).executeTakeFirst();
        if (!Number(inserted.numInsertedOrUpdatedRows))
            return; // this ref was already counted
        const current = await trx.selectFrom('MillionPixelUserTickets').select('total_pixeltickets').where('user_id', '=', userId).executeTakeFirst();
        const next = Math.max(0, (current?.total_pixeltickets || 0) + delta);
        if (current)
            await trx.updateTable('MillionPixelUserTickets').set({ total_pixeltickets: next }).where('user_id', '=', userId).execute();
        else
            await trx.insertInto('MillionPixelUserTickets').values({ user_id: userId, total_pixeltickets: next }).execute();
    });
}
const LAST_SYNC_KEY = 'store_orders_last_sync';
/** Hourly: every order changed since the last look; and delivery steps that failed are tried again. */
export async function reconcileOrders() {
    const row = await db.selectFrom('SecretSettings').select('value').where('key', '=', LAST_SYNC_KEY).executeTakeFirst();
    const since = row?.value || new Date(Date.now() - 30 * 86400000).toISOString();
    const started = new Date().toISOString();
    const answer = await wpStore('orders-changed', { since }, 60000);
    let done = 0;
    for (const id of answer.ids || []) {
        try {
            await syncOrder(Number(id));
            done += 1;
        }
        catch (error) {
            console.warn(`[STORE] order ${id} sync failed:`, error.message);
        }
    }
    // Delivery steps that failed (never payments): try again.
    const failed = await db.selectFrom('StoreActionLog').select(['ref']).where('state', '=', 'failed')
        .where('kind', 'in', ['order-delivered', 'escrow-hold', 'pixeltickets-credit', 'order-receipt']).limit(100).execute();
    // onceAction runs a step again when its last try failed (delivery is retried; a payment never is: payouts are not here).
    for (const orderId of new Set(failed.map(f => Number(String(f.ref || '').split('/')[0])).filter(Boolean))) {
        await deliverPaidOrder(orderId).catch(() => undefined);
    }
    await db.insertInto('SecretSettings').values({ key: LAST_SYNC_KEY, value: started, updated_at: started })
        .onConflict(oc => oc.column('key').doUpdateSet({ value: started, updated_at: started })).execute();
    return { orders: done };
}
/**
 * 21.029 (Salem B): the 7-day shipping rule. Run every hour. For each sale still waiting to be shipped:
 *  - after 5 days the seller gets one reminder (priority umiMail);
 *  - after 7 days the seller is told it is late, and The unionHouse (user id 1) gets one umiMail saying it can deny the sale and
 *    refund the buyer in Admin Hub → Store → Seller payouts. Nothing is refunded automatically: user id 1 decides.
 */
export async function remindLateShipping(now = new Date()) {
    const waiting = await db.selectFrom('SellerEscrow as e').leftJoin('StoreOrderLines as l', join => join.onRef('l.wc_order_id', '=', 'e.wc_order_id').onRef('l.wc_item_id', '=', 'e.wc_item_id'))
        .leftJoin('users as u', 'u.id', 'e.seller_user_id')
        .select(['e.id', 'e.wc_order_id', 'e.seller_user_id', 'e.gross_cents', 'e.created_at', 'l.name', 'l.quantity', 'u.username']).where('e.state', '=', 'awaiting_shipment').execute();
    let sent = 0;
    for (const sale of waiting) {
        const sold = parseTime(sale.created_at);
        if (!Number.isFinite(sold))
            continue;
        const days = (now.getTime() - sold) / DAY_MS;
        const shipBy = shipByOf(sale.created_at);
        const what = `${sale.quantity ?? 1} × ${sale.name || 'your item'} (order #${sale.wc_order_id})`;
        if (days >= REMIND_AFTER_DAYS && days < SHIP_WITHIN_DAYS) {
            const done = await onceAction(`escrow:${sale.id}:ship-reminder`, 'ship-reminder', String(sale.id), 'purchase', async () => {
                await sendSystemNotice([sale.seller_user_id], `Reminder: ship ${what} by ${day(shipBy)}`, `Please ship ${what} and press "I shipped it" with a photo in uHub → Home → My Store → Sales Section by ${day(shipBy)}. If it isn't marked shipped by then, the money may be returned to the buyer.`, null, true, true);
            });
            if (done.ran)
                sent += 1;
        }
        if (days >= SHIP_WITHIN_DAYS) {
            const done = await onceAction(`escrow:${sale.id}:ship-overdue`, 'ship-overdue', String(sale.id), 'purchase', async () => {
                await sendSystemNotice([sale.seller_user_id], `Late: ${what} is not marked shipped`, `The ${SHIP_WITHIN_DAYS} days to ship ${what} are over. If you shipped it, press "I shipped it" with a photo in uHub → Home → My Store → Sales Section now. ${UNION_HOUSE} may return the money to the buyer.`, null, true, true);
                await sendSystemNotice([ADMIN_ID], `Not shipped in ${SHIP_WITHIN_DAYS} days: sale #${sale.id} from ${sale.username || 'a seller'}`, `${sale.username || 'The seller'} has not marked ${what} as shipped within ${SHIP_WITHIN_DAYS} days. You can wait, or deny the sale and refund the buyer ${money(sale.gross_cents)} in Admin Hub → Store → Seller payouts.`, null, true, true);
            });
            if (done.ran)
                sent += 1;
        }
    }
    return sent;
}
//# sourceMappingURL=orders.js.map