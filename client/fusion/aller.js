// L'ancienne adresse de la version fusion : tout est maintenant à /client/. On garde la requête
// (?code=…&state=… : Google ramène le patron ici après « Connecter mon agenda ») et le #.
location.replace('/client/' + location.search + location.hash);
