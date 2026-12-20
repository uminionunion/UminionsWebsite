// README 22.038 (Salem 2026-12-17): "log as much of this for traffic and analytics and metric purposes". Traffic → page 20
// "Million-Pixel" (user id 1 only, because it names buyers and painters, like page 17 Store sales).
//
//   Kept for good, in database.sqlite:  every ticket change (PixelTicketLedger: bought, refunded, spent on which pixel, gift taken back),
//                                       every coat of paint (MillionPixelHistory: who, which pixel, which layer, which colour, when),
//                                       every pack sold (StoreOrderLines kind 'pixeltickets' + StoreOrders, from WooCommerce).
//   Daily totals, in logs.sqlite:       metric 'million_pixel' = what the server saw (pixel looked at, empty or taken, painted, refused
//                                       and why, tickets added / taken back with their amount); metric 'million_pixel_click' = the
//                                       board's buttons (counts only, no accounts). Kept 400 days, monthly totals for good.
//   GET /api/monitor/million-pixel (user id 1)
import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { trafficWatchers } from './admin-roles.js'; // 22.039
import { sql } from 'kysely';
import { db } from './db.js';
import { dayOf, logsDb, stat } from './monitor-db.js';
import { TICKET_COLOURS, ticketColourCounts, ticketColoursText } from './pixel-ticket-colours.js'; // 22.040

export type MillionPixelNote =
  | 'look' | 'look_empty' | 'look_taken' | 'look_locked' // someone clicked a pixel (its popup opened)
  | 'paint' | 'paint_empty' | 'paint_layer' // a coat of paint went on (on an empty pixel / on top of another colour)
  | 'refused_closed' | 'refused_tickets' | 'refused_locked' | 'refused_fast' | 'refused_bad' // a paint that was refused, and why
  | 'tickets_added' | 'tickets_taken_back' | 'tickets_spent'; // value = how many tickets

/** One Million-Pixel event for the daily totals. Never throws. */
export function noteMillionPixel(kind: MillionPixelNote, tickets = 0) {
  try { stat('million_pixel', kind, Math.max(0, Math.round(tickets))); } catch { /* never break the board because of logging */ }
}

// The board's buttons, sent by the browser beacon (lib/site-monitor.ts trackMillionPixel) as kind 'pixel'. Only these names count.
export const MILLION_PIXEL_ACTIONS = new Set([
  'open board', 'pick pixel', 'pick color', 'paint', 'cancel', 'buy pack', 'live layer', 'layer 1', 'layer 2', 'layer 3', 'layer 4', 'layer 5',
  'layer 6', 'layer 7', 'layer 8', 'layer 9', 'layer 10', 'not enough tickets', 'open from home', 'inventory opened',
  'find pixel', 'pick swatch', // 22.042: the coordinates box and the colour swatches
]);
export function noteMillionPixelClick(name: unknown) {
  const value = typeof name === 'string' ? name.trim().toLowerCase().slice(0, 40) : '';
  if (MILLION_PIXEL_ACTIONS.has(value)) stat('million_pixel_click', value);
}

const PERIODS = [{ label: '24 hours', days: 1 }, { label: '7 days', days: 7 }, { label: '30 days', days: 30 }, { label: '90 days', days: 90 }, { label: '1 year', days: 365 }];
const DAY = 24 * 60 * 60 * 1000;
const isoSince = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const spaceSince = (days: number) => isoSince(days).replace('T', ' ').slice(0, 19); // CURRENT_TIMESTAMP columns
const num = (value: unknown) => Number(value ?? 0) || 0;

function dailyTotals(metric: string, fromDay: string) {
  const rows = logsDb.prepare('SELECT key, SUM(n) AS n, SUM(total) AS total FROM daily WHERE metric = ? AND day >= ? GROUP BY key').all(metric, fromDay) as { key: string; n: number; total: number }[];
  return Object.fromEntries(rows.map(r => [r.key, { n: num(r.n), total: num(r.total) }]));
}

export async function millionPixelPage() { // exported for tests (22.040)
  const periods = [];
  for (const { label, days } of PERIODS) {
    const iso = isoSince(days);
    const space = spaceSince(days);
    const tickets = (await sql<{ bought: number; buyers: number; refunded: number; spent: number; spenders: number; removed: number; admin: number; given: number; garden: number }>`
      SELECT
        COALESCE(SUM(CASE WHEN ref LIKE 'wc:%' AND delta > 0 THEN delta END), 0) AS bought,
        COUNT(DISTINCT CASE WHEN ref LIKE 'wc:%' AND delta > 0 THEN user_id END) AS buyers,
        COALESCE(SUM(CASE WHEN ref LIKE 'wc-refund:%' THEN -delta END), 0) AS refunded,
        COALESCE(SUM(CASE WHEN ref LIKE 'spend:%' THEN -delta END), 0) AS spent,
        COUNT(DISTINCT CASE WHEN ref LIKE 'spend:%' THEN user_id END) AS spenders,
        COALESCE(SUM(CASE WHEN ref LIKE 'gift-removed:%' THEN -delta END), 0) AS removed,
        COALESCE(SUM(CASE WHEN reason LIKE '%credited by admin%' THEN delta END), 0) AS admin,
        COALESCE(SUM(CASE WHEN ref LIKE 'admin-grant:%' THEN delta END), 0) AS given,
        COALESCE(SUM(CASE WHEN ref LIKE 'gardenbux:%' THEN delta END), 0) AS garden
      FROM PixelTicketLedger WHERE created_at >= ${iso}`.execute(db)).rows[0];
    const paints = (await sql<{ paints: number; empty: number; layered: number; painters: number; pixels: number }>`
      SELECT COUNT(*) AS paints, COALESCE(SUM(change_number = 1), 0) AS empty, COALESCE(SUM(change_number > 1), 0) AS layered,
        COUNT(DISTINCT changed_by_user_id) AS painters, COUNT(DISTINCT pixel_x * 1000 + pixel_y) AS pixels
      FROM MillionPixelHistory WHERE changed_at >= ${space}`.execute(db)).rows[0];
    const packs = (await sql<{ orders: number; packs: number; cents: number; tickets: number }>`
      SELECT COUNT(DISTINCT l.wc_order_id) AS orders, COALESCE(SUM(l.quantity), 0) AS packs,
        COALESCE(SUM(l.line_cents + l.tax_cents), 0) AS cents, COALESCE(SUM(l.quantity * l.pixeltickets_each), 0) AS tickets
      FROM StoreOrderLines l JOIN StoreOrders o ON o.wc_order_id = l.wc_order_id
      WHERE l.kind = 'pixeltickets' AND o.is_paid = 1 AND COALESCE(o.paid_at, o.created_at, o.synced_at) >= ${iso.slice(0, 19)}`.execute(db)).rows[0];
    const fromDay = dayOf(Date.now() - (days - 1) * DAY);
    periods.push({
      label, days,
      tickets: Object.fromEntries(Object.entries(tickets || {}).map(([k, v]) => [k, num(v)])),
      paints: Object.fromEntries(Object.entries(paints || {}).map(([k, v]) => [k, num(v)])),
      packs: Object.fromEntries(Object.entries(packs || {}).map(([k, v]) => [k, num(v)])),
      server: dailyTotals('million_pixel', fromDay),
      clicks: dailyTotals('million_pixel_click', fromDay),
    });
  }
  const board = (await sql<{ painted: number; locked: number; changes: number }>`
    SELECT COUNT(*) AS painted, COALESCE(SUM(change_count >= 10), 0) AS locked, COALESCE(SUM(change_count), 0) AS changes FROM MillionPixels WHERE change_count > 0`.execute(db)).rows[0];
  const layers = (await sql<{ layer: number; pixels: number }>`SELECT change_count AS layer, COUNT(*) AS pixels FROM MillionPixels WHERE change_count > 0 GROUP BY change_count ORDER BY change_count`.execute(db)).rows;
  const held = (await sql<{ tickets: number; members: number }>`SELECT COALESCE(SUM(total_pixeltickets), 0) AS tickets, COALESCE(SUM(total_pixeltickets > 0), 0) AS members FROM MillionPixelUserTickets`.execute(db)).rows[0];
  const open = (await db.selectFrom('SecretSettings').select('value').where('key', '=', 'million_pixel_open').executeTakeFirst())?.value === 'yes';
  const packList = (await sql<{ name: string; tickets_each: number; packs: number; cents: number; buyers: number }>`
    SELECT l.name, l.pixeltickets_each AS tickets_each, COALESCE(SUM(l.quantity), 0) AS packs, COALESCE(SUM(l.line_cents + l.tax_cents), 0) AS cents,
      COUNT(DISTINCT o.buyer_user_id) AS buyers
    FROM StoreOrderLines l JOIN StoreOrders o ON o.wc_order_id = l.wc_order_id
    WHERE l.kind = 'pixeltickets' AND o.is_paid = 1 GROUP BY l.pixeltickets_each, l.name ORDER BY l.pixeltickets_each`.execute(db)).rows;
  const ledger = (await sql<{ id: number; at: string; user_id: number; username: string | null; delta: number; reason: string; ref: string; source: string | null; balance_after: number | null }>`
    SELECT p.id, p.created_at AS at, p.user_id, u.username, p.delta, p.reason, p.ref, p.source, p.balance_after
    FROM PixelTicketLedger p LEFT JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT 100`.execute(db)).rows;
  const recentPaints = (await sql<{ id: number; at: string; user_id: number; username: string | null; x: number; y: number; layer: number; color: string }>`
    SELECT h.id, h.changed_at AS at, h.changed_by_user_id AS user_id, u.username, h.pixel_x AS x, h.pixel_y AS y, h.change_number AS layer, h.color
    FROM MillionPixelHistory h LEFT JOIN users u ON u.id = h.changed_by_user_id ORDER BY h.id DESC LIMIT 60`.execute(db)).rows;
  const holders = (await sql<{ user_id: number; username: string | null; tickets: number; bought: number; spent: number; paints: number }>`
    SELECT t.user_id, u.username, t.total_pixeltickets AS tickets,
      (SELECT COALESCE(SUM(delta), 0) FROM PixelTicketLedger WHERE user_id = t.user_id AND ref LIKE 'wc:%' AND delta > 0) AS bought,
      (SELECT COALESCE(SUM(-delta), 0) FROM PixelTicketLedger WHERE user_id = t.user_id AND ref LIKE 'spend:%') AS spent,
      (SELECT COUNT(*) FROM MillionPixelHistory WHERE changed_by_user_id = t.user_id) AS paints
    FROM MillionPixelUserTickets t LEFT JOIN users u ON u.id = t.user_id
    WHERE t.total_pixeltickets > 0 OR t.user_id IN (SELECT DISTINCT user_id FROM PixelTicketLedger WHERE ref LIKE 'wc:%' OR ref LIKE 'spend:%')
    ORDER BY bought DESC, t.total_pixeltickets DESC LIMIT 50`.execute(db)).rows;
  const colourPage = await ticketColoursAndChecks();
  return {
    open, periods, ...colourPage,
    board: { painted: num(board?.painted), locked: num(board?.locked), coats: num(board?.changes), of: 1_000_000, layers: layers.map(l => ({ layer: num(l.layer), pixels: num(l.pixels) })) },
    held: { tickets: num(held?.tickets), members: num(held?.members) },
    packs: packList.map(p => ({ ...p, tickets_each: num(p.tickets_each), packs: num(p.packs), cents: num(p.cents), buyers: num(p.buyers), colours: ticketColoursText(num(p.tickets_each)) })),
    holders: holders.map(h => ({ ...h, tickets: num(h.tickets), bought: num(h.bought), spent: num(h.spent), paints: num(h.paints) })),
    ledger: ledger.map(l => ({ ...l, delta: num(l.delta), balance_after: l.balance_after == null ? null : num(l.balance_after) })),
    paints: recentPaints,
  };
}

/**
 * 22.040 (Salem 2026-12-17): "Lets make sure the traffic page keeps track of how many total pixels there are of each and who has the
 * top 10pixelTickets each", and "careful about tracking where each pixelTicket came from and went because that does represent money".
 *   colours:      every member's balance turned into coloured tickets (biggest first) and added up per colour.
 *   top:          the 10 members holding the most PixelTickets, with their colours.
 *   topByColour:  for each colour, the (up to) 10 members holding the most tickets of that colour.
 *   sources:      all-time PixelTickets by where they came from / went (bought, given by user id 1, refunded, spent, gifts …).
 *   check:        the money check. For every member: the ledger added up must equal the balance, and the last row's balance_after
 *                 must equal it too. Every bought row must point at a PAID order line worth exactly that many tickets, for that buyer.
 *                 Anything else is listed under `problems` (empty = all good).
 */
async function ticketColoursAndChecks() {
  const balances = (await sql<{ user_id: number; username: string | null; tickets: number }>`
    SELECT t.user_id, u.username, t.total_pixeltickets AS tickets FROM MillionPixelUserTickets t LEFT JOIN users u ON u.id = t.user_id
    WHERE t.total_pixeltickets > 0`.execute(db)).rows.map(r => ({ ...r, tickets: num(r.tickets) }));
  const colours = TICKET_COLOURS.map(c => ({ key: c.key, name: c.name, value: c.value, tickets: 0, holders: 0 }));
  const perMember = balances.map(b => ({ ...b, counts: ticketColourCounts(b.tickets), coloursText: ticketColoursText(b.tickets) }));
  for (const member of perMember) for (const colour of colours) {
    const count = member.counts[colour.key as keyof typeof member.counts];
    if (count > 0) { colour.tickets += count; colour.holders += 1; }
  }
  const byTotal = (a: { tickets: number; user_id: number }, b: { tickets: number; user_id: number }) => b.tickets - a.tickets || a.user_id - b.user_id;
  const top = [...perMember].sort(byTotal).slice(0, 10).map(m => ({ user_id: m.user_id, username: m.username, tickets: m.tickets, colours: m.coloursText }));
  const topByColour = colours.map(colour => ({
    key: colour.key, name: colour.name,
    members: perMember.filter(m => m.counts[colour.key as keyof typeof m.counts] > 0)
      .sort((a, b) => b.counts[colour.key as keyof typeof b.counts] - a.counts[colour.key as keyof typeof a.counts] || byTotal(a, b)).slice(0, 10)
      .map(m => ({ user_id: m.user_id, username: m.username, count: m.counts[colour.key as keyof typeof m.counts], tickets: m.tickets })),
  }));
  const sourceRows = (await sql<{ source: string | null; tickets: number; rows: number }>`
    SELECT COALESCE(source, 'other') AS source, COALESCE(SUM(delta), 0) AS tickets, COUNT(*) AS rows FROM PixelTicketLedger GROUP BY COALESCE(source, 'other')`.execute(db)).rows;
  const sources = Object.fromEntries(sourceRows.map(r => [String(r.source), { tickets: num(r.tickets), rows: num(r.rows) }]));
  const problems: Array<{ user_id: number | null; username: string | null; what: string }> = [];
  const sums = (await sql<{ user_id: number; username: string | null; ledger: number; balance: number | null; last_after: number | null }>`
    SELECT l.user_id, u.username, SUM(l.delta) AS ledger, t.total_pixeltickets AS balance,
      (SELECT balance_after FROM PixelTicketLedger WHERE user_id = l.user_id ORDER BY id DESC LIMIT 1) AS last_after
    FROM PixelTicketLedger l LEFT JOIN MillionPixelUserTickets t ON t.user_id = l.user_id LEFT JOIN users u ON u.id = l.user_id
    GROUP BY l.user_id`.execute(db)).rows;
  for (const row of sums) {
    const balance = num(row.balance);
    if (num(row.ledger) !== balance) problems.push({ user_id: row.user_id, username: row.username, what: `ledger adds up to ${num(row.ledger).toLocaleString('en-US')} but the balance is ${balance.toLocaleString('en-US')}` });
    else if (row.last_after != null && num(row.last_after) !== balance) problems.push({ user_id: row.user_id, username: row.username, what: `last ledger row says ${num(row.last_after).toLocaleString('en-US')} but the balance is ${balance.toLocaleString('en-US')}` });
  }
  const noLedger = (await sql<{ user_id: number; username: string | null; tickets: number }>`
    SELECT t.user_id, u.username, t.total_pixeltickets AS tickets FROM MillionPixelUserTickets t LEFT JOIN users u ON u.id = t.user_id
    WHERE t.total_pixeltickets > 0 AND t.user_id NOT IN (SELECT DISTINCT user_id FROM PixelTicketLedger)`.execute(db)).rows;
  for (const row of noLedger) problems.push({ user_id: row.user_id, username: row.username, what: `holds ${num(row.tickets).toLocaleString('en-US')} with no ledger rows at all` });
  const bought = (await sql<{ id: number; user_id: number; username: string | null; delta: number; ref: string; is_paid: number | null; buyer: number | null; kind: string | null; worth: number | null }>`
    SELECT p.id, p.user_id, u.username, p.delta, p.ref, o.is_paid, o.buyer_user_id AS buyer, l.kind, l.quantity * l.pixeltickets_each AS worth
    FROM PixelTicketLedger p LEFT JOIN users u ON u.id = p.user_id
    LEFT JOIN StoreOrders o ON p.ref LIKE 'wc:%' AND o.wc_order_id = CAST(substr(p.ref, 4, instr(substr(p.ref, 4), ':') - 1) AS INTEGER)
    LEFT JOIN StoreOrderLines l ON l.wc_order_id = o.wc_order_id AND l.wc_item_id = CAST(substr(p.ref, 4 + instr(substr(p.ref, 4), ':')) AS INTEGER)
    WHERE p.ref LIKE 'wc:%'`.execute(db)).rows;
  for (const row of bought) {
    const why = num(row.is_paid) !== 1 ? 'its order is not stored as paid'
      : row.kind !== 'pixeltickets' ? 'its order has no PixelTickets line like that'
        : num(row.worth) !== num(row.delta) ? `the order line is worth ${num(row.worth)}, not ${num(row.delta)}`
          : row.buyer != null && num(row.buyer) !== row.user_id ? 'the order belongs to another account' : '';
    if (why) problems.push({ user_id: row.user_id, username: row.username, what: `ledger row ${row.id} (${row.ref}): ${why}` });
  }
  // 22.041 (Salem): "make sure we know in the backend which tickets were bought, which tickets come from TheGardenBux". Every
  // 'gardenbux' row must be exactly 1 ticket and match its GardenBuxRewards row (same member); every reward must have its row.
  const garden = (await sql<{ id: number; user_id: number; username: string | null; ref: string; delta: number; owner: number | null }>`
    SELECT p.id, p.user_id, u.username, p.ref, p.delta, r.user_id AS owner FROM PixelTicketLedger p LEFT JOIN users u ON u.id = p.user_id
    LEFT JOIN GardenBuxRewards r ON r.ref = p.ref WHERE p.ref LIKE 'gardenbux:%'`.execute(db).catch(() => ({ rows: [] }))).rows;
  for (const row of garden) {
    const why = row.owner == null ? 'it has no TheGardenBux reward behind it' : num(row.owner) !== row.user_id ? 'the reward belongs to another account'
      : num(row.delta) !== 1 ? `it is ${num(row.delta)} tickets, not 1` : '';
    if (why) problems.push({ user_id: row.user_id, username: row.username, what: `ledger row ${row.id} (${row.ref}): ${why}` });
  }
  const unpaid = (await sql<{ user_id: number; username: string | null; ref: string }>`
    SELECT r.user_id, u.username, r.ref FROM GardenBuxRewards r LEFT JOIN users u ON u.id = r.user_id LEFT JOIN PixelTicketLedger p ON p.ref = r.ref
    WHERE p.id IS NULL`.execute(db).catch(() => ({ rows: [] }))).rows;
  for (const row of unpaid) problems.push({ user_id: row.user_id, username: row.username, what: `TheGardenBux reward ${row.ref} has no ledger row` });
  // 22.050 (Salem): every 'welcome' row must be exactly its WelcomeGifts row's tickets, for that member, place 1–1,000.
  const welcome = (await sql<{ id: number; user_id: number; username: string | null; ref: string; delta: number; owner: number | null; tickets: number | null; place: number | null }>`
    SELECT p.id, p.user_id, u.username, p.ref, p.delta, w.user_id AS owner, w.tickets, w.place FROM PixelTicketLedger p LEFT JOIN users u ON u.id = p.user_id
    LEFT JOIN WelcomeGifts w ON w.user_id = p.user_id WHERE p.ref LIKE 'welcome:%'`.execute(db).catch(() => ({ rows: [] }))).rows;
  for (const row of welcome) {
    const why = row.owner == null ? 'it has no welcome gift behind it' : num(row.delta) !== num(row.tickets) ? `it is ${num(row.delta)} tickets, not ${num(row.tickets)}`
      : num(row.place) < 1 || num(row.place) > 1000 ? `place ${num(row.place)} is not among the first 1,000` : '';
    if (why) problems.push({ user_id: row.user_id, username: row.username, what: `ledger row ${row.id} (${row.ref}): ${why}` });
  }
  const other = sources.other;
  if (other?.rows) problems.push({ user_id: null, username: null, what: `${other.rows} ledger row(s) with no known source (${other.tickets.toLocaleString('en-US')} tickets)` });
  return {
    colours, top, topByColour, sources,
    check: { members: sums.length, boughtRows: bought.length, gardenRows: garden.length, problems: problems.slice(0, 100), problemCount: problems.length },
  };
}

export function addMillionPixelStatsRoutes(router: Router, authenticate: RequestHandler) {
  // ~~user id 1 only~~ (out of date, 22.039: every admin with the Traffic button, watch only; admin-roles.ts trafficWatchers)
  const userOne = trafficWatchers('the Million-Pixel numbers') as RequestHandler;
  router.get('/api/monitor/million-pixel', authenticate, userOne, async (_req: Request, res: Response, next: NextFunction) => {
    try { res.set('Cache-Control', 'no-store, private').json(await millionPixelPage()); } catch (error) { next(error); }
  });
}
