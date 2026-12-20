// Sidana Studios — Production Progressive Web App Service Worker
// CACHING POLICY: App-Shell Only.
// SECURITY GUARD: NEVER cache private images, biometrics, API mutations, or download grants.

const CACHE_NAME = 'sidana-studios-shell-v1';

// Static assets safe to cache for app-shell
const SHELL_ASSETS = [
  '/',
  '/manifest.json',
  '/favicon.ico',
  '/icons/icon-192.svg',
  '/icons/icon-512.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(SHELL_ASSETS);
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // STRICT PRIVACY RULES: Never intercept or cache sensitive endpoints
  const isPrivateMedia = url.pathname.startsWith('/api/media/') || url.pathname.startsWith('/uploads/');
  const isApiRequest = url.pathname.startsWith('/api/');
  const isBiometric = url.pathname.includes('biometric') || url.pathname.includes('selfie');
  const isDownload = url.pathname.includes('download') || url.pathname.includes('grant');
  const isMutating = ['POST', 'PUT', 'DELETE', 'PATCH'].includes(event.request.method);

  if (isPrivateMedia || isApiRequest || isBiometric || isDownload || isMutating) {
    // Network-only, completely bypassing cache
    return;
  }

  // App-shell assets: Network-first with cache fallback
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const responseToCache = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });
        }
        return response;
      })
      .catch(() => {
        return caches.match(event.request);
      })
  );
});
