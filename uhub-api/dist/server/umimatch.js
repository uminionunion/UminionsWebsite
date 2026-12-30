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
// 13.041 (2026-12-13, Salem): Supah-Interested ('super' swipe), notifications (asked only when signing up), undo = the previous
// person only, no read receipts (read_at never leaves the server), report actions for user 1 only (Archive / Delete / Remove
// user / PermaBan) with a moderation log, UmiMatch bans (account, and for PermaBan also the address), weekly packing of closed
// records, and nobody who never signed up is kept in any UmiMatch table (init-data.cjs cleans old rows).
// 13.042 (2026-12-13, Salem): prompts (+ liking one answer with a note), a 10-second voice hello (heard only on request), photo backs
// (only matches can flip them; the owner sees a count), 3 interests, intention + filter, a drawn search area, hide my town / my
// marker, heat-glow map with a pulse for Supah-Interested from your town, Supah-Interested 3 a day, games (swipe down = game
// invite; two invites = a game match whose chat opens after 90 s of play; tic-tac-toe in any match's chat), reactions, the
// scam-message shield (admin-editable words) and PermaBan switched off until Quest 66.
// 13.043 (2026-12-13, Salem): liking one photo (with a note); voice notes (one a day; sending one = a like; the other person hears
// it only after they like back, then Keep / Delete / Report; every voice note is gone after 7 days); Make Art Together (a shared
// drawing page for 10 minutes, once per match; games are always picked at random); map fog (towns stay misty until you've swiped
// through everyone there who can show up for you); reaction emojis the UmiMatch admin uploads.
import { Router } from 'express';
import { sql } from 'kysely';
import path from 'path';
import fs from 'fs';
import sharp from 'sharp';
import zlib from 'zlib';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';
import { hasNoUmiMatch } from './admin-roles.js'; // 22.039
import { clientAddress } from './client-address.js';
import { accountBans, addressPermabanned, setBanFlags, syncBanFlags, UMIMATCH_BAN_TEXT } from './site-bans.js';
import { queuePictureAsset, removePictureAsset, uploadsDirectory } from './picture-assets.js';
import { GENDERS, INTERESTS, PHOTO_SLOTS, REPORT_REASONS, SKIP_COMES_BACK_DAYS, DISCOVER_PAGE_SIZE, NOTIFY_TEXT, NOTIFY_QUIET_SECONDS, PACK_AFTER_DAYS, isLikeAction, SUPAH_PER_DAY, PERMABAN_ENABLED, snapToArea, pickOne, mutualInterest, distanceBetween, roundedDistance, clampDistance, orderedPhotos, orderedSlots, discoverOrder, withinSearchAreas, intentionFits, INTENTIONS, LIKE_NOTE_MAX, cleanPrompts, cleanTags, cleanIntentionFilter, cleanBacks, cleanShape, scamMatches, cleanScamWord, REACTION_KEYS, CHAT_UNLOCK_SECONDS, playSecondsAfterMove, newTicTacToe, ticTacToeMove, ticTacToeResult, VOICE_MAX_BYTES, voiceFormat, newArt, artOver, artStroke, pickGame, VOICE_NOTES_PER_DAY, VOICE_NOTE_KEEP_DAYS, LIKE_PHOTO_NOTE_MAX, townCleared, } from './umimatch-rules.js';
const router = Router();
const asString = (value) => Array.isArray(value) ? String(value[0] ?? '') : String(value ?? '');
const asId = (value) => { const n = Number(asString(value)); return Number.isInteger(n) && n > 0 ? n : null; };
const fail = (res, status, error) => res.status(status).json({ error });
/** Salem (13.041): the UmiMatch admin is the account with user id 1 (reports and their buttons are only for it). */
const TOP_ADMIN_ID = 1;
// ---------- live updates (Socket.IO) ----------
// Every logged-in socket joins its own room `umimatch:<userId>` (the sign-in check is chat.ts's io.use). New messages,
// matches and unmatches are pushed there, so an open UmiMatch window updates without asking again.
let io = null;
const room = (userId) => `umimatch:${userId}`;
const push = (userId, event, payload) => { io?.to(room(userId)).emit(event, payload); };
const lastNotified = new Map();
async function notify(userId, kind) {
    try {
        const profile = await db.selectFrom('UmiMatchProfiles').select(['notify_opt_in']).where('user_id', '=', userId).executeTakeFirst();
        if (Number(profile?.notify_opt_in) !== 1)
            return;
        const now = Date.now();
        if (now - (lastNotified.get(userId) || 0) < NOTIFY_QUIET_SECONDS * 1000)
            return;
        lastNotified.set(userId, now);
        push(userId, 'umimatchNotify', { kind, text: NOTIFY_TEXT });
    }
    catch (error) {
        console.error('[UMIMATCH] Notification failed:', error);
    }
}
export function attachUmiMatchSockets(server) {
    io = server;
    server.on('connection', socket => {
        const userId = socket.user?.userId;
        if (typeof userId === 'number')
            socket.join(room(userId));
    });
    startPacking();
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
// ---------- voice hello (13.042) ----------
// Kept OUTSIDE the uploads folder (DATA_DIRECTORY/umimatch-voice), so no public address serves it. The only way to hear one is
// GET /api/umimatch/voice/:userId, which needs a signed-up member who opened that profile and pressed the voice button.
const voiceDirectory = () => path.join(path.dirname(uploadsDirectory()), 'umimatch-voice');
const VOICE_NAME = /^\d+-\d+-[a-z0-9]+\.(webm|ogg|m4a|wav|mp3)$/;
async function deleteVoice(name) {
    if (name && VOICE_NAME.test(name))
        await fs.promises.rm(path.join(voiceDirectory(), name), { force: true }).catch(() => { });
}
/** Checks an uploaded recording (size + first bytes) and saves it in the voice folder. Returns the file name. */
async function saveVoiceFile(userId, file) {
    if (!file)
        throw new UserError('No recording was received.');
    if (file.size > VOICE_MAX_BYTES)
        throw new UserError('That recording is too long. Please record up to 10 seconds.');
    const head = file.tempFilePath ? await fs.promises.readFile(file.tempFilePath).then(b => b.subarray(0, 16)) : (file.data || Buffer.alloc(0)).subarray(0, 16);
    const format = voiceFormat(head);
    if (!format)
        throw new UserError('That file is not a voice recording.');
    const name = `${userId}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}${format.ext}`;
    await fs.promises.mkdir(voiceDirectory(), { recursive: true });
    await file.mv(path.join(voiceDirectory(), name));
    return name;
}
const uploadedFile = (req, field) => {
    const upload = req.files?.[field];
    return Array.isArray(upload) ? upload[0] : upload;
};
const loadProfile = (userId) => db.selectFrom('UmiMatchProfiles').selectAll().where('user_id', '=', userId).executeTakeFirst();
const isActive = (p) => !!p && Number(p.is_enrolled) === 1 && !p.deleted_at && !!p.adult_confirmed_at;
// 13.050 (Salem, 2026-12-14): "Undiscoverable" (Settings, default off) = a break from UmiMatch. While it is on, the member is left out of
// everyone's Discover, the map counts and the fog; nobody can newly swipe on them (or send them a voice note); and they can't discover
// or swipe on new people themselves. Existing matches keep everything: chat, messages, reactions, games, voice notes.
const isUndiscoverable = (p) => !!p && Number(p.undiscoverable) === 1;
const UNDISCOVERABLE_SELF_TEXT = 'You are undiscoverable, so Discover is paused. Your matches and chats still work. Turn Undiscoverable off in Settings to meet new people.';
const UNDISCOVERABLE_THEM_TEXT = 'This member is taking a break from UmiMatch.';
// ---------- bans (13.041) ----------
// "Remove user" bans the account from UmiMatch; "PermaBan" bans the account AND the internet address it last used UmiMatch from.
// ~~Bans are UmiMatch-only: the rest of uminion.com still works for them.~~ Out of date (13.047): a PermaBan also closes the uHub (site-bans.ts).
// ~~The ban rows themselves decided (any UmiMatchBans row for the account or a permaban row for the address).~~ Out of date (13.047,
// Salem): the 0/1 switches on the account decide (users.is_banned_from_umimatch / is_permabanned, see site-bans.ts), so a
// ban can be undone by hand; a PermaBan's saved address only counts while that account's is_permabanned is still 1.
async function isBanned(userId, ip) {
    const flags = await accountBans(userId);
    if (flags.permabanned || flags.umimatchBanned)
        return true;
    return addressPermabanned(ip);
}
export const UMIMATCH_OFF_TEXT = 'UmiMatch is turned off for this account.'; // 22.039
const BANNED_TEXT = UMIMATCH_BAN_TEXT; // ~~'You can no longer use UmiMatch.'~~ (out of date, 13.047: Salem's wording)
// Every UmiMatch request: signed in, not banned. The address is kept only for members who signed up (for PermaBan).
router.use('/api/umimatch', requireAuth, async (req, res, next) => {
    try {
        const userId = req.user.userId;
        // 22.039 (Salem): "Lets remove everything umimatch related for user id 10." A limited admin (uA) has no UmiMatch: not shown as
        // signed up (so Settings offers nothing), and every other UmiMatch request is refused. admin-roles.ts hasNoUmiMatch.
        if (userId !== TOP_ADMIN_ID && await hasNoUmiMatch(userId)) {
            if (req.method === 'GET' && req.path === '/profile')
                return res.json({ profile: { is_enrolled: 0, photos: [] }, off: true, message: UMIMATCH_OFF_TEXT });
            return res.status(403).json({ error: UMIMATCH_OFF_TEXT, umimatchOff: true });
        }
        const ip = clientAddress(req);
        if (userId !== TOP_ADMIN_ID && await isBanned(userId, ip)) {
            if (req.method === 'GET' && req.path === '/profile')
                return res.json({ profile: { is_enrolled: 0, photos: [] }, banned: true, message: BANNED_TEXT });
            return res.status(403).json({ error: BANNED_TEXT, umimatchBanned: true });
        }
        if (ip) {
            await db.updateTable('UmiMatchProfiles').set({ last_ip: ip }).where('user_id', '=', userId).where('is_enrolled', '=', 1)
                .where(eb => eb.or([eb('last_ip', 'is', null), eb('last_ip', '!=', ip)])).execute();
        }
        next();
    }
    catch (error) {
        console.error('[UMIMATCH] Request check failed:', error);
        fail(res, 500, 'Something went wrong on our side. Please try again.');
    }
});
async function blockedIds(userId) {
    const rows = await db.selectFrom('UmiMatchBlocks').select(['user_id', 'blocked_user_id'])
        .where(eb => eb.or([eb('user_id', '=', userId), eb('blocked_user_id', '=', userId)])).execute();
    return new Set(rows.map(row => (row.user_id === userId ? row.blocked_user_id : row.user_id)));
}
async function isMatch(a, b) {
    const likes = await db.selectFrom('UmiMatchSwipes').select('user_id')
        .where('action', 'in', ['like', 'super', 'game']) // 13.042: a game invite counts as interest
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
    await endPairExtras(a, b);
}
/** 13.042: the chat, its reactions, the games and the play time go when a match ends (Salem: games disappear on unmatch). */
async function endPairExtras(a, b) {
    const k = pairKey(a, b);
    await db.deleteFrom('UmiMatchReactions').where('message_id', 'in', db.selectFrom('UmiMatchMessages').select('id').where(betweenUs(a, b))).execute();
    await db.deleteFrom('UmiMatchMessages').where(betweenUs(a, b)).execute();
    await db.deleteFrom('UmiMatchGames').where('user_low', '=', k.user_low).where('user_high', '=', k.user_high).execute();
    await db.deleteFrom('UmiMatchPairs').where('user_low', '=', k.user_low).where('user_high', '=', k.user_high).execute();
    // 13.043: voice notes between them go too (a reported one stays until the admin closes the report).
    const notes = await db.selectFrom('UmiMatchVoiceNotes').select(['id', 'file']).where(betweenVoice(a, b)).where('status', '!=', 'reported').execute();
    for (const n of notes)
        await deleteVoice(n.file);
    if (notes.length)
        await db.deleteFrom('UmiMatchVoiceNotes').where('id', 'in', notes.map(n => n.id)).execute();
}
const betweenVoice = (a, b) => (eb) => eb.or([
    eb.and([eb('sender_id', '=', a), eb('receiver_id', '=', b)]),
    eb.and([eb('sender_id', '=', b), eb('receiver_id', '=', a)]),
]);
/** What another member may see about someone: never their exact (or rough) coordinates, never their settings. */
// 13.042: "Hide my town" shows only the county/region the member's map click was in.
const shownPlace = (profile) => (Number(profile.hide_town) === 1 ? (profile.region || 'Town hidden') : (profile.city || ''));
function publicCard(user, profile, me) {
    return {
        id: user.id,
        username: user.username,
        profile_image_url: user.profile_image_url || null,
        profile: {
            bio: profile.bio || '', city: shownPlace(profile), gender: profile.gender || '', photos: orderedPhotos(profile),
            prompts: cleanPrompts(profile.prompts), interests: cleanTags(profile.interest_tags), intention: profile.intention || '',
            hasVoice: !!profile.voice_file,
        },
        distance: me ? roundedDistance(distanceBetween(me, profile)) : null,
    };
}
/** The member's own profile, with photo slots, their own rough spot (for the green pin on the map) and how often matches
 *  flipped each photo (13.042, shown only in their own Settings). */
const ownProfile = async (p) => {
    if (!p)
        return { is_enrolled: 0, photos: [] };
    const { last_ip: _ip, last_swipe_id: _swipe, voice_file: voice, ...rest } = p; // never sent to the page
    const flips = await db.selectFrom('UmiMatchPhotoFlips').select(['photo_slot', sql `count(*)`.as('n')])
        .where('owner_id', '=', p.user_id).groupBy('photo_slot').execute();
    return {
        ...rest, photos: orderedPhotos(p), has_voice: !!voice,
        prompts: cleanPrompts(p.prompts), interest_tags: cleanTags(p.interest_tags), intention_filter: cleanIntentionFilter(p.intention_filter),
        photo_backs: cleanBacks(p.photo_backs), search_shape: cleanShape(p.search_shape),
        flip_counts: Object.fromEntries(flips.map(f => [f.photo_slot, Number(f.n)])),
    };
};
/** No read receipts (Salem, 13.041): when a message was read stays on the server; it only drives your own unread counts. */
const outgoing = (message) => { const { read_at: _read, ...rest } = message; return rest; };
// ---------- pairs, games, reactions (13.042) ----------
const pairKey = (a, b) => (a < b ? { user_low: a, user_high: b } : { user_low: b, user_high: a });
const loadPair = (a, b) => { const k = pairKey(a, b); return db.selectFrom('UmiMatchPairs').selectAll().where('user_low', '=', k.user_low).where('user_high', '=', k.user_high).executeTakeFirst(); };
const pairInfo = (pair) => ({
    gameMatch: Number(pair?.game_match) === 1,
    chatLocked: Number(pair?.game_match) === 1 && !pair?.chat_unlocked_at,
    playSeconds: Number(pair?.play_seconds || 0),
    unlockSeconds: CHAT_UNLOCK_SECONDS,
});
const gameOut = (game) => {
    if (!game)
        return null;
    if (game.kind === 'art') { // 13.043 Make Art Together: finished when its 10 minutes are up
        const art = JSON.parse(game.state);
        return { id: game.id, kind: 'art', strokes: art.strokes, endsAt: art.endsAt, turn: null, status: artOver(art) ? 'done' : 'playing', winner: null };
    }
    const state = JSON.parse(game.state);
    return { id: game.id, kind: game.kind, board: state.board, x: state.x, o: state.o, turn: game.turn_user_id, status: game.status, winner: game.winner_id };
};
const latestGame = (a, b) => { const k = pairKey(a, b); return db.selectFrom('UmiMatchGames').selectAll().where('user_low', '=', k.user_low).where('user_high', '=', k.user_high).orderBy('id', 'desc').executeTakeFirst(); };
/** Starts a random game between two matches (Salem 13.043: nobody picks the game); for tic-tac-toe `first` plays X.
 *  Make Art Together is only picked if the pair hasn't done it yet (once per match). */
async function startGame(a, b, first) {
    const k = pairKey(a, b);
    const other = first === a ? b : a;
    const kind = pickGame(Number((await loadPair(a, b))?.art_done) === 1);
    const art = kind === 'art' ? 1 : 0;
    const now = new Date().toISOString();
    await db.insertInto('UmiMatchPairs').values({ ...k, last_move_at: now, art_done: art })
        .onConflict(oc => oc.columns(['user_low', 'user_high']).doUpdateSet(art ? { last_move_at: now, art_done: 1 } : { last_move_at: now })).execute();
    const state = kind === 'art' ? newArt(a, b) : newTicTacToe(first, other);
    return db.insertInto('UmiMatchGames').values({ ...k, kind, state: JSON.stringify(state), turn_user_id: kind === 'art' ? null : first }).returningAll().executeTakeFirstOrThrow();
}
/** Moves on one game are done one after another (two people drawing at once must not overwrite each other's lines). */
const gameLocks = new Map();
function withGameLock(gameId, work) {
    const before = gameLocks.get(gameId) || Promise.resolve();
    const run = before.catch(() => { }).then(work);
    const tail = run.catch(() => { });
    gameLocks.set(gameId, tail);
    void tail.then(() => { if (gameLocks.get(gameId) === tail)
        gameLocks.delete(gameId); });
    return run;
}
async function pushGame(a, b) {
    const [game, pair] = await Promise.all([latestGame(a, b), loadPair(a, b)]);
    push(a, 'umimatchGame', { with: b, game: gameOut(game), pair: pairInfo(pair) });
    push(b, 'umimatchGame', { with: a, game: gameOut(game), pair: pairInfo(pair) });
}
/** Reactions for a list of messages: { messageId: [{ user_id, emoji }] }. */
async function reactionsFor(messageIds) {
    var _a;
    if (!messageIds.length)
        return {};
    const rows = await db.selectFrom('UmiMatchReactions').select(['message_id', 'user_id', 'emoji']).where('message_id', 'in', messageIds).execute();
    const out = {};
    for (const r of rows)
        (out[_a = r.message_id] || (out[_a] = [])).push({ user_id: r.user_id, emoji: r.emoji });
    return out;
}
// ---------- scam-message shield (13.042) ----------
// Words live in UmiMatchScamWords (starting list: scripts/umimatch-scam-words.cjs); the UmiMatch admin edits them with the
// scamMessagesButton. Kept in memory and re-read after every change.
let scamWords = null;
async function loadScamWords() {
    if (!scamWords)
        scamWords = (await db.selectFrom('UmiMatchScamWords').select('word').execute()).map(r => r.word);
    return scamWords;
}
// ---------- profile ----------
router.get('/api/umimatch/profile', requireAuth, async (req, res) => {
    try {
        // 13.040: no longer creates an empty profile row just for looking (the Settings window asks this for every member).
        res.json({ profile: await ownProfile(await loadProfile(req.user.userId)) });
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
        if (body.notify_opt_in !== undefined) {
            updates.notify_opt_in = body.notify_opt_in === true || asString(body.notify_opt_in) === '1' ? 1 : 0;
            updates.notify_asked_at = new Date().toISOString();
        }
        // 13.042 extras
        if (body.prompts !== undefined)
            updates.prompts = JSON.stringify(cleanPrompts(body.prompts));
        if (body.interest_tags !== undefined)
            updates.interest_tags = JSON.stringify(cleanTags(body.interest_tags));
        if (body.intention !== undefined)
            updates.intention = pickOne(asString(body.intention), INTENTIONS) || null;
        if (body.intention_filter !== undefined)
            updates.intention_filter = JSON.stringify(cleanIntentionFilter(body.intention_filter));
        if (body.region !== undefined)
            updates.region = asString(body.region).trim().slice(0, 120) || null;
        for (const flag of ['hide_town', 'hide_marker', 'onscreen_keys', 'undiscoverable']) { // 13.050: + undiscoverable
            if (body[flag] !== undefined)
                updates[flag] = body[flag] === true || asString(body[flag]) === '1' ? 1 : 0;
        }
        if (body.search_mode !== undefined) {
            const mode = pickOne(asString(body.search_mode), ['radius', 'shape']) || 'radius';
            const shape = body.search_shape !== undefined ? cleanShape(body.search_shape) : cleanShape(current.search_shape);
            if (mode === 'shape' && !shape)
                return fail(res, 400, 'Please draw your area on the map first.');
            updates.search_mode = mode;
            if (body.search_shape !== undefined)
                updates.search_shape = shape ? JSON.stringify(shape) : null;
        }
        if (body.lat !== undefined || body.lng !== undefined) {
            const area = snapToArea(asString(body.lat), asString(body.lng));
            if (!area)
                return fail(res, 400, 'That map spot could not be read. Please click the map again.');
            updates.area_lat = area.lat;
            updates.area_lng = area.lng;
        }
        // Photos: slots stay filled from 1 upwards (Salem's spec in README section 29, was umimatch-ui-upgrade.md), so removing one moves the later ones down.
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
        // 13.042 photo backs: the text behind each photo moves with its photo; a removed photo's back goes; the flip counts follow
        // too (a replaced photo starts counting again).
        const oldBacks = cleanBacks(body.photo_backs !== undefined ? body.photo_backs : current.photo_backs);
        const replaced = new Set(PHOTO_SLOTS.filter(slot => files[slot]));
        const photosChanged = replaced.size > 0 || !!remove;
        updates.photo_backs = JSON.stringify(PHOTO_SLOTS.map((_, i) => (kept[i] ? oldBacks[PHOTO_SLOTS.indexOf(kept[i].slot)] : '')));
        const profile = await db.transaction().execute(async (trx) => {
            if (photosChanged) {
                const gone = PHOTO_SLOTS.filter(slot => replaced.has(slot) || !kept.some(k => k.slot === slot));
                if (gone.length)
                    await trx.deleteFrom('UmiMatchPhotoFlips').where('owner_id', '=', userId).where('photo_slot', 'in', gone).execute();
                for (const [i, k] of kept.entries()) {
                    if (k.slot !== PHOTO_SLOTS[i])
                        await trx.updateTable('UmiMatchPhotoFlips').set({ photo_slot: `moving-${PHOTO_SLOTS[i]}` }).where('owner_id', '=', userId).where('photo_slot', '=', k.slot).execute();
                }
                await trx.updateTable('UmiMatchPhotoFlips').set({ photo_slot: sql `substr(photo_slot, 8)` }).where('owner_id', '=', userId).where('photo_slot', 'like', 'moving-%').execute();
            }
            return trx.updateTable('UmiMatchProfiles').set(updates).where('user_id', '=', userId).returningAll().executeTakeFirstOrThrow();
        });
        await Promise.all(toDelete.map(deletePhoto));
        res.json({ profile: await ownProfile(profile) });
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
        const values = { is_enrolled: 1, deleted_at: null, adult_confirmed_at: now, terms_accepted_at: now, last_ip: clientAddress(req) };
        const existing = await loadProfile(userId);
        const profile = existing
            ? await db.updateTable('UmiMatchProfiles').set(values).where('user_id', '=', userId).returningAll().executeTakeFirstOrThrow()
            : await db.insertInto('UmiMatchProfiles').values({ user_id: userId, ...values }).returningAll().executeTakeFirstOrThrow();
        res.json({ profile: await ownProfile(profile) });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to enroll:', error);
        fail(res, 500, 'Failed to sign up');
    }
});
/** Leaving UmiMatch (the member's own "remove", or an admin's Remove user / PermaBan): a copy is kept, everything else goes. */
async function leaveUmiMatch(userId) {
    const [profile, swipes, messages] = await Promise.all([
        loadProfile(userId),
        db.selectFrom('UmiMatchSwipes').selectAll().where(eb => eb.or([eb('user_id', '=', userId), eb('target_user_id', '=', userId)])).execute(),
        db.selectFrom('UmiMatchMessages').selectAll().where(eb => eb.or([eb('sender_id', '=', userId), eb('receiver_id', '=', userId)])).execute(),
    ]);
    await db.insertInto('DeletedUmiMatchAccounts').values({ user_id: userId, profile_json: JSON.stringify(profile ? { ...profile, last_ip: null } : null), swipes_json: JSON.stringify(swipes), messages_json: JSON.stringify(messages) }).execute();
    await db.deleteFrom('UmiMatchSwipes').where(eb => eb.or([eb('user_id', '=', userId), eb('target_user_id', '=', userId)])).execute();
    const partnerIds = new Set(swipes.map(s => (s.user_id === userId ? s.target_user_id : s.user_id)));
    for (const other of partnerIds)
        await endPairExtras(userId, other); // chats, reactions, games (13.042)
    await db.deleteFrom('UmiMatchMessages').where(eb => eb.or([eb('sender_id', '=', userId), eb('receiver_id', '=', userId)])).execute();
    await deleteVoice(profile?.voice_file);
    // 13.043: their voice notes (sent and received) go too, except ones under an open report.
    const notes = await db.selectFrom('UmiMatchVoiceNotes').select(['id', 'file']).where(eb => eb.or([eb('sender_id', '=', userId), eb('receiver_id', '=', userId)])).where('status', '!=', 'reported').execute();
    for (const n of notes)
        await deleteVoice(n.file);
    if (notes.length)
        await db.deleteFrom('UmiMatchVoiceNotes').where('id', 'in', notes.map(n => n.id)).execute();
    await db.updateTable('UmiMatchProfiles').set({ is_enrolled: 0, deleted_at: new Date().toISOString(), last_ip: null, last_swipe_id: null, notify_opt_in: 0, voice_file: null, voice_at: null }).where('user_id', '=', userId).execute();
    // Blocks and reports are kept on purpose, so leaving and re-joining doesn't undo a block.
    const partners = new Set(swipes.map(s => (s.user_id === userId ? s.target_user_id : s.user_id)));
    partners.forEach(id => push(id, 'umimatchGone', { userId }));
}
router.post('/api/umimatch/remove', requireAuth, async (req, res) => {
    try {
        await leaveUmiMatch(req.user.userId);
        res.json({ success: true });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to remove account:', error);
        fail(res, 500, 'Failed to remove UmiMatch account');
    }
});
router.post('/api/umimatch/voice', requireAuth, async (req, res) => {
    const userId = req.user.userId;
    try {
        const me = await loadProfile(userId);
        if (!isActive(me))
            return fail(res, 403, 'Please sign up for UmiMatch first.');
        const name = await saveVoiceFile(userId, uploadedFile(req, 'voice'));
        await db.updateTable('UmiMatchProfiles').set({ voice_file: name, voice_at: new Date().toISOString() }).where('user_id', '=', userId).execute();
        await deleteVoice(me.voice_file);
        res.json({ profile: await ownProfile(await loadProfile(userId)) });
    }
    catch (error) {
        if (error instanceof UserError)
            return fail(res, 400, error.message);
        console.error('[UMIMATCH] Voice upload failed:', error);
        fail(res, 500, 'Saving your voice failed on our side. Please try again.');
    }
});
router.delete('/api/umimatch/voice', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const me = await loadProfile(userId);
        await deleteVoice(me?.voice_file);
        await db.updateTable('UmiMatchProfiles').set({ voice_file: null, voice_at: null }).where('user_id', '=', userId).execute();
        res.json({ profile: await ownProfile(await loadProfile(userId)) });
    }
    catch (error) {
        console.error('[UMIMATCH] Voice delete failed:', error);
        fail(res, 500, 'Removing your voice failed. Please try again.');
    }
});
const VOICE_TYPES = { '.webm': 'audio/webm', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
router.get('/api/umimatch/voice/:userId', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const targetId = asId(req.params.userId);
        const [me, them] = await Promise.all([loadProfile(userId), targetId ? loadProfile(targetId) : undefined]);
        if (!targetId || (!isActive(me) && userId !== TOP_ADMIN_ID))
            return fail(res, 403, 'Please sign up for UmiMatch first.');
        if (!isActive(them) || !them.voice_file || !VOICE_NAME.test(them.voice_file) || (await blockedIds(userId)).has(targetId))
            return fail(res, 404, 'No voice hello here.');
        res.setHeader('Cache-Control', 'private, no-store');
        res.type(VOICE_TYPES[path.extname(them.voice_file)] || 'application/octet-stream');
        res.sendFile(path.join(voiceDirectory(), them.voice_file), error => { if (error && !res.headersSent)
            fail(res, 404, 'No voice hello here.'); });
    }
    catch (error) {
        console.error('[UMIMATCH] Voice play failed:', error);
        fail(res, 500, 'Playing failed. Please try again.');
    }
});
// ---------- map ----------
// Quest 32: no coordinates of single members any more. One marker per city with how many members are there. No names, ever.
// 13.042: members with "Hide my marker" or "Hide my town" are not counted; `pulse` = someone from your own town is
// Supah-Interested in you (last 7 days, and you haven't swiped them yet), so your town pulses on the map.
router.get('/api/umimatch/all-markers', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const rows = await db.selectFrom('UmiMatchProfiles').select(['city', 'area_lat', 'area_lng'])
            .where('is_enrolled', '=', 1).where('deleted_at', 'is', null).where('adult_confirmed_at', 'is not', null)
            .where('hide_marker', '=', 0).where('hide_town', '=', 0).where('undiscoverable', '=', 0) // 13.050
            .where('area_lat', 'is not', null).where('area_lng', 'is not', null).execute();
        const me = await loadProfile(userId);
        let pulse = false;
        if (isActive(me) && me.city) {
            const fromMyTown = await db.selectFrom('UmiMatchSwipes as s').innerJoin('UmiMatchProfiles as p', 'p.user_id', 's.user_id')
                .select('s.user_id').where('s.target_user_id', '=', userId).where('s.action', '=', 'super')
                .where('s.created_at', '>', sql `datetime('now', '-7 days')`).where('p.is_enrolled', '=', 1)
                .where(sql `lower(trim(p.city)) = lower(trim(${me.city}))`)
                .where('s.user_id', 'not in', db.selectFrom('UmiMatchSwipes').select('target_user_id').where('user_id', '=', userId))
                .executeTakeFirst();
            pulse = !!fromMyTown;
        }
        // 13.043 fog: a town is clear once you've swiped through everyone there who can show up in your Discover; a new member
        // there (or a skip that comes back after 30 days) makes it misty again.
        const townPeople = new Map();
        let swipedIds = new Set();
        if (isActive(me)) {
            const pool = await discoverPool(userId, me);
            swipedIds = pool.swipedIds;
            for (const row of pool.fits) {
                if (Number(row.hide_marker) === 1 || Number(row.hide_town) === 1 || row.area_lat === null || row.area_lng === null)
                    continue;
                const key = (row.city || 'Unnamed area').trim().toLowerCase();
                townPeople.set(key, [...(townPeople.get(key) || []), row.user_id]);
            }
        }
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
        const markers = [...groups.values()].map(g => ({
            city: g.city, count: g.count, lat: Number((g.lat / g.count).toFixed(2)), lng: Number((g.lng / g.count).toFixed(2)),
            fog: isActive(me) ? !townCleared(townPeople.get(g.city.toLowerCase()) || [], swipedIds) : false,
        }));
        res.json({ markers, pulse, myCity: isActive(me) ? me.city || '' : '' });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to load markers:', error);
        fail(res, 500, 'Failed to load markers');
    }
});
// ---------- discover + swipes ----------
/** Everyone who could show up in this member's Discover (both people's settings fit), and who they've already swiped.
 *  Only skips come back (after 30 days); likes, Supah-Interested and game invites stay swiped (13.042 fix). */
async function discoverPool(userId, me) {
    const blocked = await blockedIds(userId);
    const swiped = await db.selectFrom('UmiMatchSwipes').select('target_user_id').where('user_id', '=', userId)
        .where(eb => eb.or([eb('action', '!=', 'skip'), eb('created_at', '>', sql `datetime('now', ${`-${SKIP_COMES_BACK_DAYS} days`})`)]))
        .execute();
    const rows = await db.selectFrom('UmiMatchProfiles as p').innerJoin('users as u', 'u.id', 'p.user_id')
        .selectAll('p').select(['u.username', 'u.profile_image_url'])
        .where('p.is_enrolled', '=', 1).where('p.deleted_at', 'is', null).where('p.adult_confirmed_at', 'is not', null)
        .where('p.undiscoverable', '=', 0) // 13.050: members taking a break never show up
        .execute();
    const fits = rows.filter(row => row.user_id !== userId && !blocked.has(row.user_id) && mutualInterest(me, row) && withinSearchAreas(me, row) && intentionFits(me, row));
    return { fits, swipedIds: new Set(swiped.map(s => s.target_user_id)) };
}
/** Voice notes still waiting to be heard (13.043), as sender ids, for one receiver. */
async function waitingVoiceFrom(receiverId) {
    const rows = await db.selectFrom('UmiMatchVoiceNotes').select('sender_id').where('receiver_id', '=', receiverId).where('status', '=', 'new')
        .where('created_at', '>', sql `datetime('now', ${`-${VOICE_NOTE_KEEP_DAYS} days`})`).execute();
    return new Set(rows.map(r => r.sender_id));
}
async function candidateCards(userId, me, exclude) {
    const { fits, swipedIds } = await discoverPool(userId, me);
    const incoming = new Map((await db.selectFrom('UmiMatchSwipes').select(['user_id', 'action', 'note', 'prompt_index', 'photo_index']).where('target_user_id', '=', userId)
        .where('action', 'in', ['super', 'game', 'like']).execute()).map(s => [s.user_id, s]));
    const voiceFrom = await waitingVoiceFrom(userId);
    const myPrompts = cleanPrompts(me.prompts);
    const myPhotos = orderedPhotos(me);
    const cards = fits
        .filter(row => !swipedIds.has(row.user_id) && !exclude.has(row.user_id))
        .map(row => {
        const theirs = incoming.get(row.user_id);
        const liked = theirs?.note && theirs.prompt_index !== null && myPrompts[theirs.prompt_index]
            ? { question: myPrompts[theirs.prompt_index].q, answer: myPrompts[theirs.prompt_index].a, note: theirs.note } : null;
        // 13.043: they liked one of YOUR photos (note optional).
        const likedPhoto = theirs?.action === 'like' && theirs.photo_index !== null && theirs.photo_index !== undefined && myPhotos[theirs.photo_index]
            ? { photo: myPhotos[theirs.photo_index], index: theirs.photo_index, note: theirs.note || '' } : null;
        return {
            ...publicCard({ id: row.user_id, username: row.username, profile_image_url: row.profile_image_url }, row, me),
            supah: theirs?.action === 'super', gameInvite: theirs?.action === 'game', likedAnswer: liked, likedPhoto,
            voiceNote: voiceFrom.has(row.user_id),
        };
    });
    // First: people Supah-Interested in you, then likes on one of your answers or photos and voice notes, then game invites.
    const ordered = discoverOrder(cards);
    const rank = (c) => (c.supah ? 0 : c.likedAnswer || c.likedPhoto || c.voiceNote ? 1 : c.gameInvite ? 2 : 3);
    return ordered.map((card, i) => ({ card, i })).sort((a, b) => rank(a.card) - rank(b.card) || a.i - b.i).map(x => x.card);
}
/** How many Supah-Interested the member has left in the last 24 hours (Salem: 3 a day). */
async function supahLeft(userId) {
    // Counted from a log of uses (not the swipes), so turning a Supah-Interested into a like doesn't give it back.
    const used = await db.selectFrom('UmiMatchSupahUses').select(sql `count(*)`.as('n')).where('user_id', '=', userId)
        .where('created_at', '>', sql `datetime('now', '-1 day')`).executeTakeFirst();
    return Math.max(0, SUPAH_PER_DAY - Number(used?.n || 0));
}
/** How many voice notes the member can still send in the last 24 hours (Salem 13.043: one a day). */
async function voiceNotesLeft(userId) {
    const used = await db.selectFrom('UmiMatchVoiceNotes').select(sql `count(*)`.as('n')).where('sender_id', '=', userId)
        .where('created_at', '>', sql `datetime('now', '-1 day')`).executeTakeFirst();
    return Math.max(0, VOICE_NOTES_PER_DAY - Number(used?.n || 0));
}
router.get('/api/umimatch/discover', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const me = await loadProfile(userId);
        if (!isActive(me))
            return fail(res, 403, 'Please sign up for UmiMatch first.');
        // 13.050: no new people while Undiscoverable is on.
        if (isUndiscoverable(me))
            return res.json({ users: [], more: false, undiscoverable: true, message: UNDISCOVERABLE_SELF_TEXT, supahLeft: await supahLeft(userId), voiceNotesLeft: await voiceNotesLeft(userId) });
        // The cards still on the member's screen are sent back so the next batch doesn't repeat them.
        const exclude = new Set(asString(req.query.exclude).split(',').map(Number).filter(n => Number.isInteger(n) && n > 0).slice(0, 100));
        const cards = await candidateCards(userId, me, exclude);
        res.json({ users: cards.slice(0, DISCOVER_PAGE_SIZE), more: cards.length > DISCOVER_PAGE_SIZE, supahLeft: await supahLeft(userId), voiceNotesLeft: await voiceNotesLeft(userId) });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to discover users:', error);
        fail(res, 500, 'Failed to discover users');
    }
});
async function swipe(req, res, action, extra = {}) {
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
        // 13.050: Undiscoverable. A skip changes nothing for anyone, so it is always allowed; a swipe between two people who are
        // already matched changes nothing either.
        if (action !== 'skip' && !(await isMatch(userId, targetUserId))) {
            if (isUndiscoverable(me))
                return fail(res, 403, UNDISCOVERABLE_SELF_TEXT);
            if (isUndiscoverable(them))
                return fail(res, 404, UNDISCOVERABLE_THEM_TEXT);
        }
        if (action === 'super' && (await supahLeft(userId)) < 1)
            return fail(res, 429, `You've used your ${SUPAH_PER_DAY} Supah-Interested for today. They come back 24 hours after you used them.`);
        // 13.042: a like may be on one of their prompt answers, with a note (up to 500 characters).
        let note = null;
        let promptIndex = null;
        if (action === 'like' && req.body?.promptIndex !== undefined && req.body?.promptIndex !== null) {
            promptIndex = Number(req.body.promptIndex);
            if (!Number.isInteger(promptIndex) || !cleanPrompts(them.prompts)[promptIndex])
                return fail(res, 400, 'That answer is no longer on their profile.');
            note = asString(req.body?.note).trim().slice(0, LIKE_NOTE_MAX) || null;
        }
        // 13.043: or a like on one of their photos (index in the order their photos are shown), note optional.
        let photoIndex = null;
        if (action === 'like' && promptIndex === null && req.body?.photoIndex !== undefined && req.body?.photoIndex !== null) {
            photoIndex = Number(req.body.photoIndex);
            if (!Number.isInteger(photoIndex) || !orderedPhotos(them)[photoIndex])
                return fail(res, 400, 'That photo is no longer on their profile.');
            note = asString(req.body?.note).trim().slice(0, LIKE_PHOTO_NOTE_MAX) || null;
        }
        const saved = await db.insertInto('UmiMatchSwipes').values({ user_id: userId, target_user_id: targetUserId, action, note, prompt_index: promptIndex, photo_index: photoIndex })
            .onConflict(oc => oc.columns(['user_id', 'target_user_id']).doUpdateSet({ action, note, prompt_index: promptIndex, photo_index: photoIndex, created_at: sql `CURRENT_TIMESTAMP` }))
            .returning('id').executeTakeFirstOrThrow();
        // Undo brings back only this (the previous) person.
        await db.updateTable('UmiMatchProfiles').set({ last_swipe_id: saved.id }).where('user_id', '=', userId).execute();
        if (action === 'super')
            await db.insertInto('UmiMatchSupahUses').values({ user_id: userId, target_user_id: targetUserId }).execute();
        if (action === 'skip')
            return res.json({ success: true, isMatch: false, ...extra });
        const matched = await isMatch(userId, targetUserId);
        let gameMatch = false;
        if (matched) {
            const theirSwipe = await db.selectFrom('UmiMatchSwipes').select(['action', 'note', 'prompt_index', 'photo_index']).where('user_id', '=', targetUserId).where('target_user_id', '=', userId).executeTakeFirst();
            // Salem (13.042): both swiped down = a game match: they play first, and the chat opens after 90 seconds of playing.
            gameMatch = action === 'game' && theirSwipe?.action === 'game';
            if (gameMatch) {
                const k = pairKey(userId, targetUserId);
                await db.insertInto('UmiMatchPairs').values({ ...k, game_match: 1 }).onConflict(oc => oc.columns(['user_low', 'user_high']).doUpdateSet({ game_match: 1, chat_unlocked_at: null, play_seconds: 0 })).execute();
                await startGame(userId, targetUserId, Math.random() < 0.5 ? userId : targetUserId);
            }
            else {
                // A note sent with a like on an answer (or, 13.043, on a photo) becomes the first message of the chat.
                const notes = [{ from: targetUserId, to: userId, swipe: theirSwipe, prompts: cleanPrompts(me.prompts) }, { from: userId, to: targetUserId, swipe: { note, prompt_index: promptIndex, photo_index: photoIndex }, prompts: cleanPrompts(them.prompts) }];
                for (const n of notes) {
                    const q = n.swipe?.note && n.swipe.prompt_index !== null && n.swipe.prompt_index !== undefined ? n.prompts[n.swipe.prompt_index]?.q : null;
                    if (q)
                        await db.insertInto('UmiMatchMessages').values({ sender_id: n.from, receiver_id: n.to, content: `\u{1F4AC} Re: "${q}"\n${n.swipe.note}`.slice(0, 2000) }).execute();
                    else if (n.swipe?.note && n.swipe.photo_index !== null && n.swipe.photo_index !== undefined) {
                        await db.insertInto('UmiMatchMessages').values({ sender_id: n.from, receiver_id: n.to, content: `\u{1F4F7} Re: your photo #${n.swipe.photo_index + 1}\n${n.swipe.note}`.slice(0, 2000) }).execute();
                    }
                }
            }
            const meUser = await db.selectFrom('users').select(['id', 'username', 'profile_image_url']).where('id', '=', userId).executeTakeFirstOrThrow();
            push(targetUserId, 'umimatchMatch', { user: publicCard(meUser, me, them), gameMatch });
            void notify(targetUserId, 'match');
            if (gameMatch)
                await pushGame(userId, targetUserId);
        }
        else {
            void notify(targetUserId, action === 'super' ? 'super' : action === 'game' ? 'game' : 'like');
        }
        res.json({ success: true, isMatch: matched, gameMatch, supahLeft: await supahLeft(userId), ...extra });
    }
    catch (error) {
        console.error(`[UMIMATCH] Failed to ${action} user:`, error);
        fail(res, 500, `Failed to ${action} user`);
    }
}
router.post('/api/umimatch/skip', requireAuth, (req, res) => swipe(req, res, 'skip'));
router.post('/api/umimatch/like', requireAuth, (req, res) => swipe(req, res, 'like'));
router.post('/api/umimatch/super', requireAuth, (req, res) => swipe(req, res, 'super'));
router.post('/api/umimatch/game-invite', requireAuth, (req, res) => swipe(req, res, 'game'));
// ---------- voice notes (13.043, Salem) ----------
// One a day, sent to the person on your Discover card; sending it IS your like (right swipe). They see "sent you a voice note"
// but can only hear it after they like you back (a match). After listening: Keep / Delete / Report. Every voice note is
// deleted 7 days after it was sent (kept ones too); a reported one stays until the admin closes the report.
router.post('/api/umimatch/voice-note', requireAuth, async (req, res) => {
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
        if (isUndiscoverable(me))
            return fail(res, 403, UNDISCOVERABLE_SELF_TEXT); // 13.050
        if (isUndiscoverable(them))
            return fail(res, 404, UNDISCOVERABLE_THEM_TEXT);
        if ((await voiceNotesLeft(userId)) < 1)
            return fail(res, 429, 'You can send one voice note a day. It comes back 24 hours after you sent your last one.');
        const name = await saveVoiceFile(userId, uploadedFile(req, 'voice'));
        await db.insertInto('UmiMatchVoiceNotes').values({ sender_id: userId, receiver_id: targetUserId, file: name }).execute();
        req.body = { targetUserId }; // the like itself (no answer/photo note)
        return swipe(req, res, 'like', { voiceNote: true, voiceNotesLeft: await voiceNotesLeft(userId) });
    }
    catch (error) {
        if (error instanceof UserError)
            return fail(res, 400, error.message);
        console.error('[UMIMATCH] Voice note failed:', error);
        fail(res, 500, 'Sending your voice note failed on our side. Please try again.');
    }
});
const VOICE_NOTE_ALIVE = sql `datetime('now', ${`-${VOICE_NOTE_KEEP_DAYS} days`})`;
const voiceNoteOut = (n) => ({
    id: n.id, status: n.status, heard: !!n.heard_at, created_at: n.created_at,
    expires_at: n.created_at ? new Date(Date.parse(`${n.created_at.replace(' ', 'T')}Z`) + VOICE_NOTE_KEEP_DAYS * 86400000).toISOString() : null,
});
/** The voice notes a match sent you that you can still hear. */
router.get('/api/umimatch/voice-notes/:userId', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const otherId = asId(req.params.userId);
        if (!otherId || !(await isMatch(userId, otherId)))
            return fail(res, 403, 'Voice notes open once you match.');
        const notes = await db.selectFrom('UmiMatchVoiceNotes').select(['id', 'status', 'heard_at', 'created_at']).where('sender_id', '=', otherId)
            .where('receiver_id', '=', userId).where('status', 'in', ['new', 'kept']).where('created_at', '>', VOICE_NOTE_ALIVE).orderBy('id', 'asc').execute();
        res.json({ notes: notes.map(voiceNoteOut) });
    }
    catch (error) {
        console.error('[UMIMATCH] Voice notes load failed:', error);
        fail(res, 500, 'Loading voice notes failed.');
    }
});
router.get('/api/umimatch/voice-note/:id/audio', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const id = asId(req.params.id);
        const note = id ? await db.selectFrom('UmiMatchVoiceNotes').selectAll().where('id', '=', id).executeTakeFirst() : undefined;
        const alive = !!note?.created_at && Date.parse(`${note.created_at.replace(' ', 'T')}Z`) > Date.now() - VOICE_NOTE_KEEP_DAYS * 86400000;
        const asReceiver = !!note && alive && note.receiver_id === userId && ['new', 'kept'].includes(note.status) && await isMatch(userId, note.sender_id);
        const asAdmin = !!note && userId === TOP_ADMIN_ID && note.status === 'reported'; // to judge a reported voice note
        if (!note || !note.file || !VOICE_NAME.test(note.file) || (!asReceiver && !asAdmin))
            return fail(res, 404, 'This voice note is not available.');
        if (asReceiver && !note.heard_at)
            await db.updateTable('UmiMatchVoiceNotes').set({ heard_at: new Date().toISOString() }).where('id', '=', note.id).execute();
        res.setHeader('Cache-Control', 'private, no-store');
        res.type(VOICE_TYPES[path.extname(note.file)] || 'application/octet-stream');
        res.sendFile(path.join(voiceDirectory(), note.file), error => { if (error && !res.headersSent)
            fail(res, 404, 'This voice note is not available.'); });
    }
    catch (error) {
        console.error('[UMIMATCH] Voice note play failed:', error);
        fail(res, 500, 'Playing failed. Please try again.');
    }
});
router.post('/api/umimatch/voice-note/:id', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const id = asId(req.params.id);
        const action = pickOne(asString(req.body?.action), ['keep', 'delete', 'report']);
        const note = id ? await db.selectFrom('UmiMatchVoiceNotes').selectAll().where('id', '=', id).executeTakeFirst() : undefined;
        if (!note || note.receiver_id !== userId || !['new', 'kept'].includes(note.status))
            return fail(res, 404, 'This voice note is gone.');
        if (!action)
            return fail(res, 400, 'Choose Keep, Delete or Report.');
        if (action === 'keep') {
            await db.updateTable('UmiMatchVoiceNotes').set({ status: 'kept' }).where('id', '=', note.id).execute();
            return res.json({ success: true, status: 'kept' });
        }
        if (action === 'delete') {
            await deleteVoice(note.file);
            await db.updateTable('UmiMatchVoiceNotes').set({ status: 'deleted', file: null }).where('id', '=', note.id).execute();
            return res.json({ success: true, status: 'deleted' });
        }
        // Report: like the Report button (a report for the admin, and they're blocked), and the admin can hear the voice note.
        await fileReport(userId, note.sender_id, 'voice', `Voice note #${note.id}`, async (reportId) => {
            await db.updateTable('UmiMatchVoiceNotes').set({ status: 'reported', report_id: reportId }).where('id', '=', note.id).execute();
        });
        res.json({ success: true, status: 'reported', ended: true });
    }
    catch (error) {
        console.error('[UMIMATCH] Voice note action failed:', error);
        fail(res, 500, 'That failed. Please try again.');
    }
});
// Undo brings back the previous person only (one step; Salem 13.041), and only while the two haven't messaged each other.
router.post('/api/umimatch/undo', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const me = await loadProfile(userId);
        if (!isActive(me))
            return fail(res, 403, 'Please sign up for UmiMatch first.');
        if (isUndiscoverable(me))
            return fail(res, 403, UNDISCOVERABLE_SELF_TEXT); // 13.050: Undo brings back a card to swipe
        const last = me.last_swipe_id
            ? await db.selectFrom('UmiMatchSwipes').selectAll().where('id', '=', me.last_swipe_id).where('user_id', '=', userId).executeTakeFirst()
            : undefined;
        if (!last)
            return fail(res, 404, 'There is no previous person to bring back.');
        const talked = await db.selectFrom('UmiMatchMessages').select('id').where(betweenUs(userId, last.target_user_id)).executeTakeFirst();
        if (talked)
            return fail(res, 409, 'You have already messaged each other, so this swipe can no longer be undone.');
        const wasMatch = isLikeAction(last.action) && await isMatch(userId, last.target_user_id);
        await db.deleteFrom('UmiMatchSwipes').where('id', '=', last.id).execute();
        // Undoing a Supah-Interested gives it back (the newest use for that person).
        if (last.action === 'super') {
            const use = await db.selectFrom('UmiMatchSupahUses').select('id').where('user_id', '=', userId).where('target_user_id', '=', last.target_user_id).orderBy('id', 'desc').executeTakeFirst();
            if (use)
                await db.deleteFrom('UmiMatchSupahUses').where('id', '=', use.id).execute();
        }
        await db.updateTable('UmiMatchProfiles').set({ last_swipe_id: null }).where('user_id', '=', userId).execute();
        if (wasMatch) {
            await endPairExtras(userId, last.target_user_id);
            push(last.target_user_id, 'umimatchGone', { userId });
        }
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
        const likes = await db.selectFrom('UmiMatchSwipes').select('target_user_id').where('user_id', '=', userId).where('action', 'in', ['like', 'super', 'game']).execute();
        const incoming = await db.selectFrom('UmiMatchSwipes').select('user_id').where('target_user_id', '=', userId).where('action', 'in', ['like', 'super', 'game']).execute();
        const incomingIds = new Set(incoming.map(item => item.user_id));
        const matchIds = likes.map(item => item.target_user_id).filter(id => incomingIds.has(id) && !blocked.has(id));
        if (!matchIds.length)
            return res.json({ matches: [], unread: 0 });
        // ~~Every message ever sent between this member and all their matches was loaded here, to show the last one and count unread.~~
        // Out of date (13.047 heavy test, Salem: "if there's lag spikes being caused, address them"): the list grew with every message
        // and the page asked for it again on every incoming message. Now the database hands back only the newest message per match
        // and the unread counts (both use the idx_umimatch_messages_pair / _unread indexes).
        const [users, profiles, lastRows, unreadRows, pairs] = await Promise.all([
            db.selectFrom('users').select(['id', 'username', 'profile_image_url']).where('id', 'in', matchIds).execute(),
            db.selectFrom('UmiMatchProfiles').selectAll().where('user_id', 'in', matchIds).execute(),
            db.selectFrom('UmiMatchMessages').select(['id', 'sender_id', 'receiver_id', 'content', 'created_at'])
                .where('id', 'in', eb => eb.selectFrom('UmiMatchMessages').select(eb2 => eb2.fn.max('id').as('id'))
                .where(w => w.or([w.and([w('sender_id', '=', userId), w('receiver_id', 'in', matchIds)]), w.and([w('receiver_id', '=', userId), w('sender_id', 'in', matchIds)])]))
                .groupBy(sql `CASE WHEN sender_id = ${userId} THEN receiver_id ELSE sender_id END`))
                .execute(),
            db.selectFrom('UmiMatchMessages').select(['sender_id', eb => eb.fn.countAll().as('n')])
                .where('receiver_id', '=', userId).where('read_at', 'is', null).where('sender_id', 'in', matchIds).groupBy('sender_id').execute(),
            db.selectFrom('UmiMatchPairs').selectAll().where(eb => eb.or([eb('user_low', '=', userId), eb('user_high', '=', userId)])).execute(),
        ]);
        const voiceFrom = await waitingVoiceFrom(userId);
        const matches = users.flatMap(user => {
            const profile = profiles.find(p => p.user_id === user.id);
            if (!isActive(profile))
                return [];
            const backs = cleanBacks(profile.photo_backs);
            const last = lastRows.find(m => m.sender_id === user.id || m.receiver_id === user.id);
            return [{
                    ...publicCard(user, profile, me),
                    lastMessage: last ? { content: last.content.slice(0, 120), mine: last.sender_id === userId, created_at: last.created_at } : null,
                    unread: Number(unreadRows.find(r => r.sender_id === user.id)?.n || 0),
                    lastActivity: last?.id || 0,
                    // 13.042: which photos have a prompt behind them (matches may flip them), and the game-match chat lock.
                    photoBacks: orderedSlots(profile).map(slot => !!backs[PHOTO_SLOTS.indexOf(slot)]),
                    pair: pairInfo(pairs.find(p => p.user_low === Math.min(userId, user.id) && p.user_high === Math.max(userId, user.id))),
                    voiceNote: voiceFrom.has(user.id), // 13.043: a voice note from them is waiting to be heard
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
        const reactions = await reactionsFor(latest.map(m => m.id));
        res.json({ messages: latest.reverse().map(m => ({ ...outgoing(m), reactions: reactions[m.id] || [] })), pair: pairInfo(await loadPair(userId, otherUserId)) });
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
        if (pairInfo(await loadPair(senderId, receiverId)).chatLocked)
            return fail(res, 403, `Your chat opens after ${CHAT_UNLOCK_SECONDS} seconds of playing together.`);
        const text = content.slice(0, 2000);
        // 13.042 scam shield: the receiver sees a warning under messages that use one of the warning words.
        const scam = scamMatches(text, await loadScamWords()).length > 0 ? 1 : 0;
        const message = await db.insertInto('UmiMatchMessages').values({ sender_id: senderId, receiver_id: receiverId, content: text, scam_warning: scam }).returningAll().executeTakeFirstOrThrow();
        push(receiverId, 'umimatchMessage', { message: outgoing(message) });
        push(senderId, 'umimatchMessage', { message: outgoing(message) }); // the sender's other open tabs
        void notify(receiverId, 'message');
        res.status(201).json({ message: outgoing(message) });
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
// ---------- reactions (13.042; the list: REACTION_KEYS + README section 17 "Adding reactions") ----------
// One reaction per member per message; sending the same one again takes it off.
router.post('/api/umimatch/reactions/:messageId', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const messageId = asId(req.params.messageId);
        const emoji = asString(req.body?.emoji);
        // Built-in reactions, or (13.043) one the admin uploaded and still offers. A hidden one can still be taken off.
        const custom = (await loadCustomReactions()).find(c => c.key === emoji);
        const offered = REACTION_KEYS.includes(emoji) || (!!custom && !custom.hidden);
        if (!messageId || !emoji || (!offered && !custom))
            return fail(res, 400, 'Unknown reaction.');
        const message = await db.selectFrom('UmiMatchMessages').select(['id', 'sender_id', 'receiver_id']).where('id', '=', messageId).executeTakeFirst();
        if (!message || (message.sender_id !== userId && message.receiver_id !== userId))
            return fail(res, 404, 'That message is gone.');
        const other = message.sender_id === userId ? message.receiver_id : message.sender_id;
        if (!(await isMatch(userId, other)))
            return fail(res, 403, 'You can only react in your matches.');
        const existing = await db.selectFrom('UmiMatchReactions').select('emoji').where('message_id', '=', messageId).where('user_id', '=', userId).executeTakeFirst();
        if (!offered && existing?.emoji !== emoji)
            return fail(res, 400, 'That reaction is no longer offered.');
        if (existing?.emoji === emoji)
            await db.deleteFrom('UmiMatchReactions').where('message_id', '=', messageId).where('user_id', '=', userId).execute();
        else
            await db.insertInto('UmiMatchReactions').values({ message_id: messageId, user_id: userId, emoji }).onConflict(oc => oc.columns(['message_id', 'user_id']).doUpdateSet({ emoji })).execute();
        const reactions = (await reactionsFor([messageId]))[messageId] || [];
        push(other, 'umimatchReaction', { messageId, reactions });
        push(userId, 'umimatchReaction', { messageId, reactions });
        res.json({ messageId, reactions });
    }
    catch (error) {
        console.error('[UMIMATCH] Reaction failed:', error);
        fail(res, 500, 'That reaction failed. Please try again.');
    }
});
// ---------- photo backs (13.042): only a match can flip a photo to read the prompt behind it ----------
router.post('/api/umimatch/flip', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const ownerId = asId(req.body?.userId);
        const index = Number(req.body?.index);
        if (!ownerId || !(await isMatch(userId, ownerId)))
            return fail(res, 403, 'Only matches can flip photos.');
        const owner = await loadProfile(ownerId);
        const slot = orderedSlots(owner)[index];
        const text = slot ? cleanBacks(owner?.photo_backs)[PHOTO_SLOTS.indexOf(slot)] : '';
        if (!text)
            return fail(res, 404, 'There is nothing written behind this photo.');
        await db.insertInto('UmiMatchPhotoFlips').values({ owner_id: ownerId, viewer_id: userId, photo_slot: slot })
            .onConflict(oc => oc.columns(['owner_id', 'viewer_id', 'photo_slot']).doNothing()).execute();
        res.json({ text });
    }
    catch (error) {
        console.error('[UMIMATCH] Flip failed:', error);
        fail(res, 500, 'Flipping failed. Please try again.');
    }
});
// ---------- games (13.042): tic-tac-toe in a match's chat; game matches play before they can chat ----------
router.get('/api/umimatch/games/:userId', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const otherId = asId(req.params.userId);
        if (!otherId || !(await isMatch(userId, otherId)))
            return fail(res, 403, 'You can only play with your matches.');
        res.json({ game: gameOut(await latestGame(userId, otherId)), pair: pairInfo(await loadPair(userId, otherId)) });
    }
    catch (error) {
        console.error('[UMIMATCH] Game load failed:', error);
        fail(res, 500, 'Loading the game failed.');
    }
});
router.post('/api/umimatch/games/:userId/start', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const otherId = asId(req.params.userId);
        if (!otherId || !(await isMatch(userId, otherId)))
            return fail(res, 403, 'You can only play with your matches.');
        const last = await latestGame(userId, otherId);
        if (gameOut(last)?.status === 'playing')
            return fail(res, 409, 'A game is already going.');
        // Tic-tac-toe: whoever was O last time goes first now; otherwise the person who asked. The game itself is random (13.043).
        const first = last && last.kind === 'tictactoe' ? JSON.parse(last.state).o : userId;
        await startGame(userId, otherId, first);
        await pushGame(userId, otherId);
        void notify(otherId, 'game');
        res.json({ game: gameOut(await latestGame(userId, otherId)), pair: pairInfo(await loadPair(userId, otherId)) });
    }
    catch (error) {
        console.error('[UMIMATCH] Game start failed:', error);
        fail(res, 500, 'Starting the game failed.');
    }
});
router.post('/api/umimatch/games/:userId/move', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const otherId = asId(req.params.userId);
        if (!otherId || !(await isMatch(userId, otherId)))
            return fail(res, 403, 'You can only play with your matches.');
        const latest = await latestGame(userId, otherId);
        if (!latest || gameOut(latest)?.status !== 'playing')
            return fail(res, 409, 'There is no game going. Start a new one.');
        const outcome = await withGameLock(latest.id, async () => {
            const game = (await db.selectFrom('UmiMatchGames').selectAll().where('id', '=', latest.id).executeTakeFirst());
            if (game.kind === 'art') {
                // 13.043 Make Art Together: one finished line at a time; only that line is sent to the other person (the page can be big).
                const next = artStroke(JSON.parse(game.state), userId, req.body?.stroke);
                if (typeof next === 'string')
                    return next;
                await db.updateTable('UmiMatchGames').set({ state: JSON.stringify(next), updated_at: new Date().toISOString() }).where('id', '=', game.id).execute();
                return { art: next.strokes[next.strokes.length - 1] };
            }
            const next = ticTacToeMove(JSON.parse(game.state), userId, game.turn_user_id, req.body?.cell);
            if (typeof next === 'string')
                return next;
            const result = ticTacToeResult(next.board);
            const winner = result === 'X' ? next.x : result === 'O' ? next.o : null;
            await db.updateTable('UmiMatchGames').set({
                state: JSON.stringify(next), turn_user_id: result ? null : otherId, status: result ? (result === 'draw' ? 'draw' : 'won') : 'playing',
                winner_id: winner, updated_at: new Date().toISOString(),
            }).where('id', '=', game.id).execute();
            return { art: null };
        });
        if (typeof outcome === 'string')
            return fail(res, 400, outcome);
        // Play time: the time since the last move, at most PLAY_GAP_CAP_SECONDS per move (rules file).
        const pair = await loadPair(userId, otherId);
        const seconds = playSecondsAfterMove(Number(pair?.play_seconds || 0), pair?.last_move_at);
        const unlock = Number(pair?.game_match) === 1 && !pair?.chat_unlocked_at && seconds >= CHAT_UNLOCK_SECONDS;
        const k = pairKey(userId, otherId);
        await db.updateTable('UmiMatchPairs').set({ play_seconds: seconds, last_move_at: new Date().toISOString(), ...(unlock ? { chat_unlocked_at: new Date().toISOString() } : {}) })
            .where('user_low', '=', k.user_low).where('user_high', '=', k.user_high).execute();
        const pairNow = pairInfo(await loadPair(userId, otherId));
        if (outcome.art) {
            push(otherId, 'umimatchArt', { with: userId, gameId: latest.id, stroke: outcome.art, pair: pairNow });
            if (unlock)
                push(userId, 'umimatchArt', { with: otherId, gameId: latest.id, stroke: null, pair: pairNow });
            return res.json({ stroke: outcome.art, pair: pairNow });
        }
        await pushGame(userId, otherId);
        res.json({ game: gameOut(await latestGame(userId, otherId)), pair: pairNow });
    }
    catch (error) {
        console.error('[UMIMATCH] Game move failed:', error);
        fail(res, 500, 'That move failed. Please try again.');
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
// `beforeEnd` runs after the report exists and before the pair is removed (13.043: marks a reported voice note so it is kept).
async function fileReport(userId, targetUserId, reason, details, beforeEnd) {
    const [profile, messages] = await Promise.all([
        loadProfile(targetUserId),
        db.selectFrom('UmiMatchMessages').selectAll().where(betweenUs(userId, targetUserId)).orderBy('id', 'asc').execute(),
    ]);
    const report = await db.insertInto('UmiMatchReports').values({
        reporter_id: userId, reported_user_id: targetUserId, reason, details,
        profile_json: JSON.stringify(profile || null), messages_json: JSON.stringify(messages),
    }).returning('id').executeTakeFirstOrThrow();
    await beforeEnd?.(report.id);
    await db.insertInto('UmiMatchBlocks').values({ user_id: userId, blocked_user_id: targetUserId }).onConflict(oc => oc.columns(['user_id', 'blocked_user_id']).doNothing()).execute();
    await removePair(userId, targetUserId);
    push(targetUserId, 'umimatchGone', { userId });
    return report.id;
}
router.post('/api/umimatch/report', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        const targetUserId = asId(req.body?.targetUserId);
        const reason = pickOne(asString(req.body?.reason), REPORT_REASONS.filter(r => r !== 'voice'));
        if (!targetUserId || targetUserId === userId)
            return fail(res, 400, 'Invalid user');
        if (!reason)
            return fail(res, 400, 'Please choose a reason.');
        await fileReport(userId, targetUserId, reason, asString(req.body?.details).slice(0, 1000));
        res.json({ success: true });
    }
    catch (error) {
        console.error('[UMIMATCH] Report failed:', error);
        fail(res, 500, 'Failed to report');
    }
});
// ---------- reports (user 1 only, 13.041) ----------
// Salem: only the account with user id 1 (the UmiMatch admin) sees reports and their buttons:
//   Archive     keep the report, out of the open list
//   Delete      "a nothing report": hidden from every list but NOT removed from the database
//   Remove user bans the reported account from UmiMatch (they leave UmiMatch; a copy is kept)
//   PermaBan    the same, plus their last UmiMatch internet address can never use UmiMatch again
// Every click is written to UmiMatchModerationLog. Closed reports (and left/removed members' copies) are packed (gzip) weekly.
const REPORT_ACTIONS = { archive: 'archived', delete: 'deleted', remove: 'removed', permaban: 'permabanned' };
/** Packed records are read back with this (they are gzip'd JSON of the columns that were emptied). */
const unpack = (packed) => {
    if (!packed)
        return {};
    try {
        return JSON.parse(zlib.gunzipSync(packed).toString('utf8'));
    }
    catch {
        return {};
    }
};
router.get('/api/umimatch/reports', requireAuth, async (req, res) => {
    try {
        if (req.user.userId !== TOP_ADMIN_ID)
            return fail(res, 403, 'Only the UmiMatch admin can see reports.');
        const status = pickOne(asString(req.query.status), ['open', 'archived', 'removed', 'permabanned']) || 'open';
        // 13.042: scam reports are listed inside the scamMessagesButton (?kind=scam), all others in the normal list.
        const scamOnly = asString(req.query.kind) === 'scam';
        const rows = await db.selectFrom('UmiMatchReports as r')
            .leftJoin('users as a', 'a.id', 'r.reporter_id').leftJoin('users as b', 'b.id', 'r.reported_user_id')
            .select(['r.id', 'r.reason', 'r.details', 'r.profile_json', 'r.messages_json', 'r.packed', 'r.created_at', 'r.action_at', 'r.status',
            'r.reporter_id', 'r.reported_user_id', 'a.username as reporter', 'b.username as reported'])
            .where('r.status', '=', status).where('r.reason', scamOnly ? '=' : '!=', 'scam').orderBy('r.id', 'desc').limit(100).execute();
        const reports = rows.map(({ packed, ...row }) => ({ ...row, ...unpack(packed) }));
        res.json({ reports });
    }
    catch (error) {
        console.error('[UMIMATCH] Failed to load reports:', error);
        fail(res, 500, 'Failed to load reports');
    }
});
router.post('/api/umimatch/reports/:id/action', requireAuth, async (req, res) => {
    try {
        const adminId = req.user.userId;
        if (adminId !== TOP_ADMIN_ID)
            return fail(res, 403, 'Only the UmiMatch admin can do this.');
        const id = asId(req.params.id);
        const action = pickOne(asString(req.body?.action), Object.keys(REPORT_ACTIONS));
        // 13.044: "Lift ban" undoes Remove user / PermaBan (the ban rows of this report go; the report moves to Archived).
        if (id && req.body?.action === 'liftban') {
            const lifted = await db.deleteFrom('UmiMatchBans').where('report_id', '=', id).executeTakeFirst();
            if (!Number(lifted.numDeletedRows))
                return fail(res, 404, 'There is no ban from this report.');
            const row = await db.selectFrom('UmiMatchReports').select('reported_user_id').where('id', '=', id).executeTakeFirst();
            if (row?.reported_user_id)
                await syncBanFlags(row.reported_user_id); // 13.047: the 0/1 switches follow the rows that are left
            await db.updateTable('UmiMatchReports').set({ status: 'archived', action_at: new Date().toISOString() }).where('id', '=', id).execute();
            await db.insertInto('UmiMatchModerationLog').values({ report_id: id, admin_id: adminId, action: 'liftban', target_user_id: row?.reported_user_id ?? null }).execute();
            return res.json({ success: true, status: 'archived' });
        }
        if (!id || !action)
            return fail(res, 400, 'Unknown report or button.');
        // Salem (13.042): PermaBan stays switched off until production shows it saves the real address (Quest 66).
        if (action === 'permaban' && !PERMABAN_ENABLED)
            return fail(res, 400, 'PermaBan is switched off for now (Quest 66). Use removeUser instead.');
        const report = await db.selectFrom('UmiMatchReports').select(['id', 'reported_user_id']).where('id', '=', id).executeTakeFirst();
        if (!report)
            return fail(res, 404, 'That report no longer exists.');
        const target = report.reported_user_id;
        let addressSkipped = false;
        if (action === 'remove' || action === 'permaban') {
            if (target === TOP_ADMIN_ID)
                return fail(res, 400, 'The admin account cannot be banned.');
            const profile = await loadProfile(target);
            let ip = action === 'permaban' ? profile?.last_ip || null : null;
            // 13.046 (Salem: "if i accidentally permabanned my own IP"): never save the admin's own current address (a shared home or
            // office connection); the account is still banned. The admin account itself can never be banned (above) and is never
            // checked against bans (the /api/umimatch guard), so Lift ban always stays reachable.
            if (ip && ip === clientAddress(req)) {
                ip = null;
                addressSkipped = true;
            }
            await db.insertInto('UmiMatchBans').values({ user_id: target, ip, kind: action === 'permaban' ? 'permaban' : 'removed', report_id: id, banned_by: adminId }).execute();
            await setBanFlags(target, action === 'permaban' ? 'permaban' : 'removed'); // 13.047: users.is_permabanned / is_banned_from_umimatch = 1
            if (isActive(profile))
                await leaveUmiMatch(target);
        }
        await db.updateTable('UmiMatchReports').set({ status: REPORT_ACTIONS[action], action_at: new Date().toISOString(), reviewed_at: new Date().toISOString() })
            .where('id', '=', id).execute();
        await db.insertInto('UmiMatchModerationLog').values({ report_id: id, admin_id: adminId, action, target_user_id: target }).execute();
        // 13.043: a reported voice note is only kept until its report is closed.
        const voice = await db.selectFrom('UmiMatchVoiceNotes').select(['id', 'file']).where('report_id', '=', id).execute();
        for (const v of voice)
            await deleteVoice(v.file);
        if (voice.length)
            await db.deleteFrom('UmiMatchVoiceNotes').where('id', 'in', voice.map(v => v.id)).execute();
        res.json({ success: true, status: REPORT_ACTIONS[action], ...(addressSkipped ? { note: 'Banned the account only: their last address is the same as yours right now, so it was not saved.' } : {}) });
    }
    catch (error) {
        console.error('[UMIMATCH] Report action failed:', error);
        fail(res, 500, 'That button failed on our side. Please try again.');
    }
});
// ---------- scam warning words (user 1 only, 13.042) ----------
router.get('/api/umimatch/scam-words', requireAuth, async (req, res) => {
    try {
        if (req.user.userId !== TOP_ADMIN_ID)
            return fail(res, 403, 'Only the UmiMatch admin can see this.');
        res.json({ words: (await db.selectFrom('UmiMatchScamWords').select(['id', 'word', 'created_at']).orderBy('word').execute()) });
    }
    catch (error) {
        console.error('[UMIMATCH] Scam words load failed:', error);
        fail(res, 500, 'Loading the words failed.');
    }
});
router.post('/api/umimatch/scam-words', requireAuth, async (req, res) => {
    try {
        if (req.user.userId !== TOP_ADMIN_ID)
            return fail(res, 403, 'Only the UmiMatch admin can do this.');
        const word = cleanScamWord(req.body?.word);
        if (word.length < 2)
            return fail(res, 400, 'Please type a word or phrase (letters and numbers).');
        await db.insertInto('UmiMatchScamWords').values({ word, added_by: req.user.userId }).onConflict(oc => oc.column('word').doNothing()).execute();
        await db.insertInto('UmiMatchModerationLog').values({ report_id: null, admin_id: req.user.userId, action: `scam-word-add:${word}`, target_user_id: null }).execute();
        scamWords = null;
        res.json({ success: true, word });
    }
    catch (error) {
        console.error('[UMIMATCH] Scam word add failed:', error);
        fail(res, 500, 'Adding the word failed.');
    }
});
router.delete('/api/umimatch/scam-words/:id', requireAuth, async (req, res) => {
    try {
        if (req.user.userId !== TOP_ADMIN_ID)
            return fail(res, 403, 'Only the UmiMatch admin can do this.');
        const id = asId(req.params.id);
        const row = id ? await db.selectFrom('UmiMatchScamWords').select('word').where('id', '=', id).executeTakeFirst() : undefined;
        if (!row)
            return fail(res, 404, 'That word is already gone.');
        await db.deleteFrom('UmiMatchScamWords').where('id', '=', id).execute();
        await db.insertInto('UmiMatchModerationLog').values({ report_id: null, admin_id: req.user.userId, action: `scam-word-remove:${row.word}`, target_user_id: null }).execute();
        scamWords = null;
        res.json({ success: true });
    }
    catch (error) {
        console.error('[UMIMATCH] Scam word remove failed:', error);
        fail(res, 500, 'Removing the word failed.');
    }
});
// ---------- reaction emojis the admin uploads (user 1 only, 13.043; README section 17.1) ----------
// Saved as a 96x96 WebP (animated GIFs stay animated) in uploads/umimatch-reactions/ with a new name each time. Key = "c<id>".
// They are never deleted (old reactions point at them): "Stop offering" hides one from the picker.
const REACTION_FOLDER = 'umimatch-reactions';
let customReactions = null;
async function loadCustomReactions() {
    if (!customReactions) {
        const rows = await db.selectFrom('UmiMatchCustomReactions').select(['id', 'label', 'file', 'hidden']).orderBy('id').execute();
        customReactions = rows.map(r => ({ key: `c${r.id}`, id: r.id, label: r.label, image: `/api/uploads/${REACTION_FOLDER}/${r.file}`, hidden: Number(r.hidden) === 1 }));
    }
    return customReactions;
}
router.get('/api/umimatch/reaction-emojis', requireAuth, async (_req, res) => {
    try {
        res.json({ emojis: await loadCustomReactions() });
    }
    catch (error) {
        console.error('[UMIMATCH] Reaction emojis load failed:', error);
        fail(res, 500, 'Loading the reaction emojis failed.');
    }
});
router.post('/api/umimatch/reaction-emojis', requireAuth, async (req, res) => {
    try {
        if (req.user.userId !== TOP_ADMIN_ID)
            return fail(res, 403, 'Only the UmiMatch admin can do this.');
        const label = asString(req.body?.label).trim().slice(0, 40);
        if (!label)
            return fail(res, 400, 'Please give the emoji a name (people hear it with screen readers and see it on hover).');
        const file = uploadedFile(req, 'image');
        if (!file)
            return fail(res, 400, 'Please choose a picture.');
        if (file.size > 5 * 1024 * 1024)
            return fail(res, 400, 'The picture must be 5 MB or smaller.');
        const source = file.tempFilePath && fs.existsSync(file.tempFilePath) ? file.tempFilePath : file.data;
        const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.webp`;
        const folder = path.join(uploadsDirectory(), REACTION_FOLDER);
        await fs.promises.mkdir(folder, { recursive: true });
        try {
            await sharp(source, { animated: true }).resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).webp({ quality: 85 }).toFile(path.join(folder, fileName));
        }
        catch {
            return fail(res, 400, 'That file is not a picture (PNG, JPG, WebP or GIF).');
        }
        const row = await db.insertInto('UmiMatchCustomReactions').values({ label, file: fileName, added_by: req.user.userId }).returning('id').executeTakeFirstOrThrow();
        await db.insertInto('UmiMatchModerationLog').values({ report_id: null, admin_id: req.user.userId, action: `reaction-add:c${row.id}:${label}`, target_user_id: null }).execute();
        customReactions = null;
        res.json({ emojis: await loadCustomReactions() });
    }
    catch (error) {
        console.error('[UMIMATCH] Reaction emoji upload failed:', error);
        fail(res, 500, 'Adding the emoji failed.');
    }
});
router.post('/api/umimatch/reaction-emojis/:id', requireAuth, async (req, res) => {
    try {
        if (req.user.userId !== TOP_ADMIN_ID)
            return fail(res, 403, 'Only the UmiMatch admin can do this.');
        const id = asId(req.params.id);
        const hidden = req.body?.hidden === true || req.body?.hidden === 'true' ? 1 : 0;
        if (!id)
            return fail(res, 404, 'That emoji does not exist.');
        await db.updateTable('UmiMatchCustomReactions').set({ hidden }).where('id', '=', id).execute();
        await db.insertInto('UmiMatchModerationLog').values({ report_id: null, admin_id: req.user.userId, action: `reaction-${hidden ? 'hide' : 'offer'}:c${id}`, target_user_id: null }).execute();
        customReactions = null;
        res.json({ emojis: await loadCustomReactions() });
    }
    catch (error) {
        console.error('[UMIMATCH] Reaction emoji change failed:', error);
        fail(res, 500, 'Changing the emoji failed.');
    }
});
// ---------- voice notes older than 7 days are deleted (13.043; runs at start and every hour) ----------
async function cleanVoiceNotes() {
    const old = await db.selectFrom('UmiMatchVoiceNotes as v').leftJoin('UmiMatchReports as r', 'r.id', 'v.report_id').select(['v.id', 'v.file'])
        .where(eb => eb.or([
        eb.and([eb('v.status', '!=', 'reported'), eb('v.created_at', '<', VOICE_NOTE_ALIVE)]),
        eb.and([eb('v.status', '=', 'reported'), eb.or([eb('r.id', 'is', null), eb('r.status', '!=', 'open')])]),
    ])).execute();
    for (const n of old)
        await deleteVoice(n.file);
    if (old.length) {
        await db.deleteFrom('UmiMatchVoiceNotes').where('id', 'in', old.map(n => n.id)).execute();
        console.log(`[UMIMATCH] Deleted ${old.length} voice note(s) older than ${VOICE_NOTE_KEEP_DAYS} days.`);
    }
}
// ---------- weekly packing (13.041) ----------
// Closed reports (archived / deleted / removed / permabanned) and the copies kept when members leave are only logs. Once they are
// PACK_AFTER_DAYS old they are gzip'd into one `packed` column and the text columns are emptied. Reading them still works
// (unpack above). Runs when the API starts and then once a week.
async function packOldRecords() {
    const cutoff = sql `datetime('now', ${`-${PACK_AFTER_DAYS} days`})`;
    const now = new Date().toISOString();
    let count = 0;
    const reports = await db.selectFrom('UmiMatchReports').select(['id', 'details', 'profile_json', 'messages_json'])
        .where('status', '!=', 'open').where('packed', 'is', null).where('action_at', '<', cutoff).execute();
    for (const r of reports) {
        const packed = zlib.gzipSync(JSON.stringify({ details: r.details, profile_json: r.profile_json, messages_json: r.messages_json }));
        await db.updateTable('UmiMatchReports').set({ packed, packed_at: now, details: null, profile_json: null, messages_json: null }).where('id', '=', r.id).execute();
        count += 1;
    }
    const copies = await db.selectFrom('DeletedUmiMatchAccounts').select(['id', 'profile_json', 'swipes_json', 'messages_json'])
        .where('packed', 'is', null).where('deleted_at', '<', cutoff).execute();
    for (const c of copies) {
        const packed = zlib.gzipSync(JSON.stringify({ profile_json: c.profile_json, swipes_json: c.swipes_json, messages_json: c.messages_json }));
        await db.updateTable('DeletedUmiMatchAccounts').set({ packed, packed_at: now, profile_json: null, swipes_json: null, messages_json: null }).where('id', '=', c.id).execute();
        count += 1;
    }
    if (count)
        console.log(`[UMIMATCH] Packed ${count} closed record(s).`);
}
let packingStarted = false;
function startPacking() {
    if (packingStarted)
        return;
    packingStarted = true;
    const run = () => { packOldRecords().catch(error => console.error('[UMIMATCH] Packing failed:', error)); };
    setTimeout(run, 60000).unref?.();
    setInterval(run, 7 * 24 * 60 * 60 * 1000).unref?.();
    const clean = () => { cleanVoiceNotes().catch(error => console.error('[UMIMATCH] Voice note cleanup failed:', error)); };
    setTimeout(clean, 90000).unref?.();
    setInterval(clean, 60 * 60 * 1000).unref?.();
}
export default router;
//# sourceMappingURL=umimatch.js.map