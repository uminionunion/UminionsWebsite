// README 22.083 / 32.10 (Salem, MiiiiniPatchUpdate): Admin Hub → Members + reports → 🏛 Passed motions (user id 1 only, for now).
// Every motion that passed, grouped by Sister Union page, newest first, with its number, month, votes and full text. From
// GET /api/admin/motions/passed (uhub-api server/chat-safety.ts).
// Made to be moved later: this file takes its list from one fetch and draws it with no Admin Hub parts, so a later coder or AI agent
// can show it to everyone by (1) setting PASSED_WALL_PUBLIC = true in chat-safety.ts (GET /api/chat/passed-motions then answers anyone),
// (2) passing source="/api/chat/passed-motions" to this component and (3) opening it from the chat window's chatroom 7 (README 32.10).
import React, { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '../../components/ui/button';

export type PassedMotion = { id: number; number: number; page: number; pageName: string; cycle: string; cycleName: string; title: string; body: string;
  yes: number; no: number; passedAt: string | null; maker: string };

const PassedMotionsPanel: React.FC<{ onClose: () => void; source?: string }> = ({ onClose, source = '/api/admin/motions/passed' }) => {
  const [motions, setMotions] = useState<PassedMotion[] | null>(null);
  const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    fetch(source, { credentials: 'include', cache: 'no-store' })
      .then(async r => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => { if (ok) setMotions(body.motions || []); else setError(body.error || 'Could not load the passed motions.'); })
      .catch(() => setError('Could not load the passed motions.'));
  }, [source]);
  const pages = useMemo(() => {
    const by = new Map<number, { name: string; list: PassedMotion[] }>();
    for (const m of motions || []) { const entry = by.get(m.page) || { name: m.pageName, list: [] }; entry.list.push(m); by.set(m.page, entry); }
    return [...by.entries()].sort((a, b) => a[0] - b[0]);
  }, [motions]);
  const shown = page ? pages.filter(([p]) => p === page) : pages;

  return <div className="fixed inset-0 z-[100300] flex items-center justify-center bg-black/75 p-2">
    <div role="dialog" aria-modal="true" aria-label="Passed motions" className="flex max-h-[92vh] w-[96vw] max-w-3xl flex-col rounded-md border bg-black p-3 text-white" data-passed-motions>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="font-bold">🏛 Passed motions wall</h3>
        <Button type="button" variant="outline" size="icon" aria-label="Close Passed motions" onClick={onClose}><X className="h-4 w-4" /></Button>
      </div>
      <p className="mb-2 text-xs text-gray-400">Every motion that passed, per Sister Union, by number and month. Only you see this for now.</p>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {!motions ? (!error && <div className="uhub-skeleton h-40 w-full rounded" role="status" aria-label="Loading passed motions" />) : <>
        <select value={page} onChange={e => setPage(Number(e.target.value))} className="mb-2 w-fit rounded border border-gray-600 bg-gray-900 p-1 text-sm text-white" aria-label="Sister Union">
          <option value={0}>Every Sister Union ({motions.length})</option>
          {pages.map(([p, entry]) => <option key={p} value={p}>#{String(p).padStart(2, '0')} {entry.name} ({entry.list.length})</option>)}
        </select>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 text-sm">
          {!motions.length && <p className="text-gray-400">No motion has passed yet.</p>}
          {shown.map(([p, entry]) => <section key={p}>
            <h4 className="mb-1 font-semibold">#{String(p).padStart(2, '0')} {entry.name}</h4>
            <ul className="space-y-1">{entry.list.map(m => <li key={m.id} className="rounded border border-gray-700 p-2" data-passed-motion={m.number}>
              <button type="button" className="w-full border-0 bg-transparent p-0 text-left text-white" onClick={() => setOpen(open === m.id ? null : m.id)}>
                <b>Motion {m.number}</b> · {m.title} <span className="text-xs text-gray-400">· {m.cycleName} · {m.yes} for, {m.no} against · by {m.maker}</span>
              </button>
              {open === m.id && <p className="mt-1 whitespace-pre-wrap break-words text-xs text-gray-200">{m.body}</p>}
            </li>)}</ul>
          </section>)}
        </div>
      </>}
    </div>
  </div>;
};

export default PassedMotionsPanel;
