/* Keeps the app shell on the device, so the last scorecard opens with no network. Scores themselves are saved by the app. */
const CACHE = 'krikbuzz-shell-v1';
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const page = await fetch('/', { cache: 'no-store' });
    const html = await page.clone().text();
    await cache.put('/', page);
    const files = [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)].map((m) => m[1]);
    await Promise.all(files.map((f) => cache.add(f).catch(() => {})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api') || url.pathname === '/ws') return;
  // Browsers fetch video in pieces, which can't be saved here. Offline, the app just skips the film.
  if (url.pathname.endsWith('.mp4')) return;
  if (e.request.mode === 'navigate') {
    // Fresh page when online, saved page when not.
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try { const res = await fetch(e.request); if (res.ok) await cache.put('/', res.clone()); return res; } catch { return (await cache.match('/')) ?? Response.error(); }
    })());
    return;
  }
  // Built files have a hash in their name, so a saved copy is always the right one.
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const saved = await cache.match(e.request);
    if (saved && /_expo|assets/.test(url.pathname)) return saved;
    try { const res = await fetch(e.request); if (res.ok) await cache.put(e.request, res.clone()); return res; } catch { return saved ?? Response.error(); }
  })());
});
