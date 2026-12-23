// README 21.028 (V3.06, Salem): Traffic → "Store sales" page, for the logged-in admin user id 1 only (it names buyers).
// Which sales happened, who bought which product from which seller, whether each seller has shipped, and how long shipping takes.
// Everything comes from the store's own records (StoreOrders, StoreOrderLines, SellerEscrow), which are kept 27 years, so the page
// can look back as far as needed. Shipping time = from the sale (order paid) to the seller's "I shipped it" with a photo.
import type { Router, Request, Response, NextFunction, RequestHandler } from 'express';
import { trafficWatchers } from '../admin-roles.js'; // 22.039
import { db } from '../db.js';

const DAY = 86400_000;
const hoursBetween = (from: string | null, to: string | null) => {
  const a = from ? Date.parse(from) : NaN;
  const b = to ? Date.parse(to) : NaN;
  return Number.isFinite(a) && Number.isFinite(b) && b >= a ? (b - a) / 3600_000 : null;
};
const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((x, y) => x - y);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const average = (values: number[]) => (values.length ? values.reduce((s, v) => s + v, 0) / values.length : null);

export async function salesPage(now = Date.now()) {
  const lines = await db.selectFrom('StoreOrderLines as l').innerJoin('StoreOrders as o', 'o.wc_order_id', 'l.wc_order_id')
    .leftJoin('users as b', 'b.id', 'o.buyer_user_id').leftJoin('users as s', 's.id', 'l.seller_user_id')
    .leftJoin('SellerEscrow as e', join => join.onRef('e.wc_order_id', '=', 'l.wc_order_id').onRef('e.wc_item_id', '=', 'l.wc_item_id'))
    .select(['l.wc_order_id', 'l.wc_item_id', 'l.name', 'l.sku', 'l.quantity', 'l.kind', 'l.line_cents', 'l.tax_cents', 'l.shipping_share_cents', 'l.refunded_cents',
      'l.seller_user_id', 's.username as seller', 'o.buyer_user_id', 'b.username as buyer', 'o.status', 'o.is_paid', 'o.paid_at', 'o.created_at', 'o.currency',
      'e.id as escrow_id', 'e.state as escrow_state', 'e.seller_cents', 'e.proof_at', 'e.approved_at', 'e.payout_at', 'e.denied_at', 'e.created_at as escrow_created_at'])
    .where(eb => eb.or([eb('o.is_paid', '=', 1), eb('o.status', '=', 'refunded'), eb('e.id', 'is not', null)]))
    .orderBy('l.wc_order_id', 'desc').limit(5000).execute();

  const soldAt = (l: typeof lines[number]) => l.paid_at || l.escrow_created_at || l.created_at;
  const gross = (l: typeof lines[number]) => l.line_cents + l.tax_cents + l.shipping_share_cents;
  const periods = [1, 7, 30, 90, 365].map(days => {
    const from = now - days * DAY;
    const inside = lines.filter(l => { const t = Date.parse(String(soldAt(l) || '')); return Number.isFinite(t) && t >= from; });
    return {
      days,
      orders: new Set(inside.map(l => l.wc_order_id)).size,
      items: inside.reduce((s, l) => s + (l.quantity || 1), 0),
      cents: inside.reduce((s, l) => s + gross(l), 0),
      member_cents: inside.filter(l => l.kind === 'seller').reduce((s, l) => s + gross(l), 0),
      union_cents: inside.filter(l => l.kind !== 'seller').reduce((s, l) => s + gross(l), 0),
      buyers: new Set(inside.map(l => l.buyer_user_id).filter(Boolean)).size,
    };
  });

  // Per seller: sales, money, shipped or not, and how long they take to ship.
  const sellers = new Map<number, any>();
  for (const l of lines) {
    if (l.kind !== 'seller' || !l.seller_user_id) continue;
    const row = sellers.get(l.seller_user_id) || { user_id: l.seller_user_id, username: l.seller, sales: 0, cents: 0, seller_cents: 0, shipped: 0, waiting: 0, denied: 0, hours: [] as number[], oldest_waiting_hours: 0 };
    row.sales += 1;
    row.cents += gross(l);
    row.seller_cents += l.seller_cents || 0;
    if (l.escrow_state === 'denied') row.denied += 1;
    const shipHours = hoursBetween(soldAt(l), l.proof_at);
    if (l.proof_at) { row.shipped += 1; if (shipHours !== null) row.hours.push(shipHours); }
    else if (l.escrow_state === 'awaiting_shipment') {
      row.waiting += 1;
      row.oldest_waiting_hours = Math.max(row.oldest_waiting_hours, hoursBetween(soldAt(l), new Date(now).toISOString()) || 0);
    }
    sellers.set(l.seller_user_id, row);
  }
  const sellerRows = [...sellers.values()].map(r => ({
    user_id: r.user_id, username: r.username, sales: r.sales, cents: r.cents, seller_cents: r.seller_cents, shipped: r.shipped, waiting: r.waiting, denied: r.denied,
    average_ship_hours: average(r.hours), median_ship_hours: median(r.hours), slowest_ship_hours: r.hours.length ? Math.max(...r.hours) : null,
    oldest_waiting_hours: r.waiting ? r.oldest_waiting_hours : null,
  })).sort((a, b) => b.sales - a.sales);

  // Products: how many sold, to how many different buyers.
  const products = new Map<string, any>();
  for (const l of lines) {
    const key = `${l.sku || l.name}`;
    const row = products.get(key) || { name: l.name, sku: l.sku, seller: l.kind === 'seller' ? l.seller : 'Union', items: 0, cents: 0, buyers: new Set<number>() };
    row.items += l.quantity || 1;
    row.cents += gross(l);
    if (l.buyer_user_id) row.buyers.add(l.buyer_user_id);
    products.set(key, row);
  }
  const productRows = [...products.values()].map(p => ({ name: p.name, sku: p.sku, seller: p.seller, items: p.items, cents: p.cents, buyers: p.buyers.size }))
    .sort((a, b) => b.items - a.items).slice(0, 50);

  const allShipHours = sellerRows.length ? lines.filter(l => l.kind === 'seller' && l.proof_at).map(l => hoursBetween(soldAt(l), l.proof_at)).filter((h): h is number => h !== null) : [];
  const recent = lines.slice(0, 150).map(l => ({
    wc_order_id: l.wc_order_id, sold_at: soldAt(l), buyer: l.buyer || (l.buyer_user_id ? `user ${l.buyer_user_id}` : 'guest') /* 22.062: ~~'logged out'~~ */,
    product: l.name, sku: l.sku, quantity: l.quantity, cents: gross(l), currency: l.currency, seller: l.kind === 'seller' ? (l.seller || `user ${l.seller_user_id}`) : 'Union',
    kind: l.kind, state: l.kind === 'seller' ? l.escrow_state : (l.status === 'refunded' ? 'refunded' : 'paid'),
    shipped_at: l.proof_at, ship_hours: hoursBetween(soldAt(l), l.proof_at), released_at: l.approved_at, paid_out_at: l.payout_at,
  }));
  return {
    periods, sellers: sellerRows, products: productRows, recent,
    shipping: { shipped: allShipHours.length, average_hours: average(allShipHours), median_hours: median(allShipHours),
      waiting: lines.filter(l => l.escrow_state === 'awaiting_shipment').length },
  };
}

export function addSalesStatsRoutes(router: Router, authenticate: RequestHandler) {
  // ~~user id 1 only~~ (out of date, 22.039: every admin with the Traffic button, watch only; admin-roles.ts trafficWatchers)
  const userOne = trafficWatchers('the store sales') as RequestHandler;
  router.get('/api/monitor/sales', authenticate, userOne, async (_req: Request, res: Response, next: NextFunction) => {
    try { res.set('Cache-Control', 'no-store, private').json(await salesPage()); } catch (error) { next(error); }
  });
}
