// UmiMatch#22 Settings (Quest 62, 2026-12-12; README section 17).
// Old version (out of date, before 13.040): one form sent everything at once, always including `priority_image` (a column that
// didn't exist), so every save failed with no message. Photos showed by object-key order, so labels could be wrong.
// Now: photos upload/replace/remove on their own right away (slots stay filled from 1 up, one empty "Add photo" slot at a time,
// Salem's spec in README section 29, was umimatch-ui-upgrade.md); "First photo" shows only with 2+ photos; Save sends the text choices; every error shows.
// 13.042 (Salem): profile tips (only ever shown here), a prompt behind each photo (only matches can flip to it) with a count of
// how many matches flipped it, prompts, voice hello, 3 interests, intention + "show me people here for", distance OR a drawn area,
// hide my town / hide my marker, and "On-screen arrows" for phones. Toggles save right away; text saves with its own button.
import React, { useEffect, useState } from 'react';
import { ChevronLeft, Lightbulb } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { pictureAsset } from '../../lib/picture-assets';
import {
  GENDERS, INTERESTS, INTENTIONS, PHOTO_SLOTS, PROMPT_IDEAS, type OwnProfile, type PhotoSlot, type Prompt, charCount, umiApi,
} from './umimatch-shared';
import { askBrowserPermission } from './umimatch-notify';
import { VoiceRecorder } from './UmiMatchVoice';
import type { PickedPlace } from './UmiMatchLocationMap';

const UmiMatchLocationMap = React.lazy(() => import('./UmiMatchLocationMap'));
const MapSkeleton = () => <div className="uhub-skeleton h-full min-h-[300px] w-full rounded-md" aria-label="Loading map" role="status" />;
const field = { color: 'white', backgroundColor: '#111827' };
const TAG_MAX = 15;
const cutChars = (text: string, max: number) => Array.from(text).slice(0, max).join('');

/** Private tips for the member's own profile (Salem: shown only while editing your own profile, nowhere else). */
function profileTips(p: OwnProfile): string[] {
  const photos = PHOTO_SLOTS.filter(slot => p[slot]).length;
  const tips: string[] = [];
  if (!photos) tips.push('Add a photo of yourself. Profiles without photos are easy to skip.');
  else if (photos === 1) tips.push('Add a second photo. More photos show more of you.');
  if (!p.bio || p.bio.trim().length < 40) tips.push('Write a few more words in your bio (what you love, what you are looking for).');
  if (!(p.prompts || []).length) tips.push('Answer a prompt. People can like one exact answer and start talking about it.');
  if (!(p.interest_tags || []).length) tips.push('Add your 3 interests (an emoji and a word or two each).');
  if (!p.city) tips.push('Choose your town on the map, so people near you can find you.');
  if (!p.intention) tips.push("Say what you're here for (dating, friends or long-term).");
  if (!p.has_voice) tips.push('Record a 10-second voice hello. A real voice is hard for fake profiles to copy.');
  if (photos > 1 && !(p.photo_backs || []).some(Boolean)) tips.push('Write something behind one of your photos. Matches can flip it to read it.');
  if (!p.gender || !p.interested_in) tips.push('Fill in "I am" and "Interested in", so the right people see you.');
  return tips;
}

const UmiMatchSettings = ({ profile, onProfile }: { profile: OwnProfile; onProfile: (profile: OwnProfile) => void }) => {
  const [form, setForm] = useState({ bio: '', gender: '', interested_in: '', max_distance: 100, intention: '', intention_filter: [] as string[] });
  const [prompts, setPrompts] = useState<Prompt[]>([]);
  const [tags, setTags] = useState<string[]>(['', '', '']);
  const [backs, setBacks] = useState<string[]>(['', '', '', '', '']);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [mapMode, setMapMode] = useState<null | 'pick' | 'draw'>(null);
  const [picked, setPicked] = useState<PickedPlace | null>(null);
  const [drawn, setDrawn] = useState<[number, number][] | null>(null);
  const [mapStatus, setMapStatus] = useState('');

  useEffect(() => {
    setForm({
      bio: profile.bio || '', gender: profile.gender || '', interested_in: profile.interested_in || '', max_distance: profile.max_distance || 100,
      intention: profile.intention || '', intention_filter: profile.intention_filter || [],
    });
  }, [profile.bio, profile.gender, profile.interested_in, profile.max_distance, profile.intention, profile.intention_filter]);
  useEffect(() => { setPrompts(profile.prompts || []); }, [profile.prompts]);
  useEffect(() => { const t = profile.interest_tags || []; setTags([t[0] || '', t[1] || '', t[2] || '']); }, [profile.interest_tags]);
  useEffect(() => { setBacks(PHOTO_SLOTS.map((_, i) => profile.photo_backs?.[i] || '')); }, [profile.photo_backs]);

  const run = async (label: string, work: () => Promise<{ profile: OwnProfile }>, done: string): Promise<boolean> => {
    setBusy(label);
    setStatus(null);
    try {
      onProfile((await work()).profile);
      setStatus({ text: done });
      return true;
    } catch (error) {
      setStatus({ text: error instanceof Error ? error.message : 'Saving failed.', error: true });
      return false;
    } finally {
      setBusy(null);
    }
  };
  const put = (json: unknown) => () => umiApi<{ profile: OwnProfile }>('profile', { method: 'PUT', json });

  const filled = PHOTO_SLOTS.filter(slot => profile[slot]);
  const nextEmpty = PHOTO_SLOTS.find(slot => !profile[slot]);

  const uploadPhoto = (slot: PhotoSlot, file: File | undefined) => {
    if (!file) return;
    const data = new FormData();
    data.append(slot, file);
    void run(`photo-${slot}`, () => umiApi('profile', { method: 'PUT', body: data }), 'Photo saved.');
  };
  const removePhoto = (slot: PhotoSlot) => {
    if (!confirm('Remove this photo? What you wrote behind it goes too.')) return;
    void run(`photo-${slot}`, put({ remove_image: slot }), 'Photo removed.');
  };
  const makeFirst = (slot: PhotoSlot) => void run('priority', put({ priority_image: slot }), 'First photo chosen.');
  const saveBack = (index: number) => {
    if ((profile.photo_backs?.[index] || '') === backs[index]) return;
    void run('backs', put({ photo_backs: backs }), 'Saved what is behind your photo.');
  };
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    void run('save', put(form), 'UmiMatch settings saved.');
  };
  // 13.050: front-page.php's old `label { opacity: .4; color: #a1a1a1; font-size: 24px }` (made for the old radio archive tabs) leaks
  // into the uHub and made these switches look switched off. Undo: remove `style={switchLabel}` from the three labels.
  const switchLabel: React.CSSProperties = { opacity: 1, color: '#e5e7eb', fontSize: '0.875rem', fontWeight: 400, width: 'auto', display: 'flex' };
  const toggle = (name: 'hide_town' | 'hide_marker' | 'onscreen_keys' | 'undiscoverable', on: boolean, done: string) => void run(name, put({ [name]: on }), done);
  const confirmCity = () => {
    if (!picked) return;
    void run('city', put({ city: picked.city, region: picked.region, lat: picked.lat, lng: picked.lng }), `City saved: ${picked.city}.`)
      .then(ok => { if (ok) { setMapMode(null); setPicked(null); } });
  };
  const confirmShape = () => {
    if (!drawn) return;
    void run('shape', put({ search_mode: 'shape', search_shape: drawn }), 'Your drawn area is saved. Discover now shows people inside it.')
      .then(ok => { if (ok) { setMapMode(null); setDrawn(null); } });
  };

  const saved = typeof profile.area_lat === 'number' && typeof profile.area_lng === 'number' ? { lat: profile.area_lat, lng: profile.area_lng } : null;
  const first = profile.priority_image && profile[profile.priority_image] ? profile.priority_image : filled[0];
  const tips = profileTips(profile);
  const shapeMode = profile.search_mode === 'shape';

  return <form onSubmit={save} className="grid gap-4 text-white">
    {tips.length > 0 && <section className="rounded border border-yellow-700 bg-yellow-950/40 p-3 text-sm" aria-label="Tips for your profile">
      <h4 className="mb-1 flex items-center gap-1 font-bold text-yellow-200"><Lightbulb className="h-4 w-4" />Tips for your profile <span className="text-xs font-normal text-yellow-200/70">(only you see these)</span></h4>
      <ul className="list-disc space-y-0.5 pl-5 text-yellow-100">{tips.map(tip => <li key={tip}>{tip}</li>)}</ul>
    </section>}

    <section className="grid gap-2">
      <h4 className="font-bold">Photos <span className="text-xs font-normal text-gray-400">(up to 5)</span></h4>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {filled.map((slot, index) => {
          const slotIndex = PHOTO_SLOTS.indexOf(slot);
          const flips = profile.flip_counts?.[slot] || 0;
          return <div key={slot} className={`relative overflow-hidden rounded border ${slot === first ? 'border-red-500' : 'border-gray-700'} bg-gray-900`}>
            <img src={pictureAsset(profile[slot])} data-original={profile[slot] || undefined} alt={`Photo ${index + 1}`} className="h-32 w-full object-cover" />
            <div className="grid gap-1 p-2 text-xs">
              <span className="font-bold text-gray-300">Photo {index + 1}{slot === first && filled.length > 1 ? ' · shown first' : ''}</span>
              <label className="cursor-pointer text-cyan-300 hover:underline">Replace
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" disabled={!!busy} onChange={event => uploadPhoto(slot, event.target.files?.[0])} />
              </label>
              {filled.length > 1 && slot !== first && <button type="button" className="border-0 bg-transparent p-0 text-left text-orange-300 hover:underline" disabled={!!busy} onClick={() => makeFirst(slot)}>Show this first</button>}
              <button type="button" className="border-0 bg-transparent p-0 text-left text-red-400 hover:underline" disabled={!!busy} onClick={() => removePhoto(slot)}>Remove</button>
              <label className="grid gap-0.5 text-gray-400">Behind this photo (optional; only matches can flip to read it)
                <textarea value={backs[slotIndex]} maxLength={200} rows={2} style={field} className="rounded border p-1 text-xs"
                  onChange={event => setBacks(list => list.map((v, i) => (i === slotIndex ? event.target.value : v)))} onBlur={() => saveBack(slotIndex)} />
              </label>
              {backs[slotIndex] && <span className="text-gray-400">Flipped by {flips} {flips === 1 ? 'match' : 'matches'}</span>}
            </div>
            {busy === `photo-${slot}` && <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-xs">Saving…</div>}
          </div>;
        })}
        {nextEmpty && (
          <label className="flex min-h-32 cursor-pointer flex-col items-center justify-center gap-1 rounded border border-dashed border-gray-600 bg-gray-900/50 p-2 text-center text-xs text-gray-400 hover:border-red-500">
            {busy === `photo-${nextEmpty}` ? 'Uploading…' : <><span className="text-2xl">+</span>{filled.length ? 'Add another photo' : 'Add your first photo'}</>}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" disabled={!!busy} onChange={event => uploadPhoto(nextEmpty, event.target.files?.[0])} />
          </label>
        )}
      </div>
    </section>

    <section className="grid gap-2">
      <h4 className="font-bold">Voice hello</h4>
      <VoiceRecorder profile={profile} onProfile={onProfile} />
    </section>

    <section className="grid gap-2">
      <h4 className="font-bold">Prompts <span className="text-xs font-normal text-gray-400">(up to 3; people can like one exact answer and send a note with it)</span></h4>
      <datalist id="umimatch-prompt-ideas">{PROMPT_IDEAS.map(idea => <option key={idea} value={idea} />)}</datalist>
      {prompts.map((prompt, i) => <div key={i} className="grid gap-1 rounded border border-gray-800 p-2">
        <input list="umimatch-prompt-ideas" value={prompt.q} maxLength={80} placeholder="Pick or write a question" style={field} className="rounded border p-2 text-sm"
          onChange={e => setPrompts(list => list.map((p, j) => (j === i ? { ...p, q: e.target.value } : p)))} />
        <textarea value={prompt.a} maxLength={250} placeholder="Your answer" style={field} className="min-h-16 rounded border p-2 text-sm"
          onChange={e => setPrompts(list => list.map((p, j) => (j === i ? { ...p, a: e.target.value } : p)))} />
        <button type="button" className="justify-self-start border-0 bg-transparent p-0 text-xs text-red-400 hover:underline" onClick={() => setPrompts(list => list.filter((_, j) => j !== i))}>Remove this prompt</button>
      </div>)}
      <div className="flex flex-wrap gap-2">
        {prompts.length < 3 && <Button type="button" size="sm" variant="outline" onClick={() => setPrompts(list => [...list, { q: '', a: '' }])}>Add a prompt</Button>}
        <Button type="button" size="sm" disabled={!!busy} onClick={() => void run('prompts', put({ prompts }), 'Prompts saved.')}>{busy === 'prompts' ? 'Saving…' : 'Save prompts'}</Button>
      </div>
    </section>

    <section className="grid gap-2">
      <h4 className="font-bold">My 3 interests <span className="text-xs font-normal text-gray-400">(an emoji and words, up to {TAG_MAX} characters each; shown on your profile)</span></h4>
      <div className="grid gap-2 sm:grid-cols-3">
        {tags.map((tag, i) => <label key={i} className="grid gap-0.5 text-xs text-gray-400">
          <input value={tag} placeholder={['🎸 Guitar', '🌮 Tacos', '🥾 Hiking'][i]} style={field} className="rounded border p-2 text-sm"
            onChange={e => { const v = cutChars(e.target.value, TAG_MAX); setTags(list => list.map((t, j) => (j === i ? v : t))); }} />
          <span>{charCount(tag)}/{TAG_MAX}</span>
        </label>)}
      </div>
      <Button type="button" size="sm" className="justify-self-start" disabled={!!busy} onClick={() => void run('tags', put({ interest_tags: tags }), 'Interests saved.')}>{busy === 'tags' ? 'Saving…' : 'Save interests'}</Button>
    </section>

    <section className="grid gap-2">
      <h4 className="font-bold">City</h4>
      <div className="flex items-center gap-2">
        <div className="flex-1 truncate rounded border bg-gray-900 p-2 text-sm">{profile.city || 'No city chosen yet'}</div>
        <Button type="button" size="sm" onClick={() => { setMapStatus(''); setPicked(null); setMapMode('pick'); }}>Choose on map</Button>
      </div>
      <p className="text-xs text-gray-400">UmiMatch never tracks where you are: you choose the spot. Only your city and a spot rounded to about 1–2 miles are saved. Others see your city and a rough distance, never your exact spot.</p>
      <label className="flex items-center gap-2 text-sm" style={switchLabel}><input type="checkbox" checked={Number(profile.hide_town) === 1} disabled={!!busy}
        onChange={e => toggle('hide_town', e.target.checked, e.target.checked ? `Others now see only ${profile.region || 'your region'}, not your town.` : 'Others see your town again.')} />
        Hide my town (others see only my county or region{profile.region ? `: ${profile.region}` : ''})</label>
      <label className="flex items-center gap-2 text-sm" style={switchLabel}><input type="checkbox" checked={Number(profile.hide_marker) === 1} disabled={!!busy}
        onChange={e => toggle('hide_marker', e.target.checked, e.target.checked ? 'You are no longer counted on the map.' : 'You are counted on the map again.')} />
        Hide my marker (I'm not counted on the UmiMatch map)</label>
      {/* 13.050 (Salem): Undiscoverable, default off. A break from UmiMatch; matches and chats keep working. */}
      <label className="flex items-start gap-2 text-sm" style={switchLabel}><input type="checkbox" className="mt-1" checked={Number(profile.undiscoverable) === 1} disabled={!!busy} aria-describedby="umimatch-undiscoverable-help"
        onChange={e => toggle('undiscoverable', e.target.checked, e.target.checked ? 'You are undiscoverable: nobody new can swipe on you, and Discover is paused for you. Your matches and chats still work.' : 'You are discoverable again: people can swipe on you, and Discover is back on.')} />
        <span><b>Undiscoverable</b> <span id="umimatch-undiscoverable-help" className="block text-xs text-gray-400">Take a break: you're taken off Discover and the map, nobody new can swipe on you, and you can't discover new people. Your matches, chats and games keep going. Off by default.</span></span></label>
    </section>

    <section className="grid gap-2">
      <h4 className="font-bold">About you</h4>
      <textarea value={form.bio} onChange={event => setForm({ ...form, bio: event.target.value })} maxLength={1000} style={field} className="min-h-24 rounded border p-2 placeholder:text-gray-500" placeholder="Bio" />
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-xs text-gray-400">I am
          <select value={form.gender} onChange={event => setForm({ ...form, gender: event.target.value })} style={field} className="rounded border p-2 text-sm">
            <option value="">Choose…</option>
            {GENDERS.map(option => <option key={option}>{option}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs text-gray-400">Interested in
          <select value={form.interested_in} onChange={event => setForm({ ...form, interested_in: event.target.value })} style={field} className="rounded border p-2 text-sm">
            <option value="">Choose…</option>
            {INTERESTS.map(option => <option key={option}>{option}</option>)}
          </select>
        </label>
      </div>
      <label className="grid gap-1 text-xs text-gray-400">I'm here for
        <select value={form.intention} onChange={event => setForm({ ...form, intention: event.target.value })} style={field} className="rounded border p-2 text-sm">
          <option value="">Not saying</option>
          {INTENTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <fieldset className="grid gap-1 text-xs text-gray-400"><legend>Show me people here for (none ticked = everyone)</legend>
        <div className="flex flex-wrap gap-3 text-sm text-white">{INTENTIONS.map(([value, label]) => <label key={value} className="flex items-center gap-1">
          <input type="checkbox" checked={form.intention_filter.includes(value)}
            onChange={e => setForm({ ...form, intention_filter: e.target.checked ? [...form.intention_filter, value] : form.intention_filter.filter(v => v !== value) })} />{label}</label>)}</div>
      </fieldset>
    </section>

    <section className="grid gap-2">
      <h4 className="font-bold">Search area</h4>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="How to choose who is near">
        <Button type="button" size="sm" role="radio" aria-checked={!shapeMode} variant={!shapeMode ? 'default' : 'outline'} disabled={!!busy}
          onClick={() => { if (shapeMode) void run('mode', put({ search_mode: 'radius' }), 'Using a distance again.'); }}>Distance</Button>
        <Button type="button" size="sm" role="radio" aria-checked={shapeMode} variant={shapeMode ? 'default' : 'outline'} disabled={!!busy}
          onClick={() => { setDrawn(null); setMapStatus(''); setMapMode('draw'); }}>{profile.search_shape ? 'My drawn area (redraw)' : 'Draw my own area'}</Button>
        {!shapeMode && profile.search_shape && <Button type="button" size="sm" variant="outline" disabled={!!busy} onClick={() => void run('mode', put({ search_mode: 'shape' }), 'Using your drawn area again.')}>Use my drawn area</Button>}
      </div>
      {!shapeMode ? <label className="grid gap-1 text-xs text-gray-400">Show people up to <span className="text-sm font-bold text-white">{form.max_distance} miles</span> away
        <input type="range" min={1} max={300} value={form.max_distance} onChange={event => setForm({ ...form, max_distance: Number(event.target.value) })} />
      </label> : <p className="text-xs text-gray-400">Discover shows people whose town is inside the area you drew.</p>}
    </section>

    {/* 13.041: notifications were asked once when signing up; this lets the member change their answer. Saves right away. */}
    <section className="space-y-2 rounded border border-gray-800 p-3">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={Number(profile.notify_opt_in) === 1} disabled={busy === 'notify'} onChange={event => {
          const on = event.target.checked;
          void run('notify', async () => { if (on) await askBrowserPermission(); return umiApi('profile', { method: 'PUT', json: { notify_opt_in: on } }); },
            on ? 'Notifications are on.' : 'Notifications are off.');
        }} />
        Notify me when someone likes me, is Supah-Interested in me, matches with me, invites me to a game or messages me
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={Number(profile.onscreen_keys) === 1} disabled={!!busy}
          onChange={e => toggle('onscreen_keys', e.target.checked, e.target.checked ? 'On-screen arrows are on.' : 'On-screen arrows are off (swipe instead).')} />
        On-screen arrows on phones (tap ← Skip, → Like, ↑ Supah-Interested, ↓ Game instead of swiping)
      </label>
    </section>

    {status && <p role="status" className={`rounded p-2 text-sm ${status.error ? 'bg-red-950 text-red-300' : 'bg-green-950 text-green-300'}`}>{status.text}</p>}
    <Button type="submit" disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save Settings'}</Button>

    {mapMode && (
      <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/80 p-4">
        <div className="relative flex h-[80vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border bg-black shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-gray-900 p-3 text-white">
            <div className="flex items-center gap-3">
              <Button type="button" variant="ghost" size="sm" className="uhub-orange-shine bg-orange-500 text-white hover:bg-orange-600" onClick={() => setMapMode(null)}><ChevronLeft className="h-4 w-4" /> Back</Button>
              <h3 className="font-bold">{mapMode === 'pick' ? 'Click your town on the map' : 'Press and drag to draw around the area you want'}</h3>
            </div>
            {mapMode === 'pick' ? <div className="flex items-center gap-3">
              <span className="text-sm text-gray-400">{mapStatus || <>Selected: <span className="font-bold text-orange-400">{picked?.city || profile.city || '…'}</span></>}</span>
              <Button type="button" size="sm" disabled={!picked || busy === 'city'} onClick={confirmCity}>{busy === 'city' ? 'Saving…' : 'Confirm'}</Button>
            </div> : <div className="flex items-center gap-2">
              <span className="text-sm text-gray-400">{mapStatus || (drawn ? 'Looks good? Save it, or draw again.' : 'Tip: zoom first, then draw.')}</span>
              <Button type="button" size="sm" variant="outline" disabled={!drawn} onClick={() => setDrawn(null)}>Clear</Button>
              <Button type="button" size="sm" disabled={!drawn || busy === 'shape'} onClick={confirmShape}>{busy === 'shape' ? 'Saving…' : 'Save area'}</Button>
            </div>}
          </div>
          <div className="relative flex-1">
            <React.Suspense fallback={<MapSkeleton />}>
              <UmiMatchLocationMap mode={mapMode} saved={saved} shape={mapMode === 'draw' ? drawn : profile.search_shape || null}
                onPicked={(place, message) => { setPicked(place); setMapStatus(message); }}
                onDrawn={(points, message) => { setDrawn(points); setMapStatus(message); }} />
            </React.Suspense>
          </div>
          {status?.error && <p className="bg-red-950 p-2 text-sm text-red-300">{status.text}</p>}
        </div>
      </div>
    )}
  </form>;
};

export default UmiMatchSettings;
