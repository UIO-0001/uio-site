// La soumission en ligne : la carte « Soumissions » de la fiche d'un client (ses soumissions, leur statut,
// Demander le dépôt, Relancer, et « ⋯ » : Copier le lien, Annuler) et la feuille « Nouvelle soumission » (lignes,
// taxes, dépôt, validité, note, envoi par courriel, par Messages ou par lien copié). Le serveur
// (soumissions.py) écrit, envoie et suit ; le client décide sur agenceuio.ca/soumission/#<jeton>.
import {
  el, vider, icone, carte, ouvrirFeuille, annoncer, argent, lireMontant, hex, attendre, copier, annoncerCopie,
  ouvrirLien, confirmer, boutonOccupe, jourMois, heure, ecartJours, estOrdi,
} from './ui.js';
import { lire, envoyer } from './api.js';
import { invalider } from './donnees.js';

const LIGNES_MAX = 20;
const NBSP = ' ';
const ETATS = { envoyee: 'so', vue: 'nv', acceptee: 'ac', refusee: 're', annulee: 're', expiree: 'at' };
const ENVOIS = { courriel: 'par courriel', messages: 'par Messages', lien: 'lien copié' };

// ─── Les montants (les mêmes arrondis que le serveur : TPS 5 %, TVQ 9,975 %, au cent) ───
const arrondi = (n, d) => Math.floor((2 * n + d) / (2 * d));

export function totaux(lignes, taxes) {
  const somme = lignes.reduce((t, l) => t + l.total_cents, 0);
  if (taxes === 'en_sus') {
    const tps = arrondi(somme * 5, 100), tvq = arrondi(somme * 9975, 100000);
    return { sous_total_cents: somme, tps_cents: tps, tvq_cents: tvq, total_cents: somme + tps + tvq };
  }
  if (taxes === 'incluses') {
    const hors = arrondi(somme * 100000, 114975);
    const tps = arrondi(hors * 5, 100), tvq = arrondi(hors * 9975, 100000);
    return { sous_total_cents: somme - tps - tvq, tps_cents: tps, tvq_cents: tvq, total_cents: somme };
  }
  return { sous_total_cents: somme, tps_cents: 0, tvq_cents: 0, total_cents: somme };
}

const totalLigne = (prix, qte) => Math.round(prix * qte + 1e-9);
const nombreQte = t => {
  const s = String(t || '').trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n >= 0.01 && n <= 9999 ? n : null;
};
const qteTexte = q => String(q).replace('.', ',');

function champ(id, libelle, entree, aide = null) {
  return el('div', { class: 'champ' }, el('label', { for: id }, libelle), entree, aide);
}

function segment(nom, choix, valeur, libelle) {
  return el('fieldset', { class: 'champ seg-champ' },
    el('legend', { class: 'lb' }, libelle),
    el('div', { class: 'seg' }, choix.map(([v, t]) => el('label', null,
      el('input', { type: 'radio', name: nom, value: v, checked: v === valeur }), t))));
}

const valeurSeg = (racine, nom) => {
  const c = racine.querySelector(`input[name="${nom}"]:checked`);
  return c ? c.value : '';
};

const erreurBloc = () => el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
function montrerErreur(n, message) { n.textContent = message; n.hidden = !message; }

// L'heure d'un événement du fil, comme dans la fiche : « Aujourd’hui, 8 h 30 », « Hier, 16 h », « 4 déc., 9 h 15 »
function quandCourt(d) {
  const n = ecartJours(d);
  if (n === 0) return `Aujourd’hui, ${heure(d)}`;
  if (n === 1) return `Hier, ${heure(d)}`;
  return `${jourMois(d)}, ${heure(d)}`;
}

// Le bouton de la feuille qui se ferme : « Annuler » avant l'envoi, « Fermer » après
function libelleFermer(f, texte) {
  const b = f.d.querySelector('.feuille__tete > .bt');
  if (b) b.textContent = texte;
}

// ─── Le fil de la fiche : les cinq événements d'une soumission ─────────────
export function evenementSoumission(e) {
  let ic = 'formulaire', ton = '', titre = '', detail = null;
  switch (e.sorte) {
    case 'soumission_envoyee':
      ton = 'so'; titre = `Soumission envoyée · ${argent(e.montant_cents)}`; detail = ENVOIS[e.envoi] || null; break;
    case 'soumission_vue':
      ic = 'check'; titre = 'Soumission vue par le client'; break;
    case 'soumission_acceptee':
      ic = 'check'; ton = 'ok'; titre = `Soumission acceptée · ${argent(e.montant_cents)}`;
      detail = [e.nom ? `Acceptée par ${e.nom}` : '', e.depot_cents ? `dépôt de ${argent(e.depot_cents)}` : ''].filter(Boolean).join(' · ') || null;
      break;
    case 'soumission_refusee':
      ic = 'annuler'; titre = `Soumission refusée · ${argent(e.montant_cents)}`; detail = e.raison || null; break;
    case 'soumission_annulee':
      ic = 'annuler'; titre = 'Soumission annulée'; break;
    default:
      return null;
  }
  return el('li', { class: 'ev' },
    el('span', { class: 'pt' + (ton ? ' ' + ton : ''), 'aria-hidden': 'true' }, icone(ic)),
    el('div', { class: 'ev__c' },
      el('div', { class: 'ev__l1' }, el('b', null, titre), el('time', { datetime: e.quand }, quandCourt(e.quand))),
      detail ? el('div', { class: 'ev__d' }, detail) : null));
}

// ─── La carte de la fiche ──────────────────────────────────────────────────
export function carteSoumissions(r, recharger) {
  const c = r.client;
  const corps = el('div', { class: 'so-corps' });
  const section = carte('Soumissions', { id: 'f-soumissions' }, corps);
  const dessiner = d => {
    const liste = d.soumissions || [];
    const nouvelle = () => nouvelleSoumission({ personne: c, donnees: d, apres: recharger });
    const bouton = el('button', { type: 'button', class: 'bt', dataset: { garde: 'so' }, on: { click: nouvelle } },
      icone('formulaire'), 'Nouvelle soumission');
    vider(corps,
      liste.map(s => ligneSoumission(s, c, d, recharger)),
      el('div', { class: 'bloc' }, el('div', { class: 'boutons' }, bouton)));
    section.hidden = false;
    // Un dépôt à demander est la suite : « Envoyer une demande de paiement » de la fiche cède le geste principal
    if (liste.some(s => s.peut && s.peut.demander_depot)) {
      const grille = section.closest('.f-grille');
      const dp = grille && grille.querySelector('[data-garde="dp"].p');
      if (dp) dp.classList.remove('p');
    }
  };
  const charger = async () => {
    const attente = el('p', { class: 'aide-champ', role: 'status' }, 'Chargement des soumissions…');
    vider(corps, attente);
    try {
      dessiner(await lire('/portal/espace/soumissions?id=' + encodeURIComponent(c.id)));
    } catch (e) {
      const refaire = el('button', { type: 'button', class: 'bt', on: { click: charger } }, 'Réessayer');
      vider(corps, el('div', { class: 'bloc' },
        el('p', { role: 'alert' }, 'Impossible de charger les soumissions.'), refaire));
    }
  };
  charger();
  return section;
}

function ligneSoumission(s, c, d, recharger) {
  const t = jourMois(s.quand);
  const lignes = [
    el('p', { class: 'paie-d' }, `Envoyée le ${t} · ${ENVOIS[s.envoi] || ''} · valide jusqu’au ${jourMois(s.validite + 'T12:00:00-05:00')}`),
  ];
  if (s.vue_le && s.etat !== 'envoyee') lignes.push(el('p', { class: 'paie-d' }, `Vue le ${jourMois(s.vue_le)}`));
  if (s.etat === 'acceptee') lignes.push(el('p', { class: 'paie-d' }, `Acceptée le ${jourMois(s.decide_le)} par `, el('b', null, s.accepte_nom)));
  if (s.etat === 'refusee') lignes.push(el('p', { class: 'paie-d' }, `Refusée le ${jourMois(s.decide_le)}` + (s.raison ? ` · ${s.raison}` : '')));
  if (s.depot_cents) {
    const dp = s.depot;
    lignes.push(el('p', { class: 'paie-d' }, `Dépôt de ${argent(s.depot_cents)}` +
      (dp ? ` · ${dp.etat === 'paye' ? 'payé' : 'demandé'}` : (s.etat === 'acceptee' ? ' · à demander' : ''))));
  }
  if ((s.relances || []).length) lignes.push(el('p', { class: 'paie-d' }, `Relancée le ${s.relances.map(x => jourMois(x)).join(' et le ')}`));
  const boutons = el('div', { class: 'boutons' });
  const occupe = async (b, fn) => {
    boutonOccupe(b, true);
    try { await fn(); } catch (x) { annoncer(x.message, { erreur: true }); } finally { boutonOccupe(b, false); }
  };
  if (s.peut && s.peut.demander_depot) {
    boutons.append(el('button', { type: 'button', class: 'bt p', on: { click: () => demanderDepot({ soumission: s, personne: c, apres: recharger }) } }, icone('argent'), 'Demander le dépôt'));
  }
  if (s.peut && s.peut.relancer) {
    boutons.append(el('button', {
      type: 'button', class: 'bt', on: {
        click: e => occupe(e.currentTarget, async () => {
          const x = await envoyer('/portal/espace/soumission/relancer', { id: s.id, cle: hex(8) });
          invalider();
          if (x.sms_url) { ouvrirLien(x.sms_url); annoncer('Relance prête dans Messages.'); } else annoncer('Relance envoyée par courriel.');
          recharger();
        }),
      },
    }, icone('envoyer'), 'Relancer'));
  }
  const plus = el('button', {
    type: 'button', class: 'bt ic', 'aria-label': `Autres actions, soumission de ${argent(s.total_cents)}`, title: 'Autres actions', 'aria-haspopup': 'dialog',
    on: { click: () => menuSoumission(s, c, recharger) },
  }, icone('plus'));
  return el('div', { class: 'bloc so-ligne' },
    el('div', { class: 'so-tete' }, el('div', { class: 'paie-montant num' }, argent(s.total_cents)), plus),
    el('div', { class: 'paie-l' }, el('span', { class: 'st ' + (ETATS[s.etat] || 'at') }, s.libelle)),
    lignes, boutons.children.length ? boutons : null);
}

// « ⋯ » d'une soumission : Copier le lien, Annuler la soumission
function menuSoumission(s, c, recharger) {
  const annuler = async () => {
    const oui = await confirmer({ titre: 'Annuler la soumission', texte: `${argent(s.total_cents)} · ${c.nom}. Le lien ne fonctionnera plus.`, oui: 'Annuler la soumission', non: 'Garder la soumission', danger: true });
    if (!oui) return;
    try { await envoyer('/portal/espace/soumission/annuler', { id: s.id, cle: hex(8) }); invalider(); annoncer('Soumission annulée.'); recharger(); } catch (x) { annoncer(x.message, { erreur: true }); }
  };
  ouvrirFeuille({
    titre: 'Soumission', sous: `${argent(s.total_cents)} · ${c.nom}`, focusChamp: false,
    construire(corps, f) {
      corps.append(el('div', { class: 'rangee-bt' },
        el('button', { type: 'button', class: 'bt plein', on: { click: async () => { annoncerCopie(await copier(s.lien), 'Lien copié.'); f.fermer(); } } }, 'Copier le lien'),
        s.peut && s.peut.annuler ? el('button', { type: 'button', class: 'bt plein danger', on: { click: () => { f.fermer(); annuler(); } } }, 'Annuler la soumission') : null));
    },
  });
}

// ─── Demander le dépôt (soumission acceptée, aucune demande encore) ────────
function demanderDepot({ soumission, personne, apres }) {
  let fait = false;
  ouvrirFeuille({
    titre: 'Demander le dépôt', sous: `${argent(soumission.depot_cents)} · ${personne.nom}`, focusChamp: false, fermer: 'Annuler',
    apres: () => { if (fait && apres) apres(); },
    construire(corps, f) {
      const err = erreurBloc();
      const zone = el('div', { class: 'rangee-bt' });
      const bouton = el('button', { type: 'button', class: 'bt p plein', on: { click: async e => {
        const b = e.currentTarget;                       // après un « await », e.currentTarget est vide
        boutonOccupe(b, true);
        try {
          const r = await envoyer('/portal/espace/soumission/depot', { id: soumission.id, cle: hex(8) });
          invalider();
          fait = true;
          vider(zone);
          f.titre('Dépôt demandé');
          libelleFermer(f, 'Fermer');
          const suite = [];
          if (r.courriel) {
            suite.push(el('button', { type: 'button', class: 'bt plein', on: { click: async x => {
              const bc = x.currentTarget;
              boutonOccupe(bc, true);
              try {
                const env = await envoyer('/portal/espace/fusion/paiement/courriel', { id: r.demande.id, courriel: r.courriel, cle: hex(8) });
                annoncer(`Demande envoyée par courriel à ${env.a}.`);
              } catch (z) { montrerErreur(err, z.message); } finally { boutonOccupe(bc, false); }
            } } }, icone('courriel'), 'Envoyer par courriel'));
          }
          if (r.sms_url) suite.push(el('a', { class: 'bt plein', href: r.sms_url }, icone('sms'), 'Ouvrir dans Messages'));
          suite.push(el('button', { type: 'button', class: 'bt plein', on: { click: async () => annoncerCopie(await copier(r.lien), 'Lien copié.') } }, icone('lien'), 'Copier le lien'));
          vider(corps, el('div', { class: 'fait', role: 'status' }, icone('check'), el('div', null, el('b', null, 'Demande de dépôt créée.'), el('span', null, `${argent(r.demande.montant_cents)} · aucun message n’est parti.`))),
            err, el('div', { class: 'rangee-bt' }, ...suite));
        } catch (x) { montrerErreur(err, x.message); } finally { boutonOccupe(b, false); }
      } } }, icone('argent'), 'Créer la demande de dépôt');
      zone.append(bouton);
      corps.append(el('p', null, 'Rien n’est envoyé au client : vous l’envoyez ensuite.'), err, zone);
    },
  });
}

// ─── La feuille « Nouvelle soumission » ────────────────────────────────────
function nouvelleSoumission({ personne, donnees, apres }) {
  const reg = donnees.reglages || {};
  const peut = donnees.peut || {};
  const cle = hex(8);
  let fait = false;
  // Le client, sous le titre : le numéro ne se coupe jamais
  const qui = [personne.nom, personne.tel || personne.courriel].filter(Boolean)
    .flatMap((x, i) => (i ? [' · ', el('span', { class: 'nw' }, x)] : [x]));
  ouvrirFeuille({
    titre: 'Nouvelle soumission', sous: qui, fermer: 'Annuler',
    apres: () => { if (fait && apres) apres(); },
    construire(corps, f) {
      const rangees = el('div', { class: 'so-lignes' });
      const lignes = [];                         // { description, qte, prix, total, noeud }
      const err = erreurBloc();
      const aide = el('p', { class: 'aide-champ', id: 'so-lignes-aide', 'aria-live': 'polite' });
      const grille = el('dl', { class: 'so-totaux', 'aria-live': 'polite' });
      const choixTaxes = segment('so-taxes', [['aucune', 'Aucune'], ['en_sus', 'En sus'], ['incluses', 'Incluses']], reg.taxes || 'aucune', 'Taxes');
      // Des taxes sans numéros de TPS et de TVQ : le seul rappel de la feuille
      const aideNumeros = !reg.no_tps || !reg.no_tvq
        ? el('p', { class: 'aide-champ', hidden: true }, 'Ajoutez vos numéros de TPS et de TVQ dans ', el('a', { href: '#parametres', on: { click: () => { sessionStorage.setItem('fusion.cible', 'pa-no-tps'); f.fermer(); } } }, 'Paramètres'), '.')
        : null;
      const depot = el('input', { class: 'entree', id: 'so-depot', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', 'aria-describedby': peut.depot ? null : 'so-depot-aide' });
      const validite = el('input', { class: 'entree', id: 'so-validite', type: 'date', value: reg.validite || '' });
      const note = el('textarea', { class: 'entree', id: 'so-note', rows: '3', maxlength: '500' });
      const canaux = [['courriel', 'Courriel'], ...(peut.messages ? [['messages', 'Texto']] : []), ['lien', 'Copier le lien']];
      const choixEnvoi = segment('so-envoi', canaux, personne.courriel ? 'courriel' : (peut.messages ? 'messages' : 'lien'), 'Envoi');
      const courriel = el('input', { class: 'entree', id: 'so-courriel', type: 'email', inputmode: 'email', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false', maxlength: '254', value: personne.courriel || '', placeholder: 'client@exemple.ca' });
      const champCourriel = champ('so-courriel', 'Courriel du client', courriel);
      // Courriel : l'objet se lit d'un coup d'œil ; le courriel entier s'ouvre au besoin
      const sujet = el('div', { class: 'ac-sujet' });
      const cadre = el('div', { class: 'ac-cadre' });
      const apercu = el('div', { class: 'apercu-courriel', hidden: true }, sujet,
        el('details', { class: 'ac-voir' }, el('summary', null, 'Voir le courriel', icone('chev')), cadre));
      const zoneBouton = el('div', { class: 'rangee-bt' });

      const lireDepot = () => { const v = depot.value.trim(); return v ? lireMontant(v) : 0; };
      const lignesValides = () => lignes.map(l => ({ description: l.description.value.trim(), quantite: nombreQte(l.qte.value), prix_cents: l.prix.value.trim() === '' ? null : lireMontant(l.prix.value) }));
      const calcul = () => {
        const v = lignesValides().filter(l => l.description || l.prix_cents !== null).map(l => ({ ...l, total_cents: l.quantite !== null && l.prix_cents !== null ? totalLigne(l.prix_cents, l.quantite) : 0 }));
        return { lignes: v, ...totaux(v, valeurSeg(corps, 'so-taxes') || 'aucune') };
      };

      const dessinerTotaux = () => {
        const t = calcul();
        const taxes = valeurSeg(corps, 'so-taxes');
        const rangs = [['Sous-total', t.sous_total_cents]];
        if (taxes !== 'aucune') rangs.push(['TPS (5 %)', t.tps_cents], ['TVQ (9,975 %)', t.tvq_cents]);
        vider(grille, rangs.map(([l, v]) => el('div', null, el('dt', null, l), el('dd', { class: 'num' }, argent(v)))),
          el('div', { class: 'so-total' }, el('dt', null, 'Total'), el('dd', { class: 'num' }, argent(t.total_cents))));
        if (aideNumeros) aideNumeros.hidden = taxes === 'aucune';
        for (const l of lignes) {
          const v = l.qte.value.trim() && l.prix.value.trim() ? nombreQte(l.qte.value) : null;
          const p = l.prix.value.trim() ? lireMontant(l.prix.value) : null;
          l.total.textContent = v !== null && p !== null ? argent(totalLigne(p, v)) : '';
        }
      };

      const corpsServeur = () => {
        const v = lignesValides();
        return {
          id: personne.id, lignes: v.map(l => ({ description: l.description, quantite: l.quantite === null ? 0 : l.quantite, prix_cents: l.prix_cents === null ? -1 : l.prix_cents })),
          taxes: valeurSeg(corps, 'so-taxes') || 'aucune', depot_cents: lireDepot() || 0, validite: validite.value, note: note.value.trim(),
          envoi: valeurSeg(corps, 'so-envoi'), courriel: courriel.value.trim(), langue: personne.langue === 'en' ? 'en' : 'fr',
        };
      };
      const verifier = () => {
        const v = lignesValides();
        if (!v.length || v.some(l => !l.description)) return 'Ajoutez une description à chaque ligne.';
        if (v.some(l => l.quantite === null)) return 'La quantité doit être entre 0,01 et 9 999.';
        if (v.some(l => l.prix_cents === null || l.prix_cents < 0)) return 'Indiquez un prix par ligne, avec deux décimales au maximum. Séparez les milliers par un espace.';
        const t = calcul();
        if (t.total_cents < 100) return 'Le total doit être d’au moins 1,00 $.';
        const d = lireDepot();
        if (d === null || (d && (d < 100 || d > t.total_cents))) return 'Le dépôt doit être d’au moins 1,00 $ et ne peut dépasser le total.';
        if (!validite.value) return 'Choisissez la date de validité.';
        if (valeurSeg(corps, 'so-envoi') === 'courriel' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(courriel.value.trim())) return 'Écrivez le courriel du client.';
        return '';
      };

      // Aperçu du courriel : dessiné par l'app avec ce que le serveur renvoie (aucun HTML injecté)
      let no = 0;
      const dessinerCourriel = x => {
        if (!x) { vider(cadre); return; }
        const tete = el('div', { class: 'ac-tete' }, x.commerce);
        tete.style.background = x.couleur;
        const bt = el('span', { class: 'ac-bouton' }, x.bouton);
        bt.style.background = x.couleur;
        vider(cadre, el('div', { class: 'ac-page' }, tete, el('div', { class: 'ac-corps' },
          el('p', null, x.bonjour), el('p', null, x.intro),
          el('div', { class: 'so-ap-lignes' }, x.lignes.map(l => el('div', { class: 'so-ap-l' },
            el('span', null, l.description, el('small', null, `${qteTexte(l.quantite)} × ${argent(l.prix_cents)}`)), el('b', { class: 'num' }, argent(l.total_cents))))),
          el('div', { class: 'so-ap-t' },
            el('div', null, el('span', null, 'Sous-total'), el('span', { class: 'num' }, argent(x.sous_total_cents))),
            x.taxes !== 'aucune' ? el('div', null, el('span', null, 'TPS (5 %)'), el('span', { class: 'num' }, argent(x.tps_cents))) : null,
            x.taxes !== 'aucune' ? el('div', null, el('span', null, 'TVQ (9,975 %)'), el('span', { class: 'num' }, argent(x.tvq_cents))) : null,
            el('div', { class: 'so-ap-g' }, el('span', null, 'Total'), el('span', { class: 'num' }, argent(x.total_cents)))),
          x.note ? el('p', { class: 'ac-petit' }, x.note) : null,
          el('p', { class: 'ac-petit' }, x.valide, x.depot ? el('br') : null, x.depot || ''),
          el('div', { class: 'ac-centre' }, bt, el('div', { class: 'ac-petit' }, x.lien_note)),
          x.numeros ? el('p', { class: 'ac-petit' }, x.numeros) : null,
          el('p', { class: 'ac-question' }, x.question), el('p', null, x.merci, el('br'), el('b', null, x.signature)))));
      };
      const majApercu = attendre(async () => {
        const n = ++no;
        if (valeurSeg(corps, 'so-envoi') !== 'courriel') return;
        const probleme = verifier();
        if (probleme && probleme !== 'Écrivez le courriel du client.') {
          sujet.textContent = 'Complétez les lignes pour voir le courriel.';
          dessinerCourriel(null);
          return;
        }
        try {
          const r = await envoyer('/portal/espace/soumission/apercu', { ...corpsServeur(), courriel: courriel.value.trim() || personne.courriel || 'apercu@exemple.ca' });
          if (n !== no) return;
          sujet.textContent = 'Objet : ' + r.sujet;
          dessinerCourriel(r.parties);
          montrerErreur(err, '');
        } catch (e) {
          if (n !== no) return;
          sujet.textContent = 'Aperçu indisponible.';
          dessinerCourriel(null);
          montrerErreur(err, e.message);
        }
      }, 400);

      const maj = () => { dessinerTotaux(); majApercu(); };

      // Une ligne : description, quantité, prix, total, retirer
      const ajouterLigne = (valeurs = {}) => {
        if (lignes.length >= LIGNES_MAX) { aide.textContent = `Une soumission a ${LIGNES_MAX} lignes au plus.`; return; }
        const i = lignes.length + 1;
        const description = el('input', { class: 'entree', id: `so-d${i}-${hex(2)}`, maxlength: '120', autocomplete: 'off', value: valeurs.description || '', 'aria-label': 'Description de la ligne' });
        const qte = el('input', { class: 'entree', inputmode: 'decimal', autocomplete: 'off', value: valeurs.quantite || '1', 'aria-label': 'Quantité' });
        const prix = el('input', { class: 'entree', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', value: valeurs.prix || '', 'aria-label': 'Prix unitaire' });
        const total = el('span', { class: 'so-l-total num', 'aria-live': 'polite' });
        const retirer = el('button', { type: 'button', class: 'bt q so-retirer', 'aria-label': 'Retirer cette ligne' }, icone('annuler'));
        const noeud = el('div', { class: 'so-ligne-f', role: 'group', 'aria-label': `Ligne ${i}` },
          el('div', { class: 'so-d' }, el('span', { class: 'lb' }, 'Description'), description),
          el('div', { class: 'so-q' }, el('span', { class: 'lb' }, 'Quantité'), qte),
          el('div', { class: 'so-p' }, el('span', { class: 'lb' }, 'Prix'), el('div', { class: 'montant-entree' }, prix, el('span', { 'aria-hidden': 'true' }, '$'))),
          el('div', { class: 'so-t' }, el('span', { class: 'lb' }, 'Total'), total), retirer);
        const rec = { description, qte, prix, total, noeud };
        lignes.push(rec);
        rangees.append(noeud);
        for (const x of [description, qte, prix]) x.addEventListener('input', maj);
        prix.addEventListener('blur', () => { const c = lireMontant(prix.value); if (c !== null && prix.value.trim()) prix.value = argent(c).replace(/ \$$/, ''); });
        retirer.addEventListener('click', () => {
          if (lignes.length < 2) return;
          lignes.splice(lignes.indexOf(rec), 1);
          noeud.remove();
          retirer.disabled = true;
          for (const l of lignes) l.noeud.querySelector('.so-retirer').hidden = lignes.length < 2;
          maj();
        });
        for (const l of lignes) l.noeud.querySelector('.so-retirer').hidden = lignes.length < 2;
        aide.textContent = '';
        return description;
      };

      const termine = (r, mode) => {
        fait = true;
        invalider();
        f.titre(mode === 'courriel' ? 'Soumission envoyée' : 'Soumission créée');
        libelleFermer(f, 'Fermer');
        const suite = [];
        if (r.sms_url) suite.push(el('a', { class: 'bt plein', href: r.sms_url }, icone('sms'), 'Ouvrir dans Messages'));
        suite.push(el('button', { type: 'button', class: 'bt plein', on: { click: async () => annoncerCopie(await copier(r.lien), 'Lien copié.') } }, icone('lien'), 'Copier le lien'));
        const message = mode === 'courriel' ? `Soumission envoyée par courriel à ${r.courriel}.`
          : mode === 'messages' ? 'Soumission prête dans Messages.' : 'Soumission créée. Le lien est prêt à copier.';
        vider(corps, el('div', { class: 'fait', role: 'status' }, icone('check'), el('div', null, el('b', null, message), el('span', null, `${argent(r.soumission.total_cents)} · ${personne.nom}`))),
          r.texte ? el('div', { class: 'apercu-sms' }, r.texte) : null,
          el('div', { class: 'rangee-bt' }, ...suite));
      };

      const envoyerSoumission = async e => {
        const probleme = verifier();
        if (probleme) { montrerErreur(err, probleme); return; }
        const b = e.currentTarget;
        boutonOccupe(b, true);
        montrerErreur(err, '');
        try {
          const demande = corpsServeur();
          const r = await envoyer('/portal/espace/soumission', { ...demande, cle });
          if (r.sms_url) ouvrirLien(r.sms_url);
          else if (demande.envoi === 'lien') annoncerCopie(await copier(r.lien), 'Lien copié.');
          termine(r, demande.envoi);
        } catch (x) {
          montrerErreur(err, x.message);
        } finally {
          boutonOccupe(b, false);
        }
      };
      const action = el('button', { type: 'button', class: 'bt p plein', on: { click: envoyerSoumission } });
      zoneBouton.append(action);

      const majEnvoi = () => {
        const mode = valeurSeg(corps, 'so-envoi');
        const libelle = { courriel: 'Envoyer par courriel', messages: 'Préparer le texto', lien: 'Créer et copier le lien' };
        vider(action, icone(mode === 'lien' ? 'lien' : mode === 'messages' ? 'sms' : 'envoyer'), libelle[mode] || 'Créer la soumission');
        champCourriel.hidden = mode !== 'courriel';
        apercu.hidden = mode !== 'courriel';
        majApercu();
      };

      corps.append(
        el('div', { class: 'champ' }, el('span', { class: 'lb' }, 'Lignes'), rangees, aide,
          el('button', { type: 'button', class: 'bt q', on: { click: () => { const d = ajouterLigne(); if (d) d.focus(); } } }, icone('ajout'), 'Ajouter une ligne')),
        choixTaxes, aideNumeros,
        el('div', { class: 'champ so-t-champ' }, el('span', { class: 'lb' }, 'Totaux'), grille),
        champ('so-depot', 'Dépôt à l’acceptation (facultatif)', el('div', { class: 'montant-entree' }, depot, el('span', { 'aria-hidden': 'true' }, '$')),
          donnees.peut && donnees.peut.depot ? null : el('p', { class: 'aide-champ', id: 'so-depot-aide' }, 'Sans paiement en ligne : demandez le dépôt ensuite, depuis la fiche.')),
        champ('so-validite', 'Valide jusqu’au', validite),
        champ('so-note', 'Note (facultatif)', note),
        choixEnvoi, champCourriel,
        apercu,
        err, zoneBouton);
      ajouterLigne();
      choixTaxes.addEventListener('change', maj);
      choixEnvoi.addEventListener('change', majEnvoi);
      for (const x of [depot, validite, note, courriel]) x.addEventListener('input', majApercu);
      depot.addEventListener('blur', () => { const c = lireDepot(); if (c) depot.value = argent(c).replace(/ \$$/, ''); });
      dessinerTotaux();
      majEnvoi();
    },
  });
}

export { estOrdi, NBSP };
