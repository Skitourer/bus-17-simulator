# ADR 0022 : Le piéton, un genre de joueur qui marche librement et voyage dans la flotte

_[English](0022-pedestrian-mode.md)_ · Statut : acceptée · Date : 2026-12-21

## Contexte

Le propriétaire veut aussi jouer un voyageur (#205) : marcher en ville, attendre à un arrêt, monter dans
un bus ou un tram de l'horaire, demander l'arrêt et descendre. Le jeu ne connaît que des joueurs qui
conduisent un véhicule (`src/hd2d/player.js`, `Drive`), et les bus et trams de la flotte suivent
l'horaire tout seuls (`src/hd2d/fleet.js`). Les décisions du propriétaire (2026-12-21) sont dans les
derniers commentaires de #205.

## Décision

- Le piéton est un nouveau genre de joueur (`isWalker`) : son `drive` est un `Walk` (`src/hd2d/walk.js`,
  pur) de la même forme qu'un véhicule (`x`, `y`, `h`, `v`, `center`, `point()`, `busZ`), si bien que le
  chargement des tuiles, la mini-carte et la caméra de suivi marchent sans changement ; les étapes de la
  boucle de jeu propres aux véhicules l'ignorent.
- Dirigé comme dans un jeu d'action, dans la vue à la troisième personne comme dans la vue à hauteur
  d'yeux : la souris donne le cap (capture du pointeur), haut et bas avancent et reculent selon ce cap,
  gauche et droite font des pas de côté ; les touches ne tournent jamais. Manette : stick gauche pour
  se déplacer, stick droit pour regarder (`walk.turnRate`).
- Marche libre partout (trottoirs, places, chaussée), pas sur les trottoirs du graphe routier : un disque de
  `walk.radius` glisse le long d'obstacles injectés (bâtiments par `FootprintIndex.hitWithin`, sans la
  tolérance de 1 m du test du bus ; eau ; véhicules), par pas pas plus longs que son rayon. Hauteurs
  seulement par `Ground.surface(x, y, zRef)` avec un `zRef` qui suit le piéton, comme `busZ`, pour qu'il
  reste sur un tablier de pont ou dessous ; une marche plus haute que `walk.maxStep` ou une descente plus
  profonde que `walk.maxDrop` l'arrête.
- Le voyage suit une clé de service « sens:départ », relue dans la flotte à chaque image ; le véhicule
  n'est jamais promu joueur, et le piéton n'est jamais donné à la flotte comme joueur (les bus feraient la
  queue derrière lui).
- Valeurs dans `game.json` (`walk`), chacune ajoutée par la pull request qui s'en sert la première.

## Conséquences

- Pas de nouvelles données : la marche fonctionne sur toutes les tuiles déjà construites. Traverser la
  route est libre ; les voitures freinent pour le piéton.
- Les emprises à moins de 3 m du tracé d'un joueur n'entrent jamais dans l'index des bâtiments (contours
  OSM imprécis, #51) : un piéton traverserait ces bâtiments le long du tracé tant que le mode piéton ne
  lui donne pas son propre index ou sa propre règle.
- Les monuments restent traversables à pied jusqu'à #324.

## Alternatives rejetées

- Marcher sur les trottoirs du graphe routier, comme la foule de `pedestrians.js` : ni places, ni
  traversée n'importe où, alors que le propriétaire veut les deux (#205).
- Promouvoir le bus emprunté en joueur (le reprendre comme avec `takeOver.js`) : la flotte cesserait de
  le conduire selon son horaire, et le voyageur devrait le conduire.
- Un moteur physique pour les collisions : une dépendance pour un disque face à quelques tests de points.
- Tourner au clavier (gauche et droite font tourner le piéton) : le propriétaire veut la visée à la souris
  avec des pas de côté.
