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
import { getBanState, PERMABAN_TEXT, refreshBanStatus, showBanNotice, useBanState } from './lib/ban-status';

const MainUhubFeatureV001Layout = () => {
  const [isLoading, setIsLoading] = useState(true);
  const { user, isLoading: isAuthLoading } = useAuth();
  const [authModal, setAuthModal] = useState<{ isOpen: boolean; mode: 'login' | 'signup' }>({ isOpen: false, mode: 'login' });
  const [isProfileModalOpen, setProfileModalOpen] = useState(false);
  // README 13.045: the sign-up funnel's "opened uHub" step (anonymous; counted once per visit per day by the server).
  useEffect(() => { if (isProfileModalOpen) trackFunnel('opened uHub'); }, [isProfileModalOpen]);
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
    // so the 5 buttons sit in a single row inside page001's "FrontPage001" mount div.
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
            className="absolute bottom-0 right-0 rounded-full bg-orange-400 p-1 text-white shadow-lg hover:bg-orange-500"
            title="Edit profile picture"
          >
            <Pencil className="h-3 w-3" />
          </button>
        )}
      </div>
      {bodyAvatar && createPortal(bodyAvatarImage, bodyAvatar)}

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

      <BanNotice />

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
          onClose={() => setAuthModal({ isOpen: false, mode: 'login' })}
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
