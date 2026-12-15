// Service worker (8.7): caches every file of this version on install, serves cache-first,
// drops old caches on activate. VERSION and FILES are filled in by the build (vite.config.ts).
/// <reference lib="webworker" />
const sw = self as unknown as ServiceWorkerGlobalScope;
const VERSION = '__SW_VERSION__';
const FILES: string[] = JSON.parse('__SW_FILES__');
const CACHE = `waterbearer-${VERSION}`;

sw.addEventListener('install', (e: ExtendableEvent) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

sw.addEventListener('activate', (e: ExtendableEvent) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('waterbearer-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => sw.clients.claim()),
  );
});

sw.addEventListener('message', (e: ExtendableMessageEvent) => {
  if (e.data === 'skipWaiting') void sw.skipWaiting();
});

sw.addEventListener('fetch', (e: FetchEvent) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== sw.location.origin) return;
  const key = req.mode === 'navigate' ? '/' : url.pathname;
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const hit = await c.match(key, { ignoreSearch: true });
      if (hit) return hit;
      try {
        return await fetch(req);
      } catch {
        return (await c.match('/')) ?? Response.error();
      }
    }),
  );
});
