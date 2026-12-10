// L'ancien service worker de /client/fusion/ : il se retire. Les fenêtres ouvertes vont à /client/,
// qui a son propre service worker (et ses notifications).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('fusion-')) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: 'window' })) {
    const u = new URL(c.url);
    c.navigate('/client/' + u.search + u.hash).catch(() => {});
  }
})()));
