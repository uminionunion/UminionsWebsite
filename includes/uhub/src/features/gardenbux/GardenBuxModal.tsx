// README 22.041 (Salem 2026-12-17): TheGardenBux, a second MemeBox opened by button 14 (bumblebee on green; user id 1 only for now).
// Members share a post of up to 30 pictures and/or videos; logged-in members vote up or down (their own post too; every post starts
// with its owner's upvote at +1). Each time a post first reaches +10, +20, +30 … its owner gets 1 Black ticket (1 PixelTicket) in their
// inventory plus a umiMail; each mark pays once, at most 100 per member. −5 only hides (tap to show it, tap Next post, or let it move on
// by itself), −10 marks it for moderation (report to user id 1), −30 removes. Posts show one at a time and move on like MemeBox posts
// (Salem 2026-12-18: 6 s for pictures, 16 s with a video; paused while the pointer is over the post, a video plays or a window is open).
// User id 1 also sees the admin tools: +10, remove, ban from TheGardenBux, PermaBan, and Undo on every logged action.
// The server (uhub-api/server/gardenbux.ts) decides everything; this window only shows it.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X, Upload, Flag, Shield, Undo2 } from 'lucide-react';
import GreenThumbs, { HiddenByVotes } from '../../components/GreenThumbs';
import { trackGardenBux } from '../../lib/site-monitor';

type Media = { url: string; kind: 'picture' | 'video'; display_url: string };
type Post = {
  id: number; user_id: number; username: string; caption: string | null; created_at: string; upvotes: number; downvotes: number;
  boost: number; score: number; hidden: boolean; myVote: number; ticketsEarned: number; mine: boolean; media: Media[];
};
type Feed = {
  title: string; caption: string; posts: Post[]; more: boolean; givingTickets: boolean; maxFiles: number;
  me: { ticketsWon: number; maxTickets: number; banned: boolean; admin: boolean };
};
type LogRow = { id: number; action: string; post_id: number | null; target_user_id: number | null; target_username: string | null; detail: string | null; undo_of: number | null; undone_at: string | null; created_at: string };
type ReportRow = { id: number; post_id: number; reporter_username: string | null; owner_username: string | null; auto: number; reason: string | null; status: string; created_at: string };
type AdminData = { log: LogRow[]; reports: ReportRow[]; bans: { id: number; user_id: number; username: string | null; reason: string | null; created_at: string }[]; removed: { id: number; item_id: number; title: string | null; deleted_at: string }[]; givingTickets: boolean };

const ACTION_NAMES: Record<string, string> = {
  boost: '+10 points', remove: 'Removed post', 'auto-remove': 'Removed by −30 votes', ban: 'Banned from TheGardenBux', permaban: 'PermaBan', undo: 'Undo',
};
const when = (at: string) => new Date(at.includes('T') ? at : `${at.replace(' ', 'T')}Z`).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const ROTATE_PICTURE_MS = 6000; // same as the MemeBox
const ROTATE_VIDEO_MS = 16000; // same as the MemeBox: a post with a video or GIF stays longer
const button = 'inline-flex items-center gap-1 rounded border border-gray-700 bg-transparent px-2 py-1 text-xs text-gray-100 hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50';

async function call(url: string, init?: RequestInit) {
  const response = await fetch(url, { credentials: 'include', ...init });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || 'Something went wrong. Please try again.'), body);
  return body;
}
const post = (url: string, data?: unknown) => call(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data ?? {}) });

export default function GardenBuxModal({ userId, onClose }: { userId: number; onClose: () => void }) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [shown, setShown] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [caption, setCaption] = useState('');
  const [adminOpen, setAdminOpen] = useState(false);
  const [admin, setAdmin] = useState<AdminData | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [index, setIndex] = useState(0); // the one post on screen (Salem 2026-12-18: one at a time, like the MemeBox)
  const [hovered, setHovered] = useState(false);
  const [playing, setPlaying] = useState(false);

  const load = useCallback(async () => {
    try {
      setFeed(await call('/api/gardenbux/posts'));
      setError('');
    } catch (problem) {
      setError((problem as Error).message);
    }
  }, []);
  const loadAdmin = useCallback(async () => {
    try { setAdmin(await call('/api/gardenbux/admin')); } catch (problem) { setNotice((problem as Error).message); }
  }, []);
  useEffect(() => { trackGardenBux('open'); void load(); }, [load]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const close = () => { trackGardenBux('close'); onClose(); };

  const replacePost = (next: Post) => setFeed(current => current && { ...current, posts: current.posts.map(p => (p.id === next.id ? next : p)) });
  const dropPost = (id: number) => {
    setFeed(current => current && { ...current, posts: current.posts.filter(p => p.id !== id) });
    setIndex(current => Math.max(0, current - (feed && feed.posts.findIndex(p => p.id === id) < current ? 1 : 0)));
  };
  const refreshMe = async () => { try { const fresh: Feed = await call('/api/gardenbux/posts'); setFeed(current => current && { ...current, me: fresh.me, givingTickets: fresh.givingTickets }); } catch { /* the next open shows it */ } };

  const share = async () => {
    if (!files.length || busy) return;
    setBusy(true); setNotice('');
    try {
      const form = new FormData();
      form.append('caption', caption.trim().slice(0, 500));
      files.forEach(file => form.append('media', file, file.name));
      const result = await call('/api/gardenbux/posts', { method: 'POST', body: form });
      trackGardenBux('share');
      setFeed(current => current && { ...current, posts: [result.post, ...current.posts] });
      setIndex(0); setPlaying(false);
      setFiles([]); setCaption('');
      if (fileInput.current) fileInput.current.value = '';
      setNotice('Shared! Your post starts at +1 with your own upvote.');
    } catch (problem) {
      setNotice((problem as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const vote = async (item: Post, value: 1 | -1) => {
    trackGardenBux(value === 1 ? 'upvote' : 'downvote');
    try {
      const result = await post(`/api/gardenbux/posts/${item.id}/vote`, { vote: value });
      if (result.removed) { dropPost(item.id); setNotice('That post reached −30 and was removed.'); return; }
      replacePost(result.post);
      if (result.ticketsPaid) { setNotice(`${item.mine ? 'You' : item.username} earned ${result.ticketsPaid} Black ticket${result.ticketsPaid === 1 ? '' : 's'}!`); void refreshMe(); }
    } catch (problem) { setNotice((problem as Error).message); }
  };
  const report = async (item: Post) => {
    if (!window.confirm('Report this post to the unionHouse?')) return;
    trackGardenBux('report');
    try { await post(`/api/gardenbux/posts/${item.id}/report`, { reason: 'Reported from TheGardenBux' }); setNotice('Thank you. The report went to the unionHouse.'); }
    catch (problem) { setNotice((problem as Error).message); }
  };
  const more = async () => {
    if (!feed?.posts.length) return 0;
    trackGardenBux('load more');
    try {
      const older: Feed = await call(`/api/gardenbux/posts?before=${feed.posts[feed.posts.length - 1].id}`);
      setFeed(current => current && { ...current, posts: [...current.posts, ...older.posts], more: older.more });
      return older.posts.length;
    } catch (problem) { setNotice((problem as Error).message); return 0; }
  };
  /** Next post: the next one in the list, loading 10 older ones at the end; after the oldest it starts again at the newest. */
  const goNext = async (byHand: boolean) => {
    if (!feed?.posts.length) return;
    if (byHand) trackGardenBux('next post');
    setPlaying(false);
    if (index + 1 < feed.posts.length) { setIndex(index + 1); return; }
    if (feed.more && (await more()) > 0) { setIndex(index + 1); return; }
    setIndex(0);
  };
  const goBack = () => {
    if (!feed?.posts.length) return;
    trackGardenBux('previous post');
    setPlaying(false);
    setIndex(index > 0 ? index - 1 : feed.posts.length - 1);
  };
  const safeIndex = feed?.posts.length ? Math.min(index, feed.posts.length - 1) : 0;
  const current = feed?.posts[safeIndex];
  // Moves on by itself like MemeBox posts; waits while the pointer is over it, a video plays, a post is being shared or the admin panel is open.
  useEffect(() => {
    if (!feed || feed.posts.length < 2 || hovered || playing || busy || adminOpen || files.length) return;
    const hasMotion = !!current?.media.some(m => m.kind === 'video' || /\.gif($|\?)/i.test(m.url)); // videos and GIFs, like the MemeBox's isMotionMedia
    const timer = window.setTimeout(() => void goNext(false), hasMotion ? ROTATE_VIDEO_MS : ROTATE_PICTURE_MS);
    return () => window.clearTimeout(timer);
  });

  // ----- user id 1's tools -----
  const adminAction = async (name: string, url: string, after: (result: any) => void, ask?: string) => {
    if (ask && !window.confirm(ask)) return;
    trackGardenBux(name);
    try { const result = await post(url); after(result); void loadAdmin(); } catch (problem) { setNotice((problem as Error).message); }
  };
  const boost = (item: Post) => adminAction('boost', `/api/gardenbux/posts/${item.id}/boost`, result => {
    replacePost(result.post);
    setNotice(result.ticketsPaid ? `+10 given. ${item.username} earned ${result.ticketsPaid} Black ticket${result.ticketsPaid === 1 ? '' : 's'}.` : '+10 given.');
  });
  const remove = (item: Post) => adminAction('remove', `/api/gardenbux/posts/${item.id}/remove`, () => { dropPost(item.id); setNotice('Post removed. Undo is in the admin log.'); }, `Remove ${item.username}'s post?`);
  const ban = (item: Post) => adminAction('ban', `/api/gardenbux/users/${item.user_id}/ban`, () => setNotice(`${item.username} is banned from TheGardenBux. Undo is in the admin log.`), `Ban ${item.username} from TheGardenBux? Their posts stay up; they can't post, vote or win tickets.`);
  const permaban = (item: Post) => adminAction('permaban', `/api/gardenbux/users/${item.user_id}/permaban`, () => setNotice(`${item.username} is PermaBanned from the whole site. Undo is in the admin log.`), `PermaBan ${item.username} from the whole site?`);
  const undo = (row: LogRow) => adminAction('undo', `/api/gardenbux/admin-log/${row.id}/undo`, () => { setNotice(`Undone: ${ACTION_NAMES[row.action] || row.action}.`); void load(); }, `Undo "${ACTION_NAMES[row.action] || row.action}"?`);
  const handled = async (row: ReportRow) => { try { await post(`/api/gardenbux/reports/${row.id}/handled`); void loadAdmin(); } catch (problem) { setNotice((problem as Error).message); } };

  const me = feed?.me;
  return (
    <div className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-black/75 p-3" role="dialog" aria-modal="true" aria-label="TheGardenBux" data-gardenbux>
      {/* 22.042 (Salem): text at 14px (uhub-gardenbux-text14 in index.css), the title + caption centred, the bee stays top-left and the
          close X uses the green colours of the window (it was grey). */}
      <div className="uhub-gardenbux-text14 flex max-h-[92vh] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl border border-green-700/60 bg-[#06120a] text-white shadow-2xl">
        <header className="relative border-b border-green-900 px-14 py-3 text-center" data-gardenbux-header>
          <span aria-hidden className="absolute left-3 top-3 text-3xl leading-none" data-gardenbux-header-bee>🐝</span>
          <h2 className="text-2xl font-bold text-green-300">{feed?.title || 'TheGardenBux'}</h2>
          <p className="mx-auto mt-1 max-w-[30rem] text-base text-yellow-200">{feed?.caption || 'Share your Garden & Self: Gardening for upvotes! For every 10 upvotes? Win a BlackTicket for the MillionPixelBoard!'}</p>
          <button type="button" onClick={close} aria-label="Close TheGardenBux" data-gardenbux-close
            className="absolute right-3 top-3 rounded-full border border-green-500 bg-green-900/70 p-1 text-green-100 shadow hover:bg-green-600 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300"><X className="h-5 w-5" /></button>
        </header>

        <div className="flex-1 overflow-y-auto p-3">
          {error && <p role="alert" className="mb-2 rounded border border-red-800 p-2 text-sm text-red-300">{error}</p>}
          {!feed && !error && <div className="h-24 animate-pulse rounded border border-green-900" aria-busy="true" />}
          {feed && me && <>
            <p className="mb-2 text-xs text-gray-300" data-gardenbux-me>
              Your Black tickets from TheGardenBux: <b className="text-white">{me.ticketsWon}</b> of {me.maxTickets}.
              {!feed.givingTickets && <span className="ml-1 text-yellow-300" data-gardenbux-paused>Black tickets are paused for now; marks reached now are paid when they start again.</span>}
            </p>
            {me.banned ? <p className="mb-3 rounded border border-orange-700 p-2 text-sm text-orange-300" data-gardenbux-banned>You can't post, vote or win tickets in TheGardenBux right now.</p>
              : <div className="mb-3 rounded border border-green-900 p-2" data-gardenbux-upload>
                <input ref={fileInput} type="file" multiple accept="image/jpeg,image/png,image/gif,video/mp4,video/quicktime,.jpg,.jpeg,.png,.gif,.mp4,.mov" className="block w-full text-xs"
                  onChange={event => { trackGardenBux('pick files'); const picked = Array.from(event.target.files || []); setFiles(picked.slice(0, feed.maxFiles)); if (picked.length > feed.maxFiles) setNotice(`Only the first ${feed.maxFiles} files will be shared.`); }} />
                <textarea value={caption} onChange={event => setCaption(event.target.value)} maxLength={500} rows={2} placeholder="Say something about your garden (optional)"
                  className="mt-2 w-full rounded border border-gray-700 bg-black p-2 text-sm text-white" />
                <div className="mt-2 flex items-center gap-2">
                  <button type="button" className={`${button} border-green-600`} disabled={!files.length || busy} onClick={() => void share()}><Upload className="h-4 w-4" />{busy ? 'Sharing…' : `Share ${files.length ? `${files.length} file${files.length === 1 ? '' : 's'}` : ''}`}</button>
                  <span className="text-xs text-gray-400">Up to {feed.maxFiles} pictures or videos (JPG, PNG, GIF, MP4, MOV).</span>
                </div>
              </div>}
            {notice && <p role="status" className="mb-2 rounded border border-green-800 p-2 text-sm text-green-200">{notice}</p>}

            {me.admin && <div className="mb-3 rounded border border-yellow-700 p-2" data-gardenbux-admin>
              <button type="button" className={button} onClick={() => { const next = !adminOpen; setAdminOpen(next); if (next) { trackGardenBux('open admin'); void loadAdmin(); } }}>
                <Shield className="h-4 w-4" />{adminOpen ? 'Hide admin log' : 'Admin log, reports and bans'}
              </button>
              {adminOpen && admin && <div className="mt-2 space-y-3 text-xs">
                <p className={admin.givingTickets ? 'text-green-300' : 'text-yellow-300'}>Black tickets being given out: {admin.givingTickets ? 'Yes' : 'No (paused)'} (switch in Admin Hub → Site settings).</p>
                <section><h3 className="font-semibold text-yellow-200">Reports ({admin.reports.filter(r => r.status === 'open').length} open)</h3>
                  <ul className="space-y-1">{admin.reports.slice(0, 30).map(r => <li key={r.id} className="flex flex-wrap items-center gap-2">
                    <span>#{r.post_id} by {r.owner_username || '?'}: {r.auto ? 'reached −10' : `reported by ${r.reporter_username || '?'}`} · {when(r.created_at)} · {r.status}</span>
                    {r.status === 'open' && <button type="button" className={button} onClick={() => void handled(r)}>Handled</button>}
                  </li>)}{!admin.reports.length && <li className="text-gray-400">No reports.</li>}</ul>
                </section>
                <section><h3 className="font-semibold text-yellow-200">Banned from TheGardenBux</h3>
                  <ul>{admin.bans.map(b => <li key={b.id}>{b.username || `user ${b.user_id}`} · {when(b.created_at)}</li>)}{!admin.bans.length && <li className="text-gray-400">Nobody.</li>}</ul>
                </section>
                <section><h3 className="font-semibold text-yellow-200">Log (every action can be undone once)</h3>
                  <ul className="space-y-1">{admin.log.map(row => <li key={row.id} className="flex flex-wrap items-center gap-2" data-gardenbux-log={row.action}>
                    <span>{when(row.created_at)} · {ACTION_NAMES[row.action] || row.action}{row.post_id ? ` · post #${row.post_id}` : ''}{row.target_username ? ` · ${row.target_username}` : ''}{row.undo_of ? ` (of #${row.undo_of})` : ''}{row.undone_at ? ' · undone' : ''}</span>
                    {!row.undone_at && row.action !== 'undo' && <button type="button" className={button} onClick={() => undo(row)}><Undo2 className="h-3 w-3" />Undo</button>}
                  </li>)}{!admin.log.length && <li className="text-gray-400">Nothing yet.</li>}</ul>
                </section>
              </div>}
            </div>}

            {current && (() => { const item = current; return <div key={item.id} className="rounded-xl border border-green-900 p-2" data-gardenbux-post={item.id}
              onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}>
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-gray-300">
                  <b className="text-white">{item.username}</b><span>{when(item.created_at)}</span>
                  <span className={`ml-auto font-bold ${item.score >= 10 ? 'text-yellow-300' : item.score < 0 ? 'text-red-300' : 'text-green-300'}`} data-gardenbux-score>{item.score > 0 ? '+' : ''}{item.score}</span>
                  {item.ticketsEarned > 0 && <span className="text-yellow-200">🎟️ {item.ticketsEarned}</span>}
                </div>
                {item.hidden && !shown.has(item.id) ? <HiddenByVotes up={item.upvotes + item.boost} down={item.downvotes} what="post" onShow={() => { trackGardenBux('show hidden'); setShown(current => new Set(current).add(item.id)); }} />
                  : <>
                    {item.caption && <p className="mb-1 whitespace-pre-wrap text-sm">{item.caption}</p>}
                    <div className={`grid gap-1 ${item.media.length > 1 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1'}`}>
                      {item.media.map(m => m.kind === 'video'
                        ? <video key={m.url} src={m.url} controls playsInline preload="metadata" className="max-h-80 w-full rounded bg-black" onPlay={() => { setPlaying(true); trackGardenBux('play video'); }} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
                        : <a key={m.url} href={m.url} target="_blank" rel="noopener noreferrer" onClick={() => trackGardenBux('open picture')}><img src={m.display_url} alt="" loading="lazy" className="max-h-80 w-full rounded object-cover" /></a>)}
                    </div>
                  </>}
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <GreenThumbs up={item.upvotes} down={item.downvotes} myVote={item.myVote} signedIn={!me.banned} onVote={value => void vote(item, value)} />
                  {item.boost > 0 && <span className="text-xs text-yellow-200">+{item.boost} from the unionHouse</span>}
                  {!item.mine && <button type="button" className={button} onClick={() => void report(item)}><Flag className="h-3 w-3" />Report</button>}
                  {me.admin && <span className="ml-auto flex flex-wrap gap-1">
                    <button type="button" className={`${button} border-yellow-600`} onClick={() => boost(item)}>+10</button>
                    <button type="button" className={button} onClick={() => remove(item)}>Remove</button>
                    {item.user_id !== userId && <>
                      <button type="button" className={button} onClick={() => ban(item)}>Ban</button>
                      <button type="button" className={`${button} border-red-700 text-red-300`} onClick={() => permaban(item)}>PermaBan</button>
                    </>}
                  </span>}
                </div>
              </div>; })()}
            {!!feed.posts.length && <div className="mt-2 flex items-center gap-2" data-gardenbux-nav>
              <button type="button" className={button} onClick={goBack} disabled={feed.posts.length < 2}>‹ Previous</button>
              <span className="text-xs text-gray-400">Post {safeIndex + 1} of {feed.posts.length}{feed.more ? '+' : ''}</span>
              <button type="button" className={`${button} ml-auto border-green-600`} onClick={() => void goNext(true)} disabled={feed.posts.length < 2 && !feed.more}>Next post ›</button>
            </div>}
            {!feed.posts.length && <p className="text-sm text-gray-400">No posts yet. Share the first one!</p>}
          </>}
        </div>
      </div>
    </div>
  );
}
