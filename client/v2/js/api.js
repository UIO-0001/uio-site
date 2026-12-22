// Le seul chemin vers le serveur : jeton « Bearer », délai de 60 s, « Connexion lente, un instant… »
// après 4 s (le serveur gratuit dort après 15 min sans visite), erreurs lisibles, 401 → connexion.
// En démonstration, demo.js répond avec les mêmes formes JSON (sa seule requête : l'adresse de la carte Google).
import { etat, ErreurApi } from './etat.js';

export const BACKEND = 'https://uio-backend.onrender.com';
const DELAI_MS = 60000;
const REVEIL_MS = 4000;

let enCours = 0;
let minuteur = 0;
export const requetesEnCours = () => enCours;

function reveil(montrer) {
  const n = document.getElementById('reveil');
  if (n) n.hidden = !montrer;
}

function debut() {
  enCours += 1;
  if (enCours === 1) minuteur = setTimeout(() => reveil(true), REVEIL_MS);
}

function fin() {
  enCours = Math.max(0, enCours - 1);
  if (enCours === 0) { clearTimeout(minuteur); reveil(false); }
}

const MESSAGES = {
  400: 'Cette demande a été refusée.',
  401: 'Votre session est terminée. Reconnectez-vous.',
  403: 'Ce service n’est pas activé pour votre entreprise.',
  404: 'Introuvable.',
  409: 'Cette information a changé entre-temps. Rechargez l’écran.',
  413: 'Cette demande est trop longue.',
  429: 'Trop de demandes. Réessayez dans quelques minutes.',
  503: 'Le serveur n’arrive pas à lire vos données pour le moment.',
};

// api('/portal/espace/accueil') ; api('/portal/espace/client/traite', { methode: 'POST', corps: { id, cle } })
// sansJeton : la connexion (un 401 y veut dire « mauvais mot de passe », pas « session finie »).
export async function api(chemin, { methode = 'GET', corps = null, sansJeton = false, delai = DELAI_MS } = {}) {
  if (etat.demo) {
    await new Promise(r => setTimeout(r, 40));
    const rep = await etat.demo.repondre(methode, chemin, corps);     // une réponse, ou une promesse (la carte)
    if (rep && rep.__erreur) throw new ErreurApi(rep.error, rep.statut || 400, rep.code || '', rep);
    return rep === undefined ? {} : JSON.parse(JSON.stringify(rep));
  }
  const entetes = { Accept: 'application/json' };
  if (corps !== null) entetes['Content-Type'] = 'application/json';
  const jeton = etat.session && etat.session.jeton;
  if (!sansJeton && jeton) entetes.Authorization = 'Bearer ' + jeton;
  const ctrl = new AbortController();
  const arret = setTimeout(() => ctrl.abort(), delai);
  debut();
  let rep;
  try {
    rep = await fetch(BACKEND + chemin, {
      method: methode, headers: entetes, body: corps !== null ? JSON.stringify(corps) : undefined,
      signal: ctrl.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors',
    });
  } catch (e) {
    if (e && e.name === 'AbortError') throw new ErreurApi('Le serveur ne répond pas. Réessayez dans un moment.', 0, 'delai');
    throw new ErreurApi('Connexion impossible. Vérifiez votre accès à Internet.', 0, 'reseau');
  } finally {
    clearTimeout(arret);
    fin();
  }
  let donnees = null;
  try { donnees = await rep.json(); } catch (e) { donnees = null; }
  if (!rep.ok) {
    const code = (donnees && donnees.code) || '';
    const message = (donnees && typeof donnees.error === 'string' && donnees.error) || MESSAGES[rep.status] || 'Le serveur a refusé cette demande.';
    if (rep.status === 401 && !sansJeton) etat.surPerte();
    throw new ErreurApi(message, rep.status, code, donnees);
  }
  return donnees || {};
}

export const lire = (chemin, options) => api(chemin, options);
export const envoyer = (chemin, corps, options = {}) => api(chemin, { ...options, methode: 'POST', corps });

// Un fichier (le contrat PDF du commerce) : un Blob, avec le même jeton. Démo : demo.js donne une adresse du
// site ({ url }) ou le fichier téléversé ({ base64, type }).
export async function lireFichier(chemin) {
  if (etat.demo) {
    const r = await etat.demo.repondre('GET', chemin, null);
    if (r && r.__erreur) throw new ErreurApi(r.error, r.statut || 400, r.code || '');
    if (r && r.url) return (await fetch(r.url, { cache: 'no-store' })).blob();
    const brut = atob((r && r.base64) || '');
    const octets = new Uint8Array(brut.length);
    for (let i = 0; i < brut.length; i += 1) octets[i] = brut.charCodeAt(i);
    return new Blob([octets], { type: (r && r.type) || 'application/pdf' });
  }
  const entetes = {};
  const jeton = etat.session && etat.session.jeton;
  if (jeton) entetes.Authorization = 'Bearer ' + jeton;
  debut();
  let rep;
  try {
    rep = await fetch(BACKEND + chemin, { headers: entetes, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors' });
  } catch (e) {
    throw new ErreurApi('Connexion impossible. Vérifiez votre accès à Internet.', 0, 'reseau');
  } finally {
    fin();
  }
  if (!rep.ok) {
    if (rep.status === 401) etat.surPerte();
    throw new ErreurApi(rep.status === 404 ? 'Aucun contrat n’est enregistré.' : (MESSAGES[rep.status] || 'Le serveur a refusé cette demande.'), rep.status, '');
  }
  return rep.blob();
}
