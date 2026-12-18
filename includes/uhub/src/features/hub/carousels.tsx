// The picture carousels on the hub page (13.041, moved out of MainUhubFeatureV001ForMyProfileModal.tsx; README section 4):
//   RotatingUnionEventCard  top-left (slot 'left-top')          HeaderProductCarousel  bottom-left (slot 'left')
//   FooterPosterCarousel    UnionSAM#20 on the right ('right')   CoverImageRotator      the cover ('cover')
//   AnchorRotator           the anchor next to the welcome ('center')   BottomPromoCarousel  the bottom banner ('bottom')
// Admins edit them in the Admin Hub (AdminHub.tsx). UnionNews#14 is a separate carousel (BroadcastCarousel.tsx).
// 13.041 lag work for crowds: each list is asked for ONCE per page view and shared by every carousel that shows it (it used to
// be asked by each carousel on its own), the server keeps the lists in memory and browsers may reuse them for 60 s
// (uhub-api/server/broadcasts.ts); after an admin saves, the 'uhub-managed-carousel-updated' event fetches fresh lists.
// The pictures are the small WebP copies, which browsers keep for a year, so a repeat visit downloads no carousel picture.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QueuedImage from '../../components/QueuedImage';
import { Button } from '../../components/ui/button';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { IMAGE_LOAD_PRIORITY } from '../../lib/image-load-queue';
import { checkoutNow, isCartPriceLabel } from '../../lib/internal-cart'; // 22.044: ~~addToMainCart~~ checkoutNow (Salem E)
import { parseCaptionStyle, type CaptionStyle, type ManagedCarouselItem, type ManagedCarouselSlot } from '../profile/admin-hub-shared';
import { pictureAsset } from '../../lib/picture-assets';
import { useAuth } from '../../hooks/useAuth';
import { hasNoUmiMatch, UMIMATCH_BUTTON } from '../../lib/umimatch-access'; // 22.039
import { useQueuedImageSlot } from '../../lib/carousel-rotation-queue';
import { union24thWords, useSiteSettings } from '../../lib/site-settings';

export const captionStyleToCss = (style: CaptionStyle): React.CSSProperties => ({
  color: style.color || undefined,
  fontWeight: style.bold ? 700 : undefined,
  fontStyle: style.italic ? 'italic' : undefined,
  fontSize: style.size ? ('' + style.size + 'px') : undefined,
});

// 13.056 (Salem JJ): "Next Union Event" entries always show the NEXT 24th (from 12:01 am on the 25th, next month's), with the
// words and background picture user id 1 sets in the Admin Hub → Site settings → Monthly24thBackground. They used to keep the
// date init-data.cjs wrote once (October 24, 2026), so the card was frozen. ~~fixed date in the saved title~~ (out of date)
const UNION_EVENT_TITLE = /^next union event/i;
export const RotatingUnionEventCard = () => {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const { items: savedItems } = useManagedCarouselItems('left-top');
  const settings = useSiteSettings();
  const items = useMemo(() => savedItems.map(item => (UNION_EVENT_TITLE.test(item.title || '')
    ? { ...item, title: union24thWords(settings.monthly24thWords), image_url: settings.monthly24thBackground || item.image_url }
    : item)), [savedItems, settings.monthly24thWords, settings.monthly24thBackground]);
  const imageVisible = useQueuedImageSlot({ carouselId: 'left-top', urls: items.map(item => item.image_url), index, setIndex, paused });
  useEffect(() => setIndex(0), [items]);
  const activeItem = items[index] || items[0];
  if (!activeItem) return <div className="uhub-event-rotator" />;
  return <div className="uhub-event-rotator" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onClick={() => activeItem.website && window.open(activeItem.website, '_blank')}>
    <button type="button" className="uhub-event-arrow left" aria-label="Previous picture" onClick={(event) => { event.stopPropagation(); setIndex(value => (value - 1 + items.length) % items.length); }}>‹</button>
    {imageVisible && <QueuedImage
      key={activeItem.image_url}
      src={pictureAsset(activeItem.image_url)} data-original={activeItem.image_url}
      alt={activeItem.title || 'uHome-Hub upper carousel image'}
      queuePriority={IMAGE_LOAD_PRIORITY.carousel}
    />}
    <p>{activeItem.title || activeItem.description}{activeItem.price ? ` · ${activeItem.price}` : ''}</p>
    <button type="button" className="uhub-event-arrow right" aria-label="Next picture" onClick={(event) => { event.stopPropagation(); setIndex(value => (value + 1) % items.length); }}>›</button>
  </div>;
};

// 13.041: one shared copy of each carousel list per page view. Every carousel showing the same list uses it, and opening or
// closing the hub doesn't ask again. The old per-carousel version (each one fetched on its own) is in git (commit e7e7415b,
// MainUhubFeatureV001ForMyProfileModal.tsx, `useManagedCarouselItems`).
type CarouselEntry = { items: ManagedCarouselItem[]; loading: Promise<void> | null; listeners: Set<() => void> };
const carouselLists = new Map<ManagedCarouselSlot, CarouselEntry>();
const carouselEntry = (slot: ManagedCarouselSlot) => {
  let entry = carouselLists.get(slot);
  if (!entry) { entry = { items: [], loading: null, listeners: new Set() }; carouselLists.set(slot, entry); }
  return entry;
};
function loadCarouselList(slot: ManagedCarouselSlot, fresh = false) {
  const entry = carouselEntry(slot);
  if (entry.loading && !fresh) return entry.loading;
  // fresh: right after an admin saved, skip the browser's 60-second copy.
  entry.loading = fetch(`/api/carousels/${slot}/items`, { credentials: 'include', cache: fresh ? 'reload' : 'default' })
    .then(async response => {
      if (!response.ok) throw new Error(`Unable to load carousel (${response.status}).`);
      const data: { items?: ManagedCarouselItem[] } = await response.json();
      if (!Array.isArray(data.items)) throw new Error('The carousel response was invalid.');
      entry.items = data.items;
      entry.listeners.forEach(listener => listener());
    })
    .catch(error => { entry.loading = null; console.error('[CAROUSELS] Unable to load displayed entries:', error); });
  return entry.loading;
}
if (typeof window !== 'undefined') {
  window.addEventListener('uhub-managed-carousel-updated', event => {
    const slot = (event as CustomEvent<{ slot: ManagedCarouselSlot }>).detail?.slot;
    if (slot && carouselLists.has(slot)) void loadCarouselList(slot, true);
  });
}

export const useManagedCarouselItems = (slot: ManagedCarouselSlot) => {
  const [allItems, setItems] = useState<ManagedCarouselItem[]>(() => carouselEntry(slot).items);
  // 22.039 (Salem): "The banner for unimatch doesnt show up" for uA (user id 10): banners that open button 3 (UmiMatch) are left out.
  const noUmiMatch = hasNoUmiMatch(useAuth().user);
  const items = useMemo(() => (noUmiMatch ? allItems.filter(item => Number(item.button_number) !== UMIMATCH_BUTTON) : allItems), [allItems, noUmiMatch]);
  useEffect(() => {
    const entry = carouselEntry(slot);
    const update = () => setItems(entry.items);
    entry.listeners.add(update);
    if (entry.items.length) update();
    void loadCarouselList(slot);
    return () => { entry.listeners.delete(update); };
  }, [slot]);
  const refresh = useCallback(() => loadCarouselList(slot, true), [slot]);
  return { items, refresh };
};

const ManagedProductCarousel = ({ slot }: { slot: ManagedCarouselSlot }) => {
  const { items } = useManagedCarouselItems(slot);
  const { user } = useAuth();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const imageVisible = useQueuedImageSlot({ carouselId: `product-${slot}`, urls: items.map(item => item.image_url), index, setIndex, paused });
  useEffect(() => setIndex(0), [items]);
  const item = items[index] || items[0];
  if (!item) return <div className="uhub-header-product-carousel" />;
  const forSale = Boolean(item.id) && isCartPriceLabel(item.price);
  const buyNow = () => { if (item.id) void checkoutNow({ carousel_item_id: item.id }, Boolean(user)); };
  return <div className="uhub-header-product-carousel" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
    <button type="button" className="uhub-mini-carousel-arrow left" onClick={() => setIndex(value => (value - 1 + items.length) % items.length)}>‹</button>
    {imageVisible && <QueuedImage
      key={item.image_url}
      src={pictureAsset(item.image_url)} data-original={item.image_url}
      alt={item.title || 'Carousel image'}
      queuePriority={IMAGE_LOAD_PRIORITY.carousel}
    />}
    <div className="uhub-header-product-overlay">
      {/* 22.044 (Salem E): an item that is for sale (its button shows a price) is paid in the right-side checkout panel: its title and its
          price both put it in the cart and open the panel. ~~title = link to its website in a new tab~~ (out of date for items for sale).
          Items that are only a link (no price) still open their website. */}
      {item.title && (forSale
        ? <button type="button" className="uhub-carousel-title-buy" title={user ? 'Checkout' : 'Log in to check out'} onClick={buyNow} data-carousel-checkout-title>{item.title}</button>
        : item.website
          ? <a href={item.website} target="_blank" rel="noopener noreferrer" title="Open website">{item.title}</a>
          : <span>{item.title}</span>)}
      {item.description && <small>{item.description}</small>}
      <div className="flex gap-1">
        {item.price && <button
          type="button"
          title={forSale ? (user ? 'Checkout' : 'Log in to check out') : 'Open website'}
          onClick={() => {
            // ~~if (item.id && isCartPriceLabel(item.price)) addToMainCart({ carousel_item_id: item.id }, Boolean(user));~~ (22.044: + opens the panel)
            if (forSale) buyNow();
            else if (item.website) window.open(item.website, '_blank', 'noopener,noreferrer');
          }}
          data-carousel-checkout={forSale ? '' : undefined}
        >{item.price}</button>}
      </div>
    </div>
    <button type="button" className="uhub-mini-carousel-arrow right" onClick={() => setIndex(value => (value + 1) % items.length)}>›</button>
  </div>;
};

export const HeaderProductCarousel = () => <ManagedProductCarousel slot="left" />;
export const FooterPosterCarousel = () => <ManagedProductCarousel slot="right" />;

export const defaultCoverImageUrl = '/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg';

// Saved images feed one cover placeholder; the shared queue replaces its image.
// 13.056 (Salem F): `frozen` = Advertise-upTop is off: the cover stays on its first (default / your own) picture, no rotation.
export const CoverImageRotator = ({ userCoverUrl, opacity, fallbackToDefault = false, onButtonClick, appendedItems, frozen = false }: { userCoverUrl: string | null; opacity: number; fallbackToDefault?: boolean; onButtonClick: (number: number) => void; appendedItems?: ManagedCarouselItem[]; frozen?: boolean }) => {
  return <ManagedCoverImageSlot userCoverUrl={userCoverUrl} opacity={opacity} fallbackToDefault={fallbackToDefault} onButtonClick={onButtonClick} appendedItems={frozen ? undefined : appendedItems} frozen={frozen} />;
};

// On mobile the hidden bottom banner's images are appended, so the cover plays top entries then bottom entries in order.
const ManagedCoverImageSlot = ({ userCoverUrl, opacity, fallbackToDefault, onButtonClick, appendedItems, frozen }: { userCoverUrl: string | null; opacity: number; fallbackToDefault: boolean; onButtonClick: (number: number) => void; appendedItems?: ManagedCarouselItem[]; frozen: boolean }) => {
  const { items: savedItems } = useManagedCarouselItems('cover');
  const items = useMemo(() => (frozen ? savedItems.slice(0, 1) : savedItems), [savedItems, frozen]);
  const slides = useMemo<ManagedCarouselItem[]>(() => {
    const saved = items.filter(item => item.image_url).map(item => item.image_url.split('?')[0] === defaultCoverImageUrl.split('?')[0] && userCoverUrl
      ? { ...item, image_url: userCoverUrl } : item);
    const top = saved.length || !fallbackToDefault ? saved : [{ image_url: userCoverUrl || defaultCoverImageUrl }];
    return appendedItems ? [...top, ...appendedItems.filter(item => item.image_url)] : top;
  }, [items, fallbackToDefault, userCoverUrl, appendedItems]);
  const urls = useMemo(() => slides.map(item => item.image_url), [slides]);
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [urls]);
  const imageVisible = useQueuedImageSlot({ carouselId: 'cover', urls, index, setIndex, firstNextIndex: 1, sequential: Boolean(appendedItems) });
  const slide = slides[index];
  if (!imageVisible || !slide) return null;
  const buttonNumber = slide.button_number;
  const image = <QueuedImage
    key={slide.image_url}
    src={pictureAsset(slide.image_url)}
    data-original={slide.image_url}
    alt="uHub cover"
    className={`absolute inset-0 h-full w-full ${userCoverUrl && slide.image_url === userCoverUrl ? 'object-contain' : 'object-cover'}`}
    style={{ opacity }}
    queuePriority={IMAGE_LOAD_PRIORITY.critical}
    retainInCache
  />;
  if (buttonNumber) return <button type="button" className="uhub-banner-action absolute inset-0 h-full w-full" aria-label={`Open button ${buttonNumber}`} onClick={() => onButtonClick(buttonNumber)}>{image}</button>;
  // 13.058 (Salem E): a phone banner user id 1 gave a link (https only, checked by the server) opens it in a new tab.
  if (slide.website && /^https:\/\//i.test(slide.website)) return <a href={slide.website} target="_blank" rel="noopener noreferrer" className="uhub-banner-action absolute inset-0 h-full w-full" aria-label="Open the banner's link">{image}</a>;
  return image;
};

// The anchor placeholder starts with the default image and is replaced by the shared queue.
export const AnchorRotator = () => {
  const { items } = useManagedCarouselItems('center');
  const slides = useMemo(() => items.filter(item => item.image_url), [items]);
  const [index, setIndex] = useState(0);
  useEffect(() => setIndex(0), [slides]);
  const imageVisible = useQueuedImageSlot({ carouselId: 'center', urls: slides.map(slide => slide.image_url), index, setIndex });
  const slide = slides[index] || slides[0];
  if (!slide) return <div className="relative h-full w-full" />;
  return <div className="relative h-full w-full">
    {imageVisible && <QueuedImage key={slide.image_url} src={pictureAsset(slide.image_url)} data-original={slide.image_url} alt={slide.title || 'Uminion anchor artwork'} className="h-full w-full object-contain" queuePriority={IMAGE_LOAD_PRIORITY.critical} retainInCache />}
    {slide.title ? <p className="absolute inset-x-0 bottom-0 bg-black/60 px-1 py-0.5 text-center text-xs text-white">{slide.title}</p> : null}
  </div>;
};

// Bottom promo carousel (final lag batch, 2026-12-12): its own small component so a switch every 5 seconds redraws
// only this banner instead of the whole hub. Same look and behavior as before (hover pauses, arrows pause 60 s).
export const BottomPromoCarousel = React.memo(({ items: bottomPromoItems, isOpen, onButtonRef }: { items: ManagedCarouselItem[]; isOpen: boolean; onButtonRef: React.MutableRefObject<(number: number) => void> }) => {
  const [isPromoHovered, setIsPromoHovered] = useState(false);
  const [isPromoAutoplayPaused, setIsPromoAutoplayPaused] = useState(false);
  const [promoIndex, setPromoIndex] = useState(0);
  useEffect(() => setPromoIndex(0), [bottomPromoItems]);
  const promoCount = bottomPromoItems.length;
  const activeBottomPromo = bottomPromoItems[promoIndex];
  const activeBottomPromoStyle = captionStyleToCss(parseCaptionStyle(activeBottomPromo?.description));
  const promoPauseTimeoutRef = useRef<ReturnType<typeof window.setTimeout> | null>(null);
  // Retired 10/16/26: the 7000ms promo interval; the bottom promo rotates with the carousel hook.
  const promoImageVisible = useQueuedImageSlot({
    carouselId: 'bottom-promo',
    urls: bottomPromoItems.map(item => item.image_url || ''),
    index: promoIndex,
    setIndex: setPromoIndex,
    paused: !isOpen || isPromoHovered || isPromoAutoplayPaused,
  });

  useEffect(() => () => {
    if (promoPauseTimeoutRef.current !== null) {
      window.clearTimeout(promoPauseTimeoutRef.current);
    }
  }, []);

  const navigatePromo = (direction: 'left' | 'right') => {
    if (!promoCount) return;
    setPromoIndex(index => (index + (direction === 'right' ? 1 : -1) + promoCount) % promoCount);
    setIsPromoAutoplayPaused(true);
    if (promoPauseTimeoutRef.current !== null) {
      window.clearTimeout(promoPauseTimeoutRef.current);
    }
    promoPauseTimeoutRef.current = window.setTimeout(() => {
      promoPauseTimeoutRef.current = null;
      setIsPromoAutoplayPaused(false);
    }, 60_000);
  };

  return (
            <div
      id="MainUhubFeatureV001ForMyProfileSettingsBottomCenterSection"
      className="relative w-[60%] p-1 md:p-2 flex items-center justify-center overflow-hidden"
      onMouseEnter={() => setIsPromoHovered(true)}
      onMouseLeave={() => setIsPromoHovered(false)}
    >
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Previous promotion"
        className="absolute left-[11px] z-10 h-7 w-7 border-gray-700 bg-black text-white hover:bg-gray-700 hover:text-white"
        onClick={() => navigatePromo('left')}
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>
      {activeBottomPromo ? (
        <div className="flex h-[100px] w-full items-center justify-center gap-2 px-9">
          {promoImageVisible && activeBottomPromo.image_url && (activeBottomPromo.button_number
            ? <button type="button" className={`uhub-banner-action relative h-[100px] ${activeBottomPromo.title ? 'max-w-[50%]' : 'w-full max-w-none'}`} aria-label={`Open button ${activeBottomPromo.button_number}`} onClick={() => { if (activeBottomPromo.button_number != null) onButtonRef.current(activeBottomPromo.button_number); }}><QueuedImage key={activeBottomPromo.image_url} src={pictureAsset(activeBottomPromo.image_url)} data-original={activeBottomPromo.image_url} alt={activeBottomPromo.title || 'Promotion'} className={activeBottomPromo.title ? 'h-[100px] max-w-full rounded object-cover' : 'h-[100px] w-full max-w-none rounded object-cover'} queuePriority={IMAGE_LOAD_PRIORITY.critical} retainInCache /></button>
            : <QueuedImage key={activeBottomPromo.image_url} src={pictureAsset(activeBottomPromo.image_url)} data-original={activeBottomPromo.image_url} alt={activeBottomPromo.title || 'Promotion'} className={activeBottomPromo.title ? 'h-[100px] max-w-[50%] rounded object-cover' : 'h-[100px] w-full max-w-none rounded object-cover'} queuePriority={IMAGE_LOAD_PRIORITY.critical} retainInCache />)}
          {activeBottomPromo.title && (activeBottomPromo.website
            ? <a href={activeBottomPromo.website} target="_blank" rel="noopener noreferrer" className="text-center text-orange-400 hover:underline text-xs md:text-sm" style={activeBottomPromoStyle}>{activeBottomPromo.title}</a>
            : <span className="text-center text-white text-xs md:text-sm" style={activeBottomPromoStyle}>{activeBottomPromo.title}</span>)}
        </div>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label="Next promotion"
        className="absolute right-[11px] z-10 h-7 w-7 border-gray-700 bg-black text-white hover:bg-gray-700 hover:text-white"
        onClick={() => navigatePromo('right')}
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );
});
