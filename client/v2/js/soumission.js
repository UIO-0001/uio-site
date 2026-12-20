// La soumission en ligne : la carte « Soumissions » de la fiche d'un client (ses soumissions, leur statut,
// Demander le dépôt, Relancer, et « ⋯ » : Copier le lien, Annuler) et la feuille « Nouvelle soumission » (lignes,
// taxes, dépôt, validité, note, envoi par courriel, par Messages ou par lien copié). Le serveur
// (soumissions.py) écrit, envoie et suit ; le client décide sur agenceuio.ca/soumission/#<jeton>.
// Forfaits (forfaits.js) : un geste remplit la ligne principale et l'heure supplémentaire ; date et heure du
// travail (vérifiées dans l'agenda) ; dépôt au pourcentage des réglages ; contrat joint. Dépôt payé : le serveur
// (reservations.py) réserve le travail dans l'agenda et la carte le dit (« Réservé à l'agenda »).
import {
  el, vider, icone, carte, ouvrirFeuille, annoncer, argent, lireMontant, hex, attendre, copier, annoncerCopie,
  ouvrirLien, confirmer, boutonOccupe, jourMois, heure, ecartJours, estOrdi, jourSemaine, cleJour, maintenant,
} from './ui.js';
import { lire, envoyer } from './api.js';
import { invalider } from './donnees.js';
import { etat } from './etat.js';
import { chargerForfaits, parCategorie, descriptionForfait, dureeTexte } from './forfaits.js';

const LIGNES_MAX = 20;
const NBSP = ' ';
const ETATS = { envoyee: 'so', vue: 'nv', acceptee: 'ac', refusee: 're', annulee: 're', expiree: 'at' };
const ENVOIS = { courriel: 'par courriel', messages: 'par Messages', lien: 'lien copié' };

// ─── Les montants (les mêmes arrondis que le serveur : TPS 5 %, TVQ 9,975 %, au cent) ───
const arrondi = (n, d) => Math.floor((2 * n + d) / (2 * d));

export function totaux(lignes, taxes) {
  const somme = lignes.reduce((t, l) => t + l.total_cents, 0);
  if (taxes === 'en_sus') {
    const tps = arrondi(somme * 5, 100), tvq = arrondi(somme * 9975, 100000);
    return { sous_total_cents: somme, tps_cents: tps, tvq_cents: tvq, total_cents: somme + tps + tvq };
  }
  if (taxes === 'incluses') {
    const hors = arrondi(somme * 100000, 114975);
    const tps = arrondi(hors * 5, 100), tvq = arrondi(hors * 9975, 100000);
    return { sous_total_cents: somme - tps - tvq, tps_cents: tps, tvq_cents: tvq, total_cents: somme };
  }
  return { sous_total_cents: somme, tps_cents: 0, tvq_cents: 0, total_cents: somme };
}

const totalLigne = (prix, qte) => Math.round(prix * qte + 1e-9);
const nombreQte = t => {
  const s = String(t || '').trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n >= 0.01 && n <= 9999 ? n : null;
};
const qteTexte = q => String(q).replace('.', ',');

// ─── Le travail : date, heure, durée ; les conflits de l'agenda ───────────
const finDe = (hm, min) => {
  const [h, m] = hm.split(':').map(Number);
  const t = (h * 60 + m + Number(min || 0)) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};
// « sam. 12 déc., 8 h à 11 h »
export function travailTexte(t) {
  if (!t || !t.date) return '';
  const fin = t.fin || (t.heure && t.duree ? finDe(t.heure, t.duree) : '');
  return `${jourSemaine(t.date)}` + (t.heure ? `, ${heure(t.heure)}` + (fin ? ` à ${heure(fin)}` : '') : '');
}
// « Déjà prévu : Déménagement Tremblay, 8 h à 11 h »
export function conflitsTexte(conflits) {
  if (!conflits || !conflits.length) return '';
  return 'Déjà prévu' + NBSP + ': ' + conflits.map(c => `${c.titre || 'Rendez-vous'}, ` + (c.journee ? 'toute la journée' : `${heure(c.heure)}${c.fin ? ` à ${heure(c.fin)}` : ''}`)).join(' ; ');
}
// GET /portal/espace/fusion/libre : null si l'agenda n'est pas relié ou ne répond pas (jamais bloquant)
export async function lireLibre(date, hh, duree) {
  if (!(etat.fusion && etat.fusion.agenda) || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{2}:\d{2}$/.test(hh || '')) return null;
  try {
    return await lire(`/portal/espace/fusion/libre?date=${encodeURIComponent(date)}&heure=${encodeURIComponent(hh)}&duree=${encodeURIComponent(String(duree || 60))}`);
  } catch (e) { return null; }
}

function champ(id, libelle, entree, aide = null) {
  return el('div', { class: 'champ' }, el('label', { for: id }, libelle), entree, aide);
}

function segment(nom, choix, valeur, libelle) {
  return el('fieldset', { class: 'champ seg-champ' },
    el('legend', { class: 'lb' }, libelle),
    el('div', { class: 'seg' }, choix.map(([v, t]) => el('label', null,
      el('input', { type: 'radio', name: nom, value: v, checked: v === valeur }), t))));
}

const valeurSeg = (racine, nom) => {
  const c = racine.querySelector(`input[name="${nom}"]:checked`);
  return c ? c.value : '';
};

const erreurBloc = () => el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
function montrerErreur(n, message) { n.textContent = message; n.hidden = !message; }

// L'heure d'un événement du fil, comme dans la fiche : « Aujourd’hui, 8 h 30 », « Hier, 16 h », « 4 déc., 9 h 15 »
function quandCourt(d) {
  const n = ecartJours(d);
  if (n === 0) return `Aujourd’hui, ${heure(d)}`;
  if (n === 1) return `Hier, ${heure(d)}`;
  return `${jourMois(d)}, ${heure(d)}`;
}

// Le bouton de la feuille qui se ferme : « Annuler » avant l'envoi, « Fermer » après
function libelleFermer(f, texte) {
  const b = f.d.querySelector('.feuille__tete > .bt');
  if (b) b.textContent = texte;
}

// ─── Le fil de la fiche : les cinq événements d'une soumission ─────────────
export function evenementSoumission(e) {
  let ic = 'formulaire', ton = '', titre = '', detail = null;
  switch (e.sorte) {
    case 'soumission_envoyee':
      ton = 'so'; titre = `Soumission envoyée · ${argent(e.montant_cents)}`; detail = ENVOIS[e.envoi] || null; break;
    case 'soumission_vue':
      ic = 'check'; titre = 'Soumission vue par le client'; break;
    case 'soumission_acceptee':
      ic = 'check'; ton = 'ok'; titre = `Soumission acceptée · ${argent(e.montant_cents)}`;
      detail = [e.nom ? `Acceptée par ${e.nom}` : '', e.depot_cents ? `dépôt de ${argent(e.depot_cents)}` : ''].filter(Boolean).join(' · ') || null;
      break;
    case 'soumission_refusee':
      ic = 'annuler'; titre = `Soumission refusée · ${argent(e.montant_cents)}`; detail = e.raison || null; break;
    case 'soumission_annulee':
      ic = 'annuler'; titre = 'Soumission annulée'; break;
    default:
      return null;
  }
  return el('li', { class: 'ev' },
    el('span', { class: 'pt' + (ton ? ' ' + ton : ''), 'aria-hidden': 'true' }, icone(ic)),
    el('div', { class: 'ev__c' },
      el('div', { class: 'ev__l1' }, el('b', null, titre), el('time', { datetime: e.quand }, quandCourt(e.quand))),
      detail ? el('div', { class: 'ev__d' }, detail) : null));
}

// ─── La carte de la fiche ──────────────────────────────────────────────────
export function carteSoumissions(r, recharger) {
  const c = r.client;
  const corps = el('div', { class: 'so-corps' });
  const section = carte('Soumissions', { id: 'f-soumissions' }, corps);
  const dessiner = d => {
    const liste = d.soumissions || [];
    const nouvelle = () => nouvelleSoumission({ personne: c, donnees: d, apres: recharger });
    const bouton = el('button', { type: 'button', class: 'bt', dataset: { garde: 'so' }, on: { click: nouvelle } },
      icone('formulaire'), 'Nouvelle soumission');
    vider(corps,
      liste.map(s => ligneSoumission(s, c, d, recharger)),
      el('div', { class: 'bloc' }, el('div', { class: 'boutons' }, bouton)));
    section.hidden = false;
    // Un dépôt à demander est la suite : « Envoyer une demande de paiement » de la fiche cède le geste principal
    if (liste.some(s => s.peut && s.peut.demander_depot)) {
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

function ligneSoumission(s, c, d, recharger) {
  const t = jourMois(s.quand);
  const lignes = [
    el('p', { class: 'paie-d' }, `Envoyée le ${t} · ${ENVOIS[s.envoi] || ''} · valide jusqu’au ${jourMois(s.validite + 'T12:00:00-05:00')}`),
  ];
  if (s.vue_le && s.etat !== 'envoyee') lignes.push(el('p', { class: 'paie-d' }, `Vue le ${jourMois(s.vue_le)}`));
  if (s.etat === 'acceptee') lignes.push(el('p', { class: 'paie-d' }, `Acceptée le ${jourMois(s.decide_le)} par `, el('b', null, s.accepte_nom)));
  if (s.etat === 'refusee') lignes.push(el('p', { class: 'paie-d' }, `Refusée le ${jourMois(s.decide_le)}` + (s.raison ? ` · ${s.raison}` : '')));
  if (s.travail && s.travail.date) lignes.push(el('p', { class: 'paie-d' }, 'Travail' + NBSP + ': ', el('b', null, travailTexte(s.travail))));
  if (s.depot_cents) {
    const dp = s.depot;
    lignes.push(el('p', { class: 'paie-d' }, dp && dp.etat === 'paye' ? `Dépôt reçu · ${argent(s.depot_cents)}`
      : dp ? `Dépôt demandé · ${argent(s.depot_cents)}`
        : s.etat === 'acceptee' ? `Dépôt à demander · ${argent(s.depot_cents)}` : `Dépôt à l’acceptation · ${argent(s.depot_cents)}`));
  }
  if (s.contrat && s.contrat.nom) lignes.push(el('p', { class: 'paie-d' }, `Contrat joint · ${s.contrat.nom}`));
  if ((s.relances || []).length) lignes.push(el('p', { class: 'paie-d' }, `Relancée le ${s.relances.map(x => jourMois(x)).join(' et le ')}`));
  const boutons = el('div', { class: 'boutons' });
  const occupe = async (b, fn) => {
    boutonOccupe(b, true);
    try { await fn(); } catch (x) { annoncer(x.message, { erreur: true }); } finally { boutonOccupe(b, false); }
  };
  if (s.peut && s.peut.demander_depot) {
    boutons.append(el('button', { type: 'button', class: 'bt p', on: { click: () => demanderDepot({ soumission: s, personne: c, apres: recharger }) } }, icone('argent'), 'Demander le dépôt'));
  }
  if (s.peut && s.peut.relancer) {
    boutons.append(el('button', {
      type: 'button', class: 'bt', on: {
        click: e => occupe(e.currentTarget, async () => {
          const x = await envoyer('/portal/espace/soumission/relancer', { id: s.id, cle: hex(8) });
          invalider();
          if (x.sms_url) { ouvrirLien(x.sms_url); annoncer('Relance prête dans Messages.'); } else annoncer('Relance envoyée par courriel.');
          recharger();
        }),
      },
    }, icone('envoyer'), 'Relancer'));
  }
  const plus = el('button', {
    type: 'button', class: 'bt ic', 'aria-label': `Autres actions, soumission de ${argent(s.total_cents)}`, title: 'Autres actions', 'aria-haspopup': 'dialog',
    on: { click: () => menuSoumission(s, c, recharger) },
  }, icone('plus'));
  return el('div', { class: 'bloc so-ligne' },
    el('div', { class: 'so-tete' }, el('div', { class: 'paie-montant num' }, argent(s.total_cents)), plus),
    el('div', { class: 'paie-l' }, el('span', { class: 'st ' + (ETATS[s.etat] || 'at') }, s.libelle),
      s.reservee ? el('span', { class: 'st ac' }, 'Réservé à l’agenda') : null),
    lignes, boutons.children.length ? boutons : null);
}

// « ⋯ » d'une soumission : Copier le lien, Annuler la soumission
function menuSoumission(s, c, recharger) {
  const annuler = async () => {
    const oui = await confirmer({ titre: 'Annuler la soumission', texte: `${argent(s.total_cents)} · ${c.nom}. Le lien ne fonctionnera plus.`, oui: 'Annuler la soumission', non: 'Garder la soumission', danger: true });
    if (!oui) return;
    try { await envoyer('/portal/espace/soumission/annuler', { id: s.id, cle: hex(8) }); invalider(); annoncer('Soumission annulée.'); recharger(); } catch (x) { annoncer(x.message, { erreur: true }); }
  };
  ouvrirFeuille({
    titre: 'Soumission', sous: `${argent(s.total_cents)} · ${c.nom}`, focusChamp: false,
    construire(corps, f) {
      corps.append(el('div', { class: 'rangee-bt' },
        el('button', { type: 'button', class: 'bt plein', on: { click: async () => { annoncerCopie(await copier(s.lien), 'Lien copié.'); f.fermer(); } } }, 'Copier le lien'),
        s.peut && s.peut.annuler ? el('button', { type: 'button', class: 'bt plein danger', on: { click: () => { f.fermer(); annuler(); } } }, 'Annuler la soumission') : null,
        // Démonstration seulement : ce que fait le client sur sa page (accepter, payer le dépôt)
        etat.demo && s.peut && s.peut.annuler ? el('button', { type: 'button', class: 'bt plein', on: { click: async () => {
          f.fermer();
          try { await envoyer('/portal/espace/soumission/demo-client', { id: s.id }); invalider(); annoncer('Démonstration : le client a accepté et payé le dépôt.'); recharger(); } catch (x) { annoncer(x.message, { erreur: true }); }
        } } }, 'Démonstration : le client accepte et paie le dépôt') : null));
    },
  });
}

// ─── Demander le dépôt (soumission acceptée, aucune demande encore) ────────
function demanderDepot({ soumission, personne, apres }) {
  let fait = false;
  ouvrirFeuille({
    titre: 'Demander le dépôt', sous: `${argent(soumission.depot_cents)} · ${personne.nom}`, focusChamp: false, fermer: 'Annuler',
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
          libelleFermer(f, 'Fermer');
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
          vider(corps, el('div', { class: 'fait', role: 'status' }, icone('check'), el('div', null, el('b', null, 'Demande de dépôt créée.'), el('span', null, `${argent(r.demande.montant_cents)} · aucun message n’est parti.`))),
            err, el('div', { class: 'rangee-bt' }, ...suite));
        } catch (x) { montrerErreur(err, x.message); } finally { boutonOccupe(b, false); }
      } } }, icone('argent'), 'Créer la demande de dépôt');
      zone.append(bouton);
      corps.append(el('p', null, 'Rien n’est envoyé au client : vous l’envoyez ensuite.'), err, zone);
    },
  });
}

// ─── Préparer la soumission depuis un rendez-vous de l'agenda ─────────────
// travail : { date, heure, duree, evenement } ; la feuille s'ouvre déjà remplie.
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
  try { fo = await chargerForfaits(); } catch (e) { fo = null; }
  const pct = fo && fo.depot_pourcent > 0 ? fo.depot_pourcent : 0;
  const taxesDefaut = fo && fo.source && fo.source !== 'aucun' && fo.taxes ? fo.taxes : (reg.taxes || 'aucune');
  // Le client, sous le titre : le numéro ne se coupe jamais
  const qui = [personne.nom, personne.tel || personne.courriel].filter(Boolean)
    .flatMap((x, i) => (i ? [' · ', el('span', { class: 'nw' }, x)] : [x]));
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
      let forfaitChoisi = null;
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
      tDuree.addEventListener('change', verifierAgenda);
      tDate.setAttribute('aria-label', 'Jour du travail');
      tHeure.setAttribute('aria-label', 'Heure du travail');
      const blocTravail = el('fieldset', { class: 'champ so-travail' }, el('legend', { class: 'lb' }, 'Date du travail'),
        el('div', { class: 'so-quand' }, tDate, tHeure),
        lie, avert);
      const champDuree = champ('so-t-duree', 'Durée prévue', tDuree);
      // Le contrat du commerce, joint au lien (coché s'il existe)
      const contrat = fo && fo.contrat;
      const joindre = contrat ? el('input', { type: 'checkbox', role: 'switch', id: 'so-contrat', checked: true }) : null;
      const blocContrat = contrat ? el('label', { class: 'inter', for: 'so-contrat' },
        el('span', null, el('b', null, 'Joindre le contrat'), el('small', null, `${contrat.nom} · le client doit l’accepter avant d’accepter la soumission`)), joindre) : null;
      // Des taxes sans numéros de TPS et de TVQ : le seul rappel de la feuille
      const aideNumeros = !reg.no_tps || !reg.no_tvq
        ? el('p', { class: 'aide-champ', hidden: true }, 'Ajoutez vos numéros de TPS et de TVQ dans ', el('a', { href: '#parametres/taxes', on: { click: () => { sessionStorage.setItem('fusion.cible', 'pa-no-tps'); f.fermer(); } } }, 'Paramètres'), '.')
        : null;
      let depotAuto = pct > 0;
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
      const zoneBouton = el('div', { class: 'rangee-bt' });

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
        if (aideNumeros) aideNumeros.hidden = taxes === 'aucune';
        if (depotAuto) depot.value = t.total_cents >= 100 ? sansDollar(arrondi(t.total_cents * pct, 100)) : '';
        const d = lireDepot();
        vider(grille,
          el('div', { class: 'so-total' }, el('dt', null, 'Total'), el('dd', { class: 'num' }, argent(t.total_cents))),
          el('div', { class: 'so-detail' }, el('dt', { class: 'sr' }, 'Taxes'), el('dd', { class: 'num' }, taxes === 'aucune' ? 'Aucune taxe'
            : `${argent(t.sous_total_cents)} + TPS ${argent(t.tps_cents)} + TVQ ${argent(t.tvq_cents)}`)),
          d ? el('div', { class: 'so-detail so-depot-l' }, el('dt', null, `Dépôt à l’acceptation${pct && depotAuto ? ` (${pct}${NBSP}%)` : ''}`), el('dd', { class: 'num' }, argent(d))) : null);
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
          joindre_contrat: joindre ? joindre.checked : false,
        };
      };
      const verifier = () => {
        const v = lignesValides();
        if (!v.length || v.some(l => !l.description)) return 'Ajoutez une description à chaque ligne.';
        if (v.some(l => l.quantite === null)) return 'La quantité doit être entre 0,01 et 9 999.';
        if (v.some(l => l.prix_cents === null || l.prix_cents < 0)) return 'Indiquez un prix par ligne, avec deux décimales au maximum. Séparez les milliers par un espace.';
        const t = calcul();
        if (t.total_cents < 100) return 'Le total doit être d’au moins 1,00 $.';
        const d = lireDepot();
        if (d === null || (d && (d < 100 || d > t.total_cents))) return 'Le dépôt doit être d’au moins 1,00 $ et ne peut dépasser le total.';
        if (!validite.value) return 'Choisissez la date de validité.';
        if (tDate.value && !tHeure.value) return 'Choisissez l’heure du travail.';
        if (tHeure.value && !tDate.value) return 'Choisissez le jour du travail.';
        if (valeurSeg(corps, 'so-envoi') === 'courriel' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(courriel.value.trim())) return 'Écrivez le courriel du client.';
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
          el('p', { class: 'ac-petit' }, x.valide, x.depot ? el('br') : null, x.depot || ''),
          el('div', { class: 'ac-centre' }, bt, el('div', { class: 'ac-petit' }, x.lien_note)),
          x.numeros ? el('p', { class: 'ac-petit' }, x.numeros) : null,
          el('p', { class: 'ac-question' }, x.question), el('p', null, x.merci, el('br'), el('b', null, x.signature)))));
      };
      const majApercu = attendre(async () => {
        const n = ++no;
        if (valeurSeg(corps, 'so-envoi') !== 'courriel') return;
        const probleme = verifier();
        if (probleme && probleme !== 'Écrivez le courriel du client.') {
          sujet.textContent = 'Complétez les lignes pour voir le courriel.';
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

      const maj = () => { dessinerTotaux(); majApercu(); };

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
        prix.addEventListener('blur', () => { const c = lireMontant(prix.value); if (c !== null && prix.value.trim()) prix.value = argent(c).replace(/ \$$/, ''); });
        retirer.addEventListener('click', () => {
          if (lignes.length < 2) return;
          lignes.splice(lignes.indexOf(rec), 1);
          noeud.remove();
          retirer.disabled = true;
          for (const l of lignes) l.noeud.querySelector('.so-retirer').hidden = lignes.length < 2;
          aideSup.hidden = !lignes.some(l => l.optionnel);
          maj();
        });
        for (const l of lignes) l.noeud.querySelector('.so-retirer').hidden = lignes.length < 2;
        aide.textContent = '';
        aideSup.hidden = !lignes.some(l => l.optionnel);
        return rec;
      };
      const aideSup = el('p', { class: 'aide-champ', hidden: true }, 'L’heure supplémentaire n’apparaît sur la soumission que si sa quantité dépasse 0.');

      // Les forfaits, par catégorie : un geste remplit la ligne principale (et l'heure supplémentaire)
      const boutonsForfaits = [];
      const choisirForfait = f => {
        forfaitChoisi = f;
        const principale = lignes.find(l => !l.optionnel) || ajouterLigne();
        if (!principale) return;
        principale.description.value = descriptionForfait(f);
        principale.qte.value = '1';
        principale.prix.value = sansDollar(f.prix_cents);
        const sup = lignes.find(l => l.optionnel);
        if (f.heure_sup_cents) {
          if (sup) sup.prix.value = sansDollar(f.heure_sup_cents);
          else ajouterLigne({ description: 'Heure supplémentaire', quantite: '0', prix: sansDollar(f.heure_sup_cents), optionnel: true });
        } else if (sup) {
          sup.noeud.querySelector('.so-retirer').hidden = false;
          sup.noeud.querySelector('.so-retirer').click();
        }
        if (f.duree_min) optionsDuree(Number(f.duree_min));
        for (const [b, x] of boutonsForfaits) b.setAttribute('aria-selected', String(x === f));
        valeurForfait.textContent = `${f.nom} · ${argent(f.prix_cents)}`;
        valeurForfait.classList.add('choisi');
        blocPas.hidden = !f.heure_sup_cents;
        if (f.heure_sup_cents) { pasPrix.textContent = `${argent(f.heure_sup_cents)} l’heure`; pasValeur.textContent = String(valeurSup()); moins.disabled = valeurSup() <= 0; }
        maj();
        verifierAgenda();                    // la durée du forfait ; le lien avec le rendez-vous reste
      };
      const groupes = parCategorie(fo && fo.forfaits);
      const valeurForfait = el('span', { class: 'so-fo-val' }, 'Choisir');
      const boutonForfait = el('button', { type: 'button', class: 'so-fo-bouton', id: 'so-forfait', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' },
        el('span', { class: 'so-fo-lb' }, 'Forfait'), valeurForfait, icone('haut-bas'));
      const menu = el('div', { class: 'so-menu', role: 'listbox', 'aria-label': 'Forfaits', hidden: true },
        groupes.map(([cat, fs]) => el('div', { class: 'so-menu-g', role: 'group', 'aria-label': cat },
          el('div', { class: 'so-menu-cat', 'aria-hidden': 'true' }, cat),
          fs.map(f => {
            const b = el('button', { type: 'button', class: 'so-menu-o', role: 'option', 'aria-selected': 'false', on: { click: () => { choisirForfait(f); fermerMenu(true); } } },
              el('span', { class: 'so-menu-coche' }, icone('check')), el('span', { class: 'so-menu-nom' }, f.nom),
              el('span', { class: 'so-menu-prix num' }, argent(f.prix_cents)));
            boutonsForfaits.push([b, f]);
            return b;
          }))),
        el('div', { class: 'so-menu-g' }, el('button', { type: 'button', class: 'so-menu-o so-menu-libre', role: 'option', on: { click: () => { fermerMenu(true); plus.open = true; const l = lignes.find(x => !x.optionnel); if (l) l.description.focus(); } } },
          el('span', { class: 'so-menu-coche' }), el('span', { class: 'so-menu-nom' }, 'Prix sur mesure'), el('span', { class: 'so-menu-prix' }, icone('chev'))))) ;
      const options = () => [...menu.querySelectorAll('.so-menu-o')];
      const surDehors = e => { if (!menu.contains(e.target) && !boutonForfait.contains(e.target)) fermerMenu(false); };
      function ouvrirMenu() {
        menu.hidden = false;
        boutonForfait.setAttribute('aria-expanded', 'true');
        requestAnimationFrame(() => menu.classList.add('ouvert'));
        const choisi = options().find(o => o.getAttribute('aria-selected') === 'true') || options()[0];
        if (choisi) choisi.focus({ preventScroll: true });
        document.addEventListener('pointerdown', surDehors, true);
      }
      function fermerMenu(rendreFocus) {
        if (menu.hidden) return;
        menu.classList.remove('ouvert');
        menu.hidden = true;
        boutonForfait.setAttribute('aria-expanded', 'false');
        document.removeEventListener('pointerdown', surDehors, true);
        if (rendreFocus) boutonForfait.focus({ preventScroll: true });
      }
      boutonForfait.addEventListener('click', () => (menu.hidden ? ouvrirMenu() : fermerMenu(true)));
      menu.addEventListener('keydown', e => {
        const os = options(), i = os.indexOf(document.activeElement);
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermerMenu(true); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = os[(i + (e.key === 'ArrowDown' ? 1 : -1) + os.length) % os.length]; if (n) n.focus(); }
        else if (e.key === 'Tab') fermerMenu(false);
      });
      // Heures supplémentaires : un pas − / + (la ligne de la soumission suit)
      const pasValeur = el('output', { class: 'so-pas-v num', 'aria-live': 'polite' }, '0');
      const pasPrix = el('small', { class: 'num' });
      const regler = n => {
        const sup = lignes.find(l => l.optionnel);
        if (!sup) return;
        const v = Math.max(0, Math.min(24, n));
        sup.qte.value = String(v);
        pasValeur.textContent = String(v);
        moins.disabled = v <= 0;
        maj();
      };
      const valeurSup = () => { const sup = lignes.find(l => l.optionnel); return sup ? Math.round(Number(String(sup.qte.value || '0').replace(',', '.')) || 0) : 0; };
      const moins = el('button', { type: 'button', class: 'so-pas-b', 'aria-label': 'Une heure de moins', disabled: true, on: { click: () => regler(valeurSup() - 1) } }, '−');
      const plusUn = el('button', { type: 'button', class: 'so-pas-b', 'aria-label': 'Une heure de plus', on: { click: () => regler(valeurSup() + 1) } }, '+');
      const blocPas = el('div', { class: 'so-pas', hidden: true },
        el('span', { class: 'so-pas-lb' }, 'Heures supplémentaires', pasPrix), el('div', { class: 'so-pas-c' }, moins, pasValeur, plusUn));
      const blocForfaits = groupes.length ? el('div', { class: 'champ so-forfait' }, el('div', { class: 'so-fo-ancre' }, boutonForfait, menu), blocPas) : null;

      const termine = (r, mode) => {
        fait = true;
        invalider();
        f.titre(mode === 'courriel' ? 'Soumission envoyée' : 'Soumission créée');
        libelleFermer(f, 'Fermer');
        const suite = [];
        if (r.sms_url) suite.push(el('a', { class: 'bt plein', href: r.sms_url }, icone('sms'), 'Ouvrir dans Messages'));
        suite.push(el('button', { type: 'button', class: 'bt plein', on: { click: async () => annoncerCopie(await copier(r.lien), 'Lien copié.') } }, icone('lien'), 'Copier le lien'));
        const message = mode === 'courriel' ? `Soumission envoyée par courriel à ${r.courriel}.`
          : mode === 'messages' ? 'Soumission prête dans Messages.' : 'Soumission créée. Le lien est prêt à copier.';
        const av = (r.avertissements || []).filter(Boolean);
        vider(corps, el('div', { class: 'fait', role: 'status' }, icone('check'), el('div', null, el('b', null, message), el('span', null, `${argent(r.soumission.total_cents)} · ${personne.nom}`))),
          av.length ? el('div', { class: 'so-avert' }, av.map(a => el('p', null, typeof a === 'string' ? a : conflitsTexte(a.conflits || [a])))) : null,
          r.texte ? el('div', { class: 'apercu-sms' }, r.texte) : null,
          el('div', { class: 'rangee-bt' }, ...suite));
      };

      const envoyerSoumission = async e => {
        const probleme = verifier();
        if (probleme) { montrerErreur(err, probleme); return; }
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

      const blocLignes = el('div', { class: 'champ' }, el('span', { class: 'lb' }, groupes.length ? 'Lignes de la soumission' : 'Lignes'), rangees, aide,
        aideSup,
        el('button', { type: 'button', class: 'bt q', on: { click: () => { const d = ajouterLigne(); if (d) d.description.focus(); } } }, icone('ajout'), 'Ajouter une ligne'));
      const plus = el('details', { class: 'so-plus' }, el('summary', null, 'Plus d’options'),
        el('div', { class: 'so-plus-c' },
          groupes.length ? blocLignes : null,
          champDuree,
          choixTaxes, aideNumeros,
          champ('so-depot', pct ? `Dépôt (${pct}${NBSP}%)` : 'Dépôt à l’acceptation', el('div', { class: 'montant-entree' }, depot, el('span', { 'aria-hidden': 'true' }, '$')),
            donnees.peut && donnees.peut.depot ? null : el('p', { class: 'aide-champ', id: 'so-depot-aide' }, 'Sans paiement en ligne : demandez le dépôt ensuite, depuis la fiche.')),
          blocContrat,
          champ('so-validite', 'Valide jusqu’au', validite),
          champ('so-note', 'Note', note),
          apercu));
      corps.append(...[
        blocForfaits,
        groupes.length ? null : blocLignes,
        blocTravail,
        el('div', { class: 'so-resume', 'aria-live': 'polite' }, grille),
        choixEnvoi, champCourriel,
        plus,
        err, zoneBouton].filter(Boolean));
      ajouterLigne();
      choixTaxes.addEventListener('change', maj);
      choixEnvoi.addEventListener('change', majEnvoi);
      for (const x of [depot, validite, note, courriel]) x.addEventListener('input', majApercu);
      depot.addEventListener('blur', () => { const c = lireDepot(); if (c) depot.value = argent(c).replace(/ \$$/, ''); });
      depot.addEventListener('input', () => { depotAuto = false; });
      if (joindre) joindre.addEventListener('change', majApercu);
      dessinerTotaux();
      majEnvoi();
      verifierAgenda();
    },
  });
}

export { estOrdi, NBSP };
