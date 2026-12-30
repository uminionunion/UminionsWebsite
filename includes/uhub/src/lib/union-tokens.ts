// README 22.082 (Salem 2026-12-30, V4.01.10 MiiiiniPatch): unionTokens packs ("1 -UnionToken" … "100 -UnionToken" in WooCommerce), shown in the
// UnionArena#25 store (QuadrantsModal.tsx) and offered by the umiRO window when a player doesn't have enough (UmiroGame.tsx). Buying goes
// through the right-side checkout panel (openQuickBuy); the server adds the tokens only after WooCommerce says the order is paid
// (uhub-api/server/union-tokens.ts). Salem: "if it costs 3? itd offer 5. if it costs 8? itd offer 10. if it costs 21? itd offer 25. if it
// costs 90? itd offer 100".
import { openQuickBuy } from './woo-cart';

export type UnionTokenPack = { wc_id: number; name: string; price: string | null; tokens: number; permalink: string | null; image_url: string | null };
export const UNIONTOKEN_STORE = 25; // UnionArena#25

let cached: { at: number; packs: UnionTokenPack[] } | null = null;
/** The packs for sale, smallest first (asked again after a minute). */
export async function fetchUnionTokenPacks(force = false): Promise<UnionTokenPack[]> {
  if (!force && cached && Date.now() - cached.at < 60_000) return cached.packs;
  const response = await fetch('/api/uniontokens/packs', { credentials: 'include', cache: 'no-store' });
  const body = response.ok ? await response.json().catch(() => ({})) : {};
  const packs: UnionTokenPack[] = Array.isArray(body.packs) ? body.packs.filter((p: UnionTokenPack) => Number.isInteger(p.wc_id) && p.tokens > 0) : [];
  cached = { at: Date.now(), packs };
  return packs;
}

/** The smallest pack that covers what is missing, or the biggest when none does. */
export function packFor<T extends { tokens: number }>(packs: T[], missing: number): T | null {
  const sorted = [...packs].sort((a, b) => a.tokens - b.tokens);
  if (!sorted.length) return null;
  return sorted.find(p => p.tokens >= missing) || sorted[sorted.length - 1];
}
export const packQuantity = (pack: { tokens: number }, missing: number) => Math.max(1, Math.min(99, Math.ceil(missing / Math.max(1, pack.tokens))));

export const packLabel = (pack: UnionTokenPack, quantity = 1) =>
  `${quantity > 1 ? `${quantity} × ` : ''}${pack.tokens} unionToken${pack.tokens === 1 ? '' : 's'}${pack.price ? ` for $${pack.price}${quantity > 1 ? ' each' : ''}` : ''}`;

/** Opens the checkout side panel with the pack that covers `missing` tokens. Answers the pack, or null when none is for sale. */
export async function offerUnionTokens(missing: number): Promise<{ pack: UnionTokenPack; quantity: number } | null> {
  const need = Math.max(1, Math.trunc(Number(missing) || 1));
  const pack = packFor(await fetchUnionTokenPacks(), need);
  if (!pack) return null;
  const quantity = packQuantity(pack, need);
  openQuickBuy({ wcId: pack.wc_id, name: packLabel(pack, quantity), quantity, permalink: pack.permalink });
  return { pack, quantity };
}
