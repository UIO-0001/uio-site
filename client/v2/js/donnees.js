// Les lectures partagées entre écrans : l'accueil (pastilles, drapeaux), les paramètres
// (gardés tant que l'app est ouverte) et le centre (visites du site, gardé 10 min).
import { etat } from './etat.js';
import { lire } from './api.js';
import { maintenant } from './ui.js';

let accueilEnCours = null;

// Le dernier accueil lu, gardé sur cet appareil pour la session en cours : le Tableau de bord s'ouvre tout
// de suite avec lui, puis se met à jour (loi de Doherty : le serveur gratuit met souvent plus d'une seconde
// à relire la feuille). Lié à la session (empreinte du jeton, jamais le jeton), 12 h au plus, effacé à la
// déconnexion (session.oublier) ; jamais en démo.
const CLE_COPIE = 'uio-espace-accueil';
const COPIE_MAX_MS = 12 * 3600e3;

function empreinteSession() {
  const j = (etat.session && etat.session.jeton) || '';
  if (!j) return '';
  let h = 0x811c9dc5;                                 // FNV-1a 32 bits : de quoi reconnaître la session
  for (let i = 0; i < j.length; i++) { h ^= j.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

function garderCopie(a) {
  const s = empreinteSession();
  if (etat.demo || !s) return;
  try { localStorage.setItem(CLE_COPIE, JSON.stringify({ s, t: Date.now(), a })); } catch (e) { /* appareil plein ou refusé */ }
}

export function copieAccueil() {
  const s = empreinteSession();
  if (etat.demo || !s) return null;
  try {
    const c = JSON.parse(localStorage.getItem(CLE_COPIE) || 'null');
    if (!c || c.s !== s || !(Date.now() - c.t < COPIE_MAX_MS) || !c.a) return null;
    return c.a;
  } catch (e) { return null; }
}

export function oublierCopie() {
  try { localStorage.removeItem(CLE_COPIE); } catch (e) { /* rien à faire */ }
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
    garderCopie(a);
    etat.drapeaux = a.drapeaux || {};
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

export async function chargerParametres(frais = false) {
  if (etat.parametres && !frais) return etat.parametres;
  etat.parametres = await lire('/portal/espace/parametres');
  return etat.parametres;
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

// Le numéro de la dernière écriture : une lecture faite avant (fiche lue d'avance) ne compte plus
export const versionDonnees = () => version;

// Une écriture a changé l'état du commerce : l'accueil sera relu au prochain écran
export function invalider() {
  etat.accueil = null;
  etat.jourGoogle = null;                // fusion : l'agenda du jour du tableau de bord
  version += 1;
  accueilEnCours = null;
}
