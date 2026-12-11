// « Plus » (téléphone) : le compte, Rapport mensuel, Paramètres, Aide, « Installer l’app » (installer.js,
// tant que l’app n’est pas installée), « Se déconnecter ». « Aide » : les gestes de l'app
// en quelques lignes, et l'adresse de l'agence.
import { etat } from './etat.js';
import { el, vider, icone, carte, enteteEcran, initiales, enCarre, confirmer, boutonOccupe, annoncer } from './ui.js';
import { ligneInstallation } from './installer.js';

export function afficher(zone) {
  const compte = etat.compte || {};
  const service = compte.service || null;
  const entrees = [
    document.querySelector('#onglets a[data-nav="employes"]') ? null : ['#employes', 'employes', 'Employés', 'Horaire, équipe, congés, paie', '#21A3BC'],
    document.querySelector('#onglets a[data-nav="agenda"]') || !document.querySelector('#cote a[data-nav="agenda"]') ? null : ['#agenda', 'agenda', 'Agenda', 'Rendez-vous, et connexion de votre agenda Google', '#F2453D'],
    ['#rapport', 'rapport', 'Rapport', 'Mois, site et chatbot : demandes, travaux, paiements, visites', '#5E5CE6'],
    ['#parametres', 'reglages', 'Paramètres', 'Paiements, résumé du soir, notifications, apparence', '#8E8E93'],
    ['#aide', 'aide', 'Aide', 'Les gestes de l’app, nous joindre', '#0A7AFF'],
  ];
  vider(zone,
    enteteEcran('Plus'),
    el('div', { class: 'pile' },
      el('div', { class: 'carte compte-carte' },
        el('div', { class: 'compte' },
          el('i', { 'aria-hidden': 'true' }, initiales(compte.entreprise || '')),
          el('div', null, el('b', null, compte.entreprise || 'Votre entreprise'),
            el('span', null, service && service.forfait ? `Forfait ${service.forfait}` : 'Espace client')))),
      el('nav', { class: 'carte', 'aria-label': 'Plus' }, entrees.filter(Boolean).map(([href, ic, titre, sous, teinte]) => enCarre(el('a', { class: 'menu-l', href },
        icone(ic), el('div', null, el('b', null, titre), el('span', null, sous)), icone('chev', 'ch')), teinte)),
        enCarre(ligneInstallation(), '#28B54C')),
      carteSortie()));
}

// « Se déconnecter », seul en rouge au bas de l'écran, comme dans les Réglages de l'iPhone (l'ordinateur
// a le menu de la carte du compte, compte.js). Une confirmation d'abord : sur un téléphone, un doigt glisse.
function carteSortie() {
  const bt = el('button', { type: 'button', class: 'menu-l menu-sortir' }, 'Se déconnecter');
  bt.addEventListener('click', async () => {
    const oui = await confirmer({ titre: 'Se déconnecter', texte: 'Pour revenir : votre nom d’utilisateur et votre mot de passe.', oui: 'Se déconnecter', danger: true });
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
  ['Demandes à traiter', 'Une demande quitte la liste avec « Traité », une réponse par texto, un rendez-vous ou une demande de paiement. « Appeler » note l’heure de l’appel ; la demande reste dans la liste jusqu’à la suite.'],
  ['Statut d’un client', 'Calculé automatiquement : demande reçue, soumission envoyée, travaux acceptés (rendez-vous ou demande de paiement), refusée après 30 jours sans réponse. « Modifier le statut » corrige au besoin.'],
  ['Demande de paiement', 'Le montant, puis « Envoyer ». Il faut d’abord un moyen de paiement : votre courriel Interac dans Paramètres › Paiements. Le client paie par carte ou par virement Interac, avec la référence du message. Les relances partent automatiquement à 10 h quand le commerce a son numéro de textos.'],
  ['Virement Interac', 'Un avis de virement transféré à l’adresse des Paramètres arrive dans « À confirmer ». Rien n’est marqué payé sans « Confirmer ».'],
  ['Comptant ou chèque', 'Sur la fiche du client : « Marquer comme payé », puis le moyen.'],
  ['Rendez-vous', 'Sur la fiche d’un client, « Rendez-vous » : le jour, l’heure et la durée. La rencontre s’ajoute à votre agenda Google et se voit dans Agenda, avec ceux de l’agent répondeur.'],
  ['Employés', 'Horaire : touchez une case pour ajouter un quart, puis « Publier l’horaire ». Chaque employé voit ses quarts dans l’app « Mon horaire » (invitation envoyée depuis Équipe) et les confirme. Touchez un jour pour voir qui est libre et vérifier si un travail est possible. Congés : l’employé demande congé en touchant un de ses quarts, ou pour plusieurs jours ; vous voyez le quart touché avant d’accepter ou de refuser. Paie : heures et paie brute estimée, à exporter pour le comptable.'],
  ['Barre de gauche', 'Sur ordinateur, glissez un onglet pour changer sa place (au clavier : Alt et flèche haut ou bas). Paramètres › Apparence rétablit l’ordre d’origine.'],
  ['Exporter', 'Dossiers, puis « Exporter (Excel) » : la liste du filtre choisi, prête pour Excel.'],
  ['L’app sur le téléphone', 'Plus, puis « Installer l’app » : une icône « Mon espace » sur l’écran d’accueil. Sur iPhone, les notifications passent par l’app installée.'],
];

export function afficherAide(zone) {
  vider(zone,
    enteteEcran('Aide'),
    el('div', { class: 'reg' },
      carte('Les gestes de l’app', { id: 'ai-gestes' }, el('dl', { class: 'aide-l' }, AIDE.map(([t, d]) => [el('dt', null, t), el('dd', null, d)]))),
      carte('Nous joindre', { id: 'ai-joindre' }, el('div', { class: 'reg-l' },
        el('div', { class: 'ligne' },
          el('div', null, el('b', null, 'Agence UIO'), el('small', null, 'Soutien de l’espace client')),
          el('a', { class: 'bt', href: 'mailto:info@agenceuio.ca' }, icone('courriel'), 'info@agenceuio.ca'))))));
}
