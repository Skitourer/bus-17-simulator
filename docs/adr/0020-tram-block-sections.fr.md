# ADR 0020 : Cantons des lignes de tram

_[English](0020-tram-block-sections.md)_ · Statut : acceptée · Date : 2026-12-20

## Contexte

Les trams de la flotte ne restaient derrière que les trams de leur propre itinéraire et ceux des
joueurs : sur les troncs communs (B et C, A et E…), les trams de lignes différentes se traversaient,
et rien ne protégeait les aiguillages (#237). `tracks.json` contient le graphe des voies (nœuds et
tronçons) mais aucun nœud OSM `railway=switch` ni `railway=signal`, et les générateurs de données ne
devaient pas changer.

## Décision

- Les cantons sont construits dans le jeu (`src/hd2d/tramBlocks.js`) sur les tronçons de
  `tracks.json` parcourus par les itinéraires de tram, pour que toutes les lignes partagent les mêmes
  cantons.
- Une zone d'aiguillage est un nœud où se rejoignent au moins trois tronçons parcourus (les
  itinéraires s'y séparent, s'y rejoignent ou s'y croisent), avec `tramBlocks.zoneReach` m de chaque
  voie autour ; des nœuds reliés par un morceau trop court pour un tram forment une seule zone.
  Chaque zone est un canton ; les signaux à ses entrées sont les signaux d'aiguillage.
- Entre les zones, une voie est coupée là où l'avant des trams s'arrête aux quais, puis en cantons
  égaux d'au plus `tramBlocks.blockLength` m (400 m).
- Un seul tram à la fois par canton : un tram réserve le canton suivant dès qu'il est à sa distance
  de freinage plus `tramBlocks.reserveMargin` du signal, si aucun autre tram ne l'occupe ni ne l'a
  réservé ; le signal s'ouvre pour lui seul. La flotte s'arrête aux signaux de canton fermés et
  aucun nouveau service n'apparaît sur un canton pris ; les trams des joueurs (écran partagé
  compris) occupent et réservent des cantons, et le joueur qui franchit un signal fermé le brûle
  (#139). En mode fantôme du debug, le joueur n'est pas compté.
- Garde-fou contre l'interblocage : quand des trams à l'arrêt attendent chacun le canton du suivant en
  boucle, le tram de la flotte de cette boucle qui attend depuis le plus longtemps franchit son signal
  fermé ; un tram de la flotte retenu plus de `tramBlocks.deadlockTimeout` (180 s) passe aussi. Le
  tram du joueur n'est jamais autorisé à passer.

## Conséquences

- 332 cantons, 14 zones d'aiguillage et 350 signaux de canton sur le réseau grenoblois ; sur un
  jour de semaine simulé, deux trams de la flotte ne partagent jamais un canton et la plus longue
  attente à un signal de canton est inférieure à deux minutes.
- Deux zones d'aiguillage voisines peuvent bloquer quatre trams en boucle (vu une fois sur un samedi
  simulé) : le garde-fou en laisse passer un, deux trams partagent alors un canton un instant.
- Les signaux de canton sont dessinés avec les signaux de carrefour et ont les mêmes têtes (barre
  blanche R17).
- Un aiguillage cartographié dans OSM mais parcouru par aucun itinéraire n'est pas protégé, pas plus
  qu'une voie de dépôt.

## Alternatives rejetées

- Des cantons coupés le long de chaque itinéraire : les coupures de deux lignes sur un tronc commun
  ne tombent pas au même endroit, leurs trams ne partageraient pas les cantons.
- Les nœuds OSM `railway=switch` et `railway=signal` : il faudrait un nouveau champ de données et
  modifier un générateur, et les aiguillages parcourus par les itinéraires sont déjà connus par le
  graphe.
- La simple occupation sans réservation : deux trams arrivant à une jonction au même pas y entrent
  tous les deux.
