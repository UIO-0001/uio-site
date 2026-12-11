// Le compte, en bas de la barre de gauche (ordinateur) : la carte est un bouton qui ouvre un petit menu
// au-dessus d'elle (Paramètres, Se déconnecter), comme le menu du compte de Slack ou de Notion.
// Clavier (bouton de menu de l'ARIA APG) : Entrée, espace ou flèche bas ouvre le menu sur le 1er choix,
// flèche haut sur le dernier ; dans le menu, flèches haut et bas, Début et Fin ; Échap le ferme et rend
// le focus à la carte ; Tab le ferme. Un clic ailleurs ou un changement d'écran le ferme aussi.
// Sur téléphone (pas de barre de gauche) : « Se déconnecter » au bas de « Plus » (plus.js).
import { etat } from './etat.js';
import { el, icone, initiales, annoncer, boutonOccupe } from './ui.js';

let fermerOuvert = null;           // ferme le menu ouvert ; null quand il est fermé

export function fermerMenuCompte() {
  if (fermerOuvert) fermerOuvert(false);
}

// nom : la personne (ou l'entreprise) ; sous : « Forfait Complet » ; utilisateur : le nom de connexion
export function carteCompte({ nom, sous, entreprise = '', utilisateur = '' }) {
  fermerMenuCompte();              // la barre est redessinée : l'ancien menu part avec ses écouteurs
  const bouton = el('button', {
    type: 'button', class: 'compte', id: 'compte-bt',
    'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-controls': 'menu-compte',
  },
    el('i', { 'aria-hidden': 'true' }, initiales(nom)),
    el('div', null, el('b', null, nom), el('span', null, sous)),
    icone('haut-bas', 'compte-ch'));
  const reglages = el('a', { role: 'menuitem', class: 'mc-l', href: '#parametres', tabindex: '-1' }, icone('reglages'), 'Paramètres');
  const sortir = el('button', { type: 'button', role: 'menuitem', class: 'mc-l mc-sortir', tabindex: '-1' }, icone('sortie'), 'Se déconnecter');
  const choix = [reglages, sortir];
  const liste = el('div', { role: 'menu', id: 'menu-compte', 'aria-labelledby': 'compte-bt' },
    reglages, el('div', { class: 'mc-sep', role: 'separator' }), sortir);
  const connecte = utilisateur && utilisateur !== nom ? utilisateur : '';      // la carte montre déjà le nom
  const tete = entreprise || connecte
    ? el('div', { class: 'mc-tete' },
      entreprise ? el('b', null, entreprise) : null,
      connecte ? el('span', null, `Connecté : ${connecte}`) : null)
    : null;
  const boite = el('div', { class: 'menu-compte', hidden: true }, tete, liste);
  const zone = el('div', { class: 'compte-zone' }, bouton, boite);

  const dehors = e => { if (!zone.contains(e.target)) fermer(false); };
  const ailleurs = () => fermer(false);
  function fermer(rendreFocus) {
    if (boite.hidden) return;
    boite.hidden = true;
    bouton.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', dehors, true);
    window.removeEventListener('hashchange', ailleurs);
    window.removeEventListener('blur', ailleurs);
    if (fermerOuvert === fermer) fermerOuvert = null;
    if (rendreFocus) bouton.focus();
  }
  function ouvrir(focus = 'premier') {
    if (!boite.hidden) return;
    fermerMenuCompte();
    boite.hidden = false;
    bouton.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', dehors, true);
    window.addEventListener('hashchange', ailleurs);
    window.addEventListener('blur', ailleurs);
    fermerOuvert = fermer;
    (focus === 'dernier' ? choix[choix.length - 1] : choix[0]).focus();
  }

  bouton.addEventListener('click', () => { if (boite.hidden) ouvrir(); else fermer(false); });
  bouton.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    ouvrir(e.key === 'ArrowUp' ? 'dernier' : 'premier');
  });
  liste.addEventListener('keydown', e => {
    const l = choix.filter(c => !c.disabled);
    if (!l.length) return;
    const i = l.indexOf(document.activeElement);
    let cible = null;
    if (e.key === 'ArrowDown') cible = l[(i + 1) % l.length];
    else if (e.key === 'ArrowUp') cible = l[i <= 0 ? l.length - 1 : i - 1];
    else if (e.key === 'Home') cible = l[0];
    else if (e.key === 'End') cible = l[l.length - 1];
    else if (e.key === 'Escape') { e.preventDefault(); fermer(true); return; }
    else if (e.key === 'Tab') { fermer(false); return; }
    else if (e.key === ' ' && e.target === reglages) { e.preventDefault(); reglages.click(); return; }   // un lien ne réagit pas à l'espace
    if (cible) { e.preventDefault(); cible.focus(); }
  });
  reglages.addEventListener('click', () => fermer(location.hash === '#parametres'));   // déjà là : aucun écran ne prendra le focus
  sortir.addEventListener('click', async () => {
    boutonOccupe(sortir, true);
    try {
      await etat.seDeconnecter(false);
    } catch (e) {
      boutonOccupe(sortir, false);
      annoncer((e && e.message) || 'Déconnexion impossible. Réessayez.', { erreur: true });
      return;
    }
    fermer(false);
  });
  return zone;
}
