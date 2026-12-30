// README 13.056 (Salem, MM): deleting is a database mark, not a real delete.
// When listeners vote something away (30 more 👎 than 👍) or an admin removes it, the thing and everything hanging off it
// (votes, comments, favorites…) are copied into the `DeletedContent` table with is_deleted = 1, and only then taken off
// the site. Files (the episode's sound) are kept on disk.
//
// UNDO BY HAND: uhub-sqlite-web → database.sqlite → DeletedContent → the row → set is_deleted to 0 → save. Within a minute
// `restoreFlipped()` (runs every 30 s) puts every saved row back with its old ID number and writes restored_at
// (+ restore_note if a row could not go back, e.g. its ID was taken meanwhile). Favorites of a deleted episode show
// "This has been deleted" on the member's Favorites shelf until then.
//
// Why a holding table instead of an is_deleted column on every table: 70+ places read episodes, messages and posts;
// one missed "where is_deleted = 0" would show a deleted thing again. Here nothing else had to change.
import { sql } from 'kysely';
import { db } from './db.js';
import { memeDb } from './meme-db.js';

// 13.059 (Salem B.2.5 + DD): + 'meme' (MemeBox post, in memebox.sqlite), 'memecomment', 'episodecomment' (comments on UnionRadio/unionTV).
// ~~export type DeletedKind = 'episode' | 'chat' | 'worldfeed' | 'comment' | 'broadcast';~~ (out of date, 13.059)
export type DeletedKind = 'episode' | 'chat' | 'worldfeed' | 'comment' | 'broadcast' | 'meme' | 'memecomment' | 'episodecomment' | 'gardenbux' | 'gardenbuxcomment' | 'waterfall'; // README-UnionWaterfall11.md: + waterfall; 13.058: + broadcast; 22.041: + gardenbux; 22.044: + gardenbuxcomment

/** For each kind: the main table, and the tables whose rows hang off it (column = the main row's id). database 'meme' = memebox.sqlite
 *  (the copy still goes into DeletedContent in database.sqlite, so there is one place to bring things back from). */
const PLAN: Record<DeletedKind, { main: string; children: [string, string][]; database?: 'meme' }> = {
  episode: {
    main: 'UserBroadcastEpisodes',
    children: [['UserBroadcastEpisodeMedia', 'episode_id'], ['UserBroadcastEpisodePlays', 'episode_id'], ['UserBroadcastEpisodeVotes', 'episode_id'],
      ['UserBroadcastEpisodeFavorites', 'episode_id'], ['UserBroadcastEpisodeComments', 'episode_id'], ['UnionRadioReminders', 'episode_id'],
      ['UnionRadioTopPicks', 'episode_id']],
  },
  chat: { main: 'messages', children: [['ChatMessageVotes', 'message_id']] },
  worldfeed: {
    main: 'SocialMediaPosts',
    children: [['SocialMediaPostComments', 'post_id'], ['SocialMediaPostVotes', 'post_id'], ['SocialMediaPostAnonymousVotes', 'post_id'],
      ['SocialMediaPostFavorites', 'post_id']],
  },
  comment: { main: 'SocialMediaPostComments', children: [] },
  broadcast: { main: 'UserBroadcasts', children: [['UserBroadcastFavorites', 'broadcast_id'], ['UserBroadcastFollows', 'broadcast_id']] }, // 13.058 (Salem N); 13.059 + follows
  meme: {
    main: 'MemeImplementation001Posts', database: 'meme',
    children: [['MemeImplementation001Images', 'post_id'], ['MemeImplementation001Comments', 'post_id'], ['MemeImplementation001PostVotes', 'post_id'],
      ['MemeImplementation001Favorites', 'post_id']],
  },
  memecomment: { main: 'MemeImplementation001Comments', database: 'meme', children: [['MemeImplementation001CommentVotes', 'comment_id']] },
  episodecomment: { main: 'UserBroadcastEpisodeComments', children: [] },
  // 22.041: a TheGardenBux post with its pictures/videos and votes. Its GardenBuxRewards rows are NEVER removed (they are paid tickets).
  // ~~gardenbux: { main: 'GardenBuxPosts', children: [['GardenBuxMedia', 'post_id'], ['GardenBuxVotes', 'post_id']] },~~ (22.044: + comments)
  gardenbux: { main: 'GardenBuxPosts', children: [['GardenBuxMedia', 'post_id'], ['GardenBuxVotes', 'post_id'], ['GardenBuxCommentVotes', 'post_id'], ['GardenBuxComments', 'post_id']] },
  // 22.044 (Salem C): one comment under a TheGardenBux post, with its votes.
  gardenbuxcomment: { main: 'GardenBuxComments', children: [['GardenBuxCommentVotes', 'comment_id']] },
  // README-UnionWaterfall11.md (V5.01.01): a UnionWaterfall#11 posting. Its applications stay (they are each applicant's own record and count
  // toward their 100-per-3-hours limit).
  waterfall: { main: 'WaterfallPosts', children: [] },
};
const PLAN_EPISODE_FOLLOWS: [string, string] = ['UserEpisodeFollows', 'episode_id']; // 13.059
PLAN.episode.children.push(PLAN_EPISODE_FOLLOWS);
const connectionFor = (kind: DeletedKind) => (PLAN[kind].database === 'meme' ? memeDb : db);

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
// 13.056 big test: takes the connection to ask on. Inside a transaction it MUST be the transaction (trx): SQLite has one
// connection here, and asking on `db` while the transaction holds it waited forever (the 30th dislike never answered).
// ~~`.execute(db)` always~~ (out of date)
const tableExists = async (table: string, on: { getExecutor: unknown } = db) => !!(await sql<{ name: string }>`SELECT name FROM sqlite_master WHERE type = 'table' AND name = ${table}`.execute(on as typeof db)).rows.length;

/**
 * Copies the thing + its rows into DeletedContent (is_deleted = 1), then removes them from the live tables, in one
 * transaction. Returns the DeletedContent id, or null when there was nothing with that id.
 */
export async function softDelete(kind: DeletedKind, itemId: number, opts: { reason: string; deletedBy?: number | null; title?: string | null; ownerId?: number | null }) {
  const plan = PLAN[kind];
  if (plan.database) return softDeleteElsewhere(kind, itemId, opts);
  return db.transaction().execute(async trx => {
    const main = (await sql<Record<string, unknown>>`SELECT * FROM ${sql.table(plan.main)} WHERE id = ${itemId}`.execute(trx)).rows;
    if (!main.length) return null;
    const saved: Record<string, Record<string, unknown>[]> = { [plan.main]: main };
    for (const [table, column] of plan.children) {
      if (!(await tableExists(table, trx))) continue;
      const rows = (await sql<Record<string, unknown>>`SELECT * FROM ${sql.table(table)} WHERE ${sql.ref(column)} = ${itemId}`.execute(trx)).rows;
      if (rows.length) saved[table] = rows;
    }
    const row = main[0];
    const inserted = await trx.insertInto('DeletedContent').values({
      kind, item_id: itemId,
      title: (opts.title ?? String(row.name ?? row.content ?? '')).slice(0, 300) || null,
      owner_id: opts.ownerId ?? (Number(row.user_id) || null),
      reason: opts.reason.slice(0, 300), deleted_by: opts.deletedBy ?? null,
      deleted_at: new Date().toISOString(), restored_at: null, restore_note: null,
      saved_rows: JSON.stringify(saved),
    }).returning('id').executeTakeFirstOrThrow();
    for (const [table, column] of plan.children) {
      if (saved[table]) await sql`DELETE FROM ${sql.table(table)} WHERE ${sql.ref(column)} = ${itemId}`.execute(trx);
    }
    await sql`DELETE FROM ${sql.table(plan.main)} WHERE id = ${itemId}`.execute(trx);
    return Number(inserted.id);
  });
}

/** 13.059: the same for a thing in another database (MemeBox): read + copy there, save the copy here, then remove it there. */
async function softDeleteElsewhere(kind: DeletedKind, itemId: number, opts: { reason: string; deletedBy?: number | null; title?: string | null; ownerId?: number | null }) {
  const plan = PLAN[kind];
  const other = connectionFor(kind);
  const main = (await sql<Record<string, unknown>>`SELECT * FROM ${sql.table(plan.main)} WHERE id = ${itemId}`.execute(other)).rows;
  if (!main.length) return null;
  const saved: Record<string, Record<string, unknown>[]> = { [plan.main]: main };
  for (const [table, column] of plan.children) {
    if (!(await tableExists(table, other))) continue;
    const rows = (await sql<Record<string, unknown>>`SELECT * FROM ${sql.table(table)} WHERE ${sql.ref(column)} = ${itemId}`.execute(other)).rows;
    if (rows.length) saved[table] = rows;
  }
  const row = main[0];
  const inserted = await db.insertInto('DeletedContent').values({
    kind, item_id: itemId,
    title: (opts.title ?? String(row.title ?? row.name ?? row.content ?? '')).slice(0, 300) || null,
    owner_id: opts.ownerId ?? (Number(row.user_id) || null),
    reason: opts.reason.slice(0, 300), deleted_by: opts.deletedBy ?? null,
    deleted_at: new Date().toISOString(), restored_at: null, restore_note: null,
    saved_rows: JSON.stringify(saved),
  }).returning('id').executeTakeFirstOrThrow();
  await other.transaction().execute(async trx => {
    for (const [table, column] of plan.children) {
      if (saved[table]) await sql`DELETE FROM ${sql.table(table)} WHERE ${sql.ref(column)} = ${itemId}`.execute(trx);
    }
    await sql`DELETE FROM ${sql.table(plan.main)} WHERE id = ${itemId}`.execute(trx);
  });
  return Number(inserted.id);
}

/**
 * 13.056 (Salem C): something an admin brought back (flipped to 0 and restored) is never deleted automatically again: members can
 * keep liking or disliking it for ever; the admin already decided it stays.
 */
export async function keptByAdmin(kind: DeletedKind, itemId: number) {
  const row = await db.selectFrom('DeletedContent').select('id').where('kind', '=', kind).where('item_id', '=', itemId)
    .where('is_deleted', '=', 0).where('restored_at', 'is not', null).executeTakeFirst();
  return !!row;
}

/** Rows flipped back to is_deleted = 0 by hand: put their saved rows back (same ids). Columns that no longer exist are skipped. */
export async function restoreFlipped() {
  const flipped = await db.selectFrom('DeletedContent').select(['id', 'kind', 'item_id', 'saved_rows'])
    .where('is_deleted', '=', 0).where('restored_at', 'is', null).limit(50).execute();
  for (const entry of flipped) {
    const problems: string[] = [];
    let saved: Record<string, Record<string, unknown>[]> = {};
    try { saved = JSON.parse(entry.saved_rows || '{}'); } catch { problems.push('saved_rows is not valid JSON'); }
    const plan = PLAN[entry.kind as DeletedKind];
    // The main row first, then the rows hanging off it.
    const order = plan ? [plan.main, ...plan.children.map(([t]) => t)].filter(t => saved[t]) : Object.keys(saved);
    const target = plan ? connectionFor(entry.kind as DeletedKind) : db; // 13.059: MemeBox things go back into memebox.sqlite
    await target.transaction().execute(async trx => {
      for (const table of order) {
        if (!NAME.test(table) || !(await tableExists(table, trx))) { problems.push(`${table}: table missing`); continue; }
        const columns = new Set((await sql<{ name: string }>`SELECT name FROM pragma_table_info(${table})`.execute(trx)).rows.map(c => c.name));
        for (const row of saved[table] || []) {
          const keys = Object.keys(row).filter(k => columns.has(k) && NAME.test(k));
          if (!keys.length) continue;
          const result = await sql`INSERT OR IGNORE INTO ${sql.table(table)} (${sql.join(keys.map(k => sql.ref(k)))}) VALUES (${sql.join(keys.map(k => row[k] as any))})`.execute(trx);
          if (!Number(result.numAffectedRows ?? 1)) problems.push(`${table} #${row.id ?? '?'} already taken`);
        }
      }
    });
    await db.updateTable('DeletedContent').set({ restored_at: new Date().toISOString(), restore_note: problems.length ? problems.join('; ').slice(0, 1000) : 'restored' })
      .where('id', '=', entry.id).execute();
    console.log(`[SOFT DELETE] DeletedContent #${entry.id} (${entry.kind} #${entry.item_id}) restored${problems.length ? ` with notes: ${problems.join('; ')}` : ''}`);
  }
  return flipped.length;
}

let timer: NodeJS.Timeout | null = null;
/** Called once from index.ts. */
export function startSoftDeleteRestorer() {
  if (timer) return;
  timer = setInterval(() => { restoreFlipped().catch(error => console.error('[SOFT DELETE] restore failed:', error)); }, 30_000);
  timer.unref();
}

/** Episodes a member had favorited that are now deleted (for "This has been deleted" on their Favorites shelf). */
export async function deletedFavoriteEpisodes(userId: number) {
  const rows = (await sql<{ id: number; item_id: number; title: string | null; deleted_at: string | null; reason: string | null }>`
    SELECT d.id, d.item_id, d.title, d.deleted_at, d.reason FROM DeletedContent d, json_each(d.saved_rows, '$.UserBroadcastEpisodeFavorites') f
    WHERE d.kind = 'episode' AND d.is_deleted = 1 AND json_extract(f.value, '$.user_id') = ${userId}
    ORDER BY d.deleted_at DESC LIMIT 50`.execute(db).catch(() => ({ rows: [] as never[] }))).rows;
  return rows.map(r => ({ episodeId: Number(r.item_id), name: r.title || 'An episode', deletedAt: r.deleted_at }));
}
