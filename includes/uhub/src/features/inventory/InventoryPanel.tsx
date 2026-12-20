// README 22.038 (Salem 2026-12-17): Home → "My Inventory": what the logged-in member owns (PixelTickets first; later eItems, eProducts…),
// where each thing is used, and the last changes (bought, refunded, spent on which pixel). Reads lib/inventory.ts; adds nothing itself.
import { Ticket, Package } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { ITEM_LOOK, changeText, useInventory, type InventoryItem } from '../../lib/inventory';
import { trackMillionPixel } from '../../lib/site-monitor';
import TicketColourChips from './TicketColourChips'; // 22.040 coloured tickets
import { ticketColoursText } from '../../lib/pixel-ticket-colours';

const when = (at: string | null) => (at ? new Date(at.includes('T') ? at : `${at.replace(' ', 'T')}Z`).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

export default function InventoryPanel({ active, onUse }: { active: boolean; onUse?: (item: InventoryItem, button: { page: number; number: number }) => void }) {
  const inventory = useInventory(active);
  if (inventory.status === 'idle' || (inventory.status === 'loading' && !inventory.items.length)) {
    return <div className="h-16 animate-pulse rounded border border-gray-800" aria-busy="true" />;
  }
  if (inventory.status === 'error') return <p role="alert" className="text-sm text-red-400">{inventory.error}</p>;
  return <div data-home-inventory>
    <ul className="space-y-2">
      {inventory.items.map(item => {
        const button = ITEM_LOOK[item.kind]?.button;
        return <li key={`${item.kind}:${item.key}`} className="flex flex-wrap items-center gap-2 rounded border border-gray-800 p-2" data-inventory-item={item.kind}>
          {item.kind === 'pixeltickets' ? <Ticket className="h-5 w-5 text-cyan-300" aria-hidden="true" /> : <Package className="h-5 w-5" aria-hidden="true" />}
          {item.kind !== 'uniondollars' && <span className="font-semibold">{item.name}</span>}
          {/* 22.047 (Salem): unionDollars are kept in cents and shown as "$100.00 unionDollars" */}
          <span className="tabular-nums text-lg font-bold" data-inventory-quantity>{item.kind === 'uniondollars' ? `$${(item.quantity / 100).toFixed(2)} unionDollars` : item.quantity.toLocaleString()}</span>
          {item.kind === 'pixeltickets' && <TicketColourChips total={item.quantity} className="basis-full" />}
          {item.usedFor && <span className="text-xs text-muted-foreground">{item.usedFor}{item.usedIn ? ` (${item.usedIn})` : ''}</span>}
          {button && onUse && <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={() => {
            if (item.kind === 'pixeltickets') trackMillionPixel('open from home');
            onUse(item, button);
          }}>Use</Button>}
        </li>;
      })}
    </ul>
    {inventory.recent.length > 0 && <details className="mt-2 text-xs">
      <summary className="cursor-pointer text-muted-foreground">Recent changes</summary>
      <ul className="mt-1 space-y-1" data-inventory-recent>
        {inventory.recent.map((change, index) => <li key={index} className="flex flex-wrap gap-2 border-b border-gray-900 pb-1">
          <span className={`tabular-nums font-semibold ${change.delta > 0 ? 'text-green-400' : 'text-amber-300'}`}>{change.delta > 0 ? '+' : ''}{change.delta.toLocaleString()}</span>
          <span>{changeText(change)}</span>
          {change.kind === 'pixeltickets' && change.delta !== 0 && <span className="text-muted-foreground">({ticketColoursText(change.delta)})</span>}
          <span className="ml-auto text-muted-foreground">{when(change.at)}</span>
        </li>)}
      </ul>
    </details>}
  </div>;
}
