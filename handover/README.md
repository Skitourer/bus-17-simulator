# Session handover, 2026-12-22

Working notes to resume the development on another computer. **Never merge this branch**: delete it once
everything below is taken over. The notes were written for a temporary folder of the first computer, shown here
as `<scratchpad>` (`<repo>` is the main checkout); replace these placeholders before running a script.

The scripts are throwaway ones, archived with a `.txt` suffix because they do not follow the repository's lint
rules: remove the suffix and run them from outside the repository.

## Resume

```bash
git clone https://github.com/Skitourer/bus-17-simulator.git
cd bus-17-simulator
git config user.name "Skitourer"
git config user.email "149181038+Skitourer@users.noreply.github.com"
npm ci
uv sync
uv run pre-commit install
git show origin/docs/session-handover:handover/SUIVI.md > SUIVI.md
echo SUIVI.md >> .git/info/exclude
```

`tools/cache/` (1.1 GB of OSM, GTFS and IGN downloads) is not saved: the first data build downloads it again.

## State

`main` is at 76135ee0. #364 (eye-level view), #365 (buses off the tram tracks), #366 and #367 (gamepad on foot)
are merged; where an older note says they are waiting, it is out of date. Release PR #345 (0.8.0) is open.

| Work                                        | Branch                                 | State                                                                                                                               | Notes                          |
| ------------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| Tram B, bridge ends                         | `fix/tram-bridge-ends`                 | code and tests committed (1eaad20d); left: rebase, rebuild the data from `streets`, audit, patrol of line B, screenshots, PR        | `line-b-bridge-ends/`          |
| Monastère de Sainte-Marie-d'en-Haut (#298)  | `feat/landmark-sainte-marie-d-en-haut` | pushed (4856775e); left: look at the bell-cote spires, compare the Hôtel de Lesdiguières before and after, run the checks again, PR | `sainte-marie-d-en-haut/`      |
| Cars stopped on the tracks at the lane ends | none yet (start from `main`)           | four causes found, no code; `zz_soak.test.js` goes to `tests/js/` to measure, never committed there                                 | `car-lane-ends/`               |
| On foot: board any bus or tram, of any line | none yet                               | not started                                                                                                                         | `pedestrian/`, `briefs/`       |
| Ride: acceleration, sound, interior view    | none yet                               | not started                                                                                                                         | `briefs/brief-ride-realism.md` |

Then: release 0.8.0 (#345) with its news card, once any bus or tram can be boarded on foot.

`SUIVI.md` is the owner's tracking file (French): issues, human tests to do, decisions.
