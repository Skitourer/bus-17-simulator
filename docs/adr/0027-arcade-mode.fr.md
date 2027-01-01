# ADR 0027 : Mode arcade, à pied et au volant des voitures

_[English](0027-arcade-mode.md)_ · Statut : acceptée · Date : 2026-12-31

## Contexte

Le propriétaire veut un mode arcade, « Grenoble en panne ! » : un réparateur du réseau court jusqu'à une voiture,
roule jusqu'à un bus ou un tram en panne et le répare, sans violence. Il est construit par étapes. La première est
la balade libre : marcher, prendre une voiture garée, la conduire, en sortir. Jusqu'ici, le jeu choisissait une
fois pour toutes, au chargement, entre un piéton et un conducteur.

## Décision

- L'arcade est un mode du menu, joué seul, qui commence à un arrêt comme le mode piéton (`mode=arcade` dans
  l'adresse, avec le même arrêt et la même heure). Son menu propose quelques lieux et moments au lieu d'un service ; il
  trouve seul la ligne et le départ dont le jeu a besoin pour placer le début.
- Le joueur reste du début à la fin le piéton de l'ADR 0022. Être au volant est un état, comme voyager en bus : la
  voiture est un `Drive` (le modèle bicyclette du bus) avec la carrosserie d'une voiture et ses propres valeurs
  (`arcade` dans `game.json`), et le piéton est emporté en son milieu. Les tuiles, la carte, les lignes autour et
  l'éclairage public, qui suivent le piéton, ne changent pas.
- Toutes les voitures se prennent, garées (ADR 0025) ou dans la circulation, même en marche ; c'est la plus proche qui
  est prise. Le propriétaire l'a demandé le 2026-12-31, après une première version limitée aux voitures garées. Une
  voiture garée prise quitte le dessin de sa tuile ; une voiture de la circulation quitte la simulation et
  s'arrête aussitôt : c'est le joueur qui démarre. Une voiture laissée reste en ville comme obstacle et se reprend ; les plus anciennes disparaissent
  au-delà de `arcade.keptCars`.
- Personne n'est blessé ni sorti de force : le conducteur d'une voiture prise se retrouve aussitôt à côté d'elle, marche
  jusqu'au trottoir le plus proche (la circulation freine pour lui) et y râle en sautant sous une bulle
  (`src/hd2d/evicted.js`, `arcade.evicted`).
- Le joueur court deux fois plus vite que le petit trot du mode piéton, sans se fatiguer : touche de course, deux
  appuis sur avancer en tenant le second, stick de la manette poussé à fond, ou pouce glissé au-delà du cercle du stick
  tactile (`src/common/run.js`, `arcade.run`).
- La voiture se voit de derrière ou depuis la place du conducteur (C, « Vue » sur téléphone). L'habitacle est le même
  modèle pour toutes les voitures, dessiné par-dessus le monde comme celui du bus ; le capot est celui de la voiture
  elle-même (`src/hd2d/carInside.js`).
- Les voitures du joueur sont dessinées avec celles de la circulation : même allure, phares la nuit, feux stop.
- Les bâtiments, l'eau, les véhicules, les hautes marches et le bord d'un pont arrêtent la voiture. La circulation,
  les bus, les trams et les gens qui traversent l'attendent comme le bus d'un joueur, et une voiture poussée
  longtemps cède la place.
- Une voiture laissée en travers n'est pas un fantôme : la circulation, les bus et les trams s'arrêtent devant elle, dans
  quelque sens qu'elle soit. Quand elle les a fait attendre `arcade.towDelay` secondes en tout, la fourrière l'emporte
  (elle disparaît et le joueur en est averti), pour qu'aucune ligne ne reste bloquée. Une voiture laissée à côté de la
  voie reste là.
- Une mission (`src/common/missions.js`) est la balade libre avec des règles en plus (`src/hd2d/mission.js`) : `mission=nap`
  dans l'adresse, un départ à elle, un bus en panne qui fait obstacle comme une voiture laissée, mais jamais emporté. Le
  chemin est calculé une fois, à rebours depuis le bus sur les voies de la circulation (environ 0,1 s pour toute la
  ville) : il se lit ensuite aussitôt depuis n'importe quelle rue, quatre fois par seconde. Un nouvel essai remet le
  joueur au départ sans rien recharger.
- Les règles d'une mission tiennent toute la partie dans un seul état (appelé, en route, en réparation, réparé, en retard).
  Le joueur reste sur place pendant l'appel et la réparation, et la touche d'action fait la seule chose à faire : un seul
  bouton sur tous les appareils. Les résultats sont gardés à part des records des lignes et de la carrière.
- Un tram en panne est un service de la flotte de trams qui reste là pour de bon (`Fleet.strand`) : les signaux de canton,
  les collisions, la carte et le dessin le traitent comme les autres. Un bus en panne reste à part, contre le trottoir.
- Le bus que le joueur conduit dans une mission est le même état que la voiture, avec les mesures et la conduite du bus : rien à
  recharger. Il n'a ni pupitre, ni vue de l'intérieur, qui restent au mode conducteur.
- Une mission est une suite de lieux à rejoindre, avec un travail à certains d'entre eux.
- Chaque mission a une réparation qui montre ce que l'on répare. Elles partagent un petit contrat (le temps passe, une
  action, fini, coût d'une erreur) : les règles d'une mission ignorent de laquelle il s'agit.
- Les voitures de police sont des voitures de la circulation avec une marque, changées hors de vue : elles respectent les
  feux et les autres conducteurs comme le reste, sans conduite à elles. Elles ne poursuivent pas le joueur.
- Les commandes tactiles changent en cours de partie : le stick à pied, la glissière de direction et les pédales au
  volant.

## Conséquences

- Les étapes suivantes (autres personnages) s'appuient sur cet état.
- Une personne sur un trottoir s'arrête devant la voiture mais ne s'écarte pas d'un bond : une voiture qui y roule
  passe à travers les gens, sans effet.
- Le moteur et le klaxon sont ceux du bus pour l'instant.
- Les rétroviseurs de l'habitacle ne montrent rien, et la vue du conducteur n'a pas d'essuie-glaces.
- Les voitures déplacées sont oubliées quand la page est rechargée.

## Solutions écartées

- Chercher le chemin depuis le joueur à chaque fois (A*) : la même recherche refaite sans cesse, et un chemin qui hésite
  entre deux rues de longueur proche.
- Remplacer le piéton par un conducteur en cours de partie : le code d'un conducteur attend un tracé, un service,
  des arrêts et un pupitre voyageurs, qu'une voiture n'a pas.
- Une jauge de souffle qui limite la course : une chose de plus à surveiller en ville, sans intérêt avant les missions
  chronométrées.
- Laisser les bus traverser une voiture laissée sur la route, ou la contourner : le premier se voit, le second demande
  un chemin que la flotte, qui suit son tracé, n'a pas.
- Cacher toutes les voitures garées près du joueur pour les dessiner une par une : plus d'appels de dessin dans
  chaque rue.
