// Démonstration de la soumission en ligne (aucune requête) : les mêmes formes JSON que soumissions.py du
// serveur. Les soumissions vivent ici ; leurs événements (envoyée, vue, acceptée, refusée, annulée) sont
// rangés dans le fil de la personne, et demo.js n'a que trois petites fonctions à demander (statutDe,
// estEntrant, estReponse) pour les compter dans le statut et dans « À traiter ».
import { totaux } from './soumission.js';

let C = null;                 // { personnes, maintenant, iso, nouvelId, parametres, commerce, t }
let LISTE = [];
const NBSP = ' ';
const JOUR = 864e5;
const erreur = (statut, error, code) => ({ __erreur: true, statut, error, code });
const argent = c => `${(c / 100).toLocaleString('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\s ]/g, NBSP)}${NBSP}$`;
const parId = id => C.personnes().find(p => p.id === id);
const jeton = () => (C.nouvelId('') + 'Nk4tQm7xRv2LdWc8Hy5aZb3Pe').slice(0, 26);
const lienDe = so => `https://agenceuio.ca/soumission/#${so.jeton}`;

export const statutDe = e => (e.sorte === 'soumission_envoyee' ? (e.annulee ? null : 'soumission')
  : e.sorte === 'soumission_acceptee' ? 'acceptee' : e.sorte === 'soumission_refusee' ? 'refusee' : null);
export const estEntrant = e => e.sorte === 'soumission_acceptee' || e.sorte === 'soumission_refusee';
export const estReponse = e => e.sorte === 'soumission_envoyee';
export const RAISONS = { soumission_acceptee: 'Soumission acceptée', soumission_refusee: 'Soumission refusée' };

const LIGNES_DEM = [
  { description: 'Déménagement 4 ½, trois déménageurs et un camion', quantite: 4, prix_cents: 21000 },
  { description: 'Emballage et boîtes fournies', quantite: 1, prix_cents: 18500 },
  { description: 'Déplacement', quantite: 1, prix_cents: 7500 },
];
const LIGNES_PET = [
  { description: 'Déménagement 3 ½, deux déménageurs et un camion', quantite: 3, prix_cents: 16500 },
  { description: 'Protection des meubles', quantite: 1, prix_cents: 6000 },
];

function fabriquer(p, { quand, vue, decide, etat, lignes, taxes = 'en_sus', depot = 0, envoi = 'courriel', nom = '', raison = '' }) {
  const L = lignes.map(l => ({ ...l, total_cents: Math.round(l.prix_cents * l.quantite) }));
  const t = totaux(L, taxes);
  const so = {
    id: C.nouvelId('so_'), jeton: jeton(), personne: p.id, etat, quand, vue_le: vue || null, decide_le: decide || null, accepte_nom: nom, raison,
    envoi, langue: 'fr', lignes: L, taxes, ...t, depot_cents: depot, validite: C.iso(Date.parse(quand) + 30 * JOUR).slice(0, 10), note: '',
    relances: [], depot: null,
  };
  LISTE.push(so);
  p.ev.push({ sorte: 'soumission_envoyee', quand, id: so.id, montant_cents: so.total_cents, envoi });
  if (vue) p.ev.push({ sorte: 'soumission_vue', quand: vue, id: so.id, montant_cents: so.total_cents });
  if (etat === 'acceptee') p.ev.push({ sorte: 'soumission_acceptee', quand: decide, id: so.id, montant_cents: so.total_cents, nom, depot_cents: depot });
  if (etat === 'refusee') p.ev.push({ sorte: 'soumission_refusee', quand: decide, id: so.id, montant_cents: so.total_cents, raison });
  return so;
}

export function initialiser(contexte) {
  C = contexte;
  LISTE = [];
  const amelie = C.personnes().find(p => p.nom === 'Amélie Côté');
  const simon = C.personnes().find(p => p.nom === 'Simon Lévesque');
  if (amelie) fabriquer(amelie, { quand: C.t(-5, '15:30'), vue: C.t(-5, '19:10'), decide: C.t(-4, '08:50'), etat: 'acceptee', lignes: LIGNES_DEM, depot: 30000, nom: 'Amélie Côté' });
  if (simon) fabriquer(simon, { quand: C.t(-12, '14:20'), vue: C.t(-11, '18:02'), etat: 'vue', lignes: LIGNES_PET });
}

function etatDe(so) {
  if (so.etat === 'envoyee' || so.etat === 'vue') return C.maintenant() > Date.parse(so.validite + 'T23:59:59-05:00') ? 'expiree' : so.etat;
  return so.etat;
}
const LIBELLES = { envoyee: 'Envoyée', vue: 'Vue', acceptee: 'Acceptée', refusee: 'Refusée', annulee: 'Annulée', expiree: 'Expirée' };

function enJson(so) {
  const etat = etatDe(so);
  const ouverte = etat === 'envoyee' || etat === 'vue';
  const envoyes = [so.quand, ...so.relances].map(Date.parse);
  const { jeton: _j, ...sortie } = so;
  return {
    ...sortie, etat, etat_brut: so.etat, libelle: LIBELLES[etat], lien: lienDe(so),
    peut: {
      relancer: ouverte && so.relances.length < 2 && so.envoi !== 'lien' && C.maintenant() - Math.max(...envoyes) >= JOUR,
      annuler: ouverte,
      demander_depot: so.etat === 'acceptee' && so.depot_cents > 0 && !so.depot,
    },
  };
}

function parties(p, c) {
  const t = totaux(c.lignes.map(l => ({ ...l, total_cents: Math.round(l.prix_cents * l.quantite) })), c.taxes);
  const prenom = p.nom.split(' ')[0];
  const jour = new Date(c.validite + 'T12:00:00Z');
  const mois = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  return {
    commerce: C.commerce(), couleur: '#1D4ED8', bouton: 'Voir et accepter la soumission', bonjour: `Bonjour ${prenom},`,
    intro: `Voici la soumission de ${C.commerce()} pour votre déménagement.`,
    lignes: c.lignes.map(l => ({ ...l, total_cents: Math.round(l.prix_cents * l.quantite) })), taxes: c.taxes, ...t, note: c.note || '',
    valide: `Soumission valide jusqu’au ${jour.getUTCDate()} ${mois[jour.getUTCMonth()]} ${jour.getUTCFullYear()}.`,
    depot: c.depot_cents ? `Dépôt à l’acceptation : ${argent(c.depot_cents)}.` : '',
    lien_note: 'Vous pouvez accepter ou refuser en ligne, sans créer de compte.',
    numeros: c.taxes !== 'aucune' && C.parametres().no_tps ? `TPS ${C.parametres().no_tps}${C.parametres().no_tvq ? ` · TVQ ${C.parametres().no_tvq}` : ''}` : '',
    question: 'Une question sur cette soumission : répondez à ce message.', merci: 'Merci de votre confiance.', signature: C.parametres().signature || C.commerce(),
  };
}

function lireCorps(c, p) {
  if (!Array.isArray(c.lignes) || !c.lignes.length) return erreur(400, 'Ajoutez au moins une ligne.', 'refus');
  const lignes = [];
  for (const l of c.lignes) {
    const description = String(l.description || '').trim();
    if (!description) return erreur(400, 'Chaque ligne a une description.', 'refus');
    const q = Number(l.quantite);
    if (!(q >= 0.01 && q <= 9999)) return erreur(400, 'La quantité doit être entre 0,01 et 9 999, avec deux décimales au plus.', 'refus');
    if (!Number.isInteger(l.prix_cents) || l.prix_cents < 0) return erreur(400, 'Inscrivez le prix de chaque ligne.', 'refus');
    lignes.push({ description: description.slice(0, 120), quantite: q, prix_cents: l.prix_cents });
  }
  const taxes = ['aucune', 'en_sus', 'incluses'].includes(c.taxes) ? c.taxes : 'aucune';
  const t = totaux(lignes.map(l => ({ ...l, total_cents: Math.round(l.prix_cents * l.quantite) })), taxes);
  if (t.total_cents < 100) return erreur(400, 'Le total doit être d’au moins 1,00 $.', 'refus');
  const depot = Number(c.depot_cents) || 0;
  if (depot && (depot < 100 || depot > t.total_cents)) return erreur(400, 'Le dépôt doit être d’au moins 1,00 $ et ne peut dépasser le total.', 'refus');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.validite || '') || Date.parse(c.validite + 'T23:59:59-05:00') < C.maintenant()) return erreur(400, 'Choisissez une date de validité à venir.', 'refus');
  const envoi = ['courriel', 'messages', 'lien'].includes(c.envoi) ? c.envoi : 'lien';
  const courriel = String(c.courriel || p.courriel || '').trim();
  if (envoi === 'courriel' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(courriel)) return erreur(400, 'Écrivez le courriel du client.', 'refus');
  return { lignes, taxes, depot_cents: depot, validite: c.validite, note: String(c.note || '').trim().slice(0, 500), envoi, courriel };
}

const texteSms = (so, p) => `${C.commerce()} : votre soumission de ${argent(so.total_cents)}. Voir et accepter : ${lienDe(so)}`;
const smsUrl = (so, p) => (p.numero ? `sms:${p.numero}?&body=${encodeURIComponent(texteSms(so, p))}` : '');

export function repondre(methode, chemin, corps, q) {
  const c = corps || {};
  if (methode === 'GET') {
    const p = parId(q.get('id'));
    if (!p) return erreur(404, 'Introuvable.', 'introuvable');
    const dans30 = C.iso(C.maintenant() + 30 * JOUR).slice(0, 10);
    const prm = C.parametres();
    return {
      soumissions: LISTE.filter(s => s.personne === p.id).sort((a, b) => (a.quand < b.quand ? 1 : -1)).map(enJson),
      peut: { courriel: !!p.courriel, messages: !!p.numero, depot: true },
      reglages: { taxes: 'en_sus', no_tps: prm.no_tps || '', no_tvq: prm.no_tvq || '', relance: prm.relance_soumission !== false, validite_jours: 30, validite: dans30, langue: p.langue || 'fr' },
    };
  }
  if (chemin === '/portal/espace/soumission/apercu' || chemin === '/portal/espace/soumission') {
    const p = parId(c.id);
    if (!p) return erreur(404, 'Introuvable.', 'introuvable');
    const v = lireCorps(c, p);
    if (v.__erreur) return v;
    const sortie = parties(p, v);
    if (chemin.endsWith('/apercu')) return { sujet: `Soumission de ${C.commerce()} · ${argent(sortie.total_cents)}`, parties: sortie, total_cents: sortie.total_cents };
    const so = fabriquer(p, { quand: C.iso(C.maintenant()), etat: 'envoyee', lignes: v.lignes, taxes: v.taxes, depot: v.depot_cents, envoi: v.envoi });
    so.validite = v.validite; so.note = v.note;
    return { ok: true, soumission: enJson(so), lien: lienDe(so), texte: v.envoi === 'messages' ? texteSms(so, p) : '', sms_url: v.envoi === 'messages' ? smsUrl(so, p) : '', courriel: v.envoi === 'courriel' ? v.courriel : '' };
  }
  const so = LISTE.find(s => s.id === c.id);
  if (!so) return erreur(404, 'Introuvable.', 'introuvable');
  const p = parId(so.personne);
  const ouverte = so.etat === 'envoyee' || so.etat === 'vue';
  if (chemin === '/portal/espace/soumission/annuler') {
    if (!ouverte) return erreur(400, 'Cette soumission a déjà reçu une réponse.', 'refus');
    so.etat = 'annulee'; so.decide_le = C.iso(C.maintenant());
    for (const e of p.ev) if (e.sorte === 'soumission_envoyee' && e.id === so.id) e.annulee = true;
    p.ev.push({ sorte: 'soumission_annulee', quand: so.decide_le, id: so.id, montant_cents: so.total_cents });
    return { ok: true, soumission: enJson(so) };
  }
  if (chemin === '/portal/espace/soumission/relancer') {
    if (!enJson(so).peut.relancer) return erreur(400, 'Une relance a déjà été envoyée il y a moins de 24 h, ou le maximum est atteint.', 'refus');
    so.relances.push(C.iso(C.maintenant()));
    return { ok: true, sms_url: so.envoi === 'messages' ? smsUrl(so, p) : '' };
  }
  if (chemin === '/portal/espace/soumission/depot') {
    if (so.etat !== 'acceptee' || !so.depot_cents) return erreur(400, 'Aucun dépôt à demander.', 'refus');
    so.depot = { id: C.nouvelId('dp_'), etat: 'demande', montant_cents: so.depot_cents, lien: 'https://agenceuio.ca/payer/#' + jeton() };
    return { ok: true, demande: { id: so.depot.id, montant_cents: so.depot_cents }, texte: `${C.commerce()} : dépôt de ${argent(so.depot_cents)}. ${so.depot.lien}`,
      lien: so.depot.lien, courriel: p.courriel || '', sms_url: p.numero ? `sms:${p.numero}?&body=${encodeURIComponent(so.depot.lien)}` : '' };
  }
  return erreur(404, 'Introuvable.', 'introuvable');
}
