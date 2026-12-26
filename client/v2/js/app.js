// Démarrage, coquille (barre de côté, barre d'onglets, pastilles) et routeur par le « # » de l'adresse.
// Écrans : #tableau, #clients[/filtre], #client/pe_…[/repondre], #paiements[/vue], #agenda,
// #rapport[/AAAA-MM], #parametres[/section], #plus, #aide.
import { etat, NOMS_ECRANS } from './etat.js';
import { $, el, vider, icone, initiales, initialiserFeuille, annoncer, enteteEcran, retourPlus, squelette, titreOnglet } from './ui.js';
import * as session from './session.js';
import { requetesEnCours } from './api.js';
import { chargerAccueil, accueilConnu, lireCopie } from './donnees.js';
import { afficherConnexion } from './connexion.js';
import * as tableau from './tableau.js';
import * as clients from './clients.js';
import * as fiche from './fiche.js';
import * as paiements from './paiements.js';
import * as agenda from './agenda.js';
import * as rapport from './rapport.js';
import * as parametres from './parametres.js';
import * as plus from './plus.js';
import * as employes from './employes.js';
import { preparer as preparerRetour } from './retour.js';
import { chargerFusion, reprendreFusion, agendaRelie, googleOffert, retourGoogle, finirGoogle } from './fusion.js';
import { ordonner, rendreGlissable } from './menu.js';
import { carteCompte, fermerMenuCompte } from './compte.js';
import { demarrerVerre } from './verre.js';
import { preparerRaccourcis, fermerRaccourcis, transitionCarte } from './navigation.js';
import { tenirAJour } from './version.js';
import { annoncerNouveaute, suivreGestes } from './nouveautes.js';

document.documentElement.dataset.pret = '';            // les modules sont là : theme.js n'a pas à réparer

const avecAgenda = () => !!(etat.drapeaux.agenda || agendaRelie() || googleOffert());   // fusion : agenda de l'agent, agenda Google relié, ou à connecter
const agendaReel = () => !!(etat.drapeaux.agenda || agendaRelie());                     // un agenda existe vraiment (barre du bas du téléphone)

// ─── Trusted Types : la seule adresse de script permise, celle du service worker ─────────
let politique = null;
try {
  if (window.trustedTypes && window.trustedTypes.createPolicy) {
    politique = window.trustedTypes.createPolicy('uio-client', {
      createScriptURL: adresse => {
        const u = new URL(adresse, location.href);
        if (u.origin === location.origin && /\/client\/v2\/sw\.js$/.test(u.pathname)) return u.href;
        throw new TypeError('Adresse de script refusée');
      },
    });
  }
} catch (e) { /* navigateur sans Trusted Types */ }

// drapeaux : l'écran suit ce que le commerce a (textos, site, chatbot…) et les mots de son métier
const ECRANS = {
  tableau: { titre: 'Tableau de bord', module: tableau },
  clients: { titre: 'Dossiers', module: clients },          // « Clients » avant le 11 déc. : un client et ses travaux
  client: { titre: 'Dossier', module: fiche, drapeaux: true },
  paiements: { titre: 'Paiements', module: paiements },
  employes: { titre: 'Employés', module: employes, drapeaux: true },
  agenda: { titre: 'Agenda', module: agenda, si: avecAgenda },
  rapport: { titre: 'Rapport', module: rapport, drapeaux: true },
  parametres: { titre: 'Paramètres', module: parametres, drapeaux: true },
  plus: { titre: 'Plus', module: plus },
  aide: { titre: 'Aide', module: { afficher: plus.afficherAide } },
};

const NAV = [
  { nom: 'tableau', titre: 'Tableau de bord', icone: 'tableau', pastille: true },
  { nom: 'clients', titre: 'Dossiers', icone: 'dossiers' },
  { nom: 'paiements', titre: 'Paiements', icone: 'argent' },
  { nom: 'employes', titre: 'Employés', icone: 'employes' },
  { nom: 'agenda', titre: 'Agenda', icone: 'agenda', si: avecAgenda },
  { nom: 'rapport', titre: 'Rapport', icone: 'rapport' },
];
const NAV_BAS = [
  { nom: 'parametres', titre: 'Paramètres', icone: 'reglages' },
  { nom: 'aide', titre: 'Aide', icone: 'aide' },
];
const ONGLETS = [
  // « court » : le mot de la barre du bas, sur une seule ligne comme dans une app d'iPhone
  { nom: 'tableau', titre: 'Tableau de bord', court: 'Tableau', icone: 'tableau', pastille: true },
  { nom: 'clients', titre: 'Dossiers', icone: 'dossiers' },
  { nom: 'paiements', titre: 'Paiements', icone: 'argent' },
  { nom: 'agenda', titre: 'Agenda', icone: 'agenda', si: agendaReel },
  { nom: 'employes', titre: 'Employés', icone: 'employes', si: () => !agendaReel() },   // avec un agenda : dans « Plus »
  { nom: 'plus', titre: 'Plus', icone: 'plus' },
];

let rendu = 0;
let entre = false;
let dernierRafraichi = 0;

// ─── Coquille ──────────────────────────────────────────────────────────────
function entreprise() {
  return (etat.compte && etat.compte.entreprise) || 'Votre entreprise';
}

function lienNav(n, onglet, glissable = false) {
  // Le nom lu est le mot affiché, puis le nombre (WCAG 2.5.3 : « Tableau 3 à traiter », jamais un autre nom
  // que celui que la personne voit et peut dire à la commande vocale)
  const a = el('a', { href: '#' + n.nom, dataset: { nav: n.nom } }, icone(n.icone), el('span', null, onglet && n.court ? n.court : n.titre));
  if (n.pastille) a.append(' ', el('em', { class: 'pastille-attente', hidden: true }));
  if (glissable) {
    a.setAttribute('aria-describedby', 'nav-aide');
    a.append(icone('poignee', 'poignee'));
  }
  return a;
}

function coquille() {
  const visibles = liste => liste.filter(n => !n.si || n.si());
  const compte = etat.compte || {};
  const contact = compte.contact || ((etat.session && etat.session.compte) || {}).contact;
  const nomCompte = contact || entreprise();
  const utilisateur = (etat.session && etat.session.nom) || '';
  // Onglets du haut : dans l'ordre choisi par le patron, qui les glisse (menu.js)
  const principale = el('div', { class: 'nav nav-principale' }, ordonner(visibles(NAV)).map(n => lienNav(n, false, true)));
  const annonceNav = el('p', { class: 'sr', 'aria-live': 'polite' });
  vider($('#cote'),
    el('div', { class: 'marque' }, el('i', { 'aria-hidden': 'true' }, initiales(entreprise())),
      el('div', null, el('b', null, entreprise()))),
    principale,
    el('p', { class: 'sr', id: 'nav-aide' }, 'Glissez pour changer l’ordre, ou Alt et flèche haut ou bas, ou Paramètres, Apparence.'),
    annonceNav,
    el('div', { class: 'cote-bas' },
      el('div', { class: 'nav' }, NAV_BAS.map(n => lienNav(n))),
      // La personne (sinon l'entreprise) ; dessous, le nom de connexion seulement s'il est différent
      carteCompte({ nom: nomCompte, sous: utilisateur && utilisateur !== nomCompte ? utilisateur : '' })));
  const barre = $('#onglets');
  vider(barre, visibles(ONGLETS).map(n => lienNav(n, true)));
  fermerRaccourcis(false);
  preparerRaccourcis(barre);                       // rester appuyé sur un onglet : ses raccourcis (navigation.js)
  rendreGlissable(principale, annonceNav);
  pastilles();
  marquerCourant();
}

function pastilles() {
  const connu = accueilConnu();
  const n = connu ? Number(connu.a.attente) || 0 : 0;
  for (const p of document.querySelectorAll('.pastille-attente')) {
    p.hidden = n <= 0;
    vider(p, n > 99 ? '99+' : String(n), el('span', { class: 'sr' }, ' à traiter'));
  }
  try {
    if (navigator.setAppBadge) {
      if (n > 0) navigator.setAppBadge(n).catch(() => {});
      else if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {});
    }
  } catch (e) { /* badge non permis ici */ }
}

function courant() {
  const nom = etat.route.nom;
  if (nom === 'client') return (etat.precedente && NOMS_ECRANS[etat.precedente.nom]) ? etat.precedente.nom : 'clients';
  return nom;
}

// L'écran s'ouvre depuis l'onglet « Plus » de la barre du bas (téléphone, tablette) : Rapport, Paramètres, Aide,
// et Employés ou Agenda, celui des deux que la barre n'a pas. Il porte alors « ‹ Plus » en haut à gauche.
function dansPlus(nom) {
  if (nom === 'employes') return agendaReel();
  if (nom === 'agenda') return avecAgenda() && !agendaReel();
  return nom === 'rapport' || nom === 'parametres' || nom === 'aide';
}
etat.dansPlus = dansPlus;

function marquerCourant() {
  const c = courant();
  const surPlus = c === 'plus' || dansPlus(c);
  for (const a of document.querySelectorAll('#cote a[data-nav]')) {
    if (a.dataset.nav === c) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  for (const a of document.querySelectorAll('#onglets a[data-nav]')) {
    const oui = a.dataset.nav === c || (a.dataset.nav === 'plus' && surPlus);
    if (oui) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  // La barre a pu changer après l'écran (l'agenda arrive) : « ‹ Plus » suit Employés et Agenda
  for (const a of document.querySelectorAll('#ecran a[data-retour-plus]')) a.hidden = !dansPlus(etat.route.nom);
}

// ─── Routeur ───────────────────────────────────────────────────────────────
function lireRoute() {
  let brut = '';
  try { brut = decodeURIComponent((location.hash || '').replace(/^#/, '')); } catch (e) { brut = ''; }   // lien abîmé (#client/%E0) : le tableau de bord
  const [nom, ...args] = brut.split('/').filter(Boolean);
  if (nom === 'demandes') return { nom: 'tableau', args: [] };          // anciens liens des notifications
  if (nom === 'site' || nom === 'chatbot') return { nom: 'rapport', args: [nom] };   // anciennes adresses : onglets du Rapport
  return { nom: ECRANS[nom] ? nom : 'tableau', args };
}

export function aller(hash) {
  if (location.hash === hash) router();
  else location.hash = hash;
}

async function router() {
  if (!entre) return;
  const route = lireRoute();
  const def = ECRANS[route.nom];
  const avant = etat.route;
  etat.route = route;
  const jeton = ++rendu;
  const vivant = () => jeton === rendu;
  const zone = $('#ecran');
  const d = $('#feuille');
  if (d.open) d.close();
  // 1re ouverture sur cet appareil, par un lien vers cet écran : son titre et un squelette le temps d'apprendre ce que ce
  // commerce a. Sans agenda, l'Agenda mène au Tableau de bord.
  const absent = () => def.si && !def.si();
  if (absent() || (def.drapeaux && !Object.keys(etat.drapeaux).length)) {
    vider(zone, retourPlus(route.nom), enteteEcran(def.titre), el('div', { class: 'pile' }, squelette(3), squelette(2)));
    const lectures = [chargerAccueil().catch(() => { /* l'écran dira l'erreur */ })];
    if (def.si) lectures.push(chargerFusion());
    await Promise.race(lectures);
    if (absent()) await Promise.all(lectures);
    if (!vivant()) return;
    if (absent()) { history.replaceState(null, '', location.pathname + location.search + '#tableau'); route.nom = 'tableau'; route.args = []; }
  }
  // D'une liste à une fiche, puis « ‹ Dossiers » : la liste se retrouve à la même hauteur, la ligne sous le doigt
  const adresse = r => '#' + [r.nom, ...r.args].join('/');
  const p = etat.precedente;
  const hauteur = avant && avant.nom === 'client' && p && p.hash === adresse(route) ? p.y : 0;
  if (avant && avant.nom !== 'client' && NOMS_ECRANS[avant.nom] && route.nom === 'client') {
    etat.precedente = { nom: avant.nom, hash: adresse(avant), y: window.scrollY };
  } else if (route.nom !== 'client' && NOMS_ECRANS[route.nom]) {
    etat.precedente = null;
  }
  // L'onglet du navigateur : le nom de l'entreprise, précédé de l'écran (le tableau de bord : le nom seul)
  titreOnglet(route.nom === 'tableau' ? '' : ECRANS[route.nom].titre);
  marquerCourant();
  const surPlace = avant && avant.nom === route.nom && avant.args[0] === route.args[0] && route.nom !== 'tableau';
  // Une ligne de liste qui devient la fiche (et le retour) : transition de vue
  const carte = surPlace ? null : transitionCarte(avant, route);
  try {
    let y = 0;
    const dessiner = () => {
      const fin = ECRANS[route.nom].module.afficher(zone, route.args, vivant);
      if (!surPlace) window.scrollTo(0, hauteur);
      y = window.scrollY;
      return fin;
    };
    await (carte ? carte(dessiner) : dessiner());
    if (hauteur && vivant() && window.scrollY === y) window.scrollTo(0, hauteur);      // les lignes ne sont arrivées que maintenant
  } catch (e) {
    if (!vivant()) return;
    console.warn('[espace] écran', e);
  }
  if (vivant() && !surPlace && !d.open && !$('.nv-bulle')) zone.focus({ preventScroll: true });
}

// Rafraîchit l'écran courant sans squelette (après une écriture, ou en revenant sur l'app)
export function rafraichir() {
  const route = etat.route;
  const def = ECRANS[route.nom];
  if (!def || !def.module.rafraichir) return;
  const jeton = ++rendu;
  def.module.rafraichir($('#ecran'), route.args, () => jeton === rendu);
}

// ─── Entrée, sortie ────────────────────────────────────────────────────────
function entrer() {
  vider($('#connexion'));
  $('#connexion').hidden = true;
  $('#app').hidden = false;
  entre = true;
  titreOnglet();                                    // l'écran ajoutera son nom
  // Rien n'attend le réseau : le menu et le Tableau se dessinent avec ce que l'appareil garde de la dernière
  // ouverture (donnees.js) ; les réponses du serveur, demandées en même temps, le corrigent sur place.
  const drapeaux = lireCopie('drapeaux');
  if (drapeaux) etat.drapeaux = drapeaux.a;
  reprendreFusion();
  coquille();
  if (!etat.demo) session.renouveler().catch(() => { /* le jeton actuel reste bon */ });
  const dessine = router();
  const lu = chargerAccueil();
  lu.catch(() => { /* les pastilles attendront */ });
  suivreGestes();
  Promise.all([dessine, lu]).then(() => { if (entre) annoncerNouveaute(); }, () => { /* à la prochaine ouverture */ });
  suivreFusion();
  finirGoogle(() => { if (entre) { coquille(); aller('#agenda'); } });   // retour de Google (agenda)
  dernierRafraichi = Date.now();
}

// L'agenda et le mot de l'équipe : le menu et l'écran ne se redessinent que si la réponse change ce qui est montré
async function suivreFusion() {
  const vu = () => [avecAgenda(), agendaReel(), (etat.fusion && etat.fusion.mot) || ''].join('|');
  const avant = vu();
  await chargerFusion();
  if (!entre || vu() === avant) return;
  coquille();
  if (['plus', 'agenda'].includes(etat.route.nom) || (etat.route.nom === 'tableau' && !occupe())) rafraichir();
}

const MESSAGE_SORTIE = 'uio-v2-sortie';      // sessionStorage : le message de sortir(), montré après le rechargement

function sortir(message) {
  entre = false;
  fermerMenuCompte();
  rendu += 1;
  session.oublier();
  etat.session = null;
  etat.accueil = null;
  etat.parametres = null;
  etat.centre = null;
  etat.fusion = null;
  const d = $('#feuille');
  if (d.open) d.close();
  $('#app').hidden = true;
  vider($('#ecran'));
  document.title = 'Connexion';
  // Un autre compte peut se connecter juste après sur cet appareil : la page repart à neuf (rechargée), pour
  // qu'aucune réponse encore en route (mot de l'équipe, accueil, agenda du jour, session renouvelée…) ni rien
  // de gardé en mémoire par les écrans ne passe d'un compte à l'autre. Le message va à l'écran de connexion
  // par sessionStorage. Si le stockage garde la session malgré tout, pas de rechargement (il tournerait en
  // rond) : l'écran de connexion s'affiche sur place, comme avant.
  if (!session.lire()) {
    try { if (message) sessionStorage.setItem(MESSAGE_SORTIE, message); } catch (e) { /* le message se perd, rien d'autre */ }
    location.reload();
    return;
  }
  afficherConnexion($('#connexion'), { message, apres: entrer });
}

// Deux onglets ouverts : si un autre onglet se déconnecte ou ouvre un autre compte, celui-ci repart à neuf
// au lieu d'écraser (garder) ou d'effacer (oublier) la session enregistrée de l'autre compte.
window.addEventListener('storage', e => {
  if (!entre || etat.demo || !etat.session) return;
  if (e.key !== null && e.key !== session.CLE) return;
  const s = session.lire();
  const compte = x => (x && x.compte && x.compte.client_id) || '';
  if (!s || s.nom !== etat.session.nom || compte(s) !== compte(etat.session)) { location.reload(); return; }
  if (s.jeton !== etat.session.jeton) etat.session = { ...etat.session, jeton: s.jeton, expire: s.expire };   // renouvelé ailleurs
});

etat.surPerte = () => { if (entre && !etat.demo) sortir('Votre session est terminée. Reconnectez-vous.'); };
etat.surAccueil = a => {
  if (a && a.compte && etat.session && !etat.demo) {                  // le nom ou le forfait a pu changer
    etat.session = { ...etat.session, compte: a.compte };
    session.garder(etat.session);
  }
  const agendaAvant = !!$('#cote a[data-nav="agenda"]');
  const barreAvant = !!$('#onglets a[data-nav="agenda"]');
  if (agendaAvant !== avecAgenda() || barreAvant !== agendaReel()) {
    coquille();
    if (etat.route.nom === 'plus') rafraichir();          // Employés ou Agenda passe de la barre à « Plus »
  } else {
    const marque = $('#cote .marque b');
    if (marque && marque.textContent !== entreprise()) coquille();
    pastilles();
  }
};

async function seDeconnecter(partout = false) {
  if (etat.demo) { location.href = location.pathname; return; }
  await session.deconnexion(partout);
  sortir('');
}
etat.seDeconnecter = seDeconnecter;

// Après « Annuler » d'un « Traité » (actions.js) : l'écran courant relit le serveur, sans squelette pour
// le tableau de bord et la fiche (jamais pendant une saisie, sauf la fiche qui garde ses brouillons).
// `focus` : l'id pe_… de la personne revenue, qui reprend le focus perdu avec le message du bas.
etat.rafraichirEcran = (focus = '') => {
  if (!entre) return;
  const route = etat.route;
  const def = ECRANS[route.nom];
  if (!def || !def.module.relire || (route.nom !== 'client' && occupe())) return;
  const jeton = rendu;
  def.module.relire($('#ecran'), route.args, () => entre && jeton === rendu, focus);
};

// ─── Rafraîchissement doux ─────────────────────────────────────────────────
function occupe() {
  const a = document.activeElement;
  return $('#feuille').open || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
}

async function rafraichirSiPossible(forcer = false) {
  if (!entre || document.hidden) return;
  if (!forcer && Date.now() - dernierRafraichi < 20000) return;
  dernierRafraichi = Date.now();
  suivreFusion();                                   // déjà lue : rien ne part ; restée sans réponse : elle est redemandée
  try { await chargerAccueil(); } catch (e) { return; }
  if (!occupe() && etat.route.nom === 'tableau') rafraichir();
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) rafraichirSiPossible(); });
setInterval(() => rafraichirSiPossible(true), 60000);
window.addEventListener('hashchange', router);
window.addEventListener('uio-menu', () => { if (entre) coquille(); });   // ordre du menu rétabli (Paramètres)
window.matchMedia('(min-width: 1024px)').addEventListener('change', () => { fermerMenuCompte(); if (entre) rafraichir(); });

// ─── Service worker (coquille hors ligne, notifications) ───────────────────
function serviceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const local = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!local) return;
  const adresse = new URL('sw.js', location.href).href;
  tenirAJour({
    adresse: politique ? politique.createScriptURL(adresse) : adresse,
    version: new URL(import.meta.url).searchParams.get('v'),
    occupe: () => occupe() || requetesEnCours() > 0,
  }).catch(e => console.warn('[espace] service worker', e && e.message));
  navigator.serviceWorker.addEventListener('message', e => {
    const m = e.data || {};
    if (m.type === 'uio-aller' && typeof m.lien === 'string' && /^#[a-z][a-z0-9_/-]{0,60}$/.test(m.lien)) aller(m.lien);
  });
}

// ─── Démarrage ─────────────────────────────────────────────────────────────
async function demarrer() {
  try { history.scrollRestoration = 'manual'; } catch (e) { /* le navigateur garde la sienne */ }   // la hauteur : routeur
  initialiserFeuille();
  preparerRetour();                                 // « cling », crochet, vibration (retour.js)
  try { demarrerVerre(); } catch (e) { console.warn('[espace] verre', e); }   // la pastille de verre qui glisse (verre.js)
  serviceWorker();
  const retourConnexion = session.retourDeGoogle(); // « Continuer avec Google » : Google ramène quelqu'un qui voulait entrer
  retourGoogle();                                   // fusion : Google ramène le patron (?code&state) après « Connecter mon agenda »
  const mode = new URLSearchParams(location.search).get('demo');
  if (mode === '1' || mode === 'agent') {
    const demo = await import('./demo.js');
    demo.initialiser(mode === 'agent' ? 'agent' : 'demenageur');
    etat.demo = demo;
    etat.horloge = demo.horloge;
    etat.session = demo.session();
    etat.compte = etat.session.compte;
    entrer();
    return;
  }
  let message = '';                                 // « Votre session est terminée… » d'avant le rechargement (sortir)
  try { message = sessionStorage.getItem(MESSAGE_SORTIE) || ''; sessionStorage.removeItem(MESSAGE_SORTIE); } catch (e) { message = ''; }
  const s = session.lire();
  if (!s) {
    afficherConnexion($('#connexion'), { message, apres: entrer, retourGoogle: retourConnexion });
    return;
  }
  etat.session = s;
  etat.compte = s.compte || null;
  entrer();
}

demarrer().catch(e => {
  console.error(e);
  annoncer('L’espace client n’a pas pu démarrer. Rechargez la page.', { erreur: true, duree: 20000 });
});


