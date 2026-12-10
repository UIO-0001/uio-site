// Page publique de paiement : agenceuio.ca/payer/#<jeton> (contrat-plan-ajuste §10).
// Le jeton est après « # » : il n'est jamais envoyé au serveur du site, seulement au serveur de
// l'agence (GET /paiement/<jeton>). Le retour de Stripe ajoute « .ok » : la page relit alors la
// demande 5 fois en 10 s ; un retour ne marque jamais rien (seul le webhook de Stripe le fait).
// textContent seulement (CSP « require-trusted-types-for 'script' »).
(function () {
  'use strict';
  var racine = document.documentElement;
  if (window.top !== window.self) {           // jamais affichée dans la page d'un autre
    racine.className += ' encadre';
    return;
  }

  var API = 'https://uio-backend.onrender.com';
  var DELAI_MS = 60000;                        // serveur gratuit endormi : jusqu'à une minute
  var REVEIL_MS = 6000;
  var RELECTURES = 5;
  var ENTRE_RELECTURES_MS = 2000;
  var CHECKOUT_RE = /^https:\/\/checkout\.stripe\.com\//;

  var TEXTES = {
    fr: {
      titre: 'Paiement', demande: 'Demande de paiement', chargement: 'Chargement…',
      reveil: 'Le serveur se réveille. Cela peut prendre jusqu’à une minute.', reessayer: 'Réessayer',
      montant: 'Montant à payer', montantPaye: 'Montant payé', montantSeul: 'Montant', reference: 'Référence', carte: 'Payer par carte',
      debit: 'Payer par débit bancaire', ou: 'ou', interac: 'Virement Interac',
      'interac-aide': 'Envoyez le virement à ce courriel et écrivez la référence dans le message.',
      'interac-aide-nom': 'Envoyez le virement à ce courriel et écrivez votre nom dans le message.',
      courriel: 'Courriel', copier: 'Copier', copie: 'Copié', annonceCopie: 'Copié dans le presse-papiers.',
      securite: 'Paiement sécurisé par Stripe.', question: 'Une question?',
      invalide: 'Lien invalide.', invalideAide: 'Vérifiez le lien reçu par texto, ou communiquez avec l’entreprise.',
      panne: 'Le paiement ne répond pas pour le moment.', panneAide: 'Réessayez dans un instant.',
      limite: 'Trop de demandes.', limiteAide: 'Réessayez dans quelques minutes.',
      paye: 'Paiement reçu le {date}.', payeSansDate: 'Paiement reçu.', payeAide: 'Merci!',
      attente: 'Paiement en cours de confirmation.',
      attenteAide: 'Un débit bancaire peut prendre quelques jours ouvrables.',
      retourAide: 'Votre paiement a été transmis. La confirmation peut prendre quelques minutes.',
      annule: 'Cette demande a été annulée.', annuleAide: 'Pour toute question, communiquez avec l’entreprise.',
      aucun: 'Aucun paiement en ligne n’est offert pour cette demande. Communiquez avec l’entreprise.',
      redirection: 'Redirection vers Stripe…',
      errCarte: 'Le paiement par carte n’est pas offert pour le moment.',
      errMoyen: 'Ce mode de paiement n’est pas offert pour cette demande.',
      errLimite: 'Trop d’essais. Réessayez un peu plus tard.',
      errPanne: 'Le paiement par carte ne répond pas pour le moment. Réessayez dans quelques minutes.'
    },
    en: {
      titre: 'Payment', demande: 'Payment request', chargement: 'Loading…',
      reveil: 'The server is waking up. This can take up to a minute.', reessayer: 'Try again',
      montant: 'Amount due', montantPaye: 'Amount paid', montantSeul: 'Amount', reference: 'Reference', carte: 'Pay by card',
      debit: 'Pay by bank debit', ou: 'or', interac: 'Interac e-Transfer',
      'interac-aide': 'Send the transfer to this email and write the reference in the message.',
      'interac-aide-nom': 'Send the transfer to this email and write your name in the message.',
      courriel: 'Email', copier: 'Copy', copie: 'Copied', annonceCopie: 'Copied to the clipboard.',
      securite: 'Payment secured by Stripe.', question: 'Questions?',
      invalide: 'Invalid link.', invalideAide: 'Check the link you received by text, or contact the business.',
      panne: 'Payments are not responding right now.', panneAide: 'Try again in a moment.',
      limite: 'Too many requests.', limiteAide: 'Try again in a few minutes.',
      paye: 'Payment received on {date}.', payeSansDate: 'Payment received.', payeAide: 'Thank you!',
      attente: 'Payment being confirmed.',
      attenteAide: 'A bank debit can take a few business days.',
      retourAide: 'Your payment was sent. Confirmation can take a few minutes.',
      annule: 'This request was cancelled.', annuleAide: 'For any question, contact the business.',
      aucun: 'No online payment is offered for this request. Please contact the business.',
      redirection: 'Redirecting to Stripe…',
      errCarte: 'Card payment is not available right now.',
      errMoyen: 'This payment method is not offered for this request.',
      errLimite: 'Too many attempts. Try again a little later.',
      errPanne: 'Card payment is not responding right now. Try again in a few minutes.'
    }
  };

  var morceau = (location.hash || '').slice(1);
  var retour = /\.ok$/.test(morceau);
  if (retour) morceau = morceau.slice(0, -3);
  var jeton = /^[A-Za-z0-9_-]{26}$/.test(morceau) ? morceau : '';

  var etat = { langue: 'fr', choisie: false, donnees: null, erreur: null, relectures: 0 };
  try {
    var memoire = localStorage.getItem('uio-payer-langue');
    if (memoire === 'fr' || memoire === 'en') { etat.langue = memoire; etat.choisie = true; }
  } catch (e) { /* stockage bloqué : langue de l'appareil */ }
  if (!etat.choisie && /^en\b/i.test(navigator.language || '')) etat.langue = 'en';

  function $(id) { return document.getElementById(id); }
  function t() { return TEXTES[etat.langue]; }
  function locale() { return etat.langue === 'en' ? 'en-CA' : 'fr-CA'; }

  function argent(cents) {
    var n = Number(cents) / 100;
    try { return new Intl.NumberFormat(locale(), { style: 'currency', currency: 'CAD' }).format(n); }
    catch (e) { return n.toFixed(2) + ' $'; }
  }

  function date(iso) {
    var d = new Date(iso || '');
    if (isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', year: 'numeric',
        timeZone: 'America/Toronto' }).format(d);
    } catch (e) { return d.toISOString().slice(0, 10); }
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
    document.title = etat.donnees && etat.donnees.commerce ? x.titre + ' · ' + etat.donnees.commerce : x.titre;
  }

  $('langue').addEventListener('click', function () {
    etat.langue = etat.langue === 'en' ? 'fr' : 'en';
    etat.choisie = true;
    try { localStorage.setItem('uio-payer-langue', etat.langue); } catch (e) { /* rien à garder */ }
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
    var x = t();
    etat.erreur = { cle: cle, reessayer: !!reessayer };
    $('erreur-titre').textContent = x[cle];
    $('erreur-texte').textContent = x[cle + 'Aide'];
    $('reessayer').hidden = !reessayer;
    montrer('erreur');
  }

  function rendre() {
    var d = etat.donnees;
    var x = t();
    var statut = d.statut;
    var enRetour = retour && statut === 'a_payer';     // revenu de Stripe : le webhook peut tarder
    var payable = statut === 'a_payer' && !enRetour;
    var m = d.moyens || {};

    $('commerce').textContent = d.commerce || '';
    document.title = d.commerce ? x.titre + ' · ' + d.commerce : x.titre;
    $('montant').textContent = argent(d.montant_cents);
    $('montant-etiquette').textContent = statut === 'paye' ? x.montantPaye : statut === 'annule' ? x.montantSeul : x.montant;
    $('description').textContent = d.description || '';
    $('description').hidden = !d.description;
    $('reference').textContent = d.reference || '';
    $('reference').parentNode.hidden = !d.reference;

    var boite = $('statut');
    var titre = '', aide = '';
    boite.className = 'statut';
    if (statut === 'paye') {
      boite.classList.add('ok');
      var quand = date(d.paye_le);
      titre = quand ? x.paye.replace('{date}', quand) : x.payeSansDate;
      aide = x.payeAide;
    } else if (statut === 'attente' || enRetour) {
      boite.classList.add('attente');
      titre = x.attente;
      aide = enRetour ? x.retourAide : x.attenteAide;
    } else if (statut === 'annule') {
      boite.classList.add('annule');
      titre = x.annule;
      aide = x.annuleAide;
    }
    $('statut-titre').textContent = titre;
    $('statut-aide').textContent = aide;
    boite.hidden = !titre;

    var carte = payable && !!m.carte;
    var debit = payable && !!m.debit;
    var interac = payable && m.interac && m.interac.courriel ? m.interac : null;
    $('moyens').hidden = !payable;
    $('boutons').hidden = !(carte || debit);
    $('payer-carte').hidden = !carte;
    $('payer-debit').hidden = !debit;
    $('ou').hidden = !((carte || debit) && interac);
    $('interac').hidden = !interac;
    if (interac) {
      $('interac-courriel').textContent = interac.courriel;
      var refIx = interac.reference || '';
      $('interac-reference').textContent = refIx;
      $('interac-reference').closest('.ligne-copie').hidden = !refIx;
      document.querySelector('[data-t="interac-aide"]').textContent = refIx ? x['interac-aide'] : x['interac-aide-nom'];
    }
    $('aucun').textContent = x.aucun;
    $('aucun').hidden = !(payable && !carte && !debit && !interac);
    $('securite').hidden = !(carte || debit);

    var tel = String(d.telephone || '').trim();
    $('question').hidden = !tel;
    if (tel) {
      $('telephone').textContent = tel;
      $('telephone').href = 'tel:' + tel.replace(/[^\d+]/g, '');
    }
    etat.erreur = null;
    montrer('contenu');
  }

  // ─── Lecture de la demande ─────────────────────────────────────────────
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
    montrer('chargement');
    $('reveil').hidden = true;
    var reveil = setTimeout(function () { $('reveil').hidden = false; }, REVEIL_MS);
    requete('/paiement/' + jeton).then(function (rep) {
      clearTimeout(reveil);
      if (rep.statut === 200 && rep.json && rep.json.statut) {
        recevoir(rep.json);
      } else if (rep.statut === 404) {
        montrerErreur('invalide', false);
      } else if (rep.statut === 429) {
        montrerErreur('limite', true);
      } else {
        montrerErreur('panne', true);
      }
    }, function () {
      clearTimeout(reveil);
      montrerErreur('panne', true);
    });
  }

  function recevoir(donnees) {
    etat.donnees = donnees;
    if (!etat.choisie && (donnees.langue === 'en' || donnees.langue === 'fr') && donnees.langue !== etat.langue) {
      etat.langue = donnees.langue;
      appliquerLangue();
    }
    rendre();
    if (retour && donnees.statut === 'a_payer' && etat.relectures < RELECTURES) {
      setTimeout(relire, ENTRE_RELECTURES_MS);
    }
  }

  function relire() {                         // retour de Stripe : 5 relectures en 10 s, sans tout effacer
    etat.relectures += 1;
    requete('/paiement/' + jeton).then(function (rep) {
      if (rep.statut === 200 && rep.json && rep.json.statut) recevoir(rep.json);
      else if (etat.relectures < RELECTURES) setTimeout(relire, ENTRE_RELECTURES_MS);
    }, function () {
      if (etat.relectures < RELECTURES) setTimeout(relire, ENTRE_RELECTURES_MS);
    });
  }

  // ─── Payer ─────────────────────────────────────────────────────────────
  function boutonsActifs(actifs) {
    var liste = [$('payer-carte'), $('payer-debit')];
    for (var i = 0; i < liste.length; i++) {
      liste[i].disabled = !actifs;
      var etiquette = liste[i].querySelector('[data-t]');
      etiquette.textContent = t()[etiquette.getAttribute('data-t')];
    }
  }

  function erreurPaiement(texte) {
    var zone = $('payer-erreur');
    zone.textContent = texte;
    zone.hidden = false;
  }

  function payer(moyen) {
    var bouton = $(moyen === 'debit' ? 'payer-debit' : 'payer-carte');
    boutonsActifs(false);
    bouton.querySelector('[data-t]').textContent = t().redirection;
    $('payer-erreur').hidden = true;
    requete('/paiement/' + jeton + '/payer', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },   // requête simple : aucun aller-retour de plus
      body: JSON.stringify({ moyen: moyen })
    }).then(function (rep) {
      var url = rep.json && typeof rep.json.url === 'string' ? rep.json.url : '';
      if (rep.statut === 200 && CHECKOUT_RE.test(url)) {
        location.assign(url);
        return;
      }
      boutonsActifs(true);
      var code = rep.json && rep.json.code;
      if (code === 'paye' || code === 'annule' || code === 'attente') { lire(); return; }
      if (code === 'introuvable') { montrerErreur('invalide', false); return; }
      var x = t();
      erreurPaiement(code === 'carte' ? x.errCarte : code === 'moyen' ? x.errMoyen
        : (code === 'limite' || rep.statut === 429) ? x.errLimite : x.errPanne);
    }, function () {
      boutonsActifs(true);
      erreurPaiement(t().errPanne);
    });
  }

  $('payer-carte').addEventListener('click', function () { payer('carte'); });
  $('payer-debit').addEventListener('click', function () { payer('debit'); });
  $('reessayer').addEventListener('click', lire);

  // ─── Copier ────────────────────────────────────────────────────────────
  function copieDeSecours(texte) {
    var zone = document.createElement('textarea');
    zone.value = texte;
    zone.setAttribute('readonly', '');
    zone.className = 'presse-papiers';
    document.body.appendChild(zone);
    zone.select();
    var reussi = false;
    try { reussi = document.execCommand('copy'); } catch (e) { reussi = false; }
    document.body.removeChild(zone);
    return reussi;
  }

  function copier(bouton) {
    var texte = $(bouton.getAttribute('data-copier')).textContent;
    function fini() {
      bouton.textContent = t().copie;
      bouton.classList.add('copie');
      annoncer(t().annonceCopie);
      setTimeout(function () {
        bouton.textContent = t().copier;
        bouton.classList.remove('copie');
      }, 2000);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texte).then(fini, function () { if (copieDeSecours(texte)) fini(); });
    } else if (copieDeSecours(texte)) {
      fini();
    }
  }

  var boutonsCopier = document.querySelectorAll('[data-copier]');
  for (var i = 0; i < boutonsCopier.length; i++) {
    boutonsCopier[i].addEventListener('click', function (e) { copier(e.currentTarget); });
  }

  // Retour arrière depuis Stripe (page gardée en mémoire) : boutons remis, demande relue.
  window.addEventListener('pageshow', function (e) {
    if (e.persisted && jeton) { boutonsActifs(true); lire(); }
  });
  window.addEventListener('hashchange', function () { location.reload(); });

  appliquerLangue();
  if (jeton) lire();
  else montrerErreur('invalide', false);
})();
