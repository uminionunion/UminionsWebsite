
// Singleton auth store shared across every independent React root the uHub bundle
// mounts (all roots live in the same JS module scope, so this plain object acts as
// a cross-root context without needing a <Provider> wrapper).
import { useSyncExternalStore, type ReactNode } from 'react';
import { PROFILE_PHOTOS_CHANGED_EVENT, type ProfilePhotosChangedDetail } from '../lib/profile-photo-events';
import { forgetThisPhone } from '../lib/native-push'; // 22.058
import { forgetCheckoutDetails } from '../lib/forget-checkout'; // 22.063

interface User {
  id: number;
  username: string;
  profile_image_url?: string | null;
  cover_photo_url?: string | null;
  is_high_high_high_admin?: number;
  is_high_high_admin?: number;
  is_high_admin?: number;
  is_new_user?: number;
  // 22.034 (Salem C): limited admins (user id 10 "uA"): Traffic + UnionRadio#15 moderation only. Worked out by uhub-api (admin-roles.ts).
  can_view_traffic?: number;
  is_radio_moderator?: number;
  is_limited_admin?: number;
}

interface AuthState {
  user: User | null;
  isLoading: boolean;
}

let state: AuthState = { user: null, isLoading: true };
const listeners = new Set<() => void>();

function setState(next: Partial<AuthState>) {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return state;
}

let hasFetchedMe = false;
function ensureMeFetched() {
  if (hasFetchedMe) return;
  hasFetchedMe = true;
  fetch('/api/auth/me', { credentials: 'include' })
    .then((response) => {
      if (response.status === 401) console.info('[AUTH] 401 from /api/auth/me - This Means No User is Logged In (normal for visitors).');
      return response.ok ? response.json() : null;
    })
    .then((userData) => setState({ user: userData, isLoading: false }))
    .catch((error) => {
      // TURN ON WHEN YOU NEED TO DEBUG: report network failures from the shared auth check.
      // console.error('Failed to fetch user', error);
      setState({ isLoading: false });
    });
}

const login = (userData: User) => setState({ user: userData });

export const updateAuthUser = (updates: Partial<User>) => {
  if (state.user) setState({ user: { ...state.user, ...updates } });
};

// Register once for the singleton, including when profile views are not mounted.
if (typeof window !== 'undefined') {
  window.addEventListener(PROFILE_PHOTOS_CHANGED_EVENT, (event: Event) => {
    const detail = (event as CustomEvent<ProfilePhotosChangedDetail>).detail;
    if (!state.user || !detail || detail.userId !== state.user.id) return;
    updateAuthUser({
      ...(detail.profile_image_url === null || typeof detail.profile_image_url === 'string' ? { profile_image_url: detail.profile_image_url } : {}),
      ...(detail.cover_photo_url === null || typeof detail.cover_photo_url === 'string' ? { cover_photo_url: detail.cover_photo_url } : {}),
    });
  });
}

const logout = async () => {
  try {
    await forgetThisPhone().catch(() => undefined); // 22.058: this phone stops getting the member's notifications (needs the cookie, so first)
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    await forgetCheckoutDetails(); // 22.063 (Salem): the next person on this device never sees this person's checkout name or address
  } catch (error) {
    console.error('Logout failed', error);
  } finally {
    setState({ user: null });
  }
};

export const useAuth = () => {
  ensureMeFetched();
  const snapshot = useSyncExternalStore(subscribe, getSnapshot);
  return { user: snapshot.user, isLoading: snapshot.isLoading, login, logout, updateUser: updateAuthUser };
};

// Kept as a no-op passthrough so any existing `<AuthProvider>` wrappers keep working
// without React Context, since state now lives in the module-level store above.
export const AuthProvider = ({ children }: { children: ReactNode }) => children;
