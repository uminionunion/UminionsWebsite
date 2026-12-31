import { PUSH_OPEN_EVENT, syncPhonePush } from './lib/native-push'; // 22.058
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { MemoryRouter as Router, Routes, Route, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import MainUhubFeatureV001ForSisterUnionRoutes from '@/features/uminion/MainUhubFeatureV001ForSisterUnionRoutes';
import { AuthProvider, useAuth } from './hooks/useAuth.tsx';
import AuthModal from './features/auth/AuthModal';
import MainUhubFeatureV001ForMyProfileModal from '@/features/profile/MainUhubFeatureV001ForMyProfileModal';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import MainUhubFeatureV001ForUserProfileModal from './features/profile/MainUhubFeatureV001ForUserProfileModal';
import BadgeZoomToast from './features/profile/BadgeZoomToast';
import QueuedImage from '@/components/QueuedImage';
import { IMAGE_LOAD_PRIORITY } from '@/lib/image-load-queue';
import { Pencil } from 'lucide-react';
import ProfilePhotoEditor, { ProfilePhotoSuccessToast } from './features/profile/ProfilePhotoEditor';
import { PROFILE_PHOTOS_CHANGED_EVENT, type ProfilePhotosChangedDetail } from './lib/profile-photo-events';
import { trackFunnel } from './lib/site-monitor';
import BanNotice from './components/BanNotice';
import CheckoutPanel from './features/store/CheckoutPanel'; // 21.011 (V3.06): right-side WooCommerce checkout
import { setRadioHubOpen, setRadioSignedIn, startRadioPresence } from './lib/radio-engine';
import { readSharedRadioFromUrl } from './features/unionradio/radio-share';
import { readSharedProductFromUrl, readSharedPlaceFromUrl } from './lib/product-share'; // 22.050 (Salem, miniSharePatch)
import { readSharedPostsFromUrl, readSharedChatFromUrl } from './lib/post-share'; // 22.052 (Salem): Share on every MemeBox / TheGardenBux post; 22.053: chatrooms
import { takeInviteFromAddress, takeSharedFromAddress } from './features/uminion/chat-helpers'; // 22.083: invite links + the phone's share menu
import { showUhubToast } from './lib/uhub-toast';
import { loadSiteSettings } from './lib/site-settings';
import { getBanState, PERMABAN_TEXT, refreshBanStatus, showBanNotice, useBanState } from './lib/ban-status';
// umiRO (Salem, 2026-12-25): the game window opens from the front page's "Play umiRO?" button (front-page.php), not from the uHub.
const UmiroGame = React.lazy(() => import('./features/umiro/UmiroGame'));
export const UMIRO_OPEN_EVENT = 'umiro:open';

const MainUhubFeatureV001Layout = () => {
  const [isLoading, setIsLoading] = useState(true);
  const { user, isLoading: isAuthLoading } = useAuth();
  const [authModal, setAuthModal] = useState<{ isOpen: boolean; mode: 'login' | 'signup' }>({ isOpen: false, mode: 'login' });
  const [isProfileModalOpen, setProfileModalOpen] = useState(false);
  // README 13.045: the sign-up funnel's "opened uHub" step (anonymous; counted once per visit per day by the server).
  useEffect(() => { if (isProfileModalOpen) trackFunnel('opened uHub'); }, [isProfileModalOpen]);
  // 13.054 (Salem): the big U pulses with UnionRadio only while the uHub is closed (nothing runs behind an open uHub).
  useEffect(() => { setRadioHubOpen(isProfileModalOpen); }, [isProfileModalOpen]);
  useEffect(() => { startRadioPresence(); }, []); // 13.055: "I'm here" every 30 s (Traffic → UnionRadio audience)
  useEffect(() => { void loadSiteSettings(); }, []); // 13.056: the Admin Hub's site settings (read once per page load)
  useEffect(() => { setRadioSignedIn(!!user); }, [user]); // 13.056: was in the old mini bar (deleted, 22.010)
  // umiRO: the front page's "Play umiRO?" button sends this event; the button hides while the uHub is open (body class).
  const [isUmiroOpen, setIsUmiroOpen] = useState(false);
  useEffect(() => {
    const open = () => setIsUmiroOpen(true);
    window.addEventListener(UMIRO_OPEN_EVENT, open);
    return () => window.removeEventListener(UMIRO_OPEN_EVENT, open);
  }, []);
  // Salem (2026-12-27): Log In / Sign Up inside the umiRO window. The window steps aside for the login box, and opens again once the
  // member is logged in.
  const [reopenUmiroAfterAuth, setReopenUmiroAfterAuth] = useState(false);
  useEffect(() => { if (user && reopenUmiroAfterAuth) { setReopenUmiroAfterAuth(false); setIsUmiroOpen(true); } }, [user, reopenUmiroAfterAuth]);
  useEffect(() => { document.body.classList.toggle('uhub-is-open', isProfileModalOpen); }, [isProfileModalOpen]);
  const [sharedProfileUser, setSharedProfileUser] = useState<any>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const [autoLaunch, setAutoLaunch] = useState(true);
  const [zoomedBadge, setZoomedBadge] = useState<{ url: string; name: string } | null>(null);
  const [isLauncherImageUploadOpen, setLauncherImageUploadOpen] = useState(false);
  const [isLauncherPhotoSuccessOpen, setLauncherPhotoSuccessOpen] = useState(false);
  const dismissLauncherPhotoSuccess = useCallback(() => setLauncherPhotoSuccessOpen(false), []);
  const [footerLauncher, setFooterLauncher] = useState<HTMLElement | null>(null);
  const [bodyAvatar, setBodyAvatar] = useState<HTMLElement | null>(null);
  const [mobileWorldFeedDraft, setMobileWorldFeedDraft] = useState('');
  // README 13.047 (Salem): a PermaBanned visitor never gets the uHub. Every way of opening it goes through openHub(); if the
  // answer arrives after it opened (page load), it closes again and the black-and-orange notice shows instead.
  const banState = useBanState();
  useEffect(() => { if (!isAuthLoading) void refreshBanStatus(); }, [user?.id, isAuthLoading]);
  useEffect(() => {
    if (!banState.permabanned) return;
    setProfileModalOpen(false);
    setAuthModal({ isOpen: false, mode: 'login' });
    showBanNotice(PERMABAN_TEXT);
  }, [banState.permabanned]);
  const openHub = () => {
    if (getBanState().permabanned) { showBanNotice(PERMABAN_TEXT); return false; }
    setProfileModalOpen(true);
    return true;
  };

  useEffect(() => {
    const onPhotosChanged = (event: Event) => {
      const detail = (event as CustomEvent<ProfilePhotosChangedDetail>).detail;
      if (!detail || typeof detail.userId !== 'number') return;
      const updates = {
        ...(detail.profile_image_url !== undefined ? { profile_image_url: detail.profile_image_url } : {}),
        ...(detail.cover_photo_url !== undefined ? { cover_photo_url: detail.cover_photo_url } : {}),
      };
      setSharedProfileUser((selected: any) => selected?.id === detail.userId ? { ...selected, ...updates } : selected);
    };
    window.addEventListener(PROFILE_PHOTOS_CHANGED_EVENT, onPhotosChanged);
    return () => window.removeEventListener(PROFILE_PHOTOS_CHANGED_EVENT, onPhotosChanged);
  }, []);

  useEffect(() => {
    setLauncherImageUploadOpen(false);
    setLauncherPhotoSuccessOpen(false);
    setMobileWorldFeedDraft('');
  }, [user?.id]);

  // Handler for badge zoom that works in ANY modal context
  const handleBadgeZoom = (badge: { url: string; name: string }) => {
    console.log('[BADGE ZOOM] Opening badge zoom modal:', badge);
    setZoomedBadge(badge);
  };

// 22.058 (v3.7): inside the app, phone notifications follow the signed-in member, and a tapped one opens the uHub on what it is about.
useEffect(() => { if (!isAuthLoading) syncPhonePush(user?.id ?? null); }, [user?.id, isAuthLoading]);
useEffect(() => {
  const onPushOpen = () => { openHub(); };
  window.addEventListener(PUSH_OPEN_EVENT, onPushOpen);
  return () => window.removeEventListener(PUSH_OPEN_EVENT, onPushOpen);
}, []); // eslint-disable-line react-hooks/exhaustive-deps

// 13.056 (Salem E): a shared UnionRadio link (?unionradio=e123 / b45) opens the uHub on UnionRadio#15 at that item.
useEffect(() => {
  if (!readSharedRadioFromUrl()) return;
  openHub();
  const params = new URLSearchParams(window.location.search);
  params.delete('unionradio');
  const rest = params.toString();
  window.history.replaceState({}, document.title, window.location.pathname + (rest ? `?${rest}` : ''));
}, []); // eslint-disable-line react-hooks/exhaustive-deps

// 22.050 (Salem, miniSharePatch): a shared product link (?uhubproduct=123, or c45 for a carousel item) opens the uHub, then that close-up.
useEffect(() => {
  if (!readSharedProductFromUrl()) return;
  openHub();
  const params = new URLSearchParams(window.location.search);
  params.delete('uhubproduct');
  const rest = params.toString();
  window.history.replaceState({}, document.title, window.location.pathname + (rest ? `?${rest}` : ''));
}, []); // eslint-disable-line react-hooks/exhaustive-deps

// 22.050 (Salem, miniSharePatch): ?uhubopen=millionpixel (Million-Pixel's Share button, the welcome umiMail) opens the uHub on Million-Pixel#23.
useEffect(() => {
  if (!readSharedPlaceFromUrl()) return;
  openHub();
  const params = new URLSearchParams(window.location.search);
  params.delete('uhubopen');
  const rest = params.toString();
  window.history.replaceState({}, document.title, window.location.pathname + (rest ? `?${rest}` : ''));
}, []); // eslint-disable-line react-hooks/exhaustive-deps

// 22.052 (Salem): a shared MemeBox post (?uhubmeme=123) or TheGardenBux post (?uhubgarden=45) opens the uHub on that exact post.
useEffect(() => {
  const posts = readSharedPostsFromUrl().length > 0;
  const chat = readSharedChatFromUrl() !== null; // 22.053: ?uhubchat=<page>-<room> or u<member room id>
  if (!posts && !chat) return;
  openHub();
  const params = new URLSearchParams(window.location.search);
  params.delete('uhubmeme');
  params.delete('uhubgarden');
  params.delete('uhubchat');
  const rest = params.toString();
  window.history.replaceState({}, document.title, window.location.pathname + (rest ? `?${rest}` : ''));
}, []); // eslint-disable-line react-hooks/exhaustive-deps

// 22.083 (Salem): an invite link to a member-made room (?uhubinvite=<token>) and the phone's share menu (?uhubshare=1&text=…) open the uHub;
// the hub lets the member in by the link (chat-helpers.ts keeps the token for this visit), and the next chat window gets the shared text.
useEffect(() => {
  const invite = takeInviteFromAddress();
  const shared = takeSharedFromAddress();
  if (!invite && !shared) return;
  openHub();
  if (shared) showUhubToast('Open a chat room and press Send to post what you shared.', { tone: 'black' });
}, []); // eslint-disable-line react-hooks/exhaustive-deps

// Check for shared profile link in URL
useEffect(() => {
  const params = new URLSearchParams(window.location.search);
  const openProfileUsername = params.get('openProfile');
  
  if (openProfileUsername) {
    console.log(`[SHARED PROFILE] Opening profile for user ${openProfileUsername}`);
    
    // Fetch the user data by username
    fetch(`/api/auth/user/${encodeURIComponent(openProfileUsername)}`)
      .then(res => res.json())
      .then(userData => {
        setSharedProfileUser(userData);
        openHub();
        // Remove the query param from URL
        window.history.replaceState({}, document.title, window.location.pathname);
      })
      .catch(err => {
        console.error('[SHARED PROFILE] Error fetching user:', err);
      });
  }
}, []);
  
  useEffect(() => {
    if (autoLaunch) {
      handleAutoLaunch();
    }
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    };
  }, [autoLaunch]);

  // README 13.038 (2026-12-12): the dialog hides everything behind it from screen readers (aria-hidden). If the footer
  // launcher button still has keyboard focus, the browser warns "Blocked aria-hidden…". Let go of that focus first.
  const releaseLauncherFocus = () => {
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.closest('.uhub-launcher-uhub')) focused.blur();
  };

  const handleAutoLaunch = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setCountdown(3);
    timerRef.current = setInterval(() => {
      setCountdown(prev => {
        if (prev === null || prev <= 1) {
          if(timerRef.current) clearInterval(timerRef.current);
          releaseLauncherFocus();
          openHub();
          setCountdown(null);
          return null;
        }
        return prev - 1;
      });
    }, 500); // Final lag batch (2026-12-12, Salem): uHub opens after 1.5 s (3 ticks of 0.5 s). Out of date: 1000 ms ticks = 3 s.
  };

  const handleOpenModalManually = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      setCountdown(null);
    }
    releaseLauncherFocus();
    openHub();
  };

  useEffect(() => {
    const timer = setTimeout(() => setIsLoading(false), 1500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    setFooterLauncher(document.getElementById('uhub-footer-launcher'));
    setBodyAvatar(document.getElementById('uhub-body-avatar'));
  }, []);

  const handleOpenAuthModal = (mode: 'login' | 'signup') => {
    if (getBanState().permabanned) { showBanNotice(PERMABAN_TEXT); return; }
    setAuthModal({ isOpen: true, mode });
  };

  // 22.083: any part of the uHub can ask for the Log In / Sign Up window (the chat's guest nudge does: window event 'uhub-open-auth').
  useEffect(() => {
    const open = (event: Event) => handleOpenAuthModal((event as CustomEvent).detail?.mode === 'login' ? 'login' : 'signup');
    window.addEventListener('uhub-open-auth', open);
    return () => window.removeEventListener('uhub-open-auth', open);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleProfileImageClick = () => {
    if (!user) {
      handleOpenAuthModal('login');
    } else {
      // Show own user profile (not my profile modal)
      setSharedProfileUser(user);
      openHub();
    }
  };

  const launcherButton = (
    <Button onClick={handleOpenModalManually} className="relative uhub-launcher-uhub">
      uHub
      {countdown !== null && (
        <div className="absolute -top-2 -right-2 bg-green-500 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center">
          {countdown}
        </div>
      )}
    </Button>
  );

  const bodyAvatarImage = (
    <QueuedImage
      src={user?.profile_image_url || "/defaultUminionUassets/defaultUminionUbadge.webp"}
      alt=""
      className="uhub-body-avatar-image exclude-zoom object-contain"
      style={{ objectFit: 'contain' }}
      queuePriority={IMAGE_LOAD_PRIORITY.critical}
    />
  );

  return (
    // Compact horizontal bar (instead of page007's full-page header/main/footer layout)
    // so the 5 buttons sit in a single row inside the front page's uHub mount div.
    <div className="uhub-app-root relative inline-flex flex-wrap items-center gap-3">
      {footerLauncher ? createPortal(launcherButton, footerLauncher) : launcherButton}

      {isAuthLoading && <span id="loading-text">loading...</span>}

      <a href="https://www.facebook.com/groups/uminion/" target="_blank" rel="noopener noreferrer" className="uhub-launcher-facebook">
        <Button>Find us on FB!</Button>
      </a>

      <div onClick={handleProfileImageClick} className="relative cursor-pointer group uhub-launcher-avatar">
        <Avatar className="h-[60px] w-[60px] border-2 border-orange-400 group-hover:border-orange-600 transition">
          <AvatarImage
            src={user?.profile_image_url || "/defaultUminionUassets/defaultUminionUbadge.webp"}
            alt="Profile"
            className="object-contain"
            queuePriority={IMAGE_LOAD_PRIORITY.critical}
          />
          <AvatarFallback>U</AvatarFallback>
        </Avatar>
        {user && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              setLauncherImageUploadOpen(true);
            }}
            className="uhub-orange-shine absolute bottom-0 right-0 rounded-full bg-orange-400 p-1 text-white shadow-lg hover:bg-orange-500"
            title="Edit profile picture"
          >
            <Pencil className="h-3 w-3" />
          </button>
        )}
      </div>
      {bodyAvatar && createPortal(bodyAvatarImage, bodyAvatar)}
      {/* README 13.053: UnionRadio keeps playing across the hub (and the big U pulses, lib/radio-engine.ts). The unmute button
          (avatar corner) and the "Live now" bar (far-right column) show it; the old mini bar was deleted (22.010, Quest 114). */}

      <Routes>
        <Route path="/*" element={<MainUhubFeatureV001ForSisterUnionRoutes />} />
      </Routes>

      {isProfileModalOpen && (
        <div className="fixed inset-0 z-[100200] bg-black/50">
          {sharedProfileUser ? (
            <MainUhubFeatureV001ForUserProfileModal
              isOpen={isProfileModalOpen}
              onClose={() => {
                setProfileModalOpen(false);
                setSharedProfileUser(null);
              }}
              user={sharedProfileUser}
              currentUser={user}
              onBadgeZoomOpen={(badge) => setZoomedBadge(badge)}
            />
          ) : (
            <MainUhubFeatureV001ForMyProfileModal
              isOpen={isProfileModalOpen}
              onClose={() => setProfileModalOpen(false)}
              onOpenAuthModal={handleOpenAuthModal}
              onBadgeZoom={handleBadgeZoom}
              mobileWorldFeedDraft={mobileWorldFeedDraft}
              onMobileWorldFeedDraftChange={setMobileWorldFeedDraft}
            />
          )}
        </div>
      )}

      {isUmiroOpen && <React.Suspense fallback={null}><UmiroGame onClose={() => setIsUmiroOpen(false)} isSignedIn={Boolean(user)} onAuth={(mode) => { setIsUmiroOpen(false); setReopenUmiroAfterAuth(true); handleOpenAuthModal(mode); }} /></React.Suspense>}
      <BanNotice />
      <CheckoutPanel isLoggedIn={Boolean(user)} />

      {zoomedBadge && (
        <BadgeZoomToast
          imageUrl={zoomedBadge.url}
          altText={`${zoomedBadge.name} badge`}
          onClose={() => setZoomedBadge(null)}
        />
      )}

      {isLauncherImageUploadOpen && user && (
        <ProfilePhotoEditor
          key={user.id}
          userId={user.id}
          purpose="profile"
          currentImageUrl={user.profile_image_url}
          onClose={() => setLauncherImageUploadOpen(false)}
          onSaved={() => {
            setLauncherImageUploadOpen(false);
            setLauncherPhotoSuccessOpen(true);
          }}
        />
      )}
      {isLauncherPhotoSuccessOpen && <ProfilePhotoSuccessToast purpose="profile" onDismiss={dismissLauncherPhotoSuccess} />}

      {authModal.isOpen && (
        <AuthModal
          isOpen={authModal.isOpen}
          mode={authModal.mode}
          onClose={() => { setAuthModal({ isOpen: false, mode: 'login' }); if (reopenUmiroAfterAuth) { setReopenUmiroAfterAuth(false); setIsUmiroOpen(true); } }}
          onSwitchMode={(newMode) => setAuthModal({ isOpen: true, mode: newMode })}
        />
      )}
    </div>
  );
}

function App() {
  return (
    <Router initialEntries={['/']}>
      <AuthProvider>
        <MainUhubFeatureV001Layout />
      </AuthProvider>
    </Router>
  );
}

export default App;
