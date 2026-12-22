// Agenda. Version fusion : si l'agenda Google du commerce est relié (fusion.agenda), l'écran lit
// GET /portal/espace/fusion/agenda (tous les événements, ceux de l'agent répondeur comme ceux du patron)
// et « Rendez-vous » en ajoute un ; sinon, l'agenda de l'agent répondeur comme dans l'app de base.
// La carte « Connecter mon agenda Google » (fusion.carteGoogle) s'ajoute quand le serveur l'offre.
import { el, vider, icone, carte, enteteEcran, squelette, erreurEcran, heure, jourSemaine, nombre, retourPlus, annoncer } from './ui.js';
import { listeConnue, relireListe } from './donnees.js';
import { etat } from './etat.js';
import { agendaRelie, planifier, annulerRdv, chargerFusion, carteGoogle, google } from './fusion.js';

const JOURS = 30;
const RAPPELS = { prevu: 'Rappel par texto prévu', envoye: 'Rappel envoyé', annule: 'Rappel annulé', echec: 'Rappel non envoyé', courriel: 'Rappel par courriel la veille' };
const SOURCES = { agent: 'Pris par l’agent répondeur', app: 'Planifié dans l’app', agenda: 'Dans Google Agenda' };

export async function afficher(zone, args, vivant) {
  if (!etat.fusion) {                                // 1re ouverture sur cet appareil : quel agenda lire ?
    vider(zone, retourPlus('agenda'), enteteEcran('Agenda', { sous: `${JOURS} prochains jours` }), el('div', { class: 'pile' }, squelette(3), squelette(2)));
    await chargerFusion();
    if (!vivant()) return;
  }
  const relie = agendaRelie();
  const recharger = () => afficher(zone, args, vivant);
  const entete = () => enteteEcran('Agenda', {
    sous: `${JOURS} prochains jours`,
    actions: relie ? el('button', { type: 'button', class: 'bt p', on: { click: () => planifier({ apres: recharger }) } }, icone('ajout'), 'Nouveau rendez-vous') : null,
  });
  // Ni agenda Google ni agent qui réserve : seulement l'offre de connecter son agenda
  if (!relie && !(etat.drapeaux || {}).agenda) {
    vider(zone, retourPlus('agenda'), entete(), carteGoogle(recharger) || el('div', { class: 'carte' }, el('p', { class: 'vide' }, 'Aucun agenda n’est relié à votre espace.')));
    return;
  }
  // La carte Google : en haut pour offrir de le connecter, en bas pour dire lequel est connecté
  const g = google();
  const offre = !g.relie ? carteGoogle(recharger) : null;
  const statut = g.relie ? carteGoogle(recharger) : null;
  const chemin = (relie ? '/portal/espace/fusion/agenda?jours=' : '/portal/espace/agenda?jours=') + JOURS;
  const connu = listeConnue(chemin);
  if (connu) montrer(zone, connu, entete, relie, recharger, offre, statut);
  else vider(zone, retourPlus('agenda'), entete(), offre, el('div', { class: 'pile' }, squelette(3), squelette(2)));
  const charger = async () => {
    try {
      const r = await relireListe(chemin);
      if (r && vivant()) montrer(zone, r, entete, relie, recharger, offre, statut);
    } catch (e) {
      if (!vivant()) return;
      if (connu) annoncer(e.message, { erreur: true }); else erreurEcran(zone, e, charger);
    }
  };
  const lecture = charger();
  if (!connu) await lecture;                           // déjà lu : montré tout de suite, la réponse le corrigera
}

export const rafraichir = afficher;

function ligne(rv, relie, recharger) {
  // Dépôt payé : reservations.py renomme l'événement « Réservé — <nom> (<forfait>) »
  const reserve = /^Réservé(\s|$)/.test(rv.titre || '');
  const nom = rv.id ? el('a', { class: 'nm', href: '#client/' + rv.id }, rv.nom || rv.titre) : el('span', { class: 'nm' }, rv.nom || rv.titre || 'Rendez-vous');
  const boutons = [];
  if (rv.itineraire) {
    boutons.push(el('a', { class: 'bt', href: rv.itineraire, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Itinéraire vers ${rv.adresse || rv.nom}` }, icone('itineraire'), 'Itinéraire'));
  }
  if (relie && rv.annulable) {
    boutons.push(el('button', { type: 'button', class: 'bt', 'aria-label': `Retirer le rendez-vous de ${rv.nom || rv.titre}`, on: { click: () => annulerRdv(rv, recharger) } }, icone('annuler'), 'Retirer'));
  }
  return el('div', { class: 'ag-l' },
    el('div', { class: 'h' }, rv.journee ? 'Toute la journée' : heure(rv.heure), !rv.journee && rv.fin ? el('span', null, ` à ${heure(rv.fin)}`) : null),
    el('div', { class: 'ag-c' },
      reserve ? el('div', { class: 'ag-nm' }, nom, el('span', { class: 'st ac' }, 'Réservé')) : nom,
      rv.motif ? el('div', { class: 'mo' }, rv.motif) : (rv.id && rv.titre && !rv.titre.includes(rv.nom || '§') ? el('div', { class: 'mo' }, rv.titre) : null),
      rv.adresse ? el('div', { class: 'ad' }, rv.adresse) : null,
      rv.rappel ? el('div', { class: 'rp' }, icone('horloge'),
        rv.rappel.etat === 'prevu' ? `${RAPPELS.prevu} : ${jourSemaine(rv.rappel.du, true)}` : (RAPPELS[rv.rappel.etat] || 'Rappel')) : null,
      relie && rv.source ? el('div', { class: 'rp' }, SOURCES[rv.source] || '') : null),
    boutons.length ? el('div', { class: 'ag-d' }, boutons) : null);
}

function montrer(zone, r, entete, relie, recharger, offre = null, statut = null) {
  const jours = (r.jours || []).filter(j => (j.rendez_vous || []).length);
  const total = jours.reduce((s, j) => s + j.rendez_vous.length, 0);
  const corps = jours.length
    ? jours.map(j => carte(j.titre, { compte: j.rendez_vous.length, classe: 'ag-jour' }, j.rendez_vous.map(rv => ligne(rv, relie, recharger))))
    : [el('div', { class: 'carte' }, el('p', { class: 'vide' }, `Aucun rendez-vous dans les ${JOURS} prochains jours.`),
      relie ? el('p', { class: 'vide' }, 'Touchez « Nouveau rendez-vous » pour planifier une rencontre avec un client : elle s’ajoute à votre agenda Google.') : null)];
  const tete = entete();
  if (total) {
    const sous = tete.querySelector('p, .sous, span');
    if (sous) sous.textContent = `${nombre(total)} rendez-vous dans les ${JOURS} prochains jours`;
  }
  vider(zone, retourPlus('agenda'), tete, offre, ...corps, statut);
}
