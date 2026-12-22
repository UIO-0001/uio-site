// Ce que l'espace client (agenceuio.ca/client/) a de plus que l'ancienne app : agenda Google, mot de l'équipe…
// - l'agenda Google du commerce relié à l'app : lire ses rendez-vous et en planifier (GET/POST /portal/espace/fusion*) ;
// - le mot de l'équipe (venu de l'ancien espace client.html), une ligne masquable du tableau de bord ;
// - la raison quand une demande de paiement n'est pas possible (au lieu d'un bouton absent) ;
// - « Connecter mon agenda Google » : le patron relie SON agenda d'un bouton (une permission à accepter chez Google).
import { etat } from './etat.js';
import { el, vider, icone, carte, ouvrirFeuille, annoncer, hex, maintenant, cleJour, confirmer, attendre, heure, jourSemaine, champ } from './ui.js';
import { conflitsTexte, lireLibre, preparerSoumission } from './soumission.js';
import { lire, envoyer } from './api.js';
import { invalider, garderCopie, lireCopie } from './donnees.js';
import { surIos, dansLApp } from './installer.js';

let enCours = null;

// Ce que l'appareil savait à la dernière ouverture (agenda relié, offert), pour dessiner le menu sans attendre.
// « provisoire » tant que le serveur n'a pas répondu. Ni courriel ni mot de l'équipe dans cette copie.
export function reprendreFusion() {
  const c = etat.fusion ? null : lireCopie('fusion');
  if (c) etat.fusion = { ...c.a, provisoire: true };
}

export function chargerFusion() {
  if (etat.fusion && !etat.fusion.provisoire) return Promise.resolve(etat.fusion);
  if (enCours) return enCours;
  const p = lire('/portal/espace/fusion').then(f => {
    if (enCours !== p) return chargerFusion();         // relue entre-temps (agenda relié ou retiré) : la réponse d'avant ne compte plus
    enCours = null;
    etat.fusion = f || {};
    const g = etat.fusion.google || {};
    garderCopie('fusion', { agenda: !!etat.fusion.agenda, google: { disponible: !!g.disponible, relie: !!g.relie } });
    return etat.fusion;
  }, () => {
    if (enCours !== p) return chargerFusion();
    enCours = null;                                    // sans réponse : ce qu'on savait reste, et la prochaine lecture réessaie
    if (!etat.fusion) etat.fusion = { provisoire: true };
    return etat.fusion;
  });
  enCours = p;
  return p;
}

function relireFusion() {
  enCours = null;
  etat.fusion = null;
  return chargerFusion();
}

export const agendaRelie = () => !!(etat.fusion && etat.fusion.agenda);
export const google = () => (etat.fusion && etat.fusion.google) || {};
// Le bouton « Connecter mon agenda Google » est offert (serveur prêt, pas encore relié)
export const googleOffert = () => !!(google().disponible && !google().relie);

// ─── Connecter son agenda Google (OAuth) ──────────────────────────────────
// Le serveur donne l'adresse de Google ; le patron y accepte la permission, puis Google le ramène à
// agenceuio.ca/client/fusion/?code=…&state=… (renvoyé tel quel ici par client/fusion/aller.js, grâce à l'état noté avant de partir) : retourGoogle lit ces valeurs au démarrage et les efface de
// l'adresse, finirGoogle les envoie au serveur une fois le patron connecté (POST …/google/finir).
export async function connecterGoogle(apres = null) {
  try {
    const r = await envoyer('/portal/espace/fusion/google/relier', {});
    if (r && r.url) {
      // Google ramène le patron à /client/fusion/ (l'adresse inscrite chez Google), qui renvoie à /client/ : on note
      // l'état de cette demande pour que client/fusion/aller.js ramène ici, à la v2, celui qui est parti d'ici.
      try {
        const st = new URL(r.url).searchParams.get('state');
        if (st) localStorage.setItem('uio-retour-google', JSON.stringify({ app: 'v2', state: st, t: Date.now() }));
      } catch (e) { /* stockage refusé : le retour se fait à /client/, et la connexion s'y finit quand même */ }
      location.assign(r.url);
      return;
    }
    await relireFusion();                   // démo : relié sur place
    annoncer('Votre agenda Google est connecté.');
    if (apres) apres();
  } catch (x) {
    annoncer(x.message, { erreur: true, duree: 7000 });
  }
}

async function deconnecterGoogle(apres) {
  const g = google();
  const oui = await confirmer({
    titre: 'Déconnecter votre agenda Google ?',
    texte: `L’app ne verra plus l’agenda${g.courriel ? ' de ' + g.courriel : ''}. Les rendez-vous déjà dans Google y restent.`,
    oui: 'Déconnecter', non: 'Garder', danger: true,
  });
  if (!oui) return;
  try {
    await envoyer('/portal/espace/fusion/google/retirer', {});
    await relireFusion();
    annoncer('Agenda Google déconnecté.', { discret: true });
    if (apres) apres();
  } catch (x) {
    annoncer(x.message, { erreur: true });
  }
}

const RETOURS = {
  ok: 'Votre agenda Google est connecté. Vos rendez-vous apparaissent dans l’Agenda.',
  refus: 'Connexion annulée : votre agenda Google n’a pas été relié.',
  permission: 'Google n’a pas donné l’accès à l’agenda : cochez la case de l’agenda, puis réessayez.',
  erreur: 'La connexion à Google n’a pas fonctionné. Réessayez dans un instant.',
};
let retourEnAttente = null;

// Au démarrage : Google vient-il de ramener le patron ? (?code&state, ou ?error=access_denied)
export function retourGoogle() {
  const q = new URLSearchParams(location.search);
  if (!q.get('state') || !(q.get('code') || q.get('error'))) return;
  retourEnAttente = { code: q.get('code') || '', state: q.get('state'), error: q.get('error') || '' };
  for (const k of ['code', 'state', 'scope', 'error', 'authuser', 'prompt', 'hd', 'iss']) q.delete(k);
  const reste = q.toString();
  history.replaceState(null, '', location.pathname + (reste ? '?' + reste : '') + '#agenda');
}

// Une fois connecté : finir le lien avec Google. apres() redessine l'app.
export async function finirGoogle(apres = null) {
  if (!retourEnAttente) return;
  const corps = retourEnAttente;
  retourEnAttente = null;
  let r = 'erreur';
  try {
    r = ((await envoyer('/portal/espace/fusion/google/finir', corps)) || {}).resultat || 'erreur';
  } catch (x) { /* message d'erreur ci-dessous */ }
  annoncer(RETOURS[r] || RETOURS.erreur, { erreur: r !== 'ok', duree: 8000 });
  await relireFusion();
  if (apres) apres();
}

// La carte de l'agenda Google : offrir de le connecter, ou dire lequel est connecté
// Paramètres ({ parametres: true }) : la même carte, avec l'en-tête « Agenda Google » des autres cartes.
export function carteGoogle(apres = null, { parametres = false } = {}) {
  const g = google();
  if (!g.disponible) return null;
  if (parametres) return carteGoogleParametres(g, apres);
  if (g.relie) {
    return el('section', { class: 'carte g-agenda lie', 'aria-label': 'Agenda Google' },
      el('div', { class: 'g-i', 'aria-hidden': 'true' }, icone('agenda')),
      el('div', { class: 'g-c' }, el('b', null, 'Agenda Google connecté'), g.courriel ? el('small', null, g.courriel) : null),
      el('button', { type: 'button', class: 'bt', on: { click: () => deconnecterGoogle(apres) } }, 'Déconnecter'));
  }
  const bouton = boutonConnecter(apres);
  return el('section', { class: 'carte g-agenda', 'aria-labelledby': 'g-t' },
    el('div', { class: 'g-i', 'aria-hidden': 'true' }, icone('agenda')),
    el('div', { class: 'g-c' },
      el('h2', { id: 'g-t' }, 'Agenda Google'),
      el('p', null, 'Vos rendez-vous et ceux que vous planifiez ici, au même endroit.'),
      bouton));
}

function boutonConnecter(apres, texte = 'Connecter mon agenda') {
  const bouton = el('button', {
    type: 'button', class: 'bt p', on: {
      click: () => {
        bouton.disabled = true; bouton.classList.add('occupe');
        connecterGoogle(apres).finally(() => { bouton.disabled = false; bouton.classList.remove('occupe'); });
      },
    },
  }, icone('agenda'), texte);
  return bouton;
}

// Paramètres : la carte avec l'en-tête « Agenda Google », comme les autres cartes de l'écran
function carteGoogleParametres(g, apres) {
  if (g.relie) {
    return carte('Agenda Google', { classe: 'g-param', id: 'pr-google' },
      el('div', { class: 'g-lie' },
        el('div', null, el('b', null, 'Connecté'), g.courriel ? el('small', null, g.courriel) : null),
        el('button', { type: 'button', class: 'bt', on: { click: () => deconnecterGoogle(apres) } }, 'Déconnecter')));
  }
  return carte('Agenda Google', { classe: 'g-param', id: 'pr-google' },
    el('div', { class: 'g-corps' },
      el('p', null, 'Vos rendez-vous dans l’app, et les rencontres que vous planifiez ajoutées directement à votre agenda Google.'),
      el('small', null, 'Google demande une seule permission : voir et ajouter des événements dans votre agenda. Elle se retire en tout temps.'),
      boutonConnecter(apres)));
}

// ─── Le mot de l'équipe ────────────────────────────────────────────────────
// Une ligne discrète, masquable : « Masquer » est gardé sur cet appareil par l'empreinte du texte, donc un
// nouveau mot reparaît une fois.
const MOT_MASQUE = 'uio-v2-mot-masque';          // les empreintes des derniers mots masqués (10 au plus)
function empreinte(t) {
  let h = 0x811c9dc5;
  for (const c of String(t)) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return (h >>> 0).toString(16);
}
function motsMasques() {
  try { const l = JSON.parse(localStorage.getItem(MOT_MASQUE) || '[]'); return Array.isArray(l) ? l : []; } catch (e) { return []; }
}

export function carteMot() {
  const mot = String((etat.fusion && etat.fusion.mot) || '').trim();
  if (!mot) return null;
  const cle = empreinte(mot);
  if (motsMasques().includes(cle)) return null;
  const bandeau = el('aside', { class: 'mot-bandeau', 'aria-label': 'Annonce' }, el('p', { class: 'mot-x' }, mot));
  bandeau.append(el('button', {
    type: 'button', class: 'bt q ic', title: 'Masquer', 'aria-label': 'Masquer cette annonce', on: {
      click: () => {
        try { localStorage.setItem(MOT_MASQUE, JSON.stringify([cle, ...motsMasques().filter(x => x !== cle)].slice(0, 10))); } catch (x) { /* masquée pour cette visite */ }
        const ecran = document.getElementById('ecran');
        bandeau.remove();
        if (ecran) ecran.focus({ preventScroll: true });
      },
    },
  }, icone('annuler')));
  return bandeau;
}

// ─── « Pour bien démarrer » ───────────────────────────────────────────────
// Ce que le patron règle lui-même : une ligne par réglage, et la ligne qui reste à faire est le geste
// (le bon champ des Paramètres s'ouvre, ou la connexion à Google). Les étapes faites restent, cochées, avec
// « 3 sur 6 » et une barre qui se remplit (loi du gradient de but : on finit plus volontiers ce qu'on voit
// avancer ; « Créer votre compte » est déjà coché). Ce qui reste est en haut. La carte disparaît quand tout est fait ;
// « Masquer » la retire de cet appareil (tout reste dans Paramètres).
const PLUS_TARD = 'fusion.demarrer.plus_tard';   // l'ancien « Plus tard » (7 jours), encore respecté
const PLUS_TARD_MS = 7 * 864e5;
const MASQUE = 'uio-v2-demarrer-masque';          // « 1 » : masqué pour de bon sur cet appareil
function demarrerMasque() {
  try {
    return localStorage.getItem(MASQUE) === '1' || Date.now() - Number(localStorage.getItem(PLUS_TARD) || 0) < PLUS_TARD_MS;
  } catch (e) { return false; }
}
export const NOTIFS_ICI = 'fusion.notifs';       // « 1 » : les notifications sont activées sur cet appareil

export function etapesDemarrer(p) {
  const g = google();
  const r = p.resume || {};
  const s = p.stripe;
  const etapes = [];
  if (g.disponible || g.relie) etapes.push({ fait: !!g.relie, titre: 'Connecter votre agenda Google', google: true });
  if (s && s.disponible) etapes.push({ fait: !!s.relie, titre: 'Accepter les cartes de crédit', cible: 'pr-paiements', section: 'paiements' });
  etapes.push({ fait: !!p.courriel_interac, titre: 'Ajouter votre courriel Interac', cible: 'pa-interac', section: 'paiements' });
  etapes.push({ fait: !!p.lien_avis_google, titre: 'Ajouter votre lien d’avis Google', cible: 'ra-lien', section: 'avis' });
  // Les notifications s'activent appareil par appareil (Paramètres › Notifications) : « fait » sur CET appareil.
  // iPhone : seulement dans l'app installée (Paramètres le dit).
  const pousse = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const iphone = surIos() && !dansLApp();
  if ((etat.drapeaux || {}).notifications !== false && (pousse || iphone)) {
    let ici = false;
    try { ici = localStorage.getItem(NOTIFS_ICI) === '1'; } catch (e) { /* stockage refusé */ }
    etapes.push({ fait: ici, titre: 'Activer les notifications', cible: 'pr-notifs', section: 'notifications' });
  }
  if (r.actif && r.destination !== 'cellulaires') {
    etapes.push({ fait: !!r.cellulaire, titre: 'Recevoir le résumé du soir par texto', cible: 'rs-cell', section: 'resume' });
  }
  return etapes;
}

// Une ligne : la marque (cercle vide, ou coché), le titre ; une étape faite n'est plus un geste.
function ligneDemarrer(e, apres) {
  const titre = el('span', { class: 'pbd-t' }, el('span', { class: 'pbd-m', 'aria-hidden': 'true' }, e.fait ? icone('check') : null),
    el('span', null, e.fait ? el('span', { class: 'sr' }, 'Fait : ') : null, e.titre));
  if (e.fait) return el('div', { class: 'pbd-l pbd-fait' }, titre);
  if (e.google) return el('button', { type: 'button', class: 'pbd-l', on: { click: () => connecterGoogle(apres) } }, titre, icone('chev'));
  return el('a', { class: 'pbd-l', href: '#parametres/' + e.section, on: { click: () => sessionStorage.setItem('fusion.cible', e.cible) } }, titre, icone('chev'));
}

export function carteDemarrer(p, apres = null) {
  if (!p || demarrerMasque()) return null;
  const etapes = [{ fait: true, titre: 'Créer votre compte' }, ...etapesDemarrer(p)];
  const faites = etapes.filter(e => e.fait).length;
  if (faites === etapes.length) return null;
  const masquer = el('button', { type: 'button', class: 'bt q ic', title: 'Masquer', 'aria-label': 'Masquer « Pour bien démarrer »' }, icone('annuler'));
  const progres = el('div', { class: 'pbd-progres' },
    el('span', { class: 'pbd-compte num', 'aria-hidden': 'true' }, `${faites} sur ${etapes.length}`),
    el('div', {
      class: 'pbd-barre', role: 'progressbar', 'aria-label': 'Pour bien démarrer',
      'aria-valuemin': '0', 'aria-valuemax': String(etapes.length), 'aria-valuenow': String(faites),
      'aria-valuetext': `${faites} ${faites > 1 ? 'étapes faites' : 'étape faite'} sur ${etapes.length}`,
    }, el('i', { style: { width: Math.round(faites / etapes.length * 100) + '%' } })));
  // Ce qui reste à faire en haut, à sa place d'avant ; les étapes faites dessous, plus petites
  const ordre = [...etapes.filter(e => !e.fait), ...etapes.filter(e => e.fait)];
  const c = carte('Pour bien démarrer', { id: 'tdb-demarrer', classe: 'pbd', droite: masquer }, progres,
    el('ul', { class: 'pbd-liste' }, ordre.map(e => el('li', null, ligneDemarrer(e, apres)))));
  masquer.addEventListener('click', () => {
    try { localStorage.setItem(MASQUE, '1'); } catch (x) { /* stockage refusé : masqué pour cette visite */ }
    const ecran = document.getElementById('ecran');
    c.remove();
    if (ecran) ecran.focus({ preventScroll: true });
    annoncer('Ces réglages restent dans Paramètres.', { neutre: true });
  });
  return c;
}

// ─── Demande de paiement impossible : dire pourquoi, et où régler ─────────
export function boutonPaiementBloque(c) {
  // Le serveur ne permet la demande que si : un moyen de paiement (carte ou courriel Interac), un numéro ou
  // un courriel, et aucune demande ouverte (ce cas n'arrive pas ici). Avec un contact, c'est donc le moyen.
  const sansContact = !(c.numero || c.courriel);
  const sansMoyen = !sansContact;
  return el('button', {
    type: 'button', class: 'bt p', on: {
      click: async () => {
        if (sansContact) {
          annoncer('Ce client n’a ni numéro ni courriel : ajoutez-en un pour lui envoyer une demande de paiement.', { erreur: true, duree: 7000 });
          return;
        }
        const oui = await confirmer({
          titre: 'Choisissez d’abord comment être payé',
          texte: sansMoyen
            ? 'Inscrivez votre courriel Interac dans Paramètres › Paiements (le client paiera par virement avec la référence du message). Le paiement par carte s’ajoute quand Stripe est relié.'
            : 'Une demande est déjà ouverte pour ce client, ou ce service n’est pas encore activé. Écrivez-nous au besoin.',
          oui: sansMoyen ? 'Aller aux Paramètres' : 'Compris', non: 'Retour',
        });
        if (oui && sansMoyen) location.hash = '#parametres/paiements';
      },
    },
  }, icone('argent'), 'Envoyer une demande de paiement');
}

// ─── Planifier un rendez-vous (agenda Google) ─────────────────────────────
// À chaque changement de jour, d'heure ou de durée : GET /portal/espace/fusion/libre (« Déjà prévu : … »).
// Un 409 « conflit » montre la liste et « Planifier quand même » (forcer). Créé : « Préparer la soumission »
// ouvre la feuille de soumission déjà remplie (client, date, heure, durée, événement).
const DUREES = [[30, '30 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h'], [150, '2 h 30'], [180, '3 h'], [240, 'Demi-journée'], [480, 'Journée']];

export function boutonRendezVous(c, { classe = 'bt', apres = null } = {}) {
  if (!agendaRelie() && googleOffert()) {
    return el('button', {
      type: 'button', class: classe, on: {
        click: async () => {
          const oui = await confirmer({
            titre: 'Connectez d’abord votre agenda Google',
            texte: 'Le rendez-vous s’ajoutera directement à votre agenda. Google vous demandera une seule permission.',
            oui: 'Connecter mon agenda', non: 'Plus tard',
          });
          if (oui) connecterGoogle(apres);
        },
      },
    }, icone('agenda'), 'Rendez-vous');
  }
  if (!agendaRelie()) return null;
  return el('button', { type: 'button', class: classe, on: { click: () => planifier({ personne: c, apres }) } },
    icone('agenda'), 'Rendez-vous');
}

function demainDix() {
  const d = new Date(maintenant().getTime() + 864e5);
  return { date: cleJour(d), heure: '10:00' };
}

// Le client d'un nouveau rendez-vous de l'Agenda : la recherche dans la liste des clients (nom, courriel,
// 3 chiffres du numéro) ; sans choix, le nom écrit reste celui du rendez-vous.
function choixClient(surChoix) {
  const nom = el('input', { class: 'entree', id: 'rv-nom', maxlength: '60', autocomplete: 'off', placeholder: 'Nom ou numéro d’un client', 'aria-describedby': 'rv-nom-aide', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'rv-choix', 'aria-autocomplete': 'list' });
  const liste = el('ul', { class: 'rv-choix', id: 'rv-choix', role: 'listbox', hidden: true });
  const aide = el('p', { class: 'aide-champ', id: 'rv-nom-aide' }, 'Choisissez un client de la liste pour lui préparer une soumission ensuite.');
  const choisi = el('div', { class: 'rv-choisi', hidden: true });
  let no = 0;
  const fermer = () => { liste.hidden = true; nom.setAttribute('aria-expanded', 'false'); };
  const prendre = c => {
    surChoix(c);
    fermer();
    vider(choisi, el('div', null, el('b', null, c.nom), el('small', null, [c.tel, c.courriel].filter(Boolean).join(' · '))),
      el('button', { type: 'button', class: 'bt q', on: { click: () => { surChoix(null); choisi.hidden = true; nom.hidden = false; aide.hidden = false; nom.value = ''; nom.focus(); } } }, 'Changer'));
    choisi.hidden = false;
    nom.hidden = true;
    aide.hidden = true;
  };
  const chercher = attendre(async () => {
    const q = nom.value.trim();
    const n = ++no;
    if (q.length < 2) { fermer(); return; }
    try {
      const r = await lire('/portal/espace/clients?filtre=tous&q=' + encodeURIComponent(q));
      if (n !== no) return;
      const cs = (r.clients || []).slice(0, 5);
      vider(liste, cs.map(c => el('li', { role: 'option' }, el('button', { type: 'button', class: 'rv-choix-l', on: { click: () => prendre(c) } },
        el('b', null, c.nom), c.tel || c.courriel ? el('small', null, c.tel || c.courriel) : null))));
      liste.hidden = !cs.length;
      nom.setAttribute('aria-expanded', String(!!cs.length));
    } catch (e) { fermer(); }
  }, 250);
  nom.addEventListener('input', () => { surChoix(null); chercher(); });
  nom.addEventListener('keydown', e => { if (e.key === 'Escape') fermer(); });
  return { nom, noeud: el('div', { class: 'champ rv-client' }, el('label', { for: 'rv-nom' }, 'Client'), choisi, nom, liste, aide) };
}

export function planifier({ personne = null, apres = null } = {}) {
  const cle = hex(8);
  let resultat = null;
  let client = personne;                 // le client choisi (fiche, ou recherche dans l'Agenda)
  ouvrirFeuille({
    titre: personne ? 'Planifier un rendez-vous' : 'Nouveau rendez-vous',
    sous: personne ? personne.nom : 'Dans votre agenda Google',
    apres: () => { if (resultat && apres) apres(resultat); },
    construire(corps, f) {
      const defaut = demainDix();
      const adresse = el('input', { class: 'entree', id: 'rv-adresse', maxlength: '200', autocomplete: 'street-address', value: (personne && personne.adresse) || '' });
      const courriel = el('input', { class: 'entree', id: 'rv-courriel', type: 'email', maxlength: '254', autocomplete: 'off', inputmode: 'email', value: (personne && personne.courriel) || '', placeholder: 'client@exemple.ca' });
      const recherche = personne ? null : choixClient(c => {
        client = c;
        if (c && c.courriel && !courriel.value.trim()) courriel.value = c.courriel;
        if (c && c.adresse && !adresse.value.trim()) adresse.value = c.adresse;
      });
      const jour = el('input', { class: 'entree', id: 'rv-date', type: 'date', value: defaut.date, min: cleJour(maintenant()) });
      const hh = el('input', { class: 'entree', id: 'rv-heure', type: 'time', value: defaut.heure, step: '900' });
      const duree = el('select', { class: 'entree', id: 'rv-duree' }, DUREES.map(([v, t]) => el('option', { value: String(v), selected: v === 60 }, t)));
      const motif = el('input', { class: 'entree', id: 'rv-motif', maxlength: '120', autocomplete: 'off', placeholder: 'Ex. : Soumission, visite, travaux' });
      // Rappel par courriel au client la veille : coché par défaut (le dernier choix est retenu)
      const rappel = el('input', { type: 'checkbox', role: 'switch', id: 'rv-rappel', checked: localStorage.getItem('fusion.rappel') !== '0' });
      const champCourriel = el('div', { class: 'champ', hidden: !rappel.checked }, el('label', { for: 'rv-courriel' }, 'Courriel du client'), courriel);
      const note = el('p', { class: 'paie-d' });
      const majRappel = () => {
        champCourriel.hidden = !rappel.checked;
        note.textContent = rappel.checked
          ? 'Le rendez-vous s’ajoute à votre agenda Google. Le client reçoit un courriel de rappel la veille ; s’il est déplacé ou retiré dans Google, le rappel suit.'
          : 'Le rendez-vous s’ajoute à votre agenda Google, avec le rappel habituel de Google. Rien n’est envoyé au client.';
      };
      rappel.addEventListener('change', () => { localStorage.setItem('fusion.rappel', rappel.checked ? '1' : '0'); majRappel(); });
      majRappel();

      // Les conflits de l'agenda, sous les champs (jamais bloquants avant l'envoi)
      const conflit = el('p', { class: 'so-avert', role: 'status', hidden: true });
      let noLibre = 0;
      const verifierLibre = attendre(async () => {
        const n = ++noLibre;
        const r = await lireLibre(jour.value, hh.value, Number(duree.value));
        if (n !== noLibre) return;
        const texte = r && !r.libre ? conflitsTexte(r.conflits) : '';
        conflit.textContent = texte;
        conflit.hidden = !texte;
      }, 250);
      for (const x of [jour, hh, duree]) x.addEventListener('change', () => { forcerZone.hidden = true; verifierLibre(); });

      const err = el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
      const forcerZone = el('div', { class: 'so-avert rv-forcer', role: 'alert', hidden: true });
      const bouton = el('button', { type: 'submit', class: 'bt p plein' }, icone('agenda'), 'Ajouter à mon agenda');

      const fini = r => {
        resultat = r;
        invalider();
        const qui = client ? client.nom : (recherche && recherche.nom.value.trim());
        const rv = r.rendez_vous || {};
        const quandTxt = `${jourSemaine(r.date || jour.value)}, ${heureTxt(rv.heure || hh.value)}`;
        f.titre('Rendez-vous ajouté');
        const fermer = f.d.querySelector('.feuille__tete > .bt');
        if (fermer) fermer.textContent = 'Fermer';
        const pid = (client && client.id) || rv.id || '';
        const travail = { date: r.date || jour.value, heure: rv.heure || hh.value, duree: Number(duree.value), evenement: rv.evenement || '' };
        vider(corps,
          el('div', { class: 'fait', role: 'status' }, icone('check'), el('div', null, el('b', null, 'Rendez-vous ajouté à votre agenda.'), el('span', null, [qui, quandTxt].filter(Boolean).join(' · ')))),
          el('div', { class: 'rangee-bt' },
            pid ? el('button', { type: 'button', class: 'bt p plein', on: { click: () => {
              if (apres) apres(resultat);          // la feuille de soumission remplace celle-ci : l'écran se relit maintenant
              resultat = null;
              preparerSoumission({ personneId: pid, travail, apres });
            } } }, icone('formulaire'), 'Préparer la soumission') : null,
            el('button', { type: 'button', class: 'bt plein', on: { click: () => f.fermer() } }, 'Fermer')),
          pid ? null : el('p', { class: 'aide-champ' }, 'Pour préparer une soumission, choisissez un client de la liste.'));
      };

      const soumettre = async forcer => {
        err.hidden = true;
        if (!jour.value || !hh.value) { err.textContent = 'Choisissez le jour et l’heure.'; err.hidden = false; return; }
        if (rappel.checked && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(courriel.value.trim())) {
          err.textContent = 'Écrivez le courriel du client pour lui envoyer un rappel, ou décochez la case.';
          err.hidden = false;
          courriel.focus();
          return;
        }
        bouton.disabled = true;
        bouton.classList.add('occupe');
        try {
          const r = await envoyer('/portal/espace/fusion/rdv', {
            id: client ? client.id : undefined, nom: !client && recherche ? recherche.nom.value.trim() : undefined,
            date: jour.value, heure: hh.value, duree: Number(duree.value),
            motif: motif.value.trim(), adresse: adresse.value.trim(), cle,
            rappel: rappel.checked, courriel: rappel.checked ? courriel.value.trim() : undefined,
            forcer: forcer || undefined,
          });
          fini(r);
        } catch (x) {
          bouton.disabled = false;
          bouton.classList.remove('occupe');
          if (x.code === 'conflit') {
            const liste = (x.donnees && x.donnees.conflits) || [];
            conflit.hidden = true;
            vider(forcerZone,
              el('p', null, el('b', null, 'Ce moment est déjà pris dans votre agenda.')),
              liste.length ? el('p', null, conflitsTexte(liste)) : null,
              el('button', { type: 'button', class: 'bt plein', on: { click: () => soumettre(true) } }, 'Planifier quand même'));
            forcerZone.hidden = false;
            forcerZone.scrollIntoView({ block: 'nearest' });
            return;
          }
          err.textContent = x.message;
          err.hidden = false;
        }
      };
      const formulaire = el('form', { class: 'pile-f', novalidate: true, on: { submit: e => { e.preventDefault(); soumettre(false); } } },
        recherche ? recherche.noeud : null,
        el('div', { class: 'rv-ligne' }, champ('rv-date', 'Jour', jour), champ('rv-heure', 'Heure', hh), champ('rv-duree', 'Durée', duree)),
        conflit,
        champ('rv-motif', 'Motif (facultatif)', motif),
        champ('rv-adresse', 'Adresse (facultatif)', adresse),
        el('label', { class: 'inter', for: 'rv-rappel' }, el('span', null, el('b', null, 'Rappel par courriel la veille'),
          el('small', null, 'Un courriel automatique au client, au nom de votre entreprise.')), rappel),
        champCourriel,
        note,
        forcerZone,
        err, bouton);
      corps.append(formulaire);
      verifierLibre();
    },
  });
}

const heureTxt = hm => heure(hm);

export async function annulerRdv(rv, apres) {
  const oui = await confirmer({ titre: 'Retirer ce rendez-vous de l’agenda ?', texte: `${rv.heure || ''} ${rv.nom || rv.titre}`.trim(), oui: 'Retirer', non: 'Garder', danger: true });
  if (!oui) return;
  try {
    await envoyer('/portal/espace/fusion/rdv/annuler', { evenement: rv.evenement });
    invalider();
    annoncer('Rendez-vous retiré de votre agenda.', { discret: true });
    if (apres) apres();
  } catch (x) {
    annoncer(x.message, { erreur: true });
  }
}
