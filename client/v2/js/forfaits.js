// Les forfaits de soumission du commerce, le dépôt demandé, les taxes par défaut et le contrat PDF
// (GET/POST /portal/espace/forfaits, POST /portal/espace/contrat, …/contrat/retirer, GET /portal/espace/contrat).
// Paramètres › Soumissions les règle ; la feuille « Nouvelle soumission » (soumission.js) les lit.
// Le patron change tout lui-même : les valeurs de départ viennent de la fiche du commerce (source « fiche »).
import {
  el, vider, icone, carte, ouvrirFeuille, annoncer, argent, lireMontant, hex, confirmer, boutonOccupe, jourMois, champ,
  erreurBloc, montrerErreur,
} from './ui.js';
import { lire, envoyer, lireFichier } from './api.js';
import { etat, demenageur } from './etat.js';

export const FORFAITS_MAX = 40;
export const CONTRAT_MAX = 3 * 1024 * 1024;
const TAXES = [['aucune', 'Aucune'], ['en_sus', 'En sus'], ['incluses', 'Incluses']];
const DUREES = [15, 30, 45, 60, 90, 120, 150, 180, 210, 240, 300, 360, 420, 480, 600, 720];

let cache = null;          // { t, r } : 30 s, comme le serveur
export async function chargerForfaits(frais = false) {
  if (!frais && cache && Date.now() - cache.t < 30000) return cache.r;
  const r = await lire('/portal/espace/forfaits');
  cache = { t: Date.now(), r };
  return r;
}
const retenir = r => { cache = { t: Date.now(), r }; return r; };

// « 60 » → « 1 h », « 90 » → « 1 h 30 », « 45 » → « 45 min »
export function dureeTexte(min) {
  const m = Math.round(Number(min) || 0);
  if (m < 60) return `${m}\u00a0min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h}\u00a0h\u00a0${String(r).padStart(2, '0')}` : `${h}\u00a0h`;
}

// Les forfaits rangés par catégorie, dans l'ordre où ils viennent
export function parCategorie(forfaits) {
  const groupes = new Map();
  for (const f of forfaits || []) {
    const c = String(f.categorie || '').trim() || 'Autres';
    if (!groupes.has(c)) groupes.set(c, []);
    groupes.get(c).push(f);
  }
  return [...groupes.entries()];
}

// La ligne principale d'une soumission : « 2 déménageurs, 3 h incluses »
export const descriptionForfait = f => [f.nom, f.inclus].filter(Boolean).join(', ');

export const tailleTexte = o => (o >= 1024 * 1024 ? `${(o / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`);

// Les contrats : un par service (la catégorie des forfaits) et un pour les autres services (categorie vide)
export const AUTRES_SERVICES = 'Autres services';
const cleService = t => String(t || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');
export const contratsDe = r => (r && (r.contrats || (r.contrat ? [{ ...r.contrat, categorie: '' }] : []))) || [];
const contratExact = (contrats, categorie) => contrats.find(c => cleService(c.categorie) === cleService(categorie)) || null;
export const contratDuService = (contrats, categorie) => contratExact(contrats, categorie) || contratExact(contrats, '');

// Ouvre un contrat du commerce (PDF) dans un nouvel onglet : la fenêtre s'ouvre tout de suite (sinon le
// navigateur la bloque après l'attente), puis reçoit le fichier.
async function ouvrirContrat(c) {
  const fenetre = window.open('', '_blank');
  try {
    const blob = await lireFichier('/portal/espace/contrat?id=' + encodeURIComponent(c.id));
    const url = URL.createObjectURL(blob);
    if (fenetre) fenetre.location.href = url; else window.location.assign(url);
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    if (fenetre) fenetre.close();
    annoncer(e.message, { erreur: true });
  }
}

// ─── Paramètres › Soumissions ─────────────────────────────────────────────
export function carteSoumissionsParametres(stripe = null) {
  const corps = el('div', { class: 'reg-corps' }, el('div', { class: 'reg-l' }, el('p', { class: 'aide-champ', role: 'status' }, 'Chargement des forfaits…')));
  const section = carte('Soumissions', { id: 'pr-soumissions' }, corps);
  const charger = async () => {
    try {
      dessiner(corps, await chargerForfaits(true));
    } catch (e) {
      vider(corps, el('div', { class: 'reg-l' }, el('p', { role: 'alert' }, 'Impossible de charger les forfaits.'),
        el('button', { type: 'button', class: 'bt', on: { click: charger } }, 'Réessayer')));
    }
  };
  charger();
  return section;
}

// Enregistre l'ensemble (les forfaits, le dépôt, les taxes) ; l'état sous le bloc dit le résultat
async function sauver(r, changement, etatC) {
  if (etatC) { etatC.className = 'etat-champ'; etatC.textContent = 'Enregistrement…'; }
  try {
    const n = await envoyer('/portal/espace/forfaits', {
      forfaits: r.forfaits, depot_pourcent: r.depot_pourcent, depot_base: r.depot_base, taxes: r.taxes,
      ...(r.delai_depot_h !== undefined ? { delai_depot_h: r.delai_depot_h } : {}), ...changement, cle: hex(8),
    });
    retenir({ ...r, ...n, contrats: contratsDe(n.contrats ? n : r) });
    if (etatC) { etatC.className = 'etat-champ ok'; etatC.textContent = 'Enregistré.'; }
    return cache.r;
  } catch (e) {
    if (etatC) { etatC.className = 'etat-champ err'; etatC.textContent = e.message; } else annoncer(e.message, { erreur: true });
    return null;
  }
}

function dessiner(corps, r) {
  const refaire = n => dessiner(corps, n || cache.r);
  const etatF = el('p', { class: 'etat-champ', 'aria-live': 'polite' });

  // Les forfaits, par catégorie
  const liste = el('div', { class: 'fo-liste' });
  const groupes = parCategorie(r.forfaits);
  if (!groupes.length) liste.append(el('p', { class: 'aide-champ' }, 'Aucun forfait. Ajoutez vos prix habituels : ils se choisissent d’un geste dans une soumission.'));
  for (const [cat, fs] of groupes) {
    liste.append(el('div', { class: 'fo-cat' }, el('h3', { class: 'lb' }, cat),
      el('ul', { class: 'fo-ul' }, fs.map(f => el('li', { class: 'fo-l' },
        el('div', { class: 'fo-c' }, el('b', null, f.nom),
          el('small', null, [f.inclus, `durée ${dureeTexte(f.duree_min)}`, f.heure_sup_cents ? `${argent(f.heure_sup_cents)} l’heure en plus` : ''].filter(Boolean).join(', '))),
        el('span', { class: 'fo-prix num' }, argent(f.prix_cents)),
        el('button', { type: 'button', class: 'bt q', 'aria-label': `Modifier le forfait ${f.nom}`, on: { click: () => editer(r, f, refaire) } }, 'Modifier'))))));
  }
  const ajouter = el('button', { type: 'button', class: 'bt', disabled: (r.forfaits || []).length >= FORFAITS_MAX, on: { click: () => editer(r, null, refaire) } }, icone('ajout'), 'Ajouter un forfait');
  const source = r.source === 'fiche' ? el('p', { class: 'aide-champ' }, 'Forfaits de départ préparés avec vous. Modifiez-les à votre goût : vos changements sont gardés.') : null;

  // Dépôt demandé, en %
  const pct = el('input', { class: 'entree fo-pct', id: 'pr-depot-pct', type: 'number', inputmode: 'numeric', min: '0', max: '100', step: '1', value: String(r.depot_pourcent || 0), 'aria-describedby': 'pr-depot-pct-aide' });
  const etatP = el('p', { class: 'etat-champ', 'aria-live': 'polite' });
  pct.addEventListener('change', async () => {
    const v = Number(pct.value);
    if (!Number.isInteger(v) || v < 0 || v > 100) { etatP.className = 'etat-champ err'; etatP.textContent = 'Un nombre entier de 0 à 100.'; return; }
    await sauver(cache.r, { depot_pourcent: v }, etatP);
  });

  // Ce pourcentage se calcule avant les taxes, ou sur le total
  const segBase = el('fieldset', { class: 'champ seg-champ' }, el('legend', { class: 'lb' }, 'Dépôt calculé'),
    el('div', { class: 'seg' }, [['avant_taxes', 'Avant taxes'], ['total', 'Avec taxes']].map(([v, t]) => el('label', null,
      el('input', { type: 'radio', name: 'pr-depot-base', value: v, checked: v === (r.depot_base || 'total') }), t))));
  const etatB = el('p', { class: 'etat-champ', 'aria-live': 'polite' });
  segBase.addEventListener('change', e => sauver(cache.r, { depot_base: e.target.value }, etatB));

  // Taxes par défaut
  const seg = el('fieldset', { class: 'champ seg-champ' }, el('legend', { class: 'lb' }, 'Taxes par défaut'),
    el('div', { class: 'seg' }, TAXES.map(([v, t]) => el('label', null, el('input', { type: 'radio', name: 'pr-taxes-so', value: v, checked: v === (r.taxes || 'aucune') }), t))));
  const etatT = el('p', { class: 'etat-champ', 'aria-live': 'polite' });
  seg.addEventListener('change', e => sauver(cache.r, { taxes: e.target.value }, etatT));

  // Dépôt pas payé à temps : le travail s'annule tout seul (24 h avant hors saison, 1 semaine en haute saison)
  const DELAIS = { 0: 'Jamais', 24: '24 h avant', 48: '48 h avant', 72: '3 jours avant', 168: '1 semaine avant' };
  const delai = el('select', { class: 'entree', id: 'pr-delai-depot', 'aria-describedby': 'pr-delai-depot-aide' },
    (r.delais_depot_h || [0, 24, 48, 72, 168]).map(h => el('option', { value: String(h), selected: h === (r.delai_depot_h ?? 24) }, DELAIS[h] || `${h} h avant`)));
  const etatD = el('p', { class: 'etat-champ', 'aria-live': 'polite' });
  delai.addEventListener('change', () => sauver(cache.r, { delai_depot_h: Number(delai.value) }, etatD));
  const blocDelai = r.delai_depot_h === undefined ? null : el('div', { class: 'reg-l' }, el('div', { class: 'champ' },
    el('label', { for: 'pr-delai-depot' }, 'Sans dépôt, annuler le travail'), delai,
    el('p', { class: 'aide-champ', id: 'pr-delai-depot-aide' }, 'Si le dépôt n’est pas payé à temps, le travail s’annule. Vous êtes averti la veille, et le client a toujours au moins 24 h pour payer. Vaut pour les prochaines soumissions.'), etatD));

  vider(corps,
    el('div', { class: 'reg-l' }, el('span', { class: 'lb' }, 'Forfaits'), source, liste, el('div', null, ajouter), etatF),
    el('div', { class: 'reg-l' }, el('div', { class: 'champ' }, el('label', { for: 'pr-depot-pct' }, 'Dépôt demandé'),
      el('div', { class: 'fo-pct-l' }, pct, el('span', { 'aria-hidden': 'true' }, '%')),
      el('p', { class: 'aide-champ', id: 'pr-depot-pct-aide' }, '0 : aucun dépôt. Un changement vaut pour les prochaines soumissions.'), etatP),
      r.depot_base ? [segBase, etatB] : null),
    blocDelai,
    el('div', { class: 'reg-l' }, seg, etatT),
    blocContrats(r, refaire));
}

// Ajouter ou modifier un forfait (une feuille) ; « Retirer » dans la même feuille
function editer(r0, f, refaire) {
  const r = (cache && cache.r) || r0;
  const categories = [...new Set((r.forfaits || []).map(x => x.categorie).filter(Boolean))];
  const metier = demenageur() ? ['Déménagement', '2 déménageurs'] : ['Entretien', 'Entretien annuel'];
  ouvrirFeuille({
    titre: f ? 'Modifier le forfait' : 'Nouveau forfait', fermer: 'Annuler',
    construire(corps, feuille) {
      const liste = el('datalist', { id: 'fo-cats' }, categories.map(c => el('option', { value: c })));
      const cat = el('input', { class: 'entree', id: 'fo-cat', maxlength: '40', autocomplete: 'off', list: 'fo-cats', value: f ? f.categorie : (categories[0] || ''), placeholder: `Ex. : ${metier[0]}` });
      const nom = el('input', { class: 'entree', id: 'fo-nom', maxlength: '60', autocomplete: 'off', value: f ? f.nom : '', placeholder: `Ex. : ${metier[1]}` });
      const inclus = el('input', { class: 'entree', id: 'fo-inclus', maxlength: '80', autocomplete: 'off', value: (f && f.inclus) || '', placeholder: 'Ex. : 3 h incluses' });
      const prix = el('input', { class: 'entree', id: 'fo-prix', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', value: f ? argent(f.prix_cents).replace(/\s\$$/, '') : '' });
      const sup = el('input', { class: 'entree', id: 'fo-sup', inputmode: 'decimal', autocomplete: 'off', placeholder: 'Aucune', value: f && f.heure_sup_cents ? argent(f.heure_sup_cents).replace(/\s\$$/, '') : '' });
      const actuelle = f ? f.duree_min : 60;
      const valeurs = DUREES.includes(actuelle) ? DUREES : [...DUREES, actuelle].sort((a, b) => a - b);
      const duree = el('select', { class: 'entree', id: 'fo-duree' }, valeurs.map(v => el('option', { value: String(v), selected: v === actuelle }, dureeTexte(v))));
      const err = erreurBloc();
      const montant = entree => el('div', { class: 'montant-entree' }, entree, el('span', { 'aria-hidden': 'true' }, '$'));
      const ecrire = async (forfaits, b, message) => {
        boutonOccupe(b, true);
        const n = await sauver(r, { forfaits }, null);
        boutonOccupe(b, false);
        if (!n) return;
        annoncer(message, { discret: true });
        feuille.fermer();
        refaire(n);
      };
      const enregistrer = el('button', { type: 'submit', class: 'bt p plein' }, f ? 'Enregistrer le forfait' : 'Ajouter le forfait');
      const form = el('form', { class: 'pile-f', novalidate: true, on: { submit: async e => {
        e.preventDefault();
        montrerErreur(err, '');
        const p = lireMontant(prix.value);
        const s = sup.value.trim() ? lireMontant(sup.value) : 0;
        const probleme = !cat.value.trim() ? `Écrivez la catégorie (ex. : ${metier[0]}).`
          : !nom.value.trim() ? 'Écrivez le nom du forfait.'
            : p === null || p < 100 || p > 100000000 ? 'Le prix doit être entre 1,00 $ et 1 000 000,00 $.'
              : s === null || s < 0 || s > 100000000 ? 'Le prix de l’heure supplémentaire n’est pas valide.' : '';
        if (probleme) { montrerErreur(err, probleme); return; }
        const nouveau = {
          id: f ? f.id : 'fo_' + hex(4), categorie: cat.value.trim().slice(0, 40), nom: nom.value.trim().slice(0, 60),
          prix_cents: p, inclus: inclus.value.trim().slice(0, 80), heure_sup_cents: s, duree_min: Number(duree.value),
        };
        const forfaits = f ? r.forfaits.map(x => (x.id === f.id ? nouveau : x)) : [...(r.forfaits || []), nouveau];
        await ecrire(forfaits, enregistrer, f ? 'Forfait enregistré.' : 'Forfait ajouté.');
      } } },
      liste,
      champ('fo-cat', 'Catégorie', cat),
      champ('fo-nom', 'Nom', nom),
      champ('fo-inclus', 'Inclus (facultatif)', inclus),
      el('div', { class: 'fo-duo' }, champ('fo-prix', 'Prix avant taxes', montant(prix)), champ('fo-sup', 'Heure supplémentaire', montant(sup))),
      champ('fo-duree', 'Durée prévue', duree, el('p', { class: 'aide-champ' }, 'Sert à vérifier l’agenda et à proposer l’heure de fin de l’équipe.')),
      err,
      el('div', { class: 'rangee-bt' }, enregistrer,
        f ? el('button', { type: 'button', class: 'bt plein danger', on: { click: async e => {
          const b = e.currentTarget;
          await ecrire(r.forfaits.filter(x => x.id !== f.id), b, 'Forfait retiré.');
        } } }, 'Retirer ce forfait') : null));
      for (const x of [prix, sup]) x.addEventListener('blur', () => { const c = lireMontant(x.value); if (c !== null && x.value.trim()) x.value = argent(c).replace(/\s\$$/, ''); });
      corps.append(form);
    },
  });
}

// ─── Les contrats (PDF), joints aux soumissions envoyées ensuite ───
function lireDataUrl(fichier) {
  return new Promise((ok, non) => {
    const l = new FileReader();
    l.onload = () => ok(String(l.result || ''));
    l.onerror = () => non(new Error('Le fichier n’a pas pu être lu.'));
    l.readAsDataURL(fichier);
  });
}
async function commencePdf(fichier) {
  const debut = new Uint8Array(await fichier.slice(0, 5).arrayBuffer());
  return String.fromCharCode(...debut) === '%PDF-';
}

const AIDE_CONTRAT = 'Il est joint au lien de la soumission : le client doit le lire et l’accepter avant d’accepter la soumission. 3 Mo au plus.';

// Un seul service : un seul contrat. Plusieurs : chacun le sien, et le forfait choisi décide lequel part.
function blocContrats(r, refaire) {
  const contrats = contratsDe(r), services = [];
  for (const x of [...parCategorie(r.forfaits).map(([cat]) => cat), ...contrats.map(c => c.categorie)]) {
    if (x && !services.some(y => cleService(y) === cleService(x))) services.push(x);
  }
  if (services.length < 2 && !contrats.some(c => c.categorie)) {
    return el('div', { class: 'reg-l' }, el('span', { class: 'lb' }, 'Contrat (PDF)'),
      contratExact(contrats, '') ? null : el('p', { class: 'aide-champ' }, 'Aucun contrat. ' + AIDE_CONTRAT),
      ligneContrat(r, '', refaire));
  }
  return el('div', { class: 'reg-l' }, el('span', { class: 'lb' }, 'Contrats (PDF)'),
    el('p', { class: 'aide-champ' }, 'Le contrat suit le service du forfait choisi. ' + AIDE_CONTRAT),
    el('div', { class: 'fo-liste' }, [...services, ''].map(cat => el('div', { class: 'fo-cat fo-service' }, el('h3', { class: 'lb' }, cat || AUTRES_SERVICES),
      contratExact(contrats, cat) ? null : el('p', { class: 'aide-champ' }, cat ? 'Aucun contrat.' : 'Aucun contrat. Il sert aux services qui n’ont pas le leur.'),
      ligneContrat(r, cat, refaire)))));
}

function ligneContrat(r, categorie, refaire) {
  const contrats = contratsDe(r), c = contratExact(contrats, categorie);
  const pour = categorie ? ` : ${categorie}` : '';
  const garder = contrat => retenir({ ...((cache && cache.r) || r), contrats: [...contratsDe((cache && cache.r) || r).filter(x => cleService(x.categorie) !== cleService(categorie)), ...(contrat ? [{ ...contrat, categorie }] : [])] });
  const etatC = el('p', { class: 'etat-champ', 'aria-live': 'polite' });
  const entree = el('input', { type: 'file', accept: 'application/pdf,.pdf', class: 'sr', tabindex: '-1', 'aria-hidden': 'true' });
  const choisir = el('button', { type: 'button', class: 'bt', 'aria-label': `${c ? 'Remplacer' : 'Téléverser'} le contrat${pour}`, on: { click: () => entree.click() } }, icone('export'), c ? 'Remplacer' : 'Téléverser');
  entree.addEventListener('change', async () => {
    const fichier = entree.files && entree.files[0];
    entree.value = '';
    if (!fichier) return;
    etatC.className = 'etat-champ err';
    if (fichier.size > CONTRAT_MAX) { etatC.textContent = 'Le contrat doit faire 3 Mo au plus.'; return; }
    if (!(await commencePdf(fichier))) { etatC.textContent = 'Ce fichier n’est pas un PDF.'; return; }
    boutonOccupe(choisir, true);
    etatC.className = 'etat-champ';
    etatC.textContent = 'Téléversement…';
    try {
      const url = await lireDataUrl(fichier);
      const pdf = url.replace(/^data:[^;,]*;base64,/, 'data:application/pdf;base64,');
      const n = await envoyer('/portal/espace/contrat', { nom: fichier.name.slice(0, 120), pdf, categorie, cle: hex(8) }, { delai: 120000 });
      refaire(garder(n.contrat));
      annoncer('Contrat enregistré. Il sera joint aux prochaines soumissions.');
    } catch (e) {
      etatC.className = 'etat-champ err';
      etatC.textContent = e.message;
      if (!etatC.isConnected) annoncer(e.message, { erreur: true });      // un autre téléversement a redessiné la carte
      boutonOccupe(choisir, false);
    }
  });
  const retirer = async () => {
    const reste = categorie && contratExact(contrats, '');
    const oui = await confirmer({ titre: 'Retirer le contrat' + pour, texte: (reste ? `Les prochaines soumissions partiront avec le contrat « ${AUTRES_SERVICES} ».` : 'Les prochaines soumissions partiront sans ce contrat.') + ' Celles déjà envoyées gardent le leur.', oui: 'Retirer le contrat', non: 'Garder le contrat', danger: true });
    if (!oui) return;
    try {
      await envoyer('/portal/espace/contrat/retirer', { categorie, cle: hex(8) });
      refaire(garder(null));
      annoncer('Contrat retiré.', { discret: true });
    } catch (e) { annoncer(e.message, { erreur: true }); }
  };
  return el('div', { class: 'fo-ct' },
    c ? el('div', { class: 'fo-c' }, el('b', { class: 'fo-nom-f' }, c.nom || 'contrat.pdf'),
      el('small', null, [c.taille ? tailleTexte(c.taille) : '', c.quand ? `ajouté le ${jourMois(c.quand)}` : ''].filter(Boolean).join(', '))) : null,
    el('div', { class: 'fo-bts' },
      c ? el('button', { type: 'button', class: 'bt', 'aria-label': 'Voir le contrat' + pour, on: { click: () => ouvrirContrat(c) } }, icone('formulaire'), 'Voir') : null,
      choisir,
      c ? el('button', { type: 'button', class: 'bt danger', 'aria-label': 'Retirer le contrat' + pour, on: { click: retirer } }, 'Retirer') : null),
    entree, etatC);
}

// La carte Stripe affiche « Mode test » quand la clé de la plateforme est une clé de test
export function badgeModeTest(cible) {
  if (etat.stripeTest !== undefined) { if (etat.stripeTest) cible.append(el('span', { class: 'st so' }, 'Mode test')); return; }
  lire('/portal/espace/stripe').then(s => {
    etat.stripeTest = !!(s && s.mode_test);
    if (etat.stripeTest && document.contains(cible)) cible.append(el('span', { class: 'st so' }, 'Mode test'));
  }, () => { /* sans réponse : rien à montrer */ });
}

// ─── Les montants (les mêmes arrondis que le serveur : TPS 5 %, TVQ 9,975 %, au cent) ───
export const arrondi = (n, d) => Math.floor((2 * n + d) / (2 * d));
// Le dépôt d'office : le pourcentage du commerce, avant taxes ou sur le total (même calcul que le serveur)
export const depotAuto = (t, fo) => arrondi((fo.depot_base === 'avant_taxes' ? t.sous_total_cents : t.total_cents) * fo.depot_pourcent, 100);
export const depotTexte = fo => `${fo.depot_pourcent}\u00a0%${fo.depot_base === 'avant_taxes' && fo.taxes !== 'aucune' ? ' avant taxes' : ''}`;
export function montantAvecTaxes(cents, taxes) {
  if (taxes === 'aucune') return { sous_total_cents: cents, tps_cents: 0, tvq_cents: 0, total_cents: cents };
  const base = taxes === 'incluses' ? arrondi(cents * 100000, 114975) : cents;
  const tps = arrondi(base * 5, 100), tvq = arrondi(base * 9975, 100000);
  const total = taxes === 'incluses' ? cents : cents + tps + tvq;
  return { sous_total_cents: total - tps - tvq, tps_cents: tps, tvq_cents: tvq, total_cents: total };
}

// ─── Choisir un forfait (Nouvelle soumission, Demande de paiement) ─────────
// Le bouton « Forfait » qui déploie la liste, et le pas − / + des heures supplémentaires.
// surChoix({ forfait, heures }, choisi) à chaque changement : forfait null = le choix libre ; choisi = pris dans la liste
// (sinon, les heures seulement). montrerHeures(n) : les heures ont changé ailleurs, sans surChoix.
export function selecteurForfait({ forfaits, surChoix, libreTexte = 'Service sur mesure', id = null }) {
  const groupes = parCategorie(forfaits);
  if (!groupes.length) return null;
  let choisi = null, heures = 0;
  const valeur = el('span', { class: 'so-fo-val' }, 'Choisir');
  const bouton = el('button', { type: 'button', class: 'so-fo-bouton', id, 'aria-haspopup': 'listbox', 'aria-expanded': 'false' },
    el('span', { class: 'so-fo-lb' }, 'Forfait'), valeur, icone('haut-bas'));
  const avertir = nouveau => surChoix({ forfait: choisi, heures: choisi && choisi.heure_sup_cents ? heures : 0 }, nouveau);
  const pasValeur = el('output', { class: 'so-pas-v num', 'aria-live': 'polite' }, '0');
  const pasPrix = el('small', { class: 'num' });
  const montrerHeures = n => {
    heures = Math.max(0, Math.min(24, Math.round(n) || 0));
    pasValeur.textContent = String(heures);
    moins.disabled = heures <= 0;
  };
  const regler = n => { montrerHeures(n); avertir(false); };
  const moins = el('button', { type: 'button', class: 'so-pas-b', 'aria-label': 'Une heure de moins', disabled: true, on: { click: () => regler(heures - 1) } }, '−');
  const plusUn = el('button', { type: 'button', class: 'so-pas-b', 'aria-label': 'Une heure de plus', on: { click: () => regler(heures + 1) } }, '+');
  const blocPas = el('div', { class: 'so-pas', hidden: true },
    el('span', { class: 'so-pas-lb' }, 'Heures supplémentaires', pasPrix), el('div', { class: 'so-pas-c' }, moins, pasValeur, plusUn));
  const opts = [];
  const choisir = f => {
    choisi = f;
    for (const [b, x] of opts) b.setAttribute('aria-selected', String(x === f));
    valeur.textContent = f ? `${f.nom}, ${argent(f.prix_cents)}` : libreTexte;
    valeur.classList.toggle('choisi', !!f);
    blocPas.hidden = !(f && f.heure_sup_cents);
    if (f && f.heure_sup_cents) pasPrix.textContent = `${argent(f.heure_sup_cents)} l’heure`;
    montrerHeures(f && f.heure_sup_cents ? heures : 0);
    avertir(true);
  };
  const option = (f, contenu) => {
    const b = el('button', { type: 'button', class: 'so-menu-o' + (f ? '' : ' so-menu-libre'), role: 'option', 'aria-selected': 'false', on: { click: () => { fermer(true); choisir(f); } } }, contenu);
    opts.push([b, f]);
    return b;
  };
  const menu = el('div', { class: 'so-menu', role: 'listbox', 'aria-label': 'Forfaits', hidden: true },
    el('div', { class: 'so-menu-g' }, option(null, [el('span', { class: 'so-menu-coche' }, icone('check')), el('span', { class: 'so-menu-nom' }, libreTexte)])),
    groupes.map(([cat, fs]) => el('div', { class: 'so-menu-g', role: 'group', 'aria-label': cat },
      el('div', { class: 'so-menu-cat', 'aria-hidden': 'true' }, cat),
      fs.map(f => option(f, [el('span', { class: 'so-menu-coche' }, icone('check')), el('span', { class: 'so-menu-nom' }, f.nom),
        el('span', { class: 'so-menu-prix num' }, argent(f.prix_cents))])))));
  const options = () => [...menu.querySelectorAll('.so-menu-o')];
  const dehors = e => { if (!menu.contains(e.target) && !bouton.contains(e.target)) fermer(false); };
  // Le menu s'arrête avant le bouton principal de la feuille, jamais par-dessus. S'il défile, sa dernière ligne s'estompe.
  const suite = () => menu.classList.toggle('suite', menu.scrollTop + menu.clientHeight < menu.scrollHeight - 4);
  menu.addEventListener('scroll', suite, { passive: true });
  function placer() {
    menu.classList.remove('suite');
    menu.style.maxHeight = '';
    const corps = menu.closest('.feuille__corps');
    const pied = corps && [...corps.querySelectorAll('.bt.p')].filter(x => x.getClientRects().length).pop();
    const bas = pied && (pied.closest('.pied-colle') || pied);
    const colle = !!bas && getComputedStyle(bas).position === 'sticky';
    const place = () => bas.getBoundingClientRect().top - bouton.getBoundingClientRect().bottom - 14;
    let haut = parseFloat(getComputedStyle(menu).maxHeight) || 440;
    if (bas) {
      const manque = Math.min(haut, menu.scrollHeight) - place();
      if (colle && manque > 0) corps.scrollTop += Math.min(manque, bouton.getBoundingClientRect().top - corps.getBoundingClientRect().top - 8);   // « Forfait » monte pour laisser la place
      haut = Math.min(haut, Math.max(190, place()));
    }
    if (menu.scrollHeight > haut) {
      const milieux = options().map(o => o.offsetTop + o.offsetHeight / 2).filter(y => y <= haut);
      if (milieux.length) haut = milieux[milieux.length - 1];
    }
    menu.style.maxHeight = `${Math.round(haut)}px`;
    menu.scrollTop = 0;
    suite();
    if (!colle) menu.scrollIntoView({ block: 'nearest' });
  }
  function ouvrir() {
    menu.hidden = false;
    placer();
    bouton.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => menu.classList.add('ouvert'));
    const o = options().find(x => x.getAttribute('aria-selected') === 'true') || options()[0];
    if (o) o.focus({ preventScroll: true });
    document.addEventListener('pointerdown', dehors, true);
  }
  function fermer(rendreFocus) {
    if (menu.hidden) return;
    menu.classList.remove('ouvert');
    menu.hidden = true;
    bouton.setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', dehors, true);
    if (rendreFocus) bouton.focus({ preventScroll: true });
  }
  bouton.addEventListener('click', () => (menu.hidden ? ouvrir() : fermer(true)));
  menu.addEventListener('keydown', e => {
    const os = options(), i = os.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fermer(true); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = os[(i + (e.key === 'ArrowDown' ? 1 : -1) + os.length) % os.length]; if (n) n.focus(); }
    else if (e.key === 'Tab') fermer(false);
  });
  return { noeud: el('div', { class: 'champ so-forfait' }, el('div', { class: 'so-fo-ancre' }, bouton, menu), blocPas), bouton, montrerHeures, choisir };
}
