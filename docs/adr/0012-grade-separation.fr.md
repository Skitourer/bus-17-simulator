# ADR 0012 : Hauteur libre sous les ponts et passages inférieurs creusés

_[English](0012-grade-separation.md)_ · Statut : acceptée · Date : 2026-11-28

## Contexte

La grille du terrain est trop grossière pour porter les remblais et les déblais des croisements
de routes. Un tablier de pont, droit entre ses extrémités, était souvent à la hauteur de la route
en dessous : les deux niveaux se rejoignaient, les voitures de la route basse étaient happées par
le tablier, et le bus sur le tablier était bloqué par les voitures en dessous (#75).

## Décision

- `tools/overpasses.py` trouve chaque tronçon de pont au-dessus d'une route au sol qui n'est pas
  une de ses rampes, et la hauteur qui manque pour 5,55 m entre la route basse et le tablier
  (4,75 m de hauteur libre des routes françaises plus le tablier de 0,8 m dessiné par le jeu).
- Le tablier monte en dos d'âne à 6 % au plus, ses extrémités inchangées pour que les rampes
  rejoignent toujours les rues ; la route basse descend du reste en déblai à 8 % au plus, ainsi que
  les rues qui la rejoignent, de carrefour en carrefour, sauf les rampes du pont. Une rue
  seulement proche du croisement garde sa hauteur (#164 : un rayon d'environ 60 m abaissait de
  5 m les quais au bout d'un pont). Le sol suit les deux profils comme d'habitude.
- Passages inférieurs (#86) : là où un tunnel passe sous une route au sol qui ne le rejoint pas,
  le tunnel descend autour du croisement jusqu'à ce que la route du dessus soit 5,55 m au-dessus,
  à 8 % au plus, et chaque rampe reliée à une extrémité du tunnel remonte jusqu'à son autre
  extrémité (plus raide si elle est courte). Le sol suit les rampes en tranchée aux talus raides ;
  les rues au-delà des rampes et la route du dessus ne bougent pas. Les tuiles reçoivent les
  planchers des tunnels (`tunnels` : tronçon, puis le format des ponts), dessinés avec murs et
  plafond, et roulés comme des tabliers (`Ground.surface`).
- Un pont de tram finissant sur la berge prenait la hauteur de la berge, sous le quai que sa voie
  croise à niveau juste après : le bout du tablier monte jusqu'à ce que la voie, à 8 % au plus,
  atteigne la route du quai (`raised_deck_ends`), et les rues qui croisent la voie entre les deux
  montent à sa hauteur ; cette montée s'efface le long du pont routier d'où elles viennent
  (`raised_roads`, les deux dans `tools/trackbed.py`). Les bretelles qui partent du même bout de
  pont montent tout droit jusqu'à leur carrefour suivant.
- Hauteurs mesurées (2026-12-23) : près de la gare, le cours Berriat, l'avenue de Vizille, les trams A
  et B et les trains se croisent sur trois niveaux en 100 m, et calculer la hauteur libre un pont à la
  fois mettait la rue Pierre-Sémard à la hauteur du tram en dessous. Là, `tools/surveyed_levels.json`
  donne les hauteurs le long des axes, lues dans le LiDAR HD de l'IGN, et les profils passent par elles
  (`tools/levels.py`), quels que soient les 5,55 m : la vraie tranchée a environ 3 m de profondeur. Les
  rampes et la rue au-dessus de la tranchée sont tenues par des murs sur toute leur longueur et n'ont
  pas de trottoir (ADR 0011). Le jeu ouvre le mur d'une terrasse là où une voie de tram la croise. Quelques points s'écartent du relevé de 0,3 m au plus, là où des voies
  dessinées plus larges que les vraies se recouvrent.
  Depuis le 2026-12-24, le fichier contient aussi le pas de la Gare à Champ Roman (#219, RGE ALTI de
  l'IGN) : le relief mettait la rue, 5 m plus bas en réalité, à la hauteur du tram et des trains qui passent
  au-dessus, et la couverture de son tunnel formait une butte sur le sol.
  Il contient aussi la ligne E du tram et l'avenue vers (-6309, -76) (#153, RGE ALTI de l'IGN) : elles sont
  plates, et la grille de relief de 40 m y mettait une bosse de 3 m.
  Il contient aussi les deux bouts
  des tunnels jumeaux de l'A51 (RGE ALTI au nord, BD TOPO côté viaducs au sud) : l'autoroute y entrait
  jusqu'à 9 m trop haut.
- Là où un tram passe sous un pont routier, le fil de contact descend à 4 % (`trams.wireGrade`) jusqu'à
  0,2 m sous le tablier, les pantographes le suivent et aucun poteau ne se dresse sous le pont
  (`src/hd2d/contactWire.js`).
- Dans le jeu, les voies de circulation sur un pont roulent sur le tablier (`Ground.deckAt`),
  celles d'un passage inférieur sur son plancher (`Ground.tunnelAt`), les autres sur le sol ; les voitures ignorent les obstacles à plus de `traffic.levelGap` (3 m)
  au-dessus ou en dessous d'elles, et le bus ne heurte ni ne pousse les voitures d'un autre
  niveau.
- L'altitude d'un trajet est lissée et ignore les niveaux : au terminus Cité Jean Macé de la C1, elle est
  plus proche du tablier du pont que de la chaussée en dessous. Un bus placé sur son trajet (départ, arrêt,
  autres bus, chevrons verts) prend la hauteur de la chaussée suivie depuis l'endroit le plus proche sans
  tablier ni tunnel (`Ground.routeHeight`).

## Conséquences

- 51 croisements, aucun avec la hauteur libre avant ; 4 passages inférieurs sous 5 routes, tous
  des voies de service ou secondaires (parkings, passages sous les quais) ; aucun sur le trajet des
  lignes.
- Les côtés des tranchées sont le sol raide de la grille de 5 m, pas des murs de soutènement
  dessinés. Plus de triangles de chaussée penchés avant
  les terrasses (892 au lieu de 824) ; après elles, 218, dont 1 sur le trajet des lignes.

## Alternatives rejetées

- **Relever tout le pont et ses rampes** : les rampes sont des tronçons de toute longueur reliés
  à d'autres rues ; relever leurs extrémités déplace des carrefours, souvent en ville.
- **Abaisser seulement la route basse** : jusqu'à 5 m de déblai, sous le niveau de l'eau le long
  des quais.
- **Un modèle de terrain plus fin (RGE ALTI à 1 m) le long des routes** : lourd, et il ne porte
  toujours pas les tabliers pour lesquels déblais et remblais sont faits.
