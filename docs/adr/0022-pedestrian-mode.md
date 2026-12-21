# ADR 0022: The pedestrian, a kind of player that walks freely and rides the fleet

_[Français](0022-pedestrian-mode.fr.md)_ · Status: accepted · Date: 2026-12-21

## Context

The owner wants to play a passenger too (#205): walk in the city, wait at a stop, board a bus or a tram
of the timetable, ask for the stop and get off. The game only knows players that drive a vehicle
(`src/hd2d/player.js`, `Drive`), and the fleet buses and trams follow the timetable on their own
(`src/hd2d/fleet.js`). The decisions of the owner (2026-12-21) are in the last comments of #205.

## Decision

- The pedestrian is a new kind of player (`isWalker`): its `drive` is a `Walk` (`src/hd2d/walk.js`, pure)
  with the same shape as a vehicle (`x`, `y`, `h`, `v`, `center`, `point()`, `busZ`), so tile streaming,
  the minimap and the follow camera work unchanged; the vehicle-only steps of the game loop skip it.
- Steered as in an action game, in the third-person and the eye-level view alike: the mouse sets the
  heading (pointer lock), up and down walk forward and back along it, left and right strafe; the keys
  never turn. Gamepad: left stick moves, right stick looks (`walk.turnRate`).
- Free walking anywhere (sidewalks, squares, carriageway), not on the sidewalks of the road graph: a disc of
  `walk.radius` slides along injected obstacles (buildings through `FootprintIndex.hitWithin`, without the
  1 m tolerance of the bus test; water; vehicles), in steps no longer than its radius. Heights only through
  `Ground.surface(x, y, zRef)` with a `zRef` following the walker, like `busZ`, so it stays on a bridge
  deck or under it; a step higher than `walk.maxStep` or a drop deeper than `walk.maxDrop` stops it.
- Riding follows a service key "direction:departure", read again from the fleet every frame; the
  vehicle is never promoted to a player, and the walker is never given to the fleet as a player (buses
  would queue behind it).
- Values in `game.json` (`walk`), each added by the pull request that first uses it.

## Consequences

- No new data: walking works on every tile already built. Crossing roads is free; cars brake for the
  walker.
- Footprints within 3 m of a player's route never enter the building index (imprecise OSM outlines,
  #51): a walker would cross those buildings along the route until the pedestrian mode gives the
  walker its own index or rule.
- Landmarks stay crossable on foot until #324.

## Rejected alternatives

- Walking on the sidewalks of the road graph, like the crowd of `pedestrians.js`: no squares, no
  crossing anywhere, while the owner wants both (#205).
- Promoting the ridden bus to a player (taking it over as with `takeOver.js`): the fleet would stop
  driving it to its timetable, and the passenger would have to steer.
- A physics engine for the collisions: a dependency for a disc against a few point tests.
- Keyboard turning (left and right turn the walker): the owner wants mouse look with strafing.
