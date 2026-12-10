// Le service worker de « Mon horaire » (agenceuio.ca/client/v2/employe/) : la coquille de l'app est prise
// au réseau d'abord, puis gardée pour s'ouvrir sans réseau. Jamais une réponse du serveur, jamais une
// autre origine, jamais une requête autre que GET.
const VERSION = 'employe-2026-12-10-2';
const BASE = new URL('./', self.location).pathname;                                   // « /client/v2/employe/ »
const PARTAGE = new URL('../', self.location).pathname;                               // ../app.css, ../js/ui.js…
const POLICE = new URL('../../../assets/fonts/hanken-grotesk.woff2', self.location).pathname;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  const cles = await caches.keys();
  await Promise.all(cles.filter(k => k.startsWith('employe-') && k !== VERSION).map(k => caches.delete(k)));
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin) return;
  const partage = u.pathname.startsWith(PARTAGE) && (u.pathname.endsWith('.css') || u.pathname.endsWith('.js'));
  if (!((u.pathname.startsWith(BASE) && u.pathname !== BASE + 'sw.js') || partage || u.pathname === POLICE)) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    try {
      const rep = await fetch(r);
      if (rep.status === 200 && rep.type === 'basic') cache.put(r, rep.clone()).catch(() => {});
      return rep;
    } catch (err) {
      const nav = r.mode === 'navigate';
      const garde = (await cache.match(r, { ignoreSearch: nav })) || (nav ? await cache.match(BASE, { ignoreSearch: true }) : null);
      if (garde) return garde;
      throw err;
    }
  })());
});
