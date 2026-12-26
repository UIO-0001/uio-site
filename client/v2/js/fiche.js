// La fiche d'un client (son dossier) : en-tête (nom, statut, « Modifier le statut », coordonnées, et trois gestes :
// Appeler, Texto, « ⋯ »), Demande, Adresses et Historique à gauche ; Paiement, Soumissions, Textos planifiés et Note interne
// dans le panneau de droite (contrat §4, §6.6, §11). Un seul geste principal par carte ; le reste dans un « ⋯ ».
// Un bloc vide ne se montre pas.
import { etat, NOMS_ECRANS, demenageur } from './etat.js';
import {
  annoncerCopie,
  el, vider, icone, carte, squelette, erreurEcran, argent, heure, jourMois, jourSemaine,
  pastilleStatut, pastillePaiement, pastilleUrgence, STATUTS, SOURCES, MOYENS, PAYE_OUVERT, hex, attendre,
  annoncer, copier, confirmer, duree, quandHeure, itineraire, boutonOccupe, occupant, maintenant, estOrdi, sansAccents, ouvrirFeuille, champ,
  erreurBloc, montrerErreur, titreOnglet,
} from './ui.js';
import { lire, envoyer } from './api.js';
import { invalider, versionDonnees } from './donnees.js';
import { boutonAppeler, appeleTexte, traiter } from './actions.js';
import { boutonPaiementBloque, boutonRendezVous } from './fusion.js';
import { demandePaiement, marquerPaye, noterPaiement, virementInterac, modifierStatut, relanceManuelle, avisManuel, modifierFiche } from './feuilles.js';
import { ouvrirConversation } from './chatbot.js';
import { carteSoumissions, evenementSoumission } from './soumission.js';
import { changerDate } from './travail.js';
import { ligneEquipeFiche, travauxDuClient, travailDemande } from './demenagements.js';
import { dureeRoute, kmRoute } from './horaires.js';

const TEXTE_MAX = 600;

let dernier = null;

// La fiche est lue dès qu'on appuie sur son lien (ou que la souris s'y arrête) : quand l'écran s'ouvre, une partie
// de l'attente est déjà faite (reel « 9 astuces pour qu'une app paraisse rapide », 20 déc. 2026). Une lecture
// d'avance sert une fois, 10 s au plus, et jamais après une écriture (versionDonnees) ; si elle a échoué, l'écran
// relit simplement.
const AVANCE_MS = 10000;
const avance = new Map();                            // id → { p : la lecture, t : son heure, v : la version des données }
const cheminFiche = id => '/portal/espace/client?id=' + encodeURIComponent(id);
function precharger(id) {
  if (!id || !(etat.session || etat.demo)) return;
  const deja = avance.get(id);
  if (deja && Date.now() - deja.t < AVANCE_MS && deja.v === versionDonnees()) return;
  for (const [k, a] of avance) if (Date.now() - a.t >= AVANCE_MS) avance.delete(k);
  const p = lire(cheminFiche(id));
  p.catch(() => {});                                 // l'écran relira, et montrera l'erreur s'il y a lieu
  avance.set(id, { p, t: Date.now(), v: versionDonnees() });
}
function lireFiche(id) {
  const a = avance.get(id);
  avance.delete(id);
  if (a && Date.now() - a.t < AVANCE_MS && a.v === versionDonnees()) return a.p.catch(() => lire(cheminFiche(id)));
  return lire(cheminFiche(id));
}
function idDuLien(cible) {
  if (!cible || typeof cible.closest !== 'function') return '';
  const ligne = cible.closest('tr');
  const a = cible.closest('a[href^="#client/"]') || (ligne ? ligne.querySelector('a[href^="#client/"]') : null);
  if (!a) return '';
  try { return decodeURIComponent(a.getAttribute('href').slice(8).split('/')[0]); } catch (e) { return ''; }
}
// Au doigt, 80 ms sans bouger : un défilement qui commence sur un nom (pointercancel) ne demande rien au serveur.
let intention = 0;
const bientot = (e, delai) => {
  clearTimeout(intention);
  const id = idDuLien(e.target);
  if (id) intention = setTimeout(() => precharger(id), delai);
};
document.addEventListener('pointerdown', e => bientot(e, e.pointerType === 'mouse' ? 0 : 80), { capture: true, passive: true });
document.addEventListener('pointerover', e => { if (e.pointerType === 'mouse') bientot(e, 90); }, { passive: true });
document.addEventListener('pointercancel', () => clearTimeout(intention), { passive: true });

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
  for (const id of ['f-reponse', 'f-note', 'f-ramassage', 'f-depot']) {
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
    if (change) t.dispatchEvent(new Event(id !== 'f-reponse' && !dedans ? 'uio-enregistrer' : 'input'));
  }
}

async function charger(zone, id, versReponse, vivant, garder = false) {
  try {
    const r = await lireFiche(id);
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
  const nom = p ? NOMS_ECRANS[p.nom] : NOMS_ECRANS.clients;
  return el('a', { class: 'retour', href: hash }, icone('retour'), nom);
}

function construire(zone, r, { versReponse = false, garder = false, vivant }) {
  const c = r.client;
  const peut = r.peut || {};
  const recharger = () => {
    const actif = gardeActive(zone);
    return lire(cheminFiche(c.id)).then(n => {
      if (!vivant()) return;
      redessiner(zone, () => construire(zone, n, { garder: true, vivant }), actif);
    }).catch(e => annoncer(e.message, { erreur: true }));
  };
  titreOnglet(c.nom);

  // ─── En-tête ───
  // Les coordonnées ne sont écrites qu'ici (le courriel et l'adresse s'ouvrent d'un toucher) ; trois gestes :
  // Appeler (sinon Écrire), Texto, et « ⋯ » pour le reste (rendez-vous, coordonnées, retirer de la liste).
  const appele = el('span', { class: 'f-appele', hidden: !c.appele_le }, icone('tel-sortant'), appeleTexte(c.appele_le));
  const ligneSt = el('div', { class: 'ligne-st' },
    pastilleStatut(c.statut),
    el('button', { type: 'button', class: 'lien', dataset: { garde: 'statut' }, on: { click: () => modifierStatut({ client: c, apres: recharger }) } }, 'Modifier le statut'));
  // « Modifier la fiche » : nom, coordonnées, détails de la dernière demande écrite (même quand un appel est venu après)
  const ouvrirModifier = (versDemande = false) => modifierFiche({
    client: c, demande: [...(r.fil || [])].reverse().find(e => e.sorte === 'demande') || null, apres: recharger, versDemande,
    deplacer: (soumission, details) => changerDate({ soumission, personne: c, apres: recharger, voulue: travailDemande(details) }),
  });
  const coord = el('div', { class: 'coord' },
    c.tel ? el('span', { class: 'f-tel' }, icone('tel'), c.tel) : null,
    c.courriel ? (peut.courriel ? el('a', { href: 'mailto:' + c.courriel }, icone('courriel'), c.courriel) : el('span', null, icone('courriel'), c.courriel)) : null,
    c.adresse ? (peut.itineraire
      ? el('a', { href: itineraire(c.adresse), target: '_blank', rel: 'noopener noreferrer' }, icone('itineraire'), c.adresse)
      : el('span', null, icone('itineraire'), c.adresse)) : null,
    c.langue === 'en' ? el('span', null, 'Anglophone') : null,
    el('button', { type: 'button', class: 'lien f-modifier', dataset: { garde: 'modifier' }, on: { click: () => ouvrirModifier() } }, 'Modifier la fiche'));
  const actions = el('div', { class: 'f-actions' });
  if (peut.appeler && c.numero) {
    actions.append(boutonAppeler(c, { classe: 'bt p', surAppel: iso => { c.appele_le = iso; appele.hidden = false; vider(appele, icone('tel-sortant'), appeleTexte(iso)); } }));
  } else if (peut.courriel && c.courriel) {
    actions.append(el('a', { class: 'bt p', href: 'mailto:' + c.courriel }, icone('courriel'), 'Écrire'));
  }
  if (peut.repondre) {
    actions.append(el('button', {
      type: 'button', class: 'bt', on: {
        click: () => {
          const t = zone.querySelector('#f-reponse');
          if (t) { t.scrollIntoView({ behavior: 'smooth', block: 'center' }); t.focus({ preventScroll: true }); }
        },
      },
    }, icone('sms'), 'Texto'));
  } else if (c.numero) {
    // Sans fil de textos du commerce : le texto part du téléphone du patron (application Messages)
    actions.append(el('a', { class: 'bt', href: 'sms:' + c.numero }, icone('sms'), 'Texto'));
  }
  actions.append(boutonPlus('Autres actions', () => menuFiche(c, recharger, () => ouvrirModifier()), 'plus'));
  const attente = c.attend
    ? el('div', { class: 'f-attente' + (c.raison === 'Urgence' ? ' urg' : '') },
      el('div', { class: 'f-attente__t' },
        c.raison === 'Urgence' ? pastilleUrgence() : el('span', { class: 'point', 'aria-hidden': 'true' }),
        el('b', null, c.raison === 'Urgence' ? 'À traiter' : `À traiter : ${minuscule(c.raison || 'Nouvelle demande')}`),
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
    actions);

  // ─── Colonnes ───
  // Ordinateur : Demande et Historique à gauche, le panneau à droite. Téléphone : une seule colonne,
  // dans l'ordre de lecture (le DOM suit l'ordre affiché ; l'écran se redessine au changement de largeur).
  const courante = demandeCourante(r.fil);
  // Le travail demandé et l'équipe de chaque travail à l'horaire : sous la demande quand c'est son jour, sinon sous la soumission
  const voulu = courante && courante.sorte === 'demande' ? travailDemande(courante.details) : null;
  const travaux = travauxDuClient(c.id);
  const dem = carteDemande(r, courante, () => ouvrirModifier(true));
  if (dem && voulu) ligneEquipeFiche(dem, voulu.date, travaux);
  const histo = carteHistorique(zone, r, recharger, courante);
  const paie = cartePaiement(r, recharger);
  const soum = carteSoumissions(r, recharger, {
    demande: voulu, equipe: (hote, date) => { if (!dem || !voulu || voulu.date !== date) ligneEquipeFiche(hote, date, travaux); },
  });
  const rel = carteRelances(r, recharger);
  const note = carteNote(c);
  const adr = carteAdresses(c, dem ? courante : null, !dem);
  const prioriteSoumission = !c.paiement && ['nouvelle', 'soumission'].includes(c.statut);
  const panneau = prioriteSoumission ? [soum, paie] : [paie, soum];
  const grille = estOrdi()
    ? el('div', { class: 'f-grille' },
        el('div', { class: 'f-gauche' }, dem, adr, histo),
        el('div', { class: 'f-panneau' }, ...panneau, rel, note))
    : el('div', { class: 'f-grille' },
        ...(prioriteSoumission ? [dem, adr, soum, paie] : [dem, adr, paie, soum]), rel, histo, note);

  dernier = { r, recharger };
  vider(zone, retour(), tete, attente, grille);

  if (versReponse && !garder) {
    const t = zone.querySelector('#f-reponse');
    if (t) setTimeout(() => { t.scrollIntoView({ block: 'center' }); t.focus({ preventScroll: true }); }, 60);
  }
}

// ─── « ⋯ » : les gestes moins fréquents, dans une feuille de boutons pleine largeur ───
function boutonPlus(libelle, ouvrir, garde = null, classe = 'bt ic') {
  return el('button', {
    type: 'button', class: classe, 'aria-label': libelle, title: libelle, 'aria-haspopup': 'dialog',
    dataset: garde ? { garde } : null, on: { click: ouvrir },
  }, icone('plus'));
}

// gestes : [libellé, geste, danger] (la feuille se ferme d'abord) ou un bouton déjà prêt (il ouvre sa propre feuille)
function menuGestes({ titre, sous = '', gestes }) {
  ouvrirFeuille({
    titre, sous, focusChamp: false,
    construire(corps, f) {
      corps.append(el('div', { class: 'rangee-bt' }, gestes.filter(Boolean).map(g => (g instanceof Element ? g
        : el('button', { type: 'button', class: 'bt plein' + (g[2] ? ' danger' : ''), on: { click: () => { f.fermer(); g[1](); } } }, g[0])))));
    },
  });
}

function menuFiche(c, recharger, modifier) {
  const rv = boutonRendezVous(c, { classe: 'bt plein', apres: recharger });     // fusion : l'agenda Google du commerce
  if (rv) rv.replaceChildren('Planifier un rendez-vous');
  menuGestes({
    titre: c.nom,
    gestes: [
      rv,
      ['Modifier la fiche', modifier],
      [c.retiree ? 'Remettre dans la liste' : 'Retirer de la liste', () => retirerDossier(c, recharger)],
    ],
  });
}

// « Retirer de la liste » : un essai, un doublon. Rien n'est effacé ; « Remettre dans la liste » le ramène.
async function retirerDossier(c, recharger) {
  const retirer = !c.retiree;
  if (retirer) {
    const oui = await confirmer({ titre: 'Retirer de la liste', texte: `${c.nom} quittera la liste des dossiers et « À traiter ». Rien n’est effacé.`, oui: 'Retirer', non: 'Garder' });
    if (!oui) return;
  }
  try {
    await envoyer('/portal/espace/client/retirer', { id: c.id, retirer });
    invalider();
    annoncer(retirer ? 'Retiré de la liste.' : 'Remis dans la liste.', { discret: true });
    if (retirer) location.hash = '#clients'; else recharger();
  } catch (x) { annoncer(x.message, { erreur: true }); }
}

const minuscule = t => t.charAt(0).toLowerCase() + t.slice(1);

// ─── Demande (la plus récente : formulaire, assistant, ajout, ou appel) ────
// Ce que le client demande, tel qu'il l'a écrit ; la date des travaux en gras. D'où et quand la demande est arrivée
// est déjà dans l'Historique.
function demandeCourante(fil) {
  const f = fil || [];
  for (let i = f.length - 1; i >= 0; i -= 1) {
    const e = f[i];
    if (e.sorte === 'demande' || (e.sorte === 'appel' && (e.besoin || e.urgence))) return e;
  }
  return null;
}
const cleEvenement = e => (e ? `${e.sorte}|${e.quand}` : '');

function carteDemande(r, derniere, modifier = null) {
  const client = r.client;
  if (!derniere) return null;
  const lignes = [];                                  // [libellé, valeur, en gras]
  if (derniere.sorte === 'demande') {
    for (const [l, v] of derniere.details || []) if (v && v !== '—') lignes.push([l, v, /date|echeance|quand|moment/.test(sansAccents(l))]);
  } else if (derniere.besoin) {
    lignes.push(['Besoin', derniere.besoin]);
  }
  const message = derniere.resume
    ? el('div', { class: 'message' }, el('small', null, derniere.sorte === 'demande' ? 'Message du client' : 'Résumé de l’appel'), derniere.resume)
    : null;
  if (!lignes.length && !message) return null;
  // Téléphone : les 4 premières lignes, « Voir tous les détails » pour le reste
  const VISIBLES = 4;
  const plus = i => (i >= VISIBLES ? 'dl-plus' : '');
  const dl = lignes.length ? el('dl', { class: 'dl' + (lignes.length > VISIBLES + 1 ? ' dl-replie' : '') },
    lignes.map(([l, v, fort], i) => [
      el('dt', { class: plus(i) || null }, l),
      el('dd', { class: [plus(i), fort ? 'fort' : ''].filter(Boolean).join(' ') || null }, v)])) : null;
  const voir = lignes.length > VISIBLES + 1 ? el('button', {
    type: 'button', class: 'lien dl-voir tel-seul', 'aria-expanded': 'false',
    on: { click: e => { const o = dl.classList.toggle('dl-replie'); e.currentTarget.setAttribute('aria-expanded', String(!o)); e.currentTarget.textContent = o ? `Voir tous les détails (${lignes.length - VISIBLES} de plus)` : 'Moins de détails'; } },
  }, `Voir tous les détails (${lignes.length - VISIBLES} de plus)`) : null;
  // « Modifier » : corriger un détail mal écrit (une adresse, une date) ; « Corrigée » le dit ensuite
  const droite = derniere.sorte === 'demande' && lignes.length && modifier
    ? el('button', { type: 'button', class: 'lien', dataset: { garde: 'modifier-demande' }, on: { click: modifier } }, 'Modifier')
    : null;
  const corrigee = derniere.corrigee ? el('div', { class: 'bloc' }, el('p', { class: 'aide-champ f-corrigee' }, 'Corrigée par votre équipe.')) : null;
  return carte('Demande', { id: 'f-demande', classe: 'f-dem', droite }, dl, voir, corrigee, blocTrajet(client, derniere), message);
}

// ─── Trajet (Google Maps) : la petite carte, le temps de route et l'itinéraire, sous les adresses ───
// Le serveur choisit les adresses (dernière demande, sinon les quarts du client) ; sans clé Google, seulement
// le lien « Itinéraire ». Pas de vrai trajet (une livraison, une seule adresse, « N/A ») : une épingle sur le lieu,
// sans temps de route ni itinéraire ; sans carte, rien (l'adresse de l'en-tête s'ouvre déjà dans Google Maps).

// La vraie carte Google (Maps Embed, aussi dans la démo), qu'on peut déplacer et agrandir ; derrière elle, le temps
// qu'elle charge, un fond calme et « Chargement de la carte… »
const carteGoogle = (src, titre) => el('div', { class: 'f-carte' },
  el('span', { class: 'f-carte-charge', 'aria-hidden': 'true' }, icone('itineraire'), 'Chargement de la carte…'),
  el('iframe', { src, title: titre, loading: 'lazy', referrerpolicy: 'strict-origin-when-cross-origin', allowfullscreen: true }));

// Lu une fois tant que ce dossier et ses adresses ne changent pas : un nouveau dessin (statut, paiement…) remet le même
// bloc, sans nouvelle demande et sans que la page saute.
let trajet = { cle: '', zone: null };
function blocTrajet(client, demande = null) {
  const cle = JSON.stringify([client.id, client.ramassage, client.depot, cleEvenement(demande), demande && demande.details]);
  if (trajet.cle === cle) return trajet.zone;
  const zone = el('div', { class: 'f-trajet', hidden: true });
  trajet = { cle, zone };
  lire('/portal/espace/trajet?id=' + encodeURIComponent(client.id)).then(r => {
    const t = r && r.trajet;
    if (!t) return;
    const lieu = t.lieu || (t.depart && !t.arrivee ? t.depart : '');
    if (lieu) {
      if (!t.carte) return;
      // La carte de Google a déjà son lien « Ouvrir dans Maps » : pas de 2e bouton, seulement ce que l'épingle montre
      vider(zone, carteGoogle(t.carte, `Carte Google : ${lieu}`),
        t.livraison ? el('div', { class: 'f-trajet-l' },
          el('span', { class: 'f-trajet-ic', 'aria-hidden': 'true' }, icone('itineraire')),
          el('b', { class: 'f-trajet-t' }, 'Lieu de la livraison')) : null);
      zone.hidden = false;
      return;
    }
    if (!t.depart || !t.arrivee) return;
    // Le trajet en voiture ; le temps sans circulation (la carte, elle, montre celui du moment). Sans clé : pas de carte.
    const texte = t.minutes ? `${dureeRoute(t.minutes)} de route (${kmRoute(t.km)})` : (t.introuvable ? 'Trajet introuvable' : '');
    const bouton = el('a', { class: 'bt', href: t.lien, target: '_blank', rel: 'noopener noreferrer' }, icone('itineraire'), 'Itinéraire');
    vider(zone, t.carte ? carteGoogle(t.carte, `Carte Google du trajet, de ${t.depart} à ${t.arrivee}`) : null,
      el('div', { class: 'f-trajet-l' + (texte || t.carte ? '' : ' seul') },
        texte ? el('span', { class: 'f-trajet-ic', 'aria-hidden': 'true' }, icone('trajet')) : null,
        texte ? el('b', { class: 'f-trajet-t' + (t.minutes ? ' num' : '') }, texte) : null,
        bouton));
    zone.hidden = false;
  }).catch(() => { if (trajet.zone === zone) trajet.cle = ''; });      // un plus : sans lui, la demande reste la même
  return zone;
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

// dejaVu : l'appel déjà montré dans la carte Demande (son besoin et son résumé n'y sont pas répétés)
function evenement(e, dejaVu = false) {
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
      detail = [dejaVu ? '' : e.besoin, e.duree_s ? duree(e.duree_s) : '', e.hors_heures ? 'hors des heures d’ouverture' : '', SUITES[e.suite] || ''].filter(Boolean).join(', ');
      if (e.resume && !dejaVu) texte = el('p', { class: 'ev__txt' }, e.resume);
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
      else if (e.etat === 'annule') detail = 'Texto annulé' + (e.raison ? ` : ${e.raison}` : '');
      else if (e.etat === 'echec') detail = 'Texto non envoyé' + (e.raison ? ` : ${e.raison}` : '');
      break;
    }
    case 'rendez_vous':
      ic = 'agenda'; ton = e.etat === 'annule' ? '' : 'ok';
      titre = e.etat === 'annule' ? 'Rendez-vous annulé' : `Rendez-vous : ${jourSemaine(e.debut, true)}`;
      detail = [e.motif, e.adresse].filter(Boolean).join(', ');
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
    case 'paiement_demande': {
      const depot = e.envoi === 'soumission';                 // le dépôt d'une soumission acceptée : sa page le demande au client
      ic = 'argent'; ton = 'so'; titre = `${depot ? 'Dépôt demandé' : e.envoi === 'messages_patron' || e.envoi === 'copie' ? 'Message de paiement préparé' : 'Demande de paiement envoyée'} : ${argent(e.montant_cents)}`;
      detail = [ENVOIS[e.envoi], depot ? '' : e.description, e.reference ? `référence ${e.reference}` : ''].filter(Boolean).join(', ');
      break;
    }
    case 'paiement_attente':
      ic = 'horloge'; titre = 'Paiement en attente de confirmation'; detail = argent(e.montant_cents);
      break;
    case 'paiement_recu':
      ic = 'check'; ton = 'ok';
      if (e.sans_demande) {
        titre = `Paiement noté (${MOYENS[e.moyen] || 'autre'})`;
        detail = [argent(e.montant_cents), e.description].filter(Boolean).join(', ');
      } else {
        titre = (e.par === 'patron' || e.par === 'espace client') ? `Marqué comme payé (${MOYENS[e.moyen] || 'autre'})` : `Paiement reçu (${MOYENS[e.moyen] || 'autre'})`;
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
      ic = 'interac'; ton = 'nv'; titre = `Virement Interac à confirmer : ${argent(e.montant_cents)}${e.de ? ` de ${e.de}` : ''}`;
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

function carteHistorique(zone, r, recharger, courante = null) {
  const c = r.client;
  const peut = r.peut || {};
  const liste = el('ol', { class: 'histo', 'aria-label': 'Événements, du plus récent au plus ancien' });
  const dessiner = fil => {
    const vu = courante && courante.sorte === 'appel' ? cleEvenement(courante) : '';
    // Un texto planifié est déjà dans « Textos planifiés » (avec « Annuler ») : pas une 2e fois ici
    const planifies = new Set((c.relances || []).map(x => `${x.type}|${x.du}`));
    vider(liste, (fil || []).slice().reverse()
      .filter(e => !(e.sorte === 'suivi' && e.etat === 'prevu' && planifies.has(`${e.type}|${e.du}`)))
      .map(e => evenement(e, !!vu && cleEvenement(e) === vu)).filter(Boolean));
    liste.hidden = !liste.children.length;
  };
  dessiner(r.fil);
  let reponse = null;
  if (peut.repondre || c.arret) {
    if (c.arret) {
      reponse = el('div', { class: 'reponse' }, el('p', { class: 'arret' }, 'Textos refusés par le client (STOP).'));
    } else {
      const t = el('textarea', { class: 'entree', id: 'f-reponse', maxlength: String(TEXTE_MAX), rows: '3', 'aria-describedby': 'f-reponse-compte', dataset: { garde: 'reponse' } });
      const compte = el('span', { class: 'compte-c num', id: 'f-reponse-compte' }, `0 / ${TEXTE_MAX}`);
      const err = erreurBloc();
      const bouton = el('button', { type: 'button', class: 'bt p', disabled: true }, icone('envoyer'), 'Envoyer');
      let cle = hex(8);
      t.addEventListener('input', () => {
        compte.textContent = `${t.value.length} / ${TEXTE_MAX}`;
        bouton.disabled = !t.value.trim();
      });
      const envoyerTexto = async () => {
        const texte = t.value.trim();
        if (!texte) return;
        boutonOccupe(bouton, true);
        montrerErreur(err, '');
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
          montrerErreur(err, e.message);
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
  if (!reponse && liste.hidden) return null;
  return carte('Historique', { id: 'f-histo', classe: 'f-hist' }, reponse, liste);
}

// ─── Paiement ──────────────────────────────────────────────────────────────
// Un seul geste principal, celui qui fait avancer le paiement, un second à côté ; le reste dans « ⋯ ».
function cartePaiement(r, recharger) {
  const c = r.client;
  const peut = r.peut || {};
  const d = etat.drapeaux || {};
  const p = c.paiement;
  const nouvelle = b => occupant(b, () => demandePaiement({ personne: c, apres: recharger }));
  const noter = () => noterPaiement({ personne: c, apres: recharger });

  if (!p) {
    // La demande de paiement est la prochaine étape d'un client accepté : le geste principal, seulement là
    const accepte = c.statut === 'acceptee';
    let demander;
    if (peut.demander_paiement) {
      demander = el('button', { type: 'button', class: accepte ? 'bt p' : 'bt', dataset: { garde: 'dp' }, on: { click: e => nouvelle(e.currentTarget) } }, icone('argent'), 'Envoyer une demande de paiement');
    } else {
      demander = boutonPaiementBloque(c);
      demander.classList.toggle('p', accepte);
    }
    return carte('Paiement', { id: 'f-paiement', classe: 'f-paie' }, el('div', { class: 'bloc' }, el('div', { class: 'boutons' },
      demander,
      peut.noter_paiement ? el('button', { type: 'button', class: 'bt q', on: { click: noter } }, 'Noter un paiement reçu') : null)));
  }

  const ouvert = PAYE_OUVERT.has(p.etat);
  const tete = el('div', { class: 'bloc' },
    el('div', { class: 'paie-montant num' }, argent(p.montant_cents)),
    el('div', { class: 'paie-l' }, pastillePaiement(p.etat),
      p.etat === 'paye' && p.envoi === 'aucun' ? null : el('span', { class: 'paie-d' }, `${p.envoi === 'aucun' ? 'Noté le' : 'Demandée le'} ${jourMois(p.quand)}`)));
  if (p.description) tete.append(el('p', { class: 'paie-d' }, p.description));
  if (p.etat === 'a_confirmer') tete.append(el('p', { class: 'paie-d' }, `Virement Interac reçu${p.virement && p.virement.de ? ` de ${p.virement.de}` : ''}`));
  if (p.reference && p.envoi !== 'aucun') tete.append(el('p', { class: 'paie-d' }, 'Référence ', el('b', null, p.reference)));
  if (p.etat === 'paye') tete.append(el('p', { class: 'paie-d' }, `Payé le ${jourMois(p.paye_le || p.quand)} (${MOYENS[p.moyen] || 'autre'})`));
  const relances = [...new Set([...(p.relances || []), ...(p.relance ? [p.relance] : [])])].filter(x => Date.parse(x) > 0).sort();   // relances = parties, relance = la prochaine prévue
  if (relances.length) {
    const t = maintenant().getTime();
    const passees = relances.filter(x => Date.parse(x) <= t);
    const futures = relances.filter(x => Date.parse(x) > t);
    if (passees.length) tete.append(el('p', { class: 'paie-d' }, passees.length > 1 ? `Relances envoyées : ${passees.map(x => jourMois(x)).join(' et ')}` : `Relance envoyée le ${jourMois(passees[0])}`));
    // La prochaine relance, si « Textos planifiés » ne la montre pas déjà (avec « Annuler »)
    const planifiee = (c.relances || []).some(x => x.type === 'paiement_rappel');
    if (ouvert && futures.length && !planifiee) tete.append(el('p', { class: 'paie-d' }, `${futures.length > 1 ? 'Relances prévues' : 'Relance prévue'} : ${futures.map(x => jourMois(x)).join(' et ')}, ${heure(futures[futures.length - 1])}`));
  }

  // Les gestes (b : le bouton touché, absent quand le geste vient du « ⋯ »)
  const occupe = (b, oui) => { if (b) boutonOccupe(b, oui); };
  const marquer = () => marquerPaye({ dp: p, nom: c.nom, apres: recharger });
  const relancer = async b => {
    if (!(d.textos && c.numero && !c.arret)) { occupant(b, () => relanceManuelle({ dp: p, client: c })); return; }
    const oui = await confirmer({ titre: 'Relancer par texto', texte: `${c.nom}, ${argent(p.montant_cents)}`, oui: 'Envoyer la relance' });
    if (!oui) return;
    occupe(b, true);
    try { await envoyer('/portal/espace/paiement/relancer', { id: p.id, cle: hex(8) }); invalider(); annoncer('Relance envoyée.'); recharger(); } catch (x) { annoncer(x.message, { erreur: true }); occupe(b, false); }
  };
  const annulerDemande = async () => {
    const oui = await confirmer({ titre: 'Annuler la demande', texte: `La demande de ${argent(p.montant_cents)} ne sera plus due.`, oui: 'Annuler la demande', non: 'Garder', danger: true });
    if (!oui) return;
    try { await envoyer('/portal/espace/paiement/annuler', { id: p.id, cle: hex(8) }); invalider(); annoncer('Demande annulée.'); recharger(); } catch (x) { annoncer(x.message, { erreur: true }); }
  };
  const verifierVirement = async b => {
    occupe(b, true);
    try {
      const l = await lire('/portal/espace/paiements?vue=a_confirmer');
      const ip = (l.virements || []).find(v => v.demande && (v.demande.id === p.id || v.demande === p.id));
      if (!ip) { annoncer('Ce virement a déjà été traité.', { neutre: true }); recharger(); return; }
      if (typeof ip.demande === 'string') ip.demande = { id: ip.demande, nom: c.nom, montant_cents: p.montant_cents, quand: p.quand };
      virementInterac({ ip, apres: recharger });
    } catch (e) { annoncer(e.message, { erreur: true }); } finally { occupe(b, false); }
  };
  const impaye = async () => {
    const oui = await confirmer({ titre: 'Marquer comme impayé', texte: `${c.nom}, ${argent(p.montant_cents)}`, oui: 'Marquer comme impayé', non: 'Retour' });
    if (!oui) return;
    try { await envoyer('/portal/espace/paiement/impaye', { id: p.id, cle: hex(8) }); invalider(); annoncer('Marqué comme impayé.'); recharger(); } catch (x) { annoncer(x.message, { erreur: true }); }
  };
  const bouton = (libelle, geste, { classe = 'bt', ic = null, garde = null } = {}) => el('button', {
    type: 'button', class: classe, dataset: garde ? { garde } : null, on: { click: e => geste(e.currentTarget) },
  }, ic ? icone(ic) : null, libelle);

  const boutons = [];
  const menu = [];                                     // [libellé, geste, danger]
  const lien = p.lien && d.carte ? ['Copier le lien', async () => annoncerCopie(await copier(p.lien), 'Lien copié.')] : null;
  const annuler = ['Annuler la demande', annulerDemande, true];
  if (p.etat === 'a_confirmer') {
    boutons.push(bouton('Vérifier le virement', verifierVirement, { classe: 'bt p', ic: 'check', garde: 'ip' }));
    menu.push(['Marquer comme payé', marquer], ['Relancer', () => relancer()], lien, annuler);
  } else if (p.etat === 'attente') {
    menu.push(['Marquer comme payé', marquer], lien, annuler);
  } else if (p.etat === 'retard') {
    boutons.push(bouton('Relancer', relancer, { classe: 'bt p', ic: 'envoyer' }), bouton('Marquer comme payé', marquer, { garde: 'paye' }));
    menu.push(lien, annuler);
  } else if (p.etat === 'demande') {
    boutons.push(bouton('Marquer comme payé', marquer, { classe: 'bt p', ic: 'check', garde: 'paye' }), bouton('Relancer', relancer));
    menu.push(lien, annuler);
  } else if (p.etat === 'paye') {
    // Un dépôt : le travail reste à faire, pas encore d'avis Google à demander
    if (!p.depot && peut.avis) {
      boutons.push(bouton('Demander un avis Google', async b => {
        occupe(b, true);
        try { const x = await envoyer('/portal/espace/client/avis', { id: c.id, cle: hex(8) }); annoncer(x.phrase || 'Demande d’avis Google envoyée.'); recharger(); } catch (x) { annoncer(x.message, { erreur: true }); occupe(b, false); }
      }, { classe: 'bt p', ic: 'etoile' }));
    } else if (!p.depot && !d.textos && d.avis && (c.numero || c.courriel)) {
      boutons.push(bouton('Demander un avis Google', b => occupant(b, () => avisManuel({ client: c })), { classe: 'bt p', ic: 'etoile' }));
    }
    if (peut.demander_paiement) boutons.push(bouton('Nouvelle demande', nouvelle, { garde: 'dp' }));
    if (peut.noter_paiement) menu.push(['Noter un paiement reçu', noter]);
    if (['comptant', 'cheque', 'autre', 'interac'].includes(p.moyen)) menu.push(['Marquer comme impayé', impaye]);
  }
  const gestes = menu.filter(Boolean);
  const plus = gestes.length ? boutonPlus('Autres actions du paiement', () => menuGestes({ titre: 'Paiement', sous: `${c.nom}, ${argent(p.montant_cents)}`, gestes }), 'paie-plus') : null;
  return carte('Paiement', { id: 'f-paiement', classe: 'f-paie', droite: plus }, tete,
    boutons.length ? el('div', { class: 'bloc' }, el('div', { class: 'boutons' }, boutons)) : null);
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
  return carte('Textos planifiés', { id: 'f-relances', classe: 'f-rel' }, el('div', { class: 'bloc' },
    liste.map(x => {
      const [libelle, annuler] = PLANIFIES[x.type] || ['Texto planifié', 'Annuler le texto'];
      return el('div', { class: 'relance-l' },
        el('b', null, `${libelle} : ${jourSemaine(x.du, true)}`),
        el('button', {
          type: 'button', class: 'bt q', dataset: { garde: 'sv-' + x.id }, on: {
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

// ─── Adresses (demande de Mobilo, 15 déc.) : ramassage et dépôt, facultatifs, enregistrés tout seuls comme la note ───
// Un autre métier que déménageur n'en a qu'une, celle des travaux (gardée comme « ramassage »). Elles passent avant celles
// des demandes pour le trajet, la carte et les déménagements. Sans carte Demande (un client ajouté à la main), la carte
// Google se montre ici.
function carteAdresses(c, demande, avecTrajet) {
  const deux = demenageur();
  const entree = (id, valeur, garde) => {
    const t = el('input', {
      class: 'entree', id, type: 'text', maxlength: '200', autocomplete: 'off', placeholder: 'Facultatif',
      'aria-describedby': 'f-adr-etat', dataset: { garde },
    });
    t.value = valeur || '';
    enregistre.set(t, t.value);
    return t;
  };
  const ram = entree('f-ramassage', c.ramassage, 'ramassage');
  const dep = entree('f-depot', c.depot, 'depot');
  const etatA = el('p', { class: 'note-etat', id: 'f-adr-etat', 'aria-live': 'polite' });
  const montrer = (sorte, texte) => {
    etatA.className = 'note-etat' + (sorte ? ' ' + sorte : '');
    vider(etatA, sorte === 'ok' ? icone('check') : null, texte);
  };
  let derniere = [c.ramassage || '', c.depot || ''];
  const pareil = () => ram.value.trim() === derniere[0].trim() && dep.value.trim() === derniere[1].trim();
  const enregistrer = async () => {
    if (pareil()) return;
    const envoi = [ram.value.trim(), dep.value.trim()];
    montrer('', 'Enregistrement…');
    try {
      const r = await envoyer('/portal/espace/client/adresses', { id: c.id, ramassage: envoi[0], depot: envoi[1] });
      const n = (r && r.client) || {};
      derniere = [n.ramassage !== undefined ? n.ramassage : envoi[0], n.depot !== undefined ? n.depot : envoi[1]];
      c.ramassage = derniere[0];
      c.depot = derniere[1];
      enregistre.set(ram, derniere[0]);
      enregistre.set(dep, derniere[1]);
      invalider();
      if (pareil()) montrer('ok', deux ? 'Enregistrées' : 'Enregistrée');
      const bloc = document.querySelector('.f-trajet');
      if (bloc && ram.isConnected) bloc.replaceWith(blocTrajet(c, demande));     // la carte suit tout de suite
    } catch (e) {
      montrer('err', e.message);
    }
  };
  const plusTard = attendre(enregistrer, 1200);
  for (const t of [ram, dep]) {
    t.addEventListener('input', () => {
      if (!pareil() && etatA.classList.contains('ok')) montrer('', '');
      plusTard();
    });
    t.addEventListener('blur', enregistrer);
    t.addEventListener('uio-enregistrer', enregistrer);
    t.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); enregistrer(); } });
  }
  if (!deux) ram.setAttribute('aria-labelledby', 'f-adr-t');
  return carte(deux ? 'Adresses' : 'Adresse des travaux', { id: 'f-adr-t', classe: 'f-note f-adr' },
    el('div', { class: 'bloc pile' },
      deux ? [champ('f-ramassage', 'Adresse de ramassage', ram), champ('f-depot', 'Adresse de dépôt', dep)] : ram,
      etatA),
    !avecTrajet ? null : c.ramassage || c.depot ? blocTrajet(c, demande) : el('div', { class: 'f-trajet', hidden: true }));
}

// Brouillon de la note gardé sur l'appareil quand l'envoi échoue (réseau coupé) : remis à l'ouverture de la fiche
// et renvoyé au retour du réseau. Effacé dès que le serveur a la note.
const cleBrouillon = id => `uio-v2-${etat.demo ? 'demo-' : ''}brouillon-note-${id}`;
function lireBrouillon(id) { try { return localStorage.getItem(cleBrouillon(id)); } catch (e) { return null; } }
function garderBrouillon(id, v) { try { localStorage.setItem(cleBrouillon(id), v); } catch (e) { /* stockage refusé */ } }
function oublierBrouillon(id) { try { localStorage.removeItem(cleBrouillon(id)); } catch (e) { /* rien */ } }

// ─── Note interne (enregistrée toute seule ; « Enregistrée » le dit) ─────────
const LIMITE_NOTE = 1000;

function carteNote(c) {
  const t = el('textarea', {
    class: 'entree', id: 'f-note', maxlength: String(LIMITE_NOTE), rows: '3', placeholder: 'Ajouter une note pour l’équipe…',
    dir: 'auto',                                        // une note en arabe ou en hébreu s'écrit de droite à gauche
    'aria-labelledby': 'f-note-t', 'aria-describedby': 'f-note-etat', dataset: { garde: 'note' },
  });
  t.value = c.note || '';
  enregistre.set(t, t.value);
  const etatN = el('p', { class: 'note-etat', id: 'f-note-etat', 'aria-live': 'polite' });
  const montrer = (sorte, texte) => {
    etatN.className = 'note-etat' + (sorte ? ' ' + sorte : '');
    vider(etatN, sorte === 'ok' ? icone('check') : null, texte);
  };
  let derniere = c.note || '';
  const enregistrer = async () => {
    const v = t.value.trim();
    if (v === derniere.trim()) { oublierBrouillon(c.id); return; }
    montrer('', 'Enregistrement…');
    try {
      // « avant » : la note telle qu'on l'a lue ; le serveur refuse (409) si un autre appareil l'a changée entre-temps
      const r = await envoyer('/portal/espace/client/note', { id: c.id, note: v, avant: derniere });
      derniere = r.note !== undefined ? r.note : v;
      c.note = derniere;                                 // un nouveau dessin repart de la note enregistrée
      enregistre.set(t, derniere);
      oublierBrouillon(c.id);
      if (t.value.trim() === derniere.trim()) montrer('ok', 'Enregistrée');
    } catch (e) {
      if (e.code === 'conflit' && e.donnees && typeof e.donnees.note === 'string') {
        // Un autre appareil a écrit la note : on montre la dernière version ; « Remettre ma version » renvoie la nôtre
        oublierBrouillon(c.id);
        derniere = e.donnees.note;
        c.note = derniere;
        t.value = derniere;
        enregistre.set(t, derniere);
        montrer('err', 'La note a été modifiée sur un autre appareil. Voici la dernière version.');
        etatN.append(' ', el('button', {
          type: 'button', class: 'lien', on: { click: () => { t.value = v; enregistrer(); } },
        }, 'Remettre ma version'));
        return;
      }
      if (!e.statut) {
        garderBrouillon(c.id, v);                        // hors ligne : rien n'est perdu si on quitte la fiche
        montrer('err', 'Pas de connexion. La note est gardée sur cet appareil et sera envoyée au retour du réseau.');
        return;
      }
      montrer('err', e.message);
    }
  };
  const plusTard = attendre(enregistrer, 1200);
  t.addEventListener('input', () => {
    if (t.value.length >= LIMITE_NOTE) {
      montrer('err', 'La note est limitée à 1 000 caractères : le reste n’a pas été ajouté.');
    } else if (t.value.trim() !== derniere.trim() && etatN.classList.contains('ok')) montrer('', '');
    plusTard();
  });
  t.addEventListener('blur', enregistrer);
  t.addEventListener('uio-enregistrer', enregistrer);
  // Retour du réseau : renvoyer le brouillon (l'écouteur s'arrête quand la fiche n'est plus affichée)
  const enLigne = () => { if (!t.isConnected) { window.removeEventListener('online', enLigne); return; } enregistrer(); };
  window.addEventListener('online', enLigne);
  // Un brouillon resté sur l'appareil (envoi raté avant de quitter la fiche) : on le remet et on le renvoie
  const brouillon = lireBrouillon(c.id);
  if (brouillon !== null) {
    if (brouillon.trim() === derniere.trim()) oublierBrouillon(c.id);
    else {
      t.value = brouillon;
      montrer('', 'Note non envoyée retrouvée sur cet appareil. Envoi…');
      setTimeout(enregistrer, 0);
    }
  }
  return carte('Note interne', { id: 'f-note-t', classe: 'f-note' }, el('div', { class: 'bloc' }, t, etatN));
}
