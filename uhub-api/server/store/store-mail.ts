// README 22.048 (Salem, 2026-12-19): "Lets make sure the database that tracks these logs also tracks any umiMails we sent to these individuals
// more specifically like their receipts from purchases made. So that way we can double check if we sent them the right tax percentage or
// wrong numbers or so; just by checking in the database what their emailed receipt contents said."
//
// Every store file imports sendSystemNotice from HERE, not from ../umimail.js. It sends the umiMail exactly as before, then writes one
// StoreMailRecords row per person: the subject and text as the umiMail holds them (same cleaning, same length limits), the order / sale /
// withdrawal / payoff it belongs to, and the numbers it was built from (amounts_json, in cents). The table is append-only (triggers) and
// kept 27 years like purchases. A failed copy never stops the umiMail; a failed umiMail is still copied, marked delivered = 0.
// Look one up: table StoreMailRecords in uhub-sqlite-web, or GET /api/store/admin/mail-records?user=&order=&sale= (user id 1 only).
import { db } from '../db.js';
import { sendSystemNotice as sendUmiMailNotice } from '../umimail.js';
import { PURCHASE_RETAIN } from './store-log.js';

export type StoreMailMeta = {
  kind?: string;
  wcOrderId?: number | null;
  escrowId?: number | null;
  withdrawalId?: number | null;
  payoffId?: number | null;
  amounts?: Record<string, unknown>;
};

// The same cleaning umimail.ts uses, so the copy is what the person really reads.
const clean = (value: unknown, max: number) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/g, '').trim().slice(0, max);
const kindFrom = (subject: string) => clean(subject.split(/[:\s]/)[0] || 'notice', 40).toLowerCase() || 'notice';
const idOrNull = (value: unknown) => (Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : null);

/** Sends a store umiMail (same arguments as umimail.ts) and keeps a copy for every recipient. Never throws. */
export async function sendSystemNotice(recipientIds: number[], subject: string, body: string, link: string | null = null, immediate = false, keepSaved = false, meta: StoreMailMeta = {}) {
  const sent = await sendUmiMailNotice(recipientIds, subject, body, link, immediate, keepSaved);
  await recordStoreMail(recipientIds, subject, body, link, meta, Number(sent) > 0);
  return sent;
}

export async function recordStoreMail(recipientIds: number[], subject: string, body: string, link: string | null, meta: StoreMailMeta = {}, delivered = true) {
  try {
    const people = [...new Set(recipientIds.map(Number).filter(id => Number.isInteger(id) && id > 0))];
    if (!people.length) return;
    const amounts = meta.amounts && Object.keys(meta.amounts).length ? JSON.stringify(meta.amounts) : null;
    const retain = PURCHASE_RETAIN();
    await db.insertInto('StoreMailRecords').values(people.map(userId => ({
      user_id: userId, kind: clean(meta.kind || kindFrom(subject), 40), subject: clean(subject, 150), body: clean(body, 5000),
      link: link ? clean(link, 300) : null, wc_order_id: idOrNull(meta.wcOrderId), escrow_id: idOrNull(meta.escrowId),
      withdrawal_id: idOrNull(meta.withdrawalId), payoff_id: idOrNull(meta.payoffId), amounts_json: amounts, delivered: delivered ? 1 : 0, retain_until: retain,
    }))).execute();
  } catch (error) {
    console.error('[STORE] umiMail copy not saved:', (error as Error)?.message || error);
  }
}

/** User id 1: the copies, newest first, filtered by person, order or sale. */
export async function storeMailRecords(filter: { user?: unknown; order?: unknown; sale?: unknown; limit?: unknown }) {
  let query = db.selectFrom('StoreMailRecords').selectAll().orderBy('id', 'desc');
  const user = idOrNull(filter.user), order = idOrNull(filter.order), sale = idOrNull(filter.sale);
  if (user) query = query.where('user_id', '=', user);
  if (order) query = query.where('wc_order_id', '=', order);
  if (sale) query = query.where('escrow_id', '=', sale);
  const limit = Math.max(1, Math.min(500, Number(filter.limit) || 100));
  const rows = await query.limit(limit).execute();
  return rows.map(row => ({ ...row, amounts: row.amounts_json ? JSON.parse(row.amounts_json) : null }));
}
