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

## Conséquences

- Pas de compte, aucune donnée personnelle envoyée, rien à sécuriser sur un serveur.
- La carrière reste sur son appareil : un autre navigateur repart de zéro, et effacer les données du site la
  supprime. Le menu le dit.
- Toute personne qui utilise l'appareil peut jouer avec n'importe quel conducteur, ou en supprimer un après une
  confirmation : accepté par le propriétaire.

## Solutions écartées

- Des comptes sur un serveur : mots de passe, hébergement et données personnelles pour un jeu familial.
- Des grades qui ferment aussi des lignes en conduite libre : cela retirerait ce que les joueurs ont déjà.
- Une seule carrière par navigateur : le propriétaire a demandé plusieurs joueurs sur un appareil.
