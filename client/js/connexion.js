// Écran de connexion : nom d'utilisateur et mot de passe (créés par l'agence), une session de 30 jours
// sur cet appareil. Le mot de passe n'est jamais gardé.
import { el, vider } from './ui.js';
import { connexion } from './session.js';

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
  vider(zone, el('div', { class: 'connexion' },
    el('div', { class: 'connexion__marque' },
      el('img', { class: 'logo-clair', src: '../assets/logo/uio-icone-clair.png', alt: '', width: '40', height: '40' }),
      el('img', { class: 'logo-sombre', src: '../assets/logo/uio-icone-sombre.png', alt: '', width: '40', height: '40' }),
      el('div', null, el('b', null, 'Agence UIO'), el('span', null, 'Espace client'))),
    el('div', { class: 'carte' }, el('h1', null, 'Connexion'), form),
    el('p', { class: 'connexion__aide' }, 'Accès perdu\u00a0: ', el('a', { href: 'mailto:info@agenceuio.ca' }, 'info@agenceuio.ca')),
    // Pas de compte sans forfait : on choisit un forfait ou on nous écrit, puis l'agence crée l'accès
    el('p', { class: 'connexion__nouveau' }, 'Pas encore client\u00a0? ',
      el('a', { href: '../#forfaits' }, 'Choisissez un forfait'), ' ou ',
      el('a', { href: '../#contact' }, 'écrivez-nous'), '\u00a0: on met tout en place.')));
  nom.focus();
}
