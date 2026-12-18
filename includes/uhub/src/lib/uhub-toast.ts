// 13.056 (Salem D): one small toast for the uHub in the site's grey + orange colours (same box as the cart toast, README 13.056).
// showUhubToast('Min Upload Time: 7-Seconds Please') — shows for 3.5 s, bottom right; a new one replaces the old one.
// 22.044 (Salem A): + options. tone 'black' = the dark toast (the cart toast's colours on black, white text), `swatch` = a small square of
// a colour beside the words (the Million-Pixel "you claimed a pixel" toast), `ms` = how long it stays.
let timer: number | undefined;
export type UhubToastOptions = { tone?: 'orange' | 'black'; swatch?: string; ms?: number; title?: string };
export function showUhubToast(message: string, options: UhubToastOptions = {}) {
  if (typeof document === 'undefined') return;
  let toast = document.getElementById('uhub-orange-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'uhub-orange-toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.setAttribute('data-uhub-toast', '');
    (document.querySelector('.uhub-root') || document.body).appendChild(toast);
  }
  toast.replaceChildren();
  const swatch = options.swatch && /^#[0-9a-fA-F]{6}$/.test(options.swatch) ? options.swatch : null;
  if (options.title || swatch) {
    // Built with text nodes only (never innerHTML), so nothing in the message can become markup.
    if (swatch) {
      const square = document.createElement('span');
      square.className = 'uhub-toast-swatch';
      square.style.background = swatch;
      square.setAttribute('aria-hidden', 'true');
      toast.appendChild(square);
    }
    const words = document.createElement('span');
    words.className = 'uhub-toast-words';
    if (options.title) {
      const title = document.createElement('b');
      title.className = 'uhub-toast-title';
      title.textContent = options.title;
      words.appendChild(title);
    }
    words.appendChild(document.createTextNode(message));
    toast.appendChild(words);
  } else {
    toast.textContent = message;
  }
  toast.className = `uhub-cart-toast ${options.tone === 'black' ? 'uhub-toast-black' : 'uhub-toast-orange'}`;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => toast?.remove(), options.ms ?? 3500);
}
