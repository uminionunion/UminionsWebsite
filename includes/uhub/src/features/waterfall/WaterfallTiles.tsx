// README-UnionWaterfall11.md (V5.01.01): the Spotify-style tiles of UnionWaterfall#11.
//   JobTile:    price top-left; company + location top-right (and the company's website under the location); the job title in the middle;
//               bottom-left the eye (opens a screenshot, like the eye in UnionSAM#20's rows) and the green "Verified" check of a verified
//               business; bottom-right the business posting's small green check and the Apply button. Colour = the job site (one per site),
//               the screenshot itself, or the business's own background picture (else light green to green, like the bumblebee).
//   WorkerTile: an anonymous person: tile code (W-XXXX), what they do, a few lines of experience. Never a name, gender, picture or location.
//               Colours by contributions this week: black/white/gray + gold, 10+ light blue and white, 25+ purple, 100+ light gold.
import React from 'react';
import { Eye, CheckCircle2, BadgeCheck, Bot, Send } from 'lucide-react';
import type { Job, Worker } from './waterfall-api';
import { TIER_LOOK, BUSINESS_BACKGROUND } from './waterfall-api';

const corner = 'max-w-[62%] truncate rounded bg-black/55 px-1 py-0.5 text-[10px] font-bold leading-tight text-white sm:text-xs';

export function JobTile({ job, loggedIn, onApply, onOpenPicture }: { job: Job; loggedIn: boolean; onApply: (job: Job) => void; onOpenPicture: (job: Job) => void }) {
  const biz = job.business;
  const picture = job.kind === 'picture' ? job.picture : biz?.background_url || null;
  const background = picture ? `linear-gradient(rgba(0,0,0,.35), rgba(0,0,0,.55)), url("${picture.replace(/"/g, '')}") center / cover no-repeat`
    : job.kind === 'business' ? BUSINESS_BACKGROUND : `linear-gradient(160deg, ${job.colour} 0%, ${job.colour}cc 55%, #0b0b0f 100%)`;
  return (
    <article className={`relative flex aspect-[3/4] min-w-0 flex-col overflow-hidden rounded-lg border p-1.5 text-white shadow sm:p-2 ${job.featured ? 'uhub-waterfall-featured' : ''}`}
      style={{ background, borderColor: job.featured ? '#facc15' : `${job.colour}` }} data-waterfall-job={job.id} data-source={job.source}>
      <div className="flex items-start justify-between gap-1">
        <span className={`${corner} text-pink-100`} title="Pay" data-waterfall-pay>{job.pay || '—'}</span>
        <div className="flex min-w-0 max-w-[60%] flex-col items-end gap-0.5 text-right">
          {(biz?.name || job.company) && <span className={corner} data-waterfall-company>{biz?.name || job.company}</span>}
          {(biz?.location || job.location) && <span className={`${corner} font-normal`}>{biz?.location || job.location}</span>}
          {(biz?.website || job.companyWebsite) && <a href={biz?.website || job.companyWebsite || '#'} target="_blank" rel="noopener noreferrer nofollow"
            className={`${corner} font-normal text-sky-200 underline`} onClick={event => event.stopPropagation()} data-waterfall-website>{(biz?.website || job.companyWebsite || '').replace(/^https:\/\//, '')}</a>}
        </div>
      </div>
      {biz?.logo_url && <img src={biz.logo_url} alt="" className="mx-auto mt-1 h-8 w-8 rounded bg-white/80 object-contain sm:h-10 sm:w-10 exclude-zoom" loading="lazy" />}
      <div className="mt-auto mb-auto flex min-w-0 flex-col items-center gap-1 px-0.5 text-center">
        <h4 className="line-clamp-3 text-[11px] font-extrabold leading-tight drop-shadow sm:text-sm" data-waterfall-title>{job.title || (job.kind === 'picture' ? 'Job in the picture' : 'Job posting')}</h4>
        <span className="rounded-full px-1.5 py-0.5 text-[9px] font-semibold sm:text-[10px]" style={{ background: job.colour, color: job.textColour }}>{job.featured ? '★ ' : ''}{biz ? biz.tierName : job.sourceName}</span>
        {job.postedByAi && <span className="inline-flex items-center gap-0.5 rounded bg-black/60 px-1 text-[9px] text-gray-200"><Bot className="h-3 w-3" /> Shared by an AI agent</span>}
        {job.underReview && <span className="rounded bg-amber-500/90 px-1 text-[9px] font-bold text-black">Under review</span>}
        {job.example && <span className="rounded bg-black/70 px-1 text-[9px] text-gray-200" data-waterfall-example>{job.exampleNote || 'Example (development only)'}</span>}
      </div>
      <div className="flex items-end justify-between gap-1">
        <div className="flex items-center gap-1">
          {job.kind === 'picture' && job.picture && <button type="button" onClick={() => onOpenPicture(job)} title="See the screenshot" aria-label="See the screenshot"
            className="flex h-6 w-6 items-center justify-center rounded border border-gray-500 bg-black/70 text-white hover:bg-gray-800 sm:h-7 sm:w-7" data-waterfall-eye><Eye className="h-3.5 w-3.5" /></button>}
          {biz?.verified && <span className="inline-flex items-center gap-0.5 rounded bg-green-600 px-1 py-0.5 text-[9px] font-bold text-white sm:text-[10px]" title="Verified by an admin" data-waterfall-verified><BadgeCheck className="h-3 w-3" /> Verified</span>}
        </div>
        <div className="flex items-center gap-1">
          {job.kind === 'business' && <CheckCircle2 className="h-4 w-4 text-green-400 drop-shadow" aria-label="Business posting" />}
          <button type="button" onClick={() => onApply(job)} title={loggedIn ? (job.applyInside ? 'Apply here (the business hears through umiMail)' : 'Apply (opens the job in a new tab)') : 'Log in to apply'}
            className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-bold sm:text-xs ${job.applied ? 'bg-green-600 text-white' : 'uhub-waterfall-apply text-black'}`} data-waterfall-apply>
            <Send className="h-3 w-3" />{job.applied ? 'Applied' : 'Apply'}
          </button>
        </div>
      </div>
    </article>
  );
}

export function WorkerTile({ worker, onOpen }: { worker: Worker; onOpen: (worker: Worker) => void }) {
  const look = TIER_LOOK[worker.tier] || TIER_LOOK.base;
  return (
    <article className="relative flex aspect-[3/4] min-w-0 cursor-pointer flex-col overflow-hidden rounded-lg border-2 p-1.5 shadow sm:p-2" style={{ background: look.background, borderColor: look.border, color: look.text }}
      onClick={() => onOpen(worker)} role="button" tabIndex={0} onKeyDown={event => { if (event.key === 'Enter') onOpen(worker); }} data-waterfall-worker={worker.id} data-tier={worker.tier}>
      <div className="flex items-start justify-between gap-1 text-[9px] font-bold sm:text-[11px]">
        <span style={{ color: look.accent }}>{worker.code}</span>
        <span className="flex items-center gap-1">
          {worker.isAi && <span className="inline-flex items-center gap-0.5 rounded bg-black/50 px-1 text-white"><Bot className="h-3 w-3" />AI</span>}
          {look.label && <span className="rounded px-1" style={{ border: `1px solid ${look.accent}`, color: look.accent }}>{look.label}</span>}
        </span>
      </div>
      <h4 className="mt-1 line-clamp-2 text-center text-[11px] font-extrabold leading-tight sm:text-sm">{worker.headline}</h4>
      <ul className="mt-1 min-w-0 flex-1 space-y-0.5 overflow-hidden text-[9px] leading-tight sm:text-[11px]">
        {worker.experience.map((e, i) => <li key={i} className="truncate">• {e.role}{e.years ? ` · ${e.years} yr${e.years === 1 ? '' : 's'}` : ''}{e.where ? ` · ${e.where}` : ''}</li>)}
      </ul>
      {worker.example && <span className="mb-0.5 self-center rounded bg-black/60 px-1 text-[9px] text-white">Example ({worker.tierName})</span>}
      <div className="flex items-end justify-end">
        <span className="rounded px-1.5 py-0.5 text-[10px] font-bold sm:text-xs" style={{ background: look.accent, color: worker.tier === 'base' ? '#000' : '#fff' }}>Open CV</span>
      </div>
    </article>
  );
}

/** A skeleton tile while a page loads (no "Loading..." words, like the rest of the uHub: README section 7). */
export const TileSkeleton = () => <div className="uhub-skeleton aspect-[3/4] rounded-lg border border-gray-800" aria-hidden="true" />;
