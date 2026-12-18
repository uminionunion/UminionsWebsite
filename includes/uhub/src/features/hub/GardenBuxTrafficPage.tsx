// README 22.041 (Salem 2026-12-17): Traffic → page 21 "TheGardenBux" (every Traffic viewer, watch only).
// Posts, votes, reports, removals and bans; the Black tickets TheGardenBux gave (kept apart from bought tickets in the
// PixelTicket ledger, source 'gardenbux'); top winners and posts; the admin log; and a ticket check that every reward has exactly one
// ledger row of 1 ticket and nobody is over 100. Server: uhub-api/server/gardenbux-stats.ts (GET /api/monitor/gardenbux).
import React, { useEffect, useState } from 'react';

type Totals = Record<string, { n: number; total: number }>;
type Period = { label: string; days: number; posts: number; posters: number; tickets: number; winners: number; server: Totals; clicks: Totals };
type Stats = {
  open: boolean; givingTickets: boolean; periods: Period[];
  totals: { posts: number; files: number; votes: number; ups: number; downs: number; removed: number; bans: number; reportsOpen: number; reports: number; autoReports: number };
  tickets: { fromGardenBux: number; inLedger: number; winners: number; membersAt100: number; bought: number };
  winners: Array<{ user_id: number; username: string | null; tickets: number; posts: number }>;
  topPosts: Array<{ id: number; user_id: number; username: string | null; score: number; upvotes: number; downvotes: number; boost: number; files: number; tickets: number }>;
  recentTickets: Array<{ id: number; at: string; post_id: number; mark: number; user_id: number; username: string | null; ref: string }>;
  adminLog: Array<{ id: number; at: string; action: string; post_id: number | null; target_user_id: number | null; target: string | null; undone_at: string | null; undo_of: number | null }>;
  check: { problems: string[]; problemCount: number };
};

const n = (value: number | undefined) => Number(value || 0).toLocaleString();
const when = (at: string | null) => (at ? new Date(at.includes('T') ? at : `${at.replace(' ', 'T')}Z`).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '–');
const who = (username: string | null, id: number | null) => username || (id ? `user ${id}` : '–');
const sum = (totals: Totals) => Object.values(totals || {}).reduce((all, t) => all + Number(t?.n || 0), 0);
const ACTIONS: Record<string, string> = { boost: '+10 points', remove: 'Removed post', 'auto-remove': 'Removed by −30 votes', ban: 'Banned from TheGardenBux', permaban: 'PermaBan', undo: 'Undo' };

const Box = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="mt-3 rounded border p-3" style={{ borderColor: '#374151' }} aria-label={title}>
    <h4 className="mb-2 text-sm font-semibold">{title}</h4>{children}
  </section>
);

export default function GardenBuxTrafficPage() {
  const [data, setData] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch('/api/monitor/gardenbux', { credentials: 'include', cache: 'no-store' })
      .then(async response => {
        const body = await response.json().catch(() => ({}));
        if (response.status === 401 || response.status === 403) throw new Error('Only Traffic viewers can see TheGardenBux numbers. Try logging out and in again.');
        if (!response.ok) throw new Error(body.error || `Could not load (${response.status}).`);
        setData(body as Stats);
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  if (error) return <p role="alert" className="rounded border border-red-700 p-3 text-sm text-red-300">{error}</p>;
  if (!data) return <div className="h-40 animate-pulse rounded border border-gray-800 bg-gray-900" aria-busy="true" />;
  return <div data-traffic-gardenbux>
    <p className="text-xs text-gray-300">TheGardenBux is <b className={data.open ? 'text-green-400' : 'text-amber-300'}>{data.open ? 'open to every member' : 'closed (only user id 1 can use it)'}</b>.
      {' '}Black tickets being given out: <b className={data.givingTickets ? 'text-green-400' : 'text-amber-300'}>{data.givingTickets ? 'Yes' : 'No (paused)'}</b>.</p>
    <Box title="Black tickets from TheGardenBux">
      <ul className="flex flex-wrap gap-4 text-xs tabular-nums" data-traffic-gardenbux-tickets>
        <li>Given by TheGardenBux: <b>{n(data.tickets.fromGardenBux)}</b></li>
        <li>In the PixelTicket ledger as "TheGardenBux": <b>{n(data.tickets.inLedger)}</b></li>
        <li>Bought (paid orders), for comparison: <b>{n(data.tickets.bought)}</b></li>
        <li>Members who won any: <b>{n(data.tickets.winners)}</b></li>
        <li>Members at the 100 limit: <b>{n(data.tickets.membersAt100)}</b></li>
      </ul>
      {data.check.problemCount === 0
        ? <p className="mt-2 text-xs text-green-400" data-traffic-gardenbux-check="ok">Ticket check: every reward has exactly one ledger row of 1 ticket, and nobody is over 100.</p>
        : <div className="mt-2" data-traffic-gardenbux-check="problems"><p className="text-xs text-red-300">{n(data.check.problemCount)} thing{data.check.problemCount === 1 ? '' : 's'} to look at (possible fraud or a bug):</p>
          <ul className="mt-1 list-disc pl-5 text-xs">{data.check.problems.map((p, i) => <li key={i}>{p}</li>)}</ul></div>}
    </Box>
    <Box title="Totals">
      <ul className="flex flex-wrap gap-4 text-xs tabular-nums">
        <li>Posts: <b>{n(data.totals.posts)}</b></li><li>Pictures + videos: <b>{n(data.totals.files)}</b></li>
        <li>Votes: <b>{n(data.totals.votes)}</b> (👍 {n(data.totals.ups)} / 👎 {n(data.totals.downs)})</li>
        <li>Removed: <b>{n(data.totals.removed)}</b></li><li>Banned now: <b>{n(data.totals.bans)}</b></li>
        <li>Reports: <b>{n(data.totals.reports)}</b> ({n(data.totals.reportsOpen)} open, {n(data.totals.autoReports)} at −10)</li>
      </ul>
    </Box>
    <Box title="By period">
      <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-xs tabular-nums"><thead><tr className="text-left text-gray-400">
        <th className="py-1">Period</th><th>Posts</th><th>Posters</th><th>Black tickets</th><th>Winners</th><th>Votes logged</th><th>Button clicks</th></tr></thead>
        <tbody>{data.periods.map(p => <tr key={p.days} className="border-t border-gray-800"><td className="py-1">{p.label}</td><td>{n(p.posts)}</td><td>{n(p.posters)}</td>
          <td>{n(p.tickets)}</td><td>{n(p.winners)}</td><td>{n((p.server.vote_up?.n || 0) + (p.server.vote_down?.n || 0))}</td><td>{n(sum(p.clicks))}</td></tr>)}</tbody></table></div>
    </Box>
    <Box title="Top 10 winners">
      {data.winners.length ? <ol className="list-decimal pl-5 text-xs tabular-nums">{data.winners.map(w => <li key={w.user_id}>{who(w.username, w.user_id)}: <b>{n(w.tickets)}</b> Black ticket{w.tickets === 1 ? '' : 's'} from {n(w.posts)} post{w.posts === 1 ? '' : 's'}</li>)}</ol>
        : <p className="text-xs text-gray-500">Nobody has won a ticket yet.</p>}
    </Box>
    <Box title="Top 10 posts">
      {data.topPosts.length ? <table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Post</th><th>Member</th><th>Score</th><th>👍 / 👎</th><th>+10s</th><th>Files</th><th>Tickets</th></tr></thead>
        <tbody>{data.topPosts.map(p => <tr key={p.id} className="border-t border-gray-800"><td className="py-1">#{p.id}</td><td>{who(p.username, p.user_id)}</td><td>{n(p.score)}</td><td>{n(p.upvotes)} / {n(p.downvotes)}</td><td>{n(p.boost / 10)}</td><td>{n(p.files)}</td><td>{n(p.tickets)}</td></tr>)}</tbody></table>
        : <p className="text-xs text-gray-500">No posts yet.</p>}
    </Box>
    <Box title="Last 50 Black tickets">
      {data.recentTickets.length ? <ul className="space-y-1 text-xs">{data.recentTickets.map(t => <li key={t.id}>{when(t.at)} · {who(t.username, t.user_id)} · post #{t.post_id} reached +{t.mark}</li>)}</ul>
        : <p className="text-xs text-gray-500">None yet.</p>}
    </Box>
    <Box title="Admin log (last 50)">
      {data.adminLog.length ? <ul className="space-y-1 text-xs">{data.adminLog.map(a => <li key={a.id}>{when(a.at)} · {ACTIONS[a.action] || a.action}{a.post_id ? ` · post #${a.post_id}` : ''}{a.target_user_id ? ` · ${who(a.target, a.target_user_id)}` : ''}{a.undo_of ? ` (undo of #${a.undo_of})` : ''}{a.undone_at ? ' · undone' : ''}</li>)}</ul>
        : <p className="text-xs text-gray-500">Nothing yet.</p>}
    </Box>
  </div>;
}
