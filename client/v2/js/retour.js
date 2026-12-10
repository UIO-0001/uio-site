// Retour au toucher (v2) : quand une action réussit, un crochet qui se dessine, un petit « cling » et une
// vibration courte ; quand elle échoue, une secousse et une vibration plus sèche. Rien d'autre ne sonne.
// - Son synthétisé (Web Audio, aucun fichier) ; réglage « Sons » de l'appareil (Paramètres, Profil) ;
//   sur iPhone, la session audio « ambient » respecte le bouton silencieux.
// - Vibration : l'API Vibration (Android) ; sur iPhone, un interrupteur caché touché par le code donne le petit
//   choc du système (iOS 17.4 à 26.4 ; Apple l'a fermé en 26.5 : rien ne se passe, le son et le crochet restent).
// - Aucun import : ui.js l'importe, et rien ici ne dépend de l'écran.
const CLE = 'uio-sons';
const NS = 'http://www.w3.org/2000/svg';
let ctx = null;
let sortie = null;

export function sonsActifs() {
  try { return localStorage.getItem(CLE) !== '0'; } catch (e) { return true; }
}

export function reglerSons(oui) {
  try { localStorage.setItem(CLE, oui ? '1' : '0'); } catch (e) { /* stockage plein ou bloqué */ }
  if (oui) { reveiller(); son('cling'); }
}

function contexte() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  } catch (e) { /* ancien Safari */ }
  try {
    ctx = new AC();
    // Un filtre doux et une compression légère : le son reste rond, jamais criard, même fort.
    const filtre = ctx.createBiquadFilter();
    filtre.type = 'lowpass';
    filtre.frequency.value = 5200;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    filtre.connect(comp).connect(ctx.destination);
    sortie = filtre;
  } catch (e) {
    ctx = null;
  }
  return ctx;
}

function reveiller() {
  if (!sonsActifs()) return;
  const c = contexte();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

// iOS ne joue un son qu'après un geste : le premier toucher réveille le moteur, pour les « cling » qui
// arrivent après la réponse du serveur. Les cases et interrupteurs donnent aussi un petit choc.
let pret = false;
export function preparer() {
  if (pret) return;
  pret = true;
  window.addEventListener('pointerdown', reveiller, { capture: true, passive: true });
  window.addEventListener('keydown', reveiller, { capture: true, passive: true });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t && t.matches && t.matches('input[type="checkbox"], input[type="radio"]')) vibrer('tic');
  }, { capture: true });
}

function note(c, t, freq, volume, duree) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(volume, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
  o.connect(g);
  g.connect(sortie);
  o.start(t);
  o.stop(t + duree + 0.03);
}

// « cling » : deux petites cloches (mi puis si, une quinte plus haut), chacune avec un partiel inharmonique
// très bas, comme un verre touché par une cuillère. « tic » : un clic sourd de 30 ms.
export function son(sorte = 'cling') {
  if (!sonsActifs() || document.hidden) return;
  const c = contexte();
  if (!c || c.state !== 'running') return;          // jamais en retard : un son décalé serait pire
  const t = c.currentTime + 0.005;
  if (sorte === 'tic') {
    note(c, t, 1600, 0.035, 0.03);
    return;
  }
  note(c, t, 1318.5, 0.075, 0.32);
  note(c, t, 1318.5 * 2.76, 0.012, 0.12);
  note(c, t + 0.075, 1975.5, 0.065, 0.55);
  note(c, t + 0.075, 1975.5 * 2.76, 0.009, 0.16);
}

const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function chocIos() {
  try {
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.hidden = true;
    const entree = document.createElement('input');
    entree.type = 'checkbox';
    entree.setAttribute('switch', '');
    entree.tabIndex = -1;
    label.append(entree);
    document.head.append(label);
    label.click();
    label.remove();
  } catch (e) { /* rien : la vibration est un plus */ }
}

export function vibrer(sorte = 'succes') {
  if (typeof navigator.vibrate === 'function' && !IOS) {
    try { navigator.vibrate(sorte === 'succes' ? [12, 60, 18] : sorte === 'erreur' ? [24, 50, 24, 50, 24] : 8); } catch (e) { /* refusé */ }
    return;
  }
  if (!IOS) return;
  chocIos();
  if (sorte === 'succes') setTimeout(chocIos, 110);
  else if (sorte === 'erreur') { setTimeout(chocIos, 90); setTimeout(chocIos, 180); }
}

export function succes({ silencieux = false } = {}) {
  if (!silencieux) son('cling');
  vibrer('succes');
}

export function echec() {
  vibrer('erreur');
}

// Le crochet qui se dessine (cercle qui éclot, trait qui se trace). Classe « crochet » dans app.css.
export function crochet(classe = '') {
  const rond = document.createElement('span');
  rond.className = 'crochet' + (classe ? ' ' + classe : '');
  rond.setAttribute('aria-hidden', 'true');
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('focusable', 'false');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', 'M6.2 12.6l3.9 3.9 7.7-8.4');
  p.setAttribute('pathLength', '1');
  s.append(p);
  rond.append(s);
  return rond;
}

// Un bouton qui a réussi : son contenu devient « ✓ libellé » en vert pendant un instant, puis revient.
// Rend une promesse résolue après l'animation (pour fermer une feuille juste après).
export function reussir(bouton, libelle = '', { duree = 1400, son: avecSon = true } = {}) {
  succes({ silencieux: !avecSon });
  if (!bouton || !bouton.isConnected) return Promise.resolve();
  const avant = Array.from(bouton.childNodes);
  const largeur = bouton.getBoundingClientRect().width;
  if (largeur) bouton.style.setProperty('min-width', Math.round(largeur) + 'px');
  bouton.classList.add('reussi');
  bouton.replaceChildren(crochet('petit'), document.createTextNode(libelle || 'Fait'));
  return new Promise(resolve => {
    setTimeout(resolve, 520);
    setTimeout(() => {
      if (!bouton.isConnected) return;
      bouton.classList.remove('reussi');
      bouton.style.removeProperty('min-width');
      bouton.replaceChildren(...avant);
    }, duree);
  });
}

// Un champ ou un bloc refusé : une secousse brève (pas pour les lecteurs d'écran : le message suffit).
export function secouer(n) {
  echec();
  if (!n) return;
  n.classList.remove('secoue');
  void n.offsetWidth;
  n.classList.add('secoue');
  setTimeout(() => n.classList.remove('secoue'), 500);
}
