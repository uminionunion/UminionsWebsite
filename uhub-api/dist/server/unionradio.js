// UnionRadio#15 (README 13.053): channels, talks, uploads with length caps, favorites of broadcasts, follows,
// reminders, archive search and tag stations. The rules (channel numbers, talk queue, caps) are in unionradio-rules.ts.
// The legacy front-page radio (PHP + MySQL `audios`) is retired (13.054: its code is commented out); nothing here reads it.
// 13.054: everything that happens is logged (unionradio-log.ts → Traffic page "UnionRadio"), reports carry ID numbers,
// members can show their favorites + Top 3 on their profile.
import { Router } from 'express';
import { spawn } from 'child_process';
import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import sharp from 'sharp';
import { sql } from 'kysely';
import { db } from './db.js';
import { authenticateOptional, requireAuth } from './auth-middleware.js';
import { createMediaUpload } from './meme-upload.js';
import { uploadsDirectory } from './picture-assets.js';
import { alreadyChecked, noteMediaDebug, noteRadio, notePlayError } from './unionradio-log.js';
import { siteSettings } from './site-settings.js';
import { clientAddress, hashAddress } from './client-address.js';
import { isTopAdmin } from './community.js';
import { notePresence, sampleAudience } from './unionradio-audience.js';
import { level } from './monitor-db.js';
import { deletedFavoriteEpisodes, softDelete } from './soft-delete.js';
import { notifyBroadcastRenamed, notifyEpisodeChange, notifyNewInShow, sendNotices } from './umimail.js';
import { deleteEpisodeById } from './unionradio-stats.js';
import { AIR_NOW_LEAD_MS, EPISODE_MAX_SECONDS, MAX_SHARED_TALKS, MAX_WAITING_TALKS_PER_MEMBER, assignChannels, endMs, isArchiveMode, lengthProblem, nextChangeAt, nextTalkSlot, parseTags, startMs, yearRange, cleanRadioText, cleanWebsite, DESCRIPTION_MAX, KIND_NAMES, MAX_GOLIVES_PER_WEEK, TITLE_MAX, asKind, isQueuedKind, isShowKind, isVideoKind, } from './unionradio-rules.js';
const router = Router();
export const RADIO_EXTENSIONS = new Set(['.mp3', '.m4a', '.aac', '.wav', '.ogg', '.opus', '.webm', '.mp4', '.mov']);
const RADIO_MAX_BYTES = 2 * 1024 * 1024 * 1024; // 60 minutes of WAV is ~600 MB; 2 GB leaves room for video files
const COVER_PATTERN = /^\/api\/uploads\/[A-Za-z0-9._\-/]+\.(jpe?g|png|gif|webp)$/i;
const userIdOf = (req) => Number(req.user?.userId) || 0;
const toInt = (value) => {
    const n = Number.parseInt(String(value ?? ''), 10);
    return Number.isFinite(n) ? n : NaN;
};
// 13.056 (Salem FF): one cleaner for everything typed (unionradio-rules.ts cleanRadioText). ~~control characters only~~ (out of date)
const text = cleanRadioText;
const safeCover = (value) => {
    const url = String(value ?? '').trim();
    return COVER_PATTERN.test(url) && !url.includes('..') ? url : null;
};
// ---------------------------------------------------------------- ffmpeg helpers
const ffprobePath = () => process.env.FFPROBE_PATH
    || (process.env.FFMPEG_PATH ? process.env.FFMPEG_PATH.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1') : 'ffprobe');
function run(command, args) {
    return new Promise(resolve => {
        const child = spawn(command, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        let out = '';
        let err = '';
        child.stdout.on('data', chunk => { out += chunk.toString(); });
        child.stderr.on('data', chunk => { err = (err + chunk.toString()).slice(-4000); });
        child.once('error', error => resolve({ code: -1, out, err: String(error) }));
        child.once('close', code => resolve({ code, out, err }));
    });
}
/** Length in seconds, or null when the file has no measurable sound. */
export async function probeDuration(file) {
    const audio = await run(ffprobePath(), ['-v', 'error', '-protocol_whitelist', 'file', '-select_streams', 'a:0',
        '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', file]);
    if (audio.code !== 0 || !audio.out.trim())
        return null;
    const length = await run(ffprobePath(), ['-v', 'error', '-protocol_whitelist', 'file', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
    const seconds = Number.parseFloat(length.out.trim());
    return Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 100) / 100 : null;
}
/** The radio file on disk for an /api/uploads/... address (null for anything else). */
export function uploadedFilePath(mediaUrl) {
    if (!mediaUrl || !mediaUrl.startsWith('/api/uploads/') || mediaUrl.includes('..'))
        return null;
    return path.join(uploadsDirectory(), decodeURIComponent(mediaUrl.slice('/api/uploads/'.length).split(/[?#]/)[0]));
}
export async function probeEpisodeDuration(mediaUrl) {
    const file = uploadedFilePath(mediaUrl);
    if (!file)
        return null;
    try {
        await fs.access(file);
    }
    catch {
        return null;
    }
    return probeDuration(file);
}
// OUT OF DATE, COMMENTED OUT (README 13.059): replaced by storeRadioSound (recordings always become AAC .m4a). To be DELETED before the push.
// /**
//  * Keeps only the sound (first audio stream), drops all metadata (names, places, device info), and copies the sound
//  * without re-encoding. A video file becomes an .m4a (audio only until unionTV). Falls back to AAC when copying fails.
//  */
// async function cleanRadioAudio(source: string, extension: string) {
//   const folder = path.join(uploadsDirectory(), 'unionradio');
//   await fs.mkdir(folder, { recursive: true });
//   const target = (ext: string) => path.join(folder, `${randomUUID()}${ext}`);
//   const formats: Record<string, [string, string]> = {
//     '.mp3': ['.mp3', 'mp3'], '.wav': ['.wav', 'wav'], '.ogg': ['.ogg', 'ogg'], '.opus': ['.ogg', 'ogg'], '.webm': ['.webm', 'webm'],
//     '.m4a': ['.m4a', 'mp4'], '.aac': ['.m4a', 'mp4'], '.mp4': ['.m4a', 'mp4'], '.mov': ['.m4a', 'mp4'],
//   };
//   const [outExt, format] = formats[extension] || ['.m4a', 'mp4'];
//   const common = ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-i', source, '-map', '0:a:0', '-vn', '-sn', '-dn',
//     '-map_metadata', '-1', '-map_chapters', '-1'];
//   let output = target(outExt);
//   let result = await run(process.env.FFMPEG_PATH || 'ffmpeg', [...common, '-c:a', 'copy',
//     ...(format === 'mp4' ? ['-movflags', '+faststart'] : []), '-f', format, '-y', output]);
//   if (result.code !== 0) {
//     await fs.rm(output, { force: true });
//     output = target('.m4a');
//     result = await run(process.env.FFMPEG_PATH || 'ffmpeg', [...common, '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-f', 'mp4', '-y', output]);
//   }
//   if (result.code !== 0) {
//     await fs.rm(output, { force: true });
//     return null;
//   }
//   return output;
// }
// ---------------------------------------------------------------- shaping episodes for the browser
/** Every episode the radio shows, with its broadcast's name + cover and the host's username. */
const episodeSelect = () => db.selectFrom('UserBroadcastEpisodes as e')
    .leftJoin('UserBroadcasts as b', 'b.id', 'e.broadcast_id')
    .leftJoin('users as u', 'u.id', 'e.user_id')
    .select([
    'e.id', 'e.kind', 'e.broadcast_id', 'e.user_id', 'e.name', 'e.description', 'e.description_edited_at', 'e.media_url', 'e.media_type', 'e.cover_image_url',
    'e.scheduled_at', 'e.duration_seconds', 'e.tags', 'e.website', 'e.upvotes', 'e.downvotes', 'e.play_count', 'e.last_played_at',
    'e.legacy', 'b.name as broadcast_name', 'b.cover_image_url as broadcast_cover_url', 'u.username as host_username',
    'u.profile_image_url as host_picture_url',
    'e.is_adult', 'e.is_anonymous', 'e.anon_poster_id', 'e.processing', 'e.title_edits', 'b.medium as broadcast_medium', // 13.059
]);
// ~~kind: (row.kind === 'talk' ? 'talk' : 'episode')~~ (out of date, 13.059: four kinds, asKind)
const shape = (row, extra = {}) => ({
    ...row,
    kind: asKind(row.kind),
    media_kind: isVideoKind(row.kind) ? 'video' : 'audio', // 13.059: the browser plays video items in the unionTV screen
    ends_at: row.scheduled_at && row.duration_seconds ? new Date(endMs(row)).toISOString() : null,
    cover: row.cover_image_url || row.broadcast_cover_url || null,
    ...extra,
});
async function favoriteCounts(broadcastIds) {
    const ids = [...new Set(broadcastIds.filter(id => id > 0))];
    if (!ids.length)
        return new Map();
    const rows = await db.selectFrom('UserBroadcastFavorites').select(['broadcast_id', db.fn.countAll().as('n')])
        .where('broadcast_id', 'in', ids).groupBy('broadcast_id').execute();
    return new Map(rows.map(row => [row.broadcast_id, Number(row.n)]));
}
async function memberMarks(userId, episodeIds, broadcastIds, hostIds) {
    const empty = { votes: new Map(), favorites: new Set(), broadcastFavorites: new Set(), follows: new Set(), reminders: new Set() };
    if (!userId)
        return empty;
    const eIds = episodeIds.length ? episodeIds : [0];
    const bIds = broadcastIds.length ? broadcastIds : [0];
    const hIds = hostIds.length ? hostIds : [0];
    const [votes, favorites, broadcastFavorites, follows, reminders] = await Promise.all([
        db.selectFrom('UserBroadcastEpisodeVotes').select(['episode_id', 'vote_type']).where('user_id', '=', userId).where('episode_id', 'in', eIds).execute(),
        db.selectFrom('UserBroadcastEpisodeFavorites').select('episode_id').where('user_id', '=', userId).where('episode_id', 'in', eIds).execute(),
        db.selectFrom('UserBroadcastFavorites').select('broadcast_id').where('user_id', '=', userId).where('broadcast_id', 'in', bIds).execute(),
        db.selectFrom('UserBroadcasterFollows').select('broadcaster_id').where('follower_id', '=', userId).where('broadcaster_id', 'in', hIds).execute(),
        db.selectFrom('UnionRadioReminders').select('episode_id').where('user_id', '=', userId).where('episode_id', 'in', eIds).execute(),
    ]);
    return {
        votes: new Map(votes.map(v => [v.episode_id, Number(v.vote_type)])),
        favorites: new Set(favorites.map(f => f.episode_id)),
        broadcastFavorites: new Set(broadcastFavorites.map(f => f.broadcast_id)),
        follows: new Set(follows.map(f => f.broadcaster_id)),
        reminders: new Set(reminders.map(r => r.episode_id)),
    };
}
/** 13.059 (Salem B.2.7): "Post Anonymously?". Members (and logged-out visitors) see "Anonymous" and no account; the poster
 *  sees their own name; top admins see who it was (anonymous_admin_view) so a −10 / −30 item can still be acted on. */
function maskAnonymous(row, userId, admin) {
    if (!Number(row.is_anonymous) && row.user_id)
        return row;
    if (admin)
        return { ...row, anonymous_admin_view: row.user_id ? `${row.host_username} (#${row.user_id})` : `logged-out visitor #${row.anon_poster_id}` };
    if (row.user_id && row.user_id === userId)
        return row;
    return { ...row, user_id: 0, host_username: row.user_id ? 'Anonymous' : 'Anonymous visitor', host_picture_url: null, anon_poster_id: null };
}
async function decorate(rows, userId) {
    const admin = await isTopAdmin(userId);
    rows = rows.map(row => maskAnonymous(row, userId, admin));
    const counts = await favoriteCounts(rows.map(r => r.broadcast_id));
    const marks = await memberMarks(userId, rows.map(r => r.id), rows.map(r => r.broadcast_id), rows.map(r => r.user_id));
    const follows = userId && rows.length ? await Promise.all([
        db.selectFrom('UserBroadcastFollows').select('broadcast_id').where('user_id', '=', userId).where('broadcast_id', 'in', [...new Set(rows.map(r => r.broadcast_id)), 0]).execute(),
        db.selectFrom('UserEpisodeFollows').select('episode_id').where('user_id', '=', userId).where('episode_id', 'in', rows.map(r => r.id)).execute(),
    ]) : [[], []];
    const showFollows = new Set(follows[0].map(f => f.broadcast_id));
    const episodeFollows = new Set(follows[1].map(f => f.episode_id));
    return rows.map(row => shape(row, {
        showFollowed: showFollows.has(row.broadcast_id), // 13.059: following the show (radio or TV)
        episodeFollowed: episodeFollows.has(row.id), // 13.059: following this episode
        broadcastFavoriteCount: counts.get(row.broadcast_id) || 0,
        myVote: marks.votes.get(row.id) || 0,
        isFavorited: marks.favorites.has(row.id),
        broadcastFavorited: marks.broadcastFavorites.has(row.broadcast_id),
        hostFollowed: marks.follows.has(row.user_id),
        reminded: marks.reminders.has(row.id),
    }));
}
// ---------------------------------------------------------------- keeping the air log up to date
let lastHousekeeping = 0;
let housekeepingRunning = false;
/**
 * Runs every 15 s on its own (startRadioHousekeeping) and at most every 5 s on a listener's request:
 *  - episodes added without a length get it measured once (0 = could not be measured: it cannot air, logged);
 *  - when an episode's time comes, its file is checked once: "on_air" (on time) or "not_aired" (file missing);
 *  - episodes that finished airing get last_played_at + a play (so they move into the archive) and an "aired" row.
 */
async function housekeeping(now) {
    if (housekeepingRunning || now - lastHousekeeping < 5000)
        return;
    housekeepingRunning = true;
    lastHousekeeping = now;
    try {
        const nowIso = new Date(now).toISOString();
        const unmeasured = await db.selectFrom('UserBroadcastEpisodes').select(['id', 'media_url', 'broadcast_id', 'user_id'])
            .where('duration_seconds', 'is', null).where('media_url', 'is not', null)
            .where('scheduled_at', '>=', new Date(now - EPISODE_MAX_SECONDS * 1000 - 60000).toISOString())
            .where('scheduled_at', '<=', new Date(now + 24 * 3600000).toISOString())
            .limit(5).execute();
        for (const row of unmeasured) {
            const seconds = await probeEpisodeDuration(row.media_url);
            // 0 = could not be measured; it is not put on the air (a channel would never end), and is not measured again.
            await db.updateTable('UserBroadcastEpisodes').set({ duration_seconds: Math.min(seconds || 0, EPISODE_MAX_SECONDS) }).where('id', '=', row.id).execute();
            if (!seconds)
                noteRadio('not_aired', false, { episodeId: row.id, broadcastId: row.broadcast_id, userId: row.user_id, note: 'no sound we could measure in the file (it will not air)' });
        }
        // Its time came: is the file there? (Checked once per episode; a server that was off is noted as "checked late".)
        const starting = await db.selectFrom('UserBroadcastEpisodes').select(['id', 'media_url', 'scheduled_at', 'broadcast_id', 'user_id', 'kind'])
            .where('scheduled_at', '<=', nowIso).where('scheduled_at', '>=', new Date(now - EPISODE_MAX_SECONDS * 1000).toISOString())
            .where('duration_seconds', '>', 0).where('last_played_at', 'is', null).where('media_url', 'is not', null)
            .limit(100).execute();
        const checked = alreadyChecked(starting.map(r => r.id));
        for (const row of starting) {
            if (checked.has(row.id))
                continue;
            const file = uploadedFilePath(row.media_url);
            const present = file ? await fs.access(file).then(() => true, () => false) : true;
            const lateBy = Math.round((now - startMs(row)) / 1000);
            if (present) {
                noteRadio('on_air', true, { episodeId: row.id, broadcastId: row.broadcast_id, userId: row.user_id,
                    note: `${KIND_NAMES[asKind(row.kind)]} on air at its time${lateBy > 60 ? ` (checked ${lateBy} s late: the server was busy or restarting)` : ''}` });
            }
            else {
                noteRadio('not_aired', false, { episodeId: row.id, broadcastId: row.broadcast_id, userId: row.user_id, note: 'its sound file is missing on the server' });
            }
        }
        const finished = await db.selectFrom('UserBroadcastEpisodes').select(['id', 'scheduled_at', 'duration_seconds', 'broadcast_id', 'user_id'])
            .where('last_played_at', 'is', null).where('duration_seconds', '>', 0).where('scheduled_at', '<=', nowIso)
            .limit(200).execute();
        for (const row of finished) {
            const end = endMs(row);
            if (!(end <= now))
                continue;
            const endedAt = new Date(end).toISOString();
            await db.transaction().execute(async (trx) => {
                await trx.insertInto('UserBroadcastEpisodePlays').values({ episode_id: row.id, completed_at: endedAt }).execute();
                await trx.updateTable('UserBroadcastEpisodes')
                    .set(eb => ({ last_played_at: endedAt, play_count: eb('play_count', '+', 1) }))
                    .where('id', '=', row.id).where('last_played_at', 'is', null).execute();
            });
            noteRadio('aired', true, { episodeId: row.id, broadcastId: row.broadcast_id, userId: row.user_id, note: 'finished airing; now in the archive' });
        }
        // 13.055 (Salem, questions G + J): who is listening to each airing, and how long the shared talk queue is (the day's
        // highest is kept a year in logs.sqlite `daily`, metric radio_queue).
        const { channels, talksQueued } = await onAirNow(now);
        sampleAudience(channels.filter(c => c.item).map(c => ({
            episodeId: c.item.id, kind: asKind(c.item.kind), channel: c.number, broadcastId: c.item.broadcast_id || null,
            userId: c.item.user_id, startMs: startMs(c.item),
        })), now);
        level('radio_queue', 'talks', talksQueued);
    }
    finally {
        housekeepingRunning = false;
    }
}
let housekeepingTimer = null;
/** Called once from index.ts: airings are checked and archived on time even when nobody is listening. */
export function startRadioHousekeeping() {
    if (housekeepingTimer)
        return;
    housekeepingTimer = setInterval(() => {
        housekeeping(Date.now()).catch(error => console.error('[UNIONRADIO] housekeeping failed:', error));
    }, 15000);
    housekeepingTimer.unref();
}
// ---------------------------------------------------------------- what is on air
/** What is on which channel right now (shared by /now and the audience counts), and the talk queue. */
async function onAirNow(now) {
    const nowIso = new Date(now).toISOString();
    const rows = await episodeSelect()
        .where('e.scheduled_at', '>=', new Date(now - EPISODE_MAX_SECONDS * 1000 - 60000).toISOString())
        .where('e.scheduled_at', '<=', new Date(now + 6 * 3600000).toISOString())
        .where('e.duration_seconds', '>', 0)
        .where('e.media_url', 'is not', null)
        .orderBy('e.scheduled_at', 'asc')
        .limit(400)
        .execute();
    const waitingTalks = rows.filter(r => r.kind === 'talk' && startMs(r) > now);
    const waitingGoLives = rows.filter(r => r.kind === 'golive' && startMs(r) > now); // 13.059
    // The whole shared talk queue (up to 500, 13.055), not just the next 6 hours.
    const { n: talksQueued } = await db.selectFrom('UserBroadcastEpisodes').select(db.fn.countAll().as('n'))
        .where('kind', '=', 'talk').where('scheduled_at', '>', nowIso).where('duration_seconds', '>', 0).executeTakeFirstOrThrow();
    const counts = await favoriteCounts(rows.map(r => r.broadcast_id));
    const items = rows.map(r => ({ ...r, favoriteCount: counts.get(r.broadcast_id) || 0 }));
    const channels = assignChannels(items, now, waitingTalks.length > 0, waitingGoLives.length > 0);
    return { rows, items, waitingTalks, waitingGoLives, talksQueued: Number(talksQueued), channels };
}
router.get('/api/unionradio/now', authenticateOptional, async (req, res) => {
    try {
        const now = Date.now();
        await housekeeping(now).catch(error => console.error('[UNIONRADIO] housekeeping failed:', error));
        const userId = userIdOf(req);
        const { rows, items, waitingTalks, waitingGoLives, talksQueued, channels } = await onAirNow(now);
        const nowIso = new Date(now).toISOString();
        const onAirRows = channels.map(c => c.item).filter(Boolean);
        const upNextTalk = waitingTalks[0] || null;
        const upNextGoLive = waitingGoLives[0] || null; // 13.059
        const decorated = await decorate([...onAirRows, ...(upNextTalk ? [upNextTalk] : []), ...(upNextGoLive ? [upNextGoLive] : [])], userId);
        const byId = new Map(decorated.map(e => [e.id, e]));
        const reminders = userId
            ? await db.selectFrom('UnionRadioReminders as r').innerJoin('UserBroadcastEpisodes as e', 'e.id', 'r.episode_id')
                .select(['r.episode_id', 'e.scheduled_at', 'e.name']).where('r.user_id', '=', userId)
                .where('e.scheduled_at', '>', new Date(now - 60000).toISOString()).orderBy('e.scheduled_at', 'asc').limit(50).execute()
            : [];
        const [favoriteBroadcasts, followedHosts] = userId
            ? await Promise.all([
                db.selectFrom('UserBroadcastFavorites').select('broadcast_id').where('user_id', '=', userId).execute(),
                db.selectFrom('UserBroadcasterFollows').select('broadcaster_id').where('follower_id', '=', userId).execute(),
            ])
            : [[], []];
        res.set('Cache-Control', 'no-store').json({
            serverTime: nowIso,
            channels: channels.map(c => ({
                number: c.number,
                kind: c.kind,
                episode: c.item ? byId.get(c.item.id) || null : null,
                upNext: c.kind === 'talk' && upNextTalk ? byId.get(upNextTalk.id) || null : c.kind === 'golive' && upNextGoLive ? byId.get(upNextGoLive.id) || null : null,
            })),
            talksWaiting: Math.max(waitingTalks.length, Number(talksQueued)),
            goLivesWaiting: waitingGoLives.length, // 13.059
            nextChangeAt: nextChangeAt(items, now),
            reminders,
            favoriteBroadcastIds: favoriteBroadcasts.map(f => f.broadcast_id),
            followedHostIds: followedHosts.map(f => f.broadcaster_id),
        });
    }
    catch (error) {
        console.error('[UNIONRADIO] now failed:', error);
        res.status(500).json({ error: 'Could not load what is on air' });
    }
});
// The calendar: everything scheduled in a time window (default: 12 hours back to 14 days ahead).
router.get('/api/unionradio/schedule', authenticateOptional, async (req, res) => {
    try {
        const now = Date.now();
        const from = Date.parse(String(req.query.from || '')) || now - 12 * 3600000;
        const to = Math.min(Date.parse(String(req.query.to || '')) || now + 14 * 86400000, from + 62 * 86400000);
        const rows = await episodeSelect()
            .where('e.scheduled_at', '>=', new Date(from).toISOString())
            .where('e.scheduled_at', '<', new Date(to).toISOString())
            .where('e.media_url', 'is not', null)
            .orderBy('e.scheduled_at', 'asc').limit(1000).execute();
        res.set('Cache-Control', 'no-store').json({ serverTime: new Date(now).toISOString(), episodes: await decorate(rows, userIdOf(req)) });
    }
    catch (error) {
        console.error('[UNIONRADIO] schedule failed:', error);
        res.status(500).json({ error: 'Could not load the schedule' });
    }
});
// ---------------------------------------------------------------- uploading and recording
// README 13.059 (Salem A + B): four kinds, one route. Share-A-Thought ('talk', sound, ≤10 min, its queue), unionRadio#15 ('episode',
// sound, ≤60 min, in one of your radio shows), Go-Live! ('golive', camera video, ≤10 min, its own queue: Channel 1 when nothing
// else airs, else 3), unionTV#15 ('tv', a video file, ≤60 min, in one of your 3 unionTV shows).
//  - Sound recorded in a browser (WebM/Ogg Opus) is now ALWAYS re-encoded to AAC .m4a (13.059, Salem A): a member's Edge refused
//    to start a freshly recorded WebM ("NotSupportedError") although the file was valid; AAC in MP4 plays in every browser,
//    iPhones included. Files that already are MP3/M4A/WAV are copied without re-encoding, as before.
//  - Video is checked (it must have a picture) and answered at once; it is turned into MP4 (H.264 + AAC, at most 1280 px wide,
//    "faststart") in the background, one at a time, and goes on the air only when that is done (processing = 1 until then).
//  - Every upload writes a media_debug row (what came in, what was made, how long it took) for the Traffic page.
const parseRadioUpload = createMediaUpload({
    maxSize: RADIO_MAX_BYTES,
    maxFiles: 1,
    extensions: RADIO_EXTENSIONS,
    fields: ['kind', 'broadcastId', 'name', 'description', 'tags', 'website', 'airs', 'cover_image_url', 'source', 'adult', 'anonymous', 'recorderInfo'],
});
const PROCESSING_FOLDER = () => path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'processing'); // never served
const VIDEO_FOLDER = () => path.join(uploadsDirectory(), 'uniontv'); // Salem D: same volume as the radio files (uploads/unionradio)
const ANON_COOKIE = 'uhubAnonPoster';
const ANON_UPLOADS_PER_DAY_PER_ADDRESS = 30;
const yes = (value) => value === true || value === '1' || value === 'true' || value === 'yes' || value === 'on';
async function probeMedia(file) {
    const result = await run(ffprobePath(), ['-v', 'error', '-protocol_whitelist', 'file', '-show_entries',
        'format=format_name,duration:stream=codec_type,codec_name,width,height', '-of', 'json', file]);
    if (result.code !== 0)
        return null;
    try {
        const json = JSON.parse(result.out);
        const video = json.streams?.find(s => s.codec_type === 'video' && s.codec_name !== 'mjpeg' && s.codec_name !== 'png') || null; // cover art is not video
        const audio = json.streams?.find(s => s.codec_type === 'audio') || null;
        const seconds = Number.parseFloat(json.format?.duration || '');
        return { format: json.format?.format_name || '?', seconds: Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds * 100) / 100 : null,
            video: video?.codec_name || null, audio: audio?.codec_name || null, width: video?.width || null, height: video?.height || null };
    }
    catch {
        return null;
    }
}
/** Who is posting: a member, or (only when the Admin Hub allows it for this kind) a logged-out visitor. */
async function uploader(req, res, kind) {
    const userId = userIdOf(req);
    if (userId)
        return { userId, anonPosterId: null, addressHash: null };
    if (!isQueuedKind(kind))
        return null; // unionRadio#15 + unionTV#15: members only (Salem B.2.9)
    const settings = await siteSettings();
    const open = kind === 'talk' ? !settings.shareAThoughtNeedsLogin : !settings.goLiveNeedsLogin;
    if (!open)
        return null;
    const addressHash = hashAddress(clientAddress(req));
    let key = String(req.cookies?.[ANON_COOKIE] || '');
    if (!/^[a-f0-9-]{36}$/i.test(key)) {
        key = randomUUID();
        res.cookie(ANON_COOKIE, key, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 365 * 86400000, path: '/' });
    }
    let poster = await db.selectFrom('AnonymousPosters').select(['id', 'is_banned']).where('visitor_key', '=', key).executeTakeFirst();
    if (!poster) {
        poster = await db.insertInto('AnonymousPosters').values({ visitor_key: key, address_hash: addressHash }).returning(['id', 'is_banned']).executeTakeFirstOrThrow();
    }
    if (Number(poster.is_banned))
        return { banned: true };
    if (addressHash) {
        const bannedAddress = await db.selectFrom('AnonymousPosters').select('id').where('address_hash', '=', addressHash).where('is_banned', '=', 1).executeTakeFirst();
        if (bannedAddress)
            return { banned: true };
    }
    return { userId: 0, anonPosterId: poster.id, addressHash };
}
/** Sound: copy when the browser already plays it everywhere (MP3, M4A/AAC, WAV); anything else (WebM, Ogg, Opus, recordings,
 *  the sound of a video file) becomes AAC .m4a. Returns the stored file + what was done (for the diagnostics row). */
async function storeRadioSound(source, extension, recorded) {
    const folder = path.join(uploadsDirectory(), 'unionradio');
    await fs.mkdir(folder, { recursive: true });
    const common = ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-i', source, '-map', '0:a:0', '-vn', '-sn', '-dn',
        '-map_metadata', '-1', '-map_chapters', '-1'];
    const copyable = { '.mp3': ['.mp3', 'mp3'], '.wav': ['.wav', 'wav'], '.m4a': ['.m4a', 'mp4'], '.aac': ['.m4a', 'mp4'] };
    const attempts = [];
    if (!recorded && copyable[extension]) {
        const [outExt, format] = copyable[extension];
        const output = path.join(folder, `${randomUUID()}${outExt}`);
        const copied = await run(process.env.FFMPEG_PATH || 'ffmpeg', [...common, '-c:a', 'copy', ...(format === 'mp4' ? ['-movflags', '+faststart'] : []), '-f', format, '-y', output]);
        attempts.push(`copy ${format}: ${copied.code === 0 ? 'ok' : `failed (${copied.err.slice(-200)})`}`);
        if (copied.code === 0)
            return { stored: output, attempts };
        await fs.rm(output, { force: true });
    }
    const output = path.join(folder, `${randomUUID()}.m4a`);
    const encoded = await run(process.env.FFMPEG_PATH || 'ffmpeg', [...common, '-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-ar', '48000', '-movflags', '+faststart', '-f', 'mp4', '-y', output]);
    attempts.push(`aac m4a: ${encoded.code === 0 ? 'ok' : `failed (${encoded.err.slice(-300)})`}`);
    if (encoded.code === 0)
        return { stored: output, attempts };
    await fs.rm(output, { force: true });
    return { stored: null, attempts };
}
router.post('/api/unionradio/upload', authenticateOptional, parseRadioUpload, async (req, res) => {
    const file = req.memeUploads?.[0];
    let stored = null;
    const body = req.body || {};
    const kind = asKind(body.kind);
    const source = body.source === 'recorded' ? 'recorded' : 'file';
    const started = Date.now();
    let userId = userIdOf(req);
    const debug = { kind, source, received: file ? { name: file.name, bytes: file.size ?? null, type: file.mimeType ?? file.mimetype ?? null } : null,
        recorder: (() => { try {
            return body.recorderInfo ? JSON.parse(String(body.recorderInfo).slice(0, 2000)) : null;
        }
        catch {
            return String(body.recorderInfo).slice(0, 300);
        } })(),
        agent: String(req.headers['user-agent'] || '').slice(0, 200) };
    // README 13.054: every "no" is logged (kept 90 days) so the Traffic page shows what members ran into.
    const refuse = (status, error) => {
        noteRadio('upload_refused', false, { userId: userId || null, broadcastId: toInt(body.broadcastId) || null, note: `${KIND_NAMES[kind]} (${source}): ${error}` });
        noteMediaDebug('upload', false, { userId: userId || null, summary: `refused ${KIND_NAMES[kind]} (${source}): ${error}`, detail: { ...debug, ms: Date.now() - started } });
        return res.status(status).json({ error });
    };
    try {
        const who = await uploader(req, res, kind);
        if (!who)
            return refuse(401, isQueuedKind(kind) ? 'Log in to share (logged-out sharing is switched off right now).' : 'Log in to share on unionRadio#15 or unionTV#15.');
        if ('banned' in who)
            return refuse(403, 'You can no longer share here.');
        userId = who.userId;
        const anonPosterId = who.anonPosterId;
        if (!file)
            return refuse(400, isVideoKind(kind) ? 'Record a video or choose a video file first.' : 'Choose a sound file or record one first.');
        const now = Date.now();
        const adult = body.adult === undefined ? isQueuedKind(kind) : yes(body.adult); // Salem C: "Is this 18+?" yes by default for the queues
        const anonymous = !userId || yes(body.anonymous); // Salem B.2.7: "Post Anonymously?" (logged-out visitors always are)
        if (anonPosterId && who.addressHash) {
            const since = new Date(now - 86400000).toISOString().replace('T', ' ').slice(0, 19);
            const { n } = await db.selectFrom('UserBroadcastEpisodes as e').innerJoin('AnonymousPosters as p', 'p.id', 'e.anon_poster_id')
                .select(db.fn.countAll().as('n')).where('p.address_hash', '=', who.addressHash).where('e.created_at', '>=', since).executeTakeFirstOrThrow();
            if (Number(n) >= ANON_UPLOADS_PER_DAY_PER_ADDRESS)
                return refuse(429, 'Too many shares from this connection today. Log in, or try again tomorrow.');
        }
        let broadcastId = 0;
        if (isShowKind(kind)) {
            broadcastId = toInt(body.broadcastId);
            const owned = await db.selectFrom('UserBroadcasts').select(['id', 'medium']).where('id', '=', broadcastId).where('user_id', '=', userId).executeTakeFirst();
            if (!owned)
                return refuse(403, kind === 'tv' ? 'Pick one of your own unionTV shows (make one first).' : 'Pick one of your own broadcasts (make one in My Broadcasts first).');
            if ((owned.medium === 'tv') !== (kind === 'tv'))
                return refuse(400, kind === 'tv' ? 'That is a radio broadcast: pick one of your unionTV shows.' : 'That is a unionTV show: pick one of your radio broadcasts.');
            const { n } = await db.selectFrom('UserBroadcastEpisodes').select(db.fn.countAll().as('n')).where('broadcast_id', '=', broadcastId).executeTakeFirstOrThrow();
            if (Number(n) >= 100)
                return refuse(400, 'Each show can have up to 100 episodes.');
        }
        else {
            const mine = (q) => (userId ? q.where('user_id', '=', userId) : q.where('anon_poster_id', '=', anonPosterId));
            if (kind === 'talk') {
                const waiting = await mine(db.selectFrom('UserBroadcastEpisodes').select(db.fn.countAll().as('n'))
                    .where('kind', '=', 'talk').where('scheduled_at', '>', new Date(now).toISOString())).executeTakeFirstOrThrow();
                if (Number(waiting.n) >= MAX_WAITING_TALKS_PER_MEMBER) {
                    return refuse(429, `You already have ${MAX_WAITING_TALKS_PER_MEMBER} Share-A-Thoughts waiting. You can send another as soon as one of yours has aired.`);
                }
            }
            else {
                const weekAgo = new Date(now - 7 * 86400000).toISOString().replace('T', ' ').slice(0, 19);
                const week = await mine(db.selectFrom('UserBroadcastEpisodes').select(db.fn.countAll().as('n'))
                    .where('kind', '=', 'golive').where('created_at', '>=', weekAgo)).executeTakeFirstOrThrow();
                if (Number(week.n) >= MAX_GOLIVES_PER_WEEK)
                    return refuse(429, `You have shared ${MAX_GOLIVES_PER_WEEK} Go-Lives this week (the most per week).`);
            }
            const shared = await db.selectFrom('UserBroadcastEpisodes').select(db.fn.countAll().as('n'))
                .where('kind', '=', kind).where('scheduled_at', '>', new Date(now).toISOString()).executeTakeFirstOrThrow();
            if (Number(shared.n) >= MAX_SHARED_TALKS)
                return refuse(429, `The ${KIND_NAMES[kind]} queue is full (${MAX_SHARED_TALKS} waiting). Please try again in a little while.`);
        }
        let airsAt;
        const airs = String(body.airs || 'now');
        if (isShowKind(kind) && airs !== 'now') {
            const when = Date.parse(airs);
            if (!Number.isFinite(when))
                return refuse(400, 'Pick a date and time to air, or "Air now".');
            if (when < now - 60000)
                return refuse(400, 'That time has already passed. Pick a later time or "Air now".');
            if (when > now + 366 * 86400000)
                return refuse(400, 'Episodes can be scheduled up to a year ahead.');
            airsAt = new Date(Math.max(when, now + AIR_NOW_LEAD_MS)).toISOString();
        }
        else {
            airsAt = new Date(now + AIR_NOW_LEAD_MS).toISOString();
        }
        const who2 = anonymous ? 'Anonymous' : req.user?.username || 'A member';
        const name = text(body.name, TITLE_MAX) || (kind === 'talk' ? `${who2}'s thoughts` : kind === 'golive' ? `${who2} Go-Live!` : '');
        if (!name)
            return refuse(400, 'Give the episode a title.');
        const website = isShowKind(kind) ? cleanWebsite(body.website) : ''; // 13.056: parsed as a real http(s) link (null = refused)
        if (website === null)
            return refuse(400, 'The website must start with http://, https:// or www.');
        const extension = path.extname(file.name).toLowerCase();
        const before = await probeMedia(file.tempFilePath);
        debug.input = before;
        if (!before)
            return refuse(400, isVideoKind(kind) ? 'That file is not a video we can open. Try MP4, MOV or WEBM.' : 'That file has no sound we can play. Try MP3, M4A, WAV, OGG or WEBM.');
        let mediaUrl = null;
        let seconds = before.seconds;
        let processingSource = null;
        if (isVideoKind(kind)) {
            if (!before.video)
                return refuse(400, 'That file has no picture. A sound file goes in Share-A-Thought or unionRadio#15.');
            const problem = lengthProblem(kind, seconds);
            if (problem)
                return refuse(400, problem);
            await fs.mkdir(PROCESSING_FOLDER(), { recursive: true });
            processingSource = path.join(PROCESSING_FOLDER(), `${randomUUID()}${RADIO_EXTENSIONS.has(extension) ? extension : '.bin'}`);
            await fs.copyFile(file.tempFilePath, processingSource);
        }
        else {
            if (!before.audio)
                return refuse(400, 'That file has no sound we can play. Try MP3, M4A, WAV, OGG or WEBM.');
            const result = await storeRadioSound(file.tempFilePath, extension, source === 'recorded');
            debug.attempts = result.attempts;
            stored = result.stored;
            if (!stored)
                return refuse(400, 'That file has no sound we can play. Try MP3, M4A, WAV, OGG or WEBM.');
            const after = await probeMedia(stored);
            debug.output = after;
            seconds = after?.seconds ?? await probeDuration(stored);
            const problem = lengthProblem(kind, seconds);
            if (problem) {
                await fs.rm(stored, { force: true });
                stored = null;
                return refuse(400, problem);
            }
            mediaUrl = `/api/uploads/unionradio/${path.basename(stored)}`;
        }
        const inserted = await db.transaction().execute(async (trx) => {
            if (isQueuedKind(kind) && !processingSource)
                airsAt = await nextQueueSlot(trx, kind, now);
            const row = await trx.insertInto('UserBroadcastEpisodes').values({
                broadcast_id: broadcastId,
                user_id: userId,
                kind,
                name,
                description: text(body.description, DESCRIPTION_MAX) || null,
                media_url: mediaUrl,
                media_type: isVideoKind(kind) ? 'video' : 'audio',
                cover_image_url: safeCover(body.cover_image_url),
                scheduled_at: airsAt,
                duration_seconds: seconds,
                tags: isShowKind(kind) ? (parseTags(body.tags).join(', ') || null) : null,
                website: website || null,
                is_adult: adult ? 1 : 0,
                is_anonymous: anonymous ? 1 : 0,
                anon_poster_id: anonPosterId,
                processing: processingSource ? 1 : 0,
                processing_source: processingSource,
            }).returning('id').executeTakeFirstOrThrow();
            if (mediaUrl)
                await trx.insertInto('UserBroadcastEpisodeMedia').values({ episode_id: row.id, media_url: mediaUrl, media_type: 'audio', display_order: 0 }).execute();
            return row;
        });
        stored = null;
        if (anonPosterId) {
            await db.updateTable('AnonymousPosters').set(eb => ({ post_count: eb('post_count', '+', 1), last_post_at: new Date().toISOString() })).where('id', '=', anonPosterId).execute();
        }
        const eventKind = kind === 'talk' ? 'upload_talk' : kind === 'golive' ? 'upload_golive' : kind === 'tv' ? 'upload_tv' : 'upload_episode';
        noteRadio(eventKind, true, { episodeId: inserted.id, broadcastId: broadcastId || null, userId: userId || null,
            note: `${source}, ${Math.round(seconds || 0)} s${processingSource ? ', video waiting to be processed' : `, airs ${airsAt}`}${adult ? ', 18+' : ''}${anonymous ? ', anonymous' : ''}${anonPosterId ? ` (logged-out visitor #${anonPosterId})` : ''}` });
        noteMediaDebug('upload', true, { episodeId: inserted.id, userId: userId || null,
            summary: `${KIND_NAMES[kind]} saved: ${before.format} ${before.video ? `${before.video}+` : ''}${before.audio || 'no sound'}, ${Math.round(seconds || 0)} s${processingSource ? ' → MP4 next' : ` → ${path.extname(mediaUrl || '')}`}`,
            detail: { ...debug, ms: Date.now() - started } });
        if (processingSource)
            startVideoWorker();
        else if (isShowKind(kind))
            void notifyNewInShow(broadcastId, userId, anonymous, KIND_NAMES[kind], name, `/?unionradio=e${inserted.id}`); // 13.058/13.059
        res.status(201).json({ id: inserted.id, kind, scheduled_at: processingSource ? null : airsAt, duration_seconds: seconds, processing: !!processingSource });
    }
    catch (error) {
        if (stored)
            await fs.rm(stored, { force: true }).catch(() => undefined);
        console.error('[UNIONRADIO] upload failed:', error);
        noteRadio('upload_failed', false, { userId: userId || null, note: `${KIND_NAMES[kind]} (${source}): ${error instanceof Error ? error.message : String(error)}` });
        noteMediaDebug('upload', false, { userId: userId || null, summary: `upload failed: ${error instanceof Error ? error.message : String(error)}`, detail: { ...debug, ms: Date.now() - started } });
        res.status(500).json({ error: 'The upload could not be saved.' });
    }
});
/** FIFO for Share-A-Thought / Go-Live!: after the last one queued of that kind (+3 s), never earlier than now + 5 s. */
async function nextQueueSlot(trx, kind, now) {
    const queued = await trx.selectFrom('UserBroadcastEpisodes').select(['scheduled_at', 'duration_seconds'])
        .where('kind', '=', kind).where('processing', '=', 0).where('media_url', 'is not', null)
        .where('scheduled_at', '>=', new Date(now - 11 * 60000).toISOString()).execute();
    return nextTalkSlot(queued, now);
}
// ---------------------------------------------------------------- 13.059: turning videos into MP4 (one at a time)
let videoWorkerRunning = false;
/** Picks the oldest waiting video, makes an MP4 (copy when it already is H.264 + AAC, else H.264 + AAC at most 1280 px wide),
 *  then puts it on the air (Go-Live!: next in its queue; unionTV#15: its chosen time, or now + 5 s). Called after an upload and
 *  once a minute (so a restart picks up where it left off). Failures: the item stays off the air and the member gets an umiMail. */
export function startVideoWorker() {
    if (videoWorkerRunning)
        return;
    videoWorkerRunning = true;
    void (async () => {
        try {
            for (;;) {
                const job = await db.selectFrom('UserBroadcastEpisodes').select(['id', 'kind', 'user_id', 'broadcast_id', 'name', 'scheduled_at', 'processing_source', 'is_anonymous'])
                    .where('processing', '=', 1).orderBy('id', 'asc').limit(1).executeTakeFirst();
                if (!job)
                    break;
                await processVideo(job);
            }
        }
        catch (error) {
            console.error('[UNIONTV] video worker failed:', error);
        }
        finally {
            videoWorkerRunning = false;
        }
    })();
}
setInterval(() => startVideoWorker(), 60000).unref();
async function processVideo(job) {
    const started = Date.now();
    const sourcePath = job.processing_source || '';
    const fail = async (why, detail) => {
        await db.updateTable('UserBroadcastEpisodes').set({ processing: 0, processing_source: null, media_url: null, duration_seconds: 0 }).where('id', '=', job.id).execute();
        await fs.rm(sourcePath, { force: true }).catch(() => undefined);
        noteRadio('processing_failed', false, { episodeId: job.id, broadcastId: job.broadcast_id || null, userId: job.user_id || null, note: why });
        noteMediaDebug('upload', false, { episodeId: job.id, userId: job.user_id || null, summary: `video could not be processed: ${why}`, detail });
        if (job.user_id)
            void sendNotices([job.user_id], null, `Your ${KIND_NAMES[asKind(job.kind)]} could not be prepared`, `"${job.name}" could not be turned into a video that plays everywhere (${why}). Please try again, or try another file.`, null);
    };
    if (!sourcePath || !(await fs.access(sourcePath).then(() => true, () => false)))
        return fail('the received file is missing', { sourcePath });
    const input = await probeMedia(sourcePath);
    if (!input?.video)
        return fail('no picture in the file', { input });
    await fs.mkdir(VIDEO_FOLDER(), { recursive: true });
    const output = path.join(VIDEO_FOLDER(), `${randomUUID()}.mp4`);
    const head = ['-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-i', sourcePath, '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn',
        '-map_metadata', '-1', '-map_chapters', '-1'];
    const tail = ['-movflags', '+faststart', '-f', 'mp4', '-y', output];
    const canCopy = input.video === 'h264' && (!input.audio || input.audio === 'aac') && (input.width || 0) <= 1920;
    const attempts = [];
    let result = { code: 1, out: '', err: '' };
    if (canCopy) {
        result = await run(process.env.FFMPEG_PATH || 'ffmpeg', [...head, '-c', 'copy', ...tail]);
        attempts.push(`copy: ${result.code === 0 ? 'ok' : result.err.slice(-200)}`);
    }
    if (result.code !== 0) {
        await fs.rm(output, { force: true });
        result = await run(process.env.FFMPEG_PATH || 'ffmpeg', [...head, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p',
            '-vf', "scale='min(1280,iw)':-2", '-threads', '2', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', ...tail]);
        attempts.push(`h264+aac: ${result.code === 0 ? 'ok' : result.err.slice(-300)}`);
    }
    if (result.code !== 0) {
        await fs.rm(output, { force: true });
        return fail('the video could not be converted', { input, attempts });
    }
    const after = await probeMedia(output);
    const seconds = after?.seconds || input.seconds;
    const problem = lengthProblem(asKind(job.kind), seconds);
    if (problem) {
        await fs.rm(output, { force: true });
        return fail(problem, { input, after, attempts });
    }
    const mediaUrl = `/api/uploads/uniontv/${path.basename(output)}`;
    const now = Date.now();
    await db.transaction().execute(async (trx) => {
        const airsAt = job.kind === 'golive' ? await nextQueueSlot(trx, 'golive', now)
            : new Date(Math.max(Date.parse(job.scheduled_at || '') || 0, now + AIR_NOW_LEAD_MS)).toISOString();
        await trx.updateTable('UserBroadcastEpisodes').set({ processing: 0, processing_source: null, media_url: mediaUrl, duration_seconds: seconds, scheduled_at: airsAt })
            .where('id', '=', job.id).execute();
        await trx.insertInto('UserBroadcastEpisodeMedia').values({ episode_id: job.id, media_url: mediaUrl, media_type: 'video', display_order: 0 }).execute();
    });
    await fs.rm(sourcePath, { force: true }).catch(() => undefined);
    noteRadio('processing', true, { episodeId: job.id, broadcastId: job.broadcast_id || null, userId: job.user_id || null, note: `video ready in ${Math.round((Date.now() - started) / 1000)} s (${attempts.join('; ')})` });
    noteMediaDebug('upload', true, { episodeId: job.id, userId: job.user_id || null, summary: `video ready: ${input.video}/${input.audio || '-'} ${input.width}x${input.height} → MP4 ${after?.width}x${after?.height}, ${Math.round(seconds || 0)} s, ${Math.round((Date.now() - started) / 1000)} s of work`, detail: { input, after, attempts } });
    if (job.kind === 'tv')
        void notifyNewInShow(job.broadcast_id, job.user_id, !!job.is_anonymous, 'unionTV#15 episode', job.name, `/?unionradio=e${job.id}`);
}
// OUT OF DATE, COMMENTED OUT (README 13.059): the upload route before unionTV/Go-Live/anonymous/18+ (sound only, members only).
// To be DELETED before the push.
// // ---------------------------------------------------------------- uploading and recording
//
// const parseRadioUpload = createMediaUpload({
//   maxSize: RADIO_MAX_BYTES,
//   maxFiles: 1,
//   extensions: RADIO_EXTENSIONS,
//   fields: ['kind', 'broadcastId', 'name', 'description', 'tags', 'website', 'airs', 'cover_image_url', 'source'],
// });
//
// router.post('/api/unionradio/upload', requireAuth, parseRadioUpload, async (req: Request, res: Response) => {
//   const file = req.memeUploads?.[0];
//   let stored: string | null = null;
//   const userId = userIdOf(req);
//   const body = req.body || {};
//   const kind: RadioKind = body.kind === 'talk' ? 'talk' : 'episode';
//   const source = body.source === 'recorded' ? 'recorded' : 'file';
//   // README 13.054: every "no" is logged (kept 90 days) so the Traffic page shows what members ran into.
//   const refuse = (status: number, error: string) => {
//     noteRadio('upload_refused', false, { userId, broadcastId: toInt(body.broadcastId) || null, note: `${kind} (${source}): ${error}` });
//     return res.status(status).json({ error });
//   };
//   try {
//     if (!file) return refuse(400, 'Choose a sound file or record one first.');
//     const now = Date.now();
//
//     let broadcastId = 0;
//     if (kind === 'episode') {
//       broadcastId = toInt(body.broadcastId);
//       const owned = await db.selectFrom('UserBroadcasts').select('id').where('id', '=', broadcastId).where('user_id', '=', userId).executeTakeFirst();
//       if (!owned) return refuse(403, 'Pick one of your own broadcasts (make one in My Broadcasts first).');
//       const { n } = await db.selectFrom('UserBroadcastEpisodes').select(db.fn.countAll<number>().as('n')).where('broadcast_id', '=', broadcastId).executeTakeFirstOrThrow();
//       if (Number(n) >= 100) return refuse(400, 'Each broadcast can have up to 100 episodes.');
//     } else {
//       const waiting = await db.selectFrom('UserBroadcastEpisodes').select(db.fn.countAll<number>().as('n'))
//         .where('kind', '=', 'talk').where('user_id', '=', userId).where('scheduled_at', '>', new Date(now).toISOString()).executeTakeFirstOrThrow();
//       if (Number(waiting.n) >= MAX_WAITING_TALKS_PER_MEMBER) {
//         // Salem (13.054): each member's own queue holds 10.
//         return refuse(429, `You already have ${MAX_WAITING_TALKS_PER_MEMBER} talks waiting. You can send another as soon as one of yours has aired.`);
//       }
//       // Salem (13.055): the shared talk queue holds up to 500.
//       const shared = await db.selectFrom('UserBroadcastEpisodes').select(db.fn.countAll<number>().as('n'))
//         .where('kind', '=', 'talk').where('scheduled_at', '>', new Date(now).toISOString()).executeTakeFirstOrThrow();
//       if (Number(shared.n) >= MAX_SHARED_TALKS) {
//         return refuse(429, `The talk queue is full (${MAX_SHARED_TALKS} talks waiting). Please try again in a little while.`);
//       }
//     }
//
//     let airsAt: string;
//     const airs = String(body.airs || 'now');
//     if (kind === 'episode' && airs !== 'now') {
//       const when = Date.parse(airs);
//       if (!Number.isFinite(when)) return refuse(400, 'Pick a date and time to air, or "Air now".');
//       if (when < now - 60_000) return refuse(400, 'That time has already passed. Pick a later time or "Air now".');
//       if (when > now + 366 * 86400_000) return refuse(400, 'Episodes can be scheduled up to a year ahead.');
//       airsAt = new Date(Math.max(when, now + AIR_NOW_LEAD_MS)).toISOString();
//     } else {
//       airsAt = new Date(now + AIR_NOW_LEAD_MS).toISOString();
//     }
//
//     stored = await cleanRadioAudio(file.tempFilePath, path.extname(file.name).toLowerCase());
//     if (!stored) return refuse(400, 'That file has no sound we can play. Try MP3, M4A, WAV, OGG or WEBM.');
//     const seconds = await probeDuration(stored);
//     const problem = lengthProblem(kind, seconds);
//     if (problem) {
//       await fs.rm(stored, { force: true });
//       stored = null;
//       return refuse(400, problem);
//     }
//
//     const name = text(body.name, 120) || (kind === 'talk' ? `${req.user?.username || 'A member'}'s thoughts` : '');
//     if (!name) {
//       await fs.rm(stored, { force: true });
//       stored = null;
//       return refuse(400, 'Give the episode a title.');
//     }
//     const website = cleanWebsite(body.website); // 13.056: parsed as a real http(s) link (null = refused)
//     if (website === null) {
//       await fs.rm(stored, { force: true });
//       stored = null;
//       return refuse(400, 'The website must start with http://, https:// or www.');
//     }
//     const mediaUrl = `/api/uploads/unionradio/${path.basename(stored)}`;
//     const mediaType = 'audio';
//
//     const inserted = await db.transaction().execute(async trx => {
//       if (kind === 'talk') {
//         // FIFO, decided inside the transaction so two talks sent together never overlap.
//         const queued = await trx.selectFrom('UserBroadcastEpisodes').select(['scheduled_at', 'duration_seconds'])
//           .where('kind', '=', 'talk').where('scheduled_at', '>=', new Date(now - 11 * 60_000).toISOString()).execute();
//         airsAt = nextTalkSlot(queued, now);
//       }
//       const row = await trx.insertInto('UserBroadcastEpisodes').values({
//         broadcast_id: broadcastId,
//         user_id: userId,
//         kind,
//         name,
//         description: text(body.description, 2000) || null,
//         media_url: mediaUrl,
//         media_type: mediaType,
//         cover_image_url: safeCover(body.cover_image_url),
//         scheduled_at: airsAt,
//         duration_seconds: seconds,
//         tags: kind === 'talk' ? null : (parseTags(body.tags).join(', ') || null),
//         website: website || null,
//       }).returning('id').executeTakeFirstOrThrow();
//       await trx.insertInto('UserBroadcastEpisodeMedia').values({ episode_id: row.id, media_url: mediaUrl, media_type: mediaType, display_order: 0 }).execute();
//       return row;
//     });
//     stored = null;
//     noteRadio(kind === 'talk' ? 'upload_talk' : 'upload_episode', true, { episodeId: inserted.id, broadcastId: broadcastId || null, userId,
//       note: `${source}, ${Math.round(seconds || 0)} s, airs ${airsAt}` });
//     // 13.058 (Salem N): an umiMail notice to the host's followers (episodes only; talks are short thoughts).
//     if (kind === 'episode') void notifyFollowers(userId, 'UnionRadio episode', name, `/?unionradio=e${inserted.id}`);
//     res.status(201).json({ id: inserted.id, kind, scheduled_at: airsAt, duration_seconds: seconds });
//   } catch (error) {
//     if (stored) await fs.rm(stored, { force: true }).catch(() => undefined);
//     console.error('[UNIONRADIO] upload failed:', error);
//     noteRadio('upload_failed', false, { userId, note: `${kind} (${source}): ${error instanceof Error ? error.message : String(error)}` });
//     res.status(500).json({ error: 'The upload could not be saved.' });
//   }
// });
// ---------------------------------------------------------------- archive, search, tag stations
router.get('/api/unionradio/archive', authenticateOptional, async (req, res) => {
    try {
        const mode = String(req.query.mode || 'all');
        if (!isArchiveMode(mode))
            return res.status(400).json({ error: 'Unknown archive tab' });
        const q = text(req.query.q, 80).toLowerCase();
        const tag = text(req.query.tag, 30).toLowerCase();
        const offset = Math.max(0, toInt(req.query.offset) || 0);
        const limit = Math.min(100, Math.max(1, toInt(req.query.limit) || 30));
        let query = episodeSelect().where('e.play_count', '>', 0).where('e.media_url', 'is not', null);
        const medium = String(req.query.medium || ''); // 13.059: 'radio' (sound) | 'tv' (video) | '' (both)
        if (medium === 'tv')
            query = query.where('e.kind', 'in', ['golive', 'tv']);
        else if (medium === 'radio')
            query = query.where('e.kind', 'in', ['talk', 'episode']);
        if (mode === 'this-year' || mode === 'last-year') {
            const range = yearRange(mode, new Date());
            query = query.where('e.scheduled_at', '>=', range.from).where('e.scheduled_at', '<', range.to);
        }
        if (q) {
            const like = `%${q.replace(/[%_\\]/g, ch => `\\${ch}`)}%`;
            query = query.where(eb => eb.or([
                sql `lower(e.name) LIKE ${like} ESCAPE '\\'`,
                sql `lower(coalesce(e.tags, '')) LIKE ${like} ESCAPE '\\'`,
                sql `lower(coalesce(b.name, '')) LIKE ${like} ESCAPE '\\'`,
                sql `(e.is_anonymous = 0 AND lower(coalesce(u.username, '')) LIKE ${like} ESCAPE '\\')`, // 13.059: never finds anonymous posts by name
            ]));
        }
        if (tag) {
            // Tags are stored "a, b, c": match a whole tag, not part of one.
            query = query.where(sql `(', ' || lower(coalesce(e.tags, '')) || ',') LIKE ${`%, ${tag.replace(/[%_\\]/g, ch => `\\${ch}`)},%`} ESCAPE '\\'`);
        }
        if (mode === 'popular')
            query = query.orderBy(sql `e.upvotes - e.downvotes`, 'desc').orderBy('e.play_count', 'desc');
        else if (mode === 'random')
            query = query.orderBy(sql `random()`);
        else if (mode === 'recent')
            query = query.orderBy('e.last_played_at', 'desc');
        else
            query = query.orderBy('e.scheduled_at', 'desc');
        const rows = await query.orderBy('e.id', 'desc').limit(limit + 1).offset(offset).execute();
        res.json({ episodes: await decorate(rows.slice(0, limit), userIdOf(req)), more: rows.length > limit });
    }
    catch (error) {
        console.error('[UNIONRADIO] archive failed:', error);
        res.status(500).json({ error: 'Could not load the archive' });
    }
});
router.get('/api/unionradio/tags', async (_req, res) => {
    try {
        const rows = await db.selectFrom('UserBroadcastEpisodes').select('tags').where('tags', 'is not', null).where('play_count', '>', 0).limit(5000).execute();
        const counts = new Map();
        rows.forEach(row => parseTags(row.tags).forEach(tag => counts.set(tag, (counts.get(tag) || 0) + 1)));
        res.json({ tags: [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 60).map(([tag, count]) => ({ tag, count })) });
    }
    catch (error) {
        console.error('[UNIONRADIO] tags failed:', error);
        res.status(500).json({ error: 'Could not load tags' });
    }
});
// ---------------------------------------------------------------- favorites, follows, reminders, covers
async function toggle(table, keys) {
    const [[k1, v1], [k2, v2]] = Object.entries(keys);
    const existing = await db.selectFrom(table).select('id').where(k1, '=', v1).where(k2, '=', v2).executeTakeFirst();
    if (existing) {
        await db.deleteFrom(table).where('id', '=', existing.id).execute();
        return false;
    }
    await db.insertInto(table).values(keys).execute();
    return true;
}
router.post('/api/unionradio/broadcasts/:id/favorite', requireAuth, async (req, res) => {
    try {
        const broadcastId = toInt(req.params.id);
        const broadcast = await db.selectFrom('UserBroadcasts').select('id').where('id', '=', broadcastId).executeTakeFirst();
        if (!broadcast)
            return res.status(404).json({ error: 'Broadcast not found' });
        const isFavorited = await toggle('UserBroadcastFavorites', { broadcast_id: broadcastId, user_id: userIdOf(req) });
        res.json({ isFavorited, favoriteCount: (await favoriteCounts([broadcastId])).get(broadcastId) || 0 });
    }
    catch (error) {
        console.error('[UNIONRADIO] broadcast favorite failed:', error);
        res.status(500).json({ error: 'Favorite failed' });
    }
});
router.post('/api/unionradio/hosts/:id/follow', requireAuth, async (req, res) => {
    try {
        const hostId = toInt(req.params.id);
        if (hostId === userIdOf(req))
            return res.status(400).json({ error: 'You cannot follow yourself.' });
        const host = await db.selectFrom('users').select('id').where('id', '=', hostId).executeTakeFirst();
        if (!host)
            return res.status(404).json({ error: 'Member not found' });
        const following = await toggle('UserBroadcasterFollows', { broadcaster_id: hostId, follower_id: userIdOf(req) });
        res.json({ following });
    }
    catch (error) {
        console.error('[UNIONRADIO] follow failed:', error);
        res.status(500).json({ error: 'Follow failed' });
    }
});
// 13.059 (Salem B.2.2): follow a show (radio or TV) / one episode. Favorite = kept, umiMail only when its name changes;
// follow = kept + umiMail about everything new (new episodes of the show; comments and changes on the episode).
router.post('/api/unionradio/broadcasts/:id/follow', requireAuth, async (req, res) => {
    try {
        const broadcastId = toInt(req.params.id);
        const show = await db.selectFrom('UserBroadcasts').select(['id', 'user_id']).where('id', '=', broadcastId).executeTakeFirst();
        if (!show)
            return res.status(404).json({ error: 'Show not found' });
        const userId = userIdOf(req);
        const existing = await db.selectFrom('UserBroadcastFollows').select('id').where('user_id', '=', userId).where('broadcast_id', '=', broadcastId).executeTakeFirst();
        if (existing)
            await db.deleteFrom('UserBroadcastFollows').where('id', '=', existing.id).execute();
        else
            await db.insertInto('UserBroadcastFollows').values({ user_id: userId, broadcast_id: broadcastId }).execute();
        res.json({ following: !existing });
    }
    catch (error) {
        console.error('[UNIONRADIO] show follow failed:', error);
        res.status(500).json({ error: 'Follow failed' });
    }
});
router.post('/api/unionradio/episodes/:id/follow', requireAuth, async (req, res) => {
    try {
        const episodeId = toInt(req.params.id);
        const episode = await db.selectFrom('UserBroadcastEpisodes').select('id').where('id', '=', episodeId).executeTakeFirst();
        if (!episode)
            return res.status(404).json({ error: 'Episode not found' });
        const userId = userIdOf(req);
        const existing = await db.selectFrom('UserEpisodeFollows').select('id').where('user_id', '=', userId).where('episode_id', '=', episodeId).executeTakeFirst();
        if (existing)
            await db.deleteFrom('UserEpisodeFollows').where('id', '=', existing.id).execute();
        else
            await db.insertInto('UserEpisodeFollows').values({ user_id: userId, episode_id: episodeId }).execute();
        res.json({ following: !existing });
    }
    catch (error) {
        console.error('[UNIONRADIO] episode follow failed:', error);
        res.status(500).json({ error: 'Follow failed' });
    }
});
router.post('/api/unionradio/episodes/:id/remind', requireAuth, async (req, res) => {
    try {
        const episodeId = toInt(req.params.id);
        const episode = await db.selectFrom('UserBroadcastEpisodes').select(['id', 'scheduled_at']).where('id', '=', episodeId).executeTakeFirst();
        if (!episode)
            return res.status(404).json({ error: 'Episode not found' });
        if (!episode.scheduled_at || Date.parse(episode.scheduled_at) < Date.now())
            return res.status(400).json({ error: 'That episode has already aired.' });
        const reminded = await toggle('UnionRadioReminders', { episode_id: episodeId, user_id: userIdOf(req) });
        res.json({ reminded });
    }
    catch (error) {
        console.error('[UNIONRADIO] reminder failed:', error);
        res.status(500).json({ error: 'Reminder failed' });
    }
});
/** Host profile: their broadcasts (with favorite counts), whether you follow them, their newest episodes. */
router.get('/api/unionradio/hosts/:id', authenticateOptional, async (req, res) => {
    try {
        const hostId = toInt(req.params.id);
        const userId = userIdOf(req);
        const broadcasts = await db.selectFrom('UserBroadcasts').select(['id', 'name', 'cover_image_url', 'created_at', 'medium'])
            .where('user_id', '=', hostId).where(eb => (hostId === userId ? eb.val(true) : eb('is_anonymous', '=', 0))).orderBy('created_at', 'desc').execute();
        const counts = await favoriteCounts(broadcasts.map(b => b.id));
        const marks = await memberMarks(userId, [], broadcasts.map(b => b.id), [hostId]);
        const { n: followers } = await db.selectFrom('UserBroadcasterFollows').select(db.fn.countAll().as('n')).where('broadcaster_id', '=', hostId).executeTakeFirstOrThrow();
        const latest = await episodeSelect().where('e.user_id', '=', hostId).where('e.kind', 'in', ['episode', 'tv']).where('e.media_url', 'is not', null)
            .where(eb => (hostId === userId ? eb.val(true) : eb('e.is_anonymous', '=', 0))) // 13.059: anonymous posts never show on a profile
            .orderBy('e.scheduled_at', 'desc').limit(6).execute();
        res.json({
            hostId,
            following: marks.follows.has(hostId),
            followers: Number(followers),
            broadcasts: broadcasts.map(b => ({ ...b, favoriteCount: counts.get(b.id) || 0, isFavorited: marks.broadcastFavorites.has(b.id) })),
            latest: await decorate(latest, userId),
        });
    }
    catch (error) {
        console.error('[UNIONRADIO] host failed:', error);
        res.status(500).json({ error: 'Could not load this broadcaster' });
    }
});
/** The Favorites shelf: followed broadcasters' newest episodes first, then favorited broadcasts and episodes. */
router.get('/api/unionradio/favorites', requireAuth, async (req, res) => {
    try {
        const userId = userIdOf(req);
        const [follows, favBroadcasts, favEpisodes] = await Promise.all([
            db.selectFrom('UserBroadcasterFollows as f').innerJoin('users as u', 'u.id', 'f.broadcaster_id')
                .select(['u.id', 'u.username', 'u.profile_image_url']).where('f.follower_id', '=', userId).orderBy('f.created_at', 'desc').execute(),
            db.selectFrom('UserBroadcastFavorites as f').innerJoin('UserBroadcasts as b', 'b.id', 'f.broadcast_id').leftJoin('users as u', 'u.id', 'b.user_id')
                .select(['b.id', 'b.name', 'b.cover_image_url', 'b.user_id', 'u.username as host_username']).where('f.user_id', '=', userId)
                .orderBy('f.created_at', 'desc').execute(),
            db.selectFrom('UserBroadcastEpisodeFavorites').select('episode_id').where('user_id', '=', userId).orderBy('created_at', 'desc').limit(100).execute(),
        ]);
        const hostIds = follows.map(f => f.id);
        const broadcastIds = favBroadcasts.map(b => b.id);
        const shelfRows = (hostIds.length || broadcastIds.length)
            ? await episodeSelect().where('e.media_url', 'is not', null).where('e.kind', 'in', ['episode', 'tv'])
                .where(eb => eb.or([
                ...(hostIds.length ? [eb('e.user_id', 'in', hostIds)] : []),
                ...(broadcastIds.length ? [eb('e.broadcast_id', 'in', broadcastIds)] : []),
            ]))
                .orderBy('e.scheduled_at', 'desc').limit(40).execute()
            : [];
        const episodeRows = favEpisodes.length
            ? await episodeSelect().where('e.id', 'in', favEpisodes.map(f => f.episode_id)).execute()
            : [];
        const order = new Map(favEpisodes.map((f, i) => [f.episode_id, i]));
        episodeRows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
        const counts = await favoriteCounts(broadcastIds);
        // 13.054: your profile showcase settings (shown in the Favorites tab, where you choose them).
        const [me, picks] = await Promise.all([
            db.selectFrom('users').select('radio_favorites_public').where('id', '=', userId).executeTakeFirst(),
            db.selectFrom('UnionRadioTopPicks').select(['slot', 'episode_id', 'broadcast_id']).where('user_id', '=', userId).orderBy('slot', 'asc').execute(),
        ]);
        res.json({
            showOnProfile: Number(me?.radio_favorites_public) === 1,
            topPicks: picks,
            follows,
            broadcasts: favBroadcasts.map(b => ({ ...b, favoriteCount: counts.get(b.id) || 0, isFavorited: true })),
            shelf: await decorate(shelfRows, userId),
            episodes: await decorate(episodeRows, userId),
            // 13.056 (Salem MM): favorited episodes that were deleted (listeners' 30 👎 or an admin) show "This has been deleted".
            deletedEpisodes: await deletedFavoriteEpisodes(userId),
        });
    }
    catch (error) {
        console.error('[UNIONRADIO] favorites failed:', error);
        res.status(500).json({ error: 'Could not load your favorites' });
    }
});
// 13.056 (Salem FF): cover pictures for broadcasts and episodes (and the Admin Hub's monthly-24th background). The old way
// (/api/upload) stored any file by its name ending; here the picture is opened and DRAWN AGAIN by sharp as WebP, so only a
// real picture survives, its hidden details (camera, GPS place, names) are dropped, and it is at most 1600 px.
const parseCoverUpload = createMediaUpload({ maxSize: 15 * 1024 * 1024, maxFiles: 1, extensions: new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']), fields: [] });
router.post('/api/unionradio/cover', requireAuth, parseCoverUpload, async (req, res) => {
    const file = req.memeUploads?.[0];
    if (!file)
        return res.status(400).json({ error: 'Choose a JPG, PNG, GIF or WebP picture.' });
    try {
        const folder = path.join(uploadsDirectory(), 'unionradio-covers');
        await fs.mkdir(folder, { recursive: true });
        const name = `${randomUUID()}.webp`;
        const animated = path.extname(file.name).toLowerCase() === '.gif';
        await sharp(file.tempFilePath, { limitInputPixels: 50000000, animated, failOn: 'error' })
            .rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
            .webp({ quality: 82 }).toFile(path.join(folder, name));
        res.status(201).json({ url: `/api/uploads/unionradio-covers/${name}` });
    }
    catch (error) {
        console.error('[UNIONRADIO] cover picture refused:', error instanceof Error ? error.message : error);
        res.status(400).json({ error: 'That file is not a picture we can open. Try a JPG, PNG, GIF or WebP.' });
    }
    finally {
        await fs.rm(file.tempFilePath, { force: true }).catch(() => undefined);
    }
});
// ---------------------------------------------------------------- 13.056: share links + My Broadcasts
// Salem E: a shared link (?unionradio=e123 / b45) opens UnionRadio#15 on that episode or broadcast, ready to play.
router.get('/api/unionradio/episodes/:id', authenticateOptional, async (req, res) => {
    try {
        const id = toInt(req.params.id);
        const row = Number.isFinite(id) ? await episodeSelect().where('e.id', '=', id).where('e.media_url', 'is not', null).executeTakeFirst() : undefined;
        if (!row)
            return res.status(404).json({ error: 'This episode is not there any more.' });
        const [episode] = await decorate([row], userIdOf(req));
        res.json({ episode });
    }
    catch (error) {
        console.error('[UNIONRADIO] episode failed:', error);
        res.status(500).json({ error: 'Could not load the episode' });
    }
});
router.get('/api/unionradio/broadcasts/:id', authenticateOptional, async (req, res) => {
    try {
        const id = toInt(req.params.id);
        const broadcast = Number.isFinite(id) ? await db.selectFrom('UserBroadcasts as b').leftJoin('users as u', 'u.id', 'b.user_id')
            .select(['b.id', 'b.name', 'b.cover_image_url', 'b.user_id', 'u.username as host_username']).where('b.id', '=', id).executeTakeFirst() : undefined;
        if (!broadcast)
            return res.status(404).json({ error: 'This broadcast is not there any more.' });
        const rows = await episodeSelect().where('e.broadcast_id', '=', id).where('e.media_url', 'is not', null).where('e.duration_seconds', '>', 0)
            .orderBy('e.scheduled_at', 'desc').limit(100).execute();
        const counts = await favoriteCounts([id]);
        res.json({ broadcast: { ...broadcast, favoriteCount: counts.get(id) || 0 }, episodes: await decorate(rows, userIdOf(req)) });
    }
    catch (error) {
        console.error('[UNIONRADIO] broadcast failed:', error);
        res.status(500).json({ error: 'Could not load the broadcast' });
    }
});
// Salem E/G: My Broadcasts = your broadcasts and everything you aired, are airing or scheduled (talks too).
router.get('/api/unionradio/my', requireAuth, async (req, res) => {
    try {
        const userId = userIdOf(req);
        const broadcasts = await db.selectFrom('UserBroadcasts').select(['id', 'name', 'cover_image_url', 'created_at', 'description', 'banner_url', 'logo_url', 'title_edits', 'medium', 'is_anonymous']) // 13.058/13.059
            .where('user_id', '=', userId).orderBy('id', 'asc').execute();
        // 13.059: + videos still being processed (no file yet), so the member sees "Preparing your video…"
        const rows = await episodeSelect().where('e.user_id', '=', userId).where(eb => eb.or([eb('e.media_url', 'is not', null), eb('e.processing', '=', 1)]))
            .orderBy('e.scheduled_at', 'desc').limit(300).execute();
        const counts = await favoriteCounts(broadcasts.map(b => b.id));
        res.json({
            broadcasts: broadcasts.map(b => ({ ...b, favoriteCount: counts.get(b.id) || 0 })),
            episodes: await decorate(rows, userId),
        });
    }
    catch (error) {
        console.error('[UNIONRADIO] my broadcasts failed:', error);
        res.status(500).json({ error: 'Could not load your broadcasts' });
    }
});
router.put('/api/unionradio/broadcasts/:id/cover', requireAuth, async (req, res) => {
    try {
        const cover = req.body?.cover_image_url === null ? null : safeCover(req.body?.cover_image_url);
        if (req.body?.cover_image_url && !cover)
            return res.status(400).json({ error: 'Upload a JPG, PNG, GIF or WEBP picture first.' });
        const result = await db.updateTable('UserBroadcasts').set({ cover_image_url: cover })
            .where('id', '=', toInt(req.params.id)).where('user_id', '=', userIdOf(req)).executeTakeFirst();
        if (!Number(result.numUpdatedRows))
            return res.status(404).json({ error: 'Broadcast not found or not yours' });
        res.json({ cover_image_url: cover });
    }
    catch (error) {
        console.error('[UNIONRADIO] broadcast cover failed:', error);
        res.status(500).json({ error: 'Cover could not be saved' });
    }
});
router.put('/api/unionradio/episodes/:id/cover', requireAuth, async (req, res) => {
    try {
        const cover = req.body?.cover_image_url === null ? null : safeCover(req.body?.cover_image_url);
        if (req.body?.cover_image_url && !cover)
            return res.status(400).json({ error: 'Upload a JPG, PNG, GIF or WEBP picture first.' });
        const result = await db.updateTable('UserBroadcastEpisodes').set({ cover_image_url: cover })
            .where('id', '=', toInt(req.params.id)).where('user_id', '=', userIdOf(req)).executeTakeFirst();
        if (!Number(result.numUpdatedRows))
            return res.status(404).json({ error: 'Episode not found or not yours' });
        res.json({ cover_image_url: cover });
    }
    catch (error) {
        console.error('[UNIONRADIO] episode cover failed:', error);
        res.status(500).json({ error: 'Cover could not be saved' });
    }
});
// ---------------------------------------------------------------- 13.058 (Salem N): "Edit Br. & Ep. Imagery"
export const MAX_TITLE_EDITS = 3; // a broadcast's title can change 3 times in its lifetime
const nowIso = () => new Date().toISOString();
/** Is one of these episodes on air right now? (nothing changes while live) */
async function liveNow(where) {
    let query = db.selectFrom('UserBroadcastEpisodes').select(['id', 'scheduled_at', 'duration_seconds']).where('scheduled_at', '<=', nowIso());
    if (where.broadcastId)
        query = query.where('broadcast_id', '=', where.broadcastId);
    if (where.episodeId)
        query = query.where('id', '=', where.episodeId);
    const rows = await query.where('scheduled_at', '>=', new Date(Date.now() - EPISODE_MAX_SECONDS * 1000).toISOString()).execute();
    const now = Date.now();
    return rows.some(r => endMs(r) > now);
}
router.get('/api/unionradio/broadcasts/:id/details', requireAuth, async (req, res) => {
    const b = await db.selectFrom('UserBroadcasts').select(['id', 'name', 'description', 'cover_image_url', 'banner_url', 'logo_url', 'title_edits'])
        .where('id', '=', toInt(req.params.id)).where('user_id', '=', userIdOf(req)).executeTakeFirst();
    if (!b)
        return res.status(404).json({ error: 'Broadcast not found or not yours' });
    res.json({ broadcast: { ...b, titleEditsLeft: Math.max(0, MAX_TITLE_EDITS - Number(b.title_edits || 0)) }, live: await liveNow({ broadcastId: b.id }) });
});
/** Title (3 changes in its lifetime; followers get an umiMail), description, profile picture (cover), banner, logo. Not while live. */
router.put('/api/unionradio/broadcasts/:id/details', requireAuth, async (req, res) => {
    try {
        const userId = userIdOf(req);
        const b = await db.selectFrom('UserBroadcasts').select(['id', 'name', 'title_edits']).where('id', '=', toInt(req.params.id)).where('user_id', '=', userId).executeTakeFirst();
        if (!b)
            return res.status(404).json({ error: 'Broadcast not found or not yours' });
        if (await liveNow({ broadcastId: b.id }))
            return res.status(409).json({ error: 'Nothing can change while one of its episodes is live. Try again after it ends.' });
        const body = req.body || {};
        const changes = {};
        let renamed = null;
        if (body.name !== undefined) {
            const name = text(body.name, TITLE_MAX); // 13.059 (Salem EE): 60
            if (!name)
                return res.status(400).json({ error: 'The title cannot be empty.' });
            if (name !== b.name) {
                if (Number(b.title_edits || 0) >= MAX_TITLE_EDITS)
                    return res.status(400).json({ error: `This broadcast's title was already changed ${MAX_TITLE_EDITS} times (the most it can ever change).` });
                changes.name = name;
                changes.title_edits = Number(b.title_edits || 0) + 1;
                renamed = name;
            }
        }
        if (body.description !== undefined)
            changes.description = text(body.description, DESCRIPTION_MAX) || null; // 13.059: 5,000
        if (body.is_anonymous !== undefined)
            changes.is_anonymous = body.is_anonymous ? 1 : 0; // 13.059
        for (const key of ['cover_image_url', 'banner_url', 'logo_url']) {
            if (body[key] === undefined)
                continue;
            if (body[key] === null || body[key] === '') {
                changes[key] = null;
                continue;
            }
            const url = safeCover(body[key]);
            if (!url)
                return res.status(400).json({ error: 'Upload a JPG, PNG, GIF or WebP picture first.' });
            changes[key] = url;
        }
        if (!Object.keys(changes).length)
            return res.json({ ok: true, unchanged: true });
        await db.updateTable('UserBroadcasts').set(changes).where('id', '=', b.id).execute();
        if (renamed) {
            noteRadio('broadcast_renamed', true, { broadcastId: b.id, userId, note: `"${b.name}" → "${renamed}"` });
            void notifyBroadcastRenamed(b.id, userId, b.name, renamed);
        }
        const after = await db.selectFrom('UserBroadcasts').select(['id', 'name', 'description', 'cover_image_url', 'banner_url', 'logo_url', 'title_edits']).where('id', '=', b.id).executeTakeFirstOrThrow();
        res.json({ ok: true, broadcast: { ...after, titleEditsLeft: Math.max(0, MAX_TITLE_EDITS - Number(after.title_edits || 0)) } });
    }
    catch (error) {
        console.error('[UNIONRADIO] broadcast details failed:', error);
        res.status(500).json({ error: 'Could not save the broadcast' });
    }
});
/** Deletes the broadcast (frees one of your 7). Its episodes + the broadcast go to DeletedContent (an admin can bring them back). */
router.delete('/api/unionradio/broadcasts/:id', requireAuth, async (req, res) => {
    try {
        const userId = userIdOf(req);
        const b = await db.selectFrom('UserBroadcasts').select(['id', 'name']).where('id', '=', toInt(req.params.id)).where('user_id', '=', userId).executeTakeFirst();
        if (!b)
            return res.status(404).json({ error: 'Broadcast not found or not yours' });
        if (await liveNow({ broadcastId: b.id }))
            return res.status(409).json({ error: 'It cannot be deleted while one of its episodes is live.' });
        const episodes = await db.selectFrom('UserBroadcastEpisodes').select('id').where('broadcast_id', '=', b.id).execute();
        for (const e of episodes)
            await deleteEpisodeById(e.id, { reason: `its broadcast "${b.name}" was deleted by its host`, deletedBy: userId });
        await softDelete('broadcast', b.id, { reason: 'deleted by its host', deletedBy: userId, title: b.name, ownerId: userId });
        noteRadio('broadcast_deleted', true, { broadcastId: b.id, userId, note: `"${b.name}" + ${episodes.length} episode(s) deleted by the host` });
        res.json({ ok: true, deletedEpisodes: episodes.length });
    }
    catch (error) {
        console.error('[UNIONRADIO] broadcast delete failed:', error);
        res.status(500).json({ error: 'Could not delete the broadcast' });
    }
});
/**
 * An episode: before it airs = title, description, picture. Once aired = the description (marked "Description Edited") and the
 * picture. While live = nothing.
 */
router.put('/api/unionradio/episodes/:id/details', requireAuth, async (req, res) => {
    try {
        const userId = userIdOf(req);
        const e = await db.selectFrom('UserBroadcastEpisodes').select(['id', 'name', 'description', 'scheduled_at', 'duration_seconds', 'kind', 'title_edits'])
            .where('id', '=', toInt(req.params.id)).where('user_id', '=', userId).executeTakeFirst();
        if (!e)
            return res.status(404).json({ error: 'Episode not found or not yours' });
        if (await liveNow({ episodeId: e.id }))
            return res.status(409).json({ error: 'Nothing can change while it is live. Try again after it ends.' });
        const aired = !!e.scheduled_at && Date.parse(e.scheduled_at) <= Date.now();
        const body = req.body || {};
        const changes = {};
        let renamedTo = null;
        if (body.name !== undefined) {
            const name = text(body.name, TITLE_MAX); // 13.059 (Salem EE): 60
            if (!name)
                return res.status(400).json({ error: 'The title cannot be empty.' });
            if (name !== e.name) {
                if (e.kind === 'tv' || e.kind === 'golive') {
                    // 13.059 (Salem B.2.2): a unionTV episode's title can change 3 times in its lifetime (before or after it airs).
                    if (Number(e.title_edits || 0) >= MAX_TITLE_EDITS)
                        return res.status(400).json({ error: `This episode's title was already changed ${MAX_TITLE_EDITS} times (the most it can ever change).` });
                    changes.title_edits = Number(e.title_edits || 0) + 1;
                    renamedTo = name;
                }
                else if (aired)
                    return res.status(400).json({ error: 'After it aired, only the description and the picture can change.' });
                changes.name = name;
            }
        }
        if (body.description !== undefined) {
            const description = text(body.description, DESCRIPTION_MAX) || null; // 13.059: 5,000
            if (description !== (e.description || null)) {
                changes.description = description;
                changes.is_edited = 1;
                if (aired)
                    changes.description_edited_at = nowIso();
            }
        }
        if (body.cover_image_url !== undefined) {
            const cover = body.cover_image_url === null || body.cover_image_url === '' ? null : safeCover(body.cover_image_url);
            if (body.cover_image_url && !cover)
                return res.status(400).json({ error: 'Upload a JPG, PNG, GIF or WebP picture first.' });
            changes.cover_image_url = cover;
        }
        if (!Object.keys(changes).length)
            return res.json({ ok: true, unchanged: true, aired });
        await db.updateTable('UserBroadcastEpisodes').set(changes).where('id', '=', e.id).execute();
        const after = await db.selectFrom('UserBroadcastEpisodes').select(['id', 'name', 'description', 'cover_image_url', 'description_edited_at', 'title_edits']).where('id', '=', e.id).executeTakeFirstOrThrow();
        if (renamedTo)
            void notifyEpisodeChange(e.id, userId, `An episode you follow has a new name: ${renamedTo}`, `"${e.name}" is now called "${renamedTo}".`, true);
        else if (changes.description !== undefined && aired)
            void notifyEpisodeChange(e.id, userId, `"${e.name}" was updated`, 'Its description changed.');
        res.json({ ok: true, aired, episode: { ...after, titleEditsLeft: (e.kind === 'tv' || e.kind === 'golive') ? Math.max(0, MAX_TITLE_EDITS - Number(after.title_edits || 0)) : null } });
    }
    catch (error) {
        console.error('[UNIONRADIO] episode details failed:', error);
        res.status(500).json({ error: 'Could not save the episode' });
    }
});
// ---------------------------------------------------------------- 13.054: problems, reports, profile showcase
/** 13.055 (question G): an open tab's "I'm here" every 30 s, with the channel + episode it is playing (unionradio-audience.ts). */
const presenceHits = new Map();
router.post('/api/unionradio/presence', (req, res) => {
    let body = req.body;
    if (typeof body === 'string') {
        try {
            body = JSON.parse(body);
        }
        catch {
            body = null;
        }
    }
    const session = String(body?.s ?? '');
    const now = Date.now();
    if ((presenceHits.get(session) || 0) > now - 10000)
        return res.status(204).end(); // at most one note per 10 s per tab
    if (notePresence(session, body?.ch, body?.ep, now))
        presenceHits.set(session, now);
    if (presenceHits.size > 50000)
        presenceHits.clear();
    res.status(204).end();
});
/** A listener's browser could not play an episode: logged (kept 90 days) for the Traffic page. Anyone may send it. */
router.post('/api/unionradio/play-problem', authenticateOptional, async (req, res) => {
    try {
        const episodeId = toInt(req.body?.episodeId);
        const episode = Number.isFinite(episodeId)
            ? await db.selectFrom('UserBroadcastEpisodes').select(['id', 'broadcast_id', 'user_id']).where('id', '=', episodeId).executeTakeFirst()
            : null;
        if (!episode)
            return res.status(404).json({ error: 'Episode not found' });
        const what = `${text(req.body?.what, 200) || 'could not play'}${userIdOf(req) ? '' : ' (a visitor)'}`;
        if (req.body?.ok !== true)
            notePlayError(episode.id, what); // ok rows (it played) only go to the media debug list
        // 13.059 (Salem A): everything the browser knew (event timeline, error codes, what it can play, the file's headers) — kept 90 days.
        noteMediaDebug('play', req.body?.ok === true, { episodeId: episode.id, userId: userIdOf(req) || null, summary: what,
            detail: { ...(typeof req.body?.detail === 'object' && req.body.detail ? req.body.detail : {}), agent: String(req.headers['user-agent'] || '').slice(0, 200) } });
        res.json({ ok: true });
    }
    catch (error) {
        console.error('[UNIONRADIO] play problem failed:', error);
        res.status(500).json({ error: 'Could not note the problem' });
    }
});
const REPORTS_PER_DAY = 20;
/**
 * Salem (13.054): a report always carries the episode's and its broadcast's ID numbers, so an admin can look them up
 * (or delete them) by number. The numbers are never shown to the public; members just press Report.
 * 13.055: reports go into the one `reports` table (context episode / talk / broadcast) with chat and World Feed reports, so the
 * admins see them all in one list (Admin Hub → Reports, Traffic → UnionRadio), with who reported (username + account number).
 */
router.post('/api/unionradio/report', requireAuth, async (req, res) => {
    try {
        const userId = userIdOf(req);
        const reason = text(req.body?.reason, 500);
        if (reason.length < 3)
            return res.status(400).json({ error: 'Say in a few words what is wrong.' });
        let episodeId = toInt(req.body?.episodeId);
        let broadcastId = toInt(req.body?.broadcastId);
        let context = 'broadcast'; // 13.059: + golive, tv
        let evidence;
        let reportedId = null;
        if (Number.isFinite(episodeId)) {
            const episode = await episodeSelect().where('e.id', '=', episodeId).executeTakeFirst();
            if (!episode)
                return res.status(404).json({ error: 'Episode not found' });
            broadcastId = episode.broadcast_id || null;
            context = asKind(episode.kind);
            reportedId = episode.user_id || null; // 13.059: 0 = a logged-out visitor (anonPosterId in the evidence)
            evidence = { episodeId, broadcastId, name: episode.name, broadcastName: episode.broadcast_name, host: episode.host_username,
                scheduledAt: episode.scheduled_at, content: episode.description || episode.name, anonymous: !!episode.is_anonymous, anonPosterId: episode.anon_poster_id || null };
        }
        else if (Number.isFinite(broadcastId)) {
            episodeId = null;
            const broadcast = await db.selectFrom('UserBroadcasts as b').leftJoin('users as u', 'u.id', 'b.user_id')
                .select(['b.id', 'b.name', 'b.user_id', 'u.username']).where('b.id', '=', broadcastId).executeTakeFirst();
            if (!broadcast)
                return res.status(404).json({ error: 'Broadcast not found' });
            reportedId = broadcast.user_id;
            evidence = { broadcastId, broadcastName: broadcast.name, host: broadcast.username, content: broadcast.name };
        }
        else {
            return res.status(400).json({ error: 'Nothing to report' });
        }
        if (reportedId === userId)
            return res.status(400).json({ error: "You can't report your own broadcast." });
        const today = await db.selectFrom('reports').select(db.fn.countAll().as('n')).where('reporter_id', '=', userId)
            .where('created_at', '>=', sql `datetime('now', '-1 day')`).executeTakeFirstOrThrow();
        if (Number(today.n) >= REPORTS_PER_DAY)
            return res.status(429).json({ error: 'You have sent a lot of reports today. Thank you; the admins will look at them.' });
        const open = await db.selectFrom('reports').select('id').where('reporter_id', '=', userId).where('status', '=', 'open').where('context', '=', context)
            .where(sql `json_extract(evidence, ${episodeId ? '$.episodeId' : '$.broadcastId'}) = ${episodeId ?? broadcastId}`).executeTakeFirst();
        if (open)
            return res.json({ ok: true, already: true });
        await db.insertInto('reports').values({ reporter_id: userId, reported_id: reportedId, reason, images: null, context, evidence: JSON.stringify(evidence),
            status: 'open', handled_by: null, handled_at: null }).execute();
        noteRadio('reported', false, { episodeId, broadcastId, userId, note: reason.slice(0, 120) });
        res.status(201).json({ ok: true });
    }
    catch (error) {
        console.error('[UNIONRADIO] report failed:', error);
        res.status(500).json({ error: 'The report could not be sent' });
    }
});
async function showcaseBroadcasts(ids, userId) {
    const unique = [...new Set(ids)].filter(id => id > 0);
    if (!unique.length)
        return new Map();
    const rows = await db.selectFrom('UserBroadcasts as b').leftJoin('users as u', 'u.id', 'b.user_id')
        .select(['b.id', 'b.name', 'b.cover_image_url', 'b.user_id', 'u.username as host_username']).where('b.id', 'in', unique).execute();
    const counts = await favoriteCounts(unique);
    const out = new Map();
    for (const b of rows) {
        // The play button on a broadcast plays its newest aired episode.
        const latest = await episodeSelect().where('e.broadcast_id', '=', b.id).where('e.play_count', '>', 0).where('e.media_url', 'is not', null)
            .orderBy('e.scheduled_at', 'desc').limit(1).execute();
        out.set(b.id, { ...b, favoriteCount: counts.get(b.id) || 0, latest: latest.length ? (await decorate(latest, userId))[0] : null });
    }
    return out;
}
/**
 * A member's UnionRadio showcase on their profile (13.054): their Top 3 and their favorites, newest first.
 * Shown to others only when they switched "Show my UnionRadio favorites on my profile" on (off by default).
 */
router.get('/api/unionradio/members/:id/showcase', authenticateOptional, async (req, res) => {
    try {
        const memberId = toInt(req.params.id);
        const viewerId = userIdOf(req);
        const member = await db.selectFrom('users').select(['id', 'radio_favorites_public']).where('id', '=', memberId).executeTakeFirst();
        if (!member)
            return res.status(404).json({ error: 'Member not found' });
        const isPublic = Number(member.radio_favorites_public) === 1;
        const mine = viewerId === memberId;
        if (!isPublic && !mine)
            return res.json({ public: false, mine, topPicks: [], recent: [] });
        const [picks, favEpisodes, favBroadcasts] = await Promise.all([
            db.selectFrom('UnionRadioTopPicks').select(['slot', 'episode_id', 'broadcast_id']).where('user_id', '=', memberId).orderBy('slot', 'asc').execute(),
            db.selectFrom('UserBroadcastEpisodeFavorites').select(['episode_id', 'created_at']).where('user_id', '=', memberId).orderBy('created_at', 'desc').limit(30).execute(),
            db.selectFrom('UserBroadcastFavorites').select(['broadcast_id', 'created_at']).where('user_id', '=', memberId).orderBy('created_at', 'desc').limit(30).execute(),
        ]);
        const episodeIds = [...picks.map(p => p.episode_id), ...favEpisodes.map(f => f.episode_id)].filter((id) => !!id);
        const episodeRows = episodeIds.length ? await episodeSelect().where('e.id', 'in', [...new Set(episodeIds)]).where('e.media_url', 'is not', null).execute() : [];
        const episodes = new Map((await decorate(episodeRows, viewerId)).map(e => [e.id, e]));
        const broadcasts = await showcaseBroadcasts([...picks.map(p => p.broadcast_id || 0), ...favBroadcasts.map(f => f.broadcast_id)], viewerId);
        const topPicks = picks.map(p => (p.episode_id
            ? { slot: p.slot, type: 'episode', episode: episodes.get(p.episode_id) || null }
            : { slot: p.slot, type: 'broadcast', broadcast: broadcasts.get(p.broadcast_id || 0) || null }))
            .filter(p => p.episode || p.broadcast);
        const recent = [
            ...favEpisodes.map(f => ({ type: 'episode', at: f.created_at, episode: episodes.get(f.episode_id) || null })),
            ...favBroadcasts.map(f => ({ type: 'broadcast', at: f.created_at, broadcast: broadcasts.get(f.broadcast_id) || null })),
        ].filter((r) => r.episode || r.broadcast).sort((a, b) => String(b.at || '').localeCompare(String(a.at || ''))).slice(0, 30);
        res.json({ public: isPublic, mine, topPicks, recent });
    }
    catch (error) {
        console.error('[UNIONRADIO] showcase failed:', error);
        res.status(500).json({ error: 'Could not load these favorites' });
    }
});
/** Your own showcase settings: { public?: boolean, topPicks?: [{ type: 'episode' | 'broadcast', id }] } (up to 3, in order). */
router.put('/api/unionradio/my/showcase', requireAuth, async (req, res) => {
    try {
        const userId = userIdOf(req);
        if (typeof req.body?.public === 'boolean') {
            await db.updateTable('users').set({ radio_favorites_public: req.body.public ? 1 : 0 }).where('id', '=', userId).execute();
        }
        if (Array.isArray(req.body?.topPicks)) {
            const picks = [];
            for (const raw of req.body.topPicks.slice(0, 3)) {
                const type = raw?.type === 'broadcast' ? 'broadcast' : 'episode';
                const id = toInt(raw?.id);
                if (!Number.isFinite(id) || picks.some(p => p.type === type && p.id === id))
                    continue;
                const exists = type === 'episode'
                    ? await db.selectFrom('UserBroadcastEpisodes').select('id').where('id', '=', id).executeTakeFirst()
                    : await db.selectFrom('UserBroadcasts').select('id').where('id', '=', id).executeTakeFirst();
                if (exists)
                    picks.push({ type, id });
            }
            await db.transaction().execute(async (trx) => {
                await trx.deleteFrom('UnionRadioTopPicks').where('user_id', '=', userId).execute();
                for (const [i, p] of picks.entries()) {
                    await trx.insertInto('UnionRadioTopPicks').values({ user_id: userId, slot: i + 1, episode_id: p.type === 'episode' ? p.id : null, broadcast_id: p.type === 'broadcast' ? p.id : null }).execute();
                }
            });
        }
        const user = await db.selectFrom('users').select('radio_favorites_public').where('id', '=', userId).executeTakeFirst();
        const picks = await db.selectFrom('UnionRadioTopPicks').select(['slot', 'episode_id', 'broadcast_id']).where('user_id', '=', userId).orderBy('slot', 'asc').execute();
        res.json({ public: Number(user?.radio_favorites_public) === 1, topPicks: picks });
    }
    catch (error) {
        console.error('[UNIONRADIO] showcase settings failed:', error);
        res.status(500).json({ error: 'Could not save' });
    }
});
export default router;
//# sourceMappingURL=unionradio.js.map