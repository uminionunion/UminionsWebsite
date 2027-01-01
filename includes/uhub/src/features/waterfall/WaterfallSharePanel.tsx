// README-UnionWaterfall11.md (V5.01.01; W.009 v5.01.09: was WaterfallRightPanel.tsx, now the LEFT side of the window, Salem E: "move 'Share Work
// you found' to the left section"). The member's roles live on the right in WaterfallUnionSpot.tsx.
//   1. Share work: a link OR a picture (one is required; the phone camera too); pay, company, location, company website and title are
//      optional. "Business Posting" makes every field required and needs the business card (section 4).
//   2. The traffic button (the member's own views / opens / contributions) beside the scrolling note about applying on company websites.
//   3. ~~"Your tile"~~ (W.009: moved to WaterfallUnionSpot.tsx, the right side, "Your unionSpot in "Looking for Work"").
//   4. Hiring? The business card (name top right, location + website under it, optional logo / background) and, once open, paid tiers.
//   5. My postings: each one's state, with Contest on a rejected one.
import React, { useEffect, useRef, useState } from 'react';
import { BarChart3, Link2, ImagePlus, Trash2, ShieldAlert } from 'lucide-react';
import CameraButtons from '../../components/CameraButtons';
import { call, postJson, type Me } from './waterfall-api';
import { field, note, label, section, heading, requestKey } from './waterfall-look';
import { trackWaterfall } from '../../lib/site-monitor';
import { showUhubToast } from '../../lib/uhub-toast';

/** W.012: the same numbers as uhub-api/server/waterfall-rules.ts (PHOTO_DUMP_MAX, PHOTO_DUMP_DAYS). */
const PHOTO_DUMP_MAX = 10;
const PHOTO_DUMP_DAYS = 7;
const PICTURE_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif';
const NOTE = "It's Recommended to Apply through a Company's Website for any of their Job Postings. You get placed in a different pile when you apply through a company's website. Be in that pile.";
const STATUS_WORDS: Record<string, string> = { live: 'Live', rejected: 'Rejected', contested: 'Contested (back up, being checked)', waiting_verify: 'Waits for your business to be verified (or a package)', removed: 'Removed', ended: 'Ended (a High posting stays up 7 days)' };
/** W.010 (Salem, 2027-01-01): what each package gives (the server's BUSINESS_TIERS has the prices and posting numbers). */
const PACKAGE_GETS: Record<string, string> = {
  high: 'postings for the next month, each up 7 days; the purple check by your name; Resumés and umiMail to people',
  high_high: 'postings a week; everything in High Business; and AI agents\' tiles',
  high_high_high: 'postings a week; everything in High-High; your postings in the 5th, 15th, 25th … places, at least 100 times a day (a short day catches up, for up to 30 days)',
};

type Props = { me: Me | null; loggedIn: boolean; onNeedLogin: (mode: 'login' | 'signup') => void; onChanged: () => void; onOpenTraffic: () => void; onOpenThreads?: () => void; // W.011: Messages moved under the X (WaterfallModal.tsx)
  /** W.009: a tile's locked Resumé button opens the business card ("Apply to be a Business Today"); this number goes up each time. */
  businessSignal?: number };

export default function WaterfallSharePanel({ me, loggedIn, onNeedLogin, onChanged, onOpenTraffic, businessSignal = 0 }: Props) {
  // 1. share work
  const [url, setUrl] = useState('');
  // W.012 (Salem, Jan 1 2027): up to 10 pictures at a time; 2 or more = a photo dump (each its own tile, nothing typed with it, up 7 days)
  const [pictures, setPictures] = useState<File[]>([]);
  const picture = pictures[0] || null;
  const photoDump = pictures.length > 1;
  const choosePictures = (files: File[]) => {
    if (files.length > PHOTO_DUMP_MAX) showUhubToast(`Up to ${PHOTO_DUMP_MAX} pictures at a time: the first ${PHOTO_DUMP_MAX} are kept.`, { tone: 'orange' });
    setPictures(files.slice(0, PHOTO_DUMP_MAX));
  };
  const [title, setTitle] = useState('');
  const [pay, setPay] = useState('');
  const [company, setCompany] = useState('');
  const [location, setLocation] = useState('');
  const [website, setWebsite] = useState('');
  const [description, setDescription] = useState('');
  const [business, setBusiness] = useState(false);
  const [byAi, setByAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const pictureInput = useRef<HTMLInputElement>(null);
  // 4. business card
  const [bizName, setBizName] = useState('');
  const [bizLocation, setBizLocation] = useState('');
  const [bizWebsite, setBizWebsite] = useState('');
  const [logo, setLogo] = useState<File | null>(null);
  const [background, setBackground] = useState<File | null>(null);
  const [showBusiness, setShowBusiness] = useState(false);

  useEffect(() => {
    if (!me) return;
    setBizName(me.business?.name || ''); setBizLocation(me.business?.location || ''); setBizWebsite(me.business?.website || '');
  }, [me]);
  const businessBox = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!businessSignal) return;
    setShowBusiness(true);
    window.setTimeout(() => businessBox.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }, [businessSignal]);

  // W.011 (Salem C): every hint starts "(Optional:)", and "(Required:)" once "I'm a Business Posting" is ticked
  const need = business ? '(Required:)' : '(Optional:)';
  const share = async () => {
    if (!loggedIn) { onNeedLogin('login'); return; }
    if (!url.trim() && !picture) { setResult({ tone: 'bad', text: 'Add a link or a picture of the job (one of them is needed).' }); return; }
    if (photoDump) { await shareDump(); return; }
    setBusy(true); setResult(null);
    try {
      const form = new FormData();
      form.append('url', url.trim()); form.append('title', title); form.append('pay', pay); form.append('company', company); form.append('location', location);
      form.append('companyWebsite', website); form.append('description', description); form.append('business', business ? '1' : '0'); form.append('postedByAi', byAi ? '1' : '0');
      if (picture) form.append('picture', picture, picture.name);
      const answer = await call<{ status: string; reason: string | null; pay: string | null }>('/api/waterfall/posts', { method: 'POST', body: form });
      trackWaterfall(business ? 'post business' : picture ? 'post picture' : 'post link');
      if (answer.status === 'live') setResult({ tone: 'ok', text: `Shared! ${answer.pay ? `Pay found: ${answer.pay}. ` : ''}Thank you for sharing work.` });
      else if (answer.status === 'waiting_verify') setResult({ tone: 'ok', text: 'Saved. Business postings go live once an admin verifies your business.' });
      else setResult({ tone: 'bad', text: `${answer.reason || 'Rejected.'} A umiMail with a Contest button is on its way.` });
      setUrl(''); setPictures([]); setTitle(''); setPay(''); setCompany(''); setLocation(''); setWebsite(''); setDescription('');
      if (pictureInput.current) pictureInput.current.value = '';
      onChanged();
    } catch (problem) { setResult({ tone: 'bad', text: (problem as Error).message }); } finally { setBusy(false); }
  };

  /** W.012: each picture of a photo dump goes up as its own posting, one request each (so no upload is ever too big). */
  const shareDump = async () => {
    setBusy(true); setResult(null);
    let shared = 0; let problem = '';
    for (const file of pictures) {
      try {
        const form = new FormData();
        form.append('photoDump', '1'); form.append('postedByAi', byAi ? '1' : '0'); form.append('picture', file, file.name);
        await call('/api/waterfall/posts', { method: 'POST', body: form });
        shared += 1; setResult({ tone: 'ok', text: `Sharing pictures: ${shared} of ${pictures.length}…` });
      } catch (error) { problem = (error as Error).message; break; }
    }
    trackWaterfall('post photo dump');
    setResult(problem
      ? { tone: 'bad', text: `${shared} of ${pictures.length} pictures shared. ${problem}` }
      : { tone: 'ok', text: `Shared ${shared} pictures, each as its own tile for ${PHOTO_DUMP_DAYS} days. Thank you for sharing work.` });
    setPictures([]); if (pictureInput.current) pictureInput.current.value = '';
    setBusy(false); onChanged();
  };

  const saveBusiness = async () => {
    try {
      const form = new FormData();
      form.append('name', bizName); form.append('location', bizLocation); form.append('website', bizWebsite);
      if (logo) form.append('logo', logo, logo.name);
      if (background) form.append('background', background, background.name);
      const answer = await call<{ status: string }>('/api/waterfall/business', { method: 'POST', body: form });
      showUhubToast(answer.status === 'verified' ? 'Business card saved.' : 'Business card saved. An admin checks that the business is real; your postings go live after that.');
      setLogo(null); setBackground(null); onChanged();
    } catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
  };
  const buyTier = async (tier: string) => {
    const plan = me?.tiers[tier];
    if (!plan) return;
    if (!window.confirm(`Buy ${plan.name} for $${(plan.priceCents / 100).toFixed(2)} unionDollars (one ${plan.per})? It comes out of your unionDollars now.`)) return;
    try {
      const key = requestKey(tier);
      await postJson('/api/waterfall/business/tier', { tier, request_key: key });
      trackWaterfall('buy tier'); showUhubToast(`${plan.name} is on.`); onChanged();
    } catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
  };
  const contest = async (id: number) => {
    try { await postJson(`/api/waterfall/posts/${id}/contest`, {}); trackWaterfall('contest'); showUhubToast('Contested: it is back up while an admin checks it.'); onChanged(); }
    catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
  };
  const remove = async (id: number) => {
    if (!window.confirm('Delete this posting?')) return;
    try { await postJson(`/api/waterfall/posts/${id}/delete`, {}); onChanged(); } catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
  };

  return (
    <aside className="flex min-h-full flex-col gap-2 p-2 text-white" data-waterfall-right-panel>
      {/* 1. share work */}
      <section className={section} aria-label="Share work you found">
        <h4 className={heading}>Share work you found <span className="font-normal text-pink-200">({me?.floor || '$30.22+/hr and/or $62,500+/yr'})</span></h4>
        {me?.ban && <p className="mb-1 flex items-start gap-1 rounded bg-red-900/60 p-1 text-xs text-red-100"><ShieldAlert className="h-4 w-4 shrink-0" />{me.ban.text}</p>}
        <label className="mb-1 flex items-center gap-1 text-sm text-white"><Link2 className="h-4 w-4 shrink-0" /><input value={url} onChange={e => setUrl(e.target.value)} placeholder="Paste a job link (LinkedIn, Indeed, a company site …)" className={field} data-waterfall-url /></label>
        <div className="mb-1 flex flex-wrap items-center gap-1 text-xs">
          <span className="text-sm text-white">or</span>
          <input ref={pictureInput} type="file" accept={PICTURE_ACCEPT} multiple className="hidden" onChange={e => choosePictures(Array.from(e.target.files || []))} data-waterfall-picture-input />
          <button type="button" onClick={() => pictureInput.current?.click()} className="inline-flex items-center gap-1 rounded border border-pink-400/60 bg-black px-2 py-1 text-sm text-pink-100"><ImagePlus className="h-3.5 w-3.5" /> {photoDump ? `${pictures.length} pictures` : picture ? picture.name.slice(0, 24) : `Picture / screenshot (up to ${PHOTO_DUMP_MAX})`}</button>
          <CameraButtons onFiles={files => { choosePictures([...pictures, ...files]); trackWaterfall('camera'); }} />
          {picture && <button type="button" onClick={() => { setPictures([]); if (pictureInput.current) pictureInput.current.value = ''; }} className="bg-transparent text-sm text-gray-300 underline">remove</button>}
        </div>
        {/* ~~Pictures are cleaned before anyone sees them (location and camera details removed).~~ (W.011, Salem B: it is in the terms and the privacy page) */}
        {photoDump && <p className={`mb-1 ${note}`} data-waterfall-photo-dump>Photo dump: each picture goes up as its own tile for {PHOTO_DUMP_DAYS} days, with nothing else added.</p>}
        {!photoDump && <>
        <div className="grid grid-cols-2 gap-1">
          <input value={pay} onChange={e => setPay(e.target.value)} placeholder={`${need} Pay, e.g. $35/hr or $70k/yr`} className={field} data-waterfall-pay-input />
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder={`${need} Job title`} className={field} />
          <input value={company} onChange={e => setCompany(e.target.value)} placeholder={`${need} Company`} className={field} />
          <input value={location} onChange={e => setLocation(e.target.value)} placeholder={`${need} Location`} className={field} />
          <input value={website} onChange={e => setWebsite(e.target.value)} placeholder={`${need} Company website`} className={`${field} col-span-2`} />
        </div>
        {business && <textarea value={description} onChange={e => setDescription(e.target.value.slice(0, 2000))} placeholder="(Required:) Description" rows={3} className={`${field} mt-1`} />}
        <label className={`mt-1 ${label}`}><input type="checkbox" checked={business} onChange={e => { setBusiness(e.target.checked); if (e.target.checked) setShowBusiness(true); }} data-waterfall-business-check /> I'm a Business Posting (every field required; candidates apply here and reach you through umiMail)</label>
        </>}
        <label className={`mt-1 ${label}`}><input type="checkbox" checked={byAi} onChange={e => setByAi(e.target.checked)} /> An AI agent is sharing this</label>
        {result && <p className={`mt-1 rounded p-1 text-xs ${result.tone === 'ok' ? 'bg-green-900/60 text-green-100' : 'bg-red-900/60 text-red-100'}`} data-waterfall-result>{result.text}</p>}
        {loggedIn
          ? <button type="button" disabled={busy || !!me?.ban} onClick={() => void share()} className="uhub-waterfall-apply mt-1 w-full rounded py-1 text-sm font-bold text-black disabled:opacity-50" data-waterfall-share>{busy ? 'Checking…' : photoDump ? `Share ${pictures.length} pictures` : 'Share it'}</button>
          : <div className="mt-1 flex gap-1"><button type="button" onClick={() => onNeedLogin('login')} className="uhub-orange-shine flex-1 rounded bg-orange-400 py-1 text-xs font-bold text-black">Log in to share</button><button type="button" onClick={() => onNeedLogin('signup')} className="flex-1 rounded border border-orange-400 bg-black py-1 text-xs text-orange-200">Sign up</button></div>}
        {/* W.011 (Salem D): only when fewer than 10 are left (~~always~~) */}
        {me && (me.postsLeft < 10 || me.appliesLeft < 10) && <p className={`mt-1 ${note}`} data-waterfall-left>{[me.postsLeft < 10 ? `${me.postsLeft} share${me.postsLeft === 1 ? '' : 's'}` : '', me.appliesLeft < 10 ? `${me.appliesLeft} appl${me.appliesLeft === 1 ? 'y' : 'ies'}` : ''].filter(Boolean).join(' and ')} left in these 3 hours.</p>}
      </section>

      {/* 2. traffic + the stock-ticker note */}
      <div className="flex items-center gap-1" data-waterfall-ticker-row>
        <button type="button" disabled={!loggedIn} onClick={() => { trackWaterfall('open traffic'); onOpenTraffic(); }} title={loggedIn ? 'Your traffic' : 'Log in to see your traffic'}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-sky-500 bg-black text-sky-300 disabled:opacity-40" data-waterfall-traffic><BarChart3 className="h-4 w-4" /></button>
        <div className="uhub-waterfall-ticker min-w-0 flex-1 overflow-hidden rounded border border-gray-800 bg-black/80 py-1 text-sm text-pink-300" onClick={() => trackWaterfall('ticker')}>
          <span>{NOTE}</span>
        </div>
      </div>
      {/* ~~Messages~~ (W.011, Salem F: under the X, top right) */}
      {/* ~~hide my job shares~~ (W.011, Salem G: in Settings now, on by default; WaterfallSharesSetting.tsx) */}
      {/* 5. my postings */}
      {loggedIn && !!me?.mine.length && <section className={section} aria-label="My postings">
        <h4 className={heading}>My postings</h4>
        {me.mine.map(p => (
          <div key={p.id} className="mb-1 rounded border border-gray-800 p-1 text-xs text-white sm:text-sm" data-waterfall-mine={p.id}>
            <div className="flex justify-between gap-1"><b className="truncate">{p.title || p.url_host || 'A picture'}</b><span className="shrink-0 text-gray-300">{p.pay_text || ''}</span></div>
            <div className="text-gray-300">{STATUS_WORDS[p.status] || p.status} · {p.views} views · {p.applies} applies</div>
            {p.reason && p.status !== 'live' && <div className="text-red-200">{p.reason}</div>}
            <div className="mt-0.5 flex gap-2">
              {p.status === 'rejected' && <button type="button" onClick={() => void contest(p.id)} className="rounded bg-amber-500 px-1.5 text-[11px] font-bold text-black" data-waterfall-contest>Contest</button>}
              <button type="button" onClick={() => void remove(p.id)} className="inline-flex items-center gap-0.5 bg-transparent text-gray-300"><Trash2 className="h-3 w-3" /> delete</button>
            </div>
          </div>
        ))}
      </section>}
      {/* 4. business card (W.011, Salem H: at the bottom left; it opens upward: flex-col-reverse puts the fields above the button) */}
      {loggedIn && <section ref={businessBox} className={`${section} mt-auto flex flex-col-reverse`} aria-label="Your business card" data-waterfall-business-card>
        <button type="button" onClick={() => setShowBusiness(v => !v)} className="w-full bg-transparent text-left text-sm font-bold text-white sm:text-base">Hiring? Your Business Card: {me?.business ? `· ${me.business.status === 'verified' ? '✓ Verified' : me.business.status === 'waiting' ? 'waiting for an admin' : 'not verified'}` : ''} {showBusiness ? '▾' : '▴'}</button>
        {showBusiness && <div className="mb-1 max-h-[60vh] space-y-1 overflow-y-auto">
          <input value={bizName} onChange={e => setBizName(e.target.value)} placeholder="Business name (shown top right)" className={field} />
          <input value={bizLocation} onChange={e => setBizLocation(e.target.value)} placeholder="Location" className={field} />
          <input value={bizWebsite} onChange={e => setBizWebsite(e.target.value)} placeholder="Website (https://…)" className={field} />
          <label className="block text-sm text-white">Logo (optional) <input type="file" accept={PICTURE_ACCEPT} onChange={e => setLogo(e.target.files?.[0] || null)} className="text-[11px]" /></label>
          <label className="block text-sm text-white">Background picture (optional; else light green to green) <input type="file" accept={PICTURE_ACCEPT} onChange={e => setBackground(e.target.files?.[0] || null)} className="text-[11px]" /></label>
          <button type="button" onClick={() => void saveBusiness()} className="w-full rounded bg-green-600 py-1 text-xs font-bold text-white" data-waterfall-save-business>Save business card</button>
          {me?.business && <p className={note}>{me.business.tierName}: {me.business.allowance.left} of {me.business.allowance.allowed} postings left this {me.business.allowance.per}; up to 10 per job title a year.</p>}
          {me?.business && me.business.status !== 'refused' && <div className="rounded border border-gray-800 p-1 text-sm text-white" data-waterfall-packages>
            <p className="mb-1 font-semibold">Pick Your Package (paid in unionDollars)</p>
            <p className={`mb-1 ${note}`}>Each is a one-time purchase for that time; buy again to add more time.{me.access ? ' Your Resumés and umiMail are open.' : ''}{me.business.status !== 'verified' ? ' You can buy before an admin approves your card; the admin is told.' : ''}</p>
            {!me.paidTiersOpen && <p className={note}>Paid packages open later.</p>}
            {me.paidTiersOpen && ['high', 'high_high', 'high_high_high'].map(t => <button key={t} type="button" onClick={() => void buyTier(t)} className="mb-1 block w-full rounded border border-yellow-500/60 bg-black px-1.5 py-1 text-left text-sm text-yellow-100">
              <b>{me.tiers[t].name}: ${(me.tiers[t].priceCents / 100).toFixed(0)} for one {me.tiers[t].per}</b> · {me.tiers[t].posts} {PACKAGE_GETS[t]}
            </button>)}
          </div>}
        </div>}
      </section>}

    </aside>
  );
}
