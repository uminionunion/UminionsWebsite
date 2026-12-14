// server/index.ts
import express from 'express';
import dotenv from 'dotenv';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import cookieParser from 'cookie-parser';
import fileUpload from 'express-fileupload';
import path from 'path';
import fs from 'fs';
import { authenticate } from './auth-middleware.js';
import { db, insertUnionNewsImage } from './db.js';
import memesRouter, { startMemePostQueue } from './memes.js';
import { startMemeBoxViewWriter } from './memebox-stats.js';
import socialPostsRouter from './social-posts.js';
import broadcastsRouter from './broadcasts.js';
import umiMatchRouter, { attachUmiMatchSockets } from './umimatch.js';
import millionPixelRouter from './million-pixel.js';
import userPhotosRouter from './user-photos.js';
import { validateRequestInput } from './input-validation.js';
import os from 'os';
import { installLagTrace } from './lag-trace.js';
import { installMonitor, monitorErrorHandler, monitorRouter, setMonitorMounts, startMonitor } from './monitor.js';
import { backfillPictureAssets } from './picture-assets.js';
dotenv.config();
const app = express();
// Quest 39: preview-only lag tracker. Does nothing unless UMINION_LAGTRACE=1 (set only in docker-compose.preview.yml).
installLagTrace(app);
// 13.044: site health. Times every request and keeps errors in the logs database (monitor.ts, monitor-db.ts).
installMonitor(app);
const server = http.createServer(app);
// Large streaming uploads may take longer than Node's default five-minute deadline.
server.requestTimeout = 0;
const io = new SocketIOServer(server, {
    cors: {
        origin: process.env.NODE_ENV === 'production'
            ? true
            : `http://localhost:${process.env.VITE_PORT || 3000}`,
        credentials: true,
    },
});
// Quest 23 (2026-12-12): the production debug patches (sanitizeStringRoute, patchMethodOn and the Router prototype
// patching) were removed. Every route is registered with a plain written path, so they never changed anything.
// Increase JSON payload limit for large image uploads (base64) HERE IS HOW TO UPGRADE HOW MUCH YOU ALLOW PPL TO UPLOAD IMAGES OR MP4S BYTES & SUCH!
// Videos convert to base64 at ~1.33x size, so 50MB video = 66.5MB base64
app.use(express.json({ limit: "50gb" }));
app.use(express.urlencoded({ limit: "50gb", extended: true }));
app.use(cookieParser());
const defaultUpload = fileUpload({
    createParentPath: true,
    // Quest 9 (2026-12-12): write uploads to temporary files instead of holding whole files in memory
    // (a big upload used to sit in the API's memory and slow everything down). Every route saves them with file.mv().
    useTempFiles: true,
    tempFileDir: path.join(os.tmpdir(), 'uhub-uploads'),
    limits: { fileSize: 50 * 1024 * 1024 * 1024 }, // 50GB
});
app.use((req, res, next) => {
    if (req.method === 'POST' && /^\/api\/(?:memes\/posts|user-photos|auth\/(?:profile-image|cover-image))\/?$/i.test(req.path))
        return next();
    return defaultUpload(req, res, next);
});
app.use(validateRequestInput);
// 13.047 (Salem): a PermaBanned account (users.is_permabanned = 1) is refused everywhere except ban status / log out (site-bans.ts).
const { refusePermabanned, siteBansRouter } = await import('./site-bans.js');
app.use(refusePermabanned);
app.use(siteBansRouter);
const [{ setupStaticServing }, authMod, friendsMod, { setupChat, chatPresence }, productsMod] = await Promise.all([
    import('./static-serve.js'),
    import('./auth.js'),
    import('./friends.js'),
    import('./chat.js'),
    import('./products.js'),
]);
// Quest 24 (2026-12-12): ~~a second copy of the login check lived here~~ (out of date); it is the shared one now.
const authMiddleware = authenticate;
app.post('/api/upload', authMiddleware, async (req, res) => {
    try {
        const uploadedFile = req.files?.file;
        const file = Array.isArray(uploadedFile) ? uploadedFile[0] : uploadedFile;
        if (!file)
            return res.status(400).json({ error: 'A file is required' });
        const uploadsDirectory = path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'uploads');
        fs.mkdirSync(uploadsDirectory, { recursive: true });
        const extension = path.extname(file.name).toLowerCase();
        const allowedExtensions = new Set(['.mp3', '.mp4', '.webm', '.wav', '.m4a', '.ogg', '.jpg', '.jpeg', '.png', '.gif']);
        if (!allowedExtensions.has(extension))
            return res.status(400).json({ error: 'Unsupported file type' });
        const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${extension}`;
        await file.mv(path.join(uploadsDirectory, fileName));
        res.status(201).json({ url: `/api/uploads/${fileName}`, name: file.name, mimeType: file.mimetype });
    }
    catch (error) {
        console.error('[UPLOAD] Failed to store file:', error);
        res.status(500).json({ error: 'File upload failed' });
    }
});
const authRouter = (authMod && authMod.default) ? authMod.default : authMod;
const friendsRouter = (friendsMod && friendsMod.default) ? friendsMod.default : friendsMod;
const productsRouter = (productsMod && productsMod.default) ? productsMod.default : productsMod;
app.use('/api/auth', authRouter);
app.use('/api/friends', friendsRouter);
app.use('/api/products', productsRouter);
// Register meme routes
app.use(memesRouter);
app.use(userPhotosRouter);
// Register social media posts + feed routes
app.use(socialPostsRouter);
// Register broadcast/episode routes
app.use(broadcastsRouter);
// Register UmiMatch routes
app.use(umiMatchRouter);
// Register Million-Pixel routes
app.use(millionPixelRouter);
// 13.044: site-health pages (top admin only) + the browser's anonymous beacon. Prefixes of the mounted routers, so the
// Endpoints page can list every endpoint by its full address.
setMonitorMounts([['/api/auth', authRouter], ['/api/friends', friendsRouter], ['/api/products', productsRouter]]);
app.use(monitorRouter(app));
// NEW: User lookup route (accessible to all, no auth required)
app.get('/api/users/by-username/:username', async (req, res) => {
    try {
        const { username } = req.params;
        if (!username) {
            res.status(400).json({ error: 'Username required' });
            return;
        }
        console.log(`[API] Fetching user by username: ${username}`);
        // Search for user by exact username
        let user = await db
            .selectFrom('users')
            .select(['id', 'username', 'profile_image_url', 'cover_photo_url'])
            .where('username', '=', username)
            .executeTakeFirst();
        // If not found and doesn't start with 'u', try adding 'u' prefix
        if (!user && !username.startsWith('u')) {
            const prefixedUsername = 'u' + username;
            user = await db
                .selectFrom('users')
                .select(['id', 'username', 'profile_image_url', 'cover_photo_url'])
                .where('username', '=', prefixedUsername)
                .executeTakeFirst();
        }
        if (!user) {
            console.log(`[API] User not found: ${username}`);
            res.status(404).json({ error: 'User not found' });
            return;
        }
        console.log(`[API] ✅ Found user: ${user.username} (ID: ${user.id})`);
        res.status(200).json(user);
    }
    catch (error) {
        console.error('[API] Error fetching user by username:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
// /api/broadcasts - Handles broadcast-related endpoints
app.post('/api/broadcasts/union-news-14/images/add', authMiddleware, async (req, res) => {
    try {
        if (!req.user?.userId) {
            res.status(401).json({ error: 'Not authenticated' });
            return;
        }
        // Check if user is high-high-high admin
        const user = await db
            .selectFrom('users')
            .select(['is_high_high_high_admin'])
            .where('id', '=', req.user.userId)
            .executeTakeFirst();
        if (!user || user.is_high_high_high_admin !== 1) {
            res.status(403).json({ error: 'Only high-high-high admins can add broadcast images' });
            return;
        }
        // Check if file was uploaded
        const files = req.files;
        if (!files || !files.image) {
            res.status(400).json({ error: 'No image file provided' });
            return;
        }
        const uploadedFile = files.image;
        const { title = '', description = '', clickUrl = '' } = req.body;
        // Validate file is an image
        if (!['image/jpeg', 'image/jpg', 'image/png'].includes(uploadedFile.mimetype)) {
            res.status(400).json({ error: 'Only JPG, JPEG, and PNG images are allowed' });
            return;
        }
        // Create broadcast-images directory if it doesn't exist
        const broadcastImagesDir = path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'broadcast-images');
        if (!fs.existsSync(broadcastImagesDir)) {
            fs.mkdirSync(broadcastImagesDir, { recursive: true });
            console.log(`[BROADCASTS] Created broadcast-images directory: ${broadcastImagesDir}`);
        }
        // Generate filename
        const fileName = `union-news-14-${Date.now()}.jpg`;
        const filePath = path.join(broadcastImagesDir, fileName);
        // Save file to disk
        await uploadedFile.mv(filePath);
        console.log(`[BROADCASTS] Image saved to disk: ${filePath}`);
        // Build the full URL path for serving
        const imageUrl = `/data/broadcast-images/${fileName}`;
        const imageId = insertUnionNewsImage({
            userId: req.user.userId,
            title: title || `Image ${Date.now()}`,
            imageUrl,
            clickUrl,
            description,
        });
        console.log(`[BROADCASTS] Image record created with ID: ${imageId}, URL: ${imageUrl}`);
        res.status(200).json({
            id: imageId,
            title: title || undefined,
            imageUrl: imageUrl,
            clickUrl: clickUrl || undefined,
            description: description || undefined,
        });
    }
    catch (error) {
        console.error('[BROADCASTS] Error adding image:', error);
        res.status(500).json({ error: 'Failed to add image to broadcast' });
    }
});
// GET - Retrieve all UnionNews14 broadcast images
app.get('/api/broadcasts/union-news-14/images', async (req, res) => {
    try {
        const images = await db
            .selectFrom('MainHubUpgradeV001ForBroadcasts')
            .select(['id', 'name', 'image_url', 'click_url', 'description', 'created_at', 'display_order'])
            .where('id', 'not in', db.selectFrom('ArchiveImagesForUnionNews14').select('image_id'))
            .orderBy('display_order', 'desc') // Changed: order by display_order DESC (newest first)
            .orderBy('id', 'desc')
            .execute();
        console.log(`[BROADCASTS] Fetched ${images.length} UnionNews14 images from database`);
        // Format for frontend
        const formattedImages = images.map(img => ({
            id: img.id,
            title: img.name || '',
            imageUrl: img.image_url || '',
            clickUrl: img.click_url || '',
            description: img.description || undefined,
        }));
        res.status(200).json(formattedImages);
    }
    catch (error) {
        console.error('[BROADCASTS] Error fetching images:', error);
        res.status(500).json({ error: 'Failed to fetch broadcast images' });
    }
});
// POST - Reorder image LEFT (swap with previous)
app.post('/api/broadcasts/union-news-14/images/:id/move-left', authMiddleware, async (req, res) => {
    try {
        if (!req.user?.userId) {
            res.status(401).json({ error: 'Not authenticated' });
            return;
        }
        // Check if user is high-high-high admin
        const user = await db
            .selectFrom('users')
            .select(['is_high_high_high_admin'])
            .where('id', '=', req.user.userId)
            .executeTakeFirst();
        if (!user || user.is_high_high_high_admin !== 1) {
            res.status(403).json({ error: 'Only high-high-high admins can reorder images' });
            return;
        }
        const imageId = parseInt(String(req.params.id), 10);
        if (isNaN(imageId)) {
            res.status(400).json({ error: 'Invalid image ID' });
            return;
        }
        // Get the image we're moving
        const currentImage = await db
            .selectFrom('MainHubUpgradeV001ForBroadcasts')
            .select(['id', 'display_order'])
            .where('id', '=', imageId)
            .where('id', 'not in', db.selectFrom('ArchiveImagesForUnionNews14').select('image_id'))
            .executeTakeFirst();
        if (!currentImage) {
            res.status(404).json({ error: 'Image not found' });
            return;
        }
        // Find the image with display_order one HIGHER (moves LEFT in desc-ordered carousel)
        const previousImage = await db
            .selectFrom('MainHubUpgradeV001ForBroadcasts')
            .select(['id', 'display_order'])
            .where('display_order', '>', currentImage.display_order) // ✅ FIXED: Look for HIGHER order
            .where('id', 'not in', db.selectFrom('ArchiveImagesForUnionNews14').select('image_id'))
            .orderBy('display_order', 'asc')
            .limit(1)
            .executeTakeFirst();
        if (!previousImage) {
            res.status(400).json({ error: 'Cannot move further left' });
            return;
        }
        // Swap their display_order values
        const tempOrder = currentImage.display_order;
        await db
            .updateTable('MainHubUpgradeV001ForBroadcasts')
            .set({ display_order: previousImage.display_order })
            .where('id', '=', currentImage.id)
            .execute();
        await db
            .updateTable('MainHubUpgradeV001ForBroadcasts')
            .set({ display_order: tempOrder })
            .where('id', '=', previousImage.id)
            .execute();
        console.log(`[BROADCASTS] Swapped image ${imageId} left with ${previousImage.id}`);
        res.status(200).json({ success: true, message: 'Image moved left' });
    }
    catch (error) {
        console.error('[BROADCASTS] Error moving image left:', error);
        res.status(500).json({ error: 'Failed to move image' });
    }
});
// POST - Reorder image RIGHT (swap with next)
app.post('/api/broadcasts/union-news-14/images/:id/move-right', authMiddleware, async (req, res) => {
    try {
        if (!req.user?.userId) {
            res.status(401).json({ error: 'Not authenticated' });
            return;
        }
        // Check if user is high-high-high admin
        const user = await db
            .selectFrom('users')
            .select(['is_high_high_high_admin'])
            .where('id', '=', req.user.userId)
            .executeTakeFirst();
        if (!user || user.is_high_high_high_admin !== 1) {
            res.status(403).json({ error: 'Only high-high-high admins can reorder images' });
            return;
        }
        const imageId = parseInt(String(req.params.id), 10);
        if (isNaN(imageId)) {
            res.status(400).json({ error: 'Invalid image ID' });
            return;
        }
        // Get the image we're moving
        const currentImage = await db
            .selectFrom('MainHubUpgradeV001ForBroadcasts')
            .select(['id', 'display_order'])
            .where('id', '=', imageId)
            .where('id', 'not in', db.selectFrom('ArchiveImagesForUnionNews14').select('image_id'))
            .executeTakeFirst();
        if (!currentImage) {
            res.status(404).json({ error: 'Image not found' });
            return;
        }
        // Find the image with display_order one LOWER (moves RIGHT in desc-ordered carousel)
        const nextImage = await db
            .selectFrom('MainHubUpgradeV001ForBroadcasts')
            .select(['id', 'display_order'])
            .where('display_order', '<', currentImage.display_order) // ✅ FIXED: Look for LOWER order
            .where('id', 'not in', db.selectFrom('ArchiveImagesForUnionNews14').select('image_id'))
            .orderBy('display_order', 'desc')
            .limit(1)
            .executeTakeFirst();
        if (!nextImage) {
            res.status(400).json({ error: 'Cannot move further right' });
            return;
        }
        // Swap their display_order values
        const tempOrder = currentImage.display_order;
        await db
            .updateTable('MainHubUpgradeV001ForBroadcasts')
            .set({ display_order: nextImage.display_order })
            .where('id', '=', currentImage.id)
            .execute();
        await db
            .updateTable('MainHubUpgradeV001ForBroadcasts')
            .set({ display_order: tempOrder })
            .where('id', '=', nextImage.id)
            .execute();
        console.log(`[BROADCASTS] Swapped image ${imageId} right with ${nextImage.id}`);
        res.status(200).json({ success: true, message: 'Image moved right' });
    }
    catch (error) {
        console.error('[BROADCASTS] Error moving image right:', error);
        res.status(500).json({ error: 'Failed to move image' });
    }
});
// Initialize Socket.IO chat functionality
setupChat(io);
// Quest 62 (README 13.040): UmiMatch messages, matches and unmatches are pushed live over the same connection.
attachUmiMatchSockets(io);
// 13.044: friends' direct messages and friend-request changes are pushed live to each member's own private room.
friendsMod.attachFriendSockets?.(io);
// 13.044: server samples every minute, site checks every 5 minutes, sizes hourly.
startMonitor(io, chatPresence);
// 13.046: user 3's big uploads go up 20 files at a time, 5 minutes apart; MemeBox views are written every 30 seconds.
startMemePostQueue();
startMemeBoxViewWriter();
function resolvePublicPath() {
    const candidates = [
        path.join(process.cwd(), 'dist', 'public'),
        path.join(process.cwd(), 'dist'),
        path.join(process.cwd(), 'public'),
        process.cwd(),
    ];
    for (const p of candidates) {
        try {
            const stat = fs.statSync(p);
            if (stat && stat.isDirectory()) {
                return p;
            }
        }
        catch {
            // ignore
        }
    }
    return process.cwd();
}
function logRegisteredRoutes() {
    try {
        const router = app._router;
        if (!router || !router.stack) {
            console.log('No router stack available');
            return;
        }
        console.log('--- Registered routes and middleware ---');
        router.stack.forEach((r) => {
            if (r.route && r.route.path) {
                const methods = Object.keys(r.route.methods).join(',').toUpperCase();
                console.log(`${methods} ${r.route.path}`);
            }
            else if (r.name === 'router' && r.regexp) {
                console.log(`Mounted router regexp: ${r.regexp}`);
            }
            else {
                console.log('Middleware:', r.name || r.handle?.name || r);
            }
        });
        console.log('----------------------------------------');
    }
    catch (err) {
        console.error('Route listing failed', err);
    }
}
// NEW: Check if rooms have any messages (for all users, logged in or not)
app.get('/api/chat/rooms-with-messages', async (req, res) => {
    try {
        // Get all rooms that have messages
        const roomsWithMessages = await db
            .selectFrom('messages')
            .select('room')
            .distinct()
            .execute();
        // Extract unique room names and convert to chatroom numbers
        const roomSet = new Set();
        roomsWithMessages.forEach(msg => {
            // Extract chatroom number from room name
            // Format: "SisterUnion001NewEngland-chatroom-1" -> number 1
            const match = msg.room.match(/SisterUnion(\d+)/);
            if (match) {
                const chatroomNum = parseInt(match[1], 10);
                roomSet.add(chatroomNum);
            }
        });
        console.log('[API] Rooms with messages:', Array.from(roomSet));
        res.status(200).json(Array.from(roomSet));
    }
    catch (error) {
        console.error('[API] Error fetching rooms with messages:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
// Chat unread status routes (authenticated users only)
app.get('/api/chat/unread-status', authMiddleware, async (req, res) => {
    try {
        if (!req.user?.userId) {
            res.status(401).json({ error: 'Not authenticated' });
            return;
        }
        const unreadStatus = await db
            .selectFrom('chatroom_unread_status')
            .where('user_id', '=', req.user.userId)
            .where('has_unread', '=', 1)
            .selectAll()
            .execute();
        res.status(200).json(unreadStatus);
    }
    catch (error) {
        console.error('[API] Error fetching unread status:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
app.post('/api/chat/mark-as-read', authMiddleware, async (req, res) => {
    try {
        if (!req.user?.userId) {
            res.status(401).json({ error: 'Not authenticated' });
            return;
        }
        const { chatroomNumber } = req.body;
        const sisterUnionNum = String(chatroomNumber).padStart(2, '0');
        const roomName = `SisterUnion${sisterUnionNum}-chatroom-1`;
        await db
            .updateTable('chatroom_unread_status')
            .set({ has_unread: 0 })
            .where('user_id', '=', req.user.userId)
            .where('chatroom_room_name', '=', roomName)
            .execute();
        res.status(200).json({ success: true });
    }
    catch (error) {
        console.error('[API] Error marking as read:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
app.post('/api/account/delete', authMiddleware, async (req, res) => {
    try {
        if (!req.user?.userId)
            return res.status(401).json({ error: 'Not authenticated' });
        const userId = req.user.userId;
        const [userRecord, socialPosts, broadcasts, episodes, messages, products, userStores, umiMatchProfile, umiMatchSwipes, umiMatchMessages] = await Promise.all([
            db.selectFrom('users').selectAll().where('id', '=', userId).executeTakeFirst(),
            db.selectFrom('SocialMediaPosts').selectAll().where('user_id', '=', userId).execute(),
            db.selectFrom('UserBroadcasts').selectAll().where('user_id', '=', userId).execute(),
            db.selectFrom('UserBroadcastEpisodes').selectAll().where('user_id', '=', userId).execute(),
            db.selectFrom('messages').selectAll().where('user_id', '=', userId).execute(),
            db.selectFrom('MainHubUpgradeV001ForProducts').selectAll().where('user_id', '=', userId).execute(),
            db.selectFrom('user_stores').selectAll().where('user_id', '=', userId).execute(),
            db.selectFrom('UmiMatchProfiles').selectAll().where('user_id', '=', userId).executeTakeFirst(),
            db.selectFrom('UmiMatchSwipes').selectAll().where(eb => eb.or([eb('user_id', '=', userId), eb('target_user_id', '=', userId)])).execute(),
            db.selectFrom('UmiMatchMessages').selectAll().where(eb => eb.or([eb('sender_id', '=', userId), eb('receiver_id', '=', userId)])).execute(),
        ]);
        await db.insertInto('DeletedUserAccounts').values({ user_id: userId, user_json: JSON.stringify({ user: userRecord || null, socialPosts, broadcasts, episodes, messages, products, userStores, umiMatchProfile, umiMatchSwipes, umiMatchMessages }) }).execute();
        await db.updateTable('users').set({ username: `deleted_user_${userId}`, email: null, phone_number: null, profile_image_url: null, cover_photo_url: null, password: '' }).where('id', '=', userId).execute();
        res.clearCookie('token');
        res.json({ success: true });
    }
    catch (error) {
        console.error('[ACCOUNT] Error deleting account:', error);
        res.status(500).json({ error: 'Failed to delete account' });
    }
});
export async function startServer(port) {
    try {
        if (process.env.NODE_ENV === 'production') {
            const publicPath = resolvePublicPath();
            console.log('Production static path resolved to:', publicPath);
            app.use(express.static(publicPath, { index: false }));
            // Quest 50: original pictures (opened on click) never change once stored, so browsers may keep them for 30 days.
            app.use('/data/originals', express.static(path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'originals'), {
                maxAge: '30d',
                setHeaders: response => { response.setHeader('X-Content-Type-Options', 'nosniff'); },
            }));
            // /data serves ONLY these picture folders (2026-12-12). It used to serve the whole data folder, databases included.
            // Never add a folder here that holds databases, backups or anything private.
            for (const folder of ['broadcast-images', 'profile-images', 'uploads']) {
                app.use(`/data/${folder}`, express.static(path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), folder), {
                    // Quest 5 (2026-12-12): UnionNews#14 pictures get a unique timestamped name, so browsers may keep them 7 days.
                    // Profile pictures can be replaced, so they keep the default (browser checks again each time).
                    ...(folder === 'broadcast-images' ? { maxAge: '7d' } : {}),
                    setHeaders: response => { response.setHeader('X-Content-Type-Options', 'nosniff'); },
                }));
            }
            app.use('/data', (_req, res) => { res.status(404).end(); });
            app.get(/.*/, (req, res, next) => {
                if (req.path.startsWith('/api/'))
                    return next();
                const indexFile = path.join(publicPath, 'index.html');
                if (!fs.existsSync(indexFile))
                    return res.status(404).send('Not Found');
                res.sendFile(indexFile, (err) => {
                    if (err)
                        next(err);
                });
            });
            try {
                setupStaticServing(app);
            }
            catch (err) {
                console.warn('setupStaticServing() threw an error (ignored):', err);
            }
        }
        app.use(monitorErrorHandler); // 13.044: keeps a thrown error's text for the logs, then Express answers as before
        server.listen(port, () => {
            console.log(`API Server running on port ${port}`);
            // Quests 8 + 45: make missing WebP copies of older uploaded pictures, one at a time, in the background.
            setTimeout(backfillPictureAssets, 5000);
        });
    }
    catch (err) {
        console.error('Failed to start server:', err);
        process.exit(1);
    }
}
if (import.meta.url === `file://${process.argv[1]}`) {
    console.log('Starting server...');
    startServer(process.env.PORT || 3001);
}
