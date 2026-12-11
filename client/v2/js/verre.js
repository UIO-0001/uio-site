// Verre liquide (Yacine, 11 déc. : « quand tu bouges de déménagement à horaire à équipe, ça bouge d'une façon
// satisfaisante », « même sous version téléphone… tableau de bord, dossier, paiement, employé »).
// Une pastille de verre est posée sous le choix de chaque groupe d'onglets : la barre du bas du téléphone, la barre
// de gauche de l'ordinateur et les contrôles segmentés (Déménagements / Horaire / Équipe, Paiements, Rapport,
// filtres de Dossiers et période de la paie à l'ordinateur, choix dans les fiches). Quand le choix change, elle
// glisse sur deux ressorts : le bord de devant part plus vite que celui de derrière, donc la goutte s'étire et
// s'amincit en route, puis se pose avec un petit rebond. Au doigt ou à la souris, on peut aussi la prendre et la
// glisser d'un onglet à l'autre (barre du bas et contrôles segmentés) : elle grossit sous le doigt, comme dans iOS 26,
// et choisit l'onglet où on la lâche.
// Rien ne change pour le clavier ni le lecteur d'écran : liens et boutons gardent aria-current et aria-pressed, la
// pastille est décorative (aria-hidden). « Réduire les animations » : elle saute sans glisser. Sans ce module, les
// onglets gardent leur fond habituel (la classe a-verre n'est jamais posée).
import { vibrer } from './retour.js';

const HOTES = '#onglets, #cote .nav, .puces[role="group"], .seg';
const MES_CLASSES = new Set(['a-verre', 'glissable', 'tient']);
const MOUVEMENT_REDUIT = window.matchMedia('(prefers-reduced-motion: reduce)');

// [raideur, amortissement] du bord de devant (tete) et de derrière (queue) ; gonfle : la goutte grossit un peu en
// voyageant ; ecrase : elle s'amincit quand elle s'étire ; leve : sa taille quand on la tient.
const REGLAGES = {
  doux: { tete: [300, 30], queue: [190, 27], gonfle: 0.03, ecrase: 0.2, leve: 1.08 },
  elastique: { tete: [430, 26], queue: [210, 24], gonfle: 0.06, ecrase: 0.32, leve: 1.12 },
  liquide: { tete: [560, 22], queue: [180, 20], gonfle: 0.09, ecrase: 0.45, leve: 1.16 },
};
const RESSORT_LEVE = [520, 30];
const RESSORT_DOIGT = [900, 48];   // la pastille suit le doigt de près, sans traîner
const FRAIS = 1200;                // ms : un groupe redessiné garde l'élan de celui qu'il remplace
const DEPART = 6;                  // px avant qu'un appui devienne un glissement

const reglage = () => REGLAGES[document.documentElement.dataset.verre] || REGLAGES.elastique;

const etats = new Map();           // clé du groupe → état de sa pastille (survit quand l'écran est redessiné)
const parHote = new WeakMap();     // groupe → état
const enMouvement = new Set();
let observateur = null;
let tailles = null;
let image = 0;
let avant = 0;

// ─── Les groupes ─────────────────────────────────────────────────────────
function elements(hote) {
  return [...hote.children].filter(e => !e.classList.contains('verre-pastille') && e.matches('a, button, label'));
}

const visible = e => e.offsetParent !== null || e.getClientRects().length > 0;

function actif(hote) {
  const ls = elements(hote).filter(visible);
  if (hote.matches('.seg')) return ls.find(l => l.querySelector('input:checked')) || null;
  if (hote.id === 'onglets' || hote.matches('.nav')) return ls.find(a => a.getAttribute('aria-current') === 'page') || null;
  return ls.find(b => b.getAttribute('aria-pressed') === 'true') || ls.find(b => b.classList.contains('parent')) || null;
}

// Une piste de verre : la barre du bas, la barre de gauche, un contrôle segmenté (app.css : --verre-piste)
const enPiste = hote => visible(hote) && getComputedStyle(hote).getPropertyValue('--verre-piste').trim() === '1';
const vertical = hote => hote.matches('#cote .nav');

function cleDe(hote) {
  if (hote.id === 'onglets') return 'onglets';
  if (hote.closest('#cote')) return 'cote:' + (hote.classList.contains('nav-principale') ? 'haut' : 'bas');
  if (hote.matches('.seg')) {
    const i = hote.querySelector('input[name]');
    return 'seg:' + (i ? i.name : '');
  }
  const ecran = (location.hash || '').replace(/^#/, '').split('/')[0] || 'tableau';
  const classes = [...hote.classList].filter(c => !MES_CLASSES.has(c)).sort().join('.');
  return `g:${ecran}:${hote.getAttribute('aria-label') || ''}:${classes}`;
}

// La boîte d'un élément dans son groupe (positions de mise en page : un bouton enfoncé, réduit à 97 %, ne compte pas)
function boite(e) {
  return [e.offsetLeft, e.offsetLeft + e.offsetWidth, e.offsetTop, e.offsetTop + e.offsetHeight];
}

// ─── Attacher, viser ─────────────────────────────────────────────────────
function attacher(hote, vue) {
  let e = parHote.get(hote);
  if (!e) {
    const cle = cleDe(hote);
    const ancien = etats.get(cle);
    const fraisEtAilleurs = ancien && ancien.hote !== hote && !ancien.hote.isConnected && performance.now() - ancien.vu < FRAIS;
    e = fraisEtAilleurs ? ancien : {
      cle, x: new Float64Array(4), v: new Float64Array(4), c: new Float64Array(4), p: [[0, 0], [0, 0], [0, 0], [0, 0]],
      lev: 0, vlev: 0, clev: 0, l0: 0, h0: 0, place: false, vu: 0, actif: null,
    };
    e.hote = hote;
    e.axe = vertical(hote) ? 'y' : 'x';
    e.pastille = null;
    parHote.set(hote, e);
    etats.set(cle, e);
    if (tailles) tailles.observe(hote);
  }
  hote.classList.add('a-verre');
  if (!e.pastille || e.pastille.parentNode !== hote) {
    e.pastille = document.createElement('span');
    e.pastille.className = 'verre-pastille' + (vue ? ' vue' : '');   // déjà visible : aucun fondu au premier dessin
    e.pastille.setAttribute('aria-hidden', 'true');
    hote.prepend(e.pastille);
  }
  return e;
}

function detacher(hote) {
  const e = parHote.get(hote);
  hote.classList.remove('a-verre', 'glissable', 'tient');
  if (e && e.pastille) e.pastille.remove();
  if (e) { e.pastille = null; enMouvement.delete(e); }
}

function regler(e, cible, immediat) {
  const r = reglage();
  const [g, d, h, b] = cible;
  if (immediat || !e.place || MOUVEMENT_REDUIT.matches) {
    e.x.set(cible); e.v.fill(0); e.c.set(cible);
    e.l0 = d - g; e.h0 = b - h; e.place = true;
    dessiner(e);
    return;
  }
  if (cible.every((n, i) => Math.abs(n - e.c[i]) < 0.5)) { bouger(e); return; }
  e.l0 = e.x[1] - e.x[0]; e.h0 = e.x[3] - e.x[2];
  e.c.set(cible);
  // Le bord qui part devant est le plus raide ; l'autre traîne un peu (la goutte s'étire)
  const dx = (g + d) / 2 - (e.x[0] + e.x[1]) / 2;
  const dy = (h + b) / 2 - (e.x[2] + e.x[3]) / 2;
  e.p = [r.tete, r.tete, r.tete, r.tete];
  if (Math.abs(dx) > 1) e.p[dx > 0 ? 0 : 1] = r.queue;
  if (Math.abs(dy) > 1) e.p[dy > 0 ? 2 : 3] = r.queue;
  bouger(e);
}

// ─── Les ressorts ────────────────────────────────────────────────────────
function bouger(e) {
  enMouvement.add(e);
  if (!image) { avant = performance.now(); image = requestAnimationFrame(tic); }
}

function tic(t) {
  image = 0;
  const dt = Math.min(0.05, Math.max(0, (t - avant) / 1000));
  avant = t;
  for (const e of enMouvement) {
    if (!e.pastille || !e.hote.isConnected) { enMouvement.delete(e); continue; }
    if (!avancer(e, dt)) enMouvement.delete(e);
    dessiner(e);
  }
  if (enMouvement.size) image = requestAnimationFrame(tic);
}

function avancer(e, dt) {
  const n = Math.max(1, Math.ceil(dt * 240));
  const pas = dt / n;
  for (let s = 0; s < n; s++) {
    for (let i = 0; i < 4; i++) {
      const [k, c] = e.tenu ? RESSORT_DOIGT : e.p[i];
      e.v[i] += (-k * (e.x[i] - e.c[i]) - c * e.v[i]) * pas;
      e.x[i] += e.v[i] * pas;
    }
    e.vlev += (-RESSORT_LEVE[0] * (e.lev - e.clev) - RESSORT_LEVE[1] * e.vlev) * pas;
    e.lev += e.vlev * pas;
  }
  e.vu = performance.now();
  let repos = Math.abs(e.lev - e.clev) < 0.002 && Math.abs(e.vlev) < 0.02;
  for (let i = 0; i < 4 && repos; i++) if (Math.abs(e.x[i] - e.c[i]) > 0.25 || Math.abs(e.v[i]) > 3) repos = false;
  if (repos && !e.tenu) {
    e.x.set(e.c); e.v.fill(0); e.lev = e.clev; e.vlev = 0;
    return false;
  }
  return true;
}

function dessiner(e) {
  const p = e.pastille;
  if (!p) return;
  const r = reglage();
  let [g, d, h, b] = e.x;
  if (d - g < 4) { const m = (g + d) / 2; g = m - 2; d = m + 2; }
  if (b - h < 4) { const m = (h + b) / 2; h = m - 2; b = m + 2; }
  let l = d - g, ht = b - h;
  let vif = 0;
  if (e.axe === 'x') {
    const repos = Math.max(e.l0, e.c[1] - e.c[0], 1);
    const mince = Math.min(0.25, Math.max(0, l - repos) / repos * r.ecrase);
    const nh = ht * (1 - mince);
    h += (ht - nh) / 2; ht = nh;
    vif = Math.min(1, Math.abs(e.v[0] + e.v[1]) / 2 / 1400);
  } else {
    const repos = Math.max(e.h0, e.c[3] - e.c[2], 1);
    const mince = Math.min(0.12, Math.max(0, ht - repos) / repos * r.ecrase * 0.5);
    const nl = l * (1 - mince);
    g += (l - nl) / 2; l = nl;
    vif = Math.min(1, Math.abs(e.v[2] + e.v[3]) / 2 / 1400);
  }
  const leve = e.hote.id === 'onglets' ? r.leve : 1 + (r.leve - 1) * 0.6;
  const echelle = (1 + r.gonfle * vif) * (1 + (leve - 1) * Math.max(0, e.lev));
  p.style.width = l.toFixed(2) + 'px';
  p.style.height = ht.toFixed(2) + 'px';
  p.style.transform = `translate3d(${g.toFixed(2)}px, ${h.toFixed(2)}px, 0) scale(${echelle.toFixed(4)})`;
  p.style.setProperty('--vif', vif.toFixed(3));
}

// ─── Synchroniser : chaque groupe visible a sa pastille sous son choix ───
function synchroniser({ immediat = false } = {}) {
  if (observateur) observateur.disconnect();
  try {
    for (const hote of document.querySelectorAll(HOTES)) {
      if (!enPiste(hote)) {
        if (hote.classList.contains('a-verre') && visible(hote)) detacher(hote);
        continue;
      }
      const a = actif(hote);
      const e = attacher(hote, !!a);
      hote.classList.toggle('glissable', !vertical(hote) && hote.scrollWidth <= hote.clientWidth + 1);
      e.pastille.classList.toggle('vue', !!a);
      if (!a) { e.actif = null; continue; }
      if (e.tenu) continue;                        // le doigt la mène
      const neuf = a !== e.actif;
      const force = e.force;
      e.actif = a;
      e.force = false;
      e.vu = performance.now();
      regler(e, boite(a), immediat || force);
      if (neuf && !e.pastille.style.width) dessiner(e);   // pastille neuve : à sa place dès la première image
    }
  } finally {
    if (observateur) observer();
  }
}

function observer() {
  observateur.observe(document.body, {
    subtree: true, childList: true, attributes: true,
    attributeFilter: ['aria-pressed', 'aria-current', 'hidden', 'open'],
  });
}

// ─── Prendre la pastille et la glisser (doigt, stylet ou souris) ─────────
let prise = null;

function surAppui(ev) {
  if (prise || !ev.isPrimary || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  const hote = ev.target.closest('.a-verre');
  if (!hote || vertical(hote)) return;
  const e = parHote.get(hote);
  const el = ev.target.closest('a, button, label');
  if (!e || !el || el.parentNode !== hote || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
  prise = { hote, e, id: ev.pointerId, x0: ev.clientX, y0: ev.clientY, depart: el, survol: el, glisse: false };
  e.clev = MOUVEMENT_REDUIT.matches ? 0 : 1;
  e.pastille.classList.add('leve');
  if (el !== e.actif && e.place) regler(e, boite(el), false);   // elle part vers l'onglet touché dès l'appui
  else bouger(e);
}

function sous(hote, x) {
  const ls = elements(hote).filter(visible);
  if (!ls.length) return null;
  const r = hote.getBoundingClientRect();
  const px = x - r.left - hote.clientLeft + hote.scrollLeft;
  let mieux = ls[0], ecart = Infinity;
  for (const l of ls) {
    const [g, d] = boite(l);
    const n = px < g ? g - px : px > d ? px - d : 0;
    if (n < ecart) { ecart = n; mieux = l; }
  }
  return { el: mieux, px };
}

function surDeplacement(ev) {
  if (!prise || ev.pointerId !== prise.id) return;
  const { hote, e } = prise;
  const dx = ev.clientX - prise.x0, dy = ev.clientY - prise.y0;
  if (!prise.glisse) {
    if (Math.abs(dx) < DEPART || Math.abs(dx) < Math.abs(dy)) return;
    prise.glisse = true;
    e.tenu = true;
    hote.classList.add('tient');
    try { hote.setPointerCapture(ev.pointerId); } catch (x) { /* déjà relâché */ }
  }
  const s = sous(hote, ev.clientX);
  if (!s) return;
  if (s.el !== prise.survol) { prise.survol = s.el; vibrer('tic'); }
  // La pastille suit le doigt (centrée sous lui), avec la largeur de l'onglet survolé, sans sortir du groupe
  const [g, d, h, b] = boite(s.el);
  const ls = elements(hote).filter(visible);
  const min = boite(ls[0])[0], max = boite(ls[ls.length - 1])[1];
  const l = d - g;
  const centre = Math.min(max - l / 2, Math.max(min + l / 2, s.px));
  e.c.set([centre - l / 2, centre + l / 2, h, b]);
  e.l0 = l;
  bouger(e);
}

function relacher(ev, annule) {
  if (!prise || ev.pointerId !== prise.id) return;
  const { hote, e, glisse, survol } = prise;
  prise = null;
  e.tenu = false;
  e.clev = 0;
  hote.classList.remove('tient');
  if (e.pastille) e.pastille.classList.remove('leve');
  if (glisse && !annule && survol && survol.isConnected) {
    // Le clic du navigateur qui suit le relâchement ne compte pas : c'est l'onglet sous le doigt qui est choisi
    const bloquer = c => { if (c.isTrusted) { c.preventDefault(); c.stopPropagation(); } };
    hote.addEventListener('click', bloquer, true);
    setTimeout(() => hote.removeEventListener('click', bloquer, true), 400);
    regler(e, boite(survol), false);
    if (survol !== e.actif) survol.click();
  } else if (annule || glisse) {
    if (e.actif && e.actif.isConnected) regler(e, boite(e.actif), false);   // défilement ou appui annulé : elle revient
  } else {
    // Un appui court : le clic du navigateur choisit l'onglet, et la pastille y est déjà partie. Si rien n'a été
    // choisi (onglet déjà ouvert, clic empêché), elle revient sous le choix.
    bouger(e);
    setTimeout(() => synchroniser(), 450);
  }
}

// ─── Démarrage ───────────────────────────────────────────────────────────
export function demarrerVerre() {
  if (observateur || !('MutationObserver' in window)) return;
  observateur = new MutationObserver(() => synchroniser());
  if ('ResizeObserver' in window) {
    // Seulement un groupe affiché qui change vraiment de taille : pas le premier avis d'un groupe neuf, ni un
    // groupe retiré de la page (0 × 0), dont l'état est peut-être déjà repris par le groupe qui le remplace.
    const vues = new WeakMap();
    tailles = new ResizeObserver(entrees => {
      let change = false;
      for (const x of entrees) {
        const e = parHote.get(x.target);
        if (!x.target.isConnected) { tailles.unobserve(x.target); continue; }
        if (!e || e.hote !== x.target || !x.contentRect.width) continue;
        const t = Math.round(x.contentRect.width) + 'x' + Math.round(x.contentRect.height);
        const avant = vues.get(x.target);
        vues.set(x.target, t);
        if (avant && avant !== t) { e.force = true; change = true; }
      }
      if (change) synchroniser();
    });
  }
  window.addEventListener('resize', () => synchroniser({ immediat: true }));
  document.addEventListener('change', ev => { if (ev.target.closest && ev.target.closest('.seg')) synchroniser(); });
  document.addEventListener('pointerdown', surAppui, { passive: true });
  document.addEventListener('pointermove', surDeplacement, { passive: true });
  document.addEventListener('pointerup', ev => relacher(ev, false));
  document.addEventListener('pointercancel', ev => relacher(ev, true));
  // Un lien qu'on glisse à la souris partirait en glisser-déposer (et le navigateur annulerait le pointeur)
  document.addEventListener('dragstart', ev => { if (ev.target.closest && ev.target.closest('.a-verre:not(#cote .nav)')) ev.preventDefault(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => synchroniser({ immediat: true }));
  observer();
  synchroniser({ immediat: true });
}
