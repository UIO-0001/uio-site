// Écran de connexion : nom d'utilisateur et mot de passe (créés par l'agence), une session de 30 jours
// sur cet appareil. Le mot de passe n'est jamais gardé.
import { el, vider } from './ui.js';
import { connexion } from './session.js';
import { demarrerAurore } from './aurore.js';

export function afficherConnexion(zone, { message = '', apres }) {
  zone.hidden = false;
  document.title = 'Connexion · Espace client';
  const erreur = el('p', { class: 'erreur-champ', role: 'alert', hidden: !message }, message);
  const nom = el('input', {
    class: 'entree', id: 'cx-nom', name: 'username', type: 'text', autocomplete: 'username',
    autocapitalize: 'none', spellcheck: 'false', required: true, maxlength: '200',
  });
  const mdp = el('input', {
    class: 'entree', id: 'cx-mdp', name: 'password', type: 'password', autocomplete: 'current-password',
    required: true, maxlength: '200',
  });
  const voir = el('button', { type: 'button', class: 'bt q', 'aria-controls': 'cx-mdp', 'aria-pressed': 'false' }, 'Afficher');
  voir.addEventListener('click', () => {
    const montre = mdp.type === 'password';
    mdp.type = montre ? 'text' : 'password';
    voir.textContent = montre ? 'Masquer' : 'Afficher';
    voir.setAttribute('aria-pressed', String(montre));
  });
  const bouton = el('button', { type: 'submit', class: 'bt p plein' }, 'Se connecter');
  const form = el('form', { novalidate: true },
    el('div', { class: 'champ' }, el('label', { for: 'cx-nom' }, 'Nom d’utilisateur'), nom),
    el('div', { class: 'champ' }, el('label', { for: 'cx-mdp' }, 'Mot de passe'), el('div', { class: 'mdp' }, mdp, voir)),
    erreur,
    bouton);
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const n = nom.value.trim(), m = mdp.value;
    nom.removeAttribute('aria-invalid');
    mdp.removeAttribute('aria-invalid');
    if (!n || !m.trim()) {
      erreur.textContent = 'Écrivez votre nom d’utilisateur et votre mot de passe.';
      erreur.hidden = false;
      (n ? mdp : nom).setAttribute('aria-invalid', 'true');
      (n ? mdp : nom).focus();
      return;
    }
    bouton.disabled = true;
    bouton.classList.add('occupe');
    erreur.hidden = true;
    try {
      await connexion(n, m);
      mdp.value = '';
      apres();
    } catch (err) {
      erreur.textContent = err.message || 'Connexion impossible.';
      erreur.hidden = false;
      if (err.code === 'identifiants') { mdp.setAttribute('aria-invalid', 'true'); mdp.select(); }
    } finally {
      bouton.disabled = false;
      bouton.classList.remove('occupe');
    }
  });
  // Derrière la page : une aurore boréale aux couleurs du logo qui ondule en vagues (aurore.js), vue à travers une
  // vitre dépolie (app.css)
  const ciel = el('canvas');
  const aurore = el('div', { class: 'aurore-cx', 'aria-hidden': 'true' }, ciel);
  vider(zone, aurore, el('div', { class: 'connexion' },
    el('div', { class: 'connexion__marque' },
      el('img', { class: 'logo-clair', src: '../../assets/logo/uio-icone-clair.png', alt: '', width: '40', height: '40' }),
      el('img', { class: 'logo-sombre', src: '../../assets/logo/uio-icone-sombre.png', alt: '', width: '40', height: '40' }),
      el('div', null, el('b', null, 'Agence UIO'), el('span', null, 'Espace client'))),
    el('div', { class: 'carte' }, el('h1', null, 'Connexion'), form),
    el('p', { class: 'connexion__aide' }, 'Accès perdu\u00a0: ', el('a', { href: 'mailto:info@agenceuio.ca' }, 'info@agenceuio.ca'))));
  // Pas de compte sans forfait : « Je n'ai pas de compte » explique qu'il faut d'abord un forfait (l'agence crée l'accès).
  // Le bouton « Se connecter » du site mène ici depuis le 11 déc. : un visiteur qui n'est pas client y trouve sa réponse.
  const sansCompte = el('div', { class: 'connexion__sans', id: 'cx-sans', hidden: true },
    el('p', null, 'L’espace client vient avec nos forfaits. Choisissez le vôtre ou écrivez-nous\u00a0: on met tout en place et on vous envoie votre accès.'),
    el('div', { class: 'connexion__choix' },
      el('a', { class: 'bt p', href: '../../#forfaits' }, 'Voir les forfaits'),
      el('a', { class: 'bt', href: '../../#contact' }, 'Nous écrire')));
  const pasDeCompte = el('button', { type: 'button', class: 'connexion__pas', 'aria-expanded': 'false', 'aria-controls': 'cx-sans' }, 'Je n’ai pas de compte');
  pasDeCompte.addEventListener('click', () => {
    const ouvrir = sansCompte.hidden;
    sansCompte.hidden = !ouvrir;
    pasDeCompte.setAttribute('aria-expanded', String(ouvrir));
  });
  zone.querySelector('.connexion').append(pasDeCompte, sansCompte);
  try { demarrerAurore(ciel, 'connexion'); } catch (e) { /* un décor : la connexion marche sans lui */ }
  nom.focus();
}
