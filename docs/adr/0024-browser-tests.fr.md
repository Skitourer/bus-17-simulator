# ADR 0024 : Tests de l'image et du temps par image dans un navigateur

_[English](0024-browser-tests.md)_ · Statut : acceptée · Date : 2026-12-25

## Contexte

Les tests unitaires ne couvrent que la logique pure (ADR 0001) : une modification pouvait casser le menu,
abîmer l'image 3D ou ralentir le jeu sans qu'aucun contrôle n'échoue (#19). Les machines de la CI n'ont pas
de carte graphique et changent d'une exécution à l'autre.

## Décision

- **Playwright** (`@playwright/test`, pour le développement seulement) ouvre le jeu dans Chromium, qui le
  dessine par logiciel (SwiftShader). `tests/e2e/harness.js` fige l'horloge, la date et le hasard, et
  dessine une image à la fois : le même code donne la même image. Chaque
  fichier source a sa propre suite de hasard, pour qu'un nouveau décor ne déplace ni les voitures ni les piétons. Le jeu lui-même n'a aucun code pour ces
  tests.
- **Image** : du menu au jeu dans les deux sens de la ligne 17, puis trois vues en route (bus de
  l'extérieur, cabine du bus, tram). Chacune est comparée à une image de référence de
  `tests/e2e/reference/`, à 40 pixels différents près (effacer les tirets de la route en change environ 100 à 300) ; toute erreur de console fait échouer le test.
  Seule la vue 3D est comparée : les polices de l'interface autour d'elle dépendent de la machine.
- **Temps par image** : le même trajet tourne dans la version d'avant et dans la nouvelle, sur la même
  machine, à tour de rôle. La CI échoue quand la nouvelle version prend plus de 1,25 fois le temps par
  image de la précédente (`tests/e2e/frameTimes.js`). Les appels de dessin et les triangles sont affichés,
  pas limités.
- Les deux sont des tâches de CI à part ; `npm run check` reste rapide et sans navigateur.

## Conséquences

- Une PR qui change l'aspect exprès met à jour les images de référence, et sa relecture les regarde. Deux
  PR de ce type entrent en conflit : la seconde refait ses images depuis `main`.
- Une reconstruction des données peut aussi changer les images, ou mettre fin à l'horaire de la date de
  test (`harness.js`).
- Quand un ajout voulu dépasse le budget de temps par image, chercher d'abord une façon moins coûteuse de le
  dessiner. Sinon, la PR donne le ralentissement mesuré et demande au propriétaire ; après son accord, elle
  relève le budget, et la PR suivante le remet à 1,25.
- Plusieurs petits ralentissements à la suite, chacun dans le budget, ne sont pas détectés.
- Le rendu par logiciel dit si le jeu est devenu plus lent, pas combien d'images par seconde atteint un
  téléphone ou un PC : cela se mesure toujours sur le vrai appareil.

## Alternatives rejetées

- **Une limite en millisecondes** : les machines de la CI sont trop différentes ; elle échouerait au hasard
  ou ne détecterait rien.
- **Un temps de référence enregistré** : le même problème, plus une valeur à entretenir.
- **Des limites sur les appels de dessin ou les triangles** : elles échouent pour tout nouveau décor, même
  peu coûteux, et manquent un shader lent ou une logique de jeu lente.
- **Des images de référence de la page entière** : les polices diffèrent entre la CI, Windows et le cloud.
