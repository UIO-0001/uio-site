// Barre de gauche (ordinateur) : le patron glisse un onglet pour changer sa place (Yacine, 10 déc.).
// Aucun bouton ni mode d'édition : on glisse directement.
// - Souris : le glissement part dès que le pointeur descend ou monte de 5 px ; un clic sans bouger
//   ouvre l'onglet comme avant.
// - Doigt ou stylet (tablette) : appui long de 0,35 s, puis on glisse ; un doigt qui bouge avant
//   fait défiler, comme d'habitude.
// - Clavier : Alt + flèche haut ou bas sur un onglet.
// - Sans glisser : Paramètres › Apparence › « Changer l'ordre » (boutons Monter et Descendre).
// L'ordre est gardé sur cet appareil (localStorage). Un onglet absent de l'ordre gardé (nouveau, ou
// caché parce que pas offert) prend sa place d'origine à la fin. La barre du bas du téléphone ne change pas.
import { etat } from './etat.js';

const DEPART_SOURIS = 5;     // px avant que la souris glisse au lieu de cliquer
const APPUI_LONG = 350;      // ms avant que le doigt glisse
const TOLERANCE_DOIGT = 8;   // px : au-delà, le doigt fait défiler

function cle() { return etat.demo ? 'uio-v2-ordre-menu-demo' : 'uio-v2-ordre-menu'; }

export function lireOrdre() {
  try {
    const v = JSON.parse(localStorage.getItem(cle()) || 'null');
    // « site » et « chatbot » sont maintenant des onglets du Rapport : un ordre déjà gardé qui les contient reste valide
    return Array.isArray(v) ? v.filter(n => typeof n === 'string' && n.length < 40 && n !== 'site' && n !== 'chatbot').slice(0, 40) : null;
  } catch (e) { return null; }
}

function ecrireOrdre(noms) {
  try {
    const reste = (lireOrdre() || []).filter(n => !noms.includes(n));   // onglets absents ici : gardés à la suite
    localStorage.setItem(cle(), JSON.stringify([...noms, ...reste]));
  } catch (e) { /* stockage refusé : l'ordre vaut pour cette visite */ }
}

export function ordreModifie() { return !!lireOrdre(); }

export function retablirOrdre() {
  try { localStorage.removeItem(cle()); } catch (e) { /* rien à retirer */ }
  window.dispatchEvent(new CustomEvent('uio-menu'));
}

// Les onglets de la barre de gauche, dans l'ordre affiché (Paramètres › Apparence)
export function ongletsDuMenu() {
  return [...document.querySelectorAll('.nav-principale > a[data-nav]')]
    .map(a => ({ nom: a.dataset.nav, titre: (a.querySelector('span') || a).textContent.trim() }));
}

// Monter (-1) ou descendre (+1) un onglet d'une place, d'un simple clic : la même chose que le glisser,
// sans glisser (WCAG 2.5.7). L'ordre est gardé comme après un glissement.
export function deplacerOnglet(nom, sens) {
  const nav = document.querySelector('.nav-principale');
  if (!nav) return false;
  const ls = [...nav.querySelectorAll(':scope > a[data-nav]')];
  const i = ls.findIndex(a => a.dataset.nav === nom);
  const j = i + sens;
  if (i < 0 || j < 0 || j >= ls.length) return false;
  if (sens < 0) nav.insertBefore(ls[i], ls[j]);
  else nav.insertBefore(ls[i], ls[j].nextSibling);
  ecrireOrdre([...nav.querySelectorAll(':scope > a[data-nav]')].map(a => a.dataset.nav));
  return true;
}

// La liste dans l'ordre choisi ; sans ordre gardé, telle quelle.
export function ordonner(liste) {
  const ordre = lireOrdre();
  if (!ordre) return liste;
  const rang = n => { const i = ordre.indexOf(n.nom); return i < 0 ? 1000 + liste.indexOf(n) : i; };
  return [...liste].sort((a, b) => rang(a) - rang(b));
}

// Rend les onglets de `nav` (des <a data-nav>) déplaçables. `annonce` : une zone aria-live.
export function rendreGlissable(nav, annonce) {
  let g = null;          // glissement en cours
  let attente = null;    // pointeur posé, pas encore un glissement
  let bloquerClic = false;

  const onglets = () => [...nav.querySelectorAll(':scope > a[data-nav]')];
  const titre = a => (a.querySelector('span') || a).textContent.trim();
  const dire = a => {
    const ls = onglets();
    if (annonce) annonce.textContent = `${titre(a)} : position ${ls.indexOf(a) + 1} sur ${ls.length}.`;
  };
  const garder = () => ecrireOrdre(onglets().map(l => l.dataset.nav));

  function commencer(a, y, id) {
    const ls = onglets();
    const rects = ls.map(l => l.getBoundingClientRect());
    const i = ls.indexOf(a);
    const pas = ls.length > 1 ? rects[1].top - rects[0].top : rects[i].height;
    g = { a, id, y0: y, depart: i, ici: i, ls, rects, pas };
    try { a.setPointerCapture(id); } catch (e) { /* pointeur déjà relâché */ }
    a.classList.add('glisse');
    nav.classList.add('trie');
    document.documentElement.classList.add('glisse-menu');
  }

  function bouger(y) {
    const { a, depart, rects, ls, pas } = g;
    const min = rects[0].top - rects[depart].top;
    const max = rects[rects.length - 1].top - rects[depart].top;
    const d = Math.max(min, Math.min(max, y - g.y0));
    a.style.transform = `translateY(${d}px) scale(1.02)`;
    const centre = rects[depart].top + rects[depart].height / 2 + d;
    let ici = 0;
    ls.forEach((l, i) => { if (i !== depart && centre > rects[i].top + rects[i].height / 2) ici += 1; });
    if (ici === g.ici) return;
    g.ici = ici;
    ls.forEach((l, i) => {
      if (i === depart) return;
      let decalage = 0;
      if (depart < ici && i > depart && i <= ici) decalage = -pas;
      else if (depart > ici && i >= ici && i < depart) decalage = pas;
      l.style.transform = decalage ? `translateY(${decalage}px)` : '';
    });
  }

  function finir(annule) {
    const { a, depart, ici, ls } = g;
    g = null;
    const avant = a.getBoundingClientRect().top;
    nav.classList.remove('trie');
    for (const l of ls) l.style.transform = '';
    a.classList.remove('glisse');
    document.documentElement.classList.remove('glisse-menu');
    if (!annule && ici !== depart) {
      const autres = ls.filter(l => l !== a);
      nav.insertBefore(a, autres[ici] || null);
      garder();
      dire(a);
    }
    // L'onglet lâché glisse jusqu'à sa place
    const apres = a.getBoundingClientRect().top;
    if (Math.abs(avant - apres) > 1) {
      a.style.transform = `translateY(${avant - apres}px)`;
      a.getBoundingClientRect();
      a.classList.add('pose');
      a.style.transform = '';
      setTimeout(() => a.classList.remove('pose'), 260);
    }
  }

  nav.addEventListener('pointerdown', e => {
    const a = e.target.closest('a[data-nav]');
    if (!a || a.parentElement !== nav || e.button !== 0 || g) return;
    const p = { a, x: e.clientX, y: e.clientY, id: e.pointerId, souris: e.pointerType === 'mouse', minuterie: 0 };
    attente = p;
    if (!p.souris) {
      p.minuterie = setTimeout(() => {
        if (attente !== p) return;
        attente = null;
        commencer(a, p.y, p.id);
      }, APPUI_LONG);
    }
  });

  nav.addEventListener('pointermove', e => {
    if (g) {
      if (e.pointerId === g.id) { e.preventDefault(); bouger(e.clientY); }
      return;
    }
    const p = attente;
    if (!p || e.pointerId !== p.id) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (p.souris) {
      if (Math.abs(dy) >= DEPART_SOURIS && Math.abs(dy) >= Math.abs(dx)) {
        attente = null;
        commencer(p.a, p.y, p.id);
        bouger(e.clientY);
      }
    } else if (Math.hypot(dx, dy) > TOLERANCE_DOIGT) {
      clearTimeout(p.minuterie);
      attente = null;
    }
  });

  const relacher = e => {
    if (attente && e.pointerId === attente.id) { clearTimeout(attente.minuterie); attente = null; }
    if (g && e.pointerId === g.id) {
      bloquerClic = e.type === 'pointerup';
      finir(e.type === 'pointercancel');
      setTimeout(() => { bloquerClic = false; }, 0);
    }
  };
  nav.addEventListener('pointerup', relacher);
  nav.addEventListener('pointercancel', relacher);
  nav.addEventListener('lostpointercapture', e => { if (g && e.pointerId === g.id) finir(false); });
  // Après un glissement, le relâchement n'ouvre pas l'onglet
  nav.addEventListener('click', e => { if (bloquerClic) { e.preventDefault(); e.stopPropagation(); bloquerClic = false; } }, true);
  nav.addEventListener('dragstart', e => e.preventDefault());                 // pas le glisser natif des liens
  nav.addEventListener('touchmove', e => { if (g) e.preventDefault(); }, { passive: false });
  nav.addEventListener('contextmenu', e => { if (g || attente) e.preventDefault(); });

  // Clavier : Alt + flèche haut ou bas
  nav.addEventListener('keydown', e => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    const a = e.target.closest('a[data-nav]');
    if (!a || a.parentElement !== nav) return;
    e.preventDefault();
    const ls = onglets();
    const i = ls.indexOf(a);
    const j = e.key === 'ArrowUp' ? i - 1 : i + 1;
    if (j < 0 || j >= ls.length) return;
    if (e.key === 'ArrowUp') nav.insertBefore(a, ls[j]);
    else nav.insertBefore(a, ls[j].nextSibling);
    a.focus();
    garder();
    dire(a);
  });
}
