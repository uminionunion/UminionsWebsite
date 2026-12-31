// README 13.047 (2026-12-13, Salem): PermaBan and "removed from UmiMatch" are plain 0/1 switches on the account, so a mistake can
// always be undone by hand in the database (no special tool needed):
//   users.is_permabanned           1 = PermaBanned: the uHub does not open for them (a black-and-orange notice shows instead),
//                                  every signed-in API request and live connection is refused, and they can't log in. The
//                                  internet address saved with the PermaBan (UmiMatchBans.ip) blocks the uHub, log-in and
//                                  sign-up for anyone on that address, but ONLY while this switch is 1. Set it to 0 and the
//                                  account AND its saved address are free again.
//   users.is_banned_from_umimatch  1 = removed from UmiMatch: the uHub still works; UmiMatch shows its own notice.
// How to undo by hand (VPS): uhub-sqlite-web (127.0.0.1:8092 through an SSH tunnel) → database.sqlite → users → the row → set the
// switch to 0 → save. It applies within 30 seconds (the answers are remembered that long). Or: UmiMatch → Reports → Lift ban.
// The admin account (user id 1) is never treated as banned, whatever these switches say, so Reports → Lift ban stays reachable.
import { Router, Request, Response, NextFunction } from 'express';
import { sql } from 'kysely';
import { db } from './db.js';
import { readTokenUser } from './auth-middleware.js';
import { clientAddress } from './client-address.js';
import { tokenVersionOk, clearLoginCookie } from './session-cookie.js';

export const PERMABAN_TEXT = "You've been PermaBanned. Please Contact an Admin if you think this is Wrong or a Mistake.";
export const UMIMATCH_BAN_TEXT = "You've been Banned from UmiMatch. Please Contact an Admin if you think this is Wrong or a Mistake.";
const NEVER_BANNED_ID = 1;
const CACHE_MS = 30_000;

// 13.055 (Salem, question K): two more switches, set from Reports (Admin Hub or Traffic → UnionRadio) and undone the same way:
//   users.is_banned_from_chats      1 = can still read the uHome-Hub chat rooms, but not write, like/dislike or make rooms
//   users.is_banned_from_worldfeed  1 = can still read the World Feed, but not post, reply or like/dislike there
// 22.034 (v3.6.6, Salem C): + users.is_banned_from_unionradio  1 = can still listen and watch, but cannot record, upload, Go-Live!,
//   vote or comment on UnionRadio#15 / unionTV#15 (set by a UnionRadio moderator, radio-moderation.ts; undone the same way or by hand).
type Flags = { permabanned: boolean; umimatchBanned: boolean; chatsBanned?: boolean; worldFeedBanned?: boolean; radioBanned?: boolean; deleted?: boolean };
export const RADIO_BAN_TEXT = "You've been banned from sharing on UnionRadio#15. Please Contact an Admin if you think this is Wrong or a Mistake.";
const accountCache = new Map<number, { flags: Flags; at: number }>();
const addressCache = new Map<string, { banned: boolean; at: number }>();

export async function accountBans(userId: number | null | undefined): Promise<Flags> {
  if (!userId || userId === NEVER_BANNED_ID) return { permabanned: false, umimatchBanned: false };
  const hit = accountCache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.flags;
  const row = await db.selectFrom('users').select(['is_permabanned', 'is_banned_from_umimatch', 'is_banned_from_chats', 'is_banned_from_worldfeed', 'is_banned_from_unionradio', 'account_deleted_at'])
    .where('id', '=', userId).executeTakeFirst();
  const flags = {
    permabanned: Number(row?.is_permabanned) === 1, umimatchBanned: Number(row?.is_banned_from_umimatch) === 1,
    chatsBanned: Number(row?.is_banned_from_chats) === 1, worldFeedBanned: Number(row?.is_banned_from_worldfeed) === 1,
    radioBanned: Number(row?.is_banned_from_unionradio) === 1, // 22.034
    deleted: !row || !!row.account_deleted_at, // 13.059 (Salem DD): a deleted account's old login tokens stop working
  };
  accountCache.set(userId, { flags, at: Date.now() });
  if (accountCache.size > 5000) accountCache.clear();
  return flags;
}

/** 22.034: true when this member has the UnionRadio ban (listening and watching still work). */
export async function radioBanned(userId: number | null | undefined) {
  return !!userId && !!(await accountBans(userId)).radioBanned;
}

/** A PermaBan's saved address counts only while the banned account's switch is still 1. */
export async function addressPermabanned(ip: string | null | undefined): Promise<boolean> {
  if (!ip) return false;
  const hit = addressCache.get(ip);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.banned;
  const row = await sql<{ n: number }>`SELECT 1 AS n FROM UmiMatchBans b JOIN users u ON u.id = b.user_id
    WHERE b.kind = 'permaban' AND b.ip = ${ip} AND u.is_permabanned = 1 AND u.id != ${NEVER_BANNED_ID} LIMIT 1`.execute(db);
  const banned = row.rows.length > 0;
  addressCache.set(ip, { banned, at: Date.now() });
  if (addressCache.size > 5000) addressCache.clear();
  return banned;
}

/** After a ban, a Lift ban or a by-hand change: forget the remembered answers so it applies at once. */
export function forgetSiteBans(userId?: number) {
  if (userId) accountCache.delete(userId); else accountCache.clear();
  addressCache.clear();
}

/** Lift ban: the switches follow the ban rows that are left for that account. */
export async function syncBanFlags(userId: number) {
  const rows = await db.selectFrom('UmiMatchBans').select('kind').where('user_id', '=', userId).execute();
  await db.updateTable('users').set({
    is_permabanned: rows.some(r => r.kind === 'permaban') ? 1 : 0,
    is_banned_from_umimatch: rows.length ? 1 : 0,
  } as any).where('id', '=', userId).execute();
  forgetSiteBans(userId);
}

export async function setBanFlags(userId: number, kind: 'removed' | 'permaban') {
  if (userId === NEVER_BANNED_ID) return;
  await db.updateTable('users').set(kind === 'permaban' ? { is_permabanned: 1, is_banned_from_umimatch: 1 } as any : { is_banned_from_umimatch: 1 } as any)
    .where('id', '=', userId).execute();
  if (kind === 'permaban') await markPermabanStart(userId, true);
  forgetSiteBans(userId);
}

export const CHATS_BAN_TEXT = 'You have been banned from the uHome-Hub chat rooms. Please contact an admin if you think this is a mistake.';
export const WORLDFEED_BAN_TEXT = 'You have been banned from the World Feed. Please contact an admin if you think this is a mistake.';

/** 22.083: when a PermaBan starts, users.permabanned_at is set (one appeal per ban = per start time); lifting it clears the time, and a
 *  lifted ban also clears ban_appeal_blocked. A ban set by hand in uhub-sqlite-web has no time: its appeal key is "before-appeals". */
export async function markPermabanStart(userId: number, on: boolean) {
  try {
    if (on) await db.updateTable('users').set({ permabanned_at: new Date().toISOString() } as any).where('id', '=', userId).where('permabanned_at', 'is', null).execute();
    else await db.updateTable('users').set({ permabanned_at: null, ban_appeal_blocked: 0 } as any).where('id', '=', userId).execute();
  } catch { /* an older database without the columns: the ban itself still works */ }
}

/** 13.055: the switches Reports can flip (never for user 1). Returns false when nothing could be changed. */
export async function setAccountSwitch(userId: number, column: 'is_permabanned' | 'is_banned_from_chats' | 'is_banned_from_worldfeed', on: boolean) {
  if (!userId || userId === NEVER_BANNED_ID) return false;
  const result = await db.updateTable('users').set({ [column]: on ? 1 : 0 } as any).where('id', '=', userId).executeTakeFirst();
  if (column === 'is_permabanned') await markPermabanStart(userId, on);
  forgetSiteBans(userId);
  return Number(result.numUpdatedRows) > 0;
}

/** What the page needs to know: is the uHub closed for this visitor, and is UmiMatch? */
export async function banStatus(req: Request): Promise<Flags> {
  const userId = readTokenUser(req.cookies?.token)?.userId ?? null;
  if (userId === NEVER_BANNED_ID) return { permabanned: false, umimatchBanned: false };
  const flags = await accountBans(userId);
  if (!flags.permabanned && await addressPermabanned(clientAddress(req))) return { permabanned: true, umimatchBanned: true };
  return flags;
}

// Requests a PermaBanned account (or, for log-in / sign-up, a PermaBanned address) may still make: ban status, log out,
// and the anonymous page counters.
// 22.083: + the ban appeal routes (/api/ban-appeal…), which use their own short appeal key, never the login cookie (ban-appeals.ts).
// ~~const ALWAYS_ALLOWED = /^\/api\/(ban-status|auth\/logout|monitor\/beacon)\/?$/i;~~
const ALWAYS_ALLOWED = /^\/api\/(ban-status|auth\/logout|monitor\/beacon|ban-appeal(\/[a-z-]+)?)\/?$/i;
const ENTRY_DOORS = /^\/api\/auth\/(login|signup)\/?$/i;

/** Mounted before every /api route (index.ts). Anonymous visitors pass, apart from log-in / sign-up from a banned address. */
export async function refusePermabanned(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.path.startsWith('/api/') || ALWAYS_ALLOWED.test(req.path)) return next();
    const tokenUser = readTokenUser(req.cookies?.token);
    const userId = tokenUser?.userId ?? null;
    // 21.002: a token made before the account's token_version was raised (password change, log out everywhere) is ended here.
    if (tokenUser && !(await tokenVersionOk(tokenUser.userId, tokenUser.tv))) {
      clearLoginCookie(res);
      if (req.cookies) delete req.cookies.token;
      return next();
    }
    const flags = userId ? await accountBans(userId) : null;
    if (flags?.deleted && userId !== NEVER_BANNED_ID) {
      // 13.059 (Salem DD): the account was deleted (maybe on another device): treat this browser as logged out from now on.
      clearLoginCookie(res);
      if (req.cookies) delete req.cookies.token;
      return next();
    }
    if (flags?.permabanned) return res.status(403).json({ error: PERMABAN_TEXT, permabanned: true });
    if (ENTRY_DOORS.test(req.path) && req.method === 'POST' && await addressPermabanned(clientAddress(req))) {
      // The admin can always log in, even from a banned address.
      const name = String(req.body?.username || '').trim();
      if (name) {
        const admin = await db.selectFrom('users').select('id').where('username', '=', name).executeTakeFirst();
        if (admin?.id === NEVER_BANNED_ID) return next();
      }
      return res.status(403).json({ error: PERMABAN_TEXT, permabanned: true });
    }
    next();
  } catch (error) {
    // 22.004 (Quest 71): ~~let through~~ (out of date). If the check itself fails, a signed-in request goes on as logged out
    // for this one request (an ended or banned login must never slip through); visitors carry on as before.
    console.error('[BANS] Check failed (this request treated as logged out):', error);
    if (req.cookies?.token) delete req.cookies.token;
    next();
  }
}

export const siteBansRouter = Router();
siteBansRouter.get('/api/ban-status', async (req: Request, res: Response) => {
  try {
    const flags = await banStatus(req);
    res.set('Cache-Control', 'no-store');
    res.json({ ...flags, ...(flags.permabanned ? { message: PERMABAN_TEXT } : flags.umimatchBanned ? { umimatchMessage: UMIMATCH_BAN_TEXT } : {}) });
  } catch (error) {
    console.error('[BANS] Status failed:', error);
    res.json({ permabanned: false, umimatchBanned: false });
  }
});
