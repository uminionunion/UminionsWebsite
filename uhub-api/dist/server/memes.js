import { Router } from 'express';
import { memeDb as db } from './meme-db.js';
import { sql } from 'kysely';
import { requireAuth, readTokenUser } from './auth-middleware.js';
import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { parseMemeUpload, storeMemeUpload, MAX_MEME_FILES, MAX_MEME_FILE_SIZE, MEME_EXTENSIONS } from './meme-upload.js';
import { InvalidMediaError, sanitizeUploadedMedia } from './media-sanitizer.js';
import { validateInput } from './input-validation.js';
import { pictureAssetUrl, queuePictureAsset, removePictureAsset } from './picture-assets.js';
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
router.get('/api/memes/posts/viral', async (req, res) => {
    try {
        const userId = readUserId(req);
        const { limit, exclude } = readFeedQuery(req);
        let query = db.selectFrom('MemeImplementation001Posts').selectAll().where('upvotes', '>=', 5);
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
        if (!files.length || files.length > MAX_MEME_FILES) {
            return res.status(400).json({ error: 'Select between 1 and 10 media entries using the media field' });
        }
        for (const file of files) {
            if (file.size > MAX_MEME_FILE_SIZE) {
                return res.status(413).json({ error: 'Each media entry must be 50GB or smaller' });
            }
            if (!MEME_EXTENSIONS.has(path.extname(file.name).toLowerCase())) {
                return res.status(400).json({ error: 'Supported media: MP4, GIF, JPG, JPEG and PNG' });
            }
        }
        const directory = path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'uploads', 'memes');
        await fs.mkdir(directory, { recursive: true });
        const imagesToAdd = [];
        for (const file of files) {
            const extension = path.extname(file.name).toLowerCase();
            file.tempFilePath = await sanitizeUploadedMedia(file.tempFilePath, extension);
            const filename = `${randomUUID()}${extension}`;
            const destination = path.join(directory, filename);
            savedPaths.push(destination);
            await storeMemeUpload(file, destination);
            imagesToAdd.push(`/api/uploads/memes/${filename}`);
        }
        // ✅ NEW: Calculate bonus upvotes for user_id=3
        let initialUpvotes = 0;
        if (userId === 3) {
            // Random number between 6 and 12
            initialUpvotes = Math.floor(Math.random() * 7) + 6;
            console.log('[MEME API] ⭐ USER_ID=3 BONUS: Adding', initialUpvotes, 'initial upvotes to post');
        }
        const postId = await db.transaction().execute(async (trx) => {
            const postResult = await trx
                .insertInto('MemeImplementation001Posts')
                .values({
                user_id: userId,
                title: typeof title === 'string' ? title.trim() : '',
                description: description || null,
                upvotes: initialUpvotes,
                downvotes: 0,
            })
                .executeTakeFirstOrThrow();
            const postId = Number(postResult.insertId);
            for (let i = 0; i < imagesToAdd.length; i++) {
                await trx
                    .insertInto('MemeImplementation001Images')
                    .values({
                    post_id: postId,
                    image_url: imagesToAdd[i],
                    title: null,
                    description: null,
                    display_order: i,
                })
                    .execute();
            }
            return postId;
        });
        for (const image of imagesToAdd)
            queuePictureAsset(image);
        console.log('[MEME API] ✅ Post created with ID', postId, 'with', imagesToAdd.length, 'images', initialUpvotes > 0 ? `and ${initialUpvotes} bonus upvotes` : '');
        res.status(201).json({ id: postId, images: imagesToAdd, message: 'Post created' });
    }
    catch (error) {
        await Promise.all(savedPaths.map(filename => fs.rm(filename, { force: true })
            .catch(cleanupError => console.error('[MEME API] Failed upload cleanup:', cleanupError))));
        console.error('[MEME API] Error creating post:', error);
        if (error instanceof InvalidMediaError) {
            return res.status(400).json({ error: 'Media must contain a valid MP4, GIF, JPG, JPEG or PNG file' });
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
        // Check if post should be auto-deleted (10+ downvotes)
        const post = await db
            .selectFrom('MemeImplementation001Posts')
            .select(['id', 'downvotes'])
            .where('id', '=', postId)
            .executeTakeFirst();
        if (post && post.downvotes >= 10) {
            console.log('[MEME API] ⚠️ Auto-deleting post', postId, 'due to 10+ downvotes');
            await deleteMemePost(postId);
            return res.json({ message: 'Downvoted. Post auto-deleted due to too many downvotes' });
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
