# Common rules for every PR agent (bus-17-simulator)

Repository: GitHub `Skitourer/bus-17-simulator`, personal project. Browser bus/tram driving game on the real
Grenoble network: plain JavaScript ES modules (no build, Three.js vendored), Python data tools in `tools/`
that write `data/grenoble/`. Read `AGENTS.md` at the root of your worktree first: it is binding. Key points:

- Work ONLY inside your own worktree (absolute path given in your task). Never touch the main checkout
  `<repo>` (the user's), nor another agent's worktree.
- First setup in the worktree: `npm ci` and `uv sync`. Do not install or add any new dependency
  (package.json, pyproject.toml): if you think you need one, stop and report.
- Code, comments, docstrings, commits, PR texts: English. Every tunable value only in
  `src/settings/game.json` (documented: value, unit, doc, min, max; ADR 0004), in its own group or key block.
  UI texts only in `src/i18n/<lang>.json` (French is the reference; every language gets the same keys).
  No absolute local paths (`C:\Users\...`) in committed files. No dead code. Comments explain why.
- Pure logic in its own module with Vitest tests (`tests/js/`), Python logic with pytest (`tests/python/`).
  Bug fix: first a failing test that reproduces it when it can be expressed as one.
- Checks before pushing (the same as CI): `npm run check` and `uv run poe check`. Report real results.
- Browser check: start your own static server `uv run python tools/serve.py <your port>` in the background
  (port given in your task; 8017 is the user's, never use it), remember its PID and stop only that PID at the
  end. Screenshots with headless Chromium through Python Playwright, from a script you write in your
  scratch folder (outside the repo): `uv run --no-project --with playwright python <script>`. The game page
  is `http://localhost:<port>/hd2d.html` (look at `src/hd2d/main.js` and `src/hd2d/debug.js` for URL
  parameters: line, route, dep, debug, camera position / teleport). Keep screenshots in your scratch folder.
- Git: branch already created and checked out in your worktree. Conventional Commits. Every commit message
  ends with these two lines (after a blank line):
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
- You are authorised to push your branch and open the PR (`gh pr create`). Do NOT merge it: a separate
  merge agent does. PR title = Conventional Commit (it becomes the squash message). PR body sections:
  `## Why` (with `Closes #N` when there is an issue), `## What changes`, `## What was checked` (commands and
  real results, counts before/after), `## What a human must test`. The body ends with:

  🤖 Generated with [Claude Code](https://claude.com/claude-code)

- After opening the PR, wait for CI with `gh pr checks <n> --watch`. If red, fix and push (at most two
  attempts), then report.
- Structural choice (new data format, architecture) → an ADR in `docs/adr/` (English + French mirror),
  and say so in your report: such a PR waits for the owner.
- Docs: bilingual (`page.md` English, `page.fr.md` mirror) updated in the same PR when what they describe
  changes.
- Do not write to `SUIVI.md` (the coordinator does). Do not create issues or labels.
- Final report (your last message), short, in English: PR URL and number, CI state, what changed in one or
  two lines, counts measured, the "what a human must test" lines, anything blocked or needing the owner.
- Never use `git stash`: the stash list is shared by every worktree of the repository. For before/after shots, use a separate worktree or `git show origin/main:<file>`.
- Browser checks run HEADLESS only (Playwright default, never headless=False): no visible browser window may open on the owner's screen.
- Every Chromium launch passes `args=["--mute-audio"]` (owner, 2026-12-21: the game sound must never play on the owner's speakers).
