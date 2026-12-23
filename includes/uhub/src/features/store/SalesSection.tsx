// README 21.026 (V3.06, Salem C, I): the seller's "Sales Section", opened from uHub → Home → My Store → Sales Section.
// For every item they sold: where to ship it (the address the buyer gave at checkout, read from WooCommerce when opened, never
// stored by the uHub), what they get (97%), and where it stands. "I shipped it" needs 1 to 5 photos (JPG or PNG) of the shipped item;
// they go to The unionHouse (user id 1, holder of UnionWallet), who releases the 97% for that sale (3% stays in UnionWallet) or denies
// the sale and refunds the buyer. 21.029 (Salem B): ship and say so within 7 days ("Ship by"), up to 5 photos, "The unionHouse" wording.
import CameraButtons from '../../components/CameraButtons'; // 22.058
import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import SellerAccountPanel from './SellerAccountPanel'; // 22.047 (Salem): SellerAccount + Withdraw

const money = (cents: number) => `$${(Number(cents || 0) / 100).toFixed(2)}`;
const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
const MAX_PHOTOS = 5;
const STATES: Record<string, string> = {
  awaiting_shipment: 'Ship it to the address below, then press "I shipped it" and add photos',
  shipped_proof_submitted: 'You marked it shipped. The unionHouse is checking your photos',
  // ~~admin_approved: 'Approved: your 97% is in your seller account. The unionHouse is sending it to you',~~ (22.047: sellers withdraw it themselves)
  admin_approved: 'Approved: your 97% is in your SellerAccount. Withdraw it whenever you like (above)',
  payout_sent: 'Paid to you',
  payout_failed: 'Sending your money failed. It is still in your SellerAccount',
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
      {/* 22.047 (Salem): the SellerAccount (Bought&NotYetShipped, waiting for approval, Approved to cash out, …) and the Withdraw button */}
      <SellerAccountPanel />
      {/* ~~The four tiles below (Made so far / Waiting / Approved, not sent yet / Sent to you)~~ (22.047: the SellerAccount above shows them) */}
      {/* ~~{summary && (<div data-sales-summary> Made so far · Waiting · Approved, not sent yet · Sent to you </div>)}~~
          (22.047: the SellerAccount above shows the same money, plus Withdraw; `summary` is still read for anything that needs it) */}
      <p className="mb-2 text-xs text-gray-400">You get 97% of each sale (the item, its tax and its share of shipping). The unionHouse holds the money in UnionWallet until you ship and it checks your photos; then it moves into your SellerAccount, ready to withdraw. Please ship and press "I shipped it" within 7 days of the sale, or the money may be returned to the buyer.</p>
      {sales.length === 0 ? <p className="text-xs text-gray-400">No sales yet. When someone buys one of your products, it shows up here with the address to ship it to.</p> : (
        <ul className="space-y-2 text-xs">
          {sales.map(s => (
            <li key={s.id} className="rounded border border-gray-800 p-2" data-sale={s.id}>
              <div><span className="font-semibold">{s.name} ×{s.quantity}</span> · sold {day(s.created_at)} · order #{s.wc_order_id} · you get <span className="font-semibold">{money(s.seller_cents)}</span></div>
              <div className={['payout_failed', 'denied'].includes(s.state) ? 'text-red-400' : 'text-gray-300'}>{STATES[s.state] || s.state}</div>
              {s.tracking && <div className="text-gray-400">Tracking: {s.carrier} {s.tracking}</div>}
              {s.state === 'awaiting_shipment' && s.ship_by && (
                <div className={Date.parse(s.ship_by) < Date.now() ? 'font-semibold text-red-400' : 'text-amber-300'}>
                  {Date.parse(s.ship_by) < Date.now() ? `Late: it was due to be shipped by ${day(s.ship_by)}` : `Ship by ${day(s.ship_by)}`}
                </div>
              )}
              <Photos saleId={s.id} ids={s.photos || []} canRemove={false} />
              {s.denied_reason && <div className="text-gray-400">Reason: {s.denied_reason}</div>}
              {['awaiting_shipment', 'shipped_proof_submitted'].includes(s.state) && <ShipTo saleId={s.id} />}
              {['awaiting_shipment', 'shipped_proof_submitted'].includes(s.state) && (
                openSale === s.id
                  ? <ShippedForm sale={s} onChanged={() => void load()} onDone={() => { setOpenSale(null); void load(); }} />
                  : <Button size="sm" variant="outline" className="mt-1" onClick={() => setOpenSale(s.id)}>{s.state === 'shipped_proof_submitted' ? 'Change my shipping photos' : 'I shipped it'}</Button>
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

function Photos({ saleId, ids, canRemove, onRemove }: { saleId: number; ids: number[]; canRemove: boolean; onRemove?: (id: number) => void }) {
  if (!ids.length) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1" data-photos>
      {ids.map((id, i) => (
        <div key={id} className="relative">
          <a href={`/api/store/proof/${saleId}/${id}`} target="_blank" rel="noopener">
            <img src={`/api/store/proof/${saleId}/${id}`} alt={`Shipping photo ${i + 1}`} className="h-16 w-16 rounded border border-gray-700 object-cover" loading="lazy" />
          </a>
          {canRemove && onRemove && (
            <button type="button" className="absolute right-0 top-0 rounded bg-black/80 px-1 text-[10px] text-white" aria-label={`Remove photo ${i + 1}`} onClick={() => onRemove(id)}>✕</button>
          )}
        </div>
      ))}
    </div>
  );
}

function ShippedForm({ sale, onChanged, onDone }: { sale: any; onChanged: () => void; onDone: () => void }) {
  const [carrier, setCarrier] = useState(sale.carrier || '');
  const [tracking, setTracking] = useState(sale.tracking || '');
  const [photos, setPhotos] = useState<number[]>(sale.photos || []);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const room = MAX_PHOTOS - photos.length;

  // Photos go up one at a time (each is cleaned on the server), so big phone pictures never hit the website's size limit together.
  const addPhotos = async (files: FileList | File[] | null) => { // 22.058: File[] from the camera buttons
    const list = Array.from(files || []);
    if (!list.length) return;
    if (list.length > room) { setError(`You can add ${room} more photo${room === 1 ? '' : 's'} (up to ${MAX_PHOTOS}).`); return; }
    setError('');
    for (let i = 0; i < list.length; i += 1) {
      const file = list[i];
      if (!/\.(jpe?g|png)$/i.test(file.name)) { setError(`${file.name}: photos must be JPG or PNG.`); break; }
      setBusy(`Uploading photo ${i + 1} of ${list.length}…`);
      const form = new FormData();
      form.append('photo', file);
      const response = await fetch(`/api/store/my-sales/${sale.id}/photos`, { method: 'POST', credentials: 'include', body: form });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { setError(`${file.name}: ${body.error || (response.status === 413 ? 'too big' : 'it could not be added')}.`); break; }
      setPhotos(body.photos || []);
    }
    setBusy('');
    onChanged();
  };
  const removePhoto = async (id: number) => {
    setError('');
    const response = await fetch(`/api/store/my-sales/${sale.id}/photos/${id}`, { method: 'DELETE', credentials: 'include' });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) { setError(body.error || 'It could not be removed.'); return; }
    setPhotos(body.photos || []);
    onChanged();
  };
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!photos.length) { setError('Please add at least one photo of the shipped item.'); return; }
    setBusy('Sending…');
    setError('');
    const response = await fetch(`/api/store/my-sales/${sale.id}/shipped`, {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ carrier, tracking }),
    });
    const body = await response.json().catch(() => ({}));
    setBusy('');
    if (!response.ok) { setError(body.error || 'It could not be sent.'); return; }
    onDone();
  };
  return (
    <form onSubmit={send} className="mt-1 flex flex-col gap-1">
      <div className="text-[11px] text-gray-300">Photos of the shipped item: at least 1, up to {MAX_PHOTOS} (JPG or PNG). They go to The unionHouse.</div>
      <Photos saleId={sale.id} ids={photos} canRemove onRemove={id => void removePhoto(id)} />
      {room > 0 && (
        <label className="text-[11px] text-gray-300">Add photo{room === 1 ? '' : 's'}
          <input type="file" multiple accept="image/jpeg,image/png" className="block" disabled={!!busy} onChange={e => { void addPhotos(e.target.files); e.target.value = ''; }} />
        </label>
      )}
      {/* 22.058 (v3.7): in the app, photograph the shipped item straight from the camera. */}
      {room > 0 && (
        <CameraButtons photo disabled={!!busy} onFiles={files => void addPhotos(files)} />
      )}
      <div className="flex flex-wrap gap-1">
        <input className="w-28 rounded bg-gray-900 p-1" placeholder="Carrier (optional)" value={carrier} onChange={e => setCarrier(e.target.value)} maxLength={60} />
        <input className="w-44 rounded bg-gray-900 p-1" placeholder="Tracking number (optional)" value={tracking} onChange={e => setTracking(e.target.value)} maxLength={120} />
        <Button size="sm" type="submit" disabled={!!busy || !photos.length}>{busy || 'Send: I shipped it'}</Button>
      </div>
      {error && <span className="text-red-400">{error}</span>}
    </form>
  );
}
