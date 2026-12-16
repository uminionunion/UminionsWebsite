// README 21.028 (V3.06, Salem): Traffic → "Store sales" (the last Traffic page), for user id 1 only, because it names buyers.
// Which sales happened, which buyer bought which product from which seller, whether each seller shipped, and how long it took.
// Server: uhub-api/server/store/sales-stats.ts (GET /api/monitor/sales).
import React, { useEffect, useState } from 'react';

type Period = { days: number; orders: number; items: number; cents: number; member_cents: number; union_cents: number; buyers: number };
type Seller = { user_id: number; username: string | null; sales: number; cents: number; seller_cents: number; shipped: number; waiting: number; denied: number;
  average_ship_hours: number | null; median_ship_hours: number | null; slowest_ship_hours: number | null; oldest_waiting_hours: number | null };
type Product = { name: string; sku: string | null; seller: string; items: number; cents: number; buyers: number };
type Sale = { wc_order_id: number; sold_at: string | null; buyer: string; product: string; sku: string | null; quantity: number; cents: number; seller: string;
  kind: string; state: string | null; shipped_at: string | null; ship_hours: number | null; released_at: string | null; paid_out_at: string | null };
type Stats = { periods: Period[]; sellers: Seller[]; products: Product[]; recent: Sale[];
  shipping: { shipped: number; average_hours: number | null; median_hours: number | null; waiting: number } };

const money = (cents: number) => `$${(Number(cents || 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const took = (hours: number | null | undefined) => (hours === null || hours === undefined ? '–' : hours < 48 ? `${Math.round(hours)} h` : `${(hours / 24).toFixed(1)} days`);
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '–');
const STATE: Record<string, string> = {
  awaiting_shipment: 'not shipped yet', shipped_proof_submitted: 'shipped, waiting for your check', admin_approved: 'released, payout to send',
  payout_sent: 'paid out', payout_failed: 'payout failed', refunded: 'refunded', denied: 'denied, buyer refunded', paid: 'paid',
};
const PERIOD: Record<number, string> = { 1: 'Past day', 7: 'Past week', 30: 'Past 30 days', 90: 'Past 90 days', 365: 'Past year' };

const Box = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="mt-3 rounded border p-3" style={{ borderColor: '#374151' }} aria-label={title}>
    <h4 className="mb-2 text-sm font-semibold">{title}</h4>{children}
  </section>
);

export default function SalesTrafficPage() {
  const [data, setData] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('');
  useEffect(() => {
    fetch('/api/monitor/sales', { credentials: 'include', cache: 'no-store' })
      .then(async response => {
        const body = await response.json().catch(() => ({}));
        if (response.status === 401 || response.status === 403) throw new Error('Only user id 1 can see the store sales. Try logging out and in again.');
        if (!response.ok) throw new Error(body.error || `Could not load (${response.status}).`);
        setData(body as Stats);
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  if (error) return <p role="alert" className="rounded border border-red-700 p-3 text-sm text-red-300">{error}</p>;
  if (!data) return <div className="h-40 animate-pulse rounded border border-gray-800 bg-gray-900" aria-busy="true" />;
  const needle = filter.trim().toLowerCase();
  const recent = needle ? data.recent.filter(s => [s.buyer, s.seller, s.product, s.sku, String(s.wc_order_id)].some(v => String(v || '').toLowerCase().includes(needle))) : data.recent;
  return <>
    <Box title="Sales">
      <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-xs tabular-nums"><thead><tr className="text-left text-gray-400">
        <th className="py-1">Period</th><th>Orders</th><th>Items</th><th>Buyers</th><th>Total</th><th>Members' items</th><th>Union stores + PixelTickets</th></tr></thead>
        <tbody>{data.periods.map(p => <tr key={p.days} className="border-t border-gray-800"><td className="py-1">{PERIOD[p.days] || `${p.days} days`}</td>
          <td>{p.orders}</td><td>{p.items}</td><td>{p.buyers}</td><td>{money(p.cents)}</td><td>{money(p.member_cents)}</td><td>{money(p.union_cents)}</td></tr>)}</tbody></table></div>
    </Box>
    <Box title="Shipping">
      <p className="text-xs text-gray-300">{data.shipping.shipped} member sales shipped. Time from the sale to "I shipped it": usually {took(data.shipping.median_hours)} (average {took(data.shipping.average_hours)}).
        {' '}<span className={data.shipping.waiting ? 'text-amber-300' : ''}>{data.shipping.waiting} not shipped yet.</span></p>
    </Box>
    <Box title="Sellers">
      {data.sellers.length ? <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-xs tabular-nums"><thead><tr className="text-left text-gray-400">
        <th className="py-1">Seller</th><th>Sales</th><th>Sold for</th><th>Their 97%</th><th>Shipped</th><th>Not shipped</th><th>Usual time to ship</th><th>Slowest</th><th>Longest wait now</th><th>Denied</th></tr></thead>
        <tbody>{data.sellers.map(s => <tr key={s.user_id} className="border-t border-gray-800"><td className="py-1">{s.username || `user ${s.user_id}`}</td><td>{s.sales}</td>
          <td>{money(s.cents)}</td><td>{money(s.seller_cents)}</td><td>{s.shipped}</td><td className={s.waiting ? 'text-amber-300' : ''}>{s.waiting}</td>
          <td>{took(s.median_ship_hours)}</td><td>{took(s.slowest_ship_hours)}</td><td className={(s.oldest_waiting_hours || 0) > 72 ? 'text-red-300' : ''}>{took(s.oldest_waiting_hours)}</td><td>{s.denied}</td></tr>)}</tbody></table></div>
        : <p className="text-xs text-gray-500">No member sales yet.</p>}
    </Box>
    <Box title="Products">
      {data.products.length ? <ul className="space-y-1 text-xs">{data.products.map(p => <li key={`${p.sku}-${p.name}`} className="flex flex-wrap gap-2 border-b border-gray-900 pb-1">
        <span className="font-semibold">{p.name}</span><span className="text-gray-400">{p.sku || 'no SKU'} · from {p.seller}</span>
        <span className="tabular-nums">{p.items} sold to {p.buyers} buyer{p.buyers === 1 ? '' : 's'} · {money(p.cents)}</span></li>)}</ul>
        : <p className="text-xs text-gray-500">Nothing sold yet.</p>}
    </Box>
    <Box title="Every sale, newest first (who bought what from whom)">
      <input className="mb-2 w-full rounded bg-gray-900 p-1 text-xs text-white" placeholder="Find a buyer, seller, product, SKU or order number" value={filter} onChange={e => setFilter(e.target.value)} aria-label="Find a sale" />
      {recent.length ? <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-xs"><thead><tr className="text-left text-gray-400">
        <th className="py-1">Sold</th><th>Order</th><th>Buyer</th><th>Product</th><th>Seller</th><th>Amount</th><th>Where it stands</th><th>Shipped after</th></tr></thead>
        <tbody>{recent.map(s => <tr key={`${s.wc_order_id}-${s.product}-${s.sold_at}`} className="border-t border-gray-800 align-top">
          <td className="py-1 tabular-nums">{day(s.sold_at)}</td><td className="tabular-nums">#{s.wc_order_id}</td><td>{s.buyer}</td><td>{s.quantity} × {s.product}</td><td>{s.seller}</td>
          <td className="tabular-nums">{money(s.cents)}</td><td className={s.state === 'awaiting_shipment' ? 'text-amber-300' : ''}>{STATE[s.state || ''] || s.state || '–'}</td>
          <td className="tabular-nums">{s.kind === 'seller' ? took(s.ship_hours) : '–'}</td></tr>)}</tbody></table></div>
        : <p className="text-xs text-gray-500">No sales match.</p>}
    </Box>
    <ul className="mt-3 list-disc pl-4 text-[11px] text-gray-500">
      <li>From the store's own records, kept 27 years. "Shipped after" runs from the sale to the seller's "I shipped it" with a photo.</li>
      <li>Only you (user id 1) can open this page, because it shows who bought what.</li>
    </ul>
  </>;
}
