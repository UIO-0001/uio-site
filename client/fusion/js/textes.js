// Les textes envoyés aux clients du commerce (contrat §6.2 et §6.3), écrits ici quand c'est le
// téléphone du patron qui les envoie (Messages, courriel) : relance d'un commerce sans textos,
// demande d'avis Google faite à la main. La démonstration s'en sert aussi pour l'aperçu exact.
import { argent, morceaux, MOIS_C } from './ui.js';

const MOIS_EN = ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];

export function argentEn(cents) {
  const v = Math.round(Number(cents) || 0);
  return '$' + String(Math.floor(v / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + String(v % 100).padStart(2, '0');
}

const montantTexto = (cents, en) => (en ? argentEn(cents) : argent(cents, { texto: true }));

function jourCourt(d, en) {
  const p = morceaux(d);
  return en ? `${MOIS_EN[p.m - 1]} ${p.j}` : `${p.j === 1 ? '1er' : p.j} ${MOIS_C[p.m - 1]}`;
}

// §6.2 : la demande de paiement (exacte ; « STOP » seulement quand le texto part du numéro du commerce)
export function texteDemande({ commerce, montant_cents, description = '', taxes = false, lien = '', courriel_interac = '', reference = '', signature = '', langue = 'fr', stop = false }) {
  const en = langue === 'en';
  const desc = description ? ` (${description})` : '';
  const lignes = [en
    ? `${commerce}: amount for your work${desc}: ${argentEn(montant_cents)}${taxes ? ' (taxes included)' : ''}.`
    : `${commerce} : montant de vos travaux${desc} : ${montantTexto(montant_cents, false)}${taxes ? ' (taxes incluses)' : ''}.`];
  if (lien) lignes.push(en ? `Pay by card: ${lien}` : `Paiement par carte : ${lien}`);
  if (courriel_interac) lignes.push(en ? `Interac e-Transfer: ${courriel_interac}, reference ${reference}` : `Virement Interac : ${courriel_interac}, référence ${reference}`);
  lignes.push(en ? `Thank you. ${signature}`.trim() : `Merci. ${signature}`.trim());
  if (stop) lignes.push(en ? 'Reply STOP to opt out.' : 'Répondez STOP pour ne plus recevoir de textos.');
  return lignes.join('\n');
}

// §6.3 : la relance (même lignes carte / Interac, « Merci. »)
export function texteRelance({ commerce, montant_cents, quand, lien = '', courriel_interac = '', reference = '', langue = 'fr', stop = false }) {
  const en = langue === 'en';
  const lignes = [en
    ? `${commerce}: reminder, amount for your work: ${argentEn(montant_cents)} (request of ${jourCourt(quand, true)}).`
    : `${commerce} : rappel, montant de vos travaux : ${montantTexto(montant_cents, false)} (demande du ${jourCourt(quand, false)}).`];
  if (lien) lignes.push(en ? `Pay by card: ${lien}` : `Paiement par carte : ${lien}`);
  if (courriel_interac) lignes.push(en ? `Interac e-Transfer: ${courriel_interac}, reference ${reference}` : `Virement Interac : ${courriel_interac}, référence ${reference}`);
  lignes.push(en ? 'Thank you.' : 'Merci.');
  if (stop) lignes.push(en ? 'Reply STOP to opt out.' : 'Répondez STOP pour ne plus recevoir de textos.');
  return lignes.join('\n');
}

// Demande d'avis Google envoyée par le téléphone du patron (commerce sans textos)
export function texteAvis({ prenom = '', lien, signature = '', langue = 'fr' }) {
  if (langue === 'en') {
    return `${prenom ? `Hello ${prenom}, t` : 'T'}hank you for your trust. If you have a moment, a Google review helps us a lot: ${lien}` + (signature ? `\n${signature}` : '');
  }
  return `${prenom ? `Bonjour ${prenom}, m` : 'M'}erci de votre confiance. Si vous avez un moment, votre avis sur Google nous aide beaucoup : ${lien}` + (signature ? `\n${signature}` : '');
}

// « sms:+15145550142?&body=… » (la forme qui marche sur iPhone et Android)
export const lienSms = (numero, texte) => `sms:${numero}?&body=${encodeURIComponent(texte)}`;
export const lienCourriel = (courriel, sujet, texte) =>
  `mailto:${courriel}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(texte)}`;
