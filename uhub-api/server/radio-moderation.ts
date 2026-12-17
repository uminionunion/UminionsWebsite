// README 22.034 (v3.6.6, 2026-12-17, Salem C): Admin Hub → "UnionRadio#15 moderation".
// For a UnionRadio moderator (users.is_radio_moderator = 1, e.g. user id 10 "uA") and the top admins (admin-roles.ts).
//   GET  /api/radio-mod/entries?view=flagged|reported|removed&q=…   the lists (see LISTS below)
//   GET  /api/radio-mod/entries?id=N                                 look up any one entry by its ID number (live or removed)
//   POST /api/radio-mod/entries/:id/delete    { reason }             takes it off the site (kept in DeletedContent, undoable)
//   POST /api/radio-mod/entries/:id/ban       { reason, alsoDelete } UnionRadio ban for the LOGGED-IN member who recorded it
//   GET  /api/radio-mod/bans                                         members who have the UnionRadio ban
//   POST /api/radio-mod/bans/:userId/lift                            lifts it
//   GET  /api/radio-mod/log                                          every delete / ban / lifted ban (RadioModerationLog)
// 22.036 (Salem, answer 1): an anonymous entry made by a LOGGED-IN member can lead to a ban too. The moderator still never learns who
// it was: the answer, the Bans list and the Log say "a member who posted anonymously (entry #N)", and that ban is lifted by its log
// line (POST /api/radio-mod/bans/by-log/:logId/lift). A named entry of that member does not show "banned" for an anonymous-only ban,
// so the two cannot be matched up. Logged-out visitors (no account) still cannot be banned here.
// Rules (Salem): which entries show = the site's existing "hidden by members" line, 👎 − 👍 = 5 or more (community-votes.ts HIDE_AT;
// 10 = automatic report, 30 = deleted by listeners). Anonymous entries (posted anonymously, from the front-page button, or by a
// logged-out visitor) can be DELETED but never lead to a ban here, and the moderator never sees who posted them. Admin accounts and
// user id 1 are never banned. The ban is users.is_banned_from_unionradio (site-bans.ts): they can still listen and watch.
import { Router, Request, Response, NextFunction } from 'express';
import { sql } from 'kysely';
import { db } from './db.js';
import { authenticate } from './auth-middleware.js';
import { adminPowers, canModerateRadio } from './admin-roles.js';
import { HIDE_AT, REPORT_AT, DELETE_AT, netDislikes, voteLevel } from './community-votes.js';
import { KIND_NAMES, type RadioKind } from './unionradio-rules.js';
import { deleteEpisodeById } from './unionradio-stats.js';
import { noteRadio } from './unionradio-log.js';
import { forgetSiteBans } from './site-bans.js';

const router = Router();
export const MOD_LISTS = ['flagged', 'reported', 'removed'] as const;
export const MOD_SHOWN_AT = HIDE_AT; // 22.034: the list starts at −5 (hidden); −10 and −30 are marked on each entry
const LIST_LIMIT = 200;
const RADIO_CONTEXTS = ['episode', 'talk', 'golive', 'tv'];

const toId = (value: unknown) => {
  const n = Number.parseInt(String(value ?? ''), 10);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const cleanReason = (value: unknown) => String(value ?? '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
const me = (req: Request) => Number(req.user?.userId) || 0;

type Row = {
  id: number; kind: string; name: string | null; description: string | null; media_url: string | null; duration_seconds: number | null;
  created_at: string | null; scheduled_at: string | null; upvotes: number | null; downvotes: number | null; user_id: number | null;
  is_anonymous: number | null; anon_poster_id: number | null; posted_from: string | null; username?: string | null; radio_banned?: number | null;
  target_admin?: number | null;
};

/** True when the entry was made by a logged-out visitor (no account): never banned here. */
export const isLoggedOutEntry = (row: Pick<Row, 'user_id'>) => !(Number(row.user_id) > 0);

/** True when the entry gives no name: posted anonymously, from the front-page button, or by a logged-out visitor. */
export const isAnonymousEntry = (row: Pick<Row, 'is_anonymous' | 'user_id' | 'posted_from'>) =>
  Number(row.is_anonymous) === 1 || !(Number(row.user_id) > 0) || row.posted_from === 'frontpage';

/** What the moderator sees of one entry. The poster's name/number is never sent for an anonymous entry. */
export function shapeEntry(row: Row, opts: { removed?: { reason: string | null; at: string | null } | null; reports?: number; moderatorId?: number; openlyBanned?: Set<number> } = {}) {
  const anonymous = isAnonymousEntry(row);
  const loggedOut = isLoggedOutEntry(row);
  const up = Number(row.upvotes) || 0;
  const down = Number(row.downvotes) || 0;
  const recorder = anonymous ? null : { id: Number(row.user_id), username: row.username || `member #${row.user_id}` };
  // 22.036: an anonymous member's entry may be banned; the reason it can't never says WHO (no "admin" / "your own" for those).
  const why = loggedOut ? 'Logged-out visitors (no account) can be deleted, but not banned.'
    : Number(row.target_admin) ? (anonymous ? 'This entry cannot lead to a ban.' : 'Admin accounts are not banned here.')
      : Number(row.user_id) === opts.moderatorId ? (anonymous ? 'This entry cannot lead to a ban.' : 'That is your own entry.') : null;
  const banned = Number(row.radio_banned) === 1;
  // A named entry shows "banned" only for a ban made from a named entry (or by hand); an anonymous entry shows its poster's ban.
  const radioBanned = loggedOut ? null : anonymous ? banned : banned && (!opts.openlyBanned || opts.openlyBanned.has(Number(row.user_id)));
  return {
    id: row.id, kind: row.kind, kindName: KIND_NAMES[row.kind as RadioKind] || row.kind, name: row.name || '(no title)', description: row.description || '',
    mediaUrl: opts.removed ? null : row.media_url, seconds: Number(row.duration_seconds) || 0, createdAt: row.created_at, scheduledAt: row.scheduled_at,
    upvotes: up, downvotes: down, score: -netDislikes(up, down), level: voteLevel(up, down),
    anonymous, loggedOutVisitor: loggedOut, hiddenMember: anonymous && !loggedOut, frontPage: row.posted_from === 'frontpage',
    recorder, radioBanned,
    canBan: !why, cannotBanWhy: why,
    removed: !!opts.removed, removedReason: opts.removed?.reason ?? null, removedAt: opts.removed?.at ?? null,
    openReports: opts.reports ?? 0,
  };
}

async function guard(req: Request, res: Response, next: NextFunction) {
  try {
    if (!(await canModerateRadio(req.user?.userId))) return res.status(403).json({ error: 'Only the UnionRadio#15 moderators can open this.' });
    res.setHeader('Cache-Control', 'no-store, private');
    next();
  } catch (error) { next(error); }
}
const mod = [authenticate, guard];

function liveQuery() {
  return db.selectFrom('UserBroadcastEpisodes as e').leftJoin('users as u', 'u.id', 'e.user_id')
    .select(['e.id', 'e.kind', 'e.name', 'e.description', 'e.media_url', 'e.duration_seconds', 'e.created_at', 'e.scheduled_at', 'e.upvotes', 'e.downvotes',
      'e.user_id', 'e.is_anonymous', 'e.anon_poster_id', 'e.posted_from', 'u.username', 'u.is_banned_from_unionradio as radio_banned',
      sql<number>`(coalesce(u.is_high_high_high_admin, 0) = 1 OR u.id = 1)`.as('target_admin')] as any);
}

async function openReportCounts(ids: number[]) {
  if (!ids.length) return new Map<number, number>();
  const rows = (await sql<{ episode_id: number; n: number }>`SELECT json_extract(evidence, '$.episodeId') AS episode_id, COUNT(*) AS n FROM reports
    WHERE context IN ('episode', 'talk', 'golive', 'tv') AND coalesce(status, 'open') = 'open' GROUP BY episode_id`.execute(db)).rows;
  const wanted = new Set(ids);
  return new Map(rows.filter(r => wanted.has(Number(r.episode_id))).map(r => [Number(r.episode_id), Number(r.n)]));
}

/** A removed entry, read back from its DeletedContent copy (newest copy of that ID). */
async function removedEntry(id: number) {
  const copy = await db.selectFrom('DeletedContent').select(['saved_rows', 'reason', 'deleted_at']).where('kind', '=', 'episode').where('item_id', '=', id)
    .where('is_deleted', '=', 1).orderBy('id', 'desc').executeTakeFirst();
  if (!copy) return null;
  let row: Row | null = null;
  try { row = (JSON.parse(copy.saved_rows).UserBroadcastEpisodes || [])[0] || null; } catch { row = null; }
  if (!row) return null;
  if (Number(row.user_id) > 0) {
    const u = await db.selectFrom('users').select(['username', 'is_banned_from_unionradio', 'is_high_high_high_admin']).where('id', '=', Number(row.user_id)).executeTakeFirst();
    row = { ...row, username: u?.username ?? null, radio_banned: Number(u?.is_banned_from_unionradio) || 0, target_admin: Number(u?.is_high_high_high_admin) === 1 || Number(row.user_id) === 1 ? 1 : 0 };
  }
  return { row, removed: { reason: copy.reason, at: copy.deleted_at } };
}

/** 22.036: of these banned members, the ones whose ban may be shown next to their NAME: the newest ban since the last lift came from a
 *  named entry, or the ban was set by hand (no moderation log). A ban made only from anonymous entries stays unmatched to the name. */
export async function openlyBannedIds(userIds: number[]) {
  const ids = [...new Set(userIds.filter(n => n > 0))];
  const open = new Set<number>();
  if (!ids.length) return open;
  const logs = await db.selectFrom('RadioModerationLog').select(['target_user_id', 'action', 'was_anonymous']).where('target_user_id', 'in', ids)
    .where('action', 'in', ['ban', 'unban']).orderBy('id', 'asc').execute();
  for (const id of ids) {
    const mine = logs.filter(l => Number(l.target_user_id) === id);
    const lastLift = mine.map(l => l.action).lastIndexOf('unban');
    const since = mine.slice(lastLift + 1).filter(l => l.action === 'ban');
    if (!since.length || since.some(l => Number(l.was_anonymous) !== 1)) open.add(id);
  }
  return open;
}

async function findEntry(id: number) {
  const live = await liveQuery().where('e.id', '=', id).executeTakeFirst() as Row | undefined;
  if (live) return { row: live, removed: null };
  return removedEntry(id);
}

async function log(entry: { moderatorId: number; action: string; episodeId?: number | null; targetUserId?: number | null; anonymous?: boolean; title?: string | null; score?: number | null; reason?: string | null }) {
  await db.insertInto('RadioModerationLog').values({
    moderator_id: entry.moderatorId, action: entry.action, episode_id: entry.episodeId ?? null, target_user_id: entry.targetUserId ?? null,
    was_anonymous: entry.anonymous ? 1 : 0, title: entry.title ? entry.title.slice(0, 300) : null, score: entry.score ?? null, reason: entry.reason || null,
  } as any).execute();
}

router.get('/api/radio-mod/entries', ...mod, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const moderatorId = me(req);
    const id = toId(req.query.id);
    if (id) {
      const found = await findEntry(id);
      if (!found) return res.status(404).json({ error: `There is no UnionRadio entry #${id}.` });
      const reports = await openReportCounts([id]);
      const openlyBanned = await openlyBannedIds([Number(found.row.user_id)]);
      return res.json({ entries: [shapeEntry(found.row, { removed: found.removed, reports: reports.get(id) || 0, moderatorId, openlyBanned })], view: 'id' });
    }
    const view = (MOD_LISTS as readonly string[]).includes(String(req.query.view)) ? String(req.query.view) : 'flagged';
    const q = String(req.query.q ?? '').trim().slice(0, 80);
    if (view === 'removed') {
      const copies = await db.selectFrom('DeletedContent').select(['item_id']).where('kind', '=', 'episode').where('is_deleted', '=', 1)
        .orderBy('id', 'desc').limit(LIST_LIMIT).execute();
      const found2 = [];
      for (const id2 of [...new Set(copies.map(c => c.item_id))]) {
        const found = await removedEntry(id2);
        if (found && (!q || String(found.row.name || '').toLowerCase().includes(q.toLowerCase()))) found2.push(found);
      }
      const openlyBanned = await openlyBannedIds(found2.map(f => Number(f.row.user_id)));
      const entries = found2.map(found => shapeEntry(found.row, { removed: found.removed, moderatorId, openlyBanned }));
      return res.json({ entries, view });
    }
    let query = liveQuery();
    if (view === 'flagged') query = query.where(sql<boolean>`(coalesce(e.downvotes, 0) - coalesce(e.upvotes, 0)) >= ${MOD_SHOWN_AT}`);
    if (view === 'reported') query = query.where(sql<boolean>`e.id IN (SELECT json_extract(evidence, '$.episodeId') FROM reports
      WHERE context IN ('episode', 'talk', 'golive', 'tv') AND coalesce(status, 'open') = 'open')`);
    if (q) query = query.where(sql<boolean>`lower(coalesce(e.name, '')) LIKE ${`%${q.toLowerCase().replace(/[\\%_]/g, m => `\\${m}`)}%`} ESCAPE '\\'`);
    const rows = await query.orderBy(sql`coalesce(e.downvotes, 0) - coalesce(e.upvotes, 0)`, 'desc').orderBy('e.id', 'desc').limit(LIST_LIMIT).execute() as Row[];
    const reports = await openReportCounts(rows.map(r => r.id));
    const openlyBanned = await openlyBannedIds(rows.filter(r => Number(r.radio_banned) === 1).map(r => Number(r.user_id)));
    res.json({ entries: rows.map(r => shapeEntry(r, { reports: reports.get(r.id) || 0, moderatorId, openlyBanned })), view, shownAt: -MOD_SHOWN_AT, reportAt: -REPORT_AT, deleteAt: -DELETE_AT });
  } catch (error) { next(error); }
});

export async function deleteEntry(id: number, moderatorId: number, reason: string) { // also used by Traffic → UnionRadio delete-by-ID for non-top admins
  const found = await findEntry(id);
  if (!found || found.removed) return { found, deleted: null };
  const deleted = await deleteEpisodeById(id, { reason: `UnionRadio moderator${reason ? `: ${reason}` : ''}`, deletedBy: moderatorId });
  if (deleted) {
    const shaped = shapeEntry(found.row);
    await log({ moderatorId, action: 'delete', episodeId: id, targetUserId: Number(found.row.user_id) || null, anonymous: shaped.anonymous, title: found.row.name, score: shaped.score, reason });
    noteRadio('admin_delete', true, { episodeId: id, userId: Number(found.row.user_id) || null, note: `"${found.row.name}" deleted by a UnionRadio moderator` });
  }
  return { found, deleted };
}

router.post('/api/radio-mod/entries/:id/delete', ...mod, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = toId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Which entry? (its ID number)' });
    const { found, deleted } = await deleteEntry(id, me(req), cleanReason(req.body?.reason));
    if (!found) return res.status(404).json({ error: `There is no UnionRadio entry #${id}.` });
    if (!deleted) return res.status(409).json({ error: `Entry #${id} was already removed.` });
    res.json({ ok: true, id, name: found.row.name });
  } catch (error) { next(error); }
});

router.post('/api/radio-mod/entries/:id/ban', ...mod, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const moderatorId = me(req);
    const id = toId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Which entry? (its ID number)' });
    const found = await findEntry(id);
    if (!found) return res.status(404).json({ error: `There is no UnionRadio entry #${id}.` });
    const shaped = shapeEntry(found.row, { moderatorId });
    if (!shaped.canBan) return res.status(400).json({ error: shaped.cannotBanWhy || 'This entry cannot lead to a ban.' });
    const target = Number(found.row.user_id);
    const hidden = shaped.anonymous; // 22.036: a logged-in member's anonymous entry: banned, but never named to the moderator
    const targetPowers = await adminPowers(target);
    if (targetPowers.topAdmin || (hidden && (targetPowers.radioModerator || targetPowers.trafficViewer))) {
      return res.status(400).json({ error: hidden ? 'This entry cannot lead to a ban.' : 'Admin accounts are not banned here.' });
    }
    const reason = cleanReason(req.body?.reason);
    await db.updateTable('users').set({ is_banned_from_unionradio: 1 } as any).where('id', '=', target).execute();
    forgetSiteBans(target);
    await log({ moderatorId, action: 'ban', episodeId: id, targetUserId: target, anonymous: hidden, title: found.row.name, score: shaped.score, reason });
    noteRadio('admin_delete', true, { episodeId: id, userId: hidden ? null : target,
      note: hidden ? `UnionRadio ban for the member who posted anonymous entry #${id}` : `UnionRadio ban for ${found.row.username || `member #${target}`} (entry #${id})` });
    let deletedToo = false;
    if (req.body?.alsoDelete && !found.removed) deletedToo = !!(await deleteEntry(id, moderatorId, reason || 'deleted with the ban')).deleted;
    res.json({ ok: true, id, banned: hidden ? { hidden: true } : { id: target, username: found.row.username }, deletedToo });
  } catch (error) { next(error); }
});

router.get('/api/radio-mod/bans', ...mod, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = await db.selectFrom('users').select(['id', 'username']).where('is_banned_from_unionradio' as any, '=', 1).orderBy('username').limit(500).execute();
    const last = rows.length ? await db.selectFrom('RadioModerationLog').select(['id', 'target_user_id', 'at', 'episode_id', 'reason', 'was_anonymous']).where('action', '=', 'ban')
      .where('target_user_id', 'in', rows.map(r => r.id)).orderBy('id', 'desc').execute() : [];
    const openly = await openlyBannedIds(rows.map(r => r.id));
    res.json({ bans: rows.map(r => {
      // 22.036: banned only from anonymous entries = shown without the name or account number, lifted by its log line.
      if (!openly.has(r.id)) {
        const why = last.find(l => l.target_user_id === r.id && Number(l.was_anonymous) === 1);
        return { id: null, username: null, hidden: true, logId: why?.id ?? null, at: why?.at ?? null, episodeId: why?.episode_id ?? null, reason: why?.reason ?? null };
      }
      const why = last.find(l => l.target_user_id === r.id && Number(l.was_anonymous) !== 1) || last.find(l => l.target_user_id === r.id);
      return { id: r.id, username: r.username, hidden: false, logId: null, at: why?.at ?? null, episodeId: why?.episode_id ?? null, reason: why?.reason ?? null };
    }) });
  } catch (error) { next(error); }
});

// 22.036: lifts the ban that this ban log line made, without the moderator ever seeing who it was (anonymous entries).
router.post('/api/radio-mod/bans/by-log/:logId/lift', ...mod, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const logId = toId(req.params.logId);
    const line = logId ? await db.selectFrom('RadioModerationLog').select(['target_user_id', 'episode_id', 'was_anonymous']).where('id', '=', logId).where('action', '=', 'ban').executeTakeFirst() : undefined;
    const target = Number(line?.target_user_id) || 0;
    if (!target) return res.status(404).json({ error: 'That ban is not in the log.' });
    const result = await db.updateTable('users').set({ is_banned_from_unionradio: 0 } as any).where('id', '=', target).where('is_banned_from_unionradio' as any, '=', 1).executeTakeFirst();
    if (!Number(result.numUpdatedRows)) return res.status(404).json({ error: 'That ban was already lifted.' });
    forgetSiteBans(target);
    await log({ moderatorId: me(req), action: 'unban', episodeId: line?.episode_id ?? null, targetUserId: target, anonymous: Number(line?.was_anonymous) === 1, reason: cleanReason(req.body?.reason) });
    res.json({ ok: true, hidden: Number(line?.was_anonymous) === 1 });
  } catch (error) { next(error); }
});

router.post('/api/radio-mod/bans/:userId/lift', ...mod, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const target = toId(req.params.userId);
    if (!target) return res.status(400).json({ error: 'Which member?' });
    const result = await db.updateTable('users').set({ is_banned_from_unionradio: 0 } as any).where('id', '=', target).where('is_banned_from_unionradio' as any, '=', 1).executeTakeFirst();
    if (!Number(result.numUpdatedRows)) return res.status(404).json({ error: 'That member does not have the UnionRadio ban.' });
    forgetSiteBans(target);
    await log({ moderatorId: me(req), action: 'unban', targetUserId: target, reason: cleanReason(req.body?.reason) });
    res.json({ ok: true, id: target });
  } catch (error) { next(error); }
});

router.get('/api/radio-mod/log', ...mod, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const rows = await db.selectFrom('RadioModerationLog as l').leftJoin('users as m', 'm.id', 'l.moderator_id').leftJoin('users as t', 't.id', 'l.target_user_id')
      .select(['l.id', 'l.at', 'l.action', 'l.episode_id', 'l.was_anonymous', 'l.title', 'l.score', 'l.reason', 'm.username as moderator', 't.username as target'])
      .orderBy('l.id', 'desc').limit(150).execute();
    // The member's name is never shown for an anonymous entry, to anyone, on this page.
    res.json({ log: rows.map(({ was_anonymous, target, ...r }) => ({ ...r, anonymous: Number(was_anonymous) === 1, target: Number(was_anonymous) === 1 ? null : target })) });
  } catch (error) { next(error); }
});

export default router;
