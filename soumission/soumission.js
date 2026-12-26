// Page publique de soumission : agenceuio.ca/soumission/#<jeton>.
// Le jeton est après « # » : il n'est jamais envoyé au serveur du site, seulement au serveur de l'agence
// (GET /soumission/<jeton>, puis POST …/accepter ou …/refuser). textContent seulement (CSP
// « require-trusted-types-for 'script' »). « #demo », « #demo-acceptee », « #demo-reservee » et « #demo-annulee »
// montrent la page sans serveur.
(function () {
  'use strict';
  var racine = document.documentElement;
  if (window.top !== window.self) {           // jamais affichée dans la page d'un autre
    racine.className += ' encadre';
    return;
  }

  var API = 'https://uio-backend.onrender.com';
  var DELAI_MS = 60000;                        // réseau très lent
  var REVEIL_MS = 6000;
  var NBSP = ' ';
  var DEPOT_RE = /^https:\/\/agenceuio\.ca\/payer\/#[A-Za-z0-9_-]{26}$/;

  var TEXTES = {
    fr: {
      titre: 'Soumission', soumission: 'Soumission', chargement: 'Chargement…',
      reveil: 'La connexion est lente. Un instant, s’il vous plaît.', reessayer: 'Réessayer',
      detail: 'Détail de la soumission', description: 'Description', quantite: 'Quantité', prix: 'Prix', montant: 'Montant',
      sousTotal: 'Sous-total', total: 'Total', note: 'Note', accepter: 'Accepter la soumission', refuser: 'Refuser',
      nom: 'Nom complet', confirmer: 'Confirmer l’acceptation', retour: 'Retour', raison: 'Raison (facultatif)',
      confirmerRefus: 'Confirmer le refus', imprimer: 'Imprimer', question: 'Une question?',
      preparee: 'Préparée pour {client}', date: 'le {date}', valide: 'Valide jusqu’au {date}',
      engagement: 'En confirmant, vous acceptez cette soumission au montant de {total}.',
      depotTitre: 'Dépôt à l’acceptation : {montant}', depotAide: 'Le dépôt réserve la date. Il est déduit du total.',
      depotPaye: 'Dépôt de {montant} payé', depotLien: 'Payer le dépôt', depotAttente: 'L’entreprise vous enverra la demande de dépôt.',
      acceptee: 'Soumission acceptée', accepteeAide: 'Acceptée le {date} par {nom}. L’entreprise a été avisée.', accepteeDepot: 'Acceptée le {date} par {nom}. Il reste à payer le dépôt.', accepteeSans: 'Confirmée par l’entreprise le {date}.',
      refusee: 'Soumission refusée', refuseeAide: 'Refusée le {date}. L’entreprise a été avisée.',
      expiree: 'Cette soumission est expirée.', expireeAide: 'Communiquez avec l’entreprise pour obtenir une nouvelle soumission.',
      annulee: 'Cette soumission a été annulée.', annuleeAide: 'Communiquez avec l’entreprise pour toute question.',
      travailAnnule: 'Réservation du {jour} annulée', depotManque: 'Le dépôt n’a pas été payé à temps. Pour choisir une autre date, communiquez avec l’entreprise.',
      invalide: 'Lien invalide.', invalideAide: 'Vérifiez le lien reçu, ou communiquez avec l’entreprise.',
      panne: 'La soumission ne répond pas pour le moment.', panneAide: 'Réessayez dans un instant.',
      limite: 'Trop de demandes.', limiteAide: 'Réessayez dans quelques minutes.',
      errNom: 'Écrivez votre nom complet.', errPanne: 'L’envoi n’a pas fonctionné. Réessayez dans quelques minutes.',
      errLimite: 'Trop d’essais. Réessayez un peu plus tard.', annonceAcceptee: 'Soumission acceptée.', annonceRefusee: 'Soumission refusée.',
      demo: 'Aperçu de démonstration : aucune donnée n’est envoyée.', cadeau: '{qte} × {prix}',
      tps: 'TPS (5 %)', tvq: 'TVQ (9,975 %)', numTps: 'N° de TPS : {n}', numTvq: 'N° de TVQ : {n}', taxesIncluses: 'Taxes incluses dans les prix.',
      travailTitre: 'Date du travail', travailDe: '{jour}, de {debut} à {fin}', travailA: '{jour}, à {debut}',
      contratTitre: 'Contrat', contratLire: 'Lire le contrat (PDF)', contratLu: 'J’ai lu et j’accepte le contrat.',
      errContrat: 'Lisez et acceptez le contrat.', payerDepot: 'Payer le dépôt de {montant}',
      depotContact: 'Le commerce vous contactera pour le dépôt.',
      depotLimite: 'Payez le dépôt au plus tard le {quand}. Sinon, la réservation est annulée.',
      reservee: 'Réservé pour le {jour} à {heure}', reserveeAide: 'Dépôt de {montant} reçu. L’entreprise a été avisée.', reserveeSans: 'Dépôt de {montant} reçu.',
      demoPayer: 'Démonstration : touchez le bouton pour simuler le paiement du dépôt.'
    },
    en: {
      titre: 'Quote', soumission: 'Quote', chargement: 'Loading…',
      reveil: 'The connection is slow. One moment, please.', reessayer: 'Try again',
      detail: 'Quote details', description: 'Description', quantite: 'Quantity', prix: 'Price', montant: 'Amount',
      sousTotal: 'Subtotal', total: 'Total', note: 'Note', accepter: 'Accept the quote', refuser: 'Decline',
      nom: 'Full name', confirmer: 'Confirm acceptance', retour: 'Back', raison: 'Reason (optional)',
      confirmerRefus: 'Confirm decline', imprimer: 'Print', question: 'Questions?',
      preparee: 'Prepared for {client}', date: 'on {date}', valide: 'Valid until {date}',
      engagement: 'By confirming, you accept this quote for a total of {total}.',
      depotTitre: 'Deposit on acceptance: {montant}', depotAide: 'The deposit secures the date. It is deducted from the total.',
      depotPaye: 'Deposit of {montant} paid', depotLien: 'Pay the deposit', depotAttente: 'The business will send you the deposit request.',
      acceptee: 'Quote accepted', accepteeAide: 'Accepted on {date} by {nom}. The business has been notified.', accepteeDepot: 'Accepted on {date} by {nom}. The deposit is still to be paid.', accepteeSans: 'Confirmed by the business on {date}.',
      refusee: 'Quote declined', refuseeAide: 'Declined on {date}. The business has been notified.',
      expiree: 'This quote has expired.', expireeAide: 'Contact the business to get a new quote.',
      annulee: 'This quote was cancelled.', annuleeAide: 'Contact the business for any question.',
      travailAnnule: 'Booking for {jour} cancelled', depotManque: 'The deposit was not paid in time. To choose another date, contact the business.',
      invalide: 'Invalid link.', invalideAide: 'Check the link you received, or contact the business.',
      panne: 'The quote is not responding right now.', panneAide: 'Try again in a moment.',
      limite: 'Too many requests.', limiteAide: 'Try again in a few minutes.',
      errNom: 'Enter your full name.', errPanne: 'Sending did not work. Try again in a few minutes.',
      errLimite: 'Too many attempts. Try again a little later.', annonceAcceptee: 'Quote accepted.', annonceRefusee: 'Quote declined.',
      demo: 'Demonstration preview: no data is sent.', cadeau: '{qte} × {prix}',
      tps: 'GST (5%)', tvq: 'QST (9.975%)', numTps: 'GST no.: {n}', numTvq: 'QST no.: {n}', taxesIncluses: 'Taxes included in the prices.',
      travailTitre: 'Date of the work', travailDe: '{jour}, from {debut} to {fin}', travailA: '{jour}, at {debut}',
      contratTitre: 'Contract', contratLire: 'Read the contract (PDF)', contratLu: 'I have read and accept the contract.',
      errContrat: 'Read and accept the contract.', payerDepot: 'Pay the {montant} deposit',
      depotContact: 'The business will contact you about the deposit.',
      depotLimite: 'Pay the deposit by {quand}. Otherwise, the booking is cancelled.',
      reservee: 'Booked for {jour} at {heure}', reserveeAide: 'Deposit of {montant} received. The business has been notified.', reserveeSans: 'Deposit of {montant} received.',
      demoPayer: 'Demo: tap the button to simulate the deposit payment.'
    }
  };

  var morceau = (location.hash || '').slice(1);
  var demo = /^demo(-acceptee|-reservee|-annulee)?$/.test(morceau) ? morceau : '';
  var demoPaye = false;                        // démo : « Payer le dépôt » touché
  var jeton = /^[A-Za-z0-9_-]{26}$/.test(morceau) ? morceau : '';

  var etat = { langue: 'fr', choisie: false, donnees: null, erreur: null };
  try {
    var memoire = localStorage.getItem('uio-soumission-langue');
    if (memoire === 'fr' || memoire === 'en') { etat.langue = memoire; etat.choisie = true; }
  } catch (e) { /* stockage bloqué : langue de l'appareil */ }
  if (!etat.choisie && /^en\b/i.test(navigator.language || '')) etat.langue = 'en';

  function $(id) { return document.getElementById(id); }
  function t() { return TEXTES[etat.langue]; }
  function locale() { return etat.langue === 'en' ? 'en-CA' : 'fr-CA'; }
  function modele(texte, valeurs) {
    return texte.replace(/\{(\w+)\}/g, function (m, k) { return valeurs[k] === undefined ? '' : valeurs[k]; })
      .replace(/\.\.(\s|$)/g, '.$1');                  // « 8:00 a.m. » ou « déc. » en fin de phrase : un seul point
  }

  function argent(cents) {
    var n = Number(cents) / 100;
    var texte;
    try { texte = new Intl.NumberFormat(locale(), { style: 'currency', currency: 'CAD' }).format(n); }
    catch (e) { texte = n.toFixed(2) + ' $'; }
    return texte.replace(/[\s ]/g, NBSP);
  }
  function nombre(n) {
    try { return new Intl.NumberFormat(locale(), { maximumFractionDigits: 2 }).format(Number(n)); }
    catch (e) { return String(n); }
  }
  function date(iso, jourSeul) {
    var d = new Date(jourSeul ? iso + 'T12:00:00Z' : iso || '');
    if (isNaN(d.getTime())) return '';
    try {
      var o = { day: 'numeric', month: 'long', year: 'numeric', timeZone: jourSeul ? 'UTC' : 'America/Toronto' };
      var texte = new Intl.DateTimeFormat(locale(), o).format(d);
      return locale().indexOf('fr') === 0 ? texte.replace(/^1 /, '1er ') : texte;   // « 1er décembre »
    } catch (e) { return d.toISOString().slice(0, 10); }
  }
  // « samedi 12 décembre 2026 » (long) ou « sam. 12 déc. » (court), pour « AAAA-MM-JJ »
  function jour(cle, court) {
    var d = new Date(cle + 'T12:00:00Z');
    if (isNaN(d.getTime())) return '';
    try {
      var o = court ? { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }
        : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' };
      var texte = new Intl.DateTimeFormat(locale(), o).format(d);
      return locale().indexOf('fr') === 0 ? texte.replace(/ 1 /, ' 1er ') : texte;
    } catch (e) { return cle; }
  }
  // « vendredi 11 décembre à 8 h » (heure du Québec) ; en anglais « Friday, December 11 at 8:00 a.m. »
  function limiteTexte(iso) {
    var d = new Date(iso || '');
    if (isNaN(d.getTime())) return '';
    try {
      var j = new Intl.DateTimeFormat(locale(), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Toronto' }).format(d);
      var hm = new Intl.DateTimeFormat('en-CA', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Toronto' }).format(d);
      if (locale().indexOf('fr') === 0) j = j.replace(/ 1 /, ' 1er ');
      return j + (etat.langue === 'en' ? ' at ' : ' à ') + heureTexte(hm);
    } catch (e) { return ''; }
  }
  // « 8 h », « 8 h 30 » ; en anglais « 8:00 a.m. »
  function heureTexte(hm) {
    var m = /^(\d{1,2}):(\d{2})$/.exec(hm || '');
    if (!m) return '';
    var h = Number(m[1]), mi = Number(m[2]);
    if (etat.langue === 'en') {
      var suffixe = h < 12 ? ' a.m.' : ' p.m.';
      return ((h % 12) || 12) + ':' + m[2] + suffixe.replace(' ', NBSP);
    }
    return h + NBSP + 'h' + (mi ? NBSP + m[2] : '');
  }
  function lienContrat() {
    return demo ? 'contrat-demo.pdf' : API + '/soumission/' + jeton + '/contrat';
  }

  function annoncer(texte) {
    var zone = $('annonce');
    zone.textContent = '';
    setTimeout(function () { zone.textContent = texte; }, 50);
  }

  // ─── Langue ────────────────────────────────────────────────────────────
  function appliquerLangue() {
    var x = t();
    racine.lang = locale();
    var elements = document.querySelectorAll('[data-t]');
    for (var i = 0; i < elements.length; i++) {
      var cle = elements[i].getAttribute('data-t');
      if (x[cle]) elements[i].textContent = x[cle];
    }
    var bouton = $('langue');
    bouton.textContent = etat.langue === 'en' ? 'Français' : 'English';
    bouton.lang = etat.langue === 'en' ? 'fr' : 'en';
    document.title = etat.donnees && etat.donnees.commerce ? x.titre + ' | ' + etat.donnees.commerce : x.titre;
  }

  $('langue').addEventListener('click', function () {
    etat.langue = etat.langue === 'en' ? 'fr' : 'en';
    etat.choisie = true;
    try { localStorage.setItem('uio-soumission-langue', etat.langue); } catch (e) { /* rien à garder */ }
    appliquerLangue();
    if (etat.erreur) montrerErreur(etat.erreur.cle, etat.erreur.reessayer);
    else if (etat.donnees) rendre();
  });

  // ─── Vues ──────────────────────────────────────────────────────────────
  function montrer(vue) {
    $('etat-chargement').hidden = vue !== 'chargement';
    $('etat-erreur').hidden = vue !== 'erreur';
    $('contenu').hidden = vue !== 'contenu';
  }
  function montrerErreur(cle, reessayer) {
    etat.erreur = { cle: cle, reessayer: reessayer };
    $('erreur-titre').textContent = t()[cle];
    $('erreur-texte').textContent = t()[cle + 'Aide'];
    $('reessayer').hidden = !reessayer;
    $('reessayer').textContent = t().reessayer;
    montrer('erreur');
  }
  function vider(n) { while (n.firstChild) n.removeChild(n.firstChild); }
  function cree(nom, classe, texte) {
    var n = document.createElement(nom);
    if (classe) n.className = classe;
    if (texte !== undefined) n.textContent = texte;
    return n;
  }

  function statut(classe, titre, aide) {
    var s = $('statut');
    s.className = 'statut ' + classe;
    $('statut-titre').textContent = titre;
    $('statut-aide').textContent = aide || '';
    s.hidden = false;
  }

  // Qui a accepté, et ce qui reste à faire. Sans nom : l'entreprise a confirmé elle-même (dépôt reçu autrement)
  function accepteePar(d) {
    var x = t(), reste = d.depot && !d.depot.paye;
    return modele(!d.accepte_nom ? x.accepteeSans : reste ? x.accepteeDepot : x.accepteeAide, { date: date(d.decide_le), nom: d.accepte_nom });
  }

  function rendre() {
    var d = etat.donnees, x = t();
    etat.erreur = null;
    $('commerce').textContent = d.commerce || '';
    var meta = [];
    if (d.client) meta.push(modele(x.preparee, { client: d.client }));
    if (d.date) meta.push(modele(x.date, { date: date(d.date) }));
    var m = $('meta');
    var valide = d.validite && (d.statut === 'a_decider' || d.statut === 'expiree');
    m.textContent = meta.join(' ') + (valide ? (meta.length ? '. ' : '') + modele(x.valide, { date: date(d.validite, true) }) : '');
    m.hidden = !m.textContent;

    var tr0 = d.travail, annulee = d.statut === 'annulee';
    $('travail').hidden = !(tr0 && tr0.date) || annulee;           // annulée : la date se lit dans le statut
    if (tr0 && tr0.date) {
      $('travail-quand').textContent = tr0.heure
        ? modele(tr0.fin ? x.travailDe : x.travailA, { jour: jour(tr0.date), debut: heureTexte(tr0.heure), fin: heureTexte(tr0.fin) })
        : jour(tr0.date);
    }
    $('contrat').hidden = !d.contrat;
    if (d.contrat) $('contrat-lien').href = lienContrat();

    var corps = $('corps-lignes');
    vider(corps);
    (d.lignes || []).forEach(function (l) {
      var tr = cree('tr');
      tr.appendChild(cree('td', 'c-d', l.description));
      tr.appendChild(cree('td', 'c-q', nombre(l.quantite)));
      tr.appendChild(cree('td', 'c-p', argent(l.prix_cents)));
      tr.appendChild(cree('td', 'c-t', argent(l.total_cents)));
      tr.appendChild(cree('td', 'c-detail', modele(x.cadeau, { qte: nombre(l.quantite), prix: argent(l.prix_cents) })));
      corps.appendChild(tr);
    });

    var tot = $('totaux');
    vider(tot);
    function rang(libelle, cents, classe) {
      var r = cree('div', classe || '');
      r.appendChild(cree('dt', '', libelle));
      r.appendChild(cree('dd', '', argent(cents)));
      tot.appendChild(r);
    }
    if (d.taxes && d.taxes !== 'aucune') {
      rang(x.sousTotal, d.sous_total_cents);
      rang(x.tps, d.tps_cents);
      rang(x.tvq, d.tvq_cents);
    }
    rang(x.total, d.total_cents, 'grand');

    var dep = d.depot;
    var bloc = $('depot'), lien = $('depot-lien');
    // Refusée, expirée ou annulée : plus rien à payer ; un dépôt déjà payé se voit toujours
    bloc.hidden = !dep || (!dep.paye && d.statut !== 'a_decider' && d.statut !== 'acceptee');
    lien.hidden = true;
    if (dep) {
      var paye = !!dep.paye;
      $('depot-titre').textContent = paye ? modele(x.depotPaye, { montant: argent(dep.montant_cents) }) : modele(x.depotTitre, { montant: argent(dep.montant_cents) });
      var accepte = d.statut === 'acceptee';
      $('depot-aide').textContent = paye ? '' : (accepte && !(dep.lien && DEPOT_RE.test(dep.lien)) ? x.depotContact : x.depotAide);
      if (demo) {
        // Démo : jamais un vrai lien de paiement, ni même une valeur qui y ressemble ; le bouton simule le paiement
        lien.removeAttribute('href');
        lien.removeAttribute('aria-disabled');
        if (accepte && !paye) {
          lien.textContent = modele(x.payerDepot, { montant: argent(dep.montant_cents) });
          lien.setAttribute('role', 'button');
          lien.tabIndex = 0;
          lien.hidden = false;
          $('depot-aide').textContent = x.demoPayer;
        } else if (!paye) {
          $('depot-aide').textContent = etat.langue === 'en'
            ? 'Demo only. No payment will be taken.'
            : 'Démonstration seulement. Aucun paiement ne sera prélevé.';
        }
      } else if (accepte && !paye && dep.lien && DEPOT_RE.test(dep.lien)) {
        lien.href = dep.lien;
        lien.textContent = modele(x.payerDepot, { montant: argent(dep.montant_cents) });
        lien.hidden = false;
      }
      // La limite du dépôt (2026-12-23) : passé ce moment, la réservation s'annule toute seule
      var limite = $('depot-limite');
      var quandLim = !paye && dep.limite ? limiteTexte(dep.limite) : '';
      limite.textContent = quandLim ? modele(x.depotLimite, { quand: quandLim }) : '';
      limite.hidden = !quandLim;
    }

    $('note-bloc').hidden = !d.note;
    $('note').textContent = d.note || '';
    var num = [];
    if (d.no_tps) num.push(modele(x.numTps, { n: d.no_tps }));
    if (d.no_tvq) num.push(modele(x.numTvq, { n: d.no_tvq }));
    if (d.taxes === 'incluses') num.push(x.taxesIncluses);
    $('numeros').textContent = num.join(', ');
    $('numeros').hidden = !num.length;

    var s = $('statut');
    s.hidden = true;
    $('decision').hidden = d.statut !== 'a_decider';
    if (d.statut === 'acceptee' && d.reservee && d.travail && d.travail.date) {
      statut('ok', modele(x.reservee, { jour: jour(d.travail.date, true), heure: heureTexte(d.travail.heure) }),
        dep && dep.paye ? modele(d.accepte_nom ? x.reserveeAide : x.reserveeSans, { montant: argent(dep.montant_cents) }) : accepteePar(d));
    } else if (d.statut === 'acceptee') {
      statut('ok', x.acceptee, accepteePar(d));
    } else if (d.statut === 'refusee') {
      statut('annule', x.refusee, modele(x.refuseeAide, { date: date(d.decide_le) }));
    } else if (d.statut === 'expiree') {
      statut('attente', x.expiree, x.expireeAide);
    } else if (annulee && d.motif && tr0 && tr0.date) {
      statut('annule', modele(x.travailAnnule, { jour: jour(tr0.date, true) }), d.motif === 'depot' ? x.depotManque : x.annuleeAide);
    } else if (annulee) {
      statut('annule', x.annulee, x.annuleeAide);
    } else {
      $('choix').hidden = false;
      $('form-accepter').hidden = true;
      $('form-refuser').hidden = true;
      $('engagement').textContent = modele(x.engagement, { total: argent(d.total_cents) });
      $('case-contrat').hidden = !d.contrat;
    }

    var tel = (d.telephone || '').replace(/[^\d+]/g, '');
    var q = $('question');
    q.hidden = !tel;
    if (tel) { $('telephone').href = 'tel:' + tel; $('telephone').textContent = d.telephone; }
    $('imprimer').textContent = x.imprimer;
    var ancien = document.querySelector('.demo-bandeau');
    if (ancien) ancien.parentNode.removeChild(ancien);
    if (demo) $('meta').parentNode.appendChild(cree('p', 'demo-bandeau', x.demo));
    appliquerLangue();
    document.title = x.titre + (d.commerce ? ' | ' + d.commerce : '');
    montrer('contenu');
  }

  // ─── Serveur (ou démonstration) ────────────────────────────────────────
  function donneesDemo() {
    var lignes = [
      { description: 'Déménagement 4 ½, trois déménageurs et un camion', quantite: 4, prix_cents: 21000, total_cents: 84000 },
      { description: 'Emballage et boîtes fournies', quantite: 1, prix_cents: 18500, total_cents: 18500 },
      { description: 'Déplacement', quantite: 1, prix_cents: 7500, total_cents: 7500 }
    ];
    var sous = 110000, tps = 5500, tvq = 10973;
    var paye = demo === 'demo-reservee' || demoPaye, annulee = demo === 'demo-annulee';
    return {
      commerce: 'Déménagements Exemple', telephone: '514 555-0100', courriel: 'info@exemple.ca', couleur: '#1D4ED8', langue: 'fr',
      client: 'Amélie C.', date: '2026-12-01T10:40:00-05:00', validite: '2026-12-31',
      statut: annulee ? 'annulee' : demo !== 'demo' ? 'acceptee' : 'a_decider', motif: annulee ? 'depot' : '', lignes: lignes, taxes: 'en_sus',
      sous_total_cents: sous, tps_cents: tps, tvq_cents: tvq, total_cents: sous + tps + tvq,
      no_tps: '123456789 RT 0001', no_tvq: '1234567890 TQ 0001',
      note: 'Prix valable pour un déménagement en semaine. Le camion est fourni avec ses sangles et ses couvertures.',
      depot: { montant_cents: 37942, lien: null, paye: paye, limite: paye || annulee ? null : '2026-12-11T08:00:00-05:00' },
      travail: { date: '2026-12-12', heure: '08:00', fin: '12:00', duree: 240 },
      contrat: { nom: 'Contrat de service.pdf' },
      reservee: paye, reserve_le: paye ? '2026-12-03T09:02:00-05:00' : '',
      decide_le: demo !== 'demo' ? '2026-12-03T08:50:00-05:00' : '', accepte_nom: demo !== 'demo' && !annulee ? 'Amélie Côté' : ''
    };
  }

  function requete(chemin, options) {
    var controle = typeof AbortController === 'function' ? new AbortController() : null;
    var minuterie = setTimeout(function () { if (controle) controle.abort(); }, DELAI_MS);
    options = options || {};
    options.cache = 'no-store';
    options.credentials = 'omit';
    options.mode = 'cors';
    if (controle) options.signal = controle.signal;
    return fetch(API + chemin, options).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (json) {
        clearTimeout(minuterie);
        return { statut: r.status, json: json || {} };
      });
    }, function (err) {
      clearTimeout(minuterie);
      throw err;
    });
  }

  function lire() {
    etat.erreur = null;
    if (demo) { recevoir(donneesDemo()); return; }
    montrer('chargement');
    $('reveil').hidden = true;
    var reveil = setTimeout(function () { $('reveil').hidden = false; }, REVEIL_MS);
    requete('/soumission/' + jeton).then(function (rep) {
      clearTimeout(reveil);
      if (rep.statut === 200 && rep.json && rep.json.statut) recevoir(rep.json);
      else if (rep.statut === 404) montrerErreur('invalide', false);
      else if (rep.statut === 429) montrerErreur('limite', true);
      else montrerErreur('panne', true);
    }, function () {
      clearTimeout(reveil);
      montrerErreur('panne', true);
    });
  }

  function recevoir(donnees) {
    etat.donnees = donnees;
    if (!etat.choisie && (donnees.langue === 'en' || donnees.langue === 'fr') && donnees.langue !== etat.langue) {
      etat.langue = donnees.langue;
    }
    appliquerLangue();
    rendre();
  }

  // ─── Décision ──────────────────────────────────────────────────────────
  function boutonsActifs(actifs, ids) {
    ids.forEach(function (id) { $(id).disabled = !actifs; });
  }
  function erreurDe(rep) {
    var x = t(), code = rep.json && rep.json.code;
    if (code === 'nom') return x.errNom;
    if (code === 'contrat') return x.errContrat;
    return (code === 'limite' || rep.statut === 429) ? x.errLimite : x.errPanne;
  }

  // La suite à l'écran : le dépôt à payer, sinon le statut en haut de la page
  function montrerSuite() {
    var lien = $('depot-lien'), cible = lien.hidden ? $('statut') : $('depot');
    cible.scrollIntoView({ block: cible.offsetHeight < window.innerHeight ? 'center' : 'start' });
    if (!lien.hidden) lien.focus({ preventScroll: true });
  }

  function decider(chemin, corps, ids, zoneErreur) {
    var champ = $(zoneErreur);
    champ.hidden = true;
    boutonsActifs(false, ids);
    if (demo) {
      if (chemin === 'accepter') demo = 'demo-acceptee';
      var d = donneesDemo();
      d.statut = chemin === 'accepter' ? 'acceptee' : 'refusee';
      d.decide_le = new Date().toISOString();
      d.accepte_nom = chemin === 'accepter' ? corps.nom : '';
      if (chemin === 'accepter') d.depot.lien = null;   // démo : aucun lien de paiement
      recevoir(d);
      montrerSuite();
      annoncer(chemin === 'accepter' ? t().annonceAcceptee : t().annonceRefusee);
      return;
    }
    requete('/soumission/' + jeton + '/' + chemin, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },   // requête simple : aucun aller-retour de plus
      body: JSON.stringify(corps)
    }).then(function (rep) {
      if (rep.statut === 200 && rep.json && rep.json.statut) {
        recevoir(rep.json);
        montrerSuite();
        annoncer(chemin === 'accepter' ? t().annonceAcceptee : t().annonceRefusee);
        return;
      }
      boutonsActifs(true, ids);
      var code = rep.json && rep.json.code;
      if (rep.statut === 409 || code === 'introuvable') { lire(); return; }   // déjà décidée, annulée ou expirée : on relit
      champ.textContent = erreurDe(rep);
      champ.hidden = false;
    }, function () {
      boutonsActifs(true, ids);
      champ.textContent = t().errPanne;
      champ.hidden = false;
    });
  }

  function formulaire(nom) {
    $('choix').hidden = nom !== '';
    $('form-accepter').hidden = nom !== 'accepter';
    $('form-refuser').hidden = nom !== 'refuser';
    var f = nom === 'accepter' ? $('nom') : nom === 'refuser' ? $('raison') : $(nom === '' ? 'accepter' : 'nom');
    if (f) f.focus();
  }

  $('accepter').addEventListener('click', function () { formulaire('accepter'); });
  $('refuser').addEventListener('click', function () { formulaire('refuser'); });
  $('annuler-acceptation').addEventListener('click', function () { formulaire(''); });
  $('annuler-refus').addEventListener('click', function () { formulaire(''); });
  $('form-accepter').addEventListener('submit', function (e) {
    e.preventDefault();
    var nom = $('nom').value.replace(/\s+/g, ' ').trim();
    var z = $('accepter-erreur');
    if (nom.length < 2) { z.textContent = t().errNom; z.hidden = false; $('nom').focus(); return; }
    var avecContrat = !!(etat.donnees && etat.donnees.contrat);
    if (avecContrat && !$('contrat-lu').checked) { z.textContent = t().errContrat; z.hidden = false; $('contrat-lu').focus(); return; }
    var corps = { nom: nom };
    if (avecContrat) corps.contrat_lu = true;
    decider('accepter', corps, ['confirmer-acceptation', 'annuler-acceptation'], 'accepter-erreur');
  });
  $('contrat-lu').addEventListener('change', function () {
    var z = $('accepter-erreur');
    if (this.checked && z.textContent === t().errContrat) { z.textContent = ''; z.hidden = true; }
  });
  $('form-refuser').addEventListener('submit', function (e) {
    e.preventDefault();
    decider('refuser', { raison: $('raison').value.trim() }, ['confirmer-refus', 'annuler-refus'], 'refuser-erreur');
  });
  // Démo : « Payer le dépôt » simule le paiement ; le travail est réservé
  function payerDemo(e) {
    if (!demo || !etat.donnees || etat.donnees.statut !== 'acceptee') return;
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    demoPaye = true;
    var d = donneesDemo();
    d.accepte_nom = etat.donnees.accepte_nom || d.accepte_nom;
    recevoir(d);
    window.scrollTo(0, 0);
    annoncer(modele(t().reservee, { jour: jour(d.travail.date, true), heure: heureTexte(d.travail.heure) }));
  }
  $('depot-lien').addEventListener('click', payerDemo);
  $('depot-lien').addEventListener('keydown', payerDemo);
  $('reessayer').addEventListener('click', lire);
  $('imprimer').addEventListener('click', function () { window.print(); });
  window.addEventListener('hashchange', function () { location.reload(); });
  // Retour arrière depuis la page de paiement : le navigateur peut remontrer la page gardée en mémoire
  // (« Payer le dépôt » encore visible après le paiement). On relit la soumission pour montrer son vrai état.
  window.addEventListener('pageshow', function (e) {
    if (e.persisted && !demo && jeton) lire();
  });

  appliquerLangue();
  if (demo || jeton) lire();
  else montrerErreur('invalide', false);
})();
