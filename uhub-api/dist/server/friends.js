// Friends, direct messages between friends, blocks and reports (outside UmiMatch). Mounted at /api/friends (index.ts).
// README 13.044 (2026-12-13, Salem: "fix the non umimatch friends"). Before 13.044:
//   ~~a request from the higher id to the lower id was not seen as a duplicate; Block removed only one direction of a
//   friendship; nothing checked that the other person exists or had blocked you; Direct Message was "under construction";
//   reports went into a table nobody could see.~~ (out of date)
// Now: one friendship row per pair whichever way it was asked; blocked either way = no requests and no messages; direct
// messages only between accepted friends (pushed live to the `friends:<id>` socket room, which only the server can join, see
// chat.ts); reports keep a copy of what was reported and the top admin reviews them (Admin Hub → Reports).
import { softDelete } from './soft-delete.js';
import { Router } from 'express';
import { sql } from 'kysely';
import { db } from './db.js';
import { memeDb } from './meme-db.js'; // 22.057: MemeBox reports
import { notifyPhonesLater } from './push.js'; // 22.058: phone notifications
import { authenticate } from './auth-middleware.js';
import { asUserId, eitherBlocked, forgetBan, isTalkingBanned, isTopAdmin, TALKING_BANNED_TEXT } from './community.js';
import { setAccountSwitch } from './site-bans.js';
import { adminPowers } from './admin-roles.js'; // 22.036
import { deleteEpisodeById } from './unionradio-stats.js';
import { removeWorldFeedPost } from './social-posts.js';
import { noteRadio } from './unionradio-log.js';
const router = Router();
export const DM_MAX_CHARS = 2000;
export const DM_PER_MINUTE = 30;
export const REPORTS_PER_DAY = 20;
export const REPORT_REASON_MAX = 1000;
export const REPORT_CONTEXTS = ['profile', 'chat', 'dm', 'worldfeed', 'comment', 'meme']; // 22.057: + meme (MemeBox Report button)
// ---------- live pushes ----------
let io = null;
const friendRoom = (userId) => `friends:${userId}`;
/** Sockets of signed-in people join their own private room; the chat code refuses any room the client names itself. */
export function attachFriendSockets(server) {
    io = server;
    server.on('connection', socket => {
        const userId = socket.user?.userId;
        if (typeof userId === 'number')
            socket.join(friendRoom(userId));
    });
}
const push = (userId, event, payload) => { io?.to(friendRoom(userId)).emit(event, payload); };
// ---------- helpers ----------
const fail = (res, status, message) => res.status(status).json({ message, error: message });
/** The one friendship row of two people, whichever of them asked. */
const pairRow = (a, b) => db.selectFrom('friends').select(['id', 'user_id1', 'user_id2', 'status'])
    .where(eb => eb.or([
    eb.and([eb('user_id1', '=', a), eb('user_id2', '=', b)]),
    eb.and([eb('user_id1', '=', b), eb('user_id2', '=', a)]),
])).executeTakeFirst();
const areFriends = async (a, b) => (await pairRow(a, b))?.status === 'accepted';
const userExists = async (id) => !!(await db.selectFrom('users').select('id').where('id', '=', id).executeTakeFirst());
const recentSends = new Map();
function tooFast(userId) {
    const now = Date.now();
    const list = (recentSends.get(userId) || []).filter(t => now - t < 60000);
    if (list.length >= DM_PER_MINUTE) {
        recentSends.set(userId, list);
        return true;
    }
    list.push(now);
    recentSends.set(userId, list);
    if (recentSends.size > 5000)
        recentSends.clear();
    return false;
}
const cleanText = (value, max) => typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim().slice(0, max) : '';
// ---------- requests ----------
// Requests sent TO me (the existing Friends view reads these exact field names).
router.get('/requests/pending', authenticate, async (req, res) => {
    const userId = req.user.userId;
    try {
        const requests = await db
            .selectFrom('friends')
            .innerJoin('users', 'users.id', 'friends.user_id1')
            .where('friends.user_id2', '=', userId)
            .where('friends.status', '=', 'pending')
            .select(['friends.id', 'friends.user_id1', 'users.username as user1_username', 'users.profile_image_url as user1_profile_image_url'])
            .execute();
        res.json(requests);
    }
    catch (error) {
        console.error('Error fetching pending requests:', error);
        fail(res, 500, 'Internal server error');
    }
});
// Requests I sent that are still waiting (13.044).
router.get('/requests/sent', authenticate, async (req, res) => {
    const userId = req.user.userId;
    try {
        const requests = await db.selectFrom('friends').innerJoin('users', 'users.id', 'friends.user_id2')
            .where('friends.user_id1', '=', userId).where('friends.status', '=', 'pending')
            .select(['friends.id', 'friends.user_id2 as user_id', 'users.username', 'users.profile_image_url']).execute();
        res.json(requests);
    }
    catch (error) {
        console.error('[FRIENDS] Failed to load sent requests:', error);
        fail(res, 500, 'Internal server error');
    }
});
// My accepted friends, with how many of their messages I have not read yet.
router.get('/', authenticate, async (req, res) => {
    const userId = req.user.userId;
    try {
        const friends = await db.selectFrom('friends').select(['user_id1', 'user_id2']).where('status', '=', 'accepted')
            .where(eb => eb.or([eb('user_id1', '=', userId), eb('user_id2', '=', userId)])).execute();
        const friendIds = friends.map(f => f.user_id1 === userId ? f.user_id2 : f.user_id1);
        if (friendIds.length === 0)
            return res.json([]);
        const [friendUsers, unread] = await Promise.all([
            db.selectFrom('users').where('id', 'in', friendIds).select(['id', 'username', 'profile_image_url']).execute(),
            db.selectFrom('FriendMessages').select(['sender_id', sql `count(*)`.as('n')])
                .where('receiver_id', '=', userId).where('read_at', 'is', null).where('sender_id', 'in', friendIds).groupBy('sender_id').execute(),
        ]);
        const unreadBy = new Map(unread.map(row => [row.sender_id, Number(row.n)]));
        res.json(friendUsers.map(f => ({ ...f, unread: unreadBy.get(f.id) || 0 })));
    }
    catch (error) {
        console.error('Error fetching friends:', error);
        fail(res, 500, 'Internal server error');
    }
});
// Someone's friends list (respects their privacy setting).
router.get('/user/:userId', authenticate, async (req, res) => {
    const viewerId = req.user.userId;
    const targetId = asUserId(req.params.userId);
    if (!targetId)
        return fail(res, 400, 'Invalid user ID.');
    try {
        if (viewerId !== targetId) {
            const privacy = await db.selectFrom('UserPrivacySettings').select('allow_logged_in_friends_list').where('user_id', '=', targetId).executeTakeFirst();
            if (privacy?.allow_logged_in_friends_list === 0)
                return fail(res, 403, 'This user has chosen to keep their friends list private.');
        }
        const friendships = await db.selectFrom('friends').select(['user_id1', 'user_id2']).where('status', '=', 'accepted')
            .where(eb => eb.or([eb('user_id1', '=', targetId), eb('user_id2', '=', targetId)])).execute();
        const friendIds = friendships.map(f => (f.user_id1 === targetId ? f.user_id2 : f.user_id1));
        if (friendIds.length === 0)
            return res.json([]);
        const friendUsers = await db.selectFrom('users').select(['id', 'username', 'profile_image_url']).where('id', 'in', friendIds).execute();
        return res.json(friendUsers);
    }
    catch (error) {
        console.error('[FRIENDS] Failed to fetch user friends list:', error);
        return fail(res, 500, 'Failed to fetch friends list.');
    }
});
// Where I stand with one person: none | sent | received | friends | blocked (I blocked them). Whether THEY blocked me is not told.
router.get('/status/:userId', authenticate, async (req, res) => {
    const me = req.user.userId;
    const other = asUserId(req.params.userId);
    if (!other)
        return fail(res, 400, 'Invalid user ID.');
    try {
        if (other === me)
            return res.json({ status: 'self' });
        const blocked = await db.selectFrom('blocked_users').select('id').where('blocker_id', '=', me).where('blocked_id', '=', other).executeTakeFirst();
        if (blocked)
            return res.json({ status: 'blocked' });
        const row = await pairRow(me, other);
        if (!row)
            return res.json({ status: 'none' });
        if (row.status === 'accepted')
            return res.json({ status: 'friends', requestId: row.id });
        return res.json({ status: row.user_id1 === me ? 'sent' : 'received', requestId: row.id });
    }
    catch (error) {
        console.error('[FRIENDS] Status failed:', error);
        fail(res, 500, 'Internal server error');
    }
});
// Send a friend request. If they already asked me, this accepts theirs.
router.post('/request', authenticate, async (req, res) => {
    const me = req.user.userId;
    const other = asUserId(req.body?.userId);
    if (!other)
        return fail(res, 400, 'Invalid user ID.');
    if (other === me)
        return fail(res, 400, "You can't send a friend request to yourself.");
    try {
        if (await isTalkingBanned(me))
            return fail(res, 403, TALKING_BANNED_TEXT);
        if (!(await userExists(other)))
            return fail(res, 404, 'That person was not found.');
        // Blocked either way: the same answer as "not possible", so nobody learns they were blocked.
        if (await eitherBlocked(me, other))
            return fail(res, 403, 'A friend request is not possible with this person.');
        const row = await pairRow(me, other);
        if (row?.status === 'accepted')
            return fail(res, 409, 'You are already friends.');
        if (row && row.user_id1 === me)
            return fail(res, 409, 'Friend request already sent.');
        if (row) {
            await db.updateTable('friends').set({ status: 'accepted' }).where('id', '=', row.id).execute();
            push(other, 'friendsChanged', { kind: 'accepted', userId: me });
            return res.status(200).json({ message: 'You both asked: you are friends now.', status: 'friends' });
        }
        await db.insertInto('friends').values({ user_id1: me, user_id2: other, status: 'pending' }).execute();
        push(other, 'friendsChanged', { kind: 'request', userId: me });
        res.status(201).json({ message: 'Friend request sent.', status: 'sent' });
    }
    catch (error) {
        console.error('Error sending friend request:', error);
        fail(res, 500, 'Internal server error');
    }
});
// Accept a request sent to me.
router.post('/accept', authenticate, async (req, res) => {
    const me = req.user.userId;
    const requestId = asUserId(req.body?.requestId);
    if (!requestId)
        return fail(res, 400, 'Unknown request.');
    try {
        const row = await db.selectFrom('friends').select(['user_id1']).where('id', '=', requestId).where('user_id2', '=', me).where('status', '=', 'pending').executeTakeFirst();
        if (!row)
            return fail(res, 404, 'Request not found or you are not authorized to accept it.');
        await db.updateTable('friends').set({ status: 'accepted' }).where('id', '=', requestId).execute();
        push(row.user_id1, 'friendsChanged', { kind: 'accepted', userId: me });
        res.status(200).json({ message: 'Friend request accepted.' });
    }
    catch (error) {
        console.error('Error accepting friend request:', error);
        fail(res, 500, 'Internal server error');
    }
});
// Decline a request sent to me, or cancel one I sent. (Not for friendships: that is /remove.)
router.post('/reject', authenticate, async (req, res) => {
    const me = req.user.userId;
    const requestId = asUserId(req.body?.requestId);
    if (!requestId)
        return fail(res, 400, 'Unknown request.');
    try {
        const row = await db.selectFrom('friends').select(['user_id1', 'user_id2', 'status']).where('id', '=', requestId).executeTakeFirst();
        if (!row || row.status !== 'pending' || (row.user_id1 !== me && row.user_id2 !== me))
            return fail(res, 404, 'Request not found or you are not part of it.');
        await db.deleteFrom('friends').where('id', '=', requestId).execute();
        push(row.user_id1 === me ? row.user_id2 : row.user_id1, 'friendsChanged', { kind: 'declined', userId: me });
        res.status(200).json({ message: row.user_id1 === me ? 'Friend request cancelled.' : 'Friend request declined.' });
    }
    catch (error) {
        console.error('Error rejecting friend request:', error);
        fail(res, 500, 'Internal server error');
    }
});
// Unfriend. The messages stay in the database but neither can read or send them while not friends.
router.post('/remove', authenticate, async (req, res) => {
    const me = req.user.userId;
    const other = asUserId(req.body?.userId);
    if (!other)
        return fail(res, 400, 'Invalid user ID.');
    try {
        const row = await pairRow(me, other);
        if (!row || row.status !== 'accepted')
            return fail(res, 404, 'You are not friends.');
        await db.deleteFrom('friends').where('id', '=', row.id).execute();
        push(other, 'friendsChanged', { kind: 'removed', userId: me });
        res.json({ message: 'Removed from your friends.' });
    }
    catch (error) {
        console.error('[FRIENDS] Remove failed:', error);
        fail(res, 500, 'Internal server error');
    }
});
// ---------- blocks ----------
router.post('/block', authenticate, async (req, res) => {
    const me = req.user.userId;
    const other = asUserId(req.body?.userId);
    if (!other || other === me)
        return fail(res, 400, 'Invalid user ID.');
    try {
        if (!(await userExists(other)))
            return fail(res, 404, 'That person was not found.');
        await db.insertInto('blocked_users').values({ blocker_id: me, blocked_id: other }).onConflict(oc => oc.doNothing()).execute();
        // Any friendship or request goes, in either direction (before 13.044 only one direction was removed).
        const row = await pairRow(me, other);
        if (row) {
            await db.deleteFrom('friends').where('id', '=', row.id).execute();
            push(other, 'friendsChanged', { kind: 'removed', userId: me });
        }
        res.status(200).json({ message: 'User blocked.' });
    }
    catch (error) {
        console.error('Error blocking user:', error);
        fail(res, 500, 'Internal server error');
    }
});
router.post('/unblock', authenticate, async (req, res) => {
    const me = req.user.userId;
    const other = asUserId(req.body?.userId);
    if (!other)
        return fail(res, 400, 'Invalid user ID.');
    try {
        await db.deleteFrom('blocked_users').where('blocker_id', '=', me).where('blocked_id', '=', other).execute();
        res.json({ message: 'Unblocked.' });
    }
    catch (error) {
        console.error('[FRIENDS] Unblock failed:', error);
        fail(res, 500, 'Internal server error');
    }
});
// People I blocked (only mine; used by the chat to hide their messages).
router.get('/blocked', authenticate, async (req, res) => {
    try {
        const rows = await db.selectFrom('blocked_users').innerJoin('users', 'users.id', 'blocked_users.blocked_id')
            .where('blocked_users.blocker_id', '=', req.user.userId).select(['users.id', 'users.username']).execute();
        res.json(rows);
    }
    catch (error) {
        console.error('[FRIENDS] Blocked list failed:', error);
        fail(res, 500, 'Internal server error');
    }
});
// ---------- direct messages (friends only) ----------
router.get('/unread', authenticate, async (req, res) => {
    try {
        const row = await db.selectFrom('FriendMessages').select(sql `count(*)`.as('n'))
            .where('receiver_id', '=', req.user.userId).where('read_at', 'is', null).executeTakeFirst();
        res.json({ total: Number(row?.n || 0) });
    }
    catch (error) {
        console.error('[FRIENDS] Unread failed:', error);
        fail(res, 500, 'Internal server error');
    }
});
router.get('/messages/:userId', authenticate, async (req, res) => {
    const me = req.user.userId;
    const other = asUserId(req.params.userId);
    if (!other)
        return fail(res, 400, 'Invalid user ID.');
    try {
        if (!(await areFriends(me, other)))
            return fail(res, 403, 'You can only read messages with your friends.');
        const before = asUserId(req.query.before);
        let query = db.selectFrom('FriendMessages').select(['id', 'sender_id', 'content', 'created_at', 'read_at'])
            .where(eb => eb.or([
            eb.and([eb('sender_id', '=', me), eb('receiver_id', '=', other)]),
            eb.and([eb('sender_id', '=', other), eb('receiver_id', '=', me)]),
        ]));
        if (before)
            query = query.where('id', '<', before);
        const rows = await query.orderBy('id', 'desc').limit(51).execute();
        // 13.056 (Salem NN: no read receipts anywhere): when the OTHER person read your message is never sent to you; read_at is
        // kept only on messages you received (it counts your own unread ones). ~~read_at was sent on both sides~~ (out of date)
        res.json({ messages: rows.slice(0, 50).reverse().map(row => (row.sender_id === me ? { ...row, read_at: null } : row)), hasMore: rows.length > 50 });
    }
    catch (error) {
        console.error('[FRIENDS] Messages failed:', error);
        fail(res, 500, 'Internal server error');
    }
});
router.post('/messages/:userId', authenticate, async (req, res) => {
    const me = req.user.userId;
    const other = asUserId(req.params.userId);
    if (!other || other === me)
        return fail(res, 400, 'Invalid user ID.');
    const content = cleanText(req.body?.content, DM_MAX_CHARS + 1);
    if (!content)
        return fail(res, 400, 'Write a message first.');
    if (content.length > DM_MAX_CHARS)
        return fail(res, 400, `Messages can be up to ${DM_MAX_CHARS} characters.`);
    try {
        if (await isTalkingBanned(me))
            return fail(res, 403, TALKING_BANNED_TEXT);
        if (!(await areFriends(me, other)) || await eitherBlocked(me, other))
            return fail(res, 403, 'You can only message your friends.');
        if (tooFast(me))
            return fail(res, 429, 'Slow down a little: too many messages in one minute.');
        const row = await db.insertInto('FriendMessages').values({ sender_id: me, receiver_id: other, content })
            .returning(['id', 'sender_id', 'content', 'created_at', 'read_at']).executeTakeFirstOrThrow();
        push(other, 'friendMessage', { with: me, message: row });
        // 22.058 (v3.7): the friend's phone buzzes (the words stay off the lock screen).
        notifyPhonesLater([other], 'direct_messages', { title: `${req.user.username || 'A friend'} sent you a message`, body: 'Open Uminion to read it.', data: { open: 'dm', userId: me } });
        res.status(201).json({ message: row });
    }
    catch (error) {
        console.error('[FRIENDS] Send failed:', error);
        fail(res, 500, 'Internal server error');
    }
});
router.post('/messages/:userId/read', authenticate, async (req, res) => {
    const me = req.user.userId;
    const other = asUserId(req.params.userId);
    if (!other)
        return fail(res, 400, 'Invalid user ID.');
    try {
        await db.updateTable('FriendMessages').set({ read_at: new Date().toISOString() })
            .where('receiver_id', '=', me).where('sender_id', '=', other).where('read_at', 'is', null).execute();
        res.json({ success: true });
    }
    catch (error) {
        console.error('[FRIENDS] Mark read failed:', error);
        fail(res, 500, 'Internal server error');
    }
});
// ---------- reports ----------
// Body: { reportedId?, reason, context: profile|chat|dm|worldfeed|comment|meme, messageId?, postId?, commentId?, alsoBlock? }
// A copy of what was reported is kept in `evidence`, so the admin sees it even if it is deleted later.
// For a chat message the server finds the writer itself (also for "Post Anonymously?" posts by signed-in members);
// the reporter is never told who wrote an anonymous message.
// 22.083 (Salem): one tap picks the reason (spam, hate, scam, personal info); a few words are optional then. Without a tap, words are needed.
export const REPORT_REASON_KINDS = { spam: 'Spam', hate: 'Hate', scam: 'Scam', 'personal-info': 'Personal info', other: 'Other' };
router.post('/report', authenticate, async (req, res) => {
    const me = req.user.userId;
    const reasonKind = Object.prototype.hasOwnProperty.call(REPORT_REASON_KINDS, String(req.body?.reasonKind)) ? String(req.body.reasonKind) : null;
    const typed = cleanText(req.body?.reason, REPORT_REASON_MAX + 1);
    const reason = typed || (reasonKind && reasonKind !== 'other' ? REPORT_REASON_KINDS[reasonKind] : '');
    const context = REPORT_CONTEXTS.includes(req.body?.context) ? req.body.context : 'profile';
    if (!reason)
        return fail(res, 400, 'Please pick a reason or write why you are reporting.');
    if (reason.length > REPORT_REASON_MAX)
        return fail(res, 400, `Please keep the reason under ${REPORT_REASON_MAX} characters.`);
    try {
        const today = await db.selectFrom('reports').select(sql `count(*)`.as('n')).where('reporter_id', '=', me)
            .where('created_at', '>', sql `datetime('now', '-1 day')`).executeTakeFirst();
        if (Number(today?.n || 0) >= REPORTS_PER_DAY)
            return fail(res, 429, 'You have sent a lot of reports today. Please try again tomorrow.');
        let reportedId = asUserId(req.body?.reportedId);
        let evidence = {};
        if (context === 'chat') {
            const messageId = asUserId(req.body?.messageId);
            const message = messageId ? await db.selectFrom('messages').select(['id', 'user_id', 'content', 'room', 'timestamp', 'is_anonymous', 'anonymous_username'])
                .where('id', '=', messageId).executeTakeFirst() : undefined;
            if (!message)
                return fail(res, 404, 'That chat message was not found (chat rooms are archived at midnight).');
            reportedId = message.user_id ?? null;
            evidence = { room: message.room, messageId: message.id, content: message.content, at: message.timestamp, shownAs: message.is_anonymous ? message.anonymous_username : null };
        }
        else if (context === 'worldfeed') {
            const postId = asUserId(req.body?.postId);
            const post = postId ? await db.selectFrom('SocialMediaPosts').select(['id', 'user_id', 'content', 'created_at']).where('id', '=', postId).executeTakeFirst() : undefined;
            if (!post)
                return fail(res, 404, 'That post was not found.');
            reportedId = post.user_id;
            evidence = { postId: post.id, content: post.content, at: post.created_at };
        }
        else if (context === 'comment') {
            const commentId = asUserId(req.body?.commentId);
            const comment = commentId ? await db.selectFrom('SocialMediaPostComments').select(['id', 'post_id', 'user_id', 'content', 'created_at']).where('id', '=', commentId).executeTakeFirst() : undefined;
            if (!comment)
                return fail(res, 404, 'That comment was not found.');
            reportedId = comment.user_id ?? null;
            evidence = { commentId: comment.id, postId: comment.post_id, content: comment.content, at: comment.created_at };
        }
        else if (context === 'meme') {
            // 22.057 (app review): the MemeBox Report button. The server finds the poster itself; the reporter never sees who it was.
            const postId = asUserId(req.body?.postId);
            const post = postId ? await memeDb.selectFrom('MemeImplementation001Posts').select(['id', 'user_id', 'title', 'created_at']).where('id', '=', postId).executeTakeFirst() : undefined;
            if (!post)
                return fail(res, 404, 'That MemeBox post was not found.');
            reportedId = post.user_id ?? null;
            evidence = { postId: post.id, content: post.title, at: post.created_at };
        }
        else if (context === 'dm') {
            if (!reportedId)
                return fail(res, 400, 'Who are you reporting?');
            const rows = await db.selectFrom('FriendMessages').select(['sender_id', 'content', 'created_at'])
                .where(eb => eb.or([
                eb.and([eb('sender_id', '=', me), eb('receiver_id', '=', reportedId)]),
                eb.and([eb('sender_id', '=', reportedId), eb('receiver_id', '=', me)]),
            ])).orderBy('id', 'desc').limit(30).execute();
            evidence = { messages: rows.reverse().map(r => ({ from: r.sender_id === me ? 'reporter' : 'reported', content: r.content, at: r.created_at })) };
        }
        if (context === 'profile' && !reportedId)
            return fail(res, 400, 'Who are you reporting?');
        if (reportedId === me)
            return fail(res, 400, "You can't report yourself.");
        if (reportedId && !(await userExists(reportedId)))
            return fail(res, 404, 'That person was not found.');
        const inserted = await db.insertInto('reports')
            .values({ reporter_id: me, reported_id: reportedId, reason, reason_kind: reasonKind, images: null, context, evidence: JSON.stringify(evidence), status: 'open', handled_by: null, handled_at: null })
            .returning('id').executeTakeFirstOrThrow();
        if (req.body?.alsoBlock === true && reportedId) {
            await db.insertInto('blocked_users').values({ blocker_id: me, blocked_id: reportedId }).onConflict(oc => oc.doNothing()).execute();
            const row = await pairRow(me, reportedId);
            if (row)
                await db.deleteFrom('friends').where('id', '=', row.id).execute();
        }
        res.status(201).json({ message: 'Thank you. Your report was sent to the admin.', id: inserted.id });
    }
    catch (error) {
        console.error('Error reporting user:', error);
        fail(res, 500, 'Internal server error');
    }
});
// ---------- top admin: reports (Admin Hub → Reports) ----------
// Buttons: Archive (closed, kept) · Delete (a "nothing report": hidden, kept in the database) · Remove what was reported
// (deletes the chat message / World Feed post / comment) · Talking ban (no chat, DMs, friend requests, World Feed) · Lift ban.
// Every click is written to CommunityModerationLog.
const REPORT_STATUSES = ['open', 'archived', 'banned', 'deleted'];
const REPORT_GROUPS = {
    radio: ['episode', 'talk', 'broadcast'], chat: ['chat'], worldfeed: ['worldfeed', 'comment'], people: ['dm', 'profile'],
    tv: ['golive', 'tv'], memebox: ['meme'], // 13.059 (Salem B.2.5): Go-Live! + unionTV#15, MemeBox
};
/** 22.083 (Salem): "member history in reports": per reported member, how often they were reported and what happened (hidden by thumbs,
 *  auto-reported, removed, chat/World Feed bans, PermaBans, talking bans) with the newest 10 admin actions and their dates. User id 1 only. */
export async function memberHistories(ids) {
    const out = new Map();
    const unique = [...new Set(ids)].slice(0, 100);
    if (!unique.length)
        return out;
    const reports = await db.selectFrom('reports').select(['reported_id', sql `coalesce(status, 'open')`.as('status'), sql `count(*)`.as('n')])
        .where('reported_id', 'in', unique).groupBy(['reported_id', sql `coalesce(status, 'open')`]).execute();
    const autoReports = await db.selectFrom('reports').select(['reported_id', sql `count(*)`.as('n')])
        .where('reported_id', 'in', unique).where('evidence', 'like', '%"auto":true%').groupBy('reported_id').execute();
    const actions = await db.selectFrom('CommunityModerationLog').select(['target_user_id', 'action', 'created_at'])
        .where('target_user_id', 'in', unique).orderBy('id', 'desc').limit(1000).execute();
    const hidden = await db.selectFrom('messages').select(['user_id', sql `count(*)`.as('n')])
        .where('user_id', 'in', unique).where(sql `coalesce(downvotes, 0) - coalesce(upvotes, 0) >= 5`).groupBy('user_id').execute().catch(() => []);
    for (const id of unique) {
        const byStatus = Object.fromEntries(reports.filter(r => r.reported_id === id).map(r => [r.status, Number(r.n)]));
        const theirs = actions.filter(a => a.target_user_id === id);
        const count = (names) => theirs.filter(a => names.includes(a.action)).length;
        out.set(id, {
            reports: byStatus, totalReports: Object.values(byStatus).reduce((a, b) => a + Number(b), 0),
            autoReports: Number(autoReports.find(r => r.reported_id === id)?.n || 0), hiddenToday: Number(hidden.find(h => h.user_id === id)?.n || 0),
            removed: count(['removeContent']), chatBans: count(['banChats']), worldFeedBans: count(['banWorldFeed']), permabans: count(['permaban']),
            talkingBans: count(['ban']), recent: theirs.slice(0, 10).map(a => ({ action: a.action, at: a.created_at })),
        });
    }
    return out;
}
async function requireTopAdmin(req, res) {
    if (await isTopAdmin(req.user?.userId))
        return true;
    fail(res, 403, 'Only the top admin can see reports.');
    return false;
}
/** 22.036 (Salem, answer 2: "they can see everything"): a UnionRadio moderator (uA) may READ every report. Only who posted an
 *  anonymous thing stays hidden from them (Salem 22.034), and every button on a report stays the top admins' only. */
export function maskAnonymousReport(report) {
    const e = report.evidence || {};
    if (!e.anonymous && !e.shownAs && !e.anonPosterId)
        return report;
    const { anonPosterId, host, ...rest } = e;
    return { ...report, reported_id: null, reported: 'Anonymous', evidence: { ...rest, anonymous: true, hiddenFromModerator: true } };
}
router.get('/admin/reports', authenticate, async (req, res) => {
    try {
        const powers = await adminPowers(req.user?.userId);
        if (!powers.topAdmin && !powers.radioModerator)
            return fail(res, 403, 'Only the top admin can see reports.');
        const readOnly = !powers.topAdmin;
        const status = REPORT_STATUSES.includes(String(req.query.status)) ? String(req.query.status) : 'open';
        // 13.055: one list for every report (radio included); `group` narrows it: radio, chat, worldfeed, people, all.
        const group = REPORT_GROUPS[String(req.query.group)] || null;
        let query = db.selectFrom('reports as r')
            .leftJoin('users as a', 'a.id', 'r.reporter_id').leftJoin('users as b', 'b.id', 'r.reported_id')
            .leftJoin('CommunityBans as ban', 'ban.user_id', 'r.reported_id')
            .select(['r.id', 'r.reason', 'r.reason_kind', 'r.context', 'r.evidence', 'r.created_at', 'r.status', 'r.handled_at', 'r.reporter_id', 'r.reported_id',
            'a.username as reporter', 'b.username as reported', 'ban.id as ban_id', 'b.is_banned_from_chats as chats_banned',
            'b.is_banned_from_worldfeed as worldfeed_banned', 'b.is_permabanned as permabanned'])
            .where(sql `coalesce(r.status, 'open')`, '=', status);
        if (group)
            query = query.where('r.context', 'in', group);
        const rows = await query.orderBy('r.id', 'desc').limit(100).execute();
        let countQuery = db.selectFrom('reports').select([sql `coalesce(status, 'open')`.as('status'), sql `count(*)`.as('n')]);
        if (group)
            countQuery = countQuery.where('context', 'in', group);
        const counts = await countQuery.groupBy(sql `coalesce(status, 'open')`).execute();
        // 22.083 (Salem): the reported member's past hides and bans, for user id 1 only (never for the read-only moderator).
        const history = Number(req.user?.userId) === 1 ? await memberHistories(rows.map(r => r.reported_id).filter((id) => !!id)) : null;
        res.json({
            reports: rows.map(({ evidence, ban_id, chats_banned, worldfeed_banned, permabanned, ...row }) => {
                let parsed = null;
                try {
                    parsed = evidence ? JSON.parse(evidence) : null;
                }
                catch {
                    parsed = null;
                }
                const report = { ...row, evidence: parsed, banned: !!ban_id, auto: !!parsed?.auto, chatsBanned: Number(chats_banned) === 1,
                    worldFeedBanned: Number(worldfeed_banned) === 1, permabanned: Number(permabanned) === 1 };
                if (history && row.reported_id)
                    report.history = history.get(row.reported_id) || null;
                return readOnly ? maskAnonymousReport(report) : report;
            }),
            readOnly,
            counts: Object.fromEntries(counts.map(c => [c.status, Number(c.n)])),
        });
    }
    catch (error) {
        console.error('[FRIENDS] Admin reports failed:', error);
        fail(res, 500, 'Failed to load reports');
    }
});
// 13.055 (Salem, question K): + ban from the chat rooms, ban from the World Feed, PermaBan (and lifting each). These are the
// switches on `users` (site-bans.ts), so each can also be undone by hand. User 1 / admin accounts are never banned.
// 13.059 (Salem B.2.5): + restoreContent (bring a removed thing back = DeletedContent is_deleted 0, back within ~30 s; never auto-deleted
// again) and banVisitor / unbanVisitor (a logged-out visitor who posted a Share-A-Thought or Go-Live!: their browser + connection).
const ADMIN_ACTIONS = ['archive', 'delete', 'removeContent', 'ban', 'unban', 'reopen',
    'banChats', 'unbanChats', 'banWorldFeed', 'unbanWorldFeed', 'permaban', 'unpermaban', 'restoreContent', 'banVisitor', 'unbanVisitor'];
const SWITCH_ACTIONS = {
    banChats: ['is_banned_from_chats', true], unbanChats: ['is_banned_from_chats', false],
    banWorldFeed: ['is_banned_from_worldfeed', true], unbanWorldFeed: ['is_banned_from_worldfeed', false],
    permaban: ['is_permabanned', true], unpermaban: ['is_permabanned', false],
};
router.post('/admin/reports/:id/action', authenticate, async (req, res) => {
    try {
        if (!(await requireTopAdmin(req, res)))
            return;
        const adminId = req.user.userId;
        const id = asUserId(req.params.id);
        const action = ADMIN_ACTIONS.includes(req.body?.action) ? req.body.action : null;
        if (!id || !action)
            return fail(res, 400, 'Unknown report or button.');
        const report = await db.selectFrom('reports').select(['id', 'reported_id', 'context', 'evidence']).where('id', '=', id).executeTakeFirst();
        if (!report)
            return fail(res, 404, 'That report no longer exists.');
        const target = report.reported_id;
        let status = null;
        let note = '';
        if (action === 'archive')
            status = 'archived';
        if (action === 'delete')
            status = 'deleted';
        if (action === 'reopen')
            status = 'open';
        if (action === 'ban') {
            if (!target)
                return fail(res, 400, 'This report has no account to ban (it was a guest).');
            if (await isTopAdmin(target))
                return fail(res, 400, 'An admin account cannot be banned.');
            await db.insertInto('CommunityBans').values({ user_id: target, report_id: id, banned_by: adminId }).onConflict(oc => oc.column('user_id').doNothing()).execute();
            forgetBan(target);
            status = 'banned';
        }
        if (action === 'unban') {
            if (!target)
                return fail(res, 400, 'This report has no account.');
            await db.deleteFrom('CommunityBans').where('user_id', '=', target).execute();
            forgetBan(target);
            status = 'archived';
        }
        if (SWITCH_ACTIONS[action]) {
            if (!target)
                return fail(res, 400, 'This report has no account (it was a guest).');
            if (await isTopAdmin(target))
                return fail(res, 400, 'An admin account cannot be banned.');
            const [column, on] = SWITCH_ACTIONS[action];
            if (!(await setAccountSwitch(target, column, on)))
                return fail(res, 400, 'That account cannot be changed.');
            note = `${action} done`;
            if (on)
                status = 'archived';
        }
        if (action === 'removeContent') {
            let evidence = {};
            try {
                evidence = JSON.parse(report.evidence || '{}');
            }
            catch {
                evidence = {};
            }
            // 13.055: radio episodes and talks too (deleted with their file); a World Feed post goes with its replies and votes.
            const radioLike = ['episode', 'talk', 'golive', 'tv'].includes(String(report.context)); // 13.059: + Go-Live!, unionTV#15
            const removedId = asUserId(radioLike ? evidence.episodeId : evidence.messageId ?? evidence.postId ?? evidence.commentId);
            // 13.056 (Salem MM): every removal here is kept in DeletedContent (is_deleted 1; set 0 to bring it back).
            const soft = { reason: `removed by an admin from report #${id}`, deletedBy: adminId };
            if (report.context === 'chat' && removedId)
                await softDelete('chat', removedId, soft);
            else if (report.context === 'worldfeed' && removedId)
                await removeWorldFeedPost(removedId, soft);
            else if (report.context === 'comment' && asUserId(evidence.commentId))
                await softDelete('comment', asUserId(evidence.commentId), soft);
            else if (radioLike && removedId) {
                const deleted = await deleteEpisodeById(removedId, soft);
                if (deleted)
                    noteRadio('admin_delete', true, { episodeId: deleted.id, broadcastId: deleted.broadcast_id, userId: deleted.user_id, note: `"${deleted.name}" deleted from report #${id}` });
            }
            else if (report.context === 'meme' && asUserId(evidence.postId))
                await softDelete('meme', asUserId(evidence.postId), soft); // 13.059
            else
                return fail(res, 400, 'Only a chat message, World Feed post or comment, a MemeBox post, or a UnionRadio/unionTV item can be removed. (The report keeps its copy.)');
            note = 'removed';
        }
        if (action === 'restoreContent') {
            let evidence = {};
            try {
                evidence = JSON.parse(report.evidence || '{}');
            }
            catch {
                evidence = {};
            }
            const radioLike = ['episode', 'talk', 'golive', 'tv'].includes(String(report.context));
            const kind = radioLike ? 'episode' : report.context === 'meme' ? 'meme' : report.context === 'comment' ? 'comment' : report.context;
            const itemId = asUserId(radioLike ? evidence.episodeId : report.context === 'comment' ? evidence.commentId : evidence.messageId ?? evidence.postId);
            if (!itemId)
                return fail(res, 400, 'This report does not say which item it was.');
            const result = await db.updateTable('DeletedContent').set({ is_deleted: 0 }).where('kind', '=', String(kind)).where('item_id', '=', itemId)
                .where('is_deleted', '=', 1).executeTakeFirst();
            if (!Number(result.numUpdatedRows))
                return fail(res, 404, 'Nothing removed to bring back (it is still there, or was never removed).');
            note = 'it comes back within about 30 seconds';
            status = 'archived';
        }
        if (action === 'banVisitor' || action === 'unbanVisitor') {
            let evidence = {};
            try {
                evidence = JSON.parse(report.evidence || '{}');
            }
            catch {
                evidence = {};
            }
            const posterId = asUserId(evidence.anonPosterId);
            if (!posterId)
                return fail(res, 400, 'This report is not about a logged-out visitor.');
            await db.updateTable('AnonymousPosters').set({ is_banned: action === 'banVisitor' ? 1 : 0 }).where('id', '=', posterId).execute();
            note = action === 'banVisitor' ? 'that visitor (browser + connection) can no longer post' : 'visitor ban lifted';
            if (action === 'banVisitor')
                status = 'banned';
        }
        if (status)
            await db.updateTable('reports').set({ status, handled_by: adminId, handled_at: new Date().toISOString() }).where('id', '=', id).execute();
        await db.insertInto('CommunityModerationLog').values({ report_id: id, admin_id: adminId, action, target_user_id: target }).execute();
        res.json({ success: true, status, note });
    }
    catch (error) {
        console.error('[FRIENDS] Admin action failed:', error);
        fail(res, 500, 'That button failed on our side. Please try again.');
    }
});
export default router;
//# sourceMappingURL=friends.js.map