// Quest 25 (2026-12-12): Million-Pixel#23, moved unchanged out of MainUhubFeatureV001ForMyProfileModal.tsx.
// Loaded only when opened (React.lazy in the hub, Quest 12).
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/useAuth';

const MillionPixelView = () => {
  const { user } = useAuth();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pixels, setPixels] = useState<any[]>([]);
  const [inventory, setInventory] = useState<any>(null);
  const [selectedPixel, setSelectedPixel] = useState<any>(null);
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
      .then(data => setInventory(data.inventory))
      .catch(() => setInventory(null));
  };

  useEffect(() => { loadPixels(); }, [loadPixels]);
  useEffect(() => { loadInventory(); }, [user]);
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
    const response = await fetch(`/api/million-pixel/pixels/${x}/${y}`, { credentials: 'include' });
    const data = response.ok ? await response.json() : { pixel: { x, y, color: '#ffffff', change_count: 0 }, nextCost: 1 };
    setSelectedPixel(data.pixel);
  };

  const changePixel = async () => {
    if (!user) return alert('Log in to change pixels.');
    if (!selectedPixel) return;
    const response = await fetch(`/api/million-pixel/pixels/${selectedPixel.x}/${selectedPixel.y}/change`, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ color: selectedColor }) });
    if (!response.ok) return alert((await response.json()).error || 'Unable to change pixel.');
    setSelectedPixel(null);
    loadPixels();
    loadInventory();
  };

  return <div className="h-full overflow-y-auto rounded-md border bg-black p-3 text-white">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-cyan-300">Million-Pixel#23</h3><span className="text-xs text-muted-foreground">PixelTickets: {inventory?.total_pixeltickets ?? (user ? '...' : 'Log in')}</span></div>
    <div className="mb-3 flex flex-wrap gap-1"><Button size="sm" variant={historyPage === null ? 'default' : 'outline'} onClick={() => setHistoryPage(null)}>Live</Button>{Array.from({ length: 10 }, (_, index) => index + 1).map(page => <Button key={page} size="sm" variant={historyPage === page ? 'default' : 'outline'} onClick={() => setHistoryPage(page)}>{page}</Button>)}</div>
    <canvas ref={canvasRef} width={1000} height={1000} onClick={handleCanvasClick} className="mx-auto aspect-square max-h-[58vh] w-full max-w-[620px] cursor-crosshair rounded border bg-white" />
    {selectedPixel && <div className="mt-3 flex flex-wrap items-center gap-2 rounded border p-2 text-sm"><span>Pixel ({selectedPixel.x}, {selectedPixel.y}) changed {selectedPixel.change_count || 0}/10 times</span><input type="color" value={selectedColor} onChange={event => setSelectedColor(event.target.value)} /><Button size="sm" onClick={changePixel}>Change Color</Button><Button size="sm" variant="outline" onClick={() => setSelectedPixel(null)}>Cancel</Button></div>}
  </div>;
};

export default MillionPixelView;
