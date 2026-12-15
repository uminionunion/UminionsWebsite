// README 13.056 (Salem E): share links. https://uminion.com/?unionradio=e123 (episode 123) or ?unionradio=b45 (broadcast 45).
// App.tsx reads the link once when the page loads, opens the uHub on "Broadcasts- UnionRadio#15", and UnionRadioView shows
// that episode / broadcast at the top, ready to play. The address bar is cleaned afterwards (like ?openProfile=).
export type SharedRadio = { kind: 'episode' | 'broadcast'; id: number };

let pending: SharedRadio | null = null;

/** Reads ?unionradio= from the address; returns what it points at (or null). */
export function readSharedRadioFromUrl(): SharedRadio | null {
  if (typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get('unionradio') || '';
  const match = /^([eb])([1-9]\d{0,9})$/.exec(value.trim());
  if (!match) return null;
  pending = { kind: match[1] === 'e' ? 'episode' : 'broadcast', id: Number(match[2]) };
  return pending;
}

export const hasSharedRadio = () => !!pending;

/**
 * UnionRadioView takes it. 13.056 big test: the screen can be built twice while the page starts (the phone layout settles after
 * the first draw), and the first copy used to take it alone, so about 1 load in 6 lost the shared item. Now every copy made in
 * the first 10 s after the first take gets it; after that (a later visit to the screen) it is gone. Closing the panel clears it.
 * ~~pending = null on the first take~~ (out of date)
 */
let takenAt = 0;
export function takeSharedRadio(): SharedRadio | null {
  if (!pending) return null;
  if (!takenAt) takenAt = Date.now();
  if (Date.now() - takenAt > 10_000) { pending = null; return null; }
  return pending;
}
export function clearSharedRadio() { pending = null; }
