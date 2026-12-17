// README 22.034 (v3.6.6, 2026-12-17, Salem C): Admin Hub → "UnionRadio#15 moderation".
// For UnionRadio moderators (user id 10 "uA") and the top admins. The server checks every list and every button
// (uhub-api/server/radio-moderation.ts); hiding a button here is only for looks.
//   Flagged   = entries members voted down: 👎 − 👍 = 5 or more (the site's "hidden" line). 10 = automatic report, 30 = deleted by listeners.
//   Reported  = entries with an open report (who reported is never shown here).
//   Removed   = entries already taken off the site (by anyone).
//   Look up   = any entry by its ID number (Traffic → UnionRadio shows the ID numbers).
//   Bans      = members with the UnionRadio ban (Lift ban). Log = every delete / ban / lifted ban.
// ~~Anonymous entries … can be deleted, never banned~~ (out of date, 22.036, Salem answer 1): an anonymous entry made by a LOGGED-IN member
// can lead to a ban too, and still never shows who it was ("a member who posted anonymously"). Logged-out visitors are never banned here.
import React, { useCallback, useEffect, useState } from 'react';
import { X, RefreshCw } from 'lucide-react';
import { Button } from '../../components/ui/button';

type Entry = {
  id: number; kind: string; kindName: string; name: string; description: string; mediaUrl: string | null; seconds: number;
  createdAt: string | null; upvotes: number; downvotes: number; score: number; level: string;
  anonymous: boolean; loggedOutVisitor: boolean; hiddenMember?: boolean; frontPage: boolean; recorder: { id: number; username: string } | null;
  radioBanned: boolean | null; canBan: boolean; cannotBanWhy: string | null;
  removed: boolean; removedReason: string | null; removedAt: string | null; openReports: number;
};
type Ban = { id: number | null; username: string | null; hidden?: boolean; logId?: number | null; at: string | null; episodeId: number | null; reason: string | null };
type LogRow = { id: number; at: string; action: string; episode_id: number | null; anonymous: boolean; title: string | null; score: number | null; reason: string | null; moderator: string | null; target: string | null };
type Tab = 'flagged' | 'reported' | 'removed' | 'lookup' | 'bans' | 'log';

const TABS: [Tab, string][] = [['flagged', 'Flagged (−5 and lower)'], ['reported', 'Reported'], ['removed', 'Removed'], ['lookup', 'Look up by ID'], ['bans', 'Bans'], ['log', 'Log']];

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    credentials: 'include', cache: 'no-store', ...init,
    headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status})`);
  return data as T;
}

const when = (value: string | null) => (value ? new Date(value.includes('T') || value.endsWith('Z') ? value : `${value.replace(' ', 'T')}Z`)
  .toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '–');
const length = (s: number) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');
const isVideo = (e: Entry) => /\.(mp4|webm|mov)(\?|$)/i.test(e.mediaUrl || '') || e.kind === 'tv' || e.kind === 'golive';

function scoreBadge(score: number) {
  const tone = score <= -30 ? 'bg-red-800 text-white' : score <= -10 ? 'bg-red-600 text-white' : score <= -5 ? 'bg-orange-500 text-black' : 'bg-gray-700 text-white';
  const mark = score <= -30 ? ' · deleted by listeners line' : score <= -10 ? ' · auto-reported' : score <= -5 ? ' · hidden' : '';
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${tone}`} title="👍 minus 👎">{score > 0 ? `+${score}` : score}{mark}</span>;
}

function EntryCard({ entry, busy, onDelete, onBan }: { entry: Entry; busy: boolean; onDelete: (e: Entry) => void; onBan: (e: Entry, alsoDelete: boolean) => void }) {
  const who = entry.anonymous
    ? <span className="text-gray-300">Anonymous{entry.frontPage ? ' (front-page button)' : entry.loggedOutVisitor ? ' (logged-out visitor)' : ''}{entry.radioBanned ? <span className="ml-1 text-red-300">(already banned)</span> : null}</span>
    : <span>by <b>{entry.recorder?.username}</b>{entry.radioBanned ? <span className="ml-1 text-red-300">(already banned)</span> : null}</span>;
  return <li className="rounded border border-gray-700 p-2" data-radio-mod-entry={entry.id}>
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-bold">#{entry.id}</span>
      <span className="font-semibold">{entry.name}</span>
      {scoreBadge(entry.score)}
      <span className="text-gray-400">{entry.kindName} · {who} · {when(entry.createdAt)}{entry.seconds ? ` · ${length(entry.seconds)}` : ''}</span>
      {entry.openReports > 0 && <span className="rounded bg-yellow-500 px-1.5 text-[11px] font-bold text-black">{entry.openReports} open report{entry.openReports === 1 ? '' : 's'}</span>}
    </div>
    {entry.description && <p className="mt-1 text-gray-300">{entry.description.slice(0, 300)}</p>}
    {entry.removed
      ? <p className="mt-1 text-red-300">Removed {when(entry.removedAt)}{entry.removedReason ? `: ${entry.removedReason}` : ''}</p>
      : entry.mediaUrl && (isVideo(entry)
        ? <video src={entry.mediaUrl} controls preload="none" playsInline className="mt-1 max-h-48 w-full max-w-md rounded bg-black" />
        : <audio src={entry.mediaUrl} controls preload="none" className="mt-1 w-full max-w-md" />)}
    <div className="mt-1 flex flex-wrap items-center gap-1">
      {!entry.removed && <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => onDelete(entry)} data-radio-mod-delete>Delete</Button>}
      {entry.canBan && !entry.radioBanned && <>
        <Button type="button" size="sm" className="bg-red-800 text-white hover:bg-red-900" disabled={busy} onClick={() => onBan(entry, !entry.removed)} data-radio-mod-ban>
          {entry.anonymous ? (entry.removed ? 'Ban whoever posted it' : 'Ban whoever posted it + delete') : entry.removed ? 'Ban the member' : 'Ban the member + delete'}
        </Button>
        {!entry.removed && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => onBan(entry, false)}>Ban only</Button>}
      </>}
      {!entry.canBan && entry.cannotBanWhy && <span className="text-[11px] text-gray-400">{entry.cannotBanWhy}</span>}
    </div>
  </li>;
}

export default function RadioModerationPanel({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('flagged');
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [bans, setBans] = useState<Ban[] | null>(null);
  const [log, setLog] = useState<LogRow[] | null>(null);
  const [search, setSearch] = useState('');
  const [lookupId, setLookupId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (which: Tab = tab, id = lookupId) => {
    setNote('');
    try {
      if (which === 'bans') { setBans((await api<{ bans: Ban[] }>('/api/radio-mod/bans')).bans); return; }
      if (which === 'log') { setLog((await api<{ log: LogRow[] }>('/api/radio-mod/log')).log); return; }
      if (which === 'lookup') {
        if (!id) { setEntries([]); return; }
        setEntries((await api<{ entries: Entry[] }>(`/api/radio-mod/entries?id=${encodeURIComponent(id)}`)).entries);
        return;
      }
      setEntries(null);
      setEntries((await api<{ entries: Entry[] }>(`/api/radio-mod/entries?view=${which}${search.trim() ? `&q=${encodeURIComponent(search.trim())}` : ''}`)).entries);
    } catch (error) {
      setEntries([]);
      setNote(error instanceof Error ? error.message : 'Could not load.');
    }
  }, [tab, lookupId, search]);

  useEffect(() => { if (tab !== 'lookup') void load(tab); else setEntries([]); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [tab]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const act = async (label: string, run: () => Promise<unknown>) => {
    setBusy(true);
    try { await run(); setNote(`${label}: done.`); await load(tab); } catch (error) { setNote(`${label}: ${error instanceof Error ? error.message : 'failed'}`); } finally { setBusy(false); }
  };
  const onDelete = (entry: Entry) => {
    const reason = window.prompt(`Delete #${entry.id} "${entry.name}"? It leaves the site at once (an admin can undo it). Why? (optional, kept in the log)`, '');
    if (reason === null) return;
    void act(`Deleted #${entry.id}`, () => api(`/api/radio-mod/entries/${entry.id}/delete`, { method: 'POST', body: JSON.stringify({ reason }) }));
  };
  const onBan = (entry: Entry, alsoDelete: boolean) => {
    // 22.036: an anonymous member's entry: the ban reaches them, but their name is never shown (not here, not in Bans, not in the Log).
    const name = entry.anonymous ? `the member who posted #${entry.id} (their name stays hidden)` : entry.recorder?.username || 'this member';
    const reason = window.prompt(`Ban ${name} from sharing on UnionRadio#15${alsoDelete ? ` and delete #${entry.id}` : ''}? They can still listen and watch. Why? (kept in the log)`, '');
    if (reason === null) return;
    void act(entry.anonymous ? `Banned the member who posted #${entry.id}` : `Banned ${name}`, () => api(`/api/radio-mod/entries/${entry.id}/ban`, { method: 'POST', body: JSON.stringify({ reason, alsoDelete }) }));
  };
  const lift = (ban: Ban) => {
    const who = ban.hidden ? `the hidden member's (anonymous entry #${ban.episodeId ?? '?'})` : `${ban.username}'s`;
    if (!window.confirm(`Lift ${who} UnionRadio ban? They can share again right away.`)) return;
    const route = ban.hidden ? `/api/radio-mod/bans/by-log/${ban.logId}/lift` : `/api/radio-mod/bans/${ban.id}/lift`; // 22.036
    void act(`Lifted ${who} ban`, () => api(route, { method: 'POST', body: JSON.stringify({}) }));
  };

  return <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/75 p-2" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-label="UnionRadio#15 moderation" className="uhub-radio-moderation flex max-h-[92vh] w-[96vw] max-w-3xl flex-col rounded-md border bg-black p-3 text-white">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="font-bold">UnionRadio#15 moderation</h3>
        <div className="flex gap-1">
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void load(tab)}><RefreshCw className="mr-1 h-3 w-3" />Refresh</Button>
          <Button type="button" variant="outline" size="icon" aria-label="Close UnionRadio#15 moderation" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
      </div>
      <div className="mb-2 flex flex-wrap gap-1" role="tablist" aria-label="Moderation lists">
        {TABS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} data-radio-mod-tab={key}
          className={`rounded px-3 py-1 text-xs font-semibold ${tab === key ? 'bg-purple-600 text-white' : 'border border-gray-700 text-gray-200'}`}>{label}</button>)}
      </div>
      {['flagged', 'reported', 'removed'].includes(tab) && <form className="mb-2 flex gap-1 text-xs" onSubmit={event => { event.preventDefault(); void load(tab); }}>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search titles" aria-label="Search titles" className="min-w-0 flex-1 rounded border border-gray-700 bg-black px-2 py-1 text-white" />
        <Button type="submit" size="sm" variant="outline">Search</Button>
      </form>}
      {tab === 'lookup' && <form className="mb-2 flex gap-1 text-xs" onSubmit={event => { event.preventDefault(); void load('lookup', lookupId); }}>
        <input value={lookupId} onChange={e => setLookupId(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="Entry ID number" aria-label="Entry ID number" className="w-40 rounded border border-gray-700 bg-black px-2 py-1 text-white" />
        <Button type="submit" size="sm" variant="outline" disabled={!lookupId}>Look up</Button>
      </form>}
      {note && <p role="status" className="mb-2 rounded border border-gray-700 p-2 text-xs">{note}</p>}
      <div className="min-h-0 flex-1 overflow-y-auto text-xs">
        {tab === 'flagged' && <p className="mb-2 text-gray-400">Entries members voted down to −5 or lower (hidden from listeners). −10 sends an automatic report; −30 deletes it by itself. An anonymous entry never shows who posted it. If a logged-in member posted it, "Ban whoever posted it" still bans them, without showing their name. Logged-out visitors can only be deleted.</p>}
        {tab === 'reported' && <p className="mb-2 text-gray-400">Entries with an open report. Who reported is not shown here.</p>}
        {tab === 'removed' && <p className="mb-2 text-gray-400">Entries already off the site. Every delete is kept: the top admin can bring one back (DeletedContent table: is_deleted 1 → 0, back within about 30 seconds).</p>}
        {tab === 'bans' && (bans === null ? <p className="text-gray-400">Loading…</p> : !bans.length ? <p className="text-gray-400">Nobody has the UnionRadio ban.</p> :
          <ul className="space-y-1">{bans.map(ban => <li key={ban.hidden ? `log-${ban.logId}` : ban.id} className="flex flex-wrap items-center gap-2 rounded border border-gray-700 p-2" data-radio-mod-banned={ban.hidden ? `log-${ban.logId}` : ban.id}>
            <b>{ban.hidden ? 'A member who posted anonymously' : ban.username}</b><span className="text-gray-400">{ban.at ? `since ${when(ban.at)}` : ''}{ban.episodeId ? ` · for #${ban.episodeId}` : ''}{ban.reason ? ` · ${ban.reason}` : ''}</span>
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => lift(ban)}>Lift ban</Button>
          </li>)}</ul>)}
        {tab === 'log' && (log === null ? <p className="text-gray-400">Loading…</p> : !log.length ? <p className="text-gray-400">Nothing yet.</p> :
          <ul className="space-y-1">{log.map(row => <li key={row.id} className="rounded border border-gray-800 p-1.5">
            <span className="text-gray-400">{when(row.at)}</span> · <b>{row.moderator || '?'}</b> {row.action === 'delete' ? 'deleted' : row.action === 'ban' ? 'banned' : 'lifted the ban of'}
            {' '}{row.action === 'delete' ? `#${row.episode_id} "${row.title || ''}"` : row.target || 'a member'}{row.action === 'ban' && row.episode_id ? ` (for #${row.episode_id})` : ''}
            {row.anonymous ? ' (anonymous entry)' : ''}{row.score !== null && row.score !== undefined ? ` · score ${row.score}` : ''}{row.reason ? ` · ${row.reason}` : ''}
          </li>)}</ul>)}
        {!['bans', 'log'].includes(tab) && (entries === null ? <p className="text-gray-400">Loading…</p> : !entries.length
          ? <p className="text-gray-400">{tab === 'lookup' ? (lookupId ? 'Nothing found.' : 'Type an ID number.') : 'Nothing here right now.'}</p>
          : <ul className="space-y-2">{entries.map(entry => <EntryCard key={entry.id} entry={entry} busy={busy} onDelete={onDelete} onBan={onBan} />)}</ul>)}
      </div>
    </div>
  </div>;
}
