// README 22.040 (Salem 2026-12-17): coloured PixelTickets, server copy of includes/uhub/src/lib/pixel-ticket-colours.ts (same list,
// same rule). The database keeps ONE number per member; this only turns it into colours for the inventory answer and Traffic page 20.
// 1 PixelTicket = 1 Black; always piled up into the biggest colours.
export const TICKET_COLOURS = [
  { key: 'double-diamond', name: 'Double Diamond', value: 1000 },
  { key: 'diamond', name: 'Diamond', value: 500 },
  { key: 'gold', name: 'Gold', value: 250 },
  { key: 'silver', name: 'Silver', value: 100 },
  { key: 'sapphire', name: 'Sapphire', value: 50 },
  { key: 'ruby', name: 'Ruby', value: 25 },
  { key: 'emerald', name: 'Emerald', value: 10 },
  { key: 'purple', name: 'Purple', value: 5 },
  { key: 'black', name: 'Black', value: 1 },
] as const;
export type ColourKey = typeof TICKET_COLOURS[number]['key'];

/** 32 → { ruby: 1, purple: 1, black: 2 } (every colour present, 0 when none). */
export function ticketColourCounts(total: number): Record<ColourKey, number> {
  let left = Math.floor(Math.abs(Number(total) || 0));
  const out = {} as Record<ColourKey, number>;
  for (const colour of TICKET_COLOURS) { out[colour.key] = Math.floor(left / colour.value); left -= out[colour.key] * colour.value; }
  return out;
}

/** 32 → "1 Ruby, 1 Purple, 2 Black"; 0 → "none". */
export function ticketColoursText(total: number): string {
  const counts = ticketColourCounts(total);
  const parts = TICKET_COLOURS.filter(c => counts[c.key] > 0).map(c => `${counts[c.key].toLocaleString('en-US')} ${c.name}`);
  return parts.length ? parts.join(', ') : 'none';
}
