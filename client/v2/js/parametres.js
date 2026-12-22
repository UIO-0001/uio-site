// Paramètres. À l'ordinateur, une page : en haut ce qu'on change souvent (Paiements, Soumissions, Résumé du soir,
// Avis Google, Notifications de cet appareil, Apparence) ; dans « Avancé », fermé, ce qui se règle une fois
// (relances automatiques, Stripe, numéros de taxes, avis Interac, courriel de rappel, agenda Google, application,
// session) (contrat §6.8, §8, §9, §11).
// Avec la barre du bas (téléphone, tablette), comme les Réglages de l'iPhone : une liste groupée (le nom, la valeur
// à droite, un chevron), et chaque section sur son écran, #parametres/<section>, avec « ‹ Paramètres » en haut à
// gauche. À l'ordinateur, #parametres/<section> montre la page entière, à cette section.
import { etat } from './etat.js';
import {
  annoncerCopie,
  el, vider, icone, carte, enteteEcran, squelette, erreurEcran, annoncer, copier, confirmer, heure, quand, boutonOccupe,
  enCarre, estOrdi, lienRetour, retourPlus,
} from './ui.js';
import { sonsActifs, reglerSons, vibrationsActives, reglerVibrations } from './retour.js';
import { ordreModifie, retablirOrdre, ongletsDuMenu, deplacerOnglet } from './menu.js';
import { chargerFusion, carteGoogle, google, NOTIFS_ICI } from './fusion.js';
import { carteSoumissionsParametres, badgeModeTest } from './forfaits.js';
import { lire, envoyer } from './api.js';
import { chargerParametres } from './donnees.js';
import { carteInstallation, etatInstallation, installer, dansLApp, surIos } from './installer.js';

// Les sections, dans l'ordre de la page ; `id` : le titre de sa carte, `avance` : dans « Avancé »
const SECTIONS = [
  { cle: 'paiements', titre: 'Paiements', icone: 'argent', teinte: '#28B54C', id: 'pr-paiements' },
  { cle: 'soumissions', titre: 'Soumissions', icone: 'formulaire', teinte: '#0A7AFF', id: 'pr-soumissions' },
  { cle: 'resume', titre: 'Résumé du soir', icone: 'horloge', teinte: '#5E5CE6', id: 'pr-resume' },
  { cle: 'avis', titre: 'Avis Google', icone: 'etoile', teinte: '#F57C1F', id: 'pr-avis' },
  { cle: 'notifications', titre: 'Notifications', icone: 'cloche', teinte: '#F2453D', id: 'pr-notifs' },
  { cle: 'apparence', titre: 'Apparence', icone: 'apparence', teinte: '#0A7AFF', id: 'pr-apparence' },
  { cle: 'relances', titre: 'Relances automatiques', icone: 'envoyer', teinte: '#21A3BC', id: 'pr-relances', avance: true },
  { cle: 'carte', titre: 'Paiement par carte', icone: 'carte', teinte: '#5E5CE6', id: 'pr-carte', avance: true },
  { cle: 'taxes', titre: 'Numéros de taxes', icone: 'pourcent', teinte: '#8E8E93', id: 'pr-taxes', avance: true },
  { cle: 'interac', titre: 'Avis de virement Interac', icone: 'interac', teinte: '#E8920A', id: 'pr-interac', avance: true },
  { cle: 'rappel', titre: 'Courriel de rappel', icone: 'courriel', teinte: '#0A7AFF', id: 'pr-rappel', avance: true },
  { cle: 'agenda', titre: 'Agenda Google', icone: 'agenda', teinte: '#F2453D', id: 'pr-google', avance: true },
  { cle: 'application', titre: 'Application', icone: 'installer', teinte: '#28B54C', id: 'pr-app', avance: true },
  { cle: 'session', titre: 'Session', icone: 'sortie', teinte: '#8E8E93', id: 'pr-session', avance: true },
];
// Les réglages que « Pour bien démarrer », une feuille ou une soumission viennent chercher : leur section
const SECTION_DE_CIBLE = {
  'pr-paiements': 'paiements', 'pa-interac': 'paiements', 'ra-lien': 'avis', 'pr-notifs': 'notifications', 'rs-cell': 'resume', 'pa-no-tps': 'taxes',
};
const THEMES = { clair: 'Clair', sombre: 'Sombre' };

export async function afficher(zone, args, vivant) {
  const section = !estOrdi() && SECTIONS.find(x => x.cle === args[0]);
  vider(zone,
    section ? lienRetour('#parametres', 'Paramètres') : retourPlus('parametres'),
    enteteEcran(section ? section.titre : 'Paramètres'),
    el('div', { class: 'reg' }, squelette(4), squelette(3)));
  const charger = async () => {
    try {
      const [p] = await Promise.all([chargerParametres(60000), chargerFusion()]);
      if (!vivant()) return;
      construire(zone, p, vivant, args[0] || '');
    } catch (e) {
      if (vivant()) erreurEcran(zone, e, charger);
    }
  };
  await charger();
}

export const rafraichir = afficher;

// Enregistre un ou plusieurs champs ; l'état sous le champ dit le résultat
async function enregistrer(changement, etatChamp) {
  if (etatChamp) { etatChamp.className = 'etat-champ'; etatChamp.textContent = 'Enregistrement…'; }
  try {
    const r = await envoyer('/portal/espace/parametres', changement);
    etat.parametres = r && typeof r === 'object' && 'signature' in r ? r : { ...etat.parametres, ...changement };
    if (etatChamp) { etatChamp.className = 'etat-champ ok'; etatChamp.textContent = 'Enregistré.'; }
    return true;
  } catch (e) {
    if (etatChamp) { etatChamp.className = 'etat-champ err'; etatChamp.textContent = e.message; }
    else annoncer(e.message, { erreur: true });
    return false;
  }
}

function champTexte({ id, libelle, valeur, type = 'text', max = 254, cle, transformer = v => ({ [cle]: v }), attributs = {} }) {
  const entree = el('input', { class: 'entree', id, type, maxlength: String(max), value: valeur || '', autocomplete: 'off', spellcheck: 'false', ...attributs });
  const etatC = el('p', { class: 'etat-champ', id: id + '-etat', 'aria-live': 'polite' });
  entree.setAttribute('aria-describedby', id + '-etat');
  let derniere = valeur || '';
  const sauver = async () => {
    const v = entree.value.trim();
    if (v === derniere) return;
    if (await enregistrer(transformer(v), etatC)) derniere = v;
  };
  entree.addEventListener('change', sauver);
  entree.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); sauver(); } });
  return el('div', { class: 'champ' }, el('label', { for: id }, libelle), entree, etatC);
}

const coupureCourriel = a => {
  const i = String(a || '').indexOf('@');
  return i > 0 ? [a.slice(0, i + 1), el('wbr'), a.slice(i + 1)] : [a];
};

function interrupteur({ id, titre, sous = null, coche, changer, desactive = false }) {
  const entree = el('input', { type: 'checkbox', role: 'switch', id, checked: !!coche, disabled: desactive });
  const etatC = el('p', { class: 'etat-champ', 'aria-live': 'polite' });
  entree.addEventListener('change', async () => {
    entree.disabled = true;
    entree.setAttribute('aria-busy', 'true');           // pendant l'enregistrement : net, sans clignoter
    const ok = await changer(entree.checked, etatC);
    if (!ok) entree.checked = !entree.checked;
    entree.disabled = false;
    entree.removeAttribute('aria-busy');
  });
  return el('div', null,
    el('label', { class: 'inter', for: id }, el('span', null, el('b', null, titre), sous ? el('small', null, sous) : null), entree),
    etatC);
}

// Ce que chaque section offre à ce commerce : `si` (elle existe ici), `carte` (la construire), `valeur` (à droite
// dans la liste du téléphone : un mot ou deux, ou rien)
function offres(p, d, vivant, refaire) {
  const r = p.resume || {};
  const s = p.stripe;
  const ix = p.interac || {};
  const g = google();
  const app = etatInstallation();
  let notifsIci = false;
  try { notifsIci = localStorage.getItem(NOTIFS_ICI) === '1'; } catch (e) { /* stockage refusé */ }
  return {
    paiements: { carte: () => cartePaiements(p) },
    soumissions: { carte: () => carteSoumissionsParametres() },
    resume: { carte: () => carteResume(p), valeur: r.actif ? heure(r.heure || '18:00') : 'Désactivé' },
    avis: { carte: () => carteAvis(p, d) },
    notifications: { si: d.notifications !== false, carte: () => carteNotifications(vivant), valeur: notifsIci ? 'Activées' : '' },
    apparence: { carte: carteApparence, valeur: THEMES[lireTheme()] || 'Automatique' },
    relances: { carte: () => carteRelances(p, d) },
    carte: { si: !!(s && s.disponible && !stripeAFaire(s)), carte: () => carteCarte(p), valeur: s && s.actif ? 'Relié' : '' },
    taxes: { carte: () => carteTaxes(p) },
    interac: { si: !!(ix.disponible && ix.adresse), carte: () => carteInterac(p), valeur: ix.confirmation_gmail && ix.confirmation_gmail.code ? 'Code reçu' : '' },
    rappel: { carte: () => carteModeleRappel(p) },
    agenda: { si: !!g.disponible, carte: () => carteGoogle(refaire, { parametres: true }), valeur: g.relie ? 'Connecté' : '' },
    application: { si: !!app, carte: carteInstallation, valeur: app === 'app' || app === 'installee' ? 'Installée' : '' },
    session: { carte: carteSession },
  };
}

function construire(zone, p, vivant, section = '') {
  const d = etat.drapeaux || {};
  const refaire = () => construire(zone, etat.parametres || p, vivant, section);
  const o = offres(p, d, vivant, refaire);
  const liste = SECTIONS.map(x => ({ ...x, ...o[x.cle] })).filter(x => x.si !== false);
  // Venu de « Pour bien démarrer », d'une feuille ou d'une soumission : le bon réglage
  const cible = sessionStorage.getItem('fusion.cible');
  if (!estOrdi()) {
    const x = liste.find(y => y.cle === section);
    const c = x && x.carte();
    if (c) {
      sessionStorage.removeItem('fusion.cible');
      const entreprise = (etat.compte && etat.compte.entreprise) || '';
      document.title = entreprise ? `${x.titre} · ${entreprise}` : x.titre;
      vider(zone, lienRetour('#parametres', 'Paramètres'), enteteEcran(x.titre), el('div', { class: 'reg reg-seul reg-section' }, c));
      viser(cible);
      return;
    }
    const vers = cible && SECTION_DE_CIBLE[cible];
    if (vers && liste.some(y => y.cle === vers)) {         // la liste : le réglage cherché est sur l'écran de sa section
      location.replace('#parametres/' + vers);
      return;
    }
    sessionStorage.removeItem('fusion.cible');
    const ligne = y => enCarre(el('a', { class: 'menu-l', href: '#parametres/' + y.cle },
      icone(y.icone), el('div', null, el('b', null, y.titre)), y.valeur ? el('span', { class: 'reg-val' }, y.valeur) : null, icone('chev', 'ch')), y.teinte);
    vider(zone, retourPlus('parametres'), enteteEcran('Paramètres'),
      el('div', { class: 'pile reg-index' },
        el('nav', { class: 'carte menu-plus', 'aria-label': 'Paramètres' }, liste.filter(y => !y.avance).map(ligne)),
        el('h2', { class: 'reg-groupe', id: 'pr-groupe-avance' }, 'Avancé'),
        el('nav', { class: 'carte menu-plus', 'aria-labelledby': 'pr-groupe-avance' }, liste.filter(y => y.avance).map(ligne))));
    return;
  }
  // Ordinateur : ce qu'on change souvent en haut ; ce qui se règle une fois, dans « Avancé » (fermé)
  const cartes = liste.filter(y => !y.avance).map(y => y.carte()).filter(Boolean);
  const avancees = liste.filter(y => y.avance).map(y => y.carte()).filter(Boolean);
  const avant = zone.querySelector('details.reg-avance');
  const ix = p.interac || {};
  const codeEnAttente = !!(ix.confirmation_gmail && ix.confirmation_gmail.code);
  const avance = el('details', { class: 'reg-avance', open: (avant && avant.open) || codeEnAttente },
    el('summary', null, el('span', null, 'Avancé'), icone('chev')),
    el('div', { class: 'reg' }, avancees));
  vider(zone, retourPlus('parametres'), enteteEcran('Paramètres'), el('div', { class: 'reg' }, cartes), avance);
  sessionStorage.removeItem('fusion.cible');
  const x = liste.find(y => y.cle === section);
  viser(cible || (x && x.id), !cible);
}

// Le réglage cherché : un champ au centre de l'écran, avec le focus ; une section, en haut
function viser(id, section = false) {
  const n = id && document.getElementById(id);
  if (!n) return;
  const dans = n.closest('details');
  if (dans) dans.open = true;
  setTimeout(() => {                 // après le focus que le routeur donne à l'écran
    n.scrollIntoView({ block: section ? 'start' : 'center' });
    if (n.matches('input, select, textarea')) n.focus({ preventScroll: true });
  }, 0);
}

// ─── Paiements ─────────────────────────────────────────────────────────────
// Stripe ici seulement s'il reste quelque chose à faire (relier, finir la vérification) ; sinon dans « Avancé »
function boutonStripe(texte) {
  const b = el('button', { type: 'button', class: 'bt' }, icone('carte'), texte);
  b.addEventListener('click', async () => {
    if (etat.demo) { annoncer('Non disponible en démonstration.', { neutre: true }); return; }
    boutonOccupe(b, true);
    try {
      const r = await envoyer('/portal/espace/stripe/relier', {});
      if (r.url && /^https:\/\/connect\.stripe\.com\//.test(r.url)) window.location.assign(r.url);
      else throw new Error('Lien de Stripe illisible.');
    } catch (e) {
      annoncer(e.message, { erreur: true });
      boutonOccupe(b, false);
    }
  });
  return b;
}

const stripeAFaire = s => !!(s && s.disponible && (!s.relie || (!s.actif && !s.soumis)));

function cartePaiements(p) {
  const lignes = [];
  const s = p.stripe;
  if (stripeAFaire(s)) {
    lignes.push(el('div', { class: 'reg-l' }, el('div', { class: 'ligne' },
      modeTest(el('div', null, el('b', null, 'Paiement par carte'), el('small', null, s.relie ? 'Vérification à terminer' : 'Aucun compte Stripe relié'))),
      boutonStripe(s.relie ? 'Continuer la vérification' : 'Relier un compte Stripe'))));
  }
  lignes.push(el('div', { class: 'reg-l' }, champTexte({
    id: 'pa-interac', libelle: 'Courriel pour les virements Interac', valeur: p.courriel_interac, type: 'email', cle: 'courriel_interac',
    attributs: { inputmode: 'email', autocapitalize: 'none' },
  })));
  lignes.push(el('div', { class: 'reg-l' }, champTexte({ id: 'pa-signature', libelle: 'Signature des messages', valeur: p.signature, max: 60, cle: 'signature' })));
  lignes.push(el('div', { class: 'reg-l' }, interrupteur({
    id: 'pa-taxes', titre: 'Ajouter « taxes incluses » aux montants',
    coche: p.mention_taxes === 'incluses', changer: (oui, e) => enregistrer({ mention_taxes: oui ? 'incluses' : '' }, e),
  })));
  return carte('Paiements', { id: 'pr-paiements' }, lignes);
}

// ─── Résumé du soir ────────────────────────────────────────────────────────
function carteResume(p) {
  const r = p.resume || {};
  const heures = [];
  for (let m = 16 * 60; m <= 21 * 60; m += 30) heures.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  const choix = el('select', { class: 'entree', id: 'rs-heure' }, heures.map(h => el('option', { value: h, selected: h === (r.heure || '18:00') }, heure(h))));
  const etatH = el('p', { class: 'etat-champ', 'aria-live': 'polite' });
  choix.addEventListener('change', () => enregistrer({ resume: { heure: choix.value } }, etatH));
  const cellulaires = r.destination === 'cellulaires';
  return carte('Résumé du soir', { id: 'pr-resume' },
    el('div', { class: 'reg-l' }, interrupteur({
      id: 'rs-actif', titre: 'Recevoir le résumé par texto', sous: cellulaires ? 'Aux cellulaires du commerce' : null,
      coche: r.actif, changer: (oui, e) => enregistrer({ resume: { actif: oui } }, e),
    })),
    el('div', { class: 'reg-l' }, el('div', { class: 'champ champ-choix' }, el('label', { for: 'rs-heure' }, 'Heure d’envoi'), choix, etatH)),
    cellulaires ? null : el('div', { class: 'reg-l' }, champTexte({
      id: 'rs-cell', libelle: 'Cellulaire', valeur: r.cellulaire, type: 'tel', max: 20, cle: 'cellulaire',
      transformer: v => ({ resume: { cellulaire: v } }), attributs: { inputmode: 'tel', autocomplete: 'tel' },
    })));
}

// ─── Avis Google ───────────────────────────────────────────────────────────
// Trouver sa fiche Google : nom + ville → liste → un toucher enregistre le lien d'avis
function chercheurAvis(champLien) {
  const q = el('input', { class: 'entree', id: 'ra-cherche', type: 'search', maxlength: '120', autocomplete: 'off',
    value: [(etat.compte && etat.compte.entreprise) || ''].join(' ').trim() });
  const bouton = el('button', { type: 'button', class: 'bt' }, icone('cherche'), 'Chercher');
  const liste = el('div', { class: 'avis-resultats', 'aria-live': 'polite' });
  const chercher = async () => {
    if (q.value.trim().length < 3) { q.focus(); return; }
    boutonOccupe(bouton, true);
    vider(liste, el('p', { class: 'aide-avis' }, 'Recherche…'));
    try {
      const r = await envoyer('/portal/espace/fusion/avis/chercher', { q: q.value.trim() });
      const res = r.resultats || [];
      vider(liste, res.length ? el('p', { class: 'aide-avis' }, 'Touchez votre commerce :') : el('p', { class: 'aide-avis' }, 'Rien trouvé. Ajoutez la ville ou le nom exact.'),
        res.map(x => el('button', { type: 'button', class: 'avis-choix', on: { click: async e => {
          const b = e.currentTarget;
          b.disabled = true;
          const entree = champLien.querySelector('input'), etatC = champLien.querySelector('.etat-champ');
          if (await enregistrer({ lien_avis_google: x.lien }, etatC)) {
            entree.value = x.lien;
            vider(liste, el('p', { class: 'aide-avis ok' }, `C’est noté : ${x.nom}. `,
              el('a', { href: x.lien, target: '_blank', rel: 'noopener' }, 'Voir ce que vos clients verront')));
          } else b.disabled = false;
        } } },
        el('b', null, x.nom), el('span', null, [x.adresse, x.note ? `${String(x.note).replace('.', ',')} ★ (${x.avis || 0} avis)` : ''].filter(Boolean).join(', ')))));
    } catch (e) {
      vider(liste, el('p', { class: 'aide-avis' }, e.message));
    }
    boutonOccupe(bouton, false);
  };
  bouton.addEventListener('click', chercher);
  q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); chercher(); } });
  return el('div', { class: 'champ' }, el('label', { for: 'ra-cherche' }, 'Nom du commerce et ville'),
    el('div', { class: 'avis-cherche' }, q, bouton), liste);
}

function carteAvis(p, d) {
  const lien = champTexte({
    id: 'ra-lien', libelle: 'Lien d’avis Google', valeur: p.lien_avis_google, type: 'url', max: 300, cle: 'lien_avis_google',
    attributs: { inputmode: 'url', autocapitalize: 'none', placeholder: 'https://g.page/r/…' },
  });
  return carte('Avis Google', { id: 'pr-avis' },
    el('div', { class: 'reg-l' }, lien,
      el('details', { class: 'marche', open: !p.lien_avis_google }, el('summary', null, 'Trouver mon lien'),
        chercheurAvis(lien),
        el('p', { class: 'aide-avis' }, 'Ou sur Google : votre commerce, « Demander des avis », puis « Copier le lien ».'),
        el('a', { class: 'lien', href: 'https://business.google.com/', target: '_blank', rel: 'noopener' }, 'Ouvrir Google Business'))),
    el('div', { class: 'reg-l' }, interrupteur({
      id: 'ra-avis', titre: 'Demander un avis après le paiement',
      sous: d.textos ? null : 'Texto prêt à envoyer de votre téléphone',
      coche: p.avis_apres_paiement, changer: (oui, e) => enregistrer({ avis_apres_paiement: oui }, e),
    })));
}

// ─── Avancé : ce qui se règle une fois ─────────────────────────────────────
function carteRelances(p, d) {
  return carte('Relances automatiques', { id: 'pr-relances' },
    d.textos ? el('div', { class: 'reg-l' }, interrupteur({
      id: 'ra-relances', titre: 'Relancer un paiement par texto',
      coche: p.relances_paiement, changer: (oui, e) => enregistrer({ relances_paiement: oui }, e),
    })) : null,
    el('div', { class: 'reg-l' }, interrupteur({
      id: 'ra-soumission', titre: 'Relancer une soumission sans réponse après 3 jours',
      coche: p.relance_soumission !== false, changer: (oui, e) => enregistrer({ relance_soumission: oui }, e),
    })));
}

// « Mode test » à côté du titre quand la clé Stripe de la plateforme est une clé de test (GET /portal/espace/stripe)
function modeTest(bloc) {
  const titre = bloc.querySelector('b');
  const zone = el('span', { class: 'mode-test' });
  titre.after(zone);
  badgeModeTest(zone);
  return bloc;
}

// Stripe relié (ou vérification envoyée) : son statut et le débit préautorisé
function carteCarte(p) {
  const s = p.stripe;
  if (!s || !s.disponible || stripeAFaire(s)) return null;
  return carte('Paiement par carte', { id: 'pr-carte' },
    el('div', { class: 'reg-l' }, el('div', { class: 'ligne' },
      modeTest(el('div', null, el('b', null, 'Compte Stripe'))),
      s.actif ? el('span', { class: 'st ac' }, 'Relié') : el('span', { class: 'st so' }, 'Vérification en cours'))),
    s.actif ? el('div', { class: 'reg-l' }, interrupteur({
      id: 'pa-debit', titre: 'Débit bancaire préautorisé', sous: 'À partir de 500,00 $',
      coche: p.debit_preautorise, changer: (oui, e) => enregistrer({ debit_preautorise: oui }, e),
    })) : null);
}

function carteTaxes(p) {
  return carte('Numéros de taxes', { id: 'pr-taxes' },
    el('div', { class: 'reg-l' }, champTexte({
      id: 'pa-no-tps', libelle: 'TPS', valeur: p.no_tps, max: 20, cle: 'no_tps',
      attributs: { inputmode: 'numeric', placeholder: '123456789 RT 0001' },
    })),
    el('div', { class: 'reg-l' }, champTexte({
      id: 'pa-no-tvq', libelle: 'TVQ', valeur: p.no_tvq, max: 20, cle: 'no_tvq',
      attributs: { inputmode: 'numeric', placeholder: '1234567890 TQ 0001' },
    })));
}

// Les avis Interac que le patron fait suivre à son adresse : l'app les associe à ses demandes
function carteInterac(p) {
  const ix = p.interac;
  if (!ix || !ix.disponible || !ix.adresse) return null;
  const bloc = el('div', { class: 'reg-l' },
    el('div', { class: 'champ' }, el('span', { class: 'lb', id: 'pa-transfert-l' }, 'Faites suivre vos avis Interac à cette adresse'),
      // Coupée après le « @ » si elle ne tient pas sur une ligne (jamais au milieu d'un mot)
      el('div', { class: 'copie' }, el('code', { 'aria-labelledby': 'pa-transfert-l' }, ...coupureCourriel(ix.adresse)),
        el('button', { type: 'button', class: 'bt', on: { click: async () => annoncerCopie(await copier(ix.adresse), 'Adresse copiée.') } }, icone('copier'), 'Copier'))),
    el('details', { class: 'marche' }, el('summary', null, 'Marche à suivre (Gmail)'),
      el('ol', null,
        el('li', null, 'Dans Gmail sur un ordinateur : Paramètres, puis « Transfert et POP/IMAP ».'),
        el('li', null, '« Ajouter une adresse de transfert » : collez l’adresse ci-dessus.'),
        el('li', null, 'Entrez le code de confirmation affiché ici dès qu’il arrive.'),
        el('li', null, 'Créez un filtre : De « notify@payments.interac.ca », action « Transférer à » cette adresse.'))));
  const conf = ix.confirmation_gmail;
  if (conf && conf.code) {
    bloc.append(el('div', { class: 'encart' },
      el('div', { class: 'lb' }, `Code de confirmation Gmail, reçu ${quand(conf.quand).toLowerCase()}`),
      el('div', { class: 'copie' }, el('code', null, conf.code),
        el('button', { type: 'button', class: 'bt', on: { click: async () => annoncerCopie(await copier(conf.code), 'Code copié.') } }, icone('copier'), 'Copier')),
      conf.lien && /^https:\/\/(mail-settings|mail)\.google\.com\//.test(conf.lien)
        ? el('a', { class: 'bt', href: conf.lien, target: '_blank', rel: 'noopener noreferrer' }, 'Confirmer dans Gmail') : null));
  }
  return carte('Avis de virement Interac', { id: 'pr-interac' }, bloc);
}

// Le courriel que le client reçoit la veille d'un rendez-vous (espace_fusion.composer_rappel) : prérempli avec
// le message de base, que le commerce réécrit à sa façon. Les repères [nom]… sont remplacés au départ.
function carteModeleRappel(p) {
  const base = p.modele_rappel_defaut || '';
  const zone = el('textarea', { class: 'entree', id: 'ra-modele-rappel', rows: '9', maxlength: '1500', spellcheck: 'true' });
  zone.value = p.modele_rappel || base;
  const etatC = el('p', { class: 'etat-champ', id: 'ra-modele-rappel-etat', 'aria-live': 'polite' });
  zone.setAttribute('aria-describedby', 'ra-modele-rappel-etat ra-modele-rappel-aide');
  let derniere = zone.value;
  const remettre = el('button', { type: 'button', class: 'lien', hidden: zone.value.trim() === base.trim() }, 'Remettre le message de base');
  const sauver = async () => {
    const v = zone.value.trim();
    if (v === derniere.trim()) return;
    if (await enregistrer({ modele_rappel: v }, etatC)) derniere = v;
    remettre.hidden = v === base.trim();
  };
  zone.addEventListener('change', sauver);
  remettre.addEventListener('click', () => { zone.value = base; sauver(); });
  return carte('Courriel de rappel', { id: 'pr-rappel' }, el('div', { class: 'reg-l' },
    el('div', { class: 'champ' }, el('label', { for: 'ra-modele-rappel' }, 'Envoyé au client la veille d’un rendez-vous'), zone, etatC),
    el('p', { class: 'aide-avis', id: 'ra-modele-rappel-aide' }, 'Remplacés à l’envoi : [nom], [entreprise], [date et heure], [adresse], [motif], [téléphone].'),
    remettre));
}

// ─── Notifications de cet appareil ─────────────────────────────────────────
const b64uEnOctets = t => {
  const s = atob(String(t).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(t).length + 3) % 4));
  return Uint8Array.from(s, c => c.charCodeAt(0));
};
async function empreinte(adresse) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(adresse));
  return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}
async function inscription() {
  if (!('serviceWorker' in navigator)) return null;
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 4000))]);
  return reg;
}

function carteNotifications(vivant) {
  const corps = el('div', { class: 'reg-l' }, el('p', { class: 'aide-champ', role: 'status' }, 'Lecture des appareils qui reçoivent les notifications…'));
  const c = carte('Notifications', { id: 'pr-notifs' }, corps);
  const possible = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const montrer = async () => {
    let e;
    try {
      e = await lire('/portal/centre/notifications');
    } catch (x) {
      if (vivant()) vider(corps, el('p', { class: 'etat-champ err' }, x.message));
      return;
    }
    if (!vivant()) return;
    if (!e.actif) { c.remove(); return; }
    const appareils = e.appareils || [];
    let ici = false, sub = null;
    if (etat.demo) {
      ici = appareils.includes('demo-cet-appareil');
    } else if (possible) {
      try {
        const reg = await inscription();
        sub = reg ? await reg.pushManager.getSubscription() : null;
        ici = !!(sub && appareils.includes(await empreinte(sub.endpoint)));
      } catch (x) { ici = false; }
    }
    if (!vivant()) return;
    try { if (ici) localStorage.setItem(NOTIFS_ICI, '1'); else localStorage.removeItem(NOTIFS_ICI); } catch (x) { /* rien */ }
    const n = appareils.length;
    const resume = el('small', null, 'Nouvelles demandes et paiements' + (n ? `, sur ${n} appareil${n > 1 ? 's' : ''} (${e.max || 5} au plus)` : ''));
    if (!possible && !etat.demo) {
      const iphone = surIos() && !dansLApp();          // iPhone, iPad : les notifications passent par l’app installée
      vider(corps, el('div', { class: 'ligne' }, el('div', null, el('b', null, 'Cet appareil'),
        el('small', null, iphone ? 'Sur iPhone et iPad, les notifications passent par l’app installée.' : 'Ce navigateur ne reçoit pas de notifications.'), resume),
        iphone ? el('button', { type: 'button', class: 'bt', on: { click: installer } }, icone('installer'), 'Installer l’app') : null));
      return;
    }
    const b = el('button', { type: 'button', class: 'bt' }, icone('cloche'), ici ? 'Désactiver sur cet appareil' : 'Activer sur cet appareil');
    b.addEventListener('click', async () => {
      boutonOccupe(b, true);
      try {
        if (etat.demo) {
          await envoyer(ici ? '/portal/centre/notifications/desactiver' : '/portal/centre/notifications/activer',
            ici ? { empreinte: 'demo-cet-appareil' } : { abonnement: { endpoint: 'demo-cet-appareil' } });
          annoncer(ici ? 'Notifications désactivées sur cet appareil.' : 'Notifications activées sur cet appareil.', { discret: ici });
        } else if (ici) {
          const em = await empreinte(sub.endpoint);
          await envoyer('/portal/centre/notifications/desactiver', { empreinte: em });
          try { await sub.unsubscribe(); } catch (x) { /* déjà retiré */ }
          annoncer('Notifications désactivées sur cet appareil.', { discret: true });
        } else {
          const permis = await Notification.requestPermission();
          if (permis !== 'granted') throw new Error('Les notifications sont bloquées pour ce site dans les réglages du navigateur.');
          const reg = await inscription();
          if (!reg) throw new Error('L’app n’est pas prête. Rechargez la page.');
          const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uEnOctets(e.cle) });
          await envoyer('/portal/centre/notifications/activer', { abonnement: s.toJSON() });
          annoncer('Notifications activées sur cet appareil.');
        }
      } catch (x) {
        annoncer(x.message || 'Activation impossible.', { erreur: true });
      }
      if (vivant()) montrer();
    });
    vider(corps, el('div', { class: 'ligne' }, el('div', null, el('b', null, ici ? 'Activées sur cet appareil' : 'Cet appareil'), resume)), b);
  };
  montrer();
  return c;
}

// ─── Apparence ─────────────────────────────────────────────────────────────
function lireTheme() {
  try { return localStorage.getItem('uio-theme') || ''; } catch (e) { return ''; }
}

export function appliquerTheme(choix) {
  const racine = document.documentElement;
  try {
    if (choix) localStorage.setItem('uio-theme', choix); else localStorage.removeItem('uio-theme');
  } catch (e) { /* choix de cette visite seulement */ }
  if (choix) racine.setAttribute('data-theme', choix); else racine.removeAttribute('data-theme');
  const sombre = choix === 'sombre' || (!choix && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', sombre ? '#0E1013' : '#F3F6FA');
}

function carteApparence() {
  const actuel = lireTheme();
  const choix = [['clair', 'Clair'], ['sombre', 'Sombre'], ['', 'Automatique']];
  const groupe = el('fieldset', { class: 'champ' },
    el('legend', { class: 'sr' }, 'Thème'),
    el('div', { class: 'seg seg-3' }, choix.map(([v, t]) => el('label', null,
      el('input', { type: 'radio', name: 'theme', value: v, checked: v === actuel, on: { change: () => appliquerTheme(v) } }), t))));
  const sons = el('div', { class: 'reg-l' }, interrupteur({
    id: 'pr-sons', titre: 'Sons', coche: sonsActifs(),
    changer: async oui => { reglerSons(oui); return true; },
  }), interrupteur({
    id: 'pr-vibrations', titre: 'Vibrations', coche: vibrationsActives(),
    changer: async oui => { reglerVibrations(oui); return true; },
  }));
  return carte('Apparence', { id: 'pr-apparence' }, el('div', { class: 'reg-l' }, groupe), sons, ordreMenu());
}

// Ordre de la barre de gauche (ordinateur) : on glisse les onglets (menu.js), ou on les monte et descend
// ici d'un clic, sans glisser (WCAG 2.5.7). « Rétablir l'ordre » seulement s'il a été changé.
function ordreMenu() {
  if (!ongletsDuMenu().length) return null;
  const liste = el('ol', { class: 'ordre-menu' });
  const retablir = el('button', { type: 'button', class: 'bt', on: { click: () => {
    retablirOrdre();
    // La barre est redessinée par l'app (événement « uio-menu ») : la liste suit
    setTimeout(() => {
      dessiner();
      const resume = liste.closest('.reg-l') && liste.closest('.reg-l').querySelector('summary');
      if (resume) resume.focus();   // le bouton disparaît : le focus ne se perd pas
      annoncer('Ordre d’origine rétabli.');
    }, 0);
  } } }, 'Rétablir l’ordre');
  const statut = el('small', null, '');
  const dessiner = (focus = null) => {
    const ls = ongletsDuMenu();
    vider(liste, ls.map((o, i) => el('li', null,
      el('span', { class: 'num', 'aria-hidden': 'true' }, String(i + 1)),
      el('b', null, o.titre),
      el('button', {
        type: 'button', class: 'bt q ic monter', 'aria-label': `Monter ${o.titre}`, disabled: i === 0,
        dataset: { nom: o.nom, sens: '-1' }, on: { click: () => bouger(o, -1) },
      }, icone('chev')),
      el('button', {
        type: 'button', class: 'bt q ic descendre', 'aria-label': `Descendre ${o.titre}`, disabled: i === ls.length - 1,
        dataset: { nom: o.nom, sens: '1' }, on: { click: () => bouger(o, 1) },
      }, icone('chev')))));
    const modifie = ordreModifie();
    retablir.hidden = !modifie;
    statut.textContent = modifie ? 'Modifié' : 'Glissez les onglets, ou changez l’ordre ici';
    if (focus) {
      // Le bouton touché reste sous le doigt ; au bout de la liste, l'autre flèche de la même ligne
      const b = liste.querySelector(`button[data-nom="${focus.nom}"][data-sens="${focus.sens}"]`);
      const cible = b && !b.disabled ? b : liste.querySelector(`button[data-nom="${focus.nom}"]:not(:disabled)`);
      if (cible) cible.focus();
    }
  };
  const bouger = (o, sens) => {
    if (!deplacerOnglet(o.nom, sens)) return;
    dessiner({ nom: o.nom, sens: String(sens) });
    const ls = ongletsDuMenu();
    annoncer(`${o.titre} : position ${ls.findIndex(x => x.nom === o.nom) + 1} sur ${ls.length}.`);
  };
  dessiner();
  return el('div', { class: 'reg-l ordre-menu-l' },
    el('div', { class: 'ligne' }, el('div', null, el('b', null, 'Ordre de la barre de gauche'), statut), retablir),
    el('details', { class: 'marche' }, el('summary', null, 'Changer l’ordre'), liste));
}

// ─── Session ───────────────────────────────────────────────────────────────
function carteSession() {
  const sortir = el('button', { type: 'button', class: 'bt' }, icone('sortie'), 'Se déconnecter');
  sortir.addEventListener('click', async () => {
    boutonOccupe(sortir, true);
    try { await etat.seDeconnecter(false); } catch (e) { annoncer(e.message, { erreur: true }); boutonOccupe(sortir, false); }
  });
  const partout = el('button', { type: 'button', class: 'bt q danger' }, 'Se déconnecter de tous les appareils');
  partout.addEventListener('click', async () => {
    const oui = await confirmer({ titre: 'Se déconnecter de tous les appareils', texte: 'Chaque appareil devra se reconnecter (code par courriel ou mot de passe).', oui: 'Se déconnecter de tous les appareils', danger: true });
    if (!oui) return;
    boutonOccupe(partout, true);
    try { await etat.seDeconnecter(true); } catch (e) { annoncer(e.message, { erreur: true }); boutonOccupe(partout, false); }
  });
  const nom = (etat.session && etat.session.nom) || '';
  return carte('Session', { id: 'pr-session' }, el('div', { class: 'reg-l' },
    nom ? el('div', { class: 'ligne' }, el('div', null, el('b', null, nom), el('small', null, (etat.compte && etat.compte.entreprise) || ''))) : null,
    el('div', { class: 'rangee-session' }, sortir, partout)));
}
