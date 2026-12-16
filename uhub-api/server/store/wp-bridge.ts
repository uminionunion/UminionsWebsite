// README 21.007 (V3.06): how the uHub API talks to WordPress/WooCommerce, safely and only inside Docker.
//
//   uHub API  ──POST http://wordpress/?rest_route=/uminion/v1/store/<route>──▶  WordPress (astra-child/inc/uminion-store-bridge.php)
//              header X-Uminion-Store-Code: <id>.<one-time code>
//   WordPress ──GET  http://uhub-api:4001/api/store/internal/verify?id=..&code=..&route=..──▶ uHub API  ("yes, I asked for that")
//
// The code works once, for one route, for 2 minutes. Both doors refuse anything that came through the public website
// (Apache adds X-Forwarded-For to everything it forwards), so nobody outside can call them. No shared password is needed.
// The same pattern already carries the alert emails (monitor-extras.ts → uminion-traffic.php).
import { randomBytes, timingSafeEqual } from 'crypto';
import type { Request } from 'express';

export const wpInternal = () => (process.env.UMINION_WP_INTERNAL || 'http://wordpress').replace(/\/$/, '');
export const fromInsideDockerOnly = (req: Request) => !req.headers['x-forwarded-for'] && !req.headers['x-real-ip'] && !req.headers.forwarded;

const codes = new Map<string, { code: string; route: string; until: number }>();
function newCode(route: string) {
  const id = randomBytes(9).toString('hex');
  const code = randomBytes(24).toString('hex');
  const now = Date.now();
  for (const [key, value] of codes) if (value.until < now) codes.delete(key);
  codes.set(id, { code, route, until: now + 120_000 });
  return `${id}.${code}`;
}
/** WordPress asks: did you give out this code for this route? One use only. */
export function verifyCode(id: string, code: string, route: string): boolean {
  const found = codes.get(id);
  if (!found || found.until < Date.now() || found.route !== route) return false;
  const a = Buffer.from(found.code);
  const b = Buffer.from(String(code));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return false;
  codes.delete(id);
  return true;
}

export class WordPressError extends Error {
  constructor(message: string, public status: number, public answer: unknown) { super(message); }
}

/** Calls one store route in WordPress. Throws WordPressError when WordPress or WooCommerce answers with a problem. */
export async function wpStore<T = any>(route: string, body: Record<string, unknown> = {}, timeoutMs = 30_000): Promise<T> {
  const response = await fetch(`${wpInternal()}/?rest_route=/uminion/v1/store/${route}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Uminion-Store-Code': newCode(route), 'User-Agent': 'UminionStoreBridge/1.0' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text();
  let answer: any = null;
  try { answer = text ? JSON.parse(text) : null; } catch { answer = { raw: text.slice(0, 300) }; }
  if (!response.ok || answer?.ok === false) {
    throw new WordPressError(answer?.error || answer?.message || `WordPress answered ${response.status}`, response.status, answer);
  }
  return answer as T;
}
