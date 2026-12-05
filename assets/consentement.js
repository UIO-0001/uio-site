// Témoins et Google Analytics d'agenceuio.ca (2026-12-05).
// Rien de Google n'est chargé avant que la personne touche « Accepter ». « Refuser » ne charge rien du tout.
// Le choix reste 13 mois dans ce navigateur (localStorage « uio-temoins ») ; le lien « Témoins » du pied de page
// rouvre le bandeau. Textes en français ou en anglais selon <html lang>.
(function () {
  'use strict';
  var ID = 'G-G149S4Q6P8';
  var CLE = 'uio-temoins';
  var DUREE = 395 * 24 * 3600 * 1000;           // 13 mois : on redemande ensuite
  var anglais = /^en/i.test(document.documentElement.lang || '');
  var T = anglais ? {
    titre: 'Cookies',
    texte: 'With your consent, we use Google Analytics to count visits and see which pages help. No advertising.',
    politique: 'Privacy policy', lien: '/en/privacy.html#temoins',
    oui: 'Accept', non: 'Decline'
  } : {
    titre: 'Témoins',
    texte: 'Avec votre accord, nous utilisons Google Analytics pour compter les visites et voir quelles pages sont utiles. Aucune publicité.',
    politique: 'Politique de confidentialité', lien: '/confidentialite.html#temoins',
    oui: 'Accepter', non: 'Refuser'
  };

  function lire() {
    try {
      var v = JSON.parse(localStorage.getItem(CLE) || 'null');
      if (v && (v.choix === 'oui' || v.choix === 'non') && Date.now() - v.quand < DUREE) return v.choix;
    } catch (e) { /* stockage bloqué : on redemande à chaque page */ }
    return null;
  }
  function garder(choix) {
    try { localStorage.setItem(CLE, JSON.stringify({ choix: choix, quand: Date.now() })); } catch (e) { /* rien */ }
  }

  var charge = false;
  function chargerAnalytics() {
    if (charge) return;
    charge = true;
    window['ga-disable-' + ID] = false;
    window.dataLayer = window.dataLayer || [];
    window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date());
    window.gtag('config', ID, {
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      cookie_expires: 395 * 24 * 3600,
      cookie_flags: 'SameSite=Lax;Secure'
    });
    var s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(ID);
    document.head.appendChild(s);
  }
  function effacerTemoins() {
    window['ga-disable-' + ID] = true;
    var domaines = ['', location.hostname, '.' + location.hostname.replace(/^www\./, '')];
    document.cookie.split(';').forEach(function (c) {
      var nom = c.split('=')[0].trim();
      if (!/^_ga(_|$)/.test(nom)) return;
      domaines.forEach(function (d) {
        document.cookie = nom + '=; Max-Age=0; path=/' + (d ? '; domain=' + d : '');
      });
    });
  }

  var style = '' +
    '#bandeau-temoins{position:fixed;z-index:2147483002;left:max(12px,env(safe-area-inset-left,0px));right:max(12px,env(safe-area-inset-right,0px));' +
    'bottom:calc(12px + env(safe-area-inset-bottom,0px));margin:0 auto;max-width:560px;box-sizing:border-box;padding:18px 18px 16px;' +
    'background:var(--blanc,#fff);color:var(--encre,#1F2937);border:1px solid var(--trait,#E3E5E8);border-radius:20px;' +
    'box-shadow:var(--ombre-flotte,0 12px 28px -10px rgba(31,41,55,.25));font-family:var(--police,Arial,sans-serif);font-size:16px;line-height:1.45}' +
    '#bandeau-temoins h2{margin:0 0 4px;font-size:17px;font-weight:700;letter-spacing:0}' +
    '#bandeau-temoins p{margin:0 0 14px;color:var(--texte-2,#5B6472)}' +
    '#bandeau-temoins p a{color:inherit;text-decoration:underline;text-underline-offset:2px}' +
    '#bandeau-temoins .temoins__choix{display:flex;gap:10px}' +
    '#bandeau-temoins button{flex:1;min-height:48px;padding:0 16px;border-radius:12px;font:inherit;font-weight:700;cursor:pointer;' +
    'background:var(--blanc,#fff);color:var(--encre,#1F2937);border:1.5px solid var(--contour,#868D98)}' +
    '#bandeau-temoins button:hover{background:var(--gris,#F4F5F8)}' +
    '#bandeau-temoins button:focus-visible{outline:3px solid var(--anneau,#1F2937);outline-offset:2px}';

  function montrer() {
    if (document.getElementById('bandeau-temoins')) return;
    if (!document.getElementById('temoins-style')) {
      var st = document.createElement('style');
      st.id = 'temoins-style';
      st.textContent = style;
      document.head.appendChild(st);
    }
    var boite = document.createElement('section');
    boite.id = 'bandeau-temoins';
    boite.setAttribute('role', 'region');
    boite.setAttribute('aria-labelledby', 'temoins-titre');
    var h = document.createElement('h2'); h.id = 'temoins-titre'; h.textContent = T.titre;
    var p = document.createElement('p'); p.textContent = T.texte + ' ';
    var a = document.createElement('a'); a.href = T.lien; a.textContent = T.politique; p.appendChild(a);
    var choix = document.createElement('div'); choix.className = 'temoins__choix';
    // Les deux boutons ont le même poids : refuser est aussi simple qu'accepter.
    var non = document.createElement('button'); non.type = 'button'; non.textContent = T.non;
    var oui = document.createElement('button'); oui.type = 'button'; oui.textContent = T.oui;
    choix.appendChild(non); choix.appendChild(oui);
    boite.appendChild(h); boite.appendChild(p); boite.appendChild(choix);
    document.body.appendChild(boite);
    function fermer(c) {
      garder(c);
      boite.remove();
      if (c === 'oui') chargerAnalytics(); else if (charge) { effacerTemoins(); location.reload(); } else effacerTemoins();
    }
    oui.addEventListener('click', function () { fermer('oui'); });
    non.addEventListener('click', function () { fermer('non'); });
  }

  function demarrer() {
    var c = lire();
    if (c === 'oui') chargerAnalytics();
    else if (c === null) montrer();
    document.addEventListener('click', function (e) {
      var lien = e.target.closest && e.target.closest('[data-temoins]');
      if (!lien) return;
      e.preventDefault();
      montrer();
      var b = document.querySelector('#bandeau-temoins button');
      if (b) b.focus();
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer);
  else demarrer();
})();
