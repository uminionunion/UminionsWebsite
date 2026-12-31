// README 21.006 (V3.06, Salem T): umiMail is delivered by OUR server, through a queue, when the server is quiet.
//
//   1. Every umiMail (member mail, follower notices, store notices, admin alerts, announcements) is written to UmiMailQueue first.
//      The sender's "Sent" copy appears at once; the recipient's inbox copy is written when the queue delivers it.
//   2. The queue worker runs every 15 seconds. It delivers when the server is QUIET (fewer than UMIMAIL_QUIET_REQUESTS requests in
//      the last 10 seconds, default 40), or when a message has waited UMIMAIL_MAX_DELAY_MINUTES (default 15), so nothing waits forever.
//   3. "Immediate" mail jumps to the top and is delivered at once. Each member gets 3 immediates per week (Monday to Sunday, New York
//      time). The number is NEVER shown: the API only says whether an immediate is available right now (immediate_available), so the
//      member just sees the Immediate switch turn off after the third until the week ends.
//   4. Admin / system notices (store sales, payouts, alerts) may use immediate without counting against anyone.
// Undo: set UMIMAIL_QUEUE=off in the uhub-api environment: everything is delivered at once again (the old behaviour).
import type { Request, Response, NextFunction } from 'express';
import { notifyPhonesLater } from './push.js'; // 22.058: phone notifications
import { sql } from 'kysely';
import { db } from './db.js';
/** 22.058: a umiMail notice to more people than this (followers of a busy show) makes no phone buzz. */
export const PUSH_NOTICE_MAX = 20;

export const IMMEDIATES_PER_WEEK = 3;
const QUIET_REQUESTS = Number(process.env.UMIMAIL_QUIET_REQUESTS) || 40;
const MAX_DELAY_MS = (Number(process.env.UMIMAIL_MAX_DELAY_MINUTES) || 15) * 60_000;
const queueOff = () => String(process.env.UMIMAIL_QUEUE || '').toLowerCase() === 'off';
const DAY = 86400_000;
const KEEP_DAYS = 3;
const SAVED_KEEP_DAYS = 3 * 365;
const expiresFor = (saved: boolean, from = Date.now()) => new Date(from + (saved ? SAVED_KEEP_DAYS : KEEP_DAYS) * DAY).toISOString();

// ---- how busy is the server? (requests seen in the last 10 seconds) ----
const recent: number[] = [];
export function countRequestForQueue(_req: Request, _res: Response, next: NextFunction) {
  const now = Date.now();
  recent.push(now);
  while (recent.length && now - recent[0] > 10_000) recent.shift();
  if (recent.length > 100_000) recent.splice(0, recent.length - 100_000);
  next();
}
export const serverIsQuiet = () => {
  const now = Date.now();
  while (recent.length && now - recent[0] > 10_000) recent.shift();
  return recent.length < QUIET_REQUESTS;
};

// ---- the weekly immediates (hidden count) ----
/** "2026-W51": the ISO week of this moment in New York time (weeks start Monday). */
export function weekKey(at = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value);
  const date = new Date(Date.UTC(get('year'), get('month') - 1, get('day')));
  const dayNumber = (date.getUTCDay() + 6) % 7; // Monday = 0
  date.setUTCDate(date.getUTCDate() - dayNumber + 3); // the Thursday of this week decides the year
  const firstThursday = new Date(Date.UTC(date.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((date.getTime() - firstThursday.getTime()) / DAY - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
export async function immediateAvailable(userId: number): Promise<boolean> {
  const row = await db.selectFrom('UmiMailImmediateUse').select(db.fn.countAll<number>().as('n'))
    .where('user_id', '=', userId).where('week_key', '=', weekKey()).executeTakeFirst().catch(() => undefined);
  return Number(row?.n || 0) < IMMEDIATES_PER_WEEK;
}
/** Uses one of this week's immediates. False (and nothing used) when none is left. */
export async function useImmediate(userId: number): Promise<boolean> {
  return db.transaction().execute(async trx => {
    const key = weekKey();
    const row = await trx.selectFrom('UmiMailImmediateUse').select(trx.fn.countAll<number>().as('n'))
      .where('user_id', '=', userId).where('week_key', '=', key).executeTakeFirstOrThrow();
    if (Number(row.n) >= IMMEDIATES_PER_WEEK) return false;
    await trx.insertInto('UmiMailImmediateUse').values({ user_id: userId, week_key: key }).execute();
    return true;
  });
}

// ---- writing to the queue ----
export type QueuedMail = {
  kind: 'mail' | 'notice' | 'announcement';
  fromUserId: number | null;
  toUserIds: number[];
  subject: string;
  body: string;
  link?: string | null;
  keepSaved?: boolean; // kept 3 years like saved mail (announcements, receipts)
  immediate?: boolean;
  noPhone?: boolean; // 22.084: no umiMail phone buzz (a followed room's note already sent its own)
};
// 22.083 (Salem: "all umiMail messages and attachments must be sanitized"): every umiMail passes here, whoever writes it, so the subject,
// body and link are cleaned here once more (control characters and < > removed, lengths capped). umiMail has no attachments today; if
// one is ever added it must go through safe-picture.ts (pictures) or be refused (README 32.11).
export const sanitizeMailText = (value: unknown, max: number) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/g, '').slice(0, max);
/** 22.083: accounts whose ban appeal ended with "Keep PermaBan" (users.ban_appeal_blocked = 1) get and send no umiMail at all. */
async function mailBlockedAccounts(ids: number[]): Promise<Set<number>> {
  if (!ids.length) return new Set();
  const rows = await db.selectFrom('users').select('id').where('id', 'in', ids).where('ban_appeal_blocked', '=', 1).execute().catch(() => []);
  return new Set(rows.map(r => r.id));
}
export async function queueUmiMail(mail: QueuedMail): Promise<number> {
  mail = { ...mail, subject: sanitizeMailText(mail.subject, 150), body: sanitizeMailText(mail.body, 10_000), link: mail.link ? sanitizeMailText(mail.link, 300) : null };
  let ids = [...new Set(mail.toUserIds.filter(id => Number.isInteger(id) && id > 0))];
  const blockedAccounts = await mailBlockedAccounts(mail.fromUserId ? [...ids, mail.fromUserId] : ids);
  if (mail.fromUserId && blockedAccounts.has(mail.fromUserId)) return 0;
  ids = ids.filter(id => !blockedAccounts.has(id));
  if (!ids.length) return 0;
  const row = await db.insertInto('UmiMailQueue').values({
    kind: mail.kind, from_user_id: mail.fromUserId, to_user_id: ids.length === 1 ? ids[0] : null,
    recipients_json: ids.length === 1 ? null : JSON.stringify(ids), subject: mail.subject, body: mail.body, link: mail.link ?? null,
    keep_saved: mail.keepSaved ? 1 : 0, immediate: mail.immediate ? 1 : 0, ...(mail.noPhone ? { no_phone: 1 } : {}), deliver_by: new Date(Date.now() + MAX_DELAY_MS).toISOString(),
  }).returning('id').executeTakeFirstOrThrow();
  if (mail.immediate || queueOff()) await deliverQueued({ onlyId: row.id }).catch(error => console.error('[UMIMAIL-QUEUE] immediate delivery failed:', error));
  return ids.length;
}

async function blockedPairs(authorId: number, ids: number[]) {
  const blocks = await db.selectFrom('blocked_users').select(['blocker_id', 'blocked_id'])
    .where(eb => eb.or([eb('blocker_id', '=', authorId), eb('blocked_id', '=', authorId)])).execute();
  const blocked = new Set(blocks.map(b => (b.blocker_id === authorId ? b.blocked_id : b.blocker_id)));
  return ids.filter(id => !blocked.has(id));
}

let running = false;
/** Delivers queued mail. With onlyId: just that one (immediate). Otherwise immediates first, then the rest when quiet or overdue. */
export async function deliverQueued(options: { onlyId?: number; force?: boolean; limit?: number } = {}): Promise<number> {
  if (running && !options.onlyId) return 0;
  if (!options.onlyId) running = true;
  try {
    const now = new Date().toISOString();
    let query = db.selectFrom('UmiMailQueue').selectAll().where('status', '=', 'queued');
    if (options.onlyId) query = query.where('id', '=', options.onlyId);
    else if (!options.force && !serverIsQuiet()) query = query.where(eb => eb.or([eb('immediate', '=', 1), eb('deliver_by', '<=', now)]));
    const rows = await query.orderBy('immediate', 'desc').orderBy('id', 'asc').limit(options.limit || 100).execute();
    let delivered = 0;
    for (const row of rows) {
      try {
        let ids: number[] = row.to_user_id ? [row.to_user_id] : JSON.parse(row.recipients_json || '[]');
        ids = ids.filter(id => id !== row.from_user_id || row.kind !== 'mail');
        if (row.from_user_id) ids = await blockedPairs(row.from_user_id, ids);
        const created = new Date().toISOString();
        const expires = expiresFor(!!row.keep_saved);
        for (let i = 0; i < ids.length; i += 200) {
          await db.insertInto('UmiMail').values(ids.slice(i, i + 200).map(id => ({
            owner_id: id, folder: 'inbox', kind: row.kind, from_user_id: row.from_user_id, to_user_id: id,
            subject: row.subject, body: row.body, link: row.link, created_at: created, expires_at: expires,
          }))).execute();
        }
        await db.updateTable('UmiMailQueue').set({ status: 'delivered', delivered_at: created, attempts: sql`attempts + 1` as any }).where('id', '=', row.id).execute();
        delivered += 1;
        // 22.058 (v3.7): phones buzz for a umiMail from a member, or a notice to a few people (never for site-wide announcements).
        // 22.084 (Salem): no buzz for a umiMail queued with noPhone (a followed room's note, which already buzzed as "chat_follows").
        if (ids.length && !Number(row.no_phone || 0) && (row.kind === 'mail' || (row.kind === 'notice' && ids.length <= PUSH_NOTICE_MAX))) {
          const from = row.kind === 'mail' && row.from_user_id ? await db.selectFrom('users').select('username').where('id', '=', row.from_user_id).executeTakeFirst() : undefined;
          notifyPhonesLater(ids, 'umimail', { title: from?.username ? `umiMail from ${from.username}` : 'New umiMail', body: row.subject || 'You have a new umiMail.', data: { open: 'umimail' } });
        }
      } catch (error) {
        const attempts = (row.attempts || 0) + 1;
        await db.updateTable('UmiMailQueue').set({ attempts, last_error: String((error as Error)?.message || error).slice(0, 400), status: attempts >= 5 ? 'failed' : 'queued' })
          .where('id', '=', row.id).execute().catch(() => undefined);
      }
    }
    return delivered;
  } finally {
    if (!options.onlyId) running = false;
  }
}

/** Delivered rows are kept 7 days (for checking), failed ones 90 days. */
export async function cleanupQueue(now = Date.now()) {
  await db.deleteFrom('UmiMailQueue').where('status', '=', 'delivered').where('delivered_at', '<', new Date(now - 7 * DAY).toISOString()).execute();
  await db.deleteFrom('UmiMailQueue').where('status', '=', 'failed').where('created_at', '<', new Date(now - 90 * DAY).toISOString()).execute();
  await db.deleteFrom('UmiMailImmediateUse').where('used_at', '<', new Date(now - 30 * DAY).toISOString()).execute();
}

let timer: NodeJS.Timeout | null = null;
export function startUmiMailQueue() {
  if (timer) return;
  timer = setInterval(() => { void deliverQueued().catch(error => console.error('[UMIMAIL-QUEUE] delivery failed:', error)); }, 15_000);
  timer.unref?.();
  const daily = setInterval(() => { void cleanupQueue().catch(() => undefined); }, 6 * 3600_000);
  daily.unref?.();
}
