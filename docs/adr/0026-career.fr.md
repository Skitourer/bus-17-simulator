# ADR 0026 : Mode carrière, plusieurs conducteurs gardés dans le navigateur

_[English](0026-career.md)_ · Statut : acceptée · Date : 2026-12-30

## Contexte

Le propriétaire veut une carrière (PROG-01, PROG-02) : des points qui s'additionnent, des grades, et plusieurs
joueurs sur le même appareil sans mot de passe. Le jeu est un site statique, sans serveur ni comptes ; le
record de chaque ligne est déjà gardé dans le navigateur (#280).

## Décision

- La carrière est un troisième mode du menu, à côté de la conduite libre et du mode à pied. La conduite libre ne
  change pas : toutes les lignes y restent ouvertes.
- Les conducteurs sont gardés dans le navigateur (`localStorage`, clé `bus17.career`) : une liste avec
  l'identifiant, le nom, la couleur, les points et les services terminés de chacun, et le dernier choisi.
  `src/common/career.js` (pur) la lit, en écartant un conducteur abîmé et en gardant les autres.
- Le menu donne au jeu l'identifiant du conducteur dans l'adresse (`career=`), gardé d'un service au suivant. Le
  jeu ajoute les points au terminus. Le menu et le jeu relisent tous deux la carrière juste avant de la changer :
  un menu resté ouvert dans un autre onglet n'efface pas de points.
- Les points sont ceux du bilan du terminus (`score`), aux mêmes conditions que les records. Ils ne baissent
  jamais : un mauvais service coûte du temps, pas un grade.
- Les seuils des grades sont dans `game.json` (`career`), repris de l'ancien prototype.
- L'apparence d'un conducteur est une série de choix (`src/common/look.js`) gardée avec lui. Deux dessins en
  viennent, calculés pixel par pixel, sans fichier image : le portrait du menu et du bilan
  (`src/ui/portrait.js`) et le personnage animé de la foule, en costume (`driverSprite`, ADR 0022). Un conducteur
  gardé sans apparence en reçoit une tirée de son identifiant, toujours la même.
- Les vitres des véhicules sont peintes sur leur caisse : le conducteur au volant est donc fait de deux images
  plates juste devant la vitre, une de face et une de sa gauche (`driverWindow.js`). Elles tournent le dos aux vues
  intérieures.
- Un service quitté en route est une partie sauvegardée (`bus17.games`, `src/common/savedGames.js`) : une par
  conducteur et par ligne, avec la place du véhicule, l'heure, les arrêts passés, les voyageurs et le score.
  L'adresse garde le service, avec `resume` dès la première sauvegarde, pour qu'une page rechargée le reprenne ; le jeu lit le reste. La ville n'est pas sauvegardée : elle suit
  l'horloge, et la circulation est tirée à nouveau.
- Une partie retient le nombre d'arrêts de son parcours : quand les données l'ont changé, le service repart du
  début, et le joueur en est averti.
- Ce qu'un grade ouvre est une règle du code par famille de ligne (`src/common/unlocks.js`), pas un réglage par
  ligne : une ligne ajoutée au réseau trouve son grade par son numéro. Le menu et la carte l'appliquent ; une
  adresse écrite à la main n'est pas vérifiée, car personne d'autre ne joue avec cette carrière.
- Une partie sauvegardée sur une ligne ou un bus encore fermé ne peut dater que d'avant leur fermeture par les
  grades, car le menu et la carte n'en commencent aucune : elle reste dans la liste et se reprend, pour que personne
  ne perde un service commencé.

## Conséquences

- Pas de compte, aucune donnée personnelle envoyée, rien à sécuriser sur un serveur.
- La carrière reste sur son appareil : un autre navigateur repart de zéro, et effacer les données du site la
  supprime. Le menu le dit.
- Toute personne qui utilise l'appareil peut jouer avec n'importe quel conducteur, ou en supprimer un après une
  confirmation : accepté par le propriétaire.
- Le conducteur au volant ne bouge pas, et ne se voit pas du côté droit du véhicule.

## Solutions écartées

- Des comptes sur un serveur : mots de passe, hébergement et données personnelles pour un jeu familial.
- Des grades qui ferment aussi des lignes en conduite libre : cela retirerait ce que les joueurs ont déjà.
- Plusieurs sauvegardes par ligne, ou toute la ville dans la sauvegarde : une liste à gérer et un fichier lourd,
  pour un service de 20 à 40 minutes.
- Découper les vitres des véhicules et asseoir un conducteur dans la cabine : toutes les caisses à redessiner, pour
  un détail vu de loin.
- Une seule carrière par navigateur : le propriétaire a demandé plusieurs joueurs sur un appareil.
