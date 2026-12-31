// README-UnionWaterfall11.md (V5.01.01, Salem): each signed-in member's own traffic for TheWaterfallButton: how many people looked at their tile
// (shown only once it is over 10), how many opened it (from 1), and how many jobs they shared, each as its own line graph by day.
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { call } from './waterfall-api';
import { uhubPortalRoot } from '../../lib/uhub-portal';

type Point = { day: string; views: number; clicks: number; contributions: number };
type Traffic = { days: number; series: Point[]; views: number | null; clicks: number | null; viewsHiddenUntil: number; contributions: number; hasTile: boolean };

function LineGraph({ title, points, colour, hidden }: { title: string; points: number[]; colour: string; hidden?: string }) {
  const width = 300;
  const height = 70;
  const max = Math.max(1, ...points);
  const step = points.length > 1 ? width / (points.length - 1) : width;
  const line = points.map((v, i) => `${(i * step).toFixed(1)},${(height - (v / max) * (height - 6) - 3).toFixed(1)}`).join(' ');
  return (
    <figure className="rounded border border-gray-800 bg-black/60 p-2" data-waterfall-graph={title}>
      <figcaption className="mb-1 flex justify-between text-xs text-gray-300"><span>{title}</span><span>{hidden || `${points.reduce((a, b) => a + b, 0)} in ${points.length} days`}</span></figcaption>
      {hidden ? <p className="py-4 text-center text-xs text-gray-500">{hidden}</p> : (
        <svg viewBox={`0 0 ${width} ${height}`} className="h-16 w-full" role="img" aria-label={`${title} by day`}>
          <line x1="0" y1={height - 3} x2={width} y2={height - 3} stroke="#374151" strokeWidth="1" />
          <polyline points={line} fill="none" stroke={colour} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
      )}
    </figure>
  );
}

export default function WaterfallTraffic({ onClose }: { onClose: () => void }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<Traffic | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { call<Traffic>(`/api/waterfall/traffic?days=${days}`).then(setData).catch(problem => setError((problem as Error).message)); }, [days]);
  return createPortal(
    <div className="fixed inset-0 z-[2147483646] flex items-center justify-center bg-black/75 p-3" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Your UnionWaterfall#11 traffic" className="w-full max-w-md rounded-lg border border-pink-400/40 bg-[#0b0b0f] p-3 text-white" onClick={e => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="font-bold">Your traffic</h3>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-7 w-7 items-center justify-center rounded-full bg-black ring-1 ring-white/20"><X className="h-4 w-4" /></button>
        </div>
        <div className="mb-2 flex gap-1">{[7, 30, 90].map(d => <button key={d} type="button" onClick={() => setDays(d)} className={`rounded px-2 py-0.5 text-xs ${d === days ? 'bg-pink-500 text-black' : 'border border-gray-700'}`}>{d} days</button>)}</div>
        {error && <p className="text-sm text-red-300">{error}</p>}
        {data && <div className="space-y-2">
          {!data.hasTile && <p className="text-xs text-amber-300">Fill out your tile (right panel, at the bottom) so businesses can find you.</p>}
          <p className="text-sm">People who looked at your tile: <b>{data.views ?? `fewer than ${data.viewsHiddenUntil}`}</b> · Opened it: <b>{data.clicks ?? 0}</b> · Jobs you shared: <b>{data.contributions}</b></p>
          <LineGraph title="Views" points={data.series.map(p => p.views)} colour="#f472b6" hidden={data.views === null ? `Shows once more than ${data.viewsHiddenUntil - 1} people have looked` : undefined} />
          <LineGraph title="Opened (clicks)" points={data.series.map(p => p.clicks)} colour="#38bdf8" hidden={data.clicks === null ? 'Shows from the first open' : undefined} />
          <LineGraph title="Contributions (jobs you shared)" points={data.series.map(p => p.contributions)} colour="#facc15" />
        </div>}
      </div>
    </div>, uhubPortalRoot());
}
