# Pedestrian mode (#205) — shared brief for the PR agents

Owner validated the plan on 2026-12-21. Decisions are in the last comment of issue #205 (`gh issue view 205 --comments`); the French plan is in
<scratchpad>/plan-mode-pieton.md. Binding decisions:

1. Start: line, direction, departure from the current menu; appear on the sidewalk of the first stop `gameplay.serviceLeadTime` before the departure (`?stop=` already picks another stop).
2. Walking anywhere (sidewalks, squares, crossings, carriageway), no penalty; cars brake for the pedestrian.
3. Hit by a bus/tram: pushed out of its outline + warning message; no game over.
4. On board: camera behind the vehicle first; seated view later.
5. Fleet buses keep stopping at every stop (timetable); the stop request only lets you get off.
6. A bus/tram at a stop waits for a pedestrian within door reach, at most `walk.holdTime` = 20 s, then catches up its timetable.
7. Keyboard: up/down forward/back, **left/right strafe**, turning with the mouse. Gamepad: left stick moves relative to the camera, right stick looks. Phone: virtual stick on the left, big action button on the right, swipe on the right to look.
8. Eye-level view: **pointer lock** (mouse captured as in a first-person game, Esc releases). Third-person view: mouse drag as today (#174), plus pointer lock optional? — keep drag in third person.
9. First version: free walk, no score.
10. French texts only (`src/i18n/fr.json`); the game will be translated later.
11. Solo only in the first version.
12. Landmarks crossable on foot until #324.

## Architecture (from the plan, file references checked by the planner)

- The pedestrian is a new kind of player: `Player` (`src/hd2d/player.js`) gets `isWalker`; its `drive` is a `Walk` object exposing `center`, `h`, `v`, `point()`, `busZ`, so tile streaming, minimap and the follow camera work unchanged. Vehicle-only functions in `main.js` are skipped for walkers (keep an explicit list in the PR): `drivePlayer`, `busRules`/`tramRules`, `followService`, `startService`, `addVehicle`, `placeVehicle`, `crowd.update`, `buildSynoptic`, `playerHud`, `hearVehicles` (own engine), `greetPlayers`, `finishService`/`showReport`, `patrolSense`. New logic goes in new modules (`main.js` is 3 500+ lines).
- URL flag `mode=walk` (`readParams`, `seatsParam`/`gameQuery` in `src/common/seats.js`); not `bus=walk`. Line and direction still drive `tilesNear`. `playerLineFleet` must simulate all directions of the pedestrian's line.
- `src/hd2d/walk.js` (pure): speed 1.4 m/s, run 3 m/s (Shift), short acceleration; disc of radius `walk.radius` ≈ 0.3 m with sliding along obstacles: buildings (needs a pedestrian test, e.g. `hitWithin(x, y, margin)` in the building index — `world.index.hit` tolerates 1 m), water (`hf.waterBlocks`), vehicles (`fleet.hit`, `tramAt`, `traffic.hit`, `otherPlayerAt`). Heights only through `hf.surface(x, y, zRef)` with a `zRef` following the walker (bridge or ground under it) like `busZ`; a step higher than `walk.maxStep` blocks, a drop up to `walk.maxDrop` is allowed. "Replace" (R) puts a stuck walker back on the nearest sidewalk.
- Never pass the walker as a `FleetPlayer` to `fleet.update`/`trams.update` (buses would queue behind it). Add its disc to the car obstacles in `traffic.update(..., [...busDiscs, ...walkers.obstacles(), walker])`.
- Sprite: a reserved slot in `walkerSprites` (BillboardPool, `peopleAtlas`), fixed look; hidden in eye-level view and while riding.
- `src/hd2d/ride.js` (pure): states walking → waiting → boarding → on board → stop requested → alighting; forced alighting when the service key disappears after the last stop. The ride keeps the service key "direction:departure" and re-reads `fleet.running.get(key)` each frame (`Fleet.update` recreates objects every step). `boardable(vehicles, pos, reach)` (bus front door from `s`; tram doors along the modules, platform side — `side` in `tramStopsOf`), `onBoardPose`, `nextStopOf(direction, s)`, `alightPoint(vehicle, side, free)`. Pure addition in `fleet.js`: `hold(key, until)`.
- `src/hd2d/stopDepartures.js` (pure): groups the stops of all simulated directions (bus and tram) by name and position; `nextDepartures(direction, stop, now, n)` = departure + the stop's `t`, from `departuresOf`; after-midnight times and the service day (`timetableDay`).
- `src/hd2d/walkView.js` (cameras: third person from `followCamera` with its own settings; eye level with `OrbitCamera`/`lookTarget` + pointer lock; riding = `followCamera` on the vehicle), `src/hd2d/walkHud.js` (action prompt, departures board, passenger SAE with the stop strip — reuse `data-hud="sae"`, `saeStop`, `trStops`). Sounds: `SoundPlayer.say`, `bell()`, `announcesDirection`; own engine muted while walking.
- Touch: `src/common/touch.js` (pure) gains `stickFromSlide(dx, dy)` (`Finger` gets `dy`) and a "walk" layout in `touchLayout`; `src/hd2d/touchControls.js` tracks the fingers; amend ADR 0021.
- Settings: group `walk` in `src/settings/game.json` (speed, runSpeed, turnRate, radius, maxStep, maxDrop, eyeHeight 1.6 m, stopReach, doorReach, holdTime, alightOffset, departuresShown → actually `S.departures.shown` (PR #335)) and `walk.camera` (distance, height, pitch, followTime, firstPersonFov); `touch.stick*`. Each value: unit, range, source, and its French description in `src/i18n/params.fr.json`.
- Each new pure module added to `coverage.include` in `vitest.config.js` (80 % floor).
- Docs: ADR 0022 (EN + FR) in PR 1; `docs/requirements.md` + `.fr.md`; help screen (`showHelp`).
- Screenshots: the owner follows from a phone without localhost access — put before/after and feature screenshots in your scratch folder and list them in the report.

## PR split

In parallel now (none touches `main.js`): PR 1 ADR 0022 + walking core · PR 2 ride state machine + `Fleet.hold` · PR 3 next departures · PR 4 touch walking stick.
Later (one agent after merges): PR 5 pedestrian mode walking (menu, `mode=walk`, `isWalker`, spawn, third person, sprite, collisions, keyboard/gamepad/touch, cars brake, map, help, replace; patrol tour of line 17 must give the same summary as before) · PR 6 departures board · PR 7 riding as a passenger · PR 8 eye-level view · PR 9 seated view.

## Owner's addition (2026-12-21)

On board a bus, the passenger presses a "stop requested" button: a **dedicated key** (not only the context action), e.g. `B` on the keyboard (check `src/common/keys` / the help screen for a free key and document it), a gamepad button, and a visible "Arrêt demandé" button on the phone layout while riding; it rings the bell and lights the request lamp of the SAE, and can be pressed once per stop (pressing again does nothing until the stop is served).

## Owner's clarification on controls (2026-12-21) — overrides item 8 above

In BOTH views (third person and eye level) the pedestrian is steered as in a usual action game: the **mouse sets the heading** (mouse look; pointer lock in both views, Esc releases, a click re-captures), up/down arrows (and Z/S, W/S) walk forward/back along that heading, left/right arrows (Q/D, A/D) strafe. In third person the camera stays behind the pedestrian and turns with the mouse. Gamepad: left stick move/strafe, right stick look. Phone: left stick move/strafe, swipe on the right to look.

- PR #335 merged: `stopDepartures.js` (`stopGroups`, `nextDepartures`, `DepartureDirection` type to map bus and tram directions onto; one group per pole or platform edge, two on an island platform), settings `departures.shown/horizon/groupGap`.
- PR #336 merged: `stickFromSlide` → {forward, strafe}; separate `walkLayout(width, height, p, {top})` (stick, look zone, action, view, stopRequest button); PR 5 must add the markup in #touch and make `TouchControls.place()` use `walkLayout` when walking.
- PR #338 merged: `src/hd2d/ride.js` (`Ride#update(now, {pos, action, request}, fleets, free)`, `boardable(fleets, pos, reach, tolerance)`, `nextStopOf`, `stopAt`, `onBoardPose(fleets, {fleet, key})`, `alightPoint(rideFleet, vehicle, side, free, params)`, `doorPlaces`; a `RideFleet` is `{kind, directions: [{track, lane, sides?}], doors, halfWidth, fleet}`; bus `doors: [0]`, tram `doors: TRAM_DOORS`, `sides` from `tramStopsOf(...).side`; keys collide between bus and tram fleets, keep the fleet index with the key) and `Fleet.hold(key, until)` (trams are a Fleet too). Settings in the **`ride`** group (doorReach, holdTime, boardTime, alightTime, alightOffset, alightTries, stopTolerance) — NOT under `walk`.
- PR #337 merged: ADR 0022, `src/hd2d/walk.js` (`Walk`: x, y, h, v, center, point(f, r), busZ, place, look(delta) for the mouse, turn(amount, dt) for the right stick, update({up, down, left, right, run}, dt, surface, blocked), replace(candidates, surface, blocked), nearestFree), `FootprintIndex.hitWithin(x, y, margin)` in world.js. Only 7 `walk` settings exist (speed, runSpeed, acceleration, turnRate, radius, maxStep, maxDrop): `tests/js/settings.test.js` refuses settings no code reads, so each later PR adds the keys it uses (camera, eyeHeight, stopReach…); draft values and French texts in <scratchpad>/agent-walk/add_settings.py.
- Caveats for PR 5: footprints within 3 m of a player's route are kept out of the building index, so the walker needs its own rule there; height tested at the disc centre only; compose `blocked` from `index.hitWithin(x, y, radius)`, `hf.waterBlocks`, `fleet.hit`, `tramAt`, `traffic.hit`, `otherPlayerAt`.
- PR #342 merged: the pedestrian mode, walking (isWalker, stepWalker in update(), walkView.js, walkRules.js, mouseLook.js, padWalk, Walkways#sidewalkSpots, walk touch stick; ADR 0022 amended: solo walker → every footprint blocks; push-out by vehicles; Esc keeps pause/menu; start `walk.startBehind` before the stop). Released in 0.7.0.
- PR #346 merged (departures board, walkHud.js, groupAt, walk.stopReach), PR #350 merged (riding: B / pad X / touch stopRequest, ride.railClearance/cameraBehind/cameraHeight; owner: keep the "Monter" prompt after getting off). Released next.
- Owner, 2026-12-21 (gamepad, walking): the LEFT stick moves the walker forward/back and turns it on itself (x = turn, not strafe); the RIGHT stick orbits the camera around the walker, like a third-person GTA-style game (it no longer turns the walker). Keyboard/mouse unchanged.
- Owner, 2026-12-21: choose any start stop on foot. Design (coordinator): walk mode menu gets an "Arrêt de départ" native select (route order, kept per line/direction), and the time list becomes the passing times at that stop; menu passes ?stop=. Agent: walkstart (menu only).
- Owner, 2026-12-21 (keyboard, walking): the LEFT/RIGHT arrows (and their Q/D equivalents, same action) turn the walker on itself instead of strafing; the mouse still turns the view/walker as now. Same spirit as the gamepad change (left stick x = turn).
- Owner, 2026-12-21, CANCELS the keyboard line above: LEFT/RIGHT arrows and Q/D keep side-stepping (strafe), as now — the mouse steers the walker. The touch stick also stays as now. The GAMEPAD change stays (left stick x turns, right stick orbits the camera).
- Owner, 2026-12-21: the pedestrian mode is FREE: you start at a stop of a chosen line, but you can board ANY bus or tram that passes, anywhere on the map (any line), ride it, get off, board another. Departures boards, ride SAE, announcements, stop request follow the ridden vehicle's line. Coordinator: next PR of the pedestrian agent, after the gamepad one.
- Owner, 2026-12-21: walker a little faster (walk.speed 1.4 → 1.6 m/s, coordinator's choice; runSpeed 3 stays) and a handy RUN button on the gamepad (coordinator: pressing the left stick, L3 = button 10 — but 10 is wipers when driving; walking mode has no wipers so reuse it; or hold-to-run on a free button; agent checks free buttons). Into the gamepad PR.
