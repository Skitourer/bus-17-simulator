# ADR 0023 : Voies ferrées aux hauteurs de la BD TOPO

_[English](0023-train-tracks.md)_ · Statut : acceptée · Date : 2026-12-23

## Contexte

Le propriétaire veut les voies ferrées dans le décor, sans trains qui circulent. Le jeu ne les avait
qu'en traits gris au sol et sur la mini-carte, précis à 1 m et sans hauteur. Le relief du monde est une
grille de 40 m modelée par les rues : il ne contient ni les remblais du chemin de fer ni ses viaducs, et
la plupart des rues qui plongent dessous restent plates.

## Décision

- `tools/build_railways.py` écrit `data/grenoble/railways.json`, après les tuiles : les axes viennent de
  l'extrait OSM (`railway=rail`, sans les tunnels), leurs altitudes des axes ferroviaires de la BD TOPO
  de l'IGN. La logique pure est dans `tools/railways.py`.
- Une voie à moins de 1 m du sol est posée dessus, car les altitudes sont précises à 1,5 m ; au-delà de
  2 m, elle est sur un remblai. Une voie sur une route est un passage à niveau, à fleur de chaussée. Un
  pont laisse au moins 4,5 m au-dessus du côté le plus haut de la route sous son tablier (routes en terrasse
  comprises, ADR 0011), 7 m au-dessus des voies de tram pour leur ligne aérienne, et la voie redescend à
  3,5 %.
- Sous un tablier de route ou de tram que le relief atteint, la voie passe sous le tablier, à son altitude
  BD TOPO si elle est plus basse, et le sol la cache à cet endroit. La construction liste tout endroit où
  une voie ferrée coupe encore un tablier, ou laisse trop peu de place à un bus ou à un tram.
- Au-dessus d'un tunnel routier, la voie est sur un pont (#219) : ses talus descendaient dans l'entrée du
  tunnel et bouchaient la route.
- Un seul profil aux moindres carrés sur tout le réseau lisse les hauteurs, garde les voies parallèles au
  même niveau et tend un pont entre ses extrémités.
- Le jeu les dessine avec les rues de chaque tuile (`src/hd2d/railwayGeometry.js`, pur, et
  `src/hd2d/railway.js`) : ballast et traverses, talus ou murs jusqu'au sol, tabliers et piles.
- Là où le tablier d'un pont ferroviaire cacherait le véhicule, la caméra extérieure descend, se rapproche
  et le voit par-dessous (`src/hd2d/underBridge.js`, pur) ; la vue du ciel reste au-dessus.
  Depuis le 2026-12-24, elle fait de même sous les ponts routiers.
- Aucun arbre à moins de 4 m d'une voie (`build_streets.py`).

## Conséquences

- Le sol des tuiles ne change pas : le ballast et les talus sont posés dessus. Ils n'arrêtent ni les
  véhicules ni les piétons, qui les traversent en dehors des passages à niveau.
- Là où le relief est plus haut que la vraie voie (une tranchée), la voie passe sur le relief.
- Sur la ligne de montagne au sud, le relief grossier donne quelques remblais plus hauts que les vrais.

## Alternatives rejetées

- **Modeler le sol des tuiles**, comme pour les trams (ADR 0016) : toutes les tuiles le long du chemin de
  fer à refaire, et des talus pas plus raides que la grille de sol de 5 m, donc sur les rues voisines.
- **Les seules hauteurs du relief** : le chemin de fer à plat en travers des rues qu'il enjambe.
- **Les axes de la BD TOPO** : un trait pour une double voie, précis à 2,5 m, alors que les quais
  viennent d'OSM.
