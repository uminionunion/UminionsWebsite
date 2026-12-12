// README 13.038 (2026-12-12, Quest 25): small types and helpers shared by the uHub (MainUhubFeatureV001ForMyProfileModal.tsx)
// and the Admin Hub (AdminHub.tsx). Moved here unchanged so the two files never import each other.
export interface CaptionStyle {
  color?: string;
  bold?: boolean;
  italic?: boolean;
  size?: number;
}

export interface ManagedCarouselItem {
  id?: number;
  image_url: string;
  title?: string | null;
  description?: string | null;
  price?: string | null;
  website?: string | null;
  button_number?: number | null;
  isUrl?: boolean;
  style?: CaptionStyle;
}

export type ManagedCarouselSlot = 'left-top' | 'left' | 'right' | 'cover' | 'bottom' | 'center';
export type ManagedCarouselAdminTarget = 'left' | 'right' | 'cover' | 'bottom' | 'center';

export const parseCaptionStyle = (description?: string | null): CaptionStyle => {
  try {
    const parsed = JSON.parse(description || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};


export const isAcceptedCaptionUrl = (value: string) => /^(https?:\/\/|www\.)/i.test(value.trim());
export const normalizeCaptionUrl = (value: string) => /^www\./i.test(value.trim()) ? ('https://' + value.trim()) : value.trim();

export const getManagedCarouselLimit = (slot: ManagedCarouselSlot) => slot === 'center' ? 49 : 10;

export type UHomeHubButtonSetting = { number: number; title: string; image_url: string };
export const uHomeHubButtonsChangedEvent = 'uhub:uhome-hub-buttons-changed';
export const UHOME_HUB_TITLE_MAX = 40;
