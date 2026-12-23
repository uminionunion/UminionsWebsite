// README 22.021–22.023 (v3.6.01 miniPatch, Salem 2026-12-16): Admin Hub → Store, for the logged-in user id 1.
//
//   "Send the rest to WooCommerce" (sendRest): every uHub product (not in the trash) that is not in WooCommerce yet goes there.
//     - No SKU → it gets a new one that starts with 2026_ (2026_ + the product name in CamelCase, made unique), so every SKU that
//       starts with 2026 is one Salem rechecks (price, picture, name, URL slug).
//     - If ONE WooCommerce product (not linked to any uHub product) has exactly the same name as ONE uHub product without a SKU, the two
//       are joined instead of making a twin: the uHub product takes the WooCommerce SKU, or both get the new 2026_ SKU.
//     - Products that have a SKU WooCommerce does not know yet are sent too (they keep their SKU).
//     - Then missing pictures: a WooCommerce product with no picture whose uHub product has one gets that picture (fillMissingPictures).
//   The WooCommerce item editor (wooItems / wooItemDetail / editWooItem): name, pictures, SKU, URL slug, descriptions, prices and
//   shipping (weight, size, shipping class) of a WooCommerce product, changed in WooCommerce itself, and copied onto its uHub product.
//
// Everything is logged first in StoreActionLog (one row per run or edit). Money never moves here.
import { sql } from 'kysely';
import { db } from '../db.js';
import { wpStore, WordPressError } from './wp-bridge.js';
import { logAction, setActionState } from './store-log.js';
import { SKU_PATTERN, SKU_RULE, normalizeSku, skuTakenBy, syncCatalog, linkBySku, pushProduct, saveWooItem, goesThroughUnion } from './catalog.js';
import { pictureSyncRunning, pictureReason } from './picture-sync.js';
export const NEW_SKU_PREFIX = '2026_';
/** "SisterUnion#06 Tee - Black" → "SisterUnion06TeeBlack" (letters and numbers only, each word starts with a capital). */
export function camelName(name) {
    const plain = String(name || '').normalize('NFKD').replace(/[̀-ͯ]/g, '');
    return plain.split(/[^A-Za-z0-9]+/).filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join('');
}
/** A new 2026_ SKU for this name that is not in `taken` (lower case). Adds it to `taken`. */
export function makeNewSku(name, productId, taken) {
    const body = camelName(name).slice(0, 52) || `Product${productId}`;
    let sku = `${NEW_SKU_PREFIX}${body}`;
    for (let n = 2; taken.has(sku.toLowerCase()); n += 1)
        sku = `${NEW_SKU_PREFIX}${body}_${n}`;
    taken.add(sku.toLowerCase());
    return sku;
}
/** For matching names: lower case, one kind of dash, no punctuation, single spaces. */
export function nameKey(name) {
    return String(name || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
        .replace(/[‐-―−]/g, '-').replace(/&amp;/g, '&').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}
const stripTags = (text) => String(text || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
/** Works out what "Send the rest" would do, from what is saved now (no WordPress call). */
async function makePlan() {
    const products = await db.selectFrom('MainHubUpgradeV001ForProducts')
        .select(['id', 'name', 'sku_id', 'is_in_trash', 'wc_product_id', 'store_type', 'payment_method']).execute();
    const woo = await db.selectFrom('WooProducts').select(['wc_id', 'sku', 'sku_lower', 'name', 'type', 'status', 'missing_since']).execute();
    const taken = new Set();
    for (const p of products) {
        const s = normalizeSku(p.sku_id).toLowerCase();
        if (s)
            taken.add(s);
    }
    for (const w of woo)
        if (w.sku_lower)
            taken.add(String(w.sku_lower));
    const linkedWc = new Set(products.map(p => p.wc_product_id).filter(Boolean));
    // 22.061 (Salem, miniPatch): only Through-the-Union items (and the Union's own stores) are sent; cash / website / Venmo items stay in the uHub.
    const live = products.filter(p => !Number(p.is_in_trash) && goesThroughUnion(p));
    const noSku = live.filter(p => !normalizeSku(p.sku_id));
    const sendWithSku = live.filter(p => normalizeSku(p.sku_id) && !p.wc_product_id)
        .map(p => ({ productId: p.id, name: p.name, sku: normalizeSku(p.sku_id) }));
    // Exact-name pairs: one uHub product without a SKU and one unlinked WooCommerce product (not a variation, not trashed or gone).
    const wooFree = woo.filter(w => !w.missing_since && w.type !== 'variation' && w.status !== 'trash' && !linkedWc.has(w.wc_id));
    const wooByName = new Map();
    for (const w of wooFree) {
        const k = nameKey(w.name);
        if (k)
            wooByName.set(k, [...(wooByName.get(k) || []), w]);
    }
    const uhubByName = new Map();
    for (const p of noSku) {
        const k = nameKey(p.name);
        if (k)
            uhubByName.set(k, (uhubByName.get(k) || 0) + 1);
    }
    const plan = { joins: [], newSkus: [], sendWithSku };
    for (const p of noSku) {
        const k = nameKey(p.name);
        const twins = k ? wooByName.get(k) || [] : [];
        if (twins.length === 1 && uhubByName.get(k) === 1) {
            const w = twins[0];
            const wooSku = normalizeSku(w.sku);
            plan.joins.push({ productId: p.id, name: p.name, wcId: w.wc_id, sku: wooSku || makeNewSku(p.name, p.id, taken), wooHasSku: !!wooSku });
        }
        else {
            plan.newSkus.push({ productId: p.id, name: p.name, sku: makeNewSku(p.name, p.id, taken) });
        }
    }
    return plan;
}
/** Linked WooCommerce products (not variations) that have no picture, while their uHub product has one. */
async function picturesToFill() {
    const rows = await db.selectFrom('MainHubUpgradeV001ForProducts')
        .innerJoin('WooProducts', 'WooProducts.wc_id', 'MainHubUpgradeV001ForProducts.wc_product_id')
        .select(['MainHubUpgradeV001ForProducts.id as productId', 'MainHubUpgradeV001ForProducts.name as name',
        'MainHubUpgradeV001ForProducts.image_url as picture', 'WooProducts.wc_id as wcId', 'WooProducts.type as type'])
        .where('WooProducts.missing_since', 'is', null)
        .where(eb => eb.or([eb('WooProducts.image_url', 'is', null), eb('WooProducts.image_url', '=', '')]))
        .where('MainHubUpgradeV001ForProducts.image_url', 'is not', null)
        .where('MainHubUpgradeV001ForProducts.image_url', '!=', '')
        .execute();
    return rows.filter(r => r.type !== 'variation');
}
const emptyJob = () => ({
    running: false, startedAt: null, finishedAt: null, step: '', total: 0, done: 0, joined: 0, created: 0, sentWithSku: 0,
    pictures: 0, picturesSkipped: 0, failed: 0, problems: [],
});
let job = emptyJob();
export const sendRestRunning = () => job.running;
const problem = (productId, name, text) => {
    job.failed += 1;
    if (job.problems.length < 60)
        job.problems.push({ productId, name: String(name || '').slice(0, 120), problem: String(text).slice(0, 300) });
};
/** What "Send the rest" would do now, and how the last run went. */
export async function sendRestPreview() {
    const plan = await makePlan();
    const pictures = await picturesToFill();
    return {
        job,
        preview: {
            newSkus: plan.newSkus.length, joins: plan.joins.length, sendWithSku: plan.sendWithSku.length, picturesMissing: pictures.length,
            examples: [
                ...plan.joins.slice(0, 10).map(j => ({ id: j.productId, name: j.name, sku: j.sku, action: j.wooHasSku ? 'join (takes the WooCommerce SKU)' : 'join (both get this SKU)' })),
                ...plan.newSkus.slice(0, 15).map(n => ({ id: n.productId, name: n.name, sku: n.sku, action: 'new in WooCommerce' })),
                ...plan.sendWithSku.slice(0, 10).map(n => ({ id: n.productId, name: n.name, sku: n.sku, action: 'new in WooCommerce (keeps its SKU)' })),
            ],
        },
    };
}
/** Copies uHub pictures onto WooCommerce products that have none. Returns [added, skipped]. */
async function fillMissingPictures(onEach) {
    let added = 0;
    let skipped = 0;
    for (const row of await picturesToFill()) {
        try {
            const answer = await wpStore('product-picture', { wc_id: row.wcId, image_url: row.picture }, 90000);
            if (answer.item)
                await saveWooItem(answer.item);
            if (answer.result === 'set')
                added += 1;
            else {
                skipped += 1;
                if (answer.result !== 'has-picture' && answer.result !== 'removed-by-admin' && job.problems.length < 60)
                    job.problems.push({ productId: row.productId, name: row.name, problem: `Picture not copied: ${pictureWhy(answer.result, answer.detail)}` });
            }
        }
        catch (error) {
            skipped += 1;
            problem(row.productId, row.name, `Picture not copied: ${error.message}`);
        }
        onEach?.();
    }
    return [added, skipped];
}
// 22.031: the same plain words as "Fix WooCommerce pictures" (picture-sync.ts), with WordPress's own detail when it gives one.
const pictureWhy = (result, detail = '') => pictureReason(result, detail);
/** Starts "Send the rest to WooCommerce" in the background. Returns false when a run is already going. */
export function startSendRest(byUserId) {
    if (job.running || pictureSyncRunning())
        return false; // 22.031: never at the same time as "Fix WooCommerce pictures"
    job = { ...emptyJob(), running: true, startedAt: new Date().toISOString(), step: 'Reading WooCommerce' };
    const key = `send-rest:${job.startedAt}`;
    void (async () => {
        await logAction(key, 'send-rest', null, 'log', { by: byUserId });
        try {
            await setActionState(key, 'doing');
            await syncCatalog(); // fresh copy first, so nothing is made twice
            const plan = await makePlan();
            job.total = plan.joins.length + plan.newSkus.length + plan.sendWithSku.length;
            job.step = 'Joining matching names';
            for (const j of plan.joins) {
                try {
                    if (await skuTakenBy(j.sku, j.productId))
                        throw new Error(`the SKU ${j.sku} is already used by another uHub product`);
                    if (!j.wooHasSku) {
                        const answer = await wpStore('product-set-sku', { wc_id: j.wcId, sku: j.sku, uhub_product_id: j.productId });
                        if (answer.item)
                            await saveWooItem(answer.item);
                    }
                    await db.updateTable('MainHubUpgradeV001ForProducts').set({ sku_id: j.sku }).where('id', '=', j.productId).execute();
                    job.joined += 1;
                }
                catch (error) {
                    problem(j.productId, j.name, error.message);
                }
                job.done += 1;
            }
            await linkBySku();
            job.step = 'Making new products in WooCommerce';
            for (const n of plan.newSkus) {
                try {
                    if (!SKU_PATTERN.test(n.sku) || await skuTakenBy(n.sku, n.productId))
                        throw new Error(`could not give it the SKU ${n.sku}`);
                    await db.updateTable('MainHubUpgradeV001ForProducts').set({ sku_id: n.sku }).where('id', '=', n.productId).execute();
                    await pushProduct(n.productId, 'create');
                    const after = await db.selectFrom('MainHubUpgradeV001ForProducts').select(['woo_status', 'woo_error']).where('id', '=', n.productId).executeTakeFirst();
                    if (after?.woo_status === 'error')
                        problem(n.productId, n.name, after.woo_error || 'WooCommerce refused it');
                    else
                        job.created += 1;
                }
                catch (error) {
                    problem(n.productId, n.name, error.message);
                }
                job.done += 1;
            }
            for (const n of plan.sendWithSku) {
                await pushProduct(n.productId, 'create');
                const after = await db.selectFrom('MainHubUpgradeV001ForProducts').select(['woo_status', 'woo_error']).where('id', '=', n.productId).executeTakeFirst();
                if (after?.woo_status === 'error')
                    problem(n.productId, n.name, after.woo_error || 'WooCommerce refused it');
                else
                    job.sentWithSku += 1;
                job.done += 1;
            }
            job.step = 'Reading WooCommerce again';
            await syncCatalog();
            job.step = 'Copying missing pictures';
            const [added, skipped] = await fillMissingPictures();
            job.pictures = added;
            job.picturesSkipped = skipped;
            job.step = 'Done';
            await setActionState(key, 'confirmed', null, { joined: job.joined, created: job.created, sentWithSku: job.sentWithSku, pictures: added, failed: job.failed });
        }
        catch (error) {
            const message = error instanceof WordPressError ? error.message : String(error?.message || error);
            job.step = `Stopped: ${message}`.slice(0, 300);
            await setActionState(key, 'failed', message).catch(() => undefined);
        }
        finally {
            job.running = false;
            job.finishedAt = new Date().toISOString();
        }
    })();
    return true;
}
/** Only the missing pictures (the editor's "Copy missing pictures" button). */
export async function copyMissingPicturesNow() {
    const key = `fill-pictures:${Date.now()}`;
    await logAction(key, 'fill-pictures', null, 'log');
    const before = job.problems.length;
    const [added, skipped] = await fillMissingPictures();
    const problems = job.problems.slice(before);
    job.problems = job.problems.slice(0, before);
    await setActionState(key, 'confirmed', null, { added, skipped });
    return { added, skipped, problems };
}
// ---------------------------------------------------------------- the editor ----------------------------------------------------------------
/** The list on the editor tab: WooCommerce products (not variations, not gone), newest change first. */
export async function wooItems(q, only, page) {
    const perPage = 40;
    let query = db.selectFrom('WooProducts').leftJoin('MainHubUpgradeV001ForProducts', 'MainHubUpgradeV001ForProducts.wc_product_id', 'WooProducts.wc_id')
        .where('WooProducts.missing_since', 'is', null).where('WooProducts.type', '!=', 'variation').where('WooProducts.status', '!=', 'trash');
    const text = String(q || '').trim().slice(0, 80);
    if (text) {
        const like = `%${text.toLowerCase().replace(/[%_]/g, '')}%`;
        query = query.where(eb => eb.or([eb(sql `lower(WooProducts.name)`, 'like', like), eb(sql `lower(coalesce(WooProducts.sku, ''))`, 'like', like)]));
    }
    if (only === '2026')
        query = query.where(sql `lower(coalesce(WooProducts.sku, '')) like ${'2026%'}`);
    if (only === 'nopicture')
        query = query.where(eb => eb.or([eb('WooProducts.image_url', 'is', null), eb('WooProducts.image_url', '=', '')]));
    if (only === 'nosku')
        query = query.where(eb => eb.or([eb('WooProducts.sku', 'is', null), eb('WooProducts.sku', '=', '')]));
    if (only === 'unlinked')
        query = query.where('MainHubUpgradeV001ForProducts.id', 'is', null);
    const count = await query.select(sql `count(distinct WooProducts.wc_id)`.as('n')).executeTakeFirst();
    const rows = await query.select([
        'WooProducts.wc_id', 'WooProducts.sku', 'WooProducts.name', 'WooProducts.status', 'WooProducts.type', 'WooProducts.price',
        'WooProducts.regular_price', 'WooProducts.sale_price', 'WooProducts.image_url', 'WooProducts.permalink',
        'MainHubUpgradeV001ForProducts.id as uhub_id', 'MainHubUpgradeV001ForProducts.image_url as uhub_picture',
    ]).groupBy('WooProducts.wc_id').orderBy('WooProducts.wc_id', 'desc').limit(perPage).offset(Math.max(0, page - 1) * perPage).execute();
    return { total: Number(count?.n || 0), page, perPage, items: rows };
}
async function linkedProduct(wcId) {
    return db.selectFrom('MainHubUpgradeV001ForProducts')
        .select(['id', 'name', 'subtitle', 'description', 'price', 'image_url', 'sku_id', 'store_type', 'store_id'])
        .where('wc_product_id', '=', wcId).orderBy('id').executeTakeFirst();
}
/** One WooCommerce product, read live from WooCommerce, with the uHub product it is linked to. */
export async function wooItemDetail(wcId) {
    const answer = await wpStore('product-get', { wc_id: wcId });
    if (answer.item)
        await saveWooItem(answer.item);
    return { product: answer.product, uhub: (await linkedProduct(wcId)) || null };
}
const decimal = (value) => {
    const text = String(value ?? '').trim();
    if (text === '')
        return '';
    return /^\d{1,9}(\.\d{1,4})?$/.test(text) ? text : null;
};
/** Checks the edit; null = fine, otherwise what is wrong (in plain words). */
export async function editProblem(wcId, edit, linkedId) {
    if (edit.name !== undefined && !String(edit.name).trim())
        return 'The name cannot be empty.';
    if (edit.slug !== undefined && edit.slug !== '' && !/^[a-z0-9][a-z0-9-]{0,199}$/.test(edit.slug)) {
        return 'A URL slug is lower-case letters, numbers and dashes (for example sister-union-06-tee).';
    }
    if (edit.sku !== undefined) {
        const sku = normalizeSku(edit.sku);
        if (!SKU_PATTERN.test(sku))
            return SKU_RULE;
        if (await skuTakenBy(sku, linkedId))
            return `The SKU "${sku}" is already used by another uHub product.`;
        const twin = await db.selectFrom('WooProducts').select('wc_id').where('sku_lower', '=', sku.toLowerCase())
            .where('wc_id', '!=', wcId).where('missing_since', 'is', null).executeTakeFirst();
        if (twin)
            return `The SKU "${sku}" is already used by another WooCommerce product (number ${twin.wc_id}).`;
    }
    for (const field of ['regular_price', 'sale_price', 'weight', 'length', 'width', 'height']) {
        if (edit[field] !== undefined && decimal(edit[field]) === null)
            return `${field.replace('_', ' ')} must be a number like 12.50 (or empty).`;
    }
    if (edit.sale_price && edit.regular_price !== undefined && edit.regular_price !== '' && Number(edit.sale_price) >= Number(edit.regular_price)) {
        return 'The sale price must be lower than the regular price.';
    }
    return null;
}
/** Saves the edit in WooCommerce, then copies name, SKU, price, description and main picture onto the linked uHub product. */
export async function editWooItem(wcId, edit, byUserId) {
    const uhub = await linkedProduct(wcId);
    const trouble = await editProblem(wcId, edit, uhub?.id ?? null);
    if (trouble)
        return { ok: false, status: 400, error: trouble };
    const key = `woo-edit:${wcId}:${Date.now()}`;
    await logAction(key, 'woo-edit', String(wcId), 'log', { by: byUserId, fields: Object.keys(edit) });
    try {
        await setActionState(key, 'doing');
        const answer = await wpStore('product-edit', { wc_id: wcId, ...edit, uhub_product_id: uhub?.id ?? null }, 90000);
        if (answer.item)
            await saveWooItem(answer.item);
        if (uhub && answer.product) {
            const p = answer.product;
            const change = {};
            if (edit.name !== undefined)
                change.name = String(p.name || edit.name).slice(0, 300);
            if (edit.sku !== undefined && p.sku)
                change.sku_id = p.sku;
            if (edit.regular_price !== undefined && p.regular_price !== '' && p.regular_price != null)
                change.price = Number(p.regular_price);
            if (edit.description !== undefined) {
                let text = stripTags(p.description || '');
                const lead = uhub.subtitle ? `${uhub.subtitle}\n\n` : '';
                if (lead && text.startsWith(lead))
                    text = text.slice(lead.length);
                change.description = text || null;
            }
            if (edit.main_image_url && /^\/api\/uploads\//.test(edit.main_image_url) && answer.pictures?.[edit.main_image_url] === 'set')
                change.image_url = edit.main_image_url;
            if (Object.keys(change).length) {
                if (change.sku_id)
                    change.woo_status = 'linked';
                await db.updateTable('MainHubUpgradeV001ForProducts').set(change).where('id', '=', uhub.id).execute();
            }
        }
        await linkBySku();
        await setActionState(key, 'confirmed', null, { pictures: answer.pictures || null });
        return { ok: true, product: answer.product, pictures: answer.pictures || {}, uhub: (await linkedProduct(wcId)) || null };
    }
    catch (error) {
        const message = error instanceof WordPressError ? error.message : String(error?.message || error);
        await setActionState(key, 'failed', message);
        return { ok: false, status: 502, error: `WooCommerce did not save it: ${message}` };
    }
}
//# sourceMappingURL=woo-editor.js.map