// Employés : l'horaire de la semaine (quarts, publication aux employés), l'équipe (comptes, disponibilités),
// les congés (demandes à traiter) et la paie (heures et paie brute estimée).
// Écrans : #employes[/horaire|equipe|conges|paie][/AAAA-MM-JJ]. La journée (qui est disponible, est-ce
// faisable de telle heure à telle heure) s'ouvre en feuille depuis l'en-tête d'un jour.
// Serveur : employes.py (routes /portal/espace/employe*, /portal/espace/quart*, /portal/espace/conge*).
// Un quart publié qu'on modifie reste publié pour l'employé ; son brouillon de remplacement (« modifie ») tient sa
// place dans la grille jusqu'à la publication. Avertissements doux (q.alertes), jours fériés (j.ferie).
import {
  annoncerCopie,
  el, vider, carte, enteteEcran, squelette, erreurEcran, ouvrirFeuille, confirmer, annoncer, boutonOccupe, hex,
  copier, ouvrirLien, argent, nombre, pluriel, maintenant, icone, prenom, avatar, enCarre, jourLong, quandPhrase, telephone,
  lienRetour, retourPlus,
} from './ui.js';
import { lire, envoyer } from './api.js';
import { plusJours, lundiDe, isoJour, jourQuebec } from './demo-employes.js';
import { onglet as ongletDemenagements } from './demenagements.js';

// « Déménagements » (ou « Travaux » : le serveur dit lequel) est le premier onglet : on assigne une équipe à un déménagement.
const VUES = [['demenagements', 'Déménagements'], ['horaire', 'Horaire'], ['equipe', 'Équipe'], ['conges', 'Congés'], ['paie', 'Paie']];
let libelleDemenagements = 'Déménagements';
export function libelleOnglet(l) {
  if (!l) return;
  libelleDemenagements = l;
  const b = document.querySelector('.vues button[data-k="demenagements"]');
  if (b) b.textContent = l;
}
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const JOURS_C = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juill.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const moisDe = iso => MOIS[Number(iso.slice(5, 7)) - 1];
const POSTES = ['Déménageur', 'Chauffeur', 'Chef d’équipe', 'Aide'];
const ordi = () => window.matchMedia('(min-width: 1024px)').matches;
const aujourdHui = () => jourQuebec(maintenant());

// ─── Petits formats ────────────────────────────────────────────────────────
// Espaces insécables : « 18 h 30 » ne se coupe jamais en fin de ligne
export const h = t => `${Number(t.slice(0, 2))} h${t.slice(3, 5) === '00' ? '' : ' ' + t.slice(3, 5)}`;
export const plage = q => `${h(q.debut)} – ${h(q.fin)}`;
export function heures(min) {
  const m = Math.round(min || 0);
  const hh = Math.floor(m / 60), mm = m % 60;
  return mm ? `${hh} h ${String(mm).padStart(2, '0')}` : `${hh} h`;
}
const jourIdx = iso => { const [a, m, j] = iso.split('-').map(Number); return (new Date(Date.UTC(a, m - 1, j)).getUTCDay() + 6) % 7; };
export const jourCourt = iso => { const [, m, j] = iso.split('-').map(Number); return `${JOURS_C[jourIdx(iso)]} ${j} ${MOIS_C[m - 1]}`; };
const jourNum = iso => Number(iso.slice(8, 10));
const dates = c => (c.du === c.au ? jourCourt(c.du) : `${jourCourt(c.du)} au ${jourCourt(c.au)}`);
const joursEntre = (du, au) => Math.round((Date.parse(au + 'T12:00:00Z') - Date.parse(du + 'T12:00:00Z')) / 864e5);
function semaineTitre(L) {
  const fin = plusJours(L, 6);
  const [, m1, j1] = L.split('-').map(Number);
  const [, m2, j2] = fin.split('-').map(Number);
  return m1 === m2 ? `${j1} au ${j2} ${MOIS_C[m2 - 1]}` : `${j1} ${MOIS_C[m1 - 1]} au ${j2} ${MOIS_C[m2 - 1]}`;
}
export function resumeDispos(d) {
  if (!d) return 'Disponibilités non indiquées';
  const jours = Object.keys(d).map(Number).sort();
  if (!jours.length) return 'Aucune disponibilité';
  // Jours qui se suivent avec les mêmes heures : « lun. au ven., 7 h à 18 h · sam., 8 h à 16 h »
  const groupes = [];
  for (const j of jours) {
    const p = d[j].join();
    const g = groupes[groupes.length - 1];
    if (g && g.p === p && g.fin === j - 1) g.fin = j; else groupes.push({ debut: j, fin: j, p });
  }
  return groupes.map(g => {
    const noms = g.debut === g.fin ? JOURS_C[g.debut] : g.fin === g.debut + 1 ? `${JOURS_C[g.debut]} et ${JOURS_C[g.fin]}` : `${JOURS_C[g.debut]} au ${JOURS_C[g.fin]}`;
    return `${noms}, ${d[g.debut].map(x => `${h(x.slice(0, 5))} à ${h(x.slice(6))}`).join(', ')}`;
  }).join(' · ');
}

// Une heure : une liste « 7 h 30 » (pas de 15 min par défaut) plutôt qu'un champ d'heure, qui s'affiche en
// « 07:30 AM » dans un navigateur réglé en anglais. Une valeur hors de la grille est gardée telle quelle.
export function selectHeure(id, valeur, { pas = 15, label = null } = {}) {
  const valeurs = [];
  for (let m = 0; m < 1440; m += pas) valeurs.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  if (valeur && !valeurs.includes(valeur)) { valeurs.push(valeur); valeurs.sort(); }
  const s = el('select', { class: 'entree num', id, 'aria-label': label }, valeurs.map(v => el('option', { value: v }, h(v))));
  s.value = valeur || '08:00';
  return s;
}

const pastille = (texte, sorte) => el('span', { class: 'pst ' + sorte }, el('i', { 'aria-hidden': 'true' }), texte);
const MODIFIE = 'Modifié · non publié';
function etatQuart(q) {
  if (q.etat === 'brouillon') return pastille(q.modifie ? MODIFIE : 'Non publié', 'att');
  if (q.confirme_le) return pastille('Confirmé', 'ok');
  return pastille('Publié', 'gris');
}
const etatTexte = q => (q.etat === 'brouillon' ? (q.modifie ? 'modifié, non publié' : 'non publié') : q.confirme_le ? 'confirmé par l’employé' : 'publié');

function champ(id, libelle, entree, aide = null) {
  return el('div', { class: 'champ' }, el('label', { for: id }, libelle), entree, aide);
}
const erreurBloc = () => el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
const montrer = (n, m) => { n.textContent = m; n.hidden = !m; };

// Le nombre de demandes de congé à traiter, sur la puce « Congés » (dès qu'une vue a lu les congés ;
// gardé pour les vues qui ne les lisent pas, comme la paie)
let congesATraiter = 0;
export function compterConges(n) {
  congesATraiter = n;
  const b = document.querySelector('.vues button[data-k="conges"]');
  if (!b) return;
  nombreVue(b, n, n > 1 ? 'demandes à traiter' : 'demande à traiter');
  // Téléphone : « Congés » et « Paie » sont dans « Équipe », qui porte le nombre
  const e = document.querySelector('.vues button[data-k="equipe"]');
  if (e) nombreVue(e, n, n > 1 ? 'demandes de congé' : 'demande de congé', ' tel-seul');
}
// Le nombre d'une puce : affiché, puis lu avec ce qu'il compte (« Congés 2 demandes à traiter ») ; le nom lu
// contient toujours le mot et le nombre que la personne voit (WCAG 2.5.3, commande vocale)
function nombreVue(b, n, sorte, classe = '') {
  for (const x of [...b.childNodes].slice(1)) x.remove();   // garde le mot de la puce
  if (n) b.append(' ', el('small', { class: 'num vues-n' + classe }, nombre(n)), el('span', { class: 'sr' + classe }, ' ' + sorte));
}

let etatTextos = false;           // le commerce a des textos (numéro Twilio) : les liens partent du serveur

// ─── Écran ─────────────────────────────────────────────────────────────────
export async function afficher(zone, args, vivant) {
  const vue = VUES.some(([k]) => k === args[0]) ? args[0] : 'demenagements';
  const semaine = /^\d{4}-\d{2}-\d{2}$/.test(args[1] || '') ? lundiDe(args[1]) : lundiDe(aujourdHui());
  // Téléphone : trois onglets sur une ligne ; « Congés » et « Paie » s'ouvrent depuis « Équipe »
  const sousEquipe = vue === 'conges' || vue === 'paie';
  const vues = el('div', { class: 'puces vues', role: 'group', 'aria-label': 'Vue' },
    VUES.map(([k, t]) => el('button', {
      type: 'button', 'aria-pressed': String(k === vue), dataset: { k },
      class: k === 'conges' || k === 'paie' ? 'tel-cache' : k === 'equipe' && sousEquipe ? 'parent' : null,
      on: { click: () => { location.hash = '#employes/' + k + ((k === 'horaire' || k === 'demenagements') && args[1] ? '/' + args[1] : ''); } },
    }, k === 'demenagements' ? libelleDemenagements : t)));
  const contenu = el('div', { class: 'em-zone' }, squelette(5));
  // En haut à gauche : « ‹ Équipe » dans Congés et Paie au téléphone (des sous-écrans d'Équipe) ; sinon « ‹ Plus »
  // quand Employés s'ouvre depuis Plus
  const retour = sousEquipe ? lienRetour('#employes/equipe', 'Équipe', 'tel-seul') : null;
  vider(zone, retourPlus('employes', sousEquipe ? 'tel-cache' : ''), retour, enteteEcran('Employés'), vues, contenu);
  if (congesATraiter) compterConges(congesATraiter);
  await ({ demenagements: ongletDemenagements, horaire, equipe, conges, paie })[vue](contenu, semaine, vivant);
}

export const rafraichir = afficher;

// ─── Horaire ───────────────────────────────────────────────────────────────
async function horaire(zone, L, vivant) {
  const charger = async () => {
    try {
      const s = await lire('/portal/espace/employes?semaine=' + L);
      if (!vivant()) return;
      dessinerHoraire(zone, s, charger);
    } catch (e) { if (vivant()) erreurEcran(zone, e, charger); }
  };
  await charger();
}

function barreSemaine(s, charger, jourPourAjout) {
  const L = s.semaine;
  const aller = iso => { location.hash = '#employes/horaire/' + iso; };
  const n = s.a_publier;
  return el('div', { class: 'em-barre' },
    el('div', { class: 'em-sem' },
      el('button', { type: 'button', class: 'bt q ic', 'aria-label': 'Semaine précédente', on: { click: () => aller(plusJours(L, -7)) } }, icone('retour')),
      el('b', { class: 'num' }, semaineTitre(L)),
      el('button', { type: 'button', class: 'bt q ic', 'aria-label': 'Semaine suivante', on: { click: () => aller(plusJours(L, 7)) } }, icone('chev')),
      L !== lundiDe(aujourdHui()) ? el('button', { type: 'button', class: 'bt q', on: { click: () => aller(lundiDe(aujourdHui())) } }, 'Cette semaine') : null),
    // Téléphone : « + » rond sur la ligne de la semaine ; « Publier » flotte au-dessus de la barre du bas quand il y a
    // des changements ; « Copier la semaine précédente » descend sous les totaux.
    el('div', { class: 'em-act' },
      el('button', { type: 'button', class: 'bt tel-cache', on: { click: () => copierSemaine(L, charger) } }, 'Copier la semaine précédente'),
      el('button', { type: 'button', class: 'bt dm-ajout', on: { click: () => feuilleQuart({ s, date: jourPourAjout(), apres: charger }) } },
        icone('ajout'), el('span', { class: 'txt' }, 'Ajouter un quart')),
      el('button', {
        type: 'button', class: 'bt em-publier' + (n ? ' p' : ' tel-cache'), disabled: !n, on: { click: e => publier(s, charger, e.currentTarget) },
      }, n ? `Publier l’horaire (${n})` : s.quarts.length ? 'Horaire publié' : 'Publier l’horaire')));
}

// Une ligne de totaux, sans tuiles : heures, coût, confirmations, quarts à combler
function totaux(s) {
  const r = s.resume;
  if (!r || !s.quarts.length) return null;
  return el('p', { class: 'em-totaux' },
    el('span', null, el('b', { class: 'num' }, heures(r.minutes)), ' planifiées', r.minutes_sup ? `, dont ${heures(r.minutes_sup)} supplémentaires` : ''),
    el('span', { class: 'tel-cache' }, 'Coût estimé ', el('b', { class: 'num' }, argent(r.cout_cents))),
    r.publies ? el('span', { class: r.confirmes === r.publies ? 'em-t-ok' : null },
      el('b', { class: 'num' }, `${nombre(r.confirmes)} sur ${nombre(r.publies)}`), ' quarts confirmés') : null,
    r.a_combler ? el('span', { class: 'em-t-att' }, el('b', { class: 'num' }, nombre(r.a_combler)), r.a_combler > 1 ? ' quarts à combler' : ' quart à combler') : null);
}

function blocQuart(q, emp, s, charger) {
  const e = emp[q.employe];
  const alertes = q.alertes || [];
  const principal = el('button', {
    type: 'button', class: 'em-q' + (q.etat === 'brouillon' ? ' brouillon' : '') + (q.modifie ? ' modifie' : '') + (e ? '' : ' combler'),
    title: [q.travail, q.adresse, q.modifie ? MODIFIE : '', ...alertes.map(a => a.texte)].filter(Boolean).join(' · ') || null,
    on: { click: ev => { ev.stopPropagation(); feuilleQuart({ s, quart: q, apres: charger }); } },
  },
  // Le nom lu est ce qui est affiché (WCAG 2.5.3), avec avant qui et quel jour, et après l'état et les avertissements
  el('span', { class: 'sr' }, `${e ? e.nom : 'À combler'}, ${jourCourt(q.date)}, `),
  // Les heures passent sur deux lignes, seulement après le tiret, quand la colonne est étroite (portable de 1280 px) :
  // « 7 h 30 – » puis « 15 h 30 ✓ ». Jamais coupées au milieu d'une heure, et le crochet suit toujours l'heure de fin.
  el('b', { class: 'num' },
    el('span', null, `${h(q.debut)} –`), ' ',
    el('span', null, h(q.fin),
      q.confirme_le ? el('span', { class: 'em-ok', 'aria-hidden': 'true' }, icone('check')) : null,
      alertes.length ? el('i', { class: 'em-al', 'aria-hidden': 'true' }) : null)),
  q.travail ? [' ', el('span', { class: 'em-tr' }, q.travail)] : null,
  q.modifie ? [' ', el('small', { class: 'em-mod' }, MODIFIE)] : null,
  el('span', { class: 'sr' }, (q.modifie ? '' : `, ${etatTexte(q)}`) + (alertes.length ? '. ' + alertes.map(a => a.texte).join(' ') : '')));
  return el('div', { class: 'em-qw' }, principal,
    e ? null : el('button', {
      type: 'button', class: 'em-donner', on: { click: ev => { ev.stopPropagation(); feuilleDonner({ s, quart: q, apres: charger }); } },
    }, 'Donner à…'));
}

function dessinerHoraire(zone, s, charger) {
  etatTextos = !!s.textos;
  const conges = s.conges || [];
  compterConges(conges.filter(c => c.etat === 'demande').length);
  const emp = Object.fromEntries(s.employes.map(e => [e.id, e]));
  const jours = s.jours;
  const isos = jours.map(j => j.date);
  const auj = aujourdHui();
  const parCase = {};
  for (const q of s.quarts) (parCase[(q.employe || '_') + q.date] ||= []).push(q);
  const congeDe = (eid, iso, etatC) => conges.find(c => c.employe === eid && c.etat === etatC && c.du <= iso && iso <= c.au);
  const nonDispo = (eid, j) => j.indisponibles.some(x => x.id === eid && x.raison === 'dispos');
  const ouvrirJour = iso => feuilleJour(s, iso, charger);
  let choisi = isos.includes(auj) ? auj : isos[0];
  const jourPourAjout = () => (ordi() ? (isos.includes(auj) ? auj : s.semaine) : choisi);

  if (!s.employes.length && !s.quarts.length) {
    vider(zone, barreSemaine(s, charger, jourPourAjout),
      el('div', { class: 'carte' }, el('p', { class: 'vide' }, 'Aucun employé. ', el('a', { href: '#employes/equipe' }, 'Inviter votre équipe'))));
    return;
  }

  // Ordinateur : une ligne par employé, une colonne par jour
  const caseDe = (eid, nom, j) => {
    const iso = j.date;
    const qs = parCase[(eid || '_') + iso] || [];
    const accepte = eid ? congeDe(eid, iso, 'accepte') : null;
    const demande = eid && !accepte ? congeDe(eid, iso, 'demande') : null;
    const nd = !!eid && !accepte && !qs.length && nonDispo(eid, j);
    const ajouter = () => feuilleQuart({ s, date: iso, employe: eid, apres: charger });
    const lib = `${jourCourt(iso)}, ${nom}`;
    return el('div', {
      class: 'em-case' + (iso === auj ? ' auj' : '') + (accepte ? ' conge' : demande ? ' conge-dm' : nd ? ' indispo' : ''),
      role: 'cell', on: accepte || demande ? null : { click: ajouter },
    },
    qs.map(q => blocQuart(q, emp, s, charger)),
    accepte ? el('span', { class: 'em-etiq' }, 'Congé') : null,
    demande ? el('button', {
      type: 'button', class: 'em-etiq', 'aria-label': `Congé demandé, ${lib}. Voir les congés`,
      on: { click: () => { location.hash = '#employes/conges'; } },
    }, 'Congé demandé') : null,
    !accepte && !demande && !qs.length ? el('button', {
      type: 'button', class: 'em-plus' + (nd ? ' indispo' : ''), 'aria-label': `Ajouter un quart, ${lib}${nd ? ', non disponible' : ''}`,
      on: { click: ev => { ev.stopPropagation(); ajouter(); } },
    }, nd ? 'Non disponible' : icone('ajout')) : null);
  };
  const ligne = (eid, nom, sous, classeNom = '') => el('div', { class: 'em-ligne', role: 'row' },
    el('div', { class: 'em-nom' + classeNom, role: 'rowheader' }, el('b', null, nom), el('small', null, sous)),
    jours.map(j => caseDe(eid, nom, j)));
  const nCombler = s.quarts.filter(q => !q.employe).length;
  const grille = el('div', { class: 'carte em-grille', role: 'table', 'aria-label': `Horaire du ${semaineTitre(s.semaine)}` },
    el('div', { class: 'em-ligne em-tete', role: 'row' },
      el('div', { class: 'em-nom', role: 'columnheader' }, el('small', null, pluriel(s.employes.length, 'employé', 'employés'))),
      jours.map((j, i) => el('div', { class: 'em-jc', role: 'columnheader' },
        el('button', {
          type: 'button', class: 'em-jour' + (j.date === auj ? ' auj' : ''),
          on: { click: () => ouvrirJour(j.date) },
        }, el('span', null, JOURS_C[i]), ' ', el('b', { class: 'num' }, String(jourNum(j.date))), el('span', { class: 'sr' }, ' ' + moisDe(j.date)),
        j.ferie ? [' ', el('small', { class: 'em-ferie', title: j.ferie }, 'Férié'), el('span', { class: 'sr' }, ` (${j.ferie})`)] : null,
        el('span', { class: 'sr' }, ', voir la journée'))))),
    nCombler ? ligne('', 'À combler', pluriel(nCombler, 'quart sans employé', 'quarts sans employé'), ' combler') : null,
    s.employes.map(e => ligne(e.id, e.nom, `${e.poste || 'Employé'} · ${heures(e.minutes_semaine)}`)),
    el('div', { class: 'em-ligne em-pied', role: 'row' },
      el('div', { class: 'em-nom', role: 'rowheader' }, el('small', null, 'Disponibles')),
      jours.map(j => el('div', { class: 'em-cc', role: 'cell' },
        el('button', {
          type: 'button', class: 'em-cap' + (j.libres.length ? '' : ' peu'),
          'aria-label': `${j.titre}, ${pluriel(j.libres.length, 'employé disponible', 'employés disponibles')}, voir la journée`,
          on: { click: () => ouvrirJour(j.date) },
        }, el('b', { class: 'num' }, j.libres.length ? nombre(j.libres.length) : 'Aucun'))))));
  const legende = el('div', { class: 'em-legende', 'aria-hidden': 'true' },
    el('span', null, el('i'), 'Publié'),
    el('span', null, el('i', { class: 'brouillon' }), 'Non publié'),
    el('span', null, el('i', { class: 'modifie' }), MODIFIE),
    el('span', null, el('i', { class: 'em-al' }), 'Avertissement'),
    el('span', null, el('span', { class: 'em-ok' }, icone('check')), 'Confirmé par l’employé'),
    el('span', null, el('i', { class: 'conge' }), 'Congé'),
    el('span', null, el('i', { class: 'indispo' }), 'Non disponible'));

  // Téléphone : la bande des jours, puis les quarts du jour choisi
  const listeJour = el('div', { class: 'em-jour-liste' });
  const bande = el('div', { class: 'em-bande', role: 'group', 'aria-label': 'Jour' });
  const noms = l => l.map(c => (emp[c.employe] || {}).nom).filter(Boolean).join(', ');
  const dessinerJour = () => {
    for (const b of bande.children) b.setAttribute('aria-pressed', String(b.dataset.date === choisi));
    const j = jours.find(x => x.date === choisi);
    const qs = s.quarts.filter(q => q.date === choisi);
    const accept = conges.filter(c => c.etat === 'accepte' && c.du <= choisi && choisi <= c.au);
    const dem = conges.filter(c => c.etat === 'demande' && c.du <= choisi && choisi <= c.au);
    vider(listeJour,
      el('div', { class: 'em-jl-tete' },
        el('h2', null, j.titre, j.ferie ? el('small', { class: 'em-ferie-t' }, `Férié\u00a0: ${j.ferie}`) : null),
        el('button', { type: 'button', class: 'bt q', on: { click: () => ouvrirJour(choisi) } },
          `${pluriel(j.libres.length, 'disponible', 'disponibles')} sur ${nombre(j.equipe)}`)),
      el('div', { class: 'carte' }, qs.length ? qs.map(q => {
        const e = emp[q.employe];
        const alertes = q.alertes || [];
        return el('div', { class: 'em-qlw' },
          el('button', { type: 'button', class: 'em-ql', on: { click: () => feuilleQuart({ s, quart: q, apres: charger }) } },
            el('div', { class: 'tx' }, el('b', { class: e ? null : 'combler' }, e ? e.nom : 'À combler'),
              el('span', { class: 'num' }, plage(q) + (q.travail ? ' · ' + q.travail : '')),
              alertes.length ? el('span', { class: 'em-al-t' }, el('i', { class: 'em-al', 'aria-hidden': 'true' }), alertes[0].texte + (alertes.length > 1 ? ` (+${alertes.length - 1})` : '')) : null),
            etatQuart(q)),
          e ? null : el('button', { type: 'button', class: 'bt q em-donner-l', on: { click: () => feuilleDonner({ s, quart: q, apres: charger }) } }, 'Donner à…'));
      }) : el('p', { class: 'vide' }, 'Aucun quart ce jour-là.')),
      accept.length ? el('p', { class: 'em-jl-note' }, `En congé : ${noms(accept)}`) : null,
      dem.length ? el('p', { class: 'em-jl-note' }, el('a', { href: '#employes/conges' }, `Congé demandé : ${noms(dem)}`)) : null);
  };
  jours.forEach((j, i) => {
    const n = s.quarts.filter(q => q.date === j.date).length;
    // Le nom lu suit ce qui est affiché : « lun. 7 décembre, 3 quarts » (WCAG 2.5.3)
    bande.append(el('button', {
      type: 'button', dataset: { date: j.date }, class: j.date === auj ? 'auj' : null,
      on: { click: () => { choisi = j.date; dessinerJour(); } },
    }, el('span', null, JOURS_C[i]), ' ', el('b', { class: 'num' }, String(jourNum(j.date))), el('span', { class: 'sr' }, ` ${moisDe(j.date)},`), ' ',
    n ? [el('small', { class: 'num' }, String(n)), el('span', { class: 'sr' }, n > 1 ? ' quarts' : ' quart')]
      : [el('small', { class: 'num', 'aria-hidden': 'true' }, '–'), el('span', { class: 'sr' }, 'aucun quart')]));
  });
  dessinerJour();

  vider(zone,
    barreSemaine(s, charger, jourPourAjout),
    totaux(s),
    el('button', { type: 'button', class: 'em-copier tel-seul', on: { click: () => copierSemaine(s.semaine, charger) } }, 'Copier la semaine précédente'),
    el('div', { class: 'em-ordi' }, grille, legende),
    el('div', { class: 'em-tel' }, bande, listeJour));
}

async function copierSemaine(L, charger) {
  const ok = await confirmer({
    titre: 'Copier la semaine précédente', oui: 'Copier',
    texte: `Les quarts du ${semaineTitre(plusJours(L, -7))} sont ajoutés à cette semaine, non publiés. Un quart identique déjà présent n’est pas recopié ; un employé en congé ou déjà placé à la même heure est sauté.`,
  });
  if (!ok) return;
  try {
    const r = await envoyer('/portal/espace/quarts/copier', { de: plusJours(L, -7), vers: L, cle: hex(8) });
    const dejaLa = r.deja ? `${pluriel(r.deja, 'quart déjà présent', 'quarts déjà présents')}` : '';
    const sautes = r.sautes ? pluriel(r.sautes, 'quart sauté', 'quarts sautés') : '';
    const suite = [dejaLa, sautes].filter(Boolean).join(', ');
    annoncer(r.copies ? `${pluriel(r.copies, 'quart copié', 'quarts copiés')}${suite ? `, ${suite}` : ''}.` : (suite ? `Aucun quart copié, ${suite}.` : 'Aucun quart à copier.'), { neutre: !r.copies });
    charger();
  } catch (e) { annoncer(e.message, { erreur: true }); }
}

// La consultation dans Mon horaire ne prouve ni un envoi ni une lecture.
export const CANAUX = { notification: 'Notification transmise', courriel: 'Courriel transmis', texto_commerce: 'Texto transmis', app: 'Dans Mon horaire seulement' };
const ICONES_CANAUX = { notification: 'cloche', courriel: 'courriel', texto_commerce: 'sms', app: 'mobile' };
export const aPrevenir = envois => (envois || []).filter(x => !CANAUX[x.envoi]);
export function resumeAvises(envois) {
  const liste = envois || [];
  const avis = liste.filter(x => x.envoi !== 'app' && CANAUX[x.envoi]).length;
  const sans = liste.filter(x => x.envoi === 'app').length;
  return [avis ? pluriel(avis, 'avis transmis', 'avis transmis') + '.' : '',
    sans ? pluriel(sans, 'employé sans avis', 'employés sans avis') + ' (Mon horaire seulement).' : ''].filter(Boolean).join(' ');
}

// Les avertissements des brouillons à publier, regroupés (jamais bloquants)
function avertissementsPublication(s) {
  const par = new Map();
  for (const q of s.quarts.filter(x => x.etat === 'brouillon' && x.employe)) {
    for (const a of q.alertes || []) {
      const g = par.get(a.code) || { texte: a.texte, n: 0 };
      g.n += 1;
      par.set(a.code, g);
    }
  }
  return [...par.values()];
}

function confirmerPublication(s) {
  const avert = avertissementsPublication(s);
  return new Promise(resolve => {
    let reponse = false;
    ouvrirFeuille({
      titre: 'Publier l’horaire', fermer: 'Fermer', focusChamp: false,
      apres: () => resolve(reponse),
      construire(corps, f) {
      corps.append(el('p', null, 'Les changements seront visibles dans Mon horaire. Après la publication, vérifiez qui doit être prévenu séparément.'));
        if (avert.length) {
          corps.append(el('div', { class: 'em-avert' },
            el('b', null, 'À vérifier avant de publier'),
            el('ul', null, avert.map(a => el('li', null, a.texte, a.n > 1 ? el('span', { class: 'num' }, ` (${pluriel(a.n, 'quart', 'quarts')})`) : null)))));
        }
        corps.append(el('div', { class: 'rangee-bt' },
          el('button', { type: 'button', class: 'bt plein p', on: { click: () => { reponse = true; f.fermer(); } } }, 'Publier'),
          el('button', { type: 'button', class: 'bt plein', on: { click: () => f.fermer() } }, 'Retour')));
      },
    });
  });
}

async function publier(s, charger, bouton = null) {
  if (bouton && bouton.disabled) return;
  if (!await confirmerPublication(s)) return;
  // Le bouton reste occupé pendant l'envoi : un 2e toucher ne publie pas deux fois (le serveur refuse aussi)
  if (bouton) boutonOccupe(bouton, true);
  try {
    const r = await envoyer('/portal/espace/quarts/publier', { semaine: s.semaine, cle: hex(8) });
    charger();
    if (!aPrevenir(r.envois).length) {
      annoncer(`Horaire publié (${pluriel(r.publies, 'quart', 'quarts')}). ${resumeAvises(r.envois)}`.trim());
      return;
    }
    feuilleEnvois(r.envois, { titre: 'Horaire publié', sous: `${pluriel(r.publies, 'quart publié', 'quarts publiés')}.` });
  } catch (e) {
    if (bouton) boutonOccupe(bouton, false);
    annoncer(e.message, { erreur: true });
  }
}

// Après un geste qui prévient des employés : la feuille ne s'ouvre que s'il reste quelqu'un à prévenir à la main
// (pas encore de compte) ; ceux qui ont l'app sont seulement listés, déjà avisés.
export function feuilleEnvois(envois, { titre = 'Prévenir les employés', sous = '' } = {}) {
  const aMain = aPrevenir(envois);
  const joints = envois.filter(x => CANAUX[x.envoi]);
  if (!aMain.length) { annoncer(resumeAvises(envois) || 'Horaire mis à jour.'); return; }
  const seul = aMain.length === 1;
  ouvrirFeuille({
    titre: seul && envois.length === 1 ? `Prévenir ${prenom(aMain[0].nom)}` : titre,
    sous: sous || '',
    focusChamp: false,
    construire(corps) {
      corps.append(el('p', { class: 'em-envois-note' }, seul
        ? `${prenom(aMain[0].nom)} n’a pas encore son compte : envoyez-lui ce message. Une fois son compte créé, il sera avisé tout seul.`
        : 'Ils n’ont pas encore leur compte : envoyez-leur ce message. Une fois leur compte créé, ils seront avisés tout seuls.'));
      corps.append(el('div', { class: 'em-envois' }, aMain.map(x => {
        const fait = el('span', { class: 'em-fait', hidden: true }, icone('check'), 'Ouvert');
        return el('div', { class: 'em-envoi' },
          el('div', { class: 'em-envoi-qui' }, avatar({ id: x.employe, nom: x.nom, couleur: x.couleur, photo: x.photo }, 'p'),
            el('div', null, el('b', null, x.nom), el('small', null, (x.texte || '').split('\n').slice(1, -1).join(' · ') || x.texte))),
          el('div', { class: 'bts' },
            x.sms_url ? el('a', { class: 'bt p', href: x.sms_url, on: { click: () => { fait.hidden = false; } } }, icone('sms'), 'Ouvrir Messages') : null,
            el('button', {
              type: 'button', class: 'bt' + (x.sms_url ? '' : ' p'),
              on: { click: async () => { const ok = await copier(x.texte); annoncerCopie(ok); if (ok) fait.hidden = false; } },
            }, icone('copier'), 'Copier'),
            fait));
      })));
      if (joints.length) {
        corps.append(el('div', { class: 'em-avises' },
          el('b', null, 'Modes de communication'),
          el('ul', null, joints.map(x => el('li', null,
            el('span', { class: 'em-avise-ic' }, icone(ICONES_CANAUX[x.envoi] || 'check')),
            el('span', null, x.nom), el('small', null, CANAUX[x.envoi]))))));
      }
    },
  });
}

// Le résultat d'un geste qui prévient UN employé (attribution, congé, retrait) : un message court
function annoncerAvis(r, nomEmploye, base) {
  const a = r && (r.avis || r.envoi || r.prevenir);
  if (!a) { annoncer(base); return; }
  if (CANAUX[a.envoi]) { annoncer(`${base} ${prenom(nomEmploye)} : ${CANAUX[a.envoi].toLowerCase()}.`); return; }
  annoncer(base, {
    duree: 10000,
    action: a.sms_url ? { libelle: 'Ouvrir Messages', icone: 'sms', fn: () => ouvrirLien(a.sms_url) }
      : a.texte ? { libelle: 'Copier le message', icone: 'copier', fn: async () => annoncerCopie(await copier(a.texte)) } : null,
  });
}

// ─── La journée : qui est disponible, est-ce faisable ──────────────────────
function feuilleJour(s, iso, charger) {
  const j = s.jours.find(x => x.date === iso);
  if (!j) return;
  ouvrirFeuille({
    titre: j.titre,
    focusChamp: false,
    sous: j.quarts ? `${pluriel(j.quarts, 'quart', 'quarts')}${j.a_combler ? `, dont ${j.a_combler} à combler` : ''}` : 'Aucun quart',
    construire(corps) {
      const groupes = el('div', { class: 'em-jo' });
      const dessinerGroupes = r => {
        const groupe = (titre, liste, rendu) => (liste.length ? el('div', { class: 'em-jo-g' },
          el('small', null, `${titre} (${liste.length})`), el('div', { class: 'em-noms' }, liste.map(rendu))) : null);
        vider(groupes,
          groupe('Disponibles', r.libres, x => el('span', { class: 'em-nomp' }, x.nom + (x.precise ? '' : ' (disponibilités non indiquées)'))),
          groupe('Déjà placés', r.places, x => el('span', { class: 'em-nomp' }, x.nom)),
          groupe('Non disponibles', r.indisponibles, x => el('span', { class: 'em-nomp gris' }, x.nom + (x.raison === 'conge' ? ' (congé)' : ''))),
          !r.libres.length && !r.places.length && !r.indisponibles.length ? el('p', { class: 'vide' }, 'Aucun employé.') : null);
      };
      dessinerGroupes(j);
      const besoin = el('select', { class: 'entree num', id: 'jo-besoin' }, [1, 2, 3, 4, 5, 6, 8, 10].map(n => el('option', { value: String(n) }, String(n))));
      besoin.value = '3';
      const de = selectHeure('jo-de', '08:00');
      const a = selectHeure('jo-a', '16:00');
      const verdict = el('p', { class: 'em-verdict', role: 'status', hidden: true });
      const b = el('button', { type: 'submit', class: 'bt' }, 'Vérifier');
      const form = el('form', { class: 'em-verif', novalidate: true },
        el('b', { class: 'lb' }, 'Vérifier une plage horaire'),
        champ('jo-besoin', 'Employés requis', besoin),
        champ('jo-de', 'De', de), champ('jo-a', 'À', a), b, verdict);
      form.addEventListener('submit', async ev => {
        ev.preventDefault();
        boutonOccupe(b, true);
        try {
          const r = await lire(`/portal/espace/employes/journee?date=${iso}&besoin=${besoin.value}&debut=${de.value}&fin=${a.value}`);
          verdict.className = 'em-verdict ' + (r.possible ? 'ok' : 'non');
          const nbP = r.nb_places ?? r.places.length, nbL = r.nb_libres ?? r.libres.length;
          verdict.textContent = r.possible
            ? `${pluriel(nbP, 'déjà placé', 'déjà placés')} et ${pluriel(nbL, 'disponible', 'disponibles')} : la plage est couverte.`
            : `Il manque ${pluriel(r.manque, 'employé', 'employés')} (${pluriel(nbP, 'placé', 'placés')}, ${pluriel(nbL, 'disponible', 'disponibles')}).`;
          dessinerGroupes(r);
        } catch (e) {
          verdict.className = 'em-verdict non';
          verdict.textContent = e.message;
        }
        verdict.hidden = false;
        boutonOccupe(b, false);
      });
      corps.append(groupes, form,
        el('button', { type: 'button', class: 'bt p plein', on: { click: () => feuilleQuart({ s, date: iso, apres: charger }) } }, 'Ajouter un quart ce jour-là'));
    },
  });
}

// ─── Feuille d'un quart ────────────────────────────────────────────────────
const PAUSES = [0, 15, 30, 45, 60, 90];
const SANS_PAUSE = 'Plus de 5 h sans pause repas de 30 min.';

function feuilleQuart({ s, quart = null, date = '', employe = '', apres }) {
  let change = false;
  ouvrirFeuille({
    titre: quart ? 'Modifier le quart' : 'Nouveau quart',
    focusChamp: false,
    sous: quart ? `${jourCourt(quart.date)} · ${etatTexte(quart)}` : '',
    apres: () => { if (change) apres(); },
    construire(corps, f) {
      const q = quart || { employe, date, debut: '08:00', fin: '16:00', pause: 30, pause_payee: false, travail: '', adresse: '', arrivee: '', camion: '', client: '', note: '' };
      const choixEmp = el('select', { class: 'entree', id: 'qu-emp' },
        el('option', { value: '' }, 'À combler (sans employé)'),
        s.employes.map(e => el('option', { value: e.id }, `${e.nom}${e.poste ? ' · ' + e.poste : ''}`)),
        q.employe && !s.employes.some(e => e.id === q.employe) ? el('option', { value: q.employe }, 'Employé retiré') : null);
      choixEmp.value = q.employe || '';
      const jour = el('input', { class: 'entree', id: 'qu-date', type: 'date', value: q.date, required: true });
      const debut = selectHeure('qu-debut', q.debut);
      const fin = selectHeure('qu-fin', q.fin);
      const pause = el('select', { class: 'entree', id: 'qu-pause' }, PAUSES.map(m => el('option', { value: String(m) }, m ? `${m} min` : 'Aucune')));
      const payee = el('input', { type: 'checkbox', id: 'qu-payee', checked: !!q.pause_payee });
      const dur = () => {
        const a = Number(debut.value.slice(0, 2)) * 60 + Number(debut.value.slice(3));
        let b = Number(fin.value.slice(0, 2)) * 60 + Number(fin.value.slice(3));
        if (b <= a) b += 1440;
        return b - a;
      };
      // Pause proposée : aucune pour 5 h ou moins, 30 min au-delà ; elle suit les heures tant que la personne n'a pas choisi elle-même
      let choisie = !!quart;
      const proposee = () => (dur() <= 300 ? 0 : 30);
      pause.value = String(PAUSES.includes(Number(q.pause)) ? Number(q.pause) : proposee());
      pause.addEventListener('change', () => { choisie = true; });
      const travail = el('input', { class: 'entree', id: 'qu-travail', maxlength: '80', value: q.travail, autocomplete: 'off' });
      const adresse = el('input', { class: 'entree', id: 'qu-adresse', maxlength: '200', value: q.adresse, autocomplete: 'off' });
      const arrivee = el('input', { class: 'entree', id: 'qu-arrivee', maxlength: '200', value: q.arrivee || '', autocomplete: 'off' });
      const camion = el('input', { class: 'entree', id: 'qu-camion', maxlength: '40', value: q.camion || '', autocomplete: 'off' });
      const libAdresse = el('label', { for: 'qu-adresse' }, 'Adresse (facultatif)');
      const majLib = () => { libAdresse.textContent = arrivee.value.trim() ? 'Adresse de départ' : 'Adresse (facultatif)'; };
      arrivee.addEventListener('input', majLib); majLib();
      const note = el('textarea', { class: 'entree', id: 'qu-note', maxlength: '500', rows: '2' }, q.note);
      const duree = el('p', { class: 'aide-champ num', 'aria-live': 'polite' });
      const alertes = el('ul', { class: 'em-alertes', 'aria-live': 'polite' });
      const majDuree = () => {
        const brut = dur();
        const retranche = payee.checked ? 0 : Number(pause.value);
        const nuit = Number(debut.value.slice(0, 2)) * 60 + Number(debut.value.slice(3)) + brut > 1440;
        duree.textContent = `${heures(Math.max(0, brut - retranche))} payées${nuit ? ', finit le lendemain' : ''}`;
        const liste = [];
        if (brut > 300 && Number(pause.value) < 30) liste.push(SANS_PAUSE);
        for (const a of (quart && quart.alertes) || []) if (a.code !== 'sans_pause' && !liste.includes(a.texte)) liste.push(a.texte);
        vider(alertes, liste.map(t => el('li', null, el('i', { class: 'em-al', 'aria-hidden': 'true' }), t)));
        alertes.hidden = !liste.length;
      };
      const heuresChange = () => { if (!choisie) pause.value = String(proposee()); majDuree(); };
      debut.addEventListener('change', heuresChange);
      fin.addEventListener('change', heuresChange);
      pause.addEventListener('change', majDuree);
      payee.addEventListener('change', majDuree);
      majDuree();

      // Client : la liste Dossiers de l'app ; le choix remplit travail et adresses
      let clientId = q.client || '';
      const chercher = el('input', { class: 'entree', id: 'qu-client', type: 'search', autocomplete: 'off', maxlength: '60', placeholder: 'Rechercher un client' });
      const resultats = el('div', { class: 'em-clients', role: 'listbox', 'aria-label': 'Clients', hidden: true });
      const choisi = el('div', { class: 'em-client-choisi', hidden: !clientId },
        el('span', null, quart && quart.client_nom ? quart.client_nom : 'Client relié'),
        el('button', { type: 'button', class: 'bt q', on: { click: () => { clientId = ''; choisi.hidden = true; chercher.hidden = false; chercher.value = ''; chercher.focus(); } } }, 'Retirer le lien'));
      chercher.hidden = !!clientId;
      let minuteur = 0;
      const lister = async () => {
        const t = chercher.value.trim();
        if (t.length < 2) { resultats.hidden = true; return; }
        try {
          const r = await lire('/portal/espace/employes/clients?q=' + encodeURIComponent(t));
          if (chercher.value.trim() !== t) return;
          vider(resultats, r.clients.length ? r.clients.map(cl => el('button', {
            type: 'button', role: 'option', class: 'em-client-o', on: { click: () => {
              clientId = cl.id;
              travail.value = [cl.service, cl.nom].filter(Boolean).join(' ').slice(0, 80);
              if (cl.depart) adresse.value = cl.depart;
              if (cl.arrivee) arrivee.value = cl.arrivee;
              majLib();
              vider(choisi, el('span', null, cl.nom), el('button', { type: 'button', class: 'bt q', on: { click: () => { clientId = ''; choisi.hidden = true; chercher.hidden = false; chercher.focus(); } } }, 'Retirer le lien'));
              choisi.hidden = false; chercher.hidden = true; resultats.hidden = true;
            } },
          }, el('b', null, cl.nom), el('small', null, [cl.service, cl.depart].filter(Boolean).join(' · ')))) : el('p', { class: 'vide' }, 'Aucun client trouvé.'));
          resultats.hidden = false;
        } catch (e) { resultats.hidden = true; }
      };
      chercher.addEventListener('input', () => { clearTimeout(minuteur); minuteur = setTimeout(lister, 250); });

      const err = erreurBloc();
      const bouton = el('button', { type: 'submit', class: 'bt p plein' }, 'Enregistrer');
      const cle = hex(8);
      const form = el('form', { class: 'pile', novalidate: true },
        champ('qu-emp', 'Employé', choixEmp),
        el('div', { class: 'em-qh' },
          champ('qu-date', 'Date', jour), champ('qu-debut', 'Début', debut), champ('qu-fin', 'Fin', fin), champ('qu-pause', 'Pause', pause),
          el('label', { class: 'inter em-payee', for: 'qu-payee' }, el('span', null, 'Pause payée'), payee),
          duree),
        alertes,
        champ('qu-client', 'Client (facultatif)', chercher, el('div', null, choisi, resultats)),
        el('div', { class: 'em-2l' }, champ('qu-travail', 'Travail (facultatif)', travail), el('div', { class: 'champ' }, libAdresse, adresse)),
        el('div', { class: 'em-2l' }, champ('qu-arrivee', 'Adresse d’arrivée (facultatif)', arrivee), champ('qu-camion', 'Camion (facultatif)', camion)),
        champ('qu-note', 'Note pour l’employé (facultatif)', note),
        err, bouton,
        quart && !quart.employe ? el('button', { type: 'button', class: 'bt plein', on: { click: () => { f.fermer(); feuilleDonner({ s, quart, apres }); } } }, 'Donner à…') : null,
        quart && quart.modifie ? el('button', { type: 'button', class: 'bt plein q', on: { click: () => annulerModif() } }, 'Annuler la modification') : null,
        quart ? el('button', { type: 'button', class: 'bt plein q danger', on: { click: () => retirer() } }, 'Retirer ce quart') : null);
      const annulerModif = async () => {
        try {
          await envoyer('/portal/espace/quart/retirer', { id: quart.id, modification: '1' });
          change = true; f.fermer();
          annoncer('Modification annulée. Le quart publié reste en place.', { discret: true });
        } catch (e) { annoncer(e.message, { erreur: true }); }
      };
      const retirer = async () => {
        const publie = quart.etat === 'publie' || quart.modifie;
        const recu = publie && (quart.employe || (quart.ancien && quart.ancien.employe));
        const ok = await confirmer({
          titre: 'Retirer ce quart', oui: 'Retirer', danger: true,
          texte: `${jourCourt(quart.date)}, ${plage(quart)}.${recu ? ' L’employé l’a déjà reçu : il est avisé que le quart est annulé.' : ''}`,
        });
        if (!ok) return;
        try {
          const r = await envoyer('/portal/espace/quart/retirer', { id: quart.id });
          apres();
          const x = r.prevenir;
          if (x) annoncerAvis({ avis: x }, x.nom || 'employé', 'Quart retiré.'); else annoncer('Quart retiré.', { discret: true });
        } catch (e) { annoncer(e.message, { erreur: true }); }
      };
      form.addEventListener('submit', async ev => {
        ev.preventDefault();
        montrer(err, '');
        if (!jour.value) { montrer(err, 'Choisissez la date du quart.'); jour.focus(); return; }
        boutonOccupe(bouton, true);
        try {
          const r = await envoyer('/portal/espace/quart', {
            id: quart ? quart.id : '', employe: choixEmp.value, date: jour.value, debut: debut.value, fin: fin.value,
            pause: Number(pause.value), pause_payee: payee.checked, travail: travail.value.trim(), adresse: adresse.value.trim(),
            arrivee: arrivee.value.trim(), camion: camion.value.trim(), client: clientId, note: note.value.trim(), cle,
          });
          change = true;
          f.fermer();
          const avert = (r.avertissements || [])[0];
          const brouillon = !r.quart || r.quart.etat === 'brouillon';
          if (r.modification_annulee) annoncer('Modification annulée. Le quart publié reste en place.', { discret: true });
          else if (avert) annoncer(avert, { neutre: true, duree: 7000 });
          else annoncer(quart ? (brouillon ? 'Quart modifié, non publié.' : 'Quart enregistré.') : 'Quart ajouté, non publié.');
        } catch (e) {
          montrer(err, e.message);
          boutonOccupe(bouton, false);
        }
      });
      corps.append(form);
    },
  });
}

// « Donner à… » : un quart à combler à un employé. Les employés libres sur ce créneau d'abord, puis les autres
// (déjà placés, en congé, pas disponibles : le serveur refuse un conflit).
function feuilleDonner({ s, quart, apres }) {
  let fait = false;
  ouvrirFeuille({
    titre: 'Donner ce quart',
    sous: `${jourCourt(quart.date)} · ${plage(quart)}${quart.travail ? ' · ' + quart.travail : ''}`,
    focusChamp: false,
    apres: () => { if (fait) apres(); },
    construire(corps, f) {
      const zone = el('div', { class: 'em-donner-liste' }, squelette(3));
      corps.append(zone);
      const donner = async (e, bt) => {
        boutonOccupe(bt, true);
        try {
          const r = await envoyer('/portal/espace/quart/attribuer', { id: quart.id, employe: e.id, cle: hex(8) });
          fait = true;
          f.fermer();
          if (r.envoi) annoncerAvis({ envoi: r.envoi }, e.nom, `Quart donné à ${prenom(e.nom)}.`);
          else annoncer(`Quart donné à ${prenom(e.nom)}. Il lui sera envoyé avec l’horaire.`);
        } catch (er) { annoncer(er.message, { erreur: true }); boutonOccupe(bt, false); }
      };
      lire(`/portal/espace/employes/journee?date=${quart.date}&debut=${quart.debut}&fin=${quart.fin}`).then(r => {
        const libres = r.libres.map(x => ({ ...x, note: x.precise ? 'Disponible' : 'Disponibilités non indiquées' }));
        const autres = [...r.places.map(x => ({ ...x, note: 'Déjà placé', bloque: true })),
          ...r.indisponibles.map(x => ({ ...x, note: x.raison === 'conge' ? 'En congé' : 'Pas disponible', bloque: x.raison === 'conge' }))];
        const ligne = x => el('div', { class: 'em-don' + (x.bloque ? ' gris' : '') },
          el('div', { class: 'tx' }, el('b', null, x.nom), el('span', null, x.note)),
          el('button', { type: 'button', class: 'bt' + (x.bloque ? '' : ' p'), disabled: !!x.bloque, on: { click: ev => donner(x, ev.currentTarget) } }, 'Donner'));
        vider(zone,
          libres.length ? el('div', { class: 'em-jo-g' }, el('small', null, `Libres sur ce créneau (${libres.length})`), libres.map(ligne)) : el('p', { class: 'vide' }, 'Aucun employé libre sur ce créneau.'),
          autres.length ? el('div', { class: 'em-jo-g' }, el('small', null, `Autres (${autres.length})`), autres.map(ligne)) : null);
      }).catch(e => vider(zone, el('p', { class: 'vide' }, e.message)));
    },
  });
}

// ─── Équipe ────────────────────────────────────────────────────────────────
async function equipe(zone, L, vivant) {
  const charger = async () => {
    try {
      const s = await lire('/portal/espace/employes?semaine=' + lundiDe(aujourdHui()));
      if (!vivant()) return;
      dessinerEquipe(zone, s, charger);
    } catch (e) { if (vivant()) erreurEcran(zone, e, charger); }
  };
  await charger();
}

const COMPTES = {
  actif: ['Compte actif', 'ok'], invite: ['Invitation envoyée', 'att'], aucun: ['Pas encore invité', 'gris'], coupe: ['Accès coupé', 'gris'],
};
const pastilleCompte = e => { const [t, sorte] = COMPTES[e.compte] || COMPTES.aucun; return pastille(t, sorte); };
const dateCourte = iso => (iso ? jourCourt(iso.slice(0, 10)) : '');
const point = t => (t.endsWith('.') ? t : t + '.');      // « … 12 déc. » finit déjà par un point
const taux = e => (e.taux_cents ? `${argent(e.taux_cents)} / h` : '');

function dessinerEquipe(zone, s, charger) {
  etatTextos = !!s.textos;
  compterConges((s.conges || []).filter(c => c.etat === 'demande').length);
  const enAttente = s.employes.filter(e => e.compte === 'invite').length;
  const inviter = () => el('button', { type: 'button', class: 'bt p', on: { click: () => feuilleInviter(charger) } }, 'Inviter un employé');
  const ouvrir = e => feuilleEmploye({ employe: e, apres: charger });
  const raccourcis = () => el('nav', { class: 'carte em-raccourcis tel-seul', 'aria-label': 'Congés et paie' },
    enCarre(el('a', { class: 'menu-l', href: '#employes/conges' }, icone('drapeau'),
      el('div', null, el('b', null, 'Congés'),
        el('span', { class: congesATraiter ? 'em-r-att' : null }, congesATraiter ? pluriel(congesATraiter, 'demande à décider', 'demandes à décider') : 'Demandes et congés acceptés')),
      congesATraiter ? el('small', { class: 'num vues-n', 'aria-hidden': 'true' }, nombre(congesATraiter)) : null,
      icone('chev', 'ch')), '#F57C1F'),
    enCarre(el('a', { class: 'menu-l', href: '#employes/paie' }, icone('argent'),
      el('div', null, el('b', null, 'Paie'), el('span', null, 'Heures et paie de la période')), icone('chev', 'ch')), '#28B54C'));
  if (!s.employes.length) {
    vider(zone, raccourcis(), carte('Équipe', { id: 'eq-l' }, el('div', { class: 'em-vide-eq' },
      el('b', null, 'Aucun employé'),
      el('p', null, 'Chaque employé reçoit un lien d’invitation, crée son compte et consulte son horaire sur son téléphone.'),
      inviter())));
    return;
  }
  const tableau = el('table', { class: 'tab' },
    el('thead', null, el('tr', null, ['Employé', 'Poste', 'Taux horaire', 'Disponibilités', 'Compte'].map(x => el('th', { scope: 'col' }, x)))),
    el('tbody', null, s.employes.map(e => el('tr', { class: 'cliquable', on: { click: () => ouvrir(e) } },
      el('td', null, el('span', { class: 'em-nm-av' }, avatar(e, 'p'), el('button', { type: 'button', class: 'nm em-nm-b', on: { click: ev => { ev.stopPropagation(); ouvrir(e); } } }, e.nom))),
      el('td', null, e.poste || '—'),
      el('td', { class: 'num nw' }, taux(e) || '—'),
      el('td', { class: 'sb' }, resumeDispos(e.dispos)),
      el('td', null, pastilleCompte(e))))));
  const liste = el('div', null, s.employes.map(e => el('button', { type: 'button', class: 'em-el eq', on: { click: () => ouvrir(e) } },
    avatar(e),
    el('div', { class: 'tx' }, el('b', null, e.nom),
      el('span', null, [e.poste || 'Employé', taux(e)].filter(Boolean).join(' · ')),
      el('span', { class: 'sb' }, resumeDispos(e.dispos))),
    pastilleCompte(e))));
  vider(zone, raccourcis(), el('div', { class: 'cl-zone' }, carte('Équipe', { compte: s.employes.length, id: 'eq-l', droite: inviter() },
    enAttente ? el('p', { class: 'em-eq-note' }, `${pluriel(enAttente, 'invitation', 'invitations')} en attente de création du compte.`) : null,
    el('div', { class: 'cl-tableau' }, tableau),
    el('div', { class: 'cl-liste' }, liste))));
}

// « Inviter un employé » : le nom suffit (cellulaire pour lui texter le lien) ; l'employé remplit le reste.
function feuilleInviter(charger) {
  let cree = false;
  ouvrirFeuille({
    titre: 'Inviter un employé',
    sous: 'L’employé reçoit un lien pour créer son compte.',
    apres: () => { if (cree) charger(); },
    construire(corps, f) {
      const nom = el('input', { class: 'entree', id: 'in-nom', maxlength: '60', autocapitalize: 'words', autocomplete: 'off', required: true });
      const tel = el('input', { class: 'entree', id: 'in-tel', type: 'tel', inputmode: 'tel', maxlength: '40', autocomplete: 'off', placeholder: '819 555-0123' });
      const poste = el('input', { class: 'entree', id: 'in-poste', maxlength: '40', list: 'in-postes', autocomplete: 'off' });
      const postes = el('datalist', { id: 'in-postes' }, POSTES.map(p => el('option', { value: p })));
      const tx = el('input', { class: 'entree num', id: 'in-taux', inputmode: 'decimal', maxlength: '8', placeholder: '22,00', autocomplete: 'off' });
      const err = erreurBloc();
      const b = el('button', { type: 'submit', class: 'bt p plein' }, 'Créer l’invitation');
      const cle = hex(8);
      const form = el('form', { class: 'pile', novalidate: true },
        champ('in-nom', 'Nom', nom),
        champ('in-tel', 'Cellulaire', tel),
        el('div', { class: 'em-2' }, champ('in-poste', 'Poste', poste, postes), champ('in-taux', 'Taux horaire ($)', tx)),
        err, b);
      form.addEventListener('submit', async ev => {
        ev.preventDefault();
        montrer(err, '');
        if (!nom.value.trim()) { montrer(err, 'Écrivez le nom de l’employé.'); nom.focus(); return; }
        const t = tx.value.trim().replace(/\s/g, '').replace(',', '.');
        if (t && !/^\d{1,3}(\.\d{1,2})?$/.test(t)) { montrer(err, 'Écrivez le taux horaire, par exemple 22,50.'); tx.focus(); return; }
        boutonOccupe(b, true);
        try {
          const r = await envoyer('/portal/espace/employe', {
            nom: nom.value.trim(), telephone: tel.value.trim(), poste: poste.value.trim(), taux_cents: t ? Math.round(Number(t) * 100) : 0, cle,
          });
          cree = true;
          const inv = await envoyer('/portal/espace/employe/invitation', { id: r.employe.id, envoyer: etatTextos ? '1' : '' });
          f.fermer();
          feuilleLien(inv, r.employe, charger);
        } catch (e) { montrer(err, e.message); boutonOccupe(b, false); }
      });
      corps.append(form);
    },
  });
}

// Le lien d'invitation (ou de nouveau mot de passe) : texto, partage ou copie.
function feuilleLien(r, employe, apres = null) {
  const qui = prenom(employe.nom);
  const reinit = r.compte === 'actif';
  const parTexto = r.envoi === 'texto_commerce';
  ouvrirFeuille({
    titre: reinit ? 'Nouveau mot de passe' : 'Invitation prête',
    focusChamp: false,
    apres,
    construire(corps) {
      const partager = navigator.share && !ordi()
        ? el('button', {
          type: 'button', class: 'bt plein',
          on: { click: async () => { try { await navigator.share({ text: r.texte }); } catch (e) { /* annulé */ } } },
        }, icone('partager'), 'Partager') : null;
      const texter = !parTexto && r.sms_url && !ordi();
      corps.append(
        el('div', { class: 'em-lien-tete' },
          el('b', null, parTexto ? `Lien envoyé par texto à ${qui}` : reinit ? `Lien de nouveau mot de passe pour ${qui}` : `Lien d’invitation pour ${qui}`),
          el('p', null, reinit ? 'Valable 7 jours, une seule utilisation. Ses autres appareils seront déconnectés.' : 'Valable 7 jours, une seule utilisation.')),
        el('div', { class: 'em-lien' }, icone('lien'), el('span', null, r.lien.replace(/^https:\/\//, ''))),
        el('div', { class: 'rangee-bt em-lien-bts' },
          texter ? el('a', { class: 'bt p plein', href: r.sms_url }, icone('sms'), `Texter à ${qui}`) : null,
          partager,
          el('button', {
            type: 'button', class: 'bt plein' + (!parTexto && !texter && !partager ? ' p' : ''),
            on: { click: async () => annoncerCopie(await copier(r.texte)) },
          }, icone('copier'), 'Copier le message')));
    },
  });
}

function feuilleEmploye({ employe, apres }) {
  let change = false;
  ouvrirFeuille({
    titre: employe.nom,
    focusChamp: false,
    sous: [employe.poste, taux(employe)].filter(Boolean).join(' · '),
    apres: () => { if (change) apres(); },
    construire(corps, f) {
      const x = employe;
      // Le compte de l'employé, d'abord : c'est ce que le patron vient voir le plus souvent
      const lienBt = (texte, nouveau, classe = 'bt') => el('button', {
        type: 'button', class: classe,
        on: {
          click: async e => {
            const b = e.currentTarget;
            boutonOccupe(b, true);
            try {
              const r = await envoyer('/portal/espace/employe/invitation', { id: x.id, envoyer: etatTextos ? '1' : '', nouveau: nouveau ? '1' : '' });
              change = true;
              boutonOccupe(b, false);
              f.fermer();
              feuilleLien(r, x);
            } catch (er) { annoncer(er.message, { erreur: true }); boutonOccupe(b, false); }
          },
        },
      }, texte);
      const couper = el('button', {
        type: 'button', class: 'bt q danger', on: {
          click: async () => {
            if (!await confirmer({ titre: 'Couper l’accès', texte: `${x.nom} est déconnecté partout et ne peut plus se connecter. Un nouveau lien lui redonne l’accès.`, oui: 'Couper l’accès', danger: true })) return;
            try { await envoyer('/portal/espace/employe/acces/couper', { id: x.id }); annoncer('Accès coupé.', { discret: true }); apres(); } catch (e) { annoncer(e.message, { erreur: true }); }
          },
        },
      }, 'Couper l’accès');
      // Le lien d'invitation vaut 7 jours (comme au serveur) : passé ce délai, on en envoie un nouveau
      const envoyeLe = x.invite_le ? new Date(x.invite_le).getTime() : 0;
      const expire = !!envoyeLe && envoyeLe + 7 * 864e5 < maintenant().getTime();
      const finLien = envoyeLe ? isoJour(new Date(envoyeLe + 7 * 864e5)) : '';
      const etats = {
        aucun: [`Aucun compte. Le lien d’invitation permet à ${prenom(x.nom)} de créer son compte.`, [lienBt('Inviter', false, 'bt p')]],
        invite: expire
          ? [`Lien envoyé le ${dateCourte(x.invite_le)}, expiré.`, [lienBt('Envoyer un nouveau lien', false, 'bt p')]]
          : [point(`Lien envoyé le ${dateCourte(x.invite_le)}, valable jusqu’au ${dateCourte(finLien)}`), [lienBt('Renvoyer le lien', false), lienBt('Nouveau lien', true, 'bt q')]],
        actif: [`${point(`Compte créé le ${dateCourte(x.compte_le)}`)} ${x.courriel_confirme ? `Courriel confirmé : en cas d’oubli, ${prenom(x.nom)} change son mot de passe seul.` : 'Connexion avec le cellulaire ou le courriel.'}`, [lienBt('Mot de passe oublié', true), couper]],
        coupe: [`${prenom(x.nom)} ne peut plus se connecter. Un nouveau lien lui redonne l’accès.`, [lienBt('Rouvrir l’accès', true, 'bt p')]],
      };
      const [texteC, bts] = etats[x.compte] || etats.aucun;
      corps.append(el('div', { class: 'em-acces' },
        el('div', { class: 'em-acces-t' }, el('b', null, 'Accès à l’app'), pastilleCompte(x)),
        el('small', null, texteC),
        el('div', { class: 'bts' }, bts)));

      const nom = el('input', { class: 'entree', id: 'ep-nom', maxlength: '60', value: x.nom, autocapitalize: 'words', autocomplete: 'off', required: true });
      const tel = el('input', { class: 'entree', id: 'ep-tel', type: 'tel', inputmode: 'tel', maxlength: '40', value: x.telephone ? x.telephone.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '$1 $2-$3') : '', autocomplete: 'off' });
      const courriel = el('input', { class: 'entree', id: 'ep-courriel', type: 'email', inputmode: 'email', maxlength: '254', value: x.courriel, autocapitalize: 'none', autocomplete: 'off' });
      const poste = el('input', { class: 'entree', id: 'ep-poste', maxlength: '40', value: x.poste, list: 'ep-postes', autocomplete: 'off' });
      const postes = el('datalist', { id: 'ep-postes' }, POSTES.map(p => el('option', { value: p })));
      const tx = el('input', { class: 'entree num', id: 'ep-taux', inputmode: 'decimal', maxlength: '8', value: x.taux_cents ? (x.taux_cents / 100).toFixed(2).replace('.', ',') : '', placeholder: '22,00', autocomplete: 'off' });
      // Disponibilités : une ligne par jour (case + de / à)
      const d = x.dispos || {};
      const lignes = JOURS.map((nomJ, i) => {
        const p = (d[i] || [])[0] || '';
        const coche = el('input', { type: 'checkbox', id: 'ep-j' + i, checked: x.dispos ? !!p : i < 5 });
        const de = selectHeure('ep-de' + i, p ? p.slice(0, 5) : '07:00', { pas: 30, label: `${nomJ}, de` });
        const a = selectHeure('ep-a' + i, p ? p.slice(6) : '18:00', { pas: 30, label: `${nomJ}, à` });
        const maj = () => { de.disabled = a.disabled = !coche.checked; };
        coche.addEventListener('change', maj); maj();
        return { i, coche, de, a, n: el('div', { class: 'em-dj' }, el('label', { for: 'ep-j' + i }, coche, nomJ), de, el('span', null, 'à'), a) };
      });
      const err = erreurBloc();
      const bouton = el('button', { type: 'submit', class: 'bt p plein' }, 'Enregistrer');
      const cle = hex(8);
      const form = el('form', { class: 'pile', novalidate: true },
        champ('ep-nom', 'Nom', nom),
        el('div', { class: 'em-2' }, champ('ep-tel', 'Cellulaire', tel), champ('ep-courriel', 'Courriel', courriel)),
        el('div', { class: 'em-2' }, champ('ep-poste', 'Poste', poste, postes), champ('ep-taux', 'Taux horaire ($)', tx)),
        el('fieldset', { class: 'champ' }, el('legend', { class: 'lb' }, 'Disponibilités habituelles'),
          el('div', { class: 'em-dispos' }, lignes.map(l => l.n))),
        err, bouton);
      form.addEventListener('submit', async ev => {
        ev.preventDefault();
        montrer(err, '');
        if (!nom.value.trim()) { montrer(err, 'Écrivez le nom de l’employé.'); nom.focus(); return; }
        const t = tx.value.trim().replace(/\s/g, '').replace(',', '.');
        if (t && !/^\d{1,3}(\.\d{1,2})?$/.test(t)) { montrer(err, 'Écrivez le taux horaire, par exemple 22,50.'); tx.focus(); return; }
        const dispos = {};
        for (const l of lignes) if (l.coche.checked) {
          if (l.de.value >= l.a.value) { montrer(err, `Vérifiez les heures du ${JOURS[l.i].toLowerCase()}.`); l.de.focus(); return; }
          dispos[l.i] = [`${l.de.value}-${l.a.value}`];
        }
        boutonOccupe(bouton, true);
        try {
          await envoyer('/portal/espace/employe', {
            id: x.id, nom: nom.value.trim(), telephone: tel.value.trim(), courriel: courriel.value.trim(),
            poste: poste.value.trim(), taux_cents: t ? Math.round(Number(t) * 100) : 0, dispos, cle,
          });
          change = true;
          f.fermer();
          annoncer('Fiche enregistrée.');
        } catch (e) { montrer(err, e.message); boutonOccupe(bouton, false); }
      });
      corps.append(form, el('button', {
        type: 'button', class: 'bt plein q danger', on: {
          click: async () => {
            if (!await confirmer({ titre: 'Retirer de l’équipe', texte: `${x.nom} quitte la liste ; ses quarts à venir reprennent « à combler », non publiés, et son accès est coupé. Ses heures passées restent dans la paie.`, oui: 'Retirer', danger: true })) return;
            try { const r = await envoyer('/portal/espace/employe/retirer', { id: x.id }); annoncer(r.quarts_a_combler ? `Employé retiré. ${pluriel(r.quarts_a_combler, 'quart à combler', 'quarts à combler')}, non publié${r.quarts_a_combler > 1 ? 's' : ''}.` : 'Employé retiré.', { discret: true }); apres(); } catch (e) { annoncer(e.message, { erreur: true }); }
          },
        },
      }, 'Retirer de l’équipe'));
    },
  });
}

// ─── Congés ────────────────────────────────────────────────────────────────
// Les demandes à traiter (toutes) et les congés acceptés des 4 prochaines semaines : le serveur donne, pour
// une semaine, les demandes en attente et les congés acceptés qui la touchent. Chaque congé montre les quarts
// de l'employé pendant ces jours (lus dans les mêmes semaines) : « Quart prévu » avant de décider,
// « Quart à réassigner » une fois accepté, avec un lien vers la semaine.
async function conges(zone, L, vivant) {
  const charger = async () => {
    try {
      const L0 = lundiDe(aujourdHui());
      const semaines = await Promise.all([0, 7, 14, 21].map(n => lire('/portal/espace/employes?semaine=' + plusJours(L0, n))));
      if (!vivant()) return;
      const tous = new Map();
      for (const r of semaines) for (const c of r.conges || []) tous.set(c.id, c);
      dessinerConges(zone, semaines[0], [...tous.values()], charger, semaines.flatMap(r => r.quarts || []));
    } catch (e) { if (vivant()) erreurEcran(zone, e, charger); }
  };
  await charger();
}

function dessinerConges(zone, s, liste, charger, quarts = []) {
  etatTextos = !!s.textos;
  const emp = Object.fromEntries(s.employes.map(e => [e.id, e]));
  const nomDe = c => (emp[c.employe] || {}).nom || 'Employé retiré';
  const auj = aujourdHui();
  const parDate = (a, b) => (a.du < b.du ? -1 : a.du > b.du ? 1 : 0);
  const demandes = liste.filter(c => c.etat === 'demande').sort(parDate);
  const acceptes = liste.filter(c => c.etat === 'accepte' && c.au >= auj).sort(parDate);
  compterConges(demandes.length);
  const decisions = new Set();
  const decider = async (c, decision, bt) => {
    if (decisions.has(c.id)) return false;
    decisions.add(c.id);
    boutonOccupe(bt, true);
    try {
      const r = await envoyer('/portal/espace/conge/decider', { id: c.id, decision });
      if (decision === 'accepte') {
        const revoir = r.quarts_a_revoir || [];
        annoncerAvis(r, nomDe(c), 'Congé accepté.');
        if (revoir.length) feuilleARevoir({ s, conge: c, quarts: revoir, nom: nomDe(c), apres: charger });
      } else annoncerAvis(r, nomDe(c), 'Congé refusé.');
      charger();
      return true;
    } catch (e) { decisions.delete(c.id); annoncer(e.message, { erreur: true }); boutonOccupe(bt, false); return false; }
  };
  // Les quarts de l'employé pendant le congé : à savoir avant d'accepter, à réassigner une fois accepté
  const pendant = c => quarts.filter(q => q.employe === c.employe && q.date <= c.au &&
    (c.du <= q.date || (q.fin <= q.debut && q.fin !== '00:00' && plusJours(q.date, 1) === c.du)))
    .sort((a, b) => (a.date + a.debut < b.date + b.debut ? -1 : 1));
  const ligneQuarts = c => {
    const t = pendant(c);
    const debutLu = lundiDe(aujourdHui());
    const incomplet = c.du <= debutLu || c.au > plusJours(debutLu, 27);
    if (incomplet && !t.length) return el('span', { class: 'sb' }, 'Horaire partiel. Vérifiez les quarts de cette période.');
    if (!t.length) return null;
    const accepte = c.etat === 'accepte';
    const texte = t.length === 1
      ? `${accepte ? 'Quart à réassigner' : 'Quart prévu'} : ${jourCourt(t[0].date)}, ${plage(t[0])}${t[0].travail ? ' · ' + t[0].travail : ''}`
      : `${t.length} ${accepte ? 'quarts à réassigner' : 'quarts prévus pendant ce congé'}`;
    // Dans la rangée, du texte seulement (toute la rangée ouvre les détails) ; les liens vers la semaine
    // sont dans la feuille des détails
    return el('span', { class: 'sb num em-co-q' + (accepte ? ' a-revoir' : '') }, texte + (incomplet ? ' · Horaire partiel' : ''));
  };
  // retour : rouvre les détails quand le patron revient sur sa décision (« Retour » de la confirmation)
  const annuler = async (c, retour = null) => {
    if (!await confirmer({ titre: 'Annuler le congé', texte: `Le congé de ${nomDe(c)} (${dates(c)}) est annulé et l’employé en est prévenu. Ses quarts ne sont pas rétablis.`, oui: 'Annuler le congé', danger: true })) {
      if (retour) retour();
      return;
    }
    try {
      const r = await envoyer('/portal/espace/conge/annuler', { id: c.id });
      annoncerAvis(r, nomDe(c), 'Congé annulé.');
      charger();
    } catch (e) { annoncer(e.message, { erreur: true }); }
  };

  // Toucher une demande (ou un congé accepté) : ses détails en grand dans une feuille (Yacine, 11 déc. :
  // « c'est écrit en petit ») : les dates en toutes lettres, le motif complet, les quarts touchés avec un
  // lien vers leur semaine, appeler ou texter l'employé, puis Accepter / Refuser ou « Annuler le congé ».
  const ouvrirConge = c => {
    const e = emp[c.employe] || { nom: nomDe(c) };
    const demande = c.etat === 'demande';
    const t = pendant(c);
    const n = joursEntre(c.du, c.au) + 1;
    const dans = joursEntre(auj, c.du);
    const quandDebut = c.du <= auj && auj <= c.au ? 'En cours' : dans === 1 ? 'Commence demain' : dans > 1 ? `Commence dans ${dans} jours` : 'Passé';
    const majuscule = x => x.charAt(0).toUpperCase() + x.slice(1);
    ouvrirFeuille({
      titre: demande ? 'Demande de congé' : 'Congé accepté',
      focusChamp: false,
      construire(corps, f) {
        const contact = [e.poste, e.telephone ? telephone(e.telephone) : ''].filter(Boolean).join(' · ');
        corps.append(
          el('div', { class: 'co-tete' }, avatar(e, 'g'),
            el('div', null, el('b', null, nomDe(c)), contact ? el('span', null, contact) : null)),
          el('div', { class: 'co-dates' + (demande ? ' att' : '') },
            c.du === c.au
              ? el('b', null, majuscule(jourLong(c.du)))
              : [el('b', null, `Du ${jourLong(c.du)}`), el('b', null, `au ${jourLong(c.au)}`)],
            el('span', null, `${n} ${n > 1 ? 'jours' : 'jour'} · ${quandDebut}`)),
          el('section', { class: 'co-bloc' }, el('h3', null, 'Motif'),
            c.motif ? el('p', { class: 'co-motif' }, c.motif) : el('p', { class: 'co-vide' }, 'Aucun motif écrit.')),
          el('section', { class: 'co-bloc' }, el('h3', null, !t.length ? 'Quarts' : demande ? 'Quarts prévus ces jours-là' : 'Quarts à réassigner'),
            t.length
              ? el('div', { class: 'co-quarts' }, t.map(q => el('a', { class: 'co-q', href: '#employes/horaire/' + q.date },
                el('div', null, el('b', { class: 'num' }, `${jourCourt(q.date)} · ${plage(q)}`), q.travail ? el('span', null, q.travail) : null),
                icone('chev', 'ch'))))
              : el('p', { class: 'co-vide' }, 'Aucun quart prévu ces jours-là.')),
          c.quand ? el('p', { class: 'co-quand' }, `${demande ? 'Demandé' : 'Accepté'} ${quandPhrase(c.quand)}`) : null,
          e.telephone ? el('div', { class: 'duo' },
            el('a', { class: 'bt', href: 'tel:' + e.telephone }, icone('tel'), 'Appeler'),
            el('a', { class: 'bt', href: 'sms:' + e.telephone }, icone('sms'), 'Texto')) : null);
        if (demande) {
          const accepter = el('button', { type: 'button', class: 'bt p plein' }, 'Accepter');
          const refuser = el('button', { type: 'button', class: 'bt plein' }, 'Refuser');
          accepter.addEventListener('click', async () => { if (await decider(c, 'accepte', accepter)) f.fermer(); });
          refuser.addEventListener('click', async () => { if (await decider(c, 'refuse', refuser)) f.fermer(); });
          corps.append(el('div', { class: 'rangee-bt' }, accepter, refuser));
        } else {
          corps.append(el('div', { class: 'rangee-bt' }, el('button', {
            type: 'button', class: 'bt plein danger', on: { click: () => annuler(c, () => ouvrirConge(c)) },
          }, 'Annuler le congé')));
        }
      },
    });
  };
  const tx = c => el('button', { type: 'button', class: 'tx em-co-ouvrir', 'aria-haspopup': 'dialog', on: { click: () => ouvrirConge(c) } },
    el('b', null, nomDe(c), icone('chev', 'em-co-ch')),
    el('span', { class: 'num' }, dates(c) + (c.motif ? ` · ${c.motif}` : '')),
    ligneQuarts(c),
    c.etat === 'demande' && c.quand ? el('span', { class: 'sb' }, `Demandé le ${dateCourte(c.quand)}`) : null);
  vider(zone,
    carte('Demandes à traiter', { compte: demandes.length, id: 'co-d' },
      demandes.length ? demandes.map(c => el('div', { class: 'em-co' }, tx(c),
        el('div', { class: 'bts' },
          el('button', { type: 'button', class: 'bt', 'aria-label': `Refuser le congé de ${nomDe(c)}, ${dates(c)}`, on: { click: e => decider(c, 'refuse', e.currentTarget) } }, 'Refuser'),
          el('button', { type: 'button', class: 'bt p', 'aria-label': `Accepter le congé de ${nomDe(c)}, ${dates(c)}`, on: { click: e => decider(c, 'accepte', e.currentTarget) } }, 'Accepter'))))
        : el('p', { class: 'vide' }, 'Aucune demande à traiter.')),
    carte('Congés acceptés', { compte: acceptes.length, id: 'co-a', droite: el('button', { type: 'button', class: 'bt', on: { click: () => feuilleAjoutConge({ s, apres: charger }) } }, icone('ajout'), 'Ajouter un congé') },
      acceptes.length ? acceptes.map(c => el('div', { class: 'em-co' }, tx(c),
        el('div', { class: 'bts' }, pastille('Accepté', 'ok'),
          el('button', { type: 'button', class: 'bt', on: { click: () => annuler(c) } }, 'Annuler le congé'))))

        : el('p', { class: 'vide' }, 'Aucun congé accepté pour les 4 prochaines semaines.')));
}

// Après un congé accepté : les quarts de l'employé pendant le congé, à mettre « à combler » (un par un ou tous)
function feuilleARevoir({ s, conge, quarts, nom, apres }) {
  let change = false;
  ouvrirFeuille({
    titre: 'Quarts pendant le congé',
    sous: `${nom} · ${dates(conge)}`,
    focusChamp: false,
    apres: () => { if (change) apres(); },
    construire(corps, f) {
      const restants = new Map(quarts.map(q => [q.id, q]));
      const zone = el('div', { class: 'em-revoir' });
      corps.append(zone);
      const mettre = async (ids, bts) => {
        bts.forEach(b => boutonOccupe(b, true));
        try {
          const r = await envoyer('/portal/espace/quarts/a-combler', { ids });
          change = true;
          ids.forEach(i => restants.delete(i));
          annoncer(`${pluriel(r.a_combler ?? ids.length, 'quart repris', 'quarts repris')} à combler, non publié${(r.a_combler ?? ids.length) > 1 ? 's' : ''}.`, { discret: true });
          if (!restants.size) f.fermer(); else dessiner();
        } catch (e) { annoncer(e.message, { erreur: true }); bts.forEach(b => boutonOccupe(b, false)); }
      };
      const dessiner = () => {
        const liste = [...restants.values()];
        const tous = el('button', { type: 'button', class: 'bt p plein', on: { click: ev => mettre(liste.map(q => q.id), [ev.currentTarget]) } },
          liste.length > 1 ? 'Tout mettre à combler' : 'Mettre à combler');
        vider(zone,
          el('p', { class: 'em-aide' }, 'Ces quarts tombent pendant le congé. Mis à combler, ils reviennent en brouillon, sans employé, et l’employé est prévenu à la publication.'),
          liste.map(q => el('div', { class: 'em-don' },
            el('div', { class: 'tx' }, el('b', null, jourCourt(q.date)), el('span', null, `${plage(q)}${q.travail ? ' · ' + q.travail : ''}`)),
            el('button', { type: 'button', class: 'bt', on: { click: ev => mettre([q.id], [ev.currentTarget]) } }, 'Mettre à combler'))),
          liste.length > 1 ? tous : null,
          el('button', { type: 'button', class: 'bt plein q', on: { click: () => f.fermer() } }, 'Laisser tel quel'));
      };
      dessiner();
    },
  });
}

// Le patron entre un congé lui-même (accepté d'office, l'employé en est prévenu)
function feuilleAjoutConge({ s, apres }) {
  let fait = false;
  ouvrirFeuille({
    titre: 'Ajouter un congé',
    focusChamp: false,
    apres: () => { if (fait) apres(); },
    construire(corps, f) {
      const auj = aujourdHui();
      const choix = el('select', { class: 'entree', id: 'cg-emp' }, s.employes.map(e => el('option', { value: e.id }, e.nom)));
      const du = el('input', { class: 'entree', id: 'cg-du', type: 'date', value: auj, required: true });
      const au = el('input', { class: 'entree', id: 'cg-au', type: 'date', value: auj, required: true });
      du.addEventListener('change', () => { if (au.value < du.value) au.value = du.value; });
      const motif = el('input', { class: 'entree', id: 'cg-motif', type: 'text', maxlength: 120, autocomplete: 'off' });
      const err = erreurBloc();
      const bouton = el('button', { type: 'submit', class: 'bt p plein' }, 'Ajouter le congé');
      const cle = hex(8);
      corps.append(el('form', { class: 'pile', novalidate: true,
        on: { submit: async ev => {
          ev.preventDefault();
          montrer(err, '');
          if (!choix.value) { montrer(err, 'Choisissez un employé.'); return; }
          if (!du.value || !au.value || au.value < du.value) { montrer(err, 'Choisissez des dates valides.'); return; }
          boutonOccupe(bouton, true);
          try {
            const r = await envoyer('/portal/espace/conge/ajouter', { employe: choix.value, du: du.value, au: au.value, motif: motif.value.trim(), cle });
            fait = true;
            f.fermer();
            const e = s.employes.find(x => x.id === choix.value) || { nom: '' };
            annoncerAvis(r, e.nom, 'Congé ajouté.');
            if ((r.quarts_a_revoir || []).length) feuilleARevoir({ s, conge: r.conge, quarts: r.quarts_a_revoir, nom: e.nom, apres });
          } catch (er) { montrer(err, er.message); boutonOccupe(bouton, false); }
        } } },
        champ('cg-emp', 'Employé', choix),
        el('div', { class: 'em-2l' }, champ('cg-du', 'Du', du), champ('cg-au', 'Au', au)),
        champ('cg-motif', 'Motif (facultatif)', motif),
        err, bouton));
    },
  });
}

// ─── Paie ──────────────────────────────────────────────────────────────────
function periodes() {
  const auj = aujourdHui();
  const L = lundiDe(auj);
  const [a, m] = auj.split('-').map(Number);
  const debutMois = `${a}-${String(m).padStart(2, '0')}-01`;
  const moisAvant = m === 1 ? `${a - 1}-12-01` : `${a}-${String(m - 1).padStart(2, '0')}-01`;
  return [
    ['deux', 'Deux dernières semaines', plusJours(L, -14), plusJours(L, -1)],
    ['derniere', 'Semaine dernière', plusJours(L, -7), plusJours(L, -1)],
    ['cette', 'Cette semaine', L, plusJours(L, 6)],
    ['mois', 'Mois dernier', moisAvant, plusJours(debutMois, -1)],
  ];
}

async function paie(zone, L, vivant) {
  const P = periodes();
  let choix = P[0];
  const puces = el('div', { class: 'puces', role: 'group', 'aria-label': 'Période' });
  const corps = el('div', null, squelette(4));
  const charger = async () => {
    for (const b of puces.children) b.setAttribute('aria-pressed', String(b.dataset.k === choix[0]));
    try {
      const r = await lire(`/portal/espace/employes/paie?du=${choix[2]}&au=${choix[3]}`);
      if (!vivant()) return;
      dessinerPaie(corps, r);
    } catch (e) { if (vivant()) erreurEcran(corps, e, charger); }
  };
  for (const p of P) puces.append(el('button', { type: 'button', dataset: { k: p[0] }, on: { click: () => { choix = p; charger(); } } }, p[1]));
  vider(zone, puces, corps);
  await charger();
}

function dessinerPaie(zone, r) {
  const t = r.total || {};
  const lignes = r.employes || [];
  const titre = `Du ${jourCourt(r.du)} au ${jourCourt(r.au)}`;
  if (!lignes.length) {
    vider(zone, carte(titre, { id: 'pa-t' }, el('p', { class: 'vide' }, 'Aucun quart publié pendant cette période.')));
    return;
  }
  const libHeures = ({ pointe: 'Heures pointées', mixte: 'Heures prévues et pointées' })[t.source] || 'Heures prévues';
  const exporter = () => {
    const sep = ';';
    const n = v => String(v).replace('.', ',');
    const rangs = [['Employé', 'Poste', 'Quarts', libHeures, 'Heures supplémentaires', 'Taux horaire', 'Paie brute estimée'].join(sep)]
      .concat(lignes.map(l => [l.nom, l.poste || '', l.quarts, n((l.minutes / 60).toFixed(2)), n((l.minutes_sup / 60).toFixed(2)), n((l.taux_cents / 100).toFixed(2)), n((l.brut_cents / 100).toFixed(2))]
        .map(v => (/[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(sep)));
    const blob = new Blob(['﻿' + rangs.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `paie-${r.du}-au-${r.au}.csv`, hidden: true });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  };
  const quartsTotal = lignes.reduce((x, l) => x + l.quarts, 0);
  const tableau = el('table', { class: 'tab' },
    el('thead', null, el('tr', null,
      el('th', { scope: 'col' }, 'Employé'),
      ['Quarts', libHeures, 'Heures sup.', 'Taux horaire', 'Paie brute estimée'].map(x => el('th', { scope: 'col', class: 'nb' }, x)))),
    el('tbody', null, lignes.map(l => el('tr', null,
      el('td', null, el('span', { class: 'nm' }, l.nom), l.poste ? el('div', { class: 'sb' }, l.poste) : null),
      el('td', { class: 'nb num' }, nombre(l.quarts)),
      el('td', { class: 'nb num' }, heures(l.minutes)),
      el('td', { class: 'nb num' + (l.minutes_sup ? ' em-sup' : '') }, l.minutes_sup ? heures(l.minutes_sup) : '—'),
      el('td', { class: 'nb num' }, l.taux_cents ? argent(l.taux_cents) : '—'),
      el('td', { class: 'nb num' }, argent(l.brut_cents))))),
    el('tfoot', null, el('tr', null,
      el('td', null, 'Total'),
      el('td', { class: 'nb num' }, nombre(quartsTotal)),
      el('td', { class: 'nb num' }, heures(t.minutes)),
      el('td', { class: 'nb num' }, t.minutes_sup ? heures(t.minutes_sup) : '—'),
      el('td', null),
      el('td', { class: 'nb num' }, argent(t.brut_cents)))));
  const liste = el('div', null,
    lignes.map(l => el('div', { class: 'liste-l' },
      el('div', { class: 'tx' }, el('div', { class: 'nm' }, el('span', null, l.nom)),
        el('div', { class: 'mt2' }, `${heures(l.minutes)}${l.minutes_sup ? `, dont ${heures(l.minutes_sup)} sup.` : ''} · ${l.taux_cents ? argent(l.taux_cents) + ' / h' : 'taux non indiqué'}`)),
      el('div', { class: 'dr' }, el('b', { class: 'num' }, argent(l.brut_cents))))),
    el('div', { class: 'em-total-l' }, el('span', null, `Total · ${heures(t.minutes)}`), el('b', { class: 'num' }, argent(t.brut_cents))));
  vider(zone, el('div', { class: 'cl-zone' }, carte(titre, { id: 'pa-t', classe: 'cl-carte' },
    el('div', { class: 'cl-tableau' }, tableau),
    el('div', { class: 'cl-liste' }, liste),
    el('div', { class: 'tab-pied' },
      el('span', null, 'Paie brute estimée avant retenues. Heures supplémentaires à 150 % au-delà de 40 h par semaine. Jours fériés et indemnité de vacances non inclus.'),
      el('div', { class: 'bts' }, el('button', { type: 'button', class: 'bt', on: { click: exporter } }, icone('export'), 'Exporter (Excel)'))))));
}
