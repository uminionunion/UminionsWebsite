import { keptByAdmin, softDelete } from './soft-delete.js';
import { notifyPhonesLater } from './push.js'; // 22.058: phone notifications
import { db } from './db.js';
import jwt from 'jsonwebtoken';
import { validateInput } from './input-validation.js';
import { JWT_SECRET } from './auth-middleware.js'; // Quest 24: one place reads the secret
import { tokenVersionOk } from './session-cookie.js'; // 21.002
import { isChatroom3, chatroom3Page, chatroom3Unlocked, checkChatroom3Password, mayTryChatroom3 } from './chatroom-lock.js'; // 21.005; 22.015 per room
import { makeRateLimiter } from './request-guards.js'; // 21.002: chat message rate limit
const chatBurst = makeRateLimiter(5, 10000);
const chatPerMinute = makeRateLimiter(30, 60000);
import { accountBans, CHATS_BAN_TEXT } from './site-bans.js';
import { autoReport, eitherBlocked, isTalkingBanned, TALKING_BANNED_TEXT } from './community.js';
import { anonymousCode, chatRoomAccess, CHAT_MESSAGE_MAX, userRoomId } from './chat-rooms.js';
import { applyVote, voteLevel } from './community-votes.js';
// ===============================================
// TIMEZONE & ARCHIVING HELPER FUNCTIONS
// ===============================================
// Map room names to timezones
const roomTimezoneMap = {
    'SisterUnion001NewEngland-chatroom-1': 'EST',
    'SisterUnion001NewEngland-chatroom-2': 'EST',
    'SisterUnion001NewEngland-chatroom-3': 'EST',
    'SisterUnion002CentralEastCoast-chatroom-1': 'EST',
    'SisterUnion002CentralEastCoast-chatroom-2': 'EST',
    'SisterUnion002CentralEastCoast-chatroom-3': 'EST',
    'SisterUnion003SouthEast-chatroom-1': 'EST',
    'SisterUnion003SouthEast-chatroom-2': 'EST',
    'SisterUnion003SouthEast-chatroom-3': 'EST',
    'SisterUnion004TheGreatLakesAndAppalachia-chatroom-1': 'EST',
    'SisterUnion004TheGreatLakesAndAppalachia-chatroom-2': 'EST',
    'SisterUnion004TheGreatLakesAndAppalachia-chatroom-3': 'EST',
    'SisterUnion005CentralSouth-chatroom-1': 'CST',
    'SisterUnion005CentralSouth-chatroom-2': 'CST',
    'SisterUnion005CentralSouth-chatroom-3': 'CST',
    'SisterUnion006CentralNorth-chatroom-1': 'CST',
    'SisterUnion006CentralNorth-chatroom-2': 'CST',
    'SisterUnion006CentralNorth-chatroom-3': 'CST',
    'SisterUnion007SouthWest-chatroom-1': 'MST',
    'SisterUnion007SouthWest-chatroom-2': 'MST',
    'SisterUnion007SouthWest-chatroom-3': 'MST',
    'SisterUnion008NorthWest-chatroom-1': 'PST',
    'SisterUnion008NorthWest-chatroom-2': 'PST',
    'SisterUnion008NorthWest-chatroom-3': 'PST',
    'SisterUnion009International-chatroom-1': 'EST',
    'SisterUnion009International-chatroom-2': 'EST',
    'SisterUnion009International-chatroom-3': 'EST',
    'SisterUnion010TheGreatHall-chatroom-1': 'EST',
    'SisterUnion010TheGreatHall-chatroom-2': 'EST',
    'SisterUnion010TheGreatHall-chatroom-3': 'EST',
    'SisterUnion011WaterFall-chatroom-1': 'EST',
    'SisterUnion011WaterFall-chatroom-2': 'EST',
    'SisterUnion011WaterFall-chatroom-3': 'EST',
    'SisterUnion012UnionEvent-chatroom-1': 'EST',
    'SisterUnion012UnionEvent-chatroom-2': 'EST',
    'SisterUnion012UnionEvent-chatroom-3': 'EST',
    'SisterUnion013UnionSupport-chatroom-1': 'EST',
    'SisterUnion013UnionSupport-chatroom-2': 'EST',
    'SisterUnion013UnionSupport-chatroom-3': 'EST',
    'SisterUnion014UnionNews-chatroom-1': 'MST',
    'SisterUnion014UnionNews-chatroom-2': 'MST',
    'SisterUnion014UnionNews-chatroom-3': 'MST',
    'SisterUnion015UnionRadio-chatroom-1': 'MST',
    'SisterUnion015UnionRadio-chatroom-2': 'MST',
    'SisterUnion015UnionRadio-chatroom-3': 'MST',
    'SisterUnion016UnionDrive-chatroom-1': 'EST',
    'SisterUnion016UnionDrive-chatroom-2': 'EST',
    'SisterUnion016UnionDrive-chatroom-3': 'EST',
    'SisterUnion017UnionArchiveAndEducation-chatroom-1': 'EST',
    'SisterUnion017UnionArchiveAndEducation-chatroom-2': 'EST',
    'SisterUnion017UnionArchiveAndEducation-chatroom-3': 'EST',
    'SisterUnion018UnionTech-chatroom-1': 'EST',
    'SisterUnion018UnionTech-chatroom-2': 'EST',
    'SisterUnion018UnionTech-chatroom-3': 'EST',
    'SisterUnion019UnionPolitic-chatroom-1': 'EST',
    'SisterUnion019UnionPolitic-chatroom-2': 'EST',
    'SisterUnion019UnionPolitic-chatroom-3': 'EST',
    'SisterUnion020UnionSAM-chatroom-1': 'EST',
    'SisterUnion020UnionSAM-chatroom-2': 'EST',
    'SisterUnion020UnionSAM-chatroom-3': 'EST',
    'SisterUnion021UnionUkraineAndTheCrystalPalace-chatroom-1': 'EST',
    'SisterUnion021UnionUkraineAndTheCrystalPalace-chatroom-2': 'EST',
    'SisterUnion021UnionUkraineAndTheCrystalPalace-chatroom-3': 'EST',
    'SisterUnion022FestyLove-chatroom-1': 'EST',
    'SisterUnion022FestyLove-chatroom-2': 'EST',
    'SisterUnion022FestyLove-chatroom-3': 'EST',
    'SisterUnion023UnionLegal-chatroom-1': 'EST',
    'SisterUnion023UnionLegal-chatroom-2': 'EST',
    'SisterUnion023UnionLegal-chatroom-3': 'EST',
    'SisterUnion024UnionMarket-chatroom-1': 'EST',
    'SisterUnion024UnionMarket-chatroom-2': 'EST',
    'SisterUnion024UnionMarket-chatroom-3': 'EST',
    'SisterUnion025UnionArena-chatroom-1': 'EST',
    'SisterUnion025UnionArena-chatroom-2': 'EST',
    'SisterUnion025UnionArena-chatroom-3': 'EST',
    'SisterUnion026UnionTradeEnergyAndCommunityWIFI-chatroom-1': 'EST',
    'SisterUnion026UnionTradeEnergyAndCommunityWIFI-chatroom-2': 'EST',
    'SisterUnion026UnionTradeEnergyAndCommunityWIFI-chatroom-3': 'EST',
    'SisterUnion027Secret027-chatroom-1': 'EST',
    'SisterUnion027Secret027-chatroom-2': 'EST',
    'SisterUnion027Secret027-chatroom-3': 'EST',
    'SisterUnion028Sports-chatroom-1': 'EST',
    'SisterUnion028Sports-chatroom-2': 'EST',
    'SisterUnion028Sports-chatroom-3': 'EST',
    'SisterUnion029WheelsVehiclesAndeMods-chatroom-1': 'EST',
    'SisterUnion029WheelsVehiclesAndeMods-chatroom-2': 'EST',
    'SisterUnion029WheelsVehiclesAndeMods-chatroom-3': 'EST',
    'SisterUnion030HousingAndHealthcare-chatroom-1': 'EST',
    'SisterUnion030HousingAndHealthcare-chatroom-2': 'EST',
    'SisterUnion030HousingAndHealthcare-chatroom-3': 'EST',
};
// 13.044: which rooms the public chat may use, and the anonymous names: chat-rooms.ts (chatRoomAccess, anonymousCode).
// 13.044: how many sockets are in each chatroom right now (numbers only), for the site-health Connections page.
let presenceSource = {};
export const chatPresence = () => Object.fromEntries(Object.entries(presenceSource)
    .map(([room, sockets]) => [room, Object.keys(sockets).length]).filter(([, n]) => n > 0));
// Convert timezone offset to hours
function getTimezoneOffset(timezone) {
    const offsets = {
        'EST': -5,
        'CST': -6,
        'MST': -7,
        'PST': -8,
    };
    return offsets[timezone] || 0;
}
// Get timezone for a room
function getTimezoneForRoom(room) {
    return roomTimezoneMap[room] || 'EST';
}
// Check if we need to archive messages (if midnight has passed in the room's timezone)
async function checkAndArchiveIfNeeded(room) {
    try {
        const timezone = getTimezoneForRoom(room);
        const resetRecord = await db
            .selectFrom('chat_reset_schedule')
            .where('room', '=', room)
            .selectAll()
            .executeTakeFirst();
        if (!resetRecord) {
            console.log(`[CHAT ARCHIVE] No reset record for ${room}`);
            return false;
        }
        const lastReset = new Date(resetRecord.last_reset_at);
        const now = new Date();
        // Get current time in the room's timezone
        const offset = getTimezoneOffset(timezone);
        const tzNow = new Date(now.getTime() + (offset * 60 * 60 * 1000));
        const tzLastReset = new Date(lastReset.getTime() + (offset * 60 * 60 * 1000));
        // Check if dates differ (midnight has passed)
        const nowDate = tzNow.toISOString().split('T')[0];
        const lastResetDate = tzLastReset.toISOString().split('T')[0];
        if (nowDate !== lastResetDate) {
            console.log(`[CHAT ARCHIVE] Archiving ${room} (${timezone})`);
            // Get all current messages for this room
            const messages = await db
                .selectFrom('messages')
                .where('room', '=', room)
                .selectAll()
                .execute();
            if (messages.length > 0) {
                // Archive them
                await db
                    .insertInto('chat_message_archives')
                    .values({
                    room,
                    archived_messages: JSON.stringify(messages),
                    archived_at: new Date().toISOString(),
                })
                    .execute();
                console.log(`[CHAT ARCHIVE] Archived ${messages.length} messages for ${room}`);
                // Delete messages from current table (13.055: and their thumbs)
                await db.deleteFrom('ChatMessageVotes').where('message_id', 'in', messages.map(m => m.id)).execute();
                await db
                    .deleteFrom('messages')
                    .where('room', '=', room)
                    .execute();
                console.log(`[CHAT ARCHIVE] Cleared current messages for ${room}`);
            }
            // Update last reset time
            await db
                .updateTable('chat_reset_schedule')
                .set({ last_reset_at: new Date().toISOString() })
                .where('room', '=', room)
                .execute();
            return true;
        }
        return false;
    }
    catch (error) {
        console.error(`[CHAT ARCHIVE] Error checking archive for ${room}:`, error);
        return false;
    }
}
// Quest 59: how many of today's newest messages a chat shows the moment it opens.
const FIRST_MESSAGES = 10;
// Get base room name from full room name (removes -chatroom-X)
function getBaseRoom(room) {
    return room.replace(/-chatroom-\d+$/, '');
}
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
        timestamp: msg.timestamp,
        upvotes: Number(msg.upvotes) || 0,
        downvotes: Number(msg.downvotes) || 0,
        myVote: myVotes.get(msg.id) || 0,
        replyTo: msg.reply_to_id ? replyMap.get(msg.reply_to_id) || { id: msg.reply_to_id, username: '', content: '(this message was removed)' } : null,
    }));
}
const CHAT_COLUMNS = ['messages.id', 'messages.content', 'messages.is_anonymous', 'messages.timestamp', 'users.username', 'messages.anonymous_username',
    'messages.upvotes', 'messages.downvotes', 'messages.reply_to_id'];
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
            // Check and archive if needed (at midnight based on timezone)
            const archived = await checkAndArchiveIfNeeded(room);
            if (archived) {
                // Notify clients that messages have been cleared
                io.to(room).emit('messagesCleared');
            }
            try {
                // Quest 59 (2026-12-12): the newest 10 of today (the table only holds today's messages; older days are archived),
                // asking for 11 to know whether "View More?" is needed. ~~Newest 3 plus a count of the whole room~~ (out of date).
                // 13.055: + thumbs, replies and the viewer's own vote (formatChatRows).
                const messagesDescWithExtra = await db
                    .selectFrom('messages')
                    .leftJoin('users', 'users.id', 'messages.user_id')
                    .where('room', '=', room)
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
                    .orderBy('messages.id', 'desc')
                    .limit(50)
                    .select(CHAT_COLUMNS)
                    .execute();
                const formattedMessages = await formatChatRows([...messagesDesc].reverse(), socket.user?.userId);
                socket.emit('loadedPreviousMessages', { messages: formattedMessages, hasMore: messagesDesc.length === 50 });
            }
            catch (error) {
                console.error(`Error loading previous messages for ${room}:`, error);
                socket.emit('error', { message: 'Failed to load previous messages' });
            }
        });
        // NEW: Load archived messages
        socket.on('loadArchivedMessages', async (data) => {
            const { room, offset } = data || {};
            if (await refused(room))
                return;
            try {
                // Get archived messages for this room, ordered by date descending (most recent first)
                const archives = await db
                    .selectFrom('chat_message_archives')
                    .where('room', '=', room)
                    .orderBy('archived_at', 'desc')
                    .select(['id', 'archived_messages', 'archived_at'])
                    .execute();
                // Skip to the offset archive batch
                const archive = archives[offset];
                if (archive) {
                    const messages = JSON.parse(archive.archived_messages);
                    // Format messages
                    const formattedMessages = messages.map((msg) => ({
                        id: msg.id,
                        content: msg.content,
                        username: msg.anonymous_username || 'Anonymous',
                        is_anonymous: msg.is_anonymous === 1,
                        timestamp: msg.timestamp,
                    }));
                    socket.emit('loadedArchivedMessages', {
                        messages: formattedMessages,
                        hasMore: offset < archives.length - 1,
                        offset: offset + 1,
                        archivedAt: archive.archived_at,
                    });
                }
                else {
                    socket.emit('loadedArchivedMessages', {
                        messages: [],
                        hasMore: false,
                        offset: offset,
                    });
                }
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
            // 21.002: at most 5 messages per 10 seconds per connection, and 30 a minute per member.
            if (!chatBurst(socket.id) || (socket.user && !chatPerMinute(String(socket.user.userId)))) {
                socket.emit('error', { message: 'You are sending messages too fast. Wait a moment.' });
                return;
            }
            if (await refused(room))
                return;
            const content = typeof data?.content === 'string' ? data.content.trim() : '';
            if (!content || content.length > CHAT_MESSAGE_MAX) {
                socket.emit('error', { message: `Messages must be 1 to ${CHAT_MESSAGE_MAX} characters.` });
                return;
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
                // Save message to database
                const newMessage = await db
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
                    // ✅ UPDATE UNREAD STATUS FOR LOGGED-IN USERS
                    if (socket.user?.userId) {
                        const socketsInRoom = await io.in(room).fetchSockets();
                        const userIdsToUpdate = new Set();
                        socketsInRoom.forEach(s => {
                            const userSocket = s;
                            if (userSocket.user?.userId && userSocket.user.userId !== socket.user.userId) {
                                userIdsToUpdate.add(userSocket.user.userId);
                            }
                        });
                        for (const userId of userIdsToUpdate) {
                            try {
                                await db
                                    .insertInto('chatroom_unread_status')
                                    .values({
                                    user_id: userId,
                                    chatroom_room_name: room,
                                    has_unread: 1,
                                })
                                    .onConflict(oc => oc
                                    .columns(['user_id', 'chatroom_room_name'])
                                    .doUpdateSet({ has_unread: 1 }))
                                    .execute();
                            }
                            catch (err) {
                                console.error(`[CHAT] Error updating unread status for user ${userId}:`, err);
                            }
                        }
                    }
                    // ✅ EMIT REAL-TIME NOTIFICATION TO ALL CONNECTED USERS
                    console.log(`[CHAT] Broadcasting unread notification for room: ${room}`);
                    io.emit('chatroomUnreadNotification', {
                        room: room,
                        hasUnread: true,
                        messageCount: 1,
                    });
                }
            }
            catch (error) {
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
        const messageCount = await db
            .selectFrom('messages')
            .where('room', '=', room)
            .selectAll()
            .execute();
        return messageCount.length > 0;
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