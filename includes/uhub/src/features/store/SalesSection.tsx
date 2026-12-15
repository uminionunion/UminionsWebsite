// README 21.026 (V3.06, Salem C, I): the seller's "Sales Section", opened from uHub → Home → My Store → Sales Section.
// For every item they sold: where to ship it (the address the buyer gave at checkout, read from WooCommerce when opened, never
// stored by the uHub), what they get (97%), and where it stands. "I shipped it" needs a photo of the shipped item; it goes to the
// Union Secretary (user id 1), who releases the 97% for that sale (3% goes to UnionWallet) or denies the sale and refunds the buyer.
import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';

const money = (cents: number) => `$${(Number(cents || 0) / 100).toFixed(2)}`;
const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
const STATES: Record<string, string> = {
  awaiting_shipment: 'Ship it to the address below, then press "I shipped it" and add a photo',
  shipped_proof_submitted: 'You marked it shipped. The Union Secretary is checking your photo',
  admin_approved: 'Released to you. The Union is sending your money',
  payout_sent: 'Paid to you',
  payout_failed: 'Sending your money failed. The Union Secretary will send it again',
  refunded: 'Refunded to the buyer',
  denied: 'Not approved, so the buyer was refunded',
};
type Summary = { waiting_cents: number; released_cents: number; paid_out_cents: number; earned_cents: number };

export default function SalesSection() {
  const [sales, setSales] = useState<any[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState('');
  const [openSale, setOpenSale] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/store/my-sales', { credentials: 'include', cache: 'no-store' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Your sales could not be loaded just now.');
      setSales(body.sales || []);
      setSummary(body.summary || null);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <section className="uhub-sales-section rounded-lg border p-4 text-sm text-white" aria-label="Sales Section">
      <h3 className="mb-2 font-bold">Sales Section</h3>
      {error && <p className="text-red-400">{error}</p>}
      {summary && (
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4" data-sales-summary>
          <Tile label="Made so far" value={money(summary.earned_cents)} sub="released to you" />
          <Tile label="Waiting" value={money(summary.waiting_cents)} sub="until shipped and checked" />
          <Tile label="Released, not sent yet" value={money(summary.released_cents)} sub="the Union sends it" />
          <Tile label="Sent to you" value={money(summary.paid_out_cents)} sub="paid out" />
        </div>
      )}
      <p className="mb-2 text-xs text-gray-400">You get 97% of each sale (the item, its tax and its share of shipping). UnionWallet holds the money until you ship and the Union Secretary checks your photo.</p>
      {sales.length === 0 ? <p className="text-xs text-gray-400">No sales yet. When someone buys one of your products, it shows up here with the address to ship it to.</p> : (
        <ul className="space-y-2 text-xs">
          {sales.map(s => (
            <li key={s.id} className="rounded border border-gray-800 p-2" data-sale={s.id}>
              <div><span className="font-semibold">{s.name} ×{s.quantity}</span> · sold {day(s.created_at)} · order #{s.wc_order_id} · you get <span className="font-semibold">{money(s.seller_cents)}</span></div>
              <div className={['payout_failed', 'denied'].includes(s.state) ? 'text-red-400' : 'text-gray-300'}>{STATES[s.state] || s.state}</div>
              {s.tracking && <div className="text-gray-400">Tracking: {s.carrier} {s.tracking}</div>}
              {s.has_proof && <a className="underline" href={`/api/store/proof/${s.id}`} target="_blank" rel="noopener">Your shipping photo</a>}
              {s.denied_reason && <div className="text-gray-400">Reason: {s.denied_reason}</div>}
              {['awaiting_shipment', 'shipped_proof_submitted'].includes(s.state) && <ShipTo saleId={s.id} />}
              {['awaiting_shipment', 'shipped_proof_submitted'].includes(s.state) && (
                openSale === s.id
                  ? <ShippedForm saleId={s.id} hasPhoto={!!s.has_proof} onDone={() => { setOpenSale(null); void load(); }} />
                  : <Button size="sm" variant="outline" className="mt-1" onClick={() => setOpenSale(s.id)}>{s.state === 'shipped_proof_submitted' ? 'Change my shipping photo' : 'I shipped it'}</Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const Tile = ({ label, value, sub }: { label: string; value: string; sub: string }) => (
  <div className="rounded border border-gray-700 p-2">
    <div className="text-[11px] text-gray-400">{label}</div>
    <div className="text-lg font-bold tabular-nums">{value}</div>
    <div className="text-[11px] text-gray-500">{sub}</div>
  </div>
);

function ShipTo({ saleId }: { saleId: number }) {
  const [address, setAddress] = useState<{ lines: string[]; phone: string } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch(`/api/store/my-sales/${saleId}/ship-to`, { credentials: 'include', cache: 'no-store' })
      .then(async r => { const b = await r.json().catch(() => ({})); if (!r.ok) throw new Error(b.error || 'The address could not be loaded.'); setAddress(b.ship_to); })
      .catch((e: Error) => setError(e.message));
  }, [saleId]);
  return (
    <div className="mt-1 rounded bg-gray-900 p-2" data-ship-to>
      <div className="text-[11px] text-gray-400">Ship to (from the buyer's checkout)</div>
      {error ? <div className="text-red-400">{error}</div> : !address ? <div className="text-gray-500">{address === null ? 'Loading…' : ''}</div> : (
        <address className="not-italic">{address.lines.map((line, i) => <div key={i}>{line}</div>)}{address.phone && <div>Phone: {address.phone}</div>}</address>
      )}
    </div>
  );
}

function ShippedForm({ saleId, hasPhoto, onDone }: { saleId: number; hasPhoto: boolean; onDone: () => void }) {
  const [carrier, setCarrier] = useState('');
  const [tracking, setTracking] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!photo && !hasPhoto) { setError('Please add a photo of the shipped item.'); return; }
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
    <form onSubmit={send} className="mt-1 flex flex-col gap-1">
      <label className="text-[11px] text-gray-300">Photo of the shipped item (required)
        <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" required={!hasPhoto} className="block" onChange={e => setPhoto(e.target.files?.[0] || null)} />
      </label>
      <div className="flex flex-wrap gap-1">
        <input className="w-28 rounded bg-gray-900 p-1" placeholder="Carrier (optional)" value={carrier} onChange={e => setCarrier(e.target.value)} maxLength={60} />
        <input className="w-44 rounded bg-gray-900 p-1" placeholder="Tracking number (optional)" value={tracking} onChange={e => setTracking(e.target.value)} maxLength={120} />
        <Button size="sm" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send: I shipped it'}</Button>
      </div>
      {error && <span className="text-red-400">{error}</span>}
    </form>
  );
}
