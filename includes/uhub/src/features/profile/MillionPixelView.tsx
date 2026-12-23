// Quest 25 (2026-12-12): Million-Pixel#23, moved unchanged out of MainUhubFeatureV001ForMyProfileModal.tsx.
// Loaded only when opened (React.lazy in the hub, Quest 12).
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/useAuth';
import { isNativeApp } from '../../lib/native-app'; // 21.010 (V3.06)
import { showUhubToast } from '../../lib/uhub-toast';
import { placeShareLink, shareLink } from '../../lib/product-share'; // 22.050 (Salem, miniSharePatch): Share under layer 10
import { Share2 } from 'lucide-react'; // 22.044 (Salem A): the "you claimed a pixel" toast
import { colourLabel } from '../../lib/colour-names';
import { refreshInventory, quantityOf, useInventory } from '../../lib/inventory'; // 22.038: the same inventory as Home → My Inventory
import { trackMillionPixel } from '../../lib/site-monitor'; // 22.038: Traffic page 20 (counts only)
import TicketColourChips from '../inventory/TicketColourChips'; // 22.040: tickets shown as colours
import { ticketColoursText, TICKET_COLOURS } from '../../lib/pixel-ticket-colours';
import CashStack from './MillionPixelCashStack'; // 22.042: coloured cash stacks for the packs
import PixelColourPicker from './PixelColourPicker'; // 22.042: the nicer colour picker
import { openQuickBuy, ORDER_PLACED_EVENT } from '../../lib/woo-cart'; // 22.043: a cash stack pays in the right-side checkout panel
import { useFeaturesOpen, mayUseGardenBux } from '../../lib/features-open'; // 22.047 (Salem B): Option 2's bee button
import { PRESS_BUTTON_EVENT } from '../custom-buttons/press-button-event'; // 22.047: runs button 14 exactly like the grid's bee

// README 22.038 (Salem 2026-12-17): clicking a pixel opens a popup that says whether it is EMPTY or TAKEN (and by you), what painting it
// costs (1, 2, 4 … 512 PixelTickets for coats 1 to 10), which layer the new coat would be, the colours already under it, and how many
// tickets the logged-in member has (from their inventory) and will have left. Tickets are one balance, so a 1,000 pack pays for a
// 1-ticket pixel and leaves 999. "Layers": the Live board, or layer 1–10 (every pixel's 1st … 10th coat).
type PixelInfo = { pixel: { x: number; y: number; color: string; change_count: number }; nextCost: number | null; empty: boolean; locked: boolean;
  nextLayer: number | null; maxLayers: number; layers: Array<{ layer: number; color: string; changed_at: string | null }>; mine: boolean };

/** 22.047 (Salem B): "Option 2: Get FREE PixelTickets … by Sharing in TheGardenBux Here: [bee] something Green for the Earth …" */
const GardenBuxOption = () => {
  const { user } = useAuth();
  const open = useFeaturesOpen();
  const beeOn = mayUseGardenBux(user?.id, open);
  const pressBee = () => {
    if (!user) { showUhubToast('Please log in to share in TheGardenBux and earn free PixelTickets.'); return; }
    if (!beeOn) { showUhubToast('TheGardenBux is not open yet. Please check back soon.'); return; }
    trackMillionPixel('gardenbux option');
    window.dispatchEvent(new CustomEvent(PRESS_BUTTON_EVENT, { detail: { page: 1, number: 14 } }));
  };
  return (
    <div className="mt-4" data-pixel-option-2>
      {/* 22.055 (Salem): "Lets remove bold of Sharing in TheGardenBux here: and after the button, instead of a new line, have the words continue
          unbolded after the button". Only the heading part is bold; the bee sits in the line and the sentence flows on after it.
          ~~<p font-semibold>Option 2 … by "Sharing in TheGardenBux Here: [bee]</p><p>something Green … get."</p>~~ (stray quotes dropped). */}
      <p className="text-xs leading-relaxed text-gray-200" data-pixel-option-2-text>
        <b className="font-semibold text-white" data-pixel-option-2-heading>Option 2: Get FREE PixelTickets to paint the MillionPixelBoard;</b>{' '}
        by Sharing in TheGardenBux Here:{' '}
        {/* The real bright green TheGardenBux bee (same green as button 14), sized to sit in the text line. While TheGardenBux is closed to this
            visitor it keeps its colours and pressing it says so. */}
        <button type="button" onClick={pressBee} title={user ? (beeOn ? 'Open TheGardenBux' : 'TheGardenBux opens soon') : 'Please log in to use TheGardenBux'} aria-label="Open TheGardenBux"
          className="uhub-gardenbux-button mx-0.5 inline-flex h-6 w-9 items-center justify-center rounded-md border align-middle text-white shadow"
          style={{ backgroundColor: '#15803d' }} data-pixel-gardenbux-bee data-bee-open={beeOn ? 'yes' : 'no'}>
          <span aria-hidden className="text-sm leading-none">🐝</span>
        </button>{' '}
        something Green for the Earth, (Like if you post pics/vids of you gardening or cleaning up trash-outside (anything that&rsquo;d make the lorax) proud.
        You get free PixelTickets for every +10 upvotes you get.
      </p>
    </div>
  );
};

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
  // 22.042 (Salem): "the ability to also choose which pixel you want by typing in the coordinates you want and seeing if that pixel is available"
  const [findX, setFindX] = useState('');
  const [findY, setFindY] = useState('');
  const [findNote, setFindNote] = useState('');

  const loadPixels = useCallback(() => {
    fetch(`/api/million-pixel/pixels${historyPage ? `?historyPage=${historyPage}` : ''}`, { credentials: 'include' })
      .then(response => response.ok ? response.json() : { pixels: [] })
      .then(data => setPixels(data.pixels || []))
      .catch(() => setPixels([]));
  }, [historyPage]);

  // 22.047 (Salem): PixelTickets can be paid for with unionDollars (a seller's approved sales, 1 unionDollar = $1) instead of a card.
  // ~~const [payWith, setPayWith] = useState<'card' | 'uniondollars'>('card');~~ (22.049, Salem: no switch; clicking a pack asks, see below)
  const [unionDollars, setUnionDollars] = useState(0);
  const loadUnionDollars = useCallback(() => {
    if (!user) { setUnionDollars(0); return; }
    fetch('/api/uniondollars', { credentials: 'include', cache: 'no-store' }).then(r => r.ok ? r.json() : { available: 0 }).then(d => setUnionDollars(Number(d.available) || 0)).catch(() => setUnionDollars(0));
  }, [user]);
  useEffect(() => { loadUnionDollars(); }, [loadUnionDollars]);
  const buyWithUnionDollars = async (pack: { wc_id: number; price: string | null; pixeltickets: number }, label: string) => {
    const cents = Math.round(Number(pack.price) * 100);
    // ~~if (!window.confirm(`Pay … in unionDollars for ${label}?`)) return;~~ (22.049: the question is asked once, when the pack is clicked)
    void label;
    try {
      const response = await fetch('/api/uniondollars/pixeltickets', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wc_id: pack.wc_id, request_key: (typeof crypto !== 'undefined' && 'randomUUID' in crypto) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}` }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error || 'It could not be bought just now.');
      setMessage(`${pack.pixeltickets.toLocaleString()} PixelTicket${pack.pixeltickets === 1 ? '' : 's'} added, paid with $${(cents / 100).toFixed(2)} unionDollars.`);
      setUnionDollars(Number(body.union_dollars?.available) || 0);
      void refreshInventory(); loadInventory();
    } catch (error) { setMessage((error as Error).message); }
  };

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
  // 22.043: after an order is placed in the checkout panel, the tickets arrive once WooCommerce confirms the payment (a few seconds
  // to a minute), so look again a few times instead of asking the member to reopen the board.
  useEffect(() => {
    if (!user) return;
    const timers: number[] = [];
    const onPlaced = () => {
      for (const wait of [4_000, 15_000, 45_000]) timers.push(window.setTimeout(() => { loadInventory(); void refreshInventory(); }, wait));
    };
    window.addEventListener(ORDER_PLACED_EVENT, onPlaced);
    return () => { window.removeEventListener(ORDER_PLACED_EVENT, onPlaced); timers.forEach(id => window.clearTimeout(id)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);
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

  /** Opens the pixel's popup (from a click on the board or the coordinates box). */
  const openPixel = async (x: number, y: number) => {
    setMessage('');
    const response = await fetch(`/api/million-pixel/pixels/${x}/${y}`, { credentials: 'include' }).catch(() => null);
    const data = response?.ok ? await response.json() : null;
    const found: PixelInfo = data?.pixel ? data as PixelInfo
      : { pixel: { x, y, color: '#ffffff', change_count: 0 }, nextCost: 1, empty: true, locked: false, nextLayer: 1, maxLayers: 10, layers: [], mine: false };
    setSelectedPixel(found);
    setFindX(String(x)); setFindY(String(y));
    return found;
  };

  const handleCanvasClick = async (event: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(999, Math.floor((event.clientX - rect.left) / rect.width * 1000)));
    const y = Math.max(0, Math.min(999, Math.floor((event.clientY - rect.top) / rect.height * 1000)));
    trackMillionPixel('pick pixel');
    setFindNote('');
    await openPixel(x, y);
  };

  /** 22.042: the coordinates box. Whole numbers 0–999 only; says at once whether the pixel is free, taken or full. */
  const findPixel = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const x = Number(findX.trim());
    const y = Number(findY.trim());
    if (!findX.trim() || !findY.trim() || !Number.isInteger(x) || !Number.isInteger(y) || x < 0 || x > 999 || y < 0 || y > 999) {
      setFindNote('Type two whole numbers from 0 to 999 (x across, y down).');
      return;
    }
    trackMillionPixel('find pixel');
    const found = await openPixel(x, y);
    setFindNote(found.locked ? `Pixel (${x}, ${y}) is full (10 of 10 coats). Try another one.`
      : found.empty ? `Pixel (${x}, ${y}) is available: nobody has painted it yet.`
      : `Pixel (${x}, ${y}) is taken${found.mine ? ' by you' : ''} (${found.pixel.change_count} of 10 coats), but you can paint over it.`);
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
      // 22.044 (Salem A): a black toast congratulating the member: which pixel, which layer and the colour they painted it.
      const painted = /^#[0-9a-fA-F]{6}$/.test(String(body.color || '')) ? String(body.color) : selectedColor;
      showUhubToast(`You claimed pixel (${x}, ${y}) on layer ${body.layer ?? '?'} and coloured it ${colourLabel(painted)}.`,
        { tone: 'black', swatch: painted, title: 'Congratulations!', ms: 6000 });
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
  const showPacks = Boolean(user) && !isNativeApp() && packs.length > 0; // 21.010: buying happens on the website's store; never in the apps
  const layerButton = (page: number | null) => {
    const active = historyPage === page;
    return <Button key={page ?? 'live'} size="sm" aria-label={page === null ? 'Live board' : `Layer ${page}`} aria-pressed={active} variant={active ? 'default' : 'outline'}
      className={`h-8 w-full min-w-[3.25rem] justify-center px-2 ${page === null ? 'font-semibold' : 'tabular-nums'}`}
      onClick={() => { trackMillionPixel(page === null ? 'live layer' : `layer ${page}`); setHistoryPage(page); }}>{page === null ? 'Live' : page}</Button>;
  };

  // README 22.042 (Salem 2026-12-18, from the marked-up picture): layers as a COLUMN to the LEFT of the board, the pixel box to the RIGHT
  // (with a coordinates box and a nicer colour picker), and the PixelTickets packs as coloured cash stacks BELOW the board (the blue
  // "Buy PixelTickets" text links are gone). On a narrow screen the right box wraps under the board.
  return <div className="h-full overflow-y-auto rounded-md border bg-black p-3 text-white" data-million-pixel-layout="layers-left board popup-right packs-below">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-cyan-300">Million-Pixel#23</h3><span className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground" data-pixel-tickets>Your PixelTickets: {tickets !== null ? Number(tickets).toLocaleString() : (user ? '...' : 'Log in')}{tickets !== null && <TicketColourChips total={Number(tickets)} size="sm" />}</span></div>
    {user && !boardOpen && <p className="mb-2 text-xs text-amber-400">The board opens to everyone soon. Your PixelTickets are kept until then.</p>}
    <div className="flex flex-wrap items-start gap-3">
      <div className="flex min-w-0 flex-1 items-start gap-2" style={{ flexBasis: '22rem' }}>
        {/* Pink in Salem's picture: Live + layers 1–10, one under another, left of the board. */}
        <nav className="flex shrink-0 flex-col gap-1" aria-label="Layers" data-pixel-layer-column>
          <span className="text-center text-[11px] uppercase tracking-wide text-muted-foreground">Layer</span>
          {layerButton(null)}
          {Array.from({ length: 10 }, (_, index) => layerButton(index + 1))}
          {/* 22.050 (Salem, miniSharePatch): a Share button right under the layer "10" button; the link opens Million-Pixel#23. */}
          <Button type="button" size="sm" variant="outline" aria-label="Share Million-Pixel" title="Share a link that opens Million-Pixel"
            className="mt-1 h-8 w-full min-w-[3.25rem] justify-center px-0" data-pixel-share
            onClick={() => { void shareLink(placeShareLink('millionpixel'), 'Million-Pixel#23').then(result => {
              if (result === 'copied') showUhubToast('Link copied. Anyone who opens it lands on Million-Pixel.', { tone: 'black' });
              else if (result === 'failed') showUhubToast('The link could not be shared just now.', { tone: 'orange' });
            }); }}>
            {/* 22.055: ~~icon + "Share"~~ was wider than the layer column and spilled past the left edge (Salem's photo); the icon alone fits,
                like the other emoji-only Share buttons. */}
            <Share2 className="h-4 w-4" />
          </Button>
        </nav>
        <div className="min-w-0 flex-1">
          <div className="relative mx-auto aspect-square w-full max-w-[620px]" data-pixel-board>
            <canvas ref={canvasRef} width={1000} height={1000} onClick={handleCanvasClick} className="block h-full w-full cursor-crosshair rounded border bg-white" style={{ imageRendering: 'pixelated' }} aria-label="Million-Pixel board" />
            {info && <span aria-hidden className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-fuchsia-500 shadow-[0_0_0_2px_#ffffff]"
              style={{ left: `${(info.pixel.x + 0.5) / 10}%`, top: `${(info.pixel.y + 0.5) / 10}%` }} data-pixel-marker />}
          </div>
          {message && <p role="status" className="mt-2 text-xs text-cyan-200" data-pixel-message>{message}</p>}
          {/* Blue in Salem's picture, replaced: each pack is a stack of cash in its ticket colour, below the board. */}
          {showPacks && <div className="mt-3" data-pixel-packs>
            {/* ~~Buy PixelTickets (opens the store):~~ (22.043: pays right here, in the checkout panel) */}
            {/* ~~Buy PixelTickets (pay right here):~~ (22.047, Salem B: "Option 1: Get PixelTickets to paint the MillionPixelBoard:") */}
            <p className="mb-1 text-xs font-semibold text-white" data-pixel-option-1>Option 1: Get PixelTickets to paint the MillionPixelBoard:</p>
            {/* ~~"Pay with: Card / unionDollars" switch (data-pixel-pay-with)~~ (22.049, Salem: "When they click em; they get asked if they wanna use
                unionDollars (if they have enough in their inventory to even be asked. If they dont have enough for that pixelTicket; it defaults to
                checkout of sidebar)". unionDollars are for PixelTickets only for now; README 23.6 says how to connect them to anything else later.) */}
            {unionDollars > 0 && <p className="mb-2 text-center text-[11px] text-muted-foreground" data-pixel-uniondollars-note>
              You have ${(unionDollars / 100).toFixed(2)} unionDollars. Pick a pack they cover and you'll be asked whether to use them.
            </p>}
            <div className="flex flex-wrap justify-center gap-2">
              {packs.map(pack => {
                // ~~if (!pack.permalink) return null;~~ (22.043: the panel needs only the WooCommerce product number)
                if (!Number.isInteger(pack.wc_id) || pack.wc_id <= 0) return null;
                const colour = TICKET_COLOURS.find(c => c.value <= pack.pixeltickets) || TICKET_COLOURS[TICKET_COLOURS.length - 1];
                const label = `${pack.pixeltickets.toLocaleString()} PixelTicket${pack.pixeltickets === 1 ? '' : 's'} (${ticketColoursText(pack.pixeltickets)}) for $${pack.price}`;
                // 22.043: ~~<a href={pack.permalink} target="_blank" …>~~ opened a new tab; now this exact pack goes alone into the WooCommerce
                // cart and the right-side checkout panel opens at the pay step. Tickets still arrive only after the payment is confirmed.
                return <button key={pack.wc_id} type="button" title={label} aria-label={`Buy ${label}`}
                  onClick={() => {
                    trackMillionPixel('buy pack');
                    // ~~if (payWith === 'uniondollars') { void buyWithUnionDollars(pack, label); return; }~~ (22.049: asked on the click instead)
                    const cents = Math.round(Number(pack.price) * 100);
                    const enough = Boolean(user) && cents > 0 && unionDollars >= cents;
                    if (enough && window.confirm(`Use $${(cents / 100).toFixed(2)} of your unionDollars for ${label}?\nYou have $${(unionDollars / 100).toFixed(2)} unionDollars.\n\nOK = pay with unionDollars\nCancel = pay by card instead`)) {
                      void buyWithUnionDollars(pack, label);
                      return;
                    }
                    openQuickBuy({ wcId: pack.wc_id, name: label, quantity: 1, permalink: pack.permalink }); // not enough unionDollars, or they said no
                  }}
                  className="flex w-[4.75rem] flex-col items-center rounded-lg border border-gray-700 bg-transparent px-1 py-1 text-center text-white hover:border-cyan-400 hover:bg-gray-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300"
                  data-pixel-pack={colour.key} data-pixel-pack-wc={pack.wc_id} data-pixel-pack-ask-uniondollars={unionDollars > 0 && unionDollars >= Math.round(Number(pack.price) * 100) ? 'yes' : undefined}>
                  <CashStack colour={colour} />
                  <span className="text-[11px] font-semibold leading-tight">{colour.name}</span>
                  <span className="text-[11px] leading-tight text-muted-foreground tabular-nums">{pack.pixeltickets.toLocaleString()} · ${pack.price}</span>
                </button>;
              })}
            </div>
          </div>}
          {/* 22.047 (Salem B): a second way to get tickets, as its own category under Option 1, same heading look. The bee is the real bright green
              TheGardenBux button (button 14, page 1): pressing it runs that button through the hub, exactly like the grid. Logged out = the
              log-in message. ~~The paragraph after the button starts on its own line~~ (22.055: one flowing line, heading part bold only). */}
          <GardenBuxOption />
        </div>
      </div>

      {/* Yellow in Salem's picture: the pixel box, now right of the board. */}
      <aside className="w-full space-y-3 rounded border border-gray-700 p-2 text-sm sm:w-72 sm:shrink-0" aria-label="Pick a pixel" data-pixel-side>
        {/* No <label> here: front-page.php's old `label { opacity: .4; font-size: 24px … }` leaks into the uHub (Quest 89). */}
        <form onSubmit={findPixel} className="space-y-1" data-pixel-find>
          <p className="text-xs font-semibold text-cyan-200">Find a pixel</p>
          <div className="flex items-end gap-1">
            <div className="flex flex-col text-[11px] text-muted-foreground">x (across)
              <input inputMode="numeric" value={findX} onChange={event => setFindX(event.target.value.replace(/[^0-9]/g, '').slice(0, 3))} placeholder="0–999"
                className="w-16 rounded border border-gray-600 bg-gray-900 px-1.5 py-1 text-sm text-white" aria-label="x coordinate" data-pixel-find-x /></div>
            <div className="flex flex-col text-[11px] text-muted-foreground">y (down)
              <input inputMode="numeric" value={findY} onChange={event => setFindY(event.target.value.replace(/[^0-9]/g, '').slice(0, 3))} placeholder="0–999"
                className="w-16 rounded border border-gray-600 bg-gray-900 px-1.5 py-1 text-sm text-white" aria-label="y coordinate" data-pixel-find-y /></div>
            <Button type="submit" size="sm" data-pixel-find-go>Check</Button>
          </div>
          {findNote && <p role="status" className="text-xs text-cyan-100" data-pixel-find-note>{findNote}</p>}
          {!info && !findNote && <p className="text-xs text-muted-foreground">Or tap a spot on the board.</p>}
        </form>

        {info && <div className="space-y-2 border-t border-gray-800 pt-2" data-pixel-popup role="dialog" aria-label={`Pixel ${info.pixel.x}, ${info.pixel.y}`}>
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
              {/* ~~buy a pack above~~ (out of date, 22.042: the packs are below the board now) */}
              {user && short && <span className="text-amber-300"> You have {Number(tickets).toLocaleString()}, so you need {(Number(cost) - Number(tickets)).toLocaleString()} more{showPacks ? ': buy a pack below the board' : ''}.</span>}
              {!user && <span className="text-muted-foreground"> Log in to paint it.</span>}</p>
              {/* 22.040: the same cost and what's left, as coloured tickets (1 PixelTicket = 1 Black, piled up to the biggest colours). */}
              {cost !== null && <div className="flex flex-wrap items-center gap-1 text-xs" data-pixel-cost-colours><span className="text-muted-foreground">Cost:</span><TicketColourChips total={Number(cost)} size="sm" /></div>}
              {user && tickets !== null && !short && cost !== null && <div className="flex flex-wrap items-center gap-1 text-xs" data-pixel-left-colours><span className="text-muted-foreground">Left after:</span><TicketColourChips total={Number(tickets) - Number(cost)} size="sm" /></div>}</>}
          {closed && <p className="text-xs text-amber-400">The board isn't open to everyone yet, so painting waits until it opens.</p>}
          {!info.locked && <PixelColourPicker value={selectedColor} onChange={(colour, how) => { setSelectedColor(colour); trackMillionPixel(how === 'swatch' ? 'pick swatch' : 'pick color'); }} />}
          <div className="flex flex-wrap items-center gap-2">
            {!info.locked && <Button size="sm" onClick={() => { if (short) { trackMillionPixel('not enough tickets'); setMessage(`You need ${Number(cost) - Number(tickets)} more PixelTickets for this pixel.`); return; } void changePixel(); }}
              disabled={!user || painting || closed} data-pixel-paint>{painting ? 'Painting…' : `Paint for ${cost} PixelTicket${cost === 1 ? '' : 's'}`}</Button>}
            <Button size="sm" variant="outline" onClick={() => { trackMillionPixel('cancel'); setSelectedPixel(null); setFindNote(''); }}>Cancel</Button>
          </div>
        </div>}
      </aside>
    </div>
  </div>;
};

export default MillionPixelView;
