# ADR 0022: The pedestrian, a kind of player that walks freely and rides the fleet

_[Français](0022-pedestrian-mode.fr.md)_ · Status: accepted · Date: 2026-12-21 · Amended: 2026-12-21 (the walking pull request: collisions, the mouse, the start; the start stop), 2026-12-23 (any line; walking on board), 2026-12-27 (the animated sprite)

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
  never turn. Gamepad, as in a third-person action game (owner, 2026-12-21): the left stick walks forward
  and back and turns the walker on itself, its press runs until the stick rests; the right stick turns the
  camera around the walker (at eye level, it turns the walker) (`walk.turnRate`).
- Free walking anywhere (sidewalks, squares, carriageway), not on the sidewalks of the road graph: a disc of
  `walk.radius` slides along injected obstacles (buildings through `FootprintIndex.hitWithin`, without the
  1 m tolerance of the bus test; water; vehicles), in steps no longer than its radius. Heights only through
  `Ground.surface(x, y, zRef)` with a `zRef` following the walker, like `busZ`, so it stays on a bridge
  deck or under it; a step higher than `walk.maxStep` or a drop deeper than `walk.maxDrop` stops it.
- Riding follows a service key "direction:departure", read again from the fleet every frame; the
  vehicle is never promoted to a player, and the walker is never given to the fleet as a player (buses
  would queue behind it).
- Any bus or tram of any line can be boarded, anywhere (owner, amended 2026-12-23). Every tram line runs
  from the start (five lines). The bus lines run as real fleets only around the pedestrian
  (`src/hd2d/nearbyLines.js`, pure): a line within `walk.lines.loadRadius` is fetched and matched to the
  streets a few milliseconds per frame, then runs from its timetable; beyond `walk.lines.dropRadius` it
  sleeps (no departure to simulate) until it is near again, except the line ridden. The directions of a
  fleet are only ever added, so the "direction:departure" keys never change meaning.
- Every stop shows on foot (owner, amended 2026-12-23): the poles around the pedestrian are placed from the
  lines running there and the kerbs of the loaded tiles (`src/hd2d/cityStops.js`, pure), one for all the
  lines of a place, and drawn again as it moves (`src/hd2d/stops3d.js`, three draw calls). The map takes the
  stops of the whole network from `network.json`, which has no names: names and line badges come with the
  lines near the pedestrian.
- The walker is an animated sprite (owner, amended 2026-12-27, instead of the 3D character planned on
  2026-12-21): 8 views, at rest, walking and running. The sheet is computed at the start from one jointed body
  (`src/hd2d/walkerSprite.js`), so no image file nor licence; `src/hd2d/walkerMotion.js` (pure) chooses the
  picture. Only the drawing turns to the way it walks: the heading stays that of the view.
- Everybody else has the same style (owner, 2026-12-27): people in the streets and at the stops, passengers and
  drivers, walking, standing or seated. All of them share one sheet (`src/hd2d/people.js`): a shape is computed
  once per outfit, then coloured for each look. Each vehicle or street draws its people in one call, and the
  graphics card picks the side to show, so the mirrors show the right one.
- Values in `game.json` (`walk`), each added by the pull request that first uses it.

## Consequences

- No new data: walking works on every tile already built. Crossing roads is free; cars brake for the
  walker.
- Footprints within 3 m of a player's route never enter the building index (imprecise OSM outlines,
  #51). The pedestrian mode is played alone and a walker has no route (amended 2026-12-21): the world is
  built with the routes of the drivers only, none in the pedestrian mode, so every footprint stops the
  walker. The cost: an OSM outline spilling over a sidewalk blocks it, as it would block a person; the
  walker goes round it on the carriageway, and "replace" (R) puts it back on the nearest free sidewalk.
- A vehicle that drives onto the walker pushes it out of its outline to the nearest free side (never into
  a building, the water or the next vehicle), with a warning; the walker may always step out of an outline
  it stands in, so it is never trapped. The cars brake for it as for a person on a crossing.
- The mouse (amended 2026-12-21): a click on the view captures it (pointer lock), Esc gives it back. Esc
  keeps its one meaning, the pause menu; letting the mouse go never pauses or resumes the game by itself,
  so one press never both frees the mouse and leaves the game, whether the browser lets the page see that
  press or keeps it. The pause gives the mouse back; after it, a click captures it again.
- The walker starts `walk.startBehind` before the place where people wait at its stop, on the side its
  vehicle comes from, facing the stop, at the game clock of the service (`gameplay.serviceLeadTime` before
  the departure); its departure stays in the timetable of the fleet, so its bus or tram comes.
- The start stop (amended 2026-12-21): the menu lists the stops of the direction (a native list, the
  system picker on phones) and, on foot, the times the services pass at the chosen stop (departure plus
  the stop's time on the service's own route; a service whose route misses the stop or ends there is not
  offered). The game gets the stop by name (`?stop=`, its first call on a loop route) and the game clock
  (`?time=`, `gameplay.serviceLeadTime` before the service is due there); the departure stays the
  service's own, so the fleet and the timetable are unchanged.
- The landmarks drawn by hand stop vehicles and the pedestrian like the buildings (#324, 2026-12-23): their
  outlines join the same index (`src/hd2d/landmarkWalls.js`, pure), with openings where people or vehicles
  pass: the passage of a gate, between the posts of a shelter, and the carriageway of any road that crosses an outline.
- On board (amended 2026-12-23): the walker is a second `Walk`, in the frame of the vehicle, its bodies
  unrolled into one straight floor plan (`ridePlan.js`); the poses of the bodies put it in the world, blended
  around the bellows. Its obstacles are the very boxes drawn (`busRoom.js`, `tramBody.js`), so what is seen is
  what blocks; standing places that would narrow the aisle or the way to a door are not used. Only the
  vehicle ridden gets an inside, drawn as in the cab views; a tram is then drawn with open modules.
- Getting off (amended 2026-12-23): the action and the stop request keep working from anywhere on board, so
  the walker can never be trapped; walking out through an open door does the same at any stop. The walker
  comes out by the door nearest to it.
- The other passengers come from `drawService`, seeded by the service, as when a player drives it
  (`rideCrowd.js`). They walk by the aisle to a door and back; they wait a little behind the player, then pass
  through it rather than block it.

## Rejected alternatives

- Walking on the sidewalks of the road graph, like the crowd of `pedestrians.js`: no squares, no
  crossing anywhere, while the owner wants both (#205).
- Promoting the ridden bus to a player (taking it over as with `takeOver.js`): the fleet would stop
  driving it to its timetable, and the passenger would have to steer.
- Running the whole network around the pedestrian: 29 MB of line files and the matching of some 200 routes
  to the streets before the start, and several times more buses to move at every step, for vehicles nobody
  can see.
- Keeping the lines through the tiles loaded around the chosen line, as for the drivers: a pedestrian who
  rides away from them reaches streets whose buses are only on the map.
- A physics engine for the collisions: a dependency for a disc against a few point tests.
- Getting off only by walking to a door: a player who does not find it, or on a phone, would miss the stop.
- A 3D character: it would stand out among the flat people of the streets, and need a model and its animations.
- Keyboard turning (left and right turn the walker): the owner wants mouse look with strafing.
