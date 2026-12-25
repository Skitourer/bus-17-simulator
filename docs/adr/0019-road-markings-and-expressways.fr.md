# ADR 0019 : Marquage des voies et voies rapides

_[English](0019-road-markings-and-expressways.md)_ · Statut : acceptée · Date : 2026-12-18

## Contexte

Les autoroutes et les routes nationales étaient rangées dans la classe `primary` : le jeu ne
distinguait pas l'A480 d'un boulevard. Une 2×2 voies est faite de deux tronçons à sens unique, et
les sens uniques n'avaient aucun marquage ; les tunnels non plus.

## Décision

- `roads.json` reçoit un indicateur `expressway`, ajouté en fin de table : les autoroutes et
  leurs bretelles, et les routes `trunk` marquées `motorroad=yes` ou à sens unique (chaussées
  séparées). Une nationale à une seule chaussée qui traverse une ville reste une rue.
- Le nombre de voies est la largeur de la chaussée comptée en `LANE_WIDTH` (la largeur venait
  déjà de `lanes`).
- Les tuiles reçoivent `lane_lines` (tirets entre les voies de même sens, et lignes d'axe dans les
  tunnels) et `edge_lines` (lignes de rive des voies rapides), sous la forme
  `[kind, level, x, y, ...]` ; les lignes de niveau 2 sont dessinées sur le sol du tunnel.
- Les tirets suivent la 7e partie de l'IISR (VC20250404, art. 113 et 114) : lignes d'axe et de
  voies en T'1 (traits de 1,5 m, intervalles de 5 m) en agglomération et en T1 (3 m, 10 m) en rase
  campagne et sur les voies rapides ; T4 (39 m, 13 m) le long de la bande d'arrêt d'urgence, T'3
  (20 m, 6 m) en rive des bretelles, ligne continue le long du terre-plein central. Les lignes
  d'axe urbaines existantes (3 m, 5 m, aucun type français) passent en T'1, et les routes de
  campagne reçoivent leur ligne d'axe par `lane_lines`. Les
  valeurs sont dans `game.json` (`world`) ; les lignes restent plus larges que les 2u à 3u réels
  (u = 7,5 cm sur voie rapide) pour rester visibles en HD-2D.

## Conséquences

- Les anciennes tuiles sans les nouvelles clés se chargent toujours (les deux sont facultatives).
- Les voies rapides n'ont ni passage piéton, ni trottoir, ni bordure, ni piéton. Chaque chaussée
  à sens unique (hors bretelle) a une bande d'arrêt d'urgence de 2,5 m à sa droite, dans la
  surface de la route. Les tuiles reçoivent `barriers` (`[kind, level, x, y, ...]`) : un mur en béton
  sur le terre-plein central et une glissière métallique au-delà de la bande d'arrêt d'urgence, ou
  des deux côtés d'une bretelle ou d'une voie rapide à double sens.
- Mise à jour (échangeurs) : les tabliers des ponts portent aussi leur marquage et leurs
  glissières (niveau 1, à la hauteur du tablier) ; un tablier de voie rapide est élargi de 1 m de
  chaque côté pour que les glissières se tiennent devant son parapet. Là où des chaussées se
  chevauchent à une bretelle, une glissière s'arrête à l'autre chaussée, et les lignes d'une
  bretelle s'arrêtent à la voie rapide, dont les lignes continuent.
- Mise à jour (musoirs) : une glissière ne s'arrête avant un carrefour que là où une rue (pas une
  voie rapide) part de son côté ; à une sortie ou une entrée, où ne se rejoignent que des chaussées de
  voie rapide et des bretelles, les glissières continuent jusqu'à l'autre chaussée, et le mur du
  terre-plein central n'est jamais coupé par une bretelle (les bretelles partent et arrivent à droite ;
  OSM les dessine souvent sur la chaussée près du musoir). Là où le tablier d'une bretelle chevauche
  celui de la voie rapide, le jeu omet les morceaux de parapet posés sur l'autre tablier, à peu près à
  sa hauteur.
- Mise à jour (chaînes de tirets, #225) : OSM découpe une chaussée en nombreuses voies, et chacune
  recommençait le motif des tirets : une ligne T4 montrait des tirets de toutes les longueurs. Les tuiles
  gagnent `lane_starts` et `edge_starts` (facultatives, une valeur par ligne, en dm) : à quelle distance
  le long de sa chaîne de tronçons (bout à bout à un nœud sans autre tronçon, dans le même sens) chaque
  ligne commence ; le jeu commence ses tirets à cette phase. Les lignes sont aussi coupées aux bords des
  tuiles, chaque morceau dans sa tuile : une ligne gardée entière dans la tuile de son premier point
  manquait tant que cette tuile, parfois à un kilomètre, n'était pas chargée.
- Mise à jour (ponts, #221) : la ligne d'axe d'une rue à double sens sur un pont en ville passe de
  `centre_lines`, qui n'a pas de niveau et la peignait sur le sol sous le tablier, à `lane_lines`
  (niveau 1). Le jeu coupe les longues lignes en morceaux de `markingStep` (2,5 m) au plus : droites d'un
  bout à l'autre, les lignes de rive passaient jusqu'à 1,4 m sous les tabliers dont la pente change.

## Alternatives rejetées

- Une nouvelle classe de route `motorway` : chaque table par classe (vitesses, largeurs, passages
  piétons) aurait besoin d'une entrée de plus pour ce qui est un indicateur en plus de `primary`.
- Une polyligne par chaîne (#225) : une chaîne court sur de nombreuses tuiles et ne se chargerait
  qu'avec la tuile de son début, et elle change de niveau à chaque pont, alors qu'une ligne n'a qu'un
  niveau.
- Dessiner les lignes depuis `roads.json` dans le jeu : les tuiles portent déjà les lignes d'axe
  coupées aux carrefours, et seule la construction des tuiles connaît les zones de carrefour.
