// 13.059 (Quests 34 + 113, Salem EE): one safe way to keep an uploaded picture.
//   * only .jpg .jpeg .png .gif .webp, at most 15 MB (Salem EE: "pictures … 15mb")
//   * the CONTENTS must really be that kind of picture (sharp reads it; media-sanitizer.ts), and the picture is written out again,
//     which drops hidden extra data, camera data and GPS position
//   * the stored name is made by us (never the visitor's own file name), so a name can't reach another folder or look like a page
// Used by products.ts (product, badge, banner and store pictures) and index.ts /api/upload. Undo: the old lines are commented out next
// to each call.
import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { sanitizeUploadedMedia, InvalidMediaError } from './media-sanitizer.js';

export const PICTURE_MAX_BYTES = 15 * 1024 * 1024;
const PICTURE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp']);

type UploadedFile = { name: string; size?: number; tempFilePath?: string; data?: Buffer; mv: (to: string) => Promise<void> };

// 22.046 (Salem, v3.6.13): pictures straight from a phone. iPhones save HEIC (and some Android phones HEIF); Android's default is JPG.
// A route that passes PHONE_PICTURE_EXTENSIONS also takes .heic/.heif: the file must really be HEIF (its first box says so), it is
// turned into a JPG by heic-convert (sharp's own build can't read iPhone HEIC), and that JPG then goes through the same clean-up as
// every other picture (sharp reads it and writes it out again, dropping camera data and GPS position). The stored file is a .jpg.
export const HEIC_EXTENSIONS = new Set(['.heic', '.heif']);
export const PHONE_PICTURE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif']);
const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1', 'heif']);

/** True when the file starts like a HEIF picture (an ftyp box whose brand is a HEIF brand). */
export async function looksLikeHeif(file: string): Promise<boolean> {
  const handle = await fs.open(file, 'r');
  try {
    const header = Buffer.alloc(12);
    await handle.read(header, 0, 12, 0);
    return header.toString('ascii', 4, 8) === 'ftyp' && HEIF_BRANDS.has(header.toString('ascii', 8, 12));
  } finally {
    await handle.close();
  }
}

/** Turns a HEIC/HEIF picture into JPG bytes; a file that is not a picture we can read is refused as InvalidMediaError. */
export async function heicToJpeg(file: string): Promise<Buffer> {
  if (!(await looksLikeHeif(file))) throw new InvalidMediaError('The file is not a HEIC/HEIF picture');
  try {
    const convert = (await import('heic-convert')).default as (options: { buffer: Buffer; format: 'JPEG'; quality: number }) => Promise<ArrayBuffer | Buffer>;
    return Buffer.from(await convert({ buffer: await fs.readFile(file), format: 'JPEG', quality: 0.9 }));
  } catch (error) {
    throw new InvalidMediaError(`The HEIC/HEIF picture could not be read: ${String((error as Error)?.message || error).slice(0, 200)}`);
  }
}

export const isPictureName = (name: string) => PICTURE_EXTENSIONS.has(path.extname(String(name || '')).toLowerCase());

/** Checks, cleans and stores the picture in `folder` as `<baseName>.<ext>`. Returns the stored file name, or an error for the visitor. */
/** options (21.029): a route can allow fewer kinds (shipping photos: JPG/PNG only) and its own size limit. */
export async function storeUploadedPicture(file: UploadedFile, folder: string, baseName: string,
  options: { extensions?: Set<string>; kindsText?: string; maxBytes?: number } = {}): Promise<{ fileName: string } | { error: string }> {
  const kinds = options.extensions || PICTURE_EXTENSIONS;
  const maxBytes = options.maxBytes || PICTURE_MAX_BYTES;
  const tooBig = `Pictures can be up to ${Math.round(maxBytes / 1024 / 1024)} MB.`;
  let extension = path.extname(String(file?.name || '')).toLowerCase();
  if (!kinds.has(extension)) return { error: `Pictures must be ${options.kindsText || 'JPG, PNG, GIF or WebP'}.` };
  if (extension === '.jpeg') extension = '.jpg';
  if (Number(file.size || 0) > maxBytes) return { error: tooBig };
  await fs.mkdir(folder, { recursive: true });
  const staging = await fs.mkdtemp(path.join(folder, '.picture-'));
  try {
    let source = path.join(staging, `source${extension}`);
    await file.mv(source);
    if ((await fs.stat(source)).size > maxBytes) return { error: tooBig };
    if (HEIC_EXTENSIONS.has(extension)) {
      // 22.046: iPhone/Android HEIC → JPG first, then the usual clean-up below.
      const jpeg = path.join(staging, 'from-phone.jpg');
      await fs.writeFile(jpeg, await heicToJpeg(source));
      source = jpeg;
      extension = '.jpg';
    }
    const cleaned = await sanitizeUploadedMedia(source, extension);
    const safeBase = String(baseName).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80) || randomUUID();
    const fileName = `${safeBase}${extension}`;
    await fs.rename(cleaned, path.join(folder, fileName));
    return { fileName };
  } catch (error) {
    if (error instanceof InvalidMediaError) {
      console.warn('[PICTURE] Refused an upload that is not a real picture:', String(error.message).slice(0, 200));
      return { error: 'That file is not a picture we can use.' };
    }
    throw error;
  } finally {
    await fs.rm(staging, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined);
  }
}
