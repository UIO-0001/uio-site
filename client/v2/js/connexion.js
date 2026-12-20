// L'écran de connexion (Yacine, 19 déc. 2026, reel « la page de connexion que l'IA te donne ») : pas d'onglets, pas de
// carte, pas de phrase d'accueil ; une vraie image en haut (l'aurore aux couleurs du logo au-dessus d'un horizon,
// aurore.js) et tout le reste en bas, à portée du pouce. Les façons d'entrer sont des boutons :
// « Continuer avec Google » (si le serveur l'offre, et jamais dans l'app installée sur iPhone, où Google s'ouvrirait
// dans Safari sans revenir), « Continuer avec mon courriel » (un code à 6 chiffres envoyé au courriel du dossier) et
// « Nom d'utilisateur et mot de passe » (comme avant). « Dernière utilisée » marque celle de la dernière fois sur cet
// appareil ; « Pas encore client ? », la confidentialité et l'aide sont en bas. Les trois ouvrent la même session de
// 30 jours (session.js) ; le mot de passe et le code ne sont jamais gardés.
import { el, vider, icone } from './ui.js';
import { etat } from './etat.js';
import * as session from './session.js';
import { demarrerAurore } from './aurore.js';

const COURRIEL_RE = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
const NOMS = { google: 'Continuer avec Google', courriel: 'Continuer avec mon courriel', nom: 'Avec mon mot de passe' };

let minuteur = 0;                    // le compte à rebours de « Renvoyer le code »

// L'app installée sur l'écran d'accueil d'un iPhone : Google s'y ouvrirait dans Safari, qui ne revient pas à l'app
const iphoneInstalle = () => window.navigator.standalone === true;

function occupe(bouton, oui) {
  bouton.disabled = oui;
  bouton.classList.toggle('occupe', oui);
  if (oui) bouton.setAttribute('aria-busy', 'true'); else bouton.removeAttribute('aria-busy');
}

function erreurSur(zone, champ, texte) {
  zone.textContent = texte;
  zone.hidden = !texte;
  if (champ) {
    if (texte) champ.setAttribute('aria-invalid', 'true'); else champ.removeAttribute('aria-invalid');
  }
}

// ─── Le passage « liquide » d'une étape à l'autre ──────────────────────────
// Reel « Liquid login form animation » (Yacine, 20 déc. 2026 : « fais tous les changements… montre-moi les aperçus ») :
// une copie figée de l'étape d'avant reste par-dessus la nouvelle et s'efface derrière un bord qui ondule, souligné
// d'un liseré de lumière comme l'horizon. Le bord traverse l'étape en 0,56 s ; au milieu du trajet il se bombe selon
// deux ondes douces à phases au hasard (jamais deux fois la même forme), puis se redresse : il plie sans casser. La
// nouvelle étape est déjà là, avec le focus (le clavier du téléphone reste ouvert) ; la copie ne reçoit ni toucher ni
// lecteur d'écran. Rien de tout ça avec « Réduire les animations ».
const NS = 'http://www.w3.org/2000/svg';
const RANGEES = 48;
const DUREE_MS = 560;
const AMPLEUR = 0.16;              // le bombé du bord au milieu du trajet, en part de la largeur
const calme = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const adoucir = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function figer(etape) {
  const ancien = etape.firstElementChild;
  if (!ancien || calme() || typeof requestAnimationFrame !== 'function') return null;
  const copie = ancien.cloneNode(true);
  const champs = ancien.querySelectorAll('input'), copies = copie.querySelectorAll('input');
  champs.forEach((c, i) => { if (copies[i]) copies[i].value = c.value; });
  for (const n of copie.querySelectorAll('[id], [for], [name], [role], [aria-describedby], [aria-controls]')) {
    for (const a of ['id', 'for', 'name', 'role', 'aria-describedby', 'aria-controls']) n.removeAttribute(a);
  }
  const hauteur = ancien.getBoundingClientRect().height;
  const bord = document.createElementNS(NS, 'svg');
  bord.setAttribute('class', 'cx__liquide-bord');
  bord.setAttribute('viewBox', '0 0 100 100');
  bord.setAttribute('preserveAspectRatio', 'none');
  const chemin = document.createElementNS(NS, 'path');
  chemin.setAttribute('vector-effect', 'non-scaling-stroke');
  bord.append(chemin);
  return { noeud: el('div', { class: 'cx__liquide', 'aria-hidden': 'true', inert: true }, el('div', { class: 'cx__liquide-copie' }, copie), bord), hauteur };
}

function essuyer(etape, { noeud, hauteur }, sens) {
  const copie = noeud.firstChild, chemins = noeud.lastChild.childNodes;
  noeud.style.setProperty('height', Math.ceil(Math.max(hauteur, etape.getBoundingClientRect().height)) + 'px');
  etape.append(noeud);
  // La forme du bord : deux ondes douces (une grande, une petite) à phases au hasard, ramenées entre -1 et 1
  const a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI * 2;
  const brut = Array.from({ length: RANGEES + 1 }, (_, i) => {
    const y = i / RANGEES;
    return 0.72 * Math.sin(2 * Math.PI * 0.55 * y + a) + 0.28 * Math.sin(2 * Math.PI * 1.3 * y + b);
  });
  const max = Math.max(...brut.map(Math.abs)) || 1;
  const vague = brut.map(v => v / max);
  const debut = performance.now();
  function image(t) {
    if (!noeud.isConnected) return;
    const p = Math.min(1, Math.max(0, (t - debut) / DUREE_MS));
    const avance = adoucir(p), bombe = AMPLEUR * Math.sin(Math.PI * p);
    const bord = vague.map((v, i) => [((sens > 0 ? 1 - avance : avance) + bombe * v) * 100, (i / RANGEES) * 100]);
    const cote = sens > 0 ? 0 : 100;
    const points = [`${cote}% 0%`, ...bord.map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`), `${cote}% 100%`];
    copie.style.setProperty('clip-path', `polygon(${points.join(', ')})`);
    const d = 'M' + bord.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' L');
    for (const c of chemins) c.setAttribute('d', d);
    if (p < 1) requestAnimationFrame(image);
    else noeud.remove();
  }
  requestAnimationFrame(image);
}

// La marque flotte entre l'horizon et l'étape : quand la nouvelle étape est plus haute ou plus basse, elle glisse à sa
// place pendant le passage au lieu d'y sauter d'un coup.
function glisser(marque, avant) {
  if (!marque || avant == null || typeof marque.animate !== 'function') return;
  const ecart = avant - marque.getBoundingClientRect().top;
  if (Math.abs(ecart) < 1) return;
  marque.animate([{ transform: `translateY(${ecart.toFixed(1)}px)` }, { transform: 'none' }],
    { duration: DUREE_MS, easing: 'cubic-bezier(.65, 0, .35, 1)' });
}

export function afficherConnexion(zone, { message = '', apres, retourGoogle = null }) {
  clearInterval(minuteur);
  zone.hidden = false;
  zone.setAttribute('role', 'main');                // le repère principal tant que l'écran de connexion est affiché (#ecran est caché)
  document.title = 'Connexion · Espace client';
  let methodes = session.methodesConnues() || { courriel: true, google: false };
  let courante = '';
  let interagi = false;

  const etape = el('div', { class: 'cx__etape' });
  const ciel = el('canvas');
  vider(zone,
    el('div', { class: 'cx__haut', 'aria-hidden': 'true' }, ciel),
    el('div', { class: 'cx__bas' },
      el('div', { class: 'cx__col' },
        el('h1', { class: 'cx__marque' },
          el('img', { class: 'logo-clair', src: '../../assets/logo/uio-icone-clair.png', alt: 'Agence UIO', width: '44', height: '44' }),
          el('img', { class: 'logo-sombre', src: '../../assets/logo/uio-icone-sombre.png', alt: 'Agence UIO', width: '44', height: '44' }),
          el('span', null, 'Espace client')),
        etape,
        el('nav', { class: 'cx__pied', 'aria-label': 'Liens utiles' },
          el('a', { href: '../../#forfaits' }, 'Pas encore client\u00a0?'),
          el('a', { href: '../../confidentialite.html' }, 'Confidentialité'),
          el('a', { href: 'mailto:info@agenceuio.ca' }, 'Aide')))));
  zone.addEventListener('pointerdown', () => { interagi = true; }, { once: true });
  zone.addEventListener('keydown', () => { interagi = true; }, { once: true });

  function fini() {
    clearInterval(minuteur);
    window.removeEventListener('storage', surStockage);
    document.removeEventListener('visibilitychange', dejaEntre);
    apres();
  }

  // sens : 1 = on avance (la nouvelle étape arrive de la droite), -1 = « Retour »
  function aller(nom, options = {}, sens = 1) {
    clearInterval(minuteur);
    const voile = courante ? figer(etape) : null;
    const marque = voile ? zone.querySelector('.cx__marque') : null;
    const avant = marque ? marque.getBoundingClientRect().top : null;
    courante = nom;
    const { noeud, focus } = ETAPES[nom](options);
    // La nouvelle étape entre avant que l'ancienne parte : le focus passe d'un champ à l'autre sans fermer le clavier
    const anciens = Array.from(etape.childNodes);
    etape.append(noeud);
    etape.parentNode.dataset.etape = nom;
    if (focus) focus.focus({ preventScroll: nom === 'choix' });
    for (const n of anciens) n.remove();
    if (voile) { essuyer(etape, voile, sens); glisser(marque, avant); }
  }

  // Un bouton « ‹ Retour » en haut de chaque étape ; il remet le focus sur le bouton d'où l'on vient
  function retour(vers = 'choix', options = {}) {
    return el('button', { type: 'button', class: 'cx__retour', on: { click: () => aller(vers, options, -1) } }, icone('retour'), 'Retour');
  }

  // ─── 1. Les façons d'entrer ──────────────────────────────────────────────
  function choix({ erreur = '', avis = '', depuis = '' } = {}) {
    const google = methodes.google && !iphoneInstalle();
    const derniere = session.derniere();
    const liste = el('div', { class: 'cx__boutons' });
    let cible = null;
    function bouton(facon, classe, action, ...avant) {
      const b = el('button', { type: 'button', class: 'cx-bt ' + classe, dataset: { facon } }, ...avant, el('span', null, NOMS[facon]));
      b.addEventListener('click', () => action(b));
      const badge = facon === derniere ? el('span', { class: 'cx-badge', id: 'cx-derniere' }, 'Dernière utilisée') : null;
      if (badge) b.setAttribute('aria-describedby', 'cx-derniere');
      if (facon === depuis) cible = b;
      liste.append(el('div', { class: 'cx-choix' }, b, badge));
    }
    if (google) bouton('google', 'cx-bt--google', partirGoogle, icone('google', 'cx-g'));
    bouton('courriel', google ? 'cx-bt--doux' : 'cx-bt--fort', () => aller('courriel'));
    bouton('nom', 'cx-bt--doux', () => aller('nom'));
    return {
      noeud: el('div', { class: 'cx__groupe' },
        avis ? el('p', { class: 'cx__avis', role: 'status' }, avis) : null,
        erreur ? el('p', { class: 'cx__erreur', role: 'alert' }, erreur) : null,
        liste),
      focus: cible,
    };
  }

  async function partirGoogle(b) {
    occupe(b, true);
    try {
      await session.partirChezGoogle();         // la page part chez Google
    } catch (x) {
      occupe(b, false);
      if (x.code === 'non_configure') methodes = { ...methodes, google: false };
      aller('choix', { erreur: x.message || 'La connexion avec Google n’a pas fonctionné. Utilisez votre courriel.', depuis: methodes.google ? 'google' : 'courriel' });
    }
  }

  // ─── 2. Le courriel ──────────────────────────────────────────────────────
  function courriel({ valeur = session.dernierCourriel(), erreur = '' } = {}) {
    const champ = el('input', {
      class: 'entree cx-entree', id: 'cx-courriel', name: 'email', type: 'email', inputmode: 'email', autocomplete: 'email',
      autocapitalize: 'none', spellcheck: 'false', required: true, maxlength: '254', 'aria-describedby': 'cx-courriel-aide',
    });
    champ.value = valeur;
    const err = el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
    const bouton = el('button', { type: 'submit', class: 'cx-bt cx-bt--fort' }, 'Recevoir un code');
    const form = el('form', { class: 'cx__form', novalidate: true },
      retour('choix', { depuis: 'courriel' }),
      el('div', { class: 'champ' },
        el('label', { for: 'cx-courriel' }, 'Votre courriel'),
        champ,
        el('small', { id: 'cx-courriel-aide' }, 'Celui de votre dossier chez Agence UIO. Vous recevrez un code à 6 chiffres.')),
      err,
      bouton);
    erreurSur(err, champ, erreur);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const adresse = champ.value.trim();
      if (!COURRIEL_RE.test(adresse)) {
        erreurSur(err, champ, 'Écrivez votre courriel au complet (ex.\u00a0: marc@exemple.ca).');
        champ.focus();
        return;
      }
      erreurSur(err, champ, '');
      occupe(bouton, true);
      try {
        const r = await session.demanderCode(adresse);
        aller('code', { adresse, attente: Number(r.renvoyer_dans) || 60 });
      } catch (x) {
        occupe(bouton, false);
        // Un code est parti il y a moins d'une minute à cette adresse : il est encore bon, on va le taper
        if (x.code === 'attendre') { aller('code', { adresse, attente: Number(x.donnees && x.donnees.renvoyer_dans) || 60 }); return; }
        erreurSur(err, champ, x.message || 'Envoi impossible. Réessayez dans un moment.');
        champ.focus();
      }
    });
    return { noeud: form, focus: champ };
  }

  // ─── 3. Le code reçu ─────────────────────────────────────────────────────
  function code({ adresse, attente = 60, erreur = '' }) {
    const champ = el('input', {
      class: 'entree cx-entree cx-code', id: 'cx-code', name: 'code', type: 'text', inputmode: 'numeric',
      autocomplete: 'one-time-code', pattern: '[0-9 ]*', maxlength: '7', required: true, 'aria-describedby': 'cx-code-aide',
    });
    const err = el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
    const bouton = el('button', { type: 'submit', class: 'cx-bt cx-bt--fort' }, 'Entrer');
    const renvoyer = el('button', { type: 'button', class: 'cx__lien' });
    let envoi = false;
    let reste = attente;
    function compter() {
      renvoyer.disabled = reste > 0;
      renvoyer.textContent = reste > 0 ? `Renvoyer le code (${reste}\u00a0s)` : 'Renvoyer le code';
    }
    function lancer(secondes) {
      clearInterval(minuteur);
      reste = Math.max(0, Math.round(secondes));
      compter();
      minuteur = setInterval(() => {
        if (!renvoyer.isConnected) { clearInterval(minuteur); return; }
        reste -= 1;
        compter();
        if (reste <= 0) clearInterval(minuteur);
      }, 1000);
    }
    lancer(attente);
    renvoyer.addEventListener('click', async () => {
      occupe(renvoyer, true);
      try {
        const r = await session.demanderCode(adresse, true);
        erreurSur(err, champ, '');
        champ.value = '';
        annonce.textContent = 'Nouveau code envoyé.';
        lancer(Number(r.renvoyer_dans) || 60);
      } catch (x) {
        erreurSur(err, null, x.message || 'Envoi impossible. Réessayez dans un moment.');
        lancer(Number(x.donnees && x.donnees.renvoyer_dans) || 0);
      } finally {
        renvoyer.classList.remove('occupe');
        renvoyer.removeAttribute('aria-busy');
        compter();
      }
      champ.focus();
    });
    const annonce = el('p', { class: 'sr', role: 'status' });
    const form = el('form', { class: 'cx__form', novalidate: true },
      retour('courriel', { valeur: adresse }),
      el('p', { class: 'cx__texte' }, 'Code envoyé à ', el('b', null, adresse), '.'),
      el('div', { class: 'champ' },
        el('label', { for: 'cx-code' }, 'Code à 6 chiffres'),
        champ,
        el('small', { id: 'cx-code-aide' }, 'Rien reçu\u00a0? Regardez dans les courriels indésirables, ou vérifiez que c’est le courriel de votre dossier.')),
      err,
      bouton,
      el('div', { class: 'cx__liens' }, renvoyer),
      annonce);
    erreurSur(err, champ, erreur);

    async function essayer() {
      if (envoi) return;
      const chiffres = champ.value.replace(/\D/g, '');
      if (chiffres.length !== 6) {
        erreurSur(err, champ, 'Le code a 6 chiffres.');
        champ.focus();
        return;
      }
      envoi = true;
      erreurSur(err, champ, '');
      occupe(bouton, true);
      try {
        await session.entrerAvecCode(adresse, chiffres);
        fini();
      } catch (x) {
        occupe(bouton, false);
        erreurSur(err, champ, x.message || 'Connexion impossible. Réessayez.');
        if (x.code === 'code_expire' && !renvoyer.disabled) renvoyer.focus();
        else champ.select();
      } finally {
        envoi = false;
      }
    }
    form.addEventListener('submit', e => { e.preventDefault(); essayer(); });
    // Le 6e chiffre tapé ou collé (ou proposé par le téléphone au-dessus du clavier) : on entre tout de suite
    champ.addEventListener('input', () => {
      if (champ.getAttribute('aria-invalid')) erreurSur(err, champ, '');
      if (champ.value.replace(/\D/g, '').length === 6) essayer();
    });
    return { noeud: form, focus: champ };
  }

  // ─── 4. Le nom d'utilisateur et le mot de passe (comme avant) ─────────────
  function nom() {
    const champNom = el('input', {
      class: 'entree cx-entree', id: 'cx-nom', name: 'username', type: 'text', autocomplete: 'username',
      autocapitalize: 'none', spellcheck: 'false', required: true, maxlength: '200',
    });
    const mdp = el('input', {
      class: 'entree cx-entree', id: 'cx-mdp', name: 'password', type: 'password', autocomplete: 'current-password',
      required: true, maxlength: '200',
    });
    const voir = el('button', { type: 'button', class: 'bt q', 'aria-controls': 'cx-mdp', 'aria-pressed': 'false' }, 'Afficher');
    voir.addEventListener('click', () => {
      const montre = mdp.type === 'password';
      mdp.type = montre ? 'text' : 'password';
      voir.textContent = montre ? 'Masquer' : 'Afficher';
      voir.setAttribute('aria-pressed', String(montre));
    });
    const err = el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
    const bouton = el('button', { type: 'submit', class: 'cx-bt cx-bt--fort' }, 'Se connecter');
    const form = el('form', { class: 'cx__form', novalidate: true },
      retour('choix', { depuis: 'nom' }),
      el('div', { class: 'champ' }, el('label', { for: 'cx-nom' }, 'Nom d’utilisateur'), champNom),
      el('div', { class: 'champ' }, el('label', { for: 'cx-mdp' }, 'Mot de passe'), el('div', { class: 'mdp' }, mdp, voir)),
      err,
      bouton,
      el('div', { class: 'cx__liens' },
        el('button', { type: 'button', class: 'cx__lien', on: { click: () => aller('courriel') } }, 'Mot de passe oublié\u00a0? Recevoir un code par courriel')));
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const n = champNom.value.trim(), m = mdp.value;
      champNom.removeAttribute('aria-invalid');
      mdp.removeAttribute('aria-invalid');
      if (!n || !m.trim()) {
        erreurSur(err, n ? mdp : champNom, 'Écrivez votre nom d’utilisateur et votre mot de passe.');
        (n ? mdp : champNom).focus();
        return;
      }
      occupe(bouton, true);
      erreurSur(err, null, '');
      try {
        await session.connexion(n, m);
        mdp.value = '';
        fini();
      } catch (x) {
        occupe(bouton, false);
        erreurSur(err, null, x.message || 'Connexion impossible.');
        if (x.code === 'identifiants') { mdp.setAttribute('aria-invalid', 'true'); mdp.select(); }
      }
    });
    return { noeud: form, focus: champNom };
  }

  // ─── Retour de Google (après « Continuer avec Google ») ───────────────────
  function google(retourDeGoogle) {
    session.finirAvecGoogle(retourDeGoogle).then(fini, x => {
      aller('choix', { erreur: x.message || 'La connexion avec Google n’a pas fonctionné. Utilisez votre courriel.', depuis: 'courriel' }, -1);
    });
    return { noeud: el('p', { class: 'cx__attente', role: 'status' }, el('span', { class: 'cx__roue', 'aria-hidden': 'true' }), 'Connexion avec Google…') };
  }

  const ETAPES = { choix, courriel, code, nom, google };

  // Revenu de chez Google avec le bouton Précédent (page gardée en mémoire) : les boutons ne tournent plus
  window.addEventListener('pageshow', e => { if (e.persisted && zone.isConnected && !zone.hidden && courante === 'choix') aller('choix'); });
  // Entré dans un autre onglet ou fenêtre (ex. : l'app installée sur Android finit Google dans Chrome) : on entre ici aussi
  function dejaEntre() {
    if (!zone.isConnected || zone.hidden || document.hidden) return;
    const s = session.lire();
    if (!s) return;
    etat.session = s;
    etat.compte = s.compte || null;
    fini();
  }
  function surStockage(e) { if (e.key === session.CLE) dejaEntre(); }
  window.addEventListener('storage', surStockage);
  document.addEventListener('visibilitychange', dejaEntre);

  if (retourGoogle) aller('google', retourGoogle);
  else aller('choix', { avis: message });

  // Les façons offertes par le serveur (Google) : celles de la dernière fois sont déjà affichées ; un changement
  // ne redessine les boutons que si personne n'y a encore touché (rien ne bouge sous le doigt).
  session.methodes().then(m => {
    if (!m || !zone.isConnected || zone.hidden) return;
    const avant = methodes.google;
    methodes = m;
    if (m.google !== avant && courante === 'choix' && !interagi) aller('choix', { avis: message });
  });

  try { demarrerAurore(ciel, 'horizon'); } catch (e) { /* un décor : la connexion marche sans lui */ }
}
