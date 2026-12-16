// README 21.031 (V3.06, Salem A): Traffic → "Error traces" and "Error trace detail", for the logged-in admin user id 1 only.
// Every error the site meets (API answers of 500+, thrown errors, console errors, crashes, the uHub page's own errors) with where in
// the code it happened (file:line and function), which request (method, route, request id, status, time), who (user id or guest,
// browser kind), and the stack with secrets and personal data taken out.
// Server: uhub-api/server/error-trace.ts (GET /api/monitor/traces, /api/monitor/traces/:id, POST /api/monitor/traces/seen).
import React, { useCallback, useEffect, useState } from 'react';

type Group = { fingerprint: string; source: string; route: string | null; where_file: string | null; where_line: number | null; where_function: string | null;
  message: string; n: number; members: number; first: number; last: number; last_id: number; unseen: number };
type Row = { id: number; ts: number; request_id: string | null; source: string; method: string | null; route: string | null; status: number | null; ms: number | null;
  user_id: number | null; area: string | null; client: string | null; error_name: string | null; message: string; where_file: string | null;
  where_line: number | null; where_function: string | null; seen: number };
type List = { days: number; groups: Group[]; recent: Row[]; bySource: { source: string; n: number }[]; byFile: { where_file: string; n: number }[]; keepDays: number };
type Detail = { trace: Row & { stack: string | null; fields: { query: string[]; body: string[] } | null; fingerprint: string };
  sameRequest: { id: number; ts: number; source: string; message: string; where_file: string | null; where_line: number | null }[]; sameKind: { n: number; first: number } };

const PICKED = 'uminion-error-trace'; // which trace the detail page shows (set by pressing a row)
const when = (ts: number) => new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' });
const place = (r: { where_file: string | null; where_line: number | null; where_function?: string | null }) =>
  r.where_file ? `${r.where_file}:${r.where_line ?? '?'}${r.where_function ? ` (${r.where_function})` : ''}` : 'not in our code (library, browser or unknown)';
const SOURCE: Record<string, string> = { api: 'API answered 500+', server: 'server error', crash: 'crash', browser: 'uHub page (browser)' };

async function load<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'include', cache: 'no-store', ...init });
  const body = await response.json().catch(() => ({}));
  if (response.status === 401 || response.status === 403) throw new Error('Only user id 1 can see error traces. Try logging out and in again.');
  if (!response.ok) throw new Error(body.error || `Could not load (${response.status}).`);
  return body as T;
}

const Box = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="mt-3 rounded border p-3" style={{ borderColor: '#374151' }} aria-label={title}>
    <h4 className="mb-2 text-sm font-semibold">{title}</h4>{children}
  </section>
);

function TraceView({ id }: { id: number }) {
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    setData(null); setError('');
    load<Detail>(`/api/monitor/traces/${id}`).then(setData).catch(e => setError(String(e.message || e)));
  }, [id]);
  if (error) return <p className="text-sm text-red-400">{error}</p>;
  if (!data) return <p className="text-sm text-gray-400">Loading trace #{id}…</p>;
  const t = data.trace;
  return (
    <div className="text-xs">
      <div className="text-sm font-semibold">{t.error_name ? `${t.error_name}: ` : ''}{t.message}</div>
      <dl className="mt-2 grid grid-cols-[8rem_1fr] gap-x-2 gap-y-1">
        <dt className="text-gray-400">Where</dt><dd className="font-mono">{place(t)}</dd>
        <dt className="text-gray-400">When</dt><dd>{when(t.ts)}</dd>
        <dt className="text-gray-400">Kind</dt><dd>{SOURCE[t.source] || t.source}</dd>
        <dt className="text-gray-400">Request</dt><dd className="font-mono">{t.route || '–'}{t.status ? ` → ${t.status}` : ''}{t.ms != null ? ` in ${t.ms} ms` : ''}</dd>
        <dt className="text-gray-400">Request id</dt><dd className="font-mono">{t.request_id || '–'}</dd>
        <dt className="text-gray-400">Who</dt><dd>{t.user_id ? `user id ${t.user_id}` : 'guest or not logged in'}{t.client ? ` · ${t.client}` : ''}</dd>
        <dt className="text-gray-400">Area</dt><dd>{t.area || '–'}</dd>
        <dt className="text-gray-400">Fields sent</dt><dd>{t.fields ? `query: ${t.fields.query.join(', ') || 'none'} · body: ${t.fields.body.join(', ') || 'none'}` : '–'}</dd>
        <dt className="text-gray-400">Same error</dt><dd>{data.sameKind.n} time(s) since {when(data.sameKind.first)}</dd>
      </dl>
      {data.sameRequest.length > 0 && (
        <div className="mt-2"><div className="text-gray-400">Other errors in the same request:</div>
          <ul className="ml-4 list-disc">{data.sameRequest.map(s => <li key={s.id}>#{s.id} {s.message} <span className="font-mono text-gray-400">{place(s)}</span></li>)}</ul></div>
      )}
      <div className="mt-2 text-gray-400">Stack (our code first; secrets, emails, phones, card numbers and addresses taken out):</div>
      <pre className="mt-1 max-h-80 overflow-auto whitespace-pre-wrap rounded bg-gray-900 p-2 text-[11px]">{t.stack || 'No stack was given with this error.'}</pre>
    </div>
  );
}

/** Traffic page "Error traces": what went wrong, grouped by the same place in the code, newest first. */
export function ErrorTracesPage() {
  const [data, setData] = useState<List | null>(null);
  const [error, setError] = useState('');
  const [days, setDays] = useState(7);
  const [source, setSource] = useState('');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const refresh = useCallback(() => {
    const params = new URLSearchParams({ days: String(days) });
    if (source) params.set('source', source);
    if (query.trim()) params.set('q', query.trim());
    load<List>(`/api/monitor/traces?${params}`).then(d => { setData(d); setError(''); }).catch(e => setError(String(e.message || e)));
  }, [days, source, query]);
  useEffect(() => { refresh(); }, [refresh]);
  const pick = (id: number) => { setOpen(open === id ? null : id); try { sessionStorage.setItem(PICKED, String(id)); } catch { /* private mode */ } };
  const seen = (fingerprint: string) => load('/api/monitor/traces/seen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fingerprint }) }).then(refresh).catch(() => undefined);
  if (error) return <p className="mt-3 text-sm text-red-400">{error}</p>;
  if (!data) return <p className="mt-3 text-sm text-gray-400">Loading error traces…</p>;
  return (
    <div className="text-sm">
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <label>Days <select value={days} onChange={e => setDays(Number(e.target.value))} className="rounded bg-gray-800 p-1">{[1, 7, 30, 90].map(d => <option key={d} value={d}>{d}</option>)}</select></label>
        <label>Kind <select value={source} onChange={e => setSource(e.target.value)} className="rounded bg-gray-800 p-1"><option value="">all</option>{Object.entries(SOURCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search message, route, file or request id" className="min-w-[14rem] flex-1 rounded bg-gray-800 p-1" aria-label="Search error traces" />
        <button type="button" onClick={refresh} className="rounded bg-gray-700 px-2 py-1">Refresh</button>
      </div>
      <Box title={`By kind (past ${data.days} days)`}>
        {data.bySource.length ? <div className="flex flex-wrap gap-3 text-xs">{data.bySource.map(s => <span key={s.source}>{SOURCE[s.source] || s.source}: <b>{s.n}</b></span>)}</div>
          : <p className="text-xs text-green-400">No errors in this time. </p>}
        {data.byFile.length > 0 && <div className="mt-2 text-xs"><span className="text-gray-400">Files with the most errors: </span>{data.byFile.map(f => `${f.where_file} (${f.n})`).join(' · ')}</div>}
      </Box>
      <Box title="Same error, same place (grouped)">
        {data.groups.length === 0 ? <p className="text-xs text-gray-500">Nothing to show.</p> : (
          <ul className="space-y-2 text-xs">{data.groups.map(g => (
            <li key={g.fingerprint} className="rounded border border-gray-800 p-2">
              <div className={g.unseen ? 'font-semibold text-red-300' : 'font-semibold'}>{g.message}</div>
              <div className="font-mono text-gray-300">{place(g)}</div>
              <div className="text-gray-400">{SOURCE[g.source] || g.source} · {g.route || 'no request'} · {g.n} time(s), {g.members} member(s) · last {when(g.last)}</div>
              <div className="mt-1 flex gap-2">
                <button type="button" onClick={() => pick(g.last_id)} className="rounded bg-gray-700 px-2 py-0.5">{open === g.last_id ? 'Hide trace' : 'Show newest trace'}</button>
                {g.unseen > 0 && <button type="button" onClick={() => seen(g.fingerprint)} className="rounded bg-gray-800 px-2 py-0.5">Mark seen</button>}
              </div>
              {open === g.last_id && <div className="mt-2"><TraceView id={g.last_id} /></div>}
            </li>))}</ul>
        )}
      </Box>
      <Box title="Every error, newest first">
        {data.recent.length === 0 ? <p className="text-xs text-gray-500">Nothing to show.</p> : (
          <ul className="space-y-1 text-xs">{data.recent.map(r => (
            <li key={r.id}>
              <button type="button" onClick={() => pick(r.id)} className="w-full text-left hover:bg-gray-800">
                <span className="text-gray-400">{when(r.ts)}</span> · <span className="font-mono">{r.route || r.source}</span>{r.status ? ` → ${r.status}` : ''} · {r.message}
                <span className="block font-mono text-gray-500">{place(r)}{r.request_id ? ` · request ${r.request_id}` : ''}{r.user_id ? ` · user id ${r.user_id}` : ''}</span>
              </button>
              {open === r.id && <div className="my-2 rounded border border-gray-800 p-2"><TraceView id={r.id} /></div>}
            </li>))}</ul>
        )}
      </Box>
      <p className="mt-3 text-xs text-gray-500">Kept {data.keepDays} days. A member who sees an error can give you the request id from it; search for it here. Press a row to open its trace; the next page shows the one you pressed last.</p>
    </div>
  );
}

/** Traffic page "Error trace detail": one trace in full, chosen on the page before, or by its number or request id. */
export function ErrorTraceDetailPage() {
  const [picked, setPicked] = useState<number | null>(() => { try { return Number(sessionStorage.getItem(PICKED)) || null; } catch { return null; } });
  const [lookup, setLookup] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (picked) return;
    load<List>('/api/monitor/traces?days=90').then(d => setPicked(d.recent[0]?.id ?? null)).catch(e => setError(String(e.message || e)));
  }, [picked]);
  const find = () => {
    const text = lookup.trim();
    if (!text) return;
    if (/^\d+$/.test(text)) { setPicked(Number(text)); return; }
    load<List>(`/api/monitor/traces?days=90&q=${encodeURIComponent(text)}`).then(d => {
      if (d.recent[0]) { setPicked(d.recent[0].id); setError(''); } else setError(`No trace found for "${text}".`);
    }).catch(e => setError(String(e.message || e)));
  };
  return (
    <div className="text-sm">
      <div className="mt-2 flex gap-2 text-xs">
        <input value={lookup} onChange={e => setLookup(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') find(); }} placeholder="Trace number or request id"
          className="flex-1 rounded bg-gray-800 p-1" aria-label="Trace number or request id" />
        <button type="button" onClick={find} className="rounded bg-gray-700 px-2 py-1">Open</button>
      </div>
      {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
      <Box title={picked ? `Trace #${picked}` : 'Trace'}>
        {picked ? <TraceView id={picked} /> : <p className="text-xs text-green-400">No errors have been traced yet.</p>}
      </Box>
    </div>
  );
}
