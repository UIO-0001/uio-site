// Les lectures partagées entre écrans : l'accueil (pastilles, drapeaux), les paramètres
// (gardés tant que l'app est ouverte) et le centre (visites du site, gardé 10 min).
import { etat } from './etat.js';
import { lire } from './api.js';
import { maintenant, cleJour } from './ui.js';

let accueilEnCours = null;

// Ce que l'appareil garde pour s'ouvrir sans attendre le réseau : le dernier accueil (le Tableau de bord), les drapeaux
// du commerce et ce qui y est relié (le menu, les gestes offerts). Lié à la session (empreinte du jeton, jamais le
// jeton), effacé à la déconnexion et dès que le serveur refuse la session (session.oublier) ; jamais en démo.
const COPIES = { accueil: 'uio-espace-accueil', drapeaux: 'uio-espace-drapeaux', fusion: 'uio-espace-fusion' };

function empreinteSession() {
  const j = (etat.session && etat.session.jeton) || '';
  if (!j) return '';
  let h = 0x811c9dc5;                                 // FNV-1a 32 bits : de quoi reconnaître la session
  for (let i = 0; i < j.length; i++) { h ^= j.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

export function garderCopie(nom, a) {
  const s = empreinteSession();
  if (etat.demo || !s) return;
  try { localStorage.setItem(COPIES[nom], JSON.stringify({ s, t: Date.now(), a })); } catch (e) { /* appareil plein ou refusé */ }
}

export function oublierCopies(noms = Object.keys(COPIES)) {
  for (const nom of noms) { try { localStorage.removeItem(COPIES[nom]); } catch (e) { /* stockage refusé : rien n'y est */ } }
}

export function lireCopie(nom) {                      // { a : la réponse, t : son heure }, ou null
  const s = empreinteSession();
  if (etat.demo || !s) return null;
  try {
    const c = JSON.parse(localStorage.getItem(COPIES[nom]) || 'null');
    return c && c.s === s && c.a ? { a: c.a, t: Number(c.t) || 0 } : null;
  } catch (e) { return null; }
}

// Le dernier accueil connu, celui de cette ouverture ou de l'appareil : seulement lu le jour même (la carte
// « Aujourd'hui » d'hier serait fausse), et jamais après une écriture (invalider) : une demande traitée ne revient pas.
export function accueilConnu() {
  const c = etat.accueil ? { a: etat.accueil, t: etat.accueilLu } : lireCopie('accueil');
  return c && cleJour(c.t) === cleJour(Date.now()) ? c : null;
}

let version = 0;          // monte à chaque écriture (invalider) : une lecture partie avant ne compte plus

export function chargerAccueil() {
  if (accueilEnCours) return accueilEnCours;
  const v = version;
  const p = lire('/portal/espace/accueil').then(a => {
    if (accueilEnCours === p) accueilEnCours = null;
    if (v !== version) return chargerAccueil();      // un geste est arrivé pendant la lecture : on relit
    etat.accueil = a;
    etat.accueilLu = Date.now();
    garderCopie('accueil', a);
    etat.drapeaux = a.drapeaux || {};
    garderCopie('drapeaux', etat.drapeaux);
    if (a.compte) etat.compte = a.compte;
    try { etat.surAccueil(a); } catch (e) { /* la coquille se remettra au prochain passage */ }
    return a;
  }, e => {
    if (accueilEnCours === p) accueilEnCours = null;
    throw e;
  });
  accueilEnCours = p;
  return p;
}

// `ageMax` : à relire s'ils ont plus que cet âge (l'écran Paramètres) ; ailleurs, ceux de cette ouverture suffisent
let parametresLus = 0;
let parametresEnCours = null;
export function chargerParametres(ageMax = Infinity) {
  if (etat.parametres && Date.now() - parametresLus < ageMax) return Promise.resolve(etat.parametres);
  if (parametresEnCours) return parametresEnCours;
  const p = lire('/portal/espace/parametres').then(r => {
    etat.parametres = r;
    parametresLus = Date.now();
    return r;
  }).finally(() => { parametresEnCours = null; });
  parametresEnCours = p;
  return p;
}

export async function chargerCentre() {
  if (etat.centre && Date.now() - etat.centre.t < 10 * 60 * 1000) return etat.centre.donnees;
  const donnees = await lire('/portal/centre', { delai: 60000 });
  etat.centre = { t: Date.now(), donnees };
  return donnees;
}

// Les demandes du site des 30 derniers jours (taux « Visites → contacts », mêmes 30 jours que GA4)
export async function demandes30Jours() {
  const r = await lire('/portal/centre/demandes');
  const limite = maintenant().getTime() - 30 * 864e5;
  return (r.demandes || []).filter(d => Date.parse(d.quand) >= limite).length;
}

// Les listes déjà lues (Dossiers, Paiements, Agenda) : en y revenant, l'écran les remontre tout de suite pendant que le
// serveur répond. Dix minutes au plus, et jamais après une écriture (version). Rend ce qui est nouveau, ou null.
const LISTE_MS = 10 * 60000;
const listes = new Map();                 // chemin → { r : la réponse, t : son heure, v : la version des données }
const sansHeure = r => JSON.stringify({ ...r, lu_le: null });
export function listeConnue(chemin) {
  const l = listes.get(chemin);
  return l && l.v === version && Date.now() - l.t < LISTE_MS ? l.r : null;
}
export async function relireListe(chemin) {
  const connue = listeConnue(chemin);
  const v = version;
  const r = await lire(chemin);
  listes.set(chemin, { r, t: Date.now(), v });
  return connue && sansHeure(connue) === sansHeure(r) ? null : r;
}

// Le numéro de la dernière écriture : une lecture faite avant (fiche lue d'avance) ne compte plus
export const versionDonnees = () => version;

// Une écriture a changé l'état du commerce : l'accueil sera relu au prochain écran
export function invalider() {
  etat.accueil = null;
  oublierCopies(['accueil']);
  etat.jourGoogle = null;                // fusion : l'agenda du jour du tableau de bord
  version += 1;
  accueilEnCours = null;
}
