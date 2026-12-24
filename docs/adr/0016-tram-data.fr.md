# ADR 0016 : Lignes de tram et données des voies

_[English](0016-tram-data.md)_ · Statut : acceptée · Date : 2026-11-29

## Contexte

Le jeu va permettre de conduire les trams A à E (#138, #139, #140). Une ligne de tram a les mêmes
données horaires qu'une ligne de bus (parcours, arrêts, services), mais elle roule sur des voies,
pas sur le graphe routier, et ses arrêts sont des quais d'un côté de la voie.

## Décision

- Les lignes de tram sont des fichiers de ligne comme les bus, dans `data/grenoble/lines/`, faits
  par `build_line.py` depuis le même GTFS. Leur fichier et leur entrée d'index portent
  `"mode": "tram"` ; sans mode, c'est un bus : les fichiers des bus ne changent pas.
- Tant qu'un tram ne se conduit pas (#139), le menu ne liste que les bus, `network.json`
  (mini-carte) ne contient que les bus, et les constructions du monde (`read_lines`) ne lisent que
  les bus.
- `build_tracks.py` écrit `data/grenoble/tracks.json` : le graphe des voies de circulation tiré de
  l'extrait OSM (`railway=tram`, voies de dépôt écartées, `oneway` gardé), chaque parcours de tram
  recalé dessus (la suite de voies la moins coûteuse qui suit le parcours, en roulant à droite), et
  le quai et le côté de chaque arrêt. Le quai est le plus proche parmi ceux qui bordent la voie
  recalée : le GTFS donne une seule position pour les deux voies d'un terminus. La logique pure est dans
  `tools/tracks.py`.

## Conséquences

- Une seule liste de lignes pour le menu, le monde et la mini-carte quand les trams seront
  conduisibles.
- La construction signale, pour chaque parcours, les tronçons loin des voies recalées et les
  arrêts sans quai ; un parcours sans suite de voies apparaît comme un seul trou.
- Le couloir du monde ne suit pas encore les trams : les tuiles des trams viennent avec #79.

## Alternatives rejetées

- **Un dossier `trams/` séparé** : isole les trams aujourd'hui, mais chaque liste de lignes devrait
  plus tard fusionner deux dossiers.
- **Conduire les trams sur les tracés GTFS** : les tracés ne disent ni la voie, ni l'aiguillage, ni
  le côté du quai qu'emprunte le tram.
