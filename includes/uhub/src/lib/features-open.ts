// README 22.042 (Salem 2026-12-18): "When i clicked the admin hub button, as admin 1, then site traffic, then store, then switches, then
// click 'open' to open the million pixels. I noticed the palm tree did not turn on for everyone. All users should have access to palm
// tree and the bumbleebee button once this is switched on."
// The buttons never asked the server whether the switch was on, so they stayed greyed for everyone but user id 1. This small store asks
// once at start, every 2 minutes after, and right after user id 1 flips the switch (StoreAdminPanel.tsx), and the button grid
// (CustomButtonGrid.tsx) and the click handler (custom-button-actions.ts) read it. One switch opens both:
//   button 4  = the palm tree, Million-Pixel#23
//   button 14 = the bee, TheGardenBux (the wrench / GitHub link moved to button 24 on button page 2)
// The server still checks every paint, post and vote on its own (million-pixel.ts, gardenbux.ts); this only lights the buttons.
// Undo: make featuresOpenNow() return { millionPixel: false, gardenBux: false } (buttons go back to user id 1 only).
import { useSyncExternalStore } from 'react';

export type FeaturesOpen = { millionPixel: boolean; gardenBux: boolean };

let current: FeaturesOpen = { millionPixel: false, gardenBux: false };
const listeners = new Set<() => void>();
let started = false;

const emit = () => listeners.forEach(listener => listener());

export async function refreshFeaturesOpen(): Promise<FeaturesOpen> {
  try {
    const response = await fetch('/api/features-open', { credentials: 'include', cache: 'no-store' });
    if (response.ok) {
      const body = await response.json();
      const next = { millionPixel: body?.millionPixel === true, gardenBux: body?.gardenBux === true || body?.millionPixel === true };
      if (next.millionPixel !== current.millionPixel || next.gardenBux !== current.gardenBux) { current = next; emit(); }
    }
  } catch { /* keep what we had */ }
  return current;
}


/** Set right away from a known answer (user id 1's switch), then the next refresh confirms it. */
export function setFeaturesOpen(open: boolean) {
  current = { millionPixel: open, gardenBux: open };
  emit();
}

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  void refreshFeaturesOpen();
  window.setInterval(() => { if (document.visibilityState !== 'hidden') void refreshFeaturesOpen(); }, 120_000);
}

/** What the switch says right now (for click handlers outside React, e.g. a banner on a phone where the grid isn't drawn). */
export function featuresOpenNow(): FeaturesOpen {
  start();
  return current;
}

export function useFeaturesOpen(): FeaturesOpen {
  start();
  return useSyncExternalStore(
    listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    () => current,
    () => current,
  );
}

/** Who may use each button: user id 1 always; everyone (logged out too, for looking) once it is switched on. */
export const mayUseMillionPixel = (userId: number | null | undefined, open = current) => userId === 1 || open.millionPixel;
export const mayUseGardenBux = (userId: number | null | undefined, open = current) => userId === 1 || (Boolean(userId) && open.gardenBux);
