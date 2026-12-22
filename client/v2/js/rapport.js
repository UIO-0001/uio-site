// Rapport mensuel : l'activité du mois (demandes, soumissions, travaux acceptés, paiements), les
// demandes par source, l'agent répondeur (appels, hors des heures d'ouverture, urgences, minutes du
// forfait) et les visites du site (30 derniers jours, lues en différé : jamais bloquantes ; seulement
// pour le mois en cours, puisqu'elles ne suivent pas le mois choisi).
import { etat } from './etat.js';
import {
  el, vider, carte, enteteEcran, squelette, erreurEcran, argent, nombre, pluriel, moisTitre, cleMois, maintenant, icone,
  jourMois, versDate, duree, SOURCES, MOIS, retourPlus,
} from './ui.js';
import { lire } from './api.js';
import { chargerCentre, demandes30Jours, chargerAccueil } from './donnees.js';
import { siteOffert, afficher as afficherSite } from './site.js';
import { chatbotOffert, afficher as afficherChatbot } from './chatbot.js';

// « Rapport » : un seul écran, des onglets Mois, Site et Chatbot (seulement ceux qui sont offerts).
// Les adresses #rapport[/AAAA-MM], #rapport/site et #rapport/chatbot ; les anciennes #site et #chatbot
// ouvrent le bon onglet (app.js).
const ONGLETS = [
  ['mois', 'Mois', 'Rapport mensuel', () => true],
  ['site', 'Site', 'Votre site', siteOffert],
  ['chatbot', 'Chatbot', 'Chatbot', chatbotOffert],
];

export function onglet(args) {
  const demande = args[0] === 'site' || args[0] === 'chatbot' ? args[0] : 'mois';
  const o = ONGLETS.find(x => x[0] === demande);
  return o[3]() ? demande : 'mois';
}

export async function afficher(zone, args, vivant) {
  // Les onglets offerts viennent des drapeaux du commerce : à attendre seulement à la 1re ouverture sur cet appareil
  if (!Object.keys(etat.drapeaux).length) {
    vider(zone, retourPlus('rapport'), enteteEcran('Rapport'), el('div', { class: 'pile' }, squelette(5)));
    try { await chargerAccueil(); } catch (e) { /* l'écran dira l'erreur */ }
    if (!vivant()) return;
  }
  const courant = onglet(args);
  const entreprise = (etat.compte && etat.compte.entreprise) || '';
  const titre = ONGLETS.find(x => x[0] === courant)[2];
  document.title = entreprise ? `${titre} · ${entreprise}` : titre;
  const offerts = ONGLETS.filter(x => x[3]());
  const ent = (sous, actions) => {
    const f = document.createDocumentFragment();
    f.append(retourPlus('rapport'), enteteEcran('Rapport', { sous, actions }));
    if (offerts.length > 1) {
      f.append(el('div', { class: 'puces vues rap-onglets', role: 'group', 'aria-label': 'Rapport' },
        offerts.map(([k, t]) => el('button', {
          type: 'button', 'aria-pressed': String(k === courant),
          on: { click: () => { location.hash = k === 'mois' ? '#rapport' : '#rapport/' + k; } },
        }, t))));
    }
    return f;
  };
  if (courant === 'site') return afficherSite(zone, args, vivant, ent);
  if (courant === 'chatbot') return afficherChatbot(zone, args, vivant, ent);
  return afficherMois(zone, args, vivant, ent);
}

export const rafraichir = afficher;

const EVENEMENTS = { clic_appel: 'Clics sur « Appeler »', clic_courriel: 'Clics sur « Courriel »', generate_lead: 'Formulaires envoyés' };

async function afficherMois(zone, args, vivant, ent) {
  const demande = /^\d{4}-\d{2}$/.test(args[0] || '') ? args[0] : '';
  const mois = demande || cleMois(maintenant());
  vider(zone, ent(moisTitre(mois)),
    el('div', { class: 'rap-grille' }, el('div', { class: 'pile' }, squelette(5)), el('div', { class: 'pile' }, squelette(4))));
  const charger = async () => {
    try {
      const [m, rap] = await Promise.all([
        lire('/portal/espace/mois?mois=' + mois),
        etat.drapeaux.agent ? lire('/portal/rapport?mois=' + mois).catch(() => null) : Promise.resolve(null),
      ]);
      if (!vivant()) return;
      montrer(zone, m, rap, vivant, ent);
    } catch (e) {
      if (vivant()) erreurEcran(zone, e, charger);
    }
  };
  await charger();
}


// « novembre » pour « 2026-11 » (l'année seulement si ce n'est pas l'année en cours)
function nomMois(cle) {
  const [a, m] = String(cle).split('-').map(Number);
  return (MOIS[m - 1] || '') + (String(a) !== cleMois(maintenant()).slice(0, 4) ? ` ${a}` : '');
}

function moisAvant(cle) {
  const [a, m] = String(cle).split('-').map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
}

// Le mois d'avant est toujours compté au complet : pendant le mois en cours, on le dit au lieu d'écrire
// « contre » (4 demandes au 7 déc. ne sont pas une baisse par rapport à 15 en novembre)
function comparaison(n, cle, enCours) {
  if (typeof n !== 'number') return null;
  const nom = nomMois(moisAvant(cle));
  return enCours ? `${nom.charAt(0).toUpperCase()}${nom.slice(1)} au complet\u00a0:\u00a0${nombre(n)}` : `contre ${nombre(n)} en ${nom}`;
}

function ligneChiffre(n, titre, sous = null, moyen = false) {
  return el('div', null, el('span', { class: 'lb' }, titre), el('span', { class: 'n num' + (moyen ? ' moyen' : '') }, n),
    sous ? el('span', { class: 'sd' }, sous) : null);
}

function navigation(m) {
  const dispo = (m.mois_disponibles || []).map(x => x.mois).sort();
  const i = dispo.indexOf(m.mois);
  const avant = i > 0 ? dispo[i - 1] : null;
  const apres = i >= 0 && i < dispo.length - 1 ? dispo[i + 1] : null;
  // Comme la semaine des Employés : ‹ Décembre 2026 ›
  return el('div', { class: 'mois-nav em-sem' },
    el('button', { type: 'button', class: 'bt q ic', 'aria-label': 'Mois précédent', disabled: !avant, on: { click: () => { location.hash = '#rapport/' + avant; } } }, icone('retour')),
    el('b', { class: 'num', 'aria-live': 'polite' }, moisTitre(m.mois)),
    el('button', { type: 'button', class: 'bt q ic', 'aria-label': 'Mois suivant', disabled: !apres, on: { click: () => { location.hash = '#rapport/' + apres; } } }, icone('chev')));
}

function montrer(zone, m, rap, vivant, ent) {
  const enCours = m.mois === cleMois(maintenant());
  const prec = m.mois_precedent;
  const pay = m.paiements || { nombre: 0, total_cents: 0 };

  // Le mois en cours n'est pas fini : sa période est écrite dans l'en-tête de la carte
  const periode = enCours ? el('span', { class: 'rap-periode' }, `Jusqu’au ${jourMois(maintenant())}`) : null;
  const activite = carte('Activité du mois', { id: 'ra-activite', droite: periode }, el('div', { class: 'chiffres-l' },
    ligneChiffre(nombre(m.demandes || 0), 'Demandes reçues', prec ? comparaison(prec.demandes || 0, m.mois, enCours) : null),
    ligneChiffre(nombre(m.soumissions || 0), 'Soumissions envoyées'),
    ligneChiffre(nombre(m.acceptees || 0), 'Travaux acceptés', m.refusees ? pluriel(m.refusees, 'soumission refusée', 'soumissions refusées') : null),
    ligneChiffre(argent(pay.total_cents), 'Paiements reçus', pluriel(pay.nombre, 'paiement', 'paiements'), true),
    m.a_recevoir_fin_cents !== undefined && m.a_recevoir_fin_cents !== null
      ? ligneChiffre(argent(m.a_recevoir_fin_cents), enCours ? 'À recevoir aujourd’hui' : 'À recevoir à la fin du mois', null, true) : null));

  const sources = m.demandes_par_source || m.par_source || {};
  const cles = ['formulaire', 'chatbot', 'manuel', 'appel', 'texto'].filter(k => sources[k]);
  const max = Math.max(1, ...cles.map(k => sources[k]));
  const parSource = carte('Demandes par source', { id: 'ra-sources' }, cles.length
    ? el('div', { class: 'vis-bloc sans-trait' }, el('div', { class: 'barres' }, cles.map(k => el('div', { class: 'b' },
      el('span', null, SOURCES[k]),
      el('i', { class: sources[k] === max ? 'f' : '', style: { '--part': `${Math.max(2, Math.round(sources[k] / max * 100))}%` } }),
      el('b', { class: 'num' }, nombre(sources[k]))))))
    : el('p', { class: 'vide' }, enCours ? 'Aucune demande ce mois-ci.' : 'Aucune demande ce mois-là.'));

  // Gauche : l'activité et les sources ; droite : l'agent répondeur et les visites (sinon les sources)
  const gauche = el('div', { class: 'pile' }, activite);
  const droite = el('div', { class: 'pile' });

  // L'agent répondeur : chiffres de /portal/espace/mois, minutes du forfait de /portal/rapport
  const ap = m.appels || (rap && rap.appels && rap.appels.disponible !== false ? rap.appels : null);
  if (ap) {
    const total = ap.total !== undefined ? ap.total : ap.repondus;
    const morceaux = [el('div', { class: 'chiffres-l' },
      ligneChiffre(nombre(total || 0), 'Appels répondus', comparaison(ap.mois_precedent, m.mois, enCours)),
      ligneChiffre(nombre(ap.hors_heures || 0), 'Hors des heures d’ouverture', rap && rap.heures_bureau ? `Heures de bureau : ${rap.heures_bureau}` : null),
      ligneChiffre(nombre(ap.urgences || 0), 'Urgences transférées'),
      ap.rendez_vous !== undefined ? ligneChiffre(nombre(ap.rendez_vous || 0), 'Rendez-vous pris par l’agent') : null)];
    const f = rap && rap.forfait;
    if (f && f.incluses) {
      const part = Math.min(100, Math.round((f.minutes || 0) / f.incluses * 100));
      const renouvellement = versDate(f.cycle_au);
      renouvellement.setDate(renouvellement.getDate() + 1);
      morceaux.push(el('div', { class: 'forfait' },
        el('div', { class: 'l1' }, 'Minutes du forfait'),
        el('div', {
          class: 'jauge' + (part >= 100 ? ' plein' : ''), role: 'meter', 'aria-valuemin': '0', 'aria-valuemax': String(f.incluses),
          'aria-valuenow': String(Math.round(f.minutes || 0)), 'aria-label': 'Minutes utilisées',
        }, el('i', { style: { '--part': `${part}%` } })),
        el('div', { class: 'l2' }, `${nombre(Math.round(f.minutes || 0))} min sur ${nombre(f.incluses)} · renouvellement le ${jourMois(renouvellement)}`)));
    }
    droite.append(carte('L’agent répondeur', { id: 'ra-agent' }, morceaux));
  }

  const d = etat.drapeaux || {};
  let visites = null;
  if (enCours && (d.visites || d.ga4)) {
    visites = carte('Visites du site', { id: 'ra-visites', droite: el('a', { href: '#rapport/site' }, 'Tout voir') }, el('div', { class: 'squelette' }, el('i'), el('i'), el('i')));
    droite.append(visites);
  }
  if (droite.children.length) gauche.append(parSource); else droite.append(parSource);

  vider(zone, ent(null, navigation(m)), el('div', { class: 'rap-grille' }, gauche, droite));
  if (visites) chargerVisites(visites, vivant);
}

async function chargerVisites(c, vivant) {
  let centre = null, demandes = null;
  try {
    [centre, demandes] = await Promise.all([chargerCentre(), demandes30Jours().catch(() => null)]);
  } catch (e) {
    centre = null;
  }
  if (!vivant() || !document.contains(c)) return;
  const v = centre && centre.visites;
  if (!v || v.disponible === false) { c.remove(); return; }
  const t = (v.total && v.total.visites) || 0;
  const avant = v.avant && v.avant.visites;
  const corps = [el('div', { class: 'vis-tete' }, el('b', { class: 'num' }, nombre(t)), el('span', null, `${t > 1 ? 'visites' : 'visite'} en 30 jours`))];
  if (avant) {
    const ecart = Math.round((t - avant) / avant * 100);
    corps.push(el('p', { class: 'vis-ecart' }, `contre ${nombre(avant)} les 30 jours d’avant `,
      el('b', { class: ecart < 0 ? 'baisse' : '' }, `(${ecart > 0 ? '+' : ''}${nombre(ecart)} %)`)));
  }
  const tuiles = [];
  for (const e of v.evenements || []) if (EVENEMENTS[e.cle]) tuiles.push([EVENEMENTS[e.cle], nombre(e.nombre)]);
  if (demandes !== null && t) {
    const clics = (v.evenements || []).filter(e => e.cle !== 'generate_lead').reduce((s, e) => s + (e.nombre || 0), 0);
    const taux = Math.min(100, (demandes + clics) / t * 100);
    tuiles.push(['Visites → contacts', `${taux.toLocaleString('fr-CA', { maximumFractionDigits: 1 })} %`]);
  }
  if (v.source === 'ga4' && v.duree_moyenne_s) tuiles.push(['Temps moyen', duree(v.duree_moyenne_s)]);
  if (tuiles.length) {
    corps.push(el('div', { class: 'res-grille vis-tuiles' }, tuiles.map(([lb, vl]) => el('div', null, el('div', { class: 'lb' }, lb), el('div', { class: 'vl num moyen' }, vl)))));
  }
  const prov = (v.provenance || []).filter(p => p.visites).slice(0, 5);
  if (prov.length) {
    const max = Math.max(1, ...prov.map(p => p.visites));
    corps.push(el('div', { class: 'vis-bloc' }, el('h3', { class: 'petit-titre' }, 'Provenance'),
      el('div', { class: 'barres' }, prov.map((p, i) => el('div', { class: 'b large' },
        el('span', { title: p.libelle }, p.libelle),
        el('i', { class: i === 0 ? 'f' : '', style: { '--part': `${Math.max(2, Math.round(p.visites / max * 100))}%` } }),
        el('b', { class: 'num' }, nombre(p.visites)))))));
  }
  const app = v.appareils || {};
  const somme = (app.telephone || 0) + (app.ordinateur || 0);
  if (somme) {
    const tel = Math.round((app.telephone || 0) / somme * 100);
    corps.push(el('div', { class: 'vis-bloc' }, el('h3', { class: 'petit-titre' }, 'Appareils'),
      el('div', { class: 'barres' },
        el('div', { class: 'b' }, el('span', null, 'Téléphone'), el('i', { class: 'f', style: { '--part': `${Math.max(2, tel)}%` } }), el('b', { class: 'num' }, `${tel} %`)),
        el('div', { class: 'b' }, el('span', null, 'Ordinateur'), el('i', { style: { '--part': `${Math.max(2, 100 - tel)}%` } }), el('b', { class: 'num' }, `${100 - tel} %`)))));
  }
  const pages = (v.pages_populaires || []).slice(0, 5);
  if (pages.length) {
    corps.push(el('div', { class: 'vis-bloc' }, el('h3', { class: 'petit-titre' }, 'Pages les plus vues'),
      el('ul', { class: 'pages-l' }, pages.map(p => el('li', null, el('span', { title: p.chemin || p.titre }, p.titre || p.chemin), el('b', { class: 'num' }, nombre(p.vues)))))));
  }
  const tete = c.querySelector('.th');
  vider(c, tete, ...corps);
}
