// Employés : l'horaire de la semaine (quarts, publication aux employés), l'équipe (comptes, disponibilités),
// les congés (demandes à traiter) et la paie (heures et paie brute estimée).
// Écrans : #employes[/horaire|equipe|conges|paie][/AAAA-MM-JJ]. La journée (qui est disponible, est-ce
// faisable de telle heure à telle heure) s'ouvre en feuille depuis l'en-tête d'un jour.
// Serveur : employes.py (routes /portal/espace/employe*, /portal/espace/quart*, /portal/espace/conge*).
import {
  annoncerCopie,
  el, vider, carte, enteteEcran, squelette, erreurEcran, ouvrirFeuille, confirmer, annoncer, boutonOccupe, hex,
  copier, ouvrirLien, argent, nombre, pluriel, maintenant, icone, prenom,
} from './ui.js';
import { lire, envoyer } from './api.js';
import { plusJours, lundiDe, isoJour } from './demo-employes.js';

const VUES = [['horaire', 'Horaire'], ['equipe', 'Équipe'], ['conges', 'Congés'], ['paie', 'Paie']];
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const JOURS_C = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juill.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const POSTES = ['Déménageur', 'Chauffeur', 'Chef d’équipe', 'Aide'];
const ordi = () => window.matchMedia('(min-width: 1024px)').matches;
const aujourdHui = () => isoJour(maintenant());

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
function etatQuart(q) {
  if (q.etat === 'brouillon') return pastille('Non publié', 'att');
  if (q.confirme_le) return pastille('Confirmé', 'ok');
  return pastille('Publié', 'gris');
}
const etatTexte = q => (q.etat === 'brouillon' ? 'non publié' : q.confirme_le ? 'confirmé par l’employé' : 'publié');

function champ(id, libelle, entree, aide = null) {
  return el('div', { class: 'champ' }, el('label', { for: id }, libelle), entree, aide);
}
const erreurBloc = () => el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
const montrer = (n, m) => { n.textContent = m; n.hidden = !m; };

// Le nombre de demandes de congé à traiter, sur la puce « Congés » (dès qu'une vue a lu les congés ;
// gardé pour les vues qui ne les lisent pas, comme la paie)
let congesATraiter = 0;
function compterConges(n) {
  congesATraiter = n;
  const b = document.querySelector('.vues button[data-k="conges"]');
  if (!b) return;
  const avant = b.querySelector('small');
  if (avant) avant.remove();
  if (n) {
    b.append(el('small', { class: 'num', 'aria-hidden': 'true' }, nombre(n)));
    b.setAttribute('aria-label', `Congés, ${pluriel(n, 'demande à traiter', 'demandes à traiter')}`);
  } else b.removeAttribute('aria-label');
}

let etatTextos = false;           // le commerce a des textos (numéro Twilio) : les liens partent du serveur

// ─── Écran ─────────────────────────────────────────────────────────────────
export async function afficher(zone, args, vivant) {
  const vue = VUES.some(([k]) => k === args[0]) ? args[0] : 'horaire';
  const semaine = /^\d{4}-\d{2}-\d{2}$/.test(args[1] || '') ? lundiDe(args[1]) : lundiDe(aujourdHui());
  const vues = el('div', { class: 'puces vues', role: 'group', 'aria-label': 'Vue' },
    VUES.map(([k, t]) => el('button', {
      type: 'button', 'aria-pressed': String(k === vue), dataset: { k },
      on: { click: () => { location.hash = '#employes/' + k + (k === 'horaire' && args[1] ? '/' + args[1] : ''); } },
    }, t)));
  const contenu = el('div', { class: 'em-zone' }, squelette(5));
  vider(zone, enteteEcran('Employés'), vues, contenu);
  if (congesATraiter) compterConges(congesATraiter);
  await ({ horaire, equipe, conges, paie })[vue](contenu, semaine, vivant);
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
    el('div', { class: 'em-act' },
      el('button', { type: 'button', class: 'bt', on: { click: () => copierSemaine(L, charger) } }, 'Copier la semaine précédente'),
      el('button', { type: 'button', class: 'bt', on: { click: () => feuilleQuart({ s, date: jourPourAjout(), apres: charger }) } }, 'Ajouter un quart'),
      el('button', {
        type: 'button', class: 'bt' + (n ? ' p' : ''), disabled: !n, on: { click: () => publier(s, charger) },
      }, n ? `Publier l’horaire (${n})` : s.quarts.length ? 'Horaire publié' : 'Publier l’horaire')));
}

// Une ligne de totaux, sans tuiles : heures, coût, confirmations, quarts à combler
function totaux(s) {
  const r = s.resume;
  if (!r || !s.quarts.length) return null;
  return el('p', { class: 'em-totaux' },
    el('span', null, el('b', { class: 'num' }, heures(r.minutes)), ' planifiées', r.minutes_sup ? `, dont ${heures(r.minutes_sup)} supplémentaires` : ''),
    el('span', null, 'Coût estimé ', el('b', { class: 'num' }, argent(r.cout_cents))),
    r.publies ? el('span', { class: r.confirmes === r.publies ? 'em-t-ok' : null },
      el('b', { class: 'num' }, `${nombre(r.confirmes)} sur ${nombre(r.publies)}`), ' quarts confirmés') : null,
    r.a_combler ? el('span', { class: 'em-t-att' }, el('b', { class: 'num' }, nombre(r.a_combler)), r.a_combler > 1 ? ' quarts à combler' : ' quart à combler') : null);
}

function blocQuart(q, emp, s, charger) {
  const e = emp[q.employe];
  return el('button', {
    type: 'button', class: 'em-q' + (q.etat === 'brouillon' ? ' brouillon' : '') + (e ? '' : ' combler'),
    'aria-label': `${e ? e.nom : 'À combler'}, ${jourCourt(q.date)}, ${plage(q)}${q.travail ? ', ' + q.travail : ''}, ${etatTexte(q)}`,
    title: [q.travail, q.adresse].filter(Boolean).join(' · ') || null,
    on: { click: ev => { ev.stopPropagation(); feuilleQuart({ s, quart: q, apres: charger }); } },
  },
  el('b', { class: 'num' }, plage(q), q.confirme_le ? el('span', { class: 'em-ok', 'aria-hidden': 'true' }, icone('check')) : null),
  q.travail ? el('span', null, q.travail) : null);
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
          type: 'button', class: 'em-jour' + (j.date === auj ? ' auj' : ''), 'aria-label': `${j.titre}, voir la journée`,
          on: { click: () => ouvrirJour(j.date) },
        }, el('span', null, JOURS_C[i]), el('b', { class: 'num' }, String(jourNum(j.date))))))),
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
        el('h2', null, j.titre),
        el('button', { type: 'button', class: 'bt q', on: { click: () => ouvrirJour(choisi) } },
          `${pluriel(j.libres.length, 'disponible', 'disponibles')} sur ${nombre(j.equipe)}`)),
      el('div', { class: 'carte' }, qs.length ? qs.map(q => {
        const e = emp[q.employe];
        return el('button', { type: 'button', class: 'em-ql', on: { click: () => feuilleQuart({ s, quart: q, apres: charger }) } },
          el('div', { class: 'tx' }, el('b', { class: e ? null : 'combler' }, e ? e.nom : 'À combler'),
            el('span', { class: 'num' }, plage(q) + (q.travail ? ' · ' + q.travail : ''))),
          etatQuart(q));
      }) : el('p', { class: 'vide' }, 'Aucun quart ce jour-là.')),
      accept.length ? el('p', { class: 'em-jl-note' }, `En congé : ${noms(accept)}`) : null,
      dem.length ? el('p', { class: 'em-jl-note' }, el('a', { href: '#employes/conges' }, `Congé demandé : ${noms(dem)}`)) : null);
  };
  jours.forEach((j, i) => {
    const n = s.quarts.filter(q => q.date === j.date).length;
    bande.append(el('button', {
      type: 'button', dataset: { date: j.date }, class: j.date === auj ? 'auj' : null,
      'aria-label': `${j.titre}, ${n ? pluriel(n, 'quart', 'quarts') : 'aucun quart'}`,
      on: { click: () => { choisi = j.date; dessinerJour(); } },
    }, el('span', null, JOURS_C[i]), el('b', { class: 'num' }, String(jourNum(j.date))), el('small', { class: 'num' }, n ? String(n) : '–')));
  });
  dessinerJour();

  vider(zone,
    barreSemaine(s, charger, jourPourAjout),
    totaux(s),
    el('div', { class: 'em-ordi' }, grille, legende),
    el('div', { class: 'em-tel' }, bande, listeJour));
}

async function copierSemaine(L, charger) {
  const ok = await confirmer({
    titre: 'Copier la semaine précédente', oui: 'Copier',
    texte: `Les quarts du ${semaineTitre(plusJours(L, -7))} sont ajoutés à cette semaine, non publiés. Un employé en congé ou déjà placé à la même heure est sauté.`,
  });
  if (!ok) return;
  try {
    const r = await envoyer('/portal/espace/quarts/copier', { de: plusJours(L, -7), vers: L, cle: hex(8) });
    annoncer(r.copies ? `${pluriel(r.copies, 'quart copié', 'quarts copiés')}${r.sautes ? `, ${pluriel(r.sautes, 'sauté', 'sautés')}` : ''}.` : 'Aucun quart à copier.', { neutre: !r.copies });
    charger();
  } catch (e) { annoncer(e.message, { erreur: true }); }
}

async function publier(s, charger) {
  const ok = await confirmer({
    titre: 'Publier l’horaire', oui: 'Publier',
    texte: s.textos
      ? 'Chaque employé concerné reçoit ses quarts de la semaine par texto, avec le lien de son horaire.'
      : 'Les quarts deviennent visibles dans l’app des employés. Un message prêt à envoyer s’ouvre ensuite pour chacun.',
  });
  if (!ok) return;
  try {
    const r = await envoyer('/portal/espace/quarts/publier', { semaine: s.semaine, cle: hex(8) });
    charger();
    const aMain = (r.envois || []).filter(x => x.envoi !== 'texto_commerce');
    const parTexto = (r.envois || []).length - aMain.length;
    if (!aMain.length) {
      annoncer(parTexto ? `Horaire publié, envoyé par texto à ${pluriel(parTexto, 'employé', 'employés')}.` : `Horaire publié (${pluriel(r.publies, 'quart', 'quarts')}).`);
      return;
    }
    feuilleEnvois(aMain, parTexto);
  } catch (e) { annoncer(e.message, { erreur: true }); }
}

function feuilleEnvois(envois, parTexto, sousTitre = '') {
  ouvrirFeuille({
    titre: envois.length > 1 ? 'Prévenir les employés' : `Prévenir ${prenom(envois[0].nom)}`,
    sous: sousTitre || `Horaire publié${parTexto ? `, ${pluriel(parTexto, 'texto envoyé', 'textos envoyés')}` : ''}. Message à envoyer :`,
    focusChamp: false,
    construire(corps) {
      corps.append(el('div', { class: 'em-envois' }, envois.map(x => {
        const fait = el('span', { class: 'em-fait', hidden: true }, icone('check'), 'Ouvert');
        return el('div', { class: 'em-envoi' },
          el('div', null, el('b', null, x.nom), el('small', null, x.texte.split('\n').slice(1, -1).join(' · ') || x.texte)),
          el('div', { class: 'bts' },
            x.sms_url && !ordi() ? el('a', { class: 'bt', href: x.sms_url, on: { click: () => { fait.hidden = false; } } }, icone('sms'), 'Messages') : null,
            el('button', {
              type: 'button', class: 'bt',
              on: { click: async () => { const ok = await copier(x.texte); annoncerCopie(ok); if (ok) fait.hidden = false; } },
            }, icone('copier'), 'Copier'),
            fait));
      })));
    },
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
          verdict.textContent = r.possible
            ? `Possible : ${pluriel(r.libres.length, 'employé disponible', 'employés disponibles')} de ${h(de.value)} à ${h(a.value)}.`
            : `Il manque ${pluriel(r.manque, 'employé', 'employés')} de ${h(de.value)} à ${h(a.value)} (${nombre(r.libres.length)} sur ${nombre(r.besoin)}).`;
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
function feuilleQuart({ s, quart = null, date = '', employe = '', apres }) {
  let change = false;
  ouvrirFeuille({
    titre: quart ? 'Modifier le quart' : 'Nouveau quart',
    focusChamp: false,
    sous: quart ? `${jourCourt(quart.date)} · ${etatTexte(quart)}` : '',
    apres: () => { if (change) apres(); },
    construire(corps, f) {
      const q = quart || { employe, date, debut: '08:00', fin: '16:00', pause: 30, travail: '', adresse: '', note: '' };
      const choixEmp = el('select', { class: 'entree', id: 'qu-emp' },
        el('option', { value: '' }, 'À combler (sans employé)'),
        s.employes.map(e => el('option', { value: e.id }, `${e.nom}${e.poste ? ' · ' + e.poste : ''}`)),
        q.employe && !s.employes.some(e => e.id === q.employe) ? el('option', { value: q.employe }, 'Employé retiré') : null);
      choixEmp.value = q.employe || '';
      const jour = el('input', { class: 'entree', id: 'qu-date', type: 'date', value: q.date, required: true });
      const debut = selectHeure('qu-debut', q.debut);
      const fin = selectHeure('qu-fin', q.fin);
      const pause = el('select', { class: 'entree', id: 'qu-pause' }, [0, 15, 30, 45, 60, 90].map(m => el('option', { value: String(m) }, m ? `${m} min` : 'Aucune')));
      pause.value = String([0, 15, 30, 45, 60, 90].includes(Number(q.pause)) ? Number(q.pause) : 30);
      const travail = el('input', { class: 'entree', id: 'qu-travail', maxlength: '80', value: q.travail, autocomplete: 'off' });
      const adresse = el('input', { class: 'entree', id: 'qu-adresse', maxlength: '200', value: q.adresse, autocomplete: 'off' });
      const note = el('textarea', { class: 'entree', id: 'qu-note', maxlength: '500', rows: '2' }, q.note);
      const duree = el('p', { class: 'aide-champ num', 'aria-live': 'polite' });
      const majDuree = () => {
        const a = Number(debut.value.slice(0, 2)) * 60 + Number(debut.value.slice(3));
        let b = Number(fin.value.slice(0, 2)) * 60 + Number(fin.value.slice(3));
        if (b <= a) b += 1440;
        duree.textContent = `${heures(Math.max(0, b - a - Number(pause.value)))} payées${b > 1440 ? ', finit le lendemain' : ''}`;
      };
      [debut, fin, pause].forEach(x => x.addEventListener('change', majDuree));
      majDuree();
      const err = erreurBloc();
      const bouton = el('button', { type: 'submit', class: 'bt p plein' }, 'Enregistrer');
      const cle = hex(8);
      const form = el('form', { class: 'pile', novalidate: true },
        champ('qu-emp', 'Employé', choixEmp),
        el('div', { class: 'em-qh' },
          champ('qu-date', 'Date', jour), champ('qu-debut', 'Début', debut), champ('qu-fin', 'Fin', fin), champ('qu-pause', 'Pause non payée', pause),
          duree),
        el('div', { class: 'em-2l' }, champ('qu-travail', 'Travail (facultatif)', travail), champ('qu-adresse', 'Adresse (facultatif)', adresse)),
        champ('qu-note', 'Note pour l’employé (facultatif)', note),
        err, bouton,
        quart ? el('button', { type: 'button', class: 'bt plein q danger', on: { click: () => retirer() } }, 'Retirer ce quart') : null);
      const retirer = async () => {
        const recu = quart.etat === 'publie' && quart.employe;
        const ok = await confirmer({
          titre: 'Retirer ce quart', oui: 'Retirer', danger: true,
          texte: `${jourCourt(quart.date)}, ${plage(quart)}.${recu ? ' L’employé l’a déjà reçu.' : ''}`,
        });
        if (!ok) return;
        try {
          const r = await envoyer('/portal/espace/quart/retirer', { id: quart.id });
          apres();
          if (r.prevenir) {
            annoncer('Quart retiré.', {
              duree: 10000,
              action: r.prevenir.sms_url && !ordi()
                ? { libelle: 'Prévenir', icone: 'sms', fn: () => ouvrirLien(r.prevenir.sms_url) }
                : { libelle: 'Copier le message', icone: 'copier', fn: async () => annoncerCopie(await copier(r.prevenir.texte)) },
            });
          } else annoncer('Quart retiré.', { discret: true });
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
            pause: Number(pause.value), travail: travail.value.trim(), adresse: adresse.value.trim(), note: note.value.trim(), cle,
          });
          change = true;
          f.fermer();
          const avert = (r.avertissements || [])[0];
          const brouillon = !r.quart || r.quart.etat === 'brouillon';
          if (avert) annoncer(avert, { neutre: true, duree: 7000 });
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
const point = t => (t.endsWith('.') ? t : t + '.');      // « … 12 déc. » finit déjà par un point
const taux = e => (e.taux_cents ? `${argent(e.taux_cents)} / h` : '');

function dessinerEquipe(zone, s, charger) {
  etatTextos = !!s.textos;
  compterConges((s.conges || []).filter(c => c.etat === 'demande').length);
  const enAttente = s.employes.filter(e => e.compte === 'invite').length;
  const inviter = () => el('button', { type: 'button', class: 'bt p', on: { click: () => feuilleInviter(charger) } }, 'Inviter un employé');
  const ouvrir = e => feuilleEmploye({ employe: e, apres: charger });
  if (!s.employes.length) {
    vider(zone, carte('Équipe', { id: 'eq-l' }, el('div', { class: 'em-vide-eq' },
      el('b', null, 'Aucun employé'),
      el('p', null, 'Chaque employé reçoit un lien d’invitation, crée son compte et consulte son horaire sur son téléphone.'),
      inviter())));
    return;
  }
  const tableau = el('table', { class: 'tab' },
    el('thead', null, el('tr', null, ['Employé', 'Poste', 'Taux horaire', 'Disponibilités', 'Compte'].map(x => el('th', { scope: 'col' }, x)))),
    el('tbody', null, s.employes.map(e => el('tr', { class: 'cliquable', on: { click: () => ouvrir(e) } },
      el('td', null, el('button', { type: 'button', class: 'nm em-nm-b', on: { click: ev => { ev.stopPropagation(); ouvrir(e); } } }, e.nom)),
      el('td', null, e.poste || '—'),
      el('td', { class: 'num nw' }, taux(e) || '—'),
      el('td', { class: 'sb' }, resumeDispos(e.dispos)),
      el('td', null, pastilleCompte(e))))));
  const liste = el('div', null, s.employes.map(e => el('button', { type: 'button', class: 'em-el eq', on: { click: () => ouvrir(e) } },
    el('div', { class: 'tx' }, el('b', null, e.nom),
      el('span', null, [e.poste || 'Employé', taux(e)].filter(Boolean).join(' · ')),
      el('span', { class: 'sb' }, resumeDispos(e.dispos))),
    pastilleCompte(e))));
  vider(zone, el('div', { class: 'cl-zone' }, carte('Équipe', { compte: s.employes.length, id: 'eq-l', droite: inviter() },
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
        actif: [`${point(`Compte créé le ${dateCourte(x.compte_le)}`)} Connexion avec le cellulaire ou le courriel.`, [lienBt('Mot de passe oublié', true), couper]],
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
            if (!await confirmer({ titre: 'Retirer de l’équipe', texte: `${x.nom} quitte la liste ; ses quarts à venir sont retirés et son accès est coupé. Ses heures passées restent dans la paie.`, oui: 'Retirer', danger: true })) return;
            try { const r = await envoyer('/portal/espace/employe/retirer', { id: x.id }); annoncer(r.quarts_retires ? `Employé retiré, ${pluriel(r.quarts_retires, 'quart retiré', 'quarts retirés')}.` : 'Employé retiré.', { discret: true }); apres(); } catch (e) { annoncer(e.message, { erreur: true }); }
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
  const decider = async (c, decision, bt) => {
    boutonOccupe(bt, true);
    try {
      const r = await envoyer('/portal/espace/conge/decider', { id: c.id, decision });
      if (decision === 'accepte') {
        const revoir = (r.quarts_a_revoir || []).map(q => q.date).sort();
        const n = revoir.length;
        annoncer(n ? `Congé accepté. ${pluriel(n, 'quart est', 'quarts sont')} à réassigner.` : 'Congé accepté.',
          n ? { duree: 8000, action: { libelle: 'Voir l’horaire', fn: () => { location.hash = '#employes/horaire/' + revoir[0]; } } } : {});
      } else annoncer('Congé refusé.', { discret: true });
      charger();
    } catch (e) { annoncer(e.message, { erreur: true }); boutonOccupe(bt, false); }
  };
  // Les quarts de l'employé pendant le congé : à savoir avant d'accepter, à réassigner une fois accepté
  const pendant = c => quarts.filter(q => q.employe === c.employe && c.du <= q.date && q.date <= c.au)
    .sort((a, b) => (a.date + a.debut < b.date + b.debut ? -1 : 1));
  const ligneQuarts = c => {
    const t = pendant(c);
    if (!t.length) return null;
    const accepte = c.etat === 'accepte';
    const texte = t.length === 1
      ? `${accepte ? 'Quart à réassigner' : 'Quart prévu'} : ${jourCourt(t[0].date)}, ${plage(t[0])}${t[0].travail ? ' · ' + t[0].travail : ''}`
      : `${t.length} ${accepte ? 'quarts à réassigner' : 'quarts prévus pendant ce congé'}`;
    return accepte
      ? el('a', { class: 'sb em-co-q', href: '#employes/horaire/' + t[0].date }, texte)
      : el('span', { class: 'sb num em-co-q' }, texte);
  };
  const tx = c => el('div', { class: 'tx' }, el('b', null, nomDe(c)),
    el('span', { class: 'num' }, dates(c) + (c.motif ? ` · ${c.motif}` : '')),
    ligneQuarts(c),
    c.etat === 'demande' && c.quand ? el('span', { class: 'sb' }, `Demandé le ${dateCourte(c.quand)}`) : null);
  vider(zone,
    carte('Demandes à traiter', { compte: demandes.length, id: 'co-d' },
      demandes.length ? demandes.map(c => el('div', { class: 'em-co' }, tx(c),
        el('div', { class: 'bts' },
          el('button', { type: 'button', class: 'bt', on: { click: e => decider(c, 'refuse', e.currentTarget) } }, 'Refuser'),
          el('button', { type: 'button', class: 'bt p', on: { click: e => decider(c, 'accepte', e.currentTarget) } }, 'Accepter'))))
        : el('p', { class: 'vide' }, 'Aucune demande à traiter.')),
    carte('Congés acceptés', { compte: acceptes.length, id: 'co-a' },
      acceptes.length ? acceptes.map(c => el('div', { class: 'em-co' }, tx(c), pastille('Accepté', 'ok')))
        : el('p', { class: 'vide' }, 'Aucun congé accepté pour les 4 prochaines semaines.')));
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
  const exporter = () => {
    const sep = ';';
    const n = v => String(v).replace('.', ',');
    const rangs = [['Employé', 'Poste', 'Quarts', 'Heures', 'Heures supplémentaires', 'Taux horaire', 'Paie brute estimée'].join(sep)]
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
      ['Quarts', 'Heures', 'Heures sup.', 'Taux horaire', 'Paie brute estimée'].map(x => el('th', { scope: 'col', class: 'nb' }, x)))),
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
      el('span', null, 'Paie brute estimée avant retenues. Heures supplémentaires à 150 % au-delà de 40 h par semaine.'),
      el('div', { class: 'bts' }, el('button', { type: 'button', class: 'bt', on: { click: exporter } }, icone('export'), 'Exporter (Excel)'))))));
}
