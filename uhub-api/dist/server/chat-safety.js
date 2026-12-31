// README 22.083 / 32.9 and 32.13 (Salem, MiiiiniPatchUpdate): user id 1's chat tools and member-room invite links.
//   Admin Hub → 🛡 Chat safety (user id 1 only):
//     GET    /api/admin/chat-safety                     raid locks, hold words, held messages (newest first)
//     POST   /api/admin/chat-safety/raid-lock           { room, minutes: 15 | 180 | 0 }  members-only for 15 minutes / 3 hours / open again
//     POST   /api/admin/chat-safety/hold-words          { word }   add a word or phrase to the hold list
//     DELETE /api/admin/chat-safety/hold-words          { word }   take it off
//     POST   /api/admin/chat-safety/held/:id/release    let a held message through (posted as written)
//     POST   /api/admin/chat-safety/held/:id/delete     throw it away (the writer is not told which word)
//   Admin Hub → 🏛 Passed motions wall (user id 1 only for now):
//     GET    /api/admin/motions/passed                  every motion that passed, newest first, with its page and votes
//     GET    /api/chat/passed-motions                   the SAME list for everyone, answered only while PASSED_WALL_PUBLIC is true
//                                                       (README 32.10: how a later coder or AI agent makes the wall public)
//   Member-room invite links (the room's maker; README 32.12):
//     POST   /api/chatrooms/:id/private                 { private: true|false }  invite-only or open to every member
//     POST   /api/chatrooms/:id/invites                 { hours: 1 | 24 | 168 }   a new link that ends after that many hours
//     GET    /api/chatrooms/:id/invites                 the room's links that still work
//     POST   /api/chatrooms/invites/:token/revoke       end a link early
//     POST   /api/chatrooms/invites/:token/join         a signed-in member comes in by the link (?uhubinvite=<token>)
import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';
import { isTopAdmin } from './community.js';
import { accountBans, CHATS_BAN_TEXT } from './site-bans.js';
import { CHAT_PAGE_NAMES, chatRoomAccess } from './chat-rooms.js';
import { cleanHoldWord, forgetHoldWords, HOLD_WORD_MAX, RAID_LOCK_MINUTES, raidLockList, setRaidLock } from './chat-extras.js';
import { releaseHeldMessage } from './chat.js';
import { cycleName } from './chat-days.js';
const router = Router();
const SITE_OWNER = 1;
const ownerOnly = (req, res) => {
    if (Number(req.user?.userId) === SITE_OWNER)
        return true;
    res.status(403).json({ error: 'Only user id 1 can use the chat safety tools.' });
    return false;
};
export const HOLD_WORDS_MAX = 500;
// ---------------------------------------------------------------- 🛡 Chat safety
router.get('/api/admin/chat-safety', requireAuth, async (req, res) => {
    if (!ownerOnly(req, res))
        return;
    try {
        const words = await db.selectFrom('ChatHoldWords').select(['word', 'added_at']).orderBy('word').execute();
        const held = await db.selectFrom('ChatHeldMessages as h').leftJoin('users as u', 'u.id', 'h.user_id')
            .select(['h.id', 'h.room', 'h.user_id', 'h.is_anonymous', 'h.anonymous_username', 'h.content', 'h.picture_url', 'h.word', 'h.created_at', 'h.status',
            'h.handled_at', 'u.username'])
            .orderBy('h.id', 'desc').limit(200).execute();
        res.set('Cache-Control', 'no-store').json({
            raidLocks: raidLockList(), choices: RAID_LOCK_MINUTES, holdWords: words, holdWordMax: HOLD_WORD_MAX,
            held: held.map(h => ({ id: h.id, room: h.room, who: h.is_anonymous ? `${h.anonymous_username || 'Anonymous'}${h.user_id ? ` (member ${h.username || h.user_id})` : ' (guest)'}` : h.username || 'a member',
                content: h.content, picture: h.picture_url, word: h.word, createdAt: h.created_at, status: h.status, handledAt: h.handled_at })),
        });
    }
    catch (error) {
        console.error('[CHAT SAFETY] list failed:', error);
        res.status(500).json({ error: 'Could not load the chat safety tools' });
    }
});
router.post('/api/admin/chat-safety/raid-lock', requireAuth, async (req, res) => {
    if (!ownerOnly(req, res))
        return;
    const room = String(req.body?.room || '');
    const minutes = Number(req.body?.minutes);
    if (chatRoomAccess(room, true) !== 'ok')
        return res.status(400).json({ error: 'Unknown chat room.' });
    if (minutes !== 0 && !RAID_LOCK_MINUTES.includes(minutes))
        return res.status(400).json({ error: 'Pick 15 minutes or 3 hours.' });
    const until = await setRaidLock(room, minutes, SITE_OWNER);
    console.log(`[CHAT SAFETY] ${room} ${minutes ? `members-only for ${minutes} minutes` : 'open again'} (user 1)`);
    res.json({ room, until: until ? new Date(until).toISOString() : null, raidLocks: raidLockList() });
});
router.post('/api/admin/chat-safety/hold-words', requireAuth, async (req, res) => {
    if (!ownerOnly(req, res))
        return;
    const word = cleanHoldWord(req.body?.word);
    if (word.length < 2 || word.length > HOLD_WORD_MAX)
        return res.status(400).json({ error: `A word or phrase of 2 to ${HOLD_WORD_MAX} characters.` });
    const { n } = await db.selectFrom('ChatHoldWords').select(db.fn.countAll().as('n')).executeTakeFirstOrThrow();
    if (Number(n) >= HOLD_WORDS_MAX)
        return res.status(429).json({ error: `The list holds up to ${HOLD_WORDS_MAX} words.` });
    await db.insertInto('ChatHoldWords').values({ word, added_by: SITE_OWNER, added_at: new Date().toISOString() }).onConflict(oc => oc.column('word').doNothing()).execute();
    forgetHoldWords();
    res.status(201).json({ word });
});
router.delete('/api/admin/chat-safety/hold-words', requireAuth, async (req, res) => {
    if (!ownerOnly(req, res))
        return;
    const word = cleanHoldWord(req.body?.word);
    await db.deleteFrom('ChatHoldWords').where('word', '=', word).execute();
    forgetHoldWords();
    res.json({ removed: word });
});
router.post('/api/admin/chat-safety/held/:id/release', requireAuth, async (req, res) => {
    if (!ownerOnly(req, res))
        return;
    try {
        const ok = releaseHeldMessage ? await releaseHeldMessage(Number(req.params.id), SITE_OWNER) : false;
        if (!ok)
            return res.status(404).json({ error: 'That message was already handled.' });
        res.json({ released: true });
    }
    catch (error) {
        console.error('[CHAT SAFETY] release failed:', error);
        res.status(500).json({ error: 'That did not work. Please try again.' });
    }
});
router.post('/api/admin/chat-safety/held/:id/delete', requireAuth, async (req, res) => {
    if (!ownerOnly(req, res))
        return;
    const result = await db.updateTable('ChatHeldMessages').set({ status: 'deleted', handled_by: SITE_OWNER, handled_at: new Date().toISOString() })
        .where('id', '=', Number(req.params.id)).where('status', '=', 'held').executeTakeFirst();
    if (!Number(result.numUpdatedRows))
        return res.status(404).json({ error: 'That message was already handled.' });
    res.json({ deleted: true });
});
// ---------------------------------------------------------------- 🏛 Passed motions wall
// README 32.10: to make the wall public, set PASSED_WALL_PUBLIC to true (and show the wall in the chat window, see the README). Until then
// only user id 1 sees it in the Admin Hub; the public route answers 404 so nothing leaks early.
export const PASSED_WALL_PUBLIC = false;
async function passedMotions() {
    const rows = await db.selectFrom('ChatMotions as m').leftJoin('users as u', 'u.id', 'm.user_id')
        .select(['m.id', 'm.number', 'm.page', 'm.cycle', 'm.title', 'm.body', 'm.yes_votes', 'm.no_votes', 'm.closed_at', 'u.username as maker'])
        .where('m.result', '=', 'passed').orderBy('m.closed_at', 'desc').orderBy('m.number', 'asc').limit(500).execute();
    return rows.map(r => ({ id: r.id, number: r.number, page: r.page, pageName: (CHAT_PAGE_NAMES[r.page - 1] || `Page ${r.page}`).replace(/^SisterUnion\d{3}/, ''), cycle: r.cycle,
        cycleName: cycleName(r.cycle), title: r.title, body: r.body, yes: Number(r.yes_votes) || 0, no: Number(r.no_votes) || 0, passedAt: r.closed_at,
        maker: r.maker || 'a member' }));
}
router.get('/api/admin/motions/passed', requireAuth, async (req, res) => {
    if (Number(req.user?.userId) !== SITE_OWNER)
        return res.status(403).json({ error: 'Only user id 1 can see the passed motions wall for now.' });
    res.set('Cache-Control', 'no-store').json({ motions: await passedMotions(), public: PASSED_WALL_PUBLIC });
});
router.get('/api/chat/passed-motions', async (_req, res) => {
    if (!PASSED_WALL_PUBLIC)
        return res.status(404).json({ error: 'Not found' });
    res.set('Cache-Control', 'private, max-age=60').json({ motions: await passedMotions() });
});
// ---------------------------------------------------------------- invite links for member-made rooms
export const INVITE_HOURS = [1, 24, 168];
export const INVITES_PER_ROOM = 20;
const toId = (value) => { const n = Number.parseInt(String(value ?? ''), 10); return Number.isInteger(n) && n > 0 ? n : null; };
async function makerRoom(req, res) {
    const id = toId(req.params.id);
    const room = id ? await db.selectFrom('user_chatrooms').select(['id', 'creator_id', 'title', 'is_private']).where('id', '=', id).executeTakeFirst() : null;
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
router.post('/api/chatrooms/:id/private', requireAuth, async (req, res) => {
    const room = await makerRoom(req, res);
    if (!room)
        return;
    const on = req.body?.private === true;
    await db.updateTable('user_chatrooms').set({ is_private: on ? 1 : 0 }).where('id', '=', room.id).execute();
    res.json({ id: room.id, private: on });
});
router.post('/api/chatrooms/:id/invites', requireAuth, async (req, res) => {
    const room = await makerRoom(req, res);
    if (!room)
        return;
    const hours = Number(req.body?.hours);
    if (!INVITE_HOURS.includes(hours))
        return res.status(400).json({ error: 'Pick 1 hour, 1 day or 7 days.' });
    const now = new Date();
    const { n } = await db.selectFrom('ChatroomInvites').select(db.fn.countAll().as('n')).where('room_id', '=', room.id)
        .where('revoked_at', 'is', null).where('expires_at', '>', now.toISOString()).executeTakeFirstOrThrow();
    if (Number(n) >= INVITES_PER_ROOM)
        return res.status(429).json({ error: `A room can have up to ${INVITES_PER_ROOM} working links. End one first.` });
    const token = randomBytes(18).toString('base64url');
    const expires = new Date(now.getTime() + hours * 3600000).toISOString();
    await db.insertInto('ChatroomInvites').values({ token, room_id: room.id, created_by: req.user.userId, created_at: now.toISOString(), expires_at: expires, uses: 0, revoked_at: null }).execute();
    // Making a link turns the room invite-only (that is what a link is for); the maker can open it again.
    if (!Number(room.is_private))
        await db.updateTable('user_chatrooms').set({ is_private: 1 }).where('id', '=', room.id).execute();
    res.status(201).json({ token, expiresAt: expires, link: `/?uhubinvite=${token}` });
});
router.get('/api/chatrooms/:id/invites', requireAuth, async (req, res) => {
    const room = await makerRoom(req, res);
    if (!room)
        return;
    const rows = await db.selectFrom('ChatroomInvites').select(['token', 'created_at', 'expires_at', 'uses']).where('room_id', '=', room.id)
        .where('revoked_at', 'is', null).where('expires_at', '>', new Date().toISOString()).orderBy('created_at', 'desc').execute();
    res.set('Cache-Control', 'no-store').json({ private: !!Number(room.is_private), invites: rows.map(r => ({ token: r.token, createdAt: r.created_at, expiresAt: r.expires_at, uses: r.uses, link: `/?uhubinvite=${r.token}` })) });
});
router.post('/api/chatrooms/invites/:token/revoke', requireAuth, async (req, res) => {
    const invite = await db.selectFrom('ChatroomInvites').select(['token', 'room_id']).where('token', '=', String(req.params.token)).executeTakeFirst();
    if (!invite)
        return res.status(404).json({ error: 'That link does not exist.' });
    req.params.id = String(invite.room_id);
    if (!(await makerRoom(req, res)))
        return;
    await db.updateTable('ChatroomInvites').set({ revoked_at: new Date().toISOString() }).where('token', '=', invite.token).execute();
    res.json({ revoked: true });
});
router.post('/api/chatrooms/invites/:token/join', requireAuth, async (req, res) => {
    try {
        const me = req.user.userId;
        const token = String(req.params.token || '');
        if (!/^[A-Za-z0-9_-]{16,40}$/.test(token))
            return res.status(404).json({ error: 'That invite link does not work.' });
        if ((await accountBans(me)).chatsBanned)
            return res.status(403).json({ error: CHATS_BAN_TEXT });
        const invite = await db.selectFrom('ChatroomInvites').selectAll().where('token', '=', token).executeTakeFirst();
        if (!invite || invite.revoked_at)
            return res.status(404).json({ error: 'That invite link was ended by the room\'s maker.' });
        if (Date.parse(invite.expires_at) <= Date.now())
            return res.status(410).json({ error: 'That invite link has run out. Ask the room\'s maker for a new one.' });
        const banned = await db.selectFrom('user_chatroom_bans').select('id').where('room_id', '=', invite.room_id).where('user_id', '=', me).executeTakeFirst();
        if (banned)
            return res.status(403).json({ error: "This chat room's maker banned you from it." });
        const room = await db.selectFrom('user_chatrooms').select(['id', 'title']).where('id', '=', invite.room_id).executeTakeFirst();
        if (!room)
            return res.status(404).json({ error: 'That chat room no longer exists.' });
        const added = await db.insertInto('user_chatroom_members').values({ room_id: room.id, user_id: me, added_at: new Date().toISOString(), invite_token: token })
            .onConflict(oc => oc.columns(['room_id', 'user_id']).doNothing()).executeTakeFirst();
        if (Number(added.numInsertedOrUpdatedRows || 0))
            await db.updateTable('ChatroomInvites').set(eb => ({ uses: eb('uses', '+', 1) })).where('token', '=', token).execute();
        res.json({ room: { id: room.id, title: room.title }, chat: `u${room.id}` });
    }
    catch (error) {
        console.error('[CHATROOMS] invite join failed:', error);
        res.status(500).json({ error: 'That did not work. Please try again.' });
    }
});
export default router;
//# sourceMappingURL=chat-safety.js.map