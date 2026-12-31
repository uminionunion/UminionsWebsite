// README 21.008 + 21.011 (V3.06): the store's doors.
//   Inside Docker only (WordPress → uHub):   POST /api/store/internal/event      "something changed, come and look"
//                                            GET  /api/store/internal/verify     "did you really ask me for this?" (wp-bridge.ts)
//   WooCommerce webhooks (optional, signed): POST /api/store/webhooks            (index.ts mounts it before the JSON reader)
//   Everyone:                                GET  /api/store/woo-info             WooCommerce price/stock/variations for cart items
//   Members:                                 GET  /api/store/my-orders            what I bought
//                                            GET  /api/store/my-sales             what I sold (escrow), POST .../:id/shipped (proof)
//   Admin Hub (top admins read, user id 1 acts): /api/store/admin/...            SKU report, sync now, escrow, approve, payout
//   22.047 SellerAccount (members):          GET  /api/store/seller-account, POST .../withdraw, POST .../withdrawals/:id/cancel
//          Withdrawals (a list to read):    GET  /api/store/admin/withdrawals (Stripe Connect sends them once it is on; nobody sends by hand)
import { Router } from 'express';
import path from 'path';
import fs from 'fs';
import { createHmac, timingSafeEqual, randomUUID } from 'crypto';
import { db } from '../db.js';
import { requireAuth } from '../auth-middleware.js';
import { isTopAdmin } from '../community.js';
import { storeUploadedPicture } from '../safe-picture.js';
// ~~import { sendSystemNotice } from '../umimail.js';~~ (22.048: through store-mail.ts, which keeps a copy of every store umiMail)
import { sendSystemNotice, storeMailRecords } from './store-mail.js';
import { fromInsideDockerOnly, verifyCode } from './wp-bridge.js';
import { syncCatalog, skuReport, wooInfoFor, linkBySku } from './catalog.js';
import { sendRestPreview, startSendRest, copyMissingPicturesNow, wooItems, wooItemDetail, editWooItem } from './woo-editor.js';
import { pictureSyncPreview, startPictureSync } from './picture-sync.js';
import { syncOrder, reconcileOrders, creditPixelTickets, shipByOf, UNION_HOUSE } from './orders.js';
import { logAction, setActionState, reached, onceAction, PURCHASE_RETAIN } from './store-log.js';
import { wpStore } from './wp-bridge.js';
import { settleEscrowLedger, walletSummary, sellerSummary, checkCanRelease, checkCanRefund, checkCanPayout } from './wallet.js';
import { spendOnPixelTickets, payDebt, unionDollarsOf, unionDollarLog, debtSummary, spendOnUnionTokens } from './union-dollars.js'; // 22.047; round 153 (umiRO)
import { sellerAccount, requestWithdrawal, cancelWithdrawal, listWithdrawals, hasOpenWithdrawal } from './withdrawals.js'; // 22.047 (completeWithdrawal / returnWithdrawal: for Stripe Connect's webhook)
import { makeRateLimiter } from '../request-guards.js';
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
    const photos = await photosFor(rows.map(r => r.id));
    res.set('Cache-Control', 'no-store').json({
        sales: rows.map(r => ({ ...r, has_proof: !!r.proof_image_url, proof_image_url: undefined, photos: photos.get(r.id) || [],
            // 21.029 (Salem B): ship within 7 days of the sale, or The unionHouse may refund the buyer.
            ship_by: shipByOf(r.created_at) })),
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
// 21.029 (Salem B): up to 5 shipping photos per sale, JPG or PNG only, each cleaned (re-made without hidden data) before it is kept.
// Size per photo: 15 MB by default (proofMaxBytes below, Salem C). README 21.029 explains why not 3 GB.
const PROOF_KINDS = new Set(['.jpg', '.jpeg', '.png']);
const MAX_PROOF_PHOTOS = 5;
// 21.029 (Salem C): 15 MB per photo, the same as the site's other pictures. Every common host takes that without special settings
// (it fits under Apache's 64 MB request limit here and the upload reader's 64 MB, and well under what shared hosts and proxies allow
// once raised from their small defaults), and a phone photo is about 2-8 MB.
// STORE_PROOF_MAX_MB can change it, between 1 and 60 (above 60 the 64 MB request limits would refuse the upload anyway).
const proofMaxBytes = () => Math.min(60, Math.max(1, Number(process.env.STORE_PROOF_MAX_MB) || 15)) * 1024 * 1024;
const SHIPPING_STATES = ['awaiting_shipment', 'shipped_proof_submitted'];
const proofFolder = () => path.join(dataDir(), 'store-proofs');
async function photosFor(escrowIds) {
    if (!escrowIds.length)
        return new Map();
    const rows = await db.selectFrom('SellerEscrowPhotos').select(['id', 'escrow_id']).where('escrow_id', 'in', escrowIds).orderBy('id').execute();
    const map = new Map();
    for (const r of rows)
        map.set(r.escrow_id, [...(map.get(r.escrow_id) || []), r.id]);
    return map;
}
/** Cleans and keeps one shipping photo for a sale. Returns an error text, or null when it was kept. */
async function addProofPhoto(escrow, file) {
    const count = await db.selectFrom('SellerEscrowPhotos').select(db.fn.countAll().as('n')).where('escrow_id', '=', escrow.id).executeTakeFirstOrThrow();
    if (Number(count.n) >= MAX_PROOF_PHOTOS)
        return `Up to ${MAX_PROOF_PHOTOS} photos per sale. Remove one first.`;
    const stored = await storeUploadedPicture(file, proofFolder(), `proof-${escrow.id}-${randomUUID().slice(0, 8)}`, { extensions: PROOF_KINDS, kindsText: 'JPG or PNG', maxBytes: proofMaxBytes() });
    if ('error' in stored)
        return stored.error;
    const bytes = fs.existsSync(path.join(proofFolder(), stored.fileName)) ? fs.statSync(path.join(proofFolder(), stored.fileName)).size : 0;
    await db.insertInto('SellerEscrowPhotos').values({ escrow_id: escrow.id, file_name: stored.fileName, bytes, retain_until: PURCHASE_RETAIN() }).execute();
    if (!escrow.proof_image_url) {
        await db.updateTable('SellerEscrow').set({ proof_image_url: stored.fileName, updated_at: new Date().toISOString() }).where('id', '=', escrow.id).execute();
        escrow.proof_image_url = stored.fileName;
    }
    await logAction(`escrow:${escrow.id}:photo:${stored.fileName}`, 'escrow-photo', String(escrow.id), 'purchase', { file: stored.fileName, bytes });
    return null;
}
/** Add one shipping photo (field "photo"). The seller can add photos before or with "I shipped it", until The unionHouse decides. */
storeRouter.post('/api/store/my-sales/:id/photos', requireAuth, async (req, res) => {
    const escrow = await db.selectFrom('SellerEscrow').selectAll().where('id', '=', Number(req.params.id)).executeTakeFirst();
    if (!escrow || escrow.seller_user_id !== me(req))
        return res.status(404).json({ error: 'Not found' });
    if (!SHIPPING_STATES.includes(escrow.state))
        return res.status(409).json({ error: `This sale is ${escrow.state.replace(/_/g, ' ')}.` });
    const file = req.files?.photo;
    if (!file || Array.isArray(file))
        return res.status(400).json({ error: 'Please attach one photo (JPG or PNG).' });
    const problem = await addProofPhoto(escrow, file);
    if (problem)
        return res.status(400).json({ error: problem });
    res.json({ ok: true, photos: (await photosFor([escrow.id])).get(escrow.id) || [] });
});
/** Remove one shipping photo, before The unionHouse decides. The last photo of a sale marked shipped can't be removed. */
storeRouter.delete('/api/store/my-sales/:id/photos/:photoId', requireAuth, async (req, res) => {
    const escrow = await db.selectFrom('SellerEscrow').selectAll().where('id', '=', Number(req.params.id)).executeTakeFirst();
    if (!escrow || escrow.seller_user_id !== me(req))
        return res.status(404).json({ error: 'Not found' });
    if (!SHIPPING_STATES.includes(escrow.state))
        return res.status(409).json({ error: `This sale is ${escrow.state.replace(/_/g, ' ')}.` });
    const photo = await db.selectFrom('SellerEscrowPhotos').selectAll().where('id', '=', Number(req.params.photoId)).where('escrow_id', '=', escrow.id).executeTakeFirst();
    if (!photo)
        return res.status(404).json({ error: 'Not found' });
    const others = await db.selectFrom('SellerEscrowPhotos').select(['file_name']).where('escrow_id', '=', escrow.id).where('id', '<>', photo.id).orderBy('id').execute();
    if (escrow.state === 'shipped_proof_submitted' && !others.length)
        return res.status(400).json({ error: 'Add another photo first: a sale marked shipped needs at least one.' });
    await db.deleteFrom('SellerEscrowPhotos').where('id', '=', photo.id).execute();
    if (escrow.proof_image_url === photo.file_name) {
        await db.updateTable('SellerEscrow').set({ proof_image_url: others[0]?.file_name || null, updated_at: new Date().toISOString() }).where('id', '=', escrow.id).execute();
    }
    await fs.promises.rm(path.join(proofFolder(), path.basename(photo.file_name)), { force: true }).catch(() => undefined);
    await logAction(`escrow:${escrow.id}:photo-removed:${photo.id}`, 'escrow-photo', String(escrow.id), 'purchase', { removed: photo.file_name });
    res.json({ ok: true, photos: (await photosFor([escrow.id])).get(escrow.id) || [] });
});
/** The seller says it shipped. At least one photo of the shipped item is required (Salem C); carrier and tracking help but are optional. */
storeRouter.post('/api/store/my-sales/:id/shipped', requireAuth, async (req, res) => {
    const escrow = await db.selectFrom('SellerEscrow').selectAll().where('id', '=', Number(req.params.id)).executeTakeFirst();
    if (!escrow || escrow.seller_user_id !== me(req))
        return res.status(404).json({ error: 'Not found' });
    if (!SHIPPING_STATES.includes(escrow.state))
        return res.status(409).json({ error: `This sale is ${escrow.state.replace(/_/g, ' ')}.` });
    const carrier = clean(req.body?.carrier, 60) || null;
    const tracking = clean(req.body?.tracking, 120) || null;
    // A photo can come with this request too (one or several "photo" fields), or was added before through /photos.
    const sent = req.files?.photo;
    for (const file of (Array.isArray(sent) ? sent : sent ? [sent] : [])) {
        const problem = await addProofPhoto(escrow, file);
        if (problem)
            return res.status(400).json({ error: problem });
    }
    const photos = (await photosFor([escrow.id])).get(escrow.id) || [];
    if (!photos.length && !escrow.proof_image_url)
        return res.status(400).json({ error: 'Please attach a photo of the shipped item.' });
    const now = new Date().toISOString();
    await logAction(`escrow:${escrow.wc_order_id}:${escrow.wc_item_id}:shipped:${now}`, 'escrow-shipped', String(escrow.id), 'purchase', { carrier, tracking, photos: photos.length });
    await db.updateTable('SellerEscrow').set({ state: 'shipped_proof_submitted', carrier, tracking, proof_at: now, updated_at: now }).where('id', '=', escrow.id).execute();
    const seller = await db.selectFrom('users').select('username').where('id', '=', escrow.seller_user_id).executeTakeFirst();
    const line = await db.selectFrom('StoreOrderLines').select(['name', 'quantity']).where('wc_order_id', '=', escrow.wc_order_id).where('wc_item_id', '=', escrow.wc_item_id).executeTakeFirst();
    await sendSystemNotice([ADMIN_ID], `Shipped: sale #${escrow.id} from ${seller?.username || 'a seller'}`, `${seller?.username || 'The seller'} checked off that they shipped ${line?.quantity ?? 1} × ${line?.name || 'the item'} (order #${escrow.wc_order_id}).`
        + `${tracking ? `\nTracking: ${carrier || ''} ${tracking}` : ''}\nThey attached ${photos.length || 1} photo${(photos.length || 1) === 1 ? '' : 's'}; the first is at the link below, all of them in Admin Hub → Store → Seller payouts.\n\n`
        // ~~If it looks right, release ${money(escrow.seller_cents)} (97%) to them; ${money(escrow.union_cents)} (3%) stays in UnionWallet.~~ (22.048: the costs are shown)
        + `Sale ${money(escrow.gross_cents)}: sales tax ${money(Number(escrow.tax_cents) || 0)} and card fee ${money(Number(escrow.card_fee_cents) || 0)}${escrow.card_fee_source === 'estimate' ? ' (estimate)' : ''} come off first. `
        + `If it looks right, release ${money(escrow.seller_cents)} unionDollars (97% of what is left) to them; ${money(escrow.union_cents)} (3%) stays in UnionWallet. `
        + `If not, you can deny the sale and the buyer gets ${money(escrow.gross_cents)} back (the seller then owes the ${money(Number(escrow.card_fee_cents) || 0)} card fee).`, `/api/store/proof/${escrow.id}`, true, true, { kind: 'shipped', wcOrderId: escrow.wc_order_id, escrowId: escrow.id, amounts: { gross_cents: escrow.gross_cents, tax_cents: escrow.tax_cents, card_fee_cents: escrow.card_fee_cents, card_fee_source: escrow.card_fee_source, seller_cents: escrow.seller_cents, union_cents: escrow.union_cents, photos: photos.length } });
    await settleEscrowLedger(escrow.id);
    res.json({ ok: true, photos });
});
/** Shipping photos: only the sale's seller and user id 1 (The unionHouse) may see them. /proof/:id is the first; /proof/:id/:photoId any. */
storeRouter.get('/api/store/proof/:id{/:photoId}', requireAuth, async (req, res) => {
    const escrow = await db.selectFrom('SellerEscrow').select(['id', 'seller_user_id', 'proof_image_url']).where('id', '=', Number(req.params.id)).executeTakeFirst();
    if (!escrow || (escrow.seller_user_id !== me(req) && me(req) !== ADMIN_ID))
        return res.status(404).end();
    let name = escrow.proof_image_url;
    if (req.params.photoId) {
        const photo = await db.selectFrom('SellerEscrowPhotos').select('file_name').where('id', '=', Number(req.params.photoId)).where('escrow_id', '=', escrow.id).executeTakeFirst();
        name = photo?.file_name || null;
    }
    if (!name)
        return res.status(404).end();
    const file = path.join(proofFolder(), path.basename(name));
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
// ---------- v3.6.01 miniPatch (README 22.021–22.023): Send the rest to WooCommerce + the WooCommerce item editor, user id 1 only ----------
storeRouter.get('/api/store/admin/send-rest', requireAuth, userOne, async (_req, res) => {
    res.set('Cache-Control', 'no-store').json(await sendRestPreview());
});
storeRouter.post('/api/store/admin/send-rest', requireAuth, userOne, async (req, res) => {
    if (!startSendRest(me(req))) {
        res.status(409).json({ error: 'Send the rest is already running.' });
        return;
    }
    res.json({ ok: true, started: true });
});
storeRouter.post('/api/store/admin/fill-pictures', requireAuth, userOne, async (_req, res) => {
    try {
        res.json({ ok: true, ...(await copyMissingPicturesNow()) });
    }
    catch (error) {
        res.status(502).json({ error: `WordPress/WooCommerce did not answer: ${error.message}` });
    }
});
// 22.031 (Salem 2026-12-17): "Fix WooCommerce pictures" for every linked product (mode check = changes nothing, mode fix = repairs).
storeRouter.get('/api/store/admin/picture-sync', requireAuth, userOne, async (_req, res) => {
    res.set('Cache-Control', 'no-store').json(await pictureSyncPreview());
});
storeRouter.post('/api/store/admin/picture-sync', requireAuth, userOne, async (req, res) => {
    const mode = req.body?.mode === 'fix' ? 'fix' : 'check';
    const refused = startPictureSync(me(req), mode);
    if (refused) {
        res.status(409).json({ error: refused });
        return;
    }
    res.json({ ok: true, started: true, mode });
});
storeRouter.get('/api/store/admin/woo-items', requireAuth, userOne, async (req, res) => {
    const page = Math.min(500, Math.max(1, Number(req.query.page) || 1));
    res.set('Cache-Control', 'no-store').json(await wooItems(String(req.query.q || ''), String(req.query.only || ''), page));
});
storeRouter.get('/api/store/admin/woo-items/:wcId', requireAuth, userOne, async (req, res) => {
    const wcId = Number(req.params.wcId);
    if (!Number.isInteger(wcId) || wcId <= 0) {
        res.status(400).json({ error: 'Bad product number' });
        return;
    }
    try {
        res.set('Cache-Control', 'no-store').json(await wooItemDetail(wcId));
    }
    catch (error) {
        res.status(502).json({ error: `WooCommerce did not answer: ${error.message}` });
    }
});
// Pictures come in as files (main_picture: 1 file; gallery: up to 5), each checked by safe-picture.ts (15 MB, JPG/PNG/GIF/WebP), saved under
// /api/uploads like every product picture, then WordPress fetches them from the uHub (inside Docker). Text fields come as form fields.
storeRouter.post('/api/store/admin/woo-items/:wcId', requireAuth, userOne, async (req, res) => {
    const wcId = Number(req.params.wcId);
    if (!Number.isInteger(wcId) || wcId <= 0) {
        res.status(400).json({ error: 'Bad product number' });
        return;
    }
    const body = req.body || {};
    const edit = {};
    const text = (field, max, keepLines = false) => {
        if (body[field] === undefined)
            return;
        const value = String(body[field] ?? '');
        edit[field] = (keepLines ? value.replace(/\u0000/g, '') : clean(value, max)).slice(0, max).trim();
    };
    text('name', 300);
    text('slug', 200);
    text('sku', 64);
    text('regular_price', 20);
    text('sale_price', 20);
    text('weight', 20);
    text('length', 20);
    text('width', 20);
    text('height', 20);
    text('shipping_class', 100);
    text('description', 20000, true);
    text('short_description', 4000, true);
    if (edit.slug !== undefined)
        edit.slug = edit.slug.toLowerCase();
    const ids = (value) => String(value ?? '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 40);
    if (body.main_image_id)
        edit.main_image_id = ids(body.main_image_id)[0];
    if (body.remove_image_ids)
        edit.remove_image_ids = ids(body.remove_image_ids);
    // "Use the uHub picture": the linked uHub product's own picture (read here, never a link typed by the visitor).
    if (body.use_uhub_picture === '1') {
        const linked = await db.selectFrom('MainHubUpgradeV001ForProducts').select('image_url').where('wc_product_id', '=', wcId).orderBy('id').executeTakeFirst();
        if (!linked?.image_url) {
            res.status(400).json({ error: 'The linked uHub product has no picture.' });
            return;
        }
        edit.main_image_url = linked.image_url;
    }
    const files = req.files || {};
    const asList = (value) => (value ? (Array.isArray(value) ? value : [value]) : []);
    const main = asList(files.main_picture).slice(0, 1);
    const gallery = asList(files.gallery);
    if (gallery.length > 5) {
        res.status(400).json({ error: 'Up to 5 gallery pictures at a time.' });
        return;
    }
    const uploadDir = path.join(dataDir(), 'uploads');
    await fs.promises.mkdir(uploadDir, { recursive: true });
    const save = async (file) => {
        const stored = await storeUploadedPicture(file, uploadDir, `woo-${wcId}-${Date.now()}-${randomUUID().slice(0, 8)}`);
        if ('error' in stored)
            throw new Error(stored.error);
        return `/api/uploads/${stored.fileName}`;
    };
    try {
        if (main.length)
            edit.main_image_url = await save(main[0]);
        if (gallery.length) {
            edit.gallery_add_urls = [];
            for (const file of gallery)
                edit.gallery_add_urls.push(await save(file));
        }
    }
    catch (error) {
        res.status(400).json({ error: error.message });
        return;
    }
    if (!Object.keys(edit).length) {
        res.status(400).json({ error: 'Nothing to change.' });
        return;
    }
    const result = await editWooItem(wcId, edit, me(req));
    if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
    }
    res.json(result);
});
storeRouter.get('/api/store/admin/escrow', requireAuth, topAdmin, async (req, res) => {
    const state = String(req.query.state || '');
    let query = db.selectFrom('SellerEscrow as e').leftJoin('users as u', 'u.id', 'e.seller_user_id')
        .leftJoin('StoreOrderLines as l', join => join.onRef('l.wc_order_id', '=', 'e.wc_order_id').onRef('l.wc_item_id', '=', 'e.wc_item_id'))
        .select(['e.id', 'e.wc_order_id', 'e.wc_item_id', 'e.seller_user_id', 'u.username as seller', 'e.state', 'e.gross_cents', 'e.seller_cents', 'e.union_cents', 'e.tax_cents', 'e.card_fee_cents', 'e.card_fee_source',
        'e.carrier', 'e.tracking', 'e.proof_image_url', 'e.proof_at', 'e.approved_at', 'e.payout_reference', 'e.payout_at', 'e.payout_error', 'e.created_at', 'l.name', 'l.quantity',
        'e.denied_at', 'e.denied_reason', 'e.refund_state', 'e.refund_error',
        eb => eb.selectFrom('StoreOrders as o').leftJoin('users as b', 'b.id', 'o.buyer_user_id').select('b.username').whereRef('o.wc_order_id', '=', 'e.wc_order_id').as('buyer')]);
    if (state)
        query = query.where('e.state', '=', state);
    const rows = await query.orderBy('e.id', 'desc').limit(300).execute();
    const photos = await photosFor(rows.map(r => r.id));
    res.set('Cache-Control', 'no-store').json({ escrow: rows.map(r => ({ ...r, has_proof: !!r.proof_image_url, proof_image_url: undefined, photos: photos.get(r.id) || [] })) });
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
 * 21.030 (Salem B): the no-overspend guard. When UnionWallet does not really hold the money for a release, a refund or a payout,
 * nothing moves: the try is logged (StoreActionLog, kind money-blocked, kept 27 years), user id 1 gets one priority umiMail per
 * problem, and the answer says why. So a code mistake or a refund made elsewhere can never make the Union pay out money it doesn't have.
 */
const BLOCKED_WORDS = { release: ['release', 'released'], refund: ['refund', 'refunded'], payout: ['payout', 'recorded as sent'] };
async function blockMoney(escrow, what, result, res) {
    const check = result;
    const tries = await db.selectFrom('StoreActionLog').select(db.fn.countAll().as('n')).where('kind', '=', 'money-blocked').where('ref', '=', String(escrow.id)).executeTakeFirstOrThrow();
    const key = `escrow:${escrow.id}:blocked:${what}:${Number(tries.n) + 1}`;
    await logAction(key, 'money-blocked', String(escrow.id), 'purchase', { what, code: check.code, reason: check.reason, by: ADMIN_ID });
    await setActionState(key, 'failed', check.reason);
    await onceAction(`escrow:${escrow.id}:blocked-mail:${what}:${check.code}`, 'money-blocked-mail', String(escrow.id), 'purchase', () => sendSystemNotice([ADMIN_ID], `Blocked: ${BLOCKED_WORDS[what][0]} for sale #${escrow.id} (UnionWallet doesn't hold the money)`, `The ${BLOCKED_WORDS[what][0]} for sale #${escrow.id} (order #${escrow.wc_order_id}) was stopped, because ${check.reason}. Nothing moved.\n`
        + `Please check the order in WooCommerce → Orders and Traffic → Store sales before trying again.`, null, true, false, { kind: 'money-blocked', wcOrderId: escrow.wc_order_id, escrowId: escrow.id, amounts: { what, code: check.code } }));
    return res.status(409).json({ error: `Nothing was ${BLOCKED_WORDS[what][1]} for sale #${escrow.id}: ${check.reason}.`, blocked: check.code });
}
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
    const canRelease = await checkCanRelease(escrow);
    if (!canRelease.ok)
        return blockMoney(escrow, 'release', canRelease, res);
    const now = new Date().toISOString();
    await logAction(`escrow:${escrow.id}:approved`, 'escrow-approved', String(escrow.id), 'purchase', { by: ADMIN_ID, seller_cents: escrow.seller_cents, union_cents: escrow.union_cents });
    await db.updateTable('SellerEscrow').set({ state: 'admin_approved', approved_by: ADMIN_ID, approved_at: now, updated_at: now }).where('id', '=', escrow.id).execute();
    await settleEscrowLedger(escrow.id);
    await setActionState(`escrow:${escrow.id}:approved`, 'confirmed');
    // ~~`Approved: … is now in your seller account` / "(your 97% of ${gross}) … You'll get another umiMail when the money is sent to you."~~ (22.048: unionDollars, costs shown)
    const tax = Number(escrow.tax_cents) || 0, fee = Number(escrow.card_fee_cents) || 0;
    await sendSystemNotice([escrow.seller_user_id], `Approved: ${money(escrow.seller_cents)} unionDollars are now in your SellerAccount (sale #${escrow.id})`, `${UNION_HOUSE} checked your shipping photos and approved this sale.\n`
        + `Sale ${money(escrow.gross_cents)} − sales tax ${money(tax)} − card fee ${money(fee)} = ${money(escrow.gross_cents - tax - fee)}.\n`
        + `Your 97%: ${money(escrow.seller_cents)} unionDollars (1 unionDollar = $1), now in Home → My Store → SellerAccount and My Inventory. The Union's 3%: ${money(escrow.union_cents)}.\n`
        + `You can spend them on the site (PixelTickets) or withdraw them once withdrawals open. Order #${escrow.wc_order_id}.`, null, true, true, { kind: 'approved', wcOrderId: escrow.wc_order_id, escrowId: escrow.id, amounts: { gross_cents: escrow.gross_cents, tax_cents: tax, card_fee_cents: fee, card_fee_source: escrow.card_fee_source, seller_cents: escrow.seller_cents, union_cents: escrow.union_cents } });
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
    const canRefund = await checkCanRefund(escrow);
    if (!canRefund.ok)
        return blockMoney(escrow, 'refund', canRefund, res);
    const reason = clean(req.body?.reason, 300) || (again ? escrow.denied_reason : null) || `Not approved by ${UNION_HOUSE}`;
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
    const deniedFee = Number(escrow.card_fee_cents) || 0;
    await sendSystemNotice([escrow.seller_user_id], `Sale #${escrow.id} was not approved`, `${UNION_HOUSE} did not approve sale #${escrow.id} (order #${escrow.wc_order_id}), so the buyer was refunded and nothing will be paid out for it.\nReason: ${reason}`
        + (deniedFee > 0 ? `\nStripe keeps its ${money(deniedFee)} card fee on refunds, so you owe it. Pay it off in Home → My Store → SellerAccount to sell again.` : ''), null, true, true, { kind: 'denied', wcOrderId: escrow.wc_order_id, escrowId: escrow.id, amounts: { gross_cents: escrow.gross_cents, card_fee_cents: deniedFee, owed_cents: deniedFee } });
    if (order?.buyer_user_id) {
        await sendSystemNotice([order.buyer_user_id], `Refund for order #${escrow.wc_order_id}`, `${money(escrow.gross_cents)} is on its way back to how you paid, because ${UNION_HOUSE} did not approve this sale (the seller didn't show it was shipped as needed). Banks can take a few days to show it.`, null, true, true, { kind: 'refund', wcOrderId: escrow.wc_order_id, escrowId: escrow.id, amounts: { refunded_cents: escrow.gross_cents } });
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
    // 22.047: sellers cash out with Withdraw now. A sale already partly paid by a withdrawal, or a seller with a withdrawal waiting, is paid
    // through Admin Hub → Store → Withdrawals, so the same money can never be sent twice.
    if (outcome === 'sent' && ((Number(escrow.paid_out_cents) || 0) > 0 || await hasOpenWithdrawal(escrow.seller_user_id))) {
        return res.status(409).json({ error: `This seller has a withdrawal waiting (or this sale was partly paid by one). Please use Store → Withdrawals for sale #${escrow.id}'s money.` });
    }
    const reference = clean(req.body?.reference, 120);
    const reason = clean(req.body?.reason, 300);
    if (outcome === 'sent' && !reference)
        return res.status(400).json({ error: 'Give the payout reference (for example the bank or Stripe transfer id).' });
    if (outcome === 'sent') {
        const canPay = await checkCanPayout(escrow);
        if (!canPay.ok)
            return blockMoney(escrow, 'payout', canPay, res);
    }
    const attempts = await db.selectFrom('StoreActionLog').select(db.fn.countAll().as('n')).where('kind', '=', 'payout').where('ref', '=', String(escrow.id)).executeTakeFirstOrThrow();
    const key = `payout:${escrow.id}:${Number(attempts.n) + (outcome === 'failed' ? 0 : 1)}`;
    const row = await logAction(key, 'payout', String(escrow.id), 'purchase', { cents: escrow.seller_cents, reference, by: ADMIN_ID });
    if (reached(row.state, 'confirmed') && outcome === 'sent')
        return res.status(409).json({ error: 'This payout was already recorded.' });
    const now = new Date().toISOString();
    if (outcome === 'sent') {
        await setActionState(key, 'doing');
        await db.updateTable('SellerEscrow').set({ state: 'payout_sent', payout_reference: reference, payout_at: now, payout_error: null, updated_at: now, paid_out_cents: escrow.seller_cents }).where('id', '=', escrow.id).execute();
        await settleEscrowLedger(escrow.id);
        await setActionState(key, 'done');
        await setActionState(key, 'confirmed');
        await sendSystemNotice([escrow.seller_user_id], `Payment sent: ${money(escrow.seller_cents)}`, `Your money for sale #${escrow.id} (order #${escrow.wc_order_id}) was sent. Reference: ${reference}.`, null, true, true, { kind: 'payout-sent', wcOrderId: escrow.wc_order_id, escrowId: escrow.id, amounts: { seller_cents: escrow.seller_cents } });
        await setActionState(key, 'delivered');
    }
    else {
        await setActionState(key, 'failed', reason || 'Payout failed');
        await db.updateTable('SellerEscrow').set({ state: 'payout_failed', payout_error: reason || 'Payout failed', updated_at: now }).where('id', '=', escrow.id).execute();
        await sendSystemNotice([escrow.seller_user_id], `Payment did not go through: sale #${escrow.id}`, `Sending your ${money(escrow.seller_cents)} failed${reason ? ` (${reason})` : ''}. Please check your payout details with ${UNION_HOUSE} by umiMail; it will be sent again by hand.`, null, true, true, { kind: 'payout-failed', wcOrderId: escrow.wc_order_id, escrowId: escrow.id, amounts: { seller_cents: escrow.seller_cents } });
    }
    res.json({ ok: true });
});
// ---------- 22.047 (Salem): the seller's SellerAccount and Withdraw ----------
// No approval step: the money is the seller's once user id 1 approved the shipping photos. A withdrawal ($100.00 or more, once a week) is
// held at once and sent by Stripe Connect. Until Stripe Connect is set up (WITHDRAW_READY in withdrawals.ts) every withdrawal is refused.
const withdrawsPerDay = makeRateLimiter(30, 24 * 3600000); // tries, typos included
const refused = (result, res) => res.status(result.status || 409).json({ error: result.error || 'Nothing changed.' });
/** What the seller has: Bought&NotYetShipped, waiting for approval, Approved to cash out, on its way, paid out, and their withdrawals. */
storeRouter.get('/api/store/seller-account', requireAuth, async (req, res) => {
    try {
        res.set('Cache-Control', 'no-store').json(await sellerAccount(me(req)));
    }
    catch (error) {
        console.error('[STORE] seller account failed:', error);
        res.status(500).json({ error: 'Could not read your SellerAccount.' });
    }
});
/** The seller withdraws: an amount up to "Approved to cash out" and a way (bank account or debit card, through Stripe Connect). */
storeRouter.post('/api/store/seller-account/withdraw', requireAuth, async (req, res) => {
    if (!withdrawsPerDay(`withdraw:${me(req)}`))
        return res.status(429).json({ error: 'Too many withdrawals today. Please try again tomorrow.' });
    try {
        const result = await requestWithdrawal(me(req), req.body || {});
        if (!result.ok)
            return refused(result, res);
        res.status(result.again ? 200 : 201).json({ ok: true, id: result.id, state: result.state, account: await sellerAccount(me(req)) });
    }
    catch (error) {
        console.error('[STORE] withdraw failed:', error);
        res.status(500).json({ error: 'Could not start the withdrawal.' });
    }
});
storeRouter.post('/api/store/seller-account/withdrawals/:id/cancel', requireAuth, async (req, res) => {
    const result = await cancelWithdrawal(me(req), Number(req.params.id));
    if (!result.ok)
        return refused(result, res);
    res.json({ ok: true, account: await sellerAccount(me(req)) });
});
// ---------- 22.047 (Salem): unionDollars (1 unionDollar = $1) and paying off what a refunded sale left a seller owing ----------
const unionDollarUses = makeRateLimiter(60, 3600000);
/** The member's unionDollars and their log (where each one came from and went). */
/** 22.048: user id 1 reads the copies of store umiMails (receipts, sale / shipped / approved notices) as each person got them. */
storeRouter.get('/api/store/admin/mail-records', requireAuth, userOne, async (req, res) => {
    res.set('Cache-Control', 'no-store').json({ records: await storeMailRecords({ user: req.query.user, order: req.query.order, sale: req.query.sale, limit: req.query.limit }) });
});
storeRouter.get('/api/uniondollars', requireAuth, async (req, res) => {
    res.set('Cache-Control', 'no-store').json({ ...(await unionDollarsOf(me(req))), log: await unionDollarLog(me(req), 100), owing: await debtSummary(me(req)) });
});
/** Spend unionDollars on a PixelTickets pack (its WooCommerce price). */
storeRouter.post('/api/uniondollars/pixeltickets', requireAuth, async (req, res) => {
    if (!unionDollarUses(`ud:${me(req)}`))
        return res.status(429).json({ error: 'Too many tries. Please wait a little.' });
    const result = await spendOnPixelTickets(me(req), req.body || {});
    if (!result.ok)
        return res.status(result.status || 409).json({ error: result.error });
    res.status(result.again ? 200 : 201).json({ ok: true, tickets: result.tickets, cents: result.cents, union_dollars: await unionDollarsOf(me(req)) });
});
/** umiRO round 153: unionDollars to Union Tokens (1 unionDollar = 1 token since 2026-12-31; was 10), asked by the umiRO portal with the member's own cookie after the member confirmed
 *  the amount with Salem in the game. The tokens themselves are handed over in the game by the portal's answer. */
storeRouter.post('/api/uniondollars/umiro-tokens', requireAuth, async (req, res) => {
    if (!unionDollarUses(`ud-umiro:${me(req)}`))
        return res.status(429).json({ error: 'Too many tries. Please wait a little.' });
    const result = await spendOnUnionTokens(me(req), req.body || {});
    if (!result.ok)
        return res.status(result.status || 409).json({ error: result.error });
    res.status(result.again ? 200 : 201).json({ ok: true, again: !!result.again, tokens: result.tokens, cents: result.cents, union_dollars: await unionDollarsOf(me(req)) });
});
/** Pay off what is owed: with unionDollars (done at once) or with PixelTickets (answers the 1-ticket pack and how many to check out). */
storeRouter.post('/api/store/seller-account/pay-debt', requireAuth, async (req, res) => {
    if (!unionDollarUses(`debt:${me(req)}`))
        return res.status(429).json({ error: 'Too many tries. Please wait a little.' });
    const result = await payDebt(me(req), req.body || {});
    if (!result.ok)
        return res.status(result.status || 409).json({ error: result.error });
    res.status(result.again ? 200 : 201).json({ ok: true, payoff_id: result.payoffId, wc_id: result.wcId, quantity: result.quantity, account: await sellerAccount(me(req)) });
});
/** User id 1 / top admins: one member's unionDollar log (the paper copy). */
storeRouter.get('/api/store/admin/uniondollars/:userId', requireAuth, topAdmin, async (req, res) => {
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId <= 0)
        return res.status(400).json({ error: 'Which member?' });
    res.set('Cache-Control', 'no-store').json({ ...(await unionDollarsOf(userId)), owed_cents: (await debtSummary(userId)).owed_cents, log: await unionDollarLog(userId, 500) });
});
/** Admin Hub → Store → Withdrawals: top admins read the list. */
storeRouter.get('/api/store/admin/withdrawals', requireAuth, topAdmin, async (req, res) => {
    res.set('Cache-Control', 'no-store').json({ withdrawals: await listWithdrawals(String(req.query.state || '')) });
});
// 22.047 (Salem E: "no send by hand"): ~~POST /api/store/admin/withdrawals/:id/sent~~ and ~~…/:id/return~~ are switched off. Stripe Connect will
// finish a withdrawal (completeWithdrawal) or give it back (returnWithdrawal) from its own webhook; nobody records a hand send.
// storeRouter.post('/api/store/admin/withdrawals/:id/sent', requireAuth, userOne, async (req: Request, res: Response) => {
//   const result: Done = await completeWithdrawal(Number(req.params.id), req.body?.reference, ADMIN_ID);
//   if (!result.ok) return refused(result, res);
//   res.json({ ok: true });
// });
// storeRouter.post('/api/store/admin/withdrawals/:id/return', requireAuth, userOne, async (req: Request, res: Response) => {
//   const result: Done = await returnWithdrawal(Number(req.params.id), req.body?.reason, ADMIN_ID);
//   if (!result.ok) return refused(result, res);
//   res.json({ ok: true });
// });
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
//# sourceMappingURL=routes.js.map