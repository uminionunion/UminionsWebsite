import busboy from 'busboy';
import { createWriteStream, promises as fs } from 'fs';
import { pipeline } from 'stream/promises';
import os from 'os';
import path from 'path';
import { validateInput } from './input-validation.js';
import { ALREADY_READ_MESSAGE, uploadAlreadyRead } from './streamed-uploads.js';
// ~~export const MAX_MEME_FILE_SIZE = 50 * 1024 * 1024 * 1024;~~ (out of date, 13.059: kept only for user 3, below)
// ~~export const MAX_MEME_FILE_SIZE = 50 * 1024 * 1024 * 1024; // user 3 (no limits, Salem 13.045)~~ (out of date, 22.051: no size cap at all)
// 22.051 (Salem): "when user id 3 Salem does it ... should get unlimited gb for memebox uploads". uSalem = user id 3. Pictures still
// stop at 15 MB (PICTURE_UPLOAD_MAX), because every picture is re-saved and a huge one would stall the server.
export const MAX_MEME_FILE_SIZE = Infinity;
// 22.051 (Salem): "users when they upload to memebox or gardenbux that limit is 2gb" (MemeBox and TheGardenBux both use this).
// 13.059 (Quest 74, Salem EE): members' videos up to 2 GB each, pictures up to 15 MB each (any upload made with createMediaUpload).
export const MAX_MEMBER_VIDEO_SIZE = 2 * 1024 * 1024 * 1024;
export const PICTURE_UPLOAD_MAX = 15 * 1024 * 1024;
const PICTURE_ENDINGS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);
export const MAX_MEME_FILES = 10;
// README 13.045: .mov (iPhone videos) is accepted and rewrapped as .mp4 by media-sanitizer.ts (no re-encoding).
export const MEME_EXTENSIONS = new Set(['.mp4', '.mov', '.gif', '.jpg', '.jpeg', '.png']);
// README 13.045 (Salem): user id 3 may put any number of pictures/videos in one meme (everyone else: MAX_MEME_FILES).
export const UNLIMITED_MEME_USER_ID = 3;
/** 22.051: 2147483648 → "2 GB", 15728640 → "15 MB". */
export function sizeWords(bytes) {
    if (!Number.isFinite(bytes))
        return 'any size';
    const gb = bytes / 1024 ** 3;
    if (gb >= 1)
        return `${Number(gb.toFixed(2))} GB`;
    return `${Number((bytes / 1024 ** 2).toFixed(2))} MB`;
}
export const memeFileLimit = (userId) => (userId === UNLIMITED_MEME_USER_ID ? Infinity : MAX_MEME_FILES);
export async function storeMemeUpload(file, destination) {
    try {
        await fs.rename(file.tempFilePath, destination);
    }
    catch (error) {
        if (!(error instanceof Error) || !('code' in error) || error.code !== 'EXDEV')
            throw error;
        await fs.copyFile(file.tempFilePath, destination);
        await fs.unlink(file.tempFilePath);
    }
}
export function createMediaUpload(options) {
    return async (req, res, next) => {
        // README 13.054: if the site-wide upload reader got here first, say so at once instead of waiting forever.
        if (uploadAlreadyRead(req)) {
            console.error(`[UPLOADS] ${req.method} ${req.path}: ${ALREADY_READ_MESSAGE}`);
            res.status(500).json({ error: 'The upload could not be read (server setup). The admin has been told.' });
            return;
        }
        if (!req.is('multipart/form-data')) {
            res.status(400).json({ error: 'Send meme media using multipart/form-data' });
            return;
        }
        let directory;
        try {
            directory = await fs.mkdtemp(path.join(os.tmpdir(), 'uhub-meme-'));
        }
        catch (error) {
            console.error('[MEME API] Unable to prepare upload storage:', error);
            res.status(500).json({ error: 'Unable to prepare upload storage' });
            return;
        }
        const streams = new Set();
        const writes = [];
        const files = [];
        let parser;
        let stopped = false;
        let cleaned = false;
        const cleanup = () => {
            if (cleaned)
                return;
            cleaned = true;
            req.off('timeout', onTimeout);
            req.setTimeout(0);
            streams.forEach(stream => stream.destroy());
            void Promise.allSettled(writes).then(() => fs.rm(directory, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }))
                .catch(error => console.error('[MEME API] Temporary upload cleanup failed:', error));
        };
        const fail = (status, message) => {
            if (stopped)
                return;
            stopped = true;
            if (parser) {
                req.unpipe(parser);
                // Defer destruction until Busboy finishes dispatching its current file/data event.
                queueMicrotask(() => parser?.destroy());
            }
            req.resume();
            if (!res.headersSent && !res.destroyed)
                res.status(status).json({ error: message });
            cleanup();
        };
        const onTimeout = () => fail(408, 'Meme upload stopped receiving data for 60 seconds');
        res.once('finish', cleanup);
        res.once('close', () => {
            if (!res.writableFinished)
                fail(400, 'Meme upload connection closed');
            cleanup();
        });
        req.once('aborted', () => fail(400, 'Meme upload interrupted'));
        if (res.destroyed || req.destroyed) {
            cleanup();
            return;
        }
        req.setTimeout(60000);
        req.on('timeout', onTimeout);
        req.body = Object.create(null);
        try {
            parser = busboy({
                headers: req.headers,
                limits: { files: options.maxFiles, fields: options.fields.length, parts: options.maxFiles + options.fields.length + 1, fieldSize: 65536, fileSize: options.maxSize + 1 },
            });
            parser.on('field', (name, value, info) => {
                if (stopped)
                    return;
                if (!options.fields.includes(name) || req.body[name] !== undefined || info.valueTruncated) {
                    fail(400, 'Invalid or oversized upload field');
                    return;
                }
                req.body[name] = value;
            });
            parser.on('file', (field, stream, info) => {
                if (stopped) {
                    stream.resume();
                    return;
                }
                streams.add(stream);
                if (field !== 'media' || !options.extensions.has(path.extname(info.filename).toLowerCase())) {
                    stream.once('error', error => {
                        if (!stopped)
                            console.error('[MEME API] Rejected media stream failed:', error);
                    });
                    fail(400, `Supported media: ${[...options.extensions].join(', ')} in the media field`);
                    return;
                }
                const file = { name: info.filename, size: 0, tempFilePath: path.join(directory, String(files.length)) };
                files.push(file);
                const output = createWriteStream(file.tempFilePath, { flags: 'wx', mode: 0o600 });
                streams.add(output);
                const pictureLimit = PICTURE_ENDINGS.has(path.extname(info.filename).toLowerCase()) ? (options.pictureMaxSize ?? PICTURE_UPLOAD_MAX) : Infinity;
                stream.on('data', chunk => {
                    file.size += chunk.length;
                    if (file.size > pictureLimit && !stopped)
                        fail(413, 'Pictures can be up to 15 MB each.'); // 13.059 (Salem EE)
                });
                // ~~fail(413, `Each media entry must be ${options.maxSize} bytes or smaller`)~~ (22.051: said in GB, which people read)
                stream.once('limit', () => fail(413, `Each file can be up to ${sizeWords(options.maxSize)}.`));
                writes.push(pipeline(stream, output).catch(error => {
                    if (stopped)
                        return;
                    console.error('[MEME API] Media storage failed:', error);
                    fail(500, 'Unable to store meme media');
                }));
            });
            parser.once('filesLimit', () => fail(400, `Select at most ${options.maxFiles} media entries`));
            parser.once('fieldsLimit', () => fail(400, 'Too many upload fields'));
            parser.once('partsLimit', () => fail(400, 'Too many upload fields'));
            parser.once('error', error => {
                if (!stopped)
                    console.error('[MEME API] Invalid multipart upload:', error);
                fail(400, 'Unable to receive meme media');
            });
            parser.once('close', async () => {
                await Promise.all(writes);
                if (stopped)
                    return;
                if (!validateInput(req.body)) {
                    fail(400, 'Invalid upload fields');
                    return;
                }
                req.memeUploads = files;
                next();
            });
            req.pipe(parser);
        }
        catch (error) {
            console.error('[MEME API] Multipart upload setup failed:', error);
            fail(400, 'Unable to receive meme media');
        }
    };
}
const parseLimitedMemeUpload = createMediaUpload({
    maxSize: MAX_MEMBER_VIDEO_SIZE, // 13.059 (Quest 74): was MAX_MEME_FILE_SIZE (50 GB)
    maxFiles: MAX_MEME_FILES,
    extensions: MEME_EXTENSIONS,
    fields: ['title', 'description'],
});
const parseUnlimitedMemeUpload = createMediaUpload({
    maxSize: MAX_MEME_FILE_SIZE,
    maxFiles: Infinity,
    extensions: MEME_EXTENSIONS,
    fields: ['title', 'description'],
});
/** Runs after requireAuth, so the signed-in id decides the file limit. */
export const parseMemeUpload = (req, res, next) => (memeFileLimit(req.user?.userId) === Infinity ? parseUnlimitedMemeUpload : parseLimitedMemeUpload)(req, res, next);
//# sourceMappingURL=meme-upload.js.map