import React, { useState, useEffect, useRef, useCallback, useMemo, startTransition } from 'react';
import { PRESS_BUTTON_EVENT, mayPressFromElsewhere, type PressButtonDetail } from '../custom-buttons/press-button-event'; // 22.047
import { Button } from '../../components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '../../components/ui/avatar';
import { Users, Megaphone, MessageSquare, ShoppingCart, Eye, ChevronLeft, ChevronRight, Plus, Minus, Search, X, Mountain, Home, ChevronDown, ChevronUp, Anvil, Pencil, Loader2 } from 'lucide-react';
import MainUhubFeatureV001ForChatModal from '../uminion/MainUhubFeatureV001ForChatModal';
import { useAuth } from '../../hooks/useAuth';
import MainUhubFeatureV001ForAddProductModal from './MainUhubFeatureV001ForAddProductModal';
import MainUhubFeatureV001ForProductDetailModal from './MainUhubFeatureV001ForProductDetailModal';
import MainUhubFeatureV001ForFriendsView from './MainUhubFeatureV001ForFriendsView';
import { OPEN_FRIEND_CHAT_EVENT } from '../friends/friends-api';
import MainUhubFeatureV001ForSettingsView from './MainUhubFeatureV001ForSettingsView';
import ProductQueuedImage from '../../components/ProductQueuedImage';
import ProductSkeletons from '../../components/ProductSkeletons';
import { IMAGE_LOAD_PRIORITY } from '../../lib/image-load-queue';
import { MoreHorizontal, Radio, Heart, Shield, Activity, Swords } from 'lucide-react';
// Quest 3: enqueueProductImageBatch (bulk preload of every product picture) is no longer used here.
import { addToMainCart, sellsThroughUnion, LOGIN_REQUEST_EVENT, MAIN_CART_OPEN_EVENT } from '../../lib/internal-cart'; // 22.061: + sellsThroughUnion
import { QuickAddToCartButton } from '../store/QuickAddToCartButton'; // 22.045 (Salem B): +cart left of each eye
import MainCartView from './MainCartView';
import QuadrantsModal from './QuadrantsModal';
import { ALL_STORES, type Product } from './stores-data';
import { type ManagedCarouselAdminTarget, type UHomeHubButtonSetting, uHomeHubButtonsChangedEvent } from './admin-hub-shared';
import MainUhubFeatureV001ForEditProductModal from './MainUhubFeatureV001ForEditProductModal';
import MainUhubFeatureV001ForUserProfileModal from './MainUhubFeatureV001ForUserProfileModal';
import { io, Socket } from 'socket.io-client';
import UnionNews14FrontPageAdminModal from './UnionNews14FrontPageAdminModal';
import BroadcastCarouselZoomModal from './BroadcastCarouselZoomModal';
import { renderTheMemeBox, unmountTheMemeBox } from '@/TheMemeBoxRenderer';
// Quest 12 (2026-12-12): the map stack (Leaflet) loads only when Pantry or the UmiMatch map opens; the Pantry part is also
// fetched quietly in the background once the page has settled, so opening Pantry stays instant.
// ~~import { TheFoodPantryFeature } from '../../../../pantry-finder/src/pages/pantry-feature/the-food-pantry-feature';~~ (out of date)
import ProfilePhotoEditor, { ProfilePhotoSuccessToast, type ProfilePhotoPurpose } from './ProfilePhotoEditor';
import { PROFILE_PHOTOS_CHANGED_EVENT, type ProfilePhotosChangedDetail } from '../../lib/profile-photo-events';
// ~~import UmiMatchLocationMap from './UmiMatchLocationMap';~~ (out of date, Quest 12: loads when opened)
// ~~const UmiMatchLocationMap = React.lazy(() => import('./UmiMatchLocationMap'));~~ (out of date, Quest 62: now ../umimatch/UmiMatchLocationMap.tsx, opened from UmiMatchSettings.tsx)
import { pictureAsset } from '../../lib/picture-assets';
import 'leaflet/dist/leaflet.css';
// 13.041 (Salem): pieces of this file moved to their own files so each can be looked after on its own (README 13.041):
import { useMobileViewport } from '../../hooks/useMobileViewport';
import { BroadcastView, LazyUnionRadioView } from '../hub/BroadcastView';
import { UnionPoliticCandidates } from '../hub/UnionPoliticCandidates';
import { BottomPromoCarousel, CoverImageRotator, FooterPosterCarousel, HeaderProductCarousel, RotatingUnionEventCard, useManagedCarouselItems } from '../hub/carousels';
import { AccountStatusButton, AdminHubButton, TrafficButton } from '../hub/hub-buttons'; // 13.056: ~~SiteWideMuteButton~~ → RadioUnmuteButton
import { SitePageKey, WelcomeDescription, WelcomeTitleButton, useSitePage } from '../hub/site-pages';
import { MainUhubFeatureV001ForSocialIcon, socialLinksLeft, socialLinksRight } from '../hub/social-links';
import { CustomButtonGrid, CustomButtonPagesPanel, useCustomButtonPager } from '../custom-buttons/CustomButtonGrid';
import { runCustomButton } from '../custom-buttons/custom-button-actions';
import { setRadioHubSeeThrough } from '../../lib/radio-engine'; // 13.055
// 13.056 (Salem A/E/F/GG/BB): unmute + takeover + live notes, share links, site settings (README 13.056)
import { OnAirChip, RadioLiveBar, RadioUnmuteButton, snoozeTakeover, type RadioTab } from '../unionradio/radio-takeover';
import { hasSharedRadio } from '../unionradio/radio-share';
import { takeSharedProduct, takeSharedPlace, OPEN_PLACE_EVENT } from '../../lib/product-share'; // 22.050 (Salem, miniSharePatch)
import { showUhubToast } from '../../lib/uhub-toast';
import { storeTitle, useSiteSettings, useSiteSettingsLoaded } from '../../lib/site-settings';
import { NowPlayingBar, RadioControlGroup } from '../unionradio/NowPlayingBar';
import { FrontPageThoughtButton } from '../unionradio/FrontPageThoughtButton'; // 22.029 (Salem): phone top record button
import { RadioHeaderTicker } from '../unionradio/radio-header-ticker'; // 13.058 (Salem G): also above Store 15 in the far-right UnionRadio#15
import { pageOfButton } from '../custom-buttons/custom-button-pages';
const HomeModal = React.lazy(() => import('../hub/HomeModal'));
const SitePageModal = React.lazy(() => import('../hub/SitePageModal'));

interface MainUhubFeatureV001ForMyProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAuthModal: (mode: 'login' | 'signup') => void;
  onBadgeZoom?: (badge: { url: string; name: string }) => void;
  mobileWorldFeedDraft: string;
  onMobileWorldFeedDraftChange: (value: string) => void;
}

// Quest 25: ALL_STORES now lives in ./stores-data.ts (shared with the stores window).

// Quest 25: the Product type now lives in ./stores-data.ts (shared with the stores window).

// 13.041: ProductBox is not used anywhere (a store product card with add-to-cart). Salem: it belongs to the WooCommerce
// quests, which decide whether to reuse or delete it (noted in the Quests file, Part 2).
const ProductBox = ({ product, onMagnify, onAddToCart }) => {
    const [inCart, setInCart] = useState(false);

    const handleCartClick = (e: React.MouseEvent) => {
      e.stopPropagation();
      if (!inCart) {
        onAddToCart(product);
      }
      setInCart(!inCart);
    };

    if (!product) return <div className="h-36 md:h-48 border rounded-md p-2 flex items-center justify-center text-muted-foreground">No Product</div>;

    const handleImageClick = () => {
        if (product.url) {
            window.open(product.url, '_blank');
        }
    };

    return (
        <div className="border rounded-md p-2 relative h-36 md:h-48 group">
            <div className="absolute top-1 left-1 text-xs font-bold bg-black bg-opacity-50 text-white px-1 rounded z-10">{product.name}</div>
            <div className="absolute top-1 right-1 z-10">
                {product.time ? (
                    <span className="text-xs font-bold bg-black bg-opacity-50 text-white px-1 rounded">{product.time}</span>
                ) : (
                    <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => onMagnify(product)}>
                        <Search className="h-4 w-4" />
                    </Button>
                )}
            </div>
            <div className="h-full bg-cover bg-center cursor-pointer" style={{ backgroundImage: `url('${pictureAsset(product.image_url)}')` }} onClick={handleImageClick}></div>
            <div className="absolute bottom-1 left-1 z-10 text-xs font-bold bg-black bg-opacity-50 text-white px-1 rounded">
                {product.location ? (
                    <span>{product.location}</span>
                ) : (
                    <Button variant="outline" size="icon" className="uhub-store-action h-7 w-12" aria-label={inCart ? 'Remove from cart' : 'Add to cart'} onClick={handleCartClick}>
                        {inCart ? <Minus className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                        <ShoppingCart className="h-4 w-4" />
                    </Button>
                )}
            </div>
            {product.price && (
                <div className="absolute bottom-1 right-1 text-xs font-bold bg-black bg-opacity-50 text-white px-1 rounded z-10">${product.price.toFixed(2)}</div>
            )}
        </div>
    );
};

import { showUmiMatchNotification } from '../umimatch/umimatch-notify'; // 13.041: tiny, always loaded
import { hasNoUmiMatch } from '@/lib/umimatch-access'; // 22.039

const SnakeGame = React.lazy(() => import('./SnakeGame'));
const WaterfallModal = React.lazy(() => import('../waterfall/WaterfallModal')); // README-UnionWaterfall11.md (V5.01.01): TheWaterfallButton → UnionWaterfall#11
import UDollarLogo from '../waterfall/UDollarLogo'; // README-UnionWaterfall11.md: the pink U$ on the phones' bottom-bar rotation
const GardenBuxModal = React.lazy(() => import('../gardenbux/GardenBuxModal')); // 22.041 (button 14; 22.042: everyone once the Million-Pixel switch is on)
// README-UnionWaterfall11.md (V5.01.01, Salem): the phones' bottom slot turns through THREE: Food Pantry → TheWaterfallButton → Coming Soon → Food
// Pantry … over and over (same 7.6 s step as before). The top slot keeps its two (UmiMatch / Coming Soon) with the hook above.
export const MOBILE_BOTTOM_ROTATION = ['pantry', 'waterfall', 'soon'] as const;
const useRotatingFeatureSlot = (intervalMs: number, enabled: boolean) => {
  const [step, setStep] = useState(0);
  useEffect(() => {
    setStep(0);
    if (!enabled) return;
    const timer = window.setInterval(() => setStep(current => (current + 1) % MOBILE_BOTTOM_ROTATION.length), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs, enabled]);
  return MOBILE_BOTTOM_ROTATION[step];
};
import { featuresOpenNow, refreshFeaturesOpen, mayUseMillionPixel, mayUseGardenBux } from '../../lib/features-open'; // 22.042; 22.050: mayUseMillionPixel; 22.052: mayUseGardenBux
import { loadChatDots, markChatPageRead, unreadPages, type DotTimes } from '../../lib/chat-dots'; // 22.082 (Salem F): green dots
import { peekSharedPost, clearSharedPost, peekSharedChat, setSharedChat } from '../../lib/post-share'; // 22.052 (Salem): shared MemeBox / TheGardenBux posts; 22.053: chatrooms
import { peekInvite, clearInvite } from '../uminion/chat-helpers'; // 22.083: member-room invite links
// Quest 25 (README 13.038): the Admin Hub and its carousel editor load only when a high-high-high admin opens them.
const AdminHubModal = React.lazy(() => import('./AdminHub'));
const TrafficModal = React.lazy(() => import('../hub/TrafficModal')); // 13.042 round 2: TrafficButton's window
const ManagedCarouselAdminModal = React.lazy(() => import('./AdminHub').then(module => ({ default: module.ManagedCarouselAdminModal })));

// Features that take over the MemeBox's spot on mobile until exited.
const MOBILE_MEMEBOX_REPLACEMENT_VIEWS = ['UmiMatch#22', 'Find-a-Pantry#13', 'Million-Pixel#23', 'Beta-Button-10,011'];

// Titles and background images for the uHome-Hub #01-#30 buttons; blank entries keep the "#NN" look.
const useUHomeHubButtonSettings = () => {
  const [buttons, setButtons] = useState<UHomeHubButtonSetting[]>([]);
  const reload = useCallback(() => {
    fetch('/api/uhome-hub-buttons', { credentials: 'include', cache: 'no-store' })
      .then(response => response.ok ? response.json() : null)
      .then((data: { buttons?: UHomeHubButtonSetting[] } | null) => { if (Array.isArray(data?.buttons)) setButtons(data.buttons); })
      .catch(() => {});
  }, []);
  useEffect(() => {
    reload();
    window.addEventListener(uHomeHubButtonsChangedEvent, reload);
    return () => window.removeEventListener(uHomeHubButtonsChangedEvent, reload);
  }, [reload]);
  return buttons;
};

// Mobile anvil slots alternate: the feature button shows first, then "Coming Soon", and repeat on the given interval.
const MOBILE_TOP_ANVIL_ROTATE_MS = 6700;
const MOBILE_BOTTOM_ANVIL_ROTATE_MS = 7600;
const useAlternatingFeatureSlot = (intervalMs: number, enabled: boolean) => {
  const [showFeature, setShowFeature] = useState(true);
  useEffect(() => {
    setShowFeature(true);
    if (!enabled) return;
    const timer = window.setInterval(() => setShowFeature(current => !current), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs, enabled]);
  return showFeature;
};

// Salem (2026-12-28, MiniPatchOneMore F): the bottom-left slot on phones turns too, on its own time: Front Page, then Home (the old
// top-left button), then any entry added after them, and round again. Its time differs from the pantry slot's and the UmiMatch slot's.
const MOBILE_BOTTOM_LEFT_ROTATE_MS = 8900;
const MOBILE_BOTTOM_LEFT_ENTRIES = 2; // 0 Front Page, 1 Home (one more entry: raise this and add its button in the footer below)
const useRotatingSlot = (count: number, intervalMs: number, enabled: boolean) => {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    setIndex(0);
    if (!enabled || count < 2) return;
    const timer = window.setInterval(() => setIndex(current => (current + 1) % count), intervalMs);
    return () => window.clearInterval(timer);
  }, [count, intervalMs, enabled]);
  return index;
};
// Salem (2026-12-28, MiniPatchOneMore D and G): the umiRO double-sword button closes the uHub and opens the umiRO window, like
// button 25 (custom-buttons/.../Button00025.tsx) and the front page's "Play umiRO?" button (App.tsx UMIRO_OPEN_EVENT).
const openUmiroFromHub = (closeHub: () => void) => {
  closeHub();
  window.dispatchEvent(new CustomEvent('umiro:open'));
};

// Quest 25 (2026-12-12): the stores window (QuadrantsModal) moved to its own file, ./QuadrantsModal.tsx.

const MainUhubFeatureV001ForMyProfileModal: React.FC<MainUhubFeatureV001ForMyProfileModalProps> = ({ isOpen, onClose, onOpenAuthModal, onBadgeZoom, mobileWorldFeedDraft, onMobileWorldFeedDraftChange: setMobileWorldFeedDraft }) => {
  const { user, logout } = useAuth();
  const isMobile = useMobileViewport();
  const showTopAnvilFeature = useAlternatingFeatureSlot(MOBILE_TOP_ANVIL_ROTATE_MS, isMobile);
  const showBottomAnvilFeature = useAlternatingFeatureSlot(MOBILE_BOTTOM_ANVIL_ROTATE_MS, isMobile);
  const bottomLeftEntry = useRotatingSlot(MOBILE_BOTTOM_LEFT_ENTRIES, MOBILE_BOTTOM_LEFT_ROTATE_MS, isMobile);
  const [mobileSection, setMobileSection] = useState<'front' | 'hub' | 'stores' | 'features' | 'more'>('front');
  const [mobileFooterOpen, setMobileFooterOpen] = useState(false);
  const [mobileAboutOpen, setMobileAboutOpen] = useState(false);
  const mobileContentRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (isMobile && mobileContentRef.current) mobileContentRef.current.scrollTop = 0;
  }, [isMobile, mobileSection]);
  const [isPoliticFilterOpen, setPoliticFilterOpen] = useState(false);
  const [isPoliticFilterPressed, setPoliticFilterPressed] = useState(false);
  const [managedCarouselAdminSlot, setManagedCarouselAdminSlot] = useState<ManagedCarouselAdminTarget | null>(null);
  const MainUhubFeatureV001ForUHomeHubButtons = Array.from({ length: 30 }, (_, i) => i + 1);
  const uHomeHubButtonSettings = useUHomeHubButtonSettings();
  const [customizableButtonPage, setCustomizableButtonPage] = useState(1);
  // 13.041: the 10,000 Customizable-Buttons live in ../custom-buttons/ (pages, actions, grid + scroll box; README section 3).
  const customButtonPager = useCustomButtonPager({ page: customizableButtonPage, setPage: setCustomizableButtonPage, isMobile, mobileSection });
  const [activeChatModal, setActiveChatModal] = useState<number | null>(null);
  // 22.082 (Salem F): the open chat page (never lit) and the dot times (newest message per page, this person's read time per page).
  const activeChatModalRef = useRef<number | null>(null);
  activeChatModalRef.current = activeChatModal;
  const chatDotTimes = useRef<{ latest: DotTimes; reads: DotTimes }>({ latest: {}, reads: {} });
  const [storeProducts, setStoreProducts] = useState<{ [key: number]: Product[] }>({});
  const [loadingStoreIds, setLoadingStoreIds] = useState<Set<number>>(new Set());
  const [storeProductErrors, setStoreProductErrors] = useState<{ [key: number]: string }>({});
  const inFlightStoreLoads = useRef(new Set<number>());
  const loadedStoreIds = useRef(new Set<number>());
  const [mainStoreProducts, setMainStoreProducts] = useState<Product[]>([]);
  const [userStoreProducts, setUserStoreProducts] = useState<Product[]>([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(false);
  const [centerRightView, setCenterRightView] = useState(ALL_STORES[20]);
  // 13.056 (Salem F): the far-right column opens on the store user id 1 picks in the Admin Hub (1–30; it was always 20).
  const siteSettings = useSiteSettings();
  const siteSettingsLoaded = useSiteSettingsLoaded();
  const defaultStoreApplied = useRef(false);
  useEffect(() => {
    if (!siteSettingsLoaded || defaultStoreApplied.current) return;
    defaultStoreApplied.current = true;
    const store = ALL_STORES.find(s => s.number === siteSettings.defaultStore);
    if (store) setCenterRightView(current => (current.number === 20 ? store : current));
  }, [siteSettingsLoaded, siteSettings.defaultStore]);
  const [isAddProductModalOpen, setAddProductModalOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [isProductDetailModalOpen, setProductDetailModalOpen] = useState(false);
  const [centerView, setCenterView] = useState('broadcasts');
  const [pendingFriendRequests, setPendingFriendRequests] = useState([]);
  // 13.044: "Direct Message" on a person (chat room, profile, World Feed) opens the Friends screen on that friend.
  const [friendChatWith, setFriendChatWith] = useState<number | null>(null);
  useEffect(() => {
    const open = (event: Event) => {
      const id = (event as CustomEvent<{ userId: number }>).detail?.userId;
      if (!id) return;
      setFriendChatWith(id);
      setCenterView('friends');
      setMobileSection('front');
    };
    window.addEventListener(OPEN_FRIEND_CHAT_EVENT, open);
    return () => window.removeEventListener(OPEN_FRIEND_CHAT_EVENT, open);
  }, []);
  const [socialPageLeft, setSocialPageLeft] = useState(0);
  const [socialPageRight, setSocialPageRight] = useState(0);
  // Final lag batch (2026-12-12): the bottom promo's index, hover and pause state live in BottomPromoCarousel, so its
  // 5-second switches redraw only the banner, not this whole hub (Quest 13).
  const { items: bottomPromoItems } = useManagedCarouselItems('bottom');
  const mobileBottomBannerItems = useMemo(() => bottomPromoItems.filter(item => item.image_url), [bottomPromoItems]);
  // 13.058 (Salem E): the phone's top banner = cover pictures, then user id 1's extra phone banners, then (downBottom on) the bottom banner's.
  const mobileTopBannerItems = useMemo(() => {
    const extra = (siteSettings.mobileUpTopBanners || []).map(b => ({ image_url: b.image_url, website: b.website || null }));
    const items = [...extra, ...(siteSettings.advertiseDownBottom ? mobileBottomBannerItems : [])];
    return items.length ? items : undefined;
  }, [siteSettings.mobileUpTopBanners, siteSettings.advertiseDownBottom, mobileBottomBannerItems]);
  const [leftWidthMobile, setLeftWidthMobile] = useState(25);
  const [centerWidthMobile, setCenterWidthMobile] = useState(50);
  const [rightWidthMobile, setRightWidthMobile] = useState(25);
  const [leftWidthDesktop, setLeftWidthDesktop] = useState(20); //this is how to change uHome-Hub's 30chatrooms far left section into a smaller section or bigger section -11:25pm on 3/5/26
  const [centerWidthDesktop, setCenterWidthDesktop] = useState(60); //this is how to change broadcast section into a smaller section or bigger section -11:25pm on 3/5/26
  const [rightWidthDesktop, setRightWidthDesktop] = useState(20); //this is how to change UnionSAM#20's section into a smaller section or bigger section -11:25pm on 3/5/26
  const [isDraggingLeft, setIsDraggingLeft] = useState(false);
  const [isDraggingRight, setIsDraggingRight] = useState(false);
  const [isQuadrantsModalOpen, setIsQuadrantsModalOpen] = useState(false);
  const [isHomeModalOpen, setIsHomeModalOpen] = useState(false);
  const [homeModalLoaded, setHomeModalLoaded] = useState(false);
  useEffect(() => { if (isHomeModalOpen) setHomeModalLoaded(true); }, [isHomeModalOpen]);
  const [areProfileSurfacesOpaque, setAreProfileSurfacesOpaque] = useState(true);
  // 13.055 (Salem): while the hub is see-through ("Toggle transparency"), the big U behind it pulses with UnionRadio.
  useEffect(() => { setRadioHubSeeThrough(!areProfileSurfacesOpaque); return () => setRadioHubSeeThrough(false); }, [areProfileSurfacesOpaque]);
  const [isButton18Active, setIsButton18Active] = useState(false);
  const [isSnakeModalOpen, setIsSnakeModalOpen] = useState(false);
  const [isGardenBuxOpen, setIsGardenBuxOpen] = useState(false); // 22.041
  // README-UnionWaterfall11.md: the phones' bottom slot turns pantry → waterfall → soon (showBottomAnvilFeature above is left as main has it, unused).
  const bottomSlot = useRotatingFeatureSlot(MOBILE_BOTTOM_ANVIL_ROTATE_MS, isMobile);
  const [isWaterfallOpen, setIsWaterfallOpen] = useState(false); // README-UnionWaterfall11.md (V5.01.01): TheWaterfallButton's window (UnionWaterfall#11)
  // README-UnionWaterfall11.md: Log In / Sign Up from inside the window closes it (the sign-in window sits under it) and opens it again once signed in.
  const waterfallAfterLogin = useRef(false);
  useEffect(() => { if (user && waterfallAfterLogin.current) { waterfallAfterLogin.current = false; setIsWaterfallOpen(true); } }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [openSitePage, setOpenSitePage] = useState<SitePageKey | null>(null);
  const aboutPage = useSitePage('about', customizableButtonPage === 715);
  const termsPage = useSitePage('terms', customizableButtonPage === 715);
  const [areFeatureIconsActive, setAreFeatureIconsActive] = useState({
    heart: false,
    palm: false,
    lion: false,
    microphone: false,
    steeringWheel: false,
    movie: false,
  });
  const [showLogout, setShowLogout] = useState(false);
  //i have an error. trying to find the error. is this whats causing the error? part000002 of X ***Update:> I think error is solved; cause this might be a repeat of a working code. aka i think safe maybe to delete as of 2/10/26+maybe yes
  // const [everythingProducts, setEverythingProducts] = useState<Product[]>([]);
  const [allProductsForAdmin, setAllProductsForAdmin] = useState<Product[]>([]);
  const [everythingProducts, setEverythingProducts] = useState<Product[]>([]);
  // Final lag batch (2026-12-12, Quest 13): shuffled ONCE per product list. Out of date: shuffling all ~433 products on
  // every hub redraw, which made each click move every product tile.
  const shuffledEverythingProducts = useMemo(() => {
    const shuffled = [...everythingProducts];
    for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; }
    return shuffled;
  }, [everythingProducts]);
  const [isLoadingEverythingProducts, setIsLoadingEverythingProducts] = useState(false);
  const [everythingProductsError, setEverythingProductsError] = useState('');
  const inFlightEverythingLoad = useRef(false);
  const hasLoadedEverything = useRef(false);
  const [userStoresData, setUserStoresData] = useState<any[]>([]); 
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [isEditProductModalOpen, setEditProductModalOpen] = useState(false);
  const [userStores, setUserStores] = useState<any[]>([]);
  const [isLoadingUserStores, setIsLoadingUserStores] = useState(false);
  const [friendsStoresData, setFriendsStoresData] = useState<any[]>([]);
  const [isLoadingFriendsStores, setIsLoadingFriendsStores] = useState(false);  
  const [isQuadrantViewOpen, setQuadrantViewOpen] = useState(false);
  const [broadcastView, setBroadcastView] = useState('UnionNews#14');
  const [radioTab, setRadioTab] = useState<RadioTab>('air'); // 13.056: which UnionRadio tab opens (takeover tabs, My Broadcasts)
  // 13.056 (Salem E): a shared UnionRadio link opens the uHub on UnionRadio#15.
  useEffect(() => {
    if (!isOpen || !hasSharedRadio()) return;
    setCenterView('broadcasts');
    setRadioTab('air');
    setBroadcastView('UnionRadio#15');
  }, [isOpen]);
  // 22.050 (Salem, miniSharePatch): a shared product link (?uhubproduct=123 / c45) opens that product's close-up once the uHub is open.
  useEffect(() => {
    if (!isOpen) return;
    const key = takeSharedProduct();
    if (!key) return;
    let cancelled = false;
    fetch(`/api/products/shared/${encodeURIComponent(key)}`, { credentials: 'include' })
      .then(response => (response.ok ? response.json() : null))
      .then(body => {
        if (cancelled) return;
        if (!body?.product) { showUhubToast('That product is no longer for sale.', { tone: 'orange' }); return; }
        setSelectedProduct(body.product);
        setProductDetailModalOpen(true);
      })
      .catch(() => { if (!cancelled) showUhubToast('That product could not be opened just now.', { tone: 'orange' }); });
    return () => { cancelled = true; };
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  // 22.050 (Salem, miniSharePatch): open Million-Pixel#23 like the palm-tree button does (only when Million-Pixel is open to this visitor),
  // for the shared link ?uhubopen=millionpixel and for the welcome umiMail's button.
  const openMillionPixelBoard = useCallback(() => {
    void refreshFeaturesOpen().then(open => {
      if (!mayUseMillionPixel(user?.id, open)) { showUhubToast('Million-Pixel opens to everyone soon.', { tone: 'orange' }); return; }
      setMobileSection('front');
      setAreFeatureIconsActive(prev => ({ ...prev, heart: false, palm: true, lion: false, microphone: false }));
      setCenterView('broadcasts');
      setBroadcastView('Million-Pixel#23');
    });
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 22.058 (v3.7): a tapped umiMail notification opens Settings, where umiMail lives.
  const openUmiMail = useCallback(() => { setMobileSection('front'); setCenterView('settings'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!isOpen) return;
    const place = takeSharedPlace();
    if (place === 'millionpixel') openMillionPixelBoard();
    else if (place === 'umimail' && user) openUmiMail();
  }, [isOpen, openMillionPixelBoard, openUmiMail, user]);
  useEffect(() => {
    const onOpenPlace = (event: Event) => {
      const place = (event as CustomEvent).detail?.place;
      if (place === 'millionpixel') openMillionPixelBoard();
      else if (place === 'umimail' && isOpen) { takeSharedPlace(); openUmiMail(); }
    };
    window.addEventListener(OPEN_PLACE_EVENT, onOpenPlace);
    return () => window.removeEventListener(OPEN_PLACE_EVENT, onOpenPlace);
  }, [openMillionPixelBoard, openUmiMail, isOpen]);
  // 13.058 (Salem F): unmuting also turns the far-right column to UnionRadio#15 (its LIVE NOW bar + now playing live there).
  const showRadioStore = useCallback(() => {
    const store = ALL_STORES.find(s => s.number === 15);
    if (store) setCenterRightView(store);
    setIsRightSectionCollapsed(false);
  }, []);
  const openRadio = useCallback((tab: RadioTab = 'air') => {
    setCenterView('broadcasts');
    setMobileSection('front');
    setRadioTab(tab);
    setAreFeatureIconsActive(prev => ({ ...prev, heart: false, lion: false, microphone: true }));
    setBroadcastView(tab === 'mine' ? 'MyBroadcasts' : 'UnionRadio#15');
  }, []);
  const [broadcastLeftWidth, setBroadcastLeftWidth] = useState(33);
  const [broadcastRightWidth, setBroadcastRightWidth] = useState(67);
  const [broadcastCarouselImageCount, setBroadcastCarouselImageCount] = useState<number>(9);
  const [isBroadcastLeftCollapsed, setIsBroadcastLeftCollapsed] = useState(false);
  const [isBroadcastCarouselCollapsed, setIsBroadcastCarouselCollapsed] = useState(false);
  const [broadcastDividerDragging, setBroadcastDividerDragging] = useState(false);
  // NEW: Collapse state for left (uHome-Hub) and right (UnionSAM#20) sections
 const [isLeftSectionCollapsed, setIsLeftSectionCollapsed] = useState(false);
 const [isRightSectionCollapsed, setIsRightSectionCollapsed] = useState(false);
  const [leftDividerDragging, setLeftDividerDragging] = useState(false);
  const [rightDividerDragging, setRightDividerDragging] = useState(false);
  const loadStoreProducts = useCallback(async (storeId: number) => {
    if (loadedStoreIds.current.has(storeId) || inFlightStoreLoads.current.has(storeId)) return;

    inFlightStoreLoads.current.add(storeId);
    setLoadingStoreIds(previous => new Set(previous).add(storeId));
    setStoreProductErrors(previous => {
      const next = { ...previous };
      delete next[storeId];
      return next;
    });
    try {
      const response = await fetch(`/api/products/store/${storeId}`);
      if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
      const data: unknown = await response.json();
      if (!Array.isArray(data)) throw new Error('The server returned an invalid product list.');
      setStoreProducts(previous => ({ ...previous, [storeId]: data as Product[] }));
      if (storeId === 0) setMainStoreProducts(data as Product[]);
      // Quest 3: product pictures are no longer all preloaded here; each thumbnail loads when it is close to the screen.
      loadedStoreIds.current.add(storeId);
    } catch (error) {
      setStoreProductErrors(previous => ({
        ...previous,
        [storeId]: error instanceof Error ? error.message : 'Unknown error',
      }));
    } finally {
      inFlightStoreLoads.current.delete(storeId);
      setLoadingStoreIds(previous => {
        const next = new Set(previous);
        next.delete(storeId);
        return next;
      });
    }
  }, []);

  // Lag session 5 (13.026): background load of every store's product list in ONE state update (in a transition),
  // with no loading/error state changes, so the hub redraws once instead of ~120 times. A store whose list failed
  // here falls back to the normal loader above, which shows its Retry message.
  const prefetchAllStoreProducts = useCallback(async () => {
    const ids: number[] = [];
    for (let storeId = 0; storeId <= 30; storeId++) {
      if (loadedStoreIds.current.has(storeId) || inFlightStoreLoads.current.has(storeId)) continue;
      inFlightStoreLoads.current.add(storeId);
      ids.push(storeId);
    }
    if (ids.length === 0) return;
    const results = await Promise.all(ids.map(storeId =>
      fetch(`/api/products/store/${storeId}`)
        .then(response => (response.ok ? response.json() : null))
        .catch(() => null)));
    const fresh: Record<number, Product[]> = {};
    const failed: number[] = [];
    ids.forEach((storeId, index) => {
      inFlightStoreLoads.current.delete(storeId);
      const data: unknown = results[index];
      if (Array.isArray(data)) {
        fresh[storeId] = data as Product[];
        loadedStoreIds.current.add(storeId);
      } else {
        failed.push(storeId);
      }
    });
    if (Object.keys(fresh).length > 0) {
      startTransition(() => {
        setStoreProducts(previous => ({ ...previous, ...fresh }));
        if (fresh[0]) setMainStoreProducts(fresh[0]);
      });
    }
    failed.forEach(storeId => { void loadStoreProducts(storeId); });
  }, [loadStoreProducts]);

  const loadEverythingProducts = useCallback(async () => {
    if (hasLoadedEverything.current || inFlightEverythingLoad.current) return;

    inFlightEverythingLoad.current = true;
    setIsLoadingEverythingProducts(true);
    setEverythingProductsError('');
    try {
      const response = await fetch('/api/products/everything/all');
      if (!response.ok) throw new Error(`Request failed with status ${response.status}`);
      const data: unknown = await response.json();
      if (!Array.isArray(data)) throw new Error('The server returned an invalid product list.');
      setEverythingProducts(data as Product[]);
      // Quest 3: no bulk preload of every product picture; thumbnails load when close to the screen.
      hasLoadedEverything.current = true;
    } catch (error) {
      setEverythingProductsError(error instanceof Error ? error.message : 'Unknown error');
    } finally {
      inFlightEverythingLoad.current = false;
      setIsLoadingEverythingProducts(false);
    }
  }, []);

  const broadcasts = {
      'UnionNews#14': { memeBoxId: 'TheReactMemeImplementationConnection001', title: 'UnionNews#14 & GGEMMMS#25', creator: 'GGEMMMS#25', subtitle: 'Got Memes? Share Memes:', logo: 'https://www.uminion.com/wp-content/uploads/2025/12/iArt06505.15-Made-on-NC-JPEG.png', extraImages: ['/includesUserPictures/Tshirtbatchversion001.webp', '/includesUserPictures/Tshirtbatchversion001.webp', '/includesUserPictures/UkraineLogo001.webp'], description: 'Welcome to the Uminion Union! We have Rallies every 24th of the month, stores built by unionFolk, chats, news, voting, teaching ppl how to code (for free) & we even offer an ad-free- meme section below!', website: 'https://github.com/uminionunion/UminionsWebsite/discussions/13' },
      'UnionRadio#15': { title: 'Broadcasts- UnionRadio#15', creator: 'StorytellingSalem', subtitle: 'Under Construction- Union Radio #15.', logo: 'https://www.uminion.com/wp-content/uploads/2025/12/iArt06505.16-Made-on-NC-JPEG.png', extraImages: [], description: 'Union Radio #15 is presently underConstruction; & is expected to be live again, along with when we launch v3!', website: 'https://uminion.com' },
      'Find-a-Pantry#13': { title: 'Find-a-Pantry#13', creator: 'Uminion Union', subtitle: 'Find and add community resources.', logo: '', extraImages: [], description: 'Find-a-Pantry', website: 'https://uminion.com' },
      'UmiMatch#22': { title: 'UmiMatch#22', creator: 'Uminion Union', subtitle: 'Meet union folk.', logo: '', extraImages: [], description: 'UmiMatch', website: 'https://uminion.com' },
      'Million-Pixel#23': { title: 'Million-Pixel#23', creator: 'Uminion Union', subtitle: 'One million pixels, powered by PixelTickets.', logo: '', extraImages: [], description: 'Million-Pixel', website: 'https://uminion.com' },
      'Beta-Button-10,011': { title: 'Beta-Button-10,011', creator: 'Uminion Union', subtitle: 'Features in Development', logo: '', extraImages: [], description: 'Beta Pages', website: 'https://uminion.com' },
  };
  const broadcastKeys = ['UnionNews#14', 'UnionRadio#15', 'MyBroadcasts'];
  const [selectedFriendForModal, setSelectedFriendForModal] = useState<any>(null);
  const [isFriendProfileModalOpen, setIsFriendProfileModalOpen] = useState(false);
  const [photoEditorPurpose, setPhotoEditorPurpose] = useState<ProfilePhotoPurpose | null>(null);
  const [photoSuccess, setPhotoSuccess] = useState<ProfilePhotoPurpose | null>(null);
  const dismissPhotoSuccess = useCallback(() => setPhotoSuccess(null), []);
  const [unreadChatrooms, setUnreadChatrooms] = useState<Set<number>>(new Set());
  const [unreadStatusError, setUnreadStatusError] = useState('');

  useEffect(() => {
    const onPhotosChanged = (event: Event) => {
      const detail = (event as CustomEvent<ProfilePhotosChangedDetail>).detail;
      if (!detail || typeof detail.userId !== 'number') return;
      const updates = {
        ...(detail.profile_image_url !== undefined ? { profile_image_url: detail.profile_image_url } : {}),
        ...(detail.cover_photo_url !== undefined ? { cover_photo_url: detail.cover_photo_url } : {}),
      };
      setSelectedFriendForModal((selected: any) => selected?.id === detail.userId ? { ...selected, ...updates } : selected);
    };
    window.addEventListener(PROFILE_PHOTOS_CHANGED_EVENT, onPhotosChanged);
    return () => window.removeEventListener(PROFILE_PHOTOS_CHANGED_EVENT, onPhotosChanged);
  }, []);

  useEffect(() => {
    setPhotoEditorPurpose(null);
    setPhotoSuccess(null);
    setUnreadChatrooms(new Set());
    setUnreadStatusError('');
  }, [user?.id, isOpen]);
  const socketRef = useRef<Socket | null>(null);

const [isUnionNews14ModalOpen, setIsUnionNews14ModalOpen] = useState(false);
const [isAdminHubOpen, setIsAdminHubOpen] = useState(false);
const [isTrafficOpen, setIsTrafficOpen] = useState(false);
const isAdmin = user?.is_high_high_high_admin === 1;
// 22.034 (Salem C): user id 10 ("uA") is a limited admin: the Traffic button + the Admin Hub (adminHelp + UnionRadio#15 moderation only).
const canTraffic = isAdmin || user?.can_view_traffic === 1;
const canAdminHub = isAdmin || canTraffic || user?.is_radio_moderator === 1;
const [unionNews14Images, setUnionNews14Images] = useState<BroadcastItem[]>([]);

  useEffect(() => {
    if (!showLogout) return;
    const timeout = window.setTimeout(() => setShowLogout(false), 5000);
    return () => window.clearTimeout(timeout);
  }, [showLogout]);

  const [broadcastZoomState, setBroadcastZoomState] = useState<{
  isOpen: boolean;
  imageUrl: string;
  title: string;
  items: BroadcastItem[];
  currentIndex: number;
}>({
  isOpen: false,
  imageUrl: '',
  title: '',
  items: [],
  currentIndex: 0,
});

// Fetch UnionNews14 images from database when modal opens
useEffect(() => {
  if (isOpen && broadcastView === 'UnionNews#14') {
    const fetchUnionNews14Images = async () => {
  try {
    // Enable this log when debugging UnionNews14 image loading.
    // console.log('[PROFILE MODAL] Fetching UnionNews14 images from database...');
    const res = await fetch('/api/broadcasts/union-news-14/images');
    if (!res.ok) {
      console.error('[PROFILE MODAL] Failed to fetch images, status:', res.status);
      return;
    }
    const data = await res.json();
    console.log('[PROFILE MODAL] ✅ Fetched images:', data);
    
    if (Array.isArray(data) && data.length > 0) {
      setUnionNews14Images(data);
    } else {
      console.warn('[PROFILE MODAL] No images returned from API');
      setUnionNews14Images([]);
    }
  } catch (error) {
    console.error('[PROFILE MODAL] Error fetching UnionNews14 images:', error);
    setUnionNews14Images([]);
  }
};

    fetchUnionNews14Images();
  }
}, [isOpen, broadcastView]);

  // 22.082 (Salem F): the green dots. The newest-message time of each page and this person's read times (server for members, this
  // browser for visitors: lib/chat-dots.ts). ~~Members: chatroom_unread_status rows; visitors: a dot on every page with any message~~ (out of date).
useEffect(() => {
  let cancelled = false;
  if (isOpen) {
    setUnreadStatusError('');
    loadChatDots(!!user?.id)
      .then(({ latest, reads }) => {
        if (cancelled) return;
        chatDotTimes.current = { latest: { ...latest }, reads: { ...reads } };
        setUnreadChatrooms(unreadPages(chatDotTimes.current.latest, chatDotTimes.current.reads, activeChatModalRef.current));
      })
      .catch(error => {
        if (cancelled) return;
        console.error('[PROFILE] Error loading the chat dots:', error);
        setUnreadStatusError(error instanceof Error ? error.message : 'Could not load unread chat status.');
      });
  }
  return () => { cancelled = true; };
}, [user?.id, isOpen]);

// Handle left divider (uHome-Hub ↔ Broadcasts) - WITH MOBILE TOUCH SUPPORT
useEffect(() => {
  if (!leftDividerDragging) return;

  const handleMove = (clientX: number) => {
    const container = document.querySelector('[data-profile-main-container]');
    if (!container) return;

    const rect = container.getBoundingClientRect();
    const newLeftPercent = ((clientX - rect.left) / rect.width) * 100;

    // ALLOW COLLAPSE - Check if should collapse (drag far left)
    if (newLeftPercent < 5) {
      // Collapse the left section completely
      setIsLeftSectionCollapsed(true);
      setLeftWidthDesktop(0);
      setCenterWidthDesktop(100 - rightWidthDesktop);
    } else if (newLeftPercent > 35) {
      // Don't allow dragging past 35%
      return;
    } else {
      // Normal drag behavior - always allow this range
      setIsLeftSectionCollapsed(false);
      setLeftWidthDesktop(newLeftPercent);
      setCenterWidthDesktop(100 - newLeftPercent - rightWidthDesktop);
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
    setLeftDividerDragging(false);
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
}, [leftDividerDragging, rightWidthDesktop]);

// Handle right divider (Broadcasts ↔ UnionSAM#20) - WITH MOBILE TOUCH SUPPORT
useEffect(() => {
  if (!rightDividerDragging) return;

  const handleMove = (clientX: number) => {
    const container = document.querySelector('[data-profile-main-container]');
    if (!container) return;

    const rect = container.getBoundingClientRect();
    const rightEdgePercent = ((clientX - rect.left) / rect.width) * 100;
    const newRightPercent = 100 - rightEdgePercent;

    // ALLOW COLLAPSE - Check if should collapse (drag far right)
    if (newRightPercent < 5) {
      // Collapse the right section completely
      setIsRightSectionCollapsed(true);
      setRightWidthDesktop(0);
      setCenterWidthDesktop(rightEdgePercent - leftWidthDesktop);
    } else if (newRightPercent > 35) {
      // Don't allow dragging past 35%
      return;
    } else {
      // Normal drag behavior - always allow this range
      setIsRightSectionCollapsed(false);
      setRightWidthDesktop(newRightPercent);
      setCenterWidthDesktop(rightEdgePercent - leftWidthDesktop);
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
    setRightDividerDragging(false);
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
}, [rightDividerDragging, leftWidthDesktop]);

useEffect(() => {
    if (user && user.id && isOpen) {
      fetch('/api/friends/requests/pending')
        .then(res => {
          if (!res.ok) {
            if (res.status === 401) {
              console.log('[PROFILE MODAL] Not authenticated, skipping pending friend requests');
            }
            return Promise.resolve([]);
          }
          return res.json();
        })
        .then(data => {
          if (Array.isArray(data)) {
            // Enable this log when debugging pending friend-request loading.
            // console.log(`[PROFILE MODAL] ✅ Loaded ${data.length} pending friend requests`);
            setPendingFriendRequests(data);
          }
        })
        .catch(error => {
          console.error('[PROFILE MODAL] ❌ Error fetching friend requests:', error);
        });
    }
  }, [user, isOpen]);

 // Load fixed product lists only when the store quadrants are opened.
useEffect(() => {
  const fetchVisibleProductLists = async () => {
    setIsLoadingProducts(true);
    try {
      if (user && user.id) {
        try {
          const userRes = await fetch(`/api/products/user/${user.id}`);
          if (!userRes.ok) {
            console.log('[PRODUCTS] User products fetch failed, likely not authenticated yet');
            setUserStoreProducts([]);
          } else {
            const userData = await userRes.json();
            setUserStoreProducts(Array.isArray(userData) ? userData : []);
          }
        } catch (error) {
          console.error('[PRODUCTS] Error fetching user products:', error);
          setUserStoreProducts([]);
        }
        
        // If HIGH-HIGH-HIGH admin, fetch all products
        if (user.is_high_high_high_admin === 1) {
          try {
            const adminRes = await fetch('/api/products/admin/all');
            const adminData = await adminRes.json();
            setAllProductsForAdmin(Array.isArray(adminData) ? adminData : []);
            console.log(`[PRODUCTS] Fetched ${adminData.length} products for admin`);
          } catch (error) {
            console.error('Error fetching admin products:', error);
            setAllProductsForAdmin([]);
          }
        }
      }
    } catch (error) {
      // TURN ON WHEN YOU NEED TO DEBUG: inspect initial Union Store product-list failures.
      // console.error('[PRODUCTS] Failed to load initial Union Store products:', error);
    } finally {
      setIsLoadingProducts(false);
    }
  };

  if (isOpen && isQuadrantsModalOpen) {
    void fetchVisibleProductLists();
  }
}, [user, isOpen, isQuadrantsModalOpen]);

// Stores #01-#30 are requested only when selected; this is the former startup fan-out for diagnostics.
// TURN ON WHEN YOU NEED TO DEBUG: temporarily run this loop to inspect the old startup requests,
// then remove it again so opening the profile does not issue 30 additional product requests.
// for (let storeNum = 1; storeNum <= 30; storeNum += 1) {
//   fetch(`/api/products/store/${storeNum}`)
//     .then(response => response.json())
//     .then(data => console.log(`[PRODUCTS] Store ${storeNum} returned ${Array.isArray(data) ? data.length : 'invalid'} products`))
//     .catch(error => console.error(`[PRODUCTS] Debug request failed for store ${storeNum}:`, error));
// }
// fetch('/api/products/everything/all')
//   .then(response => response.json())
//   .then(data => console.log(`[PRODUCTS] Everything returned ${Array.isArray(data) ? data.length : 'invalid'} products`))
//   .catch(error => console.error('[PRODUCTS] Debug request failed for Everything:', error));
useEffect(() => {
  if (isOpen && centerRightView.number === 20) {
    void loadStoreProducts(0);
    void loadEverythingProducts();
  } else if (isOpen && centerRightView.number !== 19) {
    void loadStoreProducts(centerRightView.id);
  }
}, [centerRightView, isOpen, loadStoreProducts, loadEverythingProducts]);

// TURN ON WHEN YOU NEED TO DEBUG: the former startup fan-out fetched each store #01-#30 and Everything.
// Re-enable explicit requests inside the store-selection and Everything-view handlers only to inspect those lists.

//i have an error. trying to find the error. is this whats causing the error? part000001 of X ***Update:> I think error is solved; cause this might be a repeat of a working code. aka i think safe maybe to delete as of 2/10/26+maybe yes
  // Fetch everything products separately (all products, no duplicates)
// useEffect(() => {
 // const fetchEverythingProducts = async () => {
  //  try {
  //    const res = await fetch('/api/products/everything/all');
  //    const data = await res.json();
  //    setEverythingProducts(Array.isArray(data) ? data : []);
  //    console.log(`[PRODUCTS] Fetched ${data.length} products for Everything store`);
  //  } catch (error) {
 //     console.error('Error fetching everything products:', error);
 //     setEverythingProducts([]);
//    }
//  };
//
//  if (isOpen) {
//    fetchEverythingProducts();
//  }
// }, [isOpen]);

// Main Cart: replaces the center/MemeBox area on desktop and opens as a modal on phones.
const [isMainCartOpen, setIsMainCartOpen] = useState(false);
const memeBoxRandomAfterCartRef = useRef(false);
// ~~if (!user) { onOpenAuthModal('login'); return; }~~ (22.062, Salem: logged-out visitors have their own guest cart and can check out)
const showMainCart = useCallback(() => {
  setIsMainCartOpen(true);
}, []);
const closeMainCart = () => {
  setIsMainCartOpen(false);
  if (isMobile) return;
  // Desktop: bring the MemeBox back, starting on a random entry.
  memeBoxRandomAfterCartRef.current = true;
  setAreFeatureIconsActive(prev => ({ ...prev, heart: false, palm: false, lion: false, microphone: false }));
  setCenterView('broadcasts');
  setBroadcastView('UnionNews#14');
};
useEffect(() => {
  if (!isOpen) return;
  const handleLoginRequest = () => onOpenAuthModal('login');
  window.addEventListener(LOGIN_REQUEST_EVENT, handleLoginRequest);
  window.addEventListener(MAIN_CART_OPEN_EVENT, showMainCart);
  return () => {
    window.removeEventListener(LOGIN_REQUEST_EVENT, handleLoginRequest);
    window.removeEventListener(MAIN_CART_OPEN_EVENT, showMainCart);
  };
}, [isOpen, onOpenAuthModal, showMainCart]);
// ~~if (!user) setIsMainCartOpen(false);~~ (22.062): logging in or out closes the cart, so one person's cart never stays on screen for the next
const cartUserRef = useRef(user?.id ?? null);
useEffect(() => {
  const now = user?.id ?? null;
  if (cartUserRef.current !== now) setIsMainCartOpen(false);
  cartUserRef.current = now;
}, [user?.id]);
// Choosing another center feature while the desktop cart is open replaces the cart.
useEffect(() => setIsMainCartOpen(false), [centerView, broadcastView]);
const isDesktopCartOpen = isMainCartOpen && !isMobile;

// 22.052 (Salem): a shared MemeBox post link shows UnionNews#14, whose first MemeBox starts on that post (TheMemeBoxImplementation001 reads
// it); a shared TheGardenBux post opens TheGardenBux on that post (GardenBuxModal reads it). TheGardenBux needs a login: a visitor is asked
// to log in first and the post opens right after.
useEffect(() => {
  if (!isOpen) return;
  if (peekSharedPost('meme')) {
    setIsMainCartOpen(false);
    setMobileSection('front');
    setCenterView('broadcasts');
    setBroadcastView('UnionNews#14');
  }
  if (!peekSharedPost('garden')) return;
  if (!user) {
    showUhubToast('Log in to see this TheGardenBux post.', { tone: 'orange' });
    onOpenAuthModal('login');
    return;
  }
  void refreshFeaturesOpen().then(open => {
    if (!peekSharedPost('garden')) return;
    if (!mayUseGardenBux(user.id, open)) { clearSharedPost('garden'); showUhubToast('TheGardenBux opens to everyone soon.', { tone: 'orange' }); return; }
    setIsGardenBuxOpen(true);
  });
}, [isOpen, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

// 22.053 (Salem): a shared chatroom link opens that Sister Union page's chat window; the window itself goes to the room
// (MainUhubFeatureV001ForChatModal reads it). A room that needs a login opens on its "You must be logged in" note and asks to log in.
useEffect(() => {
  if (!isOpen) return;
  const chat = peekSharedChat();
  if (!chat) return;
  setActiveChatModal(chat.page);
  markPageRead(chat.page); // 22.082: a shared link opens the chat, so its dot clears too
  // 22.082: ~~[2, 4, 5, 6]~~ (out of date: chatroom 7 needs a login too, and a shared link to it did not say so)
  const needsLogin = 'userRoomId' in chat || [2, 4, 5, 6, 7].includes(chat.room);
  if (needsLogin && !user) {
    showUhubToast('Log in to join this chatroom.', { tone: 'orange' });
    onOpenAuthModal('login');
  }
}, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

// 22.083 (Salem): an invite link to a member-made room. Logged in: the member is let in (POST …/join) and page 10's chat opens on that
// room. Logged out: they are asked to log in first; the link waits for this visit (chat-helpers.ts peekInvite).
useEffect(() => {
  if (!isOpen) return;
  const token = peekInvite();
  if (!token) return;
  if (!user) { showUhubToast('Log in to open the chat room you were invited to.', { tone: 'orange' }); onOpenAuthModal('login'); return; }
  clearInvite();
  fetch(`/api/chatrooms/invites/${encodeURIComponent(token)}/join`, { method: 'POST', credentials: 'include' })
    .then(async response => ({ ok: response.ok, body: await response.json().catch(() => ({})) }))
    .then(({ ok, body }) => {
      if (!ok || !body.room) { showUhubToast(body.error || 'That invite link does not work.', { tone: 'orange' }); return; }
      setSharedChat({ page: 10, userRoomId: Number(body.room.id) });
      setActiveChatModal(10);
    })
    .catch(() => showUhubToast('That invite link could not be opened just now.', { tone: 'orange' }));
}, [isOpen, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

const memeBoxReplacedByFeatureRef = useRef(false);
useEffect(() => {
  if (isOpen && !isDesktopCartOpen && centerView === 'broadcasts' && broadcastView === 'UnionNews#14' && broadcasts['UnionNews#14']) {
    // A MemeBox coming back from a banner feature (mobile) or the Main Cart (desktop) restarts on a random, unseen entry.
    renderTheMemeBox(broadcasts['UnionNews#14'], { randomStart: (isMobile && memeBoxReplacedByFeatureRef.current) || memeBoxRandomAfterCartRef.current });
    memeBoxReplacedByFeatureRef.current = false;
    memeBoxRandomAfterCartRef.current = false;
  } else {
    if (isOpen && centerView === 'broadcasts' && MOBILE_MEMEBOX_REPLACEMENT_VIEWS.includes(broadcastView)) memeBoxReplacedByFeatureRef.current = true;
    unmountTheMemeBox();
  }

  return () => {
    unmountTheMemeBox();
  };
}, [isOpen, centerView, broadcastView, isMobile, isDesktopCartOpen]);

// ~~Listen for 'chatroomNewMessage': the OPEN chat lit its own page's dot~~ (out of date, 22.082: the open page is read, never lit).

// Fetch user stores data (all user stores with products)
  useEffect(() => {
    const fetchUserStoresData = async () => {
      try {
        const res = await fetch('/api/products/stores/all/with-products');
        if (!res.ok) {
          // DEBUG NOTE: re-enable only when checking user-store fetch issues.
          // console.log('[PRODUCTS] User stores fetch failed, status:', res.status);
          setUserStoresData([]);
          return;
        }
        const data = await res.json();
        setUserStoresData(Array.isArray(data) ? data : []);
        // DEBUG NOTE: re-enable only when checking user-store counts.
        // console.log(`[PRODUCTS] Fetched ${data.length} user stores with products`);
      } catch (error) {
        // DEBUG NOTE: re-enable only when checking user-store errors.
        // console.error('[PRODUCTS] Error fetching user stores:', error);
        setUserStoresData([]);
      }
    };

    if (isOpen && isQuadrantsModalOpen) {
      fetchUserStoresData();
    }
  }, [isOpen, isQuadrantsModalOpen]);

// Initialize Socket.IO to listen for unread notifications globally
useEffect(() => {
  if (isOpen) {
    // Connect to socket server if not already connected
    const socket = io(
      process.env.NODE_ENV === 'production'
        ? window.location.origin
        : 'http://localhost:3001',
      {
        withCredentials: true,
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 5000,
        reconnectionAttempts: 5,
        // Quest 42 (2026-12-12): start with polling, then upgrade to a live WebSocket when the server path allows it
        transports: ['polling', 'websocket'], // (was polling-only in production, which kept a request open all the time)
        // upgrade: process.env.NODE_ENV !== 'production', (out of date, 2026-12-12: this switched the WebSocket upgrade OFF in every real build, so chat stayed on polling; Quest 42)
      }
    );

    socketRef.current = socket;

    // 22.082 (Salem F): only this window asks for the dot notes; a page with a new message lights unless its chat is open (then it is read).
    // ~~'chatroomUnreadNotification', sent to every visitor for every message~~ (out of date).
    const watchDots = () => socket.emit('watchChatDots');
    socket.on('connect', watchDots);
    socket.on('chatPageActivity', (note: { page: number; at: string }) => {
      const page = Number(note?.page);
      if (!(page >= 1 && page <= 30) || typeof note?.at !== 'string') return;
      chatDotTimes.current.latest[page] = note.at;
      if (activeChatModalRef.current === page) chatDotTimes.current.reads[page] = note.at; // read as it arrives
      setUnreadChatrooms(unreadPages(chatDotTimes.current.latest, chatDotTimes.current.reads, activeChatModalRef.current));
    });

    // 13.041: UmiMatch notifications (likes, Supah-Interested, matches, messages) for members who said Yes when signing up.
    socket.on('umimatchNotify', showUmiMatchNotification);

    return () => {
      socket.off('connect', watchDots);
      socket.off('chatPageActivity');
      socket.off('umimatchNotify', showUmiMatchNotification);
      socket.disconnect();
    };
  }
}, [isOpen]);

// Fetch user's custom stores when modal opens (for logged-in users)
useEffect(() => {
  if (user && user.id && isOpen) {
    setIsLoadingUserStores(true);
    fetch(`/api/products/user/${user.id}/stores`)
      .then(res => {
        if (!res.ok) {
          if (res.status === 401) {
            console.log('[PROFILE MODAL] Not authenticated, skipping user stores fetch');
            setUserStores([]);
            return Promise.resolve([]);
          }
          throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        }
        return res.json();
      })
      .then(data => {
        if (Array.isArray(data)) {
          console.log(`[PROFILE MODAL] ✅ Fetched ${data.length} user stores`);
          setUserStores(data);
        }
      })
      .catch(error => {
        console.error('[PROFILE MODAL] ❌ Error fetching user stores:', error);
        setUserStores([]);
      })
      .finally(() => setIsLoadingUserStores(false));
  }
}, [user, isOpen]);

// Listen for badge zoom events from nested chatroom
useEffect(() => {
  const handleShowBadgeZoom = (event: Event) => {
    const customEvent = event as CustomEvent;
    const badge = customEvent.detail;
    console.log('[MY PROFILE] Badge zoom requested from chatroom:', badge);
    onBadgeZoom?.(badge);
  };

  const handleShowProductDetail = (event: Event) => {
    const customEvent = event as CustomEvent;
    const product = customEvent.detail;
    console.log('[MY PROFILE] Product view requested from chatroom:', product);
    setSelectedProduct(product);
    setProductDetailModalOpen(true);
  };

  if (isOpen) {
    window.addEventListener('showBadgeZoom', handleShowBadgeZoom);
    window.addEventListener('showProductDetail', handleShowProductDetail);
  }

  return () => {
    window.removeEventListener('showBadgeZoom', handleShowBadgeZoom);
    window.removeEventListener('showProductDetail', handleShowProductDetail);
  };
}, [isOpen, onBadgeZoom]);

// Fetch friends' stores and products when modal opens
useEffect(() => {
  if (isOpen && user && user.id) {
    setIsLoadingFriendsStores(true);
    fetch('/api/products/friends/stores/all')
      .then(res => {
        if (!res.ok) {
          if (res.status === 401) {
            console.log('[QUADRANTS] Not authenticated, skipping friends stores fetch');
            setFriendsStoresData([]);
            return Promise.resolve([]);
          }
          throw new Error(`HTTP ${res.status}: ${res.statusText}`);
        }
        return res.json();
      })
      .then(data => {
        setFriendsStoresData(Array.isArray(data) ? data : []);
        console.log(`[QUADRANTS] ✅ Loaded ${Array.isArray(data) ? data.length : 0} friends with products`);
      })
      .catch(error => {
        console.error('[QUADRANTS] ❌ Error fetching friends stores:', error);
        setFriendsStoresData([]);
      })
      .finally(() => setIsLoadingFriendsStores(false));
  }
}, [isOpen, user]);

const resetLeftSection = () => {
  setLeftWidthDesktop(20);
  setCenterWidthDesktop(60);
  setIsLeftSectionCollapsed(false);
};

const resetRightSection = () => {
  setRightWidthDesktop(20);
  setCenterWidthDesktop(60);
  setIsRightSectionCollapsed(false);
};
  
  const handleMagnify = (product: Product) => {
    setSelectedProduct(product);
    setProductDetailModalOpen(true);
  };

  const MainUhubFeatureV001ForSisterUnionPages = [
    'SisterUnion001NewEngland', 'SisterUnion002CentralEastCoast', 'SisterUnion003SouthEast',
    'SisterUnion004TheGreatLakesAndAppalachia', 'SisterUnion005CentralSouth', 'SisterUnion006CentralNorth',
    'SisterUnion007SouthWest', 'SisterUnion008NorthWest', 'SisterUnion009International',
    'SisterUnion010TheGreatHall', 'SisterUnion011WaterFall', 'SisterUnion012UnionEvent',
    'SisterUnion013UnionSupport', 'SisterUnion014UnionNews', 'SisterUnion015UnionRadio',
    'SisterUnion016UnionDrive', 'SisterUnion017UnionArchiveAndEducation', 'SisterUnion018UnionTech',
    'SisterUnion019UnionPolitic', 'SisterUnion020UnionSAM', 'SisterUnion021UnionUkraineAndTheCrystalPalace',
    'SisterUnion022FestyLove', 'SisterUnion023UnionLegal', 'SisterUnion024UnionMarket',
    'SisterUnion025UnionArena', 'SisterUnion026UnionTradeEnergyAndCommunityWIFI', 'SisterUnion027Secret027', 'SisterUnion028Sports', 'SisterUnion029WheelsVehiclesAndeMods', 'SisterUnion030HousingAndHealthcare',
  ];
  const MainUhubFeatureV001ForModalColors = Array.from({ length: 30 }, (_, i) => `hsl(${i * 12}, 70%, 50%)`);

  // 22.082 (Salem F): opening a page's chat clears its dot and saves "read now"; closing it saves again (the messages read while it was open).
  const markPageRead = (page: number) => {
    chatDotTimes.current.reads[page] = new Date().toISOString();
    setUnreadChatrooms(prev => { const next = new Set(prev); next.delete(page); return next; });
    void markChatPageRead(page, !!user?.id).then(at => { chatDotTimes.current.reads[page] = at; });
  };
  const handleUHomeHubClick = (buttonNumber: number) => {
    setActiveChatModal(buttonNumber);
    markPageRead(buttonNumber);
  };
  const handleCloseChatModal = async () => {
  if (activeChatModal !== null) {
    // ~~POST /api/chat/mark-as-read for 'SisterUnion01-chatroom-1', a room name that did not exist~~ (out of date, 22.082)
    markPageRead(activeChatModal);
  }
  setActiveChatModal(null);
};

  const navigateCenterRight = (direction: 'left' | 'right') => {
    const currentIndex = ALL_STORES.findIndex(s => s.id === centerRightView.id);
    const nextIndex = (currentIndex + (direction === 'right' ? 1 : -1) + ALL_STORES.length) % ALL_STORES.length;
    setCenterRightView(ALL_STORES[nextIndex]);
  };

  const handleStartDragMobile = () => {
    setIsDraggingLeft(true);
  };

  const handleStartDragRight = () => {
    setIsDraggingRight(true);
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingLeft && !isDraggingRight) return;
      const container = document.querySelector('[id*="CenterLeftSection"]')?.parentElement;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const newLeft = ((e.clientX - rect.left) / rect.width) * 100;
      if (newLeft > 15 && newLeft < 85) {
        const leftPercent = newLeft;
        const total = 100;
        const remainingPercent = total - leftPercent;
        if (isDraggingLeft) {
          setLeftWidthMobile(leftPercent);
          setCenterWidthMobile(remainingPercent * 0.6);
          setRightWidthMobile(remainingPercent * 0.4);
          setLeftWidthDesktop(leftPercent);
          setCenterWidthDesktop(remainingPercent * 0.6);
          setRightWidthDesktop(remainingPercent * 0.4);
        }
        if (isDraggingRight) {
          const centerPercent = (e.clientX - rect.left) / rect.width * 100;
          if (centerPercent > 15 && centerPercent < 85) {
            setCenterWidthMobile(centerPercent);
            const remaining = 100 - leftWidthMobile - centerPercent;
            setRightWidthMobile(remaining);
            setCenterWidthDesktop(centerPercent);
            const remainingDesktop = 100 - leftWidthDesktop - centerPercent;
            setRightWidthDesktop(remainingDesktop);
          }
        }
      }
    };

    const handleMouseUp = () => {
      setIsDraggingLeft(false);
      setIsDraggingRight(false);
    };

    if (isDraggingLeft || isDraggingRight) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingLeft, isDraggingRight, leftWidthMobile, leftWidthDesktop]);

  const renderCenterRightContent = () => {
    const mainProducts = mainStoreProducts.length > 0 ? mainStoreProducts : [];
    const userProducts = userStoreProducts.length > 0 ? userStoreProducts : [];
    const isUnionSAM20 = centerRightView.number === 20;
    const isUnionPolitic19 = centerRightView.number === 19;

    return (
        <>
           {isUnionSAM20 && (
  <>
    <div id="MainUhubFeatureV001ForUnionStore" className="border rounded-md p-2">
      <div className="flex justify-between items-center mb-2">
        <h4 className="font-semibold text-center flex-1">Union Store</h4>
        <Button variant="ghost" size="icon" className="uhub-store-action h-7 w-7" onClick={showMainCart} aria-label="View cart" title="View cart">
          <ShoppingCart className="h-4 w-4" />
        </Button>
      </div>
      <div className="space-y-2">
        {mainStoreProducts.length > 0 ? (
          mainStoreProducts.map((p, i) => (
            <div 
              key={p.id || i}
              className="border rounded p-2 text-xs flex items-center gap-2 hover:bg-gray-800 transition cursor-pointer"
              onClick={() => {
                setSelectedProduct(p);
                setProductDetailModalOpen(true);
              }}
            >
              {p.image_url && (
                <ProductQueuedImage
                  src={p.image_url}
                  queue="union"
                  alt={p.name}
                  className="w-8 h-8 rounded object-cover flex-shrink-0"
                />
              )}
              <div className="flex-1 min-w-0">
                <p className="font-semibold truncate">{p.name}</p>
                {p.price && <p className="text-orange-400">${p.price.toFixed(2)}</p>}
              </div>
              {/* 22.045 (Salem B): white +cart, same size as the eye, just left of it */}
              <QuickAddToCartButton product={p} isLoggedIn={Boolean(user)} />
              <Button
                variant="ghost"
                size="icon"
                className="uhub-store-action h-7 w-7 flex-shrink-0"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedProduct(p);
                  setProductDetailModalOpen(true);
                }}
                title="View details"
              >
                <Eye className="h-4 w-4" />
              </Button>
            </div>
          ))
        ) : (
          <div className="flex items-center justify-center gap-2 py-4 text-muted-foreground" role="status" aria-label="Loading Union Store"><Loader2 className="h-4 w-4 animate-spin" />Loading Union Store</div>
        )}
      </div>
    </div>
    {/* 13.056 (Salem GG): ToggleRightCarouselAds (Admin Hub → Site settings) */}
    {siteSettings.rightCarouselAds && <div className="mb-3 overflow-hidden border rounded-md"><FooterPosterCarousel /></div>}
    <div id="MainUhubFeatureV001ForUsersStores" className="border rounded-md p-2 flex flex-col h-full" style={{ backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent' }}>
  <div className="flex justify-between items-center mb-2 sticky top-0 z-10 uhub-users-stores-header" style={{ backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent' }}>
    <div className="flex items-center flex-1">
      <Button variant="outline" size="icon" className="uhub-orange-shine bg-orange-400 hover:bg-orange-500 text-white mr-2" onClick={() => {
        if (!user) {
          alert('You must be logged in to add a product.');
          return;
        }
        setAddProductModalOpen(true)
      }}>
        <Plus className="h-4 w-4" />
      </Button>
      <h4 className="font-semibold text-center flex-1">Users' Stores</h4>
    </div>
    <Button variant="ghost" size="icon" className="uhub-store-action h-7 w-7" onClick={showMainCart} aria-label="View cart" title="View cart">
      <ShoppingCart className="h-4 w-4" />
    </Button>
  </div>
  <div 
    className="flex-1 overflow-y-auto"
    style={{
      maxHeight: '320px',
      scrollbarColor: '#f97316 #1f2937',
      scrollbarWidth: 'thin'
    }}
  >
    <style>{`
      div[style*="maxHeight: 320px"]::-webkit-scrollbar {
        width: 8px;
      }
      div[style*="maxHeight: 320px"]::-webkit-scrollbar-track {
        background: #1f2937;
      }
      div[style*="maxHeight: 320px"]::-webkit-scrollbar-thumb {
        background: #f97316;
        border-radius: 4px;
      }
      div[style*="maxHeight: 320px"]::-webkit-scrollbar-thumb:hover {
        background: #ea580c;
      }
    `}</style>
    {everythingProducts.length > 0 ? (
      <div className="grid grid-cols-2 gap-2">
        {shuffledEverythingProducts.map((product) => (
          <div
            key={product.id}
            className="border rounded-md p-2 relative h-24 group hover:border-orange-400 transition cursor-pointer"
            style={{ background: 'linear-gradient(to bottom, #2a2a2a, #1a1a1a)' }}
          >
            {product.image_url && <ProductQueuedImage src={product.image_url} queue="users" lazy alt="" className="absolute inset-0 h-full w-full object-cover" />}
            {/* Clickable Overlay */}
            <div 
              className="absolute inset-0 bg-black bg-opacity-40 rounded-md cursor-pointer"
              onClick={() => {
                setSelectedProduct(product);
                setProductDetailModalOpen(true);
              }}
            ></div>

            {/* Product Name */}
            <div className="relative z-10 text-xs font-semibold text-white truncate pointer-events-none">
              {product.name}
            </div>

            {/* Price Badge */}
            {product.price && (
              <div className="absolute bottom-1 left-1 z-10 text-xs font-semibold bg-black bg-opacity-60 text-orange-400 px-1 rounded pointer-events-none">
                ${product.price.toFixed(2)}
              </div>
            )}

            {/* 22.045 (Salem B): white +cart, same size as the eye, just left of it (eye = right-1, w-7; this = right-8) */}
            <QuickAddToCartButton product={product} isLoggedIn={Boolean(user)} className="absolute bottom-1 right-8 z-20" />

            {/* Eye Button */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                setSelectedProduct(product);
                setProductDetailModalOpen(true);
              }}
              className="uhub-store-action absolute bottom-1 right-1 z-20 h-7 w-7 inline-flex items-center justify-center rounded transition"
              title="View product details"
            >
              <Eye className="h-3 w-3 text-white" />
            </button>
          </div>
        ))}
      </div>
    ) : (
      <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground" role="status" aria-label="Loading Users' Stores">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading Users' Stores
      </div>
    )}
  </div>
</div>
  </>
)}

            {isUnionPolitic19 && (
              <UnionPoliticCandidates filtersOpen={isPoliticFilterOpen} />
            )}

            {/* 13.058 (Salem G): what you hear, above "Store 15" on the far-right UnionRadio#15 page (it left the middle screen). */}
            {centerRightView.number === 15 && <div className="mb-2" data-far-right-now-playing><NowPlayingBar /></div>}
            {!isUnionSAM20 && !isUnionPolitic19 && (
  <div id="MainUhubFeatureV001ForStoreColumn" className="border rounded-md p-2 flex flex-col h-full" style={{ backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent' }}>
    <div className="flex justify-between items-center mb-2">
      <h4 className="font-semibold text-center flex-1" data-store-section-title>{storeTitle(siteSettings, centerRightView.number)}</h4> {/* 13.058 (Salem H): renamed in Admin Hub → Site settings → Page 2 */}
      <Button variant="ghost" size="icon" className="uhub-store-action h-7 w-7" onClick={showMainCart} aria-label="View cart" title="View cart">
        <ShoppingCart className="h-4 w-4" />
      </Button>
    </div>
    <div className="flex-1 overflow-y-auto space-y-2 mb-4">
      {loadingStoreIds.has(centerRightView.number) || storeProducts[centerRightView.number] === undefined ? (
        <ProductSkeletons layout="rows" count={6} />
      ) : storeProductErrors[centerRightView.number] ? (
        <div className="text-center text-red-400 py-4">
          <p>Products could not be loaded.</p>
          <Button size="sm" variant="outline" onClick={() => loadStoreProducts(centerRightView.id)}>Retry</Button>
        </div>
      ) : (storeProducts[centerRightView.number] && storeProducts[centerRightView.number].length > 0) ? (
        storeProducts[centerRightView.number].map((p, i) => (
          <div 
            key={p.id || i}
            className="border rounded p-2 text-xs flex items-center gap-2 hover:bg-gray-800 transition cursor-pointer"
            onClick={() => {
              setSelectedProduct(p);
              setProductDetailModalOpen(true);
            }}
          >
            {p.image_url && (
              <ProductQueuedImage src={p.image_url} alt={p.name} className="w-8 h-8 rounded object-cover flex-shrink-0" />
            )}
            <div className="flex-1 min-w-0">
              <p className="font-semibold truncate">{p.name}</p>
              {p.price && <p className="text-orange-400">${p.price.toFixed(2)}</p>}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="uhub-store-action h-7 w-7 flex-shrink-0"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedProduct(p);
                setProductDetailModalOpen(true);
              }}
              title="View details"
            >
              <Search className="h-4 w-4" />
            </Button>
            {sellsThroughUnion(p) && <Button /* 22.061: Through-the-Union items only */
              variant="ghost"
              size="icon"
              className="uhub-store-action h-7 w-7 flex-shrink-0"
              onClick={(e) => {
                e.stopPropagation();
                void addToMainCart(p, Boolean(user));
              }}
              aria-label={`Add ${p.name} to cart`}
              title="Add to cart"
            >
              <ShoppingCart className="h-4 w-4" />
            </Button>}
          </div>
        ))
      ) : (
        <div className="text-center text-muted-foreground py-4">No products yet</div>
      )}
    </div>
    <div className="border-t pt-2 mt-auto" style={{ backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent' }}>
      <div className="grid grid-cols-2 gap-1" style={{ backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent' }}>
        {ALL_STORES.slice(1, 31).map((store) => (
          <Button
            key={store.id}
            variant={store.id === centerRightView.id ? "default" : "outline"}
            size="sm"
            onClick={() => setCenterRightView(store)}
            className="uhub-store-selector-button text-xs h-8 text-white border-gray-700 hover:text-black"
            style={{ color: store.id === centerRightView.id ? '#000000' : '#ffffff' }}
            title={store.name}
          >
            #{String(store.number).padStart(2, '0')}
          </Button>
        ))}
      </div>
    </div>
  </div>
)}
        </>
    );
  };

  // 22.047 (Salem C): "When i log out it goes back to broadcastsButtonBeingClicked and acts like an anonymous user is here". Logging out
  // does what the Broadcast button does (UnionNews#14, front section). Nothing about the account changes: a member signed up for UmiMatch
  // stays signed up, and sees their matches again after logging back in.
  const renderBroadcastsAfterLogout = () => null; // only for the one moment before the effect below moves the screen to Broadcasts
  const renderCenterContent = () => {
    switch (centerView) {
        // 22.047 (Salem C): Friends and Settings are members' screens; after Log Out they must never stay on screen (they fall to Broadcasts).
        case 'friends':
            if (!user) return renderBroadcastsAfterLogout();
            return <MainUhubFeatureV001ForFriendsView pendingRequests={pendingFriendRequests} setPendingRequests={setPendingFriendRequests} openWith={friendChatWith} />;
        case 'settings':
            if (!user) return renderBroadcastsAfterLogout();
            return <MainUhubFeatureV001ForSettingsView />;
        case 'broadcasts':
default:
    const currentBroadcast = broadcasts[broadcastView];
    const moveNavigationBelowMemeBox = isMobile && broadcastView === 'UnionNews#14';
    // 13.056 (Salem B): left arrow far left, the title in the middle, extra buttons between the title and the right arrow,
    // which sits at the far right. ~~arrows hugging the title on the left, extras far right~~ (out of date)
    const broadcastNavigation = <div className="uhub-broadcast-navigation mb-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2" data-broadcast-header>
  <div className="flex items-center justify-start">
    <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 p-1 text-white bg-transparent hover:bg-gray-700 hover:text-white" style={{ backgroundColor: 'transparent', color: '#ffffff' }} aria-label="Previous section" onClick={() => {
      const currentIndex = broadcastKeys.indexOf(broadcastView);
      const nextIndex = (currentIndex - 1 + broadcastKeys.length) % broadcastKeys.length;
      if (broadcastKeys[nextIndex] === 'MyBroadcasts') setRadioTab('mine');
      setBroadcastView(broadcastKeys[nextIndex]);
    }}>
      <ChevronLeft />
    </Button>
  </div>
  {/* 13.058 (Salem D.1/D.2, K): UnionRadio#15 + My Broadcasts: the purple controls (only while something plays) left of a title that
      turns like a ticker (title → now playing → episode → broadcast). ~~plain <h3> title~~ (still used for the other sections). */}
  {broadcastView === 'UnionRadio#15' || broadcastView === 'MyBroadcasts'
    ? <div className="flex min-w-0 items-center justify-center gap-1" data-radio-header>
        <RadioControlGroup />
        <h3 className="min-w-0 flex-1 text-center font-bold leading-tight"><RadioHeaderTicker title={currentBroadcast?.title || 'My Broadcasts'} /></h3>
      </div>
    : <h3 className="min-w-0 text-center font-bold leading-tight">{currentBroadcast?.title || 'My Broadcasts'}</h3>}

  {/* Show ALL collapsed section buttons in title bar (between the title and the right arrow) */}
  <div className="flex items-center justify-end gap-1">
    {/* LEFT SECTION (uHome-Hub) COLLAPSE BUTTON */}
    {isLeftSectionCollapsed && !isMobile && (
      <button
        onClick={() => {
          setIsLeftSectionCollapsed(false);
          if (window.innerWidth >= 768) {
            setLeftWidthDesktop(20);
            setCenterWidthDesktop(60);
          } else {
            // On mobile, scroll to top when expanding left section
            const container = document.querySelector('[data-profile-main-container]');
            if (container) {
              container.scrollTop = 0;
            }
          }
        }}
        className="flex items-center gap-1 bg-green-700 hover:bg-green-800 text-white text-xs px-2 py-1 rounded transition"
        title="Restore uHome-Hub"
      >
        <span>💬</span>
      </button>
    )}
    
    {/* RIGHT SECTION (UnionSAM#20) COLLAPSE BUTTON */}
    {isRightSectionCollapsed && !isMobile && (
      <button
        onClick={() => {
          setIsRightSectionCollapsed(false);
          if (window.innerWidth >= 768) {
            setRightWidthDesktop(20);
            setCenterWidthDesktop(60);
          } else {
            // On mobile, scroll to top when expanding right section
            const container = document.querySelector('[data-profile-main-container]');
            if (container) {
              container.scrollTop = 0;
            }
          }
        }}
        className="flex items-center gap-1 bg-green-700 hover:bg-green-800 text-white text-xs px-2 py-1 rounded transition"
        title="Restore UnionSAM#20"
      >
        <span>🛒</span>
      </button>
    )}
    
    {/* BROADCAST INTERNAL COLLAPSE BUTTONS (UnionNews#14 only) */}
    {broadcastView === 'UnionNews#14' && (
      <>
        {isBroadcastCarouselCollapsed && (
  <button 
    onClick={() => {
      setIsBroadcastCarouselCollapsed(false);
      setBroadcastRightWidth(67);
      setBroadcastLeftWidth(33);
      setBroadcastCarouselImageCount(3);
    }}
    className="flex items-center gap-1 bg-green-700 hover:bg-green-800 text-white text-xs px-2 py-1 rounded transition"
    title="Restore carousel"
  >
    📸
  </button>
)}
{isBroadcastLeftCollapsed && (
  <button 
    onClick={() => {
      // CRITICAL: Use setTimeout to ensure state updates BEFORE re-rendering memebox
      setIsBroadcastLeftCollapsed(false);
      setBroadcastLeftWidth(33);
      setBroadcastRightWidth(67);
      setBroadcastCarouselImageCount(3);
      
      // Wait for state to update, then unmount and re-render
      setTimeout(() => {
        unmountTheMemeBox(); // Clean up first
        setTimeout(() => {
          renderTheMemeBox(broadcasts['UnionNews#14']); // Then render fresh
        }, 100);
      }, 50);
    }}
    className="flex items-center gap-1 bg-green-700 hover:bg-green-800 text-white text-xs px-2 py-1 rounded transition"
    title="Restore left content"
  >
    🎁
  </button>
)}
      </>
    )}
    <Button variant="ghost" size="icon" className="ml-1 h-7 w-7 shrink-0 p-1 text-white bg-transparent hover:bg-gray-700 hover:text-white" style={{ backgroundColor: 'transparent', color: '#ffffff' }} aria-label="Next section" onClick={() => {
      const currentIndex = broadcastKeys.indexOf(broadcastView);
      const nextIndex = (currentIndex + 1) % broadcastKeys.length;
      if (broadcastKeys[nextIndex] === 'MyBroadcasts') setRadioTab('mine');
      setBroadcastView(broadcastKeys[nextIndex]);
    }}>
      <ChevronRight />
    </Button>
  </div>
</div>;
return (
  <>
    {!moveNavigationBelowMemeBox && broadcastNavigation}
    {isMobile && MOBILE_MEMEBOX_REPLACEMENT_VIEWS.includes(broadcastView) && (
      <div className="mb-2 flex justify-end">
        <Button type="button" variant="outline" size="icon" className="uhub-mobile-memebox-return" aria-label="Close &amp; back to MemeBox" title="Close &amp; back to MemeBox" onClick={() => {
          setAreFeatureIconsActive(prev => ({ ...prev, heart: false, palm: false, lion: false }));
          setBroadcastView('UnionNews#14');
        }}><X className="h-4 w-4" /></Button>
      </div>
    )}
    {/* 13.056 (Salem E): My Broadcasts is UnionRadio's own tab now (what you aired + the upload form). */}
    {broadcastView === 'MyBroadcasts' ? 
      <React.Suspense fallback={<div className="uhub-skeleton h-full min-h-[50vh] w-full rounded-md" role="status" aria-label="Loading My Broadcasts" />}><LazyUnionRadioView initialTab="mine" /></React.Suspense>
      : (currentBroadcast ? <BroadcastView 
  broadcast={currentBroadcast} 
  user={user}
  broadcastView={broadcastView}
  unionNews14Images={unionNews14Images}
  setUnionNews14Images={setUnionNews14Images}
  onOpenAdminHub={() => setIsAdminHubOpen(true)}
  onExitUmiMatch={() => { setAreFeatureIconsActive(prev => ({ ...prev, heart: false })); setBroadcastView('UnionNews#14'); }}
  onOpenMyBroadcasts={() => openRadio('mine')}
  radioTab={radioTab}
  onOpenRadio={openRadio}
  onImageZoom={(imageUrl: string, title: string, items: BroadcastItem[], currentIndex: number) => {
    console.log('[PROFILE MODAL] Broadcast carousel image zoom:', title, 'Index:', currentIndex);
    setBroadcastZoomState({
      isOpen: true,
      imageUrl,
      title,
      items,
      currentIndex,
    });
  }}
  broadcastDividerDragging={broadcastDividerDragging}
  setBroadcastDividerDragging={setBroadcastDividerDragging}
  broadcastLeftWidth={broadcastLeftWidth}
  setBroadcastLeftWidth={setBroadcastLeftWidth}
  broadcastRightWidth={broadcastRightWidth}
  setBroadcastRightWidth={setBroadcastRightWidth}
  broadcastCarouselImageCount={broadcastCarouselImageCount}
  setBroadcastCarouselImageCount={setBroadcastCarouselImageCount}
  isBroadcastLeftCollapsed={isBroadcastLeftCollapsed}
  setIsBroadcastLeftCollapsed={setIsBroadcastLeftCollapsed}
  isBroadcastCarouselCollapsed={isBroadcastCarouselCollapsed}
  setIsBroadcastCarouselCollapsed={setIsBroadcastCarouselCollapsed}
  mobileWorldFeedDraft={mobileWorldFeedDraft}
  setMobileWorldFeedDraft={setMobileWorldFeedDraft}
  bottomNavigation={moveNavigationBelowMemeBox ? broadcastNavigation : null}
/> : <p>Broadcast not found.</p>)
    }
  </>
);

    }
  };

  // Quest 25 (2026-12-12): the Snake game moved to ./SnakeGame.tsx with all its state, so its 150 ms game tick no longer
  // redraws the whole hub; it mounts only while open, so closing it resets the game (as before).
  const closeSnakeGame = useCallback(() => {
    setIsSnakeModalOpen(false);
    setIsButton18Active(false);
  }, []);

  const handleTopLeftButtonClick = (view: string) => {
    if (!user) {
      alert("You must be logged in to use this feature.");
      return;
    }
    setCenterView(view);
    setMobileSection('front');
  };

  // 13.056: always opens UnionRadio#15 (On Air). ~~toggled between UnionRadio#15 and the old My Broadcasts form~~ (out of date:
  // My Broadcasts is a UnionRadio tab now).
  const handleMicrophoneButtonClick = () => openRadio('air');
  const isRadioOpen = centerView === 'broadcasts' && (broadcastView === 'UnionRadio#15' || broadcastView === 'MyBroadcasts');

  const handleProfileImageClick = () => {
  if (!user) {
    onClose();
    onOpenAuthModal('login');
  } else {
    // For own profile, show own profile modal
    setSelectedFriendForModal({
      id: user.id,
      username: user.username,
      profile_image_url: user.profile_image_url,
      cover_photo_url: user.cover_photo_url || null,
    });
    setIsFriendProfileModalOpen(true);
  }
};

const handleEditProfileImageClick = (e: React.MouseEvent) => {
  e.stopPropagation();
  if (!user) {
    alert('You must be logged in to edit your profile.');
    return;
  }
  setPhotoEditorPurpose('profile');
};

  const itemsPerPage = 6;
  const socialLinkPagesLeft = Array.from({ length: Math.ceil(socialLinksLeft.length / itemsPerPage) }, (_, i) => socialLinksLeft.slice(i * itemsPerPage, (i + 1) * itemsPerPage));
  const socialLinkPagesRight = Array.from({ length: Math.ceil(socialLinksRight.length / itemsPerPage) }, (_, i) => socialLinksRight.slice(i * itemsPerPage, (i + 1) * itemsPerPage));

  const handleSocialNavLeft = (dir: 'left' | 'right') => {
    setSocialPageLeft(prev => {
      const newPage = prev + (dir === 'right' ? 1 : -1);
      if (newPage < 0) return socialLinkPagesLeft.length - 1;
      if (newPage >= socialLinkPagesLeft.length) return 0;
      return newPage;
    });
  };
  
  const handleSocialNavRight = (dir: 'left' | 'right') => {
    setSocialPageRight(prev => {
      const newPage = prev + (dir === 'right' ? 1 : -1);
      if (newPage < 0) return socialLinkPagesRight.length - 1;
      if (newPage >= socialLinkPagesRight.length) return 0;
      return newPage;
    });
  };

  useEffect(() => {
    setSocialPageLeft(0);
    setSocialPageRight(0);
  }, [isMobile]);

  // The bottom promo's rotation and arrows moved into BottomPromoCarousel (final lag batch, 2026-12-12).

  // Helper function to shuffle array (randomize products)
const getRandomizedProducts = (products: Product[]): Product[] => {
  const shuffled = [...products];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

  // 13.041: what each button does is in ../custom-buttons/custom-button-actions.ts.
  const activateCustomButton = (buttonNumber: number | string, page = customizableButtonPage) => runCustomButton(buttonNumber, page, {
    user, aboutEnabled: aboutPage.page.enabled, termsEnabled: termsPage.page.enabled, areFeatureIconsActive,
    setCustomizableButtonPage: customButtonPager.goTo, // W.011: the page buttons scroll there themselves (~~setCustomizableButtonPage~~)
    handleTopLeftButtonClick, setIsButton18Active, setIsSnakeModalOpen, setOpenSitePage,
    setAreProfileSurfacesOpaque, setAreFeatureIconsActive, setMobileSection, setCenterView, setBroadcastView, setIsQuadrantsModalOpen,
    openRadio, // 13.059 (Salem B.2.6): button 15
    openWaterfall: () => setIsWaterfallOpen(true), // README-UnionWaterfall11.md (v5.01.02): button 20 on page 2 = TheWaterfallButton
    openGardenBux: () => setIsGardenBuxOpen(true), // 22.041 (button 14; 22.042: everyone once open)
    closeHub: onClose, // 22.071 (Salem): button 25 closes the uHub and opens umiRO
  });
  // 22.042: ask whether the Million-Pixel switch is on as the hub opens, so the palm tree / bee (and banners to them) work on the first tap.
  useEffect(() => { if (isOpen) { featuresOpenNow(); void refreshFeaturesOpen(); } }, [isOpen]);
  const activateBannerButtonRef = useRef<(number: number) => void>(() => undefined);
  const activateBannerButton = (number: number) => {
    if (!Number.isInteger(number) || number < 1 || number > 10000) {
      console.error('[CAROUSELS] Invalid associated button:', number);
      return;
    }
    activateCustomButton(number, pageOfButton(number));
    if (isMobile) window.requestAnimationFrame(() => {
      const center = document.getElementById('MainUhubFeatureV001ForMyProfileSettingsCenterSection');
      const container = mobileContentRef.current;
      if (center && container) container.scrollTop += center.getBoundingClientRect().top - container.getBoundingClientRect().top;
    });
  };
  activateBannerButtonRef.current = activateBannerButton;
  // 22.047 (Salem C): after Log Out, go where the Broadcast button goes, as an anonymous visitor.
  const wasLoggedInRef = useRef(Boolean(user));
  useEffect(() => {
    const was = wasLoggedInRef.current;
    wasLoggedInRef.current = Boolean(user);
    if (!was || user) return;
    setShowLogout(false);
    setAreFeatureIconsActive(prev => ({ ...prev, heart: false, lion: false, microphone: false }));
    setCenterView('broadcasts');
    setMobileSection('front');
    setBroadcastView('UnionNews#14');
  }, [user]);
  // 22.047 (Salem B): Million-Pixel#23's Option 2 presses the bee (button 14) through here, exactly like the grid does.
  const activateCustomButtonRef = useRef(activateCustomButton);
  activateCustomButtonRef.current = activateCustomButton;
  useEffect(() => {
    const press = (event: Event) => {
      const detail = (event as CustomEvent<PressButtonDetail>).detail;
      if (mayPressFromElsewhere(detail)) activateCustomButtonRef.current(detail.number, detail.page);
    };
    window.addEventListener(PRESS_BUTTON_EVENT, press);
    return () => window.removeEventListener(PRESS_BUTTON_EVENT, press);
  }, []);

  if (!isOpen) return null;

  // Quest 46: the 16-button grid, drawn by CustomButtonGridHost (../custom-buttons/CustomButtonGrid.tsx) for the page being
  // scrolled to.
  customButtonPager.renderRef.current = (page: number) => (
    <CustomButtonGrid page={page} user={user} hasFriendRequests={pendingFriendRequests.length > 0} isButton18Active={isButton18Active}
      areFeatureIconsActive={areFeatureIconsActive} areProfileSurfacesOpaque={areProfileSurfacesOpaque}
      aboutEnabled={aboutPage.page.enabled} termsEnabled={termsPage.page.enabled}
      onTopLeft={handleTopLeftButtonClick} onActivate={slot => activateCustomButton(slot, page) /* W.011 (README-UnionWaterfall11.md): the page on screen, ~~the hub's page~~ */} />
  );

  return (
    <>
      <div data-mobile-section={mobileSection} data-mobile-trial="branchExpansion001" className={`uhub-dashboard ${areProfileSurfacesOpaque ? 'uhub-profile-surfaces' : 'uhub-profile-surfaces uhub-transparent-mode'} text-foreground w-full h-full flex flex-col relative`} style={{ backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent' }}>
        {unreadStatusError && <p role="alert" className="border-b border-red-700 bg-black px-4 py-2 pr-14 text-sm text-red-400">{unreadStatusError} Message indicators may be out of date.</p>}
        <Button variant="ghost" size="icon" className="hidden md:flex absolute top-4 right-4 z-50 h-8 w-8 p-1 text-white hover:bg-gray-700 hover:text-white" style={{ backgroundColor: 'transparent', color: '#ffffff', border: '0', boxShadow: 'none' }} onClick={onClose}>
          <X className="h-5 w-5" />
          <span className="sr-only">Close</span>
        </Button>
        {isMobile && (
          <header className="uhub-mobile-identity">
            <div className="uhub-mobile-account-row">
              {/* Salem (2026-12-28, MiniPatchOneMore D): ~~the round Home button (profile picture) here~~: the umiRO double swords, like
                  button 25. Home moved to the bottom-left slot, where it takes turns with Front Page (E, F). Phones only. */}
              <button type="button" onClick={() => openUmiroFromHub(onClose)} aria-label="Play umiRO" title="Play umiRO" className="uhub-mobile-avatar-button uhub-mobile-umiro-button" data-umiro-button="mobile-top">
                <span className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-amber-400 bg-black"><Swords className="h-7 w-7" color="#fbbf24" aria-hidden /></span>
              </button>
              <button type="button" className="uhub-mobile-brand" aria-label="Uminion Union - About Us" onClick={() => setMobileAboutOpen(true)}>Uminion Union</button>
              {user ? <div className="uhub-mobile-username truncate text-xs text-gray-200">{user.username}</div> : <div className="uhub-mobile-inline-auth">
                  <Button type="button" size="sm" onClick={() => onOpenAuthModal('login')}>Log In</Button>
                  <Button type="button" size="sm" className="uhub-orange-shine bg-orange-400 text-black hover:bg-orange-500" onClick={() => onOpenAuthModal('signup')}>Sign Up</Button>
                </div>}
              {/* 13.056 (Salem A): ~~SiteWideMuteButton~~ (out of date): the unmute that plays what is live, with "ON AIR" beside it. */}
              {/* 22.029 (Salem's white circle): the big platinum record button (Share-A-Thought, "front page button version"). To move it, move this ONE line. */}
              <div className="uhub-mobile-thought-slot"><FrontPageThoughtButton onNeedLogin={() => onOpenAuthModal('login')} /></div>
              <div className="uhub-mobile-sound"><OnAirChip /><RadioUnmuteButton onFirstUnmute={() => openRadio('air')} onPlay={showRadioStore} /></div>
              {user && <div className="uhub-mobile-login-status"><AccountStatusButton showLogout={showLogout} onClick={() => { if (showLogout) void logout(); else setShowLogout(true); }} /></div>}
            </div>
            {user && <div className="uhub-mobile-account-actions">
              {user ? <>
                <Button type="button" variant="outline" size="sm" onClick={() => setPhotoEditorPurpose('profile')}>Edit picture</Button>
                <Button type="button" variant="outline" size="sm" onClick={() => setPhotoEditorPurpose('cover')}>Change cover</Button>
              </> : null}
            </div>}
            <nav className="uhub-mobile-primary-actions" aria-label="Mobile shortcuts">
              <Button type="button" variant="outline" disabled={!user} onClick={() => setIsHomeModalOpen(true)}><Home /><span>Profile</span></Button>
              <Button type="button" variant="outline" aria-current={mobileSection === 'hub' ? 'page' : undefined} onClick={() => setMobileSection('hub')}><MessageSquare /><span>uHome-Hub</span>{unreadChatrooms.size > 0 && <span className="uhub-mobile-unread" aria-label="Unread chats" />}</Button>
              {/* 13.056 (Salem I): gold on phones too; platinum while UnionRadio is open (same as desktop). */}
              <Button type="button" variant="outline" className={`uhub-radio-top-button ${isRadioOpen ? 'uhub-radio-platinum' : 'uhub-radio-gold'}`} aria-pressed={isRadioOpen} onClick={handleMicrophoneButtonClick} data-mobile-radio-button><Radio /><span>UnionRadio</span></Button>
              {showTopAnvilFeature && !hasNoUmiMatch(user) /* 22.039 (Salem): uA (user id 10) never sees the UmiMatch button */
                ? <Button id="uhub-mobile-coming-soon-top" type="button" variant="outline" title="UmiMatch" style={{ backgroundColor: '#dc2626', borderColor: '#dc2626', color: '#ffffff' }} onClick={() => activateBannerButton(3)}><Heart fill="currentColor" /><span>UmiMatch</span></Button>
                : <Button id="uhub-mobile-coming-soon-top" type="button" variant="outline" disabled><Anvil /><span>Coming Soon</span></Button>}
              <Button type="button" variant="outline" aria-current={mobileSection === 'features' ? 'page' : undefined} onClick={() => setMobileSection('features')}><img src="/uhub/dist/mobile-custom-buttons-logo.png" alt="" className="uhub-custom-buttons-logo exclude-zoom" /><span>10,000</span></Button>
            </nav>
            <div className="uhub-mobile-cover">
              <CoverImageRotator userCoverUrl={user?.cover_photo_url || null} opacity={1} fallbackToDefault onButtonClick={activateBannerButton} appendedItems={mobileTopBannerItems} frozen={!siteSettings.advertiseUpTopMobile} /> {/* 13.058 (Salem E): phones' own switch + own extra banners; ~~frozen={!siteSettings.advertiseUpTop}~~ (desktop switch, out of date here) */}
            </div>
          </header>
        )}
         {/* Top Section */}
         {/* 13.056 (Salem F): Advertise-upTop off (Admin Hub → Site settings) = this whole top half as tall, cover banner still. */}
         <div className={`uhub-dashboard-header md:flex md:flex-row hidden md:p-4 md:border-b md:gap-2${siteSettings.advertiseUpTop ? '' : ' uhub-top-compact'}`} data-top-compact={siteSettings.advertiseUpTop ? undefined : 'true'} style={{ backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent' }}>
           <div className="uhub-mobile-more-intro md:hidden">
             <h2 className="text-xl font-bold">Your 10,000 Customizable-Buttons:</h2>
             <a href={broadcasts['UnionNews#14'].website} target="_blank" rel="noopener noreferrer" className="text-sm text-orange-400 underline">Learn how to code (in less than 5min) for Free—over at our GitHub here</a>
             <div className="uhub-mobile-page-controls">
               <Button type="button" variant="outline" size="icon" aria-label="Previous feature page" disabled={customizableButtonPage === 1} onClick={() => customButtonPager.step(-1)}><ChevronLeft className="h-5 w-5" /></Button>
               <label>Page <input aria-label="Feature page" type="number" inputMode="numeric" min={1} max={715} value={customizableButtonPage} onChange={event => { const page = Number(event.target.value); if (Number.isInteger(page) && page >= 1 && page <= 715) setCustomizableButtonPage(page); }} /> of 715</label>
               <Button type="button" variant="outline" size="icon" aria-label="Next feature page" disabled={customizableButtonPage === 715} onClick={() => customButtonPager.step(1)}><ChevronRight className="h-5 w-5" /></Button>
             </div>
           </div>
           <div id="MainUhubFeatureV001ForMyProfileSettingsTopLeftSection" className={`md:w-1/5 grid grid-cols-4 md:grid-cols-2 grid-rows-1 gap-2 md:pr-4 ${canAdminHub ? 'uhub-top-left-admin md:grid-rows-3 md:gap-1' : 'md:grid-rows-2'}`} style={{ backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent' }}>
             <Button variant="outline" className="flex flex-col h-full items-center justify-center text-xs text-white bg-transparent border-gray-700 hover:bg-gray-700 hover:text-white" style={{ color: '#ffffff', backgroundColor: 'transparent' }} title="Broadcast: UnionNews#14" data-top-broadcast-button onClick={() => {
               // 13.056 (Salem A): opens UnionNews#14 (it only switched to the broadcasts area, so UnionRadio stayed open), and
               // brings the normal UnionNews look back for 1 hour even while something is live (the takeover rests).
               setAreFeatureIconsActive(prev => ({ ...prev, heart: false, lion: false, microphone: false }));
               setCenterView('broadcasts');
               setMobileSection('front');
               setBroadcastView('UnionNews#14');
               snoozeTakeover();
             }}><Megaphone className="h-4 w-4 mb-1" /> Broadcast</Button>
             <Button variant="outline" className="flex flex-col h-full items-center justify-center text-xs text-white bg-transparent border-gray-700 hover:bg-gray-700 hover:text-white" style={{ color: '#ffffff', backgroundColor: 'transparent' }} title="HikingToAllStores" onClick={() => setIsQuadrantsModalOpen(true)}>
               <Mountain className="h-4 w-4 mb-1" /> Stores
             </Button>
             {/* 13.056 (Salem): bright gold with a moving shine (bottom-left → top-right); bright platinum while UnionRadio is open. */}
             <Button variant="outline" className={`uhub-radio-top-button ${isRadioOpen ? 'uhub-radio-platinum' : 'uhub-radio-gold'} flex flex-col h-full items-center justify-center text-xs`} onClick={handleMicrophoneButtonClick} title="UnionRadio#15" aria-label="UnionRadio" aria-pressed={isRadioOpen} data-top-radio-button>
               <span className="text-2xl leading-none">{isRadioOpen ? '✌︎' : '🎙'}</span>
               <span className="text-xs leading-none">UnionRadio</span>
             </Button>
             <Button variant="outline" className="flex flex-col h-full items-center justify-center text-xs text-white bg-transparent border-gray-700 hover:bg-gray-700 hover:text-white" style={{ color: '#ffffff', backgroundColor: 'transparent' }} title="Home" onClick={() => {
               if (!user) {
                 alert("You must be logged in to use this feature.");
                 return;
               }
               setIsHomeModalOpen(true);
             }} disabled={!user}><Home className="h-4 w-4 mb-1" /> Home</Button>
             {canAdminHub && <>{/* 22.034: ~~isAdmin~~ (top admin only) */}
               <AdminHubButton className="flex h-full min-h-0 flex-col gap-0 px-1 py-0 text-xs" onClick={() => setIsAdminHubOpen(true)} />
               {/* 13.042 round 2 (Salem): the TrafficButton took the old "Admin Coming Soon" slot. */}
               {canTraffic && <TrafficButton onClick={() => setIsTrafficOpen(true)} />}
             </>}
           </div>
           <div id="MainUhubFeatureV001ForMyProfileSettingsTopMiddleSection" className="md:w-2/5 h-32 md:h-40 bg-cover bg-center rounded-md relative overflow-hidden" style={{ backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent', backgroundImage: 'none' }}>
             {!isMobile && <CoverImageRotator userCoverUrl={user?.cover_photo_url || null} opacity={areProfileSurfacesOpaque ? 1 : 0.5} onButtonClick={activateBannerButton} frozen={!siteSettings.advertiseUpTop} />}
             {user && <Button className="absolute bottom-2 right-2" size="sm" onClick={() => setPhotoEditorPurpose('cover')}>Change Cover</Button>}
           </div>

            {/* 8-Button Grid - SMALLER BUTTONS - HIDDEN ON MOBILE */}
<div className="uhub-feature-pages hidden md:flex md:w-1/4 justify-center items-center md:pl-4" style={{ backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent' }}>
  {/* Salem (2026-12-28, MiniPatchOneMore G, computers): a big umiRO double sword (the umiRO window's own logo, top left) in the space
      left of the buttons; pressing it closes the uHub and opens the umiRO window, like button 25. */}
  <button type="button" onClick={() => openUmiroFromHub(onClose)} title="Play umiRO" aria-label="Play umiRO" className="uhub-desktop-umiro-button mr-3 flex shrink-0 items-center justify-center rounded-xl border-2 border-amber-400 bg-black p-3 transition hover:scale-105 hover:border-amber-300" data-umiro-button="desktop-big">
    <Swords className="h-20 w-20" color="#fbbf24" aria-hidden />
  </button>
  <CustomButtonPagesPanel pager={customButtonPager} />
</div>

          {/* Avatar (this is apparently how to modify avatar for users default image(? and then some? or thats it?) EXTRA EXTRA QUEST Do i want to remove avatar fallback)*/}
<div id="MainUhubFeatureV001ForMyProfileSettingsTopRightSection" className="md:w-1/5 flex justify-center md:justify-end items-start md:pl-4 relative" style={{ backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent' }}>
  {/* 13.056 (Salem A): the site-wide unmute, top-left of the avatar area (opposite the X). It plays what is live. */}
  {/* ~~{!isMobile && <div className="absolute left-2 top-0 z-10" data-unmute-corner>…</div>}~~ (out of date, 22.059: on wide screens
      left-2 of this section drifted far left of the avatar; the button now sits on the avatar's own top-left corner, below) */}
  <div className="relative" data-avatar-corner-anchor>
  {/* 22.059 (Salem, desktop only): the unmute on the avatar's top-left corner, opposite the X. Outside the avatar's click area. */}
  {!isMobile && <div className="absolute left-0 top-0 z-10 -translate-x-1/2" data-unmute-corner><RadioUnmuteButton onFirstUnmute={() => openRadio('air')} onPlay={showRadioStore} /></div>}
  <div onClick={handleProfileImageClick} className="cursor-pointer relative group">
    <Avatar className="h-24 w-24 md:h-32 md:w-32 border-2 border-orange-400 group-hover:border-orange-600 transition">
      <AvatarImage
        src={user?.profile_image_url || "/defaultUminionUassets/defaultUminionUbadge.webp"}
        alt="Profile"
        className="object-contain"
        style={{ opacity: areProfileSurfacesOpaque ? 1 : 0.5 }}
        queuePriority={IMAGE_LOAD_PRIORITY.critical}
      />
      <AvatarFallback>U</AvatarFallback>
    </Avatar>
    {user && (
      <button 
        onClick={handleEditProfileImageClick}
        className="uhub-orange-shine absolute bottom-1 right-1 bg-orange-400 hover:bg-orange-500 text-white rounded-full p-2 transition shadow-lg"
        title="Edit profile picture"
      >
        <Pencil className="h-4 w-4" />
      </button>
    )}
  </div>
  </div>{/* 22.059: end of data-avatar-corner-anchor */}
    <div className="absolute bottom-0 right-0 flex items-center gap-2">
      {user ? <AccountStatusButton showLogout={showLogout} onClick={() => { if (showLogout) void logout(); else setShowLogout(true); }} /> : <div className="flex gap-1"><Button size="sm" className="h-7 text-xs" onClick={() => onOpenAuthModal('login')}>Log In</Button><Button size="sm" className="uhub-orange-shine h-7 text-xs bg-orange-400 hover:bg-orange-500 text-black" onClick={() => onOpenAuthModal('signup')}>Sign Up</Button></div>}
  </div>
</div>
         </div>

  {isMobile && (
    <nav className="uhub-mobile-navigation" aria-label="Mobile sections">
      {/* Salem (2026-12-28, MiniPatchOneMore E, F): Front Page and Home take turns here, on their own time (MOBILE_BOTTOM_LEFT_ROTATE_MS). */}
      {bottomLeftEntry === 0
        ? <button id="uhub-mobile-bottom-left" type="button" aria-current={mobileSection === 'front' ? 'page' : undefined} onClick={() => { setMobileSection('front'); setCenterView('broadcasts'); setBroadcastView('UnionNews#14'); }}><Megaphone /><span>Front Page</span></button>
        : <button id="uhub-mobile-bottom-left" type="button" onClick={handleProfileImageClick} aria-label={user ? 'Home: open my profile' : 'Home: log in to your account'} data-mobile-home>
            <Avatar className="h-5 w-5 border border-orange-400"><AvatarImage src={user?.profile_image_url || '/defaultUminionUassets/defaultUminionUbadge.webp'} alt="" className="object-contain" /><AvatarFallback>U</AvatarFallback></Avatar><span>Home</span>
          </button>}
      <button type="button" aria-current={mobileSection === 'stores' ? 'page' : undefined} onClick={() => setMobileSection('stores')}><ShoppingCart /><span>Stores</span></button>
      {/* README-UnionWaterfall11.md (V5.01.01): ~~showBottomAnvilFeature ? Find a Pantry : Coming Soon~~ (two-step, out of date) → three-step rotation. */}
      {bottomSlot === 'pantry'
        ? <button id="uhub-mobile-coming-soon-footer" type="button" title="Find a Pantry" style={{ backgroundColor: '#2563eb', borderColor: '#2563eb', color: '#ffffff' }} onClick={() => activateBannerButton(5)}><span className="uhub-mobile-lion-icon" aria-hidden="true">𓃮</span><span>Find a Pantry</span></button>
        : bottomSlot === 'waterfall'
        ? <button id="uhub-mobile-coming-soon-footer" type="button" title="TheWaterfallButton: UnionWaterfall#11 job board" className="uhub-waterfall-footer-button" onClick={() => setIsWaterfallOpen(true)} data-mobile-waterfall><UDollarLogo size={26} /><span className="uhub-waterfall-text">Find Work</span></button>
        : <button id="uhub-mobile-coming-soon-footer" type="button" disabled><Anvil /><span>Coming Soon</span></button>}
      <button type="button" aria-current={mobileSection === 'more' ? 'page' : undefined} onClick={() => setMobileSection('more')}><MoreHorizontal /><span>More</span></button>
      {/* 13.056 (Salem J): top admins (like user id 1) get the Admin Hub on phones too, right of More. Members never see it. */}
      {canAdminHub && <button type="button" className="uhub-mobile-admin-button" aria-current={isAdminHubOpen ? 'page' : undefined} onClick={() => setIsAdminHubOpen(true)} data-mobile-admin-hub><Shield /><span>Admin</span></button>}
      {/* 13.058 (Salem CC): the Traffic window itself on phones too (top admins only), right of Admin. */}
      {canTraffic && <button type="button" className="uhub-mobile-traffic-button" aria-current={isTrafficOpen ? 'page' : undefined} onClick={() => { setIsAdminHubOpen(false); setIsTrafficOpen(true); }} data-mobile-traffic><Activity /><span>Traffic</span></button>}
    </nav>
  )}

        {/* Center Section */}
  <div ref={mobileContentRef} className="uhub-dashboard-main flex-grow flex overflow-hidden" data-profile-main-container style={{ display: isMobile && mobileSection === 'features' ? 'none' : 'flex', flexDirection: isMobile ? 'column' : 'row', backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent' }}>
  {isMobile && mobileSection === 'more' && <div className="uhub-mobile-more-menu">
    <h2 className="text-xl font-bold">More</h2>
  </div>}
  {/* LEFT SECTION - ONLY SHOW IF NOT COLLAPSED */}
  {(isMobile ? mobileSection === 'hub' : !isLeftSectionCollapsed) && (
    <>
      <div id="MainUhubFeatureV001ForMyProfileSettingsCenterLeftSection" className="md:border-r overflow-y-auto p-2 md:p-4 text-white" style={{ width: isMobile ? '100%' : `${leftWidthDesktop}%`, backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent' }}>
        <RotatingUnionEventCard />
        <h3 className="text-center font-bold mb-2 md:mb-4 text-xs md:text-base">uHome-Hub:</h3>
        <div className="grid grid-cols-2 gap-1 md:gap-2">
          {MainUhubFeatureV001ForUHomeHubButtons.map(num => {
            const hubButton = uHomeHubButtonSettings.find(button => button.number === num);
            const hubLabel = `#${String(num).padStart(2, '0')}`;
            const hubTitle = hubButton?.title?.trim() || '';
            return (
              <div key={num} className="relative">
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="md:h-auto h-6 text-xs w-full text-white border-gray-700 hover:bg-gray-700 hover:text-white"
                  style={{
                    color: '#ffffff',
                    backgroundColor: 'transparent',
                    borderColor: '#374151',
                    boxShadow: 'none',
                    ...(hubButton?.image_url ? { backgroundImage: `url("${hubButton.image_url}")`, backgroundSize: 'cover', backgroundPosition: 'center', textShadow: '0 1px 3px #000' } : {}),
                  }}
                  title={hubTitle ? `${hubLabel} ${hubTitle}` : undefined}
                  data-uhome-hub-button={num}
                  onClick={() => handleUHomeHubClick(num)}
                >
                  <span className="truncate">{hubTitle || hubLabel}</span>
                </Button>
                
                {/* Green unread message badge */}
                {unreadChatrooms.has(num) && (
                  <div className="absolute top-0 right-0 w-3 h-3 bg-green-500 rounded-full border border-green-600 z-10"></div>
                )}
              </div>
            );
          })}
        </div>
        {/* 13.056 (Salem GG): ToggleLeftCarouselAds (Admin Hub → Site settings) */}
        {!isMobile && siteSettings.leftCarouselAds && <div className="mt-4"><HeaderProductCarousel /></div>}
      </div>
      
      {/* LEFT DIVIDER - ONLY SHOW IF LEFT NOT COLLAPSED (DESKTOP ONLY) */}
{!isMobile && (
  <div
    className="w-1 bg-gray-500 hover:bg-orange-400 cursor-col-resize transition-colors active:bg-orange-400"
    onMouseDown={() => setLeftDividerDragging(true)}
    onTouchStart={() => setLeftDividerDragging(true)}
  />
)}
    </>
  )}

  {/* CENTER SECTION is it this one? */}
  <div id="MainUhubFeatureV001ForMyProfileSettingsCenterSection" className="p-2 md:p-4 overflow-y-auto text-white" style={{ 
    width: isMobile ? '100%' : `${centerWidthDesktop}%`,
    display: isMobile && mobileSection !== 'front' ? 'none' : 'flex',
    flexDirection: 'column',
    backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent'
  }}>
    {isDesktopCartOpen
      ? <MainCartView isLoggedIn={Boolean(user)} onClose={closeMainCart} closeLabel="Close cart and return to the MemeBox" onViewProduct={(product) => { setSelectedProduct(product); setProductDetailModalOpen(true); }} />
      : renderCenterContent()}
  </div>

  {/* RIGHT DIVIDER - ONLY SHOW IF RIGHT NOT COLLAPSED */}
{!isRightSectionCollapsed && !isMobile && (
  <div
    className="w-1 bg-gray-500 hover:bg-orange-400 cursor-col-resize transition-colors active:bg-orange-400"
    onMouseDown={() => setRightDividerDragging(true)}
    onTouchStart={() => setRightDividerDragging(true)}
  />
)}

  {/* RIGHT SECTION - ONLY SHOW IF NOT COLLAPSED */}
  {(isMobile ? mobileSection === 'stores' : !isRightSectionCollapsed) && (
    <div id="MainUhubFeatureV001ForMyProfileSettingsCenterRightSection" className="md:border-l overflow-y-auto p-2 md:p-4 text-white" style={{ 
      width: isMobile ? '100%' : `${rightWidthDesktop}%`,
      borderTop: isMobile ? '1px solid #374151' : 'none',
      backgroundColor: areProfileSurfacesOpaque ? '#000000' : 'transparent'
    }}>
      {isMobile && <div className="uhub-mobile-store-actions">
        <h2 className="text-xl font-bold">Stores</h2>
        <Button type="button" variant="outline" onClick={() => setIsQuadrantsModalOpen(true)}><Mountain className="mr-2 h-4 w-4" />Browse All Stores</Button>
      </div>}
      {isMobile && siteSettings.leftCarouselAds && <div className="uhub-mobile-stores-carousel mb-4"><HeaderProductCarousel /></div>}
      <div className="flex items-center justify-center mb-2 md:mb-4 bg-black uhub-right-store-header">
        <Button variant="ghost" size="icon" className="h-7 w-7 md:h-8 md:w-8 shrink-0 p-1 text-white bg-transparent hover:bg-gray-700 hover:text-white" style={{ backgroundColor: 'transparent', color: '#ffffff' }} onClick={() => navigateCenterRight('left')}><ChevronLeft className="h-4 w-4" /></Button>
        {/* 13.056 (Salem F): long names (UnionArchive&Education#17) wrap onto lines instead of running out of the column. */}
        <h3 className="uhub-store-title min-w-0 flex-1 text-center font-bold mx-1 md:mx-2 text-xs md:text-base text-white leading-tight" title={centerRightView.displayName}>{centerRightView.displayName.replace(/&/g, '&\u200b').replace(/([a-z])([A-Z])/g, '$1\u200b$2').replace(/#/g, '\u200b#')}</h3>
        <Button variant="ghost" size="icon" className="h-7 w-7 md:h-8 md:w-8 shrink-0 p-1 text-white bg-transparent hover:bg-gray-700 hover:text-white" style={{ backgroundColor: 'transparent', color: '#ffffff' }} onClick={() => navigateCenterRight('right')}><ChevronRight className="h-4 w-4" /></Button>
        {/* OUT OF DATE, COMMENTED OUT (README 13.058, Salem J): the UnionPolitic#19 "Filter" button pushed the header out of shape. Bring it back
            after "Running for Office" is linked out of the Food Pantry into its own button + map (Quests file → "UnionPolitic#19 Quests").
        {centerRightView.number === 19 && <Button variant="outline" size="sm" className={`h-7 ml-1 border-white text-xs ${isPoliticFilterPressed ? 'bg-blue-500 text-white' : 'bg-black text-white hover:bg-gray-800'}`} onClick={() => { setPoliticFilterOpen(open => !open); setPoliticFilterPressed(true); window.setTimeout(() => setPoliticFilterPressed(false), 220); }}>Filter</Button>} */}
      </div>
      {/* 13.056 (Salem A): "Live now" under the column's header while something is live (desktop).
          13.058 (Salem F): only on the far-right UnionRadio#15 page (leaving it hides the bar; the sound keeps playing unless muted). */}
      {!isMobile && centerRightView.number === 15 && <RadioLiveBar onOpen={() => openRadio('air')} />}
      <div className="space-y-1 md:space-y-4">
        {renderCenterRightContent()}
      </div>
    </div>
  )}
</div>

          {/* Bottom Section. 13.056 (Salem F): Advertise-downBottom off (Admin Hub → Site settings) = the whole bottom bar is gone
              (social links left + right and the bottom banner); on phones the Friends + Close rows stay. */}
          {(siteSettings.advertiseDownBottom || isMobile) && <div role={isMobile ? 'navigation' : undefined} aria-label={isMobile ? 'More options' : undefined} data-mobile-expanded={mobileFooterOpen} className="uhub-dashboard-footer flex border-t md:h-auto h-12">
            {isMobile && <button type="button" className="uhub-mobile-footer-toggle uhub-mobile-friends-row" disabled={!user} onClick={() => handleTopLeftButtonClick('friends')}>
              <span>Friends{pendingFriendRequests.length > 0 && <span className="ml-2 text-orange-400">{pendingFriendRequests.length}</span>}</span>
              <ChevronUp className="h-4 w-4" />
            </button>}
            {isMobile && siteSettings.advertiseDownBottom && <button type="button" className="uhub-mobile-footer-toggle" aria-expanded={mobileFooterOpen} onClick={() => setMobileFooterOpen(open => !open)}>
              Social Links & Promotions
              {mobileFooterOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
            </button>}
            {siteSettings.advertiseDownBottom && <>
            <div id="MainUhubFeatureV001ForMyProfileSettingsBottomLeftSection" className="w-[20%] p-1 md:p-2 border-r flex items-center">
              <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 p-1 text-white bg-transparent hover:bg-gray-700 hover:text-white" style={{ backgroundColor: 'transparent', color: '#ffffff' }} onClick={() => handleSocialNavLeft('left')}><ChevronLeft className="h-4 w-4" /></Button>
              <div className="flex-grow hidden md:grid grid-cols-3 gap-0.5 md:gap-2 place-items-center">
                {socialLinkPagesLeft[socialPageLeft].map(link => (
                  <div key={link.id} className={typeof link.icon === 'string' ? 'text-base font-semibold leading-none' : 'text-xs md:text-xs'}>
                    <MainUhubFeatureV001ForSocialIcon href={link.href}>{link.icon}</MainUhubFeatureV001ForSocialIcon>
                  </div>
                ))}
              </div>
              <div className="flex-grow md:hidden flex justify-center items-center">
                {socialLinkPagesLeft[socialPageLeft].map(link => (
                  <div key={link.id} className="text-2xl">
                    <MainUhubFeatureV001ForSocialIcon href={link.href}>{link.icon}</MainUhubFeatureV001ForSocialIcon>
                  </div>
                ))}
              </div>
              <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 p-1 text-white bg-transparent hover:bg-gray-700 hover:text-white" style={{ backgroundColor: 'transparent', color: '#ffffff' }} onClick={() => handleSocialNavLeft('right')}><ChevronRight className="h-4 w-4" /></Button>
            </div>
            <BottomPromoCarousel items={bottomPromoItems} isOpen={isOpen} onButtonRef={activateBannerButtonRef} />
            <div id="MainUhubFeatureV001ForMyProfileSettingsBottomRightSection" className="w-[20%] p-1 md:p-2 border-l flex items-center">
               <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 p-1 text-white bg-transparent hover:bg-gray-700 hover:text-white" style={{ backgroundColor: 'transparent', color: '#ffffff' }} onClick={() => handleSocialNavRight('left')}><ChevronLeft className="h-4 w-4" /></Button>
              <div className="flex-grow hidden md:grid grid-cols-3 gap-0.5 md:gap-2 place-items-center">
                {socialLinkPagesRight[socialPageRight].map(link => (
                  <div key={link.id} className={typeof link.icon === 'string' ? 'text-base font-semibold leading-none' : 'text-xs md:text-xs'}>
                    <MainUhubFeatureV001ForSocialIcon href={link.href}>{link.icon}</MainUhubFeatureV001ForSocialIcon>
                  </div>
                ))}
              </div>
              <div className="flex-grow md:hidden flex justify-center items-center">
                {socialLinkPagesRight[socialPageRight].map(link => (
                  <div key={link.id} className="text-2xl">
                    <MainUhubFeatureV001ForSocialIcon href={link.href}>{link.icon}</MainUhubFeatureV001ForSocialIcon>
                  </div>
                ))}
              </div>
              <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 p-1 text-white bg-transparent hover:bg-gray-700 hover:text-white" style={{ backgroundColor: 'transparent', color: '#ffffff' }} onClick={() => handleSocialNavRight('right')}><ChevronRight className="h-4 w-4" /></Button>
            </div>
            </>}
            {isMobile && <button type="button" className="uhub-mobile-footer-toggle uhub-mobile-close-row" onClick={onClose}>
              Close uHub
              <X className="h-4 w-4" />
            </button>}
          </div>}
        </div>

        {isMobile && mobileAboutOpen && <React.Suspense fallback={null}><SitePageModal pageKey="about" isAdmin={user?.is_high_high_high_admin === 1} onClose={() => setMobileAboutOpen(false)} onChanged={() => aboutPage.reload()} introduction={<div className="uhub-mobile-about-introduction">
          <WelcomeDescription fallback={broadcasts['UnionNews#14'].description} className="text-sm text-white" />
          <a href={broadcasts['UnionNews#14'].website} target="_blank" rel="noopener noreferrer" className="text-orange-400 underline">Learn how to code (in less than 5min) for Free—over at our GitHub here</a>
        </div>} /></React.Suspense>}
        {openSitePage && (<React.Suspense fallback={null}>
          <SitePageModal
            pageKey={openSitePage}
            isAdmin={user?.is_high_high_high_admin === 1}
            onClose={() => setOpenSitePage(null)}
            onChanged={() => { aboutPage.reload(); termsPage.reload(); }}
          />
        </React.Suspense>)}

        {isSnakeModalOpen && <React.Suspense fallback={null}><SnakeGame onClose={closeSnakeGame} /></React.Suspense>}
        {isGardenBuxOpen && user && <React.Suspense fallback={null}><GardenBuxModal userId={user.id} onClose={() => setIsGardenBuxOpen(false)} /></React.Suspense>}
        {/* README-UnionWaterfall11.md (V5.01.01): TheWaterfallButton's window; open to everyone (logged-out visitors can look, members post and apply) */}
        {isWaterfallOpen && <React.Suspense fallback={null}><WaterfallModal onClose={() => setIsWaterfallOpen(false)} onOpenAuthModal={mode => { setIsWaterfallOpen(false); waterfallAfterLogin.current = true; onOpenAuthModal(mode); }} /></React.Suspense>}

        {isAddProductModalOpen && (
  <MainUhubFeatureV001ForAddProductModal 
    isOpen={isAddProductModalOpen} 
    onClose={() => {
      setAddProductModalOpen(false);
      setSelectedProduct(null);
    }}
    editingProduct={selectedProduct}
    onProductAdded={() => {
      // Refresh user products
      if (user) {
        if (user.is_high_high_high_admin === 1) {
          fetch('/api/products/admin/all')
            .then(res => res.json())
            .then(data => setUserStoreProducts(Array.isArray(data) ? data : []))
            .catch(err => console.error('Error refreshing products:', err));
        } else {
          fetch(`/api/products/user/${user.id}`)
            .then(res => res.json())
            .then(data => setUserStoreProducts(Array.isArray(data) ? data : []))
            .catch(err => console.error('Error refreshing products:', err));
        }
      }
    }}
  />
)}
        {isMainCartOpen && isMobile && (
          <div className="uhub-main-cart-modal fixed inset-0 z-[100000] flex items-center justify-center bg-black bg-opacity-70" onClick={() => setIsMainCartOpen(false)}>
            <div className="bg-background border rounded-lg p-4 w-[95%] max-h-[90vh] overflow-auto" role="dialog" aria-modal="true" aria-label="Your cart" onClick={event => event.stopPropagation()}>
              <MainCartView isLoggedIn={Boolean(user)} onClose={closeMainCart} closeLabel="Close cart" onViewProduct={(product) => { setSelectedProduct(product); setProductDetailModalOpen(true); }} />
            </div>
          </div>
        )}
        {isProductDetailModalOpen && (
          <MainUhubFeatureV001ForProductDetailModal isOpen={isProductDetailModalOpen} onClose={() => setProductDetailModalOpen(false)} product={selectedProduct} />
        )}

{isEditProductModalOpen && (
  <MainUhubFeatureV001ForEditProductModal
    isOpen={isEditProductModalOpen}
    onClose={() => {
      setEditProductModalOpen(false);
      setEditingProduct(null);
    }}
    product={editingProduct}
    userStores={userStores}
    onProductUpdated={async () => {
      // Refresh user stores data and products after assignment
      if (user) {
        try {
          // Re-fetch user stores
          const storesRes = await fetch(`/api/products/user/${user.id}/stores`);
          if (storesRes.ok) {
            const storesData = await storesRes.json();
            setUserStores(Array.isArray(storesData) ? storesData : []);
            console.log('[PROFILE MODAL] ✅ User stores refreshed after product assignment');
          }
          
          // Re-fetch user products
          const productsRes = await fetch(`/api/products/user/${user.id}`);
          if (productsRes.ok) {
            const productsData = await productsRes.json();
            setUserStoreProducts(Array.isArray(productsData) ? productsData : []);
            console.log('[PROFILE MODAL] ✅ User products refreshed after product assignment');
          }
        } catch (error) {
          console.error('[PROFILE MODAL] Error refreshing data:', error);
        }
      }
    }}
  />
)}

      <QuadrantsModal 
  isOpen={isQuadrantsModalOpen}
  onClose={() => setIsQuadrantsModalOpen(false)}
  stores={ALL_STORES}
  userStoresData={userStoresData}
  friendsStoresData={friendsStoresData}
  setFriendsStoresData={setFriendsStoresData}
  isLoadingFriendsStores={isLoadingFriendsStores}
  setIsLoadingFriendsStores={setIsLoadingFriendsStores}
  onSelectStore={(store) => setCenterRightView(store)}
  user={user}
  mainStoreProducts={mainStoreProducts}
  userStoreProducts={userStoreProducts}
  isLoadingProducts={isLoadingProducts}
  setSelectedFriendForModal={setSelectedFriendForModal}
  setIsFriendProfileModalOpen={setIsFriendProfileModalOpen}
  onAddProductClick={() => {
    setIsQuadrantsModalOpen(false);
    setAddProductModalOpen(true);
  }}
  storeProducts={storeProducts}
  setSelectedProduct={setSelectedProduct}
  setProductDetailModalOpen={setProductDetailModalOpen}
  setAddProductModalOpen={setAddProductModalOpen}
  allProductsForAdmin={allProductsForAdmin}
  everythingProducts={everythingProducts}
  loadStoreProducts={loadStoreProducts}
  prefetchAllStoreProducts={prefetchAllStoreProducts}
  loadingStoreIds={loadingStoreIds}
  storeProductErrors={storeProductErrors}
  loadEverythingProducts={loadEverythingProducts}
  isLoadingEverythingProducts={isLoadingEverythingProducts}
  everythingProductsError={everythingProductsError}
  setEditingProduct={setEditingProduct}
  setEditProductModalOpen={setEditProductModalOpen}
  onProductView={(product) => {
    setSelectedProduct(product);
    setProductDetailModalOpen(true);
  }}
  onProductDelete={async (productId: number) => {
    try {
      const response = await fetch(`/api/products/${productId}/trash`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (response.ok) {
        if (user) {
          if (user.is_high_high_high_admin === 1) {
            const adminRes = await fetch('/api/products/admin/all');
            const adminData = await adminRes.json();
            setUserStoreProducts(Array.isArray(adminData) ? adminData : []);
          } else {
            const userRes = await fetch(`/api/products/user/${user.id}`);
            const userData = await userRes.json();
            setUserStoreProducts(Array.isArray(userData) ? userData : []);
          }
        }
      }
    } catch (error) {
      console.error('Error deleting product:', error);
      alert('Failed to delete product');
    }
  }}
  onProductEdit={(product: Product) => {
    setSelectedProduct(product);
    setAddProductModalOpen(true);
  }}
  allProducts={everythingProducts}
  onBadgeZoomOpen={onBadgeZoom}
/>

{isFriendProfileModalOpen && selectedFriendForModal && (
  <MainUhubFeatureV001ForUserProfileModal
    isOpen={isFriendProfileModalOpen}
    onClose={() => {
      setIsFriendProfileModalOpen(false);
      setSelectedFriendForModal(null);
    }}
    user={selectedFriendForModal}
    currentUser={user}
    onProductView={(product) => {
      setSelectedProduct(product);
      setProductDetailModalOpen(true);
    }}
    onBadgeZoomOpen={(badge) => {
      console.log('[MY PROFILE] Badge clicked in friend profile:', badge);
      onBadgeZoom?.(badge);
    }}
  />
)}

{canTraffic && isTrafficOpen && ( /* 22.034: ~~is_high_high_high_admin === 1~~ */
  <React.Suspense fallback={null}><TrafficModal onClose={() => setIsTrafficOpen(false)} /></React.Suspense>
)}

{canAdminHub && isAdminHubOpen && ( /* 22.034: ~~is_high_high_high_admin === 1~~ */
  <React.Suspense fallback={null}>
  <AdminHubModal
    limited={!isAdmin} // 22.034: uA sees only adminHelp, UnionRadio#15 moderation and Traffic
    welcomeButton={<WelcomeTitleButton fallback={broadcasts['UnionNews#14'].description} />}
    onClose={() => setIsAdminHubOpen(false)}
    onOpenUnionNews14Modal={() => setIsUnionNews14ModalOpen(true)}
    onOpenManagedCarouselAdmin={setManagedCarouselAdminSlot}
    onOpenTraffic={isMobile ? () => { setIsAdminHubOpen(false); setIsTrafficOpen(true); } : undefined} // big test: Traffic opened behind the Admin Hub
  />
  </React.Suspense>
)}

{user?.is_high_high_high_admin === 1 && managedCarouselAdminSlot && (
  <React.Suspense fallback={null}>
    <ManagedCarouselAdminModal slot={managedCarouselAdminSlot} onClose={() => setManagedCarouselAdminSlot(null)} />
  </React.Suspense>
)}

{photoEditorPurpose && user && (
  <ProfilePhotoEditor
    key={`${user.id}-${photoEditorPurpose}`}
    userId={user.id}
    purpose={photoEditorPurpose}
    currentImageUrl={photoEditorPurpose === 'profile' ? user.profile_image_url : user.cover_photo_url}
    onClose={() => setPhotoEditorPurpose(null)}
    onSaved={() => {
      setPhotoSuccess(photoEditorPurpose);
      setPhotoEditorPurpose(null);
    }}
  />
)}
{photoSuccess && <ProfilePhotoSuccessToast purpose={photoSuccess} onDismiss={dismissPhotoSuccess} />}

{isUnionNews14ModalOpen && (
  <UnionNews14FrontPageAdminModal
    isOpen={isUnionNews14ModalOpen}
    onClose={() => setIsUnionNews14ModalOpen(false)}
    onImageAdded={(newImage) => {
      console.log('[PROFILE MODAL] New image added:', newImage);
      // FIXED: Re-fetch images from database instead of prepending to state
      // This ensures the ordering matches what's in the database
      const fetchUpdatedImages = async () => {
        try {
          const res = await fetch('/api/broadcasts/union-news-14/images');
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data)) {
              setUnionNews14Images(data);
            } else {
              throw new Error('Invalid carousel image response');
            }
          } else {
            throw new Error('Failed to refresh carousel images after upload');
          }
        } catch (error) {
          console.error('[PROFILE MODAL] Error re-fetching images:', error);
        }
      };
      
      void fetchUpdatedImages();
    }}
  />
)}

      {activeChatModal !== null && (
        <MainUhubFeatureV001ForChatModal
          isOpen
          onClose={handleCloseChatModal}
          pageName={MainUhubFeatureV001ForSisterUnionPages[activeChatModal - 1]}
          backgroundColor={MainUhubFeatureV001ForModalColors[activeChatModal - 1]}
          modalNumber={activeChatModal}
        />
      )}

 {/* Broadcast Carousel Zoom Modal - ONLY for carousel images */}
      {broadcastZoomState.isOpen && (
        <BroadcastCarouselZoomModal
          key={broadcastZoomState.imageUrl}
          imageUrl={broadcastZoomState.imageUrl}
          title={broadcastZoomState.title}
          onClose={() => setBroadcastZoomState(prev => ({ ...prev, isOpen: false }))}
        />
      )}

        {/* 13.041: loads the first time it is opened, then stays so a half-written post isn't lost. */}
        {homeModalLoaded && <React.Suspense fallback={null}><HomeModal 
          isOpen={isHomeModalOpen}
          onClose={() => setIsHomeModalOpen(false)}
          userProducts={userStoreProducts}
          user={user}
          // 22.038: "Use" on an inventory item opens the button that uses it (PixelTickets → Million-Pixel#23), unless it is already open.
          onUseInventoryItem={button => { if (!(button.page === 1 && button.number === 4 && broadcastView === 'Million-Pixel#23' && centerView === 'broadcasts')) activateCustomButton(button.number, button.page); }}
        /></React.Suspense>}
    </>
    );
  };

export default MainUhubFeatureV001ForMyProfileModal;
