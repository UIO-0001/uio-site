// Employés : l'horaire de la semaine (quarts, envoi aux employés), la main-d'œuvre par journée
// (« Est-ce que je peux prendre ce travail ? »), l'équipe (disponibilités, congés, accès à l'app) et la
// paie (heures et paie brute estimée). Écrans : #employes[/horaire|journee|equipe|paie][/AAAA-MM-JJ].
// Serveur : employes.py (routes /portal/espace/employe*, /portal/espace/quart*).
import { etat } from './etat.js';
import {
  annoncerCopie,
  el, vider, carte, enteteEcran, squelette, erreurEcran, ouvrirFeuille, confirmer, annoncer, boutonOccupe, hex,
  copier, ouvrirLien, argent, nombre, pluriel, maintenant, icone, initiales, prenom,
} from './ui.js';
import { reussir, crochet, secouer } from './retour.js';
import { lire, envoyer } from './api.js';
import { plusJours, lundiDe, isoJour } from './demo-employes.js';

const VUES = [['horaire', 'Horaire'], ['journee', 'Main-d’œuvre'], ['equipe', 'Équipe'], ['paie', 'Paie']];
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const JOURS_C = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juill.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const ordi = () => window.matchMedia('(min-width: 1024px)').matches;
const aujourdHui = () => isoJour(maintenant());

// ─── Petits formats ────────────────────────────────────────────────────────
// Espaces insécables : « 18 h 30 » ne se coupe jamais en fin de ligne
export const h = t => `${Number(t.slice(0, 2))}\u00a0h${t.slice(3) === '00' ? '' : '\u00a0' + t.slice(3)}`;
export const plage = q => `${h(q.debut)} – ${h(q.fin)}`;
export function heures(min) {
  const m = Math.round(min || 0);
  const hh = Math.floor(m / 60), mm = m % 60;
  return mm ? `${hh}\u00a0h\u00a0${String(mm).padStart(2, '0')}` : `${hh}\u00a0h`;
}
const jourIdx = iso => { const [a, m, j] = iso.split('-').map(Number); return (new Date(Date.UTC(a, m - 1, j)).getUTCDay() + 6) % 7; };
export const jourCourt = iso => { const [, m, j] = iso.split('-').map(Number); return `${JOURS_C[jourIdx(iso)]} ${j}\u00a0${MOIS_C[m - 1]}`; };
const jourNum = iso => Number(iso.slice(8, 10));
function semaineTitre(L) {
  const fin = plusJours(L, 6);
  const [, m1, j1] = L.split('-').map(Number);
  const [, m2, j2] = fin.split('-').map(Number);
  return m1 === m2 ? `${j1} au ${j2} ${MOIS_C[m2 - 1]}` : `${j1} ${MOIS_C[m1 - 1]} au ${j2} ${MOIS_C[m2 - 1]}`;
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
const pastille = (texte, sorte) => el('span', { class: 'pst ' + sorte }, el('i', { 'aria-hidden': 'true' }), texte);
function etatQuart(q) {
  if (q.etat === 'brouillon') return pastille('À envoyer', 'att');
  if (q.confirme_le) return pastille('Confirmé', 'ok');
  return pastille('Envoyé', 'gris');
}

function champ(id, libelle, entree, aide = null) {
  return el('div', { class: 'champ' }, el('label', { for: id }, libelle), entree, aide);
}
const erreurBloc = () => el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
const montrer = (n, m) => { n.textContent = m; n.hidden = !m; };

// ─── Écran ─────────────────────────────────────────────────────────────────
export async function afficher(zone, args, vivant) {
  const vue = VUES.some(([k]) => k === args[0]) ? args[0] : 'horaire';
  const semaine = /^\d{4}-\d{2}-\d{2}$/.test(args[1] || '') ? lundiDe(args[1]) : lundiDe(aujourdHui());
  const vues = el('div', { class: 'puces vues', role: 'group', 'aria-label': 'Vue' },
    VUES.map(([k, t]) => el('button', {
      type: 'button', 'aria-pressed': String(k === vue),
      on: { click: () => { location.hash = '#employes/' + k + (k === 'horaire' && args[1] ? '/' + args[1] : ''); } },
    }, t)));
  const contenu = el('div', { class: 'em-zone apparait' }, squelette(5));
  vider(zone, enteteEcran('Employés'), vues, contenu);
  const ecrans = { horaire, journee, equipe, paie };
  await ecrans[vue](contenu, semaine, vivant);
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

function barreSemaine(s, charger) {
  const L = s.semaine;
  const aller = iso => { location.hash = '#employes/horaire/' + iso; };
  const envoyerBt = el('button', {
    type: 'button', class: 'bt' + (s.a_publier ? ' p' : ''), disabled: !s.a_publier,
    on: { click: () => publier(s, charger) },
  }, icone('envoyer'), s.a_publier ? `Envoyer l’horaire (${s.a_publier})` : 'Horaire envoyé');
  return el('div', { class: 'em-barre' },
    el('div', { class: 'em-sem' },
      el('button', { type: 'button', class: 'bt q ic', 'aria-label': 'Semaine précédente', on: { click: () => aller(plusJours(L, -7)) } }, icone('retour')),
      el('b', null, semaineTitre(L)),
      el('button', { type: 'button', class: 'bt q ic', 'aria-label': 'Semaine suivante', on: { click: () => aller(plusJours(L, 7)) } }, icone('chev')),
      L !== lundiDe(aujourdHui()) ? el('button', { type: 'button', class: 'bt q', on: { click: () => aller(lundiDe(aujourdHui())) } }, 'Cette semaine') : null),
    el('div', { class: 'em-act' },
      el('button', { type: 'button', class: 'bt', on: { click: () => copierSemaine(L, charger) } }, icone('copier'), 'Copier la semaine précédente'),
      el('button', { type: 'button', class: 'bt', on: { click: () => feuilleQuart({ s, date: L >= aujourdHui() ? L : aujourdHui(), apres: charger }) } }, icone('ajout'), 'Quart'),
      envoyerBt));
}

function resumeSemaine(s) {
  const r = s.resume;
  if (!r) return null;
  const cel = (vl, lb, sorte = '') => el('div', { class: 'em-r' + (sorte ? ' ' + sorte : '') }, el('b', { class: 'num' }, vl), el('span', null, lb));
  return el('div', { class: 'em-resume apparait', role: 'group', 'aria-label': 'Résumé de la semaine' },
    cel(heures(r.minutes), r.minutes_sup ? `prévues, dont ${heures(r.minutes_sup)} sup.` : 'prévues'),
    cel(argent(r.cout_cents), 'coût estimé'),
    cel(`${r.confirmes}/${r.publies}`, 'quarts confirmés', r.publies && r.confirmes === r.publies ? 'ok' : ''),
    cel(String(r.a_combler), r.a_combler > 1 ? 'quarts à combler' : 'quart à combler', r.a_combler ? 'att' : ''));
}

function puceQuart(q, emp, s, charger) {
  const e = emp[q.employe];
  return el('button', {
    type: 'button', class: `em-q c-${e ? e.couleur : 'aucun'}${q.etat === 'brouillon' ? ' brouillon' : ''}`,
    'aria-label': `${e ? e.nom : 'À combler'}, ${jourCourt(q.date)}, ${plage(q)}${q.travail ? ', ' + q.travail : ''}`,
    on: { click: ev => { ev.stopPropagation(); feuilleQuart({ s, quart: q, apres: charger }); } },
  },
  el('b', { class: 'num' }, plage(q), q.confirme_le ? el('span', { class: 'em-ok', 'aria-hidden': 'true' }, icone('check')) : null),
  q.travail ? el('span', null, q.travail) : null,
  !q.employe && (q.interesses || []).length ? el('i', { class: 'em-int' }, pluriel(q.interesses.length, 'intéressé', 'intéressés')) : null);
}

function dessinerHoraire(zone, s, charger) {
  const emp = Object.fromEntries(s.employes.map(e => [e.id, e]));
  const isos = s.jours.map(j => j.date);
  const auj = aujourdHui();
  const parCase = {};
  for (const q of s.quarts) (parCase[(q.employe || '_') + q.date] ||= []).push(q);
  const conges = (s.conges || []).filter(c => c.etat === 'accepte');
  const enConge = (eid, iso) => conges.some(c => c.employe === eid && c.du <= iso && iso <= c.au);
  const enAttente = (s.conges || []).filter(c => c.etat === 'demande');

  // Ordinateur : une ligne par employé, une colonne par jour
  const ligneCases = (eid, nom, sous, couleur) => el('div', { class: 'em-ligne', role: 'row' },
    el('div', { class: 'em-nom', role: 'rowheader' },
      couleur ? el('i', { class: 'em-av c-' + couleur, 'aria-hidden': 'true' }, initiales(nom)) : el('i', { class: 'em-av vide', 'aria-hidden': 'true' }, icone('drapeau')),
      el('div', null, el('b', null, nom), el('small', null, sous))),
    isos.map(iso => {
      const qs = parCase[(eid || '_') + iso] || [];
      const conge = eid && enConge(eid, iso);
      const cell = el('div', {
        class: 'em-case' + (iso === auj ? ' auj' : '') + (conge ? ' conge' : ''), role: 'gridcell',
        on: conge ? null : { click: () => feuilleQuart({ s, date: iso, employe: eid, apres: charger }) },
      }, qs.map(q => puceQuart(q, emp, s, charger)), conge ? el('span', { class: 'em-conge' }, 'Congé') : null,
      !conge && !qs.length ? el('span', { class: 'em-plus', 'aria-hidden': 'true' }, icone('ajout')) : null);
      if (!conge && !qs.length) cell.append(el('span', { class: 'sr' }, `Ajouter un quart, ${jourCourt(iso)}`));
      return cell;
    }));
  const aCombler = s.quarts.some(q => !q.employe);
  const grille = el('div', { class: 'carte em-grille', role: 'grid', 'aria-label': 'Horaire de la semaine' },
    el('div', { class: 'em-ligne em-tete', role: 'row' },
      el('div', { class: 'em-nom', role: 'columnheader' }, el('small', null, pluriel(s.employes.length, 'employé', 'employés'))),
      s.jours.map((j, i) => el('div', { class: 'em-jour' + (j.date === auj ? ' auj' : ''), role: 'columnheader' },
        el('span', null, JOURS_C[i]), el('b', { class: 'num' }, jourNum(j.date))))),
    aCombler ? ligneCases('', 'À combler', 'Quarts sans employé', '') : null,
    s.employes.map(e => ligneCases(e.id, e.nom, `${e.poste || 'Employé'} · ${heures(e.minutes_semaine)}`, e.couleur)),
    el('div', { class: 'em-ligne em-pied', role: 'row' },
      el('div', { class: 'em-nom', role: 'rowheader' }, el('small', null, 'Libres ce jour-là')),
      s.jours.map(j => el('div', { class: 'em-cap', role: 'gridcell' }, jaugeJour(j)))));

  // Téléphone : la bande des jours, puis les quarts du jour choisi
  let choisi = isos.includes(auj) ? auj : isos[0];
  const listeJour = el('div', { class: 'em-jour-liste' });
  const bande = el('div', { class: 'em-bande', role: 'tablist', 'aria-label': 'Jours de la semaine' });
  const dessinerJour = () => {
    for (const b of bande.children) b.setAttribute('aria-selected', String(b.dataset.date === choisi));
    const j = s.jours.find(x => x.date === choisi);
    const qs = s.quarts.filter(q => q.date === choisi);
    vider(listeJour,
      el('div', { class: 'em-jl-tete' }, el('h2', null, j.titre), jaugeJour(j, true)),
      qs.length ? el('div', { class: 'carte apparait' }, qs.map(q => {
        const e = emp[q.employe];
        return el('button', { type: 'button', class: 'em-ql', on: { click: () => feuilleQuart({ s, quart: q, apres: charger }) } },
          el('i', { class: 'em-av c-' + (e ? e.couleur : 'aucun'), 'aria-hidden': 'true' }, e ? initiales(e.nom) : icone('drapeau')),
          el('div', { class: 'tx' }, el('b', null, e ? e.nom : 'À combler'),
            el('span', { class: 'num' }, plage(q) + (q.travail ? ' · ' + q.travail : ''))),
          !e && (q.interesses || []).length ? el('span', { class: 'pst att' }, el('i'), pluriel(q.interesses.length, 'intéressé', 'intéressés')) : etatQuart(q));
      })) : el('div', { class: 'carte' }, el('p', { class: 'vide' }, 'Aucun quart ce jour-là.')),
      el('button', { type: 'button', class: 'bt plein', on: { click: () => feuilleQuart({ s, date: choisi, apres: charger }) } }, icone('ajout'), 'Ajouter un quart'));
  };
  s.jours.forEach((j, i) => {
    const n = s.quarts.filter(q => q.date === j.date).length;
    bande.append(el('button', {
      type: 'button', role: 'tab', dataset: { date: j.date }, class: j.date === auj ? 'auj' : '',
      on: { click: () => { choisi = j.date; dessinerJour(); } },
    }, el('span', null, JOURS_C[i]), el('b', { class: 'num' }, jourNum(j.date)), el('small', { class: 'num' }, n ? String(n) : '·')));
  });
  dessinerJour();

  vider(zone,
    barreSemaine(s, charger),
    resumeSemaine(s),
    enAttente.length ? el('a', { class: 'em-avis apparait', href: '#employes/equipe' }, icone('drapeau'),
      el('span', null, pluriel(enAttente.length, 'demande de congé à traiter', 'demandes de congé à traiter')), icone('chev', 'ch')) : null,
    el('div', { class: 'em-ordi' }, grille),
    el('div', { class: 'em-tel' }, bande, listeJour),
    !s.employes.length ? el('div', { class: 'carte' }, el('p', { class: 'vide' }, 'Aucun employé. ',
      el('a', { href: '#employes/equipe' }, 'Ajouter votre équipe'))) : null);
}

function jaugeJour(j, long = false) {
  const libres = j.libres.length;
  const p = j.equipe ? Math.round(100 * libres / j.equipe) : 0;
  return el('div', { class: 'em-jauge' + (long ? ' long' : ''), title: `${pluriel(libres, 'libre', 'libres')} sur ${j.equipe}` },
    el('span', { class: 'num' }, long ? `${pluriel(libres, 'libre', 'libres')} sur ${j.equipe}` : `${libres}/${j.equipe}`),
    el('i', { 'aria-hidden': 'true' }, el('em', { style: { width: p + '%' } })));
}

async function copierSemaine(L, charger) {
  const ok = await confirmer({
    titre: 'Copier la semaine précédente', oui: 'Copier',
    texte: `Les quarts du ${semaineTitre(plusJours(L, -7))} sont ajoutés à cette semaine, à envoyer. Un employé en congé ou déjà placé à la même heure est sauté.`,
  });
  if (!ok) return;
  try {
    const r = await envoyer('/portal/espace/quarts/copier', { de: plusJours(L, -7), vers: L, cle: hex(8) });
    annoncer(r.copies ? `${pluriel(r.copies, 'quart copié', 'quarts copiés')}${r.sautes ? `, ${r.sautes} sauté(s)` : ''}.` : 'Aucun quart à copier.', { neutre: !r.copies });
    charger();
  } catch (e) { annoncer(e.message, { erreur: true }); }
}

async function publier(s, charger) {
  const ok = await confirmer({
    titre: 'Envoyer l’horaire', oui: 'Envoyer',
    texte: s.textos
      ? 'Chaque employé touché reçoit par texto ses quarts de la semaine, avec le lien de son app.'
      : 'Les quarts deviennent visibles dans l’app des employés. Un message prêt à envoyer s’ouvre ensuite pour chacun.',
  });
  if (!ok) return;
  try {
    const r = await envoyer('/portal/espace/quarts/publier', { semaine: s.semaine, cle: hex(8) });
    charger();
    const aMain = (r.envois || []).filter(x => x.envoi !== 'texto_commerce');
    const parTexto = (r.envois || []).length - aMain.length;
    if (!aMain.length) {
      annoncer(parTexto ? `Horaire envoyé par texto à ${pluriel(parTexto, 'employé', 'employés')}.` : `${pluriel(r.publies, 'quart publié', 'quarts publiés')}.`);
      return;
    }
    feuilleEnvois(aMain, parTexto);
  } catch (e) { annoncer(e.message, { erreur: true }); }
}

function feuilleEnvois(envois, parTexto, sousTitre = '') {
  ouvrirFeuille({
    titre: envois.length > 1 ? 'Prévenir vos employés' : `Prévenir ${prenom(envois[0].nom)}`,
    sous: sousTitre || (parTexto ? `${pluriel(parTexto, 'texto envoyé', 'textos envoyés')}. ` : '') + 'L’horaire est dans leur app. Envoyez aussi le message à chacun :',
    construire(corps) {
      corps.append(el('div', { class: 'em-envois' }, envois.map(x => {
        const fait = el('span', { class: 'em-fait', hidden: true }, icone('check'), 'Ouvert');
        return el('div', { class: 'em-envoi' },
          el('div', null, el('b', null, x.nom), el('small', null, x.texte.split('\n').slice(1, -1).join(' · ') || x.texte)),
          el('div', { class: 'bts' },
            x.sms_url && !ordi() ? el('a', { class: 'bt t', href: x.sms_url, on: { click: () => { fait.hidden = false; } } }, icone('sms'), 'Messages') : null,
            el('button', { type: 'button', class: 'bt', on: { click: async () => { if (await copier(x.texte)) { annoncer('Message copié.', { discret: true }); fait.hidden = false; } } } }, icone('copier'), 'Copier'),
            fait));
      })));
    },
  });
}

// ─── Feuille d'un quart ────────────────────────────────────────────────────
function feuilleQuart({ s, quart = null, date = '', employe = '', apres }) {
  let change = false;
  ouvrirFeuille({
    titre: quart ? 'Quart' : 'Nouveau quart',
    focusChamp: !quart,
    sous: quart ? `${jourCourt(quart.date)} · ${quart.etat === 'brouillon' ? 'à envoyer' : quart.confirme_le ? 'confirmé par l’employé' : 'envoyé'}` : '',
    apres: () => { if (change) apres(); },
    construire(corps, f) {
      const q = quart || { employe, date, debut: '08:00', fin: '16:00', pause: 30, travail: '', adresse: '', note: '' };
      const choixEmp = el('select', { class: 'entree', id: 'qu-emp' },
        el('option', { value: '' }, 'À combler (sans employé)'),
        s.employes.map(e => el('option', { value: e.id, selected: e.id === q.employe }, `${e.nom}${e.poste ? ' · ' + e.poste : ''}`)));
      const jour = el('input', { class: 'entree', id: 'qu-date', type: 'date', value: q.date, required: true });
      const debut = el('input', { class: 'entree', id: 'qu-debut', type: 'time', step: '900', value: q.debut, required: true });
      const fin = el('input', { class: 'entree', id: 'qu-fin', type: 'time', step: '900', value: q.fin, required: true });
      const pause = el('select', { class: 'entree', id: 'qu-pause' }, [0, 15, 30, 45, 60, 90].map(m => el('option', { value: String(m), selected: Number(q.pause) === m }, m ? `${m} min` : 'Aucune')));
      const travail = el('input', { class: 'entree', id: 'qu-travail', maxlength: '80', value: q.travail, autocomplete: 'off', placeholder: 'Déménagement Tremblay' });
      const adresse = el('input', { class: 'entree', id: 'qu-adresse', maxlength: '200', value: q.adresse, autocomplete: 'off' });
      const note = el('textarea', { class: 'entree', id: 'qu-note', maxlength: '500', rows: '2' }, q.note);
      const duree = el('p', { class: 'aide-champ num', 'aria-live': 'polite' });
      const majDuree = () => {
        if (!/^\d{2}:\d{2}$/.test(debut.value) || !/^\d{2}:\d{2}$/.test(fin.value)) { duree.textContent = ''; return; }
        const a = Number(debut.value.slice(0, 2)) * 60 + Number(debut.value.slice(3));
        let b = Number(fin.value.slice(0, 2)) * 60 + Number(fin.value.slice(3));
        if (b <= a) b += 1440;
        duree.textContent = `${heures(b - a - Number(pause.value))} payées${b > 1440 ? ' · finit le lendemain' : ''}`;
      };
      [debut, fin, pause].forEach(x => x.addEventListener('input', majDuree));
      majDuree();
      const err = erreurBloc();
      const bouton = el('button', { type: 'submit', class: 'bt p plein' }, 'Enregistrer');
      const cle = hex(8);
      const form = el('form', { class: 'pile', novalidate: true },
        champ('qu-emp', 'Employé', choixEmp),
        champ('qu-date', 'Jour', jour),
        el('div', { class: 'em-2' }, champ('qu-debut', 'Début', debut), champ('qu-fin', 'Fin', fin)),
        champ('qu-pause', 'Pause non payée', pause, duree),
        champ('qu-travail', 'Travail (facultatif)', travail),
        champ('qu-adresse', 'Adresse (facultatif)', adresse),
        champ('qu-note', 'Note pour l’employé (facultatif)', note),
        err, bouton,
        quart ? el('button', { type: 'button', class: 'bt plein danger', on: { click: () => retirer() } }, 'Retirer ce quart') : null);
      if (quart && !quart.employe) {
        const interesses = quart.interesses || [];
        const attribuer = async (x, b) => {
          boutonOccupe(b, true);
          try {
            const r = await envoyer('/portal/espace/quart/attribuer', { id: quart.id, employe: x.id, cle: hex(8) });
            change = true;
            boutonOccupe(b, false);
            await reussir(b, `Donné à ${prenom(x.nom)}`);
            f.fermer();
            if (r.envoi && r.envoi.envoi === 'messages_patron') feuilleEnvois([r.envoi], 0, `Le quart est à ${prenom(x.nom)}. Prévenez-le :`);
            else if (r.envoi) annoncer(`Quart donné à ${x.nom}, prévenu par texto.`, { neutre: true });
          } catch (e) { boutonOccupe(b, false); montrer(err, e.message); }
        };
        corps.append(el('div', { class: 'em-interesses' },
          el('b', null, interesses.length ? 'Se sont proposés' : 'Personne ne s’est proposé'),
          interesses.length ? el('div', { class: 'em-int-l' }, interesses.map(x => el('div', { class: 'em-int-p' },
            el('i', { class: 'em-av c-' + ((s.employes.find(e => e.id === x.id) || {}).couleur || 'gris'), 'aria-hidden': 'true' }, initiales(x.nom)),
            el('span', null, x.nom),
            el('button', { type: 'button', class: 'bt t', on: { click: e => attribuer(x, e.currentTarget) } }, 'Attribuer'))))
            : el('small', null, quart.etat === 'publie' ? 'Les employés libres ce jour-là le voient dans leur app et peuvent se proposer.' : 'Envoyez l’horaire : les employés libres le verront dans leur app et pourront se proposer.')));
      }
      const retirer = async () => {
        try {
          const r = await envoyer('/portal/espace/quart/retirer', { id: quart.id });
          change = true;
          f.fermer();
          if (r.prevenir) {
            annoncer('Quart retiré. L’employé l’avait reçu.', {
              duree: 10000,
              action: r.prevenir.sms_url && !ordi()
                ? { libelle: 'Prévenir', icone: 'sms', fn: () => ouvrirLien(r.prevenir.sms_url) }
                : { libelle: 'Copier le message', icone: 'copier', fn: async () => annoncerCopie(await copier(r.prevenir.texte), 'Message copié.') },
            });
          } else annoncer('Quart retiré.', { discret: true });
        } catch (e) { montrer(err, e.message); }
      };
      form.addEventListener('submit', async ev => {
        ev.preventDefault();
        montrer(err, '');
        boutonOccupe(bouton, true);
        try {
          const r = await envoyer('/portal/espace/quart', {
            id: quart ? quart.id : '', employe: choixEmp.value, date: jour.value, debut: debut.value, fin: fin.value,
            pause: Number(pause.value), travail: travail.value.trim(), adresse: adresse.value.trim(), note: note.value.trim(), cle,
          });
          change = true;
          f.fermer();
          annoncer((r.avertissements || [])[0] || (quart ? 'Quart modifié, à envoyer.' : 'Quart ajouté, à envoyer.'));
        } catch (e) {
          montrer(err, e.message);
          boutonOccupe(bouton, false);
        }
      });
      corps.append(form);
    },
  });
}

// ─── Main-d'œuvre : « Est-ce que je peux prendre ce travail ? » ────────────
async function journee(zone, L, vivant) {
  const auj = aujourdHui();
  const jour = el('input', { class: 'entree', id: 'jo-date', type: 'date', value: plusJours(auj, 1), min: auj });
  const besoin = el('select', { class: 'entree', id: 'jo-besoin' }, [1, 2, 3, 4, 5, 6, 8].map(n => el('option', { value: String(n), selected: n === 3 }, pluriel(n, 'employé', 'employés'))));
  const debut = el('input', { class: 'entree', id: 'jo-debut', type: 'time', step: '900', value: '08:00' });
  const fin = el('input', { class: 'entree', id: 'jo-fin', type: 'time', step: '900', value: '16:00' });
  const resultat = el('div', { class: 'em-res', 'aria-live': 'polite' });
  const bouton = el('button', { type: 'submit', class: 'bt p' }, 'Vérifier');
  const form = el('form', { class: 'em-verif', novalidate: true },
    champ('jo-date', 'Jour', jour), champ('jo-besoin', 'Il me faut', besoin),
    champ('jo-debut', 'De', debut), champ('jo-fin', 'À', fin), bouton);
  const verifier = async ev => {
    if (ev) ev.preventDefault();
    boutonOccupe(bouton, true);
    try {
      const r = await lire(`/portal/espace/employes/journee?date=${jour.value}&besoin=${besoin.value}&debut=${debut.value}&fin=${fin.value}`);
      if (!vivant()) return;
      dessinerVerdict(resultat, r, debut.value, fin.value);
    } catch (e) { vider(resultat, el('p', { class: 'erreur-champ' }, e.message)); }
    boutonOccupe(bouton, false);
  };
  form.addEventListener('submit', verifier);
  const prochains = el('div', null, squelette(4));
  vider(zone,
    carte('Vérifier une journée', { id: 'jo-v' }, el('div', { class: 'em-verif-corps' }, form, resultat)),
    carte('Les 14 prochains jours', { id: 'jo-14' }, prochains));
  verifier();
  try {
    const L0 = lundiDe(auj);
    const [a, b, c] = await Promise.all([0, 7, 14].map(n => lire('/portal/espace/employes?semaine=' + plusJours(L0, n))));
    if (!vivant()) return;
    const jours = [...a.jours, ...b.jours, ...c.jours].filter(j => j.date >= auj).slice(0, 14);
    vider(prochains, el('div', { class: 'em-14' }, jours.map(j => el('button', {
      type: 'button', class: 'em-14-l', on: { click: () => { jour.value = j.date; verifier(); jour.scrollIntoView({ behavior: 'smooth', block: 'center' }); } },
    },
    el('div', { class: 'tx' }, el('b', null, jourCourt(j.date)),
      el('span', null, [j.quarts ? pluriel(j.quarts, 'quart', 'quarts') : 'Aucun quart', j.a_combler ? `${j.a_combler} à combler` : '', j.indisponibles.some(x => x.raison === 'conge') ? 'congé' : ''].filter(Boolean).join(' · '))),
    jaugeJour(j, true)))));
  } catch (e) { if (vivant()) erreurEcran(prochains, e); }
}

function dessinerVerdict(zone, r, de, a) {
  const ok = r.possible;
  vider(zone, el('div', { class: 'em-verdict apparait ' + (ok ? 'ok' : 'non') },
    el('div', { class: 'em-v-tete' },
      el('i', { 'aria-hidden': 'true' }, icone(ok ? 'check' : 'annuler')),
      el('div', null,
        el('b', null, ok ? 'Possible' : `Il manque ${pluriel(r.manque, 'employé', 'employés')}`),
        el('span', null, `${r.titre}, ${h(de)} à ${h(a)} · ${pluriel(r.libres.length, 'libre', 'libres')} sur ${r.besoin} demandés`))),
    r.libres.length ? el('div', { class: 'em-v-l' }, el('small', null, 'Libres'), el('div', { class: 'em-noms' }, r.libres.map(x => el('span', { class: 'em-nomp ok' }, x.nom + (x.precise ? '' : ' (dispos non indiquées)'))))) : null,
    r.places.length ? el('div', { class: 'em-v-l' }, el('small', null, 'Déjà placés'), el('div', { class: 'em-noms' }, r.places.map(x => el('span', { class: 'em-nomp' }, x.nom)))) : null,
    r.indisponibles.length ? el('div', { class: 'em-v-l' }, el('small', null, 'Pas disponibles'), el('div', { class: 'em-noms' }, r.indisponibles.map(x => el('span', { class: 'em-nomp gris' }, x.nom + (x.raison === 'conge' ? ' (congé)' : ''))))) : null));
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

function dessinerEquipe(zone, s, charger) {
  etatTextos = !!s.textos;
  const emp = Object.fromEntries(s.employes.map(e => [e.id, e]));
  const demandes = (s.conges || []).filter(c => c.etat === 'demande');
  const decider = async (c, decision, bt) => {
    boutonOccupe(bt, true);
    try {
      const r = await envoyer('/portal/espace/conge/decider', { id: c.id, decision });
      boutonOccupe(bt, false);
      if (decision === 'accepte') {
        await reussir(bt, 'Accepté');
        if (r.quarts_a_revoir && r.quarts_a_revoir.length) annoncer(`${pluriel(r.quarts_a_revoir.length, 'quart est', 'quarts sont')} à réassigner ce jour-là.`, { neutre: true, duree: 7000 });
      } else annoncer('Congé refusé.', { discret: true });
      charger();
    } catch (e) { annoncer(e.message, { erreur: true }); boutonOccupe(bt, false); }
  };
  const enAttente = s.employes.filter(e => e.compte === 'invite').length;
  vider(zone,
    demandes.length ? carte('Demandes de congé', { compte: demandes.length, id: 'eq-co', classe: 'apparait' }, demandes.map(c => el('div', { class: 'em-co' },
      el('i', { class: 'em-av c-' + ((emp[c.employe] || {}).couleur || 'gris'), 'aria-hidden': 'true' }, initiales((emp[c.employe] || {}).nom || '?')),
      el('div', { class: 'tx' }, el('b', null, (emp[c.employe] || {}).nom || 'Employé'),
        el('span', null, (c.du === c.au ? jourCourt(c.du) : `${jourCourt(c.du)} au ${jourCourt(c.au)}`) + (c.motif ? ` · ${c.motif}` : ''))),
      el('div', { class: 'bts' },
        el('button', { type: 'button', class: 'bt', on: { click: e => decider(c, 'refuse', e.currentTarget) } }, 'Refuser'),
        el('button', { type: 'button', class: 'bt p', on: { click: e => decider(c, 'accepte', e.currentTarget) } }, 'Accepter'))))) : null,
    carte('Équipe', {
      compte: s.employes.length, id: 'eq-l',
      droite: el('button', { type: 'button', class: 'bt p', on: { click: () => feuilleInviter(charger) } }, icone('ajout'), 'Inviter un employé'),
    }, s.employes.length ? [
      enAttente ? el('p', { class: 'em-eq-note' }, `${pluriel(enAttente, 'invitation attend', 'invitations attendent')} que l’employé crée son compte.`) : null,
      s.employes.map(e => el('button', {
        type: 'button', class: 'em-el eq', on: { click: () => feuilleEmploye({ employe: e, apres: charger }) },
      },
      el('i', { class: 'em-av c-' + e.couleur, 'aria-hidden': 'true' }, initiales(e.nom)),
      el('div', { class: 'tx' }, el('b', null, e.nom),
        el('span', null, [e.poste, e.taux_cents ? `${argent(e.taux_cents)}\u00a0/\u00a0h` : ''].filter(Boolean).join(' · ') || 'Employé'),
        el('span', { class: 'sb' }, resumeDispos(e.dispos))),
      pastilleCompte(e)))] : el('div', { class: 'em-vide-eq' },
      el('b', null, 'Invitez votre équipe'),
      el('p', null, 'Chaque employé reçoit un lien, crée son compte et voit son horaire sur son téléphone. Il confirme ses quarts, note ses heures et demande ses congés.'),
      el('button', { type: 'button', class: 'bt p', on: { click: () => feuilleInviter(charger) } }, icone('ajout'), 'Inviter un employé'))));
}

// « Inviter un employé » : le nom suffit (cellulaire pour lui texter le lien) ; l'employé remplit le reste.
function feuilleInviter(charger) {
  let cree = false;
  ouvrirFeuille({
    titre: 'Inviter un employé',
    sous: 'Il reçoit un lien, crée son compte et voit son horaire. Vous pourrez compléter sa fiche ensuite.',
    apres: () => { if (cree) charger(); },
    construire(corps, f) {
      const nom = el('input', { class: 'entree', id: 'in-nom', maxlength: '60', autocapitalize: 'words', autocomplete: 'off', required: true });
      const tel = el('input', { class: 'entree', id: 'in-tel', type: 'tel', inputmode: 'tel', maxlength: '40', autocomplete: 'off', placeholder: '819 555-0123' });
      const poste = el('input', { class: 'entree', id: 'in-poste', maxlength: '40', list: 'in-postes', autocomplete: 'off' });
      const postes = el('datalist', { id: 'in-postes' }, ['Déménageur', 'Chauffeur', 'Chef d’équipe', 'Aide'].map(p => el('option', { value: p })));
      const taux = el('input', { class: 'entree num', id: 'in-taux', inputmode: 'decimal', maxlength: '8', placeholder: '22,00', autocomplete: 'off' });
      const err = erreurBloc();
      const b = el('button', { type: 'submit', class: 'bt p plein' }, icone('envoyer'), 'Créer l’invitation');
      const cle = hex(8);
      const form = el('form', { class: 'pile', novalidate: true },
        champ('in-nom', 'Nom de l’employé', nom),
        champ('in-tel', 'Cellulaire (pour lui texter le lien)', tel),
        el('div', { class: 'em-2' }, champ('in-poste', 'Poste', poste, postes), champ('in-taux', 'Taux horaire ($)', taux)),
        err, b);
      form.addEventListener('submit', async ev => {
        ev.preventDefault();
        montrer(err, '');
        if (!nom.value.trim()) { montrer(err, 'Écrivez le nom de l’employé.'); secouer(form); nom.focus(); return; }
        const t = taux.value.trim().replace(/\s/g, '').replace(',', '.');
        if (t && !/^\d{1,3}(\.\d{1,2})?$/.test(t)) { montrer(err, 'Écrivez le taux horaire, par exemple 22,50.'); secouer(form); taux.focus(); return; }
        boutonOccupe(b, true);
        try {
          const r = await envoyer('/portal/espace/employe', {
            nom: nom.value.trim(), telephone: tel.value.trim(), poste: poste.value.trim(), taux_cents: t ? Math.round(Number(t) * 100) : 0, cle,
          });
          cree = true;
          const inv = await envoyer('/portal/espace/employe/invitation', { id: r.employe.id, envoyer: etatTextos ? '1' : '' });
          boutonOccupe(b, false);
          await reussir(b, 'Invitation prête');
          f.fermer();
          feuilleLien(inv, r.employe, charger);
        } catch (e) { montrer(err, e.message); secouer(form); boutonOccupe(b, false); }
      });
      corps.append(form);
    },
  });
}

let etatTextos = false;

// Le lien d'invitation (ou de nouveau mot de passe) : texto, partage ou copie.
function feuilleLien(r, employe, apres = null) {
  const qui = prenom(employe.nom);
  const reinit = r.compte === 'actif';
  ouvrirFeuille({
    titre: reinit ? 'Lien de nouveau mot de passe' : 'Invitation prête',
    apres,
    construire(corps) {
      const parTexto = r.envoi === 'texto_commerce';
      const partager = navigator.share && !ordi()
        ? el('button', {
          type: 'button', class: 'bt plein',
          on: { click: async () => { try { await navigator.share({ text: r.texte }); } catch (e) { /* annulé */ } } },
        }, icone('partager'), 'Partager…') : null;
      corps.append(
        el('div', { class: 'em-lien-tete' }, crochet('grand'),
          el('b', null, parTexto ? `Lien envoyé par texto à ${qui}` : reinit ? `Envoyez ce lien à ${qui}` : `Envoyez ce lien à ${qui}`),
          el('p', null, reinit
            ? `${qui} choisit un nouveau mot de passe. Ses autres appareils sont déconnectés. Le lien vaut 7 jours et ne sert qu’une fois.`
            : `${qui} ouvre le lien, crée son compte (cellulaire ou courriel, et un mot de passe) et voit son horaire. Le lien vaut 7 jours et ne sert qu’une fois.`)),
        el('div', { class: 'em-lien' }, icone('lien'), el('span', null, r.lien.replace(/^https:\/\//, ''))),
        el('div', { class: 'rangee-bt em-lien-bts' },
          !parTexto && r.sms_url && !ordi() ? el('a', { class: 'bt p plein', href: r.sms_url }, icone('sms'), `Texter à ${qui}`) : null,
          partager,
          el('button', {
            type: 'button', class: 'bt plein' + (!parTexto && (!r.sms_url || ordi()) && !partager ? ' p' : ''),
            on: { click: async e => { if (await copier(r.texte)) reussir(e.currentTarget, 'Message copié', { son: false }); else annoncer('Copie impossible.', { erreur: true }); } },
          }, icone('copier'), 'Copier le message')));
    },
  });
}

function feuilleEmploye({ employe, apres }) {
  let change = false;
  ouvrirFeuille({
    titre: employe.nom,
    focusChamp: false,
    sous: [employe.poste, employe.taux_cents ? `${argent(employe.taux_cents)}\u00a0/\u00a0h` : ''].filter(Boolean).join(' · '),
    apres: () => { if (change) apres(); },
    construire(corps, f) {
      const x = employe;
      // Le compte de l'employé, d'abord : c'est ce que le patron vient voir le plus souvent
      const lienBt = (texte, nouveau, classe = 'bt t') => el('button', {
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
      }, icone(nouveau ? 'lien' : 'envoyer'), texte);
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
        aucun: ['Pas encore invité', `Invitez ${prenom(x.nom)} : un lien lui permet de créer son compte et de voir son horaire.`, [lienBt('Inviter', false, 'bt p')]],
        invite: expire
          ? ['Invitation envoyée', `Le lien envoyé le ${dateCourte(x.invite_le)} n’est plus valable. Envoyez-en un nouveau à ${prenom(x.nom)}.`, [lienBt('Envoyer un nouveau lien', false, 'bt p')]]
          : ['Invitation envoyée', `${prenom(x.nom)} n’a pas encore créé son compte. Lien envoyé le ${dateCourte(x.invite_le)}, valable jusqu’au ${dateCourte(finLien)}`, [lienBt('Renvoyer le lien', false), lienBt('Nouveau lien', true, 'bt q')]],
        actif: ['Compte actif', `${prenom(x.nom)} se connecte avec son cellulaire ou son courriel. Compte créé le ${dateCourte(x.compte_le)}`, [lienBt('Mot de passe oublié', true), couper]],
        coupe: ['Accès coupé', `${prenom(x.nom)} ne peut plus se connecter. Un nouveau lien lui redonne l’accès.`, [lienBt('Rouvrir l’accès', true, 'bt p')]],
      };
      const [titreC, texteC, bts] = etats[x.compte] || etats.aucun;
      corps.append(el('div', { class: 'em-acces' },
        el('div', { class: 'em-acces-t' }, pastilleCompte(x), el('b', { class: 'sr' }, titreC)),
        el('small', null, texteC),
        el('div', { class: 'bts' }, bts)));

      const nom = el('input', { class: 'entree', id: 'ep-nom', maxlength: '60', value: x.nom, autocapitalize: 'words', autocomplete: 'off', required: true });
      const tel = el('input', { class: 'entree', id: 'ep-tel', type: 'tel', inputmode: 'tel', maxlength: '40', value: x.telephone ? x.telephone.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '$1 $2-$3') : '', autocomplete: 'off' });
      const courriel = el('input', { class: 'entree', id: 'ep-courriel', type: 'email', inputmode: 'email', maxlength: '254', value: x.courriel, autocapitalize: 'none', autocomplete: 'off' });
      const poste = el('input', { class: 'entree', id: 'ep-poste', maxlength: '40', value: x.poste, list: 'ep-postes', autocomplete: 'off' });
      const postes = el('datalist', { id: 'ep-postes' }, ['Déménageur', 'Chauffeur', 'Chef d’équipe', 'Aide'].map(p => el('option', { value: p })));
      const taux = el('input', { class: 'entree num', id: 'ep-taux', inputmode: 'decimal', maxlength: '8', value: x.taux_cents ? (x.taux_cents / 100).toFixed(2).replace('.', ',') : '', placeholder: '22,00', autocomplete: 'off' });
      // Disponibilités : une ligne par jour (case + de / à)
      const d = x.dispos || {};
      const lignes = JOURS.map((nomJ, i) => {
        const p = (d[i] || [])[0] || '';
        const coche = el('input', { type: 'checkbox', id: 'ep-j' + i, checked: x.dispos ? !!p : i < 5 });
        const de = el('input', { class: 'entree', type: 'time', step: '900', value: p ? p.slice(0, 5) : '07:00', 'aria-label': `${nomJ}, de` });
        const a = el('input', { class: 'entree', type: 'time', step: '900', value: p ? p.slice(6) : '18:00', 'aria-label': `${nomJ}, à` });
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
        el('div', { class: 'em-2' }, champ('ep-poste', 'Poste', poste, postes), champ('ep-taux', 'Taux horaire ($)', taux)),
        el('fieldset', { class: 'champ' }, el('legend', { class: 'lb' }, 'Disponibilités habituelles'),
          el('div', { class: 'em-dispos' }, lignes.map(l => l.n)),
          el('p', { class: 'aide-champ' }, x.compte === 'actif' ? `${prenom(x.nom)} peut aussi les changer dans son app.` : 'L’employé pourra aussi les changer dans son app.')),
        err, bouton);
      form.addEventListener('submit', async ev => {
        ev.preventDefault();
        montrer(err, '');
        if (!nom.value.trim()) { montrer(err, 'Écrivez le nom de l’employé.'); secouer(form); nom.focus(); return; }
        const t = taux.value.trim().replace(/\s/g, '').replace(',', '.');
        if (t && !/^\d{1,3}(\.\d{1,2})?$/.test(t)) { montrer(err, 'Écrivez le taux horaire, par exemple 22,50.'); secouer(form); taux.focus(); return; }
        const dispos = {};
        for (const l of lignes) if (l.coche.checked) {
          if (!l.de.value || !l.a.value || l.de.value >= l.a.value) { montrer(err, `Vérifiez les heures du ${JOURS[l.i].toLowerCase()}.`); secouer(l.n); return; }
          dispos[l.i] = [`${l.de.value}-${l.a.value}`];
        }
        boutonOccupe(bouton, true);
        try {
          await envoyer('/portal/espace/employe', {
            id: x.id, nom: nom.value.trim(), telephone: tel.value.trim(), courriel: courriel.value.trim(),
            poste: poste.value.trim(), taux_cents: t ? Math.round(Number(t) * 100) : 0, dispos, cle,
          });
          change = true;
          boutonOccupe(bouton, false);
          await reussir(bouton, 'Enregistré');
          f.fermer();
        } catch (e) { montrer(err, e.message); secouer(form); boutonOccupe(bouton, false); }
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
      dessinerPaie(corps, r, choix);
    } catch (e) { if (vivant()) erreurEcran(corps, e, charger); }
  };
  for (const p of P) puces.append(el('button', { type: 'button', dataset: { k: p[0] }, on: { click: () => { choix = p; charger(); } } }, p[1]));
  vider(zone, el('div', { class: 'em-barre' }, puces), corps);
  await charger();
}

function dessinerPaie(zone, r, choix) {
  const t = r.total || {};
  const lignes = r.employes || [];
  const kpi = (lb, vl, sd) => el('div', { class: 'carte kpi' }, el('div', { class: 'lb' }, lb), el('div', { class: 'vl num' }, vl), sd ? el('div', { class: 'sd' }, sd) : null);
  const exporter = () => {
    const sep = ';';
    const n = v => String(v).replace('.', ',');
    const rangs = [['Employé', 'Poste', 'Quarts', 'Heures', 'Heures supplémentaires', 'Taux horaire', 'Paie brute estimée'].join(sep)]
      .concat(lignes.map(l => [l.nom, l.poste || '', l.quarts, n((l.minutes / 60).toFixed(2)), n((l.minutes_sup / 60).toFixed(2)), n((l.taux_cents / 100).toFixed(2)), n((l.brut_cents / 100).toFixed(2))]
        .map(v => /[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v).join(sep)));
    const blob = new Blob(['﻿' + rangs.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `paie-${r.du}-au-${r.au}.csv`, hidden: true });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  };
  const tableau = el('table', { class: 'tab' },
    el('thead', null, el('tr', null, ['Employé', 'Quarts', 'Heures', 'Dont sup.', 'Taux'].map(x => el('th', { scope: 'col' }, x)), el('th', { scope: 'col', class: 'mt' }, 'Paie brute'))),
    el('tbody', null, lignes.map(l => el('tr', null,
      el('td', null, el('span', { class: 'nm' }, l.nom), el('div', { class: 'sb' }, l.pointes === l.quarts ? 'Heures pointées' : l.pointes ? `${l.pointes} sur ${l.quarts} pointés` : 'Heures prévues')),
      el('td', { class: 'num' }, nombre(l.quarts)), el('td', { class: 'num nw' }, heures(l.minutes)),
      el('td', { class: 'num nw' + (l.minutes_sup ? ' att' : '') }, l.minutes_sup ? heures(l.minutes_sup) : '—'),
      el('td', { class: 'num nw' }, l.taux_cents ? argent(l.taux_cents) : '—'),
      el('td', { class: 'mt num' }, argent(l.brut_cents))))));
  const liste = el('div', null, lignes.map(l => el('div', { class: 'liste-l' },
    el('div', { class: 'tx' }, el('div', { class: 'nm' }, el('span', null, l.nom)),
      el('div', { class: 'mt2' }, `${heures(l.minutes)}${l.minutes_sup ? ` dont ${heures(l.minutes_sup)} sup.` : ''} · ${l.taux_cents ? argent(l.taux_cents) + '\u00a0/\u00a0h' : 'taux à écrire'}`)),
    el('div', { class: 'dr' }, el('b', { class: 'num' }, argent(l.brut_cents))))));
  vider(zone,
    el('div', { class: 'kpis apparait' },
      kpi('Heures', heures(t.minutes), choix[1]),
      kpi('Heures supplémentaires', heures(t.minutes_sup), 'Au-delà de 40 h par semaine'),
      kpi('Paie brute estimée', argent(t.brut_cents), 'Avant retenues à la source')),
    lignes.length ? el('div', { class: 'cl-zone' }, el('div', { class: 'carte cl-carte apparait' },
      el('div', { class: 'cl-tableau' }, tableau),
      el('div', { class: 'cl-liste' }, liste),
      el('div', { class: 'tab-pied' },
        el('span', null, 'Heures supplémentaires à 150 %, semaine du lundi au dimanche.'),
        el('div', { class: 'bts' }, el('button', { type: 'button', class: 'bt', on: { click: exporter } }, icone('export'), 'Exporter (Excel)')))))
      : el('div', { class: 'carte' }, el('p', { class: 'vide' }, 'Aucun quart envoyé pendant cette période.')));
}
