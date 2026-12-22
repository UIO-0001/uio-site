// La session de 30 jours de cet appareil : le jeton et sa date de fin dans localStorage
// (« uio-espace-session »), un identifiant d'appareil au hasard (« uio-espace-appareil »).
// Jamais le mot de passe ni le code reçu par courriel. Tout accès au stockage est dans un try/catch
// (navigation privée, blocage).
// Trois façons d'entrer, qui ouvrent la même session : le nom d'utilisateur et le mot de passe, un code à 6 chiffres
// envoyé au courriel du dossier, « Continuer avec Google » (espace_connexion.py du serveur). Gardés aussi sur
// l'appareil : la façon de la dernière fois (« uio-espace-derniere », pour « Dernière utilisée ») et le courriel
// de la dernière connexion par code (« uio-espace-courriel », pour le remplir).
import { etat } from './etat.js';
import { api, envoyer, BACKEND } from './api.js';
import { hex } from './ui.js';
import { oublierCopies } from './donnees.js';
import { NOTIFS_ICI, couperNotifs } from './notifs.js';

export const CLE = 'uio-espace-session';
const CLE_APPAREIL = 'uio-espace-appareil';
const CLE_DERNIERE = 'uio-espace-derniere';
const CLE_COURRIEL = 'uio-espace-courriel';
const CLE_GOOGLE = 'uio-connexion-google';       // la demande partie chez Google : { state, t }
const CLE_METHODES = 'uio-espace-methodes';      // les façons offertes par le serveur la dernière fois
const FACONS = ['google', 'courriel', 'nom'];

function lireLocal(cle) {
  try { return localStorage.getItem(cle) || ''; } catch (e) { return ''; }
}
function ecrireLocal(cle, valeur) {
  try { localStorage.setItem(cle, valeur); } catch (e) { /* stockage refusé : rien de grave */ }
}
function effacerLocal(cle) {
  try { localStorage.removeItem(cle); } catch (e) { /* rien à faire */ }
}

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
  effacerLocal(CLE);
  effacerLocal(NOTIFS_ICI);                       // Paramètres le note de nouveau si elles sont encore actives ici
  oublierCopies();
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

// La réponse d'une connexion réussie (les trois façons) : la session, gardée sur l'appareil
function ouvrir(r, nom, facon) {
  const s = { jeton: r.jeton, expire: r.expire, nom: String(nom || '').slice(0, 60), compte: r.compte || null };
  garder(s);
  etat.session = s;
  etat.compte = r.compte || null;
  ecrireLocal(CLE_DERNIERE, facon);
  return s;
}

export async function connexion(nom, motDePasse) {
  const r = await api('/portal/espace/connexion', {
    methode: 'POST', sansJeton: true, corps: { nom, mot_de_passe: motDePasse, appareil: appareil() },
  });
  return ouvrir(r, nom, 'nom');
}

// La façon d'entrer de la dernière fois sur cet appareil. Un appareil déjà entré avant le 20 déc. 2026 l'a fait
// avec son nom d'utilisateur : la seule façon d'alors (l'identifiant d'appareil n'est créé qu'à la connexion).
export function derniere() {
  const f = lireLocal(CLE_DERNIERE);
  if (FACONS.includes(f)) return f;
  return lireLocal(CLE_APPAREIL) ? 'nom' : '';
}

export function dernierCourriel() {
  const c = lireLocal(CLE_COURRIEL);
  return /^[^\s@]{1,64}@[^\s@]{1,190}$/.test(c) ? c : '';
}

// Les façons d'entrer offertes ({ courriel, google }) : celles de la dernière fois tout de suite (rien ne bouge
// sous le doigt), puis la réponse du serveur, sans le bandeau « Connexion lente » (api.js).
export function methodesConnues() {
  try {
    const m = JSON.parse(lireLocal(CLE_METHODES) || 'null');
    if (m && typeof m === 'object') return { courriel: true, google: m.google === true };
  } catch (e) { /* illisible : les façons de base */ }
  return null;
}

export async function methodes() {
  const ctrl = new AbortController();
  const arret = setTimeout(() => ctrl.abort(), 45000);
  try {
    const rep = await fetch(BACKEND + '/portal/espace/connexion/methodes', {
      headers: { Accept: 'application/json' }, signal: ctrl.signal, cache: 'no-store', credentials: 'omit',
      referrerPolicy: 'no-referrer', mode: 'cors',
    });
    if (!rep.ok) return null;
    const d = await rep.json();
    const m = { courriel: true, google: !!(d && d.google === true) };
    ecrireLocal(CLE_METHODES, JSON.stringify(m));
    return m;
  } catch (e) {
    return null;                                    // serveur endormi ou hors ligne : les boutons de base restent
  } finally {
    clearTimeout(arret);
  }
}

// Le code à 6 chiffres : le serveur répond pareil qu'un espace existe ou non (il n'envoie qu'au courriel d'un dossier)
export function demanderCode(courriel, renvoyer = false) {
  return api('/portal/espace/connexion/courriel', { methode: 'POST', sansJeton: true, corps: { courriel, renvoyer } });
}

export async function entrerAvecCode(courriel, code) {
  const r = await api('/portal/espace/connexion/courriel/code', {
    methode: 'POST', sansJeton: true, corps: { courriel, code, appareil: appareil() },
  });
  ecrireLocal(CLE_COURRIEL, String(courriel).trim().toLowerCase().slice(0, 254));
  return ouvrir(r, r.courriel || courriel, 'courriel');
}

// « Continuer avec Google » : le serveur donne l'adresse de Google ; l'état de cette demande est noté pour
// reconnaître le retour (Google ramène à /client/fusion/, qui renvoie ici avec ?code&state, comme pour l'agenda).
export async function partirChezGoogle() {
  const r = await api('/portal/espace/connexion/google', { methode: 'POST', sansJeton: true, corps: {} });
  const url = new URL(r.url);
  if (url.protocol !== 'https:' || url.hostname !== 'accounts.google.com') throw new Error('Adresse de Google inattendue.');
  ecrireLocal(CLE_GOOGLE, JSON.stringify({ state: url.searchParams.get('state') || '', t: Date.now() }));
  location.assign(url.href);
}

// Au démarrage, avant le retour de l'agenda (fusion.js) : Google ramène-t-il quelqu'un qui voulait ENTRER ?
// Seulement si l'état est celui de la demande partie d'ici il y a moins de 30 min ; l'adresse est nettoyée.
export function retourDeGoogle() {
  const q = new URLSearchParams(location.search);
  const state = q.get('state');
  if (!state || !(q.get('code') || q.get('error'))) return null;
  let note = null;
  try { note = JSON.parse(lireLocal(CLE_GOOGLE) || 'null'); } catch (e) { note = null; }
  if (!note || note.state !== state || !(Date.now() - Number(note.t) < 30 * 60000)) return null;
  effacerLocal(CLE_GOOGLE);
  const retour = { code: q.get('code') || '', state, error: q.get('error') || '' };
  for (const k of ['code', 'state', 'scope', 'error', 'authuser', 'prompt', 'hd', 'iss']) q.delete(k);
  const reste = q.toString();
  history.replaceState(null, '', location.pathname + (reste ? '?' + reste : ''));
  return retour;
}

export async function finirAvecGoogle(retour) {
  const r = await api('/portal/espace/connexion/google/finir', {
    methode: 'POST', sansJeton: true, corps: { ...retour, appareil: appareil() },
  });
  return ouvrir(r, r.courriel || '', 'google');
}

// Au démarrage : le serveur rend un jeton neuf quand celui-ci a plus de 7 jours, sinon le même. L'écran n'attend pas
// cette réponse ; une session retirée à distance (« Déconnecter partout ») répond 401 : tout est effacé (sortir, app.js).
export function renouveler() {
  const avant = etat.session && etat.session.jeton;
  return envoyer('/portal/espace/session', {}).then(r => {
    // Une réponse arrivée après une déconnexion ou un changement de compte ne touche à rien
    if (r && r.jeton && etat.session && etat.session.jeton === avant) {
      etat.session = { ...etat.session, jeton: r.jeton, expire: r.expire };
      garder(etat.session);
    }
  });
}

// « Se déconnecter » sort même si le serveur ne répond pas ; « de tous les appareils » doit
// être confirmé par le serveur (sinon l'erreur remonte et la session reste ouverte ici). Les
// notifications du compte s'arrêtent avec la session.
export async function deconnexion(partout = false) {
  if (!partout) await couperNotifs({ appel: envoyer, racine: '/portal/centre/notifications' });
  try {
    await envoyer('/portal/espace/deconnexion', { partout: !!partout });
  } catch (e) {
    if (partout) throw e;
  }
  if (partout) await couperNotifs();
  oublier();
  etat.session = null;
}
