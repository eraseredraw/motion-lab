/* REAL-TIME MOTION LAB — offline shell service worker.
 * Camera/video streams and exported blobs are never cached or transmitted.
 */
const CACHE = 'motionlab-shell-v3';
const CORE = [
  './',
  './index.html',
  './extract.html',
  './manifest.webmanifest',
  './extract-manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/extract-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const key = new URL(url.pathname, self.location.origin).href;
      try {
        const res = await fetch(req);
        if (res.ok) {
          const cache = await caches.open(CACHE);
          cache.put(key, res.clone());
        }
        return res;
      } catch {
        return (await caches.match(key)) ?? (await caches.match('./index.html')) ?? (await caches.match('./')) ?? Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && (url.pathname.endsWith('.js') || url.pathname.endsWith('.css') ||
        url.pathname.endsWith('.png') || url.pathname.endsWith('.webmanifest') ||
        url.pathname.endsWith('.woff2'))) {
      cache.put(req, res.clone());
    }
    return res;
  })());
});
