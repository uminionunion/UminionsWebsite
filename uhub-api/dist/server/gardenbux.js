// README 22.041 (Salem 2026-12-17): TheGardenBux, a second MemeBox for gardens.
//   "Share your Garden & Self: Gardening for upvotes! For every 10 upvotes? Win a BlackTicket for the MillionPixelBoard!"
//
//   Posts:    one post = 1–30 pictures, videos or both (JPG, PNG, GIF, MP4, MOV; checked and re-saved like the MemeBox:
//             sanitizeUploadedMedia + storeMemeUpload), with an optional caption. Files live in DATA_DIRECTORY/uploads/gardenbux.
//   Votes:    logged-in members vote 👍 or 👎 on any post, their own too. Every post starts with its poster's own 👍, so it starts at +1.
//             Score = 👍 − 👎 + the admin's boosts (+10 each).
//   Rewards:  per post. The FIRST time a post's score reaches +10, +20, +30 … its poster gets 1 Black ticket (1 PixelTicket), straight
//             into their inventory, and a umiMail saying so. Each mark pays once, ever (GardenBuxRewards: one row per post per mark), so
//             falling to 9 and climbing back to 10 pays nothing, and −9 then back up to +1 pays nothing. At most 100 Black tickets per
//             member from TheGardenBux, ever. The PixelTicket ledger row says source 'gardenbux', ref gardenbux:<post>:<mark>.
//             While Admin Hub → "Bux From TheGardenBux Being Given Out" is No, nothing is paid; a mark reached meanwhile is paid at
//             that post's next vote or boost after it is switched back to Yes.
//   −5/−10/−30 (the UnionRadio#15 / community-votes.ts rule, by 👎 − 👍 − boosts): 5 = hidden ("Hidden by members", one click shows
//             it), 10 = also an automatic report to user id 1 ONLY (GardenBuxReports + a umiMail to user id 1), 30 = removed (into
//             DeletedContent, kind 'gardenbux'; user id 1 can bring it back with Undo). A post user id 1 brought back is never removed
//             by votes again (keptByAdmin).
//   User id 1: +10 on a post, remove a post, ban a member from TheGardenBux (cannot post, vote or earn), PermaBan (whole site).
//             Every one is written to GardenBuxAdminLog and can be undone from there (Undo is logged too). Undoing a +10 takes the
//             10 points away; a Black ticket already paid because of it stays paid (tickets are paid once and are real).
//   Who:      only user id 1 for now, while Salem tests (like the closed Million-Pixel board). To open it to every member later, set
//             SecretSettings key gardenbux_open = yes (and move the buttons: Quest 154).
//   Logs:     every action counts in logs.sqlite (metric 'gardenbux', gardenbux-stats.ts); Traffic → page 21 "TheGardenBux".
import { Router } from 'express';
import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { sql } from 'kysely';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';
import { createMediaUpload, storeMemeUpload, MAX_MEMBER_VIDEO_SIZE, MEME_EXTENSIONS } from './meme-upload.js';
import { sanitizeUploadedMedia, InvalidMediaError } from './media-sanitizer.js';
import { pictureAssetUrl, queuePictureAsset } from './picture-assets.js';
import { applyVote, voteLevel } from './community-votes.js';
import { softDelete, keptByAdmin, restoreFlipped } from './soft-delete.js';
import { setAccountSwitch } from './site-bans.js';
import { sendSystemNotice } from './umimail.js';
import { creditPixelTicketsIn } from './inventory.js';
import { noteMillionPixel } from './million-pixel-stats.js';
import { siteSettings } from './site-settings.js';
import { makeRateLimiter } from './request-guards.js';
import { storeUploadedPicture, PHONE_PICTURE_EXTENSIONS } from './safe-picture.js'; // 22.046: comment pictures
import { noteGardenBux } from './gardenbux-stats.js';
export const GARDENBUX_TITLE = 'TheGardenBux';
export const GARDENBUX_CAPTION = 'Share your Garden & Self: Gardening for upvotes! For every 10 upvotes? Win a BlackTicket for the MillionPixelBoard!';
export const MAX_GARDENBUX_FILES = 30;
export const MARK_EVERY = 10; // a Black ticket at +10, +20, +30 …
export const MAX_TICKETS_PER_MEMBER = 100;
export const BOOST_POINTS = 10; // user id 1's "+10"
export const GARDENBUX_ADMIN_ID = 1;
export const GARDENBUX_BAN_TEXT = "You've been banned from TheGardenBux. Please Contact an Admin if you think this is Wrong or a Mistake.";
const OPEN_KEY = 'gardenbux_open';
const PAGE_SIZE = 10;
const uploadDirectory = () => path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'uploads', 'gardenbux');
const now = () => new Date().toISOString();
const asId = (value) => { const n = Number(value); return Number.isInteger(n) && n > 0 ? n : null; };
const cleanText = (value, max) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);
/** Score of a post: 👍 − 👎 + boosts. */
export const scoreOf = (post) => (Number(post.upvotes) || 0) - (Number(post.downvotes) || 0) + (Number(post.admin_bonus) || 0);
/** The −5 / −10 / −30 level, by 👎 − 👍 − boosts (a boost counts like 10 extra 👍). */
export const levelOf = (post) => voteLevel((Number(post.upvotes) || 0) + (Number(post.admin_bonus) || 0), post.downvotes);
/** The marks a score has reached: 30 → [10, 20, 30]; anything under 10 → []. */
export const marksReached = (score) => Array.from({ length: Math.max(0, Math.min(1000, Math.floor(score / MARK_EVERY))) }, (_, i) => (i + 1) * MARK_EVERY);
// 22.042 (Salem): Admin Hub → Store → Switches → Million-Pixel "Open" opens TheGardenBux too, so either key = open.
const MILLION_PIXEL_OPEN_KEY = 'million_pixel_open';
export async function gardenBuxOpen() {
    const rows = await db.selectFrom('SecretSettings').select(['key', 'value']).where('key', 'in', [OPEN_KEY, MILLION_PIXEL_OPEN_KEY]).execute().catch(() => []);
    return rows.some(row => row.value === 'yes');
}
export async function mayUseGardenBux(userId) {
    if (!userId)
        return false;
    return userId === GARDENBUX_ADMIN_ID || await gardenBuxOpen();
}
export async function ticketsGiven() {
    return (await siteSettings()).gardenBuxGivingTickets !== false;
}
export async function bannedFromGardenBux(userId) {
    if (userId === GARDENBUX_ADMIN_ID)
        return false;
    const row = await db.selectFrom('GardenBuxBans').select('id').where('user_id', '=', userId).where('lifted_at', 'is', null).executeTakeFirst();
    return !!row;
}
async function permabanned(userId) {
    const row = await db.selectFrom('users').select('is_permabanned').where('id', '=', userId).executeTakeFirst().catch(() => undefined);
    return Number(row?.is_permabanned || 0) === 1;
}
export async function ticketsWonBy(userId) {
    const row = await db.selectFrom('GardenBuxRewards').select(db.fn.countAll().as('n')).where('user_id', '=', userId).executeTakeFirst();
    return Number(row?.n || 0);
}
/**
 * Pays every mark this post has reached and never paid, oldest mark first, in ONE transaction with the PixelTicket ledger: the
 * GardenBuxRewards row and the ticket go in together or not at all. Returns the marks paid now. Nothing while the switch is No, while
 * the poster is banned from TheGardenBux or PermaBanned, or once they have 100.
 */
export async function payMarks(postId) {
    const post = await db.selectFrom('GardenBuxPosts').selectAll().where('id', '=', postId).executeTakeFirst();
    if (!post)
        return [];
    const reached = marksReached(scoreOf(post));
    if (!reached.length)
        return [];
    const owner = Number(post.user_id);
    if (!(await ticketsGiven())) {
        const unpaid = await db.selectFrom('GardenBuxRewards').select('mark').where('post_id', '=', postId).execute();
        const paidMarks = new Set(unpaid.map(r => Number(r.mark)));
        if (reached.some(mark => !paidMarks.has(mark)))
            noteGardenBux('ticket_waiting_paused');
        return [];
    }
    if (await bannedFromGardenBux(owner) || await permabanned(owner)) {
        noteGardenBux('ticket_refused_banned');
        return [];
    }
    let capped = false;
    const paid = await db.transaction().execute(async (trx) => {
        const done = new Set((await trx.selectFrom('GardenBuxRewards').select('mark').where('post_id', '=', postId).execute()).map(r => Number(r.mark)));
        let won = Number((await trx.selectFrom('GardenBuxRewards').select(trx.fn.countAll().as('n')).where('user_id', '=', owner).executeTakeFirst())?.n || 0);
        const out = [];
        for (const mark of reached) {
            if (done.has(mark))
                continue;
            if (won >= MAX_TICKETS_PER_MEMBER) {
                capped = true;
                break;
            }
            const ref = `gardenbux:${postId}:${mark}`;
            await trx.insertInto('GardenBuxRewards').values({ post_id: postId, mark, user_id: owner, ref, created_at: now() }).execute();
            const added = await creditPixelTicketsIn(trx, owner, 1, ref, `TheGardenBux: post #${postId} reached +${mark} (1 Black ticket)`);
            if (added === null)
                throw new Error(`TheGardenBux: ledger already had ${ref}`);
            out.push(mark);
            won += 1;
        }
        return out;
    });
    if (capped)
        noteGardenBux('ticket_capped');
    for (const mark of paid) {
        noteGardenBux('ticket', 1);
        noteMillionPixel('tickets_added', 1);
        void sendSystemNotice([owner], 'You earned a BlackTicket for the MillionPixelBoard!', `Congratulations! Your TheGardenBux post #${postId} reached +${mark} points, so you earned a BlackTicket for the MillionPixelBoard, `
            + 'and it was added to your inventory (Home → My Inventory). Keep sharing your garden!', null, true, true);
    }
    return paid;
}
/** After a vote: hidden at 5, report to user id 1 at 10 (once), removed at 30 (unless user id 1 brought it back before). */
async function applyVoteRules(postId) {
    const post = await db.selectFrom('GardenBuxPosts').selectAll().where('id', '=', postId).executeTakeFirst();
    if (!post)
        return 'gone';
    const level = levelOf(post);
    if ((level === 'reported' || level === 'deleted') && !post.reported_at) {
        await db.updateTable('GardenBuxPosts').set({ reported_at: now() }).where('id', '=', postId).execute();
        await db.insertInto('GardenBuxReports').values({ post_id: postId, reporter_id: null, owner_id: post.user_id, auto: 1, status: 'open',
            reason: `Automatic: ${post.downvotes} 👎, ${post.upvotes} 👍 and ${post.admin_bonus} boost points (−10 reached). Hidden for everyone; removed at −30.`, created_at: now() }).execute();
        noteGardenBux('auto_report');
        void sendSystemNotice([GARDENBUX_ADMIN_ID], `TheGardenBux: post #${postId} reached −10`, `Post #${postId} now has ${post.downvotes} 👎 and ${post.upvotes} 👍. It is hidden for everyone and is removed by itself at −30. `
            + 'Open the Admin Hub → TheGardenBux to look at it.', null, true, false); // 22.044 (Salem D): ~~TheGardenBux (the bumblebee) → Admin~~
    }
    if (level === 'deleted' && !(await keptByAdmin('gardenbux', postId))) {
        const deletedId = await softDelete('gardenbux', postId, { reason: 'Members: 30 more 👎 than 👍', deletedBy: null, title: post.caption || `TheGardenBux post #${postId}`, ownerId: post.user_id });
        if (deletedId) {
            await logAdmin(null, 'auto-remove', { postId, targetUserId: post.user_id, detail: { deletedContentId: deletedId } });
            noteGardenBux('auto_remove');
        }
        return 'deleted';
    }
    return level;
}
async function logAdmin(adminId, action, opts) {
    const row = await db.insertInto('GardenBuxAdminLog').values({
        admin_id: adminId, action, post_id: opts.postId ?? null, target_user_id: opts.targetUserId ?? null,
        detail: opts.detail ? JSON.stringify(opts.detail).slice(0, 2000) : null, undo_of: opts.undoOf ?? null, undone_at: null, undone_by: null, created_at: now(),
    }).returning('id').executeTakeFirstOrThrow();
    return Number(row.id);
}
/** The post list, newest first, with media, the asker's vote and what the post earned. */
export async function listPosts(viewerId, beforeId, limit = PAGE_SIZE, onlyPostId = null) {
    let query = db.selectFrom('GardenBuxPosts as p').leftJoin('users as u', 'u.id', 'p.user_id')
        .select(['p.id', 'p.user_id', 'u.username', 'p.caption', 'p.upvotes', 'p.downvotes', 'p.admin_bonus', 'p.created_at', 'p.edited_at']).orderBy('p.id', 'desc').limit(limit);
    if (beforeId)
        query = query.where('p.id', '<', beforeId);
    if (onlyPostId)
        query = query.where('p.id', '=', onlyPostId);
    const posts = await query.execute();
    const ids = posts.map(p => Number(p.id));
    if (!ids.length)
        return [];
    const media = await db.selectFrom('GardenBuxMedia').selectAll().where('post_id', 'in', ids).orderBy('display_order').execute();
    const votes = await db.selectFrom('GardenBuxVotes').select(['post_id', 'vote']).where('post_id', 'in', ids).where('user_id', '=', viewerId).execute();
    const rewards = await db.selectFrom('GardenBuxRewards').select(['post_id', db.fn.countAll().as('n')]).where('post_id', 'in', ids).groupBy('post_id').execute();
    // 22.044 (Salem C): how many comments each post has (shown on its comments button).
    const commentCounts = await db.selectFrom('GardenBuxComments').select(['post_id', db.fn.countAll().as('n')]).where('post_id', 'in', ids).groupBy('post_id').execute();
    const comments = new Map(commentCounts.map(r => [Number(r.post_id), Number(r.n)]));
    const myVote = new Map(votes.map(v => [Number(v.post_id), Number(v.vote)]));
    const earned = new Map(rewards.map(r => [Number(r.post_id), Number(r.n)]));
    return posts.map(post => {
        const level = levelOf(post);
        return {
            id: Number(post.id), user_id: Number(post.user_id), username: post.username, caption: post.caption, created_at: post.created_at,
            upvotes: Number(post.upvotes), downvotes: Number(post.downvotes), boost: Number(post.admin_bonus), score: scoreOf(post),
            hidden: level === 'hidden' || level === 'reported', myVote: myVote.get(Number(post.id)) || 0, ticketsEarned: earned.get(Number(post.id)) || 0,
            mine: Number(post.user_id) === viewerId,
            // 22.044 (Salem C): "Edited" shows only on a post that was edited at least once; the comment count for the comments button.
            edited: Boolean(post.edited_at), comment_count: comments.get(Number(post.id)) || 0,
            media: media.filter(m => Number(m.post_id) === Number(post.id)).map(m => ({ id: Number(m.id), url: m.url, kind: m.kind, display_url: m.kind === 'picture' ? pictureAssetUrl(m.url) : m.url })),
        };
    });
}
const router = Router();
const postsPerHour = makeRateLimiter(10, 3600000);
const votesPerMinute = makeRateLimiter(60, 60000);
const reportsPerHour = makeRateLimiter(10, 3600000);
/** Logged in + allowed (user id 1 only while closed). */
async function gate(req, res) {
    const userId = Number(req.user?.userId) || 0;
    if (!(await mayUseGardenBux(userId))) {
        noteGardenBux('refused_closed');
        res.status(403).json({ error: 'TheGardenBux is not open yet.', closed: true });
        return 0;
    }
    return userId;
}
async function notBanned(userId, res) {
    if (await bannedFromGardenBux(userId)) {
        noteGardenBux('refused_banned');
        res.status(403).json({ error: GARDENBUX_BAN_TEXT, banned: true });
        return false;
    }
    return true;
}
router.get('/api/gardenbux/posts', requireAuth, async (req, res) => {
    try {
        const userId = await gate(req, res);
        if (!userId)
            return;
        const before = asId(req.query.before);
        const posts = await listPosts(userId, before, PAGE_SIZE);
        if (!before)
            noteGardenBux('open');
        // 22.052 (Salem): a shared link (?uhubgarden=<id>) asks with ?first=<id>; the window starts on that post. null = removed (−30, deleted).
        const first = before ? null : asId(req.query.first);
        const shared = first ? ((await listPosts(userId, null, 1, first))[0] ?? null) : undefined;
        res.set('Cache-Control', 'no-store, private').json({
            title: GARDENBUX_TITLE, caption: GARDENBUX_CAPTION, posts, more: posts.length === PAGE_SIZE, ...(first ? { shared } : {}),
            me: { ticketsWon: await ticketsWonBy(userId), maxTickets: MAX_TICKETS_PER_MEMBER, banned: await bannedFromGardenBux(userId), admin: userId === GARDENBUX_ADMIN_ID },
            givingTickets: await ticketsGiven(), maxFiles: MAX_GARDENBUX_FILES,
        });
    }
    catch (error) {
        console.error('[GARDENBUX] list failed:', error);
        res.status(500).json({ error: 'Could not load TheGardenBux' });
    }
});
const parseGardenBuxUpload = createMediaUpload({ maxSize: MAX_MEMBER_VIDEO_SIZE, maxFiles: MAX_GARDENBUX_FILES, extensions: MEME_EXTENSIONS, fields: ['caption'] });
router.post('/api/gardenbux/posts', requireAuth, parseGardenBuxUpload, async (req, res) => {
    const savedPaths = [];
    try {
        const userId = await gate(req, res);
        if (!userId)
            return;
        if (!(await notBanned(userId, res)))
            return;
        if (!postsPerHour(`gardenbux-post:${userId}`))
            return res.status(429).json({ error: 'You can share up to 10 posts an hour. Please try again a little later.' });
        const files = req.memeUploads || [];
        if (!files.length || files.length > MAX_GARDENBUX_FILES)
            return res.status(400).json({ error: `Pick between 1 and ${MAX_GARDENBUX_FILES} pictures or videos.` });
        for (const file of files) {
            if (!MEME_EXTENSIONS.has(path.extname(file.name).toLowerCase()))
                return res.status(400).json({ error: 'Pictures and videos can be JPG, PNG, GIF, MP4 or MOV.' });
        }
        const caption = cleanText(req.body?.caption, 500);
        const directory = uploadDirectory();
        await fs.mkdir(directory, { recursive: true });
        const stored = [];
        for (const file of files) {
            const extension = path.extname(file.name).toLowerCase();
            file.tempFilePath = await sanitizeUploadedMedia(file.tempFilePath, extension);
            const isVideo = extension === '.mp4' || extension === '.mov';
            const filename = `${randomUUID()}${extension === '.mov' ? '.mp4' : extension === '.jpeg' ? '.jpg' : extension}`;
            const destination = path.join(directory, filename);
            savedPaths.push(destination);
            await storeMemeUpload(file, destination);
            if (!isVideo)
                queuePictureAsset(`gardenbux/${filename}`);
            stored.push({ url: `/api/uploads/gardenbux/${filename}`, kind: isVideo ? 'video' : 'picture' });
        }
        const postId = await db.transaction().execute(async (trx) => {
            const post = await trx.insertInto('GardenBuxPosts').values({ user_id: userId, caption: caption || null, upvotes: 1, downvotes: 0, admin_bonus: 0, reported_at: null, created_at: now() })
                .returning('id').executeTakeFirstOrThrow();
            const id = Number(post.id);
            await trx.insertInto('GardenBuxVotes').values({ post_id: id, user_id: userId, vote: 1, created_at: now() }).execute(); // starts at +1: the poster's own 👍
            for (const [index, item] of stored.entries()) {
                await trx.insertInto('GardenBuxMedia').values({ post_id: id, url: item.url, kind: item.kind, display_order: index }).execute();
            }
            return id;
        });
        savedPaths.length = 0;
        noteGardenBux('post');
        noteGardenBux('post_files', stored.length);
        noteGardenBux('vote_up'); // the poster's own starting 👍
        const [post] = await listPosts(userId, null, 1, postId);
        res.status(201).json({ post });
    }
    catch (error) {
        await Promise.all(savedPaths.map(file => fs.rm(file, { force: true }).catch(() => undefined)));
        if (error instanceof InvalidMediaError)
            return res.status(400).json({ error: 'A file is not a picture or video we can use (JPG, PNG, GIF, MP4 or MOV).' });
        console.error('[GARDENBUX] post failed:', error);
        res.status(500).json({ error: 'Could not share the post' });
    }
});
router.post('/api/gardenbux/posts/:id/vote', requireAuth, async (req, res) => {
    try {
        const userId = await gate(req, res);
        if (!userId)
            return;
        if (!(await notBanned(userId, res)))
            return;
        const postId = asId(req.params.id);
        const clicked = Number(req.body?.vote);
        if (!postId || (clicked !== 1 && clicked !== -1))
            return res.status(400).json({ error: 'vote must be 1 or -1' });
        if (!votesPerMinute(`gardenbux-vote:${userId}`))
            return res.status(429).json({ error: 'Too many votes in a minute. Please slow down.' });
        const result = await db.transaction().execute(async (trx) => {
            const post = await trx.selectFrom('GardenBuxPosts').select(['id']).where('id', '=', postId).executeTakeFirst();
            if (!post)
                return null;
            const previous = Number((await trx.selectFrom('GardenBuxVotes').select('vote').where('post_id', '=', postId).where('user_id', '=', userId).executeTakeFirst())?.vote || 0);
            const change = applyVote(previous, clicked);
            if (change.next === 0)
                await trx.deleteFrom('GardenBuxVotes').where('post_id', '=', postId).where('user_id', '=', userId).execute();
            else
                await trx.insertInto('GardenBuxVotes').values({ post_id: postId, user_id: userId, vote: change.next, created_at: now() })
                    .onConflict(oc => oc.columns(['post_id', 'user_id']).doUpdateSet({ vote: change.next, created_at: now() })).execute();
            await trx.updateTable('GardenBuxPosts').set({ upvotes: sql `upvotes + ${change.up}`, downvotes: sql `MAX(0, downvotes + ${change.down})` }).where('id', '=', postId).execute();
            return change;
        });
        if (!result)
            return res.status(404).json({ error: 'That post is gone.' });
        noteGardenBux(result.next === 1 ? 'vote_up' : result.next === -1 ? 'vote_down' : 'vote_taken_back');
        const paid = await payMarks(postId);
        const level = await applyVoteRules(postId);
        if (level === 'deleted' || level === 'gone')
            return res.json({ removed: true, ticketsPaid: paid.length });
        if (level === 'hidden')
            noteGardenBux('hidden_view');
        const [post] = await listPosts(userId, null, 1, postId);
        res.json({ post, ticketsPaid: paid.length, marksPaid: paid });
    }
    catch (error) {
        console.error('[GARDENBUX] vote failed:', error);
        res.status(500).json({ error: 'Could not save the vote' });
    }
});
router.post('/api/gardenbux/posts/:id/report', requireAuth, async (req, res) => {
    try {
        const userId = await gate(req, res);
        if (!userId)
            return;
        if (!(await notBanned(userId, res)))
            return; // a member banned from TheGardenBux cannot send reports either
        const postId = asId(req.params.id);
        const post = postId ? await db.selectFrom('GardenBuxPosts').select(['id', 'user_id']).where('id', '=', postId).executeTakeFirst() : undefined;
        if (!post)
            return res.status(404).json({ error: 'That post is gone.' });
        if (!reportsPerHour(`gardenbux-report:${userId}`))
            return res.status(429).json({ error: 'Too many reports in an hour.' });
        const reason = cleanText(req.body?.reason, 500) || 'No reason given';
        await db.insertInto('GardenBuxReports').values({ post_id: postId, reporter_id: userId, owner_id: post.user_id, auto: 0, status: 'open', reason, created_at: now() }).execute();
        noteGardenBux('report');
        void sendSystemNotice([GARDENBUX_ADMIN_ID], `TheGardenBux: post #${postId} was reported`, `A member reported post #${postId}: ${reason} (Admin Hub → TheGardenBux)`, null, true, false);
        res.status(201).json({ reported: true });
    }
    catch (error) {
        console.error('[GARDENBUX] report failed:', error);
        res.status(500).json({ error: 'Could not send the report' });
    }
});
// ---------- 22.044 (Salem C): the poster edits or deletes their own post; everyone comments ----------
const editsPerHour = makeRateLimiter(60, 3600000);
const commentsPerHour = makeRateLimiter(60, 3600000);
const commentVotesPerMinute = makeRateLimiter(60, 60000);
export const MAX_GARDENBUX_DESCRIPTION = 500;
export const MAX_GARDENBUX_COMMENT = 500;
/**
 * Edit: the description (up to 500 characters) and the order of the post's own pictures/videos. `order` must hold exactly the post's
 * media ids, each once. edited_at is set only when something really changed, so "Edited" never shows on a post nobody changed.
 */
export async function editOwnPost(userId, postId, body) {
    const post = await db.selectFrom('GardenBuxPosts').select(['id', 'user_id', 'caption']).where('id', '=', postId).executeTakeFirst();
    if (!post)
        return { status: 404, error: 'That post is gone.' };
    if (Number(post.user_id) !== userId)
        return { status: 403, error: 'Only the person who shared this post can edit it.' };
    const media = await db.selectFrom('GardenBuxMedia').select(['id', 'display_order']).where('post_id', '=', postId).orderBy('display_order').orderBy('id').execute();
    const current = media.map(m => Number(m.id));
    let order = null;
    if (body.order !== undefined) {
        if (!Array.isArray(body.order))
            return { status: 400, error: 'order must be a list.' };
        order = body.order.map(Number);
        const same = order.length === current.length && new Set(order).size === order.length && order.every(id => current.includes(id));
        if (!same)
            return { status: 400, error: 'The new order must hold each of this post’s pictures and videos once.' };
    }
    const caption = body.caption === undefined ? undefined : (cleanText(body.caption, MAX_GARDENBUX_DESCRIPTION) || null);
    if (typeof body.caption === 'string' && body.caption.trim().length > MAX_GARDENBUX_DESCRIPTION)
        return { status: 400, error: 'The description can be up to 500 characters.' };
    const captionChanged = caption !== undefined && (caption ?? null) !== (post.caption ?? null);
    const orderChanged = !!order && order.some((id, index) => id !== current[index]);
    if (!captionChanged && !orderChanged)
        return { status: 200, changed: false };
    await db.transaction().execute(async (trx) => {
        if (orderChanged)
            for (const [index, id] of order.entries())
                await trx.updateTable('GardenBuxMedia').set({ display_order: index }).where('id', '=', id).where('post_id', '=', postId).execute();
        await trx.updateTable('GardenBuxPosts').set({ ...(captionChanged ? { caption: caption ?? null } : {}), edited_at: now() }).where('id', '=', postId).execute();
    });
    return { status: 200, changed: true };
}
router.post('/api/gardenbux/posts/:id/edit', requireAuth, async (req, res) => {
    try {
        const userId = await gate(req, res);
        if (!userId)
            return;
        if (!(await notBanned(userId, res)))
            return;
        const postId = asId(req.params.id);
        if (!postId)
            return res.status(400).json({ error: 'Which post?' });
        if (!editsPerHour(`gardenbux-edit:${userId}`))
            return res.status(429).json({ error: 'Too many edits in an hour.' });
        const result = await editOwnPost(userId, postId, req.body || {});
        if (result.error)
            return res.status(result.status).json({ error: result.error });
        if (result.changed)
            noteGardenBux('edit');
        const [post] = await listPosts(userId, null, 1, postId);
        res.json({ post, changed: result.changed });
    }
    catch (error) {
        console.error('[GARDENBUX] edit failed:', error);
        res.status(500).json({ error: 'Could not save the changes' });
    }
});
// The poster deletes their own post (into DeletedContent like every deletion; its paid tickets stay paid).
router.post('/api/gardenbux/posts/:id/delete', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const postId = asId(req.params.id);
        const post = postId ? await db.selectFrom('GardenBuxPosts').select(['id', 'user_id', 'caption']).where('id', '=', postId).executeTakeFirst() : undefined;
        if (!post)
            return res.status(404).json({ error: 'That post is gone.' });
        if (Number(post.user_id) !== userId)
            return res.status(403).json({ error: 'Only the person who shared this post can delete it.' });
        await softDelete('gardenbux', postId, { reason: 'Deleted by the poster', deletedBy: userId, title: post.caption || `TheGardenBux post #${postId}`, ownerId: userId });
        noteGardenBux('delete_own');
        res.json({ deleted: true });
    }
    catch (error) {
        console.error('[GARDENBUX] own delete failed:', error);
        res.status(500).json({ error: 'Could not delete the post' });
    }
});
// 22.046: where comment pictures live, and the one picture a comment form may carry (express-fileupload puts it on req.files).
const commentPictureDirectory = () => path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'uploads', 'gardenbux-comments');
function commentPicture(files) {
    if (!files)
        return null;
    const names = Object.keys(files);
    if (names.some(name => name !== 'picture'))
        return 'many';
    const picture = files.picture;
    if (Array.isArray(picture))
        return picture.length > 1 ? 'many' : (picture[0] || null);
    return picture || null;
}
/** Comments under one post, oldest first (like the MemeBox), with the asker's own votes. */
export async function listComments(viewerId, postId) {
    const rows = await db.selectFrom('GardenBuxComments as c').leftJoin('users as u', 'u.id', 'c.user_id')
        .select(['c.id', 'c.post_id', 'c.user_id', 'u.username', 'c.body', 'c.picture_url', 'c.upvotes', 'c.downvotes', 'c.created_at'])
        .where('c.post_id', '=', postId).orderBy('c.id', 'asc').limit(500).execute();
    const ids = rows.map(r => Number(r.id));
    const mine = ids.length ? await db.selectFrom('GardenBuxCommentVotes').select(['comment_id', 'vote']).where('comment_id', 'in', ids).where('user_id', '=', viewerId).execute() : [];
    const myVote = new Map(mine.map(v => [Number(v.comment_id), Number(v.vote)]));
    return rows.map(r => {
        const level = voteLevel(r.upvotes, r.downvotes);
        return {
            id: Number(r.id), post_id: Number(r.post_id), user_id: Number(r.user_id), username: r.username, body: r.body, created_at: r.created_at,
            picture_url: r.picture_url || null, picture_display_url: r.picture_url ? (pictureAssetUrl(r.picture_url) || r.picture_url) : null, // 22.046 (WebP copy on screen, original on click)
            upvotes: Number(r.upvotes), downvotes: Number(r.downvotes), myVote: myVote.get(Number(r.id)) || 0,
            hidden: level !== 'ok', mine: Number(r.user_id) === viewerId, canDelete: Number(r.user_id) === viewerId || viewerId === GARDENBUX_ADMIN_ID,
        };
    });
}
router.get('/api/gardenbux/posts/:id/comments', requireAuth, async (req, res) => {
    try {
        const userId = await gate(req, res);
        if (!userId)
            return;
        const postId = asId(req.params.id);
        if (!postId || !(await db.selectFrom('GardenBuxPosts').select('id').where('id', '=', postId).executeTakeFirst()))
            return res.status(404).json({ error: 'That post is gone.' });
        res.set('Cache-Control', 'no-store, private').json({ comments: await listComments(userId, postId), max: MAX_GARDENBUX_COMMENT });
    }
    catch (error) {
        console.error('[GARDENBUX] comments failed:', error);
        res.status(500).json({ error: 'Could not load the comments' });
    }
});
router.post('/api/gardenbux/posts/:id/comments', requireAuth, async (req, res) => {
    try {
        const userId = await gate(req, res);
        if (!userId)
            return;
        if (!(await notBanned(userId, res)))
            return;
        const postId = asId(req.params.id);
        const post = postId ? await db.selectFrom('GardenBuxPosts').select(['id', 'user_id']).where('id', '=', postId).executeTakeFirst() : undefined;
        if (!post)
            return res.status(404).json({ error: 'That post is gone.' });
        const raw = String(req.body?.body ?? '');
        if (raw.trim().length > MAX_GARDENBUX_COMMENT)
            return res.status(400).json({ error: 'A comment can be up to 500 characters.' });
        const body = cleanText(raw, MAX_GARDENBUX_COMMENT);
        // 22.046 (Salem): a comment may carry ONE picture (sent as a form with the field "picture"): JPG, PNG, WebP, or a phone's HEIC/HEIF.
        const pictureFile = commentPicture(req.files);
        if (pictureFile === 'many')
            return res.status(400).json({ error: 'One picture per comment.' });
        if (!body && !pictureFile)
            return res.status(400).json({ error: 'Write something or add a picture first.' });
        if (!commentsPerHour(`gardenbux-comment:${userId}`))
            return res.status(429).json({ error: 'Too many comments in an hour. Please try again later.' });
        let pictureUrl = null;
        if (pictureFile) {
            // Checked, turned into a JPG when it is HEIC, drawn again by sharp (camera data and GPS position dropped), stored under a name we make.
            const stored = await storeUploadedPicture(pictureFile, commentPictureDirectory(), randomUUID(), { extensions: PHONE_PICTURE_EXTENSIONS, kindsText: 'JPG, PNG, WebP or HEIC (iPhone/Android)' });
            if ('error' in stored)
                return res.status(400).json({ error: stored.error });
            pictureUrl = `/api/uploads/gardenbux-comments/${stored.fileName}`;
            queuePictureAsset(`gardenbux-comments/${stored.fileName}`);
        }
        await db.insertInto('GardenBuxComments').values({ post_id: postId, user_id: userId, body, picture_url: pictureUrl, upvotes: 0, downvotes: 0, created_at: now() }).execute();
        noteGardenBux('comment');
        res.status(201).json({ comments: await listComments(userId, postId) });
    }
    catch (error) {
        console.error('[GARDENBUX] comment failed:', error);
        res.status(500).json({ error: 'Could not post the comment' });
    }
});
router.post('/api/gardenbux/comments/:id/vote', requireAuth, async (req, res) => {
    try {
        const userId = await gate(req, res);
        if (!userId)
            return;
        if (!(await notBanned(userId, res)))
            return;
        const commentId = asId(req.params.id);
        const clicked = Number(req.body?.vote);
        if (!commentId || (clicked !== 1 && clicked !== -1))
            return res.status(400).json({ error: 'vote must be 1 or -1' });
        if (!commentVotesPerMinute(`gardenbux-comment-vote:${userId}`))
            return res.status(429).json({ error: 'Too many votes in a minute. Please slow down.' });
        const postId = await db.transaction().execute(async (trx) => {
            const comment = await trx.selectFrom('GardenBuxComments').select(['id', 'post_id']).where('id', '=', commentId).executeTakeFirst();
            if (!comment)
                return null;
            const previous = Number((await trx.selectFrom('GardenBuxCommentVotes').select('vote').where('comment_id', '=', commentId).where('user_id', '=', userId).executeTakeFirst())?.vote || 0);
            const change = applyVote(previous, clicked);
            if (change.next === 0)
                await trx.deleteFrom('GardenBuxCommentVotes').where('comment_id', '=', commentId).where('user_id', '=', userId).execute();
            else
                await trx.insertInto('GardenBuxCommentVotes').values({ comment_id: commentId, post_id: Number(comment.post_id), user_id: userId, vote: change.next, created_at: now() })
                    .onConflict(oc => oc.columns(['comment_id', 'user_id']).doUpdateSet({ vote: change.next, created_at: now() })).execute();
            await trx.updateTable('GardenBuxComments').set({ upvotes: sql `MAX(0, upvotes + ${change.up})`, downvotes: sql `MAX(0, downvotes + ${change.down})` }).where('id', '=', commentId).execute();
            return Number(comment.post_id);
        });
        if (!postId)
            return res.status(404).json({ error: 'That comment is gone.' });
        noteGardenBux('comment_vote');
        res.json({ comments: await listComments(userId, postId) });
    }
    catch (error) {
        console.error('[GARDENBUX] comment vote failed:', error);
        res.status(500).json({ error: 'Could not save the vote' });
    }
});
// Delete a comment: its writer, or user id 1 (into DeletedContent, kind gardenbuxcomment).
router.post('/api/gardenbux/comments/:id/delete', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const commentId = asId(req.params.id);
        const comment = commentId ? await db.selectFrom('GardenBuxComments').select(['id', 'post_id', 'user_id', 'body']).where('id', '=', commentId).executeTakeFirst() : undefined;
        if (!comment)
            return res.status(404).json({ error: 'That comment is gone.' });
        if (Number(comment.user_id) !== userId && userId !== GARDENBUX_ADMIN_ID)
            return res.status(403).json({ error: 'Only its writer can delete this comment.' });
        await softDelete('gardenbuxcomment', commentId, { reason: userId === Number(comment.user_id) ? 'Deleted by its writer' : 'Removed by user id 1', deletedBy: userId,
            title: String(comment.body).slice(0, 120), ownerId: Number(comment.user_id) });
        noteGardenBux('comment_delete');
        res.json({ deleted: true, comments: await listComments(userId, Number(comment.post_id)) });
    }
    catch (error) {
        console.error('[GARDENBUX] comment delete failed:', error);
        res.status(500).json({ error: 'Could not delete the comment' });
    }
});
// ---------- user id 1 only ----------
function adminOnly(req, res) {
    if (Number(req.user?.userId) !== GARDENBUX_ADMIN_ID) {
        res.status(403).json({ error: 'Only user id 1 can do this in TheGardenBux.' });
        return false;
    }
    return true;
}
router.get('/api/gardenbux/admin', requireAuth, async (req, res) => {
    try {
        if (!adminOnly(req, res))
            return;
        const log = await db.selectFrom('GardenBuxAdminLog as l').leftJoin('users as t', 't.id', 'l.target_user_id')
            .select(['l.id', 'l.admin_id', 'l.action', 'l.post_id', 'l.target_user_id', 't.username as target_username', 'l.detail', 'l.undo_of', 'l.undone_at', 'l.created_at'])
            .orderBy('l.id', 'desc').limit(100).execute();
        const reports = await db.selectFrom('GardenBuxReports as r').leftJoin('users as o', 'o.id', 'r.owner_id').leftJoin('users as w', 'w.id', 'r.reporter_id')
            .select(['r.id', 'r.post_id', 'r.reporter_id', 'w.username as reporter_username', 'r.owner_id', 'o.username as owner_username', 'r.auto', 'r.reason', 'r.status', 'r.created_at'])
            .orderBy('r.id', 'desc').limit(100).execute();
        const bans = await db.selectFrom('GardenBuxBans as b').leftJoin('users as u', 'u.id', 'b.user_id')
            .select(['b.id', 'b.user_id', 'u.username', 'b.reason', 'b.created_at']).where('b.lifted_at', 'is', null).orderBy('b.id', 'desc').execute();
        const removed = await db.selectFrom('DeletedContent').select(['id', 'item_id', 'title', 'owner_id', 'reason', 'deleted_at'])
            .where('kind', '=', 'gardenbux').where('is_deleted', '=', 1).orderBy('id', 'desc').limit(50).execute();
        res.set('Cache-Control', 'no-store, private').json({ log, reports, bans, removed, givingTickets: await ticketsGiven() });
    }
    catch (error) {
        console.error('[GARDENBUX] admin list failed:', error);
        res.status(500).json({ error: 'Could not load the admin list' });
    }
});
// 22.044 (Salem D): every post, newest upload first, for a quick scan in the Admin Hub → TheGardenBux (20 at a time, ?before=<id>).
router.get('/api/gardenbux/admin/posts', requireAuth, async (req, res) => {
    try {
        if (!adminOnly(req, res))
            return;
        const before = asId(req.query.before);
        const posts = await listPosts(GARDENBUX_ADMIN_ID, before, 20);
        res.set('Cache-Control', 'no-store, private').json({ posts, more: posts.length === 20 });
    }
    catch (error) {
        console.error('[GARDENBUX] admin posts failed:', error);
        res.status(500).json({ error: 'Could not load the posts' });
    }
});
router.post('/api/gardenbux/posts/:id/boost', requireAuth, async (req, res) => {
    try {
        if (!adminOnly(req, res))
            return;
        const postId = asId(req.params.id);
        const post = postId ? await db.selectFrom('GardenBuxPosts').select(['id', 'user_id']).where('id', '=', postId).executeTakeFirst() : undefined;
        if (!post)
            return res.status(404).json({ error: 'That post is gone.' });
        await db.updateTable('GardenBuxPosts').set({ admin_bonus: sql `admin_bonus + ${BOOST_POINTS}` }).where('id', '=', postId).execute();
        const logId = await logAdmin(GARDENBUX_ADMIN_ID, 'boost', { postId, targetUserId: post.user_id, detail: { points: BOOST_POINTS } });
        noteGardenBux('boost');
        const paid = await payMarks(postId);
        const [shown] = await listPosts(GARDENBUX_ADMIN_ID, null, 1, postId);
        res.json({ post: shown, ticketsPaid: paid.length, marksPaid: paid, logId });
    }
    catch (error) {
        console.error('[GARDENBUX] boost failed:', error);
        res.status(500).json({ error: 'Could not add the points' });
    }
});
router.post('/api/gardenbux/posts/:id/remove', requireAuth, async (req, res) => {
    try {
        if (!adminOnly(req, res))
            return;
        const postId = asId(req.params.id);
        const post = postId ? await db.selectFrom('GardenBuxPosts').select(['id', 'user_id', 'caption']).where('id', '=', postId).executeTakeFirst() : undefined;
        if (!post)
            return res.status(404).json({ error: 'That post is gone.' });
        const deletedId = await softDelete('gardenbux', postId, { reason: cleanText(req.body?.reason, 300) || 'Removed by user id 1', deletedBy: GARDENBUX_ADMIN_ID, title: post.caption || `TheGardenBux post #${postId}`, ownerId: post.user_id });
        const logId = await logAdmin(GARDENBUX_ADMIN_ID, 'remove', { postId, targetUserId: post.user_id, detail: { deletedContentId: deletedId } });
        noteGardenBux('remove');
        res.json({ removed: true, logId });
    }
    catch (error) {
        console.error('[GARDENBUX] remove failed:', error);
        res.status(500).json({ error: 'Could not remove the post' });
    }
});
router.post('/api/gardenbux/users/:id/ban', requireAuth, async (req, res) => {
    try {
        if (!adminOnly(req, res))
            return;
        const target = asId(req.params.id);
        if (!target || target === GARDENBUX_ADMIN_ID)
            return res.status(400).json({ error: 'User id 1 can never be banned.' });
        const user = await db.selectFrom('users').select('id').where('id', '=', target).executeTakeFirst();
        if (!user)
            return res.status(404).json({ error: 'No such member.' });
        if (await bannedFromGardenBux(target))
            return res.json({ banned: true, already: true });
        const reason = cleanText(req.body?.reason, 300) || 'Not taking part the right way';
        const ban = await db.insertInto('GardenBuxBans').values({ user_id: target, banned_by: GARDENBUX_ADMIN_ID, reason, created_at: now(), lifted_at: null, lifted_by: null }).returning('id').executeTakeFirstOrThrow();
        const logId = await logAdmin(GARDENBUX_ADMIN_ID, 'ban', { targetUserId: target, detail: { banId: Number(ban.id), reason } });
        noteGardenBux('ban');
        res.json({ banned: true, logId });
    }
    catch (error) {
        console.error('[GARDENBUX] ban failed:', error);
        res.status(500).json({ error: 'Could not ban the member' });
    }
});
router.post('/api/gardenbux/users/:id/permaban', requireAuth, async (req, res) => {
    try {
        if (!adminOnly(req, res))
            return;
        const target = asId(req.params.id);
        if (!target || target === GARDENBUX_ADMIN_ID)
            return res.status(400).json({ error: 'User id 1 can never be banned.' });
        const was = await permabanned(target);
        if (!(await setAccountSwitch(target, 'is_permabanned', true)))
            return res.status(404).json({ error: 'No such member.' });
        const logId = await logAdmin(GARDENBUX_ADMIN_ID, 'permaban', { targetUserId: target, detail: { wasPermabanned: was } });
        noteGardenBux('permaban');
        res.json({ permabanned: true, logId });
    }
    catch (error) {
        console.error('[GARDENBUX] permaban failed:', error);
        res.status(500).json({ error: 'Could not PermaBan the member' });
    }
});
router.post('/api/gardenbux/reports/:id/handled', requireAuth, async (req, res) => {
    if (!adminOnly(req, res))
        return;
    const id = asId(req.params.id);
    if (!id)
        return res.status(400).json({ error: 'Which report?' });
    await db.updateTable('GardenBuxReports').set({ status: 'handled', handled_at: now() }).where('id', '=', id).execute();
    res.json({ handled: true });
});
/** Undo one admin action (or an automatic removal). The undo is written to the log too. */
export async function undoAdminAction(logId) {
    const entry = await db.selectFrom('GardenBuxAdminLog').selectAll().where('id', '=', logId).executeTakeFirst();
    if (!entry)
        return { error: 'No such action.', status: 404 };
    if (entry.undone_at)
        return { error: 'That action was already undone.', status: 409 };
    if (entry.action === 'undo')
        return { error: 'An undo cannot be undone; do the action again instead.', status: 400 };
    const detail = entry.detail ? JSON.parse(entry.detail) : {};
    const postId = entry.post_id ? Number(entry.post_id) : null;
    const target = entry.target_user_id ? Number(entry.target_user_id) : null;
    if (entry.action === 'boost') {
        if (!postId || !(await db.selectFrom('GardenBuxPosts').select('id').where('id', '=', postId).executeTakeFirst()))
            return { error: 'That post is gone; bring it back first.', status: 409 };
        await db.updateTable('GardenBuxPosts').set({ admin_bonus: sql `MAX(0, admin_bonus - ${BOOST_POINTS})` }).where('id', '=', postId).execute();
    }
    else if (entry.action === 'remove' || entry.action === 'auto-remove') {
        const deletedId = Number(detail.deletedContentId) || 0;
        const kept = deletedId ? await db.selectFrom('DeletedContent').select(['id', 'is_deleted']).where('id', '=', deletedId).where('kind', '=', 'gardenbux').executeTakeFirst() : undefined;
        if (!kept)
            return { error: 'The removed post could not be found.', status: 404 };
        await db.updateTable('DeletedContent').set({ is_deleted: 0 }).where('id', '=', deletedId).execute();
        await restoreFlipped();
    }
    else if (entry.action === 'ban') {
        await db.updateTable('GardenBuxBans').set({ lifted_at: now(), lifted_by: GARDENBUX_ADMIN_ID }).where('id', '=', Number(detail.banId) || 0).execute();
    }
    else if (entry.action === 'permaban') {
        if (target && !detail.wasPermabanned)
            await setAccountSwitch(target, 'is_permabanned', false);
    }
    else {
        return { error: 'This action cannot be undone.', status: 400 };
    }
    await db.updateTable('GardenBuxAdminLog').set({ undone_at: now(), undone_by: GARDENBUX_ADMIN_ID }).where('id', '=', logId).execute();
    const undoId = await logAdmin(GARDENBUX_ADMIN_ID, 'undo', { postId, targetUserId: target, undoOf: logId, detail: { undid: entry.action } });
    noteGardenBux(`undo_${entry.action.replace('-', '_')}`);
    return { undone: entry.action, logId: undoId };
}
router.post('/api/gardenbux/admin-log/:id/undo', requireAuth, async (req, res) => {
    try {
        if (!adminOnly(req, res))
            return;
        const logId = asId(req.params.id);
        if (!logId)
            return res.status(400).json({ error: 'Which action?' });
        const result = await undoAdminAction(logId);
        if ('error' in result)
            return res.status(result.status || 400).json({ error: result.error });
        res.json(result);
    }
    catch (error) {
        console.error('[GARDENBUX] undo failed:', error);
        res.status(500).json({ error: 'Could not undo that' });
    }
});
export default router;
//# sourceMappingURL=gardenbux.js.map