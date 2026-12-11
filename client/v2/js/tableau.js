// Tableau de bord : « Demandes à traiter », « Aujourd'hui », « Comptes à recevoir »,
// « Résultats des 7 derniers jours » (contrat §5 accueil, §11).
import { etat } from './etat.js';
import {
  el, vider, icone, carte, enteteEcran, squelette, erreurEcran, argent, nombre, quand, heure, dateLongue,
  maintenant, periode, pluriel, prenom, pastilleUrgence, pastillePaiement, jourMois, jourSemaine, avecExposant, SOURCES,
} from './ui.js';
import { chargerAccueil, chargerParametres } from './donnees.js';
import { boutonAppeler, boutonCourriel, boutonTraite, appeleTexte } from './actions.js';
import { virementInterac } from './feuilles.js';
import { bandeauInstallation } from './installer.js';
import { carteMot, agendaRelie, carteDemarrer } from './fusion.js';
import { lire } from './api.js';
import { liensEquipe } from './demenagements.js';

// Une salutation discrète selon l'heure, devant la date
function salutation() {
  const m = maintenant();
  const h = m.getHours();
  const mot = h >= 5 && h < 12 ? 'Bonjour' : h >= 12 && h < 18 ? 'Bon après-midi' : 'Bonsoir';
  return `${mot} · ${dateLongue(m)}`;
}

export async function afficher(zone, args, vivant) {
  if (etat.accueil && Date.now() - etat.accueilLu < 15000) {
    construire(zone, etat.accueil);
    return;
  }
  vider(zone, enteteEcran('Tableau de bord', { sous: salutation() }),
    bandeauInstallation(),
    el('div', { class: 'tdb' },
      el('div', { class: 'pile' }, squelette(4), squelette(3)),
      el('div', { class: 'pile' }, squelette(3), squelette(3))));
  try {
    const a = await chargerAccueil();
    if (vivant()) construire(zone, a);
  } catch (e) {
    if (vivant()) erreurEcran(zone, e, () => afficher(zone, args, vivant));
  }
}

export function rafraichir(zone, args, vivant) {
  if (etat.accueil && vivant()) construire(zone, etat.accueil);
}

// Relit l'accueil et redessine : après « Traité », et après « Annuler » (`focus` : la personne revenue,
// qui reprend le focus s'il s'est perdu avec le message du bas).
export async function relire(zone, args = [], vivant = () => true, focus = '') {
  try {
    const a = await chargerAccueil();
    if (etat.route.nom !== 'tableau' || !vivant()) return;
    construire(zone, a);
    const actif = document.activeElement;
    if (focus && (!actif || actif === document.body)) {
      const n = zone.querySelector(`[data-garde="n-${focus}"]`);
      if (n) n.focus();
    }
  } catch (e) { /* l'écran garde ce qu'il montre */ }
}

function construire(zone, a) {
  const redessiner = () => { if (etat.route.nom === 'tableau' && etat.accueil) construire(zone, etat.accueil); };
  const demarrer = el('div', { class: 'tdb-demarrer' }, carteDemarrer(etat.parametres, redessiner));
  if (!etat.parametres) {
    chargerParametres().then(p => { if (document.contains(demarrer)) vider(demarrer, carteDemarrer(p, redessiner)); }, () => {});
  }
  const focusId = document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-garde]')
    ? document.activeElement.closest('[data-garde]').dataset.garde : '';
  vider(zone,
    enteteEcran('Tableau de bord', { sous: salutation() }),
    bandeauInstallation(),                              // téléphone : « Installer l’app », masquable
    el('div', { class: 'tdb' },
      el('div', { class: 'pile' }, blocTraiter(zone, a), blocAujourdhui(a, jourGoogleFrais())),
      el('div', { class: 'pile' }, blocComptes(zone, a), blocResultats(a))),
    // Sous les blocs principaux : le mot de l'équipe d'Agence UIO, puis « Pour bien démarrer » (ce qui reste à régler)
    el('div', { class: 'tdb-bas' }, carteMot(), demarrer));
  if (agendaRelie() && !jourGoogleFrais()) completerJour(zone);
  if (focusId) {
    const n = zone.querySelector(`[data-garde="${focusId}"]`);
    if (n) n.focus({ preventScroll: true });
  }
}

// ─── Demandes à traiter ────────────────────────────────────────────────────
// Le tableau de bord en montre 6 au plus, dans l'ordre du serveur (urgences d'abord) ; les autres
// sont dans Dossiers → À traiter.
const MAX_ACCUEIL = 6;

function blocTraiter(zone, a) {
  const t = a.a_traiter || { total: 0, personnes: [] };
  const personnes = (t.personnes || []).slice(0, MAX_ACCUEIL);
  const urgences = (t.personnes || []).filter(p => p.urgence).length;
  const corps = personnes.length
    ? el('div', { class: 'att-liste' }, personnes.map(p => ligneAttente(zone, p)))
    : el('p', { class: 'vide' }, 'Aucune demande à traiter.');
  const c = carte('Demandes à traiter', { compte: t.total || 0, id: 'tdb-traiter' }, corps);
  if (urgences) c.querySelector('.cpt').classList.add('urg');
  if ((t.total || 0) > personnes.length) {
    c.append(el('div', { class: 'pied-lien' }, el('a', { class: 'lien', href: '#clients/a_traiter' }, `Voir les ${nombre(t.total)} demandes`)));
  }
  return c;
}

function ligneAttente(zone, p) {
  const meta = el('div', { class: 'att__meta' }, el('span', null, quand(p.quand)));
  const appele = el('span', { class: 'att__appele', hidden: !p.appele_le }, icone('tel-sortant'), appeleTexte(p.appele_le));
  meta.append(appele);
  const ligne = el('div', { class: 'att', dataset: { id: p.id } },
    el('div', { class: 'att__texte' },
      el('div', { class: 'att__nom' },
        el('a', { href: '#client/' + p.id, dataset: { garde: 'n-' + p.id } }, p.nom),
        p.urgence ? pastilleUrgence() : el('span', { class: 'att__raison' }, p.raison)),
      p.apercu && p.apercu !== p.raison ? el('p', { class: 'att__apercu' }, p.apercu) : null,
      meta));
  const actions = el('div', { class: 'att__actions' });
  if (p.numero && p.action !== 'courriel') {
    actions.append(boutonAppeler(p, {
      classe: 'bt t',
      surAppel: iso => { p.appele_le = iso; appele.hidden = false; vider(appele, icone('tel-sortant'), appeleTexte(iso)); },
    }));
  }
  // Au plus 3 actions avec « Traité » : Appeler, Texto ou Répondre, Traité ; le courriel seulement sans numéro
  // (il reste sur la fiche du client).
  const parNumero = p.numero && p.action !== 'courriel';
  if (p.repondre) actions.append(el('a', { class: 'bt', href: `#client/${p.id}/repondre` }, icone('sms'), 'Répondre'));
  else if (parNumero) actions.append(el('a', { class: 'bt', href: 'sms:' + p.numero }, icone('sms'), 'Texto'));
  else if (p.courriel) actions.append(boutonCourriel(p, { classe: 'bt t' }));
  actions.append(boutonTraite(p, { classe: 'bt', apres: () => retirer(zone, ligne, p) }));
  ligne.append(actions);
  return ligne;
}

function retirer(zone, ligne, p) {
  const a = etat.accueil;
  if (a && a.a_traiter) {
    a.a_traiter.personnes = (a.a_traiter.personnes || []).filter(x => x.id !== p.id);
    a.a_traiter.total = Math.max(0, (a.a_traiter.total || 1) - 1);
    a.attente = a.a_traiter.total;
    etat.surAccueil(a);
  }
  const suivant = ligne.nextElementSibling || ligne.previousElementSibling;
  ligne.classList.add('sortie');
  setTimeout(() => {
    const carteT = ligne.closest('.carte');
    ligne.remove();
    if (carteT) {
      const cpt = carteT.querySelector('.cpt');
      if (cpt && a) cpt.textContent = nombre(a.a_traiter.total);
      const liste = carteT.querySelector('.att-liste');
      if (liste && !liste.children.length) liste.replaceWith(el('p', { class: 'vide' }, 'Aucune demande à traiter.'));
    }
    const cible = suivant && document.contains(suivant) ? suivant.querySelector('.att__nom a') : document.getElementById('tdb-traiter');
    if (cible) { if (cible.id) cible.setAttribute('tabindex', '-1'); cible.focus({ preventScroll: true }); }
    relire(zone);
  }, 280);
}

// ─── Aujourd'hui ───────────────────────────────────────────────────────────
// Fusion : avec l'agenda Google relié, « Aujourd'hui » montre TOUT l'agenda du jour (rendez-vous
// personnels, ceux planifiés dans l'app, ceux de l'agent), lu dans GET /portal/espace/fusion/agenda.
const JOUR_GOOGLE_MS = 60000;
const jourGoogleFrais = () => (agendaRelie() && etat.jourGoogle && Date.now() - etat.jourGoogle.t < JOUR_GOOGLE_MS
  ? etat.jourGoogle.r : null);

async function completerJour(zone) {
  try {
    const r = await lire('/portal/espace/fusion/agenda?jours=2');
    etat.jourGoogle = { t: Date.now(), r };
    const vieux = zone.querySelector('section[aria-labelledby="tdb-jour"]');
    if (vieux && etat.route.nom === 'tableau' && etat.accueil) vieux.replaceWith(blocAujourdhui(etat.accueil, r));
  } catch (e) { /* agenda muet : la carte garde ce que dit l'accueil */ }
}

function depuisGoogle(g) {
  const [auj, dem] = g.jours || [];
  const vue = rv => ({
    heure: rv.journee ? '' : rv.heure, nom: rv.nom || rv.titre || 'Rendez-vous', id: rv.id || null,
    quoi: rv.motif || (rv.source === 'agent' ? 'Pris par l’agent répondeur' : ''), adresse: rv.adresse, itineraire: rv.itineraire,
  });
  const demain = (dem && dem.rendez_vous) || [];
  const premier = demain.find(rv => !rv.journee);
  return { elements: ((auj && auj.rendez_vous) || []).map(vue), demain: { nombre: demain.length, premier: premier ? premier.heure : null } };
}

function blocAujourdhui(a, g = null) {
  const j = g ? depuisGoogle(g) : (a.aujourdhui || { elements: [], demain: { nombre: 0 } });
  const agenda = !!g || !!(a.drapeaux && a.drapeaux.agenda);
  const elements = j.elements || [];
  const corps = elements.length
    ? el('div', { class: 'jour-liste' }, elements.map(e => el('div', { class: 'jour-l', dataset: e.source === 'demande' && e.id ? { source: 'demande', id: e.id } : null },
      el('div', { class: 'jour-l__h' + (e.heure ? '' : ' sans') }, e.heure ? heure(e.heure) : 'Toute la journée'),
      el('div', { class: 'jour-l__c' },
        e.id ? el('a', { class: 'jour-l__nom', href: '#client/' + e.id }, e.nom) : el('span', { class: 'jour-l__nom' }, e.nom),
        e.quoi ? el('div', { class: 'jour-l__quoi' }, e.quoi) : null,
        e.adresse ? el('div', { class: 'jour-l__adr' }, e.adresse) : null),
      e.itineraire ? el('div', { class: 'jour-l__droite' },
        el('a', { class: 'bt', href: e.itineraire, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Itinéraire vers ${e.adresse || e.nom}` }, icone('itineraire'), 'Itinéraire')) : null)))
    : el('p', { class: 'vide' }, agenda ? 'Aucun rendez-vous aujourd’hui.' : 'Aucun travail prévu aujourd’hui.');
  const c = carte('Aujourd’hui', { id: 'tdb-jour', droite: agenda ? el('a', { href: '#agenda' }, 'Agenda') : null }, corps, blocEquipe(a.equipe));
  const dm = j.demain || {};
  if (dm.nombre) {
    const quoi = agenda ? pluriel(dm.nombre, 'rendez-vous', 'rendez-vous') : pluriel(dm.nombre, 'travail prévu', 'travaux prévus');
    c.append(el('div', { class: 'demain' }, `Demain : ${quoi}` + (dm.premier ? `, premier à ${heure(dm.premier)}` : '')));
  }
  if (!agenda && a.aujourdhui && a.aujourdhui.date) liensEquipe(c, a.aujourdhui.date);
  return c;
}

// L'équipe du jour d'après les quarts publiés : « 8 h – 16 h · Marc · Déménagement · Camion 2 »
function blocEquipe(eq) {
  if (!eq) return null;
  const quarts = eq.quarts || [];
  const nb = eq.a_combler || 0;
  if (!quarts.length && !nb) return null;
  const doublon = new Set(quarts.map(q => prenom(q.employe)).filter((x, i, t) => t.indexOf(x) !== i));
  const nom = q => (doublon.has(prenom(q.employe)) ? q.employe : prenom(q.employe));
  // Une ligne par travail (mêmes heures, même travail, même camion) : « 8 h – 16 h · Samuel, Olivier, Maxime · … »
  const groupes = new Map();
  for (const q of quarts) {
    const k = [q.debut, q.fin, q.travail || '', q.camion || '', q.client || ''].join('|');
    if (!groupes.has(k)) groupes.set(k, { ...q, noms: [] });
    groupes.get(k).noms.push(nom(q));
  }
  const lignes = [...groupes.values()].map(q => {
    const parts = [`${heure(q.debut)} – ${heure(q.fin)}`, q.noms.join(', '), q.travail || null, q.camion || null].filter(Boolean);
    return el('li', { class: 'eq-l' }, parts.flatMap((x, i) => (i ? [el('span', { class: 'eq-sep', 'aria-hidden': 'true' }, ' · '), x] : [x])));
  });
  return el('div', { class: 'eq-jour' },
    el('h3', { class: 'petit-titre' }, 'Équipe du jour'),
    lignes.length ? el('ul', { class: 'eq-liste' }, lignes) : null,
    nb ? el('a', { class: 'eq-combler', href: '#employes/horaire' }, pluriel(nb, 'quart à combler', 'quarts à combler')) : null);
}

// ─── Comptes à recevoir ────────────────────────────────────────────────────
function blocComptes(zone, a) {
  const c = a.comptes || {};
  const ar = c.a_recevoir || { nombre: 0, total_cents: 0 };
  const rt = c.en_retard || { nombre: 0, total_cents: 0 };
  const r7 = c.recu_7j || { nombre: 0, total_cents: 0 };
  // Une demande qu'un virement Interac attend n'est montrée qu'une fois : dans le bloc Interac, pas dans la liste
  const attendues = new Map();
  for (const v of c.a_confirmer || []) if (v.demande && v.demande.id) attendues.set(v.demande.id, v.demande.montant_cents || 0);
  const aConfirmer = { nombre: attendues.size, total_cents: [...attendues.values()].reduce((t, x) => t + x, 0) };
  const detail = el('div', { class: 'detail' });
  if (ar.nombre) {
    detail.append(pluriel(ar.nombre, 'demande de paiement', 'demandes de paiement'));
    if (rt.nombre) detail.append(', dont ', el('b', null, `${nombre(rt.nombre)} en retard (${argent(rt.total_cents)})`));
    // « À confirmer » n'est pas un retard : en ambre, pas en rouge
    if (aConfirmer.nombre) detail.append(', dont ', el('b', { class: 'att' }, `${nombre(aConfirmer.nombre)} à confirmer (${argent(aConfirmer.total_cents)})`));
  } else {
    detail.append('Aucun paiement en attente.');
  }
  const morceaux = [el('div', { class: 'cr-total' }, el('div', { class: 'lb' }, 'À recevoir'),
    el('div', { class: 'grand num' }, argent(ar.total_cents)), detail)];
  for (const v of c.a_confirmer || []) {
    morceaux.push(el('div', { class: 'cr-virement' },
      el('div', { class: 'lb' }, 'Virement Interac à confirmer'),
      el('div', { class: 'l1' },
        el('b', { class: 'num' }, `${argent(v.montant_cents)}`),
        el('button', {
          type: 'button', class: 'bt t', dataset: { garde: 'v-' + v.id },
          on: { click: () => virementInterac({ ip: v, apres: () => relire(zone) }) },
        }, 'Confirmer')),
      el('div', { class: 'l2' }, `De ${v.de} · ${quand(v.quand)}`),
      el('div', { class: 'l2' }, v.demande ? `Demande du ${jourMois(v.demande.quand)} · ${v.demande.nom}` : 'Aucune demande correspondante')));
  }
  for (const l of (c.lignes || []).filter(x => !attendues.has(x.dp) && x.etat !== 'a_confirmer')) {
    morceaux.push(el('a', { class: 'cr-ligne', href: '#client/' + l.id },
      el('span', { class: 'nm' }, l.nom),
      el('span', { class: 'mt num' }, argent(l.montant_cents)),
      el('span', { class: 'sb' }, `Demandée le ${jourMois(l.quand)}` + (l.relance ? ` · relance ${jourSemaine(l.relance, true)}` : '')),
      pastillePaiement(l.etat)));
  }
  morceaux.push(el('div', { class: 'cr-recu' }, el('span', null, 'Reçu ces 7 derniers jours'), el('b', { class: 'num' }, argent(r7.total_cents))));
  return carte('Comptes à recevoir', { id: 'tdb-comptes', droite: el('a', { href: '#paiements' }, 'Paiements') }, morceaux);
}

// ─── Résultats des 7 derniers jours ────────────────────────────────────────
const majuscule = t => t.charAt(0).toUpperCase() + t.slice(1);

function tuile(lb, vl, sd = null, classe = '') {
  return el('div', { class: classe }, el('div', { class: 'lb' }, lb), el('div', { class: 'vl num' + (classe.includes('moyen') ? ' moyen' : '') }, vl),
    sd ? el('div', { class: 'sd' }, sd) : null);
}

function blocResultats(a) {
  const s = a.semaine || {};
  const dem = s.demandes || { total: 0 };
  const pay = s.paiements || { nombre: 0, total_cents: 0 };
  const tuiles = [];
  if (s.appels) {
    tuiles.push(tuile('Demandes reçues', nombre(dem.total)));
    tuiles.push(tuile('Appels répondus', nombre(s.appels.repondus), s.appels.hors_heures ? `${nombre(s.appels.hors_heures)} hors des heures d’ouverture` : null));
    tuiles.push(tuile('Rendez-vous pris', nombre(s.appels.rendez_vous), s.appels.urgences ? pluriel(s.appels.urgences, 'urgence transférée', 'urgences transférées') : null));
    tuiles.push(tuile('Paiements reçus', argent(pay.total_cents), pluriel(pay.nombre, 'paiement', 'paiements'), 'moyen'));
  } else {
    tuiles.push(tuile('Demandes reçues', nombre(dem.total)));
    tuiles.push(tuile('Nouveaux clients', nombre(s.nouveaux_clients || 0)));
    tuiles.push(tuile('Paiements reçus', argent(pay.total_cents), pluriel(pay.nombre, 'paiement', 'paiements'), 'moyen large'));
  }
  const sources = ['formulaire', 'chatbot', 'manuel', 'appel', 'texto'].filter(k => dem[k]);
  const max = Math.max(1, ...sources.map(k => dem[k]));
  const c = carte('Résultats des 7 derniers jours', { id: 'tdb-resultats' }, el('div', { class: 'res-grille res-semaine' }, tuiles));
  if (sources.length) {
    c.append(el('div', { class: 'res-sources' },
      el('h3', null, 'Demandes par source'),
      el('div', { class: 'barres' }, sources.map(k => el('div', { class: 'b' },
        el('span', null, SOURCES[k]),
        el('i', { class: dem[k] === max ? 'f' : '', style: { '--part': `${Math.max(2, Math.round(dem[k] / max * 100))}%` } }),
        el('b', { class: 'num' }, nombre(dem[k])))))));
  }
  c.append(el('div', { class: 'res-pied' },
    el('span', null, s.du && s.au ? avecExposant(majuscule(periode(s.du, s.au))) : ''),
    el('a', { class: 'lien', href: '#rapport' }, 'Rapport mensuel')));
  return c;
}
