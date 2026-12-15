// README 13.058 (Salem N): "Edit Br. & Ep. Imagery" (My Broadcasts → a broadcast). One window for:
//  - the broadcast: profile picture (its cover), cover banner, cover logo, title (3 changes in the broadcast's lifetime; followers
//    get an umiMail), description, and Delete (frees one of your 7; kept in DeletedContent so an admin can bring it back);
//  - one of its episodes (dropdown, aired or not): before it airs = title, description, picture; after it aired = description
//    (shows "Description Edited") and picture; while it is live = nothing.
// Pictures: JPG / PNG / GIF / WebP up to 15 MB, stored as WebP up to 1600 px (/api/unionradio/cover). The server checks every rule.
import React, { useEffect, useMemo, useState } from 'react';
import { Button } from '../../components/ui/button';
import type { RadioEpisode } from '../../lib/radio-engine';
import { RadioIcon, radioApi } from './radio-ui';

export const PICTURE_MAX_MB = 15;
type Details = { id: number; name: string; description: string | null; cover_image_url: string | null; banner_url: string | null; logo_url: string | null; titleEditsLeft: number };
const field = 'w-full rounded border border-gray-700 bg-black px-2 py-1 text-sm text-white disabled:opacity-50';
const labelStyle: React.CSSProperties = { opacity: 1, width: 'auto', fontSize: '0.8rem', fontWeight: 400 };

async function uploadPicture(file: File) {
  if (file.size > PICTURE_MAX_MB * 1024 * 1024) throw new Error(`Pictures can be up to ${PICTURE_MAX_MB} MB.`);
  const form = new FormData();
  form.append('file', file);
  const { url } = await radioApi<{ url: string }>('/api/unionradio/cover', { method: 'POST', body: form });
  return url;
}

function PicturePicker({ label, url, disabled, onChange, wide = false }: { label: string; url: string | null; disabled?: boolean; onChange: (url: string | null) => void; wide?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="grid gap-1 text-xs" data-picture-picker={label}>
      <span className="font-semibold text-gray-200">{label}</span>
      <div className={`overflow-hidden rounded border border-gray-700 bg-gray-900 ${wide ? 'h-16 w-full' : 'h-16 w-16'}`}>
        {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : <span className="flex h-full items-center justify-center text-[10px] text-gray-500">none</span>}
      </div>
      <div className="flex flex-wrap gap-1">
        <label className={`inline-flex cursor-pointer items-center rounded border border-gray-600 px-2 py-0.5 ${disabled || busy ? 'pointer-events-none opacity-50' : ''}`} style={labelStyle}>
          {busy ? 'Uploading…' : 'Upload'}
          <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden" disabled={disabled || busy}
            onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy(true); setError(''); try { onChange(await uploadPicture(f)); } catch (err) { setError(err instanceof Error ? err.message : 'Upload failed'); } finally { setBusy(false); } }} />
        </label>
        {url && <button type="button" className="rounded border border-gray-700 bg-transparent px-2 py-0.5 text-gray-300" disabled={disabled} onClick={() => onChange(null)}>Remove</button>}
      </div>
      {error && <span className="text-red-300" role="alert">{error}</span>}
    </div>
  );
}

const statusOf = (e: RadioEpisode, now = Date.now()) => {
  const start = Date.parse(e.scheduled_at || '');
  const end = Date.parse(e.ends_at || '') || (start + (e.duration_seconds || 0) * 1000);
  if (!Number.isFinite(start) || start > now) return 'coming' as const;
  return end > now ? 'live' as const : 'aired' as const;
};

export default function BroadcastEditor({ broadcastId, episodes, onClose, onSaved }: { broadcastId: number; episodes: RadioEpisode[]; onClose: () => void; onSaved: () => void }) {
  const [details, setDetails] = useState<Details | null>(null);
  const [draft, setDraft] = useState<Details | null>(null);
  const [live, setLive] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const mine = useMemo(() => episodes.filter(e => e.broadcast_id === broadcastId && e.kind !== 'talk'), [episodes, broadcastId]);
  const [episodeId, setEpisodeId] = useState<number | null>(mine[0]?.id ?? null);
  const episode = mine.find(e => e.id === episodeId) || null;
  const [ep, setEp] = useState({ name: '', description: '', cover_image_url: null as string | null });
  useEffect(() => {
    radioApi<{ broadcast: Details; live: boolean }>(`/api/unionradio/broadcasts/${broadcastId}/details`)
      .then(d => { setDetails(d.broadcast); setDraft(d.broadcast); setLive(d.live); }).catch(e => setError(e.message));
  }, [broadcastId]);
  useEffect(() => { if (episode) setEp({ name: episode.name, description: episode.description || '', cover_image_url: episode.cover_image_url }); }, [episode]);
  const epStatus = episode ? statusOf(episode) : 'coming';
  const run = async (what: () => Promise<string>) => {
    setSaving(true); setError(''); setNote('');
    try { setNote(await what()); onSaved(); } catch (e) { setError(e instanceof Error ? e.message : 'Could not save.'); } finally { setSaving(false); }
  };
  const saveBroadcast = () => run(async () => {
    if (!draft || !details) return '';
    const body: Record<string, unknown> = {};
    for (const key of ['name', 'description', 'cover_image_url', 'banner_url', 'logo_url'] as const) if ((draft[key] || null) !== (details[key] || null)) body[key] = draft[key] ?? null;
    if (body.name !== undefined && !window.confirm(`Change the title to "${draft.name}"? A broadcast's title can change ${details.titleEditsLeft} more time${details.titleEditsLeft === 1 ? '' : 's'} (3 in its lifetime), and its followers get an umiMail.`)) return '';
    const d = await radioApi<{ broadcast?: Details }>(`/api/unionradio/broadcasts/${broadcastId}/details`, { method: 'PUT', json: body });
    if (d.broadcast) { setDetails(d.broadcast); setDraft(d.broadcast); }
    return 'Broadcast saved.';
  });
  const deleteBroadcast = () => run(async () => {
    if (!details || !window.confirm(`Delete "${details.name}" and all ${mine.length} of its episodes? This frees one of your 7 broadcasts.`)) return '';
    await radioApi(`/api/unionradio/broadcasts/${broadcastId}`, { method: 'DELETE' });
    onClose();
    return 'Deleted.';
  });
  const saveEpisode = () => run(async () => {
    if (!episode) return '';
    const body: Record<string, unknown> = { description: ep.description, cover_image_url: ep.cover_image_url };
    if (epStatus === 'coming') body.name = ep.name;
    await radioApi(`/api/unionradio/episodes/${episode.id}/details`, { method: 'PUT', json: body });
    return 'Episode saved.';
  });
  return (
    <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/75 p-3" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Edit broadcast and episode imagery" onClick={e => e.stopPropagation()}
        className="max-h-[90vh] w-[94vw] max-w-2xl overflow-y-auto rounded-md border border-gray-700 bg-black p-3 text-white" data-broadcast-editor>
        <div className="mb-2 flex items-center gap-2">
          <RadioIcon name="easel" size={24} />
          <h3 className="flex-1 font-bold">Edit Br. &amp; Ep. Imagery</h3>
          <Button type="button" size="sm" variant="outline" onClick={onClose}>Close</Button>
        </div>
        {error && <p className="mb-2 rounded bg-red-950 p-2 text-sm text-red-200" role="alert">{error}</p>}
        {note && <p className="mb-2 rounded bg-green-950 p-2 text-sm text-green-200" role="status">{note}</p>}
        {live && <p className="mb-2 rounded border border-red-700 bg-red-950/60 p-2 text-xs text-red-100" data-editor-live>One of its episodes is live right now: nothing can change until it ends.</p>}
        {!draft ? <div className="uhub-skeleton h-40 w-full rounded" role="status" aria-label="Loading" /> : <>
          <section className="grid gap-2 rounded border border-gray-800 p-2" data-editor-broadcast>
            <h4 className="text-sm font-bold text-orange-200">The broadcast</h4>
            <label className="grid gap-0.5" style={labelStyle}>
              <span>Title <span className="text-gray-400">({details?.titleEditsLeft ?? 0} of 3 title changes left)</span></span>
              <input className={field} value={draft.name} maxLength={80} disabled={live || saving || (details?.titleEditsLeft ?? 0) <= 0} onChange={e => setDraft({ ...draft, name: e.target.value })} data-editor-title />
            </label>
            <label className="grid gap-0.5" style={labelStyle}>
              <span>Description</span>
              <textarea className={field} rows={3} maxLength={2000} value={draft.description || ''} disabled={live || saving} onChange={e => setDraft({ ...draft, description: e.target.value })} data-editor-description />
            </label>
            <div className="grid grid-cols-[auto_auto_1fr] gap-3">
              <PicturePicker label="Profile picture" url={draft.cover_image_url} disabled={live || saving} onChange={url => setDraft({ ...draft, cover_image_url: url })} />
              <PicturePicker label="Cover logo" url={draft.logo_url} disabled={live || saving} onChange={url => setDraft({ ...draft, logo_url: url })} />
              <PicturePicker label="Cover banner" url={draft.banner_url} disabled={live || saving} onChange={url => setDraft({ ...draft, banner_url: url })} wide />
            </div>
            <p className="text-[11px] text-gray-500">Pictures: JPG, PNG, GIF or WebP, up to {PICTURE_MAX_MB} MB each (shown as WebP, up to 1600 px).</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" className="uhub-orange-gradient font-bold text-black" disabled={live || saving} onClick={() => void saveBroadcast()} data-editor-save-broadcast>Save the broadcast</Button>
              <Button type="button" size="sm" variant="outline" className="ml-auto border-red-700 bg-transparent text-red-300" disabled={live || saving} onClick={() => void deleteBroadcast()} data-editor-delete>Delete this broadcast</Button>
            </div>
          </section>
          <section className="relative mt-3 grid gap-2 rounded border border-gray-800 p-2 pb-6" data-editor-episode>
            <h4 className="text-sm font-bold text-orange-200">An episode</h4>
            {!mine.length ? <p className="text-xs text-gray-400">No episodes yet.</p> : <>
              <select className={field} value={episodeId ?? ''} onChange={e => setEpisodeId(Number(e.target.value))} aria-label="Pick an episode" style={{ color: '#ffffff' }} data-editor-episode-pick>
                {mine.map(e => <option key={e.id} value={e.id}>{e.name} · {statusOf(e) === 'live' ? 'LIVE now' : statusOf(e) === 'aired' ? 'aired' : 'coming up'}</option>)}
              </select>
              <p className="text-[11px] text-gray-400">{epStatus === 'live' ? 'Live now: nothing can change until it ends.' : epStatus === 'aired' ? 'It aired: only the description and the picture can change.' : 'Not aired yet: title, description and picture can change.'}</p>
              <label className="grid gap-0.5" style={labelStyle}><span>Title</span>
                <input className={field} value={ep.name} maxLength={120} disabled={epStatus !== 'coming' || saving} onChange={e => setEp({ ...ep, name: e.target.value })} data-editor-episode-title /></label>
              <label className="grid gap-0.5" style={labelStyle}><span>Description</span>
                <textarea className={field} rows={3} maxLength={2000} value={ep.description} disabled={epStatus === 'live' || saving} onChange={e => setEp({ ...ep, description: e.target.value })} data-editor-episode-description /></label>
              <PicturePicker label="Episode picture" url={ep.cover_image_url} disabled={epStatus === 'live' || saving} onChange={url => setEp({ ...ep, cover_image_url: url })} />
              <div><Button type="button" size="sm" className="uhub-orange-gradient font-bold text-black" disabled={epStatus === 'live' || saving} onClick={() => void saveEpisode()} data-editor-save-episode>Save the episode</Button></div>
              {(episode as (RadioEpisode & { description_edited_at?: string | null }) | null)?.description_edited_at && <span className="absolute bottom-1 right-2 text-[11px] italic text-gray-500" data-description-edited>Description Edited</span>}
            </>}
          </section>
        </>}
      </div>
    </div>
  );
}
