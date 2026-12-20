// README 22.038 (Salem 2026-12-17): Traffic → page 20 "Million-Pixel" (user id 1 only, it names buyers and painters).
// Who bought which pack, tickets bought / refunded / spent, coats of paint (on empty pixels and on top of others), layers, refusals
// and why, and the board's button clicks. Server: uhub-api/server/million-pixel-stats.ts (GET /api/monitor/million-pixel).
import React, { useEffect, useState } from 'react';
import { TICKET_COLOURS } from '../../lib/pixel-ticket-colours'; // 22.040 coloured tickets

type Totals = Record<string, { n: number; total: number }>;
type Period = { label: string; days: number; tickets: Record<string, number>; paints: Record<string, number>; packs: Record<string, number>; server: Totals; clicks: Totals };
type Stats = {
  open: boolean; periods: Period[];
  board: { painted: number; locked: number; coats: number; of: number; layers: Array<{ layer: number; pixels: number }> };
  held: { tickets: number; members: number };
  packs: Array<{ name: string; tickets_each: number; packs: number; cents: number; buyers: number; colours?: string }>;
  // 22.040: coloured tickets, top holders, where tickets came from / went, and the money check.
  colours?: Array<{ key: string; name: string; value: number; tickets: number; holders: number }>;
  top?: Array<{ user_id: number; username: string | null; tickets: number; colours: string }>;
  topByColour?: Array<{ key: string; name: string; members: Array<{ user_id: number; username: string | null; count: number; tickets: number }> }>;
  sources?: Record<string, { tickets: number; rows: number }>;
  check?: { members: number; boughtRows: number; problems: Array<{ user_id: number | null; username: string | null; what: string }>; problemCount: number };
  holders: Array<{ user_id: number; username: string | null; tickets: number; bought: number; spent: number; paints: number }>;
  ledger: Array<{ id: number; at: string; user_id: number; username: string | null; delta: number; reason: string; ref: string; source?: string | null; balance_after?: number | null }>;
  paints: Array<{ id: number; at: string; user_id: number; username: string | null; x: number; y: number; layer: number; color: string }>;
};

const n = (value: number | undefined) => Number(value || 0).toLocaleString();
const money = (cents: number) => `$${(Number(cents || 0) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (at: string | null) => (at ? new Date(at.includes('T') ? at : `${at.replace(' ', 'T')}Z`).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '–');
const who = (username: string | null, id: number) => username || `user ${id}`;
const SOURCES: Array<[string, string]> = [['purchase', 'Bought (paid orders)'], ['refund', 'Refunded'], ['spend', 'Spent on pixels'], ['admin-grant', 'Given by user id 1'], ['gardenbux', 'From TheGardenBux (22.041)'], ['uniondollars', 'Bought with unionDollars (22.047)'], ['welcome', 'Welcome gift, first 1,000 members (22.050)'], ['gift', 'Gifts'], ['gift-removed', 'Gifts taken back'], ['other', 'Unknown source']];
const swatch = (key: string) => TICKET_COLOURS.find(c => c.key === key);
const Chip = ({ colour, label }: { colour: string; label: string }) => {
  const look = swatch(colour);
  return <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold" style={{ background: look?.swatch, color: look?.text, borderColor: colour === 'black' ? '#6b7280' : 'transparent' }}>{label}</span>;
};
const REFUSED: Array<[string, string]> = [['refused_closed', 'board closed'], ['refused_tickets', 'not enough tickets'], ['refused_locked', 'pixel full'], ['refused_fast', 'too fast'], ['refused_bad', 'bad pixel or colour']];

const Box = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="mt-3 rounded border p-3" style={{ borderColor: '#374151' }} aria-label={title}>
    <h4 className="mb-2 text-sm font-semibold">{title}</h4>{children}
  </section>
);

export default function MillionPixelTrafficPage() {
  const [data, setData] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    fetch('/api/monitor/million-pixel', { credentials: 'include', cache: 'no-store' })
      .then(async response => {
        const body = await response.json().catch(() => ({}));
        if (response.status === 401 || response.status === 403) throw new Error('Only user id 1 can see the Million-Pixel numbers. Try logging out and in again.');
        if (!response.ok) throw new Error(body.error || `Could not load (${response.status}).`);
        setData(body as Stats);
      })
      .catch((e: Error) => setError(e.message));
  }, []);
  if (error) return <p role="alert" className="rounded border border-red-700 p-3 text-sm text-red-300">{error}</p>;
  if (!data) return <div className="h-40 animate-pulse rounded border border-gray-800 bg-gray-900" aria-busy="true" />;
  return <div data-traffic-million-pixel>
    <p className="text-xs text-gray-300">The board is <b className={data.open ? 'text-green-400' : 'text-amber-300'}>{data.open ? 'open to everyone' : 'closed (only user id 1 can paint)'}</b>.
      {' '}{n(data.board.painted)} of {n(data.board.of)} pixels painted, {n(data.board.coats)} coats in all, {n(data.board.locked)} full (10 coats).
      {' '}Members hold {n(data.held.tickets)} PixelTickets ({n(data.held.members)} members with any).</p>
    {data.colours && <Box title="PixelTickets of each colour (what members hold now)">
      <p className="mb-2 text-xs text-gray-400">Each member's tickets are piled up into the biggest colours (1 PixelTicket = 1 Black), then added up here.</p>
      <div className="flex flex-wrap gap-2" data-traffic-ticket-colours>{data.colours.map(c => <div key={c.key} className="rounded border border-gray-800 p-2 text-xs tabular-nums">
        <Chip colour={c.key} label={c.name} /><div className="mt-1"><b>{n(c.tickets)}</b> ticket{c.tickets === 1 ? '' : 's'}</div><div className="text-gray-400">{n(c.holders)} member{c.holders === 1 ? '' : 's'}</div></div>)}</div>
    </Box>}
    {data.top && <Box title="Top 10 PixelTicket holders">
      {data.top.length ? <table className="w-full text-xs tabular-nums" data-traffic-top-holders><thead><tr className="text-left text-gray-400"><th className="py-1">#</th><th>Member</th><th>PixelTickets</th><th>In colours</th></tr></thead>
        <tbody>{data.top.map((t, i) => <tr key={t.user_id} className="border-t border-gray-800"><td className="py-1">{i + 1}</td><td>{who(t.username, t.user_id)}</td><td>{n(t.tickets)}</td><td>{t.colours}</td></tr>)}</tbody></table>
        : <p className="text-xs text-gray-500">Nobody holds tickets yet.</p>}
    </Box>}
    {data.topByColour && <Box title="Top 10 holders of each colour">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-traffic-top-by-colour>{data.topByColour.map(c => <div key={c.key} className="rounded border border-gray-800 p-2 text-xs">
        <Chip colour={c.key} label={c.name} />
        {c.members.length ? <ol className="mt-1 list-decimal pl-5 tabular-nums">{c.members.map(m => <li key={m.user_id}>{who(m.username, m.user_id)}: <b>{n(m.count)}</b> <span className="text-gray-400">({n(m.tickets)} in all)</span></li>)}</ol>
          : <p className="mt-1 text-gray-500">Nobody yet.</p>}
      </div>)}</div>
    </Box>}
    {data.sources && <Box title="Where every PixelTicket came from and went (all time)">
      <ul className="flex flex-wrap gap-3 text-xs tabular-nums" data-traffic-ticket-sources>{SOURCES.filter(([key]) => key !== 'other' || data.sources?.other).map(([key, label]) => <li key={key}>{label}: <b className={(data.sources?.[key]?.tickets || 0) < 0 ? 'text-amber-300' : ''}>{n(data.sources?.[key]?.tickets)}</b> <span className="text-gray-500">({n(data.sources?.[key]?.rows)} rows)</span></li>)}</ul>
      <p className="mt-1 text-xs text-gray-500">Tickets are only ever added for an order already stored as paid, for exactly that order line. The only other tickets ever added were given by user id 1 (one of each colour to user id 3); they are real and counted in every total.</p>
    </Box>}
    {data.check && <Box title="Ticket check (money check)">
      {data.check.problemCount === 0
        ? <p className="text-xs text-green-400" data-traffic-ticket-check="ok">All good: {n(data.check.members)} member ledger{data.check.members === 1 ? '' : 's'} add up to their balances, and all {n(data.check.boughtRows)} bought row{data.check.boughtRows === 1 ? '' : 's'} point at paid order lines worth exactly that much.</p>
        : <div data-traffic-ticket-check="problems"><p className="text-xs text-red-300">{n(data.check.problemCount)} thing{data.check.problemCount === 1 ? '' : 's'} to look at (possible fraud or a bug):</p>
          <ul className="mt-1 space-y-1 text-xs">{data.check.problems.map((p, i) => <li key={i} className="border-b border-gray-900 pb-1">{p.user_id ? who(p.username, p.user_id) : 'Ledger'}: {p.what}</li>)}</ul></div>}
    </Box>}
    <Box title="Tickets and paint">
      <div className="overflow-x-auto"><table className="w-full min-w-[840px] text-xs tabular-nums"><thead><tr className="text-left text-gray-400">
        <th className="py-1">Period</th><th>Packs sold</th><th>Paid</th><th>Tickets in</th><th>Bought</th><th>Given</th><th>TheGardenBux</th><th>Buyers</th><th>Refunded</th><th>Tickets spent</th>
        <th>Coats</th><th>On empty</th><th>On top</th><th>Painters</th><th>Pixel looks</th><th>Refused</th></tr></thead>
        <tbody>{data.periods.map(p => <tr key={p.days} className="border-t border-gray-800"><td className="py-1">{p.label}</td>
          <td>{n(p.packs.packs)}</td><td>{money(p.packs.cents)}</td><td>{n(p.tickets.bought + (p.tickets.given || 0) + (p.tickets.garden || 0))}</td><td>{n(p.tickets.bought)}</td><td>{n(p.tickets.given)}</td><td>{n(p.tickets.garden)}</td><td>{n(p.tickets.buyers)}</td><td>{n(p.tickets.refunded)}</td>
          <td>{n(p.tickets.spent)}</td><td>{n(p.paints.paints)}</td><td>{n(p.paints.empty)}</td><td>{n(p.paints.layered)}</td><td>{n(p.paints.painters)}</td>
          <td title={`empty ${n(p.server.look_empty?.n)}, taken ${n(p.server.look_taken?.n)}, full ${n(p.server.look_locked?.n)}`}>{n(p.server.look?.n)}</td>
          <td title={REFUSED.map(([key, label]) => `${label}: ${n(p.server[key]?.n)}`).join(', ')}>{n(REFUSED.reduce((sum, [key]) => sum + (p.server[key]?.n || 0), 0))}</td></tr>)}</tbody></table></div>
      <p className="mt-1 text-xs text-gray-500">Hover "Pixel looks" and "Refused" for the split. Tickets and coats come from the database (kept for good); looks and refusals are daily totals (kept 400 days).</p>
    </Box>
    <Box title="Why paints were refused (30 days)">
      <ul className="flex flex-wrap gap-3 text-xs">{REFUSED.map(([key, label]) => <li key={key}>{label}: <b>{n(data.periods[2]?.server[key]?.n)}</b></li>)}</ul>
    </Box>
    <Box title="Board buttons (30 days, counts only)">
      {Object.keys(data.periods[2]?.clicks || {}).length
        ? <ul className="flex flex-wrap gap-3 text-xs">{Object.entries(data.periods[2].clicks).sort((a, b) => b[1].n - a[1].n).map(([key, v]) => <li key={key}>{key}: <b>{n(v.n)}</b></li>)}</ul>
        : <p className="text-xs text-gray-500">No clicks yet.</p>}
    </Box>
    <Box title="Layers (how many coats each painted pixel has)">
      {data.board.layers.length ? <ul className="flex flex-wrap gap-3 text-xs">{data.board.layers.map(l => <li key={l.layer}>{l.layer} coat{l.layer === 1 ? '' : 's'}: <b>{n(l.pixels)}</b></li>)}</ul>
        : <p className="text-xs text-gray-500">Nothing painted yet.</p>}
    </Box>
    <Box title="Packs sold (all time)">
      {data.packs.length ? <table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Pack</th><th>Tickets each</th><th>Colours</th><th>Sold</th><th>Buyers</th><th>Paid</th></tr></thead>
        <tbody>{data.packs.map(p => <tr key={`${p.tickets_each}:${p.name}`} className="border-t border-gray-800"><td className="py-1">{p.name}</td><td>{n(p.tickets_each)}</td><td>{p.colours || ''}</td><td>{n(p.packs)}</td><td>{n(p.buyers)}</td><td>{money(p.cents)}</td></tr>)}</tbody></table>
        : <p className="text-xs text-gray-500">No packs sold yet.</p>}
    </Box>
    <Box title="Members with tickets">
      {data.holders.length ? <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Member</th><th>Has now</th><th>Bought</th><th>Spent</th><th>Coats</th></tr></thead>
        <tbody>{data.holders.map(h => <tr key={h.user_id} className="border-t border-gray-800"><td className="py-1">{who(h.username, h.user_id)}</td><td>{n(h.tickets)}</td><td>{n(h.bought)}</td><td>{n(h.spent)}</td><td>{n(h.paints)}</td></tr>)}</tbody></table></div>
        : <p className="text-xs text-gray-500">Nobody holds tickets yet.</p>}
    </Box>
    <Box title="Every ticket change (newest 100)">
      {data.ledger.length ? <ul className="max-h-72 space-y-1 overflow-y-auto text-xs" data-million-pixel-ledger>{data.ledger.map(l => <li key={l.id} className="flex flex-wrap gap-2 border-b border-gray-900 pb-1">
        <span className="tabular-nums text-gray-400">{when(l.at)}</span><span>{who(l.username, l.user_id)}</span>
        <span className={`tabular-nums font-semibold ${l.delta > 0 ? 'text-green-400' : 'text-amber-300'}`}>{l.delta > 0 ? '+' : ''}{n(l.delta)}</span><span className="text-gray-300">{l.reason}</span>
        {l.source && <span className="rounded bg-gray-800 px-1 text-gray-400">{l.source}</span>}{l.balance_after != null && <span className="ml-auto tabular-nums text-gray-400">balance {n(l.balance_after)}</span>}</li>)}</ul>
        : <p className="text-xs text-gray-500">No ticket changes yet.</p>}
    </Box>
    <Box title="Newest coats of paint">
      {data.paints.length ? <ul className="max-h-72 space-y-1 overflow-y-auto text-xs">{data.paints.map(p => <li key={p.id} className="flex flex-wrap items-center gap-2 border-b border-gray-900 pb-1">
        <span className="tabular-nums text-gray-400">{when(p.at)}</span><span>{who(p.username, p.user_id)}</span><span className="tabular-nums">({p.x}, {p.y}) layer {p.layer}</span>
        <span className="inline-block h-3 w-3 rounded-sm border" style={{ background: p.color }} aria-hidden="true" /><span className="text-gray-400">{p.color}</span></li>)}</ul>
        : <p className="text-xs text-gray-500">Nothing painted yet.</p>}
    </Box>
  </div>;
}
