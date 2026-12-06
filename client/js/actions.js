// Gestes partagés entre le Tableau de bord, Clients et la fiche : appeler (l'heure de l'appel est
// notée juste avant d'ouvrir tel:), écrire, « Traité ».
import { envoyer } from './api.js';
import { el, icone, hex, heure, jourMois, ecartJours, annoncer } from './ui.js';
import { invalider } from './donnees.js';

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

export async function traiter(id) {
  const r = await envoyer('/portal/espace/client/traite', { id, cle: hex(8) });
  invalider();
  return r;
}

export function boutonTraite(p, { classe = 'bt', apres }) {
  const b = el('button', { type: 'button', class: classe, 'aria-label': p.nom ? `Traité : ${p.nom}` : 'Traité' }, icone('check'), 'Traité');
  b.addEventListener('click', async () => {
    b.disabled = true;
    b.classList.add('occupe');
    try {
      const r = await traiter(p.id);
      annoncer(p.nom ? `Demande traitée : ${p.nom}.` : 'Demande traitée.');
      if (apres) apres(r);
    } catch (e) {
      annoncer(e.message, { erreur: true });
      b.disabled = false;
      b.classList.remove('occupe');
    }
  });
  return b;
}
