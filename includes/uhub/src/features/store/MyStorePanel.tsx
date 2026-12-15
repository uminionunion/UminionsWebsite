// README 21.011 (V3.06, Salem L): in Settings, "My orders" (what I bought) and "My sales" (what I sold).
// A seller's money is held until they send proof of shipping (carrier, tracking number, and a photo of the label if they like)
// and user id 1 approves it; then 97% of the sale (item + its tax + its share of shipping) is sent to them.
import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';

const money = (cents: number) => `$${(Number(cents || 0) / 100).toFixed(2)}`;
const day = (iso?: string | null) => (iso ? String(iso).slice(0, 10) : '');
const STATES: Record<string, string> = {
  awaiting_shipment: 'Ship it, then add the tracking number',
  shipped_proof_submitted: 'Proof sent; waiting for approval',
  admin_approved: 'Approved; payment being sent',
  payout_sent: 'Paid',
  payout_failed: 'Payment failed; the admin will try again',
  refunded: 'Refunded to the buyer',
};

export default function MyStorePanel() {
  const [orders, setOrders] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [openSale, setOpenSale] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const [o, s] = await Promise.all([
        fetch('/api/store/my-orders', { credentials: 'include', cache: 'no-store' }).then(r => (r.ok ? r.json() : { orders: [] })),
        fetch('/api/store/my-sales', { credentials: 'include', cache: 'no-store' }).then(r => (r.ok ? r.json() : { sales: [] })),
      ]);
      setOrders(o.orders || []);
      setSales(s.sales || []);
      setError('');
    } catch {
      setError('Your orders could not be loaded just now.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <section className="uhub-my-store mt-4 rounded border border-gray-700 p-3 text-sm text-white" aria-label="My orders and sales">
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

      <h3 className="mb-2 font-bold">My sales</h3>
      {sales.length === 0 ? <p className="text-xs text-gray-400">No sales yet.</p> : (
        <ul className="space-y-1 text-xs">
          {sales.map(s => (
            <li key={s.id} className="rounded border border-gray-800 p-2">
              <span className="font-semibold">{s.name} ×{s.quantity}</span> · order #{s.wc_order_id} · you get {money(s.seller_cents)}
              <div className={s.state === 'payout_failed' ? 'text-red-400' : 'text-gray-400'}>{STATES[s.state] || s.state}{s.tracking ? ` · ${s.carrier} ${s.tracking}` : ''}</div>
              {['awaiting_shipment', 'shipped_proof_submitted'].includes(s.state) && (
                openSale === s.id
                  ? <ShippedForm saleId={s.id} onDone={() => { setOpenSale(null); void load(); }} />
                  : <Button size="sm" variant="outline" className="mt-1" onClick={() => setOpenSale(s.id)}>{s.tracking ? 'Change shipping proof' : 'I shipped it'}</Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ShippedForm({ saleId, onDone }: { saleId: number; onDone: () => void }) {
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData();
    form.append('carrier', carrier);
    form.append('tracking', tracking);
    if (photo) form.append('photo', photo);
    const response = await fetch(`/api/store/my-sales/${saleId}/shipped`, { method: 'POST', credentials: 'include', body: form });
    const body = await response.json().catch(() => ({}));
    setBusy(false);
    if (!response.ok) { setError(body.error || 'It could not be sent.'); return; }
    onDone();
  };
  return (
    <form onSubmit={send} className="mt-1 flex flex-wrap items-center gap-1">
      <input className="w-28 rounded bg-gray-900 p-1" placeholder="Carrier (USPS…)" value={carrier} onChange={e => setCarrier(e.target.value)} required maxLength={60} />
      <input className="w-40 rounded bg-gray-900 p-1" placeholder="Tracking number" value={tracking} onChange={e => setTracking(e.target.value)} required maxLength={120} />
      <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" aria-label="Photo of the label (optional)" onChange={e => setPhoto(e.target.files?.[0] || null)} />
      <Button size="sm" type="submit" disabled={busy}>Send proof</Button>
      {error && <span className="text-red-400">{error}</span>}
    </form>
  );
}
