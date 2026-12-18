// README 22.034 (v3.6.6, 2026-12-17, Salem C): limited admins.
// The old tiers stay as they were: is_high_high_high_admin (top: everything in the Admin Hub) > is_high_high_admin (regional
// stores 1–30) > is_high_admin. A LIMITED admin (users.is_limited_admin = 1, e.g. user id 10 "uA", a high-high admin) reaches only
// the switches turned on for them, and nothing else that their tier would normally open:
//   users.is_traffic_viewer   1 = the Traffic button and every page in it that a top admin (who is not user id 1) sees;
//                                 who posted an anonymous UnionRadio/unionTV item stays hidden from them (unionradio-stats.ts)
//   users.is_radio_moderator  1 = Admin Hub → UnionRadio#15 moderation (radio-moderation.ts)
// Every check is made on the server (these helpers); hiding the buttons in the browser is only for looks.
// Undo by hand: uhub-sqlite-web → users → the row → set the switch to 0 (applies within 30 seconds).
import { db } from './db.js';

export type AdminPowers = { topAdmin: boolean; userOne: boolean; limited: boolean; trafficViewer: boolean; radioModerator: boolean; highHigh: boolean };
const NONE: AdminPowers = { topAdmin: false, userOne: false, limited: false, trafficViewer: false, radioModerator: false, highHigh: false };
const CACHE_MS = 30_000;
const cache = new Map<number, { powers: AdminPowers; at: number }>();

/** What the switches on a `users` row add up to (pure: tested in tests/admin-roles-22034.test.mjs). */
export function powersFromRow(row: Record<string, unknown> | null | undefined, userId?: number | null): AdminPowers {
  if (!row) return NONE;
  const on = (key: string) => Number(row[key]) === 1;
  const topAdmin = on('is_high_high_high_admin');
  const limited = !topAdmin && on('is_limited_admin');
  return {
    topAdmin,
    userOne: Number(userId ?? row.id) === 1,
    limited,
    trafficViewer: topAdmin || on('is_traffic_viewer'),
    radioModerator: topAdmin || on('is_radio_moderator'),
    highHigh: !limited && on('is_high_high_admin'), // a limited high-high admin does NOT get the regional stores
  };
}

export async function adminPowers(userId: number | null | undefined): Promise<AdminPowers> {
  if (!userId) return NONE;
  const hit = cache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.powers;
  const row = await db.selectFrom('users')
    .select(['id', 'is_high_high_high_admin', 'is_high_high_admin', 'is_limited_admin', 'is_traffic_viewer', 'is_radio_moderator'] as any)
    .where('id', '=', userId).executeTakeFirst().catch(() => undefined);
  const powers = powersFromRow(row as Record<string, unknown> | undefined, userId);
  cache.set(userId, { powers, at: Date.now() });
  if (cache.size > 5000) cache.clear();
  return powers;
}
export const forgetAdminPowers = (userId?: number) => { if (userId) cache.delete(userId); else cache.clear(); };

export const canViewTraffic = async (userId: number | null | undefined) => (await adminPowers(userId)).trafficViewer;
// 22.039 (Salem): "Lets remove everything umimatch related for user id 10" (uA). A limited admin has no UmiMatch at all (umimatch.ts,
// umimatch-stats.ts); the browser hides it too (includes/uhub/src/lib/umimatch-access.ts). Undo: return false here.
export const hasNoUmiMatch = async (userId: number | null | undefined) => (await adminPowers(userId)).limited;
/**
 * 22.039 (Salem): "uA is complete, anything traffic related except umimatch he can see." The Traffic pages that used to be user id 1's
 * only (17 Store sales, 18–19 Error traces, 20 Million-Pixel) now open for every admin with the Traffic button, to WATCH: anything
 * that changes something there stays with the top admins (see monitor.ts topAdminOnly). ~~user id 1 only~~ (out of date, 22.039).
 */
export function trafficWatchers(what: string) {
  return async (req: any, res: any, next: any) => {
    try {
      const powers = await adminPowers(req.user?.userId);
      if (!powers.trafficViewer && !powers.userOne) return res.status(403).json({ error: `Only the admins with the Traffic button can see ${what}.` });
      if (!['GET', 'HEAD'].includes(req.method) && !powers.topAdmin && !powers.userOne) return res.status(403).json({ error: 'You can watch Traffic, but only the top admins can press this.' });
      res.setHeader('Cache-Control', 'no-store, private');
      next();
    } catch (error) { next(error); }
  };
}
export const canModerateRadio = async (userId: number | null | undefined) => (await adminPowers(userId)).radioModerator;

/**
 * The admin fields the browser gets at log-in and from /api/auth/me. is_high_high_admin is the EFFECTIVE value (0 for a limited
 * admin, so the add-product window does not offer regional stores the server would refuse). WordPress's Traffic routes for
 * limited viewers (inc/uminion-security.php) read can_view_traffic.
 */
export function adminFieldsFor(row: Record<string, unknown>) {
  const p = powersFromRow(row);
  return {
    is_high_high_admin: p.highHigh ? 1 : 0,
    is_limited_admin: p.limited ? 1 : 0,
    can_view_traffic: p.trafficViewer ? 1 : 0,
    is_radio_moderator: p.radioModerator ? 1 : 0,
  };
}
