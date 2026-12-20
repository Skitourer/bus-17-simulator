# ADR 0002 : données du graphe routier et shapely

_[English](0002-road-graph.md)_ · Statut : acceptée · Date : 24/11/2026

## Contexte

Le monde HD-2D dessine chaque voie OpenStreetMap comme un ruban isolé, de largeur fixe
par catégorie. Il n'y a ni carrefours, ni ponts, ni largeurs réelles, et certaines rues
empruntées par le bus manquent : `map.json` ne garde que les grandes catégories, donc la
voie de desserte et la boucle bus du terminus Lycée du Grésivaudan sont absentes (le
parcours quitte les rues dessinées sur environ 50 m). Les surfaces de carrefour, le
découpage des routes et les talus demandent des opérations sur les polygones.

## Décision

- `tools/build_roads.py` écrit `data/grenoble/roads.json` : un graphe dont les nœuds sont
  les extrémités de voies et les nœuds OSM partagés, et dont les arêtes sont des tronçons
  avec catégorie, largeur (balise `width`, sinon `lanes` × 3,25 m, sinon une valeur par
  catégorie ; portée à 5,5 m pour les rues à double sens, et à 6,5 m à double sens ou
  4 m à sens unique sur les tronçons parcourus par la ligne 17, #45), niveau et indicateurs (sens unique, rond-point, pont, tunnel, couloir bus,
  bretelle). Les voies de desserte et les voies bus sont incluses, pas les allées de
  parking.
- Des tableaux compacts (tables des catégories et indicateurs en tête de fichier,
  coordonnées en décimètres) gardent le fichier sous la limite de 1 Mo du pre-commit
  (840 ko pour la zone actuelle).
- Mise à jour (#212) : `roads.json` gagne `crossings`, les passages piétons cartographiés dans
  OSM (nœuds `highway=crossing` sur une route, et là où une voie `footway=crossing` en croise
  une), en coordonnées plates en décimètres ; les tuiles y dessinent leurs bandes.
- Mise à jour (#266) : `roads.json` gagne `maxspeed`, la vitesse limite de chaque tronçon (km/h,
  parallèle à `edges`, 0 inconnue) : `maxspeed` d'OSM ou ses valeurs implicites françaises
  (`FR:urban` 50, `FR:zone30` 30, `FR:rural` 80, `zone:maxspeed`, zones de rencontre 20), reportée sur
  les tronçons de la même route qui n'en ont pas ; le jeu donne au reste une valeur par défaut de sa
  catégorie (`busLimits`) : 50 sur une route principale, 30 sur une petite rue en zone bâtie, 50
  ailleurs, car le drapeau `built_up` manque beaucoup de rues en ville.
- La construction vérifie que chaque mètre des deux sens de la ligne est à moins de 8 m
  d'une route et liste les trous.
- **shapely** (BSD-3-Clause) est la bibliothèque de géométrie des scripts de données
  uniquement ; le jeu ne la charge pas.

## Conséquences

- Le rendu pourra construire carrefours, largeurs, ponts et tunnels à partir d'une seule
  source de données (issues #10 à #14).
- Les scripts de données gagnent une dépendance compilée (paquets shapely et numpy,
  installés par uv).

## Alternatives rejetées

- **Écrire les opérations sur les polygones à la main** : tampons, unions et découpages
  sont faciles à rater ; shapely est la référence.
- **Construire le graphe dans le navigateur** : démarrage plus lent et le même calcul à
  chaque partie ; les données sont statiques.
- **osmnx** : plus lourd (pandas, networkx, ses propres téléchargements) pour ce que fait
  un simple découpage en graphe.
