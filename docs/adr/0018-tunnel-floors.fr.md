# ADR 0018 : Sols des tunnels

_[English](0018-tunnel-floors.md)_ · Statut : acceptée · Date : 2026-12-18

## Contexte

Seuls les passages souterrains sous une rue (#86) avaient un sol dans les tuiles ; les autres
tunnels routiers (40 tronçons, 3,8 km, le plus long d'environ 560 m) finissaient par une entrée
sombre de 10 m et aucun véhicule ne les traversait (#175). Leur profil suivait le terrain naturel,
donc passait par-dessus la colline.

## Décision

- Chaque tronçon de tunnel routier a un sol dans la liste `tunnels` de sa tuile, au même format
  qu'avant (`[edge, width, x, y, z, ...]`) : le format des tuiles ne change pas.
- Le sol d'un tunnel est droit entre ses deux nœuds, comme un tablier de pont. Les nœuds à
  l'intérieur d'une suite de tronçons de tunnel prennent la moyenne de leurs voisins pondérée par
  1 / longueur : le sol garde une pente régulière d'une entrée à l'autre ; un groupe de tronçons
  sans entrée garde ses hauteurs naturelles.
- Le sol au-dessus de chaque tunnel reste au moins `CLEARANCE` plus haut que la chaussée ; il n'est
  ouvert que sur les 25 premiers mètres depuis chaque entrée, là où la tranchée remonte vers la
  couverture.
- La circulation traverse tous les tunnels ; les piétons et les voies de guidage les évitent
  toujours.
- Mise à jour (#219) : un tronçon de tunnel de moins de 25 m, entre deux routes ouvertes, sans route
  au sol ni voie de tram au-dessus et sans colline, est dessiné en route ouverte (tunnels OSM sous une
  voie ferrée, un bâtiment ou un pont que les données n'ont pas comme tels). Une sortie de tunnel
  dans la chaussée de la route qu'il passe dessous n'a pas de tête. Le sol au-dessus d'un tunnel n'est
  pas ouvert sous une voie de tram, et les murs de soutènement, piles et quais au-dessus d'un tunnel
  s'arrêtent au-dessus de sa voûte.
- Mise à jour (#219) : des triangles de sol ouverts au-dessus d'une entrée, les parties à côté des parois et
  au-dessus de la dalle du toit sont gardées, dans la liste facultative `mouth_ground` de la tuile
  (`ground_around` dans `tools/overpasses.py`) : ôtés en entier, ils trouaient la colline.

## Conséquences

- Plus d'enregistrements de sol (40 tronçons au lieu des seuls passages souterrains) ; mesuré dans
  la PR.
- Les passages souterrains existants ont un sol droit au lieu du profil naturel avant le creusement :
  un changement de données, pas de format.
- L'intérieur des tunnels (parois, voûte, lampes) et les caméras dedans sont dessinés par le jeu
  (#175, deuxième PR).

## Alternatives rejetées

- Une liste `bores` à part pour les longs tunnels : deux chemins de code pour le même sol.
- Garder le profil naturel avec la limite de pente : le sol montait dans la roche et sortait de la
  colline.
