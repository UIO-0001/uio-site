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
