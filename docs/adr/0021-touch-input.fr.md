# ADR 0021 : Commandes tactiles à côté du clavier et de la manette

_[English](0021-touch-input.md)_ · Statut : acceptée · Date : 2026-12-20

## Contexte

Le jeu ne se conduisait qu'au clavier ou à la manette, si bien qu'on ne pouvait même pas le mesurer sur
un téléphone (#281). Le clavier donne des commandes tout-ou-rien (`src/common/keys.js`), la manette
des commandes analogiques (`src/common/gamepad.js`) ; les deux aboutissent à un même `DriveInput`
(`up`, `down`, `left`, `right`, de 0 à 1).

## Décision

- Le tactile est une troisième source du même `DriveInput` : `src/common/touch.js` (pur) traduit les
  doigts, `src/hd2d/touchControls.js` les suit avec les Pointer Events, plusieurs doigts à la fois et
  la capture du pointeur. `combineInput` prend la plus forte valeur du clavier, de la manette et du
  tactile : chacun marche seul ou avec les autres, sans changement.
- Un curseur de direction à gauche : le pouce se pose n'importe où dans la zone et le glissement de
  côté depuis ce point tourne le volant (zone morte et courbe comme le stick gauche) ; en levant le
  pouce, le volant revient seul. Deux pédales à droite, enfoncées à fond tant qu'un doigt les touche.
- Affichées seulement sur les écrans tactiles : dès le départ si le pointeur principal est grossier,
  sinon au premier toucher. Pour l'instant un seul joueur et un bus ; trams, portes, caméra et écran
  partagé viendront ensuite.
- Tailles, zone morte et course dans `game.json` (`touch`), textes dans `fr.json` (`touch`). Aucune
  dépendance.

## Conséquences

- Le clavier et la manette se comportent comme avant ; un téléphone peut faire partir un bus d'un arrêt
  et suivre un parcours.
- Les commandes recouvrent le HUD (vitesse, minicarte) sur les petits écrans tant qu'il n'est pas mis à
  l'échelle (lot 2).
- Les pédales sont tout-ou-rien : on règle la vitesse en appuyant et en relâchant, comme au clavier.

## Alternatives rejetées

- Un volant tourné au pouce : difficile à tourner avec précision sur un petit écran, caché par le pouce,
  et son angle n'a pas de position de repos naturelle où revenir.
- L'inclinaison du téléphone (orientation de l'appareil) : demande une autorisation sur iOS et un
  étalonnage, et fait bouger l'écran sous les yeux.
- Une bibliothèque de joystick virtuel : une dépendance pour quelques dizaines de lignes.
