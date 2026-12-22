// Partagé par les service workers des deux apps : l'espace client (sw.js) et « Mon horaire » (employe/sw.js).
//
// La coquille : chaque version (la page et tous ses fichiers) est gardée en entier sur l'appareil, puis servie de là,
// sans attendre le réseau. Un déploiement installe la version suivante à côté, complète ou pas du tout, jamais un
// mélange des deux ; js/version.js dit quand elle prend la place. Jamais une réponse du serveur
// (uio-backend.onrender.com), jamais une autre origine, jamais une requête autre que GET.
//   version  : le nom de la version, écrit aussi dans la page (« ?v= ») ; il change à CHAQUE mise en ligne
//   prefixe  : le début du nom de toutes les versions de cette app
//   fichiers : ceux que la page ne nomme pas (importés plus tard)
//   ailleurs : une page de ce dossier qui a son propre service worker
self.garderCoquille = ({ version, prefixe, fichiers = [], ailleurs = '' }) => {
  const PAGE = new URL('./', self.location).href;
  const AILLEURS = ailleurs && new URL(ailleurs, PAGE).href;

  // « ?sw= » : une adresse neuve à chaque version, donc jamais une vieille copie (navigateur, GitHub Pages)
  async function prendre(adresse) {
    const u = new URL(adresse);
    u.searchParams.set('sw', version);
    const r = await fetch(u, { cache: 'reload', credentials: 'omit' });
    if (r.status === 404) return null;                              // un fichier retiré : le reste s'installe
    if (!r.ok || r.redirected) throw new Error(`${r.status} ${adresse}`);
    // Une réponse sans l'adresse « ?sw= » : un module importe les autres d'après la sienne
    return new Response(await r.blob(), { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } });
  }

  self.addEventListener('install', e => e.waitUntil((async () => {
    const page = await prendre(PAGE);
    const html = page ? await page.clone().text() : '';
    if (!html.includes(version)) throw new Error('La page est d’une autre version');      // déploiement en cours : reprise plus tard
    const noms = [...html.matchAll(/<(?:link|script)\b[^>]*?\s(?:href|src)="([^"]+)"/g)].map(m => m[1]);
    const adresses = [...new Set([...noms, ...fichiers].map(n => new URL(n, PAGE).href))].filter(a => new URL(a).origin === self.location.origin);
    const reponses = await Promise.all(adresses.map(prendre));
    const cache = await caches.open(version);
    await Promise.all(adresses.map((a, i) => reponses[i] && cache.put(a, reponses[i])));
    await cache.put(PAGE, page);
  })()));

  self.addEventListener('activate', e => e.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter(k => k.startsWith(prefixe) && k !== version).map(k => caches.delete(k)));
    await self.clients.claim();
  })()));

  self.addEventListener('message', e => {
    if (e.data === 'version' && e.ports[0]) e.ports[0].postMessage(version);
    if (e.data === 'prendre-la-place') self.skipWaiting();
  });

  async function servir(adresse, requete) {
    try {
      const garde = await (await caches.open(version)).match(adresse);
      if (garde) return garde;
    } catch (err) { /* stockage illisible : le réseau */ }
    return fetch(requete);
  }

  const dehors = new Set();                       // les pages d'ailleurs, le temps que leur service worker s'installe
  self.addEventListener('fetch', e => {
    const r = e.request, u = new URL(r.url);
    if (r.method !== 'GET' || u.origin !== self.location.origin) return;
    if (r.mode !== 'navigate') { if (!dehors.has(e.clientId)) e.respondWith(servir(r.url, r)); return; }
    const page = u.origin + u.pathname;
    if (page === PAGE || page === PAGE + 'index.html') e.respondWith(servir(PAGE, r));
    else if (AILLEURS && page.startsWith(AILLEURS)) dehors.add(e.resultingClientId);
  });
};

// Les notifications : le contenu vient du serveur ; lienDe ne laisse passer qu'un écran de l'app.
// Touchée : l'app déjà ouverte va au bon écran ; sinon, elle s'ouvre dessus.
self.recevoirAvis = ({ titre, tag, lienDe, ailleurs = '', renotify = false }) => {
  const PAGE = new URL('./', self.location).href;
  const AILLEURS = ailleurs && new URL(ailleurs, PAGE).href;
  self.addEventListener('push', e => {
    let avis = {};
    try { avis = (e.data && e.data.json()) || {}; } catch (err) { avis = {}; }
    e.waitUntil(self.registration.showNotification(String(avis.titre || titre).slice(0, 90), {
      body: String(avis.corps || '').slice(0, 300), tag: String(avis.tag || tag).slice(0, 60), renotify,
      icon: '/assets/app/icone-192.png', badge: '/assets/app/badge-96.png', timestamp: Number(avis.quand) || Date.now(),
      data: { lien: lienDe(avis.url) },
    }));
  });
  self.addEventListener('notificationclick', e => {
    e.notification.close();
    const lien = lienDe((e.notification.data || {}).lien);
    e.waitUntil((async () => {
      const fenetres = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const ouverte = fenetres.find(f => f.url.startsWith(PAGE) && !(AILLEURS && f.url.startsWith(AILLEURS)));
      if (ouverte) {
        try { await ouverte.focus(); } catch (err) { /* le navigateur garde la main */ }
        ouverte.postMessage({ type: 'uio-aller', lien });
        return;
      }
      if (self.clients.openWindow) await self.clients.openWindow(PAGE + lien);
    })());
  });
};
