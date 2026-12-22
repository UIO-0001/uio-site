// « Plus » (téléphone) : le compte, Rapport mensuel, Paramètres, Aide, « Installer l’app » (installer.js,
// tant que l’app n’est pas installée), « Se déconnecter » ; un titre par ligne, sans sous-titre.
// « Aide » : les questions fréquentes, une ou deux lignes chacune.
import { etat } from './etat.js';
import { el, vider, icone, carte, enteteEcran, initiales, enCarre, confirmer, boutonOccupe, annoncer, retourPlus } from './ui.js';
import { ligneInstallation } from './installer.js';

export function afficher(zone) {
  const compte = etat.compte || {};
  // Employés ou Agenda : celui des deux que la barre du bas n'a pas (app.js, dansPlus ; redessiné si elle change)
  const entrees = [
    etat.dansPlus('employes') ? ['#employes', 'employes', 'Employés', '#21A3BC'] : null,
    etat.dansPlus('agenda') ? ['#agenda', 'agenda', 'Agenda', '#F2453D'] : null,
    ['#rapport', 'rapport', 'Rapport', '#5E5CE6'],
    ['#parametres', 'reglages', 'Paramètres', '#8E8E93'],
    ['#aide', 'aide', 'Aide', '#0A7AFF'],
  ];
  vider(zone,
    enteteEcran('Plus'),
    el('div', { class: 'pile' },
      el('div', { class: 'carte compte-carte' },
        el('div', { class: 'compte' },
          el('i', { 'aria-hidden': 'true' }, initiales(compte.entreprise || '')),
          el('div', null, el('b', null, compte.entreprise || 'Votre entreprise')))),
      el('nav', { class: 'carte menu-plus', 'aria-label': 'Plus' }, entrees.filter(Boolean).map(([href, ic, titre, teinte]) => enCarre(el('a', { class: 'menu-l', href },
        icone(ic), el('div', null, el('b', null, titre)), icone('chev', 'ch')), teinte)),
        enCarre(ligneInstallation(), '#28B54C')),
      carteSortie()));
}

export const rafraichir = afficher;

// « Se déconnecter », seul en rouge au bas de l'écran, comme dans les Réglages de l'iPhone (l'ordinateur
// a le menu de la carte du compte, compte.js). Une confirmation d'abord : sur un téléphone, un doigt glisse.
function carteSortie() {
  const bt = el('button', { type: 'button', class: 'menu-l menu-sortir' }, 'Se déconnecter');
  bt.addEventListener('click', async () => {
    const oui = await confirmer({ titre: 'Se déconnecter', texte: 'Pour revenir : un code envoyé à votre courriel, ou votre mot de passe.', oui: 'Se déconnecter', danger: true });
    if (!oui) return;
    boutonOccupe(bt, true);
    try {
      await etat.seDeconnecter(false);
    } catch (e) {
      boutonOccupe(bt, false);
      annoncer((e && e.message) || 'Déconnexion impossible. Réessayez.', { erreur: true });
    }
  });
  return el('div', { class: 'carte' }, bt);
}

const AIDE = [
  ['Comment traiter une demande ?', 'Touchez « Traité » (le crochet) ou, sur un téléphone, glissez la demande vers la gauche. Une réponse, un rendez-vous ou une demande de paiement la traitent aussi.'],
  ['Comment changer le statut d’un client ?', 'Il suit vos gestes tout seul. Pour le corriger : « Modifier le statut », dans le dossier.'],
  ['Comment demander un paiement ?', 'Dans le dossier : « Envoyer une demande de paiement », puis le montant. Réglez d’abord vos moyens de paiement dans Paramètres.'],
  ['Le client a payé comptant ou par chèque ?', 'Dans le dossier : « Marquer comme payé », ou « Noter un paiement reçu » s’il n’y avait pas de demande.'],
  ['Comment confirmer un virement Interac ?', 'Paiements, puis « À confirmer » : touchez « Vérifier », puis confirmez le dépôt. Rien n’est marqué payé sans vous.'],
  ['Comment assigner une équipe ?', 'Dans le dossier, sous la demande : « Assigner l’équipe ». Toute la semaine est dans Employés.'],
  ['Comment envoyer l’horaire aux employés ?', 'Employés, puis Horaire : « Publier l’horaire ». Chacun le voit dans l’app « Mon horaire ».'],
  ['Comment installer l’app sur mon téléphone ?', 'Plus, puis « Installer l’app ». Sur iPhone, les notifications passent par l’app installée.'],
];

// Les espaces des guillemets et avant « ? » et « : » ne coupent jamais la ligne
const insecables = t => t.replace(/« /g, '«\u00a0').replace(/ ([»?:])/g, '\u00a0$1');

export function afficherAide(zone) {
  vider(zone,
    retourPlus('aide'),
    enteteEcran('Aide'),
    el('div', { class: 'reg reg-seul' },
      carte('Questions fréquentes', { id: 'ai-faq' }, el('dl', { class: 'aide-l' }, AIDE.map(([t, d]) => [el('dt', null, insecables(t)), el('dd', null, insecables(d))])))));
}
