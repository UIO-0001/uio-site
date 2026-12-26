// « Nouveauté » : après une grosse mise à jour, une feuille l'annonce à l'ouverture de l'app, une seule fois.
// « Voir où c'est » mène à l'écran et pointe le vrai bouton ; « OK » ferme. Une seule annonce à la fois : la plus récente.
import { etat } from './etat.js';
import { $, el, ouvrirFeuille } from './ui.js';

const CLE = 'uio-v2-nouveaute';

const NOUVEAUTES = [
  {
    id: '2026-12-26-nouveau-dossier',
    si: () => (etat.drapeaux || {}).demenagement === true,      // le métier est su : jamais montrée au mauvais commerce
    titre: 'Nouveau : créez vos déménagements vous-même',
    texte: 'Choisissez un forfait, puis la date : la soumission se prépare automatiquement. Le déménagement s’ajoute à l’horaire une fois le dépôt payé.',
    image: () => [['Client', 'Marie Exemple'], ['Forfait', '3 déménageurs'], ['Date', 'ven. 18 déc., 9 h'], ['Soumission', 'Prête à envoyer']],
    ecran: '#clients', cible: 'nouveau-dossier', ici: 'Pour créer un déménagement, appuyez sur « Nouveau dossier ».',
  },
];

const compte = () => (etat.compte && etat.compte.client_id) || '';
function vue() { try { return localStorage.getItem(`${CLE}:${compte()}`) || ''; } catch (e) { return ''; } }
function marquerVue(id) { if (etat.demo) return; try { localStorage.setItem(`${CLE}:${compte()}`, id); } catch (e) { /* reviendra */ } }

export function annoncerNouveaute() {
  const n = NOUVEAUTES[0];
  if (!n || !etat.accueil || !n.si() || vue() === n.id || etat.route.nom !== 'tableau') return;
  // Un geste déjà commencé (feuille, menu, recherche) passe avant : l'annonce attendra la prochaine ouverture
  if ($('#feuille').open || document.querySelector('[aria-expanded="true"], .rac-menu') || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
  let montrer = false;
  const f = ouvrirFeuille({
    titre: n.titre, fermer: 'Fermer', focusChamp: false,
    apres: () => { $('#feuille').classList.remove('nouveaute'); marquerVue(n.id); if (montrer) pointer(n); },
    construire(corps, feuille) {
      corps.append(
        el('div', { class: 'nv-image', 'aria-hidden': 'true' },
          el('div', { class: 'nv-carte' },
            n.image().map(([l, v]) => el('div', { class: 'nv-l' }, el('span', null, l), el('b', null, v))))),
        el('p', { class: 'nv-texte' }, n.texte),
        el('div', { class: 'rangee-bt' },
          el('button', { type: 'button', class: 'bt p plein', on: { click: () => { montrer = true; feuille.fermer(); } } }, 'Voir où c’est'),
          el('button', { type: 'button', class: 'bt plein', on: { click: () => feuille.fermer() } }, 'OK')));
    },
  });
  f.d.classList.add('nouveaute');
}

// Le vrai bouton, éclairé, avec une bulle. Le toucher l'ouvre ; toucher ailleurs, Échap ou « OK » ferme la bulle.
async function pointer(n) {
  if (location.hash !== n.ecran) location.hash = n.ecran;
  const trouver = () => $(`#ecran [data-ici="${n.cible}"]`);
  let cible = null;
  for (let i = 0; i < 40 && !cible; i += 1) {
    await new Promise(r => setTimeout(r, 50));
    cible = location.hash === n.ecran && trouver();
  }
  if (!cible) return;
  cible.scrollIntoView({ block: 'nearest' });
  const ok = el('button', { type: 'button', class: 'bt p' }, 'OK');
  const bulle = el('div', { class: 'nv-bulle', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'nv-ici' }, el('p', { id: 'nv-ici' }, n.ici), ok);
  const lueur = el('div', { class: 'nv-lueur', 'aria-hidden': 'true' });
  const placer = () => {
    cible = trouver();                                  // l'écran a pu être redessiné (fenêtre rétrécie)
    if (!cible) { fermer(); return; }
    const r = cible.getBoundingClientRect();
    if (r.bottom < 0 || r.top > window.innerHeight) { fermer(); return; }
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
  function fermer() {
    lueur.remove(); bulle.remove();
    window.removeEventListener('resize', placer);
    window.removeEventListener('scroll', placer, true);
    window.removeEventListener('hashchange', fermer);
    document.removeEventListener('click', dehors, true);
    document.removeEventListener('keydown', touche);
  }
  ok.addEventListener('click', rendre);
  document.body.append(lueur, bulle);
  placer();
  window.addEventListener('resize', placer);
  window.addEventListener('scroll', placer, true);
  window.addEventListener('hashchange', fermer);
  document.addEventListener('click', dehors, true);
  document.addEventListener('keydown', touche);
  ok.focus({ preventScroll: true });
}
