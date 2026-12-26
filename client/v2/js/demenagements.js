// Déménagements : l'équipe assignée par déménagement (un client et une date), au lieu d'un quart par employé.
// - L'onglet « Déménagements » d'Employés : la semaine, un déménagement par carte, son équipe et ses places à combler ;
//   dessous, « Pas encore confirmés » : ceux qui attendent une réponse ou un dépôt.
// - La feuille « Équipe » : heures communes (Début, Fin, Pause, Camion), les employés pour cette date
//   avec leur état (Libre, Pas disponible, Congé, Déjà placé), « Ajuster » les heures d'un employé, places à combler.
//   Jour passé (avant aujourd'hui) : « Heures réelles » (les quarts publiés changent sur place, sans avis).
//   Le jour même, l'équipe s'envoie encore (un remplaçant le matin du déménagement est prévenu).
// - Les liens « Assigner l'équipe » de la fiche du client et du tableau de bord ouvrent la même feuille.
// Serveur : employes.py (GET /portal/espace/demenagements, POST /portal/espace/demenagement/equipe).
// Les heures de chaque quart se déduisent des heures communes ; l'horaire (grille) reste pour tout ajuster à la main.
import {
  el, vider, squelette, erreurEcran, ouvrirFeuille, annoncer, boutonOccupe, hex, icone, pluriel, nombre, prenom, avatar,
  maintenant, MOIS, champ, erreurBloc, montrerErreur, argent, jourSemaine,
} from './ui.js';
import { demenageur } from './etat.js';
import { lire, envoyer } from './api.js';
import {
  PAUSES, aujourdHui, plusJours, lundiDe, jourOuvert, jourCourt, titreJour, semaineTitre, minutes, pauseAuto, hhmm, h, plage, selectHeure, dureeRoute, kmRoute,
} from './horaires.js';
import { choixClient, feuilleEnvois, compterConges, aPrevenir, resumeAvises } from './employes.js';

const NB = ' ';
const PLACES_MAX = 10;
const RANG = { libre: 0, dispos: 1, place: 2, conge: 3 };    // les employés libres d'abord

const fleche = (a, b) => [a, b].filter(Boolean).join(` →${NB}`);

// Les temps de trajet (Google Maps, trajets.py) arrivent après les cartes : chacune reçoit sa durée quand elle est
// prête ; gardés pour la feuille de l'équipe et le prochain affichage.
const TRAJETS = new Map();
const pastilleTrajet = t => el('span', { class: 'dm-duree num', title: 'Temps de route en voiture' }, icone('trajet'), `${dureeRoute(t.minutes)}, ${kmRoute(t.km)}`);
async function chargerTrajets(zone, L, vivant) {
  try {
    const r = await lire('/portal/espace/trajets?semaine=' + L);
    if (!vivant() || !r || !r.disponible) return;
    for (const [id, t] of Object.entries(r.trajets || {})) {
      if (!t || !t.minutes) continue;
      TRAJETS.set(id, t);
      const ligne = zone.querySelector(`.dm-carte[data-dem="${CSS.escape(id)}"] .dm-trajet`);
      if (ligne && !ligne.querySelector('.dm-duree')) ligne.append(pastilleTrajet(t));
    }
  } catch (e) { /* le temps de trajet est un plus : sans lui, les cartes restent les mêmes */ }
}

// Les mots du métier : une équipe de déménageurs par déménagement, ailleurs des employés par travail
const mots = () => (demenageur()
  ? { un: 'déménagement', des: 'déménagements', employe: 'déménageur', employes: 'déménageurs' }
  : { un: 'travail', des: 'travaux', employe: 'employé', employes: 'employés' });

// ─── L'onglet ──────────────────────────────────────────────────────────────
export async function onglet(zone, L, vivant) {
  const charger = async () => {
    try {
      const s = await lire('/portal/espace/demenagements?semaine=' + L);
      if (!vivant()) return;
      if (typeof s.conges_a_decider === 'number') compterConges(s.conges_a_decider);
      dessiner(zone, s, charger);
      if ((s.demenagements || []).some(d => d.depart && d.arrivee)) chargerTrajets(zone, L, vivant);
    } catch (e) { if (vivant()) erreurEcran(zone, e, charger); }
  };
  await charger();
}

function barre(s, charger) {
  const L = s.semaine;
  const aller = lundi => { location.hash = '#employes/demenagements/' + jourOuvert(lundi); };
  const auj = lundiDe(aujourdHui());
  return el('div', { class: 'em-barre' },
    el('div', { class: 'em-sem' },
      el('button', { type: 'button', class: 'bt q ic', 'aria-label': 'Semaine précédente', on: { click: () => aller(plusJours(L, -7)) } }, icone('retour')),
      el('b', { class: 'num' }, semaineTitre(L)),
      el('button', { type: 'button', class: 'bt q ic', 'aria-label': 'Semaine suivante', on: { click: () => aller(plusJours(L, 7)) } }, icone('chev')),
      L !== auj ? el('button', { type: 'button', class: 'bt q', on: { click: () => aller(auj) } }, 'Cette semaine') : null),
    el('div', { class: 'em-act' },
      // Téléphone : un bouton rond « + » sur la ligne de la semaine (le texte reste lu par le lecteur d'écran)
      el('button', { type: 'button', class: 'bt dm-ajout', on: { click: () => feuilleAjout(charger) } },
        icone('ajout'), el('span', { class: 'txt' }, `Ajouter un ${mots().un}`))));
}

// Ce que fait la feuille de l'équipe : un jour passé, elle corrige les heures
const actionEquipe = d => (d.passe ? 'Heures réelles' : d.equipe.length ? 'Modifier l’équipe' : 'Assigner l’équipe');

const pastille = (texte, sorte) => el('span', { class: 'pst ' + sorte }, el('i', { 'aria-hidden': 'true' }), texte);

const annule = d => !!d.attente && d.attente.etat === 'annulee';
function etatDe(d) {
  if (annule(d)) return pastille('Annulé', 'att');
  if (!d.equipe.length && !d.a_combler) return null;
  if (d.a_envoyer) return pastille('À publier', 'att');
  if (!d.equipe.length) return null;
  return pastille(d.equipe.every(x => x.confirme_le) ? 'Confirmé' : 'Publié', d.equipe.every(x => x.confirme_le) ? 'ok' : 'gris');
}

function pastilleEmploye(x) {
  const texte = x.etat === 'brouillon' ? (x.modifie ? 'modifié, non publié' : 'non publié') : x.confirme_le ? 'confirmé' : 'publié';
  return el('li', {
    class: 'dm-eq' + (x.etat === 'brouillon' ? ' brouillon' : x.confirme_le ? ' confirme' : ''),
    'aria-label': `${x.nom}, ${texte}`,
  }, prenom(x.nom), x.confirme_le && x.etat !== 'brouillon' ? el('span', { class: 'em-ok', 'aria-hidden': 'true' }, icone('check')) : null);
}

// Où en est un travail pas encore confirmé : ce qu'on attend, et jusqu'à quand (sans dépôt à temps, il s'annule)
function attenteTexte({ etat, montant_cents, limite }) {
  const m = montant_cents ? ` de ${argent(montant_cents)}` : '', avant = limite ? ` avant le ${jourSemaine(limite, true)}` : '';
  return {
    envoyee: 'Soumission pas encore acceptée' + (avant && `, dépôt attendu${avant}`), depot: `Dépôt${m} à recevoir${avant}`,
    a_confirmer: 'Paiement reçu, dépôt à confirmer', paiement: `Paiement${m} à recevoir`, sans_soumission: 'Aucune soumission envoyée',
    expiree: 'Soumission expirée', annulee: 'Travail annulé. Retirez l’équipe.',
  }[etat] || '';
}

function carteDemenagement(d, charger) {
  const heureTxt = d.heure ? h(d.heure) : d.debut ? plage(d) : 'Heure à fixer';
  const action = actionEquipe(d);
  const etat = etatDe(d);
  const trajet = TRAJETS.get(d.id);
  return el('div', { class: 'dm-carte' + (d.passe ? ' passe' : ''), dataset: { dem: d.id } },
    el('div', { class: 'dm-haut' },
      el('b', { class: 'dm-heure num' + (d.heure || d.debut ? '' : ' a-fixer') }, heureTxt),
      etat),
    el('div', { class: 'dm-corps' },
      el('a', { class: 'dm-nom', href: '#client/' + d.personne }, d.nom),
      d.service ? el('span', { class: 'dm-service' }, d.service) : null,
      d.depart || d.arrivee ? el('span', { class: 'dm-trajet' }, el('span', null, fleche(d.depart, d.arrivee)), trajet ? pastilleTrajet(trajet) : null) : null,
      d.attente ? el('span', { class: 'dm-attend' }, attenteTexte(d.attente)) : null),
    d.equipe.length || d.a_combler ? el('div', { class: 'dm-equipe' },
      d.equipe.length ? el('ul', { class: 'dm-pastilles', 'aria-label': 'Équipe' }, d.equipe.map(pastilleEmploye)) : null,
      d.a_combler ? el('span', { class: 'dm-combler' }, pluriel(d.a_combler, 'place à combler', 'places à combler')) : null)
      : el('div', { class: 'dm-equipe dm-vide' }, el('span', { class: 'dm-sans' }, 'Aucune équipe'),
        el('span', { class: 'dm-assigner', 'aria-hidden': 'true' }, action)),
    el('div', { class: 'dm-bas' },
      el('button', {
        type: 'button', class: 'bt', 'aria-label': `${action}, ${d.nom}, ${jourCourt(d.date)}`,
        on: { click: () => feuilleEquipe({ dem: d, apres: charger }) },
      }, el('span', { class: 'tel-cache' }, action), icone('chev', 'tel-seul'))));            // téléphone : toute la carte se touche
}

function dessiner(zone, s, charger) {
  const liste = s.demenagements || [];
  const jours = [...new Set(liste.map(d => d.date))].sort();
  const sans = liste.filter(d => !d.equipe.length).length;
  const places = liste.reduce((t, d) => t + d.a_combler, 0);
  const envoyer_ = liste.filter(d => d.a_envoyer).length;
  const resume = liste.length ? el('p', { class: 'em-totaux' },
    el('span', { class: 'tel-cache' }, el('b', { class: 'num' }, nombre(liste.length)), ` ${liste.length > 1 ? mots().des : mots().un}`),
    sans ? el('span', { class: 'em-t-att' }, el('b', { class: 'num' }, nombre(sans)), ' sans équipe') : null,
    places ? el('span', { class: 'em-t-att' }, el('b', { class: 'num' }, nombre(places)), places > 1 ? ' places à combler' : ' place à combler') : null,
    envoyer_ ? el('span', null, el('b', { class: 'num' }, nombre(envoyer_)), ' à publier') : null) : null;
  const attente = s.en_attente || [];
  vider(zone, barre(s, charger), resume,
    liste.length
      ? el('div', { class: 'dm-jours' }, jours.map(iso => el('section', { class: 'dm-jour', 'aria-labelledby': 'dm-j-' + iso },
        el('h2', { id: 'dm-j-' + iso, class: 'dm-jour-t' + (iso === aujourdHui() ? ' auj' : '') }, titreJour(iso)),
        el('div', { class: 'dm-liste' }, liste.filter(d => d.date === iso).map(d => carteDemenagement(d, charger))))))
      : el('div', { class: 'carte' }, el('p', { class: 'vide' }, `Aucun ${mots().un}${attente.length ? ' confirmé' : ''} cette semaine.`)),
    attente.length ? pasEncore(attente) : null);
}

// Sous les travaux de la semaine : ceux qui n'y sont pas encore, avec ce qu'on attend. Toucher la ligne ouvre le client.
function pasEncore(liste) {
  const sansDepot = liste.every(x => !x.montant_cents && x.etat !== 'sans_soumission');
  return el('section', { class: 'dm-attente', 'aria-labelledby': 'dm-attente-t' },
    el('h2', { id: 'dm-attente-t', class: 'dm-jour-t' }, 'Pas encore confirmés'),
    el('p', { class: 'aide-champ' }, `Ils entrent à l’horaire quand le ${sansDepot ? 'client accepte' : 'dépôt est payé'}`
      + `${liste.some(x => x.limite) ? ', et s’annulent s’il ne l’est pas à temps' : ''}.`),
    el('div', { class: 'carte' }, liste.map(d => el('a', { class: 'dm-att', href: '#client/' + d.personne },
      el('span', { class: 'tx' }, el('b', null, d.nom),
        el('span', { class: 'num' }, [jourCourt(d.date), d.heure ? h(d.heure) : '', d.service].filter(Boolean).join(', ')),
        el('span', { class: 'dm-att-e' }, attenteTexte(d))),
      icone('chev')))));
}

// ─── Ajouter un déménagement : un client et une date, puis la même feuille ──
function feuilleAjout(apres) {
  ouvrirFeuille({
    titre: `Ajouter un ${mots().un}`, focusChamp: false,
    construire(corps, f) {
      let choisi = null;
      const client = choixClient({ id: 'dm-client', changer: 'Changer de client', surChoix: cl => { choisi = cl; } });
      const jour = el('input', { class: 'entree', id: 'dm-date', type: 'date', value: aujourdHui(), required: true });
      const err = erreurBloc();
      const suite = el('button', { type: 'submit', class: 'bt p plein' }, 'Continuer');
      const form = el('form', { class: 'pile', novalidate: true },
        champ('dm-client', 'Client', client.chercher, client.noeud),
        champ('dm-date', 'Date', jour),
        err, suite);
      form.addEventListener('submit', ev => {
        ev.preventDefault();
        montrerErreur(err, '');
        if (!choisi) { montrerErreur(err, 'Choisissez un client.'); client.chercher.focus(); return; }
        if (!jour.value) { montrerErreur(err, 'Choisissez la date.'); jour.focus(); return; }
        const dem = {
          personne: choisi.id, nom: choisi.nom, date: jour.value, heure: null, service: choisi.service || '', depart: choisi.depart || '',
          arrivee: choisi.arrivee || '', equipe: [], a_combler: 0, debut: null, fin: null, camion: null, travail: '', pause: null,
          passe: jour.value < aujourdHui(),
        };
        feuilleEquipe({ dem, apres });
      });
      corps.append(form);
    },
  });
}

// ─── La feuille « Équipe » d'un déménagement ───────────────────────────────
export function feuilleEquipe({ dem, apres }) {
  let change = false;
  const passe = !!dem.passe;
  const { employe, employes } = mots();
  ouvrirFeuille({
    titre: passe ? 'Heures réelles' : 'Équipe', focusChamp: false,
    sous: `${dem.nom}, ${jourCourt(dem.date)}`,
    apres: () => { if (change && apres) apres(); },
    construire(corps, f) {
      const debut0 = dem.debut || dem.heure || '08:00';
      const fin0 = dem.fin || hhmm(Math.min(minutes(debut0) + (dem.duree || 240), 1425));     // la durée de la soumission, sinon 4 h
      const debut = selectHeure('dm-debut', debut0, { label: 'Début' });
      const fin = selectHeure('dm-fin', fin0, { label: 'Fin' });
      const pause = el('select', { class: 'entree', id: 'dm-pause' }, PAUSES.map(m => el('option', { value: String(m) }, m ? `${m}${NB}min` : 'Aucune')));
      let choisie = dem.equipe.length > 0;
      pause.value = String(dem.pause !== null && dem.pause !== undefined && PAUSES.includes(dem.pause) ? dem.pause : pauseAuto(debut0, fin0));
      pause.addEventListener('change', () => { choisie = true; });
      const camion = el('input', { class: 'entree', id: 'dm-camion', maxlength: '40', value: dem.camion || '', autocomplete: 'off' });
      const travail = dem.travail || [dem.service, dem.nom].filter(Boolean).join(' ').slice(0, 80);

      // Les employés : sélection, heures propres
      const lignes = new Map();                         // id → { nom, coche, debut?, fin?, ajuste }
      const proprio = Object.fromEntries(dem.equipe.map(x => [x.employe, x]));
      const liste = el('div', { class: 'dm-emp', role: 'group', 'aria-label': 'Employés' }, squelette(3));
      const compte = el('p', { class: 'dm-compte', role: 'status', 'aria-live': 'polite' });
      let places = passe ? 0 : dem.a_combler;
      const nbPlaces = el('b', { class: 'num dm-places-n', 'aria-live': 'polite' });
      const moins = el('button', { type: 'button', class: 'bt q ic', 'aria-label': 'Une place de moins' }, '−');
      const plus = el('button', { type: 'button', class: 'bt q ic', 'aria-label': 'Une place de plus' }, '+');
      const err = erreurBloc();
      const envoyerBt = el('button', { type: 'button', class: 'bt p plein' }, 'Publier pour l’équipe');
      const sansEnvoi = el('button', { type: 'button', class: 'bt plein' }, 'Garder en brouillon');
      const heuresBt = el('button', { type: 'button', class: 'bt p plein' }, 'Enregistrer les heures');

      const choisis = () => [...lignes.entries()].filter(([, l]) => l.coche);
      const maj = () => {
        const n = choisis().length;
        compte.textContent = n ? pluriel(n, employe, employes) : `Aucun ${employe} choisi`;
        nbPlaces.textContent = String(places);
        moins.disabled = places <= 0;
        plus.disabled = places >= PLACES_MAX;
        envoyerBt.disabled = !n && !places && !dem.equipe.length && !dem.a_combler;
      };
      moins.addEventListener('click', () => { places = Math.max(0, places - 1); maj(); });
      plus.addEventListener('click', () => { places = Math.min(PLACES_MAX, places + 1); maj(); });

      const etatTexte = x => {
        if (x.categorie === 'conge') return 'Congé';
        if (x.categorie === 'place') return `Déjà placé${NB}${h(x.debut)} – ${h(x.fin)}`;
        if (x.categorie === 'dispos') return 'Pas disponible';
        if (x.conge_demande) return 'Congé demandé';
        return 'Libre';
      };
      const dessinerEmployes = r => {
        const tous = [
          ...r.libres.map(x => ({ ...x, categorie: 'libre' })),
          ...r.places.map(x => ({ ...x, categorie: 'place' })),
          ...r.indisponibles.map(x => ({ ...x, categorie: x.raison === 'conge' ? 'conge' : 'dispos' })),
        ].sort((a, b) => RANG[a.categorie] - RANG[b.categorie] || a.nom.localeCompare(b.nom));
        for (const x of tous) {
          if (!lignes.has(x.id)) {
            const deja = proprio[x.id];
            const propres = deja && (deja.debut !== debut.value || deja.fin !== fin.value);
            lignes.set(x.id, { nom: x.nom, coche: !!deja, ajuste: !!propres, debut: deja ? deja.debut : null, fin: deja ? deja.fin : null });
          }
        }
        vider(liste, tous.length ? tous.map(x => {
          const l = lignes.get(x.id);
          const bloque = (x.categorie === 'conge' || x.categorie === 'place') && !l.coche;
          const id = 'dm-e-' + x.id;
          const coche = el('input', { type: 'checkbox', id, checked: l.coche, disabled: bloque });
          const detail = el('div', { class: 'dm-aj', hidden: !(l.coche && l.ajuste) });
          const ajuster = el('button', { type: 'button', class: 'bt q dm-ajuster', hidden: !l.coche, 'aria-expanded': String(!!l.ajuste) }, 'Ajuster');
          const de = selectHeure('dm-d-' + x.id, l.debut || debut.value, { label: `Début de ${prenom(x.nom)}` });
          const a = selectHeure('dm-f-' + x.id, l.fin || fin.value, { label: `Fin de ${prenom(x.nom)}` });
          const lire_ = () => { l.debut = de.value; l.fin = a.value; };
          de.addEventListener('change', lire_); a.addEventListener('change', lire_);
          detail.append(el('label', { for: 'dm-d-' + x.id }, 'Début'), de, el('label', { for: 'dm-f-' + x.id }, 'Fin'), a);
          coche.addEventListener('change', () => {
            l.coche = coche.checked;
            ajuster.hidden = !l.coche;
            if (!l.coche) { l.ajuste = false; detail.hidden = true; ajuster.setAttribute('aria-expanded', 'false'); }
            maj();
          });
          ajuster.addEventListener('click', () => {
            l.ajuste = !l.ajuste;
            detail.hidden = !l.ajuste;
            ajuster.setAttribute('aria-expanded', String(l.ajuste));
            if (l.ajuste) { l.debut = de.value; l.fin = a.value; }
            else { l.debut = null; l.fin = null; }
          });
          if (!l.ajuste) { de.value = debut.value; a.value = fin.value; }
          return el('div', { class: 'dm-ligne' + (bloque ? ' bloque' : '') },
            el('div', { class: 'dm-l1' },
              el('label', { class: 'dm-choix', for: id }, coche, avatar(x, 'p'),
                el('span', { class: 'tx' }, el('b', null, x.nom), el('small', { class: 'dm-etat ' + x.categorie }, etatTexte(x)))),
              ajuster),
            detail);
        }) : el('p', { class: 'vide' }, 'Aucun employé.'));
        // Un employé retiré depuis reste dans l'équipe de ce déménagement (ses heures restent dans la paie) :
        // montré verrouillé, jamais envoyé (le serveur ne retire jamais son quart)
        const retires = (dem.equipe || []).filter(q => q.actif === false && q.employe);
        for (const q of retires) {
          liste.append(el('div', { class: 'dm-ligne bloque' },
            el('div', { class: 'dm-l1' },
              el('span', { class: 'dm-choix' }, el('input', { type: 'checkbox', checked: true, disabled: true, 'aria-label': `${q.nom} (employé retiré)` }), avatar(q, 'p'),
                el('span', { class: 'tx' }, el('b', null, q.nom), el('small', { class: 'dm-etat conge' }, `Employé retiré, ${h(q.debut)} – ${h(q.fin)}`))))));
        }
        maj();
      };
      let jeton = 0;
      const lireJournee = async () => {
        const mon = ++jeton;
        try {
          const r = await lire(`/portal/espace/employes/journee?date=${dem.date}&debut=${debut.value}&fin=${fin.value}&client=${dem.personne}`);
          if (mon !== jeton) return;
          dessinerEmployes(r);
        } catch (e) {
          if (mon === jeton) vider(liste, el('p', { class: 'vide' }, e.message));
        }
      };
      let minuteur = 0;
      const heuresChangent = () => {
        if (!choisie) pause.value = String(pauseAuto(debut.value, fin.value));
        for (const l of lignes.values()) if (!l.ajuste) { l.debut = null; l.fin = null; }
        clearTimeout(minuteur);
        minuteur = setTimeout(lireJournee, 250);
      };
      debut.addEventListener('change', heuresChangent);
      fin.addEventListener('change', heuresChangent);

      const enregistrer = async (envoyer_, bouton) => {
        montrerErreur(err, '');
        const equipe = choisis().map(([id, l]) => {
          const d = l.ajuste && l.debut ? l.debut : debut.value;
          const fi = l.ajuste && l.fin ? l.fin : fin.value;
          return { id, debut: d, fin: fi, pause: choisie ? Number(pause.value) : pauseAuto(d, fi) };
        });
        boutonOccupe(bouton, true);
        try {
          const r = await envoyer('/portal/espace/demenagement/equipe', {
            personne: dem.personne, date: dem.date, debut: debut.value, fin: fin.value, pause: Number(pause.value),
            travail, adresse: dem.depart || '', arrivee: dem.arrivee || '', camion: camion.value.trim(),
            employes: equipe, a_combler: places, envoyer: envoyer_, cle: hex(8),
          });
          change = true;
          f.fermer();
          const avert = (r.avertissements || [])[0];
          const envois = r.envois || [];
          const aMain = aPrevenir(envois);
          if (aMain.length) {
            feuilleEnvois(envois, { titre: 'Équipe publiée', sous: `${pluriel(r.publies || 0, 'quart publié', 'quarts publiés')}.` });
          } else if (passe) annoncer('Heures enregistrées.');
          else if (envoyer_) annoncer(`Équipe publiée. ${resumeAvises(envois)}`.trim());
          else annoncer('Équipe enregistrée, non publiée.');
          if (avert && !aMain.length) setTimeout(() => annoncer(avert, { neutre: true, duree: 7000 }), 600);
        } catch (e) {
          montrerErreur(err, e.message);
          boutonOccupe(bouton, false);
        }
      };
      envoyerBt.addEventListener('click', () => enregistrer(true, envoyerBt));
      sansEnvoi.addEventListener('click', () => enregistrer(false, sansEnvoi));
      heuresBt.addEventListener('click', () => enregistrer(false, heuresBt));

      const info = dem.service || dem.depart || dem.arrivee ? el('dl', { class: 'dm-info' },
        dem.service ? [el('dt', null, 'Service'), el('dd', null, dem.service)] : null,
        dem.depart || dem.arrivee ? [el('dt', null, 'Trajet'), el('dd', null, fleche(dem.depart, dem.arrivee),
          TRAJETS.get(dem.id) ? pastilleTrajet(TRAJETS.get(dem.id)) : null)] : null) : null;
      // Téléphone : les heures communes en une ligne (« 8 h – 16 h, pause 30 min, Camion 2 »), « Modifier » les ouvre.
      // Ouvertes d'office quand l'heure est à fixer ou pour les heures réelles.
      const champsHeures = el('div', { class: 'dm-heures' },
        el('div', { class: 'champ' }, el('label', { for: 'dm-debut' }, 'Début'), debut),
        el('div', { class: 'champ' }, el('label', { for: 'dm-fin' }, 'Fin'), fin),
        el('div', { class: 'champ' }, el('label', { for: 'dm-pause' }, 'Pause'), pause),
        el('div', { class: 'champ' }, el('label', { for: 'dm-camion' }, 'Camion'), camion));
      const ouvert = passe || !(dem.debut || dem.heure);
      const resumeTx = el('span', { class: 'tx num' });
      const majResume = () => {
        const p = Number(pause.value);
        resumeTx.textContent = [plage({ debut: debut.value, fin: fin.value }), p ? `pause ${p}${NB}min` : 'sans pause', camion.value.trim() || null]
          .filter(Boolean).join(', ');
      };
      const lienH = el('span', { class: 'lien' }, ouvert ? 'Masquer' : 'Modifier');
      const bascule = el('button', { type: 'button', class: 'dm-hres tel-seul', 'aria-expanded': String(ouvert), 'aria-controls': 'dm-heures-bloc' },
        resumeTx, lienH);
      const blocHeures = el('div', { class: 'dm-hbloc' + (ouvert ? '' : ' replie'), id: 'dm-heures-bloc' }, bascule, champsHeures);
      bascule.addEventListener('click', () => {
        const replie = blocHeures.classList.toggle('replie');
        bascule.setAttribute('aria-expanded', String(!replie));
        lienH.textContent = replie ? 'Modifier' : 'Masquer';
        if (!replie) debut.focus();
      });
      for (const c of [debut, fin, pause]) c.addEventListener('change', majResume);
      camion.addEventListener('input', majResume);
      majResume();
      corps.append(
        info,
        blocHeures,
        el('div', { class: 'dm-sect' }, el('h3', { class: 'dm-t' }, demenageur() ? 'Déménageurs' : 'Employés'), compte, liste),
        passe ? null : el('div', { class: 'dm-places' },
          el('div', null, el('b', null, 'Places à combler'), el('small', null, 'Quarts sans employé, offerts aux employés')),
          el('div', { class: 'dm-pas' }, moins, nbPlaces, plus)),
        el('div', { class: 'rangee-bt pied-colle dmf-pied' }, err, ...(passe ? [heuresBt] : [envoyerBt, sansEnvoi])));
      maj();
      lireJournee();
    },
  });
}

// ─── Ailleurs : fiche du client, tableau de bord ───────────────────────────
const MOIS_NOMS = Object.fromEntries(MOIS.map((m, i) => [m.normalize('NFD').replace(/[̀-ͯ]/g, ''), i + 1]));
const sansAccents = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// La date d'un détail de demande (« 2026-12-10 », « 10/12/2026 », « 10 décembre [2026] »), sinon ''
function dateDeDetail(valeur) {
  const s = sansAccents(valeur);
  let m = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = s.match(/(\d{1,2})(?:er)?\s+([a-z]+)\.?(?:\s+(\d{4}))?/);
  if (m && MOIS_NOMS[m[2]]) {
    const mois = MOIS_NOMS[m[2]];
    let annee = m[3] ? Number(m[3]) : maintenant().getFullYear();
    if (!m[3]) {
      const ref = Date.parse(aujourdHui() + 'T12:00:00Z');
      const proche = [annee - 1, annee, annee + 1].map(a => ({ a, ecart: Math.abs(Date.UTC(a, mois - 1, Number(m[1]), 12) - ref) })).sort((x, y) => x.ecart - y.ecart)[0];
      annee = proche.a;
    }
    return `${annee}-${String(mois).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return '';
}

// Le travail écrit dans une demande : son jour, et son heure si le client l'a écrite (« 10 décembre à 8 h »), sinon null
const HEURE_RE = /(?:^|[^\d:])([01]?\d|2[0-3])\s*(?:h(?:eures?)?(?![a-z])|:)\s*([0-5]\d)?(?!\d)/;
export function travailDemande(details) {
  for (const [libelle, valeur] of details || []) {
    if (!/(date|jour|demenagement)/.test(sansAccents(libelle))) continue;
    const date = dateDeDetail(valeur);
    if (!date) continue;
    const reste = sansAccents(valeur).replace(/\d{4}-\d{2}-\d{2}t?/, ' ');
    const m = /[ap]\.?m\b/.test(reste) ? null : reste.match(HEURE_RE);      // « 8 pm » : au patron de l'écrire
    return { date, heure: m ? hhmm(Number(m[1]) * 60 + Number(m[2] || 0)) : '' };
  }
  return null;
}

// Les travaux d'un client à l'horaire, lus une fois pour toute sa fiche (relire : une équipe vient de changer)
export function travauxDuClient(id) {
  let lecture = null;
  return (relire = false) => {
    if (!lecture || relire) lecture = lire('/portal/espace/demenagements?personne=' + encodeURIComponent(id));
    return lecture;
  };
}

// Fiche du client : sous la demande ou la soumission, « Équipe : Samuel, Olivier » et « Assigner l'équipe » ou « Modifier
// l'équipe » pour le travail de ce jour. Rien tant qu'il n'est pas à l'horaire.
export function ligneEquipeFiche(hote, date, travaux) {
  if (!hote || !date || date < plusJours(aujourdHui(), -14)) return;
  const zone = el('div', { class: 'dm-fiche', hidden: true });
  hote.append(zone);
  const dessiner = async relire => {
    try {
      const d = ((await travaux(relire)).demenagements || []).find(x => x.date === date);
      zone.hidden = !d;
      if (!d) return;
      const noms = d.equipe.map(x => prenom(x.nom)).join(', ');
      vider(zone,
        el('div', { class: 'dm-fiche-t' }, el('span', { class: 'dm-fiche-l' }, `Équipe${NB}:`), el('span', null, noms || 'À assigner',
          d.a_combler ? `, ${pluriel(d.a_combler, 'place à combler', 'places à combler')}` : '')),
        el('button', {
          type: 'button', class: 'bt', on: { click: () => feuilleEquipe({ dem: d, apres: () => dessiner(true) }) },
        }, actionEquipe(d)),
        // L'adresse a été corrigée après que l'équipe a été placée : ses quarts portent encore l'ancienne
        d.adresse_a_publier ? el('p', { class: 'aide-champ dm-fiche-n' },
          `L’équipe a encore l’ancienne adresse. Ouvrez «\u00a0${actionEquipe(d)}\u00a0» et publiez de nouveau.`) : null);
    } catch (e) { zone.remove(); }
  };
  dessiner();
}

// Tableau de bord, « Aujourd'hui » : un petit lien « Assigner l'équipe » sur un travail venu d'une demande sans équipe
export async function liensEquipe(carteEl, date) {
  const lignes = [...carteEl.querySelectorAll('.jour-l[data-source="demande"][data-id]')];
  if (!lignes.length) return;
  try {
    const s = await lire('/portal/espace/demenagements?semaine=' + lundiDe(date));
    for (const ligne of lignes) {
      const dem = (s.demenagements || []).find(d => d.personne === ligne.dataset.id && d.date === date);
      if (!dem || dem.equipe.length || !ligne.isConnected || ligne.querySelector('.dm-lien')) continue;
      const c = ligne.querySelector('.jour-l__c');
      if (!c) continue;
      c.append(el('button', {
        type: 'button', class: 'dm-lien', 'aria-label': `Assigner l’équipe, ${dem.nom}`,
        on: { click: () => feuilleEquipe({ dem, apres: () => { const l = ligne.querySelector('.dm-lien'); if (l) l.remove(); } }) },
      }, 'Assigner l’équipe'));
    }
  } catch (e) { /* le lien est un plus : sans serveur, rien */ }
}
