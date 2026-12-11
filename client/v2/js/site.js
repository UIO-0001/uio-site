// « Votre site » : les visites du site du commerce sur 30 jours (Google Analytics 4, sinon le compteur
// sans témoins) : visites par jour, visiteurs, nouveaux, temps moyen, engagement, actions des visiteurs,
// provenance, appareils, pages les plus vues, villes. Données : GET /portal/centre (clé visites).
import { etat } from './etat.js';
import { el, vider, carte, enteteEcran, squelette, erreurEcran, nombre, duree } from './ui.js';
import { chargerCentre } from './donnees.js';

const EVENEMENTS = { clic_appel: 'Clics sur « Appeler »', clic_courriel: 'Clics sur le courriel', generate_lead: 'Formulaires envoyés' };

export const siteOffert = () => !!(etat.drapeaux && (etat.drapeaux.ga4 || etat.drapeaux.visites));

export async function afficher(zone, args, vivant, ent = (sous, actions) => enteteEcran('Votre site', { sous, actions })) {
  vider(zone, ent('30 derniers jours'),
    el('div', { class: 'rap-grille' }, el('div', { class: 'pile' }, squelette(5)), el('div', { class: 'pile' }, squelette(4))));
  const charger = async () => {
    try {
      const centre = await chargerCentre();
      if (!vivant()) return;
      montrer(zone, centre && centre.visites, ent);
    } catch (e) {
      if (vivant()) erreurEcran(zone, e, charger);
    }
  };
  await charger();
}

export const rafraichir = afficher;

const pct = (n, t) => (t ? Math.round(n / t * 100) : 0);
const jourCourt = cle => {
  const d = new Date(cle + 'T12:00:00');
  return d.toLocaleDateString('fr-CA', { day: 'numeric', month: 'short' });
};

function barres(lignes, total) {
  const max = Math.max(1, ...lignes.map(l => l.n));
  return el('div', { class: 'barres' }, lignes.map((l, i) => el('div', { class: 'b large' },
    el('span', { title: l.nom }, l.nom),
    el('i', { class: i === 0 ? 'f' : '', style: { '--part': `${Math.max(2, Math.round(l.n / max * 100))}%` } }),
    el('b', { class: 'num' }, total ? `${pct(l.n, total)} %` : nombre(l.n)))));
}

// Ce que les gens cherchent sur Google avant d'arriver au site (Search Console, 28 jours, 2 jours de retard)
function carteRecherches(r) {
  if (!r) return null;
  if (r.disponible === false) {
    return carte('Ce que les gens cherchent sur Google', {}, el('p', { class: 'vide-p' }, 'Pas lisible pour le moment. Réessayez plus tard.'));
  }
  const liste = (r.recherches || []).filter(x => x.texte);
  const resume = `${nombre(r.affichages || 0)} affichages dans Google · ${nombre(r.clics || 0)} clics`;
  return carte('Ce que les gens cherchent sur Google', {}, el('div', { class: 'site-bloc' },
    el('p', { class: 'sc-sous' }, resume),
    liste.length
      ? el('ul', { class: 'pages-l sc-l' }, liste.map(x => el('li', null,
        el('span', { class: 'sc-t' }, el('span', { title: x.texte }, x.texte),
          el('small', null, `${nombre(x.affichages)} affichage${x.affichages > 1 ? 's' : ''}${x.position ? ` · position ${String(x.position).replace('.', ',')}` : ''}`)),
        el('b', { class: 'num' }, `${nombre(x.clics)} clic${x.clics > 1 ? 's' : ''}`))))
      : el('p', { class: 'vide-p' }, 'Pas encore assez de recherches pour les montrer (Google cache les recherches rares).'),
    r.clics_caches ? el('p', { class: 'sc-note' }, `+ ${nombre(r.clics_caches)} clic${r.clics_caches > 1 ? 's' : ''} venant de recherches que Google ne montre pas (trop rares, pour protéger la vie privée).`) : null,
    el('p', { class: 'sc-note' }, 'Les 28 derniers jours complets, selon Google Search Console.')));
}

function montrer(zone, v, ent) {
  const entete = ent(v && v.source === 'ga4' ? '30 derniers jours · Google Analytics' : '30 derniers jours');
  if (!v || v.disponible === false) {
    vider(zone, entete, carte('Pas encore de statistiques', {},
      el('p', { class: 'vide-p' }, 'Les visites de votre site s’afficheront ici dès que Google Analytics sera relié à votre espace. Écrivez à l’équipe UIO pour l’activer.')));
    return;
  }
  const t = (v.total && v.total.visites) || 0;
  const avant = v.avant && v.avant.visites;
  const ecart = avant ? Math.round((t - avant) / avant * 100) : null;

  // Chiffres clés
  const tuiles = [['Visites', nombre(t), ecart === null ? '' : `${ecart > 0 ? '+' : ''}${nombre(ecart)} % vs 30 jours d’avant`, ecart !== null && ecart < 0]];
  if (v.visiteurs) tuiles.push(['Visiteurs', nombre(v.visiteurs), v.nouveaux ? `dont ${nombre(v.nouveaux)} nouveaux` : '']);
  if (v.duree_moyenne_s) tuiles.push(['Temps moyen', duree(v.duree_moyenne_s), 'par visite']);
  if (v.engagement) tuiles.push(['Visites engagées', `${nombre(v.engagement)} %`, 'restées 10 s ou plus, ou 2 pages']);
  if (v.total && v.total.pages) tuiles.push(['Pages vues', nombre(v.total.pages), '']);
  const chiffres = el('div', { class: 'site-tuiles' }, tuiles.map(([lb, vl, sous, baisse]) => el('div', { class: 'carte site-tuile' },
    el('div', { class: 'lb' }, lb), el('div', { class: 'vl num' }, vl), sous ? el('small', { class: baisse ? 'baisse' : '' }, sous) : null)));

  // Visites par jour
  const jours = v.jours || [];
  let graphique = null;
  if (jours.length) {
    const max = Math.max(1, ...jours.map(j => j.visites || 0));
    graphique = carte('Visites par jour', {},
      el('div', { class: 'site-graph', role: 'img', 'aria-label': `Visites par jour, de ${nombre(Math.min(...jours.map(j => j.visites || 0)))} à ${nombre(max)}` },
        jours.map(j => el('i', { title: `${jourCourt(j.jour)} : ${nombre(j.visites || 0)}`, style: { '--h': `${Math.max(3, Math.round((j.visites || 0) / max * 100))}%` } }))),
      el('div', { class: 'site-axe' }, el('span', null, jourCourt(jours[0].jour)), el('span', null, jourCourt(jours[jours.length - 1].jour))));
  }

  // Ce que les visiteurs font
  const actions = (v.evenements || []).filter(e => e.nombre);
  const carteActions = actions.length ? carte('Ce que vos visiteurs font', {},
    el('div', { class: 'site-actions' }, actions.map(e => el('div', null,
      el('b', { class: 'num' }, nombre(e.nombre)), el('span', null, EVENEMENTS[e.cle] || e.nom || e.cle))))) : null;

  const prov = (v.provenance || []).filter(p => p.visites).map(p => ({ nom: p.libelle, n: p.visites }));
  const app = v.appareils || {};
  const somme = (app.telephone || 0) + (app.ordinateur || 0);
  const pages = (v.pages_populaires || []).slice(0, 8);
  const villes = (v.villes || []).filter(x => x.visites).slice(0, 8).map(x => ({ nom: x.nom, n: x.visites }));

  const gauche = el('div', { class: 'pile' }, graphique, carteRecherches(v.recherches), carteActions,
    prov.length ? carte('D’où viennent vos visiteurs', {}, el('div', { class: 'site-bloc' }, barres(prov, t))) : null);
  const droite = el('div', { class: 'pile' },
    pages.length ? carte('Pages les plus vues', {}, el('ul', { class: 'pages-l site-bloc' },
      pages.map(p => el('li', null, el('span', { title: p.chemin || p.titre }, p.titre || p.chemin), el('b', { class: 'num' }, nombre(p.vues)))))) : null,
    villes.length ? carte('Villes', {}, el('div', { class: 'site-bloc' }, barres(villes, t))) : null,
    somme ? carte('Appareils', {}, el('div', { class: 'site-bloc' }, barres([
      { nom: 'Téléphone', n: app.telephone || 0 }, { nom: 'Ordinateur', n: app.ordinateur || 0 }], somme))) : null);
  vider(zone, entete, chiffres, el('div', { class: 'rap-grille' }, gauche, droite));
}
