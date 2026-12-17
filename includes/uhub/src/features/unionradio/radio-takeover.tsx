// README 13.056 (Salem A): the site-wide unmute button, the "on air" / "live now" notes, and the UnionRadio takeover of the
// UnionNews top. Small and always loaded (the full UnionRadio screen stays lazy).
//  - Unmute (desktop: top-left corner of the avatar area, opposite the X; mobile: the top-right speaker) PLAYS what is live,
//    like Listen. The first unmute of a visit also switches the middle to "Broadcasts- UnionRadio#15". Pressed while you
//    hear something, it mutes (as the old speaker did). The old speaker in the UnionNews area moved here.
//  - While something is live, the UnionNews part above the World Feed (welcome words, GitHub link, logo, news carousel)
//    shows the UnionRadio player strip + tabs instead; when nothing is live it goes back by itself. The top-left "Broadcast"
//    button brings the normal UnionNews look back for 1 hour (this browser), even if something new comes on air.
//    Members can switch the takeover off for good (their own setting, saved on the server; on by default).
import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/useAuth';
import { useSiteWideMute } from '../../lib/media-sound';
import { listenLive, pauseOrResume, soundOn, useRadio, useRadioWatchingMuted, type RadioEpisode } from '../../lib/radio-engine';
import { RadioIcon, radioApi, type RadioIconName } from './radio-ui';
import { NowPlayingBar, RadioControlGroup } from './NowPlayingBar';
import { RadioVideoStage, useMutedVideoTakeover } from './radio-video';

export type RadioTab = 'air' | 'schedule' | 'archive' | 'favorites' | 'mine';
// 13.056 (Salem E): one row, same font for all, My Broadcasts with the green microphone. ~~Share tab~~ (out of date: the
// upload form lives in My Broadcasts; sharing is a link on each episode / broadcast).
// 13.058 (Salem Q): Schedule = green calendar (~~bell 'remind'~~), Archive = the green radio (~~magnifier 'search'~~), Favorites = three
// green stars (~~one star~~). Words always show again (Salem C; ~~emojis only on narrow screens~~ out of date).
export const RADIO_TABS: [RadioTab, string, RadioIconName][] = [
  ['air', 'Live Now / On Air', 'live'], ['schedule', 'Schedule', 'calendar'], ['archive', 'Archive', 'radio'], ['favorites', 'Favorites', 'stars3'], ['mine', 'My Broadcasts', 'mine'],
];

// ---------------------------------------------------------------- the takeover switch (member) + the 1-hour snooze (browser)

const SNOOZE_KEY = 'uhub:unionradio:takeover-snoozed-until';
const readLocal = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const writeLocal = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } };

let memberTakeover = true;
let loadedFor: number | null | undefined;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
let snapshot = { member: memberTakeover, snoozedUntil: Number(readLocal(SNOOZE_KEY)) || 0 };
const refreshSnapshot = () => { snapshot = { member: memberTakeover, snoozedUntil: Number(readLocal(SNOOZE_KEY)) || 0 }; emit(); };

function loadMemberTakeover(userId: number | null) {
  if (loadedFor === userId) return;
  loadedFor = userId;
  if (!userId) { memberTakeover = true; refreshSnapshot(); return; }
  radioApi<{ takeover: boolean }>('/api/my/radio-takeover').then(d => { memberTakeover = d.takeover !== false; refreshSnapshot(); }).catch(() => undefined);
}

export async function setMemberTakeover(on: boolean) {
  const { takeover } = await radioApi<{ takeover: boolean }>('/api/my/radio-takeover', { method: 'PUT', json: { takeover: on } });
  memberTakeover = takeover;
  refreshSnapshot();
}

/** The top-left "Broadcast" button: normal UnionNews for an hour. */
export function snoozeTakeover() {
  writeLocal(SNOOZE_KEY, String(Date.now() + 3600_000));
  refreshSnapshot();
}

/** What is live now (the lowest channel with something on), or null. */
export function liveEpisodeOf(channels: { episode: RadioEpisode | null; number: number }[]) {
  return channels.find(c => c.episode)?.episode || null;
}

export function useTakeoverActive() {
  const { user } = useAuth();
  const radio = useRadio();
  const prefs = useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
  const [, tick] = useState(0);
  useEffect(() => { loadMemberTakeover(user?.id ?? null); }, [user?.id]);
  // The snooze ends by itself: look again every minute while it runs.
  useEffect(() => {
    if (prefs.snoozedUntil <= Date.now()) return;
    const id = window.setTimeout(() => tick(t => t + 1), Math.min(60_000, prefs.snoozedUntil - Date.now() + 50));
    return () => window.clearTimeout(id);
  });
  const live = !!liveEpisodeOf(radio.channels);
  return live && prefs.member && prefs.snoozedUntil <= Date.now();
}

export function useMemberTakeover() {
  const { user } = useAuth();
  useEffect(() => { loadMemberTakeover(user?.id ?? null); }, [user?.id]);
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot).member;
}

/** Your own setting (UnionRadio → My Broadcasts, and Settings). */
export function TakeoverSettingSwitch() {
  const { user } = useAuth();
  const on = useMemberTakeover();
  const [note, setNote] = useState('');
  if (!user) return null;
  return (
    <label className="flex cursor-pointer items-center gap-2 rounded border border-green-800/70 bg-green-950/20 p-2 text-sm text-white" style={{ opacity: 1, width: 'auto', fontSize: '0.875rem', fontWeight: 400 }} data-radio-takeover-setting>
      <input type="checkbox" checked={on} onChange={e => { const next = e.target.checked; setNote(''); setMemberTakeover(next).then(() => setNote('Saved.')).catch(err => setNote(err instanceof Error ? err.message : 'Could not save.')); }} />
      <RadioIcon name="radio" size={20} off={!on} />
      <span>While something is live, show UnionRadio at the top of the front page <span className="text-xs text-gray-400">({on ? 'on' : 'off: the front page always shows UnionNews'})</span></span>
      {note && <span className="text-xs text-green-300" role="status">{note}</span>}
    </label>
  );
}

// ---------------------------------------------------------------- unmute + live notes

let firstUnmuteDone = false;

/** The site-wide unmute: plays what is live (like Listen). The first time in a visit it also opens UnionRadio#15. */
export function RadioUnmuteButton({ onFirstUnmute, onPlay, className = '' }: { onFirstUnmute?: () => void; onPlay?: () => void; className?: string }) {
  const radio = useRadio();
  const { muted, toggle } = useSiteWideMute();
  const watchingMuted = useRadioWatchingMuted(); // 22.033: an airing video playing by itself, muted
  const hearing = !muted && !watchingMuted && radio.mode !== 'off' && (radio.status === 'playing' || radio.status === 'loading');
  const click = () => {
    if (hearing) { toggle(); return; } // mute, as the old speaker did
    // ~~if (muted) toggle(); setSiteMuted(false);~~ (out of date, 22.033: soundOn also ends muted watching)
    soundOn();
    if (radio.mode === 'off' || !radio.current) listenLive();
    else if (radio.status !== 'playing' && radio.status !== 'loading') pauseOrResume();
    onPlay?.(); // 13.058 (Salem F): the far-right column turns to UnionRadio#15
    if (!firstUnmuteDone) { firstUnmuteDone = true; onFirstUnmute?.(); }
  };
  return (
    <Button type="button" variant="outline" size="icon" className={`uhub-play-button uhub-radio-unmute ${className}`} data-radio-unmute
      style={{ backgroundColor: hearing ? '#14532d' : 'transparent', color: '#ffffff', borderColor: hearing ? '#22c55e' : '#374151' }}
      onClick={click} aria-pressed={hearing}
      aria-label={hearing ? 'Mute (site sound off)' : 'Unmute: play UnionRadio live'} title={hearing ? 'Sound on: click to mute' : 'Unmute: play what is live on UnionRadio'}>
      {hearing ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
    </Button>
  );
}

/** Mobile: a small "ON AIR" note while something is live (tap = listen). ~~to the left of the speaker~~ (out of date, 22.033: above it). */
export function OnAirChip() {
  const radio = useRadio();
  const live = liveEpisodeOf(radio.channels);
  if (!live) return null;
  return <button type="button" className="uhub-on-air-chip" onClick={() => listenLive()} title={`On air: ${live.name}`} aria-label={`On air now: ${live.name}. Listen`} data-radio-on-air>
    <span className="uhub-on-air-dot" aria-hidden /> ON AIR
  </button>;
}

/** Desktop: the "Live now" bar under the far-right column's header while something is live. */
export function RadioLiveBar({ onOpen }: { onOpen?: () => void }) {
  const radio = useRadio();
  const live = liveEpisodeOf(radio.channels);
  if (!live) return null;
  const tuned = radio.mode !== 'off' && (radio.status === 'playing' || radio.status === 'loading');
  const count = radio.channels.filter(c => c.episode).length;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-2 rounded border border-red-700 bg-gradient-to-r from-red-950/80 to-black px-2 py-1 text-white" data-radio-live-bar>
      <span className="flex-none rounded bg-red-600 px-1 text-[10px] font-bold">LIVE NOW</span>
      <button type="button" className="min-w-0 flex-1 truncate bg-transparent p-0 text-left text-xs text-white hover:underline" onClick={onOpen} title="Open UnionRadio#15">
        {(tuned && radio.current) ? radio.current.name : live.name}{count > 1 ? ` · ${count} channels` : ''}
      </button>
      {/* 13.058 (Salem I): the purple controls instead of the lone Pause button; Listen while nothing plays yet.
          ~~<button>Pause / Listen</button>~~ (out of date) */}
      {radio.mode !== 'off' && radio.current
        ? <RadioControlGroup size={14} />
        : <button type="button" className="uhub-radio-pause-button inline-flex flex-none items-center gap-1 rounded border border-gray-600 bg-transparent px-1 py-0.5 text-xs text-white hover:bg-gray-800 active:bg-orange-600"
            onClick={() => listenLive()} aria-label="Listen live" data-radio-live-listen>
            <RadioIcon name="listen" size={14} /> Listen
          </button>}
    </div>
  );
}

/** The takeover: the UnionRadio player strip + its tabs, where the UnionNews top was. A tab opens UnionRadio#15 there. */
export function RadioTakeoverPanel({ onOpenRadio }: { onOpenRadio: (tab: RadioTab) => void }) {
  useMutedVideoTakeover(); // 13.059 (Salem B.2.1): an airing video starts here, muted
  return (
    <div className="mb-2 space-y-2" data-radio-takeover>
      {/* 13.059 (Salem B.2.1): a Go-Live! / unionTV#15 picture plays here while it airs */}
      <RadioVideoStage className="aspect-video max-h-[45vh] w-full" />
      <NowPlayingBar />
      <RadioTabRow tab={null} onPick={onOpenRadio} />
    </div>
  );
}

/** The one row of tabs (13.056). On narrow screens only the emojis show (the words stay for screen readers); when even the emojis do
 *  not fit, the row wraps into 2–3 rows (13.056 Salem E; ~~scrolled sideways~~ out of date). My Broadcasts is the green mic + a bright
 *  orange plus (= add), no words (black plus while its tab is open, so it shows on the orange). */
export function RadioTabRow({ tab, onPick }: { tab: RadioTab | null; onPick: (tab: RadioTab) => void }) {
  return (
    <nav className="uhub-radio-tabs flex flex-wrap gap-1" aria-label="UnionRadio sections">
      {RADIO_TABS.map(([key, label, icon]) => (
        <button key={key} type="button" onClick={() => onPick(key)} aria-pressed={tab === key} title={label} data-radio-tab={key}
          className={`uhub-radio-tab inline-flex flex-none items-center gap-1 rounded px-3 py-1 text-sm font-semibold ${key === 'mine' ? (tab === key ? 'uhub-radio-tab-mine uhub-orange-gradient text-black' : 'uhub-radio-tab-mine uhub-radio-tab-shimmer text-gray-900') : tab === key ? 'uhub-orange-gradient text-black' : 'border border-gray-700 bg-transparent text-gray-200 hover:bg-gray-800'}`}>
          <RadioIcon name={icon} size={18} />
          {key === 'mine'
            ? <><span className="uhub-radio-plus" aria-hidden="true" style={{ color: tab === key ? '#000000' : '#ff8a00' }} data-radio-plus>+</span><span className="uhub-radio-tab-label uhub-radio-tab-label-always-hidden">{label}</span></>
            : <span className="uhub-radio-tab-label">{label}</span>}
        </button>
      ))}
    </nav>
  );
}
