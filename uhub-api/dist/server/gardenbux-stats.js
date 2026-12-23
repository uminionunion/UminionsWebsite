import { sql } from 'kysely';
import { db } from './db.js';
import { dayOf, logsDb, stat } from './monitor-db.js';
import { trafficWatchers } from './admin-roles.js';
/** One TheGardenBux event for the daily totals. Never throws. */
export function noteGardenBux(kind, value = 0) {
    try {
        if (/^[a-z_]{2,40}$/.test(kind))
            stat('gardenbux', kind, Math.max(0, Math.round(value)));
    }
    catch { /* logging never breaks TheGardenBux */ }
}
// The window's buttons, sent by the browser beacon (lib/site-monitor.ts trackGardenBux) as kind 'garden'. Only these names count.
export const GARDENBUX_ACTIONS = new Set([
    'open', 'close', 'pick files', 'camera', 'share', 'upvote', 'downvote', 'show hidden', 'report', 'load more', 'open admin', 'boost', 'remove',
    'ban', 'permaban', 'undo', 'open picture', 'play video',
    'share link', // 22.052 (Salem): a post's Share button ('share' already means sharing a new post)
]);
export function noteGardenBuxClick(name) {
    const value = typeof name === 'string' ? name.trim().toLowerCase().slice(0, 40) : '';
    if (GARDENBUX_ACTIONS.has(value))
        stat('gardenbux_click', value);
}
const PERIODS = [{ label: '24 hours', days: 1 }, { label: '7 days', days: 7 }, { label: '30 days', days: 30 }, { label: '90 days', days: 90 }, { label: '1 year', days: 365 }];
const DAY = 24 * 60 * 60 * 1000;
const num = (value) => Number(value ?? 0) || 0;
function dailyTotals(metric, fromDay) {
    const rows = logsDb.prepare('SELECT key, SUM(n) AS n, SUM(total) AS total FROM daily WHERE metric = ? AND day >= ? GROUP BY key').all(metric, fromDay);
    return Object.fromEntries(rows.map(r => [r.key, { n: num(r.n), total: num(r.total) }]));
}
export async function gardenBuxPage() {
    const periods = [];
    for (const { label, days } of PERIODS) {
        const since = new Date(Date.now() - days * DAY).toISOString();
        const posts = (await sql `SELECT COUNT(*) AS posts, COUNT(DISTINCT user_id) AS posters FROM GardenBuxPosts WHERE created_at >= ${since}`.execute(db)).rows[0];
        const tickets = (await sql `SELECT COUNT(*) AS tickets, COUNT(DISTINCT user_id) AS winners FROM GardenBuxRewards WHERE created_at >= ${since}`.execute(db)).rows[0];
        const fromDay = dayOf(Date.now() - (days - 1) * DAY);
        periods.push({ label, days, posts: num(posts?.posts), posters: num(posts?.posters), tickets: num(tickets?.tickets), winners: num(tickets?.winners),
            server: dailyTotals('gardenbux', fromDay), clicks: dailyTotals('gardenbux_click', fromDay) });
    }
    const totals = (await sql `
    SELECT (SELECT COUNT(*) FROM GardenBuxPosts) AS posts, (SELECT COUNT(*) FROM GardenBuxMedia) AS files, (SELECT COUNT(*) FROM GardenBuxVotes) AS votes,
      (SELECT COUNT(*) FROM GardenBuxVotes WHERE vote = 1) AS ups, (SELECT COUNT(*) FROM GardenBuxVotes WHERE vote = -1) AS downs`.execute(db)).rows[0];
    const tickets = (await sql `
    SELECT (SELECT COUNT(*) FROM GardenBuxRewards) AS rewards,
      (SELECT COALESCE(SUM(delta), 0) FROM PixelTicketLedger WHERE source = 'gardenbux') AS ledger,
      (SELECT COUNT(DISTINCT user_id) FROM GardenBuxRewards) AS winners,
      (SELECT COUNT(*) FROM (SELECT user_id FROM GardenBuxRewards GROUP BY user_id HAVING COUNT(*) >= 100)) AS capped`.execute(db)).rows[0];
    const bought = num((await sql `SELECT COALESCE(SUM(delta), 0) AS n FROM PixelTicketLedger WHERE source = 'purchase'`.execute(db)).rows[0]?.n);
    const removed = num((await sql `SELECT COUNT(*) AS n FROM DeletedContent WHERE kind = 'gardenbux' AND is_deleted = 1`.execute(db)).rows[0]?.n);
    const bans = num((await sql `SELECT COUNT(*) AS n FROM GardenBuxBans WHERE lifted_at IS NULL`.execute(db)).rows[0]?.n);
    const reports = (await sql `SELECT COALESCE(SUM(status = 'open'), 0) AS open, COUNT(*) AS "all", COALESCE(SUM(auto = 1), 0) AS auto FROM GardenBuxReports`.execute(db)).rows[0];
    const winners = (await sql `
    SELECT r.user_id, u.username, COUNT(*) AS tickets, COUNT(DISTINCT r.post_id) AS posts FROM GardenBuxRewards r LEFT JOIN users u ON u.id = r.user_id
    GROUP BY r.user_id ORDER BY tickets DESC, r.user_id LIMIT 10`.execute(db)).rows.map(w => ({ ...w, tickets: num(w.tickets), posts: num(w.posts) }));
    const topPosts = (await sql `
    SELECT p.id, p.user_id, u.username, p.upvotes - p.downvotes + p.admin_bonus AS score, p.upvotes, p.downvotes, p.admin_bonus AS boost,
      (SELECT COUNT(*) FROM GardenBuxMedia m WHERE m.post_id = p.id) AS files, (SELECT COUNT(*) FROM GardenBuxRewards r WHERE r.post_id = p.id) AS tickets
    FROM GardenBuxPosts p LEFT JOIN users u ON u.id = p.user_id ORDER BY score DESC, p.id DESC LIMIT 10`.execute(db)).rows;
    const recentTickets = (await sql `
    SELECT r.id, r.created_at AS at, r.post_id, r.mark, r.user_id, u.username, r.ref FROM GardenBuxRewards r LEFT JOIN users u ON u.id = r.user_id ORDER BY r.id DESC LIMIT 50`.execute(db)).rows;
    const adminLog = (await sql `
    SELECT l.id, l.created_at AS at, l.admin_id, l.action, l.post_id, l.target_user_id, u.username AS target, l.undone_at, l.undo_of
    FROM GardenBuxAdminLog l LEFT JOIN users u ON u.id = l.target_user_id ORDER BY l.id DESC LIMIT 50`.execute(db)).rows;
    // The ticket check: every reward has its ledger row, every 'gardenbux' ledger row has its reward, each is exactly 1 ticket, nobody over 100.
    const problems = [];
    const noLedger = (await sql `SELECT r.ref FROM GardenBuxRewards r LEFT JOIN PixelTicketLedger l ON l.ref = r.ref WHERE l.id IS NULL LIMIT 20`.execute(db)).rows;
    for (const row of noLedger)
        problems.push(`reward ${row.ref} has no PixelTicket ledger row`);
    const noReward = (await sql `SELECT l.ref, l.delta FROM PixelTicketLedger l LEFT JOIN GardenBuxRewards r ON r.ref = l.ref WHERE l.source = 'gardenbux' AND (r.id IS NULL OR l.delta <> 1 OR r.user_id <> l.user_id) LIMIT 20`.execute(db)).rows;
    for (const row of noReward)
        problems.push(`ledger row ${row.ref} (${num(row.delta)} ticket(s)) does not match a TheGardenBux reward`);
    const over = (await sql `SELECT user_id, COUNT(*) AS n FROM GardenBuxRewards GROUP BY user_id HAVING COUNT(*) > 100`.execute(db)).rows;
    for (const row of over)
        problems.push(`user ${row.user_id} has ${num(row.n)} TheGardenBux tickets (more than 100)`);
    const open = (await db.selectFrom('SecretSettings').select('value').where('key', '=', 'gardenbux_open').executeTakeFirst().catch(() => undefined))?.value === 'yes';
    const giving = await sql `SELECT value FROM SiteSettings WHERE key = 'gardenBuxGivingTickets'`.execute(db).then(r => r.rows[0]?.value !== 'false').catch(() => true);
    return {
        open, givingTickets: giving, periods,
        totals: { posts: num(totals?.posts), files: num(totals?.files), votes: num(totals?.votes), ups: num(totals?.ups), downs: num(totals?.downs), removed, bans,
            reportsOpen: num(reports?.open), reports: num(reports?.all), autoReports: num(reports?.auto) },
        tickets: { fromGardenBux: num(tickets?.rewards), inLedger: num(tickets?.ledger), winners: num(tickets?.winners), membersAt100: num(tickets?.capped), bought },
        winners, topPosts: topPosts.map(p => ({ ...p, score: num(p.score), upvotes: num(p.upvotes), downvotes: num(p.downvotes), boost: num(p.boost), files: num(p.files), tickets: num(p.tickets) })),
        recentTickets, adminLog, check: { problems, problemCount: problems.length },
    };
}
export function addGardenBuxStatsRoutes(router, authenticate) {
    const watchers = trafficWatchers('the TheGardenBux numbers');
    router.get('/api/monitor/gardenbux', authenticate, watchers, async (_req, res, next) => {
        try {
            res.set('Cache-Control', 'no-store, private').json(await gardenBuxPage());
        }
        catch (error) {
            next(error);
        }
    });
}
//# sourceMappingURL=gardenbux-stats.js.map