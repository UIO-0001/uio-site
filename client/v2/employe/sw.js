// Le service worker de « Mon horaire » (agenceuio.ca/client/v2/employe/) : la coquille gardée sur l'appareil et les
// notifications de l'employé (employes_avis.py : horaire publié, quart modifié ou annulé, congé, rappel la veille).
// Le détail est dans ../coquille.js. VERSION change à CHAQUE mise en ligne qui touche client/v2 (jamais une valeur
// déjà servie), ici et partout dans index.html (« ?v= ») : sans elle, un téléphone qui a déjà l'app garde l'ancienne.
const VERSION = 'employe-2026-12-23-3';
importScripts('../coquille.js?v=' + VERSION);
/* global garderCoquille, recevoirAvis */

garderCoquille({ version: VERSION, prefixe: 'employe-', fichiers: ['../js/demo-employes.js'] });

const LIEN_RE = /^#(horaire|dispos|conges|compte)$/;
recevoirAvis({ titre: 'Mon horaire', tag: 'horaire', lienDe: t => (typeof t === 'string' && LIEN_RE.test(t) ? t : '#horaire') });
