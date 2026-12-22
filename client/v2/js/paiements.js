// Paiements : un résumé des totaux, vues « À recevoir », « À confirmer » (virements Interac), « Reçus » (30 jours).
import { etat } from './etat.js';
import {
  el, vider, icone, carte, enteteEcran, squelette, erreurEcran, argent, nombre, quandPhrase, jourMois, jourSemaine,
  pastillePaiement, MOYENS, maintenant, ouvrirFeuille, annoncer, annoncerCopie, copier, confirmer, hex,
} from './ui.js';
import { envoyer } from './api.js';
import { invalider, listeConnue, relireListe } from './donnees.js';
import { virementInterac, marquerPaye, relanceManuelle } from './feuilles.js';

const VUES = [['a_recevoir', 'À recevoir'], ['a_confirmer', 'À confirmer'], ['recus', 'Reçus']];
// Les derniers nombres des vues : l'écran redessiné les montre tout de suite, les onglets gardent leur largeur
// (la pastille de verre glisse sans sauter quand les totaux arrivent)
let derniersNombres = null;

export async function afficher(zone, args, vivant) {
  const vue = VUES.some(([k]) => k === args[0]) ? args[0] : 'a_recevoir';
  // Les quatre totaux sur une bande (2 × 2 au téléphone) ; les nombres de demandes sont sur les onglets
  const resume = el('div', { class: 'carte pay-resume', 'aria-busy': 'true' },
    [1, 2, 3, 4].map(() => el('div', { class: 'pay-c' }, el('div', { class: 'squelette' }, el('i'), el('i')))));
  const vues = el('div', { class: 'puces vues', role: 'group', 'aria-label': 'Vue' },
    VUES.map(([k, t]) => el('button', {
      type: 'button', 'aria-pressed': String(k === vue), dataset: { vue: k },
      on: { click: () => { location.hash = k === 'a_recevoir' ? '#paiements' : '#paiements/' + k; } },
    }, t, el('small', { class: 'num' }, derniersNombres && derniersNombres.s === etat.session ? nombre(derniersNombres.n[k] || 0) : ''))));
  const liste = el('div', { class: 'cl-zone' }, squelette(4));
  vider(zone, enteteEcran('Paiements'), resume, vues, liste);
  const chemin = '/portal/espace/paiements?vue=' + vue;
  const remplir = r => {
    montrerTotaux(resume, vues, r.totaux || {});
    montrerListe(liste, vue, r, charger);
  };
  const charger = async () => {
    const connue = listeConnue(chemin);
    if (connue) remplir(connue);
    try {
      const r = await relireListe(chemin);
      if (r && vivant()) remplir(r);
    } catch (e) {
      if (!vivant()) return;
      if (connue) { annoncer(e.message, { erreur: true }); return; }
      resume.hidden = true;
      erreurEcran(liste, e, charger);
    }
  };
  const connue = !!listeConnue(chemin);
  const lecture = charger();
  if (!connue) await lecture;                          // déjà lue : montrée tout de suite, la réponse la corrigera
}

export const rafraichir = afficher;

const vide0 = { nombre: 0, total_cents: 0 };
// « Virement Interac », « Comptant » : le moyen seul dans sa colonne, avec une majuscule
const moyen = d => { const m = MOYENS[d.moyen] || 'autre'; return m.charAt(0).toUpperCase() + m.slice(1); };

// Relance : par texto du commerce quand le serveur en envoie, sinon le message prêt pour Messages ou le courriel
async function relancer(d, charger) {
  if (etat.drapeaux && etat.drapeaux.textos && d.numero) {
    const oui = await confirmer({ titre: 'Relancer par texto', texte: `${d.nom}, ${argent(d.montant_cents)}`, oui: 'Envoyer la relance' });
    if (!oui) return;
    annoncer('Envoi de la relance…', { neutre: true });
    try { await envoyer('/portal/espace/paiement/relancer', { id: d.id, cle: hex(8) }); invalider(); annoncer('Relance envoyée.'); charger(); } catch (x) { annoncer(x.message, { erreur: true }); }
    return;
  }
  relanceManuelle({ dp: d, client: { id: d.personne, nom: d.nom, numero: d.numero, courriel: d.courriel, langue: d.langue } });
}

// Le menu « ⋯ » d'une ligne : Relancer, Copier le lien, Ouvrir le dossier
function menuLigne(d, charger) {
  ouvrirFeuille({
    titre: d.nom, sous: argent(d.montant_cents),
    construire(corps, f) {
      const boutons = [];
      if (d.etat !== 'attente') {
        boutons.push(el('button', { type: 'button', class: 'bt plein', on: { click: () => { f.fermer(); relancer(d, charger); } } }, 'Relancer'));
      }
      if (d.lien && etat.drapeaux && etat.drapeaux.carte) {
        boutons.push(el('button', { type: 'button', class: 'bt plein', on: { click: async () => { annoncerCopie(await copier(d.lien), 'Lien copié.'); f.fermer(); } } }, 'Copier le lien'));
      }
      boutons.push(el('a', { class: 'bt plein', href: '#client/' + d.personne, on: { click: () => f.fermer() } }, 'Ouvrir le dossier'));
      corps.append(el('div', { class: 'rangee-bt' }, boutons));
    },
  });
}

function actionsLigne(d, charger) {
  return el('div', { class: 'pay-act' },
    el('button', { type: 'button', class: 'bt', 'aria-label': `Payé : ${d.nom}`, on: { click: () => marquerPaye({ dp: d, nom: d.nom, apres: charger }) } }, 'Payé'),
    el('button', {
      type: 'button', class: 'bt ic', title: 'Autres actions', 'aria-label': `Autres actions, ${d.nom}`, 'aria-haspopup': 'dialog',
      on: { click: () => menuLigne(d, charger) },
    }, icone('plus')));
}

// Une case du résumé : le libellé, puis le montant (rouge seulement pour un retard)
function caseTotal(lb, cents, urg = false) {
  return el('div', { class: 'pay-c' }, el('span', { class: 'pay-c__lb' }, lb), el('b', { class: 'pay-c__vl num' + (urg ? ' urg' : '') }, argent(cents)));
}

function montrerTotaux(resume, vues, t) {
  const ar = t.a_recevoir || vide0, rt = t.en_retard || vide0, cf = t.a_confirmer || vide0, r30 = t.recu_30j || vide0;
  resume.removeAttribute('aria-busy');
  // Rien encore (nouveau compte) : pas de bande de zéros
  resume.hidden = ![ar, rt, cf, r30].some(x => x.nombre || x.total_cents);
  vider(resume,
    caseTotal('À recevoir', ar.total_cents),
    caseTotal('En retard', rt.total_cents, rt.nombre > 0),
    caseTotal('À confirmer', cf.total_cents),
    caseTotal('Reçu en 30 jours', r30.total_cents));
  const n = { a_recevoir: ar.nombre, a_confirmer: cf.nombre, recus: r30.nombre };
  derniersNombres = { s: etat.session, n };          // seulement pour cette session (une autre connexion repart à vide)
  for (const b of vues.querySelectorAll('button')) b.querySelector('small').textContent = nombre(n[b.dataset.vue] || 0);
}

function montrerListe(zone, vue, r, charger) {
  if (vue === 'a_confirmer') {
    const virements = (r.virements || []).filter(v => !v.etat || v.etat === 'propose');
    vider(zone, carte('Virements Interac à confirmer', { compte: virements.length, id: 'pa-vir' },
      virements.length ? virements.map(v => el('div', { class: 'vir-l' },
        el('div', null,
          el('div', { class: 'l1' }, el('b', { class: 'num' }, argent(v.montant_cents)), el('span', null, v.de ? `de ${v.de}` : 'Expéditeur inconnu')),
          el('div', { class: 'l2' }, [`Reçu ${quandPhrase(v.quand)}`, v.reference_interac ? `référence Interac ${v.reference_interac}` : ''].filter(Boolean).join(', ')),
          v.message ? el('p', { class: 'msg' }, v.message) : null,
          el('div', { class: 'l2' }, v.demande ? `Demande du ${jourMois(v.demande.quand)} : ${v.demande.nom}, ${argent(v.demande.montant_cents)}` : 'Aucune demande correspondante')),
        el('div', { class: 'bts' }, el('button', {
          type: 'button', class: 'bt', 'aria-label': `Vérifier le virement de ${argent(v.montant_cents)}`,
          on: { click: () => virementInterac({ ip: v, apres: charger }) },
        }, 'Vérifier'))))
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
      el('th', { scope: 'col' }, 'Statut'), el('th', { scope: 'col', class: 'mt' }, 'Montant'),
      recus ? null : el('th', { scope: 'col', class: 'pay-th' }, el('span', { class: 'sr' }, 'Actions')))),
    el('tbody', null, demandes.map(d => {
      const prochaine = recus ? null : (Date.parse(d.prochaine_relance) > maintenant().getTime() ? d.prochaine_relance   // le serveur : relances = déjà parties, prochaine_relance = prévue
        : (d.relances || []).find(x => Date.parse(x) > maintenant().getTime()));
      const tr = el('tr', { class: 'cliquable' },
        el('td', null, el('a', { class: 'nm', href: lien(d) }, d.nom), d.reference ? el('div', { class: 'sb' }, `Réf. ${d.reference}`) : null),
        el('td', { class: 'trav' }, el('span', { class: 'trav-t' }, d.description || '—')),
        el('td', { class: 'nw' }, jourMois(recus ? (d.paye_le || d.quand) : d.quand)),
        recus ? el('td', { class: 'nw sb' }, d.moyen ? moyen(d) : '—') : (avecRelance ? el('td', { class: 'nw sb' }, prochaine ? jourSemaine(prochaine, true) : '—') : null),
        el('td', null, pastillePaiement(d.etat)),
        el('td', { class: 'mt num' }, argent(d.montant_cents)),
        recus ? null : el('td', { class: 'pay-td' }, actionsLigne(d, charger)));
      tr.addEventListener('click', e => { if (!e.target.closest('a, button')) location.hash = lien(d); });
      return tr;
    })));
  // Téléphone : la date reste entière (« 26 nov. »), la description se coupe au besoin
  const liste = el('div', null, demandes.map(d => {
    const suite = recus ? moyen(d) : d.description;
    const lienLigne = el('a', { class: 'liste-l', href: lien(d) },
      el('div', { class: 'tx' },
        el('div', { class: 'nm' }, el('span', null, d.nom)),
        el('div', { class: 'mt2 pay-mt2' },
          el('span', { class: 'pay-date' }, jourMois(recus ? (d.paye_le || d.quand) : d.quand)),
          suite ? el('span', { class: 'pay-desc' }, suite) : null)),
      el('div', { class: 'dr' }, pastillePaiement(d.etat), el('b', { class: 'num' }, argent(d.montant_cents))));
    return recus ? lienLigne : el('div', { class: 'pay-l' }, lienLigne, actionsLigne(d, charger));
  }));
  // Le nombre et le total sont déjà dans le résumé et sur l'onglet : pas de pied de tableau
  vider(zone, el('div', { class: 'carte cl-carte' },
    el('div', { class: 'cl-tableau' }, tableau),
    el('div', { class: 'cl-liste' }, liste)));
}

