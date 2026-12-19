// Les forfaits de soumission du commerce, le dépôt demandé, les taxes par défaut et le contrat PDF
// (GET/POST /portal/espace/forfaits, POST /portal/espace/contrat, …/contrat/retirer, GET /portal/espace/contrat).
// Paramètres › Soumissions les règle ; la feuille « Nouvelle soumission » (soumission.js) les lit.
// Le patron change tout lui-même : les valeurs de départ viennent de la fiche du commerce (source « fiche »).
import { el, vider, icone, carte, ouvrirFeuille, annoncer, argent, lireMontant, hex, confirmer, boutonOccupe, jourMois } from './ui.js';
import { lire, envoyer, lireFichier } from './api.js';
import { etat } from './etat.js';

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

// Ouvre le contrat du commerce (PDF) dans un nouvel onglet : la fenêtre s'ouvre tout de suite (sinon le
// navigateur la bloque après l'attente), puis reçoit le fichier.
export async function ouvrirContrat() {
  const fenetre = window.open('', '_blank');
  try {
    const blob = await lireFichier('/portal/espace/contrat');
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
      forfaits: r.forfaits, depot_pourcent: r.depot_pourcent, taxes: r.taxes, ...changement, cle: hex(8),
    });
    retenir({ ...r, ...n, contrat: n.contrat !== undefined ? n.contrat : r.contrat });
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
          el('small', null, [f.inclus, `durée ${dureeTexte(f.duree_min)}`, f.heure_sup_cents ? `${argent(f.heure_sup_cents)} l’heure en plus` : ''].filter(Boolean).join(' · '))),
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

  // Taxes par défaut
  const seg = el('fieldset', { class: 'champ seg-champ' }, el('legend', { class: 'lb' }, 'Taxes par défaut'),
    el('div', { class: 'seg' }, TAXES.map(([v, t]) => el('label', null, el('input', { type: 'radio', name: 'pr-taxes-so', value: v, checked: v === (r.taxes || 'aucune') }), t))));
  const etatT = el('p', { class: 'etat-champ', 'aria-live': 'polite' });
  seg.addEventListener('change', e => sauver(cache.r, { taxes: e.target.value }, etatT));

  vider(corps,
    el('div', { class: 'reg-l' }, el('span', { class: 'lb' }, 'Forfaits'), source, liste, el('div', null, ajouter), etatF),
    el('div', { class: 'reg-l' }, el('div', { class: 'champ' }, el('label', { for: 'pr-depot-pct' }, 'Dépôt demandé'),
      el('div', { class: 'fo-pct-l' }, pct, el('span', { 'aria-hidden': 'true' }, '%')),
      el('p', { class: 'aide-champ', id: 'pr-depot-pct-aide' }, 'Du total de la soumission, taxes comprises. 0 : aucun dépôt.'), etatP)),
    el('div', { class: 'reg-l' }, seg, etatT),
    blocContrat(r, refaire));
}

// Ajouter ou modifier un forfait (une feuille) ; « Retirer » dans la même feuille
function editer(r0, f, refaire) {
  const r = (cache && cache.r) || r0;
  const categories = [...new Set((r.forfaits || []).map(x => x.categorie).filter(Boolean))];
  ouvrirFeuille({
    titre: f ? 'Modifier le forfait' : 'Nouveau forfait', fermer: 'Annuler',
    construire(corps, feuille) {
      const liste = el('datalist', { id: 'fo-cats' }, categories.map(c => el('option', { value: c })));
      const cat = el('input', { class: 'entree', id: 'fo-cat', maxlength: '40', autocomplete: 'off', list: 'fo-cats', value: f ? f.categorie : (categories[0] || ''), placeholder: 'Ex. : Déménagement' });
      const nom = el('input', { class: 'entree', id: 'fo-nom', maxlength: '60', autocomplete: 'off', value: f ? f.nom : '', placeholder: 'Ex. : 2 déménageurs' });
      const inclus = el('input', { class: 'entree', id: 'fo-inclus', maxlength: '80', autocomplete: 'off', value: (f && f.inclus) || '', placeholder: 'Ex. : 3 h incluses' });
      const prix = el('input', { class: 'entree', id: 'fo-prix', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', value: f ? argent(f.prix_cents).replace(/\s\$$/, '') : '' });
      const sup = el('input', { class: 'entree', id: 'fo-sup', inputmode: 'decimal', autocomplete: 'off', placeholder: 'Aucune', value: f && f.heure_sup_cents ? argent(f.heure_sup_cents).replace(/\s\$$/, '') : '' });
      const actuelle = f ? f.duree_min : 60;
      const valeurs = DUREES.includes(actuelle) ? DUREES : [...DUREES, actuelle].sort((a, b) => a - b);
      const duree = el('select', { class: 'entree', id: 'fo-duree' }, valeurs.map(v => el('option', { value: String(v), selected: v === actuelle }, dureeTexte(v))));
      const err = el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
      const champ = (id, libelle, entree, aide = null) => el('div', { class: 'champ' }, el('label', { for: id }, libelle), entree, aide);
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
        err.hidden = true;
        const p = lireMontant(prix.value);
        const s = sup.value.trim() ? lireMontant(sup.value) : 0;
        const probleme = !cat.value.trim() ? 'Écrivez la catégorie (ex. : Déménagement).'
          : !nom.value.trim() ? 'Écrivez le nom du forfait.'
            : p === null || p < 100 || p > 100000000 ? 'Le prix doit être entre 1,00 $ et 1 000 000,00 $.'
              : s === null || s < 0 || s > 100000000 ? 'Le prix de l’heure supplémentaire n’est pas valide.' : '';
        if (probleme) { err.textContent = probleme; err.hidden = false; return; }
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
      champ('fo-duree', 'Durée prévue', duree, el('p', { class: 'aide-champ' }, 'Sert à vérifier l’agenda quand vous choisissez ce forfait.')),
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

// ─── Le contrat (PDF) : un par commerce, joint aux soumissions envoyées ensuite ───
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

function blocContrat(r, refaire) {
  const c = r.contrat;
  const etatC = el('p', { class: 'etat-champ', 'aria-live': 'polite' });
  const entree = el('input', { type: 'file', accept: 'application/pdf,.pdf', class: 'sr', id: 'pr-contrat-f', tabindex: '-1', 'aria-hidden': 'true' });
  const choisir = el('button', { type: 'button', class: 'bt', on: { click: () => entree.click() } }, icone('export'), c ? 'Remplacer' : 'Téléverser le contrat');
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
      const n = await envoyer('/portal/espace/contrat', { nom: fichier.name.slice(0, 120), pdf, cle: hex(8) }, { delai: 120000 });
      const contrat = n.contrat || { nom: fichier.name, taille: fichier.size, quand: new Date().toISOString() };
      refaire(retenir({ ...r, contrat }));
      annoncer('Contrat enregistré. Il sera joint aux prochaines soumissions.');
    } catch (e) {
      etatC.className = 'etat-champ err';
      etatC.textContent = e.message;
      boutonOccupe(choisir, false);
    }
  });
  const retirer = async () => {
    const oui = await confirmer({ titre: 'Retirer le contrat', texte: 'Les prochaines soumissions partiront sans contrat. Celles déjà envoyées gardent le leur.', oui: 'Retirer le contrat', non: 'Garder le contrat', danger: true });
    if (!oui) return;
    try {
      await envoyer('/portal/espace/contrat/retirer', { cle: hex(8) });
      refaire(retenir({ ...r, contrat: null }));
      annoncer('Contrat retiré.', { discret: true });
    } catch (e) { annoncer(e.message, { erreur: true }); }
  };
  return el('div', { class: 'reg-l' },
    el('span', { class: 'lb' }, 'Contrat (PDF)'),
    c ? el('div', { class: 'fo-contrat' }, el('div', { class: 'fo-c' }, el('b', { class: 'fo-nom-f' }, c.nom || 'contrat.pdf'),
      el('small', null, [c.taille ? tailleTexte(c.taille) : '', c.quand ? `ajouté le ${jourMois(c.quand)}` : ''].filter(Boolean).join(' · '))))
      : el('p', { class: 'aide-champ' }, 'Aucun contrat. Il est joint au lien de la soumission : le client doit le lire et l’accepter avant d’accepter la soumission. 3 Mo au plus.'),
    el('div', { class: 'fo-bts' },
      c ? el('button', { type: 'button', class: 'bt', on: { click: ouvrirContrat } }, icone('formulaire'), 'Voir') : null,
      choisir,
      c ? el('button', { type: 'button', class: 'bt danger', on: { click: retirer } }, 'Retirer') : null),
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
