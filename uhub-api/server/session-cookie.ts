// 21.002 (V3.06): ONE place that makes and clears the login cookie, and that knows each account's token_version.
//
// The login cookie ("token") now:
//   - lasts 7 days (maxAge), the same as the token inside it, so it survives closing the browser;
//   - has path "/" so every page of www.uminion.com (and its /slashes) sends it;
//   - stays httpOnly, Secure in production and SameSite=Strict;
//   - has NO Domain, so it belongs to www.uminion.com only (a future quest in README 21 explains subdomains).
// token_version: each account has users.token_version (0 at first). Every token carries it as "tv". Raising the number
// (password change, "log out everywhere", an admin action) makes every older token stop working at once.
import type { Response } from 'express';
import jwt from 'jsonwebtoken';
import { db } from './db.js';
import { JWT_SECRET } from './auth-middleware.js';

export const LOGIN_DAYS = 7;
const MAX_AGE_MS = LOGIN_DAYS * 86400_000;
const cookieBase = () => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/' });

const versionCache = new Map<number, { v: number; at: number }>();
const CACHE_MS = 30_000;

/** The account's current token_version (0 when the column or row is missing). Remembered for 30 seconds. */
export async function currentTokenVersion(userId: number): Promise<number> {
  const hit = versionCache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.v;
  let v = 0;
  try {
    const row = await db.selectFrom('users').select('token_version').where('id', '=', userId).executeTakeFirst();
    v = Number(row?.token_version) || 0;
  } catch { v = 0; }
  versionCache.set(userId, { v, at: Date.now() });
  if (versionCache.size > 5000) versionCache.clear();
  return v;
}

/** True when the token's tv still matches the account (a token without tv counts as 0). */
export async function tokenVersionOk(userId: number, tv: unknown): Promise<boolean> {
  return (Number(tv) || 0) === await currentTokenVersion(userId);
}

/** Ends every login of this account on every device (the next request is logged out). */
export async function bumpTokenVersion(userId: number): Promise<number> {
  const { sql } = await import('kysely');
  await sql`UPDATE users SET token_version = COALESCE(token_version, 0) + 1 WHERE id = ${userId}`.execute(db);
  versionCache.delete(userId);
  return currentTokenVersion(userId);
}

export async function issueLoginCookie(res: Response, user: { id: number; username: string }) {
  const tv = await currentTokenVersion(user.id);
  const token = jwt.sign({ userId: user.id, username: user.username, tv }, JWT_SECRET, { expiresIn: `${LOGIN_DAYS}d` });
  res.cookie('token', token, { ...cookieBase(), maxAge: MAX_AGE_MS });
  return token;
}

export function clearLoginCookie(res: Response) {
  res.cookie('token', '', { ...cookieBase(), expires: new Date(0) });
}
