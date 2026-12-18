// README 22.044 (v3.6.11, Salem D, 2026-12-18): Admin Hub → "TheGardenBux" (user id 1).
//   "Greenbux for admins should have a button that shows me all post from most recently uploaded to oldest so i can quickly scan through
//    and give points if necessary inside the AdminHub button not inside the greenbuxbutton. Please move admin buttons out of greenbux area
//    and into adminhub please."
// Tabs:
//   All posts = every post, newest upload first, 20 at a time ("Load older"), with its pictures/videos, score and the tools:
//               +10, Remove, Ban from TheGardenBux, PermaBan (whole site).
//   Reports   = automatic (−10) and member reports, with Handled.
//   Bans      = members banned from TheGardenBux right now.
//   Log       = every admin action; each one can be undone once (Undo is logged too).
// The server (uhub-api/server/gardenbux.ts, routes /api/gardenbux/admin*) checks user id 1 on every call; hiding a button here is only looks.
import React, { useCallback, useEffect, useState } from 'react';
import { X, RefreshCw, Undo2 } from 'lucide-react';
import { Button } from '../../components/ui/button';

type Media = { id: number; url: string; kind: 'picture' | 'video'; display_url: string };
type Post = {
  id: number; user_id: number; username: string | null; caption: string | null; created_at: string; upvotes: number; downvotes: number;
  boost: number; score: number; hidden: boolean; ticketsEarned: number; edited: boolean; comment_count: number; media: Media[];
};
type LogRow = { id: number; action: string; post_id: number | null; target_user_id: number | null; target_username: string | null; detail: string | null; undo_of: number | null; undone_at: string | null; created_at: string };
type ReportRow = { id: number; post_id: number; reporter_username: string | null; owner_username: string | null; auto: number; reason: string | null; status: string; created_at: string };
type AdminData = { log: LogRow[]; reports: ReportRow[]; bans: { id: number; user_id: number; username: string | null; reason: string | null; created_at: string }[]; removed: { id: number; item_id: number; title: string | null; deleted_at: string }[]; givingTickets: boolean };
type Tab = 'posts' | 'reports' | 'bans' | 'log';

const TABS: [Tab, string][] = [['posts', 'All posts (newest first)'], ['reports', 'Reports'], ['bans', 'Bans'], ['log', 'Log']];
const ACTION_NAMES: Record<string, string> = {
  boost: '+10 points', remove: 'Removed post', 'auto-remove': 'Removed by −30 votes', ban: 'Banned from TheGardenBux', permaban: 'PermaBan', undo: 'Undo',
};
const when = (at: string) => new Date(at.includes('T') ? at : `${at.replace(' ', 'T')}Z`).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const small = 'inline-flex items-center gap-1 rounded border border-gray-700 bg-transparent px-2 py-1 text-xs text-gray-100 hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50';

async function api<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    credentials: 'include', cache: 'no-store', ...init,
    headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status})`);
  return data as T;
}
const send = <T,>(url: string, body: unknown = {}) => api<T>(url, { method: 'POST', body: JSON.stringify(body) });

export default function GardenBuxAdminPanel({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('posts');
  const [posts, setPosts] = useState<Post[]>([]);
  const [more, setMore] = useState(false);
  const [admin, setAdmin] = useState<AdminData | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const loadPosts = useCallback(async (before?: number) => {
    try {
      const result = await api<{ posts: Post[]; more: boolean }>(`/api/gardenbux/admin/posts${before ? `?before=${before}` : ''}`);
      setPosts(current => (before ? [...current, ...result.posts] : result.posts));
      setMore(result.more);
    } catch (problem) { setNotice((problem as Error).message); }
  }, []);
  const loadAdmin = useCallback(async () => {
    try { setAdmin(await api<AdminData>('/api/gardenbux/admin')); } catch (problem) { setNotice((problem as Error).message); }
  }, []);
  const refresh = useCallback(() => { void loadPosts(); void loadAdmin(); }, [loadPosts, loadAdmin]);
  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const act = async (url: string, ask: string | null, after: (result: any) => void) => {
    if (ask && !window.confirm(ask)) return;
    setBusy(true);
    try { after(await send(url)); void loadAdmin(); } catch (problem) { setNotice((problem as Error).message); } finally { setBusy(false); }
  };
  const replace = (next: Post) => setPosts(current => current.map(p => (p.id === next.id ? { ...p, ...next } : p)));
  const boost = (p: Post) => act(`/api/gardenbux/posts/${p.id}/boost`, null, result => {
    replace(result.post);
    setNotice(result.ticketsPaid ? `+10 given to post #${p.id}. ${p.username} earned ${result.ticketsPaid} Black ticket${result.ticketsPaid === 1 ? '' : 's'}.` : `+10 given to post #${p.id}.`);
  });
  const remove = (p: Post) => act(`/api/gardenbux/posts/${p.id}/remove`, `Remove ${p.username}'s post #${p.id}?`, () => {
    setPosts(current => current.filter(x => x.id !== p.id)); setNotice(`Post #${p.id} removed. Undo is in the Log.`);
  });
  const ban = (p: Post) => act(`/api/gardenbux/users/${p.user_id}/ban`, `Ban ${p.username} from TheGardenBux? Their posts stay up; they can't post, vote, comment or win tickets.`,
    () => setNotice(`${p.username} is banned from TheGardenBux. Undo is in the Log.`));
  const permaban = (p: Post) => act(`/api/gardenbux/users/${p.user_id}/permaban`, `PermaBan ${p.username} from the whole site?`,
    () => setNotice(`${p.username} is PermaBanned from the whole site. Undo is in the Log.`));
  const undo = (row: LogRow) => act(`/api/gardenbux/admin-log/${row.id}/undo`, `Undo "${ACTION_NAMES[row.action] || row.action}"?`, () => {
    setNotice(`Undone: ${ACTION_NAMES[row.action] || row.action}.`); void loadPosts();
  });
  const handled = (row: ReportRow) => act(`/api/gardenbux/reports/${row.id}/handled`, null, () => setNotice(`Report #${row.id} marked handled.`));

  const openReports = admin?.reports.filter(r => r.status === 'open').length || 0;
  return (
    <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/75 p-2" data-gardenbux-admin-panel>
      <div role="dialog" aria-modal="true" aria-label="TheGardenBux admin" className="uhub-admin-text14 flex max-h-[92vh] w-[96vw] max-w-3xl flex-col rounded-md border border-green-700 bg-black p-3 text-white">
        <div className="mb-2 flex items-center gap-2">
          <h3 className="font-bold text-green-300">🐝 TheGardenBux</h3>
          <Button type="button" variant="outline" size="icon" className="ml-auto" aria-label="Refresh" disabled={busy} onClick={refresh}><RefreshCw className="h-4 w-4" /></Button>
          <Button type="button" variant="outline" size="icon" aria-label="Close TheGardenBux admin" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
        {admin && <p className={`mb-2 text-xs ${admin.givingTickets ? 'text-green-300' : 'text-yellow-300'}`} data-gardenbux-admin-giving>
          Black tickets being given out: {admin.givingTickets ? 'Yes' : 'No (paused)'} (switch in Admin Hub → Site settings).
        </p>}
        <div className="mb-2 flex flex-wrap gap-1" role="tablist">
          {TABS.map(([key, label]) => <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(key)} data-gardenbux-admin-tab={key}
            className={`rounded px-3 py-1 text-xs font-semibold ${tab === key ? 'bg-green-600 text-black' : 'border border-gray-700 bg-transparent text-gray-200'}`}>
            {label}{key === 'reports' && openReports ? ` (${openReports} open)` : ''}</button>)}
        </div>
        {notice && <p role="status" className="mb-2 rounded border border-green-800 p-2 text-xs text-green-200">{notice}</p>}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {tab === 'posts' && <ul className="space-y-2" data-gardenbux-admin-posts>
            {posts.map(p => <li key={p.id} className="rounded border border-green-900 p-2" data-gardenbux-admin-post={p.id}>
              <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-gray-300">
                <b className="text-white">#{p.id} {p.username || `user ${p.user_id}`}</b><span>{when(p.created_at)}</span>
                {p.hidden && <span className="text-orange-300">hidden by votes</span>}
                {p.edited && <span className="text-gray-400">Edited</span>}
                <span className={`ml-auto font-bold ${p.score >= 10 ? 'text-yellow-300' : p.score < 0 ? 'text-red-300' : 'text-green-300'}`}>{p.score > 0 ? '+' : ''}{p.score}</span>
                <span>👍 {p.upvotes} · 👎 {p.downvotes}{p.boost ? ` · +${p.boost} boost` : ''} · 🎟️ {p.ticketsEarned} · 💬 {p.comment_count}</span>
              </div>
              <div className="flex gap-1 overflow-x-auto">
                {p.media.map(m => m.kind === 'video'
                  ? <video key={m.id} src={m.url} controls playsInline preload="metadata" className="h-24 w-32 flex-shrink-0 rounded bg-black object-cover" />
                  : <a key={m.id} href={m.url} target="_blank" rel="noopener noreferrer" className="flex-shrink-0"><img src={m.display_url} alt="" loading="lazy" className="h-24 w-24 rounded object-cover" /></a>)}
              </div>
              {p.caption && <p className="mt-1 whitespace-pre-wrap break-words text-xs text-gray-200">{p.caption}</p>}
              <div className="mt-1 flex flex-wrap gap-1">
                <button type="button" className={`${small} border-yellow-600`} disabled={busy} onClick={() => void boost(p)} data-gardenbux-admin-boost>+10</button>
                <button type="button" className={small} disabled={busy} onClick={() => void remove(p)}>Remove</button>
                {p.user_id !== 1 && <>
                  <button type="button" className={small} disabled={busy} onClick={() => void ban(p)}>Ban</button>
                  <button type="button" className={`${small} border-red-700 text-red-300`} disabled={busy} onClick={() => void permaban(p)}>PermaBan</button>
                </>}
              </div>
            </li>)}
            {!posts.length && <li className="text-xs text-gray-400">No posts yet.</li>}
            {more && <li><button type="button" className={small} onClick={() => void loadPosts(posts[posts.length - 1]?.id)}>Load older posts</button></li>}
          </ul>}
          {tab === 'reports' && <ul className="space-y-1 text-xs">
            {(admin?.reports || []).map(r => <li key={r.id} className="flex flex-wrap items-center gap-2">
              <span>#{r.post_id} by {r.owner_username || '?'}: {r.auto ? 'reached −10' : `reported by ${r.reporter_username || '?'}`}{r.reason ? ` (${r.reason})` : ''} · {when(r.created_at)} · {r.status}</span>
              {r.status === 'open' && <button type="button" className={small} disabled={busy} onClick={() => void handled(r)}>Handled</button>}
            </li>)}
            {!admin?.reports.length && <li className="text-gray-400">No reports.</li>}
          </ul>}
          {tab === 'bans' && <ul className="text-xs">
            {(admin?.bans || []).map(b => <li key={b.id}>{b.username || `user ${b.user_id}`} · {when(b.created_at)}{b.reason ? ` · ${b.reason}` : ''}</li>)}
            {!admin?.bans.length && <li className="text-gray-400">Nobody.</li>}
          </ul>}
          {tab === 'log' && <ul className="space-y-1 text-xs">
            {(admin?.log || []).map(row => <li key={row.id} className="flex flex-wrap items-center gap-2" data-gardenbux-log={row.action}>
              <span>{when(row.created_at)} · {ACTION_NAMES[row.action] || row.action}{row.post_id ? ` · post #${row.post_id}` : ''}{row.target_username ? ` · ${row.target_username}` : ''}{row.undo_of ? ` (of #${row.undo_of})` : ''}{row.undone_at ? ' · undone' : ''}</span>
              {!row.undone_at && row.action !== 'undo' && <button type="button" className={small} disabled={busy} onClick={() => void undo(row)}><Undo2 className="h-3 w-3" />Undo</button>}
            </li>)}
            {!admin?.log.length && <li className="text-gray-400">Nothing yet.</li>}
          </ul>}
        </div>
      </div>
    </div>
  );
}
