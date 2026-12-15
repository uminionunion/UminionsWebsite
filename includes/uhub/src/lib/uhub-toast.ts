// 13.056 (Salem D): one small toast for the uHub in the site's grey + orange colours (same box as the cart toast, README 13.056).
// showUhubToast('Min Upload Time: 7-Seconds Please') — shows for 3.5 s, bottom right; a new one replaces the old one.
let timer: number | undefined;
export function showUhubToast(message: string) {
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
  toast.textContent = message;
  toast.className = 'uhub-cart-toast uhub-toast-orange';
  window.clearTimeout(timer);
  timer = window.setTimeout(() => toast?.remove(), 3500);
}
