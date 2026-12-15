// README 13.059 (Salem B.2.6): the projector button (button 15 of the 10,000) opens UnionRadio#15 → My Broadcasts with the upload form
// on Go-Live!; the 2nd click picks unionTV#15, the 3rd Go-Live! again, and so on. Tiny and always loaded (the form itself is lazy).
import { useSyncExternalStore } from 'react';

export type UploadKind = 'talk' | 'episode' | 'golive' | 'tv';
let pick: { kind: UploadKind; nonce: number } | null = null;
let projectorClicks = 0;
const listeners = new Set<() => void>();

export function requestUploadKind(kind: UploadKind) {
  pick = { kind, nonce: (pick?.nonce || 0) + 1 };
  listeners.forEach(listener => listener());
}

/** Button 15: Go-Live!, then unionTV#15, then Go-Live!, … (per page visit). */
export function nextProjectorKind(): UploadKind {
  projectorClicks += 1;
  return projectorClicks % 2 === 1 ? 'golive' : 'tv';
}

export const useUploadPick = () => useSyncExternalStore(
  listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => pick);
