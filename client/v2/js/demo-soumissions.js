// Démonstration de la soumission en ligne (aucune requête) : les mêmes formes JSON que soumissions.py du
// serveur. Les soumissions vivent ici ; leurs événements (envoyée, vue, acceptée, refusée, annulée) sont
// rangés dans le fil de la personne, et demo.js n'a que trois petites fonctions à demander (statutDe,
// estEntrant, estReponse) pour les compter dans le statut et dans « À traiter ».
import { totaux } from './soumission.js';

let C = null;                 // { personnes, maintenant, iso, nouvelId, parametres, commerce, t, libre, reserver }
let LISTE = [];
// Forfaits, dépôt et contrat (reservations.py) : les défauts de la fiche d'un déménageur, comme ceux de Mobilo
let REG = null;               // { forfaits, depot_pourcent, taxes, source }
let CONTRAT = null;           // { id, nom, taille, quand, base64 | null } ; base64 vide : le contrat factice du site
const CONTRAT_DEMO = '../../soumission/contrat-demo.pdf';
const forfait = (categorie, nom, prix, inclus, sup, duree) => ({ id: 'fo_' + (categorie + nom).split('').reduce((h, c) => (Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0), 2166136261).toString(16).padStart(8, '0').slice(0, 8),
  categorie, nom, prix_cents: prix, inclus, heure_sup_cents: sup, duree_min: duree });
const FORFAITS_DEPART = [
  forfait('Déménagement', '2 déménageurs', 60000, '3 h incluses', 12000, 180),
  forfait('Déménagement', '3 déménageurs', 75000, '3 h incluses', 17500, 180),
  forfait('Déménagement', '4 déménageurs', 87500, '3 h incluses', 22500, 180),
  forfait('Désencombrement', '1 article', 10000, '', 0, 60),
  forfait('Désencombrement', '1/4 de remorque', 30000, '', 0, 90),
  forfait('Désencombrement', '1/2 remorque', 55000, '', 0, 120),
  forfait('Désencombrement', '3/4 de remorque', 75000, '', 0, 150),
  forfait('Désencombrement', 'Remorque pleine', 95000, '', 0, 180),
];
const vueContrat = () => (CONTRAT ? { id: CONTRAT.id, nom: CONTRAT.nom, taille: CONTRAT.taille, quand: CONTRAT.quand } : null);
const vueReglages = () => ({ ...REG, forfaits: REG.forfaits.map(f => ({ ...f })), delais_depot_h: [0, 24, 48, 72, 168], contrat: vueContrat() });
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

function fabriquer(p, { quand, vue, decide, etat, lignes, taxes = 'en_sus', depot = 0, envoi = 'courriel', nom = '', raison = '', travail = null, forfait: fo = '', evenement = '', contrat = null }) {
  const L = lignes.map(l => ({ ...l, total_cents: Math.round(l.prix_cents * l.quantite) }));
  const t = totaux(L, taxes);
  const so = {
    id: C.nouvelId('so_'), jeton: jeton(), personne: p.id, etat, quand, vue_le: vue || null, decide_le: decide || null, accepte_nom: nom, raison,
    envoi, langue: 'fr', lignes: L, taxes, ...t, depot_cents: depot, validite: C.iso(Date.parse(quand) + 30 * JOUR).slice(0, 10), note: '',
    relances: [], depot: null, travail, forfait: fo, evenement, contrat, reserve_le: '',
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
  REG = { forfaits: FORFAITS_DEPART.map(f => ({ ...f })), depot_pourcent: 30, taxes: 'en_sus', delai_depot_h: 24, source: 'fiche' };
  CONTRAT = { id: 'ct_demo0001', nom: 'Contrat de service.pdf', taille: 888, quand: C.t(-20, '09:00'), base64: '' };
  const amelie = C.personnes().find(p => p.nom === 'Amélie Côté');
  const simon = C.personnes().find(p => p.nom === 'Simon Lévesque');
  if (amelie) {
    // Acceptée, dépôt payé, réservée à l'agenda (le parcours complet, déjà fait)
    const so = fabriquer(amelie, { quand: C.t(-5, '15:30'), vue: C.t(-5, '19:10'), decide: C.t(-4, '08:50'), etat: 'acceptee', lignes: LIGNES_DEM, depot: 37942, nom: 'Amélie Côté',
      travail: { date: C.t(4).slice(0, 10), heure: '08:00', duree: 240 }, forfait: FORFAITS_DEPART[1].id, contrat: { id: CONTRAT.id, nom: CONTRAT.nom } });
    so.depot = { id: C.nouvelId('dp_'), etat: 'paye', montant_cents: 37942, lien: '' };
    so.evenement = C.reserver(so, '3 déménageurs');
    so.reserve_le = C.t(-4, '09:02');
  }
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
  const t = so.travail;
  return {
    ...sortie, etat, etat_brut: so.etat, libelle: LIBELLES[etat], lien: lienDe(so),
    travail: t ? { date: t.date, heure: t.heure, duree: t.duree, fin: finDe(t.heure, t.duree) } : null,
    contrat: so.contrat ? { nom: so.contrat.nom } : null, reservee: !!so.reserve_le, reserve_le: so.reserve_le || '',
    peut: {
      relancer: ouverte && so.relances.length < 2 && so.envoi !== 'lien' && C.maintenant() - Math.max(...envoyes) >= JOUR,
      annuler: ouverte,
      demander_depot: so.etat === 'acceptee' && so.depot_cents > 0 && !so.depot,
    },
  };
}

const finDe = (hm, min) => {
  const [h, m] = hm.split(':').map(Number);
  const x = (h * 60 + m + Number(min || 0)) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`;
};
const JOURS_L = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const heureTxt = hm => { const [h, m] = hm.split(':').map(Number); return `${h}${NBSP}h${m ? NBSP + String(m).padStart(2, '0') : ''}`; };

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
    depot: [c.travail ? (() => { const d = new Date(c.travail.date + 'T12:00:00Z'); return `Travail prévu le ${JOURS_L[d.getUTCDay()]} ${d.getUTCDate() === 1 ? '1er' : d.getUTCDate()} ${mois[d.getUTCMonth()]} à ${heureTxt(c.travail.heure)}.`; })() : '',
      c.depot_cents ? `Dépôt à l’acceptation${NBSP}: ${argent(c.depot_cents)}.` : '', c.contrat ? 'Le contrat est joint à la soumission en ligne.' : ''].filter(Boolean).join(' '),
    lien_note: 'Vous pouvez accepter ou refuser en ligne, sans créer de compte.',
    numeros: c.taxes !== 'aucune' && C.parametres().no_tps ? `TPS ${C.parametres().no_tps}${C.parametres().no_tvq ? `, TVQ ${C.parametres().no_tvq}` : ''}` : '',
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
  const depot = c.depot_cents === undefined || c.depot_cents === null ? Math.floor((2 * t.total_cents * REG.depot_pourcent + 100) / 200) : (Number(c.depot_cents) || 0);
  if (depot && (depot < 100 || depot > t.total_cents)) return erreur(400, 'Le dépôt doit être d’au moins 1,00 $ et ne peut dépasser le total.', 'refus');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.validite || '') || Date.parse(c.validite + 'T23:59:59-05:00') < C.maintenant()) return erreur(400, 'Choisissez une date de validité à venir.', 'refus');
  const envoi = ['courriel', 'messages', 'lien'].includes(c.envoi) ? c.envoi : 'lien';
  const courriel = String(c.courriel || p.courriel || '').trim();
  if (envoi === 'courriel' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(courriel)) return erreur(400, 'Écrivez le courriel du client.', 'refus');
  let travail = null;
  if (c.travail_date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.travail_date) || !/^\d{2}:\d{2}$/.test(c.travail_heure || '')) return erreur(400, 'Choisissez le jour et l’heure du travail.', 'refus');
    travail = { date: c.travail_date, heure: c.travail_heure, duree: Math.min(720, Math.max(15, Number(c.duree) || 60)) };
  }
  const fo = REG.forfaits.find(f => f.id === c.forfait);
  const joindre = c.joindre_contrat === undefined ? !!CONTRAT : !!c.joindre_contrat;
  return { lignes, taxes, depot_cents: depot, validite: c.validite, note: String(c.note || '').trim().slice(0, 500), envoi, courriel,
    travail, forfait: fo ? fo.id : '', nomForfait: fo ? fo.nom : '', evenement: travail && c.evenement ? String(c.evenement) : '',
    contrat: joindre && CONTRAT ? { id: CONTRAT.id, nom: CONTRAT.nom } : null };
}

const texteSms = (so, p) => `${C.commerce()} : votre soumission de ${argent(so.total_cents)}. Voir et accepter : ${lienDe(so)}`;
const smsUrl = (so, p) => (p.numero ? `sms:${p.numero}?&body=${encodeURIComponent(texteSms(so, p))}` : '');

// Forfaits et contrat (reservations.py) : mêmes formes que le serveur
function reglages(methode, chemin, c) {
  if (chemin === '/portal/espace/forfaits') {
    if (methode === 'GET') return vueReglages();
    const fs = Array.isArray(c.forfaits) ? c.forfaits : REG.forfaits;
    if (fs.length > 40) return erreur(400, 'Quarante forfaits au plus.', 'refus');
    for (const f of fs) {
      if (!String(f.nom || '').trim() || !String(f.categorie || '').trim()) return erreur(400, 'Chaque forfait a une catégorie et un nom.', 'refus');
      if (!Number.isInteger(f.prix_cents) || f.prix_cents < 100 || f.prix_cents > 100000000) return erreur(400, 'Le prix d’un forfait doit être entre 1,00 $ et 1 000 000,00 $.', 'refus');
    }
    const pct = c.depot_pourcent === undefined ? REG.depot_pourcent : Number(c.depot_pourcent);
    const delai = c.delai_depot_h == null ? REG.delai_depot_h : c.delai_depot_h;
    if (![0, 24, 48, 72, 168].includes(delai)) return erreur(400, 'Choisissez quand une soumission sans dépôt s’annule.', 'refus');
    if (!Number.isInteger(pct) || pct < 0 || pct > 100) return erreur(400, 'Le dépôt est un pourcentage entier de 0 à 100.', 'refus');
    REG = {
      forfaits: fs.map(f => ({ id: /^fo_[0-9a-f]{8}$/.test(f.id || '') ? f.id : C.nouvelId('fo_').slice(0, 11), categorie: String(f.categorie).trim().slice(0, 40), nom: String(f.nom).trim().slice(0, 60),
        prix_cents: f.prix_cents, inclus: String(f.inclus || '').trim().slice(0, 80), heure_sup_cents: Math.max(0, Number(f.heure_sup_cents) || 0), duree_min: Math.min(720, Math.max(15, Number(f.duree_min) || 60)) })),
      depot_pourcent: pct, taxes: ['aucune', 'en_sus', 'incluses'].includes(c.taxes) ? c.taxes : REG.taxes, delai_depot_h: delai, source: 'app',
    };
    return vueReglages();
  }
  if (chemin === '/portal/espace/contrat' && methode === 'GET') {
    if (!CONTRAT) return erreur(404, 'Aucun contrat n’est enregistré.', 'introuvable');
    return CONTRAT.base64 ? { base64: CONTRAT.base64, type: 'application/pdf' } : { url: CONTRAT_DEMO };
  }
  if (chemin === '/portal/espace/contrat') {
    const m = /^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/.exec(String(c.pdf || ''));
    if (!m) return erreur(400, 'Ce fichier n’est pas un PDF.', 'refus');
    const taille = Math.floor(m[1].length * 3 / 4);
    if (taille > 3 * 1024 * 1024) return erreur(413, 'Le contrat doit faire 3 Mo au plus.', 'trop_long');
    if (!atob(m[1].slice(0, 8)).startsWith('%PDF-')) return erreur(400, 'Ce fichier n’est pas un PDF.', 'refus');
    CONTRAT = { id: C.nouvelId('ct_'), nom: String(c.nom || 'contrat.pdf').slice(0, 120), taille, quand: C.iso(C.maintenant()), base64: m[1] };
    return { ok: true, contrat: vueContrat() };
  }
  if (chemin === '/portal/espace/contrat/retirer') { CONTRAT = null; return { ok: true, contrat: null }; }
  return erreur(404, 'Introuvable.', 'introuvable');
}

export function repondre(methode, chemin, corps, q) {
  const c = corps || {};
  if (/^\/portal\/espace\/(forfaits|contrat)/.test(chemin)) return reglages(methode, chemin, c);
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
    const avertissements = v.travail && !v.evenement && C.libre(v.travail.date, v.travail.heure, v.travail.duree).length
      ? [{ conflits: C.libre(v.travail.date, v.travail.heure, v.travail.duree) }] : [];
    if (chemin.endsWith('/apercu')) return { sujet: `Soumission - ${C.commerce()} : ${argent(sortie.total_cents)}`, parties: sortie, total_cents: sortie.total_cents, avertissements };
    const so = fabriquer(p, { quand: C.iso(C.maintenant()), etat: 'envoyee', lignes: v.lignes, taxes: v.taxes, depot: v.depot_cents, envoi: v.envoi,
      travail: v.travail, forfait: v.forfait, evenement: v.evenement, contrat: v.contrat });
    so.validite = v.validite; so.note = v.note; so.nomForfait = v.nomForfait;
    return { ok: true, avertissements, soumission: enJson(so), lien: lienDe(so), texte: v.envoi === 'messages' ? texteSms(so, p) : '', sms_url: v.envoi === 'messages' ? smsUrl(so, p) : '', courriel: v.envoi === 'courriel' ? v.courriel : '' };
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
  if (chemin === '/portal/espace/soumission/demo-client') {     // démonstration : le client accepte, paie le dépôt ; réservé
    if (!ouverte) return erreur(400, 'Cette soumission a déjà reçu une réponse.', 'refus');
    const quand = C.iso(C.maintenant());
    so.etat = 'acceptee'; so.decide_le = quand; so.accepte_nom = p.nom;
    p.ev.push({ sorte: 'soumission_acceptee', quand, id: so.id, montant_cents: so.total_cents, nom: p.nom, depot_cents: so.depot_cents });
    if (so.depot_cents) so.depot = { id: C.nouvelId('dp_'), etat: 'paye', montant_cents: so.depot_cents, lien: '' };
    if (so.travail && (so.depot_cents ? so.depot.etat === 'paye' : true)) {
      so.evenement = C.reserver(so, so.nomForfait || '');
      so.reserve_le = quand;
    }
    return { ok: true, soumission: enJson(so) };
  }
  if (chemin === '/portal/espace/soumission/depot') {
    if (so.etat !== 'acceptee' || !so.depot_cents) return erreur(400, 'Aucun dépôt à demander.', 'refus');
    so.depot = { id: C.nouvelId('dp_'), etat: 'demande', montant_cents: so.depot_cents, lien: 'https://agenceuio.ca/payer/#' + jeton() };
    return { ok: true, demande: { id: so.depot.id, montant_cents: so.depot_cents }, texte: `${C.commerce()} : dépôt de ${argent(so.depot_cents)}. ${so.depot.lien}`,
      lien: so.depot.lien, courriel: p.courriel || '', sms_url: p.numero ? `sms:${p.numero}?&body=${encodeURIComponent(so.depot.lien)}` : '' };
  }
  return erreur(404, 'Introuvable.', 'introuvable');
}
