// Démonstration des employés (aucune requête) : les mêmes formes JSON que employes.py du serveur,
// avec une petite équipe de déménageurs fictive. Partagé par l'espace client (?demo=1) et
// l'espace employé (employe/?demo=1), chacun avec sa propre copie en mémoire.
const NOMS = [
  ['em_a1', 'Samuel Gagnon', 'Chef d’équipe', 2600, 'bleu', '+18195550111'],
  ['em_b2', 'Olivier Roy', 'Déménageur', 2200, 'vert', '+18195550122'],
  ['em_c3', 'Félix Bouchard', 'Déménageur', 2200, 'ambre', '+18195550133'],
  ['em_d4', 'Maxime Côté', 'Chauffeur', 2400, 'violet', '+18195550144'],
  ['em_e5', 'Jérémie Pelletier', 'Déménageur', 2000, 'rose', '+18195550155'],
];
const SEMAINE = { 0: ['07:00-18:00'], 1: ['07:00-18:00'], 2: ['07:00-18:00'], 3: ['07:00-18:00'], 4: ['07:00-18:00'] };

const ENTREPRISE = 'Déménagements Exemple';
let D = null;
let horloge = () => new Date(Date.parse('2026-12-07T10:05:00-05:00'));

const pad = n => String(n).padStart(2, '0');
export const isoJour = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function plusJours(iso, n) {
  const [a, m, j] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1, j + n));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
export function lundiDe(iso) {
  const [a, m, j] = iso.split('-').map(Number);
  const js = new Date(Date.UTC(a, m - 1, j)).getUTCDay();
  return plusJours(iso, -((js + 6) % 7));
}
const jourSem = iso => { const [a, m, j] = iso.split('-').map(Number); return (new Date(Date.UTC(a, m - 1, j)).getUTCDay() + 6) % 7; };
const minutes = h => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const intervalle = q => { const a = minutes(q.debut), b = minutes(q.fin); return [a, b > a ? b : b + 1440]; };
const JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juill.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const JOURS_C = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
function titreJour(iso) {
  const [a, m, j] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1, j));
  const t = JOURS[d.getUTCDay()];
  return `${t[0].toUpperCase()}${t.slice(1)} ${j === 1 ? '1er' : j} ${MOIS[m - 1]}`;
}
const jourCourt = iso => { const [, m, j] = iso.split('-').map(Number); return `${JOURS_C[jourSem(iso)]} ${j} ${MOIS_C[m - 1]}`; };
const heureTexte = h => `${Number(h.slice(0, 2))} h${h.slice(3) === '00' ? '' : ' ' + h.slice(3)}`;
let compteur = 100;
const id = p => `${p}_${(compteur++).toString(16).padStart(10, '0')}`;
const erreur = (statut, error, code) => ({ __erreur: true, statut, error, code });
const quandIso = () => { const d = horloge(); return `${isoJour(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };

export function initialiser(h) {
  if (h) horloge = h;
  const auj = isoJour(horloge());
  const L = lundiDe(auj);
  const emp = NOMS.map(([i, nom, poste, taux, couleur, tel], k) => ({
    id: i, nom, poste, taux_cents: taux, couleur, telephone: tel, courriel: '', actif: true,
    acces: k < 4, dispos: k === 4 ? { 4: ['12:00-20:00'], 5: ['07:00-18:00'], 6: ['07:00-18:00'] } : k === 3 ? { ...SEMAINE, 5: ['08:00-16:00'] } : { ...SEMAINE },
  }));
  const Q = [];
  const ajout = (j, e, debut, fin, travail, adresse, etat = 'publie', confirme = true, pause = 30) => Q.push({
    id: id('qu'), employe: e, date: plusJours(L, j), debut, fin, pause, travail, adresse, note: '', etat,
    publie_le: etat === 'publie' ? plusJours(L, -3) + 'T15:00:00' : '', confirme_le: confirme && etat === 'publie' ? plusJours(L, -2) + 'T08:12:00' : '',
  });
  // Semaine passée (pour la paie)
  for (let j = -7; j < -2; j++) for (const e of ['em_a1', 'em_b2', 'em_c3', 'em_d4']) ajout(j, e, '08:00', j === -3 && e === 'em_a1' ? '19:00' : '16:30', 'Déménagements', '', 'publie', true);
  ajout(-3, 'em_e5', '12:00', '20:00', 'Débarras garage', '', 'publie', true);
  // Cette semaine
  ajout(0, 'em_a1', '08:00', '16:00', 'Déménagement Tremblay', '45 rue Laurier', 'publie', true);
  ajout(0, 'em_b2', '08:00', '16:00', 'Déménagement Tremblay', '45 rue Laurier', 'publie', true);
  ajout(0, 'em_d4', '08:00', '16:00', 'Déménagement Tremblay', '45 rue Laurier', 'publie', true);
  ajout(1, 'em_a1', '07:30', '15:30', 'Déménagement Lefebvre', '1200 boul. des Érables', 'publie', true);
  ajout(1, 'em_c3', '07:30', '15:30', 'Déménagement Lefebvre', '1200 boul. des Érables', 'publie', false);
  ajout(2, 'em_b2', '09:00', '13:00', 'Petite livraison', '', 'publie', true, 0);
  ajout(3, 'em_a1', '08:00', '17:00', 'Déménagement Bédard', '88 rue Principale', 'publie', true);
  ajout(3, 'em_b2', '08:00', '17:00', 'Déménagement Bédard', '88 rue Principale', 'publie', false);
  ajout(3, 'em_d4', '08:00', '17:00', 'Déménagement Bédard', '88 rue Principale', 'publie', true);
  ajout(4, 'em_c3', '13:00', '18:00', 'Désencombrement', '', 'brouillon', false);
  ajout(4, 'em_e5', '13:00', '18:00', 'Désencombrement', '', 'brouillon', false);
  ajout(5, '', '08:00', '14:00', 'Déménagement Morin', '310 ch. du Lac', 'brouillon', false);
  const P = {};
  for (const q of Q) if (q.date < auj && q.etat === 'publie') {
    const [a, b] = intervalle(q);
    const decal = (q.id.charCodeAt(q.id.length - 1) % 3) * 5;
    P[q.id] = { entree: `${q.date}T${pad(Math.floor((a + decal) / 60))}:${pad((a + decal) % 60)}:00`, sortie: `${q.date}T${pad(Math.floor((b + decal) / 60) % 24)}:${pad((b + decal) % 60)}:00` };
  }
  D = {
    emp, Q, P, C: [
      { id: 'co_0000000001', employe: 'em_c3', du: plusJours(L, 5), au: plusJours(L, 6), motif: 'Mariage de ma sœur', etat: 'demande', quand: plusJours(L, -1) + 'T19:40:00' },
      { id: 'co_0000000002', employe: 'em_e5', du: plusJours(L, 9), au: plusJours(L, 9), motif: 'Examen', etat: 'accepte', quand: plusJours(L, -5) + 'T10:00:00' },
    ],
  };
}

const actifs = () => D.emp.filter(e => e.actif);
const parId = i => actifs().find(e => e.id === i);
const enConge = (eid, iso) => D.C.some(c => c.employe === eid && c.etat === 'accepte' && c.du <= iso && iso <= c.au);
function couvre(dispos, iso, a = null, b = null) {
  if (!dispos) return true;
  const plages = dispos[jourSem(iso)] || [];
  if (!plages.length) return false;
  if (a === null) return true;
  return plages.some(p => minutes(p.slice(0, 5)) <= a && Math.min(b, 1440) <= (p.slice(6) === '24:00' ? 1440 : minutes(p.slice(6))));
}
function chevauche(eid, iso, a, b, sauf = '') {
  return D.Q.find(q => {
    if (q.employe !== eid || q.id === sauf || q.etat === 'retire') return false;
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
    if (m > 0) return [Math.max(0, m - (q.pause || 0)), 'pointe'];
  }
  const [a, b] = intervalle(q);
  return [Math.max(0, b - a - (q.pause || 0)), 'prevu'];
}
function vueQuart(q) {
  const [m, s] = duree(q);
  const [, b] = intervalle(q);
  const p = D.P[q.id] || {};
  return { ...q, nuit: b > 1440, minutes: m, source: s, entree: p.entree || '', sortie: p.sortie || '' };
}
const quarts = () => D.Q.filter(q => q.etat !== 'retire');
function journee(iso, besoin = 0, a = null, b = null) {
  const du = quarts().filter(q => q.date === iso);
  const places = [], libres = [], indispos = [];
  for (const e of [...actifs()].sort((x, y) => x.nom.localeCompare(y.nom))) {
    if (enConge(e.id, iso)) indispos.push({ id: e.id, nom: e.nom, raison: 'conge' });
    else if (a !== null) {
      if (chevauche(e.id, iso, a, b)) places.push({ id: e.id, nom: e.nom });
      else if (couvre(e.dispos, iso, a, b)) libres.push({ id: e.id, nom: e.nom, poste: e.poste, precise: !!e.dispos });
      else indispos.push({ id: e.id, nom: e.nom, raison: 'dispos' });
    } else if (du.some(q => q.employe === e.id)) places.push({ id: e.id, nom: e.nom });
    else if (couvre(e.dispos, iso)) libres.push({ id: e.id, nom: e.nom, poste: e.poste, precise: !!e.dispos });
    else indispos.push({ id: e.id, nom: e.nom, raison: 'dispos' });
  }
  const r = { date: iso, titre: titreJour(iso), equipe: actifs().length, places, libres, indisponibles: indispos, a_combler: du.filter(q => !q.employe).length, quarts: du.length };
  if (besoin) Object.assign(r, { besoin, possible: libres.length >= besoin, manque: Math.max(0, besoin - libres.length) });
  return r;
}
function texteHoraire(e, L) {
  const isos = Array.from({ length: 7 }, (_, i) => plusJours(L, i));
  const siens = quarts().filter(q => q.employe === e.id && isos.includes(q.date) && q.etat === 'publie').sort((x, y) => (x.date + x.debut < y.date + y.debut ? -1 : 1));
  const l = [`${ENTREPRISE} - votre horaire, semaine du ${jourCourt(L)} :`];
  for (const q of siens) l.push(`${jourCourt(q.date)} : ${heureTexte(q.debut)} à ${heureTexte(q.fin)}${q.travail ? ` (${q.travail})` : ''}`);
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
      const sem = quarts().filter(x => isos.includes(x.date)).map(vueQuart).sort((a, b) => (a.date + a.debut < b.date + b.debut ? -1 : 1));
      const min = {};
      for (const x of sem) if (x.employe) min[x.employe] = (min[x.employe] || 0) + x.minutes;
      return {
        semaine: L, jours: isos.map(i => journee(i)), quarts: sem, a_publier: sem.filter(x => x.etat === 'brouillon').length,
        employes: [...actifs()].sort((a, b) => a.nom.localeCompare(b.nom)).map(e => ({ ...e, minutes_semaine: min[e.id] || 0 })),
        conges: D.C.filter(c => c.etat === 'demande' || (c.etat !== 'retire' && c.au >= L && c.du <= isos[6])), textos: false,
        lien_app: 'https://agenceuio.ca/client/v2/employe/',
      };
    }
    if (chemin === '/portal/espace/employes/journee') {
      const iso = q.get('date');
      if (!iso) return erreur(400, 'Choisissez une date.', 'refus');
      const besoin = Number(q.get('besoin')) || 0;
      if (q.get('debut') && q.get('fin')) { const [a, b] = intervalle({ debut: q.get('debut'), fin: q.get('fin') }); return journee(iso, besoin, a, b); }
      return journee(iso, besoin);
    }
    if (chemin === '/portal/espace/employes/paie') {
      const du = q.get('du'), au = q.get('au');
      const lignes = {};
      for (const x of quarts()) {
        if (x.etat !== 'publie' || !x.employe || x.date < du || x.date > au) continue;
        const e = D.emp.find(y => y.id === x.employe);
        const [m, s] = duree(x);
        const l = lignes[e.id] || (lignes[e.id] = { employe: e.id, nom: e.nom, poste: e.poste, taux_cents: e.taux_cents, quarts: 0, pointes: 0, sem: {} });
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
        return { ...l, minutes: n + sup, minutes_sup: sup, brut_cents: brut };
      }).sort((a, b) => a.nom.localeCompare(b.nom));
      return { du, au, employes: sortie, total };
    }
    return erreur(404, 'Introuvable.', 'introuvable');
  }
  const c = corps || {};
  switch (chemin) {
    case '/portal/espace/employe': {
      if (!String(c.nom || '').trim()) return erreur(400, 'Écrivez le nom de l’employé.', 'refus');
      const ancien = c.id ? D.emp.find(e => e.id === c.id && e.actif) : null;
      if (c.id && !ancien) return erreur(404, 'Cet employé est introuvable.', 'introuvable');
      const chiffres = String(c.telephone || '').replace(/\D/g, '');
      if (chiffres && !(chiffres.length === 10 || (chiffres.length === 11 && chiffres[0] === '1'))) return erreur(400, 'Ce numéro de téléphone n’est pas valide.', 'refus');
      const tel = chiffres ? '+' + (chiffres.length === 10 ? '1' + chiffres : chiffres) : '';
      const e = Object.assign(ancien || { id: id('em'), actif: true, acces: false, couleur: ['bleu', 'vert', 'ambre', 'violet', 'rose', 'turquoise', 'orange', 'gris'][D.emp.length % 8], dispos: null }, {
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
      for (const x of D.Q) if (x.employe === e.id && x.date >= auj && x.etat !== 'retire') { x.etat = 'retire'; n++; }
      return { ok: true, quarts_retires: n };
    }
    case '/portal/espace/employe/invitation': {
      const e = parId(c.id);
      if (!e) return erreur(404, 'Cet employé est introuvable.', 'introuvable');
      e.acces = true;
      const lien = 'https://agenceuio.ca/client/v2/employe/#invitation=demo';
      const texte = `${ENTREPRISE} : voici votre accès à l'horaire. Ouvrez ce lien sur votre téléphone, puis ajoutez l'app à l'écran d'accueil.\n${lien}`;
      return { ok: true, lien, expire: new Date(horloge().getTime() + 7 * 864e5).toISOString(), ...envoi(e, texte) };
    }
    case '/portal/espace/employe/acces/couper': {
      const e = parId(c.id);
      if (!e) return erreur(404, 'Cet employé est introuvable.', 'introuvable');
      e.acces = false;
      return { ok: true };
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
        if (autre) return erreur(400, `Cet employé travaille déjà de ${heureTexte(autre.debut)} à ${heureTexte(autre.fin)} ce jour-là.`, 'refus');
      }
      const champs = { employe: c.employe || '', date: c.date, debut: c.debut, fin: c.fin, pause, travail: c.travail || '', adresse: c.adresse || '', note: c.note || '' };
      const change = !ancien || ['employe', 'date', 'debut', 'fin', 'pause', 'travail', 'adresse'].some(k => String(ancien[k]) !== String(champs[k]));
      const x = ancien || { id: id('qu'), publie_le: '', confirme_le: '' };
      Object.assign(x, champs, { etat: change ? 'brouillon' : x.etat, confirme_le: change ? '' : x.confirme_le });
      if (!ancien) D.Q.push(x);
      const e = c.employe ? parId(c.employe) : null;
      const avert = e && !couvre(e.dispos, c.date, a, b) ? [`${e.nom} n’a pas indiqué être disponible à ce moment.`] : [];
      return { ok: true, quart: vueQuart(x), avertissements: avert };
    }
    case '/portal/espace/quart/retirer': {
      const x = quarts().find(y => y.id === c.id);
      if (!x) return erreur(404, 'Ce quart est introuvable.', 'introuvable');
      const publie = x.etat === 'publie';
      x.etat = 'retire';
      const e = publie && x.employe ? parId(x.employe) : null;
      const texte = e ? `${ENTREPRISE} : votre quart du ${jourCourt(x.date)}, ${heureTexte(x.debut)} à ${heureTexte(x.fin)}, est annulé.` : '';
      return { ok: true, prevenir: e ? { texte, sms_url: `sms:${e.telephone}?&body=${encodeURIComponent(texte)}` } : null };
    }
    case '/portal/espace/quarts/copier': {
      const de = lundiDe(c.de), vers = lundiDe(c.vers);
      const ecart = Math.round((Date.parse(vers) - Date.parse(de)) / 864e5);
      let copies = 0, sautes = 0;
      for (const x of quarts().filter(y => y.date >= de && y.date <= plusJours(de, 6))) {
        const iso = plusJours(x.date, ecart);
        const [a, b] = intervalle(x);
        const eid = parId(x.employe) ? x.employe : '';
        if (eid && (enConge(eid, iso) || chevauche(eid, iso, a, b))) { sautes++; continue; }
        D.Q.push({ ...x, id: id('qu'), employe: eid, date: iso, etat: 'brouillon', publie_le: '', confirme_le: '' });
        copies++;
      }
      return { ok: true, copies, sautes };
    }
    case '/portal/espace/quarts/publier': {
      const L = lundiDe(c.semaine);
      const isos = Array.from({ length: 7 }, (_, i) => plusJours(L, i));
      const a = quarts().filter(x => isos.includes(x.date) && x.etat === 'brouillon');
      if (!a.length) return erreur(400, 'Aucun changement à envoyer pour cette semaine.', 'refus');
      const touches = new Set();
      for (const x of a) { x.etat = 'publie'; x.publie_le = quandIso(); if (x.employe) touches.add(x.employe); }
      const envois = [...touches].map(parId).filter(Boolean).sort((x, y) => x.nom.localeCompare(y.nom)).map(e => envoi(e, texteHoraire(e, L)));
      return { ok: true, publies: a.length, a_combler: a.filter(x => !x.employe).length, envois };
    }
    case '/portal/espace/conge/decider': {
      const x = D.C.find(y => y.id === c.id);
      if (!x) return erreur(404, 'Cette demande de congé est introuvable.', 'introuvable');
      x.etat = c.decision;
      return { ok: true, quarts_a_revoir: c.decision === 'accepte' ? quarts().filter(y => y.employe === x.employe && x.du <= y.date && y.date <= x.au).map(vueQuart) : [] };
    }
    default: return erreur(404, 'Introuvable.', 'introuvable');
  }
}

// ─── Espace employé (Olivier Roy) ────────────────────────────────────────
export const EMPLOYE_DEMO = 'em_b2';

export function repondreEmploye(methode, chemin, corps) {
  if (!D) initialiser();
  const e = D.emp.find(x => x.id === EMPLOYE_DEMO);
  const c = corps || {};
  if (methode === 'GET' && chemin === '/portal/employe/moi') {
    const auj = isoJour(horloge());
    const siens = quarts().filter(q => q.employe === e.id && q.etat === 'publie' && q.date >= plusJours(auj, -7) && q.date <= plusJours(auj, 35)).map(vueQuart).sort((a, b) => (a.date + a.debut < b.date + b.debut ? -1 : 1));
    const L = lundiDe(auj);
    return {
      employe: { id: e.id, nom: e.nom, poste: e.poste, couleur: e.couleur, dispos: e.dispos }, entreprise: ENTREPRISE, quarts: siens,
      conges: D.C.filter(x => x.employe === e.id && x.etat !== 'retire'),
      minutes_semaine: siens.filter(q => q.date >= L && q.date <= plusJours(L, 6)).reduce((s, q) => s + q.minutes, 0), lu_le: quandIso(),
    };
  }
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
    default: return erreur(404, 'Introuvable.', 'introuvable');
  }
}
