// README 21.007 (V3.06, Salem D, L, M): WooCommerce is the source of truth for what can be bought.
//
//   - WooProducts mirrors the WooCommerce catalog (products + variations). It is refreshed every hour, after any product
//     change in WooCommerce (WordPress nudges us), and by Admin Hub → Store → "Sync now".
//   - A uHub product (MainHubUpgradeV001ForProducts) is LINKED to WooCommerce by its SKU (sku_id). One SKU = one product,
//     everywhere: the API refuses a SKU that another uHub product already uses (any letter case).
//   - What a uHub product does in WooCommerce:
//       * its SKU already exists in WooCommerce → it is linked (wc_product_id). WooCommerce keeps its own price, name and stock;
//         the cart uses WooCommerce's price.
//       * its SKU is new → the product is CREATED in WooCommerce (marked _uhub_managed), and later edits in the uHub update it.
//       * trash → WooCommerce draft (not for sale); restore → published again; permanent delete → moved to WooCommerce's trash.
//   - Products whose SKU is not in WooCommerce (or have no SKU) are listed in Admin Hub → Store → "SKU match report",
//     with WooCommerce products that have no uHub match, and name-based guesses.
import { sql } from 'kysely';
import { db } from '../db.js';
import { wpStore, WordPressError } from './wp-bridge.js';
import { logAction, setActionState } from './store-log.js';

// 22.031 (Salem 2026-12-17): commas allowed (Sister Union SKUs look like iArt06,505.02.01A; WooCommerce takes them). Same pattern in
// inc/uminion-store-bridge.php (UMINION_STORE_SKU_PATTERN) and includes/uhub/src/features/store/SkuField.tsx.
export const SKU_PATTERN = /^[A-Za-z0-9][A-Za-z0-9.,_-]{1,63}$/;
export const SKU_RULE = 'A SKU is 2 to 64 letters, numbers, dots, commas, dashes or underscores, starting with a letter or number.';
export const PIXELTICKET_SKU = /^PIXELTICKETS?-(\d{1,6})$/i;
// 22.037 (v3.6.9, Salem): Salem's ticket products in WooCommerce have no SKU and no _uhub_pixeltickets; their NAMES say how many
// tickets they hold, e.g. "Pro- 1 BlackTicket = 1 PixelTicket" … "Pro- 1 DoubleDiamondTicket = 1,000 PixelTickets". So, after the SKU
// and the meta, a name that ENDS in "= N PixelTicket(s)" (one "=" only, N up to 1,000,000, commas only as thousands) counts too.
// Only for a product made in WooCommerce: never one linked to a uHub product or a member seller (a seller could name a cheap item
// "= 1,000 PixelTickets"). Same rule in inc/uminion-store-bridge.php (uminion_store_pixeltickets_from_name).
export const PIXELTICKET_NAME = /^[^=]{1,200}=\s*(\d{1,3}(?:,\d{3}){1,2}|\d{1,7})\s*PixelTickets?\s*$/i;
export const MAX_PIXELTICKETS_PER_ITEM = 1_000_000;
/** How many PixelTickets a product's name promises (0 = none). Callers must first check the product is not a uHub/seller product. */
export function pixelticketsFromName(name: unknown): number {
  const match = PIXELTICKET_NAME.exec(String(name ?? '').replace(/\s+/g, ' ').trim());
  if (!match) return 0;
  const count = Number(match[1].replace(/,/g, ''));
  return Number.isInteger(count) && count > 0 && count <= MAX_PIXELTICKETS_PER_ITEM ? count : 0;
}
export const normalizeSku = (value: unknown) => String(value ?? '').trim();

// 22.082 (Salem 2026-12-30, MiiiiniPatch): "I went ahead and added into woocommerce: 1 -UnionToken / 5 -UnionToken / 10 -UnionToken /
// 25 -UnionToken / 100 -UnionToken". A product made in WooCommerce whose WHOLE name is "N -UnionToken" (or "-UnionTokens"; N from 1 to 10,000,
// commas only as thousands) is a pack of N unionTokens for umiRO. Same rules as the PixelTickets names: never a variation, never a uHub or
// member seller's product. Same rule in inc/uminion-store-bridge.php (uminion_store_uniontokens_from_name). Shown in the UnionArena#25 store.
export const UNIONTOKEN_NAME = /^\s*(\d{1,2},\d{3}|\d{1,5})\s*-\s*UnionTokens?\s*$/i;
export const MAX_UNIONTOKENS_PER_ITEM = 10_000;
export const UNIONTOKEN_STORE = 25; // UnionArena#25
/** How many unionTokens a product's name promises (0 = none). Callers must first check the product is not a uHub/seller product. */
export function unionTokensFromName(name: unknown): number {
  const match = UNIONTOKEN_NAME.exec(String(name ?? '').replace(/\s+/g, ' ').trim());
  if (!match) return 0;
  const count = Number(match[1].replace(/,/g, ''));
  return Number.isInteger(count) && count > 0 && count <= MAX_UNIONTOKENS_PER_ITEM ? count : 0;
}

/**
 * 22.061 (Salem, miniPatch): "Only when someone clicks through the union payment option; does it get added to woocommerce and goes
 * through our whole thing. Thats why we get 3%. The other options of cash website and venmo is not done through us; and therefore does
 * not get the 3% nor is it sold through woocommerce." A member's product goes to WooCommerce (and the Union checkout, escrow, 97/3) only
 * when its payment method is 'through_union'. The Union's own products (main store 0, stores 01–30) are always sold through the Union.
 * Products already in WooCommerce before this stay as they are there (Salem: "keep as is").
 */
export const THROUGH_UNION = 'through_union';
export const goesThroughUnion = (p: { store_type?: string | null; payment_method?: string | null }) =>
  p.store_type !== 'user' || p.payment_method === THROUGH_UNION;

/** The id of another (not this) uHub product already using this SKU (any letter case), or null. */
export async function skuTakenBy(sku: string, exceptProductId: number | null = null): Promise<number | null> {
  if (!sku) return null;
  let query = db.selectFrom('MainHubUpgradeV001ForProducts').select('id').where(sql<boolean>`lower(trim(sku_id)) = lower(${sku})`);
  if (exceptProductId) query = query.where('id', '!=', exceptProductId);
  const row = await query.executeTakeFirst();
  return row?.id ?? null;
}

/** null = fine; otherwise the reason the SKU can't be used. */
export async function skuProblem(sku: string, exceptProductId: number | null = null): Promise<string | null> {
  if (!SKU_PATTERN.test(sku)) return SKU_RULE;
  if (await skuTakenBy(sku, exceptProductId)) return `The SKU "${sku}" is already used by another product. Every product needs its own SKU.`;
  return null;
}

export type WooItem = {
  id: number; parent_id: number; type: string; sku: string; name: string; status: string; price: string; regular_price: string;
  sale_price: string; stock_status: string; stock_quantity: number | null; purchasable: boolean; virtual: boolean; permalink: string;
  image: string | null; categories: string[]; attributes: Record<string, string> | null; uhub_product_id: number | null; pixeltickets: number;
  uniontokens?: number; // 22.082
};

export const pixelticketsOf = (item: Pick<WooItem, 'sku' | 'pixeltickets' | 'name' | 'type' | 'uhub_product_id'>) => {
  if (item.pixeltickets > 0) return item.pixeltickets;
  const match = PIXELTICKET_SKU.exec(item.sku || '');
  if (match) return Number(match[1]);
  // 22.037: by name, only for a product made in WooCommerce itself (not a variation, not linked to a uHub product).
  if (item.uhub_product_id || item.type === 'variation') return 0;
  return pixelticketsFromName(item.name);
};
/** 22.082: unionTokens in one pack, by name only, only for a product made in WooCommerce (not a variation, not linked to a uHub product). */
export const uniontokensOf = (item: Pick<WooItem, 'name' | 'type' | 'uhub_product_id'> & { uniontokens?: number }) => {
  if (item.uhub_product_id || item.type === 'variation') return 0;
  const fromName = unionTokensFromName(item.name);
  return fromName || (Number.isInteger(item.uniontokens) && Number(item.uniontokens) > 0 && Number(item.uniontokens) <= MAX_UNIONTOKENS_PER_ITEM ? Number(item.uniontokens) : 0);
};

/** Saves one WooCommerce product/variation (as WordPress describes it) into WooProducts. Used by the sync and the Admin Hub editor (v3.6.01). */
export async function saveWooItem(item: WooItem, now = new Date().toISOString()) {
  const values = {
    parent_id: item.parent_id || 0, type: item.type || 'simple', sku: item.sku || null, sku_lower: item.sku ? item.sku.trim().toLowerCase() : null,
    name: String(item.name || '').slice(0, 300), status: item.status || 'publish', price: item.price ?? null, regular_price: item.regular_price ?? null,
    sale_price: item.sale_price ?? null, stock_status: item.stock_status ?? null, stock_quantity: item.stock_quantity ?? null,
    purchasable: item.purchasable ? 1 : 0, virtual: item.virtual ? 1 : 0, permalink: item.permalink ?? null, image_url: item.image ?? null,
    categories_json: JSON.stringify(item.categories || []), attributes_json: item.attributes ? JSON.stringify(item.attributes) : null,
    uhub_product_id: item.uhub_product_id || null, pixeltickets: pixelticketsOf(item), synced_at: now, missing_since: null,
    uniontokens: pixelticketsOf(item) > 0 ? 0 : uniontokensOf(item), // 22.082
  };
  await db.insertInto('WooProducts').values({ wc_id: item.id, ...values })
    .onConflict(oc => oc.column('wc_id').doUpdateSet(values)).execute();
}

let syncing: Promise<{ products: number; linked: number }> | null = null;
/** Pulls the whole WooCommerce catalog into WooProducts and links uHub products by SKU. One sync at a time. */
export function syncCatalog(): Promise<{ products: number; linked: number }> {
  if (syncing) return syncing;
  syncing = (async () => {
    const started = new Date().toISOString();
    const key = `catalog-sync:${started}`;
    await logAction(key, 'catalog-sync', null, 'log');
    try {
      await setActionState(key, 'doing');
      let page = 1;
      let total = 0;
      for (;;) {
        const answer = await wpStore<{ items: WooItem[]; more: boolean }>('catalog', { page, per_page: 100 }, 60_000);
        const now = new Date().toISOString();
        for (const item of answer.items || []) {
          await saveWooItem(item, now);
          total += 1;
        }
        if (!answer.more) break;
        page += 1;
        if (page > 500) break;
      }
      // Products that were not in this sync are gone from WooCommerce (deleted for good): keep the row, mark when it went missing.
      await db.updateTable('WooProducts').set({ missing_since: started }).where('synced_at', '<', started).where('missing_since', 'is', null).execute();
      const linked = await linkBySku();
      const resent = await resendFailedPushes(); // 22.039
      await setActionState(key, 'confirmed', null, { products: total, linked, resent });
      return { products: total, linked };
    } catch (error) {
      await setActionState(key, 'failed', String((error as Error)?.message || error));
      throw error;
    } finally {
      syncing = null;
    }
  })();
  return syncing;
}

/** Links every uHub product to the WooCommerce product (or variation) with the same SKU. Returns how many are linked. */
export async function linkBySku(): Promise<number> {
  const products = await db.selectFrom('MainHubUpgradeV001ForProducts').select(['id', 'sku_id', 'is_in_trash', 'wc_product_id', 'woo_status', 'store_type', 'payment_method']).execute();
  const woo = await db.selectFrom('WooProducts').select(['wc_id', 'sku_lower', 'status']).where('missing_since', 'is', null).where('sku_lower', 'is not', null).execute();
  const bySku = new Map(woo.map(w => [w.sku_lower as string, w]));
  const now = new Date().toISOString();
  let linked = 0;
  for (const p of products) {
    const sku = normalizeSku(p.sku_id).toLowerCase();
    const match = sku ? bySku.get(sku) : undefined;
    // 22.061: a member's own-sale item (cash / website / Venmo) that isn't in WooCommerce is "not-union", not "missing" (it isn't meant to be there).
    const status = match ? (match.status === 'publish' ? 'linked' : match.status === 'trash' ? 'deleted' : 'draft') : !goesThroughUnion(p) ? 'not-union' : !sku ? 'no-sku' : 'missing';
    if (match) linked += 1;
    if (p.wc_product_id !== (match?.wc_id ?? null) || p.woo_status !== status) {
      await db.updateTable('MainHubUpgradeV001ForProducts').set({ wc_product_id: match?.wc_id ?? null, woo_status: status, woo_synced_at: now })
        .where('id', '=', p.id).execute();
    }
  }
  return linked;
}

type UhubProduct = {
  id: number; name: string; subtitle: string | null; description: string | null; price: number | null; image_url: string | null;
  store_type: string; store_id: number | null; user_id: number | null; user_store_id: number | null; sku_id: string | null; is_in_trash: any;
  payment_method?: string | null;
};
const categoryFor = (p: UhubProduct) => (p.store_type === 'user' ? 'member-stores' : `union-store-${String(p.store_id ?? 0).padStart(2, '0')}`);

/**
 * Sends one uHub product to WooCommerce (create when its SKU is new, update when WooCommerce already has it AND it was made by
 * the uHub). A WooCommerce product that was made in WooCommerce is only linked, never overwritten (WooCommerce is the truth).
 * Logged first (StoreActionLog). Never throws: a problem is kept on the product (woo_error) and shown in the SKU report.
 */
export async function pushProduct(productId: number, reason: 'create' | 'update' = 'update') {
  const p = await db.selectFrom('MainHubUpgradeV001ForProducts').selectAll().where('id', '=', productId).executeTakeFirst() as UhubProduct | undefined;
  if (!p) return;
  // 22.061 (Salem, miniPatch): cash / own website / Venmo items are the member's own sales, never sent to WooCommerce.
  // One that was already in WooCommerce before stays there as it is (Salem: "keep as is"); it just isn't updated from here.
  if (!goesThroughUnion(p)) {
    if (!(p as any).wc_product_id) await db.updateTable('MainHubUpgradeV001ForProducts').set({ woo_status: 'not-union', woo_error: null }).where('id', '=', productId).execute();
    return;
  }
  const sku = normalizeSku(p.sku_id);
  if (!sku) {
    await db.updateTable('MainHubUpgradeV001ForProducts').set({ woo_status: 'no-sku', woo_error: null }).where('id', '=', productId).execute();
    return;
  }
  const key = `product-push:${productId}:${Date.now()}`;
  await logAction(key, 'product-push', String(productId), 'log', { sku, reason });
  try {
    await setActionState(key, 'doing');
    const answer = await wpStore<{ id: number; managed: boolean; created: boolean; status: string }>('product-upsert', {
      sku, uhub_product_id: p.id, name: p.name, description: [p.subtitle, p.description].filter(Boolean).join('\n\n'),
      price: p.price ?? '', image_url: p.image_url, status: Number(p.is_in_trash) ? 'draft' : 'publish',
      category: categoryFor(p), seller_user_id: p.store_type === 'user' ? p.user_id : null, store_type: p.store_type,
    });
    await db.updateTable('MainHubUpgradeV001ForProducts').set({
      wc_product_id: answer.id, woo_status: answer.status === 'publish' ? 'linked' : 'draft', woo_synced_at: new Date().toISOString(), woo_error: null,
    }).where('id', '=', productId).execute();
    await setActionState(key, 'confirmed', null, answer);
  } catch (error) {
    const message = error instanceof WordPressError ? error.message : String((error as Error)?.message || error);
    await db.updateTable('MainHubUpgradeV001ForProducts').set({ woo_status: 'error', woo_error: message.slice(0, 300) }).where('id', '=', productId).execute();
    await setActionState(key, 'failed', message);
  }
}

/** Trash → WooCommerce draft; restore → published; delete → WooCommerce trash. Only for products the uHub linked/made. */
export async function pushProductStatus(productId: number, action: 'trash' | 'restore' | 'delete', knownWcId?: number | null, knownSku?: string | null) {
  const row = await db.selectFrom('MainHubUpgradeV001ForProducts').select(['wc_product_id', 'sku_id', 'store_type', 'payment_method']).where('id', '=', productId).executeTakeFirst();
  const wcId = knownWcId ?? row?.wc_product_id ?? null;
  const sku = normalizeSku(knownSku ?? row?.sku_id);
  if (!wcId && !sku) return;
  if (!wcId && row && !goesThroughUnion(row)) return; // 22.061: a member's own-sale item that never went to WooCommerce has nothing there to change
  if (action === 'restore' && row && !goesThroughUnion(row)) return; // 22.061: never put an own-sale item back on sale in WooCommerce
  const key = `product-status:${productId}:${action}:${Date.now()}`;
  await logAction(key, 'product-status', String(productId), 'log', { wcId, sku, action });
  try {
    await setActionState(key, 'doing');
    const answer = await wpStore('product-status', { wc_id: wcId, sku, uhub_product_id: productId, action });
    if (row) await db.updateTable('MainHubUpgradeV001ForProducts').set({ woo_status: action === 'restore' ? 'linked' : action === 'trash' ? 'draft' : 'deleted', woo_error: null })
      .where('id', '=', productId).execute();
    await setActionState(key, 'confirmed', null, answer);
  } catch (error) {
    const message = String((error as Error)?.message || error);
    if (row) await db.updateTable('MainHubUpgradeV001ForProducts').set({ woo_error: message.slice(0, 300) }).where('id', '=', productId).execute();
    await setActionState(key, 'failed', message);
  }
}

/**
 * 22.039 (Salem: "Lets say a user adds wares to their userStore. Does it get added to our woocommerce? It should."): a new or changed
 * product is sent to WooCommerce the moment it is saved (products.ts, pushLater). When WordPress could not take it right then (busy,
 * restarting), the product kept the problem in woo_error and waited for "Send the rest". Now every catalog sync (each hour, and Admin
 * Hub → Store → Sync now) sends those again by itself: only products whose own send FAILED (woo_error set, not linked, not in the
 * Trash, with a SKU), never one whose WooCommerce product was deleted there on purpose, at most 25 a run.
 * Old products that were never sent at all (made before V3.06) still go with "Send the rest" (Salem's choice, woo-editor.ts).
 */
export async function resendFailedPushes(limit = 25): Promise<number> {
  const rows = await db.selectFrom('MainHubUpgradeV001ForProducts').select(['id', 'sku_id'])
    .where('woo_error', 'is not', null).where('wc_product_id', 'is', null).where('sku_id', 'is not', null)
    .where(eb => eb.or([eb('is_in_trash', 'is', null), eb('is_in_trash', '=', 0)]))
    .where(eb => eb.or([eb('store_type', '!=', 'user'), eb('payment_method', '=', THROUGH_UNION)])) // 22.061: Through the Union only
    .orderBy('id').limit(limit).execute().catch(() => [] as { id: number; sku_id: string | null }[]);
  let sent = 0;
  for (const row of rows) {
    const sku = normalizeSku(row.sku_id).toLowerCase();
    if (!sku) continue;
    const deletedThere = await db.selectFrom('WooProducts').select('wc_id').where('sku_lower', '=', sku).where('missing_since', 'is not', null).executeTakeFirst();
    if (deletedThere) continue; // deleted in WooCommerce for good: left alone
    await pushProduct(Number(row.id), 'create');
    sent += 1;
  }
  return sent;
}

/** Runs a push in the background (the member's request does not wait for WordPress). */
export const pushLater = (work: () => Promise<unknown>) => { setTimeout(() => { void work().catch(error => console.error('[STORE] push failed:', error)); }, 10); };

const words = (text: string) => new Set(String(text || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w.length > 2));
function similarity(a: string, b: string) {
  const x = words(a); const y = words(b);
  if (!x.size || !y.size) return 0;
  let same = 0;
  for (const w of x) if (y.has(w)) same += 1;
  return same / Math.max(x.size, y.size);
}

/** Admin Hub → Store → SKU match report. */
export async function skuReport() {
  const products = await db.selectFrom('MainHubUpgradeV001ForProducts').leftJoin('users', 'users.id', 'MainHubUpgradeV001ForProducts.user_id')
    .select(['MainHubUpgradeV001ForProducts.id', 'name', 'sku_id', 'store_type', 'store_id', 'user_id', 'is_in_trash', 'wc_product_id', 'woo_status', 'woo_error', 'price', 'users.username', 'payment_method'])
    .execute();
  const woo = await db.selectFrom('WooProducts').selectAll().where('missing_since', 'is', null).execute();
  const linkedWc = new Set(products.map(p => p.wc_product_id).filter(Boolean));
  const counts = new Map<string, number>();
  for (const p of products) { const s = normalizeSku(p.sku_id).toLowerCase(); if (s) counts.set(s, (counts.get(s) || 0) + 1); }
  const unmatchedUhub = products.filter(p => !Number(p.is_in_trash) && !p.wc_product_id && goesThroughUnion(p)).map(p => { // 22.061: own-sale items aren't meant to be in WooCommerce
    const guesses = woo.filter(w => !linkedWc.has(w.wc_id) && w.type !== 'variable')
      .map(w => ({ wc_id: w.wc_id, sku: w.sku, name: w.name, score: similarity(p.name, w.name) }))
      .filter(g => g.score >= 0.34).sort((a, b) => b.score - a.score).slice(0, 3);
    return { id: p.id, name: p.name, sku: p.sku_id, store_type: p.store_type, store_id: p.store_id, seller: p.username || null, status: p.woo_status, error: p.woo_error, guesses };
  });
  const unmatchedWoo = woo.filter(w => !linkedWc.has(w.wc_id) && w.type !== 'variation')
    .map(w => ({ wc_id: w.wc_id, sku: w.sku, name: w.name, status: w.status, price: w.price, type: w.type, pixeltickets: w.pixeltickets }));
  const duplicates = [...counts.entries()].filter(([, n]) => n > 1).map(([sku, n]) => ({ sku, count: n }));
  const last = await db.selectFrom('StoreActionLog').select(['state', 'updated_at', 'error', 'detail_json']).where('kind', '=', 'catalog-sync')
    .orderBy('id', 'desc').limit(1).executeTakeFirst();
  return {
    lastSync: last ? { state: last.state, at: last.updated_at, error: last.error, detail: last.detail_json ? JSON.parse(last.detail_json) : null } : null,
    wooProducts: woo.length, uhubProducts: products.length, linked: products.filter(p => p.wc_product_id).length,
    unmatchedUhub, unmatchedWoo, duplicates,
  };
}

/** For the cart panel: what WooCommerce says about these uHub products (by id) and/or SKUs. */
export async function wooInfoFor(productIds: number[], skus: string[]) {
  const products = productIds.length ? await db.selectFrom('MainHubUpgradeV001ForProducts').select(['id', 'sku_id', 'wc_product_id', 'store_type', 'user_id'])
    .where('id', 'in', productIds.slice(0, 200)).execute() : [];
  const allSkus = [...new Set([...skus, ...products.map(p => normalizeSku(p.sku_id))].map(s => s.toLowerCase()).filter(Boolean))].slice(0, 400);
  const woo = allSkus.length ? await db.selectFrom('WooProducts').selectAll().where('sku_lower', 'in', allSkus).where('missing_since', 'is', null).execute() : [];
  const parentIds = woo.filter(w => w.type === 'variable').map(w => w.wc_id);
  const variations = parentIds.length ? await db.selectFrom('WooProducts').selectAll().where('parent_id', 'in', parentIds).where('missing_since', 'is', null).execute() : [];
  const shape = (w: any) => ({
    wc_id: w.wc_id, parent_id: w.parent_id, type: w.type, sku: w.sku, name: w.name, status: w.status, price: w.price, regular_price: w.regular_price,
    sale_price: w.sale_price, stock_status: w.stock_status, purchasable: !!w.purchasable && w.status === 'publish' && w.stock_status !== 'outofstock',
    permalink: w.permalink, image_url: w.image_url, attributes: w.attributes_json ? JSON.parse(w.attributes_json) : null, pixeltickets: w.pixeltickets,
  });
  const bySku: Record<string, any> = {};
  for (const w of woo) {
    bySku[String(w.sku_lower)] = { ...shape(w), variations: w.type === 'variable' ? variations.filter(v => v.parent_id === w.wc_id).map(shape) : [] };
  }
  const byProduct: Record<string, any> = {};
  for (const p of products) byProduct[String(p.id)] = bySku[normalizeSku(p.sku_id).toLowerCase()] || null;
  // 22.043: a uHub product whose SKU no longer matches (for example a 2026_ copy moved to the Trash before the link was fixed) is
  // still found by the WooCommerce product it is linked to, so the cart panel can say what is wrong instead of "no matching SKU".
  const byLink = products.filter(p => !byProduct[String(p.id)] && Number.isInteger(p.wc_product_id) && Number(p.wc_product_id) > 0);
  if (byLink.length) {
    const linked = await db.selectFrom('WooProducts').selectAll().where('wc_id', 'in', byLink.map(p => Number(p.wc_product_id)))
      .where('missing_since', 'is', null).execute();
    const linkedVariations = linked.some(w => w.type === 'variable')
      ? await db.selectFrom('WooProducts').selectAll().where('parent_id', 'in', linked.filter(w => w.type === 'variable').map(w => w.wc_id))
        .where('missing_since', 'is', null).execute()
      : [];
    for (const p of byLink) {
      const w = linked.find(row => row.wc_id === Number(p.wc_product_id));
      if (w) byProduct[String(p.id)] = { ...shape(w), variations: w.type === 'variable' ? linkedVariations.filter(v => v.parent_id === w.wc_id).map(shape) : [] };
    }
  }
  return { bySku, byProduct };
}

let timer: NodeJS.Timeout | null = null;
export function startCatalogSync() {
  if (timer || String(process.env.UMINION_STORE_SYNC || '').toLowerCase() === 'off') return;
  const run = () => { void syncCatalog().catch(error => console.warn('[STORE] catalog sync failed (tried again in an hour):', (error as Error).message)); };
  setTimeout(run, 90_000).unref?.();
  timer = setInterval(run, 3600_000);
  timer.unref?.();
}
