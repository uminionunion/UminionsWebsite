// UmiMatch#22 API (Quest 62 overhaul, 2026-12-12, README 13.040; how it all works: README section 17).
// The version before the overhaul is in git (commit 6353d179, this same file). What changed and why:
//  - Saving Settings failed for everyone: it wrote `priority_image` (and the map read `lat`/`lng`), columns that never existed.
//    init-data.cjs now adds priority_image, area_lat/area_lng (rough spot only), adult_confirmed_at, terms_accepted_at and read_at.
//  - Location (Quest 32): only the city and a spot rounded to ~1.7 miles are stored; others see the city and a rounded distance.
//  - Discover (Quest 33): mutual gender/interest, both people's distance, random order, 10 at a time, skips come back after 30 days.
//  - Messages (Quest 31): only between matches, live over the existing Socket.IO connection, with unread counts.
//  - Block and report; undo the last swipe; 18+ confirmation and rules before signing up.
//  - Photos (Quest 34, UmiMatch part): checked to really be pictures, stored in uploads/umimatch/, get a small WebP copy,
//    and a replaced or removed photo is deleted (with its WebP copy).
import { Router } from 'express';
import { sql } from 'kysely';
import path from 'path';
import fs from 'fs';
import sharp from 'sharp';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';
import { queuePictureAsset, removePictureAsset, uploadsDirectory } from './picture-assets.js';
import { GENDERS, INTERESTS, PHOTO_SLOTS, REPORT_REASONS, SKIP_COMES_BACK_DAYS, UNDO_MINUTES, DISCOVER_PAGE_SIZE, snapToArea, pickOne, mutualInterest, withinDistance, distanceBetween, roundedDistance, clampDistance, orderedPhotos, discoverOrder, } from './umimatch-rules.js';
const router = Router();
const asString = (value) => Array.isArray(value) ? String(value[0] ?? '') : String(value ?? '');
const asId = (value) => { const n = Number(asString(value)); return Number.isInteger(n) && n > 0 ? n : null; };
const fail = (res, status, error) => res.status(status).json({ error });
// ---------- live updates (Socket.IO) ----------
// Every logged-in socket joins its own room `umimatch:<userId>` (the sign-in check is chat.ts's io.use). New messages,
// matches and unmatches are pushed there, so an open UmiMatch window updates without asking again.
let io = null;
const room = (userId) => `umimatch:${userId}`;
const push = (userId, event, payload) => { io?.to(room(userId)).emit(event, payload); };
export function attachUmiMatchSockets(server) {
    io = server;
    server.on('connection', socket => {
        const userId = socket.user?.userId;
        if (typeof userId === 'number')
            socket.join(room(userId));
    });
}
// ---------- helpers ----------
const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
const PHOTO_FORMATS = new Map([['jpeg', '.jpg'], ['png', '.png'], ['webp', '.webp'], ['gif', '.gif']]);
const PHOTO_FOLDER = 'umimatch';
// Only files UmiMatch itself saved may be deleted: the new folder, or the old naming in the uploads root (before 13.040).
const OWN_PHOTO = /^\/api\/uploads\/(umimatch\/[A-Za-z0-9._-]+|\d+-umimatch-\d-[a-z0-9]+\.[A-Za-z0-9]+)$/;
async function deletePhoto(url) {
    const match = url ? OWN_PHOTO.exec(url) : null;
    if (!match)
        return;
    await fs.promises.rm(path.join(uploadsDirectory(), match[1]), { force: true }).catch(() => { });
    await removePictureAsset(url);
}
/** Checks that the upload really is a picture (not just named like one) and saves it. Returns its address. */
async function savePhoto(userId, file) {
    if (file.size > MAX_PHOTO_BYTES)
        throw new UserError('Each photo must be 20 MB or smaller.');
    if (!/^image\//i.test(file.mimetype || ''))
        throw new UserError('Only pictures can be added (JPG, PNG, WebP or GIF).');
    const source = file.tempFilePath && fs.existsSync(file.tempFilePath) ? file.tempFilePath : file.data;
    let format;
    try {
        format = (await sharp(source, { animated: true }).metadata()).format;
    }
    catch {
        format = undefined;
    }
    const extension = format ? PHOTO_FORMATS.get(format) : undefined;
    if (!extension)
        throw new UserError('That file is not a JPG, PNG, WebP or GIF picture.');
    const fileName = `${userId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}${extension}`;
    const folder = path.join(uploadsDirectory(), PHOTO_FOLDER);
    await fs.promises.mkdir(folder, { recursive: true });
    await file.mv(path.join(folder, fileName));
    const url = `/api/uploads/${PHOTO_FOLDER}/${fileName}`;
    queuePictureAsset(url);
    return url;
}
class UserError extends Error {
}
const loadProfile = (userId) => db.selectFrom('UmiMatchProfiles').selectAll().where('user_id', '=', userId).executeTakeFirst();
const isActive = (p) => !!p && Number(p.is_enrolled) === 1 && !p.deleted_at && !!p.adult_confirmed_at;
async function blockedIds(userId) {
    const rows = await db.selectFrom('UmiMatchBlocks').select(['user_id', 'blocked_user_id'])
        .where(eb => eb.or([eb('user_id', '=', userId), eb('blocked_user_id', '=', userId)])).execute();
    return new Set(rows.map(row => (row.user_id === userId ? row.blocked_user_id : row.user_id)));
}
async function isMatch(a, b) {
    const likes = await db.selectFrom('UmiMatchSwipes').select('user_id')
        .where('action', '=', 'like')
        .where(eb => eb.or([
        eb.and([eb('user_id', '=', a), eb('target_user_id', '=', b)]),
        eb.and([eb('user_id', '=', b), eb('target_user_id', '=', a)]),
    ])).execute();
    return likes.length === 2 && !(await blockedIds(a)).has(b);
}
const betweenUs = (a, b) => (eb) => eb.or([
    eb.and([eb('sender_id', '=', a), eb('receiver_id', '=', b)]),
    eb.and([eb('sender_id', '=', b), eb('receiver_id', '=', a)]),
]);
async function removePair(a, b) {
    await db.deleteFrom('UmiMatchSwipes').where(eb => eb.or([
        eb.and([eb('user_id', '=', a), eb('target_user_id', '=', b)]),
        eb.and([eb('user_id', '=', b), eb('target_user_id', '=', a)]),
    ])).execute();
    await db.deleteFrom('UmiMatchMessages').where(betweenUs(a, b)).execute();
}
/** What another member may see about someone: never their exact (or rough) coordinates, never their settings. */
function publicCard(user, profile, me) {
    return {
        id: user.id,
        username: user.username,
        profile_image_url: user.profile_image_url || null,
        profile: { bio: profile.bio || '', city: profile.city || '', gender: profile.gender || '', photos: orderedPhotos(profile) },
        distance: me ? roundedDistance(distanceBetween(me, profile)) : null,
    };
}
/** The member's own profile, with photo slots and their own rough spot (for the green pin on the map). */
const ownProfile = (p) => p ? { ...p, photos: orderedPhotos(p) } : { is_enrolled: 0, photos: [] };
// ---------- profile ----------
router.get('/api/umimatch/profile', requireAuth, async (req, res) => {
    try {
        // 13.040: no longer creates an empty profile row just for looking (the Settings window asks this for every member).
        res.json({ profile: ownProfile(await loadProfile(req.user.userId)) });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to load profile:', error);
        fail(res, 500, 'Failed to load profile');
    }
});
router.put('/api/umimatch/profile', requireAuth, async (req, res) => {
    const userId = req.user.userId;
    const saved = []; // new photos from this request; deleted again if saving fails part-way
    try {
        const current = await loadProfile(userId);
        if (!isActive(current))
            return fail(res, 403, 'Please sign up for UmiMatch first.');
        const body = req.body || {};
        const updates = {};
        if (body.bio !== undefined)
            updates.bio = asString(body.bio).slice(0, 1000);
        if (body.city !== undefined)
            updates.city = asString(body.city).trim().slice(0, 120);
        if (body.gender !== undefined)
            updates.gender = pickOne(asString(body.gender), GENDERS);
        if (body.interested_in !== undefined)
            updates.interested_in = pickOne(asString(body.interested_in), INTERESTS);
        if (body.max_distance !== undefined)
            updates.max_distance = clampDistance(asString(body.max_distance));
        if (body.lat !== undefined || body.lng !== undefined) {
            const area = snapToArea(asString(body.lat), asString(body.lng));
            if (!area)
                return fail(res, 400, 'That map spot could not be read. Please click the map again.');
            updates.area_lat = area.lat;
            updates.area_lng = area.lng;
        }
        // Photos: slots stay filled from 1 upwards (Salem's spec in umimatch-ui-upgrade.md), so removing one moves the later ones down.
        const slots = Object.fromEntries(PHOTO_SLOTS.map(slot => [slot, current[slot] || null]));
        const toDelete = [];
        const remove = pickOne(asString(body.remove_image), PHOTO_SLOTS);
        let priority = pickOne(asString(body.priority_image ?? current.priority_image), PHOTO_SLOTS) || 'image1';
        const files = (req.files || {});
        for (const slot of PHOTO_SLOTS) {
            const upload = files[slot];
            if (!upload)
                continue;
            const file = Array.isArray(upload) ? upload[0] : upload;
            const url = await savePhoto(userId, file);
            saved.push(url);
            if (slots[slot])
                toDelete.push(slots[slot]);
            slots[slot] = url;
        }
        if (remove && slots[remove]) {
            toDelete.push(slots[remove]);
            slots[remove] = null;
            if (priority === remove)
                priority = 'image1';
        }
        const kept = PHOTO_SLOTS.map(slot => ({ slot, url: slots[slot] })).filter(item => item.url);
        const priorityUrl = slots[priority];
        PHOTO_SLOTS.forEach((slot, index) => { updates[slot] = kept[index]?.url || null; });
        const newPriority = PHOTO_SLOTS[Math.max(0, kept.findIndex(item => item.url === priorityUrl))];
        updates.priority_image = kept.length ? newPriority : 'image1';
        const profile = await db.updateTable('UmiMatchProfiles').set(updates).where('user_id', '=', userId).returningAll().executeTakeFirstOrThrow();
        await Promise.all(toDelete.map(deletePhoto));
        res.json({ profile: ownProfile(profile) });
    }
    catch (error) {
        await Promise.all(saved.map(deletePhoto));
        if (error instanceof UserError)
            return fail(res, 400, error.message);
        console.error('[UMIMATCH] Failed to save profile:', error);
        fail(res, 500, 'Saving failed on our side. Please try again.');
    }
});
// Signing up needs the 18+ confirmation and the rules (Quest 62). Members who signed up before 13.040 confirm once too.
router.post('/api/umimatch/enroll', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        if (req.body?.confirmAdult !== true || req.body?.acceptRules !== true)
            return fail(res, 400, 'Please confirm you are 18 or older and agree to the UmiMatch rules.');
        const now = new Date().toISOString();
        const values = { is_enrolled: 1, deleted_at: null, adult_confirmed_at: now, terms_accepted_at: now };
        const existing = await loadProfile(userId);
        const profile = existing
            ? await db.updateTable('UmiMatchProfiles').set(values).where('user_id', '=', userId).returningAll().executeTakeFirstOrThrow()
            : await db.insertInto('UmiMatchProfiles').values({ user_id: userId, ...values }).returningAll().executeTakeFirstOrThrow();
        res.json({ profile: ownProfile(profile) });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to enroll:', error);
        fail(res, 500, 'Failed to sign up');
    }
});
router.post('/api/umimatch/remove', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const [profile, swipes, messages] = await Promise.all([
            loadProfile(userId),
            db.selectFrom('UmiMatchSwipes').selectAll().where(eb => eb.or([eb('user_id', '=', userId), eb('target_user_id', '=', userId)])).execute(),
            db.selectFrom('UmiMatchMessages').selectAll().where(eb => eb.or([eb('sender_id', '=', userId), eb('receiver_id', '=', userId)])).execute(),
        ]);
        await db.insertInto('DeletedUmiMatchAccounts').values({ user_id: userId, profile_json: JSON.stringify(profile || null), swipes_json: JSON.stringify(swipes), messages_json: JSON.stringify(messages) }).execute();
        await db.deleteFrom('UmiMatchSwipes').where(eb => eb.or([eb('user_id', '=', userId), eb('target_user_id', '=', userId)])).execute();
        await db.deleteFrom('UmiMatchMessages').where(eb => eb.or([eb('sender_id', '=', userId), eb('receiver_id', '=', userId)])).execute();
        await db.updateTable('UmiMatchProfiles').set({ is_enrolled: 0, deleted_at: new Date().toISOString() }).where('user_id', '=', userId).execute();
        // Blocks and reports are kept on purpose, so leaving and re-joining doesn't undo a block.
        const partners = new Set(swipes.map(s => (s.user_id === userId ? s.target_user_id : s.user_id)));
        partners.forEach(id => push(id, 'umimatchGone', { userId }));
        res.json({ success: true });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to remove account:', error);
        fail(res, 500, 'Failed to remove UmiMatch account');
    }
});
// ---------- map ----------
// Quest 32: no coordinates of single members any more. One marker per city with how many members are there.
router.get('/api/umimatch/all-markers', requireAuth, async (_req, res) => {
    try {
        const rows = await db.selectFrom('UmiMatchProfiles').select(['city', 'area_lat', 'area_lng'])
            .where('is_enrolled', '=', 1).where('deleted_at', 'is', null).where('adult_confirmed_at', 'is not', null)
            .where('area_lat', 'is not', null).where('area_lng', 'is not', null).execute();
        const groups = new Map();
        for (const row of rows) {
            const city = (row.city || 'Unnamed area').trim();
            const key = city.toLowerCase();
            const group = groups.get(key) || { city, lat: 0, lng: 0, count: 0 };
            group.lat += Number(row.area_lat);
            group.lng += Number(row.area_lng);
            group.count += 1;
            groups.set(key, group);
        }
        const markers = [...groups.values()].map(g => ({ city: g.city, count: g.count, lat: Number((g.lat / g.count).toFixed(2)), lng: Number((g.lng / g.count).toFixed(2)) }));
        res.json({ markers });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to load markers:', error);
        fail(res, 500, 'Failed to load markers');
    }
});
// ---------- discover + swipes ----------
async function candidateCards(userId, me, exclude) {
    const blocked = await blockedIds(userId);
    const swiped = await db.selectFrom('UmiMatchSwipes').select('target_user_id').where('user_id', '=', userId)
        .where(eb => eb.or([eb('action', '=', 'like'), eb('created_at', '>', sql `datetime('now', ${`-${SKIP_COMES_BACK_DAYS} days`})`)]))
        .execute();
    const hidden = new Set([userId, ...blocked, ...exclude, ...swiped.map(s => s.target_user_id)]);
    const rows = await db.selectFrom('UmiMatchProfiles as p').innerJoin('users as u', 'u.id', 'p.user_id')
        .selectAll('p').select(['u.username', 'u.profile_image_url'])
        .where('p.is_enrolled', '=', 1).where('p.deleted_at', 'is', null).where('p.adult_confirmed_at', 'is not', null)
        .execute();
    const cards = rows
        .filter(row => !hidden.has(row.user_id) && mutualInterest(me, row) && withinDistance(me, row))
        .map(row => ({ ...publicCard({ id: row.user_id, username: row.username, profile_image_url: row.profile_image_url }, row, me) }));
    return discoverOrder(cards);
}
router.get('/api/umimatch/discover', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const me = await loadProfile(userId);
        if (!isActive(me))
            return fail(res, 403, 'Please sign up for UmiMatch first.');
        // The cards still on the member's screen are sent back so the next batch doesn't repeat them.
        const exclude = new Set(asString(req.query.exclude).split(',').map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 100));
        const cards = await candidateCards(userId, me, exclude);
        res.json({ users: cards.slice(0, DISCOVER_PAGE_SIZE), more: cards.length > DISCOVER_PAGE_SIZE });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to discover users:', error);
        fail(res, 500, 'Failed to discover users');
    }
});
async function swipe(req, res, action) {
    try {
        const userId = req.user.userId;
        const targetUserId = asId(req.body?.targetUserId);
        if (!targetUserId || targetUserId === userId)
            return fail(res, 400, 'Invalid user');
        const [me, them] = await Promise.all([loadProfile(userId), loadProfile(targetUserId)]);
        if (!isActive(me))
            return fail(res, 403, 'Please sign up for UmiMatch first.');
        if (!isActive(them) || (await blockedIds(userId)).has(targetUserId))
            return fail(res, 404, 'This member is no longer on UmiMatch.');
        await db.insertInto('UmiMatchSwipes').values({ user_id: userId, target_user_id: targetUserId, action })
            .onConflict(oc => oc.columns(['user_id', 'target_user_id']).doUpdateSet({ action, created_at: sql `CURRENT_TIMESTAMP` })).execute();
        if (action === 'skip')
            return res.json({ success: true, isMatch: false });
        const matched = await isMatch(userId, targetUserId);
        if (matched) {
            const meUser = await db.selectFrom('users').select(['id', 'username', 'profile_image_url']).where('id', '=', userId).executeTakeFirstOrThrow();
            push(targetUserId, 'umimatchMatch', { user: publicCard(meUser, me, them) });
        }
        res.json({ success: true, isMatch: matched });
    }
    catch (error) {
        console.error(`[UMIMATCH] Failed to ${action} user:`, error);
        fail(res, 500, `Failed to ${action} user`);
    }
}
router.post('/api/umimatch/skip', requireAuth, (req, res) => swipe(req, res, 'skip'));
router.post('/api/umimatch/like', requireAuth, (req, res) => swipe(req, res, 'like'));
// Undo the last swipe: only within UNDO_MINUTES and only while the two haven't messaged each other.
router.post('/api/umimatch/undo', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const me = await loadProfile(userId);
        if (!isActive(me))
            return fail(res, 403, 'Please sign up for UmiMatch first.');
        const last = await db.selectFrom('UmiMatchSwipes').selectAll().where('user_id', '=', userId)
            .where('created_at', '>', sql `datetime('now', ${`-${UNDO_MINUTES} minutes`})`)
            .orderBy('created_at', 'desc').orderBy('id', 'desc').executeTakeFirst();
        if (!last)
            return fail(res, 404, `There is no swipe from the last ${UNDO_MINUTES} minutes to undo.`);
        const talked = await db.selectFrom('UmiMatchMessages').select('id').where(betweenUs(userId, last.target_user_id)).executeTakeFirst();
        if (talked)
            return fail(res, 409, 'You have already messaged each other, so this swipe can no longer be undone.');
        const wasMatch = last.action === 'like' && await isMatch(userId, last.target_user_id);
        await db.deleteFrom('UmiMatchSwipes').where('id', '=', last.id).execute();
        if (wasMatch)
            push(last.target_user_id, 'umimatchGone', { userId });
        const them = await loadProfile(last.target_user_id);
        const user = await db.selectFrom('users').select(['id', 'username', 'profile_image_url']).where('id', '=', last.target_user_id).executeTakeFirst();
        res.json({ success: true, action: last.action, user: user && isActive(them) ? publicCard(user, them, me) : null });
    }
    catch (error) {
        console.error('[UMIMATCH] Undo failed:', error);
        fail(res, 500, 'Failed to undo');
    }
});
// ---------- matches + messages ----------
router.get('/api/umimatch/matches', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const me = await loadProfile(userId);
        const blocked = await blockedIds(userId);
        const likes = await db.selectFrom('UmiMatchSwipes').select('target_user_id').where('user_id', '=', userId).where('action', '=', 'like').execute();
        const incoming = await db.selectFrom('UmiMatchSwipes').select('user_id').where('target_user_id', '=', userId).where('action', '=', 'like').execute();
        const incomingIds = new Set(incoming.map(item => item.user_id));
        const matchIds = likes.map(item => item.target_user_id).filter(id => incomingIds.has(id) && !blocked.has(id));
        if (!matchIds.length)
            return res.json({ matches: [], unread: 0 });
        const [users, profiles, messages] = await Promise.all([
            db.selectFrom('users').select(['id', 'username', 'profile_image_url']).where('id', 'in', matchIds).execute(),
            db.selectFrom('UmiMatchProfiles').selectAll().where('user_id', 'in', matchIds).execute(),
            db.selectFrom('UmiMatchMessages').select(['id', 'sender_id', 'receiver_id', 'content', 'created_at', 'read_at'])
                .where(eb => eb.or([eb.and([eb('sender_id', '=', userId), eb('receiver_id', 'in', matchIds)]), eb.and([eb('receiver_id', '=', userId), eb('sender_id', 'in', matchIds)])]))
                .orderBy('id', 'asc').execute(),
        ]);
        const matches = users.flatMap(user => {
            const profile = profiles.find(p => p.user_id === user.id);
            if (!isActive(profile))
                return [];
            const thread = messages.filter(m => m.sender_id === user.id || m.receiver_id === user.id);
            const last = thread[thread.length - 1];
            return [{
                    ...publicCard(user, profile, me),
                    lastMessage: last ? { content: last.content.slice(0, 120), mine: last.sender_id === userId, created_at: last.created_at } : null,
                    unread: thread.filter(m => m.sender_id === user.id && !m.read_at).length,
                    lastActivity: last?.id || 0,
                }];
        }).sort((a, b) => b.lastActivity - a.lastActivity);
        res.json({ matches, unread: matches.reduce((sum, m) => sum + m.unread, 0) });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to load matches:', error);
        fail(res, 500, 'Failed to load matches');
    }
});
router.get('/api/umimatch/messages/:userId', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const otherUserId = asId(req.params.userId);
        if (!otherUserId || !(await isMatch(userId, otherUserId)))
            return fail(res, 403, 'You can only message your matches.');
        const latest = await db.selectFrom('UmiMatchMessages').selectAll().where(betweenUs(userId, otherUserId)).orderBy('id', 'desc').limit(200).execute();
        await db.updateTable('UmiMatchMessages').set({ read_at: new Date().toISOString() })
            .where('sender_id', '=', otherUserId).where('receiver_id', '=', userId).where('read_at', 'is', null).execute();
        res.json({ messages: latest.reverse() });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to load messages:', error);
        fail(res, 500, 'Failed to load messages');
    }
});
router.post('/api/umimatch/messages/:userId', requireAuth, async (req, res) => {
    try {
        const senderId = req.user.userId;
        const receiverId = asId(req.params.userId);
        const content = asString(req.body?.content).trim();
        if (!content)
            return fail(res, 400, 'Message is required');
        if (!receiverId || !(await isMatch(senderId, receiverId)))
            return fail(res, 403, 'You can only message your matches.');
        const message = await db.insertInto('UmiMatchMessages').values({ sender_id: senderId, receiver_id: receiverId, content: content.slice(0, 2000) }).returningAll().executeTakeFirstOrThrow();
        push(receiverId, 'umimatchMessage', { message });
        push(senderId, 'umimatchMessage', { message }); // the sender's other open tabs
        res.status(201).json({ message });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to send message:', error);
        fail(res, 500, 'Failed to send message');
    }
});
router.post('/api/umimatch/messages/:userId/read', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const otherUserId = asId(req.params.userId);
        if (!otherUserId)
            return fail(res, 400, 'Invalid user');
        await db.updateTable('UmiMatchMessages').set({ read_at: new Date().toISOString() })
            .where('sender_id', '=', otherUserId).where('receiver_id', '=', userId).where('read_at', 'is', null).execute();
        res.json({ success: true });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to mark read:', error);
        fail(res, 500, 'Failed to mark read');
    }
});
router.post('/api/umimatch/unmatch', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const targetUserId = asId(req.body?.targetUserId);
        if (!targetUserId || targetUserId === userId)
            return fail(res, 400, 'Invalid user');
        await removePair(userId, targetUserId);
        push(targetUserId, 'umimatchGone', { userId });
        res.json({ success: true });
    }
    catch (error) {
        console.error('[UMIMATCH] Unmatch failed:', error);
        fail(res, 500, 'Failed to unmatch');
    }
});
// ---------- block + report ----------
router.post('/api/umimatch/block', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const targetUserId = asId(req.body?.targetUserId);
        if (!targetUserId || targetUserId === userId)
            return fail(res, 400, 'Invalid user');
        await db.insertInto('UmiMatchBlocks').values({ user_id: userId, blocked_user_id: targetUserId }).onConflict(oc => oc.columns(['user_id', 'blocked_user_id']).doNothing()).execute();
        await removePair(userId, targetUserId);
        push(targetUserId, 'umimatchGone', { userId });
        res.json({ success: true });
    }
    catch (error) {
        console.error('[UMIMATCH] Block failed:', error);
        fail(res, 500, 'Failed to block');
    }
});
// A report keeps a copy of the profile and the chat for the admins (made BEFORE the chat is deleted by the block that follows).
router.post('/api/umimatch/report', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const targetUserId = asId(req.body?.targetUserId);
        const reason = pickOne(asString(req.body?.reason), REPORT_REASONS);
        if (!targetUserId || targetUserId === userId)
            return fail(res, 400, 'Invalid user');
        if (!reason)
            return fail(res, 400, 'Please choose a reason.');
        const [profile, messages] = await Promise.all([
            loadProfile(targetUserId),
            db.selectFrom('UmiMatchMessages').selectAll().where(betweenUs(userId, targetUserId)).orderBy('id', 'asc').execute(),
        ]);
        await db.insertInto('UmiMatchReports').values({
            reporter_id: userId, reported_user_id: targetUserId, reason, details: asString(req.body?.details).slice(0, 1000),
            profile_json: JSON.stringify(profile || null), messages_json: JSON.stringify(messages),
        }).execute();
        await db.insertInto('UmiMatchBlocks').values({ user_id: userId, blocked_user_id: targetUserId }).onConflict(oc => oc.columns(['user_id', 'blocked_user_id']).doNothing()).execute();
        await removePair(userId, targetUserId);
        push(targetUserId, 'umimatchGone', { userId });
        res.json({ success: true });
    }
    catch (error) {
        console.error('[UMIMATCH] Report failed:', error);
        fail(res, 500, 'Failed to report');
    }
});
// Reports list: only for the top admins (is_high_high_high_admin), shown in a Reports tab inside UmiMatch.
const isTopAdmin = async (userId) => (await db.selectFrom('users').select('is_high_high_high_admin').where('id', '=', userId).executeTakeFirst())?.is_high_high_high_admin === 1;
router.get('/api/umimatch/reports', requireAuth, async (req, res) => {
    try {
        if (!(await isTopAdmin(req.user.userId)))
            return fail(res, 403, 'Admins only');
        const reports = await db.selectFrom('UmiMatchReports as r')
            .leftJoin('users as a', 'a.id', 'r.reporter_id').leftJoin('users as b', 'b.id', 'r.reported_user_id')
            .select(['r.id', 'r.reason', 'r.details', 'r.profile_json', 'r.messages_json', 'r.created_at', 'r.reviewed_at', 'r.reporter_id', 'r.reported_user_id',
            'a.username as reporter', 'b.username as reported'])
            .orderBy('r.id', 'desc').limit(100).execute();
        res.json({ reports });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to load reports:', error);
        fail(res, 500, 'Failed to load reports');
    }
});
router.post('/api/umimatch/reports/:id/reviewed', requireAuth, async (req, res) => {
    try {
        if (!(await isTopAdmin(req.user.userId)))
            return fail(res, 403, 'Admins only');
        const id = asId(req.params.id);
        if (!id)
            return fail(res, 400, 'Invalid report');
        await db.updateTable('UmiMatchReports').set({ reviewed_at: new Date().toISOString() }).where('id', '=', id).execute();
        res.json({ success: true });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to mark report reviewed:', error);
        fail(res, 500, 'Failed to update report');
    }
});
export default router;
