// Après une grosse mise à jour, l'app s'ouvre une fois sur l'écran qui a changé et une bulle pointe le vrai bouton.
// « OK » (ou toucher le bouton) la ferme pour de bon. Une seule annonce à la fois : la plus récente.
import { etat } from './etat.js';
import { envoyer } from './api.js';
import { $, el, cleJour, maintenant } from './ui.js';

const CLE = 'uio-v2-nouveaute';

const NOUVEAUTES = [
  {
    id: '2026-12-26-nouveau-dossier',
    si: () => (etat.drapeaux || {}).demenagement === true,      // le métier est su : jamais montrée au mauvais commerce
    jusquau: '2027-02-28',                                      // un client arrivé plus tard n'y verra rien de nouveau
    ecran: '#clients', cible: 'nouveau-dossier', ici: 'Nouveau : pour créer un déménagement vous-même, appuyez sur « Nouveau dossier ».',
  },
];

const compte = () => (etat.compte && etat.compte.client_id) || '';
const surLAppareil = id => { try { return localStorage.getItem(`${CLE}:${compte()}`) === id; } catch (e) { return false; } };
const auServeur = id => envoyer('/portal/espace/nouveaute/vue', { id }).catch(() => { /* renvoyé à la prochaine ouverture */ });

// Le serveur le retient pour tous les appareils du commerce ; celui-ci aussi, au cas où l'envoi se perd.
function marquerVue(id) {
  try { if (!etat.demo) localStorage.setItem(`${CLE}:${compte()}`, id); } catch (e) { /* stockage refusé : le serveur suffit */ }
  auServeur(id);
}

// La personne a déjà touché à l'écran : l'app ne la déplace plus, la bulle attend qu'elle ouvre l'écran elle-même.
let touche = false;
export function suivreGestes() {
  const noter = () => { touche = true; };
  for (const t of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(t, noter, { once: true, capture: true, passive: true });
}

const libre = () => !$('#feuille').open && !document.querySelector('[aria-expanded="true"], .rac-menu')
  && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);

export function annoncerNouveaute() {
  const n = NOUVEAUTES[0];
  const vues = etat.accueil && etat.accueil.nouveautes_vues;
  if (!n || !Array.isArray(vues) || vues.includes(n.id) || cleJour(maintenant()) > n.jusquau || !n.si()) return;
  if (surLAppareil(n.id)) { auServeur(n.id); return; }
  // Ouverte par une notification (#demandes) ou un lien : l'app reste où la personne voulait aller
  if (!touche && ['', '#', '#tableau'].includes(location.hash) && libre()) { location.hash = n.ecran; pointer(n); } else attendreVisite(n);
}

function attendreVisite(n) {
  const arrivee = () => {
    if (location.hash !== n.ecran) return;
    window.removeEventListener('hashchange', arrivee);
    setTimeout(() => pointer(n), 400);                  // « Rechercher un dossier » (appui long) prend le champ avant
  };
  window.addEventListener('hashchange', arrivee);
}

// Le vrai bouton, éclairé, avec une bulle. Le toucher l'ouvre ; toucher ailleurs, Échap ou « OK » ferme la bulle.
async function pointer(n) {
  const trouver = () => $(`#ecran [data-ici="${n.cible}"]`);
  let cible = null;
  for (let i = 0; i < 40 && !cible; i += 1) {
    await new Promise(r => setTimeout(r, 50));
    cible = location.hash === n.ecran && trouver();
  }
  if (!cible || !libre()) { attendreVisite(n); return; }
  cible.scrollIntoView({ block: 'nearest' });
  const ok = el('button', { type: 'button', class: 'bt p' }, 'OK');
  const bulle = el('div', { class: 'nv-bulle', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'nv-ici' }, el('p', { id: 'nv-ici' }, n.ici), ok);
  const lueur = el('div', { class: 'nv-lueur', 'aria-hidden': 'true' });
  const placer = () => {
    cible = trouver();                                  // l'écran a pu être redessiné (fenêtre rétrécie)
    if (!cible) { retirer(); attendreVisite(n); return; }                            // pas encore lue : elle reviendra
    let r = cible.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) { cible.scrollIntoView({ block: 'nearest' }); r = cible.getBoundingClientRect(); }
    const large = document.documentElement.clientWidth;
    const l = Math.min(300, large - 32);
    const gauche = Math.max(16, Math.min(r.right - l, large - 16 - l));
    Object.assign(lueur.style, { left: r.left - 5 + 'px', top: r.top - 5 + 'px', width: r.width + 10 + 'px', height: r.height + 10 + 'px' });
    Object.assign(bulle.style, { left: gauche + 'px', top: r.bottom + 18 + 'px', width: l + 'px' });
    bulle.style.setProperty('--nv-x', r.left + r.width / 2 - gauche + 'px');
  };
  const rendre = () => { fermer(); const c = trouver(); if (c) c.focus({ preventScroll: true }); };
  const dehors = e => {
    if (bulle.contains(e.target)) return;
    if (!cible.contains(e.target)) { e.preventDefault(); e.stopPropagation(); }      // le voile n'ouvre pas ce qu'il couvre
    fermer();
  };
  const touche = e => {
    if (e.key === 'Escape') rendre();
    else if (e.key === 'Tab') { e.preventDefault(); ok.focus(); }                    // un seul bouton dans la bulle
  };
  const figer = e => e.preventDefault();                 // l'écran ne défile pas sous la bulle
  function fermer() { retirer(); marquerVue(n.id); }
  function retirer() {
    lueur.remove(); bulle.remove();
    window.removeEventListener('resize', placer);
    window.removeEventListener('scroll', placer, true);
    window.removeEventListener('hashchange', fermer);
    document.removeEventListener('click', dehors, true);
    document.removeEventListener('keydown', touche);
    for (const t of ['wheel', 'touchmove']) document.removeEventListener(t, figer);
  }
  ok.addEventListener('click', rendre);
  document.body.append(lueur, bulle);
  placer();
  window.addEventListener('resize', placer);
  window.addEventListener('scroll', placer, true);
  window.addEventListener('hashchange', fermer);
  document.addEventListener('click', dehors, true);
  document.addEventListener('keydown', touche);
  for (const t of ['wheel', 'touchmove']) document.addEventListener(t, figer, { passive: false });
  ok.focus({ preventScroll: true });
}
