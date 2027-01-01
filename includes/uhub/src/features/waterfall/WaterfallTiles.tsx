// README-UnionWaterfall11.md (V5.01.01): the Spotify-style tiles of UnionWaterfall#11.
//   JobTile:    price top-left; company + location top-right (and the company's website under the location); the job title in the middle;
//               bottom-left the eye (opens a screenshot, like the eye in UnionSAM#20's rows) and the green "Verified" check of a verified
//               business; bottom-right the business posting's small green check and the Apply button. Colour = the job site (one per site),
//               the screenshot itself, or the business's own background picture (else light green to green, like the bumblebee).
//   WorkerTile: an anonymous role (W.009: each of a member's up to 3 roles is its own tile). Never a name, gender, picture or location.
//               Colours by contributions this week: black/white/gray + gold, 10+ light blue and white, 25+ purple, 100+ light gold.
import React from 'react';
import { Eye, CheckCircle2, BadgeCheck, Bot, Send, Mail, Lock, FileText } from 'lucide-react';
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
          {(biz?.name || job.company) && <span className={`${corner} inline-flex items-center gap-0.5`} data-waterfall-company>{biz?.paid && <BadgeCheck className="h-3 w-3 shrink-0 text-purple-300" aria-label="Business with a package" data-waterfall-purple-check />}{biz?.name || job.company}</span>}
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

/**
 * W.009 (v5.01.09, Salem): a tile is one role. Role top left, its Notes (bullets) under it; top right the Resumé button (locked for everyone but
 * businesses with a High-High package or higher), the mail button (a umiMail from the business) and, on an AI agent's tile, the robot (100
 * unionTokens a umiMail). Right side: "Min" then one line per wage multiplier; "…" opens the whole tile. No right side: the Notes fill it.
 */
export type WorkerActions = { onOpen: (w: Worker) => void; onResume: (w: Worker) => void; onMail: (w: Worker) => void; onAiMail: (w: Worker) => void; onNeedBusiness: () => void };
const SHOW_NOTES = 3;
const SHOW_LINES = 3;
export function WorkerTile({ worker, actions }: { worker: Worker; actions: WorkerActions }) {
  const look = TIER_LOOK[worker.tier] || TIER_LOOK.base;
  const [locked, setLocked] = React.useState(false);
  const stop = (event: React.SyntheticEvent) => event.stopPropagation();
  const more = worker.notes.length > SHOW_NOTES || worker.multipliers.length > SHOW_LINES || worker.notes.some(n => n.length > 90);
  const iconButton = 'flex h-6 w-6 shrink-0 items-center justify-center rounded border bg-black/70 text-white sm:h-7 sm:w-7';
  const resume = (event: React.MouseEvent) => {
    stop(event);
    if (worker.canResume) actions.onResume(worker);
    else if (worker.mine || !worker.hasResume) { setLocked(false); actions.onOpen(worker); }
    else setLocked(v => !v);
  };
  return (
    <article className="relative flex aspect-[3/4] min-w-0 cursor-pointer flex-col overflow-hidden rounded-lg border-2 p-1.5 shadow sm:p-2" style={{ background: look.background, borderColor: look.border, color: look.text }}
      onClick={() => actions.onOpen(worker)} role="button" tabIndex={0} onKeyDown={event => { if (event.key === 'Enter') actions.onOpen(worker); }} data-waterfall-worker={worker.id} data-tier={worker.tier}>
      <div className="flex items-start justify-between gap-1">
        <h4 className="line-clamp-2 min-w-0 text-[11px] font-extrabold leading-tight sm:text-sm" data-waterfall-tile-role>{worker.role}</h4>
        <div className="flex shrink-0 items-center gap-0.5" onClick={stop}>
          {worker.isAi && <button type="button" onClick={e => { stop(e); if (worker.canAiMail) actions.onAiMail(worker); else actions.onNeedBusiness(); }} title="umiMail this AI agent (100 unionTokens)"
            aria-label="umiMail this AI agent" className={`${iconButton} border-sky-400`} data-waterfall-ai-mail><Bot className="h-3.5 w-3.5" /></button>}
          {!worker.isAi && !worker.mine && <button type="button" onClick={e => { stop(e); if (worker.canMail) actions.onMail(worker); else setLocked(v => !v); }} title={worker.canMail ? 'umiMail this person' : 'Only for Businesses'}
            aria-label="umiMail this person" className={`${iconButton} border-pink-300`} data-waterfall-mail><Mail className="h-3.5 w-3.5" /></button>}
          <button type="button" onClick={resume} onMouseEnter={() => !worker.canResume && worker.hasResume && !worker.mine && setLocked(true)}
            title={worker.canResume ? 'Open the Resumé' : worker.hasResume ? 'Only for Businesses' : 'No Resumé yet'} aria-label="Resumé"
            className={`inline-flex h-6 shrink-0 items-center gap-0.5 rounded border bg-black/70 px-1 text-[9px] font-bold text-white sm:h-7 sm:text-[11px] ${worker.hasResume ? 'border-amber-300' : 'border-gray-500 opacity-70'}`} data-waterfall-resume>
            {worker.canResume ? <FileText className="h-3 w-3" /> : <Lock className="h-3 w-3" />}Resumé</button>
        </div>
      </div>
      {locked && <div className="absolute right-1 top-8 z-10 w-[85%] rounded border border-amber-300 bg-black p-1.5 text-[10px] leading-snug text-white shadow-lg sm:top-10 sm:text-xs" onClick={stop} onMouseLeave={() => setLocked(false)} data-waterfall-locked>
        Only for Businesses. Apply to be a Business Today:
        <button type="button" onClick={() => { setLocked(false); actions.onNeedBusiness(); }} className="mt-1 block w-full rounded bg-green-600 px-1 py-0.5 font-bold text-white">Apply as a Business</button>
      </div>}
      <div className={`mt-1 grid min-h-0 flex-1 gap-1 ${worker.multipliers.length ? 'grid-cols-[1fr_auto]' : 'grid-cols-1'}`}>
        <ul className="min-w-0 space-y-0.5 overflow-hidden text-[9px] leading-tight sm:text-[11px]" data-waterfall-tile-notes>
          {!worker.multipliers.length && <li className="font-bold" style={{ color: look.accent }}>Min: {worker.min}</li>}
          {worker.notes.slice(0, SHOW_NOTES).map((n, i) => <li key={i} className="line-clamp-2 whitespace-pre-line">• {n}</li>)}
        </ul>
        {!!worker.multipliers.length && <div className="max-w-[48%] min-w-0 text-right text-[9px] leading-tight sm:text-[11px]" data-waterfall-tile-min>
          <p className="font-bold" style={{ color: look.accent }}>Min</p>
          <p className="font-bold">{worker.min}</p>
          <ul className="mt-0.5 space-y-0.5">{worker.multipliers.slice(0, SHOW_LINES).map((m, i) => <li key={i} className="truncate">• {m}</li>)}</ul>
        </div>}
      </div>
      {more && <button type="button" onClick={e => { stop(e); actions.onOpen(worker); }} className="self-start bg-transparent px-0.5 text-xs font-black leading-none" aria-label="Open the whole tile" data-waterfall-more>…</button>}
      <div className="mt-0.5 flex items-end justify-between gap-1 text-[9px] font-bold sm:text-[11px]">
        <span style={{ color: look.accent }}>{worker.code}{worker.monthsText ? ` · ${worker.monthsText}` : ''}</span>
        <span className="flex items-center gap-1">
          {worker.example && <span className="rounded bg-black/60 px-1 text-white">Example</span>}
          {worker.isAi && <span className="rounded bg-black/50 px-1 text-white">AI</span>}
          {look.label && <span className="rounded px-1" style={{ border: `1px solid ${look.accent}`, color: look.accent }}>{look.label}</span>}
        </span>
      </div>
    </article>
  );
}

/** A skeleton tile while a page loads (no "Loading..." words, like the rest of the uHub: README section 7). */
export const TileSkeleton = () => <div className="uhub-skeleton aspect-[3/4] rounded-lg border border-gray-800" aria-hidden="true" />;
