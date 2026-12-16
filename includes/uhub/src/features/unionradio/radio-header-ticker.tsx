// README 13.058 (Salem D.2, K): the middle header's title for UnionRadio#15 and My Broadcasts turns like a vertical ticker while
// something plays: the title → now playing (title, LIVE · CH, broadcast · host · time, progress, notes) → the episode's extra
// details → the broadcast → back to the title, every few seconds. Any press on the purple controls (RadioControlGroup in
// NowPlayingBar.tsx) jumps it straight to "now playing". Nothing playing = just the title. The purple controls and the header's
// right-side buttons stay put; only this box turns. Small and always loaded (the header is part of the hub).
import React, { useEffect, useState } from 'react';
import { formatAirTime, formatLength, radioPosition, serverNow, useRadio } from '../../lib/radio-engine';
import { wantsLessMotion } from '../../lib/carousel-rotation-queue'; // 22.017

const TURN_MS = 4500;
let jumpCount = 0;
const jumpListeners = new Set<() => void>();
/** Called by every purple control: show "now playing" right away. */
export function jumpTickerToNowPlaying() {
  jumpCount += 1;
  jumpListeners.forEach(listener => listener());
}

export function RadioHeaderTicker({ title }: { title: string }) {
  const radio = useRadio();
  const current = radio.mode !== 'off' ? radio.current : null;
  const [index, setIndex] = useState(0);
  const [, setJump] = useState(jumpCount);
  const [, tick] = useState(0);
  const slides = current ? 4 : 1;
  // A press on the controls: to "now playing", and the next turn waits a full period again (the effect below restarts).
  useEffect(() => {
    const listener = () => { setIndex(1); setJump(jumpCount); };
    jumpListeners.add(listener);
    return () => { jumpListeners.delete(listener); };
  }, []);
  useEffect(() => {
    if (slides === 1) { setIndex(0); return; }
    // 22.017 (Quest 120 item 5): less motion asked for = the ticker stays on "now playing" (the controls still move it).
    if (wantsLessMotion()) { setIndex(Math.min(1, slides - 1)); return; }
    const id = window.setInterval(() => setIndex(i => (i + 1) % slides), TURN_MS);
    return () => window.clearInterval(id);
  }, [slides, current?.id, jumpCount]);
  // The progress bar on the "now playing" slide moves once a second (only while that slide shows).
  useEffect(() => {
    if (index !== 1 || !current) return;
    const id = window.setInterval(() => tick(t => t + 1), 1000);
    return () => window.clearInterval(id);
  }, [index, current]);

  const titleSlide = <p className="truncate font-bold leading-tight">{title}</p>;
  let body: React.ReactNode[] = [titleSlide];
  if (current) {
    const channel = radio.mode === 'live' ? radio.channels.find(c => c.episode?.id === current.id) : null;
    const total = current.duration_seconds || 0;
    const start = current.scheduled_at ? Date.parse(current.scheduled_at) : NaN;
    const liveAt = radio.mode === 'live' && Number.isFinite(start) ? Math.min(total, Math.max(0, (serverNow() - start) / 1000)) : 0;
    const done = radio.mode === 'replay' || radio.behindLive ? Math.min(total, radioPosition()) : liveAt;
    const badge = channel && !radio.behindLive ? `LIVE · CH ${channel.number}` : channel ? `CH ${channel.number} · BEHIND LIVE` : radio.mode === 'replay' ? (radio.replayLabel || 'REPLAY') : 'YOUR OWN TIME';
    body = [
      titleSlide,
      <div key="now" className="min-w-0 leading-tight" data-ticker-now-playing>
        <p className="truncate text-sm font-bold">{current.name} <span className="ml-1 rounded bg-red-600 px-1 text-[9px] font-bold align-middle">{badge}</span></p>
        <p className="truncate text-[11px] text-gray-300">{current.kind === 'talk' ? 'Talk' : current.broadcast_name || ''} · {current.host_username || ''}{total ? ` · ${formatLength(done)} / ${formatLength(total)}` : ''}{radio.notice ? ` · ${radio.notice}` : ''}</p>
        {total > 0 && <div className="mx-auto mt-0.5 h-0.5 max-w-[16rem] rounded bg-gray-800" aria-hidden><div className="h-0.5 rounded bg-orange-500" style={{ width: `${(done / total) * 100}%` }} /></div>}
      </div>,
      <div key="episode" className="min-w-0 leading-tight">
        <p className="truncate text-xs font-bold">{current.kind === 'talk' ? 'About this talk' : 'About this episode'}</p>
        <p className="truncate text-[11px] text-gray-300">{current.description || 'No description.'}{current.tags ? ` · ${current.tags}` : ''}{current.scheduled_at ? ` · aired ${formatAirTime(current.scheduled_at)}` : ''}</p>
      </div>,
      <div key="broadcast" className="min-w-0 leading-tight">
        <p className="truncate text-xs font-bold">{current.kind === 'talk' ? 'Channel 2 · Talks' : `Broadcast: ${current.broadcast_name || ''}`}</p>
        <p className="truncate text-[11px] text-gray-300">by {current.host_username || 'a member'}{current.kind !== 'talk' && current.broadcastFavoriteCount ? ` · ${current.broadcastFavoriteCount} favorites` : ''}{current.play_count ? ` · played ${current.play_count}×` : ''}</p>
      </div>,
    ];
  }
  const shown = Math.min(index, body.length - 1);
  return (
    <div className="uhub-radio-ticker relative min-w-0 overflow-hidden text-center" aria-live="off" data-radio-ticker={shown}>
      <div className="uhub-radio-ticker-track" style={{ transform: `translateY(calc(${shown} * -2.6rem))` }} /* one slide = 2.6rem (index.css); ~~-100% of the whole strip~~ moved it all out of view */>
        {body.map((slide, i) => <div key={i} className="uhub-radio-ticker-slide flex flex-col items-center justify-center" aria-hidden={i !== shown}>{slide}</div>)}
      </div>
      <span className="sr-only">{title}</span>
    </div>
  );
}
