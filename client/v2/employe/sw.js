// Le service worker de « Mon horaire » (agenceuio.ca/client/v2/employe/) : la coquille de l'app est prise
// au réseau d'abord, puis gardée pour s'ouvrir sans réseau. Jamais une réponse du serveur, jamais une
// autre origine, jamais une requête autre que GET.
const VERSION = 'employe-2026-12-12-1';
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

// Notifications de l'employé (horaire publié, quart modifié ou annulé, congé, rappel la veille).
// Le contenu vient du serveur (employes_avis.py) ; le lien ne mène qu'à un écran de l'app.
const ICONE = new URL('../../../assets/app/icone-192.png', self.location).pathname;
const BADGE = new URL('../../../assets/app/badge-96.png', self.location).pathname;
const LIEN_RE = /^#(horaire|dispos|conges|compte)$/;
const lienDe = t => (typeof t === 'string' && LIEN_RE.test(t) ? t : '#horaire');

self.addEventListener('push', e => {
  let avis = {};
  try { avis = (e.data && e.data.json()) || {}; } catch (err) { avis = {}; }
  e.waitUntil(self.registration.showNotification(String(avis.titre || 'Mon horaire').slice(0, 90), {
    body: String(avis.corps || '').slice(0, 300), tag: String(avis.tag || 'horaire').slice(0, 60),
    icon: ICONE, badge: BADGE, timestamp: Number(avis.quand) || Date.now(),
    data: { lien: lienDe(avis.url) },
  }));
});

// Touchée : l'app déjà ouverte va au bon écran ; sinon, elle s'ouvre dessus.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const lien = lienDe((e.notification.data || {}).lien);
  e.waitUntil((async () => {
    const fenetres = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const ouverte = fenetres.find(f => new URL(f.url).pathname.startsWith(BASE));
    if (ouverte) {
      try { await ouverte.focus(); } catch (err) { /* le navigateur garde la main */ }
      ouverte.postMessage({ type: 'uio-aller', lien });
      return;
    }
    if (self.clients.openWindow) await self.clients.openWindow(BASE + lien);
  })());
});
