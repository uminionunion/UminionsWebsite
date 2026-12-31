// README 21.011 (V3.06, Salem L + HH): the Admin Hub's Store page.
//   SKU report: uHub products with no WooCommerce match, WooCommerce products no uHub product uses, duplicate SKUs.
//   Seller payouts (README 21.026, Salem C/H/I): UnionWallet totals, then every member sale with its buyer and
//     shipping photo. User id 1 either releases exactly that sale's 97% to the seller account (after seeing the
//     amount; the 3% stays in UnionWallet), or denies the sale and the buyer is refunded in full through WooCommerce.
//     ~~Released money is then sent to the seller by hand and recorded with "Payout sent"~~ (22.047: the seller withdraws it through Stripe Connect; nothing is sent by hand).
//   Problems: store steps that failed (they are tried again every hour; payments are never retried).
//   Million-Pixel switch and Chatroom 3 password (user id 1).
//   v3.6.01 (README 22.021–22.023, user id 1): "Send the rest to WooCommerce" on the SKU report, and the WooCommerce items editor tab.
//   22.082 (V4.01.10 MiiiiniPatch, user id 1 only): unionTokens: the uminionUnionTokenWallet (every unionToken spent in umiRO ends up here)
//     and the log of every try: bought, spent, refused, failed, not enough, with why and where.
import React, { useCallback, useEffect, useState } from 'react';
import { X, RefreshCw } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/useAuth';
import { ALL_STORES } from '../profile/stores-data'; // 22.015: room names for the Chatroom 3 passwords
import { setFeaturesOpen, refreshFeaturesOpen } from '../../lib/features-open'; // 22.042: the switch lights the palm tree + bee at once
import WooItemsEditor, { SendRestBox } from './WooItemsEditor'; // 22.021–22.023 (v3.6.01): user id 1 only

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

type Tab = 'skus' | 'payouts' | 'withdrawals' | 'problems' | 'switches' | 'woo' | 'tokens'; // 22.047: + withdrawals; 22.082: + tokens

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
      if (tab === 'payouts') {
        const [escrow, wallet] = await Promise.all([api('/api/store/admin/escrow'), api('/api/store/admin/wallet').catch(() => null)]);
        setData({ ...escrow, wallet });
      }
      if (tab === 'withdrawals') setData(await api('/api/store/admin/withdrawals')); // 22.047
      if (tab === 'problems') setData(await api('/api/store/admin/actions?problems=1'));
      if (tab === 'switches') setData({ pixel: isOne ? await api('/api/million-pixel/admin/open') : null });
      if (tab === 'woo') setData({}); // the editor loads its own list
      if (tab === 'tokens') setData(isOne ? await api('/api/uniontokens/admin/wallet') : null); // 22.082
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
          {([['payouts', 'Seller payouts'], ['withdrawals', 'Withdrawals'], ['skus', 'SKU report'], ...(isOne ? [['woo', 'WooCommerce items'], ['tokens', 'unionTokens']] as const : []), ['problems', 'Problems'], ['switches', 'Switches']] as const).map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
              className={`rounded px-3 py-1 text-xs font-semibold ${tab === key ? 'uhub-orange-shine bg-orange-600 text-black' : 'border border-gray-700'}`}>{label}</button>
          ))}
        </div>
        {note && <p role="status" className="mb-2 rounded border border-gray-700 p-2 text-xs">{note}</p>}
        <div className="min-h-0 flex-1 overflow-y-auto text-xs">
          {busy && !data && <p className="text-gray-400">Loading…</p>}
          {tab === 'skus' && isOne && <SendRestBox onDone={() => { void load(); }} />}
          {tab === 'skus' && data && <SkuReport report={data} />}
          {tab === 'woo' && isOne && <WooItemsEditor />}
          {tab === 'payouts' && data && <Payouts rows={data.escrow || []} wallet={data.wallet} isOne={isOne} act={act} />}
          {tab === 'withdrawals' && data && <Withdrawals rows={data.withdrawals || []} isOne={isOne} act={act} />}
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
          {tab === 'tokens' && isOne && data && <UnionTokenWallet report={data} />}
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

const ESCROW_STATES: Record<string, string> = {
  awaiting_shipment: 'Paid, waiting for the seller to ship (7 days)',
  shipped_proof_submitted: 'Seller says shipped: check the photos',
  // ~~admin_approved: 'Released to seller (money still to send)',~~ (22.048: the money is the seller's unionDollars now)
  admin_approved: 'Released: in the seller\'s unionDollars (they spend or withdraw it)',
  payout_sent: 'Money sent to seller',
  payout_failed: 'Sending the money failed',
  denied: 'Denied, buyer refunded',
  refunded: 'Buyer refunded',
};

function WalletTotals({ wallet }: { wallet: any }) {
  if (!wallet) return null;
  return (
    <div className="mb-3 rounded border border-gray-700 p-2">
      <div className="font-semibold">UnionWallet</div>
      <div>Union's own money (3% shares and union store sales): {money(wallet.union_cents)}</div>
      <div>Held for sales not released yet: {money(wallet.held_cents)}</div>
      <div>Released to sellers as unionDollars, not spent or withdrawn yet: {money(wallet.owed_to_sellers_cents)}</div>{/* ~~still to send~~ (22.048) */}
      {(wallet.owed_by_seller || []).length > 0 && (
        <ul className="ml-4 list-disc text-gray-300">
          {wallet.owed_by_seller.map((s: any) => <li key={s.user_id}>{s.username || `user ${s.user_id}`}: {money(s.cents)}</li>)}
        </ul>
      )}
      {/* 21.030 (Salem B): money that left UnionWallet, and the check that every sale adds up to the cent */}
      <div>Sent to sellers so far: {money(wallet.paid_to_sellers_cents || 0)}</div>
      <div>Given back to buyers so far: {money(wallet.refunded_to_buyers_cents || 0)}</div>
      {wallet.money_check && (wallet.money_check.ok ? (
        <div className="text-green-400">Money check: all {wallet.money_check.sales_checked} sales add up, and no account is below zero.</div>
      ) : (
        <div className="text-red-400">
          Money check: {(wallet.money_check.sales_off || []).length} sale(s) don't add up
          {(wallet.money_check.sales_off || []).length > 0 && ` (${wallet.money_check.sales_off.map((o: any) => `#${o.escrow_id}`).join(', ')})`}
          {(wallet.money_check.negative_balances || []).length > 0 && `; below zero: ${wallet.money_check.negative_balances.map((n: any) => `${n.account}${n.user_id ? ` user ${n.user_id}` : ''} ${money(n.cents)}`).join(', ')}`}
          . Releases, refunds and payouts that UnionWallet can't cover are stopped; see the Problems tab.
        </div>
      ))}
    </div>
  );
}

function Payouts({ rows, wallet, isOne, act }: { rows: any[]; wallet: any; isOne: boolean; act: (label: string, run: () => Promise<any>) => void }) {
  const release = (r: any) => {
    const who = r.seller || `user ${r.seller_user_id}`;
    // ~~`… ${money(r.seller_cents)} (97%) goes to ${who}'s seller account. …`~~ (22.048, Salem: show the costs so it adds up to the sale)
    const tax = Number(r.tax_cents) || 0, fee = Number(r.card_fee_cents) || 0;
    const ok = window.confirm(`Release sale #${r.id} (${r.name} ×${r.quantity}, sale ${money(r.gross_cents)})?\n\n`
      + `Sales tax: ${money(tax)}\nCard fee: ${money(fee)}${r.card_fee_source === 'estimate' ? ' (estimate)' : ''}\n`
      + `${money(r.seller_cents)} unionDollars (97% of what is left) go to ${who}'s SellerAccount.\n${money(r.union_cents)} (3%) stays in UnionWallet.\n\nOnly this sale's money is released.`);
    if (ok) act(`Release sale #${r.id}`, () => api(`/api/store/admin/escrow/${r.id}/approve`, { method: 'POST', body: JSON.stringify({ seller_cents: r.seller_cents }) }));
  };
  const deny = (r: any, again = false) => {
    const reason = again ? (r.denied_reason || 'Refund again') : window.prompt(`Deny sale #${r.id} and refund the buyer ${money(r.gross_cents)} in full? Write the reason (the seller and buyer are told):`);
    if (reason === null || reason === undefined) return;
    if (!again && !reason.trim()) return;
    act(again ? `Refund again #${r.id}` : `Deny sale #${r.id}`, () => api(`/api/store/admin/escrow/${r.id}/deny`, { method: 'POST', body: JSON.stringify({ reason }) }));
  };
  return (
    <div>
      <WalletTotals wallet={wallet} />
      {!rows.length ? <p className="text-gray-400">No member sales yet.</p> : (
        <ul className="space-y-2">
          {rows.map(r => (
            <li key={r.id} className="rounded border border-gray-800 p-2">
              <div className="font-semibold">Sale #{r.id} · {r.name} ×{r.quantity} <span className="font-normal text-gray-500">order {r.wc_order_id}</span></div>
              <div>Seller: {r.seller || `user ${r.seller_user_id}`} · Buyer: {r.buyer || 'unknown'}</div>
              {/* ~~Sale → seller (97%), UnionWallet (3%)~~ (22.048: the tax and card fee are shown, so the parts add up to the sale) */}
              <div data-sale-split>Sale {money(r.gross_cents)} = tax {money(Number(r.tax_cents) || 0)} + card fee {money(Number(r.card_fee_cents) || 0)}{r.card_fee_source === 'estimate' ? ' (estimate)' : ''} + seller {money(r.seller_cents)} unionDollars (97%) + UnionWallet {money(r.union_cents)} (3%)</div>
              <div className={['payout_failed', 'denied'].includes(r.state) ? 'text-red-400' : 'text-gray-300'}>{ESCROW_STATES[r.state] || String(r.state).replace(/_/g, ' ')}</div>
              {r.tracking && <div className="text-gray-400">{r.carrier} {r.tracking}</div>}
              {(r.photos || []).length > 0 ? (
                <div className="mt-1 flex flex-wrap gap-1">
                  {r.photos.map((photoId: number, i: number) => (
                    <a key={photoId} href={`/api/store/proof/${r.id}/${photoId}`} target="_blank" rel="noopener">
                      <img src={`/api/store/proof/${r.id}/${photoId}`} alt={`Shipping photo ${i + 1} for sale ${r.id}`} className="max-h-40 rounded border border-gray-700" loading="lazy" />
                    </a>
                  ))}
                </div>
              ) : r.has_proof && (
                <a href={`/api/store/proof/${r.id}`} target="_blank" rel="noopener" className="mt-1 inline-block">
                  <img src={`/api/store/proof/${r.id}`} alt={`Shipping photo for sale ${r.id}`} className="max-h-40 rounded border border-gray-700" loading="lazy" />
                </a>
              )}
              {r.denied_reason && <div className="text-gray-400">Denied: {r.denied_reason}</div>}
              {r.refund_state === 'failed' && <div className="text-red-400">The refund did not go through{r.refund_error ? `: ${r.refund_error}` : ''}.</div>}
              {r.payout_reference && <div className="text-gray-400">ref {r.payout_reference}</div>}
              {r.payout_error && <div className="text-red-400">{r.payout_error}</div>}
              {isOne && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {r.state === 'shipped_proof_submitted' && <Button size="sm" onClick={() => release(r)}>Release {money(r.seller_cents)}</Button>}
                  {['awaiting_shipment', 'shipped_proof_submitted'].includes(r.state) && <Button size="sm" variant="outline" onClick={() => deny(r)}>Deny and refund buyer</Button>}
                  {r.state === 'denied' && r.refund_state === 'failed' && <Button size="sm" variant="outline" onClick={() => deny(r, true)}>Refund again</Button>}
                  {/* 22.047 (Salem): the seller withdraws their released 97% themselves (Home → My Store → SellerAccount); what
                      Stripe Connect sends shows in the Withdrawals tab (nothing by hand). ~~Payout sent / Payout failed buttons per sale~~ (kept below, switched off) */}
                  {['admin_approved', 'payout_failed'].includes(r.state) && <span className="text-gray-400">In {r.seller || 'the seller'}'s SellerAccount: they withdraw it themselves.</span>}
                  {false && ['admin_approved', 'payout_failed'].includes(r.state) && (<>
                    <Button size="sm" onClick={() => {
                      const reference = window.prompt(`You sent ${money(r.seller_cents)} to ${r.seller || 'the seller'}. Its reference (bank or Stripe transfer id):`);
                      if (reference) act(`Payout #${r.id}`, () => api(`/api/store/admin/escrow/${r.id}/payout`, { method: 'POST', body: JSON.stringify({ outcome: 'sent', reference }) }));
                    }}>Payout sent</Button>
                    <Button size="sm" variant="outline" onClick={() => {
                      const reason = window.prompt('Why did the payout fail? (the seller is told)');
                      if (reason !== null) act(`Payout #${r.id}`, () => api(`/api/store/admin/escrow/${r.id}/payout`, { method: 'POST', body: JSON.stringify({ outcome: 'failed', reason }) }));
                    }}>Payout failed</Button>
                  </>)}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// 22.047 (Salem): sellers' withdrawals ($100.00 or more, once a week). Not an approval list: the money is already theirs. Salem E: "no send
// by hand": Stripe Connect sends each one once it is set up (README 23.4); until then sellers can't start one, so this list stays empty.
// ~~Mark sent / Return to seller buttons~~ (switched off with their routes; Stripe Connect's webhook finishes or returns a withdrawal).
// Venmo and Cash App were taken out; crypto is ready but switched off (Salem F).
const WITHDRAW_STATES: Record<string, string> = { queued: 'Waiting for Stripe', sending: 'Being sent by Stripe', sent: 'Sent', returned: 'Returned to the seller', cancelled: 'Cancelled by the seller' };
function Withdrawals({ rows }: { rows: any[]; isOne?: boolean; act?: (label: string, run: () => Promise<any>) => void }) {
  return (
    <div data-admin-withdrawals>
      <p className="mb-2 text-gray-400">Sellers withdraw their own money (it became theirs when you released the sale). Stripe Connect sends each withdrawal once it is set up (README 23.4); nothing is sent by hand. Until then the Withdraw button is off for sellers.</p>
      {!rows.length ? <p className="text-gray-400">No withdrawals yet.</p> : (
        <ul className="space-y-2">
          {rows.map(r => (
            <li key={r.id} className="rounded border border-gray-800 p-2" data-admin-withdrawal={r.id}>
              <div className="font-semibold">#{r.id} · {money(r.amount_cents)} · {r.seller || `user ${r.seller_user_id}`}</div>
              <div className="break-all">To their {r.to} · asked {String(r.created_at || '').slice(0, 16).replace('T', ' ')}{r.fee_cents ? ` · Stripe's fee ${money(r.fee_cents)} (paid by the seller)` : ''}</div>
              <div className={r.state === 'returned' ? 'text-red-400' : 'text-gray-300'}>{WITHDRAW_STATES[r.state] || r.state}</div>
              {r.provider_error && <div className="text-red-400">No clear answer from Stripe: {r.provider_error}.</div>}
              {r.reference && <div className="break-all text-gray-400">ref {r.reference}</div>}
              {r.return_reason && <div className="text-gray-400">Why: {r.return_reason}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Switches({ isOne, pixel, act }: { isOne: boolean; pixel: any; act: (label: string, run: () => Promise<any>) => void }) {
  const [password, setPassword] = useState('');
  const [room, setRoom] = useState('all'); // 22.015: 'all' = the shared password, '1'–'30' = that page's own
  const [rooms, setRooms] = useState<number[] | null>(null);
  useEffect(() => {
    if (isOne) api('/api/admin/chatroom3-password').then(d => setRooms(d.roomsWithOwnPassword || [])).catch(() => setRooms(null));
  }, [isOne]);
  const [order, setOrder] = useState({ wc_order_id: '', wc_item_id: '', user_id: '' });
  if (!isOne) return <p className="text-gray-400">These switches are for user id 1.</p>;
  return (
    <div className="space-y-4">
      <div>
        <h4 className="font-semibold">Million-Pixel board + TheGardenBux</h4>
        {/* 22.042 (Salem): one switch opens both: the palm tree (button 4, Million-Pixel#23) and the bee (button 14, TheGardenBux). */}
        <p className="mb-1 text-gray-400">Closed: only you see the palm tree (Million-Pixel#23) and the bee (TheGardenBux). Open: every member gets both buttons at once.</p>
        <Button size="sm" onClick={() => act('Million-Pixel + TheGardenBux', async () => {
          const answer = await api('/api/million-pixel/admin/open', { method: 'PUT', body: JSON.stringify({ open: !pixel?.open }) });
          setFeaturesOpen(answer?.open === true);
          void refreshFeaturesOpen();
          return answer;
        })}>
          {pixel?.open ? 'Close both' : 'Open both to everyone'}
        </Button> <span className="ml-2">Now: {pixel?.open ? 'open' : 'closed'}</span>
      </div>
      <div data-chatroom3-passwords>
        {/* 22.015 (Salem, 2026-12-16): every Sister Union page #01–#30 has a private Chatroom 3. Pick one room for its own password,
            or "All rooms" for the shared password that every room without its own uses. Checked on the server (chatroom-lock.ts). */}
        <h4 className="font-semibold">Chatroom 3 passwords</h4>
        <p className="mb-1 text-gray-400">Each page's private Chatroom 3 can have its own password. Rooms without one use the shared password.
          {rooms ? <> Rooms with their own: {rooms.length ? rooms.map(n => `#${String(n).padStart(2, '0')}`).join(', ') : 'none yet'}.</> : null}</p>
        <label className="sr-only" htmlFor="chatroom3-room">Room</label>
        <select id="chatroom3-room" className="mr-1 rounded border border-gray-500 bg-gray-900 p-1 text-white placeholder:text-gray-300 uhub-admin-field" value={room} onChange={e => setRoom(e.target.value)}>
          {/* 22.036 (Salem B): white text on the dark box, the list too (it was dark on dark) */}
          <option value="all" className="bg-gray-900 text-white">All rooms (shared password)</option>
          {ALL_STORES.filter(store => store.number >= 1 && store.number <= 30).map(store => (
            <option key={store.number} value={String(store.number)} className="bg-gray-900 text-white">{store.displayName}{rooms?.includes(store.number) ? ' (own password)' : ''}</option>
          ))}
        </select>
        <label className="sr-only" htmlFor="chatroom3-password">New password</label>
        <input id="chatroom3-password" type="password" className="mr-1 rounded border border-gray-500 bg-gray-900 p-1 text-white placeholder:text-gray-300 uhub-admin-field" value={password} onChange={e => setPassword(e.target.value)} placeholder="8 to 200 characters" autoComplete="new-password" />
        <Button size="sm" disabled={password.length < 8} onClick={() => act(room === 'all' ? 'Shared Chatroom 3 password' : `Chatroom 3 password for #${room.padStart(2, '0')}`, async () => {
          const answer = await api('/api/admin/chatroom3-password', { method: 'PUT', body: JSON.stringify({ password, page: room }) }); setPassword('');
          setRooms(answer.roomsWithOwnPassword || []);
        })}>Save</Button>
        {room !== 'all' && rooms?.includes(Number(room)) && (
          <Button size="sm" variant="outline" className="ml-1" onClick={() => act(`#${room.padStart(2, '0')} back to the shared password`, async () => {
            const answer = await api('/api/admin/chatroom3-password', { method: 'PUT', body: JSON.stringify({ page: room, clear: true }) });
            setRooms(answer.roomsWithOwnPassword || []);
          })}>Use the shared password</Button>
        )}
      </div>
      <div>
        <h4 className="font-semibold">Give PixelTickets for an order bought while logged out</h4>
        <div className="flex flex-wrap gap-1">
          {(['wc_order_id', 'wc_item_id', 'user_id'] as const).map(k => (
            <input key={k} className="w-28 rounded border border-gray-500 bg-gray-900 p-1 text-white placeholder:text-gray-300 uhub-admin-field" placeholder={k === 'wc_order_id' ? 'Order #' : k === 'wc_item_id' ? 'Order line #' : 'uHub user id'}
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

// 22.082 (Salem 2026-12-30): "all people who buy anything with unionTokens; end up going to the uminionUnionTokenWallet that only user id 1 can
// see from the admin hub when logged in. There is also logs for how many people tried to purchase, purchased, if it went through and or if it
// failed and where or why." (GET /api/uniontokens/admin/wallet, uhub-api/server/union-tokens.ts)
const RESULT_WORDS: Record<string, string> = { paid: 'went through', refused: 'refused', failed: 'failed', short: 'not enough tokens', refunded: 'refunded' };
const SOURCE_WORDS: Record<string, string> = { woocommerce: 'Bought in the store', 'umiro-website': 'Spent in umiRO (website tokens)', 'umiro-game': 'Spent in umiRO (in-game tokens)', 'umiro-short': 'Tried in umiRO', 'umiro-website-failed': 'Spent in umiRO' };
function UnionTokenWallet({ report }: { report: any }) {
  const wallet = report.wallet || { tokens: 0, purchases: 0, bySource: [] };
  return (
    <div data-union-token-wallet className="space-y-3">
      <div className="rounded border border-amber-500/60 p-2">
        <p className="text-sm font-bold text-amber-300">{report.name}: {Number(wallet.tokens).toLocaleString()} unionTokens</p>
        <p className="text-gray-300">From {Number(wallet.purchases).toLocaleString()} umiRO purchase{wallet.purchases === 1 ? '' : 's'}.{(wallet.bySource || []).map((s: any) => ` ${SOURCE_WORDS[s.source] || s.source}: ${s.tokens}.`).join('')}</p>
        <p className="text-gray-400">Bought in UnionArena#{report.store}: {Number(report.bought?.tokens || 0).toLocaleString()} tokens by {report.bought?.people || 0} member{report.bought?.people === 1 ? '' : 's'}. Members hold {Number(report.heldByMembers || 0).toLocaleString()} now. {report.triedPeople || 0} member{report.triedPeople === 1 ? '' : 's'} tried a umiRO purchase.</p>
      </div>
      <table className="w-full"><thead><tr className="text-left text-gray-400"><th className="pr-2">What</th><th className="pr-2">Result</th><th className="pr-2">Times</th><th>People</th></tr></thead><tbody>
        {(report.counts || []).map((c: any) => (
          <tr key={`${c.source}-${c.result}`} className="border-b border-gray-800"><td className="pr-2">{SOURCE_WORDS[c.source] || c.source}</td><td className={`pr-2 ${c.result === 'paid' ? 'text-green-400' : c.result === 'failed' ? 'text-red-400' : 'text-amber-300'}`}>{RESULT_WORDS[c.result] || c.result}</td><td className="pr-2">{c.count}</td><td>{c.people}</td></tr>
        ))}
      </tbody></table>
      {(report.log || []).length === 0 ? <p className="text-gray-400">No unionToken purchases yet.</p> : (
        <table className="w-full"><tbody>
          {report.log.map((l: any) => (
            <tr key={l.id} className="border-b border-gray-800 align-top">
              <td className="py-1 pr-2 text-gray-400">{String(l.created_at).slice(0, 16).replace('T', ' ')}</td>
              <td className="pr-2">{l.username || (l.user_id ? `user ${l.user_id}` : 'guest')}</td>
              <td className="pr-2">{l.what}{l.world ? ` (${l.world})` : ''}</td>
              <td className="pr-2">{l.tokens}</td>
              <td className={`pr-2 ${l.result === 'paid' ? 'text-green-400' : l.result === 'failed' ? 'text-red-400' : 'text-amber-300'}`}>{RESULT_WORDS[l.result] || l.result}</td>
              <td className="text-gray-300">{l.reason || ''}</td>
            </tr>))}
        </tbody></table>)}
    </div>
  );
}
