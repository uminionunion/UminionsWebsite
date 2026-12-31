// README 22.082 (Salem I.3, 2026-12-30): how the uHome-Hub chatrooms #01–#30 look, for each visitor.
// "All the colors that ive clicked through should have gradients similar to the gold and platinum gradients of umiradio … even the fonts
// shouldnt just be plain like this when font button gets clicked. should be gradiented with whatever colors were chosen."
// Every background and every text colour is drawn the way UnionRadio's gold and platinum buttons are (index.css .uhub-radio-gold): a 45°
// gradient that goes dark → the colour → a bright shine → the colour → dark. Backgrounds stay dark enough for light writing; text colours
// stay light enough to read on them.
// ~~10 plain text colours and 30 two-stop backgrounds, and the page's plain hsl() colour by default~~ (out of date, 22.082).
// The visitor's choices (text size, text colour, background colour) are kept in this browser (localStorage), for every chatroom.

type Hsl = { h: number; s: number; l: number };
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));
const hsl = ({ h, s, l }: Hsl) => `hsl(${Math.round(h)} ${Math.round(clamp(s, 0, 100))}% ${Math.round(clamp(l, 0, 100))}%)`;

/** A dark metallic background from one colour (hue + saturation): the gold/platinum stops, kept dark for light writing. */
export function metallicBackground(h: number, s: number): string {
  const sat = clamp(s, 0, 90);
  return `linear-gradient(45deg, ${hsl({ h, s: sat, l: 10 })} 0%, ${hsl({ h, s: sat, l: 22 })} 22%, ${hsl({ h, s: sat * 0.9, l: 38 })} 48%, `
    + `${hsl({ h, s: sat * 0.8, l: 46 })} 62%, ${hsl({ h, s: sat, l: 26 })} 80%, ${hsl({ h, s: sat, l: 12 })} 100%)`;
}
/** A light metallic text gradient from one colour (used with background-clip: text). */
export function metallicInk(h: number, s: number): string {
  const sat = clamp(s, 0, 100);
  return `linear-gradient(45deg, ${hsl({ h, s: sat, l: 68 })} 0%, ${hsl({ h, s: sat, l: 80 })} 25%, ${hsl({ h, s: sat * 0.7, l: 95 })} 50%, `
    + `${hsl({ h, s: sat * 0.5, l: 99 })} 60%, ${hsl({ h, s: sat, l: 84 })} 80%, ${hsl({ h, s: sat, l: 70 })} 100%)`;
}

export type LookChoice = { name: string; h: number; s: number };
/** The backgrounds the palette button steps through (Salem: "nobody will like" a plain green). */
export const BACKGROUND_CHOICES: LookChoice[] = [
  { name: 'Emerald', h: 150, s: 70 }, { name: 'Sapphire', h: 220, s: 75 }, { name: 'Ruby', h: 350, s: 75 }, { name: 'Amethyst', h: 275, s: 60 },
  { name: 'Copper', h: 22, s: 75 }, { name: 'Teal', h: 180, s: 70 }, { name: 'Midnight', h: 235, s: 35 }, { name: 'Gold', h: 45, s: 85 },
  { name: 'Platinum', h: 210, s: 6 }, { name: 'Forest', h: 120, s: 45 }, { name: 'Plum', h: 300, s: 45 }, { name: 'Ocean', h: 200, s: 80 },
  { name: 'Crimson', h: 5, s: 80 }, { name: 'Slate', h: 210, s: 20 }, { name: 'Bronze', h: 33, s: 60 }, { name: 'Jade', h: 160, s: 55 },
  { name: 'Indigo', h: 250, s: 60 }, { name: 'Magenta', h: 320, s: 70 }, { name: 'Olive', h: 70, s: 45 }, { name: 'Cobalt', h: 215, s: 90 },
];
/** The text colours the "T" button steps through. Platinum first: it is the default. */
export const INK_CHOICES: LookChoice[] = [
  { name: 'Platinum', h: 210, s: 8 }, { name: 'Gold', h: 45, s: 95 }, { name: 'Rose', h: 340, s: 90 }, { name: 'Mint', h: 150, s: 75 },
  { name: 'Sky', h: 200, s: 95 }, { name: 'Lavender', h: 265, s: 85 }, { name: 'Peach', h: 22, s: 95 }, { name: 'Lime', h: 85, s: 85 },
  { name: 'Aqua', h: 180, s: 85 }, { name: 'Coral', h: 8, s: 90 }, { name: 'Ice', h: 195, s: 40 }, { name: 'Sunflower', h: 55, s: 100 },
];
/** Anonymous posters keep their orange, now as a gold-orange shine. */
export const ANONYMOUS_INK = metallicInk(28, 100);
/** Each page's own colour, as before (hue = page × 12), now metallic. */
export const pageBackground = (page: number) => metallicBackground(((page - 1) * 12) % 360, 70);

export const SCALE_MIN = 0.8;
export const SCALE_MAX = 2;
export const SCALE_STEP = 0.1;
export const nextScale = (scale: number, direction: 1 | -1) => Math.round(clamp(scale + SCALE_STEP * direction, SCALE_MIN, SCALE_MAX) * 10) / 10;

// 22.083 (Salem, the A options): easyFont (an easy-reading font), contrast (plain white on black), keys (Alt+arrows change rooms, Esc
// closes, / jumps to the message box), bigTaps (larger buttons on phones), lowData (no background pictures, no link previews).
export type ChatLookPrefs = { scale: number; ink: number; background: number | null; tools: boolean;
  easyFont: boolean; contrast: boolean; keys: boolean; bigTaps: boolean; lowData: boolean };
const KEY = 'uhub-chat-look-v1';
export function loadLookPrefs(): ChatLookPrefs {
  const fallback: ChatLookPrefs = { scale: 1, ink: 0, background: null, tools: false, easyFont: false, contrast: false, keys: false, bigTaps: false, lowData: false };
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) || '{}');
    return {
      scale: typeof raw.scale === 'number' ? clamp(raw.scale, SCALE_MIN, SCALE_MAX) : 1,
      ink: Number.isInteger(raw.ink) && raw.ink >= 0 && raw.ink < INK_CHOICES.length ? raw.ink : 0,
      background: Number.isInteger(raw.background) && raw.background >= 0 && raw.background < BACKGROUND_CHOICES.length ? raw.background : null,
      tools: raw.tools === true,
      easyFont: raw.easyFont === true, contrast: raw.contrast === true, keys: raw.keys === true, bigTaps: raw.bigTaps === true, lowData: raw.lowData === true,
    };
  } catch { return fallback; }
}
export function saveLookPrefs(prefs: ChatLookPrefs) {
  try { window.localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* private mode: the choice lasts this visit */ }
}

/** A picture address inside url("…"): only characters that cannot break out of it. */
export const cssUrl = (url: string) => `url("${url.replace(/["\\\n\r]/g, ch => encodeURIComponent(ch))}")`;

export type ChatLook = {
  page: number; title: string; roomTitles: Record<string, string>; roomDescriptions?: Record<string, string>; bg1: string[]; bg2: string; bg3: string; bg4: string; merge: 'none' | 'all' | '1and3';
};
const looks = new Map<number, Promise<ChatLook | null>>();
/** The page's title + background pictures (Admin Hub → 💬 Chatrooms). Fetched once per visit per page. */
export function fetchChatLook(page: number, fresh = false): Promise<ChatLook | null> {
  if (fresh || !looks.has(page)) {
    looks.set(page, fetch(`/api/chatroom-looks/${page}`, { credentials: 'include', cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null)).then(data => (data?.look as ChatLook) || null).catch(() => null));
  }
  return looks.get(page)!;
}
export const CHAT_LOOKS_CHANGED = 'uhub-chat-looks-changed';
export function forgetChatLooks() { looks.clear(); window.dispatchEvent(new Event(CHAT_LOOKS_CHANGED)); }
