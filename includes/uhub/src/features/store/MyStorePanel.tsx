// README 21.011 (V3.06, Salem L): in Settings, "My orders" (what I bought).
// ~~and "My sales" (what I sold)~~: out of date (21.026), sales are in Home → My Store → Sales Section (SalesSection.tsx).
import React, { useCallback, useEffect, useState } from 'react';

const money = (cents: number) => `$${(Number(cents || 0) / 100).toFixed(2)}`;
const day = (iso?: string | null) => (iso ? String(iso).slice(0, 10) : '');
export default function MyStorePanel() {
  const [orders, setOrders] = useState<any[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const o = await fetch('/api/store/my-orders', { credentials: 'include', cache: 'no-store' }).then(r => (r.ok ? r.json() : { orders: [] }));
      setOrders(o.orders || []);
      setError('');
    } catch {
      setError('Your orders could not be loaded just now.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <section className="uhub-my-store mt-4 rounded border border-gray-700 p-3 text-sm text-white" aria-label="My orders">
      <h3 className="mb-2 font-bold">My orders</h3>
      {error && <p className="text-red-400">{error}</p>}
      {orders.length === 0 ? <p className="text-xs text-gray-400">No orders yet.</p> : (
        <ul className="mb-3 space-y-1 text-xs">
          {orders.map(o => (
            <li key={o.wc_order_id} className="rounded border border-gray-800 p-2">
              <span className="font-semibold">Order #{o.wc_order_id}</span> · {day(o.created_at)} · {money(o.total_cents)} · {o.is_paid ? (o.delivered_at ? 'paid, taken in' : 'paid') : o.status}
              {o.refunded_cents > 0 && <span className="text-amber-400"> · {money(o.refunded_cents)} refunded</span>}
              <div className="text-gray-400">{(o.lines || []).map((l: any) => `${l.name} ×${l.quantity}`).join(', ')}</div>
            </li>
          ))}
        </ul>
      )}

      {/* 21.026 (Salem C): sales moved to uHub → Home → My Store → Sales Section (SalesSection.tsx). */}
      <p className="text-xs text-gray-400">Selling something? Your sales, where to ship them and your money are in Home → My Store → Sales Section.</p>
    </section>
  );
}
