// README 13.042 (round 2, Salem): the TrafficButton's window. Page hits for the past day, week, 30, 90, 180 days and year,
// plus the last 30 days one by one. The counting is done by WordPress (wp-content/themes/astra-child/inc/uminion-traffic.php),
// which answers only for a high-high-high admin's uHub login. Loaded only when an admin opens it.
// Upgrade ideas: Quest 68.
// README 13.044 (Salem): "next page" / "previous page" buttons. Page 1 is this Traffic page; pages 2–9 are site health
// (HealthPages.tsx, loaded only when the admin moves past page 1): endpoints + uptime + tester, errors + the logs database,
// speed, clicks + time on page, databases, servers, connections, growth + capacity; 13.045: members + sign-ups, store + email.
import React, { Suspense, useEffect, useState } from 'react';
import { X, BarChart3, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { fetchWpStats, NOT_ALLOWED_TEXT } from '../../lib/traffic-viewer'; // 22.034
import { useAuth } from '../../hooks/useAuth'; // 22.034
import { hasNoUmiMatch } from '../../lib/umimatch-access'; // 22.039

const HealthPage = React.lazy(() => import('./HealthPages'));
// Same order as HEALTH_PAGES in HealthPages.tsx (written here too so the titles show before that file loads).
const PAGE_TITLES = ['Traffic', 'Endpoints + uptime', 'Errors + logs', 'Speed', 'Clicks + time on page', 'Databases', 'Servers', 'Connections', 'Growth + capacity', 'Members + sign-ups', 'Store + email',
  'UmiMatch', 'MemeBox', 'Databases + ports', // 13.046: + pages 12–14
  'UnionRadio', // 13.054: + page 15
  'unionTV + diagnostics', // 13.059: + page 16
  'Store sales', // 21.028: + page 17 (~~user id 1 only~~ 22.039: every Traffic viewer)
  'Error traces', 'Error trace detail', // 21.031: + pages 18–19 (~~user id 1 only~~ 22.039: every Traffic viewer)
  'Million-Pixel', // 22.038: + page 20 (~~user id 1 only~~ 22.039: every Traffic viewer)
  'TheGardenBux', // 22.041: + page 21 (every Traffic viewer, watch only)
  'UnionWaterfall#11']; // README-UnionWaterfall11.md (V5.01.01): + page 22 (every Traffic viewer, watch only)
PAGE_TITLES.push('Chat'); // 22.083 (Salem): + page 23 the uHome-Hub chat rooms, counts only (every Traffic viewer, watch only; HealthPages.tsx)
const UMIMATCH_PAGE = PAGE_TITLES.indexOf('UmiMatch'); // 22.039: hidden from uA (user id 10)

type Period = { label: string; days: number; hits: number; mobile: number; logged: number; visitors: number };
type Day = { day: string; hits: number; visitors: number };
type Stats = { periods: Period[]; days: Day[]; since: string | null; today: string };

const number = (value: number) => value.toLocaleString();
const dayLabel = (day: string, long = false) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, long
  ? { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }
  : { month: 'short', day: 'numeric' });

const TrafficModal = ({ onClose }: { onClose: () => void }) => {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState('');
  const [hovered, setHovered] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const [page, setPage] = useState(0);
  // ~~22.034 (Salem C): pages 17–19 (Store sales, Error traces) and 20 (Million-Pixel, 22.038) are user id 1's only, so other Traffic viewers (uA) get pages 1–16.~~
  // ~~const pageCount = useAuth().user?.id === 1 ? PAGE_TITLES.length : 16;~~ (out of date, 22.039)
  // 22.039 (Salem): "uA is complete, anything traffic related except umimatch he can see." Every admin with the Traffic button sees
  // every page; a limited admin (uA, user id 10) sees all but page 12 (UmiMatch). `page` stays the page's real number (0-based).
  const noUmiMatch = hasNoUmiMatch(useAuth().user);
  const pages = PAGE_TITLES.map((_, i) => i).filter(i => !(noUmiMatch && i === UMIMATCH_PAGE));
  const at = Math.max(0, pages.indexOf(page));
  const pageCount = pages.length;

  useEffect(() => {
    fetchWpStats('traffic') // 22.034: ~~'/?rest_route=/uminion/v1/traffic'~~ (top admin only); now every admin with the Traffic button
      .then(async response => {
        if (response.status === 401 || response.status === 403) throw new Error(NOT_ALLOWED_TEXT);
        if (!response.ok) throw new Error(`The traffic numbers could not be loaded (${response.status}).`);
        const data = await response.json() as Stats;
        if (!Array.isArray(data.periods) || !Array.isArray(data.days)) throw new Error('The traffic answer was not understood.');
        setStats(data);
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : 'The traffic numbers could not be loaded.'));
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const max = stats ? Math.max(1, ...stats.days.map(day => day.hits)) : 1;
  const shown = stats && hovered !== null ? stats.days[hovered] : null;

  // 22.036 (Salem C): 14px text everywhere in Traffic (uhub-admin-text14, index.css).
  return <div className="uhub-admin-text14 fixed inset-0 z-[100000] flex items-center justify-center bg-black/75 p-4" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-label={PAGE_TITLES[page]} className="uhub-traffic w-[94vw] max-w-4xl max-h-[90vh] overflow-y-auto rounded-md border border-gray-700 bg-black p-4 text-white">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-bold"><BarChart3 className="h-4 w-4" /> {PAGE_TITLES[page]}</h3>
        <Button type="button" variant="outline" size="icon" aria-label="Close Traffic" onClick={onClose}><X className="h-4 w-4" /></Button>
      </div>
      <nav className="mb-3 flex flex-wrap items-center gap-2" aria-label="Traffic pages">
        <Button type="button" variant="outline" size="sm" disabled={at === 0} onClick={() => setPage(pages[Math.max(0, at - 1)])}><ChevronLeft className="mr-1 h-4 w-4" />Previous page</Button>
        <select aria-label="Go to page" value={page} onChange={e => setPage(Number(e.target.value))} className="rounded border bg-gray-900 p-1 text-sm text-white" style={{ color: "#ffffff" }}>
          {pages.map(i => <option key={PAGE_TITLES[i]} value={i}>{i + 1}. {PAGE_TITLES[i]}</option>)}
        </select>
        <Button type="button" variant="outline" size="sm" disabled={at >= pageCount - 1} onClick={() => setPage(pages[Math.min(pageCount - 1, at + 1)])}>Next page<ChevronRight className="ml-1 h-4 w-4" /></Button>
        <span className="text-xs text-gray-400">{at + 1} of {pageCount}</span>
      </nav>
      {page > 0 && <Suspense fallback={<div className="h-40 animate-pulse rounded border border-gray-800 bg-gray-900" aria-busy="true" />}><HealthPage key={page} index={page - 1} /></Suspense>}
      {page === 0 && <>
      <p className="mb-3 text-xs text-gray-400">Page hits: every time someone lands on a page of uminion.com (front page, shop, cart…). Robots, background requests and missing pages are not counted.
        {stats && (stats.since ? ` Counting since ${new Date(stats.since.replace(' ', 'T')).toLocaleString()} (site time).` : ' Nothing counted yet: the first visit starts the count.')}</p>

      {error && <p role="alert" className="rounded border border-red-700 p-3 text-sm text-red-300">{error}</p>}
      {!stats && !error && <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-busy="true">
        {Array.from({ length: 6 }, (_, index) => <div key={index} className="h-20 animate-pulse rounded border border-gray-800 bg-gray-900" />)}
      </div>}

      {stats && <>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {stats.periods.map(period => <div key={period.label} className="rounded border p-2" style={{ borderColor: "#374151" }}>
            <div className="text-xs text-gray-400">{period.label}</div>
            <div className="text-2xl font-bold tabular-nums leading-tight">{number(period.hits)}</div>
            <div className="text-xs text-gray-400 tabular-nums">page hits</div>
            <div className="text-xs text-gray-300 tabular-nums">{number(period.visitors)} visitors · {number(period.mobile)} on phones</div>
          </div>)}
        </div>
        <p className="mt-1 text-[11px] text-gray-500">Visitors = different visitors each day, added up over the period (someone who comes on 3 days counts 3 times). "Past day" = hits in the last 24 hours and visitors so far today.</p>

        <div className="mt-4 rounded border p-3" style={{ borderColor: "#374151" }}>
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h4 className="text-sm font-semibold">Page hits per day, last 30 days</h4>
            <span className="text-xs text-gray-300 tabular-nums" aria-live="polite">{shown ? `${dayLabel(shown.day, true)}: ${number(shown.hits)} hits, ${number(shown.visitors)} visitors` : `Most in one day: ${number(Math.max(0, ...stats.days.map(day => day.hits)))}`}</span>
          </div>
          <div className="flex h-40 items-end border-b border-gray-600" role="img" aria-label="Page hits per day for the last 30 days. Press Show the numbers for the table." onPointerLeave={() => setHovered(null)}>
            {stats.days.map((day, index) => <div key={day.day} className="flex h-full flex-1 items-end px-[1px]" tabIndex={0}
              title={`${dayLabel(day.day, true)}: ${number(day.hits)} hits, ${number(day.visitors)} visitors`}
              onPointerEnter={() => setHovered(index)} onFocus={() => setHovered(index)} onBlur={() => setHovered(null)}
              onClick={() => setHovered(index)}>
              <span className="block w-full rounded-t" style={{ height: `${day.hits ? Math.max(1.5, day.hits / max * 100) : 0}%`, background: hovered === index ? '#93c5fd' : '#3b82f6' }} />
            </div>)}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-gray-400"><span>{dayLabel(stats.days[0].day)}</span><span>{dayLabel(stats.days[stats.days.length - 1].day)}</span></div>
        </div>

        <Button type="button" variant="outline" size="sm" className="mt-3" aria-expanded={showTable} onClick={() => setShowTable(open => !open)}>{showTable ? 'Hide the numbers' : 'Show the numbers'}</Button>
        {showTable && <table className="mt-2 w-full text-sm tabular-nums">
          <thead><tr className="text-left text-gray-400"><th className="py-1">Day</th><th className="py-1 text-right">Page hits</th><th className="py-1 text-right">Visitors</th></tr></thead>
          <tbody>{[...stats.days].reverse().map(day => <tr key={day.day} className="border-t border-gray-800">
            <td className="py-1">{dayLabel(day.day, true)}</td><td className="py-1 text-right">{number(day.hits)}</td><td className="py-1 text-right">{number(day.visitors)}</td>
          </tr>)}</tbody>
        </table>}
      </>}
      </>}
    </div>
  </div>;
};

export default TrafficModal;
