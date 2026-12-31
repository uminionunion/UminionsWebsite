// The hub's centre: BroadcastView switches between UnionNews#14 (the front page, with World Feed), UnionRadio#15, Find-a-Pantry#13,
// UmiMatch#22, Million-Pixel#23 and the Beta Button page, from the hub's `broadcastView` (13.041, moved out of
// MainUhubFeatureV001ForMyProfileModal.tsx; README section 4). The big features load only when opened (React.lazy below).
import React, { useEffect, useRef, useState } from 'react';
import BroadcastCarousel from '../profile/BroadcastCarousel';
import WorldFeed from '../profile/WorldFeed';
import { AdminHubButton } from './hub-buttons'; // 13.056: ~~SiteWideMuteButton~~ moved to the avatar corner (RadioUnmuteButton)
import { RadioTakeoverPanel, useTakeoverActive, type RadioTab } from '../unionradio/radio-takeover';
import { AnchorRotator } from './carousels';
import { Button } from '../../components/ui/button';
import { ChevronLeft, ChevronRight, Settings } from 'lucide-react';
// README 13.053: ~~UnionRadioPlayer / UnionRadioPausedNotice (paused)~~ (out of date): UnionRadio#15 is the new UnionRadioView (lazy).
const UnionRadioView = React.lazy(() => import('../unionradio/UnionRadioView'));
export const LazyUnionRadioView = UnionRadioView; // 13.056: the hub shows it for My Broadcasts too
import { WelcomeDescription } from './site-pages';
import { hasNoUmiMatch } from '@/lib/umimatch-access'; // 22.039
import { renderTheMemeBox, unmountTheMemeBox } from '@/TheMemeBoxRenderer';
import { useMobileViewport } from '../../hooks/useMobileViewport';

const loadPantryFeature = () => import('../../../../pantry-finder/src/pages/pantry-feature/the-food-pantry-feature');
const TheFoodPantryFeature = React.lazy(() => loadPantryFeature().then(module => ({ default: module.TheFoodPantryFeature })));
if (typeof window !== 'undefined') {
  const warmPantry = () => { void loadPantryFeature().catch(() => undefined); };
  window.setTimeout(() => ('requestIdleCallback' in window ? (window as any).requestIdleCallback(warmPantry, { timeout: 8000 }) : warmPantry()), 6000);
}
const MapSkeleton = () => <div className="uhub-skeleton h-full min-h-[300px] w-full rounded-md" aria-label="Loading map" role="status" />;
// Final lag batch (2026-12-12): the pantry list is fetched once per visit and shared, the moment Find-a-Pantry opens.
// Out of date: waiting 3 seconds before asking, and fetching the 1.6 MB list again every time the view reopened.
let sharedPantryList: Promise<any[]> | null = null;
const loadPantryList = () => {
  if (!sharedPantryList) {
    sharedPantryList = fetch('/pantry-api/api/pantries')
      .then((response) => response.ok ? response.json() : [])
      .then((items) => Array.isArray(items) ? items.filter((item) => item.deleted === 0) : [])
      .catch(() => { sharedPantryList = null; return []; });
  }
  return sharedPantryList;
};

const PantryFinderBroadcastView = () => {
  const [pantries, setPantries] = useState<any[]>([]);

  useEffect(() => {
    let active = true;
    loadPantryList().then((items) => { if (active) setPantries(items); });
    return () => { active = false; };
  }, []);

  const addPantry = async (pantry: any) => {
    const response = await fetch('/pantry-api/api/pantries', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pantry) });
    if (!response.ok) return null;
    const created = await response.json();
    setPantries((items) => [...items, created]);
    if (sharedPantryList) sharedPantryList = sharedPantryList.then((items) => [...items, created]);
    return created;
  };

  return <div className="uhub-pantry-finder min-h-[920px] h-[calc(70vh+300px)] overflow-hidden border rounded-md bg-gray-950"><React.Suspense fallback={<MapSkeleton />}><TheFoodPantryFeature pantries={pantries} addPantry={addPantry} /></React.Suspense></div>;
};

const BetaButtonView = () => (
  <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 lg:grid-cols-5">
    {Array.from({ length: 25 }, (_, index) => index + 1).map((page) => (
      <a key={page} className="flex min-h-20 items-center justify-center border rounded-md bg-gray-900 text-sm font-semibold text-cyan-300 hover:border-orange-400 hover:text-white" href={`/?betaPage=${page}`}>
        Page{String(page).padStart(3, '0')}
      </a>
    ))}
  </div>
);

// Quest 62 (2026-12-12, README 13.040): UmiMatch#22 moved to ../umimatch/ (UmiMatchView.tsx + Settings + map) and loads only
// when opened. The old ~270-line UmiMatchView that lived here is in git (commit 6353d179, this file).
const UmiMatchView = React.lazy(() => import('../umimatch/UmiMatchView'));
// Quest 25 (2026-12-12): Million-Pixel moved to ./MillionPixelView.tsx and loads only when opened (Quest 12).
const MillionPixelView = React.lazy(() => import('../profile/MillionPixelView'));

// World Feed (everyone can read) + My Posts (only logged-in users can post), shown on the front page of uHub.
export const FrontPageSocial = ({ user, stacked = false, compact = false, draft }: { user: any; stacked?: boolean; compact?: boolean; draft?: { content: string; onChange: (value: string) => void } }) => {
  const [localContent, setLocalContent] = useState('');
  const content = draft?.content ?? localContent;
  const setContent = draft?.onChange ?? setLocalContent;
  const [isPosting, setIsPosting] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const createPost = async () => {
    if (!user || !content.trim()) return;
    setIsPosting(true);
    try {
      const response = await fetch('/api/social-posts', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: content.trim() }),
      });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'Could not create your post.');
      setContent('');
      setRefreshKey(key => key + 1);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Could not create your post.');
    } finally { setIsPosting(false); }
  };
  return (
    <div className={`mt-4 flex shrink-0 flex-col gap-2${compact ? ' uhub-compact-world-feed' : ''}`} data-stacked={stacked}>
      <div className="flex h-72 flex-col"><WorldFeed refreshKey={refreshKey} /></div>
      <div className="flex flex-col gap-1 rounded-lg border p-2">
        <textarea className="w-full resize-none rounded border bg-gray-800 p-2 text-xs text-white placeholder-gray-500" style={{ color: '#ffffff', height: '2.5rem' }} aria-label="My Posts" placeholder={user ? 'Write a post...' : 'Log in to post to the World Feed'} maxLength={1000} value={content} onChange={(event) => setContent(event.target.value)} disabled={!user} />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-gray-400" aria-live="polite">{1000 - content.length}/1000</span>
          <Button size="sm" className="uhub-orange-shine h-7 bg-orange-400 px-3 text-xs hover:bg-orange-500" onClick={createPost} disabled={!user || isPosting || !content.trim()}>{isPosting ? 'Posting...' : 'Create Post'}</Button>
        </div>
      </div>
    </div>
  );
};

const MobileWorldFeed = ({ user, draft, onDraftChange, expanded, onExpandedChange }: {
  user: any;
  draft: string;
  onDraftChange: (value: string) => void;
  expanded: boolean;
  onExpandedChange: (value: boolean) => void;
}) => {
  const feedRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!expanded) return;
    const collapseOutside = (event: Event) => {
      if (event.target instanceof Node && !feedRef.current?.contains(event.target)) onExpandedChange(false);
    };
    document.addEventListener('pointerdown', collapseOutside, true);
    document.addEventListener('focusin', collapseOutside);
    return () => {
      document.removeEventListener('pointerdown', collapseOutside, true);
      document.removeEventListener('focusin', collapseOutside);
    };
  }, [expanded, onExpandedChange]);
  return <div ref={feedRef} className="uhub-mobile-world-feed" data-expanded={expanded} onClickCapture={() => onExpandedChange(true)} onInputCapture={() => onExpandedChange(true)} onFocusCapture={event => {
    if (event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLInputElement || event.target.matches(':focus-visible')) onExpandedChange(true);
  }}>
    <button type="button" className="uhub-mobile-world-feed-title" aria-expanded={expanded} onClick={() => onExpandedChange(true)}>World Feed</button>
    <FrontPageSocial user={user} compact draft={{ content: draft, onChange: onDraftChange }} />
  </div>;
};

export const BroadcastView = ({ 
  broadcast, 
  user, 
  broadcastView, 
  unionNews14Images, 
  setUnionNews14Images,
  onOpenAdminHub,
  onExitUmiMatch,
  onOpenMyBroadcasts,
  onImageZoom,
  broadcastDividerDragging,
  setBroadcastDividerDragging,
  broadcastLeftWidth,
  setBroadcastLeftWidth,
  broadcastRightWidth,
  setBroadcastRightWidth,
  broadcastCarouselImageCount,
  setBroadcastCarouselImageCount,
  isBroadcastLeftCollapsed,
  setIsBroadcastLeftCollapsed,
  isBroadcastCarouselCollapsed,
  setIsBroadcastCarouselCollapsed,
  mobileWorldFeedDraft,
  setMobileWorldFeedDraft,
  bottomNavigation,
  radioTab = 'air',
  onOpenRadio,
}: any) => {
  const isMobile = useMobileViewport();
  // 13.056 (Salem A): while something is live, UnionRadio takes over the UnionNews top (not for members who switched it off,
  // and not for an hour after the top-left Broadcast button).
  const takeover = useTakeoverActive() && !!onOpenRadio;
  const openRadioTab = (tab: RadioTab) => onOpenRadio?.(tab);
  const [mobileWorldFeedExpanded, setMobileWorldFeedExpanded] = useState(false);

  const handleReorderLeft = async (imageId: number) => {
    try {
      const response = await fetch(`/api/broadcasts/union-news-14/images/${imageId}/move-left`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to move image');
      }
      const refreshRes = await fetch('/api/broadcasts/union-news-14/images');
      if (!refreshRes.ok) throw new Error('Failed to refresh carousel images');
      const freshData = await refreshRes.json();
      if (!Array.isArray(freshData)) throw new Error('Invalid carousel image response');
      setUnionNews14Images(freshData);
      console.log('[BROADCAST VIEW] ✅ Image moved left, refreshed carousel');
    } catch (error) {
      console.error('[BROADCAST VIEW] Error moving image left:', error);
      throw error;
    }
  };

  const handleReorderRight = async (imageId: number) => {
    try {
      const response = await fetch(`/api/broadcasts/union-news-14/images/${imageId}/move-right`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to move image');
      }
      const refreshRes = await fetch('/api/broadcasts/union-news-14/images');
      if (!refreshRes.ok) throw new Error('Failed to refresh carousel images');
      const freshData = await refreshRes.json();
      if (!Array.isArray(freshData)) throw new Error('Invalid carousel image response');
      setUnionNews14Images(freshData);
      console.log('[BROADCAST VIEW] ✅ Image moved right, refreshed carousel');
    } catch (error) {
      console.error('[BROADCAST VIEW] Error moving image right:', error);
      throw error;
    }
  };

  const handleCarouselImageZoom = (imageUrl: string, title: string, items: BroadcastItem[], currentIndex: number) => {
    console.log('[BROADCAST VIEW] Carousel image zoom requested:', title, 'Index:', currentIndex);
    if (onImageZoom) {
      onImageZoom(imageUrl, title, items, currentIndex);
    }
  };

  // Calculate how many images carousel can show based on width
  const calculateCarouselImageCount = (rightWidth: number): number => {
    if (rightWidth >= 67) return 9;
    if (rightWidth >= 50) return 8;
    if (rightWidth >= 40) return 6;
    return 0;
  };

  // Handle divider drag
  const handleDividerMouseDown = () => {
    setBroadcastDividerDragging(true);
  };

  useEffect(() => {
  if (!broadcastDividerDragging || isMobile || broadcastView !== 'UnionNews#14') return;

  const handleMove = (clientX: number) => {
    const container = document.querySelector('[data-broadcast-container]');
    if (!container) return;

    const rect = container.getBoundingClientRect();
    const newLeftPercent = ((clientX - rect.left) / rect.width) * 100;

    // Constrain between 20% and 70%
    if (newLeftPercent >= 20 && newLeftPercent <= 70) {
      const newLeft = newLeftPercent;
      const newRight = 100 - newLeftPercent;

      setBroadcastLeftWidth(newLeft);
      setBroadcastRightWidth(newRight);

      // Update carousel image count
      const newImageCount = calculateCarouselImageCount(newRight);
      setBroadcastCarouselImageCount(newImageCount);

      // Check if carousel should collapse
      if (newImageCount === 0) {
        setIsBroadcastCarouselCollapsed(true);
      } else {
        setIsBroadcastCarouselCollapsed(false);
      }

      // Check if left should collapse (when right is too wide for meme box)
      if (newLeft <= 25) {
        setIsBroadcastLeftCollapsed(true);
      } else {
        setIsBroadcastLeftCollapsed(false);
      }
    }
  };

  const handleMouseMove = (e: MouseEvent) => {
    handleMove(e.clientX);
  };

  const handleTouchMove = (e: TouchEvent) => {
    if (e.touches.length > 0) {
      e.preventDefault();
      handleMove(e.touches[0].clientX);
    }
  };

  const handleEnd = () => {
    setBroadcastDividerDragging(false);
  };

  document.addEventListener('mousemove', handleMouseMove);
  document.addEventListener('mouseup', handleEnd);
  document.addEventListener('touchmove', handleTouchMove, { passive: false });
  document.addEventListener('touchend', handleEnd);

  return () => {
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('mouseup', handleEnd);
    document.removeEventListener('touchmove', handleTouchMove);
    document.removeEventListener('touchend', handleEnd);
  };
}, [broadcastDividerDragging, isMobile, broadcastView]);

  const resetToDefaultPosition = () => {
    setBroadcastLeftWidth(33);
    setBroadcastRightWidth(67);
    setBroadcastCarouselImageCount(9);
  };

  const resetToPosition002 = () => {
    setBroadcastLeftWidth(65);
    setBroadcastRightWidth(35);
    setBroadcastCarouselImageCount(6);
    setIsBroadcastLeftCollapsed(false);
    setIsBroadcastCarouselCollapsed(false);
  };

  if (broadcastView === 'UnionRadio#15') return <React.Suspense fallback={<div className="uhub-skeleton h-full min-h-[50vh] w-full rounded-md" role="status" aria-label="Loading UnionRadio" />}><UnionRadioView initialTab={radioTab} onOpenMyBroadcasts={onOpenMyBroadcasts} /></React.Suspense>;
  if (broadcastView === 'Find-a-Pantry#13') return <PantryFinderBroadcastView />;
  if (broadcastView === 'Beta-Button-10,011') return <BetaButtonView />;
  if (broadcastView === 'UmiMatch#22' && hasNoUmiMatch(user)) return null; // 22.039 (Salem): never for uA (user id 10)
  if (broadcastView === 'UmiMatch#22') return <React.Suspense fallback={<div className="uhub-skeleton h-full min-h-[50vh] w-full rounded-md" role="status" aria-label="Loading UmiMatch" />}><UmiMatchView onExit={onExitUmiMatch} /></React.Suspense>;
  if (broadcastView === 'Million-Pixel#23') return <React.Suspense fallback={<div className="uhub-skeleton h-full min-h-[300px] w-full rounded-md" role="status" aria-label="Loading Million-Pixel" />}><MillionPixelView /></React.Suspense>;

  if (broadcastView !== 'UnionNews#14') {
    // For non-UnionNews#14 broadcasts, use original layout
    return (
      <div className="flex flex-col gap-4 h-full">
        <div className="flex gap-6 flex-1">
          <div className="w-1/3">
            <h4 className="font-semibold whitespace-pre-line text-center">{broadcast.subtitle}</h4>
            <div className="aspect-square bg-muted rounded-md my-2 bg-cover bg-center" style={{ backgroundImage: `url(${broadcast.logo})` }}></div>
            <div className="flex justify-between items-center">
              <Button variant="ghost" size="icon" className="uhub-broadcast-footer-arrow" style={{ backgroundColor: 'transparent', color: '#ffffff', border: '0', boxShadow: 'none' }} aria-hidden="true" tabIndex={-1}><ChevronLeft className="h-4 w-4" /></Button>
              <span className="text-xs text-muted-foreground">by {broadcast.creator}</span>
              <Button variant="ghost" size="icon" className="uhub-broadcast-footer-arrow" style={{ backgroundColor: 'transparent', color: '#ffffff', border: '0', boxShadow: 'none' }} aria-hidden="true" tabIndex={-1}><ChevronRight className="h-4 w-4" /></Button>
            </div>
          </div>
          <div className="w-2/3 flex flex-col">
            <div className="flex items-center gap-2 mb-2">
              <WelcomeDescription fallback={broadcast.description} className="text-sm text-muted-foreground flex-grow text-center" />
            </div>
            <div className="flex items-center gap-2 mb-4">
              <a href={broadcast.website} target="_blank" rel="noopener noreferrer" className="text-orange-400 hover:underline text-sm">Learn how to code (in less than 5min) for Free- over at our GitHub here:</a>
            </div>
            <div className="flex-1 overflow-hidden">
              <div className="flex h-full min-w-0 gap-2">
                <div className="flex h-48 w-1/3 min-w-0 items-center justify-center overflow-hidden rounded-md bg-transparent p-2">
                  <AnchorRotator />
                </div>
                <div className="w-2/3 min-w-0">
                  <BroadcastCarousel
                    items={broadcast.extraImages || []}
                    visibleItemCount={Math.min(broadcastCarouselImageCount, 6)}
                    isAdmin={user?.is_high_high_high_admin === 1}
                    onImageZoom={handleCarouselImageZoom}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // UnionNews#14 layout with mobile-responsive stacking
if (isMobile) {
  // MOBILE LAYOUT: Vertical stack with proper scrolling
  return (
    <div className="uhub-mobile-broadcast flex flex-col w-full">
            {/* TOP: Broadcast Carousel */}
      {!isBroadcastCarouselCollapsed && (
        <div className="flex-shrink-0 flex flex-col w-[100%] mx-auto py-4">
          <div className="flex items-center gap-2 mb-2">
            {user?.is_high_high_high_admin === 1 && (
              <AdminHubButton className="text-xs h-8" onClick={onOpenAdminHub} />
                          )}
                        </div>

                        {/* CAROUSEL CONTENT - NO overflow-hidden */}
          <div className="flex-shrink-0">
            <div className="uhub-mobile-feed-carousel-row" data-feed-expanded={mobileWorldFeedExpanded}>
              <MobileWorldFeed user={user} draft={mobileWorldFeedDraft} onDraftChange={setMobileWorldFeedDraft} expanded={mobileWorldFeedExpanded} onExpandedChange={setMobileWorldFeedExpanded} />
              {takeover ? <div className="uhub-mobile-broadcast-carousel"><RadioTakeoverPanel onOpenRadio={openRadioTab} /></div> :
              <div className="uhub-mobile-broadcast-carousel">
                <div
  className="flex w-full overflow-hidden"
  style={{
    position: "relative",
    display: "flex",
    flexDirection: "row",
    flexWrap: "nowrap",
    justifyContent: "center",
    alignItems: "center",
  }}
>
  <BroadcastCarousel 
    items={broadcastView === 'UnionNews#14' ? unionNews14Images : (broadcast.extraImages || [])}
    visibleItemCount={broadcastView === 'UnionNews#14' ? 2 : Math.min(broadcastCarouselImageCount, 6)}
    maxPages={broadcastView === 'UnionNews#14' ? 183 : undefined}
    backgroundClassName={broadcastView === 'UnionNews#14' ? 'bg-black' : undefined}
    isAdmin={broadcastView === 'UnionNews#14' && user?.is_high_high_high_admin === 1}
    onReorderLeft={broadcastView === 'UnionNews#14' ? handleReorderLeft : undefined}
    onReorderRight={broadcastView === 'UnionNews#14' ? handleReorderRight : undefined}
    onImageZoom={handleCarouselImageZoom}
    videoTakeover /* 13.059 (Salem B.2.1): phones: a Go-Live! / unionTV#15 video plays here while it airs */
  />
</div>
              </div>}
            </div>
          </div>
        </div>
      )}

      {isBroadcastCarouselCollapsed && (
        <button
          onClick={() => {
            setIsBroadcastCarouselCollapsed(false);
            setBroadcastCarouselImageCount(9);
          }}
          className="flex items-center gap-1 bg-green-700 hover:bg-green-800 text-white text-xs px-2 py-1 rounded transition m-4"
        >
          <span>📸 Carousel</span>
        </button>
      )}


      {/* MIDDLE: Memebox */}
      {!isBroadcastLeftCollapsed && (
        <div className="uhub-mobile-memes flex-shrink-0 flex flex-col w-full py-4">
          <h4 className="font-semibold whitespace-pre-line text-sm">{broadcast.subtitle}</h4>
          <div
            id="TheReactMemeImplementationConnection001"
            data-meme-box-layout={broadcastCarouselImageCount}
            className="bg-muted rounded-md my-2"
            style={{ minHeight: '280px' }}
          />
          {/* Restore this mobile attribution/navigation strip when alternate MemeBox-area content is available.
          <div className="flex justify-between items-center">
            <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 p-1 text-white bg-transparent hover:bg-gray-700 hover:text-white" style={{ backgroundColor: 'transparent', color: '#ffffff' }} aria-hidden="true" tabIndex={-1}><ChevronLeft className="h-4 w-4" /></Button>
            <span className="text-xs text-muted-foreground">by {broadcast.creator}</span>
            <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 p-1 text-white bg-transparent hover:bg-gray-700 hover:text-white" style={{ backgroundColor: 'transparent', color: '#ffffff' }} aria-hidden="true" tabIndex={-1}><ChevronRight className="h-4 w-4" /></Button>
          </div>
          */}
        </div>
      )}
      {bottomNavigation}

      {isBroadcastLeftCollapsed && (
        <button
          onClick={() => {
            setIsBroadcastLeftCollapsed(false);
            setTimeout(() => {
              unmountTheMemeBox();
              setTimeout(() => {
                renderTheMemeBox(broadcast); // 13.042: was broadcasts['UnionNews#14'] (undefined here, so re-opening broke the MemeBox); this layout is only UnionNews#14
              }, 100);
            }, 50);
          }}
          className="flex items-center gap-1 bg-green-700 hover:bg-green-800 text-white text-xs px-2 py-1 rounded transition m-4"
          title="Restore content"
        >
          🎁 Content
        </button>
      )}

    </div>
  );
}





  // DESKTOP LAYOUT: Horizontal split with draggable divider (UNCHANGED)
  return (
    <div className="flex flex-col gap-4 h-full">
      <div className="flex gap-2 flex-1" data-broadcast-container>
        {/* LEFT HALF - Meme Box Area */}
        {!isBroadcastLeftCollapsed && (
          <>
            <div style={{ width: `${broadcastLeftWidth}%` }} className="flex flex-col overflow-hidden">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-8 w-8 shrink-0"
                  title="Upload meme"
                  onClick={(event) => { event.stopPropagation(); document.dispatchEvent(new Event('uhub-memebox-upload')); }}
                >
                  <img src="/EmojisForUminionWebsite/GreenEmoji010UploadIcon.webp" width="24" alt="" className="exclude-zoom" />
                </Button>
                <h4 className="font-semibold whitespace-pre-line text-center text-sm flex-1">{broadcast.subtitle}</h4>
              </div>
              <div
                id="TheReactMemeImplementationConnection001"
                data-meme-box-layout={broadcastCarouselImageCount}
                className="flex-1 bg-muted rounded-md my-2 overflow-hidden"
                style={{ minHeight: '200px' }}
              />
              <div className="flex justify-between items-center">
                <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 p-1 text-white bg-transparent hover:bg-gray-700 hover:text-white" style={{ backgroundColor: 'transparent', color: '#ffffff' }} aria-hidden="true" tabIndex={-1}><ChevronLeft className="h-4 w-4" /></Button>
                <span className="text-xs text-muted-foreground">by {broadcast.creator}</span>
                <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 p-1 text-white bg-transparent hover:bg-gray-700 hover:text-white" style={{ backgroundColor: 'transparent', color: '#ffffff' }} aria-hidden="true" tabIndex={-1}><ChevronRight className="h-4 w-4" /></Button>
              </div>
            </div>

            {/* DRAGGABLE DIVIDER - WITH MOBILE TOUCH SUPPORT */}
            <div
              className="w-1 bg-gray-500 hover:bg-orange-400 cursor-col-resize transition-colors active:bg-orange-400"
              onMouseDown={handleDividerMouseDown}
              onTouchStart={handleDividerMouseDown}
            />
          </>
        )}

        {/* RIGHT HALF - Carousel Area */}
        {!isBroadcastCarouselCollapsed && (
          <div style={{ width: `${broadcastRightWidth}%` }} className="flex flex-col overflow-y-auto overflow-x-hidden">
            {takeover ? <RadioTakeoverPanel onOpenRadio={openRadioTab} /> : <>
            <div className="flex items-center gap-2 mb-2">
              {/* 13.056 (Salem A): ~~<SiteWideMuteButton small />~~ (out of date): the unmute moved to the avatar corner. */}
                        <WelcomeDescription fallback={broadcast.description} className="text-xs text-muted-foreground flex-grow text-center" />
            </div>
            <div className="flex items-center gap-2 mb-2">
              <a href={broadcast.website} target="_blank" rel="noopener noreferrer" className="text-orange-400 hover:underline text-xs">Learn how to code (in less than 5min) for Free- over at our GitHub here:</a>
                            </div>

                            {/* CAROUSEL - Shows limited images based on width */}
            <div className="shrink-0 overflow-hidden">
              <div className="flex h-full min-w-0 gap-2">
                <div className="flex h-48 w-1/3 min-w-0 items-center justify-center overflow-hidden rounded-md bg-transparent p-2">
                  <AnchorRotator />
                </div>
                <div className="w-2/3 min-w-0">
                  <BroadcastCarousel
                    items={unionNews14Images}
                    visibleItemCount={2}
                    maxPages={183}
                    backgroundClassName="bg-black"
                    isAdmin={user?.is_high_high_high_admin === 1}
                    onReorderLeft={handleReorderLeft}
                    onReorderRight={handleReorderRight}
                    onImageZoom={handleCarouselImageZoom}
                  />
                </div>
              </div>
            </div>
            </>}
            <FrontPageSocial user={user} />
          </div>
        )}
        
        {/* DIVIDER - ONLY RENDER IF CAROUSEL NOT COLLAPSED AND LEFT NOT COLLAPSED */}
        {!isBroadcastCarouselCollapsed && !isBroadcastLeftCollapsed && (
          <div
            className="w-1 bg-gray-500 hover:bg-orange-400 cursor-col-resize transition-colors active:bg-orange-400"
            onMouseDown={handleDividerMouseDown}
            onTouchStart={handleDividerMouseDown}
          />
        )}
      </div>

      {/* COLLAPSED BANNERS - Below main content */}
      <div className="flex gap-2">
        {isBroadcastCarouselCollapsed && (
          <button
            onClick={() => resetToDefaultPosition()}
            className="flex items-center gap-1 bg-green-700 hover:bg-green-800 text-white text-xs px-2 py-1 rounded transition"
          >
            <span>📸 Carousel</span>
          </button>
        )}
        {isBroadcastLeftCollapsed && (
          <button
            onClick={() => {
              resetToPosition002();
              // Force memebox re-render
              setTimeout(() => {
                unmountTheMemeBox();
                setTimeout(() => {
                  renderTheMemeBox(broadcast); // 13.042: was broadcasts['UnionNews#14'] (undefined here, so re-opening broke the MemeBox); this layout is only UnionNews#14
                }, 100);
              }, 50);
            }}
            className="flex items-center gap-1 bg-green-700 hover:bg-green-800 text-white text-xs px-2 py-1 rounded transition"
            title="Restore content"
          >
            🎁 Content
          </button>
        )}
      </div>
    </div>
  );
};
