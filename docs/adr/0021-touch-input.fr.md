# ADR 0021 : Commandes tactiles à côté du clavier et de la manette

_[English](0021-touch-input.md)_ · Statut : acceptée · Date : 2026-12-20 · Modifiée : 2026-12-21 (le manipulateur du tram revient au neutre ; la disposition à pied), 2026-12-23 (le bouton du bus coincé ; pas de rétroviseur intérieur)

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
- Un tram reçoit un manipulateur au lieu du volant et des pédales : le doigt règle sa position (en haut
  traction, en bas freinage, un cran neutre au milieu). Modifié le 2026-12-21 à la demande du
  propriétaire : quand le doigt se lève, le manipulateur revient au neutre, à une vitesse proportionnelle
  à sa distance au neutre (`src/common/lever.js`, `tramLever` dans `game.json`), comme sur PC quand on
  relâche la touche (une touche tenue le déplace à vitesse limitée, un appui bref donne donc une traction
  ou un freinage partiel). Lever le pouce pour les portes ou le gong coupe donc la traction, comme une
  veille automatique.
- Les boutons lancent les mêmes actions du jeu que leurs touches (`runAction`) : portes, klaxon ou gong
  (tenu), vue, pause, carte ; un bouton plein écran là où le navigateur a le plein écran de page, qui
  verrouille aussi l'horizontale quand il le peut. Un téléphone tenu debout affiche une invitation à le
  tourner.
- Le bouton qui replace un bus sur son parcours (R au clavier) n'apparaît que s'il est utile (choix du
  propriétaire, 2026-12-23) : le conducteur appuie depuis quelques secondes sans avancer, portes fermées, ou
  le bus est hors de toute route depuis quelques secondes (`src/hd2d/stuck.js`, `stuck` dans `game.json`). Un
  tram ne peut pas quitter ses rails et n'a pas ce bouton.
- Une seule disposition (`touchLayout`) place toutes les commandes et la minicarte, autour du bandeau et
  du panneau de vitesse mesurés sur la page, pour que rien n'en recouvre une autre ; le HUD est réduit
  sur les écrans peu hauts (`--hud-scale`).
- À pied (mode piéton, #205, ADR 0022), ajouté le 2026-12-21 : une seconde disposition, `walkLayout`,
  à côté de `touchLayout`. Un joystick flottant à gauche : le pouce gauche se pose n'importe où dans la
  zone du joystick et le glissement depuis ce point fait marcher selon le cap (`stickFromSlide` : vers
  le haut en avant, de côté un pas de côté), avec une zone morte et une courbe sur la longueur du
  glissement et un résultat gardé dans le disque unité. Un grand bouton d'action en bas à droite
  (monter, descendre), le bouton de vue au-dessus et, à sa gauche, le bouton « arrêt demandé » affiché à
  bord. Entre le joystick et eux, une zone où un glissement du pouce droit tourne le cap et la vue,
  comme la souris. La minicarte, les boutons pause, carte et plein écran et le bouton de retour à la vue
  sont placés par le même code qu'au volant, pour qu'ils ne bougent pas quand le joueur monte ou
  descend. Chaque cible fait au moins 44 px (`touch.stick*`, `touch.actionSize`).
- Affichées seulement sur les écrans tactiles : dès le départ si le pointeur principal est grossier,
  sinon au premier toucher ; un seul joueur. Un appareil sans pointeur fin a un menu à un joueur (pas
  d'écran partagé).
- Sur un écran tactile ou peu haut (`touch.compactHeight`), un HUD compact : le prochain arrêt sur deux
  lignes, un bandeau de ligne plus fin, un petit panneau de vitesse, un panneau de débogage sur une
  ligne, la minicarte repliée derrière son bouton. Les cabines du bus et du tram restent entières,
  comme sur PC ; c'est la vue conducteur qui est recadrée (`camera.cabin` et `camera.tramCabin`,
  valeurs `compact*`) : l'œil plus près du pare-brise et un peu plus incliné vers le bas, le champ de
  vision réglé en largeur (jamais plus haut que sur PC), pour que la route remplisse le milieu et que
  le toit, le bandeau et les montants ne fassent qu'encadrer les bords. Les rétroviseurs
  extérieurs tiennent entre le panneau du prochain arrêt et les boutons tactiles, et le rétroviseur
  intérieur du bus n'est pas affiché (choix du propriétaire, 2026-12-23). Le bouton de retour à la vue est
  à l'écart de tout cela.
- Rejeté : masquer le haut de la cabine et les montants sur téléphone (essayé d'abord) : le
  propriétaire avait l'impression de conduire une décapotable.
- Tailles, zone morte et course dans `game.json` (`touch`, et `tramLever` pour le manipulateur), textes
  dans `fr.json` (`touch`). Aucune dépendance.

## Conséquences

- Le clavier et la manette se comportent comme avant ; un service entier se joue au tactile sur un
  téléphone.
- Les pédales sont tout-ou-rien : on règle la vitesse en appuyant et en relâchant, comme au clavier.

## Alternatives rejetées

- Un volant tourné au pouce : difficile à tourner avec précision sur un petit écran, caché par le pouce,
  et son angle n'a pas de position de repos naturelle où revenir.
- L'inclinaison du téléphone (orientation de l'appareil) : demande une autorisation sur iOS et un
  étalonnage, et fait bouger l'écran sous les yeux.
- Une bibliothèque de joystick virtuel : une dépendance pour quelques dizaines de lignes.
- Un manipulateur à crans (comme les touches).
- Un joystick de marche avec zone morte et limite sur chaque axe : marcher en diagonale serait plus
  rapide (jusqu'à 1,41 fois) et la zone morte une croix au lieu d'un disque.
- Un joystick de marche qui fait tourner le piéton au lieu du pas de côté : le propriétaire veut les
  commandes d'un jeu d'action, le cap donné par le regard (souris, stick droit, glissement à droite).
- Un joystick fixe à l'écran au lieu d'un joystick qui part sous le pouce : le pouce doit trouver son
  centre sans regarder, et il s'en éloigne.
- Un manipulateur qui reste où le doigt l'a laissé (le premier choix, jusqu'au 2026-12-21) : le
  propriétaire a préféré qu'il revienne seul au neutre, sur téléphone comme sur PC, même si le pouce doit
  le tenir pour continuer à tirer.
