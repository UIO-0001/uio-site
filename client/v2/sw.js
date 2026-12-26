// Le service worker de l'espace client (agenceuio.ca/client/v2/) : la coquille gardée sur l'appareil et les
// notifications de notifs_clients.py. Le détail est dans coquille.js.
// VERSION change à CHAQUE mise en ligne qui touche client/v2 (jamais une valeur déjà servie), ici et partout dans
// index.html (« ?v= ») : sans elle, un appareil qui a déjà l'app garde l'ancienne.
const VERSION = 'clientv2-2026-12-26-2';
importScripts('coquille.js?v=' + VERSION);
/* global garderCoquille, recevoirAvis */

garderCoquille({
  version: VERSION, prefixe: 'clientv2-', ailleurs: 'employe/',
  fichiers: ['js/demo.js', 'js/demo-employes.js', 'js/demo-soumissions.js', '../../assets/logo/uio-icone-clair.png', '../../assets/logo/uio-icone-sombre.png'],
});

// « #paiements », « /client/v2/#paiements » (les anciens « #demandes » mènent au tableau de bord, voir app.js)
const LIEN_RE = /^#[a-z][a-z0-9_/-]{0,60}$/;
function lienDe(brut) {
  const t = typeof brut === 'string' ? brut : '', h = t.slice(Math.max(0, t.indexOf('#')));
  return LIEN_RE.test(h) ? h : '#tableau';
}
recevoirAvis({ titre: 'Espace client', tag: 'demande', lienDe, ailleurs: 'employe/', renotify: true });
