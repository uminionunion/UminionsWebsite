// Quest 25 (2026-12-12): Million-Pixel#23, moved unchanged out of MainUhubFeatureV001ForMyProfileModal.tsx.
// Loaded only when opened (React.lazy in the hub, Quest 12).
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/useAuth';
import { isNativeApp } from '../../lib/native-app'; // 21.010 (V3.06)
import { refreshInventory, quantityOf, useInventory } from '../../lib/inventory'; // 22.038: the same inventory as Home → My Inventory
import { trackMillionPixel } from '../../lib/site-monitor'; // 22.038: Traffic page 20 (counts only)
import TicketColourChips from '../inventory/TicketColourChips'; // 22.040: tickets shown as colours
import { ticketColoursText } from '../../lib/pixel-ticket-colours';

// README 22.038 (Salem 2026-12-17): clicking a pixel opens a popup that says whether it is EMPTY or TAKEN (and by you), what painting it
// costs (1, 2, 4 … 512 PixelTickets for coats 1 to 10), which layer the new coat would be, the colours already under it, and how many
// tickets the logged-in member has (from their inventory) and will have left. Tickets are one balance, so a 1,000 pack pays for a
// 1-ticket pixel and leaves 999. "Layers": the Live board, or layer 1–10 (every pixel's 1st … 10th coat).
type PixelInfo = { pixel: { x: number; y: number; color: string; change_count: number }; nextCost: number | null; empty: boolean; locked: boolean;
  nextLayer: number | null; maxLayers: number; layers: Array<{ layer: number; color: string; changed_at: string | null }>; mine: boolean };

const MillionPixelView = () => {
  const { user } = useAuth();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pixels, setPixels] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any>(null);
  // 21.010 (V3.06): PixelTickets packs from the WooCommerce store, and whether the board is open to everyone yet.
  const [packs, setPacks] = useState<Array<{ wc_id: number; name: string; price: string | null; pixeltickets: number; permalink: string | null }>>([]);
  const [boardOpen, setBoardOpen] = useState(false);
  const [selectedPixel, setSelectedPixel] = useState<PixelInfo | null>(null);
  const [message, setMessage] = useState('');
  const [painting, setPainting] = useState(false);
  const inventoryState = useInventory(Boolean(user));
  const myTickets = user && inventoryState.status === 'ready' ? quantityOf(inventoryState, 'pixeltickets') : null;
  const [selectedColor, setSelectedColor] = useState('#ff0000');
  const [historyPage, setHistoryPage] = useState<number | null>(null);

  const loadPixels = useCallback(() => {
    fetch(`/api/million-pixel/pixels${historyPage ? `?historyPage=${historyPage}` : ''}`, { credentials: 'include' })
      .then(response => response.ok ? response.json() : { pixels: [] })
      .then(data => setPixels(data.pixels || []))
      .catch(() => setPixels([]));
  }, [historyPage]);

  const loadInventory = () => {
    if (!user) return;
    fetch('/api/million-pixel/inventory', { credentials: 'include' })
      .then(response => response.ok ? response.json() : { inventory: null })
      .then(data => { setInventory(data.inventory); setPacks(Array.isArray(data.packs) ? data.packs : []); setBoardOpen(Boolean(data.open)); })
      .catch(() => setInventory(null));
  };

  useEffect(() => { loadPixels(); }, [loadPixels]);
  useEffect(() => { loadInventory(); if (user) void refreshInventory(); }, [user]);
  useEffect(() => { trackMillionPixel('open board'); }, []);
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 1000, 1000);
    pixels.forEach(pixel => {
      ctx.fillStyle = pixel.color || '#ffffff';
      ctx.fillRect(Number(pixel.x), Number(pixel.y), 1, 1);
    });
  }, [pixels]);

  const handleCanvasClick = async (event: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(999, Math.floor((event.clientX - rect.left) / rect.width * 1000)));
    const y = Math.max(0, Math.min(999, Math.floor((event.clientY - rect.top) / rect.height * 1000)));
    setMessage('');
    trackMillionPixel('pick pixel');
    const response = await fetch(`/api/million-pixel/pixels/${x}/${y}`, { credentials: 'include' }).catch(() => null);
    const data = response?.ok ? await response.json() : null;
    setSelectedPixel(data?.pixel ? data as PixelInfo
      : { pixel: { x, y, color: '#ffffff', change_count: 0 }, nextCost: 1, empty: true, locked: false, nextLayer: 1, maxLayers: 10, layers: [], mine: false });
  };

  const changePixel = async () => {
    if (!user) return alert('Log in to change pixels.');
    if (!selectedPixel || painting) return;
    trackMillionPixel('paint');
    setPainting(true);
    try {
      const { x, y } = selectedPixel.pixel;
      const response = await fetch(`/api/million-pixel/pixels/${x}/${y}/change`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ color: selectedColor }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) { setMessage(body.error || 'Unable to change pixel.'); return; }
      setSelectedPixel(null);
      setMessage(`Painted pixel (${x}, ${y}), layer ${body.layer ?? '?'}: ${body.costUsed} PixelTicket${body.costUsed === 1 ? '' : 's'} used (${ticketColoursText(Number(body.costUsed) || 0)}), ${Number(body.newUserTotalTickets ?? 0).toLocaleString()} left (${ticketColoursText(Number(body.newUserTotalTickets) || 0)}).`);
      loadPixels();
      loadInventory();
      void refreshInventory();
    } finally {
      setPainting(false);
    }
  };

  const info = selectedPixel;
  const cost = info?.nextCost ?? null;
  const tickets = myTickets ?? inventory?.total_pixeltickets ?? null;
  const short = cost !== null && tickets !== null && tickets < cost;
  const closed = Boolean(user) && !boardOpen;

  return <div className="h-full overflow-y-auto rounded-md border bg-black p-3 text-white">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-cyan-300">Million-Pixel#23</h3><span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground" data-pixel-tickets>Your PixelTickets: {tickets !== null ? Number(tickets).toLocaleString() : (user ? '...' : 'Log in')}{tickets !== null && <TicketColourChips total={Number(tickets)} size="sm" />}</span></div>
    <div className="mb-3 flex flex-wrap items-center gap-1"><span className="text-xs text-muted-foreground">Layers:</span><Button size="sm" variant={historyPage === null ? 'default' : 'outline'} onClick={() => { trackMillionPixel('live layer'); setHistoryPage(null); }}>Live</Button>{Array.from({ length: 10 }, (_, index) => index + 1).map(page => <Button key={page} size="sm" aria-label={`Layer ${page}`} variant={historyPage === page ? 'default' : 'outline'} onClick={() => { trackMillionPixel(`layer ${page}`); setHistoryPage(page); }}>{page}</Button>)}</div>
    {/* 21.010: buying PixelTickets happens on the website's store (WooCommerce + Stripe). App-store rules: not shown in the apps. */}
    {user && !isNativeApp() && packs.length > 0 && <div className="mb-3 flex flex-wrap items-center gap-1 text-xs"><span className="text-muted-foreground">Buy PixelTickets:</span>{packs.map(pack => pack.permalink && <a key={pack.wc_id} href={pack.permalink} target="_blank" rel="noopener" onClick={() => trackMillionPixel('buy pack')} title={ticketColoursText(pack.pixeltickets)} className="rounded border border-cyan-700 px-2 py-1 text-cyan-300 hover:bg-cyan-950">{pack.pixeltickets} ({ticketColoursText(pack.pixeltickets)}) for ${pack.price}</a>)}</div>}
    {user && !boardOpen && <p className="mb-2 text-xs text-amber-400">The board opens to everyone soon. Your PixelTickets are kept until then.</p>}
    <canvas ref={canvasRef} width={1000} height={1000} onClick={handleCanvasClick} className="mx-auto aspect-square max-h-[58vh] w-full max-w-[620px] cursor-crosshair rounded border bg-white" />
    {message && <p role="status" className="mt-2 text-xs text-cyan-200" data-pixel-message>{message}</p>}
    {info && <div className="mt-3 space-y-2 rounded border p-2 text-sm" data-pixel-popup role="dialog" aria-label={`Pixel ${info.pixel.x}, ${info.pixel.y}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">Pixel ({info.pixel.x}, {info.pixel.y})</span>
        {info.empty ? <span className="rounded bg-green-900 px-2 py-0.5 text-xs text-green-200" data-pixel-state="empty">Empty</span>
          : <span className="flex items-center gap-1 rounded bg-gray-800 px-2 py-0.5 text-xs" data-pixel-state={info.locked ? 'locked' : 'taken'}>
            <span className="inline-block h-3 w-3 rounded-sm border" style={{ background: info.pixel.color }} aria-hidden="true" />
            {info.locked ? 'Full: 10 of 10 coats' : `Taken${info.mine ? ' by you' : ''}: ${info.pixel.change_count} of 10 coats`}</span>}
      </div>
      {info.layers.length > 0 && <div className="flex flex-wrap items-center gap-1 text-xs" data-pixel-layers><span className="text-muted-foreground">Layers under it:</span>
        {info.layers.map(layer => <span key={layer.layer} title={`Layer ${layer.layer}: ${layer.color}`} className="flex items-center gap-0.5 rounded border border-gray-700 px-1">
          {layer.layer}<span className="inline-block h-3 w-3 rounded-sm" style={{ background: layer.color }} aria-hidden="true" /></span>)}</div>}
      {info.locked ? <p className="text-xs text-amber-300">This pixel can't be painted any more. Pick another one.</p>
        : <><p className="text-xs" data-pixel-cost>Painting it costs <b>{cost} PixelTicket{cost === 1 ? '' : 's'}</b> (layer {info.nextLayer} of 10).
          {user && tickets !== null && !short && <> You have {Number(tickets).toLocaleString()}, so {(Number(tickets) - Number(cost)).toLocaleString()} will be left.</>}
          {user && short && <span className="text-amber-300"> You have {Number(tickets).toLocaleString()}, so you need {(Number(cost) - Number(tickets)).toLocaleString()} more{!isNativeApp() && packs.length ? ': buy a pack above' : ''}.</span>}
          {!user && <span className="text-muted-foreground"> Log in to paint it.</span>}</p>
          {/* 22.040: the same cost and what's left, as coloured tickets (1 PixelTicket = 1 Black, piled up to the biggest colours). */}
          {cost !== null && <div className="flex flex-wrap items-center gap-1 text-xs" data-pixel-cost-colours><span className="text-muted-foreground">Cost:</span><TicketColourChips total={Number(cost)} size="sm" /></div>}
          {user && tickets !== null && !short && cost !== null && <div className="flex flex-wrap items-center gap-1 text-xs" data-pixel-left-colours><span className="text-muted-foreground">Left after:</span><TicketColourChips total={Number(tickets) - Number(cost)} size="sm" /></div>}</>}
      {closed && <p className="text-xs text-amber-400">The board isn't open to everyone yet, so painting waits until it opens.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {!info.locked && <><input type="color" aria-label="Pick a colour" value={selectedColor} onChange={event => { setSelectedColor(event.target.value); trackMillionPixel('pick color'); }} />
          <Button size="sm" onClick={() => { if (short) { trackMillionPixel('not enough tickets'); setMessage(`You need ${Number(cost) - Number(tickets)} more PixelTickets for this pixel.`); return; } void changePixel(); }}
            disabled={!user || painting || closed} data-pixel-paint>{painting ? 'Painting…' : `Paint for ${cost} PixelTicket${cost === 1 ? '' : 's'}`}</Button></>}
        <Button size="sm" variant="outline" onClick={() => { trackMillionPixel('cancel'); setSelectedPixel(null); }}>Cancel</Button>
      </div>
    </div>}
  </div>;
};

export default MillionPixelView;
