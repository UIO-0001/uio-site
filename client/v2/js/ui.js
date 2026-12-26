// Outils d'affichage : éléments (textContent seulement, jamais innerHTML : la page refuse tout HTML
// fabriqué à partir de texte), icônes du sprite, formats du Québec (montants, dates, numéros),
// annonces et feuilles (dialog).
import { succes, echec, crochet } from './retour.js';
import { etat } from './etat.js';

const NS = 'http://www.w3.org/2000/svg';
const PROPRIETES = new Set(['value', 'checked', 'disabled', 'hidden', 'selected', 'indeterminate', 'required', 'readOnly']);

export const $ = (s, r = document) => r.querySelector(s);

function ajouter(n, enfants) {
  for (const e of enfants.flat(Infinity)) {
    if (e === null || e === undefined || e === false || e === '') continue;
    n.append(e instanceof Node ? e : String(e));
  }
}

// el('a', { class: 'bt', href: '#clients', on: { click: fn } }, 'Clients', icone('chev'))
export function el(tag, attrs, ...enfants) {
  const n = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'on') for (const [ev, fn] of Object.entries(v)) n.addEventListener(ev, fn);
      else if (k === 'dataset') Object.assign(n.dataset, v);
      else if (k === 'style') for (const [p, val] of Object.entries(v)) n.style.setProperty(p, val);
      else if (PROPRIETES.has(k)) n[k] = v;
      else n.setAttribute(k, v === true ? '' : String(v));
    }
  }
  ajouter(n, enfants);
  return n;
}

export function vider(n, ...enfants) {
  n.replaceChildren();
  ajouter(n, enfants);
  return n;
}

export function icone(nom, classe = '') {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('class', 'i' + (classe ? ' ' + classe : ''));
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  const u = document.createElementNS(NS, 'use');
  u.setAttribute('href', '#i-' + nom);
  s.append(u);
  return s;
}

export const MOUVEMENT_REDUIT = window.matchMedia('(prefers-reduced-motion: reduce)');
export const estOrdi = () => window.matchMedia('(min-width: 1024px)').matches;
export const surIos = () => /iPhone|iPod|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
// Ouverte depuis son icône (écran d'accueil), pas dans un onglet du navigateur
export const dansLApp = () => navigator.standalone === true
  || ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'].some(m => window.matchMedia(`(display-mode: ${m})`).matches);

export function hex(octets = 8) {
  const t = new Uint8Array(octets);
  crypto.getRandomValues(t);
  return Array.from(t, b => b.toString(16).padStart(2, '0')).join('');
}

// Un bloc part : ceux d'en dessous glissent à leur nouvelle place au lieu d'y sauter (des transformations seulement)
export function refermer(noeuds, changer) {
  const avant = noeuds.map(n => n.getBoundingClientRect().top);
  changer();
  if (MOUVEMENT_REDUIT.matches) return;
  noeuds.forEach((n, i) => {
    const d = n.isConnected ? avant[i] - n.getBoundingClientRect().top : 0;
    if (Math.abs(d) > 1) n.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2, .8, .2, 1)' });
  });
}

export function attendre(fn, ms = 300) {
  let id = 0;
  return (...a) => { clearTimeout(id); id = setTimeout(() => fn(...a), ms); };
}

// ─── Dates (toujours l'heure du Québec) ────────────────────────────────────
const TZ = 'America/Toronto';
const FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23', weekday: 'short'
});
const JS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
export const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
export const MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juill.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
export const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export const JOURS_C = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const ESP = '\u00A0';          // espace insécable
const FINE = '\u202F';         // espace fine insécable

export const maintenant = () => (etat.horloge ? etat.horloge() : new Date());

export function versDate(x) {
  if (x instanceof Date) return x;
  if (typeof x === 'number') return new Date(x);
  const s = String(x || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(s + 'T12:00:00-05:00');
  if (/T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) {           // sans fuseau : heure du Québec
    const essai = new Date(s + '-05:00');
    return morceaux(essai).h === Number(s.slice(11, 13)) ? essai : new Date(s + '-04:00');
  }
  return new Date(s);
}

export function morceaux(d) {
  const o = {};
  for (const p of FMT.formatToParts(versDate(d))) o[p.type] = p.value;
  return { a: Number(o.year), m: Number(o.month), j: Number(o.day), h: Number(o.hour) % 24, mi: Number(o.minute), js: JS[o.weekday] };
}

export function cleJour(d) {
  const p = morceaux(d);
  return `${p.a}-${String(p.m).padStart(2, '0')}-${String(p.j).padStart(2, '0')}`;
}
export const cleMois = d => cleJour(d).slice(0, 7);

function joursDepuis(d) {
  const a = morceaux(d), b = morceaux(maintenant());
  return Math.round((Date.UTC(b.a, b.m - 1, b.j) - Date.UTC(a.a, a.m - 1, a.j)) / 864e5);
}
export const ecartJours = joursDepuis;

const jourNum = j => (j === 1 ? '1er' : String(j));

export function heure(d) {
  const p = typeof d === 'string' && /^\d{1,2}:\d{2}$/.test(d)
    ? { h: Number(d.split(':')[0]), mi: Number(d.split(':')[1]) }
    : morceaux(d);
  return `${p.h}${ESP}h` + (p.mi ? `${ESP}${String(p.mi).padStart(2, '0')}` : '');
}

export function dateCourte(d) {
  const p = morceaux(d);
  return `${jourNum(p.j)}${ESP}${MOIS_C[p.m - 1]}${ESP}${p.a}`;
}

// Le titre de l'onglet du navigateur : « Paiements | Mobilo » ; sans nom d'écran (le tableau de bord), l'entreprise seule
export function titreOnglet(nom = '') {
  document.title = [nom, (etat.compte && etat.compte.entreprise) || 'Espace client'].filter(Boolean).join(' | ');
}

export const majuscule = t => t.charAt(0).toUpperCase() + t.slice(1);

// « Aujourd'hui, 8 h 12 », « Hier, 16 h 18 », « 3 déc. 2026 »
export function quand(d) {
  if (!d) return '';
  const n = joursDepuis(d);
  if (n === 0) return `Aujourd’hui, ${heure(d)}`;
  if (n === 1) return `Hier, ${heure(d)}`;
  return dateCourte(d);
}

// Au milieu d'une phrase : « aujourd'hui, 8 h 12 », « hier, 16 h 18 », « le 3 déc. 2026 »
export function quandPhrase(d) {
  if (!d) return '';
  const n = joursDepuis(d);
  if (n === 0) return `aujourd’hui, ${heure(d)}`;
  if (n === 1) return `hier, ${heure(d)}`;
  return `le ${dateCourte(d)}`;
}

// « Aujourd'hui, 8 h 12 », « Hier, 16 h 18 », « 2 déc., 14 h 05 » (année seulement si ce n'est pas l'année en cours)
export function quandHeure(d) {
  if (!d) return '';
  const n = joursDepuis(d);
  return n === 0 || n === 1 ? quand(d) : `${jourMois(d)}, ${heure(d)}`;
}

// « ven. 11 déc. » ou « ven. 11 déc., 10 h »
export function jourSemaine(d, avecHeure = false) {
  const p = morceaux(d), now = morceaux(maintenant());
  let t = `${JOURS_C[p.js]} ${jourNum(p.j)}${ESP}${MOIS_C[p.m - 1]}` + (p.a !== now.a ? ` ${p.a}` : '');
  if (avecHeure) t += `, ${heure(d)}`;
  return t;
}

// « 11 déc. » (année seulement si ce n'est pas l'année en cours)
export function jourMois(d) {
  const p = morceaux(d), now = morceaux(maintenant());
  return `${jourNum(p.j)}${ESP}${MOIS_C[p.m - 1]}` + (p.a !== now.a ? ` ${p.a}` : '');
}

// La fin d'une phrase qui se termine par une date : « déc. » a déjà son point, « mai » n'en a pas
export const point = t => t.replace(/\.?$/, '.');

// « lundi 7 décembre »
export function jourLong(d) {
  const p = morceaux(d);
  return `${JOURS[p.js]} ${jourNum(p.j)} ${MOIS[p.m - 1]}`;
}

// « Décembre 2026 » pour « 2026-12 »
export function moisTitre(cle) {
  const [a, m] = String(cle).split('-').map(Number);
  const t = MOIS[m - 1] || '';
  return `${majuscule(t)} ${a}`;
}

export function duree(s) {
  s = Math.max(0, Math.round(Number(s) || 0));
  if (s < 60) return `${s}${ESP}s`;
  const m = Math.floor(s / 60), r = s % 60;
  return `${m}${ESP}min` + (r ? ` ${String(r).padStart(2, '0')}${ESP}s` : '');
}

// ─── Nombres, montants, numéros ────────────────────────────────────────────
export function nombre(n) {
  return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, FINE);
}

// « 2 150,00 $ » : espace fine insécable pour les milliers, insécable avant « $ ».
// texto : espaces simples (le texte part par SMS en GSM-7).
export function argent(cents, { texto = false } = {}) {
  const v = Math.round(Number(cents) || 0);
  const abs = Math.abs(v);
  const ent = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, texto ? ' ' : FINE);
  return (v < 0 ? '−' : '') + ent + ',' + String(abs % 100).padStart(2, '0') + (texto ? ' $' : ESP + '$');
}

// Seules les écritures non ambiguës sont converties en cents.
export function lireMontant(t) {
  const texte = String(t ?? '').trim().replace(/^(?:CAD|\$)\s*|\s*(?:CAD|\$)$/gi, '').trim();
  // Les milliers en chiffres groupés exigent un espace ou un format complet.
  const anglo = /^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(texte);
  const euro = /^\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(texte);
  const simple = /^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d{1,2})?$/;
  if (!anglo && !euro && !simple.test(texte)) return null;
  const s = anglo ? texte.replace(/,/g, '') : euro ? texte.replace(/\./g, '') : texte.replace(/\s/g, '');
  const [entier, fraction = ''] = s.split(/[.,]/);
  const cents = Number(entier + fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

// « +15145550142 » ou « 5145550142 » → « 514 555-0142 »
export function telephone(numero) {
  const c = String(numero || '').replace(/\D/g, '');
  const d = c.length === 11 && c[0] === '1' ? c.slice(1) : c;
  if (d.length !== 10) return String(numero || '');
  return `${d.slice(0, 3)}${ESP}${d.slice(3, 6)}-${d.slice(6)}`;
}
export function initiales(nom) {
  const mots = String(nom || '').replace(/[^\p{L}\s-]/gu, ' ').split(/[\s-]+/).filter(Boolean);
  return ((mots[0] || '?')[0] + (mots.length > 1 ? mots[mots.length - 1][0] : (mots[0] || '?')[1] || '')).toUpperCase();
}

export const prenom = nom => String(nom || '').trim().split(/\s+/)[0] || '';

// Menu façon Réglages de l'iPhone : l'icône d'une rangée dans un carré arrondi de couleur
export function enCarre(noeud, teinte) {
  const ic = noeud && noeud.querySelector(':scope > svg.i');
  if (!ic) return noeud;
  const c = el('span', { class: 'ic-carre', style: { '--ic': teinte }, 'aria-hidden': 'true' });
  ic.replaceWith(c);
  c.append(ic);
  return noeud;
}

// Avatar d'un employé : sa photo, sinon ses initiales sur sa couleur (comme Contacts sur iPhone)
const TEINTES = { bleu: '#0A7AFF', vert: '#28B54C', ambre: '#E8920A', violet: '#A452D6', rose: '#F0386B', turquoise: '#21A3BC', orange: '#F57C1F', gris: '#8E8E93' };
export function avatar(e, taille = '') {
  const t = TEINTES[(e && e.couleur) || ''] || TEINTES.gris;
  const a = el('span', { class: 'av' + (taille ? ' ' + taille : ''), style: { '--av': t }, 'aria-hidden': 'true' }, initiales(e && e.nom));
  if (e && e.photo) {
    const img = el('img', { src: e.photo, alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => img.remove());       // lien expiré : les initiales restent
    a.append(img);
  }
  return a;
}

export function sansAccents(t) {
  return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

// ─── Mots de l'app ─────────────────────────────────────────────────────────
export const STATUTS = {
  nouvelle: { long: 'Nouvelle demande', court: 'Nouvelle', cls: 'nv' },
  soumission: { long: 'Soumission envoyée', court: 'Soumission', cls: 'so' },
  acceptee: { long: 'Acceptée', court: 'Acceptée', cls: 'ac' },
  refusee: { long: 'Refusée', court: 'Refusée', cls: 're' },
};
export const PAIEMENTS = {
  demande: { long: 'Demandé', cls: 'dm' },
  retard: { long: 'En retard', cls: 'rt' },
  attente: { long: 'En attente de confirmation', cls: 'at' },
  a_confirmer: { long: 'À confirmer', cls: 'cf' },
  paye: { long: 'Payé', cls: 'pa' },
  annule: { long: 'Annulé', cls: 're' },
};
export const SOURCES = {
  formulaire: 'Formulaire du site', chatbot: 'Assistant du site', manuel: 'Ajout manuel', appel: 'Appel', texto: 'Texto',
};
export const MOYENS = {
  comptant: 'comptant', cheque: 'chèque', interac: 'virement Interac', carte: 'carte', debit: 'débit bancaire', autre: 'autre',
};
export const PAYE_OUVERT = new Set(['demande', 'retard', 'attente', 'a_confirmer']);

export function pastilleStatut(statut, court = false) {
  const s = STATUTS[statut] || STATUTS.nouvelle;
  return el('span', { class: 'st ' + s.cls }, court ? s.court : s.long);
}
export function pastillePaiement(etatP) {
  const p = PAIEMENTS[etatP];
  return p ? el('span', { class: 'st ' + p.cls }, p.long) : el('span', { class: 'vide-c' }, '—');
}
export const pastilleUrgence = () => el('span', { class: 'st ur' }, 'Urgence');

export function pluriel(n, un, plusieurs) {
  return `${nombre(n)} ${Math.abs(n) > 1 ? plusieurs : un}`;
}

// Le « 1er » écrit en exposant dans l'interface
export function avecExposant(texte) {
  const morceauxT = String(texte).split(/(1er)(?=\s|\u00A0|$)/);
  if (morceauxT.length === 1) return texte;
  return morceauxT.filter(Boolean).map(m => (m === '1er' ? [document.createTextNode('1'), el('sup', null, 'er')] : m));
}

// ─── Annonces ──────────────────────────────────────────────────────────────
// Avec une action (« Annuler ») : une barre montre le temps qui reste, et le message attend tant que
// le doigt, la souris ou le clavier est dessus.
// Une réussite (par défaut) a son crochet, son « cling » et sa vibration (retour.js) ; « discret » garde le
// crochet et la vibration sans le son (une copie) ; « neutre » n'a rien de tout ça (une simple information).
export function annoncer(message, { erreur = false, action = null, duree: ms = 4500, neutre = false, discret = false } = {}) {
  const zone = $('#annonces');
  if (!zone) return;
  let id = 0, reste = ms, depuis = 0;
  const reussite = !erreur && !neutre;
  const t = el('div', {
    class: 'toast' + (erreur ? ' err' : '') + (reussite ? ' ok' : '') + (action ? ' avec-action' : ''), role: erreur ? 'alert' : null,
    style: action ? { '--duree': ms + 'ms' } : null,
  },
  reussite ? crochet() : null,
  el('span', null, message),
  action ? el('button', { type: 'button', on: { click: () => { fermer(); action.fn(); } } }, action.icone ? icone(action.icone) : null, action.libelle) : null,
  action ? el('i', { class: 'toast__temps', 'aria-hidden': 'true' }) : null);
  function fermer() { clearTimeout(id); id = 0; t.remove(); }
  function partir() { depuis = Date.now(); id = setTimeout(fermer, reste); }
  if (action) {
    let souris = false, clavier = false;
    const maj = () => {
      if (!t.isConnected) return;
      if (souris || clavier) {
        if (!id) return;
        clearTimeout(id);
        id = 0;
        reste = Math.max(1500, reste - (Date.now() - depuis));
        t.classList.add('pause');
      } else if (!id) {
        t.classList.remove('pause');
        partir();
      }
    };
    t.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') { souris = true; maj(); } });
    t.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { souris = false; maj(); } });
    t.addEventListener('focusin', () => { clavier = true; maj(); });
    t.addEventListener('focusout', e => { if (!t.contains(e.relatedTarget)) { clavier = false; maj(); } });
  }
  zone.append(t);
  while (zone.children.length > 3) zone.firstElementChild.remove();
  if (reussite) succes({ silencieux: discret });
  else if (erreur) echec();
  partir();
}

// ─── Feuilles (une seule à la fois, <dialog id="feuille">) ─────────────────
// L'événement « close » arrive APRÈS coup (à la tâche suivante). Quand une feuille en remplace une autre
// tout de suite (f.fermer() puis ouvrirFeuille, ou ouvrirFeuille sur une feuille ouverte), ce « close »
// en retard ne doit ni vider la nouvelle feuille ni lancer son « apres ». Chaque fermeture faite par l'app
// est donc notée dans « fermees », dans l'ordre ; Échap, le voile et « Fermer » ferment la feuille courante.
let courante = null;                 // { apres, retour } de la feuille ouverte
const fermees = [];

export function initialiserFeuille() {
  const d = $('#feuille');
  d.addEventListener('click', e => { if (e.target === d) d.close(); });
  d.addEventListener('close', () => {
    const x = fermees.length ? fermees.shift() : courante;
    if (x === courante) courante = null;
    const remplacee = d.open;        // une autre feuille est déjà ouverte à sa place
    if (!remplacee) vider(d);
    if (x && x.apres) x.apres();
    if (!remplacee && !d.open && x && x.retour && document.contains(x.retour)) x.retour.focus({ preventScroll: true });
  });
}

// focusChamp : false pour une feuille qui montre une fiche existante (sur un téléphone, le clavier ne s'ouvre pas tout seul)
export function ouvrirFeuille({ titre, sous = '', fermer = 'Fermer', construire, apres = null, focusChamp = true }) {
  const d = $('#feuille');
  let retour = document.activeElement;
  if (d.open) {                      // remplace la feuille ouverte : sa fin (« apres ») ne compte pas
    const avant = courante || {};
    retour = avant.retour || null;
    fermees.push({ apres: null, retour: null });
    d.close();
  } else if (fermees.length) {       // la précédente vient de se fermer : le focus reviendra où elle l'avait pris
    const avant = fermees[fermees.length - 1];
    retour = avant.retour || null;
    avant.retour = null;
  }
  d.classList.remove('nouveaute');    // la classe de l'annonce (nouveautes.js) ne passe pas à la feuille suivante
  const rec = { apres, retour };
  courante = rec;
  const corps = el('div', { class: 'feuille__corps' });
  const titreEl = el('h2', { id: 'feuille-titre', tabindex: '-1' }, titre);
  const haut = el('button', { type: 'button', class: 'bt q', on: { click: () => d.close() } }, fermer);
  vider(d,
    el('div', { class: 'feuille__poignee', 'aria-hidden': 'true' }),
    el('div', { class: 'feuille__tete' }, titreEl, haut),
    corps);
  if (sous) corps.append(el('p', { class: 'feuille__sous' }, sous));
  const f = {
    d, corps,
    fermer: () => { if (d.open && courante === rec) { fermees.push(rec); d.close(); } },
    titre: t => { titreEl.textContent = t; },
    fait: () => { haut.textContent = 'Fermer'; },        // « Annuler » avant le geste, « Fermer » après
  };
  construire(corps, f);
  d.showModal();
  const premier = corps.querySelector(focusChamp ? '[autofocus], input:not([type=radio]):not([type=checkbox]), textarea' : '[autofocus]');
  if (premier) premier.focus();
  else if (!focusChamp) titreEl.focus({ preventScroll: true });
  return f;
}

// Une confirmation (jamais une question : un titre, une phrase, deux boutons)
export function confirmer({ titre, texte = '', oui, non = 'Retour', danger = false }) {
  return new Promise(resolve => {
    let reponse = false;
    ouvrirFeuille({
      titre, fermer: 'Fermer',                // le bouton du bas porte déjà le mot de « non »
      apres: () => resolve(reponse),
      construire(corps, f) {
        if (texte) corps.append(el('p', null, texte));
        corps.append(el('div', { class: 'rangee-bt' },
          el('button', { type: 'button', class: 'bt plein' + (danger ? ' danger' : ' p'), on: { click: () => { reponse = true; f.fermer(); } } }, oui),
          el('button', { type: 'button', class: 'bt q plein', on: { click: () => f.fermer() } }, non)));
      }
    });
  });
}

// ─── Presse-papiers ────────────────────────────────────────────────────────
export function annoncerCopie(ok, quoi = 'Message copié.') {
  annoncer(ok ? quoi : 'Copie impossible.', ok ? { discret: true } : { erreur: true });
}

export async function copier(texte) {
  try {
    await navigator.clipboard.writeText(texte);
    return true;
  } catch (e) { /* repli plus bas */ }
  try {
    const hote = ($('#feuille').open && $('#feuille')) || document.body;
    const ta = el('textarea', { 'aria-hidden': 'true', style: { position: 'fixed', top: '0', left: '-9999px', opacity: '0' } });
    ta.value = texte;
    hote.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) {
    return false;
  }
}

// Un lien externe (tel:, sms:, mailto:) ouvert depuis le code : un vrai <a> touché par le code,
// pour que le navigateur le traite comme un lien.
export function ouvrirLien(href) {
  const a = el('a', { href, hidden: true });
  document.body.append(a);
  a.click();
  setTimeout(() => a.remove(), 0);
}

// ─── Petits gabarits partagés ──────────────────────────────────────────────
export function squelette(lignes = 3) {
  return el('div', { class: 'carte', 'aria-busy': 'true' },
    el('div', { class: 'squelette' }, Array.from({ length: lignes }, () => el('i'))));
}

export function erreurEcran(zone, e, reessayer) {
  vider(zone, el('div', { class: 'erreur-ecran', role: 'alert' },
    el('b', null, 'Impossible d’afficher cet écran.'),
    el('p', null, (e && e.message) || 'Le serveur ne répond pas.'),
    reessayer ? el('button', { type: 'button', class: 'bt', on: { click: reessayer } }, 'Réessayer') : null));
}

export function carte(titre, { compte = null, droite = null, classe = '', id = null, niveau = 'h2' } = {}, ...corps) {
  const tete = el('div', { class: 'th' }, el(niveau, id ? { id } : null, titre));
  if (compte !== null && compte !== undefined) tete.append(el('span', { class: 'cpt' }, nombre(compte)));
  if (droite) tete.append(el('div', { class: 'droite' }, droite));
  return el('section', { class: 'carte' + (classe ? ' ' + classe : ''), 'aria-labelledby': id || null }, tete, ...corps);
}

// Lien de retour en haut à gauche d'un écran, comme dans une app d'iPhone : il nomme l'écran d'où l'on vient.
// « ordi-cache » : seulement avec la barre du bas (téléphone, tablette) ; l'ordinateur a la barre de gauche.
export function lienRetour(href, nom, classe = 'ordi-cache') {
  return el('a', { class: 'retour' + (classe ? ' ' + classe : ''), href }, icone('retour'), nom);
}

// « ‹ Plus » : en haut d'un écran qui s'ouvre depuis l'onglet « Plus ». L'app le montre ou le cache quand la
// barre du bas change (app.js, marquerCourant) : Employés et Agenda y entrent ou en sortent.
export function retourPlus(nom = etat.route.nom, classe = '') {
  const a = lienRetour('#plus', 'Plus', 'ordi-cache' + (classe ? ' ' + classe : ''));
  a.dataset.retourPlus = '';
  a.hidden = !etat.dansPlus(nom);
  return a;
}

export function enteteEcran(titre, { sous = null, actions = null } = {}) {
  return el('div', { class: 'entete' },
    el('h1', null, titre),
    sous ? el('span', { class: 'sous' }, sous) : null,
    actions ? el('div', { class: 'actions' }, actions) : null);
}

// Lien d'itinéraire Google Maps (contrat §5)
export const itineraire = adresse => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(adresse);

export function boutonOccupe(bt, occupe) {
  bt.classList.toggle('occupe', occupe);
  bt.disabled = occupe;
  if (occupe) bt.setAttribute('aria-busy', 'true'); else bt.removeAttribute('aria-busy');
}

// Le temps qu'une feuille se prépare (une lecture du serveur), le bouton touché dit que ça travaille. Il garde le
// focus : la feuille le lui rendra en se fermant. Sans bouton (un geste du « ⋯ »), le travail se fait tel quel.
export async function occupant(bt, travail) {
  if (!bt) return travail();
  if (bt.getAttribute('aria-busy') === 'true') return undefined;
  bt.classList.add('occupe');
  bt.setAttribute('aria-busy', 'true');
  try { return await travail(); } finally { bt.classList.remove('occupe'); bt.removeAttribute('aria-busy'); }
}

// ─── Morceaux de formulaire ────────────────────────────────────────────────
export const champ = (id, libelle, entree, aide = null) => el('div', { class: 'champ' }, el('label', { for: id }, libelle), entree, aide);
export const erreurBloc = () => el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
export function montrerErreur(n, message) { n.textContent = message; n.hidden = !message; }
export const segment = (nom, choix, valeur, libelle) => el('fieldset', { class: 'champ seg-champ' },
  el('legend', { class: 'lb' }, libelle),
  el('div', { class: 'seg' }, choix.map(([v, t]) => el('label', null,
    el('input', { type: 'radio', name: nom, value: v, checked: v === valeur }), t))));
export function valeurSeg(racine, nom) {
  const c = racine.querySelector(`input[name="${nom}"]:checked`);
  return c ? c.value : '';
}
