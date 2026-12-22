// Brancher un Claude au CRM, sans clé à copier : les étapes à suivre (une adresse à coller dans Claude),
// puis l'écran « Autoriser » qu'ouvre Claude (#brancher=…). La demande vient du serveur, signée ; elle
// attend ici la connexion au CRM s'il le faut. On ne retourne que vers Claude (son site, ou Claude Code
// sur cet ordinateur), jamais vers une autre adresse.
import { $, icone, lire, ecrire, toast, copier } from './outils.js';
import { BACKEND } from './etat.js';
import { api, sessionActuelle } from './api.js';
import { ouvrirPanneau, fermerPanneau } from './panneau.js';
import { el, fr } from './formes.js';
import { occuper, depliant } from './ui.js';

const ATTENTE = 'uio-admin-brancher';                // la demande en cours, dans cet onglet du navigateur
const ADRESSE = `${BACKEND}/mcp`;
const CONNECTEURS = 'https://claude.ai/customize/connectors';
const RETOURS = /^(https:\/\/claude\.(ai|com)\/api\/mcp\/auth_callback|http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d{2,5}\/([\w-]{1,80}\/)?callback)\?/;

// ─── Les étapes ────────────────────────────────────────────────────────────
function aCopier(texte, quoi) {
  const b = el('button', { class: 'btn btn--contour btn--petit', type: 'button' }, 'Copier');
  b.addEventListener('click', async () => {
    if (await copier(texte)) { b.replaceChildren(icone('i-ok'), 'Copié'); toast(`${quoi} copiée.`); setTimeout(() => b.replaceChildren('Copier'), 2400); }
    else toast('La copie n’a pas marché : touche le texte et copie-le à la main.', true);
  });
  return el('div', { class: 'ac-copier' }, el('code', { tabindex: '0' }, texte), b);
}
// Les mêmes étapes dans la feuille de l'accueil et dans Réglages → Brancher mon Claude
export function etapesClaude() {
  return [
    el('ol', { class: 'ac-etapes' },
      el('li', null, el('div', null, el('p', null, 'Ouvre les connecteurs de Claude, touche « Ajouter », puis « Ajouter un connecteur personnalisé » (Add custom connector).'),
        el('a', { class: 'btn btn--contour btn--petit', href: CONNECTEURS, target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir les connecteurs'))),
      el('li', null, el('div', null, el('p', null, 'Colle cette adresse, puis continue sans rien changer d’autre.'), aCopier(ADRESSE, 'Adresse'))),
      el('li', null, el('div', null, el('p', null, 'Touche « Se connecter » dans Claude. Le CRM s’ouvre : entre avec Face ID ou ton mot de passe, puis touche « Autoriser ».')))),
    el('p', { class: 'feuille__texte' }, 'Pour vérifier, demande à ton Claude : « Quoi de neuf à l’agence ? »'),
    depliant('Avec Claude Code, sur un ordinateur', el('div', { class: 'ac-plus' },
      el('p', null, 'Un connecteur ajouté dans Claude suit déjà ton compte. Sinon, colle cette commande dans le Terminal, puis écris /mcp dans Claude Code pour te connecter.'),
      aCopier(`claude mcp add --transport http --scope user agence-uio ${ADRESSE}`, 'Commande')))
  ];
}
export function ouvrirEtapes() {
  ouvrirPanneau({ modifie: () => false, feuille: true }, 'Branche ton Claude au CRM', 'Deux minutes, une seule fois', etapesClaude(),
    [el('button', { class: 'btn btn--contour ml-auto', type: 'button', onclick: () => fermerPanneau() }, 'Fermer')]);
}

// ─── « Autoriser » ─────────────────────────────────────────────────────────
// Au chargement, avant la connexion : la demande est mise de côté et quitte l'adresse de la page
export function retenirDemande() {
  const m = /^#brancher=([\w.~=-]{20,4000})$/.exec(location.hash);
  if (!m) return false;
  ecrire('sessionStorage', ATTENTE, m[1]);
  history.replaceState(null, '', location.pathname + location.search);
  return true;
}
const oublier = () => ecrire('sessionStorage', ATTENTE, null);

// Une fois dans le CRM : la demande qui attendait s'ouvre
export async function reprendreDemande() {
  const demande = lire('sessionStorage', ATTENTE);
  if (!demande || !sessionActuelle()) return;
  let d;
  try { d = await api('/portal/admin/brancher', { methode: 'POST', corps: { demande }, delai: 60000 }); }
  catch (e) { return refusee(e); }
  if (sessionActuelle()) demander(demande, d);
}
function refusee(e) {
  if (e.statut === 401) return;                      // il faut se connecter : la demande attend
  oublier();
  toast(e.code === 'expiree' ? 'Cette demande a expiré. Retourne dans Claude et touche « Se connecter » encore une fois.' : e.message, true);
}

function demander(demande, d) {
  const erreur = el('p', { class: 'erreur', role: 'alert' });
  const etat = { feuille: true, modifie: () => false, fermer: oublier };
  const repondre = accepter => async ev => {
    erreur.textContent = '';
    const liberer = occuper(ev.currentTarget, accepter ? 'Retour vers Claude…' : 'Un instant…');
    try {
      const r = await api('/portal/admin/brancher', { methode: 'POST', corps: { demande, accepter }, delai: 60000 });
      if (!RETOURS.test(r.redirection || '')) throw new Error('L’adresse de retour n’est pas celle de Claude : rien n’a été autorisé.');
      oublier();
      location.assign(r.redirection);
    } catch (e) {
      if (e.statut === 401) { ecrire('sessionStorage', ATTENTE, demande); return; }      // la demande attend la connexion
      liberer();
      if (e.code === 'reconnexion') return reconnecter();
      erreur.textContent = fr(e.code === 'expiree' ? 'Cette demande a expiré. Retourne dans Claude et touche « Se connecter » encore une fois.' : e.message);
    }
  };
  // Une session ouverte il y a longtemps ne suffit pas : Face ID ou le mot de passe d'abord, et la demande reprend
  const reconnecter = () => {
    etat.fermer = null;
    fermerPanneau(true);
    document.dispatchEvent(new CustomEvent('uio:reconnecter', { detail: 'Reconnecte-toi pour autoriser Claude.' }));
  };
  const refuser = el('button', { class: 'btn btn--discret', type: 'button' }, 'Refuser');
  refuser.addEventListener('click', repondre(false));
  const autoriser = el('button', { class: 'btn', type: 'button' }, d.recente ? 'Autoriser' : 'Me reconnecter');
  autoriser.addEventListener('click', d.recente ? repondre(true) : reconnecter);
  ouvrirPanneau(etat, 'Autoriser Claude', `${d.nom}, au nom de ${d.pour}`, [
    el('p', { class: 'feuille__texte' }, 'Ce Claude pourra lire le CRM de l’agence et y écrire pour toi. Si tu ne viens pas de le demander dans Claude, touche « Refuser ».'),
    el('div', { class: 'ac-droits' },
      el('div', null, el('h3', null, 'Il pourra'), el('ul', { class: 'ac-puces' },
        ['Lire l’accueil, les clients, les prospects et l’argent', 'Dire ce qu’il fait, poser une décision ou y répondre pour toi', 'Préparer une dépense ou un virement, que tu confirmes ici'].map(t => el('li', null, t)))),
      el('div', null, el('h3', null, 'Il ne pourra pas'), el('ul', { class: 'ac-puces' },
        ['Voir ou changer les comptes, les mots de passe et les clés', 'Écrire à un client'].map(t => el('li', null, t))))),
    el('p', { class: 'note' }, 'Pour retirer cet accès : Réglages, « Brancher mon Claude ».'),
    d.recente ? null : el('p', { class: 'info' }, 'Par sécurité, entre de nouveau avec Face ID ou ton mot de passe avant d’autoriser.'), erreur],
  [refuser, autoriser]);
}

window.addEventListener('hashchange', () => { if (retenirDemande() && sessionActuelle() && !$('#appli').hidden) reprendreDemande(); });
