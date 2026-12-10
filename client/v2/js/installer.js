// « Installer l’app » : l’espace client sur l’écran d’accueil (manifest.webmanifest, sw.js), comme le
// bouton de l’ancien client.html. Chrome et Edge (Android, ordinateur) : leur fenêtre d’installation
// (beforeinstallprompt, gardée ici dès le chargement du module). iPhone, iPad et les autres
// navigateurs : une feuille avec les gestes à faire. Rien dans l’app installée (display-mode
// standalone), ni dans un cadre (la démo publiée), ni après l’installation (appinstalled, ou
// getInstalledRelatedApps grâce à « related_applications » du manifeste).
// Trois places : un bandeau masquable en haut du tableau de bord (téléphone et tablette seulement),
// une ligne de « Plus », et la carte « Application » des Paramètres.
import { etat } from './etat.js';
import { el, vider, icone, carte, ouvrirFeuille, annoncer, estOrdi } from './ui.js';

const CLE_MASQUE = 'uio-installer-masque';     // bandeau du tableau de bord masqué (date, en ms)
const MASQUE_JOURS = 30;

let invite = null;               // l’événement beforeinstallprompt de Chrome ou Edge, pas encore montré
let installeeAilleurs = false;   // installée sur cet appareil, mais cette page est dans le navigateur
const pieces = new Map();        // une par place : le morceau d’écran à redessiner quand l’état change

const ua = navigator.userAgent || '';
const ipad = () => /iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const surIos = () => /iPhone|iPod/.test(ua) || ipad();
const surAndroid = () => /Android/i.test(ua);
const mobile = () => surIos() || surAndroid();
const tablette = () => ipad() || (surAndroid() && !/Mobile/i.test(ua));
const appareil = () => (!mobile() ? 'cet ordinateur' : tablette() ? 'cette tablette' : 'ce téléphone');
// Espaces insécables : « », « ? » et « : » ne tombent jamais seuls au début d’une ligne
const nb = t => String(t).replace(/« /g, '«\u00a0').replace(/ (»|[?!:;])/g, '\u00a0$1');

export function dansLApp() {
  try {
    return navigator.standalone === true
      || ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'].some(m => window.matchMedia(`(display-mode: ${m})`).matches);
  } catch (e) { return false; }
}

function encadre() {
  try { return window.self !== window.top; } catch (e) { return true; }
}

// 'app' : ouverte depuis son icône ; 'installee' : installée, mais ouverte ici dans le navigateur ;
// 'invite' : le navigateur offre sa fenêtre d’installation ; 'guide' : téléphone ou tablette sans cette
// fenêtre (la feuille des gestes) ; 'ordi' : ordinateur sans cette fenêtre ; '' : rien à montrer.
export function etatInstallation() {
  if (encadre()) return '';
  if (dansLApp()) return 'app';
  if (installeeAilleurs) return 'installee';
  if (invite) return 'invite';
  return mobile() ? 'guide' : 'ordi';
}

const offerte = e => e === 'invite' || e === 'guide';

function signaler() {
  const e = etatInstallation();
  for (const p of pieces.values()) {
    if (p.noeud.isConnected) p.dessiner(p.noeud, e);
  }
}

// Le morceau d’une place suit l’état : dessiné maintenant, puis à chaque changement tant qu’il est
// dans la page (le tableau de bord se redessine souvent : seul le dernier de chaque place compte).
function suivre(place, noeud, dessiner) {
  pieces.set(place, { noeud, dessiner });
  dessiner(noeud, etatInstallation());
  return noeud;
}

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();            // notre bouton remplace la petite barre de Chrome
  invite = e;
  signaler();
});

window.addEventListener('appinstalled', () => {
  invite = null;
  installeeAilleurs = true;
  annoncer(nb('L’app est installée. Ouvrez-la depuis l’icône « Mon espace ».'));
  signaler();
});

(async () => {
  try {
    if (!navigator.getInstalledRelatedApps || encadre() || dansLApp()) return;
    const apps = await navigator.getInstalledRelatedApps();
    if (apps && apps.length) { installeeAilleurs = true; signaler(); }
  } catch (e) { /* non permis ici : on ne le saura pas */ }
})();

function masque() {
  try {
    const t = Number(localStorage.getItem(CLE_MASQUE)) || 0;
    return t > 0 && Date.now() - t < MASQUE_JOURS * 86400000;
  } catch (e) { return false; }
}

function masquer() {
  try { localStorage.setItem(CLE_MASQUE, String(Date.now())); } catch (e) { /* masqué pour cette visite */ }
}

// « Installer l’app » : la fenêtre du navigateur quand il en offre une, sinon les gestes à faire
export async function installer() {
  if (!invite) { guide(); return; }
  const e = invite;
  invite = null;                 // une fenêtre ne sert qu’une fois
  try {
    await e.prompt();
    const choix = await e.userChoice;
    if (choix && choix.outcome === 'accepted') installeeAilleurs = true;   // « appinstalled » suivra
  } catch (x) {
    guide();
  }
  signaler();
}

// ─── Les gestes à faire (iPhone, iPad, Android sans la fenêtre de Chrome) ─────
function etapes() {
  if (surIos()) {
    return [
      ['Touchez le bouton Partager ', icone('partager'), ' de Safari. Vous ne le voyez pas ? Touchez « ··· » à droite de l’adresse, puis « Partager ».'],
      ['Faites défiler, touchez « Sur l’écran d’accueil », puis « Ajouter ».'],
      ['Ouvrez « Mon espace » depuis l’écran d’accueil et connectez-vous une fois.'],
    ];
  }
  if (surAndroid()) {
    return [
      ['Ouvrez le menu du navigateur : « ⋮ » en haut à droite dans Chrome, « ≡ » en bas dans Samsung Internet.'],
      ['Touchez « Installer l’application » ou « Ajouter à l’écran d’accueil », puis confirmez.'],
      ['Ouvrez « Mon espace » depuis l’écran d’accueil.'],
    ];
  }
  return [
    ['Dans Chrome ou Edge, cliquez l’icône d’installation à droite de la barre d’adresse, puis « Installer ».'],
    ['Sur un Mac avec Safari : menu Fichier, puis « Ajouter au Dock ».'],
  ];
}

function guide() {
  ouvrirFeuille({
    titre: 'Installer l’app',
    sous: nb(mobile() ? `Une icône « Mon espace » sur l’écran d’accueil de ${appareil()}.` : 'L’espace client dans sa propre fenêtre, sur cet ordinateur.'),
    construire(corps) {
      corps.append(el('ol', { class: 'inst-etapes' }, etapes().map(morceaux => el('li', null, morceaux.map(m => (typeof m === 'string' ? nb(m) : m))))));
      if (surIos() && etat.drapeaux && etat.drapeaux.notifications) {
        corps.append(el('p', { class: 'aide-champ' }, nb('Sur iPhone et iPad, les notifications passent par l’app installée : activez-les ensuite dans Paramètres.')));
      }
    },
  });
}

// ─── Les trois places ──────────────────────────────────────────────────────
// Tableau de bord, téléphone et tablette : un bandeau, masqué 30 jours par « × ». Rien dans la page
// quand il n’a pas à paraître : il ne peut ensuite que partir (installée, masqué), jamais revenir.
export function bandeauInstallation() {
  if (!mobile() || !offerte(etatInstallation()) || masque()) return null;
  const noeud = el('section', { class: 'carte inst-bandeau', 'aria-label': 'Installer l’app' });
  return suivre('tableau', noeud, (n, e) => {
    const montrer = mobile() && offerte(e) && !masque();
    n.hidden = !montrer;
    if (!montrer) { vider(n); return; }
    if (n.firstChild) return;    // déjà dessiné : le bouton lit l’état au toucher
    const fermer = el('button', { type: 'button', class: 'bt q inst-x', 'aria-label': 'Masquer', title: 'Masquer' }, icone('annuler'));
    fermer.addEventListener('click', () => {
      masquer();
      n.hidden = true;
      vider(n);
      const ecran = document.getElementById('ecran');
      if (ecran) ecran.focus({ preventScroll: true });
      annoncer(nb(estOrdi() ? '« Installer l’app » reste dans Paramètres.' : '« Installer l’app » reste dans Plus.'), { neutre: true });
    });
    vider(n,
      el('button', { type: 'button', class: 'inst-l', on: { click: installer } },
        el('span', { class: 'inst-ic', 'aria-hidden': 'true' }, icone('installer')),
        el('span', null, el('b', null, 'Installer l’app'), el('small', null, `Sur l’écran d’accueil de ${appareil()}`))),
      fermer);
  });
}

// « Plus » : une ligne, tant que l’app n’est pas installée
export function ligneInstallation() {
  const noeud = el('button', { type: 'button', class: 'menu-l', on: { click: installer } },
    icone('installer'),
    el('div', null, el('b', null, 'Installer l’app'),
      el('span', null, mobile() ? `Sur l’écran d’accueil de ${appareil()}` : 'Dans sa propre fenêtre, sur cet ordinateur')),
    icone('chev', 'ch'));
  return suivre('plus', noeud, (n, e) => { n.hidden = !offerte(e); });
}

// Paramètres : la carte « Application » (où en est cet appareil)
export function carteInstallation() {
  if (!etatInstallation()) return null;
  const corps = el('div', { class: 'reg-l' });
  const c = carte('Application', { id: 'pr-app' }, corps);
  suivre('parametres', corps, (n, e) => {
    if (e === 'app' || e === 'installee') {
      vider(n, el('div', { class: 'ligne' }, el('div', null,
        el('b', null, 'Installée sur cet appareil'),
        el('small', null, nb(e === 'app' ? 'Vous êtes dans l’app « Mon espace ».' : 'Ouvrez-la depuis l’icône « Mon espace ».')))));
    } else if (offerte(e)) {
      vider(n, el('div', { class: 'ligne' },
        el('div', null,
          el('b', null, `Installer l’app sur ${appareil()}`),
          el('small', null, nb(mobile()
            ? 'Une icône « Mon espace » sur l’écran d’accueil : l’espace client s’ouvre d’un toucher, comme une app.'
            : 'L’espace client s’ouvre dans sa propre fenêtre, comme une app.'))),
        el('button', { type: 'button', class: 'bt', on: { click: installer } }, icone('installer'), 'Installer l’app')));
    } else {
      vider(n, el('div', { class: 'ligne' }, el('div', null,
        el('b', null, 'Sur votre téléphone'),
        el('small', null, nb('Ouvrez agenceuio.ca/client/ dans le navigateur du téléphone, puis Plus et « Installer l’app ».')))));
    }
  });
  return c;
}
