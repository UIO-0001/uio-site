// Le service worker de l'espace client v2 (agenceuio.ca/client/v2/, version d'essai).
// Coquille : les fichiers de /client/ et la police sont pris au réseau d'abord, puis gardés pour
// ouvrir l'app sans réseau. Jamais une réponse du serveur (uio-backend.onrender.com), jamais une
// autre origine, jamais une requête autre que GET. Notifications : celles de notifs_clients.py.
const VERSION = 'clientv2-2026-12-11-10';
const BASE = new URL('./', self.location).pathname;                                   // « /client/ »
const POLICE = new URL('../../assets/fonts/hanken-grotesk.woff2', self.location).pathname;
const ICONE = new URL('../../assets/app/icone-192.png', self.location).pathname;
const BADGE = new URL('../../assets/app/badge-96.png', self.location).pathname;
const LIEN_RE = /^#[a-z][a-z0-9_/-]{0,60}$/;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', e => e.waitUntil((async () => {
  const cles = await caches.keys();
  await Promise.all(cles.filter(k => k.startsWith('clientv2-') && k !== VERSION).map(k => caches.delete(k)));
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin) return;
  const coquille = (u.pathname.startsWith(BASE) && u.pathname !== BASE + 'sw.js') || u.pathname === POLICE;
  if (!coquille) return;
  e.respondWith(reseauDabord(r));
});

async function reseauDabord(requete) {
  const cache = await caches.open(VERSION);
  try {
    const reponse = await fetch(requete);
    if (reponse.status === 200 && reponse.type === 'basic') cache.put(requete, reponse.clone()).catch(() => {});
    return reponse;
  } catch (err) {
    const navigation = requete.mode === 'navigate';
    const garde = (await cache.match(requete, { ignoreSearch: navigation }))
      || (navigation ? (await cache.match(BASE, { ignoreSearch: true })) || (await cache.match(BASE + 'index.html', { ignoreSearch: true })) : null);
    if (garde) return garde;
    throw err;
  }
}

// Le lien d'une notification : « #paiements » ou « /client/#paiements » (les anciens « #demandes »
// mènent au tableau de bord, voir app.js).
function lienDe(brut) {
  const t = typeof brut === 'string' ? brut : '';
  const h = t.startsWith(BASE) ? t.slice(BASE.length) : t;
  return LIEN_RE.test(h) ? h : '#tableau';
}

self.addEventListener('push', e => {
  let avis = {};
  try { avis = (e.data && e.data.json()) || {}; } catch (err) { avis = {}; }
  e.waitUntil(self.registration.showNotification(String(avis.titre || 'Espace client').slice(0, 90), {
    body: String(avis.corps || '').slice(0, 300), tag: String(avis.tag || 'demande').slice(0, 60), renotify: true,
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
