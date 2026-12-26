// Démonstrations sans réseau : ?demo=1 « Déménagements Exemple » (sans agent) et ?demo=agent
// « Plomberie Exemple » (l'agent répondeur : appels, textos, agenda). Chaque route de l'app reçoit
// la même forme JSON que le serveur ; les écritures restent en mémoire. Tous les totaux sont calculés
// à partir des mêmes événements, avec les règles du contrat (§4) : ils concordent d'un écran à l'autre.
// Personnes, numéros (555-01xx) et courriels (@exemple.ca) inventés. Heure fictive : lundi 7 décembre 2026.
import { texteDemande, lienSms, lienCourriel } from './textes.js';
import { BACKEND } from './api.js';
import * as employesDemo from './demo-employes.js';
import * as soumissionsDemo from './demo-soumissions.js';

const BASE = Date.parse('2026-12-07T10:05:00-05:00');
const JOUR = 864e5;
let T0 = Date.now();
export const horloge = () => new Date(BASE + (Date.now() - T0));
const maintenant = () => horloge().getTime();

let D = null;

// ─── Dates (décembre et novembre : heure normale de l'Est, UTC−5) ─────────
function t(jours, hm = '12:00') {
  const d = new Date(Date.UTC(2026, 11, 7 + jours));
  return `${d.toISOString().slice(0, 10)}T${hm}:00-05:00`;
}
const iso = ms => new Date(ms - 5 * 3600e3).toISOString().slice(0, 19) + '-05:00';
const ms = x => Date.parse(x);
const jourDe = x => iso(ms(x)).slice(0, 10);
const aujourdhui = () => jourDe(iso(maintenant()));
const plusJours = (cle, n) => new Date(Date.parse(cle + 'T12:00:00Z') + n * JOUR).toISOString().slice(0, 10);
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const titreMois = cle => { const [a, m] = cle.split('-').map(Number); return `${MOIS[m - 1][0].toUpperCase()}${MOIS[m - 1].slice(1)} ${a}`; };
const titreJour = cle => { const d = new Date(cle + 'T12:00:00Z'); const j = d.getUTCDate(); return `${JOURS[d.getUTCDay()]} ${j === 1 ? '1er' : j} ${MOIS[d.getUTCMonth()]}`; };

function idDe(prefixe, texte) {
  let h1 = 0x811c9dc5, h2 = 0x1b873593;
  for (const c of texte) { h1 = Math.imul(h1 ^ c.charCodeAt(0), 16777619); h2 = Math.imul(h2 ^ c.charCodeAt(0), 2246822519); }
  return prefixe + ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')).slice(0, 12);
}
let compteur = 0;
const nouvelId = prefixe => idDe(prefixe, `${prefixe}${Date.now()}${++compteur}${Math.random()}`);

const telDe = n => { const c = n.replace(/\D/g, ''); return `${c.slice(0, 3)} ${c.slice(3, 6)}-${c.slice(6)}`; };
const e164 = n => '+1' + n.replace(/\D/g, '');
const itin = a => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(a);

// ─── Fabrication des personnes et de leurs événements ─────────────────────
// Le courriel de rappel de la veille (le même message de base que le serveur, espace_paiements.MODELE_RAPPEL_DEFAUT)
const MODELE_RAPPEL = 'Bonjour [nom],\n\nPetit rappel de votre rendez-vous avec [entreprise] [date et heure].\n\nAdresse : [adresse]\n\n'
  + 'Motif : [motif]\n\nPour changer ou annuler, répondez à ce courriel ou appelez au [téléphone].\n\nÀ demain !\n[entreprise]';

// Téléphone et courriel écrits par le patron (ajout, « Coordonnées ») : un champ vide reste vide
function coordonneesDemo(tel, courriel) {
  const t = String(tel || '').trim(), m = String(courriel || '').trim();
  const chiffres = t.replace(/\D/g, '');
  const estTel = chiffres.length === 10 || (chiffres.length === 11 && chiffres[0] === '1');
  if (t && !estTel) return erreur(400, 'Ce numéro de téléphone n’est pas valide (Canada ou États-Unis).', 'refus');
  if (m && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(m)) return erreur(400, 'Ce courriel n’est pas valide.', 'refus');
  if (!t && !m) return erreur(400, 'Écrivez un numéro de téléphone ou un courriel.', 'refus');
  return { num: estTel ? chiffres.slice(-10) : '', courriel: m };
}

function personne(nom, numero, courriel, adresse, ev, extra = {}) {
  return {
    id: idDe('pe_', nom), nom, tel: numero ? telDe(numero) : '', numero: numero ? e164(numero) : '', courriel: courriel || '',
    adresse: adresse || '', langue: 'fr', arret: false, note: '', ev, ...extra,
  };
}
const demande = (quand, source, details, resume = '') => ({ sorte: 'demande', quand, id: idDe('dc_', quand + source + resume + JSON.stringify(details)), source, details, resume, conversation: source === 'chatbot' });
// Une conversation plausible de l'assistant, tirée des détails de la demande
function conversationDemo(p, e) {
  const v = cle => ((e.details || []).find(d => d[0].startsWith(cle)) || [])[1] || '';
  const m = [['bot', 'Bonjour! Je suis l’assistant de Déménagements Exemple. Comment puis-je vous aider?'],
    ['visiteur', `Bonjour, j’aurais besoin d’une soumission pour un ${(v('Service') || 'déménagement').toLowerCase()}.`],
    ['bot', 'Avec plaisir! À quelle date aimeriez-vous déménager?'], ['visiteur', v('Date') || 'Le plus tôt possible.'],
    ['bot', 'Parfait. D’où partez-vous et où allez-vous?'], ['visiteur', `De ${v('Départ') || 'Montréal'} à ${v('Arrivée') || 'Laval'}.`],
    ['bot', 'Merci! Pour qu’un membre de l’équipe vous rappelle, quel est votre nom et votre numéro de téléphone?'],
    ['visiteur', `${p.nom}, ${p.tel}`],
    ['bot', `Merci ${p.nom.split(' ')[0]}! Votre demande est transmise : l’équipe vous rappelle dans la journée.`]];
  return m.map(([de, texte]) => ({ de, texte }));
}
const appel = (quand, o) => ({ sorte: 'appel', quand, duree_s: 120, besoin: '', resume: '', urgence: false, suite: '', hors_heures: false, ...o });
const statut = (quand, s) => ({ sorte: 'statut', quand, statut: s, auto: false });
const traite = quand => ({ sorte: 'traite', quand });
const sortant = quand => ({ sorte: 'appel_sortant', quand });
const recu = (quand, texte, photos = []) => ({ sorte: 'texto_recu', quand, texte, photos });
const envoye = (quand, texte, auto = false) => ({ sorte: 'texto_envoye', quand, texte, auto, statut: 'delivered' });
const suivi = (quand, type, etat, du, raison = '') => ({ sorte: 'suivi', quand, id: idDe('sv_', quand + type + du), type, etat, du, raison });
const rdv = (quand, debut, fin, motif, adresse, rappel = null) => ({ sorte: 'rendez_vous', quand, debut, fin, motif, adresse, etat: 'a_venir', rappel });

function paiement(p, quand, cents, { description = '', envoi = 'messages_patron', paye = null, moyen = '', par = 'espace client', relances = [], depot = false } = {}) {
  const fin4 = (p.numero || '').slice(-4) || p.id.slice(3, 7).toUpperCase();
  const dp = {
    id: depot ? nouvelId('dp_') : idDe('dp_', p.id + quand), client: 'demo', personne: p.id, numero: p.numero, courriel: p.courriel, nom: p.nom, quand,
    montant_cents: cents, description, reference: `${fin4}-${quand.slice(8, 10)}${quand.slice(5, 7)}`, langue: p.langue,
    etat: paye ? 'paye' : 'demande', moyen: paye ? moyen : '', paye_le: paye || '', envoi, par, jeton: idDe('', 'jeton' + p.id + quand) + 'Qm7x', relances: [],
  };
  p.ev.push({ sorte: 'paiement_demande', quand, id: dp.id, montant_cents: cents, description, reference: dp.reference, envoi: depot && envoi !== 'aucun' ? 'soumission' : envoi });
  for (const [q, du, etatS] of relances) {
    p.ev.push({ ...suivi(q, 'paiement_rappel', etatS, du), lien: dp.id });
  }
  if (paye) p.ev.push({ sorte: 'paiement_recu', quand: paye, id: dp.id, montant_cents: cents, moyen, par });
  D.dp.push(dp);
  return dp;
}

// La carte de la fiche : la même carte Google qu'un vrai compte. La démo n'a pas de session ; le serveur ne lui
// donne que l'adresse de l'iframe (GET /carte/demo, jamais de durée). Serveur muet ou sans clé : pas de carte.
const cartesDemo = new Map();
function demanderDemo(chemin, delai) {
  const ctrl = new AbortController();
  const arret = setTimeout(() => ctrl.abort(), delai);
  return fetch(BACKEND + chemin, { signal: ctrl.signal, credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors', cache: 'no-store' })
    .then(r => (r.ok ? r.json() : {})).catch(() => ({})).finally(() => clearTimeout(arret));
}
// Les vrais temps de route des trajets de la démo (les mêmes que la carte Google), une fois au démarrage
let trajetsPrets = Promise.resolve();
function trajetsGoogle() {
  trajetsPrets = demanderDemo('/carte/demo/trajets', 12000).then(j => employesDemo.retenirTrajetsGoogle(j && j.trajets));
}
function carteDemo(depart, arrivee) {
  const cle = depart + '|' + arrivee;
  if (!cartesDemo.has(cle)) {
    cartesDemo.set(cle, demanderDemo(`/carte/demo?depart=${encodeURIComponent(depart)}&arrivee=${encodeURIComponent(arrivee)}`, 8000)
      .then(j => (j && typeof j.carte === 'string' && j.carte.startsWith('https://www.google.com/maps/embed/') ? j.carte : ''))
      .then(carte => { if (!carte) cartesDemo.delete(cle); return carte; }));
  }
  return cartesDemo.get(cle);
}

// ─── Déménagements Exemple (sans agent) ───────────────────────────────────
function demenageur() {
  const P = [];
  const d = (...a) => { const p = personne(...a); P.push(p); return p; };
  d('Nadia Tremblay', '5145550142', 'nadia.tremblay@exemple.ca', '4210, rue Beaubien Est, Montréal', [
    demande(t(0, '08:12'), 'formulaire', [['Service', 'Déménagement 4 ½'], ['Date du déménagement', '19 décembre 2026'], ['Départ', 'Rosemont'], ['Arrivée', 'Laval'], ['Étage', '2e étage, sans ascenseur']],
      'Nous avons un piano droit et une dizaine de boîtes de livres. Disponibles en matinée.'),
  ]);
  d('Marc-André Gagnon', '4505550118', 'ma.gagnon@exemple.ca', '', [
    demande(t(-1, '16:18'), 'chatbot', [['Service', 'Déménagement 5 ½'], ['Date souhaitée', '15 janvier 2027'], ['Départ', 'Longueuil'], ['Arrivée', 'Brossard']],
      'Maison 5 ½ de Longueuil à Brossard, environ 25 boîtes, laveuse et sécheuse incluses. Souhaite une soumission par téléphone.'),
    sortant(t(0, '09:48')),
  ]);
  d('Simon Lévesque', '4385550127', 'simon.levesque@exemple.ca', '', [
    demande(t(-13, '10:20'), 'formulaire', [['Service', 'Déménagement 3 ½'], ['Date du déménagement', '20 décembre 2026'], ['Départ', 'Plateau-Mont-Royal'], ['Arrivée', 'Villeray']]),
    statut(t(-12, '14:30'), 'soumission'),
    demande(t(-1, '19:40'), 'formulaire', [['Service', 'Question sur la soumission']], 'Je voudrais savoir si le prix comprend les boîtes et le ruban.'),
  ]);
  d('Amélie Côté', '5145550163', 'amelie.cote@exemple.ca', '780, rue de l’Église, Verdun', [
    demande(t(-5, '11:05'), 'formulaire', [['Service', 'Déménagement 4 ½'], ['Date du déménagement', '8 décembre 2026'], ['Départ', 'Verdun'], ['Arrivée', 'LaSalle']]),
    traite(t(-5, '13:00')), statut(t(-4, '09:15'), 'acceptee'),
  ]);
  d('Julie Roy', '4505550134', 'julie.roy@exemple.ca', '1120, boulevard des Seigneurs, Terrebonne', [
    demande(t(-10, '09:40'), 'formulaire', [['Service', 'Déménagement 3 ½'], ['Date du déménagement', '7 décembre 2026'], ['Départ', 'Terrebonne'], ['Arrivée', 'Mascouche']]),
    traite(t(-10, '11:00')), statut(t(-9, '15:10'), 'soumission'), statut(t(-6, '10:30'), 'acceptee'),
  ]);
  d('Olivier Bouchard', '4385550151', 'olivier.bouchard@exemple.ca', '355, rue Saint-Paul Ouest, Montréal', [
    demande(t(-7, '20:14'), 'chatbot', [['Service', 'Déménagement de bureau'], ['Date du déménagement', '7 décembre 2026'], ['Départ', 'Vieux-Montréal'], ['Arrivée', 'Griffintown']],
      'Bureau de 6 postes, mobilier et serveurs. Le déménagement doit se faire avant 17 h.'),
    traite(t(-6, '08:30')), statut(t(-5, '16:00'), 'acceptee'),
  ]);
  const sophie = d('Sophie Morin', '5145550176', 'sophie.morin@exemple.ca', '64, avenue Laurier Ouest, Montréal', [
    demande(t(-17, '13:25'), 'formulaire', [['Service', 'Déménagement 4 ½'], ['Date du déménagement', '2 décembre 2026'], ['Départ', 'Mile End'], ['Arrivée', 'Outremont']]),
    traite(t(-17, '15:00')), statut(t(-15, '10:00'), 'acceptee'),
  ]);
  const luc = d('Luc Bédard', '4505550177', 'luc.bedard@exemple.ca', '', [
    demande(t(-27, '09:05'), 'formulaire', [['Service', 'Déménagement 4 ½'], ['Date du déménagement', '25 novembre 2026'], ['Départ', 'Boucherville'], ['Arrivée', 'Varennes']]),
    traite(t(-27, '10:30')), statut(t(-25, '11:00'), 'acceptee'),
  ]);
  const francois = d('François Pelletier', '5145550109', 'francois.pelletier@exemple.ca', '', [
    demande(t(-23, '18:50'), 'chatbot', [['Service', 'Entreposage et déménagement'], ['Date du déménagement', '27 novembre 2026'], ['Départ', 'Saint-Laurent'], ['Arrivée', 'Entrepôt, puis Blainville']]),
    traite(t(-22, '09:00')), statut(t(-21, '14:00'), 'acceptee'),
  ]);
  const karine = d('Karine Lefebvre', '4385550145', 'karine.lefebvre@exemple.ca', '', [
    demande(t(-19, '12:40'), 'formulaire', [['Service', 'Déménagement 5 ½'], ['Date du déménagement', '3 décembre 2026'], ['Départ', 'Ahuntsic'], ['Arrivée', 'Saint-Laurent']]),
    traite(t(-19, '14:00')), statut(t(-17, '09:30'), 'acceptee'),
  ]);
  const mathieu = d('Mathieu Lavoie', '5145550188', 'mathieu.lavoie@exemple.ca', '', [
    demande(t(-22, '10:10'), 'formulaire', [['Service', 'Déménagement 4 ½'], ['Date du déménagement', '1er décembre 2026'], ['Départ', 'Hochelaga'], ['Arrivée', 'Anjou']]),
    traite(t(-22, '11:30')), statut(t(-20, '16:20'), 'acceptee'),
  ]);
  const isabelle = d('Isabelle Gauthier', '4505550112', 'isabelle.gauthier@exemple.ca', '', [
    demande(t(-14, '17:45'), 'formulaire', [['Service', 'Petit déménagement (1 ½)'], ['Date du déménagement', '2 décembre 2026'], ['Départ', 'Saint-Jérôme'], ['Arrivée', 'Mirabel']]),
    statut(t(-13, '09:00'), 'acceptee'),
  ]);
  d('Geneviève Poirier', '5145550121', 'genevieve.poirier@exemple.ca', '', [
    demande(t(-11, '21:02'), 'chatbot', [['Service', 'Déménagement 6 ½'], ['Date souhaitée', '12 décembre 2026'], ['Départ', 'Outremont'], ['Arrivée', 'Mont-Royal']],
      'Maison de 6 ½ avec sous-sol fini, deux lits king et un piano à queue.'),
    traite(t(-10, '09:15')),
  ]);
  d('Patrick Ouellet', '4505550193', '', '', [
    demande(t(-41, '15:00'), 'formulaire', [['Service', 'Déménagement 4 ½'], ['Date du déménagement', '15 novembre 2026'], ['Départ', 'Repentigny'], ['Arrivée', 'Joliette']]),
    statut(t(-39, '10:00'), 'soumission'),
  ]);
  const catherine = d('Catherine Fortin', '4385550115', 'catherine.fortin@exemple.ca', '', [
    demande(t(-38, '11:30'), 'formulaire', [['Service', 'Déménagement 3 ½'], ['Date du déménagement', '10 novembre 2026'], ['Départ', 'Côte-des-Neiges'], ['Arrivée', 'NDG']]),
    statut(t(-35, '10:00'), 'acceptee'),
  ]);
  const valerie = d('Valérie Girard', '5145550136', 'valerie.girard@exemple.ca', '', [
    demande(t(-34, '19:20'), 'chatbot', [['Service', 'Déménagement 5 ½'], ['Date du déménagement', '17 novembre 2026'], ['Départ', 'Laval'], ['Arrivée', 'Sainte-Thérèse']]),
    statut(t(-32, '14:00'), 'acceptee'),
  ]);
  const jf = d('Jean-François Caron', '4505550148', 'jf.caron@exemple.ca', '', [
    demande(t(-48, '08:50'), 'formulaire', [['Service', 'Déménagement 2 ½'], ['Date du déménagement', '5 novembre 2026'], ['Départ', 'Longueuil'], ['Arrivée', 'Saint-Lambert']]),
    statut(t(-46, '13:00'), 'acceptee'),
  ]);
  d('Mélanie Bergeron', '4385550103', 'melanie.bergeron@exemple.ca', '', [
    demande(t(-25, '10:00'), 'formulaire', [['Service', 'Déménagement 4 ½'], ['Date du déménagement', '30 novembre 2026'], ['Départ', 'Pointe-Claire'], ['Arrivée', 'Vaudreuil']]),
    statut(t(-24, '11:00'), 'soumission'), statut(t(-19, '16:30'), 'refusee'),
  ]);
  d('Étienne Marchand', '4385550162', 'etienne.marchand@exemple.ca', '', [
    demande(t(-8, '10:25'), 'formulaire', [['Service', 'Déménagement 5 ½'], ['Date du déménagement', '10 décembre 2026 à 8 h'], ['Départ', '88, rue Principale'], ['Arrivée', '14, rue des Lilas']]),
    traite(t(-8, '11:00')), statut(t(-6, '09:30'), 'acceptee'),
  ]);
  d('Chloé Savard', '5145550184', 'chloe.savard@exemple.ca', '', [
    demande(t(-9, '14:40'), 'formulaire', [['Service', 'Déménagement 3 ½'], ['Date du déménagement', '11 décembre 2026 à 13 h'], ['Départ', '310, rue des Érables'], ['Arrivée', '27, avenue du Lac']]),
    traite(t(-9, '15:10')), statut(t(-7, '10:20'), 'acceptee'),
  ]);
  d('Alexandre Dion', '5145550157', '', '', [
    demande(t(-12, '14:10'), 'manuel', [['Service', 'Déménagement d’un piano droit']]),
    traite(t(-12, '14:12')),
  ]);
  // Une petite livraison (les libellés du formulaire de Mobilo) : la fiche montre une épingle sur le lieu de la
  // livraison, sans trajet depuis « Ramassage chez » (souvent un magasin ou un vendeur, pas une adresse)
  d('Laurence Daigle', '4505550124', 'laurence.daigle@exemple.ca', '1600, chemin du Fer-à-Cheval, Sainte-Julie', [
    demande(t(-4, '19:12'), 'formulaire', [['Service', 'Petite livraison'], ['Date souhaitée', '9 décembre 2026 à 9 h'],
      ['Ramassage chez', 'Marketplace, Boucherville'], ['Item à livrer', 'Commode et table de chevet'],
      ['Adresse livraison', '1600, chemin du Fer-à-Cheval'], ['Étage livraison', '2e étage']],
    'Le vendeur aide à charger. L’escalier du 2e est étroit.'),
    traite(t(-4, '20:05')), statut(t(-3, '09:40'), 'acceptee'),
  ]);
  D.personnes = P;
  // Paiements : 2 en retard, 1 virement Interac à confirmer, 2 reçus cette semaine
  paiement(sophie, t(-4, '17:20'), 98000, { description: 'Déménagement du 2 décembre' });
  paiement(luc, t(-11, '18:05'), 120000, { description: 'Déménagement du 25 novembre' });
  paiement(francois, t(-9, '16:40'), 224000, { description: 'Déménagement et entreposage' });
  const dk = paiement(karine, t(-3, '15:10'), 215000, { description: 'Déménagement du 3 décembre' });
  paiement(mathieu, t(-6, '18:30'), 164000, { description: 'Déménagement du 1er décembre', paye: t(-3, '13:22'), moyen: 'carte', par: 'stripe' });
  paiement(isabelle, t(-5, '16:00'), 76000, { paye: t(-5, '18:45'), moyen: 'comptant' });
  paiement(catherine, t(-25, '17:00'), 145000, { paye: t(-23, '09:40'), moyen: 'interac', par: 'patron' });
  paiement(valerie, t(-19, '12:00'), 298000, { paye: t(-17, '20:05'), moyen: 'carte', par: 'stripe' });
  paiement(jf, t(-30, '15:00'), 89000, { paye: t(-28, '11:15'), moyen: 'cheque' });
  const ip = {
    id: idDe('ip_', 'karine'), client: 'demo', quand: t(0, '07:56'), montant_cents: 215000, de: 'Karine Lefebvre',
    message: 'Déménagement du 3 décembre, réf. 0145-0412', reference_interac: 'CA8Kd4Ft2', etat: 'propose', demande: dk.id,
    authentification: 'spf=pass dkim=pass dmarc=pass',
  };
  D.ip.push(ip);
  karine.ev.push({ sorte: 'virement_propose', quand: ip.quand, id: ip.id, montant_cents: ip.montant_cents, de: ip.de });
}

// ─── Plomberie Exemple (l'agent répondeur, textos, agenda) ────────────────
function plombier() {
  const P = [];
  const d = (...a) => { const p = personne(...a); P.push(p); return p; };
  const merci = 'Plomberie Exemple : merci, votre demande est notée. Un plombier vous rappelle dès que possible. Répondez STOP pour ne plus recevoir de textos.';
  d('Mélanie Dubois', '8195550134', '', '48, chemin du Lac-Vert, Val-des-Monts', [
    appel(t(0, '07:42'), {
      duree_s: 186, besoin: 'Dégât d’eau sous l’évier de la cuisine', urgence: true, suite: 'texto_urgent', hors_heures: true,
      resume: 'Fuite sous l’évier de la cuisine depuis ce matin ; l’eau coule dans l’armoire. La cliente a fermé le robinet d’arrêt. Demande une intervention aujourd’hui.',
    }),
    envoye(t(0, '07:46'), merci, true),
    recu(t(0, '07:58'), 'Voici l’armoire sous l’évier. Le robinet d’arrêt est fermé.', [{ url: 'demo/photo-fuite.jpg' }]),
  ]);
  d('Robert Lapointe', '8195550158', '', '', [
    { sorte: 'appel_manque', quand: t(0, '09:12') },
    envoye(t(0, '09:13'), 'Plomberie Exemple : nous avons manqué votre appel. C’est pour une urgence ou une soumission? Répondez STOP pour ne plus recevoir de textos.', true),
  ]);
  d('Patrick Gagné', '8195550145', '', '', [
    recu(t(0, '08:55'), 'Bonjour, j’aurais besoin de vous cette semaine pour un drain bouché au sous-sol. Je suis disponible après 16 h.'),
  ]);
  d('Chantal Morin', '8195550123', 'chantal.morin@exemple.ca', '19, rue des Pins, Cantley', [
    appel(t(-1, '15:20'), {
      duree_s: 214, besoin: 'Chauffe-eau à remplacer (60 gallons)', suite: 'a_rappeler', hors_heures: true,
      resume: 'Le chauffe-eau de 60 gallons fuit par le bas ; il a 14 ans. Souhaite une soumission pour un remplacement cette semaine. Disponible après 15 h.',
    }),
    envoye(t(-1, '15:24'), merci, true),
  ]);
  d('Sylvie Bouchard', '8195550189', 'sylvie.bouchard@exemple.ca', '', [
    demande(t(-1, '21:07'), 'formulaire', [['Service', 'Plomberie de salle de bain'], ['Travaux', 'Déplacer la douche et ajouter un lavabo double'], ['Échéance', 'Janvier 2027']],
      'Rénovation complète de la salle de bain à l’étage. L’entrepreneur général commence le 11 janvier.'),
  ]);
  d('Daniel Roy', '8195550167', 'daniel.roy@exemple.ca', '1450, chemin de la Montagne, Chelsea', [
    appel(t(-3, '10:12'), { duree_s: 168, besoin: 'Pression d’eau faible dans toute la maison', suite: 'rendez_vous', resume: 'La pression a baissé partout depuis une semaine, eau de puits. Rendez-vous pris pour une inspection.' }),
    rdv(t(-3, '10:14'), t(0, '13:00'), t(0, '14:00'), 'Inspection : pression d’eau faible', '1450, chemin de la Montagne, Chelsea', { du: t(-1, '10:00'), etat: 'envoye' }),
    suivi(t(-3, '10:14'), 'rappel_rdv', 'envoye', t(-1, '10:00')),
  ]);
  d('Nathalie Côté', '8195550172', '', '22, rue des Érables, Cantley', [
    appel(t(-2, '14:03'), { duree_s: 142, besoin: 'Robinet de cuisine à remplacer', suite: 'rendez_vous', hors_heures: true, resume: 'Le robinet de cuisine goutte et la poignée est brisée. La cliente a déjà acheté le nouveau robinet.' }),
    rdv(t(-2, '14:05'), t(1, '08:00'), t(1, '09:30'), 'Remplacement du robinet de cuisine', '22, rue des Érables, Cantley', { du: t(0, '18:00'), etat: 'prevu' }),
    suivi(t(-2, '14:05'), 'rappel_rdv', 'prevu', t(0, '18:00')),
  ]);
  d('Louis Martel', '8195550181', 'louis.martel@exemple.ca', '310, chemin du Fort, La Pêche', [
    appel(t(-1, '11:30'), { duree_s: 201, besoin: 'Soumission pour un chauffe-eau', suite: 'rendez_vous', hors_heures: true, resume: 'Chauffe-eau électrique de 40 gallons, 12 ans. Veut comparer avec un modèle au propane. Rendez-vous pour la soumission sur place.' }),
    rdv(t(-1, '11:33'), t(3, '10:30'), t(3, '11:30'), 'Soumission : remplacement du chauffe-eau', '310, chemin du Fort, La Pêche', { du: t(2, '18:00'), etat: 'prevu' }),
    suivi(t(-1, '11:33'), 'rappel_rdv', 'prevu', t(2, '18:00')),
  ]);
  d('Guy Lefebvre', '8195550162', 'guy.lefebvre@exemple.ca', '8, montée Paiement, Val-des-Monts', [
    appel(t(-6, '09:05'), { duree_s: 176, besoin: 'Adoucisseur d’eau', suite: 'a_rappeler', resume: 'Eau très calcaire ; souhaite un adoucisseur installé avant les Fêtes. Demande un prix.' }),
    sortant(t(-6, '11:00')),
    envoye(t(-6, '11:20'), 'Bonjour M. Lefebvre, comme convenu : adoucisseur installé, 2 350 $ plus taxes. Le détail suit par courriel. Plomberie Exemple'),
    suivi(t(-3, '16:00'), 'relance', 'prevu', t(4, '10:00')),
  ]);
  const isabelle = d('Isabelle Poirier', '8195550119', 'isabelle.poirier@exemple.ca', '75, chemin Sainte-Élisabeth, Cantley', [
    appel(t(-7, '13:10'), { duree_s: 133, besoin: 'Toilette qui coule sans arrêt', suite: 'rendez_vous', resume: 'La toilette de l’étage coule en continu. Rendez-vous pris.' }),
    rdv(t(-7, '13:12'), t(-4, '09:00'), t(-4, '10:00'), 'Réparation : toilette qui coule', '75, chemin Sainte-Élisabeth, Cantley', { du: t(-5, '10:00'), etat: 'envoye' }),
  ]);
  const steve = d('Steve Ouellet', '8195550196', '', '5, rue du Ruisseau, Pontiac', [
    appel(t(-17, '08:31'), { duree_s: 190, besoin: 'Remplacement du chauffe-eau', suite: 'rendez_vous', resume: 'Chauffe-eau à remplacer, pas d’eau chaude depuis la veille.' }),
    rdv(t(-17, '08:34'), t(-13, '09:00'), t(-13, '12:00'), 'Remplacement du chauffe-eau', '5, rue du Ruisseau, Pontiac'),
  ]);
  const marc = d('Marc Gauthier', '8195550140', 'marc.gauthier@exemple.ca', '', [
    appel(t(-10, '16:48'), { duree_s: 121, besoin: 'Drain de douche bouché', suite: 'rendez_vous', resume: 'Drain de douche lent depuis deux semaines.' }),
    rdv(t(-10, '16:50'), t(-6, '13:00'), t(-6, '14:00'), 'Débouchage du drain de douche', '41, rue Principale, Chelsea'),
  ]);
  const diane = d('Diane Fortin', '8195550105', '', '', [
    appel(t(-5, '08:40'), { duree_s: 97, besoin: 'Fuite au robinet extérieur', suite: 'rendez_vous', resume: 'Fuite au robinet extérieur à fermer pour l’hiver.' }),
    rdv(t(-5, '08:42'), t(-4, '14:00'), t(-4, '15:00'), 'Fermeture et réparation du robinet extérieur', '3, chemin Vigneault, Cantley'),
  ]);
  const helene = d('Hélène Labelle', '8195550111', 'helene.labelle@exemple.ca', '', [
    appel(t(-27, '10:05'), { duree_s: 150, besoin: 'Évier de salle de bain bouché', suite: 'rendez_vous', resume: 'Évier bouché, produit débouchant sans effet.' }),
    rdv(t(-27, '10:07'), t(-25, '13:00'), t(-25, '14:00'), 'Débouchage de l’évier', '12, rue du Parc, Chelsea'),
  ]);
  const yves = d('Yves Charron', '8195550128', '', '', [
    appel(t(-21, '06:52'), { duree_s: 109, besoin: 'Tuyau gelé et fissuré au sous-sol', urgence: true, suite: 'transfert', hors_heures: true, resume: 'Tuyau fissuré au sous-sol, eau coupée par le client. Appel transféré au plombier de garde.' }),
    rdv(t(-21, '07:05'), t(-21, '09:00'), t(-21, '11:00'), 'Urgence : tuyau fissuré', '90, chemin du Lac, Pontiac'),
  ]);
  d('Annie Lacroix', '8195550153', 'annie.lacroix@exemple.ca', '', [
    demande(t(-15, '20:31'), 'formulaire', [['Service', 'Installation d’un lave-vaisselle'], ['Échéance', 'Avant Noël']]),
    statut(t(-14, '09:30'), 'soumission'), statut(t(-8, '11:00'), 'refusee'),
  ]);
  D.personnes = P;
  // Paiements : une demande par texto avec ses relances, une en retard, deux payées cette semaine
  paiement(isabelle, t(-3, '16:30'), 48500, {
    description: 'Réparation de la toilette', envoi: 'texto_commerce',
    relances: [[t(-3, '16:30'), t(0, '10:00'), 'envoye'], [t(-3, '16:30'), t(4, '10:00'), 'prevu']],
  });
  paiement(steve, t(-11, '10:15'), 187500, {
    description: 'Chauffe-eau 60 gallons, installé', envoi: 'texto_commerce',
    relances: [[t(-11, '10:15'), t(-8, '10:00'), 'envoye'], [t(-11, '10:15'), t(-4, '10:00'), 'envoye']],
  });
  paiement(marc, t(-6, '17:00'), 124000, { description: 'Débouchage du drain', envoi: 'texto_commerce', paye: t(-2, '19:12'), moyen: 'carte', par: 'stripe' });
  marc.ev.push(suivi(t(-2, '19:12'), 'avis', 'envoye', t(-1, '10:00')));
  paiement(diane, t(-4, '15:30'), 32000, { envoi: 'texto_commerce', paye: t(-4, '15:45'), moyen: 'comptant' });
  diane.ev.push(suivi(t(-4, '15:45'), 'avis', 'envoye', t(-4, '15:46')));
  paiement(helene, t(-25, '15:00'), 69000, { envoi: 'texto_commerce', paye: t(-24, '18:20'), moyen: 'carte', par: 'stripe' });
  helene.ev.push(suivi(t(-24, '18:20'), 'avis', 'envoye', t(-23, '10:00')));
  paiement(yves, t(-21, '12:00'), 112000, { envoi: 'texto_commerce', paye: t(-20, '09:10'), moyen: 'interac', par: 'patron' });
  yves.ev.push(suivi(t(-20, '09:10'), 'avis', 'envoye', t(-20, '09:11')));
}

// ─── Initialisation ────────────────────────────────────────────────────────
export function initialiser(mode) {
  T0 = Date.now();
  employesDemo.fournirPersonnes(() => D.personnes);
  employesDemo.fournirTravaux(soumissionsDemo.travauxDe);
  const agent = mode === 'agent';
  employesDemo.initialiser(horloge, nom => idDe('pe_', nom), agent);
  D = {
    agent, commerce: agent ? 'Plomberie Exemple' : 'Déménagements Exemple',
    personnes: [], dp: [], ip: [], cles: new Map(), appareils: [],
    drapeaux: {
      agent, demenagement: !agent, agenda: agent, textos: agent, demandes: true, visites: false, ga4: !agent,
      carte: true, debit: false, interac: true, resume: true, avis: true, notifications: true,
    },
    parametres: {
      courriel_interac: 'paiement@exemple.ca', signature: agent ? 'Plomberie Exemple' : 'Déménagements Exemple',
      mention_taxes: 'incluses', lien_avis_google: agent ? 'https://g.page/r/plomberie-exemple/review' : 'https://g.page/r/demenagements-exemple/review',
      resume: agent ? { actif: true, heure: '18:00', cellulaire: '', destination: 'cellulaires' } : { actif: true, heure: '18:00', cellulaire: '514 555-0100', destination: 'cellulaire' },
      no_tps: '', no_tvq: '', relance_soumission: true,
      relances_paiement: true, avis_apres_paiement: true, debit_preautorise: false,
      modele_rappel: MODELE_RAPPEL, modele_rappel_defaut: MODELE_RAPPEL,
      stripe: { disponible: true, relie: true, actif: true, soumis: true },
      interac: { disponible: true, adresse: agent ? 'interac-p4w8n2c6vz@recu.exemple.ca' : 'interac-k3v9q2m7xa@recu.exemple.ca', confirmation_gmail: null },
    },
  };
  if (agent) plombier(); else demenageur();
  if (!agent) trajetsGoogle();
  RDV_APP.length = 0;
  GOOGLE_DEMO = !agent;                 // Déménagements Exemple : l'agenda Google est déjà connecté (parcours de la soumission)
  if (!agent) {                         // un déménagement déjà à l'agenda : le conflit du parcours de démonstration
    const nadia = D.personnes.find(x => x.nom === 'Nadia Tremblay');
    RDV_APP.push({ evenement: 'ev_demo_tremblay', debut: t(5, '08:00'), fin: t(5, '11:00'), personne: nadia ? nadia.id : null, nom: 'Nadia Tremblay',
      titre: 'Déménagement Tremblay', motif: 'Déménagement 4 ½, Rosemont à Laval', adresse: '4210, rue Beaubien Est, Montréal', rappel: '' });
  }
  soumissionsDemo.initialiser({
    personnes: () => D.personnes, maintenant, iso, nouvelId, parametres: () => D.parametres, commerce: () => D.commerce, t,
    statut: p => analyser(p).statut, refus: refusDe, equipes: (id, jours) => employesDemo.equipesPlacees(id).filter(j => jours.includes(j)),
    libre: conflitsDemo, reserver: reserverDemo,
    liberer: evenement => { const i = RDV_APP.findIndex(x => x.evenement === evenement); if (i >= 0) RDV_APP.splice(i, 1); },
    paiements: () => D.dp, paiement: id => D.dp.find(x => x.id === id), virements: () => D.ip,
    demander: (p, cents, quand, paye = null) => paiement(p, quand, cents, { description: 'Dépôt - soumission', depot: true, paye, moyen: 'carte', par: paye ? 'stripe' : 'soumission' }),
    noter: (p, cents, moyen) => paiement(p, maintenantIso(), cents, { description: 'Dépôt - soumission', envoi: 'aucun', depot: true, paye: maintenantIso(), moyen }),
    payer: (dp, moyen) => payer(dp, moyen, moyen === 'carte' ? 'stripe' : 'espace client'), annulerPaiement,
  });
}

export function session() {
  const agent = D.agent;
  return {
    jeton: 'demo', expire: iso(maintenant() + 30 * JOUR), nom: agent ? 'Sylvain Paquette' : 'Karim Benali',
    compte: { client_id: agent ? 'demo-plomberie' : 'demo-demenagement', entreprise: D.commerce, service: { statut: 'en_service', depuis: '2026-09-01', forfait: agent ? 'Répondeur' : 'Complet' }, contact: agent ? 'Sylvain Paquette' : 'Karim Benali' },
  };
}

// ─── Règles du contrat §4 ──────────────────────────────────────────────────
const parQuand = (a, b) => ms(a.quand) - ms(b.quand);
const ouvreDossier = e => e.sorte === 'demande' || (e.sorte === 'appel' && (e.besoin || e.urgence));
const entrant = e => ouvreDossier(e) || e.sorte === 'appel_manque' || e.sorte === 'texto_recu' || soumissionsDemo.estEntrant(e);
const reponse = e => (e.sorte === 'texto_envoye' && !e.auto) || (e.sorte === 'appel' && (e.suite === 'transfert' || e.suite === 'rendez_vous'))
  || e.sorte === 'rendez_vous' || (e.sorte === 'suivi' && e.type === 'relance') || (e.sorte === 'paiement_demande' && e.envoi !== 'soumission') || e.sorte === 'paiement_recu'
  || e.sorte === 'traite' || (e.sorte === 'statut' && !e.auto) || soumissionsDemo.estReponse(e);
const RAISONS = { urgence: 'Urgence', appel_manque: 'Appel manqué', appel: 'Demande par appel', texto: 'Texto sans réponse', formulaire: 'Formulaire du site', chatbot: 'Assistant du site', manuel: 'Ajout manuel', ...soumissionsDemo.RAISONS };
const SERVICE_RE = /service|besoin|type|travaux/i;

function codeEntrant(e) {
  if (e.sorte === 'appel') return e.urgence ? 'urgence' : 'appel';
  if (e.sorte === 'appel_manque') return 'appel_manque';
  if (e.sorte === 'texto_recu') return 'texto';
  if (soumissionsDemo.RAISONS[e.sorte]) return e.sorte;
  return e.source || 'formulaire';
}

// Comme le serveur : 90 signes au plus, coupé entre deux mots, avec « … »
function court(texte, n = 90) {
  const t = String(texte || '').replace(/\s+/g, ' ').trim();
  if (t.length <= n) return t;
  const c = t.slice(0, n - 1);
  const i = c.lastIndexOf(' ');
  return (i > n * 0.6 ? c.slice(0, i) : c).replace(/[\s,;:.]+$/, '') + '…';
}

// « 2 040,81 $ », avec des espaces insécables
const dollars = c => `${(c / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0')}\u00A0$`;
function apercuDe(e) {
  if (!e) return '';
  if (e.sorte === 'appel') return court(e.besoin || '');
  if (e.sorte === 'appel_manque') return '';
  if (soumissionsDemo.RAISONS[e.sorte]) return `Soumission de ${dollars(e.montant_cents)}`;
  if (e.sorte === 'texto_recu') return court(e.texte || ((e.photos || []).length ? 'Photo' : ''));
  if (e.sorte === 'demande') {
    const d = (e.details || []).find(([l]) => SERVICE_RE.test(l));
    return court(d ? d[1] : (e.resume || ''));
  }
  return '';
}

// Les passages d'une personne à « Refusée » qui tiennent encore (reservations._refus) : ceux du patron, tant qu'il n'a pas
// remis lui-même un autre statut ; ceux après 30 jours sans réponse, tant qu'elle l'est
function refusDe(p) {
  const a = analyser(p);
  let refus = [];
  for (const e of [...a.ev, a.auto].filter(x => x && x.sorte === 'statut').sort(parQuand)) {
    if (e.statut === 'refusee') refus.push(e); else if (!e.auto) refus = [];
  }
  return refus.filter(e => !e.auto || a.statut === 'refusee').map(e => ({ quand: e.quand, auto: !!e.auto }));
}

// Statut, attente, raison, paiement : tout ce qu'une personne montre, recalculé à chaque lecture
function analyser(p) {
  const ev = p.ev.slice().sort(parQuand);
  let debut = 0, ferme = false;
  ev.forEach((e, i) => {
    if (ouvreDossier(e) && ferme) { debut = i; ferme = false; }
    if (e.sorte === 'paiement_recu' || (e.sorte === 'statut' && e.statut === 'refusee') || soumissionsDemo.statutDe(e) === 'refusee') ferme = true;
  });
  const dossier = ev.slice(debut);
  let st = 'nouvelle';
  const transitions = [];
  const noter = (s, quand, auto = false) => { if (s !== st) { st = s; transitions.push({ statut: s, quand, auto }); } };
  // L'historique des statuts sur toute la vie de la personne (pour le rapport du mois)
  let stVie = 'nouvelle', fermeVie = false;
  const vie = [];
  for (const e of ev) {
    if (ouvreDossier(e) && fermeVie) { fermeVie = false; stVie = 'nouvelle'; }
    let s = null;
    if (e.sorte === 'suivi' && e.type === 'relance') s = 'soumission';
    else if (e.sorte === 'statut' && !e.auto) s = e.statut;
    else if (soumissionsDemo.statutDe(e)) s = soumissionsDemo.statutDe(e);
    else if (['rendez_vous', 'paiement_demande', 'paiement_attente', 'paiement_recu'].includes(e.sorte)) s = 'acceptee';
    if (s && s !== stVie) { stVie = s; vie.push({ statut: s, quand: e.quand }); }
    if (e.sorte === 'paiement_recu' || (e.sorte === 'statut' && e.statut === 'refusee') || soumissionsDemo.statutDe(e) === 'refusee') fermeVie = true;
  }
  for (const e of dossier) {
    if (e.sorte === 'suivi' && e.type === 'relance') noter('soumission', e.quand);
    else if (e.sorte === 'statut' && !e.auto) noter(e.statut, e.quand);
    else if (soumissionsDemo.statutDe(e)) noter(soumissionsDemo.statutDe(e), e.quand);
    else if (['rendez_vous', 'paiement_demande', 'paiement_attente', 'paiement_recu'].includes(e.sorte)) noter('acceptee', e.quand);
  }
  let auto = null;
  const dernierQuand = Math.max(...ev.map(e => ms(e.quand)));
  if (st === 'soumission' && maintenant() - dernierQuand > 30 * JOUR) {
    auto = { sorte: 'statut', quand: iso(dernierQuand + 30 * JOUR), statut: 'refusee', auto: true, raison: 'Soumission sans réponse depuis 30 jours' };
    st = 'refusee';
    vie.push({ statut: 'refusee', quand: auto.quand });
  }
  let dernierEntrant = null, derniereReponse = -Infinity, dernierSortant = null;
  for (const e of ev) {
    if (entrant(e)) dernierEntrant = e;
    if (reponse(e)) derniereReponse = Math.max(derniereReponse, ms(e.quand));
    if (e.sorte === 'appel_sortant') dernierSortant = e;
  }
  // Comme le serveur : sans réponse depuis plus de 30 jours, on quitte « À traiter » ; une urgence compte 7 jours
  const attend = !!dernierEntrant && ms(dernierEntrant.quand) > derniereReponse && maintenant() - ms(dernierEntrant.quand) <= 30 * JOUR;
  const urgent = attend ? ev.filter(e => e.sorte === 'appel' && e.urgence && ms(e.quand) > derniereReponse && maintenant() - ms(e.quand) <= 7 * JOUR).pop() : null;
  const code = urgent ? 'urgence' : (dernierEntrant ? codeEntrant(dernierEntrant) : '');
  const ouvreurs = dossier.filter(ouvreDossier);
  const apercu = apercuDe(urgent) || apercuDe(attend ? dernierEntrant : null) || apercuDe(ouvreurs[ouvreurs.length - 1]) || apercuDe(ev.filter(ouvreDossier).pop()) || apercuDe(dernierEntrant);
  const sources = [...new Set(ev.map(e => (e.sorte === 'demande' ? e.source : e.sorte === 'appel' || e.sorte === 'appel_manque' ? 'appel' : e.sorte === 'texto_recu' ? 'texto' : null)).filter(Boolean))];
  return {
    ev, auto, statut: st, statut_auto: !!auto, attend, urgence: !!urgent, raison_code: attend ? code : '', raison: attend ? RAISONS[code] : '',
    quand: attend ? (urgent || dernierEntrant).quand : null, apercu,
    appele_le: attend && dernierSortant && ms(dernierSortant.quand) > ms(dernierEntrant.quand) ? dernierSortant.quand : null,
    premiere: ev.length ? ev[0].quand : null, derniere: ev.length ? iso(dernierQuand) : null, sources, vie,
    paiement: paiementDe(p),
  };
}

function etatAffiche(dp) {
  if (dp.etat === 'paye') return 'paye';
  if (dp.etat === 'attente') return 'attente';
  if (D.ip.some(v => v.etat === 'propose' && v.demande === dp.id)) return 'a_confirmer';
  return maintenant() - ms(dp.quand) > 7 * JOUR ? 'retard' : 'demande';
}

const ouverte = dp => dp.etat === 'demande' || dp.etat === 'attente';
const lienDe = dp => `https://agenceuio.ca/payer/#${dp.jeton}`;

function relancesDe(dp) {
  const p = parId(dp.personne);
  if (!p) return [];
  return p.ev.filter(e => e.sorte === 'suivi' && e.type === 'paiement_rappel' && e.lien === dp.id && e.etat !== 'annule').map(e => e.du).sort();
}

function dpPublic(dp) {
  return {
    id: dp.id, personne: dp.personne, nom: dp.nom, numero: (parId(dp.personne) || {}).numero || '', courriel: (parId(dp.personne) || {}).courriel || '', montant_cents: dp.montant_cents, description: dp.description, reference: dp.reference,
    quand: dp.quand, etat: etatAffiche(dp), moyen: dp.moyen, paye_le: dp.paye_le || null, envoi: dp.envoi, langue: dp.langue,
    relances: relancesDe(dp), lien: D.drapeaux.carte ? lienDe(dp) : '',
  };
}

function paiementDe(p) {
  const liste = D.dp.filter(x => x.personne === p.id && x.etat !== 'annule').sort(parQuand);
  return liste.length ? liste[liste.length - 1] : null;
}

const parId = id => D.personnes.find(p => p.id === id);
const erreur = (statut, message, code = '') => ({ __erreur: true, statut, error: message, code });

// ─── Les réponses ──────────────────────────────────────────────────────────
function ligneClient(p, a) {
  return {
    id: p.id, nom: p.nom, tel: p.tel, courriel: p.courriel, apercu: a.apercu, statut: a.statut, statut_auto: a.statut_auto,
    attend: a.attend, urgence: a.urgence, derniere: a.derniere,
    paiement: a.paiement ? { etat: etatAffiche(a.paiement), montant_cents: a.paiement.montant_cents } : null, sources: a.sources,
  };
}

function peutTexter(p) {
  return D.drapeaux.textos && !!p.numero && !p.arret;
}

function demandesDe(debut, fin) {
  const r = { total: 0, formulaire: 0, chatbot: 0, manuel: 0, appel: 0, texto: 0 };
  for (const p of D.personnes) {
    const premier = p.ev.slice().sort(parQuand)[0];
    for (const e of p.ev) {
      const q = ms(e.quand);
      if (q < debut || q >= fin) continue;
      let k = null;
      if (e.sorte === 'demande') k = e.source;
      else if (e.sorte === 'appel' && (e.besoin || e.urgence)) k = 'appel';
      else if (e.sorte === 'texto_recu' && e === premier) k = 'texto';
      if (k) { r[k] += 1; r.total += 1; }
    }
  }
  return r;
}

function appelsDe(debut, fin) {
  const r = { repondus: 0, total: 0, hors_heures: 0, urgences: 0, rendez_vous: 0, nouveaux: 0, minutes: 0 };
  for (const p of D.personnes) {
    for (const e of p.ev) {
      const q = ms(e.quand);
      if (e.sorte !== 'appel' || q < debut || q >= fin) continue;
      r.repondus += 1; r.total += 1;
      if (e.hors_heures) r.hors_heures += 1;
      if (e.urgence) r.urgences += 1;
      if (e.suite === 'rendez_vous') r.rendez_vous += 1;
      if (e.besoin && !e.urgence) r.nouveaux += 1;
      r.minutes += (e.duree_s || 0) / 60;
    }
  }
  return r;
}

const debutJour = cle => ms(`${cle}T00:00:00-05:00`);

function accueil() {
  const analyses = D.personnes.filter(p => !p.retiree).map(p => [p, analyser(p)]);
  const attente = analyses.filter(([, a]) => a.attend)
    .sort(([, a], [, b]) => (b.urgence - a.urgence) || (ms(b.quand) - ms(a.quand)));
  const personnes = attente.slice(0, 50).map(([p, a]) => ({
    id: p.id, nom: p.nom, raison_code: a.raison_code, raison: a.raison, apercu: a.apercu, quand: a.quand, urgence: a.urgence,
    source: a.sources[0] || '', appele_le: a.appele_le, action: p.numero ? 'appeler' : 'courriel', repondre: peutTexter(p),
    tel: p.tel, numero: p.numero, courriel: p.courriel,
  }));
  const jour = aujourdhui();
  const demain = plusJours(jour, 1);
  const elements = [];
  let dem = { nombre: 0, premier: null };
  if (D.drapeaux.agenda) {
    const tous = rendezVous();
    for (const r of tous.filter(r => jourDe(r.debut) === jour)) elements.push({ heure: iso(ms(r.debut)).slice(11, 16), id: r.personne, nom: r.nom, quoi: r.motif, adresse: r.adresse, itineraire: r.adresse ? itin(r.adresse) : null, source: 'agenda' });
    const dm = tous.filter(r => jourDe(r.debut) === demain);
    dem = { nombre: dm.length, premier: dm.length ? iso(ms(dm[0].debut)).slice(11, 16) : null };
  } else {
    const travaux = employesDemo.aLhoraire([jour, demain]).filter(x => !x.attente || x.attente.etat !== 'annulee');
    for (const d of travaux.filter(x => x.date === jour)) {
      const { adresse } = parId(d.personne) || {};
      elements.push({ heure: d.heure, id: d.personne, nom: d.nom, quoi: [d.service, d.depart && d.arrivee ? `${d.depart} → ${d.arrivee}` : ''].filter(Boolean).join(', '),
        adresse, itineraire: adresse ? itin(adresse) : null, source: 'demande' });
    }
    const dm = travaux.filter(x => x.date === demain);
    dem = { nombre: dm.length, premier: dm.map(x => x.heure).filter(Boolean).sort()[0] || null };
  }
  const ouvertes = D.dp.filter(ouverte);
  const somme = l => ({ nombre: l.length, total_cents: l.reduce((s, x) => s + x.montant_cents, 0) });
  const retards = ouvertes.filter(x => etatAffiche(x) === 'retard');
  const t7 = debutJour(plusJours(jour, -6));
  const payes7 = D.dp.filter(x => x.etat === 'paye' && ms(x.paye_le) >= t7);
  const lignes = ouvertes.map(x => {
    const e = etatAffiche(x);
    const prochaine = relancesDe(x).find(du => ms(du) > maintenant()) || null;
    return { id: x.personne, dp: x.id, nom: x.nom, montant_cents: x.montant_cents, quand: x.quand, etat: e, relance: prochaine };
  }).sort((a, b) => ((b.etat === 'retard') - (a.etat === 'retard')) || (ms(a.quand) - ms(b.quand))).slice(0, 8);
  const a_confirmer = D.ip.filter(v => v.etat === 'propose').map(v => {
    const dp = D.dp.find(x => x.id === v.demande);
    return { id: v.id, montant_cents: v.montant_cents, de: v.de, quand: v.quand, message: v.message, reference_interac: v.reference_interac, demande: dp ? { id: dp.id, personne: dp.personne, nom: dp.nom, montant_cents: dp.montant_cents, quand: dp.quand } : null };
  });
  const finSem = debutJour(plusJours(jour, 1));
  const ap = appelsDe(t7, finSem);
  return {
    lu_le: iso(maintenant()), compte: session().compte, session: { expire: iso(maintenant() + 30 * JOUR) }, drapeaux: { ...D.drapeaux },
    a_traiter: { total: attente.length, personnes },
    aujourdhui: { date: jour, elements: elements.sort((a, b) => String(a.heure || '').localeCompare(String(b.heure || ''))), demain: dem },
    comptes: { a_recevoir: somme(ouvertes), en_retard: somme(retards), recu_7j: somme(payes7), a_confirmer, lignes },
    semaine: {
      du: plusJours(jour, -6), au: jour,
      appels: D.drapeaux.agent ? { repondus: ap.repondus, hors_heures: ap.hors_heures, urgences: ap.urgences, rendez_vous: ap.rendez_vous } : null,
      demandes: demandesDe(t7, finSem),
      nouveaux_clients: analyses.filter(([, a]) => a.premiere && ms(a.premiere) >= t7).length,
      paiements: somme(payes7),
    },
    equipe: employesDemo.equipeDuJour(),
    attente: attente.length,
  };
}

// « 7 décembre 2026 », « 2026-12-07 », « 07/12/2026 » → « 2026-12-07 »
function dateDe(texte, tester = false) {
  const s = String(texte || '').toLowerCase();
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/(\d{1,2})(?:er)?\s+([a-zéû]+)(?:\s+(\d{4}))?/);
  if (m && MOIS.includes(m[2])) return `${m[3] || '2026'}-${String(MOIS.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return tester ? null : '';
}

function rendezVous() {
  const r = [];
  for (const p of D.personnes) {
    for (const e of p.ev) if (e.sorte === 'rendez_vous' && e.etat !== 'annule') r.push({ ...e, personne: p.id, nom: p.nom });
  }
  return r.sort((a, b) => ms(a.debut) - ms(b.debut));
}

function clients(q) {
  const filtre = q.get('filtre') || 'tous';
  const recherche = sansAccents(q.get('q') || '');
  const chiffres = recherche.replace(/\D/g, '');
  const page = Math.max(1, Number(q.get('page')) || 1);
  let liste = D.personnes.filter(p => q.get('retirees') === '1' || !p.retiree).map(p => ({ p, a: analyser(p) }));
  const compteurs = {
    tous: liste.length,
    a_traiter: liste.filter(x => x.a.attend).length,
    soumissions: liste.filter(x => x.a.statut === 'soumission').length,
    acceptees: liste.filter(x => x.a.statut === 'acceptee').length,
    impayes: liste.filter(x => x.a.paiement && ouverte(x.a.paiement)).length,
  };
  if (recherche) {
    liste = liste.filter(({ p }) => sansAccents(`${p.nom} ${p.courriel} ${p.adresse}`).includes(recherche)
      || (chiffres.length >= 3 && p.numero.replace(/\D/g, '').includes(chiffres)));
  }
  if (filtre === 'a_traiter') liste = liste.filter(x => x.a.attend);
  else if (filtre === 'soumissions') liste = liste.filter(x => x.a.statut === 'soumission');
  else if (filtre === 'acceptees') liste = liste.filter(x => x.a.statut === 'acceptee');
  else if (filtre === 'impayes') liste = liste.filter(x => x.a.paiement && ouverte(x.a.paiement));
  if (filtre === 'impayes') liste.sort((x, y) => y.a.paiement.montant_cents - x.a.paiement.montant_cents);
  else liste.sort((x, y) => ms(y.a.derniere) - ms(x.a.derniere));
  const pages = Math.max(1, Math.ceil(liste.length / 25));
  const total_impayes_cents = D.dp.filter(ouverte).reduce((s, x) => s + x.montant_cents, 0);
  return {
    lu_le: iso(maintenant()), filtre, page, pages, compteurs, total_impayes_cents,
    clients: liste.slice((page - 1) * 25, page * 25).map(({ p, a }) => ligneClient(p, a)),
  };
}

function clientComplet(p) {
  const a = analyser(p);
  // Un paiement noté sans demande : seulement « Paiement noté » au fil, avec sa description
  const notes = new Map(a.ev.filter(e => e.sorte === 'paiement_demande' && e.envoi === 'aucun').map(e => [e.id, e.description || '']));
  const fil = a.ev.filter(e => !(e.sorte === 'paiement_demande' && e.envoi === 'aucun')).map(e => {
    const x = { ...e };
    if (x.sorte === 'paiement_recu' && notes.has(x.id)) { x.sans_demande = true; x.description = notes.get(x.id); }
    if (x.sorte === 'suivi') {
      delete x.lien;
      if (x.etat === 'envoye' || x.etat === 'echec') x.quand = x.du;     // au fil : l'heure où il est parti
    }
    if (x.sorte === 'rendez_vous') { delete x.rappel; if (ms(x.debut) < maintenant() && x.etat === 'a_venir') x.etat = 'passe'; }
    return x;
  });
  if (a.auto) fil.push(a.auto);
  fil.sort(parQuand);
  const dp = a.paiement;
  const pai = dp ? { ...dpPublic(dp), depot: soumissionsDemo.estDepot(dp.id) } : null;
  if (pai && pai.etat === 'a_confirmer') {
    const v = D.ip.find(x => x.etat === 'propose' && x.demande === dp.id);
    if (v) pai.virement = { id: v.id, de: v.de, montant_cents: v.montant_cents, quand: v.quand };
  }
  const relances = p.ev.filter(e => e.sorte === 'suivi' && e.etat === 'prevu' && ms(e.du) > maintenant()).map(e => ({ id: e.id, type: e.type, du: e.du }));
  const textos = D.drapeaux.textos;
  const fil_conv = p.ev.some(e => ['appel', 'appel_manque', 'texto_recu', 'texto_envoye'].includes(e.sorte));
  const avisRecent = p.ev.some(e => e.sorte === 'suivi' && (e.type === 'avis') && e.etat !== 'annule' && maintenant() - ms(e.quand) < 90 * JOUR);
  return {
    lu_le: iso(maintenant()),
    client: {
      id: p.id, nom: p.nom, tel: p.tel, numero: p.numero, courriel: p.courriel, adresse: p.adresse, langue: p.langue,
      ramassage: p.ramassage || '', depot: p.depot || '', statut: a.statut, statut_auto: a.statut_auto, attend: a.attend, raison: a.raison, appele_le: a.appele_le, note: p.note,
      paiement: pai, relances, arret: p.arret, retiree: !!p.retiree,
    },
    fil,
    peut: {
      appeler: !!p.numero, texto: peutTexter(p), repondre: peutTexter(p) && fil_conv, courriel: !!p.courriel, itineraire: !!(p.adresse || p.ramassage || p.depot),
      demander_paiement: (D.drapeaux.carte || !!D.parametres.courriel_interac) && !!(p.numero || p.courriel) && !(dp && ouverte(dp)),
      noter_paiement: true,
      avis: textos && !!D.parametres.lien_avis_google && !!p.numero && !p.arret && !avisRecent && !!(dp && dp.etat === 'paye'),
      avis_auto: textos && D.parametres.avis_apres_paiement,
    },
  };
}

function sansAccents(t) {
  return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function paiements(q) {
  const vue = q.get('vue') || 'a_recevoir';
  const jour = aujourdhui();
  const somme = l => ({ nombre: l.length, total_cents: l.reduce((s, x) => s + x.montant_cents, 0) });
  const ouvertes = D.dp.filter(ouverte);
  const t7 = debutJour(plusJours(jour, -6)), t30 = debutJour(plusJours(jour, -29));
  const payes = D.dp.filter(x => x.etat === 'paye');
  const ips = D.ip.filter(v => v.etat === 'propose');
  const totaux = {
    a_recevoir: somme(ouvertes), en_retard: somme(ouvertes.filter(x => etatAffiche(x) === 'retard')),
    a_confirmer: somme(ips), recu_7j: somme(payes.filter(x => ms(x.paye_le) >= t7)), recu_30j: somme(payes.filter(x => ms(x.paye_le) >= t30)),
  };
  let demandes = [];
  if (vue === 'a_recevoir') {
    demandes = ouvertes.map(dpPublic).sort((a, b) => ((b.etat === 'retard') - (a.etat === 'retard')) || (ms(a.quand) - ms(b.quand)));
  } else if (vue === 'recus') {
    demandes = payes.filter(x => ms(x.paye_le) >= t30).sort((a, b) => ms(b.paye_le) - ms(a.paye_le)).map(dpPublic);
  }
  const virements = vue === 'a_confirmer' ? ips.map(v => {
    const dp = D.dp.find(x => x.id === v.demande);
    return { ...v, demande: dp ? { id: dp.id, personne: dp.personne, nom: dp.nom, montant_cents: dp.montant_cents, quand: dp.quand } : null };
  }) : [];
  return { lu_le: iso(maintenant()), totaux, demandes, virements };
}

// Version fusion : l'agenda Google (rendez-vous de l'agent + ceux planifiés dans l'app)
const RDV_APP = [];
let GOOGLE_DEMO = false;                // « Connecter mon agenda Google » touché dans la démo
function vueRdvApp(r) {
  return { evenement: r.evenement, heure: iso(ms(r.debut)).slice(11, 16), fin: iso(ms(r.fin)).slice(11, 16), journee: false,
    titre: r.titre || `RDV — ${r.nom}`, nom: r.nom, id: r.personne, motif: r.motif, adresse: r.adresse,
    itineraire: r.adresse ? itin(r.adresse) : null, source: 'app', annulable: true, rappel: r.rappel ? { etat: 'courriel' } : null };
}
function agendaFusion(q) {
  const base = D.drapeaux.agenda ? agenda(q) : agenda(q, true);
  for (const j of base.jours) {
    j.rendez_vous = j.rendez_vous.map(r => ({ ...r, source: 'agent', annulable: false, journee: false, titre: r.nom }));
    for (const r of RDV_APP.filter(x => jourDe(x.debut) === j.date)) j.rendez_vous.push(vueRdvApp(r));
    if (GOOGLE_DEMO && j.date === plusJours(aujourdhui(), 2)) {
      j.rendez_vous.push({ evenement: 'gperso1', heure: '16:30', fin: '17:15', journee: false, titre: 'Dentiste', nom: '', id: null,
        motif: '', adresse: '', itineraire: null, source: 'agenda', annulable: false });
    }
    j.rendez_vous.sort((a, b) => a.heure.localeCompare(b.heure));
  }
  return base;
}

// Les événements qui chevauchent un moment (GET /portal/espace/fusion/libre, 409 « conflit » de /fusion/rdv)
// sauf : le rendez-vous qu'on déplace ne se bloque pas lui-même
function conflitsDemo(date, hm, duree, sauf = '') {
  const debut = ms(`${date}T${hm}:00-05:00`), fin = debut + (Number(duree) || 60) * 60e3;
  const evs = RDV_APP.filter(r => r.evenement !== sauf).map(r => ({ titre: r.titre || `RDV — ${r.nom}`, debut: ms(r.debut), fin: ms(r.fin) }));
  if (D.drapeaux.agenda) for (const r of rendezVous()) evs.push({ titre: r.motif ? `${r.nom} (${r.motif})` : r.nom, debut: ms(r.debut), fin: ms(r.fin || r.debut) + (r.fin ? 0 : 3600e3) });
  if (GOOGLE_DEMO) {
    const j = plusJours(aujourdhui(), 2);
    evs.push({ titre: 'Dentiste', debut: ms(`${j}T16:30:00-05:00`), fin: ms(`${j}T17:15:00-05:00`) });
  }
  return evs.filter(e => e.debut < fin && e.fin > debut).sort((a, b) => a.debut - b.debut)
    .map(e => ({ titre: e.titre, heure: iso(e.debut).slice(11, 16), fin: iso(e.fin).slice(11, 16), journee: false }));
}

// Un travail confirmé (démo de reservations.py) : son événement est créé, ou suit sa date et sa durée
function reserverDemo(so, nomForfait) {
  const p = parId(so.personne);
  const debut = `${so.travail.date}T${so.travail.heure}:00-05:00`;
  const vue = { debut, fin: iso(ms(debut) + (so.travail.duree || 60) * 60e3), titre: `Réservé — ${p.nom}` + (nomForfait ? ` (${nomForfait})` : '') };
  const r = so.evenement && RDV_APP.find(x => x.evenement === so.evenement);
  if (r) return Object.assign(r, vue).evenement;
  const n = { evenement: nouvelId('ev_'), ...vue, personne: so.personne, nom: p.nom, motif: nomForfait || 'Travail réservé', adresse: p.adresse || '', rappel: '' };
  RDV_APP.push(n);
  return n.evenement;
}

function agenda(q, vide = false) {
  const n = Math.min(30, Math.max(1, Number(q.get('jours')) || 14));
  const jour = aujourdhui();
  const tous = vide ? [] : rendezVous();
  const jours = [];
  for (let i = 0; i < n; i += 1) {
    const cle = plusJours(jour, i);
    jours.push({
      date: cle, titre: titreJour(cle),
      rendez_vous: tous.filter(r => jourDe(r.debut) === cle).map(r => ({
        heure: iso(ms(r.debut)).slice(11, 16), fin: r.fin ? iso(ms(r.fin)).slice(11, 16) : null, id: r.personne, nom: r.nom, motif: r.motif,
        adresse: r.adresse, itineraire: r.adresse ? itin(r.adresse) : null, rappel: r.rappel ? { ...r.rappel } : null,
      })),
    });
  }
  return { lu_le: iso(maintenant()), jours };
}

function moisDisponibles() {
  const premier = Math.min(...D.personnes.flatMap(p => p.ev.map(e => ms(e.quand))));
  const debut = iso(premier).slice(0, 7), fin = aujourdhui().slice(0, 7);
  const l = [];
  let [a, m] = debut.split('-').map(Number);
  for (;;) {
    const cle = `${a}-${String(m).padStart(2, '0')}`;
    l.push({ mois: cle, titre: titreMois(cle) });
    if (cle >= fin) break;
    m += 1; if (m > 12) { m = 1; a += 1; }
  }
  return l;
}

function bornesMois(cle) {
  const [a, m] = cle.split('-').map(Number);
  const suivant = m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, '0')}`;
  return [debutJour(`${cle}-01`), debutJour(`${suivant}-01`)];
}

function mois(q) {
  const dispo = moisDisponibles();
  const cle = dispo.some(x => x.mois === q.get('mois')) ? q.get('mois') : dispo[dispo.length - 1].mois;
  const [debut, fin] = bornesMois(cle);
  const i = dispo.findIndex(x => x.mois === cle);
  const dem = demandesDe(debut, fin);
  let soumissions = 0, acceptees = 0, refusees = 0;
  for (const p of D.personnes) {
    const a = analyser(p);
    const dans = s => a.vie.some(v => v.statut === s && ms(v.quand) >= debut && ms(v.quand) < fin);
    if (dans('soumission')) soumissions += 1;
    if (dans('acceptee')) acceptees += 1;
    if (dans('refusee')) refusees += 1;
  }
  const payes = D.dp.filter(x => x.etat === 'paye' && ms(x.paye_le) >= debut && ms(x.paye_le) < fin);
  const borne = Math.min(fin, maintenant());
  const dus = D.dp.filter(x => ms(x.quand) < borne && x.etat !== 'annule' && !(x.etat === 'paye' && ms(x.paye_le) < borne));
  const prec = i > 0 ? dispo[i - 1] : null;
  const ap = D.drapeaux.agent ? appelsDe(debut, fin) : null;
  return {
    mois: cle, titre: titreMois(cle), mois_disponibles: dispo, demandes: dem.total,
    par_source: { formulaire: dem.formulaire, chatbot: dem.chatbot, manuel: dem.manuel },
    demandes_par_source: { formulaire: dem.formulaire, chatbot: dem.chatbot, manuel: dem.manuel, appel: dem.appel, texto: dem.texto },
    acceptees, refusees, soumissions,
    mois_precedent: prec ? { titre: prec.titre, demandes: demandesDe(...bornesMois(prec.mois)).total } : null,
    paiements: { nombre: payes.length, total_cents: payes.reduce((s, x) => s + x.montant_cents, 0) },
    a_recevoir_fin_cents: dus.reduce((s, x) => s + x.montant_cents, 0),
    appels: ap ? { total: ap.total, hors_heures: ap.hors_heures, urgences: ap.urgences, rendez_vous: ap.rendez_vous } : null,
  };
}

function rapport(q) {
  if (!D.drapeaux.agent) return { vide: true, mois_disponibles: [] };
  const m = mois(q);
  const [debut, fin] = bornesMois(m.mois);
  const ap = appelsDe(debut, fin);
  const avant = m.mois_precedent ? appelsDe(...bornesMois(m.mois_disponibles[m.mois_disponibles.findIndex(x => x.mois === m.mois) - 1].mois)) : null;
  const enCours = m.mois === aujourdhui().slice(0, 7);
  return {
    vide: false, mois: m.mois, titre: m.titre, en_cours: enCours, mois_disponibles: m.mois_disponibles,
    appels: {
      disponible: true, complet: true, total: ap.total, hors_heures: ap.hors_heures, nouveaux: ap.nouveaux, urgences: ap.urgences,
      rappels: 0, anglais: 0, pourriels: 0, minutes: Math.round(ap.minutes * 10) / 10, duree_moyenne_s: ap.total ? Math.round(ap.minutes * 60 / ap.total) : 0,
      par_jour: [], mois_precedent: avant ? avant.total : null,
    },
    forfait: enCours ? { minutes: 142.5, incluses: 250, cycle_du: '2026-11-15', cycle_au: '2026-12-14' } : null,
    textos: null, avis: null, mot: '', heures_bureau: 'du lundi au vendredi, de 8 h à 17 h', lu_le: iso(maintenant()),
  };
}

// Visites du site (comme GA4, 30 derniers jours) pour la démonstration sans agent
function visites() {
  const jour = aujourdhui();
  const serie = [];
  let total = 0, pages = 0;
  for (let i = 29; i >= 0; i -= 1) {
    const cle = plusJours(jour, -i);
    const js = new Date(cle + 'T12:00:00Z').getUTCDay();
    const v = [9, 16, 15, 14, 17, 13, 11][js] + ((i * 7) % 5) - 2;
    serie.push({ jour: cle, visites: v, pages: Math.round(v * 2.4) });
    total += v; pages += Math.round(v * 2.4);
  }
  return {
    disponible: true, source: 'ga4', jours: serie, total: { visites: total, pages }, avant: { visites: Math.round(total * 0.92) },
    provenance: [
      { cle: 'organic_search', libelle: 'Recherche Google (et autres moteurs)', visites: Math.round(total * 0.46) },
      { cle: 'organic_maps', libelle: 'Google Maps et fiche Google', visites: Math.round(total * 0.21) },
      { cle: 'direct', libelle: 'Directement (adresse, favori, texto)', visites: Math.round(total * 0.18) },
      { cle: 'organic_social', libelle: 'Réseaux sociaux (Facebook, Instagram…)', visites: Math.round(total * 0.1) },
      { cle: 'referral', libelle: 'Autres sites', visites: Math.round(total * 0.05) },
    ],
    appareils: { telephone: Math.round(total * 0.65), ordinateur: total - Math.round(total * 0.65) },
    depuis: '', visiteurs: Math.round(total * 0.85), nouveaux: Math.round(total * 0.72), duree_moyenne_s: 74, engagement: 61,
    evenements_cles: 38,
    recherches: { disponible: true, source: 'search_console', clics: 214, clics_caches: 45, affichages: 6830, position: 8.4, recherches: [
      { texte: 'déménagement résidentiel', clics: 61, affichages: 1240, position: 4.2 },
      { texte: 'déménageur près de moi', clics: 38, affichages: 910, position: 6.1 },
      { texte: 'déménagement exemple', clics: 33, affichages: 70, position: 1 },
      { texte: 'déménagement piano', clics: 17, affichages: 260, position: 3.8 },
      { texte: 'prix déménagement 4 1/2', clics: 12, affichages: 540, position: 9.7 },
      { texte: 'camion déménagement avec déménageurs', clics: 8, affichages: 690, position: 12.3 },
    ] },
    evenements: [{ cle: 'clic_appel', nom: 'Clics sur « Appeler »', nombre: 23 }, { cle: 'generate_lead', nom: 'Formulaires envoyés', nombre: 9 }, { cle: 'clic_courriel', nom: 'Clics sur le courriel', nombre: 6 }],
    pages_populaires: [
      { chemin: '/', titre: 'Accueil', vues: Math.round(pages * 0.38) },
      { chemin: '/soumission', titre: 'Soumission en ligne', vues: Math.round(pages * 0.22) },
      { chemin: '/tarifs', titre: 'Tarifs', vues: Math.round(pages * 0.14) },
      { chemin: '/entreposage', titre: 'Entreposage', vues: Math.round(pages * 0.08) },
      { chemin: '/a-propos', titre: 'À propos', vues: Math.round(pages * 0.05) },
    ],
    villes: [{ nom: 'Montréal', visites: Math.round(total * 0.52) }, { nom: 'Laval', visites: Math.round(total * 0.17) }, { nom: 'Longueuil', visites: Math.round(total * 0.11) }],
  };
}

function demandesCentre() {
  const l = [];
  for (const p of D.personnes) {
    const a = analyser(p);
    for (const e of p.ev) if (e.sorte === 'demande') l.push({ id: e.id, quand: e.quand, source: e.source, nom: p.nom, statut: a.statut === 'nouvelle' ? 'nouvelle' : 'contactee' });
  }
  return { actif: true, demandes: l.filter(x => maintenant() - ms(x.quand) < 90 * JOUR).sort((a, b) => ms(b.quand) - ms(a.quand)) };
}

// ─── Écritures ─────────────────────────────────────────────────────────────
function maintenantIso() {
  return iso(maintenant());
}

function deja(cle, faire) {
  if (cle && D.cles.has(cle)) return D.cles.get(cle);
  const r = faire();
  if (cle && !(r && r.__erreur)) D.cles.set(cle, r);
  return r;
}

function demanderPaiement(c, envoyerTexto) {
  const p = parId(c.id);
  if (!p) return erreur(404, 'Introuvable.', 'introuvable');
  const cents = Math.round(Number(c.montant_cents));
  if (!Number.isFinite(cents) || cents < 100 || cents > 10000000) return erreur(400, 'Montant entre 1,00 $ et 100 000,00 $.', 'refus');
  if (!D.drapeaux.carte && !D.parametres.courriel_interac) return erreur(400, 'Configurez un mode de paiement dans Paramètres.', 'moyens');
  const parTexto = peutTexter(p);
  if (envoyerTexto && !parTexto) return erreur(400, 'Ce client ne peut pas recevoir de texto du commerce.', 'refus');
  const description = String(c.description || '').trim().slice(0, 80);
  const langue = c.langue === 'en' ? 'en' : 'fr';
  const quand = maintenantIso();
  const fin4 = (p.numero || '').slice(-4) || p.id.slice(3, 7).toUpperCase();
  const reference = `${fin4}-${quand.slice(8, 10)}${quand.slice(5, 7)}`;
  const jeton = idDe('', 'jeton-apercu' + p.id) + 'Qm7x';
  const envoi = envoyerTexto ? 'texto_commerce' : 'messages_patron';
  const texte = texteDemande({
    commerce: D.commerce, montant_cents: cents, description, taxes: D.parametres.mention_taxes === 'incluses',
    lien: D.drapeaux.carte ? `https://agenceuio.ca/payer/#${jeton}` : '', courriel_interac: D.parametres.courriel_interac,
    reference, nom: p.nom, signature: D.parametres.signature || D.commerce, langue, stop: envoi === 'texto_commerce',
  });
  return { p, cents, description, langue, quand, reference, jeton, envoi, texte };
}

function ecrire(methode, chemin, corps, q) {
  const c = corps || {};
  const p = c.id && String(c.id).startsWith('pe_') ? parId(c.id) : null;
  switch (chemin) {
    case '/portal/espace/nouveaute/vue': return { ok: true };
    case '/portal/espace/session': return { ok: true, jeton: 'demo', expire: iso(maintenant() + 30 * JOUR) };
    case '/portal/espace/fusion/rdv': return deja(c.cle, () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date || '') || !/^\d{2}:\d{2}$/.test(c.heure || '')) return erreur(400, 'Choisissez le jour et l’heure du rendez-vous.', 'refus');
      const debut = `${c.date}T${c.heure}:00-05:00`;
      if (ms(debut) < maintenant() - 5 * 60e3) return erreur(400, 'Ce moment est déjà passé.', 'refus');
      const fin = iso(ms(debut) + (Number(c.duree) || 60) * 60e3);
      const conflits = conflitsDemo(c.date, c.heure, c.duree);
      if (conflits.length && !c.forcer) return { ...erreur(409, 'Ce moment est déjà pris dans votre agenda.', 'conflit'), conflits };
      const courriel = c.rappel ? String(c.courriel || (p && p.courriel) || '').trim().toLowerCase() : '';
      if (c.rappel && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(courriel)) return erreur(400, 'Écrivez le courriel du client pour lui envoyer un rappel la veille.', 'refus');
      const r = { evenement: nouvelId('ev_'), debut, fin, personne: p ? p.id : null, nom: p ? p.nom : (c.nom || 'Client'), motif: c.motif || '', adresse: c.adresse || (p && p.adresse) || '', rappel: courriel };
      RDV_APP.push(r);
      if (p) p.ev.push(rdv(maintenantIso(), debut, fin, r.motif, r.adresse));
      return { ok: true, date: c.date, rendez_vous: vueRdvApp(r) };
    });
    case '/portal/espace/fusion/google/relier': {      // comme Google : retour à l'app avec ?code&state
      const q = new URLSearchParams(location.search);
      return { url: `${location.pathname}?demo=${encodeURIComponent(q.get('demo') || '1')}&state=demo&code=demo&scope=calendar` };
    }
    case '/portal/espace/fusion/google/finir': GOOGLE_DEMO = c.code === 'demo'; return { resultat: c.error ? 'refus' : 'ok' };
    case '/portal/espace/fusion/google/retirer': GOOGLE_DEMO = false; return { ok: true };
    case '/portal/espace/fusion/rdv/annuler': {
      const i = RDV_APP.findIndex(r => r.evenement === c.evenement);
      if (i < 0) return erreur(404, 'Ce rendez-vous n’a pas été planifié dans l’app : retirez-le dans Google Agenda.', 'introuvable');
      RDV_APP.splice(i, 1);
      return { ok: true };
    }
    case '/portal/espace/deconnexion': return { ok: true };
    case '/portal/espace/client/traite':
      if (!p) return erreur(404, 'Introuvable.', 'introuvable');
      return deja(c.cle, () => { p.ev.push({ ...traite(maintenantIso()), cle: c.cle }); return { ok: true, client: clientComplet(p).client }; });
    case '/portal/espace/client/traite/annuler': {          // « Annuler » : ce « Traité » ne compte plus
      if (!p) return erreur(404, 'Introuvable.', 'introuvable');
      const i = c.cle ? p.ev.findIndex(e => e.sorte === 'traite' && e.cle === c.cle) : -1;
      if (i >= 0) p.ev.splice(i, 1);
      return { ok: true, deja: i < 0, client: clientComplet(p).client };
    }
    case '/portal/espace/client/appel':
      if (!p) return erreur(404, 'Introuvable.', 'introuvable');
      p.ev.push(sortant(maintenantIso()));
      return { ok: true, appele_le: maintenantIso() };
    case '/portal/espace/client/statut':
      if (!p) return erreur(404, 'Introuvable.', 'introuvable');
      if (!['nouvelle', 'soumission', 'acceptee', 'refusee'].includes(c.statut)) return erreur(400, 'Statut inconnu.', 'refus');
      return deja(c.cle, () => { p.ev.push(statut(maintenantIso(), c.statut)); return { ok: true, client: clientComplet(p).client }; });
    case '/portal/espace/client/note':
      if (!p) return erreur(404, 'Introuvable.', 'introuvable');
      // Comme le serveur : « avant » différent de la note gardée = modifiée ailleurs entre-temps (409 « conflit »)
      if (typeof c.avant === 'string' && c.avant.trim() !== String(p.note || '').trim()) {
        return { ...erreur(409, 'La note a été modifiée sur un autre appareil. Rechargez la fiche pour voir la dernière version.', 'conflit'), note: p.note || '' };
      }
      p.note = String(c.note || '').trim().slice(0, 1000);
      p.ev.push({ sorte: 'note', quand: maintenantIso() });
      return { ok: true, note: p.note };
    case '/portal/espace/client/adresses': {
      if (!p) return erreur(404, 'Introuvable.', 'introuvable');
      const [ram, dep] = [c.ramassage, c.depot].map(v => String(v || '').replace(/\s+/g, ' ').trim());
      if (ram.length > 200 || dep.length > 200) return erreur(400, 'Une adresse est trop longue : 200 caractères au plus.', 'refus');
      p.ramassage = ram;
      p.depot = dep;
      return { ok: true, client: clientComplet(p).client };
    }
    case '/portal/espace/client/retirer':
      if (!p) return erreur(404, 'Introuvable.', 'introuvable');
      p.retiree = c.retirer === true;
      return { ok: true, retiree: p.retiree };
    case '/portal/espace/client/coordonnees': {
      if (!p) return erreur(404, 'Introuvable.', 'introuvable');
      const v = coordonneesDemo(c.telephone, c.courriel);
      if (v.__erreur) return v;
      if (v.num) { p.numero = e164(v.num); p.tel = telDe(v.num); }
      if (v.courriel) p.courriel = v.courriel;
      return { ok: true, id: p.id, client: clientComplet(p).client };
    }
    case '/portal/espace/client/modifier': {       // « Modifier la fiche » : seulement ce qui change (espace_client.espace_modifier)
      if (!p) return erreur(404, 'Introuvable.', 'introuvable');
      const propre = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
      if ('nom' in c && !propre(c.nom)) return erreur(400, 'Écrivez le nom du client.', 'refus');
      let v = null;
      if ('telephone' in c || 'courriel' in c) {
        const [tel, courriel] = ['telephone' in c ? c.telephone : p.tel, 'courriel' in c ? c.courriel : p.courriel].map(propre);
        if (!tel && !courriel) return erreur(400, 'Gardez au moins un numéro de téléphone ou un courriel.', 'refus');
        v = coordonneesDemo(tel, courriel);
        if (v.__erreur) return v;
      }
      const lignes = c.details || [];              // [rang, libellé, valeur]
      const dem = lignes.length ? p.ev.find(e => e.sorte === 'demande' && e.id === c.demande) : null;
      if (lignes.length && (!dem || lignes.some(([i, l]) => !dem.details[i] || dem.details[i][0] !== l))) {
        return erreur(400, 'La demande a changé entre-temps. Rechargez la fiche.', 'refus');
      }
      if ('nom' in c) p.nom = propre(c.nom);
      if (v) { p.numero = v.num ? e164(v.num) : ''; p.tel = v.num ? telDe(v.num) : ''; p.courriel = v.courriel.toLowerCase(); }
      for (const [i, , valeur] of lignes) {
        const avant = dem.details[i][1];
        if (p.adresse && p.adresse === avant) p.adresse = propre(valeur);
        dem.anciennes = [...(dem.anciennes || []), avant];
        dem.details = dem.details.map((d, j) => (j === i ? [d[0], propre(valeur)] : d));
        dem.corrigee = true;
      }
      const jours = employesDemo.joursDemandes(dem && dem.details), change = lignes.some(([, l]) => /date|jour|demenagement/.test(sansAccents(l)));
      return { ok: true, id: p.id, client: clientComplet(p).client, equipes: change ? employesDemo.equipesPlacees(p.id).filter(j => !jours.includes(j)) : [],
        soumission: change && jours.length ? soumissionsDemo.autreJour(p.id, jours) : null };
    }
    case '/portal/espace/client/ajouter': return deja(c.cle, () => {
      const nom = String(c.nom || '').trim().slice(0, 120);
      const contact = String(c.contact || '').trim();
      const v = coordonneesDemo(c.telephone || (contact.includes('@') ? '' : contact), c.courriel || (contact.includes('@') ? contact : ''));
      if (!nom) return erreur(400, 'Écrivez le nom du client.', 'refus');
      if (v.__erreur) return v;
      const { num, courriel } = v;
      const existant = D.personnes.find(x => (num && x.numero === e164(num)) || (courriel && x.courriel.toLowerCase() === courriel.toLowerCase()));
      if (existant) {
        // Comme le serveur : un dossier retiré de la liste puis ajouté de nouveau redevient visible (« remis »)
        if (existant.retiree) { existant.retiree = false; return { ok: true, id: existant.id }; }
        return { ok: true, id: existant.id, deja: true };
      }
      const n = personne(nom, num, courriel, '', [demande(maintenantIso(), 'manuel', c.besoin ? [['Service', String(c.besoin).slice(0, 120)]] : [])]);
      n.id = nouvelId('pe_');
      D.personnes.push(n);
      return { ok: true, id: n.id };
    });
    case '/portal/espace/client/repondre': {
      if (!p) return erreur(404, 'Introuvable.', 'introuvable');
      if (!peutTexter(p)) return erreur(400, 'Ce client ne peut pas recevoir de texto.', 'refus');
      const texte = String(c.texte || '').trim().slice(0, 600);
      if (!texte) return erreur(400, 'Écrivez le texto.', 'refus');
      return deja(c.cle, () => { p.ev.push(envoye(maintenantIso(), `${texte}\n${D.commerce}`)); return { ok: true, fil: clientComplet(p).fil }; });
    }
    case '/portal/espace/client/avis':
      if (!p) return erreur(404, 'Introuvable.', 'introuvable');
      return deja(c.cle, () => { const q2 = maintenantIso(); p.ev.push(suivi(q2, 'avis', 'envoye', q2)); return { ok: true, phrase: 'Demande d’avis Google envoyée.' }; });
    case '/portal/espace/suivi/annuler': {
      for (const x of D.personnes) {
        const s = x.ev.find(e => e.sorte === 'suivi' && e.id === c.id);
        if (s) {
          s.etat = 'annule';
          s.raison = 'annulé dans l’espace client';
          if (s.type === 'rappel_rdv') for (const r of x.ev) if (r.sorte === 'rendez_vous' && r.rappel && r.rappel.du === s.du) r.rappel.etat = 'annule';
          return { ok: true };
        }
      }
      return erreur(404, 'Ce texto n’est plus prévu.', 'introuvable');
    }
    case '/portal/espace/paiement/apercu': {
      const r = demanderPaiement(c, false);
      if (r.__erreur) return r;
      const parTexto = peutTexter(r.p);
      const texte = parTexto ? texteDemande({
        commerce: D.commerce, montant_cents: r.cents, description: r.description, taxes: D.parametres.mention_taxes === 'incluses',
        lien: D.drapeaux.carte ? `https://agenceuio.ca/payer/#${r.jeton}` : '', courriel_interac: D.parametres.courriel_interac,
        reference: r.reference, nom: r.p.nom, signature: D.parametres.signature || D.commerce, langue: r.langue, stop: true,
      }) : r.texte;
      return { texte, envoi: parTexto ? 'texto_commerce' : 'messages_patron', lien_inclus: D.drapeaux.carte };
    }
    case '/portal/espace/paiement/demande': return deja(c.cle, () => {
      const r = demanderPaiement(c, !!c.envoyer);
      if (r.__erreur) return r;
      const recente = D.dp.find(x => x.personne === r.p.id && x.montant_cents === r.cents && ouverte(x) && maintenant() - ms(x.quand) < 10 * 60e3);
      if (recente) return { ok: true, deja: true, demande: dpPublic(recente), texte: r.texte, lien: lienDe(recente), sms_url: null, mailto_url: null };
      const dp = {
        id: nouvelId('dp_'), client: 'demo', personne: r.p.id, numero: r.p.numero, courriel: r.p.courriel, nom: r.p.nom, quand: r.quand,
        montant_cents: r.cents, description: r.description, reference: r.reference, langue: r.langue, etat: 'demande', moyen: '', paye_le: '',
        envoi: r.envoi, par: 'espace client', jeton: r.jeton,
      };
      D.dp.push(dp);
      r.p.ev.push({ sorte: 'paiement_demande', quand: r.quand, id: dp.id, montant_cents: r.cents, description: r.description, reference: r.reference, envoi: r.envoi });
      if (r.envoi === 'texto_commerce' && D.parametres.relances_paiement) {
        for (const n of [3, 7]) {
          const du = `${plusJours(jourDe(r.quand), n)}T10:00:00-05:00`;
          r.p.ev.push({ ...suivi(r.quand, 'paiement_rappel', 'prevu', du), lien: dp.id });
        }
      }
      return {
        ok: true, demande: dpPublic(dp), texte: r.texte, lien: lienDe(dp),
        sms_url: r.envoi === 'messages_patron' && r.p.numero ? lienSms(r.p.numero, r.texte) : null,
        mailto_url: r.envoi === 'messages_patron' && r.p.courriel ? lienCourriel(r.p.courriel, `Demande de paiement - ${D.commerce}`, r.texte) : null,
      };
    });
    case '/portal/espace/fusion/paiement/courriel/apercu': {      // comme le serveur (parties du courriel)
      const p = D.personnes.find(x => x.id === c.id) || {};
      const m = dollars(c.montant_cents);
      const prenom = String(p.nom || '').split(' ')[0];
      const ix = D.parametres.courriel_interac;
      return { sujet: `Demande de paiement - ${D.commerce} : ${m}`, parties: {
        commerce: D.commerce, couleur: '#1F5FD6', bonjour: prenom ? `Bonjour ${prenom},` : 'Bonjour,',
        intro: `Merci d’avoir fait affaire avec ${D.commerce}. Voici le montant à payer.`,
        montant_libelle: 'Montant à payer', montant: m, taxes: D.parametres.mention_taxes === 'incluses' ? 'Taxes incluses' : '',
        description: c.description || '', carte: D.drapeaux.carte ? 'Payer par carte' : '', securise: D.drapeaux.carte ? 'Paiement sécurisé par Stripe.' : '',
        interac: ix ? { titre: D.drapeaux.carte ? 'Ou par virement Interac' : 'Par virement Interac', a: 'Adresse Interac', adresse: ix, ref: 'Référence',
          reference: '', note: 'Écrivez votre nom dans le message de votre virement : on saura que c’est vous.' } : null,
        question: 'Une question ? Répondez simplement à ce courriel.', merci: 'Merci,', signature: D.parametres.signature || D.commerce,
      } };
    }
    case '/portal/espace/fusion/message/courriel': return deja(c.cle, () => {
      if (!p) return erreur(404, 'Introuvable.', 'introuvable');
      if (!p.courriel) return erreur(400, 'Ce client n’a pas de courriel : ajoutez-le dans ses coordonnées.', 'refus');
      return { ok: true, a: p.courriel.toLowerCase() };        // démonstration : rien ne part
    });
    case '/portal/espace/fusion/paiement/courriel': return deja(c.cle, () => {
      const dp = D.dp.find(x => x.id === c.id);
      if (!dp) return erreur(404, 'Demande de paiement introuvable.', 'introuvable');
      if (!ouverte(dp)) return erreur(400, 'Cette demande n’est plus à payer.', 'refus');
      const a = String(c.courriel || dp.courriel || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(a)) return erreur(400, 'Écrivez le courriel du client.', 'refus');
      return { ok: true, a };                       // démonstration : rien ne part
    });
    case '/portal/espace/paiement/paye': return deja(c.cle, () => {
      const dp = D.dp.find(x => x.id === c.id);
      if (!dp) return erreur(404, 'Introuvable.', 'introuvable');
      if (dp.etat === 'annule') return erreur(400, 'Cette demande a été annulée.', 'refus');
      if (dp.etat === 'paye') return { ok: true, demande: dpPublic(dp), avis: null };
      return { ok: true, ...payer(dp, ['comptant', 'cheque', 'interac', 'carte', 'autre'].includes(c.moyen) ? c.moyen : 'autre', 'espace client') };
    });
    case '/portal/espace/paiement/noter': return deja(c.cle, () => {
      const p = parId(c.id);
      if (!p) return erreur(404, 'Introuvable.', 'introuvable');
      const cents = Math.round(Number(c.montant_cents));
      if (!Number.isFinite(cents) || cents < 100 || cents > 10000000) return erreur(400, 'Le montant doit être entre 1,00 $ et 100 000,00 $.', 'refus');
      if (!['comptant', 'cheque', 'interac', 'carte', 'autre'].includes(c.moyen)) return erreur(400, 'Mode de paiement inconnu.', 'refus');
      // Une demande encore due du même montant : c'est elle qui est payée (ses relances s'arrêtent)
      const due = D.dp.find(x => x.personne === p.id && x.etat === 'demande' && x.montant_cents === cents);
      if (due) return { ok: true, deja: false, ...payer(due, c.moyen, 'espace client') };
      const quand = maintenantIso();
      const fin4 = (p.numero || '').slice(-4) || p.id.slice(3, 7).toUpperCase();
      const dp = {
        id: nouvelId('dp_'), client: 'demo', personne: p.id, numero: p.numero, courriel: p.courriel, nom: p.nom, quand,
        montant_cents: cents, description: String(c.description || '').trim().slice(0, 80), reference: `${fin4}-${quand.slice(8, 10)}${quand.slice(5, 7)}`,
        langue: p.langue, etat: 'demande', moyen: '', paye_le: '', envoi: 'aucun', par: 'espace client', jeton: idDe('', 'jeton' + p.id + quand) + 'Qm7x',
      };
      D.dp.push(dp);
      p.ev.push({ sorte: 'paiement_demande', quand, id: dp.id, montant_cents: cents, description: dp.description, reference: dp.reference, envoi: 'aucun' });
      return { ok: true, deja: false, ...payer(dp, c.moyen, 'espace client') };
    });
    case '/portal/espace/paiement/impaye': return deja(c.cle, () => {
      const dp = D.dp.find(x => x.id === c.id);
      if (!dp) return erreur(404, 'Introuvable.', 'introuvable');
      const pe = parId(dp.personne);
      if (dp.etat === 'paye') {
        dp.etat = 'demande'; dp.paye_le = ''; dp.moyen = '';
        pe.ev = pe.ev.filter(e => !(e.sorte === 'paiement_recu' && e.id === dp.id));
      }
      pe.ev.push({ sorte: 'paiement_impaye', quand: maintenantIso(), id: dp.id });
      return { ok: true, demande: dpPublic(dp) };
    });
    case '/portal/espace/paiement/annuler': return deja(c.cle, () => {
      const dp = D.dp.find(x => x.id === c.id);
      if (!dp) return erreur(404, 'Introuvable.', 'introuvable');
      annulerPaiement(dp.id);
      return { ok: true, demande: dpPublic(dp) };
    });
    case '/portal/espace/paiement/relancer': return deja(c.cle, () => {
      const dp = D.dp.find(x => x.id === c.id);
      if (!dp) return erreur(404, 'Introuvable.', 'introuvable');
      const pe = parId(dp.personne);
      if (!peutTexter(pe)) return erreur(400, 'Ce client ne peut pas recevoir de texto.', 'refus');
      const recente = pe.ev.some(e => e.sorte === 'suivi' && e.lien === dp.id && e.etat === 'envoye' && maintenant() - ms(e.du) < JOUR);
      if (recente) return erreur(400, 'Une relance est déjà partie dans les dernières 24 heures.', 'refus');
      const q2 = maintenantIso();
      pe.ev.push({ ...suivi(q2, 'paiement_rappel', 'envoye', q2), lien: dp.id });
      return { ok: true, demande: dpPublic(dp) };
    });
    case '/portal/espace/fusion/avis/chercher': return { resultats: [
      { nom: 'Déménagements Exemple', adresse: '1234, boul. Exemple, Montréal', note: 4.8, avis: 37, lien: 'https://search.google.com/local/writereview?placeid=ChIJdemoExemple123' },
      { nom: 'Déménagements Exemple Laval', adresse: '55, rue Démo, Laval', note: 4.2, avis: 9, lien: 'https://search.google.com/local/writereview?placeid=ChIJdemoExemple456' }] };
    case '/portal/espace/parametres': {
      const n = { ...D.parametres };
      for (const [k, v] of Object.entries(c)) {
        if (k === 'resume' && v && typeof v === 'object') n.resume = { ...n.resume, ...v };
        else if (k in n) n[k] = v;
      }
      if (n.courriel_interac && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(n.courriel_interac)) return erreur(400, 'Ce courriel n’est pas valide.', 'refus');
      if (String(n.signature || '').length > 60) return erreur(400, 'La signature fait 60 caractères au plus.', 'refus');
      if (String(n.modele_rappel || '').length > 1500) return erreur(400, 'Le message de rappel doit faire 1500 caractères au plus.', 'refus');
      if (!String(n.modele_rappel || '').trim()) n.modele_rappel = MODELE_RAPPEL;
      if (n.lien_avis_google && !/^https:\/\/(g\.page|www\.google\.[a-z.]+|maps\.app\.goo\.gl|search\.google\.com)\//.test(n.lien_avis_google)) return erreur(400, 'Ce lien n’est pas un lien d’avis Google.', 'refus');
      if (!n.signature) n.signature = D.commerce;
      D.parametres = n;
      return { ...n };
    }
    case '/portal/espace/stripe/relier': return erreur(400, 'Non disponible en démonstration.', 'refus');
    case '/portal/espace/interac/confirmer': return deja(c.cle, () => {
      const v = D.ip.find(x => x.id === c.id);
      if (!v) return erreur(404, 'Introuvable.', 'introuvable');
      const dp = D.dp.find(x => x.id === (c.demande || v.demande));
      if (!dp) return erreur(400, 'Choisissez la demande de paiement.', 'refus');
      v.etat = 'confirme';
      v.demande = dp.id;
      const r = dp.etat === 'paye' ? { demande: dpPublic(dp), avis: null } : payer(dp, 'interac', 'patron');
      return { ok: true, ...r };
    });
    case '/portal/espace/interac/ignorer': return deja(c.cle, () => {
      const v = D.ip.find(x => x.id === c.id);
      if (!v) return erreur(404, 'Introuvable.', 'introuvable');
      v.etat = 'ignore';
      return { ok: true };
    });
    case '/portal/centre/notifications/activer':
      if (!D.appareils.includes('demo-cet-appareil')) D.appareils.push('demo-cet-appareil');
      return { actif: true, cle: 'demo', appareils: [...D.appareils], max: 5, essai: true };
    case '/portal/centre/notifications/desactiver':
      D.appareils = D.appareils.filter(x => x !== c.empreinte);
      return { actif: true, cle: 'demo', appareils: [...D.appareils], max: 5 };
    default:
      return erreur(404, 'Introuvable.', 'introuvable');
  }
}

function annulerPaiement(id) {
  const dp = D.dp.find(x => x.id === id), pe = parId(dp.personne);
  dp.etat = 'annule';
  for (const e of pe.ev) if (e.sorte === 'suivi' && e.lien === dp.id && e.etat === 'prevu') { e.etat = 'annule'; e.raison = 'demande annulée'; }
  pe.ev.push({ sorte: 'paiement_annule', quand: maintenantIso(), id: dp.id });
  for (const v of D.ip) if (v.demande === dp.id && v.etat === 'propose') v.demande = '';
}

// Paiement reçu : la ligne, ses relances annulées, le travail d'une soumission confirmé si c'est son dépôt, sinon la
// demande d'avis (textos) ou le bouton manuel
function payer(dp, moyen, par) {
  const pe = parId(dp.personne);
  const quand = maintenantIso();
  dp.etat = 'paye'; dp.moyen = moyen; dp.paye_le = quand; dp.par = par;
  for (const e of pe.ev) if (e.sorte === 'suivi' && e.lien === dp.id && e.etat === 'prevu') { e.etat = 'annule'; e.raison = 'déjà payée'; }
  pe.ev.push({ sorte: 'paiement_recu', quand, id: dp.id, montant_cents: dp.montant_cents, moyen, par });
  for (const v of D.ip) if (v.demande === dp.id && v.etat === 'propose' && moyen === 'interac') v.etat = 'confirme';
  let avis = null;
  if (!soumissionsDemo.apresPaiement(dp) && D.parametres.avis_apres_paiement && D.drapeaux.avis) {
    if (peutTexter(pe)) {
      const recent = pe.ev.some(e => e.sorte === 'suivi' && e.type === 'avis' && e.etat !== 'annule' && maintenant() - ms(e.quand) < 90 * JOUR);
      if (!recent) { pe.ev.push(suivi(quand, 'avis', 'envoye', quand)); avis = 'envoye'; }
    } else avis = 'manuel';
  }
  return { demande: dpPublic(dp), avis };
}

// ─── Le point d'entrée : api.js appelle repondre() au lieu de fetch ───────
export function repondre(methode, adresse, corps) {
  const u = new URL(adresse, 'https://demo.invalid');
  const q = u.searchParams;
  if (/^\/portal\/espace\/(employe|quart|conge\/|demenagement)/.test(u.pathname)) return employesDemo.repondre(methode, u.pathname, corps, q);
  if (/^\/portal\/espace\/(soumission|forfaits|contrat)/.test(u.pathname)) return soumissionsDemo.repondre(methode, u.pathname, corps, q);
  if (methode !== 'GET') return ecrire(methode, u.pathname, corps, q);
  switch (u.pathname) {
    // ?demo=1&nouveaute=1 : la bulle d'une nouveauté ; la démo ordinaire ne l'annonce pas
    case '/portal/espace/accueil': return { ...accueil(), ...(new URLSearchParams(location.search).has('nouveaute') ? { nouveautes_vues: [] } : {}) };
    case '/portal/espace/fusion/chatbot': {
      const convs = [];
      for (const p of D.personnes) for (const e of p.ev) if (e.sorte === 'demande' && e.conversation) {
        convs.push({ id: e.id, quand: e.quand, nom: p.nom, resume: e.resume || '', statut: 'nouvelle', personne: p.id, messages: conversationDemo(p, e) });
      }
      convs.sort((a, b) => (a.quand < b.quand ? 1 : -1));
      const voulue = q.get('demande');
      return { conversations: voulue ? convs.filter(c => c.id === voulue) : convs.slice(0, 50) };
    }
    case '/portal/espace/trajets': return trajetsPrets.then(() => employesDemo.trajetsSemaine(q.get('semaine')));
    case '/portal/espace/trajet': {
      // Comme trajets._adresses_de et trajets.lieux : la dernière demande qui a des adresses, sinon l'adresse du
      // client ; un vrai trajet, ou un seul lieu (une livraison, une seule adresse) : une épingle, sans temps de route
      const p = parId(q.get('id'));
      if (!p) return erreur(404, 'Ce client est introuvable.', 'introuvable');
      const dmd = [...p.ev].reverse().find(e => e.sorte === 'demande' && (a => a.depart || a.arrivee)(employesDemo.adressesDemande(e.details)));
      const adr0 = dmd ? employesDemo.adressesDemande(dmd.details) : { depart: '', arrivee: '' };
      // Les adresses de ramassage et de dépôt écrites dans la fiche passent avant celles des demandes
      const adr = (p.ramassage || p.depot) ? { depart: p.ramassage || '', arrivee: p.depot || '' } : adr0;
      const service = ((dmd && dmd.details) || []).find(([l]) => /^service/i.test(l))?.[1] || '';
      const [depart, arrivee] = employesDemo.lieux(adr.depart || p.adresse || '', adr.arrivee, service);
      if (!depart) return { disponible: true, trajet: null };
      if (!arrivee) {                   // une simple adresse (sans départ ni arrivée) : pas de carte, comme avant
        const livraison = employesDemo.estLivraison(service) && depart === String(adr.arrivee || '').trim();
        const epingle = !!(p.ramassage || p.depot) || (dmd && employesDemo.formeTrajet(dmd.details)) || employesDemo.estLivraison(service);
        return (epingle ? carteDemo(employesDemo.lieuCarte(depart), '') : Promise.resolve('')).then(carte => ({ disponible: true, trajet: {
          lieu: depart, livraison, depart, arrivee: '', lien: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(depart)}`, carte } }));
      }
      const lien = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(depart)}&destination=${encodeURIComponent(arrivee)}&travelmode=driving`;
      return Promise.all([carteDemo(employesDemo.lieuCarte(depart), employesDemo.lieuCarte(arrivee)), trajetsPrets])
        .then(([carte]) => ({ disponible: true, trajet: { depart, arrivee, lien, carte, ...(employesDemo.trajetExemple(depart, arrivee) || {}) } }));
    }
    case '/portal/espace/clients': return clients(q);
    case '/portal/espace/client': {
      const p = parId(q.get('id'));
      return p ? clientComplet(p) : erreur(404, 'Ce client est introuvable.', 'introuvable');
    }
    case '/portal/espace/paiements': return paiements(q);
    case '/portal/espace/agenda': return D.drapeaux.agenda ? agenda(q) : erreur(403, 'Ce service n’est pas activé pour votre entreprise.', 'inactif');
    case '/portal/espace/fusion': return {
      agenda: GOOGLE_DEMO || !!D.drapeaux.agenda, conversations: !!D.drapeaux.agent,
      google: { disponible: true, relie: GOOGLE_DEMO, courriel: GOOGLE_DEMO ? 'patron.demo@gmail.com' : '', agenda_agence: !!D.drapeaux.agenda },
      mot: 'Nouveau : envoyez vos soumissions en ligne depuis le dossier d’un client. Votre client l’accepte d’un clic.',
    };
    case '/portal/espace/fusion/agenda': return agendaFusion(q);
    case '/portal/espace/fusion/libre': {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(q.get('date') || '') || !/^\d{2}:\d{2}$/.test(q.get('heure') || '')) return erreur(400, 'Choisissez le jour et l’heure.', 'refus');
      const conflits = conflitsDemo(q.get('date'), q.get('heure'), q.get('duree'), q.get('sauf') || '');
      return { libre: !conflits.length, conflits };
    }
    case '/portal/espace/mois': return mois(q);
    case '/portal/espace/parametres': return { ...D.parametres, resume: { ...D.parametres.resume } };
    case '/portal/espace/stripe': return { ...D.parametres.stripe, exigences: 0, mode_test: true };
    case '/portal/rapport': return rapport(q);
    case '/portal/centre': return D.drapeaux.ga4 ? { actif: true, telephonie: D.drapeaux.agent, visites: visites() } : { actif: true, telephonie: D.drapeaux.agent, visites: null };
    case '/portal/centre/demandes': return demandesCentre();
    case '/portal/centre/notifications': return { actif: true, cle: 'demo', appareils: [...D.appareils], max: 5 };
    default: return erreur(404, 'Introuvable.', 'introuvable');
  }
}
