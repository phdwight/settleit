const CACHE_NAME = 'settleit-v10';
const CORE_ASSETS = [
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

function extractAppAssetUrls(htmlText, scopeUrl) {
  const urls = new Set();
  const basePath = new URL(scopeUrl).pathname.replace(/\/$/, '');
  const regex = /\/_next\/static\/[^"'\s<>)\\;,\]]+/g;
  let match = regex.exec(htmlText);
  while (match !== null) {
    const rawPath = match[0];
    const resolvedPath =
      basePath && !rawPath.startsWith(basePath + '/')
        ? `${basePath}${rawPath}`
        : rawPath;
    urls.add(new URL(resolvedPath, self.location.origin).href);
    match = regex.exec(htmlText);
  }
  return Array.from(urls);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.allSettled(
        CORE_ASSETS.map((asset) => cache.add(new Request(asset, { cache: 'reload' })))
      );

      const indexResponse = await fetch(new Request('./', { cache: 'reload' }));
      if (!indexResponse || !indexResponse.ok) {
        throw new Error('Failed to fetch app shell during service worker install');
      }

      await cache.put('./', indexResponse.clone());
      await cache.put(self.registration.scope, indexResponse.clone());

      const html = await indexResponse.text();
      const staticUrls = extractAppAssetUrls(html, self.registration.scope);
      await Promise.all(
        staticUrls.map(async (url) => {
          const res = await fetch(url);
          if (!res || !res.ok) {
            throw new Error(`Failed to precache asset: ${url}`);
          }
          await cache.put(url, res);
        })
      );

      // Activate immediately only on first install; updates wait for user confirmation.
      if (!self.registration.active) {
        self.skipWaiting();
      }
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  // Navigation requests: network-first, falling back to cached shell.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const cloned = response.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then((cache) =>
                Promise.all([
                  cache.put(event.request, cloned.clone()),
                  cache.put(self.registration.scope, cloned),
                ])
              )
            );
          }
          return response;
        })
        .catch(async () => {
          const cached =
            (await caches.match(event.request)) ||
            (await caches.match('./')) ||
            (await caches.match(self.registration.scope));
          return cached || Response.error();
        })
    );
    return;
  }

  // Immutable hashed Next.js bundles: cache-first for instant offline launch.
  if (url.pathname.includes('/_next/static/')) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response && response.status === 200) {
            const cloned = response.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, cloned))
            );
          }
          return response;
        });
      })
    );
    return;
  }

  // Other same-origin GET assets: network-first with cache fallback.
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const cloned = response.clone();
          event.waitUntil(
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, cloned))
          );
        }
        return response;
      })
      .catch(async () => (await caches.match(event.request)) || Response.error())
  );
});
