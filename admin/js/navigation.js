// Les vues du CRM : quatre onglets (Accueil, Clients, Prospects, Argent) et les Réglages, ouverts par la
// roue de la barre, avec leurs pages. Les écrans qu'on ouvre rarement (l'ancien tableau de bord, les appels
// et l'équipe) n'ont plus d'onglet : Réglages → Autres écrans, « À régler » et la recherche y mènent.
import { $, $$ } from './outils.js';
import { E } from './etat.js';

export const ONGLETS = ['accueil', 'clients', 'prospects', 'argent'];
const ECRANS = ['accueil', 'clients', 'argent', 'tableau', 'appels', 'equipe', 'reglages'];   // Clients et Prospects partagent un écran
export const PAGES = ['securite', 'notifications', 'claude', 'historique', 'systeme', 'affichage', 'ecrans'];
const crochets = {}, crochetsPage = {};
export const quandVue = (vue, fn) => { (crochets[vue] = crochets[vue] || []).push(fn); };
export const quandPage = (page, fn) => { (crochetsPage[page] = crochetsPage[page] || []).push(fn); };
let choisirListe = () => {};
export const brancherListes = fn => { choisirListe = fn; };   // prospects.js : « clients » ou « prospects »

// Le lien de la page (#argent, #historique…). #tableau et #mots viennent des notifications d'avant :
// l'accueil les remplace. #compte : l'ancien onglet Compte, donc ses notifications.
export function lireLien(h = location.hash.slice(1)) {
  if (ONGLETS.includes(h) || h === 'appels' || h === 'equipe') return { vue: h };
  if (h === 'demandes') return { vue: 'tableau' };
  if (h === 'reglages') return { vue: 'reglages', page: E.page || 'securite' };
  if (h === 'compte') return { vue: 'reglages', page: 'notifications' };
  if (PAGES.includes(h)) return { vue: 'reglages', page: h };
  return { vue: 'accueil' };
}
const lienDe = nom => (nom === 'accueil' ? location.pathname + location.search : `#${nom === 'tableau' ? 'demandes' : nom}`);
export const allerAuLien = () => { const l = lireLien(); montrer(l.vue, { page: l.page }); };

export function placerLentille() {
  const actif = $('.onglets [aria-selected="true"]'), l = $('.onglets .lentille');
  if (!l) return;
  l.classList.toggle('cachee', !actif);
  if (!actif) return;
  l.style.width = actif.offsetWidth + 'px';
  l.style.transform = `translateX(${actif.offsetLeft}px)`;
  if (actif.offsetWidth && !l.classList.contains('pret')) { void l.offsetWidth; l.classList.add('pret'); }
}

// Une page des réglages : le menu montre où l'on est, les autres pages se cachent
export function montrerPage(page, focus = false) {
  if (!PAGES.includes(page)) page = 'securite';
  E.page = page;
  $$('.reglages__menu [data-page]').forEach(b => {
    if (b.dataset.page === page) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $$('.reglages__page').forEach(p => { p.hidden = p.dataset.page !== page; });
  $('#vue-reglages').dataset.page = page;
  if (E.vue === 'reglages' && history.replaceState) history.replaceState(null, '', page === 'securite' ? '#reglages' : '#' + page);
  (crochetsPage[page] || []).forEach(fn => fn());
  if (focus) { const t = $(`#reglages-${page} h2`); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); } }
}

// montrer('argent') ; montrer('prospects') ; montrer('reglages', { page: 'historique' }) ; focus : l'onglet (flèches du clavier)
export function montrer(vue, options = {}) {
  const { focus = false, page = null } = typeof options === 'boolean' ? { focus: options } : options;
  const liste = vue === 'prospects' || vue === 'clients' ? vue : '';
  let ecran = liste ? 'clients' : vue;
  if (!ECRANS.includes(ecran) || !$('#vue-' + ecran)) ecran = 'accueil';
  const nom = liste || ecran, avant = E.nom;
  E.vue = ecran;
  E.nom = nom;
  if (ONGLETS.includes(nom)) E.onglet = nom;
  const garde = ONGLETS.includes(nom) ? nom : (E.onglet || 'accueil');   // l'onglet qui reçoit Tab dans la barre
  $$('.onglets [role=tab]').forEach(b => {
    b.setAttribute('aria-selected', String(b.dataset.vue === nom));
    b.tabIndex = b.dataset.vue === garde ? 0 : -1;
  });
  const roue = $('#reglages-ouvrir');
  if (roue) { if (ecran === 'reglages') roue.setAttribute('aria-current', 'page'); else roue.removeAttribute('aria-current'); }
  if (liste) { choisirListe(liste); $('#vue-clients').setAttribute('aria-labelledby', `onglet-${liste}`); }
  ECRANS.forEach(v => { const s = $('#vue-' + v); if (s) s.hidden = v !== ecran; });
  placerLentille();
  if (ecran === 'reglages') montrerPage(page || E.page || 'securite');          // elle écrit aussi le lien (#historique…)
  else if (history.replaceState) history.replaceState(null, '', lienDe(nom));
  (crochets[ecran] || []).forEach(fn => fn());
  if (focus && $(`#onglet-${nom}`)) $(`#onglet-${nom}`).focus();
  if (nom !== avant || nom !== 'reglages') window.scrollTo({ top: 0 });
}
