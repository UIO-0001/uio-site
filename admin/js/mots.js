// « Un mot pour … » : un message d'un associé à l'autre (titre, texte, lien, pièce jointe).
// Il s'ouvre par-dessus le CRM dès que la personne visée entre, à chaque entrée, jusqu'à
// « C'est lu ». « Plus tard » le cache jusqu'à la prochaine connexion (cet onglet seulement).
// L'auteur l'écrit dans l'onglet Équipe et voit s'il a été lu, et quand.
// Tout texte venu du serveur est inséré avec textContent (el), jamais comme du HTML.
import { $, icone, vider, toast, urlSure, date, relatif, heure, jourLong, lire, ecrire, majuscule, nombre } from './outils.js';
import { E, BACKEND } from './etat.js';
import { api, sessionActuelle } from './api.js';
import { prenom } from './tableau.js';
import { el, nouvelleCle, champTexte, pilules, liste, confirmations, panneauFormulaire as panneauBase, Invalide } from './formes.js';
import { occuper } from './ui.js';

const PLUS_TARD = 'uio-crm-mots-plus-tard';          // les mots remis à plus tard, pour cette connexion
const ui = { charge: null, ouvert: false, file: [], index: 0, confirmer: '' };
const MARQUES_GENRE = { a_faire: 'a-faire', important: 'important', lire: 'lire' };

const remis = () => { try { return JSON.parse(lire('sessionStorage', PLUS_TARD) || '[]'); } catch (e) { return []; } };
const remettre = id => ecrire('sessionStorage', PLUS_TARD, JSON.stringify([...new Set([...remis(), id])]));
export const motOuvert = () => ui.ouvert;

const quand = iso => { const d = date(iso); return d ? `${jourLong(d)}, ${heure(d)}` : ''; };
const depuis = iso => { const d = date(iso); return d ? relatif(d) : ''; };
const taille = o => (o >= 1048576 ? `${nombre(o / 1048576, 1)} Mo` : `${Math.max(1, Math.round(o / 1024))} Ko`);
const extension = n => (String(n || '').split('.').pop() || '').toUpperCase().slice(0, 4);

// ─── Lire ──────────────────────────────────────────────────────────────────
export function chargerMots({ montrer = true, forcer = false } = {}) {
  if (ui.charge) return ui.charge;
  const s = sessionActuelle();
  ui.charge = api('/portal/admin/mots', { delai: 60000 })
    .then(d => {
      if (sessionActuelle() !== s) return;
      E.mots = d; E.motsErreur = '';
      rendreCarteMots();
      if (montrer) ouvrirMots({ forcer });
    })
    .catch(e => { if (e.statut !== 401 && sessionActuelle() === s) { E.motsErreur = e.statut === 404 ? 'pas-encore' : e.message; rendreCarteMots(); } })
    .finally(() => { ui.charge = null; });
  return ui.charge;
}

export function viderMots() {
  E.mots = null; E.motsErreur = '';
  fermer();
  ui.confirmer = '';
}

// ─── La fenêtre « Un mot de … » ────────────────────────────────────────────
export function ouvrirMots({ forcer = false } = {}) {
  const a_lire = (E.mots && E.mots.a_lire) || [];
  const garde = forcer ? a_lire : a_lire.filter(m => !remis().includes(m.id));
  if (!garde.length || !sessionActuelle()) { if (forcer && !a_lire.length) toast('Aucun mot à lire.'); return; }
  if (ui.ouvert) return;
  // Jamais par-dessus ce qu'on est en train d'écrire : il attend la prochaine lecture
  if (!forcer && (E.panneau || $('#appli').hidden)) return;
  ui.file = garde; ui.index = 0;
  dessiner();
}

function boite() {
  let d = $('#mot');
  if (d) return d;
  d = el('dialog', { class: 'mot', id: 'mot', 'aria-labelledby': 'mot-titre' });
  d.addEventListener('cancel', ev => { ev.preventDefault(); plusTard(); });       // Échap = plus tard
  document.body.append(d);
  return d;
}

function dessiner() {
  const m = ui.file[ui.index];
  if (!m) { fermer(); return; }
  const d = boite();
  const de = prenom(m.de_nom) || m.de_nom;
  const pieces = [];
  if (m.piece) {
    pieces.push(el('button', { class: 'mot__piece', type: 'button', onclick: ev => ouvrirPiece(m, ev.currentTarget) },
      el('span', { class: `mot__piece-icone${m.piece.type === 'application/pdf' ? ' mot__piece-icone--pdf' : ''}`, 'aria-hidden': 'true' },
        m.piece.type === 'application/pdf' ? 'PDF' : extension(m.piece.nom) || icone('i-document')),
      el('span', { class: 'mot__piece-texte' }, el('b', null, m.piece.nom), el('small', null, `Pièce jointe · ${taille(m.piece.taille)}`)),
      el('span', { class: 'mot__piece-action' }, 'Ouvrir')));
  }
  const lien = urlSure(m.lien);
  if (lien) {
    let hote = '';
    try { hote = new URL(lien).host.replace(/^www\./, ''); } catch (e) { /* rien */ }
    pieces.push(el('a', { class: 'mot__piece', href: lien, target: '_blank', rel: 'noopener noreferrer' },
      el('span', { class: 'mot__piece-icone', 'aria-hidden': 'true' }, icone('i-sortie')),
      el('span', { class: 'mot__piece-texte' }, el('b', null, 'Ouvrir le lien'), el('small', null, hote)),
      el('span', { class: 'mot__piece-action' }, 'Ouvrir ↗')));
  }
  const paragraphes = String(m.message || '').split(/\n{2,}/).filter(p => p.trim());
  const lu = el('button', { class: 'btn', type: 'button', onclick: ev => marquerLu(m, ev.currentTarget) }, ui.index < ui.file.length - 1 ? 'C’est lu, suivant' : 'C’est lu');
  vider(d,
    el('div', { class: 'mot__haut' },
      el('span', { class: 'mot__avatar', 'aria-hidden': 'true' }, (de || '?').slice(0, 1).toUpperCase()),
      el('div', { class: 'mot__qui' }, el('b', null, `Un mot de ${de}`), el('span', null, majuscule(quand(m.cree_le)) + (m.source === 'claude' ? ' · écrit par son Claude' : ''))),
      ui.file.length > 1 ? el('span', { class: 'mot__compte' }, `${ui.index + 1} sur ${ui.file.length}`) : null),
    el('span', { class: `mot__marque mot__marque--${MARQUES_GENRE[m.marque] || 'lire'}` }, m.marque_nom),
    el('h2', { id: 'mot-titre', tabindex: '-1' }, m.titre),
    paragraphes.length ? el('div', { class: 'mot__texte' }, paragraphes.map(p => el('p', null, p))) : null,
    pieces.length ? el('div', { class: 'mot__pieces' }, pieces) : null,
    el('div', { class: 'mot__bas' },
      el('p', { class: 'mot__note' }, '« Plus tard » le remontre à ta prochaine connexion.'),
      el('button', { class: 'btn btn--contour', type: 'button', onclick: plusTard }, 'Plus tard'),
      lu));
  if (!d.open) { try { d.showModal(); } catch (e) { d.setAttribute('open', ''); } }
  ui.ouvert = true;
  document.body.classList.add('avec-mot');
  d.scrollTop = 0;
  requestAnimationFrame(() => { const t = $('#mot-titre'); if (t) t.focus({ preventScroll: true }); });
}

function fermer() {
  const d = $('#mot');
  if (d) { if (d.open) d.close(); d.remove(); }
  ui.ouvert = false; ui.file = []; ui.index = 0;
  document.body.classList.remove('avec-mot');
}

function suivant() {
  ui.index += 1;
  if (ui.index >= ui.file.length) fermer(); else dessiner();
}

function plusTard() {
  for (const m of ui.file.slice(ui.index)) remettre(m.id);
  fermer();
  toast('D’accord, il reviendra à ta prochaine connexion.');
}

async function marquerLu(m, bouton) {
  const liberer = occuper(bouton, '…');
  try {
    const r = await api('/portal/admin/mot/lu', { methode: 'POST', corps: { id: m.id } });
    if (r.mots) E.mots = r.mots;
    rendreCarteMots();
    suivant();
  } catch (e) {
    liberer();
    if (e.statut !== 401) toast(e.message || 'Ça n’a pas marché. Réessaie.', true);
  }
}

// La pièce jointe : lue avec la session (jamais un lien public), puis ouverte ou enregistrée
async function ouvrirPiece(m, bouton) {
  const s = sessionActuelle();
  if (!s) return;
  const liberer = occuper(bouton, 'Ouverture…');
  try {
    const r = await fetch(`${BACKEND}/portal/admin/mot/piece?id=${encodeURIComponent(m.id)}`, {
      headers: { Authorization: 'Bearer ' + s.session }, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error(r.status === 404 ? 'Pièce jointe introuvable.' : 'Impossible d’ouvrir la pièce jointe. Réessaie.');
    const url = URL.createObjectURL(await r.blob());
    const a = el('a', { href: url, download: m.piece.nom, rel: 'noopener' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    toast(e.message || 'Impossible d’ouvrir la pièce jointe.', true);
  } finally { liberer(); }
}

// ─── Onglet Équipe : écrire un mot, et ceux envoyés ────────────────────────
const confirmer = confirmations(ui, () => rendreCarteMots());

export function rendreCarteMots() {
  const corps = $('#equipe-mots');
  if (!corps) return;
  const btn = $('#mots-ecrire');
  if (!E.mots) {
    if (btn) btn.hidden = true;
    vider(corps, el('p', { class: 'vide' }, E.motsErreur === 'pas-encore'
      ? 'Les mots s’afficheront ici dès que le serveur aura reçu sa mise à jour.' : E.motsErreur || 'Lecture en cours…'));
    return;
  }
  if (btn) btn.hidden = false;
  const envoyes = E.mots.envoyes || [], a_lire = E.mots.a_lire || [];
  const lignes = envoyes.slice(0, 6).map(m => {
    const lus = m.lectures.filter(x => x.lu_le);
    const etat = m.retire ? el('span', { class: 'mots__etat' }, 'Retiré')
      : lus.length === m.lectures.length
        ? el('span', { class: 'mots__etat mots__etat--lu' }, `Lu ${depuis(lus[lus.length - 1].lu_le)}`)
        : el('span', { class: 'mots__etat mots__etat--attente' }, 'Pas encore lu');
    return el('li', { class: 'mots__ligne' },
      el('span', { class: 'mots__texte' }, el('b', null, m.titre),
        el('small', null, `Pour ${prenom(m.pour_nom) || m.pour_nom} · envoyé ${depuis(m.cree_le)}${m.piece ? ' · avec pièce jointe' : ''}`)),
      etat,
      m.retire ? null : confirmer(`retirer-${m.id}`, 'Retirer', 'Retirer ce mot ?', () => retirer(m.id), { classe: 'btn btn--discret btn--petit' }));
  });
  vider(corps,
    a_lire.length ? el('p', { class: 'mots__recus' }, el('button', { class: 'lien', type: 'button', onclick: () => ouvrirMots({ forcer: true }) },
      a_lire.length > 1 ? `${a_lire.length} mots pour toi à lire` : 'Un mot pour toi à lire')) : null,
    lignes.length ? el('ul', { class: 'mots__liste' }, lignes)
      : el('p', { class: 'vide' }, 'Écris un mot à ton associé : il s’ouvrira dès qu’il entrera dans le CRM, jusqu’à ce qu’il le marque comme lu.'));
}

async function retirer(id) {
  const r = await api('/portal/admin/mot/retirer', { methode: 'POST', corps: { id } });
  if (r.mots) E.mots = r.mots;
  rendreCarteMots();
  toast('Mot retiré.');
}

function lireFichier(fichier) {
  return new Promise((ok, non) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] || '');
    r.onerror = () => non(new Error('Fichier illisible.'));
    r.readAsDataURL(fichier);
  });
}

export function ouvrirEcrireMot() {
  if (!E.mots) { toast('Les mots ne sont pas encore lus. Réessaie dans un instant.', true); chargerMots({ montrer: false }); return; }
  const gens = E.mots.personnes || [];
  if (!gens.length) { toast('Il faut un autre associé pour lui écrire un mot.', true); return; }
  const cle = nouvelleCle('mo');
  const pour = gens.length > 1 ? liste('Pour', [...gens.map(p => [p.identifiant, p.nom]), ['tous', 'Tout le monde']], gens[0].identifiant) : null;
  const titre = champTexte('Titre', { maxlength: 140, required: true, placeholder: 'Ex. : Mettre en place les paiements de Mobilo' });
  const message = champTexte('Message', { multiligne: true, rows: 6, maxlength: 4000 }, 'Une ligne vide entre deux paragraphes.');
  const lien = champTexte('Lien', { type: 'url', inputmode: 'url', placeholder: 'https://…', maxlength: 500 }, '', 'facultatif');
  const marque = pilules('Marque', (E.mots.marques || []).map(x => [x.id, x.nom]), 'lire');
  const max = E.mots.piece_max || 3 * 1048576;
  const fichier = champTexte('Pièce jointe', { type: 'file', accept: '.pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv,.docx,.xlsx,.pptx' },
    `PDF, image, texte, Word, Excel ou PowerPoint, ${taille(max)} au plus.`, 'facultatif');
  const nom = gens.length === 1 ? (prenom(gens[0].nom) || gens[0].nom) : 'ton associé';
  panneauBase({
    titre: `Un mot pour ${nom}`, sousTitre: 'Il s’ouvre dès sa connexion, jusqu’à ce qu’il le marque comme lu.',
    corps: [pour && pour.boite, titre.boite, message.boite, lien.boite, marque.boite, fichier.boite],
    bouton: `Envoyer à ${nom}`, chemin: 'mot',
    focus: () => titre.input,
    modifie: () => Boolean(titre.input.value.trim() || message.input.value.trim() || lien.input.value.trim() || (fichier.input.files || []).length),
    preparer: () => {
      if (!titre.input.value.trim()) throw new Invalide('Écris un titre.', titre.input);
      const l = lien.input.value.trim();
      if (l && !urlSure(l)) throw new Invalide('Le lien doit commencer par https://', lien.input);
      const f = (fichier.input.files || [])[0];
      if (f && f.size > max) throw new Invalide(`Pièce jointe trop grosse (${taille(max)} au plus).`, fichier.input);
      return { cle, titre: titre.input.value.trim(), message: message.input.value, lien: l, marque: marque.lire() || 'lire',
        pour: pour ? pour.input.value : gens[0].identifiant, fichier: f || null };
    },
    ecrire: async (chemin, demande) => {
      const { fichier: f, ...corps } = demande;
      if (f) corps.piece = { nom: f.name, donnees: await lireFichier(f) };
      const r = await api('/portal/admin/mot', { methode: 'POST', corps, delai: 90000 });
      if (r.mots) E.mots = r.mots;
      rendreCarteMots();
      return r;
    },
    reussite: () => `Envoyé. ${nom} le verra dès sa connexion.`
  });
}
