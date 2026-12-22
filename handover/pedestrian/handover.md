# Pedestrian agent handover (2026-12-21, before the 21:15 shutdown)

## Done

- PR 1 `feat(walk): eye-level view` = PR #364, branch `feat/walk-eye-level` (rebased on origin/main 53c197d6,
  one commit 0e912b47, pushed). Local `npm run check` (2352 tests) and `uv run poe check` (282 tests, pyright 0) green.
  CI: see `gh pr checks 364`.
- Measures (headless SwiftShader, line 17, third → eye): desktop 12→10 fps, 608→613 calls, 1003→1006 k tri;
  phone 10→10 fps, 515→523 calls, 736→737 k tri. Screenshots: eye_desktop_17_third.png, eye_desktop_17_eye.png,
  eye_phone_17_third.png, eye_phone_17_eye.png in this folder, from the pre-rebase run (20:24). CI of #364 green.
- OPEN POINT: the post-rebase re-run of shot_eye.py (20:48) wrote eye_desktop_17_third.png (20:50), then hung
  for 6+ minutes after pressing C on desktop (no output, killed at 20:56). Before the rebase the same step took
  about 1 min. Not diagnosed: re-run shot_eye.py on the rebased branch before #364 is merged; if it hangs again,
  find out whether C at eye level stalls the game (a #359-#363 interaction?) or only SwiftShader is slow.
- Note: the worktree .venv was half-installed after the first shutdown (pytest without py.typed → pyright
  errors); fixed with `uv sync --reinstall`.

## Next

- PR 2 `feat(gamepad): walk with the left stick, orbit the camera with the right` (not started): from origin/main
  (or on top of #364 if it is not merged: usePad touches the same lines). Files: src/common/gamepad.js
  (padWalk: x → turn, not strafe; L3 = button 10 `wipers` → run toggle while walking, reset when the stick rests;
  WALK_ONLY/SHARED sharing rules), src/hd2d/main.js usePad (right stick orbits camera around walker in third
  person, looks at eye level; riding unchanged), walk.speed 1.4 → 1.6 in game.json (doc/source) + params.fr.json,
  walkPadKeys in fr.json, requirements EN/FR, ADR 0022 amendment if needed, tests/js/gamepad.test.js.
- PR 3 `feat(walk): board any bus or tram, of any line`: first find the limits (playerLineFleet only the
  walker's line, rideFleets, key collisions, lines loaded near start), report cost before going far.

## Commands / ports

- Worktree: <scratchpad>/wt/pedestrian3
- Server: `uv run python tools/serve.py 8035` (stopped before shutdown).
- Shots: `uv run --no-project --with playwright python shot_eye.py` from this folder (headless).

## Update 2026-12-21 22:10

- #364: + commit 96b71368 (stop request may not share the camera pad button); CI green. C hang = headless SwiftShader GPU
  process ballooning (to 19 GB) on a 2nd CDP capture; game keeps running. Use one capture per browser session.
- PR #367 feat(gamepad) stacked on #364 (base feat/walk-eye-level), CI green. Shots gp_rest/gp_turned/gp_orbit.png.
- All browser launches need --mute-audio (owner).
- PR 3 (board any line): not started; see final report for limits.
