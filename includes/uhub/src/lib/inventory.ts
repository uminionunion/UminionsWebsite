// README 22.038 (Salem 2026-12-17): the logged-in member's inventory, shared by Home → My Inventory and Million-Pixel#23.
//   "Inventory needs easy way to add items, so other 10,000 buttons can add items to inventory"  (Salem)
// Items are only ever ADDED on the server (uhub-api/server/inventory.ts addInventoryItem, after a confirmed payment or reward). This
// file only reads them (GET /api/inventory) and tells every open window when they changed (refreshInventory), so painting a pixel
// updates Home and buying tickets updates the board.
// A new kind of item: add it to INVENTORY_KINDS in server/inventory.ts AND to ITEM_LOOK below (which button "Use" opens).
import { useEffect, useSyncExternalStore } from 'react';

export type InventoryItem = { kind: string; key: string; name: string; quantity: number; usedFor: string | null; usedIn: string | null };
export type InventoryChange = { kind: string; key: string; delta: number; reason: string | null; at: string | null };
export type InventoryState = { status: 'idle' | 'loading' | 'ready' | 'error'; items: InventoryItem[]; recent: InventoryChange[]; error: string };

/** How each kind looks, and which custom button opens the place where it is used (page 1 button 4 = Million-Pixel#23). */
export const ITEM_LOOK: Record<string, { button?: { page: number; number: number } }> = {
  pixeltickets: { button: { page: 1, number: 4 } },
};

let state: InventoryState = { status: 'idle', items: [], recent: [], error: '' };
const listeners = new Set<() => void>();
const set = (next: Partial<InventoryState>) => { state = { ...state, ...next }; listeners.forEach(listener => listener()); };
let loading: Promise<void> | null = null;

/** Loads the inventory again and tells every window that shows it. Safe to call often (one request at a time). */
export function refreshInventory(): Promise<void> {
  if (loading) return loading;
  if (state.status === 'idle') set({ status: 'loading' });
  loading = fetch('/api/inventory?recent=15', { credentials: 'include', cache: 'no-store' })
    .then(async response => {
      if (response.status === 401) { set({ status: 'ready', items: [], recent: [], error: '' }); return; }
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'Your inventory could not be loaded.');
      set({ status: 'ready', items: Array.isArray(body.items) ? body.items : [], recent: Array.isArray(body.recent) ? body.recent : [], error: '' });
    })
    .catch((error: Error) => set({ status: 'error', error: error.message || 'Your inventory could not be loaded.' }))
    .finally(() => { loading = null; });
  return loading;
}
/** Forgets the inventory (log out). */
export function clearInventory() { set({ status: 'idle', items: [], recent: [], error: '' }); }

/** The inventory in a React component; loads it the first time while `active` (logged in and on screen). */
export function useInventory(active = true): InventoryState {
  const value = useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => state);
  useEffect(() => { if (active) void refreshInventory(); }, [active]);
  return value;
}

export const quantityOf = (inventory: InventoryState, kind: string, key = kind) => inventory.items.find(i => i.kind === kind && i.key === key)?.quantity ?? 0;

/** Words for a ledger line ("pixel 10,20 change 3" → "Painted pixel (10, 20), layer 3"). */
export function changeText(change: InventoryChange) {
  const reason = change.reason || '';
  const paint = /^pixel (\d+),(\d+) change (\d+)$/.exec(reason);
  if (paint) return `Painted pixel (${paint[1]}, ${paint[2]}), layer ${paint[3]}`;
  if (/^bought/.test(reason)) return reason.replace(/^bought/, 'Bought');
  if (/^refunded/.test(reason)) return reason.replace(/^refunded/, 'Refunded');
  return reason || (change.delta > 0 ? 'Added' : 'Used');
}
