// Le travail d'une soumission (son jour, son heure, sa durée) et ce que le patron en fait depuis la fiche du client :
// - « Dépôt reçu » (« Confirmer le travail » sans dépôt) : il dit comment le dépôt est arrivé, ou choisit un paiement
//   déjà reçu ; le travail entre à l'horaire, et la suite s'offre (« Assigner l'équipe »).
// - « Changer la date », ou l'ajouter : l'agenda se vérifie pendant la saisie.
// - « Annuler le travail » : il quitte l'horaire et l'agenda ; un dépôt payé reste noté dans Paiements.
// Rien ne part tout seul au client : la feuille le dit et prépare le message, que le patron envoie.
// Serveur : soumissions.py (POST /portal/espace/soumission/confirmer, /date et /annuler).
import {
  el, vider, icone, ouvrirFeuille, confirmer, annoncer, argent, hex, attendre, boutonOccupe, jourSemaine, jourMois, heure, cleJour,
  maintenant, erreurBloc, montrerErreur, MOYENS, majuscule,
} from './ui.js';
import { lire, envoyer } from './api.js';
import { invalider } from './donnees.js';
import { etat } from './etat.js';
import { CHOIX_PAYE, feuilleMessage } from './feuilles.js';
import { texteTravail } from './textes.js';

const NBSP = '\u00A0';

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
// GET /portal/espace/fusion/libre : null si l'agenda n'est pas relié ou ne répond pas (jamais bloquant).
// sauf : le rendez-vous qu'on déplace ne se bloque pas lui-même.
export async function lireLibre(date, hh, duree, sauf = '') {
  if (!(etat.fusion && etat.fusion.agenda) || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{2}:\d{2}$/.test(hh || '')) return null;
  try {
    return await lire(`/portal/espace/fusion/libre?date=${encodeURIComponent(date)}&heure=${encodeURIComponent(hh)}&duree=${encodeURIComponent(String(duree || 60))}`
      + (sauf ? `&sauf=${encodeURIComponent(sauf)}` : ''));
  } catch (e) { return null; }
}

const versHoraire = jour => { location.hash = '#employes/demenagements/' + jour; };
const rienNePart = 'Rien n’est envoyé au client.';

// ─── « Dépôt reçu », « Confirmer le travail » ──────────────────────────────
// Le travail vient d'entrer à l'horaire : le dire, et offrir la suite quand le commerce a des employés
function annoncerConfirme({ soumission: s, assigner }) {
  const t = s.travail;
  if (!t || !s.confirmee) { annoncer('Soumission confirmée. Il manque la date du travail.'); return; }
  annoncer(`Le travail du ${jourSemaine(t.date)} est à l’horaire.`, assigner
    ? { duree: 10000, action: { libelle: 'Assigner l’équipe', fn: () => versHoraire(t.date) } } : {});
}

export async function confirmerTravail({ soumission: s, personne, apres }) {
  const cle = hex(8);
  const jour = s.travail ? jourSemaine(s.travail.date) : '';
  const phrase = jour ? `Le travail du ${jour} entre à l’horaire. ${rienNePart}` : `La soumission sera acceptée. ${rienNePart}`;
  const envoi = choix => envoyer('/portal/espace/soumission/confirmer', { id: s.id, ...choix, cle });
  if (!s.depot_cents) {                                    // aucun dépôt : une phrase et un bouton
    if (!await confirmer({ titre: 'Confirmer le travail', texte: phrase, oui: 'Confirmer le travail' })) return;
    try {
      const r = await envoi({ moyen: 'aucun' });
      invalider();
      annoncerConfirme(r);
      apres();
    } catch (x) { annoncer(x.message, { erreur: true }); }
    return;
  }
  let resultat = null;
  ouvrirFeuille({
    titre: 'Dépôt reçu', sous: `${personne.nom}, ${argent(s.depot_cents)}`, fermer: 'Annuler', focusChamp: false,
    apres: () => { if (resultat) { annoncerConfirme(resultat); apres(); } },
    construire(corps, f) {
      const err = erreurBloc();
      const choisir = choix => async e => {
        const b = e.currentTarget, tous = corps.querySelectorAll('button');
        for (const x of tous) x.disabled = true;
        b.classList.add('occupe');
        montrerErreur(err, '');
        try {
          resultat = await envoi(choix);
          invalider();
          f.fermer();
        } catch (x) {
          montrerErreur(err, x.message);
          for (const y of tous) y.disabled = false;
          b.classList.remove('occupe');
        }
      };
      const ligne = (texte, detail, choix) => el('button', { type: 'button', class: 'choix', on: { click: choisir(choix) } },
        el('span', null, texte), detail ? el('small', null, detail) : null, icone('chev'));
      const recus = s.recus || [];
      corps.append(...[
        el('p', null, phrase),
        s.contrat && !s.accepte_nom ? el('p', { class: 'aide-champ' }, 'Le contrat n’a pas été accepté en ligne : faites-le signer au besoin.') : null,
        recus.length ? el('div', { class: 'champ' }, el('span', { class: 'lb', id: 'dr-recus' }, 'Déjà arrivé'),
          el('div', { class: 'choix-liste', role: 'group', 'aria-labelledby': 'dr-recus' },
            recus.map(x => ligne(argent(x.montant_cents), [majuscule(MOYENS[x.moyen] || 'paiement'), jourMois(x.quand)].join(', '), { paiement: x.id })))) : null,
        el('div', { class: 'champ' }, el('span', { class: 'lb', id: 'dr-moyens' }, recus.length ? 'Reçu autrement' : 'Reçu en'),
          el('div', { class: 'choix-liste', role: 'group', 'aria-labelledby': 'dr-moyens' },
            CHOIX_PAYE.map(([moyen, libelle]) => ligne(libelle, '', { moyen })))),
        err,
        el('button', { type: 'button', class: 'bt q plein', on: { click: choisir({ moyen: 'aucun' }) } }, 'Confirmer sans dépôt')].filter(Boolean));
    },
  });
}

// ─── Ce qui reste à faire, une fois la date changée ou le travail annulé ───
// r : la réponse du serveur ; equipe : le bouton quand des employés restent placés l'ancien jour ; assigner : le jour où
// il manque une équipe ; memeJour : le jour du travail, quand seule son heure a changé ; message : celui du client
function reste({ f, r, equipe, assigner = '', memeJour = '', personne, message }) {
  const [ancien] = r.equipes || [];
  const avis = [...(r.avertissements || []), !ancien ? '' : ancien === memeJour ? 'L’équipe est encore placée à l’ancienne heure.'
    : `Le ${jourSemaine(ancien)}, l’équipe est encore placée.`].filter(Boolean);
  const jour = ancien || assigner, joignable = personne.numero || personne.courriel;
  const bouton = (libelle, ic, principal, fn) => el('button', { type: 'button', class: 'bt plein' + (principal ? ' p' : ''), on: { click: () => { f.fermer(); fn(); } } }, icone(ic), libelle);
  return [
    avis.length ? el('div', { class: 'so-avert', role: 'status' }, avis.map(a => el('p', null, a))) : null,
    el('p', { class: 'aide-champ' }, message.aide),
    jour || joignable ? el('div', { class: 'rangee-bt' },
      jour ? bouton(ancien ? equipe : 'Assigner l’équipe', 'equipe', true, () => versHoraire(jour)) : null,
      joignable ? bouton('Avertir le client', 'sms', !jour, () => ecrireAuClient(personne, message)) : null) : null];
}
const ecrireAuClient = (personne, m) => feuilleMessage({
  titre: 'Avertir le client', sous: personne.nom, texte: m.texte, numero: personne.numero, courriel: personne.courriel, sujet: m.sujet,
  id: personne.id, sorte: 'travail',
});
function messageTravail(s, personne, sorte, aide) {
  const en = s.langue === 'en';
  const commerce = (etat.compte && etat.compte.entreprise) || '';
  return { aide, texte: texteTravail({ sorte, commerce, nom: personne.nom, travail: s.travail, lien: s.lien, langue: s.langue }),
    sujet: sorte === 'annule' ? (en ? `Booking cancelled - ${commerce}` : `Réservation annulée - ${commerce}`)
      : (en ? `Date of your appointment - ${commerce}` : `Date de votre rendez-vous - ${commerce}`) };
}

// ─── « Changer la date », « Ajouter la date du travail » ───────────────────
// voulue : { date, heure } écrites dans la demande du client ; la feuille s'ouvre avec
export function changerDate({ soumission: s, personne, apres, voulue = null }) {
  const cle = hex(8);
  const avant = s.travail;
  const depart = { ...avant, ...(voulue && { date: voulue.date, heure: voulue.heure || (avant && avant.heure) }) };
  let fait = false;
  ouvrirFeuille({
    titre: avant ? 'Changer la date' : 'Ajouter la date du travail', fermer: 'Annuler', focusChamp: false,
    sous: [personne.nom, avant ? travailTexte(avant) : ''].filter(Boolean).join(', '),
    apres: () => { if (fait) apres(); },
    construire(corps, f) {
      const jour = el('input', { class: 'entree', id: 'cd-date', type: 'date', value: depart.date || '', min: cleJour(maintenant()), 'aria-label': 'Jour du travail' });
      const debut = el('input', { class: 'entree', id: 'cd-heure', type: 'time', step: '900', value: depart.heure || '', 'aria-label': 'Heure du travail' });
      const avert = el('p', { class: 'so-avert', role: 'status', hidden: true });
      const err = erreurBloc();
      const bouton = el('button', { type: 'submit', class: 'bt p plein' }, 'Enregistrer la date');
      const pareil = () => !!avant && jour.value === avant.date && debut.value === avant.heure;
      let no = 0;
      const verifier = attendre(async () => {
        const n = ++no;
        const r = pareil() ? null : await lireLibre(jour.value, debut.value, avant && avant.duree, s.evenement || '');
        if (n !== no) return;
        const texte = r && !r.libre ? conflitsTexte(r.conflits) : '';
        avert.textContent = texte;
        avert.hidden = !texte;
      }, 300);
      const changer = () => { bouton.disabled = pareil(); montrerErreur(err, ''); verifier(); };
      for (const x of [jour, debut]) x.addEventListener('input', changer);
      changer();
      const form = el('form', { class: 'pile', novalidate: true },
        el('fieldset', { class: 'champ so-travail' }, el('legend', { class: 'lb' }, 'Date du travail'), el('div', { class: 'so-quand' }, jour, debut), avert),
        err, bouton);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        if (!jour.value) { montrerErreur(err, 'Choisissez le jour du travail.'); jour.focus(); return; }
        if (!debut.value) { montrerErreur(err, 'Choisissez l’heure du travail.'); debut.focus(); return; }
        boutonOccupe(bouton, true);
        try {
          const r = await envoyer('/portal/espace/soumission/date', { id: s.id, travail_date: jour.value, travail_heure: debut.value, cle });
          fait = true;
          invalider();
          const n = r.soumission, t = n.travail;
          f.titre(avant ? 'Date changée' : 'Date ajoutée');
          f.fait();
          vider(corps,
            el('div', { class: 'fait', role: 'status' }, icone('check'), el('div', null,
              el('b', null, `Travail prévu le ${travailTexte(t)}.`),
              el('span', null, n.confirmee ? 'Il est à l’horaire.'
                : n.depot_cents ? `Il entre à l’horaire quand le dépôt est payé.${n.limite ? ` Sans dépôt, il s’annule le ${jourSemaine(n.limite, true)}.` : ''}`
                  : 'Il entre à l’horaire quand le client accepte.'))),
            ...reste({
              f, r, personne, equipe: 'Voir l’équipe', assigner: r.assigner ? t.date : '', memeJour: t.date,
              message: messageTravail(n, personne, avant ? 'date' : 'prevu', `Le client n’est pas averti. Sa page montre déjà la ${avant ? 'nouvelle ' : ''}date.`) }));
        } catch (x) {
          montrerErreur(err, x.message);
          boutonOccupe(bouton, false);
        }
      });
      corps.append(form);
    },
  });
}

// ─── « Annuler le travail », « Annuler la soumission » ─────────────────────
export async function annulerTravail({ soumission: s, personne, apres }) {
  const acceptee = s.etat === 'acceptee', travail = acceptee && s.travail;
  const quoi = travail ? 'le travail' : 'la soumission';
  const paye = s.depot && s.depot.etat === 'paye' ? ` Le dépôt de ${argent(s.depot.montant_cents)} reste noté dans Paiements.` : '';
  const texte = !acceptee ? `${personne.nom}, ${argent(s.total_cents)}. Le lien ne fonctionnera plus.`
    : (travail ? `Le travail du ${jourSemaine(travail.date)}${s.confirmee ? ' quitte l’horaire' : ' n’aura pas lieu'}.` : `${personne.nom}, ${argent(s.total_cents)}.`) + `${paye} ${rienNePart}`;
  if (!await confirmer({ titre: `Annuler ${quoi}`, texte, oui: `Annuler ${quoi}`, non: `Garder ${quoi}`, danger: true })) return;
  let r = null;
  try {
    r = await envoyer('/portal/espace/soumission/annuler', { id: s.id, cle: hex(8) });
  } catch (x) { annoncer(x.message, { erreur: true }); return; }
  invalider();
  if (!travail) { annoncer('Soumission annulée.'); apres(); return; }
  ouvrirFeuille({
    titre: 'Travail annulé', sous: `${personne.nom}, ${travailTexte(travail)}`, focusChamp: false, apres,
    construire(corps, f) {
      corps.append(...reste({
        f, r, personne, equipe: 'Retirer l’équipe',
        message: messageTravail(s, personne, 'annule', 'Le client n’est pas averti.') }).filter(Boolean));
    },
  });
}
