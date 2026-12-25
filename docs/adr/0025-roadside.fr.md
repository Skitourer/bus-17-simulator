# ADR 0025 : Panneaux routiers et voitures garées depuis OpenStreetMap

_[English](0025-roadside.md)_ · Statut : acceptée · Date : 2026-12-25

## Contexte

Les rues n'avaient ni panneaux routiers ni voitures garées (#80). OpenStreetMap décrit les stops et les
cédez-le-passage par des nœuds, les limitations de vitesse et les sens uniques par des attributs des routes,
et le stationnement soit par les attributs `parking:*` d'une rue, soit par le contour de ses places. À
Grenoble, ces contours en donnent la plus grande part.

## Décision

- `tools/build_roadside.py` écrit `data/grenoble/roadside.json` après les tuiles : chaque panneau (type,
  position, cap de ses lecteurs) et chaque voiture garée (position, cap), par tuile. La logique pure est dans
  `tools/roadside.py`.
- Panneaux : stop et cédez-le-passage à leurs nœuds ; une limitation là où l'on entre sur une route depuis
  d'autres qui ont toutes une autre limite connue ; sens unique et sens interdit aux deux bouts d'une rue à
  sens unique, pas sur les routes à chaussées séparées.
- Voitures : d'abord les places cartographiées (`amenity=parking` avec `parking=street_side` ou `lane`), puis
  les côtés de rue renseignés (`parking:<côté>`, ou l'ancien `parking:lane:<côté>`). Une rue sans l'un ni
  l'autre n'a pas de voiture garée. Quatre places sur cinq sont occupées, toujours les mêmes.
- La chaussée du jeu a la largeur de ses voies : les voitures sont donc à côté, sur le bord du trottoir ; les
  gens les contournent, en biais à 45 degrés, puis reviennent sur le trottoir (`walk` dans le fichier). Une
  voiture qui les enverrait dans un bâtiment est retirée.
- Aucune voiture à moins de 5 m d'un passage piéton, près d'un carrefour, à 20 m autour d'un arrêt de bus,
  sur des voies de tram ou de train, contre un bâtiment ou un arbre, à moins de 2,8 m de l'axe d'une
  ligne, ni à moins de 5 m dans un virage, où un bus déborde.
- Le jeu les dessine avec chaque tuile (`src/hd2d/roadside.js`, pur, et `src/hd2d/roadside3d.js`) : un appel
  de dessin pour les panneaux et deux pour les voitures, jusqu'à `tiles.roadsideDistance`. Les voitures garées
  arrêtent les bus et les piétons ; les panneaux n'arrêtent personne.

## Conséquences

- Les tuiles ne changent pas ; le fichier (environ 0,5 Mo, 0,2 Mo compressé) est chargé une fois au
  démarrage. Sans lui, le jeu tourne sans panneaux ni voitures garées.
- `walk` désigne les routes par leur rang dans `roads.json` : reconstruire ce fichier après l'autre.
- Les panneaux qu'OSM ne décrit pas (stops absents de la carte, dangers) ne sont pas inventés.
- La première version vient de l'API d'OSM, le 2026-12-25, Geofabrik étant injoignable : une reconstruction
  complète depuis l'extrait daté changera quelques positions.

## Alternatives écartées

- **Des listes dans les tuiles** : toutes les tuiles réécrites pour un changement de panneaux, en conflit avec
  tout autre travail sur les tuiles.
- **Des tronçons de stationnement remplis par le jeu** : un fichier plus petit, mais les contrôles avec les
  bâtiments, les arbres et les passages piétons se feraient sur le téléphone du joueur.
- **Des panneaux toujours tournés vers la caméra** : on n'en verrait jamais le dos, et un panneau semblerait
  s'adresser aux mauvais conducteurs.
