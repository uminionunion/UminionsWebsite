// README 21.015 (V3.06): true inside the Android/iPhone app (Capacitor wrapper, apps/ folder), false on the website.
// App-store rule: digital goods used inside an app (PixelTickets) may not be sold there except by Apple/Google in-app purchase,
// so the apps hide "Buy PixelTickets" and point nowhere else. Physical goods (the stores) may use Stripe checkout in the apps.
export const isNativeApp = (): boolean => {
  if (typeof window === 'undefined') return false;
  const cap = (window as any).Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function') return Boolean(cap.isNativePlatform());
  return /\bUminionApp\//.test(navigator.userAgent || '');
};
