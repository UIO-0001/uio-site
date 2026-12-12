// Paiements : totaux, vues « À recevoir », « À confirmer » (virements Interac), « Reçus » (30 jours).
import { etat } from './etat.js';
import {
  el, vider, carte, enteteEcran, squelette, erreurEcran, argent, nombre, quandPhrase, jourMois, jourSemaine,
  pastillePaiement, MOYENS, pluriel, maintenant,
} from './ui.js';
import { lire } from './api.js';
import { virementInterac } from './feuilles.js';

const VUES = [['a_recevoir', 'À recevoir'], ['a_confirmer', 'À confirmer'], ['recus', 'Reçus']];

export async function afficher(zone, args, vivant) {
  const vue = VUES.some(([k]) => k === args[0]) ? args[0] : 'a_recevoir';
  const kpis = el('div', { class: 'kpis' }, [1, 2, 3, 4].map(() => el('div', { class: 'carte kpi' }, el('div', { class: 'squelette' }, el('i'), el('i')))));
  const vues = el('div', { class: 'puces vues', role: 'group', 'aria-label': 'Vue' },
    VUES.map(([k, t]) => el('button', {
      type: 'button', 'aria-pressed': String(k === vue), dataset: { vue: k },
      on: { click: () => { location.hash = k === 'a_recevoir' ? '#paiements' : '#paiements/' + k; } },
    }, t, el('small', { class: 'num' }))));
  const liste = el('div', { class: 'cl-zone' }, squelette(4));
  vider(zone, enteteEcran('Paiements'), kpis, vues, liste);
  const charger = async () => {
    try {
      const r = await lire('/portal/espace/paiements?vue=' + vue);
      if (!vivant()) return;
      montrerTotaux(kpis, vues, r.totaux || {});
      montrerListe(liste, vue, r, charger);
    } catch (e) {
      if (vivant()) erreurEcran(liste, e, charger);
    }
  };
  await charger();
}

export const rafraichir = afficher;

const vide0 = { nombre: 0, total_cents: 0 };

function kpi(lb, vl, sd, urg = false) {
  return el('div', { class: 'carte kpi' }, el('div', { class: 'lb' }, lb), el('div', { class: 'vl num' + (urg ? ' urg' : '') }, vl), sd ? el('div', { class: 'sd' }, sd) : null);
}

function montrerTotaux(kpis, vues, t) {
  const ar = t.a_recevoir || vide0, rt = t.en_retard || vide0, cf = t.a_confirmer || vide0, r7 = t.recu_7j || vide0, r30 = t.recu_30j || vide0;
  vider(kpis,
    kpi('À recevoir', argent(ar.total_cents), pluriel(ar.nombre, 'demande', 'demandes')),
    kpi('En retard', argent(rt.total_cents), rt.nombre ? pluriel(rt.nombre, 'demande de plus de 7 jours', 'demandes de plus de 7 jours') : 'Aucune', rt.nombre > 0),
    kpi('À confirmer', argent(cf.total_cents), cf.nombre ? pluriel(cf.nombre, 'virement Interac', 'virements Interac') : 'Aucun virement'),
    kpi('Reçu en 30 jours', argent(r30.total_cents), `7 derniers jours : ${argent(r7.total_cents)}`));
  const n = { a_recevoir: ar.nombre, a_confirmer: cf.nombre, recus: r30.nombre };
  for (const b of vues.querySelectorAll('button')) b.querySelector('small').textContent = nombre(n[b.dataset.vue] || 0);
}

function montrerListe(zone, vue, r, charger) {
  if (vue === 'a_confirmer') {
    const virements = (r.virements || []).filter(v => !v.etat || v.etat === 'propose');
    vider(zone, carte('Virements Interac à confirmer', { compte: virements.length, id: 'pa-vir' },
      virements.length ? virements.map(v => el('div', { class: 'vir-l' },
        el('div', null,
          el('div', { class: 'l1' }, el('b', { class: 'num' }, argent(v.montant_cents)), el('span', null, `de ${v.de || 'expéditeur inconnu'}`)),
          el('div', { class: 'l2' }, [`Reçu ${quandPhrase(v.quand)}`, v.reference_interac ? `référence Interac ${v.reference_interac}` : ''].filter(Boolean).join(' · ')),
          v.message ? el('p', { class: 'msg' }, v.message) : null,
          el('div', { class: 'l2' }, v.demande ? `Demande du ${jourMois(v.demande.quand)} · ${v.demande.nom} · ${argent(v.demande.montant_cents)}` : 'Aucune demande correspondante')),
        el('div', { class: 'bts' }, el('button', { type: 'button', class: 'bt t', on: { click: () => virementInterac({ ip: v, apres: charger }) } }, 'Confirmer'))))
        : el('p', { class: 'vide' }, 'Aucun virement à confirmer.')));
    return;
  }
  const demandes = r.demandes || [];
  const recus = vue === 'recus';
  if (!demandes.length) {
    vider(zone, el('div', { class: 'carte' }, el('p', { class: 'vide' }, recus ? 'Aucun paiement reçu ces 30 derniers jours.' : 'Aucun paiement à recevoir.')));
    return;
  }
  const lien = d => '#client/' + d.personne;
  const avecRelance = !recus && !!(etat.drapeaux && etat.drapeaux.textos);   // les relances partent par texto seulement
  const tableau = el('table', { class: 'tab' },
    el('thead', null, el('tr', null,
      el('th', { scope: 'col' }, 'Client'), el('th', { scope: 'col' }, 'Description'),
      el('th', { scope: 'col' }, recus ? 'Payé le' : 'Demandée le'),
      recus ? el('th', { scope: 'col' }, 'Moyen') : (avecRelance ? el('th', { scope: 'col' }, 'Relance') : null),
      el('th', { scope: 'col' }, 'État'), el('th', { scope: 'col', class: 'mt' }, 'Montant'))),
    el('tbody', null, demandes.map(d => {
      const prochaine = recus ? null : (Date.parse(d.prochaine_relance) > maintenant().getTime() ? d.prochaine_relance   // le serveur : relances = déjà parties, prochaine_relance = prévue
        : (d.relances || []).find(x => Date.parse(x) > maintenant().getTime()));
      const tr = el('tr', { class: 'cliquable' },
        el('td', null, el('a', { class: 'nm', href: lien(d) }, d.nom), d.reference ? el('div', { class: 'sb' }, `Réf. ${d.reference}`) : null),
        el('td', { class: 'trav' }, el('span', { class: 'trav-t' }, d.description || '—')),
        el('td', { class: 'nw' }, jourMois(recus ? (d.paye_le || d.quand) : d.quand)),
        recus ? el('td', { class: 'nw sb' }, MOYENS[d.moyen] || '—') : (avecRelance ? el('td', { class: 'nw sb' }, prochaine ? jourSemaine(prochaine, true) : '—') : null),
        el('td', null, pastillePaiement(d.etat)),
        el('td', { class: 'mt num' }, argent(d.montant_cents)));
      tr.addEventListener('click', e => { if (!e.target.closest('a, button')) location.hash = lien(d); });
      return tr;
    })));
  const liste = el('div', null, demandes.map(d => el('a', { class: 'liste-l', href: lien(d) },
    el('div', { class: 'tx' },
      el('div', { class: 'nm' }, el('span', null, d.nom)),
      el('div', { class: 'mt2' }, recus
        ? `Payé le ${jourMois(d.paye_le || d.quand)} · ${MOYENS[d.moyen] || 'autre'}`
        : [`Demandée le ${jourMois(d.quand)}`, d.description].filter(Boolean).join(' · '))),
    el('div', { class: 'dr' }, pastillePaiement(d.etat), el('b', { class: 'num' }, argent(d.montant_cents))))));
  const total = demandes.reduce((s, d) => s + (d.montant_cents || 0), 0);
  vider(zone, el('div', { class: 'carte cl-carte' },
    el('div', { class: 'cl-tableau' }, tableau),
    el('div', { class: 'cl-liste' }, liste),
    el('div', { class: 'tab-pied' }, el('span', null, pluriel(demandes.length, 'demande', 'demandes')), el('b', { class: 'num' }, `Total : ${argent(total)}`))));
}

