// README 22.082 (Salem I.6, 2026-12-30): Admin Hub → Pictures + carousels → 💬 Chatrooms (user id 1 only).
// For each Sister Union page #01–#30: the chat's title (top left), an optional title per chatroom 1–7, and the background pictures:
//   1 = the messages ("Background image 1": a list; one is picked each time the chat opens, and visitors walk through them with "B")
//   2 = the header · 3 = the right panel · 4 = the footer
//   join: "Separate" · "Merge all 4 into one full background image" · "Merge only 1 and 3 into one full background image"
// The first list of every page came ONCE from that page's store pictures (the Mountain button's stores); a picture removed here stays removed.
// Saved by uhub-api server/chat-looks.ts (PUT /api/admin/chatroom-looks/:page); pictures are uploaded through safe-picture.ts.
import React, { useEffect, useMemo, useState } from 'react';
import { X, ArrowUp, ArrowDown, Trash2, Upload } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { pictureAsset } from '../../lib/picture-assets';
import { forgetChatLooks, cssUrl, type ChatLook } from '../uminion/chat-look';

type Area = 'bg2' | 'bg3' | 'bg4';
const AREAS: { key: Area; label: string }[] = [
  { key: 'bg2', label: '2 · Header' }, { key: 'bg3', label: '3 · Right panel' }, { key: 'bg4', label: '4 · Footer' },
];
const MERGES: { key: ChatLook['merge']; label: string }[] = [
  { key: 'none', label: 'Separate (each area its own picture)' },
  { key: 'all', label: 'Merge all 4 into one full background image' },
  { key: '1and3', label: 'Merge only 1 and 3 into one full background image' },
];

async function uploadPicture(file: File): Promise<string> {
  const form = new FormData();
  form.append('picture', file);
  const response = await fetch('/api/admin/chatroom-looks/picture', { method: 'POST', credentials: 'include', body: form });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.url) throw new Error(data.error || `The picture could not be saved (${response.status}).`);
  return data.url as string;
}

const ChatroomsAdminPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [looks, setLooks] = useState<ChatLook[] | null>(null);
  const [pageNames, setPageNames] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<ChatLook | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [limits, setLimits] = useState({ title: 60, backgrounds: 200, description: 300 });

  useEffect(() => {
    fetch('/api/admin/chatroom-looks', { credentials: 'include', cache: 'no-store' })
      .then(async r => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => {
        if (!ok) { setNotice(body.error || 'Could not load the chatrooms.'); setLooks([]); return; }
        setLooks(body.looks);
        setPageNames(body.pageNames || []);
        if (body.limits) setLimits(body.limits);
      })
      .catch(() => { setNotice('Could not load the chatrooms.'); setLooks([]); });
  }, []);
  useEffect(() => {
    const found = looks?.find(l => l.page === page);
    setDraft(found ? { ...JSON.parse(JSON.stringify(found)), roomDescriptions: found.roomDescriptions || {} } : null);
  }, [looks, page]);
  const saved = useMemo(() => looks?.find(l => l.page === page), [looks, page]);
  const changed = !!draft && JSON.stringify(draft) !== JSON.stringify(saved);
  const change = (patch: Partial<ChatLook>) => setDraft(current => (current ? { ...current, ...patch } : current));

  const addPictures = async (files: FileList | null, target: 'bg1' | Area) => {
    if (!files?.length || !draft) return;
    setBusy(true);
    setNotice('');
    try {
      const urls: string[] = [];
      for (const file of Array.from(files)) urls.push(await uploadPicture(file));
      if (target === 'bg1') change({ bg1: [...draft.bg1, ...urls].slice(0, limits.backgrounds) });
      else change({ [target]: urls[0] } as Partial<ChatLook>);
      setNotice(`${urls.length} picture${urls.length === 1 ? '' : 's'} added. Press Save to keep ${urls.length === 1 ? 'it' : 'them'}.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The picture could not be saved.');
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!draft) return;
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(`/api/admin/chatroom-looks/${page}`, {
        method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: draft.title, roomTitles: draft.roomTitles, roomDescriptions: draft.roomDescriptions || {}, bg1: draft.bg1, bg2: draft.bg2, bg3: draft.bg3, bg4: draft.bg4, merge: draft.merge }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setNotice(data.error || 'Not saved.'); return; }
      setLooks(current => (current || []).map(l => (l.page === page ? data.look : l)));
      forgetChatLooks();
      setNotice(`Saved #${String(page).padStart(2, '0')}. Open chats show it the next time they open.`);
    } finally {
      setBusy(false);
    }
  };
  const move = (index: number, by: -1 | 1) => {
    if (!draft) return;
    const list = [...draft.bg1];
    const target = index + by;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    change({ bg1: list });
  };
  const defaultTitle = `${pageNames[page - 1] || `Page ${page}`} Chat`;

  return <div className="fixed inset-0 z-[100300] flex items-center justify-center bg-black/75 p-2">
    <div role="dialog" aria-modal="true" aria-label="Chatrooms: titles and backgrounds" className="flex max-h-[92vh] w-[96vw] max-w-3xl flex-col rounded-md border bg-black p-3 text-white" data-chatrooms-admin>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="font-bold">💬 Chatrooms #01–#30: titles &amp; backgrounds</h3>
        <Button type="button" variant="outline" size="icon" aria-label="Close Chatrooms" onClick={onClose}><X className="h-4 w-4" /></Button>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <label className="text-xs" htmlFor="chatrooms-admin-page">Page</label>
        <select id="chatrooms-admin-page" value={page} onChange={e => { if (!changed || confirm('Leave this page without saving?')) setPage(Number(e.target.value)); }}
          className="rounded border border-gray-600 bg-gray-900 p-1 text-white" data-chatrooms-admin-page>
          {Array.from({ length: 30 }, (_, i) => i + 1).map(n => <option key={n} value={n}>#{String(n).padStart(2, '0')} {pageNames[n - 1] || ''}</option>)}
        </select>
        {changed && <span className="text-xs text-yellow-300">Not saved yet</span>}
      </div>
      {notice && <p role="status" className="mb-2 text-xs text-orange-300">{notice}</p>}
      {!looks || !draft ? <div className="uhub-skeleton h-40 w-full rounded" role="status" aria-label="Loading chatrooms" /> : <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
        <section className="space-y-2">
          <h4 className="font-semibold">Titles</h4>
          <label className="block text-xs">The chat's title (top left; blank = "{defaultTitle}")
            <input value={draft.title} maxLength={limits.title} onChange={e => change({ title: e.target.value })} placeholder={defaultTitle}
              className="mt-1 w-full rounded border border-gray-600 bg-gray-900 p-1 text-white" style={{ color: '#fff' }} data-chatrooms-admin-title /></label>
          {/* 22.083 (Salem): every room's own name and purpose (30 pages × 7 rooms = 210), e.g. "Buy, Sell, Trade" in #24 UnionMarket. */}
          <div className="text-xs" data-chatrooms-admin-rooms>
            <p className="mb-1 text-gray-300">Each chatroom's own name (top left while it is open; blank = the chat's title) and purpose (the right panel; blank = the built-in line about who may come in, which still shows under it).</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {Array.from({ length: page === 10 ? 3 : 7 }, (_, i) => i + 1).map(room => <div key={room} className="rounded border border-gray-700 p-2">
                <label className="block font-semibold">Chatroom {room} name
                  <input value={draft.roomTitles[String(room)] || ''} maxLength={limits.title} placeholder="(the chat's title)"
                    onChange={e => change({ roomTitles: { ...draft.roomTitles, [String(room)]: e.target.value } })}
                    className="mt-1 w-full rounded border border-gray-600 bg-gray-900 p-1 text-white" style={{ color: '#fff' }} data-chatrooms-admin-room-title={room} /></label>
                <label className="mt-1 block">Purpose
                  <textarea value={draft.roomDescriptions?.[String(room)] || ''} maxLength={limits.description} rows={2} placeholder='For example "Buy, Sell, Trade" or "Game Day"'
                    onChange={e => change({ roomDescriptions: { ...(draft.roomDescriptions || {}), [String(room)]: e.target.value } })}
                    className="mt-1 w-full rounded border border-gray-600 bg-gray-900 p-1 text-white" style={{ color: '#fff' }} data-chatrooms-admin-room-purpose={room} /></label>
                <span className="text-[10px] text-gray-500">{(draft.roomDescriptions?.[String(room)] || '').length}/{limits.description}</span>
              </div>)}
            </div>
          </div>
        </section>
        <section className="space-y-2">
          <h4 className="font-semibold">How the pictures join</h4>
          <div className="grid grid-cols-[1fr_auto] items-start gap-3">
            <div className="space-y-1 text-xs">{MERGES.map(m => <label key={m.key} className="flex items-center gap-2">
              <input type="radio" name="chat-merge" checked={draft.merge === m.key} onChange={() => change({ merge: m.key })} data-chatrooms-admin-merge={m.key} />{m.label}</label>)}</div>
            {/* A small drawing of the window: 2 header, 1 messages, 3 right panel, 4 footer; joined areas share one colour. */}
            <div className="grid h-24 w-28 grid-cols-[2fr_1fr] grid-rows-[1fr_3fr_1fr] gap-0.5 text-[10px] font-bold" aria-hidden>
              <div className={`col-span-2 flex items-center justify-center rounded ${draft.merge === 'all' ? 'bg-emerald-600' : 'bg-sky-700'}`}>2</div>
              <div className={`flex items-center justify-center rounded ${draft.merge === 'none' ? 'bg-purple-700' : 'bg-emerald-600'}`}>1</div>
              <div className={`flex items-center justify-center rounded ${draft.merge === 'none' ? 'bg-amber-700' : 'bg-emerald-600'}`}>3</div>
              <div className={`col-span-2 flex items-center justify-center rounded ${draft.merge === 'all' ? 'bg-emerald-600' : 'bg-rose-700'}`}>4</div>
            </div>
          </div>
        </section>
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-semibold">1 · Background image 1 ({draft.bg1.length}/{limits.backgrounds})</h4>
            <label className={`inline-flex cursor-pointer items-center gap-1 rounded border border-gray-500 px-2 py-1 text-xs ${busy ? 'opacity-50' : 'hover:bg-white/10'}`}>
              <Upload className="h-3 w-3" />Add pictures
              <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple className="hidden" disabled={busy}
                onChange={e => { const files = e.target.files; e.target.value = ''; void addPictures(files, 'bg1'); }} data-chatrooms-admin-add />
            </label>
          </div>
          <p className="text-xs text-gray-400">The chat picks one of these at random each time it opens; the B button walks through them. Remove any that should not be there, then Save.</p>
          {!draft.bg1.length ? <p className="text-xs text-gray-300">No pictures: the chat shows its colour.</p>
            : <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-chatrooms-admin-bg1>{draft.bg1.map((url, i) => <li key={url} className="rounded border border-gray-700 p-1 text-[10px]">
              <div className="h-20 w-full rounded bg-cover bg-center" style={{ backgroundImage: cssUrl(pictureAsset(url) || url) }} title={url} />
              <div className="mt-1 flex items-center justify-between gap-1">
                <span>#{i + 1}</span>
                <span className="flex gap-1">
                  <button type="button" className="rounded border border-gray-600 bg-transparent p-0.5 text-white disabled:opacity-30" disabled={i === 0} aria-label={`Move picture ${i + 1} up`} onClick={() => move(i, -1)}><ArrowUp className="h-3 w-3" /></button>
                  <button type="button" className="rounded border border-gray-600 bg-transparent p-0.5 text-white disabled:opacity-30" disabled={i === draft.bg1.length - 1} aria-label={`Move picture ${i + 1} down`} onClick={() => move(i, 1)}><ArrowDown className="h-3 w-3" /></button>
                  <button type="button" className="rounded border border-red-700 bg-transparent p-0.5 text-red-300" aria-label={`Remove picture ${i + 1}`} onClick={() => change({ bg1: draft.bg1.filter((_, j) => j !== i) })} data-chatrooms-admin-remove><Trash2 className="h-3 w-3" /></button>
                </span>
              </div>
            </li>)}</ul>}
        </section>
        <section className="space-y-2">
          <h4 className="font-semibold">2 · 3 · 4 (one picture each)</h4>
          {draft.merge === 'all' && <p className="text-xs text-yellow-300">"Merge all 4" is on: picture 1 covers the whole window, so these are not shown.</p>}
          <div className="grid gap-2 sm:grid-cols-3">{AREAS.map(area => <div key={area.key} className="rounded border border-gray-700 p-2 text-xs">
            <b>{area.label}</b>
            {draft[area.key] ? <div className="mt-1 h-16 w-full rounded bg-cover bg-center" style={{ backgroundImage: cssUrl(pictureAsset(draft[area.key]) || draft[area.key]) }} /> : <p className="mt-1 text-gray-400">No picture</p>}
            <div className="mt-1 flex gap-1">
              <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-gray-500 px-2 py-0.5 hover:bg-white/10">{draft[area.key] ? 'Change' : 'Add'}
                <input type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" className="hidden" disabled={busy}
                  onChange={e => { const files = e.target.files; e.target.value = ''; void addPictures(files, area.key); }} /></label>
              {draft[area.key] && <button type="button" className="rounded border border-red-700 bg-transparent px-2 py-0.5 text-red-300" onClick={() => change({ [area.key]: '' } as Partial<ChatLook>)}>Remove</button>}
            </div>
          </div>)}</div>
        </section>
      </div>}
      <div className="mt-2 flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={!changed || busy} onClick={() => setDraft(saved ? JSON.parse(JSON.stringify(saved)) : null)}>Undo changes</Button>
        <Button type="button" className="bg-emerald-600 text-white hover:bg-emerald-500" disabled={!changed || busy} onClick={() => void save()} data-chatrooms-admin-save>{busy ? 'Working…' : 'Save'}</Button>
      </div>
    </div>
  </div>;
};

export default ChatroomsAdminPanel;
