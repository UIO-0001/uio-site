// Les textes envoyés aux clients du commerce (contrat §6.2 et §6.3), écrits ici quand c'est le
// téléphone du patron qui les envoie (Messages, courriel) : relance d'un commerce sans textos,
// demande d'avis Google faite à la main, date d'un travail changée ou travail annulé. La démonstration s'en sert
// aussi pour l'aperçu exact.
import { argent, morceaux, heure, jourLong, MOIS_C } from './ui.js';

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

// §6.2 : la demande de paiement (exacte, comme le serveur ; « STOP » seulement quand le texto part du numéro du
// commerce). Elle dit quoi faire : le client écrit son nom dans le virement, ou la référence quand le serveur lit
// les avis Interac (referenceLue), parce qu'elle associe alors le paiement tout seul.
function prenomDe(nom) {
  const p = String(nom || '').trim().split(/\s+/)[0] || '';
  return /^(client|cliente|—|-)$/i.test(p) || !/^\p{L}[\p{L}'’-]{1,24}$/u.test(p) ? '' : p;
}
const bonjour = (nom, en) => { const p = prenomDe(nom); return en ? (p ? `Hello ${p}, ` : 'Hello, ') : (p ? `Bonjour ${p}, ` : 'Bonjour, '); };

function lignesMoyens({ lien, courriel_interac, reference, referenceLue, en }) {
  const l = [];
  if (lien) l.push(en ? `To pay by card: ${lien}` : `Pour payer par carte : ${lien}`);
  if (courriel_interac) {
    const quoi = referenceLue && reference ? (en ? `write ${reference}` : `écrivez ${reference}`) : (en ? 'write your name' : 'écrivez votre nom');
    l.push(en ? `To pay by Interac e-Transfer: send it to ${courriel_interac} and ${quoi} in the transfer message.`
      : `Pour payer par virement Interac : envoyez-le à ${courriel_interac} et ${quoi} dans le message du virement.`);
  }
  return l;
}

export function texteDemande({ commerce, montant_cents, description = '', taxes = false, lien = '', courriel_interac = '', reference = '', referenceLue = false, nom = '', signature = '', langue = 'fr', stop = false }) {
  const en = langue === 'en';
  const desc = description ? ` (${description})` : '';
  const lignes = [en
    ? `${bonjour(nom, true)}here is the amount due to ${commerce}${desc}: ${argentEn(montant_cents)}${taxes ? ' (taxes included)' : ''}.`
    : `${bonjour(nom, false)}voici le montant à payer à ${commerce}${desc} : ${montantTexto(montant_cents, false)}${taxes ? ' (taxes incluses)' : ''}.`];
  lignes.push(...lignesMoyens({ lien, courriel_interac, reference, referenceLue, en }));
  lignes.push(en ? `Thank you and have a great day! ${signature}`.trim() : `Merci et bonne journée ! ${signature}`.trim());
  if (stop) lignes.push(en ? 'Reply STOP to opt out.' : 'Répondez STOP pour ne plus recevoir de textos.');
  return lignes.join('\n');
}

// §6.3 : la relance (mêmes lignes carte / Interac)
export function texteRelance({ commerce, montant_cents, quand, lien = '', courriel_interac = '', reference = '', referenceLue = false, nom = '', langue = 'fr', stop = false }) {
  const en = langue === 'en';
  const lignes = [en
    ? `${bonjour(nom, true)}a friendly reminder: ${argentEn(montant_cents)} is still due to ${commerce} (request of ${jourCourt(quand, true)}).`
    : `${bonjour(nom, false)}petit rappel : le montant de ${montantTexto(montant_cents, false)} pour ${commerce} n'est pas encore payé (demande du ${jourCourt(quand, false)}).`];
  lignes.push(...lignesMoyens({ lien, courriel_interac, reference, referenceLue, en }));
  lignes.push(en ? 'Already paid? Please ignore this message. Thank you!' : 'Déjà payé ? Ne tenez pas compte de ce message. Merci !');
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

// Le travail d'une soumission (travail.js) : sorte « prevu » (sa date vient d'être ajoutée), « date » (changée) ou « annule »
const JOURS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MOIS_LONG_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function texteTravail({ sorte, commerce, nom = '', travail, lien = '', langue = 'fr' }) {
  const en = langue === 'en', p = morceaux(travail.date);
  const [h, m] = travail.heure.split(':').map(Number);
  const jour = en ? `${JOURS_EN[p.js]}, ${MOIS_LONG_EN[p.m - 1]} ${p.j}` : jourLong(travail.date);
  if (sorte === 'annule') {
    return en ? `${bonjour(nom, true)}your appointment on ${jour} with ${commerce} is cancelled. To choose another date, just reply to this message.`
      : `${bonjour(nom, false)}votre rendez-vous du ${jour} avec ${commerce} est annulé. Pour choisir une autre date, répondez à ce message.`;
  }
  const quand = en ? `${jour} at ${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a.m.' : 'p.m.'}` : `${jour} à ${heure(travail.heure).replace(/\u00A0/g, ' ')}`;
  return (en ? `${bonjour(nom, true)}your appointment with ${commerce} is ${sorte === 'date' ? 'now ' : ''}set for ${quand}.`
    : `${bonjour(nom, false)}votre rendez-vous avec ${commerce} est ${sorte === 'date' ? 'maintenant ' : ''}prévu le ${quand}.`)
    + (lien ? (en ? ` Details: ${lien}` : ` Les détails : ${lien}`) : '');
}

// « sms:+15145550142?&body=… » (la forme qui marche sur iPhone et Android)
export const lienSms = (numero, texte) => `sms:${numero}?&body=${encodeURIComponent(texte)}`;
export const lienCourriel = (courriel, sujet, texte) =>
  `mailto:${courriel}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(texte)}`;
