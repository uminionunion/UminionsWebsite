// README 22.083 (MiiiiniPatchUpdate, Salem 2026-12-31): small pieces of the chat window that need no React. Each is tested by text in
// uhub-api/tests/chatrooms-22083.test.mjs (the rules mirror the server's, which has the final word).
//   looksPersonal()     the personal-info warning: a phone number, an email address or a street address asks "This is public, send anyway?"
//   hasLinkText()       guests can't post links (the server refuses them too); used to warn before sending
//   drafts              the draft keeper: unsent text stays in each room's box (this browser, 7 days) if the window or the app closes
//   outbox              send later when signal returns: messages typed offline wait as "sending…" and go out when the connection is back
//   buzz()              the delivered tap: a light vibration when your own message has gone out (phones that allow it)
//   translateMessages() the translate button in A: Chrome's built-in Translator when the browser has it, otherwise the browser's own
//                       Translate (the page is marked translatable, and the help line says where the button is)

// ---------------------------------------------------------------- personal-info warning
const PHONE = /(?:\+?\d[\s().-]{0,2}){9,15}\d/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const STREET = /\b\d{1,6}\s+(?:[A-Za-z0-9.'-]+\s){0,4}(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|way|place|pl|terrace|circle|cir|highway|hwy|parkway|pkwy)\b\.?/i;
const UMIMAIL = /@umimail\.com\b/i;
/** What kind of personal detail the text seems to hold ('phone' | 'email' | 'address'), or null. umiMail addresses are public on purpose. */
export function looksPersonal(text: string): 'phone' | 'email' | 'address' | null {
  const value = String(text || '');
  if (EMAIL.test(value) && !UMIMAIL.test(value.match(EMAIL)?.[0] || '')) return 'email';
  const phone = value.match(PHONE)?.[0];
  if (phone && phone.replace(/\D/g, '').length >= 10 && !/^\d{4}-\d{2}-\d{2}/.test(phone.trim())) return 'phone';
  if (STREET.test(value)) return 'address';
  return null;
}

// ---------------------------------------------------------------- links (guests)
const TLDS = 'com|net|org|io|co|us|uk|de|me|info|biz|app|dev|gg|tv|ly|xyz|site|online|shop|link|store|live|club|top|ru|cn|in|ca|au|fr|es|it|nl|be|ch|se|no|fi|pl|br|mx|jp|kr|ai|to|cc|su|ws';
const LINK = new RegExp(`(https?:\\/\\/|\\bwww\\.|\\b[a-z0-9-]{2,63}\\.(${TLDS})(\\/|\\b))`, 'i');
export const hasLinkText = (text: string) => LINK.test(String(text || ''));

// ---------------------------------------------------------------- draft keeper
const DRAFT_KEY = 'uhub-chat-drafts-v1';
const DRAFT_DAYS = 7;
type Drafts = Record<string, { text: string; at: number }>;
const readDrafts = (): Drafts => { try { return JSON.parse(window.localStorage.getItem(DRAFT_KEY) || '{}') || {}; } catch { return {}; } };
export const drafts = {
  get(room: string): string { const d = readDrafts()[room]; return d && Date.now() - d.at < DRAFT_DAYS * 86_400_000 ? d.text : ''; },
  set(room: string, text: string) {
    try {
      const all = readDrafts();
      for (const [key, d] of Object.entries(all)) if (Date.now() - d.at > DRAFT_DAYS * 86_400_000) delete all[key];
      if (text.trim()) all[room] = { text: text.slice(0, 10_000), at: Date.now() }; else delete all[room];
      window.localStorage.setItem(DRAFT_KEY, JSON.stringify(all));
    } catch { /* private mode: no draft keeper */ }
  },
};

// ---------------------------------------------------------------- outbox (send later when signal returns)
const OUTBOX_KEY = 'uhub-chat-outbox-v1';
export type OutboxItem = { id: string; room: string; content: string; isAnonymous: boolean; replyToId?: number; threadParentId?: number; at: number };
export const OUTBOX_MAX = 20;
export const OUTBOX_DAYS = 1;
export const outbox = {
  all(): OutboxItem[] {
    try {
      const list = JSON.parse(window.localStorage.getItem(OUTBOX_KEY) || '[]');
      return Array.isArray(list) ? list.filter((i: OutboxItem) => Date.now() - i.at < OUTBOX_DAYS * 86_400_000) : [];
    } catch { return []; }
  },
  save(list: OutboxItem[]) { try { window.localStorage.setItem(OUTBOX_KEY, JSON.stringify(list.slice(-OUTBOX_MAX))); } catch { /* ignore */ } },
  add(item: Omit<OutboxItem, 'id' | 'at'>): OutboxItem {
    const full = { ...item, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, at: Date.now() };
    outbox.save([...outbox.all(), full]);
    return full;
  },
  remove(id: string) { outbox.save(outbox.all().filter(i => i.id !== id)); },
};

// ---------------------------------------------------------------- delivered tap
export function buzz() { try { (navigator as any).vibrate?.(15); } catch { /* not allowed */ } }

// ---------------------------------------------------------------- translate (the A button)
export const TRANSLATE_HELP = "Your browser's Translate button translates the chat: Chrome or Edge: right-click → Translate to your language (or the translate icon in the address bar). Safari on iPhone: the aA button → Translate. Samsung Internet: ☰ → Translate.";
/** Translates each text with Chrome's built-in Translator (Chrome 138+ on computers). null = this browser has none: use TRANSLATE_HELP. */
export async function translateMessages(texts: string[], target = (navigator.language || 'en').slice(0, 2)): Promise<string[] | null> {
  const T = (globalThis as any).Translator;
  const D = (globalThis as any).LanguageDetector;
  if (!T?.create || !D?.create) return null;
  try {
    const detector = await D.create();
    const made = new Map<string, any>();
    const out: string[] = [];
    for (const text of texts) {
      const [best] = await detector.detect(text);
      const source = best?.detectedLanguage;
      if (!source || source === target || source === 'und') { out.push(text); continue; }
      if (!made.has(source)) {
        const ok = await T.availability({ sourceLanguage: source, targetLanguage: target }).catch(() => 'unavailable');
        made.set(source, ok === 'unavailable' ? null : await T.create({ sourceLanguage: source, targetLanguage: target }));
      }
      const translator = made.get(source);
      out.push(translator ? await translator.translate(text) : text);
    }
    return out;
  } catch { return null; }
}

// ---------------------------------------------------------------- phone share menu → a room (?uhubshare=1&text=…)
const SHARE_KEY = 'uhub-chat-shared-text';
/** The site was opened from the phone's share menu (PWA share_target or the Android app): keep the text for the next chat window. */
export function takeSharedFromAddress(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    // The Android app sends ?uhubshare=1&text=…; the installed web app's share menu (manifest share_target, GET) sends only title/text/url.
    if (params.get('uhubshare') !== '1' && !params.has('text') && !params.has('url')) return null;
    const text = [params.get('title'), params.get('text'), params.get('url')].filter(Boolean).join('\n').trim().slice(0, 2000);
    params.delete('uhubshare'); params.delete('title'); params.delete('text'); params.delete('url');
    const rest = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
    if (text) window.sessionStorage.setItem(SHARE_KEY, text);
    return text || null;
  } catch { return null; }
}
export function peekSharedText(): string { try { return window.sessionStorage.getItem(SHARE_KEY) || ''; } catch { return ''; } }
export function clearSharedText() { try { window.sessionStorage.removeItem(SHARE_KEY); } catch { /* ignore */ } }

// ---------------------------------------------------------------- invite links (?uhubinvite=<token>)
const INVITE_KEY = 'uhub-chat-invite';
export function takeInviteFromAddress(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('uhubinvite');
    if (!token || !/^[A-Za-z0-9_-]{16,40}$/.test(token)) return null;
    params.delete('uhubinvite');
    const rest = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
    window.sessionStorage.setItem(INVITE_KEY, token);
    return token;
  } catch { return null; }
}
export function peekInvite(): string { try { return window.sessionStorage.getItem(INVITE_KEY) || ''; } catch { return ''; } }
export function clearInvite() { try { window.sessionStorage.removeItem(INVITE_KEY); } catch { /* ignore */ } }
