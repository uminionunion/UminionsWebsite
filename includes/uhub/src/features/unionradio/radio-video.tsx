// README 13.059 (Salem B.2.1 / B.2.2): where a Go-Live! or unionTV#15 picture shows. The radio engine has ONE player (a <video> that
// also plays sound, lib/radio-engine.ts). While a video item is on, the newest stage on screen borrows that player and shows it;
// when the stage goes away the player goes back, hidden, into <body> (moving it does not stop it). So the sound never stops when you
// move around the hub. Stages: the takeover panel at the top of UnionNews (desktop "blue" area), the phone's UnionNews#14 carousel
// spot ("Coming Soon This Week!!!", Salem B.2.1), and UnionRadio#15's Live Now page. Videos start muted unless the site is unmuted.
import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { radioMediaElement, soundOn, useRadio, useRadioVideoShowing, useRadioWatchingMuted, KIND_NAMES, isVideoItem, watchVideoMuted } from '../../lib/radio-engine';
import { useSiteWideMute } from '../../lib/media-sound';

const stages: HTMLDivElement[] = [];

function placePlayer() {
  const el = radioMediaElement();
  const stage = stages[stages.length - 1];
  if (stage) {
    if (el.parentElement !== stage) stage.appendChild(el);
    el.style.display = 'block';
    el.style.width = '100%';
    el.style.height = '100%';
    el.style.objectFit = 'contain';
    el.style.background = '#000';
    el.removeAttribute('aria-hidden');
    el.setAttribute('aria-label', 'unionTV#15 video');
  } else {
    if (el.parentElement !== document.body) document.body.appendChild(el);
    el.style.display = 'none';
    el.setAttribute('aria-hidden', 'true');
  }
}

/** 13.059 (Salem B.2.1): while a Go-Live! / unionTV#15 airs, start it muted for someone who is not listening to anything. */
export function useMutedVideoTakeover(enabled = true) {
  const radio = useRadio();
  const videoId = radio.channels.find(c => isVideoItem(c.episode))?.episode?.id ?? null;
  useEffect(() => { if (enabled && videoId) watchVideoMuted(); }, [enabled, videoId]);
}

/** A box the playing video fills. Renders nothing while no video is on. */
export function RadioVideoStage({ className = '', label = true }: { className?: string; label?: boolean }) {
  const showing = useRadioVideoShowing();
  const radio = useRadio();
  const { muted: siteMuted } = useSiteWideMute();
  const watchingMuted = useRadioWatchingMuted();
  const muted = siteMuted || watchingMuted; // 22.033: the site starts unmuted; a video that started by itself is still muted
  const box = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const node = box.current;
    if (!showing || !node) return;
    stages.push(node);
    placePlayer();
    return () => {
      const at = stages.lastIndexOf(node);
      if (at >= 0) stages.splice(at, 1);
      placePlayer();
    };
  }, [showing]);
  if (!showing) return null;
  const item = radio.current;
  return (
    <div className={`relative overflow-hidden rounded-md border border-orange-700/60 bg-black ${className}`} data-radio-video-stage>
      <div ref={box} className="h-full w-full" />
      {label && item && (
        <div className="pointer-events-none absolute left-1 top-1 flex max-w-[90%] items-center gap-1 rounded bg-black/70 px-1 text-[11px] text-white">
          <span className="rounded bg-red-600 px-1 font-bold">{KIND_NAMES[item.kind] || 'unionTV#15'}</span>
          <span className="truncate">{item.name}</span>
        </div>
      )}
      {muted && (
        <button type="button" className="uhub-orange-shine-hover absolute bottom-1 right-1 rounded border border-white/60 bg-black/70 px-2 py-0.5 text-xs text-white hover:bg-orange-600"
          onClick={soundOn} data-radio-video-unmute aria-label="Unmute the video">
          🔇 Tap for sound
        </button>
      )}
    </div>
  );
}
