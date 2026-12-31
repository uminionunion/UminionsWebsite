import { keptByAdmin, softDelete } from './soft-delete.js';
import { notifyPhonesLater } from './push.js'; // 22.058: phone notifications
import { db } from './db.js';
import jwt from 'jsonwebtoken';
import { validateInput } from './input-validation.js';
import { JWT_SECRET } from './auth-middleware.js'; // Quest 24: one place reads the secret
import { tokenVersionOk } from './session-cookie.js'; // 21.002
import { isChatroom3, chatroom3Page, chatroom3Unlocked, checkChatroom3Password, mayTryChatroom3 } from './chatroom-lock.js'; // 21.005; 22.015 per room
// ~~import { makeRateLimiter } from './request-guards.js'; const chatBurst = makeRateLimiter(5, 10_000); const chatPerMinute = makeRateLimiter(30, 60_000);~~
// (21.002, out of date: Salem 2026-12-30 set 3 messages a minute, then a one-minute wait; makeChatSendLimiter in chat-days.ts)
import { makeRateLimiter } from './request-guards.js';
const sendTries = makeRateLimiter(20, 10000); // tries of any kind per connection, before checks
// The tests may shorten the minute (UMINION_CHAT_SEND_WAIT_MS, honoured only when NODE_ENV=test), so they don't wait a real minute.
const testSendWait = process.env.NODE_ENV === 'test' ? Number(process.env.UMINION_CHAT_SEND_WAIT_MS) : NaN;
const chatSendLimiter = Number.isFinite(testSendWait) && testSendWait > 0 ? makeChatSendLimiter(CHAT_SENDS_PER_MINUTE, testSendWait, testSendWait) : makeChatSendLimiter();
import { accountBans, CHATS_BAN_TEXT } from './site-bans.js';
import { autoReport, eitherBlocked, isTalkingBanned, TALKING_BANNED_TEXT } from './community.js';
import { anonymousCode, chatRoomAccess, CHAT_MESSAGE_MAX, userRoomId } from './chat-rooms.js';
import { applyVote, voteLevel } from './community-votes.js';
import { CHAT_SENDS_PER_MINUTE, chatNow, makeChatSendLimiter, dayStart, isoTimestamp, localDay, MOTION_TEXT_MAX, pageOfRoom, roomTimeZone, sqliteTime } from './chat-days.js'; // 22.082
import { CHAT_DOTS_ROOM, notePageActivity, setDotsIo, loadPageActivity } from './chat-dots.js'; // 22.082 (Salem F): green dots
import { closeFinishedMotions, makeMotionMessage, motionCapProblem, MotionError, motionRefusal, setMotionsIo } from './chat-motions.js'; // 22.082 (Salem H): chatroom 7 motions
// 22.083 (MiiiiniPatchUpdate, Salem 2026-12-31; README section 32): guests' slow mode, the copy-paste guard, /roll and /flip, @mentions,
// follows, one picture per message, side threads, safe link previews, hold words, raid locks, the pile-on limit and the Chat counts.
import { GUEST_MAX_CHARS, GUEST_WAIT_MS, guestWait, noteGuestPost, hasLink, firstUrl, makeCopyPasteGuard, parseDiceCommand, findMentions, notifyMentions, chatNotice, holdWords, findHoldWord, raidLockedUntil, loadRaidLocks, takeDownvote, DOWNVOTES_PER_PERSON_PER_DAY, bumpDailyStats, noteFirstMessagesMs, claimChatPicture, mayEnterUserRoom, runFollowNotices, purgeOldChat, nightlyArchiveCopy, setExtrasIo, setReplyPoster, } from './chat-extras.js';
import { linkPreview, PREVIEW_FOLDER } from './chat-previews.js';
import { localParts } from './chat-days.js';
import { sendSystemNotice } from './umimail.js';
const copyPaste = makeCopyPasteGuard();
// ===============================================
// README 22.082 (Salem C, E, A, 2026-12-30): each room's day, the midnight move into the archive, and the green dots
// ===============================================
// ~~roomTimezoneMap (rooms 1–3 only, fixed −5/−6/−7/−8 offsets), checkAndArchiveIfNeeded (ran only when someone joined, and only for a
// room with a chat_reset_schedule row, which nothing ever added, so messages piled up for days)~~ (out of date, 22.082). Now:
//   - chat-days.ts gives each page its real time zone (Salem E: #01–#04 Eastern, #05–#06 Central, #07 Mountain, #08 Pacific, #09–#30
//     Eastern; member-made rooms Eastern), so midnight follows daylight saving.
//   - A room shows only messages from its own today (joinRoom / loadPreviousMessages ask for timestamp >= the room's local midnight), so an
//     old message can never show even before the sweeper has moved it.
//   - sweepChatDays() runs at start and every minute: every message from before its room's midnight moves into ChatArchiveMessages (one row
//     per message, the writer's name kept: Salem D), its thumbs go with it, and the room is told to reload (messagesCleared).
//   - The green dots live in chat-dots.ts (one read time per member per page, a small note to the hub windows that watch).
const SWEEP_EVERY_MS = 60000;
let sweeping = false;
/** Moves every message from before its room's local midnight into the archive. Returns how many moved, per room. */
export async function sweepChatDays(now = chatNow()) {
    if (sweeping)
        return {};
    sweeping = true;
    const moved = {};
    try {
        const rooms = await db.selectFrom('messages').select(['room', db.fn.min('timestamp').as('oldest')]).groupBy('room').execute();
        for (const { room, oldest } of rooms) {
            const start = sqliteTime(dayStart(now, roomTimeZone(room)));
            if (!oldest || String(oldest) >= start)
                continue;
            const count = await archiveRoomBefore(room, start);
            if (count) {
                moved[room] = count;
                chatIo?.to(room).emit('messagesCleared', { room }); // the open windows reload: their "today" just began
            }
        }
    }
    catch (error) {
        console.error('[CHAT ARCHIVE] sweep failed:', error);
    }
    finally {
        sweeping = false;
    }
    return moved;
}
async function archiveRoomBefore(room, before) {
    const timeZone = roomTimeZone(room);
    return db.transaction().execute(async (trx) => {
        const rows = await trx.selectFrom('messages').leftJoin('users', 'users.id', 'messages.user_id')
            .select(['messages.id', 'messages.room', 'messages.user_id', 'messages.content', 'messages.is_anonymous', 'messages.anonymous_username',
            'messages.timestamp', 'messages.reply_to_id', 'messages.upvotes', 'messages.downvotes', 'messages.motion_number', 'messages.motion_title',
            'messages.picture_url', 'messages.thread_parent_id', 'messages.system_kind', 'messages.preview_url', 'users.username'])
            .where('messages.room', '=', room)
            // 22.083 (Salem): a side thread moves into the archive with its message, even replies written after midnight.
            .where(eb => eb.or([eb('messages.timestamp', '<', before),
            eb('messages.thread_parent_id', 'in', eb.selectFrom('messages as p').select('p.id').where('p.room', '=', room).where('p.timestamp', '<', before))]))
            .orderBy('messages.id').execute();
        if (!rows.length)
            return 0;
        for (const row of rows) {
            const anonymous = !!Number(row.is_anonymous) || !row.user_id;
            const stamp = isoTimestamp(row.timestamp);
            await trx.insertInto('ChatArchiveMessages').values({
                original_id: row.id, room: row.room, user_id: row.user_id ?? null, username: anonymous ? null : (row.username ?? null), content: row.content,
                is_anonymous: anonymous ? 1 : 0, anonymous_username: anonymous ? (row.anonymous_username || 'Anonymous') : null, timestamp: row.timestamp ?? null,
                reply_to_id: row.reply_to_id ?? null, upvotes: Number(row.upvotes) || 0, downvotes: Number(row.downvotes) || 0,
                motion_number: row.motion_number ?? null, motion_title: row.motion_title ?? null, local_day: stamp ? localDay(new Date(stamp), timeZone) : null,
                picture_url: row.picture_url ?? null, thread_parent_id: row.thread_parent_id ?? null, system_kind: row.system_kind ?? null, preview_url: row.preview_url ?? null,
            }).execute();
        }
        const ids = rows.map(r => r.id);
        for (let i = 0; i < ids.length; i += 500) {
            const part = ids.slice(i, i + 500);
            await trx.deleteFrom('ChatMessageVotes').where('message_id', 'in', part).execute();
            await trx.deleteFrom('messages').where('id', 'in', part).execute();
        }
        console.log(`[CHAT ARCHIVE] ${rows.length} message(s) of ${room} moved into the archive (before ${before} UTC)`);
        return rows.length;
    });
}
let sweepTimer = null;
/** Starts the minute sweeper (index.ts calls setupChat, which calls this once). */
function startChatSweeper() {
    if (sweepTimer)
        return;
    let lastPurge = 0;
    const tick = async () => {
        await sweepChatDays();
        await closeFinishedMotions();
        // 22.083: follow notices every minute (each room at most once an hour per member); the 7-day archive clean-up once an hour; the
        // nightly archive copy into the backups folder once a night after 3 a.m. Eastern.
        await runFollowNotices();
        if (Date.now() - lastPurge > 3600000) {
            lastPurge = Date.now();
            await purgeOldChat();
        }
        await nightlyArchiveCopy();
    };
    void tick();
    sweepTimer = setInterval(() => { void tick(); }, SWEEP_EVERY_MS);
    sweepTimer.unref?.();
}
/** The room's today, as SQLite text ('YYYY-MM-DD HH:MM:SS' UTC): messages at or after it are "today". */
const todayStartOf = (room, now = chatNow()) => sqliteTime(dayStart(now, roomTimeZone(room)));
// 13.044: which rooms the public chat may use, and the anonymous names: chat-rooms.ts (chatRoomAccess, anonymousCode).
// 13.044: how many sockets are in each chatroom right now (numbers only), for the site-health Connections page.
let presenceSource = {};
export const chatPresence = () => Object.fromEntries(Object.entries(presenceSource)
    .map(([room, sockets]) => [room, Object.keys(sockets).length]).filter(([, n]) => n > 0));
// Quest 59: how many of today's newest messages a chat shows the moment it opens.
const FIRST_MESSAGES = 10;
// 22.082 (Salem A): "View More?" brings the rest of today 50 at a time; the archive pages back through earlier days 50 at a time.
const MORE_MESSAGES = 50;
const ARCHIVE_PAGE = 50;
// ===============================================
// README 13.055 (Salem, question K): thumbs, replies, member-made rooms
// ===============================================
let chatIo = null;
/** 22.083: set by setupChat; chat-safety.ts calls it when user id 1 lets a held message through. */
export let releaseHeldMessage = null;
/** A member-made room: exists, and its maker did not ban this member. */
export async function userRoomRefusal(room, userId) {
    const id = userRoomId(room);
    if (!id)
        return null;
    if (!userId)
        return 'You must be logged in to use member-made chat rooms.';
    const found = await db.selectFrom('user_chatrooms').select('id').where('id', '=', id).executeTakeFirst();
    if (!found)
        return 'That chat room no longer exists.';
    const banned = await db.selectFrom('user_chatroom_bans').select('id').where('room_id', '=', id).where('user_id', '=', userId).executeTakeFirst();
    if (banned)
        return "This chat room's maker banned you from it.";
    // 22.083 (Salem): an invite-only member room: only its maker and people who came in by an invite link.
    if (!(await mayEnterUserRoom(id, userId)))
        return 'This chat room is invite-only. Ask its maker for an invite link.';
    return null;
}
/** After a room ban: the banned member's open connections leave the room at once and are told why. */
export async function kickFromUserRoom(roomId, userId) {
    if (!chatIo)
        return;
    const room = `userroom-${roomId}`;
    for (const s of await chatIo.in(room).fetchSockets()) {
        if (s.user?.userId === userId) {
            s.leave(room);
            s.emit('roomBanned', { room, message: "This chat room's maker banned you from it." });
        }
    }
}
const shownName = (row) => (row.is_anonymous || !row.username ? row.anonymous_username || 'Anonymous' : row.username);
/** Messages as the browser gets them: thumbs, the viewer's own vote, and a short copy of the message each one replies to. */
async function formatChatRows(rows, viewerId) {
    const replyIds = [...new Set(rows.map(r => r.reply_to_id).filter((id) => !!id))];
    const replied = replyIds.length
        ? await db.selectFrom('messages').leftJoin('users', 'users.id', 'messages.user_id')
            .select(['messages.id', 'messages.content', 'messages.is_anonymous', 'messages.anonymous_username', 'users.username'])
            .where('messages.id', 'in', replyIds).execute()
        : [];
    const replyMap = new Map(replied.map(r => [r.id, { id: r.id, username: shownName(r), content: r.content.slice(0, 140) }]));
    // 22.082: a reply to a message of an earlier day finds it in the archive (it used to read "(this message was removed)" after midnight).
    const missing = replyIds.filter(id => !replyMap.has(id));
    if (missing.length) {
        const archived = await db.selectFrom('ChatArchiveMessages').select(['original_id', 'content', 'is_anonymous', 'anonymous_username', 'username'])
            .where('original_id', 'in', missing).execute();
        for (const r of archived)
            if (r.original_id)
                replyMap.set(r.original_id, { id: r.original_id, username: shownName(r), content: r.content.slice(0, 140) });
    }
    const ids = rows.map(r => r.id);
    const mine = viewerId && ids.length
        ? await db.selectFrom('ChatMessageVotes').select(['message_id', 'vote_type']).where('user_id', '=', viewerId).where('message_id', 'in', ids).execute()
        : [];
    const myVotes = new Map(mine.map(v => [v.message_id, Number(v.vote_type)]));
    // 22.083: how many side-thread replies each message has ("3 replies"), and the safe link preview made for it.
    const threadCounts = new Map();
    if (ids.length) {
        const counts = await db.selectFrom('messages').select(['thread_parent_id', db.fn.countAll().as('n')])
            .where('thread_parent_id', 'in', ids).groupBy('thread_parent_id').execute();
        for (const c of counts)
            if (c.thread_parent_id)
                threadCounts.set(c.thread_parent_id, Number(c.n) || 0);
    }
    const previewUrls = [...new Set(rows.map(r => r.preview_url).filter((u) => !!u))];
    const previews = new Map();
    if (previewUrls.length) {
        const found = await db.selectFrom('LinkPreviews').selectAll().where('url', 'in', previewUrls).where('status', '=', 'ok').execute();
        for (const p of found)
            previews.set(p.url, { url: p.url, title: p.title || '', site: p.site || '', image: p.image_file ? `/api/uploads/${PREVIEW_FOLDER}/${p.image_file}` : null });
    }
    return rows.map(msg => ({
        id: msg.id,
        content: msg.content,
        username: shownName(msg),
        is_anonymous: !!msg.is_anonymous,
        timestamp: isoTimestamp(msg.timestamp), // 22.082: with a Z, so browsers show the right time (SQLite's text has no time zone)
        upvotes: Number(msg.upvotes) || 0,
        downvotes: Number(msg.downvotes) || 0,
        myVote: myVotes.get(msg.id) || 0,
        motionNumber: msg.motion_number ?? null, // 22.082 (Salem H): shown as "[Motion 301]" in front of the name
        motionTitle: msg.motion_title ?? null,
        picture: msg.picture_url ?? null, // 22.083: one picture per message (hidden with the message when thumbs hide it)
        threadParentId: msg.thread_parent_id ?? null,
        threadCount: threadCounts.get(msg.id) || 0,
        system: msg.system_kind ?? null, // 'roll' | 'flip': written by the server, shown as a system line nobody can fake
        preview: msg.preview_url ? previews.get(msg.preview_url) || null : null,
        replyTo: msg.reply_to_id ? replyMap.get(msg.reply_to_id) || { id: msg.reply_to_id, username: '', content: '(this message was removed)' } : null,
    }));
}
const CHAT_COLUMNS = ['messages.id', 'messages.content', 'messages.is_anonymous', 'messages.timestamp', 'users.username', 'messages.anonymous_username',
    'messages.upvotes', 'messages.downvotes', 'messages.reply_to_id', 'messages.motion_number', 'messages.motion_title',
    'messages.picture_url', 'messages.thread_parent_id', 'messages.system_kind', 'messages.preview_url'];
// ===============================================
// MAIN SETUP FUNCTION
// ===============================================
export function setupChat(io) {
    // 22.025 (v3.6.01, Salem): `anonymous` = a logged-out visitor, or a member with "Post Anonymously?" on. They are left out of Users Online
    // and counted instead ("Anonymous Ppl: N", event updateAnonymousCount).
    const usersInRooms = {};
    const sendRoomPeople = (room) => {
        const people = Object.values(usersInRooms[room] || {});
        io.to(room).emit('updateUserList', people.filter(p => !p.anonymous).map(p => ({ username: p.username })));
        io.to(room).emit('updateAnonymousCount', { room, count: people.filter(p => p.anonymous).length });
    };
    const setPostsAnonymously = (socket, on) => {
        if (!socket.user)
            return; // a logged-out visitor is always anonymous
        const next = !!on;
        if (!!socket.data.postsAnonymously === next)
            return;
        socket.data.postsAnonymously = next;
        for (const room in usersInRooms) {
            const me = usersInRooms[room][socket.id];
            if (me && me.anonymous !== next) {
                me.anonymous = next;
                sendRoomPeople(room);
            }
        }
    };
    chatIo = io; // 13.055
    presenceSource = usersInRooms; // 13.044: read (counts only) by the site-health Connections page
    // 22.082: the green dots and the motions tell the right sockets about changes; the minute sweeper moves old days into the archive.
    setDotsIo(io);
    setMotionsIo(io);
    setExtrasIo(io); // 22.083: follows (is the member reading the room right now?)
    void loadPageActivity();
    void loadRaidLocks(); // 22.083: raid locks survive a restart
    startChatSweeper();
    const saveAndSend = async (a) => {
        const newMessage = a.isMotion && a.userId
            ? await makeMotionMessage({ userId: a.userId, room: a.room, content: a.content, title: a.motionTitle || '', replyToId: a.replyToId })
            : await db.insertInto('messages').values({
                content: a.content, room: a.room, user_id: a.userId, is_anonymous: (a.isAnon ? 1 : 0), anonymous_username: a.anonymousUsername,
                reply_to_id: a.replyToId, thread_parent_id: a.threadParentId, picture_url: a.pictureUrl, system_kind: a.systemKind,
            }).returningAll().executeTakeFirst();
        if (!newMessage)
            return null;
        const ownRoomId = userRoomId(a.room);
        if (ownRoomId)
            await db.updateTable('user_chatrooms').set({ last_active_at: new Date().toISOString() }).where('id', '=', ownRoomId).execute();
        const [formatted] = await formatChatRows([{ ...newMessage, username: a.isAnon ? null : a.displayUsername }], null);
        const messageForClient = { ...formatted, username: a.displayUsername, is_anonymous: a.isAnon };
        io.to(a.room).emit('receiveMessage', messageForClient);
        if (a.threadParentId) {
            const { n } = await db.selectFrom('messages').select(db.fn.countAll().as('n')).where('thread_parent_id', '=', a.threadParentId).executeTakeFirstOrThrow();
            io.to(a.room).emit('threadCount', { id: a.threadParentId, count: Number(n) || 0 });
        }
        const shown = a.isAnon ? null : a.displayUsername;
        const { replyToId } = a;
        if (replyToId)
            void notifyChatReply(replyToId, a.userId, shown, a.room, newMessage.id);
        if (a.threadParentId && a.threadParentId !== a.replyToId)
            void notifyChatReply(a.threadParentId, a.userId, shown, a.room, newMessage.id);
        // @mentions: a member's own message only (a guest's @ tags nobody), never across a block.
        if (a.userId && !a.systemKind)
            void notifyMentions(findMentions(a.content), a.userId, shown, a.room, chatKeyForRoom(a.room), newMessage.id);
        // Safe link preview: members only (guests can't post links); fetched once, then the room is told.
        const link = !a.guest && !a.skipPreview && !a.systemKind ? firstUrl(a.content) : null;
        if (link)
            void linkPreview(link).then(async (preview) => {
                if (!preview)
                    return;
                await db.updateTable('messages').set({ preview_url: preview.url }).where('id', '=', newMessage.id).execute();
                io.to(a.room).emit('messagePreview', { id: newMessage.id, preview });
            }).catch(() => undefined);
        const now = new Date();
        const parts = localParts(now, roomTimeZone(a.room));
        void bumpDailyStats(a.room, localDay(now, roomTimeZone(a.room)), parts.hour, { guest: a.guest, picture: !!a.pictureUrl });
        const page = pageOfRoom(a.room);
        if (page)
            notePageActivity(page, now.toISOString());
        console.log(`[CHAT] Message from: "${a.displayUsername}" | Anonymous: ${a.isAnon ? 'YES' : 'NO'} | UserID: ${a.userId}`);
        return messageForClient;
    };
    const roomOf = async (id) => db.selectFrom('messages').select(['id', 'room', 'thread_parent_id']).where('id', '=', id).executeTakeFirst();
    /** A side-thread parent in this room (a reply inside a thread points at the thread's first message). */
    const threadParentIn = async (room, value) => {
        const id = Number(value);
        if (!Number.isInteger(id) || id <= 0)
            return null;
        const row = await roomOf(id);
        if (!row || row.room !== room)
            return null;
        return row.thread_parent_id || row.id;
    };
    let heldNoticeAt = 0;
    const holdForCheck = async (a) => {
        await db.insertInto('ChatHeldMessages').values({ room: a.room, user_id: a.userId, is_anonymous: a.isAnon ? 1 : 0, anonymous_username: a.anonymousUsername,
            content: a.content, picture_url: a.pictureUrl, reply_to_id: a.replyToId, thread_parent_id: a.threadParentId, word: a.word,
            created_at: new Date().toISOString(), status: 'held', handled_by: null, handled_at: null }).execute();
        // User id 1 hears about held messages at most once every 10 minutes (Admin Hub → 🛡 Chat safety lists them all).
        if (Date.now() - heldNoticeAt > 10 * 60000) {
            heldNoticeAt = Date.now();
            void sendSystemNotice([1], 'A chat message is waiting for your look', 'A chat message used a word on your hold list. Admin Hub → 🛡 Chat safety → Held messages: Let it through or Delete it.').catch(() => undefined);
        }
    };
    // The phone's "Reply" on a notification (chat-extras.ts checks the one-use key first). Same checks as typing in the room, never anonymous.
    setReplyPoster(async (userId, room, raw, replyToId) => {
        const content = String(raw || '').trim();
        if (!content || content.length > CHAT_MESSAGE_MAX)
            return { ok: false, error: `Messages must be 1 to ${CHAT_MESSAGE_MAX.toLocaleString('en-US')} characters.` };
        if (chatRoomAccess(room, true) !== 'ok')
            return { ok: false, error: 'Unknown chat room.' };
        if (isChatroom3(room))
            return { ok: false, error: 'This room has a password: open it to answer.' };
        const roomProblem = await userRoomRefusal(room, userId);
        if (roomProblem)
            return { ok: false, error: roomProblem };
        const bans = await accountBans(userId);
        if (bans.permabanned || bans.deleted)
            return { ok: false, error: 'This account cannot post.' };
        if (bans.chatsBanned)
            return { ok: false, error: CHATS_BAN_TEXT };
        if (await isTalkingBanned(userId))
            return { ok: false, error: TALKING_BANNED_TEXT };
        const user = await db.selectFrom('users').select('username').where('id', '=', userId).executeTakeFirst();
        if (!user)
            return { ok: false, error: 'This account cannot post.' };
        const copy = copyPaste.check(`u:${userId}`, room, content);
        if ('waitMs' in copy)
            return { ok: false, error: `The same message in 3 rooms: please wait ${Math.ceil(copy.waitMs / 1000)} seconds.` };
        const answer = chatSendLimiter.trySend([`u:${userId}`], chatNow().getTime());
        if ('waitMs' in answer)
            return { ok: false, error: `You can send ${CHAT_SENDS_PER_MINUTE} messages a minute. Please wait ${Math.ceil(answer.waitMs / 1000)} seconds.` };
        copyPaste.record(`u:${userId}`, room, content);
        let reply = replyToId && (await roomOf(replyToId))?.room === room ? replyToId : null;
        const threadParentId = reply ? await threadParentIn(room, reply) : null;
        if (threadParentId)
            reply = null;
        const word = findHoldWord(content, await holdWords());
        const base = { room, content, userId, isAnon: false, anonymousUsername: null, replyToId: reply, threadParentId, pictureUrl: null };
        if (word) {
            await holdForCheck({ ...base, word });
            return { ok: true };
        }
        await saveAndSend({ ...base, displayUsername: user.username, guest: false, systemKind: null });
        return { ok: true };
    });
    // User id 1 lets a held message through (chat-safety.ts): it is posted as it was written, with its first time noted in the log.
    releaseHeldMessage = async (id, by) => {
        const held = await db.selectFrom('ChatHeldMessages').selectAll().where('id', '=', id).where('status', '=', 'held').executeTakeFirst();
        if (!held)
            return false;
        await db.updateTable('ChatHeldMessages').set({ status: 'released', handled_by: by, handled_at: new Date().toISOString() }).where('id', '=', id).execute();
        const user = held.user_id ? await db.selectFrom('users').select('username').where('id', '=', held.user_id).executeTakeFirst() : null;
        const isAnon = !!held.is_anonymous || !held.user_id;
        const threadParentId = held.thread_parent_id && (await roomOf(held.thread_parent_id))?.room === held.room ? held.thread_parent_id : null;
        const replyToId = held.reply_to_id && (await roomOf(held.reply_to_id))?.room === held.room ? held.reply_to_id : null;
        await saveAndSend({ room: held.room, content: held.content, userId: held.user_id, isAnon, anonymousUsername: held.anonymous_username,
            displayUsername: isAnon ? held.anonymous_username || 'Anonymous' : user?.username || 'Anonymous', replyToId, threadParentId,
            pictureUrl: held.picture_url, systemKind: null, guest: !held.user_id });
        return true;
    };
    // ✅ FIXED: Track anonymous IDs per socket (assigned at connection)
    const socketAnonIds = new Map();
    // ✅ FIXED: Track anonymous counters PER ROOM (resets when room is empty)
    const roomAnonCounters = new Map();
    io.use(async (socket, next) => {
        // Try to get token from auth object first (most reliable)
        let token = socket.handshake.auth?.token;
        // If no token in auth, try cookie
        if (!token) {
            const cookie = socket.handshake.headers.cookie;
            if (cookie) {
                token = cookie.split(';').find(c => c.trim().startsWith('token='))?.split('=')[1];
            }
        }
        // If no token in cookie, try Authorization header
        if (!token) {
            const authHeader = socket.handshake.headers.authorization;
            if (authHeader?.startsWith('Bearer ')) {
                token = authHeader.slice(7);
            }
        }
        if (token) {
            try {
                const payload = jwt.verify(token, JWT_SECRET);
                // 21.002: an ended token (token_version raised) joins as anonymous.
                if (!(await tokenVersionOk(payload.userId, payload.tv)))
                    throw new Error('ended token');
                // 13.047: a PermaBanned account gets no live connection at all.
                const bans = await accountBans(payload.userId);
                if (bans.permabanned)
                    return next(new Error('permabanned'));
                // 22.004 (Quest 71): a deleted account's old token joins as a visitor (as the API already does), never as the member.
                if (bans.deleted)
                    throw new Error('deleted account');
                socket.user = payload;
                console.log(`[CHAT] User authenticated via socket: ID=${payload.userId}, Username=${payload.username}`);
                return next();
            }
            catch (err) {
                console.log('[CHAT] Invalid token, treating as anonymous');
            }
        }
        // ✅ FIXED: Assign a temporary placeholder - actual ID assigned per room
        socket.anonymousId = 'Anonymous_PENDING';
        console.log(`[CHAT] User joining as anonymous (pending room assignment): ${socket.id}`);
        next();
    });
    io.on('connection', (socket) => {
        socket.use((packet, next) => {
            if (validateInput(packet))
                return next();
            console.warn('[CHAT] Rejected malformed message fields');
            socket.emit('error', { message: 'Invalid message fields' });
            next(new Error('Invalid message fields'));
        });
        console.log('A user connected:', socket.id, 'as', socket.user?.username || 'Anonymous_PENDING');
        // 13.044: refuse unknown rooms and logged-in-only rooms for guests (see chatRoomAccess).
        const refused = async (room) => {
            const access = chatRoomAccess(room, !!socket.user);
            if (access !== 'ok') {
                socket.emit('error', { message: access === 'login' ? 'You must be logged in to use this chatroom.' : 'Unknown chatroom.' });
                return true;
            }
            // 22.083 (Salem): a raid lock makes the room members-only for 15 minutes or 3 hours.
            const lockedUntil = !socket.user ? raidLockedUntil(String(room)) : 0;
            if (lockedUntil) {
                socket.emit('error', { message: 'This chat room is members-only for a little while. Log in or sign up to join it.', code: 'raid-locked', until: new Date(lockedUntil).toISOString() });
                socket.emit('roomRaidLocked', { room, until: new Date(lockedUntil).toISOString() });
                return true;
            }
            // 21.005: Chatroom 3 needs its password, checked on this server for this connection (chatroom-lock.ts).
            if (isChatroom3(room) && !(await chatroom3Unlocked(socket.data.chatroom3Unlocked, room))) { // 22.015: per room
                socket.emit('error', { message: 'This chatroom is password protected.', code: 'chatroom3-locked' });
                socket.emit('chatroom3Locked', { room });
                return true;
            }
            // 13.055: member-made rooms: the room must exist and its maker must not have banned this member.
            const userRoomProblem = await userRoomRefusal(room, socket.user?.userId);
            if (userRoomProblem) {
                socket.emit('error', { message: userRoomProblem });
                socket.emit('roomBanned', { room, message: userRoomProblem });
                return true;
            }
            return false;
        };
        // 21.005: the password for Chatroom 3 (any Sister Union page). Answers through the callback: { ok } or { ok:false, error }.
        socket.on('unlockChatroom3', async (data, reply) => {
            const answer = typeof reply === 'function' ? reply : () => undefined;
            const address = String(socket.handshake.headers['x-forwarded-for'] || socket.handshake.address || '').split(',')[0].trim();
            if (!mayTryChatroom3(socket.id, address))
                return answer({ ok: false, error: 'Too many tries. Wait a few minutes.' });
            // 22.015: the browser names the room; the password is checked against that page's own one (else the shared one), and only
            // that room is unlocked. An older browser sends no room: then only the shared password counts, for rooms without their own.
            const page = chatroom3Page(data?.room);
            if (await checkChatroom3Password(data?.password, page)) {
                const unlocked = socket.data.chatroom3Unlocked instanceof Set ? socket.data.chatroom3Unlocked : new Set();
                unlocked.add(page ? String(page) : 'shared');
                socket.data.chatroom3Unlocked = unlocked;
                return answer({ ok: true });
            }
            answer({ ok: false, error: 'Incorrect password' });
        });
        // 22.025: "Post Anonymously?" switched on or off in the browser.
        socket.on('chatAnonymous', (on) => { setPostsAnonymously(socket, on === true); });
        // 22.082 (Salem F): the uHub window asks for the green-dot notes (a page got a new message). Nobody else gets them.
        socket.on('watchChatDots', () => { socket.join(CHAT_DOTS_ROOM); });
        socket.on('joinRoom', async (room) => {
            const joinStarted = Date.now(); // 22.083: Traffic → Chat "time until the first messages show" (counts only)
            if (await refused(room))
                return;
            socket.join(room);
            // ✅ FIXED: Assign anonymous ID when joining room (not at connection)
            let displayName;
            if (socket.user) {
                // Logged-in user - use their username
                displayName = socket.user.username;
                console.log(`[CHAT] Logged-in user ${socket.user.username} joined room: ${room}`);
            }
            else {
                // Anonymous user - get next counter for this room
                const currentCounter = roomAnonCounters.get(room) || 0;
                const nextId = currentCounter + 1;
                roomAnonCounters.set(room, nextId);
                displayName = `Anonymous${String(nextId).padStart(1, '0')}`;
                socketAnonIds.set(socket.id, displayName);
                console.log(`[CHAT] Anonymous user ${displayName} joined room: ${room} (room counter now: ${nextId})`);
            }
            if (!usersInRooms[room]) {
                usersInRooms[room] = {};
            }
            usersInRooms[room][socket.id] = { username: displayName, anonymous: !socket.user || !!socket.data.postsAnonymously };
            sendRoomPeople(room);
            try {
                // Quest 59 (2026-12-12): the newest 10, asking for 11 to know whether "View More?" is needed. ~~Newest 3 plus a count~~ (out of date).
                // 13.055: + thumbs, replies and the viewer's own vote (formatChatRows).
                // 22.082 (Salem A): only messages of the room's own today (from its local midnight). ~~Every message still in the table~~ (out of
                // date: the midnight move never ran, so days-old messages showed before "View More?" was pressed).
                const messagesDescWithExtra = await db
                    .selectFrom('messages')
                    .leftJoin('users', 'users.id', 'messages.user_id')
                    .where('room', '=', room)
                    .where('messages.timestamp', '>=', todayStartOf(room))
                    .where('messages.thread_parent_id', 'is', null) // 22.083: side-thread replies show only in their thread
                    .orderBy('messages.id', 'desc')
                    .limit(FIRST_MESSAGES + 1)
                    .select(CHAT_COLUMNS)
                    .execute();
                const hasMore = messagesDescWithExtra.length > FIRST_MESSAGES;
                const formattedMessages = await formatChatRows(messagesDescWithExtra.slice(0, FIRST_MESSAGES).reverse(), socket.user?.userId);
                socket.emit('loadMessages', { room, messages: formattedMessages, hasMore });
                void noteFirstMessagesMs(room, localDay(new Date(), roomTimeZone(room)), Date.now() - joinStarted);
                // 22.083: what this visitor's composer needs to know (guests: slow mode and no links/pictures; a raid lock's end).
                socket.emit('roomRules', { room, guest: !socket.user, guestWaitMs: GUEST_WAIT_MS, guestMaxChars: GUEST_MAX_CHARS,
                    raidLockedUntil: raidLockedUntil(room) ? new Date(raidLockedUntil(room)).toISOString() : null });
            }
            catch (error) {
                console.error(`Error loading messages for room ${room}:`, error);
            }
        });
        socket.on('loadPreviousMessages', async (data) => {
            const { room, beforeId } = data || {};
            if (await refused(room))
                return;
            try {
                const messagesDesc = await db
                    .selectFrom('messages')
                    .leftJoin('users', 'users.id', 'messages.user_id')
                    .where('room', '=', room)
                    .where('messages.id', '<', Number(beforeId) || 0)
                    .where('messages.timestamp', '>=', todayStartOf(room)) // 22.082 (Salem A): "View More?" stays inside today; earlier days = Archive
                    .where('messages.thread_parent_id', 'is', null) // 22.083
                    .orderBy('messages.id', 'desc')
                    .limit(MORE_MESSAGES + 1)
                    .select(CHAT_COLUMNS)
                    .execute();
                const formattedMessages = await formatChatRows(messagesDesc.slice(0, MORE_MESSAGES).reverse(), socket.user?.userId);
                // ~~hasMore: messagesDesc.length === 50~~ (out of date: a page of exactly 50 showed one more empty "View More?")
                socket.emit('loadedPreviousMessages', { room, messages: formattedMessages, hasMore: messagesDesc.length > MORE_MESSAGES });
            }
            catch (error) {
                console.error(`Error loading previous messages for ${room}:`, error);
                socket.emit('error', { message: 'Failed to load previous messages' });
            }
        });
        // NEW: Load archived messages
        // 22.082 (Salem D, G): earlier days, 50 messages at a time, newest first going back (the browser asks for the next 50 only when the
        // reader presses "Older messages"). Names are kept; anonymous posts stay anonymous. ~~Every day's whole JSON blob of the room was read
        // on each press, then one picked by its offset, and every member showed as "Anonymous"~~ (out of date).
        socket.on('loadArchivedMessages', async (data) => {
            const room = data?.room;
            if (await refused(room))
                return;
            try {
                const beforeId = Number(data?.beforeId) || 0;
                let query = db.selectFrom('ChatArchiveMessages')
                    .select(['id', 'original_id', 'content', 'is_anonymous', 'anonymous_username', 'username', 'timestamp', 'local_day', 'upvotes', 'downvotes',
                    'motion_number', 'motion_title', 'picture_url', 'system_kind', 'preview_url'])
                    .where('room', '=', room)
                    .where('thread_parent_id', 'is', null); // 22.083: thread replies open from their message ("3 replies")
                if (beforeId > 0)
                    query = query.where('id', '<', beforeId);
                const rows = await query.orderBy('id', 'desc').limit(ARCHIVE_PAGE + 1).execute();
                const page = rows.slice(0, ARCHIVE_PAGE).reverse();
                const originals = page.map(r => r.original_id).filter((id) => !!id);
                const threadCounts = new Map();
                if (originals.length) {
                    const counts = await db.selectFrom('ChatArchiveMessages').select(['thread_parent_id', db.fn.countAll().as('n')])
                        .where('room', '=', room).where('thread_parent_id', 'in', originals).groupBy('thread_parent_id').execute();
                    for (const c of counts)
                        if (c.thread_parent_id)
                            threadCounts.set(c.thread_parent_id, Number(c.n) || 0);
                }
                socket.emit('loadedArchivedMessages', {
                    room,
                    messages: page.map(r => ({
                        id: r.original_id || -r.id, archiveId: r.id, content: r.content, username: shownName(r), is_anonymous: !!Number(r.is_anonymous),
                        timestamp: isoTimestamp(r.timestamp), day: r.local_day, upvotes: Number(r.upvotes) || 0, downvotes: Number(r.downvotes) || 0,
                        motionNumber: r.motion_number ?? null, motionTitle: r.motion_title ?? null,
                        picture: r.picture_url ?? null, system: r.system_kind ?? null, threadCount: r.original_id ? threadCounts.get(r.original_id) || 0 : 0,
                    })),
                    hasMore: rows.length > ARCHIVE_PAGE,
                    nextBeforeId: page.length ? page[0].id : null,
                    first: !beforeId,
                });
            }
            catch (error) {
                console.error(`Error loading archived messages for ${room}:`, error);
                socket.emit('error', { message: 'Failed to load archived messages' });
            }
        });
        // 22.083 (Salem): a side thread ("3 replies" under a message opens it beside the chat). Today's threads come from messages; a thread
        // of an earlier day moved into the archive with its message (archived: true).
        socket.on('loadThread', async (data) => {
            const room = data?.room;
            if (await refused(room))
                return;
            const parentId = Number(data?.parentId);
            if (!Number.isInteger(parentId) || parentId <= 0)
                return;
            try {
                if (data?.archived) {
                    const rows = await db.selectFrom('ChatArchiveMessages').select(['id', 'original_id', 'content', 'is_anonymous', 'anonymous_username', 'username',
                        'timestamp', 'upvotes', 'downvotes', 'picture_url', 'system_kind']).where('room', '=', room)
                        .where(eb => eb.or([eb('original_id', '=', parentId), eb('thread_parent_id', '=', parentId)])).orderBy('id').limit(500).execute();
                    const parent = rows.find(r => r.original_id === parentId);
                    const map = (r) => ({ id: r.original_id || -r.id, content: r.content, username: shownName(r), is_anonymous: !!Number(r.is_anonymous),
                        timestamp: isoTimestamp(r.timestamp), upvotes: Number(r.upvotes) || 0, downvotes: Number(r.downvotes) || 0, picture: r.picture_url ?? null,
                        system: r.system_kind ?? null, archived: true });
                    socket.emit('loadedThread', { room, parentId, archived: true, parent: parent ? map(parent) : null, messages: rows.filter(r => r !== parent).map(map) });
                    return;
                }
                const parentRows = await db.selectFrom('messages').leftJoin('users', 'users.id', 'messages.user_id').where('messages.id', '=', parentId)
                    .where('room', '=', room).select(CHAT_COLUMNS).execute();
                if (!parentRows.length) {
                    socket.emit('loadedThread', { room, parentId, parent: null, messages: [], gone: true });
                    return;
                }
                const replies = await db.selectFrom('messages').leftJoin('users', 'users.id', 'messages.user_id').where('room', '=', room)
                    .where('messages.thread_parent_id', '=', parentId).orderBy('messages.id').limit(500).select(CHAT_COLUMNS).execute();
                const [parent] = await formatChatRows(parentRows, socket.user?.userId);
                socket.emit('loadedThread', { room, parentId, parent, messages: await formatChatRows(replies, socket.user?.userId) });
            }
            catch (error) {
                console.error(`[CHAT] thread ${parentId} failed:`, error);
                socket.emit('error', { message: 'That thread could not be opened.' });
            }
        });
        socket.on('sendMessage', async (data) => {
            const { room, isAnonymous } = data || {};
            if (socket.user && typeof isAnonymous === 'boolean')
                setPostsAnonymously(socket, isAnonymous); // 22.025: older pages send it only here
            // A cheap guard against floods of broken tries (they are refused before the 3-a-minute count, which counts only real sends).
            if (!sendTries(socket.id)) {
                socket.emit('error', { message: 'Too many tries. Wait a moment.' });
                return;
            }
            if (await refused(room))
                return;
            const content = typeof data?.content === 'string' ? data.content.trim() : '';
            // 22.082 (Salem H): "Make a Motion" in chatroom 7 (25th–31st, months with a 31st, logged in, not anonymous): up to 10,000 characters
            // and a title of up to 24. Every other message keeps the 2,000-character limit.
            const isMotion = !!data?.motion && typeof data.motion === 'object';
            const motionTitle = isMotion ? String(data.motion?.title ?? '').replace(/\s+/g, ' ').trim() : '';
            const limit = isMotion ? MOTION_TEXT_MAX : CHAT_MESSAGE_MAX;
            if (!content || content.length > limit) {
                socket.emit('error', { message: `${isMotion ? 'A motion' : 'Messages'} must be 1 to ${limit.toLocaleString('en-US')} characters.` });
                return;
            }
            if (isMotion) {
                const problem = motionRefusal(socket.user?.userId ?? null, room, isAnonymous === true || !!socket.data.postsAnonymously, motionTitle);
                if (problem) {
                    socket.emit('error', { message: problem, code: 'motion-refused' });
                    return;
                }
                // Salem 2026-12-30: 3 motions per member per month in each page's chatroom 7 (checked again when it is saved).
                const capProblem = await motionCapProblem(socket.user.userId, room);
                if (capProblem) {
                    socket.emit('error', { message: capProblem, code: 'motion-refused' });
                    return;
                }
            }
            if (socket.user && await isTalkingBanned(socket.user.userId)) {
                socket.emit('error', { message: TALKING_BANNED_TEXT });
                return;
            }
            // 13.055: banned from the chat rooms (Reports → Ban from chats): may read, not write.
            if (socket.user && (await accountBans(socket.user.userId)).chatsBanned) {
                socket.emit('error', { message: CHATS_BAN_TEXT });
                return;
            }
            // 22.083 (Salem): logged-out guests write in slow mode: one message every 5 minutes, half the usual length, no pictures, no links.
            const address = String(socket.handshake.headers['x-forwarded-for'] || socket.handshake.address || '').split(',')[0].trim();
            const guestKeys = [`gc:${socket.id}`, `ga:${address}`];
            if (!socket.user) {
                if (raidLockedUntil(room)) {
                    socket.emit('error', { message: 'This chat room is members-only for a little while. Log in or sign up to write here.', code: 'raid-locked' });
                    return;
                }
                if (content.length > GUEST_MAX_CHARS) {
                    socket.emit('error', { message: `Guests can write up to ${GUEST_MAX_CHARS.toLocaleString('en-US')} characters. Log in for ${CHAT_MESSAGE_MAX.toLocaleString('en-US')}.`, code: 'guest-length' });
                    return;
                }
                if (data?.pictureId) {
                    socket.emit('error', { message: 'Log in to share pictures in the chat rooms.', code: 'guest-picture' });
                    return;
                }
                if (hasLink(content)) {
                    socket.emit('error', { message: 'Guests cannot post links. Log in or sign up to share a link.', code: 'guest-link' });
                    return;
                }
                const wait = guestWait(guestKeys, chatNow().getTime());
                if (wait) {
                    socket.emit('error', { code: 'guest-wait', waitMs: wait, message: `As a guest you can send one message every 5 minutes. Please wait ${Math.ceil(wait / 1000)} seconds, or sign up to chat freely.` });
                    return;
                }
            }
            // 22.083 (Salem): the same text in 3 rooms within 2 minutes → that sender can't post for 100 seconds.
            const copyKey = socket.user ? `u:${socket.user.userId}` : `a:${address}`;
            const copy = copyPaste.check(copyKey, room, content, chatNow().getTime());
            if ('waitMs' in copy) {
                socket.emit('error', { code: 'copy-paste', waitMs: copy.waitMs, message: `The same message in 3 rooms looks like spam. Please wait ${Math.ceil(copy.waitMs / 1000)} seconds before posting again.` });
                return;
            }
            // 22.083 (Salem): /roll and /flip: the server rolls (crypto random numbers) and writes the line, so nobody can fake one.
            const diceAnswer = isMotion ? null : parseDiceCommand(content);
            if (diceAnswer && 'error' in diceAnswer) {
                socket.emit('error', { message: diceAnswer.error });
                return;
            }
            const dice = diceAnswer && 'kind' in diceAnswer ? diceAnswer : null;
            // Salem 2026-12-30: nobody sends more than 3 messages a minute; after 3 within one minute they wait one minute. Counted per member
            // (all their connections together), per connection, and for logged-out visitors also per internet address. A refused try costs nothing.
            const sendKeys = [`c:${socket.id}`];
            if (socket.user)
                sendKeys.push(`u:${socket.user.userId}`);
            else
                sendKeys.push(`a:${address}`);
            const sendAnswer = chatSendLimiter.trySend(sendKeys, chatNow().getTime());
            if ('waitMs' in sendAnswer) {
                const seconds = Math.max(1, Math.ceil(sendAnswer.waitMs / 1000));
                socket.emit('error', { code: 'too-fast', waitMs: sendAnswer.waitMs, message: `You can send ${CHAT_SENDS_PER_MINUTE} messages a minute. Please wait ${seconds} second${seconds === 1 ? '' : 's'}.` });
                return;
            }
            // 13.055: a reply must point at a message in the same room.
            let replyToId = Number.isInteger(data?.replyToId) && Number(data.replyToId) > 0 ? Number(data.replyToId) : null;
            if (replyToId && (await roomOf(replyToId))?.room !== room)
                replyToId = null;
            // 22.083: a side-thread reply (the thread's first message in this room; a motion never goes into a thread).
            const threadParentId = isMotion ? null : await threadParentIn(room, data?.threadParentId);
            try {
                let userId = null;
                let anonymousUsername = null;
                let isAnon = 0;
                if (socket.user) {
                    userId = socket.user.userId;
                    if (isAnonymous) {
                        isAnon = 1;
                        // 13.044: ~~`Anonymous_${userId}`~~ (out of date: it showed the account number). A short code that stays the same for that
                        // person in that room for that day, and can't be reversed.
                        anonymousUsername = `Anonymous_${anonymousCode(socket.user.userId, room)}`;
                    }
                }
                else {
                    isAnon = 1;
                    anonymousUsername = socketAnonIds.get(socket.id) || 'Anonymous';
                }
                const displayUsername = isAnon === 1 && anonymousUsername ? anonymousUsername : socket.user ? socket.user.username : 'Anonymous';
                // 22.083: one picture per message, uploaded first (POST /api/chat/picture: safe-picture.ts, 15 MB, re-saved); members only.
                let pictureUrl = null;
                if (socket.user && data?.pictureId) {
                    pictureUrl = await claimChatPicture(data.pictureId, socket.user.userId);
                    if (!pictureUrl) {
                        socket.emit('error', { message: 'That picture could not be found. Please add it again.', code: 'picture-gone' });
                        return;
                    }
                }
                copyPaste.record(copyKey, room, content, chatNow().getTime());
                if (!socket.user)
                    noteGuestPost(guestKeys, chatNow().getTime());
                const base = { room, content: dice ? dice.text : content, userId, isAnon: isAnon === 1, anonymousUsername, replyToId, threadParentId, pictureUrl };
                // 22.083 (Salem): a word on user id 1's hold list keeps the message back for a look (Admin Hub → 🛡 Chat safety).
                const word = dice ? null : findHoldWord(content, await holdWords());
                if (word) {
                    await holdForCheck({ ...base, word, isMotion: undefined });
                    socket.emit('messageHeld', { room, message: 'Your message is waiting for a quick look by an admin before it shows.' });
                }
                else {
                    await saveAndSend({ ...base, displayUsername, guest: !socket.user, systemKind: dice ? dice.kind : null, isMotion, motionTitle });
                }
                // 22.083 (Salem): after a guest's first message, offer Sign Up (once per connection).
                if (!socket.user && !socket.data.guestNudged) {
                    socket.data.guestNudged = true;
                    socket.emit('guestNudge', { room, waitMs: GUEST_WAIT_MS });
                }
            }
            catch (error) {
                if (error instanceof MotionError) {
                    socket.emit('error', { message: error.message, code: 'motion-refused' });
                    return;
                } // 22.082
                console.error('Error saving message:', error);
                socket.emit('error', { message: 'Failed to send message' });
            }
        });
        // README 13.055 (Salem, question K): 👍 / 👎 on a message (signed-in members only, in a room they are in). Clicking the same
        // thumb again takes it back. Total 👎 − 👍: 5 hidden (click to show), 10 an automatic report to the admins, 30 deleted.
        socket.on('voteMessage', async (data) => {
            if (!socket.user) {
                socket.emit('error', { message: 'Log in to like or dislike messages.' });
                return;
            }
            const messageId = Number(data?.messageId);
            const clicked = data?.vote === 1 ? 1 : data?.vote === -1 ? -1 : 0;
            if (!Number.isInteger(messageId) || !clicked)
                return;
            if ((await accountBans(socket.user.userId)).chatsBanned) {
                socket.emit('error', { message: CHATS_BAN_TEXT });
                return;
            }
            try {
                const message = await db.selectFrom('messages').select(['id', 'room', 'user_id', 'content', 'timestamp', 'is_anonymous', 'anonymous_username', 'auto_reported'])
                    .where('id', '=', messageId).executeTakeFirst();
                if (!message || !socket.rooms.has(message.room))
                    return;
                const userId = socket.user.userId;
                // 22.083 (Salem): one member gives the same person at most 10 thumbs-down a day (anonymous posts: the same anonymous name that day).
                if (clicked === -1) {
                    const existing = await db.selectFrom('ChatMessageVotes').select('vote_type').where('message_id', '=', messageId).where('user_id', '=', userId).executeTakeFirst();
                    if (Number(existing?.vote_type) !== -1) {
                        const target = message.user_id ? `u:${message.user_id}` : `n:${message.anonymous_username || 'Anonymous'}`;
                        if (!(await takeDownvote(userId, target, new Date().toISOString().slice(0, 10)))) {
                            socket.emit('error', { message: `You have given this person ${DOWNVOTES_PER_PERSON_PER_DAY} thumbs-down today. That is the most for one day.`, code: 'pile-on' });
                            return;
                        }
                    }
                }
                const result = await db.transaction().execute(async (trx) => {
                    const existing = await trx.selectFrom('ChatMessageVotes').select(['id', 'vote_type']).where('message_id', '=', messageId).where('user_id', '=', userId).executeTakeFirst();
                    const change = applyVote(Number(existing?.vote_type) || 0, clicked);
                    if (existing && change.next === 0)
                        await trx.deleteFrom('ChatMessageVotes').where('id', '=', existing.id).execute();
                    else if (existing)
                        await trx.updateTable('ChatMessageVotes').set({ vote_type: change.next }).where('id', '=', existing.id).execute();
                    else
                        await trx.insertInto('ChatMessageVotes').values({ message_id: messageId, user_id: userId, vote_type: change.next }).execute();
                    await trx.updateTable('messages').set(eb => ({ upvotes: eb('upvotes', '+', change.up), downvotes: eb('downvotes', '+', change.down) }))
                        .where('id', '=', messageId).execute();
                    const counts = await trx.selectFrom('messages').select(['upvotes', 'downvotes']).where('id', '=', messageId).executeTakeFirstOrThrow();
                    return { next: change.next, upvotes: Number(counts.upvotes) || 0, downvotes: Number(counts.downvotes) || 0 };
                });
                const level = voteLevel(result.upvotes, result.downvotes);
                if (level === 'deleted' && !(await keptByAdmin('chat', messageId))) { // 13.056 C: not again once an admin brought it back
                    // 13.056 (Salem MM): kept in DeletedContent (is_deleted 1; set 0 to bring it back), not really deleted.
                    await softDelete('chat', messageId, { reason: `listeners: ${result.downvotes} 👎, ${result.upvotes} 👍 (total 30 or more)` });
                    io.to(message.room).emit('messageDeleted', { id: messageId });
                    return;
                }
                if (level === 'reported' && !Number(message.auto_reported)) {
                    await db.updateTable('messages').set({ auto_reported: 1 }).where('id', '=', messageId).execute();
                    await autoReport('chat', message.user_id ?? null, { room: message.room, messageId, content: message.content, at: message.timestamp,
                        shownAs: message.is_anonymous ? message.anonymous_username : null }, result.upvotes, result.downvotes);
                }
                io.to(message.room).emit('messageVotes', { id: messageId, upvotes: result.upvotes, downvotes: result.downvotes });
                socket.emit('myMessageVote', { id: messageId, myVote: result.next });
            }
            catch (error) {
                console.error('[CHAT] vote failed:', error);
                socket.emit('error', { message: 'That did not work. Please try again.' });
            }
        });
        socket.on('leaveRoom', (room) => {
            if (chatRoomAccess(room, true) !== 'ok')
                return; // 13.044: never leave the server's own private rooms
            socket.leave(room);
            // Get display name before cleanup
            let displayName = socket.user?.username || socketAnonIds.get(socket.id) || 'Anonymous';
            console.log(`User ${displayName} left room: ${room}`);
            if (usersInRooms[room]) {
                delete usersInRooms[room][socket.id];
                sendRoomPeople(room);
                // ✅ FIXED: Reset counter if room is now empty
                if (Object.keys(usersInRooms[room]).length === 0) {
                    roomAnonCounters.delete(room);
                    console.log(`[CHAT] Room ${room} is now empty, anonymous counter reset`);
                }
            }
        });
        socket.on('disconnect', () => {
            const displayName = socket.user?.username || socketAnonIds.get(socket.id) || 'Anonymous';
            console.log('User disconnected:', socket.id, 'as', displayName);
            // Clean up this socket's anonymous ID
            socketAnonIds.delete(socket.id);
            // Check all rooms and clean up
            for (const room in usersInRooms) {
                if (usersInRooms[room][socket.id]) {
                    delete usersInRooms[room][socket.id];
                    sendRoomPeople(room);
                    // ✅ FIXED: Reset counter if room is now empty
                    if (Object.keys(usersInRooms[room]).length === 0) {
                        roomAnonCounters.delete(room);
                        console.log(`[CHAT] Room ${room} is now empty after disconnect, anonymous counter reset`);
                    }
                }
            }
        });
    });
}
// Export a helper function to check if room has messages
export async function roomHasMessages(room) {
    try {
        // 22.082: one row at most. ~~selectAll() read every message of the room to count them~~ (out of date).
        const one = await db.selectFrom('messages').select('id').where('room', '=', room).limit(1).executeTakeFirst();
        return !!one;
    }
    catch (error) {
        console.error(`[CHAT] Error checking messages for room ${room}:`, error);
        return false;
    }
}
// 22.058 (v3.7): who wrote the message being replied to gets a phone notification; tapping it opens that chat room (?uhubchat=).
const SISTER_ROOM = /^SisterUnion(\d{3})[A-Za-z0-9]*-chatroom-([1-7])$/;
const MEMBER_ROOM = /^userroom-([1-9]\d{0,8})$/;
export function chatKeyForRoom(room) {
    const sister = room.match(SISTER_ROOM);
    if (sister)
        return `${Number(sister[1])}-${sister[2]}`;
    const member = room.match(MEMBER_ROOM);
    return member ? `u${member[1]}` : null;
}
async function notifyChatReply(replyToId, senderId, shownName, room, newMessageId = null) {
    try {
        const target = await db.selectFrom('messages').select(['user_id']).where('id', '=', replyToId).executeTakeFirst();
        const ownerId = target?.user_id ?? null;
        if (!ownerId || ownerId === senderId)
            return;
        if (senderId && await eitherBlocked(senderId, ownerId))
            return;
        const chat = chatKeyForRoom(room);
        if (!chat)
            return;
        // ~~notifyPhonesLater([ownerId], 'chat_replies', { … data: { open: 'chat', chat } })~~ (22.083: now with a one-use reply key, chatNotice)
        void notifyPhonesLater;
        await chatNotice(ownerId, 'chat_replies', shownName ? `${shownName} replied to you` : 'Someone replied to you', room, chat, newMessageId);
    }
    catch { /* a notification never stops a chat message */ }
}
//# sourceMappingURL=chat.js.map