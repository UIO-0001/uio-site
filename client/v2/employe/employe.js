// « Mon horaire » : l'app des employés d'un commerce (agenceuio.ca/client/v2/employe/), comme Agendrix :
// l'employeur envoie un lien d'invitation (#invitation=…) ; l'employé y crée son compte (nom, cellulaire et/ou
// courriel, mot de passe), puis se connecte où il veut avec son cellulaire ou son courriel. Mot de passe
// oublié : l'employeur envoie un nouveau lien, qui ouvre « Nouveau mot de passe ».
// L'employé fait quatre choses : voir ses quarts, les confirmer, donner ses disponibilités, demander un congé
// (en touchant un de ses quarts, ou pour plusieurs jours dans Congés).
// Écrans : #horaire, #dispos, #conges, #compte. Téléphone : barre d'onglets en bas ; ordinateur : barre en haut
// et les quarts en tableau.
// Notifications : « Compte » active celles de cet appareil (employes_avis.py) ; sans réseau, la dernière copie de l'horaire
// s'affiche avec « Hors ligne ». Serveur : employes.py (/portal/employe/*). En démonstration (?demo=1) : aucune requête, demo-employes.js
// répond avec les mêmes formes (?demo=1#invitation=demo-invitation-employe-c3 : création du compte).
import { etat, ErreurApi } from '../js/etat.js';
import { el, vider, icone, annoncer, ouvrirFeuille, initialiserFeuille, boutonOccupe, hex, itineraire, confirmer, pluriel } from '../js/ui.js';
import { h, plage, heures, jourCourt, selectHeure } from '../js/employes.js';
import { plusJours, isoJour, lundiDe } from '../js/demo-employes.js';
import { preparer as preparerRetour, sonsActifs, reglerSons, vibrationsActives, reglerVibrations } from '../js/retour.js';

const BACKEND = 'https://uio-backend.onrender.com';
const CLE = 'uio-employe';
const CLE_COMMERCE = 'uio-employe-commerce';
const CLE_COPIE = 'uio-employe-moi';              // dernière réponse de /moi, pour s'ouvrir sans réseau (effacée à la déconnexion)
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juill.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const ONGLETS = [['horaire', 'Horaire', 'agenda'], ['dispos', 'Disponibilités', 'horloge'], ['conges', 'Congés', 'drapeau'], ['compte', 'Compte', 'moi']];
const SANS_JETON = new Set(['/portal/employe/connexion', '/portal/employe/compte', '/portal/employe/invitation']);

let demo = null;
let moi = null;
let jeton = '';
const maintenant = () => (etat.horloge ? etat.horloge() : new Date());
const auj = () => isoJour(maintenant());
const appareil = () => ({ id: hex(8), nom: /iPhone/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'Navigateur' });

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
function oublier() { jeton = ''; moi = null; try { localStorage.removeItem(CLE); localStorage.removeItem(CLE_COPIE); } catch (e) { /* rien */ } }

// L'horaire lu pour la dernière fois, gardé sur l'appareil de CET employé seulement
function garderCopie(r) {
  try { localStorage.setItem(CLE_COPIE, JSON.stringify({ employe: r.employe.id, quand: new Date().toISOString(), donnees: r })); } catch (e) { /* stockage plein ou bloqué */ }
}
function lireCopie() {
  try {
    const c = JSON.parse(localStorage.getItem(CLE_COPIE) || 'null');
    return c && c.donnees && c.donnees.employe && c.employe === c.donnees.employe.id ? c : null;
  } catch (e) { return null; }
}
// La réponse du serveur ; sans réseau, la dernière copie, marquée « hors_ligne » avec l'heure de sa lecture
async function lireMoi() {
  if (demo && new URLSearchParams(location.search).get('hors') === '1') {
    const r = await api('/portal/employe/moi');
    r.hors_ligne = new Date(maintenant().getTime() - 2 * 3600e3).toISOString();
    return r;
  }
  try {
    const r = await api('/portal/employe/moi');
    if (!demo) garderCopie(r);
    return r;
  } catch (e) {
    const c = e.code === 'reseau' ? lireCopie() : null;
    if (!c) throw e;
    return { ...c.donnees, hors_ligne: c.quand };
  }
}
const commerce = () => { try { return localStorage.getItem(CLE_COMMERCE) || ''; } catch (e) { return ''; } };

// ─── Petits morceaux ─────────────────────────────────────────────────────
const zone = () => document.getElementById('ecran');
const champ = (id, libelle, entree, aide = null) => el('div', { class: 'champ' }, el('label', { for: id }, libelle), entree, aide);
const erreurBloc = () => el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
const montrer = (n, m) => { n.textContent = m; n.hidden = !m; };
const pastille = (texte, sorte) => el('span', { class: 'pst ' + sorte }, el('i', { 'aria-hidden': 'true' }), texte);
const telLisible = t => (t || '').replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '$1 $2-$3');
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

// Connexion, création du compte, nouveau mot de passe : une carte au centre, sans navigation
function pleinEcran(titre, sous, ...contenu) {
  document.getElementById('onglets').hidden = true;
  document.getElementById('emp-entete').hidden = true;
  document.body.classList.add('emp-seul');
  document.title = 'Mon horaire';
  vider(zone(), el('div', { class: 'emp-accueil' },
    el('div', { class: 'emp-carte' },
      el('div', { class: 'emp-marque' },
        el('span', { class: 'emp-logo', 'aria-hidden': 'true' }, icone('agenda')),
        el('div', null, el('h1', null, titre), sous ? el('p', null, sous) : null)),
      ...contenu.filter(x => !(x && x.classList && x.classList.contains('emp-aide')))),
    contenu.find(x => x && x.classList && x.classList.contains('emp-aide')) || null));
}

// ─── Se connecter ────────────────────────────────────────────────────────
function accueil(message = '') {
  const ident = el('input', { class: 'entree', id: 'cx-id', type: 'text', inputmode: 'email', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', maxlength: '254', required: true });
  const mdp = motDePasse('cx-mdp', { nouveau: false, autocomplete: 'current-password' });
  const err = erreurBloc();
  const b = el('button', { type: 'submit', class: 'bt p plein' }, 'Se connecter');
  const form = el('form', { class: 'pile', novalidate: true },
    champ('cx-id', 'Cellulaire ou courriel', ident),
    champ('cx-mdp', 'Mot de passe', mdp.bloc), err, b);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    montrer(err, '');
    if (!ident.value.trim() || !mdp.entree.value) { montrer(err, 'Écrivez votre cellulaire ou votre courriel, et votre mot de passe.'); return; }
    boutonOccupe(b, true);
    try {
      const r = await api('/portal/employe/connexion', { identifiant: ident.value.trim(), mot_de_passe: mdp.entree.value, entreprise: commerce(), appareil: appareil() });
      garder(r);
      allerHoraire();
    } catch (x) {
      boutonOccupe(b, false);
      montrer(err, x.message);
      mdp.entree.select();
    }
  });
  pleinEcran('Mon horaire', 'Connexion des employés',
    message ? el('p', { class: 'emp-message', role: 'status' }, message) : null,
    form,
    el('div', { class: 'emp-aide' },
      el('p', null, 'Première connexion : ouvrez le lien d’invitation reçu de votre employeur.'),
      el('p', null, 'Mot de passe oublié : demandez un nouveau lien à votre employeur.'),
      demo ? null : el('p', null, el('a', { href: '?demo=1' }, 'Voir une démonstration'))));
}

// ─── Le lien d'invitation : créer son compte, ou un nouveau mot de passe ──
async function invitation(code) {
  pleinEcran('Mon horaire', '', el('div', { class: 'squelette', 'aria-busy': 'true' }, el('i'), el('i'), el('i')));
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
    const form = el('form', { class: 'pile', novalidate: true },
      champ('cp-mdp', 'Nouveau mot de passe', mdp.bloc, mdp.regles),
      el('p', { class: 'aide-champ' }, 'Vos autres appareils seront déconnectés.'), err, b);
    form.addEventListener('submit', ev => envoyerCompte(ev, b, err, { invitation: code, mot_de_passe: mdp.entree.value, appareil: appareil() }, false));
    return pleinEcran('Nouveau mot de passe', [p.nom, lu.entreprise].filter(Boolean).join(' · '), form);
  }
  const nom = el('input', { class: 'entree', id: 'cp-nom', maxlength: '60', value: p.nom || '', autocomplete: 'name', autocapitalize: 'words', required: true });
  const tel = el('input', { class: 'entree', id: 'cp-tel', type: 'tel', inputmode: 'tel', maxlength: '40', autocomplete: 'tel', value: telLisible(p.telephone) });
  const courriel = el('input', { class: 'entree', id: 'cp-courriel', type: 'email', inputmode: 'email', maxlength: '254', autocomplete: 'email', autocapitalize: 'none', spellcheck: 'false', value: p.courriel || '' });
  const b = el('button', { type: 'submit', class: 'bt p plein' }, 'Créer mon compte');
  const form = el('form', { class: 'pile', novalidate: true },
    champ('cp-nom', 'Prénom et nom', nom),
    champ('cp-tel', 'Cellulaire', tel),
    champ('cp-courriel', 'Courriel (facultatif)', courriel),
    champ('cp-mdp', 'Mot de passe', mdp.bloc, mdp.regles),
    el('p', { class: 'aide-champ' }, 'Connexion avec votre cellulaire ou votre courriel.'),
    err, b);
  form.addEventListener('submit', ev => {
    if (!nom.value.trim()) { ev.preventDefault(); montrer(err, 'Écrivez votre nom.'); nom.focus(); return; }
    if (!tel.value.trim() && !courriel.value.trim()) { ev.preventDefault(); montrer(err, 'Écrivez votre cellulaire ou votre courriel : il servira à vous connecter.'); tel.focus(); return; }
    envoyerCompte(ev, b, err, {
      invitation: code, nom: nom.value.trim(), telephone: tel.value.trim(), courriel: courriel.value.trim(),
      mot_de_passe: mdp.entree.value, appareil: appareil(),
    }, true);
  });
  pleinEcran('Créer votre compte', lu.entreprise, form);
}

async function envoyerCompte(ev, b, err, corps, nouveau) {
  ev.preventDefault();
  montrer(err, '');
  if (String(corps.mot_de_passe || '').length < 8) { montrer(err, 'Le mot de passe doit avoir au moins 8 caractères.'); return; }
  boutonOccupe(b, true);
  try {
    const r = await api('/portal/employe/compte', corps);
    garder(r);
    allerHoraire();
    annoncer(nouveau ? 'Compte créé.' : 'Mot de passe enregistré.');
  } catch (x) {
    boutonOccupe(b, false);
    montrer(err, x.message);
  }
}

function allerHoraire() {
  if (location.hash === '#horaire') router();
  else location.hash = '#horaire';                  // hashchange → router
}

// ─── Coquille : barre du haut (ordinateur), onglets du bas (téléphone) ───
function coquille(courant) {
  document.body.classList.remove('emp-seul');
  const nav = document.getElementById('onglets');
  nav.hidden = false;
  vider(nav, ONGLETS.map(([k, t, i]) => el('a', { href: '#' + k, 'aria-current': k === courant ? 'page' : null }, icone(i), el('span', null, t))));
  const haut = document.getElementById('emp-entete');
  haut.hidden = false;
  vider(haut, el('div', { class: 'emp-barre-in' },
    el('div', { class: 'emp-id' },
      el('span', { class: 'emp-logo', 'aria-hidden': 'true' }, icone('agenda')),
      el('div', null, el('b', null, moi ? moi.entreprise : 'Mon horaire'), el('span', null, 'Mon horaire'))),
    el('nav', { class: 'emp-nav', 'aria-label': 'Navigation' },
      ONGLETS.map(([k, t]) => el('a', { href: '#' + k, 'aria-current': k === courant ? 'page' : null }, t))),
    moi ? el('span', { class: 'emp-qui' }, moi.employe.nom) : null));
}

const ECRANS = { horaire, dispos, conges, compte };

async function router() {
  const voulu = location.hash.slice(1) === 'profil' ? 'compte' : location.hash.slice(1);
  const nom = ECRANS[voulu] ? voulu : 'horaire';
  const z = zone();
  try {
    if (!moi) moi = await lireMoi();
  } catch (e) {
    if (e.statut !== 401) {
      coquille(nom);
      vider(z, el('div', { class: 'erreur-ecran', role: 'alert' }, el('b', null, 'Impossible d’afficher votre horaire.'), el('p', null, e.message),
        el('button', { type: 'button', class: 'bt', on: { click: () => router() } }, 'Réessayer')));
    }
    return;
  }
  coquille(nom);
  document.title = `${ONGLETS.find(o => o[0] === nom)[1]} · ${moi.entreprise}`;
  ECRANS[nom](z);
}

async function relire() {
  try { moi = await lireMoi(); router(); } catch (e) { /* l'écran garde ce qu'il a */ }
}

function entete(titre, sous = null, action = null) {
  return el('div', { class: 'emp-tete' },
    el('span', { class: 'emp-co' }, moi.entreprise),
    el('h1', null, titre),
    action ? el('div', { class: 'actions' }, action) : null,
    sous ? el('span', { class: 'sous' }, sous) : null,
    moi && moi.hors_ligne ? el('span', { class: 'emp-hors', role: 'status' }, `Hors ligne · horaire du ${jourCourt(isoJour(new Date(moi.hors_ligne)))}, ${h(new Date(moi.hors_ligne).toTimeString().slice(0, 5))}`) : null);
}

function jourLong(iso) {
  const [a, m, j] = iso.split('-').map(Number);
  const i = (new Date(Date.UTC(a, m - 1, j)).getUTCDay() + 6) % 7;
  return `${JOURS[i]} ${j === 1 ? '1er' : j} ${MOIS[m - 1]}`;
}
const relatif = iso => (iso === auj() ? 'Aujourd’hui' : iso === plusJours(auj(), 1) ? 'Demain' : '');

function bornes(q) {
  const [a, m, j] = q.date.split('-').map(Number);
  const d0 = new Date(a, m - 1, j).getTime();
  const deb = Number(q.debut.slice(0, 2)) * 60 + Number(q.debut.slice(3));
  let fin = Number(q.fin.slice(0, 2)) * 60 + Number(q.fin.slice(3));
  if (fin <= deb) fin += 1440;
  return [d0 + deb * 60000, d0 + fin * 60000];
}
const equipeDe = q => (q.avec && q.avec.length ? (q.avec.length > 1 ? q.avec.slice(0, -1).join(', ') + ' et ' + q.avec[q.avec.length - 1] : q.avec[0]) : '');
const pauseTexte = q => (q.pause ? `${q.pause} min, ${q.pause_payee ? 'payée' : 'non payée'}` : 'Sans pause');
const dureeTexte = q => `${heures(q.minutes)}${q.pause ? ` · pause ${q.pause} min${q.pause_payee ? ' payée' : ''}` : ''}`;
// Une adresse qui ouvre l'itinéraire
const lienAdresse = a => el('a', { class: 'emp-itin', href: itineraire(a), target: '_blank', rel: 'noopener', on: { click: e => e.stopPropagation() } }, a);

// ─── Horaire ─────────────────────────────────────────────────────────────
function titreSemaine(L) {
  const L0 = lundiDe(auj());
  if (L === L0) return 'Cette semaine';
  if (L === plusJours(L0, 7)) return 'Semaine prochaine';
  const [, m, j] = L.split('-').map(Number);
  return `Semaine du ${j === 1 ? '1er' : j} ${MOIS_C[m - 1]}`;
}

function horaire(z) {
  const t = maintenant().getTime();
  const avenir = moi.quarts.filter(q => bornes(q)[1] > t);
  const passes = moi.quarts.filter(q => !avenir.includes(q)).reverse();
  const aConfirmer = avenir.filter(q => !q.confirme_le && !congeDu(q.date));
  const semaines = [];
  for (const q of avenir) {
    const L = lundiDe(q.date);
    const s = semaines[semaines.length - 1];
    if (s && s.L === L) s.quarts.push(q); else semaines.push({ L, quarts: [q] });
  }
  vider(z,
    entete('Horaire', `${heures(moi.minutes_semaine)} cette semaine`),
    aConfirmer.length ? el('div', { class: 'emp-avis' },
      el('i', { 'aria-hidden': 'true' }),
      el('button', { type: 'button', class: 'emp-avis-b', on: { click: () => allerAuQuart(aConfirmer[0]) } }, pluriel(aConfirmer.length, 'quart à confirmer', 'quarts à confirmer')),
      aConfirmer.length > 1 ? el('button', { type: 'button', class: 'bt p', on: { click: e => toutConfirmer(aConfirmer, e.currentTarget) } }, 'Tout confirmer') : null) : null,
    semaines.length ? semaines.map(s => sectionSemaine(s)) : el('section', { class: 'carte' }, el('p', { class: 'vide' }, 'Aucun quart à venir.')),
    passes.length ? el('details', { class: 'carte emp-passes' },
      el('summary', { class: 'th' }, el('h2', null, '7 derniers jours'), el('span', { class: 'droite num' }, heures(passes.reduce((s, q) => s + q.minutes, 0))), icone('chev', 'ch')),
      passes.map(q => el('button', { type: 'button', class: 'emp-p', on: { click: () => detail(q) } },
        el('span', { class: 'num' }, jourCourt(q.date)), el('span', { class: 'num' }, plage(q)),
        el('span', { class: 'tr' }, q.travail || ''), el('span', { class: 'num dr' }, heures(q.minutes))))) : null,
    ligneInstallation());
}

function sectionSemaine(s) {
  const total = s.quarts.reduce((x, q) => x + q.minutes, 0);
  const statut = q => {
    const c = congeDu(q.date);
    if (c) return pastilleConge(c);
    return q.confirme_le ? pastille('Confirmé', 'ok')
      : el('button', { type: 'button', class: 'bt p', on: { click: e => { e.stopPropagation(); confirmerQuart(q, e.currentTarget); } } }, icone('check'), 'Confirmer');
  };
  const tableau = el('table', { class: 'tab emp-tab' },
    el('thead', null, el('tr', null, ['Jour', 'Heures', 'Travail', 'Départ', 'Arrivée', 'Camion', 'Équipe', 'Statut'].map(x => el('th', { scope: 'col' }, x)))),
    el('tbody', null, s.quarts.map(q => el('tr', { class: 'cliquable', dataset: { q: q.id }, on: { click: () => detail(q) } },
      el('td', null,
        el('button', { type: 'button', class: 'emp-jour-b', on: { click: e => { e.stopPropagation(); detail(q); } } }, jourCourt(q.date)),
        relatif(q.date) ? el('div', { class: 'sb' }, relatif(q.date)) : null),
      el('td', { class: 'nw' }, el('span', { class: 'num' }, plage(q)), el('div', { class: 'sb num' }, dureeTexte(q))),
      el('td', null, q.travail || '—'),
      el('td', null, q.adresse ? lienAdresse(q.adresse) : '—'),
      el('td', null, q.arrivee ? lienAdresse(q.arrivee) : '—'),
      el('td', { class: 'nw' }, q.camion || '—'),
      el('td', null, equipeDe(q) || '—'),
      el('td', { class: 'nw' }, statut(q))))));
  // Téléphone : une carte par quart, pleine largeur
  // Une icône par ligne (départ, arrivée, camion…) pour retrouver l'info d'un coup d'œil
  const ligne = (nom, contenu, ic, ton = '') => (contenu ? el('div', { class: 'emp-qc-l' },
    el('span', { class: ton ? 'ic-' + ton : null }, icone(ic), nom), el('div', null, contenu)) : null);
  const liste = el('div', { class: 'emp-cartes' }, s.quarts.map(q => el('div', { class: 'emp-qc', dataset: { q: q.id } },
    el('button', { type: 'button', class: 'emp-l-main', on: { click: () => detail(q) } },
      el('span', { class: 'emp-date' + (q.date === auj() ? ' auj' : '') },
        el('span', null, jourCourt(q.date).split(' ')[0]), el('b', { class: 'num' }, String(Number(q.date.slice(8))))),
      el('span', { class: 'tx' },
        el('b', { class: 'num' }, plage(q)),
        el('span', null, q.travail || heures(q.minutes)),
        el('span', { class: 'sb num' }, dureeTexte(q)))),
    el('div', { class: 'emp-qc-d' },
      ligne('Départ', q.adresse ? lienAdresse(q.adresse) : null, 'itineraire', 'depart'),
      ligne('Arrivée', q.arrivee ? lienAdresse(q.arrivee) : null, 'drapeau', 'arrivee'),
      ligne('Camion', q.camion, 'camion'),
      ligne('Pause', pauseTexte(q), 'pause'),
      ligne('Équipe', equipeDe(q), 'equipe')),
    el('div', { class: 'emp-qc-pied' }, statut(q)))));
  return el('div', { class: 'cl-zone' }, el('section', { class: 'carte' },
    el('div', { class: 'th' }, el('h2', null, titreSemaine(s.L)), el('span', { class: 'droite num' }, heures(total))),
    el('div', { class: 'cl-tableau' }, tableau),
    el('div', { class: 'cl-liste' }, liste)));
}

// « N quarts à confirmer » : va au premier, visible dans la page (tableau ou carte), et le met en évidence un instant
function allerAuQuart(q) {
  const noeud = [...document.querySelectorAll('[data-q]')].find(n => n.dataset.q === q.id && n.offsetParent !== null);
  if (!noeud) { detail(q); return; }
  const calme = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  noeud.scrollIntoView({ block: 'center', behavior: calme ? 'auto' : 'smooth' });
  noeud.classList.add('emp-vise');
  const b = noeud.querySelector('button');
  if (b) b.focus({ preventScroll: true });
  setTimeout(() => noeud.classList.remove('emp-vise'), 2400);
}

// La fiche d'un quart : confirmer, demander un congé ce jour-là (ou retirer la demande), itinéraire.
function detail(q) {
  const passe = bornes(q)[1] <= maintenant().getTime();
  const c = congeDu(q.date);
  ouvrirFeuille({
    titre: jourLong(q.date),
    sous: `${plage(q)} · ${dureeTexte(q)}`,
    focusChamp: false,
    construire(corps, f) {
      const equipe = equipeDe(q);
      corps.append(el('dl', { class: 'emp-dl' },
        el('dt', null, 'Statut'), el('dd', null, c ? pastilleConge(c) : q.confirme_le ? pastille('Confirmé', 'ok') : passe ? pastille('Non confirmé', 'gris') : pastille('À confirmer', 'att')),
        c ? [el('dt', null, 'Congé'), el('dd', null, datesConge(c) + (c.motif ? ` · ${c.motif}` : ''))] : null,
        q.travail ? [el('dt', null, 'Travail'), el('dd', null, q.travail)] : null,
        q.adresse ? [el('dt', null, q.arrivee ? 'Départ' : 'Adresse'), el('dd', null, lienAdresse(q.adresse))] : null,
        q.arrivee ? [el('dt', null, 'Arrivée'), el('dd', null, lienAdresse(q.arrivee))] : null,
        q.camion ? [el('dt', null, 'Camion'), el('dd', null, q.camion)] : null,
        equipe ? [el('dt', null, 'Équipe'), el('dd', null, equipe)] : null,
        [el('dt', null, 'Pause'), el('dd', null, pauseTexte(q))],
        q.note ? [el('dt', null, 'Note'), el('dd', { class: 'emp-note' }, q.note)] : null));
      corps.append(el('div', { class: 'rangee-bt' },
        !c && !q.confirme_le && !passe ? el('button', { type: 'button', class: 'bt p plein', on: { click: async e => { if (await confirmerQuart(q, e.currentTarget)) f.fermer(); } } }, 'Confirmer le quart') : null,
        !c && !passe && q.date >= auj() ? el('button', { type: 'button', class: 'bt plein', on: { click: () => demanderConge(q) } }, 'Demander un congé') : null,
        c && c.etat === 'demande' && !passe ? el('button', { type: 'button', class: 'bt plein', on: { click: () => retirerConge(c) } }, 'Retirer la demande de congé') : null,
        q.adresse ? el('a', { class: 'bt plein', href: itineraire(q.adresse), target: '_blank', rel: 'noopener' }, icone('itineraire'), q.arrivee ? 'Itinéraire du départ' : 'Itinéraire') : null,
        q.arrivee ? el('a', { class: 'bt plein', href: itineraire(q.arrivee), target: '_blank', rel: 'noopener' }, icone('itineraire'), 'Itinéraire d’arrivée') : null));
    },
  });
}

// Confirmer : l'écran montre « Confirmé » tout de suite, puis relit le serveur
async function confirmerQuart(q, b) {
  boutonOccupe(b, true);
  try {
    await api('/portal/employe/quart/confirmer', { id: q.id });
    q.confirme_le = q.confirme_le || new Date().toISOString();
    annoncer('Quart confirmé.');
    router();
    relire();
    return true;
  } catch (e) { annoncer(e.message, { erreur: true }); boutonOccupe(b, false); return false; }
}

async function toutConfirmer(liste, b) {
  boutonOccupe(b, true);
  let n = 0;
  try {
    for (const q of liste) {
      await api('/portal/employe/quart/confirmer', { id: q.id });
      q.confirme_le = q.confirme_le || new Date().toISOString();
      n++;
    }
    annoncer(`${pluriel(n, 'quart confirmé', 'quarts confirmés')}.`);
  } catch (e) { annoncer(e.message, { erreur: true }); }
  router();
  relire();
}

// ─── Disponibilités ──────────────────────────────────────────────────────
function dispos(z) {
  const d = moi.employe.dispos || {};
  const lignes = JOURS.map((nom, i) => {
    const p = (d[i] || [])[0] || '';
    const coche = el('input', { type: 'checkbox', role: 'switch', id: 'di-' + i, checked: moi.employe.dispos ? !!p : i < 5 });
    const de = selectHeure('di-de-' + i, p ? p.slice(0, 5) : '07:00', { pas: 30, label: `${nom}, de` });
    const a = selectHeure('di-a-' + i, p ? p.slice(6) : '18:00', { pas: 30, label: `${nom}, à` });
    const heuresL = el('div', { class: 'emp-di-h' }, de, el('span', null, 'à'), a);
    const off = el('span', { class: 'emp-di-off' }, 'Non disponible');
    const maj = () => { heuresL.hidden = !coche.checked; off.hidden = coche.checked; };
    coche.addEventListener('change', maj); maj();
    return { i, coche, de, a, n: el('div', { class: 'emp-di' }, el('label', { class: 'inter', for: 'di-' + i }, el('b', null, nom), coche), heuresL, off) };
  });
  const err = erreurBloc();
  const bouton = el('button', { type: 'submit', class: 'bt p' }, 'Enregistrer');
  const form = el('form', { class: 'pile', novalidate: true },
    el('section', { class: 'carte emp-dis' }, lignes.map(l => l.n)), err, el('div', { class: 'emp-pied' }, bouton));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    montrer(err, '');
    const sortie = {};
    for (const l of lignes) if (l.coche.checked) {
      if (l.de.value >= l.a.value) { montrer(err, `Vérifiez les heures du ${JOURS[l.i].toLowerCase()} : la fin doit suivre le début.`); l.de.focus(); return; }
      sortie[l.i] = [`${l.de.value}-${l.a.value}`];
    }
    boutonOccupe(bouton, true);
    try {
      const r = await api('/portal/employe/dispos', { dispos: sortie });
      moi.employe.dispos = r.dispos;
      boutonOccupe(bouton, false);
      annoncer('Disponibilités enregistrées.');
    } catch (x) { montrer(err, x.message); boutonOccupe(bouton, false); }
  });
  vider(z, entete('Disponibilités', 'Vos disponibilités habituelles, chaque semaine.'), form);
}

// ─── Congés ──────────────────────────────────────────────────────────────
const ETATS = { demande: ['En attente', 'att'], accepte: ['Accepté', 'ok'], refuse: ['Refusé', 'gris'] };
const MOTIFS = ['Vacances', 'Maladie', 'Rendez-vous', 'Personnel', 'Autre'];
const datesConge = c => (c.du === c.au ? jourCourt(c.du) : `${jourCourt(c.du)} au ${jourCourt(c.au)}`);
// Le congé, demandé ou accepté, qui couvre ce jour : un quart ce jour-là n'est plus à confirmer.
const congeDu = iso => (moi.conges || []).find(c => (c.etat === 'demande' || c.etat === 'accepte') && c.du <= iso && iso <= c.au) || null;
const pastilleConge = c => (c.etat === 'accepte' ? pastille('Congé accepté', 'ok') : pastille('Congé demandé', 'att'));

async function retirerConge(c) {
  if (!await confirmer({ titre: 'Retirer la demande', texte: datesConge(c) + (c.motif ? ` · ${c.motif}` : ''), oui: 'Retirer', danger: true })) return;
  try { await api('/portal/employe/conge/retirer', { id: c.id }); annoncer('Demande retirée.', { discret: true }); relire(); } catch (e) { annoncer(e.message, { erreur: true }); }
}

function conges(z) {
  const liste = moi.conges.filter(c => c.etat !== 'retire').sort((a, b) => (a.du < b.du ? 1 : -1));
  const bRetirer = c => (c.etat === 'demande' ? el('button', { type: 'button', class: 'bt q', on: { click: () => retirerConge(c) } }, 'Retirer') : null);
  const tableau = el('table', { class: 'tab' },
    el('thead', null, el('tr', null, ['Dates', 'Motif', 'Statut', ''].map(x => el('th', { scope: 'col' }, x)))),
    el('tbody', null, liste.map(c => el('tr', null,
      el('td', { class: 'nw num' }, datesConge(c)),
      el('td', null, c.motif || '—'),
      el('td', null, pastille(...ETATS[c.etat])),
      el('td', { class: 'nb' }, bRetirer(c))))));
  const lignes = el('div', null, liste.map(c => el('div', { class: 'em-co' },
    el('div', { class: 'tx' }, el('b', { class: 'num' }, datesConge(c)), c.motif ? el('span', null, c.motif) : null),
    pastille(...ETATS[c.etat]), bRetirer(c))));
  vider(z,
    entete('Congés', 'Un seul quart : touchez-le dans Horaire.', el('button', { type: 'button', class: 'bt p', on: { click: () => demanderConge() } }, 'Demander un congé')),
    liste.length
      ? el('div', { class: 'cl-zone' }, el('section', { class: 'carte' }, el('div', { class: 'cl-tableau' }, tableau), el('div', { class: 'cl-liste' }, lignes)))
      : el('section', { class: 'carte' }, el('p', { class: 'vide' }, 'Aucune demande de congé.')));
}

// Depuis un quart (q) : les dates sont celles du quart, et « Au » s'allonge pour plusieurs jours.
// Depuis Congés : dès demain, sur une ou plusieurs journées (60 jours au plus), avec ou sans quart.
function demanderConge(q = null) {
  ouvrirFeuille({
    titre: 'Demander un congé',
    sous: q ? `Quart du ${jourLong(q.date).toLowerCase()}, ${plage(q)}` : null,
    focusChamp: false,
    construire(corps, f) {
      const premier = q ? q.date : plusJours(auj(), 1);
      const du = el('input', { class: 'entree', id: 'co-du', type: 'date', value: premier, min: auj() });
      const au = el('input', { class: 'entree', id: 'co-au', type: 'date', value: premier, min: premier });
      du.addEventListener('change', () => { if (au.value < du.value) au.value = du.value; au.min = du.value; });
      const motif = el('select', { class: 'entree', id: 'co-motif' }, MOTIFS.map(m => el('option', { value: m }, m)));
      const precision = el('input', { class: 'entree', id: 'co-precision', maxlength: '100', autocomplete: 'off' });
      const b = el('button', { type: 'submit', class: 'bt p plein' }, 'Envoyer la demande');
      const err = erreurBloc();
      const form = el('form', { class: 'pile', novalidate: true },
        el('div', { class: 'em-2' }, champ('co-du', 'Du', du), champ('co-au', 'Au', au)),
        champ('co-motif', 'Motif', motif),
        champ('co-precision', 'Précision (facultatif)', precision),
        q ? el('p', { class: 'aide-champ' }, 'Le quart reste à votre horaire jusqu’à la réponse de votre employeur.') : null,
        err, b);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        montrer(err, '');
        if (!du.value) { montrer(err, 'Choisissez la date du congé.'); du.focus(); return; }
        const p = precision.value.trim();
        const texte = motif.value === 'Autre' ? (p || 'Autre') : [motif.value, p].filter(Boolean).join(' · ');
        boutonOccupe(b, true);
        try {
          await api('/portal/employe/conge', { du: du.value, au: au.value || du.value, motif: texte.slice(0, 120), cle: hex(8) });
          f.fermer();
          annoncer('Demande envoyée.');
          relire();
        } catch (x) { montrer(err, x.message); boutonOccupe(b, false); }
      });
      corps.append(form);
    },
  });
}

// ─── Compte ──────────────────────────────────────────────────────────────
function compte(z) {
  const p = moi.profil || { nom: moi.employe.nom, telephone: '', courriel: '' };
  const nom = el('input', { class: 'entree', id: 'pr-nom', maxlength: '60', value: p.nom, autocomplete: 'name', autocapitalize: 'words' });
  const tel = el('input', { class: 'entree', id: 'pr-tel', type: 'tel', inputmode: 'tel', maxlength: '40', autocomplete: 'tel', value: telLisible(p.telephone) });
  const courriel = el('input', { class: 'entree', id: 'pr-courriel', type: 'email', inputmode: 'email', maxlength: '254', autocomplete: 'email', autocapitalize: 'none', spellcheck: 'false', value: p.courriel || '' });
  const err = erreurBloc();
  const b = el('button', { type: 'submit', class: 'bt p' }, 'Enregistrer');
  const form = el('form', { class: 'pile emp-form', novalidate: true },
    champ('pr-nom', 'Prénom et nom', nom),
    el('div', { class: 'emp-2' }, champ('pr-tel', 'Cellulaire', tel), champ('pr-courriel', 'Courriel', courriel)),
    el('p', { class: 'aide-champ' }, 'Le cellulaire ou le courriel sert à vous connecter.'), err, el('div', { class: 'emp-pied' }, b));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    montrer(err, '');
    boutonOccupe(b, true);
    try {
      const r = await api('/portal/employe/profil', { nom: nom.value.trim(), telephone: tel.value.trim(), courriel: courriel.value.trim() });
      moi.profil = r.profil;
      moi.employe.nom = r.profil.nom;
      boutonOccupe(b, false);
      annoncer('Coordonnées enregistrées.');
      coquille('compte');
    } catch (x) { montrer(err, x.message); boutonOccupe(b, false); }
  });
  const sons = el('input', { type: 'checkbox', role: 'switch', id: 'pr-sons', checked: sonsActifs() });
  sons.addEventListener('change', () => reglerSons(sons.checked));
  const vibrations = el('input', { type: 'checkbox', role: 'switch', id: 'pr-vibrations', checked: vibrationsActives() });
  vibrations.addEventListener('change', () => reglerVibrations(vibrations.checked));
  vider(z,
    entete('Compte', p.poste || null),
    el('section', { class: 'carte' }, el('div', { class: 'th' }, el('h2', null, 'Coordonnées')), form),
    el('section', { class: 'carte emp-reglages' },
      el('div', { class: 'th' }, el('h2', null, 'Préférences')),
      el('div', { class: 'emp-r' }, el('span', null, el('b', null, 'Mot de passe')),
        el('button', { type: 'button', class: 'bt', on: { click: changerMotDePasse } }, 'Modifier')),
      el('label', { class: 'inter emp-r', for: 'pr-sons' }, el('span', null, el('b', null, 'Activer les sons')), sons),
      el('label', { class: 'inter emp-r', for: 'pr-vibrations' }, el('span', null, el('b', null, 'Vibrations')), vibrations),
      ligneNotifications(z)),
    ligneInstallation(),
    el('div', { class: 'emp-pied' }, el('button', {
      type: 'button', class: 'bt q danger', on: {
        click: async () => {
          if (!await confirmer({ titre: 'Se déconnecter', texte: 'Reconnexion avec votre cellulaire ou votre courriel et votre mot de passe.', oui: 'Se déconnecter', danger: true })) return;
          oublier();
          history.replaceState(null, '', location.pathname + location.search);
          accueil();
        },
      },
    }, 'Se déconnecter')));
}

// ─── Notifications de cet appareil ───────────────────────────────────────
const b64uEnOctets = t => {
  const x = atob(String(t).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(t).length + 3) % 4));
  return Uint8Array.from(x, c => c.charCodeAt(0));
};
async function empreinteDe(adresse) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(adresse));
  return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
const surIos = () => /iPhone|iPod|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const dansLApp = () => navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;

function ligneNotifications() {
  const texte = el('small', null, 'Chargement…');
  const zoneBouton = el('div', { class: 'emp-r-b' });
  const ligne = el('div', { class: 'emp-r emp-notifs' }, el('span', null, el('b', null, 'Notifications'), texte), zoneBouton);
  const possible = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const dessiner = async () => {
    let e;
    try { e = await api('/portal/employe/notifications'); } catch (x) { texte.textContent = x.message; vider(zoneBouton); return; }
    const appareils = e.appareils || [];
    let ici = false, sub = null;
    if (demo) ici = appareils.includes('demo-cet-appareil');
    else if (possible) {
      try {
        const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 4000))]);
        sub = reg ? await reg.pushManager.getSubscription() : null;
        ici = !!(sub && appareils.includes(await empreinteDe(sub.endpoint)));
      } catch (x) { ici = false; }
    }
    const repli = e.courriel ? ' Sans notification, vous recevez un courriel.' : '';
    if (!demo && !possible) {
      const iphone = surIos() && !dansLApp();
      texte.textContent = iphone
        ? 'Sur iPhone, ajoutez d’abord l’app à l’écran d’accueil : Partager, puis « Sur l’écran d’accueil ». Ouvrez ensuite l’app depuis l’écran d’accueil pour les activer.'
        : 'Ce navigateur ne reçoit pas de notifications.' + repli;
      vider(zoneBouton);
      return;
    }
    texte.textContent = (ici ? 'Activées sur cet appareil. Vos quarts et vos congés y arrivent.' : 'Désactivées sur cet appareil. Vous serez averti de vos nouveaux quarts et de vos congés.') + (ici ? '' : repli);
    const b = el('button', { type: 'button', class: 'bt' }, ici ? 'Désactiver' : 'Activer sur cet appareil');
    b.addEventListener('click', async () => {
      boutonOccupe(b, true);
      try {
        if (demo) {
          await api(ici ? '/portal/employe/notifications/desactiver' : '/portal/employe/notifications/activer', ici ? { empreinte: 'demo-cet-appareil' } : { abonnement: { endpoint: 'demo-cet-appareil' } });
          annoncer(ici ? 'Notifications désactivées sur cet appareil.' : 'Notifications activées sur cet appareil.', { discret: ici });
        } else if (ici) {
          await api('/portal/employe/notifications/desactiver', { empreinte: await empreinteDe(sub.endpoint) });
          try { await sub.unsubscribe(); } catch (x) { /* déjà retiré */ }
          annoncer('Notifications désactivées sur cet appareil.', { discret: true });
        } else {
          const permis = await Notification.requestPermission();
          if (permis !== 'granted') throw new Error('Les notifications sont bloquées pour ce site dans les réglages du navigateur.');
          const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 4000))]);
          if (!reg) throw new Error('L’app n’est pas prête. Rechargez la page.');
          const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uEnOctets(e.cle) });
          await api('/portal/employe/notifications/activer', { abonnement: s.toJSON() });
          annoncer('Notifications activées sur cet appareil.');
        }
      } catch (x) { annoncer(x.message || 'Activation impossible.', { erreur: true }); }
      dessiner();
    });
    vider(zoneBouton, b);
  };
  dessiner();
  return ligne;
}

function changerMotDePasse() {
  ouvrirFeuille({
    titre: 'Modifier le mot de passe', sous: 'Vos autres appareils seront déconnectés.',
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
          f.fermer();
          annoncer('Mot de passe modifié.');
        } catch (x) { montrer(err, x.message); boutonOccupe(b, false); }
      });
      corps.append(form);
    },
  });
}

// ─── Installer l'app (téléphone, tant qu'elle ne l'est pas) ──────────────
let invite = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; });
function ligneInstallation() {
  const installee = navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  if (installee || demo || window.matchMedia('(min-width: 1024px)').matches) return null;
  const ios = /iPhone|iPod|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return el('div', { class: 'carte emp-install' },
    el('div', null, el('b', null, 'Ajouter à l’écran d’accueil'),
      el('small', null, ios ? 'Dans Safari : Partager, puis « Sur l’écran d’accueil ».' : 'L’horaire s’ouvre alors comme une app.')),
    !ios && invite ? el('button', { type: 'button', class: 'bt', on: { click: async () => { invite.prompt(); invite = null; } } }, 'Ajouter') : null);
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
  // Une notification touchée alors que l'app est ouverte : le service worker donne l'écran à ouvrir
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev => {
    const lien = ev.data && ev.data.type === 'uio-aller' ? String(ev.data.lien || '') : '';
    if (/^#(horaire|dispos|conges|compte)$/.test(lien)) location.hash = lien;
  });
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
