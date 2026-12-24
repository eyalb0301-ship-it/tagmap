/* TagMap service worker.
 * Offline: home, steps, tutorial, demo, settings, saved demo replays. Never cached: /api (positions, lobbies, personal data). */
const V = 'tagmap-1';
const SHELL = `${V}-shell`;
const TILES = `${V}-tiles`;
const TILE_LIMIT = 700;
const PAGES = ['/', '/steps', '/tutorial', '/demo', '/settings', '/news', '/replays', '/replays/view'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    const assets = new Set(['/manifest.webmanifest', '/maplibre/maplibre-gl-worker.mjs', '/maplibre/maplibre-gl-shared.mjs', '/icons/logo.webp', '/icons/icon-192.png', '/icons/favicon.png']);
    await Promise.all(PAGES.map(async (p) => {
      const res = await fetch(p, { cache: 'reload' });
      if (!res.ok) return;
      const html = await res.clone().text();
      await cache.put(p, res);
      // File names carry a build hash, so the list is read from the pages themselves.
      for (const m of html.matchAll(/\/_next\/static\/[^"'\\\s)<>]+\.(?:js|css|woff2)/g)) assets.add(m[0]);
    }));
    // The rest of the map code loads on demand and is not named in the HTML. The app fetches it once this worker is ready.
    await Promise.all([...assets].map((a) => cache.add(a).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('tagmap-') && !k.startsWith(V)) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function cacheFirst(req, name, limit) {
  const cache = await caches.open(name);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) {
    await cache.put(req, res.clone());
    if (limit) {
      const keys = await cache.keys();
      if (keys.length > limit) await Promise.all(keys.slice(0, keys.length - limit).map((k) => cache.delete(k)));
    }
  }
  return res;
}

async function daily(req) {
  const cache = await caches.open(TILES);
  const at = `${req.url}?at`;
  const [hit, when] = await Promise.all([cache.match(req), cache.match(at)]);
  if (hit && when && Date.now() - Number(await when.text()) < 86_400_000) return hit;
  try {
    const res = await fetch(req);
    if (!res.ok) return hit ?? res;
    await Promise.all([cache.put(req, res.clone()), cache.put(at, new Response(String(Date.now())))]);
    return res;
  } catch (err) {
    if (hit) return hit;
    throw err;
  }
}

async function networkFirst(req, key) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req);
    if (res.ok && PAGES.includes(key)) await cache.put(key, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(key)) ?? (await cache.match('/'));
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const { request: req } = e;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // The index names the current edition of the map. Old editions are taken offline, so it is looked up again once a day.
  if (url.hostname === 'tiles.openfreemap.org' && url.pathname === '/planet') return e.respondWith(daily(req));
  if (url.hostname === 'tiles.openfreemap.org') return e.respondWith(cacheFirst(req, TILES, TILE_LIMIT));
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') return e.respondWith(networkFirst(req, url.pathname));
  if (/^\/(_next\/static|icons|maplibre)\//.test(url.pathname) || url.pathname === '/manifest.webmanifest') e.respondWith(cacheFirst(req, SHELL));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.openWindow(e.notification.data || '/'));
});
