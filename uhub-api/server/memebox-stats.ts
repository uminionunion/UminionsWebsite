// README 13.046 (2026-12-13, Salem): a MemeBox page in the Traffic window: "how many ppl are clicking next/previous post and buttons and
// total upvotes and downvotes and favorites and comments of the past 24 hrs 7 days 30 days 90 days 180 days and 1 year", "how many
// 20image posts are queued", and "how many views diff memebox posts got" over the same periods.
//
//   Button clicks   the MemeBox sends an anonymous "memebox" event per click (only the names in MEMEBOX_ACTIONS are counted)
//                   → daily totals in logs.sqlite (kept 400 days, so a year fits).
//   Views           the MemeBox sends a "memeview" event when a post has been on screen for 2 seconds; each post counts once per
//                   browser tab per day. Totals per post per day go into memebox.sqlite → MemeBoxPostViews (kept 400 days).
//                   Views are counts only: who viewed is never stored.
//   Votes etc.      counted straight from the MemeBox tables (exact 24 hours, 7 days, ...).
//   Queue           user 3's big uploads waiting to be posted 20 at a time (MemeBoxPostQueue, see memes.ts).
//   GET /api/monitor/memebox (top admin)
import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { sql, type RawBuilder } from 'kysely';
import { memeDb } from './meme-db.js';
import { dayOf, logsDb, stat } from './monitor-db.js';

export const MEMEBOX_ACTIONS = new Set([
  'next', 'previous', 'swipe next', 'swipe previous', 'upvote', 'downvote', 'comments', 'favorite', 'favorites list', 'user posts',
  'upload', 'open picture', 'sound', 'comment sent', 'delete post',
  'share', // 22.052 (Salem): a post's Share button
  'close shared', // 22.053: the X on a post opened from a shared link (~~shared bar~~ 22.054: kept for old counts)
  'random', // 22.054 (Salem): the close-up's Random button
]);
const PERIODS = [{ label: '24 hours', days: 1 }, { label: '7 days', days: 7 }, { label: '30 days', days: 30 }, { label: '90 days', days: 90 },
  { label: '180 days', days: 180 }, { label: '1 year', days: 365 }];
const DAY = 24 * 60 * 60 * 1000;
const VIEW_KEEP_DAYS = 400;

const viewsToday = { day: '', seen: new Set<string>() };
const pendingViews = new Map<string, number>(); // "postId|day" → views not yet written
/** One MemeBox event from the browser beacon (monitor.ts). */
export function noteMemeBoxEvent(kind: string, name: unknown, session: string | null) {
  const value = typeof name === 'string' ? name.trim().toLowerCase().slice(0, 40) : '';
  if (kind === 'memebox') {
    if (MEMEBOX_ACTIONS.has(value)) stat('memebox_click', value);
    return;
  }
  if (kind !== 'memeview' || !session || !/^\d{1,10}$/.test(value)) return;
  const today = dayOf();
  if (viewsToday.day !== today) { viewsToday.day = today; viewsToday.seen.clear(); }
  const once = `${session}|${value}`;
  if (viewsToday.seen.has(once) || viewsToday.seen.size >= 300_000) return;
  viewsToday.seen.add(once);
  stat('memebox_view', 'all');
  const key = `${value}|${today}`;
  pendingViews.set(key, (pendingViews.get(key) || 0) + 1);
}

let lastCleanDay = '';
/** Every 30 seconds: write the counted views in one go (never one write per view). */
export async function flushMemeBoxViews() {
  if (!memeDb) return;
  const taken = [...pendingViews];
  pendingViews.clear();
  for (const [key, n] of taken) {
    const [postId, day] = key.split('|');
    await sql`INSERT INTO MemeBoxPostViews (post_id, day, views) VALUES (${Number(postId)}, ${day}, ${n})
      ON CONFLICT(post_id, day) DO UPDATE SET views = views + excluded.views`.execute(memeDb).catch(() => {
        pendingViews.set(key, (pendingViews.get(key) || 0) + n); // try again next time
      });
  }
  const today = dayOf();
  if (lastCleanDay !== today) {
    lastCleanDay = today;
    await sql`DELETE FROM MemeBoxPostViews WHERE day < ${dayOf(Date.now() - VIEW_KEEP_DAYS * DAY)}`.execute(memeDb).catch(() => undefined);
  }
}
export function startMemeBoxViewWriter() {
  setInterval(() => { void flushMemeBoxViews().catch(() => null); }, 30_000).unref();
}

const since = (days: number) => sql.raw(`datetime('now', '-${days * 24} hours')`);
async function count(query: RawBuilder<{ n: number }>) {
  const result = await query.execute(memeDb).catch(() => null);
  return Number(result?.rows[0]?.n ?? 0);
}

async function memeBoxPage() {
  const periods = [];
  for (const { label, days } of PERIODS) {
    const fromDay = dayOf(Date.now() - (days - 1) * DAY);
    const clicks = logsDb.prepare("SELECT key, SUM(n) AS n FROM daily WHERE metric = 'memebox_click' AND day >= ? GROUP BY key ORDER BY n DESC").all(fromDay) as { key: string; n: number }[];
    const top = await sql<{ id: number; title: string | null; views: number; username: string | null; images: number }>`
      SELECT v.post_id AS id, p.title, SUM(v.views) AS views,
        (SELECT COUNT(*) FROM MemeImplementation001Images i WHERE i.post_id = v.post_id) AS images
      FROM MemeBoxPostViews v LEFT JOIN MemeImplementation001Posts p ON p.id = v.post_id
      WHERE v.day >= ${fromDay} GROUP BY v.post_id ORDER BY views DESC LIMIT 15`.execute(memeDb).catch(() => ({ rows: [] }));
    periods.push({
      label, days,
      upvotes: await count(sql`SELECT COUNT(*) AS n FROM MemeImplementation001PostVotes WHERE vote_type = 1 AND created_at >= ${since(days)}`),
      downvotes: await count(sql`SELECT COUNT(*) AS n FROM MemeImplementation001PostVotes WHERE vote_type = -1 AND created_at >= ${since(days)}`),
      favorites: await count(sql`SELECT COUNT(*) AS n FROM MemeImplementation001Favorites WHERE created_at >= ${since(days)}`),
      comments: await count(sql`SELECT COUNT(*) AS n FROM MemeImplementation001Comments WHERE created_at >= ${since(days)} AND COALESCE(is_deleted, 0) = 0`),
      commentVotes: await count(sql`SELECT COUNT(*) AS n FROM MemeImplementation001CommentVotes WHERE created_at >= ${since(days)}`),
      posts: await count(sql`SELECT COUNT(*) AS n FROM MemeImplementation001Posts WHERE created_at >= ${since(days)}`),
      views: await count(sql`SELECT COALESCE(SUM(views), 0) AS n FROM MemeBoxPostViews WHERE day >= ${fromDay}`),
      postsViewed: await count(sql`SELECT COUNT(DISTINCT post_id) AS n FROM MemeBoxPostViews WHERE day >= ${fromDay}`),
      clicks: Object.fromEntries(clicks.map(c => [c.key, c.n])),
      topViewed: top.rows.map(r => ({ ...r, views: Number(r.views), images: Number(r.images) })),
    });
  }
  const queue = await sql<{ id: number; images: string; publish_at: number; created_at: string }>`
    SELECT id, images, publish_at, created_at FROM MemeBoxPostQueue WHERE post_id IS NULL ORDER BY publish_at LIMIT 200`.execute(memeDb).catch(() => ({ rows: [] }));
  const waiting = queue.rows.map(r => ({ id: r.id, images: (() => { try { return (JSON.parse(r.images) as unknown[]).length; } catch { return 0; } })(), publishAt: r.publish_at, createdAt: r.created_at }));
  const publishedToday = await count(sql`SELECT COUNT(*) AS n FROM MemeBoxPostQueue WHERE post_id IS NOT NULL AND published_at >= ${Date.parse(`${dayOf()}T00:00:00Z`)}`);
  const totals = {
    posts: await count(sql`SELECT COUNT(*) AS n FROM MemeImplementation001Posts`),
    images: await count(sql`SELECT COUNT(*) AS n FROM MemeImplementation001Images`),
    upvotes: await count(sql`SELECT COUNT(*) AS n FROM MemeImplementation001PostVotes WHERE vote_type = 1`),
    downvotes: await count(sql`SELECT COUNT(*) AS n FROM MemeImplementation001PostVotes WHERE vote_type = -1`),
    favorites: await count(sql`SELECT COUNT(*) AS n FROM MemeImplementation001Favorites`),
    comments: await count(sql`SELECT COUNT(*) AS n FROM MemeImplementation001Comments WHERE COALESCE(is_deleted, 0) = 0`),
  };
  const history = {
    clicks: logsDb.prepare("SELECT day, key, n FROM daily WHERE metric = 'memebox_click' AND day >= ? ORDER BY day").all(dayOf(Date.now() - 29 * DAY)),
    views: (await sql<{ day: string; n: number }>`SELECT day, SUM(views) AS n FROM MemeBoxPostViews WHERE day >= ${dayOf(Date.now() - 29 * DAY)} GROUP BY day ORDER BY day`.execute(memeDb).catch(() => ({ rows: [] }))).rows,
  };
  return { periods, totals, queue: { waiting: waiting.length, images: waiting.reduce((a, b) => a + b.images, 0), next: waiting[0]?.publishAt ?? null, publishedToday, list: waiting.slice(0, 30) }, history };
}

export function addMemeBoxStatsRoutes(router: Router, admin: RequestHandler[]) {
  router.get('/api/monitor/memebox', ...admin, async (_req: Request, res: Response, next: NextFunction) => {
    try { res.json(await memeBoxPage()); } catch (error) { next(error); }
  });
}
