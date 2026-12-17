// README 22.031 (Salem 2026-12-17): Admin Hub → Store → "Fix WooCommerce pictures", for the logged-in user id 1.
//
// Goes through EVERY uHub product that is linked to a WooCommerce product (one SKU = one product) and asks WordPress
// (inc/uminion-store-bridge.php, route picture-sync) about its main picture:
//   ok                → left alone (a working WooCommerce picture is never replaced: WooCommerce is the truth)
//   missing           → the uHub picture is copied in ('set')
//   broken            → the picture's file is gone (shows as a broken picture): the uHub picture replaces it ('repaired');
//                       if the uHub picture can't be copied either, the broken one is taken off ('broken-cleared') so the shop shows
//                       WooCommerce's stand-in picture until a later run can copy one
//   removed-by-admin  → removed on purpose in the WooCommerce editor: left alone
// Gallery pictures whose file is gone are taken out of the gallery. WooCommerce's own stand-in picture (shown on products with no
// picture) is checked first and put back if its file is gone (route picture-placeholder).
// "Check only" asks the same questions and changes nothing. Every run is logged first in StoreActionLog. Money never moves here.
//
// 22.035 (Salem 2026-12-17, the same button): "can we make sure the woocommerce button fixes it like the last one? Id like it to be same
// button" and "I dont want twice; i want original but with picture fixed and duplicates not in there". So a run now also:
//   - looks at every WooCommerce product that is NOT linked to a uHub product and finds its uHub product by a careful name match
//     (picture-match.ts: "Samira's Wares:" in front, &amp;, dashes, quotes, 10.50 = 10.5, the word Poster, words in another order).
//     A clear match gets the uHub picture when its own is missing or broken; an unclear match or no match is never touched and is
//     listed with the reason (and the closest uHub name).
//   - twins: when the matched uHub product is linked to a 2026_ copy that "Send the rest" made, the ORIGINAL is kept: the uHub product is
//     linked to the original (its SKU, or the copy's 2026_ SKU when it had none), and the copy goes to WooCommerce's Trash (restorable,
//     never deleted for good; route duplicate-merge). A copy with orders or reviews, or one made in WooCommerce, is never touched.
//   - joins: when the matched uHub product has no WooCommerce product at all, the two are linked (so Send the rest never makes a twin).
//   - a picture whose file is fine but whose smaller shop copies are gone gets those copies made again ('sizes-remade').
// Check only lists all of this and changes nothing. Every merge and join is logged in StoreActionLog before it is done.
import { db } from '../db.js';
import { wpStore, WordPressError } from './wp-bridge.js';
import { logAction, setActionState } from './store-log.js';
import { saveWooItem, linkBySku, normalizeSku, SKU_PATTERN, skuTakenBy } from './catalog.js';
import { sendRestRunning, makeNewSku, NEW_SKU_PREFIX } from './woo-editor.js';
import { makeMatcher } from './picture-match.js';
const emptyJob = () => ({
    running: false, mode: null, startedAt: null, finishedAt: null, step: '', total: 0, done: 0, counts: {}, galleryCleared: 0, placeholder: '', items: [],
});
let job = emptyJob();
export const pictureSyncRunning = () => job.running;
const MAX_ITEMS = 1500;
/** The reasons WordPress gives, in plain words. */
export const PICTURE_REASON = {
    'outside': 'the uHub picture lives on another website, so WordPress does not copy it',
    'not-found': 'the uHub picture file was not found',
    'not-a-picture': 'the uHub file is not a JPG, PNG, GIF or WebP picture',
    'download-failed': 'WordPress could not fetch the picture from the uHub',
    'save-failed': 'WordPress could not save the picture',
    'too-big': 'the picture is bigger than 20 MB and has no small copy',
    'no-uhub-picture': 'the uHub product has no picture',
    // 22.035: twins (duplicate-merge) and joins
    'original-gone': 'the original WooCommerce product is gone or in the trash',
    'copy-gone': 'the copy is already gone or in the trash',
    'copy-not-simple': 'the copy has sizes or colours (variations), so it is left alone',
    'copy-not-2026': 'the copy\'s SKU does not start with 2026_, so it was not made by Send the rest',
    'copy-made-in-woocommerce': 'the copy was made in WooCommerce (not by the uHub), so it is left alone',
    'copy-other-uhub': 'the copy belongs to another uHub product',
    'original-made-by-uhub': 'the "original" was made by the uHub too, so it is left alone',
    'original-other-uhub': 'the original belongs to another uHub product',
    'copy-has-orders': 'the copy has orders, so it stays (nothing is moved)',
    'copy-has-reviews': 'the copy has reviews, so it stays (nothing is moved)',
    'sku-failed': 'WooCommerce refused the SKU, so the copy was put back as it was',
    'sku-taken': 'another uHub product already uses that SKU',
    'sizes-failed': 'WordPress could not make the small copies of the picture again',
};
export const pictureReason = (result, detail = '') => `${PICTURE_REASON[result] || result}${detail ? ` (${detail})` : ''}`;
/** Every linked uHub ↔ WooCommerce pair (not variations, not gone from WooCommerce, not in WooCommerce's trash). */
export async function linkedPairs() {
    const rows = await db.selectFrom('MainHubUpgradeV001ForProducts')
        .innerJoin('WooProducts', 'WooProducts.wc_id', 'MainHubUpgradeV001ForProducts.wc_product_id')
        .select(['MainHubUpgradeV001ForProducts.id as productId', 'MainHubUpgradeV001ForProducts.name as name',
        'MainHubUpgradeV001ForProducts.image_url as picture', 'WooProducts.wc_id as wcId', 'WooProducts.type as type',
        'WooProducts.status as status', 'WooProducts.image_url as wooPicture'])
        .where('WooProducts.missing_since', 'is', null)
        .orderBy('MainHubUpgradeV001ForProducts.id')
        .execute();
    return rows.filter(r => r.type !== 'variation' && r.status !== 'trash');
}
const matchText = (m) => m.kind === 'none'
    ? (m.closest ? `no uHub product with this name (closest: "${m.closest.name}", #${m.closest.id}, not used)` : 'no uHub product with this name')
    : m.kind === 'unclear'
        ? `unclear: ${m.candidates.length} uHub products fit (${m.candidates.slice(0, 4).map(c => `#${c.id} ${c.name}`).join('; ')}) with different pictures`
        : `uHub ${m.candidates.map(c => `#${c.id}`).join(', ')} "${m.candidates[0].name}" (${m.how})`;
/**
 * 22.035: what the run would do with the WooCommerce products that have no uHub link (from what is saved now, no WordPress call).
 * Read again after the twins and joins of a fix, so every list is right for that moment.
 */
export async function unlinkedPlan() {
    const products = await db.selectFrom('MainHubUpgradeV001ForProducts')
        .select(['id', 'name', 'image_url', 'sku_id', 'wc_product_id', 'is_in_trash']).execute();
    const woo = await db.selectFrom('WooProducts')
        .select(['wc_id', 'type', 'sku', 'sku_lower', 'name', 'status', 'image_url', 'missing_since', 'pixeltickets']).execute();
    const ordered = await db.selectFrom('StoreOrderLines').select(['wc_product_id', 'wc_variation_id']).execute();
    const hasOrders = new Set();
    for (const o of ordered) {
        if (o.wc_product_id)
            hasOrders.add(Number(o.wc_product_id));
        if (o.wc_variation_id)
            hasOrders.add(Number(o.wc_variation_id));
    }
    const wooById = new Map(woo.map(w => [w.wc_id, w]));
    const linkedWc = new Set(products.map(p => p.wc_product_id).filter(Boolean));
    const live = products.filter(p => !Number(p.is_in_trash));
    const byId = new Map(live.map(p => [p.id, p]));
    const match = makeMatcher(live.map(p => ({ id: p.id, name: String(p.name || ''), picture: String(p.image_url || '').trim() })));
    const unlinked = woo.filter(w => !w.missing_since && w.type !== 'variation' && w.status !== 'trash' && !linkedWc.has(w.wc_id) && !Number(w.pixeltickets));
    const taken = new Set();
    for (const p of products) {
        const k = normalizeSku(p.sku_id).toLowerCase();
        if (k)
            taken.add(k);
    }
    for (const w of woo)
        if (w.sku_lower)
            taken.add(String(w.sku_lower));
    const plans = unlinked.map(w => {
        const m = match(String(w.name || ''));
        const one = m.kind === 'clear' && m.candidates.length === 1 ? m.candidates[0] : null;
        return {
            wcId: w.wc_id, name: String(w.name || ''), sku: normalizeSku(w.sku), wooPicture: String(w.image_url || ''), match: m,
            productId: one?.id ?? null, productName: m.kind === 'none' ? '' : m.candidates[0].name,
            picture: m.kind === 'clear' ? m.candidates[0].picture : '', action: m.kind === 'clear' ? 'picture' : 'none',
            copyWcId: null, copySku: '', why: '', newSku: '',
        };
    });
    // How many unlinked WooCommerce products found each uHub product: a twin or a join needs exactly one.
    const finders = new Map();
    for (const pl of plans)
        if (pl.productId)
            finders.set(pl.productId, (finders.get(pl.productId) || 0) + 1);
    for (const pl of plans) {
        if (!pl.productId)
            continue;
        const p = byId.get(pl.productId);
        const lone = finders.get(pl.productId) === 1;
        const c = p.wc_product_id ? wooById.get(p.wc_product_id) : undefined;
        const cLive = c && !c.missing_since && c.status !== 'trash';
        if (!cLive) {
            // The uHub product has no WooCommerce product of its own yet: link the two (else Send the rest would make a twin).
            if (!lone) {
                pl.why = 'more than one WooCommerce product has this name, so they are not linked (picture only)';
                continue;
            }
            const pSku = normalizeSku(p.sku_id);
            pl.action = 'join';
            pl.newSku = pl.sku || (pSku && SKU_PATTERN.test(pSku) && !woo.some(w => w.sku_lower === pSku.toLowerCase()) ? pSku : makeNewSku(p.name, p.id, taken));
            continue;
        }
        pl.copyWcId = c.wc_id;
        pl.copySku = normalizeSku(c.sku);
        if (!lone) {
            pl.action = 'possible-twin';
            pl.why = 'more than one WooCommerce product has this name, so the copy is left alone';
            continue;
        }
        if (!pl.copySku.toLowerCase().startsWith(NEW_SKU_PREFIX.toLowerCase())) {
            pl.action = 'possible-twin';
            pl.why = `the uHub product is linked to WooCommerce ${c.wc_id} (SKU ${pl.copySku || 'none'}), not a 2026_ copy, so both stay`;
            continue;
        }
        if (c.type !== 'simple') {
            pl.action = 'twin-kept';
            pl.why = PICTURE_REASON['copy-not-simple'];
            continue;
        }
        if (hasOrders.has(c.wc_id)) {
            pl.action = 'twin-kept';
            pl.why = PICTURE_REASON['copy-has-orders'];
            continue;
        }
        pl.action = 'twin';
    }
    return plans;
}
/** What the box shows before a run (from what is saved now, no WordPress call), and how the last run went. */
export async function pictureSyncPreview() {
    const pairs = await linkedPairs();
    const unlinked = await unlinkedPlan();
    return {
        job,
        preview: {
            linked: pairs.length,
            withUhubPicture: pairs.filter(p => String(p.picture || '').trim()).length,
            wooShowsNoPicture: pairs.filter(p => !String(p.wooPicture || '').trim()).length,
            // 22.035
            unlinked: unlinked.length,
            unlinkedNoPicture: unlinked.filter(u => !u.wooPicture.trim()).length,
            unlinkedClear: unlinked.filter(u => u.match.kind === 'clear').length,
            twins: unlinked.filter(u => u.action === 'twin').length,
            joins: unlinked.filter(u => u.action === 'join').length,
        },
    };
}
function count(key) { job.counts[key] = (job.counts[key] || 0) + 1; }
const FINE = ['set', 'repaired', 'has-picture', 'removed-by-admin', 'sizes-remade', 'sizes-missing', 'same'];
const push = (item) => { if (job.items.length < MAX_ITEMS)
    job.items.push(item); };
const errorText = (error) => (error instanceof WordPressError ? error.message : String(error?.message || error));
/** One picture question (or fix) to WordPress, counted and listed. */
async function pictureStep(mode, item, wcId, picture, leaveMain = false) {
    try {
        const answer = await wpStore('picture-sync', { wc_id: wcId, image_url: picture, mode, leave_main: leaveMain ? 1 : 0 }, 90000);
        if (answer.item)
            await saveWooItem(answer.item);
        item.state = answer.state;
        job.galleryCleared += Number(answer.gallery_cleared || 0);
        const needsPicture = answer.state === 'missing' || answer.state === 'broken';
        if (mode === 'check' || (leaveMain && needsPicture)) {
            item.result = answer.state === 'ok' ? 'has-picture' : answer.state;
            if (needsPicture && leaveMain) {
                if (!item.why)
                    item.why = 'no clear uHub match, so nothing is copied';
                count('notCopied');
            }
            else if (needsPicture && answer.can !== 'yes') {
                item.why = picture ? pictureReason(String(answer.can || ''), answer.detail) : PICTURE_REASON['no-uhub-picture'];
                count('cannot');
            }
            else if (needsPicture || answer.state === 'sizes-missing')
                count('canFix');
            if (answer.broken_gallery)
                count('brokenGallery');
            if (mode === 'fix' && answer.result === 'sizes-remade')
                item.result = 'sizes-remade';
        }
        else {
            item.result = answer.result;
            if (!FINE.includes(answer.result)) {
                const why = answer.result === 'broken-cleared' ? String(answer.detail_result || '') : answer.result;
                item.why = picture ? pictureReason(why || 'not-found', answer.detail) : PICTURE_REASON['no-uhub-picture'];
                if (answer.result === 'broken-cleared')
                    item.why = `the broken picture was taken off; ${item.why}`;
                count('cannot');
            }
        }
        count(answer.state);
        if (mode === 'fix')
            count(`result:${answer.result}`);
    }
    catch (error) {
        item.state = 'error';
        item.result = 'error';
        item.why = errorText(error);
        count('error');
    }
}
/** 22.035: keep the original, link it to the uHub product, move the 2026_ copy to WooCommerce's Trash (fix), or only ask (check). */
async function twinStep(mode, pl, startedAt, byUserId) {
    const item = {
        kind: 'twin', productId: pl.productId, wcId: pl.wcId, copyWcId: pl.copyWcId, name: pl.name.slice(0, 120), state: 'twin', result: '', why: '',
        match: matchText(pl.match),
    };
    try {
        const sku = pl.sku || pl.copySku;
        if (pl.sku && await skuTakenBy(pl.sku, pl.productId))
            throw Object.assign(new Error('sku-taken'), { code: 'sku-taken' });
        const body = { original_id: pl.wcId, copy_id: pl.copyWcId, uhub_product_id: pl.productId, sku, mode };
        const key = `duplicate-merge:${pl.wcId}:${pl.copyWcId}:${startedAt}`;
        if (mode === 'fix')
            await logAction(key, 'duplicate-merge', String(pl.productId), 'log', { by: byUserId, ...body, original_sku: pl.sku, copy_sku: pl.copySku });
        const answer = await wpStore('duplicate-merge', body, 90000);
        if (mode === 'check') {
            item.result = answer.can === 'yes' ? 'can-merge' : 'twin-kept';
            if (answer.can !== 'yes')
                item.why = pictureReason(answer.can, answer.detail);
            count(answer.can === 'yes' ? 'twin:can' : 'twin:kept');
        }
        else if (answer.result === 'merged') {
            if (answer.original)
                await saveWooItem(answer.original);
            if (answer.copy)
                await saveWooItem(answer.copy);
            const status = answer.original?.status === 'publish' ? 'linked' : 'draft';
            await db.updateTable('MainHubUpgradeV001ForProducts')
                .set({ sku_id: answer.sku || sku, wc_product_id: pl.wcId, woo_status: status, woo_synced_at: new Date().toISOString() })
                .where('id', '=', pl.productId).execute();
            await setActionState(key, 'confirmed', null, { sku: answer.sku || sku });
            item.result = 'merged';
            count('twin:merged');
        }
        else {
            item.result = 'twin-kept';
            item.why = pictureReason(answer.can || answer.result, answer.detail);
            await setActionState(key, 'failed', answer.result);
            count('twin:kept');
        }
    }
    catch (error) {
        item.result = 'twin-kept';
        item.why = error.code === 'sku-taken' ? PICTURE_REASON['sku-taken'] : errorText(error);
        count('twin:kept');
    }
    push(item);
}
/** 22.035: a uHub product with no WooCommerce product of its own, and the one unlinked WooCommerce product with its name: link them. */
async function joinStep(mode, pl, startedAt, byUserId) {
    const item = {
        kind: 'join', productId: pl.productId, wcId: pl.wcId, name: pl.name.slice(0, 120), state: 'join', result: mode === 'check' ? 'can-join' : '',
        why: `SKU ${pl.newSku}${pl.sku ? ' (the WooCommerce SKU)' : ' (given to the WooCommerce product)'}`, match: matchText(pl.match),
    };
    if (mode === 'check') {
        count('join:can');
        push(item);
        return;
    }
    const key = `picture-join:${pl.wcId}:${pl.productId}:${startedAt}`;
    try {
        if (!SKU_PATTERN.test(pl.newSku) || await skuTakenBy(pl.newSku, pl.productId))
            throw new Error(PICTURE_REASON['sku-taken']);
        const before = await db.selectFrom('MainHubUpgradeV001ForProducts').select(['sku_id']).where('id', '=', pl.productId).executeTakeFirst();
        await logAction(key, 'picture-join', String(pl.productId), 'log', { by: byUserId, wc_id: pl.wcId, sku: pl.newSku, uhub_sku_before: before?.sku_id ?? null });
        if (!pl.sku) {
            const answer = await wpStore('product-set-sku', { wc_id: pl.wcId, sku: pl.newSku, uhub_product_id: pl.productId });
            if (answer.item)
                await saveWooItem(answer.item);
        }
        await db.updateTable('MainHubUpgradeV001ForProducts').set({ sku_id: pl.newSku }).where('id', '=', pl.productId).execute();
        await setActionState(key, 'confirmed');
        item.result = 'joined';
        count('join:done');
    }
    catch (error) {
        item.result = 'join-failed';
        item.why = errorText(error);
        await setActionState(key, 'failed', item.why).catch(() => undefined);
        count('join:failed');
    }
    push(item);
}
/** Starts "Fix WooCommerce pictures" (mode fix) or "Check only" (mode check) in the background. Returns a reason when it can't start. */
export function startPictureSync(byUserId, mode) {
    if (job.running)
        return 'Fix WooCommerce pictures is already running.';
    if (sendRestRunning())
        return 'Send the rest is running. Try again when it is done.';
    job = { ...emptyJob(), running: true, mode, startedAt: new Date().toISOString(), step: 'Checking WooCommerce\'s stand-in picture' };
    const startedAt = job.startedAt;
    const key = `picture-sync:${mode}:${startedAt}`;
    void (async () => {
        await logAction(key, 'picture-sync', null, 'log', { by: byUserId, mode });
        try {
            await setActionState(key, 'doing');
            try {
                const placeholder = await wpStore('picture-placeholder', { mode }, 60000);
                job.placeholder = placeholder.state;
            }
            catch (error) {
                job.placeholder = `could not check (${error.message.slice(0, 120)})`;
            }
            // 1. Twins and joins first (a fix links the originals, so their pictures are fixed with the linked ones below).
            const first = await unlinkedPlan();
            const twins = first.filter(p => p.action === 'twin');
            const joins = first.filter(p => p.action === 'join');
            const plannedCopies = new Set(twins.map(t => t.copyWcId));
            let pairs = await linkedPairs();
            job.total = twins.length + joins.length + pairs.length + first.length;
            job.step = mode === 'fix' ? 'Keeping the originals and moving the 2026_ copies to the Trash' : 'Checking the twins (nothing is changed)';
            for (const t of twins) {
                await twinStep(mode, t, startedAt, byUserId);
                job.done += 1;
            }
            job.step = mode === 'fix' ? 'Linking uHub products to their WooCommerce product' : 'Checking the links (nothing is changed)';
            for (const j of joins) {
                await joinStep(mode, j, startedAt, byUserId);
                job.done += 1;
            }
            if (mode === 'fix' && (twins.length || joins.length))
                await linkBySku();
            for (const t of first.filter(p => p.action === 'twin-kept' || p.action === 'possible-twin')) {
                count(t.action === 'twin-kept' ? 'twin:kept' : 'twin:possible');
                push({ kind: 'twin', productId: t.productId, wcId: t.wcId, copyWcId: t.copyWcId, name: t.name.slice(0, 120), state: 'twin', result: t.action, why: t.why, match: matchText(t.match) });
            }
            // 2. Every linked pair, as in 22.031 (a 2026_ copy that a check found is shown above instead).
            pairs = await linkedPairs();
            const unlinked = mode === 'fix' ? await unlinkedPlan() : first;
            job.total = job.done + pairs.length + unlinked.length;
            job.step = mode === 'fix' ? 'Fixing pictures' : 'Checking pictures (nothing is changed)';
            for (const pair of pairs) {
                if (mode === 'check' && plannedCopies.has(pair.wcId)) {
                    job.done += 1;
                    continue;
                }
                const picture = String(pair.picture || '').trim();
                const item = { kind: 'linked', productId: pair.productId, wcId: pair.wcId, name: String(pair.name || '').slice(0, 120), state: '', result: '', why: '' };
                await pictureStep(mode, item, pair.wcId, picture);
                push(item);
                job.done += 1;
            }
            // 3. 22.035: WooCommerce products with no uHub link: a clear name match gives its picture; anything else is only listed.
            job.step = mode === 'fix' ? 'Fixing pictures of WooCommerce products with no uHub link' : 'Checking WooCommerce products with no uHub link';
            for (const pl of unlinked) {
                const clear = pl.match.kind === 'clear';
                const item = { kind: 'unlinked', productId: pl.match.kind === 'clear' ? pl.match.candidates[0].id : 0, wcId: pl.wcId, name: pl.name.slice(0, 120), state: '', result: '', why: '', match: matchText(pl.match) };
                count('unlinked');
                count(`unlinked:${pl.match.kind}`);
                if (clear && !pl.picture) {
                    count('unlinked:noUhubPicture');
                    item.why = PICTURE_REASON['no-uhub-picture'];
                }
                if (!clear)
                    item.why = pl.match.kind === 'unclear' ? 'unclear match, so nothing is copied' : 'no uHub product with this name, so nothing is copied';
                // No clear match, or a match with no picture: only what needs no uHub picture is fixed (a broken picture is never taken off here).
                await pictureStep(mode, item, pl.wcId, clear ? pl.picture : '', !clear || !pl.picture);
                push(item);
                job.done += 1;
            }
            job.step = 'Done';
            await setActionState(key, 'confirmed', null, { counts: job.counts, galleryCleared: job.galleryCleared, placeholder: job.placeholder });
        }
        catch (error) {
            const message = errorText(error);
            job.step = `Stopped: ${message}`.slice(0, 300);
            await setActionState(key, 'failed', message).catch(() => undefined);
        }
        finally {
            job.running = false;
            job.finishedAt = new Date().toISOString();
        }
    })();
    return null;
}
//# sourceMappingURL=picture-sync.js.map