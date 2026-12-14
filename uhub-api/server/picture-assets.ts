// Picture assets (Quests 8 + 45, 2026-12-12): every uploaded picture gets a small WebP copy for showing on screen.
//
// Rules (Salem): pictures that just appear on screen are small WebP; clicking a picture opens the TRUE original.
//   original:  DATA_DIRECTORY/uploads/<path>              served at /api/uploads/<path>
//   WebP copy: DATA_DIRECTORY/uploads/pictureAssets/<path>.webp   served at /api/uploads/pictureAssets/<path>.webp
// Example: /api/uploads/memes/1b2c….jpg  ->  /api/uploads/pictureAssets/memes/1b2c….jpg.webp
//
// Copies are made after a successful upload (queuePictureAsset) and once for older uploads at start-up
// (backfillPictureAssets). If a copy isn't made yet, its address redirects to the original, so nothing breaks.
// Pictures are files, never stored inside the database (big rows make every SQLite query slow; that was the
// 26 MB MemeBox feed). See README section "Uploads and pictures".
import type { Express, Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import sharp from 'sharp';

const MAX_WIDTH = 1200;
const QUALITY = 80;
const PICTURE = /\.(jpe?g|png|gif|webp)$/i;
const ASSET_FOLDER = 'pictureAssets';

export const uploadsDirectory = () => path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'uploads');

/** The on-screen (small WebP) address for an uploaded picture; anything else (videos, outside links) is returned unchanged. */
export function pictureAssetUrl(url: string | null | undefined): string | null | undefined {
  if (!url || typeof url !== 'string') return url;
  // /data/uploads/<path> is the same folder (store badges and banners use it), so it gets the same copy (2026-12-12).
  const match = /^\/(?:api|data)\/uploads\/(.+)$/.exec(url.split('?')[0]);
  // user-photos/ is skipped: profile/cover photos can be replaced under the same name and are served uncached.
  if (!match || match[1].startsWith(`${ASSET_FOLDER}/`) || match[1].startsWith('user-photos/') || !PICTURE.test(match[1])) return url;
  return `/api/uploads/${ASSET_FOLDER}/${match[1]}.webp`;
}

function safeRelative(relativePath: string): string | null {
  const normalized = path.posix.normalize(relativePath.replace(/\\/g, '/')).replace(/^\/+/, '');
  if (!normalized || normalized.startsWith('..') || normalized.includes('/../')) return null;
  return normalized;
}

const queue: string[] = [];
const queued = new Set<string>();
let working = false;

async function makeAsset(relativePath: string) {
  const source = path.join(uploadsDirectory(), relativePath);
  const target = path.join(uploadsDirectory(), ASSET_FOLDER, `${relativePath}.webp`);
  if (!fs.existsSync(source)) return;
  if (fs.existsSync(target) && fs.statSync(target).mtimeMs >= fs.statSync(source).mtimeMs) return;
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  const temp = `${target}.part`;
  await sharp(source, { limitInputPixels: false, sequentialRead: true, animated: /\.gif$/i.test(source) })
    .rotate()
    .resize({ width: MAX_WIDTH, withoutEnlargement: true })
    .webp({ quality: QUALITY, effort: 4 })
    .toFile(temp);
  await fs.promises.rename(temp, target);
  // 13.045: the original was deleted while its copy was being made (a post deleted right after posting): don't leave the copy behind.
  if (!fs.existsSync(source)) await fs.promises.rm(target, { force: true });
}

async function work() {
  if (working) return;
  working = true;
  try {
    while (queue.length) {
      const next = queue.shift()!;
      try {
        await makeAsset(next);
      } catch (error) {
        console.error('[PICTURE ASSETS] Could not make a WebP copy of', next, (error as Error).message);
      } finally {
        queued.delete(next);
      }
    }
  } finally {
    working = false;
  }
}

/** Queue a WebP copy of an uploaded picture (path inside the uploads folder, or its /api/uploads/ address). One at a time, in the background. */
export function queuePictureAsset(uploadPathOrUrl: string | null | undefined) {
  if (!uploadPathOrUrl) return;
  const relative = safeRelative(uploadPathOrUrl.replace(/^\/api\/uploads\//, '').split('?')[0]);
  if (!relative || relative.startsWith(`${ASSET_FOLDER}/`) || relative.startsWith('user-photos/') || !PICTURE.test(relative) || queued.has(relative)) return;
  queued.add(relative);
  queue.push(relative);
  setImmediate(() => { void work(); });
}

/** Delete the WebP copy of an upload that is being deleted. */
export async function removePictureAsset(uploadPathOrUrl: string) {
  const relative = safeRelative(uploadPathOrUrl.replace(/^\/api\/uploads\//, '').split('?')[0]);
  if (!relative) return;
  await fs.promises.rm(path.join(uploadsDirectory(), ASSET_FOLDER, `${relative}.webp`), { force: true }).catch(() => {});
}

/** Serves /api/uploads/pictureAssets/<path>.webp; until the copy exists it redirects to the original and queues the copy. */
export function installPictureAssets(app: Express) {
  app.use(`/api/uploads/${ASSET_FOLDER}`, (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let relative: string | null;
    try {
      relative = safeRelative(decodeURIComponent(req.path));
    } catch {
      return res.status(400).end();
    }
    if (!relative || !relative.endsWith('.webp')) return res.status(404).end();
    const file = path.join(uploadsDirectory(), ASSET_FOLDER, relative);
    if (fs.existsSync(file)) {
      // Quest 5 (2026-12-12): a WebP copy never changes under its name (new upload = new name), so keep it a year.
      // Old value (out of date): 'public, max-age=2592000' (30 days).
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      return res.sendFile(file);
    }
    const originalRelative = relative.slice(0, -'.webp'.length);
    if (!PICTURE.test(originalRelative) || !fs.existsSync(path.join(uploadsDirectory(), originalRelative))) return res.status(404).end();
    queuePictureAsset(originalRelative);
    res.setHeader('Cache-Control', 'no-store');
    return res.redirect(302, `/api/uploads/${originalRelative.split('/').map(encodeURIComponent).join('/')}`);
  });
}

/** Once per start: queue WebP copies for every older uploaded picture that doesn't have one yet. */
export function backfillPictureAssets() {
  const root = uploadsDirectory();
  if (!fs.existsSync(root)) return;
  let count = 0;
  const walk = (directory: string, relative: string) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!relative && (entry.name === ASSET_FOLDER || entry.name === 'user-photos')) continue;
        walk(path.join(directory, entry.name), childRelative);
      } else if (PICTURE.test(entry.name)) {
        const target = path.join(root, ASSET_FOLDER, `${childRelative}.webp`);
        if (!fs.existsSync(target)) { queuePictureAsset(childRelative); count += 1; }
      }
    }
  };
  try {
    walk(root, '');
    if (count) console.log(`[PICTURE ASSETS] Making WebP copies of ${count} older upload(s) in the background.`);
  } catch (error) {
    console.error('[PICTURE ASSETS] Backfill scan failed:', (error as Error).message);
  }
}
