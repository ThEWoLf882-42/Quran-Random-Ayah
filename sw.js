/*
 * Service worker: makes the whole app (both riwayas, fonts, icons) work offline.
 *
 * - On install, every file is downloaded into the cache (~3.4 MB).
 * - Requests are answered from the cache immediately, and revalidated from the
 *   network in the background, so updates show up on the next launch even
 *   without bumping VERSION.
 * - Page navigations ("/" and "/index.html") all share the single "./index.html"
 *   cache entry so home-screen launches always receive updated HTML.
 * - Bump VERSION whenever adding/removing files or to force an immediate
 *   full refresh of every cached asset.
 */
const VERSION = 'v5';
const CACHE = `random-ayah-${VERSION}`;
const INDEX = './index.html';
const ASSETS = [
  INDEX,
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
  './icons/bg-pattern.png',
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
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  const isPage = req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
  const cacheKey = isPage ? INDEX : req;
  const isImmutable = url.pathname.includes('/fonts/');

  // Background refresh from the network (also the fallback when nothing is cached yet).
  const netReq = isPage
    ? new Request(INDEX, { cache: 'no-cache' })
    : isImmutable
      ? req
      : new Request(req.url, { cache: 'no-cache' });

  const network = fetch(netReq).then(async (res) => {
    if (res.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(cacheKey, res.clone());
    }
    return res;
  });
  event.waitUntil(network.catch(() => {}));

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const cached = isPage ? await cache.match(INDEX) : await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      try {
        return await network;
      } catch {
        return Response.error();
      }
    })()
  );
});
