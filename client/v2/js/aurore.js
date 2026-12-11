// L'aurore boréale en vagues, dessinée en direct (Yacine, 11 déc. : « il faut que ça soit des mouvements
// d'ondulation, comme des vagues. Et il doit prendre tout l'espace »).
// Des rideaux de lumière aux couleurs du logo, du haut au bas de l'écran. Le bas de chaque rideau ondule en vagues
// qui avancent : une houle qui roule vers la droite, une onde plus courte qui revient et de petites rides. Les
// rideaux du bas, plus près de nous, roulent un peu plus vite et plus haut. Là où la vague est raide (un pli du
// rideau), la lumière est plus vive ; des éclats courent le long du rideau, plus vite que la houle, et des rayons
// montent en s'effaçant.
// Le dessin se fait dans un petit canevas (40 000 à 60 000 points) que le navigateur agrandit : l'image est douce,
// comme derrière une vitre dépolie, et un téléphone n'a presque rien à calculer. 30 images par seconde au plus ;
// rien n'est dessiné quand la page est cachée, quand le canevas ne se voit pas (« Aurore en fond » éteinte, page de
// connexion affichée, « Réduire la transparence ») ou quand une feuille est ouverte par-dessus. « Réduire les
// animations » : une seule image, immobile. Thème clair : des voiles de couleur sur le fond pâle ; sombre : de la
// lumière qui s'ajoute au ciel de nuit. L'intensité vient de la variable CSS --aurore-force.
// Même fichier dans /client/js/ et /client/v2/js/ (copie exacte : il n'importe rien).

const ORANGE = [255, 138, 61], PECHE = [255, 183, 125], BLEU = [58, 134, 255], CIEL = [127, 178, 255];
const GLACE = [150, 200, 255], PECHE_VIF = [255, 184, 128], NUIT = [52, 96, 190];

// y : la ligne du bas du rideau (part de la hauteur) ; vitesse et ampleur : la houle de ce rideau ;
// clair / sombre : [couleur du bord du bas, couleur du haut des rayons]
const MODELES = {
  // Le fond du CRM : trois rideaux, plus doux (le contenu passe devant) ; ouvert toute la journée, il calcule moins
  // (des points plus gros)
  fond: {
    alpha: { clair: 0.5, sombre: 0.7 }, periode: 8.5, rayons: 0.2, points: 40000, echelle: 3.5, ips: 30,
    rideaux: [
      { y: 0.3, force: 1, vitesse: 1, ampleur: 0.9, phase: 0, clair: [BLEU, CIEL], sombre: [GLACE, BLEU] },
      { y: 0.63, force: 0.9, vitesse: 1.15, ampleur: 1, phase: 2.1, clair: [ORANGE, PECHE], sombre: [PECHE_VIF, CIEL] },
      { y: 0.95, force: 0.85, vitesse: 1.3, ampleur: 1.1, phase: 4.2, clair: [CIEL, BLEU], sombre: [CIEL, NUIT] },
    ],
  },
  // La page de connexion : quatre rideaux, plus vifs, derrière la vitre de la carte
  connexion: {
    alpha: { clair: 0.62, sombre: 0.95 }, periode: 7, rayons: 0.22, points: 60000, echelle: 3, ips: 30,
    rideaux: [
      { y: 0.2, force: 1, vitesse: 1, ampleur: 0.85, phase: 0.6, clair: [BLEU, CIEL], sombre: [GLACE, BLEU] },
      { y: 0.45, force: 0.95, vitesse: 1.12, ampleur: 1, phase: 2.6, clair: [ORANGE, PECHE], sombre: [PECHE_VIF, CIEL] },
      { y: 0.7, force: 0.9, vitesse: 1.24, ampleur: 1.05, phase: 4.4, clair: [CIEL, BLEU], sombre: [CIEL, NUIT] },
      { y: 0.94, force: 0.85, vitesse: 1.36, ampleur: 1.15, phase: 1.3, clair: [PECHE, ORANGE], sombre: [GLACE, NUIT] },
    ],
  },
};

const DEPART = 20;          // s : l'instant de la première image (et de l'image immobile)
const DEUX_PI = Math.PI * 2;

// Tables lues sans calcul dans la boucle des points, selon u = hauteur au-dessus du bord / longueur des rayons
// (de 0 à 5) : le bord vif (BORD), le corps du rideau (CORPS), les rayons (RAYONS) et le passage de la couleur du
// bas à celle du haut (MELANGE) ; sous le bord, une lueur en cloche (LUEUR, exp(-x²) de 0 à 3).
const N = 1024, U_MAX = 5, K_U = N / U_MAX, K_LUEUR = N / 3;
const BORD = new Float32Array(N + 1), CORPS = new Float32Array(N + 1), RAYONS = new Float32Array(N + 1);
const MELANGE = new Float32Array(N + 1), LUEUR = new Float32Array(N + 1);
for (let i = 0; i <= N; i++) {
  const u = i / K_U, g = i / K_LUEUR;
  BORD[i] = Math.exp(-u / 0.1); CORPS[i] = Math.exp(-u / 0.38); RAYONS[i] = Math.exp(-u);
  MELANGE[i] = Math.min(1, 0.7 * u); LUEUR[i] = Math.exp(-g * g);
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
  let img = null, accR = null, accG = null, accB = null, accA = null;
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
    }
    return true;
  }

  function dessiner(t) {
    accR.fill(0); accG.fill(0); accB.fill(0); accA.fill(0);
    const amax = (sombre ? modele.alpha.sombre : modele.alpha.clair) * force;
    const lam = borne(0.75 * Wc, 380, 920);         // longueur de la houle (px) : une vague et demie à l'ordinateur
    const A0 = Math.min(borne(0.075 * Hc, 24, 70), 0.075 * lam);   // sa hauteur : des vagues rondes, jamais des pics
    const L0 = borne(modele.rayons * Hc, 80, 230);  // longueur des rayons (px)
    const g = borne(0.028 * Hc, 12, 28);            // la lueur sous le bord (px)
    const T = modele.periode;
    const k1 = DEUX_PI / lam, k2 = DEUX_PI / (lam * 0.53), k3 = DEUX_PI / (lam * 0.27), kb = DEUX_PI / (lam * 0.85);
    const invG = sy / g;                            // en points du canevas
    for (let c = 0; c < modele.rideaux.length; c++) {
      const r = modele.rideaux[c];
      const [bas, haut] = sombre ? r.sombre : r.clair;
      const r0 = bas[0], g0 = bas[1], b0 = bas[2], dr = haut[0] - r0, dg = haut[1] - g0, db = haut[2] - b0;
      const w1 = (DEUX_PI / T) * r.vitesse, w2 = -(DEUX_PI / (T * 1.35)) * r.vitesse, w3 = (DEUX_PI / (T * 0.6)) * r.vitesse;
      const wb = kb * (lam / T) * 1.6 * r.vitesse;  // les éclats courent plus vite que la houle
      const a1 = A0 * r.ampleur, a2 = 0.35 * a1, a3 = 0.1 * a1;
      const p = r.phase, y0 = r.y * Hc;
      const souffle = (0.85 + 0.15 * Math.sin(0.31 * t + p * 1.7)) * r.force * amax;
      for (let x = 0; x < W; x++) {
        const xc = (x + 0.5) * sx;
        const f1 = k1 * xc - w1 * t + p, f2 = k2 * xc - w2 * t + p * 1.9, f3 = k3 * xc - w3 * t + p * 0.7;
        const yb = y0 + a1 * Math.sin(f1) + a2 * Math.sin(f2) + a3 * Math.sin(f3);
        const pente = a1 * k1 * Math.cos(f1) + a2 * k2 * Math.cos(f2) + a3 * k3 * Math.cos(f3);
        const p2 = pente * pente, pli = p2 / (p2 + 0.12);   // lisse : jamais d'arête sur la crête
        const e = 0.5 + 0.5 * Math.sin(kb * xc - wb * t + p * 2.3);
        const lum = (0.32 + 0.68 * e * e) * (0.75 + 0.5 * bruit(xc / 260 + t * 0.05 + c * 37)) * (0.78 + 0.45 * pli) * souffle;
        const ray = 0.45 + 0.55 * Math.pow(0.55 * bruit(xc / 15 + t * 0.35 + c * 11) + 0.45 * bruit(xc / 43 - t * 0.18 + c * 5), 1.3);
        const L = L0 * (0.7 + 0.55 * bruit(xc / 130 + t * 0.06 + c * 23));
        const invL = sy / L;                          // u par point du canevas
        const ybl = yb / sy;
        const bande = 0.42 * lum, corps = 0.24 * lum, rayons = 0.4 * ray * lum, bord = bande + corps + rayons;
        const base = x * H, ybord = Math.min(H - 1, Math.floor(ybl - 0.5));
        // au-dessus du bord : la lumière baisse en montant, on s'arrête dès qu'elle ne se voit plus
        for (let y = ybord; y >= 0; y--) {
          const i = ((ybl - y - 0.5) * invL * K_U) | 0;
          if (i > N) break;
          const a = bande * BORD[i] + corps * CORPS[i] + rayons * RAYONS[i];
          if (a < 0.0025) break;
          const m = MELANGE[i], j = base + y;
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
    temps += dernier ? Math.min(0.1, ecart / 1000) : 0;
    dernier = maintenant;
    if (!W && !mesurer()) return;
    dessiner(temps);
  }

  function relancer() {
    if (arrete || !visible || document.hidden) return;
    if (calme) {                                  // « Réduire les animations » : une seule image, immobile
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
  const ro = 'ResizeObserver' in window ? new ResizeObserver(() => { if (mesurer() && calme) relancer(); }) : null;
  const mo = new MutationObserver(() => { lireTheme(); if (calme) relancer(); });
  const changerTheme = () => { lireTheme(); if (calme) relancer(); };
  const changerCalme = () => { calme = mqCalme.matches; relancer(); };
  const surRedimension = () => { if (mesurer() && calme) relancer(); };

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
