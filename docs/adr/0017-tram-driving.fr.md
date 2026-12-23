# ADR 0017 : Conduire un tram

_[English](0017-tram-driving.md)_ · Statut : acceptée · Date : 2026-12-02

## Contexte

Les lignes de tram A à E (ADR 0016) deviennent conduisibles (#139). Un tram suit sa voie : le
joueur ne règle que la vitesse, les portes et le gong. Le jeu a été écrit pour un bus : direction
libre (`Drive`), une ou deux caisses, arrêts au trottoir.

## Décision

- Le menu liste les lignes de tram (famille « Tram ») et lance le jeu avec `bus=tram`.
- `RailDrive` (`src/hd2d/tram.js`) étend `Drive` : même règle de vitesse (traction, frein de
  service, pente), ses propres paramètres (`tramDrive` dans `game.json`, marche arrière à 6 km/h au plus, #165), et
  la position est une distance le long des voies recalées du parcours (`tracks.json`),
  rééchantillonnées tous les `step` m. Ses `x, y, h` sont ceux du module avant : le reste du jeu
  voit un bus.
- Le tram compte cinq modules (`tramCar`), chacun la corde entre ses deux extrémités sur la voie.
- Un tram reste à la hauteur de sa voie, quoi qui la croise : le sol dessiné le long de la voie
  (`Ground.trackHeight`, ou le tablier du pont), ramené à 8 % au plus (`evenGrade`), donne à chaque
  module sa hauteur et sa pente, et il reste à plat en travers. Lu comme un bus, sur le premier
  tablier ou la première terrasse à portée, il penchait de 22° à Gières, où les bouts de deux ponts
  routiers croisent la voie, et faisait une marche là où une plateforme murée commence.
- Un arrêt est desservi avec la première porte côté quai, l'avant du tram un peu avant le bout du
  quai ; les voyageurs attendent sur le quai.
- Les sons du tram (sifflement de traction, roulement, crissement, bips des portes, gong) et le
  klaxon du bus sont synthétisés : aucun enregistrement de tram sous licence libre n'a encore été
  choisi.
- T actionne le klaxon du bus et le gong du tram.

## Conséquences

- Les chemins de code du bus restent tels quels ; les branches du tram sont dans `main.js`
  derrière `TRAM`.
- Les limites de vitesse le long de la voie viennent du `maxspeed` OSM des voies (`maxspeed` dans
  `tracks.json`, `tramSignals.defaultSpeedLimit` quand il manque) ; la limite la plus basse sous
  tout le tram s'applique.
- Le tram a ses propres signaux (barres blanches R17) là où sa voie entre dans un carrefour à
  feux ; il appelle le carrefour `callDistance` m avant, les routes passent à l'orange puis au
  rouge de dégagement, puis son signal s'ouvre ; le cycle reprend une fois le carrefour dégagé
  par le tram. Il n'obéit plus aux feux de la route.
- Les autres trams des lignes qui traversent les tuiles chargées suivent leur horaire sur leurs
  voies (#140), avec le même `Fleet` que les autres bus : ils s'arrêtent à leurs quais et à
  leurs signaux et appellent les carrefours en priorité ; la circulation leur cède le passage.
  Ils sont dessinés module par module, les `trams.otherTramsDrawn` plus proches seulement, et
  affichés sur la minicarte (`network.json` liste les trams après les bus, avec
  `mode: "tram"`).

## Alternatives rejetées

- **Diriger le tram le long de la ligne de guidage comme le pilote automatique** : le tram
  pourrait quitter sa voie, et l'articulation suivrait le modèle de bus à une remorque.
- **Une page de jeu séparée pour le tram** : l'essentiel du jeu (monde, arrêts, circulation,
  affichages) est commun.
