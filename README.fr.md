# Simulateur Bus 17

_[English](README.md)_

Un jeu de conduite de bus dans le navigateur, sur les vrais parcours des lignes de bus 17
(Verdun – Préfecture ⇄ Meylan, Lycée du Grésivaudan), 18 (Poisat ⇄ Meylan) et N62
(Grenoble ⇄ Col de Porte, en Chartreuse) de Grenoble : vraies rues, vrai relief,
vrais arrêts et horaires. Pensé d'abord pour un passionné de bus de 12 ans, puis pour tous.

C'est un prototype en **HD-2D** : une ville en 3D basse résolution au rendu pixel art,
où l'on conduit librement dans les rues.

![Prototype HD-2D : le bus à Verdun – Préfecture, avec le panneau du prochain arrêt et la mini-carte](docs/screenshot-hd2d.png)

**Jouer en ligne : <https://skitourer.github.io/bus-17-simulator/>** (navigateur sur PC).

## Démarrage rapide

Il faut Python 3 (une version récente) et un navigateur récent sur PC.

```sh
git clone https://github.com/Skitourer/bus-17-simulator.git
cd bus-17-simulator
python -m http.server 8017
```

Puis ouvrir <http://localhost:8017/>, choisir une ligne, un sens, un jour et un départ, et conduire.
Touches : Z/↑ accélérer · S/↓ freiner, rappuyer à l'arrêt pour reculer · Q D/← → tourner · M carte · P pause.
Jusqu'à quatre joueurs en écran partagé : choisir leur nombre en haut du menu ; deux joueurs se
partagent le clavier (le premier sur ZQSD, le second sur les flèches), les autres conduisent à la manette. Chacun entend son bus du côté de sa vue,
et la carte montre tous les joueurs.

## Développement

Il faut Node.js 22+ et [uv](https://docs.astral.sh/uv/).

```sh
npm ci && uv sync
uv run pre-commit install
npm run check        # Prettier, vérification des types, tests JavaScript
uv run poe check     # ruff, pyright, tests Python
uv run poe serve     # http://localhost:8017/ sans cache navigateur
```

Mode debug, pour tester la carte : l'activer dans Réglages, ou appuyer sur F9 en jeu, ou ouvrir
`http://localhost:8017/hd2d.html?debug&stop=saint-laurent` (n'importe quel nom d'arrêt de
la ligne ; `line=18&route=2` pour une autre ligne et un autre parcours, numérotés comme dans
`data/grenoble/lines/<ligne>.json`). Maj : turbo · N / B : arrêt suivant / précédent (tous les joueurs) ·
clic sur la mini-carte : poser le bus sur la route la plus proche · K : collisions oui/non · F : vol libre (flèches ou
ZQSD, Espace / X pour monter et descendre, souris pour regarder, Entrée pose le bus sous la
caméra) · I : signaler le défaut en vue (type, texte, capture). Avec `uv run poe serve`, les
signalements vont dans `reports/defects.json` (ignoré par git) et `uv run poe audit` les liste avec la
vue qui rouvre chacun ; ailleurs ils restent dans le navigateur (bouton Exporter).
Mode patrouille (#224) : `hd2d.html?line=17&auto&patrol` laisse le pilote automatique rouler et signaler seul,
avec sa capture et sa vue, chaque endroit où un capteur se déclenche : caisse penchée, saut de hauteur, loin du
sol, du tablier ou du fond de tunnel, bloqué par la circulation, choc, hors parcours (seuils dans le groupe
`patrol` de `src/settings/game.json`).
`&fast=4` fait tourner la simulation 4 fois plus vite (1 à 16). Tournée de toutes les lignes dans les deux sens,
dans Microsoft Edge (avec fenêtre, pour que la carte graphique dessine) :
`uv run --with playwright python tools/patrol_tour.py` (`--line 17` pour une ligne, `--help` pour les
options ; pas pendant une génération des données). Elle enregistre une capture tous les 200 m et écrit
`reports/patrol/<date>/summary.md` : les trajets, les signalements par capteur et par ligne, et chaque
signalement avec sa capture et un lien qui rouvre sa vue. Relire ce fichier, écarter les fausses alertes,
regrouper les défauts de même cause, puis ouvrir les tickets à la main.

Les fichiers JSON de `data/grenoble/` sont produits par les scripts de `tools/` (accès
réseau nécessaire ; les téléchargements sont mis en cache dans `tools/cache/`) :

```sh
uv run poe build-data                  # toutes les étapes, avec une barre de progression
uv run poe build-data --from streets   # reprendre à une étape
```

Les étapes (`build_line`, `build_map`, `build_terrain`, `build_buildings`, `build_roads`,
`build_streets`, `build_landmarks`) se lancent aussi une à une avec `uv run python tools/<étape>.py`.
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
- Rues, bâtiments, arbres, eau, parcs : © [contributeurs OpenStreetMap](https://www.openstreetmap.org/copyright), ODbL.
- Altitude : IGN RGE ALTI ; bâtiments : IGN BD TOPO, complétée par OpenStreetMap ; [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/).
- Sons du moteur et des portes : Work With Sounds sur [Wikimedia Commons](https://commons.wikimedia.org/wiki/Commons:Work_With_Sounds), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (voir `assets/audio/CREDITS.md`).
- Musique du menu : « Vintage Menu » de iamoneabe sur [OpenGameArt](https://opengameart.org/content/vintage-menu), [CC0](https://creativecommons.org/publicdomain/zero/1.0/).

Les fichiers de `data/` sont des bases de données dérivées et restent sous ODbL /
Licence Ouverte. La livrée du bus est imaginaire ; ce projet n'est pas affilié à M réso
ni au SMMAG.

Développé avec l'aide de Claude (Anthropic).
