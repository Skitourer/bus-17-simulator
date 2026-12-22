# Handover: fix/fleet-clear-tram-tracks (PR #365)

Done

- Rebased on origin/main (#362, #363) cleanly; npm run check (2358 tests) and uv run poe check (282 tests) green.
- Branch pushed, PR #365 opened "fix(fleet): buses never wait on the tram tracks". Not merged.
- Car leftover case 1 (car already on the tracks when the light turns red drives on) is done in the branch (clearsTracks).
- Car leftover case 2 (do not commit when a tram is about to cross ahead) NOT done.

Numbers (line 17 route 0, autopilot, fast 4, ~1440 game s): before.out / after.out

- stopped fleet bus on crossing (not dwelling): 126 samples -> 0; places 8 -> 0
- frame median/p95 13.3/13.4 ms both; zones 152, 81 ms at load; tightStops none
- stopped cars on crossings: 0 -> 13 samples of 357 (mean 0.04): open question, after3 run (measure.py prints car_places) meant to diagnose.

In progress / next step

- after3.out (rerun after rebase with car_places) -- see if finished; inspect car_places for the 13 car samples.
- gh pr checks 365 --watch
- Command: uv run --no-project --with playwright python measure.py 8043 17 0 6 <label> <worktree>/data/grenoble/tracks.json
- Server: uv run python tools/serve.py 8043 from the worktree (stopped at handover).

Update 20:55

- CI on PR #365: all green. Server 8043 stopped. Worktree clean, branch pushed.
- after3.out (after rebase): bus samples on crossing 0; stopped cars on crossings 9/356 samples, 3 cars:
  car 514 lane 21243 (s 36.8 of 41.1, zone 31.3-39.7, at -3793,-2174): waits at the lane end, the tracks lie
  right before the junction line, no room to clear inside the lane; car 513 lane 41819 (s 9.3, zone 9.6-17);
  car 641 lane 6402 (s 1.2, zone 0-2.4, at -3889,-2722): stopped just after entering a lane whose tracks
  start at 0 (the hold does not look across the lane boundary). Car-side edge cases of #361, not caused here.
- Next: decide whether to fix these car cases (look ahead into the next lane's zones) in a separate PR.

Update 22:15 (resumed session, stopped for PC shutdown)
Task 1, PR #365: READY TO MERGE. Up to date with origin/main (53c197d6), mergeable CLEAN, all 7 CI checks green.

- Seeded runs, muted, measure2/measure3.py (arg 8 = seed; the traffic Math.random is replaced by a seeded one),
  line 17 route 0, PR on 8043 and base (has #361, not #365) on 8063 at the same time:
  stopped cars on crossings: PR 0/208, 0/287, 0/281 samples; base 0/207, 4/286 (car 583 at the red light of lane 34020, spawned
  on the tracks), 0/295. Stopped fleet buses on crossings, not dwelling: PR 0/0/0; base 73/103/91.
  So the base already has car stops on crossings; #365 does not add any (its only car change, clearsTracks, removes stops).
- Screenshot: shot.py runs but is not usable yet. First try black (5:30 departure = night); now departures >= 11:00.
  The bus waits 25 m before the tracks (all lights red). Not finished: no usable screenshot.
  Task 2, branch fix/traffic-clear-tracks-lane-ends (worktree S/wt/laneends, from origin/main): NO CODE YET, nothing committed.
- Node soak harness (fast, no browser, real data): S/agent-fleettracks/scratch-tests/zz_soak.test.js; copy it to tests/js/ to run,
  env SOAK_SEEDS, SOAK_SECONDS, SOAK_WATCH (lanes whose history is logged), SOAK_OUT; stats with soakstat.py.
  On main, 30 seeds x 3 places x 2000 s: 140 vehicles stopped on tracks, 52 for >= 3 s, 32 of them spawned on the tracks.
- Diagnosis:
  (a) 21243, too fast: the junction request is asked 12 m (junctionApproach) before the tracks. At 14 m/s that is too late
  to stop, so the car runs onto the tracks and waits at the line. Fix: in junctionReach use max(junctionApproach,
  v^2/(2*braking)) when tracksBeforeJunction >= 0.
  (b) 21243 then 34020, the most common case: the car holds the reservation and crosses the 21243 tracks. Once its front
  is past the zone end, zonesAhead drops the zone its rear is still on and sees the 34020 zone (2.3 m into the next lane)
  as a new stretch. It holds there (red / junction 24823) with its rear on the first tracks, and releases the junction.
  Fix: zonesAhead also lists the stretches under the body (own lane end > rear, and the previous lane when the rear is
  still in it), so the two merge (start < 0, already entered). Relies on #365 clearsTracks to then clear at the red.
  (c) 6402: the car follows a slow leader through the tracks of 60032/6401 + 6402. The leader then stops behind a queue
  (red light in 33181) that the follower cannot see. Fix idea: in leader(), cap the leader speed used by
  holdBeforeTracks with sqrt(2*maxBraking*leader.free), where free is the leader's own last free gap
  (new optional field). Keeps holdBeforeTracks unchanged, which fleet.js in #365 also calls.
  (d) spawn: skip spawn spots where the body, plus the braking distance ahead, overlaps a stretch of the lane.
  Car 513 (lane 41819, stop mid-lane) is the "tram about to cross" case and is out of scope.
- Next: failing tests in tests/js/trackCrossings.test.js (fast car + junction held, a car committed across 2 close stretches,
  spawn), fix, soak before/after, one measure.py pair, a throwaway merge with #365 to test, checks, PR.
  PR 2 edits traffic.js like #365 does: merge #365 first, then rebase PR 2.
- All Chromium launches pass --mute-audio (measure*.py, shot.py). Servers 8043/8063 stopped; no browser left running.
