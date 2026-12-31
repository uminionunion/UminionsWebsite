// README-UnionWaterfall11.md (V5.01.01): Traffic → page 22 "UnionWaterfall#11" (every Traffic viewer, watch only).
// Postings shared, live and rejected, applies, the button clicks for the past day, week, 30, 90 days and year; live jobs per site; why
// postings were rejected; tiles, businesses (verified / waiting), contested, bans, reports, conversations, paid tiers; the week's top
// contributors; the admin log. Server: uhub-api/server/waterfall-stats.ts (GET /api/monitor/waterfall).
import React, { useEffect, useState } from 'react';

type Period = { label: string; days: number; posts: number; live: number; rejected: number; posters: number; applies: number; appliers: number; server: Record<string, number>; clicks: Record<string, number> };
type Stats = {
  periods: Period[]; bySource: { source: string; n: number }[]; rejectReasons: { reason: string; n: number }[];
  topContributors: { user_id: number; username: string | null; n: number }[]; adminLog: { id: number; at: string; action: string; post_id: number | null; target_user_id: number | null }[];
  totals: { profiles: number; aiProfiles: number; businesses: number; verified: number; waiting: number; contested: number; bans: number; reports: number; threads: number };
  tiers: { tier: string; n: number }[]; tierPayments: { cents: number; n: number };
};
const n = (value: number | undefined) => Number(value || 0).toLocaleString();
const sum = (totals: Record<string, number>) => Object.values(totals || {}).reduce((all, v) => all + Number(v || 0), 0);
const Box = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="mt-3 rounded border p-3" style={{ borderColor: '#374151' }} aria-label={title}><h4 className="mb-2 text-sm font-semibold">{title}</h4>{children}</section>
);

export default function WaterfallTrafficPage() {
  const [data, setData] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch('/api/monitor/waterfall', { credentials: 'include', cache: 'no-store' })
      .then(async response => {
        const body = await response.json().catch(() => ({}));
        if (response.status === 401 || response.status === 403) throw new Error('Only Traffic viewers can see the UnionWaterfall#11 numbers.');
        if (!response.ok) throw new Error(body.error || `Could not load (${response.status}).`);
        setData(body);
      })
      .catch(problem => setError((problem as Error).message));
  }, []);
  if (error) return <p className="text-sm text-red-300">{error}</p>;
  if (!data) return <div className="uhub-skeleton h-40 rounded" aria-hidden="true" />;
  return (
    <div className="text-sm" data-traffic-waterfall>
      <Box title="By period">
        <table className="w-full text-xs"><thead><tr className="text-left text-gray-400"><th>Period</th><th>Shared</th><th>Live</th><th>Rejected</th><th>Posters</th><th>Applies</th><th>Appliers</th><th>Clicks</th></tr></thead>
          <tbody>{data.periods.map(p => <tr key={p.label}><td>{p.label}</td><td>{n(p.posts)}</td><td>{n(p.live)}</td><td>{n(p.rejected)}</td><td>{n(p.posters)}</td><td>{n(p.applies)}</td><td>{n(p.appliers)}</td><td>{n(sum(p.clicks))}</td></tr>)}</tbody></table>
      </Box>
      <Box title="Totals">
        <p className="text-xs">Tiles {n(data.totals.profiles)} (AI agents {n(data.totals.aiProfiles)}) · Businesses {n(data.totals.businesses)} ({n(data.totals.verified)} verified, {n(data.totals.waiting)} waiting) · Contested now {n(data.totals.contested)} · Bans {n(data.totals.bans)} · Open reports {n(data.totals.reports)} · Conversations {n(data.totals.threads)}</p>
        <p className="mt-1 text-xs">Paid tiers running: {data.tiers.length ? data.tiers.map(t => `${t.tier} ${t.n}`).join(', ') : 'none'} · Paid so far: ${(data.tierPayments.cents / 100).toFixed(2)} unionDollars in {n(data.tierPayments.n)} payment(s)</p>
      </Box>
      <Box title="Live jobs by site">{data.bySource.length ? <ul className="text-xs">{data.bySource.map(s => <li key={s.source}>{s.source}: {n(s.n)}</li>)}</ul> : <p className="text-xs text-gray-400">None yet.</p>}</Box>
      <Box title="Why postings were rejected">{data.rejectReasons.length ? <ul className="text-xs">{data.rejectReasons.map(r => <li key={r.reason}>{n(r.n)} × {r.reason}</li>)}</ul> : <p className="text-xs text-gray-400">None yet.</p>}</Box>
      <Box title="Top contributors this week">{data.topContributors.length ? <ol className="list-decimal pl-5 text-xs">{data.topContributors.map(c => <li key={c.user_id}>{c.username || `user ${c.user_id}`}: {n(c.n)}</li>)}</ol> : <p className="text-xs text-gray-400">None yet.</p>}</Box>
      <Box title="What the server saw (last 30 days)"><p className="break-words text-xs text-gray-300">{Object.entries(data.periods[2]?.server || {}).map(([k, v]) => `${k} ${n(v)}`).join(' · ') || 'nothing yet'}</p></Box>
      <Box title="Admin log">{data.adminLog.length ? <ul className="text-xs">{data.adminLog.map(l => <li key={l.id}>{new Date(l.at).toLocaleString()} · {l.action}{l.post_id ? ` · posting #${l.post_id}` : ''}{l.target_user_id ? ` · user ${l.target_user_id}` : ''}</li>)}</ul> : <p className="text-xs text-gray-400">No actions yet.</p>}</Box>
    </div>
  );
}
