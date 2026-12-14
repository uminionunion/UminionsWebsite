// README 13.043 / 13.044: the reactionEmojisButton window (user id 1, the UmiMatch admin). 13.044 (Salem): its button moved from
// UmiMatch → Reports to the Admin Hub (AdminHub.tsx). Upload a picture → everyone can react with it in UmiMatch chats.
import React, { useState } from 'react';
import { X, ImagePlus } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { umiApi } from './umimatch-shared';
import { type Reaction, setUploadedReactions, useReactions } from './umimatch-reactions';

const ReactionEmojisPanel = ({ onClose }: { onClose: () => void }) => {
  const all = useReactions();
  const uploaded = all.filter(r => r.id);
  const [label, setLabel] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file || !label.trim()) return;
    setBusy(true);
    setError('');
    try {
      const data = new FormData();
      data.append('label', label.trim());
      data.append('image', file);
      setUploadedReactions((await umiApi<{ emojis: Reaction[] }>('reaction-emojis', { method: 'POST', body: data })).emojis);
      setLabel('');
      setFile(null);
      (event.target as HTMLFormElement).reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Adding failed.');
    } finally {
      setBusy(false);
    }
  };
  const toggle = async (r: Reaction) => {
    try { setUploadedReactions((await umiApi<{ emojis: Reaction[] }>(`reaction-emojis/${r.id}`, { json: { hidden: !r.hidden } })).emojis); }
    catch (e) { setError(e instanceof Error ? e.message : 'That failed.'); }
  };
  return <div className="fixed inset-0 z-[100001] flex justify-center overflow-y-auto bg-black/90 p-4">
    <div className="h-fit w-full max-w-2xl space-y-4 rounded-xl border border-green-600 bg-gray-950 p-4 text-white">
      <div className="flex items-center justify-between"><h3 className="text-lg font-bold">reactionEmojisButton</h3><Button size="sm" variant="outline" onClick={onClose}><X className="h-4 w-4" />Close</Button></div>
      <p className="text-xs text-gray-400">Add a picture (PNG, JPG, WebP or GIF, up to 5 MB; animated GIFs stay animated). It is made 96 x 96 and everyone can react with it straight away. Emojis are never deleted (old reactions use them); "Stop offering" takes one out of the picker.</p>
      <form onSubmit={add} className="flex flex-wrap items-center gap-2">
        <input value={label} onChange={e => setLabel(e.target.value)} maxLength={40} placeholder="Name, e.g. Dancing lion" className="min-w-40 flex-1 rounded border bg-gray-900 p-2 text-sm" />
        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={e => setFile(e.target.files?.[0] || null)} className="text-sm" aria-label="Emoji picture" />
        <Button type="submit" disabled={busy || !file || !label.trim()}><ImagePlus className="mr-1 h-4 w-4" />{busy ? 'Adding…' : 'Add'}</Button>
      </form>
      {error && <p className="text-sm text-red-300">{error}</p>}
      <div className="flex flex-wrap gap-2">
        {all.filter(r => !r.id).map(r => <span key={r.key} title={`${r.label} (built in)`} className="flex h-10 w-10 items-center justify-center rounded border border-gray-800 text-lg">{r.image ? <img src={r.image} alt={r.label} className="h-7 w-7" /> : r.text}</span>)}
      </div>
      <div className="space-y-1">
        <h4 className="font-bold">Your uploads</h4>
        {!uploaded.length ? <p className="text-sm text-gray-500">None yet.</p> : uploaded.map(r => <div key={r.key} className={`flex items-center gap-2 rounded border border-gray-800 p-1 ${r.hidden ? 'opacity-50' : ''}`}>
          <img src={r.image} alt="" className="h-8 w-8" /><span className="flex-1 text-sm">{r.label}{r.hidden ? ' (not offered)' : ''}</span>
          <Button size="sm" variant="outline" onClick={() => void toggle(r)}>{r.hidden ? 'Offer again' : 'Stop offering'}</Button>
        </div>)}
      </div>
    </div>
  </div>;
};

export default ReactionEmojisPanel;
