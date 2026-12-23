// README 21.017 (V3.06): true inside the Android/iPhone app (Capacitor wrapper, apps/ folder), false on the website.
// App-store rule: digital goods used inside an app (PixelTickets) may not be sold there except by Apple/Google in-app purchase,
// so the apps hide "Buy PixelTickets" and point nowhere else. Physical goods (the stores) may use Stripe checkout in the apps.
export const isNativeApp = (): boolean => {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function') return Boolean(cap.isNativePlatform());
  return /\bUminionApp\//.test(navigator.userAgent || '');
};

// README 22.058 (v3.7): the app's own plugins (installed in apps/uminion-app). Capacitor puts them on window.Capacitor.Plugins for the
// website shown inside the app, so the website needs no extra code library. On the website both answer null.
export const nativePlugin = (name: string): any => {
  if (!isNativeApp()) return null;
  return (window as any).Capacitor?.Plugins?.[name] || null;
};
export const nativePlatform = (): 'android' | 'ios' | null => {
  const platform = isNativeApp() ? (window as any).Capacitor?.getPlatform?.() : null;
  return platform === 'android' || platform === 'ios' ? platform : null;
};

/** The phone's own share menu (Share plugin). 'shared', 'cancelled', or null when there is no such menu (then the caller copies the link). */
export async function nativeShare(title: string, text: string, url: string): Promise<'shared' | 'cancelled' | null> {
  const share = nativePlugin('Share');
  if (!share) return null;
  try {
    await share.share({ title, text, url, dialogTitle: 'Share' });
    return 'shared';
  } catch (error) {
    return /cancel/i.test(String((error as Error)?.message || error)) ? 'cancelled' : null;
  }
}
