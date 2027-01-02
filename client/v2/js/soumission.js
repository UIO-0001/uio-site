// La soumission en ligne : la carte « Soumissions » de la fiche d'un client (ses soumissions, leur statut, où en sont le
// dépôt et le travail, le geste suivant, et « ⋯ » pour les autres) et la feuille « Nouvelle soumission » (lignes, taxes,
// dépôt, validité, note, envoi par courriel, par Messages ou par lien copié). Le serveur (soumissions.py) écrit, envoie
// et suit ; le client décide sur agenceuio.ca/soumission/#<jeton>.
// Forfaits (forfaits.js) : un geste remplit la ligne principale et l'heure supplémentaire ; date et heure du
// travail (vérifiées dans l'agenda) ; dépôt au pourcentage des réglages ; contrat joint. Dépôt payé : le travail entre
// à l'horaire (reservations.py). « Dépôt reçu », « Changer la date » et « Annuler le travail » : travail.js.
import {
  el, vider, icone, carte, ouvrirFeuille, annoncer, argent, lireMontant, hex, attendre, copier, annoncerCopie,
  ouvrirLien, boutonOccupe, occupant, jourMois, point, quandHeure, jourSemaine, cleJour, maintenant,
  champ, segment, valeurSeg, erreurBloc, montrerErreur,
} from './ui.js';
import { lire, envoyer } from './api.js';
import { invalider } from './donnees.js';
import { etat } from './etat.js';
import { chargerForfaits, contratsDe, contratDuService, AUTRES_SERVICES, selecteurForfait, montantAvecTaxes, depotAuto, depotTexte, descriptionForfait, dureeTexte } from './forfaits.js';
import { travailTexte, conflitsTexte, lireLibre, confirmerTravail, changerDate, annulerTravail } from './travail.js';

const LIGNES_MAX = 20;
const NBSP = '\u00A0';
const ETATS = { envoyee: 'so', vue: 'nv', acceptee: 'ac', refusee: 're', annulee: 're', expiree: 'at' };
const ENVOIS = { courriel: 'par courriel', messages: 'par Messages', lien: 'lien copié' };

export const totaux = (lignes, taxes) => montantAvecTaxes(lignes.reduce((t, l) => t + l.total_cents, 0), taxes);

const totalLigne = (prix, qte) => Math.round(prix * qte + 1e-9);
const nombreQte = t => {
  const s = String(t || '').trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n >= 0.01 && n <= 9999 ? n : null;
};
const qteTexte = q => String(q).replace('.', ',');

// ─── Le fil de la fiche : les événements d'une soumission ──────────────────
export function evenementSoumission(e) {
  let ic = 'formulaire', ton = '', titre = '', detail = null;
  switch (e.sorte) {
    case 'soumission_envoyee':
      ton = 'so'; titre = `Soumission envoyée : ${argent(e.montant_cents)}`; detail = ENVOIS[e.envoi] || null; break;
    case 'soumission_vue':
      ic = 'check'; titre = 'Soumission vue par le client'; break;
    case 'soumission_acceptee':
      ic = 'check'; ton = 'ok'; titre = `Soumission acceptée : ${argent(e.montant_cents)}`;
      detail = [e.nom ? `Acceptée par ${e.nom}` : 'Confirmée par vous', e.depot_cents ? `dépôt de ${argent(e.depot_cents)}` : ''].filter(Boolean).join(', ');
      break;
    case 'soumission_refusee':
      ic = 'annuler'; titre = `Soumission refusée : ${argent(e.montant_cents)}`; detail = e.raison || null; break;
    case 'soumission_annulee':
      ic = 'annuler'; titre = e.motif === 'travail' ? 'Travail annulé' : 'Soumission annulée';
      detail = e.motif === 'depot' ? 'Dépôt non payé à temps' : null; break;
    default:
      return null;
  }
  return el('li', { class: 'ev' },
    el('span', { class: 'pt' + (ton ? ' ' + ton : ''), 'aria-hidden': 'true' }, icone(ic)),
    el('div', { class: 'ev__c' },
      el('div', { class: 'ev__l1' }, el('b', null, titre), el('time', { datetime: e.quand }, quandHeure(e.quand))),
      detail ? el('div', { class: 'ev__d' }, detail) : null));
}

// ─── La carte de la fiche ──────────────────────────────────────────────────
// demande : { date, heure } du travail demandé par le client (la soumission s'ouvre avec) ; equipe(hôte, date) ajoute la
// ligne « Équipe » d'un travail à l'horaire, quand la carte « Demande » ne la montre pas déjà.
export function carteSoumissions(r, recharger, { demande = null, equipe = null } = {}) {
  const c = r.client;
  const corps = el('div', { class: 'so-corps' });
  const section = carte('Soumissions', { id: 'f-soumissions' }, corps);
  const dessiner = d => {
    const liste = d.soumissions || [];
    // La date demandée, tant qu'aucune soumission n'y répond déjà
    const auj = cleJour(maintenant());
    const libre = demande && demande.date >= auj && !liste.some(s => s.confirmee && s.travail && s.travail.date >= auj) ? demande : null;
    const nouvelle = e => occupant(e.currentTarget, () => nouvelleSoumission({ personne: c, donnees: d, apres: recharger, travail: libre }));
    const bouton = el('button', { type: 'button', class: 'bt', dataset: { garde: 'so' }, on: { click: nouvelle } },
      icone('formulaire'), 'Nouvelle soumission');
    vider(corps,
      liste.map(s => ligneSoumission(s, c, { recharger, equipe, voulue: libre })),
      el('div', { class: 'bloc' }, el('div', { class: 'boutons' }, bouton)));
    section.hidden = false;
    // Le dépôt ou la date d'une soumission est la suite : « Envoyer une demande de paiement » de la fiche cède le geste principal
    if (corps.querySelector('.so-ligne .bt.p')) {
      const grille = section.closest('.f-grille');
      const dp = grille && grille.querySelector('[data-garde="dp"].p');
      if (dp) dp.classList.remove('p');
    }
  };
  const charger = async () => {
    // Des lignes grises à la place du texte, comme les autres cartes (Doherty) ; le texte reste pour les lecteurs d'écran
    const attente = el('div', { class: 'squelette', 'aria-busy': 'true' }, el('i'), el('i'),
      el('span', { class: 'sr', role: 'status' }, 'Chargement des soumissions…'));
    vider(corps, attente);
    try {
      dessiner(await lire('/portal/espace/soumissions?id=' + encodeURIComponent(c.id)));
    } catch (e) {
      const refaire = el('button', { type: 'button', class: 'bt', on: { click: charger } }, 'Réessayer');
      vider(corps, el('div', { class: 'bloc' },
        el('p', { role: 'alert' }, 'Impossible de charger les soumissions.'), refaire));
    }
  };
  charger();
  return section;
}

const ouverte = s => s.etat === 'envoyee' || s.etat === 'vue';
const depotPaye = s => !!s.depot && s.depot.etat === 'paye';
// Acceptée et payée (ou sans dépôt), mais partie sans date : le travail ne peut pas entrer à l'horaire
const sansDate = s => s.etat === 'acceptee' && !s.travail && (!s.depot_cents || depotPaye(s));

// Ce qu'il faut savoir d'une soumission, une ligne par fait : son envoi, sa réponse, le travail, le dépôt
function faits(s) {
  const f = [];
  const ouvre = ouverte(s), acceptee = s.etat === 'acceptee', annulee = s.etat === 'annulee';
  f.push(`${s.envoi === 'lien' ? 'Lien copié' : ['Envoyée', ENVOIS[s.envoi]].filter(Boolean).join(' ')} le ${jourMois(s.quand)}`
    + (ouvre || s.etat === 'expiree' ? `, valide jusqu’au ${jourMois(s.validite + 'T12:00:00-05:00')}` : ''));
  if (s.etat === 'vue') f.push(`Vue le ${jourMois(s.vue_le)}`);
  if (acceptee) f.push(s.accepte_nom ? [`Acceptée le ${jourMois(s.decide_le)} par `, el('b', null, s.accepte_nom)] : `Confirmée par vous le ${jourMois(s.decide_le)}`);
  if (s.etat === 'refusee') f.push(`Refusée le ${jourMois(s.decide_le)}` + (s.raison ? ` : ${s.raison}` : ''));
  if (annulee) f.push(`${s.motif === 'travail' ? 'Travail annulé' : 'Annulée'} le ${jourMois(s.decide_le)}` + (s.motif === 'depot' ? ' : dépôt non payé à temps' : ''));
  if (s.travail && s.travail.date) f.push(['Travail' + NBSP + ': ', el('b', null, travailTexte(s.travail))]);
  if (depotPaye(s)) f.push(`Dépôt reçu : ${argent(s.depot.montant_cents)}` + (annulee ? ', noté dans Paiements' : ''));
  else if (s.depot_cents && (ouvre || acceptee)) {
    const dp = s.depot && s.depot.etat;
    f.push(`${ouvre ? 'Dépôt à l’acceptation' : dp === 'attente' ? 'Dépôt en cours de paiement' : dp ? 'Dépôt demandé' : 'Dépôt à recevoir'} : ${argent(s.depot_cents)}`);
    if (s.limite) f.push(`Sans dépôt, le travail s’annule le ${jourSemaine(s.limite, true)}`);
  }
  if (s.contrat && s.contrat.nom && (ouvre || acceptee)) f.push(`Contrat joint : ${s.contrat.categorie || s.contrat.nom}`);
  if (ouvre && (s.relances || []).length) f.push(`Relancée le ${s.relances.map(x => jourMois(x)).join(' et le ')}`);
  return f.map(x => el('p', { class: 'paie-d' }, x));
}

function ligneSoumission(s, c, { recharger, equipe, voulue = null }) {
  const peut = s.peut || {}, recus = s.recus || [], geste = { soumission: s, personne: c, apres: recharger, voulue: s.travail ? null : voulue };
  const bouton = (libelle, ic, fn, principal = false) => el('button', { type: 'button', class: 'bt' + (principal ? ' p' : ''), on: { click: fn } }, icone(ic), libelle);
  const relancer = async e => {
    const b = e.currentTarget;
    boutonOccupe(b, true);
    try {
      const x = await envoyer('/portal/espace/soumission/relancer', { id: s.id, cle: hex(8) });
      invalider();
      if (x.sms_url) { ouvrirLien(x.sms_url); annoncer('Relance prête dans Messages.'); } else annoncer('Relance envoyée par courriel.');
      recharger();
    } catch (x) { annoncer(x.message, { erreur: true }); } finally { boutonOccupe(b, false); }
  };
  // Un seul geste principal : la date qui manque, le dépôt arrivé, ou la demande de dépôt
  const manque = sansDate(s) && peut.deplacer;
  const boutons = [
    manque ? bouton('Ajouter la date du travail', 'agenda', () => changerDate(geste), true) : null,
    peut.demander_depot ? bouton('Demander le dépôt', 'argent', () => demanderDepot(geste), !recus.length) : null,
    peut.confirmer ? bouton(s.depot_cents ? 'Dépôt reçu' : 'Confirmer le travail', 'check', () => confirmerTravail(geste), recus.length > 0) : null,
    peut.relancer ? bouton('Relancer', 'envoyer', relancer) : null].filter(Boolean);
  const arrive = !recus.length ? null : el('div', { class: 'so-avert' }, el('p', null,
    recus.length > 1 ? 'Des paiements de ce client sont arrivés. Si l’un d’eux est le dépôt, touchez « Dépôt reçu ».'
      : point(`Un paiement de ${argent(recus[0].montant_cents)} est arrivé le ${jourMois(recus[0].quand)}`) + ' Si c’est le dépôt, touchez « Dépôt reçu ».'));
  const plus = el('button', {
    type: 'button', class: 'bt ic', 'aria-label': `Autres actions, soumission de ${argent(s.total_cents)}`, title: 'Autres actions', 'aria-haspopup': 'dialog',
    on: { click: () => menuSoumission(geste) },
  }, icone('plus'));
  const aVenir = s.confirmee && s.travail && s.travail.date >= cleJour(maintenant());
  const bloc = el('div', { class: 'bloc so-ligne' },
    el('div', { class: 'so-tete' }, el('div', { class: 'paie-montant num' }, argent(s.total_cents)), plus),
    el('div', { class: 'paie-l' }, el('span', { class: 'st ' + (ETATS[s.etat] || 'at') }, s.libelle),
      aVenir ? el('span', { class: 'st ac' }, 'À l’horaire') : null),
    faits(s), arrive, boutons.length ? el('div', { class: 'boutons' }, boutons) : null);
  if (s.confirmee && s.travail && equipe) equipe(bloc, s.travail.date);
  return bloc;
}

// « ⋯ » d'une soumission : le lien, la date, annuler
function menuSoumission(geste) {
  const { soumission: s, personne: c, apres } = geste, peut = s.peut || {};
  // Démonstration seulement : ce que fait le client sur sa page, ou ce qui arrive quand il ne paie pas à temps
  const demo = (chemin, message) => async () => {
    try { await envoyer('/portal/espace/soumission/' + chemin, { id: s.id }); invalider(); annoncer(message); apres(); } catch (x) { annoncer(x.message, { erreur: true }); }
  };
  const attendu = etat.demo && peut.annuler && !s.confirmee;
  const gestes = [
    ['Copier le lien', async () => annoncerCopie(await copier(s.lien), 'Lien copié.')],
    peut.deplacer ? [s.travail ? 'Changer la date' : 'Ajouter la date du travail', () => changerDate(geste)] : null,
    peut.annuler ? [s.etat === 'acceptee' && s.travail ? 'Annuler le travail' : 'Annuler la soumission', () => annulerTravail(geste), 'danger'] : null,
    attendu && !depotPaye(s) ? ['Démonstration : le client accepte et paie le dépôt', demo('demo-client', 'Démonstration : le client a accepté et payé le dépôt.')] : null,
    attendu && s.limite ? ['Démonstration : le dépôt n’est pas payé à temps', demo('demo-sans-depot', 'Démonstration : le dépôt n’a pas été payé à temps.')] : null].filter(Boolean);
  ouvrirFeuille({
    titre: 'Soumission', sous: `${c.nom}, ${argent(s.total_cents)}`, focusChamp: false,
    construire(corps, f) {
      corps.append(el('div', { class: 'rangee-bt' }, gestes.map(([libelle, fn, danger]) => el('button', {
        type: 'button', class: 'bt plein' + (danger ? ' danger' : ''), on: { click: () => { f.fermer(); fn(); } } }, libelle))));
    },
  });
}

// ─── Demander le dépôt (soumission acceptée, aucune demande encore) ────────
function demanderDepot({ soumission, personne, apres }) {
  let fait = false;
  ouvrirFeuille({
    titre: 'Demander le dépôt', sous: `${personne.nom}, ${argent(soumission.depot_cents)}`, focusChamp: false, fermer: 'Annuler',
    apres: () => { if (fait && apres) apres(); },
    construire(corps, f) {
      const err = erreurBloc();
      const zone = el('div', { class: 'rangee-bt' });
      const bouton = el('button', { type: 'button', class: 'bt p plein', on: { click: async e => {
        const b = e.currentTarget;                       // après un « await », e.currentTarget est vide
        boutonOccupe(b, true);
        try {
          const r = await envoyer('/portal/espace/soumission/depot', { id: soumission.id, cle: hex(8) });
          invalider();
          fait = true;
          vider(zone);
          f.titre('Dépôt demandé');
          f.fait();
          const suite = [];
          if (r.courriel) {
            suite.push(el('button', { type: 'button', class: 'bt plein', on: { click: async x => {
              const bc = x.currentTarget;
              boutonOccupe(bc, true);
              try {
                const env = await envoyer('/portal/espace/fusion/paiement/courriel', { id: r.demande.id, courriel: r.courriel, cle: hex(8) });
                annoncer(`Demande envoyée par courriel à ${env.a}.`);
              } catch (z) { montrerErreur(err, z.message); } finally { boutonOccupe(bc, false); }
            } } }, icone('courriel'), 'Envoyer par courriel'));
          }
          if (r.sms_url) suite.push(el('a', { class: 'bt plein', href: r.sms_url }, icone('sms'), 'Ouvrir dans Messages'));
          suite.push(el('button', { type: 'button', class: 'bt plein', on: { click: async () => annoncerCopie(await copier(r.lien), 'Lien copié.') } }, icone('lien'), 'Copier le lien'));
          vider(corps, el('div', { class: 'fait', role: 'status' }, icone('check'), el('div', null, el('b', null, 'Demande de dépôt créée.'), el('span', null, `${argent(r.demande.montant_cents)}. Aucun message n’est parti.`))),
            err, el('div', { class: 'rangee-bt' }, ...suite));
        } catch (x) { montrerErreur(err, x.message); } finally { boutonOccupe(b, false); }
      } } }, icone('argent'), 'Créer la demande de dépôt');
      zone.append(bouton);
      corps.append(el('p', null, 'Rien n’est envoyé au client : vous l’envoyez ensuite.'), err, zone);
    },
  });
}

// ─── Préparer la soumission depuis un rendez-vous de l'agenda ─────────────
// travail : { date, heure, duree, evenement, forfait } ; la feuille s'ouvre déjà remplie.
export async function preparerSoumission({ personneId, travail = null, apres = null }) {
  try {
    const [r, d] = await Promise.all([
      lire('/portal/espace/client?id=' + encodeURIComponent(personneId)),
      lire('/portal/espace/soumissions?id=' + encodeURIComponent(personneId)),
    ]);
    await nouvelleSoumission({ personne: r.client, donnees: d, apres, travail });
  } catch (x) {
    annoncer(x.message, { erreur: true });
  }
}

const DUREES_T = [30, 60, 90, 120, 150, 180, 240, 300, 360, 480, 600, 720];
const sansDollar = c => argent(c).replace(/\s\$$/, '');

// ─── La feuille « Nouvelle soumission » ────────────────────────────────────
async function nouvelleSoumission({ personne, donnees, apres, travail = null }) {
  const reg = donnees.reglages || {};
  const peut = donnees.peut || {};
  const cle = hex(8);
  let fait = false;
  let fo = null;                               // forfaits, dépôt %, taxes, contrat
  try { fo = await chargerForfaits(true); } catch (e) { fo = null; }
  const pct = fo && fo.depot_pourcent > 0 ? fo.depot_pourcent : 0;
  const taxesDefaut = fo && fo.source && fo.source !== 'aucun' && fo.taxes ? fo.taxes : (reg.taxes || 'aucune');
  // Le client, sous le titre : le numéro ne se coupe jamais
  const qui = [personne.nom, personne.tel || personne.courriel].filter(Boolean)
    .flatMap((x, i) => (i ? [', ', el('span', { class: 'nw' }, x)] : [x]));
  ouvrirFeuille({
    titre: 'Nouvelle soumission', sous: qui, fermer: 'Annuler', focusChamp: false,
    apres: () => { if (fait && apres) apres(); },
    construire(corps, f) {
      const rangees = el('div', { class: 'so-lignes' });
      const lignes = [];                         // { description, qte, prix, total, noeud }
      const err = erreurBloc();
      const aide = el('p', { class: 'aide-champ', id: 'so-lignes-aide', 'aria-live': 'polite' });
      const grille = el('dl', { class: 'so-totaux' });  // dl > div > dt/dd (un seul niveau de div : HTML et lecteurs d'écran)
      const choixTaxes = segment('so-taxes', [['aucune', 'Aucune'], ['en_sus', 'En sus'], ['incluses', 'Incluses']], taxesDefaut, 'Taxes');
      // Le travail : date, heure, durée (prérempli depuis un rendez-vous de l'agenda) et ses conflits
      let evenement = (travail && travail.evenement) || '';
      let libre = false;                                       // « Service sur mesure » : son titre et son prix, sous le choix du forfait
      let forfaitChoisi = null, dureeMain = false;             // dureeMain : le patron a changé « Durée prévue » lui-même
      const tDate = el('input', { class: 'entree', id: 'so-t-date', type: 'date', value: (travail && travail.date) || '', min: cleJour(maintenant()) });
      const tHeure = el('input', { class: 'entree', id: 'so-t-heure', type: 'time', step: '900', value: (travail && travail.heure) || '' });
      const dureeInit = Number((travail && travail.duree) || 60);
      const tDuree = el('select', { class: 'entree', id: 'so-t-duree' });
      const optionsDuree = v => {
        const liste = DUREES_T.includes(v) ? DUREES_T : [...DUREES_T, v].sort((a, b) => a - b);
        vider(tDuree, liste.map(x => el('option', { value: String(x), selected: x === v }, dureeTexte(x))));
      };
      optionsDuree(dureeInit);
      const avert = el('p', { class: 'so-avert', role: 'status', hidden: true });
      const lie = el('p', { class: 'aide-champ', hidden: !evenement }, 'Lié au rendez-vous de votre agenda : il sera marqué « Réservé » quand le dépôt sera payé.');
      let noLibre = 0;
      const verifierAgenda = attendre(async () => {
        const n = ++noLibre;
        if (evenement || !tDate.value || !tHeure.value) { avert.hidden = true; return; }
        const r = await lireLibre(tDate.value, tHeure.value, Number(tDuree.value));
        if (n !== noLibre) return;
        const texte = r && !r.libre ? conflitsTexte(r.conflits) : '';
        avert.textContent = texte;
        avert.hidden = !texte;
      }, 300);
      const changerTravail = () => {
        if (evenement) { evenement = ''; lie.hidden = true; }
        verifierAgenda();
      };
      for (const x of [tDate, tHeure]) x.addEventListener('change', changerTravail);
      tDuree.addEventListener('change', () => { dureeMain = true; verifierAgenda(); });
      tDate.setAttribute('aria-label', 'Jour du travail');
      tHeure.setAttribute('aria-label', 'Heure du travail');
      const blocTravail = el('fieldset', { class: 'champ so-travail' }, el('legend', { class: 'lb' }, 'Date du travail'),
        el('div', { class: 'so-quand' }, tDate, tHeure),
        lie, avert);
      const champDuree = champ('so-t-duree', 'Durée prévue', tDuree);
      // Un seul contrat : joint, sauf si le patron décoche. Un par service : celui du forfait, et le patron voit lequel part.
      const contrats = contratsDe(fo), parService = contrats.some(c => c.categorie);
      const joindre = contrats.length && !parService ? el('input', { type: 'checkbox', role: 'switch', id: 'so-contrat', checked: true }) : null;
      const blocContrat = joindre ? el('label', { class: 'inter', for: 'so-contrat' },
        el('span', null, el('b', null, 'Joindre le contrat'), el('small', null, `${contrats[0].nom}. Le client l’accepte avant d’accepter la soumission.`)), joindre) : null;
      const A_CHOISIR = '?';
      let contratMain = false;                                  // le patron a choisi le contrat lui-même
      const choixContrat = parService ? el('select', { class: 'entree', id: 'so-contrat', 'aria-describedby': 'so-contrat-aide' },
        el('option', { value: A_CHOISIR, selected: true }, 'Choisir'),
        contrats.map(c => el('option', { value: c.id }, c.categorie || AUTRES_SERVICES)),
        el('option', { value: '' }, 'Aucun contrat')) : null;
      const aideContrat = el('p', { class: 'aide-champ', id: 'so-contrat-aide', 'aria-live': 'polite' });
      const champContrat = choixContrat ? champ('so-contrat', 'Contrat joint', choixContrat, aideContrat) : null;
      const direContrat = (service = '') => {
        const c = contrats.find(x => x.id === choixContrat.value);
        aideContrat.textContent = c ? c.nom : choixContrat.value === A_CHOISIR ? (service ? `Aucun contrat pour « ${service} » dans vos paramètres : choisissez.` : 'Choisissez un forfait, ou le contrat du service.')
          : 'La soumission part sans contrat.';
      };
      const suivreContrat = f0 => {
        if (!choixContrat || (!f0 && contratMain)) return;      // prix sur mesure : le contrat choisi par le patron reste
        contratMain = false;
        const c = f0 && contratDuService(contrats, f0.categorie);
        choixContrat.value = c ? c.id : A_CHOISIR;
        direContrat(f0 ? f0.categorie : '');
      };
      const contratChoisi = () => (choixContrat ? (choixContrat.value === A_CHOISIR ? '' : choixContrat.value) : joindre && joindre.checked ? contrats[0].id : '');
      // Des taxes sans numéros de TPS et de TVQ : le seul rappel de la feuille
      const aideNumeros = !reg.no_tps || !reg.no_tvq
        ? el('p', { class: 'aide-champ', hidden: true }, 'Ajoutez vos numéros de TPS et de TVQ dans ', el('a', { href: '#parametres/taxes', on: { click: () => { sessionStorage.setItem('fusion.cible', 'pa-no-tps'); f.fermer(); } } }, 'Paramètres'), '.')
        : null;
      let depotSuit = pct > 0;                                  // le dépôt suit le pourcentage, tant que le patron ne l'écrit pas
      const depot = el('input', { class: 'entree', id: 'so-depot', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', 'aria-describedby': peut.depot ? null : 'so-depot-aide' });
      const validite = el('input', { class: 'entree', id: 'so-validite', type: 'date', value: reg.validite || '' });
      const note = el('textarea', { class: 'entree', id: 'so-note', rows: '3', maxlength: '500' });
      const canaux = [['courriel', 'Courriel'], ...(peut.messages ? [['messages', 'Texto']] : []), ['lien', 'Lien']];
      const choixEnvoi = segment('so-envoi', canaux, personne.courriel ? 'courriel' : (peut.messages ? 'messages' : 'lien'), 'Envoi');
      const courriel = el('input', { class: 'entree', id: 'so-courriel', type: 'email', inputmode: 'email', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', maxlength: '254', value: personne.courriel || '', placeholder: 'client@exemple.ca' });
      const champCourriel = champ('so-courriel', 'Courriel du client', courriel);
      // Courriel : l'objet se lit d'un coup d'œil ; le courriel entier s'ouvre au besoin
      const sujet = el('div', { class: 'ac-sujet' });
      const cadre = el('div', { class: 'ac-cadre' });
      const apercu = el('div', { class: 'apercu-courriel', hidden: true }, sujet,
        el('details', { class: 'ac-voir' }, el('summary', null, 'Voir le courriel', icone('chev')), cadre));
      const zoneBouton = el('div', { class: 'rangee-bt pied-colle' }, err);

      const lireDepot = () => { const v = depot.value.trim(); return v ? lireMontant(v) : 0; };
      // Une ligne facultative (l'heure supplémentaire d'un forfait) à 0 n'est pas envoyée
      const aZero = l => l.optionnel && !(Number(String(l.qte.value || '').replace(',', '.')) > 0);
      const lignesValides = () => lignes.filter(l => !aZero(l)).map(l => ({ description: l.description.value.trim(), quantite: nombreQte(l.qte.value), prix_cents: l.prix.value.trim() === '' ? null : lireMontant(l.prix.value) }));
      const calcul = () => {
        const v = lignesValides().filter(l => l.description || l.prix_cents !== null).map(l => ({ ...l, total_cents: l.quantite !== null && l.prix_cents !== null ? totalLigne(l.prix_cents, l.quantite) : 0 }));
        return { lignes: v, ...totaux(v, valeurSeg(corps, 'so-taxes') || 'aucune') };
      };

      const dessinerTotaux = () => {
        const t = calcul();
        const taxes = valeurSeg(corps, 'so-taxes');
        if (pct) plus.querySelector('label[for="so-depot"]').textContent = `Dépôt (${depotTexte({ ...fo, taxes })})`;
        if (aideNumeros) aideNumeros.hidden = taxes === 'aucune';
        if (depotSuit) { const d0 = depotAuto(t, fo); depot.value = d0 >= 100 ? sansDollar(d0) : ''; }
        const d = lireDepot();
        vider(grille,
          el('div', { class: 'so-total' }, el('dt', null, 'Total'), el('dd', { class: 'num' }, argent(t.total_cents))),
          el('div', { class: 'so-detail' }, el('dt', { class: 'sr' }, 'Taxes'), el('dd', { class: 'num' }, taxes === 'aucune' ? 'Aucune taxe'
            : `${argent(t.sous_total_cents)} + TPS ${argent(t.tps_cents)} + TVQ ${argent(t.tvq_cents)}`)),
          d ? el('div', { class: 'so-detail so-depot-l' }, el('dt', null, `Dépôt à l’acceptation${depotSuit ? ` (${depotTexte({ ...fo, taxes })})` : ''}`), el('dd', { class: 'num' }, argent(d))) : null);
        for (const l of lignes) {
          const v = l.qte.value.trim() && l.prix.value.trim() ? nombreQte(l.qte.value) : null;
          const p = l.prix.value.trim() ? lireMontant(l.prix.value) : null;
          l.total.textContent = v !== null && p !== null ? argent(totalLigne(p, v)) : '';
        }
      };

      const corpsServeur = () => {
        const v = lignesValides();
        return {
          id: personne.id, lignes: v.map(l => ({ description: l.description, quantite: l.quantite === null ? 0 : l.quantite, prix_cents: l.prix_cents === null ? -1 : l.prix_cents })),
          taxes: valeurSeg(corps, 'so-taxes') || 'aucune', depot_cents: lireDepot() || 0, validite: validite.value, note: note.value.trim(),
          envoi: valeurSeg(corps, 'so-envoi'), courriel: courriel.value.trim(), langue: personne.langue === 'en' ? 'en' : 'fr',
          forfait: forfaitChoisi ? forfaitChoisi.id : undefined,
          travail_date: tDate.value || undefined, travail_heure: tDate.value ? tHeure.value : undefined,
          duree: tDate.value ? Number(tDuree.value) : undefined, evenement: evenement || undefined,
          contrat: contratChoisi(), joindre_contrat: !!contratChoisi(),
        };
      };
      let fautif = null;                                 // le champ en cause : le curseur y va
      const verifier = () => {
        const dire = (champ, message) => { fautif = champ || null; return message; };
        const v = lignesValides(), rangs = lignes.filter(l => !aZero(l));
        const ligne = (test, quoi) => { const i = v.findIndex(test); return i < 0 ? null : rangs[i][quoi]; };
        const sansNom = ligne(l => !l.description, 'description');
        if (selecteur && !libre && !plus.open && (!v.length || sansNom)) return dire(selecteur.bouton, 'Choisissez un forfait.');     // les lignes sont repliées
        if (!v.length || sansNom) return dire(sansNom, libre ? 'Écrivez le titre du service.' : 'Ajoutez une description à chaque ligne.');
        const qte = ligne(l => l.quantite === null, 'qte');
        if (qte) return dire(qte, 'La quantité doit être entre 0,01 et 9 999.');
        const prix = ligne(l => l.prix_cents === null || l.prix_cents < 0, 'prix');
        if (prix) return dire(prix, 'Indiquez un prix par ligne, avec deux décimales au maximum. Séparez les milliers par un espace.');
        const t = calcul();
        if (t.total_cents < 100) return dire(rangs[0].prix, 'Le total doit être d’au moins 1,00 $.');
        const d = lireDepot();
        if (d === null || (d && (d < 100 || d > t.total_cents))) return dire(depot, 'Le dépôt doit être d’au moins 1,00 $ et ne peut dépasser le total.');
        if (!validite.value) return dire(validite, 'Choisissez la date de validité.');
        if (tDate.value && !tHeure.value) return dire(tHeure, 'Choisissez l’heure du travail.');
        if (tHeure.value && !tDate.value) return dire(tDate, 'Choisissez le jour du travail.');
        if (choixContrat && choixContrat.value === A_CHOISIR) return dire(choixContrat, 'Choisissez le contrat à joindre.');
        if (valeurSeg(corps, 'so-envoi') === 'courriel' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(courriel.value.trim())) return dire(courriel, 'Écrivez le courriel du client.');
        return '';
      };

      // Aperçu du courriel : dessiné par l'app avec ce que le serveur renvoie (aucun HTML injecté)
      let no = 0;
      const dessinerCourriel = x => {
        if (!x) { vider(cadre); return; }
        const tete = el('div', { class: 'ac-tete' }, x.commerce);
        tete.style.background = x.couleur;
        const bt = el('span', { class: 'ac-bouton' }, x.bouton);
        bt.style.background = x.couleur;
        vider(cadre, el('div', { class: 'ac-page' }, tete, el('div', { class: 'ac-corps' },
          el('p', null, x.bonjour), el('p', null, x.intro),
          el('div', { class: 'so-ap-lignes' }, x.lignes.map(l => el('div', { class: 'so-ap-l' },
            el('span', null, l.description, el('small', null, `${qteTexte(l.quantite)} × ${argent(l.prix_cents)}`)), el('b', { class: 'num' }, argent(l.total_cents))))),
          el('div', { class: 'so-ap-t' },
            el('div', null, el('span', null, 'Sous-total'), el('span', { class: 'num' }, argent(x.sous_total_cents))),
            x.taxes !== 'aucune' ? el('div', null, el('span', null, 'TPS (5 %)'), el('span', { class: 'num' }, argent(x.tps_cents))) : null,
            x.taxes !== 'aucune' ? el('div', null, el('span', null, 'TVQ (9,975 %)'), el('span', { class: 'num' }, argent(x.tvq_cents))) : null,
            el('div', { class: 'so-ap-g' }, el('span', null, 'Total'), el('span', { class: 'num' }, argent(x.total_cents)))),
          x.note ? el('p', { class: 'ac-petit' }, x.note) : null,
          x.travail ? el('p', null, el('b', null, x.travail)) : null,
          el('p', { class: 'ac-petit' }, x.valide, x.depot ? el('br') : null, x.depot || ''),
          x.contrat ? el('p', { class: 'ac-petit' }, x.contrat) : null,
          el('div', { class: 'ac-centre' }, bt, el('div', { class: 'ac-petit' }, x.lien_note)),
          x.numeros ? el('p', { class: 'ac-petit' }, x.numeros) : null,
          el('p', { class: 'ac-question' }, x.question), el('p', null, x.merci, el('br'), el('b', null, x.signature)))));
      };
      const majApercu = attendre(async () => {
        const n = ++no;
        if (valeurSeg(corps, 'so-envoi') !== 'courriel') return;
        const probleme = verifier();
        if (probleme && probleme !== 'Écrivez le courriel du client.') {
          sujet.textContent = fautif === choixContrat && choixContrat ? 'Choisissez le contrat pour voir le courriel.' : 'Complétez les lignes pour voir le courriel.';
          dessinerCourriel(null);
          return;
        }
        try {
          const r = await envoyer('/portal/espace/soumission/apercu', { ...corpsServeur(), courriel: courriel.value.trim() || personne.courriel || 'apercu@exemple.ca' });
          if (n !== no) return;
          sujet.textContent = 'Objet : ' + r.sujet;
          dessinerCourriel(r.parties);
          montrerErreur(err, '');
        } catch (e) {
          if (n !== no) return;
          sujet.textContent = 'Aperçu indisponible.';
          dessinerCourriel(null);
          montrerErreur(err, e.message);
        }
      }, 400);

      // La durée prévue : celle du forfait et ses heures supplémentaires. L'heure de fin de l'équipe la suit.
      const suivreDuree = () => {
        if (dureeMain || !forfaitChoisi || !forfaitChoisi.duree_min) return;
        const sup = ligneSup(), heures = sup ? Math.max(0, Number(sup.qte.value.replace(',', '.')) || 0) : 0;
        const v = Math.min(720, forfaitChoisi.duree_min + Math.round(heures * 4) * 15);
        if (v === Number(tDuree.value)) return;
        optionsDuree(v);
        verifierAgenda();
      };
      const maj = () => { suivreDuree(); dessinerTotaux(); majApercu(); };

      // Une ligne : description, quantité, prix, total, retirer
      const ajouterLigne = (valeurs = {}) => {
        if (lignes.length >= LIGNES_MAX) { aide.textContent = `Une soumission a ${LIGNES_MAX} lignes au plus.`; return; }
        const i = lignes.length + 1;
        const description = el('input', { class: 'entree', id: `so-d${i}-${hex(2)}`, maxlength: '120', autocomplete: 'off', value: valeurs.description || '', 'aria-label': 'Description de la ligne' });
        const qte = el('input', { class: 'entree', inputmode: 'decimal', autocomplete: 'off', value: valeurs.quantite || '1', 'aria-label': valeurs.optionnel ? 'Quantité d’heures supplémentaires' : 'Quantité' });
        const prix = el('input', { class: 'entree', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', value: valeurs.prix || '', 'aria-label': 'Prix unitaire' });
        const total = el('span', { class: 'so-l-total num', 'aria-live': 'polite' });
        const retirer = el('button', { type: 'button', class: 'bt q so-retirer', 'aria-label': 'Retirer cette ligne' }, icone('annuler'));
        const noeud = el('div', { class: 'so-ligne-f', role: 'group', 'aria-label': `Ligne ${i}` },
          el('div', { class: 'so-d' }, el('span', { class: 'lb' }, 'Description'), description),
          el('div', { class: 'so-q' }, el('span', { class: 'lb' }, 'Quantité'), qte),
          el('div', { class: 'so-p' }, el('span', { class: 'lb' }, 'Prix'), el('div', { class: 'montant-entree' }, prix, el('span', { 'aria-hidden': 'true' }, '$'))),
          el('div', { class: 'so-t' }, el('span', { class: 'lb' }, 'Total'), total), retirer);
        const rec = { description, qte, prix, total, noeud, optionnel: !!valeurs.optionnel };
        lignes.push(rec);
        rangees.append(noeud);
        for (const x of [description, qte, prix]) x.addEventListener('input', maj);
        if (rec.optionnel) qte.addEventListener('input', () => selecteur.montrerHeures(Number(qte.value.replace(',', '.'))));
        prix.addEventListener('blur', () => { const c = lireMontant(prix.value); if (c !== null && prix.value.trim()) prix.value = argent(c).replace(/ \$$/, ''); });
        retirer.addEventListener('click', () => {
          if (lignes.length < 2) return;
          retirerLigne(rec);
          if (rec.optionnel) selecteur.montrerHeures(0);
          maj();
        });
        aide.textContent = '';
        majLignes();
        return rec;
      };
      const retirerLigne = rec => {
        lignes.splice(lignes.indexOf(rec), 1);
        rec.noeud.remove();
        majLignes();
      };
      const majLignes = () => {
        for (const l of lignes) l.noeud.querySelector('.so-retirer').hidden = lignes.length < 2;
        for (const l of lignes) {
          l.noeud.querySelector('.so-d .lb').textContent = libre ? 'Titre' : 'Description';
          l.description.setAttribute('aria-label', libre ? 'Titre du service' : 'Description de la ligne');
        }
        aideSup.hidden = !lignes.some(l => l.optionnel);
      };
      const aideSup = el('p', { class: 'aide-champ', hidden: true }, 'L’heure supplémentaire n’apparaît sur la soumission que si sa quantité dépasse 0.');

      // Les forfaits : un geste remplit la ligne principale (et l'heure supplémentaire, dont la quantité suit le pas − / +)
      // Service sur mesure : les lignes et la durée sortent de « Plus d'options », sous les yeux
      const placerLignes = oui => {
        if (libre === oui) return;
        libre = oui;
        if (oui) { selecteur.noeud.after(blocLignes); blocTravail.after(champDuree); } else plus.querySelector('.so-plus-c').prepend(blocLignes, champDuree);
        blocLignes.querySelector('.lb').textContent = oui ? 'Votre service' : 'Lignes de la soumission';
        if (!oui && lignes.filter(l => !l.optionnel).length > 1) plus.open = true;      // ses autres lignes restent : elles se voient
        majLignes();
      };
      const ligneSup = () => lignes.find(l => l.optionnel);
      const choisirForfait = ({ forfait, heures }, choisi) => {
        if (choisi) {
          const avant = forfaitChoisi;
          forfaitChoisi = forfait;
          placerLignes(!forfait);
          dureeMain = false;
          suivreContrat(forfait);
          const principale = lignes.find(l => !l.optionnel) || ajouterLigne();
          if (!forfait) {                                // le titre et le prix du forfait quitté ne restent pas ; ce que le patron a écrit, oui
            if (avant && principale.description.value === descriptionForfait(avant)) principale.description.value = '';
            if (avant && principale.prix.value === sansDollar(avant.prix_cents)) principale.prix.value = '';
            if (ligneSup()) retirerLigne(ligneSup());
            if (avant) optionsDuree(dureeInit);           // la durée du forfait quitté non plus
            maj();
            verifierAgenda();
            principale.description.focus();
            return;
          }
          principale.description.value = descriptionForfait(forfait);
          principale.qte.value = '1';
          principale.prix.value = sansDollar(forfait.prix_cents);
        }
        let sup = ligneSup();
        if (sup && !forfait.heure_sup_cents) retirerLigne(sup);
        else if (!sup && forfait.heure_sup_cents) sup = ajouterLigne({ description: 'Heure supplémentaire', prix: sansDollar(forfait.heure_sup_cents), optionnel: true });
        if (sup && forfait.heure_sup_cents) {
          sup.qte.value = String(heures);
          if (choisi) sup.prix.value = sansDollar(forfait.heure_sup_cents);
        }
        maj();
        if (choisi) verifierAgenda();                    // la durée du forfait ; le lien avec le rendez-vous reste
      };
      const selecteur = selecteurForfait({ forfaits: fo && fo.forfaits, surChoix: choisirForfait, id: 'so-forfait' });
      // Ouverte depuis « Nouveau dossier » avec un forfait déjà choisi : la feuille arrive remplie
      const fDepart = travail && travail.forfait && fo && (fo.forfaits || []).find(x => x.id === travail.forfait);

      const termine = (r, mode) => {
        fait = true;
        invalider();
        f.titre(mode === 'courriel' ? 'Soumission envoyée' : 'Soumission créée');
        f.fait();
        const suite = [];
        if (r.sms_url) suite.push(el('a', { class: 'bt plein', href: r.sms_url }, icone('sms'), 'Ouvrir dans Messages'));
        suite.push(el('button', { type: 'button', class: 'bt plein', on: { click: async () => annoncerCopie(await copier(r.lien), 'Lien copié.') } }, icone('lien'), 'Copier le lien'));
        const message = mode === 'courriel' ? `Soumission envoyée par courriel à ${r.courriel}.`
          : mode === 'messages' ? 'Soumission prête dans Messages.' : 'Soumission créée. Le lien est prêt à copier.';
        const av = (r.avertissements || []).filter(Boolean);
        const n = r.soumission;
        vider(corps, el('div', { class: 'fait', role: 'status' }, icone('check'), el('div', null, el('b', null, message), el('span', null, `${personne.nom}, ${argent(n.total_cents)}`))),
          n.travail ? el('p', { class: 'aide-champ' }, `Le travail du ${jourSemaine(n.travail.date)} entre à l’horaire quand le ${n.depot_cents ? 'dépôt est payé' : 'client accepte'}.`) : null,
          av.length ? el('div', { class: 'so-avert' }, av.map(a => el('p', null, typeof a === 'string' ? a : conflitsTexte(a.conflits || [a])))) : null,
          r.texte ? el('div', { class: 'apercu-sms' }, r.texte) : null,
          el('div', { class: 'rangee-bt' }, ...suite));
      };

      const envoyerSoumission = async e => {
        const probleme = verifier();
        if (probleme) {
          montrerErreur(err, probleme);
          if (fautif) { if (plus.contains(fautif)) plus.open = true; fautif.focus(); }
          return;
        }
        const b = e.currentTarget;
        boutonOccupe(b, true);
        montrerErreur(err, '');
        try {
          const demande = corpsServeur();
          const r = await envoyer('/portal/espace/soumission', { ...demande, cle });
          if (r.sms_url) ouvrirLien(r.sms_url);
          else if (demande.envoi === 'lien') annoncerCopie(await copier(r.lien), 'Lien copié.');
          termine(r, demande.envoi);
        } catch (x) {
          montrerErreur(err, x.message);
        } finally {
          boutonOccupe(b, false);
        }
      };
      const action = el('button', { type: 'button', class: 'bt p plein', on: { click: envoyerSoumission } });
      zoneBouton.append(action);

      const majEnvoi = () => {
        const mode = valeurSeg(corps, 'so-envoi');
        const libelle = { courriel: 'Envoyer par courriel', messages: 'Préparer le texto', lien: 'Créer et copier le lien' };
        vider(action, icone(mode === 'lien' ? 'lien' : mode === 'messages' ? 'sms' : 'envoyer'), libelle[mode] || 'Créer la soumission');
        champCourriel.hidden = mode !== 'courriel';
        apercu.hidden = mode !== 'courriel';
        majApercu();
      };

      const blocLignes = el('div', { class: 'champ' }, el('span', { class: 'lb' }, selecteur ? 'Lignes de la soumission' : 'Lignes'), rangees, aide,
        aideSup,
        el('button', { type: 'button', class: 'bt q', on: { click: () => { const d = ajouterLigne(); if (d) d.description.focus(); } } }, icone('ajout'), 'Ajouter une ligne'));
      const plus = el('details', { class: 'so-plus' }, el('summary', null, 'Plus d’options'),
        el('div', { class: 'so-plus-c' },
          selecteur ? blocLignes : null,
          champDuree,
          choixTaxes, aideNumeros,
          champ('so-depot', pct ? `Dépôt (${depotTexte(fo)})` : 'Dépôt à l’acceptation', el('div', { class: 'montant-entree' }, depot, el('span', { 'aria-hidden': 'true' }, '$')),
            donnees.peut && donnees.peut.depot ? null : el('p', { class: 'aide-champ', id: 'so-depot-aide' }, 'Sans paiement en ligne : demandez le dépôt ensuite, depuis le dossier.')),
          blocContrat,
          champ('so-validite', 'Valide jusqu’au', validite),
          champ('so-note', 'Note', note),
          apercu));
      corps.append(...[
        selecteur && selecteur.noeud,
        selecteur ? null : blocLignes,
        blocTravail,
        champContrat,
        el('div', { class: 'so-resume', 'aria-live': 'polite' }, grille),
        choixEnvoi, champCourriel,
        plus, zoneBouton].filter(Boolean));
      ajouterLigne();
      if (fDepart && selecteur) selecteur.choisir(fDepart);
      choixTaxes.addEventListener('change', maj);
      choixEnvoi.addEventListener('change', majEnvoi);
      for (const x of [depot, validite, note, courriel]) x.addEventListener('input', majApercu);
      depot.addEventListener('blur', () => { const c = lireDepot(); if (c) depot.value = argent(c).replace(/ \$$/, ''); });
      depot.addEventListener('input', () => { depotSuit = false; });
      if (joindre) joindre.addEventListener('change', majApercu);
      if (choixContrat) { choixContrat.addEventListener('change', () => { contratMain = true; direContrat(); majApercu(); }); if (!fDepart) direContrat(); }
      dessinerTotaux();
      majEnvoi();
      verifierAgenda();
    },
  });
}

