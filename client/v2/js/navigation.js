// Navigation « comme une vraie app » (reels du 20 déc. 2026, Yacine : « fais tous les changements ») :
//
// 1. Rester appuyé sur un onglet de la barre du bas ouvre ses raccourcis (geste n° 8 de « 10 app navigations »).
//    Un petit menu sort de l'onglet, le reste de l'écran est flouté. Au doigt : appui de 0,45 s sans bouger
//    (un doigt qui bouge fait défiler ou glisse la pastille de verre, comme avant). Souris : clic droit.
//    Clavier : touche Menu ou Maj + F10 sur l'onglet. Un appui court ouvre l'onglet, comme avant.
// 2. La carte devient la page (reel « Don't cut. Carry. ») : la ligne touchée dans une liste grandit jusqu'à
//    la fiche du dossier ; « Retour » refait le chemin, la fiche rapetisse dans sa ligne. API des transitions de
//    vue du navigateur ; sans elle, ou avec « Réduire les animations », rien ne change.
import { el, icone, estOrdi } from './ui.js';
import { etat, demenageur } from './etat.js';
import { vibrer } from './retour.js';

const APPUI_LONG = 450;            // ms
const TOLERANCE = 8;               // px : au-delà, le doigt fait défiler ou glisse la pastille
const MOUVEMENT_REDUIT = window.matchMedia('(prefers-reduced-motion: reduce)');

// ─── 1. Raccourcis des onglets ─────────────────────────────────────────────
// Chaque raccourci : un lien (href) ou un geste (faire). « si » : seulement quand l'écran existe.
function raccourcis(nom) {
  const nouveauDossier = { titre: 'Nouveau dossier', icone: 'ajout', faire: async () => {
    const { nouveauClient } = await import('./feuilles.js');
    nouveauClient({ apres: r => { location.hash = '#client/' + r.id; } });
  } };
  const L = {
    tableau: [
      { titre: 'Dossiers à traiter', icone: 'dossiers', href: '#clients/a_traiter' },
      nouveauDossier,
      { titre: 'Paiements à confirmer', icone: 'argent', href: '#paiements/a_confirmer' },
    ],
    clients: [
      nouveauDossier,
      { titre: 'Rechercher un dossier', icone: 'cherche', href: '#clients', focus: '#cl-q' },
      { titre: 'Soumissions', icone: 'formulaire', href: '#clients/soumissions' },
      { titre: 'Impayés', icone: 'argent', href: '#clients/impayes' },
    ],
    paiements: [
      { titre: 'À recevoir', icone: 'argent', href: '#paiements/a_recevoir' },
      { titre: 'À confirmer', icone: 'check', href: '#paiements/a_confirmer' },
      { titre: 'Reçus', icone: 'boite', href: '#paiements/recus' },
    ],
    agenda: [
      { titre: 'Agenda', icone: 'agenda', href: '#agenda' },
      { titre: 'Dossiers acceptés', icone: 'dossiers', href: '#clients/acceptees' },
    ],
    employes: [
      { titre: demenageur() ? 'Déménagements' : 'Travaux', icone: 'camion', href: '#employes/demenagements' },
      { titre: 'Horaire', icone: 'agenda', href: '#employes/horaire' },
      { titre: 'Équipe', icone: 'employes', href: '#employes/equipe' },
      { titre: 'Congés', icone: 'drapeau', href: '#employes/conges' },
      { titre: 'Paie', icone: 'argent', href: '#employes/paie' },
    ],
    plus: [
      { titre: 'Rapport', icone: 'rapport', href: '#rapport' },
      { titre: 'Employés', icone: 'employes', href: '#employes', si: () => !!etat.dansPlus && etat.dansPlus('employes') },
      { titre: 'Agenda', icone: 'agenda', href: '#agenda', si: () => !!etat.dansPlus && etat.dansPlus('agenda') },
      { titre: 'Paramètres', icone: 'reglages', href: '#parametres' },
      { titre: 'Aide', icone: 'aide', href: '#aide' },
    ],
  };
  return (L[nom] || []).filter(r => !r.si || r.si());
}

let ouvert = null;                 // { boite, voile, onglet, fermer }

export function fermerRaccourcis(rendreFocus = true) {
  if (ouvert) ouvert.fermer(rendreFocus);
}

// clavier : le focus va au 1er raccourci (anneau visible) ; au doigt ou à la souris, au menu lui-même (rien n'a
// l'air choisi d'avance, et un lecteur d'écran annonce quand même le menu)
function ouvrirRaccourcis(onglet, clavier = false) {
  fermerRaccourcis(false);
  const nom = onglet.dataset.nav;
  const liste = raccourcis(nom);
  if (!liste.length) return false;
  const titreOnglet = (onglet.querySelector('span') || onglet).textContent.trim();
  const items = liste.map(r => {
    const attrs = { role: 'menuitem', class: 'rac-l', tabindex: '-1' };
    const n = r.href
      ? el('a', { ...attrs, href: r.href }, icone(r.icone), el('span', null, r.titre))
      : el('button', { ...attrs, type: 'button' }, icone(r.icone), el('span', null, r.titre));
    n.addEventListener('click', ev => {
      fermer(false);
      if (r.faire) { ev.preventDefault(); r.faire(); return; }
      if (r.focus) {
        // Même écran : le lien ne change rien, on va quand même au champ
        const aller = () => { const c = document.querySelector(r.focus); if (c) c.focus(); };
        if (location.hash === r.href) { ev.preventDefault(); aller(); }
        else setTimeout(aller, 350);
      }
    });
    return n;
  });
  const menu = el('div', { role: 'menu', class: 'rac-menu', id: 'menu-raccourcis', tabindex: '-1', 'aria-label': `Raccourcis : ${titreOnglet}` },
    el('p', { class: 'rac-titre', 'aria-hidden': 'true' }, titreOnglet), items);
  const voile = el('div', { class: 'rac-voile' });
  document.body.append(voile, menu);

  // Le menu sort de son onglet : posé au-dessus de la barre, aligné sur l'onglet sans sortir de l'écran
  const r = onglet.getBoundingClientRect();
  const barre = (document.getElementById('onglets') || onglet).getBoundingClientRect();
  const largeur = menu.offsetWidth;
  const centre = r.left + r.width / 2;
  const gauche = Math.max(10, Math.min(window.innerWidth - largeur - 10, centre - largeur / 2));
  menu.style.left = gauche + 'px';
  menu.style.bottom = Math.max(10, window.innerHeight - barre.top + 8) + 'px';
  menu.style.transformOrigin = `${Math.round(centre - gauche)}px calc(100% + ${Math.round(r.height / 2 + 8)}px)`;
  onglet.setAttribute('aria-expanded', 'true');
  onglet.classList.add('rac-source');
  vibrer('tic');

  const surTouche = ev => {
    const i = items.indexOf(document.activeElement);
    if (ev.key === 'Escape') { ev.preventDefault(); fermer(true); }
    else if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      const j = ev.key === 'ArrowDown' ? (i + 1) % items.length : i < 0 ? items.length - 1 : (i - 1 + items.length) % items.length;
      items[j].focus();
    } else if (ev.key === 'Home' || ev.key === 'End') { ev.preventDefault(); items[ev.key === 'Home' ? 0 : items.length - 1].focus(); }
    else if (ev.key === 'Tab') fermer(false);
  };
  const surHash = () => fermer(false);
  const surTaille = () => fermer(false);
  function fermer(rendreFocus) {
    if (!ouvert) return;
    ouvert = null;
    document.removeEventListener('keydown', surTouche, true);
    window.removeEventListener('hashchange', surHash);
    window.removeEventListener('resize', surTaille);
    onglet.setAttribute('aria-expanded', 'false');
    onglet.classList.remove('rac-source');
    menu.remove();
    voile.remove();
    if (rendreFocus && onglet.isConnected) onglet.focus();
  }
  voile.addEventListener('click', () => fermer(true));
  document.addEventListener('keydown', surTouche, true);
  window.addEventListener('hashchange', surHash);
  window.addEventListener('resize', surTaille);
  ouvert = { boite: menu, voile, onglet, fermer };
  (clavier ? items[0] : menu).focus({ preventScroll: true });
  return true;
}

// Appelé après chaque dessin de la barre du bas (app.js, coquille) : les onglets sont neufs à chaque fois,
// les écouteurs de la barre ne se posent qu'une fois.
export function preparerRaccourcis(barre) {
  if (!barre) return;
  for (const a of barre.querySelectorAll('a[data-nav]')) {
    if (raccourcis(a.dataset.nav).length) {
      a.setAttribute('aria-haspopup', 'menu');
      a.setAttribute('aria-expanded', 'false');
    }
  }
  if (barre.dataset.raccourcis) return;
  barre.dataset.raccourcis = '1';
  let appui = null;                // { id, x, y, onglet, minuteur, ouvert } : le doigt posé sur un onglet
  let bloquerJusqua = 0;           // le clic qui suit le relâchement d'un appui long n'ouvre pas l'onglet
  const annuler = () => { if (appui) { clearTimeout(appui.minuteur); appui = null; } };
  const ouvrirSousLeDoigt = () => {
    clearTimeout(appui.minuteur);
    if (ouvrirRaccourcis(appui.onglet)) appui.ouvert = true;
    else appui = null;
  };
  barre.addEventListener('pointerdown', ev => {
    bloquerJusqua = 0;
    const a = ev.target.closest && ev.target.closest('a[data-nav]');
    if (!a || ev.button > 0 || ev.pointerType === 'mouse') return;      // souris : clic droit (contextmenu)
    annuler();
    appui = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, onglet: a, ouvert: false };
    appui.minuteur = setTimeout(() => { if (appui && !appui.ouvert) ouvrirSousLeDoigt(); }, APPUI_LONG);
  }, { passive: true });
  barre.addEventListener('pointermove', ev => {
    if (appui && !appui.ouvert && ev.pointerId === appui.id
      && Math.hypot(ev.clientX - appui.x, ev.clientY - appui.y) > TOLERANCE) annuler();
  }, { passive: true });
  // Le doigt se lève (n'importe où : il a pu glisser sur le menu) : seul le clic qui suit tout de suite est bloqué
  const relacher = ev => {
    if (!appui || ev.pointerId !== appui.id) return;
    if (appui.ouvert && ev.type === 'pointerup') bloquerJusqua = Date.now() + 500;
    annuler();
  };
  document.addEventListener('pointerup', relacher, { passive: true, capture: true });
  document.addEventListener('pointercancel', relacher, { passive: true, capture: true });
  barre.addEventListener('click', ev => {
    if (bloquerJusqua && Date.now() < bloquerJusqua) { bloquerJusqua = 0; ev.preventDefault(); ev.stopPropagation(); return; }
    bloquerJusqua = 0;
    // Menu ouvert : toucher son onglet le ferme ; un autre onglet s'ouvre et le ferme aussi
    if (ouvert) {
      const a = ev.target.closest && ev.target.closest('a[data-nav]');
      if (a && a === ouvert.onglet) { ev.preventDefault(); ev.stopPropagation(); fermerRaccourcis(true); }
      else fermerRaccourcis(false);
    }
  }, true);
  barre.addEventListener('contextmenu', ev => {
    const a = ev.target.closest && ev.target.closest('a[data-nav]');
    if (!a) return;
    ev.preventDefault();                                                // pas le menu du navigateur sur le lien
    if (appui && appui.onglet === a) { if (!appui.ouvert) ouvrirSousLeDoigt(); return; }   // appui long du navigateur
    annuler();
    if (!ouvert || ouvert.onglet !== a) ouvrirRaccourcis(a);            // clic droit
  });
  barre.addEventListener('keydown', ev => {
    const a = ev.target.closest && ev.target.closest('a[data-nav]');
    if (!a) return;
    if (ev.key === 'ContextMenu' || (ev.key === 'F10' && ev.shiftKey)) { ev.preventDefault(); ouvrirRaccourcis(a, true); }
  });
}

// ─── 2. La carte devient la page ───────────────────────────────────────────
const LISTES = new Set(['tableau', 'clients', 'paiements', 'agenda', 'employes']);
let dernierClic = null;            // { lien, id, quand } : la ligne touchée pour ouvrir une fiche

document.addEventListener('click', ev => {
  const a = ev.target.closest && ev.target.closest('#ecran a[href^="#client/"]');
  if (!a) return;
  const id = decodeURIComponent(a.getAttribute('href').slice(8).split('/')[0]);
  dernierClic = { lien: a, id, quand: Date.now() };
}, true);

const ligneDe = a => (a && (a.closest('.liste-l, li, tr, .dm-l, .jour-l') || a)) || null;
const idDe = route => route && route.nom === 'client' ? route.args[0] : '';

// Pendant la transition, l'écran reste figé sur l'image d'avant : on n'attend pas plus que ça le nouvel écran
const ATTENTE = 350;               // ms
const pause = ms => new Promise(r => setTimeout(r, ms));

// Renvoie null si l'écran change sans transition ; sinon une fonction qui dessine le nouvel écran pendant la
// transition et rend une promesse qui finit avec le dessin (pas avec l'animation).
export function transitionCarte(avant, route) {
  if (!document.startViewTransition || MOUVEMENT_REDUIT.matches || estOrdi() || !avant) return null;
  if (document.visibilityState !== 'visible') return null;
  let ancien = null, trouverNouveau = null;
  if (route.nom === 'client' && LISTES.has(avant.nom)) {
    // Aller : la ligne touchée (il y a moins d'une seconde, pour ce dossier) grandit jusqu'à la fiche
    if (!dernierClic || Date.now() - dernierClic.quand > 1000 || dernierClic.id !== idDe(route) || !dernierClic.lien.isConnected) return null;
    ancien = ligneDe(dernierClic.lien);
    trouverNouveau = () => document.querySelector('#ecran .f-tete');
  } else if (avant.nom === 'client' && LISTES.has(route.nom)) {
    // Retour : la fiche rapetisse dans sa ligne, si la liste la montre tout de suite
    const id = idDe(avant);
    ancien = document.querySelector('#ecran .f-tete');
    const sel = `#ecran a[href="#client/${CSS.escape(id)}"]`;
    // La liste existe parfois deux fois (tableau de l'ordinateur caché au téléphone) : la ligne affichée
    trouverNouveau = () => ligneDe([...document.querySelectorAll(sel)].find(a => a.getClientRects().length));
  } else return null;
  if (!ancien) return null;
  return faire => new Promise((resolve, reject) => {
    ancien.style.viewTransitionName = 'vt-carte';
    let nouveau = null;
    let transition;
    try {
      transition = document.startViewTransition(async () => {
        ancien.style.viewTransitionName = '';
        let travail;
        try { travail = Promise.resolve(faire()); } catch (e) { travail = Promise.reject(e); }
        travail.then(resolve, reject);
        // L'écran se dessine en deux temps (squelette, puis les données) : on attend la fin, au plus ATTENTE ms,
        // car un élément nommé qui est remplacé pendant l'animation l'arrête net. Trop long (réseau lent) :
        // la ligne s'efface sur place et le nouvel écran arrive en fondu, sans saut.
        const fini = await Promise.race([travail.then(() => true, () => false), pause(ATTENTE).then(() => false)]);
        nouveau = fini ? trouverNouveau() : null;
        if (nouveau) nouveau.style.viewTransitionName = 'vt-carte';
      });
    } catch (e) {
      ancien.style.viewTransitionName = '';
      Promise.resolve().then(faire).then(resolve, reject);
      return;
    }
    transition.finished.finally(() => {
      ancien.style.viewTransitionName = '';
      if (nouveau) nouveau.style.viewTransitionName = '';
    });
  });
}
