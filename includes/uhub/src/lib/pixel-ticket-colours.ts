// README 22.040 (Salem 2026-12-17): coloured PixelTickets. The database keeps ONE number per member (MillionPixelUserTickets); members
// SEE that number as coloured tickets, always piled up into the biggest colours ("4 black becomes one purple when it gains one more
// black … Always piling up to highest"). 1 PixelTicket = 1 Black. The server has the same list in uhub-api/server/pixel-ticket-colours.ts
// (keep both the same; tests/million-pixel-colours-22040.test.mjs checks it).
export type TicketColour = { key: string; name: string; value: number; swatch: string; text: string };

/** Biggest first. */
export const TICKET_COLOURS: TicketColour[] = [
  { key: 'double-diamond', name: 'Double Diamond', value: 1000, swatch: 'linear-gradient(135deg,#e0f7ff,#9be7ff 45%,#ffffff 55%,#7dd3fc)', text: '#0c4a6e' },
  { key: 'diamond', name: 'Diamond', value: 500, swatch: '#b9f2ff', text: '#0c4a6e' },
  { key: 'gold', name: 'Gold', value: 250, swatch: '#d4af37', text: '#1f1300' },
  { key: 'silver', name: 'Silver', value: 100, swatch: '#c0c0c0', text: '#111827' },
  { key: 'sapphire', name: 'Sapphire', value: 50, swatch: '#1d4ed8', text: '#ffffff' },
  { key: 'ruby', name: 'Ruby', value: 25, swatch: '#be123c', text: '#ffffff' },
  { key: 'emerald', name: 'Emerald', value: 10, swatch: '#059669', text: '#ffffff' },
  { key: 'purple', name: 'Purple', value: 5, swatch: '#7c3aed', text: '#ffffff' },
  { key: 'black', name: 'Black', value: 1, swatch: '#000000', text: '#ffffff' },
];

export type ColourCount = TicketColour & { count: number };

/** 32 → [1 Ruby, 1 Purple, 2 Black]. Only colours with at least one ticket, biggest first. Negative numbers count as their size. */
export function ticketColours(total: number): ColourCount[] {
  let left = Math.floor(Math.abs(Number(total) || 0));
  const out: ColourCount[] = [];
  for (const colour of TICKET_COLOURS) {
    const count = Math.floor(left / colour.value);
    if (count > 0) { out.push({ ...colour, count }); left -= count * colour.value; }
  }
  return out;
}

/** 32 → "1 Ruby, 1 Purple, 2 Black"; 0 → "none". */
export function ticketColoursText(total: number): string {
  const parts = ticketColours(total).map(c => `${c.count.toLocaleString()} ${c.name}`);
  return parts.length ? parts.join(', ') : 'none';
}
