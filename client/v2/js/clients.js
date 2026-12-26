// Dossiers (un dossier = un client et ses travaux) : puces Tous / À traiter / Soumissions / Acceptés / Impayés, recherche,
// tableau (ordinateur) ou liste (téléphone), 25 par page, « Exporter (Excel) », « Nouveau dossier ».
import {
  el, vider, icone, enteteEcran, squelette, erreurEcran, argent, nombre, attendre, estOrdi, heure, jourMois, ecartJours,
  pastilleStatut, pastillePaiement, pastilleUrgence, STATUTS, PAIEMENTS, cleJour, morceaux, maintenant, annoncer, majuscule,
} from './ui.js';
import { lire } from './api.js';
import { listeConnue, relireListe } from './donnees.js';
import { nouveauClient } from './feuilles.js';

const FILTRES = [
  ['tous', 'Tous'], ['a_traiter', 'À traiter'], ['soumissions', 'Soumissions'], ['acceptees', 'Acceptés'], ['impayes', 'Impayés'],
];
const memoire = { filtre: 'tous', q: '', page: 1, compteurs: null };

export async function afficher(zone, args, vivant) {
  const filtre = FILTRES.some(([k]) => k === args[0]) ? args[0] : 'tous';
  if (filtre !== memoire.filtre) memoire.page = 1;
  memoire.filtre = filtre;
  const ordi = estOrdi();

  const recherche = el('input', {
    class: 'entree', type: 'search', id: 'cl-q', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search',
    placeholder: 'Nom, numéro ou courriel', value: memoire.q,
  });
  const puces = el('div', { class: 'puces', role: 'group', 'aria-label': 'Filtrer les dossiers' },
    FILTRES.map(([k, t]) => el('button', {
      type: 'button', 'aria-pressed': String(k === filtre), dataset: { filtre: k },
      on: { click: () => { location.hash = k === 'tous' ? '#clients' : '#clients/' + k; } },
    }, t, el('small', { class: 'num' }, memoire.compteurs ? nombre(memoire.compteurs[k] || 0) : ''))));
  const resultats = el('div', { class: 'cl-zone' });
  const actions = [];
  if (ordi) actions.push(el('button', { type: 'button', class: 'bt', on: { click: e => exporter(e.currentTarget) } }, icone('export'), 'Exporter (Excel)'));
  actions.push(el('button', { type: 'button', class: 'bt p', dataset: { ici: 'nouveau-dossier' }, on: { click: () => nouveauClient({ apres: r => { location.hash = '#client/' + r.id; } }) } }, icone('ajout'), 'Nouveau dossier'));
  vider(zone,
    enteteEcran('Dossiers', { actions }),
    el('div', { class: 'outils' },
      el('div', { class: 'recherche' }, icone('cherche'), el('label', { class: 'sr', for: 'cl-q' }, 'Rechercher un dossier'), recherche),
      puces),
    resultats);

  let demande = 0;                     // seule la dernière recherche compte (« Mar » lent ne remplace pas « Marc »)
  const remplir = r => {
    memoire.compteurs = r.compteurs || memoire.compteurs;
    for (const x of puces.querySelectorAll('button')) {
      x.querySelector('small').textContent = memoire.compteurs ? nombre(memoire.compteurs[x.dataset.filtre] || 0) : '';
    }
    montrer(resultats, r, charger);
  };
  const charger = async () => {
    const n = ++demande;
    const chemin = `/portal/espace/clients?filtre=${memoire.filtre}&q=${encodeURIComponent(memoire.q)}&page=${memoire.page}`;
    const connue = listeConnue(chemin);
    if (connue) remplir(connue);
    try {
      const r = await relireListe(chemin);
      if (r && vivant() && n === demande) remplir(r);
    } catch (e) {
      if (!vivant() || n !== demande) return;
      if (connue) annoncer(e.message, { erreur: true }); else erreurEcran(resultats, e, charger);
    }
  };
  recherche.addEventListener('input', attendre(() => { memoire.q = recherche.value.trim(); memoire.page = 1; charger(); }, 300));
  recherche.addEventListener('keydown', e => { if (e.key === 'Escape' && recherche.value) { recherche.value = ''; memoire.q = ''; memoire.page = 1; charger(); } });
  const lecture = charger();
  if (resultats.children.length) return;              // déjà lus : montrés tout de suite, la réponse les corrigera
  resultats.append(squelette(5));
  await lecture;
}

export const rafraichir = afficher;
export const relire = afficher;     // après « Annuler » (compteurs et liste)

function contact(c) {
  return c.tel || c.courriel || '';
}

// Dernière activité, sans l'année en cours : « Aujourd'hui, 9 h 48 », « Hier, 19 h 40 », « 4 déc. », « 29 oct. 2025 ».
// Au téléphone, la forme courte (« 9 h 48 », « hier ») suit les travaux et tient toujours en entier.
function activite(d, court = false) {
  if (!d) return '';
  const n = ecartJours(d);
  if (n === 0) return court ? heure(d) : `Aujourd’hui, ${heure(d)}`;
  if (n === 1) return court ? 'hier' : `Hier, ${heure(d)}`;
  return jourMois(d);
}

function montrer(zone, r, charger) {
  const clients = r.clients || [];
  if (!clients.length) {
    const vide = memoire.filtre === 'tous' && !memoire.q ? 'Aucun dossier.' : 'Aucun résultat.';
    vider(zone, el('div', { class: 'carte' }, el('p', { class: 'vide' }, vide)));
    return;
  }
  const total = memoire.filtre === 'impayes' && r.total_impayes_cents
    ? el('div', { class: 'total-filtre' }, el('span', null, 'Total impayé'), el('b', { class: 'num' }, argent(r.total_impayes_cents)))
    : null;

  // Ordinateur : tableau (quand la largeur le permet ; sinon la même liste qu'au téléphone)
  const tableau = el('table', { class: 'tab tab-dossiers' },
    el('thead', null, el('tr', null,
      el('th', { scope: 'col', class: 'ind' }, 'Client'), el('th', { scope: 'col' }, 'Travaux'), el('th', { scope: 'col' }, 'Statut'),
      el('th', { scope: 'col' }, 'Paiement'), el('th', { scope: 'col', class: 'mt' }, 'Montant'), el('th', { scope: 'col' }, 'Dernière activité'))),
    el('tbody', null, clients.map(c => {
      const tr = el('tr', { class: 'cliquable' },
        el('td', { class: 'ind' },
          el('a', { class: 'nm', href: '#client/' + c.id },
            el('span', { class: 'point' + (c.attend ? '' : ' v'), title: c.attend ? 'À traiter' : null, 'aria-hidden': 'true' }),
            c.nom,
            c.attend ? el('span', { class: 'sr' }, ' (à traiter)') : null),
          c.urgence ? el('span', { class: 'cl-urg' }, pastilleUrgence()) : null,
          el('div', { class: 'sb' }, contact(c))),
        el('td', { class: 'trav' }, el('span', { class: 'trav-t' }, c.apercu || '—')),
        el('td', null, pastilleStatut(c.statut, true)),
        el('td', null, c.paiement ? pastillePaiement(c.paiement.etat) : el('span', { class: 'vide-c' }, '—')),
        el('td', { class: 'mt num' }, c.paiement ? argent(c.paiement.montant_cents) : el('span', { class: 'vide-c' }, '—')),
        el('td', { class: 'nw sb' }, activite(c.derniere)));
      tr.addEventListener('click', e => { if (!e.target.closest('a, button')) location.hash = '#client/' + c.id; });
      return tr;
    })));

  const liste = el('div', { class: 'liste-clients' }, clients.map(c => el('a', { class: 'liste-l', href: '#client/' + c.id },
    el('div', { class: 'tx' },
      el('div', { class: 'nm' },
        el('span', { class: 'point' + (c.attend ? '' : ' v'), 'aria-hidden': 'true' }),
        el('span', null, c.nom),
        c.attend ? el('span', { class: 'sr' }, ' (à traiter)') : null,
        c.urgence ? pastilleUrgence() : null),
      // Seuls les travaux se coupent : la date reste entière
      el('div', { class: 'mt2' },
        c.apercu ? el('span', { class: 'mt2-t' }, c.apercu) : null,
        c.derniere ? el('span', { class: 'mt2-d' }, c.apercu ? activite(c.derniere, true) : majuscule(activite(c.derniere, true))) : null)),
    el('div', { class: 'dr' },
      c.paiement ? pastillePaiement(c.paiement.etat) : pastilleStatut(c.statut, true),
      c.paiement ? el('b', { class: 'num' }, argent(c.paiement.montant_cents)) : null))));

  const pied = el('div', { class: 'tab-pied' },
    el('span', null, r.pages > 1 ? `Page ${nombre(r.page)} sur ${nombre(r.pages)}` : `${nombre(clients.length)} ${clients.length > 1 ? 'dossiers' : 'dossier'}`),
    el('div', { class: 'bts' },
      !estOrdi() ? el('button', { type: 'button', class: 'bt', on: { click: e => exporter(e.currentTarget) } }, icone('export'), 'Exporter (Excel)') : null,
      r.pages > 1 ? el('button', { type: 'button', class: 'bt', disabled: r.page <= 1, on: { click: () => { memoire.page -= 1; charger(); haut(); } } }, 'Précédent') : null,
      r.pages > 1 ? el('button', { type: 'button', class: 'bt', disabled: r.page >= r.pages, on: { click: () => { memoire.page += 1; charger(); haut(); } } }, 'Suivant') : null));

  vider(zone, el('div', { class: 'carte cl-carte' },
    total,
    el('div', { class: 'cl-tableau' }, tableau),
    el('div', { class: 'cl-liste' }, liste),
    pied));
}

function haut() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ─── Export : CSV UTF-8 avec BOM, séparateur « ; » (Excel au Québec), toutes les pages du filtre ──
function cellule(v) {
  let t = String(v === null || v === undefined ? '' : v).replace(/[\u202F\u00A0]/g, ' ');
  if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;                      // jamais une formule
  return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

function horodatage(d) {
  const p = morceaux(d);
  return `${cleJour(d)} ${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`;
}

function montantExcel(cents) {
  return (Math.round(cents) / 100).toFixed(2).replace('.', ',');
}

async function exporter(bouton) {
  bouton.disabled = true;
  bouton.classList.add('occupe');
  try {
    const tous = [];
    let page = 1, pages = 1;
    do {
      const r = await lire(`/portal/espace/clients?filtre=${memoire.filtre}&q=${encodeURIComponent(memoire.q)}&page=${page}`);
      tous.push(...(r.clients || []));
      pages = r.pages || 1;
      page += 1;
    } while (page <= pages && page <= 40);
    const lignes = [['Nom', 'Téléphone', 'Courriel', 'Travaux', 'Statut', 'Montant', 'Paiement', 'Dernière activité']];
    for (const c of tous) {
      lignes.push([
        c.nom, c.tel || '', c.courriel || '', c.apercu || '', (STATUTS[c.statut] || STATUTS.nouvelle).long,
        c.paiement ? montantExcel(c.paiement.montant_cents) : '',
        c.paiement && PAIEMENTS[c.paiement.etat] ? PAIEMENTS[c.paiement.etat].long : '',
        c.derniere ? horodatage(c.derniere) : '',
      ]);
    }
    const texte = '\uFEFF' + lignes.map(l => l.map(cellule).join(';')).join('\r\n') + '\r\n';
    const url = URL.createObjectURL(new Blob([texte], { type: 'text/csv;charset=utf-8' }));
    const nomFichier = `dossiers-${cleJour(maintenant())}.csv`;
    const a = el('a', { href: url, download: nomFichier, hidden: true });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
    annoncer(`${nombre(tous.length)} ${tous.length > 1 ? 'dossiers exportés' : 'dossier exporté'}.`);
  } catch (e) {
    annoncer(e.message, { erreur: true });
  } finally {
    bouton.disabled = false;
    bouton.classList.remove('occupe');
  }
}

export { exporter };
