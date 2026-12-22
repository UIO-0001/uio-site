// L'état partagé de l'app (aucun secret ici : le jeton de session vit dans session.js).
export const etat = {
  demo: null,            // le module demo.js en démonstration (?demo=1 ou ?demo=agent), sinon null
  horloge: null,         // en démonstration : l'heure fictive de la démo (lundi 7 décembre 2026)
  session: null,         // { jeton, expire, nom, compte }
  compte: null,          // { client_id, entreprise, service }
  drapeaux: {},          // GET /portal/espace/accueil → drapeaux
  accueil: null,         // la dernière réponse de /portal/espace/accueil
  accueilLu: 0,          // quand elle a été lue (Date.now())
  parametres: null,      // GET /portal/espace/parametres (gardé tant que l'app est ouverte)
  centre: null,          // { t, donnees } : GET /portal/centre (visites du site), gardé 10 min
  fusion: null,          // GET /portal/espace/fusion : { agenda, mot, conversations } (version fusion)
  jourGoogle: null,      // fusion : { t, r } agenda Google d'aujourd'hui et demain (tableau de bord)
  route: { nom: 'tableau', args: [] },
  precedente: null,      // la route d'avant (lien de retour de la fiche)
  surAccueil: () => {},  // la coquille se met à jour (pastilles, onglet Agenda)
  surPerte: () => {},    // la session est terminée : retour à la connexion
  seDeconnecter: async () => {},  // posé par app.js (Paramètres → Session)
  rafraichirEcran: () => {},      // posé par app.js : l'écran courant relit le serveur (après « Annuler »)
  dansPlus: () => false,          // posé par app.js : l'écran (par son nom) s'ouvre depuis l'onglet « Plus » de la barre du bas
};

// Un déménageur a des « déménagements » et deux adresses ; un autre métier, des « travaux » et une adresse.
// Sans réponse du serveur, les mots du déménageur, comme avant.
export const demenageur = () => (etat.drapeaux || {}).demenagement !== false;

// Les écrans d'où l'on ouvre une fiche (lien de retour « ‹ Dossiers », onglet allumé)
export const NOMS_ECRANS = { tableau: 'Tableau de bord', clients: 'Dossiers', paiements: 'Paiements', employes: 'Employés', agenda: 'Agenda', rapport: 'Rapport' };

export class ErreurApi extends Error {
  constructor(message, statut = 0, code = '', donnees = null) {
    super(message);
    this.statut = statut;
    this.code = code;
    this.donnees = donnees;          // le corps de la réponse (ex. : les conflits d'un 409 « conflit »)
  }
}
