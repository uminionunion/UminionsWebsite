// README 13.053: while UnionRadio plays and its screen is closed, a small bar (bottom-left) shows what is on with
// Pause / Stop, and reminder notices. 13.054: <Rewind, a "New" note when another channel starts, UnionRadio emojis. Also tells the radio engine when someone signs in (reminders need it).
import { useEffect } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { freshDirection, pauseOrResume, playHiddenAnyway, rewindRadio, setRadioSignedIn, stopRadio, useRadio } from '../../lib/radio-engine';
import { RadioIcon } from './radio-ui';

export default function RadioMiniBar() {
  const { user } = useAuth();
  const radio = useRadio();
  useEffect(() => { setRadioSignedIn(!!user); }, [user]);
  if (radio.viewOpen || radio.mode === 'off') return null;
  const channel = radio.mode === 'live' && radio.current ? radio.channels.find(c => c.episode?.id === radio.current?.id) : null;
  const playing = radio.status === 'playing' || radio.status === 'loading';
  const fresh = freshDirection();
  return (
    <div className="fixed bottom-3 left-3 z-[100300] flex max-w-[min(92vw,420px)] items-center gap-2 rounded-full border border-orange-600 bg-black/90 px-3 py-1 text-xs text-white shadow-lg"
      role="region" aria-label="UnionRadio is playing" data-radio-mini-bar>
      <RadioIcon name="radio" size={20} />
      <span className="min-w-0 flex-1 truncate">
        {channel ? `CH ${channel.number} · ` : radio.mode === 'replay' ? `${radio.replayLabel || 'Replay'} · ` : ''}
        {radio.current?.name || radio.notice || 'UnionRadio'}
        {radio.behindLive ? ' · behind live' : ''}
      </span>
      {(fresh.next > 0 || fresh.previous > 0) && <span className="flex items-center" title="A new show came on air on another channel (open UnionRadio to switch)"><RadioIcon name="fresh" size={20} /></span>}
      {radio.current && radio.status === 'hidden' && <button type="button" onClick={() => playHiddenAnyway(radio.current!.id)} title="Hidden by listeners (5+ more 👎 than 👍). Play it anyway"
        className="rounded-full border border-yellow-500 bg-transparent px-2 py-0.5 text-yellow-100 hover:bg-gray-800" data-radio-play-anyway>Hidden · Play anyway</button>}
      {radio.current && <button type="button" onClick={() => rewindRadio(10)} aria-label="Back 10 seconds" title="<Rewind: back 10 seconds" className="rounded-full bg-transparent p-1 text-white hover:bg-gray-800"><RadioIcon name="rewind" size={18} /></button>}
      <button type="button" onClick={() => pauseOrResume()} aria-label={playing ? 'Pause UnionRadio' : 'Play UnionRadio'} className="rounded-full bg-transparent p-1 text-white hover:bg-gray-800">
        <RadioIcon name={playing ? 'pause' : 'listen'} size={18} />
      </button>
      <button type="button" onClick={stopRadio} aria-label="Stop UnionRadio" className="rounded-full bg-transparent p-1 text-white hover:bg-gray-800"><RadioIcon name="stop" size={16} /></button>
    </div>
  );
}
