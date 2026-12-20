// README 22.047 (Salem, 2026-12-19): the seller's SellerAccount, at the top of Home → My Store → Sales Section.
//   Bought&NotYetShipped · Shipped, waiting for approval · Approved to cash out · On its way · Paid out, then Withdraw and the withdrawals list.
//   No approval step: the money is the seller's once The unionHouse approved the shipping photos.
//   Smallest withdrawal $100.00, once a week (both come from the server, so the screen follows any change: README 23.4).
//   Salem E: "no send by hand. Just area that says stripe connect and await for it." Withdrawals go to the seller's bank account or debit card
//   through Stripe Connect. Until Stripe Connect is set up the server says withdraw_ready: false and the Withdraw button is disabled.
//   Salem F: crypto (Tether) is READY but commented out (the CRYPTO notes below, README 23.4). Venmo / Cash App were taken out.
//   22.047 (Salem): the approved money shows as unionDollars (1 unionDollar = $1): "$100.00 unionDollars". Withdraw pays out from them; they can
//   also buy PixelTickets (Million-Pixel#23) and pay off what a refunded sale left the seller owing (the "You owe" box, never automatic).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '../../components/ui/button';
import { openQuickBuy } from '../../lib/woo-cart'; // 22.047: a PixelTickets payoff checks out its 1-ticket packs in the side panel

type Method = 'bank' | 'card';
type Withdrawal = { id: number; amount_cents: number; method: Method; to: string; state: string; reference: string | null; return_reason: string | null; fee_cents: number; created_at: string; decided_at: string | null };
type Account = {
  not_yet_shipped_cents: number; awaiting_approval_cents: number; held_in_union_wallet_cents: number; wallet_cents: number; on_the_way_cents: number;
  available_cents: number; paid_out_cents: number; min_withdraw_cents: number; withdrawals_per_week: number; next_withdraw_at: string | null;
  withdraw_ready: boolean; methods: Method[]; withdrawals: Withdrawal[];
  union_dollars: { balance: number; available: number };
  owing: { owed_cents: number; selling_paused: boolean; pending_payoff: { id: number; tickets: number } | null;
    with_uniondollars?: { pay_cents: number; penalty_cents: number }; with_pixeltickets?: { tickets: number; pay_cents: number; penalty_cents: number } }; // 22.048: ~~writeoff_cents~~ → penalty_cents (rounded up)
  union_dollar_log: { id: number; delta_cents: number; balance_after_cents: number; kind: string; purpose: string | null; created_at: string }[];
};
const LOG_WORDS: Record<string, string> = { approved: 'Approved sale', spent: 'Spent', withdrawn: 'Withdrawn', 'debt-payoff': 'Paid off what you owed', opening: 'Opening balance', credit: 'Added' };

const money = (cents: number) => `$${(Number(cents || 0) / 100).toFixed(2)}`;
const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const METHOD_LABELS: Record<Method, string> = { bank: 'Bank account', card: 'Debit card' };
const STATE_WORDS: Record<string, string> = {
  queued: 'On its way', sending: 'On its way (Stripe is sending it)', sent: 'Sent', returned: 'Not sent: back in your SellerAccount', cancelled: 'Cancelled',
};
/** "12.50" / "$12.50" / "12" → 1250 cents, or NaN. */
export const centsFrom = (text: string) => {
  const clean = text.replace(/[$,\s]/g, '');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(clean)) return NaN;
  const [whole, part = ''] = clean.split('.');
  return Number(whole) * 100 + Number((part + '00').slice(0, 2));
};
const newKey = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const inputClass = 'mt-0.5 rounded border border-gray-600 bg-black px-2 py-1 text-sm text-white disabled:opacity-50';

export default function SellerAccountPanel() {
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<Method>('bank');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [requestKey, setRequestKey] = useState(newKey); // one press = one withdrawal (a new key only after it went through)

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/store/seller-account', { credentials: 'include', cache: 'no-store' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Your SellerAccount could not be loaded just now.');
      setAccount(body);
      setError('');
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const [showLog, setShowLog] = useState(false);
  const payOff = async (how: 'uniondollars' | 'pixeltickets') => {
    if (!account) return;
    const o = account.owing;
    const text = how === 'uniondollars'
      // ~~The last … is rounded off. / Those tickets are the payment, so they don't go into your inventory.~~ (22.048, Salem: round up, tickets into the inventory)
      ? `Pay ${money(o.with_uniondollars?.pay_cents || 0)} unionDollars for the ${money(o.owed_cents)} you owe?${o.with_uniondollars?.penalty_cents ? ` It is rounded up to the whole dollar: ${money(o.with_uniondollars.penalty_cents)} roundingUpPenaltyFee.` : ''}`
      : `Buy ${o.with_pixeltickets?.tickets} PixelTicket pack${o.with_pixeltickets?.tickets === 1 ? '' : 's'} (${money(o.with_pixeltickets?.pay_cents || 0)}) to pay off the ${money(o.owed_cents)} you owe?${o.with_pixeltickets?.penalty_cents ? ` Rounded up to whole packs: ${money(o.with_pixeltickets.penalty_cents)} roundingUpPenaltyFee.` : ''} The tickets go into your inventory too.`;
    if (!window.confirm(text)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/store/seller-account/pay-debt', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ method: how, request_key: newKey() }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'It could not be paid off just now.');
      if (body.account) setAccount(body.account);
      if (how === 'pixeltickets' && body.wc_id) {
        openQuickBuy({ wcId: body.wc_id, name: `${body.quantity} PixelTicket pack${body.quantity === 1 ? '' : 's'} to pay off what you owe`, quantity: body.quantity, permalink: null });
        setNotice('Check out the PixelTickets in the panel. Once the payment goes through, what you owe is paid off and you can sell again.');
      } else setNotice('Paid off. You can sell again.');
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const cents = useMemo(() => centsFrom(amount), [amount]);
  const ready = !!account?.withdraw_ready; // make withdrawl button undisabled when this part is ready (Stripe Connect, README 23.4)
  const waitWeek = !!account?.next_withdraw_at && Date.parse(account.next_withdraw_at) > Date.now();
  const canSend = ready && !!account && Number.isFinite(cents) && cents >= account.min_withdraw_cents && cents <= account.available_cents && !waitWeek && !busy;

  const withdraw = async () => {
    if (!account || !canSend) return;
    setBusy(true); setNotice(''); setError('');
    try {
      const response = await fetch('/api/store/seller-account/withdraw', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount_cents: cents, method, request_key: requestKey }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'The withdrawal could not be started.');
      setAccount(body.account);
      setAmount('');
      setRequestKey(newKey());
      setNotice(`${money(cents)} is on its way through Stripe. Stripe's fee comes out of this amount.`);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const cancel = async (id: number) => {
    if (!window.confirm('Cancel this withdrawal? The money goes back into your SellerAccount.')) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/store/seller-account/withdrawals/${id}/cancel`, { method: 'POST', credentials: 'include' });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'It could not be cancelled.');
      setAccount(body.account);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="mb-4 rounded-lg border border-emerald-800 p-3" data-seller-account>
      <h4 className="mb-2 font-bold">SellerAccount</h4>
      {error && <p className="mb-2 text-red-400" role="alert">{error}</p>}
      {!account ? <p className="text-xs text-gray-400">Loading…</p> : <>
        <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-5" data-seller-account-numbers>
          <Box label="Bought&NotYetShipped" value={account.not_yet_shipped_cents} sub="held in UnionWallet until you ship and add photos" />
          <Box label="Shipped, waiting for approval" value={account.awaiting_approval_cents} sub="The unionHouse is checking your photos" />
          {/* ~~<Box label="Approved to cash out" … />~~ (22.047, Salem: the approved money is unionDollars, "$100 unionDollars") */}
          <Box label="Approved: unionDollars" value={account.union_dollars.balance} unit=" unionDollars" sub="1 unionDollar = $1: spend them or withdraw them" strong />
          <Box label="On its way" value={account.on_the_way_cents} sub="withdrawals being sent" />
          <Box label="Paid out" value={account.paid_out_cents} sub="sent to you so far" />
        </div>
        {account.owing.owed_cents > 0 && <div className="mb-3 rounded border border-amber-500 p-2 text-xs" data-seller-owes>
          <div className="mb-1 font-semibold text-amber-200">You owe {money(account.owing.owed_cents)}</div>
          <p className="mb-2 text-gray-300">A sale was refunded to the buyer, and Stripe keeps its card fee on refunds, so it comes from your side. Your items are paused (nobody can add them to a cart) until it is paid off.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={busy || account.union_dollars.available < (account.owing.with_uniondollars?.pay_cents || 0)} onClick={() => void payOff('uniondollars')} data-pay-debt-uniondollars>
              Pay {money(account.owing.with_uniondollars?.pay_cents || 0)} with unionDollars
            </Button>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void payOff('pixeltickets')} data-pay-debt-pixeltickets>
              Buy {account.owing.with_pixeltickets?.tickets} PixelTicket pack{account.owing.with_pixeltickets?.tickets === 1 ? '' : 's'} ({money(account.owing.with_pixeltickets?.pay_cents || 0)})
            </Button>
          </div>
          <p className="mt-1 text-[11px] text-gray-400">Rounded up to the whole dollar (or whole $2 PixelTicket packs); the extra is a roundingUpPenaltyFee. PixelTickets you buy to pay it off also go into your inventory.{account.owing.pending_payoff ? ' A PixelTickets payoff is waiting for its checkout.' : ''}</p>
        </div>}
        <div className="rounded border border-gray-700 p-2" data-withdraw-form>
          <div className="mb-1 text-xs font-semibold">Withdraw with Stripe Connect</div>
          {!ready && <p className="mb-2 text-xs text-amber-200" data-withdraw-stripe-waiting>
            Withdrawals to your bank account or debit card open once The unionHouse finishes connecting Stripe. Your approved money stays safe in
            your SellerAccount until then, and you'll get a umiMail when you can withdraw.
          </p>}
          {ready && waitWeek && <p className="mb-1 text-xs text-amber-300" data-withdraw-next>You can withdraw {account.withdrawals_per_week === 1 ? 'once' : `${account.withdrawals_per_week} times`} a week. Your next withdrawal can start {when(account.next_withdraw_at!)}.</p>}
          <div className="flex flex-wrap items-end gap-2">
            <span className="flex flex-col text-[11px] text-gray-400">Amount
              <input value={amount} onChange={e => setAmount(e.target.value)} inputMode="decimal" placeholder={`up to ${money(account.available_cents)}`} aria-label="Amount to withdraw"
                disabled={!ready} className={`${inputClass} w-32`} data-withdraw-amount />
            </span>
            <Button type="button" size="sm" variant="outline" onClick={() => setAmount((account.available_cents / 100).toFixed(2))} disabled={!ready || account.available_cents < account.min_withdraw_cents}>All of it</Button>
            <span className="flex flex-col text-[11px] text-gray-400">To
              <select value={method} onChange={e => setMethod(e.target.value as Method)} aria-label="Where to send it" disabled={!ready} className={inputClass} data-withdraw-method>
                {account.methods.map(m => <option key={m} value={m}>{METHOD_LABELS[m] || m}</option>)}
              </select>
            </span>
            {/* make withdrawl button undisabled when this part is ready (Stripe Connect: the server's WITHDRAW_READY.stripeConnect, README 23.4).
                CONNECT TO unionDollars: Withdraw pays out from the seller's unionDollars (1 = $1), never from anything else: server
                store/union-dollars.ts + store/withdrawals.ts, README 23.6 "unionDollars → Withdraw with Stripe Connect". */}
            <Button type="button" size="sm" onClick={() => void withdraw()} disabled={!canSend} title={ready ? 'Withdraw' : 'Opens once Stripe Connect is set up'} data-withdraw-send>{busy ? 'Sending…' : 'Withdraw'}</Button>
          </div>
          <p className="mt-1 text-[11px] text-gray-400">
            Stripe keeps your bank and card details; nothing about them is asked for or kept here. Never send card or bank numbers in a umiMail or chat.
            {` Smallest withdrawal ${money(account.min_withdraw_cents)}; ${account.withdrawals_per_week === 1 ? 'once' : `${account.withdrawals_per_week} times`} a week. Stripe's fee comes out of the amount you withdraw.`}
          </p>
          {notice && <p className="mt-1 text-xs text-emerald-300" role="status">{notice}</p>}
          {/* CRYPTO (22.047, Salem F): ready, switched off. The Tether boxes (coin, network, wallet address typed twice, a confirm before
              sending) were here; README 23.4 "Crypto: ready, not switched on" has them and every other line to put back. */}
        </div>
        {account.union_dollar_log.length > 0 && <div className="mt-2 text-xs" data-union-dollar-log>
          <button type="button" className="bg-transparent p-0 font-semibold text-emerald-300 hover:underline" onClick={() => setShowLog(v => !v)} aria-expanded={showLog}>
            {showLog ? 'Hide' : 'Show'} where your unionDollars came from and went
          </button>
          {showLog && <ul className="mt-1 space-y-1">
            {account.union_dollar_log.map(row => (
              <li key={row.id} className="flex flex-wrap gap-2 rounded border border-gray-800 p-1.5">
                <span className={row.delta_cents >= 0 ? 'font-semibold text-emerald-300' : 'font-semibold text-amber-200'}>{row.delta_cents >= 0 ? '+' : '−'}{money(Math.abs(row.delta_cents))}</span>
                <span>{LOG_WORDS[row.kind] || row.kind}</span>
                <span className="text-gray-400">{day(row.created_at)}</span>
                <span className="text-gray-400">balance {money(row.balance_after_cents)}</span>
                {row.purpose && <span className="w-full text-gray-500">{row.purpose}</span>}
              </li>
            ))}
          </ul>}
        </div>}
        {account.withdrawals.length > 0 && <ul className="mt-2 space-y-1 text-xs" data-withdrawals>
          {account.withdrawals.map(w => (
            <li key={w.id} className="flex flex-wrap items-center gap-2 rounded border border-gray-800 p-2" data-withdrawal={w.id}>
              <span className="font-semibold">{money(w.amount_cents)}</span>
              <span className="break-all">to your {w.to}</span>
              <span className="text-gray-400">{day(w.created_at)}</span>
              <span className={w.state === 'returned' ? 'text-amber-300' : w.state === 'sent' ? 'text-emerald-300' : 'text-gray-300'}>{STATE_WORDS[w.state] || w.state}</span>
              {w.fee_cents > 0 && <span className="text-gray-400">Stripe's fee {money(w.fee_cents)}</span>}
              {w.reference && <span className="break-all text-gray-400">ref {w.reference}</span>}
              {w.return_reason && <span className="w-full text-gray-400">Why: {w.return_reason}</span>}
              {w.state === 'queued' && <Button type="button" size="sm" variant="outline" className="ml-auto" disabled={busy} onClick={() => void cancel(w.id)}>Cancel</Button>}
            </li>
          ))}
        </ul>}
      </>}
    </div>
  );
}

const Box = ({ label, value, sub, strong, unit = '' }: { label: string; value: number; sub: string; strong?: boolean; unit?: string }) => (
  <div className={`rounded border p-2 ${strong ? 'border-emerald-600' : 'border-gray-700'}`}>
    <div className="text-[11px] text-gray-400">{label}</div>
    <div className={`text-lg font-bold tabular-nums ${strong ? 'text-emerald-300' : ''}`}>{money(value)}{unit && <span className="text-xs font-semibold">{unit}</span>}</div>
    <div className="text-[11px] text-gray-500">{sub}</div>
  </div>
);
