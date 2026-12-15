// README 21.011 (V3.06, Salem L + HH): the Admin Hub's Store page.
//   SKU report: uHub products with no WooCommerce match, WooCommerce products no uHub product uses, duplicate SKUs.
//   Seller payouts: sales waiting for shipping proof, proof to check, approved (money to send), sent, failed.
//     Only user id 1 approves and records payouts (the money itself is sent outside the site, then recorded here).
//   Problems: store steps that failed (they are tried again every hour; payments are never retried).
//   Million-Pixel switch and Chatroom 3 password (user id 1).
import React, { useCallback, useEffect, useState } from 'react';
import { X, RefreshCw } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/useAuth';

const api = async (path: string, init: RequestInit = {}) => {
  const response = await fetch(path, {
    credentials: 'include', cache: 'no-store', ...init,
    headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers || {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body?.error || body?.message || `Error ${response.status}`);
  return body;
};
const money = (cents: number) => `$${(Number(cents || 0) / 100).toFixed(2)}`;

type Tab = 'skus' | 'payouts' | 'problems' | 'switches';

export default function StoreAdminPanel({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const isOne = user?.id === 1;
  const [tab, setTab] = useState<Tab>('payouts');
  const [data, setData] = useState<any>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true); setNote('');
    try {
      if (tab === 'skus') setData(await api('/api/store/admin/sku-report'));
      if (tab === 'payouts') setData(await api('/api/store/admin/escrow'));
      if (tab === 'problems') setData(await api('/api/store/admin/actions?problems=1'));
      if (tab === 'switches') setData({ pixel: isOne ? await api('/api/million-pixel/admin/open') : null });
    } catch (error) { setNote((error as Error).message); setData(null); }
    finally { setBusy(false); }
  }, [tab, isOne]);
  useEffect(() => { void load(); }, [load]);

  const act = async (label: string, run: () => Promise<any>) => {
    setBusy(true); setNote('');
    try { await run(); setNote(`${label}: done.`); await load(); }
    catch (error) { setNote(`${label}: ${(error as Error).message}`); setBusy(false); }
  };

  const syncNow = () => act('Sync with WooCommerce', async () => {
    const answer = await api('/api/store/admin/sync-now', { method: 'POST' });
    setNote(`Synced ${answer.catalog?.products ?? 0} WooCommerce products; ${answer.catalog?.linked ?? 0} uHub products linked.`);
  });

  return (
    <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/75 p-2">
      <div role="dialog" aria-modal="true" aria-label="Store" className="flex max-h-[92vh] w-[96vw] max-w-3xl flex-col rounded-md border bg-black p-3 text-white">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-bold">Store</h3>
          <div className="flex gap-1">
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={syncNow}><RefreshCw className="mr-1 h-3 w-3" />Sync now</Button>
            <Button type="button" size="icon" variant="outline" aria-label="Close Store" onClick={onClose}><X className="h-4 w-4" /></Button>
          </div>
        </div>
        <div className="mb-2 flex flex-wrap gap-1" role="tablist">
          {([['payouts', 'Seller payouts'], ['skus', 'SKU report'], ['problems', 'Problems'], ['switches', 'Switches']] as const).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
              className={`rounded px-3 py-1 text-xs font-semibold ${tab === key ? 'bg-orange-600 text-black' : 'border border-gray-700'}`}>{label}</button>
          ))}
        </div>
        {note && <p role="status" className="mb-2 rounded border border-gray-700 p-2 text-xs">{note}</p>}
        <div className="min-h-0 flex-1 overflow-y-auto text-xs">
          {busy && !data && <p className="text-gray-400">Loading…</p>}
          {tab === 'skus' && data && <SkuReport report={data} />}
          {tab === 'payouts' && data && <Payouts rows={data.escrow || []} isOne={isOne} act={act} />}
          {tab === 'problems' && data && (
            (data.actions || []).length === 0 ? <p className="text-gray-400">No failed store steps.</p> : (
              <table className="w-full"><tbody>
                {data.actions.map((a: any) => (
                  <tr key={a.id} className="border-b border-gray-800 align-top">
                    <td className="py-1 pr-2 text-gray-400">{String(a.updated_at || a.created_at).slice(0, 16).replace('T', ' ')}</td>
                    <td className="pr-2">{a.kind} {a.ref}</td><td className="text-red-400">{a.error}</td>
                  </tr>))}
              </tbody></table>))}
          {tab === 'switches' && <Switches isOne={isOne} pixel={data?.pixel} act={act} />}
        </div>
      </div>
    </div>
  );
}

function SkuReport({ report }: { report: any }) {
  const section = (title: string, rows: any[], render: (row: any) => React.ReactNode) => (
    <div className="mb-3">
      <h4 className="mb-1 font-semibold">{title} ({rows.length})</h4>
      {rows.length === 0 ? <p className="text-gray-500">None.</p> : <ul className="list-disc pl-4">{rows.map((row, i) => <li key={i}>{render(row)}</li>)}</ul>}
    </div>
  );
  return (
    <div>
      <p className="mb-2 text-gray-400">
        Last WooCommerce sync: {report.lastSync ? `${String(report.lastSync.at).slice(0, 16).replace('T', ' ')} (${report.lastSync.state}${report.lastSync.error ? `: ${report.lastSync.error}` : ''})` : 'never'}.
        {' '}{report.wooProducts} WooCommerce products, {report.uhubProducts} uHub products, {report.linked} linked.
      </p>
      {section('uHub products with no WooCommerce match', report.unmatchedUhub || [], r => (
        <>#{r.id} {r.name} — SKU {r.sku || '(none)'} {r.error ? <span className="text-red-400">({r.error})</span> : null}
          {r.guesses?.length ? <span className="text-gray-400"> · maybe: {r.guesses.map((g: any) => `${g.name} [${g.sku || 'no SKU'}]`).join(', ')}</span> : null}</>
      ))}
      {section('WooCommerce products no uHub product uses', report.unmatchedWoo || [], r => <>{r.name} — SKU {r.sku || '(none)'} ({r.status})</>)}
      {section('SKUs used twice', report.duplicates || [], r => <>{r.sku}: used by {r.count} uHub products</>)}
    </div>
  );
}

function Payouts({ rows, isOne, act }: { rows: any[]; isOne: boolean; act: (label: string, run: () => Promise<any>) => void }) {
  if (!rows.length) return <p className="text-gray-400">No member sales yet.</p>;
  return (
    <table className="w-full">
      <thead><tr className="text-left text-gray-400"><th>Sale</th><th>Seller</th><th>Item</th><th>Seller gets</th><th>State</th><th></th></tr></thead>
      <tbody>
        {rows.map(r => (
          <tr key={r.id} className="border-b border-gray-800 align-top">
            <td className="py-1 pr-1">#{r.id}<br /><span className="text-gray-500">order {r.wc_order_id}</span></td>
            <td className="pr-1">{r.seller || `user ${r.seller_user_id}`}</td>
            <td className="pr-1">{r.name} ×{r.quantity}<br /><span className="text-gray-500">sale {money(r.gross_cents)}, Union {money(r.union_cents)}</span></td>
            <td className="pr-1">{money(r.seller_cents)}</td>
            <td className="pr-1">{String(r.state).replace(/_/g, ' ')}
              {r.tracking && <><br /><span className="text-gray-400">{r.carrier} {r.tracking}</span></>}
              {r.has_proof && <><br /><a className="underline" href={`/api/store/proof/${r.id}`} target="_blank" rel="noopener">proof photo</a></>}
              {r.payout_reference && <><br /><span className="text-gray-400">ref {r.payout_reference}</span></>}
              {r.payout_error && <><br /><span className="text-red-400">{r.payout_error}</span></>}
            </td>
            <td className="space-y-1">
              {isOne && r.state === 'shipped_proof_submitted' && (
                <Button size="sm" onClick={() => act(`Approve sale #${r.id}`, () => api(`/api/store/admin/escrow/${r.id}/approve`, { method: 'POST' }))}>Approve</Button>)}
              {isOne && ['admin_approved', 'payout_failed'].includes(r.state) && (<>
                <Button size="sm" onClick={() => {
                  const reference = window.prompt(`You sent ${money(r.seller_cents)} to ${r.seller || 'the seller'}. Its reference (bank or Stripe transfer id):`);
                  if (reference) act(`Payout #${r.id}`, () => api(`/api/store/admin/escrow/${r.id}/payout`, { method: 'POST', body: JSON.stringify({ outcome: 'sent', reference }) }));
                }}>Payout sent</Button>
                <Button size="sm" variant="outline" onClick={() => {
                  const reason = window.prompt('Why did the payout fail? (the seller is told)');
                  if (reason !== null) act(`Payout #${r.id}`, () => api(`/api/store/admin/escrow/${r.id}/payout`, { method: 'POST', body: JSON.stringify({ outcome: 'failed', reason }) }));
                }}>Payout failed</Button>
              </>)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Switches({ isOne, pixel, act }: { isOne: boolean; pixel: any; act: (label: string, run: () => Promise<any>) => void }) {
  const [password, setPassword] = useState('');
  const [order, setOrder] = useState({ wc_order_id: '', wc_item_id: '', user_id: '' });
  if (!isOne) return <p className="text-gray-400">These switches are for user id 1.</p>;
  return (
    <div className="space-y-4">
      <div>
        <h4 className="font-semibold">Million-Pixel board</h4>
        <p className="mb-1 text-gray-400">Closed: only you can change pixels. Open it once PixelTickets are on sale in the store.</p>
        <Button size="sm" onClick={() => act('Million-Pixel', () => api('/api/million-pixel/admin/open', { method: 'PUT', body: JSON.stringify({ open: !pixel?.open }) }))}>
          {pixel?.open ? 'Close the board' : 'Open the board to everyone'}
        </Button> <span className="ml-2">Now: {pixel?.open ? 'open' : 'closed'}</span>
      </div>
      <div>
        <h4 className="font-semibold">Chatroom 3 password</h4>
        <input type="password" className="mr-1 rounded bg-gray-900 p-1" value={password} onChange={e => setPassword(e.target.value)} placeholder="8 to 200 characters" autoComplete="new-password" />
        <Button size="sm" disabled={password.length < 8} onClick={() => act('Chatroom 3 password', async () => {
          await api('/api/admin/chatroom3-password', { method: 'PUT', body: JSON.stringify({ password }) }); setPassword('');
        })}>Save</Button>
      </div>
      <div>
        <h4 className="font-semibold">Give PixelTickets for an order bought while logged out</h4>
        <div className="flex flex-wrap gap-1">
          {(['wc_order_id', 'wc_item_id', 'user_id'] as const).map(k => (
            <input key={k} className="w-28 rounded bg-gray-900 p-1" placeholder={k === 'wc_order_id' ? 'Order #' : k === 'wc_item_id' ? 'Order line #' : 'uHub user id'}
              value={order[k]} onChange={e => setOrder(o => ({ ...o, [k]: e.target.value.replace(/\D/g, '') }))} />
          ))}
          <Button size="sm" disabled={!order.wc_order_id || !order.wc_item_id || !order.user_id} onClick={() => act('PixelTickets', () => api('/api/store/admin/credit-pixeltickets', {
            method: 'POST', body: JSON.stringify({ wc_order_id: Number(order.wc_order_id), wc_item_id: Number(order.wc_item_id), user_id: Number(order.user_id) }),
          }))}>Give</Button>
        </div>
      </div>
    </div>
  );
}
