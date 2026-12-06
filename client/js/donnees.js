// Les lectures partagées entre écrans : l'accueil (pastilles, drapeaux), les paramètres
// (gardés tant que l'app est ouverte) et le centre (visites du site, gardé 10 min).
import { etat } from './etat.js';
import { lire } from './api.js';
import { maintenant } from './ui.js';

let accueilEnCours = null;

export function chargerAccueil() {
  if (accueilEnCours) return accueilEnCours;
  accueilEnCours = lire('/portal/espace/accueil')
    .then(a => {
      etat.accueil = a;
      etat.accueilLu = Date.now();
      etat.drapeaux = a.drapeaux || {};
      if (a.compte) etat.compte = a.compte;
      try { etat.surAccueil(a); } catch (e) { /* la coquille se remettra au prochain passage */ }
      return a;
    })
    .finally(() => { accueilEnCours = null; });
  return accueilEnCours;
}

export async function chargerParametres(frais = false) {
  if (etat.parametres && !frais) return etat.parametres;
  etat.parametres = await lire('/portal/espace/parametres');
  return etat.parametres;
}

export async function chargerCentre() {
  if (etat.centre && Date.now() - etat.centre.t < 10 * 60 * 1000) return etat.centre.donnees;
  const donnees = await lire('/portal/centre', { delai: 60000 });
  etat.centre = { t: Date.now(), donnees };
  return donnees;
}

// Les demandes du site des 30 derniers jours (taux « Visites → contacts », mêmes 30 jours que GA4)
export async function demandes30Jours() {
  const r = await lire('/portal/centre/demandes');
  const limite = maintenant().getTime() - 30 * 864e5;
  return (r.demandes || []).filter(d => Date.parse(d.quand) >= limite).length;
}

// Une écriture a changé l'état du commerce : l'accueil sera relu au prochain écran
export function invalider() {
  etat.accueil = null;
}
