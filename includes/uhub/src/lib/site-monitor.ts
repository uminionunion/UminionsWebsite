// README 13.044 (2026-12-13, Salem): the browser half of SITE HEALTH (product analytics). Anonymous on purpose:
//   - a random id for this browser tab only (sessionStorage), never the account, never an address
//   - clicks: the button's id / aria-label / title, else its short text (numbers longer than 3 digits are hidden)
//   - time on page: how long each window (the top open dialog, else "uHub front page") was on screen while the tab was visible
//   - page speed: time to first byte, first paint, largest paint, page loaded
//   - browser errors: the message and where (so broken pages show up on the Errors page)
// Sent in one small batch every 60 s and when the tab is hidden (navigator.sendBeacon) to POST /api/monitor/beacon.
// Nothing at all is sent when the browser asks not to be tracked (Global Privacy Control / Do Not Track), except errors.
// 13.046: + 'memebox' (a MemeBox button, by name) and 'memeview' (a MemeBox post was on screen 2 s; its number only).
// 22.038: + 'pixel' (a Million-Pixel#23 button, by name; counts only).
type Ev = { k: 'click' | 'view' | 'vital' | 'error' | 'funnel' | 'memebox' | 'memeview' | 'pixel' | 'garden' | 'waterfall'; n: string; a?: string; ms?: number; p?: string };

const ENDPOINT = '/api/monitor/beacon';
const FLUSH_MS = 60_000;
const MAX_QUEUE = 100; // 13.046: was 60 (MemeBox views share the batch now; the server takes up to 100)

let started = false;
const queue: Ev[] = [];

const nav = navigator as Navigator & { globalPrivacyControl?: boolean; doNotTrack?: string };
export const optedOut = () => nav.globalPrivacyControl === true || nav.doNotTrack === '1';

/** 13.055: also used by UnionRadio's "I'm here" note (radio-engine.ts), so both count the same tab once. */
export function sessionId() {
  try {
    let id = sessionStorage.getItem('uhub-health-session');
    if (!id) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 16);
      sessionStorage.setItem('uhub-health-session', id);
    }
    return id;
  } catch { return null; }
}
const device = () => (window.matchMedia('(pointer: coarse)').matches ? (Math.min(screen.width, screen.height) < 600 ? 'phone' : 'tablet') : 'desktop');
const tidy = (text: string | null | undefined, max = 60) => (text || '').replace(/\s+/g, ' ').replace(/\d{4,}/g, '#').trim().slice(0, max);

function push(event: Ev) {
  if (event.k !== 'error' && optedOut()) return;
  if (queue.length >= MAX_QUEUE) queue.shift();
  queue.push(event);
}

function flush(useBeacon = false) {
  if (!queue.length) return;
  const body = JSON.stringify({ s: sessionId(), d: device(), ev: queue.splice(0, MAX_QUEUE) });
  try {
    if (useBeacon && navigator.sendBeacon) navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'application/json' }));
    else void fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true, credentials: 'same-origin' }).catch(() => {});
  } catch { /* never disturb the page */ }
}

// ---------- which window is on screen ----------
function dialogName(el: Element): string {
  const label = el.getAttribute('aria-label');
  if (label) return tidy(label);
  const by = el.getAttribute('aria-labelledby');
  const titled = by ? document.getElementById(by.split(' ')[0]) : el.querySelector('h1, h2, h3');
  return tidy(titled?.textContent) || 'a window';
}
function currentView(): string {
  const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]')).filter(el => (el as HTMLElement).offsetParent !== null || getComputedStyle(el).position === 'fixed');
  const top = dialogs[dialogs.length - 1];
  return top ? dialogName(top) : 'uHub front page';
}
let viewName = '';
let viewSince = 0;
function closeView() {
  if (viewName && viewSince) {
    const ms = performance.now() - viewSince;
    if (ms >= 500) push({ k: 'view', n: viewName, ms: Math.round(ms) });
  }
  viewSince = 0;
}
function checkView() {
  if (document.visibilityState !== 'visible') { closeView(); return; }
  const name = currentView();
  if (name !== viewName || !viewSince) { closeView(); viewName = name; viewSince = performance.now(); }
}

// ---------- clicks ----------
function clickName(target: Element): { name: string; area: string } | null {
  const el = target.closest('button, a, [role="button"], [role="tab"], [role="menuitem"], summary') as HTMLElement | null;
  if (!el || el.closest('input, textarea, [contenteditable="true"]')) return null;
  const id = el.id && !/^radix-|:r/.test(el.id) ? el.id : '';
  const name = tidy(id || el.getAttribute('data-track') || el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent, 60);
  if (!name) return null;
  // 13.046: a part of the page can name itself (data-track-area="UmiMatch" / "MemeBox"), so its clicks are counted under it.
  const part = el.closest('[data-track-area]')?.getAttribute('data-track-area');
  const dialog = el.closest('[role="dialog"], [role="alertdialog"]');
  return { name, area: part ? tidy(part) : dialog ? dialogName(dialog) : 'uHub front page' };
}

// ---------- page speed ----------
function vitals() {
  try {
    const navEntry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (navEntry) {
      push({ k: 'vital', n: 'Time to first byte', ms: Math.round(navEntry.responseStart) });
      if (navEntry.loadEventEnd > 0) push({ k: 'vital', n: 'Page loaded', ms: Math.round(navEntry.loadEventEnd) });
    }
    const paint = performance.getEntriesByName('first-contentful-paint')[0];
    if (paint) push({ k: 'vital', n: 'First paint', ms: Math.round(paint.startTime) });
    let lcp = 0;
    const observer = new PerformanceObserver(list => { for (const entry of list.getEntries()) lcp = entry.startTime; });
    observer.observe({ type: 'largest-contentful-paint', buffered: true });
    const report = () => { if (lcp) push({ k: 'vital', n: 'Largest paint', ms: Math.round(lcp) }); lcp = 0; observer.disconnect(); };
    addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') report(); }, { once: true });
    setTimeout(report, 15_000);
  } catch { /* older browsers */ }
}

/** README 13.045: a step of the sign-up funnel (the server counts each step once per visit per day). */
export function trackFunnel(step: 'opened uHub') {
  push({ k: 'funnel', n: step });
}

/** README 13.046: a MemeBox button was used (only the names the server knows are counted; see memebox-stats.ts). */
export function trackMemeBox(action: string) {
  push({ k: 'memebox', n: action });
}
/** README 22.038: a Million-Pixel#23 button was used (only the names in million-pixel-stats.ts MILLION_PIXEL_ACTIONS are counted). */
export function trackMillionPixel(action: string) {
  push({ k: 'pixel', n: action });
}
/** README 22.041: a TheGardenBux button was used (only the names in gardenbux-stats.ts GARDENBUX_ACTIONS are counted). */
export function trackGardenBux(action: string) {
  push({ k: 'garden', n: action });
}
/** README-UnionWaterfall11.md (V5.01.01): a UnionWaterfall#11 button was used (only the names in waterfall-stats.ts WATERFALL_ACTIONS are counted). */
export function trackWaterfall(action: string) {
  push({ k: 'waterfall', n: action });
}
const memeViewsSent = new Set<string>();
/** README 13.046: a MemeBox post was on screen for 2 seconds. Sent once per post per tab per day (the server checks again). */
export function trackMemeView(postId: number | string) {
  const id = String(postId);
  if (!/^\d{1,10}$/.test(id)) return;
  const key = `${new Date().toISOString().slice(0, 10)}|${id}`;
  if (memeViewsSent.has(key) || memeViewsSent.size > 5000) return;
  memeViewsSent.add(key);
  push({ k: 'memeview', n: id });
}

export function startSiteMonitor() {
  if (started || typeof window === 'undefined') return;
  started = true;
  document.addEventListener('click', event => {
    const found = event.target instanceof Element ? clickName(event.target) : null;
    if (found) push({ k: 'click', n: found.name, a: found.area });
  }, { capture: true, passive: true });
  window.addEventListener('error', event => {
    // 21.031: the error's stack too (when the browser gives one), so Traffic → Error traces can show where it happened
    const place = `${event.filename ? event.filename.split('/').pop() : ''}:${event.lineno || 0}:${event.colno || 0}`;
    const stack = tidy((event.error as { stack?: string } | undefined)?.stack, 1400);
    push({ k: 'error', n: tidy(event.message, 300) || 'Script error', a: stack ? `at ${place}\n${stack}` : place, p: location.pathname });
  });
  window.addEventListener('unhandledrejection', event => {
    const reason = event.reason as { message?: string; stack?: string } | string | undefined;
    const message = typeof reason === 'string' ? reason : reason?.message || 'Unhandled promise rejection';
    push({ k: 'error', n: tidy(message, 300), a: typeof reason === 'object' ? tidy(reason?.stack, 1500) : undefined, p: location.pathname });
  });
  setInterval(checkView, 2000);
  setInterval(() => { checkView(); closeView(); flush(); }, FLUSH_MS);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { closeView(); flush(true); } else checkView();
  });
  addEventListener('pagehide', () => { closeView(); flush(true); });
  if (document.readyState === 'complete') setTimeout(vitals, 0); else addEventListener('load', () => setTimeout(vitals, 0), { once: true });
  checkView();
}
