// README 13.058 (Salem N): umiMail, the top half of Settings (the old settings are below it). Black / light grey with faint orange
// gradients (an Outlook + Apple Mail mix); new (unread) items in hard orange. Your address (username@umiMail.com) is top right.
// Inbox · Saved · Sent, a reading pane, New umiMail (to another @umiMail.com address), Save (kept 3 years; unsaved = 3 days),
// Reply, Delete, Block (the same block as Friends → Block). Server: uhub-api/server/umimail.ts.
import React, { useCallback, useEffect, useState } from 'react';
import { Mail, Star, Send, Trash2, Ban, Reply, PenSquare, Inbox } from 'lucide-react';
import { setUmiMailUnread } from '../../lib/umimail';
import { MILLION_PIXEL_LINK, requestOpenPlace } from '../../lib/product-share'; // 22.050 (Salem): the welcome umiMail's button

// README-UnionWaterfall11.md (V5.01.01): the Contest button of a rejected UnionWaterfall#11 posting (uhub-api/server/waterfall.ts CONTEST_LINK_PREFIX).
const WATERFALL_CONTEST_PREFIX = 'waterfall-contest:';
function WaterfallContestButton({ postId }: { postId: number }) {
  const [state, setState] = React.useState<'ready' | 'busy' | 'done' | string>('ready');
  if (!Number.isInteger(postId) || postId <= 0) return null;
  const contest = async () => {
    setState('busy');
    try {
      const response = await fetch(`/api/waterfall/posts/${postId}/contest`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const body = await response.json().catch(() => ({}));
      setState(response.ok ? 'done' : (body.error || 'Could not contest it just now.'));
    } catch { setState('Could not contest it just now.'); }
  };
  if (state === 'done') return <p className="mt-2 text-sm text-green-300" data-umimail-contested>Contested: your posting is back up while an admin checks it.</p>;
  return <div className="mt-2">
    <button type="button" disabled={state === 'busy'} onClick={() => void contest()} className="rounded bg-amber-500 px-3 py-1 text-sm font-bold text-black disabled:opacity-50" data-umimail-contest>Contest</button>
    {state !== 'ready' && state !== 'busy' && <p className="mt-1 text-xs text-red-300">{state}</p>}
  </div>;
}


type Folder = 'inbox' | 'saved' | 'sent';
interface UmiMail {
  id: number; folder: string; kind: 'mail' | 'notice'; subject: string; body: string; link: string | null; created_at: string;
  read_at: string | null; saved_at: string | null; expires_at: string; from_address: string | null; to_address: string | null;
}
async function api<T>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const response = await fetch(url, { credentials: 'include', cache: 'no-store', ...rest, headers: json ? { 'Content-Type': 'application/json' } : rest.headers, body: json ? JSON.stringify(json) : rest.body });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status})`);
  return data as T;
}
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const keptUntil = (m: UmiMail) => `${m.saved_at ? 'Saved · kept until' : 'Kept until'} ${new Date(m.expires_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;

export default function UmiMailPanel() {
  const [folder, setFolder] = useState<Folder>('inbox');
  const [mails, setMails] = useState<UmiMail[] | null>(null);
  const [address, setAddress] = useState('');
  const [unread, setUnread] = useState(0);
  const [openId, setOpenId] = useState<number | null>(null);
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState({ to: '', subject: '', body: '' });
  const [note, setNote] = useState('');
  // 21.006 (Salem T): Immediate puts the mail at the top of the queue. A few a week; the switch turns off when none is left.
  const [immediate, setImmediate] = useState(false);
  const [immediateAvailable, setImmediateAvailable] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async (which: Folder = folder) => {
    try {
      const d = await api<{ mails: UmiMail[]; address: string; unread: number; immediate_available?: boolean }>(`/api/umimail?folder=${which}`);
      setMails(d.mails); setAddress(d.address || ''); setUnread(d.unread); setUmiMailUnread(d.unread);
      setImmediateAvailable(!!d.immediate_available); if (!d.immediate_available) setImmediate(false);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not open umiMail'); }
  }, [folder]);
  useEffect(() => { setMails(null); setOpenId(null); void load(folder); }, [folder, load]);
  const open = mails?.find(m => m.id === openId) || null;
  const pick = async (m: UmiMail) => {
    setOpenId(m.id); setComposing(false);
    if (!m.read_at && m.folder === 'inbox') {
      await api(`/api/umimail/${m.id}/read`, { method: 'POST' }).catch(() => undefined);
      setMails(list => list?.map(x => (x.id === m.id ? { ...x, read_at: new Date().toISOString() } : x)) || null);
      setUnread(n => { const next = Math.max(0, n - 1); setUmiMailUnread(next); return next; });
    }
  };
  const act = async (fn: () => Promise<string>) => { setError(''); setNote(''); try { setNote(await fn()); } catch (e) { setError(e instanceof Error ? e.message : 'That did not work.'); } };
  const toggleSave = (m: UmiMail) => act(async () => {
    const d = await api<{ saved: boolean; expires_at: string }>(`/api/umimail/${m.id}/save`, { method: 'POST', json: { saved: !m.saved_at } });
    setMails(list => list?.map(x => (x.id === m.id ? { ...x, saved_at: d.saved ? new Date().toISOString() : null, expires_at: d.expires_at } : x)) || null);
    return d.saved ? 'Saved: kept for 3 years.' : 'Unsaved: kept 3 more days.';
  });
  const remove = (m: UmiMail) => act(async () => { await api(`/api/umimail/${m.id}`, { method: 'DELETE' }); setOpenId(null); await load(); return 'Deleted.'; });
  const block = (addr: string) => act(async () => {
    if (!window.confirm(`Block ${addr}? No umiMail or messages either way (same as Friends → Block).`)) return '';
    await api('/api/umimail/block', { method: 'POST', json: { address: addr } }); setOpenId(null); await load(); return `${addr} is blocked.`;
  });
  const send = (e: React.FormEvent) => { e.preventDefault(); void act(async () => {
    const d = await api<{ to: string; immediate?: boolean; immediate_available?: boolean }>('/api/umimail', { method: 'POST', json: { ...draft, immediate: immediate && immediateAvailable } });
    setDraft({ to: '', subject: '', body: '' }); setComposing(false); if (folder === 'sent') await load('sent');
    setImmediateAvailable(!!d.immediate_available); setImmediate(false);
    return d.immediate ? `Sent to ${d.to} right away.` : `Sent to ${d.to}. It arrives within a few minutes.`;
  }); };
  const reply = (m: UmiMail) => { setDraft({ to: m.from_address || '', subject: m.subject.startsWith('Re: ') ? m.subject : `Re: ${m.subject}`, body: '' }); setComposing(true); setOpenId(null); };
  const folderButton = (key: Folder, label: string, icon: React.ReactNode) => (
    <button type="button" onClick={() => setFolder(key)} aria-pressed={folder === key} data-umimail-folder={key}
      className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-sm ${folder === key ? 'bg-gradient-to-r from-orange-900/60 to-transparent text-white' : 'bg-transparent text-gray-300 hover:bg-gray-900'}`}>
      {icon}<span className="flex-1">{label}</span>{key === 'inbox' && unread > 0 && <span className="rounded-full bg-orange-500 px-1.5 text-[10px] font-bold text-black">{unread}</span>}
    </button>
  );
  const input = 'w-full rounded border border-gray-700 bg-black px-2 py-1 text-sm text-white';
  return (
    <section className="uhub-umimail rounded-md border border-gray-700 bg-gradient-to-br from-black via-gray-950 to-orange-950/20 text-gray-100" aria-label="umiMail" data-umimail>
      <header className="flex flex-wrap items-center gap-2 border-b border-gray-800 bg-gradient-to-r from-gray-900 to-black px-3 py-2">
        <Mail className="h-5 w-5 text-orange-400" />
        <h4 className="text-lg font-bold">umiMail</h4>
        <span className="ml-auto truncate rounded border border-gray-700 bg-black px-2 py-0.5 text-xs text-gray-200" title="Your umiMail address" data-umimail-address>{address || '…'}</span>
      </header>
      <div className="grid min-h-[18rem] md:grid-cols-[9.5rem_minmax(0,15rem)_1fr]">
        <nav className="flex flex-row flex-wrap gap-1 border-b border-gray-800 p-2 md:flex-col md:border-b-0 md:border-r" aria-label="umiMail folders">
          <button type="button" onClick={() => { setComposing(true); setOpenId(null); }} data-umimail-new
            className="uhub-orange-gradient mb-1 flex items-center justify-center gap-1 rounded px-2 py-1 text-sm font-bold text-black"><PenSquare className="h-4 w-4" /> New umiMail</button>
          {folderButton('inbox', 'Inbox', <Inbox className="h-4 w-4" />)}
          {folderButton('saved', 'Saved', <Star className="h-4 w-4" />)}
          {folderButton('sent', 'Sent', <Send className="h-4 w-4" />)}
          <p className="mt-2 hidden text-[10px] leading-snug text-gray-500 md:block">Kept 3 days. Saved: 3 years (save again to restart).</p>
        </nav>
        <ul className="m-0 max-h-[22rem] list-none overflow-y-auto border-b border-gray-800 p-0 md:border-b-0 md:border-r" style={{ listStyle: 'none' }} aria-label={`${folder} list`}>
          {!mails ? <li className="p-2"><div className="uhub-skeleton h-16 w-full rounded" role="status" aria-label="Loading umiMail" /></li>
            : !mails.length ? <li className="p-3 text-xs text-gray-500">{folder === 'inbox' ? 'No umiMail yet. Notices arrive when someone you follow shares something new.' : folder === 'saved' ? 'Nothing saved.' : 'Nothing sent yet.'}</li>
              : mails.map(m => {
                const fresh = !m.read_at && m.folder === 'inbox';
                return <li key={m.id}>
                  <button type="button" onClick={() => void pick(m)} data-umimail-item={m.id} data-unread={fresh ? 'true' : undefined}
                    className={`block w-full border-l-4 px-2 py-1.5 text-left ${fresh ? 'border-orange-500 bg-orange-950/30' : 'border-transparent bg-transparent'} ${openId === m.id ? 'bg-gray-800' : 'hover:bg-gray-900'}`}>
                    <span className={`block truncate text-xs ${fresh ? 'font-bold text-orange-300' : 'text-gray-400'}`}>{m.folder === 'sent' ? `To ${m.to_address}` : m.kind === 'notice' ? 'Uminion notice' : m.from_address}</span>
                    <span className={`block truncate text-sm ${fresh ? 'font-bold text-white' : 'text-gray-200'}`}>{m.subject}</span>
                    <span className="block text-[10px] text-gray-500">{when(m.created_at)}{m.saved_at ? ' · ★ saved' : ''}</span>
                  </button>
                </li>;
              })}
        </ul>
        <div className="min-w-0 p-3">
          {error && <p className="mb-2 rounded bg-red-950 p-2 text-xs text-red-200" role="alert">{error}</p>}
          {note && <p className="mb-2 rounded bg-green-950 p-2 text-xs text-green-200" role="status">{note}</p>}
          {composing ? (
            <form className="grid gap-2" onSubmit={send} data-umimail-compose>
              <input className={input} placeholder="To: uName@umiMail.com" value={draft.to} onChange={e => setDraft({ ...draft, to: e.target.value })} aria-label="To" required maxLength={60} />
              <input className={input} placeholder="Subject" value={draft.subject} onChange={e => setDraft({ ...draft, subject: e.target.value })} aria-label="Subject" required maxLength={150} />
              <textarea className={input} rows={6} placeholder="Write your umiMail…" value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} aria-label="Message" required maxLength={5000} />
              <label className={`flex items-center gap-2 text-xs ${immediateAvailable ? 'text-gray-200' : 'text-gray-500'}`} data-umimail-immediate>
                <input type="checkbox" checked={immediate && immediateAvailable} disabled={!immediateAvailable} onChange={e => setImmediate(e.target.checked)} />
                Immediate {immediateAvailable ? '(delivered right away)' : '(not available until next week)'}
              </label>
              <div className="flex gap-2">
                <button type="submit" className="uhub-orange-gradient inline-flex items-center gap-1 rounded px-3 py-1 text-sm font-bold text-black" data-umimail-send><Send className="h-4 w-4" /> Send</button>
                <button type="button" className="rounded border border-gray-700 bg-transparent px-3 py-1 text-sm text-gray-200" onClick={() => setComposing(false)}>Cancel</button>
              </div>
            </form>
          ) : open ? (
            <article data-umimail-open={open.id}>
              <h5 className="text-base font-bold text-white">{open.subject}</h5>
              <p className="text-xs text-gray-400">{open.kind === 'notice' ? 'From Uminion (a notice)' : `From ${open.from_address}`} · to {open.to_address} · {when(open.created_at)}</p>
              <p className="mb-2 text-[10px] text-gray-500">{keptUntil(open)}</p>
              <div className="whitespace-pre-wrap break-words rounded border border-gray-800 bg-black/60 p-2 text-sm text-gray-100">{open.body || '(no words)'}</div>
              {/* 22.050 (Salem): "after the last sentence, there should be a button that when clicked, clicks the millionpixelButton" */}
              {/* README-UnionWaterfall11.md (V5.01.01, Salem): a rejected UnionWaterfall#11 posting's umiMail ends with a Contest button. Pressing it puts the
                  posting back up and tells user id 1 (Admin Hub → UnionWaterfall#11). The link is never opened as an address. */}
              {open.link && open.link.startsWith(WATERFALL_CONTEST_PREFIX)
                ? <WaterfallContestButton postId={Number(open.link.slice(WATERFALL_CONTEST_PREFIX.length))} />
                : open.link === MILLION_PIXEL_LINK
                ? <button type="button" onClick={() => requestOpenPlace('millionpixel')} className="uhub-millionpixel-button mt-2 inline-block rounded px-3 py-1 text-sm font-bold text-black" data-umimail-millionpixel>Go to the MillionPixelBoard</button>
                : open.link && <a href={open.link} className="mt-2 inline-block text-sm text-orange-300 underline" data-umimail-link>Open it</a>}
              <div className="mt-3 flex flex-wrap gap-1">
                <button type="button" className="inline-flex items-center gap-1 rounded border border-gray-700 bg-transparent px-2 py-1 text-xs text-gray-100" onClick={() => void toggleSave(open)} data-umimail-save>
                  <Star className="h-3.5 w-3.5" fill={open.saved_at ? 'currentColor' : 'none'} /> {open.saved_at ? 'Unsave' : 'Save (3 years)'}
                </button>
                {open.kind === 'mail' && open.folder === 'inbox' && <button type="button" className="inline-flex items-center gap-1 rounded border border-gray-700 bg-transparent px-2 py-1 text-xs text-gray-100" onClick={() => reply(open)} data-umimail-reply><Reply className="h-3.5 w-3.5" /> Reply</button>}
                <button type="button" className="inline-flex items-center gap-1 rounded border border-gray-700 bg-transparent px-2 py-1 text-xs text-gray-100" onClick={() => void remove(open)} data-umimail-delete><Trash2 className="h-3.5 w-3.5" /> Delete</button>
                {open.kind === 'mail' && open.folder === 'inbox' && open.from_address && <button type="button" className="inline-flex items-center gap-1 rounded border border-red-800 bg-transparent px-2 py-1 text-xs text-red-300" onClick={() => void block(open.from_address!)} data-umimail-block><Ban className="h-3.5 w-3.5" /> Block</button>}
              </div>
            </article>
          ) : <p className="text-sm text-gray-500">Pick an umiMail, or write a new one.</p>}
        </div>
      </div>
    </section>
  );
}
