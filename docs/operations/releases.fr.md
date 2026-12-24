# Versions publiées

Les versions suivent [SemVer](https://semver.org/lang/fr/), déduit des
[Conventional Commits](https://www.conventionalcommits.org/fr/) fusionnés sur `main` : `fix` →
correctif, `feat` → mineure, `!` ou `BREAKING CHANGE:` → majeure. Avant 1.0.0, un changement cassant
ne monte que la version mineure (`bump-minor-pre-major` dans `release-please-config.json`) ; la 1.0.0
se publie volontairement.

Pour publier une version choisie, fusionner un commit dont le corps porte une ligne
`Release-As: x.y.z` (le message squash d'une PR garde les messages de ses commits) : la PR de version
suivante propose alors cette version. La première version, 0.2.0, a été fixée ainsi.

## Fonctionnement

1. Chaque push sur `main` lance le workflow `Release` (`.github/workflows/release-please.yml`).
2. [release-please](https://github.com/googleapis/release-please) ouvre ou met à jour une PR de
   version, `chore(main): release x.y.z` : elle monte `package.json`, `package-lock.json` et
   `.release-please-manifest.json`, et écrit les nouvelles entrées de `CHANGELOG.md`.
3. Fusionner cette PR (en squash, comme toute PR) pose le tag `vx.y.z` et publie la release GitHub
   avec ses notes.

La configuration est dans `release-please-config.json` (type `node`, un seul paquet à la racine) ; le
manifeste garde la version courante, 0.1.0 au départ. `changelog-sections` liste tous les types de
commit, pour que chaque changement fusionné, documentation, tests et CI compris, figure dans `CHANGELOG.md`.

Le workflow écrit avec le jeton d'une GitHub App dédiée, jamais avec `GITHUB_TOKEN` (les PR qu'il
ouvrirait ne lanceraient pas la CI) ni avec le compte du propriétaire. Sans la configuration de l'App
(son identifiant et sa clé privée), le workflow échoue avec un message qui renvoie ici.

## Nouveautés d'une version

L'écran de chargement du jeu montre les nouveautés de la version courante, une ligne à la fois,
une longue ligne plus longtemps qu'une courte, jusqu'à ce qu'un chargement soit allé au bout avec elle (ensuite seulement `vx.y.z` dans un coin). Le
menu renvoie aux notes de la release GitHub de cette version (« Tout le détail »). Les textes sont
dans les fichiers de langue, `src/i18n/<lang>.json`, groupe `news` : `version`, la liste des points
forts `items` et la ligne de résumé `also`, montrée en dernier.

**Règle de la carte** : 4 lignes au plus en plus du résumé, jamais une copie du changelog.
Chaque ligne a au plus 60 caractères : un téléphone tenu à plat la montre sur une seule ligne et coupe
le reste (un test le vérifie).

- 2 à 4 **points forts** : ce qu'un joueur voit, entend ou fait autrement, une phrase simple sur
  l'effet (jamais un titre de commit).
- Puis une **ligne de résumé** « Et aussi : … » qui regroupe le reste : les performances deviennent
  « plus fluide » ou « chargement plus rapide », les corrections de données et de rendu sont comptées
  et regroupées (par exemple « 6 corrections de la carte et des ponts »).
- La documentation, les tests, la CI et le travail interne n'apparaissent jamais sur la carte ; ils
  restent dans `CHANGELOG.md`.

**Étape de la liste de publication** : d'après la PR de version (son changelog liste ce que contient
la version), fusionner avant elle une PR qui met dans `news.version` la version proposée par la PR de
version et réécrit `news.items` et `news.also` selon cette règle, dans chaque fichier de langue. Ne
pas pousser sur la branche de release-please : elle est réécrite à chaque push sur `main`. Un test
échoue tant que `news.version` est plus ancienne que `package.json` : une PR de version dont les
nouveautés ont été oubliées reste rouge.

## Mise en place, une fois (propriétaire)

1. Créer une GitHub App (Settings → Developer settings → GitHub Apps → New GitHub App), par exemple
   `bus17-release-bot` : sans webhook, permissions de dépôt **Contents : read and write** et
   **Pull requests : read and write**, installable seulement sur ce compte.
2. Lui générer une clé privée, puis installer l'App sur ce seul dépôt.
3. Dans Settings → Secrets and variables → Actions, ajouter la **variable** de dépôt `RELEASE_APP_ID`
   (l'App ID affiché sur la page de l'App ; un identifiant n'est pas secret) et le **secret** de dépôt
   `RELEASE_APP_PRIVATE_KEY` (tout le fichier `.pem`).
4. Créer les deux labels que release-please utilise pour suivre ses PR : `autorelease: pending` et
   `autorelease: tagged`.
5. Si la protection de `main` limite qui peut pousser, autoriser l'App (release-please pousse sa
   branche `release-please--branches--main` et ouvre la PR depuis elle ; la fusion passe par les
   contrôles habituels des PR).

## Vérifier une version

- La PR de version passe les contrôles de la CI comme toute PR (elle est ouverte par l'App).
- Après sa fusion : le tag `vx.y.z` existe, la release GitHub est publiée et `CHANGELOG.md` sur `main`
  a la nouvelle section.
