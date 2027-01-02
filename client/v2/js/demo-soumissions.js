// Démonstration de la soumission en ligne (aucune requête) : les mêmes formes JSON que soumissions.py et
// reservations.py du serveur. Les soumissions vivent ici ; leur fil (envoyée, vue, acceptée, refusée, annulée) se
// réécrit dans celui de la personne, et demo.js n'a que trois petites fonctions à demander (statutDe, estEntrant,
// estReponse) pour les compter dans le statut et dans « À traiter ». travauxDe dit à l'horaire de la démo
// (demo-employes.js) quels travaux sont confirmés, et ce que les autres attendent.
import { totaux } from './soumission.js';
import { depotAuto } from './forfaits.js';

// Ce que demo.js prête : personnes, maintenant, iso, nouvelId, parametres, commerce, t ; l'agenda (libre, reserver,
// liberer) ; les paiements (paiements, paiement, virements, demander, noter, payer, annulerPaiement) ; statut (d'une
// personne), refus (ses passages à « Refusée » qui tiennent encore) et equipes (parmi des jours, ceux où une équipe est
// placée chez elle)
let C = null;
let LISTE = [];
// Forfaits, dépôt et contrat (reservations.py) : les défauts de la fiche d'un déménageur, comme ceux de Mobilo
let REG = null;               // { forfaits, depot_pourcent, taxes, source }
let CONTRATS = [];            // [{ id, nom, taille, quand, categorie, base64 | '' }] ; base64 vide : le contrat factice du site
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
const vueContrat = c => (c ? { id: c.id, nom: c.nom, taille: c.taille, quand: c.quand, categorie: c.categorie } : null);
const contratDe = categorie => CONTRATS.find(c => c.categorie === (categorie || ''));
const DELAIS = [0, 24, 48, 72, 168];
const vueReglages = () => ({ ...REG, forfaits: REG.forfaits.map(f => ({ ...f })), delais_depot_h: DELAIS, contrat: vueContrat(contratDe('')), contrats: CONTRATS.map(vueContrat) });
const NBSP = ' ';
const JOUR = 864e5;
const erreur = (statut, error, code) => ({ __erreur: true, statut, error, code });
const argent = c => `${(c / 100).toLocaleString('fr-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[\s ]/g, NBSP)}${NBSP}$`;
const parId = id => C.personnes().find(p => p.id === id);
const jeton = () => (C.nouvelId('') + 'Nk4tQm7xRv2LdWc8Hy5aZb3Pe').slice(0, 26);
const lienDe = so => `https://agenceuio.ca/soumission/#${so.jeton}`;

// Le fil d'une personne vu de demo.js (espace_client._evenements_soumission) : une soumission envoyée puis retirée ne
// compte plus ; confirmée par le patron (sans nom), elle n'attend personne ; annulée faute de dépôt après le oui du client,
// elle est à traiter ; un travail annulé par le patron ferme le dossier
export const statutDe = e => ({ soumission_envoyee: e.retiree ? null : 'soumission', soumission_acceptee: 'acceptee', soumission_refusee: 'refusee',
  soumission_annulee: { depot: 'soumission', travail: 'refusee' }[e.motif] }[e.sorte] || null);
export const estEntrant = e => (e.sorte === 'soumission_acceptee' && !!e.nom) || e.sorte === 'soumission_refusee'
  || (e.sorte === 'soumission_annulee' && e.motif === 'depot' && !!e.nom);
export const estReponse = e => e.sorte === 'soumission_envoyee' || (e.sorte === 'soumission_acceptee' && !e.nom)
  || (e.sorte === 'soumission_annulee' && e.motif === 'travail');
export const RAISONS = { soumission_acceptee: 'Soumission acceptée', soumission_refusee: 'Soumission refusée', soumission_annulee: 'Annulée, dépôt non payé' };

const LIGNES_DEM = [
  { description: 'Déménagement 4 ½, trois déménageurs et un camion', quantite: 4, prix_cents: 21000 },
  { description: 'Emballage et boîtes fournies', quantite: 1, prix_cents: 18500 },
  { description: 'Déplacement', quantite: 1, prix_cents: 7500 },
];
const LIGNES_PET = [
  { description: 'Déménagement 3 ½, deux déménageurs et un camion', quantite: 3, prix_cents: 16500 },
  { description: 'Protection des meubles', quantite: 1, prix_cents: 6000 },
];
const LIGNES_GRAND = [
  { description: 'Déménagement, 4 déménageurs (3 h incluses)', quantite: 1, prix_cents: 87500 },
  { description: 'Heure supplémentaire', quantite: 4, prix_cents: 22500 },
];

function fabriquer(p, { quand, vue, decide, etat, lignes, taxes = 'en_sus', depot = 0, envoi = 'courriel', nom = '', raison = '', travail = null, forfait: fo = '', evenement = '', contrat = null }) {
  const L = lignes.map(l => ({ ...l, total_cents: Math.round(l.prix_cents * l.quantite) }));
  const t = totaux(L, taxes);
  const so = {
    id: C.nouvelId('so_'), jeton: jeton(), personne: p.id, etat, quand, vue_le: vue || null, decide_le: decide || null, accepte_nom: nom, raison,
    envoi, langue: p.langue || 'fr', lignes: L, taxes, ...t, depot_cents: depot, validite: C.iso(Date.parse(quand) + 30 * JOUR).slice(0, 10), note: '',
    relances: [], dp: '', motif: '', travail, forfait: fo, evenement, contrat, reserve_le: '',
  };
  so.delai_h = delaiDe(so);
  LISTE.push(so);
  ecrireFil(so);
  return so;
}

// Le fil de la personne suit l'état de sa soumission, comme sur le serveur
function ecrireFil(so) {
  const p = parId(so.personne), x = { id: so.id, montant_cents: so.total_cents };
  const ev = [{ sorte: 'soumission_envoyee', quand: so.quand, ...x, envoi: so.envoi, retiree: so.etat === 'annulee' && !so.motif }];
  if (so.vue_le) ev.push({ sorte: 'soumission_vue', quand: so.vue_le, ...x });
  if (so.etat === 'acceptee') ev.push({ sorte: 'soumission_acceptee', quand: so.decide_le, ...x, nom: so.accepte_nom, depot_cents: so.depot_cents });
  if (so.etat === 'refusee') ev.push({ sorte: 'soumission_refusee', quand: so.decide_le, ...x, raison: so.raison });
  if (so.etat === 'annulee') ev.push({ sorte: 'soumission_annulee', quand: so.decide_le, ...x, motif: so.motif, nom: so.accepte_nom });
  p.ev = [...p.ev.filter(e => !(e.id === so.id && e.sorte.startsWith('soumission_'))), ...ev];
}

export function initialiser(contexte) {
  C = contexte;
  LISTE = [];
  REG = { forfaits: FORFAITS_DEPART.map(f => ({ ...f })), depot_pourcent: 30, depot_base: 'avant_taxes', taxes: 'en_sus', delai_depot_h: 24, source: 'fiche' };
  CONTRATS = [['ct_demo0001', 'Contrat de déménagement.pdf', 'Déménagement'], ['ct_demo0002', 'Contrat de désencombrement.pdf', 'Désencombrement']]
    .map(([id, nom, categorie]) => ({ id, nom, categorie, taille: 888, quand: C.t(-20, '09:00'), base64: '' }));
  const de = nom => C.personnes().find(p => p.nom === nom);
  const amelie = de('Amélie Côté'), simon = de('Simon Lévesque'), genevieve = de('Geneviève Poirier');
  const contrat = vueContrat(CONTRATS[0]);
  if (amelie) {
    // Acceptée, dépôt payé par carte : son travail est à l'horaire (le parcours complet, déjà fait)
    const so = fabriquer(amelie, { quand: C.t(-5, '15:30'), vue: C.t(-5, '19:10'), decide: C.t(-4, '08:50'), etat: 'acceptee', lignes: LIGNES_DEM, depot: 33000, nom: 'Amélie Côté',
      travail: { date: C.t(1).slice(0, 10), heure: '07:30', duree: 480 }, forfait: FORFAITS_DEPART[1].id, contrat });
    so.dp = C.demander(amelie, so.depot_cents, C.t(-4, '08:50'), C.t(-4, '09:02')).id;
    so.evenement = C.reserver(so, '3 déménageurs');
    so.reserve_le = C.t(-4, '09:02');
  }
  if (genevieve) {
    // Acceptée, dépôt demandé, pas encore payé : son travail attend sous l'horaire
    const so = fabriquer(genevieve, { quand: C.t(-10, '15:40'), vue: C.t(-9, '12:25'), decide: C.t(-2, '20:15'), etat: 'acceptee', lignes: LIGNES_GRAND, depot: 53250, nom: 'Geneviève Poirier',
      travail: { date: C.t(5).slice(0, 10), heure: '10:00', duree: 420 }, forfait: FORFAITS_DEPART[2].id, contrat });
    so.dp = C.demander(genevieve, so.depot_cents, C.t(-2, '20:15')).id;
  }
  if (simon) fabriquer(simon, { quand: C.t(-12, '14:20'), vue: C.t(-11, '18:02'), etat: 'vue', lignes: LIGNES_PET, depot: 16650, travail: { date: C.t(13).slice(0, 10), heure: '09:00', duree: 180 } });
}

// ─── Le dépôt et le travail, comme soumissions.py et reservations.py ──────
const maintenantIso = () => C.iso(C.maintenant());
const debutDe = so => (so.travail ? Date.parse(`${so.travail.date}T${so.travail.heure}:00-05:00`) : 0);
const depotDe = so => { const dp = so.dp && C.paiement(so.dp); return dp && dp.etat !== 'annule' ? dp : null; };
// Le dépôt d'un travail qui n'a pas commencé, ou qui n'aura pas lieu : pas encore d'avis Google à demander
export const estDepot = id => LISTE.some(s => s.dp === id && !(s.etat === 'acceptee' && s.travail && debutDe(s) <= C.maintenant()));
const ouverteDe = so => ['envoyee', 'vue'].includes(etatDe(so));
const paye = so => { const dp = depotDe(so); return !!dp && dp.etat === 'paye'; };
const confirmee = so => so.etat === 'acceptee' && !!so.travail && (!so.depot_cents || paye(so));
// Le délai gardé avec la soumission : celui des réglages, ou le plus long qui laisse 24 h au client pour payer ; 0 sans
// date, sans dépôt, ou quand le travail est trop proche
function delaiDe(so) {
  if (!so.travail || !so.depot_cents) return 0;
  const reste = (debutDe(so) - C.maintenant() - JOUR) / 36e5;
  return Math.max(0, ...DELAIS.filter(h => h <= REG.delai_depot_h && h <= reste));
}
const limiteDe = so => (so.travail && so.depot_cents && so.delai_h && !so.reserve_le ? C.iso(debutDe(so) - so.delai_h * 36e5) : null);
// Annulée faute de dépôt, et son jour n'est pas passé : un dépôt en retard la ramène
const rattrapable = so => so.etat === 'annulee' && so.motif === 'depot' && !!so.travail && so.travail.date >= maintenantIso().slice(0, 10);
function confirmable(so) {
  const dp = depotDe(so);
  if (dp && ['paye', 'attente'].includes(dp.etat)) return false;
  if (so.etat === 'annulee') return rattrapable(so);
  if (so.etat === 'acceptee') return so.depot_cents > 0;
  return ouverteDe(so) && !!(so.depot_cents || so.travail);
}
// L'argent arrivé de ce client depuis l'envoi, rattaché à aucun dépôt (reservations.argent_recu)
function recusDe(so) {
  if (!so.depot_cents) return [];
  const autres = LISTE.map(x => x.dp).filter(Boolean), famille = parId(so.personne).nom.split(' ').pop();
  const notes = C.paiements().filter(dp => dp.personne === so.personne && dp.etat === 'paye' && dp.paye_le >= so.quand && !autres.includes(dp.id))
    .map(dp => ({ id: dp.id, montant_cents: dp.montant_cents, quand: dp.paye_le, moyen: dp.moyen, de: '' }));
  const vus = C.virements().filter(v => v.etat === 'propose' && (v.demande ? v.demande === so.dp : v.quand >= so.quand
    && ([so.depot_cents, so.total_cents].includes(v.montant_cents) || v.de.includes(famille))))
    .map(v => ({ id: v.id, montant_cents: v.montant_cents, quand: v.quand, moyen: 'interac', de: v.de }));
  return [...notes, ...vus].sort((a, b) => (a.quand < b.quand ? 1 : -1));
}

// Acceptée par le client (nom), ou confirmée par le dépôt payé ou par le patron : elle ne s'annule alors plus toute seule.
// Un travail daté et payé entre à l'agenda.
function accepter(so, nom = '') {
  if (so.etat !== 'acceptee') Object.assign(so, { etat: 'acceptee', decide_le: maintenantIso(), accepte_nom: nom || so.accepte_nom, motif: '' });
  if (!nom) so.delai_h = 0;
  reserverSiPret(so);
  ecrireFil(so);
}
const reserver = so => { so.evenement = C.reserver(so, (REG.forfaits.find(f => f.id === so.forfait) || {}).nom || ''); };
function reserverSiPret(so) {
  if (!confirmee(so) || so.reserve_le) return;
  reserver(so);
  so.reserve_le = maintenantIso();
}
// Un paiement vient d'être noté (demo.js) : le dépôt de sa demande, ou le montant exact d'une soumission qui l'attend.
// Vrai pour un dépôt : le travail reste à faire, donc pas de demande d'avis Google.
export function apresPaiement(dp) {
  const enCours = s => ouverteDe(s) || s.etat === 'acceptee';
  const reglees = LISTE.filter(s => s.personne === dp.personne && s.depot_cents > 0 && !paye(s) && (enCours(s) || rattrapable(s))
    && [s.depot_cents, s.total_cents].includes(dp.montant_cents));
  const so = LISTE.find(s => s.dp === dp.id) || reglees.find(enCours) || reglees[0];
  if (!so) return false;
  if (!enCours(so) && !rattrapable(so)) return true;
  const ancien = depotDe(so);
  if (ancien && ancien.id !== dp.id) C.annulerPaiement(ancien.id);
  so.dp = dp.id;
  accepter(so);
  return estDepot(dp.id);
}
function annulerFaute(so, motif) {
  Object.assign(so, { etat: 'annulee', decide_le: maintenantIso(), motif });
  const dp = depotDe(so);
  if (dp && dp.etat === 'demande') C.annulerPaiement(dp.id);
  if (so.evenement && so.reserve_le) { C.liberer(so.evenement); so.evenement = ''; }      // celui que l'app a mis
  ecrireFil(so);
}

// soumissions.autre_jour : la soumission en cours dont le travail à venir n'est pas un de ces jours
export function autreJour(personne, jours) {
  const datees = LISTE.filter(s => s.personne === personne && (ouverteDe(s) || s.etat === 'acceptee') && s.travail && debutDe(s) > C.maintenant());
  return !datees.length || datees.some(s => jours.includes(s.travail.date)) ? null : enJson(datees.sort((a, b) => (a.quand < b.quand ? 1 : -1))[0]);
}

// Les travaux datés d'un client (reservations.travaux) : { date → { heure, etat, service, limite, montant_cents } }.
// demandes : les jours écrits dans ses demandes, la plus récente d'abord ([{ date, heure, quand }])
const RANGS = { annulee: 0, expiree: 1, confirme: 3 };       // (2 : les autres) deux du même jour : la plus avancée
const rang = t => (!t || !t.etat ? -1 : RANGS[t.etat] ?? 2);
const dureeDe = (s, f) => {                        // comme reservations.duree_de : la durée proposée pour l'équipe
  const min = s.travail ? s.travail.duree : 0;
  if (!s.forfait) return min > 60 ? min : null;
  if (!f || (min && min !== f.duree_min)) return min || null;
  const sup = s.lignes.filter(l => l.prix_cents && l.prix_cents === f.heure_sup_cents && /heure/i.test(l.description)).reduce((t, l) => t + l.quantite, 0);
  return Math.min(720, f.duree_min + Math.round(sup * 4) * 15);
};
export function travauxDe(p, demandes) {
  const sortie = new Map(), jour = maintenantIso().slice(0, 10), refus = C.refus(p);
  // Passé « Refusée » après tout ce qui s'est passé pour ce travail ; tout seul (30 jours sans réponse), un travail confirmé reste
  const refuse = (etat, ...dates) => { const d = dates.filter(Boolean).sort().pop() || ''; return refus.some(r => (!r.auto || etat !== 'confirme') && r.quand > d); };
  const datesDe = s => { const dp = depotDe(s) || {}; return [s.quand, s.decide_le, dp.quand, dp.paye_le, ...(refus.length ? recusDe(s).map(x => x.quand) : [])]; };
  const soums = LISTE.filter(s => s.personne === p.id).sort((a, b) => (a.quand < b.quand ? -1 : 1));
  const etatTravail = s => {
    const etat = etatDe(s), dp = depotDe(s);
    if (s.etat === 'acceptee' && (!s.depot_cents || paye(s))) return 'confirme';
    if (!['envoyee', 'vue', 'acceptee'].includes(etat)) return etat === 'expiree' ? 'expiree' : 'annulee';
    if ((dp && dp.etat === 'attente') || recusDe(s).length) return 'a_confirmer';
    return etat === 'acceptee' ? 'depot' : 'envoyee';
  };
  const vue = (s, etat, heure) => {
    const f = REG.forfaits.find(x => x.id === s.forfait);
    return { heure, duree: dureeDe(s, f), etat, service: f ? `${f.categorie}, ${f.nom}` : '', montant_cents: s.depot_cents, limite: ['envoyee', 'depot'].includes(etat) ? limiteDe(s) : null };
  };
  for (const s of soums.filter(x => x.travail)) {
    const etat = refuse(etatTravail(s), ...datesDe(s)) ? 'annulee' : etatTravail(s);
    if (rang({ etat }) >= rang(sortie.get(s.travail.date))) sortie.set(s.travail.date, vue(s, etat, s.travail.heure));
  }
  // Un jour écrit dans une demande : sa soumission sans date (celle qui est confirmée d'abord), sinon la demande elle-même
  const duJour = d => {
    const apres = soums.filter(s => !(s.etat === 'annulee' && !s.motif) && s.quand >= d.quand);
    const sure = [...apres].reverse().find(s => !s.travail && etatTravail(s) === 'confirme');
    const annule = { heure: d.heure, etat: 'annulee', montant_cents: 0, limite: null };
    if (apres.length) {
      if (!sure && apres.some(s => s.travail)) return null;
      const s = sure || apres[apres.length - 1];
      return refuse(etatTravail(s), d.quand, ...datesDe(s)) ? annule : vue(s, etatTravail(s), d.heure);
    }
    const depuis = C.paiements().filter(dp => dp.personne === p.id && dp.etat !== 'annule' && dp.quand >= d.quand);
    const parPatron = C.statut(p) === 'acceptee' && p.ev.some(e => e.sorte === 'statut' && e.statut === 'acceptee' && e.quand >= d.quand);
    if (refuse('demande', d.quand, ...depuis.flatMap(dp => [dp.quand, dp.paye_le]))) return annule;
    if (!REG.depot_pourcent || d.date < jour || parPatron || depuis.some(dp => dp.etat === 'paye')) return { heure: d.heure, etat: 'demande' };
    return { heure: d.heure, etat: depuis.length ? 'paiement' : 'sans_soumission', montant_cents: depuis.length ? depuis[depuis.length - 1].montant_cents : 0, limite: null };
  };
  for (const d of demandes) {
    const t = duJour(d);
    if (rang(t) > rang(sortie.get(d.date))) sortie.set(d.date, t);
  }
  return sortie;
}

function etatDe(so) {
  if (so.etat === 'envoyee' || so.etat === 'vue') return C.maintenant() > Date.parse(so.validite + 'T23:59:59-05:00') ? 'expiree' : so.etat;
  return so.etat;
}
const LIBELLES = { envoyee: 'Envoyée', vue: 'Vue', acceptee: 'Acceptée', refusee: 'Refusée', annulee: 'Annulée', expiree: 'Expirée' };

function enJson(so) {
  const etat = etatDe(so), ouverte = ouverteDe(so), dp = depotDe(so);
  const envoyes = [so.quand, ...so.relances].map(Date.parse);
  const { jeton: _j, dp: _dp, delai_h: _d, ...sortie } = so;
  const t = so.travail;
  return {
    ...sortie, etat, etat_brut: so.etat, libelle: LIBELLES[etat], lien: lienDe(so),
    depot: dp ? { id: dp.id, etat: dp.etat, montant_cents: dp.montant_cents, lien: 'https://agenceuio.ca/payer/#' + dp.jeton } : null,
    travail: t ? { date: t.date, heure: t.heure, duree: t.duree, fin: finDe(t.heure, t.duree) } : null,
    contrat: so.contrat ? { nom: so.contrat.nom, categorie: so.contrat.categorie } : null, reservee: !!so.reserve_le, reserve_le: so.reserve_le || null,
    confirmee: confirmee(so), limite: (ouverte || so.etat === 'acceptee') && !paye(so) ? limiteDe(so) : null, recus: confirmable(so) ? recusDe(so).slice(0, 3) : [],
    peut: {
      relancer: ouverte && so.relances.length < 2 && so.envoi !== 'lien' && C.maintenant() - Math.max(...envoyes) >= JOUR,
      annuler: ouverte || (so.etat === 'acceptee' && !(t && t.date < maintenantIso().slice(0, 10))),
      confirmer: confirmable(so), deplacer: ouverte || so.etat === 'acceptee',
      demander_depot: so.etat === 'acceptee' && so.depot_cents > 0 && !dp,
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
  const quandLong = iso => { const d = new Date(iso.slice(0, 10) + 'T12:00:00Z'); return `${JOURS_L[d.getUTCDay()]} ${d.getUTCDate() === 1 ? '1er' : d.getUTCDate()} ${mois[d.getUTCMonth()]} ${d.getUTCFullYear()} à ${heureTxt(iso.slice(11, 16))}`; };
  const limite = limiteDe({ ...c, delai_h: delaiDe(c) });
  return {
    commerce: C.commerce(), couleur: '#1D4ED8', bouton: 'Voir et accepter la soumission', bonjour: `Bonjour ${prenom},`,
    intro: `Voici la soumission de ${C.commerce()} pour votre déménagement.`,
    lignes: c.lignes.map(l => ({ ...l, total_cents: Math.round(l.prix_cents * l.quantite) })), taxes: c.taxes, ...t, note: c.note || '',
    valide: `Valide jusqu’au ${jour.getUTCDate()} ${mois[jour.getUTCMonth()]} ${jour.getUTCFullYear()}`,
    depot: c.depot_cents ? `Dépôt demandé à l’acceptation${NBSP}: ${argent(c.depot_cents)}` + (limite ? `, au plus tard le ${quandLong(limite)} (sinon la réservation est annulée)` : '') : '',
    travail: c.travail ? `Date du travail : ${quandLong(`${c.travail.date}T${c.travail.heure}:00-05:00`)}` : '',
    contrat: c.contrat ? 'Le contrat est joint à la soumission : lisez-le sur la page avant de l’accepter.' : '',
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
  const depot = c.depot_cents === undefined || c.depot_cents === null ? depotAuto(t, REG) : (Number(c.depot_cents) || 0);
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
  const joint = c.joindre_contrat === false || !c.contrat ? null : CONTRATS.find(x => x.id === c.contrat);
  if (c.contrat && !joint) return erreur(400, 'Ce contrat a été remplacé ou retiré. Fermez la soumission, puis rouvrez-la.', 'refus');
  return { lignes, taxes, depot_cents: depot, validite: c.validite, note: String(c.note || '').trim().slice(0, 500), envoi, courriel,
    travail, forfait: fo ? fo.id : '', evenement: travail && c.evenement ? String(c.evenement) : '',
    contrat: vueContrat(joint) };
}

const texteSms = (so, p) => `${C.commerce()} : votre soumission de ${argent(so.total_cents)}. Voir et accepter : ${lienDe(so)}`;
const smsUrl = (so, p) => (p.numero ? `sms:${p.numero}?&body=${encodeURIComponent(texteSms(so, p))}` : '');

// Forfaits et contrat (reservations.py) : mêmes formes que le serveur
function reglages(methode, chemin, c, q) {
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
    if (!DELAIS.includes(delai)) return erreur(400, 'Choisissez quand une soumission sans dépôt s’annule.', 'refus');
    if (!Number.isInteger(pct) || pct < 0 || pct > 100) return erreur(400, 'Le dépôt est un pourcentage entier de 0 à 100.', 'refus');
    REG = {
      forfaits: fs.map(f => ({ id: /^fo_[0-9a-f]{8}$/.test(f.id || '') ? f.id : C.nouvelId('fo_').slice(0, 11), categorie: String(f.categorie).trim().slice(0, 40), nom: String(f.nom).trim().slice(0, 60),
        prix_cents: f.prix_cents, inclus: String(f.inclus || '').trim().slice(0, 80), heure_sup_cents: Math.max(0, Number(f.heure_sup_cents) || 0), duree_min: Math.min(720, Math.max(15, Number(f.duree_min) || 60)) })),
      depot_pourcent: pct, depot_base: ['total', 'avant_taxes'].includes(c.depot_base) ? c.depot_base : REG.depot_base, taxes: ['aucune', 'en_sus', 'incluses'].includes(c.taxes) ? c.taxes : REG.taxes, delai_depot_h: delai, source: 'app',
    };
    return vueReglages();
  }
  if (chemin === '/portal/espace/contrat' && methode === 'GET') {
    const ct = CONTRATS.find(x => x.id === (q && q.get('id')));
    if (!ct) return erreur(404, 'Aucun contrat n’est enregistré.', 'introuvable');
    return ct.base64 ? { base64: ct.base64, type: 'application/pdf' } : { url: CONTRAT_DEMO };
  }
  if (chemin === '/portal/espace/contrat') {
    const m = /^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/.exec(String(c.pdf || ''));
    if (!m) return erreur(400, 'Ce fichier n’est pas un PDF.', 'refus');
    const taille = Math.floor(m[1].length * 3 / 4);
    if (taille > 3 * 1024 * 1024) return erreur(413, 'Le contrat doit faire 3 Mo au plus.', 'trop_long');
    if (!atob(m[1].slice(0, 8)).startsWith('%PDF-')) return erreur(400, 'Ce fichier n’est pas un PDF.', 'refus');
    const ct = { id: C.nouvelId('ct_'), categorie: String(c.categorie || ''), nom: String(c.nom || 'contrat.pdf').slice(0, 120), taille, quand: C.iso(C.maintenant()), base64: m[1] };
    CONTRATS = [...CONTRATS.filter(x => x.categorie !== ct.categorie), ct];
    return { ok: true, contrat: vueContrat(ct) };
  }
  if (chemin === '/portal/espace/contrat/retirer') { CONTRATS = CONTRATS.filter(x => x.categorie !== String(c.categorie || '')); return { ok: true, contrat: null }; }
  return erreur(404, 'Introuvable.', 'introuvable');
}

export function repondre(methode, chemin, corps, q) {
  const c = corps || {};
  if (/^\/portal\/espace\/(forfaits|contrat)/.test(chemin)) return reglages(methode, chemin, c, q);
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
    so.validite = v.validite; so.note = v.note;
    return { ok: true, avertissements, soumission: enJson(so), lien: lienDe(so), texte: v.envoi === 'messages' ? texteSms(so, p) : '', sms_url: v.envoi === 'messages' ? smsUrl(so, p) : '', courriel: v.envoi === 'courriel' ? v.courriel : '' };
  }
  const so = LISTE.find(s => s.id === c.id);
  if (!so) return erreur(404, 'Introuvable.', 'introuvable');
  const p = parId(so.personne), ouverte = ouverteDe(so);
  const reponse = plus => ({ ok: true, soumission: enJson(so), ...plus });
  switch (chemin.slice('/portal/espace/soumission/'.length)) {
    case 'annuler': {
      if (!enJson(so).peut.annuler) return erreur(400, 'Cette soumission est déjà terminée.', 'refus');
      const acceptee = so.etat === 'acceptee', jour = acceptee && so.travail ? so.travail.date : '';
      annulerFaute(so, acceptee ? 'travail' : '');
      return reponse({ avertissements: acceptee && so.evenement ? ['Retirez aussi le rendez-vous dans Google Agenda.'] : [], equipes: jour ? C.equipes(p.id, [jour]) : [] });
    }
    case 'relancer':
      if (!enJson(so).peut.relancer) return erreur(400, 'Une relance a déjà été envoyée il y a moins de 24 h, ou le maximum est atteint.', 'refus');
      so.relances.push(maintenantIso());
      return { ok: true, sms_url: so.envoi === 'messages' ? smsUrl(so, p) : '' };
    case 'confirmer': {               // « Dépôt reçu » : un moyen, ou un paiement déjà arrivé ; « aucun » : sans dépôt
      if (!confirmable(so)) return erreur(400, 'Cette soumission n’attend plus de confirmation.', 'refus');
      const recu = c.paiement ? recusDe(so).find(x => x.id === c.paiement) : null;
      if (c.paiement && !recu) return erreur(400, 'Ce paiement est introuvable ou déjà rattaché à un autre dépôt.', 'refus');
      const ancien = depotDe(so);
      if (c.moyen === 'aucun') so.depot_cents = 0;
      const libre = recu && !recu.id.startsWith('ip_') ? recu.id : '';
      if (ancien && ancien.etat === 'demande' && (libre || c.moyen === 'aucun' || (recu && recu.montant_cents !== so.depot_cents))) { C.annulerPaiement(ancien.id); so.dp = ''; }
      if (libre) so.dp = libre;
      else if (c.moyen !== 'aucun') {
        const moyen = recu ? 'interac' : c.moyen, dp = depotDe(so);
        if (dp) C.payer(dp, moyen); else so.dp = C.noter(p, recu ? recu.montant_cents : so.depot_cents, moyen).id;
        if (recu) for (const v of C.virements()) if (v.id === recu.id) Object.assign(v, { etat: 'confirme', demande: so.dp });
      }
      accepter(so);
      return reponse({ assigner: confirmee(so) });
    }
    case 'date': {                    // « Changer la date », ou l'ajouter
      if (!enJson(so).peut.deplacer) return erreur(400, 'La date de cette soumission ne se change plus.', 'refus');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(c.travail_date || '') || !/^\d{2}:\d{2}$/.test(c.travail_heure || '')) return erreur(400, 'Choisissez le jour et l’heure du travail.', 'refus');
      if (Date.parse(`${c.travail_date}T${c.travail_heure}:00-05:00`) < C.maintenant()) return erreur(400, 'Choisissez une date à venir.', 'refus');
      const avant = so.travail, f = REG.forfaits.find(x => x.id === so.forfait);
      so.travail = { date: c.travail_date, heure: c.travail_heure, duree: (avant && avant.duree) || (f && f.duree_min) || 60 };
      so.delai_h = paye(so) ? 0 : delaiDe(so);
      const conflits = C.libre(so.travail.date, so.travail.heure, so.travail.duree, so.evenement);
      if (so.reserve_le) reserver(so); else reserverSiPret(so);
      return reponse({ conflits, avertissements: conflits.map(x => `Déjà prévu : ${x.titre}, ${heureTxt(x.heure)} à ${heureTxt(x.fin)}`),
        equipes: avant && (avant.date !== so.travail.date || avant.heure !== so.travail.heure) ? C.equipes(p.id, [avant.date]) : [], assigner: confirmee(so) });
    }
    case 'demo-client':               // démonstration : le client accepte, puis paie le dépôt par carte
      if (!ouverte && so.etat !== 'acceptee') return erreur(400, 'Cette soumission a déjà reçu une réponse.', 'refus');
      if (ouverte) accepter(so, p.nom);
      if (so.depot_cents && !paye(so)) {
        if (!depotDe(so)) so.dp = C.demander(p, so.depot_cents, maintenantIso()).id;
        C.payer(depotDe(so), 'carte');
        accepter(so);
      }
      return reponse();
    case 'demo-sans-depot':           // démonstration : l'heure limite est passée sans dépôt
      if (!enJson(so).limite) return erreur(400, 'Cette soumission n’attend pas de dépôt.', 'refus');
      annulerFaute(so, 'depot');
      return reponse();
    case 'depot': {
      if (!enJson(so).peut.demander_depot) return erreur(400, 'Aucun dépôt à demander.', 'refus');
      const dp = C.demander(p, so.depot_cents, maintenantIso()), lien = 'https://agenceuio.ca/payer/#' + dp.jeton;
      so.dp = dp.id;
      return { ok: true, demande: { id: dp.id, montant_cents: so.depot_cents }, texte: `${C.commerce()} : dépôt de ${argent(so.depot_cents)}. ${lien}`,
        lien, courriel: p.courriel || '', sms_url: p.numero ? `sms:${p.numero}?&body=${encodeURIComponent(lien)}` : '' };
    }
    default: return erreur(404, 'Introuvable.', 'introuvable');
  }
}
