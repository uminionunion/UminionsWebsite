// 13.056: the "Now playing" strip, moved out of UnionRadioView.tsx so the front page can show it too (the UnionRadio
// takeover of the UnionNews top while something is live, radio-takeover.tsx). Same strip, same buttons as before.
import React, { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import {
  changeChannel, formatLength, freshDirection, goLive, nextInReplay, pauseOrResume, playHiddenAnyway, radioPosition,
  restartEpisode, rewindRadio, secondsBehindLive, serverNow, setRadioVolume, stopRadio, useRadio,
} from '../../lib/radio-engine';
import { RadioIcon } from './radio-ui';
import { jumpTickerToNowPlaying } from './radio-header-ticker';

export const useTick = (ms: number) => {
  const [, setT] = useState(0);
  useEffect(() => { const id = window.setInterval(() => setT(t => t + 1), ms); return () => window.clearInterval(id); }, [ms]);
};

// ---------------------------------------------------------------- the strip on top: what you hear

export const barButton = 'inline-flex items-center gap-1 rounded border border-gray-600 bg-transparent px-2 py-1 text-xs text-white hover:bg-gray-800 disabled:opacity-40';

export function NowPlayingBar() {
  const radio = useRadio();
  useTick(1000);
  const current = radio.current;
  const channel = current && radio.mode === 'live' ? radio.channels.find(c => c.episode?.id === current.id) : null;
  const start = current?.scheduled_at ? Date.parse(current.scheduled_at) : NaN;
  const total = current?.duration_seconds || 0;
  const liveAt = radio.mode === 'live' && Number.isFinite(start) ? Math.min(total, Math.max(0, (serverNow() - start) / 1000)) : 0;
  // On your own timeline (or in replay) the bar follows what you hear; live, it follows the live moment.
  const done = radio.mode === 'replay' || radio.behindLive ? Math.min(total, radioPosition()) : liveAt;
  const behind = secondsBehindLive();
  const listening = radio.mode !== 'off';
  const playing = radio.status === 'playing' || radio.status === 'loading';
  const fresh = freshDirection();
  const own = current && radio.mode === 'live' && !channel; // its air time ended, you are still in it
  return (
    <section className="rounded border border-orange-700/60 bg-gradient-to-r from-orange-950/70 to-black p-2" aria-label="Now playing" data-radio-now-playing>
      <div className="flex flex-wrap items-center gap-1">
        {/* 13.058 (Salem M): no orange background unless pressed (~~bg-orange-600 text-black~~ out of date). */}
        <Button type="button" size="sm" className="uhub-radio-pause-button border border-gray-600 bg-transparent text-white hover:bg-gray-800 active:bg-orange-600 active:text-black" onClick={() => pauseOrResume()} aria-label={playing ? 'Pause' : 'Listen'}>
          <RadioIcon name={playing ? 'pause' : 'listen'} size={18} /> {playing ? 'Pause' : 'Listen'}
        </Button>
        {listening && <button type="button" className={barButton} onClick={stopRadio} aria-label="Stop"><RadioIcon name="stop" size={16} /></button>}
        {current && <>
          <button type="button" className={barButton} onClick={() => rewindRadio(10)} title="Back 10 seconds, then keeps playing (you will not be cut off)" data-radio-rewind>
            <RadioIcon name="rewind" size={18} /> &lt;Rewind
          </button>
          <button type="button" className={barButton} onClick={restartEpisode} title="Back to the start of this episode (you will not be cut off)" data-radio-restart>
            <RadioIcon name="restart" size={18} /> &lt;&lt;Rewind
          </button>
        </>}
        {radio.mode === 'live' && radio.behindLive && (
          <button type="button" className={`${barButton} border-red-500 text-red-200`} onClick={goLive} title="Jump to the live moment" data-radio-go-live>
            <RadioIcon name="live" size={18} /> Go live
          </button>
        )}
        {radio.mode === 'live' && <>
          <button type="button" className={`${barButton} relative`} onClick={() => changeChannel(-1)} aria-label={`Previous channel${fresh.previous ? ` (${fresh.previous} new)` : ''}`} data-radio-prev-channel>
            <RadioIcon name="previous" size={18} />{fresh.previous ? <FreshBadge count={fresh.previous} /> : null}
          </button>
          <button type="button" className={`${barButton} relative`} onClick={() => changeChannel(1)} aria-label={`Next channel${fresh.next ? ` (${fresh.next} new)` : ''}`} data-radio-next-channel>
            <RadioIcon name="next" size={18} />{fresh.next ? <FreshBadge count={fresh.next} /> : null}
          </button>
        </>}
        {radio.mode === 'replay' && radio.replayQueue.length > 1 && <>
          <button type="button" className={barButton} onClick={() => nextInReplay(-1)} aria-label="Previous"><RadioIcon name="previous" size={18} /></button>
          <button type="button" className={barButton} onClick={() => nextInReplay(1)} aria-label="Next"><RadioIcon name="next" size={18} /></button>
        </>}
        <div className="min-w-[11rem] flex-1 pl-1">
          <p className="truncate text-sm font-bold">
            {current ? current.name : listening ? (radio.status === 'gap' ? '…' : 'Silence') : 'UnionRadio'}
            {channel && !radio.behindLive ? <span className="ml-2 rounded bg-red-600 px-1 text-[10px] font-bold">LIVE · CH {channel.number}</span> : null}
            {channel && radio.behindLive ? <span className="ml-2 rounded bg-gray-700 px-1 text-[10px] font-bold">CH {channel.number} · {formatLength(behind)} BEHIND LIVE</span> : null}
            {own ? <span className="ml-2 rounded bg-gray-700 px-1 text-[10px] font-bold">YOUR OWN TIME · ITS AIR TIME ENDED</span> : null}
            {radio.mode === 'replay' ? <span className="ml-2 rounded bg-cyan-700 px-1 text-[10px] font-bold">{radio.replayLabel || 'REPLAY'}</span> : null}
          </p>
          <p className="truncate text-xs text-gray-300">
            {current ? `${current.kind === 'talk' ? 'Talk' : current.broadcast_name || ''} · ${current.host_username || ''}${total ? ` · ${formatLength(done)} / ${formatLength(total)}` : ''}`
              : radio.notice || 'Press Listen to tune in. Only scheduled shows play: when nothing is on, it stays quiet.'}
          </p>
          {total > 0 && <div className="mt-1 h-1 rounded bg-gray-800" aria-hidden><div className="h-1 rounded bg-orange-500" style={{ width: `${(done / total) * 100}%` }} /></div>}
        </div>
        <label className="flex items-center gap-1 text-xs text-gray-300" style={{ opacity: 1, width: 'auto', fontSize: '0.75rem', fontWeight: 400 }}>
          <RadioIcon name="volume" size={18} /><span className="sr-only">Volume</span>
          <input type="range" min={0} max={1} step={0.05} value={radio.volume} onChange={e => setRadioVolume(Number(e.target.value))} className="w-20" aria-label="Volume" />
        </label>
      </div>
      {(fresh.next > 0 || fresh.previous > 0) && <p className="mt-1 flex items-center gap-1 text-xs text-green-200" role="status" data-radio-fresh-note>
        <RadioIcon name="fresh" size={18} /> A new show came on air on another channel: use the {fresh.next ? 'next' : 'previous'} channel arrow to find it.
      </p>}
      {current && radio.notice && <p className="mt-1 text-xs text-yellow-200" role="status">{radio.notice}</p>}
      {/* 13.055: hidden by listeners (5+ more 👎 than 👍): it keeps its slot; the sound starts only on this click. */}
      {current && radio.status === 'hidden' && <button type="button" className={`${barButton} mt-1 border-yellow-500 text-yellow-100`} onClick={() => playHiddenAnyway(current.id)} data-radio-play-anyway>
        <RadioIcon name="listen" size={16} /> Play anyway
      </button>}
    </section>
  );
}

/** 13.058 (Salem D.1, F, I): the purple controls: channel arrows first, then Pause/Listen, Stop, <Rewind, <<Rewind. Shown only while
 *  something is playing (or paused on an episode). Used left of the middle header's title and in the far-right LIVE NOW bar. Every
 *  press also turns the header ticker to "now playing" (radio-header-ticker.tsx). */
export function RadioControlGroup({ size = 16, className = '' }: { size?: number; className?: string }) {
  const radio = useRadio();
  const fresh = freshDirection();
  if (radio.mode === 'off' || !radio.current) return null;
  const playing = radio.status === 'playing' || radio.status === 'loading';
  const press = (action: () => void) => () => { action(); jumpTickerToNowPlaying(); };
  const b = 'uhub-radio-control inline-flex items-center justify-center rounded p-1 relative';
  return (
    <div className={`uhub-radio-controls inline-flex flex-none items-center gap-0.5 rounded-md px-1 py-0.5 ${className}`} role="group" aria-label="UnionRadio controls" data-radio-controls>
      {radio.mode === 'live' && <>
        <button type="button" className={b} onClick={press(() => changeChannel(-1))} aria-label={`Previous channel${fresh.previous ? ` (${fresh.previous} new)` : ''}`} title="Previous channel" data-radio-prev-channel>
          <RadioIcon name="previous" size={size} />{fresh.previous ? <FreshBadge count={fresh.previous} /> : null}
        </button>
        <button type="button" className={b} onClick={press(() => changeChannel(1))} aria-label={`Next channel${fresh.next ? ` (${fresh.next} new)` : ''}`} title="Next channel" data-radio-next-channel>
          <RadioIcon name="next" size={size} />{fresh.next ? <FreshBadge count={fresh.next} /> : null}
        </button>
      </>}
      {radio.mode === 'replay' && radio.replayQueue.length > 1 && <>
        <button type="button" className={b} onClick={press(() => nextInReplay(-1))} aria-label="Previous" title="Previous"><RadioIcon name="previous" size={size} /></button>
        <button type="button" className={b} onClick={press(() => nextInReplay(1))} aria-label="Next" title="Next"><RadioIcon name="next" size={size} /></button>
      </>}
      <button type="button" className={`${b} uhub-radio-pause-button`} onClick={press(() => pauseOrResume())} aria-label={playing ? 'Pause' : 'Listen'} title={playing ? 'Pause' : 'Listen'} data-radio-pause>
        <RadioIcon name={playing ? 'pause' : 'listen'} size={size} />
      </button>
      <button type="button" className={b} onClick={press(stopRadio)} aria-label="Stop" title="Stop" data-radio-stop><RadioIcon name="stop" size={size} /></button>
      <button type="button" className={b} onClick={press(() => rewindRadio(10))} aria-label="Back 10 seconds" title="<Rewind: back 10 seconds" data-radio-rewind><RadioIcon name="rewind" size={size} /></button>
      <button type="button" className={b} onClick={press(restartEpisode)} aria-label="Back to the start" title="<<Rewind: back to the start" data-radio-restart><RadioIcon name="restart" size={size} /></button>
    </div>
  );
}

/** The "New" note on a channel arrow (13.054). */
function FreshBadge({ count }: { count: number }) {
  return <span className="absolute -right-2 -top-2 flex items-center" aria-hidden data-radio-fresh-badge>
    <RadioIcon name="fresh" size={20} />{count > 1 ? <span className="ml-[-4px] rounded-full bg-green-600 px-1 text-[9px] font-bold text-black">{count}</span> : null}
  </span>;
}

