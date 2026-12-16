import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { randomBytes } from 'crypto';

// Quest 24 (2026-12-12): the ONE place that reads the sign-in secret, and the one login check for every route.
// 21.002 (V3.06): there is no built-in fallback secret any more. The old code fell back to a value written in this public
// repository, so anyone could have made their own login token if JWT_SECRET was ever missing.
//   - production (NODE_ENV=production): the API refuses to start without JWT_SECRET;
//   - anywhere else (tests, local preview): a random secret is made for this run only (logins end when it restarts);
//   - a weak value (shorter than 32 characters, or a known placeholder) gives a loud warning in the log.
// Undo: put back `export const JWT_SECRET = process.env.JWT_SECRET || '<anything>'` (not advised).
const WEAK_SECRETS = new Set(['secret004', 'changeme', 'your-super-secret-key', 'secret', 'jwtsecret']);
function loadSecret(): string {
  const value = String(process.env.JWT_SECRET || '').trim();
  if (!value) {
    if (process.env.NODE_ENV === 'production') {
      console.error('[AUTH] JWT_SECRET is not set. The uHub API will not start without it (README 21.002).');
      process.exit(1);
    }
    console.warn('[AUTH] JWT_SECRET is not set: using a random secret for this run only (logins end on restart).');
    return randomBytes(48).toString('base64url');
  }
  if (value.length < 32 || WEAK_SECRETS.has(value.toLowerCase())) {
    console.warn('[AUTH] JWT_SECRET looks weak (shorter than 32 characters or a placeholder). Rotate it (README 21.002, optional quest 0).');
  }
  return value;
}
export const JWT_SECRET = loadSecret();

interface UserPayload {
  userId: number;
  username: string;
  /** 21.002: the account's token_version when this token was made (missing in older tokens = 0). */
  tv?: number;
}

// Extend the Express Request interface to include the user property
declare global {
  namespace Express {
    interface Request {
      user?: UserPayload;
    }
  }
}

/** Returns the signed-in user from a login token, or null if there is none or it isn't valid. */
export function readTokenUser(token: string | undefined | null): UserPayload | null {
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET) as UserPayload;
    if (!payload || !Number.isInteger(Number(payload.userId))) return null;
    return payload;
  } catch {
    return null;
  }
}

export const authenticate = (req: Request, res: Response, next: NextFunction) => {
  const token = req.cookies?.token;

  // Quest 24: both `message` and `error` are sent, so callers of the old index.ts authMiddleware ({ error }) keep working.
  if (!token) {
    return res.status(401).json({ message: 'Authentication required. No token provided.', error: 'Not authenticated' });
  }

  const payload = readTokenUser(token);
  if (!payload) {
    return res.status(401).json({ message: 'Invalid or expired token.', error: 'Invalid token' });
  }
  req.user = payload;
  next();
};

export const authenticateOptional = (req: Request, _res: Response, next: NextFunction) => {
  const token = req.cookies?.token;
  if (token) req.user = readTokenUser(token) ?? undefined;
  next();
};

// Alias for compatibility with memes.ts
export const requireAuth = authenticate;
