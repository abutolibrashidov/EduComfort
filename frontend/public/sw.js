/*
 * EduComfort service worker: makes the site installable as an app and keeps it usable on a bad connection.
 *  - page loads always go to the network first (a new deploy is picked up at once);
 *    with no connection the last loaded page, or offline.html, is shown
 *  - built files under /assets/ have a content hash in their name, so they are served from the cache
 *  - API calls, uploads and anything from another site are never cached
 */
const VERSION = 'v1';
const PAGES = `edu-pages-${VERSION}`;
const ASSETS = `edu-assets-${VERSION}`;
const OFFLINE = '/offline.html';
const PRECACHE = [OFFLINE, '/icon-192.png', '/favicon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(PAGES).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== PAGES && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api') || url.pathname.startsWith('/uploads')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(PAGES).then((c) => c.put('/', copy)); }
          return res;
        })
        .catch(async () => (await caches.match('/')) || (await caches.match(OFFLINE))),
    );
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((hit) => hit || fetch(request).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(ASSETS).then((c) => c.put(request, copy)); }
        return res;
      })),
    );
  }
});
