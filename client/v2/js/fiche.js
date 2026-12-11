// La fiche d'un client : en-tête (nom, statut, « Modifier le statut », Appeler / Texto / Courriel /
// Itinéraire), Demande et Historique à gauche ; Paiement, Textos planifiés, Note interne et
// Coordonnées dans le panneau de droite (contrat §4, §6.6, §11).
import { etat, NOMS_ECRANS } from './etat.js';
import {
  annoncerCopie,
  el, vider, icone, carte, squelette, erreurEcran, argent, quandHeure, heure, jourMois, jourSemaine,
  pastilleStatut, pastillePaiement, pastilleUrgence, STATUTS, SOURCES, MOYENS, PAYE_OUVERT, hex, attendre,
  annoncer, copier, confirmer, duree, itineraire, boutonOccupe, maintenant, estOrdi, sansAccents,
} from './ui.js';
import { lire, envoyer } from './api.js';
import { invalider } from './donnees.js';
import { boutonAppeler, appeleTexte, traiter } from './actions.js';
import { boutonPaiementBloque, boutonRendezVous } from './fusion.js';
import { demandePaiement, marquerPaye, noterPaiement, virementInterac, modifierStatut, relanceManuelle, avisManuel, modifierCoordonnees } from './feuilles.js';
import { ouvrirConversation } from './chatbot.js';
import { carteSoumissions, evenementSoumission } from './soumission.js';
import { ligneEquipeFiche } from './demenagements.js';

const TEXTE_MAX = 600;

let dernier = null;

export async function afficher(zone, args, vivant) {
  const id = args[0] || '';
  vider(zone, retour(), el('div', { class: 'f-tete' }, el('div', { class: 'squelette' }, el('i'), el('i'))),
    el('div', { class: 'f-grille' }, el('div', { class: 'f-gauche' }, squelette(4)), el('div', { class: 'f-panneau' }, squelette(3))));
  await charger(zone, id, args[1] === 'repondre', vivant);
}

// Changement de largeur (téléphone ↔ ordinateur) : même fiche, redessinée, brouillons gardés
export function rafraichir(zone, args, vivant) {
  if (!dernier || !dernier.r.client || dernier.r.client.id !== (args[0] || '')) return;
  redessiner(zone, () => construire(zone, dernier.r, { garder: true, vivant }));
}

// Après « Annuler » d'un « Traité » (actions.js) : la fiche relit le serveur, brouillons gardés ; le focus
// perdu avec le message du bas revient sur « Traité ».
export function relire(zone, args, vivant, focus = '') {
  if (!dernier || !dernier.r.client || dernier.r.client.id !== (args[0] || '')) return undefined;
  return dernier.recharger().then(() => {
    const actif = document.activeElement;
    if (focus && focus === args[0] && (!actif || actif === document.body)) {
      const b = zone.querySelector('[data-garde="traite"]');
      if (b) b.focus({ preventScroll: true });
    }
  });
}

// Un nouveau dessin de la fiche (après un geste, ou au changement de largeur) ne perd jamais ce
// qu'on est en train d'écrire : le texto et la note restent, avec le focus et la position du curseur.
// Une note restée différente de celle du serveur est enregistrée (tout de suite si on a quitté le champ).
const enregistre = new WeakMap();                    // note : le texte déjà enregistré de chaque champ

function gardeActive(zone) {
  const a = document.activeElement;
  return a && a !== document.body && zone.contains(a) && a.dataset ? a.dataset.garde || '' : '';
}

function redessiner(zone, dessin, actifAvant = '') {
  const actif = gardeActive(zone) || actifAvant;
  const pris = {};
  for (const id of ['f-reponse', 'f-note']) {
    const t = zone.querySelector('#' + id);
    if (t && (t === document.activeElement || t.value !== (enregistre.get(t) || ''))) {
      pris[id] = { v: t.value, debut: t.selectionStart, fin: t.selectionEnd };
    }
  }
  const y = window.scrollY;
  dessin();
  window.scrollTo(0, y);
  const cible = actif && zone.querySelector(`[data-garde="${actif}"]`);
  if (cible) cible.focus({ preventScroll: true });
  for (const [id, b] of Object.entries(pris)) {
    const t = zone.querySelector('#' + id);
    if (!t) continue;
    const change = t.value !== b.v;
    if (change) t.value = b.v;
    const dedans = document.activeElement === t;
    if (dedans) t.setSelectionRange(b.debut, b.fin);
    if (change) t.dispatchEvent(new Event(id === 'f-note' && !dedans ? 'uio-enregistrer' : 'input'));
  }
}

async function charger(zone, id, versReponse, vivant, garder = false) {
  try {
    const r = await lire('/portal/espace/client?id=' + encodeURIComponent(id));
    if (!vivant()) return;
    construire(zone, r, { versReponse, garder, vivant });
  } catch (e) {
    if (!vivant()) return;
    if (e.statut === 404) e.message = 'Ce client est introuvable.';
    vider(zone, retour());
    const z = el('div');
    zone.append(z);
    erreurEcran(z, e, () => charger(zone, id, versReponse, vivant));
  }
}

function retour() {
  const p = etat.precedente;
  const hash = p ? p.hash : '#clients';
  const nom = p ? NOMS_ECRANS[p.nom] : 'Clients';
  return el('a', { class: 'retour', href: hash }, icone('retour'), nom);
}

function construire(zone, r, { versReponse = false, garder = false, vivant }) {
  const c = r.client;
  const peut = r.peut || {};
  const recharger = () => {
    const actif = gardeActive(zone);
    return lire('/portal/espace/client?id=' + encodeURIComponent(c.id)).then(n => {
      if (!vivant()) return;
      redessiner(zone, () => construire(zone, n, { garder: true, vivant }), actif);
    }).catch(e => annoncer(e.message, { erreur: true }));
  };
  document.title = `${c.nom} · ${(etat.compte && etat.compte.entreprise) || 'Espace client'}`;

  // ─── En-tête ───
  const appele = el('span', { class: 'f-appele', hidden: !c.appele_le }, icone('tel-sortant'), appeleTexte(c.appele_le));
  const ligneSt = el('div', { class: 'ligne-st' },
    pastilleStatut(c.statut),
    el('button', { type: 'button', class: 'lien', dataset: { garde: 'statut' }, on: { click: () => modifierStatut({ client: c, apres: recharger }) } }, 'Modifier le statut'));
  const coord = el('div', { class: 'coord' },
    c.tel ? el('span', null, icone('tel'), c.tel) : null,
    c.courriel ? el('span', null, icone('courriel'), c.courriel) : null,
    c.adresse ? el('span', null, icone('itineraire'), c.adresse) : null);
  const actions = el('div', { class: 'f-actions' });
  if (peut.appeler && c.numero) {
    actions.append(boutonAppeler(c, { classe: 'bt', surAppel: iso => { c.appele_le = iso; appele.hidden = false; vider(appele, icone('tel-sortant'), appeleTexte(iso)); } }));
  }
  if (!(peut.repondre || peut.texto) && c.numero) {
    // Sans textos du serveur : le texto part du téléphone du patron (application Messages)
    actions.append(el('a', { class: 'bt', href: 'sms:' + c.numero }, icone('sms'), 'Texto'));
  }
  if (peut.repondre || peut.texto) {
    actions.append(el('button', {
      type: 'button', class: 'bt', on: {
        click: () => {
          const t = zone.querySelector('#f-reponse');
          if (t) { t.scrollIntoView({ behavior: 'smooth', block: 'center' }); t.focus({ preventScroll: true }); }
        },
      },
    }, icone('sms'), 'Texto'));
  }
  if (peut.courriel && c.courriel) actions.append(el('a', { class: 'bt', href: 'mailto:' + c.courriel }, icone('courriel'), 'Courriel'));
  if (peut.itineraire && c.adresse) {
    actions.append(el('a', { class: 'bt', href: itineraire(c.adresse), target: '_blank', rel: 'noopener noreferrer' }, icone('itineraire'), 'Itinéraire'));
  }
  const rv = boutonRendezVous(c, { apres: recharger });          // fusion : l'agenda Google du commerce
  if (rv) actions.append(rv);
  const attente = c.attend
    ? el('div', { class: 'f-attente' + (c.raison === 'Urgence' ? ' urg' : '') },
      el('div', { class: 'f-attente__t' },
        c.raison === 'Urgence' ? pastilleUrgence() : el('span', { class: 'point', 'aria-hidden': 'true' }),
        el('b', null, c.raison === 'Urgence' ? 'À traiter' : `À traiter · ${c.raison || 'Nouvelle demande'}`),
        appele),
      el('button', {
        type: 'button', class: 'bt', dataset: { garde: 'traite' }, on: {
          click: async e => {
            const b = e.currentTarget;
            boutonOccupe(b, true);
            try { await traiter(c); recharger(); } catch (x) { annoncer(x.message, { erreur: true }); boutonOccupe(b, false); }
          },
        },
      }, icone('check'), 'Traité'))
    : (c.appele_le ? el('div', { class: 'f-attente calme' }, el('div', { class: 'f-attente__t' }, appele)) : null);

  const tete = el('div', { class: 'f-tete' },
    el('div', { class: 'f-tete__g' },
      el('div', { class: 'titre' }, el('h1', null, c.nom)),
      ligneSt, coord),
    actions.children.length ? actions : null);

  // ─── Colonnes ───
  // Ordinateur : Demande et Historique à gauche, le panneau à droite. Téléphone : une seule colonne,
  // dans l'ordre de lecture (le DOM suit l'ordre affiché ; l'écran se redessine au changement de largeur).
  const dem = carteDemande(r);
  const histo = carteHistorique(zone, r, recharger);
  const paie = cartePaiement(r, recharger);
  const soum = carteSoumissions(r, recharger);
  const rel = carteRelances(r, recharger);
  const note = carteNote(c);
  const coordonnees = carteCoordonnees(c, peut, recharger);
  const grille = estOrdi()
    ? el('div', { class: 'f-grille' },
      el('div', { class: 'f-gauche' }, dem, histo),
      el('div', { class: 'f-panneau' }, paie, soum, rel, note, coordonnees))
    : el('div', { class: 'f-grille' }, dem, paie, soum, rel, histo, note, coordonnees);

  dernier = { r, recharger };
  vider(zone, retour(), tete, attente, grille);

  if (versReponse && !garder) {
    const t = zone.querySelector('#f-reponse');
    if (t) setTimeout(() => { t.scrollIntoView({ block: 'center' }); t.focus({ preventScroll: true }); }, 60);
  }
}

// ─── Demande (la plus récente : formulaire, assistant, ajout, ou appel) ────
// Une icône teintée seulement pour ce qui compte (service, date, départ, arrivée) ; la source et la réception
// en gris ; les autres lignes gardent la place vide, pour que les libellés restent alignés.
function iconeDetail(libelle) {
  const t = sansAccents(libelle);
  if (/arriv|destination|livraison|nouvelle adresse|dechargement/.test(t)) return ['drapeau', 'vert'];
  if (/depart|actuelle|ramassage|chargement|origine|adresse/.test(t)) return ['itineraire', 'bleu'];
  if (/date|echeance|quand|moment/.test(t)) return ['agenda', 'rouge', true];
  if (/service|travaux|type de|besoin/.test(t)) return ['boite', 'orange'];
  return [null, null];
}
const ICONES_SOURCES = { formulaire: 'formulaire', chatbot: 'chatbot', manuel: 'note', appel: 'tel' };

function carteDemande(r) {
  const client = r.client;
  const fil = r.fil || [];
  let derniere = null;
  for (let i = fil.length - 1; i >= 0; i -= 1) {
    const e = fil[i];
    if (e.sorte === 'demande' || (e.sorte === 'appel' && (e.besoin || e.urgence))) { derniere = e; break; }
  }
  if (!derniere) return null;
  const lignes = [];                                  // [libellé, valeur, icône, teinte, en gras]
  if (derniere.sorte === 'demande') {
    // Ce que le client demande d'abord (service, date, adresses), puis d'où et quand c'est arrivé
    for (const [l, v] of derniere.details || []) if (v && v !== '—') lignes.push([l, v, ...iconeDetail(l)]);
    lignes.push(['Source', SOURCES[derniere.source] || 'Demande', ICONES_SOURCES[derniere.source] || 'formulaire', 'gris']);
    lignes.push(['Reçue', quandHeure(derniere.quand), 'horloge', 'gris']);
  } else {
    lignes.push(['Source', 'Appel', 'tel', 'gris']);
    lignes.push(['Reçue', quandHeure(derniere.quand), 'horloge', 'gris']);
    if (derniere.besoin) lignes.push(['Besoin', derniere.besoin, 'boite', 'orange']);
    if (derniere.duree_s) lignes.push(['Durée', duree(derniere.duree_s)]);
  }
  // Téléphone : les 4 premières lignes, « Voir tous les détails » pour le reste
  const VISIBLES = 4;
  const plus = i => (i >= VISIBLES ? 'dl-plus' : '');
  const dl = el('dl', { class: 'dl dl-ic' + (lignes.length > VISIBLES + 1 ? ' dl-replie' : '') },
    lignes.map(([l, v, ic, ton, fort], i) => [
      el('dt', { class: plus(i) || null },
        el('span', { class: 'dt-ic' + (ic ? ' ton-' + ton : ''), 'aria-hidden': 'true' }, ic ? icone(ic) : null), el('span', null, l)),
      el('dd', { class: [plus(i), fort ? 'fort' : ''].filter(Boolean).join(' ') || null }, v)]));
  const voir = lignes.length > VISIBLES + 1 ? el('button', {
    type: 'button', class: 'lien dl-voir tel-seul', 'aria-expanded': 'false',
    on: { click: e => { const o = dl.classList.toggle('dl-replie'); e.currentTarget.setAttribute('aria-expanded', String(!o)); e.currentTarget.textContent = o ? `Voir tous les détails (${lignes.length - VISIBLES} de plus)` : 'Moins de détails'; } },
  }, `Voir tous les détails (${lignes.length - VISIBLES} de plus)`) : null;
  const message = derniere.sorte === 'demande'
    ? (derniere.resume ? el('div', { class: 'message' }, el('small', null, 'Message du client'), derniere.resume) : null)
    : (derniere.resume ? el('div', { class: 'message' }, el('small', null, 'Résumé de l’appel'), derniere.resume) : null);
  const c = carte('Demande', { id: 'f-demande' }, dl, voir, client ? blocTrajet(client) : null, message);
  if (derniere.sorte === 'demande' && client) ligneEquipeFiche(c, client, derniere.details);
  return c;
}

// ─── Trajet (Google Maps) : la petite carte, le temps de route et l'itinéraire, sous les adresses ───
// Le serveur choisit les adresses (dernière demande, sinon les quarts du client) ; sans clé Google, seulement
// le lien vers Google Maps ; une seule adresse : rien (le bouton « Itinéraire » de l'en-tête y mène déjà).
const dureeRoute = m => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}`);
const kmRoute = km => (km >= 10 ? `${Math.round(km)} km` : `${String(km).replace('.', ',')} km`);

function blocTrajet(client) {
  const zone = el('div', { class: 'f-trajet', hidden: true });
  lire('/portal/espace/trajet?id=' + encodeURIComponent(client.id)).then(r => {
    const t = r && r.trajet;
    if (!t || !t.depart || !t.arrivee) return;
    const carteEl = t.carte
      ? el('div', { class: 'f-carte' }, el('iframe', {
        src: t.carte, title: `Carte du trajet, de ${t.depart} à ${t.arrivee}`, loading: 'lazy',
        referrerpolicy: 'strict-origin-when-cross-origin', allowfullscreen: true,
      }))
      : r.apercu ? el('div', { class: 'f-carte apercu' }, carteApercu(), el('span', { class: 'f-carte-note' }, 'Aperçu de la carte')) : null;
    const [titre, sous] = t.minutes ? [`${dureeRoute(t.minutes)} de route`, `${kmRoute(t.km)} en voiture, selon Google Maps`]
      : t.introuvable ? ['Trajet', 'Google Maps ne trouve pas une des adresses.']
        : ['Voir le trajet', 'Dans Google Maps'];
    vider(zone, carteEl,
      el('div', { class: 'f-trajet-l' },
        el('span', { class: 'f-trajet-ic', 'aria-hidden': 'true' }, icone('trajet')),
        el('div', { class: 'f-trajet-t' }, el('b', { class: t.minutes ? 'num' : null }, titre), el('small', null, sous)),
        el('a', { class: 'bt', href: t.lien, target: '_blank', rel: 'noopener noreferrer' }, icone('itineraire'), 'Itinéraire')));
    zone.hidden = false;
  }).catch(() => { /* le trajet est un plus : sans lui, la demande reste la même */ });
  return zone;
}

// Démonstration : une carte dessinée (quelques rues, le trajet en bleu, le départ et l'arrivée)
const SVGNS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs, ...enfants) {
  const n = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
  n.append(...enfants);
  return n;
}
function carteApercu() {
  const route = 'M156 64 C196 66 206 106 254 112 S334 86 372 106 S426 158 450 150';   // dans la partie toujours visible
  return svg('svg', { viewBox: '0 0 600 220', preserveAspectRatio: 'xMidYMid slice', class: 'f-carte-svg', 'aria-hidden': 'true', focusable: 'false' },
    svg('rect', { width: 600, height: 220, class: 'fond' }),
    svg('path', { d: 'M-10 188 C110 170 200 206 320 186 S500 150 610 170', class: 'eau' }),
    svg('path', { d: 'M0 34 L600 22 M0 92 L600 80 M0 140 L600 132 M60 0 L48 220 M180 0 L172 220 M300 0 L292 220 M420 0 L416 220 M540 0 L532 220', class: 'rue' }),
    svg('path', { d: 'M0 64 L600 52 M0 116 L600 106 M120 0 L110 220 M240 0 L232 220 M360 0 L354 220 M480 0 L474 220', class: 'rue p' }),
    svg('path', { d: route, class: 'route-ombre' }),
    svg('path', { d: route, class: 'route' }),
    svg('circle', { cx: 156, cy: 64, r: 9, class: 'pt-depart' }),
    svg('g', { transform: 'translate(450 150)' },
      svg('path', { d: 'M0 0 C-11 -13 -13 -19 -13 -24 A13 13 0 0 1 13 -24 C13 -19 11 -13 0 0 Z', class: 'pt-arrivee' }),
      svg('circle', { cx: 0, cy: -24, r: 4.5, class: 'pt-trou' })));
}

// ─── Historique (le plus récent en haut) et zone de réponse ────────────────
const SUIVIS = {
  avis: 'Demande d’avis Google', avis_rappel: 'Rappel de la demande d’avis', relance: 'Relance de soumission',
  rappel_rdv: 'Rappel du rendez-vous', paiement_rappel: 'Rappel de paiement',
};
const SUITES = {
  rendez_vous: 'Rendez-vous pris pendant l’appel', transfert: 'Appel transféré', texto_urgent: 'Texto urgent envoyé au cellulaire de garde',
  a_rappeler: 'À rappeler', raccroche: 'Raccroché tout de suite',
};
const ENVOIS = { texto_commerce: 'par texto', messages_patron: 'par Messages', courriel_patron: 'par courriel', copie: 'message copié' };

function evenement(e) {
  let ic = 'point', ton = '', titre = '', detail = null, texte = null, photos = null;
  switch (e.sorte) {
    case 'demande':
      ic = e.source === 'chatbot' ? 'chatbot' : (e.source === 'manuel' ? 'ajout' : 'formulaire'); ton = 'nv';
      titre = 'Demande reçue'; detail = SOURCES[e.source] || null;
      if (e.conversation) texte = el('button', { type: 'button', class: 'ev__lien', on: { click: () => ouvrirConversation(e.id) } }, 'Voir la conversation avec l’assistant');
      break;
    case 'appel':
      ic = 'tel'; ton = e.urgence ? 'ur' : '';
      titre = e.urgence ? 'Appel urgent' : 'Appel reçu';
      detail = [e.besoin, e.duree_s ? duree(e.duree_s) : '', e.hors_heures ? 'hors des heures d’ouverture' : '', SUITES[e.suite] || ''].filter(Boolean).join(' · ');
      if (e.resume) texte = el('p', { class: 'ev__txt' }, e.resume);
      break;
    case 'appel_manque':
      ic = 'tel-manque'; ton = 'ur'; titre = 'Appel manqué'; detail = 'Raccroché pendant le message d’accueil';
      break;
    case 'texto_recu':
      ic = 'sms'; titre = 'Texto reçu';
      if (e.texte) texte = el('p', { class: 'ev__txt' }, e.texte);
      if ((e.photos || []).length) {
        photos = el('div', { class: 'photos' }, e.photos.map((p, i) => el('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `Photo ${i + 1} reçue par texto` },
          el('img', { src: p.url, alt: `Photo ${i + 1} reçue par texto`, loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' }))));
      }
      break;
    case 'texto_envoye':
      ic = 'envoyer'; titre = e.auto ? 'Texto automatique' : 'Texto envoyé';
      if (e.statut && /echec|failed|undelivered/.test(e.statut)) detail = 'Non livré';
      if (e.texte) texte = el('p', { class: 'ev__txt ' + (e.auto ? 'auto' : 'sortant') }, e.texte);
      break;
    case 'suivi': {
      ic = 'horloge'; titre = SUIVIS[e.type] || 'Texto de suivi';
      if (e.type === 'paiement_rappel' && e.etat === 'envoye') { titre = 'Relance envoyée'; ic = 'argent'; }
      else if (e.etat === 'prevu') detail = `Texto planifié : ${jourSemaine(e.du, true)}`;
      else if (e.etat === 'envoye') detail = 'Texto envoyé';
      else if (e.etat === 'annule') detail = 'Texto annulé' + (e.raison ? ` · ${e.raison}` : '');
      else if (e.etat === 'echec') detail = 'Texto non envoyé' + (e.raison ? ` · ${e.raison}` : '');
      break;
    }
    case 'rendez_vous':
      ic = 'agenda'; ton = e.etat === 'annule' ? '' : 'ok';
      titre = e.etat === 'annule' ? 'Rendez-vous annulé' : `Rendez-vous : ${jourSemaine(e.debut, true)}`;
      detail = [e.motif, e.adresse].filter(Boolean).join(' · ');
      break;
    case 'appel_sortant':
      ic = 'tel-sortant'; titre = 'Appel sortant';
      break;
    case 'traite':
      ic = 'check'; titre = 'Marqué comme traité';
      break;
    case 'statut':
      ic = 'drapeau'; ton = e.statut === 'acceptee' ? 'ok' : (e.statut === 'soumission' ? 'so' : '');
      titre = `Statut modifié : ${(STATUTS[e.statut] || STATUTS.nouvelle).long}`;
      if (e.auto && e.raison) detail = e.raison;
      break;
    case 'note':
      ic = 'note'; titre = 'Note interne modifiée';
      break;
    case 'paiement_demande':
      ic = 'argent'; ton = 'so'; titre = `${e.envoi === 'messages_patron' || e.envoi === 'copie' ? 'Message de paiement préparé' : 'Demande de paiement envoyée'} · ${argent(e.montant_cents)}`;
      detail = [ENVOIS[e.envoi], e.description, e.reference ? `référence ${e.reference}` : ''].filter(Boolean).join(' · ');
      break;
    case 'paiement_attente':
      ic = 'horloge'; titre = 'Paiement en attente de confirmation'; detail = argent(e.montant_cents);
      break;
    case 'paiement_recu':
      ic = 'check'; ton = 'ok';
      if (e.sans_demande) {
        titre = `Paiement noté · ${MOYENS[e.moyen] || 'autre'}`;
        detail = [argent(e.montant_cents), e.description].filter(Boolean).join(' · ');
      } else {
        titre = (e.par === 'patron' || e.par === 'espace client') ? `Marqué comme payé · ${MOYENS[e.moyen] || 'autre'}` : `Paiement reçu · ${MOYENS[e.moyen] || 'autre'}`;
        detail = argent(e.montant_cents);
      }
      break;
    case 'paiement_annule':
      ic = 'annuler'; titre = 'Demande annulée';
      break;
    case 'paiement_impaye':
      ic = 'argent'; ton = 'ur'; titre = 'Marqué comme impayé';
      break;
    case 'virement_propose':
      ic = 'interac'; ton = 'nv'; titre = `Virement Interac à confirmer · ${argent(e.montant_cents)} de ${e.de || ''}`.trim();
      break;
    default:
      return evenementSoumission(e);
  }
  return el('li', { class: 'ev' },
    el('span', { class: 'pt' + (ton ? ' ' + ton : ''), 'aria-hidden': 'true' }, icone(ic)),
    el('div', { class: 'ev__c' },
      el('div', { class: 'ev__l1' }, el('b', null, titre), el('time', { datetime: e.quand }, quandHeure(e.quand))),
      detail ? el('div', { class: 'ev__d' }, detail) : null,
      texte, photos));
}

function carteHistorique(zone, r, recharger) {
  const c = r.client;
  const peut = r.peut || {};
  const liste = el('ol', { class: 'histo', 'aria-label': 'Événements, du plus récent au plus ancien' });
  const dessiner = fil => {
    vider(liste, (fil || []).slice().reverse().map(evenement).filter(Boolean));
    if (!liste.children.length) liste.append(el('li', { class: 'vide' }, 'Aucun événement.'));
  };
  dessiner(r.fil);
  let reponse = null;
  if (peut.repondre || c.arret) {
    if (c.arret) {
      reponse = el('div', { class: 'reponse' }, el('p', { class: 'arret' }, 'Textos refusés par le client (STOP).'));
    } else {
      const t = el('textarea', { class: 'entree', id: 'f-reponse', maxlength: String(TEXTE_MAX), rows: '3', 'aria-describedby': 'f-reponse-compte', dataset: { garde: 'reponse' } });
      const compte = el('span', { class: 'compte-c num', id: 'f-reponse-compte' }, `0 / ${TEXTE_MAX}`);
      const err = el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
      const bouton = el('button', { type: 'button', class: 'bt t', disabled: true }, icone('envoyer'), 'Envoyer');
      let cle = hex(8);
      t.addEventListener('input', () => {
        compte.textContent = `${t.value.length} / ${TEXTE_MAX}`;
        bouton.disabled = !t.value.trim();
      });
      const envoyerTexto = async () => {
        const texte = t.value.trim();
        if (!texte) return;
        boutonOccupe(bouton, true);
        err.hidden = true;
        try {
          const rep = await envoyer('/portal/espace/client/repondre', { id: c.id, texte, cle });
          cle = hex(8);
          t.value = '';
          compte.textContent = `0 / ${TEXTE_MAX}`;
          invalider();
          annoncer('Texto envoyé.');
          if (rep.fil) dessiner(rep.fil);
          recharger();                                   // la demande n'est plus à traiter : l'en-tête suit
        } catch (e) {
          err.textContent = e.message;
          err.hidden = false;
        } finally {
          boutonOccupe(bouton, false);
          bouton.disabled = !t.value.trim();
        }
      };
      bouton.addEventListener('click', envoyerTexto);
      t.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); envoyerTexto(); } });
      reponse = el('div', { class: 'reponse' },
        el('label', { class: 'lb', for: 'f-reponse' }, `Répondre par texto à ${c.tel || c.nom}`),
        t, err,
        el('div', { class: 'barre-r' }, compte, bouton));
    }
  }
  return carte('Historique', { id: 'f-histo' }, reponse, liste);
}

// ─── Paiement ──────────────────────────────────────────────────────────────
function cartePaiement(r, recharger) {
  const c = r.client;
  const peut = r.peut || {};
  const d = etat.drapeaux || {};
  const p = c.paiement;
  const blocs = [];
  const boutons = el('div', { class: 'boutons' });
  let pied = null;
  const nouvelle = () => demandePaiement({ personne: c, apres: recharger });
  const boutonNoter = () => (peut.noter_paiement
    ? el('button', { type: 'button', class: 'bt', on: { click: () => noterPaiement({ personne: c, apres: recharger }) } }, icone('check'), 'Noter un paiement reçu')
    : null);

  if (!p) {
    const premiers = [
      peut.demander_paiement ? el('button', { type: 'button', class: 'bt p', dataset: { garde: 'dp' }, on: { click: nouvelle } }, icone('argent'), 'Envoyer une demande de paiement') : boutonPaiementBloque(c),
      boutonNoter(),
    ].filter(Boolean);
    blocs.push(el('div', { class: 'bloc' },
      el('p', { class: 'paie-d' }, 'Aucune demande de paiement.'),
      premiers.length ? el('div', { class: 'boutons' }, premiers) : null));
    return carte('Paiement', { id: 'f-paiement' }, blocs);
  }

  const ouvert = PAYE_OUVERT.has(p.etat);
  const tete = el('div', { class: 'bloc' },
    el('div', { class: 'paie-montant num' }, argent(p.montant_cents)),
    el('div', { class: 'paie-l' }, pastillePaiement(p.etat),
      p.etat === 'paye' && p.envoi === 'aucun' ? null : el('span', { class: 'paie-d' }, `${p.envoi === 'aucun' ? 'Noté le' : 'Demandée le'} ${jourMois(p.quand)}`)));
  if (p.description) tete.append(el('p', { class: 'paie-d' }, p.description));
  if (p.reference && p.envoi !== 'aucun') tete.append(el('p', { class: 'paie-d' }, 'Référence ', el('b', null, p.reference)));
  if (p.etat === 'paye') tete.append(el('p', { class: 'paie-d' }, `Payé le ${jourMois(p.paye_le || p.quand)} · ${MOYENS[p.moyen] || 'autre'}`));
  const relances = (p.relances || []).filter(x => Date.parse(x) > 0).sort();
  if (relances.length) {
    const t = maintenant().getTime();
    const passees = relances.filter(x => Date.parse(x) <= t);
    const futures = relances.filter(x => Date.parse(x) > t);
    if (passees.length) tete.append(el('p', { class: 'paie-d' }, passees.length > 1 ? `Relances envoyées : ${passees.map(x => jourMois(x)).join(' et ')}` : `Relance envoyée le ${jourMois(passees[0])}`));
    if (ouvert && futures.length) tete.append(el('p', { class: 'paie-d' }, `${futures.length > 1 ? 'Relances prévues' : 'Relance prévue'} : ${futures.map(x => jourMois(x)).join(' et ')}, ${heure(futures[futures.length - 1])}`));
  }
  blocs.push(tete);

  if (p.etat === 'a_confirmer') {
    blocs.push(el('div', { class: 'bloc' }, el('div', { class: 'encart' },
      el('div', { class: 'lb' }, 'Virement Interac à confirmer'),
      el('p', null, `${argent(p.montant_cents)}${p.virement && p.virement.de ? ` de ${p.virement.de}` : ''}`),
      el('button', {
        type: 'button', class: 'bt t', dataset: { garde: 'ip' }, on: {
          click: async () => {
            try {
              const l = await lire('/portal/espace/paiements?vue=a_confirmer');
              const ip = (l.virements || []).find(v => v.demande && (v.demande.id === p.id || v.demande === p.id)) || (l.virements || [])[0];
              if (!ip) { annoncer('Ce virement a déjà été traité.', { neutre: true }); recharger(); return; }
              if (typeof ip.demande === 'string') ip.demande = { id: ip.demande, nom: c.nom, montant_cents: p.montant_cents, quand: p.quand };
              virementInterac({ ip, apres: recharger });
            } catch (e) { annoncer(e.message, { erreur: true }); }
          },
        },
      }, 'Confirmer le virement'))));
  }

  if (ouvert) {
    if (p.lien && d.carte) {
      boutons.append(el('button', {
        type: 'button', class: 'bt', on: { click: async () => annoncerCopie(await copier(p.lien), 'Lien copié.') },
      }, icone('lien'), 'Copier le lien'));
    }
    if (p.etat !== 'attente') {
      if (d.textos && c.numero && !c.arret) {
        boutons.append(el('button', {
          type: 'button', class: 'bt', on: {
            click: async e => {
              const b = e.currentTarget;
              const oui = await confirmer({ titre: 'Relancer par texto', texte: `${argent(p.montant_cents)} · ${c.nom}`, oui: 'Envoyer la relance' });
              if (!oui) return;
              boutonOccupe(b, true);
              try { await envoyer('/portal/espace/paiement/relancer', { id: p.id, cle: hex(8) }); invalider(); annoncer('Relance envoyée.'); recharger(); } catch (x) { annoncer(x.message, { erreur: true }); boutonOccupe(b, false); }
            },
          },
        }, icone('envoyer'), 'Relancer'));
      } else {
        boutons.append(el('button', { type: 'button', class: 'bt', on: { click: () => relanceManuelle({ dp: p, client: c }) } }, icone('envoyer'), 'Relancer'));
      }
    }
    boutons.append(el('button', {
      type: 'button', class: 'bt t', dataset: { garde: 'paye' }, on: { click: () => marquerPaye({ dp: p, nom: c.nom, apres: recharger }) },
    }, icone('check'), 'Marquer comme payé'));
    pied = el('div', { class: 'paie-pied' }, el('button', {
      type: 'button', class: 'bt q danger', on: {
        click: async e => {
          const b = e.currentTarget;
          const oui = await confirmer({ titre: 'Annuler la demande', texte: `La demande de ${argent(p.montant_cents)} ne sera plus due.`, oui: 'Annuler la demande', non: 'Garder', danger: true });
          if (!oui) return;
          boutonOccupe(b, true);
          try { await envoyer('/portal/espace/paiement/annuler', { id: p.id, cle: hex(8) }); invalider(); annoncer('Demande annulée.'); recharger(); } catch (x) { annoncer(x.message, { erreur: true }); boutonOccupe(b, false); }
        },
      },
    }, 'Annuler la demande'));
  } else if (p.etat === 'paye') {
    if (peut.demander_paiement) {
      boutons.append(el('button', { type: 'button', class: 'bt', dataset: { garde: 'dp' }, on: { click: nouvelle } }, icone('argent'), 'Nouvelle demande'));
    }
    const noter = boutonNoter();
    if (noter) boutons.append(noter);
    if (peut.avis) {
      boutons.prepend(el('button', {
        type: 'button', class: 'bt p', on: {
          click: async e => {
            const b = e.currentTarget;
            boutonOccupe(b, true);
            try { const x = await envoyer('/portal/espace/client/avis', { id: c.id, cle: hex(8) }); annoncer(x.phrase || 'Demande d’avis Google envoyée.'); recharger(); } catch (x) { annoncer(x.message, { erreur: true }); boutonOccupe(b, false); }
          },
        },
      }, icone('etoile'), 'Demander un avis Google'));
    } else if (!d.textos && d.avis && (c.numero || c.courriel)) {
      boutons.prepend(el('button', { type: 'button', class: 'bt p', on: { click: () => avisManuel({ client: c }) } }, icone('etoile'), 'Demander un avis Google'));
    }
    if (['comptant', 'cheque', 'autre', 'interac'].includes(p.moyen)) {
      boutons.append(el('button', {
        type: 'button', class: 'bt q', on: {
          click: async e => {
            const b = e.currentTarget;
            const oui = await confirmer({ titre: 'Marquer comme impayé', texte: `${argent(p.montant_cents)} · ${c.nom}`, oui: 'Marquer comme impayé', non: 'Retour' });
            if (!oui) return;
            boutonOccupe(b, true);
            try { await envoyer('/portal/espace/paiement/impaye', { id: p.id, cle: hex(8) }); invalider(); annoncer('Marqué comme impayé.'); recharger(); } catch (x) { annoncer(x.message, { erreur: true }); boutonOccupe(b, false); }
          },
        },
      }, 'Marquer comme impayé'));
    }
  }
  if (boutons.children.length || pied) blocs.push(el('div', { class: 'bloc' }, boutons.children.length ? boutons : null, pied));
  return carte('Paiement', { id: 'f-paiement' }, blocs);
}

// ─── Textos planifiés (relances de l'agent, rappels, demandes d'avis) ──────
const PLANIFIES = {
  relance: ['Relance planifiée', 'Annuler la relance'],
  paiement_rappel: ['Rappel de paiement planifié', 'Annuler le rappel'],
  rappel_rdv: ['Rappel du rendez-vous planifié', 'Annuler le rappel'],
  avis: ['Demande d’avis planifiée', 'Annuler la demande d’avis'],
  avis_rappel: ['Rappel de la demande d’avis planifié', 'Annuler le rappel'],
};

function carteRelances(r, recharger) {
  const c = r.client;
  const liste = c.relances || [];
  if (!liste.length) return null;
  return carte('Textos planifiés', { id: 'f-relances' }, el('div', { class: 'bloc' },
    liste.map(x => {
      const [libelle, annuler] = PLANIFIES[x.type] || ['Texto planifié', 'Annuler le texto'];
      return el('div', { class: 'relance-l' },
        el('b', null, `${libelle} : ${jourSemaine(x.du, true)}`),
        el('button', {
          type: 'button', class: 'bt', dataset: { garde: 'sv-' + x.id }, on: {
            click: async e => {
              const b = e.currentTarget;
              boutonOccupe(b, true);
              try {
                await envoyer('/portal/espace/suivi/annuler', { id: x.id });
                invalider();
                annoncer(x.type === 'relance' ? 'Relance annulée.' : 'Texto annulé.', { discret: true });
                recharger();
              } catch (z) { annoncer(z.message, { erreur: true }); boutonOccupe(b, false); }
            },
          },
        }, annuler));
    })));
}

// ─── Note interne (enregistrée toute seule) ────────────────────────────────
function carteNote(c) {
  const t = el('textarea', { class: 'entree', id: 'f-note', maxlength: '1000', rows: '4', 'aria-labelledby': 'f-note-t', 'aria-describedby': 'f-note-etat', dataset: { garde: 'note' } });
  t.value = c.note || '';
  enregistre.set(t, t.value);
  const etatN = el('p', { class: 'note-etat', id: 'f-note-etat', 'aria-live': 'polite' });
  let derniere = c.note || '';
  const enregistrer = async () => {
    const v = t.value.trim();
    if (v === derniere.trim()) return;
    etatN.textContent = 'Enregistrement…';
    try {
      const r = await envoyer('/portal/espace/client/note', { id: c.id, note: v });
      derniere = r.note !== undefined ? r.note : v;
      c.note = derniere;                                 // un nouveau dessin repart de la note enregistrée
      enregistre.set(t, derniere);
      etatN.textContent = `Enregistrée à ${heure(new Date())}.`;
    } catch (e) {
      etatN.textContent = e.message;
    }
  };
  const plusTard = attendre(enregistrer, 1200);
  t.addEventListener('input', plusTard);
  t.addEventListener('blur', enregistrer);
  t.addEventListener('uio-enregistrer', enregistrer);
  return carte('Note interne', { id: 'f-note-t' }, el('div', { class: 'bloc' }, t, etatN));
}

// ─── Coordonnées ───────────────────────────────────────────────────────────
function carteCoordonnees(c, peut, recharger) {
  const lignes = [];
  if (c.tel) lignes.push(['Téléphone', c.numero ? el('a', { href: 'tel:' + c.numero }, c.tel) : c.tel]);
  if (c.courriel) lignes.push(['Courriel', el('a', { href: 'mailto:' + c.courriel }, c.courriel)]);
  if (c.adresse) lignes.push(['Adresse', peut.itineraire ? el('a', { href: itineraire(c.adresse), target: '_blank', rel: 'noopener noreferrer' }, c.adresse) : c.adresse]);
  lignes.push(['Langue', c.langue === 'en' ? 'Anglais' : 'Français']);
  if (c.arret) lignes.push(['Textos', 'Refusés (STOP)']);
  return carte('Coordonnées', { id: 'f-coord' }, el('div', { class: 'bloc' },
    el('div', { class: 'coord-l' }, lignes.map(([l, v]) => el('div', { class: ['Téléphone', 'Courriel', 'Adresse'].includes(l) ? 'tel-cache' : null },
      el('span', null, l), typeof v === 'string' ? el('b', null, v) : v))),
    el('div', { class: 'boutons' }, el('button', {
      type: 'button', class: 'bt', on: {
        click: () => modifierCoordonnees({
          client: c,
          apres: r => { if (r.id && r.id !== c.id) location.hash = '#client/' + r.id; else recharger(); },
        }),
      },
    }, c.tel && c.courriel ? 'Modifier les coordonnées' : (c.tel ? 'Ajouter un courriel' : 'Ajouter un téléphone'))),
    boutonRetirer(c, recharger)));
}

// « Retirer de la liste » : un essai, un doublon. Rien n'est effacé ; « Remettre » le ramène.
function boutonRetirer(c, recharger) {
  const retirer = !c.retiree;
  return el('div', { class: 'boutons' }, el('button', {
    type: 'button', class: 'bt q', on: {
      click: async e => {
        const b = e.currentTarget;
        if (retirer) {
          const oui = await confirmer({ titre: 'Retirer de la liste', texte: `${c.nom} ne sera plus dans vos clients ni « À traiter ». Rien n’est effacé : vous pourrez le remettre.`, oui: 'Retirer', non: 'Retour' });
          if (!oui) return;
        }
        boutonOccupe(b, true);
        try {
          await envoyer('/portal/espace/client/retirer', { id: c.id, retirer });
          invalider();
          annoncer(retirer ? 'Retiré de la liste.' : 'Remis dans la liste.', { discret: true });
          if (retirer) location.hash = '#clients'; else recharger();
        } catch (x) { annoncer(x.message, { erreur: true }); boutonOccupe(b, false); }
      },
    },
  }, retirer ? 'Retirer de la liste' : 'Remettre dans la liste'));
}

