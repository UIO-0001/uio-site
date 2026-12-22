// Les jours et les heures de l'horaire, partagés par Employés, Déménagements, « Mon horaire » et leur démo.
// Un jour est « AAAA-MM-JJ », une heure « HH:MM » ; la semaine commence le lundi.
import { el, cleJour, maintenant, MOIS, MOIS_C } from './ui.js';

export const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
export const JOURS_C = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
export const PAUSES = [0, 15, 30, 45, 60, 90];                 // minutes

const deux = n => String(n).padStart(2, '0');
const utc = iso => { const [a, m, j] = iso.split('-').map(Number); return new Date(Date.UTC(a, m - 1, j)); };

export const aujourdHui = () => cleJour(maintenant());         // au Québec, même pour quelqu'un en voyage
export const jourIdx = iso => (utc(iso).getUTCDay() + 6) % 7;  // 0 : lundi
export function plusJours(iso, n) {
  const d = utc(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const lundiDe = iso => plusJours(iso, -jourIdx(iso));
export const jourOuvert = L => (L === lundiDe(aujourdHui()) ? aujourdHui() : L);   // en ouvrant une semaine : aujourd'hui, sinon lundi

export const jourCourt = iso => { const [, m, j] = iso.split('-').map(Number); return `${JOURS_C[jourIdx(iso)]} ${j} ${MOIS_C[m - 1]}`; };
export function titreJour(iso) {
  const [, m, j] = iso.split('-').map(Number);
  return `${JOURS[jourIdx(iso)]} ${j === 1 ? '1er' : j} ${MOIS[m - 1]}`;
}
export function semaineTitre(L) {
  const [, m1, j1] = L.split('-').map(Number);
  const [, m2, j2] = plusJours(L, 6).split('-').map(Number);
  return m1 === m2 ? `${j1} au ${j2} ${MOIS_C[m2 - 1]}` : `${j1} ${MOIS_C[m1 - 1]} au ${j2} ${MOIS_C[m2 - 1]}`;
}

export const minutes = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export const dureeQuart = (d, f) => (minutes(f) - minutes(d) + 1440) % 1440 || 1440;   // passé minuit : jusqu'au lendemain
export const pauseAuto = (d, f) => (dureeQuart(d, f) > 300 ? 30 : 0);                   // 30 min au-delà de 5 h
export const hhmm = m => `${deux(Math.floor(m / 60) % 24)}:${deux(m % 60)}`;
const NB = '\u00A0';                                           // « 18 h 30 » ne se coupe jamais en fin de ligne
export const h = t => `${Number(t.slice(0, 2))}${NB}h${t.slice(3, 5) === '00' ? '' : NB + t.slice(3, 5)}`;
export const plage = q => `${h(q.debut)} – ${h(q.fin)}`;
export function heures(min) {                                  // une durée : « 7 h 30 »
  const m = Math.round(min || 0);
  return `${Math.floor(m / 60)}${NB}h${m % 60 ? NB + deux(m % 60) : ''}`;
}
export const dureeRoute = m => (m < 60 ? `${m}${NB}min` : heures(m));        // un trajet en voiture : « 25 min » et « 18 km »
export const kmRoute = km => `${km >= 10 ? Math.round(km) : String(km).replace('.', ',')}${NB}km`;

// Une heure : une liste « 7 h 30 » (pas de 15 min par défaut) plutôt qu'un champ d'heure, qui s'affiche en
// « 07:30 AM » dans un navigateur réglé en anglais. Une valeur hors de la grille est gardée telle quelle.
export function selectHeure(id, valeur, { pas = 15, label = null } = {}) {
  const valeurs = [];
  for (let m = 0; m < 1440; m += pas) valeurs.push(hhmm(m));
  if (valeur && !valeurs.includes(valeur)) { valeurs.push(valeur); valeurs.sort(); }
  const s = el('select', { class: 'entree num', id, 'aria-label': label }, valeurs.map(v => el('option', { value: v }, h(v))));
  s.value = valeur || '08:00';
  return s;
}
