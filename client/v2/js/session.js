// La session de 30 jours de cet appareil : le jeton et sa date de fin dans localStorage
// (« uio-espace-session »), un identifiant d'appareil au hasard (« uio-espace-appareil »).
// Jamais le mot de passe. Tout accès au stockage est dans un try/catch (navigation privée, blocage).
import { etat } from './etat.js';
import { api, envoyer } from './api.js';
import { hex } from './ui.js';

export const CLE = 'uio-espace-session';
const CLE_APPAREIL = 'uio-espace-appareil';

export function lire() {
  if (etat.demo) return null;
  try {
    const s = JSON.parse(localStorage.getItem(CLE) || 'null');
    if (s && typeof s.jeton === 'string' && s.jeton && Date.parse(s.expire) > Date.now()) return s;
  } catch (e) { /* stockage illisible : nouvelle connexion */ }
  return null;
}

export function garder(s) {
  if (etat.demo) return;
  try { localStorage.setItem(CLE, JSON.stringify({ jeton: s.jeton, expire: s.expire, nom: s.nom || '', compte: s.compte || null })); } catch (e) { /* session de cet onglet seulement */ }
}

export function oublier() {
  try { localStorage.removeItem(CLE); } catch (e) { /* rien à faire */ }
  try { localStorage.removeItem('uio-espace-accueil'); } catch (e) { /* la copie du Tableau (donnees.js) part avec */ }
}

function nomAppareil() {
  const ua = navigator.userAgent || '';
  let appareil = 'Ordinateur';
  if (/iPhone/.test(ua)) appareil = 'iPhone';
  else if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) appareil = 'iPad';
  else if (/Android/.test(ua)) appareil = /Mobile/.test(ua) ? 'Téléphone Android' : 'Tablette Android';
  else if (/Macintosh|Mac OS X/.test(ua)) appareil = 'Mac';
  else if (/Windows/.test(ua)) appareil = 'Ordinateur Windows';
  else if (/CrOS/.test(ua)) appareil = 'Chromebook';
  let nav = '';
  if (/Edg\//.test(ua)) nav = 'Edge';
  else if (/Firefox\/|FxiOS/.test(ua)) nav = 'Firefox';
  else if (/Chrome\/|CriOS/.test(ua)) nav = 'Chrome';
  else if (/Safari\//.test(ua)) nav = 'Safari';
  const installee = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
  return (appareil + (nav ? ' · ' + nav : '') + (installee ? ' (app)' : '')).slice(0, 60);
}

export function appareil() {
  let id = '';
  try { id = localStorage.getItem(CLE_APPAREIL) || ''; } catch (e) { id = ''; }
  if (!/^[A-Za-z0-9_-]{8,40}$/.test(id)) {
    id = 'ap_' + hex(10);
    try { localStorage.setItem(CLE_APPAREIL, id); } catch (e) { /* un nouvel id à chaque connexion */ }
  }
  return { id, nom: nomAppareil() };
}

export async function connexion(nom, motDePasse) {
  const r = await api('/portal/espace/connexion', {
    methode: 'POST', sansJeton: true, corps: { nom, mot_de_passe: motDePasse, appareil: appareil() },
  });
  const s = { jeton: r.jeton, expire: r.expire, nom: String(nom).slice(0, 60), compte: r.compte || null };
  garder(s);
  etat.session = s;
  etat.compte = r.compte || null;
  return s;
}

// Au démarrage : le serveur rend un jeton neuf quand celui-ci a plus de 7 jours, sinon le même.
let verification = null;   // la vérification de ce démarrage (promesse)

export function renouveler() {
  const avant = etat.session && etat.session.jeton;
  verification = envoyer('/portal/espace/session', {}).then(r => {
    // Une réponse arrivée après une déconnexion ou un changement de compte ne touche à rien
    if (r && r.jeton && etat.session && etat.session.jeton === avant) {
      etat.session = { ...etat.session, jeton: r.jeton, expire: r.expire };
      garder(etat.session);
    }
  });
  return verification;
}

// Vrai quand le serveur a reconnu la session de ce démarrage. Le Tableau n'affiche la copie gardée sur
// l'appareil (donnees.js) qu'après : une session retirée à distance (« Déconnecter partout », appareil
// perdu) ne montre jamais rien, même hors ligne.
export function sessionReconnue() {
  return verification ? verification.then(() => true, () => false) : Promise.resolve(false);
}

// « Se déconnecter » sort même si le serveur ne répond pas ; « de tous les appareils » doit
// être confirmé par le serveur (sinon l'erreur remonte et la session reste ouverte ici).
export async function deconnexion(partout = false) {
  try {
    await envoyer('/portal/espace/deconnexion', { partout: !!partout });
  } catch (e) {
    if (partout) throw e;
  }
  oublier();
  etat.session = null;
}
