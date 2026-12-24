# Releases

Versions follow [SemVer](https://semver.org/), derived from the
[Conventional Commits](https://www.conventionalcommits.org/) merged on `main`: `fix` → patch,
`feat` → minor, `!` or `BREAKING CHANGE:` → major. Before 1.0.0, a breaking change only bumps the
minor version (`bump-minor-pre-major` in `release-please-config.json`); 1.0.0 is released on purpose.

To release a chosen version, merge a commit whose body has a `Release-As: x.y.z` footer (the squash
message of a PR keeps the messages of its commits): the next release PR then proposes that version.
The first release, 0.2.0, was set this way.

## How it works

1. Every push on `main` runs the `Release` workflow (`.github/workflows/release-please.yml`).
2. [release-please](https://github.com/googleapis/release-please) opens or updates a release PR,
   `chore(main): release x.y.z`: it bumps `package.json`, `package-lock.json` and
   `.release-please-manifest.json`, and writes the new entries of `CHANGELOG.md`.
3. Merging that PR (squash, like any PR) tags `vx.y.z` and publishes the GitHub release with its
   notes.

The configuration is in `release-please-config.json` (release type `node`, one package at the root);
the manifest holds the current version, 0.1.0 at the start. `changelog-sections` lists every commit
type, so that every merged change, docs, tests and CI included, appears in `CHANGELOG.md`.

The workflow writes with the token of a dedicated GitHub App, never with `GITHUB_TOKEN` (pull requests
it opens would not run CI) nor with the owner's account. Without the App setup (its id and private
key), the workflow fails with a message pointing here.

## News of a release

The loading screen of the game shows the news of the current version, one line at a time, a long line
longer than a short one, until one loading has gone to its end with it (then only `vx.y.z` in a corner). The menu links to the GitHub
release notes of that version ("Tout le détail"). The texts live in the language files,
`src/i18n/<lang>.json`, group `news`: `version`, the list of highlights `items` and the summary line
`also`, shown last.

**Rule for the card**: 4 lines at most besides the summary, never a verbatim copy of the changelog.
Each line has at most 60 characters: a phone held flat shows it on a single line and cuts the rest (a
test checks it).

- 2 to 4 **highlights**: what a player sees, hears or does differently, one plain sentence about the
  effect (never a commit title).
- Then one **summary line** "Et aussi : …" that groups the rest: performance becomes "plus fluide" or
  "chargement plus rapide", data and rendering fixes are counted and grouped (for example "6
  corrections de la carte et des ponts").
- Docs, tests, CI and internal work never appear on the card; they stay in `CHANGELOG.md`.

**Release checklist step**: from the release PR (its changelog lists what is in the version), merge
before it a PR that sets `news.version` to the version the release PR proposes and rewrites
`news.items` and `news.also` following this rule, in every language file. Do not push to the
release-please branch: it is rewritten at each push on `main`. A test fails while `news.version` is
older than `package.json`, so a release PR whose news were forgotten stays red.

## One-time setup (owner)

1. Create a GitHub App (Settings → Developer settings → GitHub Apps → New GitHub App), for example
   `bus17-release-bot`: no webhook, repository permissions **Contents: read and write** and
   **Pull requests: read and write**, installable only on this account.
2. Generate a private key for it, then install the App on this repository only.
3. In Settings → Secrets and variables → Actions, add the repository **variable** `RELEASE_APP_ID`
   (the App ID shown on the App page; an id is not secret) and the repository **secret**
   `RELEASE_APP_PRIVATE_KEY` (the whole `.pem` file).
4. Create the two labels release-please uses to follow its PRs: `autorelease: pending` and
   `autorelease: tagged`.
5. If `main` protection limits who may push, allow the App (release-please pushes its branch
   `release-please--branches--main` and opens the PR from it; the merge itself goes through the
   usual PR checks).

## Checking a release

- The release PR runs the CI checks like any PR (it is opened by the App).
- After merging it: the tag `vx.y.z` exists, the GitHub release is published, and `CHANGELOG.md` on
  `main` has the new section.
