# ADR 0011 : Terrasses et murs de soutènement entre routes proches

_[English](0011-terraces.md)_ · Statut : acceptée · Date : 2026-11-28

## Contexte

Le sol est une grille de 5 m et la chaussée est découpée selon ses triangles (ADR 0003). Là où
deux routes plus proches qu'un triangle de sol sont à des hauteurs différentes (les branches d'un
lacet, une route au-dessus d'une autre à flanc de coteau), un triangle portait les deux routes et
la chaussée penchait en travers, jusqu'à 120 % (#92, #108). Un talus ne peut pas les séparer : il
n'y a pas de place entre les routes.

## Décision

- `tools/terraces.py` repère les portions de route à plus de 0,5 m au-dessus d'une route à moins
  de 14,5 m à côté (7,5 m avant #150), et garde celles où le contrôle du build trouve un triangle de chaussée penché.
  Chacune, avec 10 m de plus à chaque bout et hors des carrefours, devient une **terrasse**.
- Une terrasse garde les hauteurs du profil de sa route, à plat en travers. Le sol sous elle et
  entre elle et la route basse est façonné par les autres routes seules, et ne monte jamais
  au-dessus de la terrasse.
- Les tuiles reçoivent une liste `terraces` au format des ponts (`[largeur, x, y, z, ...]`), la
  largeur couvrant la chaussée et ses trottoirs. Les morceaux de chaussée et de trottoir sont
  découpés selon ses bords.
- Dans le jeu, `Ground.h()` renvoie la hauteur de la terrasse à l'intérieur d'une terrasse : le
  bus, la circulation, le marquage et la chaussée s'y posent. Un mur de soutènement en pierre avec
  un muret se dresse le long de ses côtés là où le sol est plus bas (réglages
  `world.retainingWall*`).
- Mise à jour (#150) : une route qui monte dans un virage change de hauteur à l'intérieur d'un triangle de
  sol, et aucune hauteur de ses coins ne la met à plat en travers. Là où le contrôle du build trouve encore,
  une fois les terrasses posées, un triangle penché sous le trajet d'une ligne, la route devient une **portion
  à plat** : une terrasse de quelques mètres (`level_terraces`), d'un endroit où le sol rejoint la route sur
  toute sa largeur au suivant, au-dessus d'un sol qui ne change pas. Elle laisse les trottoirs de côté près
  d'une plateforme de tram et dans les lacets. Une route qui touche une plateforme de tram reste sur le sol,
  car la voie descendrait d'une marche sur la terrasse ; une route au pied d'une
  falaise aussi.
- Mise à jour (#150), dans le jeu : là où deux terrasses se recouvrent, la route la plus proche,
  relativement à sa largeur, donne la hauteur (la première de la liste soulevait la moitié de l'autre route)
  ; après ses bouts, une terrasse continue selon la pente de sa route et
  rejoint peu à peu le sol, sauf à un pont, où elle est bien plus haute que lui ; les
  triangles de sol qui ressortiraient à travers une terrasse sont découpés plus finement et abaissés dessous
  (`src/hd2d/sunkGround.js`, réglages `world.terraceGround*`).
- Mise à jour (#150) : après les liaisons aux nœuds et les limites de pente, les deux chaussées
  d'une route reprennent leur hauteur moyenne (`paired_carriageways`, en douceur sur 30 m depuis
  chaque bout) : chacune était décalée seule, jusqu'à 0,5 m d'écart le long de l'A41 à Venon. Le
  contrôle du build ne compte plus les triangles de sol sous un tablier de pont ou un sol de tunnel
  (`deck_area`) : les véhicules roulent sur le tablier, qui les cache.
- Mise à jour (#153) : le sol caché sous une terrasse au bord d'une voie de tram prend la hauteur de la
  plateforme de la voie là où aucune route au sol ne l'utilise ; à la hauteur de la terrasse, il penchait la
  plateforme jusqu'à 17 %. Une double voie entre deux routes de hauteurs différentes se place entre les deux,
  et la pente d'une voie est limitée sur les tronçons qui se suivent, pour que les deux voies restent au même
  niveau (`tools/trackbed.py`). Plus aucune voie au sol ne penche de plus de 8 % en travers, contre 18 %
  avant.

## Conséquences

- Triangles de chaussée penchés de plus de 7 % en travers : 824 avant, 219 après, 1 sur le trajet
  des lignes (7 %) ; 258 terrasses, 8,3 km de murs ; les tuiles grossissent de 0,3 %.
- Le build se fait en deux passes : la première façonne le sol de chaque tuile et trouve les
  triangles penchés, la seconde le refaçonne autour des terrasses ; il prend toujours environ
  3 minutes.

## Alternatives rejetées

- **Une grille de sol plus fine là où les routes sont proches** : il faudrait environ 2 m entre
  les branches des lacets, une grille variable partout dans les données et le jeu.
- **Des ponts au-dessus de la route basse** : les tabliers ont des piles et des parapets, et les
  véhicules ne prennent leur hauteur que s'ils en sont proches ; une terrasse est du sol.
- **Des terrasses partout où deux routes proches diffèrent en hauteur** : 39 km de murs, surtout
  le long des voies de service et en ville, là où le sol partagé convient déjà.
