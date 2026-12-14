// UmiMatch#22 Make Art Together (13.043, Salem; README section 17). Two matches draw on the same page for 10 minutes, once per match.
// Draw with a finger, a pen or the mouse (pointer events). Each finished line is sent to the server (games/<id>/move with a
// `stroke`), which checks it (uhub-api/server/umimatch-rules.ts artStroke) and sends just that line to the other person live
// (Socket.IO event umimatchArt). The page is 1000 x 700 points on every screen, so both people see the same drawing.
// When the time is up the page stays to look at, and either person can save it as a picture.
import React, { useEffect, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '../../components/ui/button';

export const ART_WIDTH = 1000;
export const ART_HEIGHT = 700;
const COLORS = ['#ffffff', '#000000', '#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#8b5a2b'];
const COLOR_NAMES = ['White', 'Black', 'Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Pink', 'Brown'];
const WIDTHS: [number, string][] = [[3, 'Thin'], [8, 'Medium'], [18, 'Thick']];
const MAX_POINTS = 300;
const PAPER = '#fdfbf3';

export interface ArtStroke { by: number; c: string; w: number; p: [number, number][] }

function drawStroke(ctx: CanvasRenderingContext2D, stroke: Pick<ArtStroke, 'c' | 'w' | 'p'>) {
  if (!stroke.p.length) return;
  ctx.strokeStyle = stroke.c;
  ctx.fillStyle = stroke.c;
  ctx.lineWidth = stroke.w;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (stroke.p.length === 1) {
    ctx.beginPath();
    ctx.arc(stroke.p[0][0], stroke.p[0][1], stroke.w / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.moveTo(stroke.p[0][0], stroke.p[0][1]);
  for (const [x, y] of stroke.p.slice(1)) ctx.lineTo(x, y);
  ctx.stroke();
}

/** Keeps a long line under the server's limit by dropping points evenly (the first and last always stay). */
const thin = (points: [number, number][]) => {
  if (points.length <= MAX_POINTS) return points;
  const step = (points.length - 1) / (MAX_POINTS - 1);
  return Array.from({ length: MAX_POINTS }, (_, i) => points[Math.round(i * step)]);
};

const useSecondsLeft = (endsAt: string) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  return Math.max(0, Math.ceil((Date.parse(endsAt) - now) / 1000));
};

export const ArtBoard = ({ strokes, endsAt, them, onStroke }: {
  strokes: ArtStroke[]; endsAt: string; them: string; onStroke: (stroke: Omit<ArtStroke, 'by'>) => Promise<boolean>;
}) => {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [color, setColor] = useState('#3b82f6');
  const [width, setWidth] = useState(8);
  const [pending, setPending] = useState<Omit<ArtStroke, 'by'>[]>([]);
  const drawing = useRef<{ id: number; points: [number, number][] } | null>(null);
  const secondsLeft = useSecondsLeft(endsAt);
  const over = secondsLeft <= 0;

  // Redraw the whole page whenever lines arrive (ours after the server took them, theirs live).
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, ART_WIDTH, ART_HEIGHT);
    for (const s of strokes) drawStroke(ctx, s);
    for (const s of pending) drawStroke(ctx, s);
    if (drawing.current) drawStroke(ctx, { c: color, w: width, p: drawing.current.points }); // a line still being drawn stays
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [strokes, pending]);

  const at = (event: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = Math.round(((event.clientX - box.left) / box.width) * ART_WIDTH);
    const y = Math.round(((event.clientY - box.top) / box.height) * ART_HEIGHT);
    return [Math.min(ART_WIDTH, Math.max(0, x)), Math.min(ART_HEIGHT, Math.max(0, y))];
  };
  const down = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (over || (event.pointerType === 'mouse' && event.button !== 0)) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drawing.current = { id: event.pointerId, points: [at(event)] };
    const ctx = canvas.current?.getContext('2d');
    if (ctx) drawStroke(ctx, { c: color, w: width, p: drawing.current.points });
  };
  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const line = drawing.current;
    if (!line || line.id !== event.pointerId) return;
    const next = at(event);
    const last = line.points[line.points.length - 1];
    if (Math.hypot(next[0] - last[0], next[1] - last[1]) < 3) return;
    line.points.push(next);
    const ctx = canvas.current?.getContext('2d');
    if (ctx) drawStroke(ctx, { c: color, w: width, p: [last, next] });
  };
  const up = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const line = drawing.current;
    if (!line || line.id !== event.pointerId) return;
    drawing.current = null;
    const stroke = { c: color, w: width, p: thin(line.points) };
    setPending(list => [...list, stroke]);
    void onStroke(stroke).finally(() => setPending(list => list.filter(s => s !== stroke)));
  };
  const save = () => {
    const link = document.createElement('a');
    link.href = canvas.current?.toDataURL('image/png') || '';
    link.download = `umimatch-art-with-${them}.png`.replace(/[^\w.-]+/g, '-');
    link.click();
  };
  const mm = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;

  return <div className="space-y-2">
    <p className="text-center text-sm font-bold" role="status">{over ? `Time's up! This is what you and ${them} made.` : `Make Art Together with ${them} · ${mm} left`}</p>
    <canvas ref={canvas} width={ART_WIDTH} height={ART_HEIGHT} aria-label={`Drawing page shared with ${them}`}
      className={`block w-full touch-none rounded border border-gray-700 ${over ? '' : 'cursor-crosshair'}`} style={{ aspectRatio: `${ART_WIDTH} / ${ART_HEIGHT}` }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
    {!over && <div className="flex flex-wrap items-center justify-center gap-1">
      {COLORS.map((c, i) => <button key={c} type="button" aria-label={COLOR_NAMES[i]} aria-pressed={color === c} title={COLOR_NAMES[i]} onClick={() => setColor(c)}
        className={`h-7 w-7 rounded-full border-2 p-0 ${color === c ? 'border-white ring-2 ring-purple-500' : 'border-gray-600'}`} style={{ background: c }} />)}
      <span className="mx-1 h-6 w-px bg-gray-700" />
      {WIDTHS.map(([w, name]) => <button key={w} type="button" aria-label={`${name} brush`} aria-pressed={width === w} title={`${name} brush`} onClick={() => setWidth(w)}
        className={`flex h-8 w-8 items-center justify-center rounded border p-0 ${width === w ? 'border-purple-500 bg-gray-800' : 'border-gray-700 bg-transparent'}`}>
        <span className="block rounded-full bg-white" style={{ width: Math.max(4, w), height: Math.max(4, w) }} /></button>)}
    </div>}
    <div className="flex justify-center"><Button type="button" size="sm" variant="outline" onClick={save}><Download className="mr-1 h-4 w-4" />Save as a picture</Button></div>
  </div>;
};
