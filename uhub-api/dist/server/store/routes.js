// README 21.008 + 21.011 (V3.06): the store's doors.
//   Inside Docker only (WordPress → uHub):   POST /api/store/internal/event      "something changed, come and look"
//                                            GET  /api/store/internal/verify     "did you really ask me for this?" (wp-bridge.ts)
//   WooCommerce webhooks (optional, signed): POST /api/store/webhooks            (index.ts mounts it before the JSON reader)
//   Everyone:                                GET  /api/store/woo-info             WooCommerce price/stock/variations for cart items
//   Members:                                 GET  /api/store/my-orders            what I bought
//                                            GET  /api/store/my-sales             what I sold (escrow), POST .../:id/shipped (proof)
//   Admin Hub (top admins read, user id 1 acts): /api/store/admin/...            SKU report, sync now, escrow, approve, payout
import { Router } from 'express';
import path from 'path';
import fs from 'fs';
import { createHmac, timingSafeEqual, randomUUID } from 'crypto';
import { db } from '../db.js';
import { requireAuth } from '../auth-middleware.js';
import { isTopAdmin } from '../community.js';
import { storeUploadedPicture } from '../safe-picture.js';
import { sendSystemNotice } from '../umimail.js';
import { fromInsideDockerOnly, verifyCode } from './wp-bridge.js';
import { syncCatalog, skuReport, wooInfoFor, linkBySku } from './catalog.js';
import { syncOrder, reconcileOrders, creditPixelTickets } from './orders.js';
import { logAction, setActionState, reached } from './store-log.js';
import { wpStore } from './wp-bridge.js';
import { settleEscrowLedger, walletSummary, sellerSummary } from './wallet.js';
const ADMIN_ID = 1; // Salem HH: payouts only by the logged-in admin user id 1
const dataDir = () => process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data');
const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max);
const me = (req) => Number(req.user?.userId) || 0;
const money = (c) => (c / 100).toFixed(2);
// ---------- WordPress → uHub (inside Docker only) ----------
const pending = new Map();
/** Coalesces bursts (WooCommerce fires several hooks per order): each order/product is looked at once, 2 seconds after the last nudge. */
export function lookSoon(kind, id) {
    const key = `${kind}:${kind === 'catalog' ? 0 : id}`;
    clearTimeout(pending.get(key));
    pending.set(key, setTimeout(() => {
        pending.delete(key);
        const work = kind === 'order' ? syncOrder(id) : syncCatalog();
        void work.catch(error => console.warn(`[STORE] ${key} failed (the hourly check tries again):`, error.message));
    }, 2000));
}
export const storeRouter = Router();
storeRouter.post('/api/store/internal/event', (req, res) => {
    if (!fromInsideDockerOnly(req))
        return res.status(404).end();
    const type = String(req.body?.type || '');
    const id = Number(req.body?.id);
    if (type.startsWith('order') && Number.isInteger(id) && id > 0)
        lookSoon('order', id);
    else if (type.startsWith('product'))
        lookSoon('catalog', 0);
    res.status(202).json({ ok: true });
});
storeRouter.get('/api/store/internal/verify', (req, res) => {
    if (!fromInsideDockerOnly(req))
        return res.status(404).end();
    const ok = verifyCode(String(req.query.id || ''), String(req.query.code || ''), String(req.query.route || ''));
    res.set('Cache-Control', 'no-store').status(ok ? 200 : 403).json({ ok });
});
/** Optional: WooCommerce → Settings → Advanced → Webhooks pointing at https://www.uminion.com/api/store/webhooks, with the secret in
 *  WOOCOMMERCE_WEBHOOK_SECRET. The body is only a hint: the order itself is fetched from WordPress (never trusted from here). */
export function storeWebhookHandler(req, res) {
    const secret = process.env.WOOCOMMERCE_WEBHOOK_SECRET || '';
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
    if (!secret)
        return res.status(503).json({ error: 'Webhooks are not set up (WOOCOMMERCE_WEBHOOK_SECRET is empty).' });
    const given = Buffer.from(String(req.get('x-wc-webhook-signature') || ''));
    const expected = Buffer.from(createHmac('sha256', secret).update(raw).digest('base64'));
    if (!given.length || given.length !== expected.length || !timingSafeEqual(given, expected)) {
        // WooCommerce's own "ping" when a webhook is saved has no signature we can check: answer 200 so it can be saved.
        if (/^webhook_id=\d+$/.test(raw.toString('utf8').trim()))
            return res.status(200).json({ ok: true });
        return res.status(401).json({ error: 'Bad signature' });
    }
    const topic = String(req.get('x-wc-webhook-topic') || '');
    let body = {};
    try {
        body = JSON.parse(raw.toString('utf8') || '{}');
    }
    catch {
        body = {};
    }
    const id = Number(body?.id || body?.order_id);
    if (topic.startsWith('order.') && Number.isInteger(id) && id > 0)
        lookSoon('order', id);
    if (topic.startsWith('product.'))
        lookSoon('catalog', 0);
    res.status(200).json({ ok: true });
}
// ---------- the cart panel ----------
storeRouter.get('/api/store/woo-info', async (req, res) => {
    const productIds = String(req.query.products || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
    const skus = String(req.query.skus || '').split(',').map(s => s.trim()).filter(Boolean);
    try {
        res.set('Cache-Control', 'no-store').json(await wooInfoFor(productIds, skus));
    }
    catch (error) {
        console.error('[STORE] woo-info failed:', error);
        res.status(500).json({ error: 'Could not read the store.' });
    }
});
// ---------- members ----------
storeRouter.get('/api/store/my-orders', requireAuth, async (req, res) => {
    const orders = await db.selectFrom('StoreOrders').select(['wc_order_id', 'status', 'is_paid', 'currency', 'total_cents', 'refunded_cents', 'created_at', 'delivered_at'])
        .where('buyer_user_id', '=', me(req)).orderBy('wc_order_id', 'desc').limit(100).execute();
    const ids = orders.map(o => o.wc_order_id);
    const lines = ids.length ? await db.selectFrom('StoreOrderLines').select(['wc_order_id', 'name', 'quantity', 'line_cents', 'kind']).where('wc_order_id', 'in', ids).execute() : [];
    res.set('Cache-Control', 'no-store').json({ orders: orders.map(o => ({ ...o, lines: lines.filter(l => l.wc_order_id === o.wc_order_id) })) });
});
// 21.026 (Salem C): the seller's Sales Section (uHub → Home): every sale, its state, and what they earned, wait for and were sent.
storeRouter.get('/api/store/my-sales', requireAuth, async (req, res) => {
    const rows = await db.selectFrom('SellerEscrow as e').leftJoin('StoreOrderLines as l', join => join.onRef('l.wc_order_id', '=', 'e.wc_order_id').onRef('l.wc_item_id', '=', 'e.wc_item_id'))
        .select(['e.id', 'e.wc_order_id', 'e.state', 'e.gross_cents', 'e.seller_cents', 'e.carrier', 'e.tracking', 'e.proof_at', 'e.approved_at', 'e.payout_at', 'e.payout_error', 'e.created_at',
        'e.denied_at', 'e.denied_reason', 'e.refund_state', 'e.proof_image_url', 'l.name', 'l.quantity'])
        .where('e.seller_user_id', '=', me(req)).orderBy('e.id', 'desc').limit(200).execute();
    res.set('Cache-Control', 'no-store').json({
        sales: rows.map(r => ({ ...r, has_proof: !!r.proof_image_url, proof_image_url: undefined })),
        summary: await sellerSummary(me(req)),
    });
});
/** Where to ship it: read from WooCommerce when the seller opens the sale (the uHub never stores the buyer's address). */
storeRouter.get('/api/store/my-sales/:id/ship-to', requireAuth, async (req, res) => {
    const escrow = await db.selectFrom('SellerEscrow').select(['id', 'wc_order_id', 'seller_user_id', 'state']).where('id', '=', Number(req.params.id)).executeTakeFirst();
    if (!escrow || (escrow.seller_user_id !== me(req) && me(req) !== ADMIN_ID))
        return res.status(404).json({ error: 'Not found' });
    if (!['awaiting_shipment', 'shipped_proof_submitted'].includes(escrow.state) && me(req) !== ADMIN_ID)
        return res.status(409).json({ error: 'This sale no longer needs shipping.' });
    try {
        const answer = await wpStore('order', { id: escrow.wc_order_id, ship_to: true });
        res.set('Cache-Control', 'private, no-store').json({ ship_to: answer.order?.ship_to || null });
    }
    catch (error) {
        res.status(502).json({ error: 'The address could not be read from the store just now. Please try again in a minute.' });
    }
});
/** The seller says it shipped. A photo of the shipped item is required (Salem C); carrier and tracking number help but are optional. */
storeRouter.post('/api/store/my-sales/:id/shipped', requireAuth, async (req, res) => {
    const escrow = await db.selectFrom('SellerEscrow').selectAll().where('id', '=', Number(req.params.id)).executeTakeFirst();
    if (!escrow || escrow.seller_user_id !== me(req))
        return res.status(404).json({ error: 'Not found' });
    if (!['awaiting_shipment', 'shipped_proof_submitted'].includes(escrow.state))
        return res.status(409).json({ error: `This sale is ${escrow.state.replace(/_/g, ' ')}.` });
    const carrier = clean(req.body?.carrier, 60) || null;
    const tracking = clean(req.body?.tracking, 120) || null;
    let proof = escrow.proof_image_url;
    const file = req.files?.photo;
    if ((!file || Array.isArray(file)) && !proof)
        return res.status(400).json({ error: 'Please attach a photo of the shipped item.' });
    if (file && !Array.isArray(file)) {
        const stored = await storeUploadedPicture(file, path.join(dataDir(), 'store-proofs'), `proof-${escrow.id}-${randomUUID().slice(0, 8)}`);
        if ('error' in stored)
            return res.status(400).json({ error: stored.error });
        proof = stored.fileName;
    }
    const now = new Date().toISOString();
    await logAction(`escrow:${escrow.wc_order_id}:${escrow.wc_item_id}:shipped:${now}`, 'escrow-shipped', String(escrow.id), 'purchase', { carrier, tracking });
    await db.updateTable('SellerEscrow').set({ state: 'shipped_proof_submitted', carrier, tracking, proof_image_url: proof, proof_at: now, updated_at: now }).where('id', '=', escrow.id).execute();
    const seller = await db.selectFrom('users').select('username').where('id', '=', escrow.seller_user_id).executeTakeFirst();
    const line = await db.selectFrom('StoreOrderLines').select(['name', 'quantity']).where('wc_order_id', '=', escrow.wc_order_id).where('wc_item_id', '=', escrow.wc_item_id).executeTakeFirst();
    await sendSystemNotice([ADMIN_ID], `Shipped: sale #${escrow.id} from ${seller?.username || 'a seller'}`, `${seller?.username || 'The seller'} checked off that they shipped ${line?.quantity ?? 1} × ${line?.name || 'the item'} (order #${escrow.wc_order_id}).`
        + `${tracking ? `\nTracking: ${carrier || ''} ${tracking}` : ''}\nTheir photo is at the link below.\n\nIf it looks right, release ${money(escrow.seller_cents)} (97%) to them; ${money(escrow.union_cents)} (3%) stays in UnionWallet. `
        + `If not, you can deny the sale and the buyer gets ${money(escrow.gross_cents)} back. Both are in Admin Hub → Store → Seller payouts.`, `/api/store/proof/${escrow.id}`, true, true);
    await settleEscrowLedger(escrow.id);
    res.json({ ok: true });
});
/** The proof photo: only its seller and user id 1 may see it. */
storeRouter.get('/api/store/proof/:id', requireAuth, async (req, res) => {
    const escrow = await db.selectFrom('SellerEscrow').select(['seller_user_id', 'proof_image_url']).where('id', '=', Number(req.params.id)).executeTakeFirst();
    if (!escrow?.proof_image_url || (escrow.seller_user_id !== me(req) && me(req) !== ADMIN_ID))
        return res.status(404).end();
    const file = path.join(dataDir(), 'store-proofs', path.basename(escrow.proof_image_url));
    if (!fs.existsSync(file))
        return res.status(404).end();
    res.set('Cache-Control', 'private, no-store');
    res.sendFile(file);
});
// ---------- Admin Hub ----------
const topAdmin = async (req, res, next) => {
    if (me(req) === ADMIN_ID || await isTopAdmin(me(req)))
        return next();
    res.status(403).json({ error: 'Admins only' });
};
const userOne = (req, res, next) => {
    if (me(req) === ADMIN_ID)
        return next();
    res.status(403).json({ error: 'Only user id 1 can do this.' });
};
storeRouter.get('/api/store/admin/sku-report', requireAuth, topAdmin, async (_req, res) => {
    res.set('Cache-Control', 'no-store').json(await skuReport());
});
storeRouter.post('/api/store/admin/sync-now', requireAuth, topAdmin, async (_req, res) => {
    try {
        const catalog = await syncCatalog();
        const orders = await reconcileOrders().catch(error => ({ error: error.message }));
        res.json({ ok: true, catalog, orders });
    }
    catch (error) {
        res.status(502).json({ error: `WordPress/WooCommerce did not answer: ${error.message}` });
    }
});
storeRouter.post('/api/store/admin/relink', requireAuth, topAdmin, async (_req, res) => {
    res.json({ ok: true, linked: await linkBySku() });
});
storeRouter.get('/api/store/admin/escrow', requireAuth, topAdmin, async (req, res) => {
    const state = String(req.query.state || '');
    let query = db.selectFrom('SellerEscrow as e').leftJoin('users as u', 'u.id', 'e.seller_user_id')
        .leftJoin('StoreOrderLines as l', join => join.onRef('l.wc_order_id', '=', 'e.wc_order_id').onRef('l.wc_item_id', '=', 'e.wc_item_id'))
        .select(['e.id', 'e.wc_order_id', 'e.wc_item_id', 'e.seller_user_id', 'u.username as seller', 'e.state', 'e.gross_cents', 'e.seller_cents', 'e.union_cents',
        'e.carrier', 'e.tracking', 'e.proof_image_url', 'e.proof_at', 'e.approved_at', 'e.payout_reference', 'e.payout_at', 'e.payout_error', 'e.created_at', 'l.name', 'l.quantity',
        'e.denied_at', 'e.denied_reason', 'e.refund_state', 'e.refund_error',
        eb => eb.selectFrom('StoreOrders as o').leftJoin('users as b', 'b.id', 'o.buyer_user_id').select('b.username').whereRef('o.wc_order_id', '=', 'e.wc_order_id').as('buyer')]);
    if (state)
        query = query.where('e.state', '=', state);
    const rows = await query.orderBy('e.id', 'desc').limit(300).execute();
    res.set('Cache-Control', 'no-store').json({ escrow: rows.map(r => ({ ...r, has_proof: !!r.proof_image_url, proof_image_url: undefined })) });
});
/** UnionWallet: its own money, what it holds for sales not yet released, and what it owes each seller (21.026). */
storeRouter.get('/api/store/admin/wallet', requireAuth, topAdmin, async (_req, res) => {
    res.set('Cache-Control', 'no-store').json(await walletSummary());
});
storeRouter.get('/api/store/admin/actions', requireAuth, topAdmin, async (req, res) => {
    const onlyProblems = req.query.problems === '1';
    let query = db.selectFrom('StoreActionLog').selectAll();
    if (onlyProblems)
        query = query.where('state', '=', 'failed');
    res.set('Cache-Control', 'no-store').json({ actions: await query.orderBy('id', 'desc').limit(300).execute() });
});
/**
 * Release (Salem C, I): user id 1 checked the photo and the check-off, and releases THIS sale only: 97% to the seller's account,
 * 3% to UnionWallet. The admin's screen shows the exact amount and sends it back as seller_cents; if it doesn't match the sale, nothing
 * happens (so a seller can never get more than their share of this one sale).
 */
storeRouter.post('/api/store/admin/escrow/:id/approve', requireAuth, userOne, async (req, res) => {
    const escrow = await db.selectFrom('SellerEscrow').selectAll().where('id', '=', Number(req.params.id)).executeTakeFirst();
    if (!escrow)
        return res.status(404).json({ error: 'Not found' });
    if (escrow.state !== 'shipped_proof_submitted')
        return res.status(409).json({ error: 'Only a sale the seller marked shipped (with a photo) can be released.' });
    if (Number(req.body?.seller_cents) !== escrow.seller_cents) {
        return res.status(409).json({ error: `The amount to release for sale #${escrow.id} is ${money(escrow.seller_cents)}. Nothing was released; please check and try again.` });
    }
    const now = new Date().toISOString();
    await logAction(`escrow:${escrow.id}:approved`, 'escrow-approved', String(escrow.id), 'purchase', { by: ADMIN_ID, seller_cents: escrow.seller_cents, union_cents: escrow.union_cents });
    await db.updateTable('SellerEscrow').set({ state: 'admin_approved', approved_by: ADMIN_ID, approved_at: now, updated_at: now }).where('id', '=', escrow.id).execute();
    await settleEscrowLedger(escrow.id);
    await setActionState(`escrow:${escrow.id}:approved`, 'confirmed');
    await sendSystemNotice([escrow.seller_user_id], `Released: ${money(escrow.seller_cents)} for sale #${escrow.id}`, `The Union Secretary checked your shipping photo and released your 97% (${money(escrow.seller_cents)}) for order #${escrow.wc_order_id} to your seller account. You'll get another umiMail when it is sent to you.`, null, true, true);
    res.json({ ok: true });
});
/**
 * Deny (Salem H): user id 1 does not approve this sale, so the buyer gets the sale's whole amount back (item + tax + shipping share)
 * through the order's own payment method. Log first; the refund is asked for once. If it fails, the sale stays denied with the error,
 * and user 1 can press "Refund again" (or refund it by hand in WooCommerce → Orders). Never retried by the server.
 */
storeRouter.post('/api/store/admin/escrow/:id/deny', requireAuth, userOne, async (req, res) => {
    const escrow = await db.selectFrom('SellerEscrow').selectAll().where('id', '=', Number(req.params.id)).executeTakeFirst();
    if (!escrow)
        return res.status(404).json({ error: 'Not found' });
    const again = escrow.state === 'denied' && escrow.refund_state === 'failed';
    if (!again && !['awaiting_shipment', 'shipped_proof_submitted'].includes(escrow.state)) {
        return res.status(409).json({ error: escrow.state === 'denied' ? 'This sale is already denied and refunded.' : 'Only a sale whose money is still held can be denied.' });
    }
    const reason = clean(req.body?.reason, 300) || (again ? escrow.denied_reason : null) || 'Not approved by the Union';
    const attempts = await db.selectFrom('StoreActionLog').select(db.fn.countAll().as('n')).where('kind', '=', 'escrow-deny').where('ref', '=', String(escrow.id)).executeTakeFirstOrThrow();
    const key = `escrow:${escrow.id}:deny:${Number(attempts.n) + 1}`;
    await logAction(key, 'escrow-deny', String(escrow.id), 'purchase', { by: ADMIN_ID, reason, refund_cents: escrow.gross_cents });
    const now = new Date().toISOString();
    await db.updateTable('SellerEscrow').set({ state: 'denied', denied_at: escrow.denied_at || now, denied_reason: reason, refund_state: 'pending', refund_error: null, updated_at: now })
        .where('id', '=', escrow.id).execute();
    await setActionState(key, 'doing');
    try {
        const answer = await wpStore('refund-line', { order_id: escrow.wc_order_id, item_id: escrow.wc_item_id, amount_cents: escrow.gross_cents, reason: `Sale not approved: ${reason}` });
        await db.updateTable('SellerEscrow').set({ refund_state: 'done', wc_refund_id: answer.refund_id || null, refunded_at: new Date().toISOString(), updated_at: new Date().toISOString() }).where('id', '=', escrow.id).execute();
        await setActionState(key, 'done');
    }
    catch (error) {
        const message = String(error?.message || error).slice(0, 300);
        await db.updateTable('SellerEscrow').set({ refund_state: 'failed', refund_error: message, updated_at: new Date().toISOString() }).where('id', '=', escrow.id).execute();
        await setActionState(key, 'failed', message);
        await settleEscrowLedger(escrow.id);
        return res.status(502).json({ error: `Sale #${escrow.id} is denied, but the refund did not go through: ${message}. You can press "Refund again", or refund it by hand in WooCommerce → Orders.` });
    }
    await settleEscrowLedger(escrow.id);
    await setActionState(key, 'confirmed');
    const order = await db.selectFrom('StoreOrders').select(['buyer_user_id']).where('wc_order_id', '=', escrow.wc_order_id).executeTakeFirst();
    await sendSystemNotice([escrow.seller_user_id], `Sale #${escrow.id} was not approved`, `The Union Secretary did not approve sale #${escrow.id} (order #${escrow.wc_order_id}), so the buyer was refunded and nothing will be paid out for it.\nReason: ${reason}`, null, true, true);
    if (order?.buyer_user_id) {
        await sendSystemNotice([order.buyer_user_id], `Refund for order #${escrow.wc_order_id}`, `${money(escrow.gross_cents)} is on its way back to how you paid, because this sale was not approved by the Union. Banks can take a few days to show it.`, null, true, true);
    }
    await setActionState(key, 'delivered');
    void syncOrder(escrow.wc_order_id).catch(() => undefined); // brings our copy of the order up to date (refund lines)
    res.json({ ok: true, refunded_cents: escrow.gross_cents });
});
/**
 * User id 1 records that the seller's money was SENT (bank transfer, Stripe payout… outside the site), with its reference.
 * Log first: payout:<id>:<n> is logged BEFORE the row changes. A payout is never retried by the server: if it failed, user 1
 * marks it failed (the seller is told), and starts a new payout by hand when ready (a new number n).
 */
storeRouter.post('/api/store/admin/escrow/:id/payout', requireAuth, userOne, async (req, res) => {
    const escrow = await db.selectFrom('SellerEscrow').selectAll().where('id', '=', Number(req.params.id)).executeTakeFirst();
    if (!escrow)
        return res.status(404).json({ error: 'Not found' });
    const outcome = req.body?.outcome === 'failed' ? 'failed' : 'sent';
    if (!['admin_approved', 'payout_failed'].includes(escrow.state))
        return res.status(409).json({ error: 'Approve the shipping proof first.' });
    const reference = clean(req.body?.reference, 120);
    const reason = clean(req.body?.reason, 300);
    if (outcome === 'sent' && !reference)
        return res.status(400).json({ error: 'Give the payout reference (for example the bank or Stripe transfer id).' });
    const attempts = await db.selectFrom('StoreActionLog').select(db.fn.countAll().as('n')).where('kind', '=', 'payout').where('ref', '=', String(escrow.id)).executeTakeFirstOrThrow();
    const key = `payout:${escrow.id}:${Number(attempts.n) + (outcome === 'failed' ? 0 : 1)}`;
    const row = await logAction(key, 'payout', String(escrow.id), 'purchase', { cents: escrow.seller_cents, reference, by: ADMIN_ID });
    if (reached(row.state, 'confirmed') && outcome === 'sent')
        return res.status(409).json({ error: 'This payout was already recorded.' });
    const now = new Date().toISOString();
    if (outcome === 'sent') {
        await setActionState(key, 'doing');
        await db.updateTable('SellerEscrow').set({ state: 'payout_sent', payout_reference: reference, payout_at: now, payout_error: null, updated_at: now }).where('id', '=', escrow.id).execute();
        await settleEscrowLedger(escrow.id);
        await setActionState(key, 'done');
        await setActionState(key, 'confirmed');
        await sendSystemNotice([escrow.seller_user_id], `Payment sent: ${money(escrow.seller_cents)}`, `Your money for sale #${escrow.id} (order #${escrow.wc_order_id}) was sent. Reference: ${reference}.`, null, true, true);
        await setActionState(key, 'delivered');
    }
    else {
        await setActionState(key, 'failed', reason || 'Payout failed');
        await db.updateTable('SellerEscrow').set({ state: 'payout_failed', payout_error: reason || 'Payout failed', updated_at: now }).where('id', '=', escrow.id).execute();
        await sendSystemNotice([escrow.seller_user_id], `Payment did not go through: sale #${escrow.id}`, `Sending your ${money(escrow.seller_cents)} failed${reason ? ` (${reason})` : ''}. Please check your payout details with the admin; it will be tried again by hand.`, null, true, true);
    }
    res.json({ ok: true });
});
/** User id 1: give PixelTickets for an order bought while logged out (the order line is credited once). */
storeRouter.post('/api/store/admin/credit-pixeltickets', requireAuth, userOne, async (req, res) => {
    const orderId = Number(req.body?.wc_order_id);
    const itemId = Number(req.body?.wc_item_id);
    const userId = Number(req.body?.user_id);
    const line = await db.selectFrom('StoreOrderLines').selectAll().where('wc_order_id', '=', orderId).where('wc_item_id', '=', itemId).executeTakeFirst();
    const order = await db.selectFrom('StoreOrders').select(['is_paid']).where('wc_order_id', '=', orderId).executeTakeFirst();
    if (!line || line.kind !== 'pixeltickets' || !order?.is_paid)
        return res.status(404).json({ error: 'No paid PixelTickets line like that.' });
    const user = await db.selectFrom('users').select('id').where('id', '=', userId).executeTakeFirst();
    if (!user)
        return res.status(404).json({ error: 'No such account.' });
    const amount = line.pixeltickets_each * line.quantity;
    await logAction(`pixeltickets:${orderId}:${itemId}`, 'pixeltickets-credit', `${orderId}/${itemId}`, 'purchase', { user: userId, amount, by: ADMIN_ID });
    await creditPixelTickets(userId, amount, `wc:${orderId}:${itemId}`, `bought (order #${orderId}), credited by admin`);
    await setActionState(`pixeltickets:${orderId}:${itemId}`, 'confirmed');
    res.json({ ok: true, amount });
});
export default storeRouter;
