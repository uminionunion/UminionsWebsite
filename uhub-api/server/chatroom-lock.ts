// README 21.005 (V3.06, Salem ZZ): Chatroom 3 ("Only that Sister Union's members", password protected) is now checked HERE, on
// the server. Before, the password was written inside the browser code and only hid the room on screen; any socket could join.
//
// How it works:
//   - The password is kept only as a bcrypt hash in SecretSettings (key chatroom3_password_hash), never sent to browsers.
//   - Until user id 1 sets a new one (Admin Hub → Store → "Chatroom 3 password"), the old password keeps working, so
//     nothing changes for members on deploy day. Change it once you can: the old one is in the public code history.
//   - The browser sends the password once ('unlockChatroom3'); the server remembers "unlocked" for that one live connection.
//   - 22.015: each page's room can have its own password (Admin Hub → Store → Chatroom 3 passwords); "unlocked" is per room.
//   - 5 wrong tries per connection per 10 minutes, and 20 per internet address per hour.
// Undo: remove the isChatroom3Locked check in chat.ts `refused()`; the room is then open to everyone again.
import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';
import { makeRateLimiter } from './request-guards.js';

const KEY = 'chatroom3_password_hash'; // the shared password (every page's Chatroom 3 that has no password of its own)
const LEGACY_PASSWORD = 'uminion'; // the password the old browser code used; only works until user 1 sets a new one
const CHATROOM3 = /^SisterUnion(\d{3})[A-Za-z0-9]+-chatroom-3$/;
// 22.015 (Salem, 2026-12-16): every Sister Union page #01–#30 has a private Chatroom 3; user id 1 can give each its own password
// (SecretSettings key chatroom3_password_hash:NN). A room without its own password keeps using the shared one above.
const pageKey = (page: number) => `${KEY}:${String(page).padStart(2, '0')}`;
const cachedHashes = new Map<string, { hash: string | null; at: number }>();

export const isChatroom3 = (room: unknown) => typeof room === 'string' && CHATROOM3.test(room);
/** The page number (1–30) of a Chatroom 3 name, or null. */
export const chatroom3Page = (room: unknown) => {
  const match = typeof room === 'string' ? CHATROOM3.exec(room) : null;
  const page = match ? Number(match[1]) : 0;
  return page >= 1 && page <= 30 ? page : null;
};

async function storedHash(key: string): Promise<string | null> {
  const cached = cachedHashes.get(key);
  if (cached && Date.now() - cached.at < 30_000) return cached.hash;
  const row = await db.selectFrom('SecretSettings').select('value').where('key', '=', key).executeTakeFirst().catch(() => undefined);
  const hash = row?.value || null;
  cachedHashes.set(key, { hash, at: Date.now() });
  return hash;
}

/** 22.015: has this connection unlocked this room? (its page, or the shared password when the page has none of its own) */
export async function chatroom3Unlocked(unlocked: unknown, room: unknown): Promise<boolean> {
  if (!(unlocked instanceof Set) || !unlocked.size) return false;
  const page = chatroom3Page(room);
  if (page && unlocked.has(String(page))) return true;
  return unlocked.has('shared') && !(page && await storedHash(pageKey(page)));
}

/** Checks a password for one page's Chatroom 3 (its own password, else the shared one). `page` null = the shared one only. */
export async function checkChatroom3Password(password: unknown, page: number | null = null): Promise<boolean> {
  const text = typeof password === 'string' ? password.slice(0, 200) : '';
  if (!text) return false;
  const own = page ? await storedHash(pageKey(page)) : null;
  if (own) return bcrypt.compare(text, own);
  const hash = await storedHash(KEY);
  if (!hash) return text === LEGACY_PASSWORD;
  return bcrypt.compare(text, hash);
}

const perConnection = makeRateLimiter(5, 10 * 60_000);
const perAddress = makeRateLimiter(20, 60 * 60_000);
/** False when this connection or address has tried too often. */
export const mayTryChatroom3 = (connectionId: string, address: string) => perConnection(`c:${connectionId}`) && perAddress(`a:${address}`);

/** Sets the shared password (page null) or one page's own password. */
export async function setChatroom3Password(password: string, page: number | null = null) {
  const key = page ? pageKey(page) : KEY;
  const hash = await bcrypt.hash(password, 10);
  const now = new Date().toISOString();
  await db.insertInto('SecretSettings').values({ key, value: hash, updated_at: now })
    .onConflict(oc => oc.column('key').doUpdateSet({ value: hash, updated_at: now })).execute();
  cachedHashes.delete(key);
}
/** Removes one page's own password: that room uses the shared one again. */
export async function clearChatroom3Password(page: number) {
  await db.deleteFrom('SecretSettings').where('key', '=', pageKey(page)).execute();
  cachedHashes.delete(pageKey(page));
}

const pageOf = (value: unknown): number | null | undefined => {
  if (value === undefined || value === null || value === '' || value === 'all') return null;
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 && page <= 30 ? page : undefined;
};

const router = Router();
/** Admin Hub → Store: user id 1 sets the shared Chatroom 3 password, or one page's own (body.page 1–30), 8 to 200 characters. */
router.put('/api/admin/chatroom3-password', requireAuth, async (req: Request, res: Response) => {
  if (req.user?.userId !== 1) return res.status(403).json({ error: 'Only user id 1 can change this.' });
  const page = pageOf(req.body?.page);
  if (page === undefined) return res.status(400).json({ error: 'The room must be 1 to 30 (or all).' });
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (page && req.body?.clear === true) {
    await clearChatroom3Password(page);
    console.log(`[CHATROOM3] Room ${page}'s own password removed by user 1`);
    return res.json({ ok: true, ...(await passwordsOverview()) });
  }
  if (password.length < 8 || password.length > 200) return res.status(400).json({ error: 'Use 8 to 200 characters.' });
  await setChatroom3Password(password, page);
  console.log(page ? `[CHATROOM3] Room ${page}'s password changed by user 1` : '[CHATROOM3] Shared password changed by user 1');
  res.json({ ok: true, ...(await passwordsOverview()) });
});
async function passwordsOverview() {
  const rows = await db.selectFrom('SecretSettings').select('key').where('key', 'like', `${KEY}:%`).execute().catch(() => []);
  const ownPassword = rows.map(row => Number(row.key.slice(KEY.length + 1))).filter(n => n >= 1 && n <= 30).sort((a, b) => a - b);
  return { customPasswordSet: !!(await storedHash(KEY)), roomsWithOwnPassword: ownPassword };
}
router.get('/api/admin/chatroom3-password', requireAuth, async (req: Request, res: Response) => {
  if (req.user?.userId !== 1) return res.status(403).json({ error: 'Only user id 1 can see this.' });
  res.json(await passwordsOverview());
});
export default router;
