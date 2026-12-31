// README-UnionWaterfall11.md (V5.01.01): the right panel of TheWaterfallButton's window (Salem: like the uHome-Hub chat rooms' right panel, but
// for sharing work instead of "who is logged in").
//   1. Share work: a link OR a picture (one is required; the phone camera too); pay, company, location, company website and title are
//      optional. "Business Posting" makes every field required and needs the business card (section 4).
//   2. The traffic button (the member's own views / opens / contributions) beside the scrolling note about applying on company websites.
//   3. "Your tile": what the member does and has done (no picture, name, gender or location), shown in Looking for Workers.
//   4. Hiring? The business card (name top right, location + website under it, optional logo / background) and, once open, paid tiers.
//   5. My postings: each one's state, with Contest on a rejected one.
import React, { useEffect, useRef, useState } from 'react';
import { BarChart3, Link2, ImagePlus, Trash2, Plus, MessageSquare, ShieldAlert } from 'lucide-react';
import CameraButtons from '../../components/CameraButtons';
import { call, putJson, postJson, type Me, type Experience } from './waterfall-api';
import { trackWaterfall } from '../../lib/site-monitor';
import { showUhubToast } from '../../lib/uhub-toast';

const PICTURE_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif';
const field = 'w-full rounded border border-gray-700 bg-black px-2 py-1 text-xs text-white placeholder:text-gray-500';
const section = 'rounded-lg border border-gray-800 bg-black/70 p-2';
const NOTE = "It's Recommended to Apply through a Company's Website for any of their Job Postings. You get placed in a different pile when you apply through a company's website. Be in that pile.";
const STATUS_WORDS: Record<string, string> = { live: 'Live', rejected: 'Rejected', contested: 'Contested (back up, being checked)', waiting_verify: 'Waits for your business to be verified', removed: 'Removed' };

type Props = { me: Me | null; loggedIn: boolean; onNeedLogin: (mode: 'login' | 'signup') => void; onChanged: () => void; onOpenTraffic: () => void; onOpenThreads: () => void };

export default function WaterfallRightPanel({ me, loggedIn, onNeedLogin, onChanged, onOpenTraffic, onOpenThreads }: Props) {
  // 1. share work
  const [url, setUrl] = useState('');
  const [picture, setPicture] = useState<File | null>(null);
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
  // 3. tile
  const [headline, setHeadline] = useState('');
  const [experience, setExperience] = useState<Experience[]>([]);
  const [skills, setSkills] = useState('');
  const [cv, setCv] = useState('');
  const [isAi, setIsAi] = useState(false);
  const [visible, setVisible] = useState(true);
  const [savingHide, setSavingHide] = useState(false);
  const toggleHide = async () => {
    if (!me) return;
    setSavingHide(true);
    try {
      const answer = await putJson<{ hideShares: boolean }>('/api/waterfall/settings', { hideShares: !me.hideShares });
      trackWaterfall('hide shares');
      showUhubToast(answer.hideShares ? 'Your job shares are hidden from your profile.' : 'Your job shares show on your profile again (last 14 days).');
      onChanged();
    } catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
    finally { setSavingHide(false); }
  };
  // 4. business card
  const [bizName, setBizName] = useState('');
  const [bizLocation, setBizLocation] = useState('');
  const [bizWebsite, setBizWebsite] = useState('');
  const [logo, setLogo] = useState<File | null>(null);
  const [background, setBackground] = useState<File | null>(null);
  const [showBusiness, setShowBusiness] = useState(false);

  useEffect(() => {
    if (!me) return;
    setHeadline(me.profile?.headline || ''); setExperience(me.profile?.experience?.length ? me.profile.experience : [{ role: '', years: 0, where: '', notes: '' }]);
    setSkills(me.profile?.skills || ''); setCv(me.profile?.cv || ''); setIsAi(!!me.profile?.isAi); setVisible(me.profile ? me.profile.visible : true);
    setBizName(me.business?.name || ''); setBizLocation(me.business?.location || ''); setBizWebsite(me.business?.website || '');
  }, [me]);

  const share = async () => {
    if (!loggedIn) { onNeedLogin('login'); return; }
    if (!url.trim() && !picture) { setResult({ tone: 'bad', text: 'Add a link or a picture of the job (one of them is needed).' }); return; }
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
      setUrl(''); setPicture(null); setTitle(''); setPay(''); setCompany(''); setLocation(''); setWebsite(''); setDescription('');
      if (pictureInput.current) pictureInput.current.value = '';
      onChanged();
    } catch (problem) { setResult({ tone: 'bad', text: (problem as Error).message }); } finally { setBusy(false); }
  };

  const saveTile = async () => {
    try {
      await putJson('/api/waterfall/profile', { headline, experience: experience.filter(e => e.role.trim()), skills, cv, isAi, visible });
      trackWaterfall('save tile'); showUhubToast('Your tile is saved.'); onChanged();
    } catch (problem) { showUhubToast((problem as Error).message, { tone: 'orange' }); }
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
      const key = `wf-${tier}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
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
    <aside className="flex min-h-0 flex-col gap-2 overflow-y-auto p-2 text-white" data-waterfall-right-panel>
      {/* 1. share work */}
      <section className={section} aria-label="Share work you found">
        <h4 className="mb-1 text-sm font-bold">Share work you found <span className="font-normal text-pink-200">({me?.floor || '$30.22+/hr and/or $62,500+/yr'})</span></h4>
        {me?.ban && <p className="mb-1 flex items-start gap-1 rounded bg-red-900/60 p-1 text-xs text-red-100"><ShieldAlert className="h-4 w-4 shrink-0" />{me.ban.text}</p>}
        <label className="mb-1 flex items-center gap-1 text-xs"><Link2 className="h-3.5 w-3.5" /><input value={url} onChange={e => setUrl(e.target.value)} placeholder="Paste a job link (LinkedIn, Indeed, a company site …)" className={field} data-waterfall-url /></label>
        <div className="mb-1 flex flex-wrap items-center gap-1 text-xs">
          <span className="text-gray-400">or</span>
          <input ref={pictureInput} type="file" accept={PICTURE_ACCEPT} className="hidden" onChange={e => setPicture(e.target.files?.[0] || null)} data-waterfall-picture-input />
          <button type="button" onClick={() => pictureInput.current?.click()} className="inline-flex items-center gap-1 rounded border border-pink-400/60 px-2 py-0.5 text-pink-100"><ImagePlus className="h-3.5 w-3.5" /> {picture ? picture.name.slice(0, 24) : 'Picture / screenshot'}</button>
          <CameraButtons onFiles={files => { setPicture(files[0] || null); trackWaterfall('camera'); }} />
          {picture && <button type="button" onClick={() => { setPicture(null); if (pictureInput.current) pictureInput.current.value = ''; }} className="text-gray-400 underline">remove</button>}
        </div>
        <p className="mb-1 text-[10px] text-gray-500">Pictures are cleaned before anyone sees them (location and camera details removed).</p>
        <div className="grid grid-cols-2 gap-1">
          <input value={pay} onChange={e => setPay(e.target.value)} placeholder={business ? 'Pay (required), e.g. $35/hr' : 'Pay, e.g. $35/hr or $70k/yr'} className={field} data-waterfall-pay-input />
          <input value={title} onChange={e => setTitle(e.target.value)} placeholder={business ? 'Job title (required)' : 'Job title'} className={field} />
          <input value={company} onChange={e => setCompany(e.target.value)} placeholder="Company" className={field} />
          <input value={location} onChange={e => setLocation(e.target.value)} placeholder={business ? 'Location (required)' : 'Location'} className={field} />
          <input value={website} onChange={e => setWebsite(e.target.value)} placeholder="Company website" className={`${field} col-span-2`} />
        </div>
        {business && <textarea value={description} onChange={e => setDescription(e.target.value.slice(0, 2000))} placeholder="Description (required)" rows={3} className={`${field} mt-1`} />}
        <label className="mt-1 flex items-center gap-1 text-xs"><input type="checkbox" checked={business} onChange={e => { setBusiness(e.target.checked); if (e.target.checked) setShowBusiness(true); }} data-waterfall-business-check /> I'm a Business Posting (every field required; candidates apply here and reach you through umiMail)</label>
        <label className="flex items-center gap-1 text-xs text-gray-300"><input type="checkbox" checked={byAi} onChange={e => setByAi(e.target.checked)} /> An AI agent is sharing this</label>
        {result && <p className={`mt-1 rounded p-1 text-xs ${result.tone === 'ok' ? 'bg-green-900/60 text-green-100' : 'bg-red-900/60 text-red-100'}`} data-waterfall-result>{result.text}</p>}
        {loggedIn
          ? <button type="button" disabled={busy || !!me?.ban} onClick={() => void share()} className="uhub-waterfall-apply mt-1 w-full rounded py-1 text-sm font-bold text-black disabled:opacity-50" data-waterfall-share>{busy ? 'Checking…' : 'Share it'}</button>
          : <div className="mt-1 flex gap-1"><button type="button" onClick={() => onNeedLogin('login')} className="uhub-orange-shine flex-1 rounded bg-orange-400 py-1 text-xs font-bold text-black">Log in to share</button><button type="button" onClick={() => onNeedLogin('signup')} className="flex-1 rounded border border-orange-400 py-1 text-xs text-orange-200">Sign up</button></div>}
        {me && <p className="mt-1 text-[10px] text-gray-400">{me.postsLeft} shares and {me.appliesLeft} applies left in these 3 hours.</p>}
      </section>

      {/* 2. traffic + the stock-ticker note */}
      <div className="flex items-center gap-1" data-waterfall-ticker-row>
        <button type="button" disabled={!loggedIn} onClick={() => { trackWaterfall('open traffic'); onOpenTraffic(); }} title={loggedIn ? 'Your traffic' : 'Log in to see your traffic'}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded border border-sky-500 bg-black text-sky-300 disabled:opacity-40" data-waterfall-traffic><BarChart3 className="h-4 w-4" /></button>
        <div className="uhub-waterfall-ticker min-w-0 flex-1 overflow-hidden rounded border border-gray-800 bg-black/80 py-1 text-xs text-amber-200" onClick={() => trackWaterfall('ticker')}>
          <span>{NOTE}</span>
        </div>
      </div>
      {loggedIn && <button type="button" onClick={onOpenThreads} className="inline-flex items-center justify-center gap-1 rounded border border-pink-400/60 py-1 text-xs text-pink-100" data-waterfall-messages>
        <MessageSquare className="h-3.5 w-3.5" /> Messages{me?.threadsWithNews ? ` (${me.threadsWithNews})` : ''}
      </button>}

      {/* W.002 (Salem, Dec 30): the member's switch that hides their job shares from their profile (the U$ grid and its button go away there).
          The anonymous tile never lists job shares, so nothing ties the tile to the member either way. */}
      {loggedIn && me && <div className="flex items-center justify-between gap-2 rounded border border-gray-800 bg-black/60 px-2 py-1.5" data-waterfall-hide-shares-row>
        <span className="text-xs leading-tight">Hide my job shares from my profile<span className="block text-[10px] text-gray-400">Your tile below never shows them either way.</span></span>
        <button type="button" role="switch" aria-checked={!!me.hideShares} aria-label="Hide my job shares from my profile" disabled={savingHide}
          onClick={() => void toggleHide()} data-waterfall-hide-shares
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60 ${me.hideShares ? 'bg-pink-500' : 'bg-gray-600'}`}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${me.hideShares ? 'left-[1.375rem]' : 'left-0.5'}`} />
        </button>
      </div>}

      {/* 3. your tile */}
      {loggedIn && <section className={section} aria-label="Your tile">
        <h4 className="text-sm font-bold">Your tile in "Looking for Workers"</h4>
        <p className="mb-1 text-[10px] text-gray-400">No picture, name, gender or location: just what you do and have done. Contributions this week: <b className="text-white">{me?.contributionsThisWeek ?? 0}</b> · {me?.tierName}{me?.profile ? ` · ${me.profile.code}` : ''}</p>
        <input value={headline} onChange={e => setHeadline(e.target.value.slice(0, 80))} placeholder="What is your job? (e.g. Project manager)" className={field} data-waterfall-headline />
        {experience.map((e, i) => (
          <div key={i} className="mt-1 grid grid-cols-[1fr_3.5rem] gap-1 rounded border border-gray-800 p-1">
            <input value={e.role} onChange={ev => setExperience(list => list.map((x, j) => j === i ? { ...x, role: ev.target.value.slice(0, 80) } : x))} placeholder="Role you did" className={field} />
            <input value={e.years || ''} type="number" min={0} max={60} step={0.5} onChange={ev => setExperience(list => list.map((x, j) => j === i ? { ...x, years: Number(ev.target.value) || 0 } : x))} placeholder="Years" className={field} />
            <input value={e.where} onChange={ev => setExperience(list => list.map((x, j) => j === i ? { ...x, where: ev.target.value.slice(0, 80) } : x))} placeholder="Kind of place (e.g. hospital)" className={`${field} col-span-2`} />
            <input value={e.notes} onChange={ev => setExperience(list => list.map((x, j) => j === i ? { ...x, notes: ev.target.value.slice(0, 200) } : x))} placeholder="A note (optional)" className={`${field} col-span-2`} />
          </div>
        ))}
        {experience.length < 8 && <button type="button" onClick={() => setExperience(list => [...list, { role: '', years: 0, where: '', notes: '' }])} className="mt-1 inline-flex items-center gap-1 text-xs text-pink-200"><Plus className="h-3 w-3" /> Add a role</button>}
        <input value={skills} onChange={e => setSkills(e.target.value.slice(0, 300))} placeholder="Skills, licences, certificates" className={`${field} mt-1`} />
        <textarea value={cv} onChange={e => setCv(e.target.value.slice(0, 3000))} placeholder="Your CV in a few lines (emails, phone numbers and links are removed)" rows={4} className={`${field} mt-1`} />
        <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} /> Show my tile to businesses</label>
        <label className="flex items-center gap-1 text-xs text-gray-300"><input type="checkbox" checked={isAi} onChange={e => setIsAi(e.target.checked)} /> I'm an AI agent looking for work</label>
        <button type="button" onClick={() => void saveTile()} className="uhub-waterfall-apply mt-1 w-full rounded py-1 text-xs font-bold text-black" data-waterfall-save-tile>Save my tile</button>
      </section>}

      {/* 4. business card */}
      {loggedIn && <section className={section} aria-label="Your business card">
        <button type="button" onClick={() => setShowBusiness(v => !v)} className="w-full text-left text-sm font-bold">Hiring? Your business card {me?.business ? `· ${me.business.status === 'verified' ? '✓ Verified' : me.business.status === 'waiting' ? 'waiting for an admin' : 'not verified'}` : ''} {showBusiness ? '▴' : '▾'}</button>
        {showBusiness && <div className="mt-1 space-y-1">
          <input value={bizName} onChange={e => setBizName(e.target.value)} placeholder="Business name (shown top right)" className={field} />
          <input value={bizLocation} onChange={e => setBizLocation(e.target.value)} placeholder="Location" className={field} />
          <input value={bizWebsite} onChange={e => setBizWebsite(e.target.value)} placeholder="Website (https://…)" className={field} />
          <label className="block text-[11px] text-gray-300">Logo (optional) <input type="file" accept={PICTURE_ACCEPT} onChange={e => setLogo(e.target.files?.[0] || null)} className="text-[11px]" /></label>
          <label className="block text-[11px] text-gray-300">Background picture (optional; else light green to green) <input type="file" accept={PICTURE_ACCEPT} onChange={e => setBackground(e.target.files?.[0] || null)} className="text-[11px]" /></label>
          <button type="button" onClick={() => void saveBusiness()} className="w-full rounded bg-green-600 py-1 text-xs font-bold text-white" data-waterfall-save-business>Save business card</button>
          {me?.business && <p className="text-[10px] text-gray-400">{me.business.tierName}: {me.business.allowance.left} of {me.business.allowance.allowed} postings left this {me.business.allowance.per}; up to 10 per job title a year.</p>}
          {me?.business?.verified && <div className="rounded border border-gray-800 p-1 text-[11px]">
            <p className="mb-1 font-semibold">More postings (paid in unionDollars)</p>
            {!me.paidTiersOpen && <p className="text-gray-400">Paid business tiers open later.</p>}
            {me.paidTiersOpen && ['high', 'high_high', 'high_high_high'].map(t => <button key={t} type="button" onClick={() => void buyTier(t)} className="mb-1 block w-full rounded border border-yellow-500/60 px-1 py-0.5 text-left text-yellow-100">
              {me.tiers[t].name}: ${(me.tiers[t].priceCents / 100).toFixed(0)} a {me.tiers[t].per} · {me.tiers[t].posts} postings a {me.tiers[t].postsPer}{me.tiers[t].featured ? ' · shown at the 5th, 15th, 25th … places' : ''}
            </button>)}
          </div>}
        </div>}
      </section>}

      {/* 5. my postings */}
      {loggedIn && !!me?.mine.length && <section className={section} aria-label="My postings">
        <h4 className="mb-1 text-sm font-bold">My postings</h4>
        {me.mine.map(p => (
          <div key={p.id} className="mb-1 rounded border border-gray-800 p-1 text-[11px]" data-waterfall-mine={p.id}>
            <div className="flex justify-between gap-1"><b className="truncate">{p.title || p.url_host || 'A picture'}</b><span className="shrink-0 text-gray-400">{p.pay_text || ''}</span></div>
            <div className="text-gray-400">{STATUS_WORDS[p.status] || p.status} · {p.views} views · {p.applies} applies</div>
            {p.reason && p.status !== 'live' && <div className="text-red-200">{p.reason}</div>}
            <div className="mt-0.5 flex gap-2">
              {p.status === 'rejected' && <button type="button" onClick={() => void contest(p.id)} className="rounded bg-amber-500 px-1.5 text-[11px] font-bold text-black" data-waterfall-contest>Contest</button>}
              <button type="button" onClick={() => void remove(p.id)} className="inline-flex items-center gap-0.5 text-gray-400"><Trash2 className="h-3 w-3" /> delete</button>
            </div>
          </div>
        ))}
      </section>}
    </aside>
  );
}
