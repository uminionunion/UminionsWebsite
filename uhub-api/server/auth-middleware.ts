import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

// Quest 24 (2026-12-12): the ONE place that reads the sign-in secret, and the one login check for every route.
// (The weak fallback value is a security matter for the security quests; behaviour is unchanged here.)
export const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-key';

interface UserPayload {
  userId: number;
  username: string;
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
    return jwt.verify(token, JWT_SECRET) as UserPayload;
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
