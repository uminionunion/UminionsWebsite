// README 22.041 (Salem 2026-12-17): TheGardenBux, a second MemeBox opened by button 14 (bumblebee on green; user id 1 only for now).
// Members share a post of up to 30 pictures and/or videos; logged-in members vote up or down (their own post too; every post starts
// with its owner's upvote at +1). Each time a post first reaches +10, +20, +30 … its owner gets 1 Black ticket (1 PixelTicket) in their
// inventory plus a umiMail; each mark pays once, at most 100 per member. −5 only hides (tap to show it, tap Next post, or let it move on
// by itself), −10 marks it for moderation (report to user id 1), −30 removes. Posts show one at a time and move on like MemeBox posts
// (Salem 2026-12-18: 6 s for pictures, 16 s with a video; paused while the pointer is over the post, a video plays or a window is open).
// ~~User id 1 also sees the admin tools: +10, remove, ban from TheGardenBux, PermaBan, and Undo on every logged action.~~
// 22.044 (Salem D): the admin tools moved out of this window into Admin Hub → TheGardenBux (GardenBuxAdminPanel.tsx).
// 22.044 (Salem C): the window is drawn into uhubPortalRoot() so it sits over the whole screen with its X always in view; the poster's
// Edit button changes the description (up to 500 characters, shown below the pictures) and the order of the pictures/videos, or
// deletes the post; "Edited" (light grey, bottom right) shows only on a post that was edited; everyone can comment like the MemeBox.
// 22.044 (Salem F): ~~the browser's grey "Choose files"~~ → a green button in the window's colours.
// The server (uhub-api/server/gardenbux.ts) decides everything; this window only shows it.
import CameraButtons from '../../components/CameraButtons'; // 22.058
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Upload, Flag, Pencil, Trash2, MessageCircle, ArrowUp, ArrowDown, ImagePlus, Share2 } from 'lucide-react';
import { takeSharedPost, sharePost, shareResultText } from '../../lib/post-share'; // 22.052 (Salem): Share on every post
import { uhubPortalRoot } from '../../lib/uhub-portal';
import GreenThumbs, { HiddenByVotes } from '../../components/GreenThumbs';
import { trackGardenBux } from '../../lib/site-monitor';

type Media = { id: number; url: string; kind: 'picture' | 'video'; display_url: string };
type Post = {
  id: number; user_id: number; username: string; caption: string | null; created_at: string; upvotes: number; downvotes: number;
  boost: number; score: number; hidden: boolean; myVote: number; ticketsEarned: number; mine: boolean; media: Media[];
  edited: boolean; comment_count: number; // 22.044
};
type Feed = {
  title: string; caption: string; posts: Post[]; more: boolean; givingTickets: boolean; maxFiles: number;
  shared?: Post | null; // 22.052: the post a shared link asked for (null = it was removed)
  me: { ticketsWon: number; maxTickets: number; banned: boolean; admin: boolean };
};
// 22.044 (Salem C): comments, like the MemeBox's.
type Comment = { id: number; user_id: number; username: string | null; body: string; created_at: string; picture_url?: string | null; picture_display_url?: string | null; /* 22.046 */ upvotes: number; downvotes: number; myVote: number; hidden: boolean; mine: boolean; canDelete: boolean };
type Editing = { postId: number; caption: string; order: Media[] };
// ~~LogRow / ReportRow / AdminData / ACTION_NAMES~~ (22.044: moved with the admin tools to GardenBuxAdminPanel.tsx)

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
// 22.046: the picture kinds a comment takes (iPhones save HEIC, Android phones JPG or sometimes HEIF), and the 15 MB limit.
const COMMENT_PICTURE_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif';
const COMMENT_PICTURE_MAX_BYTES = 15 * 1024 * 1024;
// 22.051 (Salem): "users when they upload to memebox or gardenbux that limit is 2gb". Pictures stay at 15 MB (the server checks both).
const GARDENBUX_FILE_MAX_BYTES = 2 * 1024 * 1024 * 1024;
const GARDENBUX_PICTURE_MAX_BYTES = 15 * 1024 * 1024;
/** 22.051: the first reason a chosen file can't be shared, or '' when all fit. */
function gardenBuxTooBig(picked: File[]) {
  for (const file of picked) {
    if (/\.(gif|jpe?g|png)$/i.test(file.name) && file.size > GARDENBUX_PICTURE_MAX_BYTES) return `"${file.name}" is too big. Pictures can be up to 15 MB.`;
    if (file.size > GARDENBUX_FILE_MAX_BYTES) return `"${file.name}" is too big. Each file can be up to 2 GB.`;
  }
  return '';
}
const post = (url: string, data?: unknown) => call(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data ?? {}) });

export default function GardenBuxModal({ onClose }: { userId?: number; onClose: () => void }) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [shown, setShown] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [caption, setCaption] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null); // 22.044 (Salem C)
  const [commentsFor, setCommentsFor] = useState<number | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentText, setCommentText] = useState('');
  // 22.046 (Salem): one picture per comment (JPG, PNG, WebP, or a phone's own HEIC/HEIF; the server checks and cleans it).
  const [commentPicture, setCommentPicture] = useState<File | null>(null);
  const commentPictureInput = useRef<HTMLInputElement>(null);
  const [shownComments, setShownComments] = useState<Set<number>>(new Set());
  const fileInput = useRef<HTMLInputElement>(null);
  const [index, setIndex] = useState(0); // the one post on screen (Salem 2026-12-18: one at a time, like the MemeBox)
  const [hovered, setHovered] = useState(false);
  const [playing, setPlaying] = useState(false);
  // 22.052 (Salem): a post opened from a shared link stays on screen until the viewer moves on themselves.
  const [pinnedId, setPinnedId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      // 22.052 (Salem): a shared link (?uhubgarden=<id>) starts the window on that exact post, first in the list.
      const sharedId = takeSharedPost('garden');
      const fresh: Feed = await call(`/api/gardenbux/posts${sharedId ? `?first=${sharedId}` : ''}`);
      if (sharedId) {
        if (fresh.shared) {
          const first = fresh.shared;
          fresh.posts = [first, ...fresh.posts.filter(p => p.id !== first.id)];
          setIndex(0);
          setPinnedId(first.id);
        } else setNotice('That TheGardenBux post was removed.');
      }
      setFeed(fresh);
      setError('');
    } catch (problem) {
      setError((problem as Error).message);
    }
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
    setPinnedId(null); // 22.052
    setPlaying(false); setEditing(null); setCommentsFor(null);
    if (index + 1 < feed.posts.length) { setIndex(index + 1); return; }
    if (feed.more && (await more()) > 0) { setIndex(index + 1); return; }
    setIndex(0);
  };
  const goBack = () => {
    if (!feed?.posts.length) return;
    trackGardenBux('previous post');
    setPinnedId(null); // 22.052
    setPlaying(false); setEditing(null); setCommentsFor(null);
    setIndex(index > 0 ? index - 1 : feed.posts.length - 1);
  };
  const safeIndex = feed?.posts.length ? Math.min(index, feed.posts.length - 1) : 0;
  const current = feed?.posts[safeIndex];
  // Moves on by itself like MemeBox posts; waits while the pointer is over it, a video plays, a post is being shared, edited or its comments are open.
  useEffect(() => {
    if (!feed || (pinnedId !== null && current?.id === pinnedId) || feed.posts.length < 2 || hovered || playing || busy || editing || commentsFor !== null || files.length) return;
    const hasMotion = !!current?.media.some(m => m.kind === 'video' || /\.gif($|\?)/i.test(m.url)); // videos and GIFs, like the MemeBox's isMotionMedia
    const timer = window.setTimeout(() => void goNext(false), hasMotion ? ROTATE_VIDEO_MS : ROTATE_PICTURE_MS);
    return () => window.clearTimeout(timer);
  });

  // ----- 22.044 (Salem C): the poster's Edit (description, order of pictures/videos, delete) -----
  const startEdit = (item: Post) => { trackGardenBux('edit open'); setCommentsFor(null); setEditing({ postId: item.id, caption: item.caption || '', order: [...item.media] }); };
  const moveMedia = (from: number, to: number) => setEditing(current => {
    if (!current || to < 0 || to >= current.order.length) return current;
    const order = [...current.order];
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved);
    return { ...current, order };
  });
  const saveEdit = async () => {
    if (!editing || busy) return;
    setBusy(true);
    try {
      const result = await post(`/api/gardenbux/posts/${editing.postId}/edit`, { caption: editing.caption.slice(0, 500), order: editing.order.map(m => m.id) });
      trackGardenBux('edit save');
      replacePost(result.post);
      setEditing(null);
      setNotice(result.changed ? 'Saved.' : 'Nothing was changed.');
    } catch (problem) { setNotice((problem as Error).message); } finally { setBusy(false); }
  };
  const deleteOwn = async (item: Post) => {
    if (!window.confirm('Delete this post? Black tickets it already won stay yours.')) return;
    setBusy(true);
    try {
      await post(`/api/gardenbux/posts/${item.id}/delete`);
      trackGardenBux('delete own');
      setEditing(null);
      dropPost(item.id);
      setNotice('Your post was deleted.');
    } catch (problem) { setNotice((problem as Error).message); } finally { setBusy(false); }
  };

  // ----- 22.044 (Salem C): comments, like the MemeBox -----
  const setCount = (postId: number, count: number) => setFeed(current => current && { ...current, posts: current.posts.map(p => (p.id === postId ? { ...p, comment_count: count } : p)) });
  const openComments = async (item: Post) => {
    if (commentsFor === item.id) { setCommentsFor(null); return; }
    trackGardenBux('comments open');
    setEditing(null); setCommentsFor(item.id); setComments([]); setCommentText(''); setCommentPicture(null);
    try { const result = await call(`/api/gardenbux/posts/${item.id}/comments`); setComments(result.comments); setCount(item.id, result.comments.length); }
    catch (problem) { setNotice((problem as Error).message); }
  };
  const addComment = async (item: Post) => {
    const text = commentText.trim();
    if ((!text && !commentPicture) || busy) return;
    if (commentPicture && commentPicture.size > COMMENT_PICTURE_MAX_BYTES) { setNotice('Pictures can be up to 15 MB.'); return; }
    setBusy(true);
    try {
      let result;
      if (commentPicture) {
        // 22.046: with a picture the comment goes as a form (text in "body", the file in "picture").
        const form = new FormData();
        form.append('body', text.slice(0, 500));
        form.append('picture', commentPicture);
        result = await call(`/api/gardenbux/posts/${item.id}/comments`, { method: 'POST', body: form });
        trackGardenBux('comment picture');
      } else {
        result = await post(`/api/gardenbux/posts/${item.id}/comments`, { body: text.slice(0, 500) });
      }
      trackGardenBux('comment');
      setComments(result.comments); setCount(item.id, result.comments.length); setCommentText(''); setCommentPicture(null);
      if (commentPictureInput.current) commentPictureInput.current.value = '';
    } catch (problem) { setNotice((problem as Error).message); } finally { setBusy(false); }
  };
  const voteComment = async (comment: Comment, value: 1 | -1) => {
    try { const result = await post(`/api/gardenbux/comments/${comment.id}/vote`, { vote: value }); setComments(result.comments); }
    catch (problem) { setNotice((problem as Error).message); }
  };
  const deleteComment = async (comment: Comment, item: Post) => {
    if (!window.confirm('Delete this comment?')) return;
    try { const result = await post(`/api/gardenbux/comments/${comment.id}/delete`); setComments(result.comments); setCount(item.id, result.comments.length); }
    catch (problem) { setNotice((problem as Error).message); }
  };

  const me = feed?.me;
  return createPortal(
    <div className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-black/75 p-3" role="dialog" aria-modal="true" aria-label="TheGardenBux" data-gardenbux>
      {/* 22.042 (Salem): text at 14px (uhub-gardenbux-text14 in index.css), the title + caption centred, the bee stays top-left and the
          close X uses the green colours of the window (it was grey). */}
      <div className="uhub-gardenbux-text14 flex max-h-[92vh] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl border border-green-700/60 bg-[#06120a] text-white shadow-2xl">
        <header className="relative border-b border-green-900 px-14 py-3 text-center" data-gardenbux-header>
          <span aria-hidden className="absolute left-3 top-3 text-3xl leading-none" data-gardenbux-header-bee>🐝</span>
          <h2 className="text-2xl font-bold text-green-300">{feed?.title || 'TheGardenBux'}</h2>
          <p className="mx-auto mt-1 max-w-[30rem] text-base text-yellow-200">{feed?.caption || 'Share your Garden & Self: Gardening for upvotes! For every 10 upvotes? Win a BlackTicket for the MillionPixelBoard!'}</p>
          {/* 22.044 (Salem C): a bigger X in the window's green and yellow, 40px to tap, always above the title. */}
          <button type="button" onClick={close} aria-label="Close TheGardenBux" title="Close" data-gardenbux-close
            className="uhub-gardenbux-close absolute right-2 top-2 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-yellow-300 bg-gradient-to-b from-green-500 to-green-700 text-white shadow-lg hover:from-green-400 hover:to-green-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300"><X className="h-6 w-6" strokeWidth={3} /></button>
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
                {/* 22.044 (Salem F): ~~the browser's grey "Choose Files" box~~ is hidden; this green button opens it. */}
                <input ref={fileInput} type="file" multiple accept="image/jpeg,image/png,image/gif,video/mp4,video/quicktime,.jpg,.jpeg,.png,.gif,.mp4,.mov" className="sr-only" tabIndex={-1} aria-hidden="true"
                  onChange={event => { trackGardenBux('pick files'); const picked = Array.from(event.target.files || []); const tooBig = gardenBuxTooBig(picked); if (tooBig) { setNotice(tooBig); setFiles([]); event.target.value = ''; return; } setFiles(picked.slice(0, feed.maxFiles)); if (picked.length > feed.maxFiles) setNotice(`Only the first ${feed.maxFiles} files will be shared.`); }} />
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className="uhub-gardenbux-choose inline-flex items-center gap-2 rounded-lg border border-green-500 bg-gradient-to-b from-green-700 to-green-900 px-3 py-2 font-semibold text-yellow-100 shadow hover:from-green-600 hover:to-green-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300"
                    onClick={() => fileInput.current?.click()} data-gardenbux-choose><ImagePlus className="h-4 w-4" />Choose files</button>
                  {/* 22.058 (v3.7): in the app, straight from the phone's camera (added to the files already chosen). */}
                  <CameraButtons photo video tone="green" onFiles={picked => { trackGardenBux('camera'); const tooBig = gardenBuxTooBig(picked); if (tooBig) { setNotice(tooBig); return; } setFiles(current => { const all = [...current, ...picked]; if (all.length > feed.maxFiles) setNotice(`Only the first ${feed.maxFiles} files will be shared.`); return all.slice(0, feed.maxFiles); }); }} />
                  <span className="min-w-0 flex-1 truncate text-xs text-green-200" data-gardenbux-chosen>{files.length ? files.map(f => f.name).join(', ') : 'No files chosen yet'}</span>
                </div>
                <textarea value={caption} onChange={event => setCaption(event.target.value)} maxLength={500} rows={2} placeholder="Say something about your garden (optional)"
                  className="mt-2 w-full rounded border border-green-800 bg-black p-2 text-sm text-white focus:border-green-500 focus:outline-none" />
                <div className="mt-2 flex items-center gap-2">
                  <button type="button" className={`${button} border-green-600`} disabled={!files.length || busy} onClick={() => void share()}><Upload className="h-4 w-4" />{busy ? 'Sharing…' : `Share ${files.length ? `${files.length} file${files.length === 1 ? '' : 's'}` : ''}`}</button>
                  <span className="text-xs text-gray-400">Up to {feed.maxFiles} pictures or videos (JPG, PNG, GIF, MP4, MOV).</span>
                </div>
              </div>}
            {notice && <p role="status" className="mb-2 rounded border border-green-800 p-2 text-sm text-green-200">{notice}</p>}

            {/* ~~{me.admin && <div data-gardenbux-admin>…admin log, reports and bans…</div>}~~ (22.044, Salem D: now in Admin Hub → TheGardenBux) */}
            {current && (() => { const item = current; return <div key={item.id} className="rounded-xl border border-green-900 p-2" data-gardenbux-post={item.id}
              onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}>
                <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-gray-300">
                  <b className="text-white">{item.username}</b><span>{when(item.created_at)}</span>
                  <span className={`ml-auto font-bold ${item.score >= 10 ? 'text-yellow-300' : item.score < 0 ? 'text-red-300' : 'text-green-300'}`} data-gardenbux-score>{item.score > 0 ? '+' : ''}{item.score}</span>
                  {item.ticketsEarned > 0 && <span className="text-yellow-200">🎟️ {item.ticketsEarned}</span>}
                </div>
                {item.hidden && !shown.has(item.id) ? <HiddenByVotes up={item.upvotes + item.boost} down={item.downvotes} what="post" onShow={() => { trackGardenBux('show hidden'); setShown(current => new Set(current).add(item.id)); }} />
                  : editing?.postId === item.id ? <div className="space-y-2 rounded border border-green-700 p-2" data-gardenbux-edit>
                    <p className="font-semibold text-green-200">Edit your post</p>
                    <p className="text-xs text-gray-300">Order of your pictures and videos (first is shown first):</p>
                    <ol className="flex flex-wrap gap-2" data-gardenbux-edit-order>
                      {editing.order.map((m, position) => <li key={m.id} className="flex flex-col items-center gap-1 rounded border border-green-900 p-1" data-gardenbux-edit-item={m.id}>
                        {m.kind === 'video' ? <video src={m.url} muted playsInline preload="metadata" className="h-16 w-16 rounded bg-black object-cover" /> : <img src={m.display_url} alt="" className="h-16 w-16 rounded object-cover" />}
                        <span className="flex gap-1">
                          <button type="button" className={button} aria-label="Move earlier" disabled={position === 0} onClick={() => moveMedia(position, position - 1)}><ArrowUp className="h-3 w-3" /></button>
                          <button type="button" className={button} aria-label="Move later" disabled={position === editing.order.length - 1} onClick={() => moveMedia(position, position + 1)}><ArrowDown className="h-3 w-3" /></button>
                        </span>
                      </li>)}
                    </ol>
                    <textarea value={editing.caption} maxLength={500} rows={3} onChange={event => setEditing(current => current && { ...current, caption: event.target.value })}
                      placeholder="Description (up to 500 characters)" aria-label="Description" data-gardenbux-edit-description
                      className="w-full rounded border border-green-800 bg-black p-2 text-sm text-white focus:border-green-500 focus:outline-none" />
                    <p className="text-right text-xs text-gray-400">{editing.caption.length} / 500</p>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" className={`${button} border-green-500 text-green-100`} disabled={busy} onClick={() => void saveEdit()} data-gardenbux-edit-save>Save</button>
                      <button type="button" className={button} disabled={busy} onClick={() => setEditing(null)}>Cancel</button>
                      <button type="button" className={`${button} ml-auto border-red-700 text-red-300`} disabled={busy} onClick={() => void deleteOwn(item)} data-gardenbux-delete><Trash2 className="h-3 w-3" />Delete post</button>
                    </div>
                  </div>
                  : <>
                    {/* ~~{item.caption && <p>…</p>} above the pictures~~ (22.044, Salem C: the description goes below each post) */}
                    <div className={`grid gap-1 ${item.media.length > 1 ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-1'}`}>
                      {item.media.map(m => m.kind === 'video'
                        ? <video key={m.url} src={m.url} controls playsInline preload="metadata" className="max-h-80 w-full rounded bg-black" onPlay={() => { setPlaying(true); trackGardenBux('play video'); }} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
                        : <a key={m.url} href={m.url} target="_blank" rel="noopener noreferrer" onClick={() => trackGardenBux('open picture')}><img src={m.display_url} alt="" loading="lazy" className="max-h-80 w-full rounded object-cover" /></a>)}
                    </div>
                    {item.caption && <p className="mt-1 whitespace-pre-wrap break-words text-sm" data-gardenbux-description>{item.caption}</p>}
                  </>}
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <GreenThumbs up={item.upvotes} down={item.downvotes} myVote={item.myVote} signedIn={!me.banned} onVote={value => void vote(item, value)} />
                  {item.boost > 0 && <span className="text-xs text-yellow-200">+{item.boost} from the unionHouse</span>}
                  <button type="button" className={button} onClick={() => void openComments(item)} aria-expanded={commentsFor === item.id} data-gardenbux-comments-button><MessageCircle className="h-3 w-3" />Comments ({item.comment_count})</button>
                  {!item.mine && <button type="button" className={button} onClick={() => void report(item)}><Flag className="h-3 w-3" />Report</button>}
                  {item.mine && editing?.postId !== item.id && <button type="button" className={`${button} border-green-600`} onClick={() => startEdit(item)} data-gardenbux-edit-button><Pencil className="h-3 w-3" />Edit</button>}
                  {/* ~~{me.admin && <span>+10 · Remove · Ban · PermaBan</span>}~~ (22.044, Salem D: in Admin Hub → TheGardenBux) */}
                </div>
                {commentsFor === item.id && <div className="mt-2 space-y-2 rounded border border-green-900 p-2" data-gardenbux-comments>
                  {!comments.length && <p className="text-xs text-gray-400">No comments yet.</p>}
                  {comments.map(c => <div key={c.id} className="text-sm" data-gardenbux-comment={c.id}>
                    <div className="flex items-center gap-2 text-xs text-gray-400"><b className="text-white">{c.username || 'Member'}</b><span>{when(c.created_at)}</span>
                      {c.canDelete && <button type="button" className={`${button} ml-auto px-1 py-0`} aria-label="Delete comment" onClick={() => void deleteComment(c, item)}><Trash2 className="h-3 w-3" /></button>}
                    </div>
                    {c.hidden && !shownComments.has(c.id) ? <HiddenByVotes up={c.upvotes} down={c.downvotes} what="comment" onShow={() => setShownComments(current => new Set(current).add(c.id))} />
                      : <>
                        {c.body && <p className="whitespace-pre-wrap break-words">{c.body}</p>}
                        {/* 22.046: the comment's picture (small WebP copy on screen; a tap opens the original, like the post's pictures) */}
                        {c.picture_url && <a href={c.picture_url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block" data-gardenbux-comment-picture>
                          <img src={c.picture_display_url || c.picture_url} alt="" loading="lazy" className="max-h-48 max-w-full rounded object-contain" /></a>}
                      </>}
                    <GreenThumbs up={c.upvotes} down={c.downvotes} myVote={c.myVote} signedIn={!me.banned} size={14} onVote={value => void voteComment(c, value)} />
                  </div>)}
                  {!me.banned && <div className="space-y-1">
                    <div className="flex gap-2">
                      <textarea value={commentText} maxLength={500} rows={2} onChange={event => setCommentText(event.target.value)} placeholder="Write a comment (up to 500 characters)" aria-label="Write a comment"
                        className="min-w-0 flex-1 rounded border border-green-800 bg-black p-2 text-sm text-white focus:border-green-500 focus:outline-none" data-gardenbux-comment-box />
                      <div className="flex flex-col justify-end gap-1">
                        {/* 22.046 (Salem): add one picture to the comment, in the window's green like Choose files */}
                        <input ref={commentPictureInput} type="file" accept={COMMENT_PICTURE_ACCEPT} className="sr-only" tabIndex={-1} aria-hidden="true"
                          onChange={event => setCommentPicture(event.target.files?.[0] || null)} data-gardenbux-comment-picture-input />
                        <button type="button" className="uhub-gardenbux-choose inline-flex items-center gap-1 rounded-lg border border-green-500 bg-gradient-to-b from-green-700 to-green-900 px-2 py-1 text-xs font-semibold text-yellow-100 shadow hover:from-green-600 hover:to-green-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-yellow-300" onClick={() => commentPictureInput.current?.click()}
                          aria-label="Add a picture to the comment" data-gardenbux-comment-add-picture><ImagePlus className="h-3 w-3" />Picture</button>
                        <button type="button" className={`${button} border-green-500`} disabled={busy || (!commentText.trim() && !commentPicture)} onClick={() => void addComment(item)} data-gardenbux-comment-send>Post</button>
                      </div>
                    </div>
                    {commentPicture && <div className="flex items-center gap-2 text-xs text-gray-300" data-gardenbux-comment-picture-chosen>
                      <span className="truncate">{commentPicture.name}</span>
                      <button type="button" className={`${button} px-1 py-0`} aria-label="Remove the picture" onClick={() => { setCommentPicture(null); if (commentPictureInput.current) commentPictureInput.current.value = ''; }}><X className="h-3 w-3" /></button>
                    </div>}
                  </div>}
                </div>}
                {/* ~~{item.edited && <p className="mt-1 text-right …">Edited</p>}~~ (22.052: Edited now sits beside Share in the same row) */}
                {/* 22.052 (Salem): Share, at the very bottom right of every post; its link opens this exact post (?uhubgarden=<id>). */}
                <div className="mt-1 flex items-center justify-end gap-2" data-gardenbux-share-row>
                  {item.edited && <span className="text-xs text-gray-400" data-gardenbux-edited>Edited</span>}
                  <button type="button" className={`${button} border-green-600 text-green-100`} aria-label="Share this TheGardenBux post" title="Share this post" data-gardenbux-share={item.id}
                    onClick={async () => { trackGardenBux('share link'); const text = shareResultText(await sharePost('garden', item.id, item.caption)); if (text) setNotice(text); }}><Share2 className="h-3 w-3" />Share</button>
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
    </div>,
    uhubPortalRoot(), // 22.044 (Salem C): over the whole screen, so the X top right is always in view
  );
}
