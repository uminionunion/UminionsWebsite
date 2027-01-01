// README-UnionWaterfall11.md (V5.01.01): UnionWaterfall#11's numbers for the Traffic window (page 22 "UnionWaterfall#11", every Traffic viewer,
// watch only) and its logs.
//
//   Kept for good, in database.sqlite: every posting (WaterfallPosts, with why it was rejected), applies (WaterfallApplications), tiles,
//                                      businesses and their verdicts, paid tier periods, conversations, bans, reports and every user id 1
//                                      action (WaterfallAdminLog).
//   Daily totals, in database.sqlite:  WaterfallDaily (views, clicks, contributions, top-3 and featured showings), 400 days.
//   Who saw what, in database.sqlite:  WaterfallSeen, 7 days (only to count each viewer once a day), then deleted.
//   In logs.sqlite (monitor-db.ts):    metric 'waterfall' = what the server saw (posts, rejected, contested, applies, opens, refusals …),
//                                      metric 'waterfall_click' = the window's buttons. Raw requests 7 days, errors 90 days (the site's rule).
//   GET /api/monitor/waterfall
import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { sql } from 'kysely';
import { db } from './db.js';
import { dayOf, logsDb, stat } from './monitor-db.js';
import { trafficWatchers } from './admin-roles.js';

/** One UnionWaterfall#11 event for the daily totals. Never throws. */
export function noteWaterfall(kind: string, value = 0) {
  try { if (/^[a-z_]{2,40}$/.test(kind)) stat('waterfall', kind, Math.max(0, Math.round(value))); } catch { /* logging never breaks the board */ }
}

// The window's buttons, sent by the browser beacon (lib/site-monitor.ts trackWaterfall) as kind 'waterfall'. Only these names count.
export const WATERFALL_ACTIONS = new Set([
  'open', 'close', 'tab work', 'tab workers', 'search', 'load more', 'apply', 'open link', 'open screenshot', 'open cv', 'post link', 'post picture',
  'post business', 'save tile', 'open traffic', 'message', 'reveal', 'contest', 'report', 'buy tier', 'open threads', 'camera', 'ticker', 'profile shares', 'hide shares',
]);
export function noteWaterfallClick(name: unknown) {
  const value = typeof name === 'string' ? name.trim().toLowerCase().slice(0, 40) : '';
  if (WATERFALL_ACTIONS.has(value)) stat('waterfall_click', value);
}

const PERIODS = [{ label: '24 hours', days: 1 }, { label: '7 days', days: 7 }, { label: '30 days', days: 30 }, { label: '90 days', days: 90 }, { label: '1 year', days: 365 }];
const DAY = 86_400_000;
const num = (value: unknown) => Number(value ?? 0) || 0;
function dailyTotals(metric: string, fromDay: string) {
  const rows = logsDb.prepare('SELECT key, SUM(n) AS n FROM daily WHERE metric = ? AND day >= ? GROUP BY key').all(metric, fromDay) as { key: string; n: number }[];
  return Object.fromEntries(rows.map(r => [r.key, num(r.n)]));
}

export async function waterfallPage() {
  const periods = [];
  for (const { label, days } of PERIODS) {
    const since = new Date(Date.now() - days * DAY).toISOString();
    const posts = (await sql<{ all: number; live: number; rejected: number; posters: number }>`SELECT COUNT(*) AS "all", COALESCE(SUM(status IN ('live','contested')), 0) AS live,
      COALESCE(SUM(status = 'rejected'), 0) AS rejected, COUNT(DISTINCT user_id) AS posters FROM WaterfallPosts WHERE is_example = 0 AND created_at >= ${since}`.execute(db)).rows[0];
    const applies = (await sql<{ n: number; people: number }>`SELECT COUNT(*) AS n, COUNT(DISTINCT user_id) AS people FROM WaterfallApplications WHERE created_at >= ${since}`.execute(db)).rows[0];
    const fromDay = dayOf(Date.now() - (days - 1) * DAY);
    periods.push({ label, days, posts: num(posts?.all), live: num(posts?.live), rejected: num(posts?.rejected), posters: num(posts?.posters),
      applies: num(applies?.n), appliers: num(applies?.people), server: dailyTotals('waterfall', fromDay), clicks: dailyTotals('waterfall_click', fromDay) });
  }
  const bySource = (await sql<{ source: string; n: number }>`SELECT source, COUNT(*) AS n FROM WaterfallPosts WHERE is_example = 0 AND status IN ('live','contested') GROUP BY source ORDER BY n DESC`.execute(db)).rows
    .map(r => ({ source: r.source, n: num(r.n) }));
  const totals = (await sql<{ profiles: number; aiProfiles: number; roles: number; looking: number; resumeOpens: number; aiMailTokens: number; businesses: number; verified: number; waiting: number; contested: number; bans: number; reports: number; threads: number }>`
    SELECT (SELECT COUNT(*) FROM WaterfallProfiles WHERE is_example = 0) AS profiles,
      (SELECT COUNT(*) FROM WaterfallProfiles WHERE is_example = 0 AND is_ai = 1) AS aiProfiles,
      (SELECT COUNT(*) FROM WaterfallRoles WHERE is_example = 0) AS roles,
      (SELECT COUNT(*) FROM WaterfallProfiles WHERE is_example = 0 AND looking = 1) AS looking,
      (SELECT COUNT(*) FROM WaterfallResumeLog WHERE action = 'resume') AS resumeOpens,
      (SELECT COALESCE(SUM(tokens), 0) FROM WaterfallAiMails) AS aiMailTokens,
      (SELECT COUNT(*) FROM WaterfallBusinesses WHERE is_example = 0) AS businesses,
      (SELECT COUNT(*) FROM WaterfallBusinesses WHERE is_example = 0 AND status = 'verified') AS verified,
      (SELECT COUNT(*) FROM WaterfallBusinesses WHERE is_example = 0 AND status = 'waiting') AS waiting,
      (SELECT COUNT(*) FROM WaterfallPosts WHERE status = 'contested') AS contested,
      (SELECT COUNT(*) FROM WaterfallBans WHERE lifted_at IS NULL AND (until IS NULL OR until > ${new Date().toISOString()})) AS bans,
      (SELECT COUNT(*) FROM WaterfallReports WHERE status = 'open') AS reports,
      (SELECT COUNT(*) FROM WaterfallThreads) AS threads`.execute(db)).rows[0];
  const tiers = (await sql<{ tier: string; n: number }>`SELECT tier, COUNT(*) AS n FROM WaterfallBusinesses WHERE is_example = 0 AND tier_until > ${new Date().toISOString()} GROUP BY tier`.execute(db)).rows;
  const paid = (await sql<{ cents: number; n: number }>`SELECT COALESCE(SUM(cents), 0) AS cents, COUNT(*) AS n FROM WaterfallTierPayments`.execute(db)).rows[0];
  const rejectReasons = (await sql<{ reason: string; n: number }>`SELECT COALESCE(reason, '(none)') AS reason, COUNT(*) AS n FROM WaterfallPosts
    WHERE is_example = 0 AND status IN ('rejected','contested') GROUP BY reason ORDER BY n DESC LIMIT 8`.execute(db)).rows.map(r => ({ reason: r.reason, n: num(r.n) }));
  const topContributors = (await sql<{ user_id: number; username: string | null; n: number }>`SELECT p.user_id, u.username, COUNT(*) AS n FROM WaterfallPosts p
    LEFT JOIN users u ON u.id = p.user_id WHERE p.is_example = 0 AND p.kind IN ('link','picture') AND p.status IN ('live','contested')
    AND p.created_at >= ${new Date(Date.now() - 7 * DAY).toISOString()} GROUP BY p.user_id ORDER BY n DESC LIMIT 10`.execute(db)).rows.map(r => ({ ...r, n: num(r.n) }));
  const adminLog = (await sql<{ id: number; at: string; action: string; post_id: number | null; target_user_id: number | null }>`SELECT id, created_at AS at, action, post_id,
    target_user_id FROM WaterfallAdminLog ORDER BY id DESC LIMIT 30`.execute(db)).rows;
  return {
    periods, bySource, rejectReasons, topContributors, adminLog,
    totals: { profiles: num(totals?.profiles), aiProfiles: num(totals?.aiProfiles), roles: num(totals?.roles), looking: num(totals?.looking), resumeOpens: num(totals?.resumeOpens), aiMailTokens: num(totals?.aiMailTokens), businesses: num(totals?.businesses), verified: num(totals?.verified),
      waiting: num(totals?.waiting), contested: num(totals?.contested), bans: num(totals?.bans), reports: num(totals?.reports), threads: num(totals?.threads) },
    tiers: tiers.map(t => ({ tier: t.tier, n: num(t.n) })), tierPayments: { cents: num(paid?.cents), n: num(paid?.n) },
  };
}

export function addWaterfallStatsRoutes(router: Router, authenticate: RequestHandler) {
  const watchers = trafficWatchers('the UnionWaterfall#11 numbers') as RequestHandler;
  router.get('/api/monitor/waterfall', authenticate, watchers, async (_req: Request, res: Response, next: NextFunction) => {
    try { res.set('Cache-Control', 'no-store, private').json(await waterfallPage()); } catch (error) { next(error); }
  });
}
