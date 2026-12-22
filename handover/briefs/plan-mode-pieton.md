# Plan du mode piéton (#205) — à valider, rien n'est codé

## En bref

Le piéton est un nouveau type de joueur dans le jeu existant : il marche librement en ville (collisions avec les bâtiments, l'eau et les véhicules) et monte en passager dans les bus et trams déjà simulés, sans recharger la page. Première version en solo : marcher, attendre à un arrêt, monter, demander l'arrêt, descendre.

Trois constats du code :

- Les bus simulés marquent déjà l'arrêt à chaque arrêt, d'après l'horaire.
- Seuls les véhicules simulés (flotte de bus, trams) sont accessibles ; les bus « d'horaire » dessinés sur la carte ne le sont pas.
- Un trajet suit le service (« sens:départ ») et non l'objet véhicule, recréé à chaque pas.

## 1. Ce que fait le joueur (première version)

- **Départ** : au menu, un choix « Conduire / À pied ». À pied, on choisit ligne, sens et départ comme aujourd'hui ; on apparaît sur le trottoir du premier arrêt une minute avant (« je vais prendre le 17 de 7 h 32 »).
- **Marcher** : partout (trottoirs, places, passages piétons, chaussée) ; bâtiments, eau et véhicules bloquent, on glisse le long des murs ; pentes et petites marches franchies ; « replacer » (R) si on est coincé ; les voitures freinent devant le piéton.
- **Caméra** : troisième personne (derrière, au-dessus), rotation à la souris ; vue à hauteur d'yeux dans une PR suivante ; C bascule.
- **Commandes** : PC haut/bas avancer/reculer, gauche/droite tourner, Maj courir, Espace = action (monter, demander l'arrêt, descendre). Manette : stick gauche, stick droit pour le regard, A action. Téléphone : joystick à gauche, gros bouton d'action à droite.
- **À l'arrêt** : panneau « Prochains passages » (horaire réel : ligne, terminus, heure, « dans N min »).
- **Monter** : « Monter (Espace) » quand un bus ou un tram est à quai et qu'on est près d'une porte ; le véhicule attend au plus 20 s si on arrive pendant l'arrêt.
- **À bord** : caméra derrière le véhicule, écran passager (prochain arrêt, frise), annonces vocales ; en bus, Espace demande l'arrêt (sonnette, voyant).
- **Descendre** : bus à l'arrêt demandé ; tram à n'importe quel quai ; descente forcée au terminus ; posé sur le trottoir côté portes.
- **Carte** : le piéton, les arrêts proches, les véhicules où l'on peut monter.
- **Mode** : promenade libre, sans score.

Étapes suivantes : vue à hauteur d'yeux, vue assise dans le véhicule, prendre le volant au terminus, écran partagé piéton + conducteur (monter dans le bus de son ami), missions « aller à X avant HH:MM » avec étoiles, limite de la zone jouable commune avec le mode arcade (couloir de 1,5 km), passages en temps réel, apparence du personnage.

## 2. Choix techniques

- Le joueur piéton expose la même interface qu'un véhicule (position, cap, vitesse), si bien que le chargement des tuiles, la carte et la caméra marchent sans changement ; les fonctions propres à la conduite sont sautées pour lui (liste tenue dans la PR).
- Adresse du jeu : `mode=walk` (la ligne et le sens restent pour charger les tuiles autour).
- Nouveaux modules purs testés : `walk.js` (marche, collisions, hauteur), `ride.js` (états du trajet), `stopDepartures.js` (prochains passages, après minuit compris). Non purs : `walkView.js` (caméras), `walkHud.js` (invites, panneau, écran passager).
- Collision murs : un test propre au piéton (l'index actuel tolère 1 m, trop pour un piéton).
- Les bus et trams ne font pas la queue derrière le piéton ; ils ne le renversent pas : il est poussé, avec un message.
- Personnage : une image plate comme les passants.
- Réglages : nouveau groupe `walk` (vitesse 1,4 m/s, course 3 m/s, rayon, marche franchissable, hauteur des yeux, portées, attente du bus…) et `walk.camera`, décrits en français.
- ADR 0022 (le piéton comme type de joueur), amendement de l'ADR 0021 (tactile), exigences mises à jour, captures d'écran envoyées à chaque étape.

## 3. Découpage en PR

PR 1 à 4 en parallèle (sans toucher `main.js`) :

1. ADR 0022 + cœur de la marche (`walk.js`, réglages, collision murs).
2. Trajet (`ride.js`, attente du bus).
3. Prochains passages (`stopDepartures.js`).
4. Joystick tactile (`touch.js`, ADR 0021).

Puis : 5. Mode piéton, marche (menu, apparition à l'arrêt, caméra, personnage, commandes, carte, aide) ; le tour de patrouille doit rester identique (la conduite n'a pas bougé). 6. Panneau des prochains passages (PC et téléphone). 7. Monter dans les bus et trams en passager (critères de l'issue : bus avec demande d'arrêt, tram d'un quai à un autre). 8. Vue à hauteur d'yeux. 9. Vue assise dans le véhicule.

Plus tard : prendre le volant au terminus · écran partagé · missions · zone jouable · temps réel.

## 4. Questions à trancher (recommandation)

1. Départ : ligne, sens et départ du menu actuel, au premier arrêt (oui) ; arrêt et heure libres plus tard.
2. Marcher sur la chaussée : libre, sans pénalité, voitures qui freinent.
3. Percuté par un bus ou un tram : simplement poussé, avec un message ; pas de « game over ».
4. Vue à bord : caméra derrière d'abord, vue assise ensuite.
5. Bus qui sautent les arrêts sans demande : non pour l'instant (ils suivent l'horaire).
6. Le bus attend le piéton qui arrive : oui, au plus 20 s.
7. Clavier : gauche/droite tournent (comme le bus).
8. Souris capturée en vue à hauteur d'yeux : non, on glisse pour regarder.
9. Mode de jeu : promenade libre, missions ensuite.
10. Langues : français seul (l'issue parlait aussi d'anglais).
11. Écran partagé : solo d'abord, duo piéton + conducteur ensuite.
12. Monuments traversables à pied : accepter en attendant #324.

## 5. Risques

- Régressions de la conduite (le jeu suppose partout un véhicule) : liste explicite, tour de patrouille avant/après.
- Lignes accessibles fixées au chargement : loin de la ligne choisie, peu de passages.
- Piéton coincé (quais, terrasses, parapets) : marche franchissable, « replacer ».
- Arrêts parfois plus courts que 20 s : d'où l'attente du bus.
- Défauts visibles de près et coût sur téléphone en vue à hauteur d'yeux.
- Côté de descente du tram (quai à gauche ou à droite).
- Départs après minuit et jour de service.
