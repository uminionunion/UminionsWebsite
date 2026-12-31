// README-UnionWaterfall11.md (V5.01.01, Salem): TheWaterfallButton's own logo: "a U combined with a Cash Dollar Sign (so we are creating a new logo.
// a combination of a U with a Cash Dollar Sign in that there is a Cash Dollar Sign inside the U). and its colored in a gradient pink".
// One drawing used everywhere (phones' bottom bar, desktop button 20 (v5.01.02; was 24), the window's title). The background stays the button's own; only the
// U$ is pink. Each copy gets its own gradient id, so two logos on one page never share (and lose) a gradient.
import React, { useId } from 'react';

export default function UDollarLogo({ size = 24, className = '', title = 'TheWaterfallButton' }: { size?: number; className?: string; title?: string }) {
  const raw = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const id = `uhub-udollar-${raw}`;
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} role="img" aria-label={title} data-udollar-logo>
      <defs>
        <linearGradient id={id} x1="0" y1="64" x2="64" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#831843" />
          <stop offset="0.28" stopColor="#db2777" />
          <stop offset="0.52" stopColor="#f9a8d4" />
          <stop offset="0.62" stopColor="#fce7f3" />
          <stop offset="0.8" stopColor="#ec4899" />
          <stop offset="1" stopColor="#9d174d" />
        </linearGradient>
      </defs>
      {/* the U */}
      <path d="M10 6 V36 A22 22 0 0 0 54 36 V6" fill="none" stroke={`url(#${id})`} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      {/* the $ inside the U */}
      <path d="M32 11 V51" fill="none" stroke={`url(#${id})`} strokeWidth="4.5" strokeLinecap="round" />
      <path d="M41 21.5 C39 17.5 35.5 16.5 32 16.5 C26.5 16.5 23 19.5 23 23.5 C23 28 27.5 29.5 32 31 C36.5 32.5 41 34 41 38.5 C41 42.5 37.5 45.5 32 45.5 C28 45.5 24.5 44 22.5 40.5"
        fill="none" stroke={`url(#${id})`} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
