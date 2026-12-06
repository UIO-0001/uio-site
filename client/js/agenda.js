// Agenda (commerce avec l'agent répondeur et son agenda) : les rendez-vous des 14 prochains jours,
// tels qu'ils sont dans l'agenda Google, avec leur rappel de la veille et l'itinéraire.
import { el, vider, icone, carte, enteteEcran, squelette, erreurEcran, heure, jourSemaine, nombre } from './ui.js';
import { lire } from './api.js';

const JOURS = 14;
const RAPPELS = { prevu: 'Rappel par texto prévu', envoye: 'Rappel envoyé', annule: 'Rappel annulé', echec: 'Rappel non envoyé' };

export async function afficher(zone, args, vivant) {
  vider(zone, enteteEcran('Agenda', { sous: `${JOURS} prochains jours` }), el('div', { class: 'pile' }, squelette(3), squelette(2)));
  const charger = async () => {
    try {
      const r = await lire('/portal/espace/agenda?jours=' + JOURS);
      if (!vivant()) return;
      montrer(zone, r);
    } catch (e) {
      if (vivant()) erreurEcran(zone, e, charger);
    }
  };
  await charger();
}

export const rafraichir = afficher;

function montrer(zone, r) {
  const jours = (r.jours || []).filter(j => (j.rendez_vous || []).length);
  const total = jours.reduce((s, j) => s + j.rendez_vous.length, 0);
  const corps = jours.length
    ? jours.map(j => carte(j.titre, { compte: j.rendez_vous.length, classe: 'ag-jour' },
      j.rendez_vous.map(rv => el('div', { class: 'ag-l' },
        el('div', { class: 'h' }, heure(rv.heure), rv.fin ? el('span', null, ` à ${heure(rv.fin)}`) : null),
        el('div', { class: 'ag-c' },
          rv.id ? el('a', { class: 'nm', href: '#client/' + rv.id }, rv.nom) : el('span', { class: 'nm' }, rv.nom),
          rv.motif ? el('div', { class: 'mo' }, rv.motif) : null,
          rv.adresse ? el('div', { class: 'ad' }, rv.adresse) : null,
          rv.rappel ? el('div', { class: 'rp' }, icone('horloge'),
            rv.rappel.etat === 'prevu' ? `${RAPPELS.prevu} : ${jourSemaine(rv.rappel.du, true)}` : (RAPPELS[rv.rappel.etat] || 'Rappel')) : null),
        rv.itineraire ? el('div', { class: 'ag-d' },
          el('a', { class: 'bt', href: rv.itineraire, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Itinéraire vers ${rv.adresse || rv.nom}` }, icone('itineraire'), 'Itinéraire')) : null))))
    : [el('div', { class: 'carte' }, el('p', { class: 'vide' }, `Aucun rendez-vous dans les ${JOURS} prochains jours.`))];
  vider(zone, enteteEcran('Agenda', { sous: total ? `${nombre(total)} rendez-vous · ${JOURS} prochains jours` : `${JOURS} prochains jours` }), ...corps);
}
