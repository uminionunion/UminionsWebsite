// README 22.082 (Salem I.6, 2026-12-30): each Sister Union page's chat title and background pictures, set by user id 1 in Admin Hub →
// Pictures + carousels → 💬 Chatrooms. Saved in ChatroomLooks (one row per page 1–30).
//   title        the chat's title at its top left (blank = "SisterUnion008NorthWest Chat", as before)
//   room_titles  optional title per chatroom 1–7, shown at the top left while that room is open (blank = the page's title)
//   room_descriptions  22.083 (Salem): optional purpose line per chatroom 1–7 ("Buy, Sell, Trade"), shown in the right panel in place of
//                the built-in description (blank = the built-in one). 30 pages × 7 rooms = 210 rooms, each its own title + purpose.
//   bg1          "Background image 1" (the messages area): a LIST; the chat picks one at random each time it opens, and the "B" button
//                walks through them one at a time
//   bg2 / bg3 / bg4   the header / the right panel / the footer (one picture each)
//   merge_mode   'none' (each area its own picture) · 'all' (picture 1 over the whole window, 1–4) · '1and3' (picture 1 over the messages
//                AND the right panel; header and footer keep 2 and 4)
// The first list of every page was filled ONCE from that page's store pictures (scripts/init-chatrooms.cjs, marker chatroom-backgrounds-v1);
// a picture removed here is never put back by a later start.
// Routes:
//   GET  /api/chatroom-looks/:page             (anyone)   that page's look
//   GET  /api/admin/chatroom-looks             (user id 1) all 30
//   PUT  /api/admin/chatroom-looks/:page       (user id 1) { title, roomTitles, bg1: [], bg2, bg3, bg4, merge }
//   POST /api/admin/chatroom-looks/picture     (user id 1) form field "picture": one picture, 15 MB, through safe-picture.ts → { url }
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { Router, Request, Response } from 'express';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';
import { storeUploadedPicture, PHONE_PICTURE_EXTENSIONS } from './safe-picture.js';
import { queuePictureAsset } from './picture-assets.js';
import { CHAT_PAGE_NAMES } from './chat-rooms.js';

const SITE_OWNER = 1;
export const CHAT_TITLE_MAX = 60;
export const ROOM_DESCRIPTION_MAX = 300; // 22.083
export const BACKGROUNDS_MAX = 200;
export const MERGE_MODES = ['none', 'all', '1and3'] as const;
export type MergeMode = typeof MERGE_MODES[number];
export type ChatLook = {
  page: number; title: string; roomTitles: Record<string, string>; roomDescriptions: Record<string, string>; bg1: string[]; bg2: string; bg3: string; bg4: string; merge: MergeMode;
};

/** A picture address we will put in a page's CSS: a path on this site, an image file, nothing that could break out of url("…"). */
export function cleanPictureUrl(value: unknown): string | null {
  const url = String(value ?? '').trim();
  if (!url || url.length > 500) return null;
  if (!url.startsWith('/') || url.startsWith('//') || url.includes('..')) return null;
  if (/["'<>\\`\u0000-\u001f\u007f]/.test(url) || /url\(|javascript:/i.test(url)) return null;
  if (!/\.(jpe?g|png|gif|webp|avif)(\?v=[A-Za-z0-9._-]+)?$/i.test(url)) return null;
  return url;
}
const cleanText = (value: unknown, max: number) => String(value ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const parseList = (value: string | null): string[] => {
  try { const list = JSON.parse(value || '[]'); return Array.isArray(list) ? list.map(cleanPictureUrl).filter((u): u is string => !!u) : []; } catch { return []; }
};
const parseTitles = (value: string | null | undefined, max = CHAT_TITLE_MAX): Record<string, string> => {
  try {
    const raw = JSON.parse(value || '{}');
    const out: Record<string, string> = {};
    for (let room = 1; room <= 7; room++) { const t = cleanText(raw?.[room], max); if (t) out[String(room)] = t; }
    return out;
  } catch { return {}; }
};
const emptyLook = (page: number): ChatLook => ({ page, title: '', roomTitles: {}, roomDescriptions: {}, bg1: [], bg2: '', bg3: '', bg4: '', merge: 'none' });

let cache: { looks: Map<number, ChatLook>; at: number } | null = null;
export async function allLooks(): Promise<Map<number, ChatLook>> {
  if (cache && Date.now() - cache.at < 10_000) return cache.looks;
  const rows = await db.selectFrom('ChatroomLooks').selectAll().execute().catch(() => []);
  const looks = new Map<number, ChatLook>();
  for (let page = 1; page <= CHAT_PAGE_NAMES.length; page++) looks.set(page, emptyLook(page));
  for (const row of rows) {
    if (!(row.page >= 1 && row.page <= CHAT_PAGE_NAMES.length)) continue;
    looks.set(row.page, {
      page: row.page, title: cleanText(row.title, CHAT_TITLE_MAX), roomTitles: parseTitles(row.room_titles),
      roomDescriptions: parseTitles(row.room_descriptions, ROOM_DESCRIPTION_MAX), bg1: parseList(row.bg1),
      bg2: cleanPictureUrl(row.bg2) || '', bg3: cleanPictureUrl(row.bg3) || '', bg4: cleanPictureUrl(row.bg4) || '',
      merge: (MERGE_MODES as readonly string[]).includes(String(row.merge_mode)) ? row.merge_mode as MergeMode : 'none',
    });
  }
  cache = { looks, at: Date.now() };
  return looks;
}

/** Checks one page's new look; returns the problem in words, or the clean look. */
export function checkLook(page: number, body: any): { look: ChatLook } | { error: string } {
  const title = cleanText(body?.title, CHAT_TITLE_MAX + 1);
  if (title.length > CHAT_TITLE_MAX) return { error: `A title can be up to ${CHAT_TITLE_MAX} characters.` };
  const roomTitles: Record<string, string> = {};
  for (let room = 1; room <= 7; room++) {
    const t = cleanText(body?.roomTitles?.[room], CHAT_TITLE_MAX + 1);
    if (t.length > CHAT_TITLE_MAX) return { error: `Chatroom ${room}'s title can be up to ${CHAT_TITLE_MAX} characters.` };
    if (t) roomTitles[String(room)] = t;
  }
  const roomDescriptions: Record<string, string> = {}; // 22.083
  for (let room = 1; room <= 7; room++) {
    const t = cleanText(body?.roomDescriptions?.[room], ROOM_DESCRIPTION_MAX + 1);
    if (t.length > ROOM_DESCRIPTION_MAX) return { error: `Chatroom ${room}'s purpose can be up to ${ROOM_DESCRIPTION_MAX} characters.` };
    if (t) roomDescriptions[String(room)] = t;
  }
  if (!Array.isArray(body?.bg1 ?? [])) return { error: 'Background image 1 must be a list.' };
  const bg1: string[] = [];
  for (const item of body?.bg1 ?? []) {
    const url = cleanPictureUrl(item);
    if (!url) return { error: `This picture address is not allowed: ${String(item).slice(0, 80)}` };
    if (!bg1.includes(url)) bg1.push(url);
  }
  if (bg1.length > BACKGROUNDS_MAX) return { error: `Background image 1 can hold up to ${BACKGROUNDS_MAX} pictures.` };
  const single = (key: string) => {
    const raw = String(body?.[key] ?? '').trim();
    if (!raw) return '';
    return cleanPictureUrl(raw);
  };
  const bg2 = single('bg2'); const bg3 = single('bg3'); const bg4 = single('bg4');
  if (bg2 === null || bg3 === null || bg4 === null) return { error: 'One of the background pictures has an address that is not allowed.' };
  const merge = (MERGE_MODES as readonly string[]).includes(String(body?.merge)) ? body.merge as MergeMode : null;
  if (!merge) return { error: 'Pick how the backgrounds join: separate, all four as one, or 1 and 3 as one.' };
  return { look: { page, title, roomTitles, roomDescriptions, bg1, bg2, bg3, bg4, merge } };
}

const router = Router();
const pageOf = (value: unknown) => {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 && page <= CHAT_PAGE_NAMES.length ? page : null;
};

router.get('/api/chatroom-looks/:page', async (req: Request, res: Response) => {
  const page = pageOf(req.params.page);
  if (!page) return res.status(400).json({ error: 'The page must be 1 to 30.' });
  try {
    res.set('Cache-Control', 'no-store');
    res.json({ look: (await allLooks()).get(page) });
  } catch (error) {
    console.error('[CHAT LOOKS] read failed:', error);
    res.json({ look: emptyLook(page) });
  }
});

router.get('/api/admin/chatroom-looks', requireAuth, async (req: Request, res: Response) => {
  if (Number(req.user?.userId) !== SITE_OWNER) return res.status(403).json({ error: 'Only user id 1 can change the chatrooms.' });
  cache = null;
  res.set('Cache-Control', 'no-store');
  res.json({ looks: [...(await allLooks()).values()], pageNames: CHAT_PAGE_NAMES, limits: { title: CHAT_TITLE_MAX, backgrounds: BACKGROUNDS_MAX, description: ROOM_DESCRIPTION_MAX } });
});

router.put('/api/admin/chatroom-looks/:page', requireAuth, async (req: Request, res: Response) => {
  try {
    if (Number(req.user?.userId) !== SITE_OWNER) return res.status(403).json({ error: 'Only user id 1 can change the chatrooms.' });
    const page = pageOf(req.params.page);
    if (!page) return res.status(400).json({ error: 'The page must be 1 to 30.' });
    const checked = checkLook(page, req.body);
    if ('error' in checked) return res.status(400).json({ error: checked.error });
    const { look } = checked;
    const values = {
      title: look.title || null, room_titles: Object.keys(look.roomTitles).length ? JSON.stringify(look.roomTitles) : null,
      room_descriptions: Object.keys(look.roomDescriptions).length ? JSON.stringify(look.roomDescriptions) : null, bg1: JSON.stringify(look.bg1),
      bg2: look.bg2 || null, bg3: look.bg3 || null, bg4: look.bg4 || null, merge_mode: look.merge, updated_at: new Date().toISOString(), updated_by: SITE_OWNER,
    };
    await db.insertInto('ChatroomLooks').values({ page, ...values }).onConflict(oc => oc.column('page').doUpdateSet(values)).execute();
    cache = null;
    console.log(`[CHAT LOOKS] Page ${page} saved by user 1 (${look.bg1.length} picture(s) in background 1, merge ${look.merge})`);
    res.json({ look: (await allLooks()).get(page) });
  } catch (error) {
    console.error('[CHAT LOOKS] save failed:', error);
    res.status(500).json({ error: 'Could not save that chatroom' });
  }
});

const pictureFolder = () => path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'uploads', 'chatroom-backgrounds');
router.post('/api/admin/chatroom-looks/picture', requireAuth, async (req: Request, res: Response) => {
  try {
    if (Number(req.user?.userId) !== SITE_OWNER) return res.status(403).json({ error: 'Only user id 1 can change the chatrooms.' });
    const files = (req as any).files;
    const picture = files?.picture;
    if (!picture) return res.status(400).json({ error: 'Choose a picture first.' });
    if (Array.isArray(picture)) return res.status(400).json({ error: 'One picture at a time.' });
    const stored = await storeUploadedPicture(picture, pictureFolder(), randomUUID(),
      { extensions: PHONE_PICTURE_EXTENSIONS, kindsText: 'JPG, PNG, WebP or HEIC (iPhone/Android)' });
    if ('error' in stored) return res.status(400).json({ error: stored.error });
    queuePictureAsset(`chatroom-backgrounds/${stored.fileName}`);
    res.status(201).json({ url: `/api/uploads/chatroom-backgrounds/${stored.fileName}` });
  } catch (error) {
    console.error('[CHAT LOOKS] picture upload failed:', error);
    res.status(500).json({ error: 'The picture could not be saved' });
  }
});

export default router;
