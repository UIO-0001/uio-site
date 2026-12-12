// Déménagements : l'équipe assignée par déménagement (un client et une date), au lieu d'un quart par employé.
// - L'onglet « Déménagements » d'Employés : la semaine, un déménagement par carte, son équipe et ses places à combler.
// - La feuille « Équipe du déménagement » : heures communes (Début, Fin, Pause, Camion), les employés pour cette date
//   avec leur état (Libre, Pas disponible, Congé, Déjà placé), « Ajuster » les heures d'un employé, places à combler.
//   Jour passé (avant aujourd'hui) : « Heures réelles » (les quarts publiés changent sur place, sans avis).
//   Le jour même, l'équipe s'envoie encore (un remplaçant le matin du déménagement est prévenu).
// - Les liens « Assigner l'équipe » de la fiche du client et du tableau de bord ouvrent la même feuille.
// Serveur : employes.py (GET /portal/espace/demenagements, POST /portal/espace/demenagement/equipe).
// Les heures de chaque quart se déduisent des heures communes ; l'horaire (grille) reste pour tout ajuster à la main.
import {
  el, vider, squelette, erreurEcran, ouvrirFeuille, annoncer, boutonOccupe, hex, icone, pluriel, nombre, prenom, avatar,
  maintenant, MOIS,
} from './ui.js';
import { lire, envoyer } from './api.js';
import { plusJours, lundiDe, isoJour } from './demo-employes.js';
import { h, plage, jourCourt, selectHeure, feuilleEnvois, libelleOnglet, compterConges, aPrevenir, resumeAvises } from './employes.js';

const NB = ' ';
const JOURS_LONGS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juill.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const PAUSES = [0, 15, 30, 45, 60, 90];
const PLACES_MAX = 10;
const RANG = { libre: 0, dispos: 1, place: 2, conge: 3 };    // les employés libres d'abord
const aujourdHui = () => isoJour(maintenant());

const jourIdx = iso => { const [a, m, j] = iso.split('-').map(Number); return (new Date(Date.UTC(a, m - 1, j)).getUTCDay() + 6) % 7; };
function titreJour(iso) {
  const [, m, j] = iso.split('-').map(Number);
  return `${JOURS_LONGS[jourIdx(iso)]} ${j === 1 ? '1er' : j} ${MOIS[m - 1]}`;
}
function semaineTitre(L) {
  const fin = plusJours(L, 6);
  const [, m1, j1] = L.split('-').map(Number);
  const [, m2, j2] = fin.split('-').map(Number);
  return m1 === m2 ? `${j1} au ${j2} ${MOIS_C[m2 - 1]}` : `${j1} ${MOIS_C[m1 - 1]} au ${j2} ${MOIS_C[m2 - 1]}`;
}
const minutes = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const pauseAuto = (d, f) => { let b = minutes(f) - minutes(d); if (b <= 0) b += 1440; return b > 300 ? 30 : 0; };
const fleche = (a, b) => [a, b].filter(Boolean).join(` →${NB}`);

// Les temps de trajet (Google Maps, trajets.py) arrivent après les cartes : chacune reçoit sa durée quand elle est
// prête ; gardés pour la feuille de l'équipe et le prochain affichage.
const TRAJETS = new Map();
const pastilleTrajet = t => el('span', { class: 'dm-duree num', title: 'Temps de route en voiture, sans circulation, selon Google Maps' }, icone('trajet'), t.texte);
async function chargerTrajets(zone, L, vivant) {
  try {
    const r = await lire('/portal/espace/trajets?semaine=' + L);
    if (!vivant() || !r || !r.disponible) return;
    for (const [id, t] of Object.entries(r.trajets || {})) {
      if (!t || !t.texte) continue;
      TRAJETS.set(id, t);
      const ligne = zone.querySelector(`.dm-carte[data-dem="${CSS.escape(id)}"] .dm-trajet`);
      if (ligne && !ligne.querySelector('.dm-duree')) ligne.append(pastilleTrajet(t));
    }
  } catch (e) { /* le temps de trajet est un plus : sans lui, les cartes restent les mêmes */ }
}

// Le mot de l'unité : « déménageurs » chez un déménageur, « employés » ailleurs
const unites = libelle => (libelle === 'Déménagements' ? ['déménageur', 'déménageurs'] : ['employé', 'employés']);

// ─── L'onglet ──────────────────────────────────────────────────────────────
export async function onglet(zone, L, vivant) {
  const charger = async () => {
    try {
      const s = await lire('/portal/espace/demenagements?semaine=' + L);
      if (!vivant()) return;
      libelleOnglet(s.libelle);
      if (typeof s.conges_a_decider === 'number') compterConges(s.conges_a_decider);
      dessiner(zone, s, charger);
      if ((s.demenagements || []).some(d => d.depart && d.arrivee)) chargerTrajets(zone, L, vivant);
    } catch (e) { if (vivant()) erreurEcran(zone, e, charger); }
  };
  await charger();
}

function barre(s, charger) {
  const L = s.semaine;
  const aller = iso => { location.hash = '#employes/demenagements/' + iso; };
  const auj = lundiDe(aujourdHui());
  return el('div', { class: 'em-barre' },
    el('div', { class: 'em-sem' },
      el('button', { type: 'button', class: 'bt q ic', 'aria-label': 'Semaine précédente', on: { click: () => aller(plusJours(L, -7)) } }, icone('retour')),
      el('b', { class: 'num' }, semaineTitre(L)),
      el('button', { type: 'button', class: 'bt q ic', 'aria-label': 'Semaine suivante', on: { click: () => aller(plusJours(L, 7)) } }, icone('chev')),
      L !== auj ? el('button', { type: 'button', class: 'bt q', on: { click: () => aller(auj) } }, 'Cette semaine') : null),
    el('div', { class: 'em-act' },
      // Téléphone : un bouton rond « + » sur la ligne de la semaine (le texte reste lu par le lecteur d'écran)
      el('button', { type: 'button', class: 'bt dm-ajout', on: { click: () => feuilleAjout({ libelle: s.libelle, apres: charger }) } },
        icone('ajout'), el('span', { class: 'txt' }, s.libelle === 'Déménagements' ? 'Ajouter un déménagement' : 'Ajouter un travail'))));
}

const pastille = (texte, sorte) => el('span', { class: 'pst ' + sorte }, el('i', { 'aria-hidden': 'true' }), texte);

function etatDe(d) {
  if (!d.equipe.length && !d.a_combler) return null;
  if (d.a_envoyer) return pastille('À envoyer', 'att');
  if (!d.equipe.length) return null;
  return pastille(d.equipe.every(x => x.confirme_le) ? 'Confirmé' : 'Envoyé', d.equipe.every(x => x.confirme_le) ? 'ok' : 'gris');
}

function pastilleEmploye(x) {
  const texte = x.etat === 'brouillon' ? (x.modifie ? 'modifié, non envoyé' : 'non envoyé') : x.confirme_le ? 'confirmé' : 'envoyé';
  return el('li', {
    class: 'dm-eq' + (x.etat === 'brouillon' ? ' brouillon' : x.confirme_le ? ' confirme' : ''),
    'aria-label': `${x.nom}, ${texte}`,
  }, prenom(x.nom), x.confirme_le && x.etat !== 'brouillon' ? el('span', { class: 'em-ok', 'aria-hidden': 'true' }, icone('check')) : null);
}

function carteDemenagement(d, s, charger) {
  const heureTxt = d.heure ? h(d.heure) : d.debut ? plage(d) : 'Heure à fixer';
  const vide = !d.equipe.length;
  const action = d.passe && !vide ? 'Heures réelles' : vide ? 'Assigner l’équipe' : 'Modifier l’équipe';
  const etat = etatDe(d);
  const trajet = TRAJETS.get(d.id);
  return el('div', { class: 'dm-carte' + (d.passe ? ' passe' : ''), dataset: { dem: d.id } },
    el('div', { class: 'dm-haut' },
      el('b', { class: 'dm-heure num' + (d.heure || d.debut ? '' : ' a-fixer') }, heureTxt),
      etat),
    el('div', { class: 'dm-corps' },
      el('a', { class: 'dm-nom', href: '#client/' + d.personne }, d.nom),
      d.service ? el('span', { class: 'dm-service' }, d.service) : null,
      d.depart || d.arrivee ? el('span', { class: 'dm-trajet' }, el('span', null, fleche(d.depart, d.arrivee)), trajet ? pastilleTrajet(trajet) : null) : null),
    d.equipe.length || d.a_combler ? el('div', { class: 'dm-equipe' },
      d.equipe.length ? el('ul', { class: 'dm-pastilles', 'aria-label': 'Équipe' }, d.equipe.map(pastilleEmploye)) : null,
      d.a_combler ? el('span', { class: 'dm-combler' }, pluriel(d.a_combler, 'place à combler', 'places à combler')) : null)
      : el('div', { class: 'dm-equipe dm-vide' }, el('span', { class: 'dm-sans' }, 'Aucune équipe'),
        el('span', { class: 'dm-assigner', 'aria-hidden': 'true' }, d.passe ? 'Heures réelles' : 'Assigner l’équipe')),
    el('div', { class: 'dm-bas' },
      el('button', {
        type: 'button', class: 'bt', 'aria-label': `${action}, ${d.nom}, ${jourCourt(d.date)}`,
        on: { click: () => feuilleEquipe({ dem: d, libelle: s.libelle, apres: charger }) },
      }, el('span', { class: 'tel-cache' }, action), icone('chev', 'tel-seul'))));            // téléphone : toute la carte se touche
}

function dessiner(zone, s, charger) {
  const liste = s.demenagements || [];
  const jours = [...new Set(liste.map(d => d.date))].sort();
  const sans = liste.filter(d => !d.equipe.length).length;
  const places = liste.reduce((t, d) => t + d.a_combler, 0);
  const envoyer_ = liste.filter(d => d.a_envoyer).length;
  const resume = liste.length ? el('p', { class: 'em-totaux' },
    el('span', { class: 'tel-cache' }, el('b', { class: 'num' }, nombre(liste.length)), liste.length > 1 ? ` ${s.libelle.toLowerCase()}` : ` ${s.libelle === 'Déménagements' ? 'déménagement' : 'travail'}`),
    sans ? el('span', { class: 'em-t-att' }, el('b', { class: 'num' }, nombre(sans)), sans > 1 ? ' sans équipe' : ' sans équipe') : null,
    places ? el('span', { class: 'em-t-att' }, el('b', { class: 'num' }, nombre(places)), places > 1 ? ' places à combler' : ' place à combler') : null,
    envoyer_ ? el('span', null, el('b', { class: 'num' }, nombre(envoyer_)), envoyer_ > 1 ? ' à envoyer' : ' à envoyer') : null) : null;
  vider(zone, barre(s, charger), resume,
    liste.length
      ? el('div', { class: 'dm-jours' }, jours.map(iso => el('section', { class: 'dm-jour', 'aria-labelledby': 'dm-j-' + iso },
        el('h2', { id: 'dm-j-' + iso, class: 'dm-jour-t' + (iso === aujourdHui() ? ' auj' : '') }, titreJour(iso)),
        el('div', { class: 'dm-liste' }, liste.filter(d => d.date === iso).map(d => carteDemenagement(d, s, charger))))))
      : el('div', { class: 'carte' }, el('p', { class: 'vide' }, `Aucun ${s.libelle === 'Déménagements' ? 'déménagement' : 'travail'} cette semaine.`)));
}

// ─── Ajouter un déménagement : un client et une date, puis la même feuille ──
function feuilleAjout({ libelle, apres }) {
  ouvrirFeuille({
    titre: libelle === 'Déménagements' ? 'Ajouter un déménagement' : 'Ajouter un travail', focusChamp: false,
    construire(corps, f) {
      let choisi = null;
      const chercher = el('input', { class: 'entree', id: 'dm-client', type: 'search', autocomplete: 'off', maxlength: '60', placeholder: 'Rechercher un client' });
      const resultats = el('div', { class: 'em-clients', role: 'listbox', 'aria-label': 'Clients', hidden: true });
      const retenu = el('div', { class: 'em-client-choisi', hidden: true });
      const jour = el('input', { class: 'entree', id: 'dm-date', type: 'date', value: aujourdHui(), required: true });
      const err = el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
      const suite = el('button', { type: 'submit', class: 'bt p plein' }, 'Continuer');
      const choisir = cl => {
        choisi = cl;
        vider(retenu, el('span', null, cl.nom), el('button', {
          type: 'button', class: 'bt q', on: { click: () => { choisi = null; retenu.hidden = true; chercher.hidden = false; chercher.value = ''; chercher.focus(); } },
        }, 'Changer de client'));
        retenu.hidden = false; chercher.hidden = true; resultats.hidden = true;
      };
      let minuteur = 0;
      const lister = async () => {
        const t = chercher.value.trim();
        if (t.length < 2) { resultats.hidden = true; return; }
        try {
          const r = await lire('/portal/espace/employes/clients?q=' + encodeURIComponent(t));
          if (chercher.value.trim() !== t) return;
          vider(resultats, r.clients.length ? r.clients.map(cl => el('button', { type: 'button', role: 'option', class: 'em-client-o', on: { click: () => choisir(cl) } },
            el('b', null, cl.nom), el('small', null, [cl.service, cl.depart].filter(Boolean).join(' · ')))) : el('p', { class: 'vide' }, 'Aucun client trouvé.'));
          resultats.hidden = false;
        } catch (e) { resultats.hidden = true; }
      };
      chercher.addEventListener('input', () => { clearTimeout(minuteur); minuteur = setTimeout(lister, 250); });
      const form = el('form', { class: 'pile', novalidate: true },
        el('div', { class: 'champ' }, el('label', { for: 'dm-client' }, 'Client'), chercher, el('div', null, retenu, resultats)),
        el('div', { class: 'champ' }, el('label', { for: 'dm-date' }, 'Date'), jour),
        err, suite);
      form.addEventListener('submit', ev => {
        ev.preventDefault();
        err.hidden = true;
        if (!choisi) { err.textContent = 'Choisissez un client.'; err.hidden = false; chercher.focus(); return; }
        if (!jour.value) { err.textContent = 'Choisissez la date.'; err.hidden = false; jour.focus(); return; }
        const dem = {
          personne: choisi.id, nom: choisi.nom, date: jour.value, heure: null, service: choisi.service || '', depart: choisi.depart || '',
          arrivee: choisi.arrivee || '', equipe: [], a_combler: 0, debut: null, fin: null, camion: null, travail: '', pause: null,
          passe: jour.value < aujourdHui(),
        };
        feuilleEquipe({ dem, libelle, apres });
      });
      corps.append(form);
    },
  });
}

// ─── La feuille « Équipe du déménagement » ─────────────────────────────────
export function feuilleEquipe({ dem, libelle = 'Déménagements', apres }) {
  let change = false;
  const passe = !!dem.passe;
  const [un, plusieurs] = unites(libelle);
  ouvrirFeuille({
    titre: passe ? 'Heures réelles' : 'Équipe du déménagement', focusChamp: false,
    sous: `${dem.nom} · ${jourCourt(dem.date)}`,
    apres: () => { if (change && apres) apres(); },
    construire(corps, f) {
      const debut0 = dem.debut || dem.heure || '08:00';
      const fin0 = dem.fin || hhmm(Math.min(minutes(debut0) + 240, 1425));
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
      const err = el('p', { class: 'erreur-champ', role: 'alert', hidden: true });
      const envoyerBt = el('button', { type: 'button', class: 'bt p plein' }, 'Envoyer à l’équipe');
      const sansEnvoi = el('button', { type: 'button', class: 'bt plein' }, 'Enregistrer sans envoyer');
      const heuresBt = el('button', { type: 'button', class: 'bt p plein' }, 'Enregistrer les heures');

      const choisis = () => [...lignes.entries()].filter(([, l]) => l.coche);
      const maj = () => {
        const n = choisis().length;
        compte.textContent = n ? `${nombre(n)} ${n > 1 ? plusieurs : un}` : `Aucun ${un} choisi`;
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
                el('span', { class: 'tx' }, el('b', null, q.nom), el('small', { class: 'dm-etat conge' }, `Employé retiré${NB}·${NB}${h(q.debut)} – ${h(q.fin)}`))))));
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
        err.hidden = true;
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
            feuilleEnvois(envois, { titre: 'Équipe envoyée', sous: `${pluriel(r.publies || 0, 'quart envoyé', 'quarts envoyés')}.` });
          } else if (passe) annoncer('Heures enregistrées.');
          else if (envoyer_) annoncer(`Équipe envoyée. ${resumeAvises(envois)}`.trim());
          else annoncer('Équipe enregistrée, non envoyée.');
          if (avert && !aMain.length) setTimeout(() => annoncer(avert, { neutre: true, duree: 7000 }), 600);
        } catch (e) {
          err.textContent = e.message;
          err.hidden = false;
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
      // Téléphone : les heures communes en une ligne (« 8 h – 16 h · pause 30 min · Camion 2 »), « Modifier » les ouvre.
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
          .filter(Boolean).join(' · ');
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
        el('div', { class: 'dm-sect' }, el('h3', { class: 'dm-t' }, libelle === 'Déménagements' ? 'Déménageurs' : 'Employés'), compte, liste),
        passe ? null : el('div', { class: 'dm-places' },
          el('div', null, el('b', null, 'Places à combler'), el('small', null, 'Quarts sans employé, offerts aux employés')),
          el('div', { class: 'dm-pas' }, moins, nbPlaces, plus)),
        err,
        passe ? el('div', { class: 'rangee-bt dmf-pied' }, heuresBt)
          : el('div', { class: 'rangee-bt dmf-pied' }, envoyerBt, sansEnvoi));
      maj();
      lireJournee();
    },
  });
}

// ─── Ailleurs : fiche du client, tableau de bord ───────────────────────────
const MOIS_NOMS = Object.fromEntries(MOIS.map((m, i) => [m.normalize('NFD').replace(/[̀-ͯ]/g, ''), i + 1]));
const sansAccents = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// La date d'un détail de demande (« 2026-12-10 », « 10/12/2026 », « 10 décembre [2026] »), sinon ''
export function dateDeDetail(valeur) {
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

export function dateDeDemenagement(details) {
  for (const [libelle, valeur] of details || []) {
    if (!/(date|jour|demenagement)/.test(sansAccents(libelle))) continue;
    const d = dateDeDetail(valeur);
    if (d) return d;
  }
  return '';
}

async function trouver(personne, date) {
  const s = await lire('/portal/espace/demenagements?semaine=' + lundiDe(date));
  return { s, dem: (s.demenagements || []).find(d => d.personne === personne && d.date === date) || null };
}

// Fiche du client : sous la demande, « Équipe : Samuel, Olivier » et « Assigner l'équipe » ou « Modifier l'équipe »
export function ligneEquipeFiche(carteEl, client, details) {
  const date = dateDeDemenagement(details);
  if (!carteEl || !date || date < plusJours(aujourdHui(), -14)) return;
  const zone = el('div', { class: 'dm-fiche' });
  carteEl.append(zone);
  const dessiner = async () => {
    try {
      const { s, dem } = await trouver(client.id, date);
      const d = dem || {
        personne: client.id, nom: client.nom, date, heure: null, service: '', depart: client.adresse || '', arrivee: '', equipe: [], a_combler: 0,
        debut: null, fin: null, camion: null, travail: '', pause: null, passe: date < aujourdHui(),
      };
      const noms = d.equipe.map(x => prenom(x.nom)).join(', ');
      vider(zone,
        el('div', { class: 'dm-fiche-t' }, el('span', { class: 'dm-fiche-l' }, `Équipe${NB}:`), el('span', null, noms || 'Aucune',
          d.a_combler ? ` · ${pluriel(d.a_combler, 'place à combler', 'places à combler')}` : '')),
        el('button', {
          type: 'button', class: 'bt', on: { click: () => feuilleEquipe({ dem: d, libelle: s.libelle, apres: dessiner }) },
        }, d.equipe.length ? 'Modifier l’équipe' : 'Assigner l’équipe'));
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
        on: { click: () => feuilleEquipe({ dem, libelle: s.libelle, apres: () => { const l = ligne.querySelector('.dm-lien'); if (l) l.remove(); } }) },
      }, 'Assigner l’équipe'));
    }
  } catch (e) { /* le lien est un plus : sans serveur, rien */ }
}
