// UnionRadio engine (README 13.053). One module-level store, always loaded (it is small): one <audio> element that keeps
// playing while you move around the hub, live channels in sync with the server clock, the talk channel lock, reminders
// that switch you to a channel at air time, replay (archive + tag stations), lock-screen / headphone controls, and the
// "radio wall" level that makes the big U on the front page pulse. The screens are in features/unionradio/UnionRadioView.tsx.
// 13.054 (Salem): <Rewind (10 s back) and <<Rewind (start of the episode); once you pause or rewind you are on your OWN
// timeline: nothing cuts you off when the episode's air time ends, the next show simply appears on another channel (with
// a "New" note on the channel arrows), and every channel you left remembers where you were. "Go live" jumps back.
// The big U pulses only while the uHub is closed (no work in the background while it is open).
// 13.055 (Salem): ...or while the uHub is see-through ("Toggle transparency", button 8 of the 10,000 buttons). An episode or talk
// with 5 or more 👎 than 👍 is HIDDEN: it keeps its time slot, but its sound does not play until the listener clicks
// "Play anyway" (community-votes.ts on the server). Every open tab says "I'm here" every 30 s (counts only, for Traffic).
import { useSyncExternalStore } from 'react';
import { isSiteMuted, onSiteMuteChange, setSiteMuted } from './media-sound';
import { optedOut, sessionId } from './site-monitor';

// 13.059 (Salem B.2.8): talk = Share-A-Thought, episode = unionRadio#15, golive = Go-Live!, tv = unionTV#15 (the last two are videos)
export type RadioKind = 'episode' | 'talk' | 'golive' | 'tv';
export const KIND_NAMES: Record<RadioKind, string> = { talk: 'Share-A-Thought', episode: 'unionRadio#15', golive: 'Go-Live!', tv: 'unionTV#15' };
export const isVideoItem = (e: { kind?: string; media_kind?: string } | null | undefined) => !!e && (e.media_kind === 'video' || e.kind === 'golive' || e.kind === 'tv');

export interface RadioEpisode {
  id: number;
  // ~~kind: 'episode' | 'talk';~~ (out of date, 13.059)
  kind: RadioKind;
  media_kind?: 'audio' | 'video'; // 13.059
  is_adult?: number; // 13.059 (Salem C): 1 = 18+ (the +18 sign shows while it airs)
  is_anonymous?: number; // 13.059 (Salem B.2.7): posted anonymously ("Anonymous" is shown)
  anonymous_admin_view?: string; // 13.059: admins only: who really posted it
  broadcast_medium?: string | null; // 13.059: 'radio' | 'tv'
  showFollowed?: boolean; // 13.059
  episodeFollowed?: boolean; // 13.059
  processing?: number; // 13.059: a video still being prepared
  broadcast_id: number;
  user_id: number;
  name: string;
  description: string | null;
  description_edited_at?: string | null; // 13.058 (Salem N): changed after it aired ("Description Edited")
  media_url: string | null;
  cover: string | null;
  cover_image_url: string | null;
  broadcast_cover_url: string | null;
  scheduled_at: string | null;
  ends_at: string | null;
  duration_seconds: number | null;
  tags: string | null;
  website: string | null;
  upvotes: number;
  downvotes: number;
  play_count: number;
  last_played_at: string | null;
  created_at?: string | null; // 22.030
  posted_from?: string | null; // 22.029: 'frontpage' = the phone's front-page record button
  broadcast_name: string | null;
  host_username: string | null;
  host_picture_url: string | null;
  broadcastFavoriteCount: number;
  myVote: number;
  isFavorited: boolean;
  broadcastFavorited: boolean;
  hostFollowed: boolean;
  reminded: boolean;
}
export interface RadioChannel { number: number; kind: RadioKind; episode: RadioEpisode | null; upNext: RadioEpisode | null } // 13.059: + golive / tv
interface Reminder { episode_id: number; scheduled_at: string; name: string }

export interface RadioState {
  channels: RadioChannel[];
  talksWaiting: number;
  goLivesWaiting: number; // 13.059
  nextChangeAt: string | null;
  reminders: Reminder[];
  favoriteBroadcastIds: number[];
  followedHostIds: number[];
  loaded: boolean;
  /** off = not listening; live = on a channel; replay = archive or tag station */
  mode: 'off' | 'live' | 'replay';
  /** the live channel you chose: an episode id, or 'talk' for the talk channel */
  tunedTo: number | 'talk' | null;
  current: RadioEpisode | null;
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'silent' | 'gap' | 'blocked' | 'error' | 'hidden';
  /** 13.055: hidden episodes (5+ net 👎) this listener chose to hear anyway */
  unhidden: number[];
  lockTalk: boolean;
  replayQueue: RadioEpisode[];
  replayIndex: number;
  replayLabel: string;
  notice: string;
  volume: number;
  viewOpen: boolean;
  /** 13.054: you paused or rewound: you are behind the live moment, on your own timeline (nothing cuts you off) */
  behindLive: boolean;
  /** 13.054: where you left each episode (seconds), so coming back to a channel continues from there */
  positions: Record<number, number>;
  /** 13.054: episodes you are still in (paused/rewound) whose air time already ended: kept as your own channels */
  held: RadioEpisode[];
  /** 13.054: episodes that came on air on another channel while you were elsewhere (the "New" note on the arrows) */
  fresh: number[];
  /** 13.054: the uHub window is open (the big U then stays still) */
  hubOpen: boolean;
  /** 13.056 (Salem E): episodes this browser has played (👍/👎 open up only after listening). Kept in localStorage. */
  heard: number[];
}

const LOCK_KEY = 'uhub:unionradio:lock-talk';
const VOLUME_KEY = 'uhub:unionradio:volume';
const HEARD_KEY = 'uhub:unionradio:heard'; // 13.056
const readLocal = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const writeLocal = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } };

let state: RadioState = {
  channels: [], talksWaiting: 0, goLivesWaiting: 0, nextChangeAt: null, reminders: [], favoriteBroadcastIds: [], followedHostIds: [], loaded: false,
  mode: 'off', tunedTo: null, current: null, status: 'idle', lockTalk: readLocal(LOCK_KEY) === '1',
  replayQueue: [], replayIndex: 0, replayLabel: '', notice: '', volume: Math.min(1, Math.max(0, Number(readLocal(VOLUME_KEY) ?? 0.9) || 0.9)), viewOpen: false,
  behindLive: false, positions: {}, held: [], fresh: [], hubOpen: false, unhidden: [],
  heard: (() => { try { const v = JSON.parse(readLocal(HEARD_KEY) || '[]'); return Array.isArray(v) ? v.filter(n => Number.isInteger(n)).slice(-500) : []; } catch { return []; } })(),
};

/** 13.056: thumbs open up once you have listened (this browser played it). */
export const hasHeard = (episodeId: number) => state.heard.includes(episodeId);
function noteHeard(episodeId: number | undefined) {
  if (!episodeId || state.heard.includes(episodeId)) return;
  const heard = [...state.heard, episodeId].slice(-500);
  writeLocal(HEARD_KEY, JSON.stringify(heard));
  set({ heard });
}

// ---------------------------------------------------------------- 13.055: hidden by thumbs down
export const RADIO_HIDE_AT = 5; // same as the server's community-votes.ts HIDE_AT
export const netDislikes = (e: Pick<RadioEpisode, 'upvotes' | 'downvotes'> | null | undefined) => Math.max(0, (e?.downvotes || 0) - (e?.upvotes || 0));
export const isHiddenEpisode = (e: Pick<RadioEpisode, 'upvotes' | 'downvotes'> | null | undefined) => netDislikes(e) >= RADIO_HIDE_AT;
const heldBack = (e: RadioEpisode | null | undefined) => !!e && isHiddenEpisode(e) && !state.unhidden.includes(e.id);
function showHidden(episode: RadioEpisode) {
  intentPlaying = false;
  if (audio && audio.getAttribute('src')) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
  setLevel(0);
  set({ current: episode, status: 'hidden', notice: `Hidden by listeners (${netDislikes(episode)} more 👎 than 👍). It keeps its time slot. Click "Play anyway" to hear it.` });
}
/** "Play anyway" on a hidden episode or talk. */
export function playHiddenAnyway(episodeId: number) {
  set({ unhidden: [...state.unhidden.filter(id => id !== episodeId), episodeId] });
  const episode = state.current?.id === episodeId ? state.current : (state.channels.find(c => c.episode?.id === episodeId)?.episode || null);
  if (!episode) return;
  setSiteMuted(false);
  if (state.mode === 'replay') void startAudio(episode, 'start');
  else void startAudio(episode, state.positions[episode.id] ?? 'live');
}
const listeners = new Set<() => void>();
const set = (next: Partial<RadioState>) => {
  state = { ...state, ...next };
  listeners.forEach(listener => listener());
  updateAdultBadge(); // 13.059 (Salem C)
};

// ---------------------------------------------------------------- 13.059 (Salem C): the "+18" sign
// A big bold white "+18" with a thick black outline at the bottom-right of the PAGE (outside the uHub, so plain styles, no Tailwind),
// shown only while something 18+ is on air (or playing for you), or while an airing item has dropped to 5+ net 👎. Not clickable.
let adultBadge: HTMLDivElement | null = null;
export const isAdultNow = (s: RadioState = state) => {
  const items = [s.current, ...s.channels.map(c => c.episode)].filter((e): e is RadioEpisode => !!e);
  return items.some(e => Number(e.is_adult) === 1 || isHiddenEpisode(e));
};
function updateAdultBadge() {
  if (typeof document === 'undefined') return;
  // 13.060 (Salem I): only on the front page (by the big U) while the uHub is closed; the uHub goes on top of it, it never overlays anything.
  const on = isAdultNow() && !state.hubOpen;
  if (!on) { if (adultBadge) adultBadge.style.display = 'none'; return; }
  if (!adultBadge) {
    adultBadge = document.createElement('div');
    adultBadge.textContent = '+18';
    adultBadge.setAttribute('role', 'note');
    adultBadge.setAttribute('aria-label', 'Something for adults (18+) is on air now');
    adultBadge.setAttribute('data-adult-badge', '');
    Object.assign(adultBadge.style, {
      position: 'fixed', right: '18px', bottom: '14px', zIndex: '99000', pointerEvents: 'none', // 13.060: below the uHub (100000) (~~2147483000~~)
      font: '900 64px/1 Arial Black, Arial, Helvetica, sans-serif', color: '#ffffff', letterSpacing: '1px',
      webkitTextStroke: '5px #000000', paintOrder: 'stroke fill', textShadow: '0 0 3px #000, 0 2px 8px rgba(0,0,0,0.6)',
    } as Partial<CSSStyleDeclaration>);
    document.body.appendChild(adultBadge);
  }
  adultBadge.style.display = 'block';
}
export const getRadioState = () => state;
export const subscribeRadio = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useRadio = () => useSyncExternalStore(subscribeRadio, getRadioState);

// ---------------------------------------------------------------- clock + polling

let serverOffsetMs = 0; // server time - this device's time
export const serverNow = () => Date.now() + serverOffsetMs;
const GAP_MS = 3_000;
let pollTimer: number | null = null;
let polling = false;
let signedIn = false;
let lastPollAt = 0;

export async function refreshRadio() {
  if (polling) return;
  polling = true;
  try {
    const response = await fetch('/api/unionradio/now', { credentials: 'include', cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json();
    const parsed = Date.parse(data.serverTime);
    if (Number.isFinite(parsed)) serverOffsetMs = parsed - Date.now();
    lastPollAt = Date.now();
    set({
      channels: data.channels || [], talksWaiting: data.talksWaiting || 0, goLivesWaiting: data.goLivesWaiting || 0, nextChangeAt: data.nextChangeAt || null,
      reminders: data.reminders || [], favoriteBroadcastIds: data.favoriteBroadcastIds || [], followedHostIds: data.followedHostIds || [], loaded: true,
    });
    followChannels();
  } catch {
    /* offline for a moment: the next poll tries again */
  } finally {
    polling = false;
    schedulePoll();
  }
}

/** Every 8 s while you listen live or have UnionRadio open ("Air now" shows up within 10 s); otherwise only for reminders. */
const FRONT_PAGE_CHECK_MS = 60_000; // 13.060: /now is small (about 15 ms)
function schedulePoll() {
  if (pollTimer) window.clearTimeout(pollTimer);
  pollTimer = null;
  const active = state.mode === 'live' || state.viewOpen;
  // 13.060 (Salem I): the front page (uHub closed, tab visible) checks lightly, so the +18 badge knows what airs.
  const frontPage = !state.hubOpen && typeof document !== 'undefined' && !document.hidden;
  let delay = active ? 8_000 : frontPage ? FRONT_PAGE_CHECK_MS : Infinity;
  const nextChange = state.nextChangeAt ? Date.parse(state.nextChangeAt) - serverNow() + 400 : Infinity;
  if ((active || frontPage) && nextChange > 0) delay = Math.min(delay, nextChange);
  const nextReminder = state.reminders.map(r => Date.parse(r.scheduled_at) - serverNow() + 600).filter(ms => ms > -60_000).sort((a, b) => a - b)[0];
  if (nextReminder !== undefined) delay = Math.min(delay, Math.max(nextReminder, 500), 5 * 60_000);
  if (!Number.isFinite(delay)) return;
  pollTimer = window.setTimeout(() => { void refreshRadio(); }, Math.max(500, delay));
}

/** Called by the UnionRadio screen (open/closed) and by the sign-in watcher. */
export function setRadioViewOpen(open: boolean) {
  set({ viewOpen: open });
  if (open && Date.now() - lastPollAt > 4_000) void refreshRadio();
  else schedulePoll();
}
export function setRadioSignedIn(isSignedIn: boolean) {
  if (signedIn === isSignedIn) return;
  signedIn = isSignedIn;
  // Signed-in members need their reminders even when UnionRadio is closed: one light check, then timers only.
  if (isSignedIn) window.setTimeout(() => { if (!state.loaded) void refreshRadio(); }, 4_000);
}

// ---------------------------------------------------------------- the audio element

// ~~let audio: HTMLAudioElement | null = null;~~ (out of date, 13.059: one <video> element plays sound and video alike, so a Go-Live! or a
// unionTV#15 episode is the same player; a sound file in a <video> plays exactly like in an <audio>.)
let audio: HTMLVideoElement | null = null;
/** 13.059: the screen that shows the picture (RadioVideoStage) borrows the player while a video is on; otherwise it hides in <body>. */
export const radioMediaElement = () => player();
const retriedOnce = new Set<number>(); // 13.058: an episode whose file failed once gets one more try before it is skipped
let gapTimer: number | null = null;
let intentPlaying = false; // the listener wants sound (pressed Listen and not Pause)

function player() {
  if (audio) return audio;
  // ~~audio = document.createElement('audio');~~ (out of date, 13.059)
  audio = document.createElement('video');
  audio.playsInline = true; // iPhone: play inside the page, not full screen
  audio.setAttribute('playsinline', '');
  audio.preload = 'auto';
  audio.setAttribute('data-union-radio-player', 'engine');
  audio.setAttribute('aria-hidden', 'true');
  audio.style.display = 'none';
  audio.volume = state.volume;
  audio.muted = isSiteMuted() || mutedWatch; // 22.033
  document.body.appendChild(audio);
  // 22.033: switching site sound back on also ends muted watching (the person asked for sound).
  onSiteMuteChange(() => { if (!isSiteMuted()) setMutedWatch(false); if (audio) audio.muted = isSiteMuted() || mutedWatch; });
  audio.addEventListener('playing', () => {
    set({ status: 'playing', notice: '' });
    noteHeard(state.current?.id);
    if (state.current) reportPlayed(state.current); // 13.059 (Salem A): "it played" rows too, so a failure can be compared with a success
  });
  for (const name of ['loadstart', 'loadedmetadata', 'canplay', 'playing', 'waiting', 'stalled', 'suspend', 'error', 'ended', 'abort', 'emptied']) {
    audio.addEventListener(name, () => noteEvent(name)); // 13.059: the timeline sent with a problem report
  }
  audio.addEventListener('waiting', () => { if (intentPlaying) set({ status: 'loading' }); });
  audio.addEventListener('pause', () => { if (!intentPlaying && state.status === 'playing') set({ status: 'paused' }); });
  audio.addEventListener('ended', onEnded);
  audio.addEventListener('error', () => {
    const src = audio?.getAttribute('src');
    if (!audio || !src) return;
    const episode = state.current;
    // 13.058 (Salem D/R): an error left over from the file before (the engine already moved on) is not this episode's fault.
    // ~~if (!episode || episode.media_url !== src) return;~~ (out of date, 13.059: a retry adds ?retry=1 to the address)
    if (!episode || withoutRetry(episode.media_url) !== withoutRetry(src)) return;
    const why = `media error ${audio.error?.code ?? '?'}${audio.error?.message ? `: ${audio.error.message.slice(0, 140)}` : ''}`;
    // 13.058: one quiet retry first (a dropped connection or a busy file usually plays on the second try).
    if (!retriedOnce.has(episode.id)) {
      retriedOnce.add(episode.id);
      set({ status: 'loading' });
      const at: 'live' | number = state.mode === 'live' && !state.behindLive ? 'live' : (state.positions[episode.id] ?? audio.currentTime ?? 0);
      audio.removeAttribute('src');
      audio.load();
      window.setTimeout(() => { if (state.current?.id === episode.id && intentPlaying) void startAudio(episode, at); }, 700);
      return;
    }
    reportPlayProblem(episode, `browser could not play it (${why}; file ${src.split('/').pop()}; after one retry)`);
    void sendDiagnostics(episode, `media error after one retry (${why})`, false);
    set({ status: 'error', notice: 'This episode could not be played. Moving on…' });
    onEnded();
  });
  // Your own timeline: remember where you are (for coming back to this channel later).
  audio.addEventListener('timeupdate', () => {
    if (!audio || !state.current || !state.behindLive) return;
    state.positions[state.current.id] = audio.currentTime;
  });
  return audio;
}

function expectedOffsetSeconds(episode: RadioEpisode) {
  const start = Date.parse(episode.scheduled_at || '');
  return Number.isFinite(start) ? Math.max(0, (serverNow() - start) / 1000) : 0;
}

/** 13.054: tells the server a listener could not play an episode (Traffic → UnionRadio → problems). Once per episode per visit. */
const reportedProblems = new Set<number>();
function reportPlayProblem(episode: RadioEpisode | null, what: string) {
  if (!episode || reportedProblems.has(episode.id)) return;
  reportedProblems.add(episode.id);
  void fetch('/api/unionradio/play-problem', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ episodeId: episode.id, what }) }).catch(() => undefined);
}

// ---------------------------------------------------------------- 13.059 (Salem A): heavy play logs
// "make it log heavy we need to catch why its not working". Every problem (and the first good play of each item per visit) is sent
// to /api/unionradio/play-problem with: the event timeline of the player, what this browser says it can play, the player's state
// and error, and the file's own headers (type, size, range). Kept 90 days (problems) / 7 days (good plays) in logs.sqlite,
// shown in Traffic → unionTV + diagnostics. Undo: make sendDiagnostics return at once.
const withoutRetry = (url: string | null | undefined) => String(url || '').replace(/[?&]retry=\d+$/, '');
let timeline: string[] = [];
let timelineStart = 0;
function noteEvent(name: string) {
  if (!timelineStart) timelineStart = performance.now();
  timeline.push(`${Math.round(performance.now() - timelineStart)}ms ${name}`);
  if (timeline.length > 60) timeline = timeline.slice(-60);
}
function resetTimeline(what: string) {
  timeline = [];
  timelineStart = performance.now();
  noteEvent(what);
}
const reportedPlays = new Set<number>();
function reportPlayed(episode: RadioEpisode) {
  if (reportedPlays.has(episode.id)) return;
  reportedPlays.add(episode.id);
  void sendDiagnostics(episode, 'played', true);
}
async function sendDiagnostics(episode: RadioEpisode, what: string, ok: boolean) {
  try {
    const el = audio;
    const probe = document.createElement('video');
    const canPlay: Record<string, string> = {};
    for (const type of ['audio/webm; codecs="opus"', 'audio/ogg; codecs="opus"', 'audio/mp4; codecs="mp4a.40.2"', 'audio/mpeg', 'audio/wav',
      'video/mp4; codecs="avc1.42E01E, mp4a.40.2"', 'video/webm; codecs="vp8, opus"', 'video/webm; codecs="vp9, opus"']) canPlay[type] = probe.canPlayType(type) || 'no';
    let headers: Record<string, string | number> = {};
    if (!ok && episode.media_url) {
      const started = performance.now();
      try {
        const answer = await fetch(withoutRetry(episode.media_url), { headers: { Range: 'bytes=0-1' }, credentials: 'include', cache: 'no-store' });
        headers = { status: answer.status, type: answer.headers.get('content-type') || '', range: answer.headers.get('content-range') || '',
          length: answer.headers.get('content-length') || '', acceptRanges: answer.headers.get('accept-ranges') || '', ms: Math.round(performance.now() - started) };
      } catch (error) {
        headers = { fetchError: String((error as Error)?.message || error).slice(0, 120) };
      }
    }
    const detail = {
      kind: episode.kind, mediaKind: episode.media_kind || 'audio', file: withoutRetry(episode.media_url).split('/').pop(), src: el?.currentSrc?.split('/').pop() || '',
      readyState: el?.readyState, networkState: el?.networkState, errorCode: el?.error?.code ?? null, errorMessage: el?.error?.message?.slice(0, 200) || '',
      currentTime: el ? Math.round(el.currentTime * 10) / 10 : null, duration: el && Number.isFinite(el.duration) ? Math.round(el.duration) : null,
      muted: el?.muted, siteMuted: isSiteMuted(), mode: state.mode, status: state.status, retried: retriedOnce.has(episode.id),
      timeline: timeline.slice(-40), canPlay, headers, online: navigator.onLine, phone: isPhone(), visible: document.visibilityState,
    };
    await fetch('/api/unionradio/play-problem', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ episodeId: episode.id, what, ok, detail }) });
  } catch {
    /* logging must never break the radio */
  }
}

/** at: 'live' = the live moment; 'start' = from the beginning; a number = from that second (your own timeline). */
async function startAudio(episode: RadioEpisode, at: 'live' | 'start' | number) {
  const live = at === 'live';
  if (heldBack(episode)) { showHidden(episode); return; } // 13.055
  const el = player();
  if (!episode.media_url) return;
  intentPlaying = true;
  const sameFile = el.getAttribute('src') === episode.media_url;
  set({ current: episode, status: 'loading' });
  if (!sameFile) {
    // if (preload && preload.getAttribute('src') === episode.media_url) preload.removeAttribute('src'); // OUT OF DATE (13.058), DELETE before the push
    resetTimeline(`start ${episode.kind} #${episode.id}`);
    el.src = episode.media_url;
  }
  setVideoShowing(isVideoItem(episode)); // 13.059: the unionTV screen shows the picture
  const seek = () => {
    if (live) {
      const offset = expectedOffsetSeconds(episode);
      if (Math.abs(el.currentTime - offset) > 2) el.currentTime = offset;
    } else if (typeof at === 'number') {
      if (Math.abs(el.currentTime - at) > 0.5) el.currentTime = Math.max(0, at);
    } else if (!sameFile) {
      el.currentTime = 0;
    }
  };
  if (el.readyState >= 1) seek();
  else el.addEventListener('loadedmetadata', seek, { once: true });
  updateMediaSession(episode);
  try {
    connectLevelMeter();
    await el.play();
  } catch (error) {
    if ((error as Error)?.name === 'NotAllowedError') set({ status: 'blocked', notice: 'Tap Listen to start the sound (your browser asked for a tap first).' });
    // ~~else if ((error as Error)?.name !== 'AbortError') { reportPlayProblem(…); set({ status: 'error', … }); }~~ (out of date, 13.059 Salem A:
    // a "could not start" now gets one fresh try first, with a new address so no half-loaded copy is reused, and every detail is logged)
    else if ((error as Error)?.name !== 'AbortError') {
      const name = (error as Error)?.name || 'unknown';
      noteEvent(`play() refused: ${name} ${(error as Error)?.message?.slice(0, 80) || ''}`);
      void sendDiagnostics(episode, `play() refused (${name})${retriedOnce.has(episode.id) ? ' after one retry' : ''}`, false);
      if (!retriedOnce.has(episode.id) && episode.media_url) {
        retriedOnce.add(episode.id);
        set({ status: 'loading', notice: '' });
        const resumeAt: 'live' | number = live ? 'live' : (typeof at === 'number' ? at : 0);
        el.removeAttribute('src');
        el.load();
        window.setTimeout(() => {
          if (state.current?.id !== episode.id || !intentPlaying) return;
          void startAudio({ ...episode, media_url: `${withoutRetry(episode.media_url)}${episode.media_url!.includes('?') ? '&' : '?'}retry=1` }, resumeAt);
        }, 800);
        return;
      }
      reportPlayProblem(episode, `the sound could not start (${name})`);
      set({ status: 'error', notice: isVideoItem(episode) ? 'The video could not start.' : 'The sound could not start.' });
    }
  }
}

function stopAudio() {
  intentPlaying = false;
  setVideoShowing(false);
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  if (gapTimer) window.clearTimeout(gapTimer);
  gapTimer = null;
  setLevel(0);
}

// ---------------------------------------------------------------- choosing what plays (live)

const talkChannel = () => state.channels.find(c => c.kind === 'talk') || null;
const channelOf = (episodeId: number) => state.channels.find(c => c.episode?.id === episodeId) || null;

/** Your favorite or followed broadcaster's show if one is on air, otherwise Channel 1. */
function defaultChannel() {
  const favorite = state.channels.find(c => c.episode && c.kind === 'episode'
    && (state.favoriteBroadcastIds.includes(c.episode.broadcast_id) || state.followedHostIds.includes(c.episode.user_id)));
  return favorite || state.channels.find(c => c.episode) || null;
}

/** 13.054: shows that came on air on a channel you are not on get a "New" note on the channel arrows. */
let knownOnAir: Set<number> | null = null;
function noteFreshChannels() {
  const ids = state.channels.map(c => c.episode?.id).filter((id): id is number => !!id);
  if (!knownOnAir) { knownOnAir = new Set(ids); return; }
  const added = ids.filter(id => !knownOnAir!.has(id) && id !== state.current?.id);
  ids.forEach(id => knownOnAir!.add(id));
  const fresh = [...state.fresh.filter(id => ids.includes(id)), ...(state.mode === 'live' ? added : [])];
  if (fresh.length !== state.fresh.length || fresh.some((id, i) => id !== state.fresh[i])) set({ fresh });
}

/** Keeps an episode you are still in (paused / rewound) as your own channel after its air time ends. At most 5. */
function hold(episode: RadioEpisode | null) {
  if (!episode || channelOf(episode.id) || state.held.some(e => e.id === episode.id)) return;
  set({ held: [episode, ...state.held].slice(0, 5) });
}
function forget(episodeId: number) {
  const positions = { ...state.positions };
  delete positions[episodeId];
  set({ positions, held: state.held.filter(e => e.id !== episodeId) });
}

/** After every poll: keep playing what you chose; never cut a playing episode off; pick again only when it ended. */
function followChannels() {
  fireDueReminders();
  noteFreshChannels();
  if (state.mode !== 'live') return;
  if (gapTimer) return; // a 3-second gap is running; it decides when it ends
  const playing = state.current;
  // 13.059 (Salem B.2.1): muted watching (watchVideoMuted) follows videos only; it ends when no video is on, and turns into normal
  // listening as soon as the site is unmuted.
  // ~~turns into normal listening as soon as the site is unmuted~~ (out of date, 22.033: the site starts unmuted, so muted watching ends
  // when the person asks for sound: Unmute, "Tap for sound", Listen, a pick, or the site speaker switched back on; see soundOn()).
  if (mutedWatch) {
    const still = playing ? channelOf(playing.id) : null;
    if (still?.episode && isVideoItem(still.episode)) return;
    const video = firstVideoChannel();
    if (video?.episode) { void tuneEpisode(video.episode, video.episode.id); return; }
    setMutedWatch(false);
    stopAudio();
    set({ mode: 'off', current: null, status: 'idle', tunedTo: null, notice: '' });
    return;
  }
  // 13.054: on your own timeline (paused / rewound / restarted) nothing interrupts you, even after the air time ends.
  if (playing && state.behindLive) {
    hold(playing);
    preloadNextTalk();
    return;
  }
  const stillOn = playing ? channelOf(playing.id) : null;
  // 13.055: it became hidden while you listened (5+ net 👎): the sound stops until you click "Play anyway".
  if (stillOn?.episode && heldBack(stillOn.episode)) {
    if (state.status !== 'hidden') showHidden(stillOn.episode);
    else set({ current: stillOn.episode });
    return;
  }
  if (stillOn && stillOn.episode) {
    // Correct drift (a slow connection, a laptop that slept): back to the live moment if more than 4 s off.
    const el = player();
    const offset = expectedOffsetSeconds(stillOn.episode);
    if (intentPlaying && el.readyState >= 1 && Math.abs(el.currentTime - offset) > 4) el.currentTime = offset;
    preloadNextTalk();
    return;
  }
  if (state.lockTalk || state.tunedTo === 'talk') {
    const talk = talkChannel();
    if (talk?.episode) { void tuneEpisode(talk.episode, 'talk'); return; }
    if (state.lockTalk) { holdSilent('Channel 2 is locked: waiting for the next talk.'); preloadNextTalk(); return; }
  }
  if (typeof state.tunedTo === 'number') {
    const chosen = channelOf(state.tunedTo);
    if (chosen?.episode) { void tuneEpisode(chosen.episode, state.tunedTo); return; }
  }
  const next = defaultChannel();
  if (next?.episode) void tuneEpisode(next.episode, next.kind === 'talk' ? 'talk' : next.episode.id);
  else holdSilent('Nothing is on air right now. UnionRadio plays only what is scheduled.');
}

// ---------------------------------------------------------------- 13.059: the picture of a Go-Live! / unionTV#15 item
// Salem B.2.1: "videos start muted unless the site is unmuted". Someone who has not pressed Listen still sees an airing Go-Live! or
// unionTV#15 episode play, muted, in the takeover spots (phone: the "Coming Soon This Week!!!" spot; desktop: the takeover panel).
// It never interrupts anything you chose to play, never unmutes, and stops when no video is on.
let mutedWatch = false;
// 22.033 (Salem B, 2026-12-17): the site starts UNMUTED (Mute is only for people who pick it), so muted watching keeps its own mute:
// the player is muted while the site is muted OR while a video plays by itself (browsers only start a video by itself when it is muted).
const mutedWatchListeners = new Set<() => void>();
function setMutedWatch(on: boolean) {
  if (mutedWatch === on) return;
  mutedWatch = on;
  if (audio) audio.muted = isSiteMuted() || mutedWatch;
  mutedWatchListeners.forEach(listener => listener());
}
/** True while an airing video plays by itself, muted (the speaker buttons then offer sound). */
export const useRadioWatchingMuted = () => useSyncExternalStore(
  listener => { mutedWatchListeners.add(listener); return () => { mutedWatchListeners.delete(listener); }; }, () => mutedWatch);
/** 22.033: the person asked for sound (Unmute, "Tap for sound"): ends muted watching and turns site sound on. */
export function soundOn() {
  setMutedWatch(false);
  setSiteMuted(false);
  if (audio) audio.muted = isSiteMuted();
}
const firstVideoChannel = () => state.channels.find(c => isVideoItem(c.episode) && !isHiddenEpisode(c.episode)) || null;
export function watchVideoMuted() {
  // ~~if (!isSiteMuted() || ...)~~ (out of date, 22.033: the site starts unmuted; the video still starts muted, by its own mute)
  if (state.mode === 'replay' || (state.current && !mutedWatch)) return;
  const channel = firstVideoChannel();
  if (!channel?.episode || state.current?.id === channel.episode.id) return;
  setMutedWatch(true);
  void tuneEpisode(channel.episode, channel.episode.id);
}
let videoShowing = false;
const videoListeners = new Set<() => void>();
function setVideoShowing(on: boolean) {
  if (videoShowing === on) return;
  videoShowing = on;
  videoListeners.forEach(listener => listener());
}
/** True while the player holds a video (the screens then show RadioVideoStage). */
export const useRadioVideoShowing = () => useSyncExternalStore(
  listener => { videoListeners.add(listener); return () => { videoListeners.delete(listener); }; }, () => videoShowing);

function holdSilent(notice: string) {
  setVideoShowing(false);
  if (audio && audio.getAttribute('src')) { audio.pause(); audio.removeAttribute('src'); audio.load(); }
  setLevel(0);
  set({ current: null, status: 'silent', notice });
  updateMediaSession(null);
}

/** Tunes in: at the live moment, or (13.054) where you left this episode if you had paused or rewound it. */
async function tuneEpisode(episode: RadioEpisode, tunedTo: number | 'talk') {
  const saved = state.positions[episode.id];
  set({ mode: 'live', tunedTo, behindLive: saved !== undefined, fresh: state.fresh.filter(id => id !== episode.id) });
  await startAudio(episode, saved !== undefined ? saved : 'live');
}

/** Before leaving the episode you are on: if you were behind live, remember where (and keep it as your channel). */
function leaveCurrent() {
  const current = state.current;
  if (!current || !state.behindLive || state.mode !== 'live') return;
  const el = player();
  set({ positions: { ...state.positions, [current.id]: el.currentTime } });
  hold(current);
}

function onEnded() {
  if (gapTimer) return;
  setLevel(0);
  // 13.054: you heard it to the end on your own timeline: back to following the live channels.
  if (state.mode === 'live' && state.current) forget(state.current.id);
  set({ status: 'gap', behindLive: false });
  // The 3-second gap between two things on air, with the next one already loading.
  gapTimer = window.setTimeout(() => {
    gapTimer = null;
    if (state.mode === 'replay') { void playReplayIndex(state.replayIndex + 1); return; }
    set({ current: null });
    void refreshRadio();
  }, GAP_MS);
  if (state.mode === 'replay') {
    const next = state.replayQueue[state.replayIndex + 1];
    if (next?.media_url) preloadFile(next.media_url, next.duration_seconds);
  } else {
    preloadNextTalk(true);
  }
}

/** 13.058: "up next" is downloaded into the browser cache (files are cached 7 days), so it starts without a pause. Only files up to
 *  15 minutes (talks are at most 10); longer episodes just start streaming. */
const warmed = new Set<string>();
function preloadFile(url: string, seconds?: number | null) {
  if (warmed.has(url) || (seconds ?? 0) > 15 * 60) return;
  warmed.add(url);
  void fetch(url, { credentials: 'include' }).then(r => (r.ok ? r.blob() : undefined)).catch(() => { warmed.delete(url); });
}

/** "Up next" on the talk channel is loaded in the background in the last seconds, so it starts without a pause. */
function preloadNextTalk(force = false) {
  const talk = talkChannel();
  const next = talk?.upNext;
  if (!next?.media_url || !(state.tunedTo === 'talk' || state.lockTalk)) return;
  const startsIn = Date.parse(next.scheduled_at || '') - serverNow();
  if (force || startsIn < 15_000) preloadFile(next.media_url, next.duration_seconds);
}

// ---------------------------------------------------------------- what the screens call

/** Listen: live, on the channel you pick (or the default one). Turns site sound on: you asked to hear it. */
export function listenLive(target?: number | 'talk') {
  afterPick = null;
  setMutedWatch(false); // 13.059: a real Listen
  setSiteMuted(false);
  if (gapTimer) { window.clearTimeout(gapTimer); gapTimer = null; }
  if (state.current && (target === undefined || target === 'talk' || target !== state.current.id)) leaveCurrent();
  set({ mode: 'live', tunedTo: target ?? null, notice: '', replayQueue: [], replayLabel: '', behindLive: false });
  if (target === 'talk') {
    const talk = talkChannel();
    if (talk?.episode) void tuneEpisode(talk.episode, 'talk');
    else holdSilent(state.lockTalk ? 'Channel 2 is locked: waiting for the next talk.' : 'No talk is on right now.');
  } else if (typeof target === 'number') {
    const chosen = channelOf(target);
    const held = state.held.find(e => e.id === target);
    if (chosen?.episode) void tuneEpisode(chosen.episode, target);
    else if (held) void tuneEpisode(held, target); // 13.054: one of your own (paused/rewound) channels
  } else {
    set({ current: null });
    followChannels();
  }
  void refreshRadio();
}

export function stopRadio() {
  afterPick = null;
  setMutedWatch(false); // 13.059
  stopAudio();
  set({ mode: 'off', current: null, status: 'idle', tunedTo: null, notice: '', replayQueue: [], replayLabel: '', behindLive: false, held: [], positions: {}, fresh: [] });
  updateMediaSession(null);
  schedulePoll();
}

export function pauseOrResume() {
  const el = player();
  if (state.mode === 'off') { listenLive(); return; }
  if (intentPlaying && !el.paused) {
    intentPlaying = false;
    el.pause();
    // 13.054 (Salem): pausing puts you on your own timeline: Play continues from here ("Go live" jumps to the live moment).
    if (state.mode === 'live' && state.current) set({ behindLive: true, positions: { ...state.positions, [state.current.id]: el.currentTime } });
    set({ status: 'paused' });
    setLevel(0);
  } else if (state.current) {
    setSiteMuted(false);
    const at = state.mode === 'live' && !state.behindLive ? 'live' : (el.getAttribute('src') === state.current.media_url ? el.currentTime : (state.positions[state.current.id] ?? 'start'));
    void startAudio(state.current, at);
  } else {
    listenLive();
  }
}

/** 13.054 <Rewind: 10 seconds back, then keeps playing (live listeners move onto their own timeline). */
export function rewindRadio(seconds = 10) {
  const el = player();
  if (!state.current || !el.getAttribute('src')) return;
  const at = Math.max(0, el.currentTime - seconds);
  el.currentTime = at;
  if (state.mode === 'live') set({ behindLive: true, positions: { ...state.positions, [state.current.id]: at } });
  if (el.paused) void startAudio(state.current, at);
}

/** 13.054 <<Rewind: back to the start of this episode. Nothing will cut you off before it ends. */
export function restartEpisode() {
  const el = player();
  if (!state.current || !el.getAttribute('src')) return;
  el.currentTime = 0;
  if (state.mode === 'live') set({ behindLive: true, positions: { ...state.positions, [state.current.id]: 0 } });
  if (el.paused) void startAudio(state.current, 0);
}

/** 13.054 Go live: back to the live moment of this channel (or, if its air time already ended, to what is on now). */
export function goLive() {
  const current = state.current;
  if (!current || state.mode !== 'live') { listenLive(); return; }
  forget(current.id);
  set({ behindLive: false });
  const channel = channelOf(current.id);
  if (channel?.episode) void startAudio(channel.episode, 'live');
  else { set({ current: null }); followChannels(); }
}

/** Seconds you are behind the live moment (0 when live or in replay). */
export function secondsBehindLive() {
  if (state.mode !== 'live' || !state.behindLive || !state.current || !audio) return 0;
  return Math.max(0, expectedOffsetSeconds(state.current) - audio.currentTime);
}
/** Where the sound is now, in seconds (for the time shown next to the rewind buttons). */
export const radioPosition = () => (audio && audio.getAttribute('src') ? audio.currentTime : 0);

export function setTalkLock(locked: boolean) {
  writeLocal(LOCK_KEY, locked ? '1' : '0');
  set({ lockTalk: locked });
  if (locked) listenLive('talk');
  else if (state.mode === 'live' && !state.current) followChannels();
}

export function setRadioVolume(volume: number) {
  const v = Math.min(1, Math.max(0, volume));
  writeLocal(VOLUME_KEY, String(v));
  set({ volume: v });
  if (audio) audio.volume = v;
}

/** Replay one archived episode, or a whole list (a tag station plays its best one after another). */
export function playReplay(queue: RadioEpisode[], index = 0, label = '') {
  setMutedWatch(false); // 13.059
  if (!queue.length) return;
  afterPick = null;
  setSiteMuted(false);
  if (gapTimer) { window.clearTimeout(gapTimer); gapTimer = null; }
  leaveCurrent();
  set({ mode: 'replay', tunedTo: null, replayQueue: queue, replayLabel: label, notice: '', behindLive: false });
  void playReplayIndex(index);
  schedulePoll();
}

/** 13.058 (Salem O): "Play All" of a broadcast. The radio you had on stops, the episodes play in the order given, and when they are
 *  done the radio you had on carries on (live). */
export function playAll(queue: RadioEpisode[], label: string) {
  const wasLive = state.mode === 'live' && (state.status === 'playing' || state.status === 'loading');
  const target = wasLive ? state.tunedTo : null;
  playReplay(queue, 0, label);
  if (wasLive) afterPick = { target };
}

async function playReplayIndex(index: number) {
  const episode = state.replayQueue[index];
  if (!episode) {
    // 13.056 (Salem E): a tile you clicked finished: the radio you had on before carries on (live again).
    const back = afterPick;
    afterPick = null;
    if (back) { listenLive(back.target === 'talk' || (typeof back.target === 'number' && state.channels.some(c => c.episode?.id === back.target)) ? back.target : undefined); return; }
    set({ notice: state.replayLabel ? `${state.replayLabel} finished.` : '' });
    stopRadio();
    return;
  }
  set({ replayIndex: index });
  await startAudio(episode, 'start');
}

/**
 * 13.056 (Salem E): a tile (or a shared link) was clicked: play that one now. If live radio was playing, it is paused for it
 * and comes back (live) when this one ends. Choosing anything else in between forgets the way back.
 */
let afterPick: { target: number | 'talk' | null } | null = null;
export function playPicked(episode: RadioEpisode) {
  setMutedWatch(false); // 13.059
  const wasLive = state.mode === 'live' && (state.status === 'playing' || state.status === 'loading');
  const target = wasLive ? state.tunedTo : null;
  playReplay([episode], 0, 'Your pick');
  afterPick = wasLive ? { target } : null;
}

export function nextInReplay(step: 1 | -1) {
  if (state.mode === 'replay') void playReplayIndex(Math.max(0, state.replayIndex + step));
}

/** Channel up / down (headphones' next/previous buttons do this while live). */
export function changeChannel(step: 1 | -1) {
  const list = dialList();
  if (!list.length) return;
  const at = list.findIndex(c => (c.target === 'talk' ? state.tunedTo === 'talk' : c.target === state.current?.id));
  const next = list[(at + step + list.length) % list.length];
  listenLive(next.target);
}

/** The channel dial in order: live channels, then your own held episodes (13.054). `fresh` = came on while you were away. */
export function dialList() {
  const live = state.channels.filter(c => c.episode || c.kind === 'talk').map(c => ({
    target: (c.kind === 'talk' ? 'talk' : c.episode!.id) as number | 'talk', number: c.number as number | null, episode: c.episode, fresh: !!c.episode && state.fresh.includes(c.episode.id),
  }));
  const own = state.held.filter(e => !channelOf(e.id)).map(e => ({ target: e.id as number | 'talk', number: null as number | null, episode: e as RadioEpisode | null, fresh: false }));
  return [...live, ...own];
}

/** 13.054: how many "New" channels each arrow leads to (so the note sits on the right arrow). */
export function freshDirection(): { next: number; previous: number } {
  const list = dialList();
  const at = list.findIndex(c => (c.target === 'talk' ? state.tunedTo === 'talk' : c.target === state.current?.id));
  let next = 0;
  let previous = 0;
  list.forEach((c, i) => {
    if (!c.fresh) return;
    if (at < 0 || i > at) next += 1; else previous += 1;
  });
  return { next, previous };
}

/** 13.054 (profile Top 3 preview): pauses the radio for a preview; returns whether it was playing. */
export function pauseForPreview() {
  const el = audio;
  const was = !!el && intentPlaying && !el.paused;
  if (was) pauseOrResume();
  return was;
}
/** …and carries on afterwards, only if it was playing before (never starts sound that was not on). */
export function resumeAfterPreview(wasPlaying: boolean) {
  if (wasPlaying && state.current && !(intentPlaying && audio && !audio.paused)) pauseOrResume();
}

/** 13.054: the uHub window opened/closed (App.tsx). The big U pulses only while it is closed (13.055: or see-through). */
export function setRadioHubOpen(open: boolean) {
  if (state.hubOpen === open) return;
  set({ hubOpen: open });
  if (!open) schedulePoll(); // 13.060: back on the front page: the light check resumes
  if (hubCovers()) stopLevelMeter();
  else if (intentPlaying && audio && !audio.paused) connectLevelMeter();
}

/** 13.055 (Salem): "Toggle transparency" makes the uHub see-through, so the big U can be seen: then it pulses too. */
let hubSeeThrough = false;
const hubCovers = () => state.hubOpen && !hubSeeThrough;
export function setRadioHubSeeThrough(seeThrough: boolean) {
  if (hubSeeThrough === seeThrough) return;
  hubSeeThrough = seeThrough;
  if (hubCovers()) stopLevelMeter();
  else if (intentPlaying && audio && !audio.paused) connectLevelMeter();
}

/** Changes the copy of an episode the engine holds (after a vote or favorite), so every screen shows the same thing. */
export function patchRadioEpisode(id: number, patch: Partial<RadioEpisode>) {
  const fix = (e: RadioEpisode | null) => (e && e.id === id ? { ...e, ...patch } : e);
  set({
    current: fix(state.current),
    channels: state.channels.map(c => ({ ...c, episode: fix(c.episode), upNext: fix(c.upNext) })),
    replayQueue: state.replayQueue.map(e => fix(e)!),
  });
}

export function setRadioReminders(reminders: Reminder[]) {
  set({ reminders });
  schedulePoll();
}

// ---------------------------------------------------------------- reminders

const fired = new Set<number>();
/** At air time, a reminded episode switches you to its channel (if you are on the site). */
function fireDueReminders() {
  for (const reminder of state.reminders) {
    if (fired.has(reminder.episode_id)) continue;
    const startsIn = Date.parse(reminder.scheduled_at) - serverNow();
    if (startsIn > 0 || startsIn < -60_000) continue;
    const channel = channelOf(reminder.episode_id);
    if (!channel?.episode) continue;
    fired.add(reminder.episode_id);
    set({ notice: `Reminder: "${channel.episode.name}" is on now. Switched you to Channel ${channel.number}.` });
    listenLive(reminder.episode_id);
  }
}

// ---------------------------------------------------------------- lock screen + headphones (Media Session)

function updateMediaSession(episode: RadioEpisode | null) {
  if (!('mediaSession' in navigator)) return;
  const session = navigator.mediaSession;
  if (!episode) { session.metadata = null; session.playbackState = 'none'; return; }
  const channel = state.mode === 'live' ? channelOf(episode.id) : null;
  const artwork = episode.cover || episode.host_picture_url || '';
  try {
    session.metadata = new MediaMetadata({
      title: episode.name,
      artist: episode.kind === 'talk' ? `Talk · ${episode.host_username || ''}` : `${episode.broadcast_name || 'UnionRadio'} · ${episode.host_username || ''}`,
      album: channel ? `UnionRadio · Channel ${channel.number}` : (state.replayLabel || 'UnionRadio archive'),
      artwork: artwork ? [{ src: new URL(artwork, location.origin).href, sizes: '512x512' }] : [],
    });
    session.playbackState = 'playing';
    session.setActionHandler('play', () => pauseOrResume());
    session.setActionHandler('pause', () => pauseOrResume());
    session.setActionHandler('stop', () => stopRadio());
    session.setActionHandler('nexttrack', () => (state.mode === 'replay' ? nextInReplay(1) : changeChannel(1)));
    session.setActionHandler('previoustrack', () => (state.mode === 'replay' ? nextInReplay(-1) : changeChannel(-1)));
    session.setActionHandler('seekbackward', () => rewindRadio(10)); // 13.054: lock-screen / headphone back-10-seconds
  } catch {
    /* older browsers: no lock-screen controls, playback is unchanged */
  }
}

// ---------------------------------------------------------------- radio wall: the big U pulses with the sound

let meterReady = false;
let analyser: AnalyserNode | null = null;
let context: AudioContext | null = null;
let meterFrame = 0;
let smoothed = 0;
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
// Phones: listening through the Web Audio meter would stop the sound on the lock screen, so phones get a gentle
// steady pulse instead of a measured one (README 13.053).
const isPhone = () => window.matchMedia?.('(pointer: coarse)').matches;

function ensureWallStyle() {
  if (document.getElementById('uhub-radio-wall-style')) return;
  const style = document.createElement('style');
  style.id = 'uhub-radio-wall-style';
  style.textContent = `
    html.uhub-radio-on #uhub-body-avatar .uhub-body-avatar-image {
      transform: scale(calc(1 + var(--uhub-radio-level, 0) * 0.07));
      filter: drop-shadow(0 0 calc(var(--uhub-radio-level, 0) * 38px) rgba(249, 115, 22, 0.8));
      transition: transform 0.35s ease-out, filter 0.35s ease-out;
    }
    html.uhub-radio-on.uhub-radio-steady #uhub-body-avatar .uhub-body-avatar-image { animation: uhub-radio-breathe 2.4s ease-in-out infinite; }
    @keyframes uhub-radio-breathe { 0%, 100% { transform: scale(1.005); } 50% { transform: scale(1.035); filter: drop-shadow(0 0 22px rgba(249,115,22,.7)); } }
    @media (prefers-reduced-motion: reduce) { html.uhub-radio-on #uhub-body-avatar .uhub-body-avatar-image { transform: none; animation: none; } }
  `;
  document.head.appendChild(style);
}

function setLevel(level: number) {
  const root = document.documentElement;
  if (level <= 0.001 || hubCovers()) {
    root.classList.remove('uhub-radio-on', 'uhub-radio-steady');
    root.style.removeProperty('--uhub-radio-level');
    return;
  }
  root.classList.add('uhub-radio-on');
  root.style.setProperty('--uhub-radio-level', level.toFixed(3));
}

/** 13.054: stops the pulse loop entirely while the uHub is open or nothing plays (nothing runs in the background). */
function stopLevelMeter() {
  if (meterFrame) cancelAnimationFrame(meterFrame);
  meterFrame = 0;
  smoothed = 0;
  setLevel(0);
}

function connectLevelMeter() {
  ensureWallStyle();
  if (reducedMotion()) return;
  if (isPhone()) {
    if (hubCovers()) return;
    document.documentElement.classList.add('uhub-radio-on', 'uhub-radio-steady');
    return;
  }
  try {
    if (!meterReady) {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      context = new Ctx();
      // Only plug the audio through Web Audio once the context really runs, otherwise the sound would be silent.
      if (context.state !== 'running') void context.resume();
      const source = context.createMediaElementSource(player());
      analyser = context.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);
      analyser.connect(context.destination);
      meterReady = true;
    } else if (context && context.state !== 'running') {
      void context.resume();
    }
  } catch {
    meterReady = true; // never try twice; the U just stays still
    analyser = null;
  }
  if (!analyser || meterFrame || hubCovers()) return;
  const data = new Uint8Array(analyser.fftSize);
  let last = 0;
  const tick = (time: number) => {
    meterFrame = requestAnimationFrame(tick);
    if (time - last < 100) return; // 10 times a second is enough for a slow pulse
    last = time;
    if (!analyser || !intentPlaying || player().paused) {
      stopLevelMeter(); // nothing playing: the loop stops (it starts again with the sound)
      return;
    }
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i += 1) { const v = (data[i] - 128) / 128; sum += v * v; }
    const rms = Math.sqrt(sum / data.length);
    smoothed = smoothed * 0.7 + Math.min(1, rms * 3.2) * 0.3;
    setLevel(Math.max(0.02, smoothed));
  };
  meterFrame = requestAnimationFrame(tick);
}

// ---------------------------------------------------------------- formatting helpers shared by the screens

export const localZoneName = () => {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'your time zone'; } catch { return 'your time zone'; }
};
/** "Mon, Dec 14, 8:00 PM EST": always in the listener's own time zone. */
export function formatAirTime(iso: string | null | undefined, withDate = true) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    ...(withDate ? { weekday: 'short', month: 'short', day: 'numeric' } : {}), hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  });
}
export function formatLength(seconds: number | null | undefined) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- 13.055: "I'm here" (Traffic → UnionRadio audience)
// Every 30 s: this tab's random id (the same one the site-health counters use, never the account), and the channel + episode
// it is playing right now, if any. Not sent when the browser asks sites not to track (Do Not Track / Global Privacy Control).
let presenceTimer: number | null = null;
function sendPresence() {
  if (optedOut()) return;
  const s = sessionId();
  if (!s) return;
  const playing = intentPlaying && !!audio && !audio.paused && state.current ? state.current : null;
  // 13.056 (Salem F): a hidden tab that plays nothing stays quiet (it drops off "on the site" after 75 s and says hello again when shown).
  if (!playing && typeof document !== 'undefined' && document.hidden) return;
  const ch = playing && state.mode === 'live' ? channelOf(playing.id)?.number ?? null : null;
  const body = JSON.stringify({ s, ch, ep: playing ? playing.id : null });
  void fetch('/api/unionradio/presence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, credentials: 'same-origin', keepalive: true })
    .catch(() => undefined);
}
export function startRadioPresence() {
  if (presenceTimer || typeof window === 'undefined') return;
  sendPresence();
  presenceTimer = window.setInterval(sendPresence, 30_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sendPresence(); }); // 13.056
  // Tell the server at once when listening starts or stops (not only every 30 s).
  let was = '';
  subscribeRadio(() => {
    const now = `${state.status === 'playing' ? state.current?.id : ''}`;
    if (now !== was) { was = now; sendPresence(); }
  });
}

// 13.060 (Salem I): one look at what airs 3 s after the page loads (members and visitors), so the front page's +18 badge can show; then
// schedulePoll keeps it fresh while the uHub is closed and the tab is visible.
if (typeof window !== 'undefined') {
  window.setTimeout(() => { if (!state.loaded) void refreshRadio(); }, 3_000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !pollTimer) schedulePoll(); });
}
