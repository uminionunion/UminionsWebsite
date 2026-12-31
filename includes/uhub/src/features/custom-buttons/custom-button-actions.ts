import { hasNoUmiMatch } from '@/lib/umimatch-access'; // 22.039
import { getBanState, showBanNotice, UMIMATCH_BAN_TEXT } from '@/lib/ban-status';
// What each of the 10,000 Customizable-Buttons DOES when clicked (13.041, moved out of MainUhubFeatureV001ForMyProfileModal.tsx;
// README section 3). Every click goes through here: the grid buttons, the cover/bottom banners and adverts
// (`activateBannerButton` in the hub file), so a button behaves the same wherever it is opened from.
// The hub hands in the things a button may change (CustomButtonContext); nothing else is touched.
// To give a button a job: add a branch below (check the page too, many numbers are only meant for one page), then its
// look in ./CustomButtonGrid.tsx. Page/slot positions are in ./custom-button-pages.ts.
import { CUSTOM_BUTTON_PAGE_COUNT, isNextPageButton, isPreviousPageButton } from './custom-button-pages';
import { nextProjectorKind, requestUploadKind } from '../unionradio/radio-upload-pick';
import { featuresOpenNow, mayUseMillionPixel, mayUseGardenBux } from '@/lib/features-open'; // 22.042
import { ownButtonPress } from './own-button'; // 22.060: each button's own file

type Setter<T> = (value: T | ((current: T) => T)) => void;
export type FeatureIcons = { heart: boolean; palm: boolean; lion: boolean; microphone: boolean; steeringWheel?: boolean; movie?: boolean; [key: string]: boolean | undefined };

export interface CustomButtonContext {
  user: { id: number; is_high_high_high_admin?: number; is_limited_admin?: number } | null | undefined;
  aboutEnabled: boolean;              // About Us page switched on (button 9998)
  termsEnabled: boolean;              // Terms of Use & Service page switched on (button 9999)
  areFeatureIconsActive: FeatureIcons;
  setCustomizableButtonPage: (page: number) => void;
  handleTopLeftButtonClick: (kind: 'friends' | 'settings') => void;
  setIsButton18Active: Setter<boolean>;
  setIsSnakeModalOpen: (open: boolean) => void;
  setOpenSitePage: (page: 'about' | 'terms') => void;
  setAreProfileSurfacesOpaque: Setter<boolean>;
  setAreFeatureIconsActive: Setter<FeatureIcons>;
  setMobileSection: (section: any) => void;
  setCenterView: (view: string) => void;
  setBroadcastView: Setter<string>;
  setIsQuadrantsModalOpen: (open: boolean) => void;
  openRadio?: (tab: 'air' | 'schedule' | 'archive' | 'favorites' | 'mine') => void; // 13.059 (button 15)
  openWaterfall?: () => void; // README-UnionWaterfall11.md (v5.01.02): button 20 on page 2 = TheWaterfallButton (UnionWaterfall#11)
  openGardenBux?: () => void; // 22.041 (button 14 for user id 1)
  closeHub?: () => void; // 22.071 (Salem, 2026-12-27): button 25 closes the uHub before it opens umiRO
}

/** Runs button `buttonNumber` as if it were clicked on button page `page`. */
export const runCustomButton = (buttonNumber: number | string, page: number, ctx: CustomButtonContext) => {
  const { user } = ctx;
  // README-UnionWaterfall11.md (v5.01.02, Salem): button 20 on page 2 = TheWaterfallButton (it was button 24 in V5.01.01).
  if (page === 2 && buttonNumber === 20) {
    ctx.openWaterfall?.();
    return;
  }
  if (typeof buttonNumber === 'string') {
    if (isPreviousPageButton(buttonNumber)) ctx.setCustomizableButtonPage(Math.max(1, page - 1));
    else if (isNextPageButton(buttonNumber)) ctx.setCustomizableButtonPage(Math.min(CUSTOM_BUTTON_PAGE_COUNT, page + 1));
    return;
  }
  // Switched-off buttons: 6 (always), 4 and 14 (except user 1, until the Million-Pixel switch is on; 22.042), About/Terms while
  // their page is off (except top admins). ~~(buttonNumber === 4 && user?.id !== 1)~~ (out of date, 22.042)
  const open = featuresOpenNow();
  if ((page === 1 && (buttonNumber === 6 || (buttonNumber === 4 && !mayUseMillionPixel(user?.id, open)) || (buttonNumber === 14 && !mayUseGardenBux(user?.id, open)))) ||
    (page === 715 && ((buttonNumber === 9998 && !ctx.aboutEnabled) || (buttonNumber === 9999 && !ctx.termsEnabled)) && user?.is_high_high_high_admin !== 1)) return;
  // 22.060 (Salem): a button's own file (10,000buttons/…/ButtonNNNNN.tsx) may have its own job (`press`); it goes first, after the
  // switched-off rules above. No file has one yet, so every button still does what follows.
  const own = ownButtonPress(buttonNumber);
  if (own && own(ctx, page) === true) return;
  // 1 Friends, 7 Settings (members only)
  if (page === 1 && (buttonNumber === 1 || buttonNumber === 7)) {
    if (user) ctx.handleTopLeftButtonClick(buttonNumber === 1 ? 'friends' : 'settings');
    return;
  }
  // 18 Snake
  if (buttonNumber === 18) {
    ctx.setIsButton18Active(current => {
      ctx.setIsSnakeModalOpen(!current);
      return !current;
    });
    return;
  }
  // 22.041 (Salem): button 14 opens TheGardenBux. ~~for user id 1 only (for now); everyone else still gets the GitHub link below.~~
  // (out of date, 22.042: everyone once the Million-Pixel switch is on; the GitHub link moved to button 24.)
  if (page === 1 && buttonNumber === 14 && mayUseGardenBux(user?.id, open) && ctx.openGardenBux) {
    ctx.openGardenBux();
    return;
  }
  // Page 1 buttons that open another website in a new tab
  const externalLinks: Record<number, string> = {
    2: 'https://github.com/uminionunion/UminionsWebsite/discussions/13',
    9: 'https://whatsYORstory.com',
    10: 'https://www.facebook.com/share/g/1FMa6xWVmQ/',
    11: 'https://www.facebook.com/share/g/1EfPw4uW8k/',
    12: 'https://www.facebook.com/share/g/1PD9kge6ZL/',
    13: 'https://github.com/uminionunion/UminionsWebsite/discussions/13',
    // ~~14: 'https://github.com/uminionunion/UminionsWebsite',~~ (out of date, 22.042: moved to button 24, page 2)
  };
  // ~~22.042 (Salem): the wrench (GitHub link) is button 24 now, on button page 2, so 14 can be the bee for everyone.~~
  // (out of date: button 24 was the wrench, then the umiRO window for a day. Salem, 2026-12-25: umiRO is not part of the uHub;
  // it opens from the front page's "Play umiRO?" button. Button 24 is a plain custom button again. The GitHub link is the
  // "Code" button at the top of button page 1.)
  if (page === 1 && externalLinks[buttonNumber]) {
    window.open(externalLinks[buttonNumber], '_blank', 'noopener,noreferrer');
    return;
  }
  // 9998 About Us, 9999 Terms of Use & Service (page 715)
  if (page === 715 && (buttonNumber === 9998 || buttonNumber === 9999)) {
    ctx.setOpenSitePage(buttonNumber === 9998 ? 'about' : 'terms');
    return;
  }
  // 10000 the main Uminion website
  if (page === 715 && buttonNumber === 10000) {
    window.open('https://www.uminion.com', '_blank', 'noopener,noreferrer');
    return;
  }
  // 8 see-through hub on/off
  if (page === 1 && buttonNumber === 8) {
    ctx.setAreProfileSurfacesOpaque(prev => !prev);
    return;
  }
  // 3 UmiMatch#22, 4 Million-Pixel#23, 5 Find-a-Pantry#13: shown in the centre; clicking again goes back to UnionNews#14
  if (page === 1 && [3, 4, 5].includes(buttonNumber)) {
    // README 13.047 (Salem): a member removed from UmiMatch keeps the uHub, but UmiMatch shows the notice instead of opening.
    if (buttonNumber === 3 && hasNoUmiMatch(user)) return; // 22.039 (Salem): UmiMatch never opens for uA (user id 10), from any button or banner
    if (buttonNumber === 3 && !ctx.areFeatureIconsActive.heart && getBanState().umimatchBanned) { showBanNotice(UMIMATCH_BAN_TEXT); return; }
    const key = buttonNumber === 3 ? 'heart' : buttonNumber === 4 ? 'palm' : 'lion';
    const nextState = !ctx.areFeatureIconsActive[key];
    ctx.setMobileSection('front');
    ctx.setAreFeatureIconsActive(prev => ({ ...prev, heart: false, palm: false, lion: false, microphone: false, [key]: nextState }));
    ctx.setCenterView('broadcasts');
    ctx.setBroadcastView(nextState ? buttonNumber === 3 ? 'UmiMatch#22' : buttonNumber === 4 ? 'Million-Pixel#23' : 'Find-a-Pantry#13' : 'UnionNews#14');
    return;
  }
  // 13.059 (Salem B.2.6): 15 = the projector: UnionRadio#15 → My Broadcasts with the form on Go-Live!; the next click unionTV#15, then
  // Go-Live! again, and so on.
  if (page === 1 && buttonNumber === 15) {
    ctx.openRadio?.('mine');
    requestUploadKind(nextProjectorKind());
    return;
  }
  // 10011 Beta Button (users 1 and 2 only)
  if (page === 715 && buttonNumber === 10011 && (user?.id === 1 || user?.id === 2)) {
    ctx.setMobileSection('front');
    ctx.setCenterView('broadcasts');
    ctx.setBroadcastView(current => current === 'Beta-Button-10,011' ? 'UnionNews#14' : 'Beta-Button-10,011');
    return;
  }
  ctx.setAreFeatureIconsActive(prev => ({
    ...prev,
    heart: buttonNumber === 3 ? !prev.heart : prev.heart,
    palm: buttonNumber === 4 ? !prev.palm : prev.palm,
    lion: buttonNumber === 5 ? !prev.lion : prev.lion,
    microphone: buttonNumber === 6 ? !prev.microphone : prev.microphone,
    steeringWheel: buttonNumber === 7 ? !prev.steeringWheel : prev.steeringWheel,
    movie: buttonNumber === 15 ? !prev.movie : prev.movie,
  }));
  // Any other page-1 button opens the stores window.
  if (page === 1 && ![3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16].includes(buttonNumber)) ctx.setIsQuadrantsModalOpen(true);
};
