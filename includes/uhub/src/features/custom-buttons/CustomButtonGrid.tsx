// How the 10,000 Customizable-Buttons LOOK, and the scrolling panel that shows one page of 16 at a time (13.041, moved out of
// MainUhubFeatureV001ForMyProfileModal.tsx; README section 3).
//  - CustomButtonGrid: draws one page (icons, colours, titles, which buttons are switched off). Clicks go to `onActivate`,
//    which is the hub's activateCustomButton -> ./custom-button-actions.ts.
//  - useCustomButtonPager + CustomButtonPagesPanel: the scroll box. Quest 46 (2026-12-12): while scrolling, only the 16-button
//    grid redraws (a tiny store, CustomButtonGridHost); the hub learns the page 200 ms after scrolling stops.
import { useSiteSettings } from '../../lib/site-settings';
import React, { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { Mail } from 'lucide-react'; // 13.058 (Salem N): the gear turns into a mail icon while there is unread umiMail
import { useUmiMailUnread } from '../../lib/umimail';
import { hasNoUmiMatch, UMIMATCH_BUTTON } from '@/lib/umimatch-access'; // 22.039
import { useFeaturesOpen, mayUseMillionPixel, mayUseGardenBux, type FeaturesOpen } from '../../lib/features-open'; // 22.042
import { Users, Code, Settings, Heart, TreePalm, Skull, ShipWheel, Ship, Star, BookOpen, KeyRound, Projector, Image as ImageIcon, SkipForward, SkipBack } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { CUSTOM_BUTTON_PAGE_COUNT, customButtonSlots, isNextPageButton, isPreviousPageButton, type CustomButtonSlot } from './custom-button-pages';
import type { FeatureIcons } from './custom-button-actions';
import UDollarLogo from '../waterfall/UDollarLogo'; // README-UnionWaterfall11.md (v5.01.02): TheWaterfallButton's pink U$ on button 20
import { OwnButton, useOwnButtonsFor } from './own-button'; // 22.060: every button through its own file (10,000buttons/)

// ---------- the page store (Quest 46) ----------
type CustomButtonPageStore = { get: () => number; set: (page: number) => void; subscribe: (listener: () => void) => () => void };
function createCustomButtonPageStore(initial: number): CustomButtonPageStore {
  let page = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => page,
    set: (next: number) => { if (next === page) return; page = next; listeners.forEach(listener => listener()); },
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

const CustomButtonGridHost = ({ store, renderRef }: { store: CustomButtonPageStore; renderRef: React.MutableRefObject<(page: number) => React.ReactNode> }) => {
  const page = useSyncExternalStore(store.subscribe, store.get, store.get);
  return <>{renderRef.current(page)}</>;
};

// ---------- the scroll box ----------
export function useCustomButtonPager({ page, setPage, isMobile, mobileSection }: { page: number; setPage: (page: number) => void; isMobile: boolean; mobileSection: string }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollDrivenRef = useRef(false);
  const store = useMemo(() => createCustomButtonPageStore(1), []);
  const commitRef = useRef<number | null>(null);
  const renderRef = useRef<(page: number) => React.ReactNode>(() => null);
  const pageHeight = isMobile ? 320 : 140;

  useEffect(() => { store.set(page); }, [page, store]);
  useEffect(() => () => { if (commitRef.current) window.clearTimeout(commitRef.current); }, []);
  useEffect(() => {
    if (isMobile && scrollDrivenRef.current) {
      scrollDrivenRef.current = false;
      return;
    }
    scrollRef.current?.scrollTo({ top: (page - 1) * pageHeight, behavior: isMobile ? 'auto' : 'smooth' });
  }, [page, pageHeight, isMobile, mobileSection]);

  const onScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const scrollPage = Math.max(1, Math.min(CUSTOM_BUTTON_PAGE_COUNT, Math.round(event.currentTarget.scrollTop / pageHeight) + 1));
    store.set(scrollPage);
    if (commitRef.current) window.clearTimeout(commitRef.current);
    commitRef.current = window.setTimeout(() => {
      commitRef.current = null;
      if (isMobile && scrollPage !== page) scrollDrivenRef.current = true;
      setPage(scrollPage);
    }, 200);
  };
  /**
   * W.011 (Salem, 2027-01-01: "when i click right page to next page for 10,000buttons; it doesnt always change"): the page buttons now start
   * from the page on screen (the store) and always scroll there themselves. Before, they started from the hub's page, which catches up
   * 200 ms after scrolling stops, so a press soon after scrolling asked for the page already shown and nothing moved.
   */
  const goTo = (target: number) => {
    const next = Math.max(1, Math.min(CUSTOM_BUTTON_PAGE_COUNT, Math.round(target)));
    if (commitRef.current) { window.clearTimeout(commitRef.current); commitRef.current = null; }
    store.set(next);
    scrollRef.current?.scrollTo({ top: (next - 1) * pageHeight, behavior: isMobile ? 'auto' : 'smooth' });
    if (isMobile) scrollDrivenRef.current = next !== page;
    setPage(next);
  };
  const step = (delta: number) => goTo(store.get() + delta);
  return { scrollRef, store, renderRef, pageHeight, onScroll, isMobile, goTo, step };
}

// README 13.055 (Salem, question I, a TRIAL): the "book" look. The scrollbar sits in the MIDDLE of the four columns (two
// columns of buttons on each side, like the pages of a book) instead of on the right; it still scrolls all four columns.
// How: the real scroll box hides its own scrollbar, and a thin scroll box in the middle gap shows one; the two follow each other.
// Desktop only (phones scroll with a finger).
// 13.056 (Salem BB): ~~TO GO BACK to the scrollbar on the right: set BOOK_SCROLLBAR to false~~ (out of date): it is the Admin Hub
// → Site settings → ToggleScrollBar switch now (bookScrollbar; on = the middle, off = on the right, the original layout).
// BOOK_SCROLLBAR is only the default until the settings arrive.
export const BOOK_SCROLLBAR = true;

const BookScrollbarPanel = ({ pager }: { pager: ReturnType<typeof useCustomButtonPager> }) => {
  const mirrorRef = useRef<HTMLDivElement>(null);
  const contentHeight = pager.pageHeight * CUSTOM_BUTTON_PAGE_COUNT;
  // Each box copies the other's position only when they differ, so the copy-back stops by itself. (~~A "who is following"
  // flag~~, out of date: it got stuck when a copy did not move the other box, and then the middle scrollbar did nothing.)
  // Page snapping is done here, after scrolling stops (~~the browser's `scroll-snap-type: y mandatory`~~, out of date for the book
  // look: the only snap point is the sticky grid, so the browser kept pulling the box back to page 1 and nothing scrolled).
  const settleRef = useRef<number | null>(null);
  const settleSoon = () => {
    if (settleRef.current) window.clearTimeout(settleRef.current);
    settleRef.current = window.setTimeout(() => {
      settleRef.current = null;
      const main = pager.scrollRef.current;
      if (!main) return;
      const target = Math.round(main.scrollTop / pager.pageHeight) * pager.pageHeight;
      if (Math.abs(main.scrollTop - target) > 1) main.scrollTo({ top: target, behavior: 'smooth' });
    }, 160);
  };
  useEffect(() => () => { if (settleRef.current) window.clearTimeout(settleRef.current); }, []);
  const onMainScroll = (event: React.UIEvent<HTMLDivElement>) => {
    pager.onScroll(event);
    if (mirrorRef.current && Math.abs(mirrorRef.current.scrollTop - event.currentTarget.scrollTop) > 1) mirrorRef.current.scrollTop = event.currentTarget.scrollTop;
    settleSoon();
  };
  const onMirrorScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const main = pager.scrollRef.current;
    if (main && Math.abs(main.scrollTop - event.currentTarget.scrollTop) > 1) main.scrollTop = event.currentTarget.scrollTop;
    settleSoon();
  };
  return <div className="uhub-book-panel relative w-fit" data-book-scrollbar>
    <div
      ref={pager.scrollRef}
      onScroll={onMainScroll}
      className="uhub-hide-scrollbar w-fit overflow-y-auto overflow-x-hidden"
      style={{ maxHeight: `${pager.pageHeight}px`, scrollSnapType: 'none', scrollbarWidth: 'none' }}
      aria-label="Custom button pages"
    >
      <div style={{ height: `${contentHeight}px`, position: 'relative' }}>
        <CustomButtonGridHost store={pager.store} renderRef={pager.renderRef} />
      </div>
    </div>
    <div ref={mirrorRef} onScroll={onMirrorScroll} className="uhub-book-scrollbar" aria-hidden="true" tabIndex={-1}
      style={{ height: `${pager.pageHeight}px`, scrollbarColor: '#6b7280 transparent' }}>
      <div style={{ height: `${contentHeight}px`, width: 1 }} />
    </div>
  </div>;
};

export const CustomButtonPagesPanel = ({ pager }: { pager: ReturnType<typeof useCustomButtonPager> }) => (useSiteSettings().bookScrollbar && !pager.isMobile ? <BookScrollbarPanel pager={pager} /> :
  <div
    ref={pager.scrollRef}
    onScroll={pager.onScroll}
    className="w-fit overflow-y-auto overflow-x-hidden"
    style={{
      maxHeight: `${pager.pageHeight}px`,
      scrollSnapType: pager.isMobile ? 'none' : 'y mandatory',
      scrollbarColor: '#6b7280 transparent',
      scrollbarWidth: 'auto',
    }}
    aria-label="Custom button pages"
  >
    <div style={{ height: `${pager.pageHeight * CUSTOM_BUTTON_PAGE_COUNT}px`, position: 'relative' }}>
      <CustomButtonGridHost store={pager.store} renderRef={pager.renderRef} />
    </div>
  </div>
);

// ---------- one page of 16 buttons ----------
// The About Us (9998) and Terms (9999) button picture.
export const GroupIcon = ({ withChat = false }: { withChat?: boolean }) => (
  <svg viewBox="0 0 32 32" className="h-5 w-6" fill="currentColor" aria-hidden="true">
    {withChat && <path d="M9 1h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-6l-4 3v-3H9a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2z" />}
    <circle cx="16" cy={withChat ? 16 : 10} r="3.6" />
    <circle cx="7" cy={withChat ? 18 : 12} r="3" />
    <circle cx="25" cy={withChat ? 18 : 12} r="3" />
    <path d={withChat ? 'M9.5 30v-6a6.5 6.5 0 0 1 13 0v6z' : 'M9.5 28v-6a6.5 6.5 0 0 1 13 0v6z'} />
    <path d={withChat ? 'M1 30v-4.5a4.5 4.5 0 0 1 7-3.7A8 8 0 0 0 7.500 30z' : 'M1 28v-4.500a4.500 4.500 0 0 1 7-3.700A8 8 0 0 0 7.500 28z'} />
    <path d={withChat ? 'M31 30v-4.500a4.500 4.500 0 0 0-7-3.700A8 8 0 0 1 24.500 30z' : 'M31 28v-4.500a4.500 4.500 0 0 0-7-3.700A8 8 0 0 1 24.500 28z'} />
  </svg>
);

export interface CustomButtonGridProps {
  page: number;
  user: { id: number; is_high_high_high_admin?: number } | null | undefined;
  hasFriendRequests: boolean;
  isButton18Active: boolean;
  areFeatureIconsActive: FeatureIcons;
  areProfileSurfacesOpaque: boolean;
  aboutEnabled: boolean;
  termsEnabled: boolean;
  onTopLeft: (kind: 'friends' | 'settings') => void;
  onActivate: (slot: number | string) => void;
}

const buttonClass = 'flex flex-col items-center justify-center h-8 w-12 gap-0 text-xs text-white bg-transparent border-gray-700 hover:bg-gray-700 hover:text-white';
const plainStyle = { color: '#ffffff', backgroundColor: 'transparent' };

function buttonTitle(page: number, slot: number | string) {
  if (isPreviousPageButton(slot)) return 'Previous button page';
  if (isNextPageButton(slot)) return 'Next button page';
  if (page === 1 && slot === 8) return 'Toggle transparency';
  if (page === 1 && slot === 15) return 'Go-Live! / unionTV#15 (click again to switch)';
  if (page === 2 && slot === 20) return 'TheWaterfallButton: UnionWaterfall#11 job board ($30.22+/hr and/or $62,500+/yr)'; // README-UnionWaterfall11.md (v5.01.02)
  return `Custom ${slot}`;
}

function buttonFace(page: number, slot: number | string, p: CustomButtonGridProps): React.ReactNode {
  const icons = p.areFeatureIconsActive;
  if (slot === 18) return p.isButton18Active ? '𓆗' : '𓆙';
  if (page === 1) {
    switch (slot) {
      // 13.058 (Salem L): red background always; unclicked = black heart outline, clicked = white filled heart (as before).
      case 3: return <Heart fill={icons.heart ? 'currentColor' : 'none'} color={icons.heart ? 'currentColor' : '#000000'} strokeWidth={icons.heart ? 2 : 2.5} />;
      case 4: return icons.palm ? <Skull /> : <TreePalm />;
      case 5: return icons.lion ? '𓃮' : '𓃭';
      case 6: return <ShipWheel />;
      case 7: return icons.steeringWheel ? <Ship /> : <ShipWheel />;
      case 8: return <Star fill={p.areProfileSurfacesOpaque ? 'none' : 'currentColor'} />;
      case 9: return <BookOpen />;
      case 10: return '🐃';
      case 11: return '🦬';
      case 12: return '🦣';
      case 13: return <KeyRound />;
      // ~~case 14: return p.user?.id === 1 ? 🐝 : <Wrench />;~~ (out of date, 22.042: Salem moved the wrench to button 24 so the palm
      // tree and the bee open together.) Button 14 is TheGardenBux's yellow bumblebee for everyone: lit on green once the
      // Million-Pixel switch is on (user id 1 always), greyed out until then.
      case 14: return <span aria-hidden className="text-base leading-none" data-gardenbux-bee>🐝</span>;
      // ~~case 15: return icons.movie ? <ImageIcon /> : <Projector />;~~ (out of date, 13.059: always the white projector on copper)
      case 15: return <Projector color="#ffffff" />;
    }
  }
  // README-UnionWaterfall11.md (v5.01.02, Salem): TheWaterfallButton moved from button 24 to button 20 on page 2, so it never clashes with main.
  if (page === 2 && slot === 20) return <UDollarLogo size={22} title="TheWaterfallButton" />;
  if (isPreviousPageButton(slot)) return <SkipBack />;
  if (isNextPageButton(slot)) return <SkipForward />;
  if (page === 715 && slot === 9998) return <GroupIcon />;
  if (page === 715 && slot === 9999) return <GroupIcon withChat />;
  if (page === 715 && slot === 10000) return '🐾';
  // ~~if (page === 2 && slot === 24) return <Wrench />;~~ (out of date: button 24 was the GitHub wrench, then umiRO for a day;
  // Salem, 2026-12-25: umiRO is not part of the uHub any more, it opens from the front page's "Play umiRO?" button.)
  return slot;
}

function isSwitchedOff(page: number, slot: number | string, p: CustomButtonGridProps, open: FeaturesOpen) {
  const { user } = p;
  return (page === 715 && ((slot === 9998 && !p.aboutEnabled) || (slot === 9999 && !p.termsEnabled)) && user?.is_high_high_high_admin !== 1)
    || (typeof slot === 'number' && slot >= 10001 && slot <= 10012 && !(page === 715 && slot === 10011 && (user?.id === 1 || user?.id === 2)))
    // ~~|| (page === 1 && ((slot === 4 && user?.id !== 1) || slot === 6))~~ (out of date, 22.042: 4 and 14 follow the Million-Pixel switch)
    || (page === 1 && ((slot === 4 && !mayUseMillionPixel(user?.id, open)) || (slot === 14 && !mayUseGardenBux(user?.id, open)) || slot === 6))
    || (page === 1 && slot === UMIMATCH_BUTTON && hasNoUmiMatch(user)); // 22.039 (Salem): no UmiMatch for uA (user id 10)
}

export const CustomButtonGrid = (p: CustomButtonGridProps) => {
  const { page, user, areFeatureIconsActive: icons } = p;
  const unreadMail = useUmiMailUnread(user?.id); // 13.058 (Salem N)
  const open = useFeaturesOpen(); // 22.042: the Million-Pixel switch lights the palm tree (4) and the bee (14) for everyone
  const palmOn = mayUseMillionPixel(user?.id, open);
  const beeOn = mayUseGardenBux(user?.id, open);
  const slots: CustomButtonSlot[] = customButtonSlots(page);
  // 22.060 (Salem): each button is drawn through its own file (10,000buttons/…/ButtonNNNNN.tsx), which gets the drawing below as
  // `defaultButton`. Its folder loads when the page is idle; until then the drawing below shows as it always did.
  const numbers = useMemo(() => [...(page === 1 ? [1, 2] : []), ...slots.filter((slot): slot is number => typeof slot === 'number')], [page]); // eslint-disable-line react-hooks/exhaustive-deps
  useOwnButtonsFor(numbers);
  return (
    <div className="uhub-custom-button-grid grid grid-cols-4 gap-1 w-fit" style={{ position: 'sticky', top: 0, scrollSnapAlign: 'start' }}>
      {page === 1 && <>
        <OwnButton number={1} page={1}>
        <Button variant="outline" size="sm" className={buttonClass} style={plainStyle} onClick={() => p.onTopLeft('friends')} title="Friends" disabled={!user}>
          {p.hasFriendRequests && <div className="absolute top-0 right-0 w-2 h-2 bg-orange-500 rounded-full" />}
          <Users className="h-5 w-5" />
          <span>Friends</span>
        </Button>
        </OwnButton>
        <OwnButton number={2} page={1}>
        <a href="https://github.com/uminionunion/UminionsWebsite/discussions/13" target="_blank" rel="noopener noreferrer" className="w-12 h-8">
          <Button variant="outline" size="sm" className={buttonClass} style={plainStyle} title="Code">
            <Code className="h-5 w-5" />
            <span>Code</span>
          </Button>
        </a>
        </OwnButton>
      </>}
      {slots.map(slot => (
        slot === null ? (
          <span key={`empty-custom-button-${page}`} className="h-8 w-12" />
        ) : page === 1 && slot === 7 ? (
          <OwnButton key="settings" number={7} page={1}>
          <Button variant="outline" size="sm" className={`${buttonClass} relative`} style={plainStyle} onClick={() => p.onTopLeft('settings')} title={unreadMail ? `Settings · ${unreadMail} new umiMail` : 'Settings'} aria-label={unreadMail ? `Settings, ${unreadMail} new umiMail` : 'Settings'} disabled={!user} data-settings-gear={unreadMail ? 'mail' : 'gear'}>
            {unreadMail ? <><Mail className="h-5 w-5" color="#ffffff" fill="none" strokeWidth={2.2} /><span className="absolute right-0 top-0 h-2.5 w-2.5 rounded-full border border-black bg-red-600" aria-hidden data-umimail-dot /></> : <Settings className="h-5 w-5" />}
          </Button>
          </OwnButton>
        ) : typeof slot === 'number' ? (
          <OwnButton key={slot} number={slot} page={page}>
          {renderSharedButton(slot)}
          </OwnButton>
        ) : (
          renderSharedButton(slot)
        )
      ))}
    </div>
  );
  // The shared drawing of one button (unchanged since before 22.060); its own file decides whether to show it.
  function renderSharedButton(slot: number | string) {
    return (
          <Button
            key={slot}
            variant="outline"
            size="sm"
            className={`flex flex-col items-center justify-center h-8 w-12 gap-0 text-xs text-white border-gray-700 hover:bg-gray-700 hover:text-white ${page === 1 && slot === 6 ? 'opacity-50 cursor-not-allowed' : ''} ${page === 1 && slot === 15 ? 'uhub-projector-button' : ''} ${page === 1 && slot === 14 ? (beeOn ? 'uhub-gardenbux-button' : 'opacity-50 cursor-not-allowed') : ''} ${page === 1 && slot === 4 ? (palmOn ? (icons.palm ? '' : 'uhub-millionpixel-button') : 'opacity-50 cursor-not-allowed') : ''} ${page === 1 && slot === UMIMATCH_BUTTON && hasNoUmiMatch(user) ? 'opacity-50 cursor-not-allowed' : ''} ${typeof slot === 'number' && slot >= 10001 && slot <= 10012 ? 'text-[0.65rem] text-gray-500 opacity-50 cursor-not-allowed hover:bg-transparent' : ''}`}
            style={{
              color: '#ffffff',
              backgroundColor: slot === 18 && p.isButton18Active ? '#22c55e'
                : page === 1 && slot === 3 ? '#dc2626' /* 13.058 (Salem L): ~~&& icons.heart~~ red when not clicked too */
                : page === 1 && slot === 4 && icons.palm ? '#facc15'
                : page === 1 && slot === 5 ? '#2563eb'
                : page === 1 && slot === 4 && palmOn ? '#facc15' /* 22.042 (Salem): bright yellow; the gradient is .uhub-millionpixel-button in index.css */
                : page === 1 && slot === 14 && beeOn ? '#15803d' /* 22.041: green; the gradient is .uhub-gardenbux-button in index.css */
                : page === 1 && slot === 15 ? '#b87333' /* 13.059 (Salem B.2.6): copper; the gradient is .uhub-projector-button in index.css */
                : 'transparent',
              borderColor: slot === 18 ? (p.isButton18Active ? '#22c55e' : '#374151') : undefined,
              boxShadow: slot === 18 && p.isButton18Active ? '0 0 0 2px rgba(34, 197, 94, 0.45)' : 'none',
            }}
            onClick={() => p.onActivate(slot)}
            disabled={isSwitchedOff(page, slot, p, open)}
            title={buttonTitle(page, slot)}
          >
            <span className={page === 1 && [3, 4, 5, 6, 7, 8, 15, 16].includes(slot as number) ? 'text-[1.5625rem] leading-none' : 'text-xl leading-none'}>
              {buttonFace(page, slot, p)}
            </span>
          </Button>
    );
  }
};
