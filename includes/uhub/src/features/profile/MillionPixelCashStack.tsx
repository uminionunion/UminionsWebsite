// README 22.042 (Salem 2026-12-18): "It should be the emojis of a stack of cash, colored, differently, pending on the ticket". An emoji
// can't be recoloured exactly, so this is a small drawing of a stack of cash (like 💵 piled up) in the ticket's own colour
// (lib/pixel-ticket-colours.ts: Black, Purple, Emerald, Ruby, Sapphire, Silver, Gold, Diamond, Double Diamond). Display only.
import React, { useId } from 'react';
import type { TicketColour } from '../../lib/pixel-ticket-colours';

/** The first colour of a swatch (a gradient's first colour, or the colour itself). */
const solid = (swatch: string) => swatch.match(/#[0-9a-fA-F]{6}/)?.[0] || '#000000';

export default function CashStack({ colour, size = 44 }: { colour: TicketColour; size?: number }) {
  const gradientId = `cash-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const isGradient = colour.swatch.startsWith('linear-gradient');
  const stops = isGradient ? [...colour.swatch.matchAll(/#[0-9a-fA-F]{6}/g)].map(m => m[0]) : [];
  const fill = isGradient ? `url(#${gradientId})` : colour.swatch;
  const edge = colour.key === 'black' ? '#6b7280' : 'rgba(0,0,0,0.45)';
  const mark = colour.text;
  // Three bills, each a little higher and to the right, the front one with the round seal and the band, like the money emoji.
  return <svg width={size} height={size * 0.8} viewBox="0 0 50 40" role="img" aria-label={`${colour.name} stack of cash`} data-cash-stack={colour.key}>
    {isGradient && <defs><linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
      {stops.map((stop, index) => <stop key={index} offset={`${(index / Math.max(1, stops.length - 1)) * 100}%`} stopColor={stop} />)}
    </linearGradient></defs>}
    {[0, 1, 2].map(layer => <rect key={layer} x={2 + (2 - layer) * 3} y={4 + layer * 6} width={36} height={20} rx={2.5}
      fill={layer === 2 ? fill : solid(colour.swatch)} stroke={edge} strokeWidth={1.2} opacity={layer === 2 ? 1 : 0.8} />)}
    <rect x={2} y={16} width={36} height={20} rx={2.5} fill="none" stroke={mark} strokeOpacity={0.35} strokeWidth={0.8} />
    <circle cx={20} cy={26} r={5.5} fill="none" stroke={mark} strokeWidth={1.4} />
    <text x={20} y={29.2} textAnchor="middle" fontSize={8.5} fontWeight={700} fill={mark} fontFamily="system-ui, sans-serif">$</text>
    <rect x={6} y={24.5} width={5} height={3} rx={1} fill={mark} opacity={0.55} />
    <rect x={29} y={24.5} width={5} height={3} rx={1} fill={mark} opacity={0.55} />
    <rect x={40} y={18} width={4} height={14} rx={1} fill="#facc15" stroke={edge} strokeWidth={0.8} />
  </svg>;
}
