/* EMTIAZ PWA Service Worker
   - Network-first for HTML/navigation so published updates are not hidden.
   - Cache-first for static assets after first successful load.
   - Never cache Firebase/database/API requests or non-GET requests.
*/
'use strict';
const CACHE_PREFIX = 'emtiaz-shell-v1';
const SHELL_CACHE = `${CACHE_PREFIX}-shell`;
const ASSET_CACHE = `${CACHE_PREFIX}-assets`;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    try {
      const shellUrl = self.registration.scope;
      const response = await fetch(shellUrl, { cache: 'reload' });
      if (response && response.ok) await cache.put(shellUrl, response);
    } catch (_) {}
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) &&
      ![SHELL_CACHE, ASSET_CACHE].includes(key)).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Cloud data must always be fetched live; never serve cached database responses.
  if (/firebaseio\.com$/.test(url.hostname) ||
      /googleapis\.com$/.test(url.hostname) ||
      /firebasestorage\.app$/.test(url.hostname) ||
      /\/(auth|token|oauth)/i.test(url.pathname)) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const live = await fetch(request);
        if (live && live.ok && url.origin === self.location.origin) {
          const cache = await caches.open(SHELL_CACHE);
          cache.put(request, live.clone());
        }
        return live;
      } catch (_) {
        const cache = await caches.open(SHELL_CACHE);
        return (await cache.match(request)) ||
               (await cache.match(self.registration.scope)) ||
               new Response('التطبيق غير متاح دون اتصال. افتحه مرة واحدة مع الإنترنت أولاً.', {
                 status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
               });
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(ASSET_CACHE);
    const cached = await cache.match(request);
    const refresh = fetch(request).then(response => {
      if (response && (response.ok || response.type === 'opaque')) {
        cache.put(request, response.clone());
      }
      return response;
    }).catch(() => cached);
    return cached || refresh;
  })());
});
