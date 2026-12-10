// « Mon horaire » : l'app des employés d'un commerce (agenceuio.ca/client/v2/employe/), comme Agendrix :
// l'employeur envoie un lien d'invitation (#invitation=…) ; l'employé y crée son compte (nom, cellulaire et/ou
// courriel, mot de passe), puis se connecte où il veut avec son cellulaire ou son courriel. Mot de passe
// oublié : l'employeur envoie un nouveau lien, qui ouvre « Nouveau mot de passe ».
// Écrans : #horaire (prochain quart, « Bien reçu », arrivée et départ, quarts à combler, semaine), #dispos
// (disponibilités habituelles), #conges (demandes de congé), #profil (coordonnées, mot de passe, sons).
// Serveur : employes.py (/portal/employe/*). En démonstration (?demo=1) : aucune requête, demo-employes.js
// répond avec les mêmes formes (?demo=1#invitation=demo-invitation-employe-c3 : création du compte).
import { etat, ErreurApi } from '../js/etat.js';
import { el, vider, icone, annoncer, ouvrirFeuille, initialiserFeuille, boutonOccupe, hex, initiales, itineraire, confirmer } from '../js/ui.js';
import { h, plage, heures, jourCourt } from '../js/employes.js';
import { plusJours, isoJour } from '../js/demo-employes.js';
import { preparer as preparerRetour, reussir, secouer, crochet, succes, sonsActifs, reglerSons } from '../js/retour.js';

const BACKEND = 'https://uio-backend.onrender.com';
const CLE = 'uio-employe';
const CLE_COMMERCE = 'uio-employe-commerce';
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const ONGLETS = [['horaire', 'Horaire', 'agenda'], ['dispos', 'Dispos', 'horloge'], ['conges', 'Congés', 'drapeau'], ['profil', 'Profil', 'moi']];
const SANS_JETON = new Set(['/portal/employe/connexion', '/portal/employe/compte', '/portal/employe/invitation']);

let demo = null;
let moi = null;
let jeton = '';
const maintenant = () => (etat.horloge ? etat.horloge() : new Date());
const auj = () => isoJour(maintenant());
const appareil = () => ({ id: hex(8), nom: /iPhone/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'Navigateur' });
const prenomDe = nom => String(nom || '').trim().split(/\s+/)[0] || '';

// ─── Service worker (Trusted Types : la seule adresse permise) ───────────
let politique = null;
try {
  if (window.trustedTypes && window.trustedTypes.createPolicy) {
    politique = window.trustedTypes.createPolicy('uio-employe', {
      createScriptURL: a => {
        const u = new URL(a, location.href);
        if (u.origin === location.origin && /\/client\/v2\/employe\/sw\.js$/.test(u.pathname)) return u.href;
        throw new TypeError('Adresse de script refusée');
      },
    });
  }
} catch (e) { /* navigateur sans Trusted Types */ }

// ─── Serveur ─────────────────────────────────────────────────────────────
async function api(chemin, corps = null) {
  if (demo) {
    await new Promise(r => setTimeout(r, 160));
    const rep = demo.repondreEmploye(corps ? 'POST' : 'GET', chemin, corps);
    if (rep && rep.__erreur) {
      if (rep.statut === 401 && !SANS_JETON.has(chemin)) { oublier(); accueil(rep.error); }
      throw new ErreurApi(rep.error, rep.statut, rep.code);
    }
    return JSON.parse(JSON.stringify(rep));
  }
  const entetes = { Accept: 'application/json' };
  if (corps) entetes['Content-Type'] = 'application/json';
  if (jeton && !SANS_JETON.has(chemin)) entetes.Authorization = 'Bearer ' + jeton;
  const ctrl = new AbortController();
  const arret = setTimeout(() => ctrl.abort(), 60000);
  const reveil = setTimeout(() => { document.getElementById('reveil').hidden = false; }, 4000);
  let rep;
  try {
    rep = await fetch(BACKEND + chemin, {
      method: corps ? 'POST' : 'GET', headers: entetes, body: corps ? JSON.stringify(corps) : undefined,
      signal: ctrl.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors',
    });
  } catch (e) {
    throw new ErreurApi(e && e.name === 'AbortError' ? 'Le serveur ne répond pas. Réessayez dans un moment.' : 'Connexion impossible. Vérifiez votre accès à Internet.', 0, 'reseau');
  } finally {
    clearTimeout(arret); clearTimeout(reveil);
    document.getElementById('reveil').hidden = true;
  }
  let d = null;
  try { d = await rep.json(); } catch (e) { d = null; }
  if (!rep.ok) {
    if (rep.status === 401 && !SANS_JETON.has(chemin)) { oublier(); accueil((d && d.error) || ''); }
    throw new ErreurApi((d && d.error) || 'Le serveur a refusé cette demande.', rep.status, (d && d.code) || '');
  }
  return d || {};
}

function garder(r, nouveauCompte = true) {
  jeton = r.jeton;
  if (nouveauCompte) moi = null;                     // un autre compte peut-être : on relit tout
  try {
    localStorage.setItem(CLE, r.jeton);
    if (r.client) localStorage.setItem(CLE_COMMERCE, r.client);
  } catch (e) { /* stockage bloqué : jusqu'à la fermeture */ }
}
function oublier() { jeton = ''; moi = null; try { localStorage.removeItem(CLE); } catch (e) { /* rien */ } }
const commerce = () => { try { return localStorage.getItem(CLE_COMMERCE) || ''; } catch (e) { return ''; } };

// ─── Petits morceaux de formulaire ───────────────────────────────────────
const zone = () => document.getElementById('ecran');
const champ = (id, libelle, entree, aide = null) => el('div', { class: 'champ' }, el('label', { for: id }, libelle), entree, aide);
const erreurBloc = () => el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
const montrer = (n, m) => { n.textContent = m; n.hidden = !m; };
const MOTS_FACILES = ['12345678', '123456789', '87654321', '11111111', '00000000', 'abcd1234', 'abcdefgh', 'password', 'motdepasse', 'azertyui', 'qwertyui', 'bonjour1', 'soleil12', 'iloveyou'];

// Un mot de passe avec « Afficher » et, pour un nouveau, deux règles cochées en direct.
function motDePasse(id, { nouveau = true, autocomplete = 'new-password' } = {}) {
  const entree = el('input', { class: 'entree', id, type: 'password', autocomplete, minlength: nouveau ? '8' : null, maxlength: '200', autocapitalize: 'none', spellcheck: 'false', required: true });
  const voir = el('button', { type: 'button', class: 'emp-voir', 'aria-label': 'Afficher le mot de passe', 'aria-pressed': 'false' }, icone('oeil'));
  voir.addEventListener('click', () => {
    const montre = entree.type === 'password';
    entree.type = montre ? 'text' : 'password';
    voir.setAttribute('aria-pressed', String(montre));
    voir.setAttribute('aria-label', montre ? 'Cacher le mot de passe' : 'Afficher le mot de passe');
    entree.focus();
  });
  const regles = nouveau ? [
    ['8 caractères ou plus', v => v.length >= 8],
    ['Pas trop simple', v => v.length >= 8 && new Set(v).size >= 4 && !MOTS_FACILES.some(m => v.toLowerCase().includes(m))],
  ].map(([t, f]) => ({ f, n: el('li', null, el('i', { 'aria-hidden': 'true' }, icone('check')), t) })) : [];
  if (regles.length) entree.addEventListener('input', () => { for (const r of regles) r.n.classList.toggle('ok', r.f(entree.value)); });
  return {
    entree,
    bloc: el('div', { class: 'emp-mdp' }, entree, voir),
    regles: regles.length ? el('ul', { class: 'emp-regles', 'aria-label': 'Le mot de passe doit avoir' }, regles.map(r => r.n)) : null,
  };
}

function marque(titre, sous) {
  return el('div', { class: 'emp-marque' },
    el('div', { class: 'emp-logo', 'aria-hidden': 'true' }, icone('agenda')),
    el('h1', null, titre), sous ? el('p', null, sous) : null);
}

function pleinEcran(...contenu) {
  document.getElementById('onglets').hidden = true;
  document.body.classList.add('emp-seul');
  vider(zone(), el('div', { class: 'emp-accueil apparait' }, ...contenu));
}

// ─── Se connecter ────────────────────────────────────────────────────────
function accueil(message = '') {
  const ident = el('input', { class: 'entree', id: 'cx-id', type: 'text', inputmode: 'email', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', maxlength: '254', required: true });
  const mdp = motDePasse('cx-mdp', { nouveau: false, autocomplete: 'current-password' });
  const err = erreurBloc();
  const b = el('button', { type: 'submit', class: 'bt p plein' }, 'Se connecter');
  const form = el('form', { class: 'pile emp-form', novalidate: true },
    champ('cx-id', 'Cellulaire ou courriel', ident),
    champ('cx-mdp', 'Mot de passe', mdp.bloc), err, b);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    montrer(err, '');
    if (!ident.value.trim() || !mdp.entree.value) { montrer(err, 'Écrivez votre cellulaire ou votre courriel, et votre mot de passe.'); secouer(form); return; }
    boutonOccupe(b, true);
    try {
      const r = await api('/portal/employe/connexion', { identifiant: ident.value.trim(), mot_de_passe: mdp.entree.value, entreprise: commerce(), appareil: appareil() });
      garder(r);
      boutonOccupe(b, false);
      await reussir(b, `Bonjour ${prenomDe(r.profil.nom)}`);
      allerHoraire();
    } catch (x) {
      boutonOccupe(b, false);
      montrer(err, x.message);
      secouer(form);
      mdp.entree.select();
    }
  });
  pleinEcran(
    marque('Mon horaire', 'Votre horaire de travail, vos congés et vos heures, au même endroit.'),
    message ? el('p', { class: 'emp-message', role: 'status' }, message) : null,
    form,
    el('div', { class: 'emp-aide' },
      el('p', null, el('b', null, 'Première fois ? '), 'Ouvrez le lien d’invitation reçu de votre employeur pour créer votre compte.'),
      el('p', null, el('b', null, 'Mot de passe oublié ? '), 'Demandez à votre employeur de vous envoyer un nouveau lien.')),
    demo ? null : el('a', { class: 'bt q', href: '?demo=1' }, 'Voir une démonstration'));
}

// ─── Le lien d'invitation : créer son compte, ou un nouveau mot de passe ──
async function invitation(code) {
  pleinEcran(el('div', { class: 'squelette emp-sq', 'aria-busy': 'true' }, el('i'), el('i'), el('i')));
  let lu;
  try {
    lu = await api('/portal/employe/invitation', { invitation: code });
  } catch (e) {
    return accueil(e.message);
  }
  const p = lu.profil || {};
  const err = erreurBloc();
  const mdp = motDePasse('cp-mdp');
  if (lu.compte) {
    const b = el('button', { type: 'submit', class: 'bt p plein' }, 'Enregistrer le mot de passe');
    const form = el('form', { class: 'pile emp-form', novalidate: true }, champ('cp-mdp', 'Nouveau mot de passe', mdp.bloc, mdp.regles), err, b);
    form.addEventListener('submit', ev => envoyerCompte(ev, form, b, err, { invitation: code, mot_de_passe: mdp.entree.value, appareil: appareil() }));
    return pleinEcran(marque('Nouveau mot de passe', `${p.nom}, chez ${lu.entreprise}. Vos autres appareils seront déconnectés.`), form);
  }
  const nom = el('input', { class: 'entree', id: 'cp-nom', maxlength: '60', value: p.nom || '', autocomplete: 'name', autocapitalize: 'words', required: true });
  const tel = el('input', { class: 'entree', id: 'cp-tel', type: 'tel', inputmode: 'tel', maxlength: '40', autocomplete: 'tel', value: (p.telephone || '').replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '$1 $2-$3') });
  const courriel = el('input', { class: 'entree', id: 'cp-courriel', type: 'email', inputmode: 'email', maxlength: '254', autocomplete: 'email', autocapitalize: 'none', spellcheck: 'false', value: p.courriel || '' });
  const b = el('button', { type: 'submit', class: 'bt p plein' }, 'Créer mon compte');
  const form = el('form', { class: 'pile emp-form', novalidate: true },
    champ('cp-nom', 'Prénom et nom', nom),
    champ('cp-tel', 'Cellulaire', tel),
    champ('cp-courriel', 'Courriel (facultatif)', courriel),
    champ('cp-mdp', 'Mot de passe', mdp.bloc, mdp.regles),
    el('p', { class: 'aide-champ' }, 'Vous vous connecterez avec votre cellulaire ou votre courriel.'),
    err, b);
  form.addEventListener('submit', ev => {
    if (!nom.value.trim()) { ev.preventDefault(); montrer(err, 'Écrivez votre nom.'); secouer(form); nom.focus(); return; }
    if (!tel.value.trim() && !courriel.value.trim()) { ev.preventDefault(); montrer(err, 'Écrivez votre cellulaire ou votre courriel : il servira à vous connecter.'); secouer(form); tel.focus(); return; }
    envoyerCompte(ev, form, b, err, {
      invitation: code, nom: nom.value.trim(), telephone: tel.value.trim(), courriel: courriel.value.trim(),
      mot_de_passe: mdp.entree.value, appareil: appareil(),
    });
  });
  pleinEcran(marque(lu.entreprise, 'vous invite à créer votre compte. Vous y verrez votre horaire, confirmerez vos quarts et demanderez vos congés.'), form);
}

async function envoyerCompte(ev, form, b, err, corps) {
  ev.preventDefault();
  montrer(err, '');
  if (String(corps.mot_de_passe || '').length < 8) { montrer(err, 'Le mot de passe doit avoir au moins 8 caractères.'); secouer(form); return; }
  boutonOccupe(b, true);
  try {
    const r = await api('/portal/employe/compte', corps);
    garder(r);
    bienvenue(r, !corps.nom);
  } catch (x) {
    boutonOccupe(b, false);
    montrer(err, x.message);
    secouer(form);
  }
}

// Le moment « c'est fait » : un grand crochet, le prénom, puis l'horaire.
function bienvenue(r, motDePasseSeulement) {
  pleinEcran(el('div', { class: 'emp-bienvenue' },
    crochet('grand'),
    el('h1', null, motDePasseSeulement ? 'Mot de passe enregistré' : `Bienvenue, ${prenomDe(r.profil.nom)}`),
    el('p', null, motDePasseSeulement ? 'Vous êtes connecté.' : `Votre compte chez ${r.entreprise} est prêt.`)));
  succes();
  setTimeout(allerHoraire, 1700);
}

function allerHoraire() {
  if (location.hash === '#horaire') router();
  else location.hash = '#horaire';                  // hashchange → router
}

// ─── Coquille ────────────────────────────────────────────────────────────
function onglets(courant) {
  const nav = document.getElementById('onglets');
  nav.hidden = false;
  document.body.classList.remove('emp-seul');
  vider(nav, ONGLETS.map(([k, t, i]) => el('a', { href: '#' + k, 'aria-current': k === courant ? 'page' : null }, icone(i), el('span', null, t))));
}

async function router() {
  const nom = ONGLETS.some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : 'horaire';
  const z = zone();
  try {
    if (!moi) moi = await api('/portal/employe/moi');
  } catch (e) {
    if (e.statut !== 401) {
      onglets(nom);
      vider(z, el('div', { class: 'erreur-ecran', role: 'alert' }, el('b', null, 'Impossible d’afficher votre horaire.'), el('p', null, e.message),
        el('button', { type: 'button', class: 'bt', on: { click: () => router() } }, 'Réessayer')));
    }
    return;
  }
  onglets(nom);
  z.classList.remove('arrive'); void z.offsetWidth; z.classList.add('arrive');
  document.title = `Mon horaire · ${moi.entreprise}`;
  ({ horaire, dispos, conges, profil })[nom](z);
  setTimeout(() => z.classList.remove('arrive'), 700);
}

async function relire() {
  try { moi = await api('/portal/employe/moi'); router(); } catch (e) { /* l'écran garde ce qu'il a */ }
}

function entete(titre, sous) {
  return el('div', { class: 'emp-tete' },
    el('i', { class: 'em-av c-' + (moi.employe.couleur || 'bleu'), 'aria-hidden': 'true' }, initiales(moi.employe.nom)),
    el('div', null, el('small', null, moi.entreprise), el('h1', null, titre)), sous ? el('span', { class: 'emp-sous num' }, sous) : null);
}

function jourLong(iso) {
  const [a, m, j] = iso.split('-').map(Number);
  const i = (new Date(Date.UTC(a, m - 1, j)).getUTCDay() + 6) % 7;
  if (iso === auj()) return 'Aujourd’hui';
  if (iso === plusJours(auj(), 1)) return 'Demain';
  return `${JOURS[i]} ${j === 1 ? '1er' : j} ${MOIS[m - 1]}`;
}

function bornes(q) {
  const [a, m, j] = q.date.split('-').map(Number);
  const d0 = new Date(a, m - 1, j).getTime();
  const deb = Number(q.debut.slice(0, 2)) * 60 + Number(q.debut.slice(3));
  let fin = Number(q.fin.slice(0, 2)) * 60 + Number(q.fin.slice(3));
  if (fin <= deb) fin += 1440;
  return [d0 + deb * 60000, d0 + fin * 60000];
}
const avecTexte = q => (q.avec && q.avec.length ? `Avec ${q.avec.length > 1 ? q.avec.slice(0, -1).join(', ') + ' et ' + q.avec[q.avec.length - 1] : q.avec[0]}` : '');

// ─── Horaire ─────────────────────────────────────────────────────────────
function horaire(z) {
  const t = maintenant().getTime();
  const avenir = moi.quarts.filter(q => !q.sortie && bornes(q)[1] > t - (q.entree ? 6 * 3600e3 : 0));
  const passes = moi.quarts.filter(q => !avenir.includes(q)).reverse();
  const prochain = avenir[0];
  const nouveaux = avenir.filter(q => !q.confirme_le);
  const ouverts = moi.a_combler || [];
  vider(z,
    entete('Mon horaire', `${heures(moi.minutes_semaine)} cette semaine`),
    prochain ? carteProchain(prochain) : el('div', { class: 'carte emp-vide' }, el('b', null, 'Aucun quart à venir'), el('p', null, 'Votre employeur vous enverra votre horaire ici.')),
    nouveaux.length > 1 ? el('button', { type: 'button', class: 'bt plein t', on: { click: e => toutConfirmer(nouveaux, e.currentTarget) } }, icone('check'), `Tout confirmer (${nouveaux.length})`) : null,
    avenir.length > 1 ? el('section', { class: 'carte' }, el('div', { class: 'th' }, el('h2', null, 'À venir')),
      avenir.slice(1).map(q => ligneQuart(q))) : null,
    ouverts.length ? el('section', { class: 'carte emp-ouverts' },
      el('div', { class: 'th' }, el('h2', null, 'Quarts à combler'), el('span', { class: 'cpt num' }, String(ouverts.length))),
      el('p', { class: 'emp-note' }, 'Votre employeur cherche quelqu’un. Proposez-vous : il choisit et vous confirme.'),
      ouverts.map(q => ligneOuvert(q))) : null,
    passes.length ? el('details', { class: 'carte emp-passes' }, el('summary', { class: 'th' }, el('h2', null, 'Les 7 derniers jours'),
      el('span', { class: 'cpt num' }, heures(passes.reduce((s, q) => s + q.minutes, 0)))),
    passes.map(q => ligneQuart(q, true))) : null,
    ligneInstallation());
}

function carteProchain(q) {
  const [deb, fin] = bornes(q);
  const t = maintenant().getTime();
  const ouvert = t >= deb - 2 * 3600e3 && t <= fin + 6 * 3600e3;
  const enCours = q.entree && !q.sortie;
  const pointer = async (sens, b) => {
    boutonOccupe(b, true);
    try {
      await api('/portal/employe/pointer', { quart: q.id, sens });
      boutonOccupe(b, false);
      await reussir(b, sens === 'entree' ? 'Arrivée notée' : 'Bonne fin de journée');
      setTimeout(relire, 500);
    } catch (e) { annoncer(e.message, { erreur: true }); boutonOccupe(b, false); }
  };
  const avec = avecTexte(q);
  return el('section', { class: 'carte emp-prochain apparait' + (enCours ? ' en-cours' : '') },
    el('div', { class: 'emp-p-haut' },
      el('small', null, enCours ? 'En cours' : 'Prochain quart'),
      el('b', null, jourLong(q.date)),
      el('div', { class: 'emp-p-h num' }, plage(q)),
      el('span', { class: 'num' }, `${heures(q.minutes)}${q.pause ? ` · pause de ${q.pause} min` : ''}`)),
    q.travail || q.adresse || q.note || avec ? el('div', { class: 'emp-p-detail' },
      q.travail ? el('b', null, q.travail) : null,
      q.adresse ? el('a', { href: itineraire(q.adresse), target: '_blank', rel: 'noopener' }, icone('itineraire'), q.adresse) : null,
      avec ? el('span', { class: 'emp-avec' }, icone('clients'), avec) : null,
      q.note ? el('p', null, q.note) : null) : null,
    el('div', { class: 'emp-p-bts' },
      !q.confirme_le ? el('button', { type: 'button', class: 'bt p plein', on: { click: e => confirmerQuart(q, e.currentTarget) } }, icone('check'), 'Bien reçu') : null,
      ouvert && !q.entree ? el('button', { type: 'button', class: 'bt plein' + (q.confirme_le ? ' p' : ''), on: { click: e => pointer('entree', e.currentTarget) } }, icone('horloge'), 'J’arrive') : null,
      enCours ? el('button', { type: 'button', class: 'bt p plein', on: { click: e => pointer('sortie', e.currentTarget) } }, icone('sortie'), 'Je pars') : null,
      q.entree ? el('small', { class: 'emp-pointe num' }, `Arrivée ${h(q.entree.slice(11, 16))}${q.sortie ? ` · départ ${h(q.sortie.slice(11, 16))}` : ''}`) : null,
      q.confirme_le && !ouvert ? el('small', { class: 'emp-pointe' }, icone('check'), 'Confirmé') : null));
}

function ligneQuart(q, passe = false) {
  return el('button', { type: 'button', class: 'em-ql', on: { click: () => detail(q) } },
    el('div', { class: 'emp-date' }, el('span', null, jourCourt(q.date).split(' ')[0]), el('b', { class: 'num' }, String(Number(q.date.slice(8))))),
    el('div', { class: 'tx' }, el('b', { class: 'num' }, plage(q)), el('span', null, q.travail || (passe ? heures(q.minutes) : 'Quart'))),
    passe ? el('span', { class: 'pst ' + (q.source === 'pointe' ? 'ok' : 'gris') }, el('i'), q.source === 'pointe' ? heures(q.minutes) : 'Prévu')
      : q.confirme_le ? el('span', { class: 'pst ok' }, el('i'), 'Confirmé') : el('span', { class: 'pst att' }, el('i'), 'Nouveau'));
}

function ligneOuvert(q) {
  const b = el('button', {
    type: 'button', class: 'bt' + (q.interesse ? ' q' : ' t'),
    on: { click: e => interet(q, e.currentTarget) },
  }, q.interesse ? 'Retirer' : 'Je peux le faire');
  return el('div', { class: 'emp-ouvert' },
    el('div', { class: 'emp-date' }, el('span', null, jourCourt(q.date).split(' ')[0]), el('b', { class: 'num' }, String(Number(q.date.slice(8))))),
    el('div', { class: 'tx' }, el('b', { class: 'num' }, plage(q)), el('span', null, [q.travail, heures(q.minutes)].filter(Boolean).join(' · ')),
      q.interesse ? el('span', { class: 'pst ok' }, el('i'), 'Proposé') : null),
    b);
}

async function interet(q, b) {
  boutonOccupe(b, true);
  try {
    await api('/portal/employe/interet', { quart: q.id, oui: !q.interesse });
    boutonOccupe(b, false);
    if (!q.interesse) await reussir(b, 'Proposé');
    else annoncer('Proposition retirée.', { discret: true });
    setTimeout(relire, q.interesse ? 0 : 450);
  } catch (e) { annoncer(e.message, { erreur: true }); boutonOccupe(b, false); }
}

function detail(q) {
  ouvrirFeuille({
    titre: jourLong(q.date), sous: `${plage(q)} · ${heures(q.minutes)}`,
    construire(corps, f) {
      const avec = avecTexte(q);
      corps.append(el('dl', { class: 'emp-dl' },
        q.travail ? [el('dt', null, 'Travail'), el('dd', null, q.travail)] : null,
        q.adresse ? [el('dt', null, 'Adresse'), el('dd', null, el('a', { href: itineraire(q.adresse), target: '_blank', rel: 'noopener' }, q.adresse))] : null,
        avec ? [el('dt', null, 'Équipe'), el('dd', null, avec.replace(/^Avec /, ''))] : null,
        q.pause ? [el('dt', null, 'Pause'), el('dd', null, `${q.pause} min, non payée`)] : null,
        q.note ? [el('dt', null, 'Note'), el('dd', null, q.note)] : null,
        q.entree ? [el('dt', null, 'Pointage'), el('dd', { class: 'num' }, `Arrivée ${h(q.entree.slice(11, 16))}${q.sortie ? `, départ ${h(q.sortie.slice(11, 16))}` : ''}`)] : null));
      if (!q.confirme_le) corps.append(el('button', { type: 'button', class: 'bt p plein', on: { click: async e => { await confirmerQuart(q, e.currentTarget, false); f.fermer(); relire(); } } }, icone('check'), 'Bien reçu'));
    },
  });
}

async function confirmerQuart(q, b, ensuite = true) {
  boutonOccupe(b, true);
  try {
    await api('/portal/employe/quart/confirmer', { id: q.id });
    boutonOccupe(b, false);
    await reussir(b, 'Confirmé');
    if (ensuite) setTimeout(relire, 450);
  } catch (e) { annoncer(e.message, { erreur: true }); boutonOccupe(b, false); }
}

async function toutConfirmer(liste, b) {
  boutonOccupe(b, true);
  try {
    for (const q of liste) await api('/portal/employe/quart/confirmer', { id: q.id });
    boutonOccupe(b, false);
    await reussir(b, `${liste.length} quarts confirmés`);
    setTimeout(relire, 450);
  } catch (e) { annoncer(e.message, { erreur: true }); boutonOccupe(b, false); }
}

// ─── Disponibilités ──────────────────────────────────────────────────────
function dispos(z) {
  const d = moi.employe.dispos || {};
  const lignes = JOURS.map((nom, i) => {
    const p = (d[i] || [])[0] || '';
    const coche = el('input', { type: 'checkbox', role: 'switch', id: 'di-' + i, checked: moi.employe.dispos ? !!p : i < 5 });
    const de = el('input', { class: 'entree', type: 'time', step: '900', value: p ? p.slice(0, 5) : '07:00', 'aria-label': `${nom}, de` });
    const a = el('input', { class: 'entree', type: 'time', step: '900', value: p ? p.slice(6) : '18:00', 'aria-label': `${nom}, à` });
    const heuresL = el('div', { class: 'emp-di-h' }, de, el('span', null, 'à'), a);
    const maj = () => { heuresL.hidden = !coche.checked; };
    coche.addEventListener('change', maj); maj();
    return { i, coche, de, a, n: el('div', { class: 'emp-di' }, el('label', { for: 'di-' + i }, el('b', null, nom), coche), heuresL) };
  });
  const bouton = el('button', { type: 'submit', class: 'bt p plein' }, 'Enregistrer');
  const form = el('form', { class: 'pile', novalidate: true }, el('section', { class: 'carte emp-dis' }, lignes.map(l => l.n)), bouton);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const sortie = {};
    for (const l of lignes) if (l.coche.checked) {
      if (!l.de.value || !l.a.value || l.de.value >= l.a.value) { annoncer(`Vérifiez les heures du ${JOURS[l.i].toLowerCase()}.`, { erreur: true }); secouer(l.n); return; }
      sortie[l.i] = [`${l.de.value}-${l.a.value}`];
    }
    boutonOccupe(bouton, true);
    try {
      const r = await api('/portal/employe/dispos', { dispos: sortie });
      moi.employe.dispos = r.dispos;
      boutonOccupe(bouton, false);
      reussir(bouton, 'Enregistré · votre employeur les voit');
    } catch (x) { annoncer(x.message, { erreur: true }); boutonOccupe(bouton, false); }
  });
  vider(z, entete('Disponibilités', 'Les jours et heures où vous pouvez travailler'), form);
}

// ─── Congés ──────────────────────────────────────────────────────────────
const ETATS = { demande: ['En attente', 'att'], accepte: ['Accepté', 'ok'], refuse: ['Refusé', 'gris'] };
const MOTIFS = ['Vacances', 'Rendez-vous', 'Personnel', 'Maladie'];

function conges(z) {
  const liste = moi.conges.filter(c => c.etat !== 'retire').sort((a, b) => (a.du < b.du ? 1 : -1));
  vider(z,
    entete('Congés', null),
    el('button', { type: 'button', class: 'bt p plein', on: { click: demanderConge } }, icone('ajout'), 'Demander un congé'),
    el('section', { class: 'carte' }, liste.length ? liste.map(c => el('div', { class: 'em-co' },
      el('div', { class: 'tx' }, el('b', null, c.du === c.au ? jourCourt(c.du) : `${jourCourt(c.du)} au ${jourCourt(c.au)}`), c.motif ? el('span', null, c.motif) : null),
      el('span', { class: 'pst ' + ETATS[c.etat][1] }, el('i'), ETATS[c.etat][0]),
      c.etat === 'demande' ? el('button', {
        type: 'button', class: 'bt q', on: {
          click: async () => {
            if (!await confirmer({ titre: 'Retirer la demande', oui: 'Retirer', danger: true })) return;
            try { await api('/portal/employe/conge/retirer', { id: c.id }); annoncer('Demande retirée.', { discret: true }); relire(); } catch (e) { annoncer(e.message, { erreur: true }); }
          },
        },
      }, 'Retirer') : null)) : el('p', { class: 'vide' }, 'Aucune demande de congé.')));
}

function demanderConge() {
  ouvrirFeuille({
    titre: 'Demander un congé',
    focusChamp: false,
    construire(corps, f) {
      const demain = plusJours(auj(), 1);
      const du = el('input', { class: 'entree', id: 'co-du', type: 'date', value: demain, min: auj() });
      const au = el('input', { class: 'entree', id: 'co-au', type: 'date', value: demain, min: auj() });
      du.addEventListener('change', () => { if (au.value < du.value) au.value = du.value; au.min = du.value; });
      const motif = el('input', { class: 'entree', id: 'co-motif', maxlength: '120', autocomplete: 'off' });
      const puces = el('div', { class: 'puces emp-motifs', role: 'group', 'aria-label': 'Motif' }, MOTIFS.map(m => el('button', {
        type: 'button', 'aria-pressed': 'false',
        on: { click: e => { motif.value = m; for (const x of puces.children) x.setAttribute('aria-pressed', String(x === e.currentTarget)); } },
      }, m)));
      const b = el('button', { type: 'submit', class: 'bt p plein' }, 'Envoyer la demande');
      const err = erreurBloc();
      const form = el('form', { class: 'pile', novalidate: true },
        el('div', { class: 'em-2' }, champ('co-du', 'Du', du), champ('co-au', 'Au', au)),
        el('div', { class: 'champ' }, el('label', { for: 'co-motif' }, 'Motif (facultatif)'), puces, motif), err, b);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        montrer(err, '');
        boutonOccupe(b, true);
        try {
          await api('/portal/employe/conge', { du: du.value, au: au.value, motif: motif.value.trim(), cle: hex(8) });
          boutonOccupe(b, false);
          await reussir(b, 'Demande envoyée');
          f.fermer();
          relire();
        } catch (x) { montrer(err, x.message); secouer(form); boutonOccupe(b, false); }
      });
      corps.append(form);
    },
  });
}

// ─── Profil ──────────────────────────────────────────────────────────────
function profil(z) {
  const p = moi.profil || { nom: moi.employe.nom, telephone: '', courriel: '' };
  const nom = el('input', { class: 'entree', id: 'pr-nom', maxlength: '60', value: p.nom, autocomplete: 'name', autocapitalize: 'words' });
  const tel = el('input', { class: 'entree', id: 'pr-tel', type: 'tel', inputmode: 'tel', maxlength: '40', autocomplete: 'tel', value: (p.telephone || '').replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '$1 $2-$3') });
  const courriel = el('input', { class: 'entree', id: 'pr-courriel', type: 'email', inputmode: 'email', maxlength: '254', autocomplete: 'email', autocapitalize: 'none', spellcheck: 'false', value: p.courriel || '' });
  const err = erreurBloc();
  const b = el('button', { type: 'submit', class: 'bt p plein' }, 'Enregistrer');
  const form = el('form', { class: 'pile emp-carte-form', novalidate: true },
    champ('pr-nom', 'Prénom et nom', nom), champ('pr-tel', 'Cellulaire', tel), champ('pr-courriel', 'Courriel', courriel),
    el('p', { class: 'aide-champ' }, 'Votre cellulaire ou votre courriel sert à vous connecter. Votre employeur voit ces informations.'), err, b);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    montrer(err, '');
    boutonOccupe(b, true);
    try {
      const r = await api('/portal/employe/profil', { nom: nom.value.trim(), telephone: tel.value.trim(), courriel: courriel.value.trim() });
      moi.profil = r.profil;
      moi.employe.nom = r.profil.nom;
      boutonOccupe(b, false);
      reussir(b, 'Enregistré');
    } catch (x) { montrer(err, x.message); secouer(form); boutonOccupe(b, false); }
  });
  const sons = el('input', { type: 'checkbox', role: 'switch', id: 'pr-sons', checked: sonsActifs() });
  sons.addEventListener('change', () => reglerSons(sons.checked));
  vider(z,
    entete('Profil', p.poste || null),
    el('section', { class: 'carte' }, el('div', { class: 'th' }, el('h2', null, 'Mes informations')), form),
    el('section', { class: 'carte emp-reglages' },
      el('button', { type: 'button', class: 'menu-l', on: { click: changerMotDePasse } }, icone('cadenas'), el('span', null, 'Changer le mot de passe'), icone('chev', 'ch')),
      el('label', { class: 'inter emp-sons', for: 'pr-sons' }, el('span', null, el('b', null, 'Sons'), el('small', null, 'Un petit son quand une action réussit')), sons)),
    ligneInstallation(),
    el('button', {
      type: 'button', class: 'bt plein q danger', on: {
        click: async () => {
          if (!await confirmer({ titre: 'Se déconnecter', texte: 'Vous vous reconnecterez avec votre cellulaire ou votre courriel et votre mot de passe.', oui: 'Se déconnecter', danger: true })) return;
          oublier();
          history.replaceState(null, '', location.pathname + location.search);
          accueil();
        },
      },
    }, icone('sortie'), 'Se déconnecter'));
}

function changerMotDePasse() {
  ouvrirFeuille({
    titre: 'Changer le mot de passe', sous: 'Vos autres appareils seront déconnectés.',
    construire(corps, f) {
      const actuel = motDePasse('mp-actuel', { nouveau: false, autocomplete: 'current-password' });
      const nouveau = motDePasse('mp-nouveau');
      const err = erreurBloc();
      const b = el('button', { type: 'submit', class: 'bt p plein' }, 'Enregistrer');
      const form = el('form', { class: 'pile', novalidate: true },
        champ('mp-actuel', 'Mot de passe actuel', actuel.bloc), champ('mp-nouveau', 'Nouveau mot de passe', nouveau.bloc, nouveau.regles), err, b);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        montrer(err, '');
        boutonOccupe(b, true);
        try {
          const r = await api('/portal/employe/mot-de-passe', { actuel: actuel.entree.value, nouveau: nouveau.entree.value });
          garder({ jeton: r.jeton }, false);
          boutonOccupe(b, false);
          await reussir(b, 'Mot de passe changé');
          f.fermer();
        } catch (x) { montrer(err, x.message); secouer(form); boutonOccupe(b, false); }
      });
      corps.append(form);
    },
  });
}

// ─── Installer l'app (une ligne, tant qu'elle ne l'est pas) ──────────────
let invite = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; });
function ligneInstallation() {
  const installee = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if (installee || demo) return null;
  const ios = /iPhone|iPod|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return el('div', { class: 'carte emp-install' }, icone('installer'),
    el('div', null, el('b', null, 'Ajouter à l’écran d’accueil'),
      el('small', null, ios ? 'Touchez Partager, puis « Sur l’écran d’accueil ».' : 'Pour ouvrir votre horaire d’un toucher.')),
    !ios && invite ? el('button', { type: 'button', class: 'bt t', on: { click: async () => { invite.prompt(); invite = null; } } }, 'Ajouter') : null);
}

// ─── Démarrage ───────────────────────────────────────────────────────────
async function demarrer() {
  initialiserFeuille();
  preparerRetour();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    const a = new URL('sw.js', location.href).href;
    navigator.serviceWorker.register(politique ? politique.createScriptURL(a) : a, { scope: './' }).catch(() => {});
  }
  // Un lien d'invitation ouvert pendant que l'app est déjà ouverte (même onglet) : l'écran du lien, même connecté
  const lienDe = () => {
    const m = /^#invitation=([A-Za-z0-9_.-]{20,2000})$/.exec(location.hash);
    if (m) history.replaceState(null, '', location.pathname + location.search + '#horaire');   // le lien ne reste pas dans l'adresse
    return m;
  };
  window.addEventListener('hashchange', () => {
    const m = lienDe();
    if (m) invitation(m[1]);
    else if (jeton) router();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && moi) relire(); });
  const lien = lienDe();
  if (new URLSearchParams(location.search).get('demo') === '1') {
    demo = await import('../js/demo-employes.js');
    const base = Date.parse('2026-12-07T10:05:00-05:00'), t0 = Date.now();
    etat.horloge = () => new Date(base + (Date.now() - t0));
    demo.initialiser(etat.horloge);
    etat.demo = demo;
    document.getElementById('bandeau-demo').hidden = false;
    if (lien) return invitation(lien[1]);
    jeton = 'demo';
    return router();
  }
  if (lien) return invitation(lien[1]);
  try { jeton = localStorage.getItem(CLE) || ''; } catch (e) { jeton = ''; }
  if (!jeton) return accueil();
  router();
}

demarrer().catch(e => { console.error(e); annoncer('L’app n’a pas pu démarrer. Rechargez la page.', { erreur: true, duree: 20000 }); });
