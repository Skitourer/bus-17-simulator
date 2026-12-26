# ADR 0022 : Le piéton, un genre de joueur qui marche librement et voyage dans la flotte

_[English](0022-pedestrian-mode.md)_ · Statut : acceptée · Date : 2026-12-21 · Amendée : 2026-12-21 (la pull request de la marche : collisions, souris, départ ; l'arrêt de départ), 2026-12-23 (toutes les lignes ; la marche à bord), 2026-12-27 (le sprite animé)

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
  gauche et droite font des pas de côté ; les touches ne tournent jamais. Manette, comme dans un jeu
  d'action à la troisième personne (propriétaire, 2026-12-21) : le stick gauche fait avancer et reculer et
  tourne le piéton sur lui-même, son clic fait courir jusqu'à ce que le stick revienne au repos ; le stick
  droit tourne la caméra autour du piéton (à hauteur des yeux, il tourne le piéton) (`walk.turnRate`).
- Marche libre partout (trottoirs, places, chaussée), pas sur les trottoirs du graphe routier : un disque de
  `walk.radius` glisse le long d'obstacles injectés (bâtiments par `FootprintIndex.hitWithin`, sans la
  tolérance de 1 m du test du bus ; eau ; véhicules), par pas pas plus longs que son rayon. Hauteurs
  seulement par `Ground.surface(x, y, zRef)` avec un `zRef` qui suit le piéton, comme `busZ`, pour qu'il
  reste sur un tablier de pont ou dessous ; une marche plus haute que `walk.maxStep` ou une descente plus
  profonde que `walk.maxDrop` l'arrête.
- Le voyage suit une clé de service « sens:départ », relue dans la flotte à chaque image ; le véhicule
  n'est jamais promu joueur, et le piéton n'est jamais donné à la flotte comme joueur (les bus feraient la
  queue derrière lui).
- On peut monter dans n'importe quel bus ou tram, de n'importe quelle ligne, partout (propriétaire, amendé
  le 2026-12-23). Toutes les lignes de tram roulent dès le départ (cinq lignes). Les lignes de bus ne
  roulent comme de vraies flottes qu'autour du piéton (`src/hd2d/nearbyLines.js`, pur) : une ligne à moins
  de `walk.lines.loadRadius` est chargée et calée sur les rues quelques millisecondes par image, puis roule
  d'après son horaire ; au-delà de `walk.lines.dropRadius` elle dort (aucun départ à simuler) jusqu'à ce
  qu'elle soit de nouveau proche, sauf la ligne empruntée. Les sens d'une flotte ne sont jamais
  qu'ajoutés : les clés « sens:départ » ne changent donc jamais de signification.
- À pied, tous les arrêts se voient (propriétaire, amendé le 2026-12-23) : les poteaux autour du piéton sont
  placés d'après les lignes qui y roulent et les bordures des tuiles chargées (`src/hd2d/cityStops.js`,
  pur), un seul pour toutes les lignes d'un endroit, et redessinés quand il se déplace
  (`src/hd2d/stops3d.js`, trois appels de dessin). La carte prend les arrêts de tout le réseau dans
  `network.json`, qui n'a pas les noms : noms et pastilles viennent avec les lignes proches du piéton.
- Le piéton est un sprite animé (propriétaire, amendé le 2026-12-27, au lieu du personnage 3D prévu le
  2026-12-21) : 8 vues, à l'arrêt, en marche et en course. La planche est calculée au démarrage à partir d'un
  seul corps articulé (`src/hd2d/walkerSprite.js`), donc sans fichier image ni licence ;
  `src/hd2d/walkerMotion.js` (pur) choisit l'image. Seul le dessin se tourne vers le sens de la marche : le cap
  reste celui de la vue.
- Tous les autres ont le même style (propriétaire, 2026-12-27) : passants, voyageurs aux arrêts et à bord,
  conducteurs, en marche, debout ou assis. Ils partagent une seule planche (`src/hd2d/people.js`) : une silhouette
  est calculée une fois par tenue, puis coloriée pour chaque allure. Chaque véhicule ou rue dessine ses personnes
  en un seul appel, et la carte graphique choisit le côté à montrer, donc les rétroviseurs montrent le bon.
- Valeurs dans `game.json` (`walk`), chacune ajoutée par la pull request qui s'en sert la première.

## Conséquences

- Pas de nouvelles données : la marche fonctionne sur toutes les tuiles déjà construites. Traverser la
  route est libre ; les voitures freinent pour le piéton.
- Les emprises à moins de 3 m du tracé d'un joueur n'entrent jamais dans l'index des bâtiments (contours
  OSM imprécis, #51). Le mode piéton se joue seul et un piéton n'a pas de tracé (amendé le 2026-12-21) : le
  monde est construit avec les tracés des seuls conducteurs, aucun en mode piéton, donc toutes les
  emprises arrêtent le piéton. Le prix : un contour OSM qui déborde sur un trottoir le bloque, comme il
  bloquerait une personne ; le piéton le contourne par la chaussée, et « replacer » (R) le remet sur le
  trottoir libre le plus proche.
- Un véhicule qui roule sur le piéton le pousse hors de son contour, du côté libre le plus proche (jamais
  dans un bâtiment, dans l'eau ni dans le véhicule voisin), avec un avertissement ; le piéton peut
  toujours sortir d'un contour dans lequel il se trouve, il n'y reste donc jamais coincé. Les voitures
  freinent pour lui comme pour une personne sur un passage piéton.
- La souris (amendé le 2026-12-21) : un clic dans la vue la capture (verrouillage du pointeur), Échap la
  rend. Échap garde son seul sens, le menu de pause ; rendre la souris ne met jamais le jeu en pause ni ne
  le reprend de lui-même, si bien qu'un seul appui ne libère pas la souris tout en quittant le jeu, que le
  navigateur laisse ou non la page voir cet appui. La pause rend la souris ; après elle, un clic la
  capture de nouveau.
- Le piéton démarre à `walk.startBehind` avant l'endroit où l'on attend à son arrêt, du côté d'où vient
  son véhicule, face à l'arrêt, à l'horloge du service (`gameplay.serviceLeadTime` avant le départ) ; son
  départ reste dans l'horaire de la flotte, son bus ou son tram vient donc.
- L'arrêt de départ (amendé le 2026-12-21) : le menu liste les arrêts du sens (une liste native, le
  sélecteur du système sur téléphone) et, à pied, les heures de passage des services à l'arrêt choisi
  (départ plus l'heure de l'arrêt sur le trajet propre du service ; un service dont le trajet ne passe pas
  par l'arrêt ou s'y termine n'est pas proposé). Le jeu reçoit l'arrêt par son nom (`?stop=`, son premier
  passage sur un trajet en boucle) et l'horloge du jeu (`?time=`, `gameplay.serviceLeadTime` avant le
  passage du service) ; le départ reste celui du service, la flotte et l'horaire ne changent donc pas.
- Les monuments dessinés à la main arrêtent les véhicules et le piéton comme les bâtiments (#324,
  2026-12-23) : leurs contours rejoignent le même index (`src/hd2d/landmarkWalls.js`, pur), avec des
  ouvertures là où l'on passe : le passage d'une porte, entre les poteaux d'un abri, et la chaussée de toute
  route qui traverse un contour.
- À bord (amendé le 2026-12-23) : le piéton est un second `Walk`, dans le repère du véhicule, dont les caisses
  sont déroulées en un seul plan droit (`ridePlan.js`) ; la pose des caisses le place dans le monde, avec un
  fondu autour des soufflets. Ses obstacles sont les boîtes mêmes qui sont dessinées (`busRoom.js`,
  `tramBody.js`) : ce qu'on voit est ce qui bloque ; les places debout qui gêneraient l'allée ou l'accès à une
  porte ne servent pas. Seul le véhicule emprunté a un intérieur, dessiné comme dans les vues de cabine ; un
  tram est alors dessiné avec des modules ouverts.
- Descendre (amendé le 2026-12-23) : l'action et la demande d'arrêt marchent toujours de n'importe où à bord, le
  piéton n'est donc jamais coincé ; passer une porte ouverte à pied a le même effet à tout arrêt. Le piéton
  sort par la porte la plus proche de lui.
- Les autres passagers viennent de `drawService`, tirés d'après le service, comme quand un joueur le conduit
  (`rideCrowd.js`). Ils vont par l'allée jusqu'à une porte et inversement ; ils attendent un peu derrière le
  joueur, puis le traversent plutôt que de le bloquer.

## Alternatives rejetées

- Marcher sur les trottoirs du graphe routier, comme la foule de `pedestrians.js` : ni places, ni
  traversée n'importe où, alors que le propriétaire veut les deux (#205).
- Promouvoir le bus emprunté en joueur (le reprendre comme avec `takeOver.js`) : la flotte cesserait de
  le conduire selon son horaire, et le voyageur devrait le conduire.
- Faire rouler tout le réseau autour du piéton : 29 Mo de fichiers de lignes et environ 200 tracés à caler
  sur les rues avant le départ, et plusieurs fois plus de bus à déplacer à chaque pas, pour des véhicules
  que personne ne voit.
- Garder les lignes qui traversent les tuiles chargées autour de la ligne choisie, comme pour les
  conducteurs : un piéton qui s'en éloigne arrive dans des rues dont les bus ne sont que sur la carte.
- Un moteur physique pour les collisions : une dépendance pour un disque face à quelques tests de points.
- Descendre seulement en marchant jusqu'à une porte : un joueur qui ne la trouve pas, ou sur téléphone,
  manquerait l'arrêt.
- Un personnage en 3D : il détonnerait parmi les passants plats des rues, et demanderait un modèle et ses
  animations.
- Tourner au clavier (gauche et droite font tourner le piéton) : le propriétaire veut la visée à la souris
  avec des pas de côté.
