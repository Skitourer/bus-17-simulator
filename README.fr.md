# Simulateur Bus 17

_[English](README.md)_

Un jeu de conduite de bus et de tram dans le navigateur, sur le vrai réseau de Grenoble : une
cinquantaine de lignes de bus de l'agglomération M réso (17, 18, N62, les lignes Chrono…) et les cinq
lignes de tram A à E, dans un même monde (ADR 0010, ADR 0016). Vraies rues, vrai relief, vrais arrêts et
horaires. Pensé d'abord pour un passionné de bus de 12 ans, puis pour tous.

La ville est dessinée en **HD-2D**, un monde en 3D basse résolution au rendu pixel art, où l'on conduit
librement dans les rues.

![Le tram E traverse l'Isère sous la neige, le téléphérique de la Bastille derrière, avec le panneau du prochain arrêt et la mini-carte](docs/screenshot-hd2d.png)

**Jouer en ligne : <https://skitourer.github.io/bus-17-simulator/>**, dans un navigateur sur ordinateur ou
sur téléphone tenu à l'horizontale.

## Fonctionnalités

- Choisir une ligne dans une fenêtre dédiée (onglets par famille, recherche par numéro, terminus ou commune), un sens, un jour et un départ de l'horaire réel, puis desservir les arrêts à l'heure.
- Mode carrière (choisir « Carrière » dans le menu) : plusieurs conducteurs sur le même appareil, sans mot de
  passe, chacun avec son apparence, visible au volant ; chaque service terminé rapporte des points et le
  conducteur monte en grade, ce qui ouvre les lignes ; un service se sauvegarde en route et se reprend plus tard (ADR 0026).
- Mode piéton (choisir « À pied » dans le menu) : se promener librement dans la ville depuis l'arrêt du
  départ choisi, dirigé comme dans un jeu d'action (la souris tourne, les flèches font avancer et faire
  des pas de côté, Maj fait courir ; sticks de la manette ; un stick et une zone pour regarder sur
  téléphone) ; les voitures freinent pour toi, un bus ou un tram te bouscule (#205).
- Sur téléphone, un joueur conduit au doigt : glissière de direction et pédales pour un bus, manipulateur
  qui revient au neutre pour un tram, boutons des portes, du klaxon, de la vue et de la carte, et un
  préréglage allégé pour garder un jeu fluide (#281, #286, #287, #299).
- Mode arcade (choisir « Arcade » dans le menu), marcher ou courir en ville, prendre n'importe quelle voiture et rejoindre un
  bus 17 en panne avant la fin du chrono, sans casser la voiture ; ou se balader librement (ADR 0027).
- Écran partagé de 1 à 4 joueurs (choisir leur nombre en haut du menu) : le premier joueur conduit sur
  ZQSD, le second sur les flèches, les autres à la manette. Chacun entend son véhicule du côté de sa vue,
  et la carte montre tous les joueurs.
- Des trams qui roulent par cantons, avec les signaux aux aiguillages (#247).
- Météo choisie dans le menu ou tirée selon la date : sec, pluie ou neige, avec moins d'adhérence, chaussée mouillée et neige au sol (#250, #254).
- Essuie-glaces (touche H) : sans eux, le pare-brise se brouille sous la pluie ou la neige ; les balais n'essuient que les arcs qu'ils balaient, et les vitres latérales se mouillent aussi.
- Phares (touche L) : automatiques dans le noir, ou allumés et éteints par le joueur.
- Une page de réglages complète pour tous les paramètres du jeu, avec remises à zéro et export / import
  JSON (#246).
- Prendre le volant de n'importe quel bus ou tram en service en cliquant dessus sur la carte (#251).
- Au terminus d'une partie à un joueur, un bilan noté (points détaillés, 1 à 3 étoiles, record de chaque
  ligne et sens, affiché dans le menu), puis le prochain départ dans l'autre sens (#243, #280).
- Mode patrouille : le pilote automatique roule et signale les défauts qu'il rencontre, jusqu'à une
  tournée de toutes les lignes (#249, #253).

## Démarrage rapide

Il faut Python 3 (une version récente) et un navigateur récent sur PC.

```sh
git clone https://github.com/Skitourer/bus-17-simulator.git
cd bus-17-simulator
python tools/serve.py
```

Puis ouvrir <http://localhost:8017/>, choisir une ligne, un sens, un jour et un départ, et conduire.
`tools/serve.py` n'a besoin que de la bibliothèque standard et désactive le cache du navigateur ; avec
[uv](https://docs.astral.sh/uv/), `uv run poe serve` fait de même. Éviter `python -m http.server` : le
navigateur peut mélanger des modules en cache et des modules neufs après une mise à jour.

Touches (libellés AZERTY ; les touches gardent leur place quelle que soit la disposition) : Z/↑
accélérer · S/↓ freiner, rappuyer à l'arrêt pour reculer · Q D/← → tourner · Espace portes ·
P pause. La barre en bas du jeu liste toutes les touches.

## Développement

Il faut Node.js 22+ et [uv](https://docs.astral.sh/uv/).

```sh
npm ci && uv sync
uv run pre-commit install
npm run check        # Prettier, vérification des types, tests JavaScript
uv run poe check     # ruff, pyright, tests Python
uv run poe serve     # http://localhost:8017/ sans cache navigateur
```

### Tests dans un navigateur (ADR 0024)

La CI joue aussi au jeu dans un vrai navigateur : images comparées à `tests/e2e/reference/`, et temps par
image comparé à la version d'avant. Pour les lancer ici (environ 2 minutes chacun, sans son ni fenêtre) :

```sh
npx playwright install chromium   # une fois ; ou mettre dans CHROMIUM_PATH un Chromium installé
npm run test:visual               # différences dans test-results/
npm run test:visual:update        # après un changement d'aspect voulu : vérifier les nouvelles images, puis les commiter
```

Le test du temps par image a besoin d'une copie de la version à laquelle se comparer :
`git worktree add ../bus-17-base origin/main`, puis `npm run test:performance` avec la variable
d'environnement `PERFORMANCE_BASE=../bus-17-base`.

### Mode debug

- L'activer dans Réglages, appuyer sur F9 en jeu, ou ouvrir
  `http://localhost:8017/hd2d.html?debug&stop=saint-laurent` (n'importe quel nom d'arrêt de la ligne ;
  `line=18&route=2` pour une autre ligne et un autre parcours, numérotés comme dans
  `data/grenoble/lines/<ligne>.json`).
- Maj : turbo · N / B : arrêt suivant / précédent (tous les joueurs) · K : collisions oui/non.
- Clic sur la mini-carte : poser le bus sur la route la plus proche.
- F : vol libre (flèches ou ZQSD, Espace / X pour monter et descendre, souris pour regarder, Entrée pose
  le bus sous la caméra).
- I : signaler le défaut en vue (type, texte, capture). Avec `uv run poe serve`, les signalements vont
  dans `reports/defects.json` (ignoré par git) et `uv run poe audit` les liste avec la vue qui rouvre
  chacun ; ailleurs ils restent dans le navigateur (bouton Exporter).

### Mode patrouille (#224)

- `hd2d.html?line=17&auto&patrol` laisse le pilote automatique rouler et signaler seul, avec sa capture
  et sa vue, chaque endroit où un capteur se déclenche : caisse penchée, saut de hauteur, loin du sol, du
  tablier ou du fond de tunnel, bloqué par la circulation, choc, hors parcours. Les seuils sont dans le
  groupe `patrol` de `src/settings/game.json`.
- `&fast=4` fait tourner la simulation 4 fois plus vite (1 à 16).
- Tournée de toutes les lignes dans les deux sens, dans Microsoft Edge (avec fenêtre, pour que la carte
  graphique dessine) : `uv run --with playwright python tools/patrol_tour.py` (`--line 17` pour une
  ligne, `--help` pour les options ; pas pendant une génération des données). Elle enregistre une
  capture tous les 200 m et écrit `reports/patrol/<date>/summary.md` : les trajets, les signalements par
  capteur et par ligne, et chaque signalement avec sa capture et un lien qui rouvre sa vue.
- Relire ce fichier, écarter les fausses alertes, regrouper les défauts de même cause, puis ouvrir les
  tickets à la main.

### Données

Les fichiers JSON de `data/grenoble/` sont produits par les scripts de `tools/` (accès
réseau nécessaire ; les téléchargements sont mis en cache dans `tools/cache/`) :

```sh
uv run poe build-data                  # toutes les étapes, avec une barre de progression
uv run poe build-data --from streets   # reprendre à une étape
```

Les étapes (`build_line`, `build_map`, `build_terrain`, `build_buildings`, `build_roads`,
`build_streets`, `build_railways`, `build_roadside`, `build_landmarks`) se lancent aussi une à une avec `uv run python tools/<étape>.py`.
La première génération du réseau complet demande environ une heure de requêtes d'altitude IGN
(ADR 0014).

Les tuiles du monde sont construites en parallèle, un processus par cœur moins deux (`--workers N` pour
changer). Pour vérifier vite une modification, ne reconstruire que quelques tuiles (leurs clés `i_j` sont
dans `data/grenoble/tiles/`), en liste ou en rectangle ; la génération complète reste la référence (les
terrasses ne voient que les tuiles autour) :

```sh
uv run python tools/build_streets.py --tiles 20_30,21_30
uv run python tools/build_streets.py --tiles 20_30:22_32
```

Après une génération, l'audit vérifie toutes les tuiles à la recherche de défauts visibles (trous entre
tuiles, décor sur les voies ou les routes, ponts cassés, voies penchées, sol trop raide sous les routes,
relief lointain au-dessus du sol) en une minute environ, et les liste par type, du pire au moindre, avec
leurs coordonnées dans le repère du jeu (#176) :

```sh
uv run poe audit                              # les 10 pires endroits de chaque type
uv run poe audit --top 30 --json audit.json   # davantage, et tous les endroits dans un fichier JSON
```

## Documentation

- Cahier des charges : [docs/requirements.fr.md](docs/requirements.fr.md)
- Décisions : [docs/adr/](docs/adr/)
- Paramètres du jeu (unités, sens, sources) : [src/settings/game.json](src/settings/game.json) ; chacun
  se change dans le jeu, Réglages → Tous les paramètres du jeu (`settings.html`)
- Versions et CHANGELOG (release-please) : [docs/operations/releases.fr.md](docs/operations/releases.fr.md)
- Contribuer : [CONTRIBUTING.md](CONTRIBUTING.md) · Sécurité : [SECURITY.md](SECURITY.md)

## Licence et données

- Code source : [MIT](LICENSE). Three.js (`vendor/`) : MIT, © auteurs de Three.js.
- Tracé, arrêts, horaires : GTFS M réso (SMMAG), [ODbL](https://opendatacommons.org/licenses/odbl/).
- Rues, bâtiments, arbres, eau, parcs, voies ferrées, panneaux routiers et voitures garées : © [contributeurs OpenStreetMap](https://www.openstreetmap.org/copyright), ODbL.
- Altitude : IGN RGE ALTI, et LiDAR HD là où rues, trams et trains se croisent sur plusieurs niveaux ; bâtiments et hauteur des voies ferrées : IGN BD TOPO, complétée par OpenStreetMap ; [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).
- Sons du moteur et des portes : Work With Sounds sur [Wikimedia Commons](https://commons.wikimedia.org/wiki/Commons:Work_With_Sounds), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (voir `assets/audio/CREDITS.md`).
- Musique du menu : « Vintage Menu » de iamoneabe sur [OpenGameArt](https://opengameart.org/content/vintage-menu), [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

Les fichiers de `data/` sont des bases de données dérivées et restent sous ODbL /
Licence Ouverte. La livrée du bus est imaginaire ; ce projet n'est pas affilié à M réso
ni au SMMAG.

Développé avec l'aide de Claude (Anthropic).
