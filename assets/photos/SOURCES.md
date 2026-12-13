# Photos de métier (grand écran)

Photos d’illustration du site, affichées seulement sur les écrans de 1440 px et plus, avec la mention « Photo d’illustration ». Ce ne sont ni nos clients ni notre équipe : ne jamais les présenter comme des clients, des employés ou des témoignages, ni les placer à côté de nos coordonnées.

Elles viennent toutes d’Unsplash, sous la Licence Unsplash (https://unsplash.com/license) : usage commercial gratuit, attribution non requise. La source est notée ici quand même.

| Fichiers | Photo Unsplash | Photographe | Retouches |
|---|---|---|---|
| `plomberie-560.webp`, `plomberie-1120.webp` | https://unsplash.com/photos/c314Gh8dXAo | Timur Shakerzianov (@shaker_jpg) | recadrage |
| `script-720.webp`, `script-1440.webp` | https://unsplash.com/photos/wzIjLL4KB-4 | Timur Shakerzianov (@shaker_jpg) | recadrage, miroir |
| `chauffage-560.webp`, `chauffage-1120.webp` | https://unsplash.com/photos/L5sEqpQukJI | Joel Muniz (@jmuniz) | recadrage, écusson de drapeau effacé sur la manche |
| `electricite-560.webp`, `electricite-1120.webp` | https://unsplash.com/photos/LMb98OOtoYU | colsan ltda (@plataformacolsan) | recadrage, miroir, marque effacée sur le casque |
| `garage-560.webp`, `garage-1120.webp` | https://unsplash.com/photos/jL9zfzTVSwY | Jimmy Nilsson Masth (@jimmynilssonmasth) | recadrage |
| `atelier-420.webp`, `atelier-840.webp` | https://unsplash.com/photos/UZUzvJEvKnI | Sten Rademaker (@stenrademaker) | recadrage, nom de garage effacé sur le chandail |

Toutes : couleurs un peu adoucies (saturation 0,86, contraste 0,96, voile chaud #FFEADD à 5 %), puis WebP en 1x et 2x. Outils : `photos.py` et `retouche.py` (dossier de design du projet).

## Fond d’écran des cellulaires de l’accueil (v18, 2026-12-13)

Depuis la v18, l’accueil n’a plus de photo derrière les écrans : les cellulaires sont rendus en 3D (`assets/produits/tel-*.webp`). Seul le fond de l’écran verrouillé (`tel-verrou-*.webp`, `tel-verrou-en-*.webp`) est une photo : https://www.pexels.com/photo/peaceful-lake-surrounded-by-dense-forest-4600841/ (licence Pexels, https://www.pexels.com/license/ : usage commercial gratuit, attribution non requise), recadrée au format de l’écran, couleurs à 1,05. Les photos de la v17 (`patron-atelier-*`, `cliente-boites-*`, `fond-cellulaire-480`) sont retirées.

## Écrans de l’accueil v20 (2026-12-13)

Les cellulaires sont maintenant en calques : une image de base (écran vide : `tel-verrou-base-*`, `tel-messages-base-*`, et leurs `-en-`) et un calque transparent par notification (`tel-verrou-n1/n2/n3-*`) ou par texto (`tel-messages-m1/m2-*`), que la page fait arriver un par un. Le fond de l’écran verrouillé reste la même photo Pexels 4600841 (voir plus haut). Les fenêtres d’ordinateur montrent des captures, pas des photos : `crm-dossier-*`, `crm-soumission-*`, `crm-horaire-*` (la démo du CRM, entreprise et clients fictifs) et `site-mobilo-page-*` (le nouveau site de Mobilo, sans nom de ville). Sources et scripts : dossier de design du projet, `captures/site-crm-dabord/v20/`.
