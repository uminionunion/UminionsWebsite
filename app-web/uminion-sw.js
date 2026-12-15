// README 21.017 (V3.06): the website's service worker. It makes www.uminion.com installable as an app (phones and computers)
// and shows a friendly "you're offline" page when there is no connection. Deliberately small and careful:
//   - it NEVER stores or answers for anything private or live: the uHub API, logins, WooCommerce cart/checkout/account,
//     WordPress admin, chat sockets, uploads and media streams always go straight to the server;
//   - pages are always fetched fresh from the server first (no stale pages after a deploy);
//   - only the offline page and the app icons are kept, under a versioned name. Changing VERSION drops the old copies.
// Undo: delete this file and the <link rel="manifest"> / serviceWorker lines in front-page.php; browsers that installed it
// remove it on their next visit because /uminion-sw.js then answers 404 (see the "unregister" note in README 21.017).
const VERSION = 'uminion-app-v1';
const KEEP = ['/offline.html', '/app-icons/icon-192.png', '/app-icons/icon-512.png'];

// Addresses that must always go to the network, untouched.
const NEVER = [
  /^\/api\//, /^\/data\//, /^\/socket\.io\//, /^\/pantry-api\//,
  /^\/wp-admin\//, /^\/wp-login\.php/, /^\/wp-json\//, /^\/xmlrpc\.php/,
  /^\/cart\/?/, /^\/checkout\/?/, /^\/my-account\/?/, /^\/shop\/?/, /^\/product\//,
  /^\/uploads\//, /^\/uploadsSecondary\//,
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(VERSION).then(cache => cache.addAll(KEEP)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(names.filter(name => name.startsWith('uminion-app-') && name !== VERSION).map(name => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (NEVER.some(pattern => pattern.test(url.pathname))) return;
  if (url.search.includes('rest_route=') || url.search.includes('wc-ajax=') || url.search.includes('add-to-cart=')) return;
  if (request.headers.has('range')) return;

  // Pages: always the server's latest; the offline page only when the network is down.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')));
    return;
  }
  // The few kept files (icons, offline page): from the kept copy, else the network.
  if (KEEP.includes(url.pathname)) {
    event.respondWith(caches.match(request).then(kept => kept || fetch(request)));
  }
  // Everything else: the browser's normal behaviour (Apache's cache headers already handle pictures and the uHub bundle).
});
