// Pass Go Offline Service Worker
// Caches the app shell, WASM engine, and 3D GLB assets for offline single-player play.
const CACHE_NAME = 'pass-go-v1';
const PRECACHE_URLS = [
  '/',
  '/manifest.webmanifest',
  '/icon.svg',
  '/assets/models/char-pip.glb',
  '/assets/models/char-mochi.glb',
  '/assets/models/char-bram.glb',
  '/assets/models/char-zuzu.glb',
  '/assets/models/char-koda.glb',
  '/assets/models/char-vesper.glb',
  '/assets/models/char-tango.glb',
  '/assets/models/char-nori.glb',
  '/assets/models/house.glb',
  '/assets/models/hotel.glb',
  '/assets/models/die.glb',
  '/assets/models/card.glb',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS).catch(() => {})),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/ws') || url.pathname === '/healthz') return;

  // Cache-first for immutable hashed assets and 3D models/WASM
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then(
        (cached) =>
          cached ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, copy));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Network-first with cache fallback for HTML / SPA routes
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((c) => c || caches.match('/'))),
  );
});
