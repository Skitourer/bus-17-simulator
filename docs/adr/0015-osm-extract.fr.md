# ADR 0015 : Données OpenStreetMap depuis un extrait Geofabrik

_[English](0015-osm-extract.md)_ · Statut : acceptée · Date : 2026-11-29

## Contexte

Les constructions lisent OpenStreetMap par les serveurs publics Overpass : des dizaines de
requêtes pour le réseau complet (ADR 0014). Ces serveurs sont prévus pour les petits projets et
souvent saturés : une reconstruction complète s'est arrêtée des heures sur des délais dépassés,
et OSM demande aux gros utilisateurs de télécharger plutôt les extraits régionaux.

## Décision

- Les constructions lisent un extrait Geofabrik daté de Rhône-Alpes (`osm.OSM_EXTRACT`, environ
  530 Mo), téléchargé une fois dans `tools/cache/`, puis découpé sur la région grenobloise
  (`osm.CROP`) dans un petit fichier que lit chaque requête.
- Elles le lisent avec **pyosmium** (`osmium` sur PyPI, BSD-2-Clause, paquets pour Windows et
  Linux).
- `tools/osm.py` répond aux requêtes en local (sélecteurs de tags, zone, identifiants
  d'éléments) et renvoie les éléments au format JSON d'Overpass (`out geom`) : le code qui les
  utilise change à peine.

## Conséquences

- Plus aucun serveur public dans la partie OSM des constructions : pas de file d'attente, pas de
  délai dépassé, et elles marchent hors ligne une fois l'extrait téléchargé.
- Les données sont reproductibles : chaque construction utilise le même instantané. Pour des
  données plus récentes, on change `OSM_EXTRACT` (les fichiers datés restent un temps chez
  Geofabrik, ceux du 1er janvier pendant des années).
- `data/` change une fois, des réponses Overpass de divers jours vers l'instantané.
- La zone du jeu doit rester dans `CROP` ; une requête en dehors échoue au lieu de ne rien
  renvoyer.

## Alternatives rejetées

- **Serveur Overpass à soi** : un serveur à installer et à tenir à jour pour un jeu reconstruit
  quelques fois par mois.
- **Fournisseur Overpass commercial** : un compte payant, et toujours une dépendance au réseau.
- **osmium-tool** : l'outil en ligne de commande n'a pas de version Windows officielle ;
  pyosmium s'installe avec uv.
- **L'extrait `latest`** : une cible mouvante, deux constructions du même code pourraient
  différer.
