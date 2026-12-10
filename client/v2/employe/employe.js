// « Mon horaire » : l'app des employés d'un commerce (agenceuio.ca/client/v2/employe/).
// L'employé l'ouvre avec le lien envoyé par son employeur (#invitation=…) : il reste connecté 90 jours sur ce
// téléphone. Écrans : #horaire (prochain quart, « Bien reçu », arrivée et départ, semaine), #dispos (ses
// disponibilités habituelles), #conges (demandes de congé). Serveur : employes.py (/portal/employe/*).
// En démonstration (?demo=1) : aucune requête, demo-employes.js répond avec les mêmes formes.
import { etat, ErreurApi } from '../js/etat.js';
import { el, vider, icone, annoncer, ouvrirFeuille, initialiserFeuille, boutonOccupe, hex, initiales, itineraire, confirmer } from '../js/ui.js';
import { h, plage, heures, jourCourt } from '../js/employes.js';
import { plusJours, lundiDe, isoJour } from '../js/demo-employes.js';

const BACKEND = 'https://uio-backend.onrender.com';
const CLE = 'uio-employe';
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const ONGLETS = [['horaire', 'Horaire', 'agenda'], ['dispos', 'Disponibilités', 'horloge'], ['conges', 'Congés', 'drapeau']];

let demo = null;
let moi = null;
let jeton = '';
const maintenant = () => (etat.horloge ? etat.horloge() : new Date());
const auj = () => isoJour(maintenant());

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
    await new Promise(r => setTimeout(r, 60));
    const rep = demo.repondreEmploye(corps ? 'POST' : 'GET', chemin, corps);
    if (rep && rep.__erreur) throw new ErreurApi(rep.error, rep.statut, rep.code);
    return JSON.parse(JSON.stringify(rep));
  }
  const entetes = { Accept: 'application/json' };
  if (corps) entetes['Content-Type'] = 'application/json';
  if (jeton) entetes.Authorization = 'Bearer ' + jeton;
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
    if (rep.status === 401 && chemin !== '/portal/employe/connexion') { oublier(); sansAcces((d && d.error) || ''); }
    throw new ErreurApi((d && d.error) || 'Le serveur a refusé cette demande.', rep.status, (d && d.code) || '');
  }
  return d || {};
}

function garder(j) { jeton = j; try { localStorage.setItem(CLE, j); } catch (e) { /* stockage bloqué : jusqu'à la fermeture */ } }
function oublier() { jeton = ''; try { localStorage.removeItem(CLE); } catch (e) { /* rien */ } }

// ─── Écrans ──────────────────────────────────────────────────────────────
const zone = () => document.getElementById('ecran');

function sansAcces(message = '') {
  document.getElementById('onglets').hidden = true;
  vider(zone(), el('div', { class: 'emp-accueil apparait' },
    el('div', { class: 'emp-logo', 'aria-hidden': 'true' }, icone('agenda')),
    el('h1', null, 'Mon horaire'),
    el('p', null, message || 'Ouvrez le lien que votre employeur vous a envoyé par texto. Vous resterez connecté sur ce téléphone.'),
    el('a', { class: 'bt', href: '?demo=1' }, 'Voir une démonstration')));
}

function onglets(courant) {
  const nav = document.getElementById('onglets');
  nav.hidden = false;
  vider(nav, ONGLETS.map(([k, t, i]) => el('a', { href: '#' + k, 'aria-current': k === courant ? 'page' : null }, icone(i), el('span', null, t))));
}

async function router() {
  const nom = ONGLETS.some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : 'horaire';
  onglets(nom);
  const z = zone();
  z.classList.remove('arrive'); void z.offsetWidth; z.classList.add('arrive');
  try {
    if (!moi) moi = await api('/portal/employe/moi');
  } catch (e) {
    if (e.statut !== 401) vider(z, el('div', { class: 'erreur-ecran', role: 'alert' }, el('b', null, 'Impossible d’afficher votre horaire.'), el('p', null, e.message),
      el('button', { type: 'button', class: 'bt', on: { click: () => router() } }, 'Réessayer')));
    return;
  }
  document.title = `Mon horaire · ${moi.entreprise}`;
  ({ horaire, dispos, conges })[nom](z);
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

function horaire(z) {
  const t = maintenant().getTime();
  const avenir = moi.quarts.filter(q => !q.sortie && bornes(q)[1] > t - (q.entree ? 6 * 3600e3 : 0));
  const passes = moi.quarts.filter(q => !avenir.includes(q)).reverse();
  const prochain = avenir[0];
  const nouveaux = avenir.filter(q => !q.confirme_le);
  vider(z,
    entete('Mon horaire', `${heures(moi.minutes_semaine)} cette semaine`),
    prochain ? carteProchain(prochain) : el('div', { class: 'carte' }, el('p', { class: 'vide' }, 'Aucun quart à venir pour le moment.')),
    nouveaux.length > 1 ? el('button', { type: 'button', class: 'bt plein t', on: { click: e => toutConfirmer(nouveaux, e.currentTarget) } }, icone('check'), `Tout confirmer (${nouveaux.length})`) : null,
    avenir.length > 1 ? el('section', { class: 'carte' }, el('div', { class: 'th' }, el('h2', null, 'À venir')),
      avenir.slice(1).map(q => ligneQuart(q))) : null,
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
      annoncer(sens === 'entree' ? 'Arrivée notée.' : 'Départ noté. Bonne fin de journée.');
      relire();
    } catch (e) { annoncer(e.message, { erreur: true }); boutonOccupe(b, false); }
  };
  return el('section', { class: 'carte emp-prochain apparait' + (enCours ? ' en-cours' : '') },
    el('div', { class: 'emp-p-haut' },
      el('small', null, enCours ? 'En cours' : 'Prochain quart'),
      el('b', null, jourLong(q.date)),
      el('div', { class: 'emp-p-h num' }, plage(q)),
      el('span', { class: 'num' }, `${heures(q.minutes)}${q.pause ? ` · pause de ${q.pause} min` : ''}`)),
    q.travail || q.adresse || q.note ? el('div', { class: 'emp-p-detail' },
      q.travail ? el('b', null, q.travail) : null,
      q.adresse ? el('a', { href: itineraire(q.adresse), target: '_blank', rel: 'noopener' }, icone('itineraire'), q.adresse) : null,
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

function detail(q) {
  ouvrirFeuille({
    titre: jourLong(q.date), sous: `${plage(q)} · ${heures(q.minutes)}`,
    construire(corps, f) {
      corps.append(el('dl', { class: 'emp-dl' },
        q.travail ? [el('dt', null, 'Travail'), el('dd', null, q.travail)] : null,
        q.adresse ? [el('dt', null, 'Adresse'), el('dd', null, el('a', { href: itineraire(q.adresse), target: '_blank', rel: 'noopener' }, q.adresse))] : null,
        q.pause ? [el('dt', null, 'Pause'), el('dd', null, `${q.pause} min, non payée`)] : null,
        q.note ? [el('dt', null, 'Note'), el('dd', null, q.note)] : null,
        q.entree ? [el('dt', null, 'Pointage'), el('dd', { class: 'num' }, `Arrivée ${h(q.entree.slice(11, 16))}${q.sortie ? `, départ ${h(q.sortie.slice(11, 16))}` : ''}`)] : null));
      if (!q.confirme_le) corps.append(el('button', { type: 'button', class: 'bt p plein', on: { click: async e => { await confirmerQuart(q, e.currentTarget); f.fermer(); } } }, icone('check'), 'Bien reçu'));
    },
  });
}

async function confirmerQuart(q, b) {
  boutonOccupe(b, true);
  try { await api('/portal/employe/quart/confirmer', { id: q.id }); annoncer('Quart confirmé.'); relire(); } catch (e) { annoncer(e.message, { erreur: true }); boutonOccupe(b, false); }
}

async function toutConfirmer(liste, b) {
  boutonOccupe(b, true);
  try {
    for (const q of liste) await api('/portal/employe/quart/confirmer', { id: q.id });
    annoncer(`${liste.length} quarts confirmés.`);
    relire();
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
      if (!l.de.value || !l.a.value || l.de.value >= l.a.value) { annoncer(`Vérifiez les heures du ${JOURS[l.i].toLowerCase()}.`, { erreur: true }); return; }
      sortie[l.i] = [`${l.de.value}-${l.a.value}`];
    }
    boutonOccupe(bouton, true);
    try {
      const r = await api('/portal/employe/dispos', { dispos: sortie });
      moi.employe.dispos = r.dispos;
      annoncer('Disponibilités enregistrées. Votre employeur les voit tout de suite.');
    } catch (x) { annoncer(x.message, { erreur: true }); }
    boutonOccupe(bouton, false);
  });
  vider(z, entete('Disponibilités', 'Les jours et heures où vous pouvez travailler'), form);
}

// ─── Congés ──────────────────────────────────────────────────────────────
const ETATS = { demande: ['En attente', 'att'], accepte: ['Accepté', 'ok'], refuse: ['Refusé', 'gris'] };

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
            try { await api('/portal/employe/conge/retirer', { id: c.id }); annoncer('Demande retirée.'); relire(); } catch (e) { annoncer(e.message, { erreur: true }); }
          },
        },
      }, 'Retirer') : null)) : el('p', { class: 'vide' }, 'Aucune demande de congé.')));
}

function demanderConge() {
  ouvrirFeuille({
    titre: 'Demander un congé',
    construire(corps, f) {
      const demain = plusJours(auj(), 1);
      const du = el('input', { class: 'entree', id: 'co-du', type: 'date', value: demain, min: auj() });
      const au = el('input', { class: 'entree', id: 'co-au', type: 'date', value: demain, min: auj() });
      du.addEventListener('change', () => { if (au.value < du.value) au.value = du.value; au.min = du.value; });
      const motif = el('input', { class: 'entree', id: 'co-motif', maxlength: '120', autocomplete: 'off' });
      const b = el('button', { type: 'submit', class: 'bt p plein' }, 'Envoyer la demande');
      const form = el('form', { class: 'pile', novalidate: true },
        el('div', { class: 'em-2' }, el('div', { class: 'champ' }, el('label', { for: 'co-du' }, 'Du'), du), el('div', { class: 'champ' }, el('label', { for: 'co-au' }, 'Au'), au)),
        el('div', { class: 'champ' }, el('label', { for: 'co-motif' }, 'Motif (facultatif)'), motif), b);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        boutonOccupe(b, true);
        try { await api('/portal/employe/conge', { du: du.value, au: au.value, motif: motif.value.trim(), cle: hex(8) }); f.fermer(); annoncer('Demande envoyée à votre employeur.'); relire(); } catch (x) { annoncer(x.message, { erreur: true }); boutonOccupe(b, false); }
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
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    const a = new URL('sw.js', location.href).href;
    navigator.serviceWorker.register(politique ? politique.createScriptURL(a) : a, { scope: './' }).catch(() => {});
  }
  window.addEventListener('hashchange', () => { if (moi || demo || jeton) router(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && moi) relire(); });
  if (new URLSearchParams(location.search).get('demo') === '1') {
    demo = await import('../js/demo-employes.js');
    const base = Date.parse('2026-12-07T10:05:00-05:00'), t0 = Date.now();
    etat.horloge = () => new Date(base + (Date.now() - t0));
    demo.initialiser(etat.horloge);
    etat.demo = demo;
    document.getElementById('bandeau-demo').hidden = false;
    return router();
  }
  const m = /^#invitation=([A-Za-z0-9_.-]{20,2000})$/.exec(location.hash);
  if (m) {
    history.replaceState(null, '', location.pathname + '#horaire');          // le lien ne reste pas dans l'adresse
    vider(zone(), el('div', { class: 'emp-accueil' }, el('div', { class: 'squelette' }, el('i'), el('i'))));
    try {
      const appareil = { id: hex(8), nom: /iPhone/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'Navigateur' };
      const r = await api('/portal/employe/connexion', { invitation: m[1], appareil });
      garder(r.jeton);
      annoncer(`Bienvenue ${r.employe.nom.split(' ')[0]}. Votre horaire de ${r.entreprise} est ici.`, { duree: 6000 });
      return router();
    } catch (e) { return sansAcces(e.message); }
  }
  try { jeton = localStorage.getItem(CLE) || ''; } catch (e) { jeton = ''; }
  if (!jeton) return sansAcces();
  router();
}

demarrer().catch(e => { console.error(e); annoncer('L’app n’a pas pu démarrer. Rechargez la page.', { erreur: true, duree: 20000 }); });
