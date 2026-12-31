// README 22.083 (MiiiiniPatchUpdate, Salem 2026-12-31) and README section 32: the chatrooms' third batch, the parts that are not the
// socket handlers themselves (those stay in chat.ts). Everything here is either a pure rule (tested on its own in
// tests/chatrooms-22083.test.mjs) or a small database helper:
//   guests        logged-out visitors (they can post only in chatroom 1): one message every 5 minutes, at most half the usual length
//                 (1,000 characters), no pictures and no links (GUEST_WAIT_MS, GUEST_MAX_CHARS, hasLink)
//   copy-paste    the same text in 3 different rooms within 2 minutes: that sender can't post for 100 seconds (makeCopyPasteGuard)
//   /roll /flip   made by the server (crypto random numbers), saved with system_kind, so a member can't fake one (parseDiceCommand)
//   @mentions     "@uName" in a message: that member's phone buzzes (switch "chat_mentions"), never across a block (findMentions)
//   hold words    a word on user id 1's list holds the message for a look (ChatHoldWords → ChatHeldMessages) (findHoldWord)
//   raid lock     a room members-only for 15 minutes or 3 hours (ChatRaidLocks), guests can't join or post (raidLockedUntil)
//   pile-on       one member gives the same person at most 10 thumbs-down a day (ChatDownvoteLog) (DOWNVOTES_PER_PERSON_PER_DAY)
//   stats         counts only, per room per day (ChatDailyStats): Traffic window → Chat (chat-stats.ts reads it)
//   follows       follow a room; a short note at most once an hour while it has new messages (phone AND umiMail, each with its own switch; 22.084)
//   pictures      POST /api/chat/picture: one picture for one message, through safe-picture.ts (15 MB, re-saved), members only
//   reply tokens  a one-use key in a reply/mention notification, so the phone's "Reply" can answer (POST /api/chat/notification-reply)
//   archive       earlier days are kept CHAT_ARCHIVE_KEEP_DAYS (7) days (README 32.6 says how to change it), and copied every night into
//                 DATA_DIRECTORY/backups/chat-archive-<day>.json.gz (the backups folder Traffic → Growth already watches), 14 copies kept
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { randomInt, randomBytes, randomUUID } from 'node:crypto';
import { Router } from 'express';
import { sql } from 'kysely';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';
import { storeUploadedPicture, PHONE_PICTURE_EXTENSIONS } from './safe-picture.js';
import { queuePictureAsset } from './picture-assets.js';
import { CHAT_MESSAGE_MAX, CHAT_PAGE_NAMES, chatRoomAccess, userRoomId } from './chat-rooms.js';
import { accountBans, CHATS_BAN_TEXT } from './site-bans.js';
import { eitherBlocked, isTalkingBanned, TALKING_BANNED_TEXT } from './community.js';
import { notifyPhonesLater } from './push.js';
import { sendSystemNotice } from './umimail.js';
import { allLooks } from './chat-looks.js';
import { chatNow } from './chat-days.js';
import { makeRateLimiter } from './request-guards.js';
const testNumber = (name) => (process.env.NODE_ENV === 'test' ? Number(process.env[name]) : NaN);
const testOr = (name, fallback) => { const n = testNumber(name); return Number.isFinite(n) && n >= 0 ? n : fallback; };
// ---------------------------------------------------------------- guests (Salem: slow mode + link guard for open rooms)
export const GUEST_WAIT_MS = testOr('UMINION_CHAT_GUEST_WAIT_MS', 5 * 60000); // "one message every 5min for non logged in guests"
export const GUEST_MAX_CHARS = Math.floor(CHAT_MESSAGE_MAX / 2); // "half the max characters" = 1,000
const TLDS = 'com|net|org|io|co|us|uk|de|me|info|biz|app|dev|gg|tv|ly|xyz|site|online|shop|link|store|live|club|top|ru|cn|in|ca|au|fr|es|it|nl|be|ch|se|no|fi|pl|br|mx|jp|kr|ai|to|cc|su|ws';
const LINK = new RegExp(`(https?:\\/\\/|\\bwww\\.|\\b[a-z0-9-]{2,63}\\.(${TLDS})(\\/|\\b))`, 'i');
/** True when the text holds a web address in any usual form (https://…, www.…, name.com, name.com/…). */
export const hasLink = (text) => LINK.test(String(text || ''));
/** The first full https:// (or http://) address in the text, for a safe preview. */
export function firstUrl(text) {
    const match = /\bhttps?:\/\/[^\s<>"'`]{3,500}/i.exec(String(text || ''));
    if (!match)
        return null;
    return match[0].replace(/[).,!?;:]+$/, '');
}
const guestLast = new Map();
/** A guest may post when none of their keys (connection, address) posted in the last GUEST_WAIT_MS. */
export function guestWait(keys, now = Date.now()) {
    let wait = 0;
    for (const key of keys) {
        const at = guestLast.get(key);
        if (at && now - at < GUEST_WAIT_MS)
            wait = Math.max(wait, GUEST_WAIT_MS - (now - at));
    }
    return wait;
}
export function noteGuestPost(keys, now = Date.now()) {
    for (const key of keys)
        guestLast.set(key, now);
    if (guestLast.size > 20000)
        for (const [key, at] of guestLast)
            if (now - at > GUEST_WAIT_MS)
                guestLast.delete(key);
}
// ---------------------------------------------------------------- copy-paste guard (Salem: 3 rooms within 2 minutes → 100 seconds)
export const COPY_PASTE_ROOMS = 3;
export const COPY_PASTE_WINDOW_MS = 2 * 60000;
export const COPY_PASTE_BLOCK_MS = testOr('UMINION_CHAT_COPY_BLOCK_MS', 100000);
export const COPY_PASTE_MIN_LENGTH = 6; // "hi", "lol", "ok" in several rooms is not spam
const normalise = (text) => String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();
/** check() before a post: refuses (and starts the 100-second wait) when this would be the same text in a 3rd room within 2 minutes. */
export function makeCopyPasteGuard() {
    const recent = new Map();
    const blocked = new Map();
    return {
        check(sender, room, text, now = Date.now()) {
            const until = blocked.get(sender) || 0;
            if (until > now)
                return { ok: false, waitMs: until - now };
            const clean = normalise(text);
            if (clean.length < COPY_PASTE_MIN_LENGTH)
                return { ok: true };
            const list = (recent.get(sender) || []).filter(item => now - item.at < COPY_PASTE_WINDOW_MS);
            const rooms = new Set(list.filter(item => item.text === clean).map(item => item.room));
            rooms.add(room);
            if (rooms.size >= COPY_PASTE_ROOMS) {
                blocked.set(sender, now + COPY_PASTE_BLOCK_MS);
                recent.set(sender, []);
                return { ok: false, waitMs: COPY_PASTE_BLOCK_MS };
            }
            recent.set(sender, list);
            return { ok: true };
        },
        record(sender, room, text, now = Date.now()) {
            const clean = normalise(text);
            if (clean.length < COPY_PASTE_MIN_LENGTH)
                return;
            const list = (recent.get(sender) || []).filter(item => now - item.at < COPY_PASTE_WINDOW_MS);
            list.push({ text: clean, room, at: now });
            recent.set(sender, list.slice(-20));
            if (recent.size > 20000)
                recent.clear();
        },
    };
}
// ---------------------------------------------------------------- /roll and /flip (Salem: "system lines that nobody can fake")
export const DICE_MAX = 10;
export const SIDES_MAX = 1000;
/** "/roll", "/roll d20", "/roll 3d6", "/flip" → the line the server writes (numbers from crypto.randomInt). Anything else: null. */
export function parseDiceCommand(content, random = randomInt) {
    const text = String(content || '').trim();
    if (/^\/flip$/i.test(text))
        return { kind: 'flip', text: `🪙 flipped a coin: ${random(0, 2) === 0 ? 'Heads' : 'Tails'}` };
    const roll = /^\/roll(?:\s+(\d{1,3})?d(\d{1,5}))?$/i.exec(text);
    if (!roll)
        return /^\/(roll|flip)\b/i.test(text) ? { error: 'Write /roll, /roll d20, /roll 3d6 (up to 10 dice of up to 1,000 sides) or /flip.' } : null;
    const dice = roll[1] ? Number(roll[1]) : 1;
    const sides = roll[2] ? Number(roll[2]) : 6;
    if (dice < 1 || dice > DICE_MAX || sides < 2 || sides > SIDES_MAX)
        return { error: 'Write /roll, /roll d20, /roll 3d6 (up to 10 dice of up to 1,000 sides) or /flip.' };
    const values = Array.from({ length: dice }, () => random(1, sides + 1));
    const total = values.reduce((a, b) => a + b, 0);
    return { kind: 'roll', text: dice === 1 ? `🎲 rolled a d${sides}: ${total}` : `🎲 rolled ${dice}d${sides}: ${values.join(' + ')} = ${total}` };
}
// ---------------------------------------------------------------- @mentions
export const MENTIONS_PER_MESSAGE = 5;
/** Usernames tagged with @ (every username starts with "u"), lower-cased, at most 5, each once. */
export function findMentions(content) {
    const out = [];
    const re = /(^|[^A-Za-z0-9_@.])@(u[A-Za-z0-9_.-]{1,39})/g;
    let match;
    while ((match = re.exec(String(content || ''))) && out.length < MENTIONS_PER_MESSAGE) {
        const name = match[2].replace(/[.\-]+$/, '').toLowerCase();
        if (name.length > 1 && !out.includes(name))
            out.push(name);
    }
    return out;
}
// ---------------------------------------------------------------- reply tokens (notification "Reply" button)
export const REPLY_TOKEN_HOURS = 24;
export async function makeReplyToken(userId, room, messageId) {
    const token = randomBytes(24).toString('base64url');
    await db.insertInto('ChatReplyTokens').values({ token, user_id: userId, room, message_id: messageId,
        expires_at: new Date(Date.now() + REPLY_TOKEN_HOURS * 3600000).toISOString(), used_at: null }).execute();
    return token;
}
/** Uses a token once. Answers whose it is and for which room, or null (unknown, used, expired). */
export async function useReplyToken(token) {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(String(token || '')))
        return null;
    const now = new Date().toISOString();
    const result = await db.updateTable('ChatReplyTokens').set({ used_at: now }).where('token', '=', token).where('used_at', 'is', null)
        .where('expires_at', '>', now).executeTakeFirst();
    if (!Number(result.numUpdatedRows))
        return null;
    const row = await db.selectFrom('ChatReplyTokens').select(['user_id', 'room', 'message_id']).where('token', '=', token).executeTakeFirst();
    return row ? { userId: row.user_id, room: row.room, messageId: row.message_id } : null;
}
/** Notifications about a chat message carry a reply key, so iPhone's "Reply" (and later Android's) can answer from the lock screen. */
export async function chatNotice(userId, kind, title, room, chat, messageId) {
    let replyToken;
    try {
        replyToken = await makeReplyToken(userId, room, messageId);
    }
    catch {
        replyToken = undefined;
    }
    const message = { title, body: 'Tap to open the chat room, or reply here.', data: { open: 'chat', chat, ...(replyToken ? { replyToken } : {}) } };
    notifyPhonesLater([userId], kind, message);
}
/** "@uName" in a sent message: each tagged member (not the sender, not across a block, not a chat-banned sender) gets a notification. */
export async function notifyMentions(names, senderId, shownName, room, chat, messageId) {
    if (!names.length || !chat)
        return [];
    try {
        const users = await db.selectFrom('users').select(['id', 'username']).where(sql `lower(username)`, 'in', names).execute();
        const told = [];
        for (const user of users) {
            if (user.id === senderId)
                continue;
            if (senderId && await eitherBlocked(senderId, user.id))
                continue;
            // A member-made room: only tell people who may go in (invite-only rooms).
            if (userRoomId(room) && !(await mayEnterUserRoom(userRoomId(room), user.id)))
                continue;
            if (chatRoomAccess(room, true) !== 'ok')
                continue;
            await chatNotice(user.id, 'chat_mentions', shownName ? `${shownName} mentioned you` : 'Someone mentioned you', room, chat, messageId);
            told.push(user.id);
        }
        return told;
    }
    catch {
        return [];
    }
}
// ---------------------------------------------------------------- member-made rooms that are invite-only (README 32.12)
export async function mayEnterUserRoom(roomId, userId) {
    if (!userId)
        return false;
    const room = await db.selectFrom('user_chatrooms').select(['creator_id', 'is_private']).where('id', '=', roomId).executeTakeFirst();
    if (!room)
        return false;
    if (!Number(room.is_private) || room.creator_id === userId || userId === 1)
        return true;
    return !!(await db.selectFrom('user_chatroom_members').select('user_id').where('room_id', '=', roomId).where('user_id', '=', userId).executeTakeFirst());
}
// ---------------------------------------------------------------- hold words (user id 1's list)
let holdCache = null;
export const forgetHoldWords = () => { holdCache = null; };
export async function holdWords() {
    if (holdCache && Date.now() - holdCache.at < 30000)
        return holdCache.words;
    const rows = await db.selectFrom('ChatHoldWords').select('word').execute().catch(() => []);
    holdCache = { words: rows.map(r => r.word.toLowerCase()), at: Date.now() };
    return holdCache.words;
}
/** The first hold word in the text: a whole word for plain words ("scam" holds "SCAM!" but not "scampi"), a part for anything else. */
export function findHoldWord(text, words) {
    const lower = String(text || '').toLowerCase();
    for (const word of words) {
        if (!word)
            continue;
        if (/^[a-z0-9]+$/.test(word)) {
            if (new RegExp(`(^|[^a-z0-9])${word}([^a-z0-9]|$)`).test(lower))
                return word;
        }
        else if (lower.includes(word))
            return word;
    }
    return null;
}
export const HOLD_WORD_MAX = 60;
export const cleanHoldWord = (value) => String(value ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, HOLD_WORD_MAX + 1);
// ---------------------------------------------------------------- raid lock (user id 1: members-only for 15 minutes or 3 hours)
export const RAID_LOCK_MINUTES = [15, 180];
const raidLocks = new Map();
export async function loadRaidLocks() {
    const rows = await db.selectFrom('ChatRaidLocks').select(['room', 'until']).execute().catch(() => []);
    raidLocks.clear();
    for (const row of rows) {
        const until = Date.parse(row.until);
        if (until > Date.now())
            raidLocks.set(row.room, until);
    }
}
/** When the room's raid lock ends (ms), or 0 when it is open to guests. */
export function raidLockedUntil(room, now = Date.now()) {
    const until = raidLocks.get(room) || 0;
    if (until && until <= now) {
        raidLocks.delete(room);
        return 0;
    }
    return until;
}
export async function setRaidLock(room, minutes, by) {
    if (!minutes) {
        raidLocks.delete(room);
        await db.deleteFrom('ChatRaidLocks').where('room', '=', room).execute();
        return 0;
    }
    const until = Date.now() + minutes * 60000;
    raidLocks.set(room, until);
    const values = { until: new Date(until).toISOString(), set_by: by, set_at: new Date().toISOString() };
    await db.insertInto('ChatRaidLocks').values({ room, ...values }).onConflict(oc => oc.column('room').doUpdateSet(values)).execute();
    return until;
}
export const raidLockList = () => [...raidLocks.entries()].filter(([, until]) => until > Date.now()).map(([room, until]) => ({ room, until: new Date(until).toISOString() }));
// ---------------------------------------------------------------- pile-on limit
export const DOWNVOTES_PER_PERSON_PER_DAY = 10;
/** True when this voter may give this person one more thumbs-down today; counts it if so. */
export async function takeDownvote(voterId, targetKey, day) {
    const row = await db.selectFrom('ChatDownvoteLog').select('count').where('voter_id', '=', voterId).where('target_key', '=', targetKey).where('day', '=', day).executeTakeFirst();
    if (Number(row?.count || 0) >= DOWNVOTES_PER_PERSON_PER_DAY)
        return false;
    await db.insertInto('ChatDownvoteLog').values({ voter_id: voterId, target_key: targetKey, day, count: 1 })
        .onConflict(oc => oc.columns(['voter_id', 'target_key', 'day']).doUpdateSet({ count: sql `count + 1` })).execute();
    return true;
}
// ---------------------------------------------------------------- counts only (Traffic → Chat)
const ZERO_HOURS = JSON.stringify(Array(24).fill(0));
/** One more message in this room today (the room's own local day and hour). Never stores what was written. */
export async function bumpDailyStats(room, day, hour, extra = {}) {
    try {
        await db.insertInto('ChatDailyStats').values({ room, day, messages: 1, guest_messages: extra.guest ? 1 : 0, pictures: extra.picture ? 1 : 0,
            hours: ZERO_HOURS, first_ms_total: 0, first_ms_count: 0 })
            .onConflict(oc => oc.columns(['room', 'day']).doUpdateSet({
            messages: sql `messages + 1`, guest_messages: sql `guest_messages + ${extra.guest ? 1 : 0}`, pictures: sql `pictures + ${extra.picture ? 1 : 0}`,
        })).execute();
        const h = Math.max(0, Math.min(23, Math.floor(hour)));
        await sql `UPDATE ChatDailyStats SET hours = json_set(CASE WHEN json_array_length(hours) = 24 THEN hours ELSE ${ZERO_HOURS} END,
      ${`$[${h}]`}, coalesce(json_extract(hours, ${`$[${h}]`}), 0) + 1) WHERE room = ${room} AND day = ${day}`.execute(db);
    }
    catch (error) {
        console.error('[CHAT STATS] bump failed:', error?.message || error);
    }
}
/** How long a room took to show its first messages (join → messages sent), added to the day's total. */
export async function noteFirstMessagesMs(room, day, ms) {
    try {
        const value = Math.max(0, Math.min(60000, Math.round(ms)));
        await db.insertInto('ChatDailyStats').values({ room, day, messages: 0, guest_messages: 0, pictures: 0, hours: ZERO_HOURS, first_ms_total: value, first_ms_count: 1 })
            .onConflict(oc => oc.columns(['room', 'day']).doUpdateSet({ first_ms_total: sql `first_ms_total + ${value}`, first_ms_count: sql `first_ms_count + 1` })).execute();
    }
    catch { /* counts never stop a chat */ }
}
// ---------------------------------------------------------------- room names people read ("#28 Sports, Chatroom 1")
const splitWords = (name) => name.replace(/^SisterUnion\d{3}/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/And/g, ' and ').replace(/\s+/g, ' ').trim();
export async function roomLabel(room) {
    const sister = /^SisterUnion(\d{3})[A-Za-z0-9]*-chatroom-([1-7])$/.exec(room);
    if (sister) {
        const page = Number(sister[1]);
        const look = (await allLooks().catch(() => new Map())).get(page);
        const pageName = look?.title || splitWords(CHAT_PAGE_NAMES[page - 1] || '') || `Page ${page}`;
        const roomName = look?.roomTitles?.[sister[2]] || `Chatroom ${sister[2]}`;
        return `#${String(page).padStart(2, '0')} ${pageName}, ${roomName}`;
    }
    const member = userRoomId(room);
    if (member) {
        const row = await db.selectFrom('user_chatrooms').select('title').where('id', '=', member).executeTakeFirst().catch(() => undefined);
        return row ? `the member room "${row.title}"` : 'a member room';
    }
    return 'a chat room';
}
// ---------------------------------------------------------------- follow a room
export const FOLLOW_NOTICE_EVERY_MS = testOr('UMINION_CHAT_FOLLOW_EVERY_MS', 60 * 60000); // at most one note an hour per room
// ~~export const FOLLOW_MAIL_EVERY_MS = 24 * 60 * 60_000; // the umiMail copy (for members with no phone) at most once a day per room~~
// (Salem, 2026-12-31: app users get the umiMail too, with no once-a-day limit; each member has two switches instead, see followSettingsFor.)
export const FOLLOWS_PER_MEMBER = 50;
let io = null;
export const setExtrasIo = (server) => { io = server; };
const chatKey = (room) => {
    const sister = /^SisterUnion(\d{3})[A-Za-z0-9]*-chatroom-([1-7])$/.exec(room);
    if (sister)
        return `${Number(sister[1])}-${sister[2]}`;
    const member = userRoomId(room);
    return member ? `u${member}` : null;
};
async function inRoomNow(room, userId) {
    if (!io)
        return false;
    for (const s of await io.in(room).fetchSockets())
        if (s.user?.userId === userId)
            return true;
    return false;
}
let followsRunning = false;
/** Runs from chat.ts's minute sweeper. For each follow with new messages since the last note (not their own), one short note. */
/** The member's two switches for followed rooms (Settings → Followed chat rooms). Phone = PushPreferences.chat_follows (the same switch
 *  as the phone panel's "A chat room I follow…"); umiMail = ChatFollowSettings.mail_on. Both start on. */
export async function followSettingsFor(userId) {
    const push = await db.selectFrom('PushPreferences').select('chat_follows').where('user_id', '=', userId).executeTakeFirst();
    const mail = await db.selectFrom('ChatFollowSettings').select('mail_on').where('user_id', '=', userId).executeTakeFirst();
    return { phone: push ? Number(push.chat_follows ?? 1) === 1 : true, umimail: mail ? Number(mail.mail_on) === 1 : true };
}
export async function runFollowNotices(now = Date.now()) {
    if (followsRunning)
        return 0;
    followsRunning = true;
    let told = 0;
    try {
        const due = new Date(now - FOLLOW_NOTICE_EVERY_MS).toISOString();
        const follows = await db.selectFrom('ChatRoomFollows').selectAll()
            .where(eb => eb.or([eb('notified_at', 'is', null), eb('notified_at', '<=', due)])).limit(500).execute();
        for (const follow of follows) {
            const since = follow.notified_at || follow.created_at;
            const { n } = await db.selectFrom('messages').select(db.fn.countAll().as('n')).where('room', '=', follow.room)
                .where('timestamp', '>', since.replace('T', ' ').slice(0, 19))
                .where(eb => eb.or([eb('user_id', 'is', null), eb('user_id', '!=', follow.user_id)])).executeTakeFirstOrThrow();
            const count = Number(n) || 0;
            if (!count)
                continue;
            if (await inRoomNow(follow.room, follow.user_id))
                continue; // they are reading it right now
            if (userRoomId(follow.room) && !(await mayEnterUserRoom(userRoomId(follow.room), follow.user_id)))
                continue;
            const chat = chatKey(follow.room);
            const label = await roomLabel(follow.room);
            const title = `${count} new message${count === 1 ? '' : 's'} in ${label}`;
            const stamp = new Date(now).toISOString();
            // Salem (2026-12-31): a phone notice AND a umiMail, each with its own switch in Settings → Followed chat rooms.
            // The room still sends at most one note an hour (FOLLOW_NOTICE_EVERY_MS); the umiMail no longer waits a day.
            const wants = await followSettingsFor(follow.user_id);
            if (wants.phone && chat)
                notifyPhonesLater([follow.user_id], 'chat_follows', { title, body: 'Tap to open the chat room.', data: { open: 'chat', chat } });
            if (wants.umimail) {
                await sendSystemNotice([follow.user_id], title, `${title}. Open the uHome-Hub to read them. (You follow this room; unfollow it with the Follow button in the room, or turn these umiMails off in Settings → Followed chat rooms.)`, chat ? `/?uhubchat=${chat}` : null, false, false, true).catch(() => undefined); // 22.084 (Salem): the umiMail never buzzes for a follow note; only the "Phone notifications" switch above buzzes
                await db.updateTable('ChatRoomFollows').set({ mailed_at: stamp }).where('user_id', '=', follow.user_id).where('room', '=', follow.room).execute();
            }
            if (!wants.phone && !wants.umimail)
                continue; // both switches off: nothing is sent, and the count keeps growing until one is on
            await db.updateTable('ChatRoomFollows').set({ notified_at: stamp }).where('user_id', '=', follow.user_id).where('room', '=', follow.room).execute();
            told += 1;
        }
    }
    catch (error) {
        console.error('[CHAT FOLLOWS] notices failed:', error?.message || error);
    }
    finally {
        followsRunning = false;
    }
    return told;
}
// ---------------------------------------------------------------- earlier days: keep 7 days, copy every night (README 32.6)
// To keep earlier days longer (or shorter), change this one number and restart the API; nothing else reads its own copy.
// (The tests may set UMINION_CHAT_ARCHIVE_KEEP_DAYS, honoured only when NODE_ENV=test, so their old sample days are not cleaned away.)
export const CHAT_ARCHIVE_KEEP_DAYS = testOr('UMINION_CHAT_ARCHIVE_KEEP_DAYS', 7);
export const CHAT_BACKUP_COPIES = 14;
const dataDir = () => process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data');
/** Removes archived days older than CHAT_ARCHIVE_KEEP_DAYS (by when they were written), and stale previews/tokens/pictures records. */
export async function purgeOldChat(now = chatNow().getTime()) {
    try {
        const cutoff = new Date(now - CHAT_ARCHIVE_KEEP_DAYS * 86400000).toISOString().replace('T', ' ').slice(0, 19);
        const result = await db.deleteFrom('ChatArchiveMessages').where('timestamp', '<', cutoff).executeTakeFirst();
        const gone = Number(result.numDeletedRows || 0);
        const old = new Date(now - 2 * 86400000).toISOString();
        await db.deleteFrom('ChatReplyTokens').where('expires_at', '<', old).execute();
        await db.deleteFrom('ChatPictures').where('used_at', 'is', null).where('created_at', '<', old).execute();
        await db.deleteFrom('LinkPreviews').where('fetched_at', '<', new Date(now - 30 * 86400000).toISOString()).execute();
        await db.deleteFrom('ChatDownvoteLog').where('day', '<', new Date(now - 3 * 86400000).toISOString().slice(0, 10)).execute();
        await db.deleteFrom('ChatDailyStats').where('day', '<', new Date(now - 400 * 86400000).toISOString().slice(0, 10)).execute();
        await db.deleteFrom('ChatHeldMessages').where('status', '!=', 'held').where('handled_at', '<', new Date(now - 30 * 86400000).toISOString()).execute();
        if (gone)
            console.log(`[CHAT ARCHIVE] ${gone} archived message(s) older than ${CHAT_ARCHIVE_KEEP_DAYS} days removed`);
        return gone;
    }
    catch (error) {
        console.error('[CHAT ARCHIVE] purge failed:', error?.message || error);
        return 0;
    }
}
const easternDay = (now) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
const easternHour = (now) => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(new Date(now)));
export const backupFolder = () => path.join(dataDir(), 'backups');
/** Once a night (after 3 a.m. Eastern): every archived message, gzipped JSON lines, into the backups folder; the newest 14 kept. */
export async function nightlyArchiveCopy(now = Date.now(), force = false) {
    try {
        if (!force && easternHour(now) < 3)
            return null;
        const day = easternDay(now);
        const folder = backupFolder();
        const file = path.join(folder, `chat-archive-${day}.json.gz`);
        if (fs.existsSync(file) && !force)
            return null;
        fs.mkdirSync(folder, { recursive: true });
        const rows = await db.selectFrom('ChatArchiveMessages').selectAll().orderBy('id').execute();
        const text = rows.map(row => JSON.stringify(row)).join('\n');
        const temp = `${file}.part`;
        fs.writeFileSync(temp, zlib.gzipSync(Buffer.from(text, 'utf8')));
        fs.renameSync(temp, file);
        const copies = fs.readdirSync(folder).filter(name => /^chat-archive-\d{4}-\d{2}-\d{2}\.json\.gz$/.test(name)).sort();
        for (const name of copies.slice(0, Math.max(0, copies.length - CHAT_BACKUP_COPIES)))
            fs.rmSync(path.join(folder, name), { force: true });
        console.log(`[CHAT ARCHIVE] nightly copy: ${rows.length} message(s) → ${path.basename(file)}`);
        return file;
    }
    catch (error) {
        console.error('[CHAT ARCHIVE] nightly copy failed:', error?.message || error);
        return null;
    }
}
// ---------------------------------------------------------------- pictures in chat
export const CHAT_PICTURE_FOLDER = 'chat-pictures';
const pictureDir = () => path.join(dataDir(), 'uploads', CHAT_PICTURE_FOLDER);
const pictureUploads = makeRateLimiter(30, 3600000); // 30 pictures an hour per member
/** The picture a member uploaded for this message: theirs, not used yet, less than an hour old. Marks it used and answers its address. */
export async function claimChatPicture(pictureId, userId) {
    const id = Number(pictureId);
    if (!Number.isInteger(id) || id <= 0)
        return null;
    const since = new Date(Date.now() - 3600000).toISOString();
    const now = new Date().toISOString();
    const result = await db.updateTable('ChatPictures').set({ used_at: now }).where('id', '=', id).where('user_id', '=', userId)
        .where('used_at', 'is', null).where('created_at', '>', since).executeTakeFirst();
    if (!Number(result.numUpdatedRows))
        return null;
    const row = await db.selectFrom('ChatPictures').select('file_name').where('id', '=', id).executeTakeFirst();
    return row ? `/api/uploads/${CHAT_PICTURE_FOLDER}/${row.file_name}` : null;
}
// ---------------------------------------------------------------- routes
const router = Router();
let replyPoster = null;
/** chat.ts hands over its own send (same checks as typing in the room). */
export const setReplyPoster = (fn) => { replyPoster = fn; };
router.post('/api/chat/picture', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        if ((await accountBans(userId)).chatsBanned)
            return res.status(403).json({ error: CHATS_BAN_TEXT });
        if (await isTalkingBanned(userId))
            return res.status(403).json({ error: TALKING_BANNED_TEXT });
        if (!pictureUploads(`u:${userId}`))
            return res.status(429).json({ error: 'That is a lot of pictures. Try again in a while.' });
        const picture = req.files?.picture;
        if (!picture)
            return res.status(400).json({ error: 'Choose a picture first.' });
        if (Array.isArray(picture))
            return res.status(400).json({ error: 'One picture per message.' });
        const stored = await storeUploadedPicture(picture, pictureDir(), randomUUID(), { extensions: PHONE_PICTURE_EXTENSIONS, kindsText: 'JPG, PNG, WebP or HEIC (iPhone/Android)' });
        if ('error' in stored)
            return res.status(400).json({ error: stored.error });
        queuePictureAsset(`${CHAT_PICTURE_FOLDER}/${stored.fileName}`);
        const row = await db.insertInto('ChatPictures').values({ user_id: userId, file_name: stored.fileName, created_at: new Date().toISOString(), used_at: null })
            .returning('id').executeTakeFirstOrThrow();
        res.status(201).json({ pictureId: row.id, url: `/api/uploads/${CHAT_PICTURE_FOLDER}/${stored.fileName}` });
    }
    catch (error) {
        console.error('[CHAT] picture upload failed:', error);
        res.status(500).json({ error: 'The picture could not be saved' });
    }
});
router.get('/api/chat/follows', requireAuth, async (req, res) => {
    const rows = await db.selectFrom('ChatRoomFollows').select(['room', 'created_at']).where('user_id', '=', req.user.userId).execute();
    res.set('Cache-Control', 'no-store').json({ rooms: rows.map(r => r.room), perMember: FOLLOWS_PER_MEMBER });
});
router.post('/api/chat/follows', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const room = String(req.body?.room || '');
        if (chatRoomAccess(room, true) !== 'ok')
            return res.status(400).json({ error: 'Unknown chat room.' });
        if (userRoomId(room) && !(await mayEnterUserRoom(userRoomId(room), userId)))
            return res.status(403).json({ error: 'That room is invite-only.' });
        if (req.body?.follow === false) {
            await db.deleteFrom('ChatRoomFollows').where('user_id', '=', userId).where('room', '=', room).execute();
            return res.json({ following: false });
        }
        const { n } = await db.selectFrom('ChatRoomFollows').select(db.fn.countAll().as('n')).where('user_id', '=', userId).executeTakeFirstOrThrow();
        if (Number(n) >= FOLLOWS_PER_MEMBER)
            return res.status(429).json({ error: `You can follow up to ${FOLLOWS_PER_MEMBER} rooms.` });
        const now = new Date().toISOString();
        await db.insertInto('ChatRoomFollows').values({ user_id: userId, room, created_at: now, notified_at: now, mailed_at: null })
            .onConflict(oc => oc.columns(['user_id', 'room']).doNothing()).execute();
        res.json({ following: true });
    }
    catch (error) {
        console.error('[CHAT FOLLOWS] change failed:', error);
        res.status(500).json({ error: 'That did not work. Please try again.' });
    }
});
/** Settings → Followed chat rooms: { phone, umimail } (members only). */
router.get('/api/chat/follows/settings', requireAuth, async (req, res) => {
    res.set('Cache-Control', 'no-store').json(await followSettingsFor(req.user.userId));
});
router.put('/api/chat/follows/settings', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const now = new Date().toISOString();
        if (typeof req.body?.phone === 'boolean') {
            const on = req.body.phone ? 1 : 0;
            await db.insertInto('PushPreferences').values({ user_id: userId, chat_follows: on, updated_at: now })
                .onConflict(oc => oc.column('user_id').doUpdateSet({ chat_follows: on, updated_at: now })).execute();
        }
        if (typeof req.body?.umimail === 'boolean') {
            const on = req.body.umimail ? 1 : 0;
            await db.insertInto('ChatFollowSettings').values({ user_id: userId, mail_on: on, updated_at: now })
                .onConflict(oc => oc.column('user_id').doUpdateSet({ mail_on: on, updated_at: now })).execute();
        }
        res.json(await followSettingsFor(userId));
    }
    catch (error) {
        console.error('[CHAT FOLLOWS] settings failed:', error);
        res.status(500).json({ error: 'That did not save. Please try again.' });
    }
});
/** The phone's "Reply" on a reply/mention notification: { token, text }. The token is the key (one use, 24 hours, one room). */
router.post('/api/chat/notification-reply', async (req, res) => {
    try {
        const text = String(req.body?.text ?? '').trim();
        if (!text)
            return res.status(400).json({ error: 'Write a reply first.' });
        const owner = await useReplyToken(String(req.body?.token || ''));
        if (!owner)
            return res.status(403).json({ error: 'That reply link has expired. Open the chat room to answer.' });
        if (!replyPoster)
            return res.status(503).json({ error: 'The chat is starting up. Try again in a moment.' });
        const answer = await replyPoster(owner.userId, owner.room, text, owner.messageId);
        if (!answer.ok)
            return res.status(400).json({ error: answer.error || 'That reply could not be sent.' });
        res.status(201).json({ ok: true });
    }
    catch (error) {
        console.error('[CHAT] notification reply failed:', error);
        res.status(500).json({ error: 'That reply could not be sent.' });
    }
});
export default router;
//# sourceMappingURL=chat-extras.js.map