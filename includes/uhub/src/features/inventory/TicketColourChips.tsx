// README 22.040 (Salem 2026-12-17): a PixelTicket number shown as coloured tickets (lib/pixel-ticket-colours.ts), e.g. 32 →
// [1 Ruby] [1 Purple] [2 Black]. Used by Home → My Inventory and the Million-Pixel popup. Display only: the number itself is the truth.
import { ticketColours, ticketColoursText } from '../../lib/pixel-ticket-colours';

export default function TicketColourChips({ total, size = 'md', className = '' }: { total: number; size?: 'sm' | 'md'; className?: string }) {
  const colours = ticketColours(total);
  const pad = size === 'sm' ? 'px-1.5 py-0 text-[11px]' : 'px-2 py-0.5 text-xs';
  if (!colours.length) return <span className={`text-xs text-muted-foreground ${className}`} data-ticket-colours="none">no tickets</span>;
  return <span className={`inline-flex flex-wrap items-center gap-1 ${className}`} data-ticket-colours={ticketColoursText(total)} aria-label={ticketColoursText(total)}>
    {colours.map(c => <span key={c.key} className={`inline-flex items-center gap-1 rounded-full border font-semibold tabular-nums ${pad}`}
      style={{ background: c.swatch, color: c.text, borderColor: c.key === 'black' ? '#6b7280' : 'transparent' }} title={`${c.name} ticket = ${c.value.toLocaleString()} PixelTicket${c.value === 1 ? '' : 's'}`}
      data-ticket-colour={c.key}>{c.count.toLocaleString()} {c.name}</span>)}
  </span>;
}
