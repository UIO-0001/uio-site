// « Chatbot » : les conversations de l'assistant du site qui ont mené à une demande (les autres ne sont
// jamais gardées). Chaque conversation mène à la fiche du client créé par la demande.
// Données : GET /portal/espace/fusion/chatbot (?demande=dc_… pour une seule).
import { etat } from './etat.js';
import { el, vider, carte, enteteEcran, squelette, erreurEcran, icone, quandHeure, ouvrirFeuille, annoncer } from './ui.js';
import { lire } from './api.js';

export const chatbotOffert = () => !!(etat.drapeaux && etat.drapeaux.demandes);

export async function afficher(zone, args, vivant, ent = (sous, actions) => enteteEcran('Chatbot', { sous, actions })) {
  vider(zone, ent('Les conversations qui ont mené à une demande'), el('div', { class: 'pile' }, squelette(4)));
  const charger = async () => {
    try {
      const r = await lire('/portal/espace/fusion/chatbot');
      if (!vivant()) return;
      montrer(zone, (r && r.conversations) || [], ent);
    } catch (e) {
      if (vivant()) erreurEcran(zone, e, charger);
    }
  };
  await charger();
}

export const rafraichir = afficher;

function bulles(messages) {
  return el('div', { class: 'cb-fil' }, messages.map(m => el('div', { class: 'cb-bulle ' + (m.de === 'visiteur' ? 'vis' : 'bot') },
    el('span', { class: 'cb-qui' }, m.de === 'visiteur' ? 'Visiteur' : 'Assistant'), el('p', null, m.texte))));
}

const apercu = c => {
  const premier = (c.messages || []).find(m => m.de === 'visiteur');
  const t = (premier && premier.texte) || c.resume || '';
  return t.length > 110 ? t.slice(0, 110).replace(/\s+\S*$/, '') + '…' : t;
};

function montrer(zone, convs, ent) {
  const entete = ent('Les conversations qui ont mené à une demande');
  if (!convs.length) {
    vider(zone, entete, carte('Aucune conversation pour l’instant', {},
      el('p', { class: 'vide-p' }, 'Quand un visiteur laisse une demande à l’assistant de votre site, la conversation s’affiche ici et dans le dossier du client.')));
    return;
  }
  vider(zone, entete, carte('Dernières conversations', { compte: convs.length },
    el('ul', { class: 'cb-liste' }, convs.map(c => el('li', null,
      el('button', { type: 'button', class: 'cb-ligne', on: { click: () => feuille(c) } },
        el('span', { class: 'cb-ic', 'aria-hidden': 'true' }, icone('chatbot')),
        el('span', { class: 'cb-txt' },
          el('span', { class: 'cb-l1' }, el('b', null, c.nom || 'Visiteur'), el('time', { datetime: c.quand }, quandHeure(c.quand))),
          el('span', { class: 'cb-l2' }, apercu(c))),
        icone('chev')))))));
}

function feuille(c) {
  ouvrirFeuille({
    titre: 'Conversation avec l’assistant', sous: `${c.nom || 'Visiteur'}, ${quandHeure(c.quand).toLowerCase()}`,
    construire(corps, f) {
      corps.append(bulles(c.messages || []));
      if (c.personne) {
        corps.append(el('div', { class: 'rangee-bt' }, el('a', { class: 'bt plein p', href: `#client/${c.personne}`, on: { click: () => f.fermer() } },
          'Voir le dossier')));
      }
    },
  });
}

// Depuis la fiche d'un client : la conversation d'une demande du chatbot
export async function ouvrirConversation(demandeId) {
  try {
    const r = await lire('/portal/espace/fusion/chatbot?demande=' + encodeURIComponent(demandeId));
    const c = ((r && r.conversations) || [])[0];
    if (!c) { annoncer('Cette conversation n’est plus disponible.', { erreur: true }); return; }
    feuille({ ...c, personne: null });
  } catch (e) {
    annoncer(e.message, { erreur: true });
  }
}
