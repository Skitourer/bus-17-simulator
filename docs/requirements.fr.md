# Cahier des charges – Simulateur de bus « Bus World Tour »

> Document de référence destiné à une IA de développement (et aux humains).
> Langues : interface en français ; code, commentaires et documentation en anglais, la documentation avec un miroir français (ce fichier, source anglaise `requirements.md`).
> Version : 2.0 – 22/11/2026 (redémarrage du projet).
> **Dépôt public** : https://github.com/Skitourer/bus-17-simulator (code sous licence MIT, données sous ODbL / Licence Ouverte), depuis le 24/11/2026.

## 0. Comment lire ce document

- Les exigences portent un identifiant (`GFX-01`, `GAME-03`…). Cite-les dans les commits et les PR.
- Priorités : **P0** = indispensable pour la prochaine version ; **P1** = version suivante ; **P2** = plus tard.
- Statuts : `FAIT` (présent dans le prototype), `À FAIRE`, `À DÉCIDER` (question ouverte : ne pas trancher seul, demander).
- En cas de doute ou de conflit entre deux exigences, **demander au propriétaire** plutôt que de choisir.
- Ordre de travail imposé : **le rendu graphique d'abord** (section 3), le gameplay ensuite.
- **Abandon de la pseudo-3D façon OutRun (24/11/2026)** : seul le moteur **HD-2D** (Three.js, conduite libre) est conservé. Les passages de ce document qui décrivent la pseudo-3D (§3.1, GFX-01, GFX-03, §7, §8, §9) sont **obsolètes** : ils sont conservés pour mémoire jusqu'à leur réécriture.
- **Redémarrage du 22/11/2026** : la réalisation précédente (faite avec une autre IA) est abandonnée. Les colonnes « Statut » des tableaux ci-dessous ne sont **plus fiables** : seul le §10 (suivi d'avancement) fait foi.

---

## 1. Vision

Jeu de conduite de bus de ligne dans le navigateur, avec un rendu **pseudo-3D façon OutRun** (route par segments, parallaxe) et une **direction artistique pixel art 16 bits** dans l'esprit des décors de Street Fighter 2.

- **Public** : un garçon de 12 ans passionné de bus, puis tout joueur. Lisible et amusant sans manuel.
- **Contenu** : le joueur choisit une **ville** parmi des villes du monde, puis une **ligne de bus réelle** de cette ville.
- **Monde** : la **ville entière** (ou au moins une zone autour de la ligne) est représentée. Le joueur **n'est pas coincé sur sa ligne** : il conduit librement dans les rues, mais doit **suivre le bon parcours** de la ligne (écart signalé, pénalité).
- **Décor** : des **décors dessinés emblématiques** de chaque ville (monuments, panoramas), le reste généré **procéduralement** à partir des données cartographiques (OSM : bâti, parcs, eau, tram…).
- **Ligne de référence** : ligne **17** de Grenoble (réseau M réso), _Verdun – Préfecture ⇄ Lycée du Grésivaudan_. Le bus est imaginaire (pas de livrée officielle).
- **Deux modes** : **Simulation** (réaliste, horaires réels) et **Arcade** (court, nerveux, score).
- **Projet open source** (licence MIT), publié sur GitHub le 24/11/2026.

## 2. Contraintes générales

| ID     | Exigence                                                                                                                                                                                           | Priorité | Statut                                                                                                                                              |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| GEN-01 | Fonctionne dans un navigateur récent, sur PC et sur téléphone à l'**horizontale** (un joueur au tactile, bouton plein écran, invitation à tourner un téléphone tenu debout ; #281).                | P0       | FAIT                                                                                                                                                |
| GEN-02 | Fonctionne hors ligne une fois chargé (aucune ressource externe obligatoire à l'exécution, hormis la police).                                                                                      | P1       | À FAIRE                                                                                                                                             |
| GEN-03 | 60 images/s visées sur un PC moyen et un téléphone récent.                                                                                                                                         | P0       | EN COURS : téléphone fait, préréglage téléphone (#281), 13 → 50 à 60 i/s sur le téléphone Android du propriétaire (2026-12-23) ; PC moyen à mesurer |
| GEN-04 | Aucune dépendance lourde : canvas 2D natif, pas de moteur 3D.                                                                                                                                      | P0       | FAIT                                                                                                                                                |
| GEN-05 | Interface et textes en français ; noms d'arrêts dans la langue locale de la ville.                                                                                                                 | P0       | FAIT                                                                                                                                                |
| GEN-06 | Publié sur GitHub le 24/11/2026 (conventions : `AGENTS.md`). **Moteur reparti de zéro en modules ES** (§7) le 22/11/2026 ; `bus17-outrun.html` conservé comme preuve de concept de référence (§9). | P0       | EN COURS                                                                                                                                            |

---

## 3. Moteur graphique (priorité actuelle)

### 3.1 Principe de rendu

Route pseudo-3D par **segments** (technique OutRun / « Javascript Racer ») :

- La route est une liste de segments de longueur fixe. Chaque segment a une **courbure** (`curve`) et une **altitude** de fin (`y`).
- Les virages s'obtiennent en cumulant la courbure (décalage latéral `dx` croissant) ; les côtes en projetant l'altitude.
- Rendu de l'avant vers l'arrière pour la route (avec écrêtage `maxy`), puis de l'arrière vers l'avant pour les sprites et véhicules (algorithme du peintre, écrêtage par segment).
- Brouillard de distance par segment.

### 3.2 Paramètres de référence (prototype)

| Paramètre            | Valeur                                                                                                                                                                         | Commentaire                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- |
| Résolution interne   | 960 × 540 px (décidé 22/11/2026 ; 480×270 dans le PoC était trop pixellisé). Agrandie ×2 sans lissage (`image-rendering: pixelated`), canvas adaptatif 16:9 jusqu'à 1920×1080. |
| Ligne d'horizon      | 40 % de la hauteur                                                                                                                                                             |                                                      |
| Échelle              | 1 m ≈ 570 unités monde                                                                                                                                                         | Une voie = 2000 u ≈ 3,5 m.                           |
| Longueur de segment  | 200 u (≈ 0,35 m)                                                                                                                                                               |                                                      |
| Distance d'affichage | 420 segments                                                                                                                                                                   |                                                      |
| Champ de vision      | 100°                                                                                                                                                                           |                                                      |
| Caméra externe       | hauteur 2600 u (≈ 4,5 m), recul 3800 u (≈ 6,7 m) derrière l'avant du bus                                                                                                       |                                                      |
| Vitesse max          | 70 km/h                                                                                                                                                                        | Valeur simulation ; l'arcade pourra aller plus vite. |
| Bus standard         | 12 m × 2,55 m × 3 m                                                                                                                                                            |                                                      |
| Voiture              | 4,3 m × 1,8 m × 1,45 m                                                                                                                                                         |                                                      |
| Bus articulé         | ≈ 18 m                                                                                                                                                                         | À FAIRE                                              |

### 3.3 Exigences graphiques

| ID     | Exigence                                                                                                                                                                                              | Priorité | Statut                                                                                                                                                                                                                                              |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GFX-01 | Route pseudo-3D avec virages et côtes, 2 voies, trottoirs, marquage discontinu, bandes alternées.                                                                                                     | P0       | EN COURS (route droite livrée Phase 0 ; virages/côtes en Phase 1)                                                                                                                                                                                   |
| GFX-02 | **Parallaxe sur deux axes** : 3 plans de décor qui glissent latéralement dans les virages et verticalement avec le relief (coefficients différents par plan).                                         | P0       | FAIT (offset lié au xSum du rendu → tourne dans les virages ; vertical = altitude caméra × py)                                                                                                                                                      |
| GFX-03 | **Véhicules en volume** : chaque véhicule est une boîte qui suit la route (toit, flanc visible côté caméra, face avant ou arrière). Les bus ont vitres et bandeau de livrée sur les flancs.           | P0       | FAIT — **sprites 2D style OutRun** (décision 22/11/2026 : la projection boîte 3D du bus était ratée). Bus joueur = sprite pixel art (arrière, vitre, bandeau livrée, feux, roues) avec lean dans les virages ; trafic en Phase 3 en sprites scalés. |
| GFX-04 | **Vue externe** : caméra haute derrière le bus, qui suit les changements de voie avec un léger retard (on voit le flanc du bus en tournant).                                                          | P0       | FAIT (camX lissé, retard exponentiel)                                                                                                                                                                                                               |
| GFX-05 | **Vue interne (cabine)** : poste de conduite (volant, tableau de bord, pare-brise), route vue à hauteur du chauffeur.                                                                                 | P0       | À FAIRE                                                                                                                                                                                                                                             |
| GFX-06 | Bouton / touche de **changement de caméra** externe ⇄ cabine.                                                                                                                                         | P0       | À FAIRE                                                                                                                                                                                                                                             |
| GFX-07 | **Rétroviseur en incrustation** dans une des deux vues, montrant la porte et les passagers qui montent et descendent.                                                                                 | P1       | À FAIRE                                                                                                                                                                                                                                             |
| GFX-08 | Décor de bord de route : arbres (essence selon la ville), lampadaires, immeubles, abris de bus avec poteau d'arrêt.                                                                                   | P0       | FAIT                                                                                                                                                                                                                                                |
| GFX-09 | Heure du jour : aube, jour, soir, nuit (ciel, couleurs, lampadaires et phares allumés la nuit).                                                                                                       | P1       | Partiel (une ambiance fixe par ville)                                                                                                                                                                                                               |
| GFX-10 | Carrefours et feux tricolores.                                                                                                                                                                        | P1       | À FAIRE                                                                                                                                                                                                                                             |
| GFX-11 | Ombres des véhicules, variété de décor par quartier.                                                                                                                                                  | P2       | À FAIRE                                                                                                                                                                                                                                             |
| GFX-12 | Repère visuel du terminus : boucle de retournement, panneau « Terminus 17 », quai, abri chauffeurs, bus garés.                                                                                        | P1       | À FAIRE                                                                                                                                                                                                                                             |
| GFX-13 | Monuments répétés assez souvent pour rester visibles dans les virages.                                                                                                                                | P1       | À FAIRE                                                                                                                                                                                                                                             |
| GFX-14 | Petits éléments animés en arrière-plan (passants, pigeons, drapeaux).                                                                                                                                 | P2       | À FAIRE                                                                                                                                                                                                                                             |
| GFX-15 | Voies ferrées dans le décor (ADR 0023) : rails, traverses et ballast, remblais, ponts et passages à niveau ; aucun train ne circule.                                                                  | P1       | FAIT                                                                                                                                                                                                                                                |
| GFX-16 | Panneaux routiers (stop, cédez-le-passage, limitations, sens unique, sens interdit) et voitures garées là où OpenStreetMap les décrit (#80, ADR 0025) ; une voiture garée arrête le bus et le piéton. | P1       | FAIT                                                                                                                                                                                                                                                |

### 3.4 Direction artistique

- **Style** : pixel art 16 bits, esprit décors de Street Fighter 2. Aplats, pas de dégradés lisses : ciels en **bandes horizontales tramées** (dithering), palettes limitées par ville.
- **Police** : pixel (« Press Start 2P » dans le prototype).
- **Identité par ville** : chaque ville a un **thème** (ciel, heure, palette sol/route, monuments, architecture, végétation, livrée des bus, trafic).
- **Monuments** dessinés procéduralement en pixels (pas d'images externes dans le prototype). Pour la version finale, des sprites dessinés à la main sont possibles (`À DÉCIDER`).

### 3.5 Thèmes de ville existants (prototype)

| Ville    | Ambiance                            | Arrière-plan (loin → près)                                | Premier plan                                           | Végétation       | Livrée bus    | Trafic                    |
| -------- | ----------------------------------- | --------------------------------------------------------- | ------------------------------------------------------ | ---------------- | ------------- | ------------------------- |
| Paris    | Coucher de soleil, ciel rose-orangé | Butte + Sacré-Cœur → tour Eiffel + toits                  | Façades haussmanniennes, toits zinc, lucarnes, balcons | Platanes         | Blanc + vert  | Couleurs sobres           |
| München  | Plein jour, nuages                  | Alpes enneigées → Frauenkirche, Alter Peter, toits rouges | Maisons pastel à pignons à redents                     | Feuillus         | Blanc + bleu  | Couleurs neutres          |
| Roma     | Heure dorée                         | Dôme Saint-Pierre + pins parasols → Colisée + cyprès      | Immeubles ocre / terre cuite, volets verts             | Pins parasols    | Blanc + rouge | Couleurs vives            |
| New York | Nuit étoilée                        | Skyline + Empire State + tour Art déco → châteaux d'eau   | Brownstones, escaliers de secours, néons               | Feuillus sombres | Blanc + bleu  | Taxis jaunes, ligne jaune |

Arrêts de démonstration (fictifs, dans l'ordre) :

- Paris : Hôtel de Ville, Châtelet, Louvre, Concorde, Alma, Trocadéro, Tour Eiffel.
- München : Hauptbahnhof, Karlsplatz, Marienplatz, Odeonsplatz, Universität, Englischer Garten, Olympiapark.
- Roma : Termini, Piazza Venezia, Colosseo, Circo Massimo, Trastevere, San Pietro, Vaticano.
- New York : Battery Park, Wall Street, SoHo, Union Square, Empire State, Times Square, Central Park.

Structure d'un thème (à conserver dans le code) :

```js
{
  name, term: [7 noms d'arrêts],
  sky: [couleurs de bandes, haut → bas], sun|moon: [couleur, x, y, rayon], stars?, clouds?, night?,
  fog, grass: [2], side: [2], road: [2], curb: [2], lane,
  tree: { k: 'round'|'pine', trunk, dark, light }, lamp,
  bld: { cols: [], roof, win, lit? },
  livery: [caisse, bandeau], traffic: [couleurs voitures],
  layers: [[parallaxeX, parallaxeY, largeur, fonctionDeDessin], ...]  // 3 plans
}
```

---

## 4. Gameplay

### 4.1 Service et arrêts

| ID      | Exigence                                                                                                                                                                                                                                                                                                                 | Priorité | Statut                                                                                                                                                                                                                                                                                                      |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GAME-01 | Menu de choix du service : **ville → ligne → direction → jour → heure de départ**.                                                                                                                                                                                                                                       | P0       | Partiel (choix de ville seulement)                                                                                                                                                                                                                                                                          |
| GAME-02 | Pour desservir un arrêt : s'arrêter (vitesse < 0,7 km/h) **le long du trottoir** (voie de droite) **à hauteur de l'abri**. Les portes s'ouvrent ≈ 2,4 s, les passagers montent et descendent.                                                                                                                            | P0       | FAIT (sans passagers visibles)                                                                                                                                                                                                                                                                              |
| GAME-03 | Affichage : prochain arrêt, distance, vitesse en km/h, arrêts desservis.                                                                                                                                                                                                                                                 | P0       | FAIT                                                                                                                                                                                                                                                                                                        |
| GAME-04 | **Synoptique des arrêts** (liste de la ligne avec position du bus) et **mini-carte**.                                                                                                                                                                                                                                    | P0       | Partiel — mini-carte OK : **fond de carte OpenStreetMap** (routes, Isère, parcs, limites ; `lines/grenoble/map.json`, © OSM ODbL, attribution affichée), tracé de la ligne, arrêts, **bus au centre**, auto-fit initial (tout le secteur visible), zoom +/- et molette, M pour masquer. Synoptique à faire. |
| GAME-05 | Horaires réels et temps réaliste (simulation).                                                                                                                                                                                                                                                                           | P1       | À FAIRE                                                                                                                                                                                                                                                                                                     |
| GAME-06 | Terminus : fin de service, bilan, retour au menu ou service retour.                                                                                                                                                                                                                                                      | P0       | Partiel                                                                                                                                                                                                                                                                                                     |
| GAME-07 | Prise de service : une minute avant le départ ; le tram attend 50 m avant son premier arrêt là où sa voie continue derrière (la plupart des bus y démarrent : leur trajet commence là) ; un heurtoir avec un panneau de fin de voie aux bouts de voie des terminus. Être en avance au premier arrêt n'est pas une faute. | P1       | FAIT                                                                                                                                                                                                                                                                                                        |

### 4.2 Trafic

| ID      | Exigence                                                                                                                                                                                                                                   | Priorité | Statut                                         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ---------------------------------------------- |
| TRAF-01 | Bus de la même ligne **en sens inverse**, calés si possible sur les vrais horaires.                                                                                                                                                        | P0       | FAIT (sans horaires)                           |
| TRAF-02 | Bus de la même ligne **devant et derrière**, eux aussi aux vrais horaires.                                                                                                                                                                 | P0       | FAIT (sans horaires)                           |
| TRAF-03 | Voitures dans les deux sens ; un véhicule derrière le joueur ne le traverse pas, il attend.                                                                                                                                                | P0       | FAIT                                           |
| TRAF-04 | Après un accrochage, **le bus ne reste jamais coincé** : marche arrière disponible + bouton « replacer le bus sur la route ».                                                                                                              | P0       | Partiel (marche arrière faite, bouton à faire) |
| TRAF-05 | Les voitures et les autres bus **n'attendent jamais sur les voies de tram** : à une traversée, ils ne s'engagent que s'ils ont la place de dégager les voies, et celui qui s'y trouve quand le feu passe au rouge avance pour les dégager. | P0       | FAIT                                           |

### 4.3 Véhicules et progression

| ID      | Exigence                                                                                                   | Priorité | Statut  |
| ------- | ---------------------------------------------------------------------------------------------------------- | -------- | ------- |
| VEH-01  | Choix entre **bus standard** (12 m) et **bus articulé** (accordéon, ≈ 18 m), idée du fils du propriétaire. | P1       | À FAIRE |
| PROG-01 | Points cumulés au fil des services, d'apprenti à chauffeur expert (mode carrière, ADR 0026).               | P1       | FAIT    |
| PROG-02 | Les grades débloquent des contenus, notamment de **nouvelles lignes** (mode carrière, ADR 0026).           | P1       | FAIT    |

### 4.4 Commandes et son

| ID      | Exigence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Priorité | Statut                       |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- | ---------------------------- |
| CTRL-01 | PC : ZQSD ou flèches. Haut = accélérer ; Bas = freiner puis, après un nouvel appui à l'arrêt, reculer ; Gauche/Droite = tourner. En tram, Haut / Bas poussent le manipulateur à vitesse limitée et il revient au neutre quand on les relâche.                                                                                                                                                                                                                                              | P0       | FAIT (ZQSD + WASD + flèches) |
| CTRL-02 | Téléphone : **curseur de direction tactile** (pouce glissé de côté, ADR 0021) + pédales accélérateur / frein ; manipulateur du tram avec un cran neutre, qui revient au neutre quand on le lâche (comme aux touches) ; boutons portes, klaxon ou gong, vue, pause, carte et plein écran ; un bouton qui replace le bus sur son parcours, affiché seulement quand il est coincé ou hors de la route (#281).                                                                                 | P2       | FAIT                         |
| CTRL-03 | Touche C / bouton « Ville » : changer de ville (prototype uniquement).                                                                                                                                                                                                                                                                                                                                                                                                                     | —        | FAIT                         |
| CTRL-04 | Touche / bouton de changement de caméra (voir GFX-06).                                                                                                                                                                                                                                                                                                                                                                                                                                     | P0       | À FAIRE                      |
| CTRL-05 | Essuie-glaces du bus et du tram : une touche (H), un bouton de manette (clic du stick gauche) ou un bouton tactile passe de arrêt → intermittent → rapide. Sans eux, la pluie ou la neige s'accumule sur le pare-brise (plus vite en roulant) et brouille la vue ; les balais n'essuient que les arcs qu'ils balaient, le reste reste couvert. Les vitres latérales reçoivent moins de pluie ou de neige, jamais essuyées. Visible depuis la cabine, la place passager et de l'extérieur.  | P2       | FAIT                         |
| CTRL-06 | Phares du bus et du tram : automatiques au départ (allumés dans le noir) ; une touche (L), un bouton tactile ou un bouton de manette choisi dans les réglages (aucun par défaut) les force allumés ou éteints, le premier appui à l'inverse de ce qu'ils montrent, puis allumés ↔ éteints. Éteints : pas de faisceau et des phares sombres ; allumés de jour : des phares lumineux et un faisceau faible. Un témoin de feux de croisement sur le panneau de vitesse et le tableau de bord. | P2       | FAIT                         |
| SND-01  | Son simple : moteur, freins, portes, annonce d'arrêt. Démarrage audio après une interaction utilisateur.                                                                                                                                                                                                                                                                                                                                                                                   | P1       | À FAIRE                      |

### 4.5 Physique (prototype, valeurs indicatives)

- Accélération : 0 → 50 km/h en ≈ 8 s ; freinage ≈ 1,1 s depuis 50 km/h ; décélération libre ≈ 6 s.
- Marche arrière limitée à ≈ 8 km/h.
- Hors route (|x| > 1,05 largeur de route) : forte décélération au-delà de 12 km/h.
- Virages : les roues tournent moins quand la vitesse augmente, pour que l'accélération latérale reste sous 6 m/s² ; la caisse penche vers l'extérieur de 3° au plus.
- Collision avec un véhicule devant (même sens) : ralentissement + message « Distance de sécurité ! ».
- Collision avec un véhicule en sens inverse : recul + message « Accrochage ! ».

---

## 5. Modes de jeu

|                    | Simulation                                 | Arcade                                |
| ------------------ | ------------------------------------------ | ------------------------------------- |
| Objectif           | Tenir l'horaire, desservir tous les arrêts | Meilleur score avant la fin du chrono |
| Temps              | Réel, horaires du réseau                   | Compte à rebours avec bonus de temps  |
| Vitesse max        | Réaliste (70 km/h, 50 en ville)            | Plus élevée, avec turbo               |
| Accrochages        | Pénalité, rapport d'incident               | Ralentissement, perte de combo        |
| Passagers          | Confort, réclamations si freinage brusque  | Bonus, combos                         |
| Durée d'une partie | Un service complet (20 à 40 min)           | 3 à 5 min                             |

### Mode carrière (ADR 0026)

Choisi dans le menu (« Conduire / Carrière / À pied »), joué seul ; la conduite libre garde toutes les lignes ouvertes.

- Plusieurs conducteurs sur le même appareil, sans mot de passe : « Qui conduit ? » montre une carte par
  conducteur (nom, couleur, grade, points), `career.maxDrivers` au plus. Le premier est créé tout de suite avec
  un nom provisoire ; le modifier est facultatif. Supprimer un conducteur demande confirmation.
- Chaque conducteur a une apparence, tirée au hasard au début, puis modifiée dans « Ton profil » ou tirée à nouveau :
  sexe, peau, coupe et couleur des cheveux, pilosité, chemise, costume, cravate, fond du portrait. Tout est ouvert à
  tous. Le portrait figure sur la carte et dans le bilan du terminus ; le conducteur est assis au volant, vu de
  l'extérieur à travers les vitres.
- Un signe sur le costume suit le grade : un badge, un galon argent, deux galons or, trois avec une pince à cravate,
  quatre avec une casquette que l'on peut enlever.
- Chaque service conduit jusqu'au terminus ajoute ses points (`score`) au conducteur, qui n'en perd jamais. Comme
  pour les records, le mode debug, le pilote automatique et les sauts de debug ne rapportent rien.
- Grades : apprenti, stagiaire, titulaire, confirmé, expert ; les points de chacun sont dans `game.json`
  (`career`). Le bilan du terminus montre le total, le grade et le chemin vers le suivant.
- Un service peut être quitté en route : « Sauvegarder et quitter » sur l'écran de pause, et une sauvegarde après
  chaque arrêt desservi. « Parties en cours » montre les services du conducteur choisi, un par ligne, à reprendre
  ou à supprimer ; un nouveau service sur la ligne demande avant d'en remplacer un. Le véhicule revient à l'arrêt,
  au même endroit et à la même heure, avec ses arrêts, ses voyageurs, ses points et ses fautes ; la circulation
  autour diffère. La sauvegarde disparaît au terminus.
- Les grades ouvrent les lignes (`src/common/unlocks.js`) : apprenti, la 17 et le bus standard ; stagiaire, les
  autres lignes Proximo ; titulaire, les lignes Chrono et le bus articulé ; confirmé, les trams et leurs navettes ;
  expert, les lignes Flexo et la N62. Le menu montre le grade qui ouvre chaque ligne fermée, et la carte ne propose
  pas ses véhicules.
- Une promotion s'affiche avant le bilan du terminus : le portrait avec son nouveau signe, et ce que le grade ouvre.

### Mode piéton (#205, ADR 0022)

Choisi dans le menu (« À pied »), joué seul. Première version, une promenade libre sans score :

- Le piéton apparaît près de l'arrêt choisi dans le menu (« Arrêt de départ », n'importe quel arrêt de la
  ligne et du sens, le premier par défaut, gardé par ligne et par sens), un peu avant l'heure de passage du
  service choisi (`gameplay.serviceLeadTime`) ; ce bus ou ce tram de l'horaire vient à l'arrêt.
- Il marche partout (trottoirs, places, passages piétons, chaussée) sans pénalité ; les bâtiments, l'eau
  et les véhicules l'arrêtent, il monte une bordure mais pas un mur de terrasse, et ne tombe jamais d'un
  pont.
- Commandes d'un jeu d'action : la souris tourne le piéton et sa vue (un clic la capture, Échap la rend ;
  Échap ou P ouvre la pause), haut et bas font avancer et reculer, gauche et droite font un pas de côté, Maj fait
  courir ; le stick gauche de la manette fait avancer, reculer et tourner le piéton, son clic fait courir
  jusqu'à ce que le stick revienne au repos, le stick droit tourne la caméra autour du piéton (à hauteur des
  yeux, il regarde) ;
  sur téléphone, un stick sous le pouce gauche et un glissement à droite pour regarder.
- La caméra reste derrière le piéton (troisième personne), devant un mur situé derrière lui ; C (Y de la
  manette, le bouton « Vue » sur téléphone) passe à la vue à hauteur des yeux (`walk.eyeHeight`, le piéton
  n'est plus dessiné) et revient.
- Le piéton est un sprite animé en pixel art, dessiné par le code (`src/hd2d/walkerSprite.js`) : vu de 8 côtés
  selon la caméra, il respire à l'arrêt, marche et court, ses pas au rythme du sol (`walk.sprite`). Son corps se
  tourne vers le sens de sa marche ; à l'arrêt, il reste en place pendant que la vue tourne autour de lui.
- Tous les autres sont dessinés de la même façon (`src/hd2d/people.js`) : passants, voyageurs aux arrêts et à
  bord, en marche, debout ou assis, conducteurs compris. Le piéton du joueur est le seul à pied avec
  un sac à dos.
- Les cyclistes aussi (`src/hd2d/bikeSprite.js`) : ils pédalent au rythme de la route, la plupart sur les vélos de
  location jaunes et noirs de l'agglomération, les autres sur un vélo de ville, de course ou cargo, avec ou sans
  casque, panier ou siège enfant ; leurs feux brillent la nuit.
- Les voitures freinent pour lui ; un bus ou un tram qui roule sur lui le pousse de côté avec un
  avertissement (pas de fin de partie).
- « Replacer » (R) le remet sur le trottoir libre le plus proche.
- Près d'un poteau de bus ou le long d'un quai de tram (`walk.stopReach`), un tableau « Prochains
  passages » liste les prochains départs de toutes les lignes de l'arrêt par heure (`departures.shown`,
  dans `departures.horizon`) : ligne, terminus, heure, « dans N min » ou « à l'approche ».
- Les autres bus et trams accélèrent et freinent comme le véhicule conduit par un joueur (`drive`,
  `tramDrive`) et respectent les limites de vitesse ; en retard, ils desservent quand même tous les arrêts,
  pendant `fleet.lateDwellTime`.
- Les arrêts de toutes les lignes sont dressés autour du piéton (`walk.stops.radius`) : abri et poteau pour
  un bus, poteau sur le quai pour un tram, chacun une seule fois, son panneau avec le numéro de chaque ligne
  qui le dessert. La carte montre tous les arrêts du réseau ; ceux proches du piéton ont les pastilles
  colorées de leurs lignes, et leur nom une fois la carte zoomée, là où il y a la place.
- On peut monter dans n'importe quel bus ou tram, de n'importe quelle ligne, partout sur la carte : les
  lignes de bus roulent autour du piéton (`walk.lines`) et le suivent, toutes les lignes de tram roulent.
- À bord, le passager entend le moteur et les portes comme quand on conduit ce bus ou ce tram.
- Voyager comme passager : un bus ou un tram à l'arrêt attend jusqu'à `ride.holdTime` le piéton à l'une
  de ses portes ; « Monter » (Espace, A de la manette, le gros bouton sur téléphone) le fait monter. À bord,
  le pupitre montre son prochain arrêt, la distance, l'heure et
  l'écart à l'horaire, le bandeau ses arrêts, et le prochain arrêt est annoncé à mi-chemin. En bus, la demande
  d'arrêt (B, X de la manette, modifiables dans les réglages ; le bouton « Arrêt demandé » sur téléphone ; une fois par arrêt) fait sonner
  la cloche et allume le voyant ; le passager descend au prochain arrêt. Un tram n'a pas de
  demande d'arrêt (ni bouton, ni touche, ni cloche, ni voyant) : « Descendre » fait descendre à n'importe quel
  quai. Trams et bus desservent tous leurs arrêts, même en retard (`fleet.lateDwellTime`). Au terminus, tout le
  monde descend. Le passager est déposé à côté des portes, jamais sur une voie de tram.
- Se promener à bord : le piéton voit par ses yeux et marche comme dehors (clavier, souris, manette, stick
  tactile), emporté par le véhicule, dans tous les modules d'un tram. Les parois, les sièges, la cabine et les
  passagers debout l'arrêtent, jamais dans l'allée ni devant une porte. Les portes s'ouvrent aux arrêts, du
  côté du quai : en passer une à pied fait descendre là, demandé ou non ; « Descendre » et la demande d'arrêt
  marchent de n'importe où à bord, et le passager sort par la porte la plus proche. C (« Vue ») passe à la vue
  derrière le véhicule (le piéton reste alors où il est) et revient ; le choix est gardé pour le prochain
  trajet.
- D'autres passagers voyagent aussi, assis et debout, aussi nombreux que quand on conduit ce service (jour,
  heure, arrêt) ; ils gardent leur place entre deux arrêts, certains descendent et montent à chaque arrêt, et
  personne ne se tient là où est le joueur. L'habitacle est éclairé la nuit (`ride.inside`).

### Mode arcade, « Grenoble en panne ! » (ADR 0027)

Choisi dans le menu (« Arcade »), joué seul, sans violence. Le joueur choisit une mission ou une balade libre. Construit par
étapes ; la première est la balade libre :

- Le menu ne demande ni ligne, ni sens, ni départ : un lieu connu de la ville, un moment de la journée, la saison et
  la météo (`src/common/arcadeStart.js`). Des voitures sont garées près de chaque lieu.
- Le jeu prend la vraie date du joueur, le milieu d'une saison ou la date choisie, jamais déplacée ; les bus suivent
  les horaires de cette date, ou du même genre de jour quand les horaires ne la couvrent pas.
- Le joueur commence là, à pied, avec tout ce qu'offre le mode piéton.
- Le joueur court à environ 20 km/h : Maj, deux appuis sur avancer en tenant le second, stick de la manette poussé à
  fond ou cliqué, ou pouce glissé au-delà du cercle du stick sur téléphone (`arcade.run`).
- À côté de n'importe quelle voiture, garée, arrêtée ou en marche, « Prendre la voiture » (espace, bouton des portes de
  la manette, « Conduire » sur téléphone) met au volant. Une voiture s'arrête devant un joueur qui lui barre la route.
  Le conducteur d'une voiture prise marche jusqu'au trottoir et y râle sous une bulle (`arcade.evicted`) ; personne n'est
  blessé.
- C (« Vue » sur téléphone) passe de la vue derrière la voiture à la place du conducteur, et revient ; le choix est
  gardé pour la voiture suivante de la partie (`arcade.inside`).
- La voiture se conduit comme une petite voiture (`arcade.drive`) : plus vive que le bus, mêmes touches, gâchettes de
  la manette, ou glissière et pédales tactiles. La caméra reste derrière elle ; la souris ou le stick droit tournent
  la vue, qui revient.
- Les bâtiments, l'eau, les véhicules et le bord d'un pont l'arrêtent. La circulation, les bus et les trams attendent
  derrière elle.
- À l'arrêt, « Sortir » pose le joueur à côté de la voiture, qui reste là et se reprend. Laissée
  en travers de la circulation, d'un bus ou d'un tram, elle part à la fourrière après 20 s d'attente (`arcade.towDelay`).
- R replace une voiture coincée sur la route la plus proche (« Replacer » apparaît sur téléphone quand il le faut).

La deuxième étape est la première mission, « Le bus 17 fait la sieste » (`src/common/missions.js`, `arcade.mission`) :

- Le réparateur, en combinaison orange, part de l'arrêt Gares ; un bus 17 est tombé en panne à Notre-Dame – Musée et fume,
  à 1,5 km par les quais. Il est arrêté dans la rue : la circulation et les bus attendent derrière lui.
- Nadia, du centre de contrôle, appelle à la radio ; le chrono part quand le joueur répond (pas de nouvel appel après
  « Rejouer »).
- Le joueur a 3 min 30 pour rejoindre le bus et le réparer. Le chrono s'arrête avec la pause et passe au
  rouge pour les 30 dernières secondes.
- Des chevrons verts au sol montrent le chemin le plus rapide par les rues, sens uniques compris, et suivent le joueur
  quelle que soit la rue qu'il prend (`src/hd2d/routeFinder.js`, `arcade.route`). Il part tourné vers eux. La carte marque
  le bus.
- À pied, la voiture garée la plus proche est indiquée avec sa distance et une flèche.
- Chaque voiture supporte 5 chocs, montrés par une jauge. Au cinquième, elle fume, s'arrête et ne se reprend plus : le
  joueur trouve une autre voiture, dont la jauge est pleine.
- La police (`src/hd2d/police.js`, `arcade.police`) : une voiture de la circulation autour du joueur est une voiture de
  police. Le joueur est prévenu quand elle est à moins de 80 m ; un feu rouge grillé à moins de 60 m d'elle vaut une
  amende : la voiture reste à l'arrêt 15 s et le chrono continue. Pas d'amende sans avertissement, ni tout près du bus, où
  le jeu dit de s'arrêter ; pas de police en balade libre. Les voitures de police ne se prennent pas.
- Au bus, la réparation (`src/hd2d/repair.js`, `arcade.repair`) : un curseur va et vient sur une barre, et un seul bouton
  rebranche un câble quand il est dans le vert. Trois câbles, chacun plus rapide que le précédent ; un raté coûte 5 s.
- Une étoile pour la réparation à temps, deux avec 20 s restantes, trois avec 45 s restantes et 2 chocs au plus. Le bilan les
  montre avec le temps restant, les chocs, l'humeur des passagers, le record et un indice. Le meilleur temps restant et le
  plus d'étoiles sont gardés dans le navigateur (`src/common/missionRecords.js`) et montrés dans le menu ; jamais après
  un passage en mode debug.
- Trop tard, le bilan donne la distance qui restait, ou les câbles rebranchés. « Rejouer » recommence aussitôt, sans
  recharger la ville, avec les voitures garées remises à leur place.

La troisième étape est la deuxième mission, « Le tram B a le hoquet » (`arcade.boxes`, `arcade.circuit`, 5 min dans
`arcade.times`), qui s'ouvre une fois la première réussie :

- Le réparateur part de l'arrêt Victor Hugo ; un tram B est en panne à son quai d'Ile Verte, à 1,9 km par les
  rues. Les trams de sa voie attendent derrière lui.
- Trois boîtiers électriques sont fixés au tram, côté quai. Un seul est en panne et fait des étincelles de temps en temps
  (`src/hd2d/faultyBox.js`) ; en ouvrir un autre coûte 5 s.
- La réparation est un puzzle contre la montre (`src/hd2d/circuit.js`) : une grille de morceaux de câble à tourner, pour
  que le courant aille du pantographe au moteur. Le courant arrive après 9 s et avance tout seul le long des câbles : à un
  trou, le fusible saute, 5 s sont perdues et il repart du début. Les morceaux rouillés ne tournent pas ; ceux du chemin
  sont bien placés. Une fois le chemin complet, le courant file au moteur. Chaque grille a une solution et change à chaque
  essai.
- Les flèches ou le stick gauche choisissent un morceau et la touche d'action le tourne ; un clic ou un appui fait les deux.
- Le menu montre les missions avec leurs étoiles. Une mission s'ouvre quand la précédente est réussie, même avec une étoile.

La quatrième étape est la troisième mission, « Le bus sans chauffeur » (`arcade.tanks`, `arcade.round`, 4 min pour rejoindre
le bus, puis 5 min de plus) :

- Un bus 17 attend sans chauffeur à Notre-Dame – Musée. Le joueur part de Verdun – Préfecture et le rejoint en voiture.
- Il remplit d'abord les trois réservoirs d'air (`src/hd2d/airTanks.js`) : le compresseur remplit un réservoir, qui en remplit
  un autre, qui remplit le dernier ; le plan change à chaque partie. Il ferme chaque vanne quand l'aiguille est dans le vert, en
  commençant par le bout de la chaîne. Trop de pression, et une soupape saute : 5 secondes perdues.
- Il prend ensuite le volant du bus, sans recharger la page, et dessert les quatre derniers arrêts (`src/hd2d/busRound.js`) :
  Hôtel de Police, Saint-Roch, Mutualité et le terminus. La touche d'action ouvre les portes à l'arrêt. Un arrêt oublié coûte
  15 secondes et la troisième étoile. Les chocs comptent, mais le bus ne tombe pas en panne ; « Replacer » le remet sur son
  parcours. Il ne se voit que de derrière.

La cinquième étape est la quatrième mission, « Ravioles express » (`arcade.bag`, `arcade.dishes`, 7 min) :

- Un livreur part de Caserne de Bonne avec trois plats à porter à Victor Hugo, Gares et Notre-Dame – Musée, dans l'ordre qu'il
  veut : 3,1 km au plus court, 4,8 km au plus long. Les chevrons mènent au lieu le plus proche ; la carte montre ceux qui
  restent, et une colonne de lumière marque chacun sur son trottoir.
- Il range d'abord les boîtes dans son sac (`src/hd2d/bag.js`) : elles arrivent du comptoir l'une après l'autre et doivent
  toutes entrer. Une boîte qui tombe du tapis, ou qui n'entre plus, coûte 5 secondes. Il y a toujours une solution.
- En voiture, une jauge baisse aux freinages secs, aux virages trop rapides et aux chocs (`src/hd2d/dishes.js`). Vide, elle
  renverse un plat. Les étoiles sont le nombre de plats livrés intacts, une au moins.
- Chaque personnage a sa tenue : réparateur orange, conducteur vert, livreur rouge.

La sixième étape est la cinquième mission, « Le doudou du tram A » (`arcade.chase`, `arcade.carriage`, 6 min 10 s) :

- Une personne du contrôle part de Chavant ; le tram A de l'enfant est parti il y a 4 minutes (`src/hd2d/chase.js`). C'est un
  tram de l'horaire, ou un de plus quand il n'y en a pas. Les chevrons mènent au prochain quai où le joueur peut être avant
  lui, Victor Hugo (720 m) ou Alsace-Lorraine (1,4 km) ; un tram manqué se retente au suivant. Le chrono est le temps que met
  le tram jusqu'à Gares, où l'enfant descend : il s'arrête quand le tram prend du retard.
- Le joueur monte comme en balade, puis cherche l'enfant parmi 16 passagers (`src/hd2d/carriage.js`) avec trois indices : la
  place, les vêtements, le bagage. Une seule personne répond aux trois, et aucun indice n'est de trop.
- Les poignées se balancent avant un freinage : qui bouge à ce moment tombe et perd 12 secondes, comme pour une mauvaise
  personne, qui coûte aussi la troisième étoile.

La septième étape est la sixième mission, « Le chauffard aux noisettes » (`arcade.van`, `arcade.tail`, `arcade.roadblocks`) :

- Une personne de la police part de l'Hôtel de Police, au volant d'une voiture de police, derrière une camionnette qui roule
  trop vite et double (`src/hd2d/van.js`) pendant 2,4 km, jusqu'aux quais. Il n'y a pas de chrono : la distance à la
  camionnette le remplace.
- Le joueur reste entre 20 et 60 m (`src/hd2d/tail.js`). Dix secondes de suite trop près ou trop loin font perdre la
  camionnette, et un décompte prévient. La circulation est réduite de moitié, et la camionnette ralentit si elle est trop
  loin. Les étoiles sont la part du temps passée à la bonne distance.
- La sirène ne sert que près de la fin ; avant, elle fait fuir la camionnette et coûte une étoile. Elle ouvre les barrages :
  un plan du quartier où trois barrières enferment la camionnette avant une sortie (`src/hd2d/roadblocks.js`). Elle prend le
  chemin le plus court à chaque pas, et il y a toujours une solution. Une fuite coûte une étoile et amène un autre quartier.

La huitième étape est la septième mission, « La marmotte de la Bastille » (`arcade.winch`, `arcade.climb`, 8 min), qui
termine l'histoire :

- Elle se joue toujours en hiver, la nuit, sous la neige, quels que soient les choix du menu (`conditions` dans
  `missions.js`). Sur la neige, une voiture freine mal et file tout droit dans un virage pris trop vite
  (`arcade.snowSideways`).
- Un réparateur part de Gares, refait le circuit d'un tram E à Casamaures, qui repart, puis va à la gare basse du
  téléphérique de la Bastille : 2,8 km.
- Le treuil a deux parties (`src/hd2d/winch.js`). Des engrenages de trois tailles se posent sur des axes, pour que le moteur
  fasse tourner la grande roue dans le sens de sa flèche : il y a toujours une solution, et souvent une chaîne qui la fait
  tourner à l'envers. Ensuite, de petits coups tendent le câble que le vent secoue : 6 secondes dans le vert font monter la
  cabine, et trop de tension fait claquer le câble (10 s).
- Le joueur monte en cabine avec la marmotte pendant que la ville se rallume en dessous (`src/hd2d/climb.js`). La montée peut
  se passer.

Après une mission réussie, le joueur peut passer à la suivante, la rejouer ou revenir au menu. La suivante garde la date, le
moment et la météo, sauf ceux qu'elle impose.

Les sept missions sont faites. Les étoiles de l'arcade sont à part des points de carrière.

### Idées pour l'arcade (`À DÉCIDER` : en retenir 3 ou 4 pour la V1)

1. **Chrono et checkpoints** façon OutRun : chaque arrêt bien desservi rajoute des secondes.
2. **Embranchements** : à certains carrefours, choix de la branche (17, C1, 18…) menant à des terminus de difficulté différente.
3. **Arrêt parfait** : jauge de précision ; les arrêts parfaits enchaînés font monter un multiplicateur.
4. **Passagers en retard** qui courent en faisant signe : s'arrêter rapporte un bonus.
5. **Jauge de confort** : passagers debout qui chancellent ; trajet en douceur = bonus « chauffeur zen ».
6. **Turbo de voie réservée** : rester dans la voie bus remplit une jauge de turbo.
7. **Événements** : camion de livraison garé, travaux, cyclistes, neige, nuit.
8. **Fantôme** : course contre le meilleur trajet enregistré (bus translucide).
9. **Défis quotidiens** : « Le 7 h 32 bondé », « Zéro accrochage », « Tout en arrêts parfaits ».

---

## 6. Villes et lignes réelles

Une ligne n'est jouable que si son **tracé**, son **relief** et ses **horaires** sont disponibles. Les données sont converties hors jeu en un **fichier de ligne** compact (voir §7).

| Donnée                                                   | Source envisagée                                                                           | Remarque                                                                                 |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Horaires, arrêts, tracé de ligne                         | GTFS du réseau (`stops.txt`, `trips.txt`, `stop_times.txt`, `shapes.txt`)                  | Des milliers de réseaux publiés                                                          |
| Tracé fin de la voirie, fond de carte, occupation du sol | OpenStreetMap (extrait Geofabrik, ADR 0015)                                                | `tools/build_map.py` → `data/grenoble/map.json`. Licence **ODbL**, attribution affichée. |
| Altitude                                                 | IGN Géoplateforme, RGE ALTI (`ign_rge_alti_wld`) ; Open-Meteo en secours (limité en débit) | Utilisé par `tools/build_line.py` (cache local `tools/cache/elevation_ign.json`).        |
| Décor                                                    | OpenStreetMap (bâtiments, parcs) → « ambiances » de quartier                               |                                                                                          |

> Ces sources sont citées de mémoire : **vérifier licences, formats et modalités d'accès** avant de coder.

Questions ouvertes (`À DÉCIDER`) :

- Lignes préparées à l'avance (un fichier par ligne, livré avec le jeu) ou générées à la volée ?
- Liste des villes au lancement (Grenoble d'abord, puis Paris, Munich, Rome, New York ?).
- Simplification des carrefours complexes et ronds-points en pseudo-3D.
- Décor propre à chaque ville : thème global (comme le prototype) ou par quartier ?

---

## 7. Architecture technique (redémarrage 22/11/2026)

- **Jeu** : JavaScript vanilla en **modules ES**, canvas 2D, **aucun outil de build**, `// @ts-check` + JSDoc pour la vérification de types dans VS Code. Lancer : `python -m http.server 8000` puis http://localhost:8000 (les modules exigent http).
- **Données** : scripts **Python** hors jeu (bibliothèque standard uniquement), résultats JSON dans `data/`, cache des téléchargements dans `tools/cache/`.
- **Principe central** : l'**abscisse curviligne `s`** (mètres le long du parcours) est la seule référence ; route pseudo-3D, décor, arrêts et mini-carte en dérivent. Repère local en mètres (x = est, y = nord), origine = premier point de la ligne.

```
index.html             page d'accueil commune (direction, bus, jour, départ réel GTFS, moteur) — inspirée du prototype v2
outrun.html            prototype 1 : pseudo-3D façon OutRun (sur le tracé)
hd2d.html              prototype 2 : HD-2D (Three.js, conduite libre dans la ville)
vendor/three.module.min.js   Three.js r170 (local, fonctionne hors ligne)
src/
  menu.js, menu.css    page d'accueil
  common/service.js    services GTFS (libellés, service du jour), horloge de service, paramètres d'URL
  common/linePicker.js choix de la ligne : lignes par famille, recherche, flèches du clavier
  world/track.js       tracé réel : points tous les 2 m, cap, courbure, altitude ; pos(s, décalage)  [partagé]
  ui/minimap.js        carte OSM vectorielle zoomable / déplaçable, tracé, arrêts, bus             [partagé]
  outrun_main.js       prototype 1 : boucle, desserte
  world/road_geom.js, world/scenery.js, render/*, sim/bus.js, ui/hud.js   prototype 1
  hd2d/main.js         prototype 2 : boucle, caméras (HD-2D, poursuite, ciel), suivi du parcours, desserte, HUD façon SAE
  hd2d/heightfield.js  relief IGN (grille fine 40 m + grille large 300 m)
  hd2d/world.js        sol = carte OSM peinte en pixel art, rues en rubans, bâti OSM extrudé, arbres OSM en sprites, abris
  hd2d/bus3d.js        bus 12 m en volume, textures pixel art
  hd2d/drive.js        conduite libre (modèle bicyclette), pente, collisions avec le bâti et les monuments
  hd2d/post.js         rendu basse résolution (300 lignes) + flou de mise au point, étalonnage, vignettage
tools/
  build_line.py        GTFS M réso + altitudes IGN → data/grenoble/17.json (tracé, arrêts + horaires, lignes de crête)
  build_map.py         OSM (extrait Geofabrik) → data/grenoble/map.json (eau, parcs, bois, routes, tram, rail)
  build_terrain.py     IGN → data/grenoble/terrain.json (grille fine 40 m sur la ville, grille large 300 m sur 36 km)
  build_buildings.py   OSM → data/grenoble/buildings.json (5 598 bâtiments à 450 m de la ligne, 8 698 arbres)
data/grenoble/
```

### 7.1 Alternatives de rendu envisagées

Le prototype garde la **pseudo-3D façon OutRun**. Pistes pour plus tard (la 3D « classique » testée auparavant n'était pas satisfaisante) :

| Technique                                                                                     | Pour                                                                  | Contre                                                                     |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Pseudo-3D par segments (OutRun) — **prototype actuel**                                        | Look rétro, décors dessinés en parallaxe/sprites, léger               | Carrefours, ronds-points et virages à 90° approximatifs                    |
| « Mode 7 » (sol plan texturé, Mario Kart SNES)                                                | La carte OSM pixel art _est_ le sol ; vrais carrefours                | Sol plat : relief perdu ou triché                                          |
| « HD-2D » (3D légère basse résolution + sprites 2D dessinés, façon Octopath)                  | Géométrie exacte (relief, carrefours) + direction artistique dessinée | Plus de travail, Three.js nécessaire — **retenu pour le second prototype** |
| Voxel space / raycasting (Comanche, Wolfenstein)                                              | Relief réel spectaculaire                                             | Peu adapté à la ville dense                                                |
| Vue de dessus / isométrique (GTA 1, SimCity 2000) — envisagée puis écartée au profit du HD-2D | Conduite libre dans tout le réseau, tuiles générées depuis OSM        | Moins de sensation de conduite                                             |
| 3D photoréaliste (tuiles Google, Cesium)                                                      | —                                                                     | Licences, pas de direction artistique, lourd                               |

## 8. Feuille de route (redémarrage)

1. **Socle ligne 17 en pseudo-3D** : tracé et altitude réels, mini-carte OSM zoomable, bus en sprites, décor généré, desserte des arrêts. _(livré, voir §10)_
2. **Graphe des rues** : `build_map.py` conserve la topologie OSM (rues + carrefours) ; conduite libre, choix de branche aux carrefours (clignotant / volant, façon embranchements OutRun) ; contrôle du respect du parcours (« Hors parcours ! »), recalcul d'itinéraire sur la mini-carte.
3. **Second prototype « HD-2D »** (décidé 22/11/2026, à la place de la vue GTA 1) : 3D légère basse résolution (Three.js) + sprites 2D dessinés, sur les mêmes données (`data/`). Conduite libre dans la ville, vraie géométrie des carrefours et du relief. _(première version livrée, voir §10)_
4. **Décor** : bâti OSM réel le long des rues, monuments dessinés (Bastille et téléphérique, Isère, Belledonne…), carrefours et feux, trafic.
5. **Gameplay** (§4, idées §12) : menu de service (sens, jour, horaire), horaires réels, vue cabine, rétroviseur, portes, annonces.
6. Arcade, progression, autres lignes et villes.

## 9. Archive : preuve de concept

- `bus17-outrun.html` : preuve de concept monofichier (thèmes Paris / München / Roma / New York, route fictive). Sert de **référence d'ambiance** uniquement.
- `bus17-simulateur-v2.html` : ancien prototype (vue cabine, SAE, rétroviseur, grades, bus articulé, horaires). **Référence d'interface** : la page d'accueil et le pupitre SAE du HD-2D s'en inspirent ; ses fonctions (cabine, rétro, portes, clignotants, grades) sont à reprendre.

## 10. Suivi d'avancement (fait foi)

- **22/11/2026 — Redémarrage, étape 1 livrée** :
  - Données : GTFS SMMAG/M réso (`data.mobilites-m.fr/api/gtfs/SEM`, ODbL) → 2 sens de la 17 (~7,2 km, 20–21 arrêts, départs par service et calendrier). Tracé lissé (gaussien 12 m) et rééchantillonné tous les 2 m. Altitudes **IGN RGE ALTI** (API Géoplateforme, MNT métrique) tous les 10 m, ponts comblés (fermeture morphologique 60 m), lissées sur 40 m : 210–289 m, pente max 9,4 %. Ligne de crête réelle en 2 plans : massifs lointains (7–31 km, depuis le centre) et reliefs proches (< 6,4 km) recalculés depuis 19 points de vue le long du tracé, interpolés selon la position de la caméra.
  - Mini-carte : fond OSM vectoriel (extrait Geofabrik, ODbL, attribution affichée), nord en haut, molette/boutons, glisser, suivi du bus, 3 tailles (M).
  - Rendu : projection perspective réelle de chaque point du tracé (cap + altitude), caméra de poursuite avec tangage selon la pente, route par bandes imbriquées, brouillard, ciel tramé, sprites (bus 5 vues + feux stop, immeubles, arbres, lampadaires, abris + poteaux « 17 »).
  - Gameplay minimal : desserte (avant du bus à ±7 m du poteau, voie de droite, arrêt complet), arrêt manqué, terminus, pause, R pour replacer.
  - Test : `index.html?dir=0&s=1500&auto` démarre directement avec un pilote automatique.

- **22/11/2026 — Page d'accueil + prototype HD-2D (v0)** :
  - Accueil commun (`index.html`) inspiré du prototype v2 : direction (« ça monte / ça descend »), bus (articulé : bientôt), jour (services GTFS, service du jour présélectionné), grille des départs réels (prochain départ surligné), choix du moteur. Choix mémorisés localement.
  - Horloge de service dans les deux prototypes : heure de départ réelle, horaire théorique à chaque arrêt (stop_times GTFS), avance / retard.
  - HD-2D : rendu Three.js en 300 lignes pixelisées + flou de mise au point ; relief IGN réel (ville + massifs jusqu'à 18 km : Belledonne enneigée) ; sol = carte OSM peinte ; rues OSM en rubans (trottoirs, marquage) ; 5 598 bâtiments OSM extrudés (hauteurs OSM sinon estimées) ; 8 698 arbres OSM + semis dans les parcs ; abris aux vraies positions des arrêts ; bus 12 m en volume (portes à droite, feux stop) ; soleil + ombres.
  - Conduite libre (modèle bicyclette, braquage selon la vitesse, pente réelle), collisions avec le bâti (bâtiments touchant le parcours ignorés, pénétration > 1 m), suivi du parcours (« HORS PARCOURS »), guidage au sol (chevrons verts, G), synoptique des arrêts, pupitre SAE, 3 caméras (C), zoom molette, R pour replacer.
  - Tests : `hd2d.html?dir=1&day=x&dep=07:32&s=2900&auto&ff=60` (départ à 2 900 m, 60 s simulées d'un coup). Parcours complet des 2 sens au pilote automatique sans blocage.
  - Limites connues : rues = rubans superposés (carrefours sans traitement), pas de feux ni de trafic, abris sommaires, bâtiments OSM qui débordent parfois sur la chaussée.

## 11. Glossaire

- **Service** : un trajet complet d'un terminus à l'autre à une heure donnée.
- **Synoptique** : schéma linéaire des arrêts de la ligne avec la position du bus.
- **Segment** : tranche élémentaire de route dans le moteur pseudo-3D.
- **Parallaxe** : plans de décor qui défilent à des vitesses différentes selon leur distance.
- **GTFS** : format standard de données de transport (arrêts, horaires, tracés).
- **MNT** : modèle numérique de terrain (altitude).

## 12. Idées notées (idees.txt, 22/11/2026)

| Idée                                                                                                                         | Équivalent CDC                                       |
| ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Page d'accueil : type de bus (accordéon / normal)                                                                            | VEH-01                                               |
| Page d'accueil : horaire, sens de parcours, type de jour (vacances, semaine, samedi, dimanche, jours fériés)                 | GAME-01 + services (calendar/calendar_dates du GTFS) |
| Gestion jour/nuit                                                                                                            | GFX-09                                               |
| Vue cabine                                                                                                                   | GFX-05                                               |
| Vue passager                                                                                                                 | à créer (P2)                                         |
| Rétroviseur (passagers qui montent/descendent)                                                                               | GFX-07                                               |
| Bouton pour les portes                                                                                                       | GAME-02                                              |
| Cockpit : signalisation « arrêt demandé », heure d'arrivée prévue au prochain arrêt, nom du prochain arrêt, annonces sonores | GAME-03, SND-01                                      |
| Panneau d'information voyageur linéaire (précédente / prochaine / suivante)                                                  | GAME-04 (synoptique)                                 |
| Abris de bus                                                                                                                 | GFX-08                                               |

## 13. Idées

Idées de la liste du propriétaire (`idees.txt`, reprise ici le 20/12/2026) qu'aucune exigence ne couvre encore. Le suivi détaillé est dans les issues GitHub (#n).

- Bâtiments plus riches et monuments dessinés à la main (#16).
- Mode deux joueurs en coopération, écran partagé verticalement ou horizontalement (#51).
