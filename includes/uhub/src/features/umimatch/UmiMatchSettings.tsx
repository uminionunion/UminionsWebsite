// UmiMatch#22 Settings (Quest 62, 2026-12-12; README section 17).
// Old version (out of date, before 13.040): one form sent everything at once, always including `priority_image` (a column that
// didn't exist), so every save failed with no message. Photos showed by object-key order, so labels could be wrong.
// Now: photos upload/replace/remove on their own right away (slots stay filled from 1 up, one empty "Add photo" slot at a time,
// Salem's spec in umimatch-ui-upgrade.md); "First photo" shows only with 2+ photos; Save sends the text choices; every error shows.
import React, { useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { pictureAsset } from '../../lib/picture-assets';
import { GENDERS, INTERESTS, PHOTO_SLOTS, type OwnProfile, type PhotoSlot, umiApi } from './umimatch-shared';
import type { PickedPlace } from './UmiMatchLocationMap';

const UmiMatchLocationMap = React.lazy(() => import('./UmiMatchLocationMap'));
const MapSkeleton = () => <div className="uhub-skeleton h-full min-h-[300px] w-full rounded-md" aria-label="Loading map" role="status" />;
const field = { color: 'white', backgroundColor: '#111827' };

const UmiMatchSettings = ({ profile, onProfile }: { profile: OwnProfile; onProfile: (profile: OwnProfile) => void }) => {
  const [form, setForm] = useState({ bio: '', gender: '', interested_in: '', max_distance: 100 });
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [picked, setPicked] = useState<PickedPlace | null>(null);
  const [mapStatus, setMapStatus] = useState('');

  useEffect(() => {
    setForm({ bio: profile.bio || '', gender: profile.gender || '', interested_in: profile.interested_in || '', max_distance: profile.max_distance || 100 });
  }, [profile.bio, profile.gender, profile.interested_in, profile.max_distance]);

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

  const filled = PHOTO_SLOTS.filter(slot => profile[slot]);
  const nextEmpty = PHOTO_SLOTS.find(slot => !profile[slot]);

  const uploadPhoto = (slot: PhotoSlot, file: File | undefined) => {
    if (!file) return;
    const data = new FormData();
    data.append(slot, file);
    void run(`photo-${slot}`, () => umiApi('profile', { method: 'PUT', body: data }), 'Photo saved.');
  };
  const removePhoto = (slot: PhotoSlot) => {
    if (!confirm('Remove this photo?')) return;
    void run(`photo-${slot}`, () => umiApi('profile', { method: 'PUT', json: { remove_image: slot } }), 'Photo removed.');
  };
  const makeFirst = (slot: PhotoSlot) => void run('priority', () => umiApi('profile', { method: 'PUT', json: { priority_image: slot } }), 'First photo chosen.');
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    void run('save', () => umiApi('profile', { method: 'PUT', json: form }), 'UmiMatch settings saved.');
  };
  const confirmCity = () => {
    if (!picked) return;
    void run('city', () => umiApi('profile', { method: 'PUT', json: { city: picked.city, lat: picked.lat, lng: picked.lng } }), `City saved: ${picked.city}.`)
      .then(ok => { if (ok) { setMapOpen(false); setPicked(null); } });
  };

  const saved = typeof profile.area_lat === 'number' && typeof profile.area_lng === 'number' ? { lat: profile.area_lat, lng: profile.area_lng } : null;
  const first = profile.priority_image && profile[profile.priority_image] ? profile.priority_image : filled[0];

  return <form onSubmit={save} className="grid gap-4 text-white">
    <section className="grid gap-2">
      <h4 className="font-bold">Photos <span className="text-xs font-normal text-gray-400">(up to 5)</span></h4>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {filled.map((slot, index) => (
          <div key={slot} className={`relative overflow-hidden rounded border ${slot === first ? 'border-red-500' : 'border-gray-700'} bg-gray-900`}>
            <img src={pictureAsset(profile[slot])} data-original={profile[slot] || undefined} alt={`Photo ${index + 1}`} className="h-32 w-full object-cover" />
            <div className="grid gap-1 p-2 text-xs">
              <span className="font-bold text-gray-300">Photo {index + 1}{slot === first && filled.length > 1 ? ' · shown first' : ''}</span>
              <label className="cursor-pointer text-cyan-300 hover:underline">Replace
                <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" disabled={!!busy} onChange={event => uploadPhoto(slot, event.target.files?.[0])} />
              </label>
              {filled.length > 1 && slot !== first && <button type="button" className="border-0 bg-transparent p-0 text-left text-orange-300 hover:underline" disabled={!!busy} onClick={() => makeFirst(slot)}>Show this first</button>}
              <button type="button" className="border-0 bg-transparent p-0 text-left text-red-400 hover:underline" disabled={!!busy} onClick={() => removePhoto(slot)}>Remove</button>
            </div>
            {busy === `photo-${slot}` && <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-xs">Saving…</div>}
          </div>
        ))}
        {nextEmpty && (
          <label className="flex min-h-32 cursor-pointer flex-col items-center justify-center gap-1 rounded border border-dashed border-gray-600 bg-gray-900/50 p-2 text-center text-xs text-gray-400 hover:border-red-500">
            {busy === `photo-${nextEmpty}` ? 'Uploading…' : <><span className="text-2xl">+</span>{filled.length ? 'Add another photo' : 'Add your first photo'}</>}
            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" disabled={!!busy} onChange={event => uploadPhoto(nextEmpty, event.target.files?.[0])} />
          </label>
        )}
      </div>
    </section>

    <section className="grid gap-2">
      <h4 className="font-bold">City</h4>
      <div className="flex items-center gap-2">
        <div className="flex-1 truncate rounded border bg-gray-900 p-2 text-sm">{profile.city || 'No city chosen yet'}</div>
        <Button type="button" size="sm" onClick={() => { setMapStatus(''); setPicked(null); setMapOpen(true); }}>Choose on map</Button>
      </div>
      <p className="text-xs text-gray-400">Only your city and a spot rounded to about 1–2 miles are saved. Others see your city and a rough distance, never your exact spot.</p>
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
      <label className="grid gap-1 text-xs text-gray-400">Show people up to <span className="text-sm font-bold text-white">{form.max_distance} miles</span> away
        <input type="range" min={1} max={300} value={form.max_distance} onChange={event => setForm({ ...form, max_distance: Number(event.target.value) })} />
      </label>
    </section>

    {status && <p role="status" className={`rounded p-2 text-sm ${status.error ? 'bg-red-950 text-red-300' : 'bg-green-950 text-green-300'}`}>{status.text}</p>}
    <Button type="submit" disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save Settings'}</Button>

    {mapOpen && (
      <div className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/80 p-4">
        <div className="relative flex h-[80vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border bg-black shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-gray-900 p-3 text-white">
            <div className="flex items-center gap-3">
              <Button type="button" variant="ghost" size="sm" className="bg-orange-500 text-white hover:bg-orange-600" onClick={() => setMapOpen(false)}><ChevronLeft className="h-4 w-4" /> Back</Button>
              <h3 className="font-bold">Click your town on the map</h3>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-sm text-gray-400">{mapStatus || <>Selected: <span className="font-bold text-orange-400">{picked?.city || profile.city || '…'}</span></>}</span>
              <Button type="button" size="sm" disabled={!picked || busy === 'city'} onClick={confirmCity}>{busy === 'city' ? 'Saving…' : 'Confirm'}</Button>
            </div>
          </div>
          <div className="relative flex-1">
            <React.Suspense fallback={<MapSkeleton />}>
              <UmiMatchLocationMap saved={saved} onPicked={(place, message) => { setPicked(place); setMapStatus(message); }} />
            </React.Suspense>
          </div>
          {status?.error && <p className="bg-red-950 p-2 text-sm text-red-300">{status.text}</p>}
        </div>
      </div>
    )}
  </form>;
};

export default UmiMatchSettings;
