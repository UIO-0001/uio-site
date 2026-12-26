// Démonstration des employés (aucune requête) : les mêmes formes JSON que employes.py du serveur,
// avec une petite équipe fictive : des déménageurs (?demo=1) ou des plombiers (?demo=agent). Partagé par
// l'espace client et l'espace employé (employe/?demo=1), chacun avec sa propre copie en mémoire.
import { cleJour, morceaux, MOIS } from './ui.js';
import { plusJours, lundiDe, jourIdx, jourCourt, titreJour, minutes, h } from './horaires.js';

// Identifiant, nom, poste, taux (cents), couleur, cellulaire, courriel, compte de l'app
const DEMENAGEURS = [
  ['em_a1', 'Samuel Gagnon', 'Chef d’équipe', 2600, 'bleu', '+18195550111', 'samuel.g@exemple.ca', 'actif'],
  ['em_b2', 'Olivier Roy', 'Déménageur', 2200, 'vert', '+18195550122', 'olivier.roy@exemple.ca', 'actif'],
  ['em_c3', 'Félix Bouchard', 'Déménageur', 2200, 'ambre', '+18195550133', '', 'invite'],
  ['em_d4', 'Maxime Côté', 'Chauffeur', 2400, 'violet', '+18195550144', '', 'actif'],
  ['em_e5', 'Jérémie Pelletier', 'Déménageur', 2000, 'rose', '+18195550155', '', 'aucun'],
];
const PLOMBIERS = [
  ['em_a1', 'Martin Leduc', 'Chef d’équipe', 4200, 'bleu', '+18195550111', 'martin.l@exemple.ca', 'actif'],
  ['em_b2', 'Nicolas Lavoie', 'Technicien', 3600, 'vert', '+18195550122', 'nicolas.l@exemple.ca', 'actif'],
  ['em_c3', 'Julie Savard', 'Technicienne', 3600, 'ambre', '+18195550133', '', 'invite'],
  ['em_d4', 'Alexis Fournier', 'Apprenti', 2400, 'violet', '+18195550144', '', 'actif'],
];
const SEMAINE = { 0: ['07:00-18:00'], 1: ['07:00-18:00'], 2: ['07:00-18:00'], 3: ['07:00-18:00'], 4: ['07:00-18:00'] };

let ENTREPRISE = 'Déménagements Exemple';
let D = null;
let horloge = () => new Date(Date.parse('2026-12-07T10:05:00-05:00'));

const pad = n => String(n).padStart(2, '0');
const isoJour = cleJour;                              // le jour au Québec
const intervalle = q => { const a = minutes(q.debut), b = minutes(q.fin); return [a, b > a ? b : b + 1440]; };
let compteur = 100;
const id = p => `${p}_${(compteur++).toString(16).padStart(10, '0')}`;
const erreur = (statut, error, code) => ({ __erreur: true, statut, error, code });
const quandIso = () => { const p = morceaux(horloge()); return `${cleJour(horloge())}T${pad(p.h)}:${pad(p.mi)}:00`; };

export function initialiser(h, idClient = () => '', plombier = false) {
  if (h) horloge = h;
  ENTREPRISE = plombier ? 'Plomberie Exemple' : 'Déménagements Exemple';
  const auj = isoJour(horloge());
  const L = lundiDe(auj);
  const emp = (plombier ? PLOMBIERS : DEMENAGEURS).map(([i, nom, poste, taux, couleur, tel, courriel, compte], k) => ({
    id: i, nom, poste, taux_cents: taux, couleur, telephone: tel, courriel, courriel_ok: k === 0 ? courriel : '', photo: '', actif: true,
    compte, acces: compte !== 'aucun', notif: k === 1 || k === 3, invite_le: compte === 'aucun' ? '' : compte === 'invite' ? plusJours(auj, -2) + 'T16:20:00' : plusJours(L, -12) + 'T16:20:00',
    compte_le: compte === 'actif' ? plusJours(L, -11 + k) + 'T19:05:00' : '',
    dispos: k === 4 ? { 4: ['12:00-20:00'], 5: ['07:00-18:00'], 6: ['07:00-18:00'] } : k === 3 ? { ...SEMAINE, 5: ['08:00-16:00'] } : { ...SEMAINE },
  }));
  const Q = [];
  const ajout = (j, e, debut, fin, travail, adresse, etat = 'publie', confirme = true, pause = 30, plus = {}) => Q.push({
    id: id('qu'), employe: e, date: plusJours(L, j), debut, fin, pause, pause_payee: false, travail, adresse, arrivee: '', camion: '', client: '', remplace: '', note: '', ...plus, etat,
    publie_le: etat === 'publie' ? plusJours(L, -3) + 'T15:00:00' : '', confirme_le: confirme && etat === 'publie' ? plusJours(L, -2) + 'T08:12:00' : '',
  });
  const conge = (n, employe, du, au, motif, etat, quand) => ({ id: 'co_000000000' + n, employe, du: plusJours(L, du), au: plusJours(L, au), motif, etat, quand: plusJours(L, quand[0]) + 'T' + quand[1] });
  // Semaine passée (pour la paie)
  for (let j = -7; j < -2; j++) {
    for (const e of ['em_a1', 'em_b2', 'em_c3', 'em_d4']) ajout(j, e, '08:00', j === -3 && e === 'em_a1' ? '19:00' : '16:30', plombier ? 'Appels de service' : 'Déménagements', '', 'publie', true);
  }
  D = { emp, Q, P: {}, I: [], C: [] };                // aucun pointage ni « Je peux le faire » : l'app des employés ne les offre plus
  if (plombier) semaineDesPlombiers(ajout, conge, idClient); else semaineDesDemenageurs(ajout, conge, idClient);
}

// Les quarts des plombiers : ceux des rendez-vous pris par l'agent (demo.js) sont liés à leur client
function semaineDesPlombiers(ajout, conge, idClient) {
  const chez = (nom, camion) => ({ client: idClient(nom), camion });
  ajout(0, 'em_a1', '08:00', '16:30', 'Tuyauterie', '14, rue des Lilas', 'publie', true, 30, { camion: 'Camion 1' });
  ajout(0, 'em_d4', '08:00', '16:30', 'Tuyauterie', '14, rue des Lilas', 'publie', true, 30, { camion: 'Camion 1' });
  ajout(0, 'em_b2', '13:00', '14:00', 'Inspection', '1450, chemin de la Montagne, Chelsea', 'publie', true, 0, chez('Daniel Roy', 'Camion 2'));
  ajout(1, 'em_c3', '08:00', '09:30', 'Robinet de cuisine', '22, rue des Érables, Cantley', 'publie', false, 0, chez('Nathalie Côté', 'Camion 2'));
  ajout(1, 'em_a1', '08:00', '16:30', 'Tuyauterie', '14, rue des Lilas', 'publie', true, 30, { camion: 'Camion 1' });
  ajout(1, 'em_d4', '08:00', '16:30', 'Tuyauterie', '14, rue des Lilas', 'publie', true, 30, { camion: 'Camion 1' });
  ajout(2, 'em_b2', '08:00', '16:30', 'Appels de service', '', 'publie', true);
  ajout(2, 'em_c3', '08:00', '16:30', 'Appels de service', '', 'publie', false);
  ajout(3, 'em_b2', '10:30', '11:30', 'Soumission', '310, chemin du Fort, La Pêche', 'publie', true, 0, chez('Louis Martel', 'Camion 2'));
  ajout(4, 'em_a1', '08:00', '16:30', 'Appels de service', '', 'brouillon', false);
  ajout(4, '', '13:00', '16:30', 'Appels de service', '', 'brouillon', false, 0);
  ajout(5, 'em_b2', '08:00', '17:00', 'Garde', '', 'publie', true);
  D.C = [
    conge(1, 'em_c3', 3, 3, 'Rendez-vous chez le dentiste', 'demande', [0, '07:15:00']),
    conge(2, 'em_d4', 9, 9, 'Examen', 'accepte', [-5, '10:00:00']),
  ];
}

function semaineDesDemenageurs(ajout, conge, idClient) {
  // Les quarts des déménagements de la semaine sont liés aux clients de la démonstration (demo.js) : Olivier Bouchard
  // (équipe envoyée), Amélie Côté (envoyée, une place à combler), Étienne Marchand (changement à envoyer)
  // Les lieux des quarts sont ceux des demandes (Départ, Arrivée), comme les paires de trajets de la démo (trajets.py)
  const bouchard = { client: idClient('Olivier Bouchard'), arrivee: 'Griffintown', camion: 'Camion 2' };
  ajout(0, 'em_a1', '08:00', '16:00', 'Déménagement de bureau Bouchard', 'Vieux-Montréal', 'publie', true, 30, bouchard);
  ajout(0, 'em_b2', '08:00', '16:00', 'Déménagement de bureau Bouchard', 'Vieux-Montréal', 'publie', true, 30, bouchard);
  ajout(0, 'em_d4', '08:00', '16:00', 'Déménagement de bureau Bouchard', 'Vieux-Montréal', 'publie', false, 30, bouchard);
  const cote = { client: idClient('Amélie Côté'), arrivee: 'LaSalle', camion: 'Camion 1' };
  ajout(1, 'em_a1', '07:30', '15:30', 'Déménagement Côté', 'Verdun', 'publie', true, 30, cote);
  ajout(1, 'em_c3', '07:30', '15:30', 'Déménagement Côté', 'Verdun', 'publie', false, 30, cote);
  ajout(1, '', '07:30', '15:30', 'Déménagement Côté', 'Verdun', 'brouillon', false, 30, cote);
  // La petite livraison de Laurence Daigle (demo.js) : ramassage chez un vendeur, puis le lieu de la livraison
  ajout(2, 'em_b2', '09:00', '13:00', 'Petite livraison', 'Marketplace, Boucherville', 'publie', true, 0,
    { client: idClient('Laurence Daigle'), arrivee: '1600, chemin du Fer-à-Cheval', camion: 'Camion 2' });
  // Plus de 5 h sans pause : avertissement doux
  ajout(2, 'em_c3', '08:00', '15:00', 'Livraison de meubles', '', 'publie', false, 0);
  // Quart publié modifié : l'employé voit encore 8 h – 17 h jusqu'à la publication ; le brouillon tient sa place dans la grille
  const marchand = { camion: 'Camion 1', arrivee: '14, rue des Lilas', client: idClient('Étienne Marchand') };
  ajout(3, 'em_a1', '08:00', '17:00', 'Déménagement Marchand', '88, rue Principale', 'publie', true, 30, marchand);
  ajout(3, 'em_b2', '08:00', '17:00', 'Déménagement Marchand', '88, rue Principale', 'publie', false, 30, marchand);
  ajout(3, 'em_d4', '08:00', '17:00', 'Déménagement Marchand', '88, rue Principale', 'publie', true, 30, marchand);
  const orig = D.Q[D.Q.length - 2];
  ajout(3, 'em_b2', '07:30', '16:30', 'Déménagement Marchand', '88, rue Principale', 'brouillon', false, 30, { ...marchand, remplace: orig.id });
  ajout(4, 'em_c3', '13:00', '18:00', 'Désencombrement', '', 'brouillon', false);
  ajout(4, 'em_e5', '13:00', '18:00', 'Désencombrement', '', 'brouillon', false);
  ajout(5, '', '08:00', '14:00', 'Déménagement Morin', '310 ch. du Lac', 'publie', false);
  D.C = [
    conge(1, 'em_c3', 5, 6, 'Mariage de ma sœur', 'demande', [-1, '19:40:00']),
    conge(2, 'em_e5', 9, 9, 'Examen', 'accepte', [-5, '10:00:00']),
    // Demandé en touchant son quart de jeudi dans « Mon horaire » : le patron voit le quart prévu avant d'accepter
    conge(3, 'em_d4', 3, 3, 'Rendez-vous chez le dentiste', 'demande', [0, '07:15:00']),
  ];
}

// L'accueil de l'espace client : l'équipe d'aujourd'hui d'après les quarts PUBLIÉS (jamais un brouillon,
// ni le brouillon de remplacement d'un quart publié, qui garde l'original jusqu'à sa publication)
export function equipeDuJour() {
  const auj = isoJour(horloge());
  const du = D.Q.filter(q => q.etat === 'publie' && q.date === auj).sort((a, b) => a.debut.localeCompare(b.debut) || a.fin.localeCompare(b.fin));
  return {
    quarts: du.filter(q => q.employe).map(q => ({
      debut: q.debut, fin: q.fin, employe: (D.emp.find(e => e.id === q.employe) || {}).nom || '', travail: q.travail, adresse: q.adresse,
      arrivee: q.arrivee || '', camion: q.camion || '', client: q.client || '',
    })),
    a_combler: du.filter(q => !q.employe).length,
  };
}

const actifs = () => D.emp.filter(e => e.actif);
const parId = i => actifs().find(e => e.id === i);
const enConge = (eid, iso) => D.C.some(c => c.employe === eid && c.etat === 'accepte' && c.du <= iso && iso <= c.au);
const congeDemande = (eid, iso) => D.C.some(c => c.employe === eid && c.etat === 'demande' && c.du <= iso && iso <= c.au);
function couvre(dispos, iso, a = null, b = null) {
  if (!dispos) return true;
  const plages = dispos[jourIdx(iso)] || [];
  if (!plages.length) return false;
  if (a === null) return true;
  return plages.some(p => minutes(p.slice(0, 5)) <= a && Math.min(b, 1440) <= (p.slice(6) === '24:00' ? 1440 : minutes(p.slice(6))));
}
function chevauche(eid, iso, a, b, sauf = '', sansClient = '') {
  const cache = remplaces();
  return D.Q.find(q => {
    if (q.employe !== eid || q.id === sauf || q.etat === 'retire' || cache.has(q.id)) return false;
    if (sansClient && q.client === sansClient && q.date === iso) return false;
    const ecart = (Date.parse(q.date) - Date.parse(iso)) / 60000;
    if (Math.abs(ecart) > 1440) return false;
    const [x, y] = intervalle(q);
    return x + ecart < b && a < y + ecart;
  });
}
function duree(q) {
  const p = D.P[q.id];
  if (p && p.entree && p.sortie) {
    const m = Math.round((Date.parse(p.sortie) - Date.parse(p.entree)) / 60000);
    if (m > 0) return [Math.max(0, m - (q.pause_payee ? 0 : (q.pause || 0))), 'pointe'];
  }
  const [a, b] = intervalle(q);
  return [Math.max(0, b - a - (q.pause_payee ? 0 : (q.pause || 0))), 'prevu'];
}
function vueQuart(q) {
  const [m, s] = duree(q);
  const [, b] = intervalle(q);
  const p = D.P[q.id] || {};
  return { ...q, nuit: b > 1440, minutes: m, source: s, entree: p.entree || '', sortie: p.sortie || '' };
}
// Pour le patron : alertes, et l'ancien quart publié quand il s'agit d'un brouillon de remplacement
function vuePatron(q) {
  const v = { ...vueQuart(q), alertes: alertes(q), modifie: false };
  const ancien = q.remplace && D.Q.find(x => x.id === q.remplace && x.etat === 'publie');
  if (ancien) { v.modifie = true; v.ancien = { date: ancien.date, debut: ancien.debut, fin: ancien.fin, employe: ancien.employe, travail: ancien.travail }; }
  return v;
}
const quarts = () => D.Q.filter(q => q.etat !== 'retire');
// Vue du patron : un brouillon de remplacement tient la place du quart publié qu'il remplace
const remplaces = () => new Set(quarts().filter(q => q.remplace && q.etat === 'brouillon').map(q => q.remplace));
const visibles = () => { const r = remplaces(); return quarts().filter(q => !r.has(q.id)); };

// Jours fériés du Québec (Pâques par l'algorithme usuel) ; seul l'affichage s'en sert, la paie ne les compte pas
function paques(a) {
  const x = a % 19, b = Math.floor(a / 100), c = a % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * x + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((x + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
  return `${a}-${pad(mois)}-${pad(jour)}`;
}
function ferie(iso) {
  const a = Number(iso.slice(0, 4)), P = paques(a);
  const lundiAvant = j => { let x = j; while (jourIdx(x) !== 0) x = plusJours(x, -1); return x; };
  const table = {
    [`${a}-01-01`]: 'Jour de l’An', [plusJours(P, -2)]: 'Vendredi saint', [plusJours(P, 1)]: 'Lundi de Pâques',
    [lundiAvant(`${a}-05-25`)]: 'Journée nationale des patriotes', [`${a}-06-24`]: 'Fête nationale', [`${a}-07-01`]: 'Fête du Canada',
    [plusJours(`${a}-09-01`, (7 - jourIdx(`${a}-09-01`)) % 7)]: 'Fête du Travail', [plusJours(`${a}-10-01`, (7 - jourIdx(`${a}-10-01`)) % 7 + 7)]: 'Action de grâce',
    [`${a}-12-25`]: 'Noël',
  };
  return table[iso] || '';
}

// Avertissements doux (jamais bloquants) : plus de 5 h sans pause, préavis, 12 h sur 24, 50 h par semaine
const TEXTES_ALERTES = {
  sans_pause: 'Plus de 5 h sans pause repas de 30 min.', preavis: 'Annoncé moins de 5 jours à l’avance : l’employé peut refuser ce quart.',
  long_jour: 'Plus de 12 h de travail sur 24 h.', long_semaine: 'Plus de 50 h de travail cette semaine.',
};
function alertes(q) {
  if (!q.employe || q.etat === 'retire') return [];
  const codes = [];
  const [a, b] = intervalle(q);
  if (b - a > 300 && !(q.pause > 0)) codes.push('sans_pause');
  if (q.etat === 'brouillon' && (Date.parse(q.date) - Date.parse(isoJour(horloge()))) / 864e5 < 5) codes.push('preavis');
  const jour = visibles().filter(x => x.employe === q.employe && x.date === q.date).reduce((t, x) => t + duree(x)[0], 0);
  if (jour > 720) codes.push('long_jour');
  const L = lundiDe(q.date);
  const sem = visibles().filter(x => x.employe === q.employe && lundiDe(x.date) === L).reduce((t, x) => t + duree(x)[0], 0);
  if (sem > 3000) codes.push('long_semaine');
  return codes.map(code => ({ code, texte: TEXTES_ALERTES[code] }));
}
// Canal par lequel l'employé est avisé : notification, sinon courriel ; avec son compte, sinon il le voit dans l'app ;
// seul celui qui n'a pas encore de compte attend le message du patron (comme au serveur, employes._prevenir)
const canalDe = e => (e.notif ? 'notification' : e.courriel && ['actif', 'invite'].includes(e.compte) ? 'courriel' : e.compte === 'actif' ? 'app' : '');
function avis(e, texte) {
  const c = canalDe(e);
  return c ? { employe: e.id, nom: e.nom, couleur: e.couleur, photo: e.photo || '', envoi: c, canal: c }
    : { ...envoi(e, texte), couleur: e.couleur, photo: e.photo || '', canal: '', compte: e.compte || 'aucun' };
}
function journee(iso, besoin = 0, a = null, b = null, client = '') {
  const du = visibles().filter(q => q.date === iso);
  const places = [], libres = [], indispos = [];
  for (const e of [...actifs()].sort((x, y) => x.nom.localeCompare(y.nom))) {
    if (enConge(e.id, iso)) indispos.push({ id: e.id, nom: e.nom, raison: 'conge' });
    else if (a !== null) {
      const autre = chevauche(e.id, iso, a, b, '', client);
      if (autre) places.push({ id: e.id, nom: e.nom, debut: autre.debut, fin: autre.fin, travail: autre.travail });
      else if (couvre(e.dispos, iso, a, b)) libres.push({ id: e.id, nom: e.nom, poste: e.poste, precise: !!e.dispos, conge_demande: congeDemande(e.id, iso) });
      else indispos.push({ id: e.id, nom: e.nom, raison: 'dispos' });
    } else if (du.some(q => q.employe === e.id)) places.push({ id: e.id, nom: e.nom });
    else if (couvre(e.dispos, iso)) libres.push({ id: e.id, nom: e.nom, poste: e.poste, precise: !!e.dispos });
    else indispos.push({ id: e.id, nom: e.nom, raison: 'dispos' });
  }
  for (const x of [...places, ...libres, ...indispos]) Object.assign(x, { couleur: (parId(x.id) || {}).couleur || 'bleu', photo: (parId(x.id) || {}).photo || '' });
  const r = { date: iso, titre: titreJour(iso), ferie: ferie(iso), equipe: actifs().length, places, libres, indisponibles: indispos, a_combler: du.filter(q => !q.employe).length, quarts: du.length };
  if (besoin) Object.assign(r, { besoin, nb_places: places.length, nb_libres: libres.length, couverts: places.length + libres.length, possible: places.length + libres.length >= besoin, manque: Math.max(0, besoin - places.length - libres.length) });
  return r;
}
function texteHoraire(e, L) {
  const isos = Array.from({ length: 7 }, (_, i) => plusJours(L, i));
  const siens = quarts().filter(q => q.employe === e.id && isos.includes(q.date) && q.etat === 'publie').sort((x, y) => (x.date + x.debut < y.date + y.debut ? -1 : 1));
  const l = [`${ENTREPRISE} - votre horaire, semaine du ${jourCourt(L)} :`];
  for (const q of siens) l.push(`${jourCourt(q.date)} : ${h(q.debut)} à ${h(q.fin)}${q.travail ? ` (${q.travail})` : ''}`);
  if (!siens.length) l.push('Aucun quart cette semaine.');
  l.push('Détails et confirmation : https://agenceuio.ca/client/v2/employe/');
  return l.join('\n');
}
const envoi = (e, texte) => ({ employe: e.id, nom: e.nom, envoi: 'messages_patron', texte, sms_url: e.telephone ? `sms:${e.telephone}?&body=${encodeURIComponent(texte)}` : null });

// ─── Espace client ───────────────────────────────────────────────────────
export function repondre(methode, chemin, corps, q) {
  if (!D) initialiser();
  if (methode === 'GET') {
    if (chemin === '/portal/espace/employes') {
      const L = lundiDe(q.get('semaine') || isoJour(horloge()));
      const isos = Array.from({ length: 7 }, (_, i) => plusJours(L, i));
      const sem = visibles().filter(x => isos.includes(x.date)).map(vuePatron).sort((a, b) => (a.date + a.debut < b.date + b.debut ? -1 : 1));
      const min = {};
      for (const x of sem) if (x.employe) min[x.employe] = (min[x.employe] || 0) + x.minutes;
      for (const x of sem) if (!x.employe) x.interesses = D.I.filter(i => i.quart === x.id && i.etat === 'oui' && parId(i.employe)).map(i => ({ id: i.employe, nom: parId(i.employe).nom }));
      const cout = paie(L, isos[6], true).total;
      const assignes = sem.filter(x => x.employe);
      return {
        resume: {
          minutes: cout.minutes, minutes_sup: cout.minutes_sup, cout_cents: cout.brut_cents, a_combler: sem.filter(x => !x.employe).length,
          publies: assignes.filter(x => x.etat === 'publie').length, confirmes: assignes.filter(x => x.etat === 'publie' && x.confirme_le).length,
        },
        semaine: L, jours: isos.map(i => journee(i)), quarts: sem, a_publier: sem.filter(x => x.etat === 'brouillon').length,
        employes: [...actifs()].sort((a, b) => a.nom.localeCompare(b.nom)).map(e => ({ ...e, mdp: undefined, courriel_confirme: courrielConfirme(e), minutes_semaine: min[e.id] || 0 })),
        conges: D.C.filter(c => c.etat === 'demande' || (c.etat !== 'retire' && c.au >= L && c.du <= isos[6])), textos: false,
        lien_app: 'https://agenceuio.ca/client/v2/employe/',
      };
    }
    if (chemin === '/portal/espace/employes/journee') {
      const iso = q.get('date');
      if (!iso) return erreur(400, 'Choisissez une date.', 'refus');
      const besoin = Number(q.get('besoin')) || 0;
      if (q.get('debut') && q.get('fin')) { const [a, b] = intervalle({ debut: q.get('debut'), fin: q.get('fin') }); return journee(iso, besoin, a, b, q.get('client') || ''); }
      return journee(iso, besoin);
    }
    if (chemin === '/portal/espace/employes/paie') return paie(q.get('du'), q.get('au'));
    if (chemin === '/portal/espace/employes/clients') {
      const t = (q.get('q') || '').toLowerCase();
      const clients = clientsDemo().filter(x => !t || (x.nom + ' ' + x.service).toLowerCase().includes(t)).slice(0, 8);
      return { clients };
    }
    if (chemin === '/portal/espace/demenagements') {
      const pe = q.get('personne') || '', auj = isoJour(horloge());                    // les travaux d'un client, pour sa fiche
      if (pe) return { aujourdhui: auj, ...travauxDesJours(Array.from({ length: 384 }, (_, i) => plusJours(auj, i - 14)), pe) };
      return semaineDemenagements(lundiDe(q.get('semaine') || auj));
    }
    return erreur(404, 'Introuvable.', 'introuvable');
  }
  return repondrePost(chemin, corps || {});
}

// ─── Les déménagements (un client + une date) ────────────────────────────
let personnesDemo = () => [];
export function fournirPersonnes(f) { personnesDemo = f; }
const MOIS_NOMS = Object.fromEntries(MOIS.map((m, i) => [m.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), i + 1]));
const sansAccents = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// « 10 décembre 2026 à 8 h », « 2026-12-10 », « 10/12/2026 » → [date, heure | null]
function dateEtHeure(valeur) {
  const t = sansAccents(valeur);
  let date = null;
  let m = t.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) date = `${m[1]}-${m[2]}-${m[3]}`;
  if (!date && (m = t.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/))) date = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  if (!date && (m = t.match(/(\d{1,2})(?:er)?\s+([a-z]+)(?:\s+(\d{4}))?/)) && MOIS_NOMS[m[2]]) date = `${m[3] || '2026'}-${pad(MOIS_NOMS[m[2]])}-${m[1].padStart(2, '0')}`;
  if (!date) return [null, null];
  const hm = t.replace(/(\d{4})-(\d{2})-(\d{2})/, '').match(/(?:a|vers)\s*(\d{1,2})\s*(?:h|:)\s*(\d{2})?/);
  return [date, hm ? `${pad(Number(hm[1]))}:${hm[2] || '00'}` : null];
}
const valeurDetail = (p, motif) => { const l = [...p.ev].reverse().filter(e => e.sorte === 'demande'); for (const e of l) { const d = (e.details || []).find(x => motif.test(sansAccents(x[0]))); if (d) return d[1]; } return ''; };
const refuse = p => { const s = [...p.ev].reverse().find(e => e.sorte === 'statut'); return !!s && s.statut === 'refusee'; };
// Le départ et l'arrivée d'une demande, comme employes._adresses_demande du serveur (libellés « Départ », « Arrivée »,
// « Ramassage chez », « Adresse livraison »…) ; puis un vrai trajet ou un seul lieu, comme trajets.lieux : une
// livraison (le lieu de la livraison), une seule adresse ou « N/A » → une épingle, sans temps de route.
const MOTS_ADRESSE = ['adresse', 'address', 'ramassage', 'depart', 'destination', 'arrivee', 'livraison', 'chargement', 'dechargement'];
export function adressesDemande(details) {
  let depart = '', arrivee = '', general = '';
  for (const [l, v] of details || []) {
    const lib = sansAccents(l), val = String(v || '').trim();
    if (!val || val === '—' || !MOTS_ADRESSE.some(m => lib.includes(m))) continue;
    if (['arriv', 'destination', 'livraison', 'nouvelle', 'dechargement', 'to '].some(m => lib.includes(m))) arrivee = arrivee || val;
    else if (['depart', 'ramassage', 'actuelle', 'chargement', 'from'].some(m => lib.includes(m))) depart = depart || val;
    else general = general || val;
  }
  return { depart: depart || general, arrivee };
}
// Une demande « en trajet » (départ, arrivée, ramassage, livraison), comme trajets.forme_trajet : son seul lieu reçoit
// une épingle ; une simple « Adresse » (un plombier) : pas de carte, l'adresse de l'en-tête suffit
const MOTS_TRAJET = ['depart', 'ramassage', 'actuelle', 'chargement', 'from', 'arriv', 'destination', 'livraison', 'nouvelle', 'dechargement'];
export const formeTrajet = details => (details || []).some(([l, v]) => String(v || '').trim() && MOTS_TRAJET.some(m => sansAccents(l).includes(m)));
const PAS_UN_LIEU = /^(n a|na|n d|nd|aucune?|rien|none|idem|meme( adresse)?|same( address)?|a confirmer|inconnue?|tbd)$/;
function estUnLieu(t) {
  const n = sansAccents(t).replace(/[^a-z0-9]+/g, ' ').trim();
  return n.replace(/[^a-z]/g, '').length >= 2 && !PAS_UN_LIEU.test(n) && !(/(juste une livraison|just (a )?delivery|delivery only)/.test(n) && !/\d/.test(n));
}
export const estLivraison = service => {
  const n = sansAccents(service).replace(/[^a-z0-9]+/g, ' ');
  return /\b(livraisons?|livrer|deliver(y|ies)?)\b/.test(n) && !/\b(demenag\w*|mov(e|es|ing|ers?)|relocat\w*)\b/.test(n);
};
export function lieux(depart, arrivee, service) {
  const a = estUnLieu(depart) ? String(depart).trim() : '', b = estUnLieu(arrivee) ? String(arrivee).trim() : '';
  const livraison = estLivraison(service);
  if (a && b && normaleTrajet(a) !== normaleTrajet(b) && !livraison) return [a, b];
  return [livraison && b ? b : a || b, ''];
}
function clientsDemo() {
  const liste = personnesDemo();
  if (!liste.length) return CLIENTS;
  return liste.map(p => {
    const dem = [...p.ev].reverse().find(e => e.sorte === 'demande');
    const adr = adressesDemande(dem && dem.details);
    return { id: p.id, nom: p.nom, service: valeurDetail(p, /^service/), depart: valeurDetail(p, /depart/) || adr.depart, arrivee: valeurDetail(p, /arrivee|destination/) || adr.arrivee };
  });
}
// Les jours écrits dans une demande ([date, heure]), puis dans toutes celles d'un client, la plus récente d'abord
const datesDe = details => (details || []).filter(([l]) => /(date|jour|demenagement)/.test(sansAccents(l))).map(([, v]) => dateEtHeure(v)).filter(([date]) => date);
export const joursDemandes = details => datesDe(details).map(([date]) => date);
function datesDemandees(p) {
  const jours = [];
  for (const dem of [...p.ev].reverse().filter(e => e.sorte === 'demande')) {
    for (const [date, heure] of datesDe(dem.details)) if (!jours.some(x => x.date === date)) jours.push({ date, heure, quand: dem.quand, dem });
  }
  return jours;
}
// Les travaux datés d'un client ({ date → { heure, etat, service, limite, montant_cents } }) : les jours de ses demandes ;
// l'espace client prête les règles des soumissions et des dépôts (demo-soumissions.travauxDe)
const A_LHORAIRE = ['confirme', 'demande'];
let travauxDe = (p, jours) => new Map(refuse(p) ? [] : jours.map(d => [d.date, { heure: d.heure, etat: 'demande' }]));
export function fournirTravaux(f) { travauxDe = f; }

// Comme employes._groupes_demenagements : les travaux à l'horaire (confirmés, ou une équipe déjà placée), et ceux qui
// attendent encore ; personne : ceux d'un client seulement
function groupesDemenagements(isos, personne = '') {
  const groupes = new Map(), attente = new Map(), auj = isoJour(horloge());
  const lies = visibles().filter(q => q.client && isos.includes(q.date) && (!personne || q.client === personne));
  for (const p of personnesDemo()) {
    if (p.retiree || (personne && p.id !== personne)) continue;
    const jours = datesDemandees(p);
    for (const [date, t] of travauxDe(p, jours)) {
      if (!isos.includes(date)) continue;
      const dem = (jours.find(d => d.date === date) || jours[0] || { dem: p.ev.find(e => e.sorte === 'demande') || {} }).dem;
      const det = Object.fromEntries((dem.details || []).map(([k, v]) => [sansAccents(k), v]));
      const adr = adressesDemande(dem.details);
      const g = { personne: p.id, nom: p.nom, date, heure: t.heure || null, service: t.service || det.service || '', depart: adr.depart || p.adresse || '', arrivee: adr.arrivee || '', anciennes: dem.anciennes || [], suite: t };
      if (A_LHORAIRE.includes(t.etat) || lies.some(q => q.client === p.id && q.date === date)) groupes.set(p.id + '|' + date, g);
      else if (t.etat !== 'annulee' && date >= auj) attente.set(p.id + '|' + date, g);
    }
  }
  for (const q of lies) {
    if (groupes.has(q.client + '|' + q.date)) continue;
    const p = personnesDemo().find(x => x.id === q.client);
    groupes.set(q.client + '|' + q.date, { personne: q.client, nom: p ? p.nom : 'Client', date: q.date, heure: null, service: p ? valeurDetail(p, /^service/) : '', depart: '', arrivee: '' });
  }
  return { groupes, attente };
}
const idTravail = g => 'mv_' + (g.personne + g.date).replace(/\W/g, '').slice(-10);
const enAttente = t => ({ etat: t.etat, montant_cents: t.montant_cents || 0, limite: t.limite || null });
const frequent = l => { const v = l.filter(Boolean); return v.length ? v.sort((a, b) => v.filter(x => x === b).length - v.filter(x => x === a).length)[0] : null; };
function vueDemenagement(g) {
  const qs = visibles().filter(q => q.client === g.personne && q.date === g.date).sort((a, b) => a.debut.localeCompare(b.debut));
  const avec = qs.filter(q => q.employe), sans = qs.filter(q => !q.employe);
  const base = avec.length ? avec : sans;
  const plage = frequent(base.map(q => q.debut + '|' + q.fin));
  const passe = g.date < isoJour(horloge()), etat = (g.suite || {}).etat;
  // L'adresse corrigée dans la fiche après que l'équipe a été placée (employes._adresse_perimee) : l'écran montre la bonne
  const vieille = (v, bonne) => !!v && v !== bonne && (g.anciennes || []).includes(v);
  const perimes = passe ? [] : qs.filter(q => vieille(q.adresse, g.depart) || vieille(q.arrivee, g.arrivee));
  const justes = qs.filter(q => !perimes.includes(q));
  const equipe = avec.map(q => ({
    quart: q.id, employe: q.employe, nom: (D.emp.find(e => e.id === q.employe) || {}).nom || '', debut: q.debut, fin: q.fin, pause: q.pause,
    etat: q.etat, confirme_le: q.confirme_le, modifie: !!q.remplace, actif: !!(D.emp.find(e => e.id === q.employe) || {}).actif,
  }));
  return {
    id: idTravail(g), personne: g.personne, nom: g.nom, date: g.date, heure: g.heure, duree: (g.suite || {}).duree || null, service: g.service,
    confirme: etat === 'confirme', attente: etat && !A_LHORAIRE.includes(etat) && !passe ? enAttente(g.suite) : null,
    depart: frequent(justes.map(q => q.adresse)) || g.depart, arrivee: frequent(justes.map(q => q.arrivee)) || g.arrivee, statut: 'acceptee', equipe, a_combler: sans.length,
    debut: plage ? plage.split('|')[0] : null, fin: plage ? plage.split('|')[1] : null, camion: frequent(qs.map(q => q.camion)),
    travail: frequent(qs.map(q => q.travail)) || '', pause: base.length ? base[0].pause : null, pause_payee: false,
    a_envoyer: qs.some(q => q.etat === 'brouillon'), adresse_a_publier: perimes.length > 0, passe,
  };
}
function travauxDesJours(isos, personne = '') {
  const { groupes, attente } = groupesDemenagements(isos, personne);
  const rang = d => d.date + (d.heure || d.debut || '99:99') + d.nom, trier = l => l.sort((a, b) => (rang(a) < rang(b) ? -1 : 1));
  return {
    demenagements: trier([...groupes.values()].map(vueDemenagement)),
    en_attente: trier([...attente.values()].map(g => ({ id: idTravail(g), personne: g.personne, nom: g.nom, date: g.date, heure: g.heure, service: g.service, ...enAttente(g.suite) }))),
  };
}
function semaineDemenagements(L) {
  return { semaine: L, aujourdhui: isoJour(horloge()), ...travauxDesJours(Array.from({ length: 7 }, (_, i) => plusJours(L, i))), conges_a_decider: D.C.filter(c => c.etat === 'demande').length };
}
// Les travaux à l'horaire ces jours-là, pour le tableau de bord ; et les jours, dès aujourd'hui, où une équipe est placée
export const aLhoraire = isos => travauxDesJours(isos).demenagements;
export const equipesPlacees = personne => [...new Set(visibles().filter(q => q.client === personne && q.employe && q.date >= isoJour(horloge())).map(q => q.date))].sort();
const prenomDe = nom => String(nom || '').split(' ')[0];

// Les temps de trajet de la démonstration. Les trajets des fiches de la démo reçoivent les vrais chiffres de Google
// (GET /carte/demo/trajets, au démarrage de la démo : retenirTrajetsGoogle), car la carte Google de la fiche montre
// aussi les siens ; une adresse corrigée par le visiteur n'a pas de temps (la carte le donne) ; un serveur muet : un
// exemple stable (comme le cache du serveur).
const normaleTrajet = t => sansAccents(t).replace(/[^a-z0-9]+/g, ' ').trim();     // comme trajets.cle_paire
// Où Google doit chercher une adresse de la démo : les quartiers de Montréal et les villes autour, au Québec
// (sans cela, « Rosemont » peut tomber en Ontario) ; les adresses sans ville sont à Sainte-Julie. Les paires
// obtenues doivent être celles de PAIRES_DEMO du serveur (trajets.py).
const QUARTIERS_MTL = new Set(['rosemont', 'plateau mont royal', 'villeray', 'verdun', 'lasalle', 'vieux montreal', 'griffintown',
  'mile end', 'outremont', 'saint laurent', 'ahuntsic', 'hochelaga', 'anjou', 'cote des neiges']);
const LIEUX_CARTE = { ndg: 'Notre-Dame-de-Grâce, Montréal, QC', 'entrepot puis blainville': 'Blainville, QC', vaudreuil: 'Vaudreuil-Dorion, QC' };
export function lieuCarte(t) {
  const n = normaleTrajet(t);
  if (LIEUX_CARTE[n]) return LIEUX_CARTE[n];
  if (QUARTIERS_MTL.has(n)) return `${t}, Montréal, QC`;
  // « 48, chemin du Lac-Vert, Val-des-Monts » ou « 45 rue Principale, Maniwaki » (écrite dans « Modifier la fiche ») a
  // sa ville : une partie de plus que la rue, l'appartement mis à part
  if (/^\d/.test(n) && String(t).replace(/^\s*\d+\w?\s*,?/, '').split(',').filter(x => x.trim() && !/^\s*(app|bureau|unit|#)/i.test(x)).length < 2) {
    return `${t}, Sainte-Julie, QC`;
  }
  return /\b(qc|quebec)\b/.test(n) ? t : `${t}, QC`;
}
const trajetsGoogle = new Map();
const clePaire = (a, b) => normaleTrajet(a) + '|' + normaleTrajet(b);
export function retenirTrajetsGoogle(liste) {
  for (const x of liste || []) {
    if (x && x.depart && x.arrivee && x.minutes > 0 && x.km > 0) trajetsGoogle.set(clePaire(x.depart, x.arrivee), { minutes: x.minutes, km: x.km });
  }
}
export function trajetExemple(a, b) {
  const normale = normaleTrajet;
  if (!a || !b || normale(a) === normale(b)) return null;
  let h = 7;
  for (const ch of normale(a) + '|' + normale(b)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const google = trajetsGoogle.get(clePaire(lieuCarte(a), lieuCarte(b)));
  if (!google && trajetsGoogle.size) return null;       // une adresse écrite par le visiteur : la carte donne le vrai temps
  const minutes = google ? google.minutes : 11 + (h % 32);
  const km = google ? google.km : Math.round((minutes * 0.68 + ((h >>> 6) % 5)) * 10) / 10;
  return { minutes, km };
}
export function trajetsSemaine(semaine) {
  const L = lundiDe(semaine || isoJour(horloge()));
  const trajets = {};
  for (const d of semaineDemenagements(L).demenagements) {
    const [a, b] = lieux(d.depart, d.arrivee, d.service);     // une livraison ou un seul lieu : pas de temps de route
    const t = b ? trajetExemple(a, b) : null;
    if (t) trajets[d.id] = t;
  }
  return { disponible: true, semaine: L, trajets };
}

function equipeDemenagement(c) {
  const pe = String(c.personne || '');
  const p = personnesDemo().find(x => x.id === pe);
  if (!p) return erreur(404, 'Ce client est introuvable.', 'introuvable');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date || '')) return erreur(400, 'Choisissez une date.', 'refus');
  if (!/^\d{2}:\d{2}$/.test(c.debut || '') || !/^\d{2}:\d{2}$/.test(c.fin || '')) return erreur(400, 'Choisissez l’heure de début et de fin.', 'refus');
  const iso = c.date;
  const passe = iso < isoJour(horloge());
  const plan = Array.isArray(c.employes) ? c.employes : null;
  const actuels = visibles().filter(q => q.client === pe && q.date === iso);
  const parEmploye = new Map();
  for (const q of actuels) if (q.employe && !parEmploye.has(q.employe)) parEmploye.set(q.employe, q);
  const sans = actuels.filter(q => !q.employe);
  const envois = [];
  const modif = [];
  const pauseDe = (it, d, f) => (it.pause !== undefined && it.pause !== null && it.pause !== '' ? Number(it.pause) : (c.pause !== undefined && c.pause !== '' ? Number(c.pause) : (intervalle({ debut: d, fin: f }).reduce((x, y) => y - x) > 300 ? 30 : 0)));
  const commun = { date: iso, travail: c.travail || '', adresse: c.adresse || '', arrivee: c.arrivee || '', camion: c.camion || '', client: pe, pause_payee: false };
  // Vérifications avant d'écrire : congé accepté, déjà placé ailleurs
  for (const it of plan || []) {
    const e = parId(it.id);
    if (!e) return erreur(404, 'Cet employé est introuvable.', 'introuvable');
    const d = it.debut || c.debut, f = it.fin || c.fin;
    if (enConge(e.id, iso)) return erreur(400, `${prenomDe(e.nom)} est en congé ce jour-là.`, 'refus');
    const [a, b] = intervalle({ debut: d, fin: f });
    const autre = chevauche(e.id, iso, a, b, parEmploye.has(e.id) ? parEmploye.get(e.id).id : '', pe);
    if (autre) return erreur(400, `${prenomDe(e.nom)} est déjà placé de ${h(autre.debut)} à ${h(autre.fin)}.`, 'refus');
  }
  // Retraits
  if (plan) {
    const voulus = new Set(plan.map(it => it.id));
    for (const [eid, q] of parEmploye) {
      if (voulus.has(eid)) continue;
      const original = q.remplace && D.Q.find(y => y.id === q.remplace && y.etat === 'publie');
      const publie = original || (q.etat === 'publie' ? q : null);
      q.etat = 'retire';
      if (original) original.etat = 'retire';
      const e = publie && parId(publie.employe);
      if (e && iso >= isoJour(horloge())) envois.push(avis(e, `${ENTREPRISE} : votre quart du ${jourCourt(publie.date)}, ${h(publie.debut)} à ${h(publie.fin)}, est annulé.`));
    }
  }
  const champs = (eid, it) => {
    const d = it.debut || c.debut, f = it.fin || c.fin;
    return { ...commun, employe: eid, debut: d, fin: f, pause: pauseDe(it, d, f), note: '' };
  };
  const MAT = ['employe', 'date', 'debut', 'fin', 'pause', 'travail', 'adresse', 'arrivee', 'camion', 'client'];
  const meme = (u, v) => MAT.every(k => String(u[k] ?? '') === String(v[k] ?? ''));
  const appliquer = (ancien, nv) => {
    if (ancien && meme(ancien, nv)) return;
    if (!ancien) { D.Q.push({ id: id('qu'), etat: passe && nv.employe ? 'publie' : 'brouillon', publie_le: passe && nv.employe ? quandIso() : '', confirme_le: '', remplace: '', ...nv }); return; }
    if (ancien.etat === 'publie' && passe) { Object.assign(ancien, nv, { note: ancien.note }); return; }
    if (ancien.etat === 'publie') { D.Q.push({ id: id('qu'), etat: 'brouillon', publie_le: '', confirme_le: '', remplace: ancien.id, ...nv }); return; }
    const original = ancien.remplace && D.Q.find(y => y.id === ancien.remplace && y.etat === 'publie');
    Object.assign(ancien, nv, { note: ancien.note });
    if (original && meme(original, ancien)) ancien.etat = 'retire';
  };
  for (const it of plan || [...parEmploye.keys()].map(eid => ({ id: eid }))) {
    appliquer(parEmploye.get(it.id), champs(it.id, plan ? it : {}));
    modif.push(it.id);
  }
  if (!passe) {
    const n = c.a_combler === undefined ? sans.length : Math.max(0, Math.min(10, Number(c.a_combler) || 0));
    const gardes = [...sans].sort((a, b) => (a.etat !== 'brouillon') - (b.etat !== 'brouillon'));
    gardes.forEach((q, i) => { if (i < n) appliquer(q, champs('', {})); else q.etat = 'retire'; });
    for (let i = gardes.length; i < n; i++) appliquer(null, champs('', {}));
  }
  let publies = 0;
  if (c.envoyer && !passe) {
    const L = lundiDe(iso);
    const groupe = D.Q.filter(q => q.etat === 'brouillon' && q.client === pe && (q.date === iso || (q.remplace && (D.Q.find(y => y.id === q.remplace) || {}).date === iso)));
    const touches = new Set();
    for (const q of groupe) {
      const ancien = q.remplace && D.Q.find(y => y.id === q.remplace && y.etat === 'publie');
      if (ancien) { if (ancien.employe) touches.add(ancien.employe); ancien.etat = 'retire'; }
      q.etat = 'publie'; q.remplace = ''; q.publie_le = quandIso();
      if (q.employe) touches.add(q.employe);
    }
    publies = groupe.length;
    for (const e of [...touches].map(parId).filter(Boolean).sort((x, y) => x.nom.localeCompare(y.nom))) envois.push(avis(e, texteHoraire(e, L)));
  }
  const avertissements = [];
  for (const q of visibles().filter(x => x.client === pe && x.date === iso && x.employe)) {
    const e = parId(q.employe);
    const [a, b] = intervalle(q);
    if (e && !couvre(e.dispos, iso, a, b)) avertissements.push(`${e.nom} n’a pas indiqué être disponible à ce moment.`);
    if (e && congeDemande(e.id, iso)) avertissements.push(`${e.nom} a demandé un congé ce jour-là.`);
    for (const al of alertes(q)) avertissements.push(`${e.nom} : ${al.texte}`);
  }
  const g = groupesDemenagements([iso], pe).groupes.get(pe + '|' + iso) || { personne: pe, nom: p.nom, date: iso, heure: null, service: valeurDetail(p, /^service/), depart: '', arrivee: '' };
  return { ok: true, demenagement: vueDemenagement(g), avertissements: [...new Set(avertissements)], envois, publies };
}

const CLIENTS = [
  { id: 'pe_a1b2c3d4e5f6', nom: 'Marc Tremblay', service: 'Déménagement', depart: '45 rue Laurier', arrivee: '120 rue des Pins' },
  { id: 'pe_b2c3d4e5f6a1', nom: 'Karine Lefebvre', service: 'Déménagement', depart: '1200 boul. des Érables', arrivee: '33 rue du Parc' },
  { id: 'pe_c3d4e5f6a1b2', nom: 'Luc Bédard', service: 'Déménagement', depart: '88 rue Principale', arrivee: '14 rue des Lilas' },
  { id: 'pe_d4e5f6a1b2c3', nom: 'Sophie Morin', service: 'Débarras', depart: '310 ch. du Lac', arrivee: '' },
];

function paie(du, au, brouillons = false) {
  const lignes = {};
  for (const x of (brouillons ? visibles() : quarts())) {
    if (!(x.etat === 'publie' || (brouillons && x.etat === 'brouillon')) || !x.employe || x.date < du || x.date > au) continue;
    const e = D.emp.find(y => y.id === x.employe);
    const [m, s] = duree(x);
    const l = lignes[e.id] || (lignes[e.id] = { employe: e.id, nom: e.nom, poste: e.poste, taux_cents: e.taux_cents, quarts: 0, pointes: 0, sem: {} });
    l.tous = (l.tous || 0) + 1;
    l.quarts += 1; l.pointes += s === 'pointe' ? 1 : 0;
    const L = lundiDe(x.date); l.sem[L] = (l.sem[L] || 0) + m;
  }
  const total = { minutes: 0, minutes_sup: 0, brut_cents: 0 };
  const sortie = Object.values(lignes).map(l => {
    const n = Object.values(l.sem).reduce((s, m) => s + Math.min(m, 2400), 0);
    const sup = Object.values(l.sem).reduce((s, m) => s + Math.max(0, m - 2400), 0);
    const brut = Math.round(l.taux_cents * n / 60 + l.taux_cents * 1.5 * sup / 60);
    delete l.sem;
    total.minutes += n + sup; total.minutes_sup += sup; total.brut_cents += brut;
    const source = l.pointes === 0 ? 'prevu' : l.pointes === l.quarts ? 'pointe' : 'mixte';
    delete l.tous;
    return { ...l, minutes: n + sup, minutes_sup: sup, brut_cents: brut, source };
  }).sort((a, b) => a.nom.localeCompare(b.nom));
  const sources = new Set(sortie.map(l => l.source));
  total.source = sources.size > 1 || sources.has('mixte') ? 'mixte' : (sortie[0] || { source: 'prevu' }).source;
  return { du, au, employes: sortie, total };
}

const quartsDuConge = x => visibles().filter(y => y.employe === x.employe && x.du <= y.date && y.date <= x.au).map(vuePatron);

function repondrePost(chemin, c) {
  switch (chemin) {
    case '/portal/espace/demenagement/equipe': return equipeDemenagement(c);
    case '/portal/espace/employe': {
      if (!String(c.nom || '').trim()) return erreur(400, 'Écrivez le nom de l’employé.', 'refus');
      const ancien = c.id ? D.emp.find(e => e.id === c.id && e.actif) : null;
      if (c.id && !ancien) return erreur(404, 'Cet employé est introuvable.', 'introuvable');
      const chiffres = String(c.telephone || '').replace(/\D/g, '');
      if (chiffres && !(chiffres.length === 10 || (chiffres.length === 11 && chiffres[0] === '1'))) return erreur(400, 'Ce numéro de téléphone n’est pas valide.', 'refus');
      const tel = chiffres ? '+' + (chiffres.length === 10 ? '1' + chiffres : chiffres) : '';
      if (tel && actifs().some(y => y.telephone === tel && y !== ancien)) return erreur(400, 'Ce cellulaire est déjà celui d’un autre employé.', 'refus');
      const e = Object.assign(ancien || { id: id('em'), actif: true, acces: false, compte: 'aucun', invite_le: '', compte_le: '', couleur: ['bleu', 'vert', 'ambre', 'violet', 'rose', 'turquoise', 'orange', 'gris'][D.emp.length % 8], dispos: null }, {
        nom: c.nom.trim(), telephone: tel, courriel: c.courriel || '', poste: c.poste || '', taux_cents: Number(c.taux_cents) || 0,
      });
      if ('dispos' in c) e.dispos = c.dispos;
      if (!ancien) D.emp.push(e);
      return { ok: true, employe: e };
    }
    case '/portal/espace/employe/retirer': {
      const e = parId(c.id);
      if (!e) return erreur(404, 'Cet employé est introuvable.', 'introuvable');
      e.actif = false; e.acces = false;
      const auj = isoJour(horloge());
      let n = 0;
      for (const x of [...D.Q]) {
        if (x.employe !== e.id || x.date < auj || x.etat === 'retire') continue;
        if (x.etat === 'brouillon') { x.employe = ''; n++; continue; }
        if (D.Q.some(y => y.remplace === x.id && y.etat === 'brouillon')) { x.etat = 'retire'; continue; }
        x.etat = 'retire';
        D.Q.push({ ...x, id: id('qu'), employe: '', etat: 'brouillon', publie_le: '', confirme_le: '', remplace: x.id });
        n++;
      }
      return { ok: true, quarts_a_combler: n };
    }
    case '/portal/espace/employe/invitation': {
      const e = parId(c.id);
      if (!e) return erreur(404, 'Cet employé est introuvable.', 'introuvable');
      e.acces = true;
      if (e.compte === 'aucun' || e.compte === 'coupe') e.compte = e.compte_le ? 'actif' : 'invite';
      if (!e.invite_le || c.nouveau === '1' || e.compte === 'invite') e.invite_le = quandIso();
      const lien = 'https://agenceuio.ca/client/v2/employe/?demo=1#invitation=demo-invitation-employe-' + e.id.slice(3) + (c.nouveau === '1' ? '-' + (compteur++) : '');
      const texte = e.compte === 'actif'
        ? `${ENTREPRISE} : voici un lien pour choisir un nouveau mot de passe (valable 7 jours).\n${lien}`
        : `${ENTREPRISE} vous invite à créer votre compte pour voir votre horaire et demander vos congés. Ouvrez ce lien sur votre téléphone (valable 7 jours) :\n${lien}`;
      const r = envoi(e, texte);
      if (c.envoyer !== '1') r.envoi = 'aucun';
      return { ok: true, lien, expire: new Date(horloge().getTime() + 7 * 864e5).toISOString(), compte: e.compte, employe: e, ...r };
    }
    case '/portal/espace/employe/acces/couper': {
      const e = parId(c.id);
      if (!e) return erreur(404, 'Cet employé est introuvable.', 'introuvable');
      e.acces = false;
      e.compte = 'coupe';
      return { ok: true };
    }
    case '/portal/espace/quart/attribuer': {
      const x = quarts().find(y => y.id === c.id);
      if (!x) return erreur(404, 'Ce quart est introuvable.', 'introuvable');
      if (x.employe) return erreur(400, 'Ce quart a déjà un employé.', 'refus');
      const e = parId(c.employe);
      if (!e) return erreur(404, 'Cet employé est introuvable.', 'introuvable');
      if (enConge(e.id, x.date)) return erreur(400, 'Cet employé est en congé ce jour-là.', 'refus');
      const [a, b] = intervalle(x);
      const autre = chevauche(e.id, x.date, a, b, x.id);
      if (autre) return erreur(400, `Cet employé travaille déjà de ${h(autre.debut)} à ${h(autre.fin)} ce jour-là.`, 'refus');
      x.employe = e.id;
      x.confirme_le = '';
      if (x.etat === 'publie') x.publie_le = quandIso();
      const texte = `${ENTREPRISE} : le quart du ${jourCourt(x.date)}, ${h(x.debut)} à ${h(x.fin)}${x.travail ? ` (${x.travail})` : ''}, est à vous. Détails et confirmation : https://agenceuio.ca/client/v2/employe/`;
      return { ok: true, quart: vueQuart(x), envoi: x.etat === 'publie' ? avis(e, texte) : null };
    }
    case '/portal/espace/quart': {
      const ancien = c.id ? quarts().find(x => x.id === c.id) : null;
      if (c.id && !ancien) return erreur(404, 'Ce quart est introuvable.', 'introuvable');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(c.date || '')) return erreur(400, 'Choisissez une date.', 'refus');
      if (!/^\d{2}:\d{2}$/.test(c.debut || '') || !/^\d{2}:\d{2}$/.test(c.fin || '')) return erreur(400, 'Choisissez l’heure de début et de fin.', 'refus');
      const [a, b] = intervalle(c);
      const pause = Number(c.pause) || 0;
      if (b - a - pause < 15) return erreur(400, 'Le quart doit durer au moins 15 minutes, pause comprise.', 'refus');
      if (c.employe) {
        if (!parId(c.employe)) return erreur(404, 'Cet employé est introuvable.', 'introuvable');
        if (enConge(c.employe, c.date)) return erreur(400, 'Cet employé est en congé ce jour-là.', 'refus');
        const autre = chevauche(c.employe, c.date, a, b, ancien ? ancien.id : '');
        if (autre) return erreur(400, `Cet employé travaille déjà de ${h(autre.debut)} à ${h(autre.fin)} ce jour-là.`, 'refus');
      }
      const defaut = (k, v) => (k in c ? c[k] : (ancien ? ancien[k] : v));
      const champs = {
        employe: c.employe || '', date: c.date, debut: c.debut, fin: c.fin, pause, pause_payee: !!defaut('pause_payee', false),
        travail: c.travail || '', adresse: c.adresse || '', arrivee: String(defaut('arrivee', '')).slice(0, 200), camion: String(defaut('camion', '')).slice(0, 40),
        client: defaut('client', ''), note: c.note || '',
      };
      const MAT = ['employe', 'date', 'debut', 'fin', 'pause', 'pause_payee', 'travail', 'adresse', 'arrivee', 'camion', 'client'];
      const meme = (u, v) => MAT.every(k => String(u[k] ?? '') === String(v[k] ?? ''));
      let x;
      if (!ancien) {
        x = { id: id('qu'), etat: 'brouillon', publie_le: '', confirme_le: '', remplace: '', ...champs };
        D.Q.push(x);
      } else if (ancien.etat === 'publie') {
        const brouillon = D.Q.find(y => y.remplace === ancien.id && y.etat === 'brouillon');
        if (meme(ancien, champs)) {
          ancien.note = champs.note;
          if (brouillon) brouillon.etat = 'retire';
          x = ancien;
        } else if (brouillon) { Object.assign(brouillon, champs); x = brouillon; }
        else { x = { id: id('qu'), etat: 'brouillon', publie_le: '', confirme_le: '', remplace: ancien.id, ...champs }; D.Q.push(x); }
      } else {
        const original = ancien.remplace && D.Q.find(y => y.id === ancien.remplace && y.etat === 'publie');
        Object.assign(ancien, champs);
        if (original && meme(original, ancien)) { original.note = champs.note; ancien.etat = 'retire'; x = original; }
        else x = ancien;
      }
      const e = c.employe ? parId(c.employe) : null;
      const avert = e && !couvre(e.dispos, c.date, a, b) ? [`${e.nom} n’a pas indiqué être disponible à ce moment.`] : [];
      return { ok: true, quart: vuePatron(x), avertissements: avert };
    }
    case '/portal/espace/quart/retirer': {
      const x = quarts().find(y => y.id === c.id);
      if (!x) return erreur(404, 'Ce quart est introuvable.', 'introuvable');
      if (c.modification) {
        if (!x.remplace) return erreur(400, 'Ce quart n’a pas de modification en attente.', 'refus');
        x.etat = 'retire';
        return { ok: true, prevenir: null };
      }
      const original = x.remplace && D.Q.find(y => y.id === x.remplace && y.etat === 'publie');
      const publie = x.etat === 'publie' || !!original;
      const cible = original || x;
      const e = publie && cible.employe ? parId(cible.employe) : null;
      x.etat = 'retire';
      if (original) original.etat = 'retire';
      const texte = e ? `${ENTREPRISE} : votre quart du ${jourCourt(cible.date)}, ${h(cible.debut)} à ${h(cible.fin)}, est annulé.` : '';
      return { ok: true, prevenir: e ? avis(e, texte) : null };
    }
    case '/portal/espace/quarts/copier': {
      const de = lundiDe(c.de), vers = lundiDe(c.vers);
      const ecart = Math.round((Date.parse(vers) - Date.parse(de)) / 864e5);
      let copies = 0, sautes = 0, deja = 0;
      for (const x of visibles().filter(y => y.date >= de && y.date <= plusJours(de, 6))) {
        const iso = plusJours(x.date, ecart);
        const [a, b] = intervalle(x);
        const eid = parId(x.employe) ? x.employe : '';
        if (quarts().some(y => y.employe === eid && y.date === iso && y.debut === x.debut && y.fin === x.fin && y.travail === x.travail)) { deja++; continue; }
        if (eid && (enConge(eid, iso) || chevauche(eid, iso, a, b))) { sautes++; continue; }
        D.Q.push({ ...x, id: id('qu'), employe: eid, date: iso, etat: 'brouillon', publie_le: '', confirme_le: '', remplace: '' });
        copies++;
      }
      return { ok: true, copies, sautes, deja };
    }
    case '/portal/espace/quarts/publier': {
      const L = lundiDe(c.semaine);
      const isos = Array.from({ length: 7 }, (_, i) => plusJours(L, i));
      const a = quarts().filter(x => isos.includes(x.date) && x.etat === 'brouillon');
      if (!a.length) return erreur(400, 'Aucun changement à envoyer pour cette semaine.', 'refus');
      const touches = new Set();
      for (const x of a) {
        const ancien = x.remplace && D.Q.find(y => y.id === x.remplace && y.etat === 'publie');
        if (ancien) { if (ancien.employe) touches.add(ancien.employe); ancien.etat = 'retire'; }
        x.etat = 'publie'; x.remplace = ''; x.publie_le = quandIso();
        if (x.employe) touches.add(x.employe);
      }
      const envois = [...touches].map(parId).filter(Boolean).sort((x, y) => x.nom.localeCompare(y.nom)).map(e => avis(e, texteHoraire(e, L)));
      return { ok: true, publies: a.length, a_combler: a.filter(x => !x.employe).length, envois };
    }
    case '/portal/espace/quarts/a-combler': {
      let n = 0;
      for (const i of c.ids || []) {
        const x = quarts().find(y => y.id === i);
        if (!x || !x.employe) continue;
        if (x.etat === 'brouillon') x.employe = '';
        else { x.etat = 'retire'; D.Q.push({ ...x, id: id('qu'), employe: '', etat: 'brouillon', publie_le: '', confirme_le: '', remplace: x.id }); }
        n++;
      }
      return { ok: true, a_combler: n };
    }
    case '/portal/espace/conge/decider': {
      const x = D.C.find(y => y.id === c.id);
      if (!x) return erreur(404, 'Cette demande de congé est introuvable.', 'introuvable');
      x.etat = c.decision;
      const e = parId(x.employe);
      const texte = `${ENTREPRISE} : votre congé est ${c.decision === 'accepte' ? 'accepté' : 'refusé'}.`;
      return { ok: true, avis: e ? avis(e, texte) : null, quarts_a_revoir: c.decision === 'accepte' ? quartsDuConge(x) : [] };
    }
    case '/portal/espace/conge/ajouter': {
      const e = parId(c.employe);
      if (!e) return erreur(404, 'Cet employé est introuvable.', 'introuvable');
      if (!c.du || (c.au || c.du) < c.du) return erreur(400, 'Choisissez des dates valides, 60 jours au plus.', 'refus');
      const x = { id: id('co'), employe: e.id, du: c.du, au: c.au || c.du, motif: c.motif || '', etat: 'accepte', quand: quandIso() };
      D.C.push(x);
      return { ok: true, conge: x, quarts_a_revoir: quartsDuConge(x), avis: avis(e, `${ENTREPRISE} : votre congé est accepté.`) };
    }
    case '/portal/espace/conge/annuler': {
      const x = D.C.find(y => y.id === c.id && y.etat === 'accepte');
      if (!x) return erreur(404, 'Ce congé est introuvable.', 'introuvable');
      x.etat = 'retire';
      const e = parId(x.employe);
      return { ok: true, avis: e ? avis(e, `${ENTREPRISE} : votre congé est annulé.`) : null };
    }
    default: return erreur(404, 'Introuvable.', 'introuvable');
  }
}

// ─── Espace employé (Olivier Roy, ou l'employé dont la démo a ouvert le lien) ───
export const EMPLOYE_DEMO = 'em_b2';
const MOTS_FACILES = ['12345678', '123456789', '87654321', '11111111', '00000000', 'abcd1234', 'abcdefgh', 'password', 'motdepasse', 'azertyui', 'qwertyui', 'bonjour1', 'soleil12', 'iloveyou'];
function problemeMdp(mdp, tel) {
  mdp = String(mdp || '');
  if (mdp.length < 8) return 'Le mot de passe doit avoir au moins 8 caractères.';
  if (new Set(mdp).size < 4) return 'Ce mot de passe est trop simple : mélangez plus de caractères.';
  if (MOTS_FACILES.some(m => mdp.toLowerCase().includes(m))) return 'Ce mot de passe est trop facile à deviner.';
  const ch = String(tel || '').replace(/\D/g, '').slice(-7);
  if (ch.length === 7 && mdp.replace(/\D/g, '').includes(ch)) return 'Le mot de passe ne doit pas contenir votre numéro de cellulaire.';
  return '';
}
function versTel(t) {
  const c = String(t || '').replace(/\D/g, '');
  if (!c) return '';
  if (c.length === 10) return '+1' + c;
  if (c.length === 11 && c[0] === '1') return '+' + c;
  return null;
}
const courrielConfirme = e => !!e.courriel && e.courriel_ok === e.courriel;
const profilDe = e => ({ nom: e.nom, telephone: e.telephone, courriel: e.courriel || '', poste: e.poste, couleur: e.couleur, photo: e.photo || '', courriel_confirme: courrielConfirme(e) });
// Codes par courriel : en démonstration, le code est toujours 123456 (l'app le dit)
const CODE_DEMO = '123456';
const masque = a => { const [l, d] = String(a || '').split('@'); return l && d ? `${l[0]}•••@${d}` : ''; };
const codeEnvoye = a => ({ ok: true, etape: 'code', courriel: masque(a), renvoyer_dans: 60 });
const codeFaux = () => erreur(400, 'Ce code n’est pas le bon. Vérifiez le dernier courriel reçu.', 'code_faux');
const courrielValide = a => /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(a);
function avecQui(q) {
  const [a, b] = intervalle(q);
  return [...new Set(quarts().filter(x => x.id !== q.id && x.etat === 'publie' && x.employe && x.employe !== q.employe && x.date === q.date && (() => { const [c, d] = intervalle(x); return c < b && a < d; })())
    .map(x => (parId(x.employe) || { nom: '' }).nom.split(' ')[0]).filter(Boolean))].sort();
}
function aCombler(e) {
  const t = horloge().getTime();
  const fin = plusJours(isoJour(horloge()), 35);
  return quarts().filter(q => {
    if (q.etat !== 'publie' || q.employe || q.date > fin) return false;
    const [a0] = intervalle(q);
    const [an, mo, jo] = q.date.split('-').map(Number);
    if (new Date(an, mo - 1, jo).getTime() + a0 * 60000 <= t) return false;
    const [a, b] = intervalle(q);
    return !enConge(e.id, q.date) && !congeDemande(e.id, q.date) && !chevauche(e.id, q.date, a, b);
  }).map(q => ({ ...vueQuart(q), interesse: D.I.some(i => i.quart === q.id && i.employe === e.id && i.etat === 'oui') }))
    .sort((x, y) => (x.date + x.debut < y.date + y.debut ? -1 : 1));
}
function session(e) {
  return { ok: true, jeton: 'demo', expire: new Date(horloge().getTime() + 90 * 864e5).toISOString(), entreprise: ENTREPRISE, client: 'demo',
    employe: { id: e.id, nom: e.nom, poste: e.poste, couleur: e.couleur, dispos: e.dispos, photo: e.photo || '' }, profil: profilDe(e) };
}
function invite(c) {
  const m = /^demo-invitation-employe-([0-9a-z]{2,12})/.exec(String(c.invitation || ''));
  const e = m ? parId('em_' + m[1]) : null;
  return e && !(D.utilisees || []).includes(c.invitation) ? e : null;
}

export function repondreEmploye(methode, chemin, corps) {
  if (!D) initialiser();
  const c = corps || {};
  if (chemin === '/portal/employe/invitation') {
    const x = invite(c);
    if (!x) return erreur(401, 'Ce lien a déjà servi ou a été remplacé. Connectez-vous avec votre mot de passe, ou demandez un nouveau lien à votre employeur.', 'invitation');
    return { ok: true, entreprise: ENTREPRISE, client: 'demo', compte: x.compte === 'actif', profil: profilDe(x) };
  }
  if (chemin === '/portal/employe/compte') {
    const x = invite(c);
    if (!x) return erreur(401, 'Ce lien a déjà servi ou a été remplacé. Connectez-vous avec votre mot de passe, ou demandez un nouveau lien à votre employeur.', 'invitation');
    const nouveau = x.compte !== 'actif';
    if (nouveau) {
      const tel = versTel(c.telephone);
      if (tel === null) return erreur(400, 'Ce numéro de cellulaire n’est pas valide.', 'refus');
      const courriel = String(c.courriel || '').trim().toLowerCase();
      if (!courriel) return erreur(400, 'Écrivez votre courriel : il sert à confirmer votre compte et à le retrouver si vous oubliez votre mot de passe.', 'refus');
      if (!courrielValide(courriel)) return erreur(400, 'Ce courriel n’est pas valide.', 'refus');
      const p = problemeMdp(c.mot_de_passe, tel);
      if (p) return erreur(400, p, 'refus');
      const code = String(c.code || '').replace(/\D/g, '');
      if (!code) return codeEnvoye(courriel);
      if (code !== CODE_DEMO) return codeFaux();
      Object.assign(x, { nom: String(c.nom || '').trim() || x.nom, telephone: tel, courriel, courriel_ok: courriel });
    } else {
      const p = problemeMdp(c.mot_de_passe, x.telephone);
      if (p) return erreur(400, p, 'refus');
    }
    x.mdp = c.mot_de_passe;
    x.compte = 'actif';
    x.acces = true;
    x.compte_le = quandIso();
    (D.utilisees ||= []).push(c.invitation);
    D.moi = x.id;
    return session(x);
  }
  if (chemin === '/portal/employe/connexion') {
    const brut = String(c.identifiant || '').trim();
    if (!brut || !c.mot_de_passe) return erreur(400, 'Écrivez votre courriel ou votre cellulaire, et votre mot de passe.', 'champs');
    const tel = brut.includes('@') ? '' : versTel(brut);
    const x = actifs().find(y => y.compte === 'actif' && ((tel && y.telephone === tel) || (brut.includes('@') && y.courriel === brut.toLowerCase())));
    const bon = x && (x.mdp ? x.mdp === c.mot_de_passe : String(c.mot_de_passe).length >= 8);
    if (!bon) return erreur(401, 'Courriel, cellulaire ou mot de passe incorrect.', 'identifiants');
    D.moi = x.id;
    return session(x);
  }
  if (chemin === '/portal/employe/oubli') {
    const a = String(c.courriel || '').trim().toLowerCase();
    if (!courrielValide(a)) return erreur(400, 'Écrivez le courriel de votre compte.', 'champs');
    return codeEnvoye(a);
  }
  if (chemin === '/portal/employe/oubli/code') {
    const a = String(c.courriel || '').trim().toLowerCase();
    const x = actifs().find(y => y.compte === 'actif' && courrielConfirme(y) && y.courriel === a);
    if (String(c.code || '').replace(/\D/g, '') !== CODE_DEMO || !x) return codeFaux();
    if (!c.mot_de_passe) return { ok: true, etape: 'mot_de_passe' };
    const p = problemeMdp(c.mot_de_passe, x.telephone);
    if (p) return erreur(400, p, 'refus');
    x.mdp = c.mot_de_passe;
    D.moi = x.id;
    return session(x);
  }
  const e = parId(D.moi || EMPLOYE_DEMO);
  if (!e) return erreur(401, 'Votre accès a été retiré ou a expiré. Demandez un nouveau lien à votre employeur.', 'jeton');
  if (chemin === '/portal/employe/photo') {
    const photo = String(c.photo || '');
    if (photo && !photo.startsWith('data:image/jpeg;base64,')) return erreur(400, 'Envoyez une photo en JPEG.', 'refus');
    if (photo.length > 45100) return erreur(400, 'Cette photo est trop lourde. Essayez-en une autre.', 'refus');
    e.photo = photo;
    return { ok: true, profil: profilDe(e) };
  }
  if (chemin === '/portal/employe/courriel/confirmer') {
    if (!e.courriel) return erreur(400, 'Ajoutez d’abord votre courriel dans vos coordonnées.', 'refus');
    if (!c.code) return codeEnvoye(e.courriel);
    if (String(c.code).replace(/\D/g, '') !== CODE_DEMO) return codeFaux();
    e.courriel_ok = e.courriel;
    return { ok: true, profil: profilDe(e) };
  }
  if (methode === 'GET' && chemin === '/portal/employe/moi') {
    const auj = isoJour(horloge());
    const siens = quarts().filter(q => q.employe === e.id && q.etat === 'publie' && q.date >= plusJours(auj, -7) && q.date <= plusJours(auj, 35)).map(q => ({ ...vueQuart(q), avec: avecQui(q) })).sort((a, b) => (a.date + a.debut < b.date + b.debut ? -1 : 1));
    const L = lundiDe(auj);
    return {
      employe: { id: e.id, nom: e.nom, poste: e.poste, couleur: e.couleur, dispos: e.dispos, photo: e.photo || '' }, entreprise: ENTREPRISE, client: 'demo', profil: profilDe(e),
      quarts: siens, a_combler: aCombler(e),
      conges: D.C.filter(x => x.employe === e.id && x.etat !== 'retire'),
      minutes_semaine: siens.filter(q => q.date >= L && q.date <= plusJours(L, 6)).reduce((s, q) => s + q.minutes, 0), lu_le: quandIso(),
    };
  }
  if (chemin === '/portal/employe/notifications') {
    return { actif: !!e.notif, cle: 'demo', appareils: e.notif ? ['demo-cet-appareil'] : [], max: 3, courriel: !!e.courriel };
  }
  if (chemin === '/portal/employe/notifications/activer') { e.notif = true; return { ok: true, actif: true }; }
  if (chemin === '/portal/employe/notifications/desactiver') { e.notif = false; return { ok: true, actif: false }; }
  const q = quarts().find(x => x.id === (c.id || c.quart) && x.employe === e.id && x.etat === 'publie');
  switch (chemin) {
    case '/portal/employe/quart/confirmer':
      if (!q) return erreur(400, 'Ce quart n’est plus à votre horaire.', 'refus');
      q.confirme_le = q.confirme_le || quandIso();
      return { ok: true, quart: vueQuart(q) };
    case '/portal/employe/pointer': {
      if (!q) return erreur(400, 'Ce quart n’est plus à votre horaire.', 'refus');
      const p = D.P[q.id] || (D.P[q.id] = { entree: '', sortie: '' });
      if (c.sens === 'entree' && p.entree) return erreur(400, 'Votre arrivée est déjà notée.', 'refus');
      if (c.sens === 'sortie' && !p.entree) return erreur(400, 'Notez d’abord votre arrivée.', 'refus');
      p[c.sens] = quandIso();
      return { ok: true, quart: vueQuart(q) };
    }
    case '/portal/employe/dispos': e.dispos = c.dispos || {}; return { ok: true, dispos: e.dispos };
    case '/portal/employe/conge': {
      if (!c.du) return erreur(400, 'Choisissez une date.', 'refus');
      if ((c.au || c.du) < c.du || c.du < isoJour(horloge())) return erreur(400, 'Choisissez des dates à venir, 60 jours au plus.', 'refus');
      const x = { id: id('co'), employe: e.id, du: c.du, au: c.au || c.du, motif: c.motif || '', etat: 'demande', quand: quandIso() };
      D.C.push(x);
      return { ok: true, conge: x };
    }
    case '/portal/employe/conge/retirer': {
      const x = D.C.find(y => y.id === c.id && y.employe === e.id && y.etat === 'demande');
      if (!x) return erreur(400, 'Cette demande ne peut plus être retirée.', 'refus');
      x.etat = 'retire';
      return { ok: true };
    }
    case '/portal/employe/profil': {
      const tel = versTel(c.telephone);
      if (tel === null) return erreur(400, 'Ce numéro de cellulaire n’est pas valide.', 'refus');
      const courriel = String(c.courriel || '').trim().toLowerCase();
      if (!tel && !courriel) return erreur(400, 'Écrivez votre cellulaire ou votre courriel : il servira à vous connecter.', 'refus');
      if (tel && actifs().some(y => y !== e && y.telephone === tel)) return erreur(400, 'Ce cellulaire est déjà celui d’un autre employé.', 'refus');
      if (courriel && !courrielValide(courriel)) return erreur(400, 'Ce courriel n’est pas valide.', 'refus');
      if (!courriel && courrielConfirme(e)) return erreur(400, 'Gardez un courriel : il sert à retrouver votre compte si vous oubliez votre mot de passe.', 'refus');
      if (courriel && courriel !== e.courriel) {
        if (!c.code) return codeEnvoye(courriel);
        if (String(c.code).replace(/\D/g, '') !== CODE_DEMO) return codeFaux();
        e.courriel_ok = courriel;
      }
      Object.assign(e, { nom: String(c.nom || '').trim() || e.nom, telephone: tel, courriel });
      return { ok: true, profil: profilDe(e) };
    }
    case '/portal/employe/mot-de-passe': {
      const p = problemeMdp(c.nouveau, e.telephone);
      if (p) return erreur(400, p, 'refus');
      if (e.mdp && e.mdp !== c.actuel) return erreur(400, 'Le mot de passe actuel n’est pas le bon.', 'refus');
      e.mdp = c.nouveau;
      return { ok: true, jeton: 'demo', expire: new Date(horloge().getTime() + 90 * 864e5).toISOString() };
    }
    case '/portal/employe/interet': {
      const x = quarts().find(y => y.id === c.quart && y.etat === 'publie' && !y.employe);
      if (!x) return erreur(400, 'Ce quart n’est plus à combler.', 'refus');
      const oui = c.oui !== false;
      if (oui && (enConge(e.id, x.date) || congeDemande(e.id, x.date))) return erreur(400, enConge(e.id, x.date) ? 'Vous êtes en congé ce jour-là.' : 'Vous avez demandé congé ce jour-là.', 'refus');
      D.I = D.I.filter(i => !(i.quart === x.id && i.employe === e.id));
      D.I.push({ quart: x.id, employe: e.id, etat: oui ? 'oui' : 'non', quand: quandIso() });
      return { ok: true, interesse: oui };
    }
    default: return erreur(404, 'Introuvable.', 'introuvable');
  }
}
