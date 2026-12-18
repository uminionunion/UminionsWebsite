import { Router } from 'express';
import { db } from './db.js';
import { requireAuth, readTokenUser } from './auth-middleware.js';
import { makeRateLimiter } from './request-guards.js';
import { noteMillionPixel } from './million-pixel-stats.js'; // 22.038: Traffic page 20
// README 21.010 (V3.06, Salem P + XX): PixelTickets are bought in the WooCommerce store (products with SKU PIXELTICKETS-<N> or the
// meta _uhub_pixeltickets, or, 22.037, a WooCommerce-made product named "… = N PixelTickets") and land in the buyer's inventory
// (store/orders.ts). New accounts start with 0 (was 1000). The first 300 accounts got 1 each (21.010); 22.037 took that back until Salem
// has tested (scripts/init-sweep-batches.cjs; Quest 153 brings it back). Every change of a ticket balance is written to PixelTicketLedger.
// The board stays closed to everyone but user id 1 until user 1 opens it (Admin Hub → Store → Million-Pixel), which is Quest 17's
// last step. The literal `userId !== 1` check stays (CLAUDE.md rule); the switch only adds a way to open it, default closed.
const OPEN_KEY = 'million_pixel_open';
async function boardOpen() {
    const row = await db.selectFrom('SecretSettings').select('value').where('key', '=', OPEN_KEY).executeTakeFirst();
    return row?.value === 'yes';
}
// 22.042 (Salem): the same switch opens TheGardenBux too (both buttons for everyone at once); gardenbux.ts reads either key.
const GARDENBUX_OPEN_KEY = 'gardenbux_open';
const openAnswerLimit = makeRateLimiter(120, 60000);
const changeBurst = makeRateLimiter(10, 10000); // 10 changes in 10 seconds
const changePerHour = makeRateLimiter(600, 3600000);
const router = Router();
const costs = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512];
const isHexColor = (color) => /^#[0-9a-fA-F]{6}$/.test(color);
async function ensureInventory(userId) {
    let inventory = await db.selectFrom('MillionPixelUserTickets').selectAll().where('user_id', '=', userId).executeTakeFirst();
    if (!inventory) {
        inventory = await db.insertInto('MillionPixelUserTickets').values({ user_id: userId, total_pixeltickets: 0 }).returningAll().executeTakeFirstOrThrow();
    }
    return inventory;
}
router.get('/api/million-pixel/inventory', requireAuth, async (req, res) => {
    try {
        const inventory = await ensureInventory(req.user.userId);
        // 21.010: the PixelTickets packs for sale (from the WooCommerce catalog copy), so the uHub can offer "Buy PixelTickets".
        const packs = await db.selectFrom('WooProducts').select(['wc_id', 'parent_id', 'name', 'price', 'pixeltickets', 'permalink', 'sku'])
            .where('pixeltickets', '>', 0).where('purchasable', '=', 1).where('missing_since', 'is', null)
            .where('status', '=', 'publish') // 22.043: a cash stack now pays straight away, so a draft or trashed pack is never offered
            .orderBy('pixeltickets').execute();
        res.json({ inventory, packs, open: req.user.userId === 1 || await boardOpen() });
    }
    catch (error) {
        console.error('[MILLION_PIXEL] Failed to load inventory:', error);
        res.status(500).json({ error: 'Failed to load inventory' });
    }
});
router.get('/api/million-pixel/pixels', async (req, res) => {
    try {
        const historyPage = Number(req.query.historyPage || 0);
        if (historyPage >= 1 && historyPage <= 10) {
            const pixels = await db.selectFrom('MillionPixelHistory').select(['pixel_x as x', 'pixel_y as y', 'color', 'change_number']).where('change_number', '=', historyPage).execute();
            return res.json({ pixels });
        }
        const pixels = await db.selectFrom('MillionPixels').selectAll().execute();
        res.json({ pixels });
    }
    catch (error) {
        console.error('[MILLION_PIXEL] Failed to load pixels:', error);
        res.status(500).json({ error: 'Failed to load pixels' });
    }
});
// 22.038 (Salem): the popup says whether the pixel is empty or taken, what painting it costs, which layer that would be, and shows
// the colours already under it (layers 1–10). `mine` = the last coat is the asking member's own.
router.get('/api/million-pixel/pixels/:x/:y', async (req, res) => {
    try {
        const x = Number(req.params.x);
        const y = Number(req.params.y);
        if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x > 999 || y < 0 || y > 999)
            return res.status(400).json({ error: 'Invalid pixel coordinates' });
        const pixel = await db.selectFrom('MillionPixels').selectAll().where('x', '=', x).where('y', '=', y).executeTakeFirst();
        const changeCount = pixel?.change_count || 0;
        const layers = changeCount ? await db.selectFrom('MillionPixelHistory').select(['change_number as layer', 'color', 'changed_at'])
            .where('pixel_x', '=', x).where('pixel_y', '=', y).orderBy('change_number').execute() : [];
        const viewer = readTokenUser(req.cookies?.token);
        const locked = changeCount >= 10;
        noteMillionPixel(locked ? 'look_locked' : changeCount ? 'look_taken' : 'look_empty');
        noteMillionPixel('look');
        res.json({
            pixel: pixel ? { x, y, color: pixel.color, change_count: changeCount, next_cost_tickets: pixel.next_cost_tickets, last_changed_at: pixel.last_changed_at }
                : { x, y, color: '#ffffff', change_count: 0, next_cost_tickets: 1 },
            nextCost: locked ? null : costs[changeCount],
            empty: changeCount === 0, locked, nextLayer: locked ? null : changeCount + 1, maxLayers: 10, layers,
            mine: Boolean(viewer && pixel?.last_changed_by === viewer.userId),
        });
    }
    catch (error) {
        console.error('[MILLION_PIXEL] Failed to load pixel:', error);
        res.status(500).json({ error: 'Failed to load pixel' });
    }
});
router.post('/api/million-pixel/pixels/:x/:y/change', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        // Million-Pixel is disabled for everyone except user ID 1 until Stripe/WooCommerce is finished.
        if (userId !== 1 && !(await boardOpen())) {
            noteMillionPixel('refused_closed');
            return res.status(403).json({ error: 'Million-Pixel is not yet available.' });
        }
        if (!changeBurst(String(userId)) || !changePerHour(String(userId))) {
            noteMillionPixel('refused_fast');
            return res.status(429).json({ error: 'Slow down a little, then try again.' });
        }
        const x = Number(req.params.x);
        const y = Number(req.params.y);
        const color = String(req.body.color || '');
        if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x > 999 || y < 0 || y > 999) {
            noteMillionPixel('refused_bad');
            return res.status(400).json({ error: 'Invalid pixel coordinates' });
        }
        if (!isHexColor(color)) {
            noteMillionPixel('refused_bad');
            return res.status(400).json({ error: 'Invalid hex color' });
        }
        const result = await db.transaction().execute(async (trx) => {
            let inventory = await trx.selectFrom('MillionPixelUserTickets').selectAll().where('user_id', '=', userId).executeTakeFirst();
            if (!inventory)
                inventory = await trx.insertInto('MillionPixelUserTickets').values({ user_id: userId, total_pixeltickets: 0 }).returningAll().executeTakeFirstOrThrow();
            const existing = await trx.selectFrom('MillionPixels').selectAll().where('x', '=', x).where('y', '=', y).executeTakeFirst();
            const changeCount = existing?.change_count || 0;
            if (changeCount >= 10)
                throw new Error('This pixel has reached maximum changes.');
            const cost = costs[changeCount];
            if (inventory.total_pixeltickets < cost)
                throw new Error(`Insufficient PixelTickets. Need ${cost}, have ${inventory.total_pixeltickets}.`);
            const nextCount = changeCount + 1;
            const nextCost = nextCount >= 10 ? 512 : costs[nextCount];
            const pixel = existing
                ? await trx.updateTable('MillionPixels').set({ color, change_count: nextCount, next_cost_tickets: nextCost, last_changed_by: userId, last_changed_at: new Date().toISOString() }).where('x', '=', x).where('y', '=', y).returningAll().executeTakeFirstOrThrow()
                : await trx.insertInto('MillionPixels').values({ x, y, color, change_count: nextCount, next_cost_tickets: nextCost, last_changed_by: userId, last_changed_at: new Date().toISOString() }).returningAll().executeTakeFirstOrThrow();
            await trx.insertInto('MillionPixelHistory').values({ pixel_x: x, pixel_y: y, change_number: nextCount, color, changed_by_user_id: userId }).execute();
            // 22.044 (Salem A): the permanent paint history (append-only, never edited or deleted): who, which pixel, which layer, what colour,
            // what it covered, what it cost and when. Same transaction: no paint without its log row, and no log row without the paint.
            const painter = await trx.selectFrom('users').select('username').where('id', '=', userId).executeTakeFirst();
            await trx.insertInto('MillionPixelPaintLog').values({ user_id: userId, username: painter?.username ?? null, pixel_x: x, pixel_y: y, layer: nextCount,
                color: color.toLowerCase(), previous_color: existing?.color ? String(existing.color).toLowerCase() : null, tickets_spent: cost, from_history: 0, painted_at: new Date().toISOString() }).execute();
            await trx.updateTable('MillionPixelUserTickets').set({ total_pixeltickets: inventory.total_pixeltickets - cost }).where('user_id', '=', userId).execute();
            await trx.insertInto('PixelTicketLedger').values({ user_id: userId, delta: -cost, reason: `pixel ${x},${y} change ${nextCount}`, ref: `spend:${x}:${y}:${nextCount}`, source: 'spend', balance_after: inventory.total_pixeltickets - cost }).execute(); // "change N" = layer N
            return { pixel, costUsed: cost, newUserTotalTickets: inventory.total_pixeltickets - cost, layer: nextCount, wasEmpty: changeCount === 0, x, y, color: color.toLowerCase() };
        });
        noteMillionPixel('paint');
        noteMillionPixel(result.wasEmpty ? 'paint_empty' : 'paint_layer');
        noteMillionPixel('tickets_spent', result.costUsed);
        res.json(result);
    }
    catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to change pixel';
        noteMillionPixel(message.includes('Insufficient') ? 'refused_tickets' : message.includes('maximum') ? 'refused_locked' : 'refused_bad');
        console.error('[MILLION_PIXEL] Failed to change pixel:', error);
        res.status(message.includes('Insufficient') ? 402 : 400).json({ error: message });
    }
});
// 22.044 (Salem A): user id 1 reads the paint history: every coat, newest first, or one pixel's coats in order (?x=&y=). Read only.
router.get('/api/million-pixel/admin/paint-log', requireAuth, async (req, res) => {
    if (req.user.userId !== 1)
        return res.status(403).json({ error: 'Only user id 1' });
    try {
        const x = req.query.x === undefined ? null : Number(req.query.x);
        const y = req.query.y === undefined ? null : Number(req.query.y);
        const before = Number(req.query.before) || 0;
        let query = db.selectFrom('MillionPixelPaintLog').selectAll();
        if (x !== null || y !== null) {
            if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x > 999 || y < 0 || y > 999)
                return res.status(400).json({ error: 'Invalid pixel coordinates' });
            query = query.where('pixel_x', '=', x).where('pixel_y', '=', y).orderBy('layer').orderBy('id');
        }
        else {
            if (before > 0)
                query = query.where('id', '<', before);
            query = query.orderBy('id', 'desc').limit(200);
        }
        res.set('Cache-Control', 'no-store, private').json({ coats: await query.execute() });
    }
    catch (error) {
        console.error('[MILLION_PIXEL] Failed to read the paint log:', error);
        res.status(500).json({ error: 'Failed to read the paint log' });
    }
});
// 21.010: user id 1 opens or closes the board for everyone (default closed).
router.get('/api/million-pixel/admin/open', requireAuth, async (req, res) => {
    if (req.user.userId !== 1)
        return res.status(403).json({ error: 'Only user id 1' });
    res.json({ open: await boardOpen() });
});
router.put('/api/million-pixel/admin/open', requireAuth, async (req, res) => {
    if (req.user.userId !== 1)
        return res.status(403).json({ error: 'Only user id 1' });
    const value = req.body?.open === true ? 'yes' : 'no';
    const now = new Date().toISOString();
    // 22.042: one switch, both keys (Million-Pixel#23 = button 4 palm tree, TheGardenBux = button 14 bee), in one transaction.
    await db.transaction().execute(async (trx) => {
        for (const key of [OPEN_KEY, GARDENBUX_OPEN_KEY]) {
            await trx.insertInto('SecretSettings').values({ key, value, updated_at: now })
                .onConflict(oc => oc.column('key').doUpdateSet({ value, updated_at: now })).execute();
        }
    });
    console.log(`[MILLION_PIXEL] board + TheGardenBux ${value === 'yes' ? 'opened' : 'closed'} by user 1`);
    res.json({ open: value === 'yes', gardenBux: value === 'yes' });
});
// 22.042 (Salem: "I noticed the palm tree did not turn on for everyone"): the buttons asked nobody whether the switch was on, so
// they stayed greyed for everyone but user id 1. This answer is public (logged out too; it holds only two yes/no values) and the
// uHub reads it to light the palm tree (button 4) and the bee (button 14). The routes themselves still check on every call.
router.get('/api/features-open', async (req, res) => {
    if (!openAnswerLimit(`open:${req.ip}`))
        return res.status(429).json({ error: 'Too many requests' });
    try {
        const rows = await db.selectFrom('SecretSettings').select(['key', 'value']).where('key', 'in', [OPEN_KEY, GARDENBUX_OPEN_KEY]).execute();
        const yes = (key) => rows.some(row => row.key === key && row.value === 'yes');
        const millionPixel = yes(OPEN_KEY);
        res.set('Cache-Control', 'no-store').json({ millionPixel, gardenBux: millionPixel || yes(GARDENBUX_OPEN_KEY) });
    }
    catch (error) {
        console.error('[MILLION_PIXEL] open answer failed:', error);
        res.json({ millionPixel: false, gardenBux: false });
    }
});
export default router;
//# sourceMappingURL=million-pixel.js.map