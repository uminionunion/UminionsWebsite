import { useSyncExternalStore } from 'react';

interface MutePreference {
  muted: boolean;
  listeners: Set<() => void>;
  key?: string;
}

// ~~{ muted: true, ... }~~ (out of date, 22.033, Salem B 2026-12-17: the site starts UNMUTED; Mute is only for people who pick it.
// Airing videos that start by themselves stay muted through the radio engine's own mute, see radio-engine.ts setMutedWatch.)
const siteSound: MutePreference = { muted: false, listeners: new Set() };
const memeSounds = new Map<string, MutePreference>();

function usePreference(preference: MutePreference) {
  const muted = useSyncExternalStore(
    listener => {
      preference.listeners.add(listener);
      return () => { preference.listeners.delete(listener); };
    },
    () => preference.muted,
  );
  const setMuted = (value: boolean) => {
    if (preference.muted === value) return;
    preference.muted = value;
    if (preference.key) {
      try {
        localStorage.setItem(preference.key, String(value));
      } catch (error) {
        console.error('[MEMEBOX SOUND] Unable to save sound preference:', error);
      }
    }
    preference.listeners.forEach(listener => listener());
  };
  return { muted, setMuted };
}

/** README 13.053: UnionRadio's Listen button turns site sound on (the person asked for sound); also used by the radio engine. */
export function setSiteMuted(value: boolean) {
  if (siteSound.muted === value) return;
  siteSound.muted = value;
  siteSound.listeners.forEach(listener => listener());
  document.querySelectorAll<HTMLMediaElement>('[data-union-radio-player]').forEach(player => { player.muted = value; });
}
export const isSiteMuted = () => siteSound.muted;
export function onSiteMuteChange(listener: () => void) {
  siteSound.listeners.add(listener);
  return () => { siteSound.listeners.delete(listener); };
}

export function useSiteWideMute() {
  const { muted, setMuted } = usePreference(siteSound);
  const toggle = () => {
    const next = !siteSound.muted;
    setMuted(next);
    document.querySelectorAll<HTMLMediaElement>('[data-union-radio-player]').forEach(player => {
      player.muted = next;
      if (!next && player.autoplay) {
        void player.play().catch(error => console.warn('[UNION RADIO] Playback could not start:', error));
      }
    });
  };
  return { muted, toggle };
}

export function useMemeMute(userId: number | string | undefined) {
  const key = `uhub:memebox-muted:${userId ?? 'visitor'}`;
  let preference = memeSounds.get(key);
  if (!preference) {
    let muted = true;
    try {
      muted = localStorage.getItem(key) !== 'false';
    } catch (error) {
      console.error('[MEMEBOX SOUND] Unable to read sound preference:', error);
    }
    preference = { muted, key, listeners: new Set() };
    memeSounds.set(key, preference);
  }
  const { muted, setMuted } = usePreference(preference);
  const owner = String(userId ?? 'visitor');
  return {
    muted,
    owner,
    setMuted: (value: boolean) => {
      setMuted(value);
      document.querySelectorAll<HTMLMediaElement>('[data-meme-sound-owner]').forEach(player => {
        if (player.dataset.memeSoundOwner !== owner) return;
        player.muted = value;
        if (!value && player.autoplay) {
          void player.play().catch(error => console.warn('[MEMEBOX SOUND] Playback could not start:', error));
        }
      });
    },
  };
}
