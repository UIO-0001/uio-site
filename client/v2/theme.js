// Lu avant l'affichage de l'espace client : le thème choisi (Paramètres → Apparence, la même clé
// « uio-theme » que le site et le CRM : « sombre », « clair », ou rien = celui de l'appareil), l'aurore du fond,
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
  // L'aurore du fond du CRM (Paramètres → Apparence → « Aurore en fond ») : « 0 » = enlevée
  try { if (localStorage.getItem('uio-aurore') === '0') racine.className += ' sans-aurore'; } catch (e) { /* stockage bloqué : aurore affichée */ }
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
})();
