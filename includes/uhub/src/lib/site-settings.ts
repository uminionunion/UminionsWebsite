// README 13.056 (Salem F, GG, BB, QQ, JJ): the site settings user id 1 switches in the Admin Hub → "Site settings".
// Read ONCE when the page loads (uhub-api/server/site-settings.ts); a change shows on the next page load / refresh.
// Until the answer arrives (or if it fails) the defaults below are used, which are the site as it was before 13.056
// (except account numbers, which members no longer see).
import { useSyncExternalStore } from 'react';

export type SiteSettings = {
  advertiseUpTop: boolean;
  advertiseDownBottom: boolean;
  defaultStore: number;
  leftCarouselAds: boolean;
  rightCarouselAds: boolean;
  bookScrollbar: boolean;
  showAccountNumbers: boolean;
  monthly24thBackground: string;
  monthly24thWords: string;
  advertiseUpTopMobile: boolean; // 13.058 (Salem E)
  mobileUpTopBanners: { image_url: string; website?: string }[];
  storeTitles: Record<string, string>; // 13.058 (Salem H): far-right "Store NN" titles
  shareAThoughtNeedsLogin: boolean; // 13.059 (Salem B.2.9)
  goLiveNeedsLogin: boolean; // 13.059
  gardenBuxGivingTickets: boolean; // 22.041 (Salem I): Bux From TheGardenBux Being Given Out (Black tickets at +10 marks); on by default
  waterfallReadLinks: boolean; // README-UnionWaterfall11.md (V5.01.01): UnionWaterfall#11 reads shared job links safely to find the pay; on by default
  waterfallBusinessPaidTiers: boolean; // README-UnionWaterfall11.md: UnionWaterfall#11 paid business tiers (unionDollars); OFF by default
  // withdrawCryptoOpen: boolean; // 22.047 (Salem F): crypto withdrawals are ready but commented out and off (README 23.4)
  frontPageMicNeedsLogin: boolean; // 22.030 (Salem): the phone's front-page record button; off (default) = everyone
  worldFeedVisitorsCanRead: boolean; // 13.060 (Salem A): Quest 115 switch
};

export const SITE_SETTING_DEFAULTS: SiteSettings = {
  advertiseUpTop: true,
  advertiseDownBottom: true,
  defaultStore: 20,
  leftCarouselAds: true,
  rightCarouselAds: true,
  bookScrollbar: true,
  showAccountNumbers: false,
  monthly24thBackground: '',
  monthly24thWords: 'Next Union Event: {date} · 9am to 9pm',
  advertiseUpTopMobile: true,
  mobileUpTopBanners: [],
  storeTitles: {},
  shareAThoughtNeedsLogin: true,
  goLiveNeedsLogin: true,
  gardenBuxGivingTickets: true,
  waterfallReadLinks: true, // README-UnionWaterfall11.md
  waterfallBusinessPaidTiers: false, // README-UnionWaterfall11.md: off until user id 1 switches it on
  // withdrawCryptoOpen: false, // 22.047 (Salem F): ready, off
  frontPageMicNeedsLogin: false,
  worldFeedVisitorsCanRead: true,
};

/** 13.058 (Salem H): the far-right store's title ("Store 15" unless user id 1 renamed it in the Admin Hub). */
export function storeTitle(settings: SiteSettings, number: number) {
  return settings.storeTitles?.[String(number)] || `Store ${String(number).padStart(2, '0')}`;
}

let current: SiteSettings = { ...SITE_SETTING_DEFAULTS };
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(listener => listener());

let loading: Promise<void> | null = null;
export function loadSiteSettings() {
  if (loading) return loading;
  loading = fetch('/api/site-settings', { credentials: 'include', cache: 'no-store' })
    .then(response => (response.ok ? response.json() : null))
    .then((data: { settings?: Partial<SiteSettings> } | null) => {
      if (data?.settings) current = { ...SITE_SETTING_DEFAULTS, ...data.settings };
    })
    .catch(() => undefined)
    .finally(() => { loaded = true; emit(); });
  return loading;
}

export const getSiteSettings = () => current;
export const siteSettingsLoaded = () => loaded;

/** For the Admin Hub after saving: what this page shows stays as loaded (the change applies on the next load). */
export function rememberSavedSettings(next: SiteSettings) {
  saved = next;
  emit();
}
let saved: SiteSettings | null = null;
export const savedSiteSettings = () => saved || current;

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  void loadSiteSettings();
  return () => { listeners.delete(listener); };
};
export function useSiteSettings(): SiteSettings {
  return useSyncExternalStore(subscribe, getSiteSettings, getSiteSettings);
}
export function useSiteSettingsLoaded(): boolean {
  return useSyncExternalStore(subscribe, siteSettingsLoaded, siteSettingsLoaded);
}

/** The next monthly Union event: the 24th. From 12:01 am on the 25th it is next month's 24th (Salem, JJ). */
export function nextUnion24th(now = new Date()) {
  const afterThisMonths = now.getDate() > 24 && !(now.getDate() === 25 && now.getHours() === 0 && now.getMinutes() < 1);
  return new Date(now.getFullYear(), now.getMonth() + (afterThisMonths ? 1 : 0), 24);
}

export function union24thWords(words: string, now = new Date()) {
  const date = nextUnion24th(now).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  const text = words || SITE_SETTING_DEFAULTS.monthly24thWords;
  return text.includes('{date}') ? text.split('{date}').join(date) : `${text} ${date}`;
}
