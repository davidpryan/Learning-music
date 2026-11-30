// Offline cache: network-first for the page, cache-first for hashed assets.
// Every file of the build is stored at install, including parts the app fetches later (screens opened for the first
// time, synth mode, the piece library, the music engraver), so all of it works offline once the app has been opened.
const CACHE = 'learning-music-v3';
const ASSETS = []; // filled in by the build (vite.config.ts); empty in development
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', ...ASSETS].map((u) => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    // drop built files from older releases (anything else kept, such as piano samples, stays)
    if (ASSETS.length) {
      const keep = new Set(ASSETS.map((u) => new URL(u, self.registration.scope).href)), cache = await caches.open(CACHE);
      for (const req of await cache.keys()) if (/\/assets\//.test(req.url) && !keep.has(req.url.split('?')[0])) await cache.delete(req);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request);
    if (hit && /\/assets\//.test(e.request.url)) return hit;
    try { const res = await fetch(e.request); if (res.ok) cache.put(e.request, res.clone()); return res; }
    catch (err) { if (hit) return hit; throw err; }
  })());
});
