// README 21.002 (V3.06): small request checks that run before every /api route (wired in index.ts).
import type { Request, Response, NextFunction } from 'express';
import { readTokenUser } from './auth-middleware.js';

/** The websites allowed to send signed-in requests. Same list as the live connections (index.ts SOCKET_ORIGINS). */
export function allowedOrigins(): Set<string> {
  return new Set(['https://uminion.com', 'https://www.uminion.com',
    ...(process.env.NODE_ENV === 'production' ? [] : [`http://localhost:${process.env.VITE_PORT || 3000}`]),
    ...String(process.env.UMINION_ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)]);
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
// Server-to-server doors that never carry the login cookie and check their own signature/one-time code instead.
export const CSRF_EXEMPT = [
  /^\/api\/store\/webhooks\/?$/i, // WooCommerce webhooks (signed, store-webhooks)
  /^\/api\/store\/internal\//i, // WordPress → uHub nudges (inside Docker only, store-bridge)
  /^\/api\/csp-report\/?$/i, // browsers' report-only CSP reports
  /^\/api\/monitor\/beacon\/?$/i, // anonymous page counters (sendBeacon)
];

function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try { return new URL(value).origin; } catch { return null; }
}

/**
 * CSRF guard (the uHub's replacement for the old PHP $_SESSION['csrf_token'], which never protected anything).
 * A request that CHANGES something and carries the login cookie must come from one of our own pages: its Origin (or, when a
 * browser leaves Origin out, its Referer) must be www.uminion.com / uminion.com / the address the page was opened on.
 * Requests with neither header are not from a browser page (a browser always sends Origin on these), so they pass;
 * SameSite=Strict on the cookie is the second lock. Undo: remove `app.use(csrfOriginGuard)` in index.ts.
 */
export function csrfOriginGuard(req: Request, res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method) || !req.path.startsWith('/api/')) return next();
  if (CSRF_EXEMPT.some(pattern => pattern.test(req.path))) return next();
  if (!req.cookies?.token) return next(); // nothing to forge without a login
  const origin = originOf(req.get('origin')) || originOf(req.get('referer'));
  if (!origin) return next();
  if (allowedOrigins().has(origin)) return next();
  const forwardedHost = String(req.get('x-forwarded-host') || '').split(',')[0].trim();
  const host = forwardedHost || req.get('host') || '';
  try { if (host && new URL(origin).host === host) return next(); } catch { /* falls through */ }
  console.warn(`[CSRF] Refused ${req.method} ${req.path} from ${origin.slice(0, 80)}`);
  return res.status(403).json({ error: 'This request did not come from a uminion.com page.', message: 'Refused (CSRF check).' });
}

/** True when the request carries a valid login token (checked only for its signature here; bans etc. run later). */
export const hasSignedInToken = (req: Request) => !!readTokenUser(req.cookies?.token);

/** Simple in-memory "N per window" counter, keyed by anything (user id, socket id, address). */
export function makeRateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, { count: number; start: number }>();
  return (key: string): boolean => {
    const now = Date.now();
    const hit = hits.get(key);
    if (!hit || now - hit.start > windowMs) {
      hits.set(key, { count: 1, start: now });
      if (hits.size > 20000) { for (const [k, v] of hits) if (now - v.start > windowMs) hits.delete(k); }
      return true;
    }
    hit.count += 1;
    return hit.count <= limit;
  };
}
