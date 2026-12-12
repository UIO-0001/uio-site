// Démarrage, coquille (barre de côté, barre d'onglets, pastilles) et routeur par le « # » de l'adresse.
// Écrans : #tableau, #clients[/filtre], #client/pe_…[/repondre], #paiements[/vue], #agenda,
// #rapport[/AAAA-MM], #parametres, #plus, #aide.
import { etat, NOMS_ECRANS } from './etat.js';
import { $, el, vider, icone, initiales, initialiserFeuille, annoncer } from './ui.js';
import * as session from './session.js';
import { chargerAccueil } from './donnees.js';
import { afficherConnexion } from './connexion.js';
import * as tableau from './tableau.js';
import * as clients from './clients.js';
import * as fiche from './fiche.js';
import * as paiements from './paiements.js';
import * as agenda from './agenda.js';
import * as rapport from './rapport.js';
import * as site from './site.js';
import * as chatbot from './chatbot.js';
import * as parametres from './parametres.js';
import * as plus from './plus.js';
import { chargerFusion, agendaRelie, googleOffert, retourGoogle, finirGoogle } from './fusion.js';
import { carteCompte, fermerMenuCompte } from './compte.js';

const avecAgenda = () => !!(etat.drapeaux.agenda || agendaRelie() || googleOffert());   // fusion : agenda de l'agent, agenda Google relié, ou à connecter

// ─── Trusted Types : la seule adresse de script permise, celle du service worker ─────────
let politique = null;
try {
  if (window.trustedTypes && window.trustedTypes.createPolicy) {
    politique = window.trustedTypes.createPolicy('uio-client', {
      createScriptURL: adresse => {
        const u = new URL(adresse, location.href);
        if (u.origin === location.origin && /\/client\/sw\.js$/.test(u.pathname)) return u.href;
        throw new TypeError('Adresse de script refusée');
      },
    });
  }
} catch (e) { /* navigateur sans Trusted Types */ }

const ECRANS = {
  tableau: { titre: 'Tableau de bord', module: tableau },
  clients: { titre: 'Clients', module: clients },
  client: { titre: 'Client', module: fiche },
  paiements: { titre: 'Paiements', module: paiements },
  agenda: { titre: 'Agenda', module: agenda, si: avecAgenda },
  rapport: { titre: 'Rapport mensuel', module: rapport },
  site: { titre: 'Votre site', module: site, si: site.siteOffert },
  chatbot: { titre: 'Chatbot', module: chatbot, si: chatbot.chatbotOffert },
  parametres: { titre: 'Paramètres', module: parametres },
  plus: { titre: 'Plus', module: plus },
  aide: { titre: 'Aide', module: { afficher: plus.afficherAide } },
};

const NAV = [
  { nom: 'tableau', titre: 'Tableau de bord', icone: 'tableau', pastille: true },
  { nom: 'clients', titre: 'Clients', icone: 'clients' },
  { nom: 'paiements', titre: 'Paiements', icone: 'argent' },
  { nom: 'agenda', titre: 'Agenda', icone: 'agenda', si: avecAgenda },
  { nom: 'rapport', titre: 'Rapport mensuel', icone: 'rapport' },
  { nom: 'site', titre: 'Votre site', icone: 'site', si: site.siteOffert },
  { nom: 'chatbot', titre: 'Chatbot', icone: 'chatbot', si: chatbot.chatbotOffert },
];
const NAV_BAS = [
  { nom: 'parametres', titre: 'Paramètres', icone: 'reglages' },
  { nom: 'aide', titre: 'Aide', icone: 'aide' },
];
const ONGLETS = [
  { nom: 'tableau', titre: 'Tableau de bord', icone: 'tableau', pastille: true },
  { nom: 'clients', titre: 'Clients', icone: 'clients' },
  { nom: 'paiements', titre: 'Paiements', icone: 'argent' },
  { nom: 'agenda', titre: 'Agenda', icone: 'agenda', si: avecAgenda },
  { nom: 'plus', titre: 'Plus', icone: 'plus' },
];

let rendu = 0;
let entre = false;
let dernierRafraichi = 0;

// ─── Coquille ──────────────────────────────────────────────────────────────
function entreprise() {
  return (etat.compte && etat.compte.entreprise) || 'Votre entreprise';
}

function lienNav(n, onglet) {
  const a = el('a', { href: '#' + n.nom, dataset: { nav: n.nom } }, icone(n.icone), el('span', null, n.titre));
  if (n.pastille) a.append(el('em', { class: 'pastille-attente', hidden: true }));
  return a;
}

function coquille() {
  const visibles = liste => liste.filter(n => !n.si || n.si());
  const compte = etat.compte || {};
  const service = compte.service || null;
  const contact = compte.contact || ((etat.session && etat.session.compte) || {}).contact;
  const nomCompte = contact || (etat.session && etat.session.nom) || entreprise();
  vider($('#cote'),
    el('div', { class: 'marque' }, el('i', { 'aria-hidden': 'true' }, initiales(entreprise())),
      el('div', null, el('b', null, entreprise()), el('span', null, 'Espace client'))),
    el('div', { class: 'nav' }, visibles(NAV).map(n => lienNav(n))),
    el('div', { class: 'cote-bas' },
      el('div', { class: 'nav' }, NAV_BAS.map(n => lienNav(n))),
      carteCompte({
        nom: nomCompte, sous: service && service.forfait ? `Forfait ${service.forfait}` : 'Compte principal',
        entreprise: entreprise(), utilisateur: (etat.session && etat.session.nom) || '',
      })));
  vider($('#onglets'), visibles(ONGLETS).map(n => lienNav(n, true)));
  pastilles();
  marquerCourant();
}

function pastilles() {
  const n = etat.accueil ? Number(etat.accueil.attente) || 0 : 0;
  for (const p of document.querySelectorAll('.pastille-attente')) {
    p.hidden = n <= 0;
    p.textContent = n > 99 ? '99+' : String(n);
    p.setAttribute('aria-label', `${n} à traiter`);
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

function marquerCourant() {
  const c = courant();
  const surPlus = ['rapport', 'site', 'chatbot', 'parametres', 'aide', 'plus'].includes(c);
  for (const a of document.querySelectorAll('#cote a[data-nav]')) {
    if (a.dataset.nav === c) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  for (const a of document.querySelectorAll('#onglets a[data-nav]')) {
    const oui = a.dataset.nav === c || (a.dataset.nav === 'plus' && surPlus);
    if (oui) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
}

// ─── Routeur ───────────────────────────────────────────────────────────────
function lireRoute() {
  let brut = '';
  try { brut = decodeURIComponent((location.hash || '').replace(/^#/, '')); } catch (e) { brut = ''; }   // lien abîmé (#client/%E0) : le tableau de bord
  const [nom, ...args] = brut.split('/').filter(Boolean);
  if (nom === 'demandes') return { nom: 'tableau', args: [] };          // anciens liens des notifications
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
  if (!etat.fusion) await chargerFusion();          // fusion : agenda et bouton « Rendez-vous » de la fiche
  if (def.si && !def.si()) {
    if (!etat.accueil) { try { await chargerAccueil(); } catch (e) { /* l'écran dira l'erreur */ } }
    await chargerFusion();
    if (def.si && !def.si()) { history.replaceState(null, '', location.pathname + location.search + '#tableau'); route.nom = 'tableau'; route.args = []; }
  }
  const avant = etat.route;
  if (avant && avant.nom !== 'client' && NOMS_ECRANS[avant.nom] && route.nom === 'client') {
    etat.precedente = { nom: avant.nom, hash: '#' + [avant.nom, ...avant.args].join('/') };
  } else if (route.nom !== 'client' && NOMS_ECRANS[route.nom]) {
    etat.precedente = null;
  }
  etat.route = route;
  const d = $('#feuille');
  if (d.open) d.close();
  const jeton = ++rendu;
  const vivant = () => jeton === rendu;
  const zone = $('#ecran');
  document.title = `${(ECRANS[route.nom] || ECRANS.tableau).titre} · ${entreprise()}`;
  marquerCourant();
  const surPlace = avant && avant.nom === route.nom && avant.args[0] === route.args[0] && route.nom !== 'tableau';
  if (!surPlace) window.scrollTo(0, 0);
  try {
    await (ECRANS[route.nom] || ECRANS.tableau).module.afficher(zone, route.args, vivant);
  } catch (e) {
    if (!vivant()) return;
    console.warn('[espace] écran', e);
  }
  if (vivant() && !surPlace && !d.open) zone.focus({ preventScroll: true });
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
  $('#bandeau-demo').hidden = !etat.demo;
  entre = true;
  coquille();
  router();
  if (!etat.demo) session.renouveler().catch(() => { /* le jeton actuel reste bon */ });
  chargerAccueil().catch(() => { /* les pastilles attendront */ });
  // Le routeur attend déjà l'état de la fusion avant de dessiner : un rafraîchissement ici annulerait le
  // tableau de bord encore en cours de chargement (il restait sur son squelette).
  chargerFusion().then(() => { if (entre) coquille(); });
  finirGoogle(() => { if (entre) { coquille(); aller('#agenda'); } });   // retour de Google (agenda)
  dernierRafraichi = Date.now();
}

const MESSAGE_SORTIE = 'uio-v1-sortie';      // sessionStorage : le message de sortir(), montré après le rechargement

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
  document.title = 'Espace client';
  // Un autre compte peut se connecter juste après sur cet appareil : la page repart à neuf (rechargée), pour
  // qu'aucune réponse encore en route (paramètres, accueil, session renouvelée, agenda du jour…) ni rien de
  // gardé par les écrans ne passe d'un compte à l'autre (même correctif que le CRM v2). Le message va à
  // l'écran de connexion par sessionStorage ; si le stockage garde la session malgré tout, pas de boucle.
  if (!session.lire()) {
    try { if (message) sessionStorage.setItem(MESSAGE_SORTIE, message); } catch (e) { /* le message se perd */ }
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
  const siteAvant = !!$('#cote a[data-nav="site"]');
  const chatbotAvant = !!$('#cote a[data-nav="chatbot"]');
  if (agendaAvant !== avecAgenda() || siteAvant !== site.siteOffert() || chatbotAvant !== chatbot.chatbotOffert()) coquille();
  else {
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
  try { await chargerAccueil(); } catch (e) { return; }
  if (!occupe() && etat.route.nom === 'tableau') rafraichir();
}

document.addEventListener('visibilitychange', () => { if (!document.hidden) rafraichirSiPossible(); });
setInterval(() => rafraichirSiPossible(true), 60000);
window.addEventListener('hashchange', router);
window.matchMedia('(min-width: 1024px)').addEventListener('change', () => { fermerMenuCompte(); if (entre) rafraichir(); });

// ─── Service worker (coquille hors ligne, notifications) ───────────────────
function serviceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const local = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if (!local) return;
  const adresse = new URL('sw.js', location.href).href;
  navigator.serviceWorker.register(politique ? politique.createScriptURL(adresse) : adresse, { scope: './' })
    .catch(e => console.warn('[espace] service worker', e && e.message));
  navigator.serviceWorker.addEventListener('message', e => {
    const m = e.data || {};
    if (m.type === 'uio-aller' && typeof m.lien === 'string' && /^#[a-z][a-z0-9_/-]{0,60}$/.test(m.lien)) aller(m.lien);
  });
}

// ─── Démarrage ─────────────────────────────────────────────────────────────
async function demarrer() {
  initialiserFeuille();
  serviceWorker();
  retourGoogle();                                   // fusion : Google ramène le patron (?code&state) après « Connecter mon agenda »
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
  let message = '';                                 // « Votre session est terminée… » d'avant le rechargement (sortir)
  try { message = sessionStorage.getItem(MESSAGE_SORTIE) || ''; sessionStorage.removeItem(MESSAGE_SORTIE); } catch (e) { message = ''; }
  const s = session.lire();
  if (!s) {
    afficherConnexion($('#connexion'), { message, apres: entrer });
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


