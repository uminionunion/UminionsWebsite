// README 13.044 (2026-12-13, Salem): shared checks for the "talking" parts of uminion.com outside UmiMatch: chat rooms,
// friends + direct messages, and the World Feed.
//   isTopAdmin        is_high_high_high_admin = 1 (the admin who reviews reports)
//   isTalkingBanned   a "talking ban" set by the top admin from a report: no chat messages, direct messages, friend
//                     requests, World Feed posts or comments. Everything else on the site still works.
//   eitherBlocked     one of the two people blocked the other (friends.ts `blocked_users`)
import { db } from './db.js';

const BAN_CACHE_MS = 30_000;
const banCache = new Map<number, { banned: boolean; at: number }>();

export async function isTalkingBanned(userId: number | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const hit = banCache.get(userId);
  if (hit && Date.now() - hit.at < BAN_CACHE_MS) return hit.banned;
  const row = await db.selectFrom('CommunityBans').select('id').where('user_id', '=', userId).executeTakeFirst();
  banCache.set(userId, { banned: !!row, at: Date.now() });
  if (banCache.size > 5000) banCache.clear();
  return !!row;
}

/** Called after a ban or unban so it applies at once. */
export const forgetBan = (userId: number) => banCache.delete(userId);

export const TALKING_BANNED_TEXT = 'Your account can no longer post or send messages here. Everything else still works.';

export async function isTopAdmin(userId: number | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const row = await db.selectFrom('users').select('is_high_high_high_admin').where('id', '=', userId).executeTakeFirst();
  return Number(row?.is_high_high_high_admin) === 1;
}

export async function eitherBlocked(a: number, b: number): Promise<boolean> {
  const row = await db.selectFrom('blocked_users').select('id')
    .where(eb => eb.or([
      eb.and([eb('blocker_id', '=', a), eb('blocked_id', '=', b)]),
      eb.and([eb('blocker_id', '=', b), eb('blocked_id', '=', a)]),
    ])).executeTakeFirst();
  return !!row;
}

/** A positive whole number from a body/route value, or null. */
export function asUserId(value: unknown): number | null {
  const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d{1,10}$/.test(value) ? Number(value) : NaN;
  return Number.isInteger(n) && n > 0 ? n : null;
}
