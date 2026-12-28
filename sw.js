/*
 * Service worker: makes the whole app (both riwayas, fonts, icons) work offline.
 *
 * - On install, every file is downloaded into the cache (~3.4 MB).
 * - Requests are answered from the cache immediately, and refreshed from the
 *   network in the background, so updates show up on the next launch.
 * - Bump VERSION to force every phone to drop its old cache and re-download.
 */
const VERSION = 'v1';
const CACHE = `random-ayah-${VERSION}`;
const ASSETS = [
  './',
  './index.html',
  './css/style.css',
  './js/app.js',
  './js/selection.js',
  './data/hafs.js',
  './data/warsh.js',
  './fonts/kfgqpc-hafs.woff2',
  './fonts/kfgqpc-warsh.woff2',
  './manifest.webmanifest',
  './icons/icon-32.png',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('random-ayah-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  const isPage = req.mode === 'navigate';
  // Background refresh from the network (also the fallback when nothing is cached yet).
  const network = fetch(req).then(async (res) => {
    if (res.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(isPage ? './index.html' : req, res.clone());
    }
    return res;
  });
  event.waitUntil(network.catch(() => {}));

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = (await cache.match(req, { ignoreSearch: true })) || (isPage && (await cache.match('./index.html')));
      if (cached) return cached;
      try {
        return await network;
      } catch {
        return Response.error();
      }
    })()
  );
});
