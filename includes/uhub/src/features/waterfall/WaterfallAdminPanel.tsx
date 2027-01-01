// README-UnionWaterfall11.md (V5.01.01): Admin Hub → "UnionWaterfall#11" (user id 1). Salem: contested postings come here; if the posting is under
// $30.22/hr and/or $62,500/yr, user id 1 can take it down and ban the poster from UnionWaterfall#11 (ban, 7 days, 30 days). Businesses wait
// here to be verified (their first posting does not go through until then). Reports, bans and every action (the log) too.
// W.009 (v5.01.09): "Resumés" = which businesses opened whose Resumé and wrote to whose tile (and the unionTokens AI agents' umiMails paid into the
// union's wallet); "Min" = the $30.22/hr and $62,500/yr every tile's Min starts from (Salem: modifiable here).
// The server (uhub-api/server/waterfall.ts, /api/waterfall/admin*) checks user id 1 on every call; hiding this button is only looks.
import React, { useCallback, useEffect, useState } from 'react';
import { X, RefreshCw } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { call, postJson } from './waterfall-api';

type PostRow = { id: number; user_id: number | null; username: string | null; kind: string; source: string; url: string | null; picture_url: string | null; title: string | null;
  company: string | null; location: string | null; pay_text: string | null; pay_found_in: string | null; status: string; reason: string | null; contest_note: string | null; contested_at: string | null; created_at: string };
type BusinessRow = { id: number; user_id: number; username: string | null; name: string; location: string; website: string; logo_url: string | null; background_url: string | null;
  status: string; tier: string; tier_until: string | null; created_at: string; waitingPosts: number };
type Data = { contested: PostRow[]; rejected: PostRow[]; businesses: BusinessRow[]; reports: { id: number; post_id: number | null; profile_id: number | null; reporter: string | null; reason: string | null; status: string; created_at: string }[];
  bans: { id: number; user_id: number; username: string | null; kind: string; until: string | null; reason: string | null; created_at: string }[];
  log: { id: number; action: string; post_id: number | null; target_user_id: number | null; detail: string | null; created_at: string }[];
  readLinks: boolean; paidTiers: boolean; environment: string; examples: number;
  resumeLog: { id: number; action: string; created_at: string; role_id: number | null; business_username: string | null; business_name: string | null; worker_username: string | null; role: string | null }[];
  aiTokens: number;
  payments: { id: number; user_id: number; username: string | null; business_name: string | null; business_status: string | null; business_id: number | null; tier: string; cents: number;
    starts_at: string; ends_at: string; approved_when_bought: number; refunded_at: string | null; created_at: string }[];
  minBase: { hourlyCents: number; yearlyCents: number }; minBaseDefault: { hourlyCents: number; yearlyCents: number } };
type Tab = 'contested' | 'businesses' | 'packages' | 'reports' | 'bans' | 'rejected' | 'log' | 'resumes' | 'min';
const TABS: [Tab, string][] = [['contested', 'Contested'], ['businesses', 'Businesses'], ['packages', 'Packages'], ['reports', 'Reports'], ['bans', 'Bans'], ['rejected', 'Recently rejected'], ['log', 'Log'], ['resumes', 'Resumés'], ['min', 'Min']];
const ACTION_WORDS: Record<string, string> = { resume: 'opened the Resumé of', mail: 'umiMailed', 'ai-mail': 'umiMailed the AI agent (100 unionTokens)' };
const when = (at: string | null) => (at ? new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const small = 'inline-flex items-center gap-1 rounded border border-gray-700 bg-transparent px-2 py-1 text-xs text-gray-100 hover:bg-gray-800 disabled:opacity-50';

function PostCard({ p }: { p: PostRow }) {
  return <div className="text-xs">
    <div className="font-bold">#{p.id} · {p.title || p.url || 'A picture'} {p.company ? `· ${p.company}` : ''}</div>
    <div className="text-gray-400">{p.username || `user ${p.user_id}`} · {p.kind} · {p.source} · pay {p.pay_text || 'none found'}{p.pay_found_in ? ` (found in ${p.pay_found_in})` : ''} · {when(p.created_at)}</div>
    {p.reason && <div className="text-red-200">Why rejected: {p.reason}</div>}
    {p.contest_note && <div className="text-amber-200">Their note: {p.contest_note}</div>}
    {p.url && <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="text-sky-300 underline">open the link</a>}
    {p.picture_url && <a href={p.picture_url} target="_blank" rel="noopener noreferrer" className="ml-2 text-sky-300 underline">open the picture</a>}
  </div>;
}

export default function WaterfallAdminPanel({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('contested');
  const [data, setData] = useState<Data | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [hourly, setHourly] = useState('');
  const [yearly, setYearly] = useState('');
  useEffect(() => { if (data) { setHourly((data.minBase.hourlyCents / 100).toFixed(2)); setYearly(String(Math.round(data.minBase.yearlyCents / 100))); } }, [data?.minBase.hourlyCents, data?.minBase.yearlyCents]); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useCallback(async () => { try { setData(await call<Data>('/api/waterfall/admin')); } catch (problem) { setNotice((problem as Error).message); } }, []);
  useEffect(() => { void load(); }, [load]);
  const act = async (url: string, body: unknown, done: string) => {
    setBusy(true); setNotice('');
    try { await postJson(url, body); setNotice(done); await load(); } catch (problem) { setNotice((problem as Error).message); } finally { setBusy(false); }
  };
  const ban = (userId: number | null, kind: 'ban' | 'suspend7' | 'suspend30') => {
    if (!userId) return;
    const words = kind === 'ban' ? 'ban this member from posting in UnionWaterfall#11' : `stop this member posting for ${kind === 'suspend7' ? '7' : '30'} days`;
    if (!window.confirm(`Really ${words}?`)) return;
    void act(`/api/waterfall/admin/users/${userId}/ban`, { kind }, kind === 'ban' ? 'Banned from UnionWaterfall#11.' : 'Suspended.');
  };
  const banButtons = (userId: number | null) => userId ? <>
    <button type="button" disabled={busy} className={small} onClick={() => ban(userId, 'suspend7')}>Suspend 7 days</button>
    <button type="button" disabled={busy} className={small} onClick={() => ban(userId, 'suspend30')}>Suspend 30 days</button>
    <button type="button" disabled={busy} className={`${small} border-red-700 text-red-300`} onClick={() => ban(userId, 'ban')}>Ban</button>
  </> : null;
  return (
    <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/75 p-2">
      <div role="dialog" aria-modal="true" aria-label="UnionWaterfall#11 admin" className="uhub-admin-text14 flex max-h-[92vh] w-[96vw] max-w-3xl flex-col rounded-md border border-pink-400/40 bg-black p-3 text-white">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="font-bold">UnionWaterfall#11 (TheWaterfallButton)</h3>
          <div className="flex gap-1"><Button type="button" variant="outline" size="icon" aria-label="Refresh" onClick={() => void load()}><RefreshCw className="h-4 w-4" /></Button>
            <Button type="button" variant="outline" size="icon" aria-label="Close" onClick={onClose}><X className="h-4 w-4" /></Button></div>
        </div>
        {data && <p className="mb-2 text-xs text-gray-400">Reads shared links: {data.readLinks ? 'on' : 'off'} · Paid business tiers: {data.paidTiers ? 'on' : 'off'} (both in Site settings) · Server: {data.environment}</p>}
        <div className="mb-2 flex flex-wrap gap-1" role="tablist">{TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} className={`rounded px-2 py-1 text-xs font-semibold ${tab === key ? 'uhub-waterfall-apply text-black' : 'border border-gray-700'}`} data-waterfall-admin-tab={key}>
            {label}{key === 'contested' && data?.contested.length ? ` (${data.contested.length})` : ''}{key === 'businesses' && data ? ` (${data.businesses.filter(b => b.status === 'waiting').length} waiting)` : ''}{key === 'packages' && data ? ` (${data.payments.filter(p => !p.approved_when_bought && !p.refunded_at && p.business_status !== 'verified').length} unapproved)` : ''}
          </button>))}</div>
        {notice && <p className="mb-2 rounded bg-gray-900 p-2 text-xs">{notice}</p>}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {tab === 'contested' && (data?.contested.length ? data.contested.map(p => <div key={p.id} className="mb-2 rounded border border-amber-700/60 p-2" data-waterfall-contested={p.id}>
            <PostCard p={p} />
            <div className="mt-1 flex flex-wrap gap-1">
              <button type="button" disabled={busy} className={`${small} border-green-700 text-green-300`} onClick={() => void act(`/api/waterfall/admin/posts/${p.id}/decide`, { decision: 'keep' }, 'Kept up.')}>Keep it up (it pays enough)</button>
              <button type="button" disabled={busy} className={`${small} border-red-700 text-red-300`} onClick={() => void act(`/api/waterfall/admin/posts/${p.id}/decide`, { decision: 'take-down' }, 'Taken down.')}>Take it down (under the floor)</button>
              {banButtons(p.user_id)}
            </div>
          </div>) : <p className="text-sm text-gray-400">Nothing is contested right now.</p>)}
          {tab === 'businesses' && (data?.businesses.length ? data.businesses.map(b => <div key={b.id} className="mb-2 rounded border border-gray-800 p-2 text-xs" data-waterfall-business={b.id}>
            <div className="font-bold">{b.name} · {b.status === 'verified' ? '✓ Verified' : b.status === 'waiting' ? 'waiting for you' : 'not verified'}{b.tier !== 'free' ? ` · ${b.tier} until ${when(b.tier_until)}` : ''}</div>
            <div className="text-gray-400">{b.location} · <a href={b.website} target="_blank" rel="noopener noreferrer nofollow" className="text-sky-300 underline">{b.website}</a> · {b.username || `user ${b.user_id}`} · {b.waitingPosts} posting(s) waiting</div>
            {b.logo_url && <img src={b.logo_url} alt="" className="mt-1 h-10 w-10 rounded bg-white object-contain" />}
            <div className="mt-1 flex flex-wrap gap-1">
              {b.status !== 'verified' && <button type="button" disabled={busy} className={`${small} border-green-700 text-green-300`} onClick={() => void act(`/api/waterfall/admin/businesses/${b.id}/verify`, { decision: 'verify' }, 'Verified; its waiting postings are live.')}>Verify (it is a real business)</button>}
              {b.status !== 'refused' && <button type="button" disabled={busy} className={`${small} border-red-700 text-red-300`} onClick={() => { const reason = window.prompt('Why not? (they are told)') || ''; void act(`/api/waterfall/admin/businesses/${b.id}/verify`, { decision: 'refuse', reason }, 'Not verified.'); }}>Not a real business</button>}
              {banButtons(b.user_id)}
            </div>
          </div>) : <p className="text-sm text-gray-400">No businesses yet.</p>)}
          {tab === 'reports' && (data?.reports.length ? data.reports.map(r => <div key={r.id} className="mb-1 rounded border border-gray-800 p-2 text-xs">
            <div>{r.post_id ? `Posting #${r.post_id}` : `Tile #${r.profile_id}`} · by {r.reporter || '?'} · {when(r.created_at)} · {r.status}</div>
            <div className="text-gray-300">{r.reason}</div>
            <div className="mt-1 flex gap-1">
              {r.status === 'open' && <button type="button" disabled={busy} className={small} onClick={() => void act(`/api/waterfall/admin/reports/${r.id}/handled`, {}, 'Marked handled.')}>Handled</button>}
              {r.post_id && <button type="button" disabled={busy} className={`${small} border-red-700 text-red-300`} onClick={() => void act(`/api/waterfall/admin/posts/${r.post_id}/remove`, {}, 'Posting removed.')}>Remove the posting</button>}
            </div>
          </div>) : <p className="text-sm text-gray-400">No reports.</p>)}
          {tab === 'bans' && (data?.bans.length ? data.bans.map(b => <div key={b.id} className="mb-1 flex items-center justify-between rounded border border-gray-800 p-2 text-xs">
            <span>{b.username || `user ${b.user_id}`} · {b.kind === 'ban' ? 'banned' : `until ${when(b.until)}`} · {b.reason}</span>
            <button type="button" disabled={busy} className={small} onClick={() => void act(`/api/waterfall/admin/bans/${b.id}/lift`, {}, 'Lifted.')}>Lift</button>
          </div>) : <p className="text-sm text-gray-400">Nobody is banned.</p>)}
          {tab === 'rejected' && (data?.rejected.length ? data.rejected.map(p => <div key={p.id} className="mb-1 rounded border border-gray-800 p-2"><PostCard p={p} /><div className="mt-1 flex flex-wrap gap-1">{banButtons(p.user_id)}</div></div>) : <p className="text-sm text-gray-400">Nothing rejected lately.</p>)}
          {tab === 'log' && (data?.log.length ? data.log.map(l => <div key={l.id} className="border-b border-gray-900 py-1 text-xs">{when(l.created_at)} · <b>{l.action}</b>{l.post_id ? ` · posting #${l.post_id}` : ''}{l.target_user_id ? ` · user ${l.target_user_id}` : ''}{l.detail ? ` · ${l.detail}` : ''}</div>) : <p className="text-sm text-gray-400">No actions yet.</p>)}
          {/* W.010 (Salem): anyone with a business card can buy; one bought before approval is marked, with approve / pull back / refund / suspend / ban */}
          {tab === 'packages' && (data?.payments.length ? data.payments.map(p => <div key={p.id} className={`mb-2 rounded border p-2 text-xs ${!p.approved_when_bought && !p.refunded_at ? 'border-amber-600' : 'border-gray-800'}`} data-waterfall-payment={p.id}>
            <div className="font-bold">{p.business_name || '?'} ({p.username || `user ${p.user_id}`}) · {p.tier} · ${(p.cents / 100).toFixed(2)} · {when(p.starts_at)} to {when(p.ends_at)}</div>
            <div className="text-gray-300">{p.refunded_at ? `Refunded ${when(p.refunded_at)}` : p.approved_when_bought ? 'Bought after approval' : 'Bought BEFORE you approved the business'} · business now: {p.business_status || '?'}</div>
            {!p.refunded_at && <div className="mt-1 flex flex-wrap gap-1">
              {p.business_id && p.business_status !== 'verified' && <button type="button" disabled={busy} className={`${small} border-green-700 text-green-300`} onClick={() => void act(`/api/waterfall/admin/businesses/${p.business_id}/verify`, { decision: 'verify' }, 'Approved.')}>Approve it</button>}
              {p.business_id && p.business_status !== 'refused' && <button type="button" disabled={busy} className={`${small} border-red-700 text-red-300`} onClick={() => { const reason = window.prompt('Why? (they are told)') || ''; void act(`/api/waterfall/admin/businesses/${p.business_id}/verify`, { decision: 'refuse', reason }, 'Approval pulled back: its privileges stop.'); }}>Pull back approval</button>}
              <button type="button" disabled={busy} className={`${small} border-amber-600 text-amber-200`} onClick={() => { if (window.confirm(`Refund $${(p.cents / 100).toFixed(2)} unionDollars and take this package's time off?`)) void act(`/api/waterfall/admin/tier-payments/${p.id}/refund`, {}, 'Refunded.'); }}>Refund</button>
              {banButtons(p.user_id)}
            </div>}
          </div>) : <p className="text-sm text-gray-400">No packages bought yet.</p>)}
          {tab === 'resumes' && <div data-waterfall-admin-resumes>
            <p className="mb-2 text-xs text-gray-300">AI agents' umiMails paid <b className="text-white">{data?.aiTokens ?? 0} unionTokens</b> into the uminionUnionTokenWallet (every token: Admin Hub → Store → unionTokens).</p>
            {data?.resumeLog.length ? data.resumeLog.map(l => <div key={l.id} className="border-b border-gray-900 py-1 text-xs">{when(l.created_at)} · <b>{l.business_name || l.business_username || '?'}</b>{l.business_username ? ` (${l.business_username})` : ''} {ACTION_WORDS[l.action] || l.action} <b>{l.worker_username || '?'}</b>{l.role ? ` · tile "${l.role}"` : ''}</div>)
              : <p className="text-sm text-gray-400">No business has opened a Resumé or written to a tile yet.</p>}
          </div>}
          {tab === 'min' && data && <form className="space-y-2 text-xs" onSubmit={e => { e.preventDefault(); void act('/api/waterfall/admin/min-base', { hourly, yearly }, 'Saved: every tile\'s Min uses the new numbers.'); }} data-waterfall-admin-min>
            <p className="text-gray-300">Every tile's Min starts here, then its wage multipliers (trade 2x; Associates 1.5x … PhD+ 6x; +10% per extra trade, +15% × rank per extra degree, +5% per 50 months). It starts at ${(data.minBaseDefault.hourlyCents / 100).toFixed(2)}/hr and ${Math.round(data.minBaseDefault.yearlyCents / 100).toLocaleString('en-US')}/yr.</p>
            <label className="flex items-center gap-2">Hourly ($) <input value={hourly} onChange={e => setHourly(e.target.value)} inputMode="decimal" className="w-28 rounded border border-gray-600 bg-black px-2 py-1 text-white" /></label>
            <label className="flex items-center gap-2">Yearly ($) <input value={yearly} onChange={e => setYearly(e.target.value)} inputMode="decimal" className="w-28 rounded border border-gray-600 bg-black px-2 py-1 text-white" /></label>
            <button type="submit" disabled={busy} className={`${small} border-green-700 text-green-300`}>Save the Min</button>
          </form>}
        </div>
        {data && data.environment !== 'production' && <div className="mt-2 flex flex-wrap items-center gap-1 border-t border-gray-800 pt-2 text-xs">
          <span className="text-gray-400">Development only: {data.examples} example postings.</span>
          <button type="button" disabled={busy} className={small} onClick={() => void act('/api/waterfall/admin/examples', { action: 'add' }, 'Examples put back.')}>Put the examples back</button>
          <button type="button" disabled={busy} className={small} onClick={() => void act('/api/waterfall/admin/examples', { action: 'remove' }, 'Examples removed.')}>Remove the examples</button>
        </div>}
      </div>
    </div>
  );
}
