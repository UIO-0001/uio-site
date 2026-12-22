// L'app est gardée sur l'appareil, une version à la fois (../coquille.js) : elle s'ouvre sans attendre le réseau. À chaque
// ouverture, le navigateur cherche une version plus récente et l'installe en arrière-plan. Elle prend la place toute seule
// si personne n'a encore touché à l'écran, ou après une minute en arrière-plan ; sinon un message offre « Actualiser », et
// elle sera là à la prochaine ouverture.
import { annoncer } from './ui.js';

const CALME_MS = 8000;             // l'ouverture : recharger ne dérange personne
const REPOS_MS = 60000;            // en arrière-plan (un appel, Messages et Maps y passent aussi : pas avant)
const RELIRE_MS = 60 * 60000;      // une app restée ouverte : une vérification par heure, à son retour

const versionDe = sw => new Promise(ok => {
  const canal = new MessageChannel();
  canal.port1.onmessage = e => ok(String(e.data));
  setTimeout(() => ok(''), 3000);
  sw.postMessage('version', [canal.port2]);
});

// adresse : celle de sw.js (Trusted Types) ; version : celle de cette page ; occupe() : une saisie ou un envoi en cours
export async function tenirAJour({ adresse, version, occupe }) {
  const sw = navigator.serviceWorker;
  const debut = Date.now();
  let touche = false, change = false, verifiee = debut, repos = 0;
  const toucher = () => { touche = true; };
  for (const t of ['pointerdown', 'keydown']) window.addEventListener(t, toucher, { once: true, capture: true });

  const reg = await sw.register(adresse, { scope: './' }).catch(() => null);
  if (!reg) return;                                                  // refusé (stockage bloqué) : l'app marche en ligne
  const prendre = () => { change = true; if (reg.waiting) reg.waiting.postMessage('prendre-la-place'); };
  sw.addEventListener('controllerchange', () => { if (change) location.reload(); });

  const prete = async () => {
    const neuf = reg.waiting;
    if (!neuf || !sw.controller) return;                             // la toute première installation
    if (await versionDe(neuf) === version) { neuf.postMessage('prendre-la-place'); return; }                   // cette page l'a déjà
    if (!touche && Date.now() - debut < CALME_MS) prendre();
    else if (!document.hidden) annoncer('Une nouvelle version est prête.', { neutre: true, duree: 12000, action: { libelle: 'Actualiser', fn: prendre } });
  };
  prete();
  reg.addEventListener('updatefound', () => {
    const neuf = reg.installing;
    if (neuf) neuf.addEventListener('statechange', () => { if (neuf.state === 'installed') prete(); });
  });
  const verifier = () => { verifiee = Date.now(); reg.update().catch(() => { /* hors ligne */ }); };
  setTimeout(verifier, 2000);

  document.addEventListener('visibilitychange', () => {
    clearTimeout(repos);
    if (document.hidden) repos = setTimeout(() => { if (document.hidden && reg.waiting && !occupe()) prendre(); }, REPOS_MS);
    else if (Date.now() - verifiee > RELIRE_MS) verifier();
  });
}
