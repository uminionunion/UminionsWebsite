// README 13.055 (Salem, question K note): member-made chat rooms, uHome-Hub chat #10 → "+ User Created Chatrooms:>".
// A signed-in member makes a room with its own name (unique, up to 5 rooms each); only signed-in members can go in.
// The room's maker can ban someone from it (from the message menu, by clicking one of their messages): that member is
// taken out of the room at once and cannot come back in. The maker can also lift the ban. The top admin can do both too.
//   GET  /api/chatrooms                 every room (newest activity first): name, maker, how many are in it, is it mine
//   POST /api/chatrooms                 { title } make a room
//   POST /api/chatrooms/:id/ban         { messageId } or { username }   (maker / top admin)
//   POST /api/chatrooms/:id/unban       { userId }                      (maker / top admin)
//   GET  /api/chatrooms/:id/bans        who is banned from it           (maker / top admin)
// The room itself is the Socket.IO room `userroom-<id>` (chat.ts, chat-rooms.ts).
import { Router } from 'express';
import { sql } from 'kysely';
import { db } from './db.js';
import { requireAuth, authenticateOptional } from './auth-middleware.js';
import { accountBans, CHATS_BAN_TEXT } from './site-bans.js';
import { isTalkingBanned, isTopAdmin, TALKING_BANNED_TEXT } from './community.js';
import { chatPresence, kickFromUserRoom } from './chat.js';
const router = Router();
export const ROOMS_PER_MEMBER = 5;
export const ROOM_TITLE_MAX = 40;
const toId = (value) => {
    const n = Number.parseInt(String(value ?? ''), 10);
    return Number.isInteger(n) && n > 0 ? n : null;
};
const cleanTitle = (value) => String(value ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
router.get('/api/chatrooms', authenticateOptional, async (req, res) => {
    try {
        const me = req.user?.userId ?? null;
        const rooms = await db.selectFrom('user_chatrooms as r').leftJoin('users as u', 'u.id', 'r.creator_id')
            .select(['r.id', 'r.title', 'r.creator_id', 'r.created_at', 'r.last_active_at', 'r.is_private', 'u.username as creator'])
            .orderBy('r.last_active_at', 'desc').orderBy('r.id', 'desc').limit(200).execute();
        // 22.083: invite-only rooms show with a lock; mayEnter = the maker, user 1, or someone who came in by an invite link.
        const memberOf = me ? new Set((await db.selectFrom('user_chatroom_members').select('room_id').where('user_id', '=', me).execute()).map(m => m.room_id)) : new Set();
        const bannedFrom = me
            ? new Set((await db.selectFrom('user_chatroom_bans').select('room_id').where('user_id', '=', me).execute()).map(b => b.room_id))
            : new Set();
        const online = chatPresence();
        res.json({
            rooms: rooms.map(r => ({
                id: r.id, title: r.title, creator: r.creator || 'a member', createdAt: r.created_at, isMine: !!me && r.creator_id === me,
                bannedMe: bannedFrom.has(r.id), online: online[`userroom-${r.id}`] || 0,
                isPrivate: Number(r.is_private) === 1, mayEnter: !!me && (Number(r.is_private) !== 1 || r.creator_id === me || me === 1 || memberOf.has(r.id)),
            })),
            perMember: ROOMS_PER_MEMBER,
        });
    }
    catch (error) {
        console.error('[CHATROOMS] list failed:', error);
        res.status(500).json({ error: 'Could not load the chat rooms' });
    }
});
// 22.053 (Salem): one member-made room, for a shared link (?uhubchat=u<id>); the same shape as a row of the list above (which shows
// only the 200 most active rooms). 404 = the room was removed.
router.get('/api/chatrooms/:id', authenticateOptional, async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0)
            return res.status(400).json({ error: 'Invalid room' });
        const me = req.user?.userId ?? null;
        const r = await db.selectFrom('user_chatrooms as r').leftJoin('users as u', 'u.id', 'r.creator_id')
            .select(['r.id', 'r.title', 'r.creator_id', 'r.created_at', 'u.username as creator']).where('r.id', '=', id).executeTakeFirst();
        if (!r)
            return res.status(404).json({ error: 'That chat room was removed.' });
        const bannedMe = me ? Boolean(await db.selectFrom('user_chatroom_bans').select('room_id').where('room_id', '=', id).where('user_id', '=', me).executeTakeFirst()) : false;
        res.json({ room: { id: r.id, title: r.title, creator: r.creator || 'a member', createdAt: r.created_at, isMine: !!me && r.creator_id === me,
                bannedMe, online: chatPresence()[`userroom-${r.id}`] || 0 } });
    }
    catch (error) {
        console.error('[CHATROOMS] one room failed:', error);
        res.status(500).json({ error: 'Could not load the chat room' });
    }
});
router.post('/api/chatrooms', requireAuth, async (req, res) => {
    try {
        const me = req.user.userId;
        const title = cleanTitle(req.body?.title);
        if (title.length < 3 || title.length > ROOM_TITLE_MAX)
            return res.status(400).json({ error: `Give the room a name of 3 to ${ROOM_TITLE_MAX} characters.` });
        if (await isTalkingBanned(me))
            return res.status(403).json({ error: TALKING_BANNED_TEXT });
        if ((await accountBans(me)).chatsBanned)
            return res.status(403).json({ error: CHATS_BAN_TEXT });
        const taken = await db.selectFrom('user_chatrooms').select('id').where(sql `lower(title) = ${title.toLowerCase()}`).executeTakeFirst();
        if (taken)
            return res.status(409).json({ error: 'A room with that name already exists. Pick another name.' });
        const { n } = await db.selectFrom('user_chatrooms').select(db.fn.countAll().as('n')).where('creator_id', '=', me).executeTakeFirstOrThrow();
        if (Number(n) >= ROOMS_PER_MEMBER)
            return res.status(429).json({ error: `Each member can make up to ${ROOMS_PER_MEMBER} chat rooms.` });
        const row = await db.insertInto('user_chatrooms').values({ creator_id: me, title, password: null, background_color: null, font_color: null })
            .returning('id').executeTakeFirstOrThrow();
        res.status(201).json({ id: row.id, title });
    }
    catch (error) {
        console.error('[CHATROOMS] make failed:', error);
        res.status(500).json({ error: 'The room could not be made' });
    }
});
/** The room, if the signed-in member made it (or is the top admin). */
async function ownRoom(req, res) {
    const roomId = toId(req.params.id);
    const room = roomId ? await db.selectFrom('user_chatrooms').select(['id', 'creator_id', 'title']).where('id', '=', roomId).executeTakeFirst() : null;
    if (!room) {
        res.status(404).json({ error: 'That chat room no longer exists.' });
        return null;
    }
    if (room.creator_id !== req.user.userId && !(await isTopAdmin(req.user.userId))) {
        res.status(403).json({ error: "Only the room's maker can do that." });
        return null;
    }
    return room;
}
router.post('/api/chatrooms/:id/ban', requireAuth, async (req, res) => {
    try {
        const room = await ownRoom(req, res);
        if (!room)
            return;
        let target = null;
        let anonymously = 0;
        const messageId = toId(req.body?.messageId);
        if (messageId) {
            // By message: works for "Post Anonymously?" messages too, without telling the maker who wrote it.
            const message = await db.selectFrom('messages').select(['user_id', 'room', 'is_anonymous']).where('id', '=', messageId).executeTakeFirst();
            if (!message || message.room !== `userroom-${room.id}`)
                return res.status(404).json({ error: 'That message is not in this room.' });
            target = message.user_id ?? null;
            anonymously = message.is_anonymous ? 1 : 0;
        }
        else if (typeof req.body?.username === 'string') {
            const found = await db.selectFrom('users').select('id').where('username', '=', req.body.username.trim()).executeTakeFirst();
            target = found?.id ?? null;
        }
        // 22.003 (Quest 30): for an anonymous message every refusal reads the same, so the answer can't hint at who wrote it.
        const refuse = (named) => res.status(400).json({ error: anonymously ? 'That message can not be banned from here. You can report it instead.' : named });
        if (!target)
            return refuse('That message was not written by a member account.');
        if (target === room.creator_id || target === req.user.userId)
            return refuse("You can't ban yourself from your own room.");
        if (await isTopAdmin(target))
            return refuse('An admin account cannot be banned.');
        await db.insertInto('user_chatroom_bans').values({ room_id: room.id, user_id: target, banned_by: req.user.userId, banned_anonymously: anonymously })
            .onConflict(oc => oc.columns(['room_id', 'user_id']).doNothing()).execute();
        await kickFromUserRoom(room.id, target);
        res.json({ ok: true, message: `Banned from "${room.title}". They can no longer come into this room.` });
    }
    catch (error) {
        console.error('[CHATROOMS] ban failed:', error);
        res.status(500).json({ error: 'The ban did not work. Please try again.' });
    }
});
router.post('/api/chatrooms/:id/unban', requireAuth, async (req, res) => {
    try {
        const room = await ownRoom(req, res);
        if (!room)
            return;
        // 22.003 (Quest 30): anonymous bans are let back in by the ban's own number (banId); named ones by userId as before.
        const banId = toId(req.body?.banId);
        const target = toId(req.body?.userId);
        if (!banId && !target)
            return res.status(400).json({ error: 'Who should be let back in?' });
        let remove = db.deleteFrom('user_chatroom_bans').where('room_id', '=', room.id);
        remove = banId ? remove.where('id', '=', banId) : remove.where('user_id', '=', target).where('banned_anonymously', '=', 0);
        await remove.execute();
        res.json({ ok: true });
    }
    catch (error) {
        console.error('[CHATROOMS] unban failed:', error);
        res.status(500).json({ error: 'That did not work. Please try again.' });
    }
});
router.get('/api/chatrooms/:id/bans', requireAuth, async (req, res) => {
    try {
        const room = await ownRoom(req, res);
        if (!room)
            return;
        const rows = await db.selectFrom('user_chatroom_bans as b').leftJoin('users as u', 'u.id', 'b.user_id')
            .select(['b.id as banId', 'b.user_id as userId', 'u.username', 'b.created_at as at', 'b.banned_anonymously'])
            .where('b.room_id', '=', room.id).orderBy('b.id', 'desc').execute();
        // 22.003 (Quest 30): a ban made from an anonymous message never shows who it is.
        const bans = rows.map(({ banned_anonymously, ...b }) => (banned_anonymously
            ? { banId: b.banId, userId: null, username: 'An anonymous poster', at: b.at, anonymous: true }
            : { ...b, anonymous: false }));
        res.json({ bans });
    }
    catch (error) {
        console.error('[CHATROOMS] bans failed:', error);
        res.status(500).json({ error: 'Could not load the bans' });
    }
});
export default router;
//# sourceMappingURL=user-chatrooms.js.map