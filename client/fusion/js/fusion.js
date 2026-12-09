// Version fusion (agenceuio.ca/client/fusion/) : ce que l'app de base n'a pas.
// - l'agenda Google du commerce relié à l'app : lire ses rendez-vous et en planifier (GET/POST /portal/espace/fusion*) ;
// - le mot de l'équipe (venu de l'ancien espace client.html) en haut du tableau de bord ;
// - la raison quand une demande de paiement n'est pas possible (au lieu d'un bouton absent).
import { etat } from './etat.js';
import { el, icone, ouvrirFeuille, annoncer, hex, maintenant, cleJour, prenom, confirmer } from './ui.js';
import { lire, envoyer } from './api.js';
import { invalider } from './donnees.js';

let enCours = null;

export function chargerFusion() {
  if (etat.fusion) return Promise.resolve(etat.fusion);
  if (enCours) return enCours;
  enCours = lire('/portal/espace/fusion').then(f => {
    etat.fusion = f || {};
    enCours = null;
    return etat.fusion;
  }, () => {
    enCours = null;
    etat.fusion = { agenda: false, mot: '', conversations: false };
    return etat.fusion;
  });
  return enCours;
}

export const agendaRelie = () => !!(etat.fusion && etat.fusion.agenda);

// ─── Le mot de l'équipe ────────────────────────────────────────────────────
export function carteMot() {
  const mot = etat.fusion && etat.fusion.mot;
  if (!mot) return null;
  return el('section', { class: 'carte mot-equipe', 'aria-labelledby': 'mot-t' },
    el('div', { class: 'mot-i', 'aria-hidden': 'true' }, 'U'),
    el('div', { class: 'mot-c' },
      el('h2', { id: 'mot-t' }, 'Le mot de l’équipe'),
      el('p', { class: 'mot-x' }, mot),
      el('small', null, 'L’équipe d’Agence UIO')));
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
        if (oui && sansMoyen) location.hash = '#parametres';
      },
    },
  }, icone('argent'), 'Envoyer une demande de paiement');
}

// ─── Planifier un rendez-vous (agenda Google) ─────────────────────────────
const DUREES = [[30, '30 min'], [60, '1 h'], [90, '1 h 30'], [120, '2 h'], [180, '3 h'], [240, 'Demi-journée'], [480, 'Journée']];

export function boutonRendezVous(c, { classe = 'bt', apres = null } = {}) {
  if (!agendaRelie()) return null;
  return el('button', { type: 'button', class: classe, on: { click: () => planifier({ personne: c, apres }) } },
    icone('agenda'), 'Rendez-vous');
}

function demainDix() {
  const d = new Date(maintenant().getTime() + 864e5);
  return { date: cleJour(d), heure: '10:00' };
}

export function planifier({ personne = null, apres = null } = {}) {
  const cle = hex(8);
  let resultat = null;
  ouvrirFeuille({
    titre: 'Planifier un rendez-vous',
    sous: personne ? personne.nom : 'Dans votre agenda Google',
    apres: () => { if (resultat && apres) apres(resultat); },
    construire(corps, f) {
      const defaut = demainDix();
      const nom = personne ? null : el('input', { class: 'entree', id: 'rv-nom', maxlength: '60', autocomplete: 'off', placeholder: 'Ex. : Karine Lefebvre' });
      const jour = el('input', { class: 'entree', id: 'rv-date', type: 'date', value: defaut.date, min: cleJour(maintenant()) });
      const hh = el('input', { class: 'entree', id: 'rv-heure', type: 'time', value: defaut.heure, step: '900' });
      const duree = el('select', { class: 'entree', id: 'rv-duree' }, DUREES.map(([v, t]) => el('option', { value: String(v), selected: v === 60 }, t)));
      const motif = el('input', { class: 'entree', id: 'rv-motif', maxlength: '120', autocomplete: 'off', placeholder: 'Ex. : Soumission, visite, travaux' });
      const adresse = el('input', { class: 'entree', id: 'rv-adresse', maxlength: '200', autocomplete: 'street-address', value: (personne && personne.adresse) || '' });
      const err = el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
      const champ = (id, libelle, entree) => el('div', { class: 'champ' }, el('label', { for: id }, libelle), entree);
      const bouton = el('button', { type: 'submit', class: 'bt p plein' }, icone('agenda'), 'Ajouter à mon agenda');
      const formulaire = el('form', {
        class: 'pile-f', novalidate: true, on: {
          submit: async e => {
            e.preventDefault();
            err.hidden = true;
            if (!jour.value || !hh.value) { err.textContent = 'Choisissez le jour et l’heure.'; err.hidden = false; return; }
            bouton.disabled = true;
            bouton.classList.add('occupe');
            try {
              const r = await envoyer('/portal/espace/fusion/rdv', {
                id: personne ? personne.id : undefined, nom: nom ? nom.value.trim() : undefined,
                date: jour.value, heure: hh.value, duree: Number(duree.value),
                motif: motif.value.trim(), adresse: adresse.value.trim(), cle,
              });
              resultat = r;
              invalider();
              const qui = personne ? prenom(personne.nom) : (nom && nom.value.trim());
              annoncer(`Rendez-vous ajouté à votre agenda${qui ? ' : ' + qui : ''}, ${jour.value.split('-').reverse().slice(0, 2).join('/')} à ${hh.value.replace(':', ' h ')}.`, { duree: 6000 });
              f.fermer();
            } catch (x) {
              err.textContent = x.message;
              err.hidden = false;
              bouton.disabled = false;
              bouton.classList.remove('occupe');
            }
          },
        },
      },
      nom ? champ('rv-nom', 'Client', nom) : null,
      el('div', { class: 'rv-ligne' }, champ('rv-date', 'Jour', jour), champ('rv-heure', 'Heure', hh), champ('rv-duree', 'Durée', duree)),
      champ('rv-motif', 'Motif (facultatif)', motif),
      champ('rv-adresse', 'Adresse (facultatif)', adresse),
      el('p', { class: 'paie-d' }, 'Le rendez-vous s’ajoute à votre agenda Google, avec le rappel habituel de Google. Rien n’est envoyé au client.'),
      err, bouton);
      corps.append(formulaire);
    },
  });
}

export async function annulerRdv(rv, apres) {
  const oui = await confirmer({ titre: 'Retirer ce rendez-vous de l’agenda ?', texte: `${rv.heure || ''} ${rv.nom || rv.titre}`.trim(), oui: 'Retirer', non: 'Garder', danger: true });
  if (!oui) return;
  try {
    await envoyer('/portal/espace/fusion/rdv/annuler', { evenement: rv.evenement });
    annoncer('Rendez-vous retiré de votre agenda.');
    if (apres) apres();
  } catch (x) {
    annoncer(x.message, { erreur: true });
  }
}
