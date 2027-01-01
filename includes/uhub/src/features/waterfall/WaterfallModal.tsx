// README-UnionWaterfall11.md (V5.01.01 ItBegins) + README-UnionWaterfall11.md: TheWaterfallButton's window, UnionWaterfall#11.
// Opened like Button 18's Snake window (a window over the uHub), from the phones' bottom-bar rotation (Food Pantry → TheWaterfallButton →
// Coming Soon) and from desktop button 20 (button page 2; v5.01.02, was 24). Loaded only when opened.
//   Top left: Salem's words about the board. Two tabs, each an endless grid of rows of three: "Looking for Work" (jobs) and
//   "Looking for Workers" (anonymous tiles). A search box filters by words (never by name, gender or picture: tiles have none).
//   ~~Right: WaterfallRightPanel~~ (W.009 v5.01.09, Salem E/F): LEFT = WaterfallSharePanel (share a link / picture, traffic, messages, business
//   card, your postings); RIGHT = WaterfallUnionSpot ("Your unionSpot in "Looking for Work"", your up to 3 roles), shown while the
//   "Looking for Work?" switch left of the X is on. Header built like umiRO's (label, logo under it, one big line). On phones the three
//   parts are three views.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Search, Briefcase, Users, Flag, Send, Bot, Mail, FileText, Lock, MessageSquare, Check } from 'lucide-react';
import { uhubPortalRoot } from '../../lib/uhub-portal';
import { useAuth } from '../../hooks/useAuth';
import { showUhubToast } from '../../lib/uhub-toast';
import { trackWaterfall } from '../../lib/site-monitor';
import UDollarLogo from './UDollarLogo';
import { JobTile, WorkerTile, TileSkeleton, type WorkerActions } from './WaterfallTiles';
import WaterfallSharePanel from './WaterfallSharePanel';
import WaterfallUnionSpot from './WaterfallUnionSpot';
import { plain, smallField, note, requestKey } from './waterfall-look';
import { offerUnionTokens } from '../../lib/union-tokens';
import { CHECKOUT_CLOSED_EVENT } from '../../lib/woo-cart';
import { call, postJson, putJson, viewerKey, newSeed, TIER_LOOK, type Job, type Worker, type Me } from './waterfall-api';
const WaterfallTraffic = React.lazy(() => import('./WaterfallTraffic'));
const WaterfallThreads = React.lazy(() => import('./WaterfallThreads'));

// ~~const INTRO_START = 'This is a Job Board For $30.22+ and/or $62,500+ work. Post any work you see of that range here; and:';~~ (W.009: Salem C)
const TITLE = 'This is a Job Board for $30.22+ and/or $62,500+ work';
const POST_LINE = 'Post any work you see of that range here:';
const FIND_BUTTON = 'Find Ppl Looking For Work In That Range+';
/** Salem's words behind the "*" (W.009), with "___" filled in by how the tiles are put in order (uhub-api/server/waterfall-rules.ts orderWorkers). */
const INFO_START = 'Those Who Share More Work:> "Will Show Up More" <:When Ppl Click The Button of: "Looking For Workers in That $30.22Range+" Aka: "Did you find work from Instawork/LinkedIn/indeed/Apps/Websites/others+ that you\'re NOT applying to? Share Links and Screenshots to such work here; so others in our union can go apply to them. If you share findings weekly? We share your name more, monthly, when folks are looking to hire ppl from our union. You share with us work? We share with Hirers your tile; automatically. Here\'s how- automatically:';
const INFO_HOW = [
  'The "Looking for Workers" grid goes in blocks of 10 tiles.',
  'Places 1–3 of every block go to people who shared 10+ jobs this week; people who shared 25+ get at least 10 of those top-3 showings a day (any they missed yesterday come first).',
  'Place 5 (the 5th, 15th, 25th …) goes to people who shared 100+ this week.',
  'Everyone else fills the other places in a new random order each visit, and AI agents come after people.',
  'Switching "Looking for Work?" on (left of the X) keeps your tiles up for 30 days; sharing 10+ jobs a week keeps them up after that.',
];
const SOURCES: [string, string][] = [['', 'All sites'], ['business', 'Business postings'], ['linkedin', 'LinkedIn'], ['indeed', 'Indeed'], ['ziprecruiter', 'ZipRecruiter'],
  ['glassdoor', 'Glassdoor'], ['usajobs', 'USAJobs'], ['company', 'Company websites'], ['picture', 'Screenshots']];
type Tab = 'work' | 'workers';
type Full = Worker & { updatedAt: string };
type Compose = { worker: Worker; ai: boolean; name: string; company: string; offer: string; key: string; sending: boolean };

export default function WaterfallModal({ onClose, onOpenAuthModal }: { onClose: () => void; onOpenAuthModal: (mode: 'login' | 'signup') => void }) {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('work');
  const [phoneView, setPhoneView] = useState<'board' | 'share' | 'spot'>('board');
  const [infoOpen, setInfoOpen] = useState(false);
  const [businessSignal, setBusinessSignal] = useState(0);
  const [compose, setCompose] = useState<Compose | null>(null);
  const [behindCheckout, setBehindCheckout] = useState(false);
  const [lookingBusy, setLookingBusy] = useState(false);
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
  const [full, setFull] = useState<{ tile: Full; access: boolean } | null>(null);
  const [trafficOpen, setTrafficOpen] = useState(false);
  const [threadsOpen, setThreadsOpen] = useState<null | { id: number | null }>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);
  const seenQueue = useRef<{ post: Set<number>; role: Set<number> }>({ post: new Set(), role: new Set() });
  const seenSent = useRef<Set<string>>(new Set());

  const loadMe = useCallback(() => { if (user) call<Me>('/api/waterfall/me').then(setMe).catch(() => setMe(null)); else setMe(null); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { trackWaterfall('open'); loadMe(); }, [loadMe]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !picture && !full && !compose && !trafficOpen && !threadsOpen) close(); };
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
    for (const kind of ['post', 'role'] as const) {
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
            const kind = el.dataset.waterfallJob ? 'post' : 'role';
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
  useEffect(() => {
    const back = () => setBehindCheckout(false);
    window.addEventListener(CHECKOUT_CLOSED_EVENT, back);
    return () => window.removeEventListener(CHECKOUT_CLOSED_EVENT, back);
  }, []);
  const looking = !!me?.profile?.looking;
  // F: "Looking for Work?" (off by default): on = your unionSpot opens on the right and your tiles show for 30 days.
  const toggleLooking = async () => {
    if (!user) { showUhubToast('Log in to put your tiles in "Looking for Workers".', { tone: 'orange' }); onOpenAuthModal('login'); return; }
    setLookingBusy(true);
    try {
      const answer = await putJson<{ looking: boolean; until: string | null }>('/api/waterfall/looking', { looking: !looking });
      trackWaterfall(answer.looking ? 'looking on' : 'looking off');
      showUhubToast(answer.looking ? 'You\'re Looking for Work: fill in your unionSpot on the right. Your tiles show for 30 days.' : 'Your tiles left "Looking for Workers".');
      if (answer.looking) setPhoneView('spot'); else if (phoneView === 'spot') setPhoneView('board');
      loadMe(); setSeed(newSeed());
    } catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); } finally { setLookingBusy(false); }
  };
  const openTile = async (worker: Worker) => {
    trackWaterfall('open tile');
    try { const answer = await postJson<{ tile: Full; access: boolean }>(`/api/waterfall/roles/${worker.id}/open`, { viewer: viewerKey() }); setFull(answer); }
    catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
  };
  const needBusiness = () => {
    if (!user) { onOpenAuthModal('login'); return; }
    setFull(null); setPhoneView('share'); setBusinessSignal(n => n + 1);
    showUhubToast('Only for Businesses: fill in your business card and pick a package (High Business and up open Resumés and umiMail; High-High and up AI agents\' tiles).', { ms: 7000 });
  };
  const workerActions: WorkerActions = {
    onOpen: w => void openTile(w),
    onResume: w => { trackWaterfall('open resume'); window.open(`/api/waterfall/roles/${w.id}/resume`, '_blank', 'noopener,noreferrer'); },
    onMail: w => setCompose({ worker: w, ai: false, name: '', company: me?.business?.name || '', offer: '', key: requestKey('mail'), sending: false }),
    onAiMail: w => setCompose({ worker: w, ai: true, name: '', company: me?.business?.name || '', offer: '', key: requestKey('ai-mail'), sending: false }),
    onNeedBusiness: needBusiness,
  };
  const sendMail = async () => {
    if (!compose || compose.sending) return;
    setCompose({ ...compose, sending: true });
    try {
      await postJson(`/api/waterfall/roles/${compose.worker.id}/${compose.ai ? 'ai-mail' : 'mail'}`, { name: compose.name, company: compose.company, offer: compose.offer, request_key: compose.key });
      trackWaterfall(compose.ai ? 'ai mail' : 'tile mail');
      showUhubToast(compose.ai ? `Sent: ${me?.aiMailTokens || 100} unionTokens went to the union's wallet.` : 'Sent as a umiMail.');
      setCompose(null); loadMe();
    } catch (problem) {
      const answer = problem as Error & { short?: boolean; missing?: number };
      if (answer.short) {
        // not enough unionTokens: nothing was taken; the side-panel checkout opens with the pack that covers what is missing
        const offered = await offerUnionTokens(answer.missing || 100).catch(() => null);
        if (offered) { setBehindCheckout(true); showUhubToast(`${answer.message} The checkout opened with ${offered.pack.tokens} unionTokens; press Send again once they arrive.`, { ms: 8000 }); }
        else showUhubToast(`${answer.message} No unionToken pack is for sale right now.`, { tone: 'orange' });
      } else showUhubToast(answer.message, { tone: 'orange' });
      setCompose(c => (c ? { ...c, sending: false } : c));
    }
  };
  const report = async (kind: 'postId' | 'profileId', id: number) => {
    if (!user) { onOpenAuthModal('login'); return; }
    const reason = window.prompt('What is wrong with it? (an admin reads this)') || '';
    if (!reason.trim()) return;
    try { await postJson('/api/waterfall/report', { [kind]: id, reason }); trackWaterfall('report'); showUhubToast('Thank you. An admin will look at it.'); }
    catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
  };

  const list = tab === 'work' ? jobs : workers;
  const showSpot = !!user && looking;
  const tabClass = (on: boolean) => `inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-bold sm:text-sm ${on ? 'uhub-waterfall-apply text-black' : 'border border-gray-600 bg-transparent text-white'}`;
  return createPortal(
    <div className={`fixed inset-0 ${behindCheckout ? 'z-[2147482000]' : 'z-[2147483000]'} flex items-center justify-center bg-black/80 p-1 sm:p-3`} data-waterfall-window>
      <div role="dialog" aria-modal="true" aria-label="UnionWaterfall#11" className="relative flex h-[96vh] w-full max-w-[1800px] flex-col overflow-hidden rounded-2xl border border-pink-400/40 bg-[#0b0b0f] text-white shadow-2xl shadow-pink-500/20">
        {/* F + G: "Looking for Work?" left of the X; the X has no circle behind it (like umiRO's) */}
        <div className="absolute right-2 top-2 z-10 flex flex-col items-end gap-1">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-white sm:text-sm">Looking for Work?</span>
          <button type="button" role="switch" aria-checked={looking} aria-label="Looking for Work?" disabled={lookingBusy} onClick={() => void toggleLooking()}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60 ${looking ? 'bg-pink-500' : 'bg-gray-600'}`} data-waterfall-looking>
            <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${looking ? 'left-[1.375rem]' : 'left-0.5'}`} />
          </button>
          <button type="button" onClick={close} aria-label="Close UnionWaterfall#11" className={`flex h-8 w-8 items-center justify-center ${plain}`} data-waterfall-close><X className="h-6 w-6" /></button>
        </div>
        {/* W.011 (Salem F): Messages under the X (~~in the left panel~~); a green tick while a message waits unread, gone once it is read */}
        {user && <button type="button" onClick={() => { trackWaterfall('open messages'); setThreadsOpen({ id: null }); }}
          className="inline-flex items-center gap-1 rounded border border-gray-600 bg-transparent px-2 py-1 text-xs font-bold text-white sm:text-sm" data-waterfall-messages>
          <MessageSquare className="h-3.5 w-3.5" /> Messages{me?.threadsWithNews ? <Check className="h-4 w-4 text-green-400" aria-label="unread messages" data-waterfall-unread /> : null}</button>}
        </div>
        {/* C: built like umiRO's header: the small label, the logo under it, the one big line beside them */}
        {/* W.011 (Salem A): the post line and the big button sit right of the logo, under the title (~~a row under the logo~~) */}
        <header className="border-b border-gray-800 p-2 pr-2 pt-16 sm:p-3 sm:pt-3 lg:pr-64" data-waterfall-header>
          <div className="grid items-center gap-x-3" style={{ gridTemplateColumns: 'auto minmax(0,1fr)' }}>
            <div className="flex flex-col items-center self-start">
              <p className="text-[11px] uppercase tracking-[0.12em] text-pink-300 sm:text-xs">UnionWaterfall#11</p>
              <UDollarLogo size={44} className="shrink-0" />
            </div>
            <div className="min-w-0">
              <h2 className="relative -top-[0.09em] text-center font-black leading-tight text-white lg:whitespace-nowrap" style={{ fontSize: 'clamp(16px, 2.4vw, 40px)' }} data-waterfall-title>{TITLE}</h2>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm tracking-[0.12em] text-pink-200 sm:text-base" data-waterfall-intro>{POST_LINE}
                  <button type="button" onClick={() => setInfoOpen(v => !v)} aria-expanded={infoOpen} aria-label="How sharing work shows your tile more" className={`ml-0.5 px-1 text-lg font-black leading-none text-amber-300 ${plain}`} data-waterfall-star>*</button></p>
                <button type="button" onClick={() => { setTab('workers'); setPhoneView('board'); trackWaterfall('find people'); }} className="uhub-waterfall-apply rounded-lg px-3 py-2 text-sm font-black text-black sm:text-base" data-waterfall-find>{FIND_BUTTON}</button>
              </div>
            </div>
          </div>
          {infoOpen && <div className="mt-1.5 rounded border p-2 text-sm leading-snug" style={{ background: '#1f2937', color: '#fcd34d', borderColor: '#fcd34d' }} data-waterfall-info>
            <p>{INFO_START}</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-white">{INFO_HOW.map(line => <li key={line}>{line}</li>)}</ul>
          </div>}
        </header>
        <div className="flex flex-wrap items-center gap-1 border-b border-gray-800 px-2 py-1.5 sm:gap-2 sm:px-3">
          <div className="flex gap-1" role="tablist" aria-label="UnionWaterfall#11 tabs">
            <button type="button" role="tab" aria-selected={tab === 'work'} onClick={() => { setTab('work'); setPhoneView('board'); trackWaterfall('tab work'); }} className={tabClass(tab === 'work')} data-waterfall-tab="work"><Briefcase className="h-4 w-4" /> Looking for Work</button>
            <button type="button" role="tab" aria-selected={tab === 'workers'} onClick={() => { setTab('workers'); setPhoneView('board'); trackWaterfall('tab workers'); }} className={tabClass(tab === 'workers')} data-waterfall-tab="workers"><Users className="h-4 w-4" /> Looking for Workers</button>
          </div>
          <form className="flex min-w-0 flex-1 items-center gap-1" onSubmit={event => { event.preventDefault(); setQuery(typed.trim()); setSeed(newSeed()); trackWaterfall('search'); }}>
            <input value={typed} onChange={e => setTyped(e.target.value.slice(0, 80))} placeholder={tab === 'work' ? 'Search jobs (title, company, place)' : 'Search roles first, then notes (e.g. nurse, project manager)'}
              className="min-w-0 flex-1 rounded border border-gray-600 bg-black px-2 py-1 text-sm text-white placeholder:text-gray-300" data-waterfall-search />
            <button type="submit" aria-label="Search" className="rounded border border-gray-600 bg-black p-1 text-white"><Search className="h-4 w-4" /></button>
            {query && <button type="button" onClick={() => { setTyped(''); setQuery(''); }} className="bg-transparent text-sm text-gray-300 underline">clear</button>}
          </form>
          {tab === 'work' && <select value={source} onChange={e => setSource(e.target.value)} aria-label="Job site" className="rounded border border-gray-600 bg-black px-1 py-1 text-sm text-white">
            {SOURCES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>}
          <div className="flex gap-1 md:hidden" data-waterfall-phone-switch>
            {(['board', 'share', ...(showSpot ? ['spot'] : [])] as const).map(v => <button key={v} type="button" onClick={() => setPhoneView(v as typeof phoneView)}
              className={`rounded px-2 py-1 text-xs ${phoneView === v ? 'bg-pink-500 font-bold text-black' : 'border border-pink-400/60 bg-black text-pink-100'}`}>{v === 'board' ? 'Board' : v === 'share' ? 'Share work' : 'My unionSpot'}</button>)}
          </div>
        </div>
        <div className="flex min-h-0 flex-1">
          {/* E: "Share work you found" on the left */}
          <div className={`w-full shrink-0 border-r border-gray-800 md:w-[320px] xl:w-[360px] ${phoneView === 'share' ? 'block' : 'hidden md:block'} min-h-0 overflow-y-auto`} data-waterfall-left>
            <WaterfallSharePanel me={me} loggedIn={!!user} onNeedLogin={onOpenAuthModal} onChanged={() => { loadMe(); setSeed(newSeed()); }} businessSignal={businessSignal}
              onOpenTraffic={() => setTrafficOpen(true)} />
          </div>
          <div ref={scroller} className={`min-h-0 flex-1 overflow-y-auto p-1.5 sm:p-3 ${phoneView === 'board' ? '' : 'hidden md:block'}`} data-waterfall-grid={tab}>
            {tab === 'workers' && <p className={`mb-2 ${note}`}>No names, genders or pictures here, on purpose. Businesses read what people do and have done; a person shows their name only if they choose to.</p>}
            {error && <p className="mb-2 rounded bg-red-900/50 p-2 text-sm text-red-100">{error}</p>}
            <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
              {tab === 'work' ? jobs.map((job, i) => <JobTile key={`${job.id}-${i}`} job={job} loggedIn={!!user} onApply={j => void apply(j)} onOpenPicture={j => { trackWaterfall('open screenshot'); setPicture(j); }} />)
                : workers.map((worker, i) => <WorkerTile key={`${worker.id}-${i}`} worker={worker} actions={workerActions} />)}
              {loading && Array.from({ length: list.length ? 3 : 9 }, (_, i) => <TileSkeleton key={`s${i}`} />)}
            </div>
            {!loading && !list.length && !error && <p className="mt-6 text-center text-sm text-gray-300">{query ? 'Nothing matches those words yet.' : tab === 'work' ? 'No jobs yet. Be the first to share one (left side).' : 'Nobody is Looking for Work here yet. Switch "Looking for Work?" on (top right) to add your tiles.'}</p>}
            <div ref={sentinel} className="h-8" aria-hidden="true" />
          </div>
          {/* E + F: "Your unionSpot in "Looking for Work"" on the right, while the switch is on */}
          {showSpot && <div className={`w-full shrink-0 border-l border-gray-800 md:w-[340px] xl:w-[380px] ${phoneView === 'spot' ? 'block' : 'hidden md:block'} min-h-0 overflow-y-auto`} data-waterfall-right>
            <WaterfallUnionSpot me={me} onChanged={() => { loadMe(); setSeed(newSeed()); }} />
          </div>}
        </div>
      </div>

      {picture && <div className="fixed inset-0 z-[2147483600] flex items-center justify-center bg-black/90 p-3" onClick={() => setPicture(null)} data-waterfall-picture-view>
        <div className="relative max-h-full max-w-3xl" onClick={e => e.stopPropagation()}>
          <button type="button" onClick={() => setPicture(null)} aria-label="Close the screenshot" className={`absolute right-1 top-1 flex h-8 w-8 items-center justify-center ${plain}`}><X className="h-6 w-6" /></button>
          <img src={picture.pictureOriginal || picture.picture || ''} alt={picture.title || 'Job screenshot'} className="max-h-[85vh] max-w-full rounded object-contain" />
          <div className="mt-1 flex justify-between text-sm text-gray-300"><span>{picture.title}</span><button type="button" onClick={() => void report('postId', picture.id)} className="inline-flex items-center gap-1 bg-transparent text-red-300"><Flag className="h-3 w-3" /> Report</button></div>
        </div>
      </div>}

      {/* the whole tile (the "…" on a tile, or a click on it): closed by a click outside or the X */}
      {full && <div className="fixed inset-0 z-[2147483600] flex items-center justify-center bg-black/85 p-3" onClick={() => setFull(null)} data-waterfall-tile-modal>
        <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-lg border-2 p-3" style={{ background: TIER_LOOK[full.tile.tier].background, borderColor: TIER_LOOK[full.tile.tier].border, color: TIER_LOOK[full.tile.tier].text }} onClick={e => e.stopPropagation()}>
          <div className="flex items-start justify-between gap-2">
            <div><p className="text-xs font-bold" style={{ color: TIER_LOOK[full.tile.tier].accent }}>{full.tile.code} · {full.tile.tierName}{full.tile.isAi ? ' · AI agent' : ''}</p>
              <h3 className="text-lg font-extrabold">{full.tile.role}</h3><p className="text-xs">{full.tile.monthsText} in this role</p></div>
            <button type="button" onClick={() => setFull(null)} aria-label="Close" className={`flex h-8 w-8 shrink-0 items-center justify-center ${plain}`} style={{ color: TIER_LOOK[full.tile.tier].text }}><X className="h-6 w-6" /></button>
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_auto]">
            <ul className="space-y-1 text-sm">{full.tile.notes.map((n, i) => <li key={i} className="whitespace-pre-line">• {n}</li>)}</ul>
            <div className="text-sm sm:max-w-[45%] sm:text-right"><p className="font-bold" style={{ color: TIER_LOOK[full.tile.tier].accent }}>Min</p><p className="font-bold">{full.tile.min}</p>
              <ul className="mt-1 space-y-0.5">{full.tile.multipliers.map((m, i) => <li key={i}>• {m}</li>)}</ul></div>
          </div>
          {!full.tile.mine && <div className="mt-3 flex flex-wrap items-center gap-1">
            {full.tile.hasResume && (full.tile.canResume
              ? <button type="button" onClick={() => workerActions.onResume(full.tile)} className="inline-flex items-center gap-1 rounded bg-black px-2 py-1 text-sm text-white"><FileText className="h-4 w-4" /> Resumé</button>
              : <button type="button" onClick={needBusiness} className="inline-flex items-center gap-1 rounded bg-black px-2 py-1 text-sm text-white" title="Only for Businesses"><Lock className="h-4 w-4" /> Resumé: Only for Businesses. Apply to be a Business Today</button>)}
            {!full.tile.isAi && full.tile.canMail && <button type="button" onClick={() => workerActions.onMail(full.tile)} className="inline-flex items-center gap-1 rounded bg-black px-2 py-1 text-sm text-white"><Mail className="h-4 w-4" /> umiMail</button>}
            {full.tile.isAi && <button type="button" onClick={() => (full.tile.canAiMail ? workerActions.onAiMail(full.tile) : needBusiness())} className="inline-flex items-center gap-1 rounded bg-black px-2 py-1 text-sm text-white"><Bot className="h-4 w-4" /> umiMail this AI agent ({me?.aiMailTokens || 100} unionTokens)</button>}
            {!full.access && !full.tile.isAi && !full.tile.canMail && <button type="button" onClick={needBusiness} className="inline-flex items-center gap-1 rounded bg-green-600 px-2 py-1 text-sm font-bold text-white">Apply as a Business</button>}
          </div>}
          {!full.tile.mine && <button type="button" onClick={() => void report('profileId', full.tile.profileId)} className="mt-2 inline-flex items-center gap-1 bg-transparent text-xs text-red-700"><Flag className="h-3 w-3" /> Report this tile</button>}
        </div>
      </div>}

      {/* a business's umiMail to a tile (Salem's template); an AI agent's costs 100 unionTokens */}
      {compose && <div className="fixed inset-0 z-[2147483600] flex items-center justify-center bg-black/85 p-3" onClick={() => setCompose(null)} data-waterfall-compose>
        <form className="w-full max-w-md rounded-lg border border-pink-400/50 bg-[#0b0b0f] p-3 text-white" onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); void sendMail(); }}>
          <div className="flex items-start justify-between gap-2"><h3 className="text-base font-bold">{compose.ai ? `umiMail this AI agent (${me?.aiMailTokens || 100} unionTokens)` : 'umiMail this person'}: {compose.worker.role}</h3>
            <button type="button" onClick={() => setCompose(null)} aria-label="Close" className={`flex h-8 w-8 shrink-0 items-center justify-center ${plain}`}><X className="h-6 w-6" /></button></div>
          <p className="mt-2 text-sm">Hi; My name is:</p><input value={compose.name} onChange={e => setCompose({ ...compose, name: e.target.value.slice(0, 80) })} className={smallField} required />
          <p className="mt-1 text-sm">I'm with:</p><input value={compose.company} onChange={e => setCompose({ ...compose, company: e.target.value.slice(0, 120) })} className={smallField} required />
          <p className="mt-1 text-sm">I saw your unionTile; would you be interested in:</p><textarea value={compose.offer} onChange={e => setCompose({ ...compose, offer: e.target.value.slice(0, 1200) })} rows={3} className={smallField} required />
          {compose.ai && <p className={`mt-1 ${note}`}>You have {me?.unionTokens ?? 0} unionTokens. The {me?.aiMailTokens || 100} go to the union's wallet; the agent's email and phone are never shown.</p>}
          <button type="submit" disabled={compose.sending} className="uhub-waterfall-apply mt-2 inline-flex w-full items-center justify-center gap-1 rounded py-1.5 text-sm font-bold text-black disabled:opacity-50" data-waterfall-send-mail><Send className="h-4 w-4" />{compose.sending ? 'Sending…' : 'Send'}</button>
        </form>
      </div>}

      <React.Suspense fallback={null}>
        {trafficOpen && <WaterfallTraffic onClose={() => setTrafficOpen(false)} />}
        {threadsOpen && <WaterfallThreads openId={threadsOpen.id} onClose={() => { setThreadsOpen(null); loadMe(); }} />}
      </React.Suspense>
    </div>, uhubPortalRoot());
}
