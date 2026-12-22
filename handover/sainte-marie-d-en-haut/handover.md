# Handover: Monastère de Sainte-Marie-d'en-Haut (#298), 2026-12-21 ~22:30

Worktree: S/wt/monuments, branch feat/landmark-sainte-marie-d-en-haut, PUSHED at 4856775e (no PR yet).
tools/cache is a junction: never delete. No server/browser running. Port 8024. Every Chromium launch must
pass --mute-audio (shot.py already does). Extra worktree S/agent-monuments8/wt-before (detached origin/main,
for before shots): remove with `git worktree remove` when done (only that one).

## Done (all pushed)

- 5ed40073 wip (old), d13b2b6a feat (full landmark: doc comment with sources, mansion.js edit_js changes,
  mansions.convent settings + params.fr.json, south range 5 storeys, slate bell-cote walls, landmarks.json
  rebuilt: only the new mansions[4] record added, others identical, tests pytest + vitest conventRows),
  4856775e wip: spires of bell-cotes in their own slate mesh (+1 draw call) — NOT yet browser-checked
  (screenshot after-lantern.png was retaken at shutdown; look at it).
- Checks at d13b2b6a: npm run check 2367 tests pass; uv run poe check 284 pass, 98.15 %; pre-commit all pass.
  Re-run both after 4856775e (only mansion.js changed; tsc + prettier passed in hook).

## Measures (headless, 60 i/s cap; draw calls before -> after, same eyes, DEP=11:00)

- quai (-4205,-2240,25,98,-4; 25 m up, across the Isère): 235 -> 244
- air (-4150,-2130,120,129,38): 180 -> 189 (before spire mesh; retaken after, check output)
- chalemont (-4172,-2054,5,170,-8): 270 -> 278; triangles unchanged to the thousand.
- Shots: S/agent-monuments8/shots/before-_.png, after-_.png (quai, air, chalemont, lantern, lesdiguieres).

## Next steps

1. Look at shots/after-lantern.png (spire slate). Take before-lesdiguieres from wt-before
   (serve wt-before/tools/serve.py 8024 with plain `python`, not -I) and pixel-diff vs after-lesdiguieres
   (tower()/bayDrawing refactor must draw the same).
2. Squash 4856775e into the feat commit WITHOUT force push: `git reset --soft 5ed40073` and recommit
   with the feat message of d13b2b6a (message in `git log -1 d13b2b6a`), push (fast-forward is not possible
   then either — ask the coordinator; or just leave both commits, the PR is squash-merged).
3. Open PR `feat(landmarks): Monastère de Sainte-Marie-d'en-Haut` (Refs #298), body like #363; mention:
   sizes "estimated by eye" (no pixel measures), eaves 24.1/32.1 derivation in doc comment, walls 0.24 m from
   the carriageway near (-4251,-2042) (keep-out check passes; 0.4 m eaves overhang it, high up), dormers
   of the court not drawn, quai eye 25 m up. Wait for CI.
