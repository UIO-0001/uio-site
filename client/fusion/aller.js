// L'ancienne adresse de la version fusion. Google y ramène le patron après « Connecter mon agenda » (adresse de
// retour inscrite chez Google : https://agenceuio.ca/client/fusion/). Depuis le 11 déc., l'espace client est le
// CRM v2 : on y va tout droit, en gardant ?code=…&state=… (la v2 finit la connexion) et le #.
try { localStorage.removeItem('uio-retour-google'); } catch (e) { /* stockage illisible : rien à effacer */ }
location.replace('/client/v2/' + location.search + location.hash);
