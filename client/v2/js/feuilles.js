// Les feuilles (contrat §11) : « Demande de paiement », « Marquer comme payé », « Noter un paiement
// reçu », « Virement Interac reçu », « Modifier le statut », « Nouveau dossier », et les messages que le
// téléphone du patron envoie lui-même (relance et demande d'avis d'un commerce sans textos).
// Chaque feuille : un seul bouton principal (le geste) ; en haut, « Annuler » tant que rien n'est fait,
// « Fermer » une fois le geste fait.
import { etat, demenageur } from './etat.js';
import {
  annoncerCopie,
  el, vider, icone, ouvrirFeuille, annoncer, argent, lireMontant, telephone, hex, attendre, estOrdi,
  quand, jourMois, point, copier, ouvrirLien, STATUTS, prenom, boutonOccupe, champ, segment, valeurSeg, erreurBloc, montrerErreur,
  sansAccents, cleJour, maintenant,
} from './ui.js';
import { lire, envoyer } from './api.js';
import { chargerParametres, invalider } from './donnees.js';
import { texteRelance, texteAvis, lienSms, lienCourriel } from './textes.js';
import { chargerForfaits, selecteurForfait, montantAvecTaxes, depotAuto, depotTexte } from './forfaits.js';

// « 1,234 » ou « 12,5,0 » : on ne devine pas. Le patron réécrit le montant sans ambiguïté.
const messageMontant = v => (String(v || '').trim() && lireMontant(v) === null
  ? 'Montant illisible. Écrivez par exemple 1234,50 ou 1 234,50 (espace pour les milliers).'
  : 'Inscrivez un montant entre 1,00 $ et 100 000,00 $.');

const commerce = () => (etat.compte && etat.compte.entreprise) || '';

// ─── Demande de paiement ───────────────────────────────────────────────────
export async function demandePaiement({ personne, apres = null }) {
  const d = etat.drapeaux || {};
  const parTexto = !!(d.textos && personne.numero && !personne.arret);
  let parametres = null;
  try { parametres = await chargerParametres(); } catch (e) {
    annoncer('Modes de paiement indisponibles. Réessayez avant de créer la demande.', { erreur: true });
    return;
  }
  const aucunMoyen = parametres && !d.carte && !parametres.courriel_interac;
  // Les forfaits du commerce (Paramètres › Soumissions) : un geste remplit le montant et la description
  let fo = null;
  try { fo = await chargerForfaits(); } catch (e) { fo = null; }
  let cle = hex(8);
  let fait = null;
  // Montant, description ou langue changés après une 1re création (courriel raté…) : c'est une autre demande,
  // avec sa propre clé ; l'ancienne reste visible dans Paiements (on ne réenvoie jamais l'ancien montant)
  const nouvelleDemande = () => { if (fait) { fait = null; cle = hex(8); } };

  // Le client, sous le titre : le numéro ne se coupe jamais
  const qui = [personne.nom, personne.tel || telephone(personne.numero) || personne.courriel].filter(Boolean)
    .flatMap((x, i) => (i ? [', ', el('span', { class: 'nw' }, x)] : [x]));
  ouvrirFeuille({
    titre: 'Demande de paiement', sous: qui, fermer: 'Annuler',
    apres: () => { if (fait && apres) apres(fait); },
    construire(corps, f) {
      const montant = el('input', {
        class: 'entree', id: 'dp-montant', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', 'aria-describedby': 'dp-montant-err',
      });
      const description = el('input', { class: 'entree', id: 'dp-desc', maxlength: '80', autocomplete: 'off' });
      const langue = segment('dp-langue', [['fr', 'Français'], ['en', 'English']], personne.langue === 'en' ? 'en' : 'fr', 'Langue du message');
      const apercu = el('div', { class: 'apercu-sms charge', id: 'dp-apercu', 'aria-live': 'polite' }, 'Inscrivez le montant.');
      const err = erreurBloc();
      err.id = 'dp-montant-err';
      const zoneBoutons = el('div', { class: 'rangee-bt' });
      const courriel = el('input', {
        class: 'entree', id: 'dp-courriel', type: 'email', inputmode: 'email', autocapitalize: 'none', autocomplete: 'off',
        spellcheck: 'false', maxlength: '254', value: personne.courriel || '', placeholder: 'client@exemple.ca',
      });
      const champCourriel = champ('dp-courriel', 'Courriel du client', courriel);
      const canaux = parTexto ? [['texto', 'Texto'], ['courriel', 'Courriel']]
        : (!estOrdi() && personne.numero) ? [['messages', 'Messages'], ['courriel', 'Courriel']]
          : [['courriel', 'Courriel'], ['copier', 'Copier le message']];
      const canal0 = parTexto ? 'texto' : (!personne.numero || estOrdi()) ? 'courriel' : 'messages';
      const choixCanal = segment('dp-canal', canaux, canal0, 'Envoyer par');
      const canal = () => valeurSeg(corps, 'dp-canal') || canal0;
      const etiquetteApercu = el('span', { class: 'lb', id: 'dp-apercu-l' }, 'Aperçu du message');
      // Courriel : l'objet se lit d'un coup d'œil ; le courriel entier s'ouvre au besoin
      const sujetCourriel = el('div', { class: 'ac-sujet' });
      const cadreCourriel = el('div', { class: 'ac-cadre' });
      const apercuCourriel = el('div', { class: 'apercu-courriel', hidden: true }, sujetCourriel,
        el('details', { class: 'ac-voir' }, el('summary', null, 'Voir le courriel', icone('chev')), cadreCourriel));
      // Le courriel tel que le client le verra, dessiné par l'app (aucun HTML injecté)
      const dessinerCourriel = x => {
        if (!x) { vider(cadreCourriel); return; }
        const tete = el('div', { class: 'ac-tete' }, x.commerce);
        tete.style.background = x.couleur;
        const bouton = x.carte ? el('span', { class: 'ac-bouton' }, x.carte) : null;
        if (bouton) bouton.style.background = x.couleur;
        const ix = x.interac;
        vider(cadreCourriel, el('div', { class: 'ac-page' },
          tete,
          el('div', { class: 'ac-corps' },
            el('p', null, x.bonjour), el('p', null, x.intro),
            el('div', { class: 'ac-montant' },
              el('div', { class: 'ac-lib' }, x.montant_libelle), el('div', { class: 'ac-somme' }, x.montant),
              x.taxes ? el('div', { class: 'ac-petit' }, x.taxes) : null,
              x.description ? el('div', { class: 'ac-desc' }, x.description) : null),
            bouton ? el('div', { class: 'ac-centre' }, bouton, el('div', { class: 'ac-petit' }, x.securise)) : null,
            ix ? el('div', { class: 'ac-interac' },
              el('div', { class: 'ac-lib' }, ix.titre),
              el('div', { class: 'ac-boite' },
                el('div', null, el('span', null, ix.a), el('b', null, ix.adresse)),
                ix.reference ? el('div', null, el('span', null, ix.ref), el('b', null, ix.reference)) : null),
              el('div', { class: 'ac-petit' }, ix.note)) : null,
            el('p', { class: 'ac-question' }, x.question),
            el('p', null, x.merci, el('br'), el('b', null, x.signature)))));
      };
      let majCanal = () => {};
      let dernierTexte = '';
      let demandeNo = 0;

      const lireCents = () => {
        const c = lireMontant(montant.value);
        return c !== null && c >= 100 && c <= 10000000 ? c : null;
      };
      const corpsDemande = () => ({
        id: personne.id, montant_cents: lireCents(), description: description.value.trim(), langue: valeurSeg(corps, 'dp-langue') || 'fr',
      });

      const majApercu = attendre(async () => {
        const cents = lireCents();
        montant.removeAttribute('aria-invalid');
        if (cents === null) {
          dernierTexte = '';
          apercu.classList.add('charge');
          apercu.textContent = montant.value.trim() ? messageMontant(montant.value) : 'Inscrivez le montant.';
          if (montant.value.trim()) montant.setAttribute('aria-invalid', 'true');
          sujetCourriel.textContent = apercu.textContent;
          dessinerCourriel(null);
          return;
        }
        const no = ++demandeNo;
        if (canal() === 'courriel') {
          try {
            const r = await envoyer('/portal/espace/fusion/paiement/courriel/apercu', corpsDemande());
            if (no !== demandeNo) return;
            sujetCourriel.textContent = 'Objet : ' + (r.sujet || '');
            dessinerCourriel(r.parties);
            apercuCourriel.classList.remove('charge');
            montrerErreur(err, '');
          } catch (e) {
            if (no !== demandeNo) return;
            sujetCourriel.textContent = e.code === 'moyens' ? 'Aucun mode de paiement configuré.' : 'Aperçu indisponible.';
            dessinerCourriel(null);
            montrerErreur(err, e.message);
          }
          return;
        }
        try {
          const r = await envoyer('/portal/espace/paiement/apercu', corpsDemande());
          if (no !== demandeNo) return;
          dernierTexte = r.texte || '';
          apercu.classList.remove('charge');
          apercu.textContent = dernierTexte;
          montrerErreur(err, '');
        } catch (e) {
          if (no !== demandeNo) return;
          apercu.classList.add('charge');
          apercu.textContent = e.code === 'moyens' ? 'Aucun mode de paiement configuré.' : 'Aperçu indisponible.';
          montrerErreur(err, e.message);
        }
      }, 350);
      montant.addEventListener('input', nouvelleDemande);
      description.addEventListener('input', nouvelleDemande);
      langue.addEventListener('change', nouvelleDemande);
      montant.addEventListener('input', majApercu);
      montant.addEventListener('blur', () => {
        const c = lireCents();
        if (c !== null) montant.value = argent(c).replace(/ \$$/, '');
      });
      description.addEventListener('input', majApercu);
      langue.addEventListener('change', majApercu);

      const creer = async (bouton, envoyerTexto) => {
        const cents = lireCents();
        if (cents === null) {
          montant.setAttribute('aria-invalid', 'true');
          montrerErreur(err, messageMontant(montant.value));
          montant.focus();
          return null;
        }
        boutonOccupe(bouton, true);
        try {
          const r = await envoyer('/portal/espace/paiement/demande', { ...corpsDemande(), envoyer: envoyerTexto, cle });
          fait = r;
          invalider();
          return r;
        } catch (e) {
          montrerErreur(err, e.message);
          return null;
        } finally {
          boutonOccupe(bouton, false);
        }
      };

      // La référence Interac ne se montre que si le serveur lit les avis Interac : son texte la contient alors
      const referenceMontree = r => !!(r.reference_lue || (r.texte && r.demande && r.demande.reference && r.texte.includes(r.demande.reference)));
      const termine = (r, message, suite = []) => {
        f.titre('Demande de paiement');
        f.fait();
        const gestes = suite.filter(Boolean);
        vider(corps,
          el('div', { class: 'fait', role: 'status' }, icone('check'),
            el('div', null, el('b', null, message), el('span', null, [argent(r.demande.montant_cents), personne.nom, referenceMontree(r) ? `référence ${r.demande.reference}` : ''].filter(Boolean).join(', ')))),
          r.texte ? el('div', { class: 'apercu-sms' }, r.texte) : null,
          gestes.length ? el('div', { class: 'rangee-bt' }, gestes) : null);
      };

      // Courriel envoyé par le serveur, au nom du commerce, d'un seul clic (sans logiciel de courriel)
      const parCourriel = async e => {
        const a = courriel.value.trim();
        if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(a)) {
          courriel.setAttribute('aria-invalid', 'true');
          montrerErreur(err, 'Écrivez le courriel du client.');
          courriel.focus();
          return;
        }
        courriel.removeAttribute('aria-invalid');
        const bouton = e.currentTarget;
        const r = fait || await creer(bouton, false);
        if (!r) return;
        boutonOccupe(bouton, true);
        try {
          const env = await envoyer('/portal/espace/fusion/paiement/courriel', { id: r.demande.id, courriel: a, cle: cle + 'c' });
          termine({ ...r, texte: '' }, `Demande envoyée par courriel à ${env.a}.`);
        } catch (x) {
          montrerErreur(err, x.message);
        } finally {
          boutonOccupe(bouton, false);
        }
      };

      const BOUTONS = {
        courriel: () => el('button', { type: 'button', class: 'bt p plein', on: { click: parCourriel } }, icone('courriel'), 'Envoyer par courriel'),
        texto: () => el('button', {
          type: 'button', class: 'bt p plein', on: {
            click: async e => {
              const r = await creer(e.currentTarget, true);
              if (r) termine(r, r.deja && r.demande.envoi === 'texto_commerce' ? 'Demande déjà envoyée.' : r.deja ? 'Demande déjà créée.' : 'Demande envoyée par texto.');
            },
          },
        }, icone('envoyer'), 'Envoyer le texto'),
        messages: () => el('button', {
          type: 'button', class: 'bt p plein', on: {
            click: async e => {
              const r = await creer(e.currentTarget, false);
              if (!r) return;
              if (r.sms_url) ouvrirLien(r.sms_url);
              termine(r, 'Message préparé', [
                r.sms_url ? el('a', { class: 'bt plein', href: r.sms_url }, icone('sms'), 'Ouvrir Messages') : null,
                el('button', { type: 'button', class: 'bt plein', on: { click: async () => annoncerCopie(await copier(r.texte), 'Message copié.') } }, icone('copier'), 'Copier le message'),
              ]);
            },
          },
        }, icone('sms'), 'Ouvrir Messages'),
        copier: () => el('button', {
          type: 'button', class: 'bt p plein', on: {
            click: async e => {
              const r = await creer(e.currentTarget, false);
              if (!r) return;
              const ok = await copier(r.texte);
              termine(r, 'Message préparé', [
                ok ? null : el('button', { type: 'button', class: 'bt plein', on: { click: async () => annoncerCopie(await copier(r.texte), 'Message copié.') } }, icone('copier'), 'Copier le message'),
              ]);
            },
          },
        }, icone('copier'), 'Copier le message'),
      };

      majCanal = () => {
        const c = canal();
        champCourriel.hidden = c !== 'courriel';
        apercu.hidden = c === 'courriel';
        apercuCourriel.hidden = c !== 'courriel';
        etiquetteApercu.textContent = { courriel: 'Aperçu du courriel', texto: 'Aperçu du texto' }[c] || 'Aperçu du message';
        vider(zoneBoutons, BOUTONS[c]());
        if (aucunMoyen) for (const b of zoneBoutons.querySelectorAll('button')) b.disabled = true;
        montrerErreur(err, '');
        majApercu();
      };
      choixCanal.addEventListener('change', majCanal);

      // Forfait choisi : montant = prix + heures en plus (+ TPS et TVQ si les prix sont avant taxes), ou le dépôt
      const taxesFo = fo && fo.taxes === 'en_sus' ? 'en_sus' : 'aucune';
      const pctDepot = fo && Number(fo.depot_pourcent) > 0 ? Number(fo.depot_pourcent) : 0;
      let choix = { forfait: null, heures: 0 };
      const detailForfait = el('p', { class: 'aide-champ num', hidden: true });
      const partie = pctDepot ? segment('dp-partie', [['total', 'Total'], ['depot', `Dépôt (${pctDepot} %)`]], 'total', 'Montant demandé') : null;
      if (partie) partie.hidden = true;
      // Son propre prix : le montant tapé part tel quel ; un toucher ajoute les taxes si ses prix sont avant taxes
      const ajoutTaxes = taxesFo === 'en_sus' ? el('button', { type: 'button', class: 'bt q', hidden: true, on: { click: () => {
        const c = lireMontant(montant.value);
        if (!c) { montrerErreur(err, messageMontant(montant.value)); montant.focus(); return; }
        const t = montantAvecTaxes(c, 'en_sus');
        montant.value = argent(t.total_cents).replace(/\s*\$$/, '');
        detailForfait.textContent = `${argent(c)} + TPS ${argent(t.tps_cents)} + TVQ ${argent(t.tvq_cents)} = ${argent(t.total_cents)}`;
        detailForfait.hidden = false;
        ajoutTaxes.hidden = true;
        montant.focus();
        nouvelleDemande();
        majApercu();
      } } }, icone('ajout'), 'Ajouter la TPS et la TVQ') : null;
      if (ajoutTaxes) montant.addEventListener('input', () => {
        if (choix.forfait) return;
        detailForfait.hidden = true;
        ajoutTaxes.hidden = !lireMontant(montant.value);
      });
      let rempli = null;                                       // ce que le forfait a écrit : quitté pour un service sur mesure, il ne reste pas
      const remplir = () => {
        const f = choix.forfait;
        if (partie) partie.hidden = !f;
        detailForfait.hidden = !f;
        if (ajoutTaxes) ajoutTaxes.hidden = true;
        if (!f) {
          if (rempli && montant.value === rempli[0]) montant.value = '';
          if (rempli && description.value === rempli[1]) description.value = '';
          rempli = null;
          nouvelleDemande();
          majApercu();
          return;
        }
        const base = f.prix_cents + choix.heures * (f.heure_sup_cents || 0);
        const t = montantAvecTaxes(base, (fo && fo.taxes) || 'aucune');
        const depot = partie && valeurSeg(corps, 'dp-partie') === 'depot';
        const cents = depot ? depotAuto(t, fo) : t.total_cents;
        const quoi = [f.categorie, f.nom].filter(Boolean).join(', ') + (choix.heures ? ` + ${choix.heures} h` : '');
        montant.value = argent(cents).replace(/\s*\$$/, '');
        description.value = (depot ? `Dépôt de ${pctDepot} % : ${quoi}` : quoi).slice(0, 80);
        rempli = [montant.value, description.value];
        detailForfait.textContent = (taxesFo === 'en_sus'
          ? `${argent(base)} + TPS ${argent(t.tps_cents)} + TVQ ${argent(t.tvq_cents)} = ${argent(t.total_cents)}`
          : `Total ${argent(t.total_cents)}`) + (depot ? `, dépôt de ${depotTexte(fo)} : ${argent(cents)}` : '');
        nouvelleDemande();
        majApercu();
      };
      const selecteur = selecteurForfait({ forfaits: fo && fo.forfaits, surChoix: (c, choisi) => { choix = c; remplir(); if (choisi && !c.forfait) description.focus(); } });
      if (partie) partie.addEventListener('change', remplir);

      corps.append(
        ...(selecteur ? [selecteur.noeud, partie] : []).filter(Boolean),
        champ('dp-montant', 'Montant', el('div', { class: 'montant-entree' }, montant, el('span', { 'aria-hidden': 'true' }, '$')), el('div', null, detailForfait, ajoutTaxes)),
        champ('dp-desc', 'Titre (facultatif)', description),
        langue,
        choixCanal,
        champCourriel,
        el('div', { class: 'champ' }, etiquetteApercu, apercu, apercuCourriel),
        err);
      if (aucunMoyen) {
        corps.append(el('div', { class: 'encart' },
          el('div', { class: 'lb' }, 'Aucun mode de paiement configuré'),
          el('a', { class: 'bt', href: '#parametres/paiements', on: { click: () => f.fermer() } }, 'Configurer les modes de paiement')));
      }
      apercu.setAttribute('aria-labelledby', 'dp-apercu-l');
      corps.append(zoneBoutons);
      majCanal();
    },
  });
}

// ─── Marquer comme payé (un toucher) ───────────────────────────────────────
export const CHOIX_PAYE = [['comptant', 'Comptant'], ['cheque', 'Chèque'], ['interac', 'Virement Interac'], ['carte', 'Carte'], ['autre', 'Autre']];
const MOYEN_TEXTE = { comptant: 'comptant', cheque: 'chèque', interac: 'virement Interac', carte: 'carte', debit: 'débit bancaire', autre: 'autre moyen' };

export function marquerPaye({ dp, nom = '', apres = null }) {
  const cle = hex(8);
  let resultat = null;
  ouvrirFeuille({
    titre: 'Marquer comme payé', fermer: 'Annuler',
    sous: [nom || dp.nom, argent(dp.montant_cents)].filter(Boolean).join(', '),
    apres: () => { if (resultat && apres) apres(resultat); },
    construire(corps, f) {
      const err = erreurBloc();
      const liste = el('div', { class: 'choix-liste', role: 'group', 'aria-label': 'Moyen de paiement' },
        CHOIX_PAYE.map(([moyen, libelle]) => el('button', {
          type: 'button', class: 'choix', on: {
            click: async e => {
              const b = e.currentTarget;
              for (const x of liste.querySelectorAll('button')) x.disabled = true;
              b.classList.add('occupe');
              try {
                const r = await envoyer('/portal/espace/paiement/paye', { id: dp.id, moyen, cle });
                resultat = r;
                invalider();
                const avis = { envoye: ' Demande d’avis Google envoyée.', prevu: ' Demande d’avis Google prévue demain, 10 h.' }[r.avis] || '';
                annoncer(`Paiement noté : ${argent(dp.montant_cents)} (${MOYEN_TEXTE[moyen]}).${avis}`, avisApres(r));
                f.fermer();
              } catch (x) {
                montrerErreur(err, x.message);
                for (const y of liste.querySelectorAll('button')) y.disabled = false;
                b.classList.remove('occupe');
              }
            },
          },
        }, el('span', null, libelle), icone('chev'))));
      corps.append(liste, err);
    },
  });
}

// ─── Noter un paiement reçu sans demande (comptant le jour même, chèque…) ──
// Rien ne part au client. Le montant d'abord, puis un toucher sur le moyen de paiement.
export function noterPaiement({ personne, apres = null }) {
  const cle = hex(8);
  let resultat = null;
  ouvrirFeuille({
    titre: 'Noter un paiement reçu', fermer: 'Annuler',
    sous: personne.nom || '',
    apres: () => { if (resultat && apres) apres(resultat); },
    construire(corps, f) {
      const montant = el('input', {
        class: 'entree', id: 'np-montant', inputmode: 'decimal', autocomplete: 'off', placeholder: '0,00', 'aria-describedby': 'np-err',
      });
      const description = el('input', { class: 'entree', id: 'np-desc', maxlength: '80', autocomplete: 'off' });
      const err = erreurBloc();
      err.id = 'np-err';
      const lireCents = () => {
        const c = lireMontant(montant.value);
        return c !== null && c >= 100 && c <= 10000000 ? c : null;
      };
      montant.addEventListener('blur', () => {
        const c = lireCents();
        if (c !== null) montant.value = argent(c).replace(/ \$$/, '');
      });
      montant.addEventListener('input', () => { montant.removeAttribute('aria-invalid'); montrerErreur(err, ''); });
      const liste = el('div', { class: 'choix-liste', role: 'group', 'aria-labelledby': 'np-moyen-l' },
        CHOIX_PAYE.map(([moyen, libelle]) => el('button', {
          type: 'button', class: 'choix', on: {
            click: async e => {
              const cents = lireCents();
              if (cents === null) {
                montant.setAttribute('aria-invalid', 'true');
                montrerErreur(err, messageMontant(montant.value));
                montant.focus();
                return;
              }
              const b = e.currentTarget;
              for (const x of liste.querySelectorAll('button')) x.disabled = true;
              b.classList.add('occupe');
              try {
                const r = await envoyer('/portal/espace/paiement/noter', {
                  id: personne.id, montant_cents: cents, moyen, description: description.value.trim(), cle,
                });
                resultat = r;
                invalider();
                const avis = { envoye: ' Demande d’avis Google envoyée.', prevu: ' Demande d’avis Google prévue demain, 10 h.' }[r.avis] || '';
                annoncer(`Paiement noté : ${argent(cents)} (${MOYEN_TEXTE[moyen]}).${avis}`, avisApres(r));
                f.fermer();
              } catch (x) {
                montrerErreur(err, x.message);
                for (const y of liste.querySelectorAll('button')) y.disabled = false;
                b.classList.remove('occupe');
              }
            },
          },
        }, el('span', null, libelle), icone('chev'))));
      corps.append(
        el('p', { class: 'paie-d' }, 'Rien n’est envoyé au client.'),
        champ('np-montant', 'Montant', el('div', { class: 'montant-entree' }, montant, el('span', { 'aria-hidden': 'true' }, '$'))),
        champ('np-desc', 'Description (facultatif)', description),
        el('div', { class: 'champ' }, el('span', { class: 'lb', id: 'np-moyen-l' }, 'Reçu en'), liste),
        err);
    },
  });
}

// ─── Virement Interac reçu ─────────────────────────────────────────────────
const demandeTexte = d => `${d.nom}, ${argent(d.montant_cents)}, demandée le ${jourMois(d.quand)}`;
export function virementInterac({ ip, apres = null }) {
  const cle = hex(8);
  let change = false;
  ouvrirFeuille({
    titre: 'Vérifier le virement Interac', fermer: 'Annuler',
    apres: () => { if (change && apres) apres(); },
    construire(corps, f) {
      const err = erreurBloc();
      let choisie = ip.demande ? ip.demande.id : '';
      const recap = el('div', { class: 'recap' },
        el('div', null, el('span', null, 'Montant'), el('b', { class: 'num' }, argent(ip.montant_cents))),
        el('div', null, el('span', null, 'De'), el('b', null, ip.de || '—')),
        el('div', null, el('span', null, 'Reçu'), el('b', null, quand(ip.quand))),
        ip.message ? el('div', null, el('span', null, 'Message'), el('b', null, ip.message)) : null,
        ip.reference_interac ? el('div', null, el('span', null, 'Référence Interac'), el('b', null, ip.reference_interac)) : null,
        el('div', null, el('span', null, 'Demande'), el('b', { id: 'ip-demande' },
          ip.demande ? demandeTexte(ip.demande) : 'Aucune demande correspondante')));
      const confirmerBt = el('button', { type: 'button', class: 'bt p plein', disabled: !choisie }, icone('check'), 'Confirmer le dépôt au compte');
      const associer = el('div', { class: 'associer', hidden: true });
      const associerBt = el('button', { type: 'button', class: 'bt q plein', 'aria-expanded': 'false' }, 'Associer à une autre demande');
      const ignorerBt = el('button', { type: 'button', class: 'bt q plein danger' }, 'Ignorer');

      confirmerBt.addEventListener('click', async () => {
        if (!choisie) return;
        boutonOccupe(confirmerBt, true);
        try {
          await envoyer('/portal/espace/interac/confirmer', { id: ip.id, demande: choisie, cle });
          change = true;
          invalider();
          annoncer(`Virement confirmé : ${argent(ip.montant_cents)}${ip.de ? ` de ${ip.de}` : ''}.`);
          f.fermer();
        } catch (e) {
          montrerErreur(err, e.message);
          boutonOccupe(confirmerBt, false);
        }
      });
      associerBt.addEventListener('click', async () => {
        const ouvert = associer.hidden;
        associer.hidden = !ouvert;
        associerBt.setAttribute('aria-expanded', String(ouvert));
        if (!ouvert || associer.dataset.charge) return;
        associer.dataset.charge = '1';
        vider(associer, el('p', { class: 'aide-champ', role: 'status' }, 'Recherche des demandes de paiement ouvertes…'));
        try {
          const r = await lire('/portal/espace/paiements?vue=a_recevoir');
          const ouvertes = (r.demandes || []).filter(x => ['demande', 'retard', 'a_confirmer', 'attente'].includes(x.etat));
          ouvertes.sort((a, b) => (Math.abs(a.montant_cents - ip.montant_cents) - Math.abs(b.montant_cents - ip.montant_cents)) || (Date.parse(b.quand) - Date.parse(a.quand)));
          if (!ouvertes.length) { vider(associer, el('p', { class: 'aide-champ' }, 'Aucune demande de paiement ouverte.')); return; }
          vider(associer, el('fieldset', { class: 'champ' }, el('legend', { class: 'lb' }, 'Demandes ouvertes'),
            el('div', { class: 'choix-liste radios' }, ouvertes.map(x => el('label', null,
              el('input', {
                type: 'radio', name: 'ip-dp', value: x.id, checked: x.id === choisie,
                on: { change: () => { choisie = x.id; confirmerBt.disabled = false; document.getElementById('ip-demande').textContent = demandeTexte(x); } },
              }),
              el('span', null, x.nom), el('small', { class: 'num' }, `${argent(x.montant_cents)}, ${jourMois(x.quand)}`))))));
        } catch (e) {
          delete associer.dataset.charge;
          vider(associer, el('p', { class: 'erreur-champ' }, e.message));
        }
      });
      ignorerBt.addEventListener('click', async () => {
        boutonOccupe(ignorerBt, true);
        try {
          await envoyer('/portal/espace/interac/ignorer', { id: ip.id, cle });
          change = true;
          invalider();
          annoncer('Virement ignoré.', { discret: true });
          f.fermer();
        } catch (e) {
          montrerErreur(err, e.message);
          boutonOccupe(ignorerBt, false);
        }
      });
      corps.append(recap, el('p', { class: 'aide-champ' }, 'Vérifiez le dépôt dans votre compte bancaire avant de confirmer le paiement.'), err, el('div', { class: 'rangee-bt' }, confirmerBt, associerBt, associer, ignorerBt));
    },
  });
}

// ─── Modifier le statut (un toucher) ───────────────────────────────────────
export function modifierStatut({ client, apres = null }) {
  const cle = hex(8);
  let resultat = null;
  ouvrirFeuille({
    titre: 'Modifier le statut', fermer: 'Annuler',
    sous: client.nom,
    apres: () => { if (resultat && apres) apres(resultat); },
    construire(corps, f) {
      const err = erreurBloc();
      const liste = el('div', { class: 'choix-liste', role: 'group', 'aria-label': 'Statut' },
        Object.entries(STATUTS).map(([k, s]) => el('button', {
          type: 'button', class: 'choix', 'aria-current': k === client.statut ? 'true' : null, on: {
            click: async e => {
              if (k === client.statut) { f.fermer(); return; }
              const b = e.currentTarget;
              for (const x of liste.querySelectorAll('button')) x.disabled = true;
              b.classList.add('occupe');
              try {
                resultat = await envoyer('/portal/espace/client/statut', { id: client.id, statut: k, cle });
                invalider();
                annoncer(`Statut modifié : ${s.long}.`);
                f.fermer();
              } catch (x) {
                montrerErreur(err, x.message);
                for (const y of liste.querySelectorAll('button')) y.disabled = false;
                b.classList.remove('occupe');
              }
            },
          },
        }, el('span', { class: 'st ' + s.cls }, s.long), k === client.statut ? el('small', null, 'Statut actuel') : icone('chev'))));
      corps.append(liste, err);
    },
  });
}

// ─── Modifier la fiche (2026-12-23) : nom, coordonnées et détails de la demande, en un seul « Enregistrer » ───
// demande : l'événement « demande » de la fiche (sa liste [libellé, valeur]) ; le patron corrige les valeurs (une
// adresse mal écrite), jamais les libellés. Seul ce qui a changé part au serveur : une fiche restée ouverte sur un autre
// appareil ne défait rien. Rien n'est envoyé au client. versDemande : ouverte par « Modifier » de la carte Demande.
// deplacer(soumission, détails corrigés) : la date a changé, mais la soumission garde la sienne, qui décide de l'horaire.
const DETAIL_MAX = 500;
function entreeDetail(id, valeur) {
  const v = valeur === '—' ? '' : String(valeur || '');
  const commun = { class: 'entree', id, autocomplete: 'off', value: v };
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return el('input', { type: 'date', ...commun });      // la date du formulaire : le calendrier
  return v.length > 60 ? el('textarea', { ...commun, maxlength: DETAIL_MAX, rows: '3', dir: 'auto' })
    : el('input', { ...commun, maxlength: DETAIL_MAX, dir: 'auto' });
}
export function modifierFiche({ client, demande = null, apres = null, versDemande = false, deplacer = null }) {
  let resultat = null;
  const f = ouvrirFeuille({
    titre: 'Modifier la fiche', fermer: 'Annuler', sous: client.nom, focusChamp: false,
    apres: () => { if (resultat && apres) apres(resultat); },
    construire(corps, feuille) {
      // Un client sans nom porte son numéro, son courriel ou « Client » : ce n'est pas un nom à corriger
      const nomConnu = [client.tel, client.courriel, 'Client'].includes(client.nom) ? '' : client.nom || '';
      const nom = el('input', { class: 'entree', id: 'mf-nom', maxlength: '120', autocomplete: 'off', autocapitalize: 'words', dir: 'auto', value: nomConnu });
      const tel = el('input', { class: 'entree', id: 'mf-tel', type: 'tel', maxlength: '40', autocomplete: 'off', inputmode: 'tel', value: client.tel || '' });
      const courriel = el('input', { class: 'entree', id: 'mf-courriel', type: 'email', maxlength: '254', autocomplete: 'off', inputmode: 'email', autocapitalize: 'none', spellcheck: 'false', value: client.courriel || '' });
      const details = (demande && demande.details) || [];
      const entrees = details.map(([, v], i) => entreeDetail('mf-d' + i, v));
      const avant = new Map([nom, tel, courriel, ...entrees].map(x => [x, x.value.trim()]));
      const change = x => x.value.trim() !== avant.get(x);
      const err = erreurBloc();
      const bouton = el('button', { type: 'submit', class: 'bt p plein' }, 'Enregistrer');
      const form = el('form', { class: 'pile', novalidate: true },
        champ('mf-nom', 'Nom du client', nom),
        champ('mf-tel', 'Téléphone', tel),
        champ('mf-courriel', 'Courriel', courriel),
        details.length ? el('fieldset', { class: 'pile mf-demande' },
          el('legend', { class: 'lb', tabindex: '-1', autofocus: versDemande }, 'Demande'),
          el('p', { class: 'aide-champ' }, 'Corrigez ce qui est mal écrit. Le client ne reçoit rien.'),
          details.map(([l], i) => champ('mf-d' + i, l, entrees[i]))) : null,
        err, bouton);
      const refuser = (x, message) => { x.setAttribute('aria-invalid', 'true'); montrerErreur(err, message); x.focus(); };
      form.addEventListener('submit', async e => {
        e.preventDefault();
        montrerErreur(err, '');
        for (const x of [nom, tel, courriel]) x.removeAttribute('aria-invalid');
        if (nomConnu && !nom.value.trim()) { refuser(nom, 'Écrivez le nom du client.'); return; }
        if ((change(tel) || change(courriel)) && !tel.value.trim() && !courriel.value.trim()) {
          refuser(change(tel) ? tel : courriel, 'Gardez au moins un numéro de téléphone ou un courriel.');
          return;
        }
        const envoi = {};
        if (change(nom)) envoi.nom = nom.value.trim();
        if (change(tel)) envoi.telephone = tel.value.trim();
        if (change(courriel)) envoi.courriel = courriel.value.trim();
        const lignes = details.map(([l], i) => [i, l, entrees[i].value.trim()]).filter(([i]) => change(entrees[i]));
        if (lignes.length) Object.assign(envoi, { demande: demande.id, details: lignes });
        if (!Object.keys(envoi).length) { feuille.fermer(); return; }           // rien n'a changé
        boutonOccupe(bouton, true);
        try {
          resultat = await envoyer('/portal/espace/client/modifier', { id: client.id, ...envoi });
          invalider();
          // La date du travail a changé, mais la soumission ou des employés gardent l'ancienne : le dire, avec le chemin pour y aller
          const [jour] = resultat.equipes || [], s = resultat.soumission;
          if (s && deplacer) {
            const corrigee = details.map(([l], i) => [l, entrees[i].value]);
            annoncer(point(`Fiche enregistrée. La soumission garde le ${jourMois(s.travail.date)}`), {
              duree: 12000, action: { libelle: 'Changer la date', fn: () => deplacer(s, corrigee) } });
          } else if (jour) {
            annoncer(`Fiche enregistrée. Le ${jourMois(jour)}, une équipe est encore placée chez ce client.`, {
              duree: 12000, action: { libelle: 'Voir', fn: () => { location.hash = '#employes/demenagements/' + jour; } } });
          } else annoncer('Fiche enregistrée.');
          feuille.fermer();
        } catch (x) {
          montrerErreur(err, x.message);
          boutonOccupe(bouton, false);
        }
      });
      corps.append(form);
    },
  });
  const legende = versDemande && f.corps.querySelector('.mf-demande');
  if (legende) legende.scrollIntoView({ block: 'start' });
}

// ─── Nouveau dossier (un client et ses travaux) ────────────────────────────
// Avec des forfaits (Paramètres › Soumissions) : on en choisit un, avec la date du travail, et « Créer et préparer
// la soumission » ouvre la soumission déjà remplie. Le travail n'entre dans l'horaire qu'au dépôt payé.
export function nouveauClient({ apres = null }) {
  const cle = 'aj_' + hex(8);
  let resultat = null;
  let suite = null;                                     // la soumission à ouvrir une fois la feuille fermée
  ouvrirFeuille({
    titre: 'Nouveau dossier', fermer: 'Annuler',
    apres: () => {
      if (resultat && suite) { suite(resultat); return; }
      if (resultat && apres) apres(resultat);
    },
    construire(corps, f) {
      const nom = el('input', { class: 'entree', id: 'nc-nom', maxlength: '120', autocomplete: 'off', required: true, autocapitalize: 'words', dir: 'auto' });
      const tel = el('input', { class: 'entree', id: 'nc-tel', type: 'tel', maxlength: '40', autocomplete: 'off', inputmode: 'tel' });
      const courriel = el('input', { class: 'entree', id: 'nc-courriel', type: 'email', maxlength: '254', autocomplete: 'off', inputmode: 'email', autocapitalize: 'none', spellcheck: 'false' });
      const besoin = el('input', { class: 'entree', id: 'nc-besoin', maxlength: '120', autocomplete: 'off' });
      const deux = demenageur();
      const adresse = (id, ph) => el('input', { class: 'entree', id, maxlength: '200', autocomplete: 'off', placeholder: ph });
      const ram = adresse('nc-ramassage', 'Facultatif');
      const dep = deux ? adresse('nc-depot', 'Facultatif') : null;
      // Les forfaits du commerce (chargés en arrière-plan ; sans forfaits, la feuille reste comme avant)
      let forfait = null;
      const zoneForfait = el('div', { class: 'pile' });
      const tDate = el('input', { class: 'entree', id: 'nc-t-date', type: 'date', min: cleJour(maintenant()), 'aria-label': 'Jour du travail' });
      const tHeure = el('input', { class: 'entree', id: 'nc-t-heure', type: 'time', step: '900', 'aria-label': 'Heure du travail' });
      const blocDate = el('fieldset', { class: 'champ so-travail', hidden: true }, el('legend', { class: 'lb' }, 'Date du travail'),
        el('div', { class: 'so-quand' }, tDate, tHeure),
        el('p', { class: 'aide-champ' }, 'Le travail entre dans l’horaire quand le dépôt est payé.'));
      const err = erreurBloc();
      const bouton = el('button', { type: 'submit', class: 'bt p plein' }, 'Créer le dossier');
      const majBouton = () => {
        blocDate.hidden = !forfait;
        bouton.textContent = forfait ? 'Créer et préparer la soumission' : 'Créer le dossier';
        if (forfait && !besoin.value.trim()) besoin.placeholder = forfait.nom;
        else besoin.placeholder = '';
      };
      chargerForfaits().then(fo => {
        const sel = fo && selecteurForfait({ forfaits: fo.forfaits, libreTexte: 'Sans forfait', id: 'nc-forfait', surChoix: ({ forfait: x }, choisi) => { if (choisi) { forfait = x; majBouton(); } } });
        if (!sel || !zoneForfait.isConnected) return;
        const pas = sel.noeud.querySelector('.so-pas');      // les heures en plus se règlent dans la soumission
        if (pas) pas.remove();
        zoneForfait.append(sel.noeud, blocDate);
      }).catch(() => { /* sans forfaits : rien de plus */ });
      const form = el('form', { class: 'pile', novalidate: true },
        champ('nc-nom', 'Nom du client', nom),
        champ('nc-tel', 'Téléphone', tel),
        champ('nc-courriel', 'Courriel', courriel, el('p', { class: 'aide-champ' }, 'Au moins un des deux.')),
        zoneForfait,
        champ('nc-besoin', 'Travaux (facultatif)', besoin),
        deux ? [champ('nc-ramassage', 'Adresse de départ', ram), champ('nc-depot', 'Adresse d’arrivée', dep)]
          : champ('nc-ramassage', 'Adresse des travaux', ram),
        el('div', { class: 'pied-colle' }, err, bouton));
      form.addEventListener('submit', async e => {
        e.preventDefault();
        nom.removeAttribute('aria-invalid');
        tel.removeAttribute('aria-invalid');
        if (!nom.value.trim()) { nom.setAttribute('aria-invalid', 'true'); montrerErreur(err, 'Écrivez le nom du client.'); nom.focus(); return; }
        if (!tel.value.trim() && !courriel.value.trim()) { tel.setAttribute('aria-invalid', 'true'); montrerErreur(err, 'Écrivez un numéro de téléphone ou un courriel.'); tel.focus(); return; }
        if (forfait && tHeure.value && !tDate.value) { montrerErreur(err, 'Choisissez le jour du travail.'); tDate.focus(); return; }
        if (forfait && tDate.value && !tHeure.value) { montrerErreur(err, 'Choisissez l’heure du travail.'); tHeure.focus(); return; }
        boutonOccupe(bouton, true);
        try {
          resultat = await envoyer('/portal/espace/client/ajouter', {
            nom: nom.value.trim(), telephone: tel.value.trim(), courriel: courriel.value.trim(),
            besoin: besoin.value.trim() || (forfait ? forfait.nom : ''), cle,
          });
          const [r1, r2] = [ram.value.trim(), dep ? dep.value.trim() : ''];
          if ((r1 || r2) && !resultat.deja) {
            try { await envoyer('/portal/espace/client/adresses', { id: resultat.id, ramassage: r1, depot: r2 }); }
            catch (x) { annoncer('Dossier créé, mais les adresses n’ont pas été enregistrées : ' + x.message, { erreur: true }); }
          }
          invalider();
          annoncer(resultat.deja ? 'Ce client a déjà un dossier.' : 'Dossier créé.');
          if (forfait) {
            const travail = { forfait: forfait.id, date: tDate.value, heure: tHeure.value, duree: forfait.duree_min || 60 };
            suite = r => {
              if (apres) apres(r);
              import('./soumission.js').then(m => m.preparerSoumission({ personneId: r.id, travail, apres: () => etat.rafraichirEcran() }));
            };
          }
          f.fermer();
        } catch (x) {
          montrerErreur(err, x.message);
          boutonOccupe(bouton, false);
        }
      });
      corps.append(form);
    },
  });
}

// ─── Messages envoyés par le téléphone du patron (commerce sans textos) ────
export function feuilleMessage({ titre, sous, texte, numero, courriel, sujet, id = '', sorte = '' }) {
  ouvrirFeuille({
    titre, sous, fermer: 'Annuler',
    construire(corps, f) {
      const bts = el('div', { class: 'rangee-bt' });
      if (!estOrdi() && numero) bts.append(el('a', { class: 'bt p plein', href: lienSms(numero, texte) }, icone('sms'), 'Ouvrir dans Messages'));
      bts.append(el('button', {
        type: 'button', class: 'bt plein' + (estOrdi() || !numero ? ' p' : ''),
        on: { click: async () => annoncerCopie(await copier(texte), 'Message copié.') },
      }, icone('copier'), 'Copier le message'));
      if (courriel && id && sorte) {
        // Le courriel part tout seul du serveur, au nom du commerce, à l'adresse de la fiche du client
        const cle = hex(8);
        bts.append(el('button', {
          type: 'button', class: 'bt plein', on: {
            click: async e => {
              const b = e.currentTarget;
              boutonOccupe(b, true);
              try {
                const r = await envoyer('/portal/espace/fusion/message/courriel', { id, sorte, sujet, texte, cle });
                annoncer(`Courriel envoyé à ${r.a}.`);
                f.fermer();
              } catch (x) { annoncer(x.message, { erreur: true }); boutonOccupe(b, false); }
            },
          },
        }, icone('courriel'), 'Envoyer par courriel'));
      } else if (courriel) bts.append(el('a', { class: 'bt plein', href: lienCourriel(courriel, sujet, texte) }, icone('courriel'), 'Envoyer par courriel'));
      corps.append(el('div', { class: 'champ' }, el('span', { class: 'lb' }, 'Message'), el('div', { class: 'apercu-sms' }, texte)), bts);
    },
  });
}

export async function relanceManuelle({ dp, client }) {
  let p = null;
  try { p = await chargerParametres(); } catch (e) { annoncer(e.message, { erreur: true }); return; }
  const texte = texteRelance({
    commerce: commerce(), montant_cents: dp.montant_cents, quand: dp.quand,
    lien: (etat.drapeaux || {}).carte ? dp.lien || '' : '', courriel_interac: p.courriel_interac || '',
    reference: dp.reference || '', nom: client.nom || dp.nom || '', langue: dp.langue || client.langue || 'fr',
  });
  feuilleMessage({
    titre: 'Relancer', sous: `${client.nom}, ${argent(dp.montant_cents)}`, texte,
    numero: client.numero, courriel: client.courriel, sujet: `Rappel de paiement - ${commerce()}`,
    id: client.id || dp.personne || '', sorte: 'relance',
  });
}

// Sans textos du commerce : après un paiement, un bouton prépare le texto d'avis dans Messages
function avisApres(r) {
  const dp = (r && r.demande) || {};
  if (r && r.avis === 'manuel' && (dp.numero || dp.courriel)) {
    return { duree: 12000, action: { libelle: 'Demander un avis', icone: 'etoile',
      fn: () => avisManuel({ client: { id: dp.personne || '', nom: dp.nom, numero: dp.numero, courriel: dp.courriel, langue: dp.langue } }) } };
  }
  return { duree: 6000 };
}

export async function avisManuel({ client }) {
  let p = null;
  try { p = await chargerParametres(); } catch (e) { annoncer(e.message, { erreur: true }); return; }
  if (!p.lien_avis_google) { annoncer('Aucun lien d’avis Google dans Paramètres.', { erreur: true }); return; }
  const texte = texteAvis({ prenom: prenom(client.nom), lien: p.lien_avis_google, signature: p.signature || commerce(), langue: client.langue });
  feuilleMessage({
    titre: 'Demander un avis Google', sous: client.nom, texte,
    numero: client.numero, courriel: client.courriel, sujet: commerce(),
    id: client.id || '', sorte: 'avis',
  });
}

