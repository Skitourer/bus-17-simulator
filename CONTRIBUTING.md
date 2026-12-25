# Contributing

- Open an issue first: clear title, what you expect, how to check it.
- Work on a short branch named `<type>/<short-description>` (e.g. `feat/cabin-view`).
- Commits and PR titles follow [Conventional Commits](https://www.conventionalcommits.org/)
  (`feat`, `fix`, `docs`, `refactor`, `test`, `perf`, `ci`, `build`, `chore`).
- The PR title becomes the squash commit, and release-please derives the next version and the
  CHANGELOG from it ([releases](docs/operations/releases.md)): `fix` → patch, `feat` → minor.
- One PR = one topic. It references its issue (`Closes #12`) and says why, what was
  checked, and what a human must test in the browser.
- Code, comments and commits in English. Docs in English with a French mirror
  (`page.md` / `page.fr.md`).
- Never commit secrets, `.env` files, personal data or downloaded caches.
- Before pushing, run the same checks as CI: `npm run check` and `uv run poe check`
  (setup in the [README](README.md#development)); the pre-commit hooks run them on the
  changed files.
- CI also compares pictures and the frame time of the game (README, "Browser tests"). When the look changes
  on purpose, run `npm run test:visual:update` and commit the new pictures you checked.

Coding agents: see [AGENTS.md](AGENTS.md).
