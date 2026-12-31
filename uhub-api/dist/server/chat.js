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
            'users.username'])
            .where('messages.room', '=', room).where('messages.timestamp', '<', before).orderBy('messages.id').execute();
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
    const tick = async () => { await sweepChatDays(); await closeFinishedMotions(); };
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
    return banned ? "This chat room's maker banned you from it." : null;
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
        replyTo: msg.reply_to_id ? replyMap.get(msg.reply_to_id) || { id: msg.reply_to_id, username: '', content: '(this message was removed)' } : null,
    }));
}
const CHAT_COLUMNS = ['messages.id', 'messages.content', 'messages.is_anonymous', 'messages.timestamp', 'users.username', 'messages.anonymous_username',
    'messages.upvotes', 'messages.downvotes', 'messages.reply_to_id', 'messages.motion_number', 'messages.motion_title'];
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
    void loadPageActivity();
    startChatSweeper();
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
                    .orderBy('messages.id', 'desc')
                    .limit(FIRST_MESSAGES + 1)
                    .select(CHAT_COLUMNS)
                    .execute();
                const hasMore = messagesDescWithExtra.length > FIRST_MESSAGES;
                const formattedMessages = await formatChatRows(messagesDescWithExtra.slice(0, FIRST_MESSAGES).reverse(), socket.user?.userId);
                socket.emit('loadMessages', { room, messages: formattedMessages, hasMore });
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
                    'motion_number', 'motion_title'])
                    .where('room', '=', room);
                if (beforeId > 0)
                    query = query.where('id', '<', beforeId);
                const rows = await query.orderBy('id', 'desc').limit(ARCHIVE_PAGE + 1).execute();
                const page = rows.slice(0, ARCHIVE_PAGE).reverse();
                socket.emit('loadedArchivedMessages', {
                    room,
                    messages: page.map(r => ({
                        id: r.original_id || -r.id, archiveId: r.id, content: r.content, username: shownName(r), is_anonymous: !!Number(r.is_anonymous),
                        timestamp: isoTimestamp(r.timestamp), day: r.local_day, upvotes: Number(r.upvotes) || 0, downvotes: Number(r.downvotes) || 0,
                        motionNumber: r.motion_number ?? null, motionTitle: r.motion_title ?? null,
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
            // Salem 2026-12-30: nobody sends more than 3 messages a minute; after 3 within one minute they wait one minute. Counted per member
            // (all their connections together), per connection, and for logged-out visitors also per internet address. A refused try costs nothing.
            const sendKeys = [`c:${socket.id}`];
            if (socket.user)
                sendKeys.push(`u:${socket.user.userId}`);
            else
                sendKeys.push(`a:${String(socket.handshake.headers['x-forwarded-for'] || socket.handshake.address || '').split(',')[0].trim()}`);
            const sendAnswer = chatSendLimiter.trySend(sendKeys, chatNow().getTime());
            if ('waitMs' in sendAnswer) {
                const seconds = Math.max(1, Math.ceil(sendAnswer.waitMs / 1000));
                socket.emit('error', { code: 'too-fast', waitMs: sendAnswer.waitMs, message: `You can send ${CHAT_SENDS_PER_MINUTE} messages a minute. Please wait ${seconds} second${seconds === 1 ? '' : 's'}.` });
                return;
            }
            // 13.055: a reply must point at a message in the same room.
            let replyToId = Number.isInteger(data?.replyToId) && Number(data.replyToId) > 0 ? Number(data.replyToId) : null;
            if (replyToId) {
                const target = await db.selectFrom('messages').select('id').where('id', '=', replyToId).where('room', '=', room).executeTakeFirst();
                if (!target)
                    replyToId = null;
            }
            try {
                let userId = null;
                let anonymousUsername = null;
                let isAnon = 0;
                // DETERMINE WHO IS SENDING THE MESSAGE
                if (socket.user) {
                    // LOGGED-IN USER
                    userId = socket.user.userId;
                    if (isAnonymous) {
                        // They clicked "Post Anonymously?" - mark as anonymous
                        isAnon = 1;
                        // 13.044: ~~`Anonymous_${userId}`~~ (out of date: it showed the account number, which can be traced back to the
                        // person). Now a short code that stays the same for that person in that room for that day, and can't be reversed.
                        anonymousUsername = `Anonymous_${anonymousCode(socket.user.userId, room)}`;
                    }
                    else {
                        // They did NOT click "Post Anonymously?" - post as themselves
                        isAnon = 0;
                        anonymousUsername = null;
                    }
                }
                else {
                    // NOT LOGGED-IN USER - Always anonymous, use the assigned room anonymous ID
                    userId = null;
                    isAnon = 1;
                    anonymousUsername = socketAnonIds.get(socket.id) || 'Anonymous';
                }
                // Save message to database (22.082: a motion is saved with its motion row, in one step: makeMotionMessage)
                const newMessage = isMotion && userId
                    ? await makeMotionMessage({ userId, room, content, title: motionTitle, replyToId })
                    : await db
                        .insertInto('messages')
                        .values({
                        content,
                        room,
                        user_id: userId,
                        is_anonymous: isAnon,
                        anonymous_username: anonymousUsername,
                        reply_to_id: replyToId,
                    })
                        .returningAll()
                        .executeTakeFirst();
                if (newMessage) {
                    // 13.055: a member-made room moves to the top of the room list when someone writes in it.
                    const ownRoomId = userRoomId(room);
                    if (ownRoomId)
                        await db.updateTable('user_chatrooms').set({ last_active_at: new Date().toISOString() }).where('id', '=', ownRoomId).execute();
                    // Determine display username for clients
                    let displayUsername;
                    if (isAnon === 1 && anonymousUsername) {
                        displayUsername = anonymousUsername;
                    }
                    else if (socket.user) {
                        displayUsername = socket.user.username;
                    }
                    else {
                        displayUsername = 'Anonymous';
                    }
                    const [formatted] = await formatChatRows([{ ...newMessage, username: socket.user?.username ?? null }], null);
                    const messageForClient = { ...formatted, username: displayUsername, is_anonymous: isAnon === 1 };
                    console.log(`[CHAT] Message from: "${displayUsername}" | Anonymous: ${isAnon === 1 ? 'YES' : 'NO'} | UserID: ${userId}`);
                    // ✅ BROADCAST MESSAGE TO ALL USERS IN THE ROOM
                    io.to(room).emit('receiveMessage', messageForClient);
                    // 22.058 (v3.7): a reply makes the phone of the person replied to buzz (not their own reply, not across a block).
                    if (replyToId)
                        void notifyChatReply(replyToId, userId, isAnon === 1 ? null : displayUsername, room);
                    // 22.082 (Salem F): the green dot. ~~A chatroom_unread_status row for every member already IN the room (the wrong people), and a
                    // note to EVERY connected visitor on every message~~ (out of date). Now the page's newest-message time is noted (chat-dots.ts) and
                    // only the uHub windows that watch the dots get one small note per page, at most every few seconds.
                    const page = pageOfRoom(room);
                    if (page)
                        notePageActivity(page, new Date().toISOString());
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
async function notifyChatReply(replyToId, senderId, shownName, room) {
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
        notifyPhonesLater([ownerId], 'chat_replies', { title: shownName ? `${shownName} replied to you` : 'Someone replied to you', body: 'Tap to open the chat room.', data: { open: 'chat', chat } });
    }
    catch { /* a notification never stops a chat message */ }
}
//# sourceMappingURL=chat.js.map