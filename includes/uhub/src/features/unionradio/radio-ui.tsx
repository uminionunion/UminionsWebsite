// UnionRadio pieces shared by the UnionRadio screen, the Home window and profiles (README 13.053).
// 13.054: original UnionRadio emojis (RadioIcon, files in public/EmojisForUminionWebsite, GreenEmoji014–037 + Salem's
// 002/003/004/010/011), Report (sends the episode + broadcast ID numbers to the admins; never shown to the public),
// the profile showcase (Top 3 + favorites, newest first, only when the member switches it on) with its preview window.
import { nativeShare } from '../../lib/native-app'; // 22.058
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { uhubPortalRoot } from '../../lib/uhub-portal';
import { createPortal } from 'react-dom';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/useAuth';
import {
  formatAirTime, formatLength, patchRadioEpisode, playReplay, listenLive, getRadioState, setRadioReminders, pauseForPreview, resumeAfterPreview,
  isHiddenEpisode, netDislikes, playPicked, useRadio, type RadioEpisode,
} from '../../lib/radio-engine';

export async function radioApi<T = any>(url: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const response = await fetch(url, {
    credentials: 'include',
    ...rest,
    ...(json !== undefined ? { body: JSON.stringify(json), headers: { 'Content-Type': 'application/json', ...(rest.headers || {}) } } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status})`);
  return data as T;
}

export const coverOf = (episode: Pick<RadioEpisode, 'cover' | 'host_picture_url'>) => episode.cover || episode.host_picture_url || '';

// ---------------------------------------------------------------- 13.054: UnionRadio's own emojis
// Salem (question R): original emojis instead of the usual ones. Each area has its own file in the emoji folder; to use
// your own art, replace the file with one of the SAME name (or tell the developer the new name). Written out in full
// so the build adds ?v=<fingerprint> (a replaced file gets a new address, browsers fetch it at once).
export const RADIO_ICONS = {
  listen: '/EmojisForUminionWebsite/GreenEmoji014RadioListen.svg',
  pause: '/EmojisForUminionWebsite/GreenEmoji015RadioPause.svg',
  stop: '/EmojisForUminionWebsite/GreenEmoji016RadioStop.svg',
  rewind: '/EmojisForUminionWebsite/GreenEmoji017RadioRewind10.svg',
  restart: '/EmojisForUminionWebsite/GreenEmoji018RadioRestart.svg',
  live: '/EmojisForUminionWebsite/GreenEmoji019RadioGoLive.svg',
  remind: '/EmojisForUminionWebsite/GreenEmoji020RadioRemind.svg',
  reminding: '/EmojisForUminionWebsite/GreenEmoji021RadioReminding.svg',
  star: '/EmojisForUminionWebsite/GreenEmoji022RadioFavoriteEpisode.svg',
  heart: '/EmojisForUminionWebsite/GreenEmoji023RadioFavoriteBroadcast.svg',
  follow: '/EmojisForUminionWebsite/GreenEmoji024RadioFollow.svg',
  record: '/EmojisForUminionWebsite/GreenEmoji025RadioRecord.svg',
  lock: '/EmojisForUminionWebsite/GreenEmoji026RadioLockTalk.svg',
  unlock: '/EmojisForUminionWebsite/GreenEmoji027RadioUnlockTalk.svg',
  report: '/EmojisForUminionWebsite/GreenEmoji028RadioReport.svg',
  search: '/EmojisForUminionWebsite/GreenEmoji029RadioSearch.svg',
  tag: '/EmojisForUminionWebsite/GreenEmoji030RadioTagStation.svg',
  website: '/EmojisForUminionWebsite/GreenEmoji031RadioWebsite.svg',
  volume: '/EmojisForUminionWebsite/GreenEmoji032RadioVolume.svg',
  talk: '/EmojisForUminionWebsite/GreenEmoji033RadioTalk.svg',
  radio: '/EmojisForUminionWebsite/GreenEmoji034RadioSet.svg',
  top3: '/EmojisForUminionWebsite/GreenEmoji035RadioTop3.svg',
  show: '/EmojisForUminionWebsite/GreenEmoji036RadioShowOnProfile.svg',
  fresh: '/EmojisForUminionWebsite/GreenEmoji037RadioNewChannel.svg',
  // 13.056: My Broadcasts tab, List / Tile mode, share link (README 13.056)
  mine: '/EmojisForUminionWebsite/GreenEmoji038RadioMyBroadcasts.svg',
  list: '/EmojisForUminionWebsite/GreenEmoji039RadioListMode.svg',
  tiles: '/EmojisForUminionWebsite/GreenEmoji040RadioTileMode.svg',
  shareLink: '/EmojisForUminionWebsite/GreenEmoji041RadioShareLink.svg',
  // 13.058 (Salem Q, N): Schedule tab = green calendar, Favorites tab = three green stars, "Edit Br. & Ep. Imagery" = easel
  calendar: '/EmojisForUminionWebsite/GreenEmoji042RadioCalendar.svg',
  stars3: '/EmojisForUminionWebsite/GreenEmoji043RadioThreeStars.svg',
  easel: '/EmojisForUminionWebsite/GreenEmoji044RadioEasel.svg',
  up: '/EmojisForUminionWebsite/GreenEmoji002ThumbsUp.webp',
  down: '/EmojisForUminionWebsite/GreenEmoji003ThumbsDown.webp',
  comments: '/EmojisForUminionWebsite/GreenEmoji004CommentOrChat.webp',
  upload: '/EmojisForUminionWebsite/GreenEmoji010UploadIcon.webp',
  share: '/EmojisForUminionWebsite/GreenEmoji011BroadCastMegaphone.webp',
  next: '/EmojisForUminionWebsite/GreenEmoji012ArrowNextPagePost.webp',
  previous: '/EmojisForUminionWebsite/GreenEmoji013ArrowPreviousPagePost.webp',
} as const;
export type RadioIconName = keyof typeof RADIO_ICONS;

/** `off` = a switch that is not on yet (shown faded), so on/off never depends on colour alone (the words say it too). */
export function RadioIcon({ name, size = 16, off = false, className = '' }: { name: RadioIconName; size?: number; off?: boolean; className?: string }) {
  return <img src={RADIO_ICONS[name]} alt="" aria-hidden width={size} height={size} draggable={false} loading="lazy"
    className={`inline-block flex-none select-none object-contain ${off ? 'opacity-45 grayscale-[60%]' : ''} ${className}`} style={{ width: size, height: size }} />;
}

// bg-transparent on every button: the page's own button style is white and would hide the text (same leak family as Quest 89).
/**
 * 13.054 (Salem's question P): the uHub's Tailwind classes only work inside ".uhub-root" (tailwind.config "important").
 * Things portaled straight to <body> (the radio mini bar, the Top 3 preview window) got the browser's grey default buttons.
 * They go into this body-level box instead: it carries "uhub-root dark" but takes no space (display: contents).
 */
// 13.055: the box moved to lib/uhub-portal.ts (popovers use it too); same element, same id.
export const radioPortalRoot = uhubPortalRoot;

export const pill = 'inline-flex items-center gap-1 rounded border border-gray-700 bg-transparent px-2 py-1 text-xs text-gray-100 hover:bg-gray-800 disabled:opacity-50';

/** One episode, with everything a listener can do to it. `live` = it is on air now (Listen instead of Replay). */
export function RadioEpisodeCard({ episode: given, live, channelNumber, onReplay, onChange, compact = false }: {
  episode: RadioEpisode;
  live?: boolean;
  channelNumber?: number;
  onReplay?: () => void;
  onChange?: (patch: Partial<RadioEpisode>) => void;
  compact?: boolean;
}) {
  const { user } = useAuth();
  // 13.056 (Salem E): 👍 / 👎 open up only after you listened (this browser played it); star, heart and comments don't need it.
  const heard = useRadio().heard.includes(given.id);
  // Votes, stars, hearts and bells change here at once, whichever list the card is in (cleared when a fresh copy arrives).
  const [patch, setPatch] = useState<Partial<RadioEpisode>>({});
  useEffect(() => setPatch({}), [given]);
  const episode = { ...given, ...patch };
  const [showComments, setShowComments] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const upcoming = !!episode.scheduled_at && Date.parse(episode.scheduled_at) > Date.now();
  const aired = !upcoming && !live;

  const apply = (change: Partial<RadioEpisode>) => { setPatch(p => ({ ...p, ...change })); patchRadioEpisode(episode.id, change); onChange?.(change); };
  const act = async (fn: () => Promise<void>) => {
    if (!user) { setNote('Log in to do that.'); return; }
    setBusy(true);
    setNote('');
    try { await fn(); } catch (error) { setNote(error instanceof Error ? error.message : 'That did not work.'); } finally { setBusy(false); }
  };
  // 13.055: the server answers with your vote and, at 30 more 👎 than 👍, that the episode was deleted.
  const vote = (direction: 'upvote' | 'downvote') => act(async () => {
    const result = await radioApi<{ upvotes: number; downvotes: number; myVote: number; deleted?: boolean }>(`/api/episodes/${episode.id}/${direction}`, { method: 'POST' });
    apply({ upvotes: result.upvotes, downvotes: result.downvotes, myVote: result.myVote });
    if (result.deleted) setNote('Listeners removed this one (30 more 👎 than 👍).');
  });
  const favoriteEpisode = () => act(async () => {
    const { isFavorited } = await radioApi(`/api/episodes/${episode.id}/favorite`, { method: 'POST' });
    apply({ isFavorited });
  });
  const favoriteBroadcast = () => act(async () => {
    const { isFavorited, favoriteCount } = await radioApi(`/api/unionradio/broadcasts/${episode.broadcast_id}/favorite`, { method: 'POST' });
    apply({ broadcastFavorited: isFavorited, broadcastFavoriteCount: favoriteCount });
  });
  // 13.059 (Salem B.2.2): follow a show (umiMail about new episodes) or one episode (umiMail about comments + changes).
  const followShow = () => act(async () => {
    const { following } = await radioApi<{ following: boolean }>(`/api/unionradio/broadcasts/${episode.broadcast_id}/follow`, { method: 'POST' });
    apply({ showFollowed: following });
    setNote(following ? 'Following: you get an umiMail when it has a new episode.' : 'No longer following this show.');
  });
  const followEpisode = () => act(async () => {
    const { following } = await radioApi<{ following: boolean }>(`/api/unionradio/episodes/${episode.id}/follow`, { method: 'POST' });
    apply({ episodeFollowed: following });
    setNote(following ? 'Following this episode: you get an umiMail about new comments and changes.' : 'No longer following this episode.');
  });
  const remind = () => act(async () => {
    const { reminded } = await radioApi(`/api/unionradio/episodes/${episode.id}/remind`, { method: 'POST' });
    apply({ reminded });
    const others = getRadioState().reminders.filter(r => r.episode_id !== episode.id);
    setRadioReminders(reminded ? [...others, { episode_id: episode.id, scheduled_at: episode.scheduled_at!, name: episode.name }] : others);
    setNote(reminded ? 'We will switch you to its channel when it starts (while you are on the site).' : 'Reminder removed.');
  });

  const picture = coverOf(episode);
  return (
    <article className="rounded border border-gray-700 bg-gray-950/70 p-3 text-white" data-radio-episode={episode.id}>
      <div className="flex gap-3">
        {picture ? <img src={picture} alt="" className={`${compact ? 'h-12 w-12' : 'h-16 w-16'} flex-none rounded object-cover`} loading="lazy" />
          : <div className={`${compact ? 'h-12 w-12' : 'h-16 w-16'} flex flex-none items-center justify-center rounded bg-green-950/60`} aria-hidden>
              <RadioIcon name={episode.kind === 'talk' ? 'talk' : 'radio'} size={compact ? 30 : 40} />
            </div>}
        <div className="min-w-0 flex-1">
          <p className="text-xs text-orange-300">
            {/* 13.059 (Salem B.2.8): the real names; ~~'Talk'~~ (out of date) */}
            {channelNumber ? `CHANNEL ${channelNumber} · ` : ''}{episode.kind === 'talk' ? 'Share-A-Thought' : episode.kind === 'golive' ? 'Go-Live!' : `${episode.kind === 'tv' ? 'unionTV#15 · ' : ''}${episode.broadcast_name || 'Broadcast'}`}
            {Number(episode.is_adult) === 1 && <span className="ml-1 rounded bg-white px-1 font-black text-black" title="18+" data-radio-adult>18+</span>}
          </p>
          <h4 className="truncate font-bold leading-tight">{episode.name}</h4>
          <FrontPageStamp episode={episode} className="text-xs text-gray-300" />
          {isHiddenEpisode(episode) && <p className="text-xs text-yellow-300" data-radio-hidden-note>Hidden by listeners ({netDislikes(episode)} more 👎 than 👍): it plays only when you choose "Play anyway".</p>}
          <p className="truncate text-xs text-gray-300">
            by {episode.host_username || 'a member'}{episode.anonymous_admin_view ? <span className="text-yellow-300" title="Only admins see this"> (admin view: {episode.anonymous_admin_view})</span> : null} · {upcoming ? 'airs' : live ? 'on air since' : 'aired'} {formatAirTime(episode.scheduled_at)} · {formatLength(episode.duration_seconds)}
          </p>
          {!compact && episode.description && <p className="mt-1 line-clamp-2 text-xs text-gray-400">{episode.description}</p>}
          {!compact && episode.tags && <p className="mt-1 text-xs text-cyan-300">{episode.tags.split(',').map(t => `#${t.trim()}`).join(' ')}</p>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1">
        {live && <button type="button" className={`${pill} border-orange-500 text-orange-200`} onClick={() => listenLive(episode.kind === 'talk' ? 'talk' : episode.id)}><RadioIcon name="listen" /> Listen</button>}
        {aired && episode.media_url && <button type="button" className={pill} onClick={onReplay || (() => playReplay([episode], 0, 'Replay'))}><RadioIcon name="listen" /> Replay</button>}
        {upcoming && <button type="button" className={pill} disabled={busy} onClick={remind} aria-pressed={episode.reminded} title="Remind me: switch me to its channel when it starts">
          <RadioIcon name={episode.reminded ? 'reminding' : 'remind'} /> {episode.reminded ? 'Reminding' : 'Remind'}
        </button>}
        {!upcoming && <>
          <button type="button" className={pill} disabled={busy || (!heard && !episode.myVote)} onClick={() => vote('upvote')} aria-pressed={episode.myVote === 1} aria-label={`Upvote (${episode.upvotes})`} title={heard || episode.myVote ? 'Upvote' : 'Listen to it first, then you can vote'} data-radio-vote="up"><RadioIcon name="up" off={episode.myVote !== 1} /> {episode.upvotes}</button>
          <button type="button" className={pill} disabled={busy || (!heard && !episode.myVote)} onClick={() => vote('downvote')} aria-pressed={episode.myVote === -1} aria-label={`Downvote (${episode.downvotes})`} title={heard || episode.myVote ? 'Downvote' : 'Listen to it first, then you can vote'} data-radio-vote="down"><RadioIcon name="down" off={episode.myVote !== -1} /> {episode.downvotes}</button>
        </>}
        <button type="button" className={pill} disabled={busy} onClick={favoriteEpisode} aria-pressed={episode.isFavorited} title="Favorite this episode">
          <RadioIcon name="star" off={!episode.isFavorited} /> {episode.isFavorited ? 'Episode ✓' : 'Episode'}
        </button>
        {episode.kind !== 'talk' && episode.broadcast_id > 0 && <button type="button" className={pill} disabled={busy} onClick={favoriteBroadcast} aria-pressed={episode.broadcastFavorited} title="Favorite the whole broadcast (more favorites = a lower channel number)">
          <RadioIcon name="heart" off={!episode.broadcastFavorited} /> {episode.broadcastFavorited ? 'Broadcast ✓' : 'Broadcast'} {episode.broadcastFavoriteCount || ''}
        </button>}
        {user?.id !== episode.user_id && !episode.is_anonymous && episode.user_id > 0 && <FollowHeart hostId={episode.user_id} following={episode.hostFollowed} small onChange={following => apply({ hostFollowed: following })} />}
        {user && episode.kind !== 'talk' && episode.kind !== 'golive' && episode.broadcast_id > 0 && <button type="button" className={pill} disabled={busy} onClick={followShow} aria-pressed={!!episode.showFollowed} data-radio-follow-show
          title="Follow this show: an umiMail when it has a new episode">{episode.showFollowed ? '🔔 Following show' : '🔔 Follow show'}</button>}
        {user && !upcoming && <button type="button" className={pill} disabled={busy} onClick={followEpisode} aria-pressed={!!episode.episodeFollowed} data-radio-follow-episode
          title="Follow this episode: an umiMail about new comments and changes">{episode.episodeFollowed ? '🔔 Following' : '🔔 Follow'}</button>}
        {!upcoming && <button type="button" className={pill} onClick={() => setShowComments(v => !v)} aria-expanded={showComments}><RadioIcon name="comments" /> Comments</button>}
        {episode.website && <a className={pill} href={episode.website} target="_blank" rel="noopener noreferrer"><RadioIcon name="website" /> Website</a>}
        <ShareRadioButton kind="episode" id={episode.id} name={episode.name} onDone={setNote} />
        {episode.kind !== 'talk' && episode.broadcast_id > 0 && <ShareRadioButton kind="broadcast" id={episode.broadcast_id} name={episode.broadcast_name || 'Broadcast'} onDone={setNote} />}
        {user && user.id !== episode.user_id && <button type="button" className={`${pill} ml-auto`} onClick={() => setReporting(v => !v)} aria-expanded={reporting} data-radio-report-open><RadioIcon name="report" /> Report</button>}
      </div>
      {note && <p className="mt-1 text-xs text-yellow-200" role="status">{note}</p>}
      {reporting && <ReportForm episodeId={episode.id} broadcastId={episode.kind !== 'talk' && episode.broadcast_id > 0 ? episode.broadcast_id : undefined} onDone={message => { setReporting(false); setNote(message); }} />}
      {showComments && <RadioComments episodeId={episode.id} />}
    </article>
  );
}

/**
 * 13.054 (Salem, question M): a report always carries the episode's and broadcast's ID numbers (the server adds them),
 * so admins can find or delete it by number in Traffic → UnionRadio. The numbers are never shown to members.
 */
function ReportForm({ episodeId, broadcastId, onDone }: { episodeId?: number; broadcastId?: number; onDone: (message: string) => void }) {
  const [reason, setReason] = useState('');
  // 13.055 (Salem): broadcasts are reportable too: "this episode" or "the whole broadcast".
  const [whole, setWhole] = useState(!episodeId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await radioApi<{ already?: boolean }>('/api/unionradio/report', { method: 'POST', json: whole ? { broadcastId, reason } : { episodeId, reason } });
      onDone(result.already ? 'You already reported this; the admins have it.' : 'Thank you. The admins have your report.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The report could not be sent.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={send} className="mt-2 grid gap-1 rounded border border-red-900/70 p-2" data-radio-report-form>
      <span className="text-xs font-semibold text-red-200">What is wrong with it?</span>
      {episodeId && broadcastId ? <span className="flex flex-wrap gap-3 text-xs">
        <label className="flex items-center gap-1"><input type="radio" checked={!whole} onChange={() => setWhole(false)} /> This episode</label>
        <label className="flex items-center gap-1"><input type="radio" checked={whole} onChange={() => setWhole(true)} data-radio-report-broadcast /> The whole broadcast</label>
      </span> : null}
      <textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={500} rows={2} required minLength={3} aria-label="What is wrong with it"
        className="w-full rounded border border-gray-700 bg-black p-1 text-xs text-white" placeholder="For example: hateful, spam, someone's private details…" />
      {error && <p className="text-xs text-red-300" role="alert">{error}</p>}
      <div className="flex gap-1">
        <Button type="submit" size="sm" disabled={busy || reason.trim().length < 3} className="h-7 bg-red-700 text-xs text-white hover:bg-red-600">{busy ? 'Sending…' : 'Send report'}</Button>
        <button type="button" className={pill} onClick={() => onDone('')}>Cancel</button>
      </div>
    </form>
  );
}

/**
 * 13.055 (Salem, question N): on someone else's profile their episodes can be liked, disliked or reported (never deleted:
 * only the owner, from their own profile, or an admin by ID number in Traffic → UnionRadio can delete).
 */
export function EpisodeQuickActions({ episodeId, broadcastId, upvotes, downvotes, ownerId }: { episodeId: number; broadcastId?: number; upvotes?: number; downvotes?: number; ownerId?: number }) {
  const { user } = useAuth();
  const [counts, setCounts] = useState({ up: upvotes || 0, down: downvotes || 0, mine: 0 });
  const [reporting, setReporting] = useState(false);
  const [note, setNote] = useState('');
  if (user && ownerId === user.id) return null;
  const vote = async (direction: 1 | -1) => {
    if (!user) { setNote('Log in to like or dislike.'); return; }
    try {
      const result = await radioApi<{ upvotes: number; downvotes: number; myVote: number; deleted?: boolean }>(`/api/episodes/${episodeId}/${direction === 1 ? 'upvote' : 'downvote'}`, { method: 'POST' });
      setCounts({ up: result.upvotes, down: result.downvotes, mine: result.myVote });
      if (result.deleted) setNote('Listeners removed this one (30 more 👎 than 👍).');
    } catch (e) { setNote(e instanceof Error ? e.message : 'That did not work.'); }
  };
  const iconButton = 'inline-flex items-center gap-0.5 rounded border-0 bg-transparent px-1 text-xs text-gray-200 hover:bg-gray-800 disabled:opacity-50';
  return <span className="inline-flex flex-wrap items-center gap-1" data-episode-quick-actions={episodeId}>
    <button type="button" className={iconButton} disabled={!user} onClick={() => void vote(1)} aria-pressed={counts.mine === 1} aria-label={`Like (${counts.up})`}><RadioIcon name="up" size={14} off={counts.mine !== 1} />{counts.up}</button>
    <button type="button" className={iconButton} disabled={!user} onClick={() => void vote(-1)} aria-pressed={counts.mine === -1} aria-label={`Dislike (${counts.down})`}><RadioIcon name="down" size={14} off={counts.mine !== -1} />{counts.down}</button>
    {user && <button type="button" className={iconButton} onClick={() => setReporting(v => !v)} aria-expanded={reporting}><RadioIcon name="report" size={14} />Report</button>}
    {note && <span className="text-[11px] text-yellow-200" role="status">{note}</span>}
    {reporting && <span className="block w-full"><ReportForm episodeId={episodeId} broadcastId={broadcastId} onDone={message => { setReporting(false); setNote(message); }} /></span>}
  </span>;
}

/** Follow a broadcaster: their newest episodes go first on your Favorites shelf, and their show is your default channel. */
export function FollowHeart({ hostId, following, onChange, small = false }: { hostId: number; following: boolean; onChange?: (following: boolean) => void; small?: boolean }) {
  const { user } = useAuth();
  const [on, setOn] = useState(following);
  const [busy, setBusy] = useState(false);
  useEffect(() => setOn(following), [following]);
  if (!user || user.id === hostId) return null;
  const toggle = async () => {
    setBusy(true);
    try {
      const { following: next } = await radioApi(`/api/unionradio/hosts/${hostId}/follow`, { method: 'POST' });
      setOn(next);
      onChange?.(next);
    } catch { /* stays as it was */ } finally { setBusy(false); }
  };
  return (
    <button type="button" className={small ? pill : 'inline-flex w-full items-center gap-2 rounded border border-gray-700 bg-transparent px-3 py-2 text-sm text-white hover:bg-gray-800'}
      onClick={toggle} disabled={busy} aria-pressed={on} title={on ? 'Following this broadcaster (click to stop)' : 'Follow this broadcaster'}>
      <RadioIcon name="follow" size={small ? 16 : 20} off={!on} /> {on ? 'Following' : 'Follow'}{small ? '' : ' broadcaster'}
    </button>
  );
}

function RadioComments({ episodeId }: { episodeId: number }) {
  const { user } = useAuth();
  const [comments, setComments] = useState<{ id: number; content: string; created_at: string; user_id: number | null }[]>([]);
  const [text, setText] = useState('');
  const load = useCallback(() => radioApi(`/api/episodes/${episodeId}/comments`).then(setComments).catch(() => setComments([])), [episodeId]);
  useEffect(() => { void load(); }, [load]);
  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    await radioApi(`/api/episodes/${episodeId}/comments`, { method: 'POST', json: { content: text.trim() } }).catch(() => undefined);
    setText('');
    void load();
  };
  return (
    <div className="mt-2 rounded border border-gray-800 p-2">
      {comments.length ? comments.map(c => (
        <p key={c.id} className="border-b border-gray-800 py-1 text-xs text-gray-200 last:border-0">{c.content} <span className="text-gray-500">· {formatAirTime(c.created_at)}</span></p>
      )) : <p className="text-xs text-gray-400">No comments yet.</p>}
      {user && <form onSubmit={send} className="mt-2 flex gap-1">
        <input value={text} onChange={e => setText(e.target.value)} maxLength={1000} placeholder="Add a comment" aria-label="Add a comment"
          className="min-w-0 flex-1 rounded border border-gray-700 bg-black px-2 py-1 text-xs text-white" />
        <Button type="submit" size="sm" className="uhub-orange-shine h-7 bg-orange-600 text-xs hover:bg-orange-700">Send</Button>
      </form>}
    </div>
  );
}

interface ShowcaseBroadcast { id: number; name: string; cover_image_url: string | null; user_id: number; host_username: string | null; favoriteCount: number; latest?: RadioEpisode | null }
interface FavoritesData {
  showOnProfile: boolean;
  topPicks: { slot: number; episode_id: number | null; broadcast_id: number | null }[];
  follows: { id: number; username: string; profile_image_url: string | null }[];
  broadcasts: ShowcaseBroadcast[];
  shelf: RadioEpisode[];
  episodes: RadioEpisode[];
  /** 13.056 (Salem MM): favorites that were deleted (listeners' 30 👎 or an admin): shown as "This has been deleted". */
  deletedEpisodes?: { episodeId: number; name: string; deletedAt: string | null }[];
}

/** The Favorites shelf: followed broadcasters' and favorite broadcasts' newest episodes, favorite episodes, who you follow. */
export function RadioFavorites({ compact = false }: { compact?: boolean }) {
  const { user } = useAuth();
  const [data, setData] = useState<FavoritesData | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    if (!user) return;
    radioApi<FavoritesData>('/api/unionradio/favorites').then(setData).catch(e => setError(e.message));
  }, [user]);
  useEffect(() => { load(); }, [load]);
  if (!user) return <p className="text-sm text-gray-400">Log in to keep favorite broadcasts and episodes.</p>;
  if (error) return <p className="text-sm text-red-300">{error}</p>;
  if (!data) return <div className="uhub-skeleton h-24 w-full rounded" role="status" aria-label="Loading favorites" />;
  const shelf = data.shelf.filter(e => e.scheduled_at && Date.parse(e.scheduled_at) <= Date.now());
  const comingUp = data.shelf.filter(e => e.scheduled_at && Date.parse(e.scheduled_at) > Date.now());
  const nothing = !data.follows.length && !data.broadcasts.length && !data.episodes.length && !data.deletedEpisodes?.length;
  return (
    <div className="space-y-4 text-white" data-radio-favorites>
      {!compact && <ShowcaseSettings data={data} onSaved={load} />}
      {nothing && <p className="flex flex-wrap items-center gap-1 text-sm text-gray-300">No favorites yet. In UnionRadio, tap <RadioIcon name="heart" /> Broadcast, <RadioIcon name="star" /> Episode or <RadioIcon name="follow" /> Follow on anything you like.</p>}
      {!!comingUp.length && <section>
        <h4 className="mb-2 text-sm font-bold text-yellow-200">Coming up from your favorites</h4>
        <EpisodeCollection episodes={comingUp.slice(0, compact ? 3 : 10)} compact={compact} />
      </section>}
      {!!shelf.length && <section>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-orange-200">Newest from who you follow + favorite broadcasts</h4>
          <button type="button" className={pill} onClick={() => playReplay(shelf, 0, 'Favorites shelf')}><RadioIcon name="listen" /> Play all</button>
        </div>
        <EpisodeCollection episodes={shelf.slice(0, compact ? 4 : 20)} compact={compact} onReplay={i => playReplay(shelf, i, 'Favorites shelf')} />
      </section>}
      {!!data.broadcasts.length && <section>
        <h4 className="mb-2 text-sm font-bold text-red-200">Favorite broadcasts</h4>
        <ul className="grid gap-1 text-sm">{data.broadcasts.map(b => (
          <li key={b.id} className="flex items-center gap-2 rounded border border-gray-800 px-2 py-1">
            {b.cover_image_url ? <img src={b.cover_image_url} alt="" className="h-7 w-7 rounded object-cover" /> : <RadioIcon name="radio" size={26} />}
            <span className="min-w-0 flex-1 truncate">{b.name} <span className="text-gray-400">· {b.host_username} · {b.favoriteCount} favorite{b.favoriteCount === 1 ? '' : 's'}</span></span>
            <button type="button" className={pill} onClick={() => radioApi(`/api/unionradio/broadcasts/${b.id}/favorite`, { method: 'POST' }).then(load)}>Remove</button>
          </li>
        ))}</ul>
      </section>}
      {!!data.episodes.length && <section>
        <h4 className="mb-2 text-sm font-bold text-yellow-200">Favorite episodes</h4>
        <EpisodeCollection episodes={data.episodes.slice(0, compact ? 4 : 50)} compact={compact} onChange={(_e, p) => { if (p.isFavorited === false) load(); }} />
      </section>}
      {!!data.deletedEpisodes?.length && <section data-radio-deleted-favorites>
        <h4 className="mb-2 text-sm font-bold text-gray-300">Favorites that were removed</h4>
        <ul className="grid gap-1 text-sm">{data.deletedEpisodes.map(d => (
          <li key={d.episodeId} className="rounded border border-gray-800 px-2 py-1 text-gray-300">"{d.name}" · <span className="text-yellow-200">This has been deleted.</span></li>
        ))}</ul>
      </section>}
      {!!data.follows.length && <section>
        <h4 className="mb-2 text-sm font-bold text-pink-200">Broadcasters you follow</h4>
        <ul className="flex flex-wrap gap-2">{data.follows.map(f => (
          <li key={f.id} className="flex items-center gap-1 rounded border border-gray-800 px-2 py-1 text-sm">
            {f.username} <FollowHeart hostId={f.id} following small onChange={load} />
          </li>
        ))}</ul>
      </section>}
    </div>
  );
}

// ---------------------------------------------------------------- 13.054: profile showcase (question N)

type TopPick = { type: 'episode' | 'broadcast'; id: number };
const pickKey = (p: TopPick | null) => (p ? `${p.type}:${p.id}` : '');

/**
 * Your settings (Favorites tab + your own profile in Edit mode): show your favorites on your profile (off by default),
 * and choose your Top 3 from your favorite episodes and broadcasts.
 */
export function ShowcaseSettings({ data, onSaved }: { data?: FavoritesData | null; onSaved?: () => void }) {
  const { user } = useAuth();
  const [own, setOwn] = useState<FavoritesData | null>(data || null);
  useEffect(() => {
    if (data) { setOwn(data); return; }
    if (user) radioApi<FavoritesData>('/api/unionradio/favorites').then(setOwn).catch(() => setOwn(null));
  }, [data, user]);
  const [picks, setPicks] = useState<(TopPick | null)[]>([null, null, null]);
  const [isPublic, setIsPublic] = useState(false);
  const [saved, setSaved] = useState('');
  useEffect(() => {
    if (!own) return;
    setIsPublic(own.showOnProfile);
    const next: (TopPick | null)[] = [null, null, null];
    own.topPicks.forEach(p => { if (p.slot >= 1 && p.slot <= 3) next[p.slot - 1] = p.episode_id ? { type: 'episode', id: p.episode_id } : p.broadcast_id ? { type: 'broadcast', id: p.broadcast_id } : null; });
    setPicks(next);
  }, [own]);
  if (!user || !own) return null;
  const save = async (change: { public?: boolean; topPicks?: (TopPick | null)[] }) => {
    setSaved('');
    try {
      await radioApi('/api/unionradio/my/showcase', { method: 'PUT', json: { ...(change.public !== undefined ? { public: change.public } : {}), ...(change.topPicks ? { topPicks: change.topPicks.filter(Boolean) } : {}) } });
      setSaved('Saved.');
      onSaved?.();
    } catch (e) {
      setSaved(e instanceof Error ? e.message : 'Could not save.');
    }
  };
  const options = [
    ...own.episodes.map(e => ({ key: `episode:${e.id}`, label: `Episode · ${e.name}` })),
    ...own.broadcasts.map(b => ({ key: `broadcast:${b.id}`, label: `Broadcast · ${b.name}` })),
  ];
  return (
    <section className="rounded border border-green-800/70 bg-green-950/20 p-2 text-sm text-white" data-radio-showcase-settings>
      <label className="flex cursor-pointer items-center gap-2" style={{ opacity: 1, width: 'auto', fontSize: '0.875rem', fontWeight: 400 }}>
        <input type="checkbox" checked={isPublic} onChange={e => { setIsPublic(e.target.checked); void save({ public: e.target.checked }); }} data-radio-showcase-public />
        <RadioIcon name="show" size={20} off={!isPublic} />
        <span>Show my UnionRadio favorites and Top 3 on my profile <span className="text-xs text-gray-400">({isPublic ? 'on: everyone who opens your profile sees them' : 'off: only you see them'})</span></span>
      </label>
      <div className="mt-2 flex items-center gap-2"><RadioIcon name="top3" size={20} /><span className="font-semibold">My Top 3</span>
        <span className="text-xs text-gray-400">chosen from your favorite episodes and broadcasts</span></div>
      {options.length ? <div className="mt-1 grid gap-1 sm:grid-cols-3">
        {[0, 1, 2].map(i => (
          <select key={i} value={pickKey(picks[i])} aria-label={`Top 3, number ${i + 1}`} data-radio-top-pick={i + 1}
            onChange={e => {
              const [type, id] = e.target.value.split(':');
              const next = [...picks];
              next[i] = e.target.value ? { type: type as TopPick['type'], id: Number(id) } : null;
              setPicks(next);
              void save({ topPicks: next });
            }}
            className="w-full rounded border border-gray-700 bg-gray-900 p-1 text-xs text-white" style={{ color: '#ffffff' }}>
            <option value="">#{i + 1}: (empty)</option>
            {options.map(o => <option key={o.key} value={o.key}>#{i + 1}: {o.label}</option>)}
          </select>
        ))}
      </div> : <p className="mt-1 text-xs text-gray-400">Favorite an episode (star) or a broadcast (heart) first, then pick your Top 3 here.</p>}
      {saved && <p className="mt-1 text-xs text-green-300" role="status">{saved}</p>}
    </section>
  );
}

interface ShowcaseItem { type: 'episode' | 'broadcast'; episode?: RadioEpisode | null; broadcast?: ShowcaseBroadcast | null }
interface ShowcaseData { public: boolean; mine: boolean; topPicks: (ShowcaseItem & { slot: number })[]; recent: (ShowcaseItem & { at: string })[] }

const itemCover = (item: ShowcaseItem) => (item.episode ? coverOf(item.episode) : item.broadcast?.cover_image_url || item.broadcast?.latest?.cover || '');
const itemTitle = (item: ShowcaseItem) => (item.episode ? item.episode.name : item.broadcast?.name || '');
const itemSub = (item: ShowcaseItem) => (item.episode
  ? `${item.episode.kind === 'talk' ? 'Talk' : item.episode.broadcast_name || 'Broadcast'} · ${item.episode.host_username || ''}`
  : `Broadcast · ${item.broadcast?.host_username || ''} · ${item.broadcast?.favoriteCount || 0} favorite${item.broadcast?.favoriteCount === 1 ? '' : 's'}`);

/**
 * A member's UnionRadio favorites on their profile: Top 3 as big covers with a play button, then favorites, newest first.
 * Others see it only when the member switched it on. A play button opens the preview window.
 */
export function RadioShowcase({ memberId, username }: { memberId: number; username: string }) {
  const [data, setData] = useState<ShowcaseData | null>(null);
  const [preview, setPreview] = useState<ShowcaseItem | null>(null);
  useEffect(() => { radioApi<ShowcaseData>(`/api/unionradio/members/${memberId}/showcase`).then(setData).catch(() => setData(null)); }, [memberId]);
  if (!data) return null;
  if (!data.public && !data.mine) return <p className="text-xs text-gray-400">{username} keeps their UnionRadio favorites private.</p>;
  if (!data.topPicks.length && !data.recent.length) return data.mine ? <p className="text-xs text-gray-400">Your UnionRadio favorites will show here.</p> : null;
  return (
    <div className="space-y-2 text-white" data-radio-showcase>
      {data.mine && !data.public && <p className="text-xs text-yellow-200">Only you see this. Turn on "Show my UnionRadio favorites" (Edit? on your profile, or UnionRadio → Favorites) to show it.</p>}
      {!!data.topPicks.length && <div>
        <p className="mb-1 flex items-center gap-1 text-xs font-bold text-green-300"><RadioIcon name="top3" size={18} /> Top 3</p>
        <div className="grid grid-cols-3 gap-2">{data.topPicks.map(item => (
          <button key={item.slot} type="button" onClick={() => setPreview(item)} className="group relative overflow-hidden rounded border border-green-800 bg-transparent p-0 text-left text-white" title={`Preview ${itemTitle(item)}`} data-radio-top-pick-card={item.slot}>
            {itemCover(item) ? <img src={itemCover(item)} alt="" className="aspect-square w-full object-cover" loading="lazy" />
              : <span className="flex aspect-square w-full items-center justify-center bg-green-950/60"><RadioIcon name="radio" size={44} /></span>}
            <span className="absolute inset-0 flex items-center justify-center bg-black/25 group-hover:bg-black/45"><RadioIcon name="listen" size={34} /></span>
            <span className="absolute left-1 top-1 rounded bg-black/80 px-1 text-[10px] font-bold">#{item.slot}</span>
            <span className="block truncate px-1 py-0.5 text-[11px]">{itemTitle(item)}</span>
          </button>
        ))}</div>
      </div>}
      {!!data.recent.length && <div>
        <p className="mb-1 text-xs font-bold text-green-300">Favorites, newest first</p>
        <ul className="grid gap-1">{data.recent.map((item, i) => (
          <li key={`${item.type}-${item.episode?.id ?? item.broadcast?.id}-${i}`} className="flex items-center gap-2 rounded border border-gray-800 px-1 py-1">
            <button type="button" onClick={() => setPreview(item)} className="relative h-9 w-9 flex-none overflow-hidden rounded bg-transparent p-0" aria-label={`Preview ${itemTitle(item)}`}>
              {itemCover(item) ? <img src={itemCover(item)} alt="" className="h-9 w-9 object-cover" loading="lazy" /> : <RadioIcon name="radio" size={34} />}
              <span className="absolute inset-0 flex items-center justify-center bg-black/30"><RadioIcon name="listen" size={16} /></span>
            </button>
            <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold">{itemTitle(item)}</span><span className="block truncate text-[11px] text-gray-400">{itemSub(item)}</span></span>
            <RadioIcon name={item.type === 'episode' ? 'star' : 'heart'} size={16} />
          </li>
        ))}</ul>
      </div>}
      {preview && <RadioPreviewModal item={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}

/**
 * The preview window: cover art, what it is, and a muted speaker. Pressing it un-mutes and plays that episode (a broadcast
 * plays its newest aired episode) while anything else playing on the page is paused. Closing it carries on what was
 * playing before, and only if something was (it never starts sound that was not on).
 */
export function RadioPreviewModal({ item, onClose }: { item: ShowcaseItem; onClose: () => void }) {
  const episode = item.episode || item.broadcast?.latest || null;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const background = useRef<{ radio: boolean; media: HTMLMediaElement[] } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [problem, setProblem] = useState('');
  const close = useCallback(() => {
    audioRef.current?.pause();
    const was = background.current;
    background.current = null;
    if (was) {
      resumeAfterPreview(was.radio);
      was.media.forEach(m => { void m.play().catch(() => undefined); });
    }
    onClose();
  }, [onClose]);
  useEffect(() => {
    // Capture + stop: Escape closes only the preview, not the profile window behind it.
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [close]);
  // 13.054: a profile opens as a modal dialog (Radix), which blocks clicks and focus outside itself. So the preview goes
  // INSIDE that dialog when there is one (it then covers the profile window); otherwise into the body-level uHub box.
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setHost((anchorRef.current?.closest('[role="dialog"]') as HTMLElement | null) || radioPortalRoot());
  }, []);
  useEffect(() => () => { audioRef.current?.pause(); }, []);
  const toggle = async () => {
    const el = audioRef.current;
    if (!el || !episode?.media_url) return;
    if (playing) { el.pause(); setPlaying(false); return; }
    if (!background.current) {
      // Pause what was playing in the background (the radio, a MemeBox video…) and remember it for afterwards.
      const radio = pauseForPreview();
      const media = [...document.querySelectorAll<HTMLMediaElement>('audio, video')].filter(m => m !== el && !m.paused && !m.muted);
      media.forEach(m => m.pause());
      background.current = { radio, media };
    }
    try {
      el.muted = false;
      await el.play();
      setPlaying(true);
      setProblem('');
    } catch {
      setProblem('This one could not be played.');
    }
  };
  const cover = itemCover(item);
  if (!host) return <span ref={anchorRef} hidden />;
  return <><span ref={anchorRef} hidden />{createPortal(
    <div className="fixed inset-0 z-[2147483647] flex items-center justify-center bg-black/80 p-4" onClick={e => { if (e.target === e.currentTarget) close(); }} data-radio-preview>
      <div role="dialog" aria-modal="true" aria-label={`Preview: ${itemTitle(item)}`} className="w-full max-w-sm rounded-lg border border-green-700 bg-black p-3 text-white">
        <div className="relative">
          {cover ? <img src={cover} alt="" className="aspect-square w-full rounded object-cover" /> : <div className="flex aspect-square w-full items-center justify-center rounded bg-green-950/60"><RadioIcon name="radio" size={120} /></div>}
          <button type="button" onClick={() => void toggle()} disabled={!episode?.media_url} data-radio-preview-sound
            className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full border border-green-500 bg-black/85 px-3 py-2 text-sm text-white disabled:opacity-50"
            aria-label={playing ? 'Mute (stop the preview)' : 'Un-mute and play'} aria-pressed={playing}>
            <RadioIcon name="volume" size={22} off={!playing} /> {playing ? 'Mute' : 'Un-mute'}
          </button>
        </div>
        <h3 className="mt-2 font-bold leading-tight">{itemTitle(item)}</h3>
        <p className="text-xs text-gray-300">{itemSub(item)}</p>
        {item.broadcast && episode && <p className="mt-1 text-xs text-gray-400">Plays its newest episode: "{episode.name}" ({formatLength(episode.duration_seconds)}).</p>}
        {item.broadcast && !episode && <p className="mt-1 text-xs text-gray-400">This broadcast has not aired an episode yet.</p>}
        {episode?.description && <p className="mt-1 line-clamp-3 text-xs text-gray-400">{episode.description}</p>}
        {problem && <p className="mt-1 text-xs text-red-300" role="alert">{problem}</p>}
        {episode?.media_url && <audio ref={audioRef} src={episode.media_url} preload="none" muted data-union-radio-player="preview" onEnded={() => setPlaying(false)} />}
        <div className="mt-3 flex justify-end"><Button type="button" size="sm" variant="outline" className="border-gray-600 bg-transparent text-white" onClick={close}>Close</Button></div>
      </div>
    </div>,
    host,
  )}</>;
}

// ---------------------------------------------------------------- 13.056 (Salem E): share links, tiles, list / tile mode

/** The link that opens UnionRadio#15 on this episode (e) or broadcast (b): https://uminion.com/?unionradio=e123 */
export const radioShareLink = (kind: 'episode' | 'broadcast', id: number) => `${window.location.origin}/?unionradio=${kind === 'episode' ? 'e' : 'b'}${id}`;

export function ShareRadioButton({ kind, id, name, onDone, small = false }: { kind: 'episode' | 'broadcast'; id: number; name: string; onDone?: (note: string) => void; small?: boolean }) {
  const share = async () => {
    const url = radioShareLink(kind, id);
    try {
      if (await nativeShare(name, `${name} on UnionRadio`, url)) return; // 22.058 (v3.7): the app's own share menu
      if (navigator.share && window.matchMedia?.('(hover: none)').matches) {
        await navigator.share({ title: name, text: `${name} on UnionRadio`, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      onDone?.(`Link copied: anyone who opens it lands on this ${kind} in UnionRadio#15.`);
    } catch {
      window.prompt('Copy this link:', url); // clipboard not allowed (e.g. no https)
    }
  };
  return <button type="button" className={small ? 'inline-flex items-center gap-0.5 rounded border-0 bg-transparent px-1 text-xs text-gray-200 hover:bg-gray-800' : pill}
    onClick={e => { e.stopPropagation(); void share(); }} title={`Share this ${kind} (copies its link)`} data-radio-share={kind}>
    <RadioIcon name="shareLink" size={small ? 14 : 16} /> {kind === 'episode' ? 'Share' : 'Share Broadcast'}{/* 13.058 (Salem N): capital B */}
  </button>;
}

export type RadioViewMode = 'tiles' | 'list';
const VIEW_KEY = 'uhub:unionradio:view-mode';
const viewListeners = new Set<() => void>();
let viewMode: RadioViewMode = (() => { try { return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'tiles'; } catch { return 'tiles'; } })();
export function setRadioViewMode(mode: RadioViewMode) {
  viewMode = mode;
  try { localStorage.setItem(VIEW_KEY, mode); } catch { /* private mode */ }
  viewListeners.forEach(l => l());
}
export function useRadioViewMode(): RadioViewMode {
  const [mode, setMode] = useState(viewMode);
  useEffect(() => { const l = () => setMode(viewMode); viewListeners.add(l); return () => { viewListeners.delete(l); }; }, []);
  return mode;
}

/** List mode (the cards, as before) / Tile mode (the default). Replaces the old time-zone sentence (Salem E). */
export function ViewModeButtons({ value: localValue, onChange: localChange }: { value?: RadioViewMode; onChange?: (mode: RadioViewMode) => void } = {}) {
  const globalMode = useRadioViewMode();
  const mode = localValue || globalMode; // 13.058 (Salem P): a section can have its own switch
  const button = (value: RadioViewMode, label: string, icon: RadioIconName) => (
    <button type="button" onClick={() => (localChange ? localChange(value) : setRadioViewMode(value))} aria-pressed={mode === value} data-radio-view-mode={value} title={label}
      className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold ${mode === value ? 'bg-green-700 text-white' : 'border border-gray-700 bg-transparent text-gray-200 hover:bg-gray-800'}`}>
      <RadioIcon name={icon} size={18} /><span className="sr-only">{label}</span>{/* 13.058 (Salem C): emojis only; ~~{label}~~ words out of date */}
    </button>
  );
  // 13.058 (Salem C): on their own line, at the right.
  return <div className="flex flex-wrap items-center justify-end gap-1" role="group" aria-label="How to show the list" data-radio-view-modes>{button('list', 'List mode', 'list')}{button('tiles', 'Tile mode', 'tiles')}</div>;
}

// Colours when there is no cover picture: a new set every visit. Each broadcast gets ONE colour; its episodes are
// gradients of that colour (each a little different). Talks take the member's colour.
const VISIT_SEED = Math.random() * 360;
const spread = (n: number) => { const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
export const broadcastHue = (key: number) => Math.round((VISIT_SEED + spread(key) * 360) % 360);
export function tileBackground(episode: Pick<RadioEpisode, 'id' | 'broadcast_id' | 'user_id' | 'kind'>) {
  const base = broadcastHue(episode.kind === 'talk' || !episode.broadcast_id ? 100000 + episode.user_id : episode.broadcast_id);
  const shift = Math.round((spread(episode.id + 7) - 0.5) * 50);
  const angle = Math.round(spread(episode.id + 3) * 360);
  return `linear-gradient(${angle}deg, hsl(${base} 72% 52%), hsl(${(base + shift + 360) % 360} 80% 22%))`;
}
export const broadcastColour = (broadcastId: number) => `hsl(${broadcastHue(broadcastId)} 62% 38%)`;
/** Episode cover, else its broadcast's cover, else '' (then the colours above). */
export const tileCover = (episode: Pick<RadioEpisode, 'cover_image_url' | 'broadcast_cover_url'>) => episode.cover_image_url || episode.broadcast_cover_url || '';

const touchScreen = () => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none)').matches;

/**
 * One tile: the cover (or colours), the title, who. Desktop: hovering grows it and shows more; clicking plays it (the live
 * radio pauses and comes back when it ends). Phones: a tap opens a small window with the details and a Play button.
 */
export function RadioTile({ episode, live, channelNumber, onPlay }: { episode: RadioEpisode; live?: boolean; channelNumber?: number; onPlay?: () => void }) {
  const [open, setOpen] = useState(false);
  const upcoming = !!episode.scheduled_at && Date.parse(episode.scheduled_at) > Date.now();
  const play = () => {
    if (upcoming) { setOpen(true); return; }
    if (onPlay) onPlay();
    else if (live) listenLive(episode.kind === 'talk' ? 'talk' : episode.id);
    else playPicked(episode);
  };
  const cover = tileCover(episode);
  return (
    <div className="uhub-radio-tile group relative" data-radio-tile={episode.id}>
      <button type="button" className="relative block w-full overflow-hidden rounded-md border-0 bg-transparent p-0 text-left text-white"
        onClick={() => (touchScreen() ? setOpen(true) : play())} aria-label={`${upcoming ? 'Details' : live ? 'Listen live' : 'Play'}: ${episode.name}`}>
        <span className="block aspect-square w-full" style={cover ? undefined : { background: tileBackground(episode) }}>
          {cover ? <img src={cover} alt="" className="h-full w-full object-cover" loading="lazy" draggable={false} />
            : <span className="flex h-full w-full items-center justify-center p-2 text-center text-sm font-bold leading-tight text-white/90" style={{ textShadow: '0 1px 4px #000' }}>{episode.broadcast_name || (episode.kind === 'talk' ? 'Talk' : '')}</span>}
        </span>
        {live && <span className="absolute left-1 top-1 rounded bg-red-600 px-1 text-[10px] font-bold">LIVE{channelNumber ? ` · CH ${channelNumber}` : ''}</span>}
        {upcoming && <span className="absolute left-1 top-1 rounded bg-black/80 px-1 text-[10px] font-bold text-yellow-200">{formatAirTime(episode.scheduled_at)}</span>}
        {isHiddenEpisode(episode) && <span className="absolute right-1 top-1 rounded bg-yellow-600 px-1 text-[10px] font-bold text-black">HIDDEN</span>}
        <span className="uhub-radio-tile-play absolute bottom-10 right-2 flex h-9 w-9 items-center justify-center rounded-full bg-green-500 shadow-lg" aria-hidden><RadioIcon name="listen" size={22} /></span>
        <span className="block truncate pt-1 text-xs font-bold">{episode.name}</span>
        <FrontPageStamp episode={episode} className="text-[11px] text-gray-300" />
        <span className="block truncate text-[11px] text-gray-400">{episode.kind === 'talk' ? 'Talk' : episode.broadcast_name} · {episode.host_username || 'a member'}</span>
      </button>
      {/* Desktop hover: more about it (and a way to the full card) */}
      <div className="uhub-radio-tile-more pointer-events-none absolute inset-x-[-10%] top-full z-20 hidden rounded-md border border-gray-700 bg-gray-950 p-2 text-xs text-gray-200 shadow-xl group-hover:pointer-events-auto group-hover:block">
        <p className="text-gray-300">{upcoming ? 'airs' : live ? 'on air since' : 'aired'} {formatAirTime(episode.scheduled_at)} · {formatLength(episode.duration_seconds)}</p>
        {episode.description && <p className="mt-1 line-clamp-3 text-gray-400">{episode.description}</p>}
        {episode.tags && <p className="mt-1 truncate text-cyan-300">{episode.tags.split(',').map(t => `#${t.trim()}`).join(' ')}</p>}
        <p className="mt-1 text-gray-400">👍 {episode.upvotes} · 👎 {episode.downvotes}{episode.broadcastFavoriteCount ? ` · ♥ ${episode.broadcastFavoriteCount}` : ''}</p>
        <button type="button" className={`${pill} mt-1`} onClick={() => setOpen(true)} data-radio-tile-details>Details, favorites &amp; comments</button>
      </div>
      {open && <RadioTileModal episode={episode} live={live} channelNumber={channelNumber} onPlay={() => { setOpen(false); if (!upcoming) play(); }} onClose={() => setOpen(false)} />}
    </div>
  );
}

/** 22.030 (Salem, 2026-12-17): recordings from the phone's front-page record button ("AnonymousRecording N") also show when
 *  they were recorded (in the listener's own time zone) and the votes they got. Nothing for any other episode. */
export function FrontPageStamp({ episode, className = '' }: { episode: Pick<RadioEpisode, 'posted_from' | 'created_at' | 'scheduled_at' | 'upvotes' | 'downvotes'>; className?: string }) {
  if (episode.posted_from !== 'frontpage') return null;
  return <span className={`block truncate ${className}`} data-radio-frontpage-stamp>
    Recorded {formatAirTime(episode.created_at || episode.scheduled_at)} · 👍 {episode.upvotes || 0} · 👎 {episode.downvotes || 0}
  </span>;
}

/** The tile's small window (phones: on tap; desktop: "Details"): the cover, Play, and the full card (votes, star, heart, comments, share, report). */
function RadioTileModal({ episode, live, channelNumber, onPlay, onClose }: { episode: RadioEpisode; live?: boolean; channelNumber?: number; onPlay: () => void; onClose: () => void }) {
  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => { setHost((anchorRef.current?.closest('[role="dialog"]') as HTMLElement | null) || radioPortalRoot()); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  const upcoming = !!episode.scheduled_at && Date.parse(episode.scheduled_at) > Date.now();
  const cover = tileCover(episode);
  if (!host) return <span ref={anchorRef} hidden />;
  return <><span ref={anchorRef} hidden />{createPortal(
    <div className="fixed inset-0 z-[2147483646] flex items-center justify-center bg-black/80 p-3" onClick={e => { if (e.target === e.currentTarget) onClose(); }} data-radio-tile-modal>
      <div role="dialog" aria-modal="true" aria-label={episode.name} className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-lg border border-green-700 bg-black p-3 text-white">
        <div className="flex gap-3">
          <div className="h-24 w-24 flex-none overflow-hidden rounded" style={cover ? undefined : { background: tileBackground(episode) }}>
            {cover ? <img src={cover} alt="" className="h-full w-full object-cover" /> : null}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="font-bold leading-tight">{episode.name}</h3>
            <p className="text-xs text-gray-300">{episode.kind === 'talk' ? 'Talk' : episode.broadcast_name} · {episode.host_username || 'a member'}</p>
            {!upcoming && <Button type="button" className="mt-2 bg-green-600 font-bold text-black hover:bg-green-500" onClick={onPlay} data-radio-tile-play>
              <RadioIcon name="listen" size={18} /> {live ? 'Listen live' : 'Play'}
            </Button>}
          </div>
        </div>
        <div className="mt-2"><RadioEpisodeCard episode={episode} live={live} channelNumber={channelNumber} onReplay={onPlay} /></div>
        <div className="mt-2 flex justify-end"><Button type="button" size="sm" variant="outline" className="border-gray-600 bg-transparent text-white" onClick={onClose}>Close</Button></div>
      </div>
    </div>, host)}</>;
}

/** A list of episodes in the chosen mode: tiles (grid) or the cards (list). */
export function EpisodeCollection({ episodes, live, channelOf, compact = true, onReplay, onChange, mode: forcedMode }: {
  episodes: RadioEpisode[];
  live?: (e: RadioEpisode) => boolean;
  channelOf?: (e: RadioEpisode) => number | undefined;
  compact?: boolean;
  onReplay?: (index: number) => void;
  onChange?: (episode: RadioEpisode, patch: Partial<RadioEpisode>) => void;
  mode?: RadioViewMode; // 13.058 (Salem P): a section with its own List / Tile switch (e.g. My Broadcasts → Coming up)
}) {
  const globalMode = useRadioViewMode();
  const mode = forcedMode || globalMode;
  if (mode === 'tiles') {
    return <div className="uhub-radio-tile-grid grid gap-3 pb-24" data-radio-tiles>
      {episodes.map(e => <RadioTile key={e.id} episode={e} live={live?.(e)} channelNumber={channelOf?.(e)} />)}
    </div>;
  }
  return <div className="grid gap-2">{episodes.map((e, i) => <RadioEpisodeCard key={e.id} episode={e} live={live?.(e)} channelNumber={channelOf?.(e)} compact={compact}
    onReplay={onReplay ? () => onReplay(i) : undefined} onChange={onChange ? p => onChange(e, p) : undefined} />)}</div>;
}
