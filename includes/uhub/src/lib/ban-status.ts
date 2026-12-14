// README 13.047 (2026-12-13, Salem): is this visitor PermaBanned (the uHub must not open) or removed from UmiMatch (UmiMatch must
// not open)? Asked from the server (`/api/ban-status`, uhub-api/server/site-bans.ts) when the page loads and whenever the signed-in
// account changes. One shared store for every React root; the notice itself is drawn by components/BanNotice.tsx.
import { useSyncExternalStore } from 'react';

export const PERMABAN_TEXT = "You've been PermaBanned. Please Contact an Admin if you think this is Wrong or a Mistake.";
export const UMIMATCH_BAN_TEXT = "You've been Banned from UmiMatch. Please Contact an Admin if you think this is Wrong or a Mistake.";

type BanState = { known: boolean; permabanned: boolean; umimatchBanned: boolean; notice: string | null; noticeId: number };
let state: BanState = { known: false, permabanned: false, umimatchBanned: false, notice: null, noticeId: 0 };
const listeners = new Set<() => void>();
const set = (next: Partial<BanState>) => { state = { ...state, ...next }; listeners.forEach(l => l()); };

export const getBanState = () => state;
export const useBanState = () => useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, getBanState);

/** Shows the black-and-orange notice (again, if it is already up). */
export const showBanNotice = (text: string) => set({ notice: text, noticeId: state.noticeId + 1 });
export const hideBanNotice = () => set({ notice: null });

let pending: Promise<BanState> | null = null;
export function refreshBanStatus(): Promise<BanState> {
  if (pending) return pending;
  pending = fetch('/api/ban-status', { credentials: 'include', cache: 'no-store' })
    .then(r => (r.ok ? r.json() : null))
    .then(d => { set({ known: true, permabanned: !!d?.permabanned, umimatchBanned: !!d?.umimatchBanned }); return state; })
    .catch(() => state) // the check failing never locks anyone out
    .finally(() => { pending = null; });
  return pending;
}

/** Any API answer that says the account is banned updates the store at once (e.g. UmiMatch's 403). */
export function noteBanAnswer(body: { permabanned?: boolean; umimatchBanned?: boolean } | null | undefined) {
  if (body?.permabanned) { set({ known: true, permabanned: true, umimatchBanned: true }); showBanNotice(PERMABAN_TEXT); }
  else if (body?.umimatchBanned) { set({ known: true, umimatchBanned: true }); showBanNotice(UMIMATCH_BAN_TEXT); }
}
