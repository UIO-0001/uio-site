// Gestes partagés entre le Tableau de bord, Clients et la fiche : appeler (l'heure de l'appel est
// notée juste avant d'ouvrir tel:), écrire, « Traité » (avec « Annuler »).
import { envoyer } from './api.js';
import { el, icone, hex, heure, jourMois, ecartJours, annoncer } from './ui.js';
import { invalider, chargerAccueil } from './donnees.js';
import { etat } from './etat.js';

// « Appelé à 9 h 48 », « Appelé hier à 16 h 18 », « Appelé le 3 déc. »
export function appeleTexte(iso) {
  if (!iso) return '';
  const n = ecartJours(iso);
  if (n === 0) return `Appelé à ${heure(iso)}`;
  if (n === 1) return `Appelé hier à ${heure(iso)}`;
  return `Appelé le ${jourMois(iso)}`;
}

// Un vrai lien tel: (le téléphone l'ouvre lui-même) ; le clic note l'appel sans le retarder.
export function boutonAppeler(p, { libelle = 'Appeler', classe = 'bt', surAppel = null, avecIcone = true } = {}) {
  const a = el('a', { class: classe, href: 'tel:' + p.numero, 'aria-label': `${libelle} ${p.nom || ''}`.trim() },
    avecIcone ? icone('tel') : null, libelle);
  a.addEventListener('click', () => {
    envoyer('/portal/espace/client/appel', { id: p.id })
      .then(r => { invalider(); if (surAppel) surAppel(r.appele_le || new Date().toISOString()); })
      .catch(() => { /* l'appel part quand même ; l'heure sera notée au prochain */ });
  });
  return a;
}

export function boutonCourriel(p, { libelle = 'Courriel', classe = 'bt', sujet = '' } = {}) {
  const href = 'mailto:' + p.courriel + (sujet ? '?subject=' + encodeURIComponent(sujet) : '');
  return el('a', { class: classe, href, 'aria-label': `${libelle} à ${p.nom || p.courriel}` }, icone('courriel'), libelle);
}

// « Traité », puis le message du bas avec « Annuler » pendant 10 s : le serveur remet tout comme avant
// (la personne revient dans « À traiter », sa demande redevient nouvelle) et l'écran se redessine.
export const ANNULER_MS = 10000;

// Ce qu'il restera à traiter après cette personne (null : on ne le sait pas), lu avant l'envoi, car
// invalider() efface l'accueil. Le message le dit : « Plus que 2 à traiter. », puis « Tout est traité. »
// (lois du gradient de but et pic-fin : voir la fin approcher, et finir sur une bonne note).
function resteATraiter(p) {
  const a = etat.accueil;
  if (!a || !a.a_traiter) return null;
  const total = Number(a.a_traiter.total) || 0;
  const encore = (a.a_traiter.personnes || []).some(x => x.id === p.id);
  return Math.max(0, encore ? total - 1 : total);
}

function messageTraite(p, reste) {
  const base = p.nom ? `Demande traitée : ${p.nom}.` : 'Demande traitée.';
  if (reste === null) return base;
  return reste === 0 ? `${base} Tout est traité.` : `${base} Plus que ${reste} à traiter.`;
}

export async function traiter(p) {
  const cle = hex(8);
  const reste = resteATraiter(p);
  const r = await envoyer('/portal/espace/client/traite', { id: p.id, cle });
  invalider();
  chargerAccueil().catch(() => { /* les pastilles attendront */ });     // la pastille suit, et le Tableau est prêt au retour
  annoncer(messageTraite(p, reste), {
    duree: ANNULER_MS,
    action: { libelle: 'Annuler', icone: 'defaire', fn: () => annulerTraite(p, cle) },
  });
  return r;
}

async function annulerTraite(p, cle) {
  try {
    await envoyer('/portal/espace/client/traite/annuler', { id: p.id, cle });
    invalider();
    annoncer(p.nom ? `De retour dans « À traiter » : ${p.nom}.` : 'De retour dans « À traiter ».', { neutre: true });
    chargerAccueil().catch(() => { /* les pastilles attendront */ });
    etat.rafraichirEcran(p.id);
  } catch (e) {
    annoncer(e.message, { erreur: true });
  }
}

// `avant` : le geste se voit tout de suite (la ligne part), sans attendre le serveur ; `echec` : il revient.
export function boutonTraite(p, { classe = 'bt', avant = null, apres, echec = null }) {
  const b = el('button', { type: 'button', class: classe, 'aria-label': p.nom ? `Traité : ${p.nom}` : 'Traité' }, icone('check'), 'Traité');
  b.addEventListener('click', async () => {
    b.disabled = true;
    b.classList.add('occupe');
    if (avant) avant();
    try {
      const r = await traiter(p);
      if (apres) apres(r);
    } catch (e) {
      annoncer(e.message, { erreur: true });
      b.disabled = false;
      b.classList.remove('occupe');
      if (echec) echec(e);
    }
  });
  return b;
}
