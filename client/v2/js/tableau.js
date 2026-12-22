// Tableau de bord : « Demandes à traiter », « Aujourd'hui » (travaux ou rendez-vous du jour, avec l'équipe
// prévue), « Comptes à recevoir », puis le mot de l'équipe et « Pour bien démarrer » (contrat §5 accueil, §11).
// Les chiffres de la semaine (GET /portal/espace/accueil → semaine) ne sont plus montrés ici : le Rapport les a.
import { etat } from './etat.js';
import {
  el, vider, icone, carte, enteteEcran, squelette, erreurEcran, argent, nombre, heure, jourMois, jourLong,
  maintenant, cleJour, ecartJours, pluriel, prenom, pastilleUrgence, avecExposant, itineraire, annoncer, refermer,
} from './ui.js';
import { chargerAccueil, chargerParametres, accueilConnu } from './donnees.js';
import { boutonAppeler, boutonCourriel, boutonTraite, appeleTexte } from './actions.js';
import { glisserPourTraiter } from './glisser.js';
import { virementInterac } from './feuilles.js';
import { bandeauInstallation } from './installer.js';
import { carteMot, agendaRelie, carteDemarrer } from './fusion.js';
import { lire } from './api.js';
import { minutes, dureeQuart, hhmm } from './horaires.js';
import { liensEquipe } from './demenagements.js';

// « Lundi 7 décembre » : la date du jour, sans l'année
function dateDuJour() {
  const t = jourLong(maintenant());
  return avecExposant(t.charAt(0).toUpperCase() + t.slice(1));
}

// « 8 h 12 » aujourd'hui, « Hier », puis « 3 déc. », comme une boîte de courriel
function quandCourt(d) {
  if (!d) return '';
  const n = ecartJours(d);
  return n === 0 ? heure(d) : n === 1 ? 'Hier' : jourMois(d);
}

// Le dernier Tableau connu tout de suite (celui de cette ouverture, sinon celui gardé sur l'appareil), puis la réponse
// du serveur, qui ne redessine que si quelque chose a changé. Si elle tarde ou ne vient pas, l'heure de ce qui est
// montré prend la place de la date, sous le titre : rien ne bouge sous le doigt.
export async function afficher(zone, args, vivant) {
  const connu = accueilConnu();
  if (connu) {
    montrer(zone, connu.a);
    if (!etat.accueil || Date.now() - etat.accueilLu >= 15000) mettreAJour(zone, connu.t, vivant);
    return;
  }
  vider(zone, enteteEcran('Tableau de bord', { sous: dateDuJour() }),
    bandeauInstallation(),
    el('div', { class: 'tdb' },
      el('div', { class: 'pile' }, squelette(4), squelette(3)),
      el('div', { class: 'pile' }, squelette(3))));
  try {
    const a = await chargerAccueil();
    if (vivant()) montrer(zone, a);
  } catch (e) {
    if (vivant()) erreurEcran(zone, e, () => afficher(zone, args, vivant));
  }
}

async function mettreAJour(zone, t, vivant) {
  const tarde = setTimeout(() => { if (vivant()) dater(zone, `Données de ${heure(t)}, mise à jour en cours`); }, 1500);
  try {
    const a = await chargerAccueil();
    if (vivant()) montrer(zone, a);
  } catch (e) {
    if (!vivant()) return;
    const reseau = e.code === 'reseau' || e.code === 'delai';
    dater(zone, `${reseau ? 'Hors ligne, données' : 'Données'} de ${heure(t)}`);
    if (!reseau) annoncer(e.message, { erreur: true });
  } finally {
    clearTimeout(tarde);
  }
}

export const rafraichir = afficher;

function dater(zone, texte = '') {
  const sous = zone.querySelector('.entete .sous');
  if (sous) vider(sous, texte || dateDuJour());
}

// Chaque Tableau dessiné et l'empreinte de ce qu'il montre : une lecture qui n'apporte rien de neuf (toutes les
// minutes) ne touche pas l'écran, donc ni un appui en cours, ni un menu, ni le focus.
const dessines = new WeakMap();
const empreinte = a => JSON.stringify([a.a_traiter, a.aujourdhui, a.comptes, a.equipe, a.drapeaux,
  etat.fusion && etat.fusion.mot, agendaRelie(), cleJour(maintenant())]);

function montrer(zone, a) {
  const grille = zone.querySelector('.tdb');
  if (!grille || dessines.get(grille) !== empreinte(a)) { construire(zone, a); return; }
  dater(zone);
  if (agendaRelie() && !jourGoogleFrais()) completerJour(zone);
}

// Relit l'accueil et redessine : après « Traité », et après « Annuler » (`focus` : la personne revenue,
// qui reprend le focus s'il s'est perdu avec le message du bas).
export async function relire(zone, args = [], vivant = () => true, focus = '') {
  try {
    const a = await chargerAccueil();
    if (etat.route.nom !== 'tableau' || !vivant()) return;
    montrer(zone, a);
    const actif = document.activeElement;
    if (focus && (!actif || actif === document.body)) {
      const n = zone.querySelector(`[data-garde="n-${focus}"]`);
      if (n) n.focus();
    }
  } catch (e) { /* l'écran garde ce qu'il montre */ }
}

// Ordinateur : à gauche ce qui demande un geste (demandes, journée), à droite les comptes ; dessous, le mot de
// l'équipe et « Pour bien démarrer ». Téléphone : le même ordre, l'un sous l'autre. Un bloc vide n'est pas dessiné.
function construire(zone, a) {
  const redessiner = () => { if (etat.route.nom === 'tableau' && etat.accueil) construire(zone, etat.accueil); };
  const demarrer = el('div', { class: 'tdb-zone' }, carteDemarrer(etat.parametres, redessiner));
  if (!etat.parametres) {
    chargerParametres().then(p => { if (document.contains(demarrer)) vider(demarrer, carteDemarrer(p, redessiner)); }, () => {});
  }
  const focusId = document.activeElement && document.activeElement.closest && document.activeElement.closest('[data-garde]')
    ? document.activeElement.closest('[data-garde]').dataset.garde : '';
  const grille = el('div', { class: 'tdb' },
    el('div', { class: 'pile' },
      blocTraiter(zone, a),
      el('div', { class: 'tdb-zone', id: 'tdb-jour-zone' }, blocAujourdhui(a, jourGoogleFrais()))),
    el('div', { class: 'pile tdb-cote' }, blocComptes(zone, a)));
  dessines.set(grille, empreinte(a));
  vider(zone,
    enteteEcran('Tableau de bord', { sous: dateDuJour() }),
    bandeauInstallation(),                              // téléphone : « Installer », masquable
    grille,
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
// Liste vide : une fin nette (loi pic-fin), « Tout est traité. » avec un crochet, plutôt qu'un manque
const toutTraite = () => el('p', { class: 'vide fini' }, icone('check'), 'Tout est traité.');

function blocTraiter(zone, a) {
  const t = a.a_traiter || { total: 0, personnes: [] };
  const personnes = (t.personnes || []).slice(0, MAX_ACCUEIL);
  const urgences = (t.personnes || []).filter(p => p.urgence).length;
  const corps = personnes.length
    ? el('div', { class: 'att-liste' }, personnes.map(p => ligneAttente(zone, p)))
    : toutTraite();
  const c = carte('Demandes à traiter', { compte: t.total || null, id: 'tdb-traiter' }, corps);
  if (urgences && c.querySelector('.cpt')) c.querySelector('.cpt').classList.add('urg');
  if ((t.total || 0) > personnes.length) {
    c.append(el('div', { class: 'pied-lien' }, el('a', { class: 'lien', href: '#clients/a_traiter' }, `Voir les ${nombre(t.total)} demandes`)));
  }
  return c;
}

// Une demande : le nom, ce qu'elle veut, d'où et quand elle est venue. Un seul geste en bouton (Appeler, ou
// Écrire s'il n'y a qu'un courriel) ; Texto (ou Répondre dans l'app) et « Traité » en icônes discrètes.
function ligneAttente(zone, p) {
  const appele = el('span', { class: 'att__appele', hidden: !p.appele_le }, icone('tel-sortant'), appeleTexte(p.appele_le));
  const ligne = el('div', { class: 'att', dataset: { id: p.id } },
    el('div', { class: 'att__texte' },
      el('div', { class: 'att__nom' },
        el('a', { href: '#client/' + p.id, dataset: { garde: 'n-' + p.id } }, p.nom),
        p.urgence ? pastilleUrgence() : null),
      p.apercu && p.apercu !== p.raison ? el('p', { class: 'att__apercu' }, p.apercu) : null,
      el('div', { class: 'att__meta' },
        el('span', null, [p.urgence ? '' : p.raison, quandCourt(p.quand)].filter(Boolean).join(', ')),
        appele)));
  ligne.append(actionsAttente(zone, ligne, p, appele));
  return ligne;
}

// L'icône seule au téléphone ; à l'ordinateur, le mot à côté (comme « Traité » dans la fiche). Le nom complet
// reste dans aria-label, qui commence par le mot visible.
const motVisible = mot => el('span', { class: 'att__mot', 'aria-hidden': 'true' }, mot);
const lienIcone = (href, nom, titre, libelle) => el('a', { class: 'bt q ic avec-mot', href, title: titre, 'aria-label': libelle }, icone(nom), motVisible(titre));

function actionsAttente(zone, ligne, p, appele) {
  const actions = el('div', { class: 'att__actions' });
  const parNumero = !!p.numero && p.action !== 'courriel';
  if (parNumero) {
    actions.append(boutonAppeler(p, {
      classe: 'bt',
      surAppel: iso => { p.appele_le = iso; appele.hidden = false; vider(appele, icone('tel-sortant'), appeleTexte(iso)); },
    }));
  } else if (p.courriel) {
    actions.append(boutonCourriel(p, { libelle: 'Écrire', classe: 'bt' }));
  }
  if (p.repondre) actions.append(lienIcone(`#client/${p.id}/repondre`, 'sms', 'Répondre', `Répondre à ${p.nom}`));
  else if (parNumero) actions.append(lienIcone('sms:' + p.numero, 'sms', 'Texto', `Texto à ${p.nom}`));
  // « Traité » de actions.js (le message du bas garde son « Annuler ») : la ligne part tout de suite, sans
  // attendre le serveur (loi de Doherty) ; l'écran est relu quand le serveur a répondu, et la ligne revient
  // s'il a refusé.
  let photo = null;
  const traite = boutonTraite(p, {
    classe: 'bt q ic avec-mot',
    avant: () => { photo = etat.accueil ? JSON.parse(JSON.stringify(etat.accueil)) : null; retirer(zone, ligne, p); },
    apres: () => relire(zone),
    echec: () => remettre(zone, photo, p),
  });
  for (const n of [...traite.childNodes]) if (n.nodeType === Node.TEXT_NODE) n.remove();
  traite.append(motVisible('Traité'));
  traite.title = 'Traité';
  actions.append(traite);
  glisserPourTraiter(ligne, traite);
  return actions;
}

// « Traité » refusé : la ligne revient, avec le focus sur son nom. Le serveur fait foi ; s'il ne répond pas,
// l'accueil d'avant le geste.
async function remettre(zone, photo, p) {
  try { await chargerAccueil(); } catch (e) {
    if (photo) { etat.accueil = photo; try { etat.surAccueil(photo); } catch (x) { /* la coquille suivra */ } }
  }
  if (etat.route.nom !== 'tableau' || !etat.accueil) return;
  construire(zone, etat.accueil);
  const n = zone.querySelector(`[data-garde="n-${p.id}"]`);
  if (n) n.focus();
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
  const nomSuivant = suivant && suivant.querySelector('[data-garde]');
  const garde = nomSuivant ? nomSuivant.dataset.garde : '';
  const auDoigt = ligne.classList.contains('glissee');                         // glisser.js : déjà partie, et aucun focus à garder
  ligne.classList.add('sortie');
  setTimeout(() => {
    const carteT = ligne.closest('.carte');
    const enPlace = !!carteT && document.contains(carteT);
    if (enPlace) {
      refermer([...zone.querySelectorAll('.att, .carte, .mot-bandeau')], () => {
        ligne.remove();
        const cpt = carteT.querySelector('.cpt');
        if (cpt && a) { cpt.textContent = nombre(a.a_traiter.total); cpt.hidden = !a.a_traiter.total; }
        const liste = carteT.querySelector('.att-liste');
        if (liste && !liste.children.length) liste.replaceWith(toutTraite());
      });
      if (a) dessines.set(zone.querySelector('.tdb'), empreinte(a));          // déjà à l'écran : la réponse du serveur n'y touche plus
    }
    if (auDoigt) return;
    // Le focus va à la demande suivante (ou à la carte). Si l'écran a déjà été redessiné (le serveur a
    // répondu avant la fin du glissement), seulement si le focus s'est perdu avec le bouton.
    const actif = document.activeElement;
    if (!enPlace && actif && actif !== document.body) return;
    const cible = (garde && document.querySelector(`#ecran [data-garde="${garde}"]`)) || document.getElementById('tdb-traiter');
    if (cible) { if (cible.id) cible.setAttribute('tabindex', '-1'); cible.focus({ preventScroll: true }); }
  }, auDoigt ? 0 : 280);
}

// ─── Aujourd'hui ───────────────────────────────────────────────────────────
// Un travail, un rendez-vous ou une équipe = une seule ligne : l'heure, le client, ce qu'il y a à faire et
// l'équipe prévue. Fusion : avec l'agenda Google relié, « Aujourd'hui » montre TOUT l'agenda du jour
// (rendez-vous personnels, ceux planifiés dans l'app, ceux de l'agent), lu dans GET /portal/espace/fusion/agenda.
const JOUR_GOOGLE_MS = 60000;
const jourGoogleFrais = () => (agendaRelie() && etat.jourGoogle && Date.now() - etat.jourGoogle.t < JOUR_GOOGLE_MS
  ? etat.jourGoogle.r : null);

async function completerJour(zone) {
  try {
    const r = await lire('/portal/espace/fusion/agenda?jours=2');
    etat.jourGoogle = { t: Date.now(), r };
    const z = zone.querySelector('#tdb-jour-zone');
    if (z && etat.route.nom === 'tableau' && etat.accueil) vider(z, blocAujourdhui(etat.accueil, r));
  } catch (e) { /* agenda muet : la carte garde ce que dit l'accueil */ }
}

function depuisGoogle(g) {
  const [auj, dem] = g.jours || [];
  const vue = rv => ({
    heure: rv.journee ? '' : rv.heure, journee: !!rv.journee, nom: rv.nom || rv.titre || 'Rendez-vous', id: rv.id || null,
    quoi: rv.motif || (rv.source === 'agent' ? 'Pris par l’agent répondeur' : ''), adresse: rv.adresse, itineraire: rv.itineraire,
    source: 'agenda',
  });
  const demain = (dem && dem.rendez_vous) || [];
  const premier = demain.find(rv => !rv.journee);
  return { elements: ((auj && auj.rendez_vous) || []).map(vue), demain: { nombre: demain.length, premier: premier ? premier.heure : null } };
}

// « 08:30 » ↔ minutes depuis minuit ; la fin d'un quart de nuit passe au lendemain (22 h – 6 h)
// L'équipe du jour (quarts publiés) : une ligne par client (`client` = son id pe_…, comme `id` d'une demande
// datée), avec le début le plus tôt, la fin la plus tard, les prénoms et les camions ; les quarts sans client,
// une ligne par travail (mêmes heures, même travail, même camion).
function equipesDuJour(eq) {
  const quarts = ((eq && eq.quarts) || []).filter(q => q.debut && q.fin);
  const doublon = new Set(quarts.map(q => prenom(q.employe)).filter((x, i, t) => t.indexOf(x) !== i));
  const nom = q => (doublon.has(prenom(q.employe)) ? q.employe : prenom(q.employe));
  const groupes = new Map();
  for (const q of quarts) {
    const k = q.client ? 'pe:' + q.client : ['t', q.debut, q.fin, q.travail || '', q.camion || ''].join('|');
    const a = minutes(q.debut);
    const b = a + dureeQuart(q.debut, q.fin);
    if (!groupes.has(k)) groupes.set(k, { client: q.client || '', travail: q.travail || '', adresse: q.adresse || '', arrivee: q.arrivee || '', a, b, noms: [], camions: [] });
    const g = groupes.get(k);
    g.a = Math.min(g.a, a);
    g.b = Math.max(g.b, b);
    if (nom(q) && !g.noms.includes(nom(q))) g.noms.push(nom(q));
    if (q.camion && !g.camions.includes(q.camion)) g.camions.push(q.camion);
  }
  return groupes;
}

// Les lignes du jour : chaque élément de l'accueil (ou de l'agenda Google) avec l'équipe de son client ; un
// travail daté prend les heures de son équipe, un rendez-vous garde la sienne. Puis les équipes sans élément.
function journee(j, eq) {
  const groupes = equipesDuJour(eq);
  const lignes = (j.elements || []).map(e => {
    const g = e.id ? groupes.get('pe:' + e.id) || null : null;
    if (g) groupes.delete('pe:' + e.id);
    const heuresEquipe = !!g && e.source !== 'agenda';
    return {
      debut: heuresEquipe ? hhmm(g.a) : e.heure || null, fin: heuresEquipe ? hhmm(g.b) : null, journee: !!e.journee,
      id: e.id || null, nom: e.nom, quoi: e.quoi || '', adresse: e.adresse || '', itineraire: e.itineraire || null,
      demande: e.source === 'demande' && !!e.id, equipe: g,
    };
  });
  for (const g of groupes.values()) {
    lignes.push({
      debut: hhmm(g.a), fin: hhmm(g.b), journee: false, id: g.client || null, nom: g.travail || 'Quart',
      quoi: g.arrivee ? [g.adresse, g.arrivee].filter(Boolean).join(' → ') : '', adresse: g.adresse, itineraire: g.adresse ? itineraire(g.adresse) : null,
      demande: false, equipe: g,
    });
  }
  return lignes.sort((x, y) => (!x.debut - !y.debut) || String(x.debut || '').localeCompare(String(y.debut || ''))
    || String(x.nom).localeCompare(String(y.nom), 'fr'));
}

function ligneJour(x) {
  const h = x.debut
    ? el('div', { class: 'jour-l__h' }, heure(x.debut), x.fin ? el('span', { class: 'jour-l__fin' }, `à ${heure(x.fin)}`) : null)
    : el('div', { class: 'jour-l__h sans' }, x.journee ? 'Toute la journée' : 'Heure à fixer');
  // Le trajet (« Vieux-Montréal → Griffintown ») dit déjà où : l'adresse n'est répétée que sans lui
  const trajet = x.quoi.includes('→');
  const eq = x.equipe;
  return el('div', { class: 'jour-l', dataset: x.demande && !eq ? { source: 'demande', id: x.id } : null },
    h,
    el('div', { class: 'jour-l__c' },
      x.id ? el('a', { class: 'jour-l__nom', href: '#client/' + x.id }, x.nom) : el('span', { class: 'jour-l__nom' }, x.nom),
      x.quoi ? el('div', { class: 'jour-l__quoi' }, x.quoi) : null,
      x.adresse && !trajet ? el('div', { class: 'jour-l__adr' }, x.adresse) : null,
      eq && eq.noms.length ? el('div', { class: 'jour-l__eq' }, icone('equipe'), el('span', null, eq.noms.join(', ') + (eq.camions.length ? ` (${eq.camions.join(', ')})` : ''))) : null),
    x.itineraire ? el('div', { class: 'jour-l__droite' },
      el('a', {
        class: 'bt q ic', href: x.itineraire, target: '_blank', rel: 'noopener noreferrer',
        title: 'Itinéraire', 'aria-label': `Itinéraire vers ${x.adresse || x.nom}`,
      }, icone('itineraire'))) : null);
}

function blocAujourdhui(a, g = null) {
  const j = g ? depuisGoogle(g) : (a.aujourdhui || { elements: [], demain: { nombre: 0 } });
  const agenda = !!g || !!(a.drapeaux && a.drapeaux.agenda);
  const lignes = journee(j, a.equipe);
  const aCombler = (a.equipe && a.equipe.a_combler) || 0;
  const dm = j.demain || {};
  if (!lignes.length && !dm.nombre && !aCombler) return null;          // rien aujourd'hui ni demain : pas de carte
  const corps = lignes.length
    ? el('div', { class: 'jour-liste' }, lignes.map(ligneJour))
    : el('p', { class: 'vide' }, agenda ? 'Aucun rendez-vous aujourd’hui.' : 'Aucun travail prévu aujourd’hui.');
  const c = carte('Aujourd’hui', { id: 'tdb-jour', droite: agenda ? el('a', { href: '#agenda' }, 'Agenda') : null }, corps);
  if (aCombler) {
    c.append(el('div', { class: 'jour-pied' },
      el('a', { class: 'lien', href: '#employes/horaire' }, pluriel(aCombler, 'quart à combler', 'quarts à combler'))));
  }
  if (dm.nombre) {
    const quoi = agenda ? pluriel(dm.nombre, 'rendez-vous', 'rendez-vous') : pluriel(dm.nombre, 'travail prévu', 'travaux prévus');
    c.append(el('div', { class: 'demain' }, `Demain : ${quoi}` + (dm.premier ? `, premier à ${heure(dm.premier)}` : '')));
  }
  // Un travail daté sans équipe : « Assigner l'équipe » (demenagements.js ne lit les déménagements que s'il y en a un)
  if (!agenda && a.aujourdhui && a.aujourdhui.date && c.querySelector('.jour-l[data-source="demande"]')) liensEquipe(c, a.aujourdhui.date);
  return c;
}

// ─── Comptes à recevoir ────────────────────────────────────────────────────
// Le total, ce qui est en retard ou à confirmer, et les virements Interac à confirmer (le seul geste ici).
// La liste des demandes est dans Paiements.
function blocComptes(zone, a) {
  const c = a.comptes || {};
  const ar = c.a_recevoir || { nombre: 0, total_cents: 0 };
  const rt = c.en_retard || { nombre: 0, total_cents: 0 };
  const virements = c.a_confirmer || [];
  if (!ar.nombre && !virements.length) return null;                     // rien à recevoir : pas de carte
  // Une demande qu'un virement Interac attend n'est comptée qu'une fois
  const attendues = new Set(virements.filter(v => v.demande && v.demande.id).map(v => v.demande.id));
  const parts = [];
  if (rt.nombre) parts.push(el('span', { class: 'cr-retard' }, `${nombre(rt.nombre)} en retard`));
  if (attendues.size) parts.push(el('span', { class: 'cr-confirmer' }, `${nombre(attendues.size)} à confirmer`));
  const resume = parts.length ? parts.flatMap((x, i) => (i ? [', ', x] : [x])) : [pluriel(ar.nombre, 'demande', 'demandes')];
  const morceaux = [];
  if (ar.nombre) {
    morceaux.push(el('div', { class: 'cr-tete' },
      el('div', { class: 'cr-somme num' }, argent(ar.total_cents)),
      el('div', { class: 'cr-resume' }, resume)));
  }
  for (const v of virements) morceaux.push(ligneVirement(zone, v));
  return carte('Comptes à recevoir', { id: 'tdb-comptes', droite: el('a', { href: '#paiements' }, 'Paiements') }, morceaux);
}

// « Karine Lefebvre » / « 2 150,00 $ par Interac, 7 h 56 », puis Vérifier
function ligneVirement(zone, v) {
  const nom = (v.demande && v.demande.nom) || v.de || 'Expéditeur inconnu';
  const de = v.de && v.de !== nom ? ` de ${v.de}` : '';
  return el('div', { class: 'cr-vir' },
    el('div', { class: 'cr-vir__t' },
      el('div', { class: 'cr-vir__l1' }, nom),
      el('div', { class: 'cr-vir__l2' }, el('b', { class: 'num' }, argent(v.montant_cents)),
        ` par Interac${de}, ${v.demande ? quandCourt(v.quand) : 'sans demande correspondante'}`)),
    el('button', {
      type: 'button', class: 'bt', dataset: { garde: 'v-' + v.id }, 'aria-label': `Vérifier le virement Interac de ${v.de || nom}`,
      on: { click: () => virementInterac({ ip: v, apres: () => relire(zone) }) },
    }, 'Vérifier'));
}
