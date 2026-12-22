// Au doigt, glisser une demande vers la gauche = « Traité ». Un raccourci : le bouton ✓ reste là pour tout le monde
// (WCAG 2.5.7), rien n'est supprimé, et le message du bas garde « Annuler ».
import { el, icone, MOUVEMENT_REDUIT } from './ui.js';
import { vibrer } from './retour.js';

const DEPART = 10;                 // px : en dessous, on ne sait pas encore si le doigt défile ou glisse
const PART = .4;                   // la part de la ligne à glisser pour valider
const BORD = 20;                   // px : le bord droit de l'écran appartient au navigateur (page suivante)

export function glisserPourTraiter(ligne, bouton) {
  let g = null;                    // { id, x, y, t, dx, panneau, pret } : le doigt posé sur la ligne

  const poser = dx => { ligne.style.transform = dx ? `translateX(${dx}px)` : ''; };
  const ranger = panneau => {
    ligne.classList.remove('glisse');
    poser(0);
    const fin = () => panneau.remove();
    if (MOUVEMENT_REDUIT.matches) fin(); else setTimeout(fin, 220);          // le temps du retour (app.css)
  };

  ligne.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || !e.isPrimary || bouton.disabled || e.clientX > window.innerWidth - BORD) return;
    g = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, dx: 0, panneau: null, pret: false };
  }, { passive: true });

  ligne.addEventListener('pointermove', e => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.panneau) {
      if (dx > DEPART || (Math.abs(dy) > DEPART && Math.abs(dy) > -dx)) { g = null; return; }      // il va à droite, ou il défile
      if (dx > -DEPART) return;
      ligne.setPointerCapture(g.id);
      g.panneau = el('span', { class: 'att__glisse', 'aria-hidden': 'true' }, icone('check'), 'Traité');
      ligne.append(g.panneau);
      ligne.classList.add('glisse');
    }
    g.dx = Math.min(0, dx + DEPART);
    const pret = -g.dx > ligne.offsetWidth * PART;
    if (pret !== g.pret) { g.pret = pret; g.panneau.classList.toggle('pret', pret); if (pret) vibrer('tic'); }
    poser(g.dx);
  }, { passive: true });

  const lever = e => {
    if (!g || e.pointerId !== g.id) return;
    const { dx, t, panneau, pret } = g;
    g = null;
    if (!panneau) return;
    ligne.addEventListener('click', avaler, true);
    setTimeout(() => ligne.removeEventListener('click', avaler, true), 300);
    const vif = dx < -56 && -dx / (e.timeStamp - t) > .4;                    // un geste vif valide sans aller si loin
    if (e.type === 'pointercancel' || !(pret || vif)) { ranger(panneau); return; }
    ligne.classList.remove('glisse');
    ligne.classList.add('glissee');
    poser(-ligne.offsetWidth);
    setTimeout(() => bouton.click(), MOUVEMENT_REDUIT.matches ? 0 : 180);
  };
  const avaler = e => { if (e.isTrusted) { e.preventDefault(); e.stopPropagation(); } };      // le doigt levé sur le nom n'ouvre pas le dossier
  ligne.addEventListener('pointerup', lever);
  ligne.addEventListener('pointercancel', lever);
}
