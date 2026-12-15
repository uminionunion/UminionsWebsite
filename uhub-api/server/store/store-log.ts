// README 21.009 (V3.06, Salem GG + HH): "log first, then do, then confirm, then deliver" for every store action.
//
// Every action (an order to take in, PixelTickets to credit, a seller's money to hold, a payout, a "delivered" note back to
// WooCommerce) gets ONE row in StoreActionLog with a unique action_key, BEFORE anything is done:
//     logged → doing → done → confirmed → delivered          (or → failed, with the error kept)
// Because the key is unique, the same order can never be credited or paid twice, even if WooCommerce tells us ten times.
// If delivery fails, the row shows how far it got (for example: payment confirmed, delivery failed), so the person is owed and
// the delivery is tried again later. A PAYMENT is never retried by us: a failed payout is marked failed and the admin and the
// seller are told; the admin starts a new payout by hand.
//
// Retention (Salem GG): category 'log' 7 days, 'error' 90 days, 'purchase' 27 years (retain_until). Every change is also appended
// to DATA_DIRECTORY/store-journal/YYYY-MM.jsonl (one JSON line per step) so a second server can copy it (README 21.0xx VPS steps).
import fs from 'fs';
import path from 'path';
import { sql } from 'kysely';
import { db } from '../db.js';

export type ActionState = 'logged' | 'doing' | 'done' | 'confirmed' | 'delivered' | 'failed';
export type ActionCategory = 'log' | 'error' | 'purchase';
const DAY = 86400_000;
const KEEP: Record<ActionCategory, number> = { log: 7 * DAY, error: 90 * DAY, purchase: 27 * 365.25 * DAY };
export const retainUntil = (category: ActionCategory, from = Date.now()) => new Date(from + KEEP[category]).toISOString();
export const PURCHASE_RETAIN = () => retainUntil('purchase');

const journalDir = () => path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'store-journal');
/** One line per step in DATA_DIRECTORY/store-journal/YYYY-MM.jsonl. Never throws (the database row is the source). */
export function journal(entry: Record<string, unknown>) {
  try {
    fs.mkdirSync(journalDir(), { recursive: true });
    const at = new Date().toISOString();
    fs.appendFileSync(path.join(journalDir(), `${at.slice(0, 7)}.jsonl`), `${JSON.stringify({ at, ...entry })}\n`);
  } catch (error) {
    console.error('[STORE-JOURNAL] could not write:', (error as Error).message);
  }
}

/** Logs the action if it is new. Returns the row (new or existing) so the caller can see how far it already got. */
export async function logAction(key: string, kind: string, ref: string | null, category: ActionCategory, detail: unknown = null) {
  const now = new Date().toISOString();
  await db.insertInto('StoreActionLog').values({
    action_key: key, kind, ref, state: 'logged', category, detail_json: detail === null ? null : JSON.stringify(detail).slice(0, 8000),
    created_at: now, updated_at: now, retain_until: retainUntil(category),
  }).onConflict(oc => oc.column('action_key').doNothing()).execute();
  const row = await db.selectFrom('StoreActionLog').selectAll().where('action_key', '=', key).executeTakeFirstOrThrow();
  if (row.created_at === now) journal({ key, kind, ref, state: 'logged', detail });
  return row;
}

/** Moves an action to its next state (and keeps the error, if any). A failure keeps the row 90 days unless it is a purchase. */
export async function setActionState(key: string, state: ActionState, error: string | null = null, detail?: unknown) {
  const row = await db.selectFrom('StoreActionLog').select(['category']).where('action_key', '=', key).executeTakeFirst();
  const category = (row?.category || 'log') as ActionCategory;
  const keepAs: ActionCategory = state === 'failed' && category === 'log' ? 'error' : category;
  await db.updateTable('StoreActionLog').set({
    state, error: error ? error.slice(0, 1000) : null, updated_at: new Date().toISOString(), category: keepAs,
    retain_until: retainUntil(keepAs), attempts: sql`attempts + ${state === 'doing' ? 1 : 0}` as any,
    ...(detail !== undefined ? { detail_json: JSON.stringify(detail).slice(0, 8000) } : {}),
  }).where('action_key', '=', key).execute();
  journal({ key, state, error, ...(detail !== undefined ? { detail } : {}) });
}

const ORDER: ActionState[] = ['logged', 'doing', 'done', 'confirmed', 'delivered'];
/** True when the action already reached (at least) this state. */
export const reached = (current: string, wanted: ActionState) => ORDER.indexOf(current as ActionState) >= ORDER.indexOf(wanted);

/** Runs `work` once per key: logged → doing → (work) → done → confirmed. A key that already reached 'confirmed' is skipped;
 *  a key whose last try FAILED runs again (that is the delivery retry). Never use it for sending money (see payouts.ts). */
export async function onceAction<T>(key: string, kind: string, ref: string | null, category: ActionCategory, work: () => Promise<T>, detail: unknown = null): Promise<{ ran: boolean; result?: T; error?: string }> {
  const row = await logAction(key, kind, ref, category, detail);
  if (reached(row.state, 'confirmed')) return { ran: false };
  try {
    await setActionState(key, 'doing');
    const result = await work();
    await setActionState(key, 'done');
    await setActionState(key, 'confirmed');
    return { ran: true, result };
  } catch (error) {
    const message = String((error as Error)?.message || error);
    await setActionState(key, 'failed', message);
    return { ran: true, error: message };
  }
}

/** Daily: deletes action rows past their retain_until (logs 7 days, errors 90 days, purchases 27 years). */
export async function cleanupActionLog(now = Date.now()) {
  const result = await db.deleteFrom('StoreActionLog').where('retain_until', '<', new Date(now).toISOString()).executeTakeFirst();
  return Number(result.numDeletedRows || 0);
}
