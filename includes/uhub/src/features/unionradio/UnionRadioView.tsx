// UnionRadio#15 screen (README 13.053; loaded only when opened). Tabs: On Air · Schedule · Archive · Favorites · My Broadcasts.
// Playback lives in lib/radio-engine.ts, so the sound keeps going when you leave this screen.
// 13.054: <Rewind / <<Rewind / Go live, your own channels ("Still playing for you"), "New" notes on the channel arrows,
// UnionRadio's own emojis, the 60-minute note on episode uploads, and the uploads are marked recorded / file for the log.
// 13.056 (Salem E): one row of tabs (emojis only on narrow screens); ~~the green Share tab~~ (out of date: its upload form is
// in My Broadcasts, and every episode / broadcast has its own Share link); List mode / Tile mode (tiles by default) instead
// of the time-zone sentence; a shared link (?unionradio=e123 / b45) opens here on that episode or broadcast.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/useAuth';
import {
  formatAirTime, formatLength, listenLive, localZoneName, playAll, playPicked, playReplay,
  serverNow, setRadioViewOpen, setTalkLock, refreshRadio, useRadio, type RadioEpisode,
} from '../../lib/radio-engine';
import { EpisodeCollection, RadioEpisodeCard, RadioFavorites, RadioIcon, RadioTile, ShareRadioButton, ViewModeButtons, broadcastColour, radioApi, useRadioViewMode } from './radio-ui';
import { barButton, useTick } from './NowPlayingBar'; // ~~NowPlayingBar~~ (13.058: not on this screen any more)
import { RadioTabRow, type RadioTab } from './radio-takeover'; // ~~TakeoverSettingSwitch~~ (13.058, Salem K/Q: only in Settings now)
import BroadcastEditor from './BroadcastEditor';
import type { RadioViewMode } from './radio-ui';
import { clearSharedRadio, takeSharedRadio, type SharedRadio } from './radio-share';
import { showUhubToast } from '../../lib/uhub-toast';
import { useSiteSettings } from '../../lib/site-settings';
import { useUploadPick, type UploadKind } from './radio-upload-pick';
import { RadioVideoStage } from './radio-video';

// 13.056 (Salem D): every episode and talk is at least 7 seconds (the server checks too).
const MIN_UPLOAD_SECONDS = 7;
const MIN_UPLOAD_TEXT = 'Min Upload Time: 7-Seconds Please';
/** The sound's length in seconds as the browser reads it, or null when it can't tell (then the server decides). */
function soundSeconds(file: Blob): Promise<number | null> {
  return new Promise(resolve => {
    const url = URL.createObjectURL(file);
    const probe = document.createElement(file.type.startsWith('video') ? 'video' : 'audio');
    const done = (value: number | null) => { URL.revokeObjectURL(url); resolve(value); };
    const timeout = window.setTimeout(() => done(null), 4000);
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => { window.clearTimeout(timeout); done(Number.isFinite(probe.duration) ? probe.duration : null); };
    probe.onerror = () => { window.clearTimeout(timeout); done(null); };
    probe.src = url;
  });
}

type Tab = RadioTab;

export default function UnionRadioView({ initialTab = 'air' }: { initialTab?: Tab; onOpenMyBroadcasts?: () => void }) {
  const [tab, setTab] = useState<Tab>(initialTab);
  useEffect(() => setTab(initialTab), [initialTab]);
  const [shared, setShared] = useState<SharedRadio | null>(() => takeSharedRadio());
  useEffect(() => { setRadioViewOpen(true); return () => setRadioViewOpen(false); }, []);
  return (
    <div className="flex h-full min-h-[420px] flex-col gap-2 overflow-hidden p-2 text-white" data-unionradio-view>
      {/* <NowPlayingBar /> OUT OF DATE, COMMENTED OUT (README 13.058, Salem D.2 + G): the controls sit left of the header's turning title,
          and "now playing" lives in the far-right UnionRadio#15 page (above Store 15). To be DELETED before the push. */}
      <RadioTabRow tab={tab} onPick={setTab} />
      {tab !== 'mine' && <ViewModeButtons />}
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {shared && <SharedRadioPanel shared={shared} onClose={() => { clearSharedRadio(); setShared(null); }} />}
        {tab === 'air' && <OnAirTab />}
        {tab === 'schedule' && <ScheduleTab />}
        {tab === 'archive' && <ArchiveTab />}
        {tab === 'favorites' && <RadioFavorites />}
        {tab === 'mine' && <MyBroadcastsTab />}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- 13.056: a shared link landed here

function SharedRadioPanel({ shared, onClose }: { shared: SharedRadio; onClose: () => void }) {
  const [episodes, setEpisodes] = useState<RadioEpisode[] | null>(null);
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const url = shared.kind === 'episode' ? `/api/unionradio/episodes/${shared.id}` : `/api/unionradio/broadcasts/${shared.id}`;
    radioApi<{ episode?: RadioEpisode; episodes?: RadioEpisode[]; broadcast?: { name: string; host_username: string | null } }>(url)
      .then(d => {
        if (d.episode) { setEpisodes([d.episode]); setTitle(d.episode.name); }
        else { setEpisodes((d.episodes || []).filter(e => !e.scheduled_at || Date.parse(e.scheduled_at) <= Date.now())); setTitle(`${d.broadcast?.name || 'Broadcast'} · ${d.broadcast?.host_username || ''}`); }
      })
      .catch(e => setError(e instanceof Error ? e.message : 'This link did not open.'));
  }, [shared]);
  return (
    <section className="mb-3 rounded border border-green-700 bg-green-950/30 p-2" data-radio-shared>
      <div className="mb-2 flex items-center gap-2">
        <RadioIcon name="shareLink" size={20} />
        <h3 className="min-w-0 flex-1 truncate text-sm font-bold">Shared with you{title ? `: ${title}` : ''}</h3>
        {shared.kind === 'broadcast' && !!episodes?.length && <button type="button" className={barButton} onClick={() => playReplay(episodes, 0, title)}><RadioIcon name="listen" size={16} /> Play all</button>}
        <button type="button" className={barButton} onClick={onClose} aria-label="Close the shared item">✕</button>
      </div>
      {error ? <p className="text-sm text-red-300">{error}</p>
        : !episodes ? <div className="uhub-skeleton h-24 w-full rounded" role="status" aria-label="Loading the shared item" />
          : !episodes.length ? <p className="text-sm text-gray-300">Nothing from this broadcast has aired yet.</p>
            : <EpisodeCollection episodes={episodes} compact={false} onReplay={i => (episodes.length === 1 ? playPicked(episodes[0]) : playReplay(episodes, i, title))} />}
    </section>
  );
}

// ---------------------------------------------------------------- On Air: the channels

function OnAirTab() {
  const radio = useRadio();
  const mode = useRadioViewMode();
  useTick(1000);
  const [upcoming, setUpcoming] = useState<RadioEpisode[]>([]);
  useEffect(() => {
    radioApi<{ episodes: RadioEpisode[] }>(`/api/unionradio/schedule?from=${encodeURIComponent(new Date().toISOString())}`)
      .then(d => setUpcoming(d.episodes.filter(e => e.kind !== 'talk').slice(0, 3))).catch(() => setUpcoming([]));
  }, [radio.nextChangeAt]);
  const talk = radio.channels.find(c => c.kind === 'talk');
  const tunedEpisodeId = radio.mode === 'live' ? radio.current?.id : null;
  const ownChannels = radio.held.filter(e => !radio.channels.some(c => c.episode?.id === e.id));
  if (!radio.loaded) return <div className="uhub-skeleton h-40 w-full rounded" role="status" aria-label="Loading UnionRadio" />;
  return (
    <div className="space-y-3">
      <RadioVideoStage className="aspect-video w-full" />
      {!!ownChannels.length && (
        <section className="rounded border border-gray-600 p-2" data-radio-own-channels>
          <h3 className="mb-1 text-sm font-bold text-gray-100">Still playing for you</h3>
          <p className="mb-2 text-xs text-gray-400">You paused or rewound these, so their air time ending did not cut you off. Continue where you left off.</p>
          <div className="grid gap-1">{ownChannels.map(e => (
            <div key={e.id} className={`flex items-center gap-2 rounded border px-2 py-1 text-sm ${tunedEpisodeId === e.id ? 'border-orange-500' : 'border-gray-800'}`}>
              <RadioIcon name={e.kind === 'talk' ? 'talk' : 'radio'} size={22} />
              <span className="min-w-0 flex-1 truncate">{e.name} <span className="text-xs text-gray-400">· {formatLength(radio.positions[e.id] || 0)} / {formatLength(e.duration_seconds)}</span></span>
              {tunedEpisodeId !== e.id && <button type="button" className={barButton} onClick={() => listenLive(e.id)}><RadioIcon name="listen" /> Continue</button>}
            </div>
          ))}</div>
        </section>
      )}
      {!radio.channels.length && (
        <div className="rounded border border-gray-700 p-4 text-center">
          <p className="font-bold">Nothing is on air right now.</p>
          <p className="text-sm text-gray-300">UnionRadio#15 and unionTV#15 play only what members share. Share-A-Thought, an episode, a Go-Live! or a TV episode in My Broadcasts, and it airs in seconds.</p>
        </div>
      )}
      {/* 13.058 (Salem A): in Tile mode the live channels sit side by side in a grid of small tiles (they stacked, one big tile each). */}
      <div className={mode === 'tiles' ? 'uhub-radio-channel-grid grid gap-2' : 'space-y-3'} data-radio-channel-list={mode}>
      {radio.channels.map(channel => {
        const tuned = channel.kind === 'talk' ? radio.mode === 'live' && radio.tunedTo === 'talk' : channel.episode?.id === tunedEpisodeId;
        return (
          <div key={`${channel.kind}-${channel.number}-${channel.episode?.id ?? 'silent'}`} className={`relative rounded border p-1 ${tuned ? 'border-orange-500' : 'border-transparent'}`} data-radio-channel={channel.number}>
            {channel.episode && radio.fresh.includes(channel.episode.id) && <span className="absolute right-2 top-2 z-[1] flex items-center gap-1 rounded bg-black/80 px-1 text-[10px] font-bold text-green-300"><RadioIcon name="fresh" size={18} /> NEW</span>}
            {channel.episode && radio.positions[channel.episode.id] !== undefined && !tuned && <p className="px-2 text-[11px] text-gray-400">You left this at {formatLength(radio.positions[channel.episode.id])}: Listen continues from there.</p>}
            {channel.kind === 'talk' && mode === 'tiles' && (
              <div className="mb-1 flex items-center gap-1 px-1 text-[11px]">
                <span className="font-bold text-cyan-300">CH {channel.number} · Talks · {radio.talksWaiting} waiting</span>
                <button type="button" onClick={() => setTalkLock(!radio.lockTalk)} aria-pressed={radio.lockTalk} data-radio-lock-talk title={radio.lockTalk ? 'Unlock Channel 2' : 'Lock Channel 2'}
                  aria-label={radio.lockTalk ? 'Unlock Channel 2' : 'Lock Channel 2'} className={`ml-auto rounded border px-1 ${radio.lockTalk ? 'border-cyan-400 bg-cyan-900' : 'border-gray-600 bg-transparent'}`}>
                  <RadioIcon name={radio.lockTalk ? 'lock' : 'unlock'} size={14} />
                </button>
              </div>
            )}
            {channel.kind === 'talk' && mode !== 'tiles' && (
              <div className="mb-1 flex flex-wrap items-center gap-2 px-2 text-sm">
                <span className="font-bold text-cyan-300">CHANNEL {channel.number} · Talks</span>
                <span className="text-xs text-gray-400">members sharing thoughts, first come first served · {radio.talksWaiting} waiting</span>
                <button type="button" onClick={() => setTalkLock(!radio.lockTalk)} aria-pressed={radio.lockTalk} data-radio-lock-talk
                  className={`ml-auto inline-flex items-center gap-1 rounded border px-2 py-1 text-xs ${radio.lockTalk ? 'border-cyan-400 bg-cyan-900 text-white' : 'border-gray-600 bg-transparent text-gray-200'}`}
                  title="Stay on the talk channel, even when it is quiet, until you unlock it">
                  <RadioIcon name={radio.lockTalk ? 'lock' : 'unlock'} size={16} /> {radio.lockTalk ? 'Unlock Channel 2' : 'Lock Channel 2'}
                </button>
              </div>
            )}
            {channel.kind === 'golive' && <p className="px-2 text-[11px] font-bold text-red-300">CH {channel.number} · Go-Live! · {radio.goLivesWaiting} waiting</p>}
            {channel.episode
              ? (mode === 'tiles' ? <RadioTile episode={channel.episode} live channelNumber={channel.number} /> /* ~~max-w-[16rem] wrapper~~ (13.058) */
                : <RadioEpisodeCard episode={channel.episode} live channelNumber={channel.number} />)
              : <div className="rounded border border-dashed border-gray-700 p-3 text-sm text-gray-300">
                  Between talks.{channel.upNext ? ` Next: "${channel.upNext.name}" by ${channel.upNext.host_username} in ${Math.max(0, Math.round((Date.parse(channel.upNext.scheduled_at || '') - serverNow()) / 1000))} s.` : ''}
                  <button type="button" className="ml-2 bg-transparent text-gray-100 underline" onClick={() => listenLive('talk')}>Stay here</button>
                </div>}
          </div>
        );
      })}
      </div>
      {!talk && radio.lockTalk && (
        <div className="flex items-center gap-2 rounded border border-cyan-700 p-2 text-sm">
          <RadioIcon name="lock" size={18} /> Channel 2 is locked: you will hear the next talk as soon as it starts.
          <button type="button" className="ml-auto rounded border border-gray-600 bg-transparent px-2 py-1 text-xs text-gray-100" onClick={() => setTalkLock(false)}>Unlock Channel 2</button>
        </div>
      )}
      {!!upcoming.length && (
        <section>
          <h3 className="mb-1 text-sm font-bold text-gray-200">Up next</h3>
          <EpisodeCollection episodes={upcoming} />
        </section>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Schedule: the calendar, in your time zone

function localDayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function ScheduleTab() {
  const [episodes, setEpisodes] = useState<RadioEpisode[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    radioApi<{ episodes: RadioEpisode[] }>('/api/unionradio/schedule').then(d => setEpisodes(d.episodes)).catch(e => setError(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);
  const days = useMemo(() => {
    const map = new Map<string, RadioEpisode[]>();
    (episodes || []).filter(e => e.kind !== 'talk').forEach(e => {
      const key = localDayKey(e.scheduled_at!);
      map.set(key, [...(map.get(key) || []), e]);
    });
    return [...map];
  }, [episodes]);
  if (error) return <p className="text-red-300">{error}</p>;
  if (!episodes) return <div className="uhub-skeleton h-40 w-full rounded" role="status" aria-label="Loading the schedule" />;
  return (
    <div className="space-y-3" data-radio-schedule>
      {/* 13.056 (Salem E): ~~"Times are shown in your time zone… N talks waiting on the talk channel."~~ (out of date): replaced by
          the List mode / Tile mode buttons above. Times are still in your own time zone. */}
      {!days.length && <p className="text-sm text-gray-300">Nothing is scheduled in the next two weeks yet.</p>}
      {days.map(([day, list]) => (
        <section key={day}>
          <h3 className="sticky top-0 z-[1] bg-black/90 py-1 text-sm font-bold text-orange-200">{new Date(list[0].scheduled_at!).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</h3>
          <EpisodeCollection episodes={list} live={e => Date.parse(e.scheduled_at!) <= Date.now() && Date.parse(e.ends_at || '') > Date.now()} onChange={() => undefined} />
        </section>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Archive: tabs, search, tag stations

const ARCHIVE_TABS: [string, string][] = [['all', 'All'], ['popular', 'Most upvoted'], ['recent', 'Recently played'], ['random', 'Random'], ['this-year', 'This year'], ['last-year', 'Last year']];

function ArchiveTab() {
  const [mode, setMode] = useState('all');
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [tag, setTag] = useState('');
  const [tags, setTags] = useState<{ tag: string; count: number }[]>([]);
  const [episodes, setEpisodes] = useState<RadioEpisode[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { radioApi<{ tags: { tag: string; count: number }[] }>('/api/unionradio/tags').then(d => setTags(d.tags)).catch(() => setTags([])); }, []);
  useEffect(() => { const id = window.setTimeout(() => setDebounced(query.trim()), 300); return () => window.clearTimeout(id); }, [query]);
  const url = (offset: number) => `/api/unionradio/archive?mode=${mode}&offset=${offset}&limit=30${debounced ? `&q=${encodeURIComponent(debounced)}` : ''}${tag ? `&tag=${encodeURIComponent(tag)}` : ''}`;
  useEffect(() => {
    let gone = false;
    setEpisodes(null);
    radioApi<{ episodes: RadioEpisode[]; more: boolean }>(url(0))
      .then(d => { if (!gone) { setEpisodes(d.episodes); setMore(d.more); } })
      .catch(e => { if (!gone) setError(e.message); });
    return () => { gone = true; };
  }, [mode, debounced, tag]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadMore = async () => {
    const d = await radioApi<{ episodes: RadioEpisode[]; more: boolean }>(url(episodes?.length || 0));
    setEpisodes(list => [...(list || []), ...d.episodes]);
    setMore(d.more);
  };
  const startTagStation = async (name: string) => {
    const d = await radioApi<{ episodes: RadioEpisode[] }>(`/api/unionradio/archive?mode=popular&tag=${encodeURIComponent(name)}&limit=50`);
    playReplay(d.episodes, 0, `Tag station #${name}`);
  };
  return (
    <div className="space-y-3" data-radio-archive>
      <div className="flex items-center gap-2 rounded border border-gray-700 px-2">
        <RadioIcon name="search" size={18} />
        <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search by title, tag or broadcaster" aria-label="Search the archive"
          className="min-w-0 flex-1 bg-transparent py-2 text-sm text-white outline-none" maxLength={80} />
      </div>
      <div className="flex flex-wrap gap-1">
        {ARCHIVE_TABS.map(([key, label]) => (
          <button key={key} type="button" onClick={() => setMode(key)} aria-pressed={mode === key}
            className={`rounded px-2 py-1 text-xs ${mode === key ? 'bg-cyan-700 text-white' : 'border border-gray-700 bg-transparent text-gray-300'}`}>{label}</button>
        ))}
      </div>
      {!!tags.length && (
        <section>
          <h3 className="mb-1 flex items-center gap-1 text-xs font-bold text-gray-300"><RadioIcon name="tag" size={18} /> Tag stations: pick a tag to filter, the play button plays its best one after another</h3>
          <div className="flex flex-wrap gap-1">{tags.map(t => (
            <span key={t.tag} className={`inline-flex items-center overflow-hidden rounded border text-xs ${tag === t.tag ? 'border-cyan-400' : 'border-gray-700'}`}>
              <button type="button" className="bg-transparent px-2 py-1 text-cyan-200" onClick={() => setTag(tag === t.tag ? '' : t.tag)} aria-pressed={tag === t.tag}>#{t.tag} ({t.count})</button>
              <button type="button" className="border-l border-gray-700 bg-transparent px-2 py-1 text-gray-100 hover:bg-cyan-900" onClick={() => void startTagStation(t.tag)} aria-label={`Play tag station ${t.tag}`}><RadioIcon name="listen" size={14} /></button>
            </span>
          ))}</div>
        </section>
      )}
      {error && <p className="text-red-300">{error}</p>}
      {!episodes ? <div className="uhub-skeleton h-32 w-full rounded" role="status" aria-label="Loading the archive" />
        : !episodes.length ? <p className="text-sm text-gray-300">Nothing found. Episodes show up here after they have aired.</p>
          : <EpisodeCollection episodes={episodes} onReplay={i => playReplay(episodes, i, tag ? `Tag station #${tag}` : 'Archive')} />}
      {more && <Button type="button" variant="outline" className="w-full border-gray-700 bg-transparent text-white" onClick={() => void loadMore()}>Show more</Button>}
    </div>
  );
}

// ---------------------------------------------------------------- My Broadcasts: what you aired + the upload form (13.056; was the Share tab)

interface OwnBroadcast { id: number; name: string; cover_image_url: string | null }
const TALK_MAX = 10 * 60;
const EPISODE_MAX = 60 * 60;
const AUDIO_ACCEPT = 'audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.webm,.mp4,.mov,video/mp4,video/quicktime';

async function uploadPicture(file: File) {
  const form = new FormData();
  form.append('file', file);
  // 13.056 (Salem FF): the radio's own picture route draws the picture again (only real pictures, no hidden details).
  // ~~'/api/upload' (stored any file by its name ending)~~ (out of date)
  const data = await radioApi<{ url: string }>('/api/unionradio/cover', { method: 'POST', body: form });
  return data.url;
}

function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/* OUT OF DATE, COMMENTED OUT (README 13.059, Salem A/B/C): the Talk / Episode form. Replaced by the four-kind form below.
   To be DELETED before the push.
function UploadForm({ onUploaded }: { onUploaded?: () => void }) {
  const { user } = useAuth();
  const [kind, setKind] = useState<'talk' | 'episode'>('talk');
  const [broadcasts, setBroadcasts] = useState<OwnBroadcast[]>([]);
  const [broadcastId, setBroadcastId] = useState<number | ''>('');
  const [newBroadcast, setNewBroadcast] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [website, setWebsite] = useState('');
  const [airNow, setAirNow] = useState(true);
  const [airsAt, setAirsAt] = useState(() => toLocalInput(new Date(Date.now() + 3600_000)));
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState<'file' | 'recorded'>('file'); // 13.054: for the UnionRadio log
  const [coverUrl, setCoverUrl] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement | null>(null);

  const loadBroadcasts = useCallback(() => {
    if (!user) return;
    radioApi<OwnBroadcast[]>(`/api/broadcasts/by-user/${user.id}`).then(list => {
      setBroadcasts(list);
      setBroadcastId(current => (current === '' && list[0] ? list[0].id : current));
    }).catch(() => setBroadcasts([]));
  }, [user]);
  useEffect(() => { loadBroadcasts(); }, [loadBroadcasts]);

  if (!user) return <p className="p-2 text-sm text-gray-300">Log in to share a talk or an episode on UnionRadio.</p>;
  const max = kind === 'talk' ? TALK_MAX : EPISODE_MAX;
  const selected = broadcasts.find(b => b.id === broadcastId);

  const createBroadcast = async () => {
    if (!newBroadcast.trim()) return;
    setError('');
    try {
      const { id } = await radioApi<{ id: number }>('/api/broadcasts', { method: 'POST', json: { name: newBroadcast.trim() } });
      setNewBroadcast('');
      setBroadcastId(id);
      loadBroadcasts();
    } catch (e) { setError((e as Error).message); }
  };
  const setBroadcastCover = async (picture: File) => {
    if (!selected) return;
    setError('');
    try {
      const url = await uploadPicture(picture);
      await radioApi(`/api/unionradio/broadcasts/${selected.id}/cover`, { method: 'PUT', json: { cover_image_url: url } });
      setMessage('Broadcast cover saved.');
      loadBroadcasts();
    } catch (e) { setError((e as Error).message); }
  };
  const setEpisodeCover = async (picture: File) => {
    setError('');
    try { setCoverUrl(await uploadPicture(picture)); } catch (e) { setError((e as Error).message); }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!file) { setError('Choose a sound file or record one first.'); return; }
    if (kind === 'episode' && !broadcastId) { setError('Pick (or make) one of your broadcasts first.'); return; }
    if (kind === 'episode' && !name.trim()) { setError('Give the episode a title.'); return; }
    const seconds = await soundSeconds(file);
    if (seconds !== null && seconds < MIN_UPLOAD_SECONDS) { setError(MIN_UPLOAD_TEXT); showUhubToast(MIN_UPLOAD_TEXT); return; }
    const form = new FormData();
    form.append('kind', kind);
    if (kind === 'episode') {
      form.append('broadcastId', String(broadcastId));
      form.append('tags', tags);
      form.append('website', website);
      form.append('airs', airNow ? 'now' : new Date(airsAt).toISOString());
      if (coverUrl) form.append('cover_image_url', coverUrl);
    }
    form.append('name', name);
    form.append('description', description);
    form.append('source', source);
    form.append('media', file, file.name);
    // XMLHttpRequest (not fetch) so long files show how far the upload is.
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/unionradio/upload');
    xhr.withCredentials = true;
    xhr.upload.onprogress = e => { if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => {
      setProgress(null);
      let data: any = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* not JSON *\/ }
      if (xhr.status >= 200 && xhr.status < 300) {
        const when = Date.parse(data.scheduled_at);
        const seconds = Math.max(0, Math.round((when - Date.now()) / 1000));
        // Talks wait their turn (first come, first served), so a talk can air later than "now".
        const whenText = seconds < 90 ? `in about ${seconds} seconds` : `at ${formatAirTime(data.scheduled_at, false)} (talks ahead of yours go first)`;
        setMessage(kind === 'talk' ? `Queued! Your talk airs ${whenText} on the talk channel.`
          : seconds < 60 ? `Queued! It airs in about ${seconds} seconds on its own channel.` : `Scheduled for ${formatAirTime(data.scheduled_at)}.`);
        setFile(null);
        setName('');
        setDescription('');
        setCoverUrl('');
        if (fileInput.current) fileInput.current.value = '';
        void refreshRadio();
        onUploaded?.();
      } else {
        setError(data.error || `Upload failed (${xhr.status}).`);
        if (data.error === MIN_UPLOAD_TEXT) showUhubToast(MIN_UPLOAD_TEXT);
      }
    };
    xhr.onerror = () => { setProgress(null); setError('The upload was interrupted. Check your connection and try again.'); };
    setProgress(0);
    xhr.send(form);
  };

  const field = 'w-full rounded border border-gray-700 bg-black px-2 py-1 text-sm text-white';
  const labelStyle = { opacity: 1, width: 'auto', fontSize: '0.8rem', fontWeight: 600, color: '#e5e7eb', display: 'block' } as const;
  return (
    <form onSubmit={submit} className="space-y-3" data-radio-share>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="What are you sharing?">
        <button type="button" role="radio" aria-checked={kind === 'talk'} onClick={() => setKind('talk')}
          className={`flex-1 rounded border p-2 text-left text-sm ${kind === 'talk' ? 'border-cyan-400 bg-cyan-950 text-white' : 'border-gray-700 bg-transparent text-gray-200'}`}>
          <b>Talk</b> · share your thoughts (up to 10 min). Goes in line on the talk channel, first come first served.
        </button>
        <button type="button" role="radio" aria-checked={kind === 'episode'} onClick={() => setKind('episode')}
          className={`flex-1 rounded border p-2 text-left text-sm ${kind === 'episode' ? 'border-orange-400 bg-orange-950 text-white' : 'border-gray-700 bg-transparent text-gray-200'}`}>
          <b>Episode</b> · part of one of your broadcasts (up to 60 min). Air now or schedule it; it gets its own channel.
        </button>
      </div>

      {kind === 'episode' && (
        <fieldset className="space-y-2 rounded border border-gray-800 p-2">
          <label style={labelStyle}>Broadcast
            <select value={broadcastId} onChange={e => setBroadcastId(Number(e.target.value) || '')} className={field}>
              {!broadcasts.length && <option value="">You have no broadcasts yet</option>}
              {broadcasts.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <div className="flex gap-1">
            <input value={newBroadcast} onChange={e => setNewBroadcast(e.target.value)} placeholder="New broadcast name" className={field} maxLength={80} aria-label="New broadcast name" />
            <Button type="button" size="sm" variant="outline" className="border-gray-600 bg-transparent text-white" onClick={() => void createBroadcast()}>Make</Button>
          </div>
          {selected && (
            <div className="flex items-center gap-2 text-xs text-gray-300">
              {selected.cover_image_url ? <img src={selected.cover_image_url} alt="" className="h-10 w-10 rounded object-cover" /> : <RadioIcon name="radio" size={36} />}
              <label className="cursor-pointer underline" style={{ ...labelStyle, display: 'inline', fontWeight: 400 }}>
                {selected.cover_image_url ? 'Change broadcast cover' : 'Add broadcast cover art'}
                <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void setBroadcastCover(f); }} />
              </label>
            </div>
          )}
        </fieldset>
      )}

      <label style={labelStyle}>{kind === 'talk' ? 'Title (optional)' : 'Episode title'}
        <input value={name} onChange={e => setName(e.target.value)} maxLength={120} className={field} placeholder={kind === 'talk' ? `${user.username}'s thoughts` : ''} />
      </label>
      <label style={labelStyle}>Description (optional)
        <textarea value={description} onChange={e => setDescription(e.target.value)} maxLength={2000} rows={2} className={field} />
      </label>
      {kind === 'episode' && <>
        <label style={labelStyle}>Tags (up to 10, separated by commas)
          <input value={tags} onChange={e => setTags(e.target.value)} className={field} placeholder="news, music, organizing" maxLength={400} />
        </label>
        <label style={labelStyle}>Website (optional)
          <input value={website} onChange={e => setWebsite(e.target.value)} className={field} placeholder="https://" maxLength={300} />
        </label>
        <div className="flex items-center gap-2 text-xs">
          {coverUrl ? <img src={coverUrl} alt="" className="h-10 w-10 rounded object-cover" /> : null}
          <label className="cursor-pointer underline" style={{ ...labelStyle, display: 'inline', fontWeight: 400 }}>
            {coverUrl ? 'Change episode cover' : 'Add episode cover art (optional; otherwise the broadcast cover is used)'}
            <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void setEpisodeCover(f); }} />
          </label>
        </div>
      </>}

      <fieldset className="space-y-2 rounded border border-gray-800 p-2">
        <legend className="px-1 text-xs font-bold text-gray-200">Sound (up to {max / 60} minutes)</legend>
        <p className="rounded border border-yellow-700 bg-yellow-950/40 px-2 py-1 text-xs font-semibold text-yellow-100" data-radio-length-note>
          {kind === 'talk' ? 'At least 7 seconds, max 10 min per talk. Longer files are turned away; recording stops by itself at 10:00.'
            : 'At least 7 seconds, max 60 min per uploaded episode. Longer files are turned away; recording stops by itself at 60:00.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-gray-600 px-2 py-1 text-sm" style={{ ...labelStyle, display: 'inline-flex', fontWeight: 400 }}>
            <RadioIcon name="upload" size={18} /> Choose a file
            <input ref={fileInput} type="file" accept={AUDIO_ACCEPT} className="hidden" onChange={e => { setFile(e.target.files?.[0] || null); setSource('file'); }} />
          </label>
          <Recorder maxSeconds={max} onRecorded={recorded => { setFile(recorded); setSource('recorded'); }} />
        </div>
        {file && <p className="text-xs text-gray-300">Ready: {file.name} ({(file.size / 1048576).toFixed(1)} MB)</p>}
      </fieldset>

      {kind === 'episode' && (
        <fieldset className="space-y-2 rounded border border-gray-800 p-2">
          <legend className="px-1 text-xs font-bold text-gray-200">When to air</legend>
          <div className="flex flex-wrap gap-3 text-sm">
            <label style={{ ...labelStyle, display: 'inline-flex', gap: 4, fontWeight: 400 }}><input type="radio" checked={airNow} onChange={() => setAirNow(true)} /> Air now (within 10 seconds)</label>
            <label style={{ ...labelStyle, display: 'inline-flex', gap: 4, fontWeight: 400 }}><input type="radio" checked={!airNow} onChange={() => setAirNow(false)} /> Schedule</label>
          </div>
          {!airNow && <>
            <input type="datetime-local" value={airsAt} min={toLocalInput(new Date())} onChange={e => setAirsAt(e.target.value)} className={field} aria-label="Air date and time" />
            <p className="text-xs text-gray-400">In your time zone ({localZoneName()}).</p>
            <OpenSlots day={airsAt.slice(0, 10)} onPick={hour => setAirsAt(`${airsAt.slice(0, 10)}T${String(hour).padStart(2, '0')}:00`)} />
          </>}
        </fieldset>
      )}

      {error && <p className="rounded bg-red-950 p-2 text-sm text-red-200" role="alert">{error}</p>}
      {message && <p className="rounded bg-green-950 p-2 text-sm text-green-200" role="status">{message}</p>}
      {progress !== null && <div className="h-2 rounded bg-gray-800" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><div className="h-2 rounded bg-orange-500" style={{ width: `${progress}%` }} /></div>}
      <Button type="submit" disabled={progress !== null} className="w-full bg-orange-600 font-bold text-black hover:bg-orange-500">
        {progress !== null ? (progress < 100 ? `Uploading… ${progress}%` : 'Checking the sound…') : kind === 'talk' ? 'Queue my talk' : airNow ? 'Air it now' : 'Schedule it'}
      </Button>
    </form>
  );
}
*/

// ---------------------------------------------------------------- 13.059 (Salem A, B, C, EE): the new upload form
// Two groups: "UnionRadio#15" (Share-A-Thought, unionRadio#15) and "unionTV#15" (Go-Live!, unionTV#15). The descriptions that sat on the
// buttons moved into the yellow length note. Every kind has "Is this 18+?" (yes for Share-A-Thought and Go-Live!, no for the other two)
// and "Post Anonymously?" (off; admins still see who it was). Titles up to 60 characters, descriptions up to 5,000.
const GOLIVE_MAX = 10 * 60;
const TV_MAX = 60 * 60;
const TITLE_MAX = 60;
const DESCRIPTION_MAX = 5000;
const VIDEO_ACCEPT = 'video/mp4,video/quicktime,.mp4,.mov,.m4v';
const KIND_LABEL: Record<UploadKind, string> = { talk: 'Share-A-Thought', episode: 'unionRadio#15', golive: 'Go-Live!', tv: 'unionTV#15' };
const LENGTH_NOTE: Record<UploadKind, string> = {
  talk: 'Share-A-Thought: share your thoughts, up to 10 minutes. It goes in line on the talk channel, first come first served. At least 7 seconds; recording stops by itself at 10:00.',
  episode: 'unionRadio#15: an episode of one of your broadcasts, up to 60 minutes. Air it now or schedule it; it gets its own channel. At least 7 seconds; longer files are turned away.',
  golive: 'Go-Live!: record yourself with your camera, up to 10 minutes (picture + sound). It goes in line: channel 1 when nothing else is on, otherwise channel 3. At least 7 seconds.',
  tv: 'unionTV#15: an episode of one of your TV shows (MP4 or MOV), up to 60 minutes. Air it now or schedule it; it gets its own channel. At least 7 seconds.',
};
const isShow = (kind: UploadKind) => kind === 'episode' || kind === 'tv';
const adultDefault = (kind: UploadKind) => kind === 'talk' || kind === 'golive';

interface OwnShow { id: number; name: string; cover_image_url: string | null; medium?: string | null }

/** A labelled on/off switch (a real checkbox underneath, so keyboards and screen readers work). */
function Toggle({ checked, onChange, label, hint, data }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; data?: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-white" style={{ opacity: 1, width: 'auto', fontSize: '0.85rem', fontWeight: 600 }} data-toggle={data}>
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={e => onChange(e.target.checked)} />
      <span aria-hidden className={`relative inline-block h-5 w-9 flex-none rounded-full border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-orange-400 ${checked ? 'border-orange-400 bg-orange-600' : 'border-gray-500 bg-gray-800'}`}>
        <span className={`absolute top-[1px] h-4 w-4 rounded-full bg-white transition-all ${checked ? 'left-[18px]' : 'left-[1px]'}`} />
      </span>
      <span>{label} <span className="font-normal text-gray-300">{checked ? 'Yes' : 'No'}</span></span>
      {hint && <span className="text-xs font-normal text-gray-400">{hint}</span>}
    </label>
  );
}

function UploadForm({ onUploaded, initialKind }: { onUploaded?: () => void; initialKind?: UploadKind }) {
  const { user } = useAuth();
  const settings = useSiteSettings();
  const pick = useUploadPick();
  const [kind, setKindState] = useState<UploadKind>(initialKind || 'talk');
  const [adult, setAdult] = useState(adultDefault(initialKind || 'talk'));
  const [anonymous, setAnonymous] = useState(false);
  const setKind = (next: UploadKind) => { setKindState(next); setAdult(adultDefault(next)); setFile(null); setSource('file'); setRecorderInfo(''); };
  useEffect(() => { if (pick) setKind(pick.kind); }, [pick?.nonce]); // eslint-disable-line react-hooks/exhaustive-deps
  const [shows, setShows] = useState<OwnShow[]>([]);
  const [broadcastId, setBroadcastId] = useState<number | ''>('');
  const [newBroadcast, setNewBroadcast] = useState('');
  const [newAnonymous, setNewAnonymous] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [website, setWebsite] = useState('');
  const [airNow, setAirNow] = useState(true);
  const [airsAt, setAirsAt] = useState(() => toLocalInput(new Date(Date.now() + 3600_000)));
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState<'file' | 'recorded'>('file'); // 13.054: for the UnionRadio log
  const [recorderInfo, setRecorderInfo] = useState(''); // 13.059 (Salem A): what recorded it, for the logs
  const [coverUrl, setCoverUrl] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement | null>(null);

  const loadShows = useCallback(() => {
    if (!user) return;
    radioApi<OwnShow[]>(`/api/broadcasts/by-user/${user.id}`).then(list => setShows(list)).catch(() => setShows([]));
  }, [user]);
  useEffect(() => { loadShows(); }, [loadShows]);
  const medium = kind === 'tv' ? 'tv' : 'radio';
  const myShows = shows.filter(s => (s.medium === 'tv' ? 'tv' : 'radio') === medium);
  useEffect(() => {
    if (!isShow(kind)) return;
    setBroadcastId(current => (current !== '' && myShows.some(s => s.id === current) ? current : myShows[0]?.id ?? ''));
  }, [kind, shows]); // eslint-disable-line react-hooks/exhaustive-deps

  // Salem B.2.9: logged-out visitors may use Share-A-Thought / Go-Live! only when the Admin Hub switch allows it.
  const visitorMay = (k: UploadKind) => (k === 'talk' ? !settings.shareAThoughtNeedsLogin : k === 'golive' ? !settings.goLiveNeedsLogin : false);
  const allowed = (k: UploadKind) => !!user || visitorMay(k);
  useEffect(() => { if (!allowed(kind)) { const first = (['talk', 'golive'] as UploadKind[]).find(allowed); if (first) setKind(first); } }, [user, settings.shareAThoughtNeedsLogin, settings.goLiveNeedsLogin]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!user && !visitorMay('talk') && !visitorMay('golive')) return <p className="p-2 text-sm text-gray-300">Log in to share on unionRadio#15 or unionTV#15.</p>;
  const max = kind === 'talk' ? TALK_MAX : kind === 'golive' ? GOLIVE_MAX : kind === 'tv' ? TV_MAX : EPISODE_MAX;
  const selected = myShows.find(b => b.id === broadcastId);
  const showWord = kind === 'tv' ? 'TV show' : 'broadcast';
  const showLimit = kind === 'tv' ? 3 : 7;

  const createBroadcast = async () => {
    if (!newBroadcast.trim()) return;
    setError('');
    try {
      const { id } = await radioApi<{ id: number }>('/api/broadcasts', { method: 'POST', json: { name: newBroadcast.trim().slice(0, TITLE_MAX), medium, anonymous: newAnonymous } });
      setNewBroadcast('');
      setBroadcastId(id);
      loadShows();
    } catch (e) { setError((e as Error).message); }
  };
  const setBroadcastCover = async (picture: File) => {
    if (!selected) return;
    setError('');
    try {
      const url = await uploadPicture(picture);
      await radioApi(`/api/unionradio/broadcasts/${selected.id}/cover`, { method: 'PUT', json: { cover_image_url: url } });
      setMessage(`${kind === 'tv' ? 'Show' : 'Broadcast'} cover saved.`);
      loadShows();
    } catch (e) { setError((e as Error).message); }
  };
  const setEpisodeCover = async (picture: File) => {
    setError('');
    try { setCoverUrl(await uploadPicture(picture)); } catch (e) { setError((e as Error).message); }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (!allowed(kind)) { setError('Log in first.'); return; }
    if (!file) { setError(kind === 'golive' ? 'Record your Go-Live! first.' : kind === 'tv' ? 'Choose a video file first.' : 'Choose a sound file or record one first.'); return; }
    if (isShow(kind) && !broadcastId) { setError(`Pick (or make) one of your ${showWord}s first.`); return; }
    if (isShow(kind) && !name.trim()) { setError('Give the episode a title.'); return; }
    const seconds = await soundSeconds(file);
    if (seconds !== null && seconds < MIN_UPLOAD_SECONDS) { setError(MIN_UPLOAD_TEXT); showUhubToast(MIN_UPLOAD_TEXT); return; }
    const form = new FormData();
    form.append('kind', kind);
    if (isShow(kind)) {
      form.append('broadcastId', String(broadcastId));
      form.append('tags', tags);
      form.append('website', website);
      form.append('airs', airNow ? 'now' : new Date(airsAt).toISOString());
      if (coverUrl) form.append('cover_image_url', coverUrl);
    }
    form.append('name', name.slice(0, TITLE_MAX));
    form.append('description', description.slice(0, DESCRIPTION_MAX));
    form.append('source', source);
    form.append('adult', adult ? '1' : '0');
    form.append('anonymous', anonymous || !user ? '1' : '0');
    form.append('recorderInfo', (recorderInfo || JSON.stringify({ file: file.type || '?', bytes: file.size, seconds })).slice(0, 1000));
    form.append('media', file, file.name);
    // XMLHttpRequest (not fetch) so long files show how far the upload is.
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/unionradio/upload');
    xhr.withCredentials = true;
    xhr.upload.onprogress = e => { if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => {
      setProgress(null);
      let data: any = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) {
        if (data.processing) {
          setMessage(kind === 'golive' ? 'Got it! Your Go-Live! is being prepared (usually under a minute), then it goes in line.'
            : 'Got it! Your video is being prepared (usually a minute or two). It airs when it is ready, at the time you picked or right after.');
        } else {
          const when = Date.parse(data.scheduled_at);
          const left = Math.max(0, Math.round((when - Date.now()) / 1000));
          const whenText = left < 90 ? `in about ${left} seconds` : `at ${formatAirTime(data.scheduled_at, false)} (the ones ahead of yours go first)`;
          setMessage(kind === 'talk' ? `Queued! Your Share-A-Thought airs ${whenText} on the talk channel.`
            : left < 60 ? `Queued! It airs in about ${left} seconds on its own channel.` : `Scheduled for ${formatAirTime(data.scheduled_at)}.`);
        }
        setFile(null);
        setName('');
        setDescription('');
        setCoverUrl('');
        setRecorderInfo('');
        if (fileInput.current) fileInput.current.value = '';
        void refreshRadio();
        onUploaded?.();
      } else {
        setError(data.error || `Upload failed (${xhr.status}).`);
        if (data.error === MIN_UPLOAD_TEXT) showUhubToast(MIN_UPLOAD_TEXT);
      }
    };
    xhr.onerror = () => { setProgress(null); setError('The upload was interrupted. Check your connection and try again.'); };
    setProgress(0);
    xhr.send(form);
  };

  const field = 'w-full rounded border border-gray-700 bg-black px-2 py-1 text-sm text-white';
  const labelStyle = { opacity: 1, width: 'auto', fontSize: '0.8rem', fontWeight: 600, color: '#e5e7eb', display: 'block' } as const;
  const kindButton = (k: UploadKind, colour: string) => (
    <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)} disabled={!allowed(k)} data-upload-kind={k}
      title={allowed(k) ? KIND_LABEL[k] : 'Log in to use this'}
      className={`flex-1 rounded border px-2 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40 ${kind === k ? `${colour} text-white` : 'border-gray-700 bg-transparent text-gray-200 hover:bg-gray-800'}`}>
      {KIND_LABEL[k]}
    </button>
  );
  const submitText = kind === 'talk' ? 'Add My Recording to the UnionRadio#15 Queue' // Salem A: was "Queue my talk"
    : kind === 'golive' ? 'Add My Go-Live! to the Queue' : airNow ? 'Air it now' : 'Schedule it';
  return (
    <form onSubmit={submit} className="space-y-3" data-radio-share>
      {/* 13.059 (Salem B.1 / B.2): two parent groups; ~~Talk / Episode buttons with their descriptions~~ (out of date) */}
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="What are you sharing?">
        <fieldset className="min-w-[14rem] flex-1 rounded border border-cyan-800 p-2" data-upload-group="radio">
          <legend className="px-1 text-xs font-bold text-cyan-200">UnionRadio#15</legend>
          <div className="flex gap-2">{kindButton('talk', 'border-cyan-400 bg-cyan-950')}{kindButton('episode', 'border-orange-400 bg-orange-950')}</div>
        </fieldset>
        <fieldset className="min-w-[14rem] flex-1 rounded border border-orange-700 p-2" data-upload-group="tv">
          <legend className="px-1 text-xs font-bold text-orange-200">unionTV#15</legend>
          <div className="flex gap-2">{kindButton('golive', 'border-red-400 bg-red-950')}{kindButton('tv', 'border-amber-400 bg-amber-950')}</div>
        </fieldset>
      </div>

      {isShow(kind) && (
        <fieldset className="space-y-2 rounded border border-gray-800 p-2">
          <label style={labelStyle}>{kind === 'tv' ? 'TV show' : 'Broadcast'} ({myShows.length} of {showLimit})
            <select value={broadcastId} onChange={e => setBroadcastId(Number(e.target.value) || '')} className={field}>
              {!myShows.length && <option value="">You have no {showWord}s yet</option>}
              {myShows.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          {myShows.length < showLimit && <div className="space-y-1">
            <div className="flex gap-1">
              <input value={newBroadcast} onChange={e => setNewBroadcast(e.target.value)} placeholder={`New ${showWord} name`} className={field} maxLength={TITLE_MAX} aria-label={`New ${showWord} name`} />
              <Button type="button" size="sm" variant="outline" className="border-gray-600 bg-transparent text-white" onClick={() => void createBroadcast()}>Make</Button>
            </div>
            <Toggle checked={newAnonymous} onChange={setNewAnonymous} label={`Make this ${showWord} anonymous?`} data="show-anonymous" />
          </div>}
          {selected && (
            <div className="flex items-center gap-2 text-xs text-gray-300">
              {selected.cover_image_url ? <img src={selected.cover_image_url} alt="" className="h-10 w-10 rounded object-cover" /> : <RadioIcon name="radio" size={36} />}
              <label className="cursor-pointer underline" style={{ ...labelStyle, display: 'inline', fontWeight: 400 }}>
                {selected.cover_image_url ? `Change ${showWord} cover` : `Add ${showWord} cover art`}
                <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void setBroadcastCover(f); }} />
              </label>
            </div>
          )}
        </fieldset>
      )}

      <label style={labelStyle}>{isShow(kind) ? 'Episode title' : 'Title (optional)'} <span className="font-normal text-gray-400">({name.length}/{TITLE_MAX})</span>
        <input value={name} onChange={e => setName(e.target.value.slice(0, TITLE_MAX))} maxLength={TITLE_MAX} className={field} placeholder={isShow(kind) ? '' : `${user?.username || 'A visitor'}'s ${kind === 'golive' ? 'Go-Live!' : 'thoughts'}`} />
      </label>
      <label style={labelStyle}>Description (optional) <span className="font-normal text-gray-400">({description.length}/{DESCRIPTION_MAX})</span>
        <textarea value={description} onChange={e => setDescription(e.target.value.slice(0, DESCRIPTION_MAX))} maxLength={DESCRIPTION_MAX} rows={2} className={field} />
      </label>
      {/* Salem B.2.7 + C: both switches under title + description, for all four kinds */}
      <div className="flex flex-wrap gap-x-6 gap-y-2 rounded border border-gray-800 p-2">
        <Toggle checked={adult} onChange={setAdult} label="Is this 18+?" data="adult" />
        {user ? <Toggle checked={anonymous} onChange={setAnonymous} label="Post Anonymously?" hint="(admins can still see who posted)" data="anonymous" />
          : <span className="text-xs text-gray-400">You are not logged in, so this posts as "Anonymous visitor".</span>}
      </div>
      {isShow(kind) && <>
        <label style={labelStyle}>Tags (up to 10, separated by commas)
          <input value={tags} onChange={e => setTags(e.target.value)} className={field} placeholder="news, music, organizing" maxLength={400} />
        </label>
        <label style={labelStyle}>Website (optional)
          <input value={website} onChange={e => setWebsite(e.target.value)} className={field} placeholder="https://" maxLength={300} />
        </label>
        <div className="flex items-center gap-2 text-xs">
          {coverUrl ? <img src={coverUrl} alt="" className="h-10 w-10 rounded object-cover" /> : null}
          <label className="cursor-pointer underline" style={{ ...labelStyle, display: 'inline', fontWeight: 400 }}>
            {coverUrl ? 'Change episode cover' : `Add episode cover art (optional; otherwise the ${showWord} cover is used)`}
            <input type="file" accept="image/jpeg,image/png,image/gif,image/webp" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) void setEpisodeCover(f); }} />
          </label>
        </div>
      </>}

      <fieldset className="space-y-2 rounded border border-gray-800 p-2">
        <legend className="px-1 text-xs font-bold text-gray-200">{kind === 'golive' || kind === 'tv' ? 'Video' : 'Sound'} (up to {max / 60} minutes)</legend>
        {/* 13.059 (Salem B.1): the kind's description moved in here; ~~"At least 7 seconds, max 10min per talk…"~~ (out of date) */}
        <p className="rounded border border-yellow-700 bg-yellow-950/40 px-2 py-1 text-xs font-semibold text-yellow-100" data-radio-length-note>{LENGTH_NOTE[kind]}</p>
        <div className="flex flex-wrap items-center gap-2">
          {kind !== 'golive' && <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-gray-600 px-2 py-1 text-sm" style={{ ...labelStyle, display: 'inline-flex', fontWeight: 400 }}>
            <RadioIcon name="upload" size={18} /> Choose a {kind === 'tv' ? 'video (MP4 / MOV)' : 'file'}
            <input ref={fileInput} type="file" accept={kind === 'tv' ? VIDEO_ACCEPT : AUDIO_ACCEPT} className="hidden" onChange={e => { setFile(e.target.files?.[0] || null); setSource('file'); setRecorderInfo(''); }} />
          </label>}
          {(kind === 'talk' || kind === 'episode') && <Recorder maxSeconds={max} onRecorded={(recorded, info) => { setFile(recorded); setSource('recorded'); setRecorderInfo(info); }} />}
        </div>
        {kind === 'golive' && <CameraRecorder maxSeconds={GOLIVE_MAX} onRecorded={(recorded, info) => { setFile(recorded); setSource('recorded'); setRecorderInfo(info); }} />}
        {file && <p className="text-xs text-gray-300">Ready: {file.name} ({(file.size / 1048576).toFixed(1)} MB)</p>}
      </fieldset>

      {isShow(kind) && (
        <fieldset className="space-y-2 rounded border border-gray-800 p-2">
          <legend className="px-1 text-xs font-bold text-gray-200">When to air</legend>
          <div className="flex flex-wrap gap-3 text-sm">
            <label style={{ ...labelStyle, display: 'inline-flex', gap: 4, fontWeight: 400 }}><input type="radio" checked={airNow} onChange={() => setAirNow(true)} /> Air now (within 10 seconds)</label>
            <label style={{ ...labelStyle, display: 'inline-flex', gap: 4, fontWeight: 400 }}><input type="radio" checked={!airNow} onChange={() => setAirNow(false)} /> Schedule</label>
          </div>
          {!airNow && <>
            <input type="datetime-local" value={airsAt} min={toLocalInput(new Date())} onChange={e => setAirsAt(e.target.value)} className={field} aria-label="Air date and time" />
            <p className="text-xs text-gray-400">In your time zone ({localZoneName()}).</p>
            <OpenSlots day={airsAt.slice(0, 10)} onPick={hour => setAirsAt(`${airsAt.slice(0, 10)}T${String(hour).padStart(2, '0')}:00`)} />
          </>}
        </fieldset>
      )}

      {error && <p className="rounded bg-red-950 p-2 text-sm text-red-200" role="alert">{error}</p>}
      {message && <p className="rounded bg-green-950 p-2 text-sm text-green-200" role="status">{message}</p>}
      {progress !== null && <div className="h-2 rounded bg-gray-800" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><div className="h-2 rounded bg-orange-500" style={{ width: `${progress}%` }} /></div>}
      <Button type="submit" disabled={progress !== null} className="w-full bg-orange-600 font-bold text-black hover:bg-orange-500" data-upload-submit>
        {progress !== null ? (progress < 100 ? `Uploading… ${progress}%` : 'Checking it…') : submitText}
      </Button>
    </form>
  );
}

/** 13.059 (Salem B.2.3): Go-Live! camera. The browser asks for the camera only when "Start camera" is clicked. Then a live preview with
 *  Record, Stop, Retry and Switch camera (goes through every camera the device has). Stops by itself at 10:00. */
function CameraRecorder({ maxSeconds, onRecorded }: { maxSeconds: number; onRecorded: (file: File, info: string) => void }) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [cameraIndex, setCameraIndex] = useState(0);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [clipUrl, setClipUrl] = useState('');
  const [error, setError] = useState('');
  const preview = useRef<HTMLVideoElement | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const stopTracks = () => { streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null; };
  useEffect(() => () => { if (timer.current) window.clearInterval(timer.current); if (recorder.current?.state === 'recording') recorder.current.stop(); stopTracks(); }, []);
  useEffect(() => { if (preview.current && stream) { preview.current.srcObject = stream; void preview.current.play().catch(() => undefined); } }, [stream]);
  useEffect(() => () => { if (clipUrl) URL.revokeObjectURL(clipUrl); }, [clipUrl]);

  const openCamera = async (index: number, list = cameras) => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setError('This browser cannot record video.'); return; }
    try {
      stopTracks();
      const deviceId = list[index]?.deviceId;
      const next = await navigator.mediaDevices.getUserMedia({
        video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } } : { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      streamRef.current = next;
      setStream(next);
      // Labels and the full list only show after permission was given.
      const all = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
      setCameras(all);
      const using = next.getVideoTracks()[0]?.getSettings().deviceId;
      const at = all.findIndex(d => d.deviceId === using);
      setCameraIndex(at >= 0 ? at : index);
    } catch (e) {
      setError((e as Error)?.name === 'NotAllowedError' ? 'The camera or microphone was not allowed. Allow them in the browser to Go-Live!.' : `The camera could not start (${(e as Error)?.name || 'error'}).`);
    }
  };
  const switchCamera = () => { if (cameras.length > 1 && !recording) void openCamera((cameraIndex + 1) % cameras.length); };
  const record = () => {
    const live = streamRef.current;
    if (!live) return;
    setError('');
    if (clipUrl) { URL.revokeObjectURL(clipUrl); setClipUrl(''); }
    const type = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
    const rec = new MediaRecorder(live, type ? { mimeType: type, videoBitsPerSecond: 2_500_000 } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      setRecording(false);
      const mime = rec.mimeType || type || 'video/webm';
      const file = new File(chunks, `golive-${new Date().toISOString().replace(/[:.]/g, '-')}${mime.includes('mp4') ? '.mp4' : '.webm'}`, { type: mime });
      setClipUrl(URL.createObjectURL(file));
      const track = live.getVideoTracks()[0]?.getSettings();
      onRecorded(file, JSON.stringify({ recorder: 'camera', mime, bytes: file.size, width: track?.width, height: track?.height, camera: cameras[cameraIndex]?.label?.slice(0, 60) || '', agent: navigator.userAgent.slice(0, 160) }));
    };
    recorder.current = rec;
    rec.start(1000);
    setSeconds(0);
    setRecording(true);
    const began = Date.now();
    timer.current = window.setInterval(() => {
      const s = Math.floor((Date.now() - began) / 1000);
      setSeconds(s);
      if (s >= maxSeconds) stop();
    }, 250);
  };
  const stop = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
  };
  const retry = () => { if (clipUrl) URL.revokeObjectURL(clipUrl); setClipUrl(''); setSeconds(0); };
  const btn = 'inline-flex items-center gap-1 rounded border px-2 py-1 text-sm font-semibold disabled:opacity-40';
  return (
    <div className="space-y-2" data-camera-recorder>
      {!stream ? (
        <button type="button" className={`${btn} border-red-500 bg-red-700 text-white hover:bg-red-600`} onClick={() => void openCamera(0)} data-camera-start>
          🎥 Start camera <span className="text-xs font-normal">(asks for the camera + microphone now)</span>
        </button>
      ) : <>
        <div className="relative overflow-hidden rounded border border-gray-700 bg-black">
          {clipUrl ? <video src={clipUrl} controls playsInline className="aspect-video w-full" data-camera-clip />
            : <video ref={preview} muted playsInline autoPlay className="aspect-video w-full" style={{ transform: 'scaleX(-1)' }} data-camera-preview />}
          {recording && <span className="absolute left-2 top-2 rounded bg-red-600 px-2 text-xs font-bold text-white">● REC {formatLength(seconds)} / {formatLength(maxSeconds)}</span>}
        </div>
        <div className="flex flex-wrap gap-2">
          {!recording && !clipUrl && <button type="button" className={`${btn} border-red-500 bg-red-700 text-white hover:bg-red-600`} onClick={record} data-camera-record>● Record</button>}
          {recording && <button type="button" className={`${btn} border-gray-400 bg-gray-800 text-white`} onClick={stop} data-camera-stop>■ Stop</button>}
          {clipUrl && !recording && <button type="button" className={`${btn} border-gray-500 bg-transparent text-white hover:bg-gray-800`} onClick={retry} data-camera-retry>↺ Retry</button>}
          <button type="button" className={`${btn} border-gray-500 bg-transparent text-white hover:bg-gray-800`} onClick={switchCamera} disabled={recording || cameras.length < 2}
            title={cameras.length < 2 ? 'Only one camera found' : `Camera ${cameraIndex + 1} of ${cameras.length}`} data-camera-switch>
            🔄 Switch camera{cameras.length > 1 ? ` (${cameraIndex + 1}/${cameras.length})` : ''}
          </button>
        </div>
      </>}
      {error && <p className="text-xs text-red-300" role="alert">{error}</p>}
    </div>
  );
}

interface MyBroadcastsData { broadcasts: { id: number; name: string; cover_image_url: string | null; favoriteCount: number; logo_url?: string | null; banner_url?: string | null }[]; episodes: RadioEpisode[] }

/** 13.058 (Salem O): Play All of one broadcast. ">" = newest to oldest (default); "<" = oldest to newest. The radio you had on stops,
 *  and carries on when they are done. */
function PlayAllButton({ name, episodes }: { name: string; episodes: RadioEpisode[] }) {
  const [oldestFirst, setOldestFirst] = useState(false);
  const aired = episodes.filter(e => e.scheduled_at && Date.parse(e.scheduled_at) <= Date.now() && (e.duration_seconds || 0) > 0)
    .sort((a, b) => Date.parse(b.scheduled_at || '') - Date.parse(a.scheduled_at || ''));
  const queue = oldestFirst ? [...aired].reverse() : aired;
  return (
    <span className="inline-flex items-stretch overflow-hidden rounded border border-green-700" data-radio-play-all>
      <button type="button" className="inline-flex items-center gap-1 bg-transparent px-2 py-0.5 text-xs font-semibold text-green-200 hover:bg-green-950 disabled:opacity-40"
        disabled={!queue.length} onClick={() => playAll(queue, `${name} · Play All`)} title={queue.length ? `Play all ${queue.length} aired episodes, ${oldestFirst ? 'oldest first' : 'newest first'}` : 'Nothing has aired yet'}>
        <RadioIcon name="listen" size={14} /> Play All
      </button>
      <button type="button" className="border-l border-green-700 bg-transparent px-2 text-xs font-bold text-green-200 hover:bg-green-950" onClick={() => setOldestFirst(v => !v)}
        aria-label={oldestFirst ? 'Order: oldest to newest (click for newest first)' : 'Order: newest to oldest (click for oldest first)'} title={oldestFirst ? 'Oldest → newest' : 'Newest → oldest'} data-play-all-order={oldestFirst ? 'oldest' : 'newest'}>
        {oldestFirst ? '<' : '>'}
      </button>
    </span>
  );
}

/** 13.056 (Salem E + G): your broadcasts and everything you aired, are airing, or scheduled, then the form to share something new. */
function MyBroadcastsTab() {
  const { user } = useAuth();
  const [data, setData] = useState<MyBroadcastsData | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<number | null>(null); // 13.058 (Salem N): the broadcast whose editor is open
  const [comingMode, setComingMode] = useState<RadioViewMode>('tiles'); // 13.058 (Salem P): Coming up = tiles by default
  const pick = useUploadPick(); // 13.059 (Salem B.2.6): the projector button opens the form
  useEffect(() => { if (pick) setShowForm(true); }, [pick?.nonce]);
  const settings = useSiteSettings();
  const load = useCallback(() => {
    if (!user) return;
    radioApi<MyBroadcastsData>('/api/unionradio/my').then(d => { setData(d); if (!d.episodes.length) setShowForm(true); }).catch(e => setError(e.message));
  }, [user]);
  useEffect(() => { load(); }, [load]);
  // ~~if (!user) return <p>Log in to see your broadcasts and to share a talk or an episode on UnionRadio.</p>;~~ (out of date, 13.059 Salem B.2.9)
  if (!user) {
    const open = !settings.shareAThoughtNeedsLogin || !settings.goLiveNeedsLogin;
    return open
      ? <section className="rounded border border-orange-800/70 p-2" data-radio-visitor-form><p className="mb-2 text-xs text-gray-300">Log in to see your broadcasts. Without an account you can still share:</p><UploadForm initialKind={pick?.kind} /></section>
      : <p className="p-2 text-sm text-gray-300">Log in to see your broadcasts and to share on unionRadio#15 or unionTV#15.</p>;
  }
  const now = Date.now();
  const episodes = data?.episodes || [];
  const onAir = episodes.filter(e => e.scheduled_at && Date.parse(e.scheduled_at) <= now && Date.parse(e.ends_at || '') > now);
  const comingUp = episodes.filter(e => e.scheduled_at && Date.parse(e.scheduled_at) > now).reverse();
  const aired = episodes.filter(e => !onAir.includes(e) && !comingUp.includes(e));
  return (
    <div className="space-y-4" data-radio-mine>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="flex items-center gap-1 text-base font-bold"><RadioIcon name="mine" size={22} /> My Broadcasts</h3>
        <Button type="button" size="sm" className="ml-auto bg-orange-600 font-bold text-black hover:bg-orange-500" onClick={() => setShowForm(v => !v)} aria-expanded={showForm} data-radio-new>
          <RadioIcon name="record" size={18} /> {showForm ? 'Close the form' : 'Share-A-Thought, an episode, a Go-Live! or a TV episode'}
        </Button>
        <ViewModeButtons />
      </div>
      {showForm && <section className="rounded border border-orange-800/70 p-2"><UploadForm onUploaded={load} initialKind={pick?.kind} /></section>}
      {/* <TakeoverSettingSwitch /> OUT OF DATE, COMMENTED OUT (README 13.058, Salem K/Q): the takeover switch lives only in Settings. */}
      {editing !== null && data && <BroadcastEditor broadcastId={editing} episodes={episodes} onClose={() => { setEditing(null); load(); }} onSaved={load} />}
      {error && <p className="text-red-300">{error}</p>}
      {note && <p className="text-xs text-green-200" role="status">{note}</p>}
      {!data ? <div className="uhub-skeleton h-32 w-full rounded" role="status" aria-label="Loading your broadcasts" /> : <>
        {!!data.broadcasts.length && <section>
          <h4 className="mb-2 text-sm font-bold text-orange-200">Your Broadcasts + TV shows ({data.broadcasts.filter(b => (b as any).medium !== 'tv').length} of 7 radio · {data.broadcasts.filter(b => (b as any).medium === 'tv').length} of 3 TV)</h4>
          <ul className="uhub-my-broadcast-list grid gap-2">{data.broadcasts.map(b => {
            const count = episodes.filter(e => e.broadcast_id === b.id).length;
            // 13.058 (Salem N/O): the buttons get their own column (they overlapped the name): Play All (+ order), Edit, Share Broadcast.
            return <li key={b.id} className="flex items-start gap-2 rounded border border-gray-800 p-2" data-radio-my-broadcast={b.id}>
              <span className="h-12 w-12 flex-none overflow-hidden rounded" style={b.cover_image_url ? undefined : { background: broadcastColour(b.id) }}>
                {b.cover_image_url ? <img src={b.cover_image_url} alt="" className="h-full w-full object-cover" /> : null}
              </span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold" title={b.name}>{b.name}</span>
                <span className="block text-xs text-gray-400">{count} episode{count === 1 ? '' : 's'} · {b.favoriteCount} favorite{b.favoriteCount === 1 ? '' : 's'}</span></span>
              <span className="flex flex-none flex-col items-end gap-1">
                <PlayAllButton name={b.name} episodes={episodes.filter(e => e.broadcast_id === b.id && e.kind !== 'talk')} />
                <button type="button" className="inline-flex items-center gap-1 rounded border border-gray-700 bg-transparent px-2 py-0.5 text-xs text-gray-100 hover:bg-gray-800" onClick={() => setEditing(b.id)} data-radio-edit-broadcast={b.id}>
                  <RadioIcon name="easel" size={14} /> Edit Br. &amp; Ep. Imagery
                </button>
                <ShareRadioButton kind="broadcast" id={b.id} name={b.name} onDone={setNote} small />
              </span>
            </li>;
          })}</ul>
        </section>}
        {!!onAir.length && <section><h4 className="mb-2 text-sm font-bold text-red-300">On air now</h4><EpisodeCollection episodes={onAir} live={() => true} /></section>}
        {!!comingUp.length && <section data-radio-coming-up>
          <div className="mb-2 flex items-center gap-2"><h4 className="flex-1 text-sm font-bold text-yellow-200">Coming up ({comingUp.length})</h4><ViewModeButtons value={comingMode} onChange={setComingMode} /></div>
          <EpisodeCollection episodes={comingUp} mode={comingMode} /></section>}
        {!!aired.length && <section><h4 className="mb-2 text-sm font-bold text-gray-200">Aired ({aired.length})</h4>
          <EpisodeCollection episodes={aired} onReplay={i => playReplay(aired, i, 'My Broadcasts')} /></section>}
        {!episodes.length && <p className="text-sm text-gray-300">Nothing aired yet. Use "Share a talk or an episode" above: it airs in seconds, or when you schedule it.</p>}
      </>}
    </div>
  );
}

/** Record in the browser (microphone). Stops by itself at the length limit. */
function Recorder({ maxSeconds, onRecorded }: { maxSeconds: number; onRecorded: (file: File, info: string) => void }) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | null>(null);
  const stop = useCallback(() => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
  }, []);
  useEffect(() => stop, [stop]);
  const start = async () => {
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setError('This browser cannot record. Choose a file instead.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
      const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        setRecording(false);
        const mime = rec.mimeType || type || 'audio/webm';
        const ext = mime.includes('mp4') ? '.m4a' : mime.includes('ogg') ? '.ogg' : '.webm';
        const recorded = new File(chunks, `recording-${new Date().toISOString().replace(/[:.]/g, '-')}${ext}`, { type: mime });
        // 13.059 (Salem A): what recorded it goes with the upload, into the logs (the server turns every recording into AAC .m4a).
        const track = stream.getAudioTracks()[0]?.getSettings();
        onRecorded(recorded, JSON.stringify({ recorder: 'microphone', mime, bytes: recorded.size, chunks: chunks.length, sampleRate: track?.sampleRate ?? null,
          channels: track?.channelCount ?? null, agent: navigator.userAgent.slice(0, 160) }));
      };
      recorder.current = rec;
      rec.start(1000);
      setSeconds(0);
      setRecording(true);
      const began = Date.now();
      timer.current = window.setInterval(() => {
        const s = Math.floor((Date.now() - began) / 1000);
        setSeconds(s);
        if (s >= maxSeconds) stop();
      }, 250);
    } catch {
      setError('The microphone was not allowed. Allow it in the browser, or choose a file.');
    }
  };
  return (
    <span className="inline-flex items-center gap-2">
      {recording
        ? <Button type="button" size="sm" className="bg-red-600 hover:bg-red-700" onClick={stop}><RadioIcon name="stop" size={16} /> Stop ({formatLength(seconds)} / {formatLength(maxSeconds)})</Button>
        : <Button type="button" size="sm" variant="outline" className="border-gray-600 bg-transparent text-white" onClick={() => void start()}><RadioIcon name="record" size={18} /> Record</Button>}
      {error && <span className="text-xs text-red-300">{error}</span>}
    </span>
  );
}

/** A 24-hour strip of the chosen day: orange = another broadcast is on (yours would get its own channel), free = open. */
function OpenSlots({ day, onPick }: { day: string; onPick: (hour: number) => void }) {
  const [episodes, setEpisodes] = useState<RadioEpisode[]>([]);
  useEffect(() => {
    const start = new Date(`${day}T00:00`);
    if (Number.isNaN(start.getTime())) return;
    const end = new Date(start.getTime() + 86400_000);
    radioApi<{ episodes: RadioEpisode[] }>(`/api/unionradio/schedule?from=${encodeURIComponent(new Date(start.getTime() - 3600_000).toISOString())}&to=${encodeURIComponent(end.toISOString())}`)
      .then(d => setEpisodes(d.episodes.filter(e => e.kind !== 'talk'))).catch(() => setEpisodes([]));
  }, [day]);
  const startOfDay = new Date(`${day}T00:00`).getTime();
  const busy = (hour: number) => episodes.filter(e => {
    const s = Date.parse(e.scheduled_at || '');
    const en = Date.parse(e.ends_at || '') || s;
    return s < startOfDay + (hour + 1) * 3600_000 && en > startOfDay + hour * 3600_000;
  });
  return (
    <div data-radio-open-slots>
      <p className="mb-1 text-xs text-gray-300">Open slots that day (tap an hour). Orange hours already have a show: yours would air on another channel.</p>
      <div className="grid grid-cols-12 gap-[2px]">
        {Array.from({ length: 24 }, (_, hour) => {
          const shows = busy(hour);
          const past = startOfDay + (hour + 1) * 3600_000 < Date.now();
          return (
            <button key={hour} type="button" disabled={past} onClick={() => onPick(hour)}
              title={shows.length ? shows.map(s => `${s.broadcast_name}: ${s.name}`).join('\n') : 'Open'}
              className={`rounded px-0 py-1 text-[10px] ${past ? 'bg-gray-900 text-gray-600' : shows.length ? 'bg-orange-700 text-white' : 'bg-green-900 text-green-100 hover:bg-green-700'}`}>
              {new Date(startOfDay + hour * 3600_000).toLocaleTimeString(undefined, { hour: 'numeric' })}
            </button>
          );
        })}
      </div>
    </div>
  );
}
