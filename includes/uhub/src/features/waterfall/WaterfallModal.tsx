// README-UnionWaterfall11.md (V5.01.01 ItBegins) + README-UnionWaterfall11.md: TheWaterfallButton's window, UnionWaterfall#11.
// Opened like Button 18's Snake window (a window over the uHub), from the phones' bottom-bar rotation (Food Pantry → TheWaterfallButton →
// Coming Soon) and from desktop button 20 (button page 2; v5.01.02, was 24). Loaded only when opened.
//   Top left: Salem's words about the board. Two tabs, each an endless grid of rows of three: "Looking for Work" (jobs) and
//   "Looking for Workers" (anonymous tiles). A search box filters by words (never by name, gender or picture: tiles have none).
//   Right: WaterfallRightPanel (share a link / picture, traffic, your tile, business card, your postings). On phones the right panel is
//   the second view ("Share & my tile").
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Search, Briefcase, Users, Flag, Send } from 'lucide-react';
import { uhubPortalRoot } from '../../lib/uhub-portal';
import { useAuth } from '../../hooks/useAuth';
import { showUhubToast } from '../../lib/uhub-toast';
import { trackWaterfall } from '../../lib/site-monitor';
import UDollarLogo from './UDollarLogo';
import { JobTile, WorkerTile, TileSkeleton } from './WaterfallTiles';
import WaterfallRightPanel from './WaterfallRightPanel';
import { call, postJson, viewerKey, newSeed, TIER_LOOK, type Job, type Worker, type Me, type Experience } from './waterfall-api';
const WaterfallTraffic = React.lazy(() => import('./WaterfallTraffic'));
const WaterfallThreads = React.lazy(() => import('./WaterfallThreads'));

const INTRO_START = 'This is a Job Board For $30.22+ and/or $62,500+ work. Post any work you see of that range here; and:';
const SOURCES: [string, string][] = [['', 'All sites'], ['business', 'Business postings'], ['linkedin', 'LinkedIn'], ['indeed', 'Indeed'], ['ziprecruiter', 'ZipRecruiter'],
  ['glassdoor', 'Glassdoor'], ['usajobs', 'USAJobs'], ['company', 'Company websites'], ['picture', 'Screenshots']];
type Tab = 'work' | 'workers';
type Cv = Worker & { cv: string; updatedAt: string; experience: Experience[] };

export default function WaterfallModal({ onClose, onOpenAuthModal }: { onClose: () => void; onOpenAuthModal: (mode: 'login' | 'signup') => void }) {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('work');
  const [phoneView, setPhoneView] = useState<'board' | 'panel'>('board');
  const [query, setQuery] = useState('');
  const [typed, setTyped] = useState('');
  const [source, setSource] = useState('');
  const [seed, setSeed] = useState(newSeed);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [next, setNext] = useState(0);
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [me, setMe] = useState<Me | null>(null);
  const [picture, setPicture] = useState<Job | null>(null);
  const [cv, setCv] = useState<{ profile: Cv; canMessage: boolean } | null>(null);
  const [message, setMessage] = useState('');
  const [trafficOpen, setTrafficOpen] = useState(false);
  const [threadsOpen, setThreadsOpen] = useState<null | { id: number | null }>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);
  const seenQueue = useRef<{ post: Set<number>; profile: Set<number> }>({ post: new Set(), profile: new Set() });
  const seenSent = useRef<Set<string>>(new Set());

  const loadMe = useCallback(() => { if (user) call<Me>('/api/waterfall/me').then(setMe).catch(() => setMe(null)); else setMe(null); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { trackWaterfall('open'); loadMe(); }, [loadMe]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !picture && !cv && !trafficOpen && !threadsOpen) close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const close = () => { trackWaterfall('close'); flushSeen(); onClose(); };

  const loadPage = useCallback(async (from: number, reset: boolean) => {
    const id = ++requestId.current;
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams({ seed, offset: String(from) });
      if (query) params.set('q', query);
      if (tab === 'work' && source) params.set('source', source);
      const answer = await call<{ jobs?: Job[]; workers?: Worker[]; more: boolean; next: number }>(`/api/waterfall/feed/${tab === 'work' ? 'jobs' : 'workers'}?${params}`);
      if (id !== requestId.current) return;
      if (tab === 'work') setJobs(list => (reset ? answer.jobs || [] : [...list, ...(answer.jobs || [])]));
      else setWorkers(list => (reset ? answer.workers || [] : [...list, ...(answer.workers || [])]));
      setMore(answer.more); setNext(answer.next);
      if (from > 0) trackWaterfall('load more');
    } catch (problem) { if (id === requestId.current) setError((problem as Error).message); } finally { if (id === requestId.current) setLoading(false); }
  }, [seed, query, tab, source]);
  useEffect(() => { setJobs([]); setWorkers([]); setNext(0); setMore(true); scroller.current?.scrollTo({ top: 0 }); void loadPage(0, true); }, [loadPage]);

  // the endless scroll: the next page loads when the bottom comes near
  useEffect(() => {
    const target = sentinel.current;
    if (!target) return;
    const watcher = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting) && more && !loading) void loadPage(next, false); }, { root: scroller.current, rootMargin: '400px' });
    watcher.observe(target);
    return () => watcher.disconnect();
  }, [more, loading, next, loadPage]);

  // tiles that were on screen for a second count as "looked at" (once a day per viewer; the server checks again)
  function flushSeen() {
    for (const kind of ['post', 'profile'] as const) {
      const ids = [...seenQueue.current[kind]];
      seenQueue.current[kind].clear();
      if (ids.length) void postJson('/api/waterfall/seen', { kind, ids, viewer: viewerKey() }).catch(() => undefined);
    }
  }
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const timers = new Map<Element, number>();
    const watcher = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const el = entry.target as HTMLElement;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          if (!timers.has(el)) timers.set(el, window.setTimeout(() => {
            const kind = el.dataset.waterfallJob ? 'post' : 'profile';
            const id = Number(el.dataset.waterfallJob || el.dataset.waterfallWorker);
            const key = `${kind}:${id}`;
            if (id && !seenSent.current.has(key)) { seenSent.current.add(key); seenQueue.current[kind].add(id); }
          }, 1000));
        } else if (timers.has(el)) { window.clearTimeout(timers.get(el)); timers.delete(el); }
      }
    }, { root, threshold: [0, 0.5] });
    root.querySelectorAll('[data-waterfall-job],[data-waterfall-worker]').forEach(el => watcher.observe(el));
    const flusher = window.setInterval(flushSeen, 5000);
    return () => { watcher.disconnect(); timers.forEach(t => window.clearTimeout(t)); window.clearInterval(flusher); };
  }, [jobs, workers]);

  const apply = async (job: Job) => {
    if (!user) { showUhubToast('Log in to apply. Anyone can look; members apply.', { tone: 'orange' }); onOpenAuthModal('login'); return; }
    trackWaterfall('apply');
    // a link opens straight away (a new tab must open in the click itself, or the browser blocks it); the apply is recorded beside it
    if (!job.applyInside && job.url) window.open(job.url, '_blank', 'noopener,noreferrer');
    try {
      const answer = await postJson<{ applied: boolean; example?: boolean; note?: string; threadId?: number | null; url?: string | null; companyWebsite?: string | null }>(`/api/waterfall/posts/${job.id}/apply`);
      if (answer.example) { showUhubToast(answer.note || 'Example posting: nothing was sent.'); return; }
      setJobs(list => list.map(j => (j.id === job.id ? { ...j, applied: true } : j)));
      if (job.applyInside) { showUhubToast(`Applied to ${job.business?.name || 'the business'}. They hear through umiMail; your name stays hidden.`); loadMe(); }
      else if (!job.url) showUhubToast(answer.note || 'Saved as applied. Apply where the picture says, or on the company website.');
      else if (job.companyWebsite) showUhubToast("Tip: applying on the company's own website puts you in a different pile.");
    } catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
  };
  const openCv = async (worker: Worker) => {
    trackWaterfall('open cv');
    try { const answer = await postJson<{ profile: Cv; canMessage: boolean }>(`/api/waterfall/profiles/${worker.id}/open`, { viewer: viewerKey() }); setCv(answer); setMessage(''); }
    catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
  };
  const sendFirstMessage = async () => {
    if (!cv || !message.trim()) return;
    try { const answer = await postJson<{ threadId: number }>('/api/waterfall/threads', { profileId: cv.profile.id, body: message.trim() }); trackWaterfall('message'); setCv(null); setThreadsOpen({ id: answer.threadId }); }
    catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
  };
  const report = async (kind: 'postId' | 'profileId', id: number) => {
    if (!user) { onOpenAuthModal('login'); return; }
    const reason = window.prompt('What is wrong with it? (an admin reads this)') || '';
    if (!reason.trim()) return;
    try { await postJson('/api/waterfall/report', { [kind]: id, reason }); trackWaterfall('report'); showUhubToast('Thank you. An admin will look at it.'); }
    catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
  };

  const list = tab === 'work' ? jobs : workers;
  return createPortal(
    <div className="fixed inset-0 z-[2147483000] flex items-center justify-center bg-black/80 p-1 sm:p-3" data-waterfall-window>
      <div role="dialog" aria-modal="true" aria-label="UnionWaterfall#11" className="relative flex h-[96vh] w-full max-w-[1400px] flex-col overflow-hidden rounded-2xl border border-pink-400/40 bg-[#0b0b0f] text-white shadow-2xl shadow-pink-500/20">
        <button type="button" onClick={close} aria-label="Close UnionWaterfall#11" className="absolute right-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black text-white ring-1 ring-white/20 hover:bg-gray-800" data-waterfall-close><X className="h-4 w-4" /></button>
        {/* top left: what the board is (Salem's words) */}
        <header className="flex items-start gap-2 border-b border-gray-800 p-2 pr-12 sm:p-3 sm:pr-14">
          <UDollarLogo size={40} className="shrink-0" />
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-[0.24em] text-pink-300">UnionWaterfall#11</p>
            <p className="text-xs leading-snug text-gray-200 sm:text-sm" data-waterfall-intro>
              {INTRO_START} <button type="button" onClick={() => setTab('workers')} className="font-bold text-pink-200 underline">"Find People Looking For Work"</button> only in that Range+ here. in: "UnionWaterfall#11".
            </p>
          </div>
        </header>
        <div className="flex flex-wrap items-center gap-1 border-b border-gray-800 px-2 py-1.5 sm:gap-2 sm:px-3">
          <div className="flex gap-1" role="tablist" aria-label="UnionWaterfall#11 tabs">
            <button type="button" role="tab" aria-selected={tab === 'work'} onClick={() => { setTab('work'); setPhoneView('board'); trackWaterfall('tab work'); }}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-bold sm:text-sm ${tab === 'work' ? 'uhub-waterfall-apply text-black' : 'border border-gray-700 text-gray-200'}`} data-waterfall-tab="work"><Briefcase className="h-4 w-4" /> Looking for Work</button>
            <button type="button" role="tab" aria-selected={tab === 'workers'} onClick={() => { setTab('workers'); setPhoneView('board'); trackWaterfall('tab workers'); }}
              className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-bold sm:text-sm ${tab === 'workers' ? 'uhub-waterfall-apply text-black' : 'border border-gray-700 text-gray-200'}`} data-waterfall-tab="workers"><Users className="h-4 w-4" /> Looking for Workers</button>
          </div>
          <form className="flex min-w-0 flex-1 items-center gap-1" onSubmit={event => { event.preventDefault(); setQuery(typed.trim()); setSeed(newSeed()); trackWaterfall('search'); }}>
            <input value={typed} onChange={e => setTyped(e.target.value.slice(0, 80))} placeholder={tab === 'work' ? 'Search jobs (title, company, place)' : 'Search people (e.g. nurse, project manager)'}
              className="min-w-0 flex-1 rounded border border-gray-700 bg-black px-2 py-1 text-xs text-white" data-waterfall-search />
            <button type="submit" aria-label="Search" className="rounded border border-gray-700 p-1"><Search className="h-4 w-4" /></button>
            {query && <button type="button" onClick={() => { setTyped(''); setQuery(''); }} className="text-xs text-gray-400 underline">clear</button>}
          </form>
          {tab === 'work' && <select value={source} onChange={e => setSource(e.target.value)} aria-label="Job site" className="rounded border border-gray-700 bg-black px-1 py-1 text-xs text-white">
            {SOURCES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>}
          <button type="button" className="rounded border border-pink-400/60 px-2 py-1 text-xs text-pink-100 md:hidden" onClick={() => setPhoneView(v => (v === 'board' ? 'panel' : 'board'))} data-waterfall-phone-switch>
            {phoneView === 'board' ? 'Share & my tile' : 'Back to the board'}
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <div ref={scroller} className={`min-h-0 flex-1 overflow-y-auto p-1.5 sm:p-3 ${phoneView === 'panel' ? 'hidden md:block' : ''}`} data-waterfall-grid={tab}>
            {tab === 'workers' && <p className="mb-2 text-[11px] text-gray-400">No names, genders or pictures here, on purpose. Businesses read what people do and have done; a person shows their name only if they choose to.</p>}
            {error && <p className="mb-2 rounded bg-red-900/50 p-2 text-sm text-red-100">{error}</p>}
            <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
              {tab === 'work' ? jobs.map((job, i) => <JobTile key={`${job.id}-${i}`} job={job} loggedIn={!!user} onApply={j => void apply(j)} onOpenPicture={j => { trackWaterfall('open screenshot'); setPicture(j); }} />)
                : workers.map((worker, i) => <WorkerTile key={`${worker.id}-${i}`} worker={worker} onOpen={w => void openCv(w)} />)}
              {loading && Array.from({ length: list.length ? 3 : 9 }, (_, i) => <TileSkeleton key={`s${i}`} />)}
            </div>
            {!loading && !list.length && !error && <p className="mt-6 text-center text-sm text-gray-400">{query ? 'Nothing matches those words yet.' : tab === 'work' ? 'No jobs yet. Be the first to share one (right panel).' : 'Nobody has filled out a tile yet. Fill out yours in the right panel.'}</p>}
            <div ref={sentinel} className="h-8" aria-hidden="true" />
          </div>
          <div className={`w-full shrink-0 border-l border-gray-800 md:w-[340px] ${phoneView === 'panel' ? 'block' : 'hidden md:block'} min-h-0 overflow-y-auto`}>
            <WaterfallRightPanel me={me} loggedIn={!!user} onNeedLogin={onOpenAuthModal} onChanged={() => { loadMe(); setSeed(newSeed()); }}
              onOpenTraffic={() => setTrafficOpen(true)} onOpenThreads={() => setThreadsOpen({ id: null })} />
          </div>
        </div>
      </div>

      {picture && <div className="fixed inset-0 z-[2147483600] flex items-center justify-center bg-black/90 p-3" onClick={() => setPicture(null)} data-waterfall-picture-view>
        <div className="relative max-h-full max-w-3xl" onClick={e => e.stopPropagation()}>
          <button type="button" onClick={() => setPicture(null)} aria-label="Close the screenshot" className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-black ring-1 ring-white/20"><X className="h-4 w-4" /></button>
          <img src={picture.pictureOriginal || picture.picture || ''} alt={picture.title || 'Job screenshot'} className="max-h-[85vh] max-w-full rounded object-contain" />
          <div className="mt-1 flex justify-between text-xs text-gray-300"><span>{picture.title}</span><button type="button" onClick={() => void report('postId', picture.id)} className="inline-flex items-center gap-1 text-red-300"><Flag className="h-3 w-3" /> Report</button></div>
        </div>
      </div>}

      {cv && <div className="fixed inset-0 z-[2147483600] flex items-center justify-center bg-black/85 p-3" onClick={() => setCv(null)} data-waterfall-cv>
        <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-lg border-2 p-3" style={{ background: TIER_LOOK[cv.profile.tier].background, borderColor: TIER_LOOK[cv.profile.tier].border, color: TIER_LOOK[cv.profile.tier].text }} onClick={e => e.stopPropagation()}>
          <div className="flex items-start justify-between gap-2">
            <div><p className="text-xs font-bold" style={{ color: TIER_LOOK[cv.profile.tier].accent }}>{cv.profile.code} · {cv.profile.tierName}{cv.profile.isAi ? ' · AI agent' : ''}</p><h3 className="text-lg font-extrabold">{cv.profile.headline}</h3></div>
            <button type="button" onClick={() => setCv(null)} aria-label="Close" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black text-white ring-1 ring-white/20"><X className="h-4 w-4" /></button>
          </div>
          <ul className="mt-2 space-y-1 text-sm">{cv.profile.experience.map((e, i) => <li key={i}><b>{e.role}</b>{e.years ? ` · ${e.years} yr${e.years === 1 ? '' : 's'}` : ''}{e.where ? ` · ${e.where}` : ''}{e.notes ? <span className="block text-xs opacity-80">{e.notes}</span> : null}</li>)}</ul>
          {cv.profile.skills && <p className="mt-2 text-xs"><b>Skills:</b> {cv.profile.skills}</p>}
          {cv.profile.cv && <p className="mt-2 whitespace-pre-wrap rounded bg-black/30 p-2 text-xs">{cv.profile.cv}</p>}
          {cv.canMessage && <form className="mt-2 flex gap-1" onSubmit={e => { e.preventDefault(); void sendFirstMessage(); }}>
            <input value={message} onChange={e => setMessage(e.target.value.slice(0, 2000))} placeholder="Write to this person (they hear through umiMail)" className="min-w-0 flex-1 rounded border border-gray-600 bg-black px-2 py-1 text-xs text-white" />
            <button type="submit" className="uhub-waterfall-apply inline-flex items-center gap-1 rounded px-2 text-xs font-bold text-black" data-waterfall-message><Send className="h-3 w-3" /> Send</button>
          </form>}
          {!cv.canMessage && !cv.profile.mine && <p className="mt-2 text-[11px] opacity-80">Verified businesses can write to this person from here.</p>}
          {!cv.profile.mine && <button type="button" onClick={() => void report('profileId', cv.profile.id)} className="mt-2 inline-flex items-center gap-1 text-xs text-red-700"><Flag className="h-3 w-3" /> Report this tile</button>}
        </div>
      </div>}

      <React.Suspense fallback={null}>
        {trafficOpen && <WaterfallTraffic onClose={() => setTrafficOpen(false)} />}
        {threadsOpen && <WaterfallThreads openId={threadsOpen.id} onClose={() => { setThreadsOpen(null); loadMe(); }} />}
      </React.Suspense>
    </div>, uhubPortalRoot());
}
