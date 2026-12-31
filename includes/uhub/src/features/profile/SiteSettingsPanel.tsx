// README 13.056 (Salem F, GG, BB, QQ, JJ): Admin Hub → "Site settings". User id 1 only (the server checks too).
// Saved on the server (uhub-api/server/site-settings.ts); every visitor gets them on their NEXT page load / refresh.
import React, { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import { SITE_SETTING_DEFAULTS, union24thWords, type SiteSettings } from '../../lib/site-settings';
import { ALL_STORES } from './stores-data';
import AlertSettingsPage from './AlertSettingsPage'; // 22.014 (Quest 75)

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { credentials: 'include', cache: 'no-store', ...init });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status})`);
  return data as T;
}

export default function SiteSettingsPanel({ onClose }: { onClose: () => void }) {
  const [settings, setSettings] = useState<SiteSettings | null>(null);
  const [saving, setSaving] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [words, setWords] = useState('');
  const [page, setPage] = useState<1 | 2 | 3 | 4>(1); // 22.014: page 4 = alerts; 13.058 (Salem H): page 2 = far-right store titles; 13.059: page 3 = posting
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [bannerLink, setBannerLink] = useState('');
  useEffect(() => {
    api<{ settings: SiteSettings }>('/api/site-settings').then(d => { setSettings({ ...SITE_SETTING_DEFAULTS, ...d.settings }); setWords(d.settings.monthly24thWords); setTitles({ ...(d.settings.storeTitles || {}) }); })
      .catch(e => setError(e.message));
  }, []);
  const save = async (change: Partial<SiteSettings>, label: string) => {
    setSaving(label);
    setError('');
    setNote('');
    try {
      const d = await api<{ settings: SiteSettings }>('/api/site-settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ settings: change }) });
      setSettings(d.settings);
      setNote(`Saved: ${label}. Everyone sees it after their next page load (refresh this page to see it here).`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setSaving('');
    }
  };
  const uploadBackground = async (file: File) => {
    const form = new FormData();
    form.append('file', file);
    setSaving('Monthly24thBackground');
    try {
      const { url } = await api<{ url: string }>('/api/unionradio/cover', { method: 'POST', body: form });
      await save({ monthly24thBackground: url }, 'Monthly24thBackground');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The picture could not be uploaded.');
      setSaving('');
    }
  };
  // 13.058 (Salem E): extra pictures for the phone's top banner (same picture upload as the event background: stored as WebP).
  const addMobileBanner = async (file: File) => {
    if (!settings) return;
    const form = new FormData();
    form.append('file', file);
    setSaving('Phone banner');
    try {
      const { url } = await api<{ url: string }>('/api/unionradio/cover', { method: 'POST', body: form });
      const link = bannerLink.trim();
      await save({ mobileUpTopBanners: [...settings.mobileUpTopBanners, link ? { image_url: url, website: link } : { image_url: url }] }, 'Phone banner added');
      setBannerLink('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The picture could not be uploaded.');
      setSaving('');
    }
  };
  const toggle = (key: keyof SiteSettings, name: string, help: string) => settings && (
    <label className="flex cursor-pointer items-start gap-2 rounded border border-gray-800 p-2" style={{ opacity: 1, width: 'auto', fontSize: '0.875rem', fontWeight: 400 }} data-site-setting={key}>
      <input type="checkbox" className="mt-1" checked={Boolean(settings[key])} disabled={!!saving} onChange={e => void save({ [key]: e.target.checked } as Partial<SiteSettings>, name)} />
      <span><b>{name}</b> <span className={settings[key] ? 'text-green-300' : 'text-red-300'}>({settings[key] ? 'on' : 'off'})</span><br /><span className="text-xs text-gray-400">{help}</span></span>
    </label>
  );
  const names: Record<number, string> = Object.fromEntries(ALL_STORES.map(store => [store.number, store.displayName]));
  return (
    <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/75 p-4">
      <div role="dialog" aria-modal="true" aria-label="Site settings" className="max-h-[90vh] w-[94vw] max-w-2xl overflow-y-auto rounded-md border bg-black p-4 text-white" data-site-settings-panel>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-bold">Site settings</h3>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>Close</Button>
        </div>
        <div className="mb-3 flex flex-wrap gap-1" role="tablist" aria-label="Site settings pages">
          {([[1, 'Page 1: Site'], [2, 'Page 2: Store titles'], [3, 'Page 3: Posting'], [4, 'Page 4: Alerts']] as const).map(([n, label]) => (
            <button key={n} type="button" role="tab" aria-selected={page === n} onClick={() => setPage(n)} data-site-settings-page={n}
              className={`rounded px-3 py-1 text-xs font-semibold ${page === n ? 'uhub-orange-shine bg-orange-600 text-black' : 'border border-gray-700 bg-transparent text-gray-200'}`}>{label}</button>
          ))}
        </div>
        <p className="mb-3 text-xs text-gray-400">Only user id 1 can change these. They are saved on the server and show for everyone on their next page load / refresh (not live).</p>
        {error && <p className="mb-2 rounded bg-red-950 p-2 text-sm text-red-200" role="alert">{error}</p>}
        {note && <p className="mb-2 rounded bg-green-950 p-2 text-sm text-green-200" role="status">{note}</p>}
        {page === 4 && <AlertSettingsPage />}
        {settings && page === 3 && <div className="grid gap-2" data-site-settings-posting>
          {/* 13.059 (Salem B.2.9): both on by default. Off = logged-out visitors may post that kind too (kept as "Anonymous visitor"; at most 30 a day
              per connection; an admin can ban a visitor from Reports). */}
          {toggle('shareAThoughtNeedsLogin', 'Only Logged in Users can use: Share-a-Thought', 'On: only members can add a Share-A-Thought. Off: logged-out visitors can too (shown as "Anonymous visitor"; admins still see which visitor).')}
          {/* 22.030 (Salem, 2026-12-17): the big platinum record button at the top of the phone layout; off (everyone) by default */}
          {toggle('frontPageMicNeedsLogin', 'Only Logged in Users can use: the front page microphone', 'Off (the start): everyone can record with the big platinum button at the top of the phone layout, logged-out visitors too (anonymous, at most 30 a day per connection). On: only logged-in members can. Separate from the Share-a-Thought switch above.')}
          {/* 22.041 (Salem I): pause / resume the Black tickets TheGardenBux gives at every +10 mark */}
          {/* README-UnionWaterfall11.md (V5.01.01): UnionWaterfall#11 (TheWaterfallButton). */}
          {toggle('waterfallReadLinks', 'UnionWaterfall#11 reads shared links', 'On (the start): when a member shares a job link, the server reads that page safely (public sites only, 6 seconds, 1.5 MB, no cookies) to find the pay, company and location. Off: only what the member typed (and the link\'s own words) is checked; postings without a pay are rejected with a Contest button.')}
          {toggle('waterfallBusinessPaidTiers', 'UnionWaterfall#11 paid business tiers (unionDollars)', 'Off (the start): nobody can buy High ($20/month), High-High ($100/week) or High-High-High ($100/day) business tiers; the free plan (10 postings a month) keeps working. On: verified businesses can buy them with their own unionDollars (logged in the ledger and UnionDollarLog). The Union pays nothing either way.')}
          {toggle('gardenBuxGivingTickets', 'Bux From TheGardenBux Being Given Out: Yes or No?', 'On (Yes, the start): a post that first reaches +10, +20, +30 … gives its owner 1 Black ticket (at most 100 each). Off (No): nobody gets one; marks reached while paused are paid at that post\'s next vote or +10 after you switch it back on. Votes and posts keep working.')}
          {/* 22.047 (Salem F): the crypto (Tether) switch is READY but commented out, so crypto stays off. To bring it back, put this line back
              with the rest listed in README 23.4 "Crypto: ready, not switched on":
              toggle('withdrawCryptoOpen', 'Crypto withdrawals (Tether)', '…') */}
          {toggle('goLiveNeedsLogin', 'Only Logged in Users can use: Go-Live', 'On: only members can Go-Live!. Off: logged-out visitors can too (same rules as above).')}
          {/* 13.060 (Salem A): the Quest 115 switch */}
          {toggle('worldFeedVisitorsCanRead', 'Logged-out visitors can read the World Feed', 'On: visitors see the posts (posting, replies and votes still need an account). Off: visitors see "Log-in to: View & Use" instead.')}
        </div>}
        {settings && page === 2 && <div className="grid gap-2" data-store-titles>
          <p className="text-xs text-gray-400">The title over each far-right store's list (it says "Store 15" etc. until you rename it). Up to 60 letters; empty = "Store NN".</p>
          <div className="grid gap-1 sm:grid-cols-2">
            {Array.from({ length: 30 }, (_, i) => i + 1).map(n => (
              <label key={n} className="grid gap-0.5 text-xs" style={{ opacity: 1, width: 'auto', fontSize: '0.75rem', fontWeight: 400 }}>
                <span className="text-gray-400">#{String(n).padStart(2, '0')} · {names[n] || ''}</span>
                <input value={titles[String(n)] || ''} maxLength={60} placeholder={`Store ${String(n).padStart(2, '0')}`} data-store-title-input={n}
                  onChange={e => setTitles(t => ({ ...t, [String(n)]: e.target.value }))}
                  className="w-full rounded border border-gray-700 bg-black px-2 py-1 text-sm text-white" />
              </label>
            ))}
          </div>
          <div><Button type="button" size="sm" className="uhub-orange-shine bg-orange-600 text-black hover:bg-orange-500" disabled={!!saving}
            onClick={() => void save({ storeTitles: Object.fromEntries(Object.entries(titles).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v)) }, 'Store titles')} data-save-store-titles>Save the store titles</Button></div>
        </div>}
        {!settings ? <div className="uhub-skeleton h-40 w-full rounded" role="status" aria-label="Loading site settings" /> : page === 1 && <div className="grid gap-2">
          {toggle('advertiseUpTop', 'Advertise-upTop? (desktop)', 'On: the top banner rotates. Off: it stays on its current (default) picture, and the whole top section (Broadcast / Stores / UnionRadio / Home, the banner, the 10,000 buttons, the avatar, Log In) is half as tall.')}
          {toggle('advertiseUpTopMobile', 'Advertise-upTop? (phones)', 'Phones only. On: the phone\'s top banner rotates (with the extra phone pictures below). Off: it stays on its first picture.')}
          <section className="grid gap-2 rounded border border-gray-800 p-2 text-sm" data-site-setting="mobileUpTopBanners">
            <b>Phone upTop banners</b>
            <span className="text-xs text-gray-400">Extra pictures that rotate in the phone's top banner (after the cover pictures). Up to 20. Optional link (https://) opens when tapped.</span>
            {settings.mobileUpTopBanners.length ? <div className="grid grid-cols-3 gap-2">{settings.mobileUpTopBanners.map((b, i) => (
              <div key={`${b.image_url}-${i}`} className="relative overflow-hidden rounded border border-gray-700">
                <img src={b.image_url} alt="" className="h-16 w-full object-cover" />
                <button type="button" className="absolute right-1 top-1 rounded bg-black/80 px-1 text-xs text-white" aria-label="Remove this phone banner" disabled={!!saving}
                  onClick={() => void save({ mobileUpTopBanners: settings.mobileUpTopBanners.filter((_, j) => j !== i) }, 'Phone banner removed')}>✕</button>
                {b.website && <p className="truncate px-1 text-[10px] text-gray-400">{b.website}</p>}
              </div>
            ))}</div> : <p className="text-xs text-gray-500">None yet.</p>}
            <div className="flex flex-wrap items-center gap-2">
              <input value={bannerLink} onChange={e => setBannerLink(e.target.value)} placeholder="Link (optional, https://…)" maxLength={400}
                className="min-w-0 flex-1 rounded border border-gray-700 bg-black px-2 py-1 text-xs text-white" aria-label="Link for the next phone banner" />
              <label className="inline-flex cursor-pointer items-center rounded border border-gray-600 px-2 py-1 text-xs" style={{ opacity: 1, width: 'auto', fontSize: '0.75rem', fontWeight: 400 }}>
                Add a phone banner picture
                <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden" disabled={settings.mobileUpTopBanners.length >= 20} onChange={e => { const f = e.target.files?.[0]; if (f) void addMobileBanner(f); }} data-add-mobile-banner />
              </label>
            </div>
          </section>
          {toggle('advertiseDownBottom', 'Advertise-downBottom?', 'On: the bottom bar (social links left and right, the bottom banner). Off: the whole bottom bar is gone.')}
          {toggle('leftCarouselAds', 'ToggleLeftCarouselAds', 'The carousel under the uHome-Hub (bottom left; on phones, in Stores). Off: gone. On: back, with its (new) pictures rotating.')}
          {toggle('rightCarouselAds', 'ToggleRightCarouselAds', 'The carousel in the far-right store column (between the Union Store and the members\' stores). Off: gone. On: back.')}
          {toggle('bookScrollbar', 'ToggleScrollBar', 'On: the 10,000-button scrollbar in the middle (the "book"). Off: back on the right, the original layout.')}
          {toggle('showAccountNumbers', 'Show account numbers', 'On: members see the account number (like #817) next to names on profiles. Off: only the top admins see them.')}
          <label className="grid gap-1 rounded border border-gray-800 p-2 text-sm" style={{ opacity: 1, width: 'auto', fontSize: '0.875rem', fontWeight: 400 }}>
            <b>Far-right default store</b>
            <span className="text-xs text-gray-400">The store the far-right column opens on (it was always UnionSAM#20).</span>
            <select value={settings.defaultStore} disabled={!!saving} onChange={e => void save({ defaultStore: Number(e.target.value) }, 'Far-right default store')}
              className="w-full rounded border border-gray-700 bg-gray-900 p-1 text-sm text-white" style={{ color: '#ffffff' }} data-site-setting="defaultStore">
              {Array.from({ length: 30 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{names[n] || `#${String(n).padStart(2, '0')}`}</option>)}
            </select>
          </label>
          <section className="grid gap-2 rounded border border-yellow-800/70 p-2 text-sm" data-site-setting="monthly24th">
            <b>Monthly24thBackground</b>
            <span className="text-xs text-gray-400">The "Next Union Event" card (uHub, top left). The date is always the next 24th (from 12:01 am on the 25th it shows next month's). Put {'{date}'} where the date goes.</span>
            <div className="relative h-28 overflow-hidden rounded border border-gray-700 bg-gray-900">
              {settings.monthly24thBackground ? <img src={settings.monthly24thBackground} alt="" className="h-full w-full object-cover" /> : <p className="p-2 text-xs text-gray-400">No background of its own: the carousel's picture shows.</p>}
              <p className="absolute inset-x-0 bottom-0 bg-black/70 px-2 py-1 text-center text-xs font-bold">{union24thWords(words)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex cursor-pointer items-center rounded border border-gray-600 px-2 py-1 text-xs" style={{ opacity: 1, width: 'auto', fontSize: '0.75rem', fontWeight: 400 }}>
                Upload a background picture
                <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void uploadBackground(f); }} />
              </label>
              {settings.monthly24thBackground && <Button type="button" size="sm" variant="outline" className="border-gray-600 bg-transparent text-white" disabled={!!saving} onClick={() => void save({ monthly24thBackground: '' }, 'Monthly24thBackground removed')}>Remove the picture</Button>}
            </div>
            <input value={words} onChange={e => setWords(e.target.value)} maxLength={200} aria-label="The words on the event card"
              className="w-full rounded border border-gray-700 bg-black px-2 py-1 text-sm text-white" data-site-setting="monthly24thWords" />
            <div><Button type="button" size="sm" className="uhub-orange-shine bg-orange-600 text-black hover:bg-orange-500" disabled={!!saving || !words.trim() || words === settings.monthly24thWords} onClick={() => void save({ monthly24thWords: words.trim() }, 'Event words')}>Save the words</Button></div>
          </section>
          {saving && <p className="text-xs text-gray-400" role="status">Saving {saving}…</p>}
        </div>}
      </div>
    </div>
  );
}
