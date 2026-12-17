// README 22.034 (v3.6.6, 2026-12-17, Salem A): Admin Hub → "adminHelp". Page after page explaining each admin button: what it does,
// what it collects, and the order of steps for jobs that take more than one press. Pages live in admin-help-pages.ts
// (add one there for every new button; tests/admin-help-22034.test.mjs checks every Admin Hub button and Traffic page has one).
// Each admin sees only the pages for the buttons they have (uA: Traffic + UnionRadio#15 moderation).
import React, { useEffect, useMemo, useState } from 'react';
import { X, ChevronLeft, ChevronRight, LifeBuoy } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/useAuth';
import { pagesFor, pageText } from './admin-help-pages';

export default function AdminHelp({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const pages = useMemo(() => pagesFor({
    isUserOne: user?.id === 1,
    topAdmin: user?.is_high_high_high_admin === 1,
    radioModerator: user?.is_radio_moderator === 1,
    trafficViewer: user?.can_view_traffic === 1,
  }), [user]);
  const [index, setIndex] = useState(0);
  const [search, setSearch] = useState('');
  const hits = useMemo(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return words.length ? pages.map((p, i) => ({ p, i })).filter(({ p }) => words.every(w => pageText(p).includes(w))) : [];
  }, [pages, search]);
  const page = pages[Math.min(index, pages.length - 1)];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.target instanceof HTMLInputElement) return;
      if (event.key === 'ArrowRight') setIndex(i => Math.min(pages.length - 1, i + 1));
      if (event.key === 'ArrowLeft') setIndex(i => Math.max(0, i - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, pages.length]);

  return <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/75 p-2" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-label="adminHelp" className="uhub-admin-help flex max-h-[92vh] w-[96vw] max-w-2xl flex-col rounded-md border bg-black p-3 text-white">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1 font-bold"><LifeBuoy className="h-4 w-4" />adminHelp</h3>
        <Button type="button" variant="outline" size="icon" aria-label="Close adminHelp" onClick={onClose}><X className="h-4 w-4" /></Button>
      </div>
      <nav className="mb-2 flex flex-wrap items-center gap-1 text-xs" aria-label="adminHelp pages">
        <Button type="button" size="sm" variant="outline" disabled={index === 0} onClick={() => setIndex(i => Math.max(0, i - 1))}><ChevronLeft className="h-4 w-4" />Previous page</Button>
        <select aria-label="Go to help page" value={index} onChange={e => setIndex(Number(e.target.value))} className="min-w-0 max-w-[14rem] flex-1 rounded border bg-gray-900 p-1 text-white" style={{ color: '#ffffff' }}>
          {pages.map((p, i) => <option key={p.id} value={i}>{i + 1}. {p.title}</option>)}
        </select>
        <Button type="button" size="sm" variant="outline" disabled={index >= pages.length - 1} onClick={() => setIndex(i => Math.min(pages.length - 1, i + 1))}>Next page<ChevronRight className="h-4 w-4" /></Button>
        <span className="text-gray-400">{index + 1} of {pages.length}</span>
      </nav>
      <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search the help (for example: pictures, ban, backup)" aria-label="Search the help"
        className="mb-2 rounded border border-gray-700 bg-black px-2 py-1 text-xs text-white" />
      {search.trim() && <div className="mb-2 rounded border border-gray-700 p-2 text-xs" data-admin-help-results>
        {hits.length ? <ul className="space-y-0.5">{hits.map(({ p, i }) => <li key={p.id}>
          <button type="button" className="text-left text-orange-300 underline" onClick={() => { setIndex(i); setSearch(''); }}>{p.title}</button> <span className="text-gray-500">({p.section})</span>
        </li>)}</ul> : <p className="text-gray-400">No page mentions that.</p>}
      </div>}
      {page && <article className="min-h-0 flex-1 overflow-y-auto text-sm" data-admin-help-page={page.id}>
        <p className="text-[11px] uppercase tracking-wide text-orange-400">{page.section}</p>
        <h4 className="text-base font-bold">{page.title}</h4>
        <p className="mb-2 text-xs text-gray-400">Where: {page.where}</p>
        <p className="mb-2">{page.what}</p>
        {page.collects?.length ? <div className="mb-2"><h5 className="font-semibold">What it collects</h5>
          <ul className="list-disc pl-5 text-gray-200">{page.collects.map(c => <li key={c}>{c}</li>)}</ul></div> : null}
        {page.howTo?.map(h => <div key={h.title} className="mb-2"><h5 className="font-semibold">{h.title}</h5>
          <ol className="list-decimal pl-5 text-gray-200">{h.steps.map(s => <li key={s}>{s}</li>)}</ol></div>)}
        {page.notes?.length ? <div className="mb-2"><h5 className="font-semibold">Good to know</h5>
          <ul className="list-disc pl-5 text-gray-300">{page.notes.map(n => <li key={n}>{n}</li>)}</ul></div> : null}
      </article>}
    </div>
  </div>;
}
