# Handover: tram B bridge ends (2026-12-21, after the 2nd session; PC shutdown)

## State

- Worktree `.../scratchpad/wt/lineB`, branch `fix/tram-bridge-ends` at origin/main 53c197d6. The code change is
  STAGED, NOT committed: the pre-commit pyright hook failed on every tests/python file with "Stub file not found
  for pytest" (a problem with the worktree's environment, not the change; `uv run pyright tools/trackbed.py tools/build_streets.py` = 0
  errors). Copy of the diff: `agent-lineB/wip-bridge-ends.patch` (`git apply` it if the worktree is lost).
- data/ reverted to HEAD (the rebuild was stopped at ~70 % of the tiles). Nothing running. The tools/cache junction
  still exists in the worktree (remove only the junction, never recursively).
- Scratch browser scripts now pass `--mute-audio` (shots.py, probe.py). For the patrol use the muted wrapper:
  `uv run --with playwright python <S>/agent-lineB/patrol_muted.py tools/patrol_tour.py --line B --headless --port 8042`.

## Change (tools/trackbed.py, tools/build_streets.py, tests/python/test_trackbed.py; 20 trackbed tests pass)

- Spot 2 (Isère, deck 10000005->10000342): `raised_deck_ends` raises a tram deck end to at least
  road_z - 8 % x d for every road crossed at grade within TIE_LENGTH by a track leaving it (all tracks at one
  deck end alike); returns `untied` reach, and track_profiles fades the road ties to 0 inside that reach
  (`untied_share`) so the bed meets the deck end. prepare_world now builds surface/near_tracks before the deck
  profiles (needed there). Harness result: deck end 212.83 -> 213.73, bed ends = 213.73, bed at the quay
  crossing within 0.2 m of the road.
- Spot 1 (Gières, road bridges 8803->5608 and 430->8804): `end_decks` = road-bridge deck parts within
  DECK_END_TIE (25 m) of an end that meets a ground road; a level-0 track crossing them is tied to the deck
  height (if within TIE_CROSSING_STEP). Harness: beds 195/310/311 rise to 217.1-217.5 under the decks. No edge
  split (traffic.js reads the bridge flags of roads.json, so a split would desync the cars).
- Other places that the harness shows moving (>1 cm): deck ends (-6105,-2712) +0.22, (-4903,-6768) +0.37,
  (-4754,-2333) +0.79 (same defect pattern), beds near (-5159,-2751) +0.23 (a road deck end, the place where the earlier
  attempt broke): check them in the audit.

## Next steps

1. Fix or explain the pyright stub hook (compare with the main checkout: `uv sync`; the CI is the reference), then commit
   (`fix(trams): line B rolls level over the bridge ends`), trailer only Co-Authored-By.
2. `uv run poe build-data --from streets` (about 20 min, nothing else heavy alongside), `git status data/`: only tiles near
   the places above should change.
3. `uv run poe audit` vs `audit_base.txt` (baseline: track_tilt 52, low_clearance 3, deck_end 11, deck_narrow 154,
   steep_road 1120, no track_grade). Compare by place; watch (-5170,-2765), (-36,-3270), (-3045,-1378).
4. replica.py `. B 0` and the other B routes (baseline 6 samples over limits on route 0); muted patrol on line B; shots.py
   for both spots (before shots: before-gieres.png, before-isere.png).
5. npm run check, uv run poe check, PR, CI.

- Fast iteration without a rebuild: `harness.py <wt> B <tag>` (stageA.pkl already built; base.pkl = origin/main;
  SHOW=<bed ids> prints bed vs road samples).
