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

export async function traiter(p) {
  const cle = hex(8);
  const r = await envoyer('/portal/espace/client/traite', { id: p.id, cle });
  invalider();
  annoncer(p.nom ? `Demande traitée : ${p.nom}.` : 'Demande traitée.', {
    duree: ANNULER_MS,
    action: { libelle: 'Annuler', icone: 'defaire', fn: () => annulerTraite(p, cle) },
  });
  return r;
}

async function annulerTraite(p, cle) {
  try {
    await envoyer('/portal/espace/client/traite/annuler', { id: p.id, cle });
    invalider();
    annoncer(p.nom ? `De retour dans « À traiter » : ${p.nom}.` : 'De retour dans « À traiter ».', { neutre: true });
    chargerAccueil().catch(() => { /* les pastilles attendront */ });
    etat.rafraichirEcran(p.id);
  } catch (e) {
    annoncer(e.message, { erreur: true });
  }
}

export function boutonTraite(p, { classe = 'bt', apres }) {
  const b = el('button', { type: 'button', class: classe, 'aria-label': p.nom ? `Traité : ${p.nom}` : 'Traité' }, icone('check'), 'Traité');
  b.addEventListener('click', async () => {
    b.disabled = true;
    b.classList.add('occupe');
    try {
      const r = await traiter(p);
      if (apres) apres(r);
    } catch (e) {
      annoncer(e.message, { erreur: true });
      b.disabled = false;
      b.classList.remove('occupe');
    }
  });
  return b;
}
