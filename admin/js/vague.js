// Le passage « liquide » d'un écran de connexion à l'autre (espace client et CRM de l'agence : le même fichier dans
// client/v2/js/ et admin/js/, à garder pareils).
// Reel « Liquid login form animation » de _code_and_chill_ (Yacine, 20 déc. 2026 : « l'animation est… la pire… rien de
// smooth… améliore-moi beaucoup ça ») : dans le reel, le panneau de lumière sort par un bord de la carte et rentre par
// l'autre ; chaque rangée part un peu après sa voisine et le milieu traîne le plus, ce qui fait des lobes qui sortent
// du mur et une longue langue qui s'y retire. Ici, le liquide coule d'un bord du sol à l'autre : il sort du mur de
// droite (le haut et le bas d'abord, en lobes), s'étire, se détache, puis se retire dans le mur de gauche, la langue
// du milieu en dernier. Le contenu s'efface quand le liquide arrive et le nouveau apparaît derrière lui, en glissant
// un peu, comme dans le reel. Les bords sont des courbes de Bézier (jamais de pointes) et ondulent pendant le trajet ;
// le haut du liquide suit l'arc de la planète (app.css : rayon 150vw, arc de 9vw). Environ 0,8 s sur un téléphone, un
// peu plus sur un grand écran, une image par rafraîchissement. Le nouvel écran est déjà là, avec le focus (le clavier
// du téléphone reste ouvert) ; la copie de l'ancien ne reçoit ni toucher ni lecteur d'écran. Rien de tout ça avec
// « Réduire les animations ».
const NS = 'http://www.w3.org/2000/svg';
const RANGEES = 36;
const TRAJET = 390;                // ms pour qu'un bord du liquide traverse le sol d'un téléphone (plus sur un grand écran)
const LOBES = 180;                 // ms : le milieu du bord avant sort du mur ce temps-là après le haut et le bas
const DETACHE = 90;                // ms : le bord arrière quitte le mur ce temps-là après le bord avant
const LANGUE = 150;                // ms : en plus pour le milieu du bord arrière, qui s'étire en langue
const ONDES = 0.06;                // les ondes des bords pendant le trajet, en part de la largeur
const GLISSE = 24;                 // px : le nouvel écran glisse en arrivant, l'ancien en partant
const ATTRIBUTS_COPIE = ['id', 'for', 'name', 'role', 'aria-describedby', 'aria-controls', 'aria-labelledby', 'aria-live', 'data-focus'];
const calme = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const adoucir = t => 0.5 - 0.5 * Math.cos(Math.PI * t);     // part tout de suite, freine à la fin
const borne = p => Math.min(1, Math.max(0, p));
const cloche = (u, centre, largeur) => Math.exp(-(((u - centre) / largeur) ** 2));
const px = n => n.toFixed(1);
const enHaut = n => n.getBoundingClientRect().top + (window.scrollY || 0);   // dans la page : un défilement ne compte pas
const vue = n => { const r = n.getBoundingClientRect(); return r.width > 2 && r.height > 2; };   // pas cachée (1 px pour les lecteurs d'écran)
let enCours = null;                // termine le passage en cours (un seul à la fois)

function svg(nom, attributs = {}, ...enfants) {
  const n = document.createElementNS(NS, nom);
  for (const [k, v] of Object.entries(attributs)) n.setAttribute(k, String(v));
  n.append(...enfants);
  return n;
}

// Un bord lisse qui passe par chaque point (Catmull-Rom changé en courbes de Bézier)
function courbe(points) {
  let d = '';
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i], p1 = points[i], p2 = points[i + 1], p3 = points[i + 2] || p2;
    d += `C${px(p1[0] + (p2[0] - p0[0]) / 6)} ${px(p1[1] + (p2[1] - p0[1]) / 6)} ${px(p2[0] - (p3[0] - p1[0]) / 6)} ${px(p2[1] - (p3[1] - p1[1]) / 6)} ${px(p2[0])} ${px(p2[1])}`;
  }
  return d;
}

// Une copie figée de l'écran, posée exactement où il était, que personne ne peut toucher ni lire
function figer(ecran, rs) {
  const r = ecran.getBoundingClientRect();
  const copie = ecran.cloneNode(true);
  const champs = ecran.querySelectorAll('input, textarea'), copies = copie.querySelectorAll('input, textarea');
  champs.forEach((c, i) => { if (copies[i]) copies[i].value = c.value; });
  for (const n of [copie, ...copie.querySelectorAll('*')]) for (const a of ATTRIBUTS_COPIE) n.removeAttribute(a);
  copie.classList.add('vague-copie');
  copie.setAttribute('aria-hidden', 'true');
  copie.inert = true;
  for (const [k, v] of [['position', 'absolute'], ['left', `${px(r.left - rs.left)}px`], ['top', `${px(r.top - rs.top)}px`],
    ['width', `${px(r.width)}px`], ['height', `${px(r.height)}px`], ['margin', '0'], ['z-index', '2'], ['pointer-events', 'none']]) copie.style.setProperty(k, v);
  return copie;
}

// L'horizon et la marque glissent au lieu de sauter. Quand l'écran suivant est plus haut ou plus bas, le ciel
// change de hauteur : sa hauteur passe en douceur de l'ancienne à la nouvelle (le sol suit) ; la marque, qui flotte
// entre l'horizon et l'écran, va de son ancienne place à la nouvelle sur la même courbe.
const COURBE = 'cubic-bezier(.65, 0, .35, 1)';
function adoucirCiel(ciel, avant, duree) {
  if (!ciel || avant == null || typeof ciel.animate !== 'function') return null;
  const apres = ciel.getBoundingClientRect().height;
  if (Math.abs(apres - avant) < 1) return null;
  for (const [k, v] of [['flex', '0 0 auto'], ['min-height', '0px'], ['max-height', 'none']]) ciel.style.setProperty(k, v);
  return ciel.animate([{ height: `${px(avant)}px` }, { height: `${px(apres)}px` }], { duration: duree, easing: COURBE, fill: 'both' });
}
function glisser(marque, avant, apres, duree, saut) {
  if (!marque || avant == null || typeof marque.animate !== 'function') return null;
  const ecart = avant - apres - saut;            // le sol repart de saut px plus bas, avec le ciel
  if (Math.abs(ecart) < 1) return null;
  return marque.animate([{ transform: `translateY(${px(ecart)}px)` }, { transform: 'none' }], { duration: duree, easing: COURBE });
}

/** Change l'écran (changer(liquide) fait le changement, tout de suite ; liquide dit si le liquide passe) et fait
 *  couler le liquide par-dessus.
 *  sol : le bloc du sol (position relative, l'arc de la planète en ::before) ; ecran : ce qui change dedans ;
 *  sens 1 = on avance (le liquide coule de droite à gauche), -1 = on revient ; marque : le logo qui flotte au-dessus ;
 *  ciel : le bloc au-dessus du sol, qui rapetisse ou grandit si le nouvel écran n'a pas la même hauteur. */
export function passer(sol, ecran, changer, { sens = 1, marque = null, ciel = null } = {}) {
  if (enCours) enCours();
  const visible = sol && ecran && ecran.isConnected && ecran.getClientRects().length && ecran.childElementCount;
  if (!visible || calme() || typeof requestAnimationFrame !== 'function') { changer(false); return; }
  // Avant le changement : où sont le sol, l'écran, la marque, et la hauteur du ciel
  const rs = sol.getBoundingClientRect(), re = ecran.getBoundingClientRect();
  const copie = figer(ecran, rs);
  const avantMarque = marque ? enHaut(marque) : null, avantSol = enHaut(sol);
  const marqueVue = marque ? vue(marque) : false;
  const copieMarque = marqueVue ? figer(marque, rs) : null;    // si elle se cache (petit écran), elle s'efface
  const avantCiel = ciel ? ciel.getBoundingClientRect().height : null;
  changer(true);
  // Après : le sol à sa nouvelle place (saut > 0 : il monte, l'écran est plus haut), le nouvel écran dans le sol
  const rs1 = sol.getBoundingClientRect(), re1 = ecran.getBoundingClientRect();
  const apresMarque = marque ? enHaut(marque) : null, apresSol = enHaut(sol);
  const marqueVue1 = marque ? vue(marque) : false;

  const W = rs1.width, vw = window.innerWidth / 100;
  const R = 150 * vw, s = 9 * vw;
  const haut = Math.ceil(s) + 2;                        // le liquide monte jusqu'à l'arc
  const H = rs1.height + haut;
  const id = 'vague' + Math.random().toString(36).slice(2, 8);
  const corps = svg('path', { class: 'vague-corps', fill: `url(#${id}-g)` });
  const reflet = svg('path', { class: 'vague-reflet' });
  const dessin = svg('svg', { class: 'vague', 'aria-hidden': 'true', width: px(W), height: px(H), viewBox: `0 0 ${px(W)} ${px(H)}` },
    svg('defs', {},
      svg('clipPath', { id: `${id}-c` }, svg('circle', { cx: px(W / 2), cy: px(haut + R - s), r: px(R) })),
      svg('linearGradient', { id: `${id}-g`, x1: sens > 0 ? '0' : '1', y1: '0', x2: sens > 0 ? '1' : '0', y2: '1' },
        svg('stop', { offset: '0', class: 'vague-a' }), svg('stop', { offset: '.55', class: 'vague-b' }), svg('stop', { offset: '1', class: 'vague-c' }))),
    svg('g', { 'clip-path': `url(#${id}-c)` }, corps, reflet));
  dessin.style.setProperty('top', `${-haut}px`);
  sol.append(copie, dessin);
  if (marqueVue && !marqueVue1) sol.append(copieMarque);

  // Le départ de chaque rangée, pour le bord avant et le bord arrière : le milieu traîne (la langue, un peu au hasard
  // autour du milieu du sol), une pente douce fait partir le haut ou le bas en premier. Les ondes des bords ont des
  // phases au hasard : deux passages ne se ressemblent jamais tout à fait.
  const centre = 0.45 + Math.random() * 0.15, a = Math.random() * Math.PI * 2, b = Math.random() * Math.PI * 2;
  const rangees = Array.from({ length: RANGEES + 1 }, (_, i) => {
    const u = i / RANGEES, pente = 0.5 + 0.5 * Math.sin(Math.PI * u + a);
    const avant = LOBES * (0.8 * cloche(u, centre, 0.16) + 0.2 * pente);
    return { y: u * H, avant, arriere: avant + DETACHE + LANGUE * cloche(u, centre, 0.13),
      ondeAvant: Math.sin(2 * Math.PI * 0.85 * u + b), ondeArriere: Math.sin(2 * Math.PI * 0.7 * u + b + 2.1) };
  });
  const trajet = TRAJET + Math.min(120, Math.max(0, (W - 390) * 0.12));
  const total = trajet + Math.max(...rangees.map(r => r.arriere));
  const S = ONDES * W;
  // Un bord à la part p de son trajet : du mur de départ (x = W) au mur d'arrivée (x = 0). Ses ondes s'éteignent
  // contre les murs (sin² : jamais un filet de liquide qui dépasse quand il est au repos).
  const bord = (p, onde) => W * (1 - adoucir(p)) + S * Math.sin(Math.PI * p) ** 2 * onde;

  // Le contenu fait comme dans le reel : l'ancien s'efface quand le liquide arrive, le nouveau apparaît derrière lui
  // en glissant un peu ; chacun reste aussi coupé net au bord du liquide. Leurs coins, dans le repère du dessin :
  // l'ancien où il était dans l'ancien sol, le nouveau où il est dans le nouveau.
  const oa = { x: re.left - rs.left, y: re.top - rs.top + haut }, on = { x: re1.left - rs1.left, y: re1.top - rs1.top + haut };
  const anime = (n, images) => (typeof n.animate === 'function'
    ? n.animate(images, { duration: total, easing: 'linear', fill: 'both' }) : null);
  const glisseNouveau = anime(ecran, [
    { transform: `translateX(${GLISSE * sens}px)`, opacity: 0, easing: 'cubic-bezier(.2, 0, .2, 1)' },
    { transform: `translateX(${GLISSE * sens}px)`, opacity: 0, offset: 0.38, easing: 'cubic-bezier(.2, 0, .2, 1)' },
    { transform: 'translateX(0px)', opacity: 1 }]);
  const glisseAncien = anime(copie, [
    { transform: 'translateX(0px)', opacity: 1, easing: 'cubic-bezier(.4, 0, 1, 1)' },
    { transform: `translateX(${-GLISSE * sens}px)`, opacity: 0, offset: 0.4 },
    { transform: `translateX(${-GLISSE * sens}px)`, opacity: 0 }]);
  const glisseCiel = adoucirCiel(ciel, avantCiel, total);
  // La marque : elle glisse à sa nouvelle place ; si elle se cache, sa copie s'efface avec l'ancien écran ; si elle
  // revient, elle apparaît avec le nouveau
  const glisseMarque = marqueVue && marqueVue1 ? glisser(marque, avantMarque, apresMarque, total, glisseCiel ? avantSol - apresSol : 0)
    : marqueVue ? anime(copieMarque, [{ opacity: 1, easing: 'cubic-bezier(.4, 0, 1, 1)' }, { opacity: 0, offset: 0.4 }, { opacity: 0 }])
      : marqueVue1 ? anime(marque, [{ opacity: 0 }, { opacity: 0, offset: 0.38, easing: 'cubic-bezier(.2, 0, .2, 1)' }, { opacity: 1 }]) : null;
  const loin = 4 * W;
  const zone = (ligne, o, cote) => `polygon(${[[cote, ligne[0][1]], ...ligne, [cote, ligne[ligne.length - 1][1]]]
    .map(([x, y]) => `${px(x - o.x)}px ${px(y - o.y)}px`).join(', ')})`;

  const debut = performance.now();
  let fini = false;
  function finir() {
    if (fini) return;
    fini = true;
    if (enCours === finir) enCours = null;
    copie.remove();
    dessin.remove();
    if (copieMarque) copieMarque.remove();
    ecran.style.removeProperty('clip-path');
    for (const a of [glisseNouveau, glisseAncien, glisseMarque, glisseCiel]) if (a) a.cancel();
    if (glisseCiel) for (const k of ['flex', 'min-height', 'max-height']) ciel.style.removeProperty(k);
    for (const n of [ecran, ciel]) if (n && n.getAttribute('style') === '') n.removeAttribute('style');
  }
  function image(t) {
    if (fini) return;
    if (!ecran.isConnected || !sol.isConnected) { finir(); return; }
    const ecoule = t - debut;
    const avant = [], apres = [];
    for (const r of rangees) {
      const x = bord(borne((ecoule - r.avant) / trajet), r.ondeAvant);
      const queue = Math.max(x, bord(borne((ecoule - r.arriere) / trajet), r.ondeArriere));
      avant.push([sens > 0 ? x : W - x, r.y]);
      apres.push([sens > 0 ? queue : W - queue, r.y]);
    }
    const retour = apres.slice().reverse();
    corps.setAttribute('d', `M${px(avant[0][0])} ${px(avant[0][1])}${courbe(avant)}L${px(retour[0][0])} ${px(retour[0][1])}${courbe(retour)}Z`);
    reflet.setAttribute('d', `M${px(avant[0][0])} ${px(avant[0][1])}${courbe(avant)}M${px(retour[0][0])} ${px(retour[0][1])}${courbe(retour)}`);
    copie.style.setProperty('clip-path', zone(avant, oa, sens > 0 ? -loin : loin));
    ecran.style.setProperty('clip-path', zone(apres, on, sens > 0 ? loin : -loin));
    if (ecoule < total) requestAnimationFrame(image);
    else finir();
  }
  enCours = finir;
  image(debut);
  requestAnimationFrame(image);
}
