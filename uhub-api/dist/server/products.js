import { Router } from 'express';
import { db } from './db.js';
import { authenticate } from './auth-middleware.js';
import path from 'path';
import { promises as fs } from 'fs';
import { randomUUID } from 'crypto';
import { storeUploadedPicture } from './safe-picture.js'; // 13.059 (Quest 34)
import { notifyFollowers } from './umimail.js'; // 13.058 (Salem N): umiMail notices to followers
import { normalizeSku, skuProblem, pushLater, pushProduct, pushProductStatus, goesThroughUnion, THROUGH_UNION } from './store/catalog.js'; // 21.007 (V3.06)
import { debtOf, SELLING_PAUSED_TEXT } from './store/union-dollars.js'; // 22.047 (Salem): a seller who owes can't sell until it is paid off
import { makeRateLimiter } from './request-guards.js'; // 22.062: guest cart reads
import { clientAddress } from './client-address.js';
/** 21.007 (V3.06, Salem L): every product has its own SKU, which is also its WooCommerce SKU. A blank one is made for you. */
const makeSku = (storeType, userId, storeId) => `${storeType === 'user' ? `U${userId}` : `UNION${String(storeId ?? 0).padStart(2, '0')}`}-${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
// 22.061 (Salem, miniPatch): the four ways a member can be paid. Only 'through_union' goes through WooCommerce and the Union (3%).
const PAYMENT_METHODS = ['cash', 'through_site', THROUGH_UNION, 'venmo_cashapp'];
const OWN_SALE_TEXT = 'This seller takes payment directly (cash, their website or Venmo/Cash App), not through the Union checkout. Open the item to see how to pay.';
const SKU_NEEDED_TEXT = 'A SKU is required for "Through the Union" items (it becomes the item\'s WooCommerce SKU).';
const router = Router();
const dataDirectory = process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data');
// Ensure upload directory exists
const ensureUploadDir = async () => {
    const uploadDir = path.join(dataDirectory, 'uploads');
    try {
        await fs.mkdir(uploadDir, { recursive: true });
    }
    catch (error) {
        console.error('[PRODUCTS] Error creating upload directory:', error);
    }
};
// POST - Create a new product
// 21.002: a payment link must be a plain http(s) address (no javascript: etc).
function safeHttpUrl(value) {
    if (typeof value !== 'string' || !value.trim())
        return null;
    try {
        const u = new URL(value.trim());
        return (u.protocol === 'https:' || u.protocol === 'http:') ? u.toString().slice(0, 2000) : null;
    }
    catch {
        return null;
    }
}
router.post('/', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    console.log('[PRODUCTS] POST /api/products called');
    console.log('[PRODUCTS] req.body:', req.body);
    console.log('[PRODUCTS] req.files:', req.files);
    // Handle both form data and JSON
    let name = req.body.name;
    let subtitle = req.body.subtitle;
    let description = req.body.description;
    let price = req.body.price;
    let payment_method = req.body.payment_method;
    let payment_url = req.body.payment_url;
    let store_id = req.body.store_id;
    let sku_id = req.body.sku_id;
    let user_store_id = req.body.user_store_id;
    // Validate required fields
    if (!name || price === undefined || price === '') {
        res.status(400).json({ message: 'Name and price are required' });
        return;
    }
    try {
        // Check if user is blocked
        const user = await db
            .selectFrom('users')
            .selectAll()
            .where('id', '=', req.user.userId)
            .executeTakeFirst();
        if (!user || user.is_blocked) {
            res.status(403).json({ message: 'Your account is blocked' });
            return;
        }
        // 22.047 (Salem): "They cant sell anymore till its paid off". Union store items (store_id) are the Union's own, so they are not paused.
        const owedNow = await debtOf(req.user.userId);
        if (owedNow > 0 && (store_id === undefined || store_id === null || store_id === '')) {
            res.status(403).json({ message: SELLING_PAUSED_TEXT(owedNow) });
            return;
        }
        // Handle file upload
        let imageUrl = null;
        if (req.files && req.files.image) {
            await ensureUploadDir();
            const uploadedFile = req.files.image;
            const uploadDir = path.join(dataDirectory, 'uploads');
            const stored = await storeUploadedPicture(uploadedFile, uploadDir, `${Date.now()}-${randomUUID().slice(0, 8)}`);
            if ('error' in stored) {
                res.status(400).json({ message: stored.error, error: stored.error });
                return;
            }
            const filename = stored.fileName;
            imageUrl = `/api/uploads/${filename}`;
            console.log('[PRODUCTS] Image uploaded:', imageUrl);
        }
        // Determine store type based on user role
        let storeType = 'user';
        let finalStoreId = null;
        // 22.063 (Salem, 2026-12-23): "Lets make sure when user id 1 puts in store 00 it goes to 00 or if they put in 16 it goes to 16 or if they
        // put in store 18 it goes to store 18." User id 1 (exactly id 1) picks any Union store, 00 (main) to 30; it was always forced to 00.
        // The other top admins still always add to the main store 00 (unchanged).
        const pickedStore = store_id === undefined || store_id === null || String(store_id).trim() === '' ? null : Number(String(store_id).trim());
        if (Number(req.user.userId) === 1 && user.is_high_high_high_admin === 1 && pickedStore !== null) {
            if (!Number.isInteger(pickedStore) || pickedStore < 0 || pickedStore > 30) {
                res.status(400).json({ message: 'store_id must be between 0 and 30' });
                return;
            }
            storeType = pickedStore === 0 ? 'main' : 'store';
            finalStoreId = pickedStore;
            console.log(`[PRODUCTS] User id 1 adding to Union store #${String(pickedStore).padStart(2, '0')}`);
        }
        else if (user.is_high_high_high_admin === 1) {
            // HIGH-HIGH-HIGH admin: can add to main store
            storeType = 'main';
            finalStoreId = 0;
            console.log(`[PRODUCTS] HIGH-HIGH-HIGH admin ${user.username} adding to main store (store_id=0)`);
        }
        else if (user.is_high_high_admin === 1 && Number(user.is_limited_admin) !== 1) { // 22.034: a limited high-high admin (uA) gets no regional stores
            // HIGH-HIGH admin: can add to specific stores #01-#30
            if (!store_id) {
                res.status(400).json({ message: 'HIGH-HIGH admin must specify store_id (1-30)' });
                return;
            }
            const parsedStoreId = parseInt(store_id);
            if (isNaN(parsedStoreId) || parsedStoreId < 1 || parsedStoreId > 30) {
                res.status(400).json({ message: 'store_id must be between 1 and 30' });
                return;
            }
            storeType = 'store';
            finalStoreId = parsedStoreId;
            console.log(`[PRODUCTS] HIGH-HIGH admin ${user.username} adding to store #${finalStoreId}`);
        }
        else {
            // Regular user: personal store
            storeType = 'user';
            finalStoreId = null;
            console.log(`[PRODUCTS] User ${user.username} adding to personal store`);
        }
        // 21.002: a user_store_id must be one of the poster's own stores, and only
        // personal (store_type 'user') products can sit in a user store.
        let checkedUserStoreId = null;
        if (user_store_id !== undefined && user_store_id !== null && user_store_id !== '') {
            const parsedUserStore = parseInt(user_store_id);
            if (storeType !== 'user' || isNaN(parsedUserStore)) {
                res.status(400).json({ message: 'Invalid user store', error: 'Invalid user store' });
                return;
            }
            const ownStore = await db.selectFrom('user_stores').select('id')
                .where('id', '=', parsedUserStore).where('user_id', '=', req.user.userId).executeTakeFirst();
            if (!ownStore) {
                res.status(403).json({ message: 'That store is not yours', error: 'That store is not yours' });
                return;
            }
            checkedUserStoreId = parsedUserStore;
        }
        const cleanPaymentUrl = safeHttpUrl(payment_url);
        // ~~21.007: the SKU (unique, any letter case) — made up when left blank.~~
        // 22.061 (Salem, miniPatch: "SKU required only for Through the Union"): a member's Through-the-Union item needs its own SKU (it becomes
        // the WooCommerce SKU). Cash / own website / Venmo items never go to WooCommerce, so their SKU is optional (kept only if given).
        // The Union's own stores (0–30) are always sold through the Union and still get one made up when left blank.
        if (!PAYMENT_METHODS.includes(String(payment_method || '')))
            payment_method = null; // unknown words are not saved
        if (storeType !== 'user')
            payment_method = THROUGH_UNION;
        const throughUnion = goesThroughUnion({ store_type: storeType, payment_method });
        if (storeType === 'user' && throughUnion && !normalizeSku(sku_id)) {
            res.status(400).json({ message: SKU_NEEDED_TEXT, error: SKU_NEEDED_TEXT });
            return;
        }
        sku_id = normalizeSku(sku_id) || (storeType === 'user' ? '' : makeSku(storeType, Number(req.user.userId), finalStoreId));
        const skuTrouble = sku_id ? await skuProblem(sku_id) : null;
        if (skuTrouble) {
            res.status(400).json({ message: skuTrouble, error: skuTrouble });
            return;
        }
        // Create the product
        const product = await db
            .insertInto('MainHubUpgradeV001ForProducts')
            .values({
            name,
            subtitle: subtitle || null,
            description: description || null,
            price: price ? parseFloat(price) : null,
            image_url: imageUrl,
            store_type: storeType,
            user_id: storeType === 'user' ? req.user.userId : null,
            store_id: finalStoreId,
            payment_method: payment_method || null,
            payment_url: cleanPaymentUrl,
            sku_id: sku_id || null,
            user_store_id: checkedUserStoreId,
            is_in_trash: 0,
            ...(throughUnion ? {} : { woo_status: 'not-union' }), // 22.061: the seller's own sale, never in WooCommerce
        })
            .returning('id')
            .executeTakeFirstOrThrow();
        console.log(`[PRODUCTS] Product created: ID=${product.id}, type=${storeType}, store_id=${finalStoreId}, user_store_id=${user_store_id || 'none'}, sku=${sku_id || 'none'}`);
        void notifyFollowers(Number(req.user.userId), 'store item', String(name).slice(0, 80), null); // 13.058
        if (throughUnion)
            pushLater(() => pushProduct(Number(product.id), 'create')); // 21.007: into WooCommerce (or linked to its product with that SKU); 22.061: Through the Union only
        res.status(201).json({
            message: 'Product created successfully',
            productId: product.id,
            sku_id,
        });
    }
    catch (error) {
        console.error('[PRODUCTS] Error creating product:', error);
        res.status(500).json({ message: 'Failed to create product' });
    }
});
// PATCH - Update product
router.patch('/:productId', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    const { productId } = req.params;
    try {
        const product = await db
            .selectFrom('MainHubUpgradeV001ForProducts')
            .selectAll()
            .where('id', '=', parseInt(productId))
            .executeTakeFirst();
        if (!product) {
            res.status(404).json({ message: 'Product not found' });
            return;
        }
        // Check if user owns the product OR is HIGH-HIGH-HIGH admin
        const user = await db
            .selectFrom('users')
            .selectAll()
            .where('id', '=', req.user.userId)
            .executeTakeFirst();
        const isAdmin = user && user.is_high_high_high_admin === 1;
        const isOwner = product.user_id === req.user.userId;
        if (!isOwner && !isAdmin) {
            res.status(403).json({ message: 'You do not have permission to edit this product' });
            return;
        }
        // Prepare update data
        const updateData = {};
        if (req.body.name)
            updateData.name = req.body.name;
        if (req.body.subtitle !== undefined)
            updateData.subtitle = req.body.subtitle || null;
        if (req.body.description !== undefined)
            updateData.description = req.body.description || null;
        if (req.body.price !== undefined)
            updateData.price = req.body.price ? parseFloat(req.body.price) : null;
        if (req.body.payment_method && PAYMENT_METHODS.includes(String(req.body.payment_method)))
            updateData.payment_method = req.body.payment_method; // 22.061: only the four known ways
        if (req.body.payment_url !== undefined)
            updateData.payment_url = safeHttpUrl(req.body.payment_url);
        // 21.007: a SKU can be changed but never emptied, and never to one another product uses.
        if (req.body.sku_id !== undefined && normalizeSku(req.body.sku_id) && normalizeSku(req.body.sku_id) !== normalizeSku(product.sku_id)) {
            const newSku = normalizeSku(req.body.sku_id);
            const skuTrouble = await skuProblem(newSku, product.id);
            if (skuTrouble) {
                res.status(400).json({ message: skuTrouble, error: skuTrouble });
                return;
            }
            updateData.sku_id = newSku;
        }
        // 22.061 (Salem, miniPatch): a member's item switched to "Through the Union" needs a SKU (one given now, or the one it already has).
        const wasThroughUnion = goesThroughUnion(product);
        const willBeThroughUnion = goesThroughUnion({ store_type: product.store_type, payment_method: updateData.payment_method ?? product.payment_method });
        if (product.store_type === 'user' && willBeThroughUnion && !normalizeSku(updateData.sku_id ?? product.sku_id)) {
            res.status(400).json({ message: SKU_NEEDED_TEXT, error: SKU_NEEDED_TEXT });
            return;
        }
        // 21.002: only the top admin may move a product between Union stores (0-30).
        // An owner can no longer set store_id at all (it used to let a member put
        // their own product into a Union store).
        if (req.body.store_id !== undefined && isAdmin && product.store_type !== 'user') {
            const sid = parseInt(req.body.store_id);
            // 22.063: the store's kind follows the number (00 = main store, 01–30 = regional), as when user id 1 adds one.
            if (!isNaN(sid) && sid >= 0 && sid <= 30) {
                updateData.store_id = sid;
                updateData.store_type = sid === 0 ? 'main' : 'store';
            }
        }
        // Handle image upload if provided
        if (req.files && req.files.image) {
            await ensureUploadDir();
            const uploadedFile = req.files.image;
            const uploadDir = path.join(dataDirectory, 'uploads');
            const stored = await storeUploadedPicture(uploadedFile, uploadDir, `${Date.now()}-${randomUUID().slice(0, 8)}`);
            if ('error' in stored) {
                res.status(400).json({ message: stored.error, error: stored.error });
                return;
            }
            updateData.image_url = `/api/uploads/${stored.fileName}`;
        }
        // Update the product
        await db
            .updateTable('MainHubUpgradeV001ForProducts')
            .set(updateData)
            .where('id', '=', parseInt(productId))
            .execute();
        console.log(`[PRODUCTS] Product ${productId} updated by user ${req.user.userId}`);
        // 21.007; 22.061: Through-the-Union items are sent to WooCommerce. A member who switches an item AWAY from Through the Union (to cash,
        // their website or Venmo) gets its WooCommerce copy set to draft (hidden, kept), so it can no longer be bought through the Union.
        if (willBeThroughUnion)
            pushLater(() => pushProduct(parseInt(productId), 'update'));
        else if (wasThroughUnion && product.wc_product_id)
            pushLater(() => pushProductStatus(parseInt(productId), 'trash'));
        res.json({ message: 'Product updated successfully', productId: parseInt(productId) });
    }
    catch (error) {
        console.error('[PRODUCTS] Error updating product:', error);
        res.status(500).json({ message: 'Failed to update product' });
    }
});
// GET - Get products by store
router.get('/store/:storeId', async (req, res) => {
    const { storeId } = req.params;
    try {
        const products = await db
            .selectFrom('MainHubUpgradeV001ForProducts')
            .selectAll()
            .where('store_id', '=', parseInt(storeId))
            .where('is_in_trash', '=', 0)
            .orderBy('created_at', 'desc')
            .execute();
        res.json(products);
    }
    catch (error) {
        console.error('[PRODUCTS] Error fetching store products:', error);
        res.status(500).json({ message: 'Failed to fetch products' });
    }
});
// GET - Get user's products
router.get('/user/:userId', async (req, res) => {
    const { userId } = req.params;
    try {
        const products = await db
            .selectFrom('MainHubUpgradeV001ForProducts as p')
            .leftJoin('user_stores as us', 'p.user_store_id', 'us.id')
            .select([
            'p.id',
            'p.name',
            'p.price',
            'p.image_url',
            'p.store_type',
            'p.user_id',
            'p.store_id',
            'p.payment_method',
            'p.payment_url',
            'p.sku_id',
            'p.created_at',
            'p.subtitle',
            'p.description',
            'us.id as user_store_id',
            'us.name as user_store_name',
        ])
            .where('p.user_id', '=', parseInt(userId))
            .where('p.is_in_trash', '=', 0)
            .orderBy('p.id', 'desc')
            .execute();
        res.json(products);
    }
    catch (error) {
        console.error('[PRODUCTS] Error fetching user products:', error);
        res.status(500).json({ message: 'Failed to fetch products' });
    }
});
// 22.045 (Salem A, v3.6.12): who sells a product, for the line under the close-up's title. Union-owned products (the main store and
// stores 01–30) are "UnionStore"; a member's own product is that member's username (with its "u", as stored). Public, names only.
router.get('/:productId/seller', async (req, res) => {
    const productId = Number(req.params.productId);
    if (!Number.isInteger(productId) || productId <= 0) {
        res.status(400).json({ message: 'Unknown product' });
        return;
    }
    try {
        const row = await db
            .selectFrom('MainHubUpgradeV001ForProducts as p')
            .leftJoin('users as u', 'p.user_id', 'u.id')
            .select(['p.store_type', 'u.username'])
            .where('p.id', '=', productId)
            .where('p.is_in_trash', '=', 0)
            .executeTakeFirst();
        if (!row) {
            res.status(404).json({ message: 'Product not found' });
            return;
        }
        const isUnion = row.store_type === 'main' || row.store_type === 'store';
        res.set('Cache-Control', 'private, max-age=60');
        res.json({ seller: isUnion ? 'UnionStore' : (row.username || null), union: isUnion });
    }
    catch (error) {
        console.error('[PRODUCTS] Error reading a product\'s seller:', error);
        res.status(500).json({ message: 'Failed to read the seller' });
    }
});
// 22.050 (Salem, miniSharePatch): a shared product link (https://www.uminion.com/?uhubproduct=123, or ?uhubproduct=c45 for a header/footer
// carousel item) opens the site straight into that product's close-up. This answers the close-up's fields for one product. Public, like
// the store lists; never a trashed product, never anything private (no cart, buyer or seller account details beyond the username).
router.get('/shared/:key', async (req, res) => {
    const key = String(req.params.key || '').trim();
    const match = /^(c?)([1-9]\d{0,9})$/.exec(key);
    if (!match) {
        res.status(400).json({ message: 'Unknown product' });
        return;
    }
    const id = Number(match[2]);
    try {
        if (match[1] === 'c') {
            const item = await db.selectFrom('UhubManagedCarouselItems').select(['id', 'title', 'description', 'price', 'image_url', 'slot'])
                .where('id', '=', id).executeTakeFirst();
            if (!item || !['left', 'left-top', 'right', 'cover', 'bottom', 'center'].includes(String(item.slot))) {
                res.status(404).json({ message: 'Product not found' });
                return;
            }
            res.set('Cache-Control', 'private, max-age=60');
            res.json({ product: { id: null, carousel_item_id: item.id, name: item.title || 'Uminion Union item', description: item.description, price: null,
                    price_label: item.price, image_url: item.image_url, user_id: null, payment_method: 'through_union', seller_name: 'UnionStore' } });
            return;
        }
        const product = await db
            .selectFrom('MainHubUpgradeV001ForProducts as p')
            .leftJoin('users as u', 'p.user_id', 'u.id')
            .select(['p.id', 'p.name', 'p.price', 'p.image_url', 'p.store_type', 'p.user_id', 'p.store_id', 'p.user_store_id', 'p.payment_method',
            'p.payment_url', 'p.sku_id', 'p.subtitle', 'p.description', 'u.username as seller_username'])
            .where('p.id', '=', id)
            .where('p.is_in_trash', '=', 0)
            .executeTakeFirst();
        if (!product) {
            res.status(404).json({ message: 'Product not found' });
            return;
        }
        const isUnion = product.store_type === 'main' || product.store_type === 'store';
        const { seller_username, ...rest } = product;
        res.set('Cache-Control', 'private, max-age=60');
        res.json({ product: { ...rest, seller_name: isUnion ? 'UnionStore' : (seller_username || null) } });
    }
    catch (error) {
        console.error('[PRODUCTS] Error reading a shared product:', error);
        res.status(500).json({ message: 'Failed to read the product' });
    }
});
// GET - Get all products for "Everything" (all sources, no duplicates)
router.get('/everything/all', async (req, res) => {
    try {
        // Fetch ALL products from ALL users, ALL stores, and main store
        // This includes: store_type='main', store_type='user' (ANY user), store_type='store'
        const allProducts = await db
            .selectFrom('MainHubUpgradeV001ForProducts')
            .leftJoin('users', 'MainHubUpgradeV001ForProducts.user_id', 'users.id')
            .select([
            'MainHubUpgradeV001ForProducts.id',
            'MainHubUpgradeV001ForProducts.name',
            'MainHubUpgradeV001ForProducts.subtitle',
            'MainHubUpgradeV001ForProducts.description',
            'MainHubUpgradeV001ForProducts.price',
            'MainHubUpgradeV001ForProducts.image_url',
            'MainHubUpgradeV001ForProducts.store_type',
            'MainHubUpgradeV001ForProducts.user_id',
            'MainHubUpgradeV001ForProducts.store_id',
            'MainHubUpgradeV001ForProducts.payment_method',
            'MainHubUpgradeV001ForProducts.payment_url',
            'MainHubUpgradeV001ForProducts.sku_id',
            'MainHubUpgradeV001ForProducts.created_at',
            'users.username as creator_username',
        ])
            .where('MainHubUpgradeV001ForProducts.is_in_trash', '=', 0)
            .orderBy('MainHubUpgradeV001ForProducts.created_at', 'desc')
            .execute();
        // Deduplicate by product ID
        const seen = new Set();
        const uniqueProducts = allProducts.filter(product => {
            if (seen.has(product.id)) {
                return false;
            }
            seen.add(product.id);
            return true;
        });
        console.log(`[PRODUCTS] Fetched ${uniqueProducts.length} unique products for Everything store (from all users and stores, deduped from ${allProducts.length})`);
        res.json(uniqueProducts);
    }
    catch (error) {
        console.error('[PRODUCTS] Error fetching everything products:', error);
        res.status(500).json({ message: 'Failed to fetch products' });
    }
});
// POST - Move product to trash (soft delete)
router.post('/:productId/trash', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    const { productId } = req.params;
    try {
        const product = await db
            .selectFrom('MainHubUpgradeV001ForProducts')
            .selectAll()
            .where('id', '=', parseInt(productId))
            .executeTakeFirst();
        if (!product) {
            res.status(404).json({ message: 'Product not found' });
            return;
        }
        if (product.user_id !== req.user.userId) {
            res.status(403).json({ message: 'You do not own this product' });
            return;
        }
        // Move to trash
        await db
            .updateTable('MainHubUpgradeV001ForProducts')
            .set({ is_in_trash: 1 })
            .where('id', '=', parseInt(productId))
            .execute();
        // Create trash record
        await db
            .insertInto('MainHubUpgradeV001ForProductTrash')
            .values({
            product_id: parseInt(productId),
            user_id: req.user.userId,
        })
            .execute();
        pushLater(() => pushProductStatus(parseInt(productId), 'trash')); // 21.007: WooCommerce draft (hidden, kept)
        res.json({ message: 'Product moved to trash' });
    }
    catch (error) {
        console.error('[PRODUCTS] Error moving to trash:', error);
        res.status(500).json({ message: 'Failed to move to trash' });
    }
});
// POST - Restore product from trash
router.post('/:productId/restore', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    const { productId } = req.params;
    try {
        const product = await db
            .selectFrom('MainHubUpgradeV001ForProducts')
            .selectAll()
            .where('id', '=', parseInt(productId))
            .executeTakeFirst();
        // 22.047 (Salem): a member's item can't come back for sale while its seller owes anything.
        if (product && product.store_type === 'user' && product.user_id) {
            const owedNow = await debtOf(Number(product.user_id));
            if (owedNow > 0) {
                res.status(403).json({ message: SELLING_PAUSED_TEXT(owedNow) });
                return;
            }
        }
        if (!product || !product.is_in_trash) {
            res.status(404).json({ message: 'Product not found or not in trash' });
            return;
        }
        if (product.user_id !== req.user.userId) {
            res.status(403).json({ message: 'You do not own this product' });
            return;
        }
        // 22.004 (Quest 71): a product the top admin deleted stays deleted; only the member's own trash can be undone.
        if (product.woo_status === 'deleted') {
            res.status(403).json({ message: 'An admin removed this product, so it can not be brought back. Please contact an admin.' });
            return;
        }
        // Restore from trash
        await db
            .updateTable('MainHubUpgradeV001ForProducts')
            .set({ is_in_trash: 0 })
            .where('id', '=', parseInt(productId))
            .execute();
        // Remove from trash table
        await db
            .deleteFrom('MainHubUpgradeV001ForProductTrash')
            .where('product_id', '=', parseInt(productId))
            .execute();
        pushLater(() => pushProductStatus(parseInt(productId), 'restore')); // 21.007: WooCommerce published again
        res.json({ message: 'Product restored' });
    }
    catch (error) {
        console.error('[PRODUCTS] Error restoring product:', error);
        res.status(500).json({ message: 'Failed to restore product' });
    }
});
// ---- Main Cart (uHub's internal cart) ----
// Store products are referenced by product_id. Header/footer carousel entries are not products, so they
// use product_id 0 plus carousel_item_id and a snapshot of their name, price, image and SKU.
const CART_CAROUSEL_SLOTS = ['left', 'right'];
const skuFromWebsite = (website) => {
    if (!website)
        return null;
    try {
        return new URL(website, 'https://uminion.com').searchParams.get('add-to-cart') || null;
    }
    catch {
        return null;
    }
};
// 22.044 (Salem E): every carousel item that is sold in the store checks out in the right-side panel, so its line needs the WooCommerce
// SKU. The entry's website may be a cart link (?add-to-cart=SKU, or ?add-to-cart=<WooCommerce product number>) or the product's own
// page on uminion.com; both are matched against the WooCommerce catalog copy (WooProducts). Null when nothing matches.
const pathOf = (address) => {
    try {
        const url = new URL(address, 'https://uminion.com');
        if (!/(^|\.)uminion\.com$/i.test(url.hostname))
            return null;
        return url.pathname.replace(/\/+$/, '').toLowerCase() || '/';
    }
    catch {
        return null;
    }
};
export async function skuForCarouselWebsite(website) {
    if (!website)
        return null;
    const fromLink = skuFromWebsite(website);
    try {
        if (fromLink) {
            const bySku = await db.selectFrom('WooProducts').select('sku').where('sku_lower', '=', fromLink.toLowerCase()).where('missing_since', 'is', null).executeTakeFirst();
            if (bySku?.sku)
                return bySku.sku;
            if (/^\d+$/.test(fromLink)) {
                const byNumber = await db.selectFrom('WooProducts').select('sku').where('wc_id', '=', Number(fromLink)).where('missing_since', 'is', null).executeTakeFirst();
                if (byNumber?.sku)
                    return byNumber.sku;
            }
            return fromLink; // an SKU the catalog copy has not seen yet: kept as it was before 22.044
        }
        const wanted = pathOf(website);
        if (!wanted || wanted === '/' || wanted === '/cart' || wanted === '/shop')
            return null;
        const candidates = await db.selectFrom('WooProducts').select(['sku', 'permalink']).where('permalink', 'is not', null).where('sku', 'is not', null)
            .where('missing_since', 'is', null).where('type', '<>', 'variation').execute();
        return candidates.find(row => pathOf(String(row.permalink)) === wanted)?.sku ?? null;
    }
    catch {
        return fromLink;
    }
}
const formatProductPrice = (price) => {
    const value = Number(price);
    return price === null || price === undefined || price === '' || !Number.isFinite(value) ? null : `$${value.toFixed(2)}`;
};
const findOwnedCartItem = async (itemId, userId) => {
    const id = Number(itemId);
    if (!Number.isInteger(id) || id <= 0)
        return null;
    const item = await db
        .selectFrom('MainHubUpgradeV001ForInternalCart')
        .selectAll()
        .where('id', '=', id)
        .executeTakeFirst();
    return item && item.user_id === userId ? item : null;
};
// POST - Add a store product ({product_id}) or a carousel entry ({carousel_item_id}) to the Main Cart
router.post('/cart/add', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    const productId = Number(req.body?.product_id);
    const carouselItemId = Number(req.body?.carousel_item_id);
    const quantity = Math.max(1, Math.min(99, Math.trunc(Number(req.body?.quantity)) || 1));
    const userId = req.user.userId;
    try {
        let existingQuery = db
            .selectFrom('MainHubUpgradeV001ForInternalCart')
            .selectAll()
            .where('user_id', '=', userId);
        let snapshot;
        let cartProductId;
        if (Number.isInteger(productId) && productId > 0) {
            const product = await db
                .selectFrom('MainHubUpgradeV001ForProducts')
                .select(['id', 'is_in_trash', 'store_type', 'user_id', 'payment_method'])
                .where('id', '=', productId)
                .executeTakeFirst();
            if (!product || Boolean(product.is_in_trash)) {
                res.status(404).json({ message: 'Product not found' });
                return;
            }
            // 22.061 (Salem, miniPatch): only Through-the-Union items are bought in the Union's cart; cash / website / Venmo items are paid to the seller.
            if (!goesThroughUnion(product)) {
                res.status(409).json({ message: OWN_SALE_TEXT });
                return;
            }
            // 22.047 (Salem): a member's items can't be bought while that seller owes anything from a refunded sale.
            if (product.store_type === 'user' && product.user_id && (await debtOf(Number(product.user_id))) > 0) {
                res.status(409).json({ message: 'This seller\'s items are paused for now. Please try again later.' });
                return;
            }
            cartProductId = productId;
            snapshot = { carousel_item_id: null, item_name: null, item_price: null, item_image_url: null, item_sku: null };
            existingQuery = existingQuery.where('product_id', '=', productId);
        }
        else if (Number.isInteger(carouselItemId) && carouselItemId > 0) {
            const entry = await db
                .selectFrom('UhubManagedCarouselItems')
                .selectAll()
                .where('id', '=', carouselItemId)
                .executeTakeFirst();
            if (!entry || !CART_CAROUSEL_SLOTS.includes(entry.slot) || !/^\s*[$€£]?\s*\d/.test(entry.price || '')) {
                res.status(404).json({ message: 'Carousel item not found' });
                return;
            }
            cartProductId = 0;
            snapshot = {
                carousel_item_id: entry.id,
                item_name: entry.title || 'Uminion Union item',
                item_price: entry.price || null,
                item_image_url: entry.image_url,
                item_sku: await skuForCarouselWebsite(entry.website), // ~~skuFromWebsite(entry.website)~~ (22.044: product pages match too)
            };
            existingQuery = existingQuery.where('product_id', '=', 0).where('carousel_item_id', '=', entry.id);
        }
        else {
            res.status(400).json({ message: 'A product_id or carousel_item_id is required' });
            return;
        }
        const existingItem = await existingQuery.executeTakeFirst();
        if (existingItem) {
            // Adding again increases the quantity and moves a saved-for-later entry back into the cart.
            // 22.044 (Salem B/E): `ensure: true` (the Checkout buttons) only makes sure it is in the cart: the quantity stays as it was.
            const ensureOnly = req.body?.ensure === true;
            await db
                .updateTable('MainHubUpgradeV001ForInternalCart')
                .set({ ...snapshot, quantity: ensureOnly ? existingItem.quantity : existingItem.quantity + quantity, saved_for_later: 0 })
                .where('id', '=', existingItem.id)
                .execute();
            res.json({ message: 'Item added to cart', item_id: existingItem.id });
            return;
        }
        const inserted = await db
            .insertInto('MainHubUpgradeV001ForInternalCart')
            .values({ ...snapshot, user_id: userId, product_id: cartProductId, quantity, saved_for_later: 0, added_at: new Date().toISOString() })
            .executeTakeFirst();
        res.json({ message: 'Item added to cart', item_id: Number(inserted.insertId) });
    }
    catch (error) {
        console.error('[PRODUCTS] Error adding to cart:', error);
        res.status(500).json({ message: 'Failed to add to cart' });
    }
});
function cartEntryFromRow(row) {
    const isCarouselEntry = !row.product_id;
    const product = !isCarouselEntry && row.p_id ? {
        id: row.p_id,
        name: row.p_name,
        subtitle: row.p_subtitle,
        description: row.p_description,
        price: row.p_price,
        image_url: row.p_image_url,
        sku_id: row.p_sku_id,
        store_type: row.p_store_type,
        store_id: row.p_store_id,
        user_store_id: row.p_user_store_id,
        user_id: row.p_user_id,
        payment_method: row.p_payment_method,
        payment_url: row.p_payment_url,
        url: row.p_url,
        created_at: row.p_created_at,
    } : null;
    return {
        id: row.id,
        product_id: isCarouselEntry ? null : row.product_id,
        carousel_item_id: row.carousel_item_id,
        quantity: row.quantity,
        saved_for_later: Boolean(row.saved_for_later),
        added_at: row.added_at,
        name: isCarouselEntry ? row.item_name : (row.p_name || 'Product no longer available'),
        price: isCarouselEntry ? row.item_price : formatProductPrice(row.p_price),
        image_url: isCarouselEntry ? row.item_image_url : row.p_image_url,
        sku: isCarouselEntry ? row.item_sku : row.p_sku_id,
        seller_id: isCarouselEntry ? null : row.p_user_id,
        seller_name: isCarouselEntry ? 'Uminion Union' : (row.seller_username || 'Unknown seller'),
        unavailable: !isCarouselEntry && (!product || Boolean(row.p_is_in_trash)),
        own_sale: !isCarouselEntry && Boolean(product) && !goesThroughUnion({ store_type: row.p_store_type, payment_method: row.p_payment_method }), // 22.061
        product,
    };
}
// GET - The logged-in user's Main Cart: { items, saved } (saved = "Saved for later")
router.get('/cart', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    try {
        const rows = await db
            .selectFrom('MainHubUpgradeV001ForInternalCart as c')
            .leftJoin('MainHubUpgradeV001ForProducts as p', 'p.id', 'c.product_id')
            .leftJoin('users as u', 'u.id', 'p.user_id')
            .select([
            'c.id', 'c.product_id', 'c.carousel_item_id', 'c.quantity', 'c.saved_for_later', 'c.added_at',
            'c.item_name', 'c.item_price', 'c.item_image_url', 'c.item_sku',
            'p.id as p_id', 'p.name as p_name', 'p.subtitle as p_subtitle', 'p.description as p_description',
            'p.price as p_price', 'p.image_url as p_image_url', 'p.sku_id as p_sku_id', 'p.store_type as p_store_type',
            'p.store_id as p_store_id', 'p.user_store_id as p_user_store_id', 'p.user_id as p_user_id',
            'p.payment_method as p_payment_method', 'p.payment_url as p_payment_url', 'p.url as p_url',
            'p.is_in_trash as p_is_in_trash', 'p.created_at as p_created_at', 'u.username as seller_username',
        ])
            .where('c.user_id', '=', req.user.userId)
            .orderBy('c.id', 'desc')
            .execute();
        // 22.044 (Salem E): a carousel line saved before its SKU could be found gets it now from the carousel entry's website, so it can
        // be paid in the right-side panel. Saved back onto the line, so this happens once.
        for (const row of rows) {
            if (row.product_id || row.item_sku || !row.carousel_item_id)
                continue;
            const entry = await db.selectFrom('UhubManagedCarouselItems').select('website').where('id', '=', row.carousel_item_id).executeTakeFirst();
            const sku = await skuForCarouselWebsite(entry?.website);
            if (!sku)
                continue;
            row.item_sku = sku;
            await db.updateTable('MainHubUpgradeV001ForInternalCart').set({ item_sku: sku }).where('id', '=', row.id).execute();
        }
        const entries = await markPausedSellers(rows.map(cartEntryFromRow)); // 22.062: + paused (the seller owes, so it can't be bought now)
        res.set('Cache-Control', 'no-store');
        res.json({
            items: entries.filter(entry => !entry.saved_for_later),
            saved: entries.filter(entry => entry.saved_for_later),
        });
    }
    catch (error) {
        console.error('[PRODUCTS] Error fetching cart:', error);
        res.status(500).json({ message: 'Failed to fetch cart' });
    }
});
// 22.062 (Salem): "Every every every potential customer that wants to buy anything (except pixel tickets) must be able to purchase
// and checkout without logging in." A guest's Main Cart lives only in their own browser (localStorage, lib/internal-cart.ts), so no
// one else can ever read it, change it or check it out. This route only turns that list into cart lines (names, prices, pictures,
// sellers, whether each can be bought). It stores nothing, needs no login, sends nothing private (the same fields the public store
// lists show), and answers a guest's list only: it never reads anyone's saved cart. Line ids are the guest's own (negative) keys.
const GUEST_CART_MAX = 50;
const guestCartLimit = makeRateLimiter(120, 60 * 1000);
const markPausedSellers = async (entries) => {
    const sellers = [...new Set(entries.filter(e => e.product?.store_type === 'user' && e.seller_id).map(e => Number(e.seller_id)))];
    const paused = new Set();
    for (const seller of sellers) {
        if ((await debtOf(seller)) > 0)
            paused.add(seller);
    }
    return entries.map(e => ({ ...e, paused: Boolean(e.seller_id && paused.has(Number(e.seller_id))) }));
};
router.post('/cart/preview', async (req, res) => {
    if (!guestCartLimit(`guest-cart:${clientAddress(req) || req.ip}`)) {
        res.status(429).json({ message: 'Too many requests. Please wait a moment.' });
        return;
    }
    const asked = Array.isArray(req.body?.items) ? req.body.items.slice(0, GUEST_CART_MAX) : [];
    try {
        const wanted = asked.map((item) => ({
            key: Number(item?.key),
            product_id: Number(item?.product_id),
            carousel_item_id: Number(item?.carousel_item_id),
            quantity: Math.max(1, Math.min(99, Math.trunc(Number(item?.quantity)) || 1)),
            saved_for_later: item?.saved_for_later === true,
        })).filter((item) => Number.isInteger(item.key) && item.key < 0 && item.key >= -2147483647
            && ((Number.isInteger(item.product_id) && item.product_id > 0) || (Number.isInteger(item.carousel_item_id) && item.carousel_item_id > 0)));
        const productIds = [...new Set(wanted.filter((w) => w.product_id > 0).map((w) => w.product_id))];
        const carouselIds = [...new Set(wanted.filter((w) => !(w.product_id > 0)).map((w) => w.carousel_item_id))];
        const products = productIds.length ? await db.selectFrom('MainHubUpgradeV001ForProducts as p').leftJoin('users as u', 'u.id', 'p.user_id')
            .select([
            'p.id as p_id', 'p.name as p_name', 'p.subtitle as p_subtitle', 'p.description as p_description',
            'p.price as p_price', 'p.image_url as p_image_url', 'p.sku_id as p_sku_id', 'p.store_type as p_store_type',
            'p.store_id as p_store_id', 'p.user_store_id as p_user_store_id', 'p.user_id as p_user_id',
            'p.payment_method as p_payment_method', 'p.payment_url as p_payment_url', 'p.url as p_url',
            'p.is_in_trash as p_is_in_trash', 'p.created_at as p_created_at', 'u.username as seller_username',
        ]).where('p.id', 'in', productIds).execute() : [];
        const carousel = carouselIds.length ? await db.selectFrom('UhubManagedCarouselItems').selectAll().where('id', 'in', carouselIds).execute() : [];
        const rows = [];
        for (const w of wanted) {
            if (w.product_id > 0) {
                const p = products.find(row => row.p_id === w.product_id);
                rows.push({ id: w.key, product_id: w.product_id, carousel_item_id: null, quantity: w.quantity, saved_for_later: w.saved_for_later, added_at: null, ...(p || {}) });
                continue;
            }
            const entry = carousel.find(row => row.id === w.carousel_item_id);
            // A carousel entry that is gone, or isn't sold (its button is a website link, not a price), can't be bought: shown as unavailable.
            const sellable = entry && CART_CAROUSEL_SLOTS.includes(entry.slot) && /^\s*[$€£]?\s*\d/.test(entry.price || '');
            rows.push({
                id: w.key, product_id: 0, carousel_item_id: w.carousel_item_id, quantity: w.quantity, saved_for_later: w.saved_for_later, added_at: null,
                item_name: sellable ? entry.title || 'Uminion Union item' : 'No longer available', item_price: sellable ? entry.price || null : null,
                item_image_url: sellable ? entry.image_url : null, item_sku: sellable ? await skuForCarouselWebsite(entry.website) : null,
                carousel_gone: !sellable,
            });
        }
        const entries = await markPausedSellers(rows.map(row => ({ ...cartEntryFromRow(row), ...(row.carousel_gone ? { unavailable: true } : {}) })));
        res.set('Cache-Control', 'no-store');
        res.json({ items: entries.filter(e => !e.saved_for_later), saved: entries.filter(e => e.saved_for_later) });
    }
    catch (error) {
        console.error('[PRODUCTS] Error reading a guest cart:', error);
        res.status(500).json({ message: 'Failed to read the cart' });
    }
});
// PATCH - Move a cart entry to / from "Saved for later"
router.patch('/cart/:itemId', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    // 21.011 (V3.06): the checkout panel changes the quantity (1-99) too.
    const quantity = req.body?.quantity;
    if (quantity !== undefined) {
        const q = Number(quantity);
        if (!Number.isInteger(q) || q < 1 || q > 99) {
            res.status(400).json({ message: 'quantity must be 1 to 99' });
            return;
        }
        const cartItem = await findOwnedCartItem(req.params.itemId, req.user.userId);
        if (!cartItem) {
            res.status(403).json({ message: 'You do not own this cart item' });
            return;
        }
        await db.updateTable('MainHubUpgradeV001ForInternalCart').set({ quantity: q }).where('id', '=', cartItem.id).execute();
        res.json({ message: 'Quantity updated', quantity: q });
        return;
    }
    if (typeof req.body?.saved_for_later !== 'boolean') {
        res.status(400).json({ message: 'saved_for_later must be true or false' });
        return;
    }
    try {
        const cartItem = await findOwnedCartItem(req.params.itemId, req.user.userId);
        if (!cartItem) {
            res.status(403).json({ message: 'You do not own this cart item' });
            return;
        }
        await db
            .updateTable('MainHubUpgradeV001ForInternalCart')
            .set({ saved_for_later: req.body.saved_for_later ? 1 : 0 })
            .where('id', '=', cartItem.id)
            .execute();
        res.json({ message: req.body.saved_for_later ? 'Saved for later' : 'Moved back to cart' });
    }
    catch (error) {
        console.error('[PRODUCTS] Error updating cart item:', error);
        res.status(500).json({ message: 'Failed to update cart item' });
    }
});
// DELETE - Remove item from cart
router.delete('/cart/:itemId', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    try {
        const cartItem = await findOwnedCartItem(req.params.itemId, req.user.userId);
        if (!cartItem) {
            res.status(403).json({ message: 'You do not own this cart item' });
            return;
        }
        await db
            .deleteFrom('MainHubUpgradeV001ForInternalCart')
            .where('id', '=', cartItem.id)
            .execute();
        res.json({ message: 'Item removed from cart' });
    }
    catch (error) {
        console.error('[PRODUCTS] Error removing from cart:', error);
        res.status(500).json({ message: 'Failed to remove from cart' });
    }
});
// POST - Add item to "Looking For"
router.post('/looking-for/add', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    const { store_id, item_name, description } = req.body;
    if (!store_id || !item_name) {
        res.status(400).json({ message: 'store_id and item_name are required' });
        return;
    }
    console.log(`[Looking For] User ${req.user.userId} adding item to store #${store_id}`);
    try {
        await db
            .insertInto('MainHubUpgradeV001ForLookingFor')
            .values({
            user_id: req.user.userId,
            store_id: parseInt(store_id),
            item_name,
            description: description || null,
        })
            .execute();
        res.json({ message: 'Item added to looking for' });
    }
    catch (error) {
        console.error('[PRODUCTS] Error adding to looking for:', error);
        res.status(500).json({ message: 'Failed to add to looking for' });
    }
});
// GET - Get "Looking For" items for a store
router.get('/looking-for/store/:storeId', async (req, res) => {
    const { storeId } = req.params;
    console.log(`[Looking For] Fetching items for store #${storeId}`);
    try {
        const items = await db
            .selectFrom('MainHubUpgradeV001ForLookingFor')
            .selectAll()
            .where('store_id', '=', parseInt(storeId))
            .orderBy('created_at', 'desc')
            .execute();
        res.json(items);
    }
    catch (error) {
        console.error('[PRODUCTS] Error fetching looking for items:', error);
        res.status(500).json({ message: 'Failed to fetch looking for items' });
    }
});
// GET - Get "Looking For" items for current user across all stores
router.get('/looking-for/user/:userId', async (req, res) => {
    const { userId } = req.params;
    console.log(`[Looking For] Fetching items for user ${userId}`);
    try {
        const items = await db
            .selectFrom('MainHubUpgradeV001ForLookingFor')
            .selectAll()
            .where('user_id', '=', parseInt(userId))
            .orderBy('created_at', 'desc')
            .execute();
        res.json(items);
    }
    catch (error) {
        console.error('[PRODUCTS] Error fetching user looking for items:', error);
        res.status(500).json({ message: 'Failed to fetch user looking for items' });
    }
});
// DELETE - Remove item from "Looking For"
router.delete('/looking-for/:itemId', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    const { itemId } = req.params;
    console.log(`[Looking For] User ${req.user.userId} deleting item ${itemId}`);
    try {
        const item = await db
            .selectFrom('MainHubUpgradeV001ForLookingFor')
            .selectAll()
            .where('id', '=', parseInt(itemId))
            .executeTakeFirst();
        if (!item || item.user_id !== req.user.userId) {
            res.status(403).json({ message: 'You do not own this item' });
            return;
        }
        await db
            .deleteFrom('MainHubUpgradeV001ForLookingFor')
            .where('id', '=', parseInt(itemId))
            .execute();
        res.json({ message: 'Item removed from looking for' });
    }
    catch (error) {
        console.error('[PRODUCTS] Error removing from looking for:', error);
        res.status(500).json({ message: 'Failed to remove item' });
    }
});
// GET - All products (for HIGH-HIGH-HIGH admin viewing)
router.get('/admin/all', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    try {
        // Only HIGH-HIGH-HIGH admins can see all products
        const user = await db
            .selectFrom('users')
            .selectAll()
            .where('id', '=', req.user.userId)
            .executeTakeFirst();
        if (!user || user.is_high_high_high_admin !== 1) {
            res.status(403).json({ message: 'Only HIGH-HIGH-HIGH admins can view all products' });
            return;
        }
        // Get ALL products from ALL sources, with creator info
        const products = await db
            .selectFrom('MainHubUpgradeV001ForProducts')
            .leftJoin('users', 'MainHubUpgradeV001ForProducts.user_id', 'users.id')
            .selectAll('MainHubUpgradeV001ForProducts')
            .select('users.username as creator_username')
            .where('MainHubUpgradeV001ForProducts.is_in_trash', '=', 0)
            .orderBy('MainHubUpgradeV001ForProducts.created_at', 'desc')
            .execute();
        res.json(products);
    }
    catch (error) {
        console.error('[PRODUCTS] Error fetching admin products:', error);
        res.status(500).json({ message: 'Failed to fetch products' });
    }
});
// GET - Get products by high-high admin user (different from regular user products)
router.get('/high-high-admin/:userId', authenticate, async (req, res) => {
    const { userId } = req.params;
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    try {
        // 21.002: the person asking must be a high-high or high-high-high admin.
        const asker = await db.selectFrom('users')
            .select(['is_high_high_admin', 'is_high_high_high_admin', 'is_limited_admin'])
            .where('id', '=', req.user.userId).executeTakeFirst();
        // 22.034: a limited high-high admin (uA) is not let in here either.
        if (!asker || ((asker.is_high_high_admin !== 1 || Number(asker.is_limited_admin) === 1) && asker.is_high_high_high_admin !== 1)) {
            res.status(403).json({ message: 'Admins only', error: 'Admins only' });
            return;
        }
        // Verify user is high-high admin
        const user = await db
            .selectFrom('users')
            .selectAll()
            .where('id', '=', parseInt(userId))
            .executeTakeFirst();
        if (!user || user.is_high_high_admin !== 1) {
            res.status(400).json({ message: 'User is not a high-high admin' });
            return;
        }
        // Fetch all products added by this high-high admin across all stores
        const products = await db
            .selectFrom('MainHubUpgradeV001ForProducts')
            .selectAll()
            .where('store_type', '=', 'store')
            .where('is_in_trash', '=', 0)
            .orderBy('id', 'desc')
            .execute();
        res.json(products);
    }
    catch (error) {
        console.error('[PRODUCTS] Error fetching high-high admin products:', error);
        res.status(500).json({ message: 'Failed to fetch products' });
    }
});
// DELETE - Delete product as HIGH-HIGH-HIGH admin
router.delete('/admin/:productId', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    const { productId } = req.params;
    try {
        // Check if user is HIGH-HIGH-HIGH admin
        const user = await db
            .selectFrom('users')
            .selectAll()
            .where('id', '=', req.user.userId)
            .executeTakeFirst();
        if (!user || user.is_high_high_high_admin !== 1) {
            res.status(403).json({ message: 'Only HIGH-HIGH-HIGH admins can delete products' });
            return;
        }
        const product = await db
            .selectFrom('MainHubUpgradeV001ForProducts')
            .selectAll()
            .where('id', '=', parseInt(productId))
            .executeTakeFirst();
        if (!product) {
            res.status(404).json({ message: 'Product not found' });
            return;
        }
        // Move to trash
        await db
            .updateTable('MainHubUpgradeV001ForProducts')
            .set({ is_in_trash: 1 })
            .where('id', '=', parseInt(productId))
            .execute();
        // 21.007 (Salem L): an admin delete removes the product from WooCommerce (to WooCommerce's trash, where it can still be
        // restored for 30 days) and frees its SKU for someone else.
        const oldSku = normalizeSku(product.sku_id);
        const oldWcId = product.wc_product_id ?? null;
        await db.updateTable('MainHubUpgradeV001ForProducts').set({ sku_id: null, woo_status: 'deleted' }).where('id', '=', parseInt(productId)).execute();
        pushLater(() => pushProductStatus(parseInt(productId), 'delete', oldWcId, oldSku || null));
        res.json({ message: 'Product deleted' });
    }
    catch (error) {
        console.error('[PRODUCTS] Error deleting product:', error);
        res.status(500).json({ message: 'Failed to delete product' });
    }
});
// DELETE - Delete user store and all its products (cascade delete)
router.delete('/user-stores/:userStoreId', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    const { userStoreId } = req.params;
    const parsedStoreId = parseInt(userStoreId);
    try {
        console.log(`[PRODUCTS] User ${req.user.userId} deleting uStore ${parsedStoreId}`);
        // Verify the user store exists and belongs to the user
        const userStore = await db
            .selectFrom('user_stores')
            .selectAll()
            .where('id', '=', parsedStoreId)
            .where('user_id', '=', req.user.userId)
            .executeTakeFirst();
        if (!userStore) {
            res.status(404).json({ message: 'User store not found or does not belong to you' });
            return;
        }
        // Get all products in this uStore
        const productsInStore = await db
            .selectFrom('MainHubUpgradeV001ForProducts')
            .selectAll()
            .where('user_store_id', '=', parsedStoreId)
            .where('is_in_trash', '=', 0)
            .execute();
        console.log(`[PRODUCTS] Found ${productsInStore.length} products in uStore ${parsedStoreId}`);
        // Soft delete all products (move to trash)
        if (productsInStore.length > 0) {
            await db
                .updateTable('MainHubUpgradeV001ForProducts')
                .set({ is_in_trash: 1 })
                .where('user_store_id', '=', parsedStoreId)
                .execute();
            // Create trash records for each product
            for (const product of productsInStore) {
                await db
                    .insertInto('MainHubUpgradeV001ForProductTrash')
                    .values({
                    product_id: product.id,
                    user_id: req.user.userId,
                })
                    .execute();
            }
            console.log(`[PRODUCTS] âœ… Moved ${productsInStore.length} products to trash`);
            for (const product of productsInStore)
                pushLater(() => pushProductStatus(product.id, 'trash')); // 21.007
        }
        // Delete the user store
        await db
            .deleteFrom('user_stores')
            .where('id', '=', parsedStoreId)
            .execute();
        console.log(`[PRODUCTS] âœ… User store ${parsedStoreId} deleted successfully by user ${req.user.userId}`);
        res.status(200).json({
            message: 'User store and all its products have been deleted',
            storeId: parsedStoreId,
            productsDeleted: productsInStore.length,
        });
    }
    catch (error) {
        console.error('[PRODUCTS] âŒ Error deleting user store:', error);
        res.status(500).json({
            message: 'Failed to delete user store',
            error: error instanceof Error ? error.message : 'Unknown error',
        });
    }
});
// 21.002: the old PUT /products/:productId/user-store had no sign-in check at
// all (anyone could move any product). It was removed; the signed-in
// PUT /:productId/user-store further down does the same job safely.
// Get all user stores with their products (for quadrants page 10+)
router.get('/user-stores/all', async (req, res) => {
    try {
        const stores = await db
            .selectFrom('user_stores')
            // 22.004 (Quest 71): trashed and admin-deleted products are no longer listed here.
            .leftJoin('MainHubUpgradeV001ForProducts', join => join.onRef('user_stores.id', '=', 'MainHubUpgradeV001ForProducts.user_store_id')
            .on('MainHubUpgradeV001ForProducts.is_in_trash', '=', 0))
            .selectAll('user_stores')
            .select([
            'MainHubUpgradeV001ForProducts.id as product_id',
            'MainHubUpgradeV001ForProducts.name as product_name',
            'MainHubUpgradeV001ForProducts.price',
            'MainHubUpgradeV001ForProducts.image_url',
            'MainHubUpgradeV001ForProducts.description as product_description',
        ])
            .orderBy('user_stores.created_at', 'desc')
            .execute();
        // Transform flat results into nested structure
        const storesMap = new Map();
        stores.forEach(row => {
            if (!storesMap.has(row.id)) {
                storesMap.set(row.id, {
                    id: row.id,
                    user_id: row.user_id,
                    name: row.name,
                    subtitle: row.subtitle,
                    description: row.description,
                    badge_url: row.badge_url,
                    banner_url: row.banner_url,
                    created_at: row.created_at,
                    products: [],
                });
            }
            if (row.product_id) {
                storesMap.get(row.id).products.push({
                    id: row.product_id,
                    name: row.product_name,
                    price: row.price,
                    image_url: row.image_url,
                    description: row.product_description,
                });
            }
        });
        res.json(Array.from(storesMap.values()));
    }
    catch (error) {
        console.error('Error fetching user stores:', error);
        res.status(500).json({ error: 'Failed to fetch user stores' });
    }
});
// PUT - Assign product to user store (with full error handling & authentication)
router.put('/:productId/user-store', authenticate, async (req, res) => {
    if (!req.user) {
        console.log('[PRODUCTS] PUT user-store: No authenticated user');
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    const { productId } = req.params;
    const { userStoreId } = req.body;
    console.log(`[PRODUCTS] PUT /:productId/user-store called: productId=${productId}, userStoreId=${userStoreId}, userId=${req.user.userId}`);
    // Validate productId is a number
    const parsedProductId = parseInt(productId);
    if (isNaN(parsedProductId)) {
        console.log('[PRODUCTS] Invalid productId:', productId);
        res.status(400).json({ message: 'Invalid product ID' });
        return;
    }
    try {
        const product = await db
            .selectFrom('MainHubUpgradeV001ForProducts')
            .selectAll()
            .where('id', '=', parsedProductId)
            .executeTakeFirst();
        if (!product) {
            console.log(`[PRODUCTS] Product ${parsedProductId} not found`);
            res.status(404).json({ message: 'Product not found' });
            return;
        }
        // Check if user owns the product
        if (product.user_id !== req.user.userId) {
            console.log(`[PRODUCTS] User ${req.user.userId} does not own product ${parsedProductId} (owner: ${product.user_id})`);
            res.status(403).json({ message: 'You do not own this product' });
            return;
        }
        // Verify the user store exists and belongs to the user (if userStoreId is provided)
        if (userStoreId) {
            const parsedStoreId = parseInt(userStoreId);
            if (isNaN(parsedStoreId)) {
                console.log('[PRODUCTS] Invalid userStoreId:', userStoreId);
                res.status(400).json({ message: 'Invalid user store ID' });
                return;
            }
            const userStore = await db
                .selectFrom('user_stores')
                .selectAll()
                .where('id', '=', parsedStoreId)
                .where('user_id', '=', req.user.userId)
                .executeTakeFirst();
            if (!userStore) {
                console.log(`[PRODUCTS] User store ${parsedStoreId} not found for user ${req.user.userId}`);
                res.status(404).json({ message: 'User store not found or does not belong to you' });
                return;
            }
            console.log(`[PRODUCTS] Verified user store ${parsedStoreId} belongs to user ${req.user.userId}`);
        }
        // Update product with user store assignment
        const updatePayload = {};
        if (userStoreId) {
            updatePayload.user_store_id = parseInt(userStoreId);
        }
        else {
            updatePayload.user_store_id = null;
        }
        await db
            .updateTable('MainHubUpgradeV001ForProducts')
            .set(updatePayload)
            .where('id', '=', parsedProductId)
            .execute();
        console.log(`[PRODUCTS] âœ… Product ${parsedProductId} assigned to user store ${userStoreId || 'null'} by user ${req.user.userId}`);
        res.status(200).json({
            message: 'Product updated successfully',
            productId: parsedProductId,
            userStoreId: userStoreId ? parseInt(userStoreId) : null
        });
    }
    catch (error) {
        console.error('[PRODUCTS] âŒ Error updating product user store:', error);
        res.status(500).json({
            message: 'Failed to update product',
            error: error instanceof Error ? error.message : 'Unknown error'
        });
    }
});
router.get('/stores/all/with-products', async (req, res) => {
    try {
        console.log('[PRODUCTS] Fetching all user stores with their products');
        // Get all user stores with their associated products
        const stores = await db
            .selectFrom('user_stores')
            .leftJoin('MainHubUpgradeV001ForProducts', 'user_stores.id', 'MainHubUpgradeV001ForProducts.user_store_id')
            .leftJoin('users', 'user_stores.user_id', 'users.id')
            .select([
            'user_stores.id',
            'user_stores.user_id',
            'user_stores.name',
            'user_stores.subtitle',
            'user_stores.description',
            'user_stores.badge_url',
            'user_stores.banner_url',
            'user_stores.created_at',
            'MainHubUpgradeV001ForProducts.id as product_id',
            'MainHubUpgradeV001ForProducts.name as product_name',
            'MainHubUpgradeV001ForProducts.price',
            'MainHubUpgradeV001ForProducts.image_url',
            'MainHubUpgradeV001ForProducts.description as product_description',
            'MainHubUpgradeV001ForProducts.subtitle as product_subtitle',
            'users.username as store_owner_username',
        ])
            .where('MainHubUpgradeV001ForProducts.is_in_trash', '=', 0)
            .orderBy('user_stores.created_at', 'desc')
            .execute();
        // Transform flat results into nested structure
        const storesMap = new Map();
        stores.forEach(row => {
            if (!storesMap.has(row.id)) {
                storesMap.set(row.id, {
                    id: row.id,
                    name: row.name,
                    subtitle: row.subtitle,
                    description: row.description,
                    badge_url: row.badge_url,
                    banner_url: row.banner_url,
                    user_id: row.user_id,
                    store_owner_username: row.store_owner_username,
                    created_at: row.created_at,
                    products: [],
                });
            }
            if (row.product_id) {
                storesMap.get(row.id).products.push({
                    id: row.product_id,
                    name: row.product_name,
                    price: row.price,
                    image_url: row.image_url,
                    description: row.product_description,
                    subtitle: row.product_subtitle,
                });
            }
        });
        const result = Array.from(storesMap.values());
        console.log(`[PRODUCTS] âœ… Fetched ${result.length} user stores with products`);
        res.json(result);
    }
    catch (error) {
        console.error('[PRODUCTS] âŒ Error fetching user stores:', error);
        res.status(500).json({ message: 'Failed to fetch user stores' });
    }
});
// GET - Get user's custom stores (PUBLIC - anyone can view any user's stores)
// This is used in the Friend Profile Modal to display friend's products
router.get('/user/:userId/stores', async (req, res) => {
    const { userId } = req.params;
    const parsedUserId = parseInt(userId);
    try {
        console.log(`[PRODUCTS] Fetching stores for user ${parsedUserId} (PUBLIC endpoint)`);
        // Fetch stores for ANY user (public endpoint - no authentication required)
        const stores = await db
            .selectFrom('user_stores as us')
            .leftJoin('MainHubUpgradeV001ForProducts as p', 'us.id', 'p.user_store_id')
            .selectAll('us')
            .select([
            'p.id as product_id',
            'p.name as product_name',
            'p.price as product_price',
            'p.image_url as product_image_url',
            'p.description as product_description',
            'p.subtitle as product_subtitle',
            'p.payment_method as product_payment_method',
            'p.payment_url as product_payment_url',
        ])
            .where('us.user_id', '=', parsedUserId)
            .where('p.is_in_trash', '=', 0)
            .orderBy('us.created_at', 'desc')
            .orderBy('p.created_at', 'desc')
            .execute();
        console.log(`[PRODUCTS] âœ… Fetched ${stores.length} records for user ${parsedUserId}`);
        // Transform flat results into nested structure: uStore â†’ products
        const storesMap = new Map();
        stores.forEach(row => {
            if (!storesMap.has(row.id)) {
                storesMap.set(row.id, {
                    id: row.id,
                    user_id: row.user_id,
                    name: row.name,
                    subtitle: row.subtitle,
                    description: row.description,
                    badge_url: row.badge_url,
                    banner_url: row.banner_url,
                    created_at: row.created_at,
                    products: [],
                });
            }
            if (row.product_id) {
                storesMap.get(row.id).products.push({
                    id: row.product_id,
                    name: row.product_name,
                    price: row.product_price,
                    image_url: row.product_image_url,
                    description: row.product_description,
                    subtitle: row.product_subtitle,
                    payment_method: row.product_payment_method,
                    payment_url: row.product_payment_url,
                });
            }
        });
        const result = Array.from(storesMap.values());
        res.json(result);
    }
    catch (error) {
        console.error('[PRODUCTS] âŒ Error fetching user stores:', error);
        res.status(500).json({ message: 'Failed to fetch user stores' });
    }
});
// POST - Create a new user store (for regular users adding from Add Product modal)
router.post('/user/:userId/stores', authenticate, async (req, res) => {
    const { userId } = req.params;
    const parsedUserId = parseInt(userId);
    // Verify the user is creating stores for themselves only
    if (parsedUserId !== req.user?.userId) {
        console.log(`[PRODUCTS] User ${req.user?.userId} tried to create store for user ${parsedUserId}`);
        res.status(403).json({ message: 'You can only create stores for yourself' });
        return;
    }
    const { name, subtitle, description } = req.body;
    // Validate required field
    if (!name || !name.trim()) {
        console.log('[PRODUCTS] Store creation failed: name is required');
        res.status(400).json({ message: 'Store name is required' });
        return;
    }
    try {
        console.log(`[PRODUCTS] Creating new store for user ${parsedUserId}: "${name}"`);
        // Check if user exists and is not blocked
        const user = await db
            .selectFrom('users')
            .selectAll()
            .where('id', '=', parsedUserId)
            .executeTakeFirst();
        if (!user) {
            console.log(`[PRODUCTS] User ${parsedUserId} not found`);
            res.status(404).json({ message: 'User not found' });
            return;
        }
        if (user.is_blocked) {
            console.log(`[PRODUCTS] User ${parsedUserId} is blocked, cannot create store`);
            res.status(403).json({ message: 'Your account is blocked' });
            return;
        }
        // Handle badge image upload (for default image of when user creates a store? of that yes? maybe more too?)
        let badgeUrl = '/defaultUminionUassets/defaultUminionUbadge.png';
        if (req.files && req.files.badgeImage) {
            await ensureUploadDir();
            const uploadedFile = req.files.badgeImage;
            const uploadsDir = path.join(dataDirectory, 'uploads', 'store-images');
            await fs.mkdir(uploadsDir, { recursive: true });
            const stored = await storeUploadedPicture(uploadedFile, uploadsDir, `badge-${parsedUserId}-${Date.now()}`);
            if ('error' in stored) {
                res.status(400).json({ message: stored.error, error: stored.error });
                return;
            }
            badgeUrl = `/data/uploads/store-images/${stored.fileName}`;
            console.log('[PRODUCTS] Badge image uploaded:', badgeUrl);
        }
        // Handle banner image upload
        let bannerUrl = '/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg';
        if (req.files && req.files.bannerImage) {
            await ensureUploadDir();
            const uploadedFile = req.files.bannerImage;
            const uploadsDir = path.join(dataDirectory, 'uploads', 'store-images');
            await fs.mkdir(uploadsDir, { recursive: true });
            const stored = await storeUploadedPicture(uploadedFile, uploadsDir, `banner-${parsedUserId}-${Date.now()}`);
            if ('error' in stored) {
                res.status(400).json({ message: stored.error, error: stored.error });
                return;
            }
            bannerUrl = `/data/uploads/store-images/${stored.fileName}`;
            console.log('[PRODUCTS] Banner image uploaded:', bannerUrl);
        }
        // NEW: Check uStore limit for NEW users (is_new_user = 1)
        if (user.is_new_user === 1) {
            const storeCount = await db
                .selectFrom('user_stores')
                .select(db.fn.count('id').as('count'))
                .where('user_id', '=', parsedUserId)
                .executeTakeFirst();
            const currentCount = storeCount?.count || 0;
            const MAX_STORES_FOR_NEW_USERS = 7;
            if (currentCount >= MAX_STORES_FOR_NEW_USERS) {
                console.log(`[PRODUCTS] NEW USER ${parsedUserId} has reached max uStore limit (${MAX_STORES_FOR_NEW_USERS})`);
                res.status(403).json({
                    message: `New users can only create a maximum of ${MAX_STORES_FOR_NEW_USERS} stores. You have reached the limit.`,
                    current: currentCount,
                    max: MAX_STORES_FOR_NEW_USERS
                });
                return;
            }
            console.log(`[PRODUCTS] NEW USER ${parsedUserId} store count: ${currentCount}/${MAX_STORES_FOR_NEW_USERS}`);
        }
        // Create the user store
        const newStore = await db
            .insertInto('user_stores')
            .values({
            user_id: parsedUserId,
            name: name.trim(),
            subtitle: subtitle && subtitle.trim() ? subtitle.trim() : null,
            description: description && description.trim() ? description.trim() : null,
            badge_url: badgeUrl,
            banner_url: bannerUrl,
        })
            .returning(['id', 'user_id', 'name', 'subtitle', 'description', 'created_at'])
            .executeTakeFirstOrThrow();
        console.log(`[PRODUCTS] âœ… Store created successfully: ID=${newStore.id}, name="${newStore.name}", user=${parsedUserId}`);
        res.status(201).json({
            id: newStore.id,
            user_id: newStore.user_id,
            name: newStore.name,
            subtitle: newStore.subtitle,
            description: newStore.description,
            created_at: newStore.created_at,
            message: 'Store created successfully',
        });
    }
    catch (error) {
        console.error('[PRODUCTS] âŒ Error creating store:', error);
        res.status(500).json({
            message: 'Failed to create store',
            error: error instanceof Error ? error.message : 'Unknown error'
        });
    }
});
// GET - Get friends' products for Friends' Stores quadrant
// NEW: Restructured to show uStore hierarchy (friend â†’ uStore â†’ products)
router.get('/friends/stores/all', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    try {
        console.log(`[FRIENDS STORES] Fetching friends' uStores and products for user ${req.user.userId}`);
        // Get all friends of the logged-in user
        const friendships = await db
            .selectFrom('friends')
            .selectAll()
            .where((eb) => eb.or([
            eb('user_id1', '=', req.user.userId),
            eb('user_id2', '=', req.user.userId)
        ]))
            .where('status', '=', 'accepted')
            .execute();
        console.log(`[FRIENDS STORES] Found ${friendships.length} friendships`);
        // Extract friend IDs
        const friendIds = friendships.map(f => f.user_id1 === req.user.userId ? f.user_id2 : f.user_id1);
        if (friendIds.length === 0) {
            console.log(`[FRIENDS STORES] No friends found`);
            res.json([]);
            return;
        }
        // NEW: Query uStores and their products separately
        const friendsUStoresData = await db
            .selectFrom('user_stores as us')
            .leftJoin('MainHubUpgradeV001ForProducts as p', 'us.id', 'p.user_store_id')
            .leftJoin('users as u', 'us.user_id', 'u.id')
            .select([
            'us.id',
            'us.user_id',
            'us.name',
            'us.subtitle',
            'us.description',
            'us.badge_url',
            'us.banner_url',
            'us.created_at',
            'u.id as friend_id',
            'u.username as friend_username',
            'u.profile_image_url as friend_profile_image_url',
            'p.id as product_id',
            'p.name as product_name',
            'p.price as product_price',
            'p.image_url as product_image_url',
            'p.description as product_description',
            'p.subtitle as product_subtitle',
            'p.payment_method as product_payment_method',
            'p.payment_url as product_payment_url',
        ])
            .where('us.user_id', 'in', friendIds)
            .where('p.is_in_trash', '=', 0)
            .orderBy('u.username')
            .orderBy('us.created_at', 'desc')
            .orderBy('p.created_at', 'desc')
            .execute();
        console.log(`[FRIENDS STORES] Fetched ${friendsUStoresData.length} records from friends' uStores`);
        // Transform flat results into hierarchical structure: friend â†’ uStore â†’ products
        const friendsMap = new Map();
        friendsUStoresData.forEach(row => {
            // Create friend entry if not exists
            if (!friendsMap.has(row.friend_id)) {
                friendsMap.set(row.friend_id, {
                    friend_id: row.friend_id,
                    friend_username: row.friend_username,
                    friend_profile_image_url: row.friend_profile_image_url,
                    uStores: new Map(), // uStore ID â†’ uStore data
                });
            }
            const friend = friendsMap.get(row.friend_id);
            // Create uStore entry if not exists
            if (!friend.uStores.has(row.id)) {
                friend.uStores.set(row.id, {
                    id: row.id,
                    name: row.name,
                    badge_url: row.badge_url,
                    banner_url: row.banner_url,
                    products: [],
                });
            }
            // Add product to uStore
            if (row.product_id) {
                friend.uStores.get(row.id).products.push({
                    id: row.product_id,
                    name: row.product_name,
                    price: row.product_price,
                    image_url: row.product_image_url,
                    description: row.product_description,
                    subtitle: row.product_subtitle,
                    payment_method: row.product_payment_method,
                    payment_url: row.product_payment_url,
                });
            }
        });
        // Convert Maps to arrays for JSON response
        const result = Array.from(friendsMap.values()).map(friend => ({
            friend_id: friend.friend_id,
            friend_username: friend.friend_username,
            friend_profile_image_url: friend.friend_profile_image_url,
            uStores: Array.from(friend.uStores.values()),
        }));
        console.log(`[FRIENDS STORES] âœ… Fetched ${result.length} friends with hierarchical uStore structure`);
        res.json(result);
    }
    catch (error) {
        console.error('[FRIENDS STORES] âŒ Error fetching friends products:', error);
        res.status(500).json({ message: 'Failed to fetch friends products' });
    }
});
// PUT - Update uStore badge or banner image
router.put('/user-stores/:userStoreId/:imageType', authenticate, async (req, res) => {
    if (!req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    const { userStoreId, imageType } = req.params;
    const parsedStoreId = parseInt(userStoreId);
    if (imageType !== 'badge' && imageType !== 'banner') {
        res.status(400).json({ message: 'imageType must be "badge" or "banner"' });
        return;
    }
    try {
        // Verify the user store exists and belongs to the user
        const userStore = await db
            .selectFrom('user_stores')
            .selectAll()
            .where('id', '=', parsedStoreId)
            .where('user_id', '=', req.user.userId)
            .executeTakeFirst();
        if (!userStore) {
            res.status(404).json({ message: 'User store not found or does not belong to you' });
            return;
        }
        // Check if file was uploaded
        const files = req.files;
        if (!files || !files.file) {
            res.status(400).json({ message: 'No file uploaded' });
            return;
        }
        const uploadedFile = files.file;
        // Validate file type
        const validMimes = ['image/jpeg', 'image/jpg', 'image/png'];
        if (!validMimes.includes(uploadedFile.mimetype)) {
            res.status(400).json({ message: 'Only JPG, JPEG, and PNG files are allowed' });
            return;
        }
        // Validate file size (max 5MB)
        if (uploadedFile.size > 5 * 1024 * 1024) {
            res.status(400).json({ message: 'File size must be less than 5MB' });
            return;
        }
        // Create uploads directory
        const uploadsDir = path.join(dataDirectory, 'uploads', 'store-images');
        await fs.mkdir(uploadsDir, { recursive: true });
        // Generate filename
        const stored = await storeUploadedPicture(uploadedFile, uploadsDir, `${userStoreId}-${imageType}-${Date.now()}`);
        if ('error' in stored) {
            res.status(400).json({ message: stored.error, error: stored.error });
            return;
        }
        const imageUrl = `/data/uploads/store-images/${stored.fileName}`;
        console.log(`[PRODUCTS] âœ… Store ${imageType} uploaded: ${imageUrl}`);
        // Update database
        const updateData = {};
        updateData[`${imageType}_url`] = imageUrl;
        await db
            .updateTable('user_stores')
            .set(updateData)
            .where('id', '=', parsedStoreId)
            .execute();
        console.log(`[PRODUCTS] âœ… User store ${userStoreId} ${imageType} updated in database`);
        res.status(200).json({
            message: `${imageType} updated successfully`,
            imageUrl,
            userStoreId: parsedStoreId,
        });
    }
    catch (error) {
        console.error(`[PRODUCTS] Error updating ${imageType}:`, error);
        res.status(500).json({
            message: `Failed to update ${imageType}`,
            error: error instanceof Error ? error.message : 'Unknown error',
        });
    }
});
export default router;
//# sourceMappingURL=products.js.map