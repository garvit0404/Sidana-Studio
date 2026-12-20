// Sidana Studios — Hardened PWA Service Worker (Strict Public-Static Allowlist ONLY)
// SECURITY: NEVER cache HTML pages, authenticated routes, /invite/*, /dashboard,
// /admin, /access-photos, /api/*, /uploads/*, query-string URLs, or private media.

const CACHE_NAME = 'sidana-studios-static-v2';

const PUBLIC_STATIC_ALLOWLIST = new Set([
  '/manifest.json',
  '/favicon.ico',
  '/icons/icon-192.svg',
  '/icons/icon-512.svg',
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(Array.from(PUBLIC_STATIC_ALLOWLIST)))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  // Purge ALL legacy caches (including v1 caches that may have held private routes)
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (key !== CACHE_NAME) {
              return caches.delete(key);
            }
            return Promise.resolve();
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

function isCacheablePublicAsset(request, url) {
  if (request.method !== 'GET') return false;
  if (url.origin !== self.location.origin) return false;
  // Never cache anything carrying query strings (e.g. invitation tokens)
  if (url.search && url.search.length > 0) return false;

  const p = url.pathname;
  if (PUBLIC_STATIC_ALLOWLIST.has(p)) return true;
  if (p.startsWith('/_next/static/')) return true;
  if (p.startsWith('/images/') && /\.(webp|png|jpe?g|svg)$/i.test(p)) return true;
  return false;
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Strict allowlist: everything not explicitly public static bypasses the service worker
  if (!isCacheablePublicAsset(event.request, url)) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    })
  );
});
