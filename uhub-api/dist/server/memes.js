import { Router } from 'express';
import { memeDb as db } from './meme-db.js';
import { sql } from 'kysely';
import { requireAuth, readTokenUser } from './auth-middleware.js';
import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { parseMemeUpload, storeMemeUpload, memeFileLimit, MAX_MEME_FILE_SIZE, MEME_EXTENSIONS, UNLIMITED_MEME_USER_ID } from './meme-upload.js';
import { InvalidMediaError, sanitizeUploadedMedia } from './media-sanitizer.js';
import { validateInput } from './input-validation.js';
import { pictureAssetUrl, queuePictureAsset, removePictureAsset } from './picture-assets.js';
import { notifyFollowers } from './umimail.js'; // 13.058 (Salem N): umiMail notices to followers
import { voteLevel } from './community-votes.js';
import { autoReport } from './community.js';
import { keptByAdmin, softDelete } from './soft-delete.js';
const router = Router();
const validText = (value) => value == null || (typeof value === 'string' && validateInput(value));
const validPostCaption = (title, description, titleOptional = false) => (titleOptional || (typeof title === 'string' && !!title.trim())) && validText(title) && validText(description);
async function sanitizeCommentImage(image) {
    if (!image)
        return null;
    const match = /^data:image\/(jpeg|png|gif);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
    if (!match || match[2].length % 4 !== 0)
        throw new InvalidMediaError('Unsupported comment image');
    const bytes = Buffer.from(match[2], 'base64');
    if (!bytes.length || bytes.toString('base64') !== match[2])
        throw new InvalidMediaError('Invalid comment image');
    const directory = path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'uploads', 'memes');
    await fs.mkdir(directory, { recursive: true });
    const staging = await fs.mkdtemp(path.join(directory, '.comment-'));
    try {
        const source = path.join(staging, 'source');
        const sanitized = await sanitizeUploadedMedia(source, `.${match[1] === 'jpeg' ? 'jpg' : match[1]}`, bytes);
        // Quest 8: comment pictures are saved as files (never as base64 text inside the database).
        const fileName = `${randomUUID()}.${match[1] === 'jpeg' ? 'jpg' : match[1]}`;
        await fs.copyFile(sanitized, path.join(directory, fileName));
        queuePictureAsset(`memes/${fileName}`);
        return `/api/uploads/memes/${fileName}`;
    }
    finally {
        await fs.rm(staging, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
            .catch(error => console.error('[MEME API] Comment image staging cleanup failed:', error));
    }
}
async function deleteMemePost(postId, ownerId) {
    const images = await db.transaction().execute(async (trx) => {
        let query = trx.selectFrom('MemeImplementation001Posts').select('id').where('id', '=', postId);
        if (ownerId !== undefined)
            query = query.where('user_id', '=', ownerId);
        if (!await query.executeTakeFirst())
            return null;
        const images = await trx.selectFrom('MemeImplementation001Images').select('image_url')
            .where('post_id', '=', postId).execute();
        await trx.deleteFrom('MemeImplementation001Posts').where('id', '=', postId).execute();
        return images;
    });
    if (!images)
        return false;
    const directory = path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'uploads', 'memes');
    await Promise.all(images.map(async ({ image_url }) => {
        const match = /^\/api\/uploads\/memes\/([0-9a-f-]{36}\.(?:mp4|gif|jpe?g|png))$/.exec(image_url);
        if (!match)
            return;
        await fs.rm(path.join(directory, match[1]), { force: true })
            .catch(error => console.error('[MEME API] Deleted post media cleanup failed:', error));
        await removePictureAsset(image_url);
    }));
    return true;
}
// ==========================================
// POSTS ROUTES
// ==========================================
// ==========================================
// FEED (Quest 2, 2026-12-12)
// ==========================================
// Each MemeBox asks for a small batch (10 posts by default, at most 20) instead of 100 posts with every picture inside.
// Pictures come as small WebP addresses (images) plus the originals (original_images) for click-to-original.
// Comments are NOT included (only comment_count); the MemeBox loads them when the comments panel opens.
// When a MemeBox reaches the end of its batch it asks for another one, passing ?exclude=<ids it already has>,
// so it keeps rotating through different posts. Every detail is read with one query per batch, never one per post.
const FEED_DEFAULT = 10;
const FEED_MAX = 20;
function readUserId(req) {
    return readTokenUser(req.cookies?.token)?.userId ?? null; // Quest 24: shared login check
}
function readFeedQuery(req) {
    const limit = Math.min(FEED_MAX, Math.max(1, parseInt(String(req.query.limit || FEED_DEFAULT), 10) || FEED_DEFAULT));
    const exclude = String(req.query.exclude || '')
        .split(',')
        .map((value) => parseInt(value, 10))
        .filter((value) => Number.isInteger(value) && value > 0)
        .slice(0, 500);
    return { limit, exclude };
}
async function withPostDetails(posts, userId) {
    if (!posts.length)
        return [];
    const ids = posts.map((post) => post.id);
    const userIds = [...new Set(posts.map((post) => post.user_id))];
    const [images, authors, favorites, counts] = await Promise.all([
        db.selectFrom('MemeImplementation001Images').select(['post_id', 'image_url'])
            .where('post_id', 'in', ids).orderBy('post_id').orderBy('display_order', 'asc').execute(),
        db.withSchema('accounts').selectFrom('users').select(['id', 'username']).where('id', 'in', userIds).execute(),
        userId
            ? db.selectFrom('MemeImplementation001Favorites').select('post_id').where('user_id', '=', userId).where('post_id', 'in', ids).execute()
            : Promise.resolve([]),
        sql `SELECT c.post_id AS post_id, COUNT(*) AS n
      FROM MemeImplementation001Comments c JOIN accounts.users u ON u.id = c.user_id
      WHERE c.post_id IN (${sql.join(ids)}) GROUP BY c.post_id`.execute(db),
    ]);
    const imagesByPost = new Map();
    for (const image of images) {
        if (!imagesByPost.has(image.post_id))
            imagesByPost.set(image.post_id, []);
        imagesByPost.get(image.post_id).push(image.image_url);
    }
    const usernames = new Map(authors.map((author) => [author.id, author.username]));
    const favoriteIds = new Set(favorites.map((favorite) => favorite.post_id));
    const commentCounts = new Map(counts.rows.map((row) => [row.post_id, Number(row.n)]));
    return posts.map((post) => {
        const originals = imagesByPost.get(post.id) || [];
        return {
            ...post,
            images: originals.map((url) => pictureAssetUrl(url)),
            original_images: originals,
            username: usernames.get(post.user_id) || 'Anonymous',
            isFavorited: favoriteIds.has(post.id),
            comment_count: commentCounts.get(post.id) || 0,
        };
    });
}
// 22.057 (app review: Apple 1.2 / Google Play user content): a member who blocked someone no longer sees that person's MemeBox posts.
// blocked_users lives in the accounts database, which the MemeBox connection has attached as `accounts`.
function hideBlockedAuthors(query, viewerId) {
    if (!viewerId)
        return query;
    return query.where(sql `user_id NOT IN (SELECT blocked_id FROM accounts.blocked_users WHERE blocker_id = ${viewerId})`);
}
router.get('/api/memes/posts/viral', async (req, res) => {
    try {
        const userId = readUserId(req);
        const { limit, exclude } = readFeedQuery(req);
        let query = hideBlockedAuthors(db.selectFrom('MemeImplementation001Posts').selectAll().where('upvotes', '>=', 5), userId);
        if (exclude.length)
            query = query.where('id', 'not in', exclude);
        const posts = await query.orderBy(sql `random()`).limit(limit).execute();
        res.json(await withPostDetails(posts, userId));
    }
    catch (error) {
        console.error('[MEME API] Error fetching viral posts:', error);
        res.status(500).json({ error: 'Failed to fetch posts' });
    }
});
router.get('/api/memes/posts/user-submitted', async (req, res) => {
    try {
        const userId = readUserId(req);
        const { limit, exclude } = readFeedQuery(req);
        let query = db.selectFrom('MemeImplementation001Posts').selectAll()
            .where('upvotes', '<', 5)
            .where('downvotes', '<', 10);
        query = hideBlockedAuthors(query, userId);
        if (exclude.length)
            query = query.where('id', 'not in', exclude);
        // First batch: the newest user posts (so a fresh upload shows up). Later batches rotate through the rest at random.
        const posts = await (exclude.length ? query.orderBy(sql `random()`) : query.orderBy('created_at', 'desc')).limit(limit).execute();
        res.json(await withPostDetails(posts, userId));
    }
    catch (error) {
        console.error('[MEME API] Error fetching user-submitted posts:', error);
        res.status(500).json({ error: 'Failed to fetch posts' });
    }
});
// Paginated list of a specific user's MemeBox posts, newest first (used by the profile modal's "Recent Posts & Episodes" section).
router.get('/api/memes/posts/by-user/:userId', async (req, res) => {
    try {
        const userId = parseInt(String(req.params.userId), 10);
        const offset = parseInt(req.query.offset || '0', 10);
        const limit = parseInt(req.query.limit || '3', 10);
        if (!Number.isFinite(userId)) {
            return res.status(400).json({ error: 'Invalid userId' });
        }
        const { count } = await db
            .selectFrom('MemeImplementation001Posts')
            .select(db.fn.countAll().as('count'))
            .where('user_id', '=', userId)
            .executeTakeFirstOrThrow();
        const posts = await db
            .selectFrom('MemeImplementation001Posts')
            .selectAll()
            .where('user_id', '=', userId)
            .orderBy('created_at', 'desc')
            .limit(limit)
            .offset(offset)
            .execute();
        const postsWithImages = await withPostDetails(posts, readUserId(req));
        res.json({ posts: postsWithImages, total: Number(count) });
    }
    catch (error) {
        console.error('[MEME API] Error fetching posts by user:', error);
        res.status(500).json({ error: 'Failed to fetch posts' });
    }
});
// 22.052 (Salem): one post in the feed's own shape, for a shared link (?uhubmeme=<id>): the MemeBox starts on it. Public, like the feeds.
// A removed post (moved into DeletedContent) is simply not here any more: 404.
router.get('/api/memes/posts/shared/:id', async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0)
            return res.status(400).json({ error: 'Invalid post' });
        const post = await db.selectFrom('MemeImplementation001Posts').selectAll().where('id', '=', id).executeTakeFirst();
        if (!post)
            return res.status(404).json({ error: 'That MemeBox post was removed.' });
        const [shown] = await withPostDetails([post], readUserId(req));
        res.set('Cache-Control', 'no-store, private').json({ post: shown });
    }
    catch (error) {
        console.error('[MEME API] Error fetching a shared post:', error);
        res.status(500).json({ error: 'Failed to fetch post' });
    }
});
// Get post with all images
router.get('/api/memes/posts/:id', async (req, res) => {
    try {
        const { id } = req.params;
        console.log('[MEME API] Fetching post', id);
        const post = await db
            .selectFrom('MemeImplementation001Posts')
            .selectAll()
            .where('id', '=', parseInt(id))
            .executeTakeFirst();
        if (!post) {
            return res.status(404).json({ error: 'Post not found' });
        }
        const images = await db
            .selectFrom('MemeImplementation001Images')
            .selectAll()
            .where('post_id', '=', post.id)
            .orderBy('display_order', 'asc')
            .execute();
        res.json({ ...post, images: images.map((image) => ({ ...image, display_url: pictureAssetUrl(image.image_url) })) });
    }
    catch (error) {
        console.error('[MEME API] Error fetching post:', error);
        res.status(500).json({ error: 'Failed to fetch post' });
    }
});
/** One MemeBox post with its pictures, in one transaction. User 3's posts start with 6–12 bonus upvotes (as before). */
async function insertPost(userId, title, description, images) {
    const initialUpvotes = userId === 3 ? Math.floor(Math.random() * 7) + 6 : 0; // ✅ user_id=3 bonus: 6 to 12 initial upvotes
    const postId = await db.transaction().execute(async (trx) => {
        const postResult = await trx.insertInto('MemeImplementation001Posts')
            .values({ user_id: userId, title, description, upvotes: initialUpvotes, downvotes: 0 })
            .executeTakeFirstOrThrow();
        const postId = Number(postResult.insertId);
        for (let i = 0; i < images.length; i++) {
            await trx.insertInto('MemeImplementation001Images')
                .values({ post_id: postId, image_url: images[i], title: null, description: null, display_order: i })
                .execute();
        }
        return postId;
    });
    for (const image of images)
        queuePictureAsset(image);
    return postId;
}
// ==========================================
// USER 3'S BIG UPLOADS (README 13.046)
// ==========================================
// Salem: "If user 3 adds more than 20 images per entry. Divide them up into posts of 20 images each with title of a period ... And no
// description ... (waits 5min; then) goes up as one post". Everything is cleaned and stored first; the queue only holds the addresses,
// so a restart loses nothing. At most one queued post goes up per 5 minutes (also after the API was down for a while).
export const BIG_UPLOAD_CHUNK = 20;
export const BIG_UPLOAD_GAP_MS = 5 * 60000;
const BIG_UPLOAD_TITLE = '.';
async function queueBigUpload(userId, chunks) {
    return db.transaction().execute(async (trx) => {
        const last = await trx.selectFrom('MemeBoxPostQueue').select(eb => eb.fn.max('publish_at').as('at')).where('post_id', 'is', null).where('error', 'is', null).executeTakeFirst();
        const start = last?.at ? Math.max(Date.now(), Number(last.at) + BIG_UPLOAD_GAP_MS) : Date.now();
        for (let i = 0; i < chunks.length; i++) {
            await trx.insertInto('MemeBoxPostQueue').values({
                user_id: userId, title: BIG_UPLOAD_TITLE, description: null, images: JSON.stringify(chunks[i]),
                publish_at: start + i * BIG_UPLOAD_GAP_MS, post_id: null, published_at: null, error: null,
            }).execute();
        }
        return start;
    });
}
let publishing = false;
const queueFailures = new Map();
/** Posts the next due queued post, if the last one went up at least 5 minutes ago. */
export async function publishDueQueuedPost(now = Date.now()) {
    if (publishing || !db)
        return null;
    publishing = true;
    let item;
    try {
        const last = await db.selectFrom('MemeBoxPostQueue').select(eb => eb.fn.max('published_at').as('at')).executeTakeFirst();
        if (last?.at && now - Number(last.at) < BIG_UPLOAD_GAP_MS - 5000)
            return null;
        item = await db.selectFrom('MemeBoxPostQueue').select(['id', 'user_id', 'title', 'description', 'images'])
            .where('post_id', 'is', null).where('error', 'is', null).where('publish_at', '<=', now + 5000).orderBy('publish_at').orderBy('id').limit(1).executeTakeFirst();
        if (!item)
            return null;
        const directory = path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'uploads', 'memes');
        const wanted = JSON.parse(item.images);
        const images = [];
        for (const url of wanted) {
            const name = /^\/api\/uploads\/memes\/([0-9a-f-]{36}\.(?:mp4|gif|jpe?g|png))$/.exec(url)?.[1];
            if (name && await fs.stat(path.join(directory, name)).then(() => true, () => false))
                images.push(url);
        }
        if (!images.length) {
            await db.updateTable('MemeBoxPostQueue').set({ error: 'its files are gone', published_at: Date.now() }).where('id', '=', item.id).execute();
            return null;
        }
        const postId = await insertPost(item.user_id, item.title, item.description, images);
        await db.updateTable('MemeBoxPostQueue').set({ post_id: postId, published_at: Date.now() }).where('id', '=', item.id).execute();
        console.log('[MEME API] Queued post', item.id, 'went up as post', postId, 'with', images.length, 'files');
        return { postId, images };
    }
    catch (error) {
        if (item) {
            const fails = (queueFailures.get(item.id) || 0) + 1;
            queueFailures.set(item.id, fails);
            if (fails >= 5)
                await db.updateTable('MemeBoxPostQueue').set({ error: String(error.message || error).slice(0, 200) }).where('id', '=', item.id).execute().catch(() => undefined);
        }
        console.error('[MEME API] Queued post failed:', error);
        return null;
    }
    finally {
        publishing = false;
    }
}
/** Checks the queue every 20 seconds (index.ts starts it). */
export function startMemePostQueue() {
    setInterval(() => { void publishDueQueuedPost(); }, 20000).unref();
}
// Create new post (with images)
router.post('/api/memes/posts', requireAuth, parseMemeUpload, async (req, res) => {
    const savedPaths = [];
    try {
        const { title, description } = req.body || {};
        const userId = req.user.userId;
        const files = req.memeUploads || [];
        if (!validPostCaption(title, description, userId === 3)) {
            return res.status(400).json({ error: userId === 3
                    ? 'A valid optional title and description are required'
                    : 'A nonempty title and valid optional description are required' });
        }
        const fileLimit = memeFileLimit(userId); // README 13.045: no limit for user id 3
        if (!files.length || files.length > fileLimit) {
            return res.status(400).json({ error: fileLimit === Infinity ? 'Select at least one media entry using the media field' : `Select between 1 and ${fileLimit} media entries using the media field` });
        }
        for (const file of files) {
            // 22.051: members stop at 2 GB inside the upload reader already; user 3 has no cap (MAX_MEME_FILE_SIZE = Infinity).
            if (file.size > MAX_MEME_FILE_SIZE) {
                return res.status(413).json({ error: 'This file is too big.' }); // ~~'Each media entry must be 50GB or smaller'~~ (22.051)
            }
            if (!MEME_EXTENSIONS.has(path.extname(file.name).toLowerCase())) {
                return res.status(400).json({ error: 'Supported media: MP4, MOV, GIF, JPG, JPEG and PNG' });
            }
        }
        const directory = path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'uploads', 'memes');
        await fs.mkdir(directory, { recursive: true });
        const imagesToAdd = [];
        for (const file of files) {
            const extension = path.extname(file.name).toLowerCase();
            file.tempFilePath = await sanitizeUploadedMedia(file.tempFilePath, extension);
            // A .mov is rewrapped as .mp4 by sanitizeUploadedMedia (README 13.045); everything else keeps its extension.
            const filename = `${randomUUID()}${extension === '.mov' ? '.mp4' : extension}`;
            const destination = path.join(directory, filename);
            savedPaths.push(destination);
            await storeMemeUpload(file, destination);
            imagesToAdd.push(`/api/uploads/memes/${filename}`);
        }
        // README 13.046 (Salem): user 3's photo dumps of more than 20 files are stored now, then posted 20 at a time as "." posts with no
        // description, 5 minutes apart (MemeBoxPostQueue; the first one goes up straight away if nothing else is waiting).
        if (userId === UNLIMITED_MEME_USER_ID && imagesToAdd.length > BIG_UPLOAD_CHUNK) {
            const chunks = [];
            for (let i = 0; i < imagesToAdd.length; i += BIG_UPLOAD_CHUNK)
                chunks.push(imagesToAdd.slice(i, i + BIG_UPLOAD_CHUNK));
            const firstAt = await queueBigUpload(userId, chunks);
            savedPaths.length = 0; // the files now belong to the queue: never removed by the clean-up below
            const first = await publishDueQueuedPost();
            console.log('[MEME API] Big upload from user', userId, ':', imagesToAdd.length, 'files queued as', chunks.length, 'posts of up to', BIG_UPLOAD_CHUNK);
            return res.status(202).json({
                queued: chunks.length, files: imagesToAdd.length, firstAt, id: first?.postId ?? null, images: first?.images ?? [],
                message: `Saved ${imagesToAdd.length} files. They go up as ${chunks.length} posts of up to ${BIG_UPLOAD_CHUNK}, 5 minutes apart.`,
            });
        }
        const postId = await insertPost(userId, typeof title === 'string' ? title.trim() : '', description || null, imagesToAdd);
        console.log('[MEME API] ✅ Post created with ID', postId, 'with', imagesToAdd.length, 'images');
        void notifyFollowers(userId, 'MemeBox post', '', null); // 13.058
        res.status(201).json({ id: postId, images: imagesToAdd, message: 'Post created' });
    }
    catch (error) {
        await Promise.all(savedPaths.map(filename => fs.rm(filename, { force: true })
            .catch(cleanupError => console.error('[MEME API] Failed upload cleanup:', cleanupError))));
        console.error('[MEME API] Error creating post:', error);
        if (error instanceof InvalidMediaError) {
            return res.status(400).json({ error: 'Media must contain a valid MP4, MOV, GIF, JPG, JPEG or PNG file' });
        }
        res.status(500).json({ error: 'Failed to create post' });
    }
});
// Delete post (auto-triggered when downvotes >= 10)
router.delete('/api/memes/posts/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user?.userId;
        console.log('[MEME API] Deleting post', id);
        // Delete post (cascades to images, comments, votes)
        if (!await deleteMemePost(parseInt(id), userId)) {
            return res.status(404).json({ error: 'Post not found or not owned by you' });
        }
        res.json({ message: 'Post deleted' });
    }
    catch (error) {
        console.error('[MEME API] Error deleting post:', error);
        res.status(500).json({ error: 'Failed to delete post' });
    }
});
// Edit a post's title/description (owner only); marks the post as edited so the UI can show a "-edited" suffix.
router.put('/api/memes/posts/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user?.userId;
        const { title, description } = req.body || {};
        if (!validPostCaption(title, description)) {
            return res.status(400).json({ error: 'A nonempty title and valid optional description are required' });
        }
        const result = await db
            .updateTable('MemeImplementation001Posts')
            .set({ title: title.trim(), description: description || null, is_edited: 1 })
            .where('id', '=', parseInt(id))
            .where('user_id', '=', userId)
            .executeTakeFirst();
        if (!result.numUpdatedRows) {
            return res.status(404).json({ error: 'Post not found or not owned by you' });
        }
        res.json({ message: 'Post updated' });
    }
    catch (error) {
        console.error('[MEME API] Error editing post:', error);
        res.status(500).json({ error: 'Failed to edit post' });
    }
});
// ==========================================
// VOTING ROUTES
// ==========================================
// Upvote post
router.post('/api/memes/posts/:id/upvote', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user?.userId;
        const postId = parseInt(id);
        console.log('[MEME API] User', userId, 'upvoting post', postId);
        // Check if user already voted
        const existingVote = await db
            .selectFrom('MemeImplementation001PostVotes')
            .select(['id', 'vote_type'])
            .where('post_id', '=', postId)
            .where('user_id', '=', userId)
            .executeTakeFirst();
        if (existingVote) {
            if (existingVote.vote_type === 1) {
                // Remove upvote
                await db
                    .deleteFrom('MemeImplementation001PostVotes')
                    .where('post_id', '=', postId)
                    .where('user_id', '=', userId)
                    .execute();
                await db
                    .updateTable('MemeImplementation001Posts')
                    .set({ upvotes: sql `upvotes - 1` })
                    .where('id', '=', postId)
                    .execute();
            }
            else {
                // Change from downvote to upvote
                await db
                    .updateTable('MemeImplementation001PostVotes')
                    .set({ vote_type: 1 })
                    .where('post_id', '=', postId)
                    .where('user_id', '=', userId)
                    .execute();
                await db
                    .updateTable('MemeImplementation001Posts')
                    .set({
                    upvotes: sql `upvotes + 1`,
                    downvotes: sql `downvotes - 1`,
                })
                    .where('id', '=', postId)
                    .execute();
            }
        }
        else {
            // New upvote
            await db
                .insertInto('MemeImplementation001PostVotes')
                .values({ post_id: postId, user_id: userId, vote_type: 1 })
                .execute();
            await db
                .updateTable('MemeImplementation001Posts')
                .set({ upvotes: sql `upvotes + 1` })
                .where('id', '=', postId)
                .execute();
        }
        console.log('[MEME API] ✅ Upvote processed');
        res.json({ message: 'Upvote recorded' });
    }
    catch (error) {
        console.error('[MEME API] Error upvoting:', error);
        res.status(500).json({ error: 'Failed to upvote' });
    }
});
// Downvote post (with auto-delete at 10 downvotes)
router.post('/api/memes/posts/:id/downvote', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user?.userId;
        const postId = parseInt(id);
        console.log('[MEME API] User', userId, 'downvoting post', postId);
        // Check if user already voted
        const existingVote = await db
            .selectFrom('MemeImplementation001PostVotes')
            .select(['id', 'vote_type'])
            .where('post_id', '=', postId)
            .where('user_id', '=', userId)
            .executeTakeFirst();
        if (existingVote) {
            if (existingVote.vote_type === -1) {
                // Remove downvote
                await db
                    .deleteFrom('MemeImplementation001PostVotes')
                    .where('post_id', '=', postId)
                    .where('user_id', '=', userId)
                    .execute();
                await db
                    .updateTable('MemeImplementation001Posts')
                    .set({ downvotes: sql `downvotes - 1` })
                    .where('id', '=', postId)
                    .execute();
            }
            else {
                // Change from upvote to downvote
                await db
                    .updateTable('MemeImplementation001PostVotes')
                    .set({ vote_type: -1 })
                    .where('post_id', '=', postId)
                    .where('user_id', '=', userId)
                    .execute();
                await db
                    .updateTable('MemeImplementation001Posts')
                    .set({
                    downvotes: sql `downvotes + 1`,
                    upvotes: sql `upvotes - 1`,
                })
                    .where('id', '=', postId)
                    .execute();
            }
        }
        else {
            // New downvote
            await db
                .insertInto('MemeImplementation001PostVotes')
                .values({ post_id: postId, user_id: userId, vote_type: -1 })
                .execute();
            await db
                .updateTable('MemeImplementation001Posts')
                .set({ downvotes: sql `downvotes + 1` })
                .where('id', '=', postId)
                .execute();
        }
        // ~~Check if post should be auto-deleted (10+ downvotes)~~ (out of date, README 13.059, Salem B.2.5): MemeBox now follows the same
        // rule as UnionRadio/World Feed/chat (community-votes.ts): total 👎 − 👍 ≥ 5 hidden (one click shows it), ≥ 10 an automatic report
        // to the admins (once), ≥ 30 moved into DeletedContent (kept in the database; an admin can bring it back; never again after that).
        const post = await db
            .selectFrom('MemeImplementation001Posts')
            .select(['id', 'upvotes', 'downvotes', 'user_id', 'title', 'auto_reported'])
            .where('id', '=', postId)
            .executeTakeFirst();
        if (post) {
            const level = voteLevel(post.upvotes, post.downvotes);
            if (level === 'deleted' && !(await keptByAdmin('meme', postId))) {
                console.log('[MEME API] post', postId, 'moved to DeletedContent (total 30 or more 👎)');
                await softDelete('meme', postId, { reason: `members: ${post.downvotes} 👎, ${post.upvotes} 👍 (total 30 or more)`, title: post.title, ownerId: post.user_id });
                return res.json({ message: 'Downvoted. The post was removed by members (total 30 or more).', level, deleted: true });
            }
            if (level === 'reported' && !Number(post.auto_reported)) {
                await db.updateTable('MemeImplementation001Posts').set({ auto_reported: 1 }).where('id', '=', postId).execute();
                await autoReport('meme', post.user_id ?? null, { postId, content: post.title }, Number(post.upvotes) || 0, Number(post.downvotes) || 0);
            }
            console.log('[MEME API] ✅ Downvote processed');
            return res.json({ message: 'Downvote recorded', level, upvotes: post.upvotes, downvotes: post.downvotes });
        }
        console.log('[MEME API] ✅ Downvote processed');
        res.json({ message: 'Downvote recorded' });
    }
    catch (error) {
        console.error('[MEME API] Error downvoting:', error);
        res.status(500).json({ error: 'Failed to downvote' });
    }
});
// POST: Favorite/Unfavorite a post
router.post('/api/memes/posts/:id/favorite', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user?.userId;
        const postId = parseInt(id);
        console.log('[MEME API] User', userId, 'toggling favorite for post', postId);
        // Check if already favorited
        const existingFavorite = await db
            .selectFrom('MemeImplementation001Favorites')
            .select('id')
            .where('post_id', '=', postId)
            .where('user_id', '=', userId)
            .executeTakeFirst();
        let isFavorited = false;
        if (existingFavorite) {
            // Remove favorite
            await db
                .deleteFrom('MemeImplementation001Favorites')
                .where('post_id', '=', postId)
                .where('user_id', '=', userId)
                .execute();
            console.log(`[MEME API] ✅ Removed favorite: post ${postId}, user ${userId}`);
        }
        else {
            // Add favorite
            await db
                .insertInto('MemeImplementation001Favorites')
                .values({
                post_id: postId,
                user_id: userId,
            })
                .execute();
            isFavorited = true;
            console.log(`[MEME API] ✅ Added favorite: post ${postId}, user ${userId}`);
        }
        res.status(200).json({ isFavorited });
    }
    catch (error) {
        console.error('[MEME API] Error toggling favorite:', error);
        res.status(500).json({ error: 'Failed to toggle favorite' });
    }
});
// ==========================================
// COMMENTS ROUTES
// ==========================================
// Get all comments for a post
router.get('/api/memes/posts/:id/comments', async (req, res) => {
    try {
        const { id } = req.params;
        console.log('[MEME API] Fetching comments for post', id);
        // ✅ NEW: Extract userId from token if logged in
        const userId = readTokenUser(req.cookies?.token)?.userId ?? null; // Quest 24: shared login check
        const comments = await db
            .selectFrom('MemeImplementation001Comments')
            .innerJoin(sql `accounts.users`.as('users'), 'MemeImplementation001Comments.user_id', 'users.id')
            .select([
            'MemeImplementation001Comments.id',
            'MemeImplementation001Comments.post_id',
            'MemeImplementation001Comments.user_id',
            'MemeImplementation001Comments.title',
            'MemeImplementation001Comments.description',
            'MemeImplementation001Comments.image_url',
            'MemeImplementation001Comments.upvotes',
            'MemeImplementation001Comments.downvotes',
            'MemeImplementation001Comments.created_at',
            'MemeImplementation001Comments.is_deleted',
            'users.username',
        ])
            .where('MemeImplementation001Comments.post_id', '=', parseInt(id))
            .orderBy('MemeImplementation001Comments.upvotes', 'desc')
            .orderBy('MemeImplementation001Comments.created_at', 'desc')
            .execute();
        // The viewer's votes on these comments, read with one query (not one per comment).
        const votes = userId && comments.length
            ? await db.selectFrom('MemeImplementation001CommentVotes').select(['comment_id', 'vote_type'])
                .where('user_id', '=', userId).where('comment_id', 'in', comments.map((comment) => comment.id)).execute()
            : [];
        const voteByComment = new Map(votes.map((vote) => [vote.comment_id, vote.vote_type]));
        const commentsWithUserVote = comments.map((comment) => ({
            ...comment,
            image_url: pictureAssetUrl(comment.image_url) ?? null,
            original_image_url: comment.image_url,
            userVote: voteByComment.get(comment.id) ?? null,
        }));
        res.json(commentsWithUserVote);
    }
    catch (error) {
        console.error('[MEME API] Error fetching comments:', error);
        res.status(500).json({ error: 'Failed to fetch comments' });
    }
});
// Add comment to post
router.post('/api/memes/posts/:id/comments', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const { title, description, image } = req.body || {};
        const userId = req.user?.userId;
        if (!validText(title) || !validText(description) || !validText(image)) {
            return res.status(400).json({ error: 'Invalid comment text or image' });
        }
        if ((!title || !title.trim()) && (!description || !description.trim())) {
            return res.status(400).json({ error: 'Title or description required' });
        }
        if (!await db.selectFrom('MemeImplementation001Posts').select('id').where('id', '=', parseInt(id)).executeTakeFirst()) {
            return res.status(404).json({ error: 'Post not found' });
        }
        const sanitizedImage = await sanitizeCommentImage(image);
        console.log('[MEME API] Creating comment for post', id, 'by user', userId);
        const result = await db
            .insertInto('MemeImplementation001Comments')
            .values({
            post_id: parseInt(id),
            user_id: userId,
            title: title?.trim() || null,
            description: description?.trim() || null,
            image_url: sanitizedImage,
            upvotes: 0,
            downvotes: 0,
        })
            .returning('id')
            .executeTakeFirstOrThrow();
        const commentId = result.id;
        console.log('[MEME API] ✅ Comment created with ID', commentId);
        res.status(201).json({
            id: commentId,
            title: title?.trim() || null,
            description: description?.trim() || null,
            image_url: sanitizedImage,
            message: 'Comment added'
        });
    }
    catch (error) {
        console.error('[MEME API] Error adding comment:', error);
        if (error instanceof InvalidMediaError) {
            return res.status(400).json({ error: 'Comment image must contain a valid JPEG, PNG or GIF image' });
        }
        res.status(500).json({ error: 'Failed to add comment' });
    }
});
// Delete comment
router.delete('/api/memes/comments/:id', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user?.userId;
        console.log('[MEME API] Deleting comment', id);
        const result = await db
            .deleteFrom('MemeImplementation001Comments')
            .where('id', '=', parseInt(id))
            .where('user_id', '=', userId)
            .executeTakeFirst();
        if (!result.numDeletedRows) {
            return res.status(404).json({ error: 'Comment not found or not owned by you' });
        }
        res.json({ message: 'Comment deleted' });
    }
    catch (error) {
        console.error('[MEME API] Error deleting comment:', error);
        res.status(500).json({ error: 'Failed to delete comment' });
    }
});
// Mark comment as deleted (soft delete - keeps data for admins)
router.post('/api/memes/comments/:id/delete', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user?.userId;
        console.log('[MEME API] Soft-deleting comment', id, 'by user', userId);
        // Check if user owns this comment
        const comment = await db
            .selectFrom('MemeImplementation001Comments')
            .select(['id', 'user_id'])
            .where('id', '=', parseInt(id))
            .executeTakeFirst();
        if (!comment) {
            return res.status(404).json({ error: 'Comment not found' });
        }
        if (comment.user_id !== userId) {
            return res.status(403).json({ error: 'Can only delete your own comments' });
        }
        // Soft delete: mark as deleted and clear description
        await db
            .updateTable('MemeImplementation001Comments')
            .set({
            is_deleted: 1,
            description: null,
            title: null,
            image_url: null,
        })
            .where('id', '=', parseInt(id))
            .execute();
        console.log('[MEME API] ✅ Comment soft-deleted:', id);
        res.status(200).json({ message: 'Comment deleted' });
    }
    catch (error) {
        console.error('[MEME API] Error deleting comment:', error);
        res.status(500).json({ error: 'Failed to delete comment' });
    }
});
// Upvote comment
router.post('/api/memes/comments/:id/upvote', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user?.userId;
        const commentId = parseInt(id);
        console.log('[MEME API] User', userId, 'upvoting comment', commentId);
        const existingVote = await db
            .selectFrom('MemeImplementation001CommentVotes')
            .select(['id', 'vote_type'])
            .where('comment_id', '=', commentId)
            .where('user_id', '=', userId)
            .executeTakeFirst();
        if (existingVote) {
            if (existingVote.vote_type === 1) {
                await db
                    .deleteFrom('MemeImplementation001CommentVotes')
                    .where('comment_id', '=', commentId)
                    .where('user_id', '=', userId)
                    .execute();
                await db
                    .updateTable('MemeImplementation001Comments')
                    .set({ upvotes: sql `upvotes - 1` })
                    .where('id', '=', commentId)
                    .execute();
            }
            else {
                await db
                    .updateTable('MemeImplementation001CommentVotes')
                    .set({ vote_type: 1 })
                    .where('comment_id', '=', commentId)
                    .where('user_id', '=', userId)
                    .execute();
                await db
                    .updateTable('MemeImplementation001Comments')
                    .set({
                    upvotes: sql `upvotes + 1`,
                    downvotes: sql `downvotes - 1`,
                })
                    .where('id', '=', commentId)
                    .execute();
            }
        }
        else {
            await db
                .insertInto('MemeImplementation001CommentVotes')
                .values({ comment_id: commentId, user_id: userId, vote_type: 1 })
                .execute();
            await db
                .updateTable('MemeImplementation001Comments')
                .set({ upvotes: sql `upvotes + 1` })
                .where('id', '=', commentId)
                .execute();
        }
        console.log('[MEME API] ✅ Comment upvote processed');
        res.json({ message: 'Comment upvoted' });
    }
    catch (error) {
        console.error('[MEME API] Error upvoting comment:', error);
        res.status(500).json({ error: 'Failed to upvote comment' });
    }
});
// ✅ NEW: Downvote comment
router.post('/api/memes/comments/:id/downvote', requireAuth, async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user?.userId;
        const commentId = parseInt(id);
        console.log('[MEME API] User', userId, 'downvoting comment', commentId);
        const existingVote = await db
            .selectFrom('MemeImplementation001CommentVotes')
            .select(['id', 'vote_type'])
            .where('comment_id', '=', commentId)
            .where('user_id', '=', userId)
            .executeTakeFirst();
        if (existingVote) {
            if (existingVote.vote_type === -1) {
                // Remove downvote
                await db
                    .deleteFrom('MemeImplementation001CommentVotes')
                    .where('comment_id', '=', commentId)
                    .where('user_id', '=', userId)
                    .execute();
                await db
                    .updateTable('MemeImplementation001Comments')
                    .set({ downvotes: sql `downvotes - 1` })
                    .where('id', '=', commentId)
                    .execute();
            }
            else {
                // Change from upvote to downvote
                await db
                    .updateTable('MemeImplementation001CommentVotes')
                    .set({ vote_type: -1 })
                    .where('comment_id', '=', commentId)
                    .where('user_id', '=', userId)
                    .execute();
                await db
                    .updateTable('MemeImplementation001Comments')
                    .set({
                    downvotes: sql `downvotes + 1`,
                    upvotes: sql `upvotes - 1`,
                })
                    .where('id', '=', commentId)
                    .execute();
            }
        }
        else {
            // New downvote
            await db
                .insertInto('MemeImplementation001CommentVotes')
                .values({ comment_id: commentId, user_id: userId, vote_type: -1 })
                .execute();
            await db
                .updateTable('MemeImplementation001Comments')
                .set({ downvotes: sql `downvotes + 1` })
                .where('id', '=', commentId)
                .execute();
        }
        console.log('[MEME API] ✅ Comment downvote processed');
        res.json({ message: 'Comment downvoted' });
    }
    catch (error) {
        console.error('[MEME API] Error downvoting comment:', error);
        res.status(500).json({ error: 'Failed to downvote comment' });
    }
});
export default router;
//# sourceMappingURL=memes.js.map