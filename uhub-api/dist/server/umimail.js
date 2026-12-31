// README 13.058 (Salem N): umiMail. Every member has the address <username>@umiMail.com (usernames already start with "u").
//  - Notices (kind 'notice', from Uminion): something new from a member you follow on UnionRadio (an episode, a broadcast, a World Feed
//    post, a MemeBox post, a store item) and a broadcast you follow or favorited changing its title.
//  - Mail (kind 'mail'): members write to each other's @umiMail.com address. A block (Friends → Block, or Block in umiMail) stops mail
//    both ways; it is the same block list as everywhere else (blocked_users).
//  - Everything is kept 3 days, then deleted by itself, unless saved: saved = kept 3 years from the moment it was saved. Unsave + save
//    again starts the 3 years again. The settings gear in the 10,000 buttons shows a red dot + a mail icon while there is unread mail.
import { Router } from 'express';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';
import { isTopAdmin } from './community.js';
import { queueUmiMail, useImmediate, immediateAvailable } from './umimail-queue.js'; // 21.006
export const UMIMAIL_DOMAIN = 'umiMail.com';
export const KEEP_DAYS = 3;
export const SAVED_KEEP_DAYS = 3 * 365;
export const MAX_SENT_PER_DAY = 50;
const DAY = 86400000;
const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/g, '').trim().slice(0, max);
export const addressOf = (username) => `${username}@${UMIMAIL_DOMAIN}`;
/** "uSalem@umiMail.com" or "uSalem" → "uSalem" (case kept; the lookup ignores case). Anything else → null. */
export function usernameFromAddress(address) {
    const text = String(address ?? '').trim();
    const match = /^([A-Za-z0-9_.-]{2,40})(?:@umimail\.com)?$/i.exec(text);
    return match ? match[1] : null;
}
export const expiresFor = (saved, from = Date.now()) => new Date(from + (saved ? SAVED_KEEP_DAYS : KEEP_DAYS) * DAY).toISOString();
async function blockedEitherWay(a, b) {
    const row = await db.selectFrom('blocked_users').select('id')
        .where(eb => eb.or([eb.and([eb('blocker_id', '=', a), eb('blocked_id', '=', b)]), eb.and([eb('blocker_id', '=', b), eb('blocked_id', '=', a)])]))
        .executeTakeFirst();
    return !!row;
}
/** A notice in many mailboxes at once (followers). Never to the author; never to someone who blocked the author (or was blocked). */
export async function sendNotices(recipientIds, authorId, subject, body, link) {
    let ids = [...new Set(recipientIds.filter(id => Number.isInteger(id) && id > 0 && id !== authorId))].slice(0, 5000);
    if (!ids.length)
        return 0;
    if (authorId) {
        const blocks = await db.selectFrom('blocked_users').select(['blocker_id', 'blocked_id'])
            .where(eb => eb.or([eb('blocker_id', '=', authorId), eb('blocked_id', '=', authorId)])).execute();
        const blocked = new Set(blocks.map(b => (b.blocker_id === authorId ? b.blocked_id : b.blocker_id)));
        ids = ids.filter(id => !blocked.has(id));
    }
    // 21.006 (V3.06): notices go through the umiMail queue (delivered when the server is quiet). ~~Written straight into UmiMail~~.
    await queueUmiMail({ kind: 'notice', fromUserId: authorId, toUserIds: ids, subject: clean(subject, 150), body: clean(body, 2000), link: link ? clean(link, 300) : null });
    return ids.length;
}
/** 21.006: a store / admin notice from Uminion (no author). immediate = delivered at once (does not use anyone's weekly immediates). */
export async function sendSystemNotice(recipientIds, subject, body, link = null, immediate = false, keepSaved = false, noPhone = false) {
    try {
        // 22.084: noPhone = deliver without the umiMail phone buzz (followed chat rooms send their own phone note).
        return await queueUmiMail({ kind: 'notice', fromUserId: null, toUserIds: recipientIds, subject: clean(subject, 150), body: clean(body, 5000), link: link ? clean(link, 300) : null, immediate, keepSaved, noPhone });
    }
    catch (error) {
        console.error('[UMIMAIL] system notice failed:', error);
        return 0;
    }
}
/** Something new from a member: a notice to everyone who follows them on UnionRadio (UserBroadcasterFollows). Never throws. */
export async function notifyFollowers(authorId, what, title, link) {
    try {
        const author = await db.selectFrom('users').select('username').where('id', '=', authorId).executeTakeFirst();
        if (!author)
            return 0;
        const followers = await db.selectFrom('UserBroadcasterFollows').select('follower_id').where('broadcaster_id', '=', authorId).execute();
        if (!followers.length)
            return 0;
        return await sendNotices(followers.map(f => f.follower_id), authorId, `New ${what} from ${author.username}`, title ? `"${title}"` : '', link);
    }
    catch (error) {
        console.error('[UMIMAIL] notifyFollowers failed:', error);
        return 0;
    }
}
/** A broadcast changed its title: everyone who follows its host or favorited it gets a notice. Never throws. */
export async function notifyBroadcastRenamed(broadcastId, hostId, oldName, newName) {
    try {
        const [followers, favorites, showFollowers] = await Promise.all([
            db.selectFrom('UserBroadcasterFollows').select('follower_id').where('broadcaster_id', '=', hostId).execute(),
            db.selectFrom('UserBroadcastFavorites').select('user_id').where('broadcast_id', '=', broadcastId).execute(),
            db.selectFrom('UserBroadcastFollows').select('user_id').where('broadcast_id', '=', broadcastId).execute(), // 13.059
        ]);
        return await sendNotices([...followers.map(f => f.follower_id), ...favorites.map(f => f.user_id), ...showFollowers.map(f => f.user_id)], hostId, `A broadcast you follow has a new name: ${newName}`, `"${oldName}" is now called "${newName}".`, `/?unionradio=b${broadcastId}`);
    }
    catch (error) {
        console.error('[UMIMAIL] notifyBroadcastRenamed failed:', error);
        return 0;
    }
}
// ---------------------------------------------------------------- 13.059 (Salem B.2.2): follows of shows + episodes
// "Favorite" = kept in your favorites; umiMail only when its name changes. "Follow" = kept AND umiMail about everything new:
// new episodes of a followed show, comments + changes on a followed episode. Anonymous posts never name their author.
/** A new episode / Go-Live! in a show: the show's followers (and, unless posted anonymously, the host's followers). Never throws. */
export async function notifyNewInShow(broadcastId, hostId, anonymous, what, title, link) {
    try {
        const showFollowers = broadcastId > 0
            ? await db.selectFrom('UserBroadcastFollows').select('user_id').where('broadcast_id', '=', broadcastId).execute() : [];
        const show = broadcastId > 0 ? await db.selectFrom('UserBroadcasts').select('name').where('id', '=', broadcastId).executeTakeFirst() : null;
        let sent = 0;
        if (showFollowers.length) {
            sent += await sendNotices(showFollowers.map(f => f.user_id), anonymous ? null : hostId, `New ${what} in ${show?.name || 'a show you follow'}`, title ? `"${title}"` : '', link);
        }
        if (!anonymous)
            sent += await notifyFollowers(hostId, what, title, link);
        return sent;
    }
    catch (error) {
        console.error('[UMIMAIL] notifyNewInShow failed:', error);
        return 0;
    }
}
/** Something happened on one episode (a comment, a new title, a new description): its followers (+ favoriters for a new title). */
// 22.003 (Quest 30): hideActor = the episode was posted anonymously, so the notice goes out with no author (the actor still gets none).
export async function notifyEpisodeChange(episodeId, actorId, subject, body, alsoFavorites = false, hideActor = false) {
    try {
        const [followers, favorites] = await Promise.all([
            db.selectFrom('UserEpisodeFollows').select('user_id').where('episode_id', '=', episodeId).execute(),
            alsoFavorites ? db.selectFrom('UserBroadcastEpisodeFavorites').select('user_id').where('episode_id', '=', episodeId).execute() : Promise.resolve([]),
        ]);
        const ids = [...followers.map(f => f.user_id), ...favorites.map(f => f.user_id)].filter(id => id !== actorId);
        if (!ids.length)
            return 0;
        return await sendNotices(ids, hideActor ? null : actorId, subject, body, `/?unionradio=e${episodeId}`);
    }
    catch (error) {
        console.error('[UMIMAIL] notifyEpisodeChange failed:', error);
        return 0;
    }
}
/** 13.059 (Salem AA): "Draft uminionMail" in the Admin Hub: one umiMail to every account's inbox (deleted accounts skipped). */
export async function sendToEveryone(subject, body) {
    const rows = await db.selectFrom('users').select('id').where(eb => eb.or([eb('account_deleted_at', 'is', null)])).execute();
    const ids = rows.map(r => r.id);
    // 21.006: through the queue, kept like saved mail (3 years) so nobody misses it.
    await queueUmiMail({ kind: 'announcement', fromUserId: null, toUserIds: ids, subject: clean(subject, 150), body: clean(body, 5000), link: null, keepSaved: true });
    return ids.length;
}
/** Deletes what was kept long enough (3 days, or 3 years while saved). Runs every hour. */
export async function cleanupUmiMail(now = Date.now()) {
    const result = await db.deleteFrom('UmiMail').where('expires_at', '<', new Date(now).toISOString()).executeTakeFirst();
    return Number(result.numDeletedRows || 0);
}
let cleanupTimer = null;
export function startUmiMailCleanup() {
    if (cleanupTimer)
        return;
    const run = () => { void cleanupUmiMail().catch(error => console.error('[UMIMAIL] cleanup failed:', error)); };
    setTimeout(run, 60000).unref?.();
    cleanupTimer = setInterval(run, 3600000);
    cleanupTimer.unref?.();
}
const router = Router();
const me = (req) => Number(req.user?.userId) || 0;
router.get('/api/umimail', requireAuth, async (req, res) => {
    try {
        const userId = me(req);
        const folder = String(req.query.folder || 'inbox');
        const user = await db.selectFrom('users').select('username').where('id', '=', userId).executeTakeFirst();
        let query = db.selectFrom('UmiMail as m').leftJoin('users as f', 'f.id', 'm.from_user_id').leftJoin('users as t', 't.id', 'm.to_user_id')
            .select(['m.id', 'm.folder', 'm.kind', 'm.from_user_id', 'm.to_user_id', 'm.subject', 'm.body', 'm.link', 'm.created_at', 'm.read_at', 'm.saved_at', 'm.expires_at',
            'f.username as from_username', 't.username as to_username'])
            .where('m.owner_id', '=', userId).where('m.expires_at', '>=', new Date().toISOString());
        if (folder === 'saved')
            query = query.where('m.saved_at', 'is not', null);
        else if (folder === 'sent')
            query = query.where('m.folder', '=', 'sent');
        else
            query = query.where('m.folder', '=', 'inbox');
        const rows = await query.orderBy('m.created_at', 'desc').orderBy('m.id', 'desc').limit(200).execute();
        const { n } = await db.selectFrom('UmiMail').select(db.fn.countAll().as('n'))
            .where('owner_id', '=', userId).where('folder', '=', 'inbox').where('read_at', 'is', null).where('expires_at', '>=', new Date().toISOString()).executeTakeFirstOrThrow();
        res.set('Cache-Control', 'no-store');
        res.json({
            address: user ? addressOf(user.username) : null, unread: Number(n), keepDays: KEEP_DAYS, savedKeepDays: SAVED_KEEP_DAYS,
            immediate_available: await immediateAvailable(userId), // 21.006: only yes/no, never how many are left
            mails: rows.map(r => ({ ...r, from_address: (r.kind === 'notice' || r.kind === 'announcement') && !r.from_username ? `uminion@${UMIMAIL_DOMAIN}` : r.from_username ? addressOf(r.from_username) : null,
                to_address: r.to_username ? addressOf(r.to_username) : null })),
        });
    }
    catch (error) {
        console.error('[UMIMAIL] list failed:', error);
        res.status(500).json({ error: 'Could not open umiMail' });
    }
});
router.get('/api/umimail/unread', requireAuth, async (req, res) => {
    try {
        const { n } = await db.selectFrom('UmiMail').select(db.fn.countAll().as('n'))
            .where('owner_id', '=', me(req)).where('folder', '=', 'inbox').where('read_at', 'is', null).where('expires_at', '>=', new Date().toISOString()).executeTakeFirstOrThrow();
        res.set('Cache-Control', 'no-store');
        res.json({ unread: Number(n) });
    }
    catch {
        res.json({ unread: 0 });
    }
});
router.post('/api/umimail', requireAuth, async (req, res) => {
    try {
        const userId = me(req);
        const name = usernameFromAddress(req.body?.to);
        const subject = clean(req.body?.subject, 150);
        const body = clean(req.body?.body, 5000);
        if (!name)
            return res.status(400).json({ error: 'Write the address like uName@umiMail.com.' });
        if (!subject)
            return res.status(400).json({ error: 'Give your umiMail a subject.' });
        if (!body)
            return res.status(400).json({ error: 'Your umiMail is empty.' });
        const to = await db.selectFrom('users').select(['id', 'username']).where(eb => eb(eb.fn('lower', ['username']), '=', name.toLowerCase())).executeTakeFirst();
        if (!to)
            return res.status(404).json({ error: `There is no ${name}@${UMIMAIL_DOMAIN}.` });
        if (to.id === userId)
            return res.status(400).json({ error: 'That is your own address.' });
        if (await blockedEitherWay(userId, to.id))
            return res.status(403).json({ error: 'You cannot write to this member (one of you blocked the other).' });
        const since = new Date(Date.now() - DAY).toISOString();
        const { n } = await db.selectFrom('UmiMail').select(db.fn.countAll().as('n')).where('owner_id', '=', userId).where('folder', '=', 'sent').where('created_at', '>=', since).executeTakeFirstOrThrow();
        if (Number(n) >= MAX_SENT_PER_DAY)
            return res.status(429).json({ error: `You can send ${MAX_SENT_PER_DAY} umiMails a day. Try again tomorrow.` });
        const now = new Date().toISOString();
        const expires = expiresFor(false);
        // 21.006 (V3.06): the sender's Sent copy now; the recipient's copy through the queue (when quiet, or at once if Immediate).
        // ~~Both copies were written here at once~~ (out of date).
        await db.insertInto('UmiMail').values({ owner_id: userId, folder: 'sent', kind: 'mail', from_user_id: userId, to_user_id: to.id, subject, body, link: null, created_at: now, read_at: now, expires_at: expires }).execute();
        const immediate = req.body?.immediate === true && await useImmediate(userId);
        await queueUmiMail({ kind: 'mail', fromUserId: userId, toUserIds: [to.id], subject, body, link: null, immediate });
        res.status(201).json({ ok: true, to: addressOf(to.username), immediate, immediate_available: await immediateAvailable(userId) });
    }
    catch (error) {
        console.error('[UMIMAIL] send failed:', error);
        res.status(500).json({ error: 'Could not send the umiMail' });
    }
});
router.post('/api/umimail/:id/read', requireAuth, async (req, res) => {
    await db.updateTable('UmiMail').set({ read_at: new Date().toISOString() }).where('id', '=', Number(req.params.id)).where('owner_id', '=', me(req)).where('read_at', 'is', null).execute();
    res.json({ ok: true });
});
router.post('/api/umimail/read-all', requireAuth, async (req, res) => {
    await db.updateTable('UmiMail').set({ read_at: new Date().toISOString() }).where('owner_id', '=', me(req)).where('folder', '=', 'inbox').where('read_at', 'is', null).execute();
    res.json({ ok: true });
});
/** Save (kept 3 years from now) or unsave (kept 3 days from now). */
router.post('/api/umimail/:id/save', requireAuth, async (req, res) => {
    const saved = req.body?.saved !== false;
    const now = Date.now();
    const result = await db.updateTable('UmiMail').set({ saved_at: saved ? new Date(now).toISOString() : null, expires_at: expiresFor(saved, now) })
        .where('id', '=', Number(req.params.id)).where('owner_id', '=', me(req)).executeTakeFirst();
    if (!Number(result.numUpdatedRows))
        return res.status(404).json({ error: 'Not found' });
    res.json({ ok: true, saved, expires_at: expiresFor(saved, now) });
});
router.delete('/api/umimail/:id', requireAuth, async (req, res) => {
    await db.deleteFrom('UmiMail').where('id', '=', Number(req.params.id)).where('owner_id', '=', me(req)).execute();
    res.json({ ok: true });
});
/** Block an address: the same block as Friends → Block (no mail, no DMs, both ways). */
router.post('/api/umimail/block', requireAuth, async (req, res) => {
    const userId = me(req);
    const name = usernameFromAddress(req.body?.address);
    if (!name)
        return res.status(400).json({ error: 'Write the address like uName@umiMail.com.' });
    const other = await db.selectFrom('users').select('id').where(eb => eb(eb.fn('lower', ['username']), '=', name.toLowerCase())).executeTakeFirst();
    if (!other || other.id === userId)
        return res.status(404).json({ error: 'No such address.' });
    await db.insertInto('blocked_users').values({ blocker_id: userId, blocked_id: other.id }).onConflict(oc => oc.doNothing()).execute();
    await db.deleteFrom('UmiMail').where('owner_id', '=', userId).where('from_user_id', '=', other.id).where('kind', '=', 'mail').where('saved_at', 'is', null).execute();
    res.json({ ok: true, blocked: addressOf(name) });
});
/** 13.059 (Salem AA): Admin Hub → "Draft uminionMail": the top admins send one umiMail to every account (from uminion@umiMail.com). */
router.post('/api/umimail/announce', requireAuth, async (req, res) => {
    try {
        if (!(await isTopAdmin(me(req))))
            return res.status(403).json({ error: 'Only the top admins can send a uminionMail to everyone.' });
        const subject = clean(req.body?.subject, 150);
        const body = clean(req.body?.body, 5000);
        if (!subject || !body)
            return res.status(400).json({ error: 'Write a subject and a message.' });
        const sent = await sendToEveryone(subject, body);
        console.log(`[UMIMAIL] announcement sent to ${sent} accounts by user ${me(req)}`);
        res.json({ ok: true, sent });
    }
    catch (error) {
        console.error('[UMIMAIL] announcement failed:', error);
        res.status(500).json({ error: 'Could not send the uminionMail.' });
    }
});
export default router;
//# sourceMappingURL=umimail.js.map