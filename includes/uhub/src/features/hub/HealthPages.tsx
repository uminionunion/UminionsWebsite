// README 13.044 (2026-12-13, Salem): the site-health pages behind the TrafficButton (page 1 is Traffic, TrafficModal.tsx).
// Pages: Endpoints + uptime · Errors + logs · Speed · Clicks + time on page · Databases · Servers · Connections · Growth + capacity
// · Members + sign-ups · Store + email (13.045: plus alerts, backups and per-container numbers on the existing pages)
// · UmiMatch · MemeBox · Databases + ports (13.046) · UnionRadio (13.054: uploads, airings, problems, top uploaders, reports + delete by ID).
// Data: uhub-api/server/monitor.ts (GET /api/monitor/<page>, top admin only) and WordPress /?rest_route=/uminion/v1/health.
// Graph numbers come from the logs database's daily/monthly tables, which are kept after the raw logs are deleted (7 / 90 days),
// so every chart can switch between "last 30 days" and "month by month". Loaded only when the admin leaves page 1.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/useAuth'; // 22.034
import { fetchWpStats, NOT_ALLOWED_TEXT, OLD_WP_ROUTE, type WpPart } from '../../lib/traffic-viewer'; // 22.034
// 13.055: the shared Reports list (all kinds), shown inside the UnionRadio page.
const ReportsPanel = React.lazy(() => import('../friends/FriendReportsPanel'));
const SalesTrafficPage = React.lazy(() => import('../store/SalesTrafficPage')); // 21.028
import { ErrorTracesPage, ErrorTraceDetailPage } from './ErrorTracesPage'; // 21.031 (Salem A)
const MillionPixelTrafficPage = React.lazy(() => import('./MillionPixelTrafficPage')); // 22.038 (Salem)
const GardenBuxTrafficPage = React.lazy(() => import('./GardenBuxTrafficPage')); // 22.041 (Salem)
const WaterfallTrafficPage = React.lazy(() => import('./WaterfallTrafficPage')); // README-UnionWaterfall11.md (V5.01.01)
const ChatTrafficPage = React.lazy(() => import('./ChatTrafficPage')); // 22.083: page 23 Chat (counts only)

// ---------- small helpers ----------
type Hist = { daily: { day: string; key: string; n: number; total: number; max: number }[]; monthly: { month: string; key: string; n: number; total: number; max: number }[] };
const num = (n: number | null | undefined, digits = 0) => (n === null || n === undefined || !Number.isFinite(n) ? '–' : n.toLocaleString(undefined, { maximumFractionDigits: digits }));
const bytes = (n: number | null | undefined) => {
  if (n === null || n === undefined || !Number.isFinite(n)) return '–';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i += 1; }
  return `${v.toLocaleString(undefined, { maximumFractionDigits: v < 10 ? 1 : 0 })} ${units[i]}`;
};
const ms = (n: number | null | undefined) => (n === null || n === undefined ? '–' : n >= 1000 ? `${(n / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 })} s` : `${num(n, n < 10 ? 1 : 0)} ms`);
const when = (ts: number | null | undefined) => (ts ? new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '–');
const duration = (s: number) => (s >= 86400 ? `${Math.floor(s / 86400)} d ${Math.floor(s % 86400 / 3600)} h` : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min` : `${Math.floor(s / 60)} min`);
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const monthLabel = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString(undefined, { month: 'short', year: '2-digit' });

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  // 22.034: the three WordPress pages go through the Traffic-viewer route (top admin + uA); everything else is unchanged.
  const wpPart = (Object.keys(OLD_WP_ROUTE) as WpPart[]).find(part => OLD_WP_ROUTE[part] === url);
  const response = wpPart ? await fetchWpStats(wpPart) : await fetch(url, { credentials: 'include', cache: 'no-store', ...init });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 || response.status === 403) throw new Error(data.error || NOT_ALLOWED_TEXT); // 22.034 (~~Only the top admin…~~)
  if (!response.ok) throw new Error(data.error || data.message || `Could not load (${response.status}).`);
  return data as T;
}
function useMonitor<T>(page: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { setError(''); return getJson<T>(`/api/monitor/${page}`).then(setData).catch((e: Error) => setError(e.message)); }, [page]);
  useEffect(() => { void load(); }, [load]);
  return { data, error, reload: load };
}

/** 22.036 (Salem, answer 3): only the top admins press the buttons that run or change something here; a Traffic viewer (uA) watches.
 *  The server refuses those buttons too (monitor.ts). */
const useTopAdmin = () => useAuth().user?.is_high_high_high_admin === 1;
const WATCH_ONLY = 'Only the top admins press these.';

const Card = ({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) => (
  <section className="mt-3 rounded border p-3" style={{ borderColor: '#374151' }} aria-label={title}>
    <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2"><h4 className="text-sm font-semibold">{title}</h4>{right}</div>
    {children}
  </section>
);
const Tile = ({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) => (
  <div className="rounded border p-2" style={{ borderColor: '#374151' }}>
    <div className="text-xs text-gray-400">{label}</div>
    <div className="text-xl font-bold tabular-nums leading-tight">{value}</div>
    {sub && <div className="text-xs text-gray-400 tabular-nums">{sub}</div>}
  </div>
);
const Tiles = ({ children }: { children: React.ReactNode }) => <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{children}</div>;

/** ✓ / ! / ✗ always with words, never colour alone. */
const Status = ({ level, text }: { level: 'ok' | 'warn' | 'bad' | 'none'; text: string }) => {
  const look = { ok: ['#4ade80', '✓'], warn: ['#fbbf24', '!'], bad: ['#f87171', '✗'], none: ['#9ca3af', '·'] }[level];
  return <span className="whitespace-nowrap font-semibold" style={{ color: look[0] }}>{look[1]} {text}</span>;
};
const Meter = ({ label, used, total, warnAt = 70, badAt = 85 }: { label: string; used: number | null; total: number | null; warnAt?: number; badAt?: number }) => {
  const pct = used !== null && total ? Math.min(100, used / total * 100) : null;
  const level = pct === null ? 'none' : pct >= badAt ? 'bad' : pct >= warnAt ? 'warn' : 'ok';
  return <div className="text-sm">
    <div className="flex justify-between gap-2"><span>{label}</span><span className="tabular-nums text-gray-300">{bytes(used)} of {bytes(total)} · <Status level={level} text={pct === null ? 'unknown' : `${num(pct, 1)} %`} /></span></div>
    <div className="mt-1 h-2 rounded bg-gray-800"><div className="h-2 rounded" style={{ width: `${pct ?? 0}%`, background: level === 'bad' ? '#ef4444' : level === 'warn' ? '#f59e0b' : '#3b82f6' }} /></div>
  </div>;
};
const Notes = ({ items }: { items: string[] }) => (
  <aside className="mt-4 rounded border border-dashed p-3 text-xs text-gray-300" style={{ borderColor: '#4b5563' }} aria-label="What to look for">
    <p className="mb-1 font-semibold text-gray-200">What to look for</p>
    <ul className="list-disc space-y-1 pl-4">{items.map(item => <li key={item}>{item}</li>)}</ul>
  </aside>
);
const Loading = () => <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-busy="true">{Array.from({ length: 8 }, (_, i) => <div key={i} className="h-16 animate-pulse rounded border border-gray-800 bg-gray-900" />)}</div>;
const Problem = ({ error }: { error: string }) => (error ? <p role="alert" className="mt-3 rounded border border-red-700 p-3 text-sm text-red-300">{error}</p> : null);

// ---------- charts ----------
type Point = { label: string; value: number; title: string };
/** One-series bar chart with a hover/tap readout and a "Show the numbers" table (the Traffic chart's look). */
const Bars = ({ points, label, empty = 'Nothing measured yet.' }: { points: Point[]; label: string; empty?: string }) => {
  const [hovered, setHovered] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  if (!points.length) return <p className="text-xs text-gray-500">{empty}</p>;
  const max = Math.max(1, ...points.map(p => p.value));
  const shown = hovered !== null ? points[hovered] : null;
  return <div>
    <div className="mb-1 text-right text-xs text-gray-300 tabular-nums" aria-live="polite">{shown ? shown.title : `Highest: ${points.reduce((a, b) => (b.value > a.value ? b : a)).title}`}</div>
    <div className="flex h-32 items-end border-b border-gray-600" role="img" aria-label={`${label}. Press Show the numbers for the table.`} onPointerLeave={() => setHovered(null)}>
      {points.map((p, i) => <div key={`${p.label}-${i}`} className="flex h-full flex-1 items-end px-[1px]" tabIndex={0} title={p.title}
        onPointerEnter={() => setHovered(i)} onFocus={() => setHovered(i)} onBlur={() => setHovered(null)} onClick={() => setHovered(i)}>
        <span className="block w-full rounded-t" style={{ height: `${p.value ? Math.max(1.5, p.value / max * 100) : 0}%`, background: hovered === i ? '#93c5fd' : '#3b82f6' }} />
      </div>)}
    </div>
    <div className="mt-1 flex justify-between text-[11px] text-gray-400"><span>{points[0].label}</span><span>{points[points.length - 1].label}</span></div>
    <Button type="button" variant="outline" size="sm" className="mt-2" aria-expanded={table} onClick={() => setTable(t => !t)}>{table ? 'Hide the numbers' : 'Show the numbers'}</Button>
    {table && <table className="mt-2 w-full text-xs tabular-nums"><tbody>{[...points].reverse().map((p, i) => <tr key={i} className="border-t border-gray-800"><td className="py-1">{p.label}</td><td className="py-1 text-right">{p.title}</td></tr>)}</tbody></table>}
  </div>;
};
/** Horizontal bars for "top" lists (buttons, areas). */
const HBars = ({ rows, unit = '' }: { rows: { name: string; value: number; note?: string }[]; unit?: string }) => {
  if (!rows.length) return <p className="text-xs text-gray-500">Nothing yet.</p>;
  const max = Math.max(1, ...rows.map(r => r.value));
  return <ul className="space-y-1 text-xs">{rows.map(r => <li key={r.name}>
    <div className="flex justify-between gap-2"><span className="truncate" title={r.name}>{r.name}</span><span className="tabular-nums text-gray-300">{num(r.value)}{unit}{r.note ? ` · ${r.note}` : ''}</span></div>
    <div className="h-1.5 rounded bg-gray-800"><div className="h-1.5 rounded bg-blue-500" style={{ width: `${r.value / max * 100}%` }} /></div>
  </li>)}</ul>;
};

type Pick = (rows: { key: string; n: number; total: number; max: number }[]) => number;
const sumN: Pick = rows => rows.reduce((a, r) => a + r.n, 0);
/** A day-by-day (last 30 days) or month-by-month chart of one metric, with a switch. */
const History = ({ hist, pick, format, label, keys }: { hist?: Hist; pick: Pick; format: (n: number) => string; label: string; keys?: string[] }) => {
  const [months, setMonths] = useState(false);
  const points = useMemo(() => {
    if (!hist) return [];
    const filter = <R extends { key: string }>(rows: R[]) => (keys ? rows.filter(r => keys.includes(r.key)) : rows);
    if (months) {
      const by = new Map<string, Hist['monthly']>();
      for (const r of filter(hist.monthly)) (by.get(r.month) || by.set(r.month, []).get(r.month)!).push(r);
      return [...by].sort((a, b) => a[0].localeCompare(b[0])).map(([m, rows]) => { const v = pick(rows); return { label: monthLabel(m), value: v, title: `${monthLabel(m)}: ${format(v)}` }; });
    }
    const by = new Map<string, Hist['daily']>();
    for (const r of filter(hist.daily)) (by.get(r.day) || by.set(r.day, []).get(r.day)!).push(r);
    const out: Point[] = [];
    for (let i = 29; i >= 0; i--) {
      const day = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
      const rows = by.get(day);
      const v = rows ? pick(rows) : 0;
      out.push({ label: dayLabel(day), value: v, title: `${dayLabel(day)}: ${rows ? format(v) : 'nothing'}` });
    }
    return out.some(p => p.value) ? out : [];
  }, [hist, pick, format, months, keys]);
  return <div>
    <div className="mb-1 flex gap-1" role="group" aria-label={`${label}: days or months`}>
      <Button type="button" size="sm" variant={months ? 'outline' : 'default'} onClick={() => setMonths(false)}>Last 30 days</Button>
      <Button type="button" size="sm" variant={months ? 'default' : 'outline'} onClick={() => setMonths(true)}>Month by month</Button>
    </div>
    <Bars points={points} label={label} empty={months ? 'No months measured yet: the first month fills in as days go by.' : 'Nothing measured in the last 30 days yet.'} />
  </div>;
};

// ================= Page 2: endpoints + uptime + tester =================
type EndpointRow = { method: string; path: string; calls: number; errors5xx: number; rejected4xx: number; avgMs: number | null; maxMs: number | null; lastTs: number | null; lastStatus: number | null };
type Alert = { id: number; target: string; opened_ts: number; last_ts: number; closed_ts: number | null; fails: number; message: string | null; mail_open: string | null; mail_closed: string | null };
type Check = { target: string; ts: number; ok: number | boolean; status: number | null; ms: number; note: string | null; uptime?: number | null; avgMs?: number | null };
const statusLevel = (s: number | null) => (s === null ? 'none' : s >= 500 ? 'bad' : s >= 400 ? 'warn' : 'ok');
const QUICK_PAGES = ['/', '/shop/', '/cart/', '/?rest_route=/', '/api/feed/world?limit=1', '/api/auth/me', '/pantry-api/api/pantries/1'];

const Tester = ({ preset }: { preset: { method: string; path: string } | null }) => {
  const [method, setMethod] = useState('GET');
  const [target, setTarget] = useState('/api/feed/world?limit=1');
  const [body, setBody] = useState('');
  const [result, setResult] = useState<{ status: number; ms: number; type: string; text: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (preset) { setMethod(preset.method); setTarget(preset.path); setResult(null); } }, [preset]);
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(''); setResult(null);
    if (!target.startsWith('/')) { setError('Only addresses on this site (starting with /) can be tested.'); return; }
    if (/\/:[a-zA-Z]/.test(target)) { setError('Replace the :parts of the address with real values first (for example :id → 5).'); return; }
    if (method !== 'GET' && !confirm(`Send a real ${method} to ${target}? It acts as YOU (the admin) and can change or delete data.`)) return;
    let payload: string | undefined;
    if (method !== 'GET' && body.trim()) { try { payload = JSON.stringify(JSON.parse(body)); } catch { setError('The body is not valid JSON.'); return; } }
    setBusy(true);
    const started = performance.now();
    try {
      const response = await fetch(target, { method, credentials: 'include', cache: 'no-store', redirect: 'manual', headers: payload ? { 'Content-Type': 'application/json' } : undefined, body: payload });
      const text = await response.text();
      setResult({ status: response.status || 0, ms: Math.round(performance.now() - started), type: response.headers.get('content-type') || '', text: text.slice(0, 3000) });
    } catch (e) {
      setError(`No answer: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setBusy(false); }
  };
  return <form onSubmit={send} className="space-y-2">
    <div className="flex flex-wrap gap-2">
      <select aria-label="Method" value={method} onChange={e => setMethod(e.target.value)} className="rounded border bg-gray-900 p-1 text-sm">{['GET', 'POST', 'PUT', 'DELETE'].map(m => <option key={m}>{m}</option>)}</select>
      <input aria-label="Address to test" value={target} onChange={e => setTarget(e.target.value)} className="min-w-0 flex-1 rounded border bg-gray-900 p-1 font-mono text-sm" />
      <Button type="submit" size="sm" disabled={busy}>{busy ? 'Sending…' : 'Send'}</Button>
    </div>
    <div className="flex flex-wrap gap-1">{QUICK_PAGES.map(p => <Button key={p} type="button" size="sm" variant="outline" className="h-6 px-2 font-mono text-[11px]" onClick={() => { setMethod('GET'); setTarget(p); }}>{p}</Button>)}</div>
    {method !== 'GET' && <textarea aria-label="JSON body" value={body} onChange={e => setBody(e.target.value)} rows={3} placeholder='{"example": 1}' className="w-full rounded border bg-gray-900 p-1 font-mono text-xs" />}
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    {result && <div className="rounded bg-gray-900 p-2 text-xs">
      <p><Status level={result.status === 0 ? 'warn' : statusLevel(result.status)} text={result.status === 0 ? 'Redirect (not followed)' : `${result.status}`} /> · {ms(result.ms)} · {result.type || 'no type'}</p>
      <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all">{result.text || '(empty answer)'}</pre>
    </div>}
  </form>;
};

const EndpointsPage = () => {
  const topAdmin = useTopAdmin();
  const { data, error, reload } = useMonitor<{ endpoints: EndpointRow[]; totals: { day: { n: number; e5: number; e4: number }; week: { n: number; e5: number } }; checks: Check[]; history: Hist; alerts: Alert[]; openAlerts: number }>('endpoints');
  const [filter, setFilter] = useState('');
  const [preset, setPreset] = useState<{ method: string; path: string } | null>(null);
  const [checking, setChecking] = useState(false);
  const checkNow = async () => { setChecking(true); try { await getJson('/api/monitor/check-now', { method: 'POST' }); await reload(); } finally { setChecking(false); } };
  if (!data) return <><Problem error={error} />{!error && <Loading />}</>;
  const rate = (e: number, n: number) => (n ? `${num(e / n * 100, 2)} %` : '–');
  const rows = data.endpoints.filter(e => `${e.method} ${e.path}`.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) => b.errors5xx - a.errors5xx || b.calls - a.calls);
  return <>
    <Tiles>
      <Tile label="API requests, last 24 h" value={num(data.totals.day.n)} />
      <Tile label="Server errors (5xx), 24 h" value={num(data.totals.day.e5 || 0)} sub={`error rate ${rate(data.totals.day.e5 || 0, data.totals.day.n)}`} />
      <Tile label="Refused (4xx), 24 h" value={num(data.totals.day.e4 || 0)} sub="logged out, not allowed, not found" />
      <Tile label="Error rate, 7 days" value={rate(data.totals.week.e5 || 0, data.totals.week.n)} sub={`${num(data.totals.week.n)} requests`} />
    </Tiles>
    <Card title="Is the website up? (checked every 5 minutes)" right={topAdmin ? <Button size="sm" variant="outline" disabled={checking} onClick={() => void checkNow()}>{checking ? 'Checking…' : 'Check now'}</Button> : undefined}>
      {!data.checks.length ? <p className="text-xs text-gray-500">The first check runs 30 seconds after the API starts.</p> :
        <table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">What</th><th>Now</th><th className="text-right">Answer</th><th className="text-right">Time</th><th className="text-right">Up, 24 h</th></tr></thead>
          <tbody>{data.checks.map(c => <tr key={c.target} className="border-t border-gray-800" title={c.note || ''}>
            <td className="py-1">{c.target}</td><td><Status level={c.ok ? 'ok' : 'bad'} text={c.ok ? 'Up' : 'Down'} /></td>
            <td className="text-right">{c.target === 'SSL certificate' ? (c.note || '–') : c.status ?? (c.note || '–')}</td><td className="text-right">{ms(c.ms)}</td><td className="text-right">{c.uptime === null || c.uptime === undefined ? '–' : `${num(c.uptime, 1)} %`}</td>
          </tr>)}</tbody></table>}
    </Card>
    <Card title={`Alerts (a check that failed twice in a row)${data.openAlerts ? ` · ${data.openAlerts} open` : ''}`}>
      {!data.alerts?.length ? <p className="text-xs text-gray-500"><Status level="ok" text="No alerts" /> — nothing has failed twice in a row.</p> :
        <table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">What</th><th>State</th><th>Started</th><th>Ended</th><th>Email</th></tr></thead>
          <tbody>{data.alerts.map(a => <tr key={a.id} className="border-t border-gray-800" title={a.message || ''}>
            <td className="py-1">{a.target}<div className="text-[11px] text-gray-500">{a.message}</div></td>
            <td><Status level={a.closed_ts ? 'ok' : 'bad'} text={a.closed_ts ? 'Fixed' : `Open (${a.fails} fails)`} /></td>
            <td>{when(a.opened_ts)}</td><td>{a.closed_ts ? when(a.closed_ts) : '–'}</td>
            <td className="text-gray-400">{a.mail_open || 'sending…'}{a.mail_closed ? ` · then ${a.mail_closed}` : ''}</td>
          </tr>)}</tbody></table>}
      <p className="mt-1 text-[11px] text-gray-500">Each alert is emailed by WordPress to its admin address (WordPress → Settings → General), once when it starts and once when it is fixed. The Traffic button shows a red dot while one is open.</p>
    </Card>
    <Card title="API requests per day"><History hist={data.history} pick={sumN} format={n => `${num(n)} requests`} label="API requests per day" /></Card>
    <Card title="Server errors (5xx) per day"><History hist={data.history} keys={['5xx']} pick={sumN} format={n => `${num(n)} errors`} label="Server errors per day" /></Card>
    <Card title="Test an endpoint or page" right={<span className="text-xs text-gray-400">Sent from your browser, as you</span>}><Tester preset={preset} /></Card>
    <Card title={`All endpoints (${data.endpoints.length})`} right={<input aria-label="Filter endpoints" placeholder="Filter…" value={filter} onChange={e => setFilter(e.target.value)} className="rounded border bg-gray-900 p-1 text-xs" />}>
      <div className="max-h-96 overflow-auto"><table className="w-full text-xs tabular-nums">
        <thead className="sticky top-0 bg-black"><tr className="text-left text-gray-400"><th className="py-1">Endpoint</th><th className="text-right">Calls 24 h</th><th className="text-right">5xx</th><th className="text-right">4xx</th><th className="text-right">Avg</th><th className="text-right">Last answer</th></tr></thead>
        <tbody>{rows.map(e => <tr key={`${e.method} ${e.path}`} className="cursor-pointer border-t border-gray-800 hover:bg-gray-900" onClick={() => setPreset({ method: e.method, path: e.path })} title="Click to put it in the tester">
          <td className="py-1 font-mono"><span className="text-gray-400">{e.method}</span> {e.path}</td><td className="text-right">{num(e.calls)}</td>
          <td className="text-right">{e.errors5xx ? <Status level="bad" text={num(e.errors5xx)} /> : '0'}</td><td className="text-right">{num(e.rejected4xx)}</td>
          <td className="text-right">{ms(e.avgMs)}</td><td className="text-right">{e.lastStatus === null ? <span className="text-gray-500">not called yet</span> : <Status level={statusLevel(e.lastStatus)} text={String(e.lastStatus)} />}</td>
        </tr>)}</tbody>
      </table></div>
    </Card>
    <Notes items={[
      'Every check should say ✓ Up. A check that is Down for more than one 5-minute round means that part of the site is not reachable: open the Errors page for the reason.',
      'The error rate (5xx) should stay under 0.1 %. 4xx answers are normal (logged-out visitors, wrong passwords, things that do not exist); a sudden jump in 4xx on the log-in endpoint can mean someone is guessing passwords.',
      'An endpoint whose average climbs above ~300 ms is worth a look on the Speed page.',
      'The SSL certificate should always have more than 14 days left; it renews by itself, so if it gets close something is wrong with the renewal.',
      'The tester acts as you (the admin). GET only reads; POST / PUT / DELETE really change things.',
      'An open alert means a check failed twice in a row (5+ minutes). If the alert email says "not emailed", WordPress could not send mail: see Store + email.',
    ]} />
  </>;
};

// ================= Page 3: errors + the logs database =================
type ErrorGroup = { fingerprint: string; source: string; route: string | null; status: number | null; n: number; first: number; last: number; unseen: number; message: string; detail: string | null };
type LogsInfo = { file: string; db: number; wal: number; tables: { name: string; rows: number; oldest: number | null; keep: string }[]; lastCleanup: { ts: number; deleted: Record<string, number> } | null };
const SOURCES: [string, string][] = [['', 'All'], ['api', 'API (5xx)'], ['server', 'Server'], ['browser', 'Browsers'], ['check', 'Site checks'], ['crash', 'Crashes'], ['database', 'Database']];
const ErrorsPage = () => {
  const topAdmin = useTopAdmin();
  const [source, setSource] = useState('');
  const [days, setDays] = useState(7);
  const [search, setSearch] = useState('');
  const [data, setData] = useState<{ groups: ErrorGroup[]; logs: LogsInfo; history: Hist } | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => getJson<{ groups: ErrorGroup[]; logs: LogsInfo; history: Hist }>(`/api/monitor/errors?days=${days}&source=${source}&q=${encodeURIComponent(search)}`).then(setData).catch((e: Error) => setError(e.message)), [days, source, search]);
  useEffect(() => { const t = setTimeout(() => void load(), 250); return () => clearTimeout(t); }, [load]);
  const seen = async (fingerprint: string) => { await getJson('/api/monitor/errors/seen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fingerprint }) }); await load(); };
  const cleanNow = async () => { if (confirm('Run the clean-up now? Raw logs older than 7 days and errors older than 90 days are deleted (graphs stay).')) { await getJson('/api/monitor/cleanup-now', { method: 'POST' }); await load(); } };
  return <>
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label="Where from" value={source} onChange={e => setSource(e.target.value)} className="rounded border bg-gray-900 p-1 text-sm">{SOURCES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <select aria-label="How far back" value={days} onChange={e => setDays(Number(e.target.value))} className="rounded border bg-gray-900 p-1 text-sm">{[1, 7, 30, 90].map(d => <option key={d} value={d}>Last {d} day{d > 1 ? 's' : ''}</option>)}</select>
      <input aria-label="Search errors" placeholder="Search…" value={search} onChange={e => setSearch(e.target.value)} className="min-w-0 flex-1 rounded border bg-gray-900 p-1 text-sm" />
    </div>
    <Problem error={error} />
    {!data ? !error && <Loading /> : <>
      <Card title={`Errors, grouped (${data.groups.length})`} right={<span className="text-xs text-gray-400">Same message + place = one line</span>}>
        {!data.groups.length ? <p className="text-sm"><Status level="ok" text="No errors in this period." /></p> : <div className="space-y-1">{data.groups.map(g => (
          <details key={g.fingerprint} className={`rounded border p-2 text-xs ${g.unseen ? 'border-red-800' : 'border-gray-800'}`}>
            <summary className="cursor-pointer"><b className="tabular-nums">{num(g.n)}×</b> <span className="rounded bg-gray-800 px-1">{g.source}</span> {g.route || ''} {g.status ? `(${g.status})` : ''} — {g.message}{g.unseen ? <span className="ml-1 text-red-300">· new</span> : ''}</summary>
            <p className="mt-1 text-gray-400">First {when(g.first)} · last {when(g.last)}</p>
            {g.detail && <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded bg-gray-900 p-2">{g.detail}</pre>}
            {topAdmin && g.unseen > 0 && <Button size="sm" variant="outline" className="mt-1" onClick={() => void seen(g.fingerprint)}>Mark as looked at</Button>}
          </details>
        ))}</div>}
      </Card>
      <Card title="Errors per day"><History hist={data.history} pick={sumN} format={n => `${num(n)} errors`} label="Errors per day" /></Card>
      <Card title={`Logs database: ${data.logs.file}`} right={topAdmin ? <Button size="sm" variant="outline" onClick={() => void cleanNow()}>Clean up now</Button> : undefined}>
        <p className="text-xs text-gray-300">{bytes(data.logs.db)} on disk (+ {bytes(data.logs.wal)} waiting to be merged). Its own file, separate from the accounts database.{data.logs.lastCleanup ? ` Last clean-up ${when(data.logs.lastCleanup.ts)}: ${Object.entries(data.logs.lastCleanup.deleted).filter(([, n]) => n).map(([t, n]) => `${num(n)} ${t}`).join(', ') || 'nothing was old enough'}.` : ' The first clean-up runs a minute after start, then every hour.'}</p>
        <table className="mt-2 w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Table</th><th className="text-right">Rows</th><th className="text-right">Oldest</th><th className="text-right">Kept</th></tr></thead>
          <tbody>{data.logs.tables.map(t => <tr key={t.name} className="border-t border-gray-800"><td className="py-1">{t.name}</td><td className="text-right">{num(t.rows)}</td><td className="text-right">{t.oldest ? when(t.oldest) : '–'}</td><td className="text-right">{t.keep}</td></tr>)}</tbody></table>
      </Card>
    </>}
    <Notes items={[
      'Look at new (red-edged) groups first. "API (5xx)" means a visitor got an error answer; its details show what the server printed at that moment.',
      'One error repeating hundreds of times is usually one bug: fix it, then press "Mark as looked at" and see if it comes back.',
      '"Browsers" are errors in visitors\' browsers (a broken script, a picture that would not load in code). A few are normal (old browsers, extensions); a jump after a deploy means the new build broke something.',
      '"Site checks" are the 5-minute checks failing (WordPress, Pantry API, the public site, the certificate).',
      'Raw logs are deleted after 7 days and errors after 90 days automatically. The graphs keep their numbers, so they keep growing month by month. If this database grows past ~1 GB, something is logging far too much.',
    ]} />
  </>;
};

// ================= Page 4: speed =================
const SpeedPage = () => {
  const { data, error } = useMonitor<{ overall: { n: number; p50: number | null; p95: number | null; p99: number | null }; routes: { key: string; n: number; p50: number; p95: number; max: number }[];
    hourly: { hour: number; n: number; p50: number; p95: number }[]; vitals: { name: string; n: number; p50: number; p75: number; p95: number }[];
    slowQueries: { ts: number; db: string; tbl: string; op: string; ms: number; sql: string }[]; slowQueryMs: number; history: Hist; vitalHistory: Hist }>('speed');
  if (!data) return <><Problem error={error} />{!error && <Loading />}</>;
  const avg: Pick = rows => { const n = sumN(rows); return n ? rows.reduce((a, r) => a + r.total, 0) / n : 0; };
  return <>
    <Tiles>
      <Tile label="Typical API answer (median), 24 h" value={ms(data.overall.p50)} />
      <Tile label="Slow answers (95th percentile)" value={ms(data.overall.p95)} sub="1 in 20 requests is slower" />
      <Tile label="Slowest 1 %" value={ms(data.overall.p99)} />
      <Tile label="Requests measured" value={num(data.overall.n)} />
    </Tiles>
    <Card title="Slow answers (95th percentile) per hour, last 24 h">
      <Bars label="95th percentile per hour" points={data.hourly.map(h => ({ label: new Date(h.hour).toLocaleTimeString(undefined, { hour: 'numeric' }), value: h.p95, title: `${new Date(h.hour).toLocaleString(undefined, { weekday: 'short', hour: 'numeric' })}: ${ms(h.p95)} (${num(h.n)} requests)` }))} />
    </Card>
    <Card title="Average API answer time per day"><History hist={data.history} pick={avg} format={n => ms(n)} label="Average API answer time per day" /></Card>
    <Card title="Slowest endpoints, last 24 h">
      <div className="max-h-80 overflow-auto"><table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Endpoint</th><th className="text-right">Calls</th><th className="text-right">Median</th><th className="text-right">95th %</th><th className="text-right">Slowest</th></tr></thead>
        <tbody>{data.routes.map(r => <tr key={r.key} className="border-t border-gray-800"><td className="py-1 font-mono">{r.key}</td><td className="text-right">{num(r.n)}</td><td className="text-right">{ms(r.p50)}</td><td className="text-right">{r.p95 > 1000 ? <Status level="bad" text={ms(r.p95)} /> : r.p95 > 300 ? <Status level="warn" text={ms(r.p95)} /> : ms(r.p95)}</td><td className="text-right">{ms(r.max)}</td></tr>)}</tbody></table></div>
    </Card>
    <Card title="How fast the page loads for visitors (last 7 days)">
      {!data.vitals.length ? <p className="text-xs text-gray-500">Nothing yet: browsers send this after their first visit with the new build.</p> :
        <table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Measure</th><th className="text-right">Visits</th><th className="text-right">Typical</th><th className="text-right">3 in 4 faster than</th><th className="text-right">Slow visits (95th %)</th></tr></thead>
          <tbody>{data.vitals.map(v => <tr key={v.name} className="border-t border-gray-800"><td className="py-1">{v.name}</td><td className="text-right">{num(v.n)}</td><td className="text-right">{ms(v.p50)}</td><td className="text-right">{ms(v.p75)}</td><td className="text-right">{ms(v.p95)}</td></tr>)}</tbody></table>}
      <div className="mt-2"><History hist={data.vitalHistory} keys={['Largest paint']} pick={avg} format={n => ms(n)} label="Largest paint, average per day" /></div>
    </Card>
    <Card title={`Slow database queries (${data.slowQueryMs} ms or more)`}>
      {!data.slowQueries.length ? <p className="text-sm"><Status level="ok" text="None recently." /></p> :
        <div className="max-h-60 space-y-1 overflow-auto text-xs">{data.slowQueries.map((q, i) => <details key={i} className="rounded border border-gray-800 p-1"><summary className="cursor-pointer tabular-nums">{when(q.ts)} · {ms(q.ms)} · {q.db}.{q.tbl} ({q.op})</summary><pre className="whitespace-pre-wrap break-all text-gray-300">{q.sql}</pre></details>)}</div>}
    </Card>
    <Notes items={[
      'Median under ~100 ms and 95th percentile under ~500 ms feels instant. A 95th percentile over 1 s means 1 in 20 clicks feels slow.',
      'For the page itself: "Largest paint" under 2.5 s is good, over 4 s is poor (Google\'s guide). Phones are usually slower than computers.',
      'An endpoint that is slow every time usually needs a database index or a smaller answer; slow only at some hours usually means the server is busy then (see Servers).',
      'Slow queries list the database table: the same table showing up again and again is the one to index or trim.',
    ]} />
  </>;
};

// ================= Page 5: clicks + time on page =================
const UsagePage = () => {
  const { data, error } = useMonitor<{ clicks: { name: string; n: number }[]; clicksDay: { name: string; n: number }[]; areas: { area: string; n: number }[]; devices: { device: string; n: number }[];
    online: number; lengths: { label: string; n: number }[]; views: { name: string; n: number; avg: number; total: number }[]; history: { clicks: Hist; sessions: Hist; views: Hist } }>('usage');
  if (!data) return <><Problem error={error} />{!error && <Loading />}</>;
  const visits = data.devices.reduce((a, d) => a + d.n, 0);
  return <>
    <Tiles>
      <Tile label="Visitors on the site now" value={num(data.online)} sub="active in the last 5 minutes" />
      <Tile label="Visits, last 7 days" value={num(visits)} sub="a visit = one browser tab" />
      {['phone', 'desktop'].map(d => <Tile key={d} label={d === 'phone' ? 'On phones' : 'On computers'} value={num(data.devices.find(x => x.device === d)?.n || 0)} sub={visits ? `${num((data.devices.find(x => x.device === d)?.n || 0) / visits * 100)} % of visits` : undefined} />)}
    </Tiles>
    <Card title="Most-clicked buttons, last 7 days"><HBars rows={data.clicks.map(c => ({ name: c.name, value: c.n }))} /></Card>
    <Card title="Where people click (which window), last 7 days"><HBars rows={data.areas.map(a => ({ name: a.area, value: a.n }))} /></Card>
    <Card title="Time on each page / window, last 7 days">
      {!data.views.length ? <p className="text-xs text-gray-500">Nothing yet.</p> : <table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Page or window</th><th className="text-right">Times opened</th><th className="text-right">Average stay</th><th className="text-right">Total</th></tr></thead>
        <tbody>{data.views.map(v => <tr key={v.name} className="border-t border-gray-800"><td className="py-1">{v.name}</td><td className="text-right">{num(v.n)}</td><td className="text-right">{num(v.avg, 1)} s</td><td className="text-right">{num(v.total, 1)} min</td></tr>)}</tbody></table>}
    </Card>
    <Card title="How long a visit lasts, last 7 days"><HBars rows={data.lengths.map(l => ({ name: l.label, value: l.n }))} unit=" visits" /></Card>
    <Card title="Clicks per day"><History hist={data.history.clicks} pick={sumN} format={n => `${num(n)} clicks`} label="Clicks per day" /></Card>
    <Card title="Visits per day"><History hist={data.history.sessions} pick={sumN} format={n => `${num(n)} visits`} label="Visits per day" /></Card>
    <Card title="Today's top buttons"><HBars rows={data.clicksDay.map(c => ({ name: c.name, value: c.n }))} /></Card>
    <Notes items={[
      'Counted without accounts or addresses: one random id per browser tab, deleted after 7 days. Browsers that ask not to be tracked send nothing.',
      'Buttons near the top of "Most-clicked" are what members love; features nobody clicks may be hard to find or not needed.',
      'A window people open but leave within a few seconds may be confusing or slow to load (compare with the Speed page).',
      'Watch the phone share: if most visits are on phones, phone layout fixes matter most.',
    ]} />
  </>;
};

// ================= Page 6: databases =================
type DbFile = { name: string; bytes: number; walBytes: number; pingMs?: number; pageSize?: number; pageCount?: number; freePages?: number; journal?: string; tables?: { name: string; rows: number; bytes: number | null }[]; error?: string };
type WpHealth = { database: { pingMs: number; bytes: number; tableCount: number; tables: { name: string; row_estimate: string; bytes: string }[]; version: string; status: Record<string, number>; maxConnections: number };
  php: { version: string; memoryLimit: string; peakMemory: number }; wordpress: { version: string; woocommerce: string | null } };
function useWpHealth() {
  const [wp, setWp] = useState<WpHealth | null>(null);
  const [wpError, setWpError] = useState('');
  useEffect(() => { getJson<WpHealth>('/?rest_route=/uminion/v1/health').then(setWp).catch((e: Error) => setWpError(e.message)); }, []);
  return { wp, wpError };
}
type Backups = { folders: { folder: string; exists: boolean; files: number; newest: { name: string; ts: number; bytes: number } | null }[]; marks: { ts: number; note: string | null }[]; newestTs: number | null; ageDays: number | null };
const BackupsCard = ({ initial }: { initial: Backups }) => {
  const topAdmin = useTopAdmin();
  const [b, setB] = useState(initial);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const mark = async () => {
    setBusy(true);
    try { setB(await getJson<Backups>('/api/monitor/backups/mark', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note }) })); setNote(''); } finally { setBusy(false); }
  };
  const level = b.ageDays === null ? 'bad' : b.ageDays > 7 ? 'bad' : b.ageDays > 2 ? 'warn' : 'ok';
  return <Card title="How fresh is the last backup?">
    <p className="text-sm"><Status level={level} text={b.ageDays === null ? 'No backup known' : b.ageDays === 0 ? 'Today' : `${b.ageDays} day${b.ageDays === 1 ? '' : 's'} old`} />{b.newestTs ? <span className="text-xs text-gray-400"> · newest: {when(b.newestTs)}</span> : null}</p>
    <ul className="mt-1 space-y-0.5 text-xs text-gray-300">
      {b.folders.map(f => <li key={f.folder}>{f.folder}: {!f.exists ? 'folder not there' : f.newest ? <>newest file {when(f.newest.ts)} ({bytes(f.newest.bytes)}, {num(f.files)} files)</> : 'empty'}</li>)}
      {b.marks.slice(0, 3).map(m => <li key={m.ts}>Recorded by you: {when(m.ts)}{m.note ? ` — ${m.note}` : ''}</li>)}
    </ul>
    {topAdmin && <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={e => { e.preventDefault(); void mark(); }}>
      <input aria-label="Backup note" placeholder="Note (optional), e.g. full VPS backup, downloaded" value={note} maxLength={200} onChange={e => setNote(e.target.value)} className="min-w-0 flex-1 rounded border bg-gray-900 p-1 text-xs text-white" />
      <Button type="submit" size="sm" variant="outline" disabled={busy}>{busy ? 'Saving…' : 'I made a backup today'}</Button>
    </form>}
    <p className="mt-1 text-[11px] text-gray-500">Backups on the VPS are made by hand today (README section 15), so press the button after each one. Folders mounted into uhub-api and listed in UMINION_BACKUP_DIRS are checked by themselves.</p>
  </Card>;
};
/** 22.056 (Salem): "Make sure the traffic logs also shares with me how much database room there still is." User id 1 only. */
type RoomLeft = { disks: { label: string; path: string; total: number; used: number; free: number; freePercent: number }[]; databases: { name: string; bytes: number }[];
  databasesBytes: number; uploads: { bytes: number | null; countedAt: number | null; folders: { name: string; bytes: number; files: number }[] }; growthPerDay: number; daysOfDisk: number | null; mysqlNote: string };
const RoomLeftCard = () => {
  const { data, error } = useMonitor<RoomLeft>('room-left');
  if (!data) return <Card title="Room left">{error ? <Problem error={error} /> : <Loading />}</Card>;
  return <Card title="Room left">
    <div className="space-y-2" data-room-left>
      {data.disks.map(d => <div key={d.path}>
        <Meter label={d.label} used={d.used} total={d.total} />
        <p className="text-sm" data-room-left-free><b className="text-lg tabular-nums">{bytes(d.free)}</b> free of {bytes(d.total)} ({num(d.freePercent, 1)} % left).</p>
      </div>)}
      <p className="text-sm">{data.daysOfDisk !== null ? <>At today's speed ({bytes(data.growthPerDay)} a day) the room lasts about <b>{num(data.daysOfDisk)} days</b>{data.daysOfDisk < 90 ? ' — plan more room now.' : '.'}</> : 'How fast it fills is shown after 2 days of measuring.'}</p>
      <details className="text-xs"><summary className="cursor-pointer">Databases: {bytes(data.databasesBytes)}</summary>
        <table className="mt-1 w-full tabular-nums"><tbody>{data.databases.map(f => <tr key={f.name} className="border-t border-gray-800"><td className="py-0.5">{f.name}</td><td className="text-right">{bytes(f.bytes)}</td></tr>)}</tbody></table>
        <p className="mt-1 text-gray-400">{data.mysqlNote}</p></details>
      <details className="text-xs"><summary className="cursor-pointer">Uploads (pictures, videos, recordings): {bytes(data.uploads.bytes)}</summary>
        {data.uploads.folders.length ? <table className="mt-1 w-full tabular-nums"><tbody>{data.uploads.folders.map(f => <tr key={f.name} className="border-t border-gray-800"><td className="py-0.5">{f.name}</td><td className="text-right">{num(f.files)} files</td><td className="text-right">{bytes(f.bytes)}</td></tr>)}</tbody></table>
          : <p className="mt-1 text-gray-400">Counted every 6 hours; the first count comes a few minutes after the server starts.</p>}</details>
    </div>
  </Card>;
};
const DatabasesPage = () => {
  const topAdmin = useTopAdmin();
  const userOne = useAuth().user?.id === 1; // 22.056: the Room left card is user id 1's only
  const { data, error } = useMonitor<{ files: DbFile[]; queries: { key: string; n: number; avg: number; max: number }[]; perDatabase: Record<string, number>; disk: { total: number; free: number } | null;
    uploadsBytes: number | null; notTimed: string[]; slowQueries: { ts: number; db: string; tbl: string; op: string; ms: number }[]; history: Hist; queryHistory: Hist; backups: Backups }>('databases');
  const { wp, wpError } = useWpHealth();
  const [checks, setChecks] = useState<Record<string, string>>({});
  const check = async (file: string) => {
    setChecks(c => ({ ...c, [file]: 'Checking…' }));
    try { const r = await getJson<{ ok: boolean; result: string[]; ms: number }>('/api/monitor/databases/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ file }) }); setChecks(c => ({ ...c, [file]: r.ok ? `✓ Healthy (checked in ${ms(r.ms)})` : `✗ Problems: ${r.result.join('; ')}` })); }
    catch (e) { setChecks(c => ({ ...c, [file]: `✗ ${(e as Error).message}` })); }
  };
  if (!data) return <><Problem error={error} />{!error && <Loading />}</>;
  const maxSize: Pick = rows => rows.reduce((a, r) => a + r.max, 0);
  return <>
    {userOne && <RoomLeftCard />}
    <Card title="Disk where the databases and uploads live">
      <Meter label="Disk used" used={data.disk ? data.disk.total - data.disk.free : null} total={data.disk?.total ?? null} />
      <p className="mt-1 text-xs text-gray-400">Uploads folder: {bytes(data.uploadsBytes)} (counted every 6 hours). Databases: {bytes(data.files.reduce((a, f) => a + f.bytes + f.walBytes, 0))}.</p>
    </Card>
    <BackupsCard initial={data.backups} />
    <Card title="SQLite databases (uhub-api)">
      <div className="space-y-2">{data.files.map(f => <details key={f.name} className="rounded border border-gray-800 p-2 text-xs">
        <summary className="cursor-pointer tabular-nums"><b>{f.name}</b> · {bytes(f.bytes)}{f.walBytes ? ` + ${bytes(f.walBytes)} WAL` : ''} · answers in {ms(f.pingMs ?? null)}{f.freePages ? ` · ${bytes((f.freePages || 0) * (f.pageSize || 0))} free inside` : ''}{f.error ? ` · ${f.error}` : ''}</summary>
        {topAdmin && <div className="mt-1 flex flex-wrap items-center gap-2"><Button size="sm" variant="outline" onClick={() => void check(f.name)}>Check health</Button><span>{checks[f.name]}</span></div>}
        {f.tables && <table className="mt-1 w-full tabular-nums"><thead><tr className="text-left text-gray-400"><th>Table</th><th className="text-right">Rows</th><th className="text-right">Size</th></tr></thead>
          <tbody>{f.tables.slice(0, 15).map(t => <tr key={t.name} className="border-t border-gray-800"><td className="py-0.5">{t.name}</td><td className="text-right">{num(t.rows)}</td><td className="text-right">{t.bytes === null ? '–' : bytes(t.bytes)}</td></tr>)}</tbody></table>}
      </details>)}</div>
    </Card>
    <Card title="Which databases are used (queries, last hour)">
      <HBars rows={Object.entries(data.perDatabase).map(([name, value]) => ({ name, value }))} unit=" queries" />
      <div className="mt-2 max-h-72 overflow-auto"><table className="w-full text-xs tabular-nums"><thead className="sticky top-0 bg-black"><tr className="text-left text-gray-400"><th className="py-1">database.table.kind</th><th className="text-right">Queries</th><th className="text-right">Average</th><th className="text-right">Slowest</th></tr></thead>
        <tbody>{data.queries.map(q => <tr key={q.key} className="border-t border-gray-800"><td className="py-1 font-mono">{q.key}</td><td className="text-right">{num(q.n)}</td><td className="text-right">{ms(q.avg)}</td><td className="text-right">{ms(q.max)}</td></tr>)}</tbody></table></div>
      <p className="mt-1 text-[11px] text-gray-500">Not timed: {data.notTimed.join('; ')}.</p>
    </Card>
    <Card title="Database size per day (all SQLite files)"><History hist={data.history} pick={maxSize} format={n => bytes(n)} label="Database size per day" /></Card>
    <Card title="Database queries per day"><History hist={data.queryHistory} pick={sumN} format={n => `${num(n)} queries`} label="Database queries per day" /></Card>
    <Card title="MySQL (WordPress + WooCommerce)">
      {wpError ? <p className="text-xs text-red-300">{wpError}</p> : !wp ? <p className="text-xs text-gray-500">Loading…</p> : <>
        <Tiles>
          <Tile label="Size" value={bytes(wp.database.bytes)} sub={`${num(wp.database.tableCount)} tables`} />
          <Tile label="Answers in" value={ms(wp.database.pingMs)} />
          <Tile label="Connections" value={`${num(wp.database.status.Threads_connected)} / ${num(wp.database.maxConnections)}`} sub={`most ever: ${num(wp.database.status.Max_used_connections)}`} />
          <Tile label="Slow queries (since start)" value={num(wp.database.status.Slow_queries)} sub={`MySQL ${wp.database.version}`} />
        </Tiles>
        <details className="mt-2 text-xs"><summary className="cursor-pointer">Biggest tables</summary><table className="mt-1 w-full tabular-nums"><tbody>{wp.database.tables.map(t => <tr key={t.name} className="border-t border-gray-800"><td className="py-0.5">{t.name}</td><td className="text-right">~{num(Number(t.row_estimate))} rows</td><td className="text-right">{bytes(Number(t.bytes))}</td></tr>)}</tbody></table></details>
      </>}
    </Card>
    <Notes items={[
      'Disk: keep it under 70 %. Over 85 %, databases can fail to write (SQLite needs free room for its WAL file and clean-ups). Plan a bigger disk when the Growth page says fewer than 90 days are left.',
      'A WAL file that stays large (over ~100 MB) means writes are not being merged back: usually a long-running read. A restart of uhub-api merges it.',
      '"Free inside" is space the database can reuse; it only gives it back to the disk after a VACUUM (do it in a quiet hour, after a backup).',
      '"Check health" runs SQLite\'s quick check (read-only). Anything but ✓ Healthy: take a backup first, then ask for help before changing anything.',
      'Backups: a red mark means more than 7 days without one. Make one before every big change, and keep a copy off the VPS.',
      'SQLite is comfortable up to a few GB and a few hundred writes a second. Past that (see Growth + capacity), move the busiest tables to MySQL/PostgreSQL.',
      'MySQL connections close to the maximum means WordPress is getting more visitors than it can serve at once.',
    ]} />
  </>;
};

// ================= Page 7: servers =================
type Container = { name: string; memoryUsed: number | null; memoryLimit: number | null; rss?: number; cpuPercent: number | null; at: number; error?: string; mysql?: Record<string, number> };
type Sample = { ts: number; cores: number; load1: number; load5: number; load15: number; processCpu: number; containerCpu: number | null; vpsMemTotal: number; vpsMemFree: number; rss: number; heapUsed: number;
  containerMemUsed: number | null; containerMemLimit: number | null; cpuLimit: number | null; loopP99: number; loopMax: number; diskTotal: number | null; diskFree: number | null; sockets: number; inFlight: number };
/** 13.046 (Salem: "which ports they are using"): the port each container listens on. The full list, with where to change each one,
 *  is on the Databases + ports page. */
const CONTAINER_PORTS: Record<string, string> = { 'uhub-api': '4001 (Docker network only)', 'pantry-api': '4000 (Docker network only)', wordpress: '80 inside → 4002 on the VPS', mysql: '3306' };
const ServersPage = () => {
  const { data, error } = useMonitor<{ latest: Sample; series: Sample[]; node: string; uptimeSeconds: number; vpsUptimeSeconds: number; platform: string; cpuModel: string | null;
    history: { cpu: Hist; memory: Hist; load: Hist; disk: Hist; loop: Hist; containerMem: Hist; containerCpu: Hist; mysql: Hist }; containers: Container[] }>('servers');
  const { wp } = useWpHealth();
  if (!data) return <><Problem error={error} />{!error && <Loading />}</>;
  const l = data.latest;
  const avg: Pick = rows => { const n = sumN(rows); return n ? rows.reduce((a, r) => a + r.total, 0) / n : 0; };
  const loadPct = l.load1 / Math.max(1, l.cores) * 100;
  const timeLabel = (ts: number) => new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return <>
    <Tiles>
      <Tile label="API CPU (of one core)" value={<Status level={l.processCpu > 70 ? 'bad' : l.processCpu > 50 ? 'warn' : 'ok'} text={`${num(l.processCpu, 1)} %`} />} sub="Node uses one core" />
      <Tile label="Whole VPS load" value={<Status level={loadPct > 100 ? 'bad' : loadPct > 70 ? 'warn' : 'ok'} text={num(l.load1, 2)} />} sub={`${l.cores} cores · ${num(loadPct)} % busy`} />
      <Tile label="Event-loop delay (p99)" value={<Status level={l.loopP99 > 100 ? 'bad' : l.loopP99 > 50 ? 'warn' : 'ok'} text={ms(l.loopP99)} />} sub="how long requests wait their turn" />
      <Tile label="Running for" value={duration(data.uptimeSeconds)} sub={`VPS: ${duration(data.vpsUptimeSeconds)}`} />
    </Tiles>
    <Card title="Memory and disk">
      <div className="space-y-2">
        <Meter label="Whole VPS memory" used={l.vpsMemTotal - l.vpsMemFree} total={l.vpsMemTotal} warnAt={80} badAt={90} />
        {l.containerMemLimit && <Meter label="uhub-api container (its limit)" used={l.containerMemUsed} total={l.containerMemLimit} />}
        <p className="text-xs text-gray-400">uhub-api uses {bytes(l.rss)} ({bytes(l.heapUsed)} of it for JavaScript data).{l.containerMemLimit ? '' : ' The container has no memory limit, so it can use the whole VPS.'}</p>
        <Meter label="Disk" used={l.diskTotal !== null && l.diskFree !== null ? l.diskTotal - l.diskFree : null} total={l.diskTotal} />
      </div>
    </Card>
    <Card title="Each container (every 5 minutes)">
      <table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Container</th><th className="text-right">Memory</th><th className="text-right">CPU</th><th>Port</th><th>State</th></tr></thead>
        <tbody>
          <tr className="border-t border-gray-800"><td className="py-1">uhub-api</td><td className="text-right">{bytes(l.containerMemUsed ?? l.rss)}{l.containerMemLimit ? ` of ${bytes(l.containerMemLimit)}` : ''}</td><td className="text-right">{num(l.containerCpu ?? l.processCpu, 1)} %</td><td>{CONTAINER_PORTS['uhub-api']}</td><td><Status level="ok" text="Running" /></td></tr>
          {data.containers.map(c => <tr key={c.name} className="border-t border-gray-800" title={c.error || ''}>
            <td className="py-1">{c.name === 'wordpress' ? 'wordpress (+ PHP)' : c.name}</td>
            <td className="text-right">{bytes(c.memoryUsed ?? c.rss ?? null)}{c.memoryLimit ? ` of ${bytes(c.memoryLimit)}` : ''}</td>
            <td className="text-right">{c.cpuPercent === null ? '–' : `${num(c.cpuPercent, 1)} %`}</td>
            <td>{CONTAINER_PORTS[c.name] || '–'}</td>
            <td>{c.error ? <Status level="bad" text={c.error} /> : <Status level="ok" text={`Read ${when(c.at)}`} />}</td>
          </tr>)}
          {(() => { const m = data.containers.find(c => c.mysql)?.mysql; return m ? <tr className="border-t border-gray-800"><td className="py-1">mysql (via WordPress)</td><td className="text-right">{bytes(m.Innodb_buffer_pool_bytes_data)} data in its {bytes(m.bufferPoolSize)} cache</td><td className="text-right">{num(m.Threads_running)} busy</td><td>{CONTAINER_PORTS.mysql}</td><td>{num(m.Threads_connected)} connections</td></tr> : null; })()}
        </tbody></table>
      <p className="mt-1 text-[11px] text-gray-500">CPU is percent of one core. Each container reports its own numbers over the Docker network (Docker's own statistics are not read: that would need the Docker socket, which is unsafe). MySQL only shows what it tells WordPress.{data.containers.length ? '' : ' The first reading comes 20 seconds after uhub-api starts.'}</p>
    </Card>
    <Card title="Memory per container per day"><History hist={data.history.containerMem} pick={rows => rows.reduce((a, r) => a + r.max, 0)} format={n => bytes(n)} label="Highest memory of the other containers per day" /></Card>
    <Card title="API CPU, last 24 h (every 5 minutes)"><Bars label="API CPU percent" points={data.series.map(s => ({ label: timeLabel(s.ts), value: s.processCpu, title: `${timeLabel(s.ts)}: ${num(s.processCpu, 1)} %` }))} /></Card>
    <Card title="API memory, last 24 h"><Bars label="API memory" points={data.series.map(s => ({ label: timeLabel(s.ts), value: s.rss, title: `${timeLabel(s.ts)}: ${bytes(s.rss)}` }))} /></Card>
    <Card title="Average API CPU per day"><History hist={data.history.cpu} pick={avg} format={n => `${num(n, 1)} %`} label="Average API CPU per day" /></Card>
    <Card title="Highest VPS load per day"><History hist={data.history.load} pick={rows => Math.max(0, ...rows.map(r => r.max))} format={n => num(n, 2)} label="Highest VPS load per day" /></Card>
    <Card title="Disk used per day"><History hist={data.history.disk} keys={['used']} pick={rows => Math.max(0, ...rows.map(r => r.max))} format={n => bytes(n)} label="Disk used per day" /></Card>
    <Card title="About the servers">
      <ul className="space-y-1 text-xs text-gray-300">
        <li>uhub-api: Node {data.node} on {data.platform}{data.cpuModel ? ` · ${data.cpuModel}` : ''}{l.cpuLimit ? ` · limited to ${l.cpuLimit} cores` : ''}</li>
        {wp && <li>WordPress {wp.wordpress.version}{wp.wordpress.woocommerce ? ` · WooCommerce ${wp.wordpress.woocommerce}` : ''} · PHP {wp.php.version} (memory limit {wp.php.memoryLimit}, this request used {bytes(wp.php.peakMemory)})</li>}
        <li>The VPS numbers (load, memory, disk) are the whole machine, shared by every container: WordPress, MySQL, uhub-api, Pantry API. Each container's own numbers are in the table above (13.045).</li>
      </ul>
    </Card>
    <Notes items={[
      'API CPU staying above ~70 % of its one core at busy times: it is time to scale (a second uhub-api copy, or faster cores).',
      'VPS load above the number of cores for long periods means everything is waiting for CPU: a bigger VPS (more cores) is next.',
      'Memory above ~85 % of the VPS: the system may start killing programs. Add RAM before that.',
      'Event-loop delay over ~100 ms means the API is busy doing something heavy and every visitor waits; it shows up before CPU looks full.',
      'Memory that only ever climbs day after day (never drops back) is a leak: restart uhub-api and tell the developer.',
    ]} />
  </>;
};

// ================= Page 8: connections =================
const ConnectionsPage = () => {
  const { data, error } = useMonitor<{ sockets: number; signedInSockets: number; inFlight: number; chatRooms: Record<string, number>; perMinute: { minute: number; requests: number; errors: number }[];
    onlineVisitors: number; onlineByDevice: Record<string, number>; checks: Check[]; history: { sockets: Hist; sessions: Hist } }>('connections');
  if (!data) return <><Problem error={error} />{!error && <Loading />}</>;
  const rooms = Object.entries(data.chatRooms).sort((a, b) => b[1] - a[1]);
  return <>
    <Tiles>
      <Tile label="Live connections now" value={num(data.sockets)} sub={`${num(data.signedInSockets)} signed in`} />
      <Tile label="Visitors active (5 min)" value={num(data.onlineVisitors)} sub={Object.entries(data.onlineByDevice).map(([d, n]) => `${n} ${d}`).join(' · ') || '–'} />
      <Tile label="Requests being answered" value={num(data.inFlight)} />
      <Tile label="People in chat rooms" value={num(rooms.reduce((a, r) => a + r[1], 0))} sub={`${rooms.length} rooms in use`} />
    </Tiles>
    <Card title="Requests per minute, last hour">
      <Bars label="Requests per minute" points={data.perMinute.map(m => ({ label: new Date(m.minute * 60000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }), value: m.requests, title: `${new Date(m.minute * 60000).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}: ${num(m.requests)} requests${m.errors ? `, ${m.errors} errors` : ''}` }))} />
    </Card>
    <Card title="Chat rooms with people in them now">
      {!rooms.length ? <p className="text-xs text-gray-500">Nobody is in a chat room right now.</p> : <HBars rows={rooms.map(([room, n]) => ({ name: room.replace(/^SisterUnion(\d{3})/, '#$1 ').replace('-chatroom-', ' · room '), value: n }))} unit=" connected" />}
    </Card>
    <Card title="Connections to the other services">
      <table className="w-full text-xs tabular-nums"><tbody>{data.checks.map(c => <tr key={c.target} className="border-t border-gray-800"><td className="py-1">{c.target}</td><td><Status level={c.ok ? 'ok' : 'bad'} text={c.ok ? 'Reachable' : 'Not reachable'} /></td><td className="text-right">{ms(c.ms)}</td><td className="text-right text-gray-400">{when(c.ts)}</td></tr>)}</tbody></table>
    </Card>
    <Card title="Most live connections in a day"><History hist={data.history.sockets} pick={rows => Math.max(0, ...rows.map(r => r.max))} format={n => `${num(n)} at once`} label="Most live connections per day" /></Card>
    <Card title="Visits per day"><History hist={data.history.sessions} pick={sumN} format={n => `${num(n)} visits`} label="Visits per day" /></Card>
    <Notes items={[
      'Live connections are open chat, UmiMatch and Friends windows (Socket.IO). Each one costs a little memory; thousands at once is when a second API copy (with sticky sessions) is needed.',
      '"Requests being answered" should be near 0 most of the time. If it stays high, requests are piling up: check Speed and Servers.',
      'A service that is "Not reachable" from here while the website looks fine usually means only that part (e.g. Pantry Finder) is down.',
      'Time on each page is on the Clicks page.',
    ]} />
  </>;
};

// ================= Page 9: growth + capacity =================
type Capacity = { measuredHours: number | null; enoughData: boolean; cpuMsPerRequest: number | null; maxRequestsPerSecond: number | null; requestsPerVisitorMinute: number | null; visitorsAtOnce: number | null;
  sessionsDay: number; peakSockets: number; socketsFit: number; perSocketAssumedKb: number; growthPerDay: number; daysOfDisk: number | null; diskFree: number | null; writesPerSecond: number | null;
  limits: { part: string; used: number | null; unit: string; limit: number; upgrade: string }[]; closest: { part: string; used: number; unit: string; limit: number; upgrade: string } | null;
  areas: { area: string; requestsPerDay: number; avgMs: number | null; shareOfWork: number | null }[] };
const CapacityPage = () => {
  const { data, error } = useMonitor<Capacity>('capacity');
  if (!data) return <><Problem error={error} />{!error && <Loading />}</>;
  return <>
    <Card title="Rough guess: how many people at once">
      {data.visitorsAtOnce ? <p className="text-sm">About <b className="text-2xl tabular-nums">{num(data.visitorsAtOnce)}</b> visitors clicking around at the same time before the API's CPU is full (each visitor makes ~{num(data.requestsPerVisitorMinute, 1)} requests a minute; each request costs ~{num(data.cpuMsPerRequest, 2)} ms of CPU; the API can do ~{num(data.maxRequestsPerSecond)} a second at 70 %).</p>
        : <p className="text-sm text-gray-300">Not enough measured yet for a guess ({num(data.measuredHours, 1)} hours so far). It needs a day with at least 500 API requests and ~30 minutes of visits. Until then, the limits below still apply.</p>}
      <p className="mt-1 text-xs text-gray-400">Live connections: {num(data.peakSockets)} at most today; memory room for ~{num(data.socketsFit)} more (assuming ~{num(data.perSocketAssumedKb)} KB each). Visits in the last 24 h: {num(data.sessionsDay)}.</p>
    </Card>
    <Card title="What fills up first">
      <table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Part</th><th className="text-right">Now</th><th className="text-right">Comfortable up to</th><th>State</th></tr></thead>
        <tbody>{data.limits.map(l => { const r = l.used === null ? null : l.used / l.limit; return <tr key={l.part} className="border-t border-gray-800" title={`When full: ${l.upgrade}`}>
          <td className="py-1">{l.part}</td><td className="text-right">{l.used === null ? '–' : `${num(l.used, 2)} ${l.unit}`}</td><td className="text-right">{num(l.limit)} {l.unit}</td>
          <td className="pl-2"><Status level={r === null ? 'none' : r >= 1 ? 'bad' : r >= 0.7 ? 'warn' : 'ok'} text={r === null ? 'not measured yet' : r >= 1 ? 'upgrade now' : r >= 0.7 ? 'upgrade soon' : 'fine'} /></td>
        </tr>; })}</tbody></table>
      {data.closest && <p className="mt-2 text-sm">Closest to its limit: <b>{data.closest.part}</b>. When it gets there: {data.closest.upgrade}.</p>}
    </Card>
    <Card title="Disk growth">
      <p className="text-sm">{data.growthPerDay > 0 ? <>Databases + uploads grow about <b>{bytes(data.growthPerDay)}</b> a day. {data.daysOfDisk !== null ? <>At that speed the disk is full in about <b>{num(data.daysOfDisk)} days</b>{data.daysOfDisk < 90 ? ' — plan a bigger disk now.' : '.'}</> : ''}</> : 'Not enough days measured yet (it needs at least 2 days).'}</p>
      <p className="text-xs text-gray-400">Free now: {bytes(data.diskFree)}.</p>
    </Card>
    <Card title="Which parts of the site do the most work (last 7 days)">
      {!data.areas.length ? <p className="text-xs text-gray-500">Nothing yet.</p> : <table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Part of the site</th><th className="text-right">Requests a day</th><th className="text-right">Average</th><th className="text-right">Share of the work</th></tr></thead>
        <tbody>{data.areas.map(a => <tr key={a.area} className="border-t border-gray-800"><td className="py-1">{a.area}</td><td className="text-right">{num(a.requestsPerDay)}</td><td className="text-right">{ms(a.avgMs)}</td><td className="text-right">{a.shareOfWork === null ? '–' : `${num(a.shareOfWork, 1)} %`}</td></tr>)}</tbody></table>}
      <p className="mt-1 text-[11px] text-gray-500">The part with the biggest share is the one to make faster (or give its own server) first when the site grows.</p>
    </Card>
    <Card title="How the guess is made">
      <ul className="list-disc space-y-1 pl-4 text-xs text-gray-300">
        <li>Measured: CPU time per API request (minute samples), requests per visitor (anonymous visit times), memory, disk growth (daily sizes), database writes (last hour).</li>
        <li>Assumed: the API runs on one CPU core and should stay under 70 % of it; SQLite handles ~1,000 small writes a second; each live connection costs ~{num(data.perSocketAssumedKb)} KB.</li>
        <li>WordPress (pages, WooCommerce) runs separately on the same VPS: its share shows as the whole-VPS load on the Servers page.</li>
        <li>It is a rough guess for planning, not a promise. Re-check after big changes or busy days.</li>
      </ul>
    </Card>
    <Notes items={[
      '"Upgrade soon" (70 % of a limit) is the moment to plan; "upgrade now" (100 %) means visitors are already waiting.',
      'Usual order on a VPS like this: more RAM → more/faster CPU cores → a second API copy → move the busiest SQLite tables to a database server → pictures to object storage + a CDN.',
      'Before a big announcement or event, compare the expected visitors with the guess at the top; scale up a day before, not during.',
    ]} />
  </>;
};

// ================= Page 10: members + sign-ups (13.045) =================
type Members = { today: { failedLogins: number; logins: number; signups: number; refusedSignups: number; active: number; cameBack: number };
  funnel: { days: number; uhubLoaded: number; openedUhub: number; signedUp: number; cameBack: number }[];
  retention: { days: number; signedUp: number; cameBack: number }[]; history: { login: Hist; signup: Hist; members: Hist } };
const MembersPage = () => {
  const { data, error } = useMonitor<Members>('members');
  const [visits, setVisits] = useState<Record<number, number> | null>(null);
  useEffect(() => {
    getJson<{ periods: { days: number; visitors: number }[] }>('/?rest_route=/uminion/v1/traffic')
      .then(t => setVisits(Object.fromEntries(t.periods.map(p => [p.days, p.visitors])))).catch(() => setVisits({}));
  }, []);
  if (!data) return <><Problem error={error} />{!error && <Loading />}</>;
  const t = data.today;
  const pct = (a: number, b: number) => (b ? `${num(a / b * 100, 1)} %` : '–');
  return <>
    <Tiles>
      <Tile label="Failed log-ins today" value={<Status level={t.failedLogins > 50 ? 'bad' : t.failedLogins > 10 ? 'warn' : 'ok'} text={num(t.failedLogins)} />} sub={`${num(t.logins)} successful`} />
      <Tile label="Sign-ups today" value={num(t.signups)} sub={`${num(t.refusedSignups)} refused (name taken, empty…)`} />
      <Tile label="Members active today" value={num(t.active)} sub="signed in and used the uHub" />
      <Tile label="Came back today" value={num(t.cameBack)} sub="signed up on an earlier day" />
    </Tiles>
    <Card title="Sign-up funnel">
      <table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Step</th>{data.funnel.map(f => <th key={f.days} className="text-right">{f.days === 1 ? 'Today' : `Last ${f.days} days`}</th>)}</tr></thead>
        <tbody>
          <tr className="border-t border-gray-800"><td className="py-1">1. Visited uminion.com (different visitors)</td>{data.funnel.map(f => <td key={f.days} className="text-right">{visits ? num(visits[f.days] ?? null) : '…'}</td>)}</tr>
          <tr className="border-t border-gray-800"><td className="py-1">2. Page with the uHub loaded (visits)</td>{data.funnel.map(f => <td key={f.days} className="text-right">{num(f.uhubLoaded)}</td>)}</tr>
          <tr className="border-t border-gray-800"><td className="py-1">3. Opened the uHub</td>{data.funnel.map(f => <td key={f.days} className="text-right">{num(f.openedUhub)} <span className="text-gray-500">({pct(f.openedUhub, f.uhubLoaded)})</span></td>)}</tr>
          <tr className="border-t border-gray-800"><td className="py-1">4. Signed up</td>{data.funnel.map(f => <td key={f.days} className="text-right">{num(f.signedUp)} <span className="text-gray-500">({pct(f.signedUp, f.openedUhub)})</span></td>)}</tr>
          <tr className="border-t border-gray-800"><td className="py-1">5. Members who came back (per day, added up)</td>{data.funnel.map(f => <td key={f.days} className="text-right">{num(f.cameBack)}</td>)}</tr>
        </tbody></table>
      <p className="mt-1 text-[11px] text-gray-500">Percentages are of the step before. Step 1 is counted by WordPress (robots left out), steps 2–3 by the anonymous page numbers (nothing is sent when the browser asks not to be tracked), steps 4–5 by the uHub API.</p>
    </Card>
    <Card title="How many come back after 1, 7 and 30 days">
      <table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Came back exactly…</th><th className="text-right">Signed up (in the window)</th><th className="text-right">Came back</th><th className="text-right">Share</th></tr></thead>
        <tbody>{data.retention.map(r => <tr key={r.days} className="border-t border-gray-800"><td className="py-1">{r.days} day{r.days === 1 ? '' : 's'} later</td><td className="text-right">{num(r.signedUp)}</td><td className="text-right">{num(r.cameBack)}</td><td className="text-right">{pct(r.cameBack, r.signedUp)}</td></tr>)}</tbody></table>
      <p className="mt-1 text-[11px] text-gray-500">Members who signed up in the 30 days before (N days ago), and how many used the uHub signed in exactly N days after signing up. Counted from 13.045 on (older accounts have no sign-up date), so these fill in over the coming month.</p>
    </Card>
    <Card title="Failed log-ins per day"><History hist={data.history.login} keys={['failed']} pick={sumN} format={n => `${num(n)} failed`} label="Failed log-ins per day" /></Card>
    <Card title="Sign-ups per day"><History hist={data.history.signup} keys={['ok']} pick={sumN} format={n => `${num(n)} sign-ups`} label="Sign-ups per day" /></Card>
    <Card title="Members active per day"><History hist={data.history.members} keys={['active']} pick={sumN} format={n => `${num(n)} members`} label="Members active per day" /></Card>
    <Notes items={[
      'Failed log-ins: a few a day are people mistyping. Dozens or hundreds in a day, or a sudden jump, usually means someone is guessing passwords (Quest 29 adds the lock-out).',
      'The funnel shows where people stop. A big drop between "loaded" and "opened the uHub" means the uHub button is not inviting enough; between "opened" and "signed up", the sign-up itself.',
      'Coming back after 1 day shows first impressions; after 7 and 30 days, whether people make the uHub a habit. Compare months, not single days (small numbers jump around).',
      'Nothing here names anyone: only counts per day are kept (raw request logs delete after 7 days, daily counts after 400 days, monthly counts are kept).',
    ]} />
  </>;
};

// ================= Page 11: store + email (13.045) =================
type OrderRow = { day?: string; month?: string; status: string; n: string | number; amount: string | number };
type StoreHealth = { store: { installed: boolean; currency?: string; storage?: string; days?: OrderRow[]; months?: OrderRow[]; carts?: { withItems: number | null; abandoned: number | null } };
  mail: { days?: Record<string, { sent?: number; failed?: number }>; months?: Record<string, { sent?: number; failed?: number }>; lastError?: { at: string; message: string } }; adminEmailSet: boolean };
const STATUS_NAMES: Record<string, string> = { 'wc-completed': 'Completed', 'wc-processing': 'Paid, being prepared', 'wc-on-hold': 'On hold', 'wc-pending': 'Waiting for payment', 'wc-failed': 'Payment failed', 'wc-cancelled': 'Cancelled', 'wc-refunded': 'Refunded', 'wc-checkout-draft': 'Checkout started' };
const StorePage = () => {
  const [data, setData] = useState<StoreHealth | null>(null);
  const [error, setError] = useState('');
  const [months, setMonths] = useState(false);
  useEffect(() => { getJson<StoreHealth>('/?rest_route=/uminion/v1/store-health').then(setData).catch((e: Error) => setError(e.message)); }, []);
  if (!data) return <><Problem error={error} />{!error && <Loading />}</>;
  const st = data.store;
  const money = (n: number) => `${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${st.currency || ''}`.trim();
  const rows = (st.days || []).map(r => ({ ...r, n: Number(r.n), amount: Number(r.amount) }));
  const sumBy = (pred: (s: string) => boolean) => rows.filter(r => pred(r.status)).reduce((a, r) => a + r.n, 0);
  const paid = (s: string) => s === 'wc-completed' || s === 'wc-processing';
  const byStatus = new Map<string, number>();
  for (const r of rows) byStatus.set(r.status, (byStatus.get(r.status) || 0) + r.n);
  const orderPoints = (() => {
    if (months) {
      const by = new Map<string, number>();
      for (const r of st.months || []) if (paid(r.status)) by.set(r.month!, (by.get(r.month!) || 0) + Number(r.n));
      return [...by].sort((a, b) => a[0].localeCompare(b[0])).map(([m, n]) => ({ label: monthLabel(m), value: n, title: `${monthLabel(m)}: ${num(n)} paid orders` }));
    }
    return Array.from({ length: 30 }, (_, i) => {
      const day = new Date(Date.now() - (29 - i) * 86400000).toISOString().slice(0, 10);
      const n = rows.filter(r => r.day === day && paid(r.status)).reduce((a, r) => a + r.n, 0);
      return { label: dayLabel(day), value: n, title: `${dayLabel(day)}: ${num(n)} paid orders` };
    });
  })();
  const mailDays = Object.entries(data.mail.days || {}).sort((a, b) => a[0].localeCompare(b[0]));
  const mailMonth = (k: 'sent' | 'failed') => mailDays.filter(([d]) => d >= new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10)).reduce((a, [, v]) => a + (v[k] || 0), 0);
  const sent30 = mailMonth('sent');
  const failed30 = mailMonth('failed');
  return <>
    {!st.installed ? <Card title="WooCommerce"><p className="text-sm text-gray-300">WooCommerce is not active on this WordPress, so there are no orders to show.</p></Card> : <>
      <Tiles>
        <Tile label="Paid orders, 30 days" value={num(sumBy(paid))} sub={money(rows.filter(r => paid(r.status)).reduce((a, r) => a + r.amount, 0))} />
        <Tile label="Failed payments, 30 days" value={<Status level={sumBy(s => s === 'wc-failed') ? 'warn' : 'ok'} text={num(sumBy(s => s === 'wc-failed'))} />} />
        <Tile label="Carts with items now" value={num(st.carts?.withItems ?? null)} sub="kept 48 h after the last visit" />
        <Tile label="Abandoned carts now" value={num(st.carts?.abandoned ?? null)} sub="items, visitor gone over 1 hour" />
      </Tiles>
      <Card title="Paid orders" right={<div className="flex gap-1"><Button size="sm" variant={months ? 'outline' : 'default'} onClick={() => setMonths(false)}>Last 30 days</Button><Button size="sm" variant={months ? 'default' : 'outline'} onClick={() => setMonths(true)}>Month by month</Button></div>}>
        <Bars label="Paid orders" points={orderPoints.some(p => p.value) ? orderPoints : []} empty="No paid orders in this period." />
      </Card>
      <Card title="All orders by state, last 30 days">
        <HBars rows={[...byStatus].sort((a, b) => b[1] - a[1]).map(([status, n]) => ({ name: STATUS_NAMES[status] || status, value: n }))} unit=" orders" />
        <p className="mt-1 text-[11px] text-gray-500">Orders are stored as {st.storage}. Counts and totals only.</p>
      </Card>
    </>}
    <Card title="Emails sent by WordPress">
      <Tiles>
        <Tile label="Sent, 30 days" value={num(sent30)} />
        <Tile label="Failed, 30 days" value={<Status level={failed30 ? 'bad' : 'ok'} text={num(failed30)} />} sub={sent30 + failed30 ? `${num(failed30 / (sent30 + failed30) * 100, 1)} % failed` : 'nothing sent yet'} />
        <Tile label="Admin email set" value={<Status level={data.adminEmailSet ? 'ok' : 'bad'} text={data.adminEmailSet ? 'Yes' : 'No'} />} sub="alerts go there" />
        <Tile label="Last failure" value={data.mail.lastError ? when(Date.parse(data.mail.lastError.at)) : '–'} />
      </Tiles>
      {data.mail.lastError && <p className="mt-2 rounded bg-gray-900 p-2 text-xs text-red-300">Why the last one failed: {data.mail.lastError.message || '(no reason given)'}</p>}
      <div className="mt-2"><Bars label="Emails per day" points={mailDays.slice(-30).map(([d, v]) => ({ label: dayLabel(d), value: (v.sent || 0) + (v.failed || 0), title: `${dayLabel(d)}: ${num(v.sent || 0)} sent, ${num(v.failed || 0)} failed` }))} empty="No emails sent since 13.045 started counting." /></div>
      <p className="mt-1 text-[11px] text-gray-500">Counted when WordPress hands an email to the mail system (order emails, password resets, alerts). "Sent" means it was handed over, not that it arrived: a receiving server can still put it in spam. The uHub itself sends no emails.</p>
    </Card>
    <Notes items={[
      'Failed payments now and then are normal (a declined card). Many in a row, or every payment failing, means the payment setup is broken.',
      'Many abandoned carts compared to paid orders can mean shipping costs or the checkout are putting people off.',
      'Email: any failures, or "Sent" staying at 0 while orders come in, mean WordPress cannot send mail (the server needs an SMTP / mail-service setup). Alerts will not reach you until that works.',
      'Orders and their totals stay in WooCommerce for good, so the month-by-month view goes back as far as the shop does (up to 24 months here).',
    ]} />
  </>;
};

// ================= 13.046: periods used by the UmiMatch and MemeBox pages =================
type Period = { label: string; days: number };
/** One row per measure, one column per period (24 hours … 1 year). */
const PeriodTable = <T extends Period>({ periods, rows }: { periods: T[]; rows: [string, (p: T) => number | null | undefined][] }) => (
  <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-xs tabular-nums">
    <thead><tr className="text-left text-gray-400"><th className="py-1">Last…</th>{periods.map(p => <th key={p.label} className="text-right">{p.label}</th>)}</tr></thead>
    <tbody>{rows.map(([name, pick]) => <tr key={name} className="border-t border-gray-800"><td className="py-1 pr-2">{name}</td>{periods.map(p => <td key={p.label} className="text-right">{num(pick(p))}</td>)}</tr>)}</tbody>
  </table></div>
);
const PeriodPicker = ({ periods, value, onChange }: { periods: Period[]; value: number; onChange: (i: number) => void }) => (
  <div className="flex flex-wrap gap-1" role="group" aria-label="Period">{periods.map((p, i) => <Button key={p.label} type="button" size="sm" variant={value === i ? 'default' : 'outline'} aria-pressed={value === i} onClick={() => onChange(i)}>{p.label}</Button>)}</div>
);

// ================= Page 12: UmiMatch (13.046) =================
type UmiPeriod = Period & Record<'newProfiles' | 'left' | 'swipes' | 'likes' | 'skips' | 'supah' | 'gameInvites' | 'photoLikes' | 'answerLikes' | 'swipers' | 'matches'
  | 'messages' | 'messagers' | 'scamWarnings' | 'voiceNotes' | 'games' | 'gamesFinished' | 'reactions' | 'photoFlips' | 'blocks' | 'reports' | 'bans' | 'clicks', number>;
type UmiStats = { periods: UmiPeriod[]; now: Record<'enrolled' | 'withArea' | 'withVoice' | 'notifyOn' | 'hiddenTown' | 'openReports' | 'bans' | 'permabans' | 'gamesPlaying' | 'pairs', number>;
  intentions: { key: string; n: number }[]; daily: { day: string; swipes: number; messages: number }[] };
const UmiMatchPage = () => {
  const { data, error } = useMonitor<UmiStats>('umimatch');
  if (!data) return <><Problem error={error} />{!error && <Loading />}</>;
  const n = data.now;
  const week = data.periods.find(p => p.days === 7);
  return <>
    <Tiles>
      <Tile label="Members in UmiMatch now" value={num(n.enrolled)} sub={`${num(n.withArea)} with an area · ${num(n.withVoice)} with a voice hello`} />
      <Tile label="Swipes, last 7 days" value={num(week?.swipes)} sub={`${num(week?.swipers)} different members swiped`} />
      <Tile label="Matches, last 7 days" value={num(week?.matches)} sub={`${num(week?.messages)} messages`} />
      <Tile label="Open reports" value={<Status level={n.openReports > 5 ? 'bad' : n.openReports ? 'warn' : 'ok'} text={num(n.openReports)} />} sub={`${num(n.bans)} bans (${num(n.permabans)} PermaBan)`} />
    </Tiles>
    <Card title="Joining and leaving">
      <PeriodTable periods={data.periods} rows={[['Joined UmiMatch (new profiles)', p => p.newProfiles], ['Left UmiMatch (or were removed)', p => p.left]]} />
    </Card>
    <Card title="Swiping">
      <PeriodTable periods={data.periods} rows={[['All swipes', p => p.swipes], ['Interested (right)', p => p.likes], ['Skipped (left)', p => p.skips],
        ['Supah-Interested', p => p.supah], ['Game invites', p => p.gameInvites], ['Photo likes', p => p.photoLikes], ['Answer likes', p => p.answerLikes],
        ['Different members swiping', p => p.swipers], ['Matches made', p => p.matches]]} />
    </Card>
    <Card title="Talking and playing">
      <PeriodTable periods={data.periods} rows={[['Messages', p => p.messages], ['Different members sending', p => p.messagers], ['Messages with a scam warning', p => p.scamWarnings],
        ['Voice notes', p => p.voiceNotes], ['Games started', p => p.games], ['Games finished', p => p.gamesFinished], ['Reactions on messages', p => p.reactions], ['Photo backs flipped', p => p.photoFlips]]} />
    </Card>
    <Card title="Safety">
      <PeriodTable periods={data.periods} rows={[['Blocks', p => p.blocks], ['Reports', p => p.reports], ['Bans (Remove user / PermaBan)', p => p.bans]]} />
    </Card>
    <Card title="Button clicks inside UmiMatch">
      <PeriodTable periods={data.periods} rows={[['Clicks (all UmiMatch buttons)', p => p.clicks]]} />
      <p className="mt-1 text-[11px] text-gray-500">Which buttons: page "Clicks + time on page", area "UmiMatch". Clicks are counted per day, so "24 hours" here means today. Counted from 13.046 on.</p>
    </Card>
    <Card title="Swipes and messages per day (last 30 days)">
      <Bars label="UmiMatch swipes per day" points={data.daily.map(d => ({ label: dayLabel(d.day), value: d.swipes, title: `${dayLabel(d.day)}: ${num(d.swipes)} swipes, ${num(d.messages)} messages` }))} />
    </Card>
    <Card title="What members are looking for (now)">
      <HBars rows={data.intentions.map(i => ({ name: i.key, value: i.n }))} />
      <p className="mt-1 text-[11px] text-gray-500">{num(n.notifyOn)} have notifications on · {num(n.hiddenTown)} hide their town · {num(n.pairs)} pairs have played or unlocked chat · {num(n.gamesPlaying)} games are being played.</p>
    </Card>
    <Notes items={[
      'Matches per swipe show whether people find someone: many swipes but few matches can mean too few members nearby (look at "Joined" and the map).',
      'Messages after matching show whether matches turn into talking. Many matches with few messages: the first message is the hard part.',
      'A jump in reports, blocks or scam warnings is worth reading in UmiMatch → Reports the same day.',
      'Everything here is a count from the UmiMatch tables. Nothing names anyone. Swipes undone with "undo" no longer count.',
    ]} />
  </>;
};

// ================= Page 13: MemeBox (13.046) =================
type MemePeriod = Period & { upvotes: number; downvotes: number; favorites: number; comments: number; commentVotes: number; posts: number; views: number; postsViewed: number;
  clicks: Record<string, number>; topViewed: { id: number; title: string | null; views: number; images: number }[] };
type MemeStats = { periods: MemePeriod[]; totals: Record<'posts' | 'images' | 'upvotes' | 'downvotes' | 'favorites' | 'comments', number>;
  queue: { waiting: number; images: number; next: number | null; publishedToday: number; list: { id: number; images: number; publishAt: number }[] };
  history: { clicks: { day: string; key: string; n: number }[]; views: { day: string; n: number }[] } };
const MEME_BUTTONS: [string, string][] = [['next', 'Next post (button)'], ['previous', 'Previous post (button)'], ['swipe next', 'Swiped to the next post'], ['swipe previous', 'Swiped to the previous post'],
  ['upvote', 'Upvote'], ['downvote', 'Downvote'], ['comments', 'Opened comments'], ['comment sent', 'Sent a comment'], ['favorite', 'Favorite'], ['favorites list', 'Opened favorites list'],
  ['user posts', 'User posts / page switch'], ['upload', 'Opened upload'], ['open picture', 'Opened a picture (full size)'], ['sound', 'Sound on/off'], ['delete post', 'Delete post'], ['share', 'Share (a post\'s link)'], ['close shared', 'Closed a shared post (X)'], ['random', 'Random post (close-up)']]; // 22.052: share; 22.053: close shared; 22.054: random
const MemeBoxPage = () => {
  const { data, error, reload } = useMonitor<MemeStats>('memebox');
  const [topPeriod, setTopPeriod] = useState(1);
  if (!data) return <><Problem error={error} />{!error && <Loading />}</>;
  const day = data.periods[0];
  const top = data.periods[topPeriod];
  return <>
    <Tiles>
      <Tile label="Views, last 24 hours" value={num(day.views)} sub={`${num(day.postsViewed)} different posts`} />
      <Tile label="Votes, last 24 hours" value={num(day.upvotes + day.downvotes)} sub={`${num(day.upvotes)} up · ${num(day.downvotes)} down`} />
      <Tile label="Favorites + comments, 24 hours" value={num(day.favorites + day.comments)} sub={`${num(day.favorites)} favorites · ${num(day.comments)} comments`} />
      <Tile label="20-picture posts queued" value={<Status level={data.queue.waiting ? 'warn' : 'ok'} text={num(data.queue.waiting)} />}
        sub={data.queue.waiting ? `${num(data.queue.images)} files · next ${when(data.queue.next)}` : `${num(data.queue.publishedToday)} went up today`} />
    </Tiles>
    <Card title="Votes, favorites, comments and posts">
      <PeriodTable periods={data.periods} rows={[['Upvotes', p => p.upvotes], ['Downvotes', p => p.downvotes], ['Favorites', p => p.favorites], ['Comments', p => p.comments],
        ['Comment votes', p => p.commentVotes], ['New posts', p => p.posts], ['Views', p => p.views], ['Different posts viewed', p => p.postsViewed]]} />
      <p className="mt-1 text-[11px] text-gray-500">All time: {num(data.totals.posts)} posts with {num(data.totals.images)} pictures and videos · {num(data.totals.upvotes)} upvotes · {num(data.totals.downvotes)} downvotes · {num(data.totals.favorites)} favorites · {num(data.totals.comments)} comments. Votes count the member's current vote (changing a vote does not add one).</p>
    </Card>
    <Card title="Button clicks">
      <PeriodTable periods={data.periods} rows={MEME_BUTTONS.map(([key, name]) => [name, p => p.clicks[key] || 0] as [string, (p: MemePeriod) => number])} />
      <p className="mt-1 text-[11px] text-gray-500">Counted from 13.046 on, per day (so "24 hours" means today). The automatic rotation every few seconds is not counted, only what members press or swipe.</p>
    </Card>
    <Card title="Most viewed posts" right={<PeriodPicker periods={data.periods} value={topPeriod} onChange={setTopPeriod} />}>
      {top.topViewed.length ? <table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Post</th><th>Title</th><th className="text-right">Pictures</th><th className="text-right">Views</th></tr></thead>
        <tbody>{top.topViewed.map(t => <tr key={t.id} className="border-t border-gray-800"><td className="py-1">#{t.id}</td><td className="max-w-[14rem] truncate" title={t.title || ''}>{t.title === null ? '(deleted)' : t.title || '(no title)'}</td><td className="text-right">{num(t.images)}</td><td className="text-right">{num(t.views)}</td></tr>)}</tbody></table>
        : <p className="text-xs text-gray-500">No views counted in this period yet.</p>}
      <p className="mt-1 text-[11px] text-gray-500">A view = a post on screen for 2 seconds in a visible tab, counted once per post per browser tab per day. Who viewed is never stored.</p>
    </Card>
    <Card title="Views per day (last 30 days)">
      <Bars label="MemeBox views per day" points={data.history.views.map(v => ({ label: dayLabel(v.day), value: Number(v.n), title: `${dayLabel(v.day)}: ${num(Number(v.n))} views` }))} empty="No views counted yet." />
    </Card>
    <Card title="User 3's queue (posts of up to 20, 5 minutes apart)" right={<Button type="button" size="sm" variant="outline" onClick={() => void reload()}>Refresh</Button>}>
      {data.queue.list.length ? <table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Queued post</th><th className="text-right">Files</th><th className="text-right">Goes up</th></tr></thead>
        <tbody>{data.queue.list.map(q => <tr key={q.id} className="border-t border-gray-800"><td className="py-1">#{q.id}</td><td className="text-right">{num(q.images)}</td><td className="text-right">{when(q.publishAt)}</td></tr>)}</tbody></table>
        : <p className="text-xs text-gray-500">Nothing waiting. {num(data.queue.publishedToday)} queued post{data.queue.publishedToday === 1 ? '' : 's'} went up today.</p>}
    </Card>
    <Notes items={[
      'Views against votes: posts with many views but few votes may need better captions; many downvotes on one post are worth a look.',
      'Next / Previous clicks show people are browsing on purpose; if almost all movement is the automatic rotation, the MemeBox is being watched rather than used.',
      'The queue should empty by itself, one post every 5 minutes. If it stops moving, check the Errors page ("Queued post failed").',
    ]} />
  </>;
};

// ================= Page 14: databases + ports (13.046) =================
type CheckState = { target: string; ok: number | boolean | null; ms?: number; note?: string | null; ts?: number; uptime7: number | null; uptime30: number | null };
type DbHealth = { copy: string; checkedEveryMinutes: number;
  schema: { at: number; ok: boolean; tablesChecked: number; columnsChecked: number; gaps: { file: string; missingTables: string[]; missingColumns: { table: string; columns: string[] }[]; error?: string }[] };
  databases: { name: string; kind: string; container: string; where: string; port: string; viewer: string | null; exists: boolean | null; bytes: number | null; walBytes: number | null; pantries?: number | null; mysql?: Record<string, number> | null; check: CheckState | null }[];
  ports: { service: string; listens: string; published: string; reach: string; change: string; result: CheckState | null }[] };
const checkStatus = (c: CheckState | null) => (!c || c.ok === null || c.ok === undefined ? <Status level="none" text="not checked yet" />
  : c.ok ? <Status level="ok" text={`Up${c.ms !== undefined ? ` · ${ms(c.ms)}` : ''}`} /> : <Status level="bad" text={`Down${c.note ? `: ${c.note}` : ''}`} />);
const uptimeText = (c: CheckState | null) => (c && (c.uptime7 !== null || c.uptime30 !== null) ? `${c.uptime7 === null ? '–' : `${num(c.uptime7, 1)} %`} / ${c.uptime30 === null ? '–' : `${num(c.uptime30, 1)} %`}` : '–');
const DbPortsPage = () => {
  const topAdmin = useTopAdmin();
  const { data, error, reload } = useMonitor<DbHealth>('db-health');
  const [busy, setBusy] = useState(false);
  if (!data) return <><Problem error={error} />{!error && <Loading />}</>;
  const down = [...data.databases.map(d => d.check), ...data.ports.map(p => p.result)].filter(c => c && c.ok !== null && c.ok !== undefined && !c.ok).length;
  const checkNow = () => { setBusy(true); void getJson('/api/monitor/check-now', { method: 'POST' }).then(() => reload()).finally(() => setBusy(false)); };
  return <>
    <Tiles>
      <Tile label="Databases + ports down" value={<Status level={down ? 'bad' : 'ok'} text={down ? `${down} down` : 'All up'} />} sub={`checked every ${data.checkedEveryMinutes} minutes`} />
      <Tile label="Tables + columns the code uses" value={<Status level={data.schema.ok ? 'ok' : 'bad'} text={data.schema.ok ? 'All there' : 'Missing some'} />} sub={`${num(data.schema.tablesChecked)} tables · ${num(data.schema.columnsChecked)} columns`} />
      <Tile label="Databases" value={num(data.databases.length)} sub="SQLite files + MySQL" />
      <Tile label="This copy" value={data.copy === 'preview' ? 'Preview' : 'Production'} sub={data.copy === 'preview' ? 'localhost:4002 ports' : 'VPS ports'} />
    </Tiles>
    {topAdmin ? <div className="mt-2"><Button type="button" size="sm" variant="outline" disabled={busy} onClick={checkNow}>{busy ? 'Checking…' : 'Check everything now'}</Button></div>
      : <p className="mt-2 text-xs text-gray-400">{WATCH_ONLY}</p>}
    {!data.schema.ok && <Card title="Missing tables or columns (the code expects them)">
      <ul className="space-y-1 text-xs text-red-300">{data.schema.gaps.map(g => <li key={g.file}><b>{g.file}</b>: {g.error || [...g.missingTables.map(t => `table ${t}`), ...g.missingColumns.map(m => `${m.table} → ${m.columns.join(', ')}`)].join(' · ')}</li>)}</ul>
      <p className="mt-1 text-[11px] text-gray-400">Fix: add them in uhub-api/scripts/init-data.cjs (it runs on every start) and restart uhub-api. Until then, anything using them fails with "no such column".</p>
    </Card>}
    <Card title="Each database">
      <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Database</th><th>Lives in</th><th>Port</th><th className="text-right">Size</th><th>Now</th><th className="text-right">Up 7 d / 30 d</th></tr></thead>
        <tbody>{data.databases.map(d => <tr key={d.name} className="border-t border-gray-800 align-top">
          <td className="py-1 pr-2"><b>{d.name}</b><div className="text-gray-500">{d.kind}{d.viewer ? ` · viewer ${d.viewer}` : ''}</div></td>
          <td className="pr-2">{d.container}<div className="text-gray-500 break-all">{d.where}</div></td>
          <td className="pr-2">{d.port}</td>
          <td className="text-right">{bytes(d.bytes)}{d.walBytes ? <div className="text-gray-500">+{bytes(d.walBytes)} WAL</div> : null}{d.pantries !== undefined && d.pantries !== null ? <div className="text-gray-500">{num(d.pantries)} pantries</div> : null}{d.mysql ? <div className="text-gray-500">{num(d.mysql.Threads_connected)} connections</div> : null}</td>
          <td className="pr-2">{d.check ? checkStatus(d.check) : <Status level="none" text="the logs themselves" />}</td>
          <td className="text-right">{uptimeText(d.check)}</td>
        </tr>)}</tbody></table></div>
    </Card>
    <Card title="Ports: what listens where, and where to change it">
      <div className="overflow-x-auto"><table className="w-full min-w-[720px] text-xs"><thead><tr className="text-left text-gray-400"><th className="py-1">Service</th><th>Port</th><th>Published</th><th>Who can reach it</th><th>Change it in</th><th>Now</th><th className="text-right">Up 7 d / 30 d</th></tr></thead>
        <tbody>{data.ports.map(p => <tr key={p.service} className="border-t border-gray-800 align-top">
          <td className="py-1 pr-2 font-semibold">{p.service}</td><td className="pr-2 tabular-nums">{p.listens}</td><td className="pr-2">{p.published}</td><td className="pr-2">{p.reach}</td>
          <td className="pr-2 text-gray-300">{p.change}</td><td className="pr-2">{p.result ? checkStatus(p.result) : <Status level="none" text="not testable from inside" />}</td><td className="text-right tabular-nums">{uptimeText(p.result)}</td>
        </tr>)}</tbody></table></div>
      <p className="mt-1 text-[11px] text-gray-500">"Now" is uhub-api opening a connection to that port from inside Docker (no password is sent). A port that is down for two checks in a row opens an alert on the Endpoints page (and the red dot).</p>
    </Card>
    <Notes items={[
      'Every database and port is checked every 5 minutes; two failures in a row open an alert and send an email (once WordPress can send mail, Quest 73).',
      '"Missing tables or columns" means the code was updated but the database was not: restart uhub-api (its start-up adds them), and if it stays, tell the developer.',
      'A SQLite database has no port: it is a file the program opens directly. To look inside, use the sqlite-web viewers (VPS only, through an SSH tunnel).',
      'Changing a port means changing it in BOTH places listed (the compose file and the proxy file), then rebuilding that container.',
    ]} />
  </>;
};

// ================= Page 15: UnionRadio (13.054) =================
type RadioPeriod = Period & Record<'episodes' | 'talks' | 'uploaders' | 'scheduled' | 'airedTables' | 'couldNotMeasure' | 'broadcastsMade' | 'favorites' | 'broadcastFavorites'
  | 'follows' | 'reminders' | 'votes' | 'comments' | 'reports' | 'upload_episode' | 'upload_talk' | 'upload_refused' | 'upload_failed' | 'on_air' | 'not_aired' | 'aired'
  | 'play_error' | 'reported' | 'admin_delete' | 'queuePeak', number> & { top: { user_id: number; username: string | null; talks: number; episodes: number; total: number; last_at: string }[] };
type RadioEvent = { id: number; ts: number; kind: string; ok?: number; episode_id: number | null; broadcast_id: number | null; user_id: number | null; username: string | null; note: string | null };
type RadioReport = { id: number; reporter: string | null; episode_id: number | null; broadcast_id: number | null; reason: string; status: string; created_at: string;
  episode_name: string | null; broadcast_name: string | null; host: string | null; episode_exists: number };
// 13.055 (Salem, question G): who heard each airing (radio_audience, counts only).
type RadioAudience = { episode_id: number; name: string | null; host: string | null; kind: string; channel: number; started_at: number; ended_at: number; partial: number;
  channel_at_start: number; listeners_at_start: number; listeners_total: number; listeners_peak: number; listeners_at_end: number;
  site_at_start: number; site_at_end: number; site_total: number; site_peak: number; site_joined: number; site_left: number; site_whole: number };
type RadioStats = { periods: RadioPeriod[]; now: Record<'onAir' | 'talksWaiting' | 'upcoming' | 'archive' | 'broadcasts' | 'openReports' | 'showcases' | 'onSite' | 'listening', number>;
  problems: RadioEvent[]; recent: RadioEvent[]; reports: RadioReport[]; audience: RadioAudience[]; daily: { day: string; episodes: number; talks: number }[]; keep: { rawDays: number; errorDays: number } };
const RADIO_EVENT_NAMES: Record<string, string> = {
  upload_episode: 'Episode uploaded', upload_talk: 'Talk uploaded', upload_refused: 'Upload turned away', upload_failed: 'Upload failed (server)',
  on_air: 'On air at its time', not_aired: 'Could not air', aired: 'Finished; in the archive', play_error: 'A listener could not play it',
  reported: 'Reported', admin_delete: 'Deleted by the admin', broadcast_renamed: 'Broadcast renamed (13.058)', broadcast_deleted: 'Broadcast deleted by its host (13.058)',
};
const sqliteTime = (value: string) => Date.parse(value.includes('T') ? value : `${value.replace(' ', 'T')}Z`);
const UnionRadioPage = () => {
  const authUser = useAuth().user;
  const topAdmin = authUser?.is_high_high_high_admin === 1;
  // 22.036 (Salem, answer 2): UnionRadio moderators (uA) read the Reports list too; the server hides who posted anonymous things
  // from them and keeps every button on a report for the top admins. ~~top admin only~~ (out of date, 22.036)
  const canReadReports = topAdmin || authUser?.is_radio_moderator === 1;
  const { data, error, reload } = useMonitor<RadioStats>('unionradio');
  const [topPeriod, setTopPeriod] = useState(1);
  const [deleteId, setDeleteId] = useState('');
  const [busy, setBusy] = useState('');
  const [note, setNote] = useState('');
  if (!data) return <><Problem error={error} />{!error && <Loading />}</>;
  const n = data.now;
  const day = data.periods[0];
  const week = data.periods[1];
  const top = data.periods[topPeriod];
  const failuresWeek = week.upload_failed + week.not_aired + week.play_error;
  const removeEpisode = async (id: number | string) => {
    const number = Number(id);
    if (!Number.isInteger(number) || number <= 0) { setNote('Type an episode ID number.'); return; }
    if (!window.confirm(`Delete episode #${number} for good (its file, votes, comments and favorites too)?`)) return;
    setBusy(`delete-${number}`);
    setNote('');
    try {
      const result = await getJson<{ name: string }>(`/api/monitor/unionradio/episodes/${number}/delete`, { method: 'POST' });
      setNote(`Deleted episode #${number} ("${result.name}").`);
      setDeleteId('');
      await reload();
    } catch (e) { setNote(e instanceof Error ? e.message : 'Could not delete.'); } finally { setBusy(''); }
  };
  return <>
    <Tiles>
      <Tile label="On air now" value={num(n.onAir)} sub={`${num(n.talksWaiting)} talks waiting (up to 500) · ${num(n.upcoming)} shows scheduled`} />
      <Tile label="On the site now" value={num(n.onSite ?? 0)} sub={`${num(n.listening ?? 0)} listening to UnionRadio`} />
      <Tile label="Uploads, last 24 hours" value={num(day.episodes + day.talks)} sub={`${num(day.episodes)} episodes · ${num(day.talks)} talks · ${num(day.uploaders)} members`} />
      <Tile label="Aired, last 7 days" value={num(week.aired)} sub={`${num(week.on_air)} went on air at their time`} />
      <Tile label="Problems, last 7 days" value={<Status level={failuresWeek ? 'bad' : week.upload_refused ? 'warn' : 'ok'} text={num(failuresWeek)} />}
        sub={`${num(week.upload_refused)} uploads turned away · ${num(n.openReports)} open reports`} />
    </Tiles>
    <Card title="Uploads">
      <PeriodTable periods={data.periods} rows={[['Episodes uploaded', p => p.episodes], ['Talks uploaded', p => p.talks], ['Different members uploading', p => p.uploaders],
        ['Broadcasts made', p => p.broadcastsMade], ['Uploads turned away (too long, no sound, queue full…)', p => p.upload_refused], ['Uploads that failed on the server', p => p.upload_failed]]} />
      <p className="mt-1 text-[11px] text-gray-500">Counted from the radio tables; "turned away" and "failed" come from the UnionRadio log, counted from 13.054 on.</p>
    </Card>
    <Card title="Airing at the allotted time">
      <PeriodTable periods={data.periods} rows={[['Scheduled to start in the period', p => p.scheduled], ['On air at its time (file there)', p => p.on_air], ['Finished airing (moved to the archive)', p => p.aired],
        ['Could not air (file missing or no sound)', p => p.not_aired], ['Files with no sound we could measure', p => p.couldNotMeasure], ['Listeners who could not play one', p => p.play_error]]} />
      <p className="mt-1 text-[11px] text-gray-500">Every 15 seconds the server checks what is starting: its file must be there and have a length. A channel exists only while its episode airs; it finishes on its own and moves into the archive.</p>
    </Card>
    <Card title="Listeners">
      <PeriodTable periods={data.periods} rows={[['Episode favorites (star)', p => p.favorites], ['Broadcast favorites (heart)', p => p.broadcastFavorites], ['Follows', p => p.follows],
        ['Reminders set (bell)', p => p.reminders], ['Votes', p => p.votes], ['Comments', p => p.comments], ['Reports', p => p.reports]]} />
      <p className="mt-1 text-[11px] text-gray-500">All time: {num(n.archive)} episodes in the archive · {num(n.broadcasts)} broadcasts · {num(n.showcases)} members show their favorites on their profile.</p>
    </Card>
    <Card title="Who uploads the most" right={<PeriodPicker periods={data.periods} value={topPeriod} onChange={setTopPeriod} />}>
      {top.top.length ? <table className="w-full text-xs tabular-nums"><thead><tr className="text-left text-gray-400"><th className="py-1">Member</th><th className="text-right">Talks</th><th className="text-right">Episodes</th><th className="text-right">All</th><th className="text-right">Last upload</th></tr></thead>
        <tbody>{top.top.map(t => <tr key={t.user_id} className="border-t border-gray-800"><td className="py-1">{t.username || `member #${t.user_id}`} <span className="text-gray-500">(#{t.user_id})</span></td>
          <td className="text-right">{num(t.talks)}</td><td className="text-right">{num(t.episodes)}</td><td className="text-right font-bold">{num(t.total)}</td><td className="text-right">{when(sqliteTime(t.last_at))}</td></tr>)}</tbody></table>
        : <p className="text-xs text-gray-500">No uploads in this period.</p>}
      <p className="mt-1 text-[11px] text-gray-500">For checking on someone sending a flood of talks. Looking changes nothing for them: each member can have 10 talks waiting at once; the shared talk queue holds up to 500 (13.055).</p>
    </Card>
    <Card title="Uploads per day (last 30 days)">
      <Bars label="UnionRadio uploads per day" points={data.daily.map(d => ({ label: dayLabel(d.day), value: d.episodes + d.talks, title: `${dayLabel(d.day)}: ${num(d.episodes)} episodes, ${num(d.talks)} talks` }))} empty="No uploads in the last 30 days." />
    </Card>
    <Card title="Who heard each airing (newest first)">
      {data.audience?.length ? <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-xs tabular-nums" data-radio-audience>
        <thead><tr className="text-left text-gray-400"><th className="py-1">Started</th><th>ID</th><th>What</th><th className="text-right" title="Tabs tuned to its channel when it started">On its channel at start</th>
          <th className="text-right" title="Tabs playing it in its first minute">Listening at start</th><th className="text-right" title="Different tabs that played it at any point">Listened (all)</th>
          <th className="text-right">Most at once</th><th className="text-right">At its end</th><th className="text-right">On the site at start</th><th className="text-right">At its end</th>
          <th className="text-right">Joined during</th><th className="text-right">Left during</th><th className="text-right" title="On the site from its start to its end">Whole length</th></tr></thead>
        <tbody>{data.audience.map(a => <tr key={a.episode_id} className="border-t border-gray-800">
          <td className="py-1 pr-2">{when(a.started_at)}{a.partial ? <span className="text-yellow-300" title="The server restarted during it: counted from the restart on"> *</span> : null}</td>
          <td className="pr-2 font-bold">#{a.episode_id}</td>
          <td className="max-w-[14rem] pr-2"><span className="block truncate">Ch {a.channel} · {a.kind === 'talk' ? 'talk' : 'episode'} · {a.name || '(deleted)'}</span><span className="text-gray-500">{a.host || ''}</span></td>
          <td className="text-right">{num(a.channel_at_start)}</td><td className="text-right">{num(a.listeners_at_start)}</td><td className="text-right font-bold">{num(a.listeners_total)}</td>
          <td className="text-right">{num(a.listeners_peak)}</td><td className="text-right">{num(a.listeners_at_end)}</td><td className="text-right">{num(a.site_at_start)}</td>
          <td className="text-right">{num(a.site_at_end)}</td><td className="text-right text-green-300">+{num(a.site_joined)}</td><td className="text-right text-orange-300">−{num(a.site_left)}</td>
          <td className="text-right">{num(a.site_whole)}</td></tr>)}</tbody></table></div>
        : <p className="text-xs text-gray-500">No airing has finished since this was switched on (13.055).</p>}
      <p className="mt-1 text-[11px] text-gray-500">Counted from open uminion.com tabs (each tab says "I'm here" every 30 seconds with what it is playing; a random tab id, never the account). "Whole length" = on the site from its start to its end; joined/left = tabs that came or went while it aired. * = the server restarted while it aired. Kept 400 days.</p>
    </Card>
    <Card title="The shared talk queue">
      <PeriodTable periods={data.periods} rows={[['Longest the queue got (talks waiting at once)', p => p.queuePeak]]} />
      <p className="mt-1 text-[11px] text-gray-500">The shared queue holds up to 500 talks; each member can have 10 waiting. Checked every 15 seconds; each day's highest is kept for a year (counted from 13.055 on).</p>
    </Card>
    <Card title="Reports (all kinds, with who reported)" right={<Button type="button" size="sm" variant="outline" onClick={() => void reload()}>Refresh</Button>}>
      {canReadReports ? <React.Suspense fallback={<Loading />}><ReportsPanel inline startGroup="radio" /></React.Suspense>
        : <p className="text-xs text-gray-400" data-reports-hidden>Reports (with who reported) are shown to the top admin only. Admin Hub → UnionRadio#15 moderation lists the reported entries without names.</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <span>Delete an episode or talk by its ID number:</span>
        <input value={deleteId} onChange={e => setDeleteId(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="ID" aria-label="Episode ID number" className="w-24 rounded border border-gray-700 bg-black px-2 py-1 text-white" />
        <Button type="button" size="sm" variant="outline" className="h-7" disabled={!deleteId || !!busy} onClick={() => void removeEpisode(deleteId)}>Delete</Button>
        {note && <span role="status" className="text-yellow-200">{note}</span>}
      </div>
      <p className="mt-1 text-[11px] text-gray-500">The ID numbers are shown only here (admins), never to members. In the database: UserBroadcastEpisodes.id (episodes and talks) and UserBroadcasts.id (broadcasts).</p>
    </Card>
    <Card title={`What went wrong (kept ${data.keep.errorDays} days)`}>
      {data.problems.length ? <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-xs"><thead><tr className="text-left text-gray-400"><th className="py-1">When</th><th>What</th><th>Episode ID</th><th>Member</th><th>Details</th></tr></thead>
        <tbody>{data.problems.map(p => <tr key={p.id} className="border-t border-gray-800 align-top"><td className="py-1 pr-2 tabular-nums">{when(p.ts)}</td>
          <td className="pr-2"><Status level={p.kind === 'upload_refused' ? 'warn' : 'bad'} text={RADIO_EVENT_NAMES[p.kind] || p.kind} /></td>
          <td className="pr-2 tabular-nums">{p.episode_id ? `#${p.episode_id}` : '–'}</td><td className="pr-2">{p.username || (p.user_id ? `#${p.user_id}` : '–')}</td>
          <td className="max-w-[18rem] pr-2 text-gray-300"><span className="line-clamp-2">{p.note || ''}</span></td></tr>)}</tbody></table></div>
        : <p className="text-xs text-gray-500">Nothing went wrong in the last {data.keep.errorDays} days.</p>}
    </Card>
    <Card title={`Everything that happened lately (kept ${data.keep.rawDays} days)`}>
      {data.recent.length ? <ul className="space-y-1 text-xs">{data.recent.map(r => <li key={r.id} className="flex flex-wrap gap-2 border-b border-gray-900 pb-1">
        <span className="tabular-nums text-gray-400">{when(r.ts)}</span><Status level={r.ok ? 'ok' : r.kind === 'upload_refused' || r.kind === 'reported' ? 'warn' : 'bad'} text={RADIO_EVENT_NAMES[r.kind] || r.kind} />
        {r.episode_id ? <span className="tabular-nums">#{r.episode_id}</span> : null}{r.username ? <span>{r.username}</span> : null}<span className="text-gray-400">{r.note}</span></li>)}</ul>
        : <p className="text-xs text-gray-500">Nothing logged yet.</p>}
    </Card>
    <Notes items={[
      '"On air at its time" should match "Scheduled to start": a gap means files went missing or had no sound (see "What went wrong").',
      'Many "turned away" uploads usually mean members are trying files over the limit (10 min talks, 60 min episodes): the reason is in the details.',
      'Log rows that went fine are deleted after 7 days; rows where something went wrong are kept 90 days. The numbers in the tables are daily totals, kept for a year and more.',
      'Server-side failures (upload failed, could not air) also appear on the Errors page and count towards the alert emails.',
    ]} />
  </>;
};

// ---------------------------------------------------------------- 13.059 (Salem B.2.4 + A): page 16, unionTV#15 + play/record diagnostics
type TvPeriod = { label: string; days: number; goLives: number; tvEpisodes: number; tvShows: number; anonymous: number; loggedOut: number; adult: number;
  views: number; airings: number; playProblems: number; upload_golive: number; upload_tv: number; processing: number; processing_failed: number };
type DebugRow = { id: number; ts: number; kind: string; ok: number; episode_id: number | null; user_id: number | null; summary: string | null; detail: string | null };
type TvStats = { periods: TvPeriod[]; now: Record<string, number>; problems: { id: number; ts: number; kind: string; episode_id: number | null; user_id: number | null; note: string | null }[];
  mostWatched: { episode_id: number; kind: string; listeners_total: number; listeners_peak: number; started_at: number; name: string | null; host: string | null; anonymous: boolean }[];
  diagnostics: DebugRow[]; keep: { rawDays: number; errorDays: number } };
const UnionTvPage = () => {
  const { data, error } = useMonitor<TvStats>('uniontv');
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [openRow, setOpenRow] = useState<number | null>(null);
  if (!data) return <><Problem error={error} />{!error && <Loading />}</>;
  const rows = data.diagnostics.filter(r => !onlyProblems || !r.ok);
  const nice = (detail: string | null) => { try { return JSON.stringify(JSON.parse(detail || '{}'), null, 1); } catch { return detail || ''; } };
  return <>
    <Card title="Right now">
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
        {Object.entries({ 'Videos being prepared': data.now.processing, 'Go-Lives waiting': data.now.goLivesWaiting, 'TV episodes coming up': data.now.tvUpcoming,
          'TV shows': data.now.tvShows, 'Videos stored': data.now.videos, 'Logged-out posters seen': data.now.anonymousPosters }).map(([label, value]) =>
          <div key={label} className="rounded border border-gray-800 p-2"><p className="text-xs text-gray-400">{label}</p><p className="text-lg font-bold tabular-nums">{value ?? 0}</p></div>)}
      </div>
    </Card>
    <Card title="Traffic + views (unionTV#15 + Go-Live!)">
      <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-xs"><thead><tr className="text-left text-gray-400">
        <th className="py-1">Period</th><th>Go-Lives</th><th>TV episodes</th><th>New TV shows</th><th>Views</th><th>Airings</th><th>Anonymous</th><th>Logged-out</th><th>18+</th><th>Play problems</th><th>Prep failed</th></tr></thead>
        <tbody>{data.periods.map(p => <tr key={p.label} className="border-t border-gray-800 tabular-nums"><td className="py-1">{p.label}</td><td>{p.goLives}</td><td>{p.tvEpisodes}</td><td>{p.tvShows}</td>
          <td>{p.views}</td><td>{p.airings}</td><td>{p.anonymous}</td><td>{p.loggedOut}</td><td>{p.adult}</td><td className={p.playProblems ? 'text-red-300' : ''}>{p.playProblems}</td><td className={p.processing_failed ? 'text-red-300' : ''}>{p.processing_failed}</td></tr>)}</tbody></table></div>
    </Card>
    <Card title="Most watched airings">
      {data.mostWatched.length ? <ul className="space-y-1 text-xs">{data.mostWatched.map(m => <li key={m.episode_id} className="flex flex-wrap gap-2 border-b border-gray-900 pb-1">
        <span className="tabular-nums">#{m.episode_id}</span><span>{m.kind === 'golive' ? 'Go-Live!' : 'unionTV#15'}</span><span className="font-semibold">{m.name || '(deleted)'}</span>
        <span className="text-gray-400">{m.host || '?'}{m.anonymous ? ' (posted anonymously)' : ''}</span><span className="tabular-nums text-gray-400">{m.listeners_total} watched · peak {m.listeners_peak} · {when(m.started_at)}</span></li>)}</ul>
        : <p className="text-xs text-gray-500">Nothing has aired yet.</p>}
    </Card>
    <Card title={`What went wrong (kept ${data.keep.errorDays} days)`}>
      {data.problems.length ? <ul className="space-y-1 text-xs">{data.problems.map(p => <li key={p.id} className="flex flex-wrap gap-2 border-b border-gray-900 pb-1">
        <span className="tabular-nums text-gray-400">{when(p.ts)}</span><Status level={p.kind === 'upload_refused' ? 'warn' : 'bad'} text={p.kind} />
        {p.episode_id ? <span className="tabular-nums">#{p.episode_id}</span> : null}{p.user_id ? <span>member #{p.user_id}</span> : null}<span className="text-gray-300">{p.note}</span></li>)}</ul>
        : <p className="text-xs text-gray-500">Nothing went wrong.</p>}
    </Card>
    <Card title="Play + record diagnostics (every browser's own report)" right={<label className="text-xs" style={{ opacity: 1, width: 'auto', fontSize: '0.75rem', fontWeight: 400 }}><input type="checkbox" checked={onlyProblems} onChange={e => setOnlyProblems(e.target.checked)} /> only problems</label>}>
      {rows.length ? <ul className="space-y-1 text-xs" data-media-debug>{rows.map(r => <li key={r.id} className="border-b border-gray-900 pb-1">
        <button type="button" className="flex w-full flex-wrap gap-2 bg-transparent p-0 text-left text-white" onClick={() => setOpenRow(openRow === r.id ? null : r.id)} aria-expanded={openRow === r.id}>
          <span className="tabular-nums text-gray-400">{when(r.ts)}</span><Status level={r.ok ? 'ok' : 'bad'} text={r.kind} />
          {r.episode_id ? <span className="tabular-nums">#{r.episode_id}</span> : null}{r.user_id ? <span>member #{r.user_id}</span> : <span className="text-gray-500">visitor</span>}
          <span className="text-gray-300">{r.summary}</span></button>
        {openRow === r.id && <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-gray-900 p-2 text-[11px]">{nice(r.detail)}</pre>}</li>)}</ul>
        : <p className="text-xs text-gray-500">No rows yet.</p>}
    </Card>
    <Notes items={[
      'Rows that went fine are kept 7 days; problems 90 days. All of it lives in logs.sqlite, in its own Docker volume (uhub_logs).',
      'A "play" row is what one browser saw while starting an item: the order of the player\'s events, what the browser says it can play, and the file\'s headers. Compare a failing row with a "played" row of the same file.',
      'Recorded talks are turned into AAC (.m4a) on the server, because some browsers refused freshly recorded WebM files ("The sound could not start").',
    ]} />
  </>;
};

export const HEALTH_PAGES = [
  { title: 'Endpoints + uptime', Page: EndpointsPage },
  { title: 'Errors + logs', Page: ErrorsPage },
  { title: 'Speed', Page: SpeedPage },
  { title: 'Clicks + time on page', Page: UsagePage },
  { title: 'Databases', Page: DatabasesPage },
  { title: 'Servers', Page: ServersPage },
  { title: 'Connections', Page: ConnectionsPage },
  { title: 'Growth + capacity', Page: CapacityPage },
  { title: 'Members + sign-ups', Page: MembersPage },
  { title: 'Store + email', Page: StorePage },
  { title: 'UmiMatch', Page: UmiMatchPage }, // 13.046
  { title: 'MemeBox', Page: MemeBoxPage }, // 13.046
  { title: 'Databases + ports', Page: DbPortsPage }, // 13.046
  { title: 'UnionRadio', Page: UnionRadioPage }, // 13.054
  { title: 'unionTV + diagnostics', Page: UnionTvPage }, // 13.059
  { title: 'Store sales', Page: SalesTrafficPage }, // 21.028 (Salem): user id 1 only
  { title: 'Error traces', Page: ErrorTracesPage }, // 21.031 (Salem A): user id 1 only
  { title: 'Error trace detail', Page: ErrorTraceDetailPage }, // 21.031 (Salem A): user id 1 only
  { title: 'Million-Pixel', Page: MillionPixelTrafficPage }, // 22.038 (Salem): page 20, user id 1 only
  { title: 'TheGardenBux', Page: GardenBuxTrafficPage }, // 22.041 (Salem D): page 21, every Traffic viewer, watch only
  { title: 'UnionWaterfall#11', Page: WaterfallTrafficPage }, // README-UnionWaterfall11.md (V5.01.01): page 22, every Traffic viewer, watch only
  { title: 'Chat', Page: ChatTrafficPage }, // 22.083: page 23, every Traffic viewer, watch only
];

const HealthPage = ({ index }: { index: number }) => {
  const entry = HEALTH_PAGES[index];
  return entry ? <entry.Page /> : null;
};
export default HealthPage;
