// L'ancienne adresse de la version fusion : tout est maintenant à /client/. On garde la requête
// (?code=…&state=… : Google ramène le patron ici après « Connecter mon agenda ») et le #.
// Une connexion partie de la v2 (/client/v2/) y retourne : la v2 note l'état (state) de sa demande avant d'aller
// chez Google, et seul ce même état, revenu dans l'heure, mène à la v2. Jamais une autre adresse.
var cible = '/client/';
try {
  var etat = new URLSearchParams(location.search).get('state');
  var note = JSON.parse(localStorage.getItem('uio-retour-google') || 'null');
  if (etat && note && note.app === 'v2' && note.state === etat && Date.now() - note.t < 3600000) cible = '/client/v2/';
  if (etat) localStorage.removeItem('uio-retour-google');
} catch (e) { /* stockage illisible : /client/, qui finit aussi la connexion */ }
location.replace(cible + location.search + location.hash);
