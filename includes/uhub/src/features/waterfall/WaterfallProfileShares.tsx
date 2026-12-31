// V5.01.01 (Salem, Dec 30) + README-UnionWaterfall11.md section 6.10: the U$ button at the bottom left of a member's profile.
// Pressed by someone else: a 3x3 endless grid of the job shares and job pictures that member (a person or a business) put on
// UnionWaterfall#11, newest first, only the last 14 days (GET /api/waterfall/people/:id/posts). So when someone likes one posting,
// they can see that person's or business's other postings. Anonymous "Looking for Workers" tiles are never listed: a tile has no name.
// It opens INSIDE the profile window (the profile is a Radix dialog, which blocks clicks on anything portaled outside it).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, Flag } from 'lucide-react';
import { showUhubToast } from '../../lib/uhub-toast';
import { trackWaterfall } from '../../lib/site-monitor';
import UDollarLogo from './UDollarLogo';
import { JobTile, TileSkeleton } from './WaterfallTiles';
import { call, postJson, type Job } from './waterfall-api';

type Page = { jobs: Job[]; more: boolean; next: number; days: number; hidden?: boolean };

export function WaterfallProfileSharesGrid({ memberId, username, onClose }: { memberId: number; username: string; onClose: () => void }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [next, setNext] = useState(0);
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [picture, setPicture] = useState<Job | null>(null);
  const [hidden, setHidden] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const busy = useRef(false);

  const loadPage = useCallback(async (from: number) => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      const page = await call<Page>(`/api/waterfall/people/${memberId}/posts?offset=${from}`);
      setJobs(list => (from ? [...list, ...page.jobs] : page.jobs));
      setMore(page.more);
      setNext(page.next);
      setHidden(!!page.hidden);
      setError('');
    } catch (problem) { setError((problem as Error).message || 'Could not load these job shares.'); setMore(false); }
    finally { busy.current = false; setLoading(false); }
  }, [memberId]);

  useEffect(() => { trackWaterfall('profile shares'); void loadPage(0); }, [loadPage]);
  useEffect(() => {
    if (!sentinel.current) return undefined;
    const watcher = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting) && more && !loading) void loadPage(next); }, { root: scroller.current, rootMargin: '300px' });
    watcher.observe(sentinel.current);
    return () => watcher.disconnect();
  }, [more, loading, next, loadPage]);

  const apply = async (job: Job) => {
    trackWaterfall('apply');
    if (!job.applyInside && job.url) window.open(job.url, '_blank', 'noopener,noreferrer'); // in the click itself, or the browser blocks the new tab
    try {
      const answer = await postJson<{ example?: boolean; note?: string }>(`/api/waterfall/posts/${job.id}/apply`);
      if (answer.example) { showUhubToast(answer.note || 'Example posting: nothing was sent.'); return; }
      setJobs(list => list.map(j => (j.id === job.id ? { ...j, applied: true } : j)));
      if (job.applyInside) showUhubToast(`Applied to ${job.business?.name || 'the business'}. They hear through umiMail; your name stays hidden.`);
      else if (!job.url) showUhubToast(answer.note || 'Saved as applied. Apply where the picture says, or on the company website.');
    } catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
  };
  const report = async (postId: number) => {
    const reason = window.prompt('What is wrong with this posting? (fake, scam, under the pay floor, other)');
    if (!reason?.trim()) return;
    try { await postJson('/api/waterfall/report', { postId, reason }); trackWaterfall('report'); showUhubToast('Thank you. An admin will look at it.'); }
    catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
  };

  return (
    <div className="absolute inset-0 z-50 flex flex-col rounded-[inherit] bg-[#0b0b0f] text-white" role="region" aria-label={`${username}'s job shares on UnionWaterfall#11`} data-waterfall-profile-shares>
      <div className="flex items-center gap-2 border-b border-gray-800 p-2 pr-12">
        <UDollarLogo size={32} className="shrink-0" />
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-[0.24em] text-pink-300">UnionWaterfall#11</p>
          <p className="truncate text-sm font-bold">{username}'s job shares: the last 14 days</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close the job shares" className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black ring-1 ring-white/20 hover:bg-gray-800" data-waterfall-profile-shares-close><X className="h-4 w-4" /></button>
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto p-2 sm:p-3">
        {error && <p role="alert" className="mb-2 text-sm text-orange-300">{error}</p>}
        {hidden && <p className="p-4 text-center text-sm text-gray-400" data-waterfall-profile-shares-hidden>{username} keeps their job shares private.</p>}
        {!loading && !error && !hidden && !jobs.length && <p className="p-4 text-center text-sm text-gray-400">No job shares from {username} in the last 14 days.</p>}
        <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
          {jobs.map((job, i) => <JobTile key={`${job.id}-${i}`} job={job} loggedIn onApply={j => void apply(j)} onOpenPicture={j => { trackWaterfall('open screenshot'); setPicture(j); }} />)}
          {loading && Array.from({ length: jobs.length ? 3 : 9 }, (_, i) => <TileSkeleton key={`s${i}`} />)}
        </div>
        <div ref={sentinel} className="h-4" />
      </div>
      {picture && <div className="absolute inset-0 z-10 flex items-center justify-center rounded-[inherit] bg-black/90 p-3" onClick={() => setPicture(null)} data-waterfall-picture-view>
        <div className="relative max-h-full max-w-3xl" onClick={e => e.stopPropagation()}>
          <button type="button" onClick={() => setPicture(null)} aria-label="Close the screenshot" className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-black ring-1 ring-white/20"><X className="h-4 w-4" /></button>
          <img src={picture.pictureOriginal || picture.picture || ''} alt={picture.title || 'Job screenshot'} className="max-h-[75vh] max-w-full rounded object-contain" />
          <div className="mt-1 flex justify-between text-xs text-gray-300"><span>{picture.title}</span><button type="button" onClick={() => void report(picture.id)} className="inline-flex items-center gap-1 text-red-300"><Flag className="h-3 w-3" /> Report</button></div>
        </div>
      </div>}
    </div>
  );
}

export default WaterfallProfileSharesGrid;
