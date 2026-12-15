// README 21.005 (V3.06, Salem ZZ): Chatroom 3 ("Only that Sister Union's members", password protected) is now checked HERE, on
// the server. Before, the password was written inside the browser code and only hid the room on screen; any socket could join.
//
// How it works:
//   - The password is kept only as a bcrypt hash in SecretSettings (key chatroom3_password_hash), never sent to browsers.
//   - Until user id 1 sets a new one (Admin Hub → Site settings → "Chatroom 3 password"), the old password keeps working, so
//     nothing changes for members on deploy day. Change it once you can: the old one is in the public code history.
//   - The browser sends the password once ('unlockChatroom3'); the server remembers "unlocked" for that one live connection.
//   - 5 wrong tries per connection per 10 minutes, and 20 per internet address per hour.
// Undo: remove the isChatroom3Locked check in chat.ts `refused()`; the room is then open to everyone again.
import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';
import { makeRateLimiter } from './request-guards.js';

const KEY = 'chatroom3_password_hash';
const LEGACY_PASSWORD = 'uminion'; // the password the old browser code used; only works until user 1 sets a new one
const CHATROOM3 = /-chatroom-3$/;
let cached: { hash: string | null; at: number } | null = null;

export const isChatroom3 = (room: unknown) => typeof room === 'string' && CHATROOM3.test(room);

async function storedHash(): Promise<string | null> {
  if (cached && Date.now() - cached.at < 30_000) return cached.hash;
  const row = await db.selectFrom('SecretSettings').select('value').where('key', '=', KEY).executeTakeFirst().catch(() => undefined);
  cached = { hash: row?.value || null, at: Date.now() };
  return cached.hash;
}

export async function checkChatroom3Password(password: unknown): Promise<boolean> {
  const text = typeof password === 'string' ? password.slice(0, 200) : '';
  if (!text) return false;
  const hash = await storedHash();
  if (!hash) return text === LEGACY_PASSWORD;
  return bcrypt.compare(text, hash);
}

const perConnection = makeRateLimiter(5, 10 * 60_000);
const perAddress = makeRateLimiter(20, 60 * 60_000);
/** False when this connection or address has tried too often. */
export const mayTryChatroom3 = (connectionId: string, address: string) => perConnection(`c:${connectionId}`) && perAddress(`a:${address}`);

export async function setChatroom3Password(password: string) {
  const hash = await bcrypt.hash(password, 10);
  const now = new Date().toISOString();
  await db.insertInto('SecretSettings').values({ key: KEY, value: hash, updated_at: now })
    .onConflict(oc => oc.column('key').doUpdateSet({ value: hash, updated_at: now })).execute();
  cached = null;
}

const router = Router();
/** Admin Hub → Site settings: user id 1 sets a new Chatroom 3 password (8 to 200 characters). */
router.put('/api/admin/chatroom3-password', requireAuth, async (req: Request, res: Response) => {
  if (req.user?.userId !== 1) return res.status(403).json({ error: 'Only user id 1 can change this.' });
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 8 || password.length > 200) return res.status(400).json({ error: 'Use 8 to 200 characters.' });
  await setChatroom3Password(password);
  console.log('[CHATROOM3] Password changed by user 1');
  res.json({ ok: true });
});
router.get('/api/admin/chatroom3-password', requireAuth, async (req: Request, res: Response) => {
  if (req.user?.userId !== 1) return res.status(403).json({ error: 'Only user id 1 can see this.' });
  res.json({ customPasswordSet: !!(await storedHash()) });
});
export default router;
