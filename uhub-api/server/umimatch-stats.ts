// README 13.046 (2026-12-13, Salem): "analytics and metrics on umimatch as its own page inside traffic buttons pages".
// Counts only (never who), read straight from the UmiMatch tables, for the last 24 hours, 7, 30, 90, 180 days and 1 year,
// plus button clicks inside UmiMatch from the anonymous click counter (logs.sqlite daily totals, area "UmiMatch").
//   GET /api/monitor/umimatch (top admin)
import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { hasNoUmiMatch } from './admin-roles.js'; // 22.039
import { sql, type RawBuilder } from 'kysely';
import { db } from './db.js';
import { dayOf, logsDb } from './monitor-db.js';

const PERIODS = [{ label: '24 hours', days: 1 }, { label: '7 days', days: 7 }, { label: '30 days', days: 30 }, { label: '90 days', days: 90 },
  { label: '180 days', days: 180 }, { label: '1 year', days: 365 }];
const DAY = 24 * 60 * 60 * 1000;
const LIKES = sql.raw("('like', 'super', 'game')"); // isLikeAction in umimatch-rules.ts

async function count(query: RawBuilder<{ n: number }>) {
  const result = await query.execute(db).catch(() => null);
  return Number(result?.rows[0]?.n ?? 0);
}

async function periodCounts(days: number) {
  const since = sql.raw(`datetime('now', '-${days * 24} hours')`);
  return {
    newProfiles: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchProfiles WHERE created_at >= ${since}`),
    left: await count(sql`SELECT COUNT(*) AS n FROM DeletedUmiMatchAccounts WHERE deleted_at >= ${since}`),
    swipes: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchSwipes WHERE created_at >= ${since}`),
    likes: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchSwipes WHERE action = 'like' AND created_at >= ${since}`),
    skips: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchSwipes WHERE action = 'skip' AND created_at >= ${since}`),
    supah: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchSwipes WHERE action = 'super' AND created_at >= ${since}`),
    gameInvites: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchSwipes WHERE action = 'game' AND created_at >= ${since}`),
    photoLikes: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchSwipes WHERE photo_index IS NOT NULL AND created_at >= ${since}`),
    answerLikes: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchSwipes WHERE prompt_index IS NOT NULL AND created_at >= ${since}`),
    swipers: await count(sql`SELECT COUNT(DISTINCT user_id) AS n FROM UmiMatchSwipes WHERE created_at >= ${since}`),
    // A match = both liked each other; it counts in the period when the second like came.
    matches: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchSwipes a JOIN UmiMatchSwipes b ON b.user_id = a.target_user_id AND b.target_user_id = a.user_id
      WHERE a.user_id < a.target_user_id AND a.action IN ${LIKES} AND b.action IN ${LIKES} AND MAX(a.created_at, b.created_at) >= ${since}`),
    messages: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchMessages WHERE created_at >= ${since}`),
    messagers: await count(sql`SELECT COUNT(DISTINCT sender_id) AS n FROM UmiMatchMessages WHERE created_at >= ${since}`),
    scamWarnings: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchMessages WHERE scam_warning IS NOT NULL AND scam_warning != '' AND scam_warning != 0 AND created_at >= ${since}`),
    voiceNotes: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchVoiceNotes WHERE created_at >= ${since}`),
    games: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchGames WHERE created_at >= ${since}`),
    gamesFinished: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchGames WHERE status != 'playing' AND updated_at >= ${since}`),
    reactions: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchReactions WHERE created_at >= ${since}`),
    photoFlips: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchPhotoFlips WHERE created_at >= ${since}`),
    blocks: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchBlocks WHERE created_at >= ${since}`),
    reports: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchReports WHERE created_at >= ${since}`),
    bans: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchBans WHERE created_at >= ${since}`),
    clicks: (logsDb.prepare("SELECT COALESCE(SUM(n), 0) AS n FROM daily WHERE metric = 'click_area' AND key LIKE '%UmiMatch%' AND day >= ?").get(dayOf(Date.now() - (days - 1) * DAY)) as { n: number }).n,
  };
}

async function umiMatchPage() {
  const periods = [];
  for (const p of PERIODS) periods.push({ ...p, ...(await periodCounts(p.days)) });
  const now = {
    enrolled: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchProfiles WHERE is_enrolled = 1 AND deleted_at IS NULL`),
    withArea: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchProfiles WHERE is_enrolled = 1 AND deleted_at IS NULL AND area_lat IS NOT NULL`),
    withVoice: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchProfiles WHERE is_enrolled = 1 AND deleted_at IS NULL AND voice_file IS NOT NULL AND voice_file != ''`),
    notifyOn: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchProfiles WHERE is_enrolled = 1 AND deleted_at IS NULL AND notify_opt_in = 1`),
    hiddenTown: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchProfiles WHERE is_enrolled = 1 AND deleted_at IS NULL AND hide_town = 1`),
    openReports: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchReports WHERE status = 'open'`),
    bans: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchBans`),
    permabans: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchBans WHERE kind = 'permaban'`),
    gamesPlaying: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchGames WHERE status = 'playing'`),
    pairs: await count(sql`SELECT COUNT(*) AS n FROM UmiMatchPairs`),
  };
  const intentions = (await sql<{ key: string; n: number }>`SELECT COALESCE(NULLIF(intention, ''), 'not set') AS key, COUNT(*) AS n FROM UmiMatchProfiles
    WHERE is_enrolled = 1 AND deleted_at IS NULL GROUP BY key ORDER BY n DESC`.execute(db).catch(() => ({ rows: [] }))).rows;
  const daily = (await sql<{ day: string; swipes: number; messages: number }>`
    SELECT d.day, (SELECT COUNT(*) FROM UmiMatchSwipes s WHERE substr(s.created_at, 1, 10) = d.day) AS swipes,
      (SELECT COUNT(*) FROM UmiMatchMessages m WHERE substr(m.created_at, 1, 10) = d.day) AS messages
    FROM (SELECT DISTINCT substr(created_at, 1, 10) AS day FROM UmiMatchSwipes WHERE created_at >= datetime('now', '-30 days')
      UNION SELECT DISTINCT substr(created_at, 1, 10) FROM UmiMatchMessages WHERE created_at >= datetime('now', '-30 days')) d ORDER BY d.day`
    .execute(db).catch(() => ({ rows: [] }))).rows;
  return { periods, now, intentions, daily };
}

export function addUmiMatchStatsRoutes(router: Router, admin: RequestHandler[]) {
  router.get('/api/monitor/umimatch', ...admin, async (req: Request, res: Response, next: NextFunction) => {
    // 22.039 (Salem): uA (user id 10) sees every Traffic page except this one.
    if (await hasNoUmiMatch(req.user?.userId)) { res.status(403).json({ error: 'UmiMatch is turned off for this account.' }); return; }
    try { res.json(await umiMatchPage()); } catch (error) { next(error); }
  });
}
