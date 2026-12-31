// README 22.082 (Salem H, 2026-12-30): Admin Hub → Members + reports → 🗳 Motions (user id 1 only).
// Everything about the chatroom-7 motions of every page: each cycle (month and year) with its motions, who made, seconded and thirded each,
// the result and the votes (and, while a vote is open, its live tally: only user id 1 sees it), who voted (never which way), who made the
// most motions and the most passed motions, and which motions did not pass. From uhub-api server/chat-motions.ts (GET /api/admin/motions).
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '../../components/ui/button';

type AdminMotion = {
  id: number; number: number; page: number; pageName: string; title: string; body: string; maker: string; createdAt: string;
  seconder: string | null; secondedAt: string | null; thirder: string | null; thirdedAt: string | null; status: string; result: string | null;
  yes: number; no: number; closedAt: string | null; liveYes?: number; liveNo?: number;
};
type Cycle = { cycle: string; name: string; motions: AdminMotion[]; voters: { username: string; pages: number[] }[] };
type Board = {
  cycles: Cycle[]; mostMotions: { username: string; count: number }[]; mostPassed: { username: string; count: number }[];
  failed: { number: number; title: string; cycle: string; page: number; yes: number; no: number; maker: string | null }[];
  totals: { motions: number; passed: number; failed: number; notSeconded: number; open: number };
};

const stamp = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');
const statusWords = (m: AdminMotion) => {
  if (m.status === 'table') return m.seconder ? 'On the table (1 of 2 approvals)' : 'On the table (0 of 2 approvals)';
  if (m.status === 'vote') return 'Approved: up for the vote';
  if (m.result === 'passed') return 'PASSED';
  if (m.result === 'failed') return 'DID NOT PASS';
  return 'Not approved in time';
};

const MotionsAdminPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const load = () => fetch('/api/admin/motions', { credentials: 'include', cache: 'no-store' })
    .then(async r => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
    .then(({ ok, body }) => { if (ok) { setBoard(body); setError(''); } else setError(body.error || 'Could not load the motions.'); })
    .catch(() => setError('Could not load the motions.'));
  useEffect(() => { void load(); }, []);

  return <div className="fixed inset-0 z-[100300] flex items-center justify-center bg-black/75 p-2">
    <div role="dialog" aria-modal="true" aria-label="Motions" className="flex max-h-[92vh] w-[96vw] max-w-4xl flex-col rounded-md border bg-black p-3 text-white" data-motions-admin>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="font-bold">🗳 Motions (chatroom 7 of every page)</h3>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void load()}>Refresh</Button>
          <Button type="button" variant="outline" size="icon" aria-label="Close Motions" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {!board ? (!error && <div className="uhub-skeleton h-40 w-full rounded" role="status" aria-label="Loading motions" />) : <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 text-sm">
        <section className="grid grid-cols-2 gap-2 sm:grid-cols-5" data-motions-admin-totals>
          {([['Motions', board.totals.motions], ['Passed', board.totals.passed], ['Did not pass', board.totals.failed], ['Not approved in time', board.totals.notSeconded], ['Open now', board.totals.open]] as const)
            .map(([label, value]) => <div key={label} className="rounded border border-gray-700 p-2 text-center"><div className="text-lg font-bold">{value}</div><div className="text-xs text-gray-400">{label}</div></div>)}
        </section>
        <section className="grid gap-3 sm:grid-cols-2">
          <div><h4 className="mb-1 font-semibold">Most motions made</h4>
            {board.mostMotions.length ? <ol className="list-decimal pl-5">{board.mostMotions.map(p => <li key={p.username}>{p.username}: {p.count}</li>)}</ol> : <p className="text-xs text-gray-400">None yet.</p>}</div>
          <div><h4 className="mb-1 font-semibold">Most motions passed</h4>
            {board.mostPassed.length ? <ol className="list-decimal pl-5">{board.mostPassed.map(p => <li key={p.username}>{p.username}: {p.count}</li>)}</ol> : <p className="text-xs text-gray-400">None yet.</p>}</div>
        </section>
        <section><h4 className="mb-1 font-semibold">Motions that did not pass</h4>
          {board.failed.length ? <ul className="space-y-1">{board.failed.map(f => <li key={f.number} className="text-xs">[Motion {f.number}] {f.title} · #{String(f.page).padStart(2, '0')} · {f.cycle} · ✓ {f.yes} ✗ {f.no} · by {f.maker || 'a member'}</li>)}</ul> : <p className="text-xs text-gray-400">None yet.</p>}
        </section>
        <section className="space-y-2" data-motions-admin-cycles>
          <h4 className="font-semibold">Every cycle, by month and year</h4>
          {!board.cycles.length && <p className="text-xs text-gray-400">No motions have been made yet. They open on the 25th of a month that has a 31st.</p>}
          {board.cycles.map(c => <details key={c.cycle} className="rounded border border-gray-700 p-2" open={board.cycles[0]?.cycle === c.cycle}>
            <summary className="cursor-pointer font-semibold">{c.name} · {c.motions.length} motion{c.motions.length === 1 ? '' : 's'} · {c.voters.length} voter{c.voters.length === 1 ? '' : 's'}</summary>
            <ul className="mt-2 space-y-2">{c.motions.map(m => <li key={m.id} className="rounded border border-gray-800 p-2" data-motions-admin-row={m.number}>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <b>[Motion {m.number}] {m.title}</b>
                <span className="text-xs text-gray-400">#{String(m.page).padStart(2, '0')} {m.pageName}</span>
                <span className={`text-xs font-bold ${m.result === 'passed' ? 'text-green-300' : m.result === 'failed' ? 'text-red-300' : 'text-yellow-200'}`}>{statusWords(m)}</span>
                {m.status === 'closed' && m.result !== 'not-seconded' && <span className="text-xs">✓ {m.yes} · ✗ {m.no}</span>}
                {typeof m.liveYes === 'number' && <span className="text-xs text-yellow-200">Live: ✓ {m.liveYes} · ✗ {m.liveNo}</span>}
              </div>
              <div className="text-xs text-gray-300">Made by {m.maker} · {stamp(m.createdAt)}{m.seconder ? ` · 1st approval: ${m.seconder} (${stamp(m.secondedAt)})` : ''}{m.thirder ? ` · 2nd approval: ${m.thirder} (${stamp(m.thirdedAt)})` : ''}</div>
              <button type="button" className="mt-1 border-0 bg-transparent p-0 text-xs text-orange-300 underline" onClick={() => setOpen(open === m.id ? null : m.id)}>{open === m.id ? 'Hide the text <<<' : 'Read the text…'}</button>
              {open === m.id && <p className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded bg-gray-900 p-2 text-xs">{m.body}</p>}
            </li>)}</ul>
            <div className="mt-2 text-xs"><b>Who voted</b> (not how): {c.voters.length ? c.voters.map(v => `${v.username} (#${v.pages.map(p => String(p).padStart(2, '0')).join(', #')})`).join(' · ') : 'nobody yet'}</div>
          </details>)}
        </section>
      </div>}
    </div>
  </div>;
};

export default MotionsAdminPanel;
