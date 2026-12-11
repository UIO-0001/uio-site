// L'ancienne adresse de l'espace client (client.html) mène à la v2, la version avec Employés, comme le bouton
// « Se connecter » du site (Yacine, 11 déc.). On garde la requête et le # des anciens liens.
location.replace('/client/v2/' + location.search + location.hash);
