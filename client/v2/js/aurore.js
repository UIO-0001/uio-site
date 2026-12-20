// L'aurore boréale dessinée en direct (Yacine, 11 déc. : « des mouvements d'ondulation », « il doit prendre tout
// l'espace », puis « les vagues sont trop distinctes, c'est supposé être comme une aurore boréale », « un petit peu
// plus lent »).
// Des rideaux de lumière aux couleurs du logo, du haut au bas de l'écran, sans rien de régulier : chaque rideau
// suit un grand arc penché, son bas ondule selon un bruit doux (deux couches qui glissent en sens contraires et se
// déforment l'une l'autre), il s'allume par endroits et s'éteint ailleurs, sa couleur change le long de l'arc, des
// éclats y courent et des rayons de longueurs inégales montent en s'effaçant dans un voile. Là où il se plie, la
// lumière est plus vive. On ne peut pas compter de vagues : les formes changent sans jamais se répéter.
// Le dessin se fait dans un petit canevas (40 000 à 60 000 points) que le navigateur agrandit : l'image est douce,
// comme derrière une vitre dépolie, et un téléphone n'a presque rien à calculer. 30 images par seconde au plus ;
// rien n'est dessiné quand la page est cachée, quand le canevas ne se voit pas (« Aurore en fond » éteinte, page de
// connexion affichée, « Réduire la transparence ») ou quand une feuille est ouverte par-dessus. « Réduire les
// animations » : une seule image, immobile. Thème clair : des voiles de couleur sur le fond pâle ; sombre : de la
// lumière qui s'ajoute au ciel de nuit. L'intensité vient de la variable CSS --aurore-force.
// Même fichier dans /client/js/ et /client/v2/js/ (copie exacte : il n'importe rien).

const ORANGE = [255, 138, 61], PECHE = [255, 183, 125], BLEU = [58, 134, 255], CIEL = [127, 178, 255];
const GLACE = [150, 200, 255], AZUR = [96, 160, 255], PECHE_VIF = [255, 184, 128], ABRICOT = [255, 160, 96], NUIT = [52, 96, 190];

// Un rideau : y = [gauche, droite] du grand arc (part de la hauteur), tel = la même chose sur un écran en hauteur
// (téléphone : la carte de connexion cache le milieu, l'aurore passe au-dessus et en dessous), arc = combien il se bombe au milieu,
// ampleur = hauteur des ondulations (part de la hauteur), taille = largeur des formes, plancher = sa lumière là où il
// s'éteint, graine = ses formes à lui ; clair / sombre : [bas d'un côté, bas de l'autre, haut des rayons].
const MODELES = {
  // Le fond du CRM : trois rideaux, plus doux (le contenu passe devant) ; ouvert toute la journée, il calcule moins
  fond: {
    alpha: { clair: 0.58, sombre: 0.8 }, vitesse: 0.8, rayons: 0.3, points: 40000, echelle: 3.5, ips: 30,
    rideaux: [
      { y: [0.3, 0.17], arc: 0.05, ampleur: 0.055, taille: 1, force: 1, plancher: 0.05, graine: 1.3, clair: [BLEU, CIEL, CIEL], sombre: [GLACE, AZUR, BLEU] },
      { y: [0.6, 0.74], arc: 0.03, ampleur: 0.06, taille: 1.25, force: 0.9, plancher: 0.04, graine: 4.7, clair: [ORANGE, PECHE, PECHE], sombre: [PECHE_VIF, ABRICOT, CIEL] },
      { y: [0.97, 0.88], arc: 0.04, ampleur: 0.05, taille: 0.9, force: 0.8, plancher: 0.04, graine: 8.2, clair: [CIEL, PECHE, BLEU], sombre: [AZUR, GLACE, NUIT] },
    ],
  },
  // La page de connexion : trois rideaux plus vifs et plus hauts, derrière la vitre de la carte
  connexion: {
    alpha: { clair: 0.7, sombre: 1.05 }, vitesse: 0.9, rayons: 0.34, points: 60000, echelle: 3, ips: 30,
    rideaux: [
      { y: [0.22, 0.34], tel: [0.1, 0.17], arc: 0.05, ampleur: 0.06, taille: 1.1, force: 1, plancher: 0.06, graine: 2.9, clair: [BLEU, CIEL, CIEL], sombre: [GLACE, AZUR, BLEU] },
      { y: [0.58, 0.46], tel: [0.97, 0.88], arc: 0.06, ampleur: 0.065, taille: 1.3, force: 0.92, plancher: 0.05, graine: 6.1, clair: [ORANGE, PECHE, PECHE], sombre: [PECHE_VIF, ABRICOT, CIEL] },
      { y: [0.92, 0.84], tel: [0.05, 0.21], arc: 0.04, ampleur: 0.055, taille: 0.95, force: 0.8, plancher: 0.05, graine: 9.4, clair: [CIEL, PECHE, BLEU], sombre: [CIEL, PECHE_VIF, NUIT] },
    ],
  },
  // La page de connexion depuis le 20 déc. 2026 (reel « une vraie image en haut ») : le canevas ne couvre que le ciel,
  // au-dessus de l'horizon ; le rideau orange se lève juste au-dessus de l'horizon, comme une aube, le bleu plus haut
  horizon: {
    alpha: { clair: 0.85, sombre: 1.05 }, vitesse: 0.85, rayons: 0.42, points: 50000, echelle: 3, ips: 30,
    rideaux: [
      { y: [0.5, 0.36], arc: 0.06, ampleur: 0.06, taille: 1.15, force: 1, plancher: 0.06, graine: 3.4, clair: [BLEU, CIEL, CIEL], sombre: [GLACE, AZUR, BLEU] },
      { y: [0.8, 0.88], arc: 0.05, ampleur: 0.05, taille: 1.3, force: 0.95, plancher: 0.05, graine: 7.2, clair: [ORANGE, PECHE, PECHE], sombre: [PECHE_VIF, ABRICOT, CIEL] },
      { y: [0.26, 0.2], arc: 0.03, ampleur: 0.05, taille: 0.9, force: 0.6, plancher: 0.04, graine: 11.6, clair: [CIEL, PECHE, BLEU], sombre: [AZUR, GLACE, NUIT] },
    ],
  },
};

const DEPART = 20;          // s : l'instant de la première image (et de l'image immobile)

// Tables lues sans calcul dans la boucle des points, selon u = hauteur au-dessus du bord / longueur des rayons
// (de 0 à 5) : le bord vif (BORD), le corps du rideau (CORPS), les rayons (RAYONS), le voile au-dessus (VOILE) et le
// passage de la couleur du bas à celle du haut (MELANGE) ; sous le bord, une lueur en cloche (LUEUR, exp(-x²) de 0 à 3).
const N = 1024, U_MAX = 5, K_U = N / U_MAX, K_LUEUR = N / 3;
const BORD = new Float32Array(N + 1), CORPS = new Float32Array(N + 1), RAYONS = new Float32Array(N + 1);
const VOILE = new Float32Array(N + 1), MELANGE = new Float32Array(N + 1), LUEUR = new Float32Array(N + 1);
const MELANGE_SOMBRE = new Float32Array(N + 1);   // sombre : la couleur du haut vient plus vite (un orange pâle sur le bleu nuit fait brun)
for (let i = 0; i <= N; i++) {
  const u = i / K_U, g = i / K_LUEUR;
  BORD[i] = Math.exp(-u / 0.22); CORPS[i] = Math.exp(-u / 0.55); RAYONS[i] = Math.exp(-u); VOILE[i] = Math.exp(-u / 1.6);
  MELANGE[i] = Math.min(1, 0.6 * u); MELANGE_SOMBRE[i] = Math.min(1, 1.6 * u); LUEUR[i] = Math.exp(-g * g);
}

// Un bruit doux à une dimension (valeurs au hasard, toujours les mêmes, lissées) : rayons, longueurs, éclats
const BRUIT = new Float32Array(256);
{
  let s = 20261211;
  for (let i = 0; i < 256; i++) {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    BRUIT[i] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}
function bruit(x) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  const a = BRUIT[i & 255];
  return a + (BRUIT[(i + 1) & 255] - a) * u;
}
// Le même bruit, en courbe de Catmull-Rom : jamais de palier aux points de la grille, donc aucune forme régulière
function bruitDoux(x) {
  const i = Math.floor(x), f = x - i;
  const p0 = BRUIT[(i - 1) & 255], p1 = BRUIT[i & 255], p2 = BRUIT[(i + 1) & 255], p3 = BRUIT[(i + 2) & 255];
  return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
}
const lisse = (a, b, v) => { const k = v <= a ? 0 : v >= b ? 1 : (v - a) / (b - a); return k * k * (3 - 2 * k); };
const borne = (v, min, max) => (v < min ? min : v > max ? max : v);

// Lance l'aurore dans ce canevas ; rend la fonction qui l'arrête (elle s'arrête aussi toute seule quand le canevas
// quitte la page).
export function demarrerAurore(canevas, nom = 'fond', options = {}) {
  const modele = MODELES[nom] || MODELES.fond;
  const ctx = canevas && canevas.getContext ? canevas.getContext('2d') : null;
  if (!ctx || !window.matchMedia) return () => {};
  const racine = document.documentElement;
  const mqSombre = window.matchMedia('(prefers-color-scheme: dark)');
  const mqCalme = window.matchMedia('(prefers-reduced-motion: reduce)');
  const pauseFeuille = options.pauseFeuille !== false;

  let W = 0, H = 0, Wc = 0, Hc = 0, sx = 1, sy = 1;
  let img = null, accR = null, accG = null, accB = null, accA = null, colY = null;
  let sombre = false, force = 1, calme = mqCalme.matches;
  let visible = !('IntersectionObserver' in window);
  let raf = 0, dernier = 0, temps = DEPART, arrete = false, compte = 0, feuille = false;

  function lireTheme() {
    const th = racine.getAttribute('data-theme');
    sombre = th === 'sombre' || (th !== 'clair' && mqSombre.matches);
    const f = parseFloat(getComputedStyle(canevas).getPropertyValue('--aurore-force'));
    force = f > 0 && f <= 3 ? f : 1;
  }

  // La taille du canevas suit celle de l'écran, en points plus gros (modele.points au plus)
  function mesurer() {
    const wc = canevas.clientWidth, hc = canevas.clientHeight;
    if (!wc || !hc) return false;
    const e = Math.max(modele.echelle, Math.sqrt((wc * hc) / modele.points));   // un point du canevas = 3 px et plus
    const w = Math.max(8, Math.round(wc / e)), h = Math.max(8, Math.round(hc / e));
    Wc = wc; Hc = hc; sx = wc / w; sy = hc / h;
    if (w !== W || h !== H) {
      W = w; H = h;
      canevas.width = W; canevas.height = H;
      img = ctx.createImageData(W, H);
      const n = W * H;
      accR = new Float32Array(n); accG = new Float32Array(n); accB = new Float32Array(n); accA = new Float32Array(n);
      colY = new Float32Array(W);
    }
    return true;
  }

  function dessiner(t) {
    accR.fill(0); accG.fill(0); accB.fill(0); accA.fill(0);
    const amax = (sombre ? modele.alpha.sombre : modele.alpha.clair) * force;
    const L0 = borne(modele.rayons * Hc, 110, 320); // longueur des rayons (px)
    const g = borne(0.07 * Hc, 30, 70);             // la lueur sous le bord (px) : large, le rideau se fond dans le ciel
    const invG = sy / g;                            // en points du canevas
    const lam0 = borne(0.55 * Wc, 240, 520);        // largeur des formes (px)
    const v = modele.vitesse * borne(Wc / 1000, 0.5, 1.2);   // un petit écran : un mouvement plus court
    const v1 = 80 * v, v2 = 50 * v, vw = 12 * v, ve = 16 * v, vp = 90 * v;   // px par seconde
    const enHauteur = Hc > 1.3 * Wc;
    for (let c = 0; c < modele.rideaux.length; c++) {
      const r = modele.rideaux[c];
      const [bas1, bas2, haut] = sombre ? r.sombre : r.clair;
      const MEL = sombre ? MELANGE_SOMBRE : MELANGE;
      const lam = lam0 * r.taille, gr = r.graine, ry = enHauteur && r.tel ? r.tel : r.y;
      const A = borne(r.ampleur * Hc, 18, 64);
      const souffle = (0.86 + 0.14 * bruitDoux(t * 0.06 + gr * 3.3)) * r.force * amax;
      // 1er passage : la ligne du bas de chaque colonne
      for (let x = 0; x < W; x++) {
        const xc = (x + 0.5) * sx, u = xc / Wc, m = u - 0.5;
        const y0 = (ry[0] + (ry[1] - ry[0]) * u - r.arc * (1 - 4 * m * m)) * Hc;
        const dev = bruitDoux((xc + vw * t) / (lam * 1.9) + gr * 3.7) - 0.5;               // déformation lente
        const n1 = bruitDoux((xc - v1 * t) / lam + 0.6 * dev + gr) * 2 - 1;                // glisse vers la droite
        const n2 = bruitDoux((xc + v2 * t) / (lam * 0.57) + gr * 2.3) * 2 - 1;             // glisse vers la gauche
        colY[x] = y0 + A * (0.72 * n1 + 0.28 * n2);
      }
      // 2e passage : la lumière de chaque colonne, puis ses points
      for (let x = 0; x < W; x++) {
        const xc = (x + 0.5) * sx;
        const yb = colY[x];
        const pente = (colY[x < W - 1 ? x + 1 : x] - colY[x > 0 ? x - 1 : x]) / ((x > 0 && x < W - 1 ? 2 : 1) * sx);
        const p2 = pente * pente, pli = p2 / (p2 + 0.08);                                   // un pli : plus vif
        const allume = lisse(0.22, 0.74, bruitDoux((xc - ve * t) / (lam * 1.3) + gr * 5.3))    // il s'allume par endroits
          * (0.6 + 0.4 * bruitDoux((xc + 0.7 * ve * t) / (lam * 0.5) + gr * 7.1));
        const eclat = bruit((xc - vp * t) / 160 + gr * 9.1);                                 // des éclats qui courent
        const lum = (r.plancher + (1 - r.plancher) * allume) * (0.62 + 0.55 * eclat * eclat) * (0.8 + 0.4 * pli) * souffle;
        if (lum < 0.004) continue;
        const ray = 0.25 + 0.75 * Math.pow(0.6 * bruit(xc / 21 + t * 0.22 + gr * 11) + 0.4 * bruit(xc / 45 - t * 0.1 + gr * 5), 1.6);
        const L = L0 * (0.4 + 1.2 * Math.pow(bruit(xc / 120 + t * 0.03 + gr * 23), 1.3));
        const k = lisse(0.3, 0.7, bruitDoux(xc / (lam * 2.2) + t * 0.01 + gr * 1.9));      // sa couleur change le long de l'arc
        const r0 = bas1[0] + (bas2[0] - bas1[0]) * k, g0 = bas1[1] + (bas2[1] - bas1[1]) * k, b0 = bas1[2] + (bas2[2] - bas1[2]) * k;
        const dr = haut[0] - r0, dg = haut[1] - g0, db = haut[2] - b0;
        const invL = sy / L;                          // u par point du canevas
        const ybl = yb / sy;
        const bande = 0.3 * lum, corps = 0.26 * lum, rayons = 0.3 * (0.55 + 0.45 * ray) * lum, voile = 0.1 * lum;
        const bord = bande + corps + rayons + voile;
        const base = x * H, ybord = Math.min(H - 1, Math.floor(ybl - 0.5));
        // au-dessus du bord : la lumière baisse en montant, on s'arrête dès qu'elle ne se voit plus
        for (let y = ybord; y >= 0; y--) {
          const i = ((ybl - y - 0.5) * invL * K_U) | 0;
          if (i > N) break;
          const a = bande * BORD[i] + corps * CORPS[i] + rayons * RAYONS[i] + voile * VOILE[i];
          if (a < 0.0025) break;
          const m = MEL[i], j = base + y;
          accA[j] += a; accR[j] += (r0 + dr * m) * a; accG[j] += (g0 + dg * m) * a; accB[j] += (b0 + db * m) * a;
        }
        // sous le bord : une lueur courte
        for (let y = Math.max(0, ybord + 1); y < H; y++) {
          const i = ((y + 0.5 - ybl) * invG * K_LUEUR) | 0;
          if (i > N) break;
          const a = bord * LUEUR[i];
          if (a < 0.0025) break;
          const j = base + y;
          accA[j] += a; accR[j] += r0 * a; accG[j] += g0 * a; accB[j] += b0 * a;
        }
      }
    }
    // Les points du canevas : clair, la couleur moyenne et son voile ; sombre, la lumière qui s'ajoute
    const px = img.data;
    let o = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0, j = y; x < W; x++, j += H, o += 4) {
        const A = accA[j];
        if (A < 0.004) { px[o + 3] = 0; continue; }
        if (sombre) {
          const r = accR[j], v = accG[j], b = accB[j];
          const mx = r > v ? (r > b ? r : b) : (v > b ? v : b);
          const al = mx >= 255 ? 1 : mx / 255;
          px[o] = r / al; px[o + 1] = v / al; px[o + 2] = b / al; px[o + 3] = al * 255;
        } else {
          px[o] = accR[j] / A; px[o + 1] = accG[j] / A; px[o + 2] = accB[j] / A; px[o + 3] = (A > 1 ? 1 : A) * 255;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    if (!canevas.classList.contains('pret')) canevas.classList.add('pret');
  }

  function boucle(maintenant) {
    raf = 0;
    if (arrete) return;
    if (!canevas.isConnected) { arreter(); return; }
    if (!visible || document.hidden || calme) return;
    raf = requestAnimationFrame(boucle);
    const ecart = maintenant - dernier;
    if (dernier && ecart < 1000 / modele.ips - 4) return;
    if (pauseFeuille && compte++ % 10 === 0) feuille = !!document.querySelector('dialog[open]');
    if (feuille) { dernier = maintenant; return; }   // une feuille ouverte cache le fond : rien à dessiner
    if (canevas.hasAttribute('data-pause')) { dernier = maintenant; return; }   // la connexion bouge (vague.js) : l'aurore attend
    temps += dernier ? Math.min(0.1, ecart / 1000) : 0;
    dernier = maintenant;
    if (!W && !mesurer()) return;
    dessiner(temps);
  }

  function relancer() {
    if (arrete || !visible || document.hidden) return;
    if (calme) {                                  // « Réduire les animations » : une seule image, immobile
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (mesurer()) { lireTheme(); dessiner(DEPART); }
      return;
    }
    if (!raf) { dernier = 0; raf = requestAnimationFrame(boucle); }
  }

  const io = 'IntersectionObserver' in window ? new IntersectionObserver(entrees => {
    if (!canevas.isConnected) { arreter(); return; }
    visible = entrees[entrees.length - 1].isIntersecting;
    if (visible) { mesurer(); lireTheme(); }
    relancer();
  }) : null;
  // Un canevas qui change de taille se vide : on le redessine tout de suite, sans attendre la prochaine image
  function redimensionner() {
    const avant = W * 100000 + H;
    if (!mesurer()) return;
    if (calme) relancer();
    else if (W * 100000 + H !== avant && visible && !document.hidden && !arrete) dessiner(temps);
  }
  const ro = 'ResizeObserver' in window ? new ResizeObserver(redimensionner) : null;
  const mo = new MutationObserver(() => { lireTheme(); if (calme) relancer(); });
  const changerTheme = () => { lireTheme(); if (calme) relancer(); };
  const changerCalme = () => { calme = mqCalme.matches; relancer(); };
  const surRedimension = redimensionner;

  function arreter() {
    if (arrete) return;
    arrete = true;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (io) io.disconnect();
    if (ro) ro.disconnect();
    mo.disconnect();
    if (mqSombre.removeEventListener) { mqSombre.removeEventListener('change', changerTheme); mqCalme.removeEventListener('change', changerCalme); }
    document.removeEventListener('visibilitychange', relancer);
    window.removeEventListener('resize', surRedimension);
  }

  lireTheme();
  if (io) io.observe(canevas);
  if (ro) ro.observe(canevas); else window.addEventListener('resize', surRedimension);
  mo.observe(racine, { attributes: true, attributeFilter: ['data-theme', 'class'] });
  if (mqSombre.addEventListener) { mqSombre.addEventListener('change', changerTheme); mqCalme.addEventListener('change', changerCalme); }
  document.addEventListener('visibilitychange', relancer);
  relancer();
  return arreter;
}
