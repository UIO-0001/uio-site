// Lu avant l'affichage de l'espace client : le thème choisi (Paramètres → Apparence, la même clé
// « uio-theme » que le site et le CRM : « sombre », « clair », ou rien = celui de l'appareil)
// et le refus d'être affiché à l'intérieur d'une autre page (« clickjacking »).
(function () {
  'use strict';
  var racine = document.documentElement;
  if (window.top !== window.self) {
    racine.className += ' encadre';
    try { window.top.location.replace(window.self.location.href); } catch (e) { /* page étrangère : on reste caché */ }
    return;
  }
  var choix = '';
  try { choix = localStorage.getItem('uio-theme') || ''; } catch (e) { /* stockage bloqué : thème de l'appareil */ }
  if (choix === 'sombre' || choix === 'clair') racine.setAttribute('data-theme', choix);
  var meta = document.querySelector('meta[name="theme-color"]');
  function couleur() {
    var sombre = choix === 'sombre' || (choix !== 'clair' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    if (meta) meta.setAttribute('content', sombre ? '#0E1013' : '#F3F6FA');
  }
  couleur();
  if (window.matchMedia) {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var suivre = function () { try { choix = localStorage.getItem('uio-theme') || ''; } catch (e) { choix = ''; } couleur(); };
    if (mq.addEventListener) mq.addEventListener('change', suivre); else if (mq.addListener) mq.addListener(suivre);
  }
  // Filet : les fichiers ne vont pas ensemble et l'app ne démarre pas (juste après une mise en ligne, le navigateur garde
  // 10 minutes les vieux modules ; ou un cache abîmé). La version complète de sw.js prend la place, sinon tout est repris
  // du réseau ; une seule fois par onglet. app.js et employe.js posent « data-pret » dès que leurs modules sont là.
  function prendreLaPlace(reg) {
    return new Promise(function (ok) {
      var sw = reg.installing || reg.waiting;
      if (!sw) { ok(false); return; }
      var suivre = function () {
        if (sw.state === 'installed') sw.postMessage('prendre-la-place');
        if (sw.state === 'activated' || sw.state === 'redundant') ok(sw.state === 'activated');
      };
      sw.addEventListener('statechange', suivre);
      suivre();
    });
  }
  function toutReprendre() {
    return Promise.all([].map.call(document.querySelectorAll('link[rel="modulepreload"], link[rel="stylesheet"], script[src]'), function (n) {
      return fetch(n.href || n.src, { cache: 'reload' });
    }));
  }
  window.addEventListener('error', function (e) {
    var fichier = String(e.filename || (e.target && e.target.src) || '');
    if (racine.hasAttribute('data-pret') || fichier.indexOf(location.origin) !== 0 || navigator.onLine === false) return;
    try {
      if (sessionStorage.getItem('uio-repare')) return;
      sessionStorage.setItem('uio-repare', '1');
    } catch (x) { return; }
    var repartir = function () { location.reload(); };
    var enregistre = navigator.serviceWorker ? navigator.serviceWorker.getRegistration() : Promise.resolve(null);
    enregistre.then(function (reg) {
      if (!reg || reg.scope !== new URL('./', location.href).href) return toutReprendre();     // celui de l'autre app reste
      return reg.update().then(function () { return prendreLaPlace(reg); }).then(function (fait) {
        return fait || reg.unregister().then(toutReprendre);
      });
    }).then(repartir, repartir);
  }, true);
  // Première visite sans réseau : « Chargement… » ne reste pas seul à l'écran. Après 15 s, si ni la connexion
  // ni l'app ne s'affichent, une phrase dit quoi faire (test des 19 gestes, 2026-12-20).
  setTimeout(function () {
    var c = document.getElementById('chargement');
    var cx = document.getElementById('connexion');
    var app = document.getElementById('app');
    if (!c || (cx && !cx.hidden) || (app && !app.hidden)) return;
    var p = document.createElement('p');
    p.className = 'chargement-long';
    p.textContent = navigator.onLine === false
      ? 'Pas de connexion Internet. Reconnectez-vous, puis rechargez la page.'
      : 'Le chargement est long. Vérifiez votre connexion, puis rechargez la page.';
    c.appendChild(p);
  }, 15000);
})();
