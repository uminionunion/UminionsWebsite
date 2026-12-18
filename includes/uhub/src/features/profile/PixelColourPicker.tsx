// README 22.042 (Salem 2026-12-18): "Upgrade the color picker to a more better looking one". A palette of round swatches (tap one), a
// "custom" swatch that opens the device's own colour wheel, a hex box for an exact colour, and a big preview of the colour that will be
// painted. The value is always #rrggbb (the server only takes that; million-pixel.ts isHexColor).
import React, { useEffect, useState } from 'react';

export const PIXEL_PALETTE = [
  '#000000', '#3f3f46', '#a1a1aa', '#ffffff', '#7f1d1d', '#ef4444', '#f97316', '#facc15',
  '#fde68a', '#65a30d', '#22c55e', '#14532d', '#06b6d4', '#0ea5e9', '#1d4ed8', '#1e1b4b',
  '#7c3aed', '#c026d3', '#ec4899', '#fda4af', '#78350f', '#a16207', '#d6b48a', '#ffedd5',
];
const isHex = (value: string) => /^#[0-9a-fA-F]{6}$/.test(value);

export default function PixelColourPicker({ value, onChange }: { value: string; onChange: (colour: string, how: 'swatch' | 'custom') => void }) {
  const [typed, setTyped] = useState(value);
  useEffect(() => { setTyped(value); }, [value]);
  const current = value.toLowerCase();
  return <div className="space-y-1.5" data-pixel-colour-picker>
    <div className="flex items-center gap-2">
      <span className="h-8 w-8 shrink-0 rounded-md border-2 border-white/70 shadow-inner" style={{ background: value }} aria-hidden data-pixel-colour-preview />
      <div className="min-w-0 text-xs"><p className="font-semibold">Colour</p><p className="font-mono text-muted-foreground">{value.toUpperCase()}</p></div>
    </div>
    <div className="grid grid-cols-8 gap-1" role="radiogroup" aria-label="Colours">
      {PIXEL_PALETTE.map(colour => {
        const picked = colour === current;
        return <button key={colour} type="button" role="radio" aria-checked={picked} aria-label={`Colour ${colour}`} title={colour}
          onClick={() => onChange(colour, 'swatch')}
          className={`h-6 w-6 rounded-full border transition-transform hover:scale-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 ${picked ? 'scale-110 border-2 border-cyan-300 ring-2 ring-cyan-300/50' : 'border-gray-600'}`}
          style={{ background: colour }} data-pixel-swatch={colour} />;
      })}
    </div>
    <div className="flex items-center gap-2">
      {/* The device's own colour wheel, shown as a rainbow swatch. A span, not a label: front-page.php's label style leaks in (Quest 89). */}
      <span className="relative h-7 w-7 shrink-0 cursor-pointer overflow-hidden rounded-full border border-gray-500" title="Any colour"
        style={{ background: 'conic-gradient(#ef4444, #facc15, #22c55e, #06b6d4, #1d4ed8, #c026d3, #ef4444)' }}>
        <input type="color" aria-label="Pick any colour" value={isHex(value) ? value : '#ff0000'} onChange={event => onChange(event.target.value.toLowerCase(), 'custom')}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0" data-pixel-colour-custom />
      </span>
      <input value={typed} maxLength={7} aria-label="Colour code" placeholder="#ff0000" spellCheck={false}
        onChange={event => {
          const next = ('#' + event.target.value.replace(/[^0-9a-fA-F]/g, '')).slice(0, 7);
          setTyped(next);
          if (isHex(next)) onChange(next.toLowerCase(), 'custom');
        }}
        className="w-24 rounded border border-gray-600 bg-gray-900 px-1.5 py-1 font-mono text-xs text-white" data-pixel-colour-hex />
    </div>
  </div>;
}
