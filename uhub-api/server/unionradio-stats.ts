// README 13.054 (Salem, questions B + L + M): the Traffic window's "UnionRadio" page (top admin only).
//   GET  /api/monitor/unionradio                      numbers for 24 hours … 1 year, who uploads the most, problems, reports
//   POST /api/monitor/unionradio/reports/:id/handled  marks a report handled
//   POST /api/monitor/unionradio/episodes/:id/delete  deletes an episode (or talk) by its ID number, with its file
// Uploads, favorites, votes… are counted from the radio tables; airings and problems from the UnionRadio log
// (unionradio-log.ts: normal rows 7 days, failed rows 90 days; daily totals kept, so periods reach back a year).
// Who uploads the most is shown by username on purpose (Salem: to check on someone sending thousands of talks);
// it changes nothing for them.
import { softDelete } from './soft-delete.js';
import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { promises as fs } from 'fs';
import { sql, type RawBuilder } from 'kysely';
import { db } from './db.js';
import { dayOf, ERROR_KEEP_DAYS, logsDb, RAW_KEEP_DAYS } from './monitor-db.js';
import { noteRadio, recentMediaDebug } from './unionradio-log.js';
import { audienceNow } from './unionradio-audience.js';
import { uploadedFilePath } from './unionradio.js';
import { isTopAdmin } from './community.js'; // 22.034
const userOf = (req: Request) => Number((req as any).user?.userId) || null;

const PERIODS = [{ label: '24 hours', days: 1 }, { label: '7 days', days: 7 }, { label: '30 days', days: 30 }, { label: '90 days', days: 90 },
  { label: '180 days', days: 180 }, { label: '1 year', days: 365 }];
const DAY = 24 * 60 * 60 * 1000;
const LOGGED = ['upload_episode', 'upload_talk', 'upload_refused', 'upload_failed', 'on_air', 'not_aired', 'aired', 'play_error', 'reported', 'admin_delete'] as const;

async function count(query: RawBuilder<{ n: number }>) {
  const result = await query.execute(db).catch(() => null);
  return Number(result?.rows[0]?.n ?? 0);
}
const logged = (kind: string, days: number) =>
  Number((logsDb.prepare("SELECT COALESCE(SUM(n), 0) AS n FROM daily WHERE metric = 'radio' AND key = ? AND day >= ?").get(kind, dayOf(Date.now() - (days - 1) * DAY)) as { n: number }).n);

async function periodCounts(days: number) {
  const since = sql.raw(`datetime('now', '-${days * 24} hours')`);
  const sinceIso = new Date(Date.now() - days * DAY).toISOString();
  const nowIso = new Date().toISOString();
  return {
    // From the radio tables.
    episodes: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE kind = 'episode' AND created_at >= ${since}`), // 13.059: sound only (unionTV has its own page)
    talks: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE kind = 'talk' AND created_at >= ${since}`),
    uploaders: await count(sql`SELECT COUNT(DISTINCT user_id) AS n FROM UserBroadcastEpisodes WHERE created_at >= ${since}`),
    scheduled: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE scheduled_at >= ${sinceIso} AND scheduled_at <= ${nowIso} AND media_url IS NOT NULL`),
    airedTables: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE last_played_at >= ${sinceIso}`),
    couldNotMeasure: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE duration_seconds = 0 AND scheduled_at >= ${sinceIso} AND scheduled_at <= ${nowIso}`),
    broadcastsMade: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcasts WHERE created_at >= ${since}`),
    favorites: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodeFavorites WHERE created_at >= ${since}`),
    broadcastFavorites: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastFavorites WHERE created_at >= ${since}`),
    follows: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcasterFollows WHERE created_at >= ${since}`),
    reminders: await count(sql`SELECT COUNT(*) AS n FROM UnionRadioReminders WHERE created_at >= ${since}`),
    votes: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodeVotes WHERE created_at >= ${since}`),
    comments: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodeComments WHERE created_at >= ${since}`),
    // 13.055: radio reports are in the one `reports` table (context episode / talk / broadcast).
    reports: await count(sql`SELECT COUNT(*) AS n FROM reports WHERE context IN ('episode', 'talk', 'broadcast') AND created_at >= ${since}`),
    // 13.055 (Salem, question J): the longest the shared talk queue got (daily highest, kept a year).
    queuePeak: Number((logsDb.prepare("SELECT COALESCE(MAX(max), 0) AS n FROM daily WHERE metric = 'radio_queue' AND key = 'talks' AND day >= ?")
      .get(dayOf(Date.now() - (days - 1) * DAY)) as { n: number }).n),
    // From the UnionRadio log's daily totals (counted from 13.054 on).
    ...Object.fromEntries(LOGGED.map(kind => [kind, logged(kind, days)])),
  };
}

async function topUploaders(days: number, named = true) {
  const since = sql.raw(`datetime('now', '-${days * 24} hours')`);
  const onlyNamed = sql.raw(named ? '' : 'AND e.is_anonymous = 0'); // 22.034: a limited viewer's list leaves anonymous posts out
  const result = await sql<{ user_id: number; username: string | null; talks: number; episodes: number; total: number; last_at: string }>`
    SELECT e.user_id, u.username, SUM(e.kind = 'talk') AS talks, SUM(e.kind != 'talk') AS episodes, COUNT(*) AS total, MAX(e.created_at) AS last_at
    FROM UserBroadcastEpisodes e LEFT JOIN users u ON u.id = e.user_id
    WHERE e.created_at >= ${since} ${onlyNamed} GROUP BY e.user_id ORDER BY total DESC LIMIT 15`.execute(db).catch(() => ({ rows: [] }));
  return result.rows.map(r => ({ ...r, talks: Number(r.talks), episodes: Number(r.episodes), total: Number(r.total) }));
}

async function unionRadioPage(topAdmin = true) {
  const periods = [];
  for (const p of PERIODS) periods.push({ ...p, ...(await periodCounts(p.days)), top: await topUploaders(p.days, topAdmin) });
  const nowIso = new Date().toISOString();
  const now = {
    onAir: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE scheduled_at <= ${nowIso} AND duration_seconds > 0 AND last_played_at IS NULL AND media_url IS NOT NULL`),
    talksWaiting: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE kind = 'talk' AND scheduled_at > ${nowIso}`),
    upcoming: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE kind != 'talk' AND scheduled_at > ${nowIso}`),
    archive: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE play_count > 0`),
    broadcasts: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcasts`),
    openReports: await count(sql`SELECT COUNT(*) AS n FROM reports WHERE context IN ('episode', 'talk', 'broadcast') AND coalesce(status, 'open') = 'open'`),
    ...audienceNow(),
    showcases: await count(sql`SELECT COUNT(*) AS n FROM users WHERE radio_favorites_public = 1`),
  };
  // Everything that went wrong (kept 90 days), newest first, with the ID numbers to look up.
  const problems = logsDb.prepare(`SELECT id, ts, kind, episode_id, broadcast_id, user_id, note FROM radio_events WHERE ok = 0 AND kind != 'reported'
    ORDER BY ts DESC LIMIT 80`).all() as { id: number; ts: number; kind: string; episode_id: number | null; broadcast_id: number | null; user_id: number | null; note: string | null }[];
  const recent = logsDb.prepare('SELECT id, ts, kind, ok, episode_id, broadcast_id, user_id, note FROM radio_events ORDER BY ts DESC LIMIT 60').all() as typeof problems;
  const userIds = [...new Set([...problems, ...recent].map(p => p.user_id).filter((id): id is number => !!id))];
  const names = new Map((userIds.length ? await db.selectFrom('users').select(['id', 'username']).where('id', 'in', userIds).execute() : []).map(u => [u.id, u.username]));
  const withName = <T extends { user_id: number | null }>(rows: T[]) => rows.map(r => ({ ...r, username: r.user_id ? names.get(r.user_id) || null : null }));
  // 13.055: radio reports now live in `reports` (shown with every other report in the Reports list on this page).
  const reports = (await sql<{ id: number; reporter: string | null; reporter_id: number; episode_id: number | null; broadcast_id: number | null; reason: string; status: string;
    created_at: string; episode_name: string | null; broadcast_name: string | null; host: string | null; episode_exists: number }>`
    SELECT r.id, u.username AS reporter, r.reporter_id, json_extract(r.evidence, '$.episodeId') AS episode_id, json_extract(r.evidence, '$.broadcastId') AS broadcast_id,
      r.reason, coalesce(r.status, 'open') AS status, r.created_at, e.name AS episode_name, b.name AS broadcast_name, h.username AS host, (e.id IS NOT NULL) AS episode_exists
    FROM reports r LEFT JOIN users u ON u.id = r.reporter_id LEFT JOIN UserBroadcastEpisodes e ON e.id = json_extract(r.evidence, '$.episodeId')
    LEFT JOIN UserBroadcasts b ON b.id = json_extract(r.evidence, '$.broadcastId') LEFT JOIN users h ON h.id = r.reported_id
    WHERE r.context IN ('episode', 'talk', 'broadcast')
    ORDER BY (coalesce(r.status, 'open') = 'open') DESC, r.created_at DESC LIMIT 60`.execute(db).catch(() => ({ rows: [] }))).rows;
  // 13.055 (Salem, question G): who heard each airing (newest 80), with the episode's name and host.
  const audienceRows = logsDb.prepare('SELECT * FROM radio_audience ORDER BY started_at DESC LIMIT 80').all() as ({ episode_id: number; user_id: number | null } & Record<string, unknown>)[];
  const audienceIds = audienceRows.map(a => a.episode_id);
  const audienceNames = new Map((audienceIds.length ? await db.selectFrom('UserBroadcastEpisodes as e').leftJoin('users as u', 'u.id', 'e.user_id')
    .select(['e.id', 'e.name', 'u.username']).where('e.id', 'in', audienceIds).execute() : []).map(e => [e.id, e]));
  const audience = audienceRows.map(a => ({ ...a, name: audienceNames.get(a.episode_id)?.name ?? null, host: audienceNames.get(a.episode_id)?.username ?? null }));
  const daily = (await sql<{ day: string; episodes: number; talks: number }>`
    SELECT substr(created_at, 1, 10) AS day, SUM(kind != 'talk') AS episodes, SUM(kind = 'talk') AS talks FROM UserBroadcastEpisodes
    WHERE created_at >= datetime('now', '-30 days') GROUP BY day ORDER BY day`.execute(db).catch(() => ({ rows: [] }))).rows
    .map(d => ({ day: d.day, episodes: Number(d.episodes), talks: Number(d.talks) }));
  const page = { periods, now, problems: withName(problems), recent: withName(recent), reports, audience, daily, keep: { rawDays: RAW_KEEP_DAYS, errorDays: ERROR_KEEP_DAYS } };
  return topAdmin ? page : await hideAnonymousPosters(page);
}

/**
 * 22.034 (Salem C): a limited Traffic viewer (uA) never learns who posted an anonymous item. On their copy of the UnionRadio and
 * unionTV pages every member name/number tied to an anonymous (or logged-out) item, or to an item that is gone, is taken off.
 * Reports: reporter and host are taken off too (reports belong to the top admins). Top admins see everything as before.
 */
async function anonymousSet(ids: (number | null | undefined)[]) {
  const wanted = [...new Set(ids.filter((id): id is number => !!id))];
  const rows = wanted.length ? await db.selectFrom('UserBroadcastEpisodes').select(['id', 'is_anonymous', 'user_id']).where('id', 'in', wanted).execute() : [];
  const named = new Set(rows.filter(r => !Number(r.is_anonymous) && Number(r.user_id) > 0).map(r => r.id));
  return (id: number | null | undefined) => !id || !named.has(id); // true = hide the poster (anonymous, logged-out, deleted or unknown)
}
const ANON_NOTE = /anonym|logged-out visitor|front page/i;
export async function hideAnonymousPosters<T extends Record<string, any>>(page: T): Promise<T> {
  const lists = ['problems', 'recent', 'audience', 'mostWatched', 'diagnostics'] as const;
  const hide = await anonymousSet(lists.flatMap(key => (Array.isArray(page[key]) ? page[key].map((r: any) => r.episode_id) : [])));
  const scrub = (row: any) => {
    if (!hide(row.episode_id) && !ANON_NOTE.test(String(row.note || row.summary || ''))) return row;
    const { user_id: _u, username: _n, host: _h, ...rest } = row;
    return { ...rest, user_id: null, username: null, host: null, poster_hidden: true };
  };
  const out: Record<string, any> = { ...page };
  for (const key of lists) if (Array.isArray(out[key])) out[key] = out[key].map(scrub);
  if (Array.isArray(out.reports)) out.reports = out.reports.map((r: any) => ({ ...r, reporter: null, reporter_id: null, host: null }));
  return out as T;
}

/**
 * Removes an episode and everything hanging off it (votes, comments, favorites, reminders, plays, top picks) and its file.
 * 13.056 (Salem, MM): with `soft` (listeners' 30 👎, an admin) it is NOT really deleted: soft-delete.ts keeps a copy in
 * DeletedContent (is_deleted = 1; set 0 to bring it back) and the sound file stays on disk. Only the owner's own delete is real.
 */
export async function deleteEpisodeById(episodeId: number, soft?: { reason: string; deletedBy?: number | null }) {
  const episode = await db.selectFrom('UserBroadcastEpisodes').select(['id', 'media_url', 'broadcast_id', 'user_id', 'name']).where('id', '=', episodeId).executeTakeFirst();
  if (!episode) return null;
  if (soft) {
    // 13.059 (Salem B.2.5): only a person's delete (an admin, the owner) closes the reports. A listeners' delete at 30 👎 leaves
    // the automatic report open, so the admins see it and can Undelete it. (~~every soft delete archived them~~, 13.056.)
    if (soft.deletedBy) await db.updateTable('reports').set({ status: 'archived', handled_at: new Date().toISOString() })
      .where('context', 'in', ['episode', 'talk', 'golive', 'tv']).where(sql<boolean>`json_extract(evidence, '$.episodeId') = ${episodeId}`)
      .where(sql<boolean>`coalesce(status, 'open') = 'open'`).execute();
    await softDelete('episode', episodeId, { reason: soft.reason, deletedBy: soft.deletedBy ?? null, title: episode.name, ownerId: episode.user_id });
    return episode;
  }
  const media = await db.selectFrom('UserBroadcastEpisodeMedia').select('media_url').where('episode_id', '=', episodeId).execute();
  await db.transaction().execute(async trx => {
    for (const table of ['UserBroadcastEpisodeMedia', 'UserBroadcastEpisodePlays', 'UserBroadcastEpisodeVotes', 'UserBroadcastEpisodeFavorites',
      'UserBroadcastEpisodeComments', 'UnionRadioReminders', 'UnionRadioTopPicks'] as const) {
      await (trx.deleteFrom(table as any) as any).where('episode_id', '=', episodeId).execute();
    }
    // 13.055: its open reports move to Archived (they keep their copy). ~~UnionRadioReports~~ (out of date)
    await trx.updateTable('reports').set({ status: 'archived', handled_at: new Date().toISOString() })
      .where('context', 'in', ['episode', 'talk']).where(sql<boolean>`json_extract(evidence, '$.episodeId') = ${episodeId}`)
      .where(sql<boolean>`coalesce(status, 'open') = 'open'`).execute();
    await trx.deleteFrom('UserBroadcastEpisodes').where('id', '=', episodeId).execute();
  });
  // Only files UnionRadio stored itself are removed (never pictures or files other things may share).
  for (const url of new Set([episode.media_url, ...media.map(m => m.media_url)])) {
    const file = uploadedFilePath(url);
    if (file && /[\\/](unionradio|uniontv)[\\/]/.test(file)) await fs.rm(file, { force: true }).catch(() => undefined); // 13.059: + unionTV videos
  }
  return episode;
}

// ---------------------------------------------------------------- 13.059 (Salem B.2.4): the Traffic window's "unionTV" page
// Go-Lives and unionTV#15 episodes + shows, views (who watched each airing, from radio_audience), problems (processing, playback),
// the newest diagnostics rows (media_debug: 7 days, problems 90 days). Logs live in logs.sqlite, in its own volume (monitor-db.ts).
const TV_LOGGED = ['upload_golive', 'upload_tv', 'processing', 'processing_failed'] as const;
async function unionTvPage() {
  const periods = [];
  for (const p of PERIODS) {
    const since = sql.raw(`datetime('now', '-${p.days * 24} hours')`);
    const sinceMs = Date.now() - p.days * DAY;
    const views = logsDb.prepare("SELECT COALESCE(SUM(listeners_total), 0) AS n, COUNT(*) AS airings FROM radio_audience WHERE kind IN ('golive', 'tv') AND started_at >= ?")
      .get(sinceMs) as { n: number; airings: number };
    periods.push({
      ...p,
      goLives: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE kind = 'golive' AND created_at >= ${since}`),
      tvEpisodes: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE kind = 'tv' AND created_at >= ${since}`),
      tvShows: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcasts WHERE medium = 'tv' AND created_at >= ${since}`),
      anonymous: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE is_anonymous = 1 AND kind IN ('golive', 'tv') AND created_at >= ${since}`),
      loggedOut: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE user_id = 0 AND created_at >= ${since}`),
      adult: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE is_adult = 1 AND kind IN ('golive', 'tv') AND created_at >= ${since}`),
      views: Number(views.n), airings: Number(views.airings),
      playProblems: Number((logsDb.prepare("SELECT COUNT(*) AS n FROM media_debug WHERE kind = 'play' AND ok = 0 AND ts >= ?").get(sinceMs) as { n: number }).n),
      ...Object.fromEntries(TV_LOGGED.map(kind => [kind, logged(kind, p.days)])),
    });
  }
  const nowIso = new Date().toISOString();
  const now = {
    processing: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE processing = 1`),
    goLivesWaiting: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE kind = 'golive' AND scheduled_at > ${nowIso} AND media_url IS NOT NULL`),
    tvUpcoming: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE kind = 'tv' AND scheduled_at > ${nowIso} AND media_url IS NOT NULL`),
    tvShows: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcasts WHERE medium = 'tv'`),
    videos: await count(sql`SELECT COUNT(*) AS n FROM UserBroadcastEpisodes WHERE kind IN ('golive', 'tv') AND media_url IS NOT NULL`),
    anonymousPosters: await count(sql`SELECT COUNT(*) AS n FROM AnonymousPosters`),
  };
  const mostWatched = (logsDb.prepare("SELECT episode_id, kind, listeners_total, listeners_peak, started_at FROM radio_audience WHERE kind IN ('golive', 'tv') ORDER BY listeners_total DESC, started_at DESC LIMIT 20")
    .all() as { episode_id: number; kind: string; listeners_total: number; listeners_peak: number; started_at: number }[]);
  const ids = mostWatched.map(m => m.episode_id);
  const names = new Map((ids.length ? await db.selectFrom('UserBroadcastEpisodes as e').leftJoin('users as u', 'u.id', 'e.user_id')
    .select(['e.id', 'e.name', 'u.username', 'e.is_anonymous']).where('e.id', 'in', ids).execute() : []).map(e => [e.id, e]));
  const problems = logsDb.prepare(`SELECT id, ts, kind, episode_id, broadcast_id, user_id, note FROM radio_events WHERE ok = 0 AND kind IN ('processing_failed', 'upload_refused', 'upload_failed', 'play_error')
    ORDER BY ts DESC LIMIT 60`).all();
  return {
    periods, now, problems,
    mostWatched: mostWatched.map(m => ({ ...m, name: names.get(m.episode_id)?.name ?? null, host: names.get(m.episode_id)?.username ?? null, anonymous: !!names.get(m.episode_id)?.is_anonymous })),
    diagnostics: recentMediaDebug(80),
    keep: { rawDays: RAW_KEEP_DAYS, errorDays: ERROR_KEEP_DAYS },
  };
}

export function addUnionRadioStatsRoutes(router: Router, admin: RequestHandler[]) {
  router.get('/api/monitor/uniontv', ...admin, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const page = await unionTvPage();
      res.json(await isTopAdmin(userOf(req)) ? page : await hideAnonymousPosters(page)); // 22.034
    } catch (error) { next(error); }
  });
  // 13.059 (Salem A): the heavy playback/recording/upload diagnostics, newest first (?problems=1 = only the problems).
  router.get('/api/monitor/media-debug', ...admin, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rows = recentMediaDebug(Number(req.query.limit) || 100, req.query.problems === '1');
      res.set('Cache-Control', 'no-store').json(await isTopAdmin(userOf(req)) ? { rows } : { rows: (await hideAnonymousPosters({ diagnostics: rows })).diagnostics }); // 22.034
    } catch (error) { next(error); }
  });
  router.get('/api/monitor/unionradio', ...admin, async (req: Request, res: Response, next: NextFunction) => {
    try { res.json(await unionRadioPage(await isTopAdmin(userOf(req)))); } catch (error) { next(error); } // 22.034: limited viewers get the masked copy
  });
  router.post('/api/monitor/unionradio/episodes/:id/delete', ...admin, async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = Number.parseInt(String(req.params.id), 10);
      const who = Number((req as any).user?.userId) || 0;
      if (!(await isTopAdmin(who))) { // 22.034: uA (Traffic viewer) — goes through the moderator delete so it is logged in RadioModerationLog
        const { canModerateRadio } = await import('./admin-roles.js');
        if (!Number.isFinite(id) || !(await canModerateRadio(who))) return res.status(403).json({ error: 'Only UnionRadio moderators can delete entries.' });
        const { deleteEntry } = await import('./radio-moderation.js');
        const { found, deleted: gone } = await deleteEntry(id, who, 'Traffic → UnionRadio, by ID');
        if (!found) return res.status(404).json({ error: `There is no episode #${req.params.id}.` });
        if (!gone) return res.status(409).json({ error: `Entry #${id} was already removed.` });
        return res.json({ ok: true, id, name: found.row.name });
      }
      const deleted = Number.isFinite(id) ? await deleteEpisodeById(id, { reason: 'deleted by the top admin (Traffic → UnionRadio, by ID)', deletedBy: Number((req as any).user?.userId) || null }) : null;
      if (!deleted) return res.status(404).json({ error: `There is no episode #${req.params.id}.` });
      noteRadio('admin_delete', true, { episodeId: deleted.id, broadcastId: deleted.broadcast_id, userId: deleted.user_id, note: `"${deleted.name}" deleted by the top admin` });
      res.json({ ok: true, id: deleted.id, name: deleted.name });
    } catch (error) { next(error); }
  });
}
