// L'accueil : ce qui attend une réponse, l'argent entre associés, ce qui a changé depuis la dernière
// visite, qui travaille sur quoi, les dates et qui mène quoi. Une seule lecture du serveur
// (/portal/admin/accueil), relue chaque minute. La copie gardée sur l'appareil s'affiche tout de suite,
// puis l'écran se met à jour sur place ; elle s'efface avec la session.
// Chaque bloc a sa case dans la page et ne se redessine que s'il a changé : un doigt posé sur un
// bouton ne le voit jamais bouger.
import { $, vider, date, heure, jourLong, jourSemaine, majuscule, premier, ymd, urlSure, lire, ecrire, toast, FUSEAU } from './outils.js';
import { E } from './etat.js';
import { api, sessionActuelle } from './api.js';
import { ouvrirPanneau, fermerPanneau } from './panneau.js';
import { el, fr, rang, Invalide, nouvelleCle, idNeuf, champTexte, champDate, liste, panneauFormulaire as panneauBase } from './formes.js';
import { occuper } from './ui.js';
import { prenom, source } from './tableau.js';
import { argent as montant } from './argent.js';
import { allerA } from './afaire.js';
import { chargerMots } from './mots.js';
import { ouvrirEtapes } from './brancher.js';

const COPIE = 'uio-admin-accueil';                   // { qui, lu, donnees } sur cet appareil
const TOUS = 'tous', CHACUN = 'chacun';
const NOMBRES = ['Aucune', 'Une', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six', 'Sept', 'Huit', 'Neuf'];
const ui = { charge: null, copie: false };
const dessins = new Map();                            // ce que chaque case montre déjà

const qui = () => ((sessionActuelle() || {}).admin || {}).identifiant || '';
const lAutre = () => ((E.accueil && E.accueil.autres) || [])[0] || null;
const nomAutre = () => { const a = lAutre(); return a ? prenom(a.nom) || a.identifiant : ''; };
const autreBranche = () => { const a = lAutre(); return !!(a && E.accueil.claude && E.accueil.claude[a.identifiant]); };

// ─── Lire et garder ────────────────────────────────────────────────────────
export function chargerAccueil() {
  if (ui.charge) return ui.charge;
  const moi = qui();
  if (!moi) return Promise.resolve();
  const vu = document.visibilityState === 'visible' && E.vue === 'accueil';      // « depuis ta dernière visite »
  ui.charge = api(`/portal/admin/accueil${vu ? '?visite=1' : ''}`, { delai: 60000 })
    .then(d => { if (qui() === moi) recevoir(d); })
    .catch(e => {
      if (e.statut === 401 || qui() !== moi) return;
      E.accueilErreur = e.statut === 404 ? 'Le nouvel accueil arrive avec la mise à jour du serveur.' : e.message;
      rendreAccueil();
    })
    .finally(() => { ui.charge = null; });
  return ui.charge;
}
function recevoir(d) {
  Object.assign(E, { accueil: d, accueilErreur: '', accueilLu: Date.now() });
  ui.copie = false;
  ecrire('localStorage', COPIE, JSON.stringify({ qui: qui(), lu: E.accueilLu, donnees: d }));
  rendreAccueil();
}
// Dès l'entrée, avant toute réponse du serveur : la copie de cette personne, si elle est là
export function reprendreCopie() {
  try {
    const c = JSON.parse(lire('localStorage', COPIE) || 'null');
    if (c && c.qui === qui() && c.donnees && c.donnees.decisions) { E.accueil = c.donnees; E.accueilLu = c.lu; ui.copie = true; }
  } catch (e) { /* illisible : on attend le serveur */ }
}
export function viderAccueil() {
  Object.assign(E, { accueil: null, accueilErreur: '', accueilLu: 0 });
  ui.copie = false;
  dessins.clear();
}
export const effacerCopie = () => ecrire('localStorage', COPIE, null);

// Chaque geste renvoie l'accueil (ou les décisions) à jour : l'écran suit sans relecture
async function geste(chemin, corps) {
  const r = await api(`/portal/admin/${chemin}`, { methode: 'POST', corps, delai: 45000 });
  if (r.accueil) recevoir(r.accueil);
  else if (r.decisions && E.accueil) recevoir({ ...E.accueil, decisions: r.decisions });
  return r;
}

// ─── Les dates, comme on les dit ───────────────────────────────────────────
const jourDe = iso => new Date(`${iso}T12:00:00-05:00`);
const jourMois = d => premier(d.toLocaleDateString('fr-CA', { timeZone: FUSEAU, day: 'numeric', month: 'long' }));
const ecart = d => Math.round((Date.parse(`${ymd(d)}T12:00:00Z`) - Date.parse(`${ymd(new Date())}T12:00:00Z`)) / 864e5);
// « 11 h 13 » aujourd'hui, « Hier », « Lundi », « 13 déc. »
function quandCourt(iso) {
  const d = date(iso);
  if (!d) return '';
  const n = ecart(d);
  if (n === 0) return heure(d);
  if (n === -1) return 'Hier';
  if (n > -6) return majuscule(jourSemaine(d));
  return premier(d.toLocaleDateString('fr-CA', { timeZone: FUSEAU, day: 'numeric', month: 'short' }));
}
// « 11 h 13 », « hier, 22 h 54 », « lundi, 9 h 10 », « 13 décembre »
function moment(iso) {
  const d = date(iso);
  if (!d) return '';
  const n = ecart(d);
  return n === 0 ? heure(d) : n === -1 ? `hier, ${heure(d)}` : n > -6 ? `${jourSemaine(d)}, ${heure(d)}` : jourMois(d);
}
// « Demain », « Mercredi 23 décembre », « 1er janvier », « 4 au 7 janvier »
function jourDate(jour, jusqua) {
  const d = jourDe(jour);
  if (jusqua) {
    const f = jourDe(jusqua);
    const memeMois = jour.slice(0, 7) === jusqua.slice(0, 7);
    return `${memeMois ? premier(`${d.getUTCDate()} `).trim() : jourMois(d)} au ${jourMois(f)}`;
  }
  const n = ecart(d);
  return n === 0 ? 'Aujourd’hui' : n === 1 ? 'Demain' : n < 8 ? majuscule(jourLong(d)) : jourMois(d);
}

// ─── Dessiner ──────────────────────────────────────────────────────────────
function poser(id, donnees, dessiner) {
  const boite = $('#' + id);
  if (!boite) return;
  const signature = JSON.stringify([ymd(new Date()), donnees]);
  if (dessins.get(id) === signature) return;
  dessins.set(id, signature);
  const a = document.activeElement;
  const cle = a && boite.contains(a) && a.dataset ? a.dataset.focus || '' : '';
  vider(boite, dessiner());
  if (cle) { const n = boite.querySelector(`[data-focus="${CSS.escape(cle)}"]`); if (n) n.focus({ preventScroll: true }); }
}
const bloc = (titre, aCote, ...corps) => el('section', { class: 'ac-bloc' },
  el('header', null, el('h2', null, titre), aCote ? (typeof aCote === 'string' ? el('span', null, aCote) : aCote) : null), corps);
const etiquette = (texte, genre = '') => el('span', { class: `etiq${genre ? ` etiq--${genre}` : ''}` }, texte);
const lienBloc = (texte, onclick, focus) => el('button', { class: 'ac-lien', type: 'button', 'data-focus': focus, onclick }, texte);
const bouton = (texte, onclick, focus, plein = false) => el('button', { class: `btn${plein ? '' : ' btn--contour'}`, type: 'button', 'data-focus': focus, onclick }, texte);

export function rendreAccueil() {
  if (!$('#ac-titre') || !sessionActuelle()) return;
  const d = E.accueil;
  rendreTete(d);
  if (!d) {
    if (E.accueilErreur) poser('ac-decisions', ['erreur', E.accueilErreur], () => [el('p', { class: 'ac-vide' }, E.accueilErreur),
      bouton('Réessayer', () => { E.accueilErreur = ''; chargerAccueil(); }, 'ac-reessayer')]);
    return;
  }
  poser('ac-dette-ligne', d.argent, () => ligneDette(d.argent));
  poser('ac-dette', d.argent, () => blocDette(d.argent));
  poser('ac-decisions', [d.decisions.pour_moi, d.decisions.divisees], () => blocsAPrendre(d.decisions));
  poser('ac-confirmer', d.a_confirmer, () => blocConfirmer(d.a_confirmer || []));
  poser('ac-mots', d.mots, () => blocMots(d.mots || []));
  poser('ac-claude', (d.claude || {})[qui()] !== false, () => ((d.claude || {})[qui()] === false ? carteClaude() : []));
  poser('ac-suite', [d.decisions.pour_lui, d.decisions.decidees, d.claude], () => blocsSuite(d.decisions));
  poser('ac-depuis', d.depuis, () => blocDepuis(d.depuis));
  poser('ac-moment', d.en_ce_moment, () => blocMoment(d.en_ce_moment || []));
  const audits = lesAudits();
  poser('ac-dates', [d.dates, audits], () => blocDates(d.dates || [], audits));
  poser('ac-mene', d.mene, () => blocMene(d.mene));
}

function rendreTete(d) {
  const poserTexte = (id, t) => { const n = $(id), x = fr(t); if (n && n.textContent !== x) n.textContent = x; };
  const jour = majuscule(jourLong(new Date()));
  const poserBouton = $('#ac-poser');
  if (poserBouton) poserBouton.hidden = !d;
  if (!d) {
    poserTexte('#ac-titre', E.accueilErreur ? 'Accueil' : 'Lecture de l’accueil…');
    poserTexte('#ac-date', jour);
    return;
  }
  const G = d.decisions, n = G.pour_moi.length, c = (d.a_confirmer || []).length, m = (d.mots || []).length;
  const en = (x, f, un, plus) => `${x < 10 ? (f ? NOMBRES[x] : x === 1 ? 'Un' : NOMBRES[x]) : x} ${x > 1 ? plus : un}`;
  poserTexte('#ac-titre', n ? en(n, true, 'décision à prendre', 'décisions à prendre')
    : G.divisees.length ? en(G.divisees.length, true, 'décision à trancher', 'décisions à trancher')
      : c ? en(c, false, 'montant à confirmer', 'montants à confirmer')
        : m ? (m > 1 ? `${NOMBRES[m] || m} mots à lire` : `Un mot de ${prenom(d.mots[0].de_nom)}`)
          : 'Rien n’attend ta réponse');
  // Une copie d'il y a plus d'une heure, ou le serveur qui ne répond pas : l'écran le dit
  const vieux = Date.now() - E.accueilLu;
  poserTexte('#ac-date', E.accueilErreur ? `${jour}. Pas de réponse du serveur : ceci date de ${moment(new Date(E.accueilLu).toISOString())}.`
    : ui.copie && vieux > 3600e3 ? `${jour}. Mise à jour en cours…` : jour);
  const attend = n + G.divisees.length + c + m, puce = $('#onglet-accueil-n');
  if (puce) { puce.hidden = !attend; puce.textContent = attend || ''; }
  const onglet = $('#onglet-accueil');
  if (onglet) { if (attend) onglet.setAttribute('aria-label', `Accueil, ${attend} en attente`); else onglet.removeAttribute('aria-label'); }
  // L'icône de l'app installée porte le même nombre (si l'appareil le permet)
  try { const f = attend ? 'setAppBadge' : 'clearAppBadge'; if (navigator[f]) navigator[f](attend || undefined).catch(() => {}); } catch (e) { /* pas permis ici */ }
}

// ─── L'argent entre associés ───────────────────────────────────────────────
const titreDette = a => (a.sens === 'doit' ? `Tu dois à ${prenom(a.autre_nom)}` : a.sens === 'recoit' ? `${prenom(a.autre_nom)} te doit` : 'Entre vous deux');
function phraseDette(a) {
  if (a.sens === 'quitte') return a.dernier ? `Dernier virement : ${montant(a.dernier.montant)} le ${jourMois(jourDe(a.dernier.date))}.` : 'Rien à s’envoyer.';
  if (a.envoye) return a.sens === 'doit' ? `Noté comme envoyé. ${prenom(a.autre_nom)} confirme à la réception.` : `${prenom(a.autre_nom)} dit l’avoir envoyé.`;
  return 'Pour que chacun ait sa moitié.';
}
function ligneDette(a) {
  const quitte = a.sens === 'quitte';
  return el('button', { class: `dette-ligne${quitte ? ' dette-ligne--quitte' : ''}`, type: 'button', 'data-focus': 'ac-dette-ligne',
    onclick: () => (quitte ? allerA('argent', 'carte-partage') : ouvrirDette(a)) },
    el('span', null, titreDette(a)), el('strong', null, quitte ? 'Quittes' : montant(a.montant)), el('span', null, 'Détail'));
}
const gesteDette = a => (a.sens === 'recoit' ? 'C’est reçu' : a.sens === 'doit' && !a.envoye ? 'C’est envoyé' : '');
function blocDette(a) {
  const action = gesteDette(a);
  return el('section', { class: 'dette', 'aria-label': 'L’argent entre vous deux' }, el('h2', null, titreDette(a)),
    el('strong', null, a.sens === 'quitte' ? 'Quittes' : montant(a.montant)), el('p', null, phraseDette(a)),
    el('div', { class: 'dette__gestes' },
      action ? el('button', { class: 'btn', type: 'button', 'data-focus': 'ac-dette', onclick: () => ouvrirDette(a) }, action) : null,
      el('button', { class: 'btn btn--contour', type: 'button', onclick: () => allerA('argent', 'carte-partage') }, 'Détail')));
}
function ouvrirDette(a) {
  const nom = prenom(a.autre_nom), action = gesteDette(a), cle = nouvelleCle('vi');
  const erreur = el('p', { class: 'erreur', role: 'alert' });
  const ok = action ? el('button', { class: 'btn', type: 'button' }, action) : null;
  if (ok) ok.addEventListener('click', async () => {
    erreur.textContent = '';
    const liberer = occuper(ok, 'Un instant…');
    try {
      await geste('accueil/virement', { montant: a.montant, cle });
      fermerPanneau(true);
      toast(a.sens === 'recoit' ? 'Noté. Le compte repart à zéro.' : `Noté. ${nom} le confirme à la réception.`);
    } catch (e) { liberer(); if (e.statut !== 401) erreur.textContent = fr(e.message); }
  });
  ouvrirPanneau({ modifie: () => false, feuille: true, focus: () => ok }, titreDette(a), '',
    [el('p', { class: 'ac-montant' }, montant(a.montant)),
      el('p', { class: 'feuille__texte' }, a.envoye ? phraseDette(a)
        : a.sens === 'recoit' ? `Quand le virement de ${nom} est dans ton compte, note-le ici : le partage repart à zéro.`
          : `Fais le virement Interac, puis note-le ici. ${nom} confirme à la réception, et le partage repart à zéro.`), erreur],
    [el('button', { class: `btn ${ok ? 'btn--discret' : 'btn--contour'}`, type: 'button', onclick: () => { fermerPanneau(true); allerA('argent', 'carte-partage'); } }, 'Voir le calcul'), ok]);
}

// ─── Brancher son Claude (tant que ce n'est pas fait) ──────────────────────
const carteClaude = () => el('section', { class: 'ac-groupe ac-claude' },
  el('h2', null, 'Branche ton Claude au CRM'),
  el('p', null, `Il saura ce que ${nomAutre() ? `le Claude de ${nomAutre()}` : 'l’autre Claude'} a changé avant de commencer, et tiendra cet écran à jour pour toi. Deux minutes, une seule fois.`),
  el('button', { class: 'btn', type: 'button', 'data-focus': 'ac-claude', onclick: () => ouvrirEtapes() }, 'Voir les étapes'));

// ─── À confirmer : une dépense ou un virement noté par l'autre, ou par un Claude ──
function blocConfirmer(demandes) {
  if (!demandes.length) return [];
  return bloc('À confirmer', '', el('ul', { class: 'ac-groupe' }, demandes.map(c => {
    const sien = c.de === qui();
    const repondre = async (accepter, b) => {
      const liberer = occuper(b, '…');
      try { await geste('accueil/confirmer', { id: c.id, accepter }); toast(accepter ? 'Confirmé et noté dans Argent.' : 'Refusé : rien n’est noté.'); }
      catch (e) { liberer(); if (e.statut !== 401) toast(e.message, true); }
    };
    return rang([el('h3', null, c.resume),
      el('div', { class: 'suivi' }, el('span', null, c.source === 'claude' ? (sien ? 'Préparé par ton Claude' : `Préparé par le Claude de ${prenom(c.de_nom)}`) : `Noté par ${sien ? 'toi' : prenom(c.de_nom)}`),
        el('span', null, moment(c.cree_le)))],
    [el('button', { class: 'btn btn--discret', type: 'button', 'data-focus': `cf-non-${c.id}`, onclick: ev => repondre(false, ev.currentTarget) }, 'Refuser'),
      el('button', { class: 'btn', type: 'button', 'data-focus': `cf-${c.id}`, onclick: ev => repondre(true, ev.currentTarget) }, 'Confirmer')]);
  })));
}

// ─── Les mots de l'autre associé ───────────────────────────────────────────
function blocMots(mots) {
  if (!mots.length) return [];
  return bloc(mots.length > 1 ? 'Mots pour toi' : `Un mot de ${prenom(mots[0].de_nom)}`, '', el('ul', { class: 'ac-groupe' }, mots.map(m => {
    const long = m.piece || String(m.message || '').length > 260, lien = urlSure(m.lien);
    const lu = async b => {
      const liberer = occuper(b, '…');
      try {
        await api('/portal/admin/mot/lu', { methode: 'POST', corps: { id: m.id } });
        if (E.accueil) recevoir({ ...E.accueil, mots: E.accueil.mots.filter(x => x.id !== m.id) });
        toast(`${prenom(m.de_nom)} voit que c’est lu.`);
      } catch (e) { liberer(); if (e.statut !== 401) toast(e.message, true); }
    };
    return rang([el('h3', null, m.titre), m.message ? el('p', { class: 'ac-mot' }, m.message) : null,
      m.marque !== 'lire' || lien ? el('div', { class: 'suivi' },
        m.marque === 'important' ? etiquette('Important', 'attention') : m.marque === 'a_faire' ? etiquette('À faire', 'attention') : null,
        lien ? el('a', { class: 'ac-ouvrir', href: lien, target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir le lien') : null) : null],
    [long ? bouton(m.piece ? 'Voir la pièce jointe' : 'Lire en entier', () => chargerMots({ forcer: true }), `mo-lire-${m.id}`) : null,
      bouton('C’est lu', ev => lu(ev.currentTarget), `mo-${m.id}`, !long)]);
  })));
}

// ─── Les décisions ─────────────────────────────────────────────────────────
const uneDecision = (d, geste, suivi, plein = false) => rang([el('h3', null, d.titre), d.resume ? el('p', null, d.resume) : null, el('div', { class: 'suivi' }, suivi)],
  [bouton(geste, () => ouvrirDecision(d), `dc-${d.id}`, plein)]);
const groupeDecisions = (titre, aCote, decisions, faire) => (decisions.length ? bloc(titre, aCote, el('ul', { class: 'ac-groupe' }, decisions.map(faire))) : null);
const avantLe = d => (d.avant ? el('span', { class: d.urgent ? 'avant' : '' }, d.avant) : null);
const reponsesDonnees = d => (d.autres || []).filter(a => a.reponse).map(a => el('span', null, `${prenom(a.nom)} : ${a.reponse.titre}`));
// En haut de l'accueil : ce que cette personne doit trancher
const blocsAPrendre = G => [
  groupeDecisions('En attente de ta réponse', '', G.pour_moi, (d, i) => uneDecision(d, 'Répondre', [avantLe(d), reponsesDonnees(d)], i === 0)),
  groupeDecisions('Pas d’accord, à trancher', '', G.divisees,
    d => uneDecision(d, 'Revoir', [avantLe(d), d.ma_reponse ? el('span', null, `Toi : ${d.ma_reponse.titre}`) : null, reponsesDonnees(d)]))
].filter(Boolean);
// Plus bas : ce qui attend l'autre, et ce qui vient d'être décidé
const blocsSuite = G => [
  groupeDecisions(nomAutre() ? `En attente de ${nomAutre()}` : 'En attente d’une réponse', '', G.pour_lui,
    d => uneDecision(d, d.ma_reponse ? 'Changer' : 'Voir', [avantLe(d), d.ma_reponse ? el('span', null, `Ta réponse : ${d.ma_reponse.titre}`) : null])),
  groupeDecisions('Décidé', autreBranche() && E.accueil.claude[qui()] ? 'Vos deux Claude le savent' : '', G.decidees,
    d => uneDecision(d, 'Voir', [etiquette(d.choix_titre, 'ok'), el('span', null, moment(d.decide_le))]))
].filter(Boolean);

function ouvrirDecision(d) {
  const decidee = d.etat === 'decidee', peut = d.attendue && !decidee;
  const depart = d.ma_reponse ? d.ma_reponse.choix : d.propose;
  const nom = idNeuf('dc'), erreur = el('p', { class: 'erreur', role: 'alert' });
  const autre = (d.autres || [])[0], prenomAutre = autre ? prenom(autre.nom) : '';
  const choix = el('div', { class: 'ac-options', role: 'radiogroup', 'aria-labelledby': 'panneau-titre' }, d.options.map((o, i) => el('label', null,
    el('input', { type: 'radio', name: nom, value: String(i), checked: i === (decidee ? d.choix : depart), disabled: !peut }),
    el('b', null, o.titre),
    decidee && i === d.choix ? etiquette('Décidé', 'ok') : i === d.propose ? etiquette('Proposé') : el('span'),
    o.texte ? el('small', null, o.texte) : null)));
  const reponses = (d.autres || []).map(a => el('div', { class: 'ac-autre' }, el('span', { class: 'initiale', 'aria-hidden': 'true' }, prenom(a.nom).charAt(0)),
    a.reponse ? el('span', null, `${prenom(a.nom)} : `, el('b', null, a.reponse.titre), a.reponse.mot ? `. « ${a.reponse.mot} »` : '') : el('span', null, `${prenom(a.nom)} n’a pas encore répondu.`)));
  const mot = champTexte(prenomAutre ? `Commentaire pour ${prenomAutre}` : 'Commentaire', { multiligne: true, rows: 2, maxlength: 600 }, '', 'facultatif');
  mot.input.value = (d.ma_reponse && d.ma_reponse.mot) || '';
  const motAvant = mot.input.value;
  const lien = urlSure(d.lien);
  const choisi = () => { const c = choix.querySelector('input:checked'); return c ? Number(c.value) : null; };

  const action = (chemin, corps, dire) => async ev => {
    erreur.textContent = '';
    const liberer = occuper(ev.currentTarget, 'Un instant…');
    try { const r = await geste(chemin, corps()); etat.fini = true; fermerPanneau(true); toast(dire(r)); }
    catch (e) { liberer(); if (e.statut !== 401) erreur.textContent = fr(e.message); }
  };
  const envoyer = action('decision/repondre', () => {
    const c = choisi();
    if (c == null) throw new Invalide('Choisis une option.');
    return { id: d.id, choix: c + 1, mot: mot.input.value.trim() };
  }, r => (r.etat === 'decidee' ? `Décidé : ${r.choix_titre}.` : r.etat === 'divisee' ? `Noté. ${prenomAutre} a choisi autre chose : à trancher ensemble.` : `Noté. En attente de ${prenomAutre}.`));
  const rouvrir = action('decision/rouvrir', () => ({ id: d.id }), () => 'La décision est rouverte.');
  const retirer = action('decision/retirer', () => ({ id: d.id }), () => 'La décision est retirée.');

  const etat = { feuille: true, modifie: () => !etat.fini && peut && mot.input.value !== motAvant, focus: () => choix.querySelector('input:checked, input') };
  ouvrirPanneau(etat, d.titre, majuscule([decidee ? `décidé ${moment(d.decide_le)}` : d.avant, d.de && d.de !== qui() ? `posée par ${prenom(d.de_nom)}` : ''].filter(Boolean).join(', ')),
    [d.contexte || d.resume ? el('p', { class: 'feuille__texte' }, d.contexte || d.resume) : null,
      lien ? el('a', { class: 'ac-ouvrir', href: lien, target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir le lien') : null,
      choix, ...reponses, peut ? mot.boite : d.ma_reponse && d.ma_reponse.mot ? el('p', { class: 'feuille__texte' }, `Ton commentaire : « ${d.ma_reponse.mot} »`) : null,
      d.defaut && !decidee ? el('p', { class: 'note' }, `Sans réponse à temps : ${d.defaut}`) : null, erreur],
    [d.de === qui() && !decidee ? el('button', { class: 'btn btn--discret', type: 'button', onclick: retirer }, 'Retirer') : null,
      decidee ? el('button', { class: 'btn btn--contour', type: 'button', onclick: rouvrir }, 'Rouvrir la décision') : null,
      peut ? el('button', { class: 'btn', type: 'button', onclick: envoyer }, d.ma_reponse ? 'Changer ma réponse' : 'Envoyer ma réponse') : null].filter(Boolean));
}

// Poser une décision à la main : d'habitude, un Claude le fait
export function ouvrirPoserDecision() {
  const cle = nouvelleCle('dc'), nom = nomAutre();
  const titre = champTexte('Ce qu’il faut décider', { maxlength: 80, required: true, placeholder: 'Ex. : Prix des sites web' });
  const contexte = champTexte('Explication', { multiligne: true, rows: 3, maxlength: 1500 }, '', 'facultatif');
  const boite = el('div', { class: 'ac-choix' }), champs = [];
  const ma = liste('Ta réponse', [['', 'Plus tard']], '');
  const lus = () => champs.map(c => c.value.trim()).filter(Boolean);
  const suivre = () => { const v = ma.input.value; vider(ma.input, el('option', { value: '' }, 'Plus tard'), lus().map((t, i) => el('option', { value: String(i + 1) }, t))); ma.input.value = v; if (ma.input.selectedIndex < 0) ma.input.value = ''; };
  const plus = el('button', { class: 'ac-lien', type: 'button', onclick: () => { ajouter(true); } }, 'Ajouter un choix');
  function ajouter(focus = false) {
    const c = el('input', { type: 'text', maxlength: 80, 'aria-label': `Choix ${champs.length + 1}`, placeholder: `Choix ${champs.length + 1}`, oninput: suivre });
    champs.push(c); boite.append(c); plus.hidden = champs.length >= 5;
    if (focus) c.focus();
  }
  ajouter(); ajouter();
  const avant = champDate('À décider avant le', '', { min: ymd(new Date()), facultatif: 'facultatif' });
  panneauBase({
    titre: 'Poser une décision', sousTitre: nom ? `${nom} la verra dans son accueil.` : '',
    corps: [titre.boite, contexte.boite, el('fieldset', { class: 'champ' }, el('legend', { class: 'champ__titre' }, 'Les choix'), boite, plus), ma.boite, avant.boite],
    bouton: 'Poser la décision', chemin: 'decision', focus: () => titre.input,
    modifie: () => Boolean(titre.input.value.trim() || contexte.input.value.trim() || lus().length),
    preparer: () => {
      if (!titre.input.value.trim()) throw new Invalide('Écris ce qu’il faut décider.', titre.input);
      if (lus().length < 2) throw new Invalide('Il faut au moins deux choix.', champs.find(c => !c.value.trim()));
      return { cle, titre: titre.input.value.trim(), contexte: contexte.input.value.trim(), options: lus(), avant_le: avant.input.value,
        ma_reponse: ma.input.value ? Number(ma.input.value) : '' };
    },
    ecrire: geste, reussite: 'La décision est posée.'
  });
}

// ─── Ce qui a changé ───────────────────────────────────────────────────────
function ligneChangement(l) {
  const lien = urlSure(l.lien), auteur = l.qui === qui() ? 'Toi' : prenom(l.qui_nom) || l.auteur || '';
  return el('li', null, el('time', { datetime: l.quand }, quandCourt(l.quand)), el('div', null, el('h3', null, l.sujet), el('p', null, l.texte),
    el('div', { class: 'suivi' },
      l.touche ? etiquette('Touche ton travail', 'attention') : null,
      l.etat === 'en_ligne' ? etiquette('En ligne', 'ok') : l.etat === 'a_voir' ? etiquette('À regarder') : null,
      auteur ? el('span', null, auteur) : null,
      l.autres ? el('span', null, l.autres > 1 ? `et ${l.autres} autres changements` : 'et un autre changement') : null,
      lien ? el('a', { class: 'ac-ouvrir', href: lien, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Ouvrir : ${l.texte}` }, 'Ouvrir') : null)));
}
function blocDepuis(x) {
  if (!x || !x.lignes) return [];
  return bloc(x.neuf ? 'Depuis ta dernière visite' : 'Derniers changements', x.neuf ? moment(x.visite) : x.lignes.length ? 'Rien de neuf depuis ta visite' : '',
    x.lignes.length ? el('ul', { class: 'ac-fil' }, x.lignes.map(ligneChangement)) : el('p', { class: 'ac-vide' }, 'Aucun changement ces deux dernières semaines.'),
    x.lignes.length ? el('p', { class: 'ac-pied' }, lienBloc(x.reste ? `Voir tout (${x.reste} de plus)` : 'Voir tout', ouvrirHistorique, 'ac-histoire')) : null);
}
async function ouvrirHistorique() {
  const corps = el('div', { class: 'ac-histoire' }, el('p', { class: 'ac-vide' }, 'Lecture…'));
  const etat = { modifie: () => false };
  ouvrirPanneau(etat, 'Ce qui a changé', 'Les 60 derniers jours, du plus récent au plus ancien', [corps], [el('button', { class: 'btn btn--contour ml-auto', type: 'button', onclick: () => fermerPanneau() }, 'Fermer')]);
  try {
    const r = await api('/portal/admin/accueil/historique', { delai: 60000 });
    if (E.panneau !== etat) return;
    let jour = '';
    const blocs = [];
    for (const l of r.lignes || []) {
      const d = date(l.quand);
      if (d && ymd(d) !== jour) { jour = ymd(d); blocs.push(el('h3', { class: 'ac-histoire__jour' }, majuscule(ecart(d) === 0 ? 'aujourd’hui' : ecart(d) === -1 ? 'hier' : jourLong(d)))); }
      const liens = (l.liens || []).map(urlSure).filter(Boolean);
      const detail = [...(l.fait || []), ...(l.reste || []).map(t => `Reste : ${t}`)];
      blocs.push(el('article', { class: 'ac-histoire__ligne' }, el('h4', null, l.texte),
        el('div', { class: 'suivi' }, el('span', null, l.sujet), l.qui_nom ? el('span', null, prenom(l.qui_nom)) : null, d ? el('span', null, heure(d)) : null,
          liens.map((u, i) => el('a', { class: 'ac-ouvrir', href: u, target: '_blank', rel: 'noopener noreferrer' }, liens.length > 1 ? `Lien ${i + 1}` : 'Ouvrir'))),
        detail.length ? el('details', { class: 'depliant' }, el('summary', null, 'Le détail'), el('ul', { class: 'ac-puces' }, detail.map(t => el('li', null, t)))) : null));
    }
    vider(corps, blocs.length ? blocs : el('p', { class: 'ac-vide' }, 'Rien pour l’instant.'));
  } catch (e) { if (e.statut !== 401 && E.panneau === etat) vider(corps, el('p', { class: 'ac-vide' }, fr(e.message))); }
}

// ─── En ce moment ──────────────────────────────────────────────────────────
function blocMoment(travaux) {
  const ligne = t => {
    const a = t.qui === qui(), nom = prenom(t.nom) || 'Quelqu’un';
    const dort = t.etat !== 'actif';
    return el('li', { class: 'qui' }, el('span', { class: 'initiale', 'aria-hidden': 'true' }, nom.charAt(0).toUpperCase()), el('div', null, el('h3', null, t.titre),
      el('p', null, `${a ? 'Ton Claude' : `Le Claude de ${nom}`}, ${dort ? `sans nouvelles depuis ${moment(t.maj_le)}` : `depuis ${moment(t.depuis)}`}`),
      t.avancement && !dort ? el('p', { class: 'qui__avance' }, t.avancement) : null));
  };
  return bloc('En ce moment', '', travaux.length ? el('ul', { class: 'ac-groupe' }, travaux.slice(0, 6).map(ligne)) : el('p', { class: 'ac-vide' }, 'Aucun travail en cours.'));
}

// ─── Les dates ─────────────────────────────────────────────────────────────
function lesAudits() {
  const s = source('rendez_vous');
  if (!s || !s.disponible) return [];
  return (s.prochains || []).map(a => ({ d: date(a.debut), nom: a.nom || 'un client potentiel' })).filter(a => a.d && a.d > Date.now() - 36e5)
    .map(a => ({ jour: ymd(a.d), titre: `Audit avec ${a.nom}`, heure: heure(a.d), lien: typeof s.lien === 'string' && s.lien.startsWith('https://calendar.google.com/') ? s.lien : '' }));
}
function blocDates(dates, audits) {
  const toutes = [...dates, ...audits].sort((a, b) => a.jour.localeCompare(b.jour)).slice(0, 8);
  const texte = d => [el('span', null, d.titre, d.montant ? `, ${montant(d.montant)}` : ''), el('span', null, `${jourDate(d.jour, d.jusqua)}${d.heure ? `, ${d.heure}` : ''}`)];
  return bloc('Dates', lienBloc('Ajouter', ouvrirAjouterDate, 'ac-date-plus'), toutes.length ? el('ul', { class: 'ac-groupe ac-liste' }, toutes.map(d => el('li', null,
    d.sorte === 'date' ? el('button', { type: 'button', 'data-focus': `da-${d.id}`, onclick: () => ouvrirDate(d) }, texte(d))
      : d.lien ? el('a', { href: d.lien, target: '_blank', rel: 'noopener noreferrer' }, texte(d)) : el('div', null, texte(d)))))
    : el('p', { class: 'ac-vide' }, 'Aucune date dans les 45 prochains jours.'));
}
function ouvrirDate(d) {
  const lien = urlSure(d.lien), erreur = el('p', { class: 'erreur', role: 'alert' });
  const retirer = el('button', { class: `btn ${lien ? 'btn--discret' : 'btn--contour'}`, type: 'button' }, 'Retirer cette date');
  retirer.addEventListener('click', async () => {
    const liberer = occuper(retirer, 'Un instant…');
    try { await geste('accueil/date', { retirer: d.id }); fermerPanneau(true); toast('Date retirée, pour vous deux.'); }
    catch (e) { liberer(); if (e.statut !== 401) erreur.textContent = fr(e.message); }
  });
  ouvrirPanneau({ modifie: () => false, feuille: true }, d.titre, jourDate(d.jour, d.jusqua), [el('p', { class: 'feuille__texte' }, 'Vous la voyez tous les deux dans l’accueil, et vos Claude aussi.'), erreur],
    [retirer, lien ? el('a', { class: 'btn', href: lien, target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir le lien') : null].filter(Boolean));
}
function ouvrirAjouterDate() {
  const cle = nouvelleCle('da'), auj = ymd(new Date());
  const titre = champTexte('Quoi', { maxlength: 90, required: true, placeholder: 'Ex. : Rencontre avec Mobilo' });
  const jour = champDate('Le', '', { min: auj }), jusqua = champDate('Jusqu’au', '', { min: auj, facultatif: 'facultatif' });
  const lien = champTexte('Lien', { type: 'url', inputmode: 'url', placeholder: 'https://…', maxlength: 500 }, '', 'facultatif');
  panneauBase({
    titre: 'Ajouter une date', sousTitre: 'Une rencontre, une échéance, une période.', corps: [titre.boite, el('div', { class: 'deux' }, jour.boite, jusqua.boite), lien.boite],
    bouton: 'Ajouter', chemin: 'accueil/date', focus: () => titre.input, modifie: () => Boolean(titre.input.value.trim()),
    preparer: () => {
      if (!titre.input.value.trim()) throw new Invalide('Écris de quoi il s’agit.', titre.input);
      if (!jour.input.value) throw new Invalide('Choisis le jour.', jour.input);
      return { cle, titre: titre.input.value.trim(), jour: jour.input.value, jusqua: jusqua.input.value, lien: lien.input.value.trim() };
    },
    ecrire: geste, reussite: 'Date ajoutée, pour vous deux.'
  });
}

// ─── Qui mène quoi ─────────────────────────────────────────────────────────
function blocMene(m) {
  if (!m || !m.lignes) return [];
  return bloc('Qui mène quoi', lienBloc('Modifier', () => ouvrirMene(m), 'ac-mene'),
    el('ul', { class: 'ac-groupe ac-liste' }, m.lignes.filter(l => l.qui).map(l => el('li', null, el('div', null, el('span', null, l.nom), el('span', null, prenomSi(l)))))),
    m.propose ? el('p', { class: 'ac-pied' }, 'Une proposition tirée de vos derniers travaux. « Modifier » la confirme.') : null);
}
const prenomSi = l => (l.qui === TOUS || l.qui === CHACUN ? l.qui_nom : prenom(l.qui_nom));
function ouvrirMene(m) {
  const gens = [[qui(), prenom(E.accueil.nom) || qui()], ...(E.accueil.autres || []).map(a => [a.identifiant, prenom(a.nom)])].sort((a, b) => a[0].localeCompare(b[0]));
  const options = [...gens, [TOUS, 'Ensemble'], [CHACUN, 'Chacun sa liste'], ['', 'Personne pour l’instant']];
  const champs = m.lignes.map(l => ({ produit: l.produit, avant: l.qui, champ: liste(l.nom, options, l.qui) }));
  panneauBase({
    titre: 'Qui mène quoi', sousTitre: 'Un changement de l’autre dans ce que tu mènes est marqué « Touche ton travail ».',
    corps: [el('div', { class: 'deux' }, champs.map(c => c.champ.boite))], bouton: 'Enregistrer', chemin: 'accueil/mene',
    focus: () => champs[0].champ.input, modifie: () => champs.some(c => c.champ.input.value !== c.avant),
    preparer: () => ({ mene: Object.fromEntries(champs.map(c => [c.produit, c.champ.input.value])) }),
    ecrire: geste, reussite: 'C’est enregistré, pour vous deux.'
  });
}

document.addEventListener('uio:mots', () => { if (sessionActuelle()) chargerAccueil(); });     // un mot lu dans sa fenêtre
