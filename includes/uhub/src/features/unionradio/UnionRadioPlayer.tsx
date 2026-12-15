// ===== OUT OF DATE, COMMENTED OUT (README 13.054, Salem: "comment out all that's marked out of date") =====
// The old paused UnionRadio player. Everything it did moved into UnionRadioView.tsx (13.053). Nothing imports this file.
// To be DELETED before the UnionRadio upgrade is pushed (Salem: remove commented-out out-of-date code before git push).
export {};

// // README 13.053: ~~in use~~ OUT OF DATE. Nothing imports this file any more: UnionRadio#15 is UnionRadioView.tsx + lib/radio-engine.ts.
// // Kept for reference (Salem: strike, don't delete). Delete once the new UnionRadio is confirmed in production.
// // UnionRadio#15 player (13.041: moved unchanged out of MainUhubFeatureV001ForMyProfileModal.tsx, so BroadcastView.tsx can
// // use it; the UnionRadio upgrade itself is Quest 48). Still PAUSED: see UNION_RADIO_PAUSED below.
// import React, { useCallback, useEffect, useRef, useState } from 'react';
// import QueuedImage from '../../components/QueuedImage';
// import { Button } from '../../components/ui/button';
// import { Play, X } from 'lucide-react';
// import { useAuth } from '../../hooks/useAuth';
// import { useSiteWideMute } from '../../lib/media-sound';
//
// // UnionRadio PAUSED (Quest 50, 2026-12-12; reopen in Quest 48). Set to false to bring the player back
// // (also set window.UNIONRADIO_PAUSED = false in front-page.php), then rebuild includes/uhub.
// export const UNION_RADIO_PAUSED = true;
// export const UnionRadioPausedNotice = () => (
//   <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-2 p-6 text-center text-white">
//     <h3 className="text-xl font-bold">UnionRadio#15</h3>
//     <p>UnionRadio is paused while we upgrade it. Uploads and playback are turned off for now.</p>
//   </div>
// );
//
// export const UnionRadioPlayer = () => {
//   const { muted } = useSiteWideMute();
//   const enforceSiteMute = (event: React.SyntheticEvent<HTMLMediaElement>) => {
//     if (muted && !event.currentTarget.muted) event.currentTarget.muted = true;
//   };
//   const { user } = useAuth();
//   const [nowPlaying, setNowPlaying] = useState<any>(null);
//   const [mediaIndex, setMediaIndex] = useState(0);
//   const [replayEpisode, setReplayEpisode] = useState<any>(null);
//   const [replayMediaIndex, setReplayMediaIndex] = useState(0);
//   const [recentlyPlayed, setRecentlyPlayed] = useState<any[]>([]);
//   const [archiveMode, setArchiveMode] = useState<'recent' | 'popular' | 'random'>('recent');
//   const [archiveEpisodes, setArchiveEpisodes] = useState<any[]>([]);
//   const [calendarEpisodes, setCalendarEpisodes] = useState<any[]>([]);
//   const [commentEpisode, setCommentEpisode] = useState<any>(null);
//   const [episodeComments, setEpisodeComments] = useState<any[]>([]);
//   const [commentText, setCommentText] = useState('');
//   const playerRef = useRef<HTMLMediaElement | null>(null);
//   const replayPlayerRef = useRef<HTMLMediaElement | null>(null);
//   const checkingScheduleRef = useRef(false);
//   const scheduleTimerRef = useRef<number | null>(null);
//   const findDueEpisodeRef = useRef<() => void>(() => {});
//   const loadCalendarRef = useRef<() => void>(() => {});
//   const loadArchive = useCallback(async (mode: 'recent' | 'popular' | 'random') => {
//     const response = await fetch(`/api/episode-archive/${mode}`, { credentials: 'include' });
//     if (response.ok) setArchiveEpisodes((await response.json()).episodes || []);
//   }, []);
//
//   const loadCalendar = useCallback(async () => {
//     const response = await fetch('/api/episodes/calendar', { credentials: 'include' });
//     if (response.ok) setCalendarEpisodes((await response.json()).episodes || []);
//   }, []);
//
//   const findDueEpisode = useCallback(async () => {
//     if (nowPlaying || checkingScheduleRef.current) return;
//     if (scheduleTimerRef.current) {
//       window.clearTimeout(scheduleTimerRef.current);
//       scheduleTimerRef.current = null;
//     }
//     checkingScheduleRef.current = true;
//     try {
//       const response = await fetch('/api/episodes/scheduled', { credentials: 'include' });
//       if (!response.ok) return;
//       const { episode, next_scheduled_at } = await response.json();
//       if (episode) {
//         setMediaIndex(0);
//         setNowPlaying(episode);
//       } else if (next_scheduled_at) {
//         // One timer for the next scheduled episode (no polling). Capped so long waits re-check safely.
//         const delay = Math.min(Math.max(new Date(next_scheduled_at).getTime() - Date.now(), 0) + 500, 2147483647);
//         scheduleTimerRef.current = window.setTimeout(() => findDueEpisodeRef.current(), delay);
//       }
//     } finally {
//       checkingScheduleRef.current = false;
//     }
//   }, [nowPlaying]);
//   findDueEpisodeRef.current = findDueEpisode;
//
//   // PREVIOUS POLLING (retired 10/15/26 by StorytellingSalem): checked /api/episodes/scheduled every 15 seconds.
//   // useEffect(() => {
//   //   findDueEpisode();
//   //   const interval = window.setInterval(findDueEpisode, 15000);
//   //   return () => window.clearInterval(interval);
//   // }, [findDueEpisode]);
//
//   // Check once on mount / after an episode finishes, whenever an episode is created, edited or deleted,
//   // and when the tab becomes visible again.
//   useEffect(() => {
//     findDueEpisode();
//     const onChanged = () => { findDueEpisodeRef.current(); loadCalendarRef.current(); };
//     const onVisible = () => { if (document.visibilityState === 'visible') onChanged(); };
//     window.addEventListener('uhub:episodes-changed', onChanged);
//     window.addEventListener('focus', onChanged);
//     document.addEventListener('visibilitychange', onVisible);
//     return () => {
//       window.removeEventListener('uhub:episodes-changed', onChanged);
//       window.removeEventListener('focus', onChanged);
//       document.removeEventListener('visibilitychange', onVisible);
//       if (scheduleTimerRef.current) window.clearTimeout(scheduleTimerRef.current);
//     };
//   }, [findDueEpisode]);
//
//   useEffect(() => {
//     loadArchive(archiveMode);
//   }, [archiveMode, loadArchive]);
//
//   // PREVIOUS POLLING (retired 10/15/26 by StorytellingSalem): refreshed the calendar every 30 seconds.
//   // useEffect(() => {
//   //   loadCalendar();
//   //   const interval = window.setInterval(loadCalendar, 30000);
//   //   return () => window.clearInterval(interval);
//   // }, [loadCalendar]);
//   useEffect(() => {
//     loadCalendarRef.current = loadCalendar;
//     loadCalendar();
//   }, [loadCalendar]);
//
//   const finishEpisode = async () => {
//     if (!nowPlaying) return;
//     await fetch(`/api/episodes/${nowPlaying.id}/played`, { method: 'POST', credentials: 'include' });
//     setRecentlyPlayed((items) => [nowPlaying, ...items.filter((item) => item.id !== nowPlaying.id)].slice(0, 3));
//     setNowPlaying(null);
//     setMediaIndex(0);
//     loadArchive(archiveMode);
//     loadCalendar();
//   };
//
//   const handleMediaEnded = () => {
//     const media = nowPlaying?.media || [];
//     if (mediaIndex + 1 < media.length) setMediaIndex((index) => index + 1);
//     else finishEpisode();
//   };
//
//   const handleReplayEnded = () => {
//     const replayMedia = replayEpisode?.media || [];
//     if (replayMediaIndex + 1 < replayMedia.length) {
//       setReplayMediaIndex((index) => index + 1);
//       return;
//     }
//     setReplayEpisode(null);
//     setReplayMediaIndex(0);
//     playerRef.current?.play().catch(() => {});
//   };
//
//   const replay = (episode: any) => {
//     if (playerRef.current && !playerRef.current.paused) playerRef.current.pause();
//     setReplayMediaIndex(0);
//     setReplayEpisode(episode);
//   };
//
//   const vote = async (episodeId: number, direction: 'upvote' | 'downvote') => {
//     const response = await fetch(`/api/episodes/${episodeId}/${direction}`, { method: 'POST', credentials: 'include' });
//     if (response.ok) loadArchive(archiveMode);
//   };
//
//   const openComments = async (episode: any) => {
//     setCommentEpisode(episode);
//     setCommentText('');
//     const response = await fetch(`/api/episodes/${episode.id}/comments`, { credentials: 'include' });
//     const comments = response.ok ? await response.json() : [];
//     setEpisodeComments(Array.isArray(comments) ? comments : []);
//   };
//
//   const submitComment = async () => {
//     if (!commentEpisode || !commentText.trim()) return;
//     const response = await fetch(`/api/episodes/${commentEpisode.id}/comments`, {
//       method: 'POST',
//       credentials: 'include',
//       headers: { 'Content-Type': 'application/json' },
//       body: JSON.stringify({ content: commentText.trim() }),
//     });
//     if (response.ok) {
//       setCommentText('');
//       openComments(commentEpisode);
//     }
//   };
//
//   const EpisodeActions = ({ episode, compact = false }: { episode: any; compact?: boolean }) => (
//     <div className={`flex items-center gap-1 ${compact ? 'mt-1' : 'mt-2'}`}>
//       <Button variant="outline" size="icon" className={compact ? 'h-5 w-5' : 'h-7 w-7'} onClick={() => replay(episode)} title={`Replay ${episode.name}`}><Play className="h-3 w-3" /></Button>
//       <button type="button" className={compact ? 'text-[10px] text-green-400' : 'text-xs text-green-400'} onClick={() => vote(episode.id, 'upvote')}>+{episode.upvotes || 0}</button>
//       <button type="button" className={compact ? 'text-[10px] text-red-400' : 'text-xs text-red-400'} onClick={() => vote(episode.id, 'downvote')}>-{episode.downvotes || 0}</button>
//       <Button variant="ghost" size="icon" className={compact ? 'h-5 w-5' : 'h-7 w-7'} onClick={() => openComments(episode)} title={`View comments for ${episode.name}`}>
//         <QueuedImage src="/EmojisForUminionWebsite/GreenEmoji004CommentOrChat.webp" alt="Comments" className="h-4 w-4" />
//       </Button>
//     </div>
//   );
//
//   const media = nowPlaying?.media?.[mediaIndex];
//   const replayMedia = replayEpisode?.media?.[replayMediaIndex];
//   const toLocalDayKey = (value: Date | string) => {
//     const date = new Date(value);
//     return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
//   };
//   const calendarStart = new Date();
//   calendarStart.setDate(1);
//   calendarStart.setHours(0, 0, 0, 0);
//   calendarStart.setDate(calendarStart.getDate() - calendarStart.getDay());
//   const calendarDays = Array.from({ length: 35 }, (_, index) => new Date(calendarStart.getFullYear(), calendarStart.getMonth(), calendarStart.getDate() + index));
//   return (
//     <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(220px,1fr)]">
//       <section className="min-w-0 border rounded-md p-4 bg-gray-950">
//         <h4 className="font-semibold text-orange-400 mb-3">Now Playing</h4>
//         {nowPlaying && media ? (
//           <div className="space-y-3">
//             <div>
//               <p className="font-semibold">{nowPlaying.name}</p>
//               {nowPlaying.description && <p className="text-sm text-muted-foreground">{nowPlaying.description}</p>}
//             </div>
//             {media.media_type === 'video' ? (
//               <video key={`${nowPlaying.id}-${media.id}`} data-union-radio-player muted={muted} onVolumeChange={enforceSiteMute} ref={playerRef as React.RefObject<HTMLVideoElement>} className={`w-full max-h-[420px] bg-black ${replayEpisode ? 'hidden' : ''}`} controls autoPlay={!replayEpisode} playsInline onEnded={handleMediaEnded}>
//                 <source src={media.media_url} />
//               </video>
//             ) : (
//               <audio key={`${nowPlaying.id}-${media.id}`} data-union-radio-player muted={muted} onVolumeChange={enforceSiteMute} ref={playerRef as React.RefObject<HTMLAudioElement>} className={replayEpisode ? 'hidden' : 'w-full'} controls autoPlay={!replayEpisode} onEnded={handleMediaEnded}>
//                 <source src={media.media_url} />
//               </audio>
//             )}
//             {replayMedia && (replayMedia.media_type === 'video' ? (
//               <video key={`replay-${replayEpisode.id}-${replayMedia.id}`} data-union-radio-player muted={muted} onVolumeChange={enforceSiteMute} ref={replayPlayerRef as React.RefObject<HTMLVideoElement>} className="w-full max-h-[420px] bg-black" controls autoPlay playsInline onEnded={handleReplayEnded}><source src={replayMedia.media_url} /></video>
//             ) : (
//               <audio key={`replay-${replayEpisode.id}-${replayMedia.id}`} data-union-radio-player muted={muted} onVolumeChange={enforceSiteMute} ref={replayPlayerRef as React.RefObject<HTMLAudioElement>} className="w-full" controls autoPlay onEnded={handleReplayEnded}><source src={replayMedia.media_url} /></audio>
//             ))}
//             <EpisodeActions episode={nowPlaying} />
//           </div>
//         ) : replayMedia ? (
//           <div className="space-y-3">
//             <div>
//               <p className="font-semibold">{replayEpisode.name}</p>
//               {replayEpisode.description && <p className="text-sm text-muted-foreground">{replayEpisode.description}</p>}
//             </div>
//             {replayMedia.media_type === 'video' ? (
//               <video key={`replay-${replayEpisode.id}-${replayMedia.id}`} data-union-radio-player muted={muted} onVolumeChange={enforceSiteMute} ref={replayPlayerRef as React.RefObject<HTMLVideoElement>} className="w-full max-h-[420px] bg-black" controls autoPlay playsInline onEnded={handleReplayEnded}><source src={replayMedia.media_url} /></video>
//             ) : (
//               <audio key={`replay-${replayEpisode.id}-${replayMedia.id}`} data-union-radio-player muted={muted} onVolumeChange={enforceSiteMute} ref={replayPlayerRef as React.RefObject<HTMLAudioElement>} className="w-full" controls autoPlay onEnded={handleReplayEnded}><source src={replayMedia.media_url} /></audio>
//             )}
//           </div>
//         ) : <p className="text-sm text-muted-foreground">No scheduled episode is playing.</p>}
//       </section>
//
//       <section className="border rounded-md p-4 bg-gray-950">
//         <h4 className="font-semibold text-cyan-400 mb-3">Recently Played</h4>
//         <div className="space-y-2">
//           {recentlyPlayed.length ? recentlyPlayed.map((episode) => (
//             <div key={episode.id} className="flex items-center gap-2 text-xs">
//               <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => replay(episode)} title={`Replay ${episode.name}`}><Play className="h-3 w-3" /></Button>
//               <span className="min-w-0 flex-1 truncate">{episode.name}</span>
//               <button type="button" className="text-green-400" onClick={() => vote(episode.id, 'upvote')}>+{episode.upvotes || 0}</button>
//               <button type="button" className="text-red-400" onClick={() => vote(episode.id, 'downvote')}>-{episode.downvotes || 0}</button>
//               <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openComments(episode)} title={`View comments for ${episode.name}`}><QueuedImage src="/EmojisForUminionWebsite/GreenEmoji004CommentOrChat.webp" alt="Comments" className="h-4 w-4" /></Button>
//             </div>
//           )) : <p className="text-xs text-muted-foreground">Nothing has finished playing yet.</p>}
//         </div>
//       </section>
//
//       <section className="lg:col-span-2 border rounded-md p-4 bg-gray-950">
//         <h4 className="font-semibold text-cyan-400 mb-3">Broadcast Calendar</h4>
//         <div className="grid grid-cols-7 gap-1 text-xs">
//           {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <div key={day} className="p-2 text-center font-semibold text-muted-foreground">{day}</div>)}
//           {calendarDays.map((day) => {
//             const dayKey = toLocalDayKey(day);
//             const entries = calendarEpisodes.filter((episode) => episode.scheduled_at && toLocalDayKey(episode.scheduled_at) === dayKey);
//             return (
//               <div key={dayKey} className="min-h-24 border border-gray-700 p-1 bg-black/30">
//                 <p className="mb-1 text-right text-muted-foreground">{day.getDate()}</p>
//                 {entries.map((episode) => {
//                   const played = !!episode.last_played_at;
//                   return (
//                     <div key={episode.id} className="mb-1 border-l-2 border-orange-400 bg-gray-900 p-1">
//                       <div className="flex items-center gap-1">
//                         {episode.cover_image_url && <QueuedImage src={episode.cover_image_url} alt="" className="h-5 w-5 object-cover" />}
//                         <span className="min-w-0 flex-1 truncate">{episode.name}</span>
//                       </div>
//                       <p className="text-[10px] text-muted-foreground">{new Date(episode.scheduled_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>
//                       {played && <EpisodeActions episode={episode} compact />}
//                     </div>
//                   );
//                 })}
//               </div>
//             );
//           })}
//         </div>
//       </section>
//       <section className="lg:col-span-2 border rounded-md p-4 bg-gray-950">
//         <div className="flex items-center gap-2 mb-3">
//           <h4 className="font-semibold text-cyan-400 mr-auto">Archive</h4>
//           {(['recent', 'popular', 'random'] as const).map((mode) => <Button key={mode} variant={archiveMode === mode ? 'default' : 'outline'} size="sm" onClick={() => setArchiveMode(mode)}>{mode}</Button>)}
//         </div>
//         <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
//           {archiveEpisodes.map((episode) => (
//             <div key={episode.id} className="border rounded p-2 text-sm">
//               <p className="font-semibold truncate">{episode.name}</p>
//               <EpisodeActions episode={episode} />
//             </div>
//           ))}
//         </div>
//       </section>
//       {commentEpisode && <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/70 p-4" onClick={() => setCommentEpisode(null)}>
//         <div className="w-full max-w-lg border rounded-md bg-black p-4" onClick={(event) => event.stopPropagation()}>
//           <div className="mb-3 flex items-center justify-between"><h4 className="font-semibold">Comments: {commentEpisode.name}</h4><Button variant="ghost" size="icon" onClick={() => setCommentEpisode(null)} title="Close comments"><X className="h-4 w-4" /></Button></div>
//           <div className="max-h-64 space-y-2 overflow-y-auto text-sm">{episodeComments.length ? episodeComments.map((comment) => <div key={comment.id} className="border rounded p-2"><p className="font-semibold text-xs text-cyan-400">{comment.username || 'Member'}</p><p>{comment.content}</p></div>) : <p className="text-muted-foreground">No comments yet.</p>}</div>
//           {user ? <div className="mt-3 flex gap-2"><input className="flex-1 rounded border bg-gray-900 p-2 text-sm text-white" value={commentText} onChange={(event) => setCommentText(event.target.value)} placeholder="Write a comment..." /><Button onClick={submitComment} disabled={!commentText.trim()}>Post</Button></div> : <p className="mt-3 text-xs text-muted-foreground">Log in to leave a comment.</p>}
//         </div>
//       </div>}
//     </div>
//   );
// };
//